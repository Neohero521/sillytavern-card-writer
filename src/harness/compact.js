import { logWarn } from '../core/toast.js';
import { _hLoadGoal } from './goal.js';
import { _hListCheckpoints } from './report.js';
import { _HARNESS_STATE } from './state.js';
import { _STORE_FORMAT_VERSION, _hMigrateStore } from './store.js';

  // ========== ★v202 八件套：compaction / todo / checkpoint / feedback / stats / permission / turnProcess / spill ==========
  // --- compaction：长对话压缩 ---
  export const _COMPACT_KEY = 'szxq_compact_v1';

export function _hLoadCompaction() {
    try {
      const raw = localStorage.getItem(_COMPACT_KEY);
      if (raw) {
        const c0 = JSON.parse(raw);
        if (c0) {
          // ★v209：旧存档逐级迁移 / 未来版本只读守卫
          const c = _hMigrateStore(c0, _STORE_FORMAT_VERSION);
          if (c.__futureVersion) {
            logWarn('compaction', '存档为未来格式 v' + c.__futureVersion + '（当前 v' + _STORE_FORMAT_VERSION + '），仅只读不覆盖');
            delete c.__futureVersion; delete c.__data;
          }
          Object.assign(_HARNESS_STATE.compaction, c);
        }
      }
    } catch (_e) {}
    return _HARNESS_STATE.compaction;
  }

export function _hSaveCompaction() {
    try { localStorage.setItem(_COMPACT_KEY, JSON.stringify(_HARNESS_STATE.compaction)); } catch (_e) {}
  }

export function _hEstimateTokens(text) { return Math.ceil(String(text || '').length / 3.5); }

 // 中英混合粗估
  export function _findLatestCompactMarkerIndex(messages) {
    const arr = Array.isArray(messages) ? messages : [];
    for (let i = arr.length - 1; i >= 0; i--) {
      const m = arr[i];
      if (m && m._cwCompactCheckpoint && m._cwCompactDisabled !== true) return i;
    }
    return -1;
  }

export function _getModelContextMessages(messages) {
    const arr = Array.isArray(messages) ? messages.slice() : [];
    const markerIdx = _findLatestCompactMarkerIndex(arr);
    if (markerIdx < 0) return arr.filter(function(m) { return !(m && m._cwCompactCheckpoint); });
    const marker = arr[markerIdx];
    const summary = String(marker._cwSummary || marker.content || '').trim();
    return [{ role: 'system', content: '【早前上下文压缩检查点】\n' + summary, _cwCompactCheckpoint: true, _cwSyntheticPromptMarker: true }]
      .concat(arr.slice(markerIdx + 1).filter(function(m) { return !(m && m._cwCompactCheckpoint); }));
  }

export function _hShouldCompact(messages, extraTokens) {
    const c = _hLoadCompaction();
    messages = _getModelContextMessages(messages);
    // 消息数不足保留轮次的 2 倍（user+assistant 各算一条），不压缩
    if (!Array.isArray(messages) || messages.length <= c.retainRounds * 2) return false;
    // ★v208 修复（原 P2-8）：冷却改为"消息数增量"判定——距上次压缩至少新增 3 轮（6 条）
    //   才允许再次压缩。原 30s 时间冷却在快速连续对话时 30 秒内能跑很多轮（过早重压），
    //   机器慢时 30 秒一轮都跑不完（永不重压）——单位应与 retainRounds 一致（轮数/消息数）。
    const _minGain = Math.max(6, Math.ceil((c.retainRounds || 6) / 2) * 2);
    if (c.lastCompactedMsgCount && messages.length - c.lastCompactedMsgCount < _minGain) return false;
    // v326.1：把角色卡/世界书/脚本等固定上下文的 token 估算折算进阈值；
    // 旧逻辑只看聊天正文，大卡可能已经接近上下文上限却不触发压缩。
    let totalChars = Math.max(0, Number(extraTokens) || 0) * 3.5;
    for (const m of messages) totalChars += String(m.content || '').length;
    return totalChars > c.thresholdChars;
  }

