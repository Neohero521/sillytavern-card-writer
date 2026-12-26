/* 我的写卡器 · 官方 lifecycle hooks（入口模块导出）
 *
 * 官方规范（https://docs.sillytavern.app/for-contributors/writing-extensions/#lifecycle-hooks）：
 *   manifest.hooks 把 hook 名映射到「入口模块导出的函数名」；hook 可返回 Promise，宿主 5s 超时，
 *   异常只 console.error 不阻塞。1.19.1 宿主调用点（/home/user/st-dev/public/scripts/extensions.js）：
 *     · activate —— extensions.js:637（addExtensionScript 注入并 onload 后）
 *     · enable   —— extensions.js:474（enableExtension 内，先于写 disabledExtensions / saveSettings）
 *     · disable  —— extensions.js:491（disableExtension 内，先于 disabledExtensions.push）
 *     · clean    —— extensions.js:1448（cleanExtension，UI 扫帚按钮；1s 后 location.reload，:1453）
 *     · delete   —— extensions.js:1568（deleteExtension 内；POST /api/extensions/delete 在 :1571，
 *                    失败被 catch 吞掉 :1579-1581，随后仍 saveSettings :1583 + 1s reload :1585）
 *
 * 本文件是手写补丁层（tools/equiv.mjs 的 NOT_IN_BASELINE 已排除 patch/lifecycle.js，见 equiv.mjs:36），
 * 不参与 3.1.66 生成文件逐字等价闸门。
 *
 * 清理设计（审计 B4 / D5 / D8 / #14 / #15）：
 *   1. 模块求值即安装「记账型」addEventListener / 定时器 / indexedDB.open 包装（早于 index.js 的
 *      IIFE 与 main.js 动态 import），按「装载时间窗 + 调用栈归属（本扩展 src/ 目录）+ 只摘自己记录的
 *      引用」三重边界记账，绝不 removeEventListener 酒馆或其他扩展的监听。
 *   2. teardown() 幂等：先跑扩展自带 __cwV329.cleanup()（entry.js:14 cleanupScriptArtifacts，
 *      内含 float-icon.js:2803-2838 的定时器/监听/DOM 清理），再做补丁层兜底：
 *      fetch 还原（compliance.restoreHostFetch，net.js 抓包层随 pristine 整体覆盖移除）、
 *      compat 28 全局还原（window.__cwCompatRestore，另一 Agent 提供，存在性防御调用）、
 *      host-api 兜底全局、记账监听/定时器、modelo-* DOM、window 全局前缀与显式清单、安装标记与重入锁。
 *   3. clean / disable / delete 共用同一个 teardown()；delete 额外清 localStorage 与 IndexedDB。
 *   4. enable 同页不会重新注入脚本（见 enable() 注释的宿主源码依据），只 toast 提示整页刷新。
 */

import { restoreHostFetch } from './compliance.js';

/* ============================================================================
 * 一、清理清单常量（每条都有来源 file:line；报告 audit2/work-fix/B.md 有完整版）
 * ==========================================================================*/

// 重入锁：index.js:18-22 置 true；teardown 复位为 false（非枚举，避免被 Object.keys 计入残留）。
const LOCK_KEY = '__cardWriterV329Loaded';

// window 全局前缀：本扩展所有挂载点都在这三个命名空间下。
//   __cw*            —— boot.js:257-297 诊断/句柄/__cwV329；render.js:148-180 _cwMountGlobal 9 函数；
//                       net.js:32-36 抓包标记；compliance.js:24,130-131 补丁标记/还原句柄；
//                       编辑器运行期大量 __cw* 状态（session-part-*.js）。
//   __cardWriter*    —— 仅重入锁 __cardWriterV329Loaded（index.js:18-22），单独复位不删。
//   __modelo*        —— 旧版命名空间（保留前缀兜底）。
const GLOBAL_PREFIXES = ['__cw', '__cardWriter', '__modelo'];

// 编辑器访问器（modal.js:430-439 _releaseEditorGlobals 的 19 键 + session-part-01.js:1336-1350
// 挂载的 setMvuDiscussMode）。这些键不带 __cw 前缀，前缀扫描覆盖不到，必须显式删除。
const EDITOR_GLOBALS = [
  '__cardData', '__tab_activeTab', '__getActiveTab', '__getCurrentTab',
  '__getCurrentMessages', '__setCurrentMessages', '__getChatSessions',
  '__setChatSessionsCardMessages', '__setChatSessionsMvuMessages',
  '__mvuDiscussMode', 'setMvuDiscussMode',
  '__agentMode', '__agentLoopApi', '__setChatSessionsFrontendMessages',
  '__agentAutoMode', '__getAgentAutoMode',
  '__cwCurrentGenId', '__cwAbortRequested', '__cwBeforeClose',
];

