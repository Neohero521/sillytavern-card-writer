import { _buildEditExcerpt } from './js-fix.js';
import { _checkFindRegexCompile, _checkHtmlTagBalance, _checkJsLikeSyntax } from './lines.js';
import { _EDIT_JOURNAL, _EDIT_METRICS } from './metrics.js';
import { _hObserveAfterWrite } from '../harness/observe.js';
export function _hash8(s) {
    try {
      let h = 5381; const str = String(s || '');
      for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0;
      return (h >>> 0).toString(16).padStart(8, '0');
    } catch (_e) { return '00000000'; }
  }

export function _editJournalPush(rec) {
    try {
      _EDIT_JOURNAL.push(rec);
      if (_EDIT_JOURNAL.length > 100) _EDIT_JOURNAL.shift();
      try { window.__cwEditJournal = _EDIT_JOURNAL; } catch (_w) {}
    } catch (_e) {}
  }


  // ★v320.2 批次事务：本批编辑若把某脚本/正则从「好的」改成「坏的」，回滚该资产到批前
  export function _verifyEditBatch(changeLog, cd) {
    const out = [];
    try {
      const snaps = changeLog && changeLog._editSnapshots;
      if (!snaps) return out;
      const ex = (cd || {}).extensions || {};
      const scripts = (ex.tavern_helper || {}).scripts || [];
      const regexes = ex.regex_scripts || [];
      Object.keys(snaps).forEach(function(key) {
        try {
          const before = String(snaps[key] || '');
          if (key.indexOf('script:') === 0) {
            const nm = key.slice(7);
            const target = scripts.find(function(s) { return String(s.name || s.id || '').toLowerCase() === nm; });
            if (!target) return;
            const now = String(target.content || '');
            if (now === before) return;
            const beforeErr = _checkJsLikeSyntax(before);
            const nowErr = _checkJsLikeSyntax(now);
            if (!beforeErr && nowErr) {
              target.content = before;
              try { if (typeof _hObserveAfterWrite === 'function') _hObserveAfterWrite(key, before); } catch (_hv1) {}
              out.push('⟦' + nm + '⟧ 本批编辑引入语法错误，已回滚该脚本到编辑前（' + String(nowErr).slice(0, 80) + '）');
            }
          } else if (key.indexOf('regex:') === 0) {
            const parts = key.split(':');
            const fld = parts.length > 2 ? parts[parts.length - 1] : 'replaceString';
            const nm = parts.slice(1, parts.length > 2 ? parts.length - 1 : undefined).join(':');
            const target = regexes.find(function(r) { return String(r.scriptName || '').toLowerCase() === nm; });
            if (!target) return;
            const now = String(target[fld] || '');
            if (now === before) return;
            let bad = null;
            if (fld === 'replaceString') {
              const b = _checkHtmlTagBalance(before), n2 = _checkHtmlTagBalance(now);
              if (!b && n2) bad = n2;
            } else {
              const b = _checkFindRegexCompile(before), n2 = _checkFindRegexCompile(now);
              if (!b && n2) bad = n2;
            }
            if (bad) {
              target[fld] = before;
              try { if (typeof _hObserveAfterWrite === 'function') _hObserveAfterWrite(key, before); } catch (_hv2) {}
              out.push('⟦' + nm + '·' + fld + '⟧ 本批编辑引入问题，已回滚到编辑前（' + String(bad).slice(0, 80) + '）');
            }
          }
        } catch (_one) {}
      });
    } catch (_e) {}
    return out;
  }

