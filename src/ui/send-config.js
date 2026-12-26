import { _sendInvalidateTokens } from './send-stats.js';


  // ===== ★v192 三区协议：领域规范目录（A 区静态前缀的组成部分）=====
  // 作用：AI 恒定知道"有哪些领域规范、什么时候会看到全文"——领域规范全文按意图注入到 C 区动态尾，
  // 目录本身字节级不变（前缀缓存友好）。⚠️这里禁止写任何随轮次变化的内容。
  export const SPEC_TOC =
    '\n\n📚【领域规范目录（各领域完整规范将在你处理对应需求时自动附在提示词后部，无需请求）】\n' +
    '· MVU变量系统（变量/数值追踪/好感度/状态栏）→ 完整规范：MVU 8条资产——zod脚本/InitVar/更新规则/状态栏HTML 由你生成；变量列表/输出格式/格式强调/占位提醒由写卡器自动创建\n' +
    '· 前端界面（界面/美化/信纸/面板/论坛）→ 完整规范：HTML界面架构+样式系统+基准模板\n' +
    '· EJS动态脚本（ejs/多阶段人设/动态加载/装饰器）→ 完整规范：六大场景+装饰器家族+内置函数\n' +
    '· 周回·跨周回（周回/CG收藏/成就/编年史）→ 完整规范：MVU当前周回+角色卡变量跨周回双轨架构\n' +
    '· 运行时API（脚本/事件监听/楼层消息/变量接口/世界书读写）→ 完整规范：酒馆助手API速查\n' +
    '· 游戏化楼层（消息标签/选项请求流/开局流程/读档）→ 完整规范：游戏卡架构协议\n' +
    '· 数据库资产（数据库/档案库/记录捕获/CRUD/数据库前端）→ 完整规范：数据库脚本 + 配套条目 + 隐藏标记正则；不强制 MVU/EJS\n' +
    '· 卡片维护·体检（看看缺啥/检查/体验反馈）→ 轻量体检清单\n' +
    '未涉及对应需求时只有本目录，不注入规范全文（省token）。\n';



  // ===== 构建完整提示词（Agent 版：单会话统一提示词，按「意图检测+卡片状态」注入领域规范）=====
  // agentDirective（可选）：Agent自主执行模式的任务指令（agentLoop 每步传入：计划总览+当前步骤+控制标记协议）
  
// ★v326.8 发送内容开关（聊天区右滑打开；所有内容块都可开关）
export const WRITING_GUIDES = {
  opening: '\n\n=== 开场白写作规范 ===\n· first_mes 要能直接开始互动：用场景/动作/对话切入，不写世界观说明文。\n· 长度 300~800 字；描写与对话比例约 6:4。\n· 结尾留一个玩家可以接话的动作/问题，不替 {{user}} 做决定、不写 {{user}} 的台词。\n· 可用 {{char}}/{{user}} 宏；不要出现“你是……”的教程口吻。\n',
  name: '\n\n=== 世界名/角色名写作规范 ===\n· 名称 2~6 字，贴合题材与时代，避免生僻字和英文堆砌。\n· 与已有角色/势力名不重复、不撞音；需要时给一个简称或别称。\n· 名称要能直接用于 {{char}} 或世界观叙述，不附带解释句。\n',
  world: '\n\n=== 世界观描述写作规范 ===\n· 按「世界规则 → 地理/势力 → 日常与冲突 → 可玩钩子」分层写，不堆专有名词。\n· 每条设定尽量带一个可被剧情使用的冲突或悬念。\n· 控制在 800~2000 字；先给整体气质，再给细节。\n· 与已有条目重复的内容不重写。\n',
  character: '\n\n=== 角色设定写作规范 ===\n· 按「身份 → 外貌 → 性格 → 欲望/目标 → 缺陷 → 关系 → 说话方式」组织。\n· 性格用具体行为表现，少用形容词堆砌；给 1~2 个矛盾点让人物立体。\n· 明确角色对 {{user}} 的初始态度与边界。\n· 不写剧情结局，只写设定与倾向。\n',
  dialogue: '\n\n=== 对话示例写作规范 ===\n· mes_example 用 {{user}}: / {{char}}: 交替 3~6 轮，展示语气、口癖、情绪变化。\n· 示例只展示“怎么说话”，不推进主线剧情、不写死关系结果。\n· 对话要符合角色设定；避免 OOC 和长篇独白。\n'
};

