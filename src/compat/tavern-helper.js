/**
 * 329.59 宿主兼容层
 *
 * 原脚本原本跑在「酒馆助手 / JS-Slash-Runner」的脚本 iframe 里，依赖一批全局函数。
 * 这里把这些名字补到酒馆顶层 window 上：能代理到已安装的酒馆助手就代理，
 * 没有就回退到酒馆原生 getContext / REST，最后才用最小内存实现兜底。
 *
 * 只补 API，不改原脚本行为。
 */
import { getCtx, postJson, generate as stGenerate, generateStream, getStreamProfile } from '../st.js';
/* 世界书 REST 兜底：只在原生 TavernHelper 对应 API 缺失或抛错时使用。
   注意 ST 世界书磁盘字段是 disable（true=禁用），助手格式是 enabled，必须显式转换。 */
function _wbPosNum(raw) {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  const t = String((raw && raw.type) || raw || '').toLowerCase();
  if (t === 'before_character_definition' || t === 'before_char' || t === '角色定义前') return 0;
  if (t === 'after_character_definition' || t === 'after_char' || t === '角色定义后') return 1;
  if (t === 'before_author_note' || t === 'before_an' || t === '作者注释前') return 2;
  if (t === 'after_author_note' || t === 'after_an' || t === '作者注释后') return 3;
  if (t === 'before_example_messages' || t === 'before_example' || t === '示例前') return 5;
  if (t === 'after_example_messages' || t === 'after_example' || t === '示例后') return 6;
  // ★3.1.65：outlet（出口）此前遗漏，'outlet'/7 会被兜底成 atDepth=4，导致 {{outlet::X}} 失效
  if (t === 'outlet' || t === '出口') return 7;
  return 4;
}
function _wbRoleNum(raw) {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  return String(raw || 'system').toLowerCase() === 'user' ? 1 : String(raw || '').toLowerCase() === 'assistant' ? 2 : 0;
}
function _wbToStEntry(e, index) {
  const src = (e && typeof e === 'object') ? e : {};
  const strat = (src.strategy && typeof src.strategy === 'object') ? src.strategy : {};
  const pos = (src.position && typeof src.position === 'object') ? src.position : {};
  const rec = (src.recursion && typeof src.recursion === 'object') ? src.recursion : {};
  const keys = Array.isArray(src.keys) ? src.keys : (Array.isArray(strat.keys) ? strat.keys : (Array.isArray(src.key) ? src.key : []));
  const secKeys = Array.isArray(src.secondary_keys) ? src.secondary_keys
    : (Array.isArray(src.keysecondary) ? src.keysecondary
    : (Array.isArray(strat.keys_secondary && strat.keys_secondary.keys) ? strat.keys_secondary.keys : []));
  const posNum = _wbPosNum(pos.type !== undefined ? pos.type : (src.position_num !== undefined ? src.position_num : src.position));
  const enabled = (src.enabled !== undefined ? !!src.enabled : !src.disable);
  return {
    uid: Number.isFinite(Number(src.uid)) ? Number(src.uid) : index,
    key: keys.filter((k) => typeof k === 'string' && k),
    keysecondary: secKeys.filter((k) => typeof k === 'string' && k),
    comment: String(src.name || src.comment || src.title || ('条目' + (index + 1))),
    content: String(src.content || ''),
    constant: (strat.type ? strat.type === 'constant' : !!src.constant),
    selective: (src.selective !== undefined ? !!src.selective : true),
    order: Number(pos.order !== undefined ? pos.order : (src.order !== undefined ? src.order : (src.insertion_order !== undefined ? src.insertion_order : 100))) || 0,
    position: posNum,
    disable: !enabled,
    depth: Number(pos.depth !== undefined ? pos.depth : (src.depth !== undefined ? src.depth : 4)) || 0,
    role: _wbRoleNum(pos.role !== undefined ? pos.role : src.role),
    // ★3.1.65：outlet 条目必须带 outletName，否则酒馆 world-info.js 的 outlet 分支会
    //   console.warn "no outlet name" 并整条跳过（内容直接丢失）。
    outletName: String(
      src.outletName ||
      (src.extensions && src.extensions.outlet_name) ||
      (src.extensions && src.extensions.outletName) ||
      ''
    ),
    probability: Number(src.probability !== undefined ? src.probability : 100) || 0,
    useProbability: (src.useProbability !== undefined ? !!src.useProbability : true),
    excludeRecursion: !!(rec.prevent_outgoing !== undefined ? rec.prevent_outgoing : src.excludeRecursion),
    preventRecursion: !!(rec.prevent_incoming !== undefined ? rec.prevent_incoming : src.preventRecursion),
    delayUntilRecursion: Number(rec.delay_until !== undefined ? rec.delay_until : (src.delayUntilRecursion || 0)) || 0,
    group: String(src.group || ''),
    groupOverride: !!src.groupOverride,
    groupWeight: Number(src.groupWeight !== undefined ? src.groupWeight : 100) || 100,
    scanDepth: (src.scanDepth !== undefined ? src.scanDepth : null),
    caseSensitive: (src.caseSensitive !== undefined ? src.caseSensitive : null),
    matchWholeWords: (src.matchWholeWords !== undefined ? src.matchWholeWords : null),
    vectorized: !!src.vectorized,
    extensions: (src.extensions && typeof src.extensions === 'object') ? src.extensions : {},
    extra: (src.extra && typeof src.extra === 'object') ? src.extra : {},
  };
}
async function readBook(name) {
  const data = await postJson('/api/worldinfo/get', { name });
  return { entries: (data && data.entries) || {} };
}
async function writeBook(name, data) {
  const entries = (data && data.entries) || {};
  const out = {};
  Object.keys(entries).forEach((uid, i) => {
    out[uid] = _wbToStEntry(entries[uid], Number.isFinite(Number(uid)) ? Number(uid) : i);
  });
  await postJson('/api/worldinfo/edit', { name, data: { entries: out } });
}

