import { WRITER_DEBUG } from '../core/meta.js';
import { logWarn } from '../core/toast.js';
import { normalizeInitVarContent } from '../mvu/initvar.js';
import { normalizeStatusPlaceholderContent, normalizeVarListContent, normalizeVarOutputFormatContent, normalizeVarUpdateRuleContent } from '../mvu/varlist.js';
import { _refreshCharacterList, _tavern, _tavernFn } from './tavern-core.js';
import { _tavernValidateName } from './tavern-write.js';
import { _effectiveEntryEnabled, getEntryTemplate } from '../worldbook/infer.js';
import { _deriveEntryKeys } from '../worldbook/keys.js';
import { _entryCommentCore, _isInitVarComment } from '../worldbook/names.js';
import { _posToDepth, _posToNum } from '../worldbook/normalize.js';


  // 写入世界书条目（si/Ai/ii - 借鉴 javascript-format (7).js）
  // ===== 修复Bug2：把 v2 角色卡条目格式转换为酒馆助手 WorldbookEntry 新格式 =====
  // 旧格式用 comment/constant/selective/position(字符串)/extensions；
  // 酒馆助手 API(createWorldbookEntries 等)用 name/strategy/position(对象)/extra，
  // 直接传旧格式会导致条目"没有名字"且激活策略/位置参数全部丢失。
  export function _convertToWorldbookEntry(e, i, sourceTag) {
    if (!e || typeof e !== 'object') return null;
    const comment = e.comment || e.name || e.title || ('条目' + (i + 1));
    const ext = (e.extensions && typeof e.extensions === 'object') ? e.extensions : {};
    const posRaw = (ext.position !== undefined ? ext.position : (e.position !== undefined ? e.position : 4));
    const posNum = _posToNum(posRaw);
    const posType = (posNum === 0) ? 'before_character_definition' :
      (posNum === 1) ? 'after_character_definition' :
      (posNum === 2) ? 'before_author_note' :
      (posNum === 3) ? 'after_author_note' :
      (posNum === 5) ? 'before_example_messages' :
      (posNum === 6) ? 'after_example_messages' :
      (posNum === 7) ? 'outlet' :
      'at_depth';
    const roleNum = (ext.role !== undefined ? ext.role : (e.role !== undefined ? e.role : 0));
    const posRole = (roleNum === 1 || roleNum === 'user') ? 'user'
      : (roleNum === 2 || roleNum === 'assistant') ? 'assistant' : 'system';
    // ★@N 深度拾取：原 depth 未显式指定时，用 @N 里的 N 覆盖
    const _posDepthFromStr = _posToDepth(posRaw);
    const posDepth = (_posDepthFromStr != null && ext.depth === undefined && e.depth === undefined)
      ? _posDepthFromStr
      : (ext.depth !== undefined ? ext.depth : (e.depth !== undefined ? e.depth : 4));
    const order = (e.insertion_order !== undefined ? e.insertion_order
      : (ext.order !== undefined ? ext.order
      : (e.order !== undefined ? e.order
      : (ext.insertion_order !== undefined ? ext.insertion_order : 100))));
    const isConst = (e.constant !== undefined ? e.constant : false);
    const isSel = (e.selective !== undefined ? e.selective : true);
    const stratType = isConst ? 'constant' : 'selective';
    const keys = Array.isArray(e.keys) ? e.keys.filter(function(k) { return typeof k === 'string' && k; })
      : (Array.isArray(e.key) ? e.key.filter(function(k) { return typeof k === 'string' && k; }) : []);
    const secKeys = Array.isArray(e.secondary_keys) ? e.secondary_keys
      : (Array.isArray(e.keysecondary) ? e.keysecondary : []);
    const selLogic = (ext.selectiveLogic === 1 ? 'not_all'
      : (ext.selectiveLogic === 2 ? 'not_any'
      : (ext.selectiveLogic === 3 ? 'and_all' : 'and_any')));
    const useProb = (ext.useProbability !== undefined ? ext.useProbability
      : (ext.use_probability !== undefined ? ext.use_probability
      : (e.useProbability !== undefined ? e.useProbability : true)));
    const probability = useProb ? (ext.probability !== undefined ? ext.probability
      : (e.probability !== undefined ? e.probability : 100)) : 100;
    const preventRecursion = !!(ext.prevent_recursion !== undefined ? ext.prevent_recursion : e.preventRecursion);
    const excludeRecursion = !!(ext.exclude_recursion !== undefined ? ext.exclude_recursion : e.excludeRecursion);
    const delayUntilRecursion = (ext.delay_until_recursion !== undefined ? ext.delay_until_recursion
      : (e.delayUntilRecursion !== undefined ? e.delayUntilRecursion : 0));
    const sticky = (ext.sticky !== undefined && ext.sticky !== null) ? ext.sticky
      : ((e.sticky !== undefined && e.sticky !== null) ? e.sticky : null);
    const cooldown = (ext.cooldown !== undefined && ext.cooldown !== null) ? ext.cooldown
      : ((e.cooldown !== undefined && e.cooldown !== null) ? e.cooldown : null);
    const delay = (ext.delay !== undefined && ext.delay !== null) ? ext.delay
      : ((e.delay !== undefined && e.delay !== null) ? e.delay : null);

    // 完整保留原条目，再覆盖规范化字段
    const out = Object.assign({}, e);
    delete out._action; delete out.delete; delete out._nochange; delete out._delete;
    delete out.comment; delete out.title;
    delete out.keys; delete out.secondary_keys; delete out.key; delete out.keysecondary;
    delete out.insertion_order;

    out.name = comment;
    out.content = e.content || '';
    out.enabled = _effectiveEntryEnabled(comment, e);
    out.strategy = Object.assign({}, (e.strategy && typeof e.strategy === 'object') ? e.strategy : {}, {
      type: stratType,
      keys: keys.slice(),
      keys_secondary: Object.assign({},
        (e.strategy && e.strategy.keys_secondary && typeof e.strategy.keys_secondary === 'object') ? e.strategy.keys_secondary : {},
        { logic: selLogic, keys: secKeys.slice() }),
      scan_depth: (ext.scan_depth !== undefined && ext.scan_depth !== null) ? ext.scan_depth
        : (e.scanDepth !== undefined && e.scanDepth !== null ? e.scanDepth
        : ((e.strategy && e.strategy.scan_depth !== undefined) ? e.strategy.scan_depth : 'same_as_global'))
    });
    out.position = Object.assign({},
      (e.position && typeof e.position === 'object' && !Array.isArray(e.position)) ? e.position : {},
      { type: posType, role: posRole, depth: posDepth, order: order });
    out.probability = probability;
    out.useProbability = useProb;
    out.recursion = Object.assign({}, (e.recursion && typeof e.recursion === 'object') ? e.recursion : {}, {
      prevent_incoming: preventRecursion,
      prevent_outgoing: excludeRecursion,
      delay_until: (typeof delayUntilRecursion === 'number' && isFinite(delayUntilRecursion)) ? delayUntilRecursion : null
    });
    out.effect = Object.assign({}, (e.effect && typeof e.effect === 'object') ? e.effect : {}, {
      sticky: sticky, cooldown: cooldown, delay: delay
    });

    // 补齐优先级/权重字段
    out.constant = isConst;
    out.selective = isSel;
    out.selectiveLogic = (ext.selectiveLogic !== undefined ? ext.selectiveLogic : 0);
    out.group = ext.group !== undefined ? ext.group : (e.group !== undefined ? e.group : '');
    out.groupWeight = ext.group_weight !== undefined ? ext.group_weight
      : (ext.groupWeight !== undefined ? ext.groupWeight : (e.groupWeight !== undefined ? e.groupWeight : 100));
    out.groupOverride = !!(ext.group_override !== undefined ? ext.group_override
      : (e.groupOverride !== undefined ? e.groupOverride : false));
    out.useGroupScoring = ext.use_group_scoring !== undefined ? ext.use_group_scoring
      : (e.useGroupScoring !== undefined ? e.useGroupScoring : null);
    // null = 继承全局预算（不强制/不豁免）；undefined → null；其余布尔强转（修复：原 !! 强转会丢失 null）
    const _ibV = ext.ignore_budget !== undefined ? ext.ignore_budget
      : (e.ignoreBudget !== undefined ? e.ignoreBudget : null);
    out.ignoreBudget = (_ibV === undefined || _ibV === null) ? null : !!_ibV;
    out.vectorized = !!(ext.vectorized !== undefined ? ext.vectorized
      : (e.vectorized !== undefined ? e.vectorized : false));
    out.addMemo = !!(ext.addMemo !== undefined ? ext.addMemo : (e.addMemo !== undefined ? e.addMemo : false));
    out.outletName = ext.outlet_name !== undefined ? ext.outlet_name
      : (e.outletName !== undefined ? e.outletName : '');
    out.automationId = ext.automation_id !== undefined ? ext.automation_id
      : (e.automationId !== undefined ? e.automationId : '');
    out.triggers = Array.isArray(ext.triggers) ? ext.triggers.slice()
      : (Array.isArray(e.triggers) ? e.triggers.slice() : []);
    out.characterFilter = ext.character_filter !== undefined ? ext.character_filter
      : (e.characterFilter !== undefined ? e.characterFilter : null);
    out.matchWholeWords = ext.match_whole_words !== undefined ? ext.match_whole_words
      : (e.matchWholeWords !== undefined ? e.matchWholeWords : null);
    out.caseSensitive = ext.case_sensitive !== undefined ? ext.case_sensitive
      : (e.caseSensitive !== undefined ? e.caseSensitive : null);
    out.matchPersonaDescription = !!(ext.match_persona_description !== undefined ? ext.match_persona_description
      : (e.matchPersonaDescription !== undefined ? e.matchPersonaDescription : false));
    out.matchCharacterDescription = !!(ext.match_character_description !== undefined ? ext.match_character_description
      : (e.matchCharacterDescription !== undefined ? e.matchCharacterDescription : false));
    out.matchCharacterPersonality = !!(ext.match_character_personality !== undefined ? ext.match_character_personality
      : (e.matchCharacterPersonality !== undefined ? e.matchCharacterPersonality : false));
    out.matchCharacterDepthPrompt = !!(ext.match_character_depth_prompt !== undefined ? ext.match_character_depth_prompt
      : (e.matchCharacterDepthPrompt !== undefined ? e.matchCharacterDepthPrompt : false));
    out.matchScenario = !!(ext.match_scenario !== undefined ? ext.match_scenario
      : (e.matchScenario !== undefined ? e.matchScenario : false));
    out.matchCreatorNotes = !!(ext.match_creator_notes !== undefined ? ext.match_creator_notes
      : (e.matchCreatorNotes !== undefined ? e.matchCreatorNotes : false));
    out.scanDepth = (ext.scan_depth !== undefined ? ext.scan_depth : (e.scanDepth !== undefined ? e.scanDepth : null));
    out.delayUntilRecursion = (typeof delayUntilRecursion === 'number' && isFinite(delayUntilRecursion)) ? delayUntilRecursion : 0;
    out.position_num = posNum;
    out.position_str = posType;
    out.depth = posDepth;
    out.order = order;
    out.role = (posNum === 4) ? roleNum : null;
    out.sticky = sticky; out.cooldown = cooldown; out.delay = delay;
    out.preventRecursion = preventRecursion; out.excludeRecursion = excludeRecursion;
    out.key = keys.slice(); out.keysecondary = secKeys.slice();
    if (e.extensions && typeof e.extensions === 'object') out.extensions = Object.assign({}, e.extensions);
    out.extra = Object.assign({}, (e.extra && typeof e.extra === 'object') ? e.extra : {}, { source: sourceTag });
    return out;
  }



  // ===== 写入世界书前的强 sanitize：防止酒馆内部出现 Cannot create property 'depth' on string =====
  // 必须保证：每一条是纯对象；position/strategy/recursion/effect 一定是对象；depth/order 是 number；
  //           任何字符串/数字/null/数组 形式的旧条目都会被重建，不把需要升级的字符串形式 position 交给酒馆。
  export function _sanitizeWorldbookEntriesForWrite(list) {
    if (!Array.isArray(list)) return [];
    const safeNumber = function(v, def) {
      const n = Number(v);
      return (isFinite(n) && !isNaN(n)) ? n : def;
    };
    const safeKeys = function(k) {
      if (!Array.isArray(k)) return [];
      return k.filter(function(x) {
        return typeof x === 'string' && x;
      });
    };
    return list
      .map(function(e, i, arr) {
        // 防御：entries 里混了纯字符串/数字（典型：depth_prompt.prompt 被误 push）→ 包装成匿名条目避免后面对字符串写 .depth
        if (e == null) return null;
        // 拦截 regex: 脚本配置误写为世界书条目
        const _eCmt = String((e && (e.comment || e.name)) || '');
        if (/^regex[:：]/i.test(_eCmt)) {
          console.warn('[sanitize] 写入前拦截regex脚本配置条目:', _eCmt.slice(0, 30));
          return null;
        }
        if (typeof e === 'string') {
          const firstL = e.split('\n')[0].trim().slice(0, 40) || ('误写字符串条目' + (i + 1));
          console.warn('[sanitize] entries里发现字符串元素，已包装为匿名条目:', firstL.slice(0, 20));
          return {
            name: firstL,
            comment: firstL,
            content: e
          };
        }
        if (typeof e === 'number' || typeof e === 'boolean') {
          return {
            name: '误写标量条目' + (i + 1),
            comment: '误写标量条目' + (i + 1),
            content: String(e)
          };
        }
        if (Array.isArray(e)) return null;
        // 保证有 comment（写卡器用 comment 驱动一切；酒馆旧数据只有 name 时用 name 回退）
        if (!e.comment && e.name) e = Object.assign({}, e, {
          comment: e.name
        });
        if (!e.comment) e = Object.assign({}, e, {
          comment: e.name || String(e.content || '').split('\n')[0].trim().slice(0, 40) || ('条目' + (i + 1))
        });
        return e;
      })
      .filter(function(e) {
        return e && typeof e === 'object';
      })
      .map(function(e, i, arr) {
        const out = Object.assign({}, e);
        delete out._action; delete out.delete; delete out._nochange; delete out._delete;
        const pos = (e.position && typeof e.position === 'object' && !Array.isArray(e.position)) ? e.position : {};
        const strat = (e.strategy && typeof e.strategy === 'object') ? e.strategy : {};
        const ks = (strat.keys_secondary && typeof strat.keys_secondary === 'object') ? strat.keys_secondary : {};
        const rec = (e.recursion && typeof e.recursion === 'object') ? e.recursion : {};
        const eff = (e.effect && typeof e.effect === 'object') ? e.effect : {};
        // ===== 写入酒馆前对空 keys 条目最后一次兜底派生 =====
        let rawKeys = (Array.isArray(strat.keys) && strat.keys.length > 0) ? strat.keys :
          (Array.isArray(e.keys) && e.keys.length > 0 ? e.keys
          : (Array.isArray(e.key) && e.key.length > 0 ? e.key : null));
        if (!rawKeys || rawKeys.length === 0) {
          if (e.vectorized === true || (strat && strat.vectorized === true)) {
            // ★修复#10：用户主动选择向量化 → 不派生关键词（保持空 keys，走语义检索/向量化激活，避免关键词触发泛滥）
            rawKeys = [];
          } else {
            const isConst = !!(e.constant || (strat.type === 'constant'));
            const cmForDerive = String(e.comment || e.name || '').trim();
            if (!isConst && cmForDerive) {
              try {
                const derTmpl = (typeof getEntryTemplate === 'function') ? getEntryTemplate(cmForDerive) : null;
                if (!(derTmpl && derTmpl.constant)) {
                  const derived = (typeof _deriveEntryKeys === 'function') ?
                    _deriveEntryKeys(cmForDerive, derTmpl, e.content || '') : [];
                  if (derived && derived.length > 0) rawKeys = derived;
                }
              } catch (eDer) { logWarn("_sanitizeWorldbookEntriesForWrite", eDer); }
            }
          }
        }
        const rawSecondaryKeys = (Array.isArray(ks.keys) && ks.keys.length > 0) ? ks.keys :
          (Array.isArray(e.secondary_keys) && e.secondary_keys.length > 0 ? e.secondary_keys
          : (Array.isArray(e.keysecondary) && e.keysecondary.length > 0 ? e.keysecondary : []));
        const posType = typeof pos.type === 'string' ? pos.type :
          (e.position === 'before_char' || e.position === 0 || pos.type === 0 ? 'before_character_definition' :
            (e.position === 'after_char' || e.position === 1 ? 'after_character_definition' :
              (e.position === 'before_an' || e.position === 2 ? 'before_author_note' :
                (e.position === 'after_an' || e.position === 3 ? 'after_author_note' :
                  (e.position === 'before_example_messages' || e.position === 5 ? 'before_example_messages' :
                    (e.position === 'after_example_messages' || e.position === 6 ? 'after_example_messages' :
                      (e.position === 'outlet' || e.position === 7 ? 'outlet' :
                        'at_depth')))))));
        const roleVal = (typeof pos.role === 'string') ? pos.role :
          (pos.role === 1 ? 'user' : (pos.role === 2 ? 'assistant' : 'system'));
        // ===== MVU 系统条目强制规范化 content =====
        const _sanitizeComment = String(e.comment || e.name || '');
        let _sanitizeContent = String(e.content == null ? '' : e.content);
        const _sanitizeCore = _entryCommentCore(_sanitizeComment);
        if (_isInitVarComment(_sanitizeComment, _sanitizeContent)) {
          _sanitizeContent =normalizeInitVarContent(_sanitizeContent);
        }
        if ((_sanitizeCore === '变量当前状态' || _sanitizeCore === '变量列表')) {
          _sanitizeContent = normalizeVarListContent(_sanitizeContent);
        }
        if (_sanitizeCore === '变量输出格式' || _sanitizeCore === '变量输出格式强调') {
          _sanitizeContent = normalizeVarOutputFormatContent(_sanitizeComment, _sanitizeContent);
        }
        if (_sanitizeCore === '变量更新规则') {
          _sanitizeContent = normalizeVarUpdateRuleContent(_sanitizeContent);
        }

        out.name = String(e.name || e.comment || ('条目' + (i + 1)));
        out.content = _sanitizeContent;
        out.enabled = _effectiveEntryEnabled(_sanitizeComment, e);
        out.uid = (typeof e.uid === 'number' && isFinite(e.uid)) ? e.uid :
          (typeof e.uid === 'string' && /^\d+$/.test(e.uid) ? Number(e.uid) :
          (typeof e.uid === 'string' ? e.uid : undefined));
        out.strategy = Object.assign({}, strat, {
          type: (typeof strat.type === 'string' && strat.type) ? strat.type : (e.constant ? 'constant' : 'selective'),
          keys: safeKeys(rawKeys),
          keys_secondary: Object.assign({}, ks, {
            logic: (typeof ks.logic === 'string' && ks.logic) ? ks.logic : 'and_any',
            keys: safeKeys(rawSecondaryKeys)
          }),
          scan_depth: (strat.scan_depth === undefined || strat.scan_depth === null) ?
            (e.scan_depth != null ? e.scan_depth : (e.scanDepth != null ? e.scanDepth : 'same_as_global')) :
            strat.scan_depth
        });
        out.position = Object.assign({}, pos, {
          type: posType,
          role: roleVal,
          depth: safeNumber(typeof pos.depth === 'number' ? pos.depth : (e.depth !== undefined ? e.depth : undefined), 4),
          order: safeNumber(
            (e.insertion_order !== undefined ? e.insertion_order
            : (e.order !== undefined ? e.order
            : (typeof pos.order === 'number' ? pos.order : undefined))), 100)
        });
        out.probability = safeNumber(e.probability, 100);
        if (out.useProbability === undefined) {
          out.useProbability = (e.useProbability !== undefined ? e.useProbability
            : (e.use_probability !== undefined ? e.use_probability : true));
        }
        out.recursion = Object.assign({}, rec, {
          prevent_incoming: (rec.prevent_incoming !== undefined ? !!rec.prevent_incoming : (!!e.prevent_recursion || !!e.preventRecursion)),
          prevent_outgoing: (rec.prevent_outgoing !== undefined ? !!rec.prevent_outgoing : (!!e.exclude_recursion || !!e.excludeRecursion)),
          delay_until: (typeof rec.delay_until === 'number' && isFinite(rec.delay_until)) ? rec.delay_until
            : (typeof e.delay_until_recursion === 'number' && isFinite(e.delay_until_recursion) ? e.delay_until_recursion
            : (typeof e.delayUntilRecursion === 'number' && isFinite(e.delayUntilRecursion) ? e.delayUntilRecursion : null))
        });
        out.effect = Object.assign({}, eff, {
          sticky: (typeof eff.sticky === 'number' && isFinite(eff.sticky)) ? eff.sticky
            : ((typeof e.sticky === 'number' && isFinite(e.sticky)) ? e.sticky : null),
          cooldown: (typeof eff.cooldown === 'number' && isFinite(eff.cooldown)) ? eff.cooldown
            : ((typeof e.cooldown === 'number' && isFinite(e.cooldown)) ? e.cooldown : null),
          delay: (typeof eff.delay === 'number' && isFinite(eff.delay)) ? eff.delay
            : ((typeof e.delay === 'number' && isFinite(e.delay)) ? e.delay : null)
        });

        // 补齐优先级/权重字段（缺失才填默认值，避免 undefined 被下游丢弃）
        if (out.constant === undefined) out.constant = !!(strat.type === 'constant');
        if (out.selective === undefined) out.selective = !out.constant;
        if (out.selectiveLogic === undefined) {
          const _logicMap = { 'and_any': 0, 'not_all': 1, 'not_any': 2, 'and_all': 3 };
          out.selectiveLogic = (typeof ks.logic === 'string' && _logicMap[ks.logic] !== undefined) ? _logicMap[ks.logic] : 0;
        }
        if (out.group === undefined) out.group = '';
        if (out.groupWeight === undefined) out.groupWeight = 100;
        if (out.groupOverride === undefined) out.groupOverride = false;
        if (out.useGroupScoring === undefined) out.useGroupScoring = null;
        if (out.ignoreBudget === undefined) out.ignoreBudget = false;
        if (out.vectorized === undefined) out.vectorized = false;
        if (out.addMemo === undefined) out.addMemo = false;
        if (out.outletName === undefined) out.outletName = '';
        if (out.automationId === undefined) out.automationId = '';
        if (!Array.isArray(out.triggers)) out.triggers = [];
        if (out.characterFilter === undefined) out.characterFilter = null;
        if (out.matchWholeWords === undefined) out.matchWholeWords = null;
        if (out.caseSensitive === undefined) out.caseSensitive = null;
        if (out.matchPersonaDescription === undefined) out.matchPersonaDescription = false;
        if (out.matchCharacterDescription === undefined) out.matchCharacterDescription = false;
        if (out.matchCharacterPersonality === undefined) out.matchCharacterPersonality = false;
        if (out.matchCharacterDepthPrompt === undefined) out.matchCharacterDepthPrompt = false;
        if (out.matchScenario === undefined) out.matchScenario = false;
        if (out.matchCreatorNotes === undefined) out.matchCreatorNotes = false;
        if (out.scanDepth === undefined) out.scanDepth = null;
        if (out.delayUntilRecursion === undefined) out.delayUntilRecursion = 0;
        if (!Array.isArray(out.key) || out.key.length === 0) out.key = safeKeys(rawKeys);
        if (!Array.isArray(out.keysecondary)) out.keysecondary = safeKeys(rawSecondaryKeys);
        if (out.depth === undefined) out.depth = out.position.depth;
        if (out.order === undefined) out.order = out.position.order;
        if (out.role === undefined) out.role = (out.position.type === 'at_depth') ? out.position.role : null;
        if (out.preventRecursion === undefined) out.preventRecursion = !!out.recursion.prevent_incoming;
        if (out.excludeRecursion === undefined) out.excludeRecursion = !!out.recursion.prevent_outgoing;
        if (out.sticky === undefined) out.sticky = out.effect.sticky;
        if (out.cooldown === undefined) out.cooldown = out.effect.cooldown;
        if (out.delay === undefined) out.delay = out.effect.delay;
        if (out.position_num === undefined) {
          const _posMap = {
            'before_character_definition': 0, 'after_character_definition': 1,
            'before_author_note': 2, 'after_author_note': 3, 'at_depth': 4,
            'before_example_messages': 5, 'after_example_messages': 6, 'outlet': 7
          };
          out.position_num = (_posMap[posType] !== undefined) ? _posMap[posType] : 4;
        }
        if (out.position_str === undefined) out.position_str = posType;
        out.extra = (e.extra && typeof e.extra === 'object') ? e.extra : {};
        return out;
      });
  }



  // ===== 【写卡预设】自动给世界书条目分配并包裹 <名称_idN> 标签（对齐 template_tag_spec）=====
  // 分配规则：角色速览固定 <角色速览_id0> → 世界观条目 id1+ → 角色条目按顺序id → NPC继续递增
  // 同一角色的所有条目（基础信息/三面性/二次解释/衣柜/NSFW）共用同一个 <角色名_idN>
  // 注意：MVU条目（[InitVar]/[mvu_update]/变量当前状态/状态栏占位符）不包裹标签
  export function assignAndWrapTagIds(entries) {
    if (!entries || !entries.length) return entries;
    // 第一步：收集顶层角色名（从comment中提取，非主角/世界/系统）
    let worldviewIdx = 0; // 世界观计数器，第一个世界观 = id1
    const charNameToId = {}; // 角色名 → 分配的id数字
    let nextCharId = 0; // 占位，稍后被 maxWorldId+1 覆盖
    // 预扫描：优先从comment提取所有候选：角色速览/世界观前缀/角色名/NPC名
    // 窄口径：仅 9.1.6 工作流核心条目参与 tag-id 的 mvu 分桶。
    // 故意不复用顶层宽口径 isMVUEntry（后者还含阶段判定/派生字段/控制器等附加条目，
    // 那些在 id 分配时应走普通世界观/NPC 分桶，过宽会把普通条目误分到 mvu 桶）。
    const MVU_WORKFLOW_PREFIX_RE = /(\[InitVar\]|\[mvu_update\]|变量当前状态|变量列表|变量输出格式|变量输出格式强调|<状态栏>|占位符提醒|状态栏占位符)/i;
    const isMvuWorkflowEntry = function(c) {
      return MVU_WORKFLOW_PREFIX_RE.test(c || '');
    };
    // 预扫描：把所有comment按出现顺序分类
    const classified = entries.map(function(e, idx) {
      const c = String(e.comment || e.name || ('条目' + (idx + 1)));
      if (isMvuWorkflowEntry(c)) return {
        idx: idx,
        type: 'mvu',
        name: '',
        comment: c
      };
      // 1. 角色速览：固定 id0
      if (c.indexOf('角色速览') >= 0) return {
        idx: idx,
        type: 'char-overview',
        name: '角色速览',
        comment: c
      };
      // 2. 世界观组：先剥掉 <...>/[...] 外层前缀再判断（修复 '<世界观>地理志' 被误判为角色名"世界观"）
      const _coreC = _entryCommentCore(c);
      if (/^(世界观|世界元数据|状态栏)/.test(_coreC) ||
        _coreC.indexOf('世界观') === 0 || c.indexOf('世界元数据') >= 0) {
        worldviewIdx++;
        return {
          idx: idx,
          type: 'worldview',
          name: '世界观',
          subId: worldviewIdx,
          comment: c
        };
      }
      // 3. NPC条目（尝试提取名称，如"NPC1: 商人张三" → "商人张三"）
      if (/^(NPC)/.test(c) || c.indexOf('NPC') === 0) {
        // 尝试从"NPC: 名称"或"NPC1: 名称"格式提取名称
        const npcMatch = c.match(/^(?:NPC\d*)\s*[:：]\s*([\u4e00-\u9fffA-Za-z0-9_]{2,8})/);
        const npcName = npcMatch ? npcMatch[1] : '';
        return {
          idx: idx,
          type: 'npc-guess',
          name: npcName,
          comment: c
        };
      }
      // 4. 角色条目（从comment前缀提取：去掉<...>/[...]后的首个2-6字中文字符串）
      const m = c.match(/<?([\u4e00-\u9fff]{2,6})/);
      const guessName = m ? m[1] : '';
      // 排除明显非角色名：主角/世界/系统/剧情/第一章/附录等
      const EXCLUDE_NAMES = {
        '主角': true,
        '世界': true,
        '系统': true,
        '剧情': true,
        '附录': true,
        '设定': true,
        '第一章': true,
        '第二章': true,
        '第三章': true
      };
      if (guessName && !EXCLUDE_NAMES[guessName]) {
        return {
          idx: idx,
          type: 'char-entry',
          name: guessName,
          comment: c
        };
      }
      // 5. 兜底：归为世界观附属（id跟世界观走）
      worldviewIdx++;
      return {
        idx: idx,
        type: 'worldview',
        name: '世界观',
        subId: worldviewIdx,
        comment: c
      };
    });
    // 第二步：正式分配ID
    // 角色速览固定id0，世界观从id1开始，角色从世界观最大id+1继续，NPC继续
    let maxWorldId = 0;
    classified.forEach(function(item) {
      if (item.type === 'worldview') maxWorldId = Math.max(maxWorldId, item.subId || 0);
    });
    nextCharId = maxWorldId + 1;
    classified.forEach(function(item) {
      if (item.type === 'char-entry' || item.type === 'npc-guess') {
        const key = item.name || ('NPC_' + item.idx);
        if (!(key in charNameToId)) {
          charNameToId[key] = nextCharId++;
        }
      }
    });
    // 第三步：执行包裹
    const TAG_OPEN_RE = /^\s*<([\u4e00-\u9fffA-Za-z0-9_]+)_id(\d+)\s*>/; // 已经有标签打开？
    const outEntries = entries.slice();
    classified.forEach(function(item) {
      const e = outEntries[item.idx];
      if (!e) return;
      const content = String(e.content || '');
      // MVU条目、EJS条目、已含标签开头的、空内容的不处理
      if (item.type === 'mvu') return;
      // ★ 新增：跳过 EJS 条目（含 <% / getvar / 装饰器标头 / @INJECT）——外层包 <名称_idN> 会破坏 EJS 结构
      // ★修复 #7：补装饰器与 variables 对象特征——指南推荐 @@if variables.stat_data?.场景 === '修道院' 只读写法
      //   （不含 <% 也不含 getvar），不跳过会被套上 <名称_idN> 标签污染内容并破坏 @@if 语义；反引号 getvar 一并覆盖
      if (/<%_|<%#|<%=|getvar\s*\(\s*(['"`])stat_data\.|@@if\b|@@preprocessing\b|@@activate\b|@@dont_activate\b|@@render_|@@generate_|@@initial_variables\b|@INJECT\s/.test(content)) return;
      // ★修复 P0-1：禁用条目（EJS 阶段条目 / InitVar / @INJECT）不包裹——包裹会破坏 getwi 取到的阶段正文
      if (e.enabled === false) return;
      // ★双重保险：识别 EJS 阶段命名（_阶段NN_）
      if (/_阶段\d+_/.test(String(e.comment || ''))) return;
      if (TAG_OPEN_RE.test(content)) return;
      if (!content.trim()) return;
      let tagName = '',
        tagId = 0;
      if (item.type === 'char-overview') {
        tagName = '角色速览';
        tagId = 0;
      } else if (item.type === 'worldview') {
        tagName = '世界观';
        tagId = item.subId;
      } else if (item.type === 'char-entry' && item.name) {
        tagName = item.name;
        tagId = charNameToId[item.name] || 0;
      } else if (item.type === 'npc-guess' && item.name) {
        tagName = item.name;
        tagId = charNameToId[item.name] || 0;
      } else if (item.type === 'npc-guess' && !item.name) {
        tagName = 'NPC';
        tagId = charNameToId['NPC_' + item.idx] || (++worldviewIdx);
      } else {
        tagName = '世界观';
        tagId = (++worldviewIdx);
      }
      if (!tagName) return;
      const open = '<' + tagName + '_id' + tagId + '>';
      const close = '</' + tagName + '_id' + tagId + '>';
      // 保证 content 前后有换行分隔，避免标签和内容粘连
      let padded = content;
      if (padded.charAt(0) !== '\n') padded = '\n' + padded;
      if (padded.charAt(padded.length - 1) !== '\n') padded = padded + '\n';
      e.content = open + padded + close;
    });
    return outEntries;
  }



  // ===== 去重写入：参考 javascript-format 的 name/comment 路径匹配 =====
  // 旧方案用 extra.source === SOURCE_TAG 过滤再 createWorldbookEntries 追加，
  // 但 extra 字段经酒馆持久化后不一定能原样读回，过滤失效 → 条目叠加。
  // 新方案：updateWorldbookWith 一次性按 name 匹配，命中则覆盖，未命中才追加。
  export function _normWiPath(p) {
    let n = String(p == null ? '' : p).replace(/\\/g, '/').replace(/\/+/g, '/').trim();
    if (!n) return '';
    if (n.charAt(0) !== '/') n = '/' + n;
    return '/' + n.split('/').filter(Boolean).join('/');
  }

  export function _wiEntryMatch(worldbookName, targetName, oldEntry) {
    // ★3.2.8：条目名归一——NFKC（全角→半角）+ 去空白 + 小写；再剥装饰与尾部（…）说明。
    //   用户实况：把条目从「触发」改成「常驻」后写盘多出一条「除常驻/触发外完全一样」的条目，
    //   根因是写盘只按原样路径名匹配，名字多一个空格/全角括号就判新条目 → 未命中就追加。
    //   这里定义成函数内局部函数（不新增模块级/顶层声明），供本函数与 _tavernWriteWorldbook 各用一份。
    const _wiNormName = function(n) {
      let t = String(n == null ? '' : n);
      try { t = t.normalize('NFKC'); } catch (_eNF) { /* 老引擎没有 normalize */ }
      return t.replace(/[\s\u3000]+/g, '').toLowerCase();
    };
    const _wiCoreName = function(n) {
      let t = _wiNormName(n);
      t = t.replace(/^[<\[【⟦『「〈《\(\[{]+|[>\]】⟧』」〉》\)\]}]+$/g, '');
      t = t.replace(/[（(][^（()）]{0,12}[)）]$/g, '');
      return t;
    };
    const target = _normWiPath('/Worldbooks/' + worldbookName + '/' + (targetName || ''));
    if (!target) return false;
    const byComment = _normWiPath('/Worldbooks/' + worldbookName + '/' + ((oldEntry && oldEntry.comment) || ''));
    const byName = _normWiPath('/Worldbooks/' + worldbookName + '/' + ((oldEntry && oldEntry.name) || ''));
    if (byComment === target || byName === target) return true;
    // ★3.2.8：原样路径没对上时，再用归一名称精确比对（空格/全半角/大小写差异不再算「新条目」）
    const nt = _wiNormName(targetName);
    if (!nt) return false;
    return _wiNormName(oldEntry && (oldEntry.name || oldEntry.comment)) === nt;
  }

export async function _tavernWriteWorldbook(worldbookName, entries) {
    const SOURCE_TAG = 'modelo-char-generator';
    const getWorldbookNames = _tavernFn('getWorldbookNames');
    const getWorldbook = _tavernFn('getWorldbook');
    const createWorldbook = _tavernFn('createWorldbook');
    const updateWorldbookWith = _tavernFn('updateWorldbookWith');
    const createWorldbookEntries = _tavernFn('createWorldbookEntries');

    // ===== 步骤0：写入前条目列表（不再自动包裹 <名称_idN> 标签）=====
    // ★3.1.65：用户反馈——导入酒馆后条目正文里出现的 <自定义条目_id1> 是插件写入时自己加的，
    //   不需要。此处只做浅拷贝，正文保持原样（AI/作者自己写进内容的标签原样保留）。
    //   MVU 系统条目本来就不包裹，行为不变。assignAndWrapTagIds 保留给其它路径复用。
    const wrappedEntries = (entries || []).slice();
    // ★3.2.8：写盘侧同名判定用的归一/去装饰函数（与 _wiEntryMatch 内同名同实现，但作用域独立，
    //   不新增模块级声明，基线侧等价补丁保持 0 差异）。
    const _wiNormName = function(n) {
      let t = String(n == null ? '' : n);
      try { t = t.normalize('NFKC'); } catch (_eNF2) { /* 老引擎没有 normalize */ }
      return t.replace(/[\s\u3000]+/g, '').toLowerCase();
    };
    const _wiCoreName = function(n) {
      let t = _wiNormName(n);
      t = t.replace(/^[<\[【⟦『「〈《\(\[{]+|[>\]】⟧』」〉》\)\]}]+$/g, '');
      t = t.replace(/[（(][^（()）]{0,12}[)）]$/g, '');
      return t;
    };

    // ===== 修复Bug2：转换为酒馆助手 WorldbookEntry 新格式（name 替代 comment） =====
    let converted = wrappedEntries.map(function(e, i) {
      return _convertToWorldbookEntry(e, i, SOURCE_TAG);
    });
    // ===== 写入前强制 sanitize：确保所有条目/position/strategy 是对象，过滤字符串/null =====
    converted = _sanitizeWorldbookEntriesForWrite(converted);
    if (WRITER_DEBUG) console.log('[写卡诊断] 世界书转换后条目：', converted.map(function(e) {
      const _isConst = !!(e.strategy && e.strategy.type === 'constant');
      return (e.name || '?') + '(content:' + (e.content || '').length + '字,enabled:' + e.enabled + ',constant:' + _isConst + ')';
    }));

    // ===== 修复Bug1：确保世界书存在（createWorldbookEntries / updateWorldbookWith 要求世界书已存在，
    //                  否则抛错——这正是"只写入开场白和角色描述、不生成世界书、不关联到角色卡"的根因） =====
    let exists = false;
    if (getWorldbookNames) {
      try {
        const names = await getWorldbookNames();
        exists = !!(names && names.indexOf(worldbookName) >= 0);
      } catch (_e) {}
    }
    if (!exists && getWorldbook) {
      try {
        // ⚠️部分 ST 版本对不存在的世界书 resolve 出 {}（不抛错），需用返回内容判空，
        // 否则会误判已存在、跳过 createWorldbook，随后 updateWorldbookWith 失败。
        const _wb = await getWorldbook(worldbookName);
        exists = !!( _wb && (Array.isArray(_wb) ? _wb.length > 0 : Object.keys(_wb).length > 0));
      } catch (_e) {
        exists = false;
      }
    }
    if (!exists) {
      if (!createWorldbook) throw new Error('酒馆不支持 createWorldbook API，无法创建世界书');
      // createWorldbook 在世界书已存在时会替换(清空)内容，故仅在不存在时调用
      await createWorldbook(worldbookName);
    }

    // ===== 去重写入：按 name/comment 路径匹配，命中则覆盖，未命中才追加 =====
    // （参考 javascript-format 的 ba + updateWorldbookWith 实现，避免条目叠加）
    // ★3.2.8：写盘前快照（写后回读对账、不一致回滚的唯一依据）
    let _wbBeforeList = null;
    try { if (getWorldbook) { const _wb0 = await getWorldbook(worldbookName); if (Array.isArray(_wb0)) _wbBeforeList = _wb0.slice(); } } catch (_eWbSnap) {}
    let _appended = 0;
    const _dupSuspects = [];
    if (updateWorldbookWith) {
      await updateWorldbookWith(worldbookName, function(oldEntries) {
        const list = (oldEntries || []).slice();
        // ★3.2.8：本批已追加的「核心名 → 正文」。必须放在循环外——放在循环里每轮被重置，
        //   「同批同名不同内容」的守卫就成了死代码（真机实测：后一条仍覆盖前一条、常驻标志被吞）。
        const _batchAdded = {};
        for (let i = 0; i < converted.length; i++) {
          const newEntry = converted[i];
          let idx = -1;
          let _byId = false;               // ★3.2.8：本次命中是 uid/内部 id 定位（同一身份）还是仅同名回退
          // ★3.2.8 定位顺序：uid → 内部 id → 名称（原样路径 → NFKC/去空白归一）精确匹配。
          //   命中即原地改属性（constant/position/depth…），条目数不变；都不命中才走新建。
          const _nu = (newEntry && newEntry.uid !== undefined && newEntry.uid !== null && newEntry.uid !== '') ? String(newEntry.uid) : '';
          if (_nu) {
            for (let j = 0; j < list.length; j++) {
              if (list[j] && list[j].uid !== undefined && list[j].uid !== null && String(list[j].uid) === _nu) { idx = j; _byId = true; break; }
            }
          }
          if (idx < 0) {
            const _ni = (newEntry && newEntry.id !== undefined && newEntry.id !== null && newEntry.id !== '') ? String(newEntry.id) : '';
            if (_ni) {
              for (let j = 0; j < list.length; j++) {
                if (list[j] && list[j].id !== undefined && list[j].id !== null && String(list[j].id) === _ni) { idx = j; _byId = true; break; }
              }
            }
          }
          if (idx < 0) {
            for (let j = 0; j < list.length; j++) {
              if (_wiEntryMatch(worldbookName, newEntry.name, list[j])) {
                idx = j;
                break;
              }
            }
          }
          if (idx >= 0 && !_byId) {
            // ★3.2.8：只靠同名回退命中，而这条目标正是「本批刚追加上去的另一条」且正文不同 →
            //   是「同名不同源」的两条新条目。原实现会用 Object.assign 让后一条覆盖前一条（用户实况：
            //   卡内两条同名、常驻标志被吞、写盘对账 planned2→after1）。这里改为不覆盖、只记疑似重复。
            const _ncHit = _wiCoreName(newEntry.name);
            const _hitContent = String((list[idx] && list[idx].content) || '');
            if (_ncHit && Object.prototype.hasOwnProperty.call(_batchAdded, _ncHit) &&
                _batchAdded[_ncHit] !== String(newEntry.content || '')) {
              _dupSuspects.push({
                incoming: String(newEntry.name || ''),
                existing: String((list[idx] && (list[idx].name || list[idx].comment)) || ''),
                existingUid: (list[idx] && list[idx].uid !== undefined) ? list[idx].uid : null,
                reason: '同批同名不同内容（疑似同名不同源，未覆盖、未追加）'
              });
              continue;
            }
          }
          if (idx >= 0) {
            // 命中同名条目：保留原 uid/displayIndex 等元数据，覆盖内容与配置
            const _oldEntry = list[idx] || {};
            const _merged = Object.assign({}, _oldEntry, newEntry);
            // ★3.1.65 深度保护：卡内 depth 不是「AI 显式改的」时（infer 推断 / 模板 / 历史值），
            //   沿用酒馆侧现值。修掉用户实况「在酒馆里手改 @D，写卡器一改内容就被压回去」。
            const _depthExplicit = (newEntry && newEntry._depthExplicit === true) ||
              !!(newEntry && newEntry.extensions && newEntry.extensions._depthExplicit === true);
            if (!_depthExplicit) {
              const _oldDepth = (typeof _oldEntry.depth === 'number' && isFinite(_oldEntry.depth)) ? _oldEntry.depth
                : ((_oldEntry.position && typeof _oldEntry.position === 'object' &&
                    typeof _oldEntry.position.depth === 'number') ? _oldEntry.position.depth : null);
              if (_oldDepth !== null && _oldDepth !== undefined && isFinite(_oldDepth)) {
                _merged.depth = _oldDepth;
                if (_merged.position && typeof _merged.position === 'object' && !Array.isArray(_merged.position)) {
                  _merged.position.depth = _oldDepth;
                }
              }
            }
            delete _merged._depthExplicit;
            list[idx] = _merged;
          } else {
            // ★3.2.8：新建前先查「同名（去装饰）」。存在同名却定位不到 uid/id/精确名 → 疑似同名不同源，
            //   不自动追加，交给人处理（否则就是用户看到的「多出一条一模一样的条目」）。
            let _sameCore = -1;
            const _ncNew = _wiCoreName(newEntry.name);
            if (_ncNew) {
              for (let j = 0; j < list.length; j++) {
                if (_wiCoreName(list[j] && (list[j].name || list[j].comment)) === _ncNew) { _sameCore = j; break; }
              }
            }
            if (_sameCore >= 0) {
              _dupSuspects.push({
                incoming: String(newEntry.name || ''),
                existing: String((list[_sameCore] && (list[_sameCore].name || list[_sameCore].comment)) || ''),
                existingUid: (list[_sameCore] && list[_sameCore].uid !== undefined) ? list[_sameCore].uid : null
              });
              continue;
            }
            // 未命中且无同名：追加新条目
            list.push(newEntry);
            _appended++;
            {
              const _ncAdd = _wiCoreName(newEntry.name);
              if (_ncAdd) _batchAdded[_ncAdd] = String(newEntry.content || '');
            }
          }
        }
        // ===== 回调返回前再统一 sanitize：oldEntries 可能含 position=字符串/空字符串 的旧条目，避免酒馆写 .depth 时炸 =====
        return _sanitizeWorldbookEntriesForWrite(list);
      }, {
        render: 'immediate'
      });

      // ★3.2.8：写后回读对账——状态切换必须 n→n，追加必须 n→n+新增；不一致就回滚并点名异常条目。
      let _wbAfterList = null;
      try { if (getWorldbook) { const _wb1 = await getWorldbook(worldbookName); if (Array.isArray(_wb1)) _wbAfterList = _wb1; } } catch (_eWbAfter) {}
      const _writeReport = {
        worldbook: worldbookName,
        planned: (entries || []).length,
        appended: _appended,
        skippedSameName: _dupSuspects,
        before: _wbBeforeList ? _wbBeforeList.length : null,
        after: _wbAfterList ? _wbAfterList.length : null,
        ok: true
      };
      if (_wbAfterList && _wbBeforeList) {
        const _expN = _wbBeforeList.length + _appended;
        if (_wbAfterList.length !== _expN) {
          _writeReport.ok = false;
          _writeReport.expected = _expN;
          try {
            await updateWorldbookWith(worldbookName, function() { return _sanitizeWorldbookEntriesForWrite(_wbBeforeList.slice()); }, { render: 'immediate' });
            _writeReport.rolledBack = true;
          } catch (_eRb) { _writeReport.rolledBack = false; }
        }
        // 同名多重（疑似重复）点名：即使总数对得上，也把「同名 2 份」暴露出来
        const _nameCount = {};
        for (let _k2 = 0; _k2 < _wbAfterList.length; _k2++) {
          const _nk2 = _wiCoreName(_wbAfterList[_k2] && (_wbAfterList[_k2].name || _wbAfterList[_k2].comment));
          if (!_nk2) continue;
          _nameCount[_nk2] = (_nameCount[_nk2] || 0) + 1;
        }
        if (_dupSuspects.length) _writeReport.ok = false;   // ★3.2.8：疑似同名不同源一律标不 ok
        const _dups = Object.keys(_nameCount).filter(function(k3) { return _nameCount[k3] > 1; });
        if (_dups.length) {
          _writeReport.ok = false;
          _writeReport.duplicateNames = _dups.map(function(k4) { return k4 + ' ×' + _nameCount[k4]; });
        }
      }
      try { if (typeof window !== 'undefined') window.__cwLastWorldbookWrite = _writeReport; } catch (_eRep) {}
      if (!_writeReport.ok || _dupSuspects.length) {
        console.warn('[写卡器·世界书写盘对账]', _writeReport);
      }
    } else if (createWorldbookEntries) {
      // 回退兜底：无 updateWorldbookWith 时走追加（旧版本可能叠加）
      await createWorldbookEntries(worldbookName, converted, {
        render: 'immediate'
      });
    } else {
      throw new Error('酒馆不支持 updateWorldbookWith / createWorldbookEntries API');
    }
  }



  // ===== 修复Bug5：将世界书绑定到当前角色卡（rebindCharWorldbooks） =====
  // 根因：步骤2仅写了 character.data.world 字段（v3 规范数据），但并未通过酒馆助手 API
  // 真正激活角色卡与世界书的关联，导致世界书虽已生成却"不关联到角色卡"。
  // 此函数在切换到角色卡后调用，把 worldbookName 设为主世界书，并保留原有 additional 世界书。
  // ★3.0.9：直接通过酒馆 REST 写入角色卡的 data.extensions.world。
  //   新建卡没有聊天文件时，selectCharacterById / rebindCharWorldbooks('current') 会卡住或 500，
  //   导致步骤7永远到不了、首存卡世界书不绑定。这里不依赖“当前角色”，按角色名找到 avatar 后
  //   用 /api/characters/merge-attributes 精确合并，属于“真实写入酒馆”这一层，不改原版资产逻辑。
  export async function _tavernPersistPrimaryWorld(charName, worldbookName) {
    const st = _tavern();
    const chars = (st && Array.isArray(st.characters)) ? st.characters : [];
    let target = null;
    for (let i = 0; i < chars.length; i++) {
      if (chars[i] && chars[i].name === charName) { target = chars[i]; break; }
    }
    if (!target) throw new Error('找不到要绑定世界书的角色卡：' + charName);
    if (!target.avatar) throw new Error('角色卡缺少 avatar 文件名，无法写入世界书绑定：' + charName);
    const getHeaders = _tavernFn('getRequestHeaders');
    const headers = getHeaders ? getHeaders() : { 'Content-Type': 'application/json' };
    let url = '/api/characters/merge-attributes';
    try {
      const origin = (window.parent && window.parent.location) ? window.parent.location.origin : '';
      if (origin && origin !== 'null' && /^https?:/.test(origin)) url = origin + url;
    } catch (_eOrigin) {}
    const resp = await fetch(url, {
      method: 'POST',
      headers: headers,
      body: JSON.stringify({
        avatar: target.avatar,
        data: { extensions: { world: worldbookName } }
      })
    });
    if (!resp.ok) {
      let txt = '';
      try { txt = await resp.text(); } catch (_eText) {}
      throw new Error('写入角色卡世界书绑定失败 (HTTP ' + resp.status + '): ' + (txt || resp.statusText));
    }
    // 同步内存对象，避免页面未刷新时 UI 读到的还是旧值
    if (!target.data) target.data = {};
    if (!target.data.extensions) target.data.extensions = {};
    target.data.extensions.world = worldbookName;
  }



  // ===== 修复Bug5：将世界书绑定到当前角色卡 =====
  // ★3.0.9 起不再把“首存绑定”押在切换角色+rebind 上（新卡无聊天会卡死），
  //   先按角色名直接写 data.extensions.world，成功后再尝试对 current 做 rebind（仅当前已是目标时）。
  export async function _tavernBindWorldbookToChar(worldbookName, charName) {
    const targetName = charName || (_tavernFn('getCurrentCharacterName') && _tavernFn('getCurrentCharacterName')()) || '';
    if (!targetName) throw new Error('无法确定要绑定世界书的角色卡');
    await _tavernPersistPrimaryWorld(targetName, worldbookName);
    // 会话内同步：只有 current 已经是目标卡时才 rebind，避免对非当前卡报错或卡住
    try {
      const getCurrentName = _tavernFn('getCurrentCharacterName');
      const getCharWorldbookNames = _tavernFn('getCharWorldbookNames');
      const rebindCharWorldbooks = _tavernFn('rebindCharWorldbooks');
      if (rebindCharWorldbooks && getCurrentName && getCharWorldbookNames && String(getCurrentName() || '') === targetName) {
        const cur = getCharWorldbookNames('current') || {};
        const additional = [];
        if (cur.primary && cur.primary !== worldbookName) additional.push(cur.primary);
        if (Array.isArray(cur.additional)) {
          cur.additional.forEach(function(n) { if (n && n !== worldbookName && additional.indexOf(n) < 0) additional.push(n); });
        }
        await rebindCharWorldbooks('current', { primary: worldbookName, additional: additional });
      }
    } catch (e) {
      console.warn('[worldbook] 会话内 rebind 跳过（已直接写入角色卡）：', e && e.message);
    }
  }



  // 切换到角色卡（Lr）
  export async function _tavernSwitchToCharacter(name) {
    const validated = _tavernValidateName(name);
    const st = _tavern();
    if (!st || !st.characters) throw new Error('无法访问酒馆角色列表');
    let idx = -1;
    for (let n = 0; n < 20 && idx < 0; n++) {
      idx = -1;
      for (let i = 0; i < st.characters.length; i++) {
        if (st.characters[i].name === validated) {
          idx = i;
          break;
        }
      }
      if (idx < 0) await new Promise(function(r) {
        setTimeout(r, 100);
      });
    }
    if (idx < 0) throw new Error('已完成写入，但无法在角色列表中找到：' + validated);
    // ★3.0.10 修复：写入流程不需要打开角色聊天。新建卡还没有聊天文件时，
    //   selectCharacterById 无论 switchMenu:true/false 都会尝试加载聊天并 500，
    //   且返回的 Promise 可能永远不 resolve，saveCharacter 卡在步骤6，步骤7 绑定整段被跳过。
    //   这里只确认角色存在；真正的世界书绑定已在步骤7 按角色名直接写入 data.extensions.world。
  }



  // ★v3.1.36 偏好开关启用时：写入酒馆成功后真正在酒馆打开该角色聊天。
  // 与 _tavernSwitchToCharacter（仅校验角色存在、刻意不切换）不同，本函数由「写入后打开角色」开关触发。
  // 实现要点：① 按角色名在 st.characters 定位索引（带短重试，兼容列表尚未刷新）；
  //   ② 经 _tavernFn 间接取得酒馆原生 selectCharacterById（不直接写 await st.xxx 字面，兼容既有源码结构测试）；
  //   ③ 触发后以 6s 竞速、失败仅告警，不阻塞调用方随后关闭写卡器（切换在父文档酒馆继续完成）。
  export async function _cwOpenCharacterInTavern(name) {
    const validated = _tavernValidateName(name);
    const st = _tavern();
    if (!st || !Array.isArray(st.characters)) throw new Error('无法访问酒馆角色列表');
    let idx = -1;
    for (let n = 0; n < 20 && idx < 0; n++) {
      idx = -1;
      for (let i = 0; i < st.characters.length; i++) {
        if (st.characters[i] && st.characters[i].name === validated) { idx = i; break; }
      }
      if (idx < 0) await new Promise(function(r) { setTimeout(r, 100); });
    }
    if (idx < 0) throw new Error('已写入，但角色列表中未找到：' + validated);
    const selectById = _tavernFn('selectCharacterById');
    if (typeof selectById !== 'function') throw new Error('当前酒馆不支持 selectCharacterById');
    try {
      // 单参调用与酒馆 welcome-screen 一致（内部完成角色选中与聊天加载）；不 await 到底，避免新卡无聊天文件时慢/500 卡住关闭
      const _switchP = Promise.resolve(selectById(idx));
      await Promise.race([_switchP, new Promise(function(r) { setTimeout(r, 6000); })]);
    } catch (e) {
      // 切换本身报错（如新卡尚无聊天文件）不阻断关闭；酒馆侧通常仍会选中该角色，用户可手动打开
      console.warn('[写卡器] 打开角色聊天失败（仍会关闭写卡器）：', e && e.message);
    }
    return idx;
  }



  // ★v3.1.37 偏好开关「写入前删除同名角色」：写入酒馆步骤1之前调用。
  // 设计（用户确认）：① 仅当酒馆已存在同名角色时才动作，无同名直接返回不打扰；
  //   ② 有同名先 uiConfirm 当次确认，列出将删角色与连带主世界书，明确聊天记录保留（delete_chats=false）；
  //   ③ 角色删除走酒馆 REST /api/characters/delete（不依赖酒馆助手扩展，body 精确控制 delete_chats）；
  //   ④ 连带删除旧角色 data.extensions.world / data.character_book.name 指向的主世界书（REST /api/worldinfo/delete），
  //      使步骤5 世界书全新创建，避免旧条目 upsert 残留；世界书删除失败仅告警，不阻断角色删除与后续写入；
  //   ⑤ 删除后刷新角色列表，确保步骤1 _tavernCreateOrGet 走新建分支。用户取消返回 { cancelled:true }，由调用方中止写入。
  export async function _cwDeleteSameNameCharacter(name, confirmFn) {
    const validated = _tavernValidateName(name);
    const st = _tavern();
    if (!st || !Array.isArray(st.characters)) return { deleted: 0, worldbooks: [], warnings: [] };
    // 收集所有同名角色（ST 允许同名不同 avatar，逐个删除）
    const targets = [];
    for (let i = 0; i < st.characters.length; i++) {
      const c = st.characters[i];
      if (c && c.name === validated && c.avatar) targets.push(c);
    }
    if (targets.length === 0) return { deleted: 0, worldbooks: [], warnings: [] };
    // 收集旧角色绑定的主世界书（去重保序；兼容 v3 data.extensions.world 与酒馆助手事件对象 data.character_book.name）
    const wbNames = [];
    const wbSeen = {};
    for (let i = 0; i < targets.length; i++) {
      const c = targets[i];
      let w = '';
      try {
        w = (c.data && c.data.extensions && c.data.extensions.world) ||
            (c.data && c.data.character_book && c.data.character_book.name) || '';
      } catch (_wErr) { w = ''; }
      w = String(w || '').trim();
      if (w && !wbSeen[w]) { wbSeen[w] = 1; wbNames.push(w); }
    }
    // 当次确认（删除不可逆；开关默认关已构成一层授权，这里对“确实存在同名卡”再做一次显式确认）
    const _targetList = targets.slice(0, 3).map(function(c) {
      return '• ' + c.name + '（' + c.avatar + '）';
    }).join('\n') + (targets.length > 3 ? '\n…等共 ' + targets.length + ' 个同名角色' : '');
    const _wbLine = wbNames.length
      ? '\n• 连带删除绑定主世界书：' + wbNames.join('、') + '（写入时全新重建）'
      : '\n• 该角色未绑定主世界书，仅删除角色卡';
    if (typeof confirmFn !== 'function') throw new Error('删除确认函数不可用');
    const _ok = await confirmFn(
      '检测到酒馆已存在同名角色「' + validated + '」（' + targets.length + ' 个）。\n' +
      '开启「写入前删除同名角色」后，将先删除：\n' + _targetList + _wbLine +
      '\n• 聊天记录保留（不删除聊天文件，重建后仍可打开旧对话）\n删除后不可恢复，确认删除并继续写入吗？',
      { title: '删除同名旧角色并重新写入', okText: '删除并写入', danger: true }
    );
    if (!_ok) return { cancelled: true };
    // REST 公共头（CSRF）与父窗口 origin（srcdoc iframe 相对路径会解析失败，照 _tavernPersistPrimaryWorld 模式拼绝对地址）
    const getHeaders = _tavernFn('getRequestHeaders');
    const headers = getHeaders ? getHeaders() : { 'Content-Type': 'application/json' };
    let origin = '';
    try {
      const _pl = (window.parent && window.parent.location) ? window.parent.location : null;
      if (_pl && _pl.origin && /^https?:/.test(_pl.origin)) origin = _pl.origin;
    } catch (_oErr) { origin = ''; }
    const warnings = [];
    let deleted = 0;
    // 1) 删除同名角色卡；delete_chats=false 保留历史聊天文件
    for (let i = 0; i < targets.length; i++) {
      const c = targets[i];
      const resp = await fetch(origin + '/api/characters/delete', {
        method: 'POST',
        headers: headers,
        body: JSON.stringify({ avatar_url: c.avatar, delete_chats: false })
      });
      if (!resp.ok) {
        let txt = '';
        try { txt = await resp.text(); } catch (_tErr) {}
        throw new Error('删除旧角色「' + c.name + '」失败 (HTTP ' + resp.status + '): ' + (txt || resp.statusText));
      }
      deleted++;
    }
    // 2) 连带删除绑定主世界书（失败仅告警：步骤5 会重建/覆盖，不阻断主流程）
    for (let i = 0; i < wbNames.length; i++) {
      const wn = wbNames[i];
      try {
        const wresp = await fetch(origin + '/api/worldinfo/delete', {
          method: 'POST',
          headers: headers,
          body: JSON.stringify({ name: wn })
        });
        if (!wresp.ok) {
          let txt = '';
          try { txt = await wresp.text(); } catch (_tErr) {}
          warnings.push('旧主世界书「' + wn + '」删除失败 (HTTP ' + wresp.status + ')，写入时将尝试覆盖：' + (txt || wresp.statusText));
        }
      } catch (we) {
        warnings.push('旧主世界书「' + wn + '」删除异常：' + (we && we.message ? we.message : String(we)));
      }
    }
    // 3) 刷新角色列表，确保步骤1 _tavernCreateOrGet 的 getCharacterNames 不再命中旧名而走新建
    try { await _refreshCharacterList(); } catch (_rErr) {}
    return { deleted: deleted, worldbooks: wbNames, warnings: warnings };
  }



  // ===== 生成完整角色卡 =====
  /* 预览/导出同款 MVU 条目内容规范化（所见即所得：预览显示 = 导出内容）。
   * 仅规范化 MVU 条目（InitVar/变量当前状态/更新规则/输出格式/格式强调），其余条目原样返回。
   * content 为空时返回 content:null——预览侧显示"待生成"，导出侧 buildExportCard 会另行填充默认内容。
   * ★用户反馈"导出的角色卡和聊天气泡里的不一样"：根因是预览显示 AI 原始 content（带 stat_data 根键/
   *   _/$ 只读字段/未规范化），而导出走规范化。统一后两端一致。 */
  export function normalizeMvuEntryContentForView(comment, content) {
    const cmt = comment || '';
    const commentLower = cmt.toLowerCase();
    const isInitVar = commentLower.indexOf('[initvar]') >= 0;
    const isVarList = (_entryCommentCore(cmt) === '变量当前状态' || _entryCommentCore(cmt) === '变量列表');
    const isVarRule = commentLower.indexOf('[mvu_update]') >= 0 && cmt.indexOf('变量更新规则') >= 0;
    const isVarFormat = commentLower.indexOf('[mvu_update]') >= 0 && cmt.indexOf('变量输出格式') >= 0 && cmt.indexOf('强调') < 0;
    const isVarFormatEmphasis = commentLower.indexOf('[mvu_update]') >= 0 && cmt.indexOf('变量输出格式强调') >= 0;
    const isPlaceholder = _entryCommentCore(cmt) === '占位符提醒' || (cmt.indexOf('占位') >= 0 && cmt.indexOf('提醒') >= 0);
    const isMvu = isInitVar || isVarList || isVarRule || isVarFormat || isVarFormatEmphasis || isPlaceholder;
    let out = content || '';
    if (!out || out.trim() === '') {
      return { content: null, mvu: isMvu };
    }
    if (isVarList) out = normalizeVarListContent(out);
    else if (isInitVar) out = normalizeInitVarContent(out);
    else if (isVarRule) out = normalizeVarUpdateRuleContent(out);
    else if (isVarFormat || isVarFormatEmphasis) out = normalizeVarOutputFormatContent(cmt, out);
    else if (isPlaceholder) out = normalizeStatusPlaceholderContent(out);
    return { content: out, mvu: isMvu };
  }

