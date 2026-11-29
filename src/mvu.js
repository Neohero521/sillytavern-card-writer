/**
 * MVU 八件套：固定资产模板（对齐 v329 写卡器与 MVU ZOD 指南）
 *
 * 世界书：2 初始变量 / 3 更新规则 / 4 变量列表 / 5 输出格式 / 6 输出格式强调 / 7 占位符提醒
 * 正则：1 仅格式思维链 / 2 只发最新两楼变量 / 5 隐藏状态栏标记 / 6 美化状态栏
 * 第 1 条变量结构脚本由 buildMvuSchemaScript 按卡确定性生成；第 8 条状态栏 HTML 默认嵌入
 * [美化]MVU状态栏 正则，模型可用 ::: upsert regex 覆盖。
 */

export const MVU_ENTRY_META = {
  '[InitVar]初始变量': { constant: true, position: 'before_char', order: 100, enabled: false, keys: '' },
  '[mvu_update]变量更新规则': { constant: true, position: 'at_depth', depth: 0, order: 200, keys: '' },
  变量列表: { constant: true, position: 'at_depth', depth: 1, order: 200, keys: '' },
  '[mvu_update]变量输出格式': { constant: true, position: 'at_depth', depth: 0, order: 200, keys: '' },
  '[mvu_update]变量输出格式强调': { constant: true, position: 'at_depth', depth: 0, order: 200, enabled: false, keys: '' },
  '<状态栏>占位符提醒': { constant: true, position: 'at_depth', depth: 0, order: 250, keys: 'StatusPlaceHolderImpl, 状态栏, 占位符提醒' },
};

/** 变量列表：固定串，注入当前变量快照 */
export function varListContent() {
  return '---\n<status_current_variable>\n{{format_message_variable::stat_data}}\n</status_current_variable>';
}

/** 变量输出格式：固定 JSON Patch 协议 */
export function varOutputFormatContent() {
  return [
    '---',
    '变量输出格式:',
    '  rule:',
    '    - 你必须在下次回复正文的末尾同时输出「更新分析」和「实际更新命令」',
    '    - 所有变量内容只能根据 <变量更新规则> 计算并更新',
    '    - 更新命令必须遵循 JSON Patch (RFC 6902) 标准，是一个合法的 JSON 数组，仅支持以下操作：',
    '      - replace: 替换已存在路径的值（用于字符串、布尔、枚举，或设置绝对数值）',
    '      - delta: 按增减值更新已存在的数值路径（value 为变动值，不是最终值）',
    '      - insert: 向对象或数组插入新项（对象用于创建新属性；数组用 `-` 表示追加到末尾）',
    '      - remove: 删除已存在的路径',
    '      - move: 移动现有值（from → to）',
    '    - 数值增减必须用 delta；设置绝对新值必须用 replace；insert 只能用于新属性/新元素，不得用于模拟已有数值/字符串更新',
    '    - 不要更新以 `_` 开头的字段（只读变量，AI 可见不可更新，例如 `_关系阶段`）',
    '    - 不要更新以 `$` 开头的字段（派生显示字段，AI 不可见，由脚本/EJS 维护，例如 `$成就`）',
    '    - 更新前必须进行历史上下文去重：扫描先前消息中已反映变量变化的事件；若已处理过，不得重复更新；仅依据本次回复中的新事件更新',
    '  format: |-',
    '    <UpdateVariable>',
    '    <Analysis>（用中文，不超过80字，按要点简写）',
    '    - ${计算经过的时间：...}',
    '    - ${是否允许剧情重大变化：是/否（特殊剧情或时间跨度较大时允许）}',
    '    - ${历史查重：列出先前消息中已反映变量变化的事件（如交易、获得/失去物品、金钱收支等）；若该变化已在历史中处理过，不得重复更新；若无则写“无”}',
    '    - ${仅依据本次回复，结合每个变量对应的 check 逐一分析；跳过历史已处理变量：...}',
    '    - ${逐项列出变化：当前值 → 新值，或 当前值 + delta → 新值；确认数值增减用 delta、绝对赋值用 replace、新键/新元素用 insert、移动用 move、删除用 remove，且不触碰 `_`/`$` 字段}',
    '    </Analysis>',
    '    <JSONPatch>',
    '    [',
    '      { "op": "replace", "path": "${/到/已存在/变量/的路径}", "value": "${新值}" },',
    '      { "op": "delta", "path": "${/到/数值/变量/的路径}", "value": "${正或负的变动值}" },',
    '      { "op": "insert", "path": "${/到/对象/的新键}", "value": "${新值}" },',
    '      { "op": "insert", "path": "${/到/数组/-}", "value": "${新值}" },',
    '      { "op": "remove", "path": "${/到/对象/的键}" },',
    '      { "op": "move", "from": "${/到/变量/的路径}", "to": "${/到/另/一/路径}" }',
    '    ]',
    '    </JSONPatch>',
    '    </UpdateVariable>',
  ].join('\n');
}

