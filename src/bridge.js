/**
 * 原脚本 ↔ 真正 Agent 的执行桥
 *
 * 只接管“资产写入”这一段：原脚本仍负责解析操作块、渲染、存档、酒馆卡数据；
 * 写世界书 / 脚本 / 正则 / 字段的实际执行交给现有 Agent 资源层（先读后改、版本戳、行级编辑）。
 */
import { executeOp, resolveBookName, readBook, writeBook } from './resources.js';
import { getCtx } from './st.js';

const ASSET_FIELDS = [
  'keys', 'secondary_keys', 'secondary', 'selectiveLogic', 'constant', 'selective', 'depth', 'cooldown', 'sticky', 'delay',
  'vectorized', 'prevent_recursion', 'exclude_recursion', 'delay_until_recursion', 'use_regex',
  'probability', 'group', 'order', 'insertion_order', 'position', 'useProbability', 'scan_depth',
  'match_whole_words', 'enabled', 'group_weight', 'role', 'case_sensitive', 'use_group_scoring',
  'group_override', 'ignore_budget', 'addMemo', 'outlet_name', 'automation_id', 'triggers',
  'match_persona_description', 'match_character_description', 'match_character_personality',
  'match_character_depth_prompt', 'match_scenario', 'match_creator_notes',
  'findRegex', 'replaceString', 'find', 'replace', 'flags', 'markdownOnly', 'promptOnly', 'runOnEdit',
  'minDepth', 'maxDepth', 'trimStrings', 'id', 'info', 'data', 'button',
];

function toFields(op, parser) {
  const fields = {};
  for (const k of ASSET_FIELDS) {
    if (op[k] !== undefined) fields[k] = op[k];
  }
  if (parser && typeof parser === 'function') {
    try { Object.assign(fields, parser(String(op.content || '')) || {}); } catch (_) { /* ignore */ }
  }
  if (op.content !== undefined) fields.content = String(op.content || '');
  return fields;
}

function scriptList(cd, state) {
  if (!Array.isArray(state.scripts)) state.scripts = [];
  return state.scripts;
}

function regexList(cd, state) {
  if (!Array.isArray(state.regexes)) state.regexes = [];
  return state.regexes;
}

function extractScripts(cd) {
  const ext = (cd.extensions && cd.extensions.tavern_helper && cd.extensions.tavern_helper.scripts) || [];
  return Array.isArray(ext) ? ext.map((x) => ({
    name: x.name || x.id || '',
    content: x.content || '',
    id: x.id,
    info: x.info,
    enabled: x.enabled,
    data: x.data,
    button: x.button,
    updatedAt: x.updatedAt || Date.now(),
  })).filter((x) => x.name) : [];
}

function extractRegexes(cd) {
  return Array.isArray(cd.extensions && cd.extensions.regex_scripts) ? cd.extensions.regex_scripts.slice() : [];
}

function makeState(cd) {
  const ctx = getCtx();
  const ch = (ctx && ctx.characters && ctx.characters[ctx.characterId]) || null;
  const state = {
    draft: cd,
    scripts: extractScripts(cd),
    regexes: extractRegexes(cd),
    vars: {},
    bookName: resolveBookName({ draft: cd, settings: {}, charName: (ch && ch.name) || '' }),
    settings: { regexScope: 'character', scriptScope: 'character' },
    avatar: (ch && ch.avatar) || '',
    charName: (ch && ch.name) || '',
    session: {},
  };
  return state;
}

function syncStateToCard(cd, state) {
  if (!cd.extensions) cd.extensions = {};
  if (state.scripts && state.scripts.length) {
    if (!cd.extensions.tavern_helper) cd.extensions.tavern_helper = {};
    cd.extensions.tavern_helper.scripts = state.scripts.map((s) => ({
      id: s.id || ('script-' + String(s.name || '').replace(/[^\w\u4e00-\u9fa5-]+/g, '-')),
      name: s.name,
      content: s.content,
      info: s.info || '',
      enabled: s.enabled !== false,
      data: s.data,
      button: s.button,
    }));
  } else if (cd.extensions.tavern_helper) {
    cd.extensions.tavern_helper.scripts = [];
  }
  if (state.regexes) cd.extensions.regex_scripts = state.regexes;
}

