/**
 * v329.59 前端复刻壳层：
 * - DOM/CSS 直接沿用 329.59 的 .app / topbar / main / chat-panel / composer / preview-panel
 * - 内部仍接本仓库的真 Agent 状态与回调，不复制原脚本的旧存储逻辑
 */
import { escapeHtml, estimateTokens } from '../st.js';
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

const SEND_COLS = [
  { k: 'general', label: '通用提示词', hint: '所有情况都适用' },
  { k: 'writing', label: '写作内容', hint: '开场白/世界书/描述等' },
  { k: 'data', label: '发送数据', hint: '聊天/文件/图片/卡内容' },
  { k: 'domain', label: '专项规范', hint: 'MVU/脚本/正则/前端' },
];

const SEND_DEFS = [
  { k: 'core', col: 'general', title: '核心规则', desc: 'AI 的身份、说话方式、必须用 ::: 操作块交付、输出格式提醒。关掉可能存不进卡片。', danger: true, sections: ['role', 'protocol'] },
  { k: 'lineEdit', col: 'general', title: '行级编辑协议', desc: '改脚本/正则时只输出改动的几行。关掉会整份重写，费 token 还容易改坏。', danger: true, sections: ['protocol', 'tools'] },
  { k: 'latest', col: 'general', title: '最新指令', desc: '你刚发的这条需求。关掉 AI 不知道要做什么。', danger: true },
  { k: 'quick', col: 'general', title: '快捷动作指令', desc: '点快捷按钮时附带的任务说明。' },
  { k: 'macros', col: 'general', title: '宏与命令', desc: '{{宏}} 与 /命令 的用法（命中宏/命令需求时发送）。', sections: ['macro'] },
  { k: 'agent', col: 'general', title: 'Agent 执行提示', desc: 'AI 自动连续执行时的步骤、计划、已完成清单。', sections: ['loop'] },
  { k: 'habits', col: 'general', title: '写作习惯', desc: '按你平时偏好总结的风格要求。关掉按默认风格写。', sections: ['style'] },
  { k: 'personaPrompt', col: 'general', title: '用户人设提示', desc: '关于你的称呼、性别、偏好等设定。' },
  { k: 'refPriority', col: 'general', title: '资料优先', desc: '要求 AI 回答前先引用附件/世界书并标注来源。' },
  { k: 'guideOpening', col: 'writing', title: '开场白写法', desc: '教 AI 怎么写开场白：切入方式、长度、留互动口、不替玩家做决定。' },
  { k: 'guideName', col: 'writing', title: '世界名写法', desc: '教 AI 怎么起世界名/角色名：长度、题材贴合、不撞名、可带别称。' },
  { k: 'guideWorld', col: 'writing', title: '世界观写法', desc: '教 AI 怎么写世界描述：分层、少堆设定、给可玩钩子。' },
  { k: 'guideCharacter', col: 'writing', title: '角色设定写法', desc: '教 AI 怎么写角色：身份、外貌、性格、欲望、缺陷、关系、说话方式。' },
  { k: 'guideDialogue', col: 'writing', title: '对话示例写法', desc: '教 AI 怎么写 mes_example：轮次、语气展示、不要写死剧情。' },
  { k: 'guideEntry', col: 'writing', title: '世界书条目写法', desc: '世界书结构、字段语义、触发位置、条目 YAML 格式（原有条目规范）。', sections: ['worldinfo'] },
  { k: 'round', col: 'writing', title: '周回与编年史写法', desc: '跨周目记录、剧情编年史的写作规范。' },
  { k: 'worldName', col: 'data', title: '世界名', desc: '当前卡的世界/角色名称。' },
  { k: 'worldDesc', col: 'data', title: '世界描述', desc: '世界观描述正文。' },
  { k: 'personaFields', col: 'data', title: '性格/场景/系统指令', desc: '卡片里的性格总结、场景、系统指令。' },
  { k: 'firstMes', col: 'data', title: '开场白', desc: 'first_mes 正文。' },
  { k: 'altGreetings', col: 'data', title: '备用开场白', desc: 'alternate_greetings 全部内容。' },
  { k: 'mesExample', col: 'data', title: '对话示例', desc: 'mes_example 示例对话。' },
  { k: 'entries', col: 'data', title: '世界书条目数据', desc: '发送全部世界书条目的完整正文；勾选即全文，不再发送摘要或大纲。', sections: ['worldinfo'] },
  { k: 'assets', col: 'data', title: '脚本/正则/变量结构', desc: '发送全部脚本源码、正则 findRegex/replaceString 和变量结构完整正文；勾选即全文。', sections: ['script', 'regex', 'character', 'mvu'] },
  { k: 'history', col: 'data', title: '聊天记录', desc: '历史消息。关掉只发最新一句，省 token 但 AI 会忘上下文。' },
  { k: 'files', col: 'data', title: '文件附件', desc: '上传文件的正文。关掉 AI 读不到文件内容。' },
  { k: 'images', col: 'data', title: '图片', desc: '图片占位/图片信息。关掉连图片标记也不发。' },
  { k: 'progress', col: 'data', title: '创作进度', desc: '已完成/未完成总览 + 当前状态提示。' },
  { k: 'allCard', col: 'data', title: '全卡内容', desc: '一键打开/关闭角色卡自身的全部数据（世界名、描述、开场白、条目、脚本/正则、进度）。' },
  { k: 'mvu', col: 'domain', title: 'MVU 变量系统', desc: '变量、状态栏写法（速览常发；命中变量/状态栏需求时附完整规范）。', sections: ['mvu'] },
  { k: 'frontend', col: 'domain', title: '前端界面', desc: '正文美化、面板模板（速览常发；命中界面需求时附完整规范）。' },
  { k: 'script', col: 'domain', title: '脚本制作', desc: '酒馆脚本接口（速览常发；命中脚本需求时附完整规范）。', sections: ['script'] },
  { k: 'regex', col: 'domain', title: '正则编辑', desc: '改正则的规范与常见坑（命中正则需求时附完整协议）。', sections: ['regex'] },
  { k: 'game', col: 'domain', title: '游戏化', desc: '楼层标签、选项流、编年史架构（速览常发；命中游戏化需求时附完整规范）。' },
  { k: 'ejs', col: 'domain', title: 'EJS', desc: 'EJS 模板与多阶段人设（速览常发；命中 EJS 需求时附完整规范）。' },
  { k: 'maintain', col: 'domain', title: '维护体检', desc: '“看看缺啥/检查”时的体检清单。' },
];
const SEND_CARD_KEYS = ['worldName', 'worldDesc', 'personaFields', 'firstMes', 'altGreetings', 'mesExample', 'entries', 'assets', 'progress'];

