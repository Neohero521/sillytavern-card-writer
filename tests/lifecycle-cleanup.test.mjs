/* 我的写卡器 · lifecycle.js 禁用/删除清理回归测试（审计 B4/D5/D8/#14/#15）
 *
 * 运行：node tests/lifecycle-cleanup.test.mjs
 *
 * 覆盖：
 *   1. 记账型监听包装：只摘本扩展记录的同一引用，不碰酒馆/其他扩展监听（栈归属 + 时间窗）
 *   2. 定时器（setInterval/setTimeout/rAF）按记账 clear，不可达句柄也能清
 *   3. window.fetch 还原（含 main.js 404、__cwV329 不存在的启动失败路径）
 *   4. window 全局前缀/显式编辑器全局清理；重入锁复位为 false 且非枚举；宿主全局保留
 *   5. #modelo-char-generator-* DOM 节点移除
 *   6. localStorage 前缀 + 无前缀自有键清理；IDB deleteDatabase + onblocked 关连接
 *   7. delete/disable/clean/enable/activate 五个 hook；enable 同页只提示刷新
 *   8. teardown 幂等（连调两次不抛、第二次无新增清理）
 *   9. jsdom 真实 EventTarget.prototype / DOM 集成
 */

import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

const LIFECYCLE_URL = new URL('../src/patch/lifecycle.js', import.meta.url).href;

let mod = null;
let w = null;

/* ----------------------------- 假环境 ----------------------------- */

class FakeEventTargetBase {
  constructor() {
    this._listeners = new Map();
    this.removeCalls = [];
    this.addCalls = [];
  }
  _key(type, capture) { return String(type) + '::' + (capture ? '1' : '0'); }
  addEventListener(type, listener, options) {
    const capture = options === true || (options && options.capture === true);
    this.addCalls.push({ type, listener, capture });
    const key = this._key(type, capture);
    if (!this._listeners.has(key)) this._listeners.set(key, new Set());
    this._listeners.get(key).add(listener);
  }
  removeEventListener(type, listener, options) {
    const capture = options === true || (options && options.capture === true);
    this.removeCalls.push({ type, listener, capture });
    const set = this._listeners.get(this._key(type, capture));
    if (set) set.delete(listener);
  }
  dispatchEvent(type, event) {
    const set = this._listeners.get(this._key(type, false));
    if (set) for (const fn of Array.from(set)) fn(event || { type });
    const cap = this._listeners.get(this._key(type, true));
    if (cap) for (const fn of Array.from(cap)) fn(event || { type });
  }
  listenerCount(type) {
    let n = 0;
    for (const [key, set] of this._listeners) {
      if (key.startsWith(String(type) + '::')) n += set.size;
    }
    return n;
  }
  totalListeners() {
    let n = 0;
    for (const set of this._listeners.values()) n += set.size;
    return n;
  }
}

// 每个假 window 一个全新的 EventTarget 类：生命周期按 EventTarget.prototype 包装，
// 若跨用例共享同一原型，首个模块的 __cwLedger 守卫会让后续模块跳过安装、记账落到旧模块。
function createEventTargetClass() {
  return class FakeEventTarget extends FakeEventTargetBase {};
}

function makeElement(FakeEventTarget, id, tag) {
  // 继承当前 window 的 FakeEventTarget：生命周期包装的是该原型，元素自身的
  // add/removeEventListener 必须走同一原型才能被记账与精确移除。
  const el = new FakeEventTarget();
  el.id = id || '';
  el.tagName = (tag || 'div').toUpperCase();
  el.children = [];
  el.style = {};
  el.dataset = {};
  el.classList = { add() {}, remove() {}, toggle() {}, contains() { return false; } };
  el.parentNode = null;
  el.appendChild = function (child) { child.parentNode = this; this.children.push(child); return child; };
  el.removeChild = function (child) {
    const i = this.children.indexOf(child);
    if (i >= 0) this.children.splice(i, 1);
    child.parentNode = null;
    return child;
  };
  el.remove = function () { if (this.parentNode) this.parentNode.removeChild(this); };
  return el;
}