const native = {};
const generationAborts = new Map();
let streamSeq = 0;

function ctx() { return getCtx(); }
function th() {
  try { return window.TavernHelper || null; } catch (_) { return null; }
}
const COMPAT_GLOBALS = new Set([
  'eventOn', 'eventEmit', 'getVariables', 'setVariables', 'insertOrAssignVariables',
  'getChatMessages', 'setChatMessages', 'createChatMessages', 'getCurrentMessageId', 'getLastMessageId',
  'generate', 'generateRaw', 'stopGenerationById', 'getWorldbook', 'createWorldbook', 'updateWorldbookWith',
  'createWorldbookEntries', 'deleteWorldbookEntries', 'createCharacter', 'getCharData', 'getCharWorldbookNames',
  'rebindCharWorldbooks', 'replaceCharacter', 'substitudeMacros', 'triggerSlash', 'getButtonEvent'
]);
function pick(name) {
  const t = th();
  if (t && typeof t[name] === 'function') return t[name].bind(t);
  if (!COMPAT_GLOBALS.has(name) && typeof window[name] === 'function') return window[name].bind(window);
  return null;
}
function hasTavernHelper() { const t = th(); return !!(t && typeof t.generate === 'function'); }

/* ---------------- 事件 ---------------- */
function eventTypes() {
  const c = ctx();
  return (c && c.eventTypes) || window.event_types || {};
}
function eventOn(eventName, handler) {
  const direct = pick('eventOn');
  if (direct && !native._installedEventOn) return direct(eventName, handler);
  const c = ctx();
  const es = c && c.eventSource;
  if (es && typeof es.on === 'function') {
    es.on(eventName, handler);
    return () => { try { es.removeListener(eventName, handler); } catch (_) { /* ignore */ } };
  }
  return () => {};
}
function eventEmit(eventName, ...args) {
  const c = ctx();
  const es = c && c.eventSource;
  if (es && typeof es.emit === 'function') { try { es.emit(eventName, ...args); } catch (_) { /* ignore */ } }
}

