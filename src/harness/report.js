import { _HARNESS_STATE } from './state.js';
import { UserProfile } from '../profile/user-profile.js';

  // --- checkpoint：多检查点 ---
  export const _CKPT_MAX = 20;

export function _hPushCheckpoint(snapshot, meta) {
    const cp = {
      id: 'ck-' + Date.now().toString(36),
      at: Date.now(),
      label: (meta && meta.label) ? String(meta.label) : ('快照 ' + new Date().toLocaleTimeString('zh-CN', { hour12: false })),
      snapshot: typeof snapshot === 'string' ? snapshot : JSON.stringify(snapshot || {}),
      changeLog: (meta && meta.changeLog) ? meta.changeLog : null
    };
    _HARNESS_STATE.checkpoints.unshift(cp);
    if (_HARNESS_STATE.checkpoints.length > _CKPT_MAX) _HARNESS_STATE.checkpoints.length = _CKPT_MAX;
    return { ok: true, id: cp.id, checkpoint: cp };
  }

export function _hListCheckpoints() { return _HARNESS_STATE.checkpoints.map(c => ({ id: c.id, at: c.at, label: c.label, size: c.snapshot.length })); }

export function _hGetCheckpoint(id) { return _HARNESS_STATE.checkpoints.find(c => c.id === id) || null; }


  // --- feedback：消息反馈 ---
  export function _hSetFeedback(msgIdx, rating, note) {
    // 兼容两种调用：_hSetFeedback(idx, 'up') 或 _hSetFeedback(idx, {rating:'up', note:''})
    if (rating && typeof rating === 'object') { note = rating.note; rating = rating.rating; }
    if (rating !== 'up' && rating !== 'down') return { ok: false, error: 'rating 必须是 up 或 down' };
    _HARNESS_STATE.feedback[msgIdx] = { rating, note: note ? String(note).slice(0, 500) : '', at: Date.now() };
    return { ok: true };
  }

export function _hGetFeedback(msgIdx) { return _HARNESS_STATE.feedback[msgIdx] || null; }


  // --- stats：本轮统计 ---
  export function _hStatsTurnStart() { _HARNESS_STATE.stats.turnStartAt = Date.now(); _HARNESS_STATE.stats.opCount = 0; _HARNESS_STATE.stats.tokens = 0; }

export function _hStatsAddOp() { _HARNESS_STATE.stats.opCount++; }

export function _hStatsAddTokens(n) { _HARNESS_STATE.stats.tokens += Math.max(0, +n || 0); }

export function _hStatsTurnEnd() { _HARNESS_STATE.stats.durationMs = Date.now() - (_HARNESS_STATE.stats.turnStartAt || Date.now()); return _hStatsView(); }

export function _hStatsView() {
    const s = _HARNESS_STATE.stats;
    return { tokens: s.tokens, opCount: s.opCount, durationMs: s.durationMs || (Date.now() - (s.turnStartAt || Date.now())) };
  }


  // --- permission：权限预设 ---
  export const _PERM_KEY = 'szxq_permission_v1';

export function _hLoadPermission() {
    try { const v = localStorage.getItem(_PERM_KEY); if (v === 'ask' || v === 'deny' || v === 'auto') _HARNESS_STATE.permission = v; } catch (_e) {}
    return _HARNESS_STATE.permission;
  }

export function _hSavePermission(mode) {
    if (mode !== 'auto' && mode !== 'ask' && mode !== 'deny') return false;
    _HARNESS_STATE.permission = mode;
    try { localStorage.setItem(_PERM_KEY, mode); } catch (_e) {}
    return true;
  }


  // ★v207 权限风险分级（harness permission-presets 深化）：ask 模式下按操作类型分级——
  //   高风险（删除/重命名/脚本/正则编辑/计划块）弹确认；中低风险（新增/更新条目、设置字段）
  //   自动放行。auto=全部放行、deny=全部拒绝，行为不变。
  export const _PERM_RISK_HIGH = /^(delete|rename)\b|^upsert (script|regex|plan):|^update (script|regex):/i;

