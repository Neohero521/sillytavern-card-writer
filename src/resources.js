/**
 * 资源读写层：世界书 / 正则 / 角色卡 / 脚本
 * 全部走酒馆原生存储与接口，不自己维护"影子文件"。
 */
import { getCtx, getHeaders, postJson, getJson, saveSettings, uuid, toast } from './st.js';

/* ------------------------------ 世界书 ------------------------------ */

const POSITION_MAP = {
  before_char: 0, '角色定义前': 0,
  after_char: 1, '角色定义后': 1,
  before_an: 2, '作者注释前': 2,
  after_an: 3, '作者注释后': 3,
  at_depth: 4, '按深度': 4,
  before_example: 5, '示例前': 5,
  after_example: 6, '示例后': 6,
};

function toBool(v, def) {
  if (v === undefined || v === null || v === '') return def;
  if (typeof v === 'boolean') return v;
  const s = String(v).toLowerCase();
  if (['true', '1', 'yes', 'on', '是', '常驻'].includes(s)) return true;
  if (['false', '0', 'no', 'off', '否'].includes(s)) return false;
  return def;
}

function toInt(v, def) {
  const n = Number.parseInt(String(v == null ? '' : v).replace(/[^\d-]/g, ''), 10);
  return Number.isFinite(n) ? n : def;
}

