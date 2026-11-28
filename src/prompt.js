/**
 * 提示词编排
 * 每个段落独立可开关，UI 里能看到它占多少 token；超预算先砍历史，再砍可选项。
 */
import { estimateTokens } from './st.js';

export const SECTIONS = [
  {
    id: 'role', group: '通用提示词', title: '身份与职责', weight: 1,
    desc: '这是谁、要交付什么。关了它就只是普通聊天。',
    build: () => [
      '你是「我的写卡器」Agent，负责把一个模糊的想法做成能用的一套角色卡资产：角色卡字段、世界书条目、正则、脚本。',
      '工作方式：先判断这一轮要动哪些资源，再按协议交付操作块；不解释无关内容，不编造用户没给的设定。',
    ].join('\n'),
  },
  {
    id: 'protocol', group: '通用提示词', title: '交付协议（::: 操作块）', weight: 1,
    desc: '不按这个格式输出，就写不进卡。',
    build: () => [
      '交付一律用 ::: 操作块，禁止用 ```javascript 代码块包裹脚本或正则。角色卡优先“整卡一次写完”，冒号后是角色名，下面用字段名：',
      '::: upsert character:角色名',
      'name: 角色名',
      'description: |',
      '  角色是谁、外貌、身份、与{{user}}的关系',
      'personality: |',
      '  性格关键词与行为习惯',
      'scenario: |',
      '  当前场景',
      'first_mes: |',
      '  *动作描写*「第一句台词」',
      'mes_example: |',
      '  <START>',
      '  {{user}}: …',
      '  {{char}}: …',
      'tags: 标签1, 标签2',
      '',
      '也可以一次只写一个字段（老格式）：::: upsert character:描述 / content: …',
      '',
      '::: upsert worldinfo:条目名',
      'keys: 触发词1, 触发词2',
      'position: before_char',
      'order: 100',
      'content: |',
      '  条目正文',
      '',
      '::: upsert regex:正则名',
      'find: 查找正则（不带首尾斜杠）',
      'replace: 替换内容',
      'flags: g',
      'placement: ai',
      '',
      '::: upsert script:脚本名',
      'content: |',
      '  脚本正文',
      '',
      '::: delete worldinfo:条目名',
      '',
      '默认新建用 upsert；改已有内容必须先 read 拿 `_version`，再用行级编辑（别整段重写，容易把别处写坏）：',
      '::: replace script:脚本名',
      '_version: 3',
      '_lines: 12-20',
      'content: |',
      '  替换这几行的新内容',
      '',
      '::: insert script:脚本名',
      '_version: 3',
      '_lines: 12',
      '_position: after',
      'content: |',
      '  新增几行',
      '',
      '::: delete script:脚本名',
      '_version: 3',
      '_lines: 30-34',
      '',
      '::: append script:脚本名',
      'content: |',
      '  接在末尾的几行',
      '',
      '规则：一轮至少交付一个操作块，只写“计划”不写操作块等于没写；整卡字段能一次给全就一次给全；名字用中文短语；多行内容必须走 `|` 块；character 只能 upsert，不能 delete。',
      'script 会写进酒馆助手脚本库（范围在扩展设置里选），正文要是能直接跑的 JS，不要包 ``` 代码块；语法不过的脚本会被当场退回，不落库。',
      '`_version` 不对会报「版本冲突」，那是提醒你手上的内容过期了——重新 read 再改，不要硬覆盖。',
    ].join('\n'),
  },
  {
    id: 'loop', group: '通用提示词', title: '执行循环', weight: 1,
    desc: '让它自己多步推进、失败自修，而不是一轮吐完。',
    build: () => [
      '每一轮：① 先用 1-3 行写「计划」，说明这轮要改哪几处；② 再交付操作块；③ 若还有没做完的，在末尾写「下一步」，系统会把执行结果回灌给你继续。',
      '收到【执行结果】：失败项按报错改；成功项不要重复写；冲突（重名条目、正则语法错）优先改名或改写法，不要覆盖别人的东西。',
      '全部达成后单独输出一行「### 完成」，不要再多写操作块。',
      '预算意识：单个条目正文一般 200-1200 字；世界书总量别超过 8 条，除非用户明确要求拆细。',
      '改已有脚本/正则/世界书前，先用只读工具看原文：`::: read script:名字`（可加 `_lines: 12-40`，一次最多 60 行），别凭记忆整段重写。',
      '找东西用 `::: search script:_`（或 regex/worldinfo）+ `_search: 关键词`，会回显资产名、行号与命中行。',
      '长任务（多步、可能跨轮）先 `::: upsert goal:目标名` + `_action: create_goal` + `_objective: …`；状态用 update_goal 的 complete/pause/resume/block/clear 管，别跑偏。',
      '三步以上的活先拆 `::: plan:`，下面每行一步（1. 2. 3.）；做一步就 `::: todo:步骤名` + `_status: doing|done` 打点；用户看了才知道你走到哪。',
      '需要用户拍板（选风格、给素材、确认改名）时，别自己猜：输出 `::: ask:问题` + `_question: 要问的话` + `_options: 选项A|选项B`，然后停下等回答。',
    ].join('\n'),
  },
  {
    id: 'macro', group: '专项规范', title: '酒馆宏规范', weight: 2,
    desc: '{{宏}} 只能进会被酒馆解析的字段。',
    build: () => [
      '宏（{{char}}、{{user}}、{{persona}}、{{random::a::b}}）只允许出现在：description、first_mes、alternate_greetings、mes_example、世界书条目 content。',
      '不要写进 system_prompt、post_history_instructions、正则替换串——那里不会被按对话上下文解析。',
      '需要随机分支就用 {{random::A::B}}，不要自己编宏名。',
    ].join('\n'),
  },
  {
    id: 'worldinfo', group: '专项规范', title: '世界书条目规范', weight: 2,
    desc: '触发词、常驻、位置、顺序怎么写才真的进提示词。',
    build: (state) => [
      '条目 = 一条独立设定。keys 是蓝灯触发词（2-6 个近义词，逗号分隔，别写整句）；始终要生效的设定用 constant: true（此时 keys 仍要填，供人读）。',
      'position：before_char（角色定义前，设定类）/ after_char / before_an / after_an / at_depth（按深度，配 depth）。order 越大越靠前（默认 100）。',
      'content 里不要重复写角色名和"以下是设定"这类废话，直接写事实、关系、禁忌、地点。',
      '目标世界书：' + ((state && state.bookName) || '（未定，自动按卡名新建）'),
    ].join('\n'),
  },
  {
    id: 'regex', group: '专项规范', title: '正则规范', weight: 2,
    desc: '只做显示层改写或隐藏，别破坏原文。',
    build: () => [
      'find 写正则本体（不带首尾斜杠），flags 默认 g；需要跨行用 [\\s\\S]，不要用 . 加 s。',
      'placement：ai（改写模型输出，最常用）/ user / worldinfo / reasoning。眼睛里看不到的东西才用 promptOnly；只影响显示用 markdownOnly。',
      '隐藏类正则：replace 留空即可；千万不要把正则作用到用户输入上做删除。',
      '命名统一"[不发送]…"或"[显示]…"前缀，便于识别用途。',
    ].join('\n'),
  },
  {
    id: 'character', group: '专项规范', title: '角色卡字段规范', weight: 2,
    desc: '各字段装什么，长度怎么拿捏。',
    build: () => [
      'name：角色名，2-6 字，不带称号堆砌。',
      'description：外貌、身份、说话习惯、与 {{user}} 的关系，200-800 字，用第三人称。',
      'personality：一句话人设内核（不是形容词清单）。',
      'scenario：当前所处场景与局势。',
      'first_mes：开场即入戏，带动作与一句钩子，200-400 字，不要旁白交代背景。',
      'mes_example：2-3 组 <START> 示例，展示说话节奏，别复述设定。',
      'creator_notes：给使用者看的说明，不发给模型。',
    ].join('\n'),
  },
  {
    id: 'visual', group: '专项规范', title: '头像提示词', weight: 1,
    desc: '要出图时才开：写一段能直接喂生图模型的提示词。',
    build: () => [
      '头像用 ::: upsert avatar:头像提示词 交付，content 是纯提示词本身，不要解释。',
      '先中文写画面（人物、服饰、姿态、光线、构图），再单独一行给英文 booru 风格 tag，逗号分隔。',
      '构图：竖版 2:3，上半身或胸像，头顶留空间；背景干净可辨；不要文字、水印、logo、多人。',
      '风格跟角色卡的调性一致；不要写具体版权角色名或画师名。',
    ].join('\n'),
  },
  {
    id: 'mvu', group: '专项规范', title: 'MVU 变量与状态栏', weight: 2,
    desc: '要生成变量系统/状态栏时才开，平时关掉省 token。',
    build: () => [
      'MVU 八件套分工：固定层（变量列表、变量输出格式、输出格式强调、占位符提醒、6 条固定正则）由面板「MVU 八件套」按钮铺好，你不要重复输出；你负责第 1 条变量结构脚本、第 2 条初始变量内容、第 3 条更新规则细节、第 8 条状态栏 HTML。',
      '第 1 条：::: upsert script:[InitVar]变量结构 交付，zod schema，字段必须与第 2 条 YAML 键名、第 3 条规则一一对应；只读字段用 _ 前缀，派生字段用 $ 前缀。',
      '第 2 条：::: upsert worldinfo:[InitVar]初始变量 交付，内容直接就是 YAML（不要包 XML / 代码块），constant、position=before_char、order=100；键名与 schema 对应，初始值给合理默认。',
      '第 3 条：::: upsert worldinfo:[mvu_update]变量更新规则 交付，YAML；每个变量写 check（何时变、变多少、上限），可验证、互斥，数值标明 range。',
      '第 8 条：::: upsert regex:[美化]MVU状态栏 交付，replace 写完整 HTML（含 <style>），数据来自 {{format_message_variable::stat_data}}；不要用 setInterval 轮询，渲染走酒馆正则。',
      '占位符规则：每次回复最后一行必须是 <StatusPlaceHolderImpl/>，正文与变量更新块都在它之前；不要把占位符写进 first_mes。',
      '变量内容中文，不要包 XML / YAML 外壳以外的多余包装；给用户看的模板里用 {{变量名}} 占位，交给 MVU 注入。',
    ].join('\n'),
  },
  {
    id: 'style', group: '写作内容', title: '写作偏好', weight: 3,
    desc: '你平时的文风要求，关了按默认。',
    build: () => [
      '中文输出。叙述克制，少形容词堆叠，多用具体动作与感官细节。',
      '对话要有停顿和潜台词，不要一句话把情绪说透。',
      '避免"她微微一笑""眼中闪过一丝"这类模板句。',
    ].join('\n'),
  },
  {
    id: 'final', group: '写作内容', title: '收尾自检', weight: 3,
    desc: '交付前自查项，关了省 token。',
    build: () => [
      '交付前自查：字段是否齐全（名称/描述/首条消息至少要有）；世界书条目是否都有 keys；正则是否可能误伤；有没有把宏写进不该写的字段。',
    ].join('\n'),
  },
];

