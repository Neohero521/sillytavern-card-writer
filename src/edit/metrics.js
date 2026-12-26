


  // ====================================================================
  // ★v184 IDE式段级编辑核心：对 target 全文执行 replace/delete/insert/insert_before/append
  // 统一供 脚本行级编辑（applyOps/mergePartial）与 正则内容行级编辑（findRegex/replaceString）调用
  // body 格式：
  //   replace        → '旧代码段\n---\n新代码段'（替换命中的段，空新段=删除式替换）
  //   delete         → '旧代码段'（要删除的原文段）
  //   insert         → '锚点段\n---\n新代码'（新代码插到锚点段之后）
  //   insert_before  → '锚点段\n---\n新代码'（新代码插到锚点段之前）
  //   append         → '新代码'（追加到全文末尾）
  // ★v187.4 行号定位：body 第一行 `_lines: 起始行-结束行`（replace/delete 直接按行号替换删除；
  //   ★v188 新增 insert/insert_before + _lines: N = 插到第N行之后/之前；支持 `_lines: 120` 单行简写）
  // ★v188 editOpts: { lineShift } ——行号漂移自动补偿：同一回复内先前编辑造成的行数偏移，
  //   由 _execCodeSegmentEdit 按账本算好后传入，AI 的 _lines 一律按"原始行号"理解。
  // 返回 { ok:true, content:编辑后的全文, range:{...回显与漂移信息} } 或 { ok:false, error:失败原因（拼给AI的反馈） }
  // ====================================================================
  // ====================================================================
  // ★v320.0 行级编辑协议 v2：find / replace / before / after / occurrence
  //   设计依据：Aider 搜索替换（26%→59%）、Diff-XYZ、SWE-agent 的"防错优于纠错"。
  //   原则：只按内容定位，匹配不唯一就拒绝，绝不静默猜位置。
  // ====================================================================
  // ★v320.1 编辑指标（首次命中率/歧义/模糊/回滚）——诊断面板与控制台可查
  export const _EDIT_METRICS = { attempts: 0, ok: 0, fail: 0, ambiguous: 0, missing: 0, fuzzy: 0, rollbacks: 0, linesRejected: 0 };

export function _editMetricsSummary() {
    try {
      const m = _EDIT_METRICS;
      const _rate = m.attempts ? Math.round((m.ok / m.attempts) * 1000) / 10 : 0;
      return '编辑 ' + m.attempts + ' 次：成功 ' + m.ok + '（' + _rate + '%）/ 失败 ' + m.fail + '；歧义拒绝 ' + m.ambiguous + '；未命中 ' + m.missing + '；模糊命中 ' + m.fuzzy + '；回滚 ' + m.rollbacks + '；行号替换拒绝 ' + m.linesRejected;
    } catch (_e) { return ''; }
  }


  // ★v320.2 编辑 journal：每次编辑记录 before/after 哈希与命中方式（审计/排查用）
  export const _EDIT_JOURNAL = [];

