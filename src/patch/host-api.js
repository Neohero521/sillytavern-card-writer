/**
 * host-api.js —— B1 宿主能力 REST 兜底层（3.2.3：补 PNG 头像二进制替换 + 写后角色重载）
 *
 * 3.2.3 增补（audit2/work-fix/B323.md）：
 *   - mutator 把 avatar 改成 data:image/png;base64,...（或裸 base64 PNG）时，
 *     先 merge-attributes 写字段，再 POST /api/characters/edit-avatar 换图
 *     （FormData 文件字段名必须为 avatar，另带 avatar_url=<当前 PNG 文件名>；
 *      宿主先读现有 PNG 的 chara 块再嵌入新图，故顺序必须「先 merge 再换图」）。
 *     解码后校验 PNG 魔数 \x89PNG，base64 失败/超 8MB/非 PNG 一律在任何写盘前拒绝，
 *     原 PNG 不被破坏；卡 JSON 绝不残留 dataURL，avatar 字段最终仍是文件名。
 *   - 写后重载：ctx.getOneCharacter(avatar)（public/script.js:1223，ESM 导出不在 window）
 *     → eventSource.emit('character_edited', {detail:{id, character}})
 *     （public/scripts/events.js:44；宿主 script.js:9902 同款），并核对
 *     ctx.characters[chid] 已更新；头像换图后按宿主 script.js:7518-7545 既有方式
 *     cache:'reload' 缩略图/原图并重置 <img>；任一环节缺失静默降级。
 *
 * 背景：
 *   生成文件 src/st/tavern-regex.js:307,393,458、src/st/tavern-write.js:309,368、
 *   src/st/tavern-scripts.js:94 共 5 处通过 `_tavernFn('updateCharacterWith')` 取函数，
 *   取不到直接 throw「酒馆不支持 updateCharacterWith API」，主保存流程步骤 2 必挂。
 *   该 API 是酒馆助手（JS-Slash-Runner）提供的扩展函数，SillyTavern 1.19.1 宿主源码
 *   全仓零命中（无此路由/全局），getContext() 也不暴露。
 *
 * 本模块在 main.js 之前（index.js:64-71 先 import compat 并 installCompat）把
 * `window.updateCharacterWith` 补齐为「全量读 → 交给 mutator 回写 → 落盘」的 REST 实现，
 * 语义对齐酒馆助手：
 *   JSR 源码 src/function/character.ts:357-364
 *     updateCharacterWith(nameOrId, updater) {
 *       const character = await updater(await getCharacter(nameOrId));
 *       await replaceCharacter(nameOrId, character);
 *       return character;
 *     }
 *   其中 getCharacter 把角色转成 JSR 扁平 Character（character.ts:69-113），
 *   replaceCharacter 经 fromCharacterToPayload（character.ts:139-180）POST /api/characters/edit。
 *
 * 我们的 REST 落盘选择 /api/characters/merge-attributes（而非 /edit 表单重建）：
 *   - 服务端先 readCharacterData 读回 PNG 内原始卡 JSON，再 deepMerge（src/endpoints/characters.js:1277-1305），
 *     未出现在请求里的字段一律保留，天然满足「正在被 mutator 修改的字段一个都不能丢」；
 *   - deepMerge 对数组整体替换（src/util.js:507-523，isObject 排除数组），
 *     因此 regex_scripts / alternate_greetings 等数组是替换语义，与 JSR 一致；
 *   - 官方 /update-character 斜杠命令也是同一套 JSON merge 体（public/scripts/slash-commands.js:5303-5413）。
 *
 * 只补缺失能力：window / window.parent / TavernHelper / getContext 任一解析到现成实现时
 * 一律不覆盖（解析顺序对齐 src/st/tavern-core.js:15-40 的 _tavernFn）。
 *
 * 能力探测结果写 window.__cwHostApiReport：tavern-helper | rest | none。
 * REST 兜底首次被调用、或兜底失败时，用扩展既有 toast（src/core/toast.js showToast）明确告知用户。
 */

import { showToast } from '../core/toast.js';

const FUNCTION_NAME = 'updateCharacterWith';
const REPORT_KEY = '__cwHostApiReport';
const NAMESPACE_KEY = '__cwHostApi';
const STATE_KEY = '__cwHostApiState';
const REST_BRAND = '__cwHostApiRestV1';

/* 跨模块实例幂等：index.js 用 `import('src/patch/host-api.js?ver=3.2.2')` 动态加载，
   而 src/compat/tavern-helper.js 用不带 query 的静态 import 引用本文件——浏览器把
   带/不带 ?ver 的 URL 视为两个模块记录，模块级 installed 标志不共享。用 window 上的
   全局状态 + 函数品牌标记保证第二个实例不会把「我们自己的 REST 函数」误判成酒馆助手。 */
function getGlobalState() {
  try { return window[STATE_KEY] || null; } catch (_) { return null; }
}
function setGlobalState(state) {
  try { window[STATE_KEY] = state; } catch (_) { /* ignore */ }
}

const ENDPOINTS = {
  all: '/api/characters/all',           // POST {} → 摘要数组（characters.js:1467-1479，注意不是 GET，GET 404）
  get: '/api/characters/get',          // POST {avatar_url} → 完整 V2 角色 + json_data 原文（characters.js:1481-1498,406-441）
  merge: '/api/characters/merge-attributes', // POST JSON {avatar, ...V1, data:{...V2}}（characters.js:1329-1415,1277-1305）
  editAvatar: '/api/characters/edit-avatar', // POST multipart：字段 avatar=<PNG 文件> + avatar_url=<文件名>（characters.js:1143-1183；multer single('avatar') server-main.js:269）
};

/** 头像解码后大小上限（8MB），与宿主 multer fieldSize 无关，是写卡器侧的前置保护。 */
const MAX_AVATAR_BYTES = 8 * 1024 * 1024;
const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

let installed = false;
let didDefine = false;
let originalDescriptor = null;
let lastWarnAt = 0;
let degradedAnnounced = false;
// E323：REST 占位后的后台对账（JSR 晚到）。timer 由定义者模块实例持有，restore 必清。
let reconcileTimer = null;
let adoptedExternal = false;
// 对账节奏（可经 window.__cwHostApiReconcile = { intervalMs, timeoutMs } 覆盖，便于测试/慢机）。
const RECONCILE_INTERVAL_MS = 250;
const RECONCILE_TIMEOUT_MS = 30000;

