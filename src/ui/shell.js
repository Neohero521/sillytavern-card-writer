/**
 * 界面骨架：悬浮入口 + 主面板 + 扩展设置抽屉
 * 只用酒馆页面自己的 DOM，不做 iframe。
 */
import { renderChat, renderInspector, renderPreview, renderSessions, renderFloors } from './views.js';
import { escapeHtml } from '../st.js';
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



/* v329 存档列表：圆角卡片外圈「电子脉冲」长按波 */
const SL_HOLD_ENTER_MS = 480;

function slPointAt(s, W, H, r) {
  const lw = W - 2 * r, lh = H - 2 * r, arc = Math.PI * r / 2;
  const P = 2 * lw + 2 * lh + 4 * arc;
  s = ((s % P) + P) % P;
  if (s < lw) return { x: r + s, y: 0, nx: 0, ny: -1 };
  s -= lw;
  if (s < arc) { const a = -Math.PI / 2 + s / r; return { x: W - r + r * Math.cos(a), y: r + r * Math.sin(a), nx: Math.cos(a), ny: Math.sin(a) }; }
  s -= arc;
  if (s < lh) return { x: W, y: r + s, nx: 1, ny: 0 };
  s -= lh;
  if (s < arc) { const a = s / r; return { x: W - r + r * Math.cos(a), y: H - r + r * Math.sin(a), nx: Math.cos(a), ny: Math.sin(a) }; }
  s -= arc;
  if (s < lw) return { x: W - r - s, y: H, nx: 0, ny: 1 };
  s -= lw;
  if (s < arc) { const a = Math.PI / 2 + s / r; return { x: r + r * Math.cos(a), y: H - r + r * Math.sin(a), nx: Math.cos(a), ny: Math.sin(a) }; }
  s -= arc;
  if (s < lh) return { x: 0, y: H - r - s, nx: -1, ny: 0 };
  s -= lh;
  const a = Math.PI + s / r;
  return { x: r + r * Math.cos(a), y: r + r * Math.sin(a), nx: Math.cos(a), ny: Math.sin(a) };
}

function slWaveOff(s, t) {
  return 3.1 * Math.sin(s * 0.145 + t * 3.1) + 1.7 * Math.sin(s * 0.052 - t * 1.9);
}

