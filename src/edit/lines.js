import { _bracketDelta, _buildEditExcerpt, _buildEditHunkDiff, _locateJsSyntaxError, _rollbackGuard } from './js-fix.js';
import { _EDIT_METRICS, _editMetricsSummary } from './metrics.js';
import { _applyCodeSegmentEdit } from './segment.js';
import { _applyStructuredEdit, _editJournalPush, _hash8, _parseEditSpec } from './structured.js';
import { _hCheckVersion, _hObserveAfterWrite, _hObservePresent, _hRequireObserved } from '../harness/observe.js';
import { _HARNESS_STATE } from '../harness/state.js';
export function _readLinesWithNumbers(content, from, to, maxOut) {
    const lines = String(content || '').split(/\r?\n/);
    const total = lines.length;
    const _max = maxOut || 60;
    let a = Math.max(1, parseInt(from, 10) || 1);
    let b = to ? Math.max(a, parseInt(to, 10)) : a + _max - 1;
    b = Math.min(total, b);
    let truncated = false;
    if (b - a + 1 > _max) { b = a + _max - 1; truncated = true; }
    // v328.8：勾选发送的资产和 read 返回都必须完整。单行不再按 500 字符截断。
    const longLineTruncated = false;
    const out = [];
    for (let i = a - 1; i <= b - 1; i++) {
      const _rawLine = String(lines[i] == null ? '' : lines[i]);
      out.push((i + 1) + ': ' + _rawLine);
    }
    return {
      text: out.join('\n'), from: a, to: b, total: total, truncated: truncated,
      // ★v197 结构化分页字段（harness read 返回 offset/limit/totalLines 同款）：
      offset: a - 1, limit: b - a + 1, totalLines: total,
      longLineTruncated: longLineTruncated
    };
  }



  // ===== ★v190 Search 工具：跨脚本/正则/世界书全局搜索（solo 的 Grep） =====
  // 返回 { kw, hits: ['⟦资产⟧ 第N行: 内容'…] }，跳过 MVU 本体 bundle.js 与系统固定正则（不浪费命中额度）。
  export function _searchCodeInCard(cd, keyword, maxHits) {
    const kw = String(keyword || '').trim();
    const _max = maxHits || 30;
    const hits = [];
    if (!kw) return { kw: '', hits: hits };
    const _scan = function(assetLabel, content) {
      if (hits.length >= _max) return;
      const lines = String(content || '').split(/\r?\n/);
      for (let i = 0; i < lines.length && hits.length < _max; i++) {
        if (lines[i].indexOf(kw) >= 0) hits.push('⟦' + assetLabel + '⟧ 第' + (i + 1) + '行: ' + String(lines[i]).trim().slice(0, 120));
      }
    };
    const thScripts = (cd && cd.extensions && cd.extensions.tavern_helper && cd.extensions.tavern_helper.scripts) || [];
    thScripts.forEach(function(s) {
      if (!s) return;
      if (s.id === '961f366d-e403-45c2-8155-3d14ec86de53' || String(s.content || '').indexOf('bundle.js') >= 0) return; // MVU本体不搜
      _scan('脚本:' + (s.name || '未命名'), s.content);
    });
    const rxScripts = (cd && cd.extensions && cd.extensions.regex_scripts) || [];
    rxScripts.forEach(function(r) {
      if (!r) return;
      if (r.id && /^(d668c8a6-fa6a-444d-a5d6-8f68b73a3c36|5bb4b588-23ca-4564-8df5-882104eff764|6fb572ae-a9ea-436d-9779-ad100f1ff7f5|bf1b7441-5cf1-426d-bd6c-911332be9923|mvu-beautify-complete|mvu-beautify-thinking|mvu-status-hide|mvu-status-bar)$/.test(r.id)) return; // 系统固定正则不搜
      const rn = r.scriptName || '未命名';
      _scan('正则:' + rn + '.findRegex', r.findRegex);
      _scan('正则:' + rn + '.replaceString', r.replaceString);
    });
    const entries = (cd && cd.character_book && cd.character_book.entries) || [];
    entries.forEach(function(e) {
      if (!e) return;
      _scan('世界书:' + (e.comment || '未命名'), e.content);
    });
    return { kw: kw, hits: hits };
  }



  // _lines: 行号定位行解析（★v188：支持单行简写 `_lines: 120`；行尾换行可有可无——
  //   applyOps/mergePartial 各路径 trim 过的 body 末尾没有换行，v187.8 会漏匹配导致误报）
  export const _LINES_RANGE_RE = /^_lines:[ \t]*(\d+)(?:[ \t]*-[ \t]*(\d+))?[ \t]*(?:\r?\n|$)/;



  // ===== 漂移账本：changeLog._lineEditShifts[assetKey] = [{ end: 原始结束行, delta: 行数变化 }] =====
  // 规则：传入编辑声称的"原始起始行 claimedStart"，累计所有 end < claimedStart 的已应用编辑的 delta。
  // 从前往后/从后往前排列编辑块都能正确对齐——AI 不再需要自己算行号偏移。
  export function _lineEditShiftFor(changeLog, assetKey, claimedStart) {
    const _list = (changeLog._lineEditShifts && changeLog._lineEditShifts[assetKey]) || [];
    let _s = 0;
    for (let i = 0; i < _list.length; i++) {
      if (_list[i].end < claimedStart) _s += _list[i].delta;
    }
    return _s;
  }

