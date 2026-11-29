/**
 * 三个视图的渲染：发送内容 / 对话 / 预览
 * 全部字符串拼装 + 事件委托，不引入额外框架。
 */
import { escapeHtml, estimateTokens } from '../st.js';
import { splitOps, parseOps } from '../ops.js';
import { icon } from './icons.js';

function fmtTokens(n) {
  if (n >= 1000) return (n / 1000).toFixed(1) + 'k';
  return String(n);
}

/**
 * 原版对话的 Markdown 阅读层。先转义再加受控标签，模型输出不能直接注入 HTML。
 * 支持标题、粗体、行内代码、代码块、列表、引用和分隔线，足够覆盖写卡对话。
 */
function renderMarkdown(text, compact) {
  let html = escapeHtml(String(text == null ? '' : text));
  const blocks = [];
  html = html.replace(/```([^\n]*)\n([\s\S]*?)```/g, (_, lang, code) => {
    const token = '\u0000CWCODE' + blocks.length + '\u0000';
    blocks.push('<pre class="cw-code-block"><code data-lang="' + escapeHtml(String(lang || '').trim()) + '">' + code.trimEnd() + '</code><button type="button" class="cw-code-copy" title="复制代码">' + icon('copy', 12) + '</button></pre>');
    return token;
  });
  html = html
    .replace(/^###\s+(.+)$/gm, '<h4>$1</h4>')
    .replace(/^##\s+(.+)$/gm, '<h3>$1</h3>')
    .replace(/^#\s+(.+)$/gm, '<h2>$1</h2>')
    .replace(/^&gt;\s?(.+)$/gm, '<blockquote>$1</blockquote>')
    .replace(/^\s*[-*]\s+(.+)$/gm, '<span class="cw-md-li">• $1</span>')
    .replace(/^\s*(\d+)[.)]\s+(.+)$/gm, '<span class="cw-md-li"><b>$1.</b> $2</span>')
    .replace(/^---+$/gm, '<hr>')
    .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
    .replace(/__([^_\n]+)__/g, '<strong>$1</strong>')
    .replace(/`([^`\n]+)`/g, '<code>$1</code>');
  html = html.replace(/\u0000CWCODE(\d+)\u0000/g, (_, i) => blocks[Number(i)] || '');
  if (!compact) html = html.replace(/\n/g, '<br>');
  return html;
}

function renderAttachments(msg) {
  const list = Array.isArray(msg.attachments) ? msg.attachments : [];
  if (!list.length) return '';
  return '<div class="cw-attachments">' + list.map((a) => {
    const name = escapeHtml(a.name || '附件');
    const kind = /^image\//.test(a.type || '') ? 'image' : 'document';
    return '<span class="cw-att-chip" data-kind="' + kind + '" title="' + name + '">' +
      icon(kind === 'image' ? 'image' : 'document', 12) +
      '<span>' + name + '</span>' +
      (a.size ? '<em>' + Math.max(1, Math.round(Number(a.size) / 1024)) + ' KB</em>' : '') +
      '</span>';
  }).join('') + '</div>';
}

/* ------------------------------ 发送内容 ------------------------------ */
export function renderInspector(container, data, onToggle) {
  const { sections = [], promptText = '', budget = 6000 } = data || {};
  const total = estimateTokens(promptText);

  const groups = {};
  sections.forEach((s) => {
    groups[s.group] = groups[s.group] || [];
    groups[s.group].push(s);
  });

  const parts = [
    '<div class="cw-sec-head">发送内容',
    '  <span class="cw-token">≈' + fmtTokens(total) + ' / ' + fmtTokens(budget) + '</span>',
    '</div>',
  ];

  Object.keys(groups).forEach((group) => {
    parts.push('<div class="cw-group"><div class="cw-group-title">' + escapeHtml(group) + '</div>');
    groups[group].forEach((s) => {
      parts.push([
        '<label class="cw-section' + (s.enabled ? '' : ' cw-off') + '">',
        '  <input type="checkbox" data-sec="' + escapeHtml(s.id) + '"' + (s.enabled ? ' checked' : '') + '>',
        '  <div class="cw-section-main">',
        '    <div class="cw-section-title">' + escapeHtml(s.title),
        '      <span class="cw-section-token">' + fmtTokens(s.tokens) + '</span></div>',
        '    <div class="cw-section-desc">' + escapeHtml(s.desc) + '</div>',
        '  </div>',
        '</label>',
      ].join(''));
    });
    parts.push('</div>');
  });

  parts.push([
    '<details class="cw-prompt-view">',
    '  <summary>查看组装后的提示词</summary>',
    '  <textarea readonly spellcheck="false">' + escapeHtml(promptText) + '</textarea>',
    '</details>',
  ].join(''));

  container.innerHTML = parts.join('');
  container.querySelectorAll('input[data-sec]').forEach((box) => {
    box.addEventListener('change', () => {
      if (typeof onToggle === 'function') onToggle(box.dataset.sec, box.checked);
    });
  });
}

/* -------------------------------- 对话 -------------------------------- */
function renderMessageActions(msg, index) {
  if (!['user', 'assistant'].includes(msg.role)) return '';
  return [
    '<div class="cw-msg-actions" role="toolbar" aria-label="消息操作">',
    '  <button type="button" data-msg-act="edit" title="修改这条消息">' + icon('edit', 12) + '<span>修改</span></button>',
    '  <button type="button" data-msg-act="copy" title="复制原文">' + icon('copy', 12) + '<span>复制</span></button>',
    '  <button type="button" data-msg-act="wide" title="加宽阅读">' + icon('eye', 12) + '<span>宽读</span></button>',
    '  <button type="button" data-msg-act="revoke" class="cw-danger" title="撤回这条及其后的消息">' + icon('undo', 12) + '<span>撤回</span></button>',
    '  <button type="button" data-msg-act="regen" title="从这条重新生成">' + icon('refresh', 12) + '<span>重试</span></button>',
    '</div>',
  ].join('');
}

function formatMessageTime(msg) {
  if (!msg || !msg.time) return '';
  const d = new Date(msg.time);
  if (Number.isNaN(d.getTime())) return '';
  return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
}

function renderBubbleBody(text, cls) {
  const value = String(text == null ? '' : text);
  const folded = value.length > 1250;
  return '<div class="' + cls + (folded ? ' cw-folded' : '') + '" data-raw-text="' + escapeHtml(value) + '">' +
    (folded
      ? '<details class="cw-msg-fold"><summary><span class="cw-fold-preview">' + renderMarkdown(value.slice(0, 360), true) + '</span><span class="cw-fold-cue">展开全文 · ' + value.length + ' 字</span></summary><div class="cw-fold-full">' + renderMarkdown(value) + '</div></details>'
      : renderMarkdown(value)) +
    '</div>';
}

function renderReasoning(text, running) {
  const value = String(text || '').trim();
  if (!value) {
    return running ? '<details class="cw-thought" open><summary><span class="cw-thought-pulse"></span>思考</summary><div class="cw-thought-body cw-muted">等待模型返回推理内容…</div></details>' : '';
  }
  return '<details class="cw-thought"' + (running ? ' open' : '') + '><summary><span class="cw-thought-pulse' + (running ? ' cw-running' : '') + '"></span>' +
    (running ? '思考' : '已思考') +
    '<span class="cw-thought-count">' + value.length + ' 字</span></summary>' +
    '<div class="cw-thought-body">' + renderMarkdown(value) + '</div></details>';
}

function renderMessage(msg, index) {
  const role = msg.role;
  if (role === 'user') {
    return [
      '<div class="cw-msg cw-msg-user" data-msg-index="' + index + '" data-msg-role="user" data-raw-text="' + escapeHtml(msg.content) + '">',
      '  <div class="cw-msg-body">' + renderAttachments(msg),
      renderBubbleBody(msg.content, 'cw-bubble'),
      '    <div class="cw-msg-meta">你' + (formatMessageTime(msg) ? ' · ' + formatMessageTime(msg) : '') + '</div>',
      renderMessageActions(msg, index),
      '  </div>',
      '</div>',
    ].join('');
  }
  if (msg.streaming) {
    const split = splitOps(msg.content);
    const live = split.prose || '';
    return [
      '<div class="cw-msg cw-msg-ai cw-streaming" data-msg-index="' + index + '" data-msg-role="assistant" data-raw-text="' + escapeHtml(msg.content) + '">',
      '  <div class="cw-msg-body">' + renderReasoning(msg.reasoning, true),
      '    <div class="cw-bubble cw-live-bubble">' + (live ? renderMarkdown(live) : '<span class="cw-typing"><i></i><i></i><i></i></span>') + '<span class="cw-caret"></span></div>',
      '  </div>',
      '</div>',
    ].join('');
  }
  if (role === 'system') {
    return '<details class="cw-msg cw-msg-system" data-msg-index="' + index + '"><summary>' + icon('checkCircle', 12) + ' 系统 · 执行结果</summary><pre>' + escapeHtml(msg.content) + '</pre></details>';
  }
  if (role === 'ask') {
    const ask = msg.ask || { question: msg.content, options: [] };
    const opts = (ask.options || []).map((o) => '<button class="cw-btn cw-ask-opt" data-ask="' + escapeHtml(o) + '">' + escapeHtml(o) + '</button>').join('');
    return [
      '<div class="cw-msg cw-msg-ask">',
      '  <div class="cw-ask-q">' + escapeHtml(ask.question || msg.content) + '</div>',
      opts ? '<div class="cw-ask-opts">' + opts + '<button class="cw-btn cw-ask-opt cw-ask-custom" data-ask="__custom">自己说</button></div>' : '',
      '</div>',
    ].join('');
  }

  const ops = parseOps(msg.content);
  const { prose } = splitOps(msg.content);
  const opChips = ops.map((op) => '<span class="cw-chip cw-chip-' + escapeHtml(op.kind) + '">' + escapeHtml(op.action + ' ' + op.kind + (op.name ? ':' + op.name : '')) + '</span>').join('');
  return [
    '<div class="cw-msg cw-msg-ai" data-msg-index="' + index + '" data-msg-role="assistant" data-raw-text="' + escapeHtml(msg.content) + '">',
    '  <div class="cw-msg-body">',
    renderReasoning(msg.reasoning, false),
    renderBubbleBody(prose || '本轮直接执行了工具操作，写入结果见下方。', 'cw-bubble'),
    opChips ? '<div class="cw-chips">' + opChips + '</div>' : '',
    ops.length ? '<details class="cw-msg-raw"><summary>原始输出</summary><pre>' + escapeHtml(msg.content) + '</pre></details>' : '',
    formatMessageTime(msg) ? '<div class="cw-msg-meta">' + formatMessageTime(msg) + '</div>' : '',
    renderMessageActions(msg, index),
    '  </div>',
    '</div>',
  ].join('');
}

function fmtMs(ms) {
  if (!ms || ms < 0) return '';
  if (ms < 1000) return ms + 'ms';
  return (ms / 1000).toFixed(1) + 's';
}

function renderTrace(trace) {
  const list = (trace || []).filter(Boolean);
  if (!list.length) return '';
  const opsAll = list.reduce((all, st) => all.concat(st.ops || []), []);
  const okCount = opsAll.filter((o) => o.status === 'ok').length;
  const failCount = opsAll.filter((o) => o.status === 'fail').length;
  const skipCount = opsAll.filter((o) => o.status === 'skip').length;
  const steps = list.map((st, i) => {
    const phase = st.phase || 'done';
    const ops = (st.ops || []).map((op) => {
      const status = op.status || 'ok';
      const mark = status === 'ok' ? '✓' : status === 'fail' ? '×' : status === 'skip' ? '↺' : '·';
      return '<div class="cw-op" data-status="' + escapeHtml(status) + '">'
        + '<span class="cw-op-mark">' + mark + '</span>'
        + '<span class="cw-op-label">' + escapeHtml(op.label || '') + '</span>'
        + (op.ms ? '<span class="cw-op-ms">' + fmtMs(op.ms) + '</span>' : '')
        + (status === 'fail' && op.message ? '<span class="cw-op-note">' + escapeHtml(String(op.message).slice(0, 60)) + '</span>' : '')
        + '</div>';
    }).join('');
    const end = st.endedAt || ((phase === 'thinking' || phase === 'acting') ? Date.now() : 0);
    const time = fmtMs(end && st.startedAt ? end - st.startedAt : 0);
    return '<li class="cw-trace-step" data-phase="' + escapeHtml(phase) + '">'
      + '<div class="cw-trace-head"><span class="cw-trace-idx">' + String(i + 1).padStart(2, '0') + '</span>'
      + '<b>第 ' + (st.step || i + 1) + ' 轮</b>'
      + '<span class="cw-trace-state">' + escapeHtml(phase === 'thinking' ? '思考中' : phase === 'acting' ? '执行中' : phase === 'done' ? '完成' : phase === 'waiting' ? '等待回答' : phase === 'stopped' ? '已停止' : phase === 'empty' ? '空转' : '结束') + '</span>'
      + (time ? '<span class="cw-trace-time">' + time + '</span>' : '')
      + '</div>'
      + (ops ? '<div class="cw-trace-ops">' + ops + '</div>' : '')
      + (st.verdict ? '<div class="cw-trace-verdict' + (st.verdict.pass ? ' cw-ok' : ' cw-fail') + '">'
        + (st.verdict.pass ? '✓ 门禁通过' : '× 门禁未过') + ' · ' + escapeHtml(String(st.verdict.step || '').slice(0, 46))
        + (!st.verdict.pass && st.verdict.missing && st.verdict.missing.length ? '<em>' + escapeHtml(st.verdict.missing.join('；')).slice(0, 120) + '</em>' : '')
        + '</div>' : '')
      + '</li>';
  }).join('');
  return [
    '<section class="cw-trace" aria-label="运行轨迹">',
    '  <div class="cw-trace-top"><span class="cw-trace-title">' + icon('layers', 13) + ' 运行轨迹</span><span class="cw-trace-sum">' + list.length + ' 轮 · 写入 ' + okCount + (skipCount ? ' · 跳过 ' + skipCount : '') + (failCount ? ' · 失败 ' + failCount : '') + '</span></div>',
    '  <ol class="cw-trace-list">' + steps + '</ol>',
    '</section>',
  ].join('');
}

export function renderChat(container, messages, trace) {
  const list = (messages || [])
    .map((m, index) => ({ m, index }))
    .filter(({ m }) => m.role !== 'system' || /执行结果|失败|空内容|没有 :::/.test(m.content));
  if (!list.length) {
    container.innerHTML = [
      '<div class="cw-welcome">',
      '  <h2 class="cw-welcome-title">' + icon('sparkle', 22, 'cw-welcome-ic') + ' 开始一张新的角色卡</h2>',
      '  <p class="cw-welcome-lead">说出你想要的世界、角色，或者一个界面。它会写成一张可以直接用的酒馆角色卡——世界观、世界书条目、开场白，需要的话再加上 MVU 变量系统和前端界面。</p>',
      '  <div class="cw-welcome-features">',
      '    <div class="cw-wf-item"><div class="cw-wf-icon">' + icon('chat', 18) + '</div><div class="cw-wf-copy"><div class="cw-wf-title">对话式创作</div><div class="cw-wf-desc">用自然语言描述需求，自动拆解成步骤，一步步写完</div></div></div>',
      '    <div class="cw-wf-item"><div class="cw-wf-icon">' + icon('sliders', 18) + '</div><div class="cw-wf-copy"><div class="cw-wf-title">MVU 变量系统</div><div class="cw-wf-desc">变量结构、初始值、更新规则与状态栏，一次配齐</div></div></div>',
      '    <div class="cw-wf-item"><div class="cw-wf-icon">' + icon('layers', 18) + '</div><div class="cw-wf-copy"><div class="cw-wf-title">前端界面</div><div class="cw-wf-desc">正文美化、结构化数据面板，生成后即刻可预览</div></div></div>',
      '    <div class="cw-wf-item"><div class="cw-wf-icon">' + icon('save', 18) + '</div><div class="cw-wf-copy"><div class="cw-wf-title">一键写入酒馆</div><div class="cw-wf-desc">世界书、变量、正则、脚本自动装配进当前角色卡</div></div></div>',
      '  </div>',
      '  <button class="cw-start-btn" type="button" data-focus-input>开始创作</button>',
      '  <div class="cw-welcome-templates">',
      '    <span class="cw-wt-label">或者从模板开始</span>',
      '    <button class="cw-wt-chip cw-example" type="button" data-example="帮我写一个都市异能角色卡：主角在普通写字楼上班，夜里会觉醒一种代价高昂的能力，每次使用都会失去一段记忆。">都市异能</button>',
      '    <button class="cw-wt-chip cw-example" type="button" data-example="帮我写一个雾港守夜人的角色卡：一座被雾包围的港城，守夜人负责在夜里点灯，让城市记得自己。">雾港守夜人</button>',
      '    <button class="cw-wt-chip cw-example" type="button" data-example="帮我写一个校园日常角色卡：毕业前最后一个学期，四个朋友决定把没做过的事列成清单，一件件完成。">校园日常</button>',
      '    <button class="cw-wt-chip cw-example" type="button" data-example="按 MVU 八件套建一张带变量系统的卡：固定层用按钮铺，你写变量结构、初始变量、更新规则和状态栏 HTML">MVU 八件套</button>',
      '  </div>',
      '  <div class="cw-welcome-actions">',
      '    <button class="cw-wbtn" type="button" data-act="import">' + icon('download', 15) + ' 导入现有卡</button>',
      '    <button class="cw-wbtn" type="button" data-act="slots">' + icon('folderOpen', 15) + ' 查看存档</button>',
      '  </div>',
      '  <p class="cw-welcome-foot">内容保存在本地，随时可以在「更多 → 写入酒馆角色卡」装配使用。</p>',
      '</div>',
    ].join('') + renderTrace(trace);
    return;
  }
  const stick = container.scrollHeight - container.scrollTop - container.clientHeight < 96;
  const keepTop = container.scrollTop;
  container.innerHTML = list.map(({ m, index }) => renderMessage(m, index)).join('') + renderTrace(trace);
  container.scrollTop = stick ? container.scrollHeight : keepTop;
}

/* -------------------------------- 预览 -------------------------------- */
function renderResItem(kind, item) {
  const body = kind === 'worldinfo'
    ? (item.content || '')
    : kind === 'script'
      ? (item.content || '')
      : [item.find || '', '', item.replace || ''].join('\n');
  const meta = kind === 'worldinfo'
    ? ((item.enabled ? '启用' : '禁用') + ' · ' + (item.constant ? '常驻' : '触发') + ' · order ' + item.order + (item.keys && item.keys.length ? ' · 关键词 ' + item.keys.join('、') : ''))
    : kind === 'script'
      ? (item.source || '草稿') + (item.enabled === false ? ' · 已停用' : '')
      : ('位置 ' + ((item.placement || []).join('/') || '—') + (item.enabled === false ? ' · 已停用' : ''));
  return [
    '<details class="cw-res-item" data-kind="' + escapeHtml(kind) + '">',
    '  <summary>',
    '    <span class="cw-res-dot"></span>',
    '    <b>' + escapeHtml(item.name || item.comment || '未命名') + '</b>',
    '    <em>' + escapeHtml(meta) + '</em>',
    '  </summary>',
    '  <div class="cw-res-body">',
    '    <pre class="cw-res-pre">' + (String(body).trim() ? escapeHtml(String(body).trim()) : '<span class="cw-muted">（空）</span>') + '</pre>',
    '    <button class="cw-res-copy" data-copy="' + escapeHtml(String(body)) + '">复制正文</button>',
    '  </div>',
    '</details>',
  ].join('');
}

function renderResourceBrowser(resources) {
  const d = resources && resources.details;
  if (!d) {
    return [
      '<div class="cw-preview-sec cw-res-sec">',
      '  <div class="cw-preview-sec-head">资源内容<span class="cw-count">读取中…</span></div>',
      '  <div class="cw-muted">世界书条目、脚本、正则正文正在从酒馆读取</div>',
      '</div>',
    ].join('');
  }
  const entries = d.entries || [];
  const scripts = d.scripts || [];
  const regexes = d.regexes || [];
  const groups = [
    ['worldinfo', '世界书条目', entries, true],
    ['script', '脚本', scripts, true],
    ['regex', '正则', regexes, true],
  ];
  return [
    '<div class="cw-preview-sec cw-res-sec">',
    '  <div class="cw-preview-sec-head">资源内容<span class="cw-count">' + (entries.length + scripts.length + regexes.length) + '</span></div>',
    groups.map(([kind, label, list, open]) => [
      '<details class="cw-res-group" data-kind="' + kind + '"' + (open ? ' open' : '') + '>',
      '  <summary><span>' + label + '</span><b>' + list.length + '</b></summary>',
      '  <div class="cw-res-list">',
      list.length ? list.map((it) => renderResItem(kind, kind === 'regex' ? Object.assign({}, it, { name: it.name }) : (kind === 'script' ? it : Object.assign({}, it, { name: it.comment })))).join('') : '<div class="cw-muted">暂无</div>',
      '  </div>',
      '</details>',
    ].join('')).join(''),
    '</div>',
  ].join('');
}

const FIELD_LABELS = [
  ['name', '名称'], ['description', '描述'], ['personality', '性格'],
  ['scenario', '场景'], ['first_mes', '首条消息'], ['mes_example', '对话示例'],
  ['creator_notes', '作者注释'], ['alternate_greetings', '备选开场'],
  ['system_prompt', '系统提示'], ['post_history_instructions', '历史后指令'],
  ['tags', '标签'],
];

export function renderPreview(container, data, opts) {
  const { draft = {}, changes = null, resources = {}, scripts = [] } = data || {};
  const rows = FIELD_LABELS.map(([key, label]) => {
    const value = key === 'tags'
      ? (draft.tags || []).join('、')
      : key === 'alternate_greetings'
        ? (draft.alternate_greetings || []).join('\n\n---\n\n')
        : (draft[key] || '');
    return [
      '<button type="button" class="cw-field" data-edit-draft="' + key + '" title="点击编辑' + label + '">',
      '  <div class="cw-field-label">' + label + icon('edit', 11) + '</div>',
      '  <div class="cw-field-value' + (value ? '' : ' cw-empty-value') + '">' + (value ? escapeHtml(String(value)).replace(/\n/g, '<br>') : '待生成…') + '</div>',
      '</button>',
    ].join('');
  }).join('');

  const plan = data.plan || [];
  const todos = data.todos || [];
  const planBlock = (plan.length || todos.length) ? [
    '<div class="cw-preview-sec">',
    '  <div class="cw-preview-sec-head">计划 / 待办</div>',
    plan.length ? '<ol class="cw-plan">' + plan.map((p) => '<li data-status="' + escapeHtml(p.status || 'pending') + '">'
      + ({ pending: '○', doing: '◐', done: '✓', blocked: '⚠' }[p.status] || '○') + ' ' + escapeHtml(p.text)
      + (p.verify && !p.verify.pass && p.verify.missing && p.verify.missing.length ? '<em class="cw-plan-err">' + escapeHtml(p.verify.missing.join('；')).slice(0, 100) + '</em>' : '')
      + '</li>').join('') + '</ol>' : '',
    todos.length ? '<div class="cw-todos">' + todos.map((t) => {
      const mark = { pending: '☐', doing: '◐', done: '☑', blocked: '⚠' }[t.status] || '☐';
      return '<div class="cw-todo cw-todo-' + escapeHtml(t.status) + '"><span>' + mark + '</span>' + escapeHtml(t.text) + '</div>';
    }).join('') + '</div>' : '',
    '</div>',
  ].join('') : '';

  const avatarPrompt = draft.avatar_prompt || '';
  const avatarBlock = [
    '<div class="cw-preview-sec">',
    '  <div class="cw-preview-sec-head">头像提示词</div>',
    avatarPrompt
      ? '<div class="cw-avatar-prompt">' + escapeHtml(avatarPrompt) + '</div><button class="cw-btn cw-ghost" data-pv="copyAvatar">' + icon('copy', 13) + ' 复制提示词</button>'
      : '<div class="cw-muted">还没生成，勾上「头像提示词」段再对话</div>',
    '</div>',
  ].join('');

  const changeItems = changes && changes.items ? changes.items : [];
  const changeBlock = [
    '<div class="cw-preview-sec">',
    '  <div class="cw-preview-sec-head">本轮变更<span class="cw-count">' + changeItems.length + '</span></div>',
    changeItems.length
      ? '<ul class="cw-change-list">' + changeItems.map((it) => '<li><b>' + escapeHtml(it.label) + '</b><span>' + escapeHtml(it.message || '') + '</span></li>').join('') + '</ul>'
      : '<div class="cw-muted">还没有写入动作</div>',
    changeItems.length ? '  <button class="cw-btn cw-ghost" data-pv="rollback">回滚本轮</button>' : '',
    '</div>',
  ].join('');

  const metaBlock = [
    '<div class="cw-preview-sec">',
    '  <div class="cw-preview-sec-head">资源</div>',
    '  <div class="cw-meta-row"><span>世界书</span><b>' + escapeHtml(resources.book || '未定') + '</b></div>',
    '  <div class="cw-meta-row"><span>正则</span><b>' + ((resources.regex || []).length) + ' 条（' + ((resources.mvu && resources.mvu.scope === 'global') ? '全局' : '卡内') + '）</b></div>',
    (resources.mvu ? '  <div class="cw-meta-row"><span>MVU 资产</span><b>' + resources.mvu.entries + ' 条目 · ' + resources.mvu.regex + ' 正则 · 1 脚本</b></div>' : ''),
    '  <div class="cw-meta-row"><span>脚本草稿</span><b>' + (scripts.length ? escapeHtml(scripts.map((s) => s.name).join('、')) : '无') + '</b></div>',
    '  <div class="cw-meta-row"><span>脚本库</span><b>' + ((resources.helperScripts || []).length ? escapeHtml(resources.helperScripts.join('、')) : (resources.helperAvailable ? '空' : '未装酒馆助手')) + '</b></div>',
    '</div>',
  ].join('');

  const actions = [
    '<div class="cw-preview-actions">',
    '  <button class="cw-btn cw-primary" data-pv="save">' + icon('save', 14) + ' 建卡进酒馆</button>',
    '  <button class="cw-btn" data-pv="export">' + icon('download', 14) + ' 导出 JSON</button>',
    '  <button class="cw-btn" data-pv="exportPng">' + icon('image', 14) + ' 导出 PNG</button>',
    '  <button class="cw-btn" data-act="import">' + icon('paperclip', 14) + ' 导入卡</button>',
    '  <button class="cw-btn" data-pv="mvu">' + icon('layers', 14) + ' MVU 八件套</button>',
    '  <button class="cw-btn" data-pv="rxcheck">' + icon('checkCircle', 14) + ' 正则体检</button>',
    '  <button class="cw-btn" data-act="avatar">' + icon('user', 14) + ' 设头像</button>',
    '  <input type="file" id="cw-file" accept=".json,.png,application/json,image/png" hidden>',
    '  <input type="file" id="cw-avatar" accept="image/png,image/jpeg,image/webp" hidden>',
    '</div>',
  ].join('');

  const filledFields = FIELD_LABELS.filter(([key]) => String(draft[key] || '').trim()).length;
  const statGrid = [
    '<div class="cw-stat-grid">',
    '  <div class="cw-stat"><b>' + filledFields + '<small>/' + FIELD_LABELS.length + '</small></b><span>字段</span></div>',
    '  <div class="cw-stat"><b>' + ((resources.regex || []).length) + '</b><span>正则</span></div>',
    '  <div class="cw-stat"><b>' + scripts.length + '</b><span>脚本草稿</span></div>',
    '  <div class="cw-stat"><b>' + ((changes && changes.items ? changes.items.length : 0)) + '</b><span>本轮写入</span></div>',
    '</div>',
  ].join('');

  const auditItems = [
    ['名称', !!String(draft.name || '').trim()],
    ['描述', !!String(draft.description || '').trim()],
    ['性格/场景', !!String(draft.personality || draft.scenario || '').trim()],
    ['首条消息', !!String(draft.first_mes || '').trim()],
    ['对话示例', !!String(draft.mes_example || '').trim()],
    ['MVU 美化', (resources.regex || []).some((r) => String(r).includes('MVU状态栏') || String(r).includes('变量完成'))],
  ];
  const auditOk = auditItems.filter((x) => x[1]).length;
  const auditBlock = [
    '<div class="cw-audit">',
    '  <div class="cw-audit-head"><span>成品体检</span><b class="' + (auditOk === auditItems.length ? 'cw-audit-perfect' : '') + '">' + auditOk + '/' + auditItems.length + '</b></div>',
    '  <div class="cw-audit-grid">' + auditItems.map(([label, ok]) => '<span class="cw-audit-item' + (ok ? ' cw-audit-ok' : '') + '">' + (ok ? '✓' : '○') + ' ' + label + '</span>').join('') + '</div>',
    '</div>',
  ].join('');

  container.innerHTML = '<div class="cw-preview-inner">' + statGrid + auditBlock + renderResourceBrowser(resources) + rows + avatarBlock + planBlock + metaBlock + changeBlock + actions + '</div>';

  container.querySelectorAll('.cw-res-copy').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      try {
        await navigator.clipboard.writeText(btn.dataset.copy || '');
        const old = btn.textContent;
        btn.textContent = '已复制';
        setTimeout(() => { btn.textContent = old; }, 1200);
      } catch (_) { btn.textContent = '复制失败'; }
    });
  });

  container.querySelectorAll('[data-pv]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const act = btn.dataset.pv;
      if (act === 'rollback' && opts.onRollback) opts.onRollback();
      if (act === 'save' && opts.onSaveCard) opts.onSaveCard();
      if (act === 'export' && opts.onExport) opts.onExport();
      if (act === 'exportPng' && opts.onExportPng) opts.onExportPng();
      if (act === 'copyAvatar' && opts.onCopyAvatar) opts.onCopyAvatar(avatarPrompt);
      if (act === 'mvu' && opts.onMvu) opts.onMvu();
      if (act === 'rxcheck' && opts.onRegexCheck) opts.onRegexCheck();
    });
  });

  container.querySelectorAll('[data-edit-draft]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (opts && opts.onEditDraft) opts.onEditDraft(btn.dataset.editDraft, FIELD_LABELS.find((x) => x[0] === btn.dataset.editDraft)?.[1] || btn.dataset.editDraft);
    });
  });
}


/* ------------------------------ 存档槽位 ------------------------------ */
export function renderSessions(container, data, opts) {
  const { sessions = [], currentId = '' } = data || {};
  if (!sessions.length) {
    container.innerHTML = '<div class="cw-slots-head">本地草稿</div><div class="cw-muted">还没有存档，对话一次会自动存</div>';
    return;
  }
  const items = sessions.map((s) => {
    const name = escapeHtml(s.name || (s.draft && s.draft.name) || '未命名草稿');
    const time = new Date(s.updatedAt || Date.now());
    const stamp = (time.getMonth() + 1) + '/' + time.getDate() + ' ' + String(time.getHours()).padStart(2, '0') + ':' + String(time.getMinutes()).padStart(2, '0');
    const active = s.id === currentId ? ' cw-slot-active' : '';
    return [
      '<div class="cw-slot' + active + '">',
      '  <button class="cw-slot-main" data-load="' + escapeHtml(s.id) + '">',
      '    <b>' + name + '</b><span>' + stamp + ' · ' + ((s.history || []).length) + ' 条</span>',
      '  </button>',
      '  <button class="cw-slot-del" data-del="' + escapeHtml(s.id) + '" title="删除这份草稿">×</button>',
      '</div>',
    ].join('');
  }).join('');

  container.innerHTML = '<div class="cw-slots-head">本地草稿<span class="cw-slots-tip">点开切换</span></div>' + items;

  container.querySelectorAll('[data-load]').forEach((btn) => {
    btn.addEventListener('click', () => { if (opts.onLoadSession) opts.onLoadSession(btn.dataset.load); });
  });
  container.querySelectorAll('[data-del]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (opts.onDeleteSession) opts.onDeleteSession(btn.dataset.del);
    });
  });
}


/* ------------------------------ 楼层快照 ------------------------------ */
export function renderFloors(container, data, opts) {
  const floors = (data && data.floors) || [];
  if (!floors.length) {
    container.innerHTML = '<div class="cw-slots-head">楼层快照</div><div class="cw-muted">每轮对话结束自动存一层，最多留 12 层</div>';
    return;
  }
  const items = floors.map((f, idx) => {
    const time = new Date(f.ts || Date.now());
    const stamp = String(time.getHours()).padStart(2, '0') + ':' + String(time.getMinutes()).padStart(2, '0');
    const ver = (f.data && f.data.versions) ? Object.keys(f.data.versions).length : 0;
    return [
      '<div class="cw-slot' + (idx === 0 ? ' cw-slot-active' : '') + '">',
      '  <button class="cw-slot-main" data-floor="' + escapeHtml(f.id) + '">',
      '    <b>' + escapeHtml(f.label || '未命名') + '</b><span>' + stamp + ' · ' + ((f.data && f.data.history) || []).length + ' 条 · ' + ver + ' 个版本</span>',
      '  </button>',
      '</div>',
    ].join('');
  }).join('');
  container.innerHTML = '<div class="cw-slots-head">楼层快照<span class="cw-slots-tip">点一层回到当时</span></div>' + items;

  container.querySelectorAll('[data-floor]').forEach((btn) => {
    btn.addEventListener('click', () => { if (opts && opts.onLoadFloor) opts.onLoadFloor(btn.dataset.floor); });
  });
}
