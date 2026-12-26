import { _cwCheckMvuOpeningTags } from '../ai/truncation.js';
import { _cwEvents } from '../core/events.js';
import { logWarn } from '../core/toast.js';
import { _STORE_FORMAT_VERSION } from '../harness/store.js';
import { extractCharNames } from '../mvu/statusbar.js';
import { generateInitVarYaml, generateStatusPlaceholder, generateVarListContent, generateVarOutputEmphasis, generateVarOutputFormat, generateVarUpdateRule } from '../mvu/varlist.js';
import { _toStRegexScript } from '../st/tavern-regex.js';
import { normalizeMvuEntryContentForView } from '../st/tavern-worldbook.js';
import { MVU_BEAUTIFY_COMPLETE, MVU_BEAUTIFY_THINKING } from '../templates/mvu-html.js';
import { EJS_PLUGIN_SCRIPT, EJS_PLUGIN_SCRIPT_ID, _hasEjsContent } from '../worldbook/fixed-scripts.js';
import { _effectiveEntryEnabled, getEntryTemplate } from '../worldbook/infer.js';
import { isMVUEntry } from '../worldbook/keys.js';
import { _entryCommentCore } from '../worldbook/names.js';
import { _posToDepth, _posToNum, normalizeDepthPrompt } from '../worldbook/normalize.js';
import { normalizeRegexScripts } from '../worldbook/regex.js';
export function buildExportCard(cd) {
  // 导出前再收敛一次围栏，防止旧存档/外部导入的双层围栏原样导出
  try { if (cd) healHtmlFencesInCardData(cd); } catch (_hfEx) {}
    // 兼容 V3 格式：条目和扩展可能在 data 对象内
    const v3Data = cd.data || {};
    const rawEntries = (cd.character_book && cd.character_book.entries) || (v3Data.character_book && v3Data.character_book.entries) || [];
    const rawExtensions = cd.extensions || v3Data.extensions || {};
    // 从角色卡数据提取角色名列表，用于 MVU 条目内容自动生成
    const charNames = extractCharNames(cd, rawEntries);
    // ===== 预填充：自动填充 MVU 条目空内容（独立步骤，确保检测和schema生成使用填充后的数据）=====
    // ⚠️六大标准模板对齐：InitVar/变量当前状态/更新规则/输出格式/格式强调；变量分段(EJS)已按规范移除
    let filledEntries = rawEntries.map(function(e, i) {
      const comment = e.comment || ('条目' + (i + 1));
      // ⚠️与预览同款规范化（normalizeMvuEntryContentForView）：非空 MVU 条目规范化显示/导出，
      // 空 MVU 条目由导出端填充默认内容（预览端显示"待生成"）
      // ★修复（用户实况"把 <%__%> 写进角色卡导出才不报错"）：单条目内容异常必须兜底——
      //   任何规范化/解析抛错都只跳过该条目的规范化（用原内容），绝不中断整个导出/写入
      let nv = null;
      try {
        nv = normalizeMvuEntryContentForView(comment, e.content || '');
      } catch (_nvErr) {
        logWarn('buildExportCard.normalize[' + comment + ']', _nvErr);
        nv = null;
      }
      let outContent = e.content || '';
      if (nv && nv.content != null) {
        outContent = nv.content;
      } else if (!outContent || outContent.trim() === '') {
        const commentLower = comment.toLowerCase();
        if (commentLower.indexOf('[initvar]') >= 0) outContent = generateInitVarYaml(charNames);
        else if (_entryCommentCore(comment) === '变量当前状态' || _entryCommentCore(comment) === '变量列表') outContent = generateVarListContent();
        else if (commentLower.indexOf('[mvu_update]') >= 0 && comment.indexOf('变量更新规则') >= 0) outContent = generateVarUpdateRule(charNames);
        else if (commentLower.indexOf('[mvu_update]') >= 0 && comment.indexOf('变量输出格式') >= 0 && comment.indexOf('强调') < 0) outContent = generateVarOutputFormat();
        else if (commentLower.indexOf('[mvu_update]') >= 0 && comment.indexOf('变量输出格式强调') >= 0) outContent = generateVarOutputEmphasis();
        else if (_entryCommentCore(comment) === '占位符提醒') outContent = generateStatusPlaceholder();
      }
      return {
        id: e.id || (i + 1),
        keys: e.keys || [],
        secondary_keys: e.secondary_keys || [],
        comment: comment,
        content: outContent,
        constant: e.constant,
        selective: e.selective,
        insertion_order: e.insertion_order,
        enabled: _effectiveEntryEnabled(comment, e),
        position: e.position,
        use_regex: e.use_regex,
        extensions: e.extensions || {}
      };
    });
    // ===== 预填充结束 =====
    // ===== 改进Z5：MVU核心条目兜底——只要任意一项MVU条目存在，就自动补齐其余4类缺失条目 =====
    // 确保导出的角色卡永远包含完整可用的MVU系统
    const anyMVUExists = filledEntries.some(function(e) {
      return isMVUEntry(e.comment || '', e.content || '');
    });
    const mvuEntryExists = function(pred) {
      return filledEntries.some(pred);
    };
    if (anyMVUExists) {
      const _toAppend = [];
      let _idx = filledEntries.length;
      // InitVar
      if (!mvuEntryExists(function(e) {
          return (e.comment || '').toLowerCase().indexOf('[initvar]') >= 0;
        })) {
        _toAppend.push({
          id: _idx + 1,
          keys: [],
          secondary_keys: [],
          comment: '[InitVar]初始变量',
          content: generateInitVarYaml(charNames),
          constant: true,
          selective: false,
          insertion_order: 100,
          enabled: false,
          position: 0,
          use_regex: true,
          extensions: {}
        });
        _idx++;
      }
      // 变量当前状态（固定模板：{{format_message_variable::stat_data}} 宏注入）—— ⚠️depth=1 order=200 对齐 ENTRY_TEMPLATES/速查表（MVU ZOD 指南 5.2）
      if (!mvuEntryExists(function(e) {
          return ((e.comment || '').indexOf('变量当前状态') >= 0 || (e.comment || '').indexOf('变量列表') >= 0);
        })) {
        _toAppend.push({
          id: _idx + 1,
          keys: [],
          secondary_keys: [],
          comment: '变量当前状态',
          content: generateVarListContent(),
          constant: true,
          selective: false,
          insertion_order: 200,
          enabled: true,
          position: 4,
          depth: 1,
          order: 200,
          use_regex: true,
          extensions: {}
        });
        _idx++;
      }
      // [mvu_update]变量更新规则
      if (!mvuEntryExists(function(e) {
          return (e.comment || '').toLowerCase().indexOf('[mvu_update]') >= 0 && (e.comment || '').indexOf('变量更新规则') >= 0;
        })) {
        _toAppend.push({
          id: _idx + 1,
          keys: [],
          secondary_keys: [],
          comment: '[mvu_update]变量更新规则',
          content: generateVarUpdateRule(charNames),
          constant: true,
          selective: false,
          insertion_order: 200,
          enabled: true,
          position: 4,
          use_regex: true,
          extensions: {}
        });
        _idx++;
      }
      // [mvu_update]变量输出格式
      if (!mvuEntryExists(function(e) {
          return (e.comment || '').indexOf('变量输出格式') >= 0 && (e.comment || '').indexOf('强调') < 0;
        })) {
        _toAppend.push({
          id: _idx + 1,
          keys: [],
          secondary_keys: [],
          comment: '[mvu_update]变量输出格式',
          content: generateVarOutputFormat(),
          constant: true,
          selective: false,
          insertion_order: 200,
          enabled: true,
          position: 4,
          use_regex: true,
          extensions: {}
        });
        _idx++;
      }
      // ⚠️迭代：补齐模板6 [mvu_update]变量输出格式强调（默认 enabled=false——
      // 仅在测试发现 AI 不输出 <UpdateVariable> 块时才手动启用，六大模板缺一不可）
      if (!mvuEntryExists(function(e) {
          return (e.comment || '').indexOf('变量输出格式强调') >= 0;
        })) {
        _toAppend.push({
          id: _idx + 1,
          keys: [],
          secondary_keys: [],
          comment: '[mvu_update]变量输出格式强调',
          content: generateVarOutputEmphasis(),
          constant: true,
          selective: false,
          insertion_order: 200,
          enabled: false,
          position: 4,
          use_regex: true,
          extensions: {}
        });
        _idx++;
      }
      if (_toAppend.length) {
        filledEntries = filledEntries.concat(_toAppend);
        console.warn('[buildExportCard] Z5兜底：自动补齐缺失MVU条目 ' + _toAppend.map(function(e) {
          return e.comment;
        }).join('、'));
      }
    }
    let entries = filledEntries.map(function(e, i) {
      const comment = e.comment || ('条目' + (i + 1));
      const tmpl = getEntryTemplate(comment);
      const isConst = tmpl ? tmpl.constant : false;
      const isSel = tmpl ? tmpl.selective : true;
      const pos = tmpl ? tmpl.position : 4;
      const depth = tmpl ? tmpl.depth : 4;
      const order = tmpl ? tmpl.order : 100;
      const defaultGroup = tmpl ? tmpl.group : '';
      const defaultProb = tmpl ? tmpl.probability : 100;
      const defaultSL = tmpl ? tmpl.selectiveLogic : 0;
      const defaultPR = tmpl ? tmpl.prevent_recursion : false;
      const defaultER = tmpl ? tmpl.exclude_recursion : false;
      const defaultDUR = tmpl ? !!tmpl.delay_until_recursion : false;
      const defaultUseProb = tmpl ? tmpl.useProbability : false;
      const defaultScanDepth = tmpl ? tmpl.scan_depth : null;
      const defaultEnabled = tmpl && tmpl.enabled !== undefined ? tmpl.enabled : true;
      const ext = e.extensions || {};
      const rawPos = ext.position !== undefined ? ext.position : pos;
      // ⚠️完善：字符串 position 完整映射（before_char/after_char/before_an/after_an/@N/EMTop/EMBottom/outlet），
      // 修复旧实现只认 before_char、其余字符串全部落到 1 导致导出位置错乱
      const posNum = _posToNum(rawPos);
      // ★@N 深度拾取：原 depth 未显式指定时，用 @N 里的 N 覆盖
      const _posDepthFromStr = _posToDepth(rawPos);
      // ST规范：顶层position只接受 "before_char" 或 "after_char"
      // position=0 → before_char，其他所有值 → after_char
      const topPosStr = (posNum === 0) ? 'before_char' : 'after_char';
      // ST规范：role 仅 position=4(atDepth) 时有意义；position≠4 时导出为 null
      let roleVal = ext.role !== undefined && ext.role !== null ? ext.role : null;
      if (posNum !== 4) {
        roleVal = null;
      } else if (typeof roleVal === 'string') {
        roleVal = roleVal.toLowerCase() === 'user' ? 1 : (roleVal.toLowerCase() === 'assistant' ? 2 : 0);
      }
      const useProbVal = ext.useProbability !== undefined ? ext.useProbability : (ext.use_probability !== undefined ? ext.use_probability : defaultUseProb);
      const groupWeightVal = ext.group_weight !== undefined ? ext.group_weight : (ext.groupWeight !== undefined ? ext.groupWeight : 100);
      // MVU 安全网：[initvar] 条目必须 enabled=false；变量输出格式强调 默认 enabled=false
      // 注意：空内容填充已移至预填充步骤，此处仅保留类型检测用于 enabled 逻辑
      const commentLower = comment.toLowerCase();
      const isInitVar = commentLower.indexOf('[initvar]') >= 0;
      const isVarRule = commentLower.indexOf('[mvu_update]') >= 0 && comment.indexOf('变量更新规则') >= 0;
      const isVarFormat = commentLower.indexOf('[mvu_update]') >= 0 && comment.indexOf('变量输出格式') >= 0 && comment.indexOf('强调') < 0;
      const isVarFormatEmphasis = commentLower.indexOf('[mvu_update]') >= 0 && comment.indexOf('变量输出格式强调') >= 0;
      const outContent = e.content || '';
      return {
        id: e.id || (i + 1),
        keys: e.keys || [],
        secondary_keys: e.secondary_keys || (tmpl && tmpl.secondary_keys) || [],
        comment: comment,
        content: outContent,
        constant: e.constant !== undefined ? e.constant : isConst,
        selective: e.selective !== undefined ? e.selective : isSel,
        // ★3.1.65：补 extensions.order 兜底——AI 生成/导入只把 order 存在 extensions 时，
        //   旧实现只读顶层值，会让所有条目统一塌成默认 100，预算裁剪顺序失效。
        insertion_order: e.insertion_order || e.order || (ext && ext.order) || order,
        // ★3.1.65：透传 depth 显式标记（写盘时据此决定是否覆盖酒馆侧手改的 depth）
        _depthExplicit: e._depthExplicit === true ? true : undefined,
        enabled: isInitVar ? false : (isVarFormatEmphasis ? (e.enabled !== undefined ? e.enabled : false) : (e.enabled !== undefined ? e.enabled : defaultEnabled)),
        position: topPosStr,
        use_regex: e.use_regex !== undefined ? e.use_regex : true,
        extensions: {
          position: posNum,
          exclude_recursion: ext.exclude_recursion !== undefined ? ext.exclude_recursion : defaultER,
          display_index: i,
          probability: ext.probability !== undefined ? ext.probability : defaultProb,
          useProbability: useProbVal,
          depth: (_posDepthFromStr != null && ext.depth === undefined) ? _posDepthFromStr
               : (ext.depth !== undefined ? ext.depth : depth),
          selectiveLogic: ext.selectiveLogic !== undefined ? ext.selectiveLogic : defaultSL,
          group: ext.group || defaultGroup,
          prevent_recursion: ext.prevent_recursion !== undefined ? ext.prevent_recursion : defaultPR,
          scan_depth: ext.scan_depth !== undefined ? ext.scan_depth : defaultScanDepth,
          match_whole_words: ext.match_whole_words !== undefined ? ext.match_whole_words : null,
          case_sensitive: ext.case_sensitive !== undefined ? ext.case_sensitive : null,
          automation_id: ext.automation_id !== undefined ? ext.automation_id : '',
          group_override: ext.group_override !== undefined ? !!ext.group_override : false,
          /* 改进S：尊重用户配置，不再硬编码false */
          group_weight: groupWeightVal,
          delay_until_recursion: ext.delay_until_recursion !== undefined ? ext.delay_until_recursion : defaultDUR,
          /* 改进T：保留原值（数字=延迟N轮），不再强制boolean */
          use_group_scoring: ext.use_group_scoring !== undefined ? ext.use_group_scoring : false,
          role: roleVal,
          vectorized: ext.vectorized !== undefined ? ext.vectorized : false,
          sticky: ext.sticky !== undefined && ext.sticky !== null ? ext.sticky : null,
          cooldown: ext.cooldown !== undefined && ext.cooldown !== null ? ext.cooldown : null,
          delay: ext.delay !== undefined && ext.delay !== null ? ext.delay : null,
          match_persona_description: ext.match_persona_description !== undefined ? ext.match_persona_description : false,
          match_character_description: ext.match_character_description !== undefined ? ext.match_character_description : false,
          match_character_personality: ext.match_character_personality !== undefined ? ext.match_character_personality : false,
          match_character_depth_prompt: ext.match_character_depth_prompt !== undefined ? ext.match_character_depth_prompt : false,
          match_scenario: ext.match_scenario !== undefined ? ext.match_scenario : false,
          match_creator_notes: ext.match_creator_notes !== undefined ? ext.match_creator_notes : false,
          outlet_name: ext.outlet_name !== undefined ? ext.outlet_name : '',
          triggers: Array.isArray(ext.triggers) ? ext.triggers : [],
          character_filter: ext.character_filter !== undefined ? ext.character_filter : null,
          ignore_budget: ext.ignore_budget !== undefined ? !!ext.ignore_budget : false,
          addMemo: ext.addMemo !== undefined ? !!ext.addMemo : false
        }
      };
    });
    // ===== 深度防御：entries 里混入字符串/null/非对象时立即清理（常见于 depth_prompt.prompt 被误写入 entries 或用户操作残留字符串）=====
    entries = entries.filter(function(e) {
      return e && typeof e === 'object' && !Array.isArray(e);
    });
    // ===== 额外保险：如果 entry.comment 缺失但 content 像 "【...】：..." 这种 depth_prompt 式长文本，加一个 fallback comment 防止后续流程炸 =====
    entries = entries.map(function(e) {
      if (!e.comment && e.content && typeof e.content === 'string') {
        const first = e.content.split('\n')[0].trim();
        if (first.length > 8 && first.length <= 60) e = Object.assign({}, e, {
          comment: first.slice(0, 40)
        });
      }
      return e;
    });
    // ST规范：换行符统一使用 \r\n
    const toCRLF = function(str) {
      if (!str) return str;
      return str.replace(/\r?\n/g, '\r\n');
    };
    // normalizeRegexScripts 已提取为外层共享函数（导入/导出共用）
    const cardName = cd.name || '未命名世界';
    // 世界书名：显式覆盖优先，留空则跟随角色卡名（与旧版自由填写世界书名的语义一致）
    const _wbOverride = String((cd && (cd.worldbook_name || (v3Data && v3Data.worldbook_name))) || '').trim();
    const bookName = _wbOverride || cardName;
    const cardDesc = cd.description || '';
    // 检测是否包含MVU核心条目：宽泛匹配——只要存在任意 MVU 核心条目（含 [initvar] 或其他MVU特征，即使缺 [InitVar]）也视为 MVU 卡
    // 🐛修复：简化冗余判定（原先 hasInitVar 精确判定 + hasAnyMVU 宽泛判定再合并，等价于直接宽泛判定）
    const hasMVUEntries = filledEntries.some(function(e) {
      return isMVUEntry(e.comment || '', e.content || '');
    });
    let rawFirstMes = cd.first_mes || '';
    // MVU 卡的开场白必须含 <StatusPlaceHolderImpl/>（即使 first_mes 为空也追加，保证状态栏正常显示）
    if (hasMVUEntries && rawFirstMes.indexOf('<StatusPlaceHolderImpl') < 0) {
      rawFirstMes = rawFirstMes.replace(/<StatusPlaceHolderImpl\s*\/>/gi, '').trim() + '\n\n<StatusPlaceHolderImpl/>';
    }
    const cardFirstMes = toCRLF(rawFirstMes);
    // ⚠️修复：cd.alternate_greetings 可能是字符串（旧卡/手改JSON），.map 会直接 TypeError，先做数组保护
    const cardAltGreetings = (Array.isArray(cd.alternate_greetings) ? cd.alternate_greetings : []).map(function(g) {
      // ⚠️改进R5：非字符串元素（null/数字/对象）会令 toCRLF 崩溃，加 typeof 守卫
      if (typeof g !== 'string') g = '';
      let greeting = toCRLF(g);
      // MVU开局变量初始化：在alternate_greetings中保留<UpdateVariable>段（覆盖[InitVar]默认值）
      // 同时确保每个alt greeting也含<StatusPlaceHolderImpl/>占位符
      if (hasMVUEntries && greeting.indexOf('<StatusPlaceHolderImpl') < 0) {
        greeting = greeting.replace(/<StatusPlaceHolderImpl\s*\/>/gi, '').trim() + '\n\n<StatusPlaceHolderImpl/>';
      }
      return greeting;
    });
    // ★3.1.40：导出/写入最终关口复核 MVU 开场白标签（StatusPlaceHolder 已在上方兜底追加；
    //   UpdateVariable 不自动编造，仅 console 告警，提示 AI/用户补开局初始化块）
    try {
      const _mvuOpenMissingExport = _cwCheckMvuOpeningTags(cardFirstMes, cardAltGreetings, hasMVUEntries);
      if (_mvuOpenMissingExport.length) {
        console.warn('[export] MVU 开场白缺少必需标签：\n - ' + _mvuOpenMissingExport.join('\n - '));
      }
      // ★3.1.42：不再做空值告警（空值是否合法由本卡更新规则 / schema 决定），仅保留 3.1.40 标签存在性复核。
    } catch (_mvuOpenExportErr) {}
    const cardSysPrompt = toCRLF(cd.system_prompt || '');
    const cardCreatorNotes = toCRLF(cd.creator_notes || '我的写卡器创建');
    // 优先从 data.depth_prompt 读取（v3规范），回退到 extensions.depth_prompt（v2兼容）
    // 改进D：深拷贝避免引用污染源cardData（多次buildExportCard会累积修改role/depth）
    // 修复：若来源是 JSON 字符串（形如 '{"prompt":"...","depth":0,"role":"system"}'），先反序列化再操作，
    //   否则 JSON.parse(JSON.stringify(string)) 仍是字符串，后续 .depth= 会抛 "Cannot create property 'depth' on string"
    const _rawDpSrc = cd.depth_prompt ? cd.depth_prompt : (rawExtensions.depth_prompt ? rawExtensions.depth_prompt : {
      prompt: '',
      depth: 4,
      role: 'system'
    });
    const _depthPromptSrc = normalizeDepthPrompt(_rawDpSrc, 4);
    const depthPrompt = JSON.parse(JSON.stringify(_depthPromptSrc));
    // 修正 depth_prompt.role 为字符串
    if (typeof depthPrompt.role === 'number') {
      depthPrompt.role = depthPrompt.role === 1 ? 'user' : (depthPrompt.role === 2 ? 'assistant' : 'system');
    }
    if (depthPrompt.depth === undefined) depthPrompt.depth = 4;
    const builtCardData = {
      name: cardName,
      description: cardDesc,
      personality: cd.personality || '',
      scenario: cd.scenario || '',
      first_mes: cardFirstMes,
      // ★3.0.13 修复：ST 导入 V3 卡只读 data.mes_example——原 builtCardData 漏了该字段（只写在顶层），
      //   AI 用 ::: set mes_example 写的对话示例导出后直接丢失（真实导出卡实证：会话内 464 字，导出 JSON 无此键）
      mes_example: cd.mes_example || '',
      creator_notes: cardCreatorNotes,
      system_prompt: cardSysPrompt,
      creator: '我的写卡器',
      character_version: '',
      alternate_greetings: cardAltGreetings,
      group_only_greetings: [],
      depth_prompt: depthPrompt,
      extensions: (function() {
        // 检测是否包含MVU变量系统条目（复用前面的检测结果）
        const hasMVU = hasMVUEntries;
        const existingRx = normalizeRegexScripts(rawExtensions.regex_scripts);
        const existingScripts = (rawExtensions.tavern_helper && rawExtensions.tavern_helper.scripts) || [];
        const mvuScripts = existingScripts.slice();
        const mvuRegex = existingRx.slice();
        if (hasMVU) {
          // 自动注入MVU bundle.js脚本（如果尚未存在）
          // 使用 MVU 规范的固定UUID，确保兼容
          const hasBundle = mvuScripts.some(function(s) {
            return (s.content || '').indexOf('MagVarUpdate') >= 0 || (s.content || '').indexOf('bundle.js') >= 0;
          });
          if (!hasBundle) {
            mvuScripts.push({
              type: 'script',
              enabled: true,
              name: 'MVU',
              id: '961f366d-e403-45c2-8155-3d14ec86de53',
              content: "import'https://testingcf.jsdelivr.net/gh/MagicalAstrogy/MagVarUpdate@008f155167284a2201dd68c700199eef195845cb/artifact/bundle.js';",
              info: '',
              button: {
                enabled: true,
                buttons: [{
                    name: '重新处理变量',
                    visible: false
                  },
                  {
                    name: '重新读取初始变量',
                    visible: false
                  },
                  {
                    name: '快照楼层',
                    visible: false
                  },
                  {
                    name: '重演楼层',
                    visible: false
                  },
                  {
                    name: '重试额外模型解析',
                    visible: false
                  },
                  {
                    name: '清除旧楼层变量',
                    visible: false
                  }
                ]
              },
              data: {}
            });
          }
          // ⚠️用户要求：变量结构脚本（zod schema）由 AI 在 MVU Tab 按 9.1.5/9.1.6 工作流一条一条生成，不再导出时自动注入
          // （原 isMvuSchemaComplete / hasSchema / generateMvuSchemaScript 自动注入逻辑已移除）
          // ⚠️用户要求：WTC（世界书调用脚本）不再自动注入，由 AI 按需在 MVU Tab 生成
          // （原 hasWTC 自动注入逻辑已移除）
          // 自动注入MVU必备正则脚本（5条：正则1-5；正则6 美化状态栏由 AI 在 MVU Tab 生成）
          // 正则1：仅格式思维链 - 从提示词中移除<Analysis>段（AI思维链不需要重复发送）
          const hasAnalysisRegex = mvuRegex.some(function(r) {
            return (r.findRegex || '').indexOf('Analysis') >= 0 && r.promptOnly;
          });
          if (!hasAnalysisRegex) {
            mvuRegex.push({
              id: 'd668c8a6-fa6a-444d-a5d6-8f68b73a3c36',
              scriptName: '仅格式思维链',
              findRegex: '/<Analysis>[\\s\\S]+?<\\/Analysis>/gm',
              replaceString: '',
              trimStrings: [],
              placement: [2],
              disabled: false,
              markdownOnly: false,
              promptOnly: true,
              runOnEdit: false, // StageDog标准：避免编辑消息时重复执行
              substituteRegex: 0,
              minDepth: null,
              maxDepth: null
            });
          }
          // 正则2：只发送最新2楼的变量更新 - 从提示词移除旧UpdateVariable段（minDepth=4保留最近2楼）
          const hasUpdateVarPromptRegex = mvuRegex.some(function(r) {
            return (r.findRegex || '').indexOf('UpdateVariable') >= 0 && r.promptOnly;
          });
          if (!hasUpdateVarPromptRegex) {
            mvuRegex.push({
              id: '5bb4b588-23ca-4564-8df5-882104eff764',
              scriptName: '只发送最新2楼的变量更新',
              findRegex: '/<(UpdateVariable|JSONPatch|initvar)>[\\s\\S]*?<\\/\\1>/gm',
              replaceString: '',
              trimStrings: [],
              placement: [2],
              disabled: false,
              markdownOnly: false,
              promptOnly: true,
              runOnEdit: false, // StageDog标准：避免编辑消息时重复执行
              substituteRegex: 0,
              minDepth: 4,
              maxDepth: null
            });
          }
          // 正则3：[美化]变量完成 - 美化已完成的UpdateVariable显示（markdownOnly）
          const hasBeautifyCompleteRegex = mvuRegex.some(function(r) {
            return r.id === '6fb572ae-a9ea-436d-9779-ad100f1ff7f5';
          });
          if (!hasBeautifyCompleteRegex) {
            mvuRegex.push({
              id: '6fb572ae-a9ea-436d-9779-ad100f1ff7f5',
              scriptName: '[美化]变量完成',
              findRegex: '/<UpdateVariable(?:variable)?>\\s*([\\s\\S]*?)\\s*<\\/UpdateVariable(?:variable)?>/gsi',
              replaceString: MVU_BEAUTIFY_COMPLETE,
              trimStrings: [],
              placement: [2],
              disabled: false,
              markdownOnly: true,
              promptOnly: false,
              runOnEdit: false,
              substituteRegex: 0,
              minDepth: null,
              maxDepth: null
            });
          }
          // 正则4：[美化]变量更新中 - 美化流式输出中的UpdateVariable显示
          const hasBeautifyThinkingRegex = mvuRegex.some(function(r) {
            return r.id === 'bf1b7441-5cf1-426d-bd6c-911332be9923';
          });
          if (!hasBeautifyThinkingRegex) {
            mvuRegex.push({
              id: 'bf1b7441-5cf1-426d-bd6c-911332be9923',
              scriptName: '[美化]变量更新中',
              findRegex: '/<UpdateVariable(?:variable)?>(?!.*<\\/UpdateVariable(?:variable)?>)\\s*(.*)\\s*$/gsi',
              replaceString: MVU_BEAUTIFY_THINKING,
              trimStrings: [],
              placement: [2],
              disabled: false,
              markdownOnly: true,
              promptOnly: false,
              runOnEdit: false,
              substituteRegex: 0,
              minDepth: null,
              maxDepth: null
            });
          }
          // 月相1-4已删除
          // 正则5：[不发送]隐藏状态栏标记 - 从提示词移除 <StatusPlaceHolderImpl/>（AI不需要看到占位符）
          const hasHidePlaceholderRegex = mvuRegex.some(function(r) {
            return (r.findRegex || '').indexOf('StatusPlaceHolderImpl') >= 0 && r.promptOnly && !r.markdownOnly;
          });
          if (!hasHidePlaceholderRegex) {
            mvuRegex.push({
              id: 'mvu-status-hide',
              scriptName: '[不发送]隐藏状态栏标记',
              findRegex: '/<StatusPlaceHolderImpl\\/>/g',
              replaceString: '',
              trimStrings: [],
              placement: [2],
              disabled: false,
              markdownOnly: false,
              promptOnly: true,
              runOnEdit: false, // StageDog标准：避免编辑消息时重复执行
              substituteRegex: 0,
              minDepth: null,
              maxDepth: null
            });
          }
          // ⚠️用户要求：正则6（[美化]MVU状态栏）由 AI 在 MVU Tab 按 9.1.6 工作流一条一条生成，不再导出时自动注入
          // （原 hasStatusBarRegex / MVU_STATUS_BAR_HTML 回退注入逻辑已移除）
        }

        // ===== 自动注入 EJS 提示词模板插件（检测到 EJS 内容时）=====
        // 与 MVU bundle.js 同理：让导出的角色卡自带 ST-Prompt-Template 自动安装脚本
        // ★★★ 修复「Cannot access 'cardData'/'builtCardData' before initialization」（TDZ）★★★
        // 根因：此段位于 builtCardData 对象字面量的属性值 IIFE 内部——const 绑定在初始化表达式
        //   求值期间已进入 TDZ，`_hasEjsContent(builtCardData)` 是"自引用"→ 必抛 ReferenceError。
        //   这也解释了用户"把 <%__%> 写进角色卡导出才正常"：<%__%> 令 _hasEjsContent(cd) 短路为 true，
        //   跳过了对 builtCardData 的求值，属于碰巧不炸的假性绕过（且会让 MVU 识别失效）。
        // 修复：EJS 内容必然来自原始卡 cd（buildExportCard 只规范化/注入，不删除 EJS），检查 cd 即等价。
        if (_hasEjsContent(cd)) {
          const hasEjsPlugin = mvuScripts.some(function(s) {
            return s && (s.id === EJS_PLUGIN_SCRIPT_ID ||
                         String(s.name || '').indexOf('自动安装提示词模板') >= 0 ||
                         String(s.content || '').indexOf('自动安装插件/index.js') >= 0);
          });
          if (!hasEjsPlugin) {
            mvuScripts.push(JSON.parse(JSON.stringify(EJS_PLUGIN_SCRIPT)));
          }
        }
        // ★v221 修复：导出 JSON 的正则统一转换后落盘。mvuRegex 内既有归一化条目也有内置注入条目，统一转换。
        // ★3.0.13 修复（真实导出卡实证）：v221 转成的 snake_case + source/destination 是 TavernHelper
        //   updateTavernRegexesWith 的入参类型（TavernRegex），不是 ST 角色卡里 extensions.regex_scripts 的结构。
        //   ST 1.19.1 public/scripts/extensions/regex/engine.js 直接读 scriptName/findRegex/placement/markdownOnly/promptOnly：
        //   导入后 placement/markdownOnly 全丢 → script.placement.includes 抛错、状态栏永不渲染。
        //   正确的导出结构 = ST 原生 camelCase RegexScript（与正常卡「陈天爱」一致）。写入酒馆路径仍用 _convertRegexScript。
        const exportedRegex = mvuRegex.map(function(r) { return _toStRegexScript(r); }).filter(Boolean);
        return {
          talkativeness: '0.5',
          fav: false,
          world: bookName,
          depth_prompt: depthPrompt,
          regex_scripts: exportedRegex,
          'xiaobaix-template': {
            enabled: false,
            template: '',
            customRegex: '',
            disableParsers: false,
            skipFirstMessage: false,
            recentMessageCount: 0,
            limitToRecentMessages: false
          },
          tavern_helper: {
            scripts: mvuScripts,
            variables: (rawExtensions.tavern_helper && rawExtensions.tavern_helper.variables) || {}
          }
        };
      })(),
      character_book: (function() {
        // ⚠️完善：保留/导出 Lorebook 顶层元数据（CCv3 规范字段）
        //   description/scan_depth/token_budget/recursive_scanning 仅在源卡有明确值时写出，
        //   无值时省略（ST 会按全局设置处理），保证与旧行为完全兼容
        const _cbSrc = cd.character_book || (v3Data.character_book) || {};
        const _cbOut = {
          name: bookName,
          entries: entries
        };
        if (typeof _cbSrc.description === 'string' && _cbSrc.description) _cbOut.description = _cbSrc.description;
        if (typeof _cbSrc.scan_depth === 'number' && !isNaN(_cbSrc.scan_depth)) _cbOut.scan_depth = _cbSrc.scan_depth;
        if (typeof _cbSrc.token_budget === 'number' && !isNaN(_cbSrc.token_budget)) _cbOut.token_budget = _cbSrc.token_budget;
        if (typeof _cbSrc.recursive_scanning === 'boolean') _cbOut.recursive_scanning = _cbSrc.recursive_scanning;
        return _cbOut;
      })()
    };
    // ⚠️改进R6：data.format='milk' 必须在 return 前设置（旧代码在 return 之后是死代码）
    if (builtCardData && !builtCardData.format) builtCardData.format = 'milk';
    // ST规范：顶层需要重复 data 中的关键字段（v3格式顶层用 creatorcomment，data内沿用 creator_notes）
    // CCv3 规范：导出时带创建/修改时间戳（Unix 秒，UTC）；creation_date 缺省为 0（未知）
    const _ccv3Creation = (typeof cd.creation_date === 'number') ? cd.creation_date :
      ((v3Data && typeof v3Data.creation_date === 'number') ? v3Data.creation_date : 0);
    return {
      name: cardName,
      description: cardDesc,
      personality: cd.personality || '',
      scenario: cd.scenario || '',
      first_mes: cardFirstMes,
      mes_example: cd.mes_example || '',
      creatorcomment: cardCreatorNotes,
      avatar: (cd.avatar && /^data:image\/(?:png|jpe?g|gif|webp);base64,[A-Za-z0-9+/=]+$/.test(String(cd.avatar))) ? cd.avatar : 'none',
      talkativeness: '0.5',
      fav: false,
      create_date: new Date().toISOString(),
      creation_date: _ccv3Creation,
      modification_date: Math.floor(Date.now() / 1000),
      spec: 'chara_card_v3',
      spec_version: '3.0',
      data: builtCardData
    };
  }



  // ============================================================================
  // SECTION 12  用户使用习惯画像（本地记录 · 个性化写卡辅助）
  // 设计原则：埋点轻、存储独立、分析可解释、应用直接反哺 AI 提示词
  // ============================================================================
  export const USER_PROFILE_KEY = 'szxq_user_profile_v1';

