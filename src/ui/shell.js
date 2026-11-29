/**
 * 界面骨架：悬浮入口 + 主面板 + 扩展设置抽屉
 * 只用酒馆页面自己的 DOM，不做 iframe。
 */
import { renderChat, renderInspector, renderPreview, renderSessions, renderFloors } from './views.js';
import { icon } from './icons.js';
import { FLOAT_ICON_URL, FLOAT_ICON_FALLBACK } from '../float-icon.js';

/* v329 原版长按快捷面板图标 */
const QM_ICONS = {
  list: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6h16M4 12h16M4 18h16"/></svg>',
  new: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M5 12h14"/></svg>',
  upload: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 16V4"/><path d="M7 9l5-5 5 5"/><path d="M20 16v3a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-3"/></svg>',
  reset: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 12a8.5 8.5 0 1 0 2.4-5.9"/><path d="M3 4.5v4.6h4.6"/></svg>',
  hide: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.9 17.9A10.6 10.6 0 0 1 12 20c-5 0-9-4-10.5-8a14 14 0 0 1 3-4.6"/><path d="M9.9 4.2A10 10 0 0 1 12 4c5 0 9 4 10.5 8a14 14 0 0 1-2.4 3.9"/><path d="M14.1 14.1a3 3 0 1 1-4.2-4.2"/><path d="M3 3l18 18"/></svg>',
};

function quickMenuItem(action, ico, title, desc, extra) {
  return '<button type="button" class="cw-qm-item' + (extra ? ' ' + extra : '') + '" data-act="' + action + '">' +
    '<span class="cw-qm-ico">' + ico + '</span>' +
    '<span class="cw-qm-txt"><span class="cw-qm-t">' + title + '</span><span class="cw-qm-d">' + desc + '</span></span>' +
    '</button>';
}