export const SEND_TOGGLE_DEFS = [
  { k: 'core', col: 'general', title: '核心规则', desc: 'AI 的身份、说话方式、必须用 ::: 操作块交付、输出格式提醒。关掉可能存不进卡片。', danger: true },
  { k: 'lineEdit', col: 'general', title: '行级编辑协议', desc: '改脚本/正则时只输出改动的几行。关掉会整份重写，费 token 还容易改坏。', danger: true },
  { k: 'latest', col: 'general', title: '最新指令', desc: '你刚发的这条需求。关掉 AI 不知道要做什么。', danger: true },
  { k: 'quick', col: 'general', title: '快捷动作指令', desc: '点快捷按钮时附带的任务说明。' },
  { k: 'macros', col: 'general', title: '宏与命令', desc: '{{宏}} 与 /命令 的用法（命中宏/命令需求时发送）。' },
  { k: 'agent', col: 'general', title: 'Agent 执行提示', desc: 'AI 自动连续执行时的步骤、计划、已完成清单。' },
  { k: 'habits', col: 'general', title: '写作习惯', desc: '按你平时偏好总结的风格要求。关掉按默认风格写。' },
  { k: 'personaPrompt', col: 'general', title: '用户人设提示', desc: '关于你的称呼、性别、偏好等设定。' },
  { k: 'refPriority', col: 'general', title: '资料优先', desc: '要求 AI 回答前先引用附件/世界书并标注来源。' },
  { k: 'guideOpening', col: 'writing', title: '开场白写法', desc: '教 AI 怎么写开场白：切入方式、长度、留互动口、不替玩家做决定。' },
  { k: 'guideName', col: 'writing', title: '世界名写法', desc: '教 AI 怎么起世界名/角色名：长度、题材贴合、不撞名、可带别称。' },
  { k: 'guideWorld', col: 'writing', title: '世界观写法', desc: '教 AI 怎么写世界描述：分层、少堆设定、给可玩钩子。' },
  { k: 'guideCharacter', col: 'writing', title: '角色设定写法', desc: '教 AI 怎么写角色：身份、外貌、性格、欲望、缺陷、关系、说话方式。' },
  { k: 'guideDialogue', col: 'writing', title: '对话示例写法', desc: '教 AI 怎么写 mes_example：轮次、语气展示、不要写死剧情。' },
  { k: 'guideEntry', col: 'writing', title: '世界书条目写法', desc: '世界书结构、字段语义、触发位置、条目 YAML 格式（原有条目规范）。' },
  { k: 'round', col: 'writing', title: '周回与编年史写法', desc: '跨周目记录、剧情编年史的写作规范。' },
  { k: 'worldName', col: 'data', title: '世界名', desc: '当前卡的世界/角色名称。' },
  { k: 'worldDesc', col: 'data', title: '世界描述', desc: '世界观描述正文。' },
  { k: 'personaFields', col: 'data', title: '性格/场景/系统指令', desc: '卡片里的性格总结、场景、系统指令。' },
  { k: 'firstMes', col: 'data', title: '开场白', desc: 'first_mes 正文。' },
  { k: 'altGreetings', col: 'data', title: '备用开场白', desc: 'alternate_greetings 全部内容。' },
  { k: 'mesExample', col: 'data', title: '对话示例', desc: 'mes_example 示例对话。' },
  { k: 'entries', col: 'data', title: '世界书条目数据', desc: '发送全部世界书条目的完整正文；勾选即全文，不再发送摘要或大纲。' },
  { k: 'assets', col: 'data', title: '脚本/正则/变量结构', desc: '发送全部脚本源码、正则 findRegex/replaceString 和变量结构完整正文；勾选即全文。' },
  { k: 'history', col: 'data', title: '聊天记录', desc: '历史消息。关掉只发最新一句，省 token 但 AI 会忘上下文。' },
  { k: 'files', col: 'data', title: '文件附件', desc: '上传文件的正文。关掉 AI 读不到文件内容。' },
  { k: 'images', col: 'data', title: '图片', desc: '图片占位/图片信息。关掉连图片标记也不发。' },
  { k: 'progress', col: 'data', title: '创作进度', desc: '已完成/未完成总览 + 当前状态提示。' },
  { k: 'allCard', col: 'data', title: '全卡内容', desc: '一键打开/关闭角色卡自身的全部数据（世界名、描述、开场白、条目、脚本/正则、进度）。' },
  { k: 'mvu', col: 'domain', title: 'MVU 变量系统', desc: '变量、状态栏写法（速览常发；命中变量/状态栏需求时附完整规范）。' },
  { k: 'frontend', col: 'domain', title: '前端界面', desc: '正文美化、面板模板（速览常发；命中界面需求时附完整规范）。' },
  { k: 'script', col: 'domain', title: '脚本制作', desc: '酒馆脚本接口（速览常发；命中脚本需求时附完整规范）。' },
  { k: 'regex', col: 'domain', title: '正则编辑', desc: '改正则的规范与常见坑（命中正则需求时附完整协议）。' },
  { k: 'game', col: 'domain', title: '游戏化', desc: '楼层标签、选项流、编年史架构（速览常发；命中游戏化需求时附完整规范）。' },
  { k: 'ejs', col: 'domain', title: 'EJS', desc: 'EJS 模板与多阶段人设（速览常发；命中 EJS 需求时附完整规范）。' },
  { k: 'maintain', col: 'domain', title: '维护体检', desc: '“看看缺啥/检查”时的体检清单。' }
];

