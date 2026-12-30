import { _sanitizeUntrustedObject } from '../core/errors.js';
import { AGENT_MODE } from '../core/meta.js';
import { logWarn } from '../core/toast.js';
import { _buildEditHunkDiff, _diffLinesStat, _rollbackGuard } from '../edit/js-fix.js';
import { _LINES_RANGE_RE, _execCodeSegmentEdit, _readLinesWithNumbers, _searchCodeInCard, _syntaxCheckAfterEdit } from '../edit/lines.js';
import { _hObserveAbsent, _hObservePresent, _hVersionStamp } from '../harness/observe.js';
import { neutralizeInitVarContent, normalizeInitVarContent } from '../mvu/initvar.js';
import { normalizeStatusPlaceholderContent, normalizeVarListContent, normalizeVarOutputFormatContent, normalizeVarUpdateRuleContent } from '../mvu/varlist.js';
import { collectEntryDeletes } from './deletes.js';
import { MVU_FIXED_SCRIPT_IDS, isFixedMvuScript } from './fixed-scripts.js';
import { getEntryTemplate, inferEntryConfig } from './infer.js';
import { _deriveEntryKeys, _stripEntryConfigFromContent } from './keys.js';
import { findMatchingEntry } from './match.js';
import { _entryCommentCore, _isInitVarComment, _isVarListEntry, _stripOuterBrackets } from './names.js';


  // ===== 增量合并（修复版：智能匹配 + 变更记录 + 删改可追溯） =====
  // 共享：把 {prompt,depth,role} 可能的"JSON 字符串" / "纯 prompt 字符串" / null 统一规范化为对象
  //   - null/undefined: 返回空默认对象
  //   - 形如 '{...}' 的字符串：尝试 JSON.parse，失败就退回纯 prompt 文本
  //   - 其他字符串：视为纯 prompt 文本（旧规范）
  export function normalizeDepthPrompt(v, _defaultDepth) {
    if (v == null) return {
      prompt: '',
      depth: typeof _defaultDepth === 'number' ? _defaultDepth : 0,
      role: 'system'
    };
    if (typeof v === 'object') {
      return {
        prompt: typeof v.prompt === 'string' ? v.prompt : '',
        depth: (typeof v.depth === 'number' && v.depth >= 0) ? v.depth : (typeof _defaultDepth === 'number' ? _defaultDepth : 0),
        role: (v.role === 0 || v.role === 1 || v.role === 2 || v.role === 'system' || v.role === 'user' || v.role === 'assistant') ? v.role : 'system'
      };
    }
    if (typeof v === 'string') {
      const s = v.trim();
      if (s.length > 0 && s.charAt(0) === '{') {
        try {
          const p = JSON.parse(s);
          if (p && typeof p === 'object') {
            return {
              prompt: typeof p.prompt === 'string' ? p.prompt : (typeof v === 'string' ? v : ''),
              depth: (typeof p.depth === 'number' && p.depth >= 0) ? p.depth : (typeof _defaultDepth === 'number' ? _defaultDepth : 0),
              role: (p.role === 0 || p.role === 1 || p.role === 2 || p.role === 'system' || p.role === 'user' || p.role === 'assistant') ? p.role : 'system'
            };
          }
        } catch (_e) {
          /* 不是合法 JSON，按纯 prompt 文本处理 */ }
      }
      return {
        prompt: v,
        depth: typeof _defaultDepth === 'number' ? _defaultDepth : 0,
        role: 'system'
      };
    }
    return {
      prompt: '',
      depth: typeof _defaultDepth === 'number' ? _defaultDepth : 0,
      role: 'system'
    };
  }



  // ======================================================================
  // 世界书JSON归一化：ST 独立世界书导出格式 → 工具内部 chara_card_v3 格式
  // 用户锁定的世界书规则为 ST 导出格式（顶层 entries 对象 + 平铺字段）：
  //   {"entries": {"0": {"uid":0,"key":"...","comment":"...","position":0,"order":100,...}}}
  // 工具内部 character_book.entries 使用 keys数组 / extensions.position / insertion_order。
  // 本函数在 mergePartial 入口统一转换，使 AI 按规则输出的 JSON 可直接落盘。
  // ======================================================================
  // ⚠️完善：ST position 字符串枚举 → 内部数字（官方世界书导出格式兼容）
  //   before_char→0  after_char→1  before_an→2  after_an→3
  //   at_depth(@N)→4（深度另存于 depth 字段，由 _posToDepth 取）  before_example_messages→5  after_example_messages→6
  //   EMTop→5  EMBottom→6  outlet→7；数字字符串"0"~"7"也转数字
  export function _posToNum(posRaw) {
    if (typeof posRaw === 'number') return posRaw;
    if (typeof posRaw !== 'string') return 4;
    const s = posRaw.trim();
    if (/^\d+$/.test(s)) return parseInt(s, 10);
    if (s.charAt(0) === '@') return 4;   // @N → position=at_depth，深度由 _posToDepth 返回
    const map = {
      'before_char': 0, 'before_character_definition': 0,
      'after_char': 1, 'after_character_definition': 1,
      'before_an': 2, 'before_author_note': 2,
      'after_an': 3, 'after_author_note': 3,
      'at_depth': 4,
      'before_example_messages': 5, 'emtop': 5,
      'after_example_messages': 6, 'embottom': 6,
      'outlet': 7
    };
    const hit = map[s.toLowerCase()];
    return hit !== undefined ? hit : 4;
  }



  // ★修复 P1-8：从 position 原始值提取深度（仅 "@N" 字符串有意义，其余返回 null）
  // 调用方在解析完 position 后需检查：若 _posToDepth 返回数值且原 depth 未显式指定，则用该值覆盖
  export function _posToDepth(posRaw) {
    if (typeof posRaw !== 'string') return null;
    const s = posRaw.trim();
    if (s.charAt(0) !== '@') return null;
    const pn = parseInt(s.slice(1), 10);
    return (!isNaN(pn) && pn >= 0) ? pn : null;
  }

export function normalizeWorldInfoJSON(partial) {
    if (!partial || typeof partial !== 'object') return partial;
    // ---- 1. 顶层 entries 对象 → 数组 ----
    // ST 世界书独立导出：{"entries": {"0": {...}, "1": {...}}}
    if (partial.entries && !Array.isArray(partial.entries) && typeof partial.entries === 'object') {
      const obj = partial.entries;
      const arr = Object.keys(obj).map(function(k) {
        return obj[k];
      }).filter(function(e) {
        return e && typeof e === 'object';
      });
      partial.entries = arr;
    }
    // character_book.entries 对象 → 数组（同理）
    if (partial.character_book && partial.character_book.entries && !Array.isArray(partial.character_book.entries) && typeof partial.character_book.entries === 'object') {
      const obj = partial.character_book.entries;
      const arr = Object.keys(obj).map(function(k) {
        return obj[k];
      }).filter(function(e) {
        return e && typeof e === 'object';
      });
      partial.character_book.entries = arr;
    }
    // ---- 2. 每条目：ST 平铺字段 → 内部字段 ----
    const lists = [];
    if (partial.entries && Array.isArray(partial.entries)) lists.push(partial.entries);
    if (partial.character_book && partial.character_book.entries && Array.isArray(partial.character_book.entries)) lists.push(partial.character_book.entries);
    lists.forEach(function(entryList) {
      entryList.forEach(function(ne) {
        if (!ne || typeof ne !== 'object') return;
        // key/keysecondary（逗号分隔字符串 或 数组）→ keys/secondary_keys（数组）
        if (ne.key !== undefined && ne.keys === undefined) {
          ne.keys = Array.isArray(ne.key) ? ne.key.slice() : String(ne.key).split(/[,，、\n]/).map(function(s) { return s.trim(); }).filter(function(s) { return s; });
          delete ne.key;
        }
        if (ne.keysecondary !== undefined && ne.secondary_keys === undefined) {
          ne.secondary_keys = Array.isArray(ne.keysecondary) ? ne.keysecondary.slice() : String(ne.keysecondary).split(/[,，、\n]/).map(function(s) { return s.trim(); }).filter(function(s) { return s; });
          delete ne.keysecondary;
        }
        // order → insertion_order
        if (ne.order !== undefined && ne.insertion_order === undefined) {
          ne.insertion_order = ne.order;
          delete ne.order;
        }
        // ★3.1.65：extensions.order 反向提升——部分卡（含写卡器旧版本导出的卡）只把 order
        //   放在 extensions 里，顶层缺失会让 order 在写入酒馆时塌成默认 100。
        if (ne.insertion_order === undefined && ne.extensions && typeof ne.extensions === 'object' &&
            ne.extensions.order !== undefined && ne.extensions.order !== null) {
          ne.insertion_order = ne.extensions.order;
        }
        // disable → enabled
        if (ne.disable !== undefined && ne.enabled === undefined) {
          ne.enabled = !ne.disable;
          delete ne.disable;
        }
        // 其余平铺字段 → extensions.*（ST导出格式字段名 → 内部扩展字段名）
        if (!ne.extensions) ne.extensions = {};
        const ext = ne.extensions;
        const flatMap = {
          position: 'position',
          depth: 'depth',
          role: 'role',
          probability: 'probability',
          useProbability: 'useProbability',
          selectiveLogic: 'selectiveLogic',
          preventRecursion: 'prevent_recursion',
          excludeRecursion: 'exclude_recursion',
          delayUntilRecursion: 'delay_until_recursion',
          sticky: 'sticky',
          cooldown: 'cooldown',
          delay: 'delay',
          scanDepth: 'scan_depth',
          caseSensitive: 'case_sensitive',
          matchWholeWords: 'match_whole_words',
          useGroupScoring: 'use_group_scoring',
          group: 'group',
          groupWeight: 'group_weight',
          groupOverride: 'group_override',
          automationId: 'automation_id',
          matchPersonaDescription: 'match_persona_description',
          matchCharacterDescription: 'match_character_description',
          matchCharacterPersonality: 'match_character_personality',
          matchCharacterDepthPrompt: 'match_character_depth_prompt',
          matchScenario: 'match_scenario',
          matchCreatorNotes: 'match_creator_notes',
          ignoreBudget: 'ignore_budget',
          addMemo: 'addMemo',
          outletName: 'outlet_name',
          triggers: 'triggers',
          characterFilter: 'character_filter',
          useRegex: 'use_regex',
          vectorized: 'vectorized'
        };
        Object.keys(flatMap).forEach(function(flatKey) {
          if (ne[flatKey] !== undefined && ext[flatMap[flatKey]] === undefined) {
            ext[flatMap[flatKey]] = ne[flatKey];
            delete ne[flatKey];
          }
        });
        // ⚠️完善：position 字符串枚举（官方导出格式）→ 内部数字 + @N 深度拾取
        if (ext.position !== undefined) {
          const _pdFromStr = _posToDepth(ext.position);
          ext.position = _posToNum(ext.position);
          if (_pdFromStr != null && ext.depth === undefined) ext.depth = _pdFromStr;
        }
      });
    });
    return partial;
  }



  // ===== 🧹 剥离操作块正文外层包裹的 Markdown 代码围栏（顶层工具函数：mergePartial 与 applyOps 共用）=====
  // ★修复（BUG-1）：原实现嵌套定义在 applyOps 作用域内，mergePartial（旧JSON兜底路径）调用时
  //   作用域链不可见 → ReferenceError → 该路径一命中即崩。提升到 IIFE 顶层，两处共用同一实现。
  // AI 有时把 ::: upsert / ::: set 的正文用 ```yaml ... ``` / ```json ... ``` / ``` ... ``` 包裹，
  // 导致保存的 content 里带着围栏文本（预览和导出都对不上）。
  // 只剥离"整段被一对围栏包裹"的情形；正文内部含代码片段/嵌套围栏时不剥离。
  export function _stripCodeFence(text) {
    if (!text || typeof text !== 'string') return text;
    const t = text.trim();
    // 整段：```[lang]\n ... \n```
    const m = t.match(/^```[a-zA-Z0-9_-]*[ \t]*\r?\n([\s\S]*?)\r?\n[ \t]*```\s*$/);
    if (m) {
      const inner = m[1];
      // 内部再出现围栏 → 视为嵌套结构，不动
      if (inner.indexOf('```') < 0) return inner.trim();
    }
    // 容错：单行写法 ```yaml 内容 ```
    const m2 = t.match(/^```[a-zA-Z0-9_-]*[ \t]+([\s\S]*?)[ \t]*```\s*$/);
    if (m2 && m2[1].indexOf('```') < 0) return m2[1].trim();
    return text;
  }