const report = {
  updateCharacterWith: 'none', // 'tavern-helper' | 'rest' | 'none'
  source: null,                // window | window.parent | TavernHelper | window.parent.TavernHelper | getContext | rest-fallback | occupied
  installedAt: null,
  degraded: false,             // 是否处于「未装酒馆助手、REST 降级」状态
  lastError: null,
  endpoints: ENDPOINTS,
  // 3.2.3 增补记账：本次 REST 调用是否真正替换了 PNG 二进制；写后重载走了哪条路。
  avatarReplaced: false,       // true=edit-avatar 成功；false=未换图（文件名/none/无头像/失败）
  reloaded: 'none',            // 'getOneCharacter' | 'event' | 'none'（优先 getOneCharacter，缺失再退事件）
  eventEmitted: false,         // 附加：character_edited 事件是否发出（即便 reloaded=getOneCharacter 也会发）
  charactersUpdated: false,    // 附加：重载后 ctx.characters[chid] 是否与新名/头像一致
  manualPatch: false,          // 附加：getOneCharacter 缺失/失败时是否自行 /get 替换了数组元素
  lastAvatarError: null,       // 附加：头像校验/上传失败原因（字段合并是否已落盘见 lastError 时序）
  // E323 对账记账：REST 占位后晚到的外部实现（JSR 4.12.2 等）被采纳的时间与来源。
  adoptedLateAt: null,         // 对账成功时刻（Date.now()）；null=尚未采纳
  adoptedFrom: null,           // 采纳时的 probeExisting().source（如 TavernHelper / window）
};

function getCtx() {
  try {
    if (window.SillyTavern && typeof window.SillyTavern.getContext === 'function') {
      return window.SillyTavern.getContext();
    }
  } catch (_) { /* ignore */ }
  try {
    if (typeof window.getContext === 'function') return window.getContext();
  } catch (_) { /* ignore */ }
  return null;
}

function safeReport() {
  try { window[REPORT_KEY] = report; } catch (_) { /* ignore */ }
  return report;
}

/** 优先用 window.fetch（测试可注入假 window.fetch），退回全局 fetch。 */
function getFetch() {
  try {
    if (typeof window !== 'undefined' && window && typeof window.fetch === 'function') return window.fetch.bind(window);
  } catch (_) { /* ignore */ }
  return fetch;
}

function getFormDataCtor() {
  try {
    if (typeof window !== 'undefined' && window && typeof window.FormData === 'function') return window.FormData;
  } catch (_) { /* ignore */ }
  return FormData;
}

function getBlobCtor() {
  try {
    if (typeof window !== 'undefined' && window && typeof window.Blob === 'function') return window.Blob;
  } catch (_) { /* ignore */ }
  return Blob;
}

function getDocument() {
  try {
    if (typeof window !== 'undefined' && window && window.document) return window.document;
  } catch (_) { /* ignore */ }
  return typeof document !== 'undefined' ? document : null;
}

async function postJson(url, body) {
  const headers = { 'Content-Type': 'application/json' };
  try {
    const ctx = getCtx();
    if (ctx && typeof ctx.getRequestHeaders === 'function') {
      Object.assign(headers, ctx.getRequestHeaders());
    }
  } catch (_) { /* ignore */ }
  const res = await getFetch()(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(body || {}),
    cache: 'no-cache',
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(url + ' HTTP ' + res.status + ' ' + String(text || '').slice(0, 200));
  }
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch (_) {
    // 个别端点成功时回纯文本（如 /create 的头像文件名），这里兜底包成对象
    return { ok: true, text };
  }
}

/**
 * multipart/form-data POST（edit-avatar 专用）。
 * 必须让浏览器自己生成带 boundary 的 Content-Type：getRequestHeaders({omitContentType:true})
 * （宿主 script.js:7526 同款），不能手动设 application/json。
 */
