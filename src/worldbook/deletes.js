import { _stripOuterBrackets } from './names.js';


  // ★v270 从 mergePartial 迁出：删除声明收集 + 删除屏障 + 删写配对替换（第一刀）
  //   为什么：mergePartial 1258 行里，这段规则最密集（deleted_entries / _delete / 内联 _action:delete /
  //   删写同轮=替换），却和后面的条目合并纠缠在一起。切出去后 processEntriesFn 与删除执行都能直接读结果。
  //   返回值：{ deletePaths, deletedCommentKeySet, normKey }——normKey 一并带出，供后续合并/删除复用。
  //   行为不变：只搬移代码，不改变任何判定顺序（测试 test-mergepartial 31 项兜底）。
  export function collectEntryDeletes(partial, changeLog) {
    let deletePaths = [];
    if (partial.deleted_entries && Array.isArray(partial.deleted_entries)) {
      partial.deleted_entries.forEach(function(c) {
        deletePaths.push('character_book.entries.' + c);
      });
      delete partial.deleted_entries;
    }
    ['_delete', 'delete', 'deletes', 'remove', 'removes'].forEach(function(dk) {
      if (partial[dk] && Array.isArray(partial[dk])) {
        deletePaths = deletePaths.concat(partial[dk]);
        delete partial[dk];
      }
    });
    // 规范化 key：trim + 大小写不敏感 + 剥去⟦⟧/【】等外层装饰括号（解决AI一会儿加括号一会儿不加）
    // 注：_stripOuterBrackets 已提升为 IIFE 顶层共享函数（见 _deriveEntryKeys 上方）
    const normKey = function(s) {
      return _stripOuterBrackets(s).trim().toLowerCase();
    };
    const deletedCommentKeySet = {}; // 命中则：新增丢弃 + 更新丢弃（整轮彻底消失）
    const entryPrefixForScan = 'character_book.entries.';
    // 从 deletePaths 中提取所有 comment 形式的 key 放入屏障集合
    deletePaths.forEach(function(p) {
      const sp = String(p);
      if (sp.indexOf(entryPrefixForScan) === 0) {
        const rawKey = sp.slice(entryPrefixForScan.length);
        if (!/^\d+$/.test(rawKey)) deletedCommentKeySet[normKey(rawKey)] = true; // 纯数字是索引，不是comment
      } else if (sp.indexOf('.') < 0 && !/^\d+$/.test(sp)) {
        deletedCommentKeySet[normKey(sp)] = true; // 裸数字是不稳定索引，不进删除屏障
      }
    });
    const inlineEntryDeletes = [];
    const scanInlineDeletes = function(arr) {
      if (!arr || !Array.isArray(arr)) return;
      for (let di = arr.length - 1; di >= 0; di--) {
        if (arr[di] && (arr[di]._action === 'delete' || arr[di]._action === 'remove' || arr[di].delete === true)) {
          if (arr[di].comment) {
            inlineEntryDeletes.push(arr[di].comment);
            deletedCommentKeySet[normKey(arr[di].comment)] = true; // 加入删除屏障
          }
          arr.splice(di, 1);
        }
      }
    };
    scanInlineDeletes(partial.entries);
    if (partial.character_book && partial.character_book.entries) scanInlineDeletes(partial.character_book.entries);
    inlineEntryDeletes.forEach(function(ic) {
      deletePaths.push('character_book.entries.' + ic);
    });

    // ================================================================
    // ===== 🐛修复"条目被清空"：删写配对=替换语义 =====
    // ================================================================
    // 优化场景下 AI 常按"先 _action:delete 旧条目，再输出同 comment 新内容"的配对写法表达"重写"。
    // 旧逻辑一律执行删除 + 删除屏障吞掉同轮新条目 → 旧的删了、新的没进来 → 条目净减少，
    // AI 对每条都这么写时整张世界书被清空（用户实测）。
    // 规则：同一轮里，若某 comment 既出现在删除声明中、又作为有效条目出现在写入数组中，
    // 判定为"替换/覆盖"意图——取消该 comment 的删除（含屏障），让新内容按正常 upsert 覆盖旧条目。
    // 只有"只删不写"的 comment 才真正删除（真精简/去重）。
    const _replacementKeys = {};
    const _collectWrites = function(arr) {
      if (!arr || !Array.isArray(arr)) return;
      arr.forEach(function(e) {
        if (e && typeof e === 'object' && e.comment) {
          const k = normKey(e.comment);
          if (k) _replacementKeys[k] = true;
        }
      });
    };
    _collectWrites(partial.entries);
    if (partial.character_book) _collectWrites(partial.character_book.entries);
    Object.keys(_replacementKeys).forEach(function(rk) {
      if (deletedCommentKeySet[rk]) {
        delete deletedCommentKeySet[rk];
        // 同步从 deletePaths 移除该 comment 的删除（保留数字索引路径，下面单独收紧）
        deletePaths = deletePaths.filter(function(p) {
          const sp = String(p);
          if (sp.indexOf(entryPrefixForScan) === 0) {
            return normKey(sp.slice(entryPrefixForScan.length)) !== rk;
          }
          return sp.indexOf('.') >= 0 || normKey(sp) !== rk;
        });
        changeLog._replacePairs = (changeLog._replacePairs || 0) + 1;
      }
    });
    return { deletePaths: deletePaths, deletedCommentKeySet: deletedCommentKeySet, normKey: normKey };
  }

