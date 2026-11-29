/**
 * 界面骨架：悬浮入口 + 主面板 + 扩展设置抽屉
 * 只用酒馆页面自己的 DOM，不做 iframe。
 */
import { renderChat, renderInspector, renderPreview, renderSessions, renderFloors } from './views.js';
import { icon } from './icons.js';
import { FLOAT_ICON_URL, FLOAT_ICON_FALLBACK } from '../float-icon.js';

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

  function ensureRoot() {
    if (root && document.body.contains(root)) return root;
    root = document.createElement('div');
    root.className = 'cw-root';
    root.innerHTML = [
      '<div class="cw-float" id="cw-float" title="我的写卡器（单击打开）"><span class="cw-float-halo"></span><img class="cw-float-img" alt="写卡器" src="' + FLOAT_ICON_URL + '" draggable="false"><span class="cw-float-label">写卡器</span></div>',
      '<div class="cw-float-menu" id="cw-float-menu" hidden>',
      '  <button data-act="floatMenuSlots">存档列表</button>',
      '  <button data-act="floatMenuNew">新卡创作</button>',
      '  <button data-act="floatIconUpload">上传图标</button>',
      '  <button data-act="floatIconReset">恢复默认</button>',
      '  <button data-act="floatMenuHide">隐藏图标</button>',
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
        '  <div class="cw-tabs" id="cw-tabs">',
        '    <span class="cw-tab-ind" id="cw-tab-ind"></span>',
        '    <button class="cw-tab cw-tab-on" data-tab="chat">', icon('chat', 14), '<span>对话</span></button>',
        '    <button class="cw-tab" data-tab="inspector">', icon('clipboard', 14), '<span>内容</span></button>',
        '    <button class="cw-tab" data-tab="preview">', icon('eye', 14), '<span>预览</span></button>',
        '  </div>',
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

    bindFloat(root.querySelector('#cw-float'));
    bindPanel(root.querySelector('.cw-head'));
    bindResize(root.querySelector('.cw-resize'));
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
      hideFloatMenu();
    }, true);

    root.addEventListener('click', (e) => {
      const tab = e.target.closest('.cw-tab');
      if (tab) {
        const body = root.querySelector('.cw-body');
        if (body) body.dataset.tab = tab.dataset.tab;
        root.querySelectorAll('.cw-tab').forEach((b) => b.classList.toggle('cw-tab-on', b === tab));
        positionTabInd();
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
      if (act === 'floatMenuSlots') { hideFloatMenu(); toggleSlots(); }
      if (act === 'floatMenuNew') { hideFloatMenu(); opts.onReset(); }
      if (act === 'floatMenuHide') {
        hideFloatMenu();
        settings.floatHidden = true;
        const el = root.querySelector('#cw-float');
        if (el) el.hidden = true;
        opts.onSettingsChange({ floatHidden: true });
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
      if (e.key === 'Escape' && panel && !panel.hidden) close();
    });

    applyRect();
    requestAnimationFrame(positionTabInd);
    window.addEventListener('resize', positionTabInd);
    return root;
  }

  function positionTabInd() {
    const ind = root && root.querySelector('#cw-tab-ind');
    const on = root && root.querySelector('.cw-tab.cw-tab-on');
    if (!ind || !on) return;
    ind.style.left = on.offsetLeft + 'px';
    ind.style.width = on.offsetWidth + 'px';
  }

  function doSend() {
    const text = String(inputEl.value || '').trim();
    if (!text || busy) return;
    inputEl.value = '';
    opts.onSend(text);
  }

  /** 把悬浮球夹回视口内：桌面拖过的小屏打开、旋转屏都不会飘到屏幕外 */
  function clampFloat(el) {
    if (!el) return;
    const r = el.getBoundingClientRect();
    const w = window.innerWidth || document.documentElement.clientWidth;
    const h = window.innerHeight || document.documentElement.clientHeight;
    if (!w || !h) return;
    let x = r.left;
    let y = r.top;
    if (x + r.width > w - 4 || x < 4 || y + r.height > h - 4 || y < 4) {
      x = Math.min(Math.max(4, x), Math.max(4, w - r.width - 4));
      y = Math.min(Math.max(4, y), Math.max(4, h - r.height - 4));
      el.style.left = x + 'px';
      el.style.top = y + 'px';
      el.style.right = 'auto';
      el.style.bottom = 'auto';
    }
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
    const size = Math.min(96, Math.max(36, Number(settings.floatSize) || 64));
    el.style.setProperty('--cw-float-size', size + 'px');
  }

  function hideFloatMenu() {
    if (!root) return;
    const menu = root.querySelector('#cw-float-menu');
    if (menu) menu.hidden = true;
  }

  function showFloatMenu(el) {
    if (!root) return;
    const menu = root.querySelector('#cw-float-menu');
    if (!menu) return;
    const r = el.getBoundingClientRect();
    const w = 132;
    const left = Math.min(Math.max(8, r.right - w), window.innerWidth - w - 8);
    menu.style.left = left + 'px';
    menu.hidden = false;
    const mh = menu.offsetHeight || 86;
    let top = r.top - mh - 10;
    if (top < 8) top = Math.min(window.innerHeight - mh - 8, r.bottom + 10);
    menu.style.top = Math.max(8, top) + 'px';
  }

  function bindFloat(el) {
    let dragging = false;
    let moved = false;
    let longPressed = false;
    let holdTimer = 0;
    let startX = 0; let startY = 0; let originX = 0; let originY = 0;

    applyFloatSize(el);
    applyFloatIcon();
    el.hidden = !!settings.floatHidden;
    const pos = settings.float || {};
    if (typeof pos.x === 'number' && typeof pos.y === 'number') {
      el.style.left = pos.x + 'px';
      el.style.top = pos.y + 'px';
      el.style.right = 'auto';
      el.style.bottom = 'auto';
    }
    clampFloat(el);
    window.addEventListener('resize', () => clampFloat(el));
    window.addEventListener('orientationchange', () => setTimeout(() => clampFloat(el), 260));

    el.addEventListener('pointerdown', (e) => {
      hideFloatMenu();
      dragging = true; moved = false; longPressed = false;
      startX = e.clientX; startY = e.clientY;
      const r = el.getBoundingClientRect();
      originX = r.left; originY = r.top;
      clearTimeout(holdTimer);
      holdTimer = window.setTimeout(() => {
        if (dragging && !moved) {
          longPressed = true;
          showFloatMenu(el);
        }
      }, 520);
      el.setPointerCapture(e.pointerId);
    });

    el.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const dx = e.clientX - startX; const dy = e.clientY - startY;
      if (Math.abs(dx) + Math.abs(dy) > 3) {
        moved = true;
        clearTimeout(holdTimer);
      }
      el.style.left = Math.max(4, originX + dx) + 'px';
      el.style.top = Math.max(4, originY + dy) + 'px';
      el.style.right = 'auto';
      el.style.bottom = 'auto';
    });

    el.addEventListener('pointerup', () => {
      clearTimeout(holdTimer);
      if (!dragging) return;
      dragging = false;
      if (longPressed) { longPressed = false; return; }
      if (moved) {
        const r = el.getBoundingClientRect();
        settings.float = { x: Math.round(r.left), y: Math.round(r.top) };
        opts.onSettingsChange({ float: settings.float });
      } else {
        el.classList.add('cw-float-tap');
        window.setTimeout(() => el.classList.remove('cw-float-tap'), 460);
        toggle();
      }
    });
    el.addEventListener('wheel', (e) => {
      e.preventDefault();
      const step = (e.deltaY < 0 ? 4 : -4);
      settings.floatSize = Math.min(96, Math.max(36, (Number(settings.floatSize) || 64) + step));
      applyFloatSize(el);
      clampFloat(el);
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
    requestAnimationFrame(positionTabInd);
    requestAnimationFrame(() => inputEl && inputEl.focus());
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
