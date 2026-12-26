import { SCRIPT_ID } from '../core/meta.js';
import { logWarn, showToast } from '../core/toast.js';
import { CONFIG } from '../harness/parse.js';
import { IFRAME_CSS } from '../styles/iframe-css.js';



  // ============================================================================
  // SECTION 2（续） 通用工具：Modal Iframe 创建与样式注入
  // ============================================================================
  // ===== Iframe创建 =====
  // ★v329.13：编辑器由「全屏 iframe」改为「居中悬浮窗」——四周留边、圆角、投影，
  //   开（缩小+下移+淡入 → 回弹到 1）与关（微缩+淡出）都走同一条过渡曲线。
  //   父页面样式只注入一次，iframe 自身圆角并把内容裁进圆角内。
  export function _ensureFloatingEditorStyle(parentDoc) {
    try {
      const sid = SCRIPT_ID + '-modal-style';
      if (parentDoc.getElementById(sid)) return;
      const st = parentDoc.createElement('style');
      st.id = sid;
      st.textContent =
        // ★v329.19：容器位置与尺寸全部由 JS 按 visualViewport 算出像素后写入
        //   （CSS 的 vw/vh/env() 在移动端浏览器 + 宿主缩放/位移动画下都会算偏，
        //   曾出现窗口整个落到可视区下方 = “点开像没反应”）。这里只留定位方式。
        '#' + SCRIPT_ID + '-modal-wrap{position:fixed;left:0;top:0;z-index:99999;' +
          'width:0;height:0;pointer-events:none;}' +
        '#' + SCRIPT_ID + '-modal{position:absolute;left:0;top:0;display:block;border:none;box-sizing:border-box;' +
          'width:100%;height:100%;' +
          'border-radius:22px;background:#f6f2ea;overflow:hidden;pointer-events:auto;transform-origin:100% 100%;' +
          'box-shadow:0 34px 90px rgba(26,16,48,.44),0 10px 28px rgba(26,16,48,.26),0 0 0 1px rgba(255,255,255,.16);' +
          'transform:translateY(16px) scale(.93);opacity:0;' +
          'transition:transform .42s cubic-bezier(.16,1,.3,1),opacity .26s ease;will-change:transform,opacity;}' +
        '#' + SCRIPT_ID + '-modal.cw-open{transform:translateY(0) scale(1);opacity:1;}' +
        '#' + SCRIPT_ID + '-modal.cw-closing{transform:translateY(12px) scale(.94);opacity:0;' +
          'transition:transform .28s cubic-bezier(.4,0,.6,1),opacity .24s ease;}';
      (parentDoc.head || parentDoc.documentElement).appendChild(st);
    } catch (e) { logWarn('_ensureFloatingEditorStyle', e); }
  }

