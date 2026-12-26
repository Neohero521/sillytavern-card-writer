


  // ===== 行相似度函数（★v187.3 智能模糊匹配用）：计算两行的相似程度（0-1）=====
  export function _lineSimilarity(a, b) {
    if (!a || !b) return 0;
    const _a = a.trim(), _b = b.trim();
    if (!_a || !_b) return 0.3; // 空行给中性分
    if (_a === _b) return 1.0;
    // 包含关系
    if (_a.indexOf(_b) >= 0 || _b.indexOf(_a) >= 0) return 0.85;
    // 关键词重叠（按非字母数字字符拆分）
    const _splitRe = /[^a-zA-Z0-9_\u4e00-\u9fa5]+/;
    const _aWords = _a.split(_splitRe).filter(function(w) { return w.length >= 2; });
    const _bWords = _b.split(_splitRe).filter(function(w) { return w.length >= 2; });
    if (_aWords.length === 0 || _bWords.length === 0) return 0;
    let _overlap = 0;
    for (let i = 0; i < _aWords.length; i++) {
      if (_bWords.indexOf(_aWords[i]) >= 0) _overlap++;
    }
    const _union = Math.max(_aWords.length, _bWords.length);
    return _overlap / _union;
  }



  // ===== 行级编辑鲁棒匹配（IDE式）：六级降级定位旧代码段 =====
  // 返回 { hit: 实际匹配到的原文段, fuzzy?: 'blankSkip'|'lineAnchor'|'smart' } 或 null
  // ① 精确匹配 ② 剥离"行号: "前缀后匹配（AI从带行号源码抄写时常见） ③ 逐行trim后连续窗口匹配（容忍缩进差异）
  // ④ 空行不敏感窗口匹配（AI抄段时丢了中间空行）
  // ⑤ 智能模糊匹配（★v187.3：像IDE智能查找一样，计算每行相似度，滑动窗口找最接近的位置）
  // ⑥ 首/末行锚点降级（仅插入类 action 开启——整段对不上时按首行→末行定位插入点）
  export function _robustFindCodeSegment(target, find, opts) {
    if (!target || !find) return null;
    const _t = String(target);
    const _f = String(find).trim();
    if (!_f) return null;
    const _tLines = _t.split(/\r?\n/);
    const _fLinesPre = _f.split(/\r?\n/).map(function(l) { return l.trim(); }).filter(function(l) { return l.length > 0; });
    // ① 精确（多行段直接子串命中；★v185 单行保护：单行锚点必须"整行唯一命中"——
    //   行中子串（如 `}` 命中 CSS 行 `position: fixed; }` 中间）会插错位置，多处整行出现会歧义错插，都拒绝）
    const _hitSub = _t.indexOf(_f);
    if (_hitSub >= 0 && _fLinesPre.length !== 1) return { hit: _f };
    if (_hitSub >= 0 && _fLinesPre.length === 1) {
      const _flh = [];
      for (let i = 0; i < _tLines.length; i++) if (_tLines[i].trim() === _fLinesPre[0]) _flh.push(i);
      if (_flh.length === 1) return { hit: _tLines[_flh[0]] }; // 返回整行原文（含缩进）——防止 replace 把行中子串全替换
      if (_flh.length > 1) return null; // 单行多处整行出现（如 `}`）——歧义拒绝，逼 AI 换特征段
      // 整行命中 0 = 命中的是行中子串 → 继续降级（③④⑤ 用整行比较，通常最终 null）
    }
    // ② 剥行号前缀（如 "  123: code" → "code"；兼容 123→/123｜/123| 变体）
    const _stripLineNo = function(s) {
      return s.split(/\r?\n/).map(function(l) {
        return l.replace(/^[ \t]*\d{1,5}[::｜|→]?[ \t]/, '').replace(/^[ \t]*\d{1,5}[::｜|→]?[ \t]?$/, '');
      }).join('\n');
    };
    const _f2 = _stripLineNo(_f);
    // ★v185 单行锚点不在这里直接子串 return（行中命中会错位）——交给下方③的整行比较处理
    if (_f2 !== _f && _f2.trim() && _t.indexOf(_f2) >= 0 && _f2.split(/\r?\n/).filter(function(l) { return l.trim(); }).length !== 1) return { hit: _f2 };
    const _fSrc = (_f2 !== _f && _f2.trim()) ? _f2 : _f;
    const _fLines = _fSrc.split(/\r?\n/).map(function(l) { return l.trim(); }).filter(function(l) { return l.length > 0; });
    if (_fLines.length > 0) {
      // ★v185 单行锚点歧义保护：整行出现多处 → 拒绝（防插错/删错位置），多行段不受影响
      if (_fLines.length === 1) {
        let _cnt1 = 0;
        for (let i = 0; i < _tLines.length; i++) if (_tLines[i].trim() === _fLines[0]) _cnt1++;
        if (_cnt1 > 1) return null;
      }
      // ③ 逐行trim后的严格连续窗口（容忍缩进差异，不容忍空行增减）
      for (let i = 0; i + _fLines.length <= _tLines.length; i++) {
        let ok = true;
        for (let j = 0; j < _fLines.length; j++) {
          if (_tLines[i + j].trim() !== _fLines[j]) { ok = false; break; }
        }
        if (ok) {
          const _rawHit = _tLines.slice(i, i + _fLines.length).join('\n');
          return { hit: _rawHit, normalized: true };
        }
      }
      // ④ 空行不敏感：原文里的空行跳过、不消耗锚点行——AI 抄段丢了中间空行也能对上
      for (let i = 0; i < _tLines.length; i++) {
        let j = 0, k = i;
        while (j < _fLines.length && k < _tLines.length) {
          const _tl = _tLines[k].trim();
          if (!_tl) { k++; continue; }
          if (_tl !== _fLines[j]) break;
          j++; k++;
        }
        if (j === _fLines.length) {
          return { hit: _tLines.slice(i, k).join('\n'), normalized: true, fuzzy: 'blankSkip' };
        }
      }
      // ⑤ 智能模糊匹配（★v187.3：像IDE智能查找一样，找最接近的位置）
      // 滑动窗口计算每行相似度总分，选最高的位置；首末行必须有最低相似度保护
      if (_fLines.length >= 3) { // 至少3行才用模糊匹配（太短的段风险高）
        let _bestScore = 0, _bestIdx = -1, _secondScore = 0;
        for (let i = 0; i + _fLines.length <= _tLines.length; i++) {
          let _total = 0;
          for (let j = 0; j < _fLines.length; j++) {
            _total += _lineSimilarity(_tLines[i + j], _fLines[j]);
          }
          const _avg = _total / _fLines.length;
          // 首行和末行的相似度（防止定位错位置）
          const _firstSim = _lineSimilarity(_tLines[i], _fLines[0]);
          const _lastSim = _lineSimilarity(_tLines[i + _fLines.length - 1], _fLines[_fLines.length - 1]);
          // 安全门槛：平均分 >= 0.6，首行 >= 0.3，末行 >= 0.3
          if (_avg >= 0.6 && _firstSim >= 0.3 && _lastSim >= 0.3) {
            if (_total > _bestScore) { _secondScore = _bestScore; _bestScore = _total; _bestIdx = i; }
            else if (_total > _secondScore) { _secondScore = _total; }
          }
        }
        if (_bestIdx >= 0) {
          // ★v320 模糊匹配安全线：平均分 ≥0.85 且与次佳差 ≥0.15 才采用——宁可不命中也不猜错位置
          const _avgBest = _bestScore / _fLines.length;
          const _avgSecond = _secondScore / _fLines.length;
          if (_avgBest >= 0.85 && (_avgBest - _avgSecond) >= 0.15) {
            const _rawHit = _tLines.slice(_bestIdx, _bestIdx + _fLines.length).join('\n');
            return { hit: _rawHit, normalized: true, fuzzy: 'smart' };
          }
        }
      }
    }
    // ⑥ 首/末行锚点降级（仅插入类）：整段对不上时，用首行（或末行）在原文定位插入点
    if (opts && opts.lineAnchorFallback && _fLines.length >= 1) {
      const first = _fLines[0];
      const last = _fLines[_fLines.length - 1];
      const _hitsOf = function(line) {
        const out = [];
        for (let i = 0; i < _tLines.length; i++) if (_tLines[i].trim() === line) out.push(i);
        return out;
      };
      // 首行唯一命中 → 从该行起按④规则吃锚点前缀（吃多少算多少），插入点=吃到的末行之后
      let _hitIdx = -1;
      let cand = _hitsOf(first);
      if (cand.length === 1) {
        _hitIdx = cand[0];
      } else if (cand.length > 1 && last !== first) {
        // 首行多处出现 → 用末行在候选附近（±段长×2+8行）确认唯一位置
        const _win = _fLines.length * 2 + 8;
        for (let ci = 0; ci < cand.length && _hitIdx < 0; ci++) {
          const c = cand[ci];
          for (let d = c + 1; d <= Math.min(c + _win, _tLines.length - 1); d++) {
            if (_tLines[d].trim() === last) { _hitIdx = c; break; }
          }
        }
      }
      if (_hitIdx < 0 && last !== first) {
        // 首行没戏 → 末行唯一命中也可定位
        cand = _hitsOf(last);
        if (cand.length === 1) {
          return { hit: _tLines[cand[0]], normalized: true, fuzzy: 'lineAnchor' };
        }
      }
      if (_hitIdx >= 0) {
        let j = 0, k = _hitIdx;
        while (j < _fLines.length && k < _tLines.length) {
          const _tl = _tLines[k].trim();
          if (!_tl) { k++; continue; }
          if (_tl !== _fLines[j]) break;
          j++; k++;
        }
        return { hit: _tLines.slice(_hitIdx, k).join('\n'), normalized: true, fuzzy: 'lineAnchor' };
      }
    }
    return null;
  }