function createFakeDocument(FakeEventTarget) {
  class FakeDocument extends FakeEventTarget {
    constructor() {
      super();
      this.nodes = new Map();
      this.head = makeElement(FakeEventTarget, 'head', 'head');
      this.body = makeElement(FakeEventTarget, 'body', 'body');
    }
    getElementById(id) {
      const node = this.nodes.get(id) || null;
      // 与真实 DOM 一致：removeChild 后即使注册表还在，也不应再被 getElementById 找到。
      return node && node.parentNode ? node : null;
    }
    querySelectorAll(selector) {
      const m = selector.match(/^\[id\^="([^"]+)"\]$/);
      if (m) return Array.from(this.nodes.values()).filter((n) => n.id.startsWith(m[1]));
      return [];
    }
    createElement(tag) { return makeElement(FakeEventTarget, null, tag); }
    register(el, parent) {
      if (el.id) this.nodes.set(el.id, el);
      (parent || this.body).appendChild(el);
      return el;
    }
  }
  return new FakeDocument();
}

function makeLocalStorage(initial) {
  const m = new Map(Object.entries(initial || {}));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    key: (i) => Array.from(m.keys())[i] ?? null,
    get length() { return m.size; },
    clear: () => m.clear(),
    _map: m,
  };
}

function makeIdbRequest() {
  const listeners = new Map();
  const req = {
    result: null,
    error: null,
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener() {},
    dispatch(type, event) {
      const set = listeners.get(type);
      if (set) for (const fn of Array.from(set)) fn(event || { target: req });
      const prop = 'on' + type;
      if (typeof req[prop] === 'function') req[prop](event || { target: req });
    },
  };
  return req;
}

function makeIndexedDB({ blocked = false } = {}) {
  const openCalls = [];
  const deleteCalls = [];
  const closed = [];
  return {
    open(name) {
      openCalls.push(name);
      const req = makeIdbRequest();
      queueMicrotask(() => {
        const db = {
          name,
          close() { closed.push(name); },
          objectStoreNames: { contains: () => false },
        };
        req.result = db;
        req.dispatch('success');
      });
      return req;
    },
    deleteDatabase(name) {
      deleteCalls.push(name);
      const req = makeIdbRequest();
      queueMicrotask(() => {
        if (blocked) {
          req.dispatch('blocked');
          queueMicrotask(() => req.dispatch('success'));
        } else {
          req.dispatch('success');
        }
      });
      return req;
    },
    _openCalls: openCalls,
    _deleteCalls: deleteCalls,
    _closed: closed,
  };
}

function makeFakeWindow(options) {
  const FakeEventTarget = createEventTargetClass();
  const win = new FakeEventTarget();
  win.EventTarget = FakeEventTarget;
  win.window = win;
  win.self = win;
  win.top = win;
  win.parent = win;
  win.document = createFakeDocument(FakeEventTarget);
  win.localStorage = makeLocalStorage(options && options.ls);
  win.indexedDB = makeIndexedDB(options && options.idb);
  win.toastr = { info() {}, error() {}, warning() {}, success() {} };
  // 用普通函数并校验 this===window，模拟浏览器 WebIDL 全局操作：
  // 若 flush 以 t.clear(id) 方式调用且未 bind(realm)，this 是记录对象，会抛 Illegal invocation。
  win.setInterval = function (...a) {
    if (this !== win) throw new TypeError('Illegal invocation (setInterval)');
    return globalThis.setInterval(...a);
  };
  win.clearInterval = function (...a) {
    if (this !== win) throw new TypeError('Illegal invocation (clearInterval)');
    return globalThis.clearInterval(...a);
  };
  win.setTimeout = function (...a) {
    if (this !== win) throw new TypeError('Illegal invocation (setTimeout)');
    return globalThis.setTimeout(...a);
  };
  win.clearTimeout = function (...a) {
    if (this !== win) throw new TypeError('Illegal invocation (clearTimeout)');
    return globalThis.clearTimeout(...a);
  };
  win.requestAnimationFrame = (fn) => globalThis.setTimeout(() => fn(Date.now()), 16);
  win.cancelAnimationFrame = (id) => globalThis.clearTimeout(id);
  win.fetch = async () => ({ ok: true });
  win.location = { href: 'http://127.0.0.1:8102/' };
  return win;
}

