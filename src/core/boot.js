import { _cwGenRoute, _cwListExtensionPromptSources, _cwPluginInjections } from '../ai/bridge.js';
import { _cwGenCapDiag } from '../ai/model.js';
import { _cwCheckMvuOpeningTags, _cwCloseUnclosedAngleTags, detectTruncation } from '../ai/truncation.js';
import { _cwWireInstall } from './net.js';
import { S } from './state.js';
import { logWarn, showToast } from './toast.js';
import { _EDIT_METRICS, _editMetricsSummary } from '../edit/metrics.js';
import { _cwMountGlobal } from '../harness/render.js';
import { _hBuildSessionReportText, _hBuildSessionTrace } from '../harness/report.js';
import { _HARNESS_STATE } from '../harness/state.js';
import { _UP_FRICTION_WEIGHTS, _UP_QUESTION_PATTERNS } from '../profile/user-profile.js';
import { cleanupScriptArtifacts, scriptEntryPoint } from '../ui/entry.js';
import { _openSendPanel } from '../ui/send-bind.js';
import { _sendToggles } from '../ui/send-config.js';

  // ★v318.4 用户要求：去掉「版本自检」toast 提示（不再弹窗）——只保留控制台一行日志，
  //   方便排查时按 F12 看版本，不影响界面。
  try {
    console.log('%c[写卡器] v329.59 已加载（流式失败自动按非流式重取 + 分片/JSON 兼容 + think 内 ::: 修剪）', 'color:#2a6fd1;font-weight:bold');
  } catch (_cp) {}

try { _cwWireInstall(); } catch (_wi2Err) {}


  // 全局：用户点击选项回答
  _cwMountGlobal('__cwAnswerQuestion', function(btn) {
    try {
      const qid = btn.getAttribute('data-qid');
      const label = btn.getAttribute('data-label');
      const card = btn.closest('.ask-user-card');
      if (!card) return;
      // 标记已回答
      _HARNESS_STATE.askUser.answered[qid] = label;
      // 禁用所有按钮
      card.querySelectorAll('.ask-user-opt').forEach(function(b) { b.disabled = true; b.classList.add('answered'); });
      btn.classList.add('selected');
      // 检查是否所有问题都回答了
      const allAnswered = Array.from(card.querySelectorAll('.ask-user-q')).every(function(q) {
        const id = q.getAttribute('data-qid');
        return _HARNESS_STATE.askUser.answered[id];
      });
      if (allAnswered) {
        // 收集答案，作为用户消息注入
        const answers = [];
        card.querySelectorAll('.ask-user-q').forEach(function(q) {
          const id = q.getAttribute('data-qid');
          const ans = _HARNESS_STATE.askUser.answered[id];
          if (ans) answers.push('Q: ' + q.querySelector('.ask-user-qtext').textContent + '\nA: ' + ans);
        });
        const answerText = answers.join('\n\n');
        // 显示已回答状态
        card.classList.add('answered-all');
        card.querySelector('.ask-user-title').textContent = '已确认，继续中…';
        // ★v203 修复：回答完成后清空 pending，防止下一轮重复注入卡片
        _HARNESS_STATE.askUser.pending = [];
        // 延迟注入用户消息
        setTimeout(function() {
          if (typeof window.__cwInjectUserMessage === 'function') {
            window.__cwInjectUserMessage(answerText);
          }
        }, 500);
      }
    } catch (_) {}
  });

