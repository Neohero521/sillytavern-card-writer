import { safeArr, safeStr } from '../core/errors.js';
import { CONFIG } from '../harness/parse.js';
import { _stripStructRows, extractEntryPrefix } from './fixed-scripts.js';
import { _stripOuterBrackets } from './names.js';
export function findMatchingEntry(newEntry, existingArr) {
    if (!newEntry || !existingArr || !existingArr.length) return {
      index: -1,
      mode: 'none'
    };
    const neComment = newEntry.comment || '';
    const neContent = (newEntry.content || '').trim();
    const nePrefix = extractEntryPrefix(neComment);

    const normMatchKey = function(s) {
      return _stripOuterBrackets(safeStr(s)).trim().toLowerCase();
    };

    // 辅助：提取 comment 去掉前缀后的后缀（去掉首尾空白和常见分隔符）
    const getSuffix = function(comment, prefix) {
      if (!comment || !prefix) return String(comment || '');
      // 🐛修复：extractEntryPrefix 对 <xxx> 返回 'xxx'(无括号)，对 [xxx] 返回 '[xxx]'(带括号)
      // 所以 prefixLen 必须区分：<> 前缀加2还原括号，[] 前缀本身就是带括号的不加
      let prefixLen = 0;
      if (prefix.charAt(0) === '[') {
        prefixLen = prefix.length; // [xxx] → extractEntryPrefix 返回 '[xxx]'，本身已含括号
      } else {
        prefixLen = prefix.length + 2; // <xxx> → extractEntryPrefix 返回 'xxx'，需+2还原 <xxx>
      }
      const suffix = String(comment).slice(prefixLen);
      return suffix.replace(/^[\s\-·:：_]+|[\s\-·:：_]+$/g, '');
    };
    // 辅助：短字符串字符集 Jaccard（保留作为混合分量，解决「白娅/白夜」这类单字差）
    const jaccardSim = function(a, b) {
      if (!a || !b) return 0;
      const setA = {},
        setB = {};
      for (let i = 0; i < a.length; i++) setA[a[i]] = true;
      for (let j = 0; j < b.length; j++) setB[b[j]] = true;
      let inter = 0,
        uni = 0;
      for (let k in setA) {
        if (setA.hasOwnProperty(k)) {
          if (setB[k]) inter++;
          uni++;
        }
      }
      for (let k2 in setB) {
        if (setB.hasOwnProperty(k2) && !setA[k2]) uni++;
      }
      return uni > 0 ? inter / uni : 0;
    };
    // 辅助：莱文斯坦编辑距离相似度 = 1 - dist / maxLen（同前缀漏字/错字场景敏感）
    const levenshteinSim = function(a, b) {
      if (!a || !b) return 0;
      const la = a.length,
        lb = b.length;
      if (la === 0 || lb === 0) return 0;
      const dp = new Array(la + 1);
      for (let i = 0; i <= la; i++) {
        dp[i] = new Array(lb + 1);
        dp[i][0] = i;
      }
      for (let j = 0; j <= lb; j++) dp[0][j] = j;
      for (let i2 = 1; i2 <= la; i2++) {
        for (let j2 = 1; j2 <= lb; j2++) {
          const cost = a.charAt(i2 - 1) === b.charAt(j2 - 1) ? 0 : 1;
          dp[i2][j2] = Math.min(dp[i2 - 1][j2] + 1, dp[i2][j2 - 1] + 1, dp[i2 - 1][j2 - 1] + cost);
        }
      }
      return 1 - dp[la][lb] / Math.max(la, lb);
    };
    // 辅助：公共前缀占比（同「姓」人名/同根地名加权，如 林月/林月如）
    const commonPrefixRatio = function(a, b) {
      const m = Math.min(a.length, b.length);
      let n = 0;
      while (n < m && a[n] === b[n]) n++;
      return n / Math.max(a.length, b.length);
    };
    // 后缀名混合相似度：编辑距离 50% + 字符集 Jaccard 30% + 公共前缀 20%
    // 校准：白娅/白夜≈0.45（不匹配），林月/林月如≈0.67（匹配），阈值见 CONFIG.MATCH_SUFFIX_SIM
    const suffixNameSim = function(a, b) {
      if (!a || !b) return 0;
      return 0.5 * levenshteinSim(a, b) + 0.3 * jaccardSim(a, b) + 0.2 * commonPrefixRatio(a, b);
    };
    // 正文相似度：相邻字符 bigram 的 Dice 系数（比单字 Jaccard 更能识别「同文微调」）；
    // 双方条目核心名（后缀）互现在对方正文中时 +0.15 加权（核心实体一致性）
    const contentBigramSim = function(a, b, neSuf, exSuf) {
      if (!a || !b) return 0;
      const bigrams = function(t) {
        const map = {};
        for (let i = 0; i < t.length - 1; i++) {
          const bg = t.substr(i, 2);
          map[bg] = (map[bg] || 0) + 1;
        }
        return map;
      };
      const ba = bigrams(a),
        bb = bigrams(b);
      let inter = 0,
        totB = 0;
      for (const bg in bb) totB += bb[bg];
      for (const bg2 in ba) if (bb[bg2]) inter += Math.min(ba[bg2], bb[bg2]);
      const totA = a.length - 1;
      let dice = (totA > 0 && totB > 0) ? (2 * inter) / (totA + totB) : 0;
      if (neSuf && exSuf && neSuf.length >= 2 && exSuf.length >= 2 &&
        b.indexOf(neSuf) >= 0 && a.indexOf(exSuf) >= 0) {
        dice = Math.min(1, dice + 0.15);
      }
      return dice;
    };

    // 第1优先级：规范化精确 comment 匹配（去掉⟦⟧/【】等外层装饰括号 + trim + 大小写不敏感）
    const nk = normMatchKey(neComment);
    let exactIdx = -1;
    if (nk !== '') {
      for (let fi = 0; fi < existingArr.length; fi++) {
        if (normMatchKey(existingArr[fi].comment) === nk) {
          exactIdx = fi;
          break;
        }
      }
    }
    if (exactIdx < 0) {
      // 兜底：原始字符串全等比较也保留，应对极端情况
      exactIdx = existingArr.findIndex(function(e) {
        return (e.comment || '') === neComment;
      });
    }
    if (exactIdx >= 0) return {
      index: exactIdx,
      mode: 'exact'
    };

    // 第2优先级：同规范前缀下只有1条现有条目 + 后缀有相关性（AI改了comment后缀但前缀一致，如<自定义条目>魔法→<自定义条目>魔力）
    // ⚠️修复：必须检查「后缀相关性」，否则 AI 批量新增同前缀多条目时(如<人物>主角/<人物>女配/<人物>反派)会相互覆盖！
    if (nePrefix) {
      const samePrefixEntries = existingArr.map(function(e, i) {
        return {
          i: i,
          p: extractEntryPrefix(e.comment),
          c: (e.content || '').trim(),
          ec: e.comment || ''
        };
      }).filter(function(x) {
        return x.p === nePrefix;
      });
      if (samePrefixEntries.length === 1) {
        const onlyOne = samePrefixEntries[0];
        const neSuffix = getSuffix(neComment, nePrefix);
        const exSuffix = getSuffix(onlyOne.ec, nePrefix);
        let suffixRelated = false;
        if (neSuffix && exSuffix) {
          // 判定「后缀有相关性」= 微调关系（而非完全不同的新条目主题）：
          //   1. 其中一个为空（只有前缀无后缀），或
          //   2. 其中一个后缀是另一个的子串（如"世界"⊆"世界基础规则"），或
          //   3. 后缀名混合相似度（编辑距离+前缀+字符集）≥ CONFIG.MATCH_SUFFIX_SIM
          if (neSuffix.length === 0 || exSuffix.length === 0) {
            suffixRelated = true;
          } else if (neSuffix.indexOf(exSuffix) >= 0 || exSuffix.indexOf(neSuffix) >= 0) {
            suffixRelated = true;
          } else if (neSuffix.length >= 2 && exSuffix.length >= 2 && suffixNameSim(neSuffix, exSuffix) >= CONFIG.MATCH_SUFFIX_SIM) {
            suffixRelated = true;
          }
        } else {
          // 某一方没有后缀（如只有 <基础设定>），认为可能相关
          suffixRelated = true;
        }
        if (suffixRelated) {
          return {
            index: onlyOne.i,
            mode: 'prefix-single'
          };
        }
        // 后缀不相关 → 这是同前缀下的不同新条目（如主角/女配/反派），不匹配，进入新增分支
      }
      // 第3优先级：同前缀下正文 bigram Dice 相似度最高（阈值 CONFIG.MATCH_CONTENT_SIM）
      // ⚠️修复：必须 `length > 1`（同前缀至少2条才用相似度匹配）
      //   原代码 `length > 0` 会导致：同前缀只有1条时，第2优先级后缀相关性检查不通过，
      //   却在第3优先级被内容字符集相似度（中文通用字符重叠>35%）误判为同一条 → 新条目覆盖旧条目！
      //   场景：已有<自定义条目>白娅，AI新增<自定义条目>林月 → 第2优先级"林月/白娅"后缀不相关→不匹配
      //   → 第3优先级（若>0）内容字符集重叠>0.35→覆盖白娅！改成>1后第3优先级不触发→正确新增林月
      if (samePrefixEntries.length > 1 && neContent.length >= CONFIG.MATCH_CONTENT_MIN_LEN) {
        const neHead = _stripStructRows(neContent).slice(0, CONFIG.MATCH_CONTENT_HEAD);
        const _neSuf = getSuffix(neComment, nePrefix);
        let best = null;
        samePrefixEntries.forEach(function(x) {
          const exHead = _stripStructRows(x.c).slice(0, CONFIG.MATCH_CONTENT_HEAD);
          const _exSuf = getSuffix(x.ec, nePrefix);
          const sim = contentBigramSim(neHead, exHead, _neSuf, _exSuf);
          if (sim >= CONFIG.MATCH_CONTENT_SIM && (!best || sim > best.sim)) best = {
            i: x.i,
            sim: sim
          };
        });
        if (best) return {
          index: best.i,
          mode: 'prefix-similarity'
        };
      }
    }
    return {
      index: -1,
      mode: 'none'
    };
  }



  // ===== 条目集合简易 diff（合并后变更统计 + 预览面板高亮用）=====
  // 以 comment 为主键对比前后 entries：
  //   added/deleted：新增/消失的 comment；updated：content 有差异，统计新增/删除行数
  // 行数统计口径：content 按行切分、trim 后做多重集合差（能直观反映「多了几行/少了几行」，
  // 行内改写表现为同时 +1/-1）；不做 LCS，成本 O(n)，足够预览提示使用。
  export function computeEntryDiff(beforeArr, afterArr) {
    const toMap = function(arr) {
      const m = {};
      safeArr(arr).forEach(function(e) {
        if (e && e.comment != null) m[String(e.comment)] = e;
      });
      return m;
    };
    const lineBag = function(text) {
      const bag = {};
      safeStr(text).split(/\r?\n/).forEach(function(line) {
        const t = line.trim();
        if (t) bag[t] = (bag[t] || 0) + 1;
      });
      return bag;
    };
    const bm = toMap(beforeArr),
      am = toMap(afterArr);
    const diff = {
      added: [],
      deleted: [],
      updated: []
    };
    for (const k in am) {
      if (!am.hasOwnProperty(k)) continue;
      if (!bm[k]) {
        diff.added.push(k);
        continue;
      }
      if ((bm[k].content || '') !== (am[k].content || '')) {
        const bb = lineBag(bm[k].content),
          ab = lineBag(am[k].content);
        let addLines = 0,
          delLines = 0;
        for (const ln in ab) {
          if (ab.hasOwnProperty(ln)) addLines += Math.max(0, ab[ln] - (bb[ln] || 0));
        }
        for (const ln2 in bb) {
          if (bb.hasOwnProperty(ln2)) delLines += Math.max(0, bb[ln2] - (ab[ln2] || 0));
        }
        diff.updated.push({
          comment: k,
          addLines: addLines,
          delLines: delLines
        });
      }
    }
    for (const k2 in bm) {
      if (bm.hasOwnProperty(k2) && !am[k2]) diff.deleted.push(k2);
    }
    return diff;
  }