export function _stripEditLineNo(line) {
    return String(line)
      .replace(/^[ \t]*\d{1,5}[ \t]*[::｜|→][ \t]*/, '')
      .replace(/^[ \t]*\d{1,5}[ \t]*$/, '');
  }



  // 解析结构化编辑块：find:/replace:/before:/after:/occurrence:/mode:
  // 返回 { find, replace, before, after, occurrence, mode } 或 null（不是结构化块）
  export function _parseEditSpec(body) {
    try {
      const raw = String(body || '').replace(/\r\n/g, '\n');
      if (!/(^|\n)[ \t]*find[ \t]*:/.test(raw) && !/^[ \t]*replace[ \t]*:/.test(raw)) return null;
      // ★v320.3 收紧误判：首行必须是 spec key，或 find 用块标量（|- / |）——避免正文里恰好出现 `find:` 行被误认
      // ★v320.5 旧式块带 `---` 分隔行 -> 一律按旧协议处理，避免把旧锚点块误判成结构化（防误删）
      if (/\n---\r?\n/.test(raw) || /^---\r?\n/.test(raw)) return null;
      const _firstLine = raw.split('\n').find(function(l) { return l.trim(); }) || '';
      const _firstIsKey = /^(find|replace|before|after|occurrence|mode)\s*:/.test(_firstLine.trim());
      if (!_firstIsKey && !/find\s*:\s*\|/.test(raw)) return null;
      const lines = raw.split('\n');
      const spec = {};
      const allowed = { find: 1, replace: 1, before: 1, after: 1, occurrence: 1, mode: 1 };
      for (let i = 0; i < lines.length; i++) {
        const m = lines[i].match(/^([ \t]*)([A-Za-z_]+)[ \t]*:[ \t]*(.*)$/);
        if (!m) continue;
        const key = m[2].toLowerCase();
        if (!allowed[key]) continue;
        const indent = m[1].length;
        if (key === 'occurrence' || key === 'mode') {
          spec[key] = String(m[3] || '').trim().replace(/^['"]|['"]$/g, '');
          continue;
        }
        const _inline = String(m[3] || '').trim();
        if (_inline && !/^[|>]/.test(_inline)) { spec[key] = _inline.replace(/^['"]|['"]$/g, ''); continue; }
        const buf = [];
        let j = i + 1;
        for (; j < lines.length; j++) {
          const ln = lines[j];
          const ind = (ln.match(/^[ \t]*/) || [''])[0].length;
          const isKey = /^[ \t]*[A-Za-z_]+[ \t]*:/.test(ln);
          if (ln.trim() && ind <= indent && isKey) break;
          buf.push(ln);
        }
        const nonEmpty = buf.filter(function(l) { return l.trim().length; });
        const minInd = nonEmpty.length ? Math.min.apply(null, nonEmpty.map(function(l) { return (l.match(/^[ \t]*/) || [''])[0].length; })) : 0;
        let text = buf.map(function(l) { return l.length >= minInd ? l.slice(minInd) : l; }).join('\n');
        text = text.replace(/^\n+/, '').replace(/\s+$/, '');
        spec[key] = text;
        i = j - 1;
      }
      // append 允许只有 replace:（没有 find）——交给 _applyStructuredEdit 的 append 分支
      spec._hasReplace = Object.prototype.hasOwnProperty.call(spec, 'replace');
      if (typeof spec.find !== 'string') spec.find = '';
      if (typeof spec.replace !== 'string') spec.replace = '';
      if (!spec.find.trim() && !spec.replace.trim()) return null;
      return spec;
    } catch (_e) { return null; }
  }

export function _structuredEditCandidateText(tLines, start, findCount) {
    try {
      return _buildEditExcerpt(tLines, Math.max(0, start - 1), Math.min(tLines.length - 1, start + findCount), 8);
    } catch (_e) { return ''; }
  }



  // 执行结构化编辑（内容锚点 + 唯一匹配）
  // ★v320.2 候选所在函数：从候选行向上找最近的函数/方法头，帮 AI 判断该用哪一处
  export function _enclosingHeader(tLines, idx) {
    try {
      for (let i = idx; i >= 0 && i > idx - 300; i--) {
        const l = String(tLines[i] || '');
        if (/^\s*(?:async\s+)?function\s+[A-Za-z_$]/.test(l) ||
          /^\s*(?:const|let|var)\s+[A-Za-z_$][\w$]*\s*=\s*(?:async\s*)?(?:function|\()/.test(l) ||
          /^\s*(?:async\s+)?[A-Za-z_$][\w$]*\s*\([^)]*\)\s*\{\s*$/.test(l) ||
          /^\s*class\s+[A-Za-z_$]/.test(l)) {
          return (i + 1) + ': ' + l.trim().slice(0, 70);
        }
      }
      return '';
    } catch (_e) { return ''; }
  }

export function _applyStructuredEdit(target, action, spec, opts) {
    const t = String(target == null ? '' : target);
    const tLines = t.split(/\r?\n/);
    const eol = /\r\n/.test(t) ? '\r\n' : '\n';
    const exact = String(spec.mode || 'normalize').toLowerCase() === 'exact';
    const cmp = exact
      ? function(a, b) { return a === b; }
      : function(a, b) { return a.trim() === b.trim(); };
    // ★v320.5 结构化 append：_action: append + replace: 文本（追加到末尾）
    if (action === 'append') {
      const _appText = String(spec.replace || '').replace(/\r\n/g, '\n');
      if (!_appText.trim()) return { ok: false, error: '失败——append 内容为空（用 replace: 写要追加的内容）' };
      const _base = t.replace(/\s+$/, '');
      const _n0 = _appText.split('\n').length;
      return { ok: true, content: (_base ? _base + eol : '') + _appText, range: {
        located: 'structured', verb: '追加到末尾',
        hitStart: tLines.length, hitLineCount: 0, appliedStart: tLines.length + 1,
        appliedEnd: tLines.length + _n0, oldFirstLine: '', oldLineCount: 0, newLineCount: _n0,
        occurrences: 1, excerpt: '', shiftEnd: 1e9, shiftDelta: 0
      } };
    }


    let findLines = String(spec.find || '').replace(/\r\n/g, '\n').split('\n').map(_stripEditLineNo);
    while (findLines.length && !findLines[0].trim()) findLines.shift();
    while (findLines.length && !findLines[findLines.length - 1].trim()) findLines.pop();
    if (!findLines.length) return { ok: false, error: '失败——find 为空（请逐字复制要修改的原文段，至少 2~3 行）' };

    const beforeLines = String(spec.before || '').split('\n').map(_stripEditLineNo).map(function(l) { return l.trim(); }).filter(Boolean);
    const afterLines = String(spec.after || '').split('\n').map(_stripEditLineNo).map(function(l) { return l.trim(); }).filter(Boolean);

    const _punctNorm = function(s) {
      return String(s)
        .replace(/（/g, '(').replace(/）/g, ')')
        .replace(/，/g, ',').replace(/：/g, ':').replace(/；/g, ';')
        .replace(/！/g, '!').replace(/？/g, '?')
        .replace(/[“”]/g, '"').replace(/[‘’]/g, "'")
        .replace(/——/g, '--');
    };
    const n = tLines.length, m = findLines.length;
    const _collect = function(cmpFn) {
      const out = [];
      for (let i = 0; i + m <= n; i++) {
        let ok = true;
        for (let j = 0; j < m; j++) {
          if (!cmpFn(tLines[i + j], findLines[j])) { ok = false; break; }
        }
        if (!ok) continue;
        if (beforeLines.length) {
          let okB = true;
          for (let b = 0; b < beforeLines.length; b++) {
            const idx = i - beforeLines.length + b;
            if (idx < 0 || tLines[idx].trim() !== beforeLines[b]) { okB = false; break; }
          }
          if (!okB) continue;
        }
        if (afterLines.length) {
          let okA = true;
          for (let a = 0; a < afterLines.length; a++) {
            const idx = i + m + a;
            if (idx >= n || tLines[idx].trim() !== afterLines[a]) { okA = false; break; }
          }
          if (!okA) continue;
        }
        out.push(i);
      }
      return out;
    };
    let candidates = _collect(cmp);
    // ★v320.1 全角标点兜底：中文输入法把 ( ) , : ; 写成全角时再比一次（仅匹配用，不改内容）
    if (!candidates.length && !exact) {
      const _cmpP = function(a, b) { return _punctNorm(a).trim() === _punctNorm(b).trim(); };
      candidates = _collect(_cmpP);
    }
    // ★v320.4 单行 find 兜底：整行没对上，但作为「行内子串」唯一出现（如只改一行里的颜色/文案）
    if (!candidates.length && findLines.length === 1 && findLines[0].trim()) {
      const _needle = findLines[0].trim();
      const _hitIdx = t.indexOf(_needle);
      if (_hitIdx >= 0 && t.indexOf(_needle, _hitIdx + 1) < 0 && (action === 'replace' || action === 'delete')) {
        const _lineNo = t.slice(0, _hitIdx).split('\n').length;
        const _newText = String(spec.replace || '').replace(/\r\n/g, '\n');
        const _out = t.slice(0, _hitIdx) + (action === 'delete' ? '' : _newText) + t.slice(_hitIdx + _needle.length);
        const _nl = action === 'delete' ? 0 : _newText.split('\n').length;
        return { ok: true, content: _out, range: {
          located: 'structured', verb: action === 'delete' ? '删除' : '替换',
          hitStart: _lineNo, hitLineCount: 1, appliedStart: _lineNo,
          appliedEnd: _lineNo + Math.max(0, _nl) - 1,
          oldFirstLine: _needle.slice(0, 60), oldLineCount: 1, newLineCount: _nl,
          occurrences: 1, excerpt: _structuredEditCandidateText(tLines, _lineNo - 1, 1),
          shiftEnd: _lineNo + Math.max(0, _nl) - 1, shiftDelta: _nl > 1 ? (_nl - 1) : 0
        } };
      }
    }
    if (candidates.length === 0) {
      const fl = findLines[0].trim();
      let occ = 0;
      for (let i = 0; i < tLines.length; i++) if (tLines[i].trim() === fl) occ++;
      let msg = '失败——find 未命中（首行「' + fl.slice(0, 40) + '」在全文出现 ' + occ + ' 处）。';
      if (occ > 0) {
        msg += '\n  可能是中间行抄写有出入（漏行/改字/缩进不同）。以下是首行实际出现的位置，请从带行号源码逐字复制：\n';
        let shown = 0;
        for (let i = 0; i < tLines.length && shown < 3; i++) {
          if (tLines[i].trim() === fl) {
            msg += _structuredEditCandidateText(tLines, i, Math.min(m, 4)).replace(/^/gm, '  ') + '\n';
            shown++;
          }
        }
      } else {
        msg += ' 首行不存在，说明 find 是凭记忆写的。请先 `_action: read` 拉取最新带行号原文，再逐字复制 2~3 行特征段。';
      }
      try { _EDIT_METRICS.missing++; } catch (_mM) {}
      return { ok: false, error: msg };
    }

    // ★v320.6 显式 _replace_all: 1 时允许全部替换/删除（与旧协议一致）
    if (candidates.length > 1 && opts && opts.replaceAll && (action === 'replace' || action === 'delete')) {
      const _txt = String(spec.replace || '').replace(/\r\n/g, '\n');
      const _nl = action === 'delete' ? [] : (_txt === '' ? [] : _txt.split('\n'));
      const _out = tLines.slice();
      for (let k = candidates.length - 1; k >= 0; k--) {
        _out.splice(candidates[k], m);
        for (let q = 0; q < _nl.length; q++) _out.splice(candidates[k] + q, 0, _nl[q]);
      }
      return { ok: true, content: _out.join(eol), range: {
        located: 'structured', verb: action === 'delete' ? '删除（全部）' : '替换（全部）',
        hitStart: candidates[0] + 1, hitLineCount: m, appliedStart: candidates[0] + 1,
        appliedEnd: candidates[0] + Math.max(1, _nl.length), oldFirstLine: '',
        oldLineCount: m, newLineCount: _nl.length, occurrences: candidates.length, excerpt: '',
        shiftEnd: candidates[0] + Math.max(0, _nl.length), shiftDelta: (_nl.length - m) * candidates.length
      } };
    }
    if (candidates.length > 1) {
      const occ = parseInt(spec.occurrence, 10);
      if (!(occ >= 1 && occ <= candidates.length)) {
        const _occGiven = parseInt(spec.occurrence, 10);
        let msg = '失败——find 在原文匹配到 ' + candidates.length + ' 处，不唯一，未修改（写卡器不猜位置）' +
          ((_occGiven >= 1) ? '（你指定 occurrence: ' + _occGiven + '，但只有 ' + candidates.length + ' 处）' : '') + '。候选：\n';
        candidates.slice(0, 4).forEach(function(i) {
          msg += _structuredEditCandidateText(tLines, i, m).replace(/^/gm, '  ') + '\n';
          const _eh = _enclosingHeader(tLines, i);
          if (_eh) msg += '  ↳ 所在函数：' + _eh + '\n';
          msg += '  ---\n';
        });
        msg += '→ 请加 before/after（前后各 1~2 行原文）消歧，或加 occurrence: 1/2/3 指定第几处。';
        try { _EDIT_METRICS.ambiguous++; } catch (_mA) {}
        return { ok: false, error: msg };
      }
    }

    const picked = candidates.length > 1 ? candidates[parseInt(spec.occurrence, 10) - 1] : candidates[0];
    // ★v320.8 安全阀：replace 动作必须显式给 replace:（哪怕空块=删除）——忘了写会静默删掉代码
    if ((action === 'replace' || action === 'append') && spec._hasReplace !== true) {
      return { ok: false, error: '失败——缺少 replace:（' + action + ' 动作用 `replace: |-` 写新代码；想删除请改用 `_action: delete`）' };
    }
    let newLines;
    if (action === 'replace') {
      const newText = String(spec.replace || '').replace(/\r\n/g, '\n');
      newLines = newText === '' ? [] : newText.split('\n');
    } else if (action === 'delete') {
      newLines = [];
    } else if (action === 'insert' || action === 'insert_before') {
      const newText = String(spec.replace || '').replace(/\r\n/g, '\n');
      if (!newText.trim()) return { ok: false, error: '失败——要插入的内容为空（用 replace: 写新代码）' };
      newLines = newText.split('\n');
    } else {
      return { ok: false, error: '失败——结构化编辑只支持 replace/delete/insert/insert_before，收到: ' + action };
    }

    // ★v320.4 缩进继承：find 容忍缩进匹配时，替换代码若没写缩进，沿用原行缩进（防"替换后顶格"）
    if (action === 'replace' && newLines && newLines.length && typeof picked === 'number' && picked >= 0 && !exact) {
      const _origIndent = (String(tLines[picked] || '').match(/^[ \t]*/) || [''])[0];
      const _newIndent = (String(newLines[0] || '').match(/^[ \t]*/) || [''])[0];
      if (_origIndent && !_newIndent) newLines = newLines.map(function(l) { return l.trim() ? (_origIndent + l) : l; });
    }
    // ★v320.4 插入缩进继承：插进有缩进的代码块时，沿用锚点行缩进（防插入代码顶格）
    if ((action === 'insert' || action === 'insert_before') && newLines && newLines.length && typeof picked === 'number' && picked >= 0) {
      let _anchorIdx = action === 'insert' ? Math.min(tLines.length - 1, picked + m - 1) : picked;
      // 锚点是纯闭合括号（} / }); / );）时，缩进取上一行，避免插入代码跟闭合括号对齐
      if (/^[})\]];?[),;]?$/.test(String(tLines[_anchorIdx] || '').trim()) && _anchorIdx > 0) _anchorIdx -= 1;
      const _baseIndent = (String(tLines[_anchorIdx] || '').match(/^[ \t]*/) || [''])[0];
      const _firstIndent = (String(newLines[0] || '').match(/^[ \t]*/) || [''])[0];
      if (_baseIndent && !_firstIndent) newLines = newLines.map(function(l) { return l.trim() ? (_baseIndent + l) : l; });
    }
    let outLines;
    let appliedStart;
    if (action === 'insert') {
      appliedStart = picked + m + 1;
      outLines = tLines.slice(0, picked + m).concat(newLines, tLines.slice(picked + m));
    } else if (action === 'insert_before') {
      appliedStart = picked + 1;
      outLines = tLines.slice(0, picked).concat(newLines, tLines.slice(picked));
    } else {
      appliedStart = picked + 1;
      outLines = tLines.slice(0, picked).concat(newLines, tLines.slice(picked + m));
    }

    const hitFirst = String(tLines[picked] || '').trim().slice(0, 60);
    return {
      ok: true,
      content: outLines.join(eol),
      range: {
        located: 'structured',
        verb: action === 'replace' ? '替换' : (action === 'delete' ? '删除' : '插入'),
        hitStart: picked + 1,
        hitLineCount: m,
        appliedStart: appliedStart,
        appliedEnd: appliedStart + Math.max(0, newLines.length) - 1,
        oldFirstLine: hitFirst,
        oldLineCount: m,
        newLineCount: newLines.length,
        occurrences: candidates.length,
        shiftEnd: appliedStart + Math.max(0, newLines.length) - 1,
        shiftDelta: newLines.length - m,
        excerpt: _structuredEditCandidateText(tLines, picked, m)
      }
    };
  }