export function createModalIframe() {
    return new Promise(function(resolve, reject) {
      try {
        const parentDoc = (window.parent && window.parent.document) ? window.parent.document : document;
        const old = parentDoc.getElementById(SCRIPT_ID + '-modal');
        if (old) {
          // 先走完整关闭流程（触发 __cwBeforeClose / about:blank 销毁旧 document），再移除
          try { closeModal(true); } catch (_) {}
          const stillOld = parentDoc.getElementById(SCRIPT_ID + '-modal');
          if (stillOld) stillOld.remove();
          const oldWrap = parentDoc.getElementById(SCRIPT_ID + '-modal-wrap');
          if (oldWrap) oldWrap.remove();
          const oldStyle = parentDoc.getElementById(SCRIPT_ID + '-modal-style');
          if (oldStyle) oldStyle.remove();
        }
        const iframe = parentDoc.createElement('iframe');
        iframe.id = SCRIPT_ID + '-modal';
        iframe.setAttribute('script_id', SCRIPT_ID);
        iframe.style.cssText = 'background:#f6f2ea;';
        _ensureFloatingEditorStyle(parentDoc);
        // iframe 必须放在 flex 容器里：容器负责居中/留白/安全区，iframe 只负责自身尺寸与开合动画
        const wrapEl = parentDoc.createElement('div');
        wrapEl.id = SCRIPT_ID + '-modal-wrap';
        wrapEl.appendChild(iframe);
        iframe.addEventListener('load', function() {
          try {
            const d = iframe.contentDocument || iframe.contentWindow.document;
            const s = d.createElement('style');
            s.textContent = IFRAME_CSS;
            d.head.appendChild(s);
            // viewport meta：确保移动端正确渲染（禁止缩放，支持 dvh）
            try {
              const vp = d.createElement('meta');
              vp.name = 'viewport';
              vp.content = 'width=device-width,initial-scale=1,viewport-fit=cover,interactive-widget=resizes-content';
              d.head.appendChild(vp);
              const charset = d.createElement('meta');
              charset.setAttribute('charset', 'UTF-8');
              d.head.appendChild(charset);
            } catch (e) { logWarn("createModalIframe", e); }
            resolve(d);
          } catch (e) {
            reject(e);
          }
        });
        parentDoc.body.appendChild(wrapEl);
        // ★v329.16：不再信任任何 CSS 视口单位——打开时直接量真实视口 + 元素实际矩形，
        //   把窗口尺寸按像素写死，并把越界（上/下/左/右）的窗口整体挪回屏内（必要时压缩高度）。
        //   Safari 的 svh/env()/100vh、SillyTavern 自身容器缩放/位移动画，都会让纯 CSS 方案算偏。
        let _cwEditorLayout = null;
        try {
          const _pView = parentDoc.defaultView || window;
          const _vv = _pView.visualViewport;
          // 可视区（fixed 定位与 getBoundingClientRect 都相对 layout viewport，
          // visualViewport 的 offsetLeft/offsetTop 也正是同一坐标系，可直接用）
          const _visRect = function() {
            const vw = (_vv && _vv.width) || _pView.innerWidth || 0;
            const vh = (_vv && _vv.height) || _pView.innerHeight || 0;
            const vl = (_vv && typeof _vv.offsetLeft === 'number') ? _vv.offsetLeft : 0;
            const vt = (_vv && typeof _vv.offsetTop === 'number') ? _vv.offsetTop : 0;
            // 双保险：若 innerWidth/Height 比 visualViewport 更小（容器缩放），取小的
            const w = Math.min(vw || 1e9, _pView.innerWidth || 1e9);
            const h = Math.min(vh || 1e9, _pView.innerHeight || 1e9);
            return { l: vl, t: vt, w: w, h: h };
          };
          let _kbBaseH = 0; // 无键盘时的可视高基准，用来判断“键盘弹出了”
          let _lastSig = ''; // 上一次写入的几何签名，没变化就不重写（否则每次校准都会“抖一下”）
          let _lastW = -1, _lastH = -1, _lastL = -1, _lastT = -1;
          let _slideAt = 0; // 最近一次“滑入”时间，用来判断是否处于同一波键盘升降
          let _kbTimer = 0;
          // 写入几何：尺寸/位置变化时才写；animate=true 时带过渡（键盘收放、转屏用）
          const _writeGeom = function(animate) {
            const v = _visRect();
            if (!v.w || !v.h) return;
            if (v.h > _kbBaseH) _kbBaseH = v.h;
            const kbOpen = v.h < _kbBaseH * 0.78;
            const mob = v.w <= 700;
            const m = mob ? 10 : Math.round(Math.max(20, Math.min(34, v.w * 0.018)));
            let w, h, left, top;
            if (kbOpen) {
              // ★键盘态：铺满“键盘上方的可见区”，输入框正好贴在键盘上沿
              left = v.l + m;
              top = v.t + m;
              w = v.w - m * 2;
              h = v.h - m * 2;
            } else if (mob) {
              // ★手机：铺满可视区（四边各留 m），底部不留空
              left = v.l + m;
              top = v.t + m;
              w = v.w - m * 2;
              h = v.h - m * 2;
            } else {
              // ★PC：铺满可视区（四边各留 m）——左边、下面不再空一块，右边/上面也吃满
              left = v.l + m;
              top = v.t + m;
              w = v.w - m * 2;
              h = v.h - m * 2;
            }
            if (left < v.l + m) left = v.l + m;
            if (left + w > v.l + v.w - m) left = v.l + v.w - m - w;
            if (top < v.t + m) top = v.t + m;
            if (top + h > v.t + v.h - m) top = v.t + v.h - m - h;
            const sig = [Math.round(w), Math.round(h), Math.round(left), Math.round(top)].join('|');
            if (sig === _lastSig) return;
            _lastSig = sig;
            // ★v329.28：回到“顶边固定、只抬底边”——窗口顶边始终贴在 m 处不动，
            //   只让 height 跟着键盘做 0.18s 过渡（顶部不动就不会出现“顶部卡一下”的观感）。
            const sigH = Math.round(h) !== _lastH || Math.round(w) !== _lastW ||
              Math.round(left) !== _lastL || Math.round(top) !== _lastT;
            if (animate && sigH) {
              const parts = [];
              const _c = '.18s cubic-bezier(.25,.8,.3,1)';
              if (Math.round(w) !== _lastW) parts.push('width ' + _c);
              if (Math.round(h) !== _lastH) parts.push('height ' + _c);
              if (Math.round(left) !== _lastL) parts.push('left ' + _c);
              if (Math.round(top) !== _lastT) parts.push('top ' + _c);
              wrapEl.style.transition = parts.length ? parts.join(',') : 'none';
            } else if (!animate) {
              wrapEl.style.transition = 'none';
            }
            if (Math.round(w) !== _lastW) wrapEl.style.width = Math.round(w) + 'px';
            if (Math.round(h) !== _lastH) wrapEl.style.height = Math.round(h) + 'px';
            if (Math.round(left) !== _lastL) wrapEl.style.left = Math.round(left) + 'px';
            if (Math.round(top) !== _lastT) wrapEl.style.top = Math.round(top) + 'px';
            if (!animate) wrapEl.style.transform = '';
            _lastW = Math.round(w);
            _lastH = Math.round(h);
            _lastL = Math.round(left);
            _lastT = Math.round(top);
            iframe.style.borderRadius = mob ? '20px' : '22px';
            if (!animate) {
              // 强制同步布局，避免首次显示时尺寸从 0 过渡到目标（= 打开时那一下抖）
              try { void wrapEl.offsetWidth; } catch (_ro) {}
            }
            // 兜底夹取：只有真正越界（宿主缩放/父级 transform）才微调 left/top，
            // 不再用 transform 平移（transform 会在打开瞬间把窗口顶掉几个像素 = 抖一下）
            if (animate) return;
            // ⚠️必须量「容器」而不是 iframe：iframe 自身还在做 scale 开合动画，
            //   量它会在动画中途得到缩小的矩形，于是把窗口顶掉几个像素（就是“打开时抖一下”）
            const r = wrapEl.getBoundingClientRect();
            if (!r || !r.height) return;
            let dx = 0,
              dy = 0;
            if (r.bottom > v.t + v.h - 2) dy = (v.t + v.h - 2) - r.bottom;
            else if (r.top < v.t + 2) dy = (v.t + 2) - r.top;
            if (r.right > v.l + v.w - 2) dx = (v.l + v.w - 2) - r.right;
            else if (r.left < v.l + 2) dx = (v.l + 2) - r.left;
            if (Math.abs(dx) > 2 || Math.abs(dy) > 2) {
              const nl = Math.round(left + dx),
                nt = Math.round(top + dy);
              wrapEl.style.left = nl + 'px';
              wrapEl.style.top = nt + 'px';
              _lastSig = [Math.round(w), Math.round(h), nl, nt].join('|');
            }
          };
          const _layout = function(animate) { try { if (wrapEl.parentNode) _writeGeom(!!animate); } catch (_lErr) {} };
          // 键盘/转屏：每帧最多重排一次，立刻带过渡跟随（CSS 过渡会自动“重新定向”，
          // 视口连续变化时表现为一条连续的平滑运动，不会再先抬一半再抬到位）
          let _rafPending = false;
          const _layoutSoon = function() {
            try {
              if (_rafPending) return;
              _rafPending = true;
              const raf = _pView.requestAnimationFrame || function(f) { return setTimeout(f, 16); };
              raf(function() {
                _rafPending = false;
                _layout(true);
              });
            } catch (_c1) { _rafPending = false; }
          };
          _cwEditorLayout = _layout;
          _layout(false);
          try {
            let _t = 0;
            const _tick = function() { _layout(false); if (++_t < 6) setTimeout(_tick, 100); };
            setTimeout(_tick, 40);
          } catch (_tk) {}
          if (_vv) {
            _vv.addEventListener('resize', _layoutSoon);
            _vv.addEventListener('scroll', _layoutSoon);
          }
          _pView.addEventListener('resize', _layoutSoon);
          _pView.addEventListener('orientationchange', _layoutSoon);
          iframe.__cwVV = {
            vv: _vv || null,
            view: _pView,
            fn: _layout
          };
        } catch (_vvErr) {}
        // 打开过渡：先挂载在初始态（缩小/下移/透明），下一帧加 cw-open 触发回弹
        try {
          const _kick = function() { try { iframe.classList.add('cw-open'); } catch (_k) {} };
          const _w = (window.parent && window.parent.window) ? window.parent.window : window;
          if (_w.requestAnimationFrame) _w.requestAnimationFrame(function() { _w.requestAnimationFrame(_kick); });
          else setTimeout(_kick, 60);
        } catch (_anim) {}
        const _iframeTimer = setTimeout(function() {
          try {
            if (!iframe.contentDocument || !iframe.contentDocument.body) reject(new Error('iframe timeout'));
          } catch (e) {
            reject(e);
          }
        }, CONFIG.IFRAME_LOAD_TIMEOUT_MS);
        // ⚠️修复：正常 resolve/reject 后清理超时定时器（原先 timer 持有 iframe 引用最多延迟 4 秒回收，
        // 且 closeModal 后触发 reject 属于脏操作）
        const _origResolve = resolve,
          _origReject = reject;
        resolve = function(v) {
          clearTimeout(_iframeTimer);
          _origResolve(v);
        };
        reject = function(e) {
          clearTimeout(_iframeTimer);
          _origReject(e);
        };
      } catch (e) {
        reject(e);
      }
    });
  }