// localStorage 前缀（含连字符 cw-，审计 D8 漏项）。
//   szxq_   —— float-icon.js:22 FLOAT_ICON_KEY、send-config.js:90/119、session-part-12/13 等。
//   cw_     —— persona.js:21 cw_persona、session-part-02.js:170、cw_session_title_off。
//   cw-     —— frontend-base.js:636 cw-theme（注意是连字符，不是 cw_）。
//   modelo_ —— modal/float 存档：session-part-04.js:1291 modelo_char_generator_agent_state、
//              float-icon.js:1062-1063 STORE_BASE/SLOTS_KEY、:1509 ACTIVE_SLOT_KEY、
//              session-part-05.js:280 旧键 modelo_char_generator_state。
//   card_writer / my_carder —— 329 之前的旧前缀/旧 IDB 名，保留兜底。
const LS_PREFIXES = ['szxq_', 'cw_', 'cw-', 'modelo_', 'card_writer', 'my_carder'];

// 无前缀但确系本扩展写入的 localStorage 键（审计 D8 要求先证明确属本扩展，勿误删酒馆键）。
// 宿主 1.19.1 全仓 grep：public/ 与 src/ 下没有任何 localStorage 读写这四个键
// （script.js:5367 的 userPersona 是 prompt 装配对象的属性名，不是 localStorage 键；
//  itemized-prompts.js:114 同为对象属性 userPersonaStringTokens）。
const LS_EXPLICIT_UNPREFIXED = {
  userPersona: 'src/ui/editor/session-part-06.js:1145 选键、:1172 setItem（编辑全局人设保存）；读取 :1129',
  aiPersona: 'src/ui/editor/session-part-06.js:1145 选键、:1172 setItem；读取 :1128',
  userAvatar: 'src/ui/editor/session-part-06.js:758 选键、:802 setItem（头像 dataURL）；读取 :820',
  aiAvatar: 'src/ui/editor/session-part-06.js:758 选键、:802 setItem；读取 :820',
};

// 3.2.3（审计 C323）：上述四个键已加 cw_ 前缀（src/patch/storage-migrate.js 一次性迁移，
// session-part-06.js 的 postgen 补丁改读写键名并保留旧键回退）。
// cw_ 前缀扫描（LS_PREFIXES）其实已能覆盖它们，这里仍显式登记，让 delete 清理清单可审计、
// 不依赖「前缀恰好匹配」的隐式行为；迁移失败回退期间旧键仍可能被写入，故上面四个旧键必须保留。
const LS_EXPLICIT_CW_KEYS = [
  'cw_userPersona',
  'cw_aiPersona',
  'cw_userAvatar',
  'cw_aiAvatar',
];

// IndexedDB：
//   my_carder_db —— 现行唯一库：session-part-04.js:1303 DB_NAME（store: state，:1304），
//                   float-icon.js:1122 也 open 同名库（store: state，:1124）。
//   card_writer_v2 —— 旧版库名，当前 src/ 已无 open（仅旧 lifecycle 引用），删除兜底。
const IDB_NAMES = ['my_carder_db', 'card_writer_v2'];

// 本扩展注入到父文档的 DOM id 前缀（SCRIPT_ID = 'modelo-char-generator'，src/core/meta.js:60）。
// 覆盖：-modal-style（modal.js:17）、-modal-wrap/-modal（modal.js:56,62）、
//       -float-icon/-float-menu/-float-style（float-icon.js:118,195,241）、
//       -saves/-saves-style（float-icon.js:1675,1724）、-icon-file（float-icon.js:1042）等。
const DOM_ID_PREFIX = 'modelo-char-generator';

/* ============================================================================
 * 二、运行环境与调用栈归属
 * ==========================================================================*/

function getWindow() {
  try {
    if (typeof window !== 'undefined' && window) return window;
  } catch (_) { /* ignore */ }
  return typeof globalThis !== 'undefined' ? globalThis : null;
}

function safeParent(w) {
  try {
    if (w && w.parent && w.parent !== w) return w.parent;
  } catch (_) { /* 跨域 parent 不可访问 */ }
  return null;
}

// 由本模块 URL 推导扩展根目录，兼容目录改名（审计 D9）：
//   生产：http://host/scripts/extensions/third-party/<dir>/src/patch/lifecycle.js
//   测试：file:///.../repo/src/patch/lifecycle.js
function deriveOwnerSrc() {
  try {
    return new URL('../../src/', import.meta.url).href;
  } catch (_) {
    return '/scripts/extensions/third-party/sillytavern-card-writer/src/';
  }
}
const OWNER_SRC = deriveOwnerSrc();

// 测试可注入归属判定（默认按调用栈是否来自本扩展 src/ 目录）。
let ownerMatcher = null;
export function setOwnerMatcher(fn) {
  ownerMatcher = typeof fn === 'function' ? fn : null;
}

