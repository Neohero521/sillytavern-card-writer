import { SCRIPT_ID } from '../core/meta.js';
import { S } from '../core/state.js';
import { logWarn } from '../core/toast.js';
import { openEditor } from './editor/index.js';
export function registerButton() {
    try {
      const evtOn = typeof eventOn === 'function' ? eventOn : (typeof window.eventOn === 'function' ? window.eventOn : null);
      const getBtnEvt = typeof getButtonEvent === 'function' ? getButtonEvent : (typeof window.getButtonEvent === 'function' ? window.getButtonEvent : null);
      if (evtOn && getBtnEvt) {
        const handler = function() {
          openEditor();
        };
        evtOn(getBtnEvt('我的写卡器'), handler);
        // 若框架提供 eventOff，保存句柄供卸载时注销
        try {
          const evtOff = typeof eventOff === 'function' ? eventOff : (typeof window.eventOff === 'function' ? window.eventOff : null);
          if (evtOff) S._btnEvtOff = function() {
            try {
              evtOff(getBtnEvt('我的写卡器'), handler);
            } catch (_e) {}
          };
        } catch (_e2) {}
        return true;
      }
    } catch (e) { logWarn("registerButton", e); }
    return false;
  }

export function addFloatingButton() {
    try {
      const pDoc = (window.parent && window.parent.document) ? window.parent.document : document;
      const old = pDoc.getElementById(SCRIPT_ID + '-btn');
      if (old) old.remove();
      const btn = pDoc.createElement('button');
      btn.id = SCRIPT_ID + '-btn';
      btn.textContent = '⚡ 我的写卡器';
      btn.style.cssText = 'position:fixed;bottom:80px;right:20px;z-index:99998;padding:10px 18px;background:linear-gradient(135deg,#4176e6,#2f4c8f);color:#fff;border:none;border-radius:25px;cursor:pointer;font-weight:600;box-shadow:0 6px 20px rgba(27,27,28,.12);transition:all .3s;font-size:14px;';
      btn.onmouseover = function() {
        btn.style.transform = 'scale(1.05)';
      };
      btn.onmouseout = function() {
        btn.style.transform = 'scale(1)';
      };
      btn.onclick = openEditor;
      pDoc.body.appendChild(btn);
      return true;
    } catch (e) {
      return false;
    }
  }