async function freshModule() {
  // 每次用 query 破缓存，拿到全新的模块状态（记账数组/安装标记）。
  mod = await import(LIFECYCLE_URL + '?t=' + Math.random() + '-' + Date.now());
  return mod;
}

beforeEach(() => {
  w = makeFakeWindow();
  globalThis.window = w;
  globalThis.document = w.document;
  globalThis.indexedDB = w.indexedDB;
});

afterEach(() => {
  delete globalThis.window;
  delete globalThis.document;
  delete globalThis.indexedDB;
  mod = null;
});

/* ----------------------------- 测试 ----------------------------- */

test('五个 hook 导出齐全，delete 为保留字别名', async () => {
  await freshModule();
  for (const name of ['activate', 'clean', 'delete', 'disable', 'enable']) {
    assert.equal(typeof mod[name], 'function', `缺少导出 ${name}`);
  }
  assert.equal(mod.delete, mod.deleteExtension);
  assert.equal(typeof mod.teardown, 'function');
  assert.equal(typeof w.__cwLifecycleTeardown, 'function');
});

test('监听记账：只摘本扩展记录的同一引用，宿主监听保留', async () => {
  await freshModule();

  // 1) 默认栈归属：测试文件注册的监听不含 src/ 帧，视为宿主/其他扩展，不记账。
  const hostWinFn = () => {};
  const hostDocFn = () => {};
  w.addEventListener('resize', hostWinFn);
  w.document.addEventListener('click', hostDocFn);
  assert.equal(mod.getLedgerStats().listeners.total, 0, '宿主监听不应被记录');

  // 2) 模拟扩展注册（测试注入归属判定，等价于调用栈来自 src/）。
  mod.setOwnerMatcher(() => true);
  const extWinFn = () => {};
  const extDocFn = () => {};
  const extElFn = () => {};
  const el = w.document.createElement('div');
  el.id = 'some-el';
  w.addEventListener('pointermove', extWinFn);
  w.document.addEventListener('visibilitychange', extDocFn);
  el.addEventListener('pointerdown', extElFn, true);
  assert.equal(mod.getLedgerStats().listeners.total, 3);

  // 3) teardown：精确 remove 三个引用，capture 标志一致。
  const report = await mod.teardown('test-listener');
  assert.equal(report.listeners.removed, 3);
  assert.equal(mod.getLedgerStats().listeners.active, 0);

  const removed = w.removeCalls.concat(w.document.removeCalls).concat(el.removeCalls);
  assert.ok(removed.some((c) => c.type === 'pointermove' && c.listener === extWinFn && c.capture === false));
  assert.ok(removed.some((c) => c.type === 'visibilitychange' && c.listener === extDocFn && c.capture === false));
  assert.ok(removed.some((c) => c.type === 'pointerdown' && c.listener === extElFn && c.capture === true));

  // 4) 宿主监听仍在且可触发。
  assert.equal(w.listenerCount('resize'), 1);
  assert.equal(w.document.listenerCount('click'), 1);
  let hostFired = 0;
  w.addEventListener('resize', () => { hostFired++; }); // 另一个宿主监听
  w.dispatchEvent('resize');
  assert.ok(hostFired >= 1);

  // 5) 扩展监听已失效。
  let extFired = 0;
  w.addEventListener('pointermove', () => { extFired++; }); // 注意：这是 teardown 后新注册的，不影响旧引用断言
  w.dispatchEvent('pointermove');
  // 旧 extWinFn 不应被调用（它是 noop，改用计数函数重测）
  assert.equal(extFired, 1, '新注册监听正常，旧监听已移除');

  mod.setOwnerMatcher(null);
});