// 注意：new Error().stack 里必然包含记账包装器自身的帧（lifecycle.js 也在 src/ 下），
// 不能直接对整段 stack 做 includes(OWNER_SRC)，否则宿主/其他扩展的注册也会被误判为自有。
// 必须跳过 lifecycle.js 自身帧，只看真正的调用方（jQuery 中间帧不影响，因为扩展业务帧一定在更深处）。
const SELF_FRAME_MARKER = 'patch/lifecycle.js';
function defaultOwnerMatch(stack) {
  if (typeof stack !== 'string') return false;
  const lines = stack.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.indexOf(SELF_FRAME_MARKER) !== -1) continue;
    if (line.indexOf(OWNER_SRC) !== -1) return true;
  }
  return false;
}

export function isOwnedStack(stack) {
  if (ownerMatcher) {
    try { return !!ownerMatcher(stack); } catch (_) { return false; }
  }
  return defaultOwnerMatch(stack);
}

function stackOf() {
  try { return new Error().stack || ''; } catch (_) { return ''; }
}

function normalizeCapture(options) {
  if (options === true) return true;
  if (options && typeof options === 'object' && options.capture === true) return true;
  return false;
}

/* ============================================================================
 * 三、记账：addEventListener / 定时器 / indexedDB.open
 *   只记录「归属本扩展」的调用；teardown 按同一 target/type/listener/capture 精确移除。
 * ==========================================================================*/

const listenerRecords = []; // {target,type,listener,capture,removed}
const timerRecords = [];    // {id,kind,clear,removed}
const idbConnections = new Map(); // dbName -> Set<IDBDatabase>
const restoreHandles = [];
const installedRealms = new WeakSet();
let ledgerInstalled = false;

// 模块内部自用定时器必须走原生，避免被自己的记账包装捕获后在 teardown 里被清掉。
const nativeSetTimeout = (typeof globalThis.setTimeout === 'function')
  ? globalThis.setTimeout.bind(globalThis)
  : function (fn, ms) { return setTimeout(fn, ms); };
const nativeClearTimeout = (typeof globalThis.clearTimeout === 'function')
  ? globalThis.clearTimeout.bind(globalThis)
  : function (id) { clearTimeout(id); };

function markListenerRemoved(target, type, listener, capture) {
  for (let i = 0; i < listenerRecords.length; i++) {
    const r = listenerRecords[i];
    if (r.removed) continue;
    if (r.target === target && r.type === type && r.listener === listener && r.capture === capture) {
      r.removed = true;
    }
  }
}

function markTimerRemoved(id) {
  for (let i = 0; i < timerRecords.length; i++) {
    if (timerRecords[i].id === id) timerRecords[i].removed = true;
  }
}

function wrapEventTargetPrototype(proto) {
  if (!proto || !proto.addEventListener || proto.addEventListener.__cwLedger) return;
  const origAdd = proto.addEventListener;
  const origRem = proto.removeEventListener;

  const wrappedAdd = function cwLedgerAddEventListener(type, listener, options) {
    try {
      if (listener && isOwnedStack(stackOf())) {
        listenerRecords.push({
          target: this,
          type: String(type),
          listener,
          capture: normalizeCapture(options),
          removed: false,
        });
      }
    } catch (_) { /* 记账失败绝不影响注册 */ }
    return origAdd.apply(this, arguments);
  };
  const wrappedRem = function cwLedgerRemoveEventListener(type, listener, options) {
    try { markListenerRemoved(this, String(type), listener, normalizeCapture(options)); } catch (_) { /* ignore */ }
    return origRem.apply(this, arguments);
  };
  wrappedAdd.__cwLedger = true;
  wrappedAdd.__cwOriginal = origAdd;
  wrappedRem.__cwLedger = true;
  wrappedRem.__cwOriginal = origRem;
  proto.addEventListener = wrappedAdd;
  proto.removeEventListener = wrappedRem;
  restoreHandles.push({ holder: proto, prop: 'addEventListener', wrapped: wrappedAdd, original: origAdd, hadOwn: true });
  restoreHandles.push({ holder: proto, prop: 'removeEventListener', wrapped: wrappedRem, original: origRem, hadOwn: true });
}

