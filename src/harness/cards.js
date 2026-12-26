import { _cwMountGlobal } from './render.js';

  // ★v307：DOM/UI 渲染完成后重挂所有已登记 __cwXxx——覆盖动态创建的 iframe（about:blank）
  //   与任何后期加入的 window，解决"按钮 onclick 报 not a function"（用户实况：会话复盘）。
  export function _cwRemountAll() {
    try {
      if (typeof window === 'undefined') return;
      const _reg = window.__cwGlobalRegistry || {};
      for (const _n in _reg) {
        if (_reg.hasOwnProperty(_n) && typeof _reg[_n] === 'function') {
          try { _cwMountGlobal(_n, _reg[_n]); } catch (_) {}
        }
      }
    } catch (_) {}
  }

