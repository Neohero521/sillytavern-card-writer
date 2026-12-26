import { _escapeHtml } from './parse.js';
import { _HARNESS_STATE } from './state.js';


  // ============ ★v207 plan-mode：执行计划（deepseek-harness plan-mode 移植）============
  // AI 输出 ::: upsert plan: 操作块（块体 JSON：{overview, steps:[{action,target,summary,risk}]}）→
  // 写卡器渲染计划卡、**不落盘**；用户批准后，下轮 prompt 注入执行指令，AI 输出实际操作块执行。
  // 与 ask_user（问问题）的区别：plan 是"批量改动方案"，批准=授权执行，驳回=让 AI 重新规划。
  export const _PLAN_RISK_LABEL = { low: '低', medium: '中', high: '高' };

export const _PLAN_ACT_LABEL = { upsert: '新增/覆盖', update: '修改', delete: '删除', set: '设置字段', rename: '重命名', script: '脚本', regex: '正则' };

export function _hParsePlan(content) {
    try {
      const data = JSON.parse(content);
      if (data && Array.isArray(data.steps)) return data;
    } catch (_) {}
    // 容错：非 JSON 时当成单步计划
    return { overview: '用户要求的改动', steps: [{ action: 'upsert', target: String(content || '').slice(0, 40), summary: String(content || '').slice(0, 200), risk: 'medium' }] };
  }

export function _renderPlanCard(plan) {
    if (!plan || !Array.isArray(plan.steps) || !plan.steps.length) return '';
    let html = '<div class="ask-user-card plan-card">';
    html += '<div class="ask-user-head"><span class="ask-user-ic">📋</span><span class="ask-user-title">执行计划（待批准）</span></div>';
    html += '<div class="ask-user-body">';
    if (plan.overview) html += '<div class="plan-overview">🎯 ' + _escapeHtml(String(plan.overview).slice(0, 200)) + '</div>';
    html += '<div class="plan-steps">';
    plan.steps.forEach(function(s, si) {
      const act = String(s.action || '').toLowerCase();
      const target = String(s.target || s.key || '').slice(0, 40);
      const rl = _PLAN_RISK_LABEL[String(s.risk || 'medium')] || '中';
      html += '<div class="plan-step">' +
        '<span class="plan-step-idx">' + (si + 1) + '.</span>' +
        '<span class="plan-step-act">' + (_PLAN_ACT_LABEL[act] || act) + '</span>' +
        '<span class="plan-step-target">' + _escapeHtml(target) + '</span>' +
        '<span class="plan-step-risk risk-' + rl + '">' + rl + '风险</span>' +
        (s.summary ? '<span class="plan-step-summary">' + _escapeHtml(String(s.summary).slice(0, 160)) + '</span>' : '') +
        '</div>';
    });
    html += '</div>';
    html += '<div class="plan-actions">' +
      '<button class="plan-btn plan-approve" onclick="window.__cwApprovePlan(this)">✅ 批准执行</button>' +
      '<button class="plan-btn plan-cancel" onclick="window.__cwCancelPlan(this)">✖ 取消计划</button>' +
      '</div>';
    html += '</div></div>';
    return html;
  }


  // ★v207 plan-mode：批准后构造执行指令（注入下一轮 prompt；只注入一次 approved→injected）
  export function _buildPlanExecutionBlock() {
    const pl = _HARNESS_STATE.plan;
    if (!pl || pl.status !== 'approved' || !pl.pending) return '';
    const steps = pl.pending.steps || [];
    if (!steps.length) return '';
    const lines = steps.map(function(s, i) {
      const act = String(s.action || 'upsert').toLowerCase();
      const t = String(s.target || s.key || '');
      const r = s.risk || 'medium';
      return (i + 1) + '. [' + act + '] ' + t + '（' + r + '风险）' + (s.summary ? '：' + String(s.summary).slice(0, 120) : '');
    });
    pl.status = 'injected';
    return '\n\n═══════════════════════════════════════════════════════════════════\n' +
      '✅【已批准执行计划 · 严格按此执行】\n' +
      '═══════════════════════════════════════════════════════════════════\n' +
      '用户已批准以下执行计划。**本轮输出实际操作块（::: 操作块 / ```html 代码块）实现这些改动，不得越界**。\n\n' +
      '【已批准步骤】\n' + lines.join('\n') + '\n\n' +
      '【执行铁律】\n' +
      '  1. 只实现清单列出的步骤，严禁"顺手多做"清单外内容\n' +
      '  2. 每个步骤用对应操作块（upsert/update/delete/set/rename）落地，脚本/正则用 script:/regex: 键\n' +
      '  3. 若某步无法执行（目标不存在/信息不足），明确说明原因并跳过，不要伪造内容\n' +
      '  4. 高风险步骤（delete/rename/脚本）执行前自检目标名精确性\n' +
      '═══════════════════════════════════════════════════════════════════\n';
  }