function splitKeys(value) {
  return String(value || '')
    .split(/[,，、|]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function nextUid(entries) {
  let max = 0;
  Object.keys(entries || {}).forEach((k) => {
    const n = Number.parseInt(k, 10);
    if (Number.isFinite(n) && n > max) max = n;
  });
  return max + 1;
}

export async function listBooks() {
  try {
    const list = await postJson('/api/worldinfo/list', {});
    if (Array.isArray(list)) return list;
    if (list && Array.isArray(list.items)) return list.items;
  } catch (_) { /* 部分版本没有该端点 */ }
  try {
    const list = await getJson('/api/worldinfo/list');
    if (Array.isArray(list)) return list;
  } catch (_) { /* ignore */ }
  return [];
}

export async function readBook(name) {
  const data = await postJson('/api/worldinfo/get', { name });
  const entries = (data && data.entries) || {};
  return { entries };
}

export async function writeBook(name, data) {
  await postJson('/api/worldinfo/edit', { name, data: { entries: data.entries || {} } });
}

function resolveBookName(state) {
  const explicit = (state.settings && state.settings.bookName) || '';
  if (explicit) return explicit;
  const cardName = (state.draft && state.draft.name) || '';
  const charName = state.charName || '';
  return cardName || (charName ? charName + '·扩展' : '写卡器世界书');
}

function buildEntry(uid, name, fields) {
  const keys = splitKeys(fields.keys);
  const positionKey = String(fields.position || '').toLowerCase();
  const position = POSITION_MAP[positionKey] !== undefined ? POSITION_MAP[positionKey] : 0;
  return {
    uid,
    key: keys,
    keysecondary: splitKeys(fields.keys2 || fields.secondary),
    comment: name,
    content: String(fields.content || '').trim(),
    constant: toBool(fields.constant, false),
    selective: true,
    selectiveLogic: 0,
    addMemo: true,
    order: toInt(fields.order, 100),
    position,
    disable: false,
    excludeRecursion: toBool(fields.excludeRecursion, false),
    preventRecursion: toBool(fields.preventRecursion, false),
    delayUntilRecursion: false,
    probability: toInt(fields.probability, 100),
    useProbability: true,
    depth: toInt(fields.depth, 4),
    group: '',
    groupOverride: false,
    groupWeight: 100,
    scanDepth: null,
    caseSensitive: toBool(fields.caseSensitive, null),
    matchWholeWords: toBool(fields.matchWholeWords, null),
    useGroupScoring: null,
    automationId: '',
    role: null,
    sticky: 0,
    cooldown: 0,
    delay: 0,
  };
}

async function upsertWorldInfo(state, op) {
  const bookName = resolveBookName(state);
  const before = await readBook(bookName);
  const entries = Object.assign({}, before.entries);
  const target = op.name;
  const matchKey = Object.keys(entries).find((uid) => (entries[uid].comment || '').trim() === target);

  const uid = matchKey ? Number.parseInt(matchKey, 10) : nextUid(entries);
  const prevEntry = matchKey ? entries[matchKey] : null;
  const entry = buildEntry(uid, target, op.fields);
  if (prevEntry) {
    // 保留旧 uid 与已有次要字段
    entries[matchKey] = Object.assign({}, prevEntry, entry, { uid: prevEntry.uid });
  } else {
    entries[String(uid)] = entry;
  }

  await writeBook(bookName, { entries });

  return {
    ok: true,
    message: (prevEntry ? '已更新' : '已新建') + '《' + bookName + '》条目「' + target + '」',
    resource: { type: 'worldinfo', name: bookName },
    undo: async () => {
      const now = await readBook(bookName);
      const cur = Object.assign({}, now.entries);
      if (prevEntry) cur[matchKey] = prevEntry;
      else delete cur[String(uid)];
      await writeBook(bookName, { entries: cur });
    },
  };
}

async function deleteWorldInfo(state, op) {
  const bookName = resolveBookName(state);
  const before = await readBook(bookName);
  const entries = Object.assign({}, before.entries);
  const matchKey = Object.keys(entries).find((uid) => (entries[uid].comment || '').trim() === op.name);
  if (!matchKey) throw new Error('《' + bookName + '》里找不到条目「' + op.name + '」');
  const prevEntry = entries[matchKey];
  delete entries[matchKey];
  await writeBook(bookName, { entries });
  return {
    ok: true,
    message: '已删除条目「' + op.name + '」',
    undo: async () => { const now = await readBook(bookName); const cur = Object.assign({}, now.entries); cur[matchKey] = prevEntry; await writeBook(bookName, { entries: cur }); },
  };
}

/* ------------------------------- 正则 ------------------------------- */

const REGEX_PLACEMENT = { user: 1, ai: 2, command: 3, worldinfo: 5, reasoning: 6 };

export function getRegexList() {
  const ctx = getCtx();
  const ext = ctx && ctx.extensionSettings;
  if (ext && !Array.isArray(ext.regex)) {
    // 兼容尚未初始化正则扩展的情况
    if (ext.regex === undefined) ext.regex = [];
  }
  return (ext && Array.isArray(ext.regex)) ? ext.regex : [];
}

function buildFindRegex(fields) {
  const find = String(fields.find || '').trim();
  const flags = String(fields.flags || 'g').replace(/[^gimsuy]/g, '') || 'g';
  if (/^\/.*\/[a-z]*$/s.test(find)) return find;
  return '/' + find + '/' + flags;
}

function parsePlacement(fields) {
  const raw = String(fields.placement || 'ai').toLowerCase();
  if (/^\d+$/.test(raw)) return [Number.parseInt(raw, 10)];
  const parts = raw.split(/[,，|]/).map((s) => s.trim()).filter(Boolean);
  const out = parts.map((p) => (REGEX_PLACEMENT[p] || Number.parseInt(p, 10))).filter((n) => Number.isFinite(n));
  return out.length ? out : [2];
}

async function upsertRegex(state, op) {
  const ext = getCtx();
  const list = getRegexList();
  const idx = list.findIndex((r) => String(r.scriptName || '').trim() === op.name);
  const prev = idx >= 0 ? JSON.parse(JSON.stringify(list[idx])) : null;

  const item = Object.assign({
    id: prev ? prev.id : uuid(),
    scriptName: op.name,
    findRegex: buildFindRegex(op.fields),
    replaceString: String(op.fields.replace || ''),
    trimStrings: [],
    placement: parsePlacement(op.fields),
    disabled: !toBool(op.fields.enabled, true),
    markdownOnly: toBool(op.fields.markdownOnly, false),
    promptOnly: toBool(op.fields.promptOnly, false),
    runOnEdit: toBool(op.fields.runOnEdit, false),
    substituteRegex: toInt(op.fields.substituteRegex, 0),
    minDepth: null,
    maxDepth: null,
  }, prev ? { id: prev.id } : {});

  if (idx >= 0) list[idx] = item;
  else list.push(item);
  if (ext && ext.extensionSettings) saveSettings();

  return {
    ok: true,
    message: (prev ? '已更新' : '已新建') + '正则「' + op.name + '」',
    undo: async () => {
      const now = getRegexList();
      const at = now.findIndex((r) => String(r.scriptName || '').trim() === op.name);
      if (prev) { if (at >= 0) now[at] = prev; }
      else if (at >= 0) now.splice(at, 1);
      saveSettings();
    },
  };
}

async function deleteRegex(state, op) {
  const list = getRegexList();
  const idx = list.findIndex((r) => String(r.scriptName || '').trim() === op.name);
  if (idx < 0) throw new Error('找不到正则「' + op.name + '」');
  const prev = list[idx];
  const pos = idx;
  list.splice(idx, 1);
  saveSettings();
  return { ok: true, message: '已删除正则「' + op.name + '」', undo: async () => { getRegexList().splice(pos, 0, prev); saveSettings(); } };
}

/* ------------------------------ 角色卡 ------------------------------ */

const FIELD_MAP = {
  name: 'name', 名称: 'name', 卡名: 'name',
  description: 'description', 描述: 'description', 角色描述: 'description',
  personality: 'personality', 性格: 'personality', 性格摘要: 'personality',
  scenario: 'scenario', 场景: 'scenario',
  first_mes: 'first_mes', 首条消息: 'first_mes', 开场白: 'first_mes', 第一句话: 'first_mes',
  mes_example: 'mes_example', 对话示例: 'mes_example', 示例对话: 'mes_example',
  creator_notes: 'creator_notes', 作者注释: 'creator_notes', 创作者注释: 'creator_notes',
  system_prompt: 'system_prompt', 系统提示: 'system_prompt', 主提示: 'system_prompt',
  post_history_instructions: 'post_history_instructions', 越狱提示: 'post_history_instructions', 历史后指令: 'post_history_instructions',
  tags: 'tags', 标签: 'tags',
};

function resolveField(rawName) {
  const key = String(rawName || '').trim().toLowerCase();
  return FIELD_MAP[key] || FIELD_MAP[String(rawName || '').trim()] || null;
}

async function upsertCharacter(state, op) {
  const field = resolveField(op.name) || resolveField(op.fields.field);
  if (!field) throw new Error('不认识的角色卡字段「' + op.name + '」（可用：名称/描述/性格/场景/首条消息/对话示例/作者注释/系统提示/标签）');
  const content = String(op.fields.content || op.fields.value || '');
  const prev = JSON.parse(JSON.stringify(state.draft[field] === undefined ? null : state.draft[field]));

  if (field === 'tags') {
    state.draft.tags = content.split(/[,，、|]/).map((s) => s.trim()).filter(Boolean);
  } else if (toBool(op.fields.append, false) && typeof state.draft[field] === 'string') {
    state.draft[field] = (state.draft[field] + '\n' + content).trim();
  } else {
    state.draft[field] = content;
  }

  return {
    ok: true,
    message: '角色卡字段「' + op.name + '」已写入草稿（' + content.length + ' 字）',
    resource: { type: 'character', name: field },
    undo: async () => { state.draft[field] = prev; },
  };
}

export function buildCardSpec(draft) {
  const data = {
    name: draft.name || '未命名角色',
    description: draft.description || '',
    personality: draft.personality || '',
    scenario: draft.scenario || '',
    first_mes: draft.first_mes || '',
    mes_example: draft.mes_example || '',
    creator_notes: draft.creator_notes || '',
    system_prompt: draft.system_prompt || '',
    post_history_instructions: draft.post_history_instructions || '',
    alternate_greetings: draft.alternate_greetings || [],
    tags: draft.tags || [],
    creator: 'Neohero521',
    character_version: '1.0',
    extensions: Object.assign({}, draft.extensions || {}, draft.avatar_prompt ? { cw_avatar_prompt: draft.avatar_prompt } : {}),
  };
  return {
    spec: 'chara_card_v2',
    spec_version: '2.0',
    data,
    // 兼容旧字段读取
    name: data.name,
    description: data.description,
    personality: data.personality,
    scenario: data.scenario,
    first_mes: data.first_mes,
    mes_example: data.mes_example,
    creatorcomment: data.creator_notes,
  };
}

/** 直接落进酒馆角色列表：优先官方 createOrEditCharacter，退到 REST */
export async function saveCharacterToTavern(draft) {
  const spec = buildCardSpec(draft);
  const data = spec.data;
  const fn = window.createOrEditCharacter || window.createCharacter || window.createOrEditCharacterData;
  if (typeof fn === 'function') {
    try { await fn({ avatar: null, data }); return { via: 'createOrEditCharacter' }; } catch (_) { /* 试位置参数 */ }
    try { await fn(data); return { via: 'createOrEditCharacter(data)' }; } catch (_) { /* 继续兜底 */ }
  }

  try {
    const res = await fetch('/api/characters/create', {
      method: 'POST',
      headers: (getCtx() && getCtx().getRequestHeaders) ? getCtx().getRequestHeaders() : {},
      body: (() => {
        const fd = new FormData();
        fd.append('ch_name', data.name);
        fd.append('description', data.description);
        fd.append('personality', data.personality);
        fd.append('scenario', data.scenario);
        fd.append('first_mes', data.first_mes);
        fd.append('mes_example', data.mes_example);
        fd.append('creator_notes', data.creator_notes);
        fd.append('system_prompt', data.system_prompt);
        fd.append('post_history_instructions', data.post_history_instructions);
        fd.append('tags', (data.tags || []).join(','));
        return fd;
      })(),
    });
    if (!res.ok) throw new Error('characters/create ' + res.status);
    return { via: 'rest' };
  } catch (err) {
    throw new Error('自动建卡不可用（' + (err.message || err) + '），请用「导出卡 JSON」后手动导入');
  }
}

export function downloadJson(obj, filename) {
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename || 'character.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/* ------------------------------- 脚本 ------------------------------- */
/** 脚本进会话草稿，随卡一起交付；装了酒馆助手时额外尝试写进脚本库 */
/* ------------------------- 酒馆助手脚本库（JS-Slash-Runner） ------------------------- */

const SCRIPT_SCOPE_LABEL = { character: '角色脚本', preset: '预设脚本', global: '全局脚本' };

export function scriptHelperAvailable() {
  const th = window.TavernHelper;
  return !!(th && typeof th.getScriptTrees === 'function' && typeof th.replaceScriptTrees === 'function');
}

export function cloneTrees(scope) {
  try {
    return JSON.parse(JSON.stringify(window.TavernHelper.getScriptTrees({ type: scope }) || []));
  } catch (_) {
    return [];
  }
}

function findInTrees(trees, name) {
  for (const tree of trees) {
    if (!tree) continue;
    if (tree.type === 'script' && tree.name === name) return { holder: trees, node: tree };
    if (tree.type === 'folder' && Array.isArray(tree.scripts)) {
      const hit = tree.scripts.find((x) => x && x.type === 'script' && x.name === name);
      if (hit) return { holder: tree.scripts, node: hit };
    }
  }
  return null;
}

function newScriptNode(name, content) {
  return {
    type: 'script',
    enabled: true,
    name,
    id: uuid(),
    content,
    info: '',
    button: { enabled: true, buttons: [] },
    data: {},
    export_with: { data: true, button: true },
  };
}

export function writeHelperScript(scope, name, content) {
  const th = window.TavernHelper;
  if (!scriptHelperAvailable()) throw new Error('酒馆助手没装或版本不支持脚本库接口');
  const before = cloneTrees(scope);
  th.updateScriptTreesWith((trees) => {
    const next = JSON.parse(JSON.stringify(trees || []));
    const hit = findInTrees(next, name);
    if (hit) {
      hit.node.content = content;
      hit.node.enabled = true;
    } else {
      next.push(newScriptNode(name, content));
    }
    return next;
  }, { type: scope });
  return before;
}

export function restoreHelperTrees(scope, snapshot) {
  try {
    window.TavernHelper.replaceScriptTrees(snapshot, { type: scope });
  } catch (_) { /* ignore */ }
}

export function listHelperScripts(scope) {
  if (!scriptHelperAvailable()) return [];
  return cloneTrees(scope)
    .flatMap((tree) => (tree.type === 'folder' ? (tree.scripts || []) : [tree]))
    .filter((x) => x && x.type === 'script')
    .map((x) => x.name);
}

async function upsertScript(state, op) {
  const name = op.name;
  const content = String(op.fields.content || '');
  const prev = state.scripts.findIndex((s) => s.name === name);
  const before = prev >= 0 ? state.scripts[prev] : null;
  if (prev >= 0) state.scripts[prev] = { name, content, updatedAt: Date.now() };
  else state.scripts.push({ name, content, updatedAt: Date.now() });

  const scope = (state.settings && state.settings.scriptScope) || 'character';
  const scopeLabel = SCRIPT_SCOPE_LABEL[scope] || scope;
  let extra = '';
  let snapshot = null;

  if (scriptHelperAvailable()) {
    try {
      snapshot = writeHelperScript(scope, name, content);
      extra = '，已写入酒馆助手脚本库（' + scopeLabel + '）';
    } catch (err) {
      extra = '，脚本库写入失败（' + (err.message || err) + '），只留在草稿';
    }
  } else {
    extra = '，酒馆助手不在，只留在草稿';
  }

  return {
    ok: true,
    message: '脚本「' + name + '」已更新' + extra,
    undo: async () => {
      if (snapshot) restoreHelperTrees(scope, snapshot);
      const at = state.scripts.findIndex((s) => s.name === name);
      if (before && at >= 0) state.scripts[at] = before;
      else if (at >= 0) state.scripts.splice(at, 1);
    },
  };
}

async function deleteScript(state, op) {
  const name = op.name;
  const idx = state.scripts.findIndex((s) => s.name === name);
  const scope = (state.settings && state.settings.scriptScope) || 'character';
  let snapshot = null;

  if (scriptHelperAvailable() && listHelperScripts(scope).includes(name)) {
    snapshot = cloneTrees(scope);
    window.TavernHelper.updateScriptTreesWith((trees) => {
      const next = JSON.parse(JSON.stringify(trees || []));
      const hit = findInTrees(next, name);
      if (hit) hit.holder.splice(hit.holder.indexOf(hit.node), 1);
      return next;
    }, { type: scope });
  } else if (idx < 0) {
    throw new Error('脚本草稿和脚本库里都没有「' + name + '」');
  }

  const prev = idx >= 0 ? state.scripts[idx] : null;
  if (idx >= 0) state.scripts.splice(idx, 1);

  return {
    ok: true,
    message: '已删除脚本「' + name + '」' + (snapshot ? '（含脚本库）' : ''),
    undo: async () => {
      if (snapshot) restoreHelperTrees(scope, snapshot);
      if (prev && idx >= 0) state.scripts.splice(idx, 0, prev);
    },
  };
}

/* ---------------------------- 卡文件导入导出 ---------------------------- */

const CARD_FIELD_KEYS = ['name', 'description', 'personality', 'scenario', 'first_mes', 'mes_example',
  'creator_notes', 'system_prompt', 'post_history_instructions', 'tags', 'alternate_greetings', 'extensions'];

/** 兼容 V2 / V1 / 纯 data 对象 */
export function parseCardToDraft(input) {
  const obj = typeof input === 'string' ? JSON.parse(input) : input;
  const data = (obj && obj.data && obj.spec) ? obj.data : obj;
  const draft = {
    name: data.name || data.ch_name || '',
    description: data.description || '',
    personality: data.personality || '',
    scenario: data.scenario || '',
    first_mes: data.first_mes || data.first_message || '',
    mes_example: data.mes_example || '',
    creator_notes: data.creator_notes || data.creatorcomment || '',
    system_prompt: data.system_prompt || '',
    post_history_instructions: data.post_history_instructions || '',
    tags: Array.isArray(data.tags) ? data.tags : [],
    alternate_greetings: Array.isArray(data.alternate_greetings) ? data.alternate_greetings : [],
    extensions: data.extensions && typeof data.extensions === 'object' ? data.extensions : {},
  };
  CARD_FIELD_KEYS.forEach(() => {});
  return draft;
}

/**
 * JSON 卡：直接读进草稿，可继续编辑
 * PNG 卡：交给酒馆原生 /api/characters/import（它自己会解 tEXt 里的 chara 数据）
 */
/* --------------------------- PNG 卡内的角色数据 --------------------------- */

function decodePngText(chunkType, bytes) {
  if (chunkType === 'tEXt') {
    const nul = bytes.indexOf(0);
    if (nul < 0) return null;
    const keyword = latin1(bytes.subarray(0, nul));
    const text = latin1(bytes.subarray(nul + 1));
    return { keyword, text };
  }
  if (chunkType === 'iTXt') {
    const nul = bytes.indexOf(0);
    if (nul < 0) return null;
    const keyword = latin1(bytes.subarray(0, nul));
    let i = nul + 1;
    const compressed = bytes[i];
    i += 2; // compression flag + method
    const langEnd = bytes.indexOf(0, i); if (langEnd < 0) return null;
    i = langEnd + 1;
    const transEnd = bytes.indexOf(0, i); if (transEnd < 0) return null;
    i = transEnd + 1;
    const text = latin1(bytes.subarray(i));
    if (compressed) return { keyword, text, compressed: true };
    return { keyword, text };
  }
  return null;
}

function base64ToUtf8(b64) {
  const bin = atob(String(b64 || '').replace(/\s+/g, ''));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder('utf-8').decode(bytes);
}

function latin1(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) out += String.fromCharCode(bytes[i]);
  return out;
}

/** 从 PNG 的 tEXt/iTXt 里抠出 chara / ccv3 的 base64 卡数据 */
export async function readPngCardData(file) {
  const buf = new Uint8Array(await file.arrayBuffer());
  const sig = '89504e470d0a1a0a';
  if (latin1(buf.subarray(0, 8)).split('').map((c) => c.charCodeAt(0).toString(16).padStart(2, '0')).join('') !== sig) {
    throw new Error('不是有效的 PNG 文件');
  }
  let off = 8;
  const found = {};
  while (off + 8 <= buf.length) {
    const len = (buf[off] << 24) | (buf[off + 1] << 16) | (buf[off + 2] << 8) | buf[off + 3];
    const type = latin1(buf.subarray(off + 4, off + 8));
    if (type === 'IEND') break;
    const data = buf.subarray(off + 8, off + 8 + len);
    const parsed = decodePngText(type, data);
    if (parsed) {
      const kw = String(parsed.keyword || '').toLowerCase();
      if (!found[kw]) found[kw] = parsed;
    }
    off += len + 12;
  }

  const pick = found.ccv3 || found.chara;
  if (!pick) throw new Error('这张 PNG 里没有角色卡数据');
  if (pick.compressed) throw new Error('这张 PNG 用了压缩文本块，暂不支持');
  let jsonText = '';
  try { jsonText = base64ToUtf8(String(pick.text)); } catch (_) { throw new Error('卡数据 base64 解不开'); }
  const data = JSON.parse(jsonText);
  return parseCardToDraft(data);
}

/* ------------------------------ 头像 ------------------------------ */

/** 把本地图片设成当前角色的头像，走原生 /api/characters/edit-avatar */
export async function uploadAvatar(file, name) {
  const ctx = getCtx();
  const chName = name || charNameFallback(ctx);
  if (!chName) throw new Error('没有卡名，无法定头像归属');
  if (!file) throw new Error('没有图片');
  const form = new FormData();
  form.append('avatar', file, chName + '.png');
  form.append('avatar_url', chName + '.png');
  const res = await fetch('/api/characters/edit-avatar', { method: 'POST', headers: getHeaders(), body: form });
  const text = await res.text();
  if (!res.ok) throw new Error('/api/characters/edit-avatar ' + res.status + ' ' + String(text || '').slice(0, 140));
  return { ok: true };
}

function charNameFallback(ctx) {
  const chars = (ctx && ctx.characters) || [];
  const idx = typeof (ctx && ctx.characterId) === 'number' ? ctx.characterId : -1;
  const cur = chars[idx];
  return (cur && (cur.name || cur.ch_name)) || '';
}

export async function importCardFile(file) {
  const isJson = /json/i.test(file.type || '') || /\.json$/i.test(file.name || '');
  if (isJson) {
    const text = await file.text();
    return { kind: 'json', draft: parseCardToDraft(text) };
  }
  const fd = new FormData();
  fd.append('avatar', file, file.name || 'card.png');
  fd.append('file_type', 'png');
  const headers = Object.assign({}, getCtx() && getCtx().getRequestHeaders ? getCtx().getRequestHeaders() : {});
  delete headers['Content-Type'];
  const res = await fetch('/api/characters/import', { method: 'POST', headers, body: fd });
  if (!res.ok) throw new Error('/api/characters/import ' + res.status);
  const out = await res.json().catch(() => ({}));
  let draft = null;
  try { draft = await readPngCardData(file); } catch (_) { draft = null; }
  return { kind: 'png', result: out, draft, name: (draft && draft.name) || out.file_name || out.name || file.name };
}

function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** 导出 PNG 卡：需要角色已经在酒馆里，走 /api/characters/export */
export async function exportPng(name) {
  const res = await fetch('/api/characters/export', {
    method: 'POST',
    headers: Object.assign({ 'Content-Type': 'application/json' }, (getCtx() && getCtx().getRequestHeaders) ? getCtx().getRequestHeaders() : {}),
    body: JSON.stringify({ name, format: 'png' }),
  });
  if (!res.ok) throw new Error('/api/characters/export ' + res.status + '（先建卡再导出 PNG）');
  const blob = await res.blob();
  saveBlob(blob, name + '.png');
}

/* ------------------------------- 分发 ------------------------------- */

export async function executeOp(op, state) {
  const action = op.action;
  switch (op.kind) {
    case 'character':
      return upsertCharacter(state, op);
    case 'worldinfo':
      return action === 'delete' ? deleteWorldInfo(state, op) : upsertWorldInfo(state, op);
    case 'regex':
      return action === 'delete' ? deleteRegex(state, op) : upsertRegex(state, op);
    case 'script':
      return action === 'delete' ? deleteScript(state, op) : upsertScript(state, op);
    case 'avatar': {
      const content = String(op.fields.content || op.fields.value || '');
      const before = state.draft.avatar_prompt || '';
      state.draft.avatar_prompt = content;
      return {
        ok: true,
        message: '头像提示词已写入（' + content.length + ' 字）',
        undo: async () => { state.draft.avatar_prompt = before; },
      };
    }
    case 'vars': {
      const raw = String(op.fields.content || op.fields.value || '');
      try {
        state.vars = Object.assign({}, state.vars, JSON.parse(raw));
      } catch (_) {
        state.vars = Object.assign({}, state.vars, { [op.name]: raw });
      }
      return { ok: true, message: '变量已写入草稿（' + Object.keys(state.vars).length + ' 项）' };
    }
    default:
      throw new Error('不支持的操作类型 ' + op.kind);
  }
}

export function describeResources(state) {
  const ctx = getCtx();
  const regex = getRegexList().map((r) => r.scriptName).filter(Boolean);
  return {
    book: resolveBookName(state),
    regex,
    scripts: (state.scripts || []).map((s) => s.name),
    helperAvailable: scriptHelperAvailable(),
    helperScripts: scriptHelperAvailable() ? listHelperScripts((state.settings && state.settings.scriptScope) || 'character') : [],
    helperScriptScope: (state.settings && state.settings.scriptScope) || 'character',
    hasCtx: !!ctx,
  };
}

export { resolveBookName };