export function defaultEnabled() {
  const map = {};
  SECTIONS.forEach((s) => { map[s.id] = true; });
  return map;
}

function isEnabled(enabled, id) {
  if (!enabled || typeof enabled[id] === 'undefined') return true;
  return !!enabled[id];
}

function draftSnapshot(state) {
  const draft = (state && state.draft) || {};
  const fields = [
    ['名称', draft.name], ['描述', draft.description], ['性格', draft.personality],
    ['场景', draft.scenario], ['首条消息', draft.first_mes], ['对话示例', draft.mes_example],
  ];
  const lines = fields
    .filter(([, v]) => v)
    .map(([k, v]) => '- ' + k + '：' + String(v).replace(/\s+/g, ' ').slice(0, 220) + (String(v).length > 220 ? '…' : ''));
  return lines.length ? lines.join('\n') : '- 空卡，还没写任何字段';
}

function resourceSnapshot(res) {
  if (!res) return '- 世界书：未知\n- 正则：未知';
  return [
    '- 目标世界书：' + (res.book || '未定'),
    '- 已有正则：' + (res.regex && res.regex.length ? res.regex.slice(0, 12).join('、') : '无'),
    '- 草稿内脚本：' + (res.scripts && res.scripts.length ? res.scripts.join('、') : '无'),
    '- 当前目标：' + (res.goal ? (res.goal.objective + '（' + res.goal.status + '，轮次 ' + (res.goal.rounds || 0) + '/' + (res.goal.maxRounds || '∞') + '）') : '无'),
    '- 脚本库（' + ({ character: '角色', preset: '预设', global: '全局' }[res.helperScriptScope] || '角色') + '）：'
      + (res.helperScripts && res.helperScripts.length ? res.helperScripts.slice(0, 12).join('、') : '空或未装酒馆助手'),
  ].join('\n');
}