test('定时器：owned interval/timeout 被 clear，宿主定时器不动', async () => {
  await freshModule();

  mod.setOwnerMatcher(() => false);
  let hostTicks = 0;
  const hostId = w.setInterval(() => { hostTicks++; }, 20);

  mod.setOwnerMatcher(() => true);
  let ownedTicks = 0;
  const ownedId = w.setInterval(() => { ownedTicks++; }, 20);
  const ownedTimeout = w.setTimeout(() => { ownedTicks += 100; }, 5000);

  assert.equal(mod.getLedgerStats().timers.total, 2);

  const report = await mod.teardown('test-timers');
  assert.equal(report.timers.removed, 2);
  assert.equal(mod.getLedgerStats().timers.active, 0);

  await new Promise((r) => setTimeout(r, 90));
  assert.equal(ownedTicks, 0, 'owned interval 必须被 clear');
  assert.ok(hostTicks > 0, '宿主定时器不应被 clear');
  w.clearInterval(hostId);
  w.clearTimeout(ownedTimeout);
  mod.setOwnerMatcher(null);
});

test('fetch：启动失败路径（无 __cwV329）也还原为原生，安装标记删除', async () => {
  await freshModule();

  const nativeFetch = async () => ({ native: true });
  w.fetch = function wrappedFetch() { return nativeFetch(); };
  w.__cwCompliancePristineFetch = nativeFetch;
  w.__cwComplianceInstalled = true;
  w.__cwWireTapInstalled = true;
  w.__cwComplianceRestore = () => {}; // 模拟 compliance 挂的全局（teardown 用静态 import 还原）
  w.__cwV329 = undefined; // main.js 404：boot.js 未执行

  const report = await mod.teardown('startup-failure');
  assert.equal(report.fetchRestored, true);
  assert.equal(w.fetch, nativeFetch);
  assert.equal('__cwCompliancePristineFetch' in w, false);
  assert.equal('__cwComplianceInstalled' in w, false);
  assert.equal('__cwWireTapInstalled' in w, false);
  assert.equal('__cwComplianceRestore' in w, false);

  // 幂等：再调一次不抛，fetch 仍是原生。
  const again = await mod.teardown('startup-failure-2');
  assert.equal(again.errors.length, 0);
  assert.equal(w.fetch, nativeFetch);
});

test('全局：前缀/编辑器清单删除，锁复位 false 且非枚举，宿主全局保留', async () => {
  await freshModule();

  let hostApiRestored = false;
  Object.assign(w, {
    __cwFoo: 1,
    __cwBar: 2,
    __cwV329: { cleanup() {} },
    __cwCompatRestore: () => {},
    __cwHostApiReport: { source: 'rest-fallback' },
    __cwHostApi: { restore: () => { hostApiRestored = true; delete w.updateCharacterWith; } },
    __cardWriterV329Loaded: true,
    __modeloX: 3,
    __cardData: { a: 1 },
    __getChatSessions: () => [],
    setMvuDiscussMode: () => {},
    updateCharacterWith: () => {},
    __cwLifecycleTeardown: () => {},
    // 宿主/其他扩展全局，必须保留
    someHostGlobal: 'keep-me',
    generate: () => {},
    toastr: w.toastr,
  });

  const report = await mod.teardown('test-globals');

  for (const k of ['__cwFoo', '__cwBar', '__cwV329', '__cwCompatRestore', '__cwHostApiReport',
    '__cwHostApi', '__modeloX', '__cardData', '__getChatSessions', 'setMvuDiscussMode',
    '__cwLifecycleTeardown']) {
    assert.equal(k in w, false, `应删除全局 ${k}`);
  }
  // host-api 走其自带 restore（仅在我们定义过时删 updateCharacterWith）。
  assert.equal(hostApiRestored, true);
  assert.equal(report.hostApiRemoved, true);
  assert.equal('updateCharacterWith' in w, false);
  // 锁：值复位 false；非枚举（Object.keys 前缀计数为 0），但 own property 仍在。
  assert.equal(w.__cardWriterV329Loaded, false);
  assert.equal(Object.keys(w).includes('__cardWriterV329Loaded'), false);
  assert.ok(Object.getOwnPropertyNames(w).includes('__cardWriterV329Loaded'));
  // 宿主全局原样保留。
  assert.equal(w.someHostGlobal, 'keep-me');
  assert.equal(typeof w.generate, 'function');
  assert.equal(typeof w.toastr.info, 'function');
  assert.ok(report.globals.includes('__cwFoo'));
});

