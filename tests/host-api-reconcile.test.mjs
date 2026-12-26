/*
 * host-api-reconcile.test.mjs —— E323 JSR 晚到对账 + probe 父窗守卫 + restore 所有权
 *
 * 运行：node tests/host-api-reconcile.test.mjs
 *
 * 对应 audit2/work-fix/E323.md 缺陷 A/B 与 B323.md「JSR 对账」节：
 *   R1 probeExisting：顶层 parent===window 不得误报 window.parent；其他父窗的外部函数可报，
 *      带 __cwHostApiRestV1 品牌的自家函数在父窗分支也必须跳过。
 *   R2 晚到外部实现（JSR 4.12.2 只写 window.TavernHelper、不写 window.updateCharacterWith）：
 *      后台对账把 window 占位换成外部函数，report 翻正并同步 __cwHostApiState；
 *      加载期捕获旧 REST 引用的调用点经入口再探转发到外部实现，且不发 REST 请求。
 *   R3 对账成功后 restoreHostApi：外部函数必须保留（禁用本扩展不得删掉 JSR），report 保持翻正；
 *      重新 install 不得覆盖外部实现。
 *   R4 早到外部实现（默认安装顺序）：install 立即命中、不启动对账 timer、不发额外请求，
 *      且不定义 window.updateCharacterWith（JSR 4.12.2 本就不写它）。
 *   R5 对账超时（可配 timeoutMs）仍未发现外部实现：保持 REST 占位与 rest-fallback 记账。
 */

import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';

const HOST_API_URL = new URL('../src/patch/host-api.js', import.meta.url).href;
const REST_BRAND = '__cwHostApiRestV1';

let lastEnv = null;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function makeWindow({ th = null, parent = null, reconcile = { intervalMs: 10, timeoutMs: 5000 } } = {}) {
  const fetchCalls = [];
  const w = {
    console,
    fetch: async (url, init = {}) => {
      fetchCalls.push({ url: String(url), method: String(init.method || 'GET').toUpperCase(), body: init.body ?? null });
      return {
        ok: true,
        status: 200,
        text: async () => 'OK',
        json: async () => ({}),
      };
    },
    FormData: class FakeFormData {
      append() {}
    },
    Blob: globalThis.Blob,
    document: { querySelectorAll: () => [] },
    SillyTavern: { getContext: () => null },
    addEventListener() {},
  };
  w.window = w;
  w.self = w;
  w.parent = parent || w;
  if (th) w.TavernHelper = th;
  if (reconcile) w.__cwHostApiReconcile = reconcile;
  return { w, fetchCalls };
}

async function loadModule(w) {
  globalThis.window = w;
  globalThis.document = w.document;
  return import(HOST_API_URL + '?r=' + Math.random() + '-' + Date.now() + '-' + Math.random());
}

async function setup(options = {}) {
  const env = makeWindow(options);
  env.mod = await loadModule(env.w);
  env.report = env.mod.installHostApi();
  lastEnv = env;
  return env;
}

async function waitFor(predicate, { timeout = 1000, interval = 10, label = 'condition' } = {}) {
  const start = Date.now();
  let lastErr;
  while (Date.now() - start < timeout) {
    try {
      if (predicate()) return Date.now() - start;
    } catch (err) {
      lastErr = err;
    }
    await sleep(interval);
  }
  throw new Error('等待超时：' + label + (lastErr ? '；lastErr=' + (lastErr && lastErr.message) : ''));
}

beforeEach(() => {
  lastEnv = null;
  delete globalThis.window;
  delete globalThis.document;
});

afterEach(() => {
  try { if (lastEnv && lastEnv.mod) lastEnv.mod.restoreHostApi(); } catch (_) { /* ignore */ }
  lastEnv = null;
  delete globalThis.window;
  delete globalThis.document;
});

/* -------------------------------- R1 -------------------------------- */