/* ---------------- 聊天 ---------------- */
function chatArray() {
  const c = ctx();
  return (c && Array.isArray(c.chat)) ? c.chat : [];
}
function getCurrentMessageId() {
  const fn = pick('getCurrentMessageId');
  if (fn) { try { return fn(); } catch (_) { /* ignore */ } }
  return Math.max(0, chatArray().length - 1);
}
function getLastMessageId() {
  const fn = pick('getLastMessageId');
  if (fn) { try { return fn(); } catch (_) { /* ignore */ } }
  return Math.max(0, chatArray().length - 1);
}
function toTavernMessage(m, id) {
  const role = m && (m.role || (m.is_user ? 'user' : (m.is_system ? 'system' : 'assistant')));
  return {
    message_id: id,
    id,
    name: (m && m.name) || '',
    role: role === 'user' ? 'user' : (role === 'system' ? 'system' : 'assistant'),
    is_user: !!(m && m.is_user),
    is_system: !!(m && m.is_system),
    message: String((m && (m.mes ?? m.message)) || ''),
    data: (m && m.data) || {},
    extra: (m && m.extra) || {},
  };
}
function getChatMessages(range, option) {
  const fn = pick('getChatMessages');
  if (fn) { try { return fn(range, option); } catch (_) { /* ignore */ } }
  const chat = chatArray();
  let start = 0;
  let end = chat.length - 1;
  if (typeof range === 'number') { start = range; end = range; }
  else if (typeof range === 'string' && range.trim()) {
    const parts = range.split('-').map((x) => x.trim());
    if (parts.length === 2) { start = Number(parts[0]); end = Number(parts[1]); }
    else if (parts.length === 1) { start = end = Number(parts[0]); }
  }
  if (start < 0) start = chat.length + start;
  if (end < 0) end = chat.length + end;
  if (end < start) [start, end] = [end, start];
  const out = [];
  for (let i = Math.max(0, start); i <= Math.min(chat.length - 1, end); i += 1) {
    if (option && option.role && option.role !== toTavernMessage(chat[i], i).role) continue;
    out.push(toTavernMessage(chat[i], i));
  }
  return out;
}
async function setChatMessages(ids, messages, options) {
  const fn = pick('setChatMessages');
  if (fn) return fn(ids, messages, options);
  const c = ctx();
  const chat = chatArray();
  const list = Array.isArray(ids) ? ids : [ids];
  const msgList = Array.isArray(messages) ? messages : [messages];
  list.forEach((id, i) => {
    const at = Number(id);
    const m = msgList[i] || msgList[0];
    if (!chat[at] || !m) return;
    if (m.message != null) chat[at].mes = String(m.message);
    if (m.role) chat[at].is_user = m.role === 'user';
    if (m.data != null) chat[at].data = m.data;
  });
  try { if (c && typeof c.saveChat === 'function') await c.saveChat(); } catch (_) { /* ignore */ }
  try { if (c && typeof c.saveMetadata === 'function') await c.saveMetadata(); } catch (_) { /* ignore */ }
  eventEmit(eventTypes().MESSAGE_UPDATED, list);
}
async function createChatMessages(msgs, options) {
  const fn = pick('createChatMessages');
  if (fn) return fn(msgs, options);
  const c = ctx();
  const chat = chatArray();
  (Array.isArray(msgs) ? msgs : [msgs]).forEach((m) => {
    if (!m) return;
    chat.push({ mes: String(m.message || ''), is_user: m.role === 'user', is_system: m.role === 'system', name: m.name || '', data: m.data || {} });
  });
  try { if (c && typeof c.saveChat === 'function') await c.saveChat(); } catch (_) { /* ignore */ }
  return [];
}