export function mergePartial(partial, cd, options) {
    if (!partial || typeof partial !== 'object') return false;
    partial = _sanitizeUntrustedObject(partial);
    // 入口归一化：ST 世界书导出格式 → 内部格式
    try {
      normalizeWorldInfoJSON(partial);
    } catch (_ne) {}
    options = options || {};
    let modified = false;
    const changeLog = {
      added: 0,
      updated: 0,
      deleted: 0,
      fieldUpdates: 0
    };

    // ======================================================================
    // ========== Agent 模式：无 Tab 隔离 ==========
    // ======================================================================
    // 旧版（三Tab）在此处做双向硬拦截：角色卡Tab拦MVU、MVU Tab拦角色卡主体。
    // Agent 版只有一个会话，AI 可在同一对话里自由生成角色卡/MVU/前端内容，
    // 因此双向拦截整体跳过（MVU 固定资产保护仍由下方 isFixedMvuScript 等逻辑兜底）。
    // ======================================================================
    let _activeTab = 'card';
    if (typeof window !== 'undefined') {
      // 1. 优先 window.__getActiveTab()（旧三Tab 的 switchTab 绑定已移除，仅作外部挂载兜底）
      if (typeof window.__getActiveTab === 'function') {
        try {
          const _t = window.__getActiveTab();
          if (_t === 'card' || _t === 'mvu' || _t === 'frontend') _activeTab = _t;
        } catch (_eTabA) {}
      }
      // 2. 降级 window.__tab_activeTab（同步标记值）
      if (_activeTab !== 'mvu' && window.__tab_activeTab) {
        _activeTab = (window.__tab_activeTab === 'mvu' || window.__tab_activeTab === 'frontend') ? window.__tab_activeTab : 'card';
      }
    }
    // 3. 最后作用域 activeTab/currentTab 兜底
    try {
      if (typeof activeTab !== 'undefined' && (activeTab === 'card' || activeTab === 'mvu' || activeTab === 'frontend')) _activeTab = activeTab;
      else if (typeof currentTab !== 'undefined' && (currentTab === 'card' || currentTab === 'mvu' || currentTab === 'frontend')) _activeTab = currentTab;
    } catch (_eSc) {}

    // ====== Agent模式（原MVU Tab专属）：写入前对已有数据做去重清理 ======
    // 问题根因：AI 多次生成 MVU 条目时，comment 可能稍有不同（如 [mvu_update]变量更新规则 vs 变量更新规则），
    // findMatchingEntry 无法匹配 → 产生重复条目。正则脚本也有类似问题。
    // 解决方案：写入新数据前先清理已有数据中的重复项（仅对MVU类型条目生效，普通世界书条目不受影响）。
    if (AGENT_MODE || _activeTab === 'mvu') {
      // ★修复（块级作用域 bug）：_hasSchemaScript 原声明在下方 if(character_book) 块内，
      //   而 1.5 节（zod 世界书条目清除）在块外访问它 → ReferenceError。提升到本层声明，两处共用。
      const _schemaProbe = (cd.extensions && cd.extensions.tavern_helper && cd.extensions.tavern_helper.scripts) || [];
      const _hasSchemaScript = _schemaProbe.some(function(s) {
        if (!s) return false;
        const c = typeof s === 'string' ? s : (s.content || '');
        return c.indexOf('registerMvuSchema') >= 0 || c.indexOf('z.object') >= 0;
      });
      // ---- 1. MVU 世界书条目去重：按 MVU 类型分类，同类型只保留最后一条 ----
      // ★修复（用户实况：AI/历史数据出现 [MVU]xxx 前缀变体，与 [mvu_update]xxx 重复成 10 条）：
      //   识别放宽到 [MVU] 输出格式/格式强调/占位提醒 等变体，且 zod 世界书条目在有脚本版时直接清除（防上下文污染）
      if (cd.character_book && cd.character_book.entries && Array.isArray(cd.character_book.entries)) {
        const mvuTypeMap = {}; // type → index in entries
        const indicesToRemove = [];
        for (let ei = 0; ei < cd.character_book.entries.length; ei++) {
          const e = cd.character_book.entries[ei];
          if (!e) continue;
          const cmt = String(e.comment || '');
          const cnt = String(e.content || '');
          let mvuType = null;
          // 分类 MVU 条目类型（注意：先检查"格式强调"再检查"输出格式"，否则前者会被后者误匹配）
          if (_isInitVarComment(cmt, cnt)) mvuType = 'initvar';
          else if (_isVarListEntry(cmt, cnt)) mvuType = 'varlist';
          else if (cmt.indexOf('变量更新规则') >= 0 || cmt.indexOf('[mvu_update]变量更新规则') >= 0) mvuType = 'updaterule';
          else if (cmt.indexOf('变量输出格式强调') >= 0 || cmt.indexOf('格式强调') >= 0) mvuType = 'outputfmt_emph';
          else if (cmt.indexOf('变量输出格式') >= 0 || cmt.indexOf('输出格式') >= 0 ||
            (cmt.indexOf('mvu_update') >= 0 && cnt.indexOf('UpdateVariable') >= 0)) mvuType = 'outputfmt';
          else if (cmt.indexOf('<状态栏>') >= 0 || cmt.indexOf('StatusPlaceHolder') >= 0 ||
            (cmt.indexOf('状态栏') >= 0 && (cmt.indexOf('占位') >= 0 || cmt.indexOf('提醒') >= 0)) ||
            (cmt.indexOf('占位') >= 0 && cmt.indexOf('提醒') >= 0)) mvuType = 'statusbar_placeholder';
          else if ((cmt.indexOf('zod') >= 0 || cmt.indexOf('schema') >= 0 || cmt.indexOf('变量结构') >= 0) && cnt.indexOf('z.object') >= 0) {
            // 世界书条目版 zod 结构代码：已有脚本版时是上下文污染（zod 代码注入 prompt），直接清除；
            // 无脚本版时保留（可能是唯一 schema 源），仅参与同类型去重
            if (_hasSchemaScript) { indicesToRemove.push(ei); mvuType = null; }
            else mvuType = 'zodschema';
          }
          if (mvuType) {
            if (mvuTypeMap[mvuType] !== undefined) {
              // 已有同类型条目 → 标记旧的为待删除（保留新的，因为新的在数组后面 = 更新生成）
              indicesToRemove.push(mvuTypeMap[mvuType]);
            }
            mvuTypeMap[mvuType] = ei;
          }
        }
        // 降序删除重复的旧条目
        if (indicesToRemove.length > 0) {
          indicesToRemove.sort(function(a, b) {
            return b - a;
          });
          indicesToRemove.forEach(function(idx) {
            console.warn('[Tab隔离·MVU Tab] 去重：删除重复的旧MVU条目:', cd.character_book.entries[idx].comment);
            cd.character_book.entries.splice(idx, 1);
          });
          changeLog._mvuDedupRemoved = indicesToRemove.length;
          modified = true;
        }
      }
      // ---- 1.5 ★修复（用户实况：AI 把第1条变量结构脚本输出成世界书条目，如 [mvu_update]zod变量校验）----
      // 无变量结构脚本、但存在含 z.object 的 MVU 世界书条目时，自动转存为 tavern_helper.scripts 脚本
      // （规范化导出名 + 补全 import 头与 registerMvuSchema 注册），并移除该世界书条目——schema 只应存于脚本位。
      if (!_hasSchemaScript && cd.extensions && cd.extensions.tavern_helper &&
          Array.isArray(cd.extensions.tavern_helper.scripts) && cd.character_book &&
          Array.isArray(cd.character_book.entries)) {
        let _zodEntry = null;
        for (let zi = 0; zi < cd.character_book.entries.length; zi++) {
          const _ze = cd.character_book.entries[zi];
          if (!_ze) continue;
          const _zc = String(_ze.content || '');
          const _zcmt = String(_ze.comment || '');
          if (_zc.indexOf('z.object') >= 0 &&
              (_zcmt.toLowerCase().indexOf('zod') >= 0 || _zcmt.indexOf('变量结构') >= 0 ||
               _zcmt.indexOf('schema') >= 0 || _zc.indexOf('registerMvuSchema') >= 0)) {
            _zodEntry = _ze;
            break;
          }
        }
        if (_zodEntry) {
          try {
            let _body = String(_zodEntry.content || '')
              .replace(/^\s*```[a-zA-Z]*[ \t]*\r?\n/, '')
              .replace(/\r?\n?[ \t]*```\s*$/, '')
              .trim();
            // 规范化导出名：AI 常写 const schema = z.object(...)，注册固定用 Schema
            _body = _body.replace(/const\s+[A-Za-z_$][\w$]*\s*=\s*z\.object/, 'export const Schema = z.object');
            // 补全 import 头与注册尾（缺注册 = 脚本无效）
            if (_body.indexOf('registerMvuSchema') < 0) {
              _body = "import { registerMvuSchema } from 'https://testingcf.jsdelivr.net/gh/StageDog/tavern_resource@1d4ff741c1a11646a4466e4e5b1211d06f783ca6/dist/util/mvu_zod.js';\n\n" +
                _body + "\n\n$(() => { registerMvuSchema(Schema); });";
            }
            if (_body.indexOf('z.object') >= 0) {
              cd.extensions.tavern_helper.scripts.push({
                type: 'script',
                enabled: true,
                name: '变量结构',
                id: 'mvu-schema',
                content: _body,
                info: '',
                button: { enabled: true, buttons: [] },
                data: {}
              });
              cd.character_book.entries = cd.character_book.entries.filter(function(_e) { return _e !== _zodEntry; });
              changeLog._zodEntryConverted = 1;
              modified = true;
            }
          } catch (_zodErr) {}
        }
      }
      // ---- 2. 正则脚本去重：按「美化(markdownOnly且非promptOnly)」和「隐藏(promptOnly)」分类，各类只保留最后一条 ----
      // ⚠️旧逻辑只按 findRegex 含 StatusPlaceHolder 去重，会把功能完全不同的「[美化]MVU状态栏」
      //   (markdownOnly, 显示用) 和「[不发送]隐藏状态栏标记」(promptOnly, 提示词清理用) 混在一起，
      //   误删隐藏脚本。现改为分类去重，且按 id === 'mvu-status-bar' 精确匹配美化脚本。
      if (cd.extensions && cd.extensions.regex_scripts && Array.isArray(cd.extensions.regex_scripts)) {
        const rxList = cd.extensions.regex_scripts;
        // 分类收集：beautify=美化显示脚本，hide=提示词清理脚本
        const beautifyIdxList = [];
        const hideIdxList = [];
        for (let ri = 0; ri < rxList.length; ri++) {
          if (!rxList[ri]) continue;
          const rxr = rxList[ri];
          const rxFind = (rxr.findRegex || '');
          const hasStatusPH = rxFind.indexOf('StatusPlaceHolder') >= 0 || rxr.id === 'mvu-status-bar';
          if (!hasStatusPH) continue;
          // 区分两类：promptOnly 的是「隐藏占位符」脚本，markdownOnly 且非 promptOnly 的是「美化状态栏」脚本
          if (rxr.promptOnly) {
            hideIdxList.push(ri);
          } else {
            beautifyIdxList.push(ri);
          }
        }
        // 美化脚本去重：多于1个时只保留最后一个（最新的）
        let totalRemoved = 0;
        const allRxRemoveIndices = []; // 🐛修复：合并所有要删的索引，统一降序删除，避免分类splice导致的索引错位
        if (beautifyIdxList.length > 1) {
          const removeBeautify = beautifyIdxList.slice(0, -1);
          removeBeautify.forEach(function(idx) {
            console.warn('[Tab隔离·MVU Tab] 去重：删除重复的[美化]MVU状态栏脚本:', rxList[idx].scriptName || rxList[idx].name);
            allRxRemoveIndices.push(idx);
          });
          totalRemoved += removeBeautify.length;
        }
        // 隐藏脚本去重：多于1个时只保留最后一个
        if (hideIdxList.length > 1) {
          const removeHide = hideIdxList.slice(0, -1);
          removeHide.forEach(function(idx) {
            console.warn('[Tab隔离·MVU Tab] 去重：删除重复的[不发送]隐藏状态栏标记脚本:', rxList[idx].scriptName || rxList[idx].name);
            allRxRemoveIndices.push(idx);
          });
          totalRemoved += removeHide.length;
        }
        // 🐛修复：统一降序排序后一次性 splice，避免第一类 splice 后第二类索引失效
        if (allRxRemoveIndices.length > 0) {
          allRxRemoveIndices.sort(function(a, b) {
            return b - a;
          });
          const seenRxIdx = {};
          allRxRemoveIndices.forEach(function(idx) {
            if (!seenRxIdx[idx] && idx < rxList.length) {
              seenRxIdx[idx] = true;
              rxList.splice(idx, 1);
            }
          });
        }
        if (totalRemoved > 0) {
          changeLog._mvuRxScriptDedupRemoved = totalRemoved;
          modified = true;
        }
      }
    }

    if (partial.character && !partial.spec) {
      const ch = partial.character;
      delete partial.character;
      for (const k in ch) {
        if (ch.hasOwnProperty(k)) partial[k] = ch[k];
      }
    }

    // ================================================================
    // ===== 🐛修复#1：删除声明收集阶段（建立「删除屏障」deletedCommentKeySet） =====
    // ================================================================
    // 执行顺序：先收集所有删除意图，再执行条目合并，最后统一删除。
    // 目的：避免 AI 把"删除声明"写在 entries 而"该条目重写内容"写在 character_book.entries，
    //       导致"先删掉又被后面 processEntriesFn 重新加回来"的问题。
    // 同时 processEntriesFn 中命中删除屏障的条目会被直接丢弃（既不新增也不更新）。
    // ================================================================
    // ★v270 删除声明收集 / 删除屏障 / 删写配对替换已迁出到 collectEntryDeletes
    const _entryDel = collectEntryDeletes(partial, changeLog);
    let deletePaths = _entryDel.deletePaths;
    const deletedCommentKeySet = _entryDel.deletedCommentKeySet;
    const normKey = _entryDel.normKey;
    // ================================================================
    // ===== 处理 entries（在删除执行之前先合并，但会过滤掉"删除屏障"命中的条目）=====
    // ================================================================
    // ---- 处理 entries（修复：智能匹配+content过短时也允许更新非content字段 + 删除屏障丢弃） ----
    const processEntriesFn = function(newEntries) {
      if (!newEntries || !Array.isArray(newEntries)) return;
      cd.character_book = cd.character_book || {
        entries: []
      };
      const existing = cd.character_book.entries || [];
      const SB_ENTRY_BLOCK_RE = /状态栏.*Step\s*[2-7]|Step\s*[2-7].*状态栏|状态栏.*(配色|HTML骨架|CSS样式|变量读取|渲染函数|事件绑定)|(配色|HTML骨架|CSS样式|变量读取|渲染函数|事件绑定).*状态栏/;
      // 拦截 AI 误将 regex 脚本配置写成世界书条目（正则脚本由写卡器自动维护）
      const REGEX_ENTRY_BLOCK_RE = /^regex[:：]/i;
      newEntries = newEntries.filter(function(ne) {
        if (!ne || typeof ne !== 'object') return true;
        const cmt = String(ne.comment || '');
        if (SB_ENTRY_BLOCK_RE.test(cmt)) {
          console.warn('[statusbar] 拦截状态栏模块条目，不写入世界书:', cmt);
          return false;
        }
        // 拦截 regex: 脚本配置误写为世界书条目
        if (REGEX_ENTRY_BLOCK_RE.test(cmt)) {
          console.warn('[sanitize] 拦截regex脚本配置条目，不写入世界书:', cmt);
          return false;
        }
        const cnt = String(ne.content || '');
        if (cnt.length > 50) {
          const hasSbCodeMarker = (cnt.indexOf('StatusPlaceHolderImpl') >= 0) ||
            (cnt.indexOf('waitGlobalInitialized') >= 0 && cnt.indexOf('eventOn') >= 0) ||
            (cnt.indexOf('/* === Step') >= 0 && cnt.indexOf('===') >= 0 && /Step\s*[2-7]/.test(cnt));
          if (hasSbCodeMarker && /状态栏|statusbar/i.test(cmt)) {
            console.warn('[statusbar] 拦截状态栏代码内容条目，不写入世界书:', cmt);
            return false;
          }
        }
        return true;
      });
      // ===== 防御 newEntries 里混入字符串（AI/用户误传 depth_prompt.prompt 直接进数组）=====
      newEntries = newEntries.map(function(ne) {
        if (typeof ne === 'string' && ne.trim()) {
          const firstLine = ne.split('\n')[0].trim().slice(0, 40) || '未命名文本块';
          console.warn('[mergePartial] newEntries含字符串元素，已包装为条目:', firstLine);
          return {
            comment: firstLine,
            content: ne
          };
        }
        return ne;
      });
      newEntries.forEach(function(ne) {
        if (!ne || typeof ne !== 'object') return;
        if (!ne.comment || !String(ne.comment).trim()) {
          if (ne.name && String(ne.name).trim()) {
            ne.comment = String(ne.name).trim();
          } else if (ne.title && String(ne.title).trim()) {
            ne.comment = String(ne.title).trim();
          } else if (ne.content && typeof ne.content === 'string') {
            const firstLine = ne.content.split('\n')[0].trim();
            const prefixMatch = firstLine.match(/^(<[^>]+>[^<\n]{0,40})/);
            if (prefixMatch) {
              ne.comment = prefixMatch[1].trim();
            } else if (firstLine.length <= 40) {
              ne.comment = firstLine;
            } else {
              ne.comment = '条目' + (existing.length + 1);
            }
          } else {
            ne.comment = '条目' + (existing.length + 1);
          }
        }
        // ===== 🐛修复#2.5：入存前剥去⟦⟧/【】等外层装饰括号，统一 entries.comment 风格，避免一会儿带括号一会儿不带 =====
        // （注意：保留内部的 <xxx> / [xxx] 前缀，只剥最外层装饰用括号；若剥完为空则保留原值）
        if (ne.comment && typeof ne.comment === 'string') {
          const stripped = _stripOuterBrackets(ne.comment);
          if (stripped && stripped.length > 0) ne.comment = stripped;
        }
        // ===== 🐛修复#2：命中删除屏障 → 整轮直接丢弃（既不新增也不更新）=====
        if (deletedCommentKeySet[normKey(ne.comment)]) {
          console.warn('[mergePartial·删除屏障] 丢弃命中删除声明的条目（用户已要求删除，即使AI重写内容也不写入）:', ne.comment);
          return;
        }
        const hasComment = !!(ne.comment && String(ne.comment).trim());
        const hasMeaningfulContent = !!(ne.content && String(ne.content).trim().length >= 20);
        if (!hasComment && !hasMeaningfulContent) return;

        // ===== ★MVU 条目命名规范化（用户实况：AI 输出 [MVU]更新规则/[MVU]输出格式/[MVU]占位提醒 等自创前缀，
        // 导致模板匹配/内容清洗/8条体检全链路认不出标准名 → 缺失误报 → AI 每轮重复生成 → 条目堆积）=====
        // 规则：核心名（剥前缀后 === 全名）命中标准核心名 → 纠正为标准 comment；普通自定义条目核心名不在此表，不受影响
        const _neC0 = String(ne.comment || '').trim();
        const _neCore0 = _entryCommentCore(_neC0);
        const _mvuStdName = {
          '更新规则': '[mvu_update]变量更新规则',
          '变量更新规则': '[mvu_update]变量更新规则',
          '输出格式': '[mvu_update]变量输出格式',
          '变量输出格式': '[mvu_update]变量输出格式',
          '格式强调': '[mvu_update]变量输出格式强调',
          '变量输出格式强调': '[mvu_update]变量输出格式强调',
          '初始变量': '[InitVar]初始变量',
          '变量初始化勿开': '[InitVar]初始变量',
          '占位提醒': '<状态栏>占位符提醒',
          '占位符提醒': '<状态栏>占位符提醒',
          '变量列表': '变量列表',
          '变量当前状态': '变量当前状态'
        }[_neCore0];
        if (_mvuStdName && _neC0.indexOf(_mvuStdName) !== 0) {
          console.warn('[Tab隔离·MVU] 条目命名纠正：「' + _neC0 + '」→「' + _mvuStdName + '」（自创前缀/非标准名会导致体检认不出、重复堆积）');
          ne.comment = _mvuStdName;
          changeLog.renamed = (changeLog.renamed || 0) + 1;
        }
        const tmpl = getEntryTemplate(ne.comment || '');
        // ⚠️ enabled 保留策略：模板显式配置 > AI 显式传值 > 更新时继承旧值 > 新增默认 true
        // （原先无条件设 true + Object.assign 覆盖，导致用户手动禁用的条目被任何 upsert 静默重新启用）
        const aiProvidedEnabled = ne.enabled !== undefined && ne.enabled !== null;
        if (tmpl && tmpl.enabled !== undefined) {
          ne.enabled = tmpl.enabled; // 模板显式配置优先（如 [InitVar] enabled=false）
        } else if (!aiProvidedEnabled) {
          delete ne.enabled; // 未指定：更新时继承旧值；新增时在 push 前统一补默认值
        }
        // ===== 🧹先清洗 MVU 条目 content 中混入的 enabled/content/comment 等配置字段 =====
        if (typeof ne.content === 'string') {
          // ★修复：先剥离可能误加的外层代码围栏
          ne.content = _stripEntryConfigFromContent(ne.comment || '', _stripCodeFence(ne.content));
        }
        // ===== 再规范化（确保规范化结果是最终值，不被后续清洗破坏）=====
        // ⚠️ 用核心名严格匹配（_entryCommentCore 剥前缀后 === 系统名），不再用宽泛子串 indexOf：
        // 原先 <自定义条目>变量当前状态使用说明 这类普通条目会被 normalizeVarListContent 无条件覆盖为固定串，内容被摧毁
        const neCore = _entryCommentCore(ne.comment || '');
        if (_isInitVarComment(ne.comment, ne.content)) {
          if (typeof ne.content === 'string') ne.content =normalizeInitVarContent(ne.content);
        }
          if ((neCore === '变量当前状态' || neCore === '变量列表') && typeof ne.content === 'string') {
          ne.content = normalizeVarListContent(ne.content);
        }
        // 变量输出格式/强调条目：强制使用固定模板，丢弃AI混入的变量值/配置字段
        if ((neCore === '变量输出格式' || neCore === '变量输出格式强调') && typeof ne.content === 'string') {
          ne.content = normalizeVarOutputFormatContent(ne.comment || '', ne.content);
        }
        // ★v280 第7条状态栏占位提醒：强制固定模板（rule + format: <StatusPlaceHolderImpl/>）
        if (neCore === '占位符提醒' && typeof ne.content === 'string') {
          ne.content = normalizeStatusPlaceholderContent(ne.content);
        }
        // 变量更新规则条目：规范化缩进/range格式/移除string的type字段
        if (neCore === '变量更新规则' && typeof ne.content === 'string') {
          ne.content = normalizeVarUpdateRuleContent(ne.content);
        }
        // 内容特征推断（与 applyOps upsert 同口径）：AI 没写的字段按 comment/content 语义补默认
        try {
          const _inf = inferEntryConfig(ne.comment || '', ne.content || '');
          const _isExtField = function(k) {
            return /^(depth|position|probability|useProbability|sticky|cooldown|delay|selectiveLogic|group|group_weight|prevent_recursion|exclude_recursion|delay_until_recursion|scan_depth|match_whole_words|role|vectorized|case_sensitive|outlet_name|automation_id|triggers|ignore_budget|addMemo)$/.test(k);
          };
          Object.keys(_inf).forEach(function(k) {
            if (_isExtField(k)) {
              ne.extensions = ne.extensions || {};
              if (ne.extensions[k] === undefined) ne.extensions[k] = _inf[k];
            } else if (ne[k] === undefined) {
              ne[k] = _inf[k];
            }
          });
        } catch (_) {}
        if (tmpl) {
          // MVU 系统条目（变量输出格式/变量输出格式强调/变量更新规则/InitVar/变量列表/第7条占位提醒）
          // 的 selective/constant 必须强制使用模板值；AI 经常误写 selective:true 或给常驻条目乱加触发词
          const isMvuSystemEntry = (neCore === '变量输出格式' || neCore === '变量输出格式强调' || neCore ==='变量更新规则' ||
            _isInitVarComment(ne.comment, ne.content) || (neCore === '变量当前状态' || neCore === '变量列表') ||
            (String(ne.comment || '').indexOf('状态栏') >= 0 && (String(ne.comment || '').indexOf('占位') >= 0 || String(ne.comment || '').indexOf('提醒') >= 0)) ||
            // ★与 checkMvu8Entries.has7 同口径：占位+提醒 双特征也是第7条（兼容 [MVU]占位提醒 等变体）
            (String(ne.comment || '').indexOf('占位') >= 0 && String(ne.comment || '').indexOf('提醒') >= 0));
          if (isMvuSystemEntry) {
            ne.selective = tmpl.selective;
            ne.constant = tmpl.constant;
            // ★修复（用户实况"占位符提醒的关键字也有问题"）：MVU 规范条目全部常驻（蓝灯），
            //   不需要 AI 自编触发词——关键字一律以模板为准（模板无 keys 则清空，防多余触发与权重错乱；
            //   模板有 keys 则套用正确关键字，如第7条 <状态栏>占位符提醒 的关键字）
            ne.keys = (tmpl.keys && Array.isArray(tmpl.keys)) ? tmpl.keys.slice() : [];
            ne.secondary_keys = [];
          } else {
            if (ne.selective === undefined) ne.selective = tmpl.selective;
            if (ne.constant === undefined) ne.constant = tmpl.constant;
          }
          // ★修复（用户实况：AI 生成 MVU 条目常写错 meta——position=0/order=100/漏 depth 等，
          //   导致效果偏离规范模板，如变量更新规则应为 position=4 depth=0 order=200）：
          //   MVU 规范条目的 insertion_order/position/depth 一律以模板为准（AI 显式错值也纠正），
          //   与 enabled/constant/selective 同口径。普通条目保持"AI 显式优先、未写才套模板"。
          if (isMvuSystemEntry) {
            ne.insertion_order = tmpl.order;
            ne.use_regex = tmpl.use_regex === undefined ? ne.use_regex : tmpl.use_regex;
            ne.secondary_keys = tmpl.secondary_keys || [];
          } else {
            if (ne.insertion_order === undefined) ne.insertion_order = tmpl.order;
            if (ne.use_regex === undefined) ne.use_regex = tmpl.use_regex;
            if (ne.secondary_keys === undefined) ne.secondary_keys = tmpl.secondary_keys || [];
          }
          if (!ne.extensions) ne.extensions = {};
          const ext = ne.extensions;
          if (isMvuSystemEntry) {
            ext.position = tmpl.position;
            ext.depth = tmpl.depth;
            ext.role = 0;
          } else {
            if (ext.position === undefined) ext.position = tmpl.position;
            if (ext.depth === undefined) ext.depth = tmpl.depth;
            if (ext.role === undefined) ext.role = 0;
          }
          if (ext.probability === undefined) ext.probability = tmpl.probability;
          if (ext.selectiveLogic === undefined) ext.selectiveLogic = tmpl.selectiveLogic;
          if (ext.prevent_recursion === undefined) ext.prevent_recursion = tmpl.prevent_recursion;
          if (ext.exclude_recursion === undefined) ext.exclude_recursion = tmpl.exclude_recursion;
          if (ext.delay_until_recursion === undefined) ext.delay_until_recursion = tmpl.delay_until_recursion;
          if (ext.sticky === undefined) ext.sticky = tmpl.sticky || 0;
          if (ext.cooldown === undefined) ext.cooldown = tmpl.cooldown;
          if (ext.delay === undefined) ext.delay = tmpl.delay;
          if (ext.match_whole_words === undefined) ext.match_whole_words = tmpl.match_whole_words;
          if (ext.scan_depth === undefined) ext.scan_depth = tmpl.scan_depth;
          if (ext.group === undefined) ext.group = tmpl.group;
          if (ext.group_weight === undefined) ext.group_weight = tmpl.group_weight;
          if (ext.useProbability === undefined) ext.useProbability = tmpl.useProbability;
        } else {
          if (ne.selective === undefined) ne.selective = true;
          if (ne.constant === undefined) ne.constant = false;
          if (!ne.extensions) ne.extensions = {
            position: 4,
            depth: 4,
            role: 0,
            probability: 100,
            selectiveLogic: 0,
            prevent_recursion: false,
            sticky: 0,
            cooldown: 0,
            delay: 0,
            group: '',
            group_weight: 100,
            useProbability: true
          };
        }
        // ⚠️修复：keys/secondary_keys 可能被 AI 写成字符串（如 "白娅,诗织"），统一归一化为数组
        if (typeof ne.keys === 'string') {
          ne.keys = ne.keys.split(/[,，、\n]/).map(function(k) {
            return k.trim();
          }).filter(function(k) {
            return k;
          });
        }
        if (typeof ne.secondary_keys === 'string') {
          ne.secondary_keys = ne.secondary_keys.split(/[,，、\n]/).map(function(k) {
            return k.trim();
          }).filter(function(k) {
            return k;
          });
        }
        if (!ne.keys) ne.keys = [];
        if (!ne.secondary_keys) ne.secondary_keys = [];
        // ===== ✅新增：processEntriesFn 空 keys 自动派生（mergePartial 路径的兜底）=====
        if (ne.keys.length === 0 && !(tmpl && tmpl.constant) && ne.constant !== true) {
          try {
            const dk = _deriveEntryKeys(ne.comment || '', tmpl, ne.content || '');
            if (dk && dk.length > 0) ne.keys = dk;
          } catch (e3) { logWarn("mergePartial", e3); }
        }

        const match = findMatchingEntry(ne, existing);
        if (match.index >= 0) {
          // 更新：深合并content优先（如果新content有内容就覆盖，没内容保留旧content）
          const oldEntry = existing[match.index];
          if (ne.content === undefined || String(ne.content).trim().length === 0) {
            const tmpContent = oldEntry.content;
            existing[match.index] = Object.assign({}, oldEntry, ne);
            existing[match.index].content = tmpContent;
          } else {
            existing[match.index] = Object.assign({}, oldEntry, ne);
          }
          // ⚠️ enabled 未显式指定时继承旧值（delete ne.enabled 后 Object.assign 不会覆盖，
          // 但 oldEntry 自身 enabled 为 undefined 的极端情况下兜底补 true）
          if (existing[match.index].enabled === undefined) existing[match.index].enabled = (oldEntry.enabled === undefined) ? true : oldEntry.enabled;
          // order 三向同步：AI 写的顶层 order 必须同步到 insertion_order 与 extensions.order，否则导出时 insertion_order 优先会吞掉新值
          if (ne.order !== undefined && ne.insertion_order === undefined) {
            ne.insertion_order = ne.order;
            existing[match.index].insertion_order = ne.order;
          }
          if (existing[match.index].insertion_order !== undefined) {
            existing[match.index].extensions = existing[match.index].extensions || {};
            existing[match.index].extensions.order = existing[match.index].insertion_order;
          }
          // ★3.1.65：反向同步——条目只在 extensions.order 里带顺序时，提升到 insertion_order，
          //   否则写酒馆时会被兜底成 100（预算裁剪顺序失效）
          if (existing[match.index].insertion_order === undefined) {
            const _eoBack = existing[match.index].extensions && existing[match.index].extensions.order;
            if (_eoBack !== undefined && _eoBack !== null) existing[match.index].insertion_order = _eoBack;
          }
          modified = true;
          changeLog.updated++;
        } else {
          if (ne.enabled === undefined) ne.enabled = true; // 新增条目默认启用
          // ★v317.4 新建 InitVar 初始值中性化（数字=0 / 其他=null；更新已有条目不干预）
          if (_isInitVarComment(ne.comment, ne.content) && typeof ne.content === 'string') {
            const _neuIc = neutralizeInitVarContent(ne.content);
            if (_neuIc && _neuIc.trim()) ne.content = _neuIc;
          }
          existing.push(ne);
          modified = true;
          changeLog.added++;
        }
      });
      cd.character_book.entries = existing;
    };

    // 顶层 entries 优先处理
    if (partial.entries && Array.isArray(partial.entries)) {
      processEntriesFn(partial.entries);
      delete partial.entries;
    }
    // character_book.entries 后处理
    if (partial.character_book && partial.character_book.entries && Array.isArray(partial.character_book.entries)) {
      processEntriesFn(partial.character_book.entries);
      delete partial.character_book.entries;
      if (Object.keys(partial.character_book).length === 0) delete partial.character_book;
    }

    // ================================================================
    // ===== 🐛修复#3：条目合并完成后统一执行删除（最后一道防线）=====
    // ================================================================
    // - comment 匹配使用规范化比较（trim + 大小写不敏感）
    // - 先删条目，再删其他字段（字段删除不影响 entries 索引）
    if (deletePaths.length > 0) {
      const entryPrefix = 'character_book.entries.';
      const fieldDeletes = [];
      const commentDeletionIndices = []; // 🐛修复：comment匹配删除收集索引，最后统一降序删除（数字索引已被拒绝，无需收集）
      deletePaths.forEach(function(path) {
        if (String(path).indexOf(entryPrefix) === 0) {
          const entryKey = String(path).slice(entryPrefix.length);
          if (cd.character_book && cd.character_book.entries) {
            const beforeLen = cd.character_book.entries.length;
            const idx = parseInt(entryKey);
            if (!isNaN(idx) && String(idx) === entryKey && idx >= 0 && idx < beforeLen) {
              // 🐛修复"优化清空条目"：禁止按数字索引删除。AI 只被教过用精确 comment 删除，
              // 它对卡片实时索引毫无认知（索引随合并/去重不断变化），按索引删除极易误删/连环删错，
              // 曾导致优化后整批条目消失。索引删除改为拒绝并上报，引导改用 comment。
              console.warn('[mergePartial] 拒绝数字索引删除（请改用精确comment）:', entryKey);
              changeLog._deleteFailures = changeLog._deleteFailures || [];
              changeLog._deleteFailures.push('条目索引#' + entryKey + '（已拒绝：索引不稳定，请使用条目精确名称 comment 删除）');
            } else {
              // 规范化比较：trim + 大小写不敏感 + 去装饰括号
              const nk = normKey(entryKey);
              const exactMatches = [];
              const fuzzyMatches = [];
              cd.character_book.entries.forEach(function(e, i) {
                const ek = normKey(e.comment);
                if (ek === nk && ek !== '') {
                  exactMatches.push(i);
                } else if (nk.length >= 6 && ek.length >= 6) {
                  if (ek.indexOf(nk) >= 0) fuzzyMatches.push(i);
                }
              });
              let toDelete = [];
              if (exactMatches.length > 1) {
                // ★3.2.8：同名多条（疑似重复）不再「一起删」——JSON deleted_entries 入口以前 toDelete=exactMatches
                //   会把两条同名条目一起删光（用户实况：自检后一条不留）。这里改为拒绝并点名，交给人确认。
                console.warn('[mergePartial] 删除"' + entryKey + '"精确命中' + exactMatches.length + '条同名条目，已拒绝（防止一次删光）');
                changeLog._deleteFailures = changeLog._deleteFailures || [];
                changeLog._deleteFailures.push(String(entryKey || '').slice(0, 120) + '（同名 ' + exactMatches.length +
                  ' 条：' + exactMatches.map(function(_ei) {
                    const _ee = cd.character_book.entries[_ei] || {};
                    return '#' + _ei + (typeof _ee.uid === 'number' ? ' uid=' + _ee.uid : '');
                  }).join('、') + '；已拒绝，请先人工确认唯一保留者）');
              } else if (exactMatches.length > 0) {
                toDelete = exactMatches;
              } else if (fuzzyMatches.length === 1) {
                toDelete = fuzzyMatches;
              } else if (fuzzyMatches.length > 1) {
                console.warn('[mergePartial] 删除关键词"' + entryKey + '"模糊匹配到' + fuzzyMatches.length + '条条目，为防止误删已跳过。请使用精确comment。');
                // 模糊匹配多条导致未删除，把失败 key 记下来，外层 Toast 会提醒用户
                changeLog._deleteFailures = changeLog._deleteFailures || [];
                changeLog._deleteFailures.push(String(entryKey || '').slice(0, 120) + '（模糊匹配到' + fuzzyMatches.length + '条，已跳过）');
              }
              // 精确匹配 / 模糊单条 路径下，如果依然没有任何 toDelete，同样记录失败（精确也完全没匹配到）
              if (toDelete.length === 0 && exactMatches.length === 0 && fuzzyMatches.length === 0) {
                changeLog._deleteFailures = changeLog._deleteFailures || [];
                changeLog._deleteFailures.push(String(entryKey || '').slice(0, 120) + '（未匹配到任何条目）');
              }
              // 🐛修复：不立即 splice，改为收集索引，最后统一删除
              for (let di = 0; di < toDelete.length; di++) {
                commentDeletionIndices.push(toDelete[di]);
              }
            }
          }
        } else {
          const rawPath = String(path);
          const knownTopFields = ['name', 'description', 'first_mes', 'system_prompt', 'personality', 'scenario', 'creator_notes', 'alternate_greetings'];
          if (/^\d+$/.test(rawPath)) {
            // 裸数字=不稳定索引，拒绝按索引删除并上报（与 entryPrefix 数字路径一致）
            console.warn('[mergePartial] 拒绝裸数字索引删除（请改用精确comment）:', rawPath);
            changeLog._deleteFailures = changeLog._deleteFailures || [];
            changeLog._deleteFailures.push('条目索引#' + rawPath + '（已拒绝：索引不稳定，请使用条目精确名称 comment 删除）');
          } else if (rawPath.indexOf('.') < 0 && knownTopFields.indexOf(rawPath) < 0 && cd.character_book && cd.character_book.entries) {
            const nrp = normKey(rawPath);
            for (let fi = 0; fi < cd.character_book.entries.length; fi++) {
              if (normKey(cd.character_book.entries[fi].comment) === nrp) {
                commentDeletionIndices.push(fi); // 🐛修复：收集而非立即删
                break;
              }
            }
          } else {
            fieldDeletes.push(path);
          }
        }
      });
      // 🐛修复：comment匹配索引统一降序删除（数字索引删除已被拒绝，无 numericIndices 参与）
      const allEntryDeletions = commentDeletionIndices;
      if (allEntryDeletions.length > 0) {
        // 降序排序
        allEntryDeletions.sort(function(a, b) {
          return b - a;
        });
        // 去重（降序后相邻重复）
        const uniqueIdx = [];
        allEntryDeletions.forEach(function(n) {
          if (uniqueIdx.indexOf(n) < 0) uniqueIdx.push(n);
        });
        uniqueIdx.forEach(function(uIdx) {
          if (uIdx < cd.character_book.entries.length) {
            // ★v200 观察策略：mergePartial 删除前先登记该条目的真实 comment（删除后无法再取）
            try {
              const _delE = cd.character_book.entries[uIdx];
              if (_delE && _delE.comment) _hObserveAbsent('entry:' + String(_delE.comment).toLowerCase());
            } catch (_) {}
            cd.character_book.entries.splice(uIdx, 1);
            modified = true;
            changeLog.deleted++;
          }
        });
      }
      fieldDeletes.forEach(function(p) {
        const parts = String(p).split('.');
        let node = cd;
        for (let i = 0; i < parts.length - 1; i++) {
          if (!node || typeof node !== 'object' || !(parts[i] in node)) {
            node = null;
            break;
          }
          node = node[parts[i]];
        }
        if (node && typeof node === 'object' && parts[parts.length - 1] in node) {
          delete node[parts[parts.length - 1]];
          modified = true;
          changeLog.deleted++;
        }
      });
    }
    delete partial._nochange;

    const fields = ['name', 'description', 'personality', 'scenario', 'first_mes', 'mes_example', 'nickname', 'creator_notes', 'system_prompt', 'creator', 'character_version', 'alternate_greetings', 'group_only_greetings'];
    fields.forEach(function(f) {
      if (partial[f] !== undefined) {
        const val = partial[f];
        const oldVal = cd[f];
        if (f === 'first_mes' || f === 'description') {
          // 放宽占位符过滤：只有同时满足「文本非常短(<80字)」+「整段内容几乎全是占位词」时才跳过
          if (typeof val === 'string') {
            const vTrim = val.trim();
            if (vTrim.length < 80) {
              const hasPlaceholder = /正文已在上方|见上方|参见上文|见上文|已在上方|请见上文/.test(vTrim);
              const isOnlyPlaceholder = vTrim.length < 30 && hasPlaceholder;
              if (isOnlyPlaceholder) return;
            }
          }
          // 极短内容且仅含"输出"提示词时跳过（长度<30字+含「已输出/上文输出/见上文输出」）
          if (typeof val === 'string' && val.trim().length < 30 && /(已输出|上文输出|见上文.*输出)/.test(val)) {
            return;
          }
        }
        if (JSON.stringify(oldVal) !== JSON.stringify(val)) {
          cd[f] = val;
          modified = true;
          changeLog.fieldUpdates++;
          changeLog._fieldNames = changeLog._fieldNames || [];
          if (changeLog._fieldNames.indexOf(f) < 0) changeLog._fieldNames.push(f);
        }
      }
    });

    if (partial.depth_prompt !== undefined) {
      cd.extensions = cd.extensions || {};
      // 防御：旧卡 extensions.depth_prompt / depth_prompt 可能是字符串（非空字符串 truthy，|| 不会替换）
      // 或更严重：JSON.stringify 后的字符串对象，导致 ".depth = ..." 抛 "Cannot create property 'depth' on string"
      cd.extensions.depth_prompt = normalizeDepthPrompt(cd.extensions.depth_prompt, 0);
      cd.depth_prompt = normalizeDepthPrompt(cd.depth_prompt, 0);
      const dp = partial.depth_prompt;
      let dpModified = false;
      if (typeof dp === 'string') {
        if (dp.trim().length > 0 && cd.extensions.depth_prompt.prompt !== dp) {
          cd.extensions.depth_prompt.prompt = dp;
          cd.depth_prompt.prompt = dp;
          dpModified = true;
        }
      } else if (dp && typeof dp === 'object') {
        if (dp.prompt !== undefined && typeof dp.prompt === 'string') {
          // 放宽：允许空字符串（显式清空），只有 undefined 才跳过
          if (cd.extensions.depth_prompt.prompt !== dp.prompt) {
            cd.extensions.depth_prompt.prompt = dp.prompt;
            cd.depth_prompt.prompt = dp.prompt;
            dpModified = true;
          }
        }
        if (dp.depth !== undefined && typeof dp.depth === 'number' && dp.depth >= 0 && cd.extensions.depth_prompt.depth !== dp.depth) {
          cd.extensions.depth_prompt.depth = dp.depth;
          cd.depth_prompt.depth = dp.depth;
          dpModified = true;
        }
        if (dp.role !== undefined && ['system', 'user', 'assistant', 0, 1, 2].indexOf(dp.role) >= 0 && cd.extensions.depth_prompt.role !== dp.role) {
          cd.extensions.depth_prompt.role = dp.role;
          cd.depth_prompt.role = dp.role;
          dpModified = true;
        }
      }
      if (dpModified) {
        modified = true;
        changeLog.fieldUpdates++;
      }
      delete partial.depth_prompt;
    }

    // ---- 智能合并 regex_scripts：支持增量更新、按名替换、_action:delete ----
    // ⚠️ MVU固定正则白名单拦截：正则1-5（仅格式思维链/只发送最新2楼变量更新/[美化]变量完成/[美化]变量更新中/[不发送]隐藏状态栏标记）
    //   由写卡器导出时自动注入，禁止AI写入cardData（避免导出时重复注入2份）
    //   只允许AI修改：正则6 [美化]MVU状态栏（id=mvu-status-bar 或 StatusPlaceHolderImpl + markdownOnly + 非promptOnly）
    const MVU_FIXED_REGEX_IDS = {
      'd668c8a6-fa6a-444d-a5d6-8f68b73a3c36': '仅格式思维链',
      '5bb4b588-23ca-4564-8df5-882104eff764': '只发送最新2楼的变量更新',
      '6fb572ae-a9ea-436d-9779-ad100f1ff7f5': '[美化]变量完成',
      'bf1b7441-5cf1-426d-bd6c-911332be9923': '[美化]变量更新中',
      'mvu-status-hide': '[不发送]隐藏状态栏标记'
    };

    function isFixedMvuRegex(r) {
      if (!r) return false;
      if (r.id && MVU_FIXED_REGEX_IDS[r.id]) return true;
      const rxFind = String(r.findRegex || '');
      const scriptName = String(r.scriptName || r.name || '');
      // 固定正则特征匹配（兜底，防止AI改id）
      if (rxFind.indexOf('Analysis') >= 0 && r.promptOnly) return true; // 正则1
      if (rxFind.indexOf('UpdateVariable') >= 0 && r.promptOnly) return true; // 正则2
      if (rxFind.indexOf('UpdateVariable') >= 0 && r.markdownOnly && !r.promptOnly) return true; // 正则3/4
      if (rxFind.indexOf('StatusPlaceHolderImpl') >= 0 && r.promptOnly && !r.markdownOnly) return true; // 正则5
      return false;
    }

    function isAllowedMvuRegex(r) {
      if (!r) return false;
      if (r.id === 'mvu-status-bar') return true;
      const rxFind = String(r.findRegex || '');
      if (rxFind.indexOf('StatusPlaceHolderImpl') >= 0 && r.markdownOnly && !r.promptOnly) return true; // 正则6 美化状态栏
      return false;
    }
    const mergeRegexScripts = function(newRxList) {
      if (!Array.isArray(newRxList)) return;
      cd.extensions = cd.extensions || {};
      let existingRx = cd.extensions.regex_scripts || [];
      const beforeSnapshot = JSON.stringify(existingRx);
      newRxList.forEach(function(s) {
        if (!s || typeof s !== 'object') return;
        // === MVU固定正则拦截：删除请求也拦截（固定正则由写卡器注入，AI无权删除）===
        if (isFixedMvuRegex(s)) {
          const blockName = (s.id && MVU_FIXED_REGEX_IDS[s.id]) || s.scriptName || s.name || '(MVU固定正则)';
          console.warn('[Tab隔离·MVU] 拦截写入：MVU固定正则「' + blockName + '」由写卡器导出时自动注入，无需AI写入cardData，避免重复。');
          changeLog._mvuFixedRegexBlocked = (changeLog._mvuFixedRegexBlocked || 0) + 1;
          return;
        }
        // === 白名单放行：允许写入的MVU正则只有 [美化]MVU状态栏（正则6）===
        // 其他不属于 MVU 固定正则 / 不属于 MVU 状态栏 的自定义正则也允许（如角色剧情替换等）
        const isMvuRelatedRegex = isFixedMvuRegex(s) || isAllowedMvuRegex(s);
        if (isMvuRelatedRegex && !isAllowedMvuRegex(s)) {
          console.warn('[Tab隔离·MVU] 拦截写入：非白名单MVU正则被丢弃:', s.scriptName || s.id || s.findRegex);
          return;
        }
        // 删除：_action:delete 或 delete:true
        if (s._action === 'delete' || s._action === 'remove' || s.delete === true) {
          // 先检查目标是否是固定正则，是的话也拦截删除
          if (isFixedMvuRegex({
              id: s.id,
              scriptName: s.scriptName,
              name: s.name,
              findRegex: s.findRegex,
              promptOnly: true,
              markdownOnly: true
            })) {
            console.warn('[Tab隔离·MVU] 拦截删除：MVU固定正则由写卡器注入，AI无权删除。');
            return;
          }
          const beforeLen = existingRx.length;
          existingRx = existingRx.filter(function(es) {
            // 固定正则即使 id/name 匹配也不允许被删
            if (isFixedMvuRegex(es)) return true;
            if (s.id && es.id === s.id) return false;
            if (s.scriptName && es.scriptName === s.scriptName) return false;
            if (s.name && !es.scriptName && es.name === s.name) return false;
            // 关键词匹配删除
            if (s.findRegex && es.findRegex === s.findRegex) return false;
            return true;
          });
          if (existingRx.length !== beforeLen) {
            changeLog.deleted += (beforeLen - existingRx.length);
          }
          return;
        }
        // ★键名别名归一化：AI 可能输出 regex= / replacement= 变体（旧 JSON 路径兼容）
        if (s.regex !== undefined && s.findRegex === undefined) s.findRegex = s.regex;
        if (s.replacement !== undefined && s.replaceString === undefined) s.replaceString = s.replacement;
        if (s.find !== undefined && s.findRegex === undefined) s.findRegex = s.find;
        if (s.replace !== undefined && s.replaceString === undefined) s.replaceString = s.replace;
        // ★字段级编辑：只要提供了至少一个有效配置字段就处理（不强制 findRegex，支持只改 replaceString 等单项）
        const _hasAnyField = s.replaceString !== undefined || s.findRegex ||
          s.placement !== undefined || s.markdownOnly !== undefined || s.promptOnly !== undefined ||
          s.disabled !== undefined || s.runOnEdit !== undefined || s.minDepth !== undefined || s.maxDepth !== undefined;
        if (!_hasAnyField) return;
        // 更新/新增：按 id 或 scriptName/name 或 findRegex 匹配
        const idx = existingRx.findIndex(function(es) {
          if (s.id && es.id === s.id) return true;
          if (s.scriptName && es.scriptName === s.scriptName) return true;
          if (s.name && !es.scriptName && es.name === s.name) return true;
          if (s.findRegex && es.findRegex === s.findRegex) return true;
          return false;
        });
        if (idx >= 0) {
          existingRx[idx] = Object.assign({}, existingRx[idx], s);
          delete existingRx[idx]._action;
          // ★v197 观察策略：mergePartial 正则更新登记观察（写即观察）
          const _rxNameU = String((existingRx[idx].scriptName || existingRx[idx].name || existingRx[idx].id || '')).toLowerCase();
          if (existingRx[idx].replaceString !== undefined) _hObservePresent('regex:' + _rxNameU + ':replaceString', String(existingRx[idx].replaceString || ''));
          if (existingRx[idx].findRegex !== undefined) _hObservePresent('regex:' + _rxNameU + ':findRegex', String(existingRx[idx].findRegex || ''));
          // ★v198 修复：#4 diff 反馈在 mergePartial 正则更新路径也生效（字段级：旧值→新值）
          try {
            const _rxOld = Object.assign({}, existingRx[idx]);
            const _rxOldRs = _rxOld.replaceString === undefined ? undefined : String(_rxOld.replaceString || '');
            if (s.replaceString !== undefined && _rxOldRs !== undefined) {
              const _rxDiff = _buildEditHunkDiff(_rxOldRs, String(s.replaceString || ''), 'regex:' + _rxNameU + '.replaceString', '更新');
              if (_rxDiff) { changeLog._editDiffs = changeLog._editDiffs || []; changeLog._editDiffs.push(_rxDiff); }
            }
            const _rxOldFr = _rxOld.findRegex === undefined ? undefined : String(_rxOld.findRegex || '');
            if (s.findRegex !== undefined && _rxOldFr !== undefined) {
              const _rxDiff2 = _buildEditHunkDiff(_rxOldFr, String(s.findRegex || ''), 'regex:' + _rxNameU + '.findRegex', '更新');
              if (_rxDiff2) { changeLog._editDiffs = changeLog._editDiffs || []; changeLog._editDiffs.push(_rxDiff2); }
            }
          } catch (_) {}
          changeLog.updated++;
        } else {
          existingRx.push(s);
          // ★v197 观察策略：mergePartial 正则新建即观察
          const _rxNameN = String((s.scriptName || s.name || s.id || '')).toLowerCase();
          if (s.replaceString !== undefined) _hObservePresent('regex:' + _rxNameN + ':replaceString', String(s.replaceString || ''));
          if (s.findRegex !== undefined) _hObservePresent('regex:' + _rxNameN + ':findRegex', String(s.findRegex || ''));
          changeLog.added++;
        }
      });
      cd.extensions.regex_scripts = existingRx;
      if (JSON.stringify(existingRx) !== beforeSnapshot) modified = true;
    };

    let _topRegexScriptsProcessed = false; // 🐛修复：标记顶层 regex_scripts 是否已处理，防止 extensions 内的副本二次合并
    if (partial.regex_scripts !== undefined) {
      mergeRegexScripts(partial.regex_scripts);
      delete partial.regex_scripts;
      _topRegexScriptsProcessed = true;
    }

    // 名称变化时自动更新世界书名称
    if (partial.name && cd.character_book) {
      // 参考文件中 character_book 不包含 name 字段，此处无需更新
    }

    if (partial.extensions) {
      cd.extensions = cd.extensions || {};
      for (const ek in partial.extensions) {
        if (partial.extensions.hasOwnProperty(ek)) {
          if (ek === 'depth_prompt') {
            // 顶层已处理过 depth_prompt（delete partial.depth_prompt 已执行），这里仅当 partial.extensions 有独立配置时处理
            // 防御：旧卡 extensions.depth_prompt 可能是字符串（非空字符串 truthy，|| 不会替换）
            // 或 JSON.stringify 后的字符串对象，需要反序列化为对象
            cd.extensions.depth_prompt = normalizeDepthPrompt(cd.extensions.depth_prompt, 0);
            const dp2 = partial.extensions.depth_prompt;
            const beforeDp = JSON.stringify(cd.extensions.depth_prompt);
            if (typeof dp2 === 'string') {
              if (dp2.trim().length > 0) cd.extensions.depth_prompt.prompt = dp2;
            } else if (dp2 && typeof dp2 === 'object') {
              if (dp2.prompt !== undefined) cd.extensions.depth_prompt.prompt = dp2.prompt;
              if (dp2.depth !== undefined && typeof dp2.depth === 'number' && dp2.depth >= 0) cd.extensions.depth_prompt.depth = dp2.depth;
              if (dp2.role !== undefined) cd.extensions.depth_prompt.role = dp2.role;
            }
            if (JSON.stringify(cd.extensions.depth_prompt) !== beforeDp) {
              modified = true;
              changeLog.fieldUpdates++;
            }
          } else if (ek === 'regex_scripts') {
            // 🐛修复：用标记判断顶层是否已处理，不能用 === undefined（因 delete 后恒为 undefined）
            if (!_topRegexScriptsProcessed) mergeRegexScripts(partial.extensions.regex_scripts);
          } else if (ek === 'tavern_helper') {
            // 修复版：支持脚本删除 / 按 id/name 替换，不再只追加
            // ⚠️ MVU固定脚本白名单拦截：bundle.js（MVU本体）由写卡器自动注入，
            //   禁止AI写入cardData（避免导出时重复注入2份）
            //   允许AI修改：变量结构 (id=mvu-schema 或 name='变量结构' 或 含 mvu_zod)、WTC（世界书调用，AI按需生成）
            function isAllowedMvuScript(scr) {
              if (!scr) return false;
              if (scr.id === 'mvu-schema') return true;
              if (String(scr.name || '').indexOf('变量结构') >= 0) return true;
              if (String(scr.content || '').indexOf('mvu_zod') >= 0) return true;
              // WTC（世界书调用）由 AI 按需生成，允许修改
              if (scr.id === 'wtc-lorebook-call') return true;
              if (String(scr.content || '').indexOf('LorebookToolCall') >= 0) return true;
              return false;
            }
            if (partial.extensions[ek] && typeof partial.extensions[ek] === 'object') {
              cd.extensions = cd.extensions || {};
              if (!cd.extensions[ek]) cd.extensions[ek] = {
                scripts: [],
                variables: {}
              };
              const thBefore = JSON.stringify(cd.extensions[ek]);
              // === scripts：支持替换/删除/追加 ===
              let thScripts = cd.extensions[ek].scripts || [];
              const newTHScripts = partial.extensions[ek].scripts || [];
              // 如果 AI 明确输出 _action:reset 或 scripts 显式置空数组，允许清空（用于「重写 tavern_helper」场景）
              const resetScripts = partial.extensions[ek]._action === 'reset' || partial.extensions[ek].reset_scripts === true;
              if (resetScripts) {
                thScripts = [];
              }
              newTHScripts.forEach(function(ns) {
                if (!ns || typeof ns !== 'object') return;
                // === MVU固定脚本拦截：写入请求也拦截（固定脚本由写卡器注入，AI无权写入/删除）===
                if (isFixedMvuScript(ns)) {
                  const blockName = (ns.id && MVU_FIXED_SCRIPT_IDS[ns.id]) || ns.name || '(MVU固定脚本)';
                  console.warn('[Tab隔离·MVU] 拦截写入：MVU固定脚本「' + blockName + '」由写卡器导出时自动注入，无需AI写入cardData，避免重复。');
                  changeLog._mvuFixedScriptBlocked = (changeLog._mvuFixedScriptBlocked || 0) + 1;
                  return;
                }
                // === 白名单放行：只允许 [变量结构] 被AI写入 ===
                // 其他不属于 MVU 固定脚本 / 不属于 MVU 变量结构 的自定义脚本也允许
                const isMvuRelatedScript = isFixedMvuScript(ns) || isAllowedMvuScript(ns);
                if (isMvuRelatedScript && !isAllowedMvuScript(ns)) {
                  console.warn('[Tab隔离·MVU] 拦截写入：非白名单MVU脚本被丢弃:', ns.name || ns.id);
                  return;
                }
                if (ns._action === 'delete' || ns._action === 'remove' || ns.delete === true) {
                  // ★区分整脚本删除 vs 行级段删除（像IDE删代码段）：
                  //   content 含实际代码段的 _action:delete/remove → 行级段删除（落向下方的行级分支）
                  //   content 为空 / 旧格式 delete:true → 整脚本删除（移除整个脚本）
                  const _delBodyT = String(ns.content || '').replace(/^_action:\s*(?:delete|remove)\s*[\r\n]+/gm, '').trim();
                  const _delIsLineEdit = !ns.delete && _delBodyT.length > 0;
                  if (!_delIsLineEdit) {
                    // 先检查目标是否是固定脚本，是的话拦截删除
                    if (isFixedMvuScript({
                        id: ns.id,
                        name: ns.name,
                        content: ns.content
                      })) {
                      console.warn('[Tab隔离·MVU] 拦截删除：MVU固定脚本由写卡器注入，AI无权删除。');
                      return;
                    }
                    thScripts = thScripts.filter(function(es) {
                      // 固定脚本即使 id/name 匹配也不允许被删
                      if (isFixedMvuScript(es)) return true;
                      if (ns.id && es.id === ns.id) return false;
                      if (ns.name && es.name === ns.name) return false;
                      return true;
                    });
                    return;
                  }
                  // _delIsLineEdit：行级段删除，落到下方行级分支（replace/delete 分支已实现）
                }
                // ★v190 只读工具（mergePartial 入口）：read 看区间原文 / search 全局搜索（不产生修改）
                if (ns._action === 'read' || ns._action === 'search') {
                  if (ns._action === 'search') {
                    const _kwS = String(ns.content || '').match(/^_search:[ \t]*(.+)$/m) || String(ns.content || '').match(/^_find:[ \t]*(.+)$/m);
                    if (_kwS && _kwS[1].trim()) {
                      const _sr = _searchCodeInCard(cd, _kwS[1].trim(), 30);
                      changeLog._searchResults = changeLog._searchResults || [];
                      changeLog._searchResults.push('关键词「' + _sr.kw + '」命中 ' + _sr.hits.length + ' 处：\n' +
                        (_sr.hits.length ? _sr.hits.join('\n') : '（无命中——换个关键词）'));
                      changeLog._readOnlyActions = true;
                    } else {
                      changeLog._scriptEditFailures = changeLog._scriptEditFailures || [];
                      changeLog._scriptEditFailures.push('⟦search⟧ 搜索失败——缺关键词：content 写 `_action: search` + `_search: 要找的词`');
                    }
                    return;
                  }
                  const _rdIdx = thScripts.findIndex(function(es) {
                    return (ns.id && es.id === ns.id) || (ns.name && es.name === ns.name);
                  });
                  if (_rdIdx < 0) {
                    changeLog._scriptEditFailures = changeLog._scriptEditFailures || [];
                    changeLog._scriptEditFailures.push('⟦' + (ns.name || ns.id) + '⟧ 查看失败——目标脚本不存在（请核对脚本名）');
                    return;
                  }
                  const _rdBodyM = String(ns.content || '').match(_LINES_RANGE_RE);
                  // ★v312：显式 _lines: a-b 区间按区间长度读（封顶 500），不再固定 60 行——
                  //   大资产（状态栏HTML ~454 行 / 长脚本）一次 read 全量，AI 才能拿到真实行号做行级编辑
                  //   （旧 60 行上限 → AI 分段盲读、行号对不上，行级替换体感不顺利）
                  const _rdMax1 = (_rdBodyM && _rdBodyM[1] && _rdBodyM[2]) ? Math.min(500, Math.max(1, parseInt(_rdBodyM[2], 10) - parseInt(_rdBodyM[1], 10) + 1)) : 60;
                  const _rdRes = _readLinesWithNumbers(thScripts[_rdIdx].content || '',
                    _rdBodyM ? _rdBodyM[1] : 1, _rdBodyM && _rdBodyM[2] ? _rdBodyM[2] : null, _rdMax1);
                  // ★v197 harness 观察策略：mergePartial 入口 read 同样登记"已见 + 版本戳"
                  _hObservePresent('script:' + String((ns.name || ns.id || '')).toLowerCase(), thScripts[_rdIdx].content || '');
                  changeLog._readResults = changeLog._readResults || [];
                  changeLog._readResults.push('⟦' + (ns.name || ns.id) + '⟧ 第' + _rdRes.from + '-' + _rdRes.to + '行 / 共' + _rdRes.total + '行' +
                    (_rdRes.truncated ? '（本次读取区间已按单次 500 行上限截断，请继续下一页）' : '') + '｜版本 ' +
                    _hVersionStamp('script:' + String((ns.name || ns.id || '')).toLowerCase()) +
                    '（编辑时加 `_version: 上面这串` 可防基于旧版本覆盖）：\n' + _rdRes.text);
                  changeLog._readOnlyActions = true;
                  return;
                }
                if (ns._action === 'replace' || ns._action === 'delete' || ns._action === 'insert' || ns._action === 'insert_before') {
                  // ★脚本行级编辑（mergePartial 入口，v184 扩展 insert/insert_before 任意位置插入）：
                  //   按代码段增删改，不整体重写（IDE式增删改查）
                  const tIdx = thScripts.findIndex(function(es) {
                    return (ns.id && es.id === ns.id) || (ns.name && es.name === ns.name);
                  });
                  if (tIdx >= 0) {
                    const _body = String(ns.content || '')
                      .replace(/^_action:\s*(?:replace|delete|insert|insert_before)\s*[\r\n]+/gm, '')
                      .replace(/^_field:\s*[a-zA-Z_]+\s*[\r\n]+/gm, '') // ★v188 与applyOps对齐：剥离误写的 _field: 行
                      .trim();
                    const _target = thScripts[tIdx].content || '';
                    // ★v188 统一编辑执行器：漂移补偿 + 编辑回显 + 语法体检（v184 原先只做鲁棒匹配）
                    const _res = _execCodeSegmentEdit(changeLog, 'script', String(ns.name || ns.id || '脚本'),
                      'script:' + String(ns.name || ns.id || '').toLowerCase(), _target, ns._action, _body);
                    if (_res.ok) {
                      thScripts[tIdx].content = _res.content;
                      modified = true;
                      changeLog.updated++;
                    } else {
                      console.warn('[Tab隔离·脚本] 行级编辑失败：⟦' + (ns.name || ns.id) + '⟧ ' + _res.error);
                      // ★v183 失败必须反馈：写入 changeLog 供 ReAct 观察告诉 AI（原先静默失败）
                      changeLog._scriptEditFailures = changeLog._scriptEditFailures || [];
                      changeLog._scriptEditFailures.push('⟦' + (ns.name || ns.id) + '⟧ ' + (ns._action === 'delete' ? '删除' : ns._action === 'replace' ? '替换' : '插入') + _res.error);
                    }
                  }
                  return;
                }
                if (ns._action === 'append') {
                  // ★大型脚本分段追加（mergePartial 入口）：新段拼接到同名脚本末尾，保留旧内容
                  const appendIdx = thScripts.findIndex(function(es) {
                    return (ns.id && es.id === ns.id) || (ns.name && es.name === ns.name);
                  });
                  if (appendIdx >= 0) {
                    const _seg = String(ns.content || '').replace(/^_action:\s*append\s*[\r\n]+/gm, '').trim();
                    const _oldAppend = String(thScripts[appendIdx].content || '');
                    // ★v190 edit-lint-rollback：追加段把语法从好改坏 → 回滚不落盘
                    const _appRbM = _rollbackGuard(changeLog, 'script', String(ns.name || ns.id || '脚本'), _oldAppend, _oldAppend + '\n' + _seg, null, '');
                    if (_appRbM) {
                      changeLog._scriptEditFailures = changeLog._scriptEditFailures || [];
                      changeLog._scriptEditFailures.push('⟦' + (ns.name || ns.id) + '⟧ 追加' + _appRbM.error);
                      return;
                    }
                    thScripts[appendIdx].content = _oldAppend + '\n' + _seg;
                    // ★v188 语法体检（追加后全文检查）
                    _syntaxCheckAfterEdit(changeLog, 'script', String(ns.name || ns.id || '脚本'), _oldAppend, thScripts[appendIdx].content);
                  } else {
                    const _ns2 = Object.assign({}, ns);
                    delete _ns2._action;
                    thScripts.push(_ns2);
                    // ★v188 新建脚本同样体检
                    _syntaxCheckAfterEdit(changeLog, 'script', String(ns.name || ns.id || '脚本'), '', String(_ns2.content || ''));
                  }
                  return;
                }
                const existsIdx = thScripts.findIndex(function(es) {
                  return (ns.id && es.id === ns.id) || (ns.name && es.name === ns.name);
                });
                if (existsIdx >= 0) {
                  // ★v185 整体重写守卫（mergePartial JSON路径）：老脚本被整段覆盖但只改了几十行 → 违规反馈
                  const _oldMp = String(thScripts[existsIdx].content || '');
                  const _newMp = String(ns.content || '');
                  // ★v190 edit-lint-rollback：整体重写把语法从好改坏 → 回滚不落盘
                  if (ns.content !== undefined) {
                    const _rwRbM = _rollbackGuard(changeLog, 'script', String(ns.name || ns.id || '脚本'), _oldMp, _newMp, null, '');
                    if (_rwRbM) {
                      changeLog._scriptEditFailures = changeLog._scriptEditFailures || [];
                      changeLog._scriptEditFailures.push('⟦' + (ns.name || ns.id) + '⟧ 整体重写' + _rwRbM.error);
                      return;
                    }
                  }
                  if (_oldMp.trim() && _newMp.trim()) {
                    const _dsMp = _diffLinesStat(_oldMp, _newMp);
                    if (_dsMp && _dsMp.sameRatio >= 0.6 && _dsMp.changed >= 3) {
                      changeLog._fullRewriteWarnings = changeLog._fullRewriteWarnings || [];
                      changeLog._fullRewriteWarnings.push('⟦' + (ns.name || ns.id) + '⟧ 脚本被整体重写（' + _dsMp.total + ' 行里只改了 ' + _dsMp.changed + ' 行，' + Math.round(_dsMp.sameRatio * 100) + '% 内容没变）——本轮已保存，但违反行级编辑协议；连续整体重写是"修了又没"的根因（用户已多次要求行级替换），下次同等改动必须用 _action: replace 只输出改动的行');
                    }
                    // ★v299 修复语义强制回执（mergePartial 路径，同 applyScriptOp）
                    if (typeof lastUserInput === 'string' && /修复|修一下|修不好|修不了|又没了|还是没有|没反应|不见了|再修|怎么.*没了|不显示|不能用|还是没|重新弄/.test(lastUserInput)) {
                      changeLog._scriptEditFailures = changeLog._scriptEditFailures || [];
                      changeLog._scriptEditFailures.push('⛔⟦' + (ns.name || ns.id || '脚本') + '⟧ 用户本次是修复请求（"' + lastUserInput.replace(/\s+/g, ' ').slice(0, 40) + '"）却整体重写整脚本——必须改用 `_action: read` 看真实源码后行级编辑（`_action: replace`/`insert`/`delete` + `_lines:` 行号）只改问题行');
                    }
                  }
                  thScripts[existsIdx] = Object.assign({}, thScripts[existsIdx], ns);
                  delete thScripts[existsIdx]._action;
                  // ★v197 观察策略：mergePartial 脚本更新登记观察（写即观察）
                  _hObservePresent('script:' + String((ns.name || ns.id || '')).toLowerCase(), String(thScripts[existsIdx].content || ''));
                  if (!changeLog._editedAssets) changeLog._editedAssets = [];
                  const _mpKey = 'script:' + String((ns.name || ns.id || '')).toLowerCase();
                  if (changeLog._editedAssets.indexOf(_mpKey) < 0) changeLog._editedAssets.push(_mpKey);
                  // ★v198 修复：#4 diff 反馈在 mergePartial 整体更新路径也生效（原来只有行级编辑走 _execCodeSegmentEdit 才有 diff）
                  try {
                    const _mpDiff = _buildEditHunkDiff(_oldMp, String(thScripts[existsIdx].content || ''), 'script:' + (ns.name || ns.id || '脚本'), '更新');
                    if (_mpDiff) {
                      changeLog._editDiffs = changeLog._editDiffs || [];
                      changeLog._editDiffs.push(_mpDiff);
                    }
                  } catch (_) {}
                  // ★v188 语法体检（整体重写后）
                  _syntaxCheckAfterEdit(changeLog, 'script', String(ns.name || ns.id || '脚本'), _oldMp, String(thScripts[existsIdx].content || ''));
                } else {
                  thScripts.push(ns);
                  // ★v197 观察策略：mergePartial 脚本新建即观察
                  _hObservePresent('script:' + String((ns.name || ns.id || '')).toLowerCase(), String(ns.content || ''));
                  if (!changeLog._editedAssets) changeLog._editedAssets = [];
                  const _mpKey2 = 'script:' + String((ns.name || ns.id || '')).toLowerCase();
                  if (changeLog._editedAssets.indexOf(_mpKey2) < 0) changeLog._editedAssets.push(_mpKey2);
                  // ★v188 新建脚本同样体检
                  _syntaxCheckAfterEdit(changeLog, 'script', String(ns.name || ns.id || '脚本'), '', String(ns.content || ''));
                }
              });
              cd.extensions[ek].scripts = thScripts;
              // === variables：支持删除/替换 ===
              if (partial.extensions[ek].variables) {
                const vars = partial.extensions[ek].variables;
                if (vars && typeof vars === 'object') {
                  const curVars = cd.extensions[ek].variables || {};
                  // 支持 { key: null } 或 { key: {_action:"delete"} } 表示删除
                  Object.keys(vars).forEach(function(vk) {
                    if (vars[vk] === null || vars[vk] === undefined || (vars[vk] && typeof vars[vk] === 'object' && (vars[vk]._action === 'delete' || vars[vk].delete === true))) {
                      if (vk in curVars) delete curVars[vk];
                    } else {
                      curVars[vk] = vars[vk];
                    }
                  });
                  cd.extensions[ek].variables = curVars;
                }
              }
              if (JSON.stringify(cd.extensions[ek]) !== thBefore) {
                modified = true;
                changeLog.fieldUpdates++;
              }
            }
          } else {
            if (JSON.stringify(cd.extensions[ek]) !== JSON.stringify(partial.extensions[ek])) {
              cd.extensions[ek] = partial.extensions[ek];
              modified = true;
              changeLog.fieldUpdates++;
            }
          }
        }
      }
    }
    // 注意：character_book.entries 已在前面的 processEntriesFn 中处理（避免双路径重复合并）
    // 此处仅处理 character_book 下除 entries 以外的其他字段
    if (partial.character_book && typeof partial.character_book === 'object') {
      cd.character_book = cd.character_book || {
        entries: []
      };
      for (let cbk in partial.character_book) {
        if (partial.character_book.hasOwnProperty(cbk) && cbk !== 'entries') {
          if (JSON.stringify(cd.character_book[cbk]) !== JSON.stringify(partial.character_book[cbk])) {
            cd.character_book[cbk] = partial.character_book[cbk];
            modified = true;
          }
        }
      }
    }
    // 将变更日志挂到返回值（供调用方调试/Toast提示）
    if (modified && options && options.returnLog) {
      return {
        modified: true,
        log: changeLog
      };
    }
    return modified;
  }