test('host-api 已有酒馆实现时：不调用 restore、不删 updateCharacterWith', async () => {
  await freshModule();
  const hostFn = () => 'tavern-helper';
  Object.assign(w, {
    __cwHostApiReport: { source: 'tavern-helper', updateCharacterWith: 'tavern-helper' },
    // 注意：安装早退时不会挂 window.__cwHostApi 命名空间
    updateCharacterWith: hostFn,
  });
  const report = await mod.teardown('host-api-occupied');
  assert.equal(report.hostApiRemoved, false);
  assert.equal(w.updateCharacterWith, hostFn);
});

test('DOM：移除全部 modelo-char-generator-* 节点，其他节点保留', async () => {
  await freshModule();

  const mk = (id, tag, parent) => {
    const node = w.document.createElement(tag);
    node.id = id;
    return w.document.register(node, parent);
  };
  const style = mk('modelo-char-generator-modal-style', 'style', w.document.head);
  const wrap = mk('modelo-char-generator-modal-wrap', 'div', w.document.body);
  const icon = mk('modelo-char-generator-float-icon', 'div', w.document.body);
  const keep = mk('host-chat-panel', 'div', w.document.body);

  const report = await mod.teardown('test-dom');
  assert.ok(report.dom.includes('modelo-char-generator-modal-style'));
  assert.ok(report.dom.includes('modelo-char-generator-modal-wrap'));
  assert.ok(report.dom.includes('modelo-char-generator-float-icon'));
  assert.equal(w.document.getElementById('modelo-char-generator-modal-style'), null);
  assert.equal(w.document.getElementById('modelo-char-generator-modal-wrap'), null);
  assert.equal(w.document.getElementById('modelo-char-generator-float-icon'), null);
  assert.ok(style.parentNode === null && wrap.parentNode === null && icon.parentNode === null);
  assert.ok(keep.parentNode === w.document.body, '非扩展节点不能被删');
});

test('delete：localStorage 前缀+无前缀自有键清理，保留无关键；IDB 双库删除', async () => {
  await freshModule();

  const ls = w.localStorage;
  const shouldRemove = [
    'szxq_float_icon_v1', 'szxq_send_toggles', 'cw_persona', 'cw_session_title_off',
    'cw-theme', 'modelo_char_generator_state', 'modelo_char_generator_agent_state_abc',
    'modelo_char_generator_slots_v1', 'card_writer_v2', 'my_carder_db',
    'userPersona', 'aiPersona', 'userAvatar', 'aiAvatar',
  ];
  const shouldKeep = ['keep_me', 'other_extension_key', 'my_other_data'];
  for (const k of shouldRemove.concat(shouldKeep)) ls.setItem(k, 'v');

  const result = await mod.delete();

  for (const k of shouldRemove) assert.equal(ls.getItem(k), null, `应删除 LS 键 ${k}`);
  for (const k of shouldKeep) assert.equal(ls.getItem(k), 'v', `不得误删 LS 键 ${k}`);
  assert.ok(result.storage.removedLS.includes('cw-theme'));
  assert.ok(result.storage.removedLS.includes('userPersona'));
  assert.ok(result.storage.removedLS.includes('aiAvatar'));

  assert.deepEqual(w.indexedDB._deleteCalls.sort(), ['card_writer_v2', 'my_carder_db'].sort());
  assert.ok(result.storage.idbResults.every((r) => r.ok === true));
});

