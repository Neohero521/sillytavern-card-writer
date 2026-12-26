


// ★v324.0 聊天记录关闭时的上下文窗口：Agent/行级修改期间从触发用户消息开始发送历史
export function _ctxWindowStartIndex(msgs) {
  try {
    const arr = Array.isArray(msgs) ? msgs : [];
    let start = -1;
    for (let i = arr.length - 1; i >= 0; i--) {
      const m = arr[i] || {};
      if (m._ctxEnd) return -1;
      if (m._ctxStart) { start = i; break; }
    }
    if (start < 0) return -1;
    for (let j = start - 1; j >= 0; j--) {
      if (arr[j] && arr[j].role === 'user') return j;
    }
    return start;
  } catch (_e) { return -1; }
}

export function _ctxMarkStart(kind) {
  try {
    if (_ctxWindowStartIndex(getCurrentMessages()) >= 0) return;
    window.__cwCtxPending = kind || 'task';
  } catch (_e) {}
}

export function _ctxMarkEndPending() { try { window.__cwCtxEndPending = true; } catch (_e) {} }

export function _ctxMarkEndNow() {
  try {
    const msgs = getCurrentMessages();
    for (let i = msgs.length - 1; i >= 0; i--) {
      if (msgs[i] && msgs[i].role === 'assistant') { msgs[i]._ctxEnd = true; return; }
    }
  } catch (_e) {}
}

