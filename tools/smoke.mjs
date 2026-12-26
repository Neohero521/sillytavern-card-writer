/* 运行时冒烟：在 jsdom 里真实加载模块化后的写卡器。
 *
 *   - 造一个「像酒馆」的页面骨架 + ST 全局桩（getContext / eventSource / generateRaw / toastr ...）
 *   - 先跑 src/compat/tavern-helper.js 的 installCompat()，再 import src/main.js
 *   - 断言：window.__cwV329 注册、entry 可调用、编辑器能打开、DOM 里出现编辑器 iframe
 *
 * 这一步能抓到静态检查抓不到的问题：TDZ、循环 import 求值顺序、E 注册表跨 part 失效等。
 */
import { JSDOM } from 'jsdom';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const HTML = `<!DOCTYPE html><html><head><title>ST</title></head><body>
<div id="top-settings-holder"><div id="extensions_settings"></div></div>
<div id="extensionsMenu"></div>
<div id="chat"></div>
</body></html>`;

const dom = new JSDOM(HTML, { url: 'http://127.0.0.1:8000/', pretendToBeVisual: true });
const { window } = dom;

// ---- 把 jsdom 的 window 提升成全局（各模块里是裸 window/document 引用） ----
globalThis.window = window;
globalThis.document = window.document;
globalThis.self = window;
for (const k of [
  'navigator', 'location', 'history', 'screen', 'localStorage', 'sessionStorage', 'getComputedStyle',
  'requestAnimationFrame', 'cancelAnimationFrame', 'requestIdleCallback', 'MutationObserver',
  'ResizeObserver', 'IntersectionObserver', 'CustomEvent', 'Event', 'KeyboardEvent', 'MouseEvent',
  'PointerEvent', 'DOMParser', 'XMLHttpRequest', 'FormData', 'Blob', 'File', 'FileReader', 'Image',
  'URL', 'URLSearchParams', 'atob', 'btoa', 'alert', 'confirm', 'prompt', 'matchMedia', 'fetch',
  'Node', 'HTMLElement', 'Element', 'CSS', 'Notification', 'structuredClone', 'crypto',
  'TextEncoder', 'TextDecoder', 'AbortController', 'DOMException',
]) {
  try { if (window[k] !== undefined) globalThis[k] = window[k]; } catch (_) { /* ignore */ }
}
try { Object.defineProperty(window, 'top', { get: () => window, configurable: true }); } catch (_) {}
try { Object.defineProperty(window, 'parent', { get: () => window, configurable: true }); } catch (_) {}

// jQuery（酒馆页面一定注入）
const jqMod = require('jquery');
const $ = (typeof jqMod === 'function' && jqMod.fn) ? jqMod : jqMod(window);
window.$ = window.jQuery = $;
globalThis.$ = globalThis.jQuery = $;

// ---- SillyTavern 全局桩 ----
const listeners = new Map();
window.eventSource = {
  on(ev, fn) { if (!listeners.has(ev)) listeners.set(ev, []); listeners.get(ev).push(fn); },
  off(ev, fn) { const l = listeners.get(ev) || []; const i = l.indexOf(fn); if (i >= 0) l.splice(i, 1); },
  emit(ev, ...args) { for (const fn of [...(listeners.get(ev) || [])]) { try { fn(...args); } catch (e) { console.error('listener error', ev, e); } } },
  removeListener(ev, fn) { this.off(ev, fn); },
  once(ev, fn) { this.on(ev, fn); },
};
window.event_types = new Proxy({}, { get: (_, p) => String(p) });
window.extension_settings = {};
window.power_user = {};
window.oai_settings = {};
window.characters = [];
window.this_chid = undefined;
window.toastr = { info() {}, success() {}, warning() {}, error() {}, clear() {} };
window.SillyTavern = {
  getContext: () => ctx,
  libs: {},
};
const ctx = {
  characters: [], this_chid: undefined, chat: [], chatId: 'smoke', groups: [],
  eventSource: window.eventSource, eventTypes: window.event_types, event_types: window.event_types,
  extensionSettings: window.extension_settings, powerUserSettings: window.power_user,
  chatMetadata: {}, saveMetadata() {}, saveSettingsDebounced() {}, generate: async () => '{"ok":true}',
  getRequestHeaders: () => ({ 'Content-Type': 'application/json' }),
  substituteParams: (s) => s, name1: 'User', name2: 'Char',
};
window.getContext = () => ctx;
window.getRequestHeaders = () => ({ 'Content-Type': 'application/json' });
window.saveSettingsDebounced = () => {};
window.substituteParams = (s) => s;
window.saveMetadata = () => {};
const FAKE_REPLY = '收到！\n\n::: set description\n测试正文\n:::';
window.generateRaw = async () => FAKE_REPLY;
window.generate = async () => FAKE_REPLY;
window.generateQuietPrompt = async () => FAKE_REPLY;
window.triggerSlash = async () => '';
window.getCurrentMessages = () => [];
window.callPopup = async () => 'ok';
window.fetch = async (url, init) => {
  // 兜底：世界书/角色卡 REST 一律返回空结构，避免冒烟时抛网络错
  const body = /\/api\/worldinfo/.test(String(url)) ? '{}' : '{}';
  return { ok: true, status: 200, headers: { get: () => 'application/json' }, clone() { return this; },
    text: async () => body, json: async () => JSON.parse(body) };
};

