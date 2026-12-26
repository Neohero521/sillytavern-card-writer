import { showToast } from '../../core/toast.js';
import { closeModal } from '../modal.js';



  // ============================================================================
  // SECTION 8  写卡器主界面 UI 渲染（欢迎页 · 聊天 · 预览）
  // ============================================================================
  // ===== 主界面 =====
import { part01, part02, part03, part04, part05, part06, part07, part08, part09, part10, part11, part12, part13 } from './session-parts.js';
/* openEditor：编辑器会话。所有编辑器局部量挂在 E 上，跨 part 共享；
 * 声明相（全部 function 声明）先执行，等价原脚本 try 块内的函数提升。 */
export async function openEditor() {
  const E = {};
  part01.defs(E);
  part02.defs(E);
  part03.defs(E);
  part04.defs(E);
  part05.defs(E);
  part06.defs(E);
  part07.defs(E);
  part08.defs(E);
  part09.defs(E);
  part10.defs(E);
  part11.defs(E);
  part12.defs(E);
  part13.defs(E);
  
      // ★ 修复 Bug1：编辑器重入锁——防止用户连点图标时并发打开/误触发上次会话
      if (typeof window !== 'undefined' && window.__cwEditorOpening) {
        try { console.log('[写卡器] 编辑器正在打开，忽略重复调用'); } catch (_) {}
        return;
      }
  
      // v326.1：关闭时若旧生成仍未退出，禁止立即打开新会话。否则两个闭包会同时写同一份存档。
      if (typeof window !== 'undefined' && window.__cwBackgroundGeneration) {
        try { showToast('上一轮生成仍在停止中，请稍等几秒再打开写卡器', 'warning', 5000); } catch (_) {}
        return;
      }
  if (typeof window !== 'undefined') window.__cwEditorOpening = true;
  E._editorSessionId = 'cw-editor-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
  try { window.__cwEditorSessionId = E._editorSessionId; } catch (_) {}
  
      // storage 事件只会在其他标签页修改 localStorage 时触发。
      try {
        if (!window.__cwStorageConflictBound) {
          window.__cwStorageConflictBound = true;
          let _storageConflictAt = 0;
          window.addEventListener('storage', function(e) {
            if (!e || !e.key || (e.key !== 'modelo_char_generator_agent_state' &&
                e.key !== 'modelo_char_generator_agent_state:ptr' &&
                e.key !== 'modelo_char_generator_agent_state:lite')) return;
            const now = Date.now();
            if (now - _storageConflictAt < 10000) return;
            _storageConflictAt = now;
            try {
              showToast('⚠️ 另一个标签页修改了写卡器存档。当前页面内存可能已过期，建议先导出角色卡再刷新，避免继续编辑时覆盖另一页内容。', 'warning', 12000);
            } catch (_) {}
          });
        }
      } catch (_storageConflictErr) {}
      // 全局 cardData 已上移到 IIFE 最前面（根治 TDZ：任何回调触发时必已初始化）
  try {
    await part01.run(E);
    await part02.run(E);
    await part03.run(E);
    await part04.run(E);
    await part05.run(E);
    await part06.run(E);
    await part07.run(E);
    await part08.run(E);
    await part09.run(E);
    await part10.run(E);
    await part11.run(E);
    await part12.run(E);
    await part13.run(E);
  } catch (e) {
      console.error('我的写卡器 Error:', e);
      showToast('打开失败: ' + e.message, 'error');
      // ★ 修复：初始化中途异常时关闭 iframe，避免半成品 UI 被点击后命中未初始化的变量
      try { closeModal(true); } catch (_) {}
    } finally {
        // ★ 释放重入锁
        try { if (typeof window !== 'undefined') window.__cwEditorOpening = false; } catch (_) {}
      }
}