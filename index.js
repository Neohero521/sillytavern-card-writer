/* 我的写卡器 · SillyTavern 扩展入口（v2 模块版）
 * 酒馆以经典 <script> 加载本文件，其余模块用动态 import 按相对路径加载。
 * 不写 DOM 桥接、不做 iframe、不依赖酒馆助手；一切走酒馆原生上下文。
 */
(function () {
  'use strict';

  const VERSION = '2.15.1';
  const TAG = '[写卡器]';

  function resolveScriptUrl() {
    try {
      if (document.currentScript && document.currentScript.src) return document.currentScript.src;
    } catch (_) { /* ignore */ }
    const scripts = Array.from(document.querySelectorAll('script[src]'));
    const hit = scripts.filter((s) => /sillytavern-card-writer\/index\.js/.test(s.src)).pop();
    return hit ? hit.src : null;
  }

  if (window.__cardWriterV2Loaded) {
    console.warn(TAG, '已有实例在运行，跳过重复加载');
    return;
  }
  window.__cardWriterV2Loaded = true;

  const url = resolveScriptUrl();
  const base = url ? new URL('.', url).href : '/scripts/extensions/third-party/sillytavern-card-writer/';

  import(/* webpackIgnore: true */ base + 'src/app.js?ver=' + VERSION)
    .then((mod) => mod.boot({ base, version: VERSION }))
    .catch((err) => {
      window.__cardWriterV2Loaded = false;
      console.error(TAG, '启动失败', err);
      try {
        if (window.toastr) window.toastr.error('写卡器加载失败：' + (err && err.message ? err.message : err), '写卡器');
      } catch (_) { /* ignore */ }
    });
})();