async function syncWorldBook(cd, state) {
  const name = state.bookName || resolveBookName({ draft: cd, settings: {}, charName: state.charName });
  try {
    const data = await readBook(name);
    const entries = data && data.entries ? data.entries : {};
    cd.character_book = cd.character_book || { entries: [] };
    cd.character_book.entries = Object.keys(entries)
      .sort((a, b) => Number(a) - Number(b))
      .map((uid) => Object.assign({ uid: Number(uid) }, entries[uid]));
    cd.world = name;
  } catch (_) { /* 世界书还没建立时忽略 */ }
}

function bump(changeLog, kind, prev) {
  if (!changeLog) return;
  if (kind === 'add' || kind === 'insert') changeLog.added = (changeLog.added || 0) + 1;
  else if (kind === 'update') changeLog.updated = (changeLog.updated || 0) + 1;
  else if (kind === 'delete') changeLog.deleted = (changeLog.deleted || 0) + 1;
  else if (kind === 'rename') changeLog.renamed = (changeLog.renamed || 0) + 1;
  else if (kind === 'field') changeLog.fieldUpdates = (changeLog.fieldUpdates || 0) + 1;
}

function fail(changeLog, msg) {
  if (!changeLog) return;
  changeLog._opErrors = changeLog._opErrors || [];
  changeLog._opErrors.push(msg);
}

function opKind(op, kind) {
  if (kind && kind !== 'delete' && kind !== 'set' && kind !== 'rename') return kind;
  const key = String(op.key || '');
  if (/^script:/i.test(key)) return 'script';
  if (/^regex:/i.test(key)) return 'regex';
  return 'worldinfo';
}

function opName(op) {
  return String(op.key || '').replace(/^(script|regex):\s*/i, '').trim() || String(op.key || '').trim();
}

async function setField(cd, op, changeLog) {
  const field = String(op.key || '').trim();
  if (!field) { fail(changeLog, 'SET 缺少字段名'); return false; }
  cd[field] = String(op.content || '');
  bump(changeLog, 'field');
  return true;
}

async function renameEntry(cd, op, state, changeLog) {
  const oldKey = String(op.oldKey || '').trim();
  const newKey = String(op.newKey || '').trim();
  if (!oldKey || !newKey) { fail(changeLog, 'RENAME 缺少旧名或新名'); return false; }
  if (/^script:/i.test(oldKey) || /^script:/i.test(newKey)) {
    const oldName = oldKey.replace(/^script:\s*/i, '');
    const newName = newKey.replace(/^script:\s*/i, '');
    const hit = (state.scripts || []).find((s) => s.name === oldName);
    if (!hit) { fail(changeLog, '找不到脚本「' + oldName + '」'); return false; }
    hit.name = newName;
    bump(changeLog, 'rename');
    return true;
  }
  const book = state.bookName;
  const before = await readBook(book);
  const entries = Object.assign({}, before.entries || {});
  const key = Object.keys(entries).find((uid) => String(entries[uid].comment || '').trim() === oldKey);
  if (!key) { fail(changeLog, '找不到条目「' + oldKey + '」'); return false; }
  entries[key] = Object.assign({}, entries[key], { comment: newKey });
  await writeBook(book, { entries });
  bump(changeLog, 'rename');
  return true;
}

function aggregate(changeLog, result, kind) {
  if (!changeLog) return;
  if (result && result.ok) {
    if (String(result.message || '').indexOf('已更新') >= 0) bump(changeLog, 'update');
    else if (String(result.message || '').indexOf('已删除') >= 0) bump(changeLog, 'delete');
    else if (String(result.message || '').indexOf('已新建') >= 0 || String(result.message || '').indexOf('已写入') >= 0) bump(changeLog, 'add');
    else bump(changeLog, 'update');
  } else {
    bump(changeLog, kind || 'update');
  }
}

function cleanName(v) {
  return String(v || '').replace(/^(script|regex):\s*/i, '').replace(/[\s]*[）)\]\]}》、.。]+$/g, '').trim();
}

