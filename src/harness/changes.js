import { _escapeHtml } from './parse.js';
import { _HARNESS_STATE } from './state.js';
export function _hComputeChanges(cd) {
    const changes = [];
    try {
      const before = _HARNESS_STATE.workspaceChanges.before;
      if (!before) return changes;
      const beforeCd = JSON.parse(before);
      // 对比条目数量
      const beforeEntries = (beforeCd.character_book && beforeCd.character_book.entries) || [];
      const afterEntries = (cd.character_book && cd.character_book.entries) || [];
      if (beforeEntries.length !== afterEntries.length) {
        changes.push({ type: 'entries', label: '世界书条目', before: beforeEntries.length, after: afterEntries.length });
      }
      // 对比正则数量
      const beforeRegex = (beforeCd.extensions && beforeCd.extensions.regex_scripts) || [];
      const afterRegex = (cd.extensions && cd.extensions.regex_scripts) || [];
      if (beforeRegex.length !== afterRegex.length) {
        changes.push({ type: 'regex', label: '正则脚本', before: beforeRegex.length, after: afterRegex.length });
      }
      // 对比核心字段
      ['name', 'description', 'personality', 'scenario', 'first_mes', 'mes_example'].forEach(function(field) {
        const b = String(beforeCd[field] || '');
        const a = String(cd[field] || '');
        if (b !== a) {
          changes.push({ type: 'field', label: field, before: b.length, after: a.length });
        }
      });
      _HARNESS_STATE.workspaceChanges.changes = changes;
    } catch (_) {}
    return changes;
  }

export function _renderChanges(changes) {
    if (!changes || !changes.length) return '';
    let html = '<div class="workspace-changes">';
    html += '<div class="wc-head"><span class="wc-ic">📝</span><span class="wc-title">本轮变更</span></div>';
    html += '<div class="wc-body">';
    changes.forEach(function(c) {
      const diff = c.after - c.before;
      const sign = diff > 0 ? '+' : '';
      const cls = diff > 0 ? 'wc-add' : (diff < 0 ? 'wc-del' : 'wc-same');
      html += '<div class="wc-item"><span class="wc-label">' + _escapeHtml(c.label) + '</span>' +
        '<span class="wc-count">' + c.before + ' → ' + c.after + '</span>' +
        '<span class="wc-diff ' + cls + '">' + sign + diff + '</span></div>';
    });
    html += '</div></div>';
    return html;
  }



  // --- #4 轮次导航（TurnNavigator）---
  export function _renderTurnNavigator() {
    try {
      // ★v203 修复：getCurrentMessages 是 initApp 内部函数，全局访问不到，用 window 暴露的版本
      const msgs = (typeof window !== 'undefined' && typeof window.__getCurrentMessages === 'function') ? window.__getCurrentMessages() : null;
      if (!msgs || !msgs.length) return '';
      // 按用户消息分组轮次
      const turns = [];
      let currentTurn = null;
      msgs.forEach(function(m) {
        if (m.role === 'user') {
          currentTurn = { user: String(m.content || '').slice(0, 40), assistant: '', idx: turns.length };
          turns.push(currentTurn);
        } else if (m.role === 'assistant' && currentTurn) {
          currentTurn.assistant = String(m.content || '').slice(0, 40);
        }
      });
      if (!turns.length) return '';
      let html = '<div class="turn-navigator">';
      html += '<div class="tn-head"><span class="tn-ic">🧭</span><span class="tn-title">轮次导航</span><span class="tn-count">' + turns.length + ' 轮</span></div>';
      html += '<div class="tn-body">';
      turns.forEach(function(t, i) {
        html += '<div class="tn-item" data-turn="' + i + '" role="button" tabindex="0" onclick="window.__cwJumpToTurn(' + i + ')" onkeydown="if(event.key===\'Enter\'||event.key===\' \'){event.preventDefault();this.click();}">' +
          '<span class="tn-num">#' + (i + 1) + '</span>' +
          '<span class="tn-text">' + _escapeHtml(t.user || '(空)') + '</span>' +
          '</div>';
      });
      html += '</div></div>';
      return html;
    } catch (_) { return ''; }
  }

