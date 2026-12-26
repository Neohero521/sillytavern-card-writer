import { logWarn } from '../core/toast.js';
import { _GOAL_KEY, _STORE_FORMAT_VERSION, _hMigrateStore } from './store.js';
export function _hLoadGoal() {
    try {
      const raw = localStorage.getItem(_GOAL_KEY);
      if (raw) {
        const g0 = JSON.parse(raw);
        if (g0 && g0.objective) {
          // ★v209：旧存档逐级迁移 / 未来版本只读守卫
          const g = _hMigrateStore(g0, _STORE_FORMAT_VERSION);
          if (g.__futureVersion) {
            logWarn('goal', '存档为未来格式 v' + g.__futureVersion + '（当前 v' + _STORE_FORMAT_VERSION + '），仅只读不覆盖');
            delete g.__futureVersion; delete g.__data;
          }
          return g;
        }
      }
    } catch (_gErr) {}
    return null;
  }

export function _hSaveGoal(g) {
    try { localStorage.setItem(_GOAL_KEY, JSON.stringify(g)); } catch (_gErr) {}
  }

export function _hGoalView() {
    const g = _hLoadGoal();
    if (!g) return { goal: null, activation: 'disarmed' };
    return { goal: {
      id: g.id, revision: g.revision, objective: g.objective, phase: g.phase,
      roundsStarted: g.roundsStarted || 0, maxGoalRounds: g.maxGoalRounds || 0,
      blockedReason: g.blockedReason || undefined
    }, activation: g.phase === 'active' ? 'armed' : 'disarmed' };
  }

export function _hCreateGoal(objective, maxRounds) {
    const now = Date.now();
    const g = {
      id: 'goal-' + now.toString(36), revision: 1, objective: String(objective || '').trim(),
      phase: 'active', roundsStarted: 0,
      maxGoalRounds: (maxRounds && maxRounds > 0) ? +maxRounds : 0,
      createdAt: now, updatedAt: now
    };
    _hSaveGoal(g);
    return g;
  }

export function _hUpdateGoal(action, objective, maxRounds, blockedCode, blockedMsg) {
    const g = _hLoadGoal();
    if (!g) return { ok: false, error: '没有当前目标——先用 create_goal 创建' };
    g.revision++;
    g.updatedAt = Date.now();
    if (action === 'edit') {
      if (objective != null) g.objective = String(objective).trim();
      if (maxRounds != null && maxRounds > 0) g.maxGoalRounds = +maxRounds;
      if (g.phase === 'complete' || g.phase === 'blocked') g.phase = 'active'; // 编辑会复活目标
    } else if (action === 'pause') {
      g.phase = 'paused';
    } else if (action === 'resume') {
      g.phase = 'active';
    } else if (action === 'complete') {
      g.phase = 'complete';
    } else if (action === 'block') {
      g.phase = 'blocked';
      g.blockedReason = { code: String(blockedCode || 'blocked').toLowerCase(), message: String(blockedMsg || '持续受阻') };
    } else if (action === 'clear') {
      try { localStorage.removeItem(_GOAL_KEY); } catch (_gErr) {}
      return { ok: true, cleared: true };
    }
    _hSaveGoal(g);
    return { ok: true, goal: g };
  }

export function _hGoalRoundTicked() {
    // v198 修复：仅 active 目标计轮——paused/blocked/complete 目标不应随执行轮次推进（阻塞期不耗轮数上限）
    const g = _hLoadGoal();
    if (g && g.phase === 'active') { g.roundsStarted = (g.roundsStarted || 0) + 1; g.updatedAt = Date.now(); _hSaveGoal(g); }
  }

