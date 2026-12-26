import { _checkFindRegexCompile, _checkHtmlTagBalance, _checkJsLikeSyntax } from './lines.js';


  // ====================================================================
  // ★v185 整体重写守卫：统计新旧代码的行级差异（多重集合匹配"有意义的行"）
  // 用途——AI 整段重写已存在脚本/正则内容但实际只改了几十行时，生成违规反馈（走 ReAct 观察通道纠正下轮行为）。
  // 只统计"有意义的行"（trim 后 ≥4 字符），避免 } 空行等噪音行让相似度虚高。
  // 返回 { total, same, changed, sameRatio }；total < 20 视为小文件返回 null（不值得反馈）。
  // ====================================================================
  export function _diffLinesStat(oldText, newText) {
    const _isMeaningful = function(l) { return l && String(l).trim().length >= 4; };
    const la = String(oldText == null ? '' : oldText).split(/\r?\n/).filter(_isMeaningful);
    const lb = String(newText == null ? '' : newText).split(/\r?\n/).filter(_isMeaningful);
    const total = Math.max(la.length, lb.length);
    if (total < 20) return null;
    const cnt = new Map();
    la.forEach(function(l) { const k = l.trim(); cnt.set(k, (cnt.get(k) || 0) + 1); });
    let same = 0;
    lb.forEach(function(l) {
      const k = l.trim();
      const c = cnt.get(k) || 0;
      if (c > 0) { same++; cnt.set(k, c - 1); }
    });
    return { total: total, same: same, changed: total - same, sameRatio: same / total };
  }



  // ====================================================================
  // ★★★ v188 IDE式编辑内核助手区：行号漂移账本 + 语法体检 + 统一编辑执行器 ★★★
  // 真实 IDE/solo agent 与"文本替换"的三点差距在此补齐：
  //   ① 漂移账本——同一回复内多个行号编辑互相对齐（agent 顺序应用编辑的核心心智模型）；
  //   ② 编辑回显——每次编辑后告诉 AI "实际改了哪几行"（read-back verification）；
  //   ③ 语法体检——改动落盘即做解析检查（problems 面板），错误下一轮就会被修。
  // ★★★ v189 IDE式思考内核追加（缺口1/2/3）：大纲 + 摘录 + 括号平衡 ★★★
  //   ④ 代码大纲（outline）——超长脚本省略区提取结构行注入（IDE outline 面板），
  //     AI 对省略区"看得见结构"，行号编辑不再是盲改；
  //   ⑤ 回显上下文摘录——编辑命中区间±2行带行号附进回显（IDE diff 视图），
  //     落在省略区的编辑 AI 也能核对改对了没有；
  //   ⑥ 括号平衡诊断——JS 解析失败时附 {}/()/[] 净差值（比"Unexpected end of input"
  //     可操作得多：直接指出"替换范围切掉了函数尾部"或"新代码漏了闭合括号"）。
  // ====================================================================

  // ===== ★v189 代码大纲：从行数组提取"结构行"（函数/类/顶层声明/独特注释） =====
  // 用途：超长脚本注入省略区时，把省略区的结构行做成大纲（带真实行号）注入——
  //   AI 看得见省略区的骨架（第345行有个 renderPage 函数），`_lines:` 行号定位不再盲改。
  // linesArr: 源码行数组；from/to: 省略区行索引范围 [from, to)；maxOut: 大纲最多输出行数
  export function _buildCodeOutline(linesArr, from, to, maxOut) {
    const out = [];
    const _max = maxOut || 60;
    const _structRe = /^\s*(?:export\s+)?(?:async\s+)?(?:function\s+\w+|class\s+\w+|const\s+[A-Z_][A-Z0-9_]*\s*=|const\s+\w+\s*=\s*(?:async\s*)?\(|let\s+\w+\s*=\s*(?:async\s*)?\(|\/\/|\/\*|<!--|<script|<\/script|<style|<\/style|function\s+\w+\s*\()/;
    for (let i = from; i < to && out.length < _max; i++) {
      const l = String(linesArr[i] || '');
      const t = l.trim();
      if (!t) continue;
      // 结构行：函数/类定义、顶层常量函数、注释行、HTML结构标记
      if (_structRe.test(l) || /^\s{0,2}(?:function|class)\s/.test(l)) {
        out.push((i + 1) + ': ' + t.slice(0, 90));
      }
    }
    return out;
  }



  // ===== ★v189 回显上下文摘录：命中区间头尾各取2行（带真实行号），供 AI 核对 =====
  // 区间 ≤6 行时全带；>6 行带头2行 + …省略… + 尾2行。空区间（append/insert锚点行）带定位行上下文。
  export function _buildEditExcerpt(tLines, startIdx, endIdx, maxLen) {
    try {
      const _max = maxLen || 6;
      const a = Math.max(0, startIdx);
      const b = Math.min(tLines.length - 1, endIdx);
      const pick = [];
      if (b - a + 1 <= _max) {
        for (let i = a; i <= b; i++) pick.push((i + 1) + ': ' + String(tLines[i]).slice(0, 90));
      } else {
        for (let i = a; i < a + 2; i++) pick.push((i + 1) + ': ' + String(tLines[i]).slice(0, 90));
        pick.push('…（中间省略）…');
        for (let i = b - 1; i <= b; i++) pick.push((i + 1) + ': ' + String(tLines[i]).slice(0, 90));
      }
      return pick.join('\n');
    } catch (_) { return ''; }
  }



  // ===== ★v189 括号平衡差值：统计编辑前后 {}/()/[] 配对净差的变化 =====
  // 返回 { '{':Δ, '(':Δ, '[':Δ }（Δ = 新代码净差 − 旧代码净差）：
  //   Δ > 0 → 新代码里开括号比闭括号多 Δ 个（切掉了函数尾部 / 漏写闭合）
  //   Δ < 0 → 新代码里闭括号多（切掉了函数头部 / 多写了闭合）
  //   全 0 = 平衡。启发式（字符串内括号会计入），作为 JS 解析失败时的补充诊断。
  export function _bracketDelta(oldCode, newCode) {
    const _net = function(s, ch) {
      const open = (String(s).split(ch).length - 1);
      const closeCh = ch === '{' ? '}' : (ch === '(' ? ')' : ']');
      const close = (String(s).split(closeCh).length - 1);
      return open - close;
    };
    const t = String(oldCode || '').replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
    const n = String(newCode || '').replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
    return { '{': _net(n, '{') - _net(t, '{'), '(': _net(n, '(') - _net(t, '('), '[': _net(n, '[') - _net(t, '[') };
  }




  // ====================================================================
  // ★★★ v190 IDE式自主闭环内核追加（缺口4/5/6/7）：只读工具 + 回滚安全网 + 行级定位 ★★★
  // ====================================================================

  // ===== ★v190 剥离 ES module 语法（import/export）——语法定位与体检共用 =====
  export function _stripEsModule(src) {
    return String(src || '')
      .replace(/^[ \t]*import\b[\s\S]*?(\bfrom\s*['"][^'"]*['"]\s*;?|[ \t]*;)[^\n]*$/gm, '')
      .replace(/^[ \t]*import\s*['"][^'"]*['"][^\n]*$/gm, '')
      .replace(/\bexport\s+(?=(const|let|var|function|class|async|default)\b)/g, '');
  }



  // ===== ★v190 括号感知扫描器：跳过字符串/模板串/注释，跟踪开括号栈与行号 =====
  // 返回 { closed: 补齐闭合符后的源码, unclosed: [{ch, line}…] 按开括号出现逆序（栈弹出序）}
  export function _jsAutoClose(src) {
    const s = String(src || '');
    const stack = [];
    let mode = 0; // 0=代码 1=行注释 2=块注释 3=单引号串 4=双引号串 5=模板串
    let line = 1;
    let i = 0;
    const n = s.length;
    while (i < n) {
      const c = s[i];
      const c2 = s[i + 1];
      if (mode === 0) {
        if (c === '\n') { line++; i++; continue; }
        if (c === '/' && c2 === '/') { mode = 1; i += 2; continue; }
        if (c === '/' && c2 === '*') { mode = 2; i += 2; continue; }
        if (c === "'") { mode = 3; i++; continue; }
        if (c === '"') { mode = 4; i++; continue; }
        if (c === '`') { mode = 5; i++; continue; }
        if (c === '{' || c === '(' || c === '[') { stack.push({ ch: c, line: line }); i++; continue; }
        if (c === '}' || c === ')' || c === ']') { stack.pop(); i++; continue; }
        i++; continue;
      }
      if (mode === 1) { if (c === '\n') { mode = 0; line++; } i++; continue; }
      if (mode === 2) { if (c === '\n') line++; if (c === '*' && c2 === '/') mode = 0; i++; continue; }
      if (mode === 3 || mode === 4) {
        if (c === '\n') line++;
        if (c === '\\') { i += 2; continue; }
        if ((mode === 3 && c === "'") || (mode === 4 && c === '"')) mode = 0;
        i++; continue;
      }
      // 模板串：${…} 嵌套按普通字符略过（启发式，模板里的反引号嵌套极罕见）
      if (c === '\n') line++;
      if (c === '\\') { i += 2; continue; }
      if (c === '`') mode = 0;
      i++;
    }
    const unclosed = [];
    let closers = '';
    while (stack.length) {
      const o = stack.pop();
      const cc = o.ch === '{' ? '}' : (o.ch === '(' ? ')' : ']');
      unclosed.push({ ch: o.ch, line: o.line });
      closers += cc;
    }
    return { closed: s + closers, unclosed: unclosed };
  }



  // ===== ★v190 前缀可解析测试：补齐未闭合括号后 new Function——"只是没写完" vs "真的有错" =====
  export function _jsPrefixParsesOk(prefixSrc) {
    const ac = _jsAutoClose(prefixSrc);
    const stripped = _stripEsModule(ac.closed);
    if (!stripped.trim()) return true;
    try {
      new Function('return (async () => {\n' + stripped + '\n});');
      return true;
    } catch (_) {
      return false;
    }
  }



  // ===== ★v190 语法错误行级定位（IDE problems 面板红线） =====
  // 二分找最小前缀 k：前 k 行补齐括号后仍解析失败 → 错误在 [0..k] 内，报"约第k行"。
  // 全文补齐后能过 → 错误是"结构到文件尾未闭合" → 报最深未闭合开括号的行号。
  // 返回诊断字符串（定位+±3行摘录），定位不了返回 ''。启发式定位，报"约第N行"。
  export function _locateJsSyntaxError(code) {
    try {
      const src = String(code || '');
      if (!src.trim()) return '';
      const lines = src.split(/\r?\n/);
      const total = lines.length;
      // 全文补齐后能解析 → "Unexpected end of input"类：报最深未闭合开括号
      if (_jsPrefixParsesOk(src)) {
        const ac = _jsAutoClose(src);
        if (ac.unclosed.length) {
          const deep = ac.unclosed[0]; // 栈弹出序第一个=最深
          const ex = _buildEditExcerpt(lines, Math.max(0, deep.line - 4), Math.min(total - 1, deep.line + 2), 7);
          return '（定位：第' + deep.line + '行开始的 `' + deep.ch + '` 到文件尾未闭合——常见原因：新代码漏了闭合括号，或 _lines: 范围切掉了函数尾部；该行附近源码：\n' + ex + '）';
        }
        return ''; // ★补齐后无未闭合括号且可解析 = 原样就是好代码——不产出定位（该分支只在"已知坏"语境下被调用，做安全兜底）
      }
      // 二分：badAt(k) 单调（真错误在更长前缀里几乎必然保留）——找到首个坏行
      const badAt = function(k) {
        if (k <= 0) return false;
        return !_jsPrefixParsesOk(lines.slice(0, k).join('\n'));
      };
      if (!badAt(total)) return '';
      let lo = 1, hi = total;
      while (lo < hi) {
        const mid = Math.floor((lo + hi) / 2);
        if (badAt(mid)) hi = mid;
        else lo = mid + 1;
      }
      const ex = _buildEditExcerpt(lines, Math.max(0, lo - 4), Math.min(total - 1, lo + 2), 7);
      return '（定位：首个解析失败位置约第' + lo + '行，该行附近源码：\n' + ex + '）';
    } catch (_) {
      return '';
    }
  }



  // ===== ★v190 统一体检入口（回滚判断用）：null=好，字符串=坏（复用现有三类检查） =====
  export function _lintProblemFor(kind, content, opts) {
    opts = opts || {};
    if (kind === 'script') return _checkJsLikeSyntax(content);
    if (kind === 'regex') {
      const _f = opts.field || 'replaceString';
      if (_f === 'replaceString') return _checkHtmlTagBalance(content);
      return _checkFindRegexCompile(content);
    }
    return null;
  }



  // ===== ★v190 回滚守门（Aider式 edit-lint-rollback）：新内容把语法从好变坏 → 返回回滚诊断 =====
  // 返回 null（不回滚，照常保存）或 { error }（调用方不得落盘，error 直接进失败反馈通道）。
  // 关键边界：旧内容本来就坏（AI 正在修历史问题）→ 不回滚——避免打断修复流程。
  export function _rollbackGuard(changeLog, kind, label, oldContent, newContent, opts, excerpt) {
    try {
      if (!String(oldContent || '').trim()) return null; // 新建（无旧内容）不回滚，走警告路径
      const _oldBad = _lintProblemFor(kind, String(oldContent || ''), opts);
      const _newBad = _lintProblemFor(kind, String(newContent || ''), opts);
      if (!_newBad || _oldBad) return null;
      let _diag = _newBad;
      if (kind === 'script') {
        const _loc = _locateJsSyntaxError(newContent);
        if (_loc) _diag += _loc;
      }
      changeLog._rolledBackEdits = changeLog._rolledBackEdits || [];
      changeLog._rolledBackEdits.push('⟦' + label + '⟧');
      return { error: '⛔已自动回滚——本次编辑会把语法从"可运行"改坏，未保存（源码保持原样）。诊断：' + _diag +
        '。修正后重试：①按定位与括号诊断修好新代码；②若是 _lines: 范围切掉了函数头尾，扩大/调整范围；③拿不准目标长什么样，先 `_action: read` 查看原文' +
        (excerpt ? '\n改动处的原文（保持原样，供对照重写）：\n' + excerpt : '') };
    } catch (_) {
      return null;
    }
  }



  // ===== ★v190 Read 工具：取目标内容第 from-to 行带行号原文（每次最多 maxOut 行，超长截断） =====
  // ===== ★v197 harness diff 反馈（#4）：computeHunkDiffs 结构化片段（context:3）=====
  // 返回 { asset, action, hunk: '[-旧]\n[+新]' 带 3 行上下文 } 或 null；供 ReAct 观察回传 AI 核对
  export function _buildEditHunkDiff(oldContent, newContent, label, action) {
    const _oC = String(oldContent || '') === '' ? [] : String(oldContent || '').split(/\r?\n/);
    const _nC = String(newContent || '') === '' ? [] : String(newContent || '').split(/\r?\n/);
    // 行级 diff（简单的逐行 LCS 差分，输出统一 hunk 风格）
    const _lcs = function(a, b) {
      const m = a.length, n = b.length;
      // ★v198 边界修复：任一侧为空 → 全部为删/增（新建/全删场景 diff 必须可见）
      if (m === 0) return b.map(function(l) { return { t: '+', l: l }; });
      if (n === 0) return a.map(function(l) { return { t: '-', l: l }; });
      const dp = new Array(m + 1);
      for (let i = 0; i <= m; i++) { dp[i] = new Array(n + 1).fill(0); }
      for (let i = m - 1; i >= 0; i--) {
        for (let j = n - 1; j >= 0; j--) {
          dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
        }
      }
      const ops = [];
      let i = 0, j = 0;
      while (i < m && j < n) {
        if (a[i] === b[j]) { ops.push({ t: '=', l: a[i] }); i++; j++; }
        else if (dp[i + 1][j] >= dp[i][j + 1]) { ops.push({ t: '-', l: a[i] }); i++; }
        else { ops.push({ t: '+', l: b[j] }); j++; }
      }
      while (i < m) { ops.push({ t: '-', l: a[i] }); i++; }
      while (j < n) { ops.push({ t: '+', l: b[j] }); j++; }
      return ops;
    };
    const ops = _lcs(_oC, _nC);
    let _first = -1, _last = -1;
    for (let k = 0; k < ops.length; k++) {
      if (ops[k].t !== '=') { if (_first < 0) _first = k; _last = k; }
    }
    if (_first < 0) return null; // 无变化
    // 上下文 3 行：取 [first-3, last+3]
    const ctxStart = Math.max(0, _first - 3), ctxEnd = Math.min(ops.length - 1, _last + 3);
    const lines = [];
    for (let k = ctxStart; k <= ctxEnd; k++) {
      const o = ops[k];
      lines.push((o.t === '=' ? '  ' : (o.t === '-' ? '- ' : '+ ')) + String(o.l).slice(0, 160));
    }
    // 统计
    let _del = 0, _add = 0;
    for (let k = 0; k < ops.length; k++) { if (ops[k].t === '-') _del++; else if (ops[k].t === '+') _add++; }
    return {
      asset: label,
      action: action,
      delLines: _del,
      addLines: _add,
      hunk: lines.join('\n')
    };
  }