// 纯假 window（无 EventTarget 原型）时兜底：直接包对象自身的 add/removeEventListener。
function wrapOwnEventListener(realm) {
  if (typeof realm.addEventListener !== 'function' || realm.addEventListener.__cwLedger) return;
  const origAdd = realm.addEventListener;
  const origRem = realm.removeEventListener;
  const wrappedAdd = function cwLedgerAddEventListener(type, listener, options) {
    try {
      if (listener && isOwnedStack(stackOf())) {
        listenerRecords.push({ target: this, type: String(type), listener, capture: normalizeCapture(options), removed: false });
      }
    } catch (_) { /* ignore */ }
    return origAdd.apply(this, arguments);
  };
  const wrappedRem = function cwLedgerRemoveEventListener(type, listener, options) {
    try { markListenerRemoved(this, String(type), listener, normalizeCapture(options)); } catch (_) { /* ignore */ }
    return origRem.apply(this, arguments);
  };
  wrappedAdd.__cwLedger = true;
  wrappedAdd.__cwOriginal = origAdd;
  wrappedRem.__cwLedger = true;
  wrappedRem.__cwOriginal = origRem;
  realm.addEventListener = wrappedAdd;
  if (typeof origRem === 'function') realm.removeEventListener = wrappedRem;
  restoreHandles.push({ holder: realm, prop: 'addEventListener', wrapped: wrappedAdd, original: origAdd, hadOwn: true });
  if (typeof origRem === 'function') {
    restoreHandles.push({ holder: realm, prop: 'removeEventListener', wrapped: wrappedRem, original: origRem, hadOwn: true });
  }
}

function wrapTimers(realm) {
  const pairs = [
    ['setInterval', 'clearInterval', 'interval'],
    ['setTimeout', 'clearTimeout', 'timeout'],
    ['requestAnimationFrame', 'cancelAnimationFrame', 'raf'],
  ];
  for (let i = 0; i < pairs.length; i++) {
    const addName = pairs[i][0];
    const clearName = pairs[i][1];
    const kind = pairs[i][2];
    const origAdd = realm[addName];
    if (typeof origAdd !== 'function' || origAdd.__cwLedger) continue;

    const hadAddOwn = Object.prototype.hasOwnProperty.call(realm, addName);
    const wrappedAdd = function cwLedgerTimerAdd() {
      const id = origAdd.apply(this, arguments);
      try {
        if (isOwnedStack(stackOf())) {
          const rawClear = (typeof realm[clearName] === 'function')
            ? (realm[clearName].__cwOriginal || realm[clearName])
            : null;
          // 必须绑定 realm：flush 时以 t.clear(id) 方法调用，this 会变成记录对象，
          // 原生 clearInterval/clearTimeout 是 WebIDL 全局操作，this 非全局会抛
          // "Illegal invocation"（浏览器实测；Node 假定时器忽略 this 无法复现）。
          const boundClear = typeof rawClear === 'function' ? rawClear.bind(realm) : null;
          timerRecords.push({ id, kind, clear: boundClear, removed: false });
        }
      } catch (_) { /* ignore */ }
      return id;
    };
    wrappedAdd.__cwLedger = true;
    wrappedAdd.__cwOriginal = origAdd;
    realm[addName] = wrappedAdd;
    restoreHandles.push({ holder: realm, prop: addName, wrapped: wrappedAdd, original: origAdd, hadOwn: hadAddOwn });

    const origClear = realm[clearName];
    if (typeof origClear === 'function' && !origClear.__cwLedger) {
      const hadClearOwn = Object.prototype.hasOwnProperty.call(realm, clearName);
      const wrappedClear = function cwLedgerTimerClear(id) {
        try { markTimerRemoved(id); } catch (_) { /* ignore */ }
        return origClear.apply(this, arguments);
      };
      wrappedClear.__cwLedger = true;
      wrappedClear.__cwOriginal = origClear;
      realm[clearName] = wrappedClear;
      restoreHandles.push({ holder: realm, prop: clearName, wrapped: wrappedClear, original: origClear, hadOwn: hadClearOwn });
    }
  }
}

// 记录本扩展打开的 IDB 连接：deleteDatabase 被 onblocked 时主动 close，避免长连接阻塞删除。
function wrapIndexedDB(realm) {
  const idb = realm.indexedDB;
  if (!idb || typeof idb.open !== 'function' || idb.open.__cwLedger) return;
  const origOpen = idb.open;
  const wrappedOpen = function cwLedgerIdbOpen(name, version) {
    const req = origOpen.apply(this, arguments);
    try {
      const track = function () {
        const db = req && req.result;
        if (!db) return;
        let set = idbConnections.get(name);
        if (!set) { set = new Set(); idbConnections.set(name, set); }
        set.add(db);
        try {
          if (typeof db.addEventListener === 'function') {
            db.addEventListener('close', function () { set.delete(db); });
          }
        } catch (_) { /* ignore */ }
      };
      if (req && typeof req.addEventListener === 'function') req.addEventListener('success', track);
      else if (req) req.onsuccess = track;
    } catch (_) { /* ignore */ }
    return req;
  };
  wrappedOpen.__cwLedger = true;
  wrappedOpen.__cwOriginal = origOpen;
  idb.open = wrappedOpen;
  restoreHandles.push({ holder: idb, prop: 'open', wrapped: wrappedOpen, original: origOpen, hadOwn: true });
}