export const USER_PROFILE_MAX_EVENTS = 120;

export const USER_SKILL_KEY = 'szxq_writing_skill_v1';

export const _UP_GENRE_KEYWORDS = {
    '仙侠/修仙': ['修仙','宗门'],
    '玄幻/奇幻': ['玄幻','魔法'],
    '都市/校园': ['都市','校园'],
    '末世/废土': ['末世','丧尸'],
    '科幻/赛博': ['科幻','赛博'],
    '恋爱/养成': ['恋爱','养成'],
    '经营/模拟': ['经营','模拟'],
    '推理/悬疑': ['推理','悬疑'],
    '恐怖/惊悚': ['恐怖','怪谈'],
    '克苏鲁':   ['克苏鲁'],
  };

export const _UP_SCALE_KEYWORDS = {
    dark: ['暗黑','残酷'],
    nsfw: ['NSFW','涩涩'],
    safe: ['全年龄','治愈'],
  };



  // ============ SECTION 12.5  摩擦事件与困难点推测 ============
  // 习惯画像回答"用户喜欢什么"；摩擦画像回答"用户卡在哪"——共用存储，规则引擎不同
  export const UP_FRICTION_WINDOW_MS = 5 * 60 * 1000;

   // 5min 滑动窗口
  export const UP_FRICTION_MAX = 200;

                    // 摩擦事件环形缓冲

  // 显式疑问信号：从用户消息文本里识别
  export const _UP_QUESTION_PATTERNS = [
    { key:'howto',    re:/(怎么|如何|怎样|咋|在哪|哪里)/,                       label:'操作疑问',    weight:1 },
    { key:'why',      re:/(为什么|怎么会|怎么没|咋没|为啥)/,                   label:'结果困惑',    weight:2 },
    { key:'cando',    re:/(能不能|可不可以|可以吗|支持吗)/,                   label:'能力试探',    weight:1 },
    { key:'help',     re:/(帮我|求|弄不好|搞不定|不会|不懂|教我|给个示例)/,      label:'明确求助',    weight:3 },
    { key:'negative', re:/(不对|重来|太差|不像|不是这样|不满意|错了|不好)/,      label:'负面反馈',    weight:3 },
    { key:'concept',  re:/(什么是|什么意思|啥意思|什么区别|有啥区别|是啥)/,       label:'概念疑惑',    weight:1 },
  ];


  // 摩擦类型权重：高权事件（撤回/重试/求助/不满）更容易触发主动提示
  export const _UP_FRICTION_WEIGHTS = {
    'revoke': 2, 'retry': 3, 'continue': 1, 'edit': 1,
    'agent-retry': 3, 'idle-loop': 3, 'repeat-self': 3, 'verbose': 1,
    // ★v206 事件驱动采集：::: 操作块执行失败（权限拒绝/格式无效/解析失败）自动进摩擦画像
    'op-failed': 2,
  };

