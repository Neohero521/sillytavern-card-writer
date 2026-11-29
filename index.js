/* 我的写卡器 · SillyTavern 扩展入口（v3 移植版）
 *
 * 329.59 原脚本整体移植：界面、存档、悬浮图标、热插拔、生成管线保持原样。
 * 唯一替换的是「Agent 执行层」——操作块的实际写入走 src/agent 资源层。
 */
(function () {
  'use strict';

  const VERSION = '3.0.2';
  const TAG = '[写卡器]';

  function resolveScriptUrl() {
    try {
      if (document.currentScript && document.currentScript.src) return document.currentScript.src;
    } catch (_) { /* ignore */ }
    const scripts = Array.from(document.querySelectorAll('script[src]'));
    const hit = scripts.filter((s) => /sillytavern-card-writer\/index\.js/.test(s.src)).pop();
    return hit ? hit.src : null;
  }

  if (window.__cardWriterV329Loaded) {
    console.warn(TAG, '已有实例在运行，跳过重复加载');
    return;
  }
  window.__cardWriterV329Loaded = true;

  const url = resolveScriptUrl();
  const base = url ? new URL('.', url).href : '/scripts/extensions/third-party/sillytavern-card-writer/';

  (async () => {
    const compat = await import(/* webpackIgnore: true */ base + 'src/compat/tavern-helper.js?ver=' + VERSION);
    const bridge = await import(/* webpackIgnore: true */ base + 'src/bridge.js?ver=' + VERSION);
    compat.installCompat();
    bridge.installBridge();
    console.log(TAG, 'v329.59 宿主兼容层已就绪', window.__cwCompatReport);
    await import(/* webpackIgnore: true */ base + 'src/v329/cardwriter.js?ver=' + VERSION);
    if (window.__cwV329 && typeof window.__cwV329.entry === 'function' && typeof window.$ !== 'function') {
      window.__cwV329.entry();
    }
  })().catch((err) => {
    window.__cardWriterV329Loaded = false;
    console.error(TAG, '启动失败', err);
    try {
      if (window.toastr) window.toastr.error('写卡器加载失败：' + (err && err.message ? err.message : err), '写卡器');
    } catch (_) { /* ignore */ }
  });
})();