function slStrokeWave(ctx, W, H, pr, t, lit, r) {
  const N = Math.max(200, Math.round((W + H) * 2));
  const P = 2 * (W - 2 * r) + 2 * (H - 2 * r) + 2 * Math.PI * r;
  const count = lit ? Math.max(3, Math.round(N * pr)) : N;
  ctx.beginPath();
  for (let k = 0; k <= count; k++) {
    const ss = k / N * P;
    const p = slPointAt(ss, W, H, r);
    const wv = slWaveOff(ss, t);
    const x = p.x + p.nx * wv, y = p.y + p.ny * wv;
    if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  if (!lit) ctx.closePath();
  ctx.stroke();
}

function slDrawWave(cv, W, H, pr, t) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) {
    cv.width = Math.round(W * dpr);
    cv.height = Math.round(H * dpr);
    cv.style.width = W + 'px';
    cv.style.height = H + 'px';
  }
  const ctx = cv.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  const inset = 5;
  const ww = Math.max(8, W - inset * 2), hh = Math.max(8, H - inset * 2);
  ctx.save();
  ctx.translate(inset, inset);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const r = 13;
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = 'rgba(70,120,225,.22)';
  ctx.shadowBlur = 0;
  slStrokeWave(ctx, ww, hh, 0, t, false, r);
  if (pr > 0.001) {
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = 'rgba(140,185,255,.96)';
    ctx.shadowColor = 'rgba(95,155,255,.95)';
    ctx.shadowBlur = 9;
    slStrokeWave(ctx, ww, hh, pr, t, true, r);
  }
  ctx.shadowBlur = 0;
  ctx.lineCap = 'round';
  const P = 2 * (ww - 2 * r) + 2 * (hh - 2 * r) + 2 * Math.PI * r;
  const headS = pr * P;
  const hp = slPointAt(headS, ww, hh, r);
  const hw = slWaveOff(headS, t);
  ctx.beginPath();
  ctx.arc(hp.x + hp.nx * hw, hp.y + hp.ny * hw, 3, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(240,248,255,1)';
  ctx.shadowColor = 'rgba(120,175,255,1)';
  ctx.shadowBlur = 15;
  ctx.fill();
  for (let d = 0; d < 2; d++) {
    const sp = ((pr * P * 0.65 + d * P / 2 + t * 55) % P + P) % P;
    if (pr > 0.02 && sp > pr * P) continue;
    const p = slPointAt(sp, ww, hh, r);
    const wv = slWaveOff(sp, t);
    ctx.beginPath();
    ctx.arc(p.x + p.nx * wv, p.y + p.ny * wv, 1.8, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(190,220,255,.95)';
    ctx.shadowColor = 'rgba(120,175,255,.9)';
    ctx.shadowBlur = 8;
    ctx.fill();
  }
  ctx.restore();
  ctx.shadowBlur = 0;
}

const V217_CSS = `
.cw-bubble { font-size: calc(13.5px * var(--cw-fs, 1)); }
.cw-msg.cw-wide { align-self: stretch; }
.cw-msg.cw-wide .cw-bubble { max-width: 100%; }
.cw-msg.cw-wide .cw-chips { max-width: 100%; }
.cw-ctx-chip { font-size: 10.5px; color: var(--cw-fg-soft); padding: 2px 7px; border-radius: 20px; border: 1px solid var(--cw-line); background: color-mix(in srgb, var(--cw-fg) 6%, transparent); white-space: nowrap; }
.cw-trace-verdict { margin: 6px 0 0 22px; font-size: 11px; line-height: 1.45; display: flex; flex-wrap: wrap; gap: 6px; color: var(--cw-fg-soft); }
.cw-trace-verdict.cw-ok { color: var(--cw-sage); }
.cw-trace-verdict.cw-fail { color: var(--cw-amber); }
.cw-trace-verdict em { font-style: normal; opacity: .8; }
.cw-plan li { list-style: none; padding: 3px 0; display: flex; gap: 6px; align-items: baseline; }
.cw-plan li[data-status="done"] { color: var(--cw-sage); }
.cw-plan li[data-status="blocked"] { color: var(--cw-amber); }
.cw-plan-err { font-style: normal; font-size: 10.5px; opacity: .75; }
.cw-phase[data-state="warn"] { color: var(--cw-amber); border-color: color-mix(in srgb, var(--cw-amber) 50%, transparent); background: rgba(245, 158, 11, .12); }
.cw-phase[data-state="fix"] { color: #c4a5ff; border-color: rgba(196, 165, 255, .45); background: rgba(154, 120, 255, .12); }
`;

function injectV217Css() {
  if (document.getElementById('cw-v217-css')) return;
  const style = document.createElement('style');
  style.id = 'cw-v217-css';
  style.textContent = V217_CSS;
  document.head.appendChild(style);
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
  let moreOpenedAt = 0;
  let menuHideTimer = 0;
  let slPage = null;
  let slListEl = null;
  let slData = { sessions: [], currentId: '' };
  let slSwipe = null;
  let slOpenItem = null;
  let slHoldEl = null;
  let slHoldTimer = 0;
  let slHoldRaf = 0;
  let slHoldStart = 0;
  let slEntering = false;
  let slLastSwipe = 0;
  let slSuppressClickUntil = 0;
  let pendingAttachments = [];
  let inputHistory = [];
  let inputHistoryIndex = -1;
  let inputHistoryDraft = '';
  let helpEl = null;
  let editorEl = null;

  function applyTheme(theme) {
    if (!root) return;
    const preference = theme === 'light' || theme === 'dark' || theme === 'auto' ? theme : 'auto';
    let resolved = preference;
    if (preference === 'auto') {
      try { resolved = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'; }
      catch (_) { resolved = 'dark'; }
    }
    settings.theme = preference;
    root.dataset.cwTheme = resolved;
    const btn = root.querySelector('#cw-more-menu [data-act="theme"]');
    if (btn) {
      const ico = btn.querySelector('.cw-ic');
      const title = btn.querySelector('span');
      const desc = btn.querySelector('em');
      if (ico) ico.outerHTML = icon(resolved === 'dark' ? 'sun' : 'moon', 16);
      if (title) title.textContent = resolved === 'dark' ? '切换浅色主题' : '切换深色主题';
      if (desc) desc.textContent = '当前：' + (preference === 'auto' ? '跟随系统 · ' : '') + (resolved === 'dark' ? '深色' : '浅色');
    }
  }

  function toggleTheme() {
    const next = root && root.dataset.cwTheme === 'light' ? 'dark' : 'light';
    applyTheme(next);
    opts.onSettingsChange({ theme: next });
  }

  function syncComposerToggles() {
    if (!root) return;
    const think = root.querySelector('[data-act="deepThink"]');
    const ref = root.querySelector('[data-act="refPriority"]');
    if (think) {
      const on = settings.deepThink !== false;
      think.classList.toggle('cw-pill-on', on);
      think.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    if (ref) {
      const on = !!settings.refPriority;
      ref.classList.toggle('cw-pill-on', on);
      ref.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
  }

  function growInput() {
    if (!inputEl) return;
    inputEl.style.height = 'auto';
    inputEl.style.height = Math.min(inputEl.scrollHeight, 168) + 'px';
  }

  function readAttachment(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      const isImage = /^image\//.test(file.type || '') || /\.(png|jpe?g|gif|webp|bmp)$/i.test(file.name || '');
      const isText = /^text\//.test(file.type || '') || /\.(txt|md|markdown|json|jsonl|ya?ml|csv|tsv|js|mjs|cjs|ts|tsx|jsx|css|html?|xml|py|rb|php|java|go|rs|c|cpp|h|hpp|lua|sql|sh|ps1|toml|ini)$/i.test(file.name || '');
      reader.onerror = () => reject(reader.error || new Error('读取失败'));
      reader.onload = () => {
        const raw = String(reader.result || '');
        const item = {
          name: file.name || '附件',
          size: file.size || 0,
          type: file.type || '',
          kind: isImage ? 'image' : (isText ? 'text' : 'binary'),
        };
        if (isImage) item.dataUrl = raw.slice(0, 2400000);
        else if (isText) item.text = raw.slice(0, 160000);
        resolve(item);
      };
      if (isImage) reader.readAsDataURL(file);
      else reader.readAsText(file);
    });
  }

  function renderPendingAttachments() {
    if (!root) return;
    const box = root.querySelector('#cw-attach-preview');
    if (!box) return;
    box.hidden = !pendingAttachments.length;
    box.innerHTML = pendingAttachments.map((a, i) => {
      const label = escapeHtml(a.name);
      return '<span class="cw-pending-file" data-kind="' + escapeHtml(a.kind) + '" title="' + label + '">' +
        icon(a.kind === 'image' ? 'image' : 'document', 12) +
        '<span>' + label + '</span><em>' + Math.max(1, Math.round((a.size || 0) / 1024)) + ' KB</em>' +
        '<button type="button" data-remove-attachment="' + i + '" aria-label="移除附件">×</button></span>';
    }).join('');
  }

  function rippleAt(el, event) {
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = event && Number.isFinite(event.clientX) ? event.clientX - rect.left : rect.width / 2;
    const y = event && Number.isFinite(event.clientY) ? event.clientY - rect.top : rect.height / 2;
    const size = Math.max(60, Math.max(rect.width, rect.height) * 1.2);
    const dot = document.createElement('span');
    dot.className = 'cw-tap-ripple';
    dot.style.width = size + 'px';
    dot.style.height = size + 'px';
    dot.style.left = x + 'px';
    dot.style.top = y + 'px';
    el.appendChild(dot);
    el.classList.remove('cw-bubble-tap');
    void el.offsetWidth;
    el.classList.add('cw-bubble-tap');
    setTimeout(() => {
      dot.remove();
      el.classList.remove('cw-bubble-tap');
    }, 620);
  }

  function openEditorDialog({ title, value, multiline, onSave }) {
    if (!root) return;
    closeEditorDialog();
    editorEl = document.createElement('div');
    editorEl.className = 'cw-edit-mask';
    editorEl.innerHTML =
      '<form class="cw-edit-card">' +
      '<div class="cw-edit-head"><b>' + escapeHtml(title || '编辑') + '</b><button type="button" data-edit-close aria-label="关闭">×</button></div>' +
      '<textarea spellcheck="false"' + (multiline ? '' : ' rows="3"') + '>' + escapeHtml(value || '') + '</textarea>' +
      '<div class="cw-edit-foot"><span>↑/↓ 可翻输入历史；Esc 取消</span><button type="button" class="cw-btn" data-edit-close>取消</button><button type="submit" class="cw-btn cw-primary">保存</button></div>' +
      '</form>';
    root.appendChild(editorEl);
    const ta = editorEl.querySelector('textarea');
    editorEl.querySelectorAll('[data-edit-close]').forEach((b) => b.addEventListener('click', closeEditorDialog));
    editorEl.addEventListener('pointerdown', (e) => { if (e.target === editorEl) closeEditorDialog(); });
    editorEl.querySelector('form').addEventListener('submit', (e) => {
      e.preventDefault();
      const next = ta.value;
      closeEditorDialog();
      if (typeof onSave === 'function') onSave(next);
    });
    requestAnimationFrame(() => {
      ta.focus();
      ta.setSelectionRange(ta.value.length, ta.value.length);
      ta.style.height = Math.min(Math.max(110, ta.scrollHeight), Math.min(420, window.innerHeight * .55)) + 'px';
    });
  }

  function closeEditorDialog() {
    if (editorEl) editorEl.remove();
    editorEl = null;
  }

  function showHelp() {
    if (!root) return;
    if (helpEl) helpEl.remove();
    helpEl = document.createElement('div');
    helpEl.className = 'cw-edit-mask';
    helpEl.innerHTML =
      '<div class="cw-edit-card cw-help-card">' +
      '<div class="cw-edit-head"><b>' + icon('key', 15) + ' 键盘快捷键</b><button type="button" aria-label="关闭">×</button></div>' +
      '<div class="cw-help-grid">' +
      '<span>Ctrl / ⌘ + Enter</span><b>发送消息</b>' +
      '<span>Enter</span><b>换行（移动端同样）</b>' +
      '<span>↑ / ↓</span><b>翻输入历史</b>' +
      '<span>Ctrl / ⌘ + S</span><b>写入酒馆角色卡</b>' +
      '<span>?</span><b>打开快捷键</b>' +
      '<span>Esc</span><b>关闭菜单 / 编辑框</b>' +
      '</div></div>';
    root.appendChild(helpEl);
    const closeHelp = () => { if (helpEl) helpEl.remove(); helpEl = null; };
    helpEl.querySelector('button').addEventListener('click', closeHelp);
    helpEl.addEventListener('pointerdown', (e) => { if (e.target === helpEl) closeHelp(); });
  }

  function ensureRoot() {
    if (root && document.body.contains(root)) return root;
    root = document.createElement('div');
    root.className = 'cw-root';
    injectV217Css();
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
      quickMenuItem('floatMenuBack', QM_ICONS.list, '返回上次', '继续刚才那张卡'),
      quickMenuItem('floatMenuNew', QM_ICONS.new, '新卡创作', '从零开始一张新卡'),
      '    <div class="cw-qm-divider"></div>',
      quickMenuItem('floatMenuHide', QM_ICONS.hide, '隐藏图标', '刷新页面后恢复', 'cw-qm-danger'),
      '  </div>',
      '</div>',
      '<input id="cw-float-icon-file" type="file" accept="image/*" hidden>',
      '<input id="cw-files" type="file" multiple hidden>',
      '<div class="cw-panel" id="cw-panel" hidden>',
        '  <header class="cw-head">',
        '    <div class="cw-head-brand">',
        '      <span class="cw-logo-glow"></span>',
        '      <span class="cw-logo">', icon('bolt', 18), '</span>',
        '      <div class="cw-brand-stack"><div class="cw-brand-line"><span class="cw-brand">我的写卡器</span><span class="cw-ver">v' + version + '</span><span class="cw-agent">· Agent</span></div><div class="cw-head-status" id="cw-status">已保存</div></div>',
        '    </div>',
        '    <div class="cw-head-right">',
        '      <div class="cw-phase" id="cw-phase" data-state="idle"><span class="cw-phase-dot"></span><span id="cw-phase-text">待命</span></div>',
        '      <div class="cw-more-wrap" id="cw-more-wrap">',
        '        <button class="cw-more-btn" data-act="more" aria-label="更多设置" aria-expanded="false" title="更多：工作区 / 偏好 / 会话">', icon('menu', 15), '<span>更多</span></button>',
        '        <div class="cw-more-menu" id="cw-more-menu" role="menu" hidden>',
        '          <div class="cw-more-label">本轮</div>',
        '          <div class="cw-mstats">',
        '            <span class="cw-mstat"><b id="cw-mstat-fields">0</b><i>字段</i></span>',
        '            <span class="cw-mstat"><b id="cw-mstat-regex">0</b><i>正则</i></span>',
        '            <span class="cw-mstat"><b id="cw-mstat-scripts">0</b><i>脚本</i></span>',
        '            <span class="cw-mstat"><b id="cw-mstat-rounds">0</b><i>轮次</i></span>',
        '          </div>',
        '          <div class="cw-more-sep"></div>',
        '          <div class="cw-more-label">工作区</div>',
        '          <button class="cw-more-item" data-act="saveCard" role="menuitem">', icon('save', 16), '<span>写入酒馆角色卡</span></button>',
        '          <button class="cw-more-item" data-act="import" role="menuitem">', icon('folderOpen', 16), '<span>导入现有角色卡</span><em>JSON / PNG</em></button>',
        '          <button class="cw-more-item" data-act="slots" role="menuitem">', icon('folderOpen', 16), '<span>存档列表</span><em>查看全部存档 / 切换</em></button>',
        '          <button class="cw-more-item" data-act="floors" role="menuitem">', icon('layers', 16), '<span>楼层</span><em>回到之前的版本</em></button>',
        '          <div class="cw-more-sep"></div>',
        '          <div class="cw-more-label">偏好</div>',
        '          <button class="cw-more-item" data-act="settings" role="menuitem">', icon('settings', 16), '<span>写卡器设置</span><em>Agent · 资产 · 悬浮图标</em></button>',
        '          <button class="cw-more-item" data-act="theme" role="menuitem">', icon('moon', 16), '<span>切换主题</span><em>深色 / 浅色</em></button>',
        '          <button class="cw-more-item" data-act="tab" data-tab="inspector" role="menuitem">', icon('sliders', 16), '<span>发送内容</span><em>本轮发给 AI 的内容</em></button>',
        '          <button class="cw-more-item" data-act="tab" data-tab="preview" role="menuitem">', icon('eye', 16), '<span>切换预览</span><em>角色卡装配结果</em></button>',
        '          <button class="cw-more-item" data-act="exportChat" role="menuitem">', icon('fileExport', 16), '<span>导出聊天记录</span><em>JSON 备份</em></button>',
        '          <button class="cw-more-item" data-act="exportReport" role="menuitem">', icon('fileExport', 16), '<span>导出会话复盘</span><em>逐轮用量 / 门禁</em></button>',
        '          <button class="cw-more-item" data-act="help" role="menuitem">', icon('key', 16), '<span>键盘快捷键</span><em>?</em></button>',
        '          <div class="cw-more-sep"></div>',
        '          <div class="cw-more-label">会话</div>',
        '          <button class="cw-more-item" data-act="reset" role="menuitem">', icon('plus', 16), '<span>新卡创作</span><em>从零开始一张新卡</em></button>',
        '          <button class="cw-more-item cw-more-danger" data-act="close" role="menuitem">', icon('close', 16), '<span>关闭写卡器</span></button>',
        '        </div>',
        '      </div>',
        '      <button class="cw-hbtn cw-hbtn-ic cw-hbtn-slots" data-act="slots" title="存档列表" aria-label="存档列表">', icon('folderOpen', 16), '</button>',
        '    </div>',
        '  </header>',
        '  <div class="cw-tabs" id="cw-tabs" role="tablist" aria-label="写卡器面板">',
        '    <span class="cw-tab-ind" id="cw-tab-ind"></span>',
        '    <button class="cw-tab" data-tab="inspector" role="tab">', icon('sliders', 13), '<span>发送内容</span></button>',
        '    <button class="cw-tab cw-tab-on" data-tab="chat" role="tab">', icon('chat', 13), '<span>对话</span></button>',
        '    <button class="cw-tab" data-tab="preview" role="tab">', icon('eye', 13), '<span>预览</span></button>',
        '    <button class="cw-tab" data-tab="slots" role="tab">', icon('folderOpen', 13), '<span>存档</span></button>',
        '  </div>',
        '  <span class="cw-swipe-ind" id="cw-swipe-ind"></span>',
        '  <div class="cw-body" data-tab="chat">',
        '    <aside class="cw-col cw-inspector" role="tabpanel"></aside>',
        '    <main class="cw-col cw-main">',
        '      <div class="cw-quickbar" aria-label="Agent 快捷指令">',
        '        <button type="button" data-example="检查当前卡，先读取已有字段和资产，列出缺口，然后补到可以直接开聊。">检查成品</button>',
        '        <button type="button" data-example="围绕当前卡补全世界观世界书条目；先读取已有条目，避免重复，再写入缺口。">补世界书</button>',
        '        <button type="button" data-example="给当前卡补齐 MVU 变量结构、初始变量、更新规则和状态栏；固定层由面板铺，你只写内容。">补 MVU</button>',
        '        <button type="button" data-example="检查当前正则和脚本，先 read 原文，再只修有问题的部分，不要整段重写。">查资产</button>',
        '      </div>',
        '      <div class="cw-log" id="cw-log"></div>',
        '      <button type="button" class="cw-jump" data-act="jumpLatest" hidden>', icon('arrowDown', 13), '<span>新消息</span></button>',
        '      <div class="cw-compose">',
        '        <div class="cw-compose-box">',
        '          <div class="cw-attach-preview" id="cw-attach-preview" hidden></div>',
        '          <textarea id="cw-input" rows="1" placeholder="说出角色、世界或要改的资产…"></textarea>',
        '          <div class="cw-compose-bar">',
        '            <div class="cw-compose-left">',
        '              <button class="cw-tool-btn" data-act="attach" title="添加文件附件">', icon('plus', 16), '</button>',
        '              <button class="cw-pill" data-act="deepThink" title="思考实时展开">', icon('sparkle', 12), '深度思考</button>',
        '              <button class="cw-pill" data-act="refPriority" title="优先读取附件与现有资产">', icon('book', 12), '资料优先</button>',
        '              <span class="cw-ctx-chip" id="cw-ctx-chip" title="本轮提示词占用" hidden></span>',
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
        '    <aside class="cw-col cw-preview" role="tabpanel"></aside>',
        '    <section class="cw-col cw-sl-page" id="cw-sl-page" role="tabpanel" aria-label="存档列表" hidden>',
        '      <div class="cw-sl-wrap"><div class="cw-sl-list" id="cw-sl-list"></div></div>',
        '    </section>',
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
    try { root.style.setProperty('--cw-fs', String(Number(settings.fontScale) || 1)); } catch (_) { /* ignore */ }

    panel = root.querySelector('#cw-panel');
    logEl = root.querySelector('#cw-log');
    inputEl = root.querySelector('#cw-input');
    statusEl = root.querySelector('#cw-status');
    phaseEl = root.querySelector('#cw-phase');
    slotsEl = root.querySelector('#cw-slots');
    floorsEl = root.querySelector('#cw-floors');
    slPage = root.querySelector('#cw-sl-page');
    slListEl = root.querySelector('#cw-sl-list');
    bindSlPage();
    bindSlGlobalGuards();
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
    const attachFile = root.querySelector('#cw-files');
    if (attachFile) {
      attachFile.addEventListener('change', async () => {
        const files = Array.from(attachFile.files || []).slice(0, 12);
        attachFile.value = '';
        if (!files.length) return;
        await Promise.all(files.map(async (file) => {
          try {
            const item = await readAttachment(file);
            pendingAttachments.push(item);
          } catch (err) {
            if (window.toastr) window.toastr.error('读取附件失败：' + (err.message || err), '写卡器');
          }
        }));
        renderPendingAttachments();
      });
    }
    document.addEventListener('pointerdown', (e) => {
      const menu = root.querySelector('#cw-float-menu');
      if (!menu || menu.hidden) return;
      if (e.target.closest('#cw-float-menu') || e.target.closest('#cw-float')) return;
      if (Date.now() - menuOpenedAt < 450) return;
      hideFloatMenu();
    }, true);

    // 安卓 WebView 上 click 偶尔会被长按/合成事件吞掉：存档入口直接在 pointerdown 就打开
    root.addEventListener('pointerdown', (e) => {
      const btn = e.target.closest('[data-act="slots"], [data-act="floatMenuSlots"]');
      if (!btn) return;
      e.preventDefault();
      openSlPage();
    }, true);

    root.addEventListener('click', (e) => {
      if (e.target.closest('[data-act="more"]')) { toggleMoreMenu(); return; }
      if (!e.target.closest('.cw-more-wrap')) hideMoreMenu();
      const tab = e.target.closest('.cw-tab');
      if (tab) {
        setActiveTab(tab.dataset.tab);
        return;
      }
      const btn = e.target.closest('[data-act]');
      if (!btn) return;
      const act = btn.dataset.act;
      if (act === 'more') return;
      if (act !== 'floatMenuSlots' && act !== 'floatMenuHide') hideMoreMenu();
      if (act === 'close') close();
      if (act === 'tab') setActiveTab(btn.dataset.tab || 'chat');
      if (act === 'saveCard' && opts.onSaveCard) opts.onSaveCard();
      if (act === 'settings') openSettings();
      if (act === 'theme') toggleTheme();
      if (act === 'exportChat' && opts.onExportChat) opts.onExportChat();
      if (act === 'exportReport' && opts.onExportReport) opts.onExportReport();
      if (act === 'help') showHelp();
      if (act === 'jumpLatest') {
        if (logEl) logEl.scrollTo({ top: logEl.scrollHeight, behavior: 'smooth' });
        if (logEl) logEl.classList.remove('cw-can-scroll-up');
      }
      if (act === 'settingsClose') closeSettings();
      if (act === 'slots') openSlPage();
      if (act === 'floors') {
        if (floorsEl) floorsEl.hidden = !floorsEl.hidden;
        if (slotsEl) slotsEl.hidden = true;
      }
      if (act === 'import') {
        const inp = root.querySelector('#cw-file');
        if (inp) inp.click();
      }
      if (act === 'attach') {
        const inp = root.querySelector('#cw-files');
        if (inp) inp.click();
      }
      if (act === 'deepThink') {
        settings.deepThink = settings.deepThink === false;
        syncComposerToggles();
        opts.onSettingsChange({ deepThink: settings.deepThink });
      }
      if (act === 'refPriority') {
        settings.refPriority = !settings.refPriority;
        syncComposerToggles();
        opts.onSettingsChange({ refPriority: settings.refPriority });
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
      if (act === 'floatMenuSlots') openSlPage();
      if (act === 'floatMenuBack') {
        hideFloatMenu(true);
        closeSlPage(true);
        if (panel.hidden) open(true);
        else setActiveTab('chat');
      }
      if (act === 'floatMenuNew') {
        hideFloatMenu(true);
        closeSlPage(true);
        if (panel.hidden) open(true);
        opts.onReset();
      }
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
        closeSlPage(true);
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

    root.addEventListener('click', async (e) => {
      const codeBtn = e.target.closest('.cw-code-copy');
      if (codeBtn) {
        e.preventDefault();
        e.stopPropagation();
        const txt = codeBtn.closest('pre')?.querySelector('code')?.textContent || '';
        try {
          await navigator.clipboard.writeText(txt);
          codeBtn.classList.add('cw-copied');
          setTimeout(() => codeBtn.classList.remove('cw-copied'), 1000);
        } catch (_) { /* ignore */ }
        return;
      }

      const removeAtt = e.target.closest('[data-remove-attachment]');
      if (removeAtt) {
        pendingAttachments.splice(Number(removeAtt.dataset.removeAttachment), 1);
        renderPendingAttachments();
        return;
      }

      const msgAct = e.target.closest('[data-msg-act]');
      if (msgAct) {
        e.preventDefault();
        e.stopPropagation();
        const messageEl = msgAct.closest('.cw-msg');
        const index = Number(messageEl?.dataset.msgIndex);
        const role = messageEl?.dataset.msgRole || 'assistant';
        const act = msgAct.dataset.msgAct;
        const bubble = messageEl?.querySelector('.cw-bubble');
        const text = messageEl?.dataset.rawText || bubble?.dataset.rawText || bubble?.textContent || '';
        messageEl?.classList.remove('cw-actions-open');
        if (act === 'copy') {
          try {
            await navigator.clipboard.writeText(text);
            if (window.toastr) window.toastr.success('已复制消息原文', '写卡器');
          } catch (_) {
            if (window.toastr) window.toastr.warning('浏览器拦截了剪贴板，请手动选择文本', '写卡器');
          }
          return;
        }
        if (act === 'edit') {
          openEditorDialog({
            title: '修改消息',
            value: text,
            multiline: true,
            onSave: (value) => opts.onEditMessage && opts.onEditMessage(index, role, value),
          });
          return;
        }
        if (act === 'wide') {
          messageEl?.classList.toggle('cw-wide');
          messageEl?.classList.remove('cw-actions-open');
          return;
        }
        if (opts.onMessageAction) opts.onMessageAction(index, role, act);
        return;
      }

      const bubble = e.target.closest('.cw-bubble');
      if (bubble && logEl && logEl.contains(bubble)) {
        if (e.target.closest('button,a,input,textarea,select,pre,.cw-thought > summary')) return;
        try {
          if (String(window.getSelection() || '').trim()) return;
        } catch (_) { /* ignore */ }
        const message = bubble.closest('.cw-msg');
        if (!message) return;
        const wasOpen = message.classList.contains('cw-actions-open');
        logEl.querySelectorAll('.cw-msg.cw-actions-open').forEach((el) => el.classList.remove('cw-actions-open'));
        if (!wasOpen) {
          message.classList.add('cw-actions-open');
          rippleAt(bubble, e);
        }
        return;
      }
      if (e.target === logEl || (logEl && !e.target.closest('.cw-msg'))) {
        logEl?.querySelectorAll('.cw-msg.cw-actions-open').forEach((el) => el.classList.remove('cw-actions-open'));
      }
    });

    root.addEventListener('click', (e) => {
      if (e.target.closest('[data-focus-input]')) { if (inputEl) inputEl.focus(); return; }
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
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.isComposing) {
        e.preventDefault();
        doSend();
        return;
      }
      if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && !e.isComposing && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (!inputHistory.length) return;
        e.preventDefault();
        if (e.key === 'ArrowUp') {
          if (inputHistoryIndex === -1) {
            inputHistoryDraft = inputEl.value;
            inputHistoryIndex = inputHistory.length - 1;
          } else if (inputHistoryIndex > 0) {
            inputHistoryIndex -= 1;
          }
          inputEl.value = inputHistory[inputHistoryIndex] || '';
        } else if (inputHistoryIndex !== -1) {
          inputHistoryIndex += 1;
          if (inputHistoryIndex >= inputHistory.length) {
            inputHistoryIndex = -1;
            inputEl.value = inputHistoryDraft;
          } else {
            inputEl.value = inputHistory[inputHistoryIndex] || '';
          }
        }
        growInput();
      }
    });
    inputEl.addEventListener('input', () => {
      inputHistoryIndex = -1;
      growInput();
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
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && String(e.key).toLowerCase() === 's') {
        if (panel && !panel.hidden) {
          e.preventDefault();
          if (opts.onSaveCard) opts.onSaveCard();
        }
      }
      if (e.key === '?' && panel && !panel.hidden) {
        const t = e.target;
        if (!(t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable))) {
          e.preventDefault();
          showHelp();
        }
      }
      if (e.key !== 'Escape') return;
      if (editorEl) { closeEditorDialog(); return; }
      if (helpEl) { helpEl.remove(); helpEl = null; return; }
      const menu = root.querySelector('#cw-float-menu');
      if (menu && !menu.hidden) { hideFloatMenu(true); return; }
      if (slPage && !slPage.hidden) { closeSlPage(true); return; }
      if (panel && !panel.hidden) close();
    });

    applyRect();
    applyTheme(settings.theme || 'dark');
    syncComposerToggles();
    renderPendingAttachments();
    if (logEl) {
      logEl.addEventListener('scroll', () => {
        const nearBottom = logEl.scrollHeight - logEl.scrollTop - logEl.clientHeight < 90;
        const jump = root.querySelector('.cw-jump');
        if (jump) jump.hidden = nearBottom;
      }, { passive: true });
    }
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

  /** 三页横向排列：发送内容(0) / 对话(1) / 预览(2)，用像素 transform 跟手；存档页是独立一级页，不参与横滑 */
  function layoutPanels(dx) {
    const parts = panelParts();
    if (!parts) return;
    if (!isMobileLayout() || parts.body.dataset.tab === 'slots') {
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

  function updateMoreStats(data) {
    if (!root) return;
    const draft = (data && data.draft) || {};
    const keyList = ['name','description','personality','scenario','first_mes','mes_example','creator_notes','system_prompt','post_history_instructions'];
    const fields = keyList.filter((k) => String(draft[k] || '').trim()).length;
    const regexes = (data && data.resources && Array.isArray(data.resources.regex)) ? data.resources.regex.length : 0;
    const scripts = (data && Array.isArray(data.scripts)) ? data.scripts.length : 0;
    const rounds = (data && Array.isArray(data.plan)) ? data.plan.length : 0;
    const set = (id, val) => { const el = root.querySelector('#' + id); if (el) el.textContent = String(val); };
    set('cw-mstat-fields', fields);
    set('cw-mstat-regex', regexes);
    set('cw-mstat-scripts', scripts);
    set('cw-mstat-rounds', rounds);
  }

  function setActiveTab(tab) {
    const parts = panelParts();
    if (!parts) return;
    const next = tab === 'inspector' || tab === 'preview' || tab === 'slots' ? tab : 'chat';
    parts.body.dataset.tab = next;
    if (next === 'slots') {
      try { ensureSlPage(); } catch (_) {}
      if (slPage) {
        slPage.hidden = false;
        slPage.classList.add('cw-sl-open');
      }
      try { renderSlPage(); } catch (_) {}
    } else if (slPage) {
      slPage.hidden = true;
      slPage.classList.remove('cw-sl-open');
    }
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
    if ((!text && !pendingAttachments.length) || busy) return;
    if (text) {
      inputHistory = inputHistory.filter((x) => x !== text).concat(text).slice(-40);
      inputHistoryIndex = -1;
    }
    const attachments = pendingAttachments.map((a) => Object.assign({}, a));
    inputEl.value = '';
    growInput();
    pendingAttachments = [];
    renderPendingAttachments();
    opts.onSend(text, attachments);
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


  /* v329 存档列表：打开即整页列表，长按卡片进入，左滑删除 */
  function slToast(type, msg) {
    try {
      const t = window.toastr && window.toastr[type];
      if (typeof t === 'function') t(msg, '写卡器');
    } catch (_) {}
  }

  function slTime(ts) {
    try {
      const d = new Date(ts || Date.now());
      const p2 = (n) => (n < 10 ? '0' : '') + n;
      return (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + p2(d.getHours()) + ':' + p2(d.getMinutes());
    } catch (_) { return ''; }
  }

  function slVisible(s) {
    if (!s) return false;
    const draftName = s.draft && s.draft.name;
    const msgs = (s.history || []).length;
    const fallbackName = s.name && s.name !== '未命名草稿' ? s.name : '';
    const name = String(draftName || fallbackName || '').trim();
    if (name || msgs > 0) return true;
    // 只有草稿字段、还没聊过天的新卡在列表里也必须看得见（原版按卡内容判空白）
    const d = s.draft || {};
    const fields = ['description','personality','scenario','first_mes','mes_example','creator_notes','system_prompt','post_history_instructions'];
    if (fields.some((k) => String(d[k] || '').trim())) return true;
    if (Array.isArray(d.tags) && d.tags.length) return true;
    if (Array.isArray(d.alternate_greetings) && d.alternate_greetings.length) return true;
    if (Array.isArray(s.scripts) && s.scripts.length) return true;
    if (Array.isArray(s.regexes) && s.regexes.length) return true;
    return false;
  }

  function slName(s) {
    return String((s.draft && s.draft.name) || s.name || '未命名存档').trim() || '未命名存档';
  }

  function slItemHTML(s, isCurrent) {
    const name = escapeHtml(slName(s));
    const msgs = (s.history || []).length;
    const sub = escapeHtml((msgs ? msgs + ' 条消息 · ' : '') + slTime(s.updatedAt));
    const id = escapeHtml(s.id);
    return '<div class="cw-sl-item" data-enter="' + id + '"' + (isCurrent ? ' data-current="1"' : '') + '>' +
      '<button type="button" class="cw-sl-delbtn" data-del="' + id + '">删除</button>' +
      '<div class="cw-sl-face"><div class="cw-sl-main">' +
        '<div class="cw-sl-nm">' + name + '</div>' +
        '<div class="cw-sl-mt">' + sub + '</div>' +
      '</div></div>' +
      '<canvas class="cw-sl-wc"></canvas>' +
    '</div>';
  }

  function renderSlPage() {
    if (!slListEl) return;
    cancelSlHold();
    slSwipe = null;
    slOpenItem = null;
    const all = (slData.sessions || []).filter(slVisible);
    const curId = slData.currentId;
    const cur = all.find((s) => s.id === curId) || null;
    const rest = all.filter((s) => s.id !== curId);
    const ordered = cur ? [cur].concat(rest) : rest;
    if (!ordered.length) {
      slListEl.innerHTML = '<div class="cw-sl-empty">还没有存档<br>点一下悬浮图标就能开一张新卡</div>';
      return;
    }
    slListEl.innerHTML = ordered.map((s) => slItemHTML(s, s.id === curId)).join('');
  }

  function ensureSlPage() {
    if (!slPage) {
      slPage = document.createElement('section');
      slPage.className = 'cw-col cw-sl-page';
      slPage.id = 'cw-sl-page';
      slPage.setAttribute('role', 'tabpanel');
      slPage.setAttribute('aria-label', '存档列表');
      slPage.hidden = true;
      slPage.innerHTML = '<div class="cw-sl-wrap"><div class="cw-sl-list" id="cw-sl-list"></div></div>';
      bindSlPage();
      const body = root && root.querySelector('.cw-body');
      if (body) body.appendChild(slPage);
    }
    // 存档列表是写卡器面板里的一级页，不再浮在整个面板之上；
    // 由 .cw-body[data-tab="slots"] 控制显示，header 与页签保持原样。
    const body = root && root.querySelector('.cw-body');
    if (body && slPage.parentNode !== body) body.appendChild(slPage);
    slPage.style.cssText = '';
    slListEl = slPage.querySelector('#cw-sl-list');
  }

  function openSlPage() {
    try { ensureSlPage(); } catch (_) {}
    if (!slPage) return;
    // 先把列表页画出来，再做关设置/开面板这些可能失败的动作。
    // 以前先 open(true) 再显示列表，只要开面板那一步抛错，用户就完全看不到列表。
    try { if (panel && panel.hidden) open(true); } catch (_) {}
    try { setActiveTab('slots'); } catch (_) {}
    try {
      renderSlPage();
    } catch (err) {
      console.warn('[写卡器] 存档列表渲染失败', err);
      if (slListEl) slListEl.innerHTML = '<div class="cw-sl-empty">还没有存档<br>点一下悬浮图标就能开一张新卡</div>';
    }
    if (slListEl) slListEl.scrollTop = 0;
    try { closeSettings(); } catch (_) {}
    try { hideFloatMenu(true); } catch (_) {}
    try { hideMoreMenu(true); } catch (_) {}
    // 打开瞬间先画一次，再用最新落盘数据补一遍，避免列表读到旧快照变成空白
    try {
      const pending = opts.onListSessions ? opts.onListSessions() : null;
      if (pending && typeof pending.then === 'function') {
        pending.then((data) => {
          if (!data || !slPage || slPage.hidden) return;
          if (slHoldEl || slSwipe || slOpenItem) return;
          slData = data;
          renderSlPage();
        }).catch(() => {});
      }
    } catch (_) {}
  }

  function closeSlPage(immediate) {
    cancelSlHold();
    slSwipe = null;
    slOpenItem = null;
    if (!slPage) return;
    slPage.classList.remove('cw-sl-open');
    slPage.hidden = true;
    const parts = panelParts();
    if (panel && !panel.hidden && parts && parts.body.dataset.tab === 'slots') {
      setActiveTab('chat');
    }
  }

  function cancelSlHold() {
    if (slHoldTimer) { clearTimeout(slHoldTimer); slHoldTimer = 0; }
    if (slHoldRaf) { cancelAnimationFrame(slHoldRaf); slHoldRaf = 0; }
    if (slHoldEl) {
      slHoldEl.classList.remove('cw-sl-hold');
      const cv = slHoldEl.querySelector('.cw-sl-wc');
      if (cv) { try { const c = cv.getContext('2d'); if (c) c.clearRect(0, 0, cv.width, cv.height); } catch (_) {} }
      slHoldEl = null;
    }
  }

  function startSlWave(item) {
    const cv = item.querySelector('.cw-sl-wc');
    if (!cv) return;
    const t0 = Date.now();
    const W = item.clientWidth, H = item.clientHeight;
    const frame = () => {
      if (slHoldEl !== item) return;
      const pr = Math.min(1, (Date.now() - t0) / SL_HOLD_ENTER_MS);
      slDrawWave(cv, W, H, pr, (Date.now() - t0) / 1000);
      slHoldRaf = requestAnimationFrame(frame);
    };
    frame();
  }

  function slSnap(item, open) {
    if (!item) return;
    const face = item.querySelector('.cw-sl-face');
    if (!face) return;
    face.style.transform = open ? 'translateX(-88px)' : 'translateX(0)';
    item.setAttribute('data-open', open ? '1' : '0');
  }

  function slCloseOpen(except) {
    if (slOpenItem && slOpenItem !== except) slSnap(slOpenItem, false);
    if (!except) slOpenItem = null;
  }

  function enterSlItem(id) {
    if (!id) return;
    if (id === slData.currentId) { closeSlPage(true); return; }
    if (slEntering) return;
    slEntering = true;
    slLastSwipe = Date.now();
    slSuppressClickUntil = Math.max(slSuppressClickUntil, Date.now() + 900);
    closeSlPage(true);
    Promise.resolve(opts.onLoadSession && opts.onLoadSession(id))
      .catch((err) => slToast('error', '载入失败：' + (err && err.message ? err.message : err)))
      .finally(() => { slEntering = false; });
  }

  function deleteSlItem(id) {
    if (!id || !opts.onDeleteSession) return;
    Promise.resolve(opts.onDeleteSession(id))
      .then(() => {
        slOpenItem = null;
        slToast('info', '存档已删除');
        renderSlPage();
      })
      .catch((err) => slToast('error', '删除失败：' + (err && err.message ? err.message : err)));
  }

  function bindSlGlobalGuards() {
    if (document.__cwSlClickGuard) return;
    document.__cwSlClickGuard = true;
    // 长按进入后列表已收起，合成 click 会落到下面的聊天/头像上；原版在文档级吞掉这一下
    document.addEventListener('click', (e) => {
      if (Date.now() < slSuppressClickUntil) {
        try { e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation(); } catch (_) {}
      }
    }, true);
    // 松手后把 900ms 的抑制窗口收短，避免进入存档后点击头像/顶栏一段时间没反应
    ['pointerup', 'touchend', 'mouseup'].forEach((uev) => {
      document.addEventListener(uev, () => {
        if (slSuppressClickUntil && Date.now() < slSuppressClickUntil) {
          slSuppressClickUntil = Math.min(slSuppressClickUntil, Date.now() + 300);
        }
      }, true);
    });
  }

  function bindSlPage() {
    if (!slPage || slPage.dataset.bound === '1') return;
    slPage.dataset.bound = '1';

    slPage.addEventListener('contextmenu', (e) => e.preventDefault());
    slPage.addEventListener('selectstart', (e) => e.preventDefault());
    slPage.addEventListener('dragstart', (e) => e.preventDefault());

    slPage.addEventListener('pointerdown', (e) => {
      if (slEntering) return;
      const del = e.target.closest && e.target.closest('.cw-sl-delbtn');
      if (del) return;
      const item = e.target.closest && e.target.closest('.cw-sl-item');
      if (!item) return;
      if (e.button != null && e.button !== 0) return;
      if (slSwipe) return;
      cancelSlHold();
      slSwipe = {
        pid: e.pointerId,
        item,
        x0: e.clientX,
        y0: e.clientY,
        off: item.getAttribute('data-open') === '1' ? -88 : 0,
        horiz: false,
        moved: false,
        entered: false,
      };
      try { if (item.setPointerCapture && e.pointerId != null) item.setPointerCapture(e.pointerId); } catch (_) {}
      slHoldStart = Date.now();
      slHoldEl = item;
      item.classList.add('cw-sl-hold');
      startSlWave(item);
      slHoldTimer = setTimeout(() => {
        slHoldTimer = 0;
        if (!slSwipe || slSwipe.horiz || slSwipe.moved) return;
        if (slPage.hidden) { cancelSlHold(); return; }
        const key = item.getAttribute('data-enter');
        slSwipe.entered = true;
        slLastSwipe = Date.now();
        slSuppressClickUntil = Date.now() + 900;
        try { if (navigator && navigator.vibrate) navigator.vibrate(14); } catch (_) {}
        cancelSlHold();
        slCloseOpen(null);
        enterSlItem(key);
      }, SL_HOLD_ENTER_MS);
    });

    slPage.addEventListener('pointermove', (e) => {
      const sw = slSwipe;
      if (!sw || sw.entered) return;
      if (sw.pid != null && e.pointerId !== sw.pid) return;
      const dx = e.clientX - sw.x0, dy = e.clientY - sw.y0;
      if (!sw.horiz && Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) + 4) {
        sw.horiz = true;
        cancelSlHold();
        if (sw.item !== slOpenItem) slCloseOpen(sw.item);
        sw.item.setAttribute('data-swiping', '1');
      } else if (!sw.horiz && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) {
        sw.moved = true;
        cancelSlHold();
      }
      if (!sw.horiz) return;
      sw.moved = true;
      const off = Math.min(0, Math.max(-88, sw.off + dx));
      const face = sw.item.querySelector('.cw-sl-face');
      if (face) { face.style.transition = 'none'; face.style.transform = 'translateX(' + off + 'px)'; }
      if (e.cancelable) { try { e.preventDefault(); } catch (_) {} }
    });

    slPage.addEventListener('pointerup', (e) => {
      const sw = slSwipe;
      if (!sw) return;
      if (sw.pid != null && e.pointerId !== sw.pid) return;
      if (sw.entered) { slSwipe = null; return; }
      slSwipe = null;
      try { if (sw.item.releasePointerCapture && e.pointerId != null) sw.item.releasePointerCapture(e.pointerId); } catch (_) {}
      if (sw.horiz) {
        sw.item.removeAttribute('data-swiping');
        slLastSwipe = Date.now();
        const face = sw.item.querySelector('.cw-sl-face');
        if (face) face.style.transition = '';
        const dx = e.clientX - sw.x0;
        const off = Math.min(0, Math.max(-88, sw.off + dx));
        const open = off <= -44;
        slSnap(sw.item, open);
        slOpenItem = open ? sw.item : null;
        return;
      }
      if (Date.now() - slHoldStart < 150 && !sw.moved) {
        if (slOpenItem) { slSnap(slOpenItem, false); slOpenItem = null; }
        else slToast('info', '长按约 0.5 秒进入这份存档');
      }
      cancelSlHold();
    });

    slPage.addEventListener('pointercancel', () => {
      const sw = slSwipe;
      if (!sw) return;
      slSwipe = null;
      if (sw.item) {
        sw.item.removeAttribute('data-swiping');
        const wasOpen = sw.off <= -44;
        slSnap(sw.item, wasOpen);
        slOpenItem = wasOpen ? sw.item : null;
      }
      cancelSlHold();
    });

    slPage.addEventListener('click', (e) => {
      if (Date.now() < slSuppressClickUntil) {
        e.preventDefault(); e.stopPropagation();
        return;
      }
      const del = e.target.closest && e.target.closest('.cw-sl-delbtn');
      if (Date.now() - slLastSwipe < 350) return;
      if (del) {
        e.stopPropagation();
        deleteSlItem(del.getAttribute('data-del'));
        return;
      }
      if (slOpenItem) { slSnap(slOpenItem, false); slOpenItem = null; }
    });
  }

  function showMoreMenu() {
    const wrap = root && root.querySelector('#cw-more-wrap');
    const menu = root && root.querySelector('#cw-more-menu');
    const btn = root && root.querySelector('[data-act="more"]');
    if (!wrap || !menu) return;
    moreOpenedAt = Date.now();
    menu.hidden = false;
    menu.classList.add('cw-more-open');
    wrap.classList.add('cw-more-active');
    if (btn) btn.setAttribute('aria-expanded', 'true');
  }

  function hideMoreMenu(immediate) {
    const wrap = root && root.querySelector('#cw-more-wrap');
    const menu = root && root.querySelector('#cw-more-menu');
    const btn = root && root.querySelector('[data-act="more"]');
    if (!menu) return;
    menu.classList.remove('cw-more-open');
    wrap && wrap.classList.remove('cw-more-active');
    if (btn) btn.setAttribute('aria-expanded', 'false');
    if (immediate) { menu.hidden = true; return; }
    window.setTimeout(() => {
      if (!menu.classList.contains('cw-more-open')) menu.hidden = true;
    }, 160);
  }

  function toggleMoreMenu() {
    const menu = root && root.querySelector('#cw-more-menu');
    if (!menu) return;
    if (menu.hidden) showMoreMenu();
    else hideMoreMenu();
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
    let longPressGuardUntil = 0;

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
        const p = Math.min(1, (Date.now() - holdAt) / 480);
        el.style.setProperty('--p', String(p));
        if (p < 1) holdRaf = requestAnimationFrame(tick);
      };
      tick();
      holdTimer = window.setTimeout(() => {
        holdTimer = 0;
        longPressed = true;
        longPressGuardUntil = Date.now() + 600;
        try { if (navigator && navigator.vibrate) navigator.vibrate(12); } catch (_) {}
        stopHoldAnim();
        el.classList.remove('cw-float-dragging');
        if (settings.floatDock) undockFloatIcon(el, true);
        showFloatMenu(el);
      }, 480);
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
      if (Date.now() < longPressGuardUntil) { e.preventDefault(); return; }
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
      if (longPressed) { longPressed = false; longPressGuardUntil = Date.now() + 350; return; }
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
      // 安卓约 500ms 就会先弹原生菜单；此时把它当作“已完成长按”，
      // 否则松手时 longPressed 还是 false，会被 onUp 误判成轻点并打开写卡器。
      longPressed = true;
      longPressGuardUntil = Date.now() + 600;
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

  function open(noFocus) {
    ensureRoot();
    // v329.48：点悬浮图标重新打开时永远回到上次记录本体，不弹回存档列表
    if (slPage && !slPage.hidden) closeSlPage(true);
    panel.hidden = false;
    root.classList.add('cw-open');
    requestAnimationFrame(() => {
      positionTabInd();
      layoutPanels(0);
    });
    if (!noFocus) requestAnimationFrame(() => inputEl && inputEl.focus());
    showGestureHint();
  }

  function close() {
    if (!panel) return;
    closeSlPage(true);
    panel.hidden = true;
    root.classList.remove('cw-open');
    if (opts.onClose) opts.onClose();
  }

  function toggle() {
    if (!panel || panel.hidden) { open(); return; }
    // v329.48：列表开着时点悬浮图标＝收起列表回到创作页，而不是关掉写卡器
    if (slPage && !slPage.hidden) { closeSlPage(true); return; }
    close();
  }

  function mount() {
    ensureRoot();
    registerSettingsPanel();
    if (!root.dataset.moreOutside) {
      root.dataset.moreOutside = '1';
      document.addEventListener('pointerdown', (e) => {
        if (root && !root.contains(e.target) && !(slPage && slPage.contains(e.target))) hideMoreMenu(true);
      }, true);
    }
  }

  function settingsRowsHTML() {
    return [
      '<label class="cw-settings-row">单次最大轮次',
      '  <input type="number" min="1" max="12" step="1" data-set="maxSteps" value="' + (settings.maxSteps || 8) + '">',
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
      '<label class="cw-settings-row">对话字号（1 = 默认）',
      '  <input type="number" min="0.85" max="1.35" step="0.05" data-set="fontScale" value="' + (settings.fontScale || 1) + '">',
      '</label>',
      '<label class="cw-settings-row">核验未过自动修正',
      '  <input type="checkbox" data-set="autoFix"' + (settings.autoFix !== false ? ' checked' : '') + '>',
      '</label>',
      '<label class="cw-settings-row">历史压缩阈值（字）',
      '  <input type="number" min="8000" max="60000" step="1000" data-set="compactChars" value="' + (settings.compactChars || 24000) + '">',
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
    if (key === 'fontScale' && root) root.style.setProperty('--cw-fs', String(Math.max(0.85, Math.min(1.35, Number(value) || 1))));
    opts.onSettingsChange({ [key]: value });
  }

  function syncSettingsDrawer() {
    if (!root) return;
    const defaults = { maxSteps: 8, budget: 6000, readBudget: 2000, stream: true, autoFix: true, compactChars: 24000, fontScale: 1, scriptScope: 'character', regexScope: 'character', bookName: '' };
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
      if (sendBtn) {
        sendBtn.title = busy ? '停止生成' : '发送（Ctrl+Enter）';
        sendBtn.setAttribute('aria-label', busy ? '停止生成' : '发送');
      }
      const ta = root.querySelector('#cw-input');
      if (ta) ta.setAttribute('aria-busy', busy ? 'true' : 'false');
    },
    setStatus(text) {
      if (statusEl) statusEl.textContent = text || '';
    },
    setTokens(n, budget) {
      const chip = root && root.querySelector('#cw-ctx-chip');
      if (!chip) return;
      const v = Number(n) || 0;
      if (!v) { chip.hidden = true; return; }
      chip.hidden = false;
      chip.textContent = '≈' + (v >= 1000 ? (v / 1000).toFixed(1) + 'k' : v) + 'T';
      chip.title = '本轮提示词约 ' + v + ' token' + (budget ? '，预算 ' + budget : '');
    },
    setPhase(text, state) {
      if (!phaseEl) return;
      phaseEl.dataset.state = state || 'idle';
      const label = phaseEl.querySelector('#cw-phase-text');
      if (label) label.textContent = text || '待命';
    },
    renderChat(messages, trace) {
      if (logEl) {
        renderChat(logEl, messages, trace);
        if (settings.deepThink === false) {
          logEl.querySelectorAll('.cw-thought[open]').forEach((d) => { d.open = false; });
        }
      }
      const jump = root && root.querySelector('.cw-jump');
      if (jump && logEl) jump.hidden = logEl.scrollHeight - logEl.scrollTop - logEl.clientHeight < 90;
    },
    renderInspector(data) {
      const el = root && root.querySelector('.cw-inspector');
      if (el) renderInspector(el, data, opts.onToggleSection);
    },
    renderPreview(data) {
      try { updateMoreStats(data); } catch (_) {}
      const el = root && root.querySelector('.cw-preview');
      if (el) {
        renderPreview(el, data, Object.assign({}, opts, {
          onEditDraft: (key, label) => {
            if (!opts.onEditDraft) return;
            const draft = (data && data.draft) || {};
            const current = key === 'tags'
              ? (draft.tags || []).join('、')
              : key === 'alternate_greetings'
                ? (draft.alternate_greetings || []).join('\n\n---\n\n')
                : (draft[key] || '');
            openEditorDialog({
              title: '编辑 · ' + label,
              value: current,
              multiline: true,
              onSave: (value) => opts.onEditDraft(key, value),
            });
          },
        }));
      }
    },
    renderSessions(data) {
      slData = data || { sessions: [], currentId: '', current: null };
      if (slotsEl) renderSessions(slotsEl, data, opts);
      if (slPage && !slPage.hidden) {
        const top = slListEl ? slListEl.scrollTop : 0;
        renderSlPage();
        if (slListEl) slListEl.scrollTop = top;
      }
    },
    renderFloors(data) {
      if (floorsEl) renderFloors(floorsEl, data, opts);
    },
  };
}
