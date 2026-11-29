/**
 * 资源读写层：世界书 / 正则 / 角色卡 / 脚本
 * 全部走酒馆原生存储与接口，不自己维护"影子文件"。
 */
import { getCtx, getHeaders, postJson, getJson, saveSettings, uuid, toast } from './st.js';
import {
  MVU_ENTRY_META, initVarContent, updateRuleContent, varListContent,
  varOutputFormatContent, varOutputEmphasisContent, statusPlaceholderContent,
  fixedRegexes, guessCharNames, defaultStatusBarHtml,
  MVU_SCHEMA_SCRIPT_NAME, MVU_SCHEMA_SCRIPT_ID, buildMvuSchemaScript, charNamesFromInitVar,
  MVU_RUNTIME_SCRIPT_NAME, MVU_RUNTIME_SCRIPT_ID, MVU_RUNTIME_BUNDLE, MVU_RUNTIME_BUTTON,
} from './mvu.js';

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
  const boundWorld = (state.draft && state.draft.world) || '';
  if (boundWorld) return boundWorld;
  const ch = characterForState(state);
  const chWorld = (ch && ch.data && ch.data.extensions && ch.data.extensions.world) || (ch && (ch.world || (ch.data && ch.data.world))) || '';
  const cardName = (state.draft && state.draft.name) || '';
  const charName = state.charName || '';
  // 新卡优先用自己的卡名：当前聊天还停在旧卡上时，不能被旧卡绑定的世界书带走。
  // 同一张卡（卡名 == 当前角色名）继续沿用已经绑定的世界书。
  if (cardName && (!ch || ch.name !== cardName)) return cardName;
  if (chWorld) return chWorld;
  if (cardName) return cardName;
  const explicit = (state.settings && state.settings.bookName) || '';
  if (explicit) return explicit;
  return charName ? charName + '·扩展' : '写卡器世界书';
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
    disable: !toBool(fields.enabled, true),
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

  const v = bumpAssetVersion(state, 'worldinfo', target);
  return {
    ok: true,
    message: (prevEntry ? '已更新' : '已新建') + '《' + bookName + '》条目「' + target + '」｜_version: ' + v,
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

/** 卡内正则工作区：默认写进角色扩展，不再污染全局正则 */
export function getScopedRegexList(state) {
  if (!state) return [];
  if (!Array.isArray(state.regexes)) state.regexes = [];
  return state.regexes;
}

/** 当前角色（用于把卡内正则/脚本落到已经建好的卡） */
function currentCharacter() {
  const ctx = getCtx();
  return (ctx && ctx.characters && ctx.characters[ctx.characterId]) || null;
}

function characterForState(state) {
  const ctx = getCtx();
  const ch = currentCharacter();
  const built = state && state.avatar;
  if (built && ctx && ctx.characters) {
    const hit = ctx.characters.find((c) => c && c.avatar === built);
    if (hit) return hit;
  }
  if (ch && state && state.draft && state.draft.name && ch.name === state.draft.name) return ch;
  return null;
}

async function persistScopedRegexes(state) {
  const list = getScopedRegexList(state);
  const ch = characterForState(state);
  if (!ch || !ch.avatar) return { applied: false, reason: '还没有建卡，正则已存在草稿，建卡时随卡写入' };
  try {
    await postJson('/api/characters/merge-attributes', {
      avatar: ch.avatar,
      data: { extensions: { regex_scripts: list } },
    });
    // 同步内存里的当前角色，刷新前也能立刻生效
    if (ch.data) {
      ch.data.extensions = ch.data.extensions || {};
      ch.data.extensions.regex_scripts = JSON.parse(JSON.stringify(list));
    }
    const ctx = getCtx();
    const ext = ctx && ctx.extensionSettings;
    if (ext) {
      if (!Array.isArray(ext.character_allowed_regex)) ext.character_allowed_regex = [];
      if (!ext.character_allowed_regex.includes(ch.avatar)) {
        ext.character_allowed_regex.push(ch.avatar);
        saveSettings();
      }
    }
    return { applied: true, avatar: ch.avatar };
  } catch (err) {
    return { applied: false, reason: '写角色扩展失败：' + (err.message || err) };
  }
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
  const findRaw = String(op.fields.find || '').trim();
  const flags = String(op.fields.flags || 'g').replace(/[^gimsuy]/g, '') || 'g';
  try {
    if (findRaw.startsWith('/') && findRaw.lastIndexOf('/') > 0) {
      const last = findRaw.lastIndexOf('/');
      new RegExp(findRaw.slice(1, last), findRaw.slice(last + 1) || flags);
    } else {
      new RegExp(findRaw, flags);
    }
  } catch (err) {
    throw new Error('正则「' + op.name + '」编译不过（' + (err.message || err) + '），这次没写进酒馆');
  }

  const scope = (state.settings && state.settings.regexScope) === 'global' ? 'global' : 'character';
  const list = scope === 'global' ? getRegexList() : getScopedRegexList(state);
  const idx = list.findIndex((r) => String(r.scriptName || '').trim() === op.name);
  const prev = idx >= 0 ? JSON.parse(JSON.stringify(list[idx])) : null;

  const item = Object.assign({
    id: prev ? prev.id : (op.fields.id || uuid()),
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
    minDepth: op.fields.minDepth === undefined ? null : toInt(op.fields.minDepth, null),
    maxDepth: op.fields.maxDepth === undefined ? null : toInt(op.fields.maxDepth, null),
  }, prev ? { id: prev.id } : {});

  if (idx >= 0) list[idx] = item;
  else list.push(item);

  let applied = { applied: false };
  if (scope === 'global') saveSettings();
  else applied = await persistScopedRegexes(state);

  return {
    ok: true,
    message: (prev ? '已更新' : '已新建') + '正则「' + op.name + '」'
      + (scope === 'character'
        ? (applied.applied ? '（卡内，已写入角色扩展）' : '（卡内，' + (applied.reason || '建卡时随卡写入') + '）')
        : '（全局）'),
    undo: async () => {
      const now = scope === 'global' ? getRegexList() : getScopedRegexList(state);
      const at = now.findIndex((r) => String(r.scriptName || '').trim() === op.name);
      if (prev) { if (at >= 0) now[at] = prev; }
      else if (at >= 0) now.splice(at, 1);
      if (scope === 'global') saveSettings();
      else await persistScopedRegexes(state);
    },
  };
}

async function deleteRegex(state, op) {
  const scope = (state.settings && state.settings.regexScope) === 'global' ? 'global' : 'character';
  const list = scope === 'global' ? getRegexList() : getScopedRegexList(state);
  const idx = list.findIndex((r) => String(r.scriptName || '').trim() === op.name);
  if (idx < 0) throw new Error('找不到正则「' + op.name + '」');
  const prev = list[idx];
  const pos = idx;
  list.splice(idx, 1);
  if (scope === 'global') saveSettings();
  else await persistScopedRegexes(state);
  return {
    ok: true,
    message: '已删除正则「' + op.name + '」' + (scope === 'character' ? '（卡内）' : '（全局）'),
    undo: async () => {
      const now = scope === 'global' ? getRegexList() : getScopedRegexList(state);
      now.splice(pos, 0, prev);
      if (scope === 'global') saveSettings();
      else await persistScopedRegexes(state);
    },
  };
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
  const targetField = resolveField(op.name) || resolveField(op.fields.field);

  // 模式 A：一个操作写一个字段（旧协议，如 ::: upsert character:描述）
  if (targetField) {
    const content = String(op.fields.content || op.fields.value || op.fields[targetField] || '');
    const prev = JSON.parse(JSON.stringify(state.draft[targetField] === undefined ? null : state.draft[targetField]));

    if (targetField === 'tags') {
      state.draft.tags = content.split(/[,，、|]/).map((s) => s.trim()).filter(Boolean);
    } else if (toBool(op.fields.append, false) && typeof state.draft[targetField] === 'string') {
      state.draft[targetField] = (state.draft[targetField] + '\n' + content).trim();
    } else {
      state.draft[targetField] = content;
    }

    const v = bumpAssetVersion(state, 'character', targetField);
    return {
      ok: true,
      message: '角色卡字段「' + op.name + '」已写入草稿（' + content.length + ' 字）｜_version: ' + v,
      resource: { type: 'character', name: targetField },
      undo: async () => { state.draft[targetField] = prev; },
    };
  }

  // 模式 B：一个操作写整张卡（::: upsert character:角色名 + name/description/... 字段）
  const entries = Object.entries(op.fields || {}).filter(([k]) => !String(k).startsWith('_'));
  const prevDraft = JSON.parse(JSON.stringify(state.draft));
  const applied = [];
  const name = String(op.fields.name || op.name || '').trim();
  if (name) { state.draft.name = name; applied.push('名称'); }

  for (const [key, value] of entries) {
    const field = resolveField(key) || (key === 'content' ? 'description' : null);
    if (!field || field === 'name') continue;
    if (field === 'tags') {
      state.draft.tags = Array.isArray(value) ? value : String(value).split(/[,，、|]/).map((s) => s.trim()).filter(Boolean);
    } else {
      state.draft[field] = String(value || '').trim();
    }
    applied.push(field);
  }

  // 只有正文、没有字段时，正文当描述
  if (!applied.length) {
    const content = String(op.fields.content || op.fields.value || op.body || '').trim();
    if (content) { state.draft.description = content; applied.push('description'); }
  }

  if (!applied.length) throw new Error('角色卡「' + (name || op.name) + '」没有任何可写入的字段（可用：name/description/personality/scenario/first_mes/mes_example/tags）');
  const v = bumpAssetVersion(state, 'character', '*');
  return {
    ok: true,
    message: '整卡「' + (state.draft.name || name) + '」已写入草稿：' + applied.join('、') + '｜_version: ' + v,
    resource: { type: 'character', name: '*' },
    undo: async () => { Object.keys(state.draft).forEach((k) => delete state.draft[k]); Object.assign(state.draft, prevDraft); },
  };
}

function toHelperScriptNode(script) {
  const name = String((script && script.name) || '').trim();
  return {
    type: 'script',
    enabled: script && script.enabled === false ? false : true,
    name,
    id: (script && script.id) || (/变量结构|schema|InitVar/i.test(name) ? 'mvu-schema' : uuid()),
    content: String((script && script.content) || ''),
    info: String((script && script.info) || ''),
    button: (script && script.button) ? JSON.parse(JSON.stringify(script.button)) : { enabled: true, buttons: [] },
    data: (script && script.data) ? JSON.parse(JSON.stringify(script.data)) : {},
  };
}

export function buildCardSpec(draft, opts) {
  const world = (opts && opts.world) || draft.world || '';
  const scripts = (opts && Array.isArray(opts.scripts)) ? opts.scripts : (draft.scripts || []);
  const regexes = (opts && Array.isArray(opts.regexes)) ? opts.regexes : (draft.regexes || []);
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
    extensions: Object.assign({}, draft.extensions || {}, draft.avatar_prompt ? { cw_avatar_prompt: draft.avatar_prompt } : {}, world ? { world } : {}),
    world: world || undefined,
  };
  if (scripts.length) {
    data.extensions.tavern_helper = Object.assign({}, data.extensions.tavern_helper || {}, {
      scripts: scripts.map(toHelperScriptNode).filter((x) => x.name && x.content),
    });
  }
  if (regexes.length) data.extensions.regex_scripts = regexes;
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

function mergeByName(existing, incoming, key) {
  const out = (existing || []).map((x) => JSON.parse(JSON.stringify(x)));
  (incoming || []).forEach((x) => {
    const k = String((x && x[key]) || '').trim();
    if (!k) return;
    const at = out.findIndex((y) => String((y && y[key]) || '').trim() === k);
    if (at >= 0) out[at] = JSON.parse(JSON.stringify(x));
    else out.push(JSON.parse(JSON.stringify(x)));
  });
  return out;
}

function allowCharacterRegex(ctx, avatar, regexes) {
  if (!regexes.length || !avatar) return;
  const ext = ctx && ctx.extensionSettings;
  if (!ext) return;
  if (!Array.isArray(ext.character_allowed_regex)) ext.character_allowed_regex = [];
  if (!ext.character_allowed_regex.includes(avatar)) ext.character_allowed_regex.push(avatar);
  try {
    if (typeof ctx.saveSettingsDebounced === 'function') ctx.saveSettingsDebounced();
    else saveSettings();
  } catch (_) { /* ignore */ }
}

/** 找到这一稿已经对应的角色卡：优先 session.avatar，其次同名的当前角色。
 *  找到就更新，找不到才新建——“执行写入”不再每点一次多一张卡。 */
function findExistingCharacter(ctx, draft, opts) {
  if (!ctx) return null;
  const name = String((draft && draft.name) || '').trim();
  const chars = Array.isArray(ctx.characters) ? ctx.characters : [];
  // 当前打开的就是同名卡时优先改它：用户在酒馆里选中哪张，就写回哪张。
  const current = (ctx.characters && ctx.characters[ctx.characterId]) || null;
  if (name && current && String(current.name || '').trim() === name) return current;
  const avatar = String((opts && opts.avatar) || '').trim();
  if (avatar) {
    const hit = chars.find((c) => c && (c.avatar === avatar || c.avatar_url === avatar));
    if (hit) return hit;
  }
  return null;
}

/** 直接落进酒馆角色列表：有对应卡就 merge-attributes 更新，没有才 create */
export async function saveCharacterToTavern(draft, opts) {
  const world = (opts && opts.world) || draft.world || '';
  const scripts = (opts && opts.scripts) || [];
  const regexes = (opts && opts.regexes) || [];
  const spec = buildCardSpec(draft, { world, scripts, regexes });
  const data = spec.data;
  const ctx = getCtx();
  if (!ctx) throw new Error('还没连上酒馆，无法建卡');

  const existing = findExistingCharacter(ctx, draft, opts);
  if (existing && existing.avatar) {
    const oldData = existing.data || existing;
    const oldExt = (oldData && oldData.extensions) || {};
    if (data.extensions && data.extensions.tavern_helper) {
      const incomingScripts = data.extensions.tavern_helper.scripts || [];
      const incomingHasSchema = incomingScripts.some((s) => s && (s.id === MVU_SCHEMA_SCRIPT_ID || s.name === MVU_SCHEMA_SCRIPT_NAME));
      const oldScripts = ((oldExt.tavern_helper && oldExt.tavern_helper.scripts) || [])
        .filter((s) => !(incomingHasSchema && ((s && s.id === MVU_SCHEMA_SCRIPT_ID) || (s && s.name === '[InitVar]变量结构'))));
      data.extensions.tavern_helper.scripts = mergeByName(oldScripts, incomingScripts, 'name');
    }
    if (data.extensions && data.extensions.regex_scripts) {
      const oldRegex = Array.isArray(oldExt.regex_scripts) ? oldExt.regex_scripts : [];
      data.extensions.regex_scripts = mergeByName(oldRegex, data.extensions.regex_scripts, 'scriptName');
    }
    // 更新时也把世界书绑定写回卡上，避免还挂在旧卡的世界书
    data.world = world || data.world;
    if (data.world) data.extensions.world = data.world;
    try {
      await postJson('/api/characters/merge-attributes', { avatar: existing.avatar, data });
      allowCharacterRegex(ctx, existing.avatar, regexes);
      let refreshed = false;
      if (typeof ctx.getCharacters === 'function') {
        try { await ctx.getCharacters(); refreshed = true; } catch (_) { /* ignore */ }
      }
      return { via: 'merge', updated: true, avatar: existing.avatar, name: data.name, world, refreshed };
    } catch (err) {
      throw new Error('更新角色卡失败（' + (err.message || err) + '）。草稿还在，可重试或导出 JSON。');
    }
  }

  const fd = new FormData();
  fd.append('ch_name', data.name);
  fd.append('description', data.description || '');
  fd.append('personality', data.personality || '');
  fd.append('scenario', data.scenario || '');
  fd.append('first_mes', data.first_mes || '');
  fd.append('mes_example', data.mes_example || '');
  fd.append('creator_notes', data.creator_notes || '');
  fd.append('system_prompt', data.system_prompt || '');
  fd.append('post_history_instructions', data.post_history_instructions || '');
  fd.append('creator', data.creator || '');
  fd.append('character_version', data.character_version || '');
  fd.append('tags', (data.tags || []).join(','));
  fd.append('talkativeness', '0.5');
  fd.append('fav', 'false');
  fd.append('world', world);
  fd.append('extensions', JSON.stringify(data.extensions || {}));
  // 把完整 V2 卡塞进 json_data，保留扩展字段（头像提示词等）不丢
  fd.append('json_data', JSON.stringify(buildCardSpec(draft, { world, scripts, regexes })));
  (data.alternate_greetings || []).forEach((g) => fd.append('alternate_greetings', g));

  try {
    // 建卡接口只接受 multipart，必须去掉 Content-Type 让浏览器自己带 boundary
    const headers = typeof ctx.getRequestHeaders === 'function'
      ? ctx.getRequestHeaders({ omitContentType: true })
      : {};
    const res = await fetch('/api/characters/create', {
      method: 'POST',
      headers,
      body: fd,
      cache: 'no-cache',
    });
    if (!res.ok) throw new Error('角色创建接口返回 ' + res.status);
    const avatar = String(await res.text()).trim().replace(/^"|"$/g, '');
    if (!avatar) throw new Error('角色创建接口没有返回文件名');
    if (!/\.png$/i.test(avatar)) throw new Error('角色创建返回异常：' + avatar.slice(0, 80));

    // 建卡接口对 extensions / regex_scripts 的保留并不可靠，建完再走一次 merge-attributes 把脚本、正则、世界书写实。
    let assetsMerged = false;
    try {
      await postJson('/api/characters/merge-attributes', { avatar, data });
      assetsMerged = true;
    } catch (err) {
      console.warn('[写卡器] 建卡后写扩展资产失败，可再点一次执行写入补回', err);
    }
    allowCharacterRegex(ctx, avatar, regexes);
    let refreshed = false;
    if (typeof ctx.getCharacters === 'function') {
      try { await ctx.getCharacters(); refreshed = true; }
      catch (err) { console.warn('[写卡器] 角色列表刷新失败，可手动刷新页面', err); }
    }
    return { via: 'rest', avatar, name: data.name, world, refreshed, assetsMerged };
  } catch (err) {
    throw new Error('建卡失败（' + (err.message || err) + '）。已保留草稿，可先「导出 JSON」再手动导入。');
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

function newScriptNode(name, content, extras) {
  const extra = extras || {};
  return Object.assign({
    type: 'script',
    enabled: true,
    name,
    id: uuid(),
    content,
    info: '',
    button: { enabled: true, buttons: [] },
    data: {},
    export_with: { data: true, button: true },
  }, extra, { type: 'script', name, content });
}

export function writeHelperScript(scope, name, content, extras) {
  const th = window.TavernHelper;
  if (!scriptHelperAvailable()) throw new Error('酒馆助手没装或版本不支持脚本库接口');
  const before = cloneTrees(scope);
  th.updateScriptTreesWith((trees) => {
    const next = JSON.parse(JSON.stringify(trees || []));
    const hit = findInTrees(next, name);
    if (hit) {
      hit.node.content = content;
      hit.node.enabled = true;
      if (extras) Object.assign(hit.node, extras, { type: 'script', name, content, enabled: true });
    } else {
      next.push(newScriptNode(name, content, extras));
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
  // 模型爱把脚本包进 Markdown 代码围栏；入库前拆掉，否则 new Function 会报 Invalid token
  const content = String(op.fields.content || '')
    .replace(/^\s*```[a-zA-Z0-9_-]*\s*\r?\n?/, '')
    .replace(/\r?\n?```\s*$/, '')
    .trim();
  assertScriptSyntax(content, name);
  const extras = {};
  if (op.fields.id) extras.id = String(op.fields.id);
  if (op.fields.info !== undefined) extras.info = String(op.fields.info);
  if (op.fields.enabled !== undefined) extras.enabled = toBool(op.fields.enabled, true);
  if (op.fields.data && typeof op.fields.data === 'object') extras.data = JSON.parse(JSON.stringify(op.fields.data));
  if (op.fields.button) {
    extras.button = typeof op.fields.button === 'string' ? JSON.parse(op.fields.button) : JSON.parse(JSON.stringify(op.fields.button));
  }
  const prev = state.scripts.findIndex((s) => s.name === name);
  const before = prev >= 0 ? state.scripts[prev] : null;
  const nextScript = Object.assign({ name, content, updatedAt: Date.now() }, extras);
  if (prev >= 0) state.scripts[prev] = nextScript;
  else state.scripts.push(nextScript);

  const scope = (state.settings && state.settings.scriptScope) || 'character';
  const scopeLabel = SCRIPT_SCOPE_LABEL[scope] || scope;
  let extra = '';
  let snapshot = null;
  const current = currentCharacter();
  const canWriteCharacter = !!(state.avatar || (current && state.draft && state.draft.name && current.name === state.draft.name));

  if (scriptHelperAvailable() && (scope !== 'character' || canWriteCharacter)) {
    try {
      snapshot = writeHelperScript(scope, name, content, extras);
      extra = '，已写入酒馆助手脚本库（' + scopeLabel + '）';
    } catch (err) {
      extra = '，脚本库写入失败（' + (err.message || err) + '），只留在草稿';
    }
  } else if (scope === 'character') {
    extra = '，先留在草稿，建卡时随卡写入角色扩展';
  } else {
    extra = '，酒馆助手不在，只留在草稿';
  }

  const v = bumpAssetVersion(state, 'script', name);
  return {
    ok: true,
    message: '脚本「' + name + '」已更新' + extra + '｜_version: ' + v,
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

/* ------------------------- 版本 CAS（防陈旧覆盖） ------------------------- */

function sessionOf(state) {
  return state.session || state;
}

function vKey(kind, name) {
  return kind + '|' + String(name || '');
}

export function getAssetVersion(state, kind, name) {
  const s = sessionOf(state);
  return (s.versions && s.versions[vKey(kind, name)]) || 0;
}

function bumpAssetVersion(state, kind, name) {
  const s = sessionOf(state);
  s.versions = s.versions || {};
  const k = vKey(kind, name);
  s.versions[k] = (s.versions[k] || 0) + 1;
  return s.versions[k];
}

function observedKey(kind, name) {
  return vKey(kind, name);
}

function sigText(value) {
  const t = String(value == null ? '' : value);
  let h = 5381;
  for (let i = 0; i < t.length; i += 1) h = ((h << 5) + h + t.charCodeAt(i)) | 0;
  return t.length + '@' + (h >>> 0).toString(36);
}

/** read 时登记观察：编辑必须先看过原文（deepseek-harness fs-observation-policy） */
function noteObserved(state, kind, name, content) {
  const holder = sessionOf(state);
  holder.observed = holder.observed || {};
  holder.observed[observedKey(kind, name)] = { stamp: sigText(content), at: Date.now() };
}

function getObserved(state, kind, name) {
  const holder = sessionOf(state);
  return (holder.observed && holder.observed[observedKey(kind, name)]) || null;
}

/**
 * 版本 CAS：兼容两种写法
 *   _version: 3          整数版本（旧协议）
 *   _version: 120@a1b2    read 回显的长度@哈希戳（能抓"同版本但内容被改"）
 * 编辑还要求先 read 过目标，且 read 之后内容没被别人动过。
 */
function claimVersion(state, kind, name, fields, currentText) {
  const cur = getAssetVersion(state, kind, name);
  const raw = fields && (fields._version !== undefined ? fields._version : fields._stamp);
  const claimed = String(raw === undefined || raw === null ? '' : raw).trim();
  const obs = getObserved(state, kind, name);

  if (!obs) {
    throw new Error('先读才能改：「' + name + '」本会话还没 read 过。先发 `::: read ' + kind + ':' + name + '` 看原文（会回 _version），再基于原文改');
  }
  if (obs.stamp !== sigText(currentText)) {
    throw new Error('版本冲突：「' + name + '」在你 read 之后已被改动（当前 ' + sigText(currentText) + '，你读到的是 ' + obs.stamp + '）——重新 read 再改');
  }
  if (!claimed) {
    if (cur === 0) return 0; // 从没版本的新资产：read 过的原文就是基线
    throw new Error('「' + name + '」当前 _version: ' + cur + '；改之前先 read 一次拿版本号（防止覆盖别处刚写的改动）');
  }
  if (claimed.includes('@')) {
    if (claimed !== obs.stamp && claimed !== sigText(currentText)) {
      throw new Error('版本冲突：「' + name + '」当前版本戳 ' + sigText(currentText) + '，你提交了 ' + claimed + '；重新 read 再改');
    }
    return cur;
  }
  const n = Number.parseInt(claimed, 10);
  if (!Number.isFinite(n)) {
    throw new Error('_version 要写整数或 read 回显的「长度@哈希」，例如 ' + cur + ' 或 ' + sigText(currentText));
  }
  if (n !== cur) {
    throw new Error('版本冲突：「' + name + '」现在是 _version: ' + cur + '，你手里是 ' + n + '；重新 read 再看一遍再改');
  }
  return cur;
}

/* --------------------------- 行级编辑（_lines） --------------------------- */

function parseEditRange(value) {
  const m = String(value || '').match(/^\s*(\d+)\s*(?:-\s*(\d+))?\s*$/);
  if (!m) return null;
  const from = Number.parseInt(m[1], 10);
  const to = m[2] ? Number.parseInt(m[2], 10) : from;
  if (!(from >= 1) || to < from) return null;
  return { from, to };
}

function spliceLines(text, range, newText, mode, after) {
  const lines = String(text == null ? '' : text).split('\n');
  const insertLines = String(newText == null ? '' : newText).split('\n');
  const total = lines.length;

  if (mode === 'replace') {
    if (range.from > total) throw new Error('_lines 起点 (' + range.from + ') 超过总行数 (' + total + ')，先 read 确认行号');
    const start = range.from - 1;
    const end = Math.min(range.to, total);
    lines.splice(start, end - start, ...insertLines);
  } else if (mode === 'insert') {
    if (range.from > total) throw new Error('_lines 起点 (' + range.from + ') 超过总行数 (' + total + ')');
    const at = range.from - 1 + (after ? 1 : 0); // 默认插在该行之前
    lines.splice(at, 0, ...insertLines);
  } else if (mode === 'delete') {
    if (range.from > total) throw new Error('_lines 起点 (' + range.from + ') 超过总行数 (' + total + ')');
    const start = range.from - 1;
    const end = Math.min(range.to, total);
    lines.splice(start, end - start);
  }
  return lines.join('\n');
}

function normLine(line) {
  return String(line || '').replace(/\s+/g, ' ').trim();
}

function lineSimilarity(a, b) {
  const x = normLine(a);
  const y = normLine(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  const n = Math.max(x.length, y.length);
  const dp = new Array(y.length + 1);
  for (let j = 0; j <= y.length; j += 1) dp[j] = j;
  for (let i = 1; i <= x.length; i += 1) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= y.length; j += 1) {
      const tmp = dp[j];
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + (x[i - 1] === y[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return 1 - dp[y.length] / n;
}

/** 用原文片段定位替换区间：精确 → 去缩进/空白 → 首行模糊 + 块相似 */
function locateByFind(text, find) {
  const raw = String(find == null ? '' : find);
  if (!raw.trim()) return null;
  const direct = text.indexOf(raw);
  if (direct >= 0) {
    const startLine = text.slice(0, direct).split('\n').length;
    const removed = raw.split('\n').length;
    return { from: startLine, to: startLine + removed - 1, exact: true };
  }
  const lines = text.split('\n');
  const want = raw.split('\n').map(normLine).filter((x, i, arr) => x || (i > 0 && i < arr.length - 1));
  if (!want.length) return null;
  for (let i = 0; i + want.length <= lines.length; i += 1) {
    let ok = true;
    for (let k = 0; k < want.length; k += 1) {
      if (normLine(lines[i + k]) !== want[k]) { ok = false; break; }
    }
    if (ok) return { from: i + 1, to: i + want.length, exact: true };
  }
  let best = null;
  for (let i = 0; i < lines.length; i += 1) {
    const s = lineSimilarity(lines[i], want[0]);
    if (s < 0.62) continue;
    let sum = s;
    let hit = 1;
    for (let k = 1; k < want.length && i + k < lines.length; k += 1) {
      const sk = lineSimilarity(lines[i + k], want[k]);
      if (sk < 0.5) break;
      sum += sk;
      hit += 1;
    }
    const avg = sum / want.length;
    if (!best || avg > best.score) best = { from: i + 1, to: i + Math.max(1, hit), score: avg, exact: false };
  }
  return best && best.score >= 0.7 ? best : null;
}

function numberedAround(text, from, to, pad) {
  const lines = String(text || '').split('\n');
  const start = Math.max(1, from - (pad || 2));
  const end = Math.min(lines.length, to + (pad || 2));
  const out = [];
  for (let i = start; i <= end; i += 1) out.push(String(i).padStart(4, ' ') + '| ' + lines[i - 1]);
  return out.join('\n');
}

function bracketReport(body) {
  const pairs = [['{', '}', '{}'], ['(', ')', '()'], ['[', ']', '[]']];
  return pairs.map(([a, b, label]) => {
    const open = (String(body).match(new RegExp('\\' + a, 'g')) || []).length;
    const close = (String(body).match(new RegExp('\\' + b, 'g')) || []).length;
    return label + ' 净差 ' + (open - close > 0 ? '+' : '') + (open - close);
  }).join('，');
}

async function currentAssetText(op, state) {
  if (op.kind === 'script') {
    const src = findHelperScriptSource(state, op.name) || findDraftScript(state, op.name);
    if (!src) throw new Error('找不到脚本「' + op.name + '」，新建用 upsert');
    return src.content;
  }
  if (op.kind === 'character') {
    const src = readCharacterSource(state, op.name);
    if (!src) throw new Error('角色卡字段「' + op.name + '」还有内容，先 upsert 建再改');
    return src.content;
  }
  if (op.kind === 'worldinfo') {
    const book = resolveBookName(state);
    const data = await readBook(book);
    const entries = (data && data.entries) || {};
    const hit = Object.keys(entries).map((k) => entries[k]).find((e) => e && (e.comment === op.name || e.name === op.name));
    if (!hit) throw new Error('世界书《' + book + '》里找不到条目「' + op.name + '」');
    return String(hit.content || '');
  }
  throw new Error(op.kind + ' 不支持行级编辑');
}

async function lineEdit(op, state) {
  const fields = op.fields || {};
  const mode = op.action === 'append' ? 'append' : op.action;
  const text = await currentAssetText(op, state);

  if (mode !== 'append') claimVersion(state, op.kind, op.name, fields, text);

  let next = '';
  let range = null;
  let locateNote = '';
  if (mode === 'append') {
    next = (String(text || '').replace(/\s+$/, '') + '\n' + String(fields.content || '')).trim();
    range = { from: String(text || '').split('\n').length + 1, to: String(text || '').split('\n').length + 1 };
    locateNote = '追加到末尾';
  } else {
    range = parseEditRange(fields._lines);
    if (!range) {
      const find = String(fields._find || fields.find || fields._anchor || '').trim();
      if (!find) throw new Error('_lines 要写成 "12-20" 或 "12"，也可以用 find: 原文片段 定位；先 read 看原文');
      const loc = locateByFind(text, find);
      if (!loc) {
        const lines = String(text || '').split('\n');
        const first = String(find).split('\n')[0].trim();
        const near = lines.map((l, i) => ({ l, i: i + 1, s: lineSimilarity(l, first) })).sort((a, b) => b.s - a.s).slice(0, 3)
          .map((x) => '  第' + x.i + '行: ' + String(x.l).slice(0, 80)).join('\n');
        throw new Error('定位未命中：find 片段在「' + op.name + '」里找不到。\n最接近的候选：\n' + near + '\n先 read 逐字复制原文，或改用 _lines');
      }
      range = { from: loc.from, to: loc.to };
      locateNote = loc.exact ? '原文片段定位' : '模糊匹配定位（请核对回显）';
    }
    const holderPosition = String(fields._position || fields.position || 'before').toLowerCase();
    next = spliceLines(text, range, fields.content, mode, mode === 'insert' && holderPosition === 'after');
  }

  if (op.kind === 'script') assertScriptSyntax(next, op.name);

  let undo = null;
  let where = '';
  let version = 0;
  if (op.kind === 'script') {
    const r = await upsertScript(state, { action: 'upsert', kind: 'script', name: op.name, fields: { content: next } });
    undo = r.undo;
    where = r.message;
    version = getAssetVersion(state, 'script', op.name);
  } else if (op.kind === 'character') {
    const r = await upsertCharacter(state, { action: 'upsert', kind: 'character', name: op.name, fields: { content: next } });
    undo = r.undo;
    where = r.message;
    version = getAssetVersion(state, 'character', op.name);
  } else if (op.kind === 'worldinfo') {
    const book = resolveBookName(state);
    const data = await readBook(book);
    const entries = Object.assign({}, data.entries);
    const key = Object.keys(entries).find((k) => entries[k] && (entries[k].comment === op.name || entries[k].name === op.name));
    const prev = entries[key];
    entries[key] = Object.assign({}, prev, { content: next });
    await writeBook(book, { entries });
    undo = async () => {
      const now = await readBook(book);
      const cur = Object.assign({}, now.entries);
      cur[key] = prev;
      await writeBook(book, { entries: cur });
    };
    where = '世界书条目「' + op.name + '」已改（' + book + '）';
  }

  if (!version) version = bumpAssetVersion(state, op.kind, op.name);
  noteObserved(state, op.kind, op.name, next);
  const total = next.split('\n').length;
  const contentLines = String(fields.content || '').split('\n').length;
  const echoFrom = mode === 'delete' ? Math.max(1, range.from - 1) : range.from;
  const echoTo = mode === 'delete' ? Math.min(total, range.from) : Math.min(total, range.from + contentLines - 1);
  const verb = mode === 'append' ? '追加' : mode === 'insert' ? '插入' : mode === 'delete' ? '删行' : '替换';
  return {
    ok: true,
    message: where + '｜' + verb + '完成（' + (locateNote || '按行号') + '），现在共 ' + total + ' 行｜_version: ' + version + ' · _stamp: ' + sigText(next) +
      '\n回显 ' + echoFrom + '-' + echoTo + ' 行：\n' + numberedAround(next, echoFrom, echoTo, 2),
    undo,
  };
}

/* ------------------------- 计划 / 待办 / 向用户提问 ------------------------- */

function cleanList(text) {
  return String(text || '').split('\n')
    .map((x) => x.replace(/^\s*(?:_?[A-Za-z_]+|任务)\s*:\s*/, '').trim())
    .map((x) => x.replace(/^\s*(?:-|•|\d+[.、)])\s*/, '').trim())
    .filter(Boolean);
}

function executePlan(state, op) {
  const holder = sessionOf(state);
  const f = op.fields || {};
  const before = holder.plan ? JSON.parse(JSON.stringify(holder.plan)) : null;
  const bodyText = (op.body || []).filter((x) => String(x || '').trim()).join('\n');
  const raw = bodyText || f.content || f._task || '';
  const oldPlan = Array.isArray(holder.plan) ? holder.plan : [];
  const items = cleanList(raw).map((x, i) => {
    const done = /^\s*\[[xX√]\]/.test(x);
    const text = x.replace(/^\s*\[[ xX√]?\]\s*/, '').replace(/^\s*(?:-|•|\d+[.、)])\s*/, '').trim();
    const prev = oldPlan.find((p) => p.text === text);
    return { id: i + 1, text, status: prev ? prev.status : (done ? 'done' : 'pending'), verify: prev ? prev.verify : null, retry: prev ? prev.retry : 0 };
  });
  if (!items.length) throw new Error('plan 里没读到步骤');
  holder.plan = items;
  holder.planCursor = items.findIndex((x) => x.status !== 'done');
  if (holder.planCursor < 0) holder.planCursor = items.length;
  return {
    ok: true,
    message: '计划已更新，共 ' + items.length + ' 步：\n' + items.map((x) => x.id + '. ' + x.text).join('\n'),
    undo: async () => { holder.plan = before; },
  };
}

function executeTodo(state, op) {
  const holder = sessionOf(state);
  const f = op.fields || {};
  const task = String(f._task || op.name || '').trim();
  if (!task) throw new Error('todo 缺少任务名');
  const status = String(f._status || 'doing').toLowerCase();
  const valid = ['pending', 'doing', 'done', 'blocked'];
  if (!valid.includes(status)) throw new Error('_status 只能是 pending / doing / done / blocked');
  holder.todos = holder.todos || [];
  const before = JSON.parse(JSON.stringify(holder.todos));
  let hit = holder.todos.find((t) => t.text === task);
  if (!hit) {
    hit = { id: holder.todos.length + 1, text: task, status: 'pending' };
    holder.todos.push(hit);
  }
  if (status === 'doing') {
    holder.todos.forEach((t) => { if (t !== hit && t.status === 'doing') t.status = 'pending'; });
  }
  hit.status = status;
  const marks = { pending: '☐', doing: '◐', done: '☑', blocked: '⚠' };
  return {
    ok: true,
    message: '待办「' + task + '」→ ' + marks[status] + ' ' + status + '（共 ' + holder.todos.length + ' 条）',
    undo: async () => { holder.todos = before; },
  };
}

function executeAsk(state, op) {
  const holder = sessionOf(state);
  const f = op.fields || {};
  const question = String(f._question || f.content || '').trim();
  if (!question) throw new Error('ask 缺少 _question');
  const options = String(f._options || '')
    .split(/[|｜;；\n]/)
    .map((x) => x.trim())
    .filter(Boolean);
  holder.pendingAsk = { question, options };
  return {
    ok: true,
    message: '已向用户提问，等回答：' + question + (options.length ? '（选项：' + options.join(' / ') + '）' : ''),
    ask: holder.pendingAsk,
  };
}

/* -------------------- 语法体检（坏脚本不落库） -------------------- */

function assertScriptSyntax(content, name) {
  const text = String(content || '').trim();
  if (!text) return;
  // MVU zod 脚本是模块：import/export 不能进 new Function，先剥掉再校函数体
  const body = text
      .replace(/^\s*import\s+[\s\S]*?from\s+['"][^'"]+['"]\s*;?\s*$/gm, '')
      .replace(/^\s*import\s*['"][^'"]+['"]\s*;?\s*$/gm, '')
      .replace(/^\s*export\s+default\s+/gm, '')
      .replace(/^\s*export\s+(const|let|var|function|class)\b/gm, '$1')
      .replace(/^\s*export\s*\{[^}]*\}\s*;?\s*$/gm, '');
  try {
    new Function(body);
  } catch (err) {
    throw new Error('脚本「' + name + '」语法没过（' + (err.message || err) + '）；括号平衡：' + bracketReport(body) + '。这次改动已撤销，先 read 错误附近再小范围修');
  }
}

/* -------------------- 只读工具：read / search -------------------- */

const MAX_READ_LINES = 60;
const FIELD_ALIAS_CN = {
  名称: 'name', 名字: 'name', 描述: 'description', 性格: 'personality', 场景: 'scenario',
  首条消息: 'first_mes', 开场白: 'first_mes', 对话示例: 'mes_example', 作者注释: 'creator_notes',
  系统提示: 'system_prompt', 头像提示词: 'avatar_prompt',
};

function parseLineRange(value) {
  const m = String(value || '').match(/^\s*(\d+)\s*(?:-\s*(\d+))?\s*$/);
  if (!m) return null;
  const from = Number.parseInt(m[1], 10) || 1;
  const to = m[2] ? Number.parseInt(m[2], 10) : from + MAX_READ_LINES - 1;
  return { from, to };
}

function withLineNumbers(text, range) {
  const lines = String(text || '').split('\n');
  const total = lines.length;
  const from = Math.max(1, (range && range.from) || 1);
  const wantEnd = Math.min(total, (range && range.to) || from + MAX_READ_LINES - 1);
  const to = Math.min(wantEnd, from + MAX_READ_LINES - 1);
  if (from > total) return { text: '（空：总共只有 ' + total + ' 行）', total, from, to: 0 };
  const out = [];
  for (let i = from; i <= to; i += 1) out.push(String(i).padStart(4, ' ') + '| ' + lines[i - 1]);
  return {
    text: out.join('\n'),
    total,
    from,
    to,
    more: total > to ? '\n…后面还有 ' + (total - to) + ' 行，需要就再 read 下一段（_lines: ' + (to + 1) + '-' + Math.min(total, to + MAX_READ_LINES) + '）' : '',
  };
}

function findDraftScript(state, name) {
  const hit = (state.scripts || []).find((x) => x.name === name);
  return hit ? { content: hit.content, from: '草稿' } : null;
}

function findHelperScriptSource(state, name) {
  if (!scriptHelperAvailable()) return null;
  const scope = (state.settings && state.settings.scriptScope) || 'character';
  try {
    const trees = window.TavernHelper.getScriptTrees({ type: scope }) || [];
    let found = null;
    const walk = (list) => {
      list.forEach((tree) => {
        if (!tree) return;
        if (tree.type === 'script' && tree.name === name) found = tree;
        if (tree.type === 'folder') walk(tree.scripts || []);
      });
    };
    walk(trees);
    return found ? { content: found.content || '', from: '脚本库·' + (SCRIPT_SCOPE_LABEL[scope] || scope) } : null;
  } catch (_) {
    return null;
  }
}

function findRegexSource(name, state) {
  const scoped = state && (state.settings && state.settings.regexScope) !== 'global';
  const list = scoped ? getScopedRegexList(state) : getRegexList();
  const hit = list.find((r) => r.scriptName === name);
  if (!hit) return null;
  const text = ['find: ' + (hit.findRegex || ''), 'replace: ' + String(hit.replaceString || '')].join('\n');
  return { content: text, from: scoped ? '卡内正则' : '正则扩展' };
}

async function findWorldInfoSource(state, name) {
  const book = resolveBookName(state);
  const data = await readBook(book);
  const entries = (data && data.entries) || {};
  const hit = Object.keys(entries).map((k) => entries[k]).find((e) => e && (e.comment === name || e.name === name));
  if (!hit) return null;
  return { content: String(hit.content || ''), from: '世界书「' + book + '」·' + (hit.comment || name) };
}

function readCharacterSource(state, name) {
  const key = FIELD_ALIAS_CN[name] || name;
  const value = state.draft[key];
  if (value === undefined || value === null) return null;
  return { content: Array.isArray(value) ? value.join('\n') : String(value), from: '角色卡字段 · ' + key };
}

export async function readAsset(op, state) {
  const range = parseLineRange(op.fields && (op.fields._lines || op.fields.lines));
  let src = null;
  if (op.action === 'read') {
    if (op.kind === 'script') src = findHelperScriptSource(state, op.name) || findDraftScript(state, op.name);
    else if (op.kind === 'regex') src = findRegexSource(op.name, state);
    else if (op.kind === 'worldinfo') src = await findWorldInfoSource(state, op.name);
    else if (op.kind === 'character') src = readCharacterSource(state, op.name || '');
  } else {
    return await searchAssets(op, state);
  }
  if (!src) throw new Error('找不到 ' + op.kind + '「' + op.name + '」（先用 ::: search 找名字）');
  const res = withLineNumbers(src.content, range);
  const version = getAssetVersion(state, op.kind, op.name);
  noteObserved(state, op.kind, op.name, src.content);
  return {
    ok: true,
    message: '读取 ' + src.from + '「' + op.name + '」共 ' + res.total + ' 行，显示 ' + (res.to ? res.from + '-' + res.to : '无') + ' 行｜_version: ' + version + ' · _stamp: ' + sigText(src.content) + '：\n' + res.text + (res.more || ''),
  };
}

async function searchAssets(op, state) {
  const fields = op.fields || {};
  const kw = String(fields._search || fields._find || fields.content || op.name || '').trim();
  if (!kw) throw new Error('search 缺少关键词（_search: 关键词）');

  const sources = [];
  (state.scripts || []).forEach((s) => sources.push({ name: '脚本·' + s.name, content: s.content || '' }));
  if (scriptHelperAvailable()) {
    const scope = (state.settings && state.settings.scriptScope) || 'character';
    try {
      const trees = window.TavernHelper.getScriptTrees({ type: scope }) || [];
      const walk = (list) => list.forEach((t) => {
        if (!t) return;
        if (t.type === 'script') sources.push({ name: '脚本库·' + t.name, content: t.content || '' });
        if (t.type === 'folder') walk(t.scripts || []);
      });
      walk(trees);
    } catch (_) { /* ignore */ }
  }
  const rxList = (state.settings && state.settings.regexScope) === 'global' ? getRegexList() : getScopedRegexList(state);
  rxList.forEach((r) => sources.push({ name: '正则·' + (r.scriptName || '未命名'), content: (r.findRegex || '') + '\n' + (r.replaceString || '') }));
  try {
    const book = resolveBookName(state);
    const data = await readBook(book);
    Object.keys(data && data.entries ? data.entries : {}).forEach((k) => {
      const e = data.entries[k];
      if (e) sources.push({ name: '世界书·' + (e.comment || k), content: String(e.content || '') });
    });
  } catch (_) { /* 世界书读不到就跳过 */ }

  const hits = [];
  const lower = kw.toLowerCase();
  sources.forEach((src) => {
    String(src.content || '').split('\n').forEach((line, idx) => {
      if (hits.length >= 30) return;
      if (line.toLowerCase().includes(lower)) hits.push(src.name + ' · 第' + (idx + 1) + '行: ' + line.trim().slice(0, 80));
    });
  });

  if (!hits.length) return { ok: true, message: '关键词「' + kw + '」在脚本/正则/世界书里没有命中。' };
  return { ok: true, message: '关键词「' + kw + '」命中 ' + hits.length + ' 处（上限 30）：\n' + hits.join('\n') };
}

/* --------------------------- 目标状态机 --------------------------- */

function describeGoal(g) {
  if (!g) return '当前没有目标。';
  const rounds = (g.rounds || 0) + '/' + (g.maxRounds || 0 || '∞');
  return '目标：' + g.objective + '｜状态：' + g.status + '｜轮次：' + rounds
    + (g.blocked && g.blocked.message ? '｜阻塞：' + g.blocked.code + ' ' + g.blocked.message : '');
}

function executeGoal(state, op) {
  const holder = state.session || state;
  const f = op.fields || {};
  const a = String(f._action || f.action || '').toLowerCase();
  const before = holder.goal ? JSON.parse(JSON.stringify(holder.goal)) : null;

  if (a === 'get_goal') {
    return { ok: true, message: describeGoal(holder.goal) };
  }

  if (a === 'create_goal') {
    if (holder.goal && holder.goal.status === 'active') throw new Error('已有进行中的目标，先 update_goal: clear 或 complete');
    holder.goal = {
      objective: String(f._objective || op.name || '').trim(),
      maxRounds: Number.parseInt(String(f._max_rounds || ''), 10) || 0,
      rounds: 0,
      status: 'active',
      revision: 1,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      blocked: null,
    };
    return {
      ok: true,
      message: '已创建目标：' + describeGoal(holder.goal),
      undo: async () => { holder.goal = before; },
    };
  }

  if (!holder.goal) throw new Error('没有目标，先用 create_goal 创建');
  const update = String(f._update || '').toLowerCase();
  if (update === 'clear') {
    holder.goal = null;
    return { ok: true, message: '目标已清除', undo: async () => { holder.goal = before; } };
  }
  if (!['complete', 'pause', 'resume', 'edit', 'block'].includes(update)) {
    throw new Error('update 只能是 complete / pause / resume / edit / block / clear');
  }
  const g = holder.goal;
  g.revision = (g.revision || 1) + 1;
  g.updatedAt = Date.now();
  if (update === 'complete') g.status = 'complete';
  if (update === 'pause') g.status = 'paused';
  if (update === 'resume') { g.status = 'active'; g.blocked = null; }
  if (update === 'block') {
    g.status = 'blocked';
    g.blocked = { code: String(f._blocked_code || 'unknown'), message: String(f._blocked_message || f.content || '') };
  }
  if (update === 'edit') {
    if (f._objective) g.objective = String(f._objective);
    if (f._max_rounds) g.maxRounds = Number.parseInt(String(f._max_rounds), 10) || g.maxRounds;
  }
  return { ok: true, message: '目标已更新：' + describeGoal(g), undo: async () => { holder.goal = before; } };
}

/* ------------------------------- 分发 ------------------------------- */

export async function executeOp(op, state) {
  const action = op.action;
  if (action === 'read' || action === 'search') return readAsset(op, state);
  if (op.kind === 'plan') return executePlan(state, op);
  if (op.kind === 'todo') return executeTodo(state, op);
  if (op.kind === 'ask') return executeAsk(state, op);
  if (['replace', 'insert', 'append'].includes(action)) return lineEdit(op, state);
  if (action === 'delete' && op.fields && op.fields._lines && ['script', 'worldinfo', 'character'].includes(op.kind)) {
    return lineEdit(op, state);
  }
  switch (op.kind) {
    case 'goal':
      return executeGoal(state, op);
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

/** 预览用的资源快照：世界书条目正文、脚本正文、正则 find/replace 都带上，供右栏展开查看 */
export async function collectResourcePreview(state) {
  const book = resolveBookName(state);
  const entries = [];
  try {
    const data = await readBook(book);
    Object.keys(data.entries || {}).forEach((k) => {
      const e = data.entries[k] || {};
      entries.push({
        id: k,
        comment: String(e.comment || e.name || ('条目 ' + k)),
        keys: Array.isArray(e.key) ? e.key : [],
        content: String(e.content || ''),
        position: Number(e.position || 0),
        order: Number(e.order || 0),
        enabled: !e.disable,
        constant: !!e.constant,
      });
    });
  } catch (_) { /* 世界书还没建 */ }
  entries.sort((a, b) => (a.position - b.position) || (a.order - b.order) || a.comment.localeCompare(b.comment));

  const scripts = [];
  if (scriptHelperAvailable()) {
    const scope = (state.settings && state.settings.scriptScope) || 'character';
    try {
      const walk = (list) => list.forEach((t) => {
        if (!t) return;
        if (t.type === 'script') scripts.push({ name: t.name || '未命名', content: String(t.content || ''), source: '脚本库 · ' + (SCRIPT_SCOPE_LABEL[scope] || scope), enabled: t.enabled !== false });
        if (t.type === 'folder') walk(t.scripts || []);
      });
      walk(window.TavernHelper.getScriptTrees({ type: scope }) || []);
    } catch (_) { /* ignore */ }
  }
  (state.scripts || []).forEach((s) => {
    if (scripts.some((x) => x.name === s.name)) return;
    scripts.push({ name: s.name || '未命名', content: String(s.content || ''), source: '草稿', enabled: true });
  });

  const scope = (state.settings && state.settings.regexScope) === 'global' ? 'global' : 'character';
  const regexes = (scope === 'global' ? getRegexList() : getScopedRegexList(state)).map((r) => ({
    name: String(r.scriptName || '未命名'),
    find: String(r.findRegex || ''),
    replace: String(r.replaceString || ''),
    placement: Array.isArray(r.placement) ? r.placement : [],
    enabled: !r.disabled,
  }));

  return { book, entries, scripts, regexes, scope };
}

export function describeResources(state) {
  const ctx = getCtx();
  const scoped = state && (state.settings && state.settings.regexScope) !== 'global';
  const regex = (scoped ? getScopedRegexList(state) : getRegexList()).map((r) => r.scriptName).filter(Boolean);
  return {
    book: resolveBookName(state),
    regex,
    mvu: (state && state.mvu) || (state && state.session && state.session.mvu) || null,
    scripts: (state.scripts || []).map((s) => s.name),
    helperAvailable: scriptHelperAvailable(),
    helperScripts: scriptHelperAvailable() ? listHelperScripts((state.settings && state.settings.scriptScope) || 'character') : [],
    helperScriptScope: (state.settings && state.settings.scriptScope) || 'character',
    goal: state.goal || null,
    hasCtx: !!ctx,
  };
}

export { resolveBookName };


/* ------------------------------ MVU 八件套 ------------------------------ */

export async function ensureMvuAssets(state) {
  if (!Array.isArray(state.scripts)) state.scripts = [];
  const fallbackNames = guessCharNames(state);

  const book = resolveBookName(state);
  // 固定住世界书名：先点 MVU、后建卡时，卡仍绑到同一本世界书，不会“条目凭空消失”
  if (state.draft && !state.draft.world) state.draft.world = book;
  if (state.settings && !state.settings.bookName) state.settings.bookName = book;

  const data = await readBook(book).catch(() => ({ entries: {} }));
  const existing = {};
  Object.keys(data.entries || {}).forEach((k) => {
    const e = data.entries[k] || {};
    existing[String(e.comment || '').trim()] = e;
  });

  // 原版双引擎：AI 只写 [InitVar]，其余条目和 zod 脚本都从它本地派生。
  const existingInit = existing['[InitVar]初始变量'] && String(existing['[InitVar]初始变量'].content || '').trim();
  const initContent = existingInit || initVarContent(fallbackNames);
  const derivedNames = charNamesFromInitVar(initContent);
  const names = derivedNames.length ? derivedNames : fallbackNames;
  const entries = [
    ['[InitVar]初始变量', initContent],
    ['[mvu_update]变量更新规则', updateRuleContent(names)],
    ['变量列表', varListContent()],
    ['[mvu_update]变量输出格式', varOutputFormatContent()],
    ['[mvu_update]变量输出格式强调', varOutputEmphasisContent()],
    ['<状态栏>占位符提醒', statusPlaceholderContent()],
  ];

  const undos = [];
  const created = [];
  const kept = [];
  for (const [name, content] of entries) {
    if (existing[name] && String(existing[name].content || '').trim()) {
      kept.push(name);
      continue;
    }
    const meta = MVU_ENTRY_META[name] || {};
    const r = await upsertWorldInfo(state, {
      action: 'upsert', kind: 'worldinfo', name,
      fields: Object.assign({}, meta, { content }),
    });
    created.push(name);
    undos.push(r.undo);
  }

  // 第 0 件：MVU 运行时 bundle 脚本（原 v329 叫「MVU」，id 固定，必须和变量结构一起在）
  const runtimeAt = state.scripts.findIndex((s) =>
    s && (s.id === MVU_RUNTIME_SCRIPT_ID || s.name === MVU_RUNTIME_SCRIPT_NAME
      || /MagVarUpdate\/artifact\/bundle\.js/.test(String(s.content || ''))));
  if (runtimeAt < 0) {
    const r = await upsertScript(state, {
      action: 'upsert', kind: 'script', name: MVU_RUNTIME_SCRIPT_NAME,
      fields: {
        content: MVU_RUNTIME_BUNDLE, id: MVU_RUNTIME_SCRIPT_ID, info: '',
        button: MVU_RUNTIME_BUTTON, data: {},
      },
    });
    created.push(MVU_RUNTIME_SCRIPT_NAME);
    undos.push(r.undo);
  } else {
    state.scripts[runtimeAt] = Object.assign({}, state.scripts[runtimeAt], {
      name: MVU_RUNTIME_SCRIPT_NAME, id: MVU_RUNTIME_SCRIPT_ID,
      content: state.scripts[runtimeAt].content || MVU_RUNTIME_BUNDLE,
      button: state.scripts[runtimeAt].button || MVU_RUNTIME_BUTTON,
    });
    kept.push('MVU 运行时脚本');
  }

  // 第 1 件：变量结构脚本（只有缺的时候才补，避免覆盖模型按卡写的 schema）
  const schemaAt = state.scripts.findIndex((s) =>
    s && (/变量结构|mvu.*schema|schema.*mvu|InitVar.*结构/i.test(s.name || '')
      || /registerMvuSchema|z\.object/.test(String(s.content || ''))));
  const hasSchema = schemaAt >= 0;
  if (!hasSchema) {
    const r = await upsertScript(state, {
      action: 'upsert', kind: 'script', name: MVU_SCHEMA_SCRIPT_NAME,
      fields: { content: buildMvuSchemaScript(initContent, names), id: MVU_SCHEMA_SCRIPT_ID, info: '按 [InitVar] 初始变量自动派生的 MVU 变量结构脚本。' },
    });
    created.push(MVU_SCHEMA_SCRIPT_NAME);
    undos.push(r.undo);
  } else {
    // 原 v329 的固定名是「变量结构」、id=mvu-schema；旧稿里的 [InitVar]变量结构 归一化
    state.scripts[schemaAt] = Object.assign({}, state.scripts[schemaAt], {
      name: MVU_SCHEMA_SCRIPT_NAME, id: MVU_SCHEMA_SCRIPT_ID,
    });
    kept.push('变量结构脚本');
  }

  // MVU 固定正则必须进角色卡，不能落全局：旧存档如果选了 global，先把固定条迁回卡内，再补缺失。
  if (!state.settings) state.settings = {};
  const fixed = fixedRegexes(defaultStatusBarHtml());
  const fixedNames = new Set(fixed.map((r) => r.name));
  if (state.settings.regexScope !== 'character') {
    const scoped = getScopedRegexList(state);
    const globals = getRegexList();
    let migrated = 0;
    for (let i = globals.length - 1; i >= 0; i -= 1) {
      const g = globals[i];
      const name = String((g && g.scriptName) || '').trim();
      if (!fixedNames.has(name)) continue;
      if (!scoped.some((r) => String(r.scriptName || '').trim() === name)) {
        scoped.push(JSON.parse(JSON.stringify(g)));
      }
      globals.splice(i, 1);
      migrated += 1;
    }
    state.settings.regexScope = 'character';
    if (migrated) saveSettings();
  }

  for (const rx of fixed) {
    const scoped = getScopedRegexList(state);
    if (scoped.some((r) => String(r.scriptName || '').trim() === rx.name)) { kept.push(rx.name); continue; }
    const r = await upsertRegex(state, {
      action: 'upsert', kind: 'regex', name: rx.name,
      fields: {
        find: rx.find, replace: rx.replace, flags: rx.flags, placement: rx.placement,
        promptOnly: rx.promptOnly, markdownOnly: rx.markdownOnly, runOnEdit: rx.runOnEdit,
        minDepth: rx.minDepth, id: rx.id,
      },
    });
    created.push(rx.name);
    undos.push(r.undo);
  }
  if (state.settings.regexScope !== 'global') await persistScopedRegexes(state);
  if (state.session) {
    state.session.mvu = {
      book,
      entries: entries.length,
      script: hasSchema ? '已存在' : MVU_SCHEMA_SCRIPT_NAME,
      regex: fixed.length,
      scope: state.settings.regexScope || 'character',
      at: Date.now(),
    };
  }

  const scopeNote = state.settings.regexScope === 'global' ? '全局正则' : '卡内正则（已写入角色扩展并允许启用）';
  return {
    ok: true,
    message: 'MVU 已就位：世界书 ' + (created.filter((x) => !fixedNames.has(x)).length ? '新建 ' + created.filter((x) => !fixedNames.has(x)).join('、') : '6 条已齐')
      + '；变量结构脚本 ' + (hasSchema ? '已存在，保留原稿' : '已补 ' + MVU_SCHEMA_SCRIPT_NAME)
      + '；' + scopeNote + ' 6 条'
      + (kept.length ? '（已有的 ' + kept.length + ' 项保留未覆盖）' : '')
      + '。世界书「' + book + '」已绑定到当前草稿。',
    undo: async () => { for (let i = undos.length - 1; i >= 0; i -= 1) { try { await undos[i](); } catch (_) { /* ignore */ } } },
  };
}

/* ------------------------------ 正则体检 ------------------------------ */

function compileFindRegex(raw) {
  const text = String(raw || '').trim();
  if (!text) throw new Error('find 为空');
  if (text.startsWith('/') && text.lastIndexOf('/') > 0) {
    const last = text.lastIndexOf('/');
    return new RegExp(text.slice(1, last), text.slice(last + 1));
  }
  return new RegExp(text, 'g');
}

export function inspectRegexes(state) {
  const list = (state && (state.settings && state.settings.regexScope) !== 'global') ? getScopedRegexList(state) : getRegexList();
  const issues = [];
  const names = {};
  list.forEach((r) => {
    const name = String(r.scriptName || '').trim() || '未命名';
    names[name] = (names[name] || 0) + 1;
    try { compileFindRegex(r.findRegex); } catch (err) {
      issues.push('「' + name + '」编译失败：' + (err.message || err));
    }
    if (!Array.isArray(r.placement) || !r.placement.length) issues.push('「' + name + '」没有生效位置');
  });
  Object.keys(names).forEach((n) => { if (names[n] > 1) issues.push('「' + n + '」同名出现 ' + names[n] + ' 次'); });
  return issues;
}