function lineBlock(text, from, to, maxLines) {
  const lines = String(text || '').split('\n');
  const total = lines.length;
  let a = Math.max(1, parseInt(from || 1, 10) || 1);
  let b = Math.min(total, parseInt(to || 0, 10) || (a + (maxLines || 60) - 1));
  if (b < a) b = a;
  if (b - a + 1 > (maxLines || 60)) b = a + (maxLines || 60) - 1;
  const out = [];
  for (let i = a; i <= b; i++) out.push(String(i).padStart(4, ' ') + ' | ' + lines[i - 1]);
  return { from: a, to: b, total, text: out.join('\n'), truncated: b < total };
}

function findScript(cd, name) {
  const scripts = (cd.extensions && cd.extensions.tavern_helper && cd.extensions.tavern_helper.scripts) || [];
  const low = String(name || '').toLowerCase();
  return scripts.find((s) => String(s.name || '').toLowerCase() === low || String(s.id || '') === name) || null;
}

function findRegex(cd, name) {
  const arr = (cd.extensions && cd.extensions.regex_scripts) || [];
  const low = String(name || '').toLowerCase();
  return arr.find((r) => String(r.scriptName || r.name || '').toLowerCase() === low || String(r.id || '') === name) || null;
}

const FIXED_SCRIPT_IDS = { '961f366d-e403-45c2-8155-3d14ec86de53': 'MVU (bundle.js)' };
const FIXED_REGEX_IDS = {
  'd668c8a6-fa6a-444d-a5d6-8f68b73a3c36': '仅格式思维链',
  '5bb4b588-23ca-4564-8df5-882104eff764': '只发送最新2楼的变量更新',
  '6fb572ae-a9ea-436d-9779-ad100f1ff7f5': '[美化]变量完成',
  'bf1b7441-5cf1-426d-bd6c-911332be9923': '[美化]变量更新中',
  'mvu-status-hide': '[不发送]隐藏状态栏标记',
};

function isFixedScript(s) {
  if (!s) return false;
  if (s.id && FIXED_SCRIPT_IDS[s.id]) return true;
  const c = String(s.content || '');
  return c.indexOf('MagVarUpdate') >= 0 || c.indexOf('bundle.js') >= 0;
}

function isFixedRegex(r) {
  if (!r) return false;
  if (r.id && FIXED_REGEX_IDS[r.id]) return true;
  const find = String(r.findRegex || '');
  if (find.indexOf('Analysis') >= 0 && r.promptOnly) return true;
  if (find.indexOf('UpdateVariable') >= 0 && r.promptOnly) return true;
  if (find.indexOf('UpdateVariable') >= 0 && r.markdownOnly && !r.promptOnly) return true;
  if (find.indexOf('StatusPlaceHolderImpl') >= 0 && r.promptOnly && !r.markdownOnly) return true;
  return false;
}

function findEntry(cd, name) {
  const entries = (cd.character_book && cd.character_book.entries) || [];
  return entries.find((e) => String(e.comment || e.name || '').trim() === String(name || '').trim()) || null;
}

function readTarget(cd, kind, name, content, changeLog) {
  const meta = parseMeta(content);
  const lines = meta.lines;
  let text = '';
  let label = name;
  if (kind === 'script') {
    const s = findScript(cd, name);
    if (!s) { fail(changeLog, '⟦' + name + '⟧ 查看失败——目标脚本不存在（请核对脚本名）'); return true; }
    text = s.content || '';
    label = s.name || name;
  } else if (kind === 'regex') {
    const rx = findRegex(cd, name);
    if (!rx) { fail(changeLog, '⟦' + name + '⟧ 查看失败——目标正则不存在（请从上方「当前已有正则脚本」复制精确名称）'); return true; }
    const fld = meta.field || 'replaceString';
    text = String(rx[fld] || '');
    label = (rx.scriptName || rx.name || name) + '.' + fld;
  } else {
    const e = findEntry(cd, name);
    if (!e) { fail(changeLog, '⟦' + name + '⟧ 查看失败——目标条目不存在'); return true; }
    text = e.content || '';
  }
  const rd = lineBlock(text, lines && lines[0], lines && lines[1], lines && lines[1] ? Math.min(500, Math.max(1, lines[1] - lines[0] + 1)) : 60);
  changeLog._readResults = changeLog._readResults || [];
  changeLog._readResults.push('⟦' + label + '⟧ 第' + rd.from + '-' + rd.to + '行 / 共' + rd.total + '行' + (rd.truncated ? '（已截断）' : '') + '：\n' + rd.text);
  changeLog._readOnlyActions = true;
  return true;
}