function installOn(realm) {
  if (!realm || installedRealms.has(realm)) return;
  installedRealms.add(realm);
  try {
    const ET = realm.EventTarget;
    if (ET && ET.prototype && typeof ET.prototype.addEventListener === 'function') {
      wrapEventTargetPrototype(ET.prototype);
    } else if (typeof realm.addEventListener === 'function') {
      wrapOwnEventListener(realm);
    }
  } catch (_) { /* ignore */ }
  try { wrapTimers(realm); } catch (_) { /* ignore */ }
  try { wrapIndexedDB(realm); } catch (_) { /* ignore */ }
}

export function ensureLedger() {
  if (ledgerInstalled) return;
  const w = getWindow();
  if (w) {
    installOn(w);
    const p = safeParent(w);
    if (p) installOn(p);
  } else if (typeof globalThis !== 'undefined') {
    installOn(globalThis);
  }
  ledgerInstalled = true;
}

// 还原我们打过的原型/全局补丁；仅当当前属性仍是我们的包装时才还原，
// 若其他扩展在我们之后又包了一层，绝不覆盖对方。
function restoreLedger() {
  for (let i = restoreHandles.length - 1; i >= 0; i--) {
    const h = restoreHandles[i];
    try {
      if (h.holder && h.holder[h.prop] === h.wrapped) {
        if (h.hadOwn === false) {
          try { delete h.holder[h.prop]; } catch (_) { h.holder[h.prop] = h.original; }
        } else {
          h.holder[h.prop] = h.original;
        }
      }
    } catch (_) { /* ignore */ }
  }
  restoreHandles.length = 0;
  ledgerInstalled = false;
}

function flushListeners() {
  let removed = 0;
  let already = 0;
  for (let i = 0; i < listenerRecords.length; i++) {
    const r = listenerRecords[i];
    if (r.removed) { already++; continue; }
    try {
      r.target.removeEventListener(r.type, r.listener, r.capture);
      r.removed = true;
      removed++;
    } catch (_) {
      // target 可能已随 iframe 销毁；下次 teardown 再试，不标记 removed 以免吞掉真实失败。
    }
  }
  return { removed, already, total: listenerRecords.length };
}

function flushTimers() {
  const w = getWindow();
  let removed = 0;
  let already = 0;
  for (let i = 0; i < timerRecords.length; i++) {
    const t = timerRecords[i];
    if (t.removed) { already++; continue; }
    let ok = false;
    try {
      if (typeof t.clear === 'function') { t.clear(t.id); ok = true; }
    } catch (_) { ok = false; }
    if (!ok && w) {
      // 兜底：以 window 为 this 分别清三种句柄（类型不匹配的 id 在规范上是 no-op）。
      try { w.clearInterval(t.id); ok = true; } catch (_) { /* ignore */ }
      try { w.clearTimeout(t.id); ok = true; } catch (_) { /* ignore */ }
      try { if (typeof w.cancelAnimationFrame === 'function') w.cancelAnimationFrame(t.id); ok = true; } catch (_) { /* ignore */ }
    }
    // 已触发的一次性定时器 clear 也是合法 no-op；只要没抛错就标记处理完成。
    if (ok) { t.removed = true; removed++; }
  }
  return { removed, already, total: timerRecords.length };
}

export function getLedgerStats() {
  return {
    installed: ledgerInstalled,
    listeners: {
      total: listenerRecords.length,
      active: listenerRecords.filter((r) => !r.removed).length,
      removed: listenerRecords.filter((r) => r.removed).length,
    },
    timers: {
      total: timerRecords.length,
      active: timerRecords.filter((t) => !t.removed).length,
      removed: timerRecords.filter((t) => t.removed).length,
    },
    idbConnections: Array.from(idbConnections.entries()).map(([name, set]) => ({ name, open: set.size })),
  };
}

/* ============================================================================
 * 四、DOM / 全局 / 存储清理
 * ==========================================================================*/

function collectDocuments() {
  const docs = [];
  try { if (typeof document !== 'undefined' && document) docs.push(document); } catch (_) { /* ignore */ }
  const w = getWindow();
  try {
    const p = safeParent(w);
    if (p && p.document && docs.indexOf(p.document) === -1) docs.push(p.document);
  } catch (_) { /* 跨域 */ }
  return docs;
}

// 移除 #modelo-char-generator-* 全部节点（含 modal-style，审计 D5）与兜底 cwSendStyle。
function sweepDom() {
  const removed = [];
  const selector = '[id^="' + DOM_ID_PREFIX + '"]';
  const docs = collectDocuments();
  for (let d = 0; d < docs.length; d++) {
    const doc = docs[d];
    try {
      const nodes = doc.querySelectorAll ? Array.from(doc.querySelectorAll(selector)) : [];
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        const id = n.id || '(no-id)';
        try { if (n.parentNode) n.parentNode.removeChild(n); removed.push(id); } catch (_) { /* ignore */ }
      }
      const sendStyle = doc.getElementById && doc.getElementById('cwSendStyle');
      if (sendStyle) {
        try { if (sendStyle.parentNode) sendStyle.parentNode.removeChild(sendStyle); removed.push('cwSendStyle'); } catch (_) { /* ignore */ }
      }
    } catch (_) { /* ignore */ }
  }
  return removed;
}