export function _hBuildCompactionPrompt(oldMessages) {
    // ★3.2.7：旧消息不再按 2000 字/条裁剪——压缩输入是原文
    const conv = oldMessages.map(m => (m.role === 'user' ? '用户' : (m.role === 'system' ? '系统' : '助手')) + '：' + String(m.content || '')).join('\n\n');
    return '你是对话压缩引擎。请把以上对话压缩成结构化检查点，让另一个模型能无缝继续。严格按以下 Markdown 结构输出，每节用简短要点，空节写"(none)"：\n\n## 主要请求与意图\n## 关键技术概念\n## 文件与代码\n## 错误与修复\n## 待办工作\n## 当前进展\n## 下一步\n## 关键上下文\n\n---\n\n' + conv;
  }


  // --- todo：待办列表 ---
  export function _hSetTodos(list) {
    if (!Array.isArray(list)) return { ok: false, error: 'todo 必须是数组' };
    const seen = new Set(); const clean = []; let active = 0;
    for (const item of list) {
      const content = String(item.content || '').trim();
      if (!content) return { ok: false, error: 'todo content 不能为空' };
      if (seen.has(content)) return { ok: false, error: 'todo 重复：' + content };
      seen.add(content);
      const status = ['pending', 'in_progress', 'completed'].indexOf(item.status) >= 0 ? item.status : 'pending';
      if (status === 'in_progress') active++;
      clean.push({ content, status });
    }
    if (active > 1) return { ok: false, error: '只能有一个 in_progress（单活跃纪律）' };
    _HARNESS_STATE.todos = clean;
    return { ok: true, todos: clean };
  }