function searchCard(cd, kw, changeLog) {
  const q = String(kw || '').trim();
  if (!q) { fail(changeLog, '⟦search⟧ 搜索失败——缺关键词：格式为 `_action: search` + 下一行 `_search: 要找的词`'); return true; }
  const hits = [];
  const pushHit = (name, text) => {
    String(text || '').split('\n').forEach((ln, i) => {
      if (ln.toLowerCase().indexOf(q.toLowerCase()) >= 0) hits.push('  ' + name + ':' + (i + 1) + '  ' + ln.trim().slice(0, 160));
    });
  };
  ((cd.extensions && cd.extensions.tavern_helper && cd.extensions.tavern_helper.scripts) || []).forEach((s) => pushHit('script:' + (s.name || s.id), s.content));
  ((cd.extensions && cd.extensions.regex_scripts) || []).forEach((r) => { pushHit('regex:' + (r.scriptName || r.name), r.findRegex); pushHit('regex:' + (r.scriptName || r.name) + '.replaceString', r.replaceString); });
  ((cd.character_book && cd.character_book.entries) || []).forEach((e) => pushHit('条目:' + (e.comment || e.name), e.content));
  changeLog._searchResults = changeLog._searchResults || [];
  changeLog._searchResults.push('关键词「' + q + '」命中 ' + hits.length + ' 处' + (hits.length >= 30 ? '（已达上限30，可能还有更多）' : '') + '：\n' +
    (hits.length ? hits.slice(0, 30).join('\n') : '（无命中——换个关键词或先 `_action: read` 看看目标）'));
  changeLog._readOnlyActions = true;
  return true;
}

function parseMeta(content) {
  const raw = String(content || '');
  const act = raw.match(/^_action:\s*(read|search|replace|delete|insert|insert_before|append)\b/im);
  const lines = raw.match(/^_lines:\s*(\d+)(?:\s*[-~]\s*(\d+))?\b/im);
  const find = raw.match(/^_find:\s*(.+)$/im);
  const search = raw.match(/^_search:\s*(.+)$/im) || raw.match(/^_query:\s*(.+)$/im) || raw.match(/^_keyword:\s*(.+)$/im);
  const field = raw.match(/^_field:\s*([A-Za-z_]+)$/im);
  const pos = raw.match(/^_position:\s*(before|after)\b/im);
  const body = raw
    .replace(/^_action:\s*[a-z_]+\s*[\r\n]*/gim, '')
    .replace(/^_field:\s*[A-Za-z_]+\s*[\r\n]*/gim, '')
    .replace(/^_lines:\s*\d+(?:\s*[-~]\s*\d+)?\s*[\r\n]*/gim, '')
    .replace(/^_find:\s*.+[\r\n]*/gim, '')
    .replace(/^_position:\s*(?:before|after)\b\s*[\r\n]*/gim, '')
    .trim();
  return { action: act ? act[1].toLowerCase() : '', lines: lines ? [Number(lines[1]), Number(lines[2] || lines[1])] : null, find: find ? find[1].trim() : '', search: search ? search[1].trim() : '', field: field ? field[1] : '', position: pos ? pos[1].toLowerCase() : 'before', body };
}