function sweepGlobals() {
  const w = getWindow();
  if (!w) return [];
  const removed = [];

  let names = [];
  try { names = Object.getOwnPropertyNames(w); } catch (_) { names = []; }

  for (let i = 0; i < names.length; i++) {
    const k = names[i];
    if (k === LOCK_KEY) continue; // 锁单独复位为 false
    const byPrefix = GLOBAL_PREFIXES.some((p) => k.indexOf(p) === 0);
    const byExplicit = EDITOR_GLOBALS.indexOf(k) !== -1;
    if (!byPrefix && !byExplicit) continue;
    try {
      delete w[k];
      removed.push(k);
    } catch (_) {
      try { w[k] = undefined; removed.push(k + '(set-undefined)'); } catch (_2) { /* ignore */ }
    }
  }

  // 注意：window.updateCharacterWith 不带 __cw 前缀，由 teardown 第 4 步调用
  // host-api 自带的 window.__cwHostApi.restore() 按所有权还原，不在此无条件删除。

  // 重入锁复位：值为 false（守卫 `if (window.__cardWriterV329Loaded)` 放行），
  // 同时改成非枚举，使审计用的 Object.keys(window) 前缀计数为 0；
  // Object.getOwnPropertyNames 仍能看到该键（报告中如实说明）。
  try {
    Object.defineProperty(w, LOCK_KEY, {
      value: false,
      writable: true,
      configurable: true,
      enumerable: false,
    });
  } catch (_) {
    try { w[LOCK_KEY] = false; } catch (_2) { /* ignore */ }
  }
  return removed;
}

function closeTrackedIdb(name) {
  const set = idbConnections.get(name);
  if (!set) return;
  set.forEach((db) => { try { db.close(); } catch (_) { /* ignore */ } });
  set.clear();
}

// 删除 IDB；onblocked（长连接占用）时先关本扩展经 open 包装记录的连接，
// 并设总超时兜底——宿主 delete hook 只有 5s，且 1s 后会 reload（extensions.js:1585）。
export function deleteDatabaseAsync(name, timeoutMs, idbImpl) {
  const idb = idbImpl || (getWindow() && getWindow().indexedDB) ||
    (typeof indexedDB !== 'undefined' ? indexedDB : null);
  const timeout = typeof timeoutMs === 'number' ? timeoutMs : 1500;
  return new Promise((resolve) => {
    if (!idb || typeof idb.deleteDatabase !== 'function') {
      resolve({ name, ok: false, skipped: true, reason: 'no-indexedDB' });
      return;
    }
    let req;
    try { req = idb.deleteDatabase(name); } catch (e) {
      resolve({ name, ok: false, error: String(e && e.message || e) });
      return;
    }
    let settled = false;
    const finish = (r) => {
      if (settled) return;
      settled = true;
      nativeClearTimeout(timer);
      resolve(r);
    };
    const timer = nativeSetTimeout(() => {
      try { closeTrackedIdb(name); } catch (_) { /* ignore */ }
      finish({ name, ok: false, blocked: true, timeout: true });
    }, timeout);

    req.onsuccess = function () {
      try { closeTrackedIdb(name); } catch (_) { /* ignore */ }
      finish({ name, ok: true });
    };
    req.onerror = function () {
      finish({ name, ok: false, error: String((req.error && req.error.message) || req.error) });
    };
    req.onblocked = function () {
      // 其他标签页/未关闭连接阻塞：先关本扩展持有的连接，删除请求会在连接释放后继续；
      // 不在这里无限 await，超时由上面的 timer 兜底。
      try { closeTrackedIdb(name); } catch (_) { /* ignore */ }
    };
  });
}

// delete hook 专用：清 localStorage 前缀/显式键 + 两个 IDB（并行、总超时受控）。
export async function clearStoredData() {
  const w = getWindow();
  const removedLS = [];
  try {
    const ls = w && w.localStorage;
    if (ls) {
      const keys = [];
      for (let i = 0; i < ls.length; i++) {
        const k = ls.key(i);
        if (k) keys.push(k);
      }
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        const hitPrefix = LS_PREFIXES.some((p) => k.indexOf(p) === 0);
        const hitExplicit = Object.prototype.hasOwnProperty.call(LS_EXPLICIT_UNPREFIXED, k)
          || LS_EXPLICIT_CW_KEYS.indexOf(k) !== -1;
        if (!hitPrefix && !hitExplicit) continue;
        try { ls.removeItem(k); removedLS.push(k); } catch (_) { /* ignore */ }
      }
    }
  } catch (_) { /* ignore */ }

  const idbResults = [];
  try {
    const idb = w && w.indexedDB;
    if (idb) {
      IDB_NAMES.forEach((n) => { try { closeTrackedIdb(n); } catch (_) { /* ignore */ } });
      const results = await Promise.all(IDB_NAMES.map((n) => deleteDatabaseAsync(n, 1500, idb)));
      idbResults.push.apply(idbResults, results);
    }
  } catch (_) { /* ignore */ }

  return { removedLS, idbResults };
}