/* ---------------- 生成 ---------------- */
function textOf(result) {
  if (result == null) return '';
  if (typeof result === 'string') return result;
  if (typeof result === 'object') {
    if (typeof result.content === 'string') return result.content;
    if (typeof result.text === 'string') return result.text;
    if (typeof result.message === 'string') return result.message;
  }
  return String(result);
}
function extractRawPrompt(config) {
  if (typeof config === 'string') return { system: '', prompt: config };
  const c = config || {};
  let system = String(c.systemPrompt || c.system_prompt || '');
  let prompt = String(c.user_input || c.prompt || '');
  if (Array.isArray(c.ordered_prompts)) {
    const sys = c.ordered_prompts.filter((x) => x && x.role === 'system').map((x) => x.content).filter(Boolean).join('\n\n');
    const user = c.ordered_prompts.filter((x) => x && x.role !== 'system').map((x) => x.content).filter(Boolean).join('\n\n');
    if (sys) system = sys;
    if (user) prompt = user;
  }
  return { system, prompt: prompt || String(c.prompt || '') };
}
async function nativeGenerate(config) {
  const c = ctx();
  const { system, prompt } = extractRawPrompt(config);
  const full = system ? (system + '\n\n' + prompt) : prompt;
  const stream = !!(config && config.should_stream) && !!(getStreamProfile());
  if (stream) {
    const genId = String((config && config.generation_id) || ('cw-' + (++streamSeq)));
    const controller = new AbortController();
    generationAborts.set(genId, controller);
    try {
      const text = await generateStream(full, (delta, fullText) => {
        eventEmit('iframe_events::STREAM_TOKEN_RECEIVED_FULLY', fullText, genId);
      }, controller.signal, null);
      eventEmit('iframe_events::STREAM_TOKEN_RECEIVED_FULLY', text, genId);
      return text;
    } finally {
      generationAborts.delete(genId);
    }
  }
  if (c && typeof c.generateRaw === 'function') {
    try {
      const r = await c.generateRaw({ prompt, systemPrompt: system, responseLength: 4096, trimNames: false });
      return textOf(r);
    } catch (_) { /* fall through */ }
  }
  if (c && typeof c.generateQuietPrompt === 'function') {
    const r = await c.generateQuietPrompt({ quietPrompt: full, quietName: '写卡器', responseLength: 4096, removeReasoning: true });
    return textOf(r);
  }
  return stGenerate(full);
}
function generate(config) {
  const direct = pick('generate');
  if (direct && !native._installedGenerate) {
    try { return direct(config); } catch (_) { /* fall through */ }
  }
  return nativeGenerate(config);
}
function generateRaw(config) {
  const direct = pick('generateRaw');
  if (direct && !native._installedGenerateRaw) {
    try { return direct(config); } catch (_) { /* fall through */ }
  }
  if (th() && typeof th().generateRaw === 'function') {
    try { return th().generateRaw(config); } catch (_) { /* fall through */ }
  }
  return nativeGenerate(config);
}
function stopGenerationById(id) {
  const direct = pick('stopGenerationById');
  if (direct && !native._installedStop) { try { return direct(id); } catch (_) { /* ignore */ } }
  const a = generationAborts.get(String(id));
  if (a) { try { a.abort(); } catch (_) { /* ignore */ } }
  const c = ctx();
  if (c && typeof c.stopGeneration === 'function') { try { return c.stopGeneration(); } catch (_) { /* ignore */ } }
}

/* ---------------- 变量 ---------------- */
const memVars = { global: {}, character: {}, chat: {}, script: {} };
function getVariables(opt) {
  const direct = pick('getVariables');
  if (direct && !native._installedVars) { try { return direct(opt); } catch (_) { /* fall through */ } }
  const type = String((opt && opt.type) || 'chat');
  const c = ctx();
  if (type === 'character') {
    const ch = c && c.characters && c.characters[c.characterId];
    return (ch && ch.data && ch.data.extensions && ch.data.extensions.variables) || {};
  }
  if (type === 'global') return (c && c.extensionSettings && c.extensionSettings.variables) || {};
  if (type === 'chat') return (c && c.chatMetadata && c.chatMetadata.variables) || {};
  return memVars[type] || {};
}
function setVariables(vars, opt) {
  const direct = pick('setVariables');
  if (direct && !native._installedVars) { try { return direct(vars, opt); } catch (_) { /* fall through */ } }
  const type = String((opt && opt.type) || 'chat');
  const c = ctx();
  if (type === 'chat' && c && c.chatMetadata) c.chatMetadata.variables = JSON.parse(JSON.stringify(vars || {}));
  else if (type === 'global' && c && c.extensionSettings) c.extensionSettings.variables = JSON.parse(JSON.stringify(vars || {}));
  else memVars[type] = JSON.parse(JSON.stringify(vars || {}));
}
function insertOrAssignVariables(vars, opt) {
  const direct = pick('insertOrAssignVariables');
  if (direct) { try { return direct(vars, opt); } catch (_) { /* fall through */ } }
  const cur = getVariables(opt) || {};
  setVariables(Object.assign({}, cur, vars || {}), opt);
}

