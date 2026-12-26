import { _robustFindCodeSegment } from '../ai/segment-find.js';
import { _buildEditExcerpt } from './js-fix.js';
import { _LINES_RANGE_RE } from './lines.js';
import { _EDIT_METRICS } from './metrics.js';
export function _applyCodeSegmentEdit(target, action, body, editOpts) {
    const _t = String(target == null ? '' : target);
    const _b = String(body == null ? '' : body).trim();
    if (action !== 'append' && !_b) return { ok: false, error: '失败——代码段内容为空' };

    // ★v187.4 行号定位协议：AI直接用行号指定要修改的位置（先定位再写代码，不靠字符串匹配）
    // 格式：body 第一行是 "_lines: 起始行-结束行"（行号从注入的带行号源码来，1-based）
    // 写卡器按行号从源码中取出要替换的段，然后替换成新代码——精确100%，不会匹配错位置
    // ★v187.5 简化：用了行号定位就不需要 --- 分隔行了，_lines: 行后面所有内容都是新代码
    // ★v188 升级：① 单行简写 _lines: 120（=120-120）；② editOpts.lineShift 漂移自动补偿；
    //   ③ insert/insert_before 也支持行号定位（_lines: N = 插到第N行之后/之前，告别锚点）；
    //   ④ range 回显信息（命中位置/原文首行/行数变化/漂移登记），由 _execCodeSegmentEdit 汇入执行结果。
    let _lineRange = null;
    const _linesMatch = _b.match(_LINES_RANGE_RE);
    if (_linesMatch) {
      const _claimedStart = parseInt(_linesMatch[1], 10);
      const _claimedEnd = _linesMatch[2] !== undefined ? parseInt(_linesMatch[2], 10) : _claimedStart;
      // ★v188 行号漂移自动补偿：传入的 _lines 是"原始行号"，叠加本回复内先前编辑造成的偏移
      const _shift = (editOpts && editOpts.lineShift) ? parseInt(editOpts.lineShift, 10) || 0 : 0;
      const _start = _claimedStart + _shift;
      const _end = _claimedEnd + _shift;
      if (_start >= 1 && _end >= _start) {
        _lineRange = { start: _start, end: _end };
        // 去掉 _lines: 行，剩下的全部是新代码（★v188 顺带剥离 AI 可能误写的 --- 分隔行/前导空行）
        var _bRest = _b.slice(_linesMatch[0].length)
          .replace(/^[ \t]*---[ \t]*(?:\r?\n|$)/, '')
          .replace(/^[\r\n]+/, '');
        // 超范围报错（带偏移说明，AI 能看懂"你指定的原始行号被自动平移到了哪"）
        // ★v296：追加 read 指引——行号超范围几乎都是"AI 用了上一轮的旧行号"（跨回复漂移），
        //   明确要求先 _action: read 拉最新带行号原文再改，杜绝凭记忆填行号。
        const _rangeErr = function (_tLines) {
          return { ok: false, error: '失败——行号超出范围（源码共 ' + _tLines.length + ' 行，你指定了第 ' + _claimedStart + '-' + _claimedEnd + ' 行' +
            (_shift ? '，已按本回复内先前编辑自动偏移' + (_shift > 0 ? '+' : '') + _shift + '后为第 ' + _start + '-' + _end + ' 行' : '') + '）。⚠️ 行号可能来自上一轮的旧版本——请先 `_action: read`（`_lines: ' + Math.max(1, Math.min(_tLines.length, (_claimedStart > 10 ? _claimedStart - 10 : 1))) + '-' + Math.min(_tLines.length, (_claimedEnd || _claimedStart) + 10) + '`）拉取最新带行号原文，再按新行号编辑' };
        };
        // ★v320 行号替换/删除已停用：跨轮行号漂移是主要错误源，改为内容锚点（find/replace）
        if ((action === 'replace' || action === 'delete') && _lineRange && !editOpts.legacyLines) {
          return { ok: false, error: '失败——行号替换/删除已停用（跨轮行号漂移是主要错误源）。请改用：`_action: ' + action + '` + `find:` 逐字原文 + `replace:` 新代码（行号仅用于阅读）。不确定原文先 `_action: read` 拉最新带行号源码。' };
        }
// 行号定位 + replace（仅显式 legacyLines 逃生口）
        if (action === 'replace' && _lineRange) {
          const _tLines = _t.split(/\r?\n/);
          if (_lineRange.end > _tLines.length) return _rangeErr(_tLines);
          // 新代码 = _bRest（去掉首尾空白）
          const _newCode = _bRest.replace(/^[\r\n]+/, '').replace(/\s+$/, '');
          if (!_newCode.trim()) {
            return { ok: false, error: '失败——新代码段为空（_lines: 行下面直接写新代码）' };
          }
          // 直接按行号替换
          const _before = _tLines.slice(0, _lineRange.start - 1).join('\n');
          const _after = _tLines.slice(_lineRange.end).join('\n');
          const _result = (_before ? _before + '\n' : '') + _newCode + (_after ? '\n' + _after : '');
          // ★v188 回显 + 漂移登记（shiftEnd/shiftDelta 供后续编辑块补偿）
          const _oldLineCount = _lineRange.end - _lineRange.start + 1;
          const _newLineCount = _newCode.split(/\r?\n/).length;
          return { ok: true, content: _result, range: {
            located: 'lines', verb: '替换',
            claimedStart: _claimedStart, claimedEnd: _claimedEnd, shift: _shift,
            appliedStart: _lineRange.start, appliedEnd: _lineRange.end,
            oldFirstLine: String(_tLines[_lineRange.start - 1] || '').trim().slice(0, 60),
            oldLineCount: _oldLineCount, newLineCount: _newLineCount,
            // ★v189 命中区间摘录（IDE diff 视图）：被替换的原文±1行上下文带行号——AI 核对改对了没有
            excerpt: _buildEditExcerpt(_tLines, _lineRange.start - 2, _lineRange.end),
            shiftEnd: _lineRange.end, shiftDelta: _newLineCount - _oldLineCount
          } };
        }
        // ★行号定位 + delete：直接按行号删除
        if (action === 'delete' && _lineRange) {
          const _tLines = _t.split(/\r?\n/);
          if (_lineRange.end > _tLines.length) return _rangeErr(_tLines);
          const _before = _tLines.slice(0, _lineRange.start - 1).join('\n');
          const _after = _tLines.slice(_lineRange.end).join('\n');
          const _result = (_before && _after) ? _before + '\n' + _after : (_before || _after || '');
          const _oldLineCount = _lineRange.end - _lineRange.start + 1;
          return { ok: true, content: _result, range: {
            located: 'lines', verb: '删除',
            claimedStart: _claimedStart, claimedEnd: _claimedEnd, shift: _shift,
            appliedStart: _lineRange.start, appliedEnd: _lineRange.end,
            oldFirstLine: String(_tLines[_lineRange.start - 1] || '').trim().slice(0, 60),
            oldLineCount: _oldLineCount, newLineCount: 0,
            // ★v189 被删区间摘录（IDE diff 视图）：删之前那几行±1行上下文，AI 核对删对了没有
            excerpt: _buildEditExcerpt(_tLines, _lineRange.start - 2, _lineRange.end),
            shiftEnd: _lineRange.end, shiftDelta: -_oldLineCount
          } };
        }
        // ★v188 行号定位 + insert/insert_before：_lines: N → insert=插到第N行之后 / insert_before=插到第N行之前
        //   （大改动从此彻底告别"锚点未命中"——增删改查四种操作全部支持行号定位）
        if ((action === 'insert' || action === 'insert_before') && _lineRange) {
          const _tLines = _t.split(/\r?\n/);
          if (_lineRange.start > _tLines.length) return _rangeErr(_tLines);
          const _newCode = _bRest.replace(/^[\r\n]+/, '').replace(/\s+$/, '');
          if (!_newCode.trim()) {
            return { ok: false, error: '失败——要插入的新代码为空（_lines: 行下面直接写新代码）' };
          }
          const _newLineCount = _newCode.split(/\r?\n/).length;
          let _result, _anchorLineIdx;
          if (action === 'insert') {
            // 插到第N行之后：保留第1..N行，再接新代码，再接第N+1行起
            const _before = _tLines.slice(0, _lineRange.start).join('\n');
            const _after = _tLines.slice(_lineRange.start).join('\n');
            _result = (_before ? _before + '\n' : '') + _newCode + (_after ? '\n' + _after : '');
            _anchorLineIdx = _lineRange.start - 1;
          } else {
            // 插到第N行之前：保留第1..N-1行，再接新代码，再接第N行起
            const _before = _tLines.slice(0, _lineRange.start - 1).join('\n');
            const _after = _tLines.slice(_lineRange.start - 1).join('\n');
            _result = (_before ? _before + '\n' : '') + _newCode + (_after ? '\n' + _after : '');
            _anchorLineIdx = _lineRange.start - 1;
          }
          return { ok: true, content: _result, range: {
            located: 'lines', verb: action === 'insert' ? '插入（第' + _lineRange.start + '行之后）' : '插入（第' + _lineRange.start + '行之前）',
            claimedStart: _claimedStart, claimedEnd: _claimedStart, shift: _shift,
            appliedStart: _lineRange.start, appliedEnd: _lineRange.start,
            oldFirstLine: String(_tLines[_anchorLineIdx] || '').trim().slice(0, 60), // 定位行原文（核对用）
            oldLineCount: 0, newLineCount: _newLineCount,
            // ★v189 插入点摘录（IDE diff 视图）：定位行±2行——AI 核对插对了位置
            excerpt: _buildEditExcerpt(_tLines, Math.max(0, _anchorLineIdx - 2), Math.min(_tLines.length - 1, _anchorLineIdx + 2)),
            // insert：第N行之后插入 → 后面的行整体下移；insert_before：第N行起整体下移
            shiftEnd: action === 'insert' ? _lineRange.start : _lineRange.start - 1,
            shiftDelta: _newLineCount
          } };
        }
      }
    }
    // ★v187.4.1 修复：分隔行匹配兼容两种情况——
    //   ① 有旧代码段：旧代码段\n---\n新代码段 → 找 \n---\n
    //   ② 无旧代码段（行号定位时直接跟新代码）：---\n新代码段 → 找开头的 ---\n
    var _sep = -1;
    const _bodyMainRaw = _bRest !== undefined ? _bRest : _b;
    if (_bodyMainRaw.indexOf('\n---\n') >= 0) {
      _sep = _bodyMainRaw.indexOf('\n---\n');
    } else if (/^---\n/.test(_bodyMainRaw)) {
      // 行号定位时直接跟新代码（没有旧代码段）：---\n 开头
      _sep = 0;
    }
    let _find = null, _newCode = '';
    if (action === 'replace' || action === 'insert' || action === 'insert_before') {
      if (_sep < 0) return { ok: false, error: '失败——缺少 --- 分隔行（正确格式：旧代码段/锚点段原文，空一行写 ---，再写新代码段）' };
      const _bodyMain = _bRest !== undefined ? _bRest : _b;
      if (_sep === 0) {
        // 行号定位直接跟新代码：没有旧代码段
        _find = '';
        _newCode = _bodyMain.slice(4).replace(/^[\r\n]+/, '').replace(/\s+$/, ''); // 去掉 ---\n
      } else {
        _find = _bodyMain.slice(0, _sep).trim();
        // ★新代码段保留首行缩进（只剥首部换行与尾部空白）——AI 写什么缩进就存什么缩进，IDE 式原样应用
        _newCode = _bodyMain.slice(_sep + 5).replace(/^[\r\n]+/, '').replace(/\s+$/, '');
      }
      if (!_find) return { ok: false, error: '失败——旧代码段/锚点段为空（行号定位时 _lines: 行下面直接跟 --- 即可，不需要写旧代码段）' };
      if (action !== 'replace' && !_newCode) return { ok: false, error: '失败——要插入的新代码段为空' };
    } else if (action === 'delete') {
      const _bodyMain = _bRest !== undefined ? _bRest : _b;
      _find = (_sep >= 0 && _sep > 0 ? _bodyMain.slice(0, _sep) : _bodyMain).trim();
      if (!_find) return { ok: false, error: '失败——要删除的代码段为空' };
    } else if (action === 'append') {
      // ★v188 修复：append 误带 `_lines:` 行时剥离该行，不再把指令文本拼进代码
      let _appendBody = _b;
      if (_linesMatch) _appendBody = _b.slice(_linesMatch[0].length).replace(/^[\r\n]+/, '');
      if (!_appendBody.trim()) return { ok: false, error: '失败——追加内容为空' };
      const _tEnd = _t.replace(/\s+$/, '');
      const _appendedCount = _appendBody.split(/\r?\n/).length;
      return { ok: true, content: (_tEnd ? _tEnd + '\n' : '') + _appendBody, range: {
        located: 'append', verb: '追加到末尾',
        appliedStart: _tEnd ? _tEnd.split(/\r?\n/).length + 1 : 1,
        appliedEnd: (_tEnd ? _tEnd.split(/\r?\n/).length + 1 : 1) + _appendedCount - 1,
        newLineCount: _appendedCount,
        shiftEnd: 1e9, shiftDelta: 0 // 追加只影响末尾，不会造成行号漂移
      } };
    } else {
      return { ok: false, error: '失败——未知 _action: ' + action };
    }
    // ★五级鲁棒匹配（精确 → 剥行号前缀 → 空白归一化 → 空行不敏感 → 首末行锚点降级）
    //   仅插入类（insert/insert_before）启用末级降级——replace/delete 必须整段真实命中，防止错改错删
    const _match = _robustFindCodeSegment(_t, _find, {
      lineAnchorFallback: (action === 'insert' || action === 'insert_before')
    });
    if (!_match) {
      // ★v185 失败诊断：数一数锚点/旧段首行在原文出现几处，给 AI 可操作的修正指引（而不是笼统"不一致"让它继续瞎猜）
      const _flRaw = _find.split(/\r?\n/).map(function(l) { return l.trim(); }).filter(Boolean);
      const _fl = _flRaw[0] || '';
      const _flN = _fl ? _t.split(/\r?\n/).filter(function(l) { return l.trim() === _fl; }).length : 0;
      let _hint;
      if (!_fl) {
        _hint = '锚点段为空';
      } else if (_flN === 0) {
        // ★v187.1 智能候选搜索：锚点不存在时，自动在源码中找最接近的注释行/函数行，帮AI快速定位
        // 解决"AI凭记忆编造注释行"的痛点——不再只说"你编错了"，而是直接给候选行
        const _tAllLines = _t.split(/\r?\n/);
        const _candidates = [];
        // 提取AI锚点的关键词：去掉注释符号、提取2-4字的核心词
        const _anchorClean = _fl.replace(/^\/\/+\s*/, '').replace(/^\/\*+\s*/, '').replace(/\s*[\*\/]+$/, '').trim();
        // 拆成关键词组（按空格/标点/常见分隔符拆）
        const _keywords = _anchorClean.split(/[\s,，、：:；;\/\-\_]+/).filter(function(k) { return k.length >= 2; });
        if (_keywords.length > 0) {
          // 在源码中搜索包含任一关键词的注释行或函数定义行
          for (let _li = 0; _li < _tAllLines.length; _li++) {
            const _line = _tAllLines[_li].trim();
            // 只看注释行和函数定义行（缩小搜索范围）
            const _isComment = /^(\/\/|\/\*|\*|#)/.test(_line);
            const _isFuncDef = /function\s+\w+|=>\s*\{|\.on\(|addEventListener/.test(_line);
            if (!_isComment && !_isFuncDef) continue;
            // 计算匹配关键词数
            let _matchCount = 0;
            for (let _ki = 0; _ki < _keywords.length; _ki++) {
              if (_line.indexOf(_keywords[_ki]) >= 0) _matchCount++;
            }
            if (_matchCount >= 1) {
              _candidates.push({ line: _li + 1, text: _line.slice(0, 60), score: _matchCount });
            }
          }
          // 按匹配分数排序，取前5个
          _candidates.sort(function(a, b) { return b.score - a.score; });
        }
        let _candidateHint = '';
        if (_candidates.length > 0) {
          _candidateHint = '\n  📋 源码中最接近的候选行（请从这些行里选正确的锚点，逐字复制）：\n' +
            _candidates.slice(0, 5).map(function(c) {
              return '     ' + c.line + ': ' + c.text;
            }).join('\n');
          // ★v189 附第一候选附近源码（solo agent 看真实代码再修——不用等下一轮注入，这里直接给）
          try {
            const _c0 = _candidates[0].line - 1;
            const _ex = _buildEditExcerpt(_tAllLines, Math.max(0, _c0 - 5), Math.min(_tAllLines.length - 1, _c0 + 5), 11);
            if (_ex) _candidateHint += '\n  📄 候选第 ' + _candidates[0].line + ' 行附近源码（从这里逐字复制锚点）：\n  ' + _ex.replace(/\n/g, '\n  ');
          } catch (_) {}
        }
        _hint = '锚点段首行「' + _fl.slice(0, 50) + '」在原文中不存在（你在凭记忆编锚点）——必须从上方带行号源码里逐字复制连续 2~5 行特征段（含函数名/注释），只去掉"行号: "前缀、保留缩进与空行' + _candidateHint +
          '\n  💡【建议改用 find/replace】不要凭记忆写旧代码段——从带行号源码逐字复制 2~5 行原文放进 find:，replace: 写新代码（行号仅用于阅读）。';
      } else if (_flN === 1) {
        // ★v187.2 首行唯一但整段没对上：自动找出第几行开始对不上，给AI精确反馈
        const _tAllLines = _t.split(/\r?\n/);
        const _flIdx = _tAllLines.findIndex(function(l) { return l.trim() === _fl; });
        if (_flIdx >= 0) {
          let _mismatchLine = -1;
          let _aiLine = '', _srcLine = '';
          for (let _j = 0; _j < _flRaw.length && _flIdx + _j < _tAllLines.length; _j++) {
            if (_tAllLines[_flIdx + _j].trim() !== _flRaw[_j].trim()) {
              _mismatchLine = _j + 1; // 第几行对不上（1-based）
              _aiLine = _flRaw[_j].slice(0, 50);
              _srcLine = _tAllLines[_flIdx + _j].trim().slice(0, 50);
              break;
            }
          }
          if (_mismatchLine > 0) {
            // ★v187.5 自动计算行号范围，建议AI用行号定位
            const _lineStart = _flIdx + 1; // 1-based
            const _lineEnd = _flIdx + _flRaw.length; // 按AI写的行数估算
            // ★v189 附定位点附近源码（AI 直接从这里复制正确锚点，不用等下一轮注入）
            let _srcCtx = '';
            try {
              const _ex2 = _buildEditExcerpt(_tAllLines, Math.max(0, _flIdx - 3), Math.min(_tAllLines.length - 1, _flIdx + _flRaw.length + 3), 14);
              if (_ex2) _srcCtx = '\n  📄 第 ' + (_flIdx + 1) + ' 行附近实际源码（逐字复制这里当锚点）：\n  ' + _ex2.replace(/\n/g, '\n  ');
            } catch (_) {}
            _hint = '锚点段首行在原文出现 1 处、但第 ' + _mismatchLine + ' 行对不上：\n' +
              '  ❌ 你写的：' + _aiLine + '\n' +
              '  ✅ 源码实际：' + _srcLine + '\n' +
              '——请从带行号源码逐字复制连续段（不要改写、不要省略空行）' + _srcCtx +
              '\n  💡【建议改用 find/replace】不要逐字复制整段——复制连续 2~5 行特征段进 find:（可加 before/after 消歧），replace: 写新代码。';
          } else {
            let _srcCtx2 = '';
            try {
              const _ex3 = _buildEditExcerpt(_tAllLines, Math.max(0, _flIdx - 3), Math.min(_tAllLines.length - 1, _flIdx + _flRaw.length + 3), 14);
              if (_ex3) _srcCtx2 = '\n  📄 第 ' + (_flIdx + 1) + ' 行附近实际源码（逐字复制这里当锚点）：\n  ' + _ex3.replace(/\n/g, '\n  ');
            } catch (_) {}
            _hint = '锚点段首行在原文出现 1 处、但整段没对上（可能丢了空行或缩进差异）——请从带行号源码逐字复制更长的连续段' + _srcCtx2 +
              '\n  💡【建议改用 find/replace】把这段原文逐字放进 find:，replace: 写新代码；不唯一就加 before/after 或 occurrence。';
          }
        } else {
          _hint = '锚点段首行在原文出现 1 处、但整段没对上（中间行抄写有出入或丢了空行）——请从带行号源码逐字复制更长的连续段（不要改写、不要省略空行）' +
            '\n  💡【建议改用 find/replace】从带行号源码复制要替换的原文段进 find:（2~5 行），replace: 写新代码。';
        }
      } else {
        // ★v187.2 首行多处出现：自动找最接近的位置，精确指出哪一行对不上
        const _tAllLines = _t.split(/\r?\n/);
        const _allFlIdx = [];
        for (let _li = 0; _li < _tAllLines.length; _li++) {
          if (_tAllLines[_li].trim() === _fl) _allFlIdx.push(_li);
        }
        // 在每个首行出现位置，计算能连续匹配多少行
        let _bestIdx = -1, _bestScore = 0, _bestMismatchLine = -1, _bestAiLine = '', _bestSrcLine = '';
        for (let _ci = 0; _ci < _allFlIdx.length; _ci++) {
          const _startIdx = _allFlIdx[_ci];
          let _score = 0;
          let _misLine = -1, _misAi = '', _misSrc = '';
          for (let _j = 0; _j < _flRaw.length && _startIdx + _j < _tAllLines.length; _j++) {
            if (_tAllLines[_startIdx + _j].trim() === _flRaw[_j].trim()) {
              _score++;
            } else {
              _misLine = _j + 1;
              _misAi = _flRaw[_j].slice(0, 50);
              _misSrc = _tAllLines[_startIdx + _j].trim().slice(0, 50);
              break;
            }
          }
          if (_score > _bestScore) {
            _bestScore = _score;
            _bestIdx = _startIdx;
            _bestMismatchLine = _misLine;
            _bestAiLine = _misAi;
            _bestSrcLine = _misSrc;
          }
        }
        if (_bestIdx >= 0 && _bestScore >= 2) {
          // 找到了较接近的位置，但中间有一行对不上
          // ★v187.6 自动计算行号范围，建议改用行号定位
          const _lineStart = _bestIdx + 1; // 1-based
          const _lineEnd = _bestIdx + _flRaw.length; // 按AI写的行数估算
          // ★v189 附最接近位置附近源码（AI 直接从这里复制正确锚点）
          let _srcCtx3 = '';
          try {
            const _ex4 = _buildEditExcerpt(_tAllLines, Math.max(0, _bestIdx - 3), Math.min(_tAllLines.length - 1, _bestIdx + _flRaw.length + 3), 14);
            if (_ex4) _srcCtx3 = '\n  📄 第 ' + (_bestIdx + 1) + ' 行附近实际源码（逐字复制这里当锚点）：\n  ' + _ex4.replace(/\n/g, '\n  ');
          } catch (_) {}
          _hint = '锚点段首行在原文出现 ' + _flN + ' 处，最接近的是第 ' + (_bestIdx + 1) + ' 行（前 ' + _bestScore + ' 行匹配上了），但第 ' + _bestMismatchLine + ' 行对不上：\n' +
            '  ❌ 你写的：' + _bestAiLine + '\n' +
            '  ✅ 源码实际：' + _bestSrcLine + '\n' +
            '——请以第 ' + (_bestIdx + 1) + ' 行为锚点起点，逐字复制后面的正确代码段（不要凭记忆改写）' + _srcCtx3 +
            '\n  💡【建议改用 find/replace】复制连续 2~5 行原文进 find:（可加 before/after），replace: 写新代码。';
        } else {
          // 所有位置都对不上（可能首行是泛用行，后面内容全错）
          // 增强智能候选搜索：不仅搜首行关键词，还要搜锚点段中最独特的行
          const _uniqueLines = _flRaw.filter(function(l) {
            const t = l.trim();
            return t.length > 8 && !/^[\{\}\)\(\]\[\:\;]+$/.test(t) && !/^(if|else|for|while|function|return|const|let|var)\s/.test(t);
          }).slice(0, 3);
          let _extraCandidates = '';
          if (_uniqueLines.length > 0) {
            const _uniqueKeywords = [];
            _uniqueLines.forEach(function(l) {
              const clean = l.replace(/^\/\/+\s*/, '').replace(/^\/\*+\s*/, '').trim();
              clean.split(/[\s,，、：:；;\/\-\_\(\)\[\]\{\}]+/).filter(function(k) { return k.length >= 2; }).forEach(function(k) {
                if (_uniqueKeywords.indexOf(k) < 0) _uniqueKeywords.push(k);
              });
            });
            if (_uniqueKeywords.length > 0) {
              const _uc = [];
              for (let _li = 0; _li < _tAllLines.length; _li++) {
                const _line = _tAllLines[_li].trim();
                let _mc = 0;
                for (let _ki = 0; _ki < _uniqueKeywords.length; _ki++) {
                  if (_line.indexOf(_uniqueKeywords[_ki]) >= 0) _mc++;
                }
                if (_mc >= 2) _uc.push({ line: _li + 1, text: _line.slice(0, 60), score: _mc });
              }
              _uc.sort(function(a, b) { return b.score - a.score; });
              if (_uc.length > 0) {
                _extraCandidates = '\n  📋 源码中包含锚点段特征词的候选位置：\n' +
                  _uc.slice(0, 3).map(function(c) { return '     ' + c.line + ': ' + c.text; }).join('\n');
              }
            }
          }
          _hint = '锚点段首行「' + _fl.slice(0, 40) + '」在原文出现 ' + _flN + ' 处，且所有位置的后续内容都对不上（不是泛用行歧义，而是你锚点段中间的内容有编造/改写）——请改用含函数名/独特注释的连续 2~5 行特征段当锚点，逐字从源码复制' + _extraCandidates;
          // ★v189 兜底附最接近位置附近源码：哪怕只匹配上首行（score≥1），也把该位置源码给 AI——
          //   "首行命中、第二行就抄错"是最常见失败形态，附上真实代码 AI 直接照抄即可修复
          if (_bestIdx >= 0 && _bestScore >= 1) {
            try {
              const _ex5 = _buildEditExcerpt(_tAllLines, Math.max(0, _bestIdx - 3), Math.min(_tAllLines.length - 1, _bestIdx + _flRaw.length + 3), 14);
              if (_ex5) _hint += '\n  📄 最接近的位置是第 ' + (_bestIdx + 1) + ' 行，附近实际源码（逐字复制这里当锚点）：\n  ' + _ex5.replace(/\n/g, '\n  ');
            } catch (_) {}
          }
        }
      }
      return { ok: false, error: '未命中——' + _hint };
    }
    const _hit = _match.hit;
    if (_match.fuzzy === 'smart') { try { _EDIT_METRICS.fuzzy++; } catch (_mF) {} }
    // ★★ v197 harness str_replace_editor 唯一匹配移植：
    //   默认 replace_all=false——old_string 命中多处时【拒绝执行，不猜第一个】，
    //   反馈要求带更多上下文或改用 _lines 行号定位；块内显式 `_replace_all: 1` 才允许全部替换。
    const _hitIdx0 = _t.indexOf(_hit);
    const _occurrences = _hitIdx0 >= 0 ? _t.split(_hit).length - 1 : 1;
    const _allowAll = editOpts && editOpts.replaceAll;
    if (_occurrences > 1 && !_allowAll) {
      return {
        ok: false,
        error: '失败——旧代码段在原文出现 ' + _occurrences + ' 处，不唯一（harness str_replace_editor 同款：默认拒绝，不猜第一个）。请选其一：' +
          '① 带上更多上下文让片段唯一；② 改用 `_lines: 行号` 精确指定位置（100%）；③ 块内显式加 `_replace_all: 1` 允许全部替换' +
          (_match.hint ? '。\n  ' + _match.hint : '')
      };
    }
    const _hitStartLine = _hitIdx0 >= 0 ? _t.slice(0, _hitIdx0).split(/\r?\n/).length : 0;
    const _hitLineCount = String(_hit).split(/\r?\n/).length;
    const _hitFirstLine = (String(_hit).split(/\r?\n/)[0] || '').trim().slice(0, 60);
    // ★v189 模糊命标记透传：⑤级智能模糊匹配（相似≠相同）命中时回显必须警告 AI 核对
    const _hitFuzzy = _match.fuzzy || null;
    if (action === 'replace') {
      const _newLineCount = _newCode ? _newCode.split(/\r?\n/).length : 0;
      return { ok: true, content: _t.split(_hit).join(_newCode), range: {
        located: 'anchor', verb: '替换',
        hitStart: _hitStartLine, hitLineCount: _hitLineCount, occurrences: _occurrences,
        oldFirstLine: _hitFirstLine, fuzzy: _hitFuzzy,
        oldLineCount: _hitLineCount, newLineCount: _newLineCount,
        // 多处出现时 replace-all 改了多处，位置不可预测 → 不登记漂移（回显警告AI下轮改用行号定位）
        shiftEnd: _occurrences === 1 ? _hitStartLine + _hitLineCount - 1 : null,
        shiftDelta: _occurrences === 1 ? _newLineCount - _hitLineCount : 0
      } };
    }
    // ★整行边界定位：查找段被 trim 后常是"行中间命中的子串"——扩到所在整行再操作，
    //   删除不留缩进残渣、插入独立成行（像 IDE 的整行删/整行插）
    const _hi = _hitIdx0;
    const _end = _hi + _hit.length;
    if (action === 'delete') {
      let _ls = _hi;
      while (_ls > 0 && _t.charAt(_ls - 1) !== '\n') _ls--;
      let _le = _end;
      while (_le < _t.length && _t.charAt(_le) !== '\n') _le++;
      if (_le < _t.length) _le++; // 连同行尾换行一起删
      const _t2 = _t.slice(0, _ls) + _t.slice(_le);
      const _t2Collapsed = _t2.replace(/\n{3,}/g, '\n\n');
      const _delStartLine = _t.slice(0, _ls).split(/\r?\n/).length;
      // 漂移按"删除后真实行数差"登记（含连续空行压缩带来的额外变化，绝对精确）
      const _realDelta = _t2Collapsed.split(/\r?\n/).length - _t.split(/\r?\n/).length;
      return { ok: true, content: _t2Collapsed, range: {
        located: 'anchor', verb: '删除',
        hitStart: _hitStartLine, hitLineCount: _hitLineCount, occurrences: _occurrences,
        oldFirstLine: _hitFirstLine, fuzzy: _hitFuzzy,
        appliedStart: _delStartLine, appliedEnd: _delStartLine + (_t.slice(_ls, _le).split(/\r?\n/).length - 1) - 1,
        oldLineCount: _t.slice(_ls, _le).split(/\r?\n/).length - 1, newLineCount: 0,
        shiftEnd: _delStartLine + (_t.slice(_ls, _le).split(/\r?\n/).length - 1) - 1,
        shiftDelta: _realDelta
      } };
    }
    if (action === 'insert_before') {
      // 插到锚点所在行之前（新代码独立成行）
      let _ls = _hi;
      while (_ls > 0 && _t.charAt(_ls - 1) !== '\n') _ls--;
      const _newLineCount = _newCode ? _newCode.split(/\r?\n/).length : 0;
      return { ok: true, content: _t.slice(0, _ls) + _newCode + '\n' + _t.slice(_ls), range: {
        located: 'anchor', verb: '插入（锚点段之前）',
        hitStart: _hitStartLine, hitLineCount: _hitLineCount, occurrences: _occurrences,
        oldFirstLine: _hitFirstLine, fuzzy: _hitFuzzy,
        appliedStart: _hitStartLine, newLineCount: _newLineCount,
        shiftEnd: _hitStartLine - 1, shiftDelta: _newLineCount
      } };
    }
    // insert：插到锚点所在行之后
    let _le = _end;
    while (_le < _t.length && _t.charAt(_le) !== '\n') _le++;
    const _insNewCount = _newCode ? _newCode.split(/\r?\n/).length : 0;
    return { ok: true, content: _t.slice(0, _le) + '\n' + _newCode + _t.slice(_le), range: {
      located: 'anchor', verb: '插入（锚点段之后）',
      hitStart: _hitStartLine, hitLineCount: _hitLineCount, occurrences: _occurrences,
      oldFirstLine: _hitFirstLine, fuzzy: _hitFuzzy,
      appliedStart: _hitStartLine + _hitLineCount, newLineCount: _insNewCount,
      shiftEnd: _hitStartLine + _hitLineCount - 1, shiftDelta: _insNewCount
    } };
  }