test('R1a 顶层窗口 parent===window：REST 安装后 probeExisting 不得误报 source=window.parent', async () => {
  const env = await setup();
  assert.equal(env.report.source, 'rest-fallback');
  assert.equal(typeof env.w.updateCharacterWith, 'function');
  assert.equal(env.w.updateCharacterWith[REST_BRAND], true);

  // 关键：parent 与 window 同一对象时，parent 分支必须被守卫跳过；
  // window 分支也因 REST_BRAND 跳过；无 TH → null（而不是把自家函数报成 window.parent）。
  const found = env.mod.probeExisting();
  assert.equal(found, null, 'parent===window 时不得把自家 REST 报成 window.parent');
});

test('R1b 其他父窗口的外部函数可报 window.parent；带 REST 品牌的父函数必须跳过', async () => {
  const external = async function parentJsr() { return 'parent-external'; };
  const branded = async function parentRest() {};
  branded[REST_BRAND] = true;

  // 父窗有外部实现
  const parent1 = { updateCharacterWith: external };
  const env1 = await setup({ parent: parent1 });
  const hit1 = env1.mod.probeExisting();
  assert.ok(hit1, '应探测到父窗口外部实现');
  assert.equal(hit1.source, 'window.parent');
  assert.equal(hit1.fn, external);

  // 父窗只有本扩展品牌的 REST：跳过，且不得命中
  const parent2 = { updateCharacterWith: branded };
  const env2 = await setup({ parent: parent2 });
  const hit2 = env2.mod.probeExisting();
  assert.equal(hit2, null, '父窗上的自家 REST 品牌函数必须跳过');
});

/* -------------------------------- R2 -------------------------------- */

test('R2 JSR 晚到：后台对账替换 window 占位、翻正 report/state，旧 REST 引用入口转发', async () => {
  const env = await setup();
  const { w } = env;

  assert.equal(env.report.source, 'rest-fallback');
  assert.equal(env.report.degraded, true);
  const restRef = w.updateCharacterWith; // 加载期可能已捕获的旧 REST 引用
  assert.equal(restRef[REST_BRAND], true);

  // 模拟 JSR 4.12.2 在 jQuery ready / 动态 import 后才就绪：只写 TavernHelper，不写 window。
  const jsrCalls = [];
  const jsrFn = async function lateJsrUpdateCharacterWith(name, mutator) {
    jsrCalls.push({ name, mutator });
    return 'jsr-result';
  };
  w.TavernHelper = { updateCharacterWith: jsrFn };

  const elapsed = await waitFor(
    () => w.__cwHostApiReport.source === 'TavernHelper' && w.updateCharacterWith === jsrFn,
    { label: '对账翻正为 TavernHelper' },
  );
  assert.ok(elapsed < 500, '对账应在首个轮询周期（250ms 量级，测试配置 10ms）内完成，实际 ' + elapsed + 'ms');

  // report 记账
  const rep = w.__cwHostApiReport;
  assert.equal(rep.updateCharacterWith, 'tavern-helper');
  assert.equal(rep.source, 'TavernHelper');
  assert.equal(rep.degraded, false);
  assert.equal(typeof rep.adoptedLateAt, 'number');
  assert.ok(rep.adoptedLateAt > 0);
  assert.equal(rep.adoptedFrom, 'TavernHelper');

  // 跨模块实例共享的全局状态同步翻正
  assert.equal(w.__cwHostApiState.mode, 'tavern-helper');
  assert.equal(w.__cwHostApiState.report, rep);

  // window 上已是 JSR 函数（非 REST 品牌）
  assert.equal(w.updateCharacterWith, jsrFn);
  assert.equal(w.updateCharacterWith[REST_BRAND], undefined);

  // 旧 REST 引用被调用时，入口再探并转发给 JSR；不得走 REST 的 /all、/merge 请求。
  const mutator = (c) => c;
  const ret = await restRef('C-char', mutator);
  assert.equal(ret, 'jsr-result');
  assert.equal(jsrCalls.length, 1);
  assert.equal(jsrCalls[0].name, 'C-char');
  assert.equal(jsrCalls[0].mutator, mutator);
  assert.equal(env.fetchCalls.length, 0, '转发路径不得发起任何 REST 网络请求');
});