async function postForm(url, form) {
  const headers = {};
  try {
    const ctx = getCtx();
    if (ctx && typeof ctx.getRequestHeaders === 'function') {
      Object.assign(headers, ctx.getRequestHeaders({ omitContentType: true }) || {});
    }
  } catch (_) { /* ignore */ }
  const res = await getFetch()(url, {
    method: 'POST',
    headers,
    body: form,
    cache: 'no-cache',
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(url + ' HTTP ' + res.status + ' ' + String(text || '').slice(0, 200));
  }
  return text;
}

function isPngBytes(bytes) {
  if (!bytes || bytes.length < PNG_MAGIC.length) return false;
  for (let i = 0; i < PNG_MAGIC.length; i++) {
    if (bytes[i] !== PNG_MAGIC[i]) return false;
  }
  return true;
}

/** 解码并校验 base64 PNG；任何失败都返回 {kind:'error'}，绝不抛到调用方之外。 */
function decodePngBase64(b64) {
  const clean = String(b64 || '').replace(/\s+/g, '');
  if (!clean || !/^[A-Za-z0-9+/]*={0,2}$/.test(clean) || clean.length % 4 !== 0) {
    return { kind: 'error', message: 'base64 内容无法解析（字符或长度非法）' };
  }
  let binary;
  try {
    binary = atob(clean);
  } catch (_) {
    return { kind: 'error', message: 'base64 解码失败' };
  }
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  if (bytes.length === 0) return { kind: 'error', message: '头像内容为空' };
  if (bytes.length > MAX_AVATAR_BYTES) {
    return { kind: 'error', message: '头像解码后为 ' + bytes.length + ' 字节，超过 8MB 上限，已拒绝替换' };
  }
  if (!isPngBytes(bytes)) {
    return { kind: 'error', message: '头像不是有效的 PNG（解码后缺少 89 50 4E 47 魔数，可能是 JPEG/WebP 改后缀）' };
  }
  return { kind: 'png', bytes };
}

/**
 * 识别 mutator 写回的 avatar 值。
 * 返回：
 *   {kind:'none'}                 文件名 / 'none' / 空值 / 无法识别的裸串 → 不走二进制替换（保持原路径）
 *   {kind:'png', bytes}           data:image/png;base64 或裸 base64 PNG，可上传
 *   {kind:'error', message}       明确的 dataURL 载荷但非法（非 PNG / 解析失败 / 超大）→ 调用方必须拒绝整次写盘
 * 注意：非 PNG 的 dataURL 必须拒绝（不能静默当文件名），因为它是明确的图片载荷；
 * 而裸 base64 串无法与 'none' 这类占位值区分，只有魔数确认为 PNG 才替换，其余按普通头像值处理。
 */
function extractAvatarPayload(value) {
  if (value === undefined || value === null) return { kind: 'none' };
  if (typeof value !== 'string') return { kind: 'none' };
  const s = value.trim();
  if (!s || s === 'none' || /\.png$/i.test(s)) return { kind: 'none' };

  const dataUrlMatch = /^data:([^;,]*)(?:;[^,]*)?,([\s\S]*)$/.exec(s);
  if (dataUrlMatch) {
    const mime = (dataUrlMatch[1] || '').toLowerCase();
    if (mime !== 'image/png') {
      return { kind: 'error', message: '仅支持 PNG 头像二进制替换，收到的 MIME 为 ' + (mime || '未知') + '；已取消保存以避免损坏原头像' };
    }
    return decodePngBase64(dataUrlMatch[2]);
  }

  // 裸 base64 PNG：字符集合法且足够长才尝试解码；不是 PNG 就按普通字符串（如占位值）放行。
  if (s.length >= 8 && /^[A-Za-z0-9+/=\s]+$/.test(s)) {
    const decoded = decodePngBase64(s);
    if (decoded.kind === 'png') return decoded;
    return { kind: 'none' };
  }
  return { kind: 'none' };
}

/** 把校验通过的 PNG 字节以 multipart 上传到 edit-avatar；字段名必须是 avatar。 */
async function uploadAvatarPng(avatarFileName, bytes) {
  const FormDataCtor = getFormDataCtor();
  const BlobCtor = getBlobCtor();
  const form = new FormDataCtor();
  const blob = new BlobCtor([bytes], { type: 'image/png' });
  // 第三个参数是上传文件名；宿主落盘名以 body.avatar_url 为准（characters.js:1169），这里保持同名最直观。
  form.append('avatar', blob, avatarFileName);
  form.append('avatar_url', avatarFileName);
  await postForm(ENDPOINTS.editAvatar, form);
}

/**
 * 与 src/st/tavern-core.js:15-40 _tavernFn 相同的解析顺序。
 * 返回 { fn, source } 或 null。
 *
 * 导出供单测直接覆盖探测守卫（E323）；运行时仍只在安装/对账/入口转发时调用。
 */
export function probeExisting() {
  try {
    if (typeof window[FUNCTION_NAME] === 'function' && !window[FUNCTION_NAME][REST_BRAND]) {
      return { fn: window[FUNCTION_NAME], source: 'window' };
    }
  } catch (_) { /* ignore */ }
  try {
    // E323 修复 B：顶层窗口 window.parent === window，必须排除；且跳过本扩展自己安装的
    // REST 占位（带 __cwHostApiRestV1 品牌）。否则 REST 安装后再次探测（后台对账/入口转发）
    // 会把自家函数误报成 source:'window.parent'，并把 degraded 错翻为 false。
    const parentIsOther = !!(window.parent && window.parent !== window);
    const parentUcw = parentIsOther ? window.parent[FUNCTION_NAME] : null;
    if (parentUcw && typeof parentUcw === 'function' && !parentUcw[REST_BRAND]) {
      return { fn: parentUcw, source: 'window.parent' };
    }
  } catch (_) { /* 跨域 parent 不可读 */ }
  try {
    if (window.TavernHelper && typeof window.TavernHelper[FUNCTION_NAME] === 'function') {
      return { fn: window.TavernHelper[FUNCTION_NAME], source: 'TavernHelper' };
    }
  } catch (_) { /* ignore */ }
  try {
    if (window.parent && window.parent.TavernHelper && typeof window.parent.TavernHelper[FUNCTION_NAME] === 'function') {
      return { fn: window.parent.TavernHelper[FUNCTION_NAME], source: 'window.parent.TavernHelper' };
    }
  } catch (_) { /* ignore */ }
  try {
    const ctx = getCtx();
    if (ctx && typeof ctx[FUNCTION_NAME] === 'function') return { fn: ctx[FUNCTION_NAME], source: 'getContext' };
    if (typeof window.getContext === 'function') {
      const ctx2 = window.getContext();
      if (ctx2 && typeof ctx2[FUNCTION_NAME] === 'function') return { fn: ctx2[FUNCTION_NAME], source: 'getContext' };
    }
    if (window.parent && typeof window.parent.getContext === 'function') {
      const ctx3 = window.parent.getContext();
      if (ctx3 && typeof ctx3[FUNCTION_NAME] === 'function') return { fn: ctx3[FUNCTION_NAME], source: 'window.parent.getContext' };
    }
  } catch (_) { /* ignore */ }
  return null;
}

function isPlainObject(v) {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

/** 与宿主 src/util.js:507-523 deepMerge 同语义：普通对象递归，数组/原始值整体替换。 */
function deepMergePlain(target, source) {
  const out = Object.assign({}, target);
  if (isPlainObject(target) && isPlainObject(source)) {
    Object.keys(source).forEach((key) => {
      if (isPlainObject(source[key])) {
        out[key] = deepMergePlain(isPlainObject(target[key]) ? target[key] : {}, source[key]);
      } else {
        out[key] = source[key];
      }
    });
  }
  return out;
}

function cloneJson(v) {
  if (v === undefined) return undefined;
  return JSON.parse(JSON.stringify(v));
}

/** JSR 扁平别名 → V2 data 字段（JSR character.ts:69-113 toCharacter / :139-180 fromCharacterToPayload）。 */
const DATA_ALIASES = {
  description: 'description',
  personality: 'personality',
  scenario: 'scenario',
  mes_example: 'mes_example',
  creator: 'creator',
  creator_notes: 'creator_notes',
  creatorcomment: 'creator_notes',
  version: 'character_version',
  character_version: 'character_version',
  tags: 'tags',
  system_prompt: 'system_prompt',
  post_history_instructions: 'post_history_instructions',
};

function deriveFirstMessages(data) {
  const firstMes = (data && data.first_mes != null) ? data.first_mes : '';
  const alt = (data && Array.isArray(data.alternate_greetings)) ? data.alternate_greetings : [];
  return [firstMes, ...alt];
}

/**
 * 把 /api/characters/get 返回的 V2 角色整理成 JSR updateCharacterWith 交给 mutator 的
 * 扁平 Character 视图（对齐 JSR character.ts:69-113 toCharacter）。
 *
 * 关键：
 *  1) data 全量保留（含 character_book / extensions / 未知字段），回写时整体提交，
 *     服务端 deepMerge 落盘，不丢字段；
 *  2) 用 Proxy 让 JSR 顶层别名（description / creator_notes / version / first_messages /
 *     extensions / world…）与 V2 data.* 实时双向转发，避免「顶层别名是读时快照、mutator
 *     直改 data.* 后被旧别名覆盖」的发散问题（真机探针曾复现 creator_notes 被空串覆盖）；
 *  3) first_messages 写入按 JSR 语义拆成 first_mes=[0]、alternate_greetings=[1:]。
 */
function buildJsrView(full) {
  const target = cloneJson(full) || {};
  if (!isPlainObject(target.data)) target.data = {};
  const state = { data: target.data };

  // extensions 以 V2 的 data.extensions 为准，合并顶层遗留 extensions（V1 位置）
  const dataExt = isPlainObject(state.data.extensions) ? state.data.extensions : {};
  const topExt = isPlainObject(target.extensions) ? target.extensions : {};
  state.data.extensions = deepMergePlain(dataExt, topExt);
  target.extensions = state.data.extensions;

  // 初始派生值（Proxy 读取时也会实时计算，这里仅为对象自身属性兜底）
  target.first_messages = deriveFirstMessages(state.data);
  target.version = state.data.character_version ?? target.version ?? '';
  target.creator = state.data.creator ?? target.creator ?? '';
  target.creator_notes = target.creatorcomment ?? state.data.creator_notes ?? target.creator_notes ?? '';
  target.description = (target.description !== undefined && target.description !== null)
    ? target.description
    : (state.data.description || '');
  target.worldbook = (state.data.extensions && state.data.extensions.world) ?? target.world ?? null;
  // target.avatar 保持 /get 返回的头像文件名（characters.js:413）。
  // mutator 可能把它改成 dataURL/'none'（_sanitizeTavernAvatar）：路由始终用 /all 解析出的文件名，
  // dataURL 不进 merge 体（buildMergeBody 会剔除 data.avatar），合法 PNG 由主流程在 merge 后
  // 经 /api/characters/edit-avatar 单独换图（见 extractAvatarPayload/uploadAvatarPng）。

  return new Proxy(target, {
    get(t, prop, receiver) {
      const d = state.data;
      if (prop === 'data') return d;
      if (prop === 'extensions') return d.extensions;
      if (prop === 'first_messages') return deriveFirstMessages(d);
      if (prop === 'world' || prop === 'worldbook') return (d.extensions && d.extensions.world) ?? t.world;
      if (prop === 'name') return d.name ?? t.name;
      const dk = DATA_ALIASES[prop];
      if (dk) return d[dk] !== undefined ? d[dk] : t[prop];
      return Reflect.get(t, prop, receiver);
    },
    set(t, prop, value, receiver) {
      const d = state.data;
      if (prop === 'data') {
        state.data = isPlainObject(value) ? value : d;
        t.data = state.data;
        return true;
      }
      if (prop === 'extensions') {
        if (isPlainObject(value)) {
          d.extensions = value;
          t.extensions = value;
        }
        return true;
      }
      if (prop === 'first_messages') {
        if (Array.isArray(value)) {
          d.first_mes = value[0] != null ? String(value[0]) : '';
          d.alternate_greetings = value.slice(1).map((x) => (x == null ? '' : String(x)));
        }
        t.first_messages = value;
        return true;
      }
      if (prop === 'world' || prop === 'worldbook') {
        if (!isPlainObject(d.extensions)) d.extensions = {};
        d.extensions.world = value;
        t[prop] = value;
        return true;
      }
      if (prop === 'name') {
        d.name = value;
        t.name = value;
        return true;
      }
      const dk = DATA_ALIASES[prop];
      if (dk) {
        d[dk] = value;
        t[prop] = value;
        return true;
      }
      t[prop] = value;
      return true;
    },
    has(t, prop) {
      if (prop === 'data' || prop === 'extensions' || prop === 'first_messages'
        || prop === 'world' || prop === 'worldbook' || prop === 'name' || DATA_ALIASES[prop]) {
        return true;
      }
      return Reflect.has(t, prop);
    },
  });
}

async function resolveAvatar(identifier) {
  let avatar = null;
  let name = null;
  if (identifier && typeof identifier === 'object') {
    avatar = identifier.avatar || identifier.avatar_url || null;
    name = identifier.name || identifier.ch_name || null;
  } else if (typeof identifier === 'string') {
    const s = identifier.trim();
    if (/\.png$/i.test(s)) avatar = s;
    else name = s;
  }

  // /api/characters/all 是 POST 且体为 {}（characters.js:1467；真机实测 GET 404，audit2/08 §4.2）
  const list = await postJson(ENDPOINTS.all, {});
  const arr = Array.isArray(list) ? list : [];

  let hit = null;
  if (avatar) {
    const bare = avatar.replace(/\.png$/i, '');
    hit = arr.find((c) => c && (c.avatar === avatar || c.name === bare));
  }
  if (!hit && name) {
    hit = arr.find((c) => c && c.name === name)
      || arr.find((c) => c && typeof c.name === 'string' && c.name.toLowerCase() === name.toLowerCase());
  }
  if (!hit) {
    throw new Error('角色卡不存在或角色列表未就绪：' + String(identifier));
  }
  return { avatar: hit.avatar, name: hit.name || name };
}

/**
 * 把 mutator 改完的 JSR 视图转回 merge-attributes 请求体。
 * out 是 buildJsrView 返回的 Proxy：顶层别名的写入已实时转发进完整 data，
 * first_messages 已拆成 data.first_mes / data.alternate_greetings，因此这里以 data 为唯一规范源。
 */
function buildMergeBody(avatar, out) {
  const data = isPlainObject(out.data) ? out.data : {};
  if (!isPlainObject(data.extensions)) data.extensions = {};

  // 防御：若调用方传入的是普通对象（非 Proxy 视图，如 replaceCharacterData 的 patch 合并结果），
  // 且 extensions 是另一份对象，按宿主 deepMerge 语义合并（数组整体替换、对象递归）。
  if (isPlainObject(out.extensions) && out.extensions !== data.extensions) {
    data.extensions = deepMergePlain(data.extensions, out.extensions);
  }
  // 防御：普通对象路径下 first_messages 仍可能是数组
  if (Array.isArray(out.first_messages) && !Array.isArray(data.alternate_greetings)) {
    data.first_mes = out.first_messages[0] != null ? String(out.first_messages[0]) : '';
    data.alternate_greetings = out.first_messages.slice(1).map((x) => (x == null ? '' : String(x)));
  }

  const firstMes = data.first_mes ?? '';
  const altGreetings = Array.isArray(data.alternate_greetings) ? data.alternate_greetings : [];
  // 注意：out.avatar 可能是 dataURL 或 'none'（_sanitizeTavernAvatar）。merge 路径不接收图片文件，
  // 路由用的 body.avatar 始终是 /all 解析出的文件名；头像二进制由 edit-avatar 单独换图。
  // 这里还要兜住 mutator 直接写 data.avatar=dataURL 的情况：V2 data 内不存在 avatar 字段，
  // 一旦 deepMerge 进 PNG 的 chara 块就会永久残留巨型 base64，必须在发请求前剔除。
  if (isPlainObject(data) && typeof data.avatar === 'string' && /^data:/i.test(data.avatar)) {
    delete data.avatar;
  }

  const body = {
    avatar, // 服务端用它定位 PNG（characters.js:1403）；同值合并进卡 JSON 无害（audit2/08 §4.3），且绝不是 dataURL
    // —— V1 顶层镜像（merge 是深合并，缺省字段不会被清空；这里显式同步保证两套一致）——
    name: out.name || data.name || '',
    description: data.description || '',
    first_mes: firstMes,
    alternate_greetings: altGreetings,
    personality: data.personality || '',
    scenario: data.scenario || '',
    mes_example: data.mes_example || '',
    creator: data.creator || '',
    creator_notes: data.creator_notes || '',
    creatorcomment: data.creator_notes || '',
    character_version: data.character_version || '',
    tags: Array.isArray(data.tags) ? data.tags : [],
    system_prompt: data.system_prompt || '',
    post_history_instructions: data.post_history_instructions || '',
    talkativeness: (data.extensions && data.extensions.talkativeness) ?? 0.5,
    fav: !!(data.extensions && data.extensions.fav),
    world: (data.extensions && data.extensions.world) || '',
    extensions: data.extensions,
    // —— V2 完整 data（全量克隆 + mutator 修改，服务端 deepMerge 进原始卡）——
    data,
  };

  // 保留聊天/创建时间等卡内顶层字段（/get 已规范化，characters.js:418,554）
  if (out.chat !== undefined) body.chat = out.chat;
  if (out.create_date !== undefined) body.create_date = out.create_date;

  return body;
}

/** 按 avatar 文件名在宿主 characters 数组里定位下标；优先信任与 avatar 匹配的当前角色 id。 */
function findCharacterIndex(chars, avatar, preferredId) {
  if (!Array.isArray(chars)) return null;
  if (avatar) {
    const hit = chars.findIndex((c) => c && c.avatar === avatar);
    if (hit >= 0) return hit;
  }
  if (Number.isInteger(preferredId) && chars[preferredId]) return preferredId;
  return null;
}

/**
 * 头像换图后清浏览器图片缓存。完全复刻宿主 script.js:7518-7545 的既有做法：
 * 用 getThumbnailUrl('avatar', file)（无 t 参数的正式 URL）以 cache:'reload' 拉一次缩略图与
 * /characters/<file> 原图，再把页面上 src 前缀匹配的 <img> 重置 src 强制重绘。
 * 不另造时间戳/版本号机制；getThumbnailUrl 缺失时用同形 URL 兜底。
 */
async function bustAvatarImageCache(avatar) {
  if (!avatar) return;
  try {
    const ctx = getCtx();
    let thumbUrl;
    if (ctx && typeof ctx.getThumbnailUrl === 'function') {
      thumbUrl = ctx.getThumbnailUrl('avatar', avatar, false);
    } else {
      thumbUrl = '/thumbnail?type=avatar&file=' + encodeURIComponent(avatar);
    }
    const fetchImpl = getFetch();
    await fetchImpl(thumbUrl, { method: 'GET', cache: 'reload' }).catch(() => {});
    await fetchImpl('/characters/' + encodeURIComponent(avatar), { method: 'GET', cache: 'reload' }).catch(() => {});

    const doc = getDocument();
    if (doc && typeof doc.querySelectorAll === 'function') {
      const safePrefix = String(thumbUrl).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
      const imgs = doc.querySelectorAll('img[src^="' + safePrefix + '"]');
      for (const img of Array.from(imgs || [])) {
        try {
          const originalSrc = img.src;
          img.src = '';
          img.src = originalSrc;
        } catch (_) { /* 单个图片重置失败不影响其它 */ }
      }
    }
  } catch (_) { /* 缓存清理失败不影响落盘结果 */ }
}

/**
 * 写后重载当前角色，保证宿主内存 characters[chid] 与界面立即是新值，无需手动刷新页面。
 * 降级顺序（任一环节缺失/抛错都静默继续，绝不让刷新失败覆盖保存成功）：
 *   1) ctx.getCharacters() 刷列表（旧版可能没有）；
 *   2) ctx.getOneCharacter(avatar)（public/script.js:1223，ESM 导出不挂 window，只能走 getContext）；
 *   3) eventSource.emit('character_edited', {detail:{id, character}})（宿主 script.js:9902 同款）；
 *   4) 核对 ctx.characters[chid] 的 name/avatar。
 * report.reloaded 取最强可用通道：getOneCharacter 调用成功 → 'getOneCharacter'；
 * 否则事件发出 → 'event'；都没有 → 'none'。
 */
async function reloadAfterWrite(avatar, mergedName) {
  const result = {
    reloaded: 'none',
    eventEmitted: false,
    charactersUpdated: false,
    manualPatch: false,
    chid: null,
  };
  try {
    const ctxBefore = getCtx();
    if (ctxBefore && typeof ctxBefore.getCharacters === 'function') {
      try { await ctxBefore.getCharacters(); } catch (_) { /* 列表刷新失败继续 */ }
    }
    // getCharacters 可能整体重绑 characters，重新取一次 context 拿最新数组引用。
    const ctx = getCtx() || ctxBefore;
    if (!ctx) return result;

    const chars = Array.isArray(ctx.characters) ? ctx.characters : null;
    result.chid = findCharacterIndex(chars, avatar, ctx.characterId);

    let gotOne = false;
    if (avatar && typeof ctx.getOneCharacter === 'function') {
      try {
        await ctx.getOneCharacter(avatar);
        gotOne = true;
      } catch (_) { /* 旧版无此函数/角色暂不在列表：走下面的 /get 兜底与事件通道 */ }
    }

    // 旧版宿主没有 getOneCharacter（或它抛错）时的兜底：按 public/script.js:1223-1238
    // getOneCharacter 的同款行为重新 /get 并替换 characters[chid] 元素，
    // 保证「不刷新页面也能拿到新值」；任何失败静默，不影响已落盘结果。
    if (!gotOne && avatar && chars && result.chid != null) {
      try {
        const fresh = await postJson(ENDPOINTS.get, { avatar_url: avatar });
        if (fresh && typeof fresh === 'object') {
          fresh.name = String(fresh.name ?? '');
          fresh.chat = String(fresh.chat ?? '');
          chars[result.chid] = fresh;
          result.manualPatch = true;
        }
      } catch (_) { /* 静默降级到事件通道 */ }
    }

    if (chars && result.chid != null && chars[result.chid]) {
      const cur = chars[result.chid];
      const nameOk = !mergedName || cur.name === mergedName;
      const avatarOk = !avatar || cur.avatar === avatar;
      result.charactersUpdated = !!(nameOk && avatarOk);
    }

    try {
      const eventSource = ctx.eventSource
        || (typeof window !== 'undefined' && window && window.eventSource)
        || null;
      if (eventSource && typeof eventSource.emit === 'function'
        && result.chid != null && chars && chars[result.chid]) {
        const eventName = (ctx.eventTypes && ctx.eventTypes.CHARACTER_EDITED) || 'character_edited';
        await eventSource.emit(eventName, {
          detail: { id: result.chid, character: chars[result.chid] },
        });
        result.eventEmitted = true;
      }
    } catch (_) { /* 事件通道不可用不影响主流程 */ }

    result.reloaded = gotOne ? 'getOneCharacter' : (result.eventEmitted ? 'event' : 'none');
  } catch (_) {
    result.reloaded = 'none';
  }
  return result;
}

function degradeMessage(err) {
  const detail = err && err.message ? err.message : String(err);
  return '未安装酒馆助手（JS-Slash-Runner），角色保存已降级为 REST 直写；本次保存失败：' + detail
    + '。字段合并、PNG 头像二进制替换与写后角色刷新均已支持；仍可能缺少酒馆助手专有的'
    + '正则/脚本格式自动转换与脚本热重载。建议安装酒馆助手后重试。';
}

function announceDegradedOnce() {
  if (degradedAnnounced) return;
  degradedAnnounced = true;
  try {
    showToast(
      '未安装酒馆助手，角色保存已降级为 REST：字段与 PNG 头像会合并落盘并尝试即时刷新，助手脚本热重载等专有能力不可用。',
      'warning',
      9000,
    );
  } catch (_) {
    try { window.toastr && window.toastr.warning && window.toastr.warning('未安装酒馆助手，角色保存已降级为 REST', '写卡器'); } catch (__) { /* ignore */ }
  }
}

function notifyFailure(err) {
  const now = Date.now();
  report.lastError = { message: err && err.message ? err.message : String(err), at: now };
  if (now - lastWarnAt < 30000) return; // 同类失败 30s 节流，避免保存循环刷屏
  lastWarnAt = now;
  const msg = degradeMessage(err);
  try {
    showToast(msg, 'error', 10000);
  } catch (_) {
    try { window.toastr && window.toastr.error && window.toastr.error(msg, '写卡器'); } catch (__) { /* ignore */ }
  }
  try { console.error('[写卡器][host-api] updateCharacterWith REST 兜底失败', err); } catch (_) { /* ignore */ }
}

/**
 * REST 版 updateCharacterWith，签名与 JSR 一致：
 *   updateCharacterWith(charDataOrName, mutator)
 * mutator 可原地修改并返回对象（生成代码均 `return charData`）；若返回 undefined 则使用原视图。
 */
export async function updateCharacterWithRest(charDataOrName, mutator) {
  if (typeof mutator !== 'function') {
    throw new Error('updateCharacterWith 需要第二个参数 mutator 函数');
  }
  // E323 修复 A：REST 占位期间 JSR 等外部实现晚到（运行期启用/动态 import/jQuery ready 延迟），
  // 入口先再探一次；外部实现已在场就直接转发，覆盖「生成代码在加载期已捕获旧 REST 引用」的调用方。
  // probeExisting 会跳过带 REST_BRAND 的自家函数，fn 同一性检查再兜底，绝不会转发回 REST 自身。
  try {
    const late = probeExisting();
    if (late && late.fn && late.fn !== updateCharacterWithRest && late.source !== 'rest-fallback') {
      return late.fn(charDataOrName, mutator);
    }
  } catch (_) { /* 探测失败继续走 REST 主流程 */ }
  announceDegradedOnce();
  // 每次调用重置本次记账（report 是跨调用复用的单例）。
  report.avatarReplaced = false;
  report.reloaded = 'none';
  report.eventEmitted = false;
  report.charactersUpdated = false;
  report.manualPatch = false;
  report.lastAvatarError = null;

  let resolved;
  let mergedName = '';
  let avatarUploadError = null;
  try {
    resolved = await resolveAvatar(charDataOrName);
    const full = await postJson(ENDPOINTS.get, { avatar_url: resolved.avatar });
    if (!full || typeof full !== 'object') {
      throw new Error('/api/characters/get 返回为空或格式异常（avatar=' + resolved.avatar + '）');
    }
    const view = buildJsrView(full);
    const returned = await mutator(view);
    const out = (returned && typeof returned === 'object') ? returned : view;

    // 头像载荷预检必须在任何写盘之前：非法 dataURL / 超大 / base64 损坏直接拒绝，
    // 不发 merge、不发 edit-avatar，原 PNG 与卡内字段都保持原样。
    const payload = extractAvatarPayload(out.avatar);
    if (payload.kind === 'error') {
      report.lastAvatarError = payload.message;
      throw new Error('头像校验未通过，已取消本次保存（原角色卡未改动）：' + payload.message);
    }

    const body = buildMergeBody(resolved.avatar, out);
    mergedName = body.name || '';

    // 第一步：字段合并写盘（merge-attributes 会重写 PNG 的 chara 块，保持现状）。
    await postJson(ENDPOINTS.merge, body);

    // 第二步（仅合法 PNG 载荷）：换图片二进制。必须在 merge 之后——
    // edit-avatar 先 readCharacterData 读现有 PNG 的 chara 块，再把这份数据嵌进新图写成同名 PNG，
    // 先换图再 merge 会让 merge 基于旧图数据、把刚合并的字段覆盖回去。
    if (payload.kind === 'png') {
      try {
        await uploadAvatarPng(resolved.avatar, payload.bytes);
        report.avatarReplaced = true;
        await bustAvatarImageCache(resolved.avatar);
      } catch (avatarErr) {
        // 字段已落盘但图片未换成：记录错误，仍继续重载让新字段可见，最后把错误抛给调用方。
        avatarUploadError = avatarErr;
        report.lastAvatarError = avatarErr && avatarErr.message ? avatarErr.message : String(avatarErr);
      }
    }

    // 写后重载：getOneCharacter → character_edited 事件 → 核对内存 characters[chid]。
    const reloadInfo = await reloadAfterWrite(resolved.avatar, mergedName);
    report.reloaded = reloadInfo.reloaded;
    report.eventEmitted = reloadInfo.eventEmitted;
    report.charactersUpdated = reloadInfo.charactersUpdated;
    report.manualPatch = !!reloadInfo.manualPatch;

    // 返回给调用方的视图绝不能残留 dataURL：仅在本次确实换图后把 avatar 归一为磁盘文件名；
    // 'none'/文件名路径保持 mutator 原值，避免改变既有返回语义。
    if (payload.kind === 'png') {
      try { out.avatar = resolved.avatar; } catch (_) { /* 只读视图忽略 */ }
    }
    if (isPlainObject(out.data) && typeof out.data.avatar === 'string' && /^data:/i.test(out.data.avatar)) {
      delete out.data.avatar;
    }

    if (avatarUploadError) {
      const wrapped = new Error('角色字段已保存，但 PNG 头像上传失败（原头像图片未被破坏）：' + report.lastAvatarError);
      wrapped.partialSaved = true;
      wrapped.cause = avatarUploadError;
      throw wrapped;
    }
    return out;
  } catch (err) {
    notifyFailure(err);
    throw err;
  } finally {
    // 每次调用结束都重新发布记账：扩展可能以 ?ver= 与无 query 两个模块记录加载，
    // window.__cwHostApiReport 可能指向另一个安装实例的 report 副本，
    // 不主动发布就会出现「实际已换图/已重载，window 上仍是默认值」的验收偏差。
    try {
      safeReport();
      setGlobalState({ mode: 'rest', report });
    } catch (_) { /* ignore */ }
  }
}

/** 停止后台对账（幂等）。restoreHostApi 与对账成功/超时都走这里。 */
function stopReconcile() {
  if (reconcileTimer) {
    try { clearInterval(reconcileTimer); } catch (_) { /* ignore */ }
    reconcileTimer = null;
  }
}

function getReconcileConfig() {
  const fallback = { intervalMs: RECONCILE_INTERVAL_MS, timeoutMs: RECONCILE_TIMEOUT_MS };
  try {
    const cfg = (typeof window !== 'undefined' && window && window.__cwHostApiReconcile) || {};
    const intervalMs = Number(cfg.intervalMs);
    const timeoutMs = Number(cfg.timeoutMs);
    return {
      intervalMs: Number.isFinite(intervalMs) && intervalMs > 0 ? intervalMs : fallback.intervalMs,
      timeoutMs: Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : fallback.timeoutMs,
    };
  } catch (_) {
    return fallback;
  }
}

/**
 * E323 后台对账：本扩展已用 REST 占位，但 JSR 4.12.2 的 window.TavernHelper 在 jQuery ready
 * （或运行期启用 / 动态 import / iframe 时序）之后才就绪，且 JSR 不写 window.updateCharacterWith。
 * 轮询 probeExisting，发现外部实现、且 window 当前仍是自家 REST 时，把占位替换为外部函数并翻正报告。
 *
 * 安全边界：
 *  - 探测结果是自家 REST（fn 同一引用或带 REST_BRAND）绝不采纳；
 *  - 仅当 window 当前值带 REST_BRAND 时才 defineProperty 替换，不抢用户/其他扩展后设的函数；
 *  - 30s（可配）超时自动停止；restoreHostApi 总是 clearInterval；
 *  - 任何异常只记 lastError，不影响已落盘的 REST 能力与主流程。
 */
function startReconcile() {
  stopReconcile();
  const cfg = getReconcileConfig();
  const deadline = Date.now() + cfg.timeoutMs;
  reconcileTimer = setInterval(() => {
    if (!installed || adoptedExternal) { stopReconcile(); return; }

    let existing = null;
    try { existing = probeExisting(); } catch (_) { return; }

    if (!existing || existing.source === 'rest-fallback') {
      if (Date.now() > deadline) stopReconcile();
      return;
    }

    try {
      // 防御：探测结果若是本扩展 REST 自身（parent 分支漏网/重复模块实例），继续轮询到截止。
      if (existing.fn === updateCharacterWithRest) return;

      const current = (() => {
        try { return window[FUNCTION_NAME]; } catch (_) { return undefined; }
      })();
      const currentIsOurs = typeof current === 'function' && !!current[REST_BRAND];

      if (currentIsOurs) {
        Object.defineProperty(window, FUNCTION_NAME, {
          configurable: true,
          enumerable: true,
          writable: true,
          value: existing.fn,
        });
      } else if (current !== existing.fn) {
        // window 占位已被第三方替换或删除：不抢写，也不把报告错翻成外部来源，停止对账。
        stopReconcile();
        return;
      }

      adoptedExternal = true;
      report.updateCharacterWith = 'tavern-helper';
      report.source = existing.source;
      report.degraded = false;
      report.adoptedLateAt = Date.now();
      report.adoptedFrom = existing.source;
      try {
        if (window[NAMESPACE_KEY] && typeof window[NAMESPACE_KEY] === 'object') {
          window[NAMESPACE_KEY].updateCharacterWith = existing.fn;
        }
      } catch (_) { /* namespace 同步失败不影响翻正 */ }
      setGlobalState({ mode: 'tavern-helper', report });
      safeReport();
    } catch (err) {
      report.lastError = {
        message: 'reconcile adopt failed: ' + (err && err.message ? err.message : String(err)),
        at: Date.now(),
      };
    } finally {
      stopReconcile();
    }
  }, cfg.intervalMs);

  // Node 测试环境下不允许对账定时器阻止进程退出；浏览器没有 unref，静默跳过。
  try {
    if (reconcileTimer && typeof reconcileTimer.unref === 'function') reconcileTimer.unref();
  } catch (_) { /* ignore */ }
}

/** 安装入口：只在缺失时定义 window.updateCharacterWith；跨模块实例幂等。 */
export function installHostApi() {
  if (installed) return report;
  installed = true;
  report.installedAt = Date.now();

  const currentFn = (() => { try { return window[FUNCTION_NAME]; } catch (_) { return undefined; } })();

  // 幂等命中：window 上已是本扩展 REST 实现（可能由另一个 ?ver 模块实例安装）
  if (typeof currentFn === 'function' && currentFn[REST_BRAND]) {
    const gs = getGlobalState();
    if (gs && gs.report) {
      Object.keys(report).forEach((k) => { delete report[k]; });
      Object.assign(report, gs.report);
    }
    report.updateCharacterWith = 'rest';
    report.source = 'rest-fallback';
    report.degraded = true;
    setGlobalState({ mode: 'rest', report });
    safeReport();
    return report;
  }

  const existing = probeExisting();
  if (existing) {
    report.updateCharacterWith = 'tavern-helper';
    report.source = existing.source;
    report.degraded = false;
    setGlobalState({ mode: 'tavern-helper', report });
    safeReport();
    return report; // 已有 JSR/宿主实现：一律不覆盖
  }

  const ownDesc = (() => {
    try { return Object.getOwnPropertyDescriptor(window, FUNCTION_NAME) || null; } catch (_) { return null; }
  })();
  if (ownDesc) {
    const isAccessor = !('value' in ownDesc);
    const hasDefinedValue = ('value' in ownDesc) && ownDesc.value !== undefined;
    if (isAccessor || hasDefinedValue) {
      // 同名属性已被宿主/其他扩展占用（非函数），不覆盖
      report.updateCharacterWith = 'none';
      report.source = 'occupied-nonfunction';
      setGlobalState({ mode: 'none', report });
      safeReport();
      return report;
    }
    originalDescriptor = ownDesc; // value === undefined 的数据属性：记下以便还原
  }

  try {
    updateCharacterWithRest[REST_BRAND] = true;
    Object.defineProperty(window, FUNCTION_NAME, {
      configurable: true,
      enumerable: true,
      writable: true,
      value: updateCharacterWithRest,
    });
    didDefine = true;
    report.updateCharacterWith = 'rest';
    report.source = 'rest-fallback';
    report.degraded = true;
    setGlobalState({ mode: 'rest', report });
    try {
      window[NAMESPACE_KEY] = {
        updateCharacterWith: updateCharacterWithRest,
        restore: restoreHostApi,
        report,
      };
    } catch (_) { /* ignore */ }
  } catch (err) {
    report.updateCharacterWith = 'none';
    report.source = 'define-failed';
    report.lastError = { message: err && err.message ? err.message : String(err), at: Date.now() };
    setGlobalState({ mode: 'none', report });
    try { console.error('[写卡器][host-api] 安装失败', err); } catch (_) { /* ignore */ }
  }
  // 仅本实例真正定义了 REST 占位时启动后台对账（JSR 晚到翻案）；
  // 命中外部实现的早返回路径与幂等复用分支都不会走到这里（后者由定义者实例的 timer 负责）。
  if (didDefine) startReconcile();
  safeReport();
  return report;
}

/** 还原：仅定义者实例按原描述符还原（原本不存在则 delete）；复用者为空操作。 */
export function restoreHostApi() {
  if (!installed) return report;
  // E323：无论走哪条还原分支，先停掉后台对账，避免还原后 timer 再写 window。
  stopReconcile();
  try {
    if (didDefine) {
      const current = (() => {
        try { return window[FUNCTION_NAME]; } catch (_) { return undefined; }
      })();
      // E323 所有权保护：已对账到后到的 JSR 时，window 上是外部函数，禁用本扩展绝不能删它；
      // 仅当 window 当前仍是自家 REST 占位（品牌校验，且本实例未采纳外部实现）时才还原/删除。
      const stillOurs = !adoptedExternal
        && typeof current === 'function'
        && !!current[REST_BRAND];
      if (stillOurs) {
        if (originalDescriptor) {
          Object.defineProperty(window, FUNCTION_NAME, originalDescriptor);
        } else {
          delete window[FUNCTION_NAME];
        }
      }
      try { delete window[NAMESPACE_KEY]; } catch (_) { /* ignore */ }
      try { delete window[STATE_KEY]; } catch (_) { /* ignore */ }
    }
  } catch (err) {
    try { console.warn('[写卡器][host-api] restore 失败', err); } catch (_) { /* ignore */ }
  } finally {
    const wasDefiner = didDefine;
    const wasAdopted = adoptedExternal;
    installed = false;
    didDefine = false;
    originalDescriptor = null;
    adoptedExternal = false;
    // 已对账到外部实现时保留 tavern-helper 记账（window 上的外部函数仍存活）。
    if (wasDefiner && !wasAdopted) report.updateCharacterWith = 'none';
    report.restoredAt = Date.now();
    safeReport();
  }
  return report;
}

export default installHostApi;