/** 输出格式强调：默认关闭，模型不吐变量块时再开 */
export function varOutputEmphasisContent() {
  return [
    '---',
    '变量输出格式强调:',
    '  rule: 以下内容必须插入到正文末尾，不可省略',
    '  format: |-',
    '    <UpdateVariable>',
    '    ...',
    '    </UpdateVariable>',
  ].join('\n');
}

/** 状态栏占位提醒：占位符必须是整条回复最后一行 */
export function statusPlaceholderContent() {
  return [
    '---',
    '状态栏占位提醒:',
    '  rule: 每次回复的最末尾（正文与 <UpdateVariable> 变量更新块之后），必须单独输出一行状态栏占位符，不得省略、不得改写',
    '  format: <StatusPlaceHolderImpl/>',
  ].join('\n');
}

/** 初始变量 YAML：按卡名生成基础结构 */
export function initVarContent(charNames) {
  const names = (charNames || []).filter(Boolean);
  if (!names.includes('主角')) names.push('主角');
  const lines = [];
  names.forEach((name) => {
    lines.push(name + ':');
    lines.push('  好感度: 0');
    lines.push('  心情: 平静');
    lines.push('  物品: []');
    lines.push('  衣着:');
    lines.push('    上衣: 未知');
    lines.push('    下装: 未知');
    lines.push('  _关系阶段: 泛泛之交');
  });
  lines.push('世界:');
  lines.push('  日期: 2025-10-22');
  lines.push('  时间: 09:00');
  lines.push('  天气: 晴');
  lines.push('$成就:');
  lines.push('  知彼知己: false');
  lines.push('  初露锋芒: false');
  lines.push('  慷慨之举: false');
  return lines.join('\n');
}

/** 更新规则 YAML：条件表互斥、可验证，字段与 schema 对齐 */
export function updateRuleContent(charNames) {
  const first = (charNames && charNames[0]) || '角色';
  return [
    '---',
    '变量更新规则:',
    '  世界:',
    '    当前时间:',
    '      format: YYYY年MM月DD日 星期X HH:MM',
    '      check:',
    '        - 剧情时间推进、跨日、跨场景时更新',
    '    当前地点:',
    '      check:',
    '        - 角色移动 / 场景切换时更新',
    '    近期事务:',
    '      type: |-',
    '        {',
    '          [事务名: string]: string;',
    '        }',
    '      check:',
    '        - 记录需要完成的任务、约定、重要事件',
    '        - 完成后移除，新增时及时添加，最多保持 5~8 项',
    '    天气:',
    "      type: '晴' | '多云' | '雨' | '暴雨' | '雪'",
    '      check:',
    '        - 剧情明确表现天气变化时更新',
    '  ' + first + ':',
    '    好感度:',
    '      type: number',
    '      range: 0~100',
    '      check:',
    '        - 根据角色对 <user> 行为的感知与反应调整 ±(3~6)',
    '        - 仅在当前回复中角色确实察觉到时更新',
    '    心情:',
    '      check:',
    '        - 根据当前场景下角色的真实情绪更新',
    '    物品:',
    '      type: |-',
    '        string[]',
    '      check:',
    '        - 获得、消耗、遗失或转移物品时新增/删除元素',
    '    衣着:',
    '      check:',
    '        - 换装、衣物损坏、特殊场合时更新',
    '        - 描述需包含颜色、材质、款式等细节',
    '  主角:',
    '    物品栏:',
    '      type: |-',
    '        {',
    '          [物品名: string]: {',
    '            描述: string;',
    '            数量?: number;  // 默认为 1',
    '          }',
    '        }',
    '      check:',
    '        - 获取、消耗、丢弃物品时更新数量',
    '        - 数量归零后该条目不再显示',
  ].join('\n');
}

