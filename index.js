/* 我的写卡器 · SillyTavern 扩展入口（v3.2 模块化版）
 *
 * 这个文件只做四件事：
 *   1. 用 `import.meta.url` 取得扩展自身的 URL（这是 module 里唯一可靠的「我是谁」，
 *      `document.currentScript` 在 module 下恒为 null，见 3.2.1 的真机复现）；
 *   2. 装宿主兼容层（src/compat/tavern-helper.js）与宿主 API 兜底（src/patch/host-api.js）；
 *   3. 装合规补丁层（src/patch/compliance.js，出口补 CSRF、可还原宿主 fetch），
 *      再 import src/main.js 装配整棵树；
 *   4. 转发官方 lifecycle hooks（manifest.hooks 指向这些导出）。
 *
 * 启动失败时走同一条 teardown：还原 fetch / 还原 compat 覆盖的宿主全局 / 复位重入锁，
 * 不留半截状态给同页的下一次启用（审计 B4「启动失败路径残留」）。
 */
// 官方 lifecycle hooks：必须由入口模块导出（manifest.hooks 指向这些名字），
// 具体实现在 patch/lifecycle.js —— 保持本文件薄：只做「基址 + 三层补丁 + 模块树 + hook 转发」。
export { activate, clean, delete, disable, enable } from './src/patch/lifecycle.js';

(function () {
  'use strict';

  const TAG = '[写卡器]';
  const VERSION = window.__cwBuildTag || '3.2.4';

  if (window.__cardWriterV329Loaded) {
    console.warn(TAG, '已有实例在运行，跳过重复加载');
    return;
  }
  window.__cardWriterV329Loaded = true;

  // ★3.2.2：基址只用 import.meta.url。
  //   3.2.1 的「扫 script[src] 取最后一个命中」在同页装了别的扩展时会取错 URL（审计 D9，jsdom 可复现），
  //   而 import.meta.url 是 ECMAScript 规定的「本模块自身的 URL」，无论目录改名、子路径反代、
  //   同页多个扩展都恒等于正确答案。这也是 ST 1.17+ 唯一承诺的加载方式（入口按 ESM 注入）。
  let BASE = '';
  try {
    BASE = new URL('./', import.meta.url).href;
  } catch (_e) {
    BASE = '/scripts/extensions/third-party/sillytavern-card-writer/';
  }
  const bust = '?ver=' + encodeURIComponent(VERSION);
  const mod = (p) => import(/* webpackIgnore: true */ BASE + p + bust);

  (async () => {
    // 1) 宿主兼容层：把 329 时代的旧 API 垫到新版酒馆上（内部会记账原描述符，供 clean 还原）
    const compat = await mod('src/compat/tavern-helper.js');
    compat.installCompat();
    console.log(TAG, '宿主兼容层就绪', window.__cwCompatReport);

    // 1.5) ★3.2.3（C323）：四个无前缀人设/头像键一次性迁到 cw_ 前缀；失败保留旧键、读取回退，try/catch 吞错不阻断启动。
    try {
      const _sm = await mod('src/patch/storage-migrate.js');
      if (_sm && typeof _sm.migrateLegacyKeys === 'function') _sm.migrateLegacyKeys();
    } catch (_smErr) { console.warn(TAG, '存储键迁移未执行（旧键继续可用）', _smErr && _smErr.message); }

    // 2) 宿主 API 兜底：_tavernFn('updateCharacterWith') 先查 window[name]（tavern-core.js:15-40），
    //    这里补上 REST 实现，没装酒馆助手时主保存流程不再整段抛错（审计 B1）
    try {
      const hostApi = await mod('src/patch/host-api.js');
      (hostApi.installHostApi || hostApi.default || (() => {}))();
      console.log(TAG, '宿主 API 兜底就绪', window.__cwHostApiReport);
    } catch (_hErr) { console.warn(TAG, '宿主 API 兜底未装载', _hErr && _hErr.message); }

    // 3) 合规补丁层：必须在 main.js 之前接管 pristine fetch（boot 里会再包一层抓包）
    const patch = await mod('src/patch/compliance.js');
    try { patch.installCompliancePatch(); } catch (_pErr) { /* 装不上就按宿主原生跑 */ }

    await mod('src/main.js');
    try { patch.bindComplianceCleanup(); } catch (_cErr) { /* ignore */ }
  })().catch((err) => {
    console.error(TAG, '启动失败', err);
    // 启动失败也要回到干净状态：还原 fetch、还原被覆盖的宿主全局、复位重入锁
    try { window.__cwLifecycleTeardown && window.__cwLifecycleTeardown('startup-failure'); } catch (_t) { /* ignore */ }
    try { window.__cwComplianceRestore && window.__cwComplianceRestore(); } catch (_c) { /* ignore */ }
    try { window.__cwCompatRestore && window.__cwCompatRestore(); } catch (_r) { /* ignore */ }
    window.__cardWriterV329Loaded = false;
    try {
      if (window.toastr) {
        window.toastr.error('写卡器加载失败：' + (err && err.message ? err.message : err), '写卡器');
      }
    } catch (_) { /* ignore */ }
  });
})();