export function _hPermissionCheck(opLabel, noConfirm) {
    const p = _HARNESS_STATE.permission;
    if (p === 'deny') return { allow: false, reason: '权限模式为「拒绝」——已阻止 ' + opLabel };
    if (p === 'ask') {
      // 分级：仅高风险操作需要确认；中低风险（新增/更新条目、设置字段）自动放行
      if (!_PERM_RISK_HIGH.test(String(opLabel || ''))) {
        return { allow: true, asked: false, note: '低风险操作，ask 模式自动放行' };
      }
      // ★v212 修复：noConfirm=true 时不再弹窗——applyOps 的批次级确认（_batchAskApproved）
      //   已在循环外统一弹过一次（含高风险才弹），单条再弹会造成同一批 delete 弹 N+1 次确认。
      //   其他调用方（无批次场景）不传 noConfirm，保留弹窗行为。
      if (noConfirm) return { allow: true, asked: false, note: '批次级已统一确认' };
      // 高风险操作：弹出确认对话框（对标 harness permission-presets 的交互式确认）
      try {
        const _ok = window.confirm('【权限确认·高风险操作】是否允许执行：' + opLabel + '？\n\n点击「确定」允许本次操作，「取消」拒绝。\n（可在顶栏切换为「自动」跳过确认）');
        if (_ok) return { allow: true, asked: true };
        return { allow: false, reason: '用户拒绝了：' + opLabel };
      } catch (_e) {
        // 无确认环境时必须失败关闭，不能默认放行高风险操作。
        return { allow: false, reason: '确认对话框不可用，高风险操作按安全策略拒绝', asked: true };
      }
    }
    return { allow: true };
  }


  // --- turnProcess：本轮流程步骤 ---
  export function _hTurnStart() { _HARNESS_STATE.turnProcess.steps = []; _hStatsTurnStart(); }

export function _hTurnStep(label, status) {
    const step = { label: String(label || ''), status: status || 'running', at: Date.now(), durationMs: 0 };
    _HARNESS_STATE.turnProcess.steps.push(step);
    return step;
  }

export function _hTurnStepDone(step, status) {
    if (step) { step.status = status || 'done'; step.durationMs = Date.now() - step.at; }
  }

export function _hTurnEnd() { const s = _hStatsTurnEnd(); return { steps: _HARNESS_STATE.turnProcess.steps, stats: s }; }


  // ===== ★v210 session-query 会话回溯（harness session-query-tool 移植）=====
  // 把 turnUsage（每轮用量）+ turnProcess.steps（当前轮步骤）+ UserProfile.frictions
  // （摩擦画像）聚合为可追溯的会话回溯视图；支持按摩擦类型筛选并导出复盘报告。
  // 摩擦按轮次时间窗匹配（±60s，粗粒度可追溯对齐，报告中标明口径）。
  export function _hBuildSessionTrace(filter) {
    const _f = filter || {};
    const _turns = (_HARNESS_STATE.turnUsage || []).slice();
    let _fric = [];
    try { if (typeof UserProfile !== 'undefined' && UserProfile.load) _fric = (UserProfile.load().frictions || []).slice(); } catch (_) {}
    // 摩擦筛选：kind 精确或前缀（如 'op-failed' 匹配 'op-failed:xxx'）
    if (_f.kinds) {
      const _k = Array.isArray(_f.kinds) ? _f.kinds : [_f.kinds];
      _fric = _fric.filter(function(x) { return _k.some(function(k) { return x.kind === k || x.kind.indexOf(k + ':') === 0; }); });
    }
    if (_f.since) _fric = _fric.filter(function(x) { return x.ts >= _f.since; });
    if (_f.max) _fric = _fric.slice(-_f.max);
    // 轮次视图：匹配时间窗内的摩擦
    const _turnsView = _turns.map(function(u) {
      const _a = u.at || 0;
      const _fail = _fric.filter(function(x) { return x.ts >= _a - 60000 && x.ts <= _a + 60000; });
      return {
        turn: u.turn, at: u.at, inputTokens: u.inputTokens || 0, outputTokens: u.outputTokens || 0,
        reasoningTokens: u.reasoningTokens || 0, durationMs: u.durationMs || 0, opCount: u.opCount || 0,
        fails: _fail
      };
    });
    // 摩擦按类型分组计数
    const _fricByKind = {};
    _fric.forEach(function(x) { const k = x.kind || 'unknown'; _fricByKind[k] = (_fricByKind[k] || 0) + 1; });
    const _steps = ((_HARNESS_STATE.turnProcess && _HARNESS_STATE.turnProcess.steps) || []).slice();
    return {
      generatedAt: Date.now(),
      turns: _turnsView,
      frictions: _fric,
      frictionsByKind: _fricByKind,
      currentSteps: _steps,
      summary: {
        turns: _turnsView.length,
        totalTokens: _turnsView.reduce(function(a, x) { return a + (x.inputTokens || 0) + (x.outputTokens || 0); }, 0),
        totalOps: _turnsView.reduce(function(a, x) { return a + (x.opCount || 0); }, 0),
        failCount: _fric.length,
        avgTurnMs: _turnsView.length ? Math.round(_turnsView.reduce(function(a, x) { return a + (x.durationMs || 0); }, 0) / _turnsView.length) : 0
      }
    };
  }

