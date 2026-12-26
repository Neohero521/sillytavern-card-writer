/**
 * host-api.js —— B1 宿主能力 REST 兜底层（3.2.2）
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
};

let installed = false;
let didDefine = false;
let originalDescriptor = null;
let lastWarnAt = 0;
let degradedAnnounced = false;

const report = {
  updateCharacterWith: 'none', // 'tavern-helper' | 'rest' | 'none'
  source: null,                // window | window.parent | TavernHelper | window.parent.TavernHelper | getContext | rest-fallback | occupied
  installedAt: null,
  degraded: false,             // 是否处于「未装酒馆助手、REST 降级」状态
  lastError: null,
  endpoints: ENDPOINTS,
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

async function postJson(url, body) {
  const headers = { 'Content-Type': 'application/json' };
  try {
    const ctx = getCtx();
    if (ctx && typeof ctx.getRequestHeaders === 'function') {
      Object.assign(headers, ctx.getRequestHeaders());
    }
  } catch (_) { /* ignore */ }
  const res = await fetch(url, {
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
 * 与 src/st/tavern-core.js:15-40 _tavernFn 相同的解析顺序。
 * 返回 { fn, source } 或 null。
 */
function probeExisting() {
  try {
    if (typeof window[FUNCTION_NAME] === 'function' && !window[FUNCTION_NAME][REST_BRAND]) {
      return { fn: window[FUNCTION_NAME], source: 'window' };
    }
  } catch (_) { /* ignore */ }
  try {
    if (window.parent && typeof window.parent[FUNCTION_NAME] === 'function') {
      return { fn: window.parent[FUNCTION_NAME], source: 'window.parent' };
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
  // mutator 可能把它改成 dataURL/'none'（_sanitizeTavernAvatar），回写时不采用该值做路由，
  // 也不把 dataURL 合并进卡 JSON（头像二进制替换由 /api/characters/edit-avatar 负责，本兜底不支持）。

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
  // 注意：out.avatar 可能是 dataURL 或 'none'（_sanitizeTavernAvatar），头像二进制替换
  // 属于 /api/characters/edit-avatar（characters.js:1143）职责，merge 路径不接收图片文件，
  // 因此这里绝不把 dataURL 写进卡 JSON；路由用的 avatar 始终是 /all 解析出的文件名。

  const body = {
    avatar, // 服务端用它定位 PNG（characters.js:1403）；同值合并进卡 JSON 无害（audit2/08 §4.3）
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

async function refreshCharacterList(avatar) {
  try {
    const ctx = getCtx();
    if (ctx && typeof ctx.getCharacters === 'function') await ctx.getCharacters();
    if (avatar && ctx && typeof ctx.getOneCharacter === 'function') {
      try { await ctx.getOneCharacter(avatar); } catch (_) { /* 旧版无此函数或参数不同，忽略 */ }
    }
  } catch (_) { /* 刷新失败不影响落盘结果 */ }
}

function degradeMessage(err) {
  const detail = err && err.message ? err.message : String(err);
  return '未安装酒馆助手（JS-Slash-Runner），角色保存已降级为 REST 直写；本次保存失败：' + detail
    + '。可能缺少：① 头像图片二进制替换（REST 仅保留原 PNG 图像，dataURL 封面不会上传）；'
    + '② 保存后酒馆角色列表/正则面板的即时刷新（已尽力刷新，必要时手动切换角色）；'
    + '③ 酒馆助手专有的正则/脚本格式自动转换与脚本热重载。建议安装酒馆助手后重试。';
}

function announceDegradedOnce() {
  if (degradedAnnounced) return;
  degradedAnnounced = true;
  try {
    showToast(
      '未安装酒馆助手，角色保存已降级为 REST：字段会全量合并落盘，但可能缺少头像替换、界面即时刷新与助手脚本热重载。',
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
  announceDegradedOnce();
  let resolved;
  try {
    resolved = await resolveAvatar(charDataOrName);
    const full = await postJson(ENDPOINTS.get, { avatar_url: resolved.avatar });
    if (!full || typeof full !== 'object') {
      throw new Error('/api/characters/get 返回为空或格式异常（avatar=' + resolved.avatar + '）');
    }
    const view = buildJsrView(full);
    const returned = await mutator(view);
    const out = (returned && typeof returned === 'object') ? returned : view;
    const body = buildMergeBody(resolved.avatar, out);
    await postJson(ENDPOINTS.merge, body);
    await refreshCharacterList(resolved.avatar);
    return out;
  } catch (err) {
    notifyFailure(err);
    throw err;
  }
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
  safeReport();
  return report;
}

/** 还原：仅定义者实例按原描述符还原（原本不存在则 delete）；复用者为空操作。 */
export function restoreHostApi() {
  if (!installed) return report;
  try {
    if (didDefine) {
      if (originalDescriptor) {
        Object.defineProperty(window, FUNCTION_NAME, originalDescriptor);
      } else {
        delete window[FUNCTION_NAME];
      }
      try { delete window[NAMESPACE_KEY]; } catch (_) { /* ignore */ }
      try { delete window[STATE_KEY]; } catch (_) { /* ignore */ }
    }
  } catch (err) {
    try { console.warn('[写卡器][host-api] restore 失败', err); } catch (_) { /* ignore */ }
  } finally {
    const wasDefiner = didDefine;
    installed = false;
    didDefine = false;
    originalDescriptor = null;
    if (wasDefiner) report.updateCharacterWith = 'none';
    report.restoredAt = Date.now();
    safeReport();
  }
  return report;
}

export default installHostApi;
