import { _cwAutoContOn, _cwPluginBridgeOn } from '../ai/bridge.js';
import { CW_GEN_ROUTE_KEY, CW_OUTPUT_TOKENS_KEY, CW_PLUGIN_BRIDGE_KEY, CW_PREFER_RAW_KEY, _cwGenCapDiag, _cwLearnCap, _cwLsWrite } from '../ai/model.js';
import { S } from '../core/state.js';
import { showToast } from '../core/toast.js';
import { _cwAutoRetryOn } from '../render/preview.js';
import { _sendRefreshGenBox } from './prompt-modal.js';
import { openRegexManager } from './regex-manager.js';
import { _cwGenBoxApply, _cwGenBoxOpen, _cwShowPromptModal, _sendDoc, _sendPanelStyle } from './send-panel.js';
import { _sendApplyPreset, _sendMeasureTokens, _sendRefreshCards, _sendRefreshStats, _sendRefreshTokenLabels, _sendToggleKey } from './send-stats.js';
export function _bindEmbeddedSendPanel() {
  try {
    const D = _sendDoc();
    const root = D.getElementById('sendContentPanel');
    if (!root || root.__cwSendBound) return;
    root.__cwSendBound = true;
    root.addEventListener('click', function(e) {
      // ★3.1.14：生成设置折叠头
      const genToggle = e.target.closest && e.target.closest('#cwGenBoxToggle');
      if (genToggle) {
        const next = !_cwGenBoxOpen();
        _cwLsWrite('szxq_genbox_open', next ? '1' : '0');
        _cwGenBoxApply(next);
        if (next) _sendRefreshGenBox();
        return;
      }
      // ★v310 生成设置：插件注入开关
      const plugBtn = e.target.closest && e.target.closest('#cwPlugBridgeBtn');
      if (plugBtn) {
        const on = !_cwPluginBridgeOn();
        _cwLsWrite(CW_PLUGIN_BRIDGE_KEY, on ? '1' : '0');
        _sendRefreshGenBox();
        try { showToast(on ? '插件注入已开启：其它插件的指令会进入写卡器提示词' : '插件注入已关闭', 'info', 2500); } catch (_tpErr) {}
        return;
      }
      const autoBtn = e.target.closest && e.target.closest('#cwAutoContBtn');
      if (autoBtn) {
        const on = !_cwAutoContOn();
        _cwLsWrite('szxq_autocont', on ? '1' : '0');
        autoBtn.classList.toggle('on', on);
        autoBtn.setAttribute('aria-checked', on ? 'true' : 'false');
        _sendRefreshGenBox();
        try { showToast(on ? '自动续写已开启：检测到截断会自动从断点续写' : '自动续写已关闭：截断时只提示、不再自动请求', 'info', 2600); } catch (_acToast) {}
        return;
      }
      // ★v3.1.25 出错自动重试开关
      const retryBtn = e.target.closest && e.target.closest('#cwAutoRetryBtn');
      if (retryBtn) {
        const on = !_cwAutoRetryOn();
        _cwLsWrite('szxq_auto_retry', on ? '1' : '0');
        retryBtn.classList.toggle('on', on);
        retryBtn.setAttribute('aria-checked', on ? 'true' : 'false');
        _sendRefreshGenBox();
        try { showToast(on ? '出错自动重试已开启：空正文/停滞/流失败会自动补发兜底请求' : '出错自动重试已关闭：失败后只提示，不再自动补发请求', 'info', 2800); } catch (_arToast) {}
        return;
      }
      const povBtn = e.target.closest && e.target.closest('#cwPromptViewBtn');
      if (povBtn) {
        try { _cwShowPromptModal(); } catch (_povErr) { console.warn('[prompt-view]', _povErr); }
        return;
      }
      const x = e.target.closest && (e.target.closest('.cw-send-x') || e.target.closest('.cw-send-done'));
      if (x) { _closeSendPanel(); return; }
      const rxMgrBtn = e.target.closest && e.target.closest('#cwRegexMgrBtn');
      if (rxMgrBtn) { openRegexManager(); return; }
      const tab = e.target.closest && e.target.closest('.cw-send-tab');
      if (tab) {
        // ★3.1.32 拖拽 tab 条结束时系统补发的 click 不切换分类
        if (root.__cwTabsDragGuard && Date.now() - root.__cwTabsDragGuard < 260) return;
        root.querySelectorAll('.cw-send-tab').forEach(function(b) { b.classList.toggle('on', b === tab); });
        root.querySelectorAll('.cw-send-col').forEach(function(c) { c.classList.toggle('active', c.getAttribute('data-col') === tab.getAttribute('data-col')); });
        return;
      }
      const pre = e.target.closest && e.target.closest('.cw-preset');
      if (pre) { _sendApplyPreset(pre.getAttribute('data-preset')); return; }
      const card = e.target.closest && e.target.closest('.cw-send-card');
      if (card) { _sendToggleKey(card.getAttribute('data-k')); }
    });
    // ★3.1.32（Andy PC 反馈纠正）：顶部四个分类 tab（.cw-send-tabs）对标聊天区 #ctxActions——
    //   鼠标滚轮 deltaY/deltaX 转横向 scrollLeft，并支持按住拖拽；
    //   拖拽结束补发的 click 不触发 tab 切换。3.1.28 误绑 .cw-send-cards（开关卡片行），已移除。
    // ★3.1.33（Andy 反馈）：tab 条可横滚时，滚轮到左右边界也必须吞掉（preventDefault），
    //   不再放行给外层整栏纵向滚动——旧逻辑到头后事件冒泡，连带滚到下方按钮栏造成误操作；
    //   仅内容不溢出（_canScroll=false）时才放行，保留整栏纵向滚动。
    (function _cwBindSendTabsHScroll() {
      if (root.__cwTabsHScrollBound) return;
      root.__cwTabsHScrollBound = true;
      const _tabsOf = function(e) { return e.target && e.target.closest && e.target.closest('.cw-send-tabs'); };
      const _canScroll = function(t) { return !!t && t.scrollWidth > t.clientWidth + 2; };
      const _syncState = function(t) { try { t.classList.toggle('is-scrollable', _canScroll(t)); } catch (_e) {} };
      root.addEventListener('wheel', function(e) {
        const t = _tabsOf(e);
        // 内容不溢出：放行滚轮，交给外层整栏纵向滚动（Andy：tab 条本身不需要横滚时别拦截）
        if (!t || !_canScroll(t)) return;
        const d = (e.deltaY || 0) + (e.deltaX || 0);
        if (!d) return;
        // 可横滚：无条件吞掉并转横向；scrollLeft 由浏览器 clamp 在 [0, scrollWidth-clientWidth]，
        // 到边界后滚轮停住、绝不冒泡到外层纵向（3.1.33 修复「到头连带滚到按钮栏」）。
        e.preventDefault();
        t.scrollLeft += d;
      }, { passive: false });
      let _drag = null;
      root.addEventListener('pointerdown', function(e) {
        const t = _tabsOf(e);
        if (!t || e.button !== 0 || !_canScroll(t)) return;
        _drag = { t: t, id: (typeof e.pointerId === 'number') ? e.pointerId : null, x: e.clientX, left: t.scrollLeft, moved: false };
      });
      root.addEventListener('pointermove', function(e) {
        if (!_drag) return;
        if (_drag.id != null && typeof e.pointerId === 'number' && e.pointerId !== _drag.id) return;
        const dx = e.clientX - _drag.x;
        if (!_drag.moved && Math.abs(dx) > 4) { _drag.moved = true; _drag.t.classList.add('is-dragging'); }
        if (!_drag.moved) return;
        _drag.t.scrollLeft = _drag.left - dx;
        e.preventDefault();
      });
      const _endDrag = function() {
        if (!_drag) return;
        if (_drag.moved) { _drag.t.__cwDragGuard = Date.now(); root.__cwTabsDragGuard = Date.now(); }
        _drag.t.classList.remove('is-dragging');
        _drag = null;
      };
      root.addEventListener('pointerup', _endDrag);
      root.addEventListener('pointercancel', _endDrag);
      root.addEventListener('pointerleave', function(e) { if (_drag && e.buttons === 0) _endDrag(); });
      const _init = function() { const t = root.querySelector('.cw-send-tabs'); if (t) _syncState(t); };
      _init();
      setTimeout(_init, 260);
    })();
    const col0 = root.querySelector('.cw-send-col');
    if (col0) col0.classList.add('active');
    // ★v310 生成设置：单次输出上限下拉（change 冒泡到 root，绑定一次即可）
    root.addEventListener('change', function(e) {
      const resetBtn = e.target && e.target.closest && e.target.closest('#cwCapResetBtn');
      if (resetBtn) {
        _cwLearnCap(0);
        _sendRefreshGenBox();
        try { showToast('已清掉"实测上限"，下次生成重新探测真实上限', 'info', 3000); } catch (_cbrErr) {}
        return;
      }
      const sel = e.target && e.target.closest && e.target.closest('#cwOutTokensSel');
      const route = e.target && e.target.closest && e.target.closest('#cwGenRouteSel');
      const timeoutSel = e.target && e.target.closest && e.target.closest('#cwGenTimeoutSel');
      // ★v3.1.25 生成超时下拉
      if (timeoutSel) {
        const _sec = parseInt(timeoutSel.value, 10);
        if (isFinite(_sec) && _sec >= 60 && _sec <= 3600) {
          _cwLsWrite('szxq_gen_timeout_sec', String(_sec));
          _sendRefreshGenBox();
          try { showToast('生成超时已设为 ' + _sec + ' 秒（' + (_sec / 60) + ' 分钟），下一次生成生效', 'info', 2800); } catch (_toErr) {}
        }
        return;
      }
      if (!sel && !route) return;
      if (route) {
        _cwLsWrite(CW_GEN_ROUTE_KEY, route.value === 'native' ? 'native' : 'direct');
        _sendRefreshGenBox();
        try {
          showToast(route.value === 'native'
            ? '已切到酒馆原生管线：插件注入与请求钩子会完整生效（会带上当前聊天上下文）'
            : '已切回直连通道：提示词更干净、支持流式预览', 'info', 3500);
        } catch (_rErr) {}
        return;
      }
      _cwLsWrite(CW_OUTPUT_TOKENS_KEY, sel.value);
      // ★v311 手动改过上限 → 清掉「实测模型上限 / raw 偏好」，重新探测（否则 auto 会一直用旧的偏低值）
      _cwLearnCap(0);
      _cwLsWrite(CW_PREFER_RAW_KEY, '0');
      _sendRefreshGenBox();
      try {
        const d = _cwGenCapDiag();
        showToast('单次输出上限已设为 ' + (sel.value === 'auto' ? '自动（不低于 8192）' : sel.value) +
          '（本次实际生效 ' + (d.effective || '未知') + ' tokens）', 'info', 3000);
      } catch (_selErr) {}
    });
    _sendRefreshGenBox();
    _sendRefreshCards();
    try {
      if (D.defaultView && D.defaultView.matchMedia('(min-width:901px)').matches &&
          !S._sendTokMeasured && !S._sendTokBusy) setTimeout(_sendMeasureTokens, 500);
    } catch (_) {}
  } catch (_bindEmbeddedErr) {}
}