/** 原版 v329 兜底状态栏模板：完整文档，AI 未生成状态栏时使用 */
export const MVU_STATUS_BAR_TEMPLATE = "<!doctype html>\n<html lang=\"zh-CN\">\n<head>\n  <style>\n  body {\n    margin: 0;\n    padding: 0;\n  }\n\n  /* 在这里根据用户要求的UI风格自由设计样式 */\n  </style>\n  <script type=\"module\">\n    function populateCharacterData(vars) {\n      const all_variables = vars || getAllVariables();\n\n      // 注意：所有变量路径必须以 'stat_data.' 开头\n\n      // 普通变量\n      const variable1 = _.get(all_variables, 'stat_data.xxx', 'N/A');\n      $('#id1').text(variable1);\n\n      // 数组类型变量（如背包、记忆列表）\n      const items = _.get(all_variables, 'stat_data.背包', []);\n      const html = items.map(i => `<li>${i}</li>`).join('');\n      $('#items-list').html(html);\n\n      // 对象类型变量（如NPCs）\n      const npcs = _.get(all_variables, 'stat_data.NPCs', {});\n      Object.entries(npcs).forEach(([name, data]) => {\n        const relation = _.get(data, '关系值', 0);\n        console.log(`${name}: 关系${relation}`);\n      });\n\n      // 嵌套对象（推荐使用可选链）\n      const user = _.get(all_variables, 'stat_data.用户信息', {});\n      const weapon = user.法宝?.本命法宝 || '无';\n      $('#weapon').text(weapon);\n\n      // ... 更多变量\n    }\n\n    async function init() {\n      await waitGlobalInitialized('Mvu');\n      await waitUntil(() => _.has(getVariables({type: 'message'}), 'stat_data'));\n      populateCharacterData();\n\n      // 监听变量更新事件，实现自动刷新（回调里直接用事件参数，不要再调 getAllVariables()）\n      eventOn(Mvu.events.VARIABLE_UPDATE_ENDED, (variables) => {\n        populateCharacterData(variables);\n      });\n\n      $('.section-header').on('click', function () {\n        toggleSection($(this));\n      });\n    }\n\n    $(errorCatched(init));\n  </script>\n</head>\n<body>\n  <!-- 在这里根据用户要求的UI风格自由设计HTML结构 -->\n  <!-- 每个需要显示的变量必须有唯一的 id，在 populateCharacterData 中用 $('#id').text(value) 填充 -->\n</body>\n</html>";

export function defaultStatusBarHtml() {
  return MVU_STATUS_BAR_TEMPLATE;
}

