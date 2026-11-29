/**
 * ::: 操作块解析（写卡器唯一交付协议）
 *
 * 规范写法：
 *   ::: upsert worldinfo:世界规则
 *   keys: 魔法, 元素
 *   content: |
 *     正文……
 *
 *   ::: upsert regex:隐藏思考
 *   find: <think[\s\S]*?</think>
 *   replace:
 *
 *   ::: upsert character:首条消息
 *   content: |
 *     *她抬眼，把杯子推过来。*
 *
 *   ::: delete worldinfo:旧条目
 *
 * 兼容：散装 ```javascript 代码块不会被当脚本执行，只提示用户改格式。
 */

const HEAD = /^\s*:::\s*(upsert|create|add|set|update|write|delete|patch|remove|read|search|replace|insert|append|str_replace|edit|plan|todo|ask|创建|新建|添加|更新|修改|删除|写入|计划|待办|询问)(?:\s+([A-Za-z_\u4e00-\u9fff]+))?(?:\s*[:：]\s*|\s+)?(.*?)\s*$/;
const BARE_HEAD = /^\s*:::\s*(character|char|card|worldinfo|world|wi|lore|regex|script|vars|mvu|goal|plan|todo|ask|avatar|角色|人物|世界书|正则|脚本|变量|头像|计划|待办|提问)\s*(?:[:：]\s*|\s+)?(.*?)\s*$/;

export const KIND_ALIAS = {
  char: 'character', card: 'character', character: 'character', 角色: 'character', 人物: 'character',
  wi: 'worldinfo', world: 'worldinfo', lore: 'worldinfo', worldinfo: 'worldinfo', 世界书: 'worldinfo',
  regex: 'regex', regexp: 'regex', regex_script: 'regex', 正则: 'regex',
  script: 'script', scripts: 'script', js: 'script', 脚本: 'script',
  vars: 'vars', variable: 'vars', mvu: 'vars', 变量: 'vars',
  goal: 'goal', objective: 'goal',
  plan: 'plan', 计划: 'plan',
  todo: 'todo', task: 'todo', 待办: 'todo',
  ask: 'ask', ask_user: 'ask', question: 'ask', 提问: 'ask',
  avatar: 'avatar', 头像: 'avatar', visual: 'avatar', image: 'avatar', avatar_prompt: 'avatar',
};

export const KINDS = ['character', 'worldinfo', 'regex', 'script', 'vars', 'avatar', 'goal', 'plan', 'todo', 'ask'];

const FIELD_ALIAS = {
  key: 'keys', keyword: 'keys', keywords: 'keys', triggers: 'keys', 触发词: 'keys',
  body: 'content', text: 'content', 正文: 'content', 内容: 'content',
  pattern: 'find', 查找: 'find', 正则: 'find',
  to: 'replace', 替换: 'replace', 替换为: 'replace',
  flag: 'flags',
  pos: 'position', 位置: 'position',
  seq: 'order', 顺序: 'order',
  depth_scan: 'scanDepth',
  lines: '_lines', 行: '_lines', 行号: '_lines',
  version: '_version', 版本: '_version',
  search: '_search', 搜索: '_search',
  action: '_action', 动作: '_action',
  status: '_status', 状态: '_status',
  question: '_question', 问题: '_question',
  options: '_options', 选项: '_options',
  task: '_task', 任务: '_task',
};

function dedent(lines) {
  const nonEmpty = lines.filter((l) => l.trim() !== '');
  if (!nonEmpty.length) return '';
  const min = Math.min(...nonEmpty.map((l) => (l.match(/^[ \t]*/) || [''])[0].length));
  return lines.map((l) => (l.trim() === '' ? '' : l.slice(min))).join('\n');
}

const FIELD_KEYS = new Set(Object.keys(FIELD_ALIAS).concat([
  'name', 'content', 'keys', 'keys2', 'secondary', 'find', 'replace', 'flags', 'placement',
  'position', 'order', 'constant', 'depth', 'probability', 'role', 'enabled', 'comment',
  'scriptName', 'script_name', 'markdownOnly', 'promptOnly', 'runOnEdit', 'minDepth', 'maxDepth',
  'value', 'id', 'avatar', 'tags', 'world', 'title', 'body', 'text', 'pattern', 'trigger',
  '_find', '_anchor', '_stamp', '_replace_all', '_objective', '_max_rounds', '_update', '_blocked_code', '_blocked_message',
  'description', 'personality', 'scenario', 'first_mes', 'mes_example', 'creator_notes',
  'system_prompt', 'post_history_instructions', 'alternate_greetings', 'character_version',
  '描述', '性格', '场景', '首条消息', '对话示例', '作者注释', '系统提示', '标签', '卡名',
]));