export function _recordLineEditShift(changeLog, assetKey, endLine, delta) {
    if (!delta || endLine == null || endLine >= 1e8) return; // 无漂移/末尾追加（哨兵1e9）不登记
    changeLog._lineEditShifts = changeLog._lineEditShifts || {};
    changeLog._lineEditShifts[assetKey] = changeLog._lineEditShifts[assetKey] || [];
    changeLog._lineEditShifts[assetKey].push({ end: endLine, delta: delta });
  }



  // ===== JS 语法体检：能解析返回 null，有问题返回错误信息（只检查、不阻止保存——IDE problems 面板模式）=====
  // 两级策略避免 ES module 语法造成误报：
  //   ① 原样可解析（无 import/export 的普通脚本）→ 通过；
  //   ② 剥离 import 语句、只剥 export 关键字（保留 const Schema = z.object({...}) 声明本体）后再试 → 通过；
  //   ③ 仍失败 → 报错。async 包裹支持顶层 await（酒馆脚本真实运行环境是 ES module）。
  export function _jsParsesOk(src) {
    try {
      new Function('return (async () => {\n' + src + '\n});');
      return true;
    } catch (_) {
      return false;
    }
  }

export function _checkJsLikeSyntax(code) {
    const src = String(code || '');
    if (!src.trim()) return null;
    if (_jsParsesOk(src)) return null;
    const stripped = src
      .replace(/^[ \t]*import\b[\s\S]*?(\bfrom\s*['"][^'"]*['"]\s*;?|[ \t]*;)[^\n]*$/gm, '') // 整段 import 语句（含跨行）
      .replace(/^[ \t]*import\s*['"][^'"]*['"][^\n]*$/gm, '')                              // 副作用 import
      .replace(/\bexport\s+(?=(const|let|var|function|class|async|default)\b)/g, '');     // 只剥 export 前缀
    if (_jsParsesOk(stripped)) return null;
    let _msg = '';
    try {
      new Function('return (async () => {\n' + stripped + '\n});');
    } catch (e) {
      _msg = String((e && e.message) || e);
    }
    return _msg.replace(/^Uncaught\s+/i, '').slice(0, 140);
  }



  // ===== HTML 标签配对体检（状态栏/界面 replaceString 用）：不配对返回问题描述，否则 null =====
  export function _checkHtmlTagBalance(html) {
    const s = String(html || '');
    if (!/<\s*(div|span|html|body|section)\b/i.test(s)) return null; // 不像HTML不检查
    let t = s.replace(/<!--[\s\S]*?-->/g, ''); // 去注释
    // 去 <script>/<style> 内容但保留标签本身（JS 模板串里的 <div> 等不参与计数）
    t = t.replace(/<(script|style)\b[^>]*>([\s\S]*?)<\/\1\s*>/gi, function(m, tag) {
      return '<' + tag + '></' + tag + '>';
    });
    const tags = ['div', 'span', 'p', 'a', 'ul', 'ol', 'li', 'table', 'thead', 'tbody',
      'tr', 'td', 'th', 'section', 'header', 'footer', 'template', 'svg',
      'button', 'label', 'select', 'form', 'nav', 'aside', 'main', 'article'];
    const warns = [];
    for (let i = 0; i < tags.length; i++) {
      const tag = tags[i];
      const open = (t.match(new RegExp('<\\s*' + tag + '(?=[\\s>])', 'gi')) || []).length;
      const close = (t.match(new RegExp('</\\s*' + tag + '\\s*>', 'gi')) || []).length;
      if (open !== close) warns.push('<' + tag + '> 开' + open + '/闭' + close);
    }
    return warns.length ? ('HTML标签不配对：' + warns.slice(0, 4).join('；')) : null;
  }



  // ===== 正则可编译体检：findRegex 写错（转义/括号）在保存时就发现，而不是等界面失效 =====
  export function _checkFindRegexCompile(findRegex) {
    const s = String(findRegex || '').trim();
    if (!s) return null;
    try {
      const m = s.match(/^\/([\s\S]*)\/([a-zA-Z]*)$/);
      if (m) new RegExp(m[1], m[2]);
      else new RegExp(s);
      return null;
    } catch (e) {
      return String((e && e.message) || e).slice(0, 100);
    }
  }



  // ===== 语法问题登记（同一资产同类问题去重）→ changeLog._syntaxWarnings，执行结果反馈给 AI =====
  export function _recordSyntaxWarning(changeLog, label, msg) {
    if (!msg) return;
    changeLog._syntaxWarnings = changeLog._syntaxWarnings || [];
    const _text = '⟦' + label + '⟧ ' + msg;
    if (changeLog._syntaxWarnings.indexOf(_text) < 0) changeLog._syntaxWarnings.push(_text);
  }



  // ===== 统一体检入口：kind='script' 做 JS 解析检查；kind='regex' 按 opts.field 做 HTML配对/正则编译检查 =====
  export function _syntaxCheckAfterEdit(changeLog, kind, label, oldContent, newContent, opts) {
    opts = opts || {};
    try {
      if (kind === 'script') {
        // ★v321.4 脚本 API 静态检查：iframe 脚本没有 helper 对象；parent.TavernHelper 也不稳定
        try {
          const _apiRisks = [];
          if (/\bhelper\s*\.\s*(?:getVariables|getAllVariables|eventOn|tavern_events)/.test(newContent)) _apiRisks.push('helper.xxx');
          if (/window\.parent\.TavernHelper/.test(newContent)) _apiRisks.push('window.parent.TavernHelper');
          if (/window\.parent\.Mvu/.test(newContent)) _apiRisks.push('window.parent.Mvu');
          if (_apiRisks.length) {
            _recordSyntaxWarning(changeLog, label, '脚本 API 风险：使用了 ' + _apiRisks.join('、') + '——iframe 脚本没有 helper 对象，应直接用全局 getVariables/getAllVariables/eventOn/Mvu');
          }
        } catch (_apiChkE) {}
        const _err = _checkJsLikeSyntax(newContent);
        if (_err) {
          const _oldErr = _checkJsLikeSyntax(oldContent);
          // ★v189 括号平衡诊断（IDE 式）：解析失败时先算编辑前后 {}/()/[] 净差——
          //   比"Unexpected end of input"可操作得多，直接指出"范围切掉了函数尾"还是"漏写闭合括号"
          let _brPart = '';
          try {
            const _bd = _bracketDelta(oldContent, newContent);
            const _brItems = [];
            Object.keys(_bd).forEach(function(k) {
              if (_bd[k] > 0) _brItems.push('`' + k + '` 未闭合 +' + _bd[k]);
              else if (_bd[k] < 0) _brItems.push('`' + k + '` 多余闭合 ' + _bd[k]);
            });
            if (_brItems.length) {
              _brPart = '【括号平衡诊断】本次编辑让 ' + _brItems.join('；') +
                '——常见原因：①行号范围切掉了函数/代码块的尾部或头部（扩大或缩小 _lines: 范围重试）②新代码漏写/多写了闭合括号';
            }
          } catch (_) {}
          _recordSyntaxWarning(changeLog, label, 'JS语法解析错误：' + _err +
            (_oldErr ? '（该错误在本次修改前就存在——可能不是你刚才引入的，请顺手修复）'
                     : '（很可能是你刚才的编辑引入的——下轮必须用行级编辑修复，否则脚本无法运行）') +
            (_brPart ? '。' + _brPart : '') +
            _locateJsSyntaxError(newContent));
        }
        return;
      }
      if (kind === 'regex') {
        const _f = opts.field || 'replaceString';
        if (_f === 'replaceString') {
          const _w = _checkHtmlTagBalance(newContent);
          if (_w) _recordSyntaxWarning(changeLog, label, _w + '——HTML标签不配对会导致界面渲染破碎，下轮用 _action: replace 行级编辑修复');
        } else {
          const _e = _checkFindRegexCompile(newContent);
          if (_e) _recordSyntaxWarning(changeLog, label, 'findRegex 无法编译：' + _e + '——检查转义与括号配对，下轮修复');
        }
      }
    } catch (_) {}
  }



  // ===== 统一行级编辑执行器（applyOps/mergePartial 三个编辑路径共用）：
  //   漂移查账 → _applyCodeSegmentEdit → 编辑回显 → 漂移登记 → 语法体检。
  //   kind: 'script'|'regex'；label: 反馈显示名；assetKey: 漂移账本键（脚本名/正则名+字段）。
  // ★v320 编辑后回显：给 AI 看编辑后的 ±5 行（带新行号），省一次 read
  export function _postEditView(content, start, newCount) {
    try {
      const lines = String(content || '').split(/\r?\n/);
      const s0 = parseInt(start, 10) || 1;
      const n0 = Math.max(1, parseInt(newCount, 10) || 1);
      const s = Math.max(0, s0 - 6);
      const e = Math.min(lines.length - 1, s0 + n0 + 5);
      const ex = _buildEditExcerpt(lines, s, e, 14);
      return ex ? ('\n   ✅ 编辑后（±5 行，行号为新文件行号）：\n   ' + ex.replace(/\n/g, '\n   ')) : '';
    } catch (_e) { return ''; }
  }