_cwMountGlobal('__cwAnswerInput', function(input) {
    try {
      const qid = input.getAttribute('data-qid');
      const val = input.value.trim();
      if (!val) return;
      _HARNESS_STATE.askUser.answered[qid] = val;
      input.disabled = true;
      // 触发同卡片的检查
      const card = input.closest('.ask-user-card');
      if (card) {
        const allAnswered = Array.from(card.querySelectorAll('.ask-user-q')).every(function(q) {
          const id = q.getAttribute('data-qid');
          return _HARNESS_STATE.askUser.answered[id];
        });
        if (allAnswered) {
          const answers = [];
          card.querySelectorAll('.ask-user-q').forEach(function(q) {
            const id = q.getAttribute('data-qid');
            const ans = _HARNESS_STATE.askUser.answered[id];
            if (ans) answers.push('Q: ' + q.querySelector('.ask-user-qtext').textContent + '\nA: ' + ans);
          });
          card.classList.add('answered-all');
          card.querySelector('.ask-user-title').textContent = '已确认，继续中…';
          // ★v203 修复：回答完成后清空 pending
          _HARNESS_STATE.askUser.pending = [];
          setTimeout(function() {
            if (typeof window.__cwInjectUserMessage === 'function') {
              window.__cwInjectUserMessage(answers.join('\n\n'));
            }
          }, 500);
        }
      }
    } catch (_) {}
  });


  // 全局：批准计划 → 状态 approved，下一轮 prompt 注入执行指令（_buildPlanExecutionBlock）
  _cwMountGlobal('__cwApprovePlan', function(btn) {
    try {
      const plan = _HARNESS_STATE.plan.pending;
      if (!plan) return;
      _HARNESS_STATE.plan.status = 'approved';
      _HARNESS_STATE.plan.approvedAt = Date.now();
      const card = btn.closest('.ask-user-card');
      if (card) {
        card.classList.add('answered-all');
        const t = card.querySelector('.ask-user-title');
        if (t) t.textContent = '已批准——发送任意内容后开始执行';
        card.querySelectorAll('.plan-btn').forEach(function(b) { b.disabled = true; });
      }
      try { showToast('📋 计划已批准：发送下一条消息后开始执行', 'info', 3000); } catch (_) {}
    } catch (_) {}
  });


  // 全局：取消计划 → 状态 cancelled，清 pending，反馈 AI 重新规划
  _cwMountGlobal('__cwCancelPlan', function(btn) {
    try {
      _HARNESS_STATE.plan.status = 'cancelled';
      const plan = _HARNESS_STATE.plan.pending;
      _HARNESS_STATE.plan.pending = null;
      const card = btn.closest('.ask-user-card');
      if (card) {
        card.classList.add('answered-all');
        const t = card.querySelector('.ask-user-title');
        if (t) t.textContent = '计划已取消';
        card.querySelectorAll('.plan-btn').forEach(function(b) { b.disabled = true; });
      }
      // 反馈给 AI（延迟注入系统风格用户消息）
      setTimeout(function() {
        if (typeof window.__cwInjectUserMessage === 'function' && plan && plan.overview) {
          window.__cwInjectUserMessage('（计划已取消：' + String(plan.overview).slice(0, 100) + '——请重新给出更合适的方案，或按我的新指令调整）');
        }
      }, 500);
    } catch (_) {}
  });