export function closeModal(instant) {
    try {
      const pDoc = (window.parent && window.parent.document) ? window.parent.document : document;
      const m = pDoc.getElementById(SCRIPT_ID + '-modal');
      if (!m) return;
      // 关闭过渡：先播放收起动画，动画结束再真正销毁 iframe（instant=true 时直接销毁）
      if (!instant && !m.__cwClosing) {
        m.__cwClosing = true;
        try { m.classList.remove('cw-open'); m.classList.add('cw-closing'); } catch (_) {}
        m.__cwDetachTimer = setTimeout(function() { _detachModal(m); }, 290);
        return;
      }
      _detachModal(m);
    } catch (e) { logWarn("closeModal", e); }
  }



  // ★v329.45：热插拔——「收起」不等于「销毁」。
  //   旧版 closeModal 会把 iframe 导航到 about:blank，正在跑的 AI 请求/Agent 循环随之被杀。
  //   现在收起只播放淡出+微缩动画、把 iframe 设为 pointer-events:none，
  //   iframe 文档、定时器、流式请求全部原样保留在后台继续跑；再点图标只是把动画倒过来播回去。
  export function _cwModalEl() {
    try {
      const pDoc = (window.parent && window.parent.document) ? window.parent.document : document;
      return pDoc.getElementById(SCRIPT_ID + '-modal');
    } catch (_) { return null; }
  }


  // 界面收起后，iframe 里的 toast 也跟着看不见了；这时改用宿主页面自己的 toastr 提示
  export function _cwHintOutside(msg) {
    try { if (typeof toastr !== 'undefined' && toastr && toastr.info) { toastr.info(msg); return; } } catch (_) {}
    try { if (window.toastr && window.toastr.info) { window.toastr.info(msg); return; } } catch (_) {}
    try { console.log('[写卡器] ' + msg); } catch (_) {}
  }