export const SEND_TOGGLE_KEYS = SEND_TOGGLE_DEFS.map(function(x) { return x.k; });


// 「全卡内容」只覆盖角色卡自身内容，不影响聊天记录/附件/图片
export const SEND_CARD_KEYS = ['worldName', 'worldDesc', 'personaFields', 'firstMes', 'altGreetings', 'mesExample', 'entries', 'assets', 'progress'];

export const SEND_TOGGLE_DEFAULTS = (function() {
  const o = {};
  SEND_TOGGLE_DEFS.forEach(function(x) {
    // 领域规范默认关（有对应资产时由 _autoEnableDomainToggles 打开），其余默认开
    o[x.k] = true;
  });
  return o;
})();

export const _sendToggles = (function() {
  const o = Object.assign({}, SEND_TOGGLE_DEFAULTS);
  try {
    const raw = localStorage.getItem('szxq_send_toggles');
    if (raw) {
      const saved = JSON.parse(raw);
      SEND_TOGGLE_KEYS.forEach(function(k) { if (typeof saved[k] === 'boolean') o[k] = saved[k]; });
      // 老存档迁移：曾经把「全卡内容」当作总闸打开的用户，升级后真正打开全部卡内容
      if (o.allCard === true) SEND_CARD_KEYS.forEach(function(k) { o[k] = true; });
    }
  } catch (_e) {}
  return o;
})();

export const _sgTouched = (function() {
  try { return JSON.parse(localStorage.getItem('szxq_send_toggles_touched') || '{}') || {}; } catch (_e) { return {}; }
})();

export function _sgTouch(k) {
  try { _sgTouched[k] = true; localStorage.setItem('szxq_send_toggles_touched', JSON.stringify(_sgTouched)); } catch (_e) {}
}

export function _sgOn(k) {
  if (!k) return true;
  // 全卡内容：动态计算 = 所有「卡数据」键都开（不含聊天/附件/图片）
  if (k === 'allCard') return SEND_CARD_KEYS.every(function(ck) { return _sendToggles[ck] !== false; });
  return _sendToggles[k] !== false;
}

export function _sgSet(k, on) {
  _sendToggles[k] = !!on;
  _sgTouch(k);
  try { localStorage.setItem('szxq_send_toggles', JSON.stringify(_sendToggles)); } catch (_e) {}
  try { if (typeof window !== 'undefined') window.__cwSendToggles = _sendToggles; } catch (_e2) {}
  try { if (typeof _sendInvalidateTokens === 'function') _sendInvalidateTokens(); } catch (_e3) {}
}

export function _sgAutoEnableDomainToggles(cd) {
  try {
    const entries = (cd && cd.character_book && cd.character_book.entries) || [];
    const regexes = (cd && cd.extensions && cd.extensions.regex_scripts) || [];
    const scripts = (cd && cd.extensions && cd.extensions.tavern_helper && cd.extensions.tavern_helper.scripts) || [];
    const hasMvu = entries.some(function(e) { return /\[initvar\]|mvu|变量/i.test(String(e && e.comment || '')); }) ||
      regexes.some(function(r) { return String(r && r.findRegex || '').indexOf('StatusPlaceHolder') >= 0; });
    const hasFe = regexes.some(function(r) { return String(r && r.scriptName || '').indexOf('[界面]') === 0; });
    const hasScript = scripts.length > 0;
    const hasEjs = entries.some(function(e) { return /ejs|多阶段|阶段\d+_/i.test(String(e && e.comment || '') + String(e && e.content || '')); });
    if (hasMvu && !_sgTouched.mvu) _sendToggles.mvu = true;
    if (hasFe) { if (!_sgTouched.frontend) _sendToggles.frontend = true; if (!_sgTouched.regex) _sendToggles.regex = true; }
    if (hasScript && !_sgTouched.script) _sendToggles.script = true;
    if (hasEjs && !_sgTouched.ejs) _sendToggles.ejs = true;
  } catch (_e) {}
}