function looksLikeField(line) {
  const m = String(line || '').match(/^\s*([A-Za-z_\u4e00-\u9fff][\w\u4e00-\u9fff-]*)\s*[:：]\s*/);
  if (!m) return false;
  return FIELD_KEYS.has(m[1].toLowerCase()) || FIELD_KEYS.has(m[1]);
}

function parseFields(lines) {
  const fields = {};
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i += 1; continue; }
    const m = line.match(/^\s*([A-Za-z_\u4e00-\u9fff][\w\u4e00-\u9fff-]*)\s*[:：]\s*(.*)$/);
    if (!m) { i += 1; continue; }
    const key = (FIELD_ALIAS[m[1].toLowerCase()] || m[1].toLowerCase());
    const inline = m[2];
    if (inline.trim() === '' || /^\|[-+]?$/.test(inline.trim())) {
      // 块式取值：兼容缩进块、无缩进正文、YAML 的 | / |- 写法
      const block = [];
      i += 1;
      while (i < lines.length) {
        const cur = lines[i];
        if (cur.trim() === '') { block.push(''); i += 1; continue; }
        if (/^\s*:::/.test(cur)) break;
        if (/^#{2,}\s*(完成|done)(\s|$)/i.test(cur.trim()) && block.some((x) => x.trim())) break;
        if (block.some((x) => x.trim()) && looksLikeField(cur)) break;
        block.push(cur);
        i += 1;
      }
      while (block.length && block[block.length - 1].trim() === '') block.pop();
      fields[key] = dedent(block);
      continue;
    }
    fields[key] = inline.trim();
    i += 1;
  }
  return fields;
}

function normalizeAction(action) {
  if (action === 'str_replace') return 'replace';
  if (action === 'edit') return 'replace';
  if (['create', 'add', 'set', 'update', 'write', '创建', '新建', '添加', '更新', '修改', '写入'].includes(action)) return 'upsert';
  if (['remove', '删除'].includes(action)) return 'delete';
  if (action === '计划') return 'plan';
  if (action === '待办') return 'todo';
  if (action === '询问') return 'ask';
  return action;
}

export function parseOps(rawText) {
  let text = String(rawText || '').replace(/\r\n?/g, '\n');
  text = text.replace(
    /^(\s*:::\s*)(创建|新建|添加|更新|修改|删除|写入)(角色|人物|世界书|正则|脚本|变量|头像|计划|待办|提问)/gm,
    '$1$2 $3',
  );
  const lines = text.split('\n');
  const ops = [];
  let current = null;

  for (let i = 0; i < lines.length; i += 1) {
    const m = lines[i].match(HEAD);
    const bare = m ? null : lines[i].match(BARE_HEAD);
    if (m || bare) {
      if (current) ops.push(finalize(current));
      if (bare) {
        const kindRaw = String(bare[1]).toLowerCase();
        current = {
          action: 'upsert',
          kind: KIND_ALIAS[kindRaw] || kindRaw,
          name: String(bare[2] || '').trim(),
          body: [],
          line: i + 1,
        };
      } else {
        const kindRaw = String(m[2] || m[1]).toLowerCase();
        current = {
          action: normalizeAction(m[1].toLowerCase()),
          kind: KIND_ALIAS[kindRaw] || kindRaw,
          name: String(m[3] || '').trim(),
          body: [],
          line: i + 1,
        };
      }
      continue;
    }
    if (current) current.body.push(lines[i]);
  }
  if (current) ops.push(finalize(current));

  return ops.filter((op) => KINDS.includes(op.kind));
}

function finalize(op) {
  return Object.assign({}, op, { fields: parseFields(op.body) });
}