/* ---------------- 世界书 ---------------- */
function entryArray(raw) {
  const entries = (raw && raw.entries) || {};
  return Object.keys(entries)
    .sort((a, b) => Number(a) - Number(b))
    .map((uid) => Object.assign({ uid: Number(uid) }, entries[uid]));
}
function entriesObject(list, old) {
  const base = (old && old.entries) || {};
  const out = {};
  (Array.isArray(list) ? list : []).forEach((e, i) => {
    const uid = e && e.uid != null ? Number(e.uid) : i;
    out[uid] = Object.assign({}, base[uid] || {}, e, { uid });
  });
  return out;
}
async function getWorldbook(name) {
  const direct = pick('getWorldbook');
  if (direct) {
    try { const r = await direct(name); if (r) return Array.isArray(r) ? r : entryArray(r); } catch (_) { /* fall through */ }
  }
  const data = await readBook(name);
  return entryArray(data);
}
async function createWorldbook(name, entries) {
  const direct = pick('createWorldbook');
  if (direct) {
    try { return await direct(name, entries); } catch (_) { /* fall through */ }
  }
  const existing = await readBook(name).catch(() => ({ entries: {} }));
  if (existing && existing.entries && Object.keys(existing.entries).length) return;
  await writeBook(name, { entries: entriesObject(entries || [], null) });
}
async function updateWorldbookWith(name, updater, options) {
  const direct = pick('updateWorldbookWith');
  if (direct) { try { return await direct(name, updater, options); } catch (_) { /* fall through */ } }
  const data = await readBook(name);
  const before = entryArray(data);
  const after = await updater(before);
  await writeBook(name, { entries: entriesObject(Array.isArray(after) ? after : before, data) });
}
async function createWorldbookEntries(name, entries, options) {
  const direct = pick('createWorldbookEntries');
  if (direct) { try { return await direct(name, entries, options); } catch (_) { /* fall through */ } }
  const data = await readBook(name).catch(() => ({ entries: {} }));
  const old = entryArray(data);
  await writeBook(name, { entries: entriesObject(old.concat(Array.isArray(entries) ? entries : []), data) });
}
async function deleteWorldbookEntries(name, predicate, options) {
  const direct = pick('deleteWorldbookEntries');
  if (direct) { try { return await direct(name, predicate, options); } catch (_) { /* fall through */ } }
  const data = await readBook(name);
  const before = entryArray(data);
  const after = typeof predicate === 'function' ? before.filter((e) => !predicate(e)) : before.filter((e) => !(predicate || []).includes(e.uid));
  await writeBook(name, { entries: entriesObject(after, data) });
}