export function _hTodosProgress() {
    const t = _HARNESS_STATE.todos;
    const total = t.length; const done = t.filter(x => x.status === 'completed').length;
    const active = t.filter(x => x.status === 'in_progress').length;
    return { total, done, active, percent: total ? Math.round(done / total * 100) : 0 };
  }


  // ===== ★v208 compaction 剪枝摘要（harness compaction-tool-result-pruner 移植）=====
  // 压缩前从被截断消息提炼"结构化检查点"：保留事实（用户指令/goal/todo/checkpoint/计划），
  // 剪掉非事实（::: 操作块原文、长 hunk、代码围栏、AI 复读回执、堆叠的失败诊断）。
  // 本地生成（零 token、确定性、可复核）——不依赖 AI 摘要（原 _hBuildCompactionPrompt 为
  // AI 压缩提示词，未启用；本函数作为可靠兜底与默认摘要）。
  export function _hBuildCompactionSummary(oldMessages) {
    try {
      if (!Array.isArray(oldMessages) || !oldMessages.length) return '';
      const parts = [];
      // ---- 1) 语义事实行抽取：剪掉操作块/围栏/hunk/重复失败 ----
      const _semLines = [];
      const _seenFails = new Set();
      oldMessages.forEach(function(m) {
        const role = m && m.role;
        const text = String((m && (m.content || m.text)) || '');
        if (!text || !text.trim()) return;
        // ★v215 修复（压缩摘要递归嵌套）：检测已压缩摘要消息——
        //   之前的压缩摘要以"【压缩前对话要点】"开头，每行带"系统: /AI: /用户: "前缀。
        //   再次压缩时若直接走下方逻辑，会再加一层前缀 → "系统: 系统: ..."递归嵌套
        //   （用户聊天记录 #0 system 消息实测嵌套 4 层）。
        //   修复：扁平化——循环去掉全部嵌套前缀、剪掉 thinking 标签与状态段，行直接入 _semLines。
        if (/^【压缩前对话要点】/.test(text.trim())) {
          const _cl = text.split('\n');
          for (let _i = 0; _i < _cl.length && _semLines.length < 30; _i++) {
            let _l = _cl[_i].trim();
            if (!_l || _l === '【压缩前对话要点】') continue;
            // 循环去掉所有嵌套前缀（"系统: 系统: AI: ..." → 纯内容）
            let _prev;
            do { _prev = _l; _l = _l.replace(/^(系统|AI|用户|助手):\s*/, ''); } while (_l !== _prev);
            if (!_l || _l === '【压缩前对话要点】') continue;
            // 去前缀后再剪 thinking 标签行（原行可能是"AI: <thinking>"）
            if (/^<\/?(thinking|reasoning|think|thought|thoughts|scratchpad|chain_of_thought|chain-of-thought|cot|analysis|internal|inner_monologue|reasoning_process|deliberation|private|self_talk|内心独白|思考)\b/i.test(_l)) continue;
            if (/^【(制卡待办|当前目标|检查点|执行计划)】/.test(_l)) continue;
            if (_l) _semLines.push(_l.slice(0, 220));
          }
          return;
        }
        // ★v215 修复：剪掉 thinking 块（之前完整保留，压缩摘要里塞满了思维链）
        const _cleanText = text.replace(/<thinking>[\s\S]*?<\/thinking>/gi, '').replace(/<thinking>[\s\S]*$/i, '');
        if (role === 'user') {
          const _u = _cleanText.split('\n').map(function(l) { return l.trim(); }).filter(Boolean).slice(0, 3).join(' | ').slice(0, 400);
          if (_u) _semLines.push('用户: ' + _u);
          return;
        }
        const lines = _cleanText.split('\n');
        let factCount = 0;
        for (let i = 0; i < lines.length && factCount < 5; i++) {
          const l = lines[i].trim();
          if (!l) continue;
          // 剪掉 ::: 操作块原文（含元信息行与闭合）
          if (/^:::\s*/.test(l)) continue;
          // 剪掉代码围栏与 hunk 细节
          if (/^```/.test(l) || /^[+-]{3,}|^@@\s|^\s*[+-]{1,2}\s/.test(l)) continue;
          // 剪掉纯回执复读（保留"✅ 本轮完成"一行摘要，剪掉其展开明细）
          if (/^(📝正文|[+-]\d+\/)/.test(l)) continue;
          // 重复失败诊断去重：同类型错误只留第一条
          if (/^[❌🔒⚠️]/.test(l)) {
            const _k = l.replace(/^[❌🔒⚠️]/, '').slice(0, 20);
            if (_seenFails.has(_k)) continue;
            _seenFails.add(_k);
          }
          factCount++;
          _semLines.push((role === 'assistant' ? 'AI: ' : '系统: ') + l.slice(0, 220));
        }
      });
      if (_semLines.length) parts.push('【压缩前对话要点】\n' + _semLines.slice(0, 30).join('\n').slice(0, 2400));
      // ---- 2) todo 当前状态（最新）----
      try {
        const _td = _HARNESS_STATE.todos || [];
        if (_td.length) {
          const _act = _td.filter(function(t) { return t.status === 'in_progress'; });
          const _done = _td.filter(function(t) { return t.status === 'completed'; });
          parts.push('【制卡待办】进行中: ' + (_act.length ? _act.map(function(t) { return t.content; }).join('；') : '无') + '；已完成 ' + _done.length + '/' + _td.length + ' 项');
        }
      } catch (_) {}
      // ---- 3) goal 当前状态（最新）----
      try {
        const _g = _hLoadGoal ? _hLoadGoal() : null;
        if (_g && _g.objective) {
          parts.push('【当前目标】「' + String(_g.objective).slice(0, 120) + '」阶段=' + (_g.phase || 'active') +
            (_g.phase === 'blocked' && _g.blockedReason ? ' 阻塞:' + String(_g.blockedReason.message || _g.blockedReason.code || '').slice(0, 80) : ''));
        }
      } catch (_) {}
      // ---- 4) 最近检查点（最新一条）----
      try {
        if (typeof _hListCheckpoints === 'function') {
          const _ck = _hListCheckpoints();
          if (_ck && _ck.length) {
            parts.push('【检查点】最近: ' + String(_ck[0].label || '快照#' + _ck[0].id).slice(0, 120));
          }
        }
      } catch (_) {}
      // ---- 5) 最近已批准/已执行计划（保留目标摘要）----
      try {
        const _pl = _HARNESS_STATE.plan;
        if (_pl && (_pl.status === 'executed' || _pl.status === 'approved') && _pl.pending && _pl.pending.overview) {
          parts.push('【执行计划】' + (_pl.status === 'executed' ? '已执行: ' : '待执行: ') + String(_pl.pending.overview).slice(0, 150));
        }
      } catch (_) {}
      return parts.join('\n');
    } catch (_sumErr) { return ''; }
  }

