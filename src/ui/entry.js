import { _cwEvents } from '../core/events.js';
import { SCRIPT_ID } from '../core/meta.js';
import { S } from '../core/state.js';
import { _upOpFailedUnsub } from '../profile/user-profile.js';
import { _floatIconCleanups, addDynamicFloatIcon, tryInit } from './float-icon.js';
import { _releaseEditorGlobals, closeModal } from './modal.js';

  // ============================================================================
  // ===== 脚本入口 / 卸载清理：遵循 tavern-helper-template 脚本模板规范 =====
  //   · 初始化放入 $() 中（等价于 jQuery ready，防止 DOM 未就绪时注册按钮失败）
  //   · 卸载时(pagehide)不仅关闭写卡器弹窗，还清理浮动按钮，避免残留DOM
  // ============================================================================
  // 清理函数：写卡器专用浮动按钮 + 弹层 iframe 统一卸载
  export function cleanupScriptArtifacts() {
    try {
      closeModal(true);
    } catch (_) {}
    try {
      // 取消进行中的初始化重试，防止清理后 addFloatingButton 把浮动按钮重新加回父页面
      if (S._initRetryTimer) {
        clearTimeout(S._initRetryTimer);
        S._initRetryTimer = null;
      }
      // 注销框架事件总线上的按钮监听（若可用）
      if (S._btnEvtOff) {
        S._btnEvtOff();
        S._btnEvtOff = null;
      }
      // ⚠️修复（卸载清理不完整）：释放 window.__* 编辑器访问器（持有整份 cardData + 双Tab聊天历史）
      _releaseEditorGlobals();
      const pDoc = (window.parent && window.parent.document) ? window.parent.document : document;
      const btn = pDoc.getElementById(SCRIPT_ID + '-btn');
      if (btn) btn.remove();
      const md = pDoc.getElementById(SCRIPT_ID + '-modal');
      if (md) md.remove();
      // 悬浮图标（SECTION 11.5）：移除DOM + 注销父页面监听器
      while (_floatIconCleanups.length) {
        try {
          _floatIconCleanups.pop()();
        } catch (_) {}
      }
      S._floatIconActive = false;
      // ★v206 事件总线：先注销已登记的订阅句柄（_upOpFailedUnsub），再清空全部监听
      //   （防御规则 Dispose must reach quiescence——防止脚本重载后旧监听器复活）
      try { if (typeof _upOpFailedUnsub === 'function') _upOpFailedUnsub(); } catch (_) {}
      try { _cwEvents.clear(); } catch (_) {}
    } catch (_) {}
  }



  // ===== 初始化入口：优先 jQuery ready（酒馆环境必定注入 jQuery），否则直接执行 =====
  // skill 规范：脚本代码的副作用（DOM注册、按钮、监听器）必须在 jQuery ready 回调中，
  // 禁止使用 DOMContentLoaded（远程加载场景不会触发），禁止直接在顶层作用域执行 DOM 写入。
  export function scriptEntryPoint() {
    // iframe 内 pagehide 兼容性不足，补 beforeunload 双保险（cleanupScriptArtifacts 内部幂等）
    window.addEventListener('pagehide', cleanupScriptArtifacts);
    window.addEventListener('beforeunload', cleanupScriptArtifacts);
    // 父窗口卸载时也尝试清理（子 iframe 的监听不总会触发）
    try {
      if (window.parent && window.parent !== window) {
        window.parent.addEventListener('pagehide', cleanupScriptArtifacts);
      }
    } catch (_) {}
    addDynamicFloatIcon(); // 动态悬浮图标（常驻入口：单击打开/拖拽/缩放/右键菜单）
    tryInit();
  }