export function _execCodeSegmentEdit(changeLog, kind, label, assetKey, oldContent, action, body, opts) {
    opts = opts || {};
    // ★★ v197 harness fs-observation-policy + replaceIfVersion CAS 移植：
    //   #1 先读才能改：本会话从未 read/search/创建/编辑过该目标 → 拒绝编辑，提示先 read
    //      （系统提示词注入源码是"本会话已见"的天然观察源；块内 `_force: 1` 可显式跳过，作紧急逃生口）
    //   #2 版本 CAS：块内 `_version: <len>@<hash>`（read 回显时给出）校验内容未变；
    //      本回复已编辑过同一目标时跳过版本校验（行号漂移账本 + 锚点鲁棒匹配已兜底，防误拒）
    const _touchedThisReply = changeLog._editedAssets && changeLog._editedAssets.indexOf(assetKey) >= 0;
    const _bodyS = String(body || '');
    const _forceFlag = /(?:^|[\r\n])_force:[ \t]*1\b/.test(_bodyS);
    if (!_touchedThisReply && !_forceFlag) {
      // ★v197 写卡器语境适配：系统提示词每轮注入资产全文/大纲 = 该资产本会话天然"已观察"——
      //   oldContent 非空（目标真实存在且已被注入过）即登记观察，放行编辑；不存在目标由调用方前置拦截。
      if (String(oldContent || '').trim() && !_HARNESS_STATE.observed[assetKey]) {
        _hObservePresent(assetKey, oldContent);
      }
      const _reqErr = _hRequireObserved(assetKey, label);
      if (_reqErr) return { ok: false, error: _reqErr };
      const _verM = _bodyS.match(/(?:^|[\r\n])_version:[ \t]*([\w@]+)/);
      if (_verM) {
        const _verErr = _hCheckVersion(assetKey, _verM[1].trim(), label);
        if (_verErr) return { ok: false, error: _verErr };
      }
    }
    // ★v188 漂移补偿：_lines 是"原始行号"，查账本算本回复内先前编辑造成的累计偏移
    let _shift = 0;
    const _lm = _bodyS.match(_LINES_RANGE_RE);
    if (_lm) _shift = _lineEditShiftFor(changeLog, assetKey, parseInt(_lm[1], 10));
    // ★v197 编辑元数据行剥离（_force/_version/_replace_all 不进编辑内容，防污染锚点匹配）
    //   （v198 修复：元数据行在 body 末尾无结尾换行时也要剥离——正则结尾用 (?:\r?\n|$)）
    const _replaceAllFlag = /(?:^|[\r\n])_replace_all:[ \t]*1\b/.test(_bodyS);
    // ★v320.7 只剥「开头的元数据行」——不再全局删，避免 find/replace 正文里恰好含 `_replace_all: 1` 这类行被吃掉
    body = (function(_s) {
      const _ls = String(_s || '').split(/\r?\n/);
      let _i = 0;
      while (_i < _ls.length) {
        const _ln = _ls[_i];
        if (!_ln.trim()) { _i++; continue; }
        if (/^\s*_(force|version|replace_all)\s*:/.test(_ln)) { _i++; continue; }
        break;
      }
      return _ls.slice(_i).join('\n').trim();
    })(_bodyS);
    // ★v320 协议 v2：find/replace 结构化编辑优先（内容锚点 + 唯一匹配）；否则走旧版 --- 锚点/行号模式
    const _spec = (function() { try { return _parseEditSpec(body); } catch (_pe) { return null; } })();
    const _res = _spec
      ? _applyStructuredEdit(String(oldContent || ''), action, _spec, { replaceAll: _replaceAllFlag })
      : _applyCodeSegmentEdit(oldContent, action, body, { lineShift: _shift, replaceAll: _replaceAllFlag });
    try { _EDIT_METRICS.attempts++; if (_res.ok) _EDIT_METRICS.ok++; else _EDIT_METRICS.fail++; } catch (_mE) {}
    try { if (_EDIT_METRICS.attempts % 10 === 0) console.info('[写卡器·编辑统计] ' + _editMetricsSummary()); } catch (_mL) {}
    if (!_res.ok) return _res;
    // ★v190 edit-lint-rollback（Aider式安全网）：编辑会把语法从好改坏 → 自动回滚不落盘——
    //   不回显、不登记漂移、不落盘，诊断+原文走失败反馈通道（调用方 push 进 _scriptEditFailures）
    // ★v320.2 本回复首次编辑该资产 -> 存批前快照（供批次语法校验/整资产回滚）
    try {
      if (_res.ok) {
        changeLog._editSnapshots = changeLog._editSnapshots || {};
        if (!Object.prototype.hasOwnProperty.call(changeLog._editSnapshots, assetKey)) changeLog._editSnapshots[assetKey] = String(oldContent || '');
      }
    } catch (_snapE) {}
    const _rb = _rollbackGuard(changeLog, kind, label, oldContent, _res.content, opts,
      _res.range && _res.range.excerpt ? _res.range.excerpt : '');
    if (_rb) { try { _EDIT_METRICS.rollbacks++; } catch (_mR) {} return { ok: false, rolledBack: true, error: _rb.error }; }
    // ★v197 编辑成功且未回滚 → 登记观察（写即观察：本会话此目标已是最新认知）。
    //   v198 修复：必须先过 rollbackGuard——被回滚的编辑不落盘，观察记录必须保持 oldContent，
    //   否则版本戳与实际落盘内容不一致，导致后续 CAS 误判"内容变化"。
    // ★v320.2 journal：命中方式/位置/前后哈希
    try {
      const _r = _res.range || {};
      _editJournalPush({
        at: Date.now(), asset: assetKey, kind: kind, label: String(label || '').slice(0, 40), action: action,
        match: _r.located || 'unknown', line: _r.appliedStart || _r.hitStart || 0,
        fuzzy: _r.fuzzy || null,
        before: _hash8(oldContent), after: _hash8(_res.content),
        delta: (_r.newLineCount !== undefined && _r.oldLineCount !== undefined) ? (_r.newLineCount - _r.oldLineCount) : null
      });
    } catch (_jrE) {}
    _hObserveAfterWrite(assetKey, _res.content);
    if (!changeLog._editedAssets) changeLog._editedAssets = [];
    if (changeLog._editedAssets.indexOf(assetKey) < 0) changeLog._editedAssets.push(assetKey);
    // ★v188 编辑回显（IDE式 verification）：命中位置 + 原文首行 + 行数变化，AI 核对防"改错地方"
    if (_res.range) {
      const _r = _res.range;
      changeLog._appliedLineEdits = changeLog._appliedLineEdits || [];
      if (_r.located === 'lines' || _r.located === 'append') {
        let _msg = '⟦' + label + '⟧ ✅' + (_r.verb || action) + '：第' + _r.appliedStart +
          (_r.appliedEnd !== undefined && _r.appliedEnd !== _r.appliedStart ? '-' + _r.appliedEnd : '') + '行';
        if (_r.shift) {
          _msg += '（你指定的第' + _r.claimedStart + '-' + _r.claimedEnd + '行，写卡器已按本回复内先前编辑自动偏移' +
            (_r.shift > 0 ? '+' : '') + _r.shift + '——多个行号编辑都按原始行号理解，你不需要自己算偏移）';
        }
        if (_r.oldFirstLine) _msg += '；原文首行：' + _r.oldFirstLine;
        if (_r.oldLineCount !== undefined && _r.newLineCount !== undefined && _r.verb !== '追加到末尾' &&
            String(_r.verb || '').indexOf('插入') < 0) {
          _msg += '；' + _r.oldLineCount + '行→' + _r.newLineCount + '行';
        } else if (_r.newLineCount !== undefined && String(_r.verb || '').indexOf('插入') >= 0) {
          _msg += '；新增' + _r.newLineCount + '行';
        }
        // ★v189 命中区间摘录（IDE diff 视图）：即使编辑落在注入省略区，AI 也能核对改对了没有
        if (_r.excerpt) _msg += '\n   改动处原文摘录：\n   ' + _r.excerpt.replace(/\n/g, '\n   ');
        _msg += '——请核对该位置是否是你要改的地方，不对就下轮用 _lines: 行号定位纠正';
        changeLog._appliedLineEdits.push(_msg);
      } else if (_r.located === 'anchor') {
        let _msg = '⟦' + label + '⟧ ✅' + (_r.verb || action) + '：锚点命中第' + _r.hitStart + '行起的' + _r.hitLineCount +
          '行（原文首行：' + _r.oldFirstLine + '）';
        if (_r.fuzzy === 'smart') {
          _msg += '⚠️【模糊匹配】锚点与原文不完全一致，写卡器按相似度取的位置——务必核对；不对就改用 find/replace 逐字原文重发';
        } else if (_r.fuzzy) {
          _msg += '（' + (_r.fuzzy === 'blankSkip' ? '空行不敏感匹配' : '锚点行降级匹配') + '命中——请核对位置）';
        }
        if (_r.occurrences > 1) {
          _msg += '⚠️该段在全文出现' + _r.occurrences + '处' +
            (action === 'replace' ? '，已全部替换' : (action === 'delete' ? '，只删除了第一处' : '，插在第一处'));
        }
        if (action === 'replace' && _r.newLineCount !== undefined) _msg += '；' + _r.hitLineCount + '行→' + _r.newLineCount + '行';
        _msg += _postEditView(_res.content, _r.appliedStart || _r.hitStart, _r.newLineCount);
        changeLog._appliedLineEdits.push(_msg);
      } else if (_r.located === 'structured') {
        let _msg = '⟦' + label + '⟧ ✅' + (_r.verb || action) + '：find 命中第' + _r.hitStart + '行（' + _r.hitLineCount + '行→' + _r.newLineCount + '行）';
        _msg += _postEditView(_res.content, _r.appliedStart, _r.newLineCount);
        changeLog._appliedLineEdits.push(_msg);
      }
      _recordLineEditShift(changeLog, assetKey, _r.shiftEnd, _r.shiftDelta);
    }
    // ★v188 语法体检：改动落盘即检查（IDE problems 面板）
    _syntaxCheckAfterEdit(changeLog, kind, label, String(oldContent || ''), _res.content, opts);
    // ★★ v197 harness diff 反馈（computeHunkDiffs 同款）：每次 edit/write 成功记录结构化 hunk——
    //   旧片段/新片段各带 3 行上下文，AI 下轮可精确核对"我改对了没有、改成了什么样"（IDE diff 面板心智）
    try {
      if (_res.range && (_res.range.excerpt || _res.range.appliedStart !== undefined)) {
        const _diffRec = _buildEditHunkDiff(String(oldContent || ''), _res.content, label, action);
        if (_diffRec) {
          changeLog._editDiffs = changeLog._editDiffs || [];
          changeLog._editDiffs.push(_diffRec);
        }
      }
    } catch (_) {}
    return _res;
  }