/** 变量完成 / 更新中：v329 同款折叠面板，用于 markdown 展示层 */
const BEAUTIFY_COMPLETE_HTML = "<div style=\"text-align:center;margin:10px 0;width:100%;max-width:680px\">\n<div style=\"display:inline-block;width:100%;text-align:left\">\n  <details class=\"status-notice\" style=\"border:none;background:none;margin:0\">\n    <summary style=\"list-style:none;cursor:pointer;display:flex;align-items:center;gap:0;padding:0;width:100%\">\n      <span style=\"flex:1;display:flex;align-items:center;height:34px;padding:0 18px;background:linear-gradient(135deg,var(--accent-soft) 0%,var(--accent-soft-strong) 100%);border:1px solid var(--accent-border);border-radius:14px;box-shadow:0 2px 8px rgba(65,118,230,0.12);position:relative;z-index:2\">\n        <span style=\"flex:1;font-size:0.92em;font-weight:600;color:var(--ink)\">变量完成</span>\n        <small style=\"font-size:0.78em;color:var(--muted);margin-left:10px\"><span class=\"toggle-btn\" data-close=\"展开 ▶\" data-open=\"收起 ▼\"></span></small>\n      </span>\n    </summary>\n    <!-- 内容面板：高对比浅灰蓝底+深灰字，确保括号/列表/JSON全部清晰 -->\n    <div style=\"width:100%;max-height:360px;overflow-y:auto;margin:7px 0 0 0;padding:12px 18px;color:var(--ink);line-height:1.78;white-space:pre-wrap;background:var(--surface-soft);border:1px solid var(--line);border-radius:12px;font-size:0.92em;box-shadow:var(--shadow-soft)\">\n    $1\n    </div>\n  </details>\n</div>\n</div>\n\n<style>\n  .status-notice summary::marker { display: none; }\n  .status-notice[open] > div { animation: slideUp 0.35s ease forwards; }\n  .status-notice[open] .toggle-btn::after { content: attr(data-open); }\n  .status-notice:not([open]) .toggle-btn::after { content: attr(data-close); }\n  /* 内容区嵌套元素增强：列表、括号、JSON代码块全部加强对比度 */\n  .status-notice ul, .status-notice ol { padding-left: 22px; color: var(--ink); }\n  .status-notice li { margin: 3px 0; color: var(--ink); }\n  .status-notice code, .status-notice pre { font-size: 0.88em; color: var(--ink); background: var(--surface-sink); border: 1px solid var(--line); border-radius: 5px; padding: 2px 5px; }\n  .status-notice pre { padding: 8px 12px; overflow-x: auto; }\n  .status-notice strong, .status-notice b { color: #0f172a; }\n  @keyframes slideUp {\n    from { opacity: 0; transform: translateY(-6px); }\n    to { opacity: 1; transform: translateY(0); }\n  }\n</style>";
const BEAUTIFY_THINKING_HTML = "<div style=\"text-align:center;margin:10px 0;width:100%;max-width:680px\">\n<div style=\"display:inline-block;width:100%;text-align:left\">\n  <details class=\"loading-notice\" style=\"border:none;background:none;margin:0\">\n    <summary style=\"list-style:none;cursor:pointer;display:flex;align-items:center;gap:0;padding:0;width:100%\">\n      <span style=\"flex:1;display:flex;align-items:center;height:34px;padding:0 18px;background:linear-gradient(135deg,var(--accent-soft) 0%,var(--accent-soft-strong) 100%);border:1px solid var(--accent-border);border-radius:14px;box-shadow:0 2px 8px rgba(65,118,230,0.12);position:relative;overflow:hidden;z-index:2\">\n        <span style=\"flex:1;font-size:0.92em;font-weight:600;color:var(--ink)\">正在变量更新</span>\n        <small style=\"font-size:0.78em;color:var(--muted);margin-left:10px\"><span class=\"toggle-btn\" data-close=\"展开 ▶\" data-open=\"收起 ▼\"></span></small>\n        <span class=\"flow-light\" style=\"position:absolute;top:0;left:0;width:100%;height:100%;background:linear-gradient(90deg,transparent,var(--accent-soft-strong),transparent);animation:slide-flow 3s linear infinite;pointer-events:none\"></span>\n      </span>\n    </summary>\n    <div style=\"width:100%;max-height:360px;overflow-y:auto;margin:7px 0 0 0;padding:12px 18px;color:var(--ink);line-height:1.78;white-space:pre-wrap;background:var(--surface-soft);border:1px solid var(--line);border-radius:12px;font-size:0.92em;box-shadow:var(--shadow-soft)\">\n    $1\n    </div>\n  </details>\n</div>\n</div>\n\n<style>\n  .loading-notice summary::marker { display: none; }\n  .loading-notice[open] .flow-light { animation: none; opacity: 0; }\n  .loading-notice[open] > div { animation: slideUp 0.35s ease forwards; }\n  .loading-notice[open] .toggle-btn::after { content: attr(data-open); }\n  .loading-notice:not([open]) .toggle-btn::after { content: attr(data-close); }\n  /* 内容区嵌套元素增强 */\n  .loading-notice ul, .loading-notice ol { padding-left: 22px; color: var(--ink); }\n  .loading-notice li { margin: 3px 0; color: var(--ink); }\n  .loading-notice code, .loading-notice pre { font-size: 0.88em; color: var(--ink); background: var(--surface-sink); border: 1px solid var(--line); border-radius: 5px; padding: 2px 5px; }\n  .loading-notice pre { padding: 8px 12px; overflow-x: auto; }\n  .loading-notice strong, .loading-notice b { color: #0f172a; }\n  @keyframes slide-flow {\n    0% { transform: translateX(-100%); }\n    100% { transform: translateX(100%); }\n  }\n  @keyframes slideUp {\n    from { opacity: 0; transform: translateY(-6px); }\n    to { opacity: 1; transform: translateY(0); }\n  }\n</style>";

export function beautifyCompleteHtml() { return BEAUTIFY_COMPLETE_HTML; }
export function beautifyThinkingHtml() { return BEAUTIFY_THINKING_HTML; }