function spliceByLines(text, range, replacement, mode, after) {
  const lines = String(text || '').split('\n');
  let a = Math.max(1, range[0]);
  let b = Math.min(lines.length, range[1]);
  if (mode === 'delete') return lines.slice(0, a - 1).concat(lines.slice(b)).join('\n');
  if (mode === 'append') return String(text || '').replace(/\s+$/, '') + '\n' + replacement;
  if (mode === 'insert' && after) return lines.slice(0, b).concat(String(replacement).split('\n')).concat(lines.slice(b)).join('\n');
  return lines.slice(0, a - 1).concat(String(replacement).split('\n')).concat(lines.slice(b)).join('\n');
}

function editText(text, meta, kindLabel, name, changeLog) {
  const oldText = String(text || '');
  let next = null;
  if (meta.action === 'append') next = oldText.replace(/\s+$/, '') + '\n' + meta.body;
  else if (meta.lines) {
    next = spliceByLines(oldText, meta.lines, meta.body, meta.action, meta.position === 'after');
  } else if (meta.find) {
    const idx = oldText.indexOf(meta.find);
    if (idx < 0) throw new Error('定位未命中：_find 片段在「' + name + '」里找不到');
    if (meta.action === 'delete') next = oldText.slice(0, idx) + oldText.slice(idx + meta.find.length);
    else if (meta.action === 'insert') next = oldText.slice(0, idx) + meta.find + '\n' + meta.body + oldText.slice(idx + meta.find.length);
    else if (meta.action === 'insert_before') next = oldText.slice(0, idx) + meta.body + '\n' + meta.find + oldText.slice(idx + meta.find.length);
    else next = oldText.slice(0, idx) + meta.body + oldText.slice(idx + meta.find.length);
  } else if (/\n\s*---\s*\n/.test('\n' + meta.body + '\n')) {
    const parts = ('\n' + meta.body + '\n').split(/\n\s*---\s*\n/);
    const oldPart = parts[0].replace(/^\n/, '').replace(/\n$/, '');
    const newPart = parts.slice(1).join('\n---\n').replace(/^\n/, '').replace(/\n$/, '');
    const idx = oldText.indexOf(oldPart);
    if (idx < 0) throw new Error('定位未命中：`---` 前的旧代码段在「' + name + '」里找不到');
    if (meta.action === 'delete') next = oldText.slice(0, idx) + oldText.slice(idx + oldPart.length);
    else if (meta.action === 'insert') next = oldText.slice(0, idx) + oldPart + '\n' + newPart + oldText.slice(idx + oldPart.length);
    else if (meta.action === 'insert_before') next = oldText.slice(0, idx) + newPart + '\n' + oldPart + oldText.slice(idx + oldPart.length);
    else next = oldText.slice(0, idx) + newPart + oldText.slice(idx + oldPart.length);
  } else if (meta.action === 'replace' || meta.action === 'insert') {
    next = meta.body;
  } else {
    throw new Error(kindLabel + '行级编辑缺少 `_lines`、`_find` 或 `旧段\\n---\\n新段`');
  }
  return next;
}

async function applyLineEdit(cd, kind, name, meta, changeLog) {
  if (kind === 'script' && isFixedScript(findScript(cd, name))) {
    fail(changeLog, '⟦' + name + '⟧ 固定脚本受保护，不可修改或删除');
    return true;
  }
  if (kind === 'regex' && isFixedRegex(findRegex(cd, name))) {
    fail(changeLog, '⟦' + name + '⟧ 系统固定正则受保护，不可修改或删除');
    return true;
  }
  if (kind === 'script') {
    const s = findScript(cd, name);
    if (!s) { fail(changeLog, '⟦' + name + '⟧ 行级编辑失败——目标脚本不存在'); return true; }
    try {
      s.content = editText(s.content, meta, '脚本', name, changeLog);
      s.updatedAt = Date.now();
      bump(changeLog, 'update');
      return true;
    } catch (e) { changeLog._scriptEditFailures = changeLog._scriptEditFailures || []; changeLog._scriptEditFailures.push('⟦' + name + '⟧ ' + e.message); return true; }
  }
  if (kind === 'regex') {
    const rx = findRegex(cd, name);
    if (!rx) { fail(changeLog, '⟦' + name + '⟧ 行级编辑失败——目标正则不存在'); return true; }
    const fld = meta.field || 'replaceString';
    try {
      rx[fld] = editText(rx[fld], meta, '正则', name, changeLog);
      bump(changeLog, 'update');
      return true;
    } catch (e) { changeLog._scriptEditFailures = changeLog._scriptEditFailures || []; changeLog._scriptEditFailures.push('⟦' + name + '⟧ ' + e.message); return true; }
  }
  const e = findEntry(cd, name);
  if (!e) { fail(changeLog, '⟦' + name + '⟧ 行级编辑失败——目标条目不存在'); return true; }
  try {
    e.content = editText(e.content, meta, '条目', name, changeLog);
    bump(changeLog, 'update');
    return true;
  } catch (err) { changeLog._scriptEditFailures = changeLog._scriptEditFailures || []; changeLog._scriptEditFailures.push('⟦' + name + '⟧ ' + err.message); return true; }
}