export function _cwToastLive(msg, type, dur) {
    const m = _cwModalEl();
    if (m && m.__cwHidden) { _cwHintOutside(msg); return; }
    try { showToast(msg, type, dur); } catch (_) {}
  }

export function hideModal() {
    try {
      const m = _cwModalEl();
      if (!m || m.__cwDetached) return false;
      if (m.__cwClosing) return false; // 正在销毁流程中，交给 closeModal 收尾
      // 收起前不在动画期间做整包序列化（大卡会卡一下）；等收动画播完再补一次落盘
      try {
        const _mHide = m;
        setTimeout(function() {
          try {
            if (!_mHide.__cwHidden || _mHide.__cwDetached) return;
            const cw = _mHide.contentWindow;
            if (cw && typeof cw.__cwQuickFlush === 'function') cw.__cwQuickFlush('hide');
          } catch (_) {}
        }, 700);
      } catch (_) {}
      let busy = false;
      try {
        const cw2 = m.contentWindow;
        busy = !!(cw2 && typeof cw2.__cwIsBusy === 'function' && cw2.__cwIsBusy());
      } catch (_b) {}
      // 从打开态过渡到收起态（与打开共用同一条回弹曲线，方向相反）
      try { m.classList.remove('cw-open'); m.classList.add('cw-closing'); } catch (_) {}
      try { m.style.pointerEvents = 'none'; } catch (_) {}
      try { m.setAttribute('aria-hidden', 'true'); } catch (_) {}
      try { m.inert = true; } catch (_) {}
      m.__cwHidden = true;
      try {
        const wrap = m.parentNode;
        if (wrap && wrap.id === SCRIPT_ID + '-modal-wrap') wrap.style.pointerEvents = 'none';
      } catch (_) {}
      if (busy) {
        _cwHintOutside('界面已收起，AI 仍在后台继续，回复不会中断');
      }
      return true;
    } catch (e) { logWarn('hideModal', e); return false; }
  }

