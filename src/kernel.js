/**
 * Agent 内核（plan → act → observe → verify → fix）
 * 只负责"判断这一轮到底做成了没有"，不碰 DOM、不发请求：
 *   1. 步骤断言：从计划步骤里读出"要生成几条/叫什么/字段改成什么"
 *   2. 步骤门禁：对比执行前后快照，判定这一步是真完成还是糊弄
 *   3. 修正分派：把失败按语法/定位/占位/数量分组，变成下一轮可直接照做的指令
 *   4. 上下文压缩：长会话压成确定性检查点，保留事实、剪掉操作块与回执
 *   5. 会话复盘：逐轮 token/操作/失败，导出可读报告
 */

/* ----------------------------- 内容签名 ----------------------------- */

export function sigOf(value) {
  const t = String(value == null ? '' : value);
  let h = 5381;
  for (let i = 0; i < t.length; i += 1) h = ((h << 5) + h + t.charCodeAt(i)) | 0;
  return t.length + ':' + (h >>> 0).toString(36);
}

/* ----------------------------- 步骤断言 ----------------------------- */

const CN_NUM = { 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };

const NAME_STOPWORDS = /^(?:常驻|触发|触发型|条目|角色|NPC|人物|设定|世界观|状态栏|界面|脚本|变量|开场白|总纲|性格|外观|背景|正文|内容|描述|说明|可选|轻量|主力|默认|全部|其余|其他|新建|新增|修改|补充|完善|清单|总览|概览)$/;
const NAME_VERB_PREFIX = /^(?:写|画|做|列|补|改|串|带|每|新增|生成|创建|添加|完善|描述|说明|列出|包含|回改|重写|扩写|拆分|标出|设置|勾选|启用|关闭|输出|格式|结构)/;

export function looksLikeEntityName(value) {
  const t = String(value || '').trim();
  if (!t || t.length < 2 || t.length > 12) return false;
  if (NAME_STOPWORDS.test(t)) return false;
  if (NAME_VERB_PREFIX.test(t)) return false;
  return true;
}