/* -------------------------------- R3 -------------------------------- */

test('R3 对账后 restore：外部 JSR 函数保留不删，report 保持翻正；重装不覆盖', async () => {
  const env = await setup();
  const { w, mod } = env;

  const jsrFn = async function jsrUcw() { return 'jsr'; };
  w.TavernHelper = { updateCharacterWith: jsrFn };
  await waitFor(() => w.updateCharacterWith === jsrFn, { label: '对账完成' });

  mod.restoreHostApi();

  // 禁用本扩展：window 上的 JSR 函数必须原样保留（关键所有权保护）。
  assert.equal(w.updateCharacterWith, jsrFn, '已对账到外部实现时 restore 不得删除 JSR 函数');
  assert.equal(w.TavernHelper.updateCharacterWith, jsrFn);
  assert.equal(w.__cwHostApiReport.source, 'TavernHelper');
  assert.equal(w.__cwHostApiReport.updateCharacterWith, 'tavern-helper');

  // 重新安装：window 上已是采纳来的外部函数（非品牌），探测立即早返回，不定义 REST、不覆盖。
  // source 如实为 'window'（采纳时已 define 到 window）；关键是函数身份不变、分类为 tavern-helper。
  const rep2 = mod.installHostApi();
  assert.equal(rep2.updateCharacterWith, 'tavern-helper');
  assert.ok(['window', 'TavernHelper'].includes(rep2.source), 'source 实际=' + rep2.source);
  assert.equal(w.updateCharacterWith, jsrFn);
  assert.equal(w.updateCharacterWith[REST_BRAND], undefined);
});

/* -------------------------------- R4 -------------------------------- */

test('R4 早到 JSR（默认顺序）：零对账 timer、零额外请求，且不定义 window.updateCharacterWith', async () => {
  const jsrFn = async function earlyJsr() { return 'early'; };

  // 必须在 install 前装间谍；只统计对账回调（其源码含 probeExisting/stopReconcile），
  // 避免把 node:test 自身的定时器算进来。
  const origSetInterval = globalThis.setInterval;
  let reconcileIntervalCalls = 0;
  globalThis.setInterval = (fn, ms, ...rest) => {
    if (typeof fn === 'function' && /probeExisting|stopReconcile/.test(fn.toString())) {
      reconcileIntervalCalls += 1;
    }
    return origSetInterval(fn, ms, ...rest);
  };

  let env;
  try {
    env = await setup({ th: { updateCharacterWith: jsrFn }, reconcile: { intervalMs: 10, timeoutMs: 5000 } });
    await sleep(300);
  } finally {
    globalThis.setInterval = origSetInterval;
  }
  const { w } = env;

  assert.equal(env.report.source, 'TavernHelper');
  assert.equal(env.report.degraded, false);
  // JSR 4.12.2 不写 window.updateCharacterWith；卡写器早返回也不应 define。
  assert.equal(w.updateCharacterWith, undefined);
  assert.equal(reconcileIntervalCalls, 0, '早到外部实现路径不得启动对账 timer');
  assert.equal(env.fetchCalls.length, 0, '探测阶段不得发网络请求');
});

/* -------------------------------- R5 -------------------------------- */

test('R5 对账超时仍无外部实现：保持 REST 占位与 rest-fallback，不翻案', async () => {
  const env = await setup({ reconcile: { intervalMs: 10, timeoutMs: 60 } });
  const { w } = env;
  assert.equal(env.report.source, 'rest-fallback');

  await sleep(300);

  assert.equal(w.__cwHostApiReport.source, 'rest-fallback');
  assert.equal(w.__cwHostApiReport.degraded, true);
  assert.equal(typeof w.updateCharacterWith, 'function');
  assert.equal(w.updateCharacterWith[REST_BRAND], true);
  assert.equal(w.__cwHostApiReport.adoptedLateAt, null);
});