export const UserProfile = (function() {
    const DEFAULT = function() {
      return {
        version: 1, createdAt: Date.now(), updatedAt: Date.now(), disabled: false,
        counters: { cardsSaved:0, cardsImported:0, aiCalls:0, userMessages:0,
                    entriesAdded:0, entriesUpdated:0, entriesDeleted:0,
                    statusBarGenerated:0, frontendGenerated:0,
                    revokes:0, edits:0, quickActions:0,
                    retries:0, continues:0, agentRetries:0 },
        actionUsage: {}, genreTags: {}, scaleVotes: { safe:0, dark:0, nsfw:0 },
        fieldStats: {}, commentPrefixes: {},
        entryStats: { totalCount:0, totalContentLen:0, constCount:0, yamlCount:0, keyCount:0, keyedCount:0 },
        recentEvents: [],
        frictions: [],   // [{ ts, kind, detail, weight }]
        // ===== 反馈语料库：撤回/重试/编辑时的内容样本（供离线分析提炼写作规约）=====
        feedback: [],    // [{ ts, kind, aiReply, userNextMsg, userEdit, analyzed }]
        // ===== 写作规约：从语料提炼的 avoid/prefer 规则（带 hits 计数与衰减）=====
        writingRules: { avoid: [], prefer: [] },  // [{ text, hits, lastSeen }]
        lastAnalysisAt: 0,
      };
    };

    let _cache = null;
    function load() {
      if (_cache) return _cache;
      try {
        const raw = localStorage.getItem(USER_PROFILE_KEY);
        if (raw) {
          const p = JSON.parse(raw), d = DEFAULT();
          // ★v209：未来版本画像拒绝加载（用户回退旧脚本时避免旧代码覆盖新数据）；
          //   旧/同版本照常宽容合并（新增字段自动补默认，已是低风险策略）
          if (p.version && p.version > _STORE_FORMAT_VERSION) {
            logWarn('UserProfile', '画像为未来格式 v' + p.version + '（当前 v' + _STORE_FORMAT_VERSION + '），忽略并使用默认画像');
          } else {
            _cache = Object.assign(d, p);
            _cache.counters   = Object.assign(d.counters,   p.counters   || {});
            _cache.scaleVotes = Object.assign(d.scaleVotes, p.scaleVotes || {});
            _cache.entryStats = Object.assign(d.entryStats, p.entryStats || {});
            _cache.frictions  = Array.isArray(p.frictions) ? p.frictions : [];
            _cache.version = _STORE_FORMAT_VERSION;   // 版本对齐当前 schema
            return _cache;
          }
        }
      } catch (e) { logWarn('UserProfile.load', e); }
      _cache = DEFAULT();
      return _cache;
    }

    let _saveTimer = null;
    function save(immediate) {
      const doSave = function() {
        _saveTimer = null;
        try {
          const p = load(); p.updatedAt = Date.now();
          if (p.recentEvents.length > USER_PROFILE_MAX_EVENTS) {
            p.recentEvents = p.recentEvents.slice(-USER_PROFILE_MAX_EVENTS);
          }
          if (Array.isArray(p.frictions) && p.frictions.length > UP_FRICTION_MAX * 2) {
            p.frictions = p.frictions.slice(-UP_FRICTION_MAX);
          }
          localStorage.setItem(USER_PROFILE_KEY, JSON.stringify(p));
        } catch (e) {
          if (_isStorageQuotaError(e)) {   // 空间不足：先丢事件流再丢摩擦流
            try { const p = load(); p.recentEvents = []; p.frictions = []; localStorage.setItem(USER_PROFILE_KEY, JSON.stringify(p)); } catch (_) {}
          }
        }
      };
      if (immediate) { if (_saveTimer) clearTimeout(_saveTimer); doSave(); }
      else if (!_saveTimer) _saveTimer = setTimeout(doSave, 300);
    }

    function pushEvent(type, brief) {
      const p = load();
      p.recentEvents.push({ ts: Date.now(), type: type, brief: String(brief || '').slice(0, 80) });
      if (p.recentEvents.length > USER_PROFILE_MAX_EVENTS * 2) p.recentEvents = p.recentEvents.slice(-USER_PROFILE_MAX_EVENTS);
    }
    function incCounter(k, d) { const p = load(); p.counters[k] = (p.counters[k] || 0) + (d == null ? 1 : d); }

    // ---- 摩擦事件记录 ----
    function _frictionWeight(kind) {
      if (_UP_FRICTION_WEIGHTS[kind] != null) return _UP_FRICTION_WEIGHTS[kind];
      // 前缀匹配（question:xxx 已在表里；兜底用 kind 冒号前段）
      if (kind && kind.indexOf(':') > 0) {
        const base = kind.split(':')[0];
        return _UP_FRICTION_WEIGHTS[base] || 1;
      }
      return 1;
    }
    function recordFriction(kind, detail, weight) {
      const p = load();
      if (p.disabled) return;
      try {
        const w = (weight != null) ? weight : _frictionWeight(kind);
        p.frictions.push({ ts: Date.now(), kind: kind, detail: String(detail||'').slice(0,60), weight: w });
        if (p.frictions.length > UP_FRICTION_MAX * 2) p.frictions = p.frictions.slice(-UP_FRICTION_MAX);
        pushEvent('friction', kind + (detail ? ':'+detail : ''));
        save();
      } catch (e) { logWarn('UP.recordFriction', e); }
    }

    // ---------------- 采集接口 ----------------
    function recordUserMessage(text, opts) {
      opts = opts || {};
      if (load().disabled) return;
      try {
        if (!opts.skipCount) incCounter('userMessages');
        const p = load();
        for (const g in _UP_GENRE_KEYWORDS) {
          for (const kw of _UP_GENRE_KEYWORDS[g]) {
            if (text.indexOf(kw) >= 0) { p.genreTags[g] = (p.genreTags[g]||0)+1; break; }
          }
        }
        for (const s in _UP_SCALE_KEYWORDS) {
          for (const kw of _UP_SCALE_KEYWORDS[s]) {
            if (text.indexOf(kw) >= 0) { p.scaleVotes[s] = (p.scaleVotes[s]||0)+1; break; }
          }
        }
        pushEvent('msg', text.slice(0, 40));
        save();
      } catch (e) { logWarn('UP.recordUserMessage', e); }
    }
    function recordAction(action) {
      if (load().disabled) return;
      try { const p = load(); p.actionUsage[action] = (p.actionUsage[action]||0)+1; incCounter('quickActions'); pushEvent('action', action); save(); } catch (_) {}
    }
    function recordAgentChoice(text) {
      if (load().disabled) return;
      try { pushEvent('choice', text.slice(0,40)); recordUserMessage(text, { skipCount: true }); save(); } catch (_) {}
    }
    function recordAiCall() { if (!load().disabled) try { incCounter('aiCalls'); save(); } catch(_){} }
    function recordOpsChange(cr) {
      if (!cr || load().disabled) return;
      try { incCounter('entriesAdded', cr.added||0); incCounter('entriesUpdated', cr.updated||0); incCounter('entriesDeleted', cr.deleted||0); save(); } catch(_){}
    }
    function recordStatusBarGenerated() { if (!load().disabled) try { incCounter('statusBarGenerated'); pushEvent('statusbar',''); save(); } catch(_){} }
    function recordFrontendGenerated(n) { if (!load().disabled) try { incCounter('frontendGenerated', n||1); save(); } catch(_){} }
    function recordCardImported() { if (!load().disabled) try { incCounter('cardsImported'); pushEvent('card-imported',''); save(); } catch(_){} }

    // ---- 带摩擦信号的采集 ----
    // 用户消息：原有采集 + 疑问/重复/长消息摩擦检测
    function recordUserMessageWithFriction(text) {
      if (load().disabled) return [];
      recordUserMessage(text);
      try {
        const hits = [];
        for (let i = 0; i < _UP_QUESTION_PATTERNS.length; i++) {
          const q = _UP_QUESTION_PATTERNS[i];
          if (q.re.test(text)) {
            hits.push(q.key);
            recordFriction('question:'+q.key, text.slice(0,40), q.weight);
          }
        }
        if (text.length >= 200) recordFriction('verbose', '长消息('+text.length+'字)', 1);
        // 高频重复同一句话（用户觉得 AI 没听懂）：最近两条 msg 完全相同
        const p = load();
        const recentMsgs = p.recentEvents.filter(function(e){ return e.type === 'msg'; });
        if (recentMsgs.length >= 2) {
          const a = recentMsgs[recentMsgs.length-1].brief || '';
          const b = recentMsgs[recentMsgs.length-2].brief || '';
          if (a && a === b) recordFriction('repeat-self', text.slice(0,30), 3);
        }
        return hits;
      } catch (e) { logWarn('UP.msgFriction', e); return []; }
    }
    // ---------------- 反馈语料库（内容样本，供离线分析） ----------------
    const FEEDBACK_MAX = 80;            // 反馈总条数上限（环形缓冲）
    const FEEDBACK_CONTENT_MAX = 1500;  // 单条内容字段截断上限
    const FEEDBACK_PAIRS_MAX = 6;       // 单条样本最多保留几对对照
    function recordFeedback(fb) {
      if (load().disabled) return;
      try {
        const p = load();
        p.feedback = Array.isArray(p.feedback) ? p.feedback : [];
        const pairs = Array.isArray(fb.entryPairs) ? fb.entryPairs.slice(0, FEEDBACK_PAIRS_MAX).map(function(pr) {
          return {
            name: String(pr.name || '').slice(0, 80),
            action: pr.action || 'update',
            before: String(pr.before || '').slice(0, FEEDBACK_CONTENT_MAX),
            after: String(pr.after || '').slice(0, FEEDBACK_CONTENT_MAX),
            semantics: pr.semantics || 'baseline-vs-ai',
            acceptedContent: pr.acceptedContent ? String(pr.acceptedContent).slice(0, FEEDBACK_CONTENT_MAX) : ''
          };
        }) : [];
        p.feedback.push({
          ts: Date.now(),
          kind: fb.kind || 'revoke',
          semantics: fb.semantics || '',
          changeSummary: fb.changeSummary || null,
          entryPairs: pairs,
          aiReply: String(fb.aiReply || '').slice(0, FEEDBACK_CONTENT_MAX),
          userNextMsg: String(fb.userNextMsg || '').slice(0, FEEDBACK_CONTENT_MAX),
          userEdit: String(fb.userEdit || '').slice(0, FEEDBACK_CONTENT_MAX),
          analyzed: false
        });
        if (p.feedback.length > FEEDBACK_MAX) p.feedback = p.feedback.slice(-FEEDBACK_MAX);
        save();
      } catch (e) { logWarn('UP.recordFeedback', e); }
    }
    // 用户下一条消息回填到最近的未分析 revoke/retry 样本（最强不满信号）
    function attachNextMessage(msg) {
      if (load().disabled || !msg) return;
      try {
        const p = load();
        p.feedback = Array.isArray(p.feedback) ? p.feedback : [];
        // 不设硬时间窗：只匹配"最近一条未分析的 revoke/retry"（Agent 循环可能跑很久）
        for (let i = p.feedback.length - 1; i >= 0; i--) {
          const f = p.feedback[i];
          if (f.analyzed) continue;
          if ((f.kind === 'revoke' || f.kind === 'retry') && !f.userNextMsg) {
            f.userNextMsg = String(msg).slice(0, FEEDBACK_CONTENT_MAX);
            save();
            return;
          }
        }
      } catch (e) { logWarn('UP.attachNext', e); }
    }
    // 规约合并：按文本去重，重复命中 +1，lastSeen 刷新；90 天未命中自动降权移除
    function mergeWritingRules(rules) {
      if (!rules || load().disabled) return;
      try {
        const p = load();
        p.writingRules = p.writingRules || { avoid: [], prefer: [] };
        const now = Date.now();
        const _90d = 90 * 24 * 3600 * 1000;
        // _replace 模式（回滚场景）：先清空目标分类再写入
        const _replaceMode = !!(rules && rules._replace);
        if (_replaceMode) {
          if (Array.isArray(rules.avoid)) p.writingRules.avoid = [];
          if (Array.isArray(rules.prefer)) p.writingRules.prefer = [];
        }
        // 规则质量门槛：拒绝空泛/过短/过长/无动词的规则（用户手动导入时跳过）
        const _isQualityRule = function(text, opts) {
          if (!text) return false;
          const t = String(text).trim();
          if (opts && opts.skipQualityCheck) return true;
          if (t.length < 4 || t.length > 300) return false;
          // ★P2-8：取消"建议/尽量"开头白名单与动词黑名单——AI 提炼的任何合理规则都保留，用户可在面板手动删
          return true;
        };
        const _fromUserImport = !!(rules && rules._fromUserImport);
        // ★v313：删除黑名单——用户在面板删除的规约文本永久记入黑名单，
        //   提炼（_mergeArr）/展示（getWritingRules）一律跳过 → 被删规则不会因 feedback 语料还在而被重新提炼复活
        const _deletedSet = _getDeletedRuleSet();
        const _mergeArr = function(arr, list) {
          (list || []).forEach(function(item) {
            const text = typeof item === 'string' ? item : String(item && item.text || '').trim();
            const category = (typeof item === 'object' && item && item.category) ? String(item.category) : 'general';
            const evidence = (typeof item === 'object' && item && item.evidence) ? String(item.evidence).slice(0, 120) : '';
            if (!text) return;
            if (_deletedSet.has(text)) return; // ★v313：用户删过的规则，重新提炼时直接丢弃（防复活）
            if (!_isQualityRule(text, { skipQualityCheck: _fromUserImport })) {
              logWarn('UP.mergeRules.skip', '空泛规则已丢弃: ' + text.slice(0, 40));
              return;
            }
            const hit = arr.find(function(r) { return r.text === text; });
            if (hit) {
              hit.hits = (hit.hits || 1) + 1;
              hit.lastSeen = now;
              if (!hit.category || hit.category === 'general') hit.category = category;
              if (evidence && !hit.evidence) hit.evidence = evidence;
            } else {
              arr.push({ text: text, hits: 1, lastSeen: now, category: category, evidence: evidence });
            }
          });
          return arr.filter(function(r) { return (now - (r.lastSeen || 0)) < _90d; });
        };
        p.writingRules.avoid = _mergeArr(p.writingRules.avoid, rules.avoid);
        p.writingRules.prefer = _mergeArr(p.writingRules.prefer, rules.prefer);
        // 衰减：90天未命中且 hits<=1 的直接淘汰；老规则但命中过多次保留
        ['avoid','prefer'].forEach(function(k) {
          p.writingRules[k] = (p.writingRules[k] || []).filter(function(r) {
            if (!r) return false;
            const age = now - (r.lastSeen || 0);
            if (age < _90d) return true;
            return (r.hits || 1) >= 2;
          });
        });
        p.lastAnalysisAt = now;
        save(true);
        try { _persistSkillFile(); } catch (_psErr) { logWarn('persistSkillFile', _psErr); }
      } catch (e) { logWarn('UP.mergeRules', e); }
    }
    // ★v313：删除黑名单存取——用户删除的规约文本永久记录，防"feedback 语料还在→重新提炼复活"
    function _getDeletedRuleSet() {
      try {
        const raw = localStorage.getItem('szxq_writing_rule_deleted_v1');
        const arr = raw ? JSON.parse(raw) : [];
        return new Set(Array.isArray(arr) ? arr : []);
      } catch (_) { return new Set(); }
    }
    function _addDeletedRule(text) {
      try {
        const s = _getDeletedRuleSet();
        s.add(String(text || '').trim());
        const arr = Array.from(s).filter(function(t) { return t; });
        while (arr.length > 500) arr.shift(); // 上限500条防膨胀
        localStorage.setItem('szxq_writing_rule_deleted_v1', JSON.stringify(arr));
      } catch (_) {}
    }
    function _persistSkillFile() {
      const p = load();
      const skill = { version: 2, updatedAt: Date.now(), rules: p.writingRules || { avoid: [], prefer: [] } };
      try {
        let history = [];
        try { history = JSON.parse(localStorage.getItem('szxq_writing_skill_history_v1') || '[]'); } catch (_) {}
        if (Array.isArray(history)) {
          const _last = history[history.length - 1];
          const _same = _last && JSON.stringify(_last.rules) === JSON.stringify(skill.rules);
          if (!_same) {
            history.push({ ts: Date.now(), rules: JSON.parse(JSON.stringify(skill.rules)) });
            while (history.length > 5) history.shift();
            try { localStorage.setItem('szxq_writing_skill_history_v1', JSON.stringify(history)); } catch (_) {}
          }
        }
      } catch (_histErr) { logWarn('_persistSkillFile.history', _histErr); }
      try {
        localStorage.setItem(USER_SKILL_KEY, JSON.stringify(skill));
      } catch (e) {
        if (_isStorageQuotaError(e)) {
          skill.rules.avoid = (skill.rules.avoid || []).slice(0, 20);
          skill.rules.prefer = (skill.rules.prefer || []).slice(0, 20);
          try { localStorage.setItem(USER_SKILL_KEY, JSON.stringify(skill)); } catch (_) {}
        }
      }
    }
    function _loadSkillFile() {
      try {
        const raw = localStorage.getItem(USER_SKILL_KEY);
        if (!raw) return null;
        const s = JSON.parse(raw);
        if (!s || !s.rules) return null;
        return s;
      } catch (_) { return null; }
    }
    function markFeedbackAnalyzed() {
      try {
        const p = load();
        (p.feedback || []).forEach(function(f) { f.analyzed = true; });
        save();
      } catch (_) {}
    }
    function getWritingRules() {
      const skill = _loadSkillFile();
      const r = (skill && skill.rules) || (load().writingRules || { avoid: [], prefer: [] });
      // ★v313：展示层过滤删除黑名单——skill 文件若残留用户已删规则，不再显示也不参与注入
      const _deletedSet = _getDeletedRuleSet();
      const _notDeleted = function(arr) {
        return (arr || []).filter(function(r) {
          return r && !_deletedSet.has(String(r.text || '').trim());
        });
      };
      const sorted = function(arr) {
        return _notDeleted(arr).slice().sort(function(a, b) { return (b.hits || 0) - (a.hits || 0); });
      };
      return { avoid: sorted(r.avoid), prefer: sorted(r.prefer) };
    }
    // 按规则文本删除（避免下标因排序错位）；同时同步 skill 文件
    function removeWritingRule(kind, text) {
      if (kind !== 'avoid' && kind !== 'prefer') return false;
      const _text = String(text || '').trim();
      if (!_text) return false;
      try {
        // ★v313：删除即入黑名单（防 feedback 语料重新提炼复活）
        _addDeletedRule(_text);
        const p = load();
        p.writingRules = p.writingRules || { avoid: [], prefer: [] };
        if (Array.isArray(p.writingRules[kind])) {
          p.writingRules[kind] = p.writingRules[kind].filter(function(r) {
            return !r || String(r.text || '') !== _text;
          });
        }
        save(true);
        // ★v313：skill 文件兜底删除——规则可能只存在于 skill 文件（导入/历史版本残留），本地删不到时直接操作 skill 文件
        //   ⚠️ skill 存在时直接删 skill 里的该条再写回（保留其他规则），不拿本地全量覆盖（防本地旧镜像丢规则）
        let _skillHit = false;
        try {
          const s = _loadSkillFile();
          if (s && s.rules && Array.isArray(s.rules[kind])) {
            const _sBefore = s.rules[kind].length;
            s.rules[kind] = s.rules[kind].filter(function(r) {
              return !r || String(r.text || '') !== _text;
            });
            if (s.rules[kind].length !== _sBefore) {
              _skillHit = true;
              try { localStorage.setItem(USER_SKILL_KEY, JSON.stringify(s)); } catch (_) {}
            }
          }
        } catch (_sErr) { logWarn('UP.removeWritingRule.skill', _sErr); }
        if (!_skillHit) {
          // skill 无该规则（或不存在）→ 本地删除后按原逻辑同步镜像（无损：本地与 skill 本就一致）
          try { _persistSkillFile(); } catch (_psErr) { logWarn('persistSkillFile', _psErr); }
        }
        return true;
      } catch (e) {
        logWarn('UP.removeWritingRule', e);
        return false;
      }
    }
    // 是否值得跑一次离线分析
    function shouldAnalyze() {
      const p = load();
      const unArr = (p.feedback || []).filter(function(f) { return !f.analyzed; });
      const un = unArr.length;
      if (un === 0) return false;
      const sinceLast = Date.now() - (p.lastAnalysisAt || 0);
      // 快速通道 A：累计 5 条立即分析
      if (un >= 5) return true;
      // 快速通道 B：有强对照（acceptedContent 或 ai-vs-user）→ 30s 冷却
      const _hasStrongPair = unArr.some(function(f) {
        return (f.entryPairs || []).some(function(pr) {
          return pr && (pr.acceptedContent || (pr.semantics === 'ai-vs-user' && pr.before && pr.after));
        });
      });
      if (_hasStrongPair && sinceLast >= 30 * 1000) return true;
      const byKind = {};
      unArr.forEach(function(f) { byKind[f.kind] = (byKind[f.kind] || 0) + 1; });
      const anyKind2 = Object.keys(byKind).some(function(k) { return byKind[k] >= 2; });
      if (anyKind2 && sinceLast >= 30 * 1000) return true;
      if (un >= 2 && sinceLast >= 2 * 60 * 1000) return true;
      // 单条兜底：3 分钟
      if (un >= 1 && sinceLast >= 3 * 60 * 1000) return true;
      return false;
    }
    function getUnanalyzedFeedback() {
      return (load().feedback || []).filter(function(f) { return !f.analyzed; });
    }

    // ---- 撤回/重试后，跟踪"用户最终接受版" ----
    function _pushPendingRegen(kind, msgIdx, tab) {
      const p = load();
      p.pendingRegen = Array.isArray(p.pendingRegen) ? p.pendingRegen : [];
      p.pendingRegen.push({
        ts: Date.now(),
        kind: kind,
        msgIdx: (msgIdx == null ? -1 : msgIdx),
        tab: tab || 'card',
        consumed: false
      });
      if (p.pendingRegen.length > 20) p.pendingRegen = p.pendingRegen.slice(-10);
    }
    function attachAcceptedContent(contentMap, tab) {
      if (!contentMap || load().disabled) return;
      try {
        const p = load();
        const pending = (p.pendingRegen || []).filter(function(x) {
          return !x.consumed && x.tab === (tab || 'card') && (Date.now() - x.ts) < 30 * 60 * 1000;
        });
        if (!pending.length) return;
        // 模糊匹配：剥装饰括号 + 小写
        const _norm = function(s) {
          return String(s || '')
            .replace(/^[<\[【⟦『「〈《\(]+|[>\]】⟧』」〉》\)]+$/g, '')
            .trim().toLowerCase();
        };
        const normMap = {};
        Object.keys(contentMap).forEach(function(k) { normMap[_norm(k)] = contentMap[k]; });
        const fb = p.feedback || [];
        for (let i = fb.length - 1; i >= 0; i--) {
          const f = fb[i];
          if (f.kind !== 'revoke' && f.kind !== 'retry') continue;
          if (!f.entryPairs || !f.entryPairs.length) continue;
          let touched = false;
          f.entryPairs.forEach(function(pr) {
            if (contentMap[pr.name] != null) {
              pr.acceptedContent = String(contentMap[pr.name]).slice(0, FEEDBACK_CONTENT_MAX);
              touched = true;
              return;
            }
            const hit = normMap[_norm(pr.name)];
            if (hit != null) {
              pr.acceptedContent = String(hit).slice(0, FEEDBACK_CONTENT_MAX);
              touched = true;
            }
          });
          if (touched) break;
        }
        pending.forEach(function(x) { x.consumed = true; });
        save();
      } catch (e) { logWarn('UP.attachAcceptedContent', e); }
    }
    // 顶层字段（description/first_mes 等）的"最终接受版"回填
    function attachAcceptedFields(fieldMap, tab) {
      if (!fieldMap || load().disabled) return;
      try {
        const p = load();
        const pending = (p.pendingRegen || []).filter(function(x) {
          return !x.consumedFields && x.tab === (tab || 'card') && (Date.now() - x.ts) < 30 * 60 * 1000;
        });
        if (!pending.length) return;
        const fb = p.feedback || [];
        for (let i = fb.length - 1; i >= 0; i--) {
          const f = fb[i];
          if (f.kind !== 'revoke' && f.kind !== 'retry') continue;
          if (!f.entryPairs || !f.entryPairs.length) continue;
          let touched = false;
          f.entryPairs.forEach(function(pr) {
            if (!pr.name || pr.name.indexOf('顶层字段·') !== 0) return;
            const key = pr.name.slice(5);
            if (fieldMap[key] != null) {
              pr.acceptedContent = String(fieldMap[key]).slice(0, FEEDBACK_CONTENT_MAX);
              touched = true;
            }
          });
          if (touched) break;
        }
        pending.forEach(function(x) { x.consumedFields = true; });
        save();
      } catch (e) { logWarn('UP.attachAcceptedFields', e); }
    }
    function recordRevoke(msgIdx, tab) {
      if (load().disabled) return;
      try {
        incCounter('revokes');
        _pushPendingRegen('revoke', msgIdx, tab);
        recordFriction('revoke', 'msg#'+(msgIdx==null?'?':msgIdx), 2);
        pushEvent('revoke', '');
        save();
      } catch (_) {}
    }
    function recordEdit(type, key) {
      if (load().disabled) return;
      try {
        incCounter('edits');
        const detail = type+(key?':'+key:'');
        recordFriction('edit', detail, 1);
        pushEvent('edit', detail);
        save();
      } catch (_) {}
    }
    function recordRetry(msgIdx, tab) {
      if (load().disabled) return;
      try {
        incCounter('retries');
        _pushPendingRegen('retry', msgIdx, tab);
        recordFriction('retry', 'msg#'+(msgIdx==null?'?':msgIdx), 3);
        pushEvent('retry', '');
        save();
      } catch (_) {}
    }
    function recordContinue() {
      if (load().disabled) return;
      try {
        incCounter('continues');
        recordFriction('continue', '', 1);
        pushEvent('continue', '');
        save();
      } catch (_) {}
    }
    function recordAgentStepRetry(stepIdx) {
      if (load().disabled) return;
      try {
        incCounter('agentRetries');
        recordFriction('agent-retry', 'step#'+stepIdx, 3);
        save();
      } catch (_) {}
    }
    function recordIdleLoop(context) {
      if (load().disabled) return;
      try { recordFriction('idle-loop', context||'', 3); save(); } catch (_) {}
    }

    function recordCardSaved(cardData) {
      if (load().disabled) return;
      try {
        incCounter('cardsSaved');
        const p = load();
        // 字段长度统计（哪些字段用户总会写满，哪些常留空）
        ['name','description','personality','scenario','first_mes','mes_example','creator_notes']
          .forEach(function(f) {
            const v = cardData && cardData[f], len = typeof v === 'string' ? v.length : 0;
            const st = p.fieldStats[f] || (p.fieldStats[f] = { filled:0, totalLen:0 });
            if (len > 0) st.filled++;
            st.totalLen += len;
          });
        // 条目写作习惯
        const es = p.entryStats;
        const entries = (cardData && cardData.character_book && cardData.character_book.entries) || [];
        entries.forEach(function(e) {
          const c = String(e.content || '');
          es.totalCount++; es.totalContentLen += c.length;
          if (e.constant) es.constCount++;
          if (/^[^\s:：]+[:：]/.test(c) && /\n\s+\S/.test(c)) es.yamlCount++;   // 启发式判断 YAML 结构
          const keys = e.keys || (e.key ? [e.key] : []);
          es.keyedCount++; es.keyCount += Array.isArray(keys) ? keys.length : 0;
          const m = String(e.comment || '').match(/^<?\[?([^\>\]\s]{2,12})/);
          if (m && m[1]) p.commentPrefixes[m[1]] = (p.commentPrefixes[m[1]]||0)+1;
        });
        pushEvent('card-saved', (cardData && cardData.name) || '');
        save(true);
      } catch (e) { logWarn('UP.recordCardSaved', e); }
    }

    // ---------------- 分析 ----------------
    function summarize() {
      const p = load();
      const topN = function(o, n) { return Object.keys(o).map(function(k) { return [k, o[k]]; })
        .sort(function(a,b) { return b[1]-a[1]; }).slice(0, n); };
      const sv = p.scaleVotes, maxV = Math.max(sv.safe||0, sv.dark||0, sv.nsfw||0);
      let scale = '未明确';
      if (maxV > 0) {
        const picks = [];
        if (sv.safe === maxV) picks.push('全年龄向');
        if (sv.dark === maxV) picks.push('暗黑向');
        if (sv.nsfw === maxV) picks.push('NSFW(18禁)');
        scale = picks.join(' / ');
      }
      const es = p.entryStats;
      return {
        topGenres: topN(p.genreTags, 3),
        scale: scale,
        avgLen: es.totalCount ? Math.round(es.totalContentLen / es.totalCount) : 0,
        constRate: es.totalCount ? Math.round(es.constCount / es.totalCount * 100) : 0,
        yamlRate: es.totalCount ? Math.round(es.yamlCount / es.totalCount * 100) : 0,
        avgKeys: es.keyedCount ? (es.keyCount / es.keyedCount).toFixed(1) : '0',
        topActions: topN(p.actionUsage, 5),
        topPrefixes: topN(p.commentPrefixes, 5),
        counters: p.counters,
        recentEvents: p.recentEvents.slice(-20).reverse(),
      };
    }

    // ---------------- 摩擦模式识别（滑动窗口 + 加权计数）----------------
    // 返回 [{ pattern, severity, title, hint }]，按严重度降序
    function detectFrictionPatterns(windowMs) {
      windowMs = windowMs || UP_FRICTION_WINDOW_MS;
      const p = load();
      if (!Array.isArray(p.frictions) || p.frictions.length === 0) return [];
      const since = Date.now() - windowMs;
      const recent = p.frictions.filter(function(f){ return f.ts >= since; });
      if (!recent.length) return [];

      // 加权计数：kind 前缀匹配，把 window 内所有匹配事件的 weight 求和
      const wsum = function(kindPrefix) {
        return recent.reduce(function(acc, f) {
          return acc + ((f.kind && f.kind.indexOf(kindPrefix) === 0) ? (f.weight || 1) : 0);
        }, 0);
      };
      const count = function(kindPrefix) {
        return recent.filter(function(f){ return f.kind && f.kind.indexOf(kindPrefix) === 0; }).length;
      };

      const patterns = [];

      // 撤回风暴：加权撤回 >= 4（即 2 次撤回）
      const wRevoke = wsum('revoke');
      if (wRevoke >= 4) {
        patterns.push({
          pattern: 'revoke-storm', severity: wRevoke >= 8 ? 3 : 2,
          title: '连续撤回',
          hint: '你最近连续撤回了 AI 的结果，说明它多次偏离预期。下次提问时明确写"这次要 XXX，不要 YYY"，或撤回后补一句方向再生成。'
        });
      }

      // 重试循环：加权重试 >= 6（即 2 次重试）
      const wRetry = wsum('retry');
      if (wRetry >= 6) {
        patterns.push({
          pattern: 'retry-loop', severity: 3,
          title: '反复重试',
          hint: '同一处反复重试，AI 很可能抓不住核心诉求。建议把期望拆成两三句说清，或直接指出不满意的具体点（如"性格太软，要更强势"）。'
        });
      }

      // 继续依赖：加权继续 >= 3（即 3 次继续）
      const wContinue = wsum('continue');
      if (wContinue >= 3) {
        patterns.push({
          pattern: 'continue-dependence', severity: 2,
          title: '持续续写',
          hint: '连续多次点「继续」，说明 AI 每次产出偏短。下次直接说"一次生成完整内容，不要分段"。'
        });
      }

      // 编辑热点：同一 detail 窗口内被编辑 >=2 次
      const editDetailMap = {};
      recent.filter(function(f){ return f.kind === 'edit'; }).forEach(function(f) {
        if (f.detail) editDetailMap[f.detail] = (editDetailMap[f.detail]||0)+1;
      });
      const hotEditKeys = Object.keys(editDetailMap).filter(function(k){ return editDetailMap[k] >= 2; });
      if (hotEditKeys.length) {
        patterns.push({
          pattern: 'edit-hotspot', severity: 2,
          title: '反复修改同一处',
          hint: '「' + hotEditKeys[0] + '」被反复手动修改。下次让 AI 生成时用更明确的描述（语气/风格/长度），争取一次到位。'
        });
      }

      // 疑问密集：加权 question >= 5
      const wQuestion = wsum('question:');
      if (wQuestion >= 5) {
        const kinds = {};
        recent.filter(function(f){ return f.kind && f.kind.indexOf('question:') === 0; })
          .forEach(function(f) { const k = f.kind.split(':')[1]; kinds[k] = (kinds[k]||0)+1; });
        const top = Object.keys(kinds).sort(function(a,b){ return kinds[b]-kinds[a]; })[0];
        const tips = {
          howto:    '看起来你在找功能入口。右上「工作区」里集中了导入/导出/进度/权重等全部工具。',
          why:      '你多次追问"为什么"。建议直接告诉 AI "上一版哪里不对"，比问原因更容易修。',
          cando:    '你在试探能力边界——几乎所有 ST 世界书字段和 MVU 都能做，不确定时直接问"能不能做 XXX"。',
          help:     '检测到多次求助。可以点「检查」让 Agent 自动梳理缺口并补齐，或直接描述你想要的最终效果。',
          negative: '你多次表达不满。建议把"不对"具体化为"我不要 A，我要 B"，AI 修正精度会高很多。',
          concept:  '你在确认概念。试试点「查看进度」或让 AI 用一句话解释关键词，避免它一次说太多。'
        };
        patterns.push({
          pattern: 'question-dense', severity: 2,
          title: '疑问密集',
          hint: tips[top] || '你在连续提问，可以试试直接描述想要的结果，让 AI 反向补齐。'
        });
      }

      // 修正风暴：撤回 + 编辑 + 重试 同时出现（各至少 1 次）
      if (count('revoke') >= 1 && count('edit') >= 1 && count('retry') >= 1) {
        patterns.push({
          pattern: 'fix-storm', severity: 3,
          title: '反复修正',
          hint: '你在撤回、手动改、重试之间来回。这种情况通常说明沟通成本已经超过自己写。建议把需求用一句话写清，让 AI 从零生成一次，而不是继续局部修。'
        });
      }

      // 空转循环：>=1 次 idle-loop（单事件权重已 3）
      if (count('idle-loop') >= 1) {
        patterns.push({
          pattern: 'idle-loop', severity: 3,
          title: 'AI 空转',
          hint: 'AI 回复"已应用修改"但实际没变化——很可能没匹配到条目。点开预览面板双击该条目手动改，或告诉 AI 精确的条目名。'
        });
      }

      patterns.sort(function(a,b){ return b.severity - a.severity; });
      return patterns;
    }

    // ---------------- 应用：注入 AI 的偏好摘要 + 困难画像 ----------------
    function buildPromptHint(intent) {
      // 兼容单字符串和多意图数组（多意图取分类并集）
      const intents = Array.isArray(intent) ? intent.slice() : [intent || 'all'];
      if (intents.length === 0) intents.push('all');
      const s = summarize();
      const parts = [];

      // 意图 → 允许的分类（writing 永远注入，见下）
      const intentCatMap = {
        card:     ['structure', 'fields', 'general', 'scale'],
        mvu:      ['structure', 'general'],
        frontend: ['fields', 'general'],
        round:    ['structure', 'general'],
        runtime:  ['structure', 'general'],
        game:     ['structure', 'general'],
        maintain: ['general'],
        all:      ['structure', 'fields', 'general', 'scale']
      };
      const allowedCats = {};
      intents.forEach(function(it) {
        const cats = intentCatMap[it] || intentCatMap.all;
        cats.forEach(function(c) { allowedCats[c] = true; });
      });
      // 写作类规则始终注入（句子长短/比喻/描写/对话比例是全局约束）
      allowedCats.writing = true;
      if (intents.indexOf('card') >= 0 || intents.indexOf('all') >= 0) allowedCats.scale = true;

      // ★写作规约（从历史反馈提炼，按本轮场景过滤）
      try {
        const rules = getWritingRules();
        // writing/structure/general 始终保留，其余按本轮意图过滤
        const _prio = function(arr) {
          return (arr || []).filter(function(r) {
            const c = r.category || 'general';
            if (c === 'writing' || c === 'structure' || c === 'general') return true;
            return allowedCats[c];
          });
        };
        const filteredAvoid = _prio(rules.avoid);
        const filteredPrefer = _prio(rules.prefer);
        const rlines = [];
        if (filteredAvoid.length) {
          rlines.push('【🔴 用户明确讨厌的写法 · 必须避免（违反视为输出失败）】');
          filteredAvoid.slice(0, 8).forEach(function(r) { rlines.push('· ' + r.text + (r.hits > 1 ? '（×' + r.hits + '）' : '')); });
        }
        if (filteredPrefer.length) {
          if (rlines.length) rlines.push('');
          rlines.push('【🟢 用户明确想要的写法 · 优先执行】');
          filteredPrefer.slice(0, 8).forEach(function(r) { rlines.push('· ' + r.text + (r.hits > 1 ? '（×' + r.hits + '）' : '')); });
        }
        if (rlines.length) parts.push(rlines.join('\n'));
      } catch (e) { logWarn('UP.hint.rules', e); }

      // ★注入"被拒版 vs 用户最终要的"强对照
      try {
        const p = load();
        const fb = p.feedback || [];
        const strongSamples = [];
        fb.forEach(function(f) {
          (f.entryPairs || []).forEach(function(pr) {
            if (!pr.before || pr.before.length < 20) return;
            if (pr.semantics === 'ai-vs-user' && pr.after && pr.after.length > 20) {
              strongSamples.push({ kind: 'ai-vs-user', name: pr.name, bad: pr.before, good: pr.after });
            } else if (pr.semantics === 'baseline-vs-ai' && pr.acceptedContent && pr.acceptedContent.length > 20 && pr.after && pr.after.length > 20 && pr.after !== pr.acceptedContent) {
              strongSamples.push({ kind: 'rejected-vs-accepted', name: pr.name, bad: pr.after, good: pr.acceptedContent });
            } else if (pr.semantics === 'user-rejected' && pr.action === 'delete' && pr.before.length > 30) {
              strongSamples.push({ kind: 'user-rejected', name: pr.name, bad: pr.before, good: '' });
            }
          });
        });
        const picked = strongSamples.slice(-4);
        if (picked.length > 0) {
          const lines = ['【历史对照样本（从你过去的真实修改里抓取，供参考写作风格）】'];
          picked.forEach(function(s, i) {
            lines.push('例' + (i + 1) + ' · 条目「' + s.name + '」' + (s.kind === 'user-rejected' ? '（用户主动删除）' : ''));
            lines.push('  ✗ 用户不要的写法：');
            lines.push('    ' + s.bad.slice(0, 300).replace(/\n/g, '\n    '));
            if (s.good) {
              lines.push('  ✓ 用户想要的写法：');
              lines.push('    ' + s.good.slice(0, 300).replace(/\n/g, '\n    '));
            }
          });
          lines.push('→ 请在本次创作中体现上述差异特征。');
          parts.push(lines.join('\n'));
        }
      } catch (e) { logWarn('UP.hint.samples', e); }

      // 习惯画像
      if (s.counters.cardsSaved || s.counters.userMessages) {
        const lines = ['【用户历史偏好画像（本地统计，仅供参考，以用户本轮明确指令为准）】'];
        if (s.topGenres.length) lines.push('· 常写题材：' + s.topGenres.map(function(g){ return g[0]+'('+g[1]+'次)'; }).join('、'));
        if (s.scale !== '未明确') lines.push('· 内容尺度倾向：' + s.scale);
        if (s.avgLen) lines.push('· 条目平均正文 ' + s.avgLen + ' 字；常驻占比 ' + s.constRate + '%；YAML结构化率 ' + s.yamlRate + '%；平均触发词 ' + s.avgKeys + ' 个');
        if (s.topPrefixes.length) lines.push('· 常用条目前缀：' + s.topPrefixes.map(function(x){ return x[0]+'('+x[1]+'次)'; }).join('、'));
        if (s.counters.cardsSaved) lines.push('· 累计完成角色卡 ' + s.counters.cardsSaved + ' 张；撤回 ' + s.counters.revokes + ' 次；手动编辑 ' + s.counters.edits + ' 次');
        lines.push('→ 请优先复用用户已有的命名/结构习惯，减少重复确认。');
        parts.push(lines.join('\n'));
      }

      // 摩擦画像（当前窗口内识别到的困难）
      try {
        const patterns = detectFrictionPatterns();
        if (patterns.length) {
          const fl = ['【用户当前遇到的困难（请据此主动调整策略）】'];
          patterns.forEach(function(p) { fl.push('· [' + p.title + '] ' + p.hint); });
          fl.push('→ 请主动简化表达、一次性给全产出、避免让用户再问一遍；若识别为表达不清，先复述理解再动笔。');
          parts.push(fl.join('\n'));
        }
        // 近期疑问类型
        const fr = load().frictions || [];
        const qKinds = {};
        fr.slice(-30).forEach(function(f) {
          if (f.kind && f.kind.indexOf('question:') === 0) {
            const k = f.kind.split(':')[1]; qKinds[k] = (qKinds[k]||0)+1;
          }
        });
        if (Object.keys(qKinds).length) {
          const mapping = { howto:'操作入口', why:'结果不符预期', cando:'能力边界', help:'需要示范', negative:'结果不满', concept:'概念解释' };
          const list = Object.keys(qKinds).map(function(k){ return mapping[k] || k; }).join('、');
          parts.push('【用户近期疑问类型】' + list + ' —— 请在回答时主动预判并减少这类问题。');
        }
      } catch (e) { logWarn('UP.buildPromptHint.friction', e); }

      return parts.join('\n\n');
    }

    // ---------------- 控制 ----------------
    function setDisabled(f) { const p = load(); p.disabled = !!f; save(true); }
    function isDisabled() { return !!load().disabled; }
    function clear() {
      try { localStorage.removeItem(USER_PROFILE_KEY); } catch (_) {}
      try { localStorage.removeItem(USER_SKILL_KEY); } catch (_) {}
      try { localStorage.removeItem('szxq_writing_skill_history_v1'); } catch (_) {}
      _cache = null;
    }
    function getRaw() { return load(); }
    function exportJson() { return JSON.stringify(load(), null, 2); }
    function importJson(txt) {
      try { const p = JSON.parse(txt); if (!p || typeof p !== 'object') return false;
        _cache = Object.assign(DEFAULT(), p); save(true); return true; } catch(_) { return false; }
    }

    return { recordUserMessage: recordUserMessage, recordAction: recordAction, recordAgentChoice: recordAgentChoice, recordAiCall: recordAiCall,
             recordOpsChange: recordOpsChange, recordStatusBarGenerated: recordStatusBarGenerated, recordFrontendGenerated: recordFrontendGenerated,
             recordCardSaved: recordCardSaved, recordCardImported: recordCardImported, recordRevoke: recordRevoke, recordEdit: recordEdit,
             // 摩擦信号
             recordUserMessageWithFriction: recordUserMessageWithFriction,
             recordRetry: recordRetry, recordContinue: recordContinue,
             recordAgentStepRetry: recordAgentStepRetry, recordIdleLoop: recordIdleLoop,
             recordFriction: recordFriction,
             detectFrictionPatterns: detectFrictionPatterns,
             summarize: summarize, buildPromptHint: buildPromptHint, setDisabled: setDisabled, isDisabled: isDisabled, clear: clear, getRaw: getRaw,
             exportJson: exportJson, importJson: importJson,
             // 反馈语料 / 写作规约
             recordFeedback: recordFeedback, attachNextMessage: attachNextMessage,
             attachAcceptedContent: attachAcceptedContent,
             attachAcceptedFields: attachAcceptedFields,
             mergeWritingRules: mergeWritingRules, markFeedbackAnalyzed: markFeedbackAnalyzed,
             getWritingRules: getWritingRules, removeWritingRule: removeWritingRule, shouldAnalyze: shouldAnalyze, getUnanalyzedFeedback: getUnanalyzedFeedback,
             saveNow: function() { save(true); } };
  })();



  // ★v206 事件总线·订阅（deepseek-harness event-producer-consumer 移植示例）：
  //   applyOps 单条操作失败（权限拒绝/格式无效/解析失败）自动进摩擦画像——
  //   各失败点无需再直调 recordFriction；订阅句柄保存在 _upOpFailedUnsub 供卸载清理。
  //   ⚠️依赖顺序：UserProfile 与 _cwEvents 均为 IIFE 顶层声明，此处注册发生在生产事件之前，安全。
  export const _upOpFailedUnsub = _cwEvents.on('writer/op-failed', function(p) {
    try {
      if (!p || !p.message) return;
      UserProfile.recordFriction('op-failed', String(p.message).slice(0, 60), _UP_FRICTION_WEIGHTS['op-failed'] || 2);
    } catch (_evErr) { logWarn('events.op-failed', _evErr); }
  });