_cwMountGlobal('__cwJumpToTurn', function(turnIdx) {
    try {
      const chatMsgs = document.getElementById('chatMessages');
      if (!chatMsgs) return;
      const userMsgs = chatMsgs.querySelectorAll('.chat-msg.user');
      if (userMsgs[turnIdx]) {
        let _tnReduced = false;
        try { _tnReduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (_) {}
        userMsgs[turnIdx].scrollIntoView({ behavior: _tnReduced ? 'auto' : 'smooth', block: 'start' });
      }
    } catch (_) {}
  });

_cwMountGlobal('__cwManualCompact', async function() {
    if (S._cwManualCompactBusy) {
      if (typeof showToast === 'function') showToast('正在生成压缩摘要，请稍候…', 'info', 2500);
      return false;
    }
    S._cwManualCompactBusy = true;
    try {
      return (typeof window.__cwRequestCompaction === 'function')
        ? await window.__cwRequestCompaction('manual')
        : false;
    } catch (_manualCompactErr) {
      if (typeof showToast === 'function') {
        showToast('压缩失败：' + (_manualCompactErr && _manualCompactErr.message || String(_manualCompactErr || '未知错误')), 'error', 5000);
      }
    } finally {
      S._cwManualCompactBusy = false;
    }
  });



  // ★v317.3 撤回/重试一键恢复：恢复"撤回前"的完整 cardData（回滚误删此前内容时的救命按钮）
  _cwMountGlobal('__cwRestorePreRevokeBackup', function() {
    try {
      if (!_cwPreRevokeBackup || !_cwPreRevokeBackup.cardData) {
        if (typeof showToast === 'function') showToast('没有可恢复的撤回前备份', 'info', 3000);
        return;
      }
      const _bk = JSON.parse(JSON.stringify(_cwPreRevokeBackup.cardData));
      for (const _kk in S.cardData) { if (S.cardData.hasOwnProperty(_kk)) delete S.cardData[_kk]; }
      for (const _k2 in _bk) { if (_bk.hasOwnProperty(_k2)) S.cardData[_k2] = _bk[_k2]; }
      _cwPreRevokeBackup = null;
      if (typeof saveToStorage === 'function') saveToStorage();
      if (typeof progress !== 'undefined') progress = calcProgress();
      if (typeof rerenderChatMessages === 'function') rerenderChatMessages();
      if (typeof showToast === 'function') showToast('✅ 已恢复撤回前的角色卡内容', 'success', 4000);
    } catch (_eBk) {
      if (typeof showToast === 'function') showToast('恢复失败：' + (_eBk && _eBk.message ? _eBk.message : String(_eBk)), 'error', 4000);
    }
  });



  // ★v210 session-query：会话回溯导出（生成复盘报告并下载 .md；可选 kind 前缀筛选，
  //   如 window.__cwSessionReport('op-failed') 只导失败操作类）
  _cwMountGlobal('__cwSessionReport', function(kindFilter) {
    try {
      const _f = kindFilter ? { kinds: [String(kindFilter)] } : {};
      const _trace = _hBuildSessionTrace(_f);
      const _text = _hBuildSessionReportText(_trace);
      if (typeof document !== 'undefined' && typeof Blob !== 'undefined') {
        const _blob = new Blob(['\ufeff' + _text], { type: 'text/markdown;charset=utf-8' });
        const _a = document.createElement('a');
        _a.href = URL.createObjectURL(_blob);
        _a.download = '写卡器会话回溯_' + new Date().toISOString().slice(0, 10) + '.md';
        document.body.appendChild(_a); _a.click(); document.body.removeChild(_a);
        setTimeout(function() { try { URL.revokeObjectURL(_a.href); } catch (_) {} }, 3000);
      }
      if (typeof showToast === 'function') showToast('会话回溯报告已生成' + (kindFilter ? '（筛选: ' + kindFilter + '）' : '') + '：' + _trace.summary.failCount + ' 条摩擦、' + _trace.summary.turns + ' 轮', 'success', 3500);
      return _trace;
    } catch (_e) { if (typeof showToast === 'function') showToast('回溯导出失败：' + (_e && _e.message), 'error', 3000); return null; }
  });



  // ★v203 #1 ask-user：用户回答后注入消息并触发 AI 回复
  _cwMountGlobal('__cwInjectUserMessage', function(text) {
    try {
      const input = document.getElementById('chatInput');
      if (input) {
        input.value = text;
        // 触发 handleSend
        const sendBtn = document.getElementById('sendBtn');
        if (sendBtn) sendBtn.click();
      }
    } catch (_) { logWarn('injectUserMessage', _); }
  });

       // 是否显示思考内容行（默认开：有思考就展示）
  try {
    S._cwDefaultExpandBody = localStorage.getItem('szxq_default_expand_body') === '1';
    const _cwSrPref = localStorage.getItem('szxq_show_reasoning');
    S._cwShowReasoning = _cwSrPref === null ? true : _cwSrPref === '1';
  } catch (_cwPrefErr) {}

try {
    S._cwImportOpenChar = localStorage.getItem('szxq_import_open_char') === '1';
  } catch (_cwIocPrefErr) {}

try {
    S._cwDeleteSameNameBeforeSave = localStorage.getItem('szxq_delete_same_name_before_save') === '1';
  } catch (_cwDsnPrefErr) {}

try {
    S._cwFloatBadgeWhenOpen = localStorage.getItem('szxq_float_badge_when_open') === '1';
  } catch (_cwFbwoPrefErr) {}


  // 诊断入口（控制台可用）：__cwGenDiag.cap() / .plugins() / .injects() / .route()
  try {
    if (typeof window !== 'undefined') {
      window.__cwGenDiag = {
        cap: function() { return _cwGenCapDiag(); },
        plugins: function() { return _cwListExtensionPromptSources(); },
        injects: function() { return _cwPluginInjections(); },
        route: function() { return _cwGenRoute(); }
      };
    }
  } catch (_gdErr) {}


  // ★3.1.27 调试钩子：真机控制台可直接 window.__cwDetectTruncation(文本) 验证误报修复
  try { window.__cwDetectTruncation = detectTruncation; } catch (_dtHookErr) {}

try { window.__cwCloseAngleTags = _cwCloseUnclosedAngleTags; } catch (_caHookErr) {}

try { window.__cwCheckMvuOpeningTags = _cwCheckMvuOpeningTags; } catch (_mvuOpenHookErr) {}

try { window.__cwEditMetrics = _EDIT_METRICS; } catch (_mW) {}

try { window.__cwEditMetricsSummary = _editMetricsSummary; } catch (_mW2) {}

try { if (typeof window !== 'undefined') window.__cwSendToggles = _sendToggles; } catch (_e0) {}

try { if (typeof window !== 'undefined') { window.__cwOpenSendPanel = _openSendPanel; } } catch (_e) {}


  // ★P1-5：question:* 权重由 _UP_QUESTION_PATTERNS 自动派生，避免两份表 key 漏改
  _UP_QUESTION_PATTERNS.forEach(function(q) {
    _UP_FRICTION_WEIGHTS['question:' + q.key] = q.weight;
  });

if (typeof $ !== 'undefined') {
    $(scriptEntryPoint);
  } else if (typeof window !== 'undefined' && window.parent && typeof window.parent.$ !== 'undefined') {
    window.parent.$(scriptEntryPoint);
  } else {
    scriptEntryPoint();
  }

try {
    window.__cwV329 = { version: '329.59', entry: scriptEntryPoint, cleanup: cleanupScriptArtifacts };
  } catch (_cwExport) {}