export function validateOp(op) {
  if (op.action === 'read' || op.action === 'search') {
    if (!['script', 'regex', 'worldinfo', 'character'].includes(op.kind)) {
      return { ok: false, reason: 'read/search 只支持 script / regex / worldinfo / character' };
    }
    if (op.kind !== 'character' && !op.name) return { ok: false, reason: op.action + ' 缺少目标名' };
    return { ok: true };
  }
  if (op.kind === 'plan') {
    const body = (op.body || []).filter((x) => String(x || '').trim());
    if (!op.fields || (!op.fields.content && !op.fields._task && !body.length)) return { ok: false, reason: 'plan 缺少步骤（::: plan 下面一行一步）' };
    return { ok: true };
  }
  if (op.kind === 'todo') {
    if (!op.name && !(op.fields && (op.fields._task || op.fields.content))) return { ok: false, reason: 'todo 缺少名字（写成 ::: todo:任务名）' };
    return { ok: true };
  }
  if (op.kind === 'ask') {
    if (!(op.fields && (op.fields._question || op.fields.content))) return { ok: false, reason: 'ask 缺少 _question（要问用户的话）' };
    return { ok: true };
  }
  if (['replace', 'insert', 'append'].includes(op.action)) {
    if (!['script', 'worldinfo', 'character', 'regex'].includes(op.kind)) {
      return { ok: false, reason: op.action + ' 只支持 script / worldinfo / character / regex' };
    }
    if (!op.name) return { ok: false, reason: op.action + ' 缺少目标名' };
    if (op.action === 'append') {
      if (!op.fields.content) return { ok: false, reason: 'append 缺少 content' };
      return { ok: true };
    }
    if (op.kind === 'regex' && op.action === 'replace') return { ok: false, reason: 'regex 不支持行级改，直接 upsert 整条重写' };
    if (op.action === 'replace' && !op.fields._lines && !op.fields._find && !op.fields.find) {
      return { ok: false, reason: 'replace 缺少定位：_lines（如 12-20）或 find（要替换的原文片段）至少给一个；先 read 看原文' };
    }
    if (!op.fields.content) return { ok: false, reason: op.action + ' 缺少 content' };
    return { ok: true };
  }
  if (!KINDS.includes(op.kind)) return { ok: false, reason: '未知类型 ' + op.kind + '（只支持 character / worldinfo / regex / script / vars）' };
  if (op.action !== 'delete' && !op.name) return { ok: false, reason: op.kind + ' 缺少名字（写成 ::: upsert ' + op.kind + ':名字）' };

  const f = op.fields || {};
  switch (op.kind) {
    case 'character': {
      if (op.action === 'delete') return { ok: false, reason: 'character 不支持 delete，只能改写字段' };
      const cardKeys = Object.keys(f).filter((k) => !String(k).startsWith('_'));
      if (!cardKeys.length && !op.body.some((x) => String(x || '').trim())) {
        return { ok: false, reason: 'character 缺少可写字段（content/description/personality/first_mes…）' };
      }
      return { ok: true };
    }
    case 'worldinfo': {
      if (op.action === 'delete') return { ok: true };
      if (!f.content) return { ok: false, reason: 'worldinfo 缺少 content 正文' };
      if (!f.keys) return { ok: false, reason: 'worldinfo 缺少 keys（蓝灯触发词，逗号分隔；常驻条目写 constant: true）' };
      return { ok: true };
    }
    case 'regex': {
      if (op.action === 'delete') return { ok: true };
      if (!f.find) return { ok: false, reason: 'regex 缺少 find（查找正则本体，不带首尾斜杠）' };
      return { ok: true };
    }
    case 'script': {
      if (op.action === 'delete') return { ok: true };
      if (!f.content) return { ok: false, reason: 'script 缺少 content（脚本正文）' };
      return { ok: true };
    }
    case 'goal': {
      const a = String(f._action || f.action || '').toLowerCase();
      if (!['get_goal', 'create_goal', 'update_goal'].includes(a)) {
        return { ok: false, reason: 'goal 缺少 _action（get_goal / create_goal / update_goal）' };
      }
      if (a === 'create_goal' && !f._objective) return { ok: false, reason: 'create_goal 缺少 _objective' };
      if (a === 'update_goal' && !f._update) return { ok: false, reason: 'update_goal 缺少 _update（complete|pause|resume|edit|block|clear）' };
      return { ok: true };
    }
    case 'avatar': {
      if (op.action === 'delete') return { ok: false, reason: 'avatar 不支持 delete，改成 upsert avatar:新提示词 覆盖' };
      if (!f.content && !f.value) return { ok: false, reason: 'avatar 缺少 content（英文生图提示词）' };
      return { ok: true };
    }
    case 'vars': {
      if (!f.content && !f.value) return { ok: false, reason: 'vars 缺少 content（JSON 或变量清单）' };
      return { ok: true };
    }
    default:
      return { ok: false, reason: '未处理的类型' };
  }
}

/** 把模型输出里的操作块部分摘出来，用于渲染与高亮 */
export function splitOps(text) {
  const s = String(text || '');
  const first = s.search(/^:::/m);
  if (first < 0) return { prose: s.trim(), opsText: '' };
  return { prose: s.slice(0, first).trim(), opsText: s.slice(first).trim() };
}