/** 原版 _wrapHtml：把完整状态栏文档包进 ```html 代码块，酒馆才会当 iframe 渲染 */
function wrapHtmlFence(html) {
  let trimmed = String(html || '').trim();
  if (!trimmed) return '';
  while (/^```[^\n]*\n/.test(trimmed)) trimmed = trimmed.replace(/^```[^\n]*\n/, '');
  trimmed = trimmed.replace(/\n```\s*$/, '');
  trimmed = trimmed.replace(/^\s*html[ \t]*\r?\n/i, '').replace(/^\s+/, '');
  return '```html\n' + trimmed + '\n```';
}

/** 固定正则 1-6：思维链 / 最新2楼 / 变量完成 / 变量更新中 / 隐藏标记 / 状态栏美化 */
export function fixedRegexes(statusBarHtml) {
  return [
    {
      id: 'd668c8a6-fa6a-444d-a5d6-8f68b73a3c36',
      name: '仅格式思维链',
      find: '<Analysis>[\\s\\S]+?<\\/Analysis>',
      flags: 'gm',
      replace: '',
      placement: 'ai',
      promptOnly: true,
      markdownOnly: false,
    },
    {
      id: '5bb4b588-23ca-4564-8df5-882104eff764',
      name: '只发送最新2楼的变量更新',
      find: '<(UpdateVariable|JSONPatch|initvar)>[\\s\\S]*?<\\/\\1>',
      flags: 'gm',
      replace: '',
      placement: 'ai',
      promptOnly: true,
      markdownOnly: false,
      minDepth: 4,
    },
    {
      id: '6fb572ae-a9ea-436d-9779-ad100f1ff7f5',
      name: '[美化]变量完成',
      find: '<UpdateVariable(?:variable)?>\\s*([\\s\\S]*?)\\s*<\\/UpdateVariable(?:variable)?>',
      flags: 'gsi',
      replace: BEAUTIFY_COMPLETE_HTML,
      placement: 'ai',
      promptOnly: false,
      markdownOnly: true,
      runOnEdit: false,
    },
    {
      id: 'bf1b7441-5cf1-426d-bd6c-911332be9923',
      name: '[美化]变量更新中',
      find: '<UpdateVariable(?:variable)?>(?!.*<\\/UpdateVariable(?:variable)?>)\\s*(.*)\\s*$',
      flags: 'gsi',
      replace: BEAUTIFY_THINKING_HTML,
      placement: 'ai',
      promptOnly: false,
      markdownOnly: true,
      runOnEdit: false,
    },
    {
      id: 'mvu-status-hide',
      name: '[不发送]隐藏状态栏标记',
      find: '<StatusPlaceHolderImpl\\/>',
      flags: 'g',
      replace: '',
      placement: 'ai',
      promptOnly: true,
      markdownOnly: false,
    },
    {
      id: 'mvu-status-bar',
      name: '[美化]MVU状态栏',
      find: '<StatusPlaceHolderImpl\\/>',
      flags: 'g',
      replace: wrapHtmlFence(statusBarHtml || defaultStatusBarHtml()),
      placement: 'ai',
      promptOnly: false,
      markdownOnly: true,
      runOnEdit: true,
    },
  ];
}


function parseYamlSimple(text) {
  const cleaned = String(text || '').replace(/```ya?ml\s*/gi, '').replace(/```\s*$/g, '').trim();
  if (!cleaned) return null;
  const lines = cleaned.split('\n');
  const root = {};
  const stack = [{ indent: -1, node: root, parentNode: null, key: null }];
  function parseScalar(str) {
    if (str === '') return {};
    if (str === 'true' || str === 'false') return str === 'true';
    if (/^-?\d+(\.\d+)?$/.test(str) && !/^-?0\d/.test(str)) return Number(str);
    if (str === '{}') return {};
    if (str === '[]') return [];
    if (str.charAt(0) === '{' || str.charAt(0) === '[') {
      try { return JSON.parse(str); } catch (_) { /* ignore */ }
    }
    if (str === 'null' || str === '~') return null;
    return str.replace(/^['"]|['"]$/g, '');
  }
  function parseInlineObj(str) {
    const colonIdx = str.indexOf(':');
    if (colonIdx < 0 || str.charAt(0) === '"' || str.charAt(0) === "'") return parseScalar(str);
    const key = str.slice(0, colonIdx).trim().replace(/^['"]|['"]$/g, '');
    const valStr = str.slice(colonIdx + 1).trim();
    const obj = {};
    obj[key] = parseScalar(valStr);
    return obj;
  }
  for (let i = 0; i < lines.length; i += 1) {
    const raw = lines[i];
    if (!raw.trim() || raw.trim().indexOf('#') === 0) continue;
    let indent = 0;
    while (indent < raw.length && (raw[indent] === ' ' || raw[indent] === '\t')) indent += raw[indent] === '\t' ? 2 : 1;
    const content = raw.slice(indent).trim();
    while (stack.length > 1 && stack[stack.length - 1].indent >= indent) stack.pop();
    const top = stack[stack.length - 1];
    if (content.charAt(0) === '-') {
      const itemStr = content.slice(1).trim();
      const itemVal = parseInlineObj(itemStr);
      if (top.key !== null && top.parentNode) {
        if (!Array.isArray(top.parentNode[top.key])) top.parentNode[top.key] = [];
        top.parentNode[top.key].push(itemVal);
        if (itemVal && typeof itemVal === 'object' && !Array.isArray(itemVal)) {
          stack.push({ indent, node: itemVal, parentNode: top.parentNode[top.key], key: top.parentNode[top.key].length - 1 });
        }
      }
      continue;
    }
    const colonIdx = content.indexOf(':');
    if (colonIdx < 0) continue;
    const key = content.slice(0, colonIdx).trim().replace(/^['"]|['"]$/g, '');
    const valStr = content.slice(colonIdx + 1).trim();
    if (valStr === '') {
      top.node[key] = {};
      stack.push({ indent, node: top.node[key], parentNode: top.node, key });
    } else {
      top.node[key] = parseScalar(valStr);
    }
  }
  return root;
}

function normalizeTupleValues(obj) {
  if (Array.isArray(obj)) {
    if (obj.length >= 1) return normalizeTupleValues(obj[0]);
    return null;
  }
  if (obj && typeof obj === 'object') {
    const result = {};
    Object.keys(obj).forEach((k) => {
      const v = normalizeTupleValues(obj[k]);
      if (v !== null && v !== undefined) result[k] = v;
    });
    return result;
  }
  return obj;
}

function stripStatDataRoot(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return obj;
  const keys = Object.keys(obj);
  if (keys.length === 1 && keys[0] === 'stat_data') {
    const inner = obj.stat_data;
    if (inner && typeof inner === 'object' && !Array.isArray(inner)) return stripStatDataRoot(inner);
  }
  const result = {};
  for (let i = 0; i < keys.length; i += 1) {
    const k = keys[i];
    const v = obj[k];
    result[k] = v && typeof v === 'object' && !Array.isArray(v) ? stripStatDataRoot(v) : v;
  }
  return result;
}

export function parseInitVar(text) {
  if (!text || !String(text).trim()) return null;
  const cleaned = String(text).replace(/```ya?ml\s*/gi, '').replace(/```json\s*/gi, '').replace(/```\s*$/g, '').trim();
  if (cleaned.charAt(0) === '{') {
    try { return normalizeTupleValues(stripStatDataRoot(JSON.parse(cleaned))); } catch (_) { /* ignore */ }
  }
  return stripStatDataRoot(parseYamlSimple(text));
}