export function _hBuildSessionReportText(trace) {
    const _t = trace || _hBuildSessionTrace();
    const _s = _t.summary;
    const _L = [];
    _L.push('【写卡器会话回溯报告】生成于 ' + new Date(_t.generatedAt).toLocaleString('zh-CN'));
    _L.push('='.repeat(32));
    _L.push('会话概览：轮次 ' + _s.turns + '｜总 token ' + _s.totalTokens + '｜操作 ' + _s.totalOps + '｜摩擦事件 ' + _s.failCount + '｜平均轮耗 ' + _s.avgTurnMs + 'ms');
    _L.push('');
    if (_t.turns.length) {
      _L.push('## 逐轮明细（摩擦按轮次 ±60s 时间窗匹配）');
      _t.turns.forEach(function(x, i) {
        const _tm = x.at ? new Date(x.at).toLocaleTimeString('zh-CN', { hour12: false }) : '?';
        _L.push((i + 1) + '. #' + x.turn + ' ' + _tm + '  token ' + x.inputTokens + '+' + x.outputTokens + (x.reasoningTokens ? ' (思维 ' + x.reasoningTokens + ')' : '') + '  ops ' + x.opCount + '  耗时 ' + (x.durationMs / 1000).toFixed(1) + 's' + (x.fails.length ? '  ⚠失败×' + x.fails.length : ''));
      });
      _L.push('');
    }
    const _kinds = Object.keys(_t.frictionsByKind);
    if (_kinds.length) {
      _L.push('## 失败/摩擦清单（按类型分组）');
      _kinds.forEach(function(k) {
        _L.push('### ' + k + ' (' + _t.frictionsByKind[k] + ')');
        _t.frictions.filter(function(x) { return (x.kind || 'unknown') === k; }).slice(0, 10).forEach(function(x) {
          _L.push('- ' + (x.ts ? new Date(x.ts).toLocaleTimeString('zh-CN', { hour12: false }) : '?') + '  ' + (x.detail || '') + (x.weight ? ' (权重 ' + x.weight + ')' : ''));
        });
      });
      _L.push('');
    }
    if (_t.currentSteps.length) {
      _L.push('## 当前轮步骤耗时');
      _t.currentSteps.forEach(function(s) { _L.push('- ' + s.label + ': ' + (s.status || 'running') + ' ' + (s.durationMs ? (s.durationMs / 1000).toFixed(1) + 's' : '进行中')); });
    }
    return _L.join('\n');
  }


  // --- spill：大结果溢出阈值 ---
  export const _SPILL_THRESHOLD = 1500;

 // 超过此字符数自动折叠预览
  export const _SPILL_PREVIEW = 400;

    // 预览显示前 N 字符
  export function _hSpillWrap(content, label) {
    const t = String(content || '');
    if (t.length <= _SPILL_THRESHOLD) return { spilled: false, html: t };
    const preview = t.slice(0, _SPILL_PREVIEW);
    return {
      spilled: true,
      preview,
      full: t,
      label: label || ('全文 ' + t.length + ' 字符'),
      html: preview + '\n\n…（已折叠 ' + (t.length - _SPILL_PREVIEW) + ' 字符，点击展开）'
    };
  }