export function _openSendPanel() {
  try {
    const D = _sendDoc();
    _sendPanelStyle();
    _bindEmbeddedSendPanel();
    const mainEl = D.querySelector('.main');
    if (mainEl) {
      try { mainEl.classList.remove('send-collapsed'); } catch (_spExpErr) {}
      let _spWide = false;
      try { _spWide = !!(D.defaultView && D.defaultView.matchMedia('(min-width:901px)').matches); } catch (_spwErr) {}
      if (_spWide) {
        // ★3.1.14：桌面端三栏平铺，不需要 tab-* 位移类（留着会在窗口变窄时突然跳到发送页）
        try { mainEl.classList.remove('tab-send', 'tab-preview'); } catch (_spClsErr) {}
      } else if (typeof window.__cwSetMainPanel === 'function') window.__cwSetMainPanel('send');
      else { mainEl.classList.remove('tab-preview'); mainEl.classList.add('tab-send'); }
    }
    try { if (D.body) D.body.classList.remove('cw-send-collapsed'); } catch (_spBodyErr) {}
    _sendRefreshStats();
    _sendRefreshTokenLabels();
    _sendRefreshCards();
    if (!S._sendTokMeasured && !S._sendTokBusy) setTimeout(_sendMeasureTokens, 120);
    try {
      const root = D.getElementById('sendContentPanel');
      const first = root && root.querySelector('.cw-send-tab.on, .cw-send-tab');
      if (first) first.focus({ preventScroll: true });
    } catch (_) {}
  } catch (e) { try { console.warn('[send-panel]', e); } catch (_) {} }
}

export function _closeSendPanel() {
  try {
    const D = _sendDoc();
    const mainEl = D.querySelector('.main');
    if (mainEl) {
      // ★3.1.14：桌面端（≥901px）三栏平铺，tab-* 类不参与布局，原实现点「回到聊天」没有任何效果。
      //   桌面端改为收起左侧发送内容栏（再点「更多 → 发送内容设置」或聊天区右滑可重新打开）。
      let wide = false;
      try { wide = !!(D.defaultView && D.defaultView.matchMedia('(min-width:901px)').matches); } catch (_wErr) {}
      if (wide) {
        try { mainEl.classList.add('send-collapsed'); } catch (_colErr) {}
        try { if (D.body) D.body.classList.add('cw-send-collapsed'); } catch (_colBodyErr) {}
      } else {
        if (typeof window.__cwSetMainPanel === 'function') window.__cwSetMainPanel('chat');
        else mainEl.classList.remove('tab-send', 'tab-preview');
      }
    }
    const input = D.getElementById('chatInput');
    if (input) input.focus({ preventScroll: true });
  } catch (_e) {}
}