async function applyAssetOp(op, cd, changeLog, kind, parser) {
  if (!op || !cd) return false;
  const k = opKind(op, kind);
  if (kind === 'set') return setField(cd, op, changeLog);
  if (kind === 'rename') return renameEntry(cd, op, makeState(cd), changeLog);

  const raw = String(op.content || '');
  const meta = parseMeta(raw);
  const rawName = opName(op).trim();
  let name = cleanName(rawName);
  if (k === 'script') {
    const exactScript = findScript(cd, rawName) || findScript(cd, name);
    if (exactScript) name = exactScript.name || name;
  } else if (k === 'regex') {
    const exactRegex = findRegex(cd, rawName) || findRegex(cd, name);
    if (exactRegex) name = exactRegex.scriptName || exactRegex.name || name;
  }
  if (meta.action === 'read') return readTarget(cd, k, name, raw, changeLog);
  if (meta.action === 'search') return searchCard(cd, meta.search, changeLog);
  if (['replace', 'delete', 'insert', 'insert_before', 'append'].includes(meta.action)) return applyLineEdit(cd, k, name, meta, changeLog);

  const state = makeState(cd);
  const fields = toFields(op, parser);
  if (k === 'regex') {
    if (fields.findRegex && !fields.find) fields.find = fields.findRegex;
    if (fields.replaceString !== undefined && fields.replace === undefined) fields.replace = fields.replaceString;
    if (fields.disabled !== undefined && fields.enabled === undefined) fields.enabled = fields.disabled !== true;
  }
  if (k === 'regex' && raw && !fields.findRegex && !fields.find) {
    fail(changeLog, '正则「' + name + '」没有解析到 findRegex，未写入');
    return false;
  }
  const action = String(op.action || 'upsert').toLowerCase();
  if (k === 'script' && isFixedScript(findScript(cd, name))) {
    fail(changeLog, '⟦' + name + '⟧ 固定脚本受保护，不可修改或删除');
    return false;
  }
  if (k === 'regex' && isFixedRegex(findRegex(cd, name))) {
    fail(changeLog, '⟦' + name + '⟧ 系统固定正则受保护，不可修改或删除');
    return false;
  }
  const modelOp = { action: action === 'delete' ? 'delete' : (action === 'update' ? 'update' : 'upsert'), kind: k, name, fields };
  try {
    const result = await executeOp(modelOp, state);
    aggregate(changeLog, result, action === 'delete' ? 'delete' : 'update');
    syncStateToCard(cd, state);
    if (k === 'worldinfo') await syncWorldBook(cd, state);
    return true;
  } catch (err) {
    fail(changeLog, '【' + (k === 'worldinfo' ? '世界书' : k === 'script' ? '脚本' : '正则') + '写入失败】' + (err && err.message ? err.message : err));
    return false;
  }
}

export function installBridge() {
  window.__cwAgentBridge = window.__cwAgentBridge || {};
  window.__cwAgentBridge.applyAssetOp = applyAssetOp;
  window.__cwAgentBridge.version = 'agent-bridge-1';
  window.__cwAgentBridge.report = () => ({
    kind: 'agent',
    resources: true,
    worldbook: true,
    character: !!getCtx(),
  });
  return window.__cwAgentBridge;
}

export default installBridge;