/** 从步骤描述里读出可核验的断言 */
export function parseStepAssertions(desc) {
  const d = String(desc || '');
  const asserts = [];

  // 数量：生成 3 条 / 补两条 / 2-3 个
  const m = d.match(/(?:生成|新增|添加|加|补|创建|写)\s*(\d+)(?:\s*[-~至]\s*(\d+))?\s*(?:个|条|张|份|名|位|步)/);
  if (m) asserts.push({ type: 'count', min: +m[1], max: m[2] ? +m[2] : +m[1] });
  else {
    const cn = d.match(new RegExp('(?:生成|新增|添加|加|补|创建|写)\\s*([' + Object.keys(CN_NUM).join('') + '])\\s*(?:个|条|张|份|名|位|步)'));
    if (cn && CN_NUM[cn[1]]) asserts.push({ type: 'count', min: CN_NUM[cn[1]], max: CN_NUM[cn[1]] });
  }

  // 名单：【公寓格局】/「白娅、林月」/（A、B）
  let names = null;
  const bracket = d.match(/[「『【]([^」』】]{2,60})[」』】]/);
  if (bracket) names = bracket[1].split(/\s*[、\/]\s*/);
  if (!names) {
    const paren = d.match(/[（(]([^（）()]{2,60})[)）]/);
    if (paren && !/[，,]/.test(paren[1]) && /[、\/]/.test(paren[1])) names = paren[1].split(/\s*[、\/]\s*/);
  }
  if (names) {
    const list = names.map((x) => x.trim()).filter(looksLikeEntityName);
    if (list.length) asserts.push({ type: 'names', list });
  }

  // 字段：name 改成「X」
  const field = d.match(/(?:把|将|改)?\s*['"]?(name|description|first_mes|personality|scenario)['"]?\s*(?:改成|改为|设为|变成|设成)\s*[「『"']?([^「』"'，。;\n]+)/i);
  if (field) asserts.push({ type: 'field', field: field[1].toLowerCase(), expect: field[2].trim().replace(/[」』"']+\s*$/, '') });

  // 界面文案：标题改成 X
  const html = d.match(/(?:标题|按钮|标签|文字|文案|占位符|图标)\s*(?:改成|改为|设为|换成|加上|补上|添加)\s*[「『"']?([^」』"'，。;\n]{1,40})/);
  if (html) asserts.push({ type: 'htmlContent', expect: html[1].trim().replace(/[」』"']+\s*$/, '') });

  return asserts;
}

/* ----------------------------- 快照 ----------------------------- */

function entryMap(entries) {
  const map = {};
  (entries || []).forEach((e) => {
    if (!e) return;
    const name = String(e.comment || e.name || '').trim();
    if (!name) return;
    map[name] = {
      sig: sigOf(e.content),
      content: String(e.content || ''),
      keys: Array.isArray(e.keys) ? e.keys : (Array.isArray(e.key) ? e.key : []),
    };
  });
  return map;
}

/**
 * @param {object} state 写卡器 state
 * @param {object} details collectResourcePreview 的结果（可选；没有就只看草稿）
 */
export function snapshot(state, details) {
  const d = details || {};
  const scripts = (d.scripts || state.scripts || []).map((s) => ({ name: String(s.name || ''), sig: sigOf(s.content), content: String(s.content || '') }));
  const regexes = (d.regexes || state.regexes || []).map((r) => ({
    name: String(r.name || r.scriptName || ''), sig: sigOf(String(r.find || '') + '\u0001' + String(r.replace || '')),
    find: String(r.find || ''), replace: String(r.replace || ''),
  }));
  const draft = state.draft || {};
  const fields = {};
  ['name', 'description', 'personality', 'scenario', 'first_mes', 'mes_example', 'system_prompt', 'post_history_instructions'].forEach((k) => {
    fields[k] = sigOf(draft[k]);
  });
  fields.alternate_greetings = sigOf((Array.isArray(draft.alternate_greetings) ? draft.alternate_greetings : []).join('\u0001'));
  return {
    at: Date.now(),
    entries: entryMap(d.entries),
    entryCount: Object.keys(entryMap(d.entries)).length,
    scripts,
    scriptSig: scripts.map((s) => s.name + ':' + s.sig).join(','),
    regexes,
    rxSig: regexes.map((r) => r.name + ':' + r.sig).join(','),
    fields,
  };
}

/* ----------------------------- 步骤门禁 ----------------------------- */

function diffSnapshots(before, after) {
  const prev = (before && before.entries) || {};
  const now = (after && after.entries) || {};
  const added = [];
  const changed = [];
  Object.keys(now).forEach((name) => {
    if (!prev[name]) added.push(now[name]);
    else if (prev[name].sig !== now[name].sig) changed.push(now[name]);
  });
  const removed = Object.keys(prev).filter((name) => !now[name]);
  return {
    added,
    changed,
    removed,
    scriptsChanged: !!before && !!after && before.scriptSig !== after.scriptSig,
    rxChanged: !!before && !!after && before.rxSig !== after.rxSig,
    fieldsChanged: !!before && !!after && Object.keys(after.fields).some((k) => before.fields[k] !== after.fields[k]),
    anyChange: !!before && !!after && (
      added.length || changed.length || removed.length ||
      before.scriptSig !== after.scriptSig || before.rxSig !== after.rxSig ||
      Object.keys(after.fields).some((k) => before.fields[k] !== after.fields[k])
    ),
  };
}

function isMVUName(name, content) {
  return /\[initvar\]|<initvar>/i.test(name) || /<statusplacehold\/impl>|mvu_update|变量更新|变量列表/i.test(name + '\n' + content);
}

function nameHit(list, entry) {
  const want = String(list || '');
  const name = String(entry && entry.comment || '');
  const body = String(entry && entry.content || '');
  const keys = (entry && entry.keys || []).join(' ');
  if (name.includes(want) || want.includes(name) || body.includes(want) || keys.includes(want)) return true;
  // 数字转中文：16岁 → 十六岁
  if (/^\d+$/.test(want)) {
    const cn = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
    if (Number(want) <= 10 && body.includes(cn[Number(want)])) return true;
  }
  return false;
}

const PLACEHOLDER_HARD = /(TODO|待补充|待完善|待填充|\[占位\]|【占位】)/i;
const PLACEHOLDER_SOFT = /(暂缺|待定|\bxxx\b)/;

/**
 * 判断某一步是否真的完成。
 * @returns {{pass:boolean, missing:string[], warns:string[], diff:object}}
 */
export function verifyStep({ step, before, after, execLines }) {
  const missing = [];
  const warns = [];
  const desc = String(step || '');
  const diff = diffSnapshots(before, after);

  if (!before || !after) return { pass: true, missing, warns, diff };

  const isEntry = /条目|角色|NPC|设定|人物|地点|势力|事件|世界书|世界观/.test(desc) && !/开场白|first_mes|greeting/i.test(desc);
  const isGreeting = /开场白|first_mes|greeting|问候/i.test(desc);
  const isScript = /脚本|功能|监听|控制器|处理器/.test(desc) && !/状态栏|界面|面板|美化/.test(desc);
  const isHtml = /状态栏|界面|面板|美化|HTML/i.test(desc);
  const isVar = /initvar|初始变量|变量设计|变量系统/i.test(desc);
  const isInspect = /检查|体检|审阅|盘点|查看|分析|评估|确认/.test(desc) && !/生成|新增|修改|添加|创建|补全|重写|修复/.test(desc);

  // 1. 语法硬伤（只作用于代码类步骤）
  const syntaxFail = (execLines || []).some((line) => /语法没过|括号|解析失败/.test(String(line)));
  if ((isScript || isHtml) && syntaxFail) missing.push('本轮存在脚本语法/结构错误（见执行结果）');

  // 2. 新增/变更条目的占位与质量
  diff.added.concat(diff.changed).forEach((e) => {
    const name = e.name;
    const content = String(e.content || '');
    if (!content.trim()) { missing.push('条目「' + name + '」正文为空'); return; }
    if (PLACEHOLDER_HARD.test(content)) missing.push('条目「' + name + '」含占位符，必须写实际内容');
    else if (PLACEHOLDER_SOFT.test(content)) warns.push('条目「' + name + '」疑似占位');
    if (content.length < 50 && !isMVUName(name, content)) warns.push('条目「' + name + '」偏短（' + content.length + ' 字）');
  });

  // 3. 语义预期
  if (!isInspect && desc) {
    if (isEntry && !diff.added.length && !diff.changed.length) missing.push('本步预期新增/修改世界书条目，但条目没有变化');
    if (isGreeting && after.fields.first_mes === before.fields.first_mes && after.fields.alternate_greetings === before.fields.alternate_greetings) {
      missing.push('本步预期写入开场白（first_mes / alternate_greetings），但字段没有变化');
    }
    if (isScript && !diff.scriptsChanged) missing.push('本步预期修改/新增脚本，但脚本没有变化');
    if (isHtml && !diff.rxChanged) missing.push('本步预期生成/修改界面 HTML（正则 replace），但正则没有变化');
  }

  // 4. 断言
  parseStepAssertions(desc).forEach((a) => {
    if (a.type === 'count') {
      if (diff.added.length < a.min) missing.push('本步要求生成 ' + a.min + (a.max !== a.min ? '-' + a.max : '') + ' 条，实际新增 ' + diff.added.length + ' 条');
      return;
    }
    if (a.type === 'names') {
      const pool = diff.added.concat(diff.changed);
      const lost = a.list.filter((n) => !pool.some((e) => nameHit(n, e)));
      if (lost.length === 1 && a.list.length >= 2) warns.push('未显式命中「' + lost[0] + '」，若正文有等价描述可忽略');
      else if (lost.length) missing.push('本步要求覆盖「' + a.list.join('」「') + '」，实际缺少：' + lost.join('、'));
      return;
    }
    if (a.type === 'field') {
      const actual = String((after.fields && after.fields[a.field]) || '');
      const expect = sigOf(a.expect);
      if (actual !== expect) missing.push('本步要求 ' + a.field + ' = 「' + a.expect + '」，实际值不符');
      return;
    }
    if (a.type === 'htmlContent') {
      const hitRegex = (after.regexes || []).some((r) => {
        const prev = (before.regexes || []).find((x) => x.name === r.name);
        return (!prev || prev.sig !== r.sig) && r.replace.includes(a.expect);
      });
      const hitEntry = diff.added.concat(diff.changed).some((e) => String(e.content || '').includes(a.expect));
      if (!hitRegex && !hitEntry) missing.push('本步要求内容包含「' + a.expect + '」，实际未在变更产物中找到');
    }
  });

  // 5. 代码步骤的运行时失败
  if ((isScript || isHtml) && (execLines || []).some((line) => /未执行|失败：|版本冲突/.test(String(line)))) {
    warns.push('本轮有执行失败，修完再继续');
  }

  return { pass: missing.length === 0, missing: missing.slice(0, 4), warns: warns.slice(0, 4), diff };
}

/* ----------------------------- 失败分派 ----------------------------- */

export function collectFixDirectives(execLines) {
  const groups = { syntax: [], miss: [], placeholder: [], quota: [], html: [], other: [] };
  (execLines || []).forEach((line) => {
    const s = String(line || '');
    if (!/失败|未执行|版本冲突|语法没过|找不到|缺少|未命中|未通过|占位|为空|TODO/.test(s)) return;
    if (/要求生成|实际新增|实际缺少|实际值不符|未在变更产物/.test(s)) groups.quota.push(s);
    else if (/占位|正文为空|TODO|待补充/.test(s)) groups.placeholder.push(s);
    else if (/未命中|找不到|行级|锚点|_lines|超过总行数/.test(s)) groups.miss.push(s);
    else if (/HTML|界面|状态栏/i.test(s)) groups.html.push(s);
    else if (/语法|括号|解析|RegExp|new Function/.test(s)) groups.syntax.push(s);
    else groups.other.push(s);
  });
  const out = [];
  if (groups.syntax.length) out.push('【语法/结构错误】\n' + groups.syntax.join('\n') + '\n→ 先 read 错误行附近，再小范围替换坏段；不要整段重写');
  if (groups.miss.length) out.push('【定位未命中】\n' + groups.miss.join('\n') + '\n→ 先 read 带行号原文，用更精确的 `_lines` 或 `find` 片段；锚点要逐字复制');
  if (groups.placeholder.length) out.push('【占位内容】\n' + groups.placeholder.join('\n') + '\n→ 把每处 TODO/待补充替换成完整正文');
  if (groups.quota.length) out.push('【数量/名单/字段不符】\n' + groups.quota.join('\n') + '\n→ 缺哪条补哪条，对照步骤要求逐项核对');
  if (groups.html.length) out.push('【HTML 未识别】\n' + groups.html.join('\n') + '\n→ 按标准结构重发完整状态栏 HTML（带 <style> 与数据占位符）');
  if (groups.other.length) out.push('【其他失败】\n' + groups.other.join('\n') + '\n→ 按每条诊断修正；看不清现状先 read/search');
  return out;
}

/* ----------------------------- 上下文压缩 ----------------------------- */

export function historyChars(history) {
  return (history || []).reduce((n, m) => n + String((m && m.content) || '').length, 0);
}

export function shouldCompact(history, opts) {
  const o = opts || {};
  const keep = Math.max(4, Number(o.keep) || 8);
  const threshold = Math.max(8000, Number(o.chars) || 24000);
  const list = history || [];
  if (list.length < keep * 2) return false;
  return historyChars(list) > threshold;
}

function stripForSummary(text) {
  return String(text || '')
    .replace(/<thinking>[\s\S]*?<\/thinking>/gi, '')
    .replace(/```[\s\S]*?```/g, '')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !/^:::/.test(l) && !/^[+-]{3,}|^@@/.test(l) && !/^[✅❌⚠]/.test(l))
    .slice(0, 6);
}

/** 确定性压缩摘要：不额外调用模型，事实优先 */
export function buildCompactionSummary(history, session) {
  const parts = [];
  const facts = [];
  (history || []).forEach((m) => {
    if (!m) return;
    if (m.role === 'user') {
      const lines = stripForSummary(m.content).slice(0, 2);
      if (lines.length) facts.push('用户: ' + lines.join(' | ').slice(0, 320));
      return;
    }
    if (m.role === 'assistant') {
      stripForSummary(m.content).slice(0, 2).forEach((l) => facts.push('AI: ' + l.slice(0, 220)));
      return;
    }
    if (m.role === 'system' && /步骤门禁|自动修正|计划|目标/.test(m.content || '')) {
      facts.push('系统: ' + String(m.content || '').replace(/\n/g, ' ').slice(0, 220));
    }
  });
  if (facts.length) parts.push('【压缩前对话要点】\n' + facts.slice(0, 24).join('\n').slice(0, 2400));
  if (session) {
    if (session.goal) {
      parts.push('【当前目标】「' + String(session.goal.objective || '').slice(0, 100) + '」状态=' + (session.goal.status || 'active'));
    }
    const todos = session.todos || [];
    if (todos.length) {
      const doing = todos.filter((t) => t.status === 'doing');
      const done = todos.filter((t) => t.status === 'done');
      parts.push('【待办】进行中: ' + (doing.length ? doing.map((t) => t.text).join('；') : '无') + '；完成 ' + done.length + '/' + todos.length);
    }
    const plan = session.plan || [];
    if (plan.length) {
      const current = plan.find((p) => p.status !== 'done');
      parts.push('【计划】' + plan.length + ' 步；当前: ' + (current ? current.text : '全部完成'));
    }
    if (session.draft && session.draft.name) parts.push('【卡名】' + session.draft.name);
  }
  return parts.join('\n');
}

/**
 * 返回给模型的历史视图；超阈值时把早期消息换成检查点。
 * 不修改 session.history，只写 session.compaction 供 UI / 复盘。
 */
export function compactHistory(session, opts) {
  const h = (session && session.history) || [];
  const o = opts || {};
  const keep = Math.max(4, Number(o.keep) || 8);
  if (!shouldCompact(h, o)) return h;
  const old = h.slice(0, Math.max(0, h.length - keep));
  const tail = h.slice(-keep);
  const summary = buildCompactionSummary(old, session);
  session.compaction = { summary, at: Date.now(), compacted: old.length, total: h.length, chars: historyChars(old) };
  return [{ role: 'system', content: '【早前上下文压缩检查点】\n' + summary, compact: true, time: Date.now() }].concat(tail);
}

/* ----------------------------- 会话复盘 ----------------------------- */

export function sessionReport(session) {
  const s = session || {};
  const usage = s.turnUsage || [];
  const plan = s.plan || [];
  const todos = s.todos || [];
  const lines = [
    '# 写卡器会话复盘',
    '',
    '- 时间：' + new Date().toISOString(),
    '- 卡名：' + ((s.draft && s.draft.name) || '未命名'),
    '- 消息：' + ((s.history || []).length) + ' 条',
    '- 计划：' + plan.filter((p) => p.status === 'done').length + '/' + plan.length + ' 完成',
    '- 待办：' + todos.filter((t) => t.status === 'done').length + '/' + todos.length + ' 完成',
    '- 目标：' + (s.goal ? s.goal.objective + '（' + s.goal.status + '，轮次 ' + (s.goal.rounds || 0) + '/' + (s.goal.maxRounds || '∞') + '）' : '无'),
    '',
    '## 逐轮用量',
  ];
  if (!usage.length) lines.push('（没有记录）');
  usage.forEach((u) => {
    lines.push('- 第 ' + u.round + ' 轮 · 提示 ' + u.promptTokens + ' tok · 操作 ' + u.ops + ' 个 · 失败 ' + u.failures + ' · ' + Math.round((u.ms || 0) / 1000) + 's');
  });
  if (s.compaction) {
    lines.push('', '## 上下文压缩', '已压缩 ' + s.compaction.compacted + ' 条，摘要 ' + String(s.compaction.summary || '').length + ' 字');
  }
  lines.push('', '## 计划明细');
  if (!plan.length) lines.push('（没有计划）');
  plan.forEach((p) => lines.push('- [' + (p.status || 'pending') + '] ' + p.text + (p.verify && p.verify.missing && p.verify.missing.length ? '（' + p.verify.missing.join('；') + '）' : '')));
  return lines.join('\n');
}