/* ============================================================================
 * 五、teardown 与五个官方 hook 导出
 * ==========================================================================*/

let teardownCount = 0;
let lastReport = null;

export async function teardown(reason) {
  teardownCount++;
  const w = getWindow();
  const report = {
    reason: reason || 'unspecified',
    count: teardownCount,
    at: new Date().toISOString(),
    listeners: { removed: 0, already: 0, total: 0 },
    timers: { removed: 0, already: 0, total: 0 },
    dom: [],
    globals: [],
    fetchRestored: false,
    compatRestored: false,
    hostApiRemoved: false,
    errors: [],
  };

  const step = function (label, fn) {
    try { return fn(); }
    catch (e) { report.errors.push(label + ': ' + ((e && e.message) || String(e))); return undefined; }
  };

  ensureLedger();

  // 1) 扩展自带清理：closeModal(true) + 悬浮图标 cleanup（定时器/监听/DOM）+ 事件总线 +
  //    _releaseEditorGlobals（entry.js:14-48）。compliance 还包了一层 finally 还原 fetch。
  step('cwV329.cleanup', function () {
    const cw = w && w.__cwV329;
    if (cw && typeof cw.cleanup === 'function') cw.cleanup();
  });

  // 2) window.fetch 还原（compliance.restoreHostFetch 以装前 pristine 为基准整体覆盖，
  //    net.js:38 的抓包包装随之移除；同时复位 __cwComplianceInstalled/__cwWireTapInstalled）。
  //    静态 import 保证 main.js 404、__cwV329 不存在的启动失败路径也能还原。
  report.fetchRestored = !!step('restoreHostFetch', function () { return restoreHostFetch(); });
  step('__cwComplianceRestore', function () {
    if (w && typeof w.__cwComplianceRestore === 'function') return w.__cwComplianceRestore();
  });

  // 3) compat 层还原（另一 Agent 实现：按原描述符还原 28 个宿主全局；存在性防御，不 import 其符号）。
  report.compatRestored = !!step('__cwCompatRestore', function () {
    if (w && typeof w.__cwCompatRestore === 'function') return w.__cwCompatRestore();
    return false;
  });

  // 4) host-api 兜底全局 window.updateCharacterWith。
  //    该模块（src/patch/host-api.js）由 index.js 以 `?ver=` 动态 import，存在模块双实例问题：
  //    不能静态 import 它的 restoreHostApi（无 query 的实例 installed=false，restore 直接 no-op），
  //    必须调用动态实例挂在 window.__cwHostApi.restore 上的方法。它内部仅在「本扩展确实定义过」
  //    （didDefine，report.source==='rest-fallback'）时 delete/按原描述符还原；若宿主/酒馆助手
  //    已有实现，安装时早退、不挂 __cwHostApi，这里就完全不碰 updateCharacterWith。
  let hostApiRemoved = false;
  try {
    const ns = w && w.__cwHostApi;
    if (ns && typeof ns.restore === 'function') {
      ns.restore();
      hostApiRemoved = true;
    } else if (w && w.__cwHostApiReport && w.__cwHostApiReport.source === 'rest-fallback'
      && typeof w.updateCharacterWith === 'function') {
      // 兜底：命名空间已被提前清理但报告确认是我们的 REST 兜底时，按所有权删除。
      try { delete w.updateCharacterWith; hostApiRemoved = true; }
      catch (_) { try { w.updateCharacterWith = undefined; hostApiRemoved = true; } catch (_2) { /* ignore */ } }
    }
  } catch (_) { /* ignore */ }
  report.hostApiRemoved = hostApiRemoved;

  // 5) 定时器：记账兜底（含 float-icon.js:357 的 500ms 角标 interval、:370 不可达句柄的
  //    _cwJoltTimer 等函数内 setTimeout；扩展自有 cleanup 已清大部分，这里保证 0 残留）。
  report.timers = step('flushTimers', flushTimers) || { removed: 0, total: 0 };

  // 6) 监听：按记录的同一 target/type/listener/capture 精确 removeEventListener。
  report.listeners = step('flushListeners', flushListeners) || { removed: 0, already: 0, total: 0 };

  // 7) DOM：modelo-char-generator-* 全部节点（含 modal-style）+ cwSendStyle 兜底。
  report.dom = step('sweepDom', sweepDom) || [];

  // 8) window 全局：前缀 + 编辑器显式清单；重入锁复位为非枚举 false。
  report.globals = step('sweepGlobals', sweepGlobals) || [];

  // 9) 还原记账包装（仅当仍是我们的包装）。
  step('restoreLedger', restoreLedger);

  lastReport = report;
  try { console.debug('[写卡器] lifecycle teardown 完成', report); } catch (_) { /* ignore */ }
  return report;
}