/** 从 InitVar 的顶层键提取角色名，跳过世界/系统/下划线/美元/纯 ASCII 分类键 */
export function charNamesFromInitVar(content) {
  const parsed = parseInitVar(content);
  if (!parsed || typeof parsed !== 'object') return [];
  const names = [];
  Object.keys(parsed).forEach((nm) => {
    if (nm === '世界' || nm === '系统' || nm.charAt(0) === '_' || nm.charAt(0) === '$') return;
    if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(nm)) return;
    names.push(nm);
  });
  return names.slice(0, 5);
}

/** 变量结构脚本：从 [InitVar] 实际内容递归生成 zod 4 Schema（原版 v329 同款） */
export const MVU_SCHEMA_SCRIPT_NAME = '变量结构';
export const MVU_SCHEMA_SCRIPT_ID = 'mvu-schema';
export const MVU_RUNTIME_SCRIPT_NAME = 'MVU';
export const MVU_RUNTIME_SCRIPT_ID = '961f366d-e403-45c2-8155-3d14ec86de53';
export const MVU_RUNTIME_BUNDLE = "import'https://testingcf.jsdelivr.net/gh/MagicalAstrogy/MagVarUpdate/artifact/bundle.js';";
export const MVU_RUNTIME_BUTTON = {
  enabled: true,
  buttons: [
    { name: '重新处理变量', visible: false },
    { name: '重新读取初始变量', visible: false },
    { name: '快照楼层', visible: false },
    { name: '重演楼层', visible: false },
    { name: '重试额外模型解析', visible: false },
    { name: '清除旧楼层变量', visible: false },
  ],
};