// 记录未捕获异常
const errors = [];
window.addEventListener('error', (e) => errors.push(e.error || e.message));
window.addEventListener('unhandledrejection', (e) => errors.push(e.reason));
process.on('unhandledRejection', (r) => { errors.push(r); });

const rel = (p) => new URL('../' + p, import.meta.url).href;

const step = async (name, fn) => {
  try { await fn(); console.log('  ✔ ' + name); }
  catch (e) {
    console.log('  ✘ ' + name + ' → ' + (e && e.stack ? e.stack.split('\n').slice(0, 4).join('\n      ') : e));
    errors.push(e);
  }
};

console.log('== 冒烟开始 ==');
await step('安装宿主兼容层（compat）', async () => {
  const compat = await import(rel('src/compat/tavern-helper.js'));
  compat.installCompat();
});
await step('装配模块树（main.js）', async () => { await import(rel('src/main.js')); });
await step('window.__cwV329 已注册', async () => {
  if (!window.__cwV329 || typeof window.__cwV329.entry !== 'function') throw new Error('__cwV329 缺失');
});
await step('调用入口 entry()', async () => {
  window.__cwV329.entry();
  await new Promise((r) => setTimeout(r, 300));
});
await step('浮动按钮/入口 DOM 存在', async () => {
  const html = window.document.body.innerHTML;
  if (!/szxq|cw-/.test(html)) throw new Error('页面里没有任何写卡器 DOM（可能入口没跑起来）');
});
await step('打开编辑器 openEditor()', async () => {
  const mod = await import(rel('src/ui/editor/index.js'));
  await mod.openEditor();
  await new Promise((r) => setTimeout(r, 800));
});
await step('编辑器 iframe 已挂载', async () => {
  const f = window.document.querySelector('iframe');
  if (!f) throw new Error('没有生成编辑器 iframe');
  const d = f.contentDocument;
  if (!d || !/写卡|创作|card/i.test(d.documentElement.innerHTML)) throw new Error('iframe 内容为空');
});

const real = errors.filter((e) => e);
console.log(`\n== 冒烟结束：${real.length ? real.length + ' 个问题' : '全部通过'} ==`);
for (const e of real.slice(0, 8)) console.log(' -', e && e.stack ? String(e.stack).split('\n').slice(0, 6).join('\n   ') : e);

// 显式退出（审计 D2）：断言全过后进程曾 hang 到外部 timeout（实测 exit=124）。
// 根因：src/ui/float-icon.js:357 的 500ms setInterval（_fiBadgeTimer）等是 Node 常驻定时器
// （本脚本没有把 setInterval 映射进 jsdom，裸 setInterval 走 Node global，jsdom 的
// window.close() 清不掉它们；探针实测结束时 getActiveResourcesInfo() 仍有 2 个 Timeout）。
// 这些定时器的 id 是生成代码闭包私有，且按硬约束不能改 src/**，因此这里按断言结果显式结束。
// window.close() 仅作 jsdom 侧资源的尽力清理，不承担退出职责。
try { dom.window.close(); } catch (_) { /* jsdom 关闭失败不影响退出码 */ }
process.exit(real.length ? 1 : 0);