test('IDB onblocked：主动 close 本扩展跟踪的连接后删除成功', async () => {
  // 用 blocked 版 IDB 重建环境与模块。
  w = makeFakeWindow({ idb: makeIndexedDB({ blocked: true }) });
  globalThis.window = w;
  globalThis.indexedDB = w.indexedDB;
  await freshModule();

  const req = w.indexedDB.open('my_carder_db');
  await new Promise((r) => req.addEventListener('success', r)); // 等连接建立并被记账
  assert.ok(w.indexedDB._openCalls.includes('my_carder_db'));

  const result = await mod.deleteDatabaseAsync('my_carder_db', 500, w.indexedDB);
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.ok(w.indexedDB._closed.includes('my_carder_db'), 'onblocked 时必须关闭跟踪连接');
});

test('enable：同页不重新注入，toast 提示整页刷新；disable/clean 走 teardown', async () => {
  await freshModule();
  const messages = [];
  w.toastr.info = (msg) => messages.push(msg);

  const enabled = await mod.enable();
  assert.equal(enabled.requiresReload, true);
  assert.equal(enabled.toasted, true);
  assert.match(messages[0], /刷新/);

  w.__cwFoo = 1;
  await mod.disable();
  assert.equal('__cwFoo' in w, false);

  w.__cwBar = 2;
  const cleaned = await mod.clean();
  assert.equal(cleaned.reason, 'clean');
  assert.equal('__cwBar' in w, false);
});

test('teardown 幂等：连调两次不抛，第二次无新增监听/定时器清理', async () => {
  await freshModule();
  mod.setOwnerMatcher(() => true);
  w.addEventListener('click', () => {});
  const first = await mod.teardown('idempotent-1');
  assert.equal(first.listeners.removed, 1);
  const second = await mod.teardown('idempotent-2');
  assert.equal(second.errors.length, 0);
  assert.equal(second.listeners.removed, 0);
  assert.equal(second.timers.removed, 0);
  mod.setOwnerMatcher(null);
});

test('jsdom 集成：真实 EventTarget.prototype 记账 + 真实 DOM 移除 + fetch 还原', async () => {
  const dom = new JSDOM('<!doctype html><html><head><style id="modelo-char-generator-modal-style"></style></head><body><div id="modelo-char-generator-modal-wrap"></div><div id="host-el"></div></body></html>', {
    url: 'http://127.0.0.1:8102/',
  });
  const jw = dom.window;
  globalThis.window = jw;
  globalThis.document = jw.document;
  globalThis.indexedDB = undefined;

  const jmod = await import(LIFECYCLE_URL + '?t=jsdom-' + Math.random());
  jmod.setOwnerMatcher(() => true);

  let fired = 0;
  jw.addEventListener('resize', () => { fired++; });
  jw.document.addEventListener('click', () => { fired++; });
  assert.equal(jmod.getLedgerStats().listeners.total, 2);

  const nativeFetch = async () => ({ ok: true });
  jw.fetch = function wrapped() { return nativeFetch(); };
  jw.__cwCompliancePristineFetch = nativeFetch;

  const report = await jmod.teardown('jsdom');
  assert.equal(report.listeners.removed, 2);
  assert.equal(jw.fetch, nativeFetch);
  assert.equal(jw.document.getElementById('modelo-char-generator-modal-style'), null);
  assert.equal(jw.document.getElementById('modelo-char-generator-modal-wrap'), null);
  assert.ok(jw.document.getElementById('host-el'));

  jw.dispatchEvent(new jw.Event('resize'));
  jw.document.dispatchEvent(new jw.Event('click'));
  assert.equal(fired, 0, 'teardown 后监听必须失效');

  jmod.setOwnerMatcher(null);
  jw.close();
});
