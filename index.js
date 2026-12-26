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
(function () {
  'use strict';

  if (window.__cardWriterV329Loaded) {
    console.warn('[写卡器]', '已有实例在运行，跳过重复加载');
    return;
  }
  window.__cardWriterV329Loaded = true;

  const VERSION = window.__cwBuildTag || document.currentScript?.dataset?.version || '3.2.0';
  const TAG = '[写卡器]';

  function resolveScriptUrl() {
    try {
      if (document.currentScript && document.currentScript.src) return document.currentScript.src;
    } catch (_) { /* ignore */ }
    const scripts = Array.from(document.querySelectorAll('script[src]'));
    const hit = scripts.filter((s) => /sillytavern-card-writer\/index\.js/.test(s.src)).pop();
    return hit ? hit.src : null;
  }

  const url = resolveScriptUrl();
  const base = url ? new URL('.', url).href : '/scripts/extensions/third-party/sillytavern-card-writer/';
  const bust = '?ver=' + encodeURIComponent(VERSION);

  (async () => {
    const compat = await import(/* webpackIgnore: true */ base + 'src/compat/tavern-helper.js' + bust);
    compat.installCompat();
    console.log(TAG, '宿主兼容层就绪', window.__cwCompatReport);
    await import(/* webpackIgnore: true */ base + 'src/main.js' + bust);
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