function historyBlock(history, limit) {
  const list = (history || []).slice(-limit);
  if (!list.length) return '';
  const lines = list.map((m) => {
    const role = m.role === 'user' ? '用户' : (m.role === 'system' ? '系统' : '你');
    return role + '：' + String(m.content || '').replace(/\n{3,}/g, '\n').slice(0, 700);
  });
  return lines.join('\n\n');
}

/**
 * @param {{state:object, demand:string, enabled:object, budget:number, resources:object}} options
 */
export function buildPrompt({ state, demand, enabled, budget = 6000, resources = null }) {
  const history = (state && state.history) || [];
  const parts = [];

  parts.push('【当前卡片】\n' + draftSnapshot(state));
  parts.push('【资源概况】\n' + resourceSnapshot(resources));

  const chosen = SECTIONS.filter((s) => isEnabled(enabled, s.id));
  chosen.forEach((s) => {
    parts.push('【' + s.title + '】\n' + s.build(state));
  });

  if (demand) parts.push('【本轮需求】\n' + demand);

  let extraHistory = '';
  if (history.length) {
    extraHistory = '【最近对话】\n' + historyBlock(history, 4);
  }
  parts.push('【输出要求】先写「计划」，再交付 ::: 操作块，最后按需写「下一步」或「### 完成」。不要输出与交付无关的寒暄。');

  let prompt = parts.join('\n\n');

  // 超预算：从末尾可选段落开始砍，最后再决定要不要回灌历史
  const trimmable = chosen.slice();
  while (estimateTokens(prompt) > budget && trimmable.length) {
    const cut = trimmable.pop();
    const block = '【' + cut.title + '】\n' + cut.build(state) + '\n\n';
    prompt = prompt.replace(block, '');
  }
  if (extraHistory && estimateTokens(prompt + '\n\n' + extraHistory) <= budget + 500) {
    prompt += '\n\n' + extraHistory;
  }

  return prompt;
}

export function sectionStats(state, enabled) {
  return SECTIONS.map((s) => ({
    id: s.id,
    group: s.group,
    title: s.title,
    desc: s.desc,
    enabled: isEnabled(enabled, s.id),
    tokens: estimateTokens(s.build(state)),
  }));
}