export function showModal() {
    try {
      const m = _cwModalEl();
      if (!m || m.__cwDetached) return false;
      // 如果正好在 closeModal 的 290ms 销毁等待里，取消销毁
      if (m.__cwDetachTimer) { try { clearTimeout(m.__cwDetachTimer); } catch (_) {} m.__cwDetachTimer = 0; }
      m.__cwClosing = false;
      try { m.classList.remove('cw-closing'); } catch (_) {}
      try { m.style.pointerEvents = ''; } catch (_) {}
      try { m.removeAttribute('aria-hidden'); } catch (_) {}
      try { m.inert = false; } catch (_) {}
      m.__cwHidden = false;
      // 下一帧加 cw-open，保证收起态（opacity:0）能重新播回弹动画
      try { m.classList.add('cw-open'); } catch (_) {}
      try {
        const wrap = m.parentNode;
        if (wrap && wrap.id === SCRIPT_ID + '-modal-wrap') wrap.style.pointerEvents = 'none';
      } catch (_) {}
      return true;
    } catch (e) { logWarn('showModal', e); return false; }
  }



  // iframe 真正销毁（closeModal 的收尾动作，保持原有清理语义不变）
  export function _detachModal(m) {
    try {
      if (!m || !m.parentNode && m.__cwDetached) return;
      if (m.__cwDetachTimer) { try { clearTimeout(m.__cwDetachTimer); } catch (_) {} m.__cwDetachTimer = 0; }
      m.__cwDetached = true;
      // 1) iframe 内部软清理钩子（界面代码可挂载 window.__cwBeforeClose 主动清业务定时器/监听）
      try {
        const cw = m.contentWindow;
        if (cw && typeof cw.__cwBeforeClose === 'function') {
          try {
            cw.__cwBeforeClose();
          } catch (e) {
            logWarn('closeModal.hook', e);
          }
        }
      } catch (_) {}
      // v328.7：撤销快照由 IndexedDB 管理，不再按 200 个/24MB 等写卡器自设阈值清理。
      // ★ 加固 Bug3：清理生成/分析相关标志，防止关闭后残留触发
      try {
        if (typeof window !== 'undefined') {
          window.__cwAbortRequested = false;
          window.__cwCurrentGenId = null;
        }
      } catch (_flagClear) {}
      // 2) 导航到 about:blank：旧 iframe document/window 随之销毁，
      //    其内部 setInterval/setTimeout、事件监听、闭包引用一并释放（仅 remove() 不会终止定时器）
      try {
        m.src = 'about:blank';
      } catch (_) {}
      // 3) 移除 DOM（连同外层 flex 容器一起）
      try {
        if (m.__cwVV) {
          const _vvr = m.__cwVV;
          try { if (_vvr.vv) _vvr.vv.removeEventListener('resize', _vvr.fn); } catch (_r1) {}
          try { if (_vvr.vv) _vvr.vv.removeEventListener('scroll', _vvr.fn); } catch (_r2) {}
          try {
            if (_vvr.view) {
              _vvr.view.removeEventListener('resize', _vvr.fn);
              _vvr.view.removeEventListener('orientationchange', _vvr.fn);
            }
          } catch (_r3) {}
          m.__cwVV = null;
        }
      } catch (_vvOff) {}
      try {
        const wp = m.parentNode;
        if (wp && wp.id === SCRIPT_ID + '-modal-wrap') wp.remove();
      } catch (_wp) {}
      m.remove();
    } catch (e) { logWarn("_detachModal", e); }
  }



  // ⚠️修复（卸载清理不完整）：openEditor 把 __cardData / __getChatSessions / __getCurrentMessages 等
  // 访问器挂在脚本上下文的 window 上（弹窗 iframe 之外的持久 window）。弹窗关闭后这些全局仍持有
  // 整份 cardData + 双Tab聊天历史的强引用——每次"打开→关闭"泄漏一整份会话数据，直到脚本重载才释放。
  // 关闭弹窗（无后台生成时）与 pagehide 统一调用本函数切断引用。
  // 注意：有后台生成任务时不能立即释放（后台闭包经 window.__cardData 读写数据），此时保留，
  // 由下一次 openEditor 整体覆盖或脚本卸载时释放。
  export function _releaseEditorGlobals() {
    try {
      if (typeof window === 'undefined') return;
      const keys = ['__cardData', '__tab_activeTab', '__getActiveTab', '__getCurrentTab',
        '__getCurrentMessages', '__setCurrentMessages', '__getChatSessions',
        '__setChatSessionsCardMessages', '__setChatSessionsMvuMessages',
        '__mvuDiscussMode', 'setMvuDiscussMode',
        '__agentMode', '__agentLoopApi', '__setChatSessionsFrontendMessages',
        '__agentAutoMode', '__getAgentAutoMode',
        // ↓ 新增：临时状态
        '__cwCurrentGenId', '__cwAbortRequested',
        '__cwBeforeClose'
      ];
      for (let i = 0; i < keys.length; i++) {
        try {
          delete window[keys[i]];
        } catch (_) {
          try {
            window[keys[i]] = undefined;
          } catch (_2) {}
        }
      }
    } catch (_) {}
  }