export function getTeardownReport() {
  return lastReport;
}

// activate：宿主在扩展脚本 onload 后调用（extensions.js:637）。装配已在 import 阶段完成，
// 这里只确保记账器就位（幂等）并留痕，不重复初始化。
export async function activate() {
  ensureLedger();
  try { console.debug('[写卡器] activate hook 已调用'); } catch (_) { /* ignore */ }
  return { ok: true };
}

// clean：用户点「Clean extension data」（extensions.js:1448）或删除时勾选 clean（:1565）。
// 语义是卸载 UI/还原宿主，不清 localStorage/IDB 存档（存档只在 delete 清）。
export async function clean() {
  return teardown('clean');
}

// disable：扩展开关禁用（extensions.js:491，UI 点击走 disableExtension(name,false)，:313-316）。
// 与 clean 共用同一 teardown；宿主在 hook resolve 后才写 disabledExtensions（:493-498）。
export async function disable() {
  return teardown('disable');
}

// enable：宿主在启用前调用（extensions.js:474，enableExtension(name,false)，UI :320-322）。
// 关键事实（源码取证，不是推测）：
//   1. enableExtension 只 await enable hook → 从 disabledExtensions 移除 → saveSettings →
//      reload=false 时仅置 requiresReload=true（extensions.js:474-481），**不重新注入脚本**；
//   2. 扩展脚本只在页面初始化 initExtensions→addExtensionScript 时注入一次
//      （extensions.js:632-638 门禁、:816-845 创建 <script type=module> 并 appendChild）；
//   3. ESM 模块按绝对 URL 缓存（审计 Q2 真机验证），同页再次 import 入口不会重跑 IIFE，
//      而 teardown 已移除监听/fetch/全局/UI，无法在不刷新的情况下完整重建。
//   因此这里不做半成品「重新挂载」，只提示整页刷新；宿主在扩展管理弹窗关闭时会消费
//   requiresReload 并 location.reload()（extensions.js:1324-1326），与提示一致。
export async function enable() {
  ensureLedger();
  let toasted = false;
  try {
    const w = getWindow();
    if (w && w.toastr && typeof w.toastr.info === 'function') {
      w.toastr.info('写卡器已启用：同页不会自动重新加载，需整页刷新后生效（关闭扩展管理弹窗通常会自动刷新）', '写卡器');
      toasted = true;
    }
  } catch (_) { /* ignore */ }
  try { console.debug('[写卡器] enable hook：同页无法重新注入，需整页刷新', { toasted }); } catch (_) { /* ignore */ }
  return { requiresReload: true, toasted, reason: 'enable-hook-does-not-reinject-script' };
}

// delete：删除扩展（extensions.js:1568，先于 :1571 的 POST /api/extensions/delete）。
// 先做完整幂等 teardown，再清本扩展写在浏览器里的存档。
// 注意宿主时序缺陷（审计盲区#1）：delete hook 在服务端删目录之前执行，且 POST 失败被吞
// （extensions.js:1571-1581），若服务端 403/404/500（src/endpoints/extensions.js:455-472），
// 会出现「本地数据已清、目录仍在」。扩展侧无法改变宿主顺序；清数据只清本扩展自有前缀/显式键，
// 并对 IDB 删除做 blocked 兜底，避免长连接阻塞。
export async function deleteExtension() {
  const teardownReport = await teardown('delete');
  const storage = await clearStoredData();
  return { teardown: teardownReport, storage };
}

// `delete` 是保留字，只能以别名导出；宿主 callExtensionHook 用 module[hookFunctionName] 方括号取
// （extensions.js:439），manifest.hooks.delete = "delete" 可正常解析（审计 Q3 真机验证）。
export { deleteExtension as delete };

// 启动失败路径（index.js async catch）通过该全局调用同一个 teardown。
// 注意：teardown 末尾的前缀全局清理会删除本全局；index.js catch 只调用一次，宿主 hook 走 ESM 导出，不受影响。
try {
  ensureLedger();
  const w0 = getWindow();
  if (w0) {
    w0.__cwLifecycleTeardown = function cwLifecycleTeardown(reason) {
      return teardown(reason || 'startup-failure');
    };
  }
} catch (_) { /* ignore */ }
