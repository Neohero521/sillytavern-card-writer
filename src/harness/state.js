


  // ★★ v197 deepseek-harness 移植：观察策略 + 目标状态机 + 重复调用检测（基础设施）★★
  // ① 先读才能改（fs-observation-policy）：编辑 script/regex 前必须先 read 过该目标，否则拒绝
  // ② 版本 CAS（replaceIfVersion）：read 记版本戳，编辑可带 _version 校验，防陈旧覆盖
  // ③ 持久目标（goal）：active/paused/blocked/complete 四阶段 + blockedReason，跨轮次 localStorage
  // ④ 重复调用提醒（repeat-tool-reminder）：同一操作块连续 3/5/8 次完全相同 → 注入提醒换方法
  // =====================================================================================
  export const _HARNESS_STATE = {
    // 观察记录：{ [assetKey]: { kind:'present'|'absent', version:{len,hash}, at } }
    observed: {},
    // 重复调用计数：{ [id]: count }
    repeatCalls: {},
    // 操作块计时/数量上限
    opCountThisReply: 0,
    // ★v202 八件套扩展状态
    // compaction：{ thresholdChars, retainRounds, summary, compactedCount, lastCompactedAt, lastCompactedMsgCount }
    compaction: { thresholdChars: 24000, retainRounds: 6, summary: '', compactedCount: 0, lastCompactedAt: 0, lastCompactedMsgCount: 0 },
    // todo：[{ content, status:'pending'|'in_progress'|'completed' }]
    todos: [],
    // checkpoints：[{ id, at, label, snapshot }] 最近 N 个卡内容快照
    checkpoints: [],
    // feedback：{ [msgIdx]: { rating:'up'|'down', note, at } }
    feedback: {},
    // stats：本轮统计 { tokens, durationMs, opCount, turnStartAt, inputTokens, reasoningTokens }
    stats: { tokens: 0, durationMs: 0, opCount: 0, turnStartAt: 0, inputTokens: 0, reasoningTokens: 0 },
    // permission：'auto'|'ask'|'deny'（从 localStorage 读，默认 auto）
    permission: 'auto',
    // turnProcess：本轮流程步骤 [{ label, status, durationMs, at }]
    turnProcess: { steps: [] },
    // ★v203 八件套扩展状态
    // persona：当前写卡风格 'default'|'rigorous'|'creative'|'minimal'|'detailed'
    persona: 'default',
    // askUser：待回答的问题 [{ id, question, header, options:[{label,description}], multiSelect, answered, answer }]
    askUser: { pending: [], answered: {} },
    // ★v207 plan-mode：AI 计划卡（::: upsert plan:）——pending 计划、status idle/approved/injected/executed/cancelled
    plan: { pending: null, status: 'idle', approvedAt: 0 },
    // workspaceChanges：本轮变更快照 { beforeHash, afterHash, changes:[] }
    workspaceChanges: { before: null, changes: [] },
    // turnUsage：每轮用量记录 [{ turn, inputTokens, outputTokens, reasoningTokens, durationMs, opCount, at }]
    turnUsage: [],
    // sessionTitle：自动生成的会话标题
    sessionTitle: '',
    // runningStatus：当前运行状态 { text, at }
    runningStatus: { text: '', at: 0 }
  };


  // 稳定短哈希（版本戳用，碰撞概率极低且仅用于"是否变化"判断）
  export function _hHash(s) {
    let h = 5381;
    const t = String(s == null ? '' : s);
    for (let i = 0; i < t.length; i++) h = ((h << 5) + h + t.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36);
  }