export function buildMvuSchemaScript(initVarContent, charNames) {
  const HEADER = "import { registerMvuSchema } from 'https://testingcf.jsdelivr.net/gh/StageDog/tavern_resource/dist/util/mvu_zod.js';\n\nexport const Schema = z.object({";
  function escapeKey(key) {
    if (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(key) || /^[\u4e00-\u9fff\w]+$/.test(key)) return key;
    return "'" + String(key).replace(/'/g, "\\'") + "'";
  }
  function genValueZod(val) {
    if (val === null || val === undefined) return 'z.string().nullable().prefault(null)';
    if (typeof val === 'boolean') return 'z.boolean()';
    if (typeof val === 'number') return 'z.coerce.number()';
    if (typeof val === 'string') return 'z.string()';
    if (Array.isArray(val)) {
      let itemType = 'z.string()';
      if (val.length > 0) {
        if (typeof val[0] === 'number') itemType = 'z.coerce.number()';
        else if (typeof val[0] === 'boolean') itemType = 'z.boolean()';
        else if (val[0] && typeof val[0] === 'object' && !Array.isArray(val[0])) {
          itemType = 'z.object({\n' + genObjectLines(val[0], 4) + '\n    })';
        }
      }
      return 'z.array(' + itemType + ')';
    }
    return 'z.string()';
  }
  function genObjectLines(obj, indent) {
    const padStr = new Array(indent + 1).join(' ');
    let lines = [];
    const keys = Object.keys(obj);
    keys.forEach((key, i) => {
      const val = obj[key];
      const comma = i < keys.length - 1 ? ',' : '';
      if (val !== null && val !== undefined && typeof val === 'object' && !Array.isArray(val)) {
        if (Object.keys(val).length === 0) {
          lines.push(padStr + escapeKey(key) + ': z.record(z.string(), z.string()).prefault({})' + comma);
        } else {
          lines.push(padStr + escapeKey(key) + ': z.object({');
          lines = lines.concat(genObjectLines(val, indent + 2));
          lines.push(padStr + '})' + comma);
        }
      } else {
        lines.push(padStr + escapeKey(key) + ': ' + genValueZod(val) + comma);
      }
    });
    return lines;
  }

  let parsed = parseInitVar(initVarContent);
  if (!parsed || typeof parsed !== 'object' || Object.keys(parsed).length === 0) {
    parsed = { '世界': { '当前日期': '', '当前时间': '' } };
  }
  if (!Object.keys(parsed).length && charNames && charNames.length) {
    parsed = {};
    charNames.forEach((name) => {
      parsed[name] = { 好感度: 0, 心情: '', 物品: [], 衣着: { 上衣: '', 下装: '' }, _关系阶段: '' };
    });
  }
  const bodyStr = genObjectLines(parsed, 2).join('\n');
  const FOOTER = '});\n\n$(() => {\n  registerMvuSchema(Schema);\n});';
  return HEADER + '\n' + bodyStr + '\n' + FOOTER;
}

/** 从卡里猜角色名：InitVar 顶层键 > 卡名 */
export function guessCharNames(state) {
  const names = [];
  const draftName = (state.draft && state.draft.name) || state.charName || '';
  if (draftName) names.push(draftName);
  const initVar = (state.scripts || []).find((s) => /initvar/i.test(s.name || ''));
  if (initVar) {
    String(initVar.content || '').split('\n').forEach((line) => {
      if (/^[^\s:#]+:\s*$/.test(line)) {
        const n = line.replace(/:$/, '').trim();
        if (n && n !== '世界' && !n.startsWith('_') && !n.startsWith('$')) names.push(n);
      }
    });
  }
  return [...new Set(names)].slice(0, 3);
}
