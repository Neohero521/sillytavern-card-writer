/**
 * v329.59 前端复刻壳层：
 * - DOM/CSS 直接沿用 329.59 的 .app / topbar / main / chat-panel / composer / preview-panel
 * - 内部仍接本仓库的真 Agent 状态与回调，不复制原脚本的旧存储逻辑
 */
import { escapeHtml } from '../st.js';
import { icon } from './icons.js';
import { FLOAT_ICON_URL } from '../float-icon.js';
import { parseOps, splitOps } from '../ops.js';

const $ = (root, sel) => {
  if (sel === undefined) return document.querySelector(root);
  return root ? root.querySelector(sel) : null;
};
const $$ = (root, sel) => {
  if (sel === undefined) return Array.from(document.querySelectorAll(root));
  return Array.from((root && root.querySelectorAll(sel)) || []);
};

function fmtTime(ts) {
  try {
    const d = new Date(ts || Date.now());
    return d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
  } catch (_) { return ''; }
}

function md(text) {
  let html = escapeHtml(String(text == null ? '' : text));
  const codes = [];
  html = html.replace(/```([\w-]*)\n?([\s\S]*?)```/g, (m, lang, code) => {
    const i = codes.length;
    codes.push('<pre class="pv-code"><code data-lang="' + escapeHtml(lang || '') + '">' + code.replace(/\n$/, '') + '</code></pre>');
    return '\u0000CODE' + i + '\u0000';
  });
  html = html
    .replace(/`([^`\n]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
    .replace(/^###\s+(.+)$/gm, '<h3>$1</h3>')
    .replace(/^##\s+(.+)$/gm, '<h2>$1</h2>')
    .replace(/^#\s+(.+)$/gm, '<h2>$1</h2>')
    .replace(/^\s*[-*]\s+(.+)$/gm, '<li>$1</li>')
    .replace(/^\s*(\d+)[.)]\s+(.+)$/gm, '<li><b>$1.</b> $2</li>')
    .replace(/(<li>[\s\S]*?<\/li>)(?!\s*<li>)/g, '<ul>$1</ul>')
    .replace(/\n/g, '<br>');
  return html.replace(/\u0000CODE(\d+)\u0000/g, (m, i) => codes[Number(i)] || '');
}

function msgAvatar(role) {
  if (role === 'user') return '<div class="avatar avatar-letter">你</div>';
  return '<div class="avatar avatar-letter">写</div>';
}

function shellHtml(version) {
  return [
    '<div class="topbar topbar--main">',
    '  <div class="topbar-left">',
    '    <h1 data-act="slots" title="我的存档">' + icon('bolt', 18, 'topbar-ic') + ' 我的写卡器',
    '      <span class="cw-ver">v' + escapeHtml(version) + '</span>',
    '      <span class="cw-agent">· Agent</span>',
    '    </h1>',
    '    <div class="topbar-status"><span class="save-state" id="cw-status" aria-live="polite">已保存</span></div>',
    '  </div>',
    '  <div class="topbar-right">',
    '    <span class="phase" id="cw-phase" data-state="idle"><span id="cw-phase-text">待命</span></span>',
    '    <div class="more-wrap" id="cw-more-wrap">',
    '      <button class="icon-btn" data-act="more" aria-label="更多设置" aria-expanded="false" title="更多：工作区 / 权限 / 风格 / 流式 / 压缩 / 回溯 / 主题">' + icon('menu', 15) + ' 更多</button>',
    '      <div class="more-menu" id="cw-more-menu" role="menu" hidden>',
    '        <div class="mm-label">本轮</div>',
    '        <div class="stats-pills" id="cw-stats">',
    '          <span class="stat-pill">' + icon('chart', 12) + ' <span id="cw-stat-fields">0</span></span>',
    '          <span class="stat-pill">' + icon('layers', 12) + ' <span id="cw-stat-assets">0</span></span>',
    '          <span class="stat-pill">' + icon('gauge', 12) + ' <span id="cw-stat-rounds">0</span></span>',
    '        </div>',
    '        <div class="mm-sep"></div>',
    '        <button class="mm-item" data-act="saveCard" role="menuitem">' + icon('save', 16) + ' 写入酒馆角色卡</button>',
    '        <button class="mm-item" data-act="import" role="menuitem">' + icon('folderOpen', 16) + ' 导入角色卡 <span class="mm-item-hint">JSON / PNG</span></button>',
    '        <button class="mm-item" data-act="slots" role="menuitem" id="cw-mm-slots">' + icon('scroll', 16) + ' 我的存档 <span class="mm-item-hint">全部记录</span></button>',
    '        <div class="mm-sep"></div>',
    '        <div class="mm-label">偏好</div>',
    '        <button class="mm-item" data-act="settings">' + icon('settings', 16) + ' 写卡器设置</button>',
    '        <button class="mm-item" data-act="theme">' + icon('moon', 16) + ' 切换主题</button>',
    '        <button class="mm-item" data-act="tab" data-tab="inspector">' + icon('sliders', 16) + ' 发送内容设置</button>',
    '        <button class="mm-item" data-act="tab" data-tab="preview">' + icon('eye', 16) + ' 切换预览</button>',
    '        <div class="mm-sep"></div>',
    '        <div class="mm-label">会话</div>',
    '        <button class="mm-item" data-act="exportChat">' + icon('fileExport', 16) + ' 导出聊天记录</button>',
    '        <button class="mm-item" data-act="exportReport">' + icon('scroll', 16) + ' 导出会话复盘</button>',
    '        <button class="mm-item" data-act="floors">' + icon('layers', 16) + ' 楼层回溯</button>',
    '        <button class="mm-item" data-act="help">' + icon('key', 16) + ' 键盘快捷键 <span class="mm-item-hint">?</span></button>',
    '        <button class="mm-item" data-act="reset">' + icon('plus', 16) + ' 新卡创作</button>',
    '      </div>',
    '    </div>',
    '  </div>',
    '</div>',
    '<div class="main cw-main-body" data-tab="chat">',
    '  <aside class="send-content-panel" id="cw-inspector" aria-label="发送内容"></aside>',
    '  <div class="chat-panel" id="cw-chat-panel">',
    '    <div class="ctx-bar"><div class="ctx-actions">',
    '      <button class="qa-mini" data-example="检查当前卡，先读取已有字段和资产，列出缺口，然后补到可以直接开聊。">' + icon('checkCircle', 13) + ' 检查成品</button>',
    '      <button class="qa-mini" data-example="补全世界书：先读取已有条目，避免重复，再写入缺口。">' + icon('scroll', 13) + ' 补世界书</button>',
    '      <button class="qa-mini" data-example="补齐 MVU 变量结构、初始变量、更新规则和状态栏。">' + icon('docVar', 13) + ' 补 MVU</button>',
    '      <button class="qa-mini" data-example="检查当前正则和脚本，先读原文，再只修有问题的部分。">' + icon('sliders', 13) + ' 查资产</button>',
    '    </div></div>',
    '    <div class="chat-scroll-wrap">',
    '      <div class="chat-messages" id="cw-log"></div>',
    '      <button class="jump-latest" id="cw-jump" type="button" hidden>' + icon('arrowDown', 13) + ' 新消息</button>',
    '      <div class="scroll-btns" id="cw-scroll-btns"><button id="cw-scroll-top" title="回顶部" aria-label="回顶部" style="display:none">' + icon('arrowUp', 14) + '</button><button id="cw-scroll-bottom" title="到底部" aria-label="到底部">' + icon('arrowDown', 14) + '</button></div>',
    '    </div>',
    '    <div class="chat-input-area">',
    '      <div class="composer" id="cw-composer">',
    '        <div class="chat-img-preview" id="cw-attach-preview" style="display:none"></div>',
    '        <textarea class="chat-input" id="cw-input" placeholder="发消息，或拖入文件…" title="Ctrl+Enter 发送 · Enter 换行" rows="1"></textarea>',
    '        <div class="composer-bar">',
    '          <div class="composer-left">',
    '            <button class="pill-btn is-on" id="cw-think" type="button" aria-pressed="true" data-act="deepThink" title="深度思考">' + icon('sparkle', 13) + '深度思考</button>',
    '            <button class="pill-btn" id="cw-ref" type="button" aria-pressed="false" data-act="refPriority" title="资料优先">' + icon('globe', 13) + '资料优先</button>',
    '            <span class="context-meter" id="cw-context-meter" title="上下文 token 使用量">',
    '              <button class="context-meter-trigger" type="button" aria-label="查看上下文 token 用量"><span class="cm-ring-wrap"><svg class="context-meter-ring" viewBox="0 0 20 20"><circle class="cm-bg" cx="10" cy="10" r="7"></circle><circle class="cm-fill" id="cw-cm-fill" cx="10" cy="10" r="7" stroke-dasharray="43.98" stroke-dashoffset="43.98" transform="rotate(-90 10 10)"></circle></svg><span class="context-meter-label" id="cw-ctx-chip">0%</span></span></button>',
    '            </span>',
    '          </div>',
    '          <div class="composer-right">',
    '            <button class="circle-btn" data-act="attach" type="button" title="添加附件（任意格式文件 / 图片）" aria-label="添加附件">' + icon('plus', 18) + '</button>',
    '            <button class="chat-clear-input" id="cw-clear-input" type="button" title="清空输入" aria-label="清空输入" style="display:none">' + icon('close', 13) + '</button>',
    '            <button class="btn-send" id="cw-send" data-act="send" type="button" title="发送（Ctrl+Enter）" aria-label="发送">' + icon('arrowUp', 18, 'send-icon') + icon('stop', 18, 'cw-stop-icon') + '</button>',
    '          </div>',
    '          <div class="attach-menu" id="cw-attach-menu" role="menu" style="display:none">',
    '            <button class="attach-item" data-attach="file" type="button" role="menuitem">' + icon('paperclip', 15) + '<span>上传文件</span><span class="ai-hint">任意格式</span></button>',
    '            <button class="attach-item" data-attach="image" type="button" role="menuitem">' + icon('image', 15) + '<span>上传图片</span><span class="ai-hint">AI 视觉输入</span></button>',
    '          </div>',
    '        </div>',
    '        <div class="composer-drop" aria-hidden="true">' + icon('paperclip', 16) + '<span>松开以添加文件</span></div>',
    '      </div>',
    '    </div>',
    '  </div>',
    '  <div class="preview-panel" id="cw-preview-panel">',
    '    <div class="preview-header">',
    '      <span class="pv-title">' + icon('clipboard', 15) + ' 预览</span>',
    '      <button class="pv-export" data-act="exportCard" title="导出角色卡 JSON" aria-label="导出角色卡JSON">' + icon('download', 15) + '</button>',
    '    </div>',
    '    <div class="preview-body" id="cw-preview"></div>',
    '  </div>',
    '</div>',
    '<div class="szxq-sl-page" id="cw-sl-page" hidden>',
    '  <div class="szxq-sl-head">',
    '    <button class="szxq-sl-back" data-act="slotsClose" title="返回">' + icon('arrowLeft', 16) + '</button>',
    '    <span>我的存档</span>',
    '  </div>',
    '  <div class="szxq-sl-wrap"><div class="szxq-sl-list" id="cw-sl-list"></div></div>',
    '</div>',
  ].join('\n');
}

export function createShell(opts) {
  const { version, settings } = opts;
  let root = null;
  let panel = null;
  let logEl = null;
  let inputEl = null;
  let statusEl = null;
  let phaseEl = null;
  let sendBtn = null;
  let inspectorEl = null;
  let previewEl = null;
  let slPage = null;
  let slListEl = null;
  let slData = { sessions: [], currentId: '', current: null };
  let busy = false;
  let pendingAttachments = [];
  let inputHistory = [];
  let inputHistoryIndex = -1;
  let inputHistoryDraft = '';
  let menuHideTimer = 0;

  function applyTheme(theme) {
    if (!panel) return;
    const pref = theme === 'light' || theme === 'dark' ? theme : 'auto';
    let resolved = pref;
    if (pref === 'auto') {
      try { resolved = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'; }
      catch (_) { resolved = 'light'; }
    }
    settings.theme = pref;
    if (resolved === 'dark') panel.dataset.theme = 'dark';
    else panel.dataset.theme = 'light';
  }

  function syncToggles() {
    if (!root) return;
    const think = $('#cw-think');
    const ref = $('#cw-ref');
    if (think) {
      const on = settings.deepThink !== false;
      think.classList.toggle('is-on', on);
      think.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    if (ref) {
      const on = !!settings.refPriority;
      ref.classList.toggle('is-on', on);
      ref.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
  }

  function growInput() {
    if (!inputEl) return;
    inputEl.style.height = 'auto';
    inputEl.style.height = Math.min(Math.max(38, inputEl.scrollHeight), 168) + 'px';
  }

  function readAttachment(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      const isImage = /^image\//.test(file.type || '') || /\.(png|jpe?g|gif|webp|bmp)$/i.test(file.name || '');
      const isText = /^text\//.test(file.type || '') || /\.(txt|md|markdown|json|jsonl|ya?ml|csv|tsv|js|mjs|cjs|ts|tsx|jsx|css|html?|xml|py|rb|php|java|go|rs|cpp|h|lua|sql|sh|ps1|toml|ini)$/i.test(file.name || '');
      reader.onerror = () => reject(reader.error || new Error('读取失败'));
      reader.onload = () => {
        const raw = String(reader.result || '');
        const item = { name: file.name || '附件', size: file.size || 0, type: file.type || '', kind: isImage ? 'image' : (isText ? 'text' : 'binary') };
        if (isImage) item.dataUrl = raw.slice(0, 2400000);
        else if (isText) item.text = raw.slice(0, 160000);
        resolve(item);
      };
      if (isImage) reader.readAsDataURL(file);
      else reader.readAsText(file);
    });
  }

  function renderPendingAttachments() {
    const box = root && $('#cw-attach-preview');
    if (!box) return;
    box.style.display = pendingAttachments.length ? '' : 'none';
    box.innerHTML = pendingAttachments.map((a, i) =>
      '<div class="cw-pending-file" data-kind="' + escapeHtml(a.kind) + '">' +
      '<span class="cip-name">' + escapeHtml(a.name) + '</span>' +
      '<span class="cip-size">' + Math.max(1, Math.round((a.size || 0) / 1024)) + ' KB</span>' +
      '<button class="cip-remove" type="button" data-remove-attachment="' + i + '" aria-label="移除附件">×</button></div>'
    ).join('');
  }

  function hideMoreMenu() {
    const menu = root && $('#cw-more-menu');
    if (menu) { menu.hidden = true; menu.classList.remove('show'); }
    const btn = root && $('[data-act="more"]');
    if (btn) btn.setAttribute('aria-expanded', 'false');
  }

  function toggleMoreMenu() {
    const menu = root && $('#cw-more-menu');
    if (!menu) return;
    menu.hidden = !menu.hidden;
    menu.classList.toggle('show', !menu.hidden);
    const btn = root && $('[data-act="more"]');
    if (btn) btn.setAttribute('aria-expanded', menu.hidden ? 'false' : 'true');
  }

  function setMainPanel(tab) {
    const main = root && $('.cw-main-body');
    if (!main) return;
    const next = tab === 'inspector' || tab === 'preview' ? tab : 'chat';
    main.dataset.tab = next;
    main.classList.toggle('tab-send', next === 'inspector');
    main.classList.toggle('tab-preview', next === 'preview');
    if (next === 'chat' && logEl) logEl.scrollTop = logEl.scrollHeight;
    if (next === 'preview' && previewEl) previewEl.scrollTop = 0;
    if (next === 'inspector' && inspectorEl) inspectorEl.scrollTop = 0;
  }

  function renderSlotList() {
    if (!slListEl) return;
    const sessions = (slData && slData.sessions) || [];
    const currentId = slData && slData.currentId;
    if (!sessions.length) {
      slListEl.innerHTML = '<div class="szxq-sl-empty">还没有存档<br>点一下悬浮图标就能开一张新卡</div>';
      return;
    }
    slListEl.innerHTML = sessions.map((s) => {
      const msgs = (s.history && s.history.length) || s.msgs || 0;
      const at = s.updatedAt || s.at || Date.now();
      const name = s.name || (s.draft && s.draft.name) || '未命名存档';
      const active = s.id === currentId ? ' is-active' : '';
      return '<div class="szxq-sl-item' + active + '" data-enter="' + escapeHtml(s.id) + '">' +
        '<button type="button" class="szxq-sl-delbtn" data-del="' + escapeHtml(s.id) + '">删除</button>' +
        '<div class="szxq-sl-face"><div class="szxq-sl-main">' +
        '<div class="szxq-sl-nm">' + escapeHtml(name) + '</div>' +
        '<div class="szxq-sl-mt">' + (msgs ? msgs + ' 条消息 · ' : '') + escapeHtml(new Date(at).toLocaleString('zh-CN', { hour12: false })) + '</div>' +
        '</div></div><canvas class="szxq-sl-wc"></canvas></div>';
    }).join('');
  }

  async function openSlots() {
    if (!slPage) return;
    slPage.hidden = false;
    try {
      const data = opts.onListSessions ? await opts.onListSessions() : slData;
      if (data) slData = data;
    } catch (_) {}
    renderSlotList();
  }

  function closeSlots() {
    if (!slPage) return;
    slPage.hidden = true;
  }

  function ensureRoot() {
    if (root && document.body.contains(root)) return;
    root = document.createElement('div');
    root.className = 'cw-root';
    root.innerHTML = [
      '<div class="cw-float" id="cw-float" title="我的写卡器 · 单击打开/关闭 / 长按快捷菜单 / 拖拽移动 / 拖到屏幕边缘可收起" aria-label="我的写卡器悬浮图标">',
      '  <span class="cw-float-ring"></span><div class="cw-float-anim"><img class="cw-float-img" alt="写卡器" src="' + FLOAT_ICON_URL + '" draggable="false"><span class="cw-float-face"></span><span class="cw-float-chev"></span></div>',
      '</div>',
      '<div class="cw-float-menu" id="cw-float-menu" role="menu" hidden>',
      '  <button class="cw-qm-item" data-act="slots"><span class="cw-qm-ico">' + icon('scroll', 17) + '</span><span class="cw-qm-txt"><span class="cw-qm-t">我的存档</span><span class="cw-qm-d">查看全部记录</span></span></button>',
      '  <button class="cw-qm-item" data-act="resume"><span class="cw-qm-ico">' + icon('arrowLeft', 17) + '</span><span class="cw-qm-txt"><span class="cw-qm-t">返回上次</span><span class="cw-qm-d">继续刚才那张卡</span></span></button>',
      '  <button class="cw-qm-item" data-act="new"><span class="cw-qm-ico">' + icon('plus', 17) + '</span><span class="cw-qm-txt"><span class="cw-qm-t">新卡创作</span><span class="cw-qm-d">从零开始一张新卡</span></span></button>',
      '  <div class="cw-qm-divider"></div>',
      '  <button class="cw-qm-item cw-qm-danger" data-act="hideFloat"><span class="cw-qm-ico">' + icon('eyeOff', 17) + '</span><span class="cw-qm-txt"><span class="cw-qm-t">隐藏图标</span><span class="cw-qm-d">刷新页面后恢复</span></span></button>',
      '</div>',
      '<input id="cw-float-icon-file" type="file" accept="image/*" hidden>',
      '<input id="cw-files" type="file" multiple hidden>',
      '<div class="cw-panel app" id="cw-panel" hidden aria-label="我的写卡器">' + shellHtml(version) + '</div>',
      '<div class="cw-settings-mask" id="cw-settings-mask" data-act="settingsClose" hidden></div>',
      '<aside class="cw-settings-drawer" id="cw-settings-drawer" hidden>',
      '  <div class="cw-sd-head"><b>写卡器设置</b><button class="cw-btn" data-act="settingsClose" title="关闭">×</button></div>',
      '  <div class="cw-sd-body">' + settingsRowsHTML() + '</div>',
      '</aside>',
      '<div class="cw-edit-mask" id="cw-edit-mask" hidden></div>',
    ].join('\n');
    document.body.appendChild(root);

    panel = $('#cw-panel');
    logEl = $('#cw-log');
    inputEl = $('#cw-input');
    statusEl = $('#cw-status');
    phaseEl = $('#cw-phase');
    sendBtn = $('#cw-send');
    inspectorEl = $('#cw-inspector');
    previewEl = $('#cw-preview');
    slPage = $('#cw-sl-page');
    slListEl = $('#cw-sl-list');

    applyTheme(settings.theme || 'auto');
    syncToggles();
    if (panel) panel.style.setProperty('--app-font-scale', String(Number(settings.fontScale) || 1));

    bindFloat($('#cw-float'));
    bindEvents();
    bindMainSwipe();
    bindSlots();
  }

  function bindEvents() {
    if (!root) return;
    root.addEventListener('click', (e) => {
      const ex = e.target.closest('[data-example]');
      if (ex && inputEl) {
        inputEl.value = ex.dataset.example || '';
        growInput();
        inputEl.focus();
        return;
      }
      const actEl = e.target.closest('[data-act]');
      if (!actEl) return;
      const act = actEl.dataset.act;
      if (act === 'more') { toggleMoreMenu(); return; }
      if (act === 'slots') { hideMoreMenu(); openSlots(); return; }
      if (act === 'slotsClose') { closeSlots(); return; }
      if (act === 'tab') { hideMoreMenu(); setMainPanel(actEl.dataset.tab); return; }
      if (act === 'send') { submit(); return; }
      if (act === 'attach') { const menu = $('#cw-attach-menu'); if (menu) menu.style.display = menu.style.display === 'none' ? '' : 'none'; return; }
      if (act === 'deepThink') {
        settings.deepThink = settings.deepThink === false;
        syncToggles();
        opts.onSettingsChange({ deepThink: settings.deepThink !== false });
        return;
      }
      if (act === 'refPriority') {
        settings.refPriority = !settings.refPriority;
        syncToggles();
        opts.onSettingsChange({ refPriority: !!settings.refPriority });
        return;
      }
      if (act === 'theme') {
        const next = (panel && panel.dataset.theme === 'dark') ? 'light' : 'dark';
        applyTheme(next);
        opts.onSettingsChange({ theme: next });
        hideMoreMenu();
        return;
      }
      if (act === 'settings') { hideMoreMenu(); openSettings(); return; }
      if (act === 'settingsClose') { closeSettings(); return; }
      if (act === 'saveCard' && opts.onSaveCard) { hideMoreMenu(); opts.onSaveCard(); return; }
      if (act === 'import') { hideMoreMenu(); pickImport(); return; }
      if (act === 'exportChat' && opts.onExportChat) { hideMoreMenu(); opts.onExportChat(); return; }
      if (act === 'exportReport' && opts.onExportReport) { hideMoreMenu(); opts.onExportReport(); return; }
      if (act === 'exportCard' && opts.onExport) { opts.onExport(); return; }
      if (act === 'help') { hideMoreMenu(); showHelp(); return; }
      if (act === 'floors') { hideMoreMenu(); if (opts.onShowFloors) opts.onShowFloors(); return; }
      if (act === 'reset' && opts.onReset) { hideMoreMenu(); opts.onReset(); return; }
      if (act === 'resume') { hideFloatMenu(); closeSlots(); if (opts.onResume) opts.onResume(); return; }
      if (act === 'new' && opts.onReset) { hideFloatMenu(); opts.onReset(); return; }
      if (act === 'hideFloat') { hideFloatMenu(); root.classList.add('cw-float-hidden'); return; }
      if (act === 'jumpLatest') { scrollToBottom(); return; }
    });

    root.addEventListener('click', (e) => {
      const mask = e.target.closest('#cw-settings-mask');
      if (mask) closeSettings();
    });

    if (inputEl) {
      inputEl.addEventListener('input', () => {
        growInput();
        const clear = $('#cw-clear-input');
        if (clear) clear.style.display = inputEl.value ? '' : 'none';
        const menu = $('#cw-attach-menu'); if (menu) menu.style.display = 'none';
      });
      inputEl.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); submit(); return; }
        if (e.key === 'ArrowUp' && !inputEl.value && inputHistory.length) {
          e.preventDefault();
          inputHistoryIndex = Math.min(inputHistoryIndex + 1, inputHistory.length - 1);
          inputEl.value = inputHistory[inputHistoryIndex] || '';
          growInput();
        }
        if (e.key === 'ArrowDown' && inputHistoryIndex >= 0) {
          e.preventDefault();
          inputHistoryIndex -= 1;
          inputEl.value = inputHistoryIndex >= 0 ? inputHistory[inputHistoryIndex] : inputHistoryDraft;
          growInput();
        }
      });
    }

    root.addEventListener('click', (e) => {
      const clear = e.target.closest('#cw-clear-input');
      if (clear && inputEl) { inputEl.value = ''; growInput(); clear.style.display = 'none'; inputEl.focus(); }
      const rem = e.target.closest('[data-remove-attachment]');
      if (rem) {
        pendingAttachments.splice(Number(rem.dataset.removeAttachment), 1);
        renderPendingAttachments();
      }
      const att = e.target.closest('[data-attach]');
      if (att) {
        const file = $('#cw-files');
        if (file) {
          file.accept = att.dataset.attach === 'image' ? 'image/*' : '';
          file.click();
        }
        const menu = $('#cw-attach-menu'); if (menu) menu.style.display = 'none';
      }
      if (e.target.closest('#cw-jump')) scrollToBottom();
      if (e.target.closest('#cw-scroll-top') && logEl) logEl.scrollTo({ top: 0, behavior: 'smooth' });
      if (e.target.closest('#cw-scroll-bottom')) scrollToBottom();
      const ex = e.target.closest('[data-example]');
      if (ex) return;
    });

    const file = $('#cw-files');
    if (file) {
      file.addEventListener('change', async () => {
        const files = Array.from(file.files || []).slice(0, 12);
        file.value = '';
        if (!files.length) return;
        await Promise.all(files.map(async (f) => {
          try { pendingAttachments.push(await readAttachment(f)); }
          catch (err) { if (window.toastr) window.toastr.error('读取附件失败：' + (err.message || err), '写卡器'); }
        }));
        renderPendingAttachments();
      });
    }

    if (logEl) {
      logEl.addEventListener('scroll', () => {
        const nearBottom = logEl.scrollHeight - logEl.scrollTop - logEl.clientHeight < 90;
        const jump = $('#cw-jump'); if (jump) jump.hidden = nearBottom;
        const top = $('#cw-scroll-top'); if (top) top.style.display = logEl.scrollTop > 120 ? '' : 'none';
      });
    }

    document.addEventListener('pointerdown', (e) => {
      const menu = $('#cw-more-menu');
      if (menu && !menu.hidden && root && !root.contains(e.target)) hideMoreMenu();
      const fm = $('#cw-float-menu');
      if (fm && !fm.hidden && root && !root.contains(e.target)) hideFloatMenu();
    }, true);

    root.querySelectorAll('[data-set]').forEach((el) => {
      el.addEventListener('change', () => {
        const key = el.dataset.set;
        if (!key) return;
        let value = el.type === 'checkbox' ? el.checked : el.value;
        if (el.type === 'number') value = Number.parseInt(value, 10) || 0;
        settings[key] = value;
        if (key === 'fontScale' && panel) panel.style.setProperty('--app-font-scale', String(Math.max(0.85, Math.min(1.35, Number(value) || 1))));
        opts.onSettingsChange({ [key]: value });
      });
    });
  }

  function bindMainSwipe() {
    const main = root && $('.cw-main-body');
    if (!main) return;
    let sx = 0, sy = 0, tracking = false;
    main.addEventListener('touchstart', (e) => {
      if (window.innerWidth > 900) { tracking = false; return; }
      const t = e.touches && e.touches[0];
      if (!t) { tracking = false; return; }
      if (e.target.closest && e.target.closest('input,textarea,select,[contenteditable="true"],.szxq-sl-page')) { tracking = false; return; }
      sx = t.clientX; sy = t.clientY; tracking = true;
    }, { passive: true });
    main.addEventListener('touchend', (e) => {
      if (!tracking) return;
      tracking = false;
      const t = e.changedTouches && e.changedTouches[0];
      if (!t) return;
      const dx = t.clientX - sx, dy = t.clientY - sy;
      if (Math.abs(dx) < 56 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
      const cur = main.dataset.tab || 'chat';
      if (dx > 0) {
        if (cur === 'preview') setMainPanel('chat');
        else if (cur === 'chat') setMainPanel('inspector');
      } else {
        if (cur === 'inspector') setMainPanel('chat');
        else if (cur === 'chat') setMainPanel('preview');
      }
    }, { passive: true });
  }

  function bindSlots() {
    if (!slPage) return;
    let sx = 0, sy = 0, item = null, face = null, tracking = false, opened = false;
    function reset(itemEl) {
      if (!itemEl) return;
      itemEl.removeAttribute('data-swiping');
      itemEl.removeAttribute('data-open');
      const f = itemEl.querySelector('.szxq-sl-face');
      if (f) f.style.transform = '';
    }
    slPage.addEventListener('touchstart', (e) => {
      const t = e.touches && e.touches[0];
      const it = e.target.closest('.szxq-sl-item');
      if (!t || !it) return;
      sx = t.clientX; sy = t.clientY; item = it; face = it.querySelector('.szxq-sl-face');
      tracking = true; opened = it.getAttribute('data-open') === '1';
    }, { passive: true });
    slPage.addEventListener('touchmove', (e) => {
      if (!tracking || !item || !face) return;
      const t = e.touches && e.touches[0];
      if (!t) return;
      const dx = t.clientX - sx;
      if (Math.abs(dx) < Math.abs(t.clientY - sy) * 1.4 && !item.getAttribute('data-swiping')) return;
      if (dx < 0) {
        item.setAttribute('data-swiping', '1');
        face.style.transform = 'translateX(' + Math.max(-92, dx) + 'px)';
      }
    }, { passive: true });
    slPage.addEventListener('touchend', (e) => {
      if (!tracking || !item || !face) return;
      tracking = false;
      const t = e.changedTouches && e.changedTouches[0];
      const dx = t ? t.clientX - sx : 0;
      if (dx < -44) { item.setAttribute('data-open', '1'); face.style.transform = 'translateX(-88px)'; }
      else if (!opened) reset(item);
      item = null; face = null;
    }, { passive: true });
    slPage.addEventListener('click', (e) => {
      const del = e.target.closest('[data-del]');
      if (del) {
        e.preventDefault(); e.stopPropagation();
        const id = del.dataset.del;
        if (id === 'current') return;
        if (opts.onDeleteSession && window.confirm('删除这份存档？')) {
          opts.onDeleteSession(id).then(() => openSlots()).catch(() => {});
        }
        return;
      }
      const it = e.target.closest('.szxq-sl-item');
      if (it && it.getAttribute('data-open') === '1') { reset(it); return; }
      const entry = e.target.closest('[data-enter]');
      if (!entry) return;
      const id = entry.dataset.enter;
      closeSlots();
      if (opts.onLoadSession) opts.onLoadSession(id);
    });
  }

  function submit() {
    if (busy) {
      if (opts.onStop) opts.onStop();
      return;
    }
    const text = String((inputEl && inputEl.value) || '').trim();
    if (!text && !pendingAttachments.length) return;
    inputHistory.unshift(text);
    inputHistory = inputHistory.slice(0, 30);
    inputHistoryIndex = -1;
    inputHistoryDraft = '';
    if (inputEl) { inputEl.value = ''; growInput(); }
    const clear = $('#cw-clear-input'); if (clear) clear.style.display = 'none';
    const atts = pendingAttachments.slice();
    pendingAttachments = [];
    renderPendingAttachments();
    if (opts.onSend) opts.onSend(text, atts);
  }

  function scrollToBottom() {
    if (!logEl) return;
    logEl.scrollTop = logEl.scrollHeight;
    const jump = $('#cw-jump'); if (jump) jump.hidden = true;
  }

  function bindFloat(float) {
    if (!float) return;
    let dragging = false;
    let moved = false;
    let startX = 0, startY = 0, originX = 0, originY = 0;
    let holdTimer = 0;
    let holdStart = 0;
    let longPressed = false;
    float.addEventListener('pointerdown', (e) => {
      if (e.button != null && e.button !== 0) return;
      dragging = true; moved = false; longPressed = false;
      startX = e.clientX; startY = e.clientY;
      const r = float.getBoundingClientRect();
      originX = r.left; originY = r.top;
      float.setPointerCapture && float.setPointerCapture(e.pointerId);
      holdStart = Date.now();
      holdTimer = window.setTimeout(() => {
        if (!moved) { longPressed = true; showFloatMenu(); }
      }, 480);
    });
    float.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const dx = e.clientX - startX, dy = e.clientY - startY;
      if (Math.abs(dx) + Math.abs(dy) > 6) {
        moved = true;
        clearTimeout(holdTimer);
        float.style.left = Math.max(8, Math.min(window.innerWidth - 58, originX + dx)) + 'px';
        float.style.top = Math.max(8, Math.min(window.innerHeight - 58, originY + dy)) + 'px';
        float.style.right = 'auto';
        float.style.bottom = 'auto';
      }
    });
    float.addEventListener('pointerup', () => {
      clearTimeout(holdTimer);
      if (!dragging) return;
      dragging = false;
      if (longPressed) return;
      if (moved) saveFloatPos();
      else toggle();
    });
    float.addEventListener('pointercancel', () => { clearTimeout(holdTimer); dragging = false; });
    const saved = loadFloatPos();
    if (saved) {
      float.style.left = saved.left + 'px'; float.style.top = saved.top + 'px';
      float.style.right = 'auto'; float.style.bottom = 'auto';
    }
  }

  function saveFloatPos() {
    const f = $('#cw-float');
    if (!f) return;
    try { localStorage.setItem('cw_float_pos_v329', JSON.stringify({ left: parseInt(f.style.left, 10) || 0, top: parseInt(f.style.top, 10) || 0 })); } catch (_) {}
  }
  function loadFloatPos() {
    try { return JSON.parse(localStorage.getItem('cw_float_pos_v329') || 'null'); } catch (_) { return null; }
  }

  function showFloatMenu() {
    const menu = $('#cw-float-menu');
    const f = $('#cw-float');
    if (!menu || !f) return;
    const r = f.getBoundingClientRect();
    menu.hidden = false;
    menu.style.left = Math.max(8, Math.min(window.innerWidth - 210, r.left - 150)) + 'px';
    menu.style.top = Math.max(8, Math.min(window.innerHeight - 260, r.top - 20)) + 'px';
  }
  function hideFloatMenu() { const m = $('#cw-float-menu'); if (m) m.hidden = true; }

  function open(noFocus) {
    ensureRoot();
    closeSlots();
    panel.hidden = false;
    root.classList.add('cw-open');
    applyTheme(settings.theme || 'auto');
    if (!noFocus) setTimeout(() => inputEl && inputEl.focus(), 60);
  }
  function close() {
    if (!panel) return;
    closeSlots();
    hideMoreMenu();
    panel.hidden = true;
    root.classList.remove('cw-open');
    if (opts.onClose) opts.onClose();
  }
  function toggle() {
    if (!panel || panel.hidden) open();
    else close();
  }

  function mount() {
    ensureRoot();
    resizePreviewHeight();
    window.addEventListener('resize', resizePreviewHeight);
  }
  function resizePreviewHeight() {
    // 原版用 --cw-viewport-height 让 iframe 内 100dvh 与真实视口一致
    if (panel) panel.style.setProperty('--cw-viewport-height', window.innerHeight + 'px');
  }

  function settingsRowsHTML() {
    return [
      '<label class="cw-settings-row">单次最大轮次 <input type="number" min="1" max="12" step="1" data-set="maxSteps" value="' + (settings.maxSteps || 8) + '"></label>',
      '<label class="cw-settings-row">提示词预算（token） <input type="number" min="1500" max="20000" step="500" data-set="budget" value="' + (settings.budget || 6000) + '"></label>',
      '<label class="cw-settings-row">单次读取预算（token） <input type="number" min="500" max="6000" step="250" data-set="readBudget" value="' + (settings.readBudget || 2000) + '"></label>',
      '<label class="cw-settings-row">对话字号（1 = 默认） <input type="number" min="0.85" max="1.35" step="0.05" data-set="fontScale" value="' + (settings.fontScale || 1) + '"></label>',
      '<label class="cw-settings-row">核验未过自动修正 <input type="checkbox" data-set="autoFix"' + (settings.autoFix !== false ? ' checked' : '') + '></label>',
      '<label class="cw-settings-row">历史压缩阈值（字） <input type="number" min="8000" max="60000" step="1000" data-set="compactChars" value="' + (settings.compactChars || 24000) + '"></label>',
      '<label class="cw-settings-row">脚本写入范围 <select data-set="scriptScope"><option value="character"' + (settings.scriptScope !== 'preset' && settings.scriptScope !== 'global' ? ' selected' : '') + '>角色脚本</option><option value="preset"' + (settings.scriptScope === 'preset' ? ' selected' : '') + '>预设脚本</option><option value="global"' + (settings.scriptScope === 'global' ? ' selected' : '') + '>全局脚本</option></select></label>',
      '<label class="cw-settings-row">正则写入范围 <select data-set="regexScope"><option value="character"' + (settings.regexScope !== 'global' ? ' selected' : '') + '>卡内正则（推荐）</option><option value="global"' + (settings.regexScope === 'global' ? ' selected' : '') + '>全局正则</option></select></label>',
      '<label class="cw-settings-row">目标世界书 <input type="text" data-set="bookName" value="' + escapeHtml(settings.bookName || '') + '"></label>',
    ].join('');
  }
  function openSettings() {
    const mask = $('#cw-settings-mask'), dr = $('#cw-settings-drawer');
    if (mask) mask.hidden = false;
    if (dr) dr.hidden = false;
  }
  function closeSettings() {
    const mask = $('#cw-settings-mask'), dr = $('#cw-settings-drawer');
    if (mask) mask.hidden = true;
    if (dr) dr.hidden = true;
  }

  function pickImport() {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = '.json,.png,application/json,image/png';
    inp.onchange = () => { const f = inp.files && inp.files[0]; if (f && opts.onImportCard) opts.onImportCard(f); };
    inp.click();
  }

  function showHelp() {
    const mask = $('#cw-edit-mask');
    if (!mask) return;
    mask.hidden = false;
    mask.innerHTML = '<div class="cw-edit-card cw-help-card"><div class="cw-edit-head"><b>' + icon('key', 15) + ' 键盘快捷键</b><button type="button" data-help-close aria-label="关闭">×</button></div>' +
      '<div class="cw-help-grid"><span>Ctrl / ⌘ + Enter</span><b>发送消息</b><span>Enter</span><b>换行</b><span>↑ / ↓</span><b>翻输入历史</b><span>Esc</span><b>关闭菜单 / 编辑框</b></div></div>';
    const close = () => { mask.hidden = true; mask.innerHTML = ''; };
    mask.querySelector('[data-help-close]').addEventListener('click', close);
    mask.addEventListener('pointerdown', (e) => { if (e.target === mask) close(); });
  }

  function openEditorDialog({ title, value, onSave }) {
    const mask = $('#cw-edit-mask');
    if (!mask) return;
    mask.hidden = false;
    mask.innerHTML = '<form class="cw-edit-card"><div class="cw-edit-head"><b>' + escapeHtml(title || '编辑') + '</b><button type="button" data-edit-close aria-label="关闭">×</button></div>' +
      '<textarea spellcheck="false">' + escapeHtml(value || '') + '</textarea>' +
      '<div class="cw-edit-foot"><button type="button" class="cw-btn" data-edit-close>取消</button><button type="submit" class="cw-btn cw-primary">保存</button></div></form>';
    const close = () => { mask.hidden = true; mask.innerHTML = ''; };
    mask.querySelectorAll('[data-edit-close]').forEach((b) => b.addEventListener('click', close));
    mask.addEventListener('pointerdown', (e) => { if (e.target === mask) close(); });
    mask.querySelector('form').addEventListener('submit', (e) => {
      e.preventDefault();
      const v = mask.querySelector('textarea').value;
      close();
      if (typeof onSave === 'function') onSave(v);
    });
  }

  function renderChat(messages, trace) {
    if (!logEl) return;
    const list = Array.isArray(messages) ? messages : [];
    let html = '';
    if (!list.length) {
      html = '<div class="cw-empty-plain"><div class="cw-empty-mark">' + icon('bolt', 22) + '</div>' +
        '<div class="cw-empty-title">写卡器已就绪</div>' +
        '<div class="cw-empty-desc">说出角色、世界或要改的资产。Agent 会先读现有卡，再按步骤写入，不会凭空覆盖。</div>' +
        '<div class="cw-empty-chips">' +
        '<button type="button" data-example="新建一张卡：先给我三个方向，我选一个再展开。">新建一张卡</button>' +
        '<button type="button" data-example="读取当前卡，列出还缺什么，然后补到可以直接开聊。">检查当前卡</button>' +
        '<button type="button" data-example="给当前卡补三条世界书，先读已有条目，避免重复。">补世界书</button>' +
        '</div></div>';
    }
    const traceList = Array.isArray(trace) ? trace : [];
    list.forEach((m, i) => {
      if (!m) return;
      const role = m.role === 'user' ? 'user' : (m.role === 'system' ? 'system' : 'assistant');
      if (role === 'system') {
        html += '<div class="chat-msg system" data-msg-index="' + i + '"><details class="cw-msg-raw"><summary>系统 · 执行结果</summary><pre>' + escapeHtml(m.content || '') + '</pre></details></div>';
        return;
      }
      const raw = String(m.content || '');
      const split = splitOps(raw);
      const prose = split && split.prose ? split.prose : (raw.indexOf(':::') === 0 ? '' : raw);
      const ops = role === 'assistant' ? parseOps(raw) : [];
      let body = '';
      if (m.reasoning) {
        body += '<details class="dsh-think-row"' + (m.streaming ? ' open' : '') + '><summary><span class="dsh-think-ic">' + icon('sparkle', 13) + '</span><span>思考过程</span></summary><div class="dsh-think-body pv-content">' + md(m.reasoning) + '</div></details>';
      }
      if (m.streaming && !prose) body += '<div class="cw-typing"><i></i><i></i><i></i></div>';
      else body += md(prose || (ops.length ? '本轮直接执行了工具操作，写入结果见下方。' : ''));
      if (m.streaming) body += '<span class="cw-caret"></span>';
      const chips = ops.map((op) => '<span class="cw-op-chip" data-kind="' + escapeHtml(op.kind) + '">' + escapeHtml(op.action + ' ' + op.kind + (op.name ? ':' + op.name : '')) + '</span>').join('');
      html += '<div class="chat-msg ' + role + '" data-msg-index="' + i + '" data-msg-role="' + role + '" data-raw-text="' + escapeHtml(raw) + '">' +
        (role === 'assistant' ? msgAvatar(role) : '') +
        '<div class="msg-body"><div class="bubble">' + body + '</div>' +
        (chips ? '<div class="cw-op-chips">' + chips + '</div>' : '') +
        (ops.length ? '<details class="cw-msg-raw"><summary>原始操作块 · ' + ops.length + ' 个</summary><pre>' + escapeHtml(raw) + '</pre></details>' : '') +
        (role === 'assistant' ? '<div class="msg-time">' + fmtTime(m.time || m.at || Date.now()) + '</div>' : '') +
        '<div class="msg-quick-ops">' +
        '<button class="fb-btn" data-msg-act="copy" data-index="' + i + '" title="复制">' + icon('copy', 12) + '</button>' +
        (role === 'assistant' ? '<button class="fb-btn" data-msg-act="regen" data-index="' + i + '" title="重新生成">' + icon('refresh', 12) + '</button>' : '') +
        '<button class="fb-btn" data-msg-act="revoke" data-index="' + i + '" title="撤回">' + icon('undo', 12) + '</button>' +
        '</div></div></div>';
    });
    if (traceList.length) {
      const opsAll = traceList.reduce((all, st) => all.concat((st && st.ops) || []), []);
      const ok = opsAll.filter((o) => o.status === 'ok').length;
      const fail = opsAll.filter((o) => o.status === 'fail').length;
      const rows = traceList.map((st, i) => {
        const stOps = (st && st.ops) || [];
        return '<div class="cw-trace-row"><span class="cw-trace-no">' + String(i + 1).padStart(2, '0') + '</span><b>第 ' + ((st && st.step) || i + 1) + ' 轮</b><span class="cw-trace-phase">' + escapeHtml((st && st.phase) || 'done') + '</span><span class="cw-trace-count">' + stOps.length + ' 个操作</span>' + (st && st.verdict ? '<span class="' + (st.verdict.pass ? 'cw-trace-ok' : 'cw-trace-bad') + '">' + (st.verdict.pass ? '门禁通过' : '待修正') + '</span>' : '') + '</div>';
      }).join('');
      html += '<details class="cw-agent-trace"><summary>' + icon('layers', 13) + ' Agent 运行轨迹 · ' + traceList.length + ' 轮 · 写入 ' + ok + (fail ? ' · 失败 ' + fail : '') + '</summary><div class="cw-trace-list">' + rows + '</div></details>';
    }
    logEl.innerHTML = html;
    logEl.scrollTop = logEl.scrollHeight;
    $$(logEl, '[data-msg-act]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const act = btn.dataset.msgAct;
        const idx = Number(btn.dataset.index);
        const msg = list[idx] || {};
        if (act === 'copy') {
          const txt = String(msg.content || '');
          navigator.clipboard && navigator.clipboard.writeText(txt).then(() => {
            if (window.toastr) window.toastr.success('已复制消息内容', '写卡器');
          }).catch(() => {});
          return;
        }
        if (opts.onMessageAction) opts.onMessageAction(idx, msg.role || 'assistant', act);
      });
    });
  }

  function renderInspector(data) {
    if (!inspectorEl) return;
    const sections = (data && data.sections) || [];
    const prompt = String((data && data.promptText) || '');
    const total = data && data.budget || settings.budget || 6000;
    let cards = '';
    sections.forEach((s) => {
      cards += '<label class="cw-send-card">' +
        '<input type="checkbox" data-sec="' + escapeHtml(s.id) + '"' + (s.enabled ? ' checked' : '') + '>' +
        '<div><div class="cw-send-title">' + escapeHtml(s.title || s.id) + '<em>' + (s.chars || 0) + ' 字</em></div>' +
        '<div class="cw-send-desc">' + escapeHtml(s.desc || '') + '</div></div></label>';
    });
    inspectorEl.innerHTML = '<div class="cw-send-panel"><div class="cw-send-head"><div><b>' + icon('sliders', 15) + ' 发送内容</b><span>只勾选这一轮要发给 AI 的部分</b></span></div><span class="cw-send-budget">' + Math.round(prompt.length / 4) + ' / ' + total + ' T</span></div>' +
      '<div class="cw-send-body"><div class="cw-send-col"><div class="cw-send-col-head">本轮上下文 <em>点选开关</em></div>' + cards + '</div>' +
      '<div class="cw-send-col"><div class="cw-send-col-head">最终提示词 <em>只读</em></div><textarea class="cw-prompt-box" readonly spellcheck="false">' + escapeHtml(prompt) + '</textarea></div></div></div>';
    $$(inspectorEl, '[data-sec]').forEach((el) => {
      el.addEventListener('change', () => {
        if (opts.onToggleSection) opts.onToggleSection(el.dataset.sec, el.checked);
      });
    });
  }

  function pvSection(title, value, ico, emptyText) {
    const has = String(value == null ? '' : value).trim().length > 0;
    const content = has ? '<div class="pv-content">' + md(value) + '</div>' : '<div class="pv-empty">' + escapeHtml(emptyText || '待生成...') + '</div>';
    return '<div class="pv-section"><h3><span class="sec-left"><span class="dot ' + (has ? 'full' : 'empty') + '"></span>' + (ico || icon('doc', 14)) + ' ' + escapeHtml(title) + '</span><span class="sec-right">' + (has ? String(value).length + ' 字' : '空') + '</span></h3>' + content + '</div>';
  }

  function renderPreview(data) {
    if (!previewEl) return;
    const draft = (data && data.draft) || {};
    const resources = (data && data.resources) || {};
    let h = '';
    h += '<div class="pv-hero"><div class="pv-hero-avatar">' + (draft.name ? escapeHtml(String(draft.name).slice(0, 1)) : '?') + '</div><div><div class="pv-hero-name">' + escapeHtml(draft.name || '未命名角色') + '</div><div class="pv-hero-meta">' + ((draft.tags || []).slice(0, 4).join(' · ') || '角色卡草稿') + '</div></div></div>';
    h += pvSection('名称', draft.name, icon('user', 14));
    h += pvSection('描述', draft.description, icon('doc', 14));
    h += pvSection('性格', draft.personality, icon('sparkle', 14));
    h += pvSection('场景', draft.scenario, icon('map', 14));
    h += pvSection('开场白', draft.first_mes, icon('chat', 14));
    h += pvSection('示例对话', draft.mes_example, icon('layers', 14));
    h += pvSection('作者注', draft.creator_notes, icon('info', 14));
    if (resources && Array.isArray(resources.world) && resources.world.length) {
      h += '<div class="pv-section"><h3><span class="sec-left"><span class="dot full"></span>' + icon('book', 14) + ' 世界书</span><span class="sec-right">' + resources.world.length + ' 条</span></h3><div class="pv-entry-list">' + resources.world.map((w) => '<div class="pv-entry"><div class="pv-entry-content"><b>' + escapeHtml(w.comment || w.name || '条目') + '</b><br>' + escapeHtml(String(w.content || '').slice(0, 500)) + '</div></div>').join('') + '</div></div>';
    }
    const scripts = (data && Array.isArray(data.scripts)) ? data.scripts : [];
    if (scripts.length) {
      h += '<div class="pv-section"><h3><span class="sec-left"><span class="dot full"></span>' + icon('code', 14) + ' 脚本</span><span class="sec-right">' + scripts.length + ' 个</span></h3><div class="pv-entry-list">' + scripts.map((s) => '<div class="pv-entry"><summary><span>' + escapeHtml(s.name || '脚本') + '</span></summary></div>').join('') + '</div></div>';
    }
    previewEl.innerHTML = h;
  }

  function renderSessions(data) {
    slData = data || { sessions: [], currentId: '', current: null };
    if (slPage && !slPage.hidden) renderSlotList();
  }
  function renderFloors() {}

  return {
    mount, open, close, toggle,
    setBusy(value) {
      busy = !!value;
      if (!root) return;
      root.classList.toggle('cw-busy', busy);
      if (sendBtn) {
        sendBtn.classList.toggle('is-busy', busy);
        sendBtn.title = busy ? '停止生成' : '发送（Ctrl+Enter）';
        sendBtn.setAttribute('aria-label', busy ? '停止生成' : '发送');
      }
      if (inputEl) inputEl.setAttribute('aria-busy', busy ? 'true' : 'false');
    },
    setStatus(text) {
      if (statusEl) statusEl.textContent = text || '';
    },
    setTokens(n, budget) {
      const label = $('#cw-ctx-chip');
      const fill = $('#cw-cm-fill');
      if (!label) return;
      const v = Number(n) || 0;
      const pct = Math.max(0, Math.min(100, Math.round(v / Math.max(1, budget || settings.budget || 6000) * 100)));
      label.textContent = pct + '%';
      if (fill) fill.setAttribute('stroke-dashoffset', String(43.98 * (1 - pct / 100)));
      const meter = $('#cw-context-meter');
      if (meter) meter.title = '本轮提示词约 ' + v + ' token' + (budget ? '，预算 ' + budget : '');
    },
    setPhase(text, state) {
      if (!phaseEl) return;
      phaseEl.dataset.state = state || 'idle';
      const label = $('#cw-phase-text');
      if (label) label.textContent = text || '待命';
    },
    renderChat,
    renderInspector,
    renderPreview,
    renderSessions,
    renderFloors,
  };
}
