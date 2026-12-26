

  // ===== ★v209 持久化 schema 版本迁移（harness session-format-status 移植）=====
  // 目标：带结构的持久化对象带 formatVersion；加载时旧版本走迁移表逐级升级，
  // 未来版本（用户回退旧脚本读到新数据）拒绝加载并告警——防止两类格式事故：
  //  ①旧数据静默失效（新代码读旧字段 undefined）②旧代码覆盖新数据（回退场景）。
  export const _STORE_FORMAT_VERSION = 1;

   // 当前持久化 schema 版本（升级结构时 +1 并在下表追加迁移）
  export const _STORE_MIGRATIONS = [
    // v0 → v1：为无 formatVersion 的旧存档补齐当前结构默认值
    //  - goal 结构：补齐流程字段（id/revision/phase/rounds 等）
    //  - compaction 结构：补齐 v208 引入的 lastCompactedMsgCount（冷却增量判定）等
    function v0toV1(obj) {
      if (!obj || typeof obj !== 'object') return obj;
      if (obj.objective != null) {            // goal 结构
        obj.id = obj.id || ('g_' + Date.now().toString(36));
        obj.revision = obj.revision || 1;
        obj.phase = obj.phase || 'active';
        obj.roundsStarted = obj.roundsStarted || 0;
        obj.maxGoalRounds = obj.maxGoalRounds || 3;
        obj.priority = obj.priority || 'medium';
      }
      if (obj.thresholdChars != null || obj.retainRounds != null || obj.summary != null) {  // compaction 结构
        obj.thresholdChars = obj.thresholdChars || 24000;
        obj.retainRounds = obj.retainRounds || 6;
        obj.summary = obj.summary || '';
        obj.compactedCount = obj.compactedCount || 0;
        obj.lastCompactedAt = obj.lastCompactedAt || 0;
        obj.lastCompactedMsgCount = obj.lastCompactedMsgCount || 0;   // ★v208 新增字段
      }
      return obj;
    }
  ];

export function _hMigrateStore(raw, current) {
    if (!raw || typeof raw !== 'object') return raw;
    let v = Number.isFinite(raw.formatVersion) ? raw.formatVersion : 0;   // 旧数据无 formatVersion 视为 v0
    if (v === current) return raw;
    // ★v212 修复：未来版本返回「原始字段 + 标记」（不再包一层 __data——调用方 delete
    //   __futureVersion 后必须保留原数据，否则守卫路径把数据清空成 {} 造成丢失）
    if (v > current) { const _f = Object.assign({}, raw); _f.__futureVersion = v; return _f; }
    let obj = raw;
    for (let i = v; i < current; i++) {
      const fn = _STORE_MIGRATIONS[i];
      if (typeof fn === 'function') obj = fn(obj) || obj;
    }
    obj.formatVersion = current;
    return obj;
  }


  // ========== 持久目标状态机（harness goal：active/paused/blocked/complete + blockedReason）==========
  export const _GOAL_KEY = 'szxq_goal_v1';