function msgAvatar(role) {
  if (role === 'user') return '<div class="avatar avatar-letter">你</div>';
  return '<div class="avatar avatar-letter">写</div>';
}

  function shellHtml(version) {
  const CARDER_VERSION = 'v329.59';
    return (
    '<div class="topbar topbar--main">' +
    '<div class="topbar-left">' +
    '<h1>' + icon('bolt', 18, 'topbar-ic') + ' 我的写卡器<span style="font-weight:700;font-size:.75em;color:var(--accent,#2a6fd1);margin-left:8px">' + CARDER_VERSION + '</span><span style="font-weight:400;font-size:.8em;color:var(--ink-soft)"> · Agent</span></h1>' +
    // ★v318.8 把「已保存」与「上下文占用」挪到顶部闪电标题旁
    '<div class="topbar-status">' +
    '<span class="save-state" id="cw-status" aria-live="polite"></span>' +
    '</div>' +
    '</div>' +
    // ★v226：顶栏只保留「阶段 + 更多 + 关闭」——其余全部收进「更多」浮层
    //   （所有控件保留原 id，bindEvents 的绑定关系与行为完全不变）
    '<div class="topbar-right">' +
    '<span class="phase" id="cw-phase">0%</span>' +
    '<div class="more-wrap" id="cw-more-wrap">' +
    '<button class="icon-btn" id="cw-more-btn" data-act="more" aria-label="更多设置" aria-expanded="false" title="更多：工作区 / 权限 / 风格 / 流式 / 压缩 / 回溯 / 主题">' + icon('menu', 15) + ' 更多</button>' +
    '<div class="more-menu" id="cw-more-menu" role="menu">' +
    // —— 本轮统计（原 statsPills，保留 id）——
    '<div class="mm-label">本轮</div>' +
    '<div class="stats-pills" id="cw-stats" title="本轮统计：token / 耗时 / 操作数">' +
    '<span class="stat-pill" data-kind="tokens" id="cw-stat-tokens">' + icon('chart', 12) + ' <span id="cw-stat-tokens-val">0</span></span>' +
    '<span class="stat-pill" data-kind="time" id="cw-stat-time">' + icon('gauge', 12) + ' <span id="cw-stat-time-val">0s</span></span>' +
    '<span class="stat-pill" data-kind="ops" id="cw-stat-ops">' + icon('layers', 12) + ' <span id="cw-stat-ops-val">0</span></span>' +
    '</div>' +
    '<div class="mm-sep"></div>' +
    // —— 工作区（字体 / 工具 / 导入导出）——
    '<div class="ws-dropdown-wrap" id="cw-ws-wrap">' +
    '<button class="mm-item" id="cw-ws-btn" data-act="workspace" aria-label="工作区" title="工作区：字体大小 / 进度总览 / 导入导出">' + icon('folderOpen', 16) + ' 工作区 <span class="mm-item-hint">字体 · 导入导出</span></button>' +
    '<div class="ws-dropdown" id="cw-ws-dropdown"></div>' +
    '</div>' +
    '<button class="mm-item" id="cw-mm-save" data-act="saveCard" title="把当前卡片装配并写入酒馆角色卡">' + icon('save', 16) + ' 写入酒馆角色卡</button>' +
    '<div class="mm-sep"></div>' +
    // —— 偏好 ——
    '<div class="mm-label">偏好</div>' +
    '<div class="perm-select" id="cw-perm" data-act="perm" data-mode="auto" title="权限模式：自动批准 / 智能询问（仅高风险确认）/ 拒绝">' +
    '<span style="display:inline-flex;align-items:center;gap:8px"><span class="perm-dot"></span>权限模式</span><span id="cw-perm-label">自动</span>' +
    '</div>' +
    '<div class="persona-select" id="cw-persona" data-act="persona" data-persona="default" title="写卡风格：默认 / 严谨 / 创意 / 简洁 / 详尽">' +
    '<span>写卡风格</span><span id="cw-persona-label">默认</span>' +
    '</div>' +
    '<button class="mm-item" id="cw-stream-btn" data-act="stream" aria-label="流式传输" title="流式传输：开=打字机流式输出，关=一次性输出">' + icon('bolt', 16) + ' 流式传输</button>' +
    '<button class="mm-item" id="cw-sendcontents-btn" data-act="tab" data-tab="inspector" aria-label="发送内容设置" title="调整这一轮发送给 AI 的内容（移动端聊天区右滑打开）">' + icon('sliders', 16) + ' 发送内容设置</button>' +
    '<button class="mm-item" id="cw-theme-btn" data-act="theme" aria-label="切换明暗主题" title="切换明暗主题">' + icon('moon', 16) + ' 切换主题</button>' +
    '<div class="mm-sep"></div>' +
    // —— 会话 ——
    '<div class="mm-label">会话</div>' +
    '<button class="mm-item" id="cw-compact-btn" data-act="compact" aria-label="压缩对话" title="压缩对话历史：把较早的轮次折叠成摘要，腾出上下文">' + icon('scroll', 16) + ' 压缩对话历史</button>' +
    '<button class="mm-item" id="cw-restore-compact-btn" data-act="restoreCompact" aria-label="撤销最近压缩" title="恢复最近一次对话压缩前的完整聊天记录">' + icon('undo', 16) + ' 撤销最近压缩</button>' +
    '<button class="mm-item" id="cw-trace-btn" data-act="exportReport" onclick="window.__cwSessionReport()" title="导出本轮复盘报告（逐轮 token / 耗时 / 摩擦明细）">' + icon('scroll', 16) + ' 导出会话复盘</button>' +
    '<button class="mm-item preview-switch-btn" id="cw-preview-switch-btn" data-act="tab" data-tab="preview" aria-label="预览" title="切换预览面板">' + icon('eye', 16) + ' 切换预览</button>' +
    '<div class="mm-sep"></div>' +
    '<button class="mm-item" id="cw-help-btn" data-act="help" title="查看键盘快捷键">' + icon('key', 16) + ' 键盘快捷键 <span class="mm-item-hint">?</span></button>' +
    '<button class="mm-item" id="cw-diag-btn" data-act="diag" title="导出诊断报告（版本 / 环境 / 最近错误），遇到问题发给开发者">' + icon('info', 16) + ' 导出诊断信息</button>' +
    '<button class="mm-item" id="cw-corrupt-btn" data-act="exportCorrupt" title="导出最近一次损坏存档的原始内容（仅用于排查或外部恢复）">' + icon('fileExport', 16) + ' 导出损坏存档</button>' +
    '</div>' +
    '</div>' +
    '</div>' +
    '</div>' +
    '<div class="main cw-main-body">' +
    '<!-- ★优化：左右滑动切换进度指示条（竖屏手势跟手反馈） -->' +
    '<div class="swipe-indicator" id="cw-swipe-indicator"></div>' +
    '<aside class="send-content-panel" id="cw-inspector" aria-label="发送内容">' + '' + '</aside>' +
    '<div class="chat-panel" style="position:relative">' +
    // ========== ★v318.8 快捷指令条（替代原「Agent创作中 · 条目/常驻/触发 · MVU」信息行）==========
    '<div class="ctx-bar" id="cw-ctx-bar">' +
    '<div class="ctx-actions" id="cw-ctx-actions">' +
    '<button class="qa-mini" data-example="检查当前卡，先读取已有字段和资产，列出缺口，然后补到可以直接开聊。">' + icon('checkCircle', 13) + ' 检查成品</button>' +
    '<button class="qa-mini" data-example="补全世界书：先读取已有条目，避免重复，再写入缺口。">' + icon('scroll', 13) + ' 补世界书</button>' +
    '<button class="qa-mini" data-example="补齐 MVU 变量结构、初始变量、更新规则和状态栏。">' + icon('docVar', 13) + ' 补 MVU</button>' +
    '<button class="qa-mini" data-example="检查当前正则和脚本，先读原文，再只修有问题的部分。">' + icon('sliders', 13) + ' 查资产</button>' +
    '</div>' +
    '</div>' +
    '<div class="chat-scroll-wrap">' +
    '<div class="chat-messages" id="cw-log"></div>' +
    '<button class="jump-latest" id="cw-jump" data-act="jumpLatest" type="button">' + icon('arrowDown', 13) + ' 新消息</button>' +
    '<div class="scroll-btns" id="cw-scroll-btns"><button id="cw-scroll-top" title="回顶部" aria-label="回顶部" style="display:none">' + icon('arrowUp', 14) + '</button><button id="cw-scroll-bottom" title="到底部" aria-label="到底部">' + icon('arrowDown', 14) + '</button></div>' +
    '</div>' +
    // ★v203 #4 turn-navigator：轮次导航侧边栏
    '<div class="turn-navigator-wrap" id="cw-turn-nav"></div>' +
    // ★v203 #8 RunningStatus：细粒度运行状态
    '<div id="cw-running-status" class="running-status"></div>' +
    // ★v202 todo 待办进度条（AI 通过 ::: upsert todo: 更新，常驻聊天区顶部）
    '<div class="todo-bar" id="cw-todo-bar" style="display:none" data-open="false">' +
    '<div class="todo-bar-head" id="cw-todo-head">' +
    '<span class="todo-bar-ic">' + icon('checkCircle', 14) + '</span>' +
    '<span class="todo-bar-title">制卡进度</span>' +
    '<span class="todo-bar-progress"><span class="todo-bar-fill" id="cw-todo-fill" style="width:0%"></span></span>' +
    '<span class="todo-bar-count" id="cw-todo-count">0/0</span>' +
    '<span class="todo-bar-chevron">▾</span>' +
    '</div>' +
    '<div class="todo-bar-body" id="cw-todo-body"></div>' +
    '</div>' +
    '<div class="agent-options-bar" id="cw-agent-options" style="display:none"></div>' +
    // ★v318.8 快捷指令已并入顶部 ctx-bar，原隐藏面板移除
    // ★v226：输入区合并为一个 composer 容器（输入 + 底部工具条 + 计数都在同一个圆角框内）
    '<div class="chat-input-area">' +
    '<div class="composer" id="cw-composer">' +
    // ★v318.5 附件预览（图片 + 任意文件）放在输入框上方，芯片式
    '<div class="chat-img-preview" id="cw-img-preview" style="display:none">' +
    '<img id="cw-img-thumb" alt="待发送图片">' +
    '<span class="cip-name" id="cw-img-name"></span>' +
    '<button class="cip-remove" id="cw-img-remove" title="移除图片" aria-label="移除图片">' + icon('close', 13) + '</button>' +
    '</div>' +
    '<div class="chat-files" id="cw-files-preview" style="display:none"></div>' +
    '<textarea class="chat-input" id="cw-input" placeholder="发消息，或拖入文件…" title="Ctrl+Enter 发送 · Enter 换行" rows="1"></textarea>' +
    '<div class="composer-bar">' +
    '<div class="composer-left">' +
    '<button class="pill-btn is-on" id="cw-think" data-act="deepThink" type="button" aria-pressed="true" title="深度思考：思考进行中自动展开实时流；关闭后只保留折叠摘要">' + icon('sparkle', 13) + '深度思考</button>' +
    '<button class="pill-btn" id="cw-ref" data-act="refPriority" type="button" aria-pressed="false" title="资料优先：要求 AI 先引用已上传附件与角色卡世界书条目再回答（酒馆无联网搜索，不会假装联网）">' + icon('globe', 13) + '资料优先</button>' +
    // ★v329.0 上下文圆形仪表：点击展开 token 明细和压缩操作，不使用弹窗
    '<span class="context-meter" id="cw-context-meter" title="上下文 token 使用量">' +
    '<button class="context-meter-trigger" id="cw-context-meter-trigger" type="button" aria-label="查看上下文 token 用量" aria-expanded="false">' +
    '<span class="cm-ring-wrap">' +
    '<svg class="context-meter-ring" id="cw-cm-ring" viewBox="0 0 20 20" aria-hidden="true"><circle class="cm-bg" cx="10" cy="10" r="7"></circle><circle class="cm-fill" id="cw-cm-fill" cx="10" cy="10" r="7" stroke-dasharray="43.98" stroke-dashoffset="43.98" transform="rotate(-90 10 10)"></circle></svg>' +
    '<span class="context-meter-label" id="cw-ctx-chip">0%</span>' +
    '</span>' +
    '</button>' +
    '<span class="context-meter-panel" id="cw-cm-panel" role="dialog" aria-label="上下文 token 与压缩">' +
    '<div class="cmp-head"><span class="cmp-title">上下文用量</span><span class="cmp-live">实时估算</span></div>' +
    '<div class="cmp-token-main"><span id="cw-cm-token-now">0</span><span class="cmp-token-unit"> / <span id="cw-cm-token-max">128K</span> tokens</span></div>' +
    '<div class="cmp-status" id="cw-cm-status">上下文余量充足</div>' +
    '<div class="cmp-row"><span><span class="cmp-swatch" style="background:var(--accent)"></span>系统提示与卡片</span><span class="cmp-val" id="cw-cm-system">0T</span></div>' +
    '<div class="cmp-row"><span><span class="cmp-swatch" style="background:var(--sage-text)"></span>历史消息</span><span class="cmp-val" id="cw-cm-history">0T</span></div>' +
    '<div class="cmp-row"><span><span class="cmp-swatch" style="background:var(--amber)"></span>当前输入</span><span class="cmp-val" id="cw-cm-input">0T</span></div>' +
    '<div class="cmp-row cmp-total"><span>总计 / 上限</span><span class="cmp-val" id="cw-cm-total">0T / 128K</span></div>' +
    '<button class="cmp-compact-btn" id="cw-cm-compact-btn" data-act="cmCompact" type="button">' + icon('scroll', 13) + ' <span>压缩对话</span></button>' +
    '<div class="cmp-compact-hint" id="cw-cm-compact-hint">压缩会保留完整聊天记录，只把较早内容整理成检查点。</div>' +
    '</span>' +
    '</span>' +
    '</div>' +
    '<div class="composer-right">' +
    // 旧的两个入口保留为隐藏按钮（绑定与解析逻辑不变），由 + 菜单代理点击
    '<button class="chat-img-btn" id="cw-img-btn" style="display:none" aria-hidden="true" tabindex="-1">' + icon('image', 16) + '</button>' +
    '<button class="chat-img-btn chat-file-btn" id="cw-file-btn" style="display:none" aria-hidden="true" tabindex="-1">' + icon('paperclip', 16) + '</button>' +
    '<button class="circle-btn" id="cw-attach-btn" data-act="attach" type="button" title="添加附件（任意格式文件 / 图片）" aria-label="添加附件" aria-haspopup="menu" aria-expanded="false">' + icon('plus', 18) + '</button>' +
    '<button class="chat-clear-input" id="cw-clear-input" type="button" title="清空输入" aria-label="清空输入">' + icon('close', 13) + '</button>' +
    '<button class="btn-send" id="cw-send" data-act="send" type="button" title="发送（Ctrl+Enter）" aria-label="发送">' +
    icon('arrowUp', 18, 'send-icon') +
    icon('spinner', 18, 'send-spinner ic-spin') +
    '</button>' +
    '</div>' +
    '<div class="attach-menu" id="cw-attach-menu" role="menu" style="display:none">' +
    '<button class="attach-item" id="cw-attach-file" data-attach="file" type="button" role="menuitem">' + icon('paperclip', 15) + '<span>上传文件</span><span class="ai-hint">任意格式</span></button>' +
    '<button class="attach-item" id="cw-attach-img" data-attach="image" type="button" role="menuitem">' + icon('image', 15) + '<span>上传图片</span><span class="ai-hint">AI 视觉输入</span></button>' +
    '</div>' +
    '</div>' +
    '<div class="composer-drop" aria-hidden="true">' + icon('paperclip', 16) + '<span>松开以添加文件</span></div>' +
    '</div>' +
    '</div>' +
    '</div>' +
    '<div class="preview-panel" id="cw-preview-panel">' +
    '<div class="preview-header">' +
    '<span class="pv-title">' + icon('clipboard', 15) + ' 预览</span>' +
    // ★v230：只留一个主操作（导出），其余收进「⋯」
    '<button class="pv-export" id="cw-export-card" data-act="exportCard" title="导出角色卡 JSON" aria-label="导出角色卡JSON">' + icon('download', 15) + '</button>' +
    '<div class="pv-more-wrap">' +
    '<button class="pv-export" id="cw-pv-more-btn" data-act="pvMore" aria-haspopup="true" aria-expanded="false" title="更多预览操作" aria-label="更多预览操作">' + icon('list', 15) + '</button>' +
    '<div class="pv-more" id="cw-pv-more-menu" role="menu">' +
    '<button class="pv-more-item" id="cw-pv-toggle-all" data-act="pvToggleAll" type="button">' + icon('list', 14) + ' 全部展开 / 收起</button>' +
    '<button class="pv-more-item" id="cw-pv-refresh" data-act="pvRefresh" type="button">' + icon('refresh', 14) + ' 刷新预览</button>' +
    '<button class="pv-more-item" id="cw-export-log" data-act="exportChat" type="button">' + icon('fileExport', 14) + ' 导出聊天记录</button>' +
    '</div>' +
    '</div>' +
    '</div>' +
    '<div class="preview-body" id="cw-preview"></div>' +
    '</div>' +
    '</div>' +
    '<div class="work-toast-layer" id="cw-toast-layer"></div>'
    );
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
  let phasePercent = 0;
  let pendingAttachments = [];
  let inputHistory = [];
  let inputHistoryIndex = -1;
  let inputHistoryDraft = '';
  let menuHideTimer = 0;
  let localSend = Object.assign({}, (settings && settings.sendToggles) || {});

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
    const imgBox = root && $('#cw-img-preview');
    const filesBox = root && $('#cw-files-preview');
    if (!imgBox || !filesBox) return;
    const images = pendingAttachments.filter((a) => a && a.kind === 'image' && a.dataUrl);
    const files = pendingAttachments.filter((a) => !a || a.kind !== 'image');
    imgBox.style.display = images.length ? '' : 'none';
    if (images.length) {
      const thumb = $('#cw-img-thumb'); const name = $('#cw-img-name');
      if (thumb) thumb.src = images[0].dataUrl;
      if (name) name.textContent = images[0].name + (images.length > 1 ? ' 等 ' + images.length + ' 张' : '');
    }
    filesBox.style.display = files.length ? '' : 'none';
    filesBox.innerHTML = files.map((a) => {
      const i = pendingAttachments.indexOf(a);
      return '<span class="caf-chip"><span class="caf-name">' + escapeHtml(a.name) + '</span><span class="caf-meta">' + Math.max(1, Math.round((a.size || 0) / 1024)) + ' KB</span><button class="caf-x" type="button" data-remove-attachment="' + i + '" title="移除">×</button></span>';
    }).join('');
  }


  function hideMoreMenu() {
    const menu = root && $('#cw-more-menu');
    if (menu) menu.classList.remove('show');
    const btn = root && $('[data-act="more"]');
    if (btn) btn.setAttribute('aria-expanded', 'false');
    const dd = root && $('#cw-ws-dropdown');
    if (dd) dd.classList.remove('show');
  }

  function toggleMoreMenu() {
    const menu = root && $('#cw-more-menu');
    if (!menu) return;
    const open = !menu.classList.contains('show');
    menu.classList.toggle('show', open);
    const btn = root && $('[data-act="more"]');
    if (btn) btn.setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  function openContextPanel(open) {
    const panelEl = root && $('#cw-cm-panel');
    const trigger = root && $('#cw-context-meter-trigger');
    if (!panelEl || !trigger) return;
    const on = open == null ? !panelEl.classList.contains('open') : !!open;
    panelEl.classList.toggle('open', on);
    trigger.setAttribute('aria-expanded', on ? 'true' : 'false');
    if (on) {
      const r = trigger.getBoundingClientRect();
      const w = Math.min(296, window.innerWidth - 28);
      panelEl.style.left = Math.max(8, Math.min(r.left, window.innerWidth - w - 8)) + 'px';
      panelEl.style.top = Math.max(8, Math.min(r.bottom + 8, window.innerHeight - 320)) + 'px';
    }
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
      return '<div class="szxq-sl-item" data-enter="' + escapeHtml(s.id) + '">' +
        '<button type="button" class="szxq-sl-delbtn" data-del="' + escapeHtml(s.id) + '">删除</button>' +
        '<div class="szxq-sl-face"><div class="szxq-sl-main">' +
        '<div class="szxq-sl-nm">' + escapeHtml(name) + '</div>' +
        '<div class="szxq-sl-mt">' + (msgs ? msgs + ' 条消息 · ' : '') + escapeHtml(new Date(at).toLocaleString('zh-CN', { hour12: false })) + '</div>' +
        '</div></div><canvas class="szxq-sl-wc"></canvas></div>';
    }).join('');
  }

  async function openSlots() {
    if (!slPage) return;
    // 329.59：存档列表是一级界面，创作页是它下面的二级界面。
    // 先从菜单进列表时也把创作页铺在底层，进入/退出存档都只是切换层级，不会露出空白。
    if (panel && panel.hidden) {
      panel.hidden = false;
      root.classList.add('cw-open');
      applyTheme(settings.theme || 'auto');
    }
    slPage.hidden = false;
    try { document.documentElement.setAttribute('data-szxq-saves', '1'); } catch (_) {}
    try {
      const data = opts.onListSessions ? await opts.onListSessions() : slData;
      if (data) slData = data;
    } catch (_) {}
    renderSlotList();
  }

  function closeSlots() {
    if (!slPage) return;
    slPage.hidden = true;
    try { document.documentElement.removeAttribute('data-szxq-saves'); } catch (_) {}
  }

  function ensureRoot() {
    if (root && document.body.contains(root)) return;
    root = document.createElement('div');
    root.className = 'cw-root';
    root.innerHTML = [
      '<div class="cw-float szxq-fi-anim-on" id="cw-float" title="我的写卡器 · 单击打开/关闭 / 长按快捷菜单 / 拖拽移动 / 拖到屏幕边缘可收起" aria-label="我的写卡器悬浮图标">',
      '  <span class="szxq-fi-ring"></span><div class="szxq-fi-anim"><img alt="我的写卡器" draggable="false" referrerpolicy="no-referrer" src="' + FLOAT_ICON_URL + '"><span class="szxq-fi-face"></span><span class="szxq-fi-chev"></span></div>',
      '</div>',
      '<div class="cw-float-menu" id="cw-float-menu" role="menu" style="display:none">',
      '  <div class="szxq-qm-items">',
      '    <button type="button" class="szxq-qm-item" data-action="list"><span class="szxq-qm-ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6h16M4 12h16M4 18h16"/></svg></span><span class="szxq-qm-txt"><span class="szxq-qm-t">存档列表</span><span class="szxq-qm-d">查看全部存档 / 切换</span></span></button>',
      '    <button type="button" class="szxq-qm-item" data-action="new"><span class="szxq-qm-ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M5 12h14"/></svg></span><span class="szxq-qm-txt"><span class="szxq-qm-t">新卡创作</span><span class="szxq-qm-d">从零开始一张新卡</span></span></button>',
      '    <button type="button" class="szxq-qm-item" data-action="icon"><span class="szxq-qm-ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 16V4"/><path d="M7 9l5-5 5 5"/><path d="M20 16v3a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-3"/></svg></span><span class="szxq-qm-txt"><span class="szxq-qm-t">上传图标</span><span class="szxq-qm-d">换成你自己的图（支持动图）</span></span></button>',
      '    <div class="szxq-qm-divider"></div>',
      '    <button type="button" class="szxq-qm-item szxq-qm-danger" data-action="hide"><span class="szxq-qm-ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.9 17.9A10.6 10.6 0 0 1 12 20c-5 0-9-4-10.5-8a14 14 0 0 1 3-4.6"/><path d="M9.9 4.2A10 10 0 0 1 12 4c5 0 9 4 10.5 8a14 14 0 0 1-2.4 3.9"/><path d="M14.1 14.1a3 3 0 1 1-4.2-4.2"/><path d="M3 3l18 18"/></svg></span><span class="szxq-qm-txt"><span class="szxq-qm-t">隐藏图标</span><span class="szxq-qm-d">刷新页面后恢复</span></span></button>',
      '  </div>',
      '</div>',
      '<input id="cw-float-icon-file" type="file" accept="image/*" hidden>',
      '<input id="cw-files" type="file" multiple hidden>',
      '<div class="cw-panel app" id="cw-panel" hidden aria-label="我的写卡器">' + shellHtml(version) + '</div>',
      '<div class="szxq-sl-page" id="cw-sl-page" hidden>' +
        '<div class="szxq-sl-wrap"><div class="szxq-sl-list" id="cw-sl-list"></div></div>' +
      '</div>',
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

  function toastInfo(msg) {
    if (window.toastr) { try { window.toastr.info(msg, '写卡器'); } catch (_) {} }
  }

  function toggleWorkMenu() {
    const dd = root && $('#cw-ws-dropdown');
    if (!dd) return;
    const open = !dd.classList.contains('show');
    dd.classList.toggle('show', open);
    if (open) renderWorkMenu();
  }

  function renderWorkMenu() {
    const dd = root && $('#cw-ws-dropdown');
    if (!dd) return;
    const pct = Math.round((Number(settings.fontScale) || 1) * 100);
    dd.innerHTML = '<div class="ws-font-expand collapsed" id="cw-ws-font"><div class="ws-font-header" id="cw-ws-font-head">' + icon('eye', 14) + ' 字体大小 <span style="margin-left:auto;display:inline-flex;align-items:center;gap:6px"><span class="ws-font-arrow">▾</span></span></div>' +
      '<div class="ws-font-body"><div class="ws-font-ctrl"><button class="ws-font-btn" data-font="-1" title="缩小字体">A-</button><span class="ws-font-size-label" id="cw-ws-font-label">' + pct + '%</span><button class="ws-font-btn" data-font="1" title="放大字体">A+</button><button class="ws-font-btn" data-font="0" title="恢复默认" style="font-size:.7em">↺</button></div></div></div>' +
      '<div class="ws-dropdown-divider"></div><div class="ws-dropdown-section">工具</div>' +
      '<button type="button" class="ws-dropdown-item" data-ws-act="progress">' + icon('chart', 15) + ' 进度总览</button>' +
      '<button type="button" class="ws-dropdown-item" data-ws-act="opening">' + icon('play', 15) + ' 生成开场白</button>' +
      '<button type="button" class="ws-dropdown-item" data-ws-act="weight">' + icon('gauge', 15) + ' 权重可视化</button>' +
      '<button type="button" class="ws-dropdown-item" data-ws-act="group">' + icon('layers', 15) + ' 分组管理</button>' +
      '<button type="button" class="ws-dropdown-item" data-ws-act="profile">' + icon('chart', 15) + ' 我的习惯</button>' +
      '<div class="ws-dropdown-divider"></div><div class="ws-dropdown-section">导入导出</div>' +
      '<button type="button" class="ws-dropdown-item" data-ws-act="exportCard">' + icon('fileExport', 15) + ' 导出角色卡JSON</button>' +
      '<button type="button" class="ws-dropdown-item" data-ws-act="exportLog">' + icon('fileExport', 15) + ' 导出聊天记录</button>' +
      '<button type="button" class="ws-dropdown-item" data-ws-act="importCard">' + icon('download', 15) + ' 导入角色卡</button>';
    $$(dd, '[data-ws-act]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const a = btn.dataset.wsAct;
        dd.classList.remove('show');
        if (a === 'exportCard' && opts.onExport) opts.onExport();
        else if (a === 'exportLog' && opts.onExportChat) opts.onExportChat();
        else if (a === 'importCard') pickImport();
        else if (a === 'opening' && inputEl) { inputEl.value = '先读当前卡，再生成一段能直接开聊的开场白。'; growInput(); inputEl.focus(); setMainPanel('chat'); }
        else if (a === 'progress') toastInfo('创作进度见右侧预览与顶部阶段');
        else if (a === 'profile') toastInfo('写卡习惯会随对话自动沉淀');
        else toastInfo('当前版本暂未开放该工具');
      });
    });
    const fh = $$(dd, '.ws-font-header')[0];
    if (fh) fh.addEventListener('click', (e) => { e.stopPropagation(); const box = $('#cw-ws-font'); if (box) box.classList.toggle('collapsed'); });
    $$(dd, '[data-font]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const step = Number(btn.dataset.font) || 0;
        const next = step === 0 ? 1 : Math.max(0.85, Math.min(1.35, (Number(settings.fontScale) || 1) + step * 0.05));
        settings.fontScale = next;
        if (panel) panel.style.setProperty('--app-font-scale', String(next));
        const label = $('#cw-ws-font-label'); if (label) label.textContent = Math.round(next * 100) + '%';
        if (opts.onSettingsChange) opts.onSettingsChange({ fontScale: next });
      });
    });
  }

  function cyclePerm() {
    const el = root && $('#cw-perm');
    if (!el) return;
    const cur = el.dataset.mode || 'auto';
    const next = cur === 'auto' ? 'ask' : (cur === 'ask' ? 'deny' : 'auto');
    const label = next === 'auto' ? '自动' : (next === 'ask' ? '询问' : '拒绝');
    el.dataset.mode = next;
    $('#cw-perm-label').textContent = label;
    settings.permission = next;
    if (opts.onSettingsChange) opts.onSettingsChange({ permission: next });
  }

  function cyclePersona() {
    const el = root && $('#cw-persona');
    if (!el) return;
    const modes = [['default', '默认'], ['strict', '严谨'], ['creative', '创意'], ['concise', '简洁'], ['detailed', '详尽']];
    const idx = Math.max(0, modes.findIndex((x) => x[0] === (el.dataset.persona || 'default')));
    const next = modes[(idx + 1) % modes.length];
    el.dataset.persona = next[0];
    $('#cw-persona-label').textContent = next[1];
    settings.persona = next[0];
    if (opts.onSettingsChange) opts.onSettingsChange({ persona: next[0] });
  }

  function toggleStream() {
    const on = settings.stream === false;
    settings.stream = on;
    const btn = root && $('#cw-stream-btn');
    if (btn) btn.classList.toggle('is-on', on);
    if (opts.onSettingsChange) opts.onSettingsChange({ stream: on });
  }

  function togglePvMenu() {
    const menu = root && $('#cw-pv-more-menu');
    if (!menu) return;
    const open = !menu.classList.contains('show');
    menu.classList.toggle('show', open);
    const b = root && $('#cw-pv-more-btn'); if (b) b.setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  function toggleAllPreview() {
    const secs = $$(previewEl, '.pv-section');
    if (!secs.length) return;
    const collapse = secs.some((s) => !s.classList.contains('collapsed'));
    secs.forEach((s) => s.classList.toggle('collapsed', collapse));
  }

  function bindEvents() {
    if (!root) return;
    const cmTrigger = $('#cw-context-meter-trigger');
    if (cmTrigger) {
      cmTrigger.addEventListener('click', (e) => {
        e.stopPropagation();
        openContextPanel();
      });
    }
    document.addEventListener('pointerdown', (e) => {
      const p = $('#cw-cm-panel');
      if (p && p.classList.contains('open') && !p.contains(e.target) && !e.target.closest('#cw-context-meter')) openContextPanel(false);
      const pm = $('#cw-pv-more-menu');
      if (pm && pm.classList.contains('show') && !e.target.closest('.pv-more-wrap')) { pm.classList.remove('show'); const b = $('#cw-pv-more-btn'); if (b) b.setAttribute('aria-expanded', 'false'); }
    }, true);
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
      if (act === 'tab') { const dd = $('#cw-ws-dropdown'); if (dd) dd.classList.remove('show'); hideMoreMenu(); setMainPanel(actEl.dataset.tab); return; }
      if (act === 'inspectorClose') { setMainPanel('chat'); return; }
      if (act === 'workspace') { toggleWorkMenu(); return; }
      if (act === 'perm') { cyclePerm(); return; }
      if (act === 'persona') { cyclePersona(); return; }
      if (act === 'stream') { toggleStream(); return; }
      if (act === 'compact' || act === 'cmCompact') { hideMoreMenu(); if (opts.onCompact) opts.onCompact(); else toastInfo('当前没有可压缩的历史'); return; }
      if (act === 'restoreCompact') { hideMoreMenu(); if (opts.onRestoreCompact) opts.onRestoreCompact(); else toastInfo('没有可恢复的压缩'); return; }
      if (act === 'diag') { hideMoreMenu(); if (opts.onDiagnostics) opts.onDiagnostics(); else toastInfo('诊断信息已记录到控制台'); return; }
      if (act === 'exportCorrupt') { hideMoreMenu(); if (opts.onExportCorrupt) opts.onExportCorrupt(); else toastInfo('没有损坏存档'); return; }
      if (act === 'pvToggleAll') { toggleAllPreview(); return; }
      if (act === 'pvRefresh') { if (opts.onRefresh) opts.onRefresh(); return; }
      if (act === 'pvMore') { togglePvMenu(); return; }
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
      if (e.target.closest('#cw-img-remove')) {
        pendingAttachments = pendingAttachments.filter((a) => !a || a.kind !== 'image');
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
      if (menu && menu.classList.contains('show') && !e.target.closest('#cw-more-wrap')) hideMoreMenu();
      const fm = $('#cw-float-menu');
      if (fm && !fm.hidden && root && !root.contains(e.target)) hideFloatMenu();
      const dd = $('#cw-ws-dropdown');
      if (dd && dd.classList.contains('show') && !e.target.closest('#cw-ws-wrap')) dd.classList.remove('show');
      const am = $('#cw-attach-menu');
      if (am && am.style.display !== 'none' && !e.target.closest('#cw-attach-menu') && !e.target.closest('#cw-attach-btn')) am.style.display = 'none';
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

  // ===== 329.59 存档条目：0.48s 长按「不规则电子脉冲」满格进入，轻点只提示 =====
  const SL_HOLD_MS = 480;
  function slPointAt(arc, W, H, r) {
    const lw = W - 2 * r, lh = H - 2 * r, corner = Math.PI * r / 2;
    const P = 2 * lw + 2 * lh + 4 * corner;
    arc = ((arc % P) + P) % P;
    if (arc < lw) return { x: r + arc, y: 0, nx: 0, ny: -1 };
    arc -= lw;
    if (arc < corner) { const a = -Math.PI / 2 + arc / r; return { x: W - r + r * Math.cos(a), y: r + r * Math.sin(a), nx: Math.cos(a), ny: Math.sin(a) }; }
    arc -= corner;
    if (arc < lh) return { x: W, y: r + arc, nx: 1, ny: 0 };
    arc -= lh;
    if (arc < corner) { const a = arc / r; return { x: W - r + r * Math.cos(a), y: H - r + r * Math.sin(a), nx: Math.cos(a), ny: Math.sin(a) }; }
    arc -= corner;
    if (arc < lw) return { x: W - r - arc, y: H, nx: 0, ny: 1 };
    arc -= lw;
    if (arc < corner) { const a = Math.PI / 2 + arc / r; return { x: r + r * Math.cos(a), y: H - r + r * Math.sin(a), nx: Math.cos(a), ny: Math.sin(a) }; }
    arc -= corner;
    if (arc < lh) return { x: 0, y: H - r - arc, nx: -1, ny: 0 };
    arc -= lh;
    const a = Math.PI + arc / r;
    return { x: r + r * Math.cos(a), y: r + r * Math.sin(a), nx: Math.cos(a), ny: Math.sin(a) };
  }
  function slWaveOff(arc, t) {
    return 3.1 * Math.sin(arc * 0.145 + t * 3.1) + 1.7 * Math.sin(arc * 0.052 - t * 1.9);
  }
  function slStrokeWave(ctx, W, H, progress, t, lit, r) {
    const N = Math.max(200, Math.round((W + H) * 2));
    const P = 2 * (W - 2 * r) + 2 * (H - 2 * r) + 2 * Math.PI * r;
    const count = lit ? Math.max(3, Math.round(N * progress)) : N;
    ctx.beginPath();
    for (let k = 0; k <= count; k++) {
      const arc = k / N * P;
      const pt = slPointAt(arc, W, H, r);
      const off = slWaveOff(arc, t);
      const x = pt.x + pt.nx * off, y = pt.y + pt.ny * off;
      if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    if (!lit) ctx.closePath();
    ctx.stroke();
  }
  function slDrawWave(cv, W, H, progress, t) {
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
    if (progress > 0.001) {
      ctx.lineWidth = 2.2;
      ctx.strokeStyle = 'rgba(140,185,255,.96)';
      ctx.shadowColor = 'rgba(95,155,255,.95)';
      ctx.shadowBlur = 9;
      slStrokeWave(ctx, ww, hh, progress, t, true, r);
    }
    ctx.shadowBlur = 0;
    const P = 2 * (ww - 2 * r) + 2 * (hh - 2 * r) + 2 * Math.PI * r;
    const head = slPointAt(progress * P, ww, hh, r);
    const hoff = slWaveOff(progress * P, t);
    ctx.beginPath();
    ctx.arc(head.x + head.nx * hoff, head.y + head.ny * hoff, 3, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(240,248,255,1)';
    ctx.shadowColor = 'rgba(120,175,255,1)';
    ctx.shadowBlur = 15;
    ctx.fill();
    for (let d = 0; d < 2; d++) {
      const sp = ((progress * P * 0.65 + d * P / 2 + t * 55) % P + P) % P;
      if (progress > 0.02 && sp > progress * P) continue;
      const pt = slPointAt(sp, ww, hh, r);
      const off = slWaveOff(sp, t);
      ctx.beginPath();
      ctx.arc(pt.x + pt.nx * off, pt.y + pt.ny * off, 1.8, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(190,220,255,.95)';
      ctx.shadowColor = 'rgba(120,175,255,.9)';
      ctx.shadowBlur = 8;
      ctx.fill();
    }
    ctx.restore();
  }

  function bindSlots() {
    if (!slPage) return;
    let swipe = null;
    let holdEl = null;
    let holdTimer = 0;
    let holdRaf = 0;
    let waveRaf = 0;
    let lastSwipe = 0;
    let openItem = null;

    function cancelHold() {
      if (holdTimer) { clearTimeout(holdTimer); holdTimer = 0; }
      if (holdRaf) { cancelAnimationFrame(holdRaf); holdRaf = 0; }
      if (waveRaf) { cancelAnimationFrame(waveRaf); waveRaf = 0; }
      if (holdEl) {
        holdEl.classList.remove('szxq-sl-hold');
        const cv = holdEl.querySelector('.szxq-sl-wc');
        if (cv) { try { const c = cv.getContext('2d'); if (c) c.clearRect(0, 0, cv.width, cv.height); } catch (_) {} }
        holdEl = null;
      }
    }
    function startWave(item) {
      const cv = item.querySelector('.szxq-sl-wc');
      if (!cv) return;
      const t0 = Date.now();
      const W = item.clientWidth, H = item.clientHeight;
      const frame = () => {
        if (holdEl !== item) return;
        const pr = Math.min(1, (Date.now() - t0) / SL_HOLD_MS);
        try { slDrawWave(cv, W, H, pr, (Date.now() - t0) / 1000); } catch (_) {}
        waveRaf = requestAnimationFrame(frame);
      };
      frame();
    }
    function snap(item, open) {
      if (!item) return;
      const face = item.querySelector('.szxq-sl-face');
      if (face) face.style.transform = open ? 'translateX(-88px)' : 'translateX(0)';
      item.setAttribute('data-open', open ? '1' : '0');
    }
    function closeOpen(except) {
      if (openItem && openItem !== except) snap(openItem, false);
      if (!except) openItem = null;
    }
    function enterSlot(key) {
      if (!key) return;
      if (key === (slData && slData.currentId)) { closeSlots(); return; }
      closeSlots();
      if (opts.onLoadSession) opts.onLoadSession(key);
    }

    slPage.addEventListener('contextmenu', (e) => e.preventDefault());
    slPage.addEventListener('selectstart', (e) => e.preventDefault());
    slPage.addEventListener('pointerdown', (e) => {
      const del = e.target.closest && e.target.closest('.szxq-sl-delbtn');
      if (del) return;
      const item = e.target.closest && e.target.closest('.szxq-sl-item');
      if (!item) return;
      if (e.button != null && e.button !== 0) return;
      if (swipe) return;
      cancelHold();
      swipe = {
        pid: typeof e.pointerId === 'number' ? e.pointerId : null,
        item,
        x0: e.clientX,
        y0: e.clientY,
        off: item.getAttribute('data-open') === '1' ? -88 : 0,
        horiz: false,
        moved: false,
        holdFired: false,
        holdReady: false,
        holdCleared: false,
      };
      try { item.setPointerCapture && item.setPointerCapture(e.pointerId); } catch (_) {}
      holdEl = item;
      item.classList.add('szxq-sl-hold');
      startWave(item);
      holdTimer = window.setTimeout(() => {
        holdTimer = 0;
        if (!swipe || swipe.horiz || swipe.moved || swipe.holdCleared) return;
        if (!slPage || slPage.hidden) { cancelHold(); return; }
        const key = item.getAttribute('data-enter');
        swipe.holdReady = true;
        swipe.holdFired = true;
        swipe.entered = true;
        lastSwipe = Date.now();
        try { if (navigator.vibrate) navigator.vibrate(14); } catch (_) {}
        cancelHold();
        closeOpen(null);
        enterSlot(key); // 329.59：满格立刻进入，不等松手
      }, SL_HOLD_MS);
    }, true);

    slPage.addEventListener('pointermove', (e) => {
      const sw = swipe;
      if (!sw || sw.entered) return;
      if (sw.pid != null && typeof e.pointerId === 'number' && e.pointerId !== sw.pid) return;
      const dx = e.clientX - sw.x0, dy = e.clientY - sw.y0;
      if (!sw.horiz && Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) + 4) {
        sw.horiz = true;
        cancelHold();
        sw.holdCleared = true;
        sw.holdReady = false;
        sw.holdFired = false;
        if (sw.item !== openItem) closeOpen(sw.item);
        sw.item.setAttribute('data-swiping', '1');
      } else if (!sw.horiz && !sw.holdCleared && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) {
        sw.moved = true;
        sw.holdCleared = true;
        cancelHold();
      }
      if (!sw.horiz) return;
      sw.moved = true;
      const off = Math.min(0, Math.max(-88, sw.off + dx));
      const face = sw.item.querySelector('.szxq-sl-face');
      if (face) { face.style.transition = 'none'; face.style.transform = 'translateX(' + off + 'px)'; }
      if (e.cancelable) e.preventDefault();
    }, true);

    slPage.addEventListener('pointerup', (e) => {
      const sw = swipe;
      if (!sw) return;
      if (sw.pid != null && typeof e.pointerId === 'number' && e.pointerId !== sw.pid) return;
      if (sw.entered) { swipe = null; return; }
      swipe = null;
      try { sw.item.releasePointerCapture && sw.item.releasePointerCapture(e.pointerId); } catch (_) {}
      if (sw.horiz) {
        sw.item.removeAttribute('data-swiping');
        lastSwipe = Date.now();
        const face = sw.item.querySelector('.szxq-sl-face');
        if (face) face.style.transition = '';
        const dx = e.clientX - sw.x0;
        const off = Math.min(0, Math.max(-88, sw.off + dx));
        snap(sw.item, off <= -44);
        openItem = off <= -44 ? sw.item : null;
        return;
      }
      if (!sw.holdFired && !sw.moved && !sw.holdReady) {
        if (openItem) { snap(openItem, false); openItem = null; }
        else toastInfo('长按约 0.5 秒进入这份存档');
      }
      cancelHold();
    }, true);

    slPage.addEventListener('pointercancel', (e) => {
      const sw = swipe;
      if (!sw) return;
      swipe = null;
      if (sw.item) {
        sw.item.removeAttribute('data-swiping');
        if (sw.off <= -44) snap(sw.item, true); else snap(sw.item, false);
      }
      cancelHold();
    }, true);

    slPage.addEventListener('click', (e) => {
      const del = e.target.closest && e.target.closest('.szxq-sl-delbtn');
      if (Date.now() - lastSwipe < 350) return;
      if (del) {
        e.preventDefault();
        e.stopPropagation();
        const id = del.dataset.del;
        if (!id) return;
        if (opts.onDeleteSession) {
          opts.onDeleteSession(id).then(() => { openItem = null; renderSlotList(); }).catch(() => {});
        }
        return;
      }
      if (openItem) { snap(openItem, false); openItem = null; }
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

  function loadFloatPos() {
    try {
      const v = JSON.parse(localStorage.getItem('cw_float_pos_v329') || 'null');
      return v && typeof v === 'object' ? v : null;
    } catch (_) { return null; }
  }

  function bindFloat(float) {
    if (!float) return;
    const img = float.querySelector('img');
    const ring = float.querySelector('.szxq-fi-ring');
    const menu = $('#cw-float-menu');
    const iconInput = $('#cw-float-icon-file');
    const FLOAT_BASE = 64;
    const HOLD_MS = 520;
    let drag = null;
    let holdTimer = 0;
    let holdRaf = 0;
    let holdFired = false;
    const saved = loadFloatPos();
    let scale = Math.max(40, Math.min(160, Number(saved && saved.scale) || 100));
    let animOn = !saved || saved.anim !== false;
    let dock = (saved && saved.dock) || null;
    let posLeft = saved && Number.isFinite(saved.left) ? saved.left : null;
    let posTop = saved && Number.isFinite(saved.top) ? saved.top : null;

    function iconSize() {
      return Math.round(FLOAT_BASE * scale / 100);
    }
    function clampPos(left, top, edge) {
      const w = window.innerWidth || document.documentElement.clientWidth || 0;
      const h = window.innerHeight || document.documentElement.clientHeight || 0;
      const bw = iconSize();
      const bh = iconSize();
      const e = edge == null ? 4 : edge;
      return {
        left: Math.max(e, Math.min(Math.max(e, w - bw - e), left)),
        top: Math.max(4, Math.min(Math.max(4, h - bh - 4), top)),
      };
    }
    function applyScale() {
      const n = iconSize() + 'px';
      float.style.width = n;
      float.style.height = n;
    }
    function applyPosition() {
      applyScale();
      const w = window.innerWidth || document.documentElement.clientWidth || 0;
      const h = window.innerHeight || document.documentElement.clientHeight || 0;
      const bw = iconSize();
      let left = posLeft == null ? w - bw - 24 : posLeft;
      let top = posTop == null ? h - bw - 96 : posTop;
      if (dock === 'left') left = 0;
      else if (dock === 'right') left = w - bw;
      const p = clampPos(left, top, dock ? 0 : 4);
      posLeft = p.left;
      posTop = p.top;
      float.style.left = p.left + 'px';
      float.style.top = p.top + 'px';
      float.classList.toggle('szxq-fi-dock-left', dock === 'left');
      float.classList.toggle('szxq-fi-dock-right', dock === 'right');
    }
    function applyAnim() {
      float.classList.toggle('szxq-fi-anim-on', animOn);
    }
    function saveState() {
      try {
        localStorage.setItem('cw_float_pos_v329', JSON.stringify({
          left: Math.round(posLeft || 0),
          top: Math.round(posTop || 0),
          scale,
          anim: animOn,
          dock,
        }));
      } catch (_) {}
    }
    function stopHold() {
      if (holdTimer) { clearTimeout(holdTimer); holdTimer = 0; }
      if (holdRaf) { cancelAnimationFrame(holdRaf); holdRaf = 0; }
      if (ring) ring.style.setProperty('--p', '0');
      float.classList.remove('szxq-fi-holding');
    }
    function startHold() {
      stopHold();
      float.classList.add('szxq-fi-holding');
      const at = Date.now();
      const tick = () => {
        if (!float.classList.contains('szxq-fi-holding')) return;
        const p = Math.min(1, (Date.now() - at) / HOLD_MS);
        if (ring) ring.style.setProperty('--p', String(p));
        if (p < 1) holdRaf = requestAnimationFrame(tick);
      };
      tick();
      holdTimer = window.setTimeout(() => {
        holdTimer = 0;
        holdFired = true;
        try { if (navigator.vibrate) navigator.vibrate(12); } catch (_) {}
        stopHold();
        if (dock) { dock = null; applyPosition(); saveState(); }
        showFloatMenu();
      }, HOLD_MS);
    }
    function pulseIcon() {
      if (dock) return;
      float.classList.remove('szxq-fi-tap');
      void float.offsetWidth;
      float.classList.add('szxq-fi-tap');
      window.setTimeout(() => float.classList.remove('szxq-fi-tap'), 640);
    }
    function finishDrag() {
      drag = null;
      stopHold();
      holdFired = false;
      float.classList.remove('szxq-fi-dragging');
      applyAnim();
    }

    function dockIcon(side) {
      if (!side) return;
      dock = side;
      const w = window.innerWidth || document.documentElement.clientWidth || 0;
      posLeft = side === 'left' ? 0 : w - iconSize();
      applyPosition();
      saveState();
    }
    function undockIcon(instant) {
      if (!dock) return;
      const side = dock;
      const w = window.innerWidth || document.documentElement.clientWidth || 0;
      dock = null;
      posLeft = side === 'left' ? 4 : Math.max(4, w - iconSize() - 4);
      if (instant) {
        const old = float.style.transition;
        float.style.transition = 'none';
        applyPosition();
        void float.offsetWidth;
        float.style.transition = old;
      } else {
        applyPosition();
      }
      saveState();
    }

    function onFloatDown(e) {
      if (drag) return; // 只跟第一根手指，避免多指抢占
      if (e.button === 2) return; // 右键留给快捷菜单
      e.preventDefault();
      const r = float.getBoundingClientRect();
      drag = {
        id: typeof e.pointerId === 'number' ? e.pointerId : null,
        type: e.pointerType || 'mouse',
        ox: e.clientX - r.left,
        oy: e.clientY - r.top,
        sx: e.clientX,
        sy: e.clientY,
        moved: false,
        holdCleared: false,
        wasDocked: dock || null,
        side: dock || null,
        summed: false,
        menuWasOpen: floatMenuOpen,
      };
      holdFired = false;
      try { float.setPointerCapture(e.pointerId); } catch (_) {}
      float.classList.add('szxq-fi-dragging');
      float.classList.remove('szxq-fi-anim-on');
      hideFloatMenu(true);
      startHold();
    }
    function onFloatMove(e) {
      if (!drag) return;
      if (drag.id != null && typeof e.pointerId === 'number' && e.pointerId !== drag.id) return;
      if (holdFired) return; // 长按已弹出菜单：锁定拖拽
      // 贴边停靠时，向屏幕内侧横滑先呼出图标，再继续跟手
      if (drag.wasDocked) {
        const inward = drag.wasDocked === 'left' ? (e.clientX - drag.sx) : (drag.sx - e.clientX);
        if (inward <= 8) return;
        drag.wasDocked = null;
        drag.summed = true;
        drag.moved = true;
        dock = null;
        const w = window.innerWidth || document.documentElement.clientWidth || 0;
        posLeft = drag.side === 'left' ? 4 : Math.max(4, w - iconSize() - 4);
        float.classList.add('szxq-fi-summoning');
        applyPosition();
        saveState();
        drag.sx = e.clientX;
        drag.sy = e.clientY;
        drag.ox = e.clientX - posLeft;
        drag.oy = e.clientY - posTop;
        if (!drag.holdCleared) { stopHold(); drag.holdCleared = true; }
      }
      const dx = e.clientX - drag.sx;
      const dy = e.clientY - drag.sy;
      if (Math.abs(dx) > 6 || Math.abs(dy) > 6) {
        drag.moved = true;
        if (!drag.holdCleared) { stopHold(); drag.holdCleared = true; }
      }
      if (!drag.moved) return;
      const p = clampPos(e.clientX - drag.ox, e.clientY - drag.oy);
      posLeft = p.left;
      posTop = p.top;
      float.style.left = p.left + 'px';
      float.style.top = p.top + 'px';
    }
    function onFloatUp(e) {
      if (!drag) return;
      if (drag.id != null && typeof e.pointerId === 'number' && e.pointerId !== drag.id) return;
      const d = drag;
      const wasHold = holdFired;
      drag = null;
      stopHold();
      holdFired = false;
      float.classList.remove('szxq-fi-dragging');
      float.classList.remove('szxq-fi-summoning');
      applyAnim();
      // 长按已经弹出菜单：松手后不再触发单击开合
      if (wasHold) return;
      // 贴边：轻点=滑出呼出，不打开界面；没滑够=继续停靠
      if (d.wasDocked) {
        if (!d.moved) undockIcon(false);
        return;
      }
      const wasClick = !d.moved && !d.menuWasOpen;
      if (wasClick) {
        pulseIcon();
        toggle();
        return;
      }
      saveState();
      if (d.moved && !d.summed && d.type !== 'touch') {
        const w = window.innerWidth || 0;
        if (posLeft <= 18) dockIcon('left');
        else if (posLeft + iconSize() >= w - 18) dockIcon('right');
      }
    }
    function onFloatCancel(e) {
      if (!drag) return;
      if (drag.id != null && typeof e.pointerId === 'number' && e.pointerId !== drag.id) return;
      drag = null;
      holdFired = false;
      stopHold();
      float.classList.remove('szxq-fi-dragging');
      float.classList.remove('szxq-fi-summoning');
      applyAnim();
    }

    float.addEventListener('pointerdown', onFloatDown);
    document.addEventListener('pointermove', onFloatMove, true);
    document.addEventListener('pointerup', onFloatUp, true);
    document.addEventListener('pointercancel', onFloatCancel, true);
    float.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      stopHold();
      if (dock) undockIcon(true);
      showFloatMenu();
    });

    if (menu) {
      menu.addEventListener('pointerdown', (e) => e.stopPropagation());
      menu.addEventListener('click', (e) => {
        e.stopPropagation();
        const item = e.target && e.target.closest ? e.target.closest('[data-action]') : null;
        if (!item) return;
        const act = item.getAttribute('data-action');
        if (act === 'list') { hideFloatMenu(true); openSlots(); return; }
        if (act === 'new') { hideFloatMenu(true); open(true); if (opts.onReset) opts.onReset(); else toastInfo('已开新草稿'); return; }
        if (act === 'icon') {
          hideFloatMenu(true);
          if (localStorage.getItem('cw_float_icon_v329')) resetFloatIcon();
          else if (iconInput) iconInput.click();
          return;
        }
        if (act === 'hide') {
          hideFloatMenu(true);
          float.style.display = 'none';
          toastInfo('图标已隐藏，刷新页面后恢复');
        }
      });
    }
    function refreshIconMenuItem(custom) {
      const btn = menu && menu.querySelector('[data-action="icon"]');
      if (!btn) return;
      const t = btn.querySelector('.szxq-qm-t');
      const d = btn.querySelector('.szxq-qm-d');
      if (t) t.textContent = custom ? '默认图标' : '上传图标';
      if (d) d.textContent = custom ? '恢复原来的动图图标' : '换成你自己的图（支持动图）';
    }
    function setFloatIcon(dataUrl) {
      if (!img) return;
      img.src = dataUrl || FLOAT_ICON_URL;
      try {
        if (dataUrl) localStorage.setItem('cw_float_icon_v329', dataUrl);
        else localStorage.removeItem('cw_float_icon_v329');
      } catch (_) {}
      refreshIconMenuItem(!!dataUrl);
    }
    function resetFloatIcon() { setFloatIcon(null); toastInfo('已恢复默认图标'); }
    document.addEventListener('click', (e) => {
      if (!floatMenuOpen) return;
      if (Date.now() - floatMenuOpenedAt < 450) return;
      if (menu && (menu.contains(e.target) || float.contains(e.target))) return;
      hideFloatMenu();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && floatMenuOpen) hideFloatMenu(true);
    });
    if (iconInput) {
      iconInput.addEventListener('change', () => {
        const f = iconInput.files && iconInput.files[0];
        iconInput.value = '';
        if (!f) return;
        if (!/^image\//.test(f.type || '')) { toastInfo('请选择图片文件'); return; }
        if (f.size > 6 * 1024 * 1024) { toastInfo('图片太大了，请压到 6MB 以内'); return; }
        const fr = new FileReader();
        fr.onload = () => setFloatIcon(String(fr.result || ''));
        fr.onerror = () => toastInfo('读取图片失败');
        fr.readAsDataURL(f);
      });
    }
    try {
      const savedIcon = localStorage.getItem('cw_float_icon_v329');
      if (savedIcon && savedIcon.indexOf('data:image/') === 0 && img) img.src = savedIcon;
      refreshIconMenuItem(!!savedIcon);
    } catch (_) {}

    window.addEventListener('resize', () => {
      if (floatMenuOpen) hideFloatMenu(true);
      applyPosition();
    });

    applyPosition();
    applyAnim();
  }

  let floatMenuOpen = false;
  let floatMenuCloseTimer = 0;
  let floatMenuOpenedAt = 0;

  function showFloatMenu() {
    const menu = $('#cw-float-menu');
    const f = $('#cw-float');
    if (!menu || !f) return;
    if (floatMenuCloseTimer) { clearTimeout(floatMenuCloseTimer); floatMenuCloseTimer = 0; }
    menu.style.display = 'block';
    menu.classList.remove('szxq-qm-open');
    menu.style.visibility = 'hidden';
    const mw = menu.offsetWidth || 232;
    const mh = menu.offsetHeight || 186;
    const vw = window.innerWidth || document.documentElement.clientWidth || 0;
    const vh = window.innerHeight || document.documentElement.clientHeight || 0;
    const r = f.getBoundingClientRect();
    const cy = r.top + r.height / 2;
    const gap = 12;
    let left = r.right + gap;
    let sideRight = true;
    if (left + mw > vw - 8) { left = r.left - mw - gap; sideRight = false; }
    if (left < 8) { left = Math.max(8, Math.min(vw - mw - 8, r.right + gap)); sideRight = left >= r.right; }
    if (left + mw > vw - 8) left = Math.max(8, vw - mw - 8);
    let top = cy - mh / 2;
    top = Math.max(8, Math.min(vh - mh - 8, top));
    menu.style.left = Math.round(left) + 'px';
    menu.style.top = Math.round(top) + 'px';
    menu.classList.toggle('szxq-qm-caret-right', !sideRight);
    menu.classList.toggle('szxq-qm-caret-left', sideRight);
    const caretY = Math.max(20, Math.min(mh - 20, cy - top));
    menu.style.setProperty('--szxq-qm-caret', Math.round(caretY) + 'px');
    menu.style.setProperty('--szxq-qm-origin', (sideRight ? '0%' : '100%') + ' ' + Math.round((caretY / mh) * 100) + '%');
    menu.style.setProperty('--szxq-qm-tx', sideRight ? '-10px' : '10px');
    menu.style.visibility = '';
    void menu.offsetWidth;
    menu.classList.add('szxq-qm-open');
    floatMenuOpen = true;
    floatMenuOpenedAt = Date.now();
  }

  function hideFloatMenu(immediate) {
    const menu = $('#cw-float-menu');
    if (!menu) return;
    floatMenuOpen = false;
    menu.classList.remove('szxq-qm-open');
    if (floatMenuCloseTimer) { clearTimeout(floatMenuCloseTimer); floatMenuCloseTimer = 0; }
    if (immediate) { menu.style.display = 'none'; return; }
    floatMenuCloseTimer = setTimeout(() => {
      floatMenuCloseTimer = 0;
      if (!floatMenuOpen) menu.style.display = 'none';
    }, 260);
  }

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

  function paintTokens(v, budget) {
    v = Number(v) || 0;
    const cap = Number(budget) || 6000;
    const pct = Math.max(0, Math.min(100, Math.round(v / Math.max(1, cap) * 100)));
    const label = $('#cw-ctx-chip');
    const fill = $('#cw-cm-fill');
    if (label) label.textContent = pct + '%';
    if (fill) fill.setAttribute('stroke-dashoffset', String(43.98 * (1 - pct / 100)));
    const now = $('#cw-cm-token-now'); if (now) now.textContent = v.toLocaleString();
    const max = $('#cw-cm-token-max'); if (max) max.textContent = cap >= 1000 ? Math.round(cap / 1000) + 'K' : String(cap);
    const total = $('#cw-cm-total'); if (total) total.textContent = v.toLocaleString() + 'T / ' + (cap >= 1000 ? Math.round(cap / 1000) + 'K' : cap);
    const sys = $('#cw-cm-system'); if (sys) sys.textContent = v.toLocaleString() + 'T';
    const hist = $('#cw-cm-history'); if (hist) hist.textContent = '0T';
    const inp = $('#cw-cm-input'); if (inp) inp.textContent = String((inputEl && inputEl.value || '').length) + ' 字';
    const st = $('#cw-cm-status'); if (st) st.textContent = pct >= 90 ? '上下文接近上限，建议压缩' : (pct >= 60 ? '上下文使用较多' : '上下文余量充足');
    const meter = $('#cw-context-meter');
    if (meter) meter.title = '本轮提示词约 ' + v + ' token，预算 ' + cap;
  }

  function parseMessageSections(rawText) {
    const text = String(rawText == null ? '' : rawText).replace(/\r\n?/g, '\n');
    const out = [];
    let prose = [];
    const flushProse = () => {
      const v = prose.join('\n').trim();
      if (v) out.push({ type: 'content', content: v });
      prose = [];
    };
    const lines = text.split('\n');
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      if (/^\s*```/.test(line)) {
        flushProse();
        const m = line.match(/^\s*```\s*([\w-]*)/);
        const lang = m ? (m[1] || '') : '';
        const buf = [];
        i += 1;
        while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) { buf.push(lines[i]); i += 1; }
        out.push({ type: 'code', lang, content: buf.join('\n') });
        continue;
      }
      if (/^:::/.test(line.trim())) {
        flushProse();
        const buf = [line];
        const head = line.trim();
        i += 1;
        while (i < lines.length && !/^:::\s*$/.test(lines[i].trim())) { buf.push(lines[i]); i += 1; }
        if (i < lines.length) buf.push(lines[i]);
        out.push({ type: 'opblock', content: buf.join('\n'), head });
        continue;
      }
      prose.push(line);
    }
    flushProse();
    if (!out.length) out.push({ type: 'content', content: text.trim() });
    return out;
  }

  function sectionsHtml(parts, raw, msgIdx, reasoning) {
    const think = String(reasoning || '').trim();
    let html = '';
    if (think) {
      const preview = escapeHtml(think.replace(/\s+/g, ' ').slice(0, 80));
      html += '<div class="dsh-think" data-variant="think" data-state="ok" data-preview="true">' +
        '<div class="dsh-think-open"><div class="dsh-think-header"><div class="dsh-think-row" data-disclosure-row data-expandable role="button" tabindex="0" aria-expanded="false">' +
        '<span class="dsh-think-leading"><span class="dsh-think-icon-idle">' + icon('sparkle', 14) + '</span><span class="dsh-think-chevron">' + icon('arrowDown', 13) + '</span></span>' +
        '<span class="dsh-think-shimmer"><span class="dsh-think-shimmer-content"><span class="dsh-think-shimmer dsh-think-title"><span class="dsh-think-shimmer-content"><span class="dsh-think-shimmer-text">已深度思考</span></span></span></span></span>' +
        '<span class="dsh-think-summary"><span class="dsh-think-summary-text"><span class="dsh-think-shimmer"><span class="dsh-think-shimmer-content"><span class="dsh-think-shimmer-text">' + preview + '</span></span></span></span></span>' +
        '</div></div><div class="dsh-think-body" hidden>' + escapeHtml(think) + '</div></div></div>';
    }
    const onlyShort = parts.length === 1 && parts[0].type === 'content' && String(parts[0].content || '').length <= 200;
    parts.forEach((sec, idx) => {
      if (onlyShort) {
        html += '<div class="cp-inline-text">' + md(sec.content) + '</div>';
        return;
      }
      const stateKey = 'm' + (msgIdx == null ? 'x' : msgIdx) + '-' + idx;
      let ico = '答', label = '正文', cls = 'cp-section-content';
      if (sec.type === 'code') { ico = '{}'; label = sec.lang || '代码'; cls = 'cp-section-code'; }
      else if (sec.type === 'opblock') {
        ico = '📝'; cls = 'cp-section-opblock';
        const om = sec.head.match(/^:::\s*(upsert|update|delete|set|rename|read|search)\s+([^\n\r]*)/i);
        if (om) {
          let nm = String(om[2] || '').trim();
          if (/^script:/i.test(nm)) nm = '脚本:' + nm.replace(/^script:\s*/i, '');
          else if (/^regex:/i.test(nm)) nm = '正则:' + nm.replace(/^regex:\s*/i, '');
          label = escapeHtml(om[1] + ' ' + nm);
        } else label = '操作块';
      }
      const body = sec.type === 'opblock' || sec.type === 'code'
        ? '<pre class="cp-opblock-pre">' + md(sec.content) + '</pre>'
        : md(sec.content);
      const previewText = String(sec.content || '').replace(/\s+/g, ' ').slice(0, 80);
      html += '<div class="cp-section ' + cls + '">' +
        '<div class="cp-section-header" data-section-key="' + escapeHtml(stateKey) + '" data-collapsed="true">' +
        '<span class="cp-section-icon">' + ico + '</span><span class="cp-section-label">' + label + '</span>' +
        (previewText ? '<span class="cp-section-preview">' + escapeHtml(previewText) + '...</span>' : '') +
        '<span class="cp-section-toggle">展开</span></div>' +
        '<div class="cp-section-body collapsed">' + body + '</div></div>';
    });
    return html;
  }


  function actionBar(index, role, disabled) {
    const items = [
      { k: 'edit', label: '修改', ico: 'edit' },
      { k: 'copy', label: '复制', ico: 'clipboard' },
      { k: 'revoke', label: '撤回', ico: 'undo', danger: true },
      { k: 'regen', label: '重试', ico: 'refresh' },
    ];
    return '<div class="msg-actions">' + items.map((it, i) =>
      (i ? '<span class="msg-act-sep"></span>' : '') +
      '<button type="button" class="msg-act' + (it.danger ? ' is-danger' : '') + '" data-msg-act="' + it.k + '" data-index="' + index + '"' + (disabled ? ' disabled' : '') + ' title="' + it.label + '">' + icon(it.ico, 12) + '<span class="msg-act-label">' + it.label + '</span></button>'
    ).join('') + '</div>';
  }

  function renderChat(messages, trace) {
    if (!logEl) return;
    const list = Array.isArray(messages) ? messages : [];
    // 329.59：没有记录时点图标直接开新卡，不再插一层「开始一张新的角色卡」欢迎界面。
    const items = list.map((m, index) => ({ role: m && m.role === 'user' ? 'user' : (m && m.role === 'system' ? 'system' : 'assistant'), content: (m && m.content) || '', reasoning: m && m.reasoning, streaming: m && m.streaming, time: m && (m.time || m.at), index, raw: m })).filter((m) => m.role !== 'system');
    let html = '';
    items.forEach((m) => {
      const raw = String(m.content || '');
      const parts = m.role === 'assistant' ? parseMessageSections(raw) : [{ type: 'content', content: raw }];
      const bubble = m.role === 'assistant' ? sectionsHtml(parts, raw, m.index, m.reasoning) : md(raw);
      html += '<div class="chat-msg ' + m.role + '" data-msg-index="' + m.index + '" data-msg-role="' + m.role + '"' + (m.welcome ? ' data-welcome="1"' : '') + '>' +
        '<div class="msg-body"><div class="bubble" data-raw-text="' + escapeHtml(raw) + '">' + bubble + '</div>' +
        (m.time ? '<span class="msg-time">' + fmtTime(m.time) + '</span>' : '') +
        actionBar(m.index, m.role, m.index < 0) +
        '</div></div>';
    });
    const traceList = Array.isArray(trace) ? trace : [];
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

    $$(logEl, '.cp-section-header').forEach((h) => {
      h.addEventListener('click', (e) => {
        e.stopPropagation();
        const sec = h.closest('.cp-section');
        if (!sec) return;
        const body = sec.querySelector('.cp-section-body');
        const collapsed = h.dataset.collapsed !== 'false';
        h.dataset.collapsed = collapsed ? 'false' : 'true';
        const tg = h.querySelector('.cp-section-toggle');
        if (tg) tg.textContent = collapsed ? '收起' : '展开';
        if (body) body.classList.toggle('collapsed', !collapsed);
      });
    });
    $$(logEl, '.dsh-think-row').forEach((row) => {
      row.addEventListener('click', (e) => {
        e.stopPropagation();
        const root = row.closest('.dsh-think');
        const body = root && root.querySelector('.dsh-think-body');
        const open = root && root.dataset.expanded !== 'true';
        if (root) { if (open) root.dataset.expanded = 'true'; else delete root.dataset.expanded; }
        if (body) body.hidden = !open;
        row.setAttribute('aria-expanded', open ? 'true' : 'false');
      });
    });
    $$(logEl, '.bubble').forEach((bubble) => {
      bubble.addEventListener('click', (e) => {
        if (e.target.closest('button,a,input,textarea,select,pre,.cp-section-header,.dsh-think-row')) return;
        const msg = bubble.closest('.chat-msg');
        if (!msg) return;
        const was = msg.dataset.actions === '1';
        $$(logEl, '.chat-msg[data-actions="1"]').forEach((m) => { if (m !== msg) delete m.dataset.actions; });
        if (was) delete msg.dataset.actions;
        else msg.dataset.actions = '1';
        const rect = bubble.getBoundingClientRect();
        const sp = document.createElement('span');
        sp.className = 'cw-tap-ripple';
        sp.style.width = sp.style.height = Math.max(56, Math.max(rect.width, rect.height) * 1.15) + 'px';
        sp.style.left = (e.clientX - rect.left) + 'px';
        sp.style.top = (e.clientY - rect.top) + 'px';
        bubble.appendChild(sp);
        setTimeout(() => sp.remove(), 640);
      });
    });
    $$(logEl, '[data-msg-act]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const act = btn.dataset.msgAct;
        const idx = Number(btn.dataset.index);
        if (idx < 0) return;
        const msg = list[idx] || {};
        if (act === 'copy') {
          navigator.clipboard && navigator.clipboard.writeText(String(msg.content || '')).then(() => {
            if (window.toastr) window.toastr.success('已复制消息内容', '写卡器');
          }).catch(() => {});
          return;
        }
        if (act === 'edit') {
          openEditorDialog({ title: '修改这条消息', value: String(msg.content || ''), onSave: (v) => {
            if (opts.onMessageAction) opts.onMessageAction(idx, msg.role || 'assistant', 'edit', v);
          } });
          return;
        }
        if (opts.onMessageAction) opts.onMessageAction(idx, msg.role || 'assistant', act);
      });
    });
  }

  function sectionById(data, id) {
    const list = (data && data.sections) || [];
    return list.find((x) => x && x.id === id) || null;
  }

  function defOn(data, def) {
    if (def.k === 'allCard') return SEND_CARD_KEYS.every((k) => defOn(data, SEND_DEFS.find((d) => d.k === k) || { k }));
    if (def.k === 'refPriority') return settings.refPriority !== false;
    if (def.sections && def.sections.length) {
      return def.sections.every((id) => { const sec = sectionById(data, id); return !sec || sec.enabled; });
    }
    return localSend[def.k] !== false;
  }

  function defTokens(data, def) {
    if (!def.sections || !def.sections.length) return 0;
    return def.sections.reduce((n, id) => {
      const sec = sectionById(data, id);
      return n + (sec ? (Number(sec.tokens) || 0) : 0);
    }, 0);
  }

  function applyDefs(data, keys, on) {
    if (settings.sendToggles == null) settings.sendToggles = {};
    const sectionWanted = new Map();
    keys.forEach((key) => {
      const def = SEND_DEFS.find((d) => d.k === key);
      if (!def) return;
      if (key === 'allCard') {
        SEND_CARD_KEYS.forEach((k) => applyDefs(data, [k], on));
        return;
      }
      localSend[key] = on;
      settings.sendToggles[key] = on;
      if (def.sections) def.sections.forEach((id) => sectionWanted.set(id, on));
    });
    sectionWanted.forEach((val, id) => { if (opts.onToggleSection) opts.onToggleSection(id, val); });
    if (opts.onSettingsChange) opts.onSettingsChange({ sendToggles: Object.assign({}, settings.sendToggles) });
    if (keys.includes('refPriority')) {
      settings.refPriority = on;
      syncToggles();
      if (opts.onSettingsChange) opts.onSettingsChange({ refPriority: on });
    }
  }

  function renderSendCards(data) {
    return SEND_COLS.map((col, ci) => {
      const defs = SEND_DEFS.filter((d) => d.col === col.k);
      return '<div class="cw-send-col' + (ci === 0 ? ' active' : '') + '" data-col="' + col.k + '">' +
        '<div class="cw-send-col-head">' + escapeHtml(col.label) + ' <em>' + escapeHtml(col.hint) + '</em></div>' +
        defs.map((def) => {
          const on = defOn(data, def);
          const tok = defTokens(data, def);
          return '<div class="cw-send-card ' + (on ? 'on' : '') + (def.danger ? ' danger' : '') + (on ? '' : ' off') + '" data-send-key="' + def.k + '">' +
            '<div class="cw-send-card-main"><div class="cw-send-title">' + escapeHtml(def.title) + '</div>' +
            '<div class="cw-send-desc">' + escapeHtml(def.desc) + '</div>' +
            (def.danger ? '<div class="cw-send-warn">关掉后 AI 可能不按格式输出，修改可能存不进卡片</div>' : '') +
            '</div><span class="cw-send-tok" data-tok="' + def.k + '">' + (tok ? Math.round(tok / 100) / 10 + 'k' : '—') + '</span>' +
            '<button class="cw-switch ' + (on ? 'on' : '') + '" role="switch" aria-checked="' + (on ? 'true' : 'false') + '" aria-label="' + escapeHtml(def.title) + '"><span class="cw-knob"></span></button></div>';
        }).join('') + '</div>';
    }).join('');
  }

  function renderSendStats(data) {
    const onCount = SEND_DEFS.filter((d) => defOn(data, d)).length;
    const prompt = String((data && data.promptText) || '');
    const tokens = Math.max(0, Math.round(prompt.length / 3.6));
    const cnt = inspectorEl && $('#cw-send-count');
    const tok = inspectorEl && $('#cw-send-tok');
    if (cnt) cnt.textContent = '已开启 ' + onCount + '/' + SEND_DEFS.length + ' 项';
    if (tok) tok.textContent = tokens > 0 ? ('本轮约 ' + tokens.toLocaleString() + ' tokens') : '正在计算…';
  }

  function renderInspector(data) {
    if (!inspectorEl) return;
    const tabs = SEND_COLS.map((c, i) => '<button class="cw-send-tab' + (i === 0 ? ' on' : '') + '" data-send-tab="' + c.k + '">' + escapeHtml(c.label) + '</button>').join('');
    inspectorEl.innerHTML = '<div class="cw-send-panel" role="region" aria-label="发送内容">' +
      '<div class="cw-send-head"><div><b>' + icon('sliders', 15) + ' 发送内容</b><span>决定这一轮要发给 AI 的内容</span></div><button class="cw-send-x" data-act="inspectorClose" aria-label="回到聊天" title="回到聊天">← 聊天</button></div>' +
      '<div class="cw-send-stats"><span id="cw-send-count"></span><span id="cw-send-tok"></span></div>' +
      '<div class="cw-send-tabs">' + tabs + '</div>' +
      '<div class="cw-send-cols">' + renderSendCards(data) + '</div>' +
      '<div class="cw-send-foot"><button class="cw-preset" data-preset="recommend">推荐</button><button class="cw-preset" data-preset="saver">省 Token</button><button class="cw-preset" data-preset="all">全开</button><button class="cw-preset" data-preset="none">全关</button><button class="cw-send-done" data-act="inspectorClose">回到聊天</button></div>' +
      '</div>';
    renderSendStats(data);
    paintTokens(Math.max(0, Math.round(String((data && data.promptText) || '').length / 3.6)), (data && data.budget) || settings.budget || 6000);

    $$(inspectorEl, '[data-send-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        $$(inspectorEl, '[data-send-tab]').forEach((b) => b.classList.toggle('on', b === btn));
        $$(inspectorEl, '.cw-send-col').forEach((col) => col.classList.toggle('active', col.dataset.col === btn.dataset.sendTab));
      });
    });
    inspectorEl.onclick = (e) => {
      const card = e.target.closest('[data-send-key]');
      if (card) {
        e.preventDefault();
        const key = card.dataset.sendKey;
        const def = SEND_DEFS.find((d) => d.k === key);
        if (def) applyDefs(data, [key], !defOn(data, def));
        return;
      }
      const preset = e.target.closest('[data-preset]');
      if (preset) {
        const p = preset.dataset.preset;
        if (p === 'all') applyDefs(data, SEND_DEFS.map((d) => d.k), true);
        else if (p === 'none') applyDefs(data, SEND_DEFS.map((d) => d.k), false);
        else if (p === 'saver') {
          const keep = ['core', 'latest', 'lineEdit', 'worldName', 'worldDesc', 'personaFields', 'firstMes', 'entries'];
          applyDefs(data, SEND_DEFS.map((d) => d.k), false);
          applyDefs(data, keep, true);
        } else applyDefs(data, SEND_DEFS.map((d) => d.k), true);
        renderSendStats(data);
      }
    };
  }

  function pvSection(ico, title, content, rightInfo) {
    const has = String(content == null ? '' : content).trim().length > 0;
    const inner = has
      ? '<div class="pv-content">' + escapeHtml(String(content)) + '</div>'
      : '<div class="pv-empty">待生成...</div>';
    const right = rightInfo ? '<span class="sec-right">' + escapeHtml(String(rightInfo)) + '</span>' : '';
    const iconHtml = (/^[a-zA-Z]+$/.test(String(ico || ''))) ? icon(ico, 14) : (ico || icon('doc', 14));
    return '<div class="pv-section"><h3><span class="sec-left"><span class="dot ' + (has ? 'full' : 'empty') + '"></span>' + iconHtml + ' ' + escapeHtml(title) + '</span>' + right + '<span class="pv-toggle" title="折叠/展开"></span></h3>' + inner + '</div>';
  }

  function pvRaw(ico, title, rightInfo, body, dot) {
    const iconHtml = (/^[a-zA-Z]+$/.test(String(ico || ''))) ? icon(ico, 14) : (ico || icon('doc', 14));
    return '<div class="pv-section"><h3><span class="sec-left"><span class="dot ' + (dot || 'empty') + '"></span>' + iconHtml + ' ' + escapeHtml(title) + '</span>' +
      (rightInfo ? '<span class="sec-right">' + rightInfo + '</span>' : '') + '<span class="pv-toggle" title="折叠/展开"></span></h3>' + body + '</div>';
  }

  function renderPreview(data) {
    if (!previewEl) return;
    const draft = (data && data.draft) || {};
    const resources = (data && data.resources) || {};
    const world = (resources && Array.isArray(resources.world)) ? resources.world : [];
    const scripts = (data && Array.isArray(data.scripts)) ? data.scripts : [];
    let h = '';

    h += pvSection('globe', '世界名称', draft.name, '');
    h += pvSection('scroll', '世界观描述', draft.description, draft.description ? String(draft.description).length + '字' : '');
    h += pvSection('sparkle', '性格总结', draft.personality, draft.personality ? String(draft.personality).length + '字' : '');
    h += pvSection('target', '场景', draft.scenario, draft.scenario ? String(draft.scenario).length + '字' : '');

    const mods = [
      ['book', '条目', world.length > 0],
      ['lock', '常驻', world.some((w) => w.constant)],
      ['bolt', '触发', world.some((w) => !w.constant && w.enabled !== false)],
      ['layers', '分组', world.some((w) => w.extensions && w.extensions.group)],
      ['key', '触发词', world.some((w) => Array.isArray(w.keys) && w.keys.length)],
      ['document', '内容', world.some((w) => String(w.content || '').trim())],
    ];
    const modDone = mods.filter((m) => m[2]).length;
    const modH = mods.map(([ic, txt, done]) => '<div class="module-item ' + (done ? 'done' : 'todo') + '" title="' + txt + '">' + icon(ic, 11) + ' ' + txt + '</div>').join('');
    h += pvRaw('layers', '世界书条目状态', modDone + '/6 达标', '<div class="module-progress">' + modH + '</div>', modDone ? 'full' : 'empty');

    const bookName = draft.name ? String(draft.name) + ' · 世界设定集' : '世界设定集';
    if (world.length) {
      const groups = Array.from(new Set(world.map((w) => (w.extensions && w.extensions.group) || '').filter(Boolean)));
      let bar = '<div class="pv-filter-bar">' +
        '<input type="search" class="pv-f-search" placeholder="搜索条目名 / 内容…" aria-label="搜索世界书条目">' +
        '<select class="pv-f-kind" aria-label="按启用方式筛选"><option value="all">全部</option><option value="constant">常驻</option><option value="triggered">关键词触发</option><option value="off">已禁用</option></select>' +
        '<select class="pv-f-group" aria-label="按分组筛选"' + (groups.length ? '' : ' disabled') + '><option value="">全部分组</option>' + groups.map((g) => '<option value="' + escapeHtml(g) + '">' + escapeHtml(g) + '</option>').join('') + '</select>' +
        '<select class="pv-f-sort" aria-label="条目排序（对齐SillyTavern世界书）"><option>ST优先级</option><option>添加顺序</option><option>标题A-Z</option><option>标题Z-A</option><option>Token↘</option><option>Token↗</option><option>Order↘</option><option>Order↗</option></select>' +
        '<button type="button" class="pv-f-batch">批量操作</button></div>';
      let tokTotal = 0;
      const list = world.map((w) => {
        const content = String(w.content || '');
        tokTotal += estimateTokens(content);
        const label = w.comment || w.name || '条目';
        const constTag = w.constant ? '<span class="pv-tag ok">常驻</span>' : '<span class="pv-tag">触发</span>';
        const posTag = '<span class="pv-tag">P' + (w.position == null ? '-' : w.position) + '</span>';
        const depTag = w.depth != null ? '<span class="pv-tag">D' + w.depth + '</span>' : '';
        const grp = (w.extensions && w.extensions.group) || '';
        const grpTag = grp ? '<span class="pv-tag grp">' + escapeHtml(grp) + '</span>' : '';
        const offTag = w.enabled === false ? '<span class="pv-tag off">禁用</span>' : '';
        return '<details class="pv-entry" data-pv-comment="' + escapeHtml(label) + '"><summary>' +
          '<span class="pv-entry-summary-main">' + escapeHtml(label) + '</span>' +
          '<span class="pv-entry-summary-tags"><span class="sec-right" style="margin-right:0">~' + estimateTokens(content) + 'T ' + constTag + posTag + depTag + grpTag + offTag + '</span>' +
          '<button type="button" class="pv-entry-del" title="删除该条目">🗑</button></span></summary>' +
          '<div class="pv-entry-body"><div class="pv-entry-content pv-editable">' + escapeHtml(content) + '</div></div></details>';
      }).join('');
      h += pvRaw('book', bookName, world.length + '条 · ~' + tokTotal + 'T', bar + '<div class="pv-entry-list">' + list + '</div>', 'full');
    } else {
      h += pvRaw('book', bookName, '', '<div class="pv-empty">待生成...</div>', 'empty');
    }

    h += pvSection('film', '开场白', draft.first_mes, draft.first_mes ? String(draft.first_mes).length + '字' : '');
    h += pvSection('chat', '对话示例', draft.mes_example, draft.mes_example ? String(draft.mes_example).length + '字' : '');

    let autoId = '';
    if (draft.personality || draft.description) {
      const raw = (draft.personality ? String(draft.personality) + ' ' : '') + String(draft.description || '');
      autoId = raw.substring(0, 50) + (raw.length > 50 ? '...' : '');
    }
    h += pvSection('bolt', '身份定位（自动提取）', autoId || '(从 personality/description 自动生成，无需手动写 system_prompt)', autoId ? '~' + autoId.length + '字 · 自动提取' : '');

    const alt = Array.isArray(draft.alternate_greetings) ? draft.alternate_greetings.filter((g) => typeof g === 'string' && g.trim()) : [];
    const hasFirst = !!(draft.first_mes && String(draft.first_mes).trim());
    const multi = hasFirst && alt.length ? ('已配置多开局：开场白1(first_mes): ✅ | 备选开场白(alternate_greetings): ' + alt.length + ' 条') : '尚未配置多开局。开场白1用 first_mes，开场白2/3以此类推用 alternate_greetings（::: set alternate_greetings，多条用---分割）。';
    h += pvSection('refreshCycle', '多开局机制（开场白1/2/3以此类推）', multi, (hasFirst && alt.length ? '✅ ' : '⚠️ ') + (hasFirst ? '1开场' : '0') + '+' + alt.length + '备选');

    h += pvSection('edit', '创作者备注', draft.creator_notes, '');

    h += pvRaw('sliders', 'MVU变量系统', '0/8', '<div class="pv-empty">尚未配置——在对话中提出变量/状态栏需求即可生成</div>', 'empty');
    h += pvRaw('layers', '前端界面', '未生成', '<div class="pv-sub"></div>', 'empty');

    if (scripts.length) {
      const list = scripts.map((sc, i) => '<details class="pv-entry"><summary><span>' + (i + 1) + '. ' + escapeHtml(sc.name || '脚本') + '</span></summary><div class="pv-entry-body"><div class="pv-entry-content">' + escapeHtml(String(sc.content || '')) + '</div></div></details>').join('');
      h += pvRaw('code', '脚本', scripts.length + '条', '<div class="pv-sub">' + list + '</div>', 'full');
    }

    previewEl.innerHTML = h;
    $$(previewEl, '.pv-section h3').forEach((h3) => {
      h3.addEventListener('click', () => {
        const sec = h3.closest('.pv-section');
        if (sec) sec.classList.toggle('collapsed');
      });
    });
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
      const composer = root.querySelector('#cw-composer');
      if (composer) composer.classList.toggle('is-busy', busy);
      if (sendBtn) {
        sendBtn.classList.toggle('is-waiting', busy);
        sendBtn.title = busy ? '停止生成' : '发送（Ctrl+Enter）';
        sendBtn.setAttribute('aria-label', busy ? '停止生成' : '发送');
      }
      if (inputEl) inputEl.setAttribute('aria-busy', busy ? 'true' : 'false');
    },
    setStatus(text) {
      if (statusEl) statusEl.textContent = text || '';
    },
    setTokens(n, budget) {
      paintTokens(n, budget || settings.budget || 6000);
    },
    setPhase(text, state) {
      if (!phaseEl) return;
      let pct = phasePercent;
      const step = String(text || '').match(/第\s*(\d+)\s*轮/);
      if (step) pct = Math.min(92, Math.round(Number(step[1]) / Math.max(1, settings.maxSteps || 8) * 100));
      else if (text === '已完成' || text === '步骤通过') pct = 100;
      else if (text === '规划中') pct = Math.max(pct, 4);
      else if (text === '执行写入') pct = Math.max(pct, 86);
      else if (text === '收尾核对') pct = Math.max(pct, 96);
      if (state === 'done') pct = 100;
      phasePercent = pct;
      phaseEl.textContent = pct + '%';
      phaseEl.classList.toggle('is-done', pct >= 100);
    },
    renderChat,
    renderInspector,
    renderPreview,
    renderSessions,
    renderFloors,
  };
}
