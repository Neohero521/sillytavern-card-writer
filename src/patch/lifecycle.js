/* 我的写卡器 · 官方 lifecycle hooks（入口模块导出）
 *
 * 官方规范：扩展 lifecycle hook 必须是**入口模块（manifest.js 指向的文件）的导出函数**，
 * ST 在对应时机调用 activate / clean / delete：
 *   · activate —— 扩展启用时（本扩展在 import 时已完成装配，这里保持空实现以免重复初始化）
 *   · clean    —— 用户在扩展列表里点「清理扩展数据」时：卸载 UI + 还原宿主函数（不清存档）
 *   · delete   —— 删除扩展并勾选清数据时：clean + 清掉本扩展写在浏览器里的存档
 *
 * 这些函数都做了失败兜底：hook 抛错会让宿主把扩展标红，宁可静默。
 */

  // 与 329 时代沿用下来的三套前缀（szxq_ / cw_ / modelo_）对齐，删除时一并清理
  const LOCAL_PREFIXES = ['szxq_', 'cw_', 'modelo_', 'card_writer', 'my_carder'];
  const IDB_NAMES = ['my_carder_db', 'card_writer_v2'];

  function teardown() {
    try {
      const cw = window.__cwV329;
      if (cw && typeof cw.cleanup === 'function') cw.cleanup();
    } catch (_) { /* ignore */ }
    try { window.__cardWriterV329Loaded = false; } catch (_) { /* ignore */ }
    try {
      const icon = document.getElementById('modelo-char-generator-float-icon');
      if (icon && icon.parentNode) icon.parentNode.removeChild(icon);
    } catch (_) { /* ignore */ }
  }

  function clearStoredData() {
    try {
      const keys = [];
      for (let i = 0; i < localStorage.length; i++) keys.push(localStorage.key(i));
      keys.forEach((k) => {
        if (!k) return;
        if (LOCAL_PREFIXES.some((p) => k.indexOf(p) === 0)) localStorage.removeItem(k);
      });
    } catch (_) { /* ignore */ }
    try {
      if (typeof indexedDB === 'undefined') return;
      IDB_NAMES.forEach((name) => {
        try { indexedDB.deleteDatabase(name); } catch (_) { /* ignore */ }
      });
    } catch (_) { /* ignore */ }
  }

  export async function activate() {
    // 装配已在入口 import 阶段完成；这里只报个到，方便排查加载顺序
    try { console.debug('[写卡器] activate hook 已调用'); } catch (_) { /* ignore */ }
  }

  export async function clean() {
    teardown();
  }

  export async function deleteExtension() {
    teardown();
    clearStoredData();
  }

  // ST 按 manifest.hooks.delete 里的名字找导出，`delete` 是保留字，只能做别名导出
  export { deleteExtension as delete };