/* ---------------- 角色卡 ---------------- */
function currentChar() {
  const c = ctx();
  return (c && c.characters && c.characters[c.characterId]) || null;
}
function charDataOf(ch) {
  if (!ch) return null;
  return ch.data || ch;
}
async function createCharacter(name, opts) {
  const direct = pick('createCharacter');
  if (direct && !native._installedChar) {
    try { return await direct(name, opts); } catch (_) { /* fall through */ }
  }
  const n = String(name || '').trim();
  if (!n) throw new Error('角色名为空');
  const fd = new FormData();
  fd.append('ch_name', n);
  fd.append('description', '');
  fd.append('personality', '');
  fd.append('scenario', '');
  fd.append('first_mes', (opts && opts.first_messages && opts.first_messages[0]) || '');
  fd.append('mes_example', '');
  fd.append('creator_notes', '');
  fd.append('system_prompt', '');
  fd.append('post_history_instructions', '');
  fd.append('creator', 'Neohero521');
  fd.append('character_version', '1.0');
  fd.append('talkativeness', '0.5');
  fd.append('fav', 'false');
  fd.append('world', '');
  fd.append('extensions', '{}');
  fd.append('json_data', JSON.stringify({ spec: 'chara_card_v2', spec_version: '2.0', data: { name: n, description: '', personality: '', scenario: '', first_mes: (opts && opts.first_messages && opts.first_messages[0]) || '', mes_example: '', creator_notes: '', system_prompt: '', post_history_instructions: '', tags: [], creator: 'Neohero521', character_version: '1.0', extensions: {} } }));
  const c = ctx();
  const headers = (c && typeof c.getRequestHeaders === 'function') ? c.getRequestHeaders({ omitContentType: true }) : {};
  const res = await fetch('/api/characters/create', { method: 'POST', headers, body: fd, cache: 'no-cache' });
  if (!res.ok) throw new Error('创建角色失败：' + res.status);
  const avatar = String(await res.text()).trim().replace(/^"|"$/g, '');
  try { if (c && typeof c.getCharacters === 'function') await c.getCharacters(); } catch (_) { /* ignore */ }
  return avatar;
}
async function getCharData(name) {
  const direct = pick('getCharData');
  if (direct) { try { return await direct(name); } catch (_) { /* fall through */ } }
  const c = ctx();
  const chars = (c && c.characters) || [];
  const hit = chars.find((x) => x && (x.name === name || x.avatar === name));
  return hit ? charDataOf(hit) : null;
}
async function getCharWorldbookNames(scope) {
  const direct = pick('getCharWorldbookNames');
  if (direct) { try { return await direct(scope); } catch (_) { /* fall through */ } }
  const ch = currentChar();
  const d = charDataOf(ch) || {};
  const ext = d.extensions || {};
  return { primary: ext.world || d.world || '', additional: Array.isArray(ext.worlds) ? ext.worlds.slice() : [] };
}
async function rebindCharWorldbooks(scope, payload) {
  const direct = pick('rebindCharWorldbooks');
  if (direct) { try { return await direct(scope, payload); } catch (_) { /* fall through */ } }
  const ch = currentChar();
  if (!ch || !ch.avatar) throw new Error('没有当前角色，无法绑定世界书');
  const p = payload || {};
  const ext = Object.assign({}, ((charDataOf(ch) || {}).extensions || {}), { world: p.primary || '' });
  if (Array.isArray(p.additional)) ext.worlds = p.additional.slice();
  await postJson('/api/characters/merge-attributes', { avatar: ch.avatar, data: { extensions: ext, world: p.primary || '' } });
  const d = charDataOf(ch);
  if (d) {
    d.world = p.primary || '';
    d.extensions = Object.assign({}, d.extensions || {}, ext);
  }
}
async function replaceCharacterData() { throw new Error('replaceCharacter 未实现，请使用 merge-attributes 路径'); }

/* ---------------- 其它 ---------------- */
function substitudeMacros(text) {
  const direct = pick('substitudeMacros') || pick('substituteParams');
  if (direct) { try { return direct(text); } catch (_) { /* ignore */ } }
  const c = ctx();
  if (c && typeof c.substituteParams === 'function') {
    try { return c.substituteParams(text); } catch (_) { /* ignore */ }
  }
  return String(text || '');
}
function triggerSlash(cmd) {
  const direct = pick('triggerSlash');
  if (direct && !native._installedSlash) { try { return direct(cmd); } catch (_) { /* ignore */ } }
  const c = ctx();
  const exec = c && (c.executeSlashCommandsWithOptions || c.executeSlashCommands);
  if (typeof exec === 'function') {
    try { return exec.call(c, cmd, { showOutput: false }); } catch (_) { /* fall through */ }
  }
  return Promise.resolve('');
}
function getButtonEvent(name) {
  const direct = pick('getButtonEvent');
  if (direct) { try { return direct(name); } catch (_) { /* ignore */ } }
  return null;
}
function tavernEvents() {
  const types = eventTypes();
  return {
    CHAT_CHANGED: types.CHAT_CHANGED || 'chat_changed',
    MESSAGE_RECEIVED: types.MESSAGE_RECEIVED || 'message_received',
    MESSAGE_UPDATED: types.MESSAGE_UPDATED || 'message_updated',
    MESSAGE_SENT: types.MESSAGE_SENT || 'message_sent',
    GENERATION_STARTED: types.GENERATION_STARTED || 'generation_started',
    GENERATION_ENDED: types.GENERATION_ENDED || 'generation_ended',
  };
}

