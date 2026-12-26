/* 我的写卡器 · SillyTavern 扩展入口（v3.2 模块化版）
 *
 * 这个文件只做三件事：
 *   1. 计算扩展自身的 URL（后续所有模块都以它做基址动态 import，不必打包）；
 *   2. 装宿主兼容层（src/compat/tavern-helper.js，把 329 时代的旧 API 垫到新版酒馆上）；
 *   3. import src/main.js —— 那里按「state → 各领域模块 → boot」的顺序装配整棵树，
 *      boot 里才会注册脚本按钮、悬浮图标与 window.__cwV329。
 *
 * 功能面与 3.1.66 完全等价，只是从 49524 行单文件变成了分模块。
 */
// 官方 lifecycle hooks：必须由入口模块导出（manifest.hooks 指向这些名字），
// 具体实现在 patch/lifecycle.js —— 保持本文件薄，只做「基址解析 + 兼容层 + 模块树 + hook 转发」。
export { activate, clean, delete } from './src/patch/lifecycle.js';

(function () {
  'use strict';

  if (window.__cardWriterV329Loaded) {
    console.warn('[写卡器]', '已有实例在运行，跳过重复加载');
    return;
  }
  window.__cardWriterV329Loaded = true;

  const VERSION = window.__cwBuildTag || document.currentScript?.dataset?.version || '3.2.1';
  const TAG = '[写卡器]';

  // ★3.2.1 修复「目录改名即启动失败」（1.19.1 真机复现）：
  //   ST 1.19 用 <script type="module" id="third-party_<dir>-js" src="…/index.js"> 注入第三方扩展，
  //   而 module 脚本里 document.currentScript 恒为 null，旧实现只能落到写死目录名的兜底基址；
  //   目录一旦改名（如 cw-renamed-test），基址就 404，compat/main 全部 import 失败。
  //   现改为：按 URL 形状匹配任意目录名，再退到 ST 生成的 script id，最后才用兜底基址。
  const FALLBACK_BASE = '/scripts/extensions/third-party/sillytavern-card-writer/';

  function resolveScriptUrl() {
    try {
      if (document.currentScript && document.currentScript.src) return document.currentScript.src;
    } catch (_) { /* module 脚本下恒为 null，继续兜底 */ }

    try {
      const hits = Array.from(document.querySelectorAll('script[src]'))
        .map((s) => s.src)
        .filter((src) => /\/extensions\/third-party\/[^/]+\/index\.js(?:[?#]|$)/.test(src));
      if (hits.length) return hits[hits.length - 1];
    } catch (_) { /* ignore */ }

    try {
      const tagged = Array.from(document.querySelectorAll('script[id^="third-party_"]'));
      const last = tagged[tagged.length - 1];
      if (last && last.src) return last.src;
      if (last) {
        const dir = String(last.id).replace(/^third-party_/, '').replace(/-js$/, '');
        if (dir) return '/scripts/extensions/third-party/' + dir + '/index.js';
      }
    } catch (_) { /* ignore */ }

    return null;
  }

  const url = resolveScriptUrl();
  const base = url ? new URL('.', url).href : FALLBACK_BASE;
  const bust = '?ver=' + encodeURIComponent(VERSION);

  (async () => {
    const compat = await import(/* webpackIgnore: true */ base + 'src/compat/tavern-helper.js' + bust);
    compat.installCompat();
    console.log(TAG, '宿主兼容层就绪', window.__cwCompatReport);
    // 合规补丁层：必须在 main.js 之前接管 pristine fetch（boot 里会包装 window.fetch 抓包），
    //   由它在出口补齐 CSRF 头，并在卸载/禁用时把宿主 fetch 还原。
    const patch = await import(/* webpackIgnore: true */ base + 'src/patch/compliance.js' + bust);
    try { patch.installCompliancePatch(); } catch (_pErr) { /* 装不上就按宿主原生跑 */ }
    await import(/* webpackIgnore: true */ base + 'src/main.js' + bust);
    try { patch.bindComplianceCleanup(); } catch (_cErr) { /* ignore */ }
  })().catch((err) => {
    window.__cardWriterV329Loaded = false;
    console.error(TAG, '启动失败', err);
    try {
      if (window.toastr) {
        window.toastr.error('写卡器加载失败：' + (err && err.message ? err.message : err), '写卡器');
      }
    } catch (_) { /* ignore */ }
  });
})();