export function createShell(opts) {
  const { version, settings } = opts;
  let root = null;
  let panel = null;
  let logEl = null;
  let inputEl = null;
  let statusEl = null;
  let slotsEl = null;
  let floorsEl = null;
  let sendBtn = null;
  let stopBtn = null;
  let busy = false;
  let phaseEl = null;
  let swipeInd = null;
  let layoutRaf = 0;
  let menuOpenedAt = 0;
  let menuHideTimer = 0;

  function ensureRoot() {
    if (root && document.body.contains(root)) return root;
    root = document.createElement('div');
    root.className = 'cw-root';
    root.innerHTML = [
      '<div class="cw-float" id="cw-float" title="我的写卡器 · 单击打开/关闭 / 长按快捷菜单 / 拖拽移动 / 拖到屏幕边缘可收起 / 滚轮缩放" aria-label="我的写卡器悬浮图标">',
      '  <span class="cw-float-ring"></span>',
      '  <div class="cw-float-anim">',
      '    <img class="cw-float-img" alt="写卡器" src="' + FLOAT_ICON_URL + '" draggable="false">',
      '    <span class="cw-float-face"></span>',
      '    <span class="cw-float-chev"></span>',
      '  </div>',
      '</div>',
      '<div class="cw-float-menu" id="cw-float-menu" role="menu" hidden>',
      '  <div class="cw-qm-items">',
      quickMenuItem('floatMenuSlots', QM_ICONS.list, '存档列表', '查看全部存档 / 切换'),
      quickMenuItem('floatMenuNew', QM_ICONS.new, '新卡创作', '从零开始一张新卡'),
      quickMenuItem('floatMenuIcon', QM_ICONS.upload, '上传图标', '换成你自己的图（支持动图）'),
      '    <div class="cw-qm-divider"></div>',
      quickMenuItem('floatMenuHide', QM_ICONS.hide, '隐藏图标', '刷新页面后恢复', 'cw-qm-danger'),
      '  </div>',
      '</div>',
      '<input id="cw-float-icon-file" type="file" accept="image/*" hidden>',
      '<div class="cw-panel" id="cw-panel" hidden>',
        '  <header class="cw-head">',
        '    <div class="cw-head-brand">',
        '      <span class="cw-logo-glow"></span>',
        '      <span class="cw-logo">', icon('bolt', 18), '</span>',
        '      <div class="cw-brand-stack"><div class="cw-brand-line"><span class="cw-brand">我的写卡器</span><span class="cw-ver">v' + version + '</span><span class="cw-agent">· Agent</span></div><div class="cw-head-status" id="cw-status">已保存</div></div>',
        '    </div>',
        '    <div class="cw-phase" id="cw-phase" data-state="idle"><span class="cw-phase-dot"></span><span id="cw-phase-text">待命</span></div>',
        '    <div class="cw-actions">',
        '      <button class="cw-hbtn cw-hbtn-ic" data-act="settings" title="写卡器设置" aria-label="设置">', icon('settings', 16), '</button>',
        '      <button class="cw-hbtn" data-act="slots" title="查看本地草稿存档">', icon('folderOpen', 15), '<span>存档</span></button>',
        '      <button class="cw-hbtn" data-act="floors" title="按楼层回到之前的版本">', icon('layers', 15), '<span>楼层</span></button>',
        '      <button class="cw-hbtn" data-act="reset" title="清空当前草稿，开一张新卡">', icon('plus', 15), '<span>新卡</span></button>',
        '      <button class="cw-hbtn cw-hbtn-ic cw-hbtn-close" data-act="close" title="关闭面板" aria-label="关闭">', icon('close', 16), '</button>',
        '      <button class="cw-exec" data-act="saveCard" title="装配并写入酒馆角色卡">', icon('save', 15), '<span>执行写入</span></button>',
        '    </div>',
        '  </header>',
        '  <span class="cw-swipe-ind" id="cw-swipe-ind"></span>',
        '  <div class="cw-body" data-tab="chat">',
        '    <aside class="cw-col cw-inspector"></aside>',
        '    <main class="cw-col cw-main">',
        '      <div class="cw-log" id="cw-log"></div>',
        '      <div class="cw-compose">',
        '        <div class="cw-compose-box">',
        '          <textarea id="cw-input" rows="1" placeholder="发消息，或拖入文件…（Ctrl+Enter 发送）"></textarea>',
        '          <div class="cw-compose-bar">',
        '            <div class="cw-compose-left">',
        '              <button class="cw-tool-btn" data-act="import" title="导入现有角色卡">', icon('paperclip', 15), '</button>',
        '              <span class="cw-compose-hint">Ctrl+Enter 发送</span>',
        '            </div>',
        '            <div class="cw-compose-right">',
        '              <button class="cw-stop-btn" data-act="stop" hidden title="停止生成">', icon('stop', 12), '</button>',
        '              <button class="cw-send" data-act="send" title="发送（Ctrl+Enter）" aria-label="发送">', icon('arrowUp', 17, 'cw-send-ic'), icon('stop', 13, 'cw-stop-ic'), icon('spinner', 16, 'cw-spin-ic'), '</button>',
        '            </div>',
        '          </div>',
        '        </div>',
        '      </div>',
        '    </main>',
        '    <aside class="cw-col cw-preview"></aside>',
        '  </div>',
        '  <div class="cw-slots" id="cw-slots" hidden></div>',
        '  <div class="cw-slots" id="cw-floors" hidden></div>',
        '  <div class="cw-settings-mask" id="cw-settings-mask" data-act="settingsClose" hidden></div>',
        '  <aside class="cw-settings-drawer" id="cw-settings-drawer" hidden>',
        '    <div class="cw-sd-head"><b>写卡器设置</b><button class="cw-btn" data-act="settingsClose" title="关闭">×</button></div>',
        '    <div class="cw-sd-body">' + settingsRowsHTML() + '</div>',
        '  </aside>',
        '  <div class="cw-resize" title="拖动调整大小"></div>',
      '</div>',
    ].join('\n');
    document.body.appendChild(root);

    panel = root.querySelector('#cw-panel');
    logEl = root.querySelector('#cw-log');
    inputEl = root.querySelector('#cw-input');
    statusEl = root.querySelector('#cw-status');
    phaseEl = root.querySelector('#cw-phase');
    slotsEl = root.querySelector('#cw-slots');
    floorsEl = root.querySelector('#cw-floors');
    sendBtn = root.querySelector('[data-act="send"]');
    stopBtn = root.querySelector('[data-act="stop"]');
    swipeInd = root.querySelector('#cw-swipe-ind');

    bindFloat(root.querySelector('#cw-float'));
    bindPanel(root.querySelector('.cw-head'));
    bindResize(root.querySelector('.cw-resize'));
    bindSwipe();
    const drawer = root.querySelector('#cw-settings-drawer');
    if (drawer) drawer.addEventListener('change', applySettingChange);
    const iconFile = root.querySelector('#cw-float-icon-file');
    if (iconFile) {
      iconFile.addEventListener('change', () => {
        hideFloatMenu();
        setFloatIconFromFile(iconFile.files && iconFile.files[0]).catch((err) => {
          if (window.toastr) window.toastr.error('图标上传失败：' + (err.message || err), '写卡器');
        });
        iconFile.value = '';
      });
    }
    document.addEventListener('pointerdown', (e) => {
      const menu = root.querySelector('#cw-float-menu');
      if (!menu || menu.hidden) return;
      if (e.target.closest('#cw-float-menu') || e.target.closest('#cw-float')) return;
      if (Date.now() - menuOpenedAt < 450) return;
      hideFloatMenu();
    }, true);

    root.addEventListener('click', (e) => {
      const tab = e.target.closest('.cw-tab');
      if (tab) {
        setActiveTab(tab.dataset.tab);
        return;
      }
      const btn = e.target.closest('[data-act]');
      if (!btn) return;
      const act = btn.dataset.act;
      if (act === 'close') close();
      if (act === 'saveCard' && opts.onSaveCard) opts.onSaveCard();
      if (act === 'settings') openSettings();
      if (act === 'settingsClose') closeSettings();
      if (act === 'slots') toggleSlots();
      if (act === 'floors') {
        if (floorsEl) floorsEl.hidden = !floorsEl.hidden;
        if (slotsEl) slotsEl.hidden = true;
      }
      if (act === 'import') {
        const inp = root.querySelector('#cw-file');
        if (inp) inp.click();
      }
      if (act === 'avatar') {
        const inp = root.querySelector('#cw-avatar');
        if (inp) inp.click();
      }
      if (act === 'floatIconUpload') {
        hideFloatMenu();
        const inp = root.querySelector('#cw-float-icon-file');
        if (inp) inp.click();
      }
      if (act === 'floatMenuSlots') { hideFloatMenu(true); toggleSlots(); }
      if (act === 'floatMenuNew') { hideFloatMenu(true); opts.onReset(); }
      if (act === 'floatMenuIcon') {
        hideFloatMenu(true);
        if (settings.floatIcon) {
          settings.floatIcon = '';
          applyFloatIcon();
          opts.onSettingsChange({ floatIcon: '' });
        } else {
          const inp = root.querySelector('#cw-float-icon-file');
          if (inp) inp.click();
        }
      }
      if (act === 'floatMenuHide') {
        hideFloatMenu(true);
        const el = root.querySelector('#cw-float');
        if (el) el.hidden = true;
        if (window.toastr) window.toastr.info('图标已隐藏，刷新页面后恢复', '写卡器', { timeOut: 3600 });
      }
      if (act === 'floatShow') {
        settings.floatHidden = false;
        const el = root.querySelector('#cw-float');
        if (el) el.hidden = false;
        opts.onSettingsChange({ floatHidden: false });
      }
      if (act === 'floatIconReset') {
        hideFloatMenu();
        settings.floatIcon = '';
        applyFloatIcon();
        opts.onSettingsChange({ floatIcon: '' });
      }
      if (act === 'reset') opts.onReset();
      if (act === 'send') {
        if (busy) opts.onStop();
        else doSend();
      }
      if (act === 'stop') opts.onStop();
    });

    root.addEventListener('click', (e) => {
      const ex = e.target.closest('[data-example]');
      if (ex) {
        if (inputEl) {
          inputEl.value = ex.dataset.example;
          inputEl.focus();
        }
        return;
      }
      const opt = e.target.closest('[data-ask]');
      if (!opt) return;
      const val = opt.dataset.ask;
      if (val === '__custom') {
        if (inputEl) inputEl.focus();
        return;
      }
      if (opts.onAskAnswer) opts.onAskAnswer(val);
    });

    inputEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); doSend(); }
    });
    inputEl.addEventListener('input', () => {
      inputEl.style.height = 'auto';
      inputEl.style.height = Math.min(inputEl.scrollHeight, 132) + 'px';
    });

    // 预览区每次重渲染都会换掉 input，事件必须走委托
    root.addEventListener('change', (e) => {
      const id = e.target && e.target.id;
      if (id !== 'cw-file' && id !== 'cw-avatar') return;
      const inp = e.target;
      const file = inp.files && inp.files[0];
      if (file) {
        if (id === 'cw-file' && opts.onImportCard) opts.onImportCard(file);
        if (id === 'cw-avatar' && opts.onUploadAvatar) opts.onUploadAvatar(file);
      }
      inp.value = '';
    });

    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      const menu = root.querySelector('#cw-float-menu');
      if (menu && !menu.hidden) { hideFloatMenu(true); return; }
      if (panel && !panel.hidden) close();
    });

    applyRect();
    requestAnimationFrame(positionTabInd);
    requestAnimationFrame(() => layoutPanels(0));
    window.addEventListener('resize', () => {
      positionTabInd();
      schedulePanelLayout();
    });
    try {
      if (typeof ResizeObserver === 'function') {
        new ResizeObserver(() => schedulePanelLayout()).observe(root.querySelector('.cw-body'));
      }
    } catch (_) {}
    return root;
  }

  function panelParts() {
    if (!root) return null;
    const body = root.querySelector('.cw-body');
    if (!body) return null;
    const send = root.querySelector('.cw-inspector');
    const chat = root.querySelector('.cw-main');
    const preview = root.querySelector('.cw-preview');
    if (!send || !chat || !preview) return null;
    return { body, send, chat, preview, panels: [send, chat, preview] };
  }

  function isMobileLayout() {
    try { return window.matchMedia('(max-width: 900px)').matches; } catch (_) { return false; }
  }

  function activeIndex(parts) {
    const tab = parts.body.dataset.tab || 'chat';
    return tab === 'inspector' ? 0 : (tab === 'preview' ? 2 : 1);
  }

  /** 三页横向排列：发送内容(0) / 对话(1) / 预览(2)，用像素 transform 跟手 */
  function layoutPanels(dx) {
    const parts = panelParts();
    if (!parts) return;
    if (!isMobileLayout()) {
      parts.body.classList.remove('cw-swiping');
      parts.panels.forEach((el) => { el.style.transform = ''; });
      return;
    }
    const w = parts.body.clientWidth;
    if (!w) return;
    const offset = -activeIndex(parts) * w + (Number(dx) || 0);
    parts.panels.forEach((el) => {
      el.style.transform = 'translate3d(' + offset + 'px,0,0)';
    });
  }

  function schedulePanelLayout() {
    if (layoutRaf) cancelAnimationFrame(layoutRaf);
    layoutRaf = requestAnimationFrame(() => {
      layoutRaf = 0;
      layoutPanels(0);
    });
  }

  function setActiveTab(tab) {
    const parts = panelParts();
    if (!parts) return;
    const next = tab === 'inspector' || tab === 'preview' ? tab : 'chat';
    parts.body.dataset.tab = next;
    root.querySelectorAll('.cw-tab').forEach((btn) => {
      btn.classList.toggle('cw-tab-on', btn.dataset.tab === next);
    });
    positionTabInd();
    layoutPanels(0);
  }

  function positionTabInd() {
    const ind = root && root.querySelector('#cw-tab-ind');
    const on = root && root.querySelector('.cw-tab.cw-tab-on');
    if (!ind || !on) return;
    ind.style.left = on.offsetLeft + 'px';
    ind.style.width = on.offsetWidth + 'px';
  }

  function showGestureHint() {
    if (!isMobileLayout()) return;
    try {
      if (localStorage.getItem('cw_swipe_hint_v1') === '1') return;
      localStorage.setItem('cw_swipe_hint_v1', '1');
      window.setTimeout(() => {
        if (window.toastr && window.toastr.info) {
          window.toastr.info('聊天区右滑进入发送内容，左滑进入预览；发送内容左滑、预览右滑回到聊天', '写卡器', { timeOut: 6500 });
        }
      }, 700);
    } catch (_) {}
  }

  function bindSwipe() {
    const parts = panelParts();
    if (!parts) return;
    const mainEl = parts.body;
    const SWIPE_THRESHOLD = 55;
    const EDGE_RATIO = 0.28;
    const BACK_EDGE_GUARD = 24;
    let startX = 0;
    let startY = 0;
    let lock = null;
    let dx = 0;
    let lockDx = 0;
    let fromTab = 'chat';

    function inHScroller(node) {
      let el = node;
      while (el && el !== mainEl && el.nodeType === 1) {
        const ox = window.getComputedStyle(el).overflowX;
        if ((ox === 'auto' || ox === 'scroll') && el.scrollWidth - el.clientWidth > 4) return true;
        el = el.parentNode;
      }
      return false;
    }

    function setIndicator(pct, active) {
      if (!swipeInd) return;
      swipeInd.style.width = Math.max(0, Math.min(100, pct)) + '%';
      swipeInd.classList.toggle('cw-on', !!active);
    }

    function resetIndicator() {
      if (!swipeInd) return;
      swipeInd.classList.remove('cw-on');
      swipeInd.style.width = '0';
      swipeInd.style.background = '';
    }

    function finishSwipe() {
      if (lock !== 'horizontal') {
        lock = null;
        resetIndicator();
        return;
      }
      mainEl.classList.remove('cw-swiping');
      let nextTab = fromTab;
      if (dx < -SWIPE_THRESHOLD) {
        if (fromTab === 'inspector') nextTab = 'chat';
        else if (fromTab === 'chat') nextTab = 'preview';
      } else if (dx > SWIPE_THRESHOLD) {
        if (fromTab === 'preview') nextTab = 'chat';
        else if (fromTab === 'chat') nextTab = 'inspector';
      }
      const moved = nextTab !== fromTab;
      setActiveTab(nextTab);
      if (moved) {
        try {
          const log = root.querySelector('#cw-log');
          const pv = root.querySelector('.cw-preview');
          const snd = root.querySelector('.cw-inspector');
          if (nextTab === 'chat' && log) log.scrollTop = log.scrollHeight;
          if (nextTab === 'preview' && pv) pv.scrollTop = 0;
          if (nextTab === 'inspector' && snd) snd.scrollTop = 0;
        } catch (_) {}
      }
      if (swipeInd) {
        swipeInd.classList.remove('cw-on');
        swipeInd.style.background = moved ? 'var(--cw-sage)' : 'var(--cw-accent)';
        swipeInd.style.width = '100%';
        window.setTimeout(() => {
          if (swipeInd) {
            swipeInd.style.width = '0';
            swipeInd.style.background = '';
          }
        }, 170);
      }
      if (moved) {
        try { if (navigator && navigator.vibrate) navigator.vibrate(8); } catch (_) {}
      }
      lock = null;
      dx = 0;
      lockDx = 0;
    }

    mainEl.addEventListener('touchstart', (e) => {
      if (!isMobileLayout() || !panel || panel.hidden) { lock = 'skip'; return; }
      const t = e.touches && e.touches[0];
      if (!t) { lock = 'skip'; return; }
      startX = t.clientX;
      startY = t.clientY;
      lock = null;
      dx = 0;
      lockDx = 0;
      resetIndicator();
      if (inHScroller(e.target)) { lock = 'skip'; return; }
      if (e.target.closest && e.target.closest('input,textarea,select,[contenteditable="true"]')) {
        lock = 'skip';
        return;
      }
      fromTab = activeIndex(parts) === 0 ? 'inspector' : (activeIndex(parts) === 2 ? 'preview' : 'chat');
    }, { passive: true });

    mainEl.addEventListener('touchmove', (e) => {
      if (lock === 'skip' || lock === 'vertical') return;
      const t = e.touches && e.touches[0];
      if (!t) return;
      const rawDx = t.clientX - startX;
      const rawDy = t.clientY - startY;
      if (lock !== 'horizontal') {
        if (Math.abs(rawDx) < 10 || Math.abs(rawDx) <= Math.abs(rawDy) * 1.5) return;
        if (rawDx > 0 && startX < BACK_EDGE_GUARD) {
          lock = 'skip';
          return;
        }
        lock = 'horizontal';
        lockDx = rawDx;
        mainEl.classList.add('cw-swiping');
      }
      dx = rawDx - lockDx;
      if (fromTab === 'inspector' && dx > 0) dx *= EDGE_RATIO;
      if (fromTab === 'preview' && dx < 0) dx *= EDGE_RATIO;
      layoutPanels(dx);
      setIndicator((Math.abs(dx) / SWIPE_THRESHOLD) * 100, Math.abs(dx) > 0);
      if (e.cancelable) e.preventDefault();
    }, { passive: false });

    mainEl.addEventListener('touchend', finishSwipe, { passive: true });
    mainEl.addEventListener('touchcancel', finishSwipe, { passive: true });
  }

  function doSend() {
    const text = String(inputEl.value || '').trim();
    if (!text || busy) return;
    inputEl.value = '';
    opts.onSend(text);
  }

  function floatSize(el) {
    return Math.round(el.offsetWidth || Number(settings.floatSize) || 64);
  }

  /** 原版定位：停靠时水平锁边；非停靠时夹回视口，并同步 dock 形变 class */
  function applyFloatPosition(el) {
    if (!el) return;
    const w = window.innerWidth || document.documentElement.clientWidth;
    const h = window.innerHeight || document.documentElement.clientHeight;
    if (!w || !h) return;
    const size = floatSize(el);
    const dock = settings.floatDock === 'left' || settings.floatDock === 'right' ? settings.floatDock : null;
    settings.floatDock = dock;
    el.classList.toggle('cw-dock-left', dock === 'left');
    el.classList.toggle('cw-dock-right', dock === 'right');
    const pos = settings.float || {};
    let x = typeof pos.x === 'number' ? pos.x : w - size - 24;
    let y = typeof pos.y === 'number' ? pos.y : h - size - 96;
    if (dock === 'left') x = 0;
    else if (dock === 'right') x = Math.max(0, w - size);
    else x = Math.min(Math.max(4, x), Math.max(4, w - size - 4));
    y = Math.min(Math.max(4, y), Math.max(4, h - size - 4));
    el.style.left = Math.round(x) + 'px';
    el.style.top = Math.round(y) + 'px';
    el.style.right = 'auto';
    el.style.bottom = 'auto';
    settings.float = { x: Math.round(x), y: Math.round(y) };
  }

  function dockFloatIcon(el, side) {
    if (!el || (side !== 'left' && side !== 'right')) return;
    const w = window.innerWidth || document.documentElement.clientWidth;
    const size = floatSize(el);
    settings.floatDock = side;
    settings.float = { x: side === 'left' ? 0 : Math.max(0, w - size), y: settings.float && typeof settings.float.y === 'number' ? settings.float.y : 4 };
    applyFloatPosition(el);
    opts.onSettingsChange({ float: settings.float, floatDock: side });
  }

  function undockFloatIcon(el, instant) {
    if (!el || !settings.floatDock) return;
    const side = settings.floatDock;
    const w = window.innerWidth || document.documentElement.clientWidth;
    const size = floatSize(el);
    const y = settings.float && typeof settings.float.y === 'number' ? settings.float.y : 4;
    settings.floatDock = null;
    settings.float = { x: side === 'left' ? 4 : Math.max(4, w - size - 4), y };
    el.classList.add('cw-float-summoning');
    if (instant) {
      const old = el.style.transition;
      el.style.transition = 'none';
      applyFloatPosition(el);
      void el.offsetWidth;
      el.style.transition = old;
    } else {
      applyFloatPosition(el);
    }
    window.setTimeout(() => el.classList.remove('cw-float-summoning'), 320);
    opts.onSettingsChange({ float: settings.float, floatDock: null });
  }

  function applyFloatIcon() {
    if (!root) return;
    const img = root.querySelector('.cw-float-img');
    if (!img) return;
    const fallback = settings.floatIcon ? '' : FLOAT_ICON_FALLBACK;
    img.onerror = () => {
      if (fallback && img.src !== fallback) img.src = fallback;
    };
    img.src = settings.floatIcon || FLOAT_ICON_URL;
  }

  async function setFloatIconFromFile(file) {
    if (!file || !/^image\//.test(file.type || '')) return;
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(reader.error || new Error('读图失败'));
      reader.readAsDataURL(file);
    });
    const img = await new Promise((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error('图片解码失败'));
      i.src = dataUrl;
    });
    const side = 256;
    const canvas = document.createElement('canvas');
    canvas.width = side; canvas.height = side;
    const g = canvas.getContext('2d');
    const scale = Math.max(side / img.width, side / img.height);
    const w = img.width * scale; const h = img.height * scale;
    g.drawImage(img, (side - w) / 2, (side - h) / 2, w, h);
    let out = '';
    try { out = canvas.toDataURL('image/webp', 0.9); } catch (_) { out = canvas.toDataURL('image/png'); }
    settings.floatIcon = out;
    applyFloatIcon();
    opts.onSettingsChange({ floatIcon: out });
  }

  function applyFloatSize(el) {
    const size = Math.min(160, Math.max(40, Number(settings.floatSize) || 64));
    settings.floatSize = size;
    el.style.setProperty('--cw-float-size', size + 'px');
    applyFloatPosition(el);
  }

  function refreshFloatMenuItem() {
    if (!root) return;
    const btn = root.querySelector('#cw-float-menu [data-act="floatMenuIcon"]');
    if (!btn) return;
    const ico = btn.querySelector('.cw-qm-ico');
    const title = btn.querySelector('.cw-qm-t');
    const desc = btn.querySelector('.cw-qm-d');
    if (settings.floatIcon) {
      if (ico) ico.innerHTML = QM_ICONS.reset;
      if (title) title.textContent = '默认图标';
      if (desc) desc.textContent = '恢复原来的动图图标';
      btn.dataset.iconMode = 'reset';
    } else {
      if (ico) ico.innerHTML = QM_ICONS.upload;
      if (title) title.textContent = '上传图标';
      if (desc) desc.textContent = '换成你自己的图（支持动图）';
      btn.dataset.iconMode = 'upload';
    }
  }

  function hideFloatMenu(immediate) {
    if (!root) return;
    const menu = root.querySelector('#cw-float-menu');
    if (!menu) return;
    if (menuHideTimer) { clearTimeout(menuHideTimer); menuHideTimer = 0; }
    menu.classList.remove('cw-qm-open');
    if (immediate !== false) {
      menu.hidden = true;
      menu.style.display = 'none';
      return;
    }
    menuHideTimer = window.setTimeout(() => {
      menuHideTimer = 0;
      if (!menu.classList.contains('cw-qm-open')) {
        menu.hidden = true;
        menu.style.display = 'none';
      }
    }, 260);
  }

  function showFloatMenu(el) {
    if (!root) return;
    const menu = root.querySelector('#cw-float-menu');
    if (!menu) return;
    if (menuHideTimer) { clearTimeout(menuHideTimer); menuHideTimer = 0; }
    refreshFloatMenuItem();
    menu.hidden = false;
    menu.style.display = 'block';
    menu.classList.remove('cw-qm-open');
    menu.style.visibility = 'hidden';
    const mw = menu.offsetWidth || 232;
    const mh = menu.offsetHeight || 210;
    const vw = window.innerWidth || document.documentElement.clientWidth;
    const vh = window.innerHeight || document.documentElement.clientHeight;
    const ir = el.getBoundingClientRect();
    const iconCY = ir.top + ir.height / 2;
    const gap = 12;
    let left = ir.right + gap;
    let sideRight = true;
    if (left + mw > vw - 8) {
      left = ir.left - mw - gap;
      sideRight = false;
    }
    if (left < 8) {
      left = Math.max(8, Math.min(vw - mw - 8, ir.right + gap));
      sideRight = left >= ir.right;
    }
    if (left + mw > vw - 8) left = Math.max(8, vw - mw - 8);
    let top = iconCY - mh / 2;
    top = Math.max(8, Math.min(vh - mh - 8, top));
    menu.style.left = Math.round(left) + 'px';
    menu.style.top = Math.round(top) + 'px';
    menu.classList.toggle('cw-qm-caret-right', !sideRight);
    menu.classList.toggle('cw-qm-caret-left', sideRight);
    const caretY = Math.max(20, Math.min(mh - 20, iconCY - top));
    menu.style.setProperty('--cw-qm-caret', Math.round(caretY) + 'px');
    menu.style.setProperty('--cw-qm-origin', (sideRight ? '0%' : '100%') + ' ' + Math.round((caretY / mh) * 100) + '%');
    menu.style.setProperty('--cw-qm-tx', sideRight ? '-10px' : '10px');
    menu.style.visibility = '';
    void menu.offsetWidth;
    menu.classList.add('cw-qm-open');
    menuOpenedAt = Date.now();
  }

  function bindFloat(el) {
    let dragging = false;
    let moved = false;
    let longPressed = false;
    let holdTimer = 0;
    let holdRaf = 0;
    let holdAt = 0;
    let startX = 0;
    let startY = 0;
    let originX = 0;
    let originY = 0;
    let wasDocked = null;
    let undocked = false;

    applyFloatSize(el);
    applyFloatIcon();
    el.hidden = !!settings.floatHidden;
    applyFloatPosition(el);
    el.classList.add('cw-float-anim-on');
    window.addEventListener('resize', () => applyFloatPosition(el));
    window.addEventListener('orientationchange', () => setTimeout(() => applyFloatPosition(el), 260));

    function stopHoldAnim() {
      if (holdRaf) { cancelAnimationFrame(holdRaf); holdRaf = 0; }
      el.style.setProperty('--p', '0');
      el.classList.remove('cw-float-holding');
    }

    function cancelHold() {
      if (holdTimer) { clearTimeout(holdTimer); holdTimer = 0; }
      stopHoldAnim();
    }

    function startHold() {
      stopHoldAnim();
      el.classList.add('cw-float-holding');
      holdAt = Date.now();
      const tick = () => {
        if (!el.classList.contains('cw-float-holding')) return;
        const p = Math.min(1, (Date.now() - holdAt) / 520);
        el.style.setProperty('--p', String(p));
        if (p < 1) holdRaf = requestAnimationFrame(tick);
      };
      tick();
      holdTimer = window.setTimeout(() => {
        holdTimer = 0;
        longPressed = true;
        try { if (navigator && navigator.vibrate) navigator.vibrate(12); } catch (_) {}
        stopHoldAnim();
        el.classList.remove('cw-float-dragging');
        if (settings.floatDock) undockFloatIcon(el, true);
        showFloatMenu(el);
      }, 520);
    }

    function jolt() {
      if (settings.floatDock) return;
      el.classList.remove('cw-float-tap');
      void el.offsetWidth;
      el.classList.add('cw-float-tap');
      window.setTimeout(() => el.classList.remove('cw-float-tap'), 640);
    }

    el.addEventListener('pointerdown', (e) => {
      if (e.button === 2) return;
      e.preventDefault();
      if (dragging) return;
      hideFloatMenu();
      dragging = true;
      moved = false;
      longPressed = false;
      undocked = false;
      wasDocked = settings.floatDock;
      startX = e.clientX;
      startY = e.clientY;
      const r = el.getBoundingClientRect();
      originX = r.left;
      originY = r.top;
      el.classList.add('cw-float-dragging');
      el.classList.remove('cw-float-anim-on');
      try { el.setPointerCapture(e.pointerId); } catch (_) {}
      startHold();
    });

    el.addEventListener('pointermove', (e) => {
      if (!dragging || longPressed) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      // 停靠态：向内横滑超过 8px 才呼出，随后继续跟手拖动
      if (wasDocked && !undocked) {
        const inward = wasDocked === 'left' ? dx : -dx;
        if (inward <= 8) return;
        undockFloatIcon(el, true);
        const r = el.getBoundingClientRect();
        originX = r.left;
        originY = r.top;
        startX = e.clientX;
        startY = e.clientY;
        undocked = true;
        moved = true;
        cancelHold();
        return;
      }
      if (Math.abs(dx) > 6 || Math.abs(dy) > 6) {
        moved = true;
        cancelHold();
      }
      if (!moved) return;
      const size = floatSize(el);
      const vw = window.innerWidth || document.documentElement.clientWidth;
      const vh = window.innerHeight || document.documentElement.clientHeight;
      el.style.left = Math.round(Math.max(4, Math.min(vw - size - 4, originX + dx))) + 'px';
      el.style.top = Math.round(Math.max(4, Math.min(vh - size - 4, originY + dy))) + 'px';
      el.style.right = 'auto';
      el.style.bottom = 'auto';
    });

    function onUp() {
      if (!dragging) return;
      const wasDock = wasDocked;
      const didUndock = undocked;
      const didMove = moved;
      dragging = false;
      undocked = false;
      wasDocked = null;
      cancelHold();
      el.classList.remove('cw-float-dragging');
      el.classList.add('cw-float-anim-on');
      if (longPressed) { longPressed = false; return; }
      // 停靠态轻点：只滑出，不打开写卡器
      if (wasDock && !didUndock) { undockFloatIcon(el, false); return; }
      if (didMove) {
        const r = el.getBoundingClientRect();
        const vw = window.innerWidth || document.documentElement.clientWidth;
        if (r.left <= 18) dockFloatIcon(el, 'left');
        else if (r.left + r.width >= vw - 18) dockFloatIcon(el, 'right');
        else {
          settings.floatDock = null;
          settings.float = { x: Math.round(r.left), y: Math.round(r.top) };
          applyFloatPosition(el);
          opts.onSettingsChange({ float: settings.float, floatDock: null });
        }
        return;
      }
      jolt();
      toggle();
    }

    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', () => {
      if (!dragging) return;
      dragging = false;
      undocked = false;
      wasDocked = null;
      cancelHold();
      el.classList.remove('cw-float-dragging');
      el.classList.add('cw-float-anim-on');
    });

    // 安卓长按会弹原生“复制/选择”菜单：全部拦掉，只保留自己的长按进度与快捷面板
    el.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      cancelHold();
      if (settings.floatDock) undockFloatIcon(el, true);
      const menu = root.querySelector('#cw-float-menu');
      if (!menu.classList.contains('cw-qm-open')) showFloatMenu(el);
    });
    el.addEventListener('selectstart', (e) => e.preventDefault());
    el.addEventListener('dragstart', (e) => e.preventDefault());

    el.addEventListener('wheel', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const step = (e.deltaY < 0 ? 4 : -4);
      settings.floatSize = Math.min(160, Math.max(40, (Number(settings.floatSize) || 64) + step));
      applyFloatSize(el);
      opts.onSettingsChange({ floatSize: settings.floatSize });
    }, { passive: false });
  }

  function bindPanel(head) {
    let dragging = false; let startX = 0; let startY = 0; let originX = 0; let originY = 0;
    head.addEventListener('pointerdown', (e) => {
      if (e.target.closest('[data-act]')) return;
      dragging = true;
      startX = e.clientX; startY = e.clientY;
      const r = panel.getBoundingClientRect();
      originX = r.left; originY = r.top;
      head.setPointerCapture(e.pointerId);
    });
    head.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      panel.style.left = (originX + e.clientX - startX) + 'px';
      panel.style.top = (originY + e.clientY - startY) + 'px';
      panel.style.right = 'auto';
      panel.style.bottom = 'auto';
      panel.style.transform = 'none';
    });
    head.addEventListener('pointerup', () => { dragging = false; });
  }

  function bindResize(handle) {
    let resizing = false;
    handle.addEventListener('pointerdown', (e) => {
      resizing = true;
      handle.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    handle.addEventListener('pointermove', (e) => {
      if (!resizing) return;
      const r = panel.getBoundingClientRect();
      const w = Math.max(760, Math.min(window.innerWidth - 24, e.clientX - r.left));
      const h = Math.max(420, Math.min(window.innerHeight - 24, e.clientY - r.top));
      panel.style.width = w + 'px';
      panel.style.height = h + 'px';
      schedulePanelLayout();
    });
    handle.addEventListener('pointerup', () => {
      if (!resizing) return;
      resizing = false;
      const r = panel.getBoundingClientRect();
      settings.panel = { width: Math.round(r.width), height: Math.round(r.height) };
      opts.onSettingsChange({ panel: settings.panel });
    });
  }

  function applyRect() {
    if (!panel) return;
    if (window.innerWidth <= 700) return; // 窄屏走整屏，忽略桌面记下的宽高
    const p = settings.panel || {};
    if (p.width) panel.style.width = p.width + 'px';
    if (p.height) panel.style.height = p.height + 'px';
  }

  function toggleSlots() {
    if (!slotsEl) return;
    slotsEl.hidden = !slotsEl.hidden;
    if (floorsEl) floorsEl.hidden = true;
  }

  function open() {
    ensureRoot();
    panel.hidden = false;
    root.classList.add('cw-open');
    requestAnimationFrame(() => {
      positionTabInd();
      layoutPanels(0);
    });
    requestAnimationFrame(() => inputEl && inputEl.focus());
    showGestureHint();
  }

  function close() {
    if (!panel) return;
    panel.hidden = true;
    root.classList.remove('cw-open');
    if (opts.onClose) opts.onClose();
  }

  function toggle() {
    if (!panel || panel.hidden) open(); else close();
  }

  function mount() {
    ensureRoot();
    registerSettingsPanel();
  }

  function settingsRowsHTML() {
    return [
      '<label class="cw-settings-row">Agent 最大轮次',
      '  <input type="number" min="1" max="8" step="1" data-set="maxSteps" value="' + (settings.maxSteps || 4) + '">',
      '</label>',
      '<label class="cw-settings-row">提示词预算（token）',
      '  <input type="number" min="1500" max="20000" step="500" data-set="budget" value="' + (settings.budget || 6000) + '">',
      '</label>',
      '<label class="cw-settings-row">单次读取预算（token）',
      '  <input type="number" min="500" max="6000" step="250" data-set="readBudget" value="' + (settings.readBudget || 2000) + '">',
      '</label>',
      '<label class="cw-settings-row">流式输出',
      '  <input type="checkbox" data-set="stream"' + (settings.stream !== false ? ' checked' : '') + '>',
      '</label>',
      '<label class="cw-settings-row">脚本写入范围',
      '  <select data-set="scriptScope">',
      '    <option value="character"' + (settings.scriptScope !== 'preset' && settings.scriptScope !== 'global' ? ' selected' : '') + '>角色脚本</option>',
      '    <option value="preset"' + (settings.scriptScope === 'preset' ? ' selected' : '') + '>预设脚本</option>',
      '    <option value="global"' + (settings.scriptScope === 'global' ? ' selected' : '') + '>全局脚本</option>',
      '  </select>',
      '</label>',
      '<label class="cw-settings-row">正则写入范围',
      '  <select data-set="regexScope">',
      '    <option value="character"' + (settings.regexScope !== 'global' ? ' selected' : '') + '>卡内正则（推荐）</option>',
      '    <option value="global"' + (settings.regexScope === 'global' ? ' selected' : '') + '>全局正则</option>',
      '  </select>',
      '</label>',
      '<label class="cw-settings-row">目标世界书（留空按卡名新建）',
      '  <input type="text" data-set="bookName" value="' + String(settings.bookName || '') + '">',
      '</label>',
      '<div class="cw-settings-row cw-float-row"><span>悬浮图标</span><span class="cw-float-row-btns"><button class="cw-btn" data-act="floatIconUpload">上传</button><button class="cw-btn" data-act="floatIconReset">默认</button><button class="cw-btn" data-act="floatShow">显示</button></span></div>',
      '<div class="cw-settings-hint">世界书走 /api/worldinfo/edit；正则默认写角色扩展 regex_scripts（不污染全局）；脚本进酒馆助手脚本库（没装则留草稿）；建卡走 /api/characters/create 并自动刷新角色列表。</div>',
    ].join('');
  }

  function applySettingChange(e) {
    const key = e.target.dataset.set;
    if (!key) return;
    let value = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    if (e.target.type === 'number') value = Number.parseInt(value, 10) || 0;
    settings[key] = value;
    opts.onSettingsChange({ [key]: value });
  }

  function syncSettingsDrawer() {
    if (!root) return;
    const defaults = { maxSteps: 4, budget: 6000, readBudget: 2000, stream: true, scriptScope: 'character', regexScope: 'character', bookName: '' };
    root.querySelectorAll('#cw-settings-drawer [data-set]').forEach((el) => {
      const key = el.dataset.set;
      if (!key) return;
      const value = settings[key] == null ? defaults[key] : settings[key];
      if (el.type === 'checkbox') el.checked = value !== false;
      else el.value = value == null ? '' : value;
    });
  }

  function openSettings() {
    if (!root) return;
    syncSettingsDrawer();
    const mask = root.querySelector('#cw-settings-mask');
    const drawer = root.querySelector('#cw-settings-drawer');
    if (mask) mask.hidden = false;
    if (drawer) drawer.hidden = false;
  }

  function closeSettings() {
    if (!root) return;
    const mask = root.querySelector('#cw-settings-mask');
    const drawer = root.querySelector('#cw-settings-drawer');
    if (mask) mask.hidden = true;
    if (drawer) drawer.hidden = true;
  }

  function registerSettingsPanel() {
    const host = document.getElementById('extensions_settings2') || document.getElementById('extensions_settings');
    if (!host) return;
    if (host.querySelector('#cw-settings-block')) return;

    const block = document.createElement('div');
    block.id = 'cw-settings-block';
    block.className = 'cw-settings-block';
    block.innerHTML = '<div class="cw-settings-title">我的写卡器</div>' + settingsRowsHTML();
    host.appendChild(block);
  }

  return {
    mount, open, close, toggle,
    setBusy(value) {
      busy = !!value;
      if (!root) return;
      root.classList.toggle('cw-busy', busy);
      if (sendBtn) sendBtn.disabled = false;
      if (stopBtn) stopBtn.hidden = true;
      const ta = root.querySelector('#cw-input');
      if (ta) ta.setAttribute('aria-busy', busy ? 'true' : 'false');
    },
    setStatus(text) {
      if (statusEl) statusEl.textContent = text || '';
    },
    setPhase(text, state) {
      if (!phaseEl) return;
      phaseEl.dataset.state = state || 'idle';
      const label = phaseEl.querySelector('#cw-phase-text');
      if (label) label.textContent = text || '待命';
    },
    renderChat(messages, trace) {
      if (logEl) renderChat(logEl, messages, trace);
    },
    renderInspector(data) {
      const el = root && root.querySelector('.cw-inspector');
      if (el) renderInspector(el, data, opts.onToggleSection);
    },
    renderPreview(data) {
      const el = root && root.querySelector('.cw-preview');
      if (el) renderPreview(el, data, opts);
    },
    renderSessions(data) {
      if (slotsEl) renderSessions(slotsEl, data, opts);
    },
    renderFloors(data) {
      if (floorsEl) renderFloors(floorsEl, data, opts);
    },
  };
}