function define(name, value) {
  try {
    Object.defineProperty(window, name, { configurable: true, enumerable: true, writable: true, value });
  } catch (_) {
    try { window[name] = value; } catch (__) { /* ignore */ }
  }
}

export function installCompat() {
  if (window.__cwCompatInstalled) return window.__cwCompatReport;
  window.__cwCompatInstalled = true;
  native._installedEventOn = !!(th() && typeof th().eventOn === 'function');
  native._installedGenerate = !!(th() && typeof th().generate === 'function');
  native._installedGenerateRaw = false;
  native._installedStop = !!(th() && typeof th().stopGenerationById === 'function');
  native._installedVars = !!(th() && typeof th().getVariables === 'function');
  native._installedWI = !!(th() && (typeof th().updateWorldbookWith === 'function' || typeof th().getWorldbook === 'function'));
  native._installedChar = !!(th() && typeof th().createCharacter === 'function');
  native._installedSlash = !!(th() && typeof th().triggerSlash === 'function');

  define('eventOn', eventOn);
  define('eventEmit', eventEmit);
  define('tavern_events', tavernEvents());
  define('getVariables', getVariables);
  define('setVariables', setVariables);
  define('insertOrAssignVariables', insertOrAssignVariables);
  define('getChatMessages', getChatMessages);
  define('setChatMessages', setChatMessages);
  define('createChatMessages', createChatMessages);
  define('getCurrentMessageId', getCurrentMessageId);
  define('getLastMessageId', getLastMessageId);
  define('generate', generate);
  define('generateRaw', generateRaw);
  define('stopGenerationById', stopGenerationById);
  define('getWorldbook', getWorldbook);
  define('createWorldbook', createWorldbook);
  define('updateWorldbookWith', updateWorldbookWith);
  define('createWorldbookEntries', createWorldbookEntries);
  define('deleteWorldbookEntries', deleteWorldbookEntries);
  define('createCharacter', createCharacter);
  define('getCharData', getCharData);
  define('getCharWorldbookNames', getCharWorldbookNames);
  define('rebindCharWorldbooks', rebindCharWorldbooks);
  define('replaceCharacter', replaceCharacterData);
  define('substitudeMacros', substitudeMacros);
  define('triggerSlash', triggerSlash);
  define('getButtonEvent', getButtonEvent);
  define('iframe_events', {
    STREAM_TOKEN_RECEIVED_FULLY: 'iframe_events::STREAM_TOKEN_RECEIVED_FULLY',
    STREAM_TOKEN_RECEIVED: 'iframe_events::STREAM_TOKEN_RECEIVED',
    GENERATION_STARTED: 'iframe_events::GENERATION_STARTED',
    GENERATION_ENDED: 'iframe_events::GENERATION_ENDED',
  });

  const report = {
    tavernHelper: hasTavernHelper() ? 'available' : 'missing',
    worldbook: native._installedWI ? 'tavern-helper' : 'rest',
    characters: native._installedChar ? 'tavern-helper' : 'rest',
    generation: native._installedGenerate ? 'tavern-helper' : 'native',
    stream: getStreamProfile() ? 'connection-manager' : 'fallback',
  };
  window.__cwCompatReport = report;
  return report;
}

export default installCompat;
