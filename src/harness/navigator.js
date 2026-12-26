import { S } from '../core/state.js';
import { _HARNESS_STATE } from './state.js';


  // --- #5 轮次用量面板（TurnUsagePanel）---
  export function _hRecordTurnUsage(usage) {
    _HARNESS_STATE.turnUsage.push(usage);
    if (_HARNESS_STATE.turnUsage.length > 50) _HARNESS_STATE.turnUsage.shift();
  }

export function _renderTurnUsagePanel() {
    const usage = _HARNESS_STATE.turnUsage;
    if (!usage || !usage.length) return '';
    const latest = usage[usage.length - 1];
    let html = '<div class="turn-usage-panel">';
    html += '<div class="tup-head"><span class="tup-ic">📊</span><span class="tup-title">本轮用量</span></div>';
    html += '<div class="tup-body">';
    html += '<div class="tup-row"><span>输入 token</span><span>' + (latest.inputTokens || 0) + '</span></div>';
    html += '<div class="tup-row"><span>输出 token</span><span>' + (latest.outputTokens || 0) + '</span></div>';
    html += '<div class="tup-row"><span>思考 token</span><span>' + (latest.reasoningTokens || 0) + '</span></div>';
    html += '<div class="tup-row"><span>耗时</span><span>' + ((latest.durationMs || 0) / 1000).toFixed(1) + 's</span></div>';
    html += '<div class="tup-row"><span>操作块</span><span>' + (latest.opCount || 0) + '</span></div>';
    html += '</div></div>';
    return html;
  }



  // --- #6 自动会话标题（session-title）---
  // ★v318.9 会话标题归属校验：标题只属于「创建它的那次会话」。
  //   旧实现把 cw_session_title 当成全局值，换卡/开新卡后仍显示上一张卡的旧标题
  //   （用户实况：顶栏出现「做NSFW卡 user是公寓管理员 租客」这种早就不做的内容）。
  //   现在保存 {t:标题, fp:指纹}，指纹 = 卡片名 + 第一条用户消息；指纹不符一律丢弃。
  export function _hSessionFingerprint() {
    try {
      const msgs = (typeof window !== 'undefined' && typeof window.__getCurrentMessages === 'function')
        ? (window.__getCurrentMessages() || []) : [];
      const firstUser = msgs.filter(function(m) { return m && m.role === 'user'; })[0];
      if (!firstUser) return '';
      const cardName = (typeof S.cardData !== 'undefined' && S.cardData && S.cardData.name) ? String(S.cardData.name) : '';
      return cardName + '\u0001' + String(firstUser.content || '').replace(/\s+/g, ' ').slice(0, 80);
    } catch (_fpErr) { return ''; }
  }

export function _hShouldGenerateTitle() {
    // ★v319.0 用户要求：以后不再显示会话标题（"没什么用"）→ 自动生成彻底停用
    return false;
  }



  // --- #7 手动压缩按钮（CompactionCommandCard）---
  export function _renderCompactButton() {
    return '<button class="compact-btn" onclick="window.__cwManualCompact()" title="手动压缩对话历史">' +
      '<span>📦</span><span>压缩对话</span></button>';
  }



  // --- #8 运行状态详情（RunningStatus）---
  export function _hSetRunningStatus(text) {
    _HARNESS_STATE.runningStatus = { text: text, at: Date.now() };
    // 更新 DOM
    try {
      const el = document.getElementById('cwRunningStatus');
      if (el) el.textContent = text;
    } catch (_) {}
  }

export function _renderRunningStatus() {
    return '<div id="cwRunningStatus" class="running-status"></div>';
  }

