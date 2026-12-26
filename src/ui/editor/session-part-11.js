import { _ctxMarkEndPending, _ctxMarkStart, _ctxWindowStartIndex } from '../../ai/context-window.js';
import { CwAI } from '../../ai/cwai.js';
import { _findLatestInlineImagePayload } from '../../ai/generate.js';
import { MAJOR_CHANGE_SIGNALS_RE, _cwEffectiveMaxTokens, _cwPresetMaxTokens } from '../../ai/model.js';
import { autoContinueTruncatedOutput } from '../../ai/truncation.js';
import { classifyError, reportError, validateCardData } from '../../core/errors.js';
import { _cwEvents, _opsPipeline } from '../../core/events.js';
import { S } from '../../core/state.js';
import { CwErrors, logError, logWarn, showToast } from '../../core/toast.js';
import { _verifyEditBatch } from '../../edit/structured.js';
import { _renderChanges, _renderTurnNavigator } from '../../harness/changes.js';
import { _hEstimateTokens, _hLoadCompaction, _hShouldCompact } from '../../harness/compact.js';
import { _hRecordTurnUsage, _hSetRunningStatus, _renderTurnUsagePanel } from '../../harness/navigator.js';
import { _H_OP_TIME_LIMIT_MS, _NAME_SYN, _parseStepAssertions, buildPlanFromReportText, parseAgentPlan } from '../../harness/parse.js';
import { _buildPlanExecutionBlock, _renderPlanCard } from '../../harness/planui.js';
import { _renderAskUserCard, _renderTodoBar, _renderTurnProcess, _updateStatsPills } from '../../harness/render.js';
import { _hStatsAddTokens, _hStatsTurnEnd, _hTurnEnd, _hTurnStart, _hTurnStep, _hTurnStepDone } from '../../harness/report.js';
import { _HARNESS_STATE } from '../../harness/state.js';
import { _dedupeMvuSchemaScripts, _findMvuSchemaScriptIndex, _isMvuSchemaScript, generateMvuSchemaScript, normalizeMvuSchemaSource } from '../../mvu/initvar.js';
import { extractCharNames } from '../../mvu/statusbar.js';
import { generateStatusPlaceholder, generateVarListContent, generateVarOutputEmphasis, generateVarOutputFormat, generateVarUpdateRule, normalizeStatusPlaceholderContent, normalizeVarListContent, normalizeVarOutputFormatContent } from '../../mvu/varlist.js';
import { parseInitVar } from '../../mvu/yaml.js';
import { UserProfile } from '../../profile/user-profile.js';
import { buildPrompt } from '../../prompts/build.js';
import { CwRender } from '../../render/cwrender.js';
import { bindSectionToggles, renderMessageSections } from '../../render/messages.js';
import { scheduleCtxBarUpdate } from '../../render/preview.js';
import { _cwReasoningByMsg } from '../../render/think-row.js';
import { _shimStatusBarHtml } from '../../st/tavern-regex.js';
import { MVU_STATUS_BAR_HTML } from '../../templates/entries.js';
import { MVU_BEAUTIFY_COMPLETE, MVU_BEAUTIFY_THINKING } from '../../templates/mvu-html.js';
import { _sendRefreshGenBox } from '../prompt-modal.js';
import { _cwPromptOverrideTake } from '../send-panel.js';
import { ensureEjsPluginScriptInCardData, isFixedMvuScript } from '../../worldbook/fixed-scripts.js';
import { getEntryTemplate } from '../../worldbook/infer.js';
import { isMVUEntry } from '../../worldbook/keys.js';
import { computeEntryDiff } from '../../worldbook/match.js';
import { _entryCommentCore, normalizeMvuEntryComment } from '../../worldbook/names.js';
import { mergePartial } from '../../worldbook/normalize.js';
export function defs(E) {


        // ===== 进入MVU Tab时自动注入固定资产（bundle.js + 正则1-5）=====
        // ⚠️仅自动注入 bundle.js 和正则1-5；变量结构脚本/WTC/<状态栏>占位符提醒/正则6 由 AI 按 9.1.6 工作流一条一条生成
        // 这些资产固定不变，由写卡器自动管理，AI无权写入/删除（白名单拦截）
        // 提前注入到cardData，让用户在MVU Tab里就能看到完整资产，预览时也能正确渲染
        E.ensureFixedMvuAssetsInCardData = function ensureFixedMvuAssetsInCardData() {
          if (!S.cardData) return;
          S.cardData.extensions = S.cardData.extensions || {};
          S.cardData.extensions.tavern_helper = S.cardData.extensions.tavern_helper || {
            scripts: [],
            variables: {}
          };
          if (!S.cardData.extensions.tavern_helper.scripts) S.cardData.extensions.tavern_helper.scripts = [];
          if (!S.cardData.extensions.regex_scripts) S.cardData.extensions.regex_scripts = [];
          const thScripts = S.cardData.extensions.tavern_helper.scripts;
          let rxList = S.cardData.extensions.regex_scripts;
          const injected = [];

          // === 0b. ★v222 Fix-9c：存量条目名自愈——历史上 AI 用自创前缀（⟦MVU·更新规则⟧ / MVU·输出格式 等）
          //     建出的条目，重命名为标准名并强制模板 meta，恢复 8 条进度/模板兜底/状态栏联动 ===
          if (S.cardData.character_book && Array.isArray(S.cardData.character_book.entries)) {
            for (let _ei = 0; _ei < S.cardData.character_book.entries.length; _ei++) {
              const _entry = S.cardData.character_book.entries[_ei];
              if (!_entry || !_entry.comment) continue;
              const _normName = normalizeMvuEntryComment(_entry.comment);
              if (_normName !== _entry.comment) {
                const _tmplSelf = getEntryTemplate(_normName);
                _entry.comment = _normName;
                if (_tmplSelf) {
                  _entry.selective = _tmplSelf.selective;
                  _entry.constant = _tmplSelf.constant;
                  _entry.insertion_order = _tmplSelf.order;
                  _entry.keys = [];
                  _entry.secondary_keys = [];
                  if (_tmplSelf.enabled !== undefined) _entry.enabled = _tmplSelf.enabled;
                  _entry.extensions = _entry.extensions || {};
                  _entry.extensions.order = _tmplSelf.order;
                  _entry.extensions.position = _tmplSelf.position;
                  _entry.extensions.depth = _tmplSelf.depth;
                  // 规范化固定模板类 content（变量列表/输出格式/强调），更新规则/InitVar 走各自规范化
                  const _selfCore = _entryCommentCore(_normName);
                  if (_selfCore === '变量列表' || _selfCore === '变量当前状态') {
                    _entry.content = normalizeVarListContent(_entry.content);
                  } else if (_selfCore === '变量输出格式' || _selfCore === '变量输出格式强调') {
                    _entry.content = normalizeVarOutputFormatContent(_normName, _entry.content);
                  } else if (_selfCore === '占位符提醒') {
                    _entry.content = normalizeStatusPlaceholderContent(_entry.content);
                  }
                }
              }
            }
          }

          // === 0b2. ★v319.5 zod 变量结构脚本：可空字段修复 ===
          //   AI 直接写/行级编辑 schema 时可能漏 .nullable()（z.string().prefault(null) → 开局报错），
          //   每次落盘后统一扫一遍修正。
          try {
            for (let _nsi = 0; _nsi < thScripts.length; _nsi++) {
              const _ns = thScripts[_nsi];
              if (!_ns) continue;
              const _nc = String(_ns.content || '');
              if (_ns.id !== 'mvu-schema' && (_ns.name || '').indexOf('变量结构') < 0 && _nc.indexOf('registerMvuSchema') < 0) continue;
              const _nn = normalizeMvuSchemaSource(_nc);
              if (_nn !== _nc) { _ns.content = _nn; injected.push('zod 可空字段修复（.nullable()）'); }
            }
          } catch (_nzE0) {}
          // === 0b3. ★v319.17 变量结构脚本去重（历史遗留的两份变量结构）===
          try {
            const _dupRemoved = _dedupeMvuSchemaScripts(thScripts);
            if (_dupRemoved > 0) injected.push('变量结构重复脚本清理 ×' + _dupRemoved);
          } catch (_dedupeE) {}

          // === 0c. ★v222 Fix-11：存量正则2（id=5bb4b588）findRegex 纠偏——旧版本落盘为
          //     /<UpdateVariable>[\s\S]*?<\/UpdateVariable>/gm（漏 JSONPatch|initvar），
          //     归一化为完整版，防止独立 <JSONPatch>/<initvar> 块在最新2楼隐藏失效 ===
          for (let _r2i = 0; _r2i < rxList.length; _r2i++) {
            const _r2 = rxList[_r2i];
            if (_r2 && _r2.id === '5bb4b588-23ca-4564-8df5-882104eff764') {
              const _rf = _r2.findRegex || _r2.find_regex || '';
              if (_rf.indexOf('JSONPatch') < 0 || _rf.indexOf('initvar') < 0) {
                const _fixedR2 = '/<(UpdateVariable|JSONPatch|initvar)>[\\s\\S]*?<\\/\\1>/gm';
                if (_r2.findRegex !== undefined) _r2.findRegex = _fixedR2;
                if (_r2.find_regex !== undefined) _r2.find_regex = _fixedR2;
              }
            }
          }

          // === 0. 去重清理：移除已累积的重复固定正则（只保留每个id的第一份）===
          const _fixedRxIds = {
            'd668c8a6-fa6a-444d-a5d6-8f68b73a3c36': true,
            '5bb4b588-23ca-4564-8df5-882104eff764': true,
            '6fb572ae-a9ea-436d-9779-ad100f1ff7f5': true,
            'bf1b7441-5cf1-426d-bd6c-911332be9923': true,
            'mvu-status-hide': true
          };
          const _seenRxIds = {};
          const _dedupedRx = [];
          for (let _ri = 0; _ri < rxList.length; _ri++) {
            const _r = rxList[_ri];
            if (!_r) continue;
            const _rid = _r.id || '';
            if (_rid && _fixedRxIds[_rid]) {
              if (_seenRxIds[_rid]) continue;
              _seenRxIds[_rid] = true;
            }
            _dedupedRx.push(_r);
          }
          if (_dedupedRx.length !== rxList.length) {
            S.cardData.extensions.regex_scripts = _dedupedRx;
            rxList = _dedupedRx;
          }

          // === 0.5 存量 HTML 围栏：统一交给 healHtmlFencesInCardData 处理（保留围栏，不再剥除）===
  // === 0d. ★v223 Fix-14：存量开场白 <story> 解包——旧版写卡器在保存正文美化后会把
          //     first_mes 整个用 <story> 包裹（连同 <StatusPlaceHolderImpl/> 等占位标记），
          //     <story> 只应包裹 AI 聊天楼层正文，开场白属于"正文以外"，被包会导致正文美化
          //     正则优先吞掉占位符、状态栏渲染失效。打开旧卡时自动还原为纯文本。 ===
          const _unwrapFirstMesTag = function(_txt) {
            const _t = String(_txt || '');
            const _m = _t.match(/^\s*<(story|diary|letter|log|note|paper|message)[^>]*>([\s\S]*?)<\/\1>\s*$/i);
            return _m ? _m[2].trim() : _t;
          };
          if (typeof S.cardData.first_mes === 'string') {
            const _u = _unwrapFirstMesTag(S.cardData.first_mes);
            if (_u !== S.cardData.first_mes) {
              S.cardData.first_mes = _u;
              logWarn('derive.mes', '★v223 Fix-14：first_mes 已解包 <story> 错误包裹');
            }
          }
          if (Array.isArray(S.cardData.alternate_greetings)) {
            for (let _gi = 0; _gi < S.cardData.alternate_greetings.length; _gi++) {
              if (typeof S.cardData.alternate_greetings[_gi] === 'string') {
                const _u2 = _unwrapFirstMesTag(S.cardData.alternate_greetings[_gi]);
                if (_u2 !== S.cardData.alternate_greetings[_gi]) {
                  S.cardData.alternate_greetings[_gi] = _u2;
                  logWarn('derive.mes', '★v223 Fix-14：alternate_greetings[' + _gi + '] 已解包 <story> 错误包裹');
                }
              }
            }
          }

          // === 1. 注入 bundle.js（MVU本体脚本）===
          const hasBundle = thScripts.some(function(s) {
            return (s.content || '').indexOf('MagVarUpdate') >= 0 || (s.content || '').indexOf('bundle.js') >= 0;
          });
          if (!hasBundle) {
            thScripts.push({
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
                  }, {
                    name: '重新读取初始变量',
                    visible: false
                  },
                  {
                    name: '快照楼层',
                    visible: false
                  }, {
                    name: '重演楼层',
                    visible: false
                  },
                  {
                    name: '重试额外模型解析',
                    visible: false
                  }, {
                    name: '清除旧楼层变量',
                    visible: false
                  }
                ]
              },
              data: {}
            });
            injected.push('bundle.js');
          }

          // === 2. 变量结构 zod 脚本 ===
          // ★v192 双引擎：zod 脚本/更新规则/变量列表/输出格式/强调/占位提醒改由 _autoDeriveMvuWorkflowEntries
          //   从 [InitVar] 本地派生（InitVar 落盘后自动触发）——本函数只管 bundle.js 与正则1-5

          // === 4. 注入正则1：仅格式思维链（移除<Analysis>段）===
          const hasR1 = rxList.some(function(r) {
            return r.id === 'd668c8a6-fa6a-444d-a5d6-8f68b73a3c36' || ((r.findRegex || r.find_regex || '').indexOf('Analysis') >= 0 && r.promptOnly);
          });
          if (!hasR1) {
            rxList.push({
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
            injected.push('正则1(思维链)');
          }

          // === 5. 注入正则2：只发送最新2楼的变量更新 ===
          const hasR2 = rxList.some(function(r) {
            return r.id === '5bb4b588-23ca-4564-8df5-882104eff764' || ((r.findRegex || r.find_regex || '').indexOf('UpdateVariable') >= 0 && r.promptOnly);
          });
          if (!hasR2) {
            rxList.push({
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
            injected.push('正则2(变量更新截断)');
          }

          // === 6. 注入正则3：[美化]变量完成 ===
          const hasR3 = rxList.some(function(r) {
            return r.id === '6fb572ae-a9ea-436d-9779-ad100f1ff7f5';
          });
          if (!hasR3) {
            rxList.push({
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
            injected.push('正则3(变量完成美化)');
          }

          // === 7. 注入正则4：[美化]变量更新中 ===
          const hasR4 = rxList.some(function(r) {
            return r.id === 'bf1b7441-5cf1-426d-bd6c-911332be9923';
          });
          if (!hasR4) {
            rxList.push({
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
            injected.push('正则4(变量更新中美化)');
          }

          // === 8. 注入正则5：[不发送]隐藏状态栏标记 ===
          const hasR5 = rxList.some(function(r) {
            return r.id === 'mvu-status-hide' || ((r.findRegex || r.find_regex || '').indexOf('StatusPlaceHolderImpl') >= 0 && r.promptOnly && !r.markdownOnly);
          });
          if (!hasR5) {
            rxList.push({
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
            injected.push('正则5(隐藏状态栏标记)');
          }

          // === 9. <状态栏>占位符提醒条目 ===
          // ⚠️用户要求：占位符提醒条目由 AI 在 MVU Tab 一条一条生成，不再自动注入
          // （原逻辑已移除，AI 在生成状态栏相关条目时一并生成）

          // === 9b. ★v319.8 状态栏 HTML 自愈（回调签名）===
          //   AI 生成的 init 常写 populateCharacterData(data?.new_variables)——MVU 事件签名是
          //   (variables, variables_before_update)，data.new_variables 恒 undefined → 状态栏永远读不到变量。
          try {
            const _rxNow = (S.cardData.extensions.regex_scripts || []);
            for (let _ri2 = 0; _ri2 < _rxNow.length; _ri2++) {
              const _rr = _rxNow[_ri2];
              if (!_rr) continue;
              const _isSb = _rr.id === 'mvu-status-bar' ||
                (((_rr.findRegex || _rr.find_regex || '').indexOf('StatusPlaceHolderImpl') >= 0) && !_rr.promptOnly);
              if (!_isSb || typeof _rr.replaceString !== 'string') continue;
              const _fixedSb = _shimStatusBarHtml(_rr.replaceString);
              if (_fixedSb !== _rr.replaceString) { _rr.replaceString = _fixedSb; injected.push('状态栏脚本修复（回调/waitUntil）'); }
            }
          } catch (_sbHealErr) { logWarn('ensureFixedMvuAssets.statusBar', _sbHealErr); }

          // === 10. EJS 提示词模板插件（检测到 EJS 内容时自动注入）===
          try {
            if (ensureEjsPluginScriptInCardData(S.cardData)) {
              injected.push('EJS提示词模板插件');
            }
          } catch (_ejsInjErr) {
            logWarn('ensureFixedMvuAssets.ejs', _ejsInjErr);
          }

          if (injected.length > 0) {
            E.saveToStorage();
          }
          return injected;
        };


        // ============================================================================
        // ★★★ v192 双引擎：MVU 本地派生引擎（确定性工作下沉给代码，不交给模型）★★★
        // ----------------------------------------------------------------------------
        // 依据（Aider/DeepSeek harness "确定性工作交给代码"原则）：
        //   8 条工作流里只有第 2 条 [InitVar]（变量设计）和第 8 条状态栏 HTML 是创造性工作，
        //   第 1/3/4/5/6/7 条全部是 InitVar 的确定性派生物（生成函数早已存在，此前只走 UI 路径）。
        //   旧协议要求 AI"原样照抄固定模板"：输入端每轮注入模板 + 输出端每轮重抄 + 路径不一致重试，
        //   三份 token 全花在确定性内容上——现在 AI 只写 InitVar + 状态栏，其余 6 条落盘后自动派生。
        // 派生策略（三态 + 哈希标记，保护定制不被打回模板）：
        //   · 第 1 条 zod 脚本 / 第 3 条更新规则：缺失→创建；InitVar 相比上次派生真变了→同步重生成
        //     （哈希标记 _mvuDerivedIvHash 判定；没变时不动——AI/用户行级编辑的定制版受保护；
        //      同步块异常时不盖标记，下轮安全重试）；路径一致性从"事后体检"变为"结构上不可能错"。
        //   · 第 4/5/6/7 条固定模板：只在缺失时创建，已存在不覆盖（导出路径 normalizeVar* 仍会强制规范化）。
        // 返回派生/更新明细（用于 execnotes 回执），无变化返回 []。
        // ============================================================================
        E._autoDeriveMvuWorkflowEntries = function _autoDeriveMvuWorkflowEntries() {
          if (!S.cardData) return [];
          try {
            S.cardData.character_book = S.cardData.character_book || { entries: [] };
            if (!S.cardData.character_book.entries) S.cardData.character_book.entries = [];
            const entries = S.cardData.character_book.entries;
            const derived = [];

            // —— 找 [InitVar] 条目（不存在则不派生，也不清理已有派生物——保守策略）——
            let initVarEntry = null;
            for (let i = 0; i < entries.length; i++) {
              if (/\[initvar\]|<initvar>/i.test(String(entries[i].comment || ''))) { initVarEntry = entries[i]; break; }
            }
            if (!initVarEntry) return [];
            const initVarContent = String(initVarEntry.content || '');
            if (!initVarContent.trim()) return [];

            // —— ★复查修复：哈希标记同步（防"每轮打回模板"）——
            //   旧逻辑"现存内容≠模板即重生成"会在 InitVar 在场的每一轮触发——AI/用户行级编辑定制的
            //   zod（takeRight/enum/intersection 等 InitVar 推不出的高级特性）或更新规则，下一轮任何
            //   操作块都会被打回派生模板。修复：只在「上次派生后 InitVar 真的变了」才重生成第1/3条；
            //   首次接触（旧卡迁移，无标记）已存在的第1/3条一律不动（保守——不clobber既有内容）。
            S.cardData.extensions = S.cardData.extensions || {};
            S.cardData.extensions.tavern_helper = S.cardData.extensions.tavern_helper || { scripts: [], variables: {} };
            if (!Array.isArray(S.cardData.extensions.tavern_helper.scripts)) S.cardData.extensions.tavern_helper.scripts = [];
            let _ivH = 0;
            for (let _hi = 0; _hi < initVarContent.length; _hi++) { _ivH = (_ivH * 31 + initVarContent.charCodeAt(_hi)) | 0; }
            const _prevIvH = (typeof S.cardData.extensions._mvuDerivedIvHash === 'number') ? S.cardData.extensions._mvuDerivedIvHash : undefined;
            const _ivChanged = (_prevIvH !== undefined) && (_prevIvH !== _ivH);

            // —— 条目查找辅助：按核心名（剥前缀）精确匹配 ——
            const _findByCore = function(core, extra) {
              for (let i = 0; i < entries.length; i++) {
                const c = _entryCommentCore(String(entries[i].comment || ''));
                if (c === core && (!extra || extra(entries[i]))) return entries[i];
              }
              return null;
            };
            // —— 条目创建辅助（格式与 applyOps/EJS 批量写入一致）——
            const _createEntry = function(comment, content, cfg) {
              const e = {
                comment: comment,
                content: content,
                keys: (cfg && cfg.keys) || [],
                secondary_keys: [],
                constant: true,
                selective: false,
                insertion_order: (cfg && cfg.order) || 200,
                enabled: (cfg && cfg.enabled !== undefined) ? cfg.enabled : true,
                use_regex: true,
                extensions: {
                  position: (cfg && cfg.position !== undefined) ? cfg.position : 4,
                  depth: (cfg && cfg.depth !== undefined) ? cfg.depth : 0,
                  role: 0,
                  probability: 100,
                  useProbability: true,
                  prevent_recursion: false,
                  exclude_recursion: false,
                  delay_until_recursion: false,
                  group: '',
                  group_weight: 100,
                  match_whole_words: false
                }
              };
              entries.push(e);
              return e;
            };

            // —— 第1条 zod 脚本致命违规检测（★用户实况：AI 生成错误 schema 后写卡器体检误判已完成，错误永久留存）——
            //   只认"结构级错误"（变量系统直接无法运行或违反 MVU_ZOD 规范硬规则），不碰合法定制（takeRight/enum/intersection 等）
            const _schemaHasFatalViolation = function(_sc) {
              if (!_sc || typeof _sc !== 'string') return false;
              if (/import\s+[*\w{},\s]*\bz\b[*\w{},\s]*\s*from\s*['"]zod['"]/i.test(_sc)) return true;    // 不该 import z（运行期全局可用，import 反而冲突；涵盖 { z } / * as z / z 等形式）
              if (/\bstat_data\s*:\s*z\.object\b/.test(_sc)) return true;                   // 不该有 stat_data 根键（MVU 底层自动挂载）
              if (/export\s+function\s+registerMvuSchema\b/.test(_sc)) return true;         // 不该自定义本地函数（应 import + $(()=>注册)）
              if (/\bmvu\.registerSchema\b/.test(_sc)) return true;                          // 同上：MVU 环境没有 mvu 参数
              if (/\.default\(/i.test(_sc)) return true;                                       // 该用 z.prefault（z.default 与增量更新不兼容；schema 中 .default( 必为链式违规）
              if (/\.min\(\d|\.max\(\d/.test(_sc)) return true;                              // 该用 z.transform+_.clamp（min/max 丢弃越界值而非修复）
              if (/\.strict\(\)/.test(_sc)) return true;                                      // z.strict() 在 MVU ZOD 环境中不存在
              if (/\.passthrough\(\)/.test(_sc)) return true;                                 // z.passthrough() 不存在
              if (/z\.coerce\.boolean\(\)/.test(_sc)) return true;                            // 该用 z.boolean()（coerce.boolean 行为错误）
              return false;
            };

            // —— 第 1 条：zod 变量结构脚本（缺失→创建；InitVar 变化→同步重生成；否则不动——保护定制）——
            let _syncErr = false;   // ★#1/#3 同步块任一异常 → 不盖标记（下轮重试；内容已正确时重试为 no-op）
            try {
              const newSchema = generateMvuSchemaScript(initVarContent);
              if (newSchema && newSchema.trim()) {
                const thScripts = S.cardData.extensions.tavern_helper.scripts;
                // ★v222 Fix-13：坏 schema 副本清理——AI 可能把 zod 变量结构脚本落成多个副本（如旧版
                //   "脚本1"，import tavern_sync 错误路径 + 裸 registerMvuSchema），与固定 id=mvu-schema 并存。
                //   副本会让 ST 并行加载两份 schema（一份还 404），且 mvu-schema 更新时副本仍是旧内容。
                //   这里删除 id≠'mvu-schema' 且 content 含 registerMvuSchema/mvu_zod/mvu_schema 的脚本，保留唯一 mvu-schema。
                for (let _si = thScripts.length - 1; _si >= 0; _si--) {
                  const _s = thScripts[_si];
                  if (!_s || _s.id === 'mvu-schema') continue;
                  if (isFixedMvuScript(_s)) continue;
                  if ((_s.name || '').indexOf('变量结构') >= 0) continue;   // ★v294 name 合法 → 保护（外部导入的定制版，不删不改）
                  const _sc = String(_s.content || '');
                  if (_sc.indexOf('registerMvuSchema') >= 0 || _sc.indexOf('mvu_zod') >= 0 || _sc.indexOf('mvu_schema') >= 0) {
                    logWarn('derive.schema', '删除坏 schema 副本: id=' + _s.id + ' name=' + (_s.name || ''));
                    thScripts.splice(_si, 1);
                  }
                }
                let schemaScript = null;
                for (let i = 0; i < thScripts.length; i++) {
                  const s = thScripts[i];
                  if (!s || isFixedMvuScript(s)) continue;
                  if (s.id === 'mvu-schema' || (s.name || '').indexOf('变量结构') >= 0) { schemaScript = s; break; }
                }
                if (!schemaScript) {
                  thScripts.push({ type: 'script', enabled: true, name: '变量结构', id: 'mvu-schema', content: newSchema, info: '', button: { enabled: true, buttons: [] }, data: {} });
                  derived.push('第1条 zod脚本（本地派生）');
                } else if (_ivChanged || _schemaHasFatalViolation(String(schemaScript.content || ''))) {
                  // 两种重生成触发：
                  //  ① InitVar 相比上次派生真的变了（_ivChanged）——同步最新结构；
                  //  ② 现存脚本含"致命违规"（★用户实况：AI 生成的 schema 带 import z / stat_data 根键 /
                  //     z.default / min·max / 本地 registerMvuSchema 函数——变量系统直接无法运行，且写卡器
                  //     体检只看关键词误判"已完成"，错误脚本永久留存）——即使 InitVar 没变也重生成纠正。
                  //    InitVar 没变且无致命违规时不动（保护 AI/用户行级编辑的定制版，如 takeRight/enum/intersection）。
                  if (String(schemaScript.content || '') !== newSchema) {
                    schemaScript.content = newSchema;
                    derived.push('第1条 zod脚本（已按InitVar变更/致命违规同步重生成）');
                  }
                }
              }
            } catch (_e1) { _syncErr = true; logWarn('derive.schema', _e1); }

            // —— 第 3 条：[mvu_update]变量更新规则（同第1条策略：缺失→创建；InitVar 变化→重生成；否则不动）——
            try {
              const charNames = extractCharNames(S.cardData, entries);
              const newRule = generateVarUpdateRule(charNames);
              if (newRule && newRule.trim()) {
                const old3 = _findByCore('变量更新规则');
                if (!old3) {
                  _createEntry('[mvu_update]变量更新规则', newRule, { order: 200, position: 4, depth: 0 });
                  derived.push('第3条 更新规则（本地派生）');
                } else if (_ivChanged) {
                  if (String(old3.content || '') !== newRule) {
                    old3.content = newRule;
                    derived.push('第3条 更新规则（已按InitVar变更同步重生成）');
                  }
                }
              }
            } catch (_e2) { _syncErr = true; logWarn('derive.rule', _e2); }

            // —— 第 4/5/6/7 条：固定模板，只在缺失时创建 ——
            try {
              if (!_findByCore('变量列表') && !_findByCore('变量当前状态')) {
                _createEntry('变量列表', generateVarListContent(), { order: 200, position: 4, depth: 1 });
                derived.push('第4条 变量列表（本地派生）');
              }
              if (!_findByCore('变量输出格式强调')) {
                _createEntry('[mvu_update]变量输出格式强调', generateVarOutputEmphasis(), { order: 200, position: 4, depth: 0, enabled: false });
                derived.push('第6条 格式强调（本地派生）');
              }
              // 第5条要在第6条判定之后查（核心名"变量输出格式"是"变量输出格式强调"的前缀，_entryCommentCore 是全等匹配，顺序其实无碍——保持 5 在 6 后创建与检测函数命名一致）
              if (!_findByCore('变量输出格式')) {
                _createEntry('[mvu_update]变量输出格式', generateVarOutputFormat(), { order: 200, position: 4, depth: 0 });
                derived.push('第5条 输出格式（本地派生）');
              }
              // 第7条：<状态栏>占位符提醒（特征同 checkMvu8Entries.has7）
              let has7 = false;
              for (let i = 0; i < entries.length; i++) {
                const c = String(entries[i].comment || '');
                if ((c.indexOf('状态栏') >= 0 && (c.indexOf('占位符') >= 0 || c.indexOf('提醒') >= 0)) ||
                  (c.indexOf('占位') >= 0 && c.indexOf('提醒') >= 0)) { has7 = true; break; }
              }
              if (!has7) {
                _createEntry('<状态栏>占位符提醒',
                  // ★v319.1 与固定模板保持一致（占位符 = 整条回复的最后一行，在正文与变量更新块之后）
                  generateStatusPlaceholder(),
                  { order: 250, position: 4, depth: 0, keys: ['StatusPlaceHolderImpl', '状态栏', '占位符提醒'] });
                derived.push('第7条 占位提醒（本地派生）');
              }
            } catch (_e3) { logWarn('derive.fixed', _e3); }

            // —— 盖标记：记录"本次派生对应的 InitVar 哈希"（下轮据此判断 InitVar 是否真的变了）——
            // ⚠️#1/#3 同步块异常时不盖（防"内容陈旧但标记已更新"的静默失同步——下轮会安全重试）
            const _markerChanged = (_prevIvH !== _ivH) && !_syncErr;
            if (_markerChanged) S.cardData.extensions._mvuDerivedIvHash = _ivH;
            if (derived.length > 0) {
              E.renderPreview();
              E.saveToStorage();
              try { showToast('🤖 MVU本地派生：' + derived.join('、'), 'success'); } catch (_) {}
            } else if (_markerChanged) {
              E.saveToStorage();   // 仅标记更新（首轮/变更轮无资产变化）——持久化标记，无需刷预览
            }
            return derived;
          } catch (_deriveErr) {
            logWarn('autoDeriveMvu', _deriveErr);
            return [];
          }
        };


        // JSON 修复：用状态机遍历，只对"键位置"的裸标识符补引号，
        // 避免破坏字符串值内部的 word: 模式（如 "Time: 远古"）
        E.repairJSON = function repairJSON(str) {
          if (!str) return null;
          // 1) 先尝试直接解析
          try {
            return JSON.parse(str);
          } catch (e) { logWarn("repairJSON", e); }
          // 2) 反转义多余转义、修复尾逗号
          const s = str
            .replace(/\\\\n/g, '\\n')
            .replace(/\\\\r/g, '\\r')
            .replace(/,\s*}/g, '}')
            .replace(/,\s*]/g, ']');
          try {
            return JSON.parse(s);
          } catch (e) { logWarn("repairJSON", e); }
          // 3) 状态机：单引号字符串转双引号 + 裸键补引号（不触碰字符串内部）
          const out = [];
          let i = 0;
          const len = s.length;
          // state: 0=期望键或值, 1=字符串内, 2=键已结束待冒号, 3=值已结束待逗号/括号
          let afterColon = false; // 上一非空白token是否是冒号（值上下文）
          while (i < len) {
            const ch = s[i];
            if (ch === '"') {
              // 双引号字符串：原样复制到匹配的结束引号（处理转义）
              out.push(ch);
              i++;
              while (i < len) {
                const c = s[i];
                out.push(c);
                if (c === '\\' && i + 1 < len) {
                  out.push(s[i + 1]);
                  i += 2;
                  continue;
                }
                i++;
                if (c === '"') break;
              }
              afterColon = false;
              continue;
            }
            if (ch === "'") {
              // 单引号字符串：转成双引号
              out.push('"');
              i++;
              while (i < len) {
                const c2 = s[i];
                if (c2 === '\\' && i + 1 < len) {
                  // 转义字符原样保留
                  out.push(c2, s[i + 1]);
                  i += 2;
                  continue;
                }
                if (c2 === "'") {
                  out.push('"');
                  i++;
                  break;
                }
                if (c2 === '"') {
                  out.push('\\');
                } // 字符串内的双引号需转义
                out.push(c2);
                i++;
              }
              afterColon = false;
              continue;
            }
            // 裸键检测：在键上下文（非值，紧跟标识符 + 冒号）
            if (!afterColon && /[a-zA-Z_$]/.test(ch)) {
              let j = i;
              while (j < len && /[a-zA-Z0-9_$]/.test(s[j])) j++;
              // 跳过空白看是否跟冒号
              let k = j;
              while (k < len && /\s/.test(s[k])) k++;
              if (k < len && s[k] === ':') {
                // 是裸键，补引号
                out.push('"', s.substring(i, j), '"');
                i = j;
                continue;
              }
            }
            if (ch === ':') afterColon = true;
            else if (ch === ',' || ch === '{' || ch === '[') afterColon = false;
            else if (ch === '}' || ch === ']') afterColon = false;
            out.push(ch);
            i++;
          }
          const repaired = out.join('');
          try {
            return JSON.parse(repaired);
          } catch (e) {
            return null;
          }
        };


        // ===== ★v191 失败信号判定：从本轮执行反馈(execNotes)筛出"明确失败"（可自动修正类） =====
        // 命中：❌行级编辑未命中/参数校验失败/未匹配条目/删除未命中/HTML未识别/空回复、⛔自动回滚统计、🚨语法体检问题。
        // 排除：⚠️整体重写警告（内容已保存，只是方式违规——自动重试只会浪费一轮重做同样内容）、ℹ️/✅/🛠️/📖/🔍信息类。
        // ⚠️用 codePointAt 按代码点判定，不用正则字符类——🚨 是星芒面字符（surrogate对），
        //   放进 [❌⛔🚨] 会被拆成两个码点，导致首码点相同的成功类反馈（🛠️📖🔍 同以 U+D83D 开头）被误判为失败。
        // ★v194 失败分派指令式（从"重做"到"按类型精准修"）：按失败类型分组，每组附带针对性修正指令——
        //   AI 拿到的是"这类失败该做什么"，不是"按诊断修正"这种要它自己再想一遍的模糊话。
        //   返回数组语义不变（_fixDirectives join 进 prompt，消费方兼容）。
        E._collectAutoFixFailures = function _collectAutoFixFailures(execNotes) {
          const groups = { syntax: [], miss: [], placeholder: [], quota: [], html: [], other: [] };
          (execNotes || []).forEach(function(n) {
            const s = String(n || '');
            const _cp = s.codePointAt(0);
            const isFail = (_cp === 0x274C /* ❌ */ || _cp === 0x26D4 /* ⛔ */ || _cp === 0x1F6A8 /* 🚨 */);
            if (!isFail) return;
            // ★修复：具体类型优先于 🚨 前缀——"🚨 步骤验证未通过：要求生成3条"是 quota 不是 syntax
            if (/要求生成|实际只新增|实际缺少|实际值不符|未在变更产物中找到|预期.*实际/.test(s)) groups.quota.push(s);
            else if (/占位符|TODO|待补充|正文为空/.test(s)) groups.placeholder.push(s);
            else if (/未命中|行级编辑失败|锚点|首行在原文中不存在/.test(s)) groups.miss.push(s);
            else if (/HTML.*未识别|未识别为状态栏|未通过写卡器识别/.test(s)) groups.html.push(s);
            else if (/语法|括号|标签不配对|解析失败|^\s*🚨/.test(s)) groups.syntax.push(s);
            else groups.other.push(s);
          });
          const directives = [];
          if (groups.syntax.length) {
            directives.push('【语法/结构错误 · 按定位修】\n' + groups.syntax.join('\n') +
              '\n→ 修正方法：先 `_action: read` 查看错误行附近原文，再用 `find:` + `replace:` 精确替换坏段；禁止整体重写（会把好代码一起改坏）');
          }
          if (groups.miss.length) {
            directives.push('【锚点/定位未命中 · 先 read 再改】\n' + groups.miss.join('\n') +
              '\n→ 修正方法：从 read 回显的带行号原文**逐字复制**锚点段（去掉"行号: "前缀、缩进空行原样），或加 `before/after` 让片段唯一（`_lines:` 已不能用于替换/删除）');
          }
          if (groups.placeholder.length) {
            directives.push('【占位内容 · 逐处替换为实际内容】\n' + groups.placeholder.join('\n') +
              '\n→ 修正方法：用 `_action: replace` 把每处 TODO/待补充/空正文替换为符合世界观的完整实际内容（≥100字结构化正文），禁止保留任何占位');
          }
          if (groups.quota.length) {
            directives.push('【数量/名单/字段不符 · 按步骤要求补齐】\n' + groups.quota.join('\n') +
              '\n→ 修正方法：缺哪条补哪条（对照步骤要求逐项核对）——数量不够补足条目；名单缺谁补谁；字段值不符重新 ::: set');
          }
          if (groups.html.length) {
            directives.push('【HTML 未被识别 · 按标准结构重发】\n' + groups.html.join('\n') +
              '\n→ 修正方法：按对应标准模板结构重发完整 ```html 代码块（完整文档 + 带id的DOM + 核心函数齐备），特征函数缺失会导致提取器不认');
          }
          if (groups.other.length) {
            directives.push('【其他失败 · 按诊断修正】\n' + groups.other.join('\n') +
              '\n→ 修正方法：按每条失败诊断里的提示改；看不清目标现状先 `_action: read` / `_action: search`');
          }
          return directives;
        };


        // ★v193 内容签名（快照/验证共用，单一实现防漂移）：长度+全字符哈希——
        //   ★复查修复：早期版本用采样步长省 CPU（短文1/中文3/长文7），仿真发现 3 字符改动可整体落在
        //   步长间隙（漏检→误判"无变化"→假 hardFail）。全字符哈希对 JS 是微秒级（5MB 内容≈20ms），
        //   采样属过早优化——删除步长，盲区归零：任何单字符改动必改变哈希。
        E._contentSig = function _contentSig(str) {
          const t = String(str || '');
          const n = t.length;
          let h = 0;
          for (let i = 0; i < n; i++) { h = ((h * 31) + t.charCodeAt(i)) | 0; }
          return n + ':' + h;
        };


        // ============================================================================
        // ★★★ v193 步骤级质量门禁（plan-act-observe 的 verify 环）：验证通过才算完成 ★★★
        // ----------------------------------------------------------------------------
        // 与 v191"观察"的本质区别：观察只是把结果告诉下一步；门禁直接决定 control——
        //   hardFail（missing 非空）→ 本步不标 done，control='retry'，带修正项重试本步；
        //   软提示（warns）→ done 照标，只写进账本（不阻断循环，防卡死）。
        // 检查项（按步骤语义分派 + 通用）：
        //   通用：新增/变更内容占位符扫描（TODO/待补充=硬伤；暂缺/待定=软提示）、空正文（硬伤）、
        //         本轮 🚨 语法/结构错误（硬伤，复用既有体检通道）
        //   条目步：预期条目变化却无变化（硬伤）；新条目<50字/结构化不足（软提示）
        //   脚本步：预期脚本变化却无变化（硬伤）
        //   HTML步：预期正则变化却无变化（硬伤）
        //   InitVar步：YAML 解析失败（硬伤）
        // ============================================================================
        E._verifyStepOutcome = function _verifyStepOutcome(stepDesc, beforeSnap, execNotes) {
          try {
            if (!beforeSnap) return { pass: true, hardFail: false, missing: [], warns: [] };
            const missing = [];
            const warns = [];
            const desc = String(stepDesc || '');
            const entries = (S.cardData.character_book || {}).entries || [];
            const thScripts = ((S.cardData.extensions || {}).tavern_helper || {}).scripts || [];
            const rx = (S.cardData.extensions || {}).regex_scripts || [];
            // 变更检测（对比 before 快照；★复查修复：签名=长度+自适应采样哈希——纯长度签名会漏检"同长度编辑"）
            const newEntries = [];
            const changedEntries = [];
            entries.forEach(function(e) {
              if (!e) return;
              const sg = E._contentSig(e.content);
              const prev = beforeSnap.entryLen[String(e.comment || '')];
              if (prev === undefined) newEntries.push(e);
              else if (prev !== sg) changedEntries.push(e);
            });
            const scriptsChanged = (thScripts.map(function(s) { return E._contentSig((s && s.content) || ''); }).join(',') !== beforeSnap.scriptSig);
            const _rxSigNow = rx.map(function(r) { return E._contentSig((r && r.replaceString) || '') + '|' + E._contentSig((r && r.findRegex) || ''); }).join(',');
            const rxChanged = (_rxSigNow !== beforeSnap.rxSig);
            // 变更正则名单（供 htmlContent 断言校验"标题改成X"类修改落在哪个正则上）
            // ★复查修复：新增正则（索引越界 = before 里没有）也必须算"变更"——"生成状态栏，标题为「资源」"
            //   产生全新正则时，旧条件把它排除在外 → htmlContent 断言假 hardFail 无限重试（新状态栏主路径！）
            const _rxSigBeforeArr = beforeSnap.rxSig.split(',');
            const changedRxComments = [];
            rx.forEach(function(r, ri) {
              const _sigNow = E._contentSig((r && r.replaceString) || '') + '|' + E._contentSig((r && r.findRegex) || '');
              if (_rxSigBeforeArr[ri] === undefined || _rxSigBeforeArr[ri] !== _sigNow) {
                changedRxComments.push(String((r && r.scriptName) || ''));
              }
            });
            const anyChange = newEntries.length > 0 || changedEntries.length > 0 || scriptsChanged || rxChanged;
            // —— 步骤语义分类 ——
            // ★实测修复（聊天记录实证）：isEntryStep 去掉「开场白」——开场白的合法产物是 ::: set first_mes
            //   （顶层字段操作），不是世界书条目；旧关键词表导致"写开场白"步骤被要求"必须有条目变化"
            // ★3.0.13 修复（真实会话实证）：顶层字段步骤"写入角色基础档案（`name`、`description`、`personality`、`scenario`）"
            //   含"角色"→ 被当成条目步骤 → ::: set name/scenario 100% 合法却连续 3 轮判"没有任何条目变化"、
            //   names 断言又把字段名当条目名去找 → 3 连败自动跳过。与开场白/mes_example 同款豁免：
            //   desc 含顶层字段名（反引号或裸写 + 分隔符）且不含"条目" → 字段步骤，不做条目变化/count/names 断言
            //   （field 断言照常校验）。
            // ★3.0.14（第二次真实会话实证）：计划步骤用中文标签"为角色卡配置顶层基础属性（名称、世界观描述、性格、场景、对话范例）"
            //   → 英文字段名表没命中 → 仍按条目步骤判 → 3 连败 + AI 被迫新建 5 条垃圾条目（<设定>名称 等）。
            //   补：中文标签（写卡器 UI 字段名）+ "顶层/基础属性/基础信息/基础档案" 结构词。
            const _TOP_FIELD_LABELS = 'name|description|personality|scenario|creator_notes|creatorcomment|system_prompt|first_mes|mes_example|alternate_greetings|名称|世界观描述|角色描述|性格|场景|对话范例|对话示例|开场白|备用开场白|创作者备注|系统提示词';
            const isTopFieldStep = !/条目/.test(desc) && (
              /顶层|基础属性|基础信息|基础档案|基础字段|顶层字段/.test(desc) ||
              new RegExp('`?(?:' + _TOP_FIELD_LABELS + ')`?[ \\t]*(?:[、,，)）]|$)', 'i').test(desc));
            const isEntryStep = !isTopFieldStep && /条目|角色|NPC|设定|人物|地点|势力|事件|世界书|世界观/.test(desc) && !/开场白|first_mes|greeting/i.test(desc);
            const isGreetingStep = /开场白|first_mes|greeting|问候/i.test(desc);
            // ★v215 修复（聊天记录实证）：mes_example 顶层字段步骤豁免——
            //   "写 mes_example 对话示例（沈芷、苏晚、白婳、江若雪、林可可各一段）"里的角色名
            //   是 mes_example 内容，不是世界书条目名；names 断言只在条目 comment 里找 →
            //   永远判缺 → 连续 3 次未通过验证 → 自动跳过（用户聊天记录 #2/#7 实测）。
            const isMesExampleStep = /mes_example|对话示例|示例对话|mes_example/i.test(desc);
            const isScriptStep = /脚本|功能|监听|控制器|处理器/.test(desc) && !/状态栏|界面|面板|美化/.test(desc);
            const isHtmlStep = /状态栏|界面|面板|美化|HTML/i.test(desc);
            const isVarStep = /initvar|初始变量|变量设计|变量系统/i.test(desc);
            // ★复查修复：检查/体检类步骤（"检查XX设定"）没有变更本来就是正常结果——
            //   不做"预期有变化"检查，否则体检步骤必然 hardFail 卡死循环
            const isInspectStep = /检查|体检|审阅|盘点|查看|分析|评估|确认/.test(desc) && !/生成|新增|修改|添加|创建|补全|重写|修复/.test(desc);
            // ★实测修复：顶层字段变化检测（写开场白=改 first_mes/alternate_greetings，旧验证器完全看不见）
            // ★复查修复（升级兼容）：旧版快照无 fieldSig（v194.0 期间开始的计划重开恢复）→ 视为"已变化"
            //   宽松放行——恒 false 会让 greeting 步骤在字段已正确写入时误打回
            let fieldsChanged = true;
            if (beforeSnap.fieldSig) {
              fieldsChanged = ['name', 'description', 'first_mes', 'personality', 'scenario'].some(function(f) {
                return E._contentSig(S.cardData[f]) !== beforeSnap.fieldSig[f];
              }) || (E._contentSig((Array.isArray(S.cardData.alternate_greetings) ? S.cardData.alternate_greetings : []).join('\u0001')) !== beforeSnap.fieldSig.alternate_greetings);
            }
            // 1. 语法/结构硬伤（★复查修复：只对代码类步骤生效——历史遗留的🚨（AI正在修的旧账）
            //    不应阻断无关的条目/检查步骤；代码步骤保留硬门禁，与"🚨必须优先修复"协议一致）
            if ((isScriptStep || isHtmlStep) && (execNotes || []).some(function(n) { return /^\s*🚨/.test(String(n)); })) {
              missing.push('本轮存在🚨语法/结构错误（见上方执行结果明细）');
            }
            // 2. 占位符 + 空正文 + 偏短（新增/变更条目）
            const PH_HARD = /(TODO|待补充|待完善|待填充|\[占位\]|【占位】)/i;
            const PH_SOFT = /(暂缺|待定|\bxxx\b)/;
            newEntries.concat(changedEntries).forEach(function(e) {
              const c = String(e.content || '');
              const nm = String(e.comment || '条目');
              if (!c.trim()) { missing.push('条目「' + nm + '」正文为空'); return; }
              if (PH_HARD.test(c)) missing.push('条目「' + nm + '」含占位符（' + (PH_HARD.exec(c) || [''])[0] + '）——必须写实际内容');
              else if (PH_SOFT.test(c)) warns.push('条目「' + nm + '」疑似占位内容');
              if (c.length < 50 && !isMVUEntry(nm, c)) warns.push('条目「' + nm + '」正文偏短（' + c.length + '字）');
              else if ((c.match(/：/g) || []).length < 2 && c.length > 80 && !isMVUEntry(nm, c)) warns.push('条目「' + nm + '」结构化不足（「维度：内容」行太少）');
            });
            // 3. 按步骤语义分派的"预期产物"检查（isInspectStep 豁免——检查类步骤无变更是正常结果）
            if (!isInspectStep) {
              if (isEntryStep && !anyChange) missing.push('本步预期新增/修改世界书条目，但卡片没有任何条目变化');
              // ★实测修复：开场白步骤的预期产物=开场白字段（first_mes/alternate_greetings）变化——
              //   实测中 AI 用 ::: set first_mes 完全合法，却被"要求条目变化"打了 6 遍
              if (isGreetingStep && !fieldsChanged && !anyChange) missing.push('本步预期写入开场白（::: set first_mes 或 alternate_greetings），但开场白字段没有任何变化');
              if (isScriptStep && !scriptsChanged && newEntries.length === 0) missing.push('本步预期修改/新增脚本，但脚本没有任何变化');
              if (isHtmlStep && !rxChanged) missing.push('本步预期生成/修改界面HTML（正则 replaceString），但正则没有任何变化');
            }
            if (isVarStep) {
              const iv = entries.filter(function(e) { return /\[initvar\]|<initvar>/i.test(String((e && e.comment) || '')); })[0];
              if (iv && (newEntries.indexOf(iv) >= 0 || changedEntries.indexOf(iv) >= 0)) {
                try { parseInitVar(String(iv.content || '')); } catch (_) { missing.push('InitVar YAML 解析失败——检查缩进与键名格式'); }
              }
            }
            // 4. ★v194 语义断言校验（_parseStepAssertions）：AI 必须"真做到步骤说的每一条"才算过门禁
            //    ——数量（要求3条实际1条）/ 名单（缺哪个角色）/ 字段值（name 是否真改了）/ HTML 内容片段
            //    ★实测修复：开场白类步骤豁免 count/names 断言——「生成开场白「起床撞见」」里的"起床撞见"是
            //    场景名而非条目名，写 first_mes 是正确产物，但 names 断言只在条目 comment 里找 → 永远判缺
            //    → 实测 6 连败重做风暴。豁免条件：开场白步骤且 desc 不含"条目"（含"条目"=真的要条目）。
            const _asserts = _parseStepAssertions(desc).filter(function(a) {
              if ((a.type === 'count' || a.type === 'names') && isGreetingStep && !/条目/.test(desc)) return false;
              // ★v215 修复：mes_example 顶层字段步骤豁免 count/names 断言——角色名是 mes_example
              //   内容而非世界书条目名，断言只在条目 comment 里找 → 永远判缺 → 3连败自动跳过。
              if ((a.type === 'count' || a.type === 'names') && isMesExampleStep && !/条目/.test(desc)) return false;
              // ★3.0.13：顶层字段步骤同款豁免（"写入角色基础档案（name、description…）"里的字段名不是条目名）
              if ((a.type === 'count' || a.type === 'names') && isTopFieldStep) return false;
              return true;
            });
            _asserts.forEach(function(a) {
              if (a.type === 'count') {
                const _gotN = newEntries.length;
                if (_gotN < a.min) missing.push('本步要求生成 ' + a.min + (a.max !== a.min ? '-' + a.max : '') + ' 条，实际只新增 ' + _gotN + ' 条——按步骤要求补齐');
              } else if (a.type === 'names') {
                // ★v194.3：匹配池 = 新增+修改条目（"回改【室友档案】"类修改步骤的合法产物是变更而非新增）；
                //   双向包含匹配——期望"写清两室一厅布局"可命中实际条目"两室一厅布局"（描述性前后缀不致死）
                // ★v219 修复（聊天记录实证）：names 断言同时检查 comment 和 content——
                //   步骤描述"输出「沈砚」人物档案条目（外貌/性格/口头禅/小动作/旧伤）"里，括号内容是
                //   条目正文维度而非条目名；旧逻辑只在 comment 里找 → 永远判缺 → 3连败自动跳过。
                //   现在：期望名出现在 comment 或 content 任一即算命中（与 htmlContent 断言的 _entryHit 一致）。
                const _pool = newEntries.concat(changedEntries);
                // ★v301 宽松命中（治"AI 措辞不同导致重复生成死循环"）：命中渠道扩展为
                //   ① comment/content 双向包含（原有） ② keys/keywords 字段（条目关键词含期望词）
                //   ③ 数字转中文匹配（"16岁"→"十六岁"） ④ 子词（2字滑动）+同义词表（"大院"→"后院"）
                //   真实实体名（林小满/白娅）不在同义表 → 仍严格判缺，不误放行
                const _hitAny = function(_n, _c, _body, _keys) {
                  if (_c.indexOf(_n) >= 0 || _n.indexOf(_c) >= 0 || _body.indexOf(_n) >= 0) return true;
                  if (_keys && _keys.indexOf(_n) >= 0) return true;
                  const _cnM = _n.match(/\d+/g);
                  if (_cnM) {
                    const _cnD = { '0':'零','1':'一','2':'二','3':'三','4':'四','5':'五','6':'六','7':'七','8':'八','9':'九','10':'十','11':'十一','12':'十二','13':'十三','14':'十四','15':'十五','16':'十六','17':'十七','18':'十八','19':'十九','20':'二十' };
                    const _cnStr = _cnD[_cnM[0]] || _cnM[0];
                    if (_cnStr && _body.indexOf(_cnStr) >= 0) return true;
                  }
                  const _cleanN = String(_n).replace(/\d[\d\-\s]*岁?/g, '').replace(/[岁年日]/g, '');
                  if (_cleanN.length >= 2) {
                    for (let _si = 0; _si <= _cleanN.length - 2; _si++) {
                      const _sw = _cleanN.slice(_si, _si + 2);
                      if (_body.indexOf(_sw) >= 0) return true;
                      const _syn = _NAME_SYN[_sw];
                      if (_syn && _syn.some(function(_sx) { return _body.indexOf(_sx) >= 0; })) return true;
                    }
                  }
                  return false;
                };
                const _TOP_FIELD_NAME_RE = /^(?:name|description|personality|scenario|creator_notes|creatorcomment|system_prompt|first_mes|mes_example|alternate_greetings|名称|世界观描述|角色描述|性格|性格总结|场景|对话范例|对话示例|开场白|备用开场白)$/i;
                const _lost = a.list.filter(function(n) {
                  // ★3.0.13：期望词本身是顶层字段名（name/scenario…）→ 不是条目名，不参与条目名单校验
                  if (_TOP_FIELD_NAME_RE.test(String(n).trim())) return false;
                  return !_pool.some(function(e) {
                    const _c = String(e.comment || '');
                    const _body = String(e.content || '');
                    const _keys = String((e && (e.keywords || e.keys)) || '');
                    return _hitAny(n, _c, _body, _keys);
                  });
                });
                // ★v301 部分覆盖降级：多个期望词只缺 1 个 → 观察提示（不算失败打回，防措辞差异死循环）；
                //   缺 ≥2 个仍判缺（真漏内容还是要补）
                if (_lost.length === 1 && a.list.length >= 2) {
                  warns.push('步骤要求覆盖「' + a.list.join('」「') + '」，未显式命中「' + _lost[0] + '」——若正文已有等价描述（不同措辞）可忽略本提示');
                } else if (_lost.length) {
                  // ★3.0.13（真实会话实证）：旧指令"缺哪条补哪条"让 AI 在已有同主题条目时新建重复条目
                  //   （<自定义条目>灰烬港与锈水街 vs 地理：灰烬港与锈水街，内容重复）。补上改名优先的指令。
                  const _dupHint = newEntries.length + changedEntries.length > 0
                    ? '；⚠️卡片已有同主题条目时禁止新建重复条目——用 ::: rename 原条目名 → 期望名 对齐，或在 ::: upsert 里沿用原 comment 改名'
                    : '';
                  missing.push('本步要求生成「' + a.list.join('」「') + '」，实际缺少：' + _lost.join('、') + '——缺哪条补哪条' + _dupHint);
                }
              } else if (a.type === 'field') {
                const _fv = String(S.cardData[a.field] || '');
                if (_fv !== a.expect && _fv.indexOf(a.expect) < 0) missing.push('本步要求 ' + a.field + ' = 「' + a.expect + '」，实际值不符——按步骤要求重新设置');
              } else if (a.type === 'htmlContent') {
                // 校验变更/新增正则的 replaceString 是否包含期望片段（状态栏/界面标题类修改）
                const _rxHit = rx.some(function(r) {
                  return changedRxComments.indexOf(String((r && r.scriptName) || '')) >= 0 &&
                    String((r && r.replaceString) || '').indexOf(a.expect) >= 0;
                });
                const _entryHit = newEntries.concat(changedEntries).some(function(e) {
                  return String(e.content || '').indexOf(a.expect) >= 0;
                });
                if (!_rxHit && !_entryHit) missing.push('本步要求界面/内容包含「' + a.expect + '」，实际未在变更产物中找到');
              }
            });
            return { pass: missing.length === 0, hardFail: missing.length > 0, missing: missing.slice(0, 4), warns: warns.slice(0, 3) };
          } catch (_vErr) {
            logWarn('verifyStep', _vErr);
            return { pass: true, hardFail: false, missing: [], warns: [] };   // 验证器自身异常不阻断
          }
        };


        // ===== AI对话调用 =====
        // opts（可选）：{ agentStep: true, stepIdx: N } —— Agent循环单步执行模式（agentLoop 调用）
        //   agentStep 模式：使用 Agent 任务指令提示词，应用后解析控制标记并返回步骤结果给 agentLoop
        // 返回值：agentStep 时返回 { produced, control: 'next'|'done'|'skip' }；普通模式返回 null
        E.callAIChat = async function callAIChat(opts) {
          opts = opts || {};
          // 自动续跑/自动修正可能由 setTimeout 延迟触发；关闭或替换会话后不得再发起 AI 请求。
          if (!E._isEditorSessionLive()) {
            return opts.agentStep ? { produced: false, control: 'stop', observation: '会话已关闭' } : null;
          }
          try { window.__cwCtxPending = null; window.__cwCtxEndPending = false; } catch (_ctxReset) {}
          try {
            if (opts.agentStep) _ctxMarkStart('agent');
            else {
              const _lastU = E.getCurrentMessages().slice().reverse().filter(function(m) { return m && m.role === "user"; })[0];
              const _ut = String(_lastU && _lastU.content || "");
              if (/行级|第\s*\d+\s*行|改一下|修一下|修复|继续改|接着|继续|下一步|再改|replace|find:/i.test(_ut)) _ctxMarkStart('lineEdit');
            }
          } catch (_ctxTrig) {}
          if (E.isGenerating) return null;
          E.setGenerating(true);
          E._abortRequested = false;
          try { window.__cwAbortRequested = false; } catch (_abReset) {}
          E.setEnabled(false);
          E.addTyping();
          // ★v202 TurnProcess + Stats：本轮开始
          _hTurnStart();
          // ★v206 事件总线：回合开始（摩擦画像/统计可订阅感知新回合）
          _cwEvents.emit('writer/turn-start', { at: Date.now(), agentStep: !!opts.agentStep });
          const _tpRecv = _hTurnStep('接收请求');
          E.pushWorkToast(opts.agentStep ? 'Agent执行中...' : '思考中…', 'working');
          // ★v203 #8 RunningStatus：细粒度运行状态
          _hSetRunningStatus(opts.agentStep ? 'Agent 执行中…' : '正在思考…');
          try {
            const _rsEl = document.getElementById('cwRunningStatus');
            if (_rsEl) _rsEl.classList.add('show');
          } catch (_) {}
          // ★v202 compaction：发送前检查对话长度，超阈值真正截断早期历史并插入摘要占位
          try {
            const _allMsgs = E.getCurrentMessages();
            if (_hShouldCompact(_allMsgs, E.SYSTEM_PROMPT_ESTIMATE_TOKENS + E._estimateCardContextTokens()) &&
                _ctxWindowStartIndex(_allMsgs) < 0) {
              _hTurnStepDone(_tpRecv);
              const _tpCompact = _hTurnStep('AI 压缩检查点');
              const _didCompact = await E._requestCompaction('auto');
              _hTurnStepDone(_tpCompact, _didCompact ? 'done' : 'skip');
              if (_didCompact) {
                _cwEvents.emit('writer/compact-done', { at: Date.now(), rounds: Math.floor(_hLoadCompaction().retainRounds || 0) });
              }
            } else {
              _hTurnStepDone(_tpRecv, 'done');
            }
          } catch (_compactErr) { logWarn('compaction', _compactErr); _hTurnStepDone(_tpRecv, 'done'); }
          try {
            _hSetRunningStatus(opts.agentStep ? 'Agent 执行中…' : '正在思考…');
            const _rsElAfterCompact = document.getElementById('cwRunningStatus');
            if (_rsElAfterCompact) _rsElAfterCompact.classList.add('show');
          } catch (_) {}
          // ★修复（BUG-2）：_agentCtl 声明提升到 try 外——catch 块（AI调用失败分支）需读写它，
          //   try 内 let 声明在 catch 块不可见（块级作用域），原代码在 catch 内赋值抛 ReferenceError。
          let _agentCtl = null;
          // ★修复（流式症状3）：_streamSnap 同样提升到 try 外——catch 块报错时需读取它拼进错误消息，
          //   放 try 内会被块级作用域隔离（与 BUG-2/3 同款陷阱，ESLint 回归验证时发现）。
          let _streamSnap = '';
          try {
            // ========== 启用队列模式：所有addAssistantMsg调用收集到队列，最后合并为一条消息 ==========
            E._aiChatQueueMode = true;
            E._aiChatNotesQueue = [];
            const curTabMessages = E.getCurrentMessages();
            // ★v327.3：当前轮真实视觉图片（优先本轮新图；没有新图时沿用最近一张，支持连续追问）。
            const _visionImageForTurn = _findLatestInlineImagePayload(curTabMessages);
            // ★v193 步骤前快照（agentStep）：供 _verifyStepOutcome 对比本轮新增/变更（签名=_contentSig 共用）
            // ★复查修复（重试语义）：断言类校验（数量/名单/HTML内容）必须以「步骤首次尝试前」为基准——
            //   旧实现每次重试都重拍快照，"生成3个NPC"首试出1个被打回、重试补齐2个时 newEntries=2<3
            //   再次 hardFail → 永远凑不齐"本轮新增3条"，死循环到步数上限。修复：step._snap0 首次锁定，
            //   重试轮沿用（补齐的条目相对步骤起点仍是"新增"）；replan/完成自然换新。
            let _beforeSnap = null;
            if (opts.agentStep) {
              try {
                _beforeSnap = { entryLen: {}, scriptSig: '', rxSig: '', fieldSig: {} };
                ((S.cardData.character_book || {}).entries || []).forEach(function(e) {
                  if (e) _beforeSnap.entryLen[String(e.comment || '')] = E._contentSig(e.content);
                });
                _beforeSnap.scriptSig = (((S.cardData.extensions || {}).tavern_helper || {}).scripts || []).map(function(s) { return E._contentSig((s && s.content) || ''); }).join(',');
                _beforeSnap.rxSig = ((S.cardData.extensions || {}).regex_scripts || []).map(function(r) { return E._contentSig((r && r.replaceString) || '') + '|' + E._contentSig((r && r.findRegex) || ''); }).join(',');
                // ★实测修复（聊天记录实证）：顶层字段签名纳入快照——「写开场白」步骤的合法产物是
                //   ::: set first_mes（字段操作），旧快照只盯条目/脚本/正则 → 字段写入不在验证视野，
                //   names 断言永远判缺 → AI 连写 6 遍 first_mes 被打回 6 次（重做风暴）
                ['name', 'description', 'first_mes', 'personality', 'scenario'].forEach(function(f) {
                  _beforeSnap.fieldSig[f] = E._contentSig(S.cardData[f]);
                });
                _beforeSnap.fieldSig.alternate_greetings = E._contentSig((Array.isArray(S.cardData.alternate_greetings) ? S.cardData.alternate_greetings : []).join('\u0001'));
                // ★复查修复（微批快照锁定）：批内**所有**步骤都锁 _snap0——旧版只锁批首步，
                //   批内第2步失败打回后重试轮 _snapBase 落到新拍快照（批产出已落盘）→ 部分产出
                //   不算新增 → 断言永远凑不齐 → 3次上限误跳过（重试死循环在微批场景回归）
                const _st0list = (Array.isArray(opts.batchIdxs) && opts.batchIdxs.length) ? opts.batchIdxs : (typeof opts.stepIdx === 'number' ? [opts.stepIdx] : []);
                _st0list.forEach(function(bi) {
                  const _st = E.agentPlan && E.agentPlan.steps && E.agentPlan.steps[bi];
                  if (_st && !_st._snap0) _st._snap0 = _beforeSnap;
                });
              } catch (_bsErr) { _beforeSnap = null; logWarn('beforeSnap', _bsErr); }
            }
            // ===== 执行边界锁：上一条AI回复如果是报告，且用户本轮回复了"确认"，注入报告作为执行契约 =====
            let _execContractBlock = '';
            try {
              const _msgs = E.getCurrentMessages();
              // 找上一条 assistant 消息
              let _prevAi = null;
              for (let _i = _msgs.length - 1; _i >= 0; _i--) {
                if (_msgs[_i] && _msgs[_i].role === 'assistant') { _prevAi = _msgs[_i].content; break; }
                if (_msgs[_i] && _msgs[_i].role === 'user') break;   // 只追溯最近一条 assistant
              }
              // 找本轮 user 消息
              const _curUser = (function() {
                for (let _i = _msgs.length - 1; _i >= 0; _i--) {
                  if (_msgs[_i] && _msgs[_i].role === 'user') return String(_msgs[_i].content || '');
                }
                return '';
              })();
              // 判定：上一条AI是报告 + 本轮是确认
              const _isPrevReport = _prevAi && /新增条目|生成计划|我理解你想要|世界观设定/.test(_prevAi);
              const _isConfirm = /^(确认|开始|OK|ok|可以|go|Go|做吧|执行|同意|好的|好|行)\s*[。！!]?\s*$/.test(_curUser.trim());
              if (_isPrevReport && _isConfirm) {
                // 从报告里抽"新增条目"段（从"新增条目"到下一个大段标记为止）
                const _m = _prevAi.match(/新增条目[\s\S]*?(?=修改内容|优先级安排|报告结束|——\s*报告结束)/);
                const _clause = _m ? _m[0].slice(0, 3000) : '';
                if (_clause) {
                  _execContractBlock =
                    '\n\n═══════════════════════════════════════════════════════════════════\n' +
                    '🔒【本次执行契约 · 上轮报告已被用户确认，严格按此执行】\n' +
                    '═══════════════════════════════════════════════════════════════════\n' +
                    '用户已确认你上轮输出的生成计划。**本轮只输出该计划范围内的产物，不得越界**。\n\n' +
                    '【已确认的执行清单】\n' + _clause + '\n\n' +
                    '【执行铁律】\n' +
                    '  1. 只生成清单里列出的条目 / 只改动清单里列出的内容\n' +
                    '  2. 严禁"顺手多做"——清单外的角色/条目/开场白/变量/界面一律不生成\n' +
                    '  3. 若执行中发现清单有误：可以先说明问题再调整；范围变化较大时等用户确认。\n' +   // ★P2-21：不再"先停下报告问题"一刀切
                    '  4. 按清单中的 position/depth/order 严格执行，不得擅自改权重\n' +
                    '═══════════════════════════════════════════════════════════════════\n';
                }
              }
            } catch (_ecErr) { logWarn('execContract', _ecErr); }
            // ========== Agent步骤模式：注入任务指令（计划总览+当前步骤+控制标记协议）；普通模式走统一提示词 ==========
            let prompt = opts.agentStep ?
              buildPrompt(S.cardData, E.cardGenerated, curTabMessages, E.buildAgentDirective(opts.stepIdx, opts.batchIdxs)) :
              buildPrompt(S.cardData, E.cardGenerated, curTabMessages);
            // 注入全局人设（AI/用户人设，从 localStorage 读取，头像菜单可编辑）
            const _personaHdr = E.getPersonaHeader();
            if (_personaHdr) prompt = _personaHdr + '\n\n' + prompt;
            // 执行契约注入：报告确认后，把已确认清单拼进 prompt（放在人设之后、调用 AI 之前）
            if (_execContractBlock) prompt = prompt + _execContractBlock;
            // ★v207 plan-mode：已批准计划注入（用户批准后本轮执行；只注入一次）
            const _planExecBlock = _buildPlanExecutionBlock();
            if (_planExecBlock) prompt = prompt + _planExecBlock;
            // ★3.1.17 提示词快照 + 一次性覆盖（左侧栏「查看 / 编辑本轮提示词」保存的那段）
            try {
              window.__cwLastPrompt = prompt;
              const _pov = (typeof _cwPromptOverrideTake === 'function') ? _cwPromptOverrideTake() : '';
              if (_pov) {
                prompt = _pov;
                window.__cwLastPrompt = _pov;
                try { showToast('本轮使用你编辑过的提示词（已自动失效）', 'info', 2600); } catch (_povT) {}
                try { if (typeof _sendRefreshGenBox === 'function') _sendRefreshGenBox(); } catch (_povR) {}
              }
            } catch (_povErr) {}
            // ★v203 修复：记录 inputTokens（用于 turn-usage 面板）
            try { _HARNESS_STATE.stats.inputTokens = _hEstimateTokens(prompt); } catch (_) {}
            // ★v191 自动修正轮指令：上轮失败被写卡器自动回传——本轮只修正失败项（solo agent fail→observe→fix）
            if (!opts.agentStep && opts._fixDirectives && opts._fixDirectives.length > 0) {
              prompt = prompt + '\n\n' +
                '═══════════════════════════════════════════════════════════════════\n' +
                '🔁【自动修正轮 · 上一轮的操作有失败项，本轮只做修正】\n' +
                '═══════════════════════════════════════════════════════════════════\n' +
                '你上一轮输出的操作块执行后有失败（下方明细）。写卡器已自动把失败回传给你修正，\n' +
                '本轮**只输出失败项对应的修正操作块**：\n\n' +
                '【失败明细与诊断】\n' + opts._fixDirectives.join('\n\n') + '\n\n' +
                '【修正铁律】\n' +
                '  1. 只修正上面列出的失败项——已成功的改动**不要重复输出**（重复输出会叠加修改）\n' +
                '  2. 严格按每条失败诊断里的修正方法改：find 从带行号源码逐字复制 / 加 before/after 消歧 / 按语法定位修好结构\n' +
                '  3. 看不清目标现状就先 `_action: read` / `_action: search` 查看真实原文再改\n' +
                '  4. 输出修正操作块后正常结束（写卡器会再次校验，仍有失败会继续回传修正）\n' +
                '═══════════════════════════════════════════════════════════════════\n';
            }
            // ★v195 流式传输 + DeepSeek 式思维链：
            //   生成过程实时显示「正在思考（正在传输思维链）…」→ 思维链闭合折叠为「已思考」→ 正文打字机
            //   流式不可用/失败时自动回退 callAI 非流式（体验不降级，仅少打字机动画）
            // ★v196 流式开关：顶栏按钮可关闭流式（getStreamMode()==='off' 时直接走非流式 callAI）
            let aiResponse = '';
            // ★v317 reasoning 独立通道：本轮原生思考文本（dsh: reasoning 块），与正文分离存储/渲染
            let _reasoningFinal = '';
            // ★3.1.28：Agent 流式 onReasoning 全量快照累积，作为 _sr.reasoning 漏返时的兜底
            let _streamReasoningAccum = '';
            // ★修复（流式症状3-内容丢失）：_streamSnap 声明已提升到 try 外（本函数 try 之前），
            //   catch 块报错时可见；此处只在使用前复位，避免残留上一轮的旧快照。
            _streamSnap = '';
            // 图片随 generate 的 image 字段发送；当前图文请求返回完整结果，不走正文 token 流。
            const _streamEnabled = E.getStreamMode() !== 'off' && !_visionImageForTurn;
            if (!_streamEnabled) {
              // ===== 非流式路径（开关关闭）：一次性返回，思考行由最终消息渲染（reasoning 独立字段）=====
              if (_visionImageForTurn) {
                try { E.pushWorkToast('正在读取图片…', 'working'); } catch (_) {}
                try { _hSetRunningStatus('正在分析图片…'); } catch (_) {}
                try {
                  const _typingBubble = E.doc.querySelector('#typingInd .bubble');
                  if (_typingBubble) _typingBubble.innerHTML = '<span>●</span><span>●</span><span>●</span> 正在读取图片...';
                } catch (_typingImgErr) {}
              } else {
                try { E.pushWorkToast('思考中…', 'working'); } catch (_) {}
              }
              aiResponse = await CwAI.call(prompt, _visionImageForTurn ? { imageDataUrl: _visionImageForTurn } : undefined);
              try { _reasoningFinal = window.__cwLastReasoning || ''; } catch (_rfE) {}
            } else {
              const _sp = E.startStreamPreview();
              try {
                const _sr = await CwAI.stream(prompt, {
                  onPhase: function(phase) {
                    try {
                      if (phase === 'thinking') E.pushWorkToast('思考中…', 'working');
                      else if (phase === 'content') E.pushWorkToast('正在传输正文…', 'working');
                    } catch (_) {}
                  },
                  onStream: function(fullText) {
                    try { if (_sp) E.updateStreamPreview(fullText); } catch (_spErr) { logWarn('streamPreview', _spErr); }
                  },
                  // ★v317 reasoning 通道：回放驱动思考行（running 摘要逐帧刷新 → 完成折叠）
                  onReasoning: function(reasoningText, isComplete) {
                    try { _streamReasoningAccum = reasoningText || ''; } catch (_accErr) {}
                    try { if (_sp) E.updateStreamReasoning(reasoningText, !!isComplete); } catch (_spErr) { logWarn('streamReasoning', _spErr); }
                  },
                  // ★v317.13 正文释放回调：reasoning 回放完成 → 解除正文暂停
                  onBodyReady: function() {
                    try { if (_sp) E._spResumeBody(); } catch (_br3) { logWarn('resumeBody', _br3); }
                  }
                });
                aiResponse = _sr.text;
                _reasoningFinal = _sr.reasoning || '';
                // ★3.1.28：返回值漏带 reasoning 时，用实时回调累积的思考快照兜底
                if (!String(_reasoningFinal || '').trim() && String(_streamReasoningAccum || '').trim()) {
                  _reasoningFinal = _streamReasoningAccum;
                }
                // 非流式回退：仍把完整结果一次性渲染到预览（界面统一，思考行由最终分区渲染呈现）
                if (!_sr.streamed && _sp) {
                  try { E.updateStreamPreview(aiResponse, true); } catch (_) {}
                }
              } finally {
                // ★修复（流式症状3-内容丢失）：先快照预览内容再移除预览 DOM（顺序关键！）
                //   ★v317：预览快照只含正文（reasoning 已走独立通道，不混入正文快照）
                try {
                  const _spEl = E.doc.getElementById('streamPreview');
                  if (_spEl) {
                    const _sc = _spEl.querySelector('#spContent');
                    const _contTxt = _sc ? (_sc.textContent || '') : '';
                    _streamSnap = (_contTxt || '').trim();
                  }
                } catch (_ssErr) { _streamSnap = ''; }
              }
            }
            // ===== 中止检查点：用户已请求停止 → 丢弃本次结果，不写入任何数据 =====
            if (E._abortRequested) {
              E.removeTyping();
              E.finishStreamPreview();
              showToast('⏹ 本次生成已停止，结果未写入卡片', 'info', 4000);
              return opts.agentStep ? { produced: false, control: 'skip', observation: '用户主动中止' } : null;
            }
            // v326.1：编辑器已关闭或已被新会话取代 → 旧闭包禁止继续应用操作块/消息/存档。
            if (!E._isEditorSessionLive()) {
              try { E.finishStreamPreview(); } catch (_) {}
              try { E.removeTyping(); } catch (_) {}
              return opts.agentStep ? { produced: false, control: 'stop', observation: '会话已关闭' } : null;
            }
            aiResponse = E.cleanAIReply(aiResponse);
            // ★v202 StatsPills：统计本轮生成 token 数（字符数粗估）
            try { _hStatsAddTokens(_hEstimateTokens(aiResponse)); } catch (_) {}
            // ★v317：统计思考 token（dsh TurnUsagePanel 同款：reasoningTokens 独立计数，不再从标签提取）
            try {
              if (_reasoningFinal && String(_reasoningFinal).trim()) {
                _HARNESS_STATE.stats.reasoningTokens = _hEstimateTokens(String(_reasoningFinal).trim());
              }
            } catch (_) {}
            // ★实测修复（回执回显）：剥离 AI 复读的 ```execnotes 块——那是写卡器的执行结果回执格式，
            //   AI 模仿输出会污染解析与后续历史（实测发生过整段回执被复读后紧跟操作块）
            try {
              aiResponse = aiResponse.replace(/```execnotes[\s\S]*?```/gi, '').replace(/```\s*【执行结果】[\s\S]*?```/g, '');
            } catch (_) {}
            // ===== 中止检查点2：响应清理后再次确认（极少数异步竞态下兜底）=====
            if (E._abortRequested) {
              E.removeTyping();
              E.finishStreamPreview();
              return opts.agentStep ? { produced: false, control: 'skip', observation: '用户主动中止' } : null;
            }
            // ★★★ v183 IDE式自动续写：检测输出被截断（未闭合操作块/代码围栏）→ 自动从断点续写拼接完整 ★★★
            // 大型脚本/正则/HTML 超过模型单次输出上限时不再"凭空丢失重新生成"，而是像真实IDE的agent一样续写完
            let _ideContInfo = null;
            try {
              const _ideRes = await autoContinueTruncatedOutput(aiResponse, {
                clean: function(t) { return E.cleanAIReply(t); },
                isAborted: function() { return !!E._abortRequested; },
                // ★v315.1 finish_reason 只看本轮这次请求（取主生成请求的时间戳）
                sinceAt: (window.__cwLastReq && window.__cwLastReq.at) || 0,
                onProgress: function(msg) {
                  try { E.pushWorkToast(msg, 'working'); } catch (_) {}
                }
              });
              if (_ideRes && _ideRes.info && (_ideRes.info.rounds > 0 || _ideRes.info.salvaged || _ideRes.info.upstreamError)) {
                aiResponse = _ideRes.text;
                _ideContInfo = _ideRes.info;
              }
            } catch (_ideErr) { logWarn('ideContinue', _ideErr); }
            // ===== 中止检查点3：续写期间用户请求停止 → 丢弃本次结果 =====
            if (E._abortRequested) {
              E.removeTyping();
              E.finishStreamPreview();
              showToast('⏹ 本次生成已停止（续写中止），结果未写入卡片', 'info', 4000);
              return opts.agentStep ? { produced: false, control: 'skip', observation: '用户主动中止' } : null;
            }
            // 用户画像：一次 AI 调用成功返回
            try { UserProfile.recordAiCall(); } catch (_) {}

            // ===== Agent 模式：解析 <agent_understand> / <agent_options> 并抽取为可点选项 =====
            let _agentOptionsParsed = null;
            {
              const _uM = aiResponse.match(/<agent_understand>([\s\S]*?)<\/agent_understand>/i);
              const _oM = aiResponse.match(/<agent_options>([\s\S]*?)<\/agent_options>/i);
              if (_uM && _oM) {
                const _uText = _uM[1].trim();
                const _opts = String(_oM[1]).trim()
                  .split(/\r?\n/)
                  .map(function(l) {
                    return l.replace(/^\s*(?:\d+\s*[\.、．)）]|[-*•▪])\s*/, '').trim();
                  })
                  .filter(function(s) { return s.length > 1; });
                if (_opts.length >= 2) {
                  _agentOptionsParsed = _opts.slice(0, 5); // 软上限5个
                  // 从 aiResponse 里剥离两个块，改用自然段 + 强化理解内容
                  aiResponse = aiResponse
                    .replace(/<agent_understand>[\s\S]*?<\/agent_understand>/gi, '')
                    .replace(/<agent_options>[\s\S]*?<\/agent_options>/gi, '')
                    .replace(/\n{3,}/g, '\n\n')
                    .trim();
                  aiResponse = (aiResponse ? aiResponse + '\n\n' : '') +
                    '📋 **我的理解**：' + _uText +
                    '\n\n请从下方选项中选择一个方向，或直接在输入框描述你的想法：';
                }
              }
            }
            E.removeTyping();

            // ========== 🆕 保存cardData快照（用于头像菜单"撤回"回滚）==========
            // 在应用任何AI修改前保存；AI消息将落在 curTabMessages.length 索引处
            // ★v319.9：记录快照索引——回复过程中若先插入了辅助消息（散装块提示/计划卡等），
            //   真正的AI消息索引会后移；推送前把「修改前快照」复制到真实索引，
            //   否则撤回/重试按真实索引找不到快照 → 角色卡不回滚（用户实况："撤回重试内容没变"）。
            let _snapStartIdx = -1;
            try {
              _snapStartIdx = curTabMessages.length;
              await E.saveCardDataSnapshot(_snapStartIdx);
            } catch (_snapErr) {}

            // ========== Agent步骤产出跟踪：本轮AI回复是否产生了实际内容（操作块/JSON合并/HTML提取） ==========
            let _stepProduced = false;
            // ========== ReAct观察收集器：记录本轮每个行动的执行结果（成功明细/失败原因） ==========
            // 用途：①追加到AI消息尾部（用户可见+下轮AI可见）②agentLoop下一步的任务指令（观察→决策→修正）
            let _execNotes = [];
            // ★v233 操作块格式诊断（未闭合/非法动作）→ 进自动修正轮，让 AI 自己补格式
            let _opDiagText = '';
            // ★v183 IDE式续写观察：本轮输出曾被截断 → 已自动续写拼接（用户与下轮AI都能看到，无需重新生成）
            if (_ideContInfo) {
              const _capNow = _cwEffectiveMaxTokens();
              if (_ideContInfo.rounds > 0) {
                _execNotes.push('✅ IDE式续写：本轮输出被长度上限截断，已自动从断点续写 ' + _ideContInfo.rounds +
                  ' 段并拼接为完整内容（无需重新生成）。当前单次输出上限 ' + (_capNow || '未知') + ' tokens。');
              }
              if (_ideContInfo.salvaged) {
                _execNotes.push('⚠️ 续写后仍有未闭合的代码块，已自动闭合保存部分内容——内容可能不完整，可回复"继续补全"让AI用 _action: append 追加剩余部分');
              }
              // ★3.1.27 续写被上游故障打断：明确区分"中转站挂了"与"模型输出截断"，
              //   并给出可恢复动作（回复「继续」从断点续写），避免用户误以为写卡器在开场白上反复出错。
              if (_ideContInfo.upstreamError) {
                const _ue = _ideContInfo.upstreamError;
                _execNotes.push('⚠️ IDE式续写在第 ' + ((_ideContInfo.rounds || 0) + 1) + ' 段因上游服务故障中断（' + _ue.code + '：' + _ue.message + '）。已保留续写前的 ' + aiResponse.length + ' 字内容（未写入卡片）；等中转站/模型恢复后，直接回复「继续」即可从断点续写，无需重新生成。');
                try {
                  showToast('续写中断：上游 AI 服务暂时不可用（' + _ue.code + '）。已保留已生成内容，恢复后回复「继续」即可', 'error', 8000, { detail: _ue.detail });
                } catch (_ueT) {}
                try {
                  window.__cwLastTruncation = {
                    at: Date.now(), rounds: _ideContInfo.rounds || 0, salvaged: !!_ideContInfo.salvaged,
                    cap: _cwEffectiveMaxTokens() || 0, upstreamError: _ue, cont: window.__cwContinueReq || null
                  };
                } catch (_ueW) {}
              }
              // ★v310 截断明示：把"被上限切过"这件事直接告诉用户（以及下轮 AI），
              //   并在悬浮提示里给出可执行动作，避免用户把"续写漂移/幻觉"当成模型坏了
              try {
                window.__cwLastTruncation = {
                  at: Date.now(), rounds: _ideContInfo.rounds || 0, salvaged: !!_ideContInfo.salvaged,
                  cap: _capNow || 0, preset: _cwPresetMaxTokens() || 0,
                  providerCap: _ideContInfo.providerCap || 0, req: window.__cwLastReq || null,
                  cont: window.__cwContinueReq || null   // ★3.1.14：续写那一枪的通道（stream/streamed/fallback）
                };
              } catch (_trErr) {}
              // ★v311 服务端砍断：连续两段新增长度几乎相同 → 真正生效的上限比设定值小（模型/中转自身限制）
              if (_ideContInfo.providerCap) {
                _execNotes.push('📏【服务端砍断】连续两段新增长度几乎一样（约等于 ' + _ideContInfo.providerCap +
                  ' tokens 量级）——说明真正生效的单次上限比设定值 ' + (_capNow || '未知') + ' 小，已停止续写避免反复撞墙。' +
                  '建议：切「酒馆原生管线」、或把提示词精简（省 Token 预设）、或换支持更长输出的模型。');
                try {
                  showToast('📏 服务端把单次输出砍在约 ' + _ideContInfo.providerCap + ' tokens（设定值没生效），已停止续写', 'error', 6500);
                } catch (_pcToastErr) {}
              }
              if (_ideContInfo.rounds > 0 || _ideContInfo.salvaged) {
                try {
                  const _w = window.__cwWireLast || {};
                  _execNotes.push('📏【实测】本次请求 max_tokens=' + (_w.maxTokens === null || _w.maxTokens === undefined ? '未传' : _w.maxTokens) +
                    '、服务端结束原因 ' + (_w.finish || '未知') +
                    (_ideContInfo.providerCapChars ? '、每段约 ' + _ideContInfo.providerCapChars + ' 字符' : '') +
                    '、已自动续写 ' + (_ideContInfo.rounds || 0) + ' 段。');
                } catch (_wnErr) {}
                _execNotes.push('📏【长度上限】当前单次输出上限 ' + (_capNow || '未知') + ' tokens' +
                  (_cwPresetMaxTokens() ? '（酒馆预设 ' + _cwPresetMaxTokens() + '）' : '') +
                  '——大卡/长脚本建议在「发送内容 → 生成设置」里把单次输出上限提到 16384 以上，可显著减少续写轮数与调用费。');
                try {
                  if (_ideContInfo.salvaged) {
                    const _w2 = (function() { try { return window.__cwWireLast || {}; } catch (_e) { return {}; } })();
                    const _raw = '请求上限 max_tokens=' + (_w2.maxTokens === null || _w2.maxTokens === undefined ? '未传' : _w2.maxTokens) +
                      '，服务端结束原因 ' + (_w2.finish || '未知') +
                      (_ideContInfo.providerCapChars ? '，每段约 ' + _ideContInfo.providerCapChars + ' 字符' : '') +
                      '，已续写 ' + (_ideContInfo.rounds || 0) + ' 段';
                    showToast('⚠️ 输出被单次上限截断，仍未写完（' + _raw + '）。若结束原因一直是 length，说明服务端把上限压在了这个值上，客户端改不动',
                      'error', 9000);
                  } else {
                    showToast('📏 本轮输出被上限截断，已自动续写 ' + _ideContInfo.rounds + ' 段（提高单次输出上限可免去续写）', 'info', 4000);
                  }
                } catch (_toastErr) {}
              }
            }

            // ========== 🆕 ::: 操作块协议优先检测 ==========
            // 如果AI回复包含:::操作块，走新协议路径（更简洁、零语法错误）
            // 否则回退到旧JSON路径（兼容）
            // ★v305：流式成功但 _sr.text 为空/极短（流式 chunk 汇总丢失，预览却实时显示过内容）时，
            //   用预览快照 _streamSnap 兜底恢复——否则内容明明显示过，却会被下面判成
            //   "AI 未输出任何内容"并整体丢失（用户实况：AI 有完整回复却被报未输出）。
            //   注意 _streamSnap 可能带【思考过程】前缀（预览里思维链+正文混合），全量保留防丢内容；
            //   只在该消息确实"无正文"时兜底，避免覆盖正常回复。
            //   ★v308：恢复条件从 ≥10 放宽到 >0（用户诉求"不管回复什么都要正常输出"——
            //   短回复如"收到/好"也要兜底；_streamSnap 每轮已复位无残留风险）
            if ((!aiResponse || String(aiResponse).trim().length === 0) && _streamSnap && String(_streamSnap).trim().length > 0) {
              try {
                aiResponse = String(_streamSnap).trim();
                _execNotes.push('⚠️ 流式内容汇总异常：已从实时预览恢复本轮正文（如有不完整可回复"继续"补全）');
              } catch (_snapRec) {}
            }
            // ===== 报告阶段松绑（★松绑1.3/1.4/1.5）：不再强制报告、不再剥离产物、不再改写AI回复 =====
            // 若 AI 输出像报告（含报告特征词），做轻量质量检查：不达标只记 execNotes 供参考，不拦截不改写
            // ★松绑P1-2：触发条件收紧——≥2 个报告特征词，或含 <agent_plan> 标签，
            //   避免"AI 回答提问/条目正文里带单个词（如'世界观设定'）"误入质量检测
            // ★P2-3：emoji 不再作为判定依据——只有 <agent_plan> 或明确条目清单类措辞才触发质量检查
            const _hasReport = /<agent_plan>/i.test(aiResponse)
              || /(新增条目|拟新增|会新增|打算加|准备加)/.test(aiResponse);
            if (_hasReport) {
              // ★P2-9：报告完整度交给 AI 自行判断——只保留篇幅下限的轻提示
              const _quality = { length: (aiResponse || '').length };
              const _bad = [];
              if (_quality.length < 60) _bad.push('篇幅过短（' + _quality.length + '字，需 ≥60 字）');
              if (_bad.length > 0) {
                // ★松绑1.3：只在 execnotes 里记一笔（AI 与用户都能从对话历史看到），不改 aiResponse、不置 _stepProduced=false
                _execNotes.push('ℹ️ 报告可能不完整（' + _bad.join('；') + '）——若方向清晰可直接说"继续/直接做"');
              }

              // ★松绑1.5：<agent_options> 只在用户消息完全无删除/方向变更信号时才剥离（不再要求报告达标三重校验）
              if (/<agent_options>/i.test(aiResponse)) {
                const _lastUserForOpt = (function() {
                  try {
                    const _msgs = E.getCurrentMessages();
                    for (let _li = _msgs.length - 1; _li >= 0; _li--) {
                      if (_msgs[_li] && _msgs[_li].role === 'user') return String(_msgs[_li].content || '');
                    }
                  } catch (_eM) {}
                  return '';
                })();
                const _hasMajorSignal = MAJOR_CHANGE_SIGNALS_RE.test(_lastUserForOpt);
                if (!_hasMajorSignal) {
                  aiResponse = aiResponse
                    .replace(/<agent_options>[\s\S]*?<\/agent_options>/gi, '')
                    .replace(/<agent_understand>[\s\S]*?<\/agent_understand>/gi, '')
                    .replace(/\n{3,}/g, '\n\n').trim();
                  _execNotes.push('ℹ️ 已剥除方案选项：本轮无删除/方向变更信号，建议直说需求');
                }
              }
            } else {
              // AI 完全没输出有效内容（无报告也无产物）时，才给出重试提示（松绑：不剥离、不拒收，仅提示）
              const _hasOpBlock = E.hasOpBlocks(aiResponse);
              const _hasHtml = /```html/i.test(aiResponse);
              // ★v308：用户诉求"不管AI回复什么内容都要正常输出，流式/非流式都一样"——
              //   任何非空文本都算有内容（旧阈值 ≥10 会把"收到/好/谢谢"等短回复误判为未输出）
              const _hasAnyText = !!(aiResponse && String(aiResponse).trim().length > 0);
              if (!_hasOpBlock && !_hasHtml && !_hasAnyText) {
                _execNotes.push('❌ AI 未输出任何内容——请重试或回复"直接做"跳过报告流程');
              }
            }
            let parsed = null;
            let _pendingChangeSummary = null;  // 本次变更摘要，供消息索引映射
            // ★散装脚本/正则代码块识别：AI 回复里的 ```typescript/javascript 代码块、文字描述正则自动注入。
            //   ★用户粘贴的外部 AI 回复（含散装代码块）会作为用户消息 lastUserInput 发送——内置 AI 通常只复述 ::: 操作块、
            //   不复述散装代码块——因此把本轮用户消息也并入扫描文本，保证用户贴的代码块同样被识别。
            //   （先剥离操作块段，防操作块内代码被误抓；同名覆盖去重，重复扫描无害）
            //   ★v317：reasoning 走独立通道、不再混入正文，无需再剥思考区；仅剥操作块防散装误抓
            {
              const _scanText = String(aiResponse || '') + (E.lastUserInput ? '\n\n' + String(E.lastUserInput) : '');
              const _nonOpText = _scanText
                // 剥操作块（防操作块内代码被散装误抓）
                .replace(/(?:^|\r?\n)[ \t]*:::\s*(?:upsert|update|delete|set|rename)[\s\S]*?(?:\r?\n[ \t]*:::[ \t]*(?:\r?\n|$))/gi, '\n');
              const _standaloneScripts = E.extractStandaloneScripts(_nonOpText);
              const _standaloneRegexes = E.extractStandaloneRegexes(_nonOpText);
              if (_standaloneScripts.length > 0 || _standaloneRegexes.length > 0) {
                try {
                  // ★修复（BUG-4）：原代码引用未声明的 cd（本作用域无此变量）→ ReferenceError 被内层
                  //   try 静默吞掉，散装脚本/正则注入功能完全失效。本函数内正确的卡片对象是 cardData（顶层 let）。
                  S.cardData.extensions = S.cardData.extensions || {};
                  S.cardData.extensions.tavern_helper = S.cardData.extensions.tavern_helper || {};
                  if (!Array.isArray(S.cardData.extensions.tavern_helper.scripts)) S.cardData.extensions.tavern_helper.scripts = [];
                  let _injectedScripts = 0;
                  let _injectedRegexes = 0;
                  let _editIntentDropped = 0;
                  _standaloneScripts.forEach(function(ss) {
                    // ★v222 Fix-10：识别 AI 直接输出的 zod 变量结构脚本（含 registerMvuSchema / mvu_zod / mvu_schema.js
                    //   或名字含"变量结构"）→ 必须注入固定 id='mvu-schema'（MVU runtime 只认该 id；落成自定义脚本
                    //   "脚本1" 会导致 schema 加载不到、变量结构不生效）。同时修复 AI 常见违规：
                    //   ① import 路径（tavern_sync/dist/script/mvu_schema.js 等变体）归一化为标准 mvu_zod.js；
                    //   ② 剥违规的 `import { z } ...`（z 全局可用，import 反而冲突）；
                    //   ③ 补 $(() => { registerMvuSchema(Schema); }); 注册尾（AI 裸调用 registerMvuSchema(Schema) 会过早注册）。
                    const _isSchemaScript = (ss.name || '').indexOf('变量结构') >= 0 ||
                      (ss.content || '').indexOf('registerMvuSchema') >= 0 ||
                      (ss.content || '').indexOf('mvu_zod') >= 0 ||
                      (ss.content || '').indexOf('mvu_schema.js') >= 0 ||
                      (ss.content || '').indexOf('z.object') >= 0;
                    if (_isSchemaScript) {
                      let _body = String(ss.content || '').trim();
                      // ① import 路径归一化：任何变体（tavern_sync/dist/script/mvu_schema.js / mvu_zod.js 等）统一标准路径
                      _body = _body.replace(/import\s*\{[^}]*\}\s*from\s*'[^']*mvu_(?:schema|zod)[^']*'/,
                        "import { registerMvuSchema } from 'https://testingcf.jsdelivr.net/gh/StageDog/tavern_resource@1d4ff741c1a11646a4466e4e5b1211d06f783ca6/dist/util/mvu_zod.js';");
                      // ② 剥违规 import z（z 全局可用；注意：`import { z, registerMvuSchema }` 混合行已在 ① 被整体归一化）
                      _body = _body.replace(/import\s*\{\s*z\s*\}\s*from\s*'[^']*';\s*/g, '');
                      // ★v319.5 可空字段修复：z.string().prefault(null) → z.string().nullable().prefault(null)
                      _body = normalizeMvuSchemaSource(_body);
                      // ③ 补注册尾（无 registerMvuSchema 调用则整段补齐）
                      if (_body.indexOf('registerMvuSchema') < 0) {
                        _body += "\n\n$(() => { registerMvuSchema(Schema); });";
                      }
                      const _schemaIdx = S.cardData.extensions.tavern_helper.scripts.findIndex(function(s2) {
                        return s2.id === 'mvu-schema' || (s2.name || '').indexOf('变量结构') >= 0;
                      });
                      if (_schemaIdx >= 0) {
                        S.cardData.extensions.tavern_helper.scripts[_schemaIdx].content = _body;
                        S.cardData.extensions.tavern_helper.scripts[_schemaIdx].name = '变量结构';
                      } else {
                        S.cardData.extensions.tavern_helper.scripts.push({
                          type: 'script',
                          name: '变量结构',
                          enabled: true,
                          content: _body,
                          id: 'mvu-schema',
                          info: '',
                          button: { enabled: true, buttons: [] },
                          data: {}
                        });
                      }
                      _injectedScripts++;
                      return;
                    }
                    // ★v311：状态栏拆散片段防护（用户实况：生成状态栏"多出脚本1/3/4"）——
                    //   AI 按旧 jsonReminder 第6条把状态栏拆成 散装JS片段 + 多个 ```html 碎片 输出，
                    //   散装 JS 被兜底落成"脚本N"垃圾脚本。识别：同一回复里已有完整状态栏 HTML 代码块
                    //   （doctype/html + 状态栏特征），且本散装片段是通用 DOM 操作 JS（非完整脚本）→
                    //   判为状态栏 <script> 被拆出，丢弃不落盘 + 强反馈（要求并入 HTML 代码块的 <script>）
                    let _isSbSnippet = false;
                    try {
                      const _sbHtmlBlk = /`{3,}html[ \t]*\r?\n?([\s\S]*?)`{3,}/i.exec(_nonOpText);
                      const _sbFeat = _sbHtmlBlk && /(?:StatusPlaceHolderImpl|stat_data|getAllVariables|populateCharacterData|errorCatched|VARIABLE_UPDATE_ENDED|class=["']sb[- ]|id=["']sb[- ])/.test(_sbHtmlBlk[1]);
                      const _jsLike = /(?:document\.getElementById|getElementById\s*\(|const\s+(?:el|\$id)\s*=\s*\(?\s*id\b|querySelector|innerHTML\s*=)/.test(String(ss.content || ''));
                      const _trimBody = String(ss.content || '').trim();
                      const _isFullScript = /^(?:import\b|export\b|\$\s*\(\s*function\s*\(|\s*\(function|async\s+function)/.test(_trimBody);
                      _isSbSnippet = !!(_sbFeat && _jsLike && !_isFullScript && _trimBody.length < 3000);
                    } catch (_sbErr) { _isSbSnippet = false; }
                    if (_isSbSnippet) {
                      _editIntentDropped++;
                      _execNotes.push('❌ 散装 JS 片段疑似状态栏 HTML 的 <script> 部分被拆出（同一回复已有完整状态栏代码块）——已丢弃不落盘，未生成"脚本N"。正确做法：把这段 JS 写回那个 ```html 代码块的 <script> 标签内，整条状态栏只输出一个完整 HTML 代码块');
                      return;
                    }
                    // ★v300 行级编辑意图识别（用户反馈"老是建脚本1而不是行级替换原来脚本"的真根因）：
                    //   AI 想做行级替换却输出成裸代码（无 `::: upsert script:xxx` + `_action: replace` 头），
                    //   散装兜底会把它当新脚本（"脚本1"）落盘 → 原脚本没改、还多出垃圾脚本。
                    //   识别：散装内容与某个现有脚本共享 ≥1 个标识符（函数名/常量名）→ 判为行级编辑意图，
                    //   丢弃不落盘 + 强反馈（❌ 进失败回执），要求用操作块重发。
                    let _lineEditIntent = null;
                    try {
                      const _scAll = S.cardData.extensions.tavern_helper.scripts || [];
                      for (let _sx = 0; _sx < _scAll.length; _sx++) {
                        const _scBody = String(_scAll[_sx].content || '');
                        if (!_scBody || _scBody.length < 30) continue;
                        const _sigs = [];
                        (_scBody.match(/function\s+([A-Za-z_$][\w$]*)\s*\(/g) || []).forEach(function(_m) { _sigs.push(_m.slice(9, -1)); });
                        (_scBody.match(/const\s+([A-Za-z_$][\w$]*)\s*[=:]/g) || []).forEach(function(_m) { _sigs.push(_m.slice(6, -1).trim()); });
                        const _uniqSigs = [];
                        _sigs.forEach(function(_n) { if (_n && _n.length > 3 && _uniqSigs.indexOf(_n) < 0) _uniqSigs.push(_n); });
                        const _hits = _uniqSigs.filter(function(_n) { return ss.content.indexOf(_n) >= 0; });
                        if (_hits.length > 0) {
                          _lineEditIntent = { name: _scAll[_sx].name || String(_scAll[_sx].id || '脚本'), hits: _hits };
                          break;
                        }
                      }
                    } catch (_leErr) { _lineEditIntent = null; }
                    if (_lineEditIntent) {
                      _editIntentDropped++;
                      _execNotes.push('❌ 散装代码块疑似对现有脚本【' + _lineEditIntent.name + '】的行级编辑（含其标识：' + _lineEditIntent.hits.slice(0, 5).join('、') + '）但没写操作块头——已丢弃不落盘，未生成"脚本N"。正确输出：`::: upsert script:' + _lineEditIntent.name + '` 块内第一行 `_action: replace`，下一行起旧代码段（与源码逐字一致含缩进），空一行写 `---`，再写新代码段；或用 `_lines: 起始行-结束行` 行号定位');
                      return;
                    }
                    let _existIdx = S.cardData.extensions.tavern_helper.scripts.findIndex(function(s2) {
              return (s2.name || '').toLowerCase() === ss.name.toLowerCase();
            });
            // ★v319.17 schema 脚本按「是不是变量结构」匹配，不按名字精确匹配（否则 mvu_zod_schema 会另起一份）
            if (_existIdx < 0 && _isMvuSchemaScript({ name: ss.name, content: ss.content })) {
              _existIdx = _findMvuSchemaScriptIndex(S.cardData.extensions.tavern_helper.scripts);
              if (_existIdx >= 0) {
                S.cardData.extensions.tavern_helper.scripts[_existIdx].name = '变量结构';
                S.cardData.extensions.tavern_helper.scripts[_existIdx].id = 'mvu-schema';
              }
            }
                    if (_existIdx >= 0) {
                      S.cardData.extensions.tavern_helper.scripts[_existIdx].content = ss.content;
                    } else {
                      S.cardData.extensions.tavern_helper.scripts.push({
                        type: 'script',
                        name: ss.name,
                        enabled: true,
                        content: ss.content,
                        id: 'script-' + Date.now() + '-' + Math.floor(Math.random() * 10000)
                      });
                    }
                    _injectedScripts++;
                  });
                  // 散装正则注入（固定正则白名单不覆盖）
                  const _fixedRegexNames = ['仅格式思维链', '只发最新2楼', '[美化]变量完成', '[美化]变量更新中'];
                  const _fixedRegexIds = ['d668c8a6-fa6a-444d-a5d6-8f68b73a3c36', '5bb4b588-23ca-4564-8df5-882104eff764', '6fb572ae-a9ea-436d-9779-ad100f1ff7f5', 'bf1b7441-5cf1-426d-bd6c-911332be9923', 'mvu-beautify-complete', 'mvu-beautify-thinking', 'mvu-status-hide', 'mvu-status-bar'];
                  if (!Array.isArray(S.cardData.extensions.regex_scripts)) S.cardData.extensions.regex_scripts = [];
                  _standaloneRegexes.forEach(function(rx) {
                    if (_fixedRegexNames.indexOf(rx.scriptName) >= 0) return;
                    const _existIdx = S.cardData.extensions.regex_scripts.findIndex(function(r2) {
                      return (r2.scriptName || '').toLowerCase() === rx.scriptName.toLowerCase() && _fixedRegexIds.indexOf(String(r2.id || '')) < 0;
                    });
                    if (_existIdx >= 0) {
                      S.cardData.extensions.regex_scripts[_existIdx] = Object.assign({}, S.cardData.extensions.regex_scripts[_existIdx], rx);
                    } else {
                      S.cardData.extensions.regex_scripts.push(Object.assign({ id: 'regex-' + Date.now() + '-' + Math.floor(Math.random() * 10000) }, rx));
                    }
                    _injectedRegexes++;
                  });
                  if (_injectedScripts + _injectedRegexes > 0) {
                    _stepProduced = true;
                    const _noteParts = [];
                    if (_injectedScripts > 0) _noteParts.push('脚本' + _injectedScripts + '个（' + _standaloneScripts.map(function(s2) { return s2.name; }).join('、') + '）');
                    if (_injectedRegexes > 0) _noteParts.push('正则' + _injectedRegexes + '个（' + _standaloneRegexes.map(function(r2) { return r2.scriptName; }).join('、') + '）');
                    // ★用户偏好：散装代码块只是兜底，规范格式是 ::: 操作块——notes 里标注已自动转为操作块格式
                    const _opHint = _injectedScripts > 0
                      ? '（已自动转为操作块：' + _standaloneScripts.map(function(s2) { return '::: upsert script:' + s2.name; }).join(' / ') + '）'
                      : '';
                    // ★用户偏好：把散装脚本/正则代码块自动转为 ::: 操作块格式回显（队列模式合并进 AI 消息尾部，可直接复制使用）
                    if (_injectedScripts + _injectedRegexes > 0) {
                      try {
                        const _opBlockParts = [];
                        if (_injectedScripts > 0) {
                          _standaloneScripts.forEach(function(s2) {
                            _opBlockParts.push('::: upsert script:' + s2.name + '\n' + s2.content + '\n:::');
                          });
                        }
                        if (_injectedRegexes > 0) {
                          _standaloneRegexes.forEach(function(r2) {
                            let _b = '::: upsert regex:' + r2.scriptName + '\nfindRegex: ' + r2.findRegex + '\nreplaceString: ' + r2.replaceString;
                            if (r2.placement) _b += '\nplacement: ' + JSON.stringify(r2.placement);
                            if (r2.markdownOnly !== undefined) _b += '\nmarkdownOnly: ' + (r2.markdownOnly ? 'true' : 'false');
                            if (r2.promptOnly !== undefined) _b += '\npromptOnly: ' + (r2.promptOnly ? 'true' : 'false');
                            _opBlockParts.push(_b + '\n:::');
                          });
                        }
                        E.addAssistantMsg('📦 识别到散装脚本/正则，已自动转为操作块格式（可直接复制使用）：\n\n' + _opBlockParts.join('\n\n'));
                      } catch (_opErr) { logWarn('opBlockRevert', _opErr); }
                    }
                    _execNotes.push('✅ 识别到散装 ' + _noteParts.join('、') + ' 并注入（预览/导出/写入酒馆均包含）' + _opHint + (_editIntentDropped > 0 ? '；已丢弃 ' + _editIntentDropped + ' 个疑似行级编辑意图的散装代码块（见上 ❌ 提示，请用操作块重发）' : ''));
                    showToast('✅ 已识别散装 ' + _noteParts.join('、'), 'success');
                    E.renderPreview();
                    E.saveToStorage();
                    E.progress = E.calcProgress();
                    E.cardGenerated = true;
                  }
                } catch (_ssErr) {
                  logWarn('standaloneBlocks', _ssErr);
                }
              }
            }
            // ★v232 操作块诊断：格式不完整时不再"无声丢弃"（用户最常遇到的"点了没反应"）
            let _opDiag = null;
            try { _opDiag = E.CwOps.diagnose(aiResponse); } catch (_diagErr) { logWarn('opDiagnose', _diagErr); }
            if (_opDiag && _opDiag.opens > 0 && !_opDiag.ok && _opDiag.opens > _opDiag.parsed) {
              _opDiagText = _opDiag.summary;
              // 完全没解析出合法块才弹警告（部分解析成功时只在修正轮提示，避免打扰）
              if (!E.hasOpBlocks(aiResponse)) {
                try {
                  showToast('⚠️ AI 输出的操作块格式不完整，本次没有应用任何改动。\n' + _opDiag.summary, 'warning', 9000, {
                    detail: '开头 ' + _opDiag.opens + ' 个 / 闭合行 ' + _opDiag.closes + ' 个 / 可解析 ' + _opDiag.parsed + ' 条'
                  });
                } catch (_opToastErr) {}
                try { CwErrors.record(new Error('OP_UNCLOSED: ' + _opDiag.summary), 'opDiagnose'); } catch (_) {}
              }
            }
            if (E.hasOpBlocks(aiResponse)) {
              const ops = E.parseOpBlocks(aiResponse);
              // ★修复（用户实况：AI 把 [InitVar] YAML 正文输出成操作块外的独立 ```yaml 代码块，
              //   操作块只剩 constant/position/order 等 meta 字段 → 条目 content 为空，初始化数据丢失）。
              //   兜底：InitVar/更新规则等 op 的 content 若没有 YAML 键行，自动并入回复里首个 ```yaml 代码块正文。
              if (ops.length > 0) {
                const _yamlBlockRe = /```ya?ml\s*\r?\n([\s\S]*?)```/i;
                const _yamlM = _yamlBlockRe.exec(aiResponse || '');
                if (_yamlM && _yamlM[1] && /\S/.test(_yamlM[1])) {
                  ops.forEach(function(op) {
                    if (op && (op.action === 'upsert' || op.action === 'update') && op.key && /\[initvar\]/i.test(op.key)) {
                      const hasYamlBody = /(^|\r?\n)\s*[^\s=:#-][^\n:]*:/.test(String(op.content || ''));
                      if (!hasYamlBody) {
                        op.content = String(op.content || '') + (op.content && op.content.trim() ? '\n' : '') + _yamlM[1].trim();
                      }
                    }
                  });
                }
              }
              if (ops.length > 0) {
                _hSetRunningStatus('正在应用 ' + ops.length + ' 个操作块…');
                // ★v206 事件总线：操作批次开始（payload 只带摘要，不带完整对象，防误改/防泄漏）
                _cwEvents.emit('writer/ops-before', {
                  count: ops.length,
                  ops: ops.map(function(o) { return (o.action || '?') + ':' + String(o.key || '').slice(0, 24); }).slice(0, 20)
                });
                // ★v206 操作流水线：pre(快照+hooks)→execute(applyOps原逻辑)→post(afterExecute时序回调
                //   +diff计算+失败收集+hooks)→result(冻结回执 {ok,modified,changeLog,errors,diff})
                //   行为与 v205 严格等价：diff 在 afterExecute（MVU 注入）之后计算，含注入结果。
                // ★v213 修复：applyOps/_snapshotEntries 为本容器函数的嵌套函数，顶层 _opsPipeline
                //   作用域链不可见（原实现抛 "applyOps is not defined"）——此处显式注入两者。
                // ★v230：ask 模式的高风险批次，用应用内弹窗问一次（原来在同步循环里用 window.confirm）
                let _permPreApproved;
                try {
                  const _permInfo = E._opsNeedsPermission(ops, _HARNESS_STATE.permission);
                  if (_permInfo.needed) {
                    _hSetRunningStatus('等待你确认写入…');
                    const _permOk = await E.uiConfirm(E._buildPermMessage(_permInfo), {
                      title: '确认写入操作', okText: '全部允许', danger: true
                    });
                    _permPreApproved = !!_permOk;
                    if (!_permOk) showToast('已拒绝本批次写操作（文字仍保留在对话里）', 'info', 4000);
                  }
                } catch (_permUiErr) { logWarn('permConfirm', _permUiErr); }

                const opResult = _opsPipeline.run(ops, S.cardData, {
                  execute: function(_ops, _cd) { return E.applyOps(_ops, _cd, { preApproved: _permPreApproved }); },
                  snapshot: E._snapshotEntries,
                  afterExecute: function(raw) {
                    if (!(raw && raw.modified)) return;
                    _stepProduced = true;
                    if (S.cardData.name && (S.cardData.description || (S.cardData.character_book && S.cardData.character_book.entries && S.cardData.character_book.entries.length > 0))) {
                      E.cardGenerated = true;
                    }
                    E.progress = E.calcProgress();
                    // Agent模式：检测到InitVar条目后自动注入MVU固定资产（不再限定Tab）
                    {
                      const mvuEntriesAfterOps = (S.cardData.character_book || {}).entries || [];
                      const hasInitVarAfterOps = mvuEntriesAfterOps.some(function(e) {
                        return (e.comment || '').toLowerCase().indexOf('[initvar]') >= 0;
                      });
                      if (hasInitVarAfterOps) {
                        const newlyInjectedOps = E.ensureFixedMvuAssetsInCardData();
                        if (newlyInjectedOps && newlyInjectedOps.length > 0) E.renderPreview();
                        // ★v319.2 第5/6/7条固定模板由写卡器本地补齐/刷新，不再要求 AI 输出
                        try {
                          if (E.healMvuOutputTemplates()) {
                            E.renderPreview();
                            _execNotes.push('已自动补齐第4/5/6/7条固定模板（变量列表 / 变量输出格式 / 格式强调 / 占位提醒）');
                          }
                        } catch (_healOpsE) { logWarn('healMvuOutputTemplates.ops', _healOpsE); }
                        // ★v204 单引擎回归：第1/3条仍由 AI 生成（架构/规则需要按卡定制）
                      }
                    }
                    // ★v320.2 批次事务：本批编辑把某脚本/正则从「好的」改成「坏的」→ 回滚该资产
                    try {
                      const _batchRollbacks = _verifyEditBatch(raw && raw.changeLog, S.cardData);
                      if (_batchRollbacks.length) {
                        _batchRollbacks.forEach(function(_m) {
                          _execNotes.push('⛔ ' + _m);
                          try { (raw.changeLog._scriptEditFailures = raw.changeLog._scriptEditFailures || []).push(_m); } catch (_f) {}
                        });
                        E.renderPreview();
                      }
                    } catch (_bvE) { logWarn('verifyEditBatch', _bvE); }
                  }
                });
                // ★v206 事件总线：批次完成 + 失败逐条发布（失败自动进摩擦画像，见 SECTION 12.5 订阅）
                _cwEvents.emit('writer/ops-after', {
                  modified: opResult.modified,
                  changeLog: opResult.changeLog
                });
                // ★v207 plan-mode：实际改动成功 → 计划执行完毕，清 pending（防止下一轮重复注入）
                // ★v212 修复：注入后执行窗口关闭——本轮无论是否落地都清 pending：
                //   modified=true → executed（成功）；modified=false → failed（未落地/被跳过）。
                //   原逻辑只在 modified=true 时清理，AI 本轮未输出操作块时计划会永久卡在
                //   injected（pending 不清、按钮已禁用、无法重试）。
                if (_HARNESS_STATE.plan.status === 'injected') {
                  _HARNESS_STATE.plan.pending = null;
                  _HARNESS_STATE.plan.status = opResult.modified ? 'executed' : 'failed';
                  if (!opResult.modified) {
                    // ★修复（BUG-6）：原代码引用未声明的 changeLog → ReferenceError 被外层 catch 捕获，
                    //   误弹「出错了：changeLog is not defined」错误气泡。本函数内的变更日志对象是 opResult.changeLog。
                    opResult.changeLog._planNote = '计划未在本轮落地（AI 未输出操作块或全部失败）——如需执行请重新给出 ::: upsert plan:';
                  }
                }
                opResult.errors.forEach(function(_e) {
                  _cwEvents.emit('writer/op-failed', { message: String(_e).slice(0, 120) });
                });
                if (opResult.modified) {
                  // 显示变更统计（diff 已由流水线在 MVU 注入后计算并冻结在回执中）
                  const crOps = opResult.changeLog;
                  const _diffOps = opResult.diff;
                  if (_diffOps) E.flashPreviewChanges(_diffOps);
                  try { _pendingChangeSummary = E.buildChangeSummary(_diffOps, crOps.fieldUpdates, crOps._fieldNames); } catch (_) {}
                  const partsOps = [];
                  if (crOps.added) partsOps.push('➕新增' + crOps.added + '条');
                  if (crOps.updated) partsOps.push('🔄更新' + crOps.updated + '条');
                  if (crOps.deleted) partsOps.push('🗑️删除' + crOps.deleted + '条');
                  if (crOps.fieldUpdates) partsOps.push('📝字段' + crOps.fieldUpdates + '项');
                  if (crOps.renamed) partsOps.push('✏️重命名' + crOps.renamed + '条');
                  if (_diffOps && _diffOps.updated.length) {
                    let addLO = 0,
                      delLO = 0;
                    _diffOps.updated.forEach(function(u) {
                      addLO += u.addLines;
                      delLO += u.delLines;
                    });
                    if (addLO || delLO) partsOps.push('📝正文 +' + addLO + '/-' + delLO + '行');
                  }
                  if (partsOps.length) showToast('✅ 已应用修改：' + partsOps.join('，'), 'success');
                  // ReAct观察：操作应用成功明细
                  if (partsOps.length) _execNotes.push('✅ 操作块已应用：' + partsOps.join('，'));
                  // 用户画像：操作块增删改统计
                  try { UserProfile.recordOpsChange(crOps); } catch (_) {}
                  // ⚠️ 删除失败：把所有没命中的 key 明确告诉用户
                  if (crOps._deleteFailures && crOps._deleteFailures.length > 0) {
                    const failList = crOps._deleteFailures.map(function(k, i) {
                      return (i + 1) + '. ⟦' + k + '⟧';
                    }).join('\n');
                    _execNotes.push('❌ 删除未命中（comment不精确，这些条目仍保留）：\n' + failList);
                  }
                  // op 参数校验失败提示
                  if (crOps._opErrors && crOps._opErrors.length > 0) {
                    const _errList = crOps._opErrors.slice(0, 5).map(function(e, i) { return (i+1) + '. ' + e; }).join('\n');
                    _execNotes.push('❌ 操作参数校验失败（已跳过这些 op）：\n' + _errList);
                  }
                  // ★v183 IDE式反馈：行级编辑未命中明细（v184 起含脚本与正则，让AI下轮修正，不再静默失败逼用户"重新生成"）
                  if (crOps._scriptEditFailures && crOps._scriptEditFailures.length > 0) {
                    const _sefList = crOps._scriptEditFailures.slice(0, 5).map(function(e, i) { return (i+1) + '. ' + e; }).join('\n');
                    _execNotes.push('❌ 行级编辑未命中（脚本/正则，这些编辑没有生效，需重试）：\n' + _sefList +
                      '\n→ 修正方法：按上面每条的诊断改——锚点/旧段必须从上方带行号内容**逐字复制**（去掉"行号: "前缀、缩进与空行原样保留），选连续 2~5 行特征段；多个编辑块按源码从后往前排列');
                  }
                  // ★v185 整体重写守卫反馈（ops路径）：AI 整段重写已有代码但只改几十行 → 已保存但标记违规，下轮改用行级编辑
                  if (crOps._fullRewriteWarnings && crOps._fullRewriteWarnings.length > 0) {
                    const _frwList = crOps._fullRewriteWarnings.slice(0, 5).map(function(e, i) { return (i+1) + '. ' + e; }).join('\n');
                    _execNotes.push('⚠️ 整体重写检测（内容已保存，但违反行级编辑协议）：\n' + _frwList +
                      '\n→ 记住：改动只有十几行/几十行时，用 _action: replace/insert/delete 只输出改动行，绝不重抄未变的代码（写卡器每轮都会检测）');
                  }
                  if (crOps._autoFenced) {
              _execNotes.push('✅ 已自动补 ```html 围栏并保存（' + crOps._autoFenced + ' 条，无需重发；下次建议加 ```html 围栏）');
            }
            // ★v197 harness plan-mode（#10）：重大改动计划确认（ops路径）
                  if (crOps._planConfirmations && crOps._planConfirmations.length > 0) {
                    const _plcList = crOps._planConfirmations.slice(0, 3).map(function(e, i) { return (i+1) + '. ' + e; }).join('\n');
                    _execNotes.push('🧭 计划模式·重大改动确认：\n' + _plcList);
                  }
                  // ★v197 harness diff 反馈（#4）：编辑成功 hunk 明细——AI 核对改成了什么样（ops路径）
                  if (crOps._editDiffs && crOps._editDiffs.length > 0) {
                    const _diffShow = crOps._editDiffs.slice(0, 3).map(function(df, i) {
                      return (i+1) + '. ⟦' + df.asset + '⟧ ' + (df.action || '编辑') + '：-' + df.delLines + '/+' + df.addLines + ' 行\n   ' + df.hunk.replace(/\n/g, '\n   ');
                    }).join('\n');
                    _execNotes.push('📐 编辑 diff（改动前后±3行，核对是否改对了）：\n' + _diffShow);
                  }
                  // ★v197 harness repeat-tool-reminder（#11）：重复操作提醒（ops路径）
                  if (crOps._repeatReminders && crOps._repeatReminders.length > 0) {
                    const _repList = crOps._repeatReminders.slice(0, 3).map(function(e, i) { return (i+1) + '. ' + e; }).join('\n');
                    _execNotes.push(_repList);
                  }
                  // ★v197 harness goal（#7）：目标状态回显（ops路径）
                  if (crOps._goalResults && crOps._goalResults.length > 0) {
                    const _goalList = crOps._goalResults.slice(0, 3).map(function(e, i) { return (i+1) + '. ' + e; }).join('\n');
                    _execNotes.push(_goalList);
                  }
                  // ★v197 性能证据（#12/#15）：批次计时回显
                  if (crOps._opTimings && crOps._opTimings.batchMs !== undefined) {
                    _execNotes.push('⏱️ 操作块批次耗时 ' + crOps._opTimings.batchMs + 'ms（' + (crOps._opTimings.opCount !== undefined ? crOps._opTimings.opCount + ' 块' : '）'));
                  }
                  // ★v203 #3 workspace-changes：本轮变更 diff
                  if (crOps._workspaceChanges && crOps._workspaceChanges.length > 0) {
                    const _wcHtml = _renderChanges(crOps._workspaceChanges);
                    if (_wcHtml) _execNotes.push('__WC_HTML__' + _wcHtml);
                  }
                  // ★v203 #1 ask-user：AI 主动问用户卡片
                  if (crOps._askUserRendered) {
                    _execNotes.push('__ASK_HTML__' + crOps._askUserRendered);
                  }
                  // ★v198 慢块明细（#12 落地：超过 _H_OP_TIME_LIMIT_MS 的操作块点名）
                  if (crOps._opTimings && crOps._opTimings.slowOps && crOps._opTimings.slowOps.length > 0) {
                    _execNotes.push('🐢 慢操作块（> ' + _H_OP_TIME_LIMIT_MS + 'ms）：\n' + crOps._opTimings.slowOps.slice(0, 5).map(function(so, i) { return (i+1) + '. ' + so.op + '（' + so.ms + 'ms）'; }).join('\n'));
                  }
                  // ★v192 条目缩水守卫反馈（清单化配套）：新正文不足原文一半 → 提示先 read 再改（软性，有意精简可忽略）
                  if (crOps._entryShrinkWarnings && crOps._entryShrinkWarnings.length > 0) {
                    const _eswList = crOps._entryShrinkWarnings.slice(0, 5).map(function(e, i) { return (i+1) + '. ' + e; }).join('\n');
                    _execNotes.push('⚠️ 条目正文大幅缩水检测（内容已保存；若非有意精简请修正）：\n' + _eswList);
                  }
                  // ★v188 编辑回显（IDE式 verification）：行级编辑命中位置回显，AI 核对防"改错地方"
                  if (!opts.agentStep && ((crOps._appliedLineEdits || []).length > 0 || Number(crOps.updated || 0) > 0 || Number(crOps.added || 0) > 0) && !(crOps._scriptEditFailures || []).length) _ctxMarkEndPending();
                  if (crOps._appliedLineEdits && crOps._appliedLineEdits.length > 0) {
                    const _aleList = crOps._appliedLineEdits.slice(0, 8).map(function(e, i) { return (i+1) + '. ' + e; }).join('\n');
                    _execNotes.push('🛠️ 行级编辑已生效（回显命中位置与原文首行——请逐条核对是否是你要改的地方；不对的下一轮立即用 _lines: 行号定位纠正）：\n' + _aleList);
                  }
                  // ★v190 只读工具反馈：read 区间原文 / search 全局命中（IDE 式"先看再改"）
                  if (crOps._readResults && crOps._readResults.length > 0) {
                    _execNotes.push('📖 read 查看（行号即 _lines: 可用的真实行号；条目/脚本/正则原文均可这样翻页）：\n' + crOps._readResults.join('\n\n'));
                  }
                  if (crOps._searchResults && crOps._searchResults.length > 0) {
                    _execNotes.push('🔍 全局搜索（_action: search，跨脚本/正则/世界书）：\n' + crOps._searchResults.join('\n\n'));
                  }
                  // ★v190 回滚统计：被安全网拦下的坏编辑数（明细已在未命中清单里）
                  if (crOps._rolledBackEdits && crOps._rolledBackEdits.length > 0) {
                    _execNotes.push('⛔ 有 ' + crOps._rolledBackEdits.length + ' 处编辑因语法被改坏被自动回滚（未保存，源码保持原样）——按上面 ⟦⟧ 明细里的诊断修正后重试');
                  }
                  // ★v188 语法体检反馈（IDE problems 面板）
                  if (crOps._syntaxWarnings && crOps._syntaxWarnings.length > 0) {
                    const _swList = crOps._syntaxWarnings.slice(0, 5).map(function(e, i) { return (i+1) + '. ' + e; }).join('\n');
                    _execNotes.push('🚨 语法体检发现问题（下轮必须优先修复，否则代码无法运行）：\n' + _swList);
                  }
                  // 合并为一条 toast，避免两个弹窗叠加轰炸
                  try {
                    const _parts = [];
                    if (crOps._deleteFailures && crOps._deleteFailures.length > 0) {
                      _parts.push('删除未命中 ' + crOps._deleteFailures.length + ' 条（comment 不精确）');
                    }
                    if (crOps._opErrors && crOps._opErrors.length > 0) {
                      _parts.push('op 参数不合法 ' + crOps._opErrors.length + ' 个');
                    }
                    if (crOps._scriptEditFailures && crOps._scriptEditFailures.length > 0) {
                      _parts.push('行级编辑未命中 ' + crOps._scriptEditFailures.length + ' 处（脚本/正则）');
                    }
                    if (crOps._rolledBackEdits && crOps._rolledBackEdits.length > 0) {
                      _parts.push('⛔语法回滚 ' + crOps._rolledBackEdits.length + ' 处（坏编辑未保存）');
                    }
                    if (crOps._syntaxWarnings && crOps._syntaxWarnings.length > 0) {
                      _parts.push('语法体检发现问题 ' + crOps._syntaxWarnings.length + ' 处');
                    }
                    if (_parts.length) {
                      showToast('⚠️ 本批操作有问题：' + _parts.join('；') +
                        '\n💡删除：预览面板双击手动删，或让 AI 用精确 comment；op：见下方详情',
                        'warning', 8000);
                    }
                  } catch (_) {}
                  E.renderPreview();
                  E.saveToStorage();
                } else if (ops.length > 0) {
                  // ★v190 只读操作成功不算失败：read/search 正常回显结果（它们本来就不产生修改）
                  const _roCL = opResult.changeLog || {};
                  if (_roCL._readOnlyActions && ((_roCL._readResults && _roCL._readResults.length) || (_roCL._searchResults && _roCL._searchResults.length))) {
                    if (_roCL._readResults && _roCL._readResults.length > 0) {
                      _execNotes.push('📖 read 查看（行号即 _lines: 可用的真实行号；条目/脚本/正则原文均可这样翻页）：\n' + _roCL._readResults.join('\n\n'));
                    }
                    if (_roCL._searchResults && _roCL._searchResults.length > 0) {
                      _execNotes.push('🔍 全局搜索（_action: search，跨脚本/正则/世界书）：\n' + _roCL._searchResults.join('\n\n'));
                    }
                    // read/search 之外的失败（如同轮里还有别的编辑没命中）照样反馈
                    const _sefRO = (_roCL._scriptEditFailures) || [];
                    if (_sefRO.length > 0) {
                      _execNotes.push('❌ 行级编辑未命中（脚本/正则，需重试）：\n' + _sefRO.slice(0, 5).map(function(e, i) { return (i+1) + '. ' + e; }).join('\n'));
                    }
                    showToast('📖 已查看/搜索（只读操作，未修改内容）', 'success', 4000);
                  } else {
                  // ReAct观察：操作未产生任何修改——先按失败来源区分，别把"行级编辑未命中"误报成"条目未匹配"
                  const _dfOps = (opResult.changeLog && opResult.changeLog._deleteFailures) || [];
                  const _sefPre = (opResult.changeLog && opResult.changeLog._scriptEditFailures) || [];
                  const _opErrPre = (opResult.changeLog && opResult.changeLog._opErrors) || [];
                  if (_sefPre.length > 0 || _opErrPre.length > 0) {
                    _execNotes.push('❌ 本次操作没有生效（失败明细见下方）');
                  } else {
                    _execNotes.push('❌ 操作块已解析但未匹配到任何条目（未产生修改）——' +
                      (_dfOps.length ? '删除未命中：⟦' + _dfOps.join('⟧、⟦') + '⟧；请从上方「精确comment清单」复制字符级一致的字符串重试' : 'comment不精确/字段名无效；请从上方「精确comment清单」复制字符级一致的字符串重试'));
                  }
                  // ★v183：全部失败时也反馈行级编辑未命中明细（v184 含脚本/正则）
                  const _sefAll = (opResult.changeLog && opResult.changeLog._scriptEditFailures) || [];
                  if (_sefAll.length > 0) {
                    _execNotes.push('❌ 行级编辑未命中（脚本/正则，需重试）：\n' + _sefAll.slice(0, 5).map(function(e, i) { return (i+1) + '. ' + e; }).join('\n') +
                      '\n→ 修正方法：按上面每条的诊断改——锚点/旧段必须从上方带行号内容**逐字复制**（去掉"行号: "前缀、缩进与空行原样保留），选连续 2~5 行特征段');
                  }
                  showToast('⚠️ AI返回了操作指令，但未匹配到任何条目。请检查条目名称是否正确', 'warning', 6000);
                  try { UserProfile.recordIdleLoop('ops-no-match'); } catch (_) {}
                  }
                }
              }
              // 跳过旧JSON路径（parsed 保持 null，下方 if(parsed) 自然跳过）
            } else {
              // ========== 旧JSON路径（兼容） ==========
              parsed = E.extractJSON(aiResponse);
            }
            if (parsed) {
              // ========== Agent模式：不过滤MVU内容（AI可在同一会话自由生成全部领域资产） ==========
              const hasData = Object.keys(parsed).filter(function(k) {
                return k !== '_nochange';
              }).length > 0;
              if (hasData) {
                // 合并前条目快照：用于合并后简易 diff（toast 行数统计 + 预览面板高亮）
                const _entriesBeforeMerge = E._snapshotEntries();
                // 传递 returnLog 选项以便获取精确的变更统计（新增/删除/更新数量）
                const mergeResult = mergePartial(parsed, S.cardData, {
                  returnLog: true
                });
                let actuallyModified = false;
                let changeLogResult = null;
                if (typeof mergeResult === 'object' && mergeResult !== null) {
                  actuallyModified = !!mergeResult.modified;
                  changeLogResult = mergeResult.log || null;
                } else {
                  actuallyModified = !!mergeResult;
                }
                if (actuallyModified) {
                  _stepProduced = true;
                  if (S.cardData.name && (S.cardData.description || (S.cardData.character_book && S.cardData.character_book.entries && S.cardData.character_book.entries.length > 0))) {
                    E.cardGenerated = true;
                  }
                  E.progress = E.calcProgress();
                  // ===== Agent模式：合并后确保MVU固定资产（bundle.js + 正则1-5）始终存在（不再限定Tab） =====
                  // ⚠️仅自动注入 bundle.js 和正则1-5；变量结构脚本/WTC/<状态栏>占位符提醒/正则6 由 AI 按 9.1.6 工作流一条一条生成
                  // 当AI生成了InitVar条目后，触发一次补注入（确保固定资产不丢）
                  {
                    const mvuEntriesAfterMerge = (S.cardData.character_book || {}).entries || [];
                    const hasInitVarAfterMerge = mvuEntriesAfterMerge.some(function(e) {
                      return (e.comment || '').toLowerCase().indexOf('[initvar]') >= 0;
                    });
                    if (hasInitVarAfterMerge) {
                      const newlyInjected = E.ensureFixedMvuAssetsInCardData();
                      if (newlyInjected && newlyInjected.length > 0) {
                        E.renderPreview();
                      }
                      // ★v204 单引擎回归：不再本地派生第1/3/4/5/6/7条，全部由 AI 生成
                      // const _derivedMvu2 = _autoDeriveMvuWorkflowEntries();
                      // if (_derivedMvu2 && _derivedMvu2.length > 0) {
                      //   _execNotes.push('🤖 MVU本地派生已落盘：' + _derivedMvu2.join('、') + '（这些条目无需你输出，也不要重复生成）');
                      // }
                    }
                  }
                  // 显示变更统计 Toast，让用户明确知道AI确实执行了删改而不是瞎加
                  try {
                    // 合并后简易 diff：驱动预览面板闪光 + 追加新增/删除行数
                    let _entryDiff = null;
                    try {
                      _entryDiff = computeEntryDiff(_entriesBeforeMerge, E._snapshotEntries());
                    } catch (e) {
                      logWarn('entryDiff', e);
                    }
                    if (_entryDiff) E.flashPreviewChanges(_entryDiff);
                    try { _pendingChangeSummary = E.buildChangeSummary(_entryDiff, changeLogResult ? changeLogResult.fieldUpdates : 0, changeLogResult ? changeLogResult._fieldNames : null); } catch (_) {}
                    if (changeLogResult) {
                      const cr = changeLogResult;
                      // 用户画像：JSON 合并路径的增删改统计
                      try { UserProfile.recordOpsChange(cr); } catch (_) {}
                      const parts = [];
                      if (cr.added) parts.push('➕新增' + cr.added + '条');
                      if (cr.updated) parts.push('🔄更新' + cr.updated + '条');
                      if (cr.deleted) parts.push('🗑️删除' + cr.deleted + '条');
                      if (cr.fieldUpdates) parts.push('📝字段' + cr.fieldUpdates + '项');
                      if (_entryDiff && _entryDiff.updated.length) {
                        let addL = 0,
                          delL = 0;
                        _entryDiff.updated.forEach(function(u) {
                          addL += u.addLines;
                          delL += u.delLines;
                        });
                        if (addL || delL) parts.push('📝正文 +' + addL + '/-' + delL + '行');
                      }
                      if (parts.length) showToast('✅ 已应用修改：' + parts.join('，'), 'success');
                      if (parts.length) _execNotes.push('✅ JSON修改已应用：' + parts.join('，'));
                      // mergePartial 路径下同样提示删除失败（AI走旧JSON协议、写 _delete/entries[{_action:delete}] 时的兜底提醒）
                      if (cr._deleteFailures && cr._deleteFailures.length > 0) {
                        const failList = cr._deleteFailures.map(function(k, i) {
                          return (i + 1) + '. ⟦' + k + '⟧';
                        }).join('\n');
                        _execNotes.push('❌ 删除未命中（这些条目仍保留）：\n' + failList);
                        try {
                          showToast('⚠️ AI 想要删除以下条目，但未匹配到（comment 不精确 / 模糊匹配命中多条已跳过）：\n' +
                            failList +
                            '\n💡解决：①预览面板双击该条目→手动删除；②或告知AI精确 comment。',
                            'warning', 9000);
                        } catch (_) {}
                      }
                      // ★v185 JSON路径反馈补全：mergePartial 的行级编辑未命中 + 整体重写守卫 都走 ReAct 观察通道
                      if (cr._scriptEditFailures && cr._scriptEditFailures.length > 0) {
                        _execNotes.push('❌ 行级编辑未命中（脚本/正则，需重试）：\n' + cr._scriptEditFailures.slice(0, 5).map(function(e, i) { return (i+1) + '. ' + e; }).join('\n') +
                          '\n→ 修正方法：按上面每条的诊断改——锚点/旧段必须从上方带行号内容**逐字复制**（去掉"行号: "前缀、缩进与空行原样保留），选连续 2~5 行特征段；多个编辑块按源码从后往前排列');
                      }
                      if (cr._fullRewriteWarnings && cr._fullRewriteWarnings.length > 0) {
                        _execNotes.push('⚠️ 整体重写检测（内容已保存，但违反行级编辑协议）：\n' + cr._fullRewriteWarnings.slice(0, 5).map(function(e, i) { return (i+1) + '. ' + e; }).join('\n') +
                          '\n→ 记住：改动只有十几行/几十行时，用 _action: replace/insert/delete 只输出改动行，绝不重抄未变的代码（写卡器每轮都会检测）');
                      }
                      // ★v188 编辑回显 + 语法体检反馈（JSON/mergePartial 路径）
                      if (!opts.agentStep && ((cr._appliedLineEdits || []).length > 0 || Number(cr.updated || 0) > 0 || Number(cr.added || 0) > 0) && !(cr._scriptEditFailures || []).length) _ctxMarkEndPending();
                      if (cr._appliedLineEdits && cr._appliedLineEdits.length > 0) {
                        const _aleList2 = cr._appliedLineEdits.slice(0, 8).map(function(e, i) { return (i+1) + '. ' + e; }).join('\n');
                        _execNotes.push('🛠️ 行级编辑已生效（回显命中位置与原文首行——请逐条核对是否是你要改的地方；不对的下一轮立即用 _lines: 行号定位纠正）：\n' + _aleList2);
                      }
                      // ★v190 只读工具 + 回滚反馈（JSON/mergePartial 路径）
                      if (cr._readResults && cr._readResults.length > 0) {
                        _execNotes.push('📖 read 查看（行号即 _lines: 可用的真实行号；条目/脚本/正则原文均可这样翻页）：\n' + cr._readResults.join('\n\n'));
                      }
                      if (cr._searchResults && cr._searchResults.length > 0) {
                        _execNotes.push('🔍 全局搜索（_action: search，跨脚本/正则/世界书）：\n' + cr._searchResults.join('\n\n'));
                      }
                      if (cr._rolledBackEdits && cr._rolledBackEdits.length > 0) {
                        _execNotes.push('⛔ 有 ' + cr._rolledBackEdits.length + ' 处编辑因语法被改坏被自动回滚（未保存，源码保持原样）——按上面 ⟦⟧ 明细里的诊断修正后重试');
                      }
                      if (cr._syntaxWarnings && cr._syntaxWarnings.length > 0) {
                        const _swList2 = cr._syntaxWarnings.slice(0, 5).map(function(e, i) { return (i+1) + '. ' + e; }).join('\n');
                        _execNotes.push('🚨 语法体检发现问题（下轮必须优先修复，否则代码无法运行）：\n' + _swList2);
                      }
                      // ★v197 harness 新观察通道（JSON/mergePartial 路径）：diff / 重复提醒 / goal / 计划模式 / 计时
                      if (cr._editDiffs && cr._editDiffs.length > 0) {
                        const _dfList2 = cr._editDiffs.slice(0, 3).map(function(df, i) {
                          return (i+1) + '. ⟦' + df.asset + '⟧ ' + (df.action || '编辑') + '：-' + df.delLines + '/+' + df.addLines + ' 行\n   ' + df.hunk.replace(/\n/g, '\n   ');
                        }).join('\n');
                        _execNotes.push('📐 编辑 diff（改动前后±3行，核对是否改对了）：\n' + _dfList2);
                      }
                      if (cr._repeatReminders && cr._repeatReminders.length > 0) {
                        _execNotes.push(cr._repeatReminders.slice(0, 3).map(function(e, i) { return (i+1) + '. ' + e; }).join('\n'));
                      }
                      if (cr._goalResults && cr._goalResults.length > 0) {
                        _execNotes.push(cr._goalResults.slice(0, 3).map(function(e, i) { return (i+1) + '. ' + e; }).join('\n'));
                      }
                      if (cr._planConfirmations && cr._planConfirmations.length > 0) {
                        _execNotes.push('🧭 计划模式·重大改动确认：\n' + cr._planConfirmations.slice(0, 3).map(function(e, i) { return (i+1) + '. ' + e; }).join('\n'));
                      }
                      if (cr._opTimings && cr._opTimings.batchMs !== undefined) {
                        _execNotes.push('⏱️ 操作块批次耗时 ' + cr._opTimings.batchMs + 'ms（' + (cr._opTimings.opCount !== undefined ? cr._opTimings.opCount + ' 块' : '）'));
                      }
                      if (cr._opTimings && cr._opTimings.slowOps && cr._opTimings.slowOps.length > 0) {
                        _execNotes.push('🐢 慢操作块（> ' + _H_OP_TIME_LIMIT_MS + 'ms）：\n' + cr._opTimings.slowOps.slice(0, 5).map(function(so, i) { return (i+1) + '. ' + so.op + '（' + so.ms + 'ms）'; }).join('\n'));
                      }
                    }
                  } catch (e) { logWarn("callAIChat", e); }
                } else if (hasData) {
                  // ★v190 只读操作成功不算失败（read/search 本来就不产生修改）——正常回显查看/搜索结果
                  const _roCLJ = changeLogResult || {};
                  if (_roCLJ._readOnlyActions && ((_roCLJ._readResults && _roCLJ._readResults.length) || (_roCLJ._searchResults && _roCLJ._searchResults.length))) {
                    if (_roCLJ._readResults && _roCLJ._readResults.length > 0) {
                      _execNotes.push('📖 read 查看（行号即 _lines: 可用的真实行号；条目/脚本/正则原文均可这样翻页）：\n' + _roCLJ._readResults.join('\n\n'));
                    }
                    if (_roCLJ._searchResults && _roCLJ._searchResults.length > 0) {
                      _execNotes.push('🔍 全局搜索（_action: search，跨脚本/正则/世界书）：\n' + _roCLJ._searchResults.join('\n\n'));
                    }
                    showToast('📖 已查看/搜索（只读操作，未修改内容）', 'success', 4000);
                  } else {
                  // AI输出了JSON但实际上没修改到任何东西（可能comment不匹配导致只加不删没生效）
                  // 提示用户可能需要调整comment
                  _execNotes.push('❌ 修改指令未匹配到任何条目（comment不精确，未产生修改）——需要用精确comment重试');
                  showToast('⚠️ AI返回了修改指令，但未匹配到任何条目（可能comment不精确）。请让AI使用精确comment或在JSON中加_action:delete明确删除', 'warning', 6000);
                  try { UserProfile.recordIdleLoop('json-no-match'); } catch (_) {}
                  }
                }
              }
            }
            // lastUserInput 兜底逻辑：仅在用户明确要求修改开场白时才强制写入 first_mes
            // 修复：之前用 indexOf('开场白') 太脆弱，"别动开场白"也会触发
            // 现在改为：只在 parsed 中有 first_mes 且 mergePartial 没成功写入时才兜底
            // 且不再依赖 lastUserInput 关键词匹配（mergePartial 已能处理 first_mes 更新）
            if (parsed && parsed.first_mes && typeof parsed.first_mes === 'string' && parsed.first_mes.trim().length > 50) {
              // 仅当 mergePartial 没修改到 first_mes 时，才用这段兜底赋值
              if (S.cardData.first_mes !== parsed.first_mes.trim()) {
                // 额外检查：用户当前输入确实是在讨论开场白（正向意图，非否定语境）
                if (E.lastUserInput) {
                  const hasOpening = E.lastUserInput.indexOf('开场白') >= 0 || E.lastUserInput.indexOf('first_mes') >= 0 || E.lastUserInput.indexOf('opening') >= 0 || E.lastUserInput.indexOf('开局') >= 0;
                  const isNegation = /别动|不要|不用|别改|保持|取消|撤销|删除开场/.test(E.lastUserInput);
                  if (hasOpening && !isNegation) {
                    S.cardData.first_mes = parsed.first_mes.trim();
                    E.progress = E.calcProgress();
                  }
                }
              }
            }
            // ===== Agent模式：批量内容级自动提取（一次回复可同时包含多种产物，全部提取互不短路）=====
            // 提取器按代码块特征自判归属且互斥：
            //   状态栏HTML = populateCharacterData/getAllVariables/stat_data(MVU特征) — 唯一，存为正则6
            //   结构化面板 = getMessageData+parseData(【页面名称】分组) — 可多个，批量提取
            //   正文美化 = getMessageData+extractContent(renderPage) — 唯一，存为[界面]正文美化
            // 批量产出场景：状态栏 + 多个面板 + 美化 可混在同一次回复中，这里逐一全部提取保存
            let _htmlSavedCount = 0;
            try {
              const _sbResult = E.tryExtractStatusBarHtml(aiResponse);
              const _sbSavedMain = _sbResult && _sbResult.saved;
              if (_sbSavedMain) {
                _htmlSavedCount++;
                _execNotes.push('✅ MVU状态栏HTML已提取保存（正则6）');
                // ★v185 整体重写守卫反馈（状态栏路径）：AI 重输整份HTML但只改几行 → 标记违规引导下轮行级编辑
                if (_sbResult.rewriteWarning) {
                  _execNotes.push('⚠️ 整体重写检测（内容已保存，但违反行级编辑协议）：\n' + _sbResult.rewriteWarning);
                }
                // ★v188 语法体检反馈（状态栏路径）
                if (_sbResult.syntaxWarning) {
                  _execNotes.push('🚨 语法体检发现问题（下轮必须优先修复）：\n' + _sbResult.syntaxWarning);
                }
                showToast('✅ 已从AI回答中提取MVU状态栏HTML并保存', 'success');
                try { UserProfile.recordStatusBarGenerated(); } catch (_) {}
                E.progress = E.calcProgress();
                // ⚠️P0修复：立即持久化——若后续步骤异常/用户直接关闭，内存里的状态栏正则不落盘会丢失
                E.saveToStorage();
                E.renderPreview();
              } else if (_sbResult && _sbResult.reason && _sbResult.reason !== 'NO_HTML_BLOCK' && _sbResult.attempts && _sbResult.attempts.length) {
                // ★修复：状态栏特征未命中时**不再**由前端提取器兜底保存（此前会被误存为
                //   [界面]正文美化正则）——前端提取器现以MVU特征排除保护状态栏HTML。
                // 仅在 Console 留痕，供开发者排查
                try { console.warn('[statusbar] 状态栏特征未命中（已由前端提取器MVU排除保护，不会误存为正文美化）:', _sbResult); } catch (_) {}
              }
            } catch (e) {
              logWarn('statusbar', e);
            }
            try {
              // 结构化数据面板：按【页面名称】分组批量提取（单面板兼容）
              const _stPanels = E.extractStructuredPanelsBatch(aiResponse);
              if (_stPanels && _stPanels.length > 0) {
                _htmlSavedCount += _stPanels.length;
                _execNotes.push('✅ 结构化面板已保存：[界面]' + _stPanels.join('、[界面]') + '（含规范条目+开场白示例注入）');
                showToast('✅ 已保存 ' + _stPanels.length + ' 个结构化面板：[界面]' + _stPanels.join('、[界面]') + '（含规范AI输出的世界书条目）', 'success');
                try { UserProfile.recordFrontendGenerated(_stPanels.length); } catch (_) {}
                E.saveToStorage();
                E.renderPreview();
                E.updateQuickActions();
                E.updateCtxBar();
              }
            } catch (e) {
              logWarn('frontend', e);
            }
            try {
              // 正文美化：[界面]正文美化 正则 + 自动生成对应世界书条目
              // （特征自检互斥：状态栏块被MVU词黑名单排除；结构化面板块有parseData无extractContent被跳过）
              const _feSaved = E.tryExtractFrontendRegexHtml(aiResponse);
              if (_feSaved) {
                _htmlSavedCount++;
                _execNotes.push('✅ 正文美化HTML已保存（[界面]正文美化正则 + 规范条目）；开场白不包裹<story>（★v223：<story>只作用于AI聊天正文，开场白/占位符等正文以外内容不包裹）');
                showToast('✅ 已从AI回答中提取正文美化HTML并保存为「[界面]正文美化」正则', 'success');
                E.saveToStorage();
                E.renderPreview();
                E.updateQuickActions();
                E.updateCtxBar();
              }
            } catch (e) {
              logWarn('frontend', e);
            }
            // ★ EJS 条目提取：多阶段人设组（1 控制器 + N 阶段条目）/ 装饰器 / @INJECT
            try {
              const _ejsList = E.extractEjsEntriesBatch(aiResponse);
              if (_ejsList && _ejsList.length > 0) {
                _stepProduced = true;
                const _sceneLabel = function(sc) {
                  return ({ 'controller': '控制器', 'stage': '阶段条目', 'decorator': '装饰器条目', 'inject': 'Prompt 注入', 'single': '单条目EJS' })[sc] || 'EJS 条目';
                };
                const _ctrl = _ejsList.filter(function(x) { return x.scene === 'controller'; });
                const _stage = _ejsList.filter(function(x) { return x.scene === 'stage'; });
                if (_ctrl.length > 0 && _stage.length > 0) {
                  _execNotes.push('✅ EJS多阶段人设已保存：控制器「' + _ctrl[0].name + '」（启用） + ' + _stage.length + ' 个阶段条目（禁用：' + _stage.map(function(s){return s.name;}).slice(0, 3).join('、') + (_stage.length > 3 ? ' 等' : '') + '）');
                  showToast('✅ 已保存 EJS 多阶段人设组：1 控制器 + ' + _stage.length + ' 阶段条目', 'success', 6000);
                } else {
                  _execNotes.push('✅ EJS条目已保存：' + _ejsList.map(function(x){ return x.name + '（' + _sceneLabel(x.scene) + (x.enabled ? '·启用' : '·禁用') + '）'; }).join('、'));
                  showToast('✅ 已从AI回答中提取 ' + _ejsList.length + ' 个 EJS 条目并保存', 'success');
                }
                try { UserProfile.recordOpsChange({ added: _ejsList.length, updated: 0, deleted: 0 }); } catch (_) {}
                E.saveToStorage();
                E.renderPreview();
                E.updateQuickActions();
                E.updateCtxBar();
              } else if (/<%[-_=#]?/.test(aiResponse || '')) {
                // ★修复 #1：回复含 EJS 标签但未提取到任何条目 → 显式提示，避免静默丢失
                console.warn('[ejs] 回复含 EJS 标签但未提取到条目（可能格式不符合：需要 ```ejs 代码块包裹；多阶段组需 <#escape-ejs> + 【阶段条目】标注）');
                try { showToast('⚠️ 回复中包含 EJS 代码但未识别保存——请确认使用 ```ejs 代码块包裹（多阶段组需 <#escape-ejs> + 【阶段条目】标注）', 'warning', 8000); } catch (_) {}
              }
            } catch (e) {
              logWarn('ejs', e);
            }
            // ⚠️失败可见化：回复里有HTML代码块但所有提取器都未识别时给出提示（Console有判定详情日志）
            // ★修复：剥离 <#escape-ejs>...</#escape-ejs> 包裹块后再做 HTML 特征检测——
            //   AI 常把 EJS 代码块用 ```html 包裹（尤其外层套 <#escape-ejs>），这是 EJS 而非 HTML 界面
            const _respForHtmlCheck = String(aiResponse || '').replace(/<#escape-ejs>[\s\S]*?<#\/escape-ejs>/gi, '');
            // ★3.0.13：操作块内的 HTML 已由 applyOps 落盘，不算"未识别"——同样剥离后再检测
            const _respForHtmlCheckNoOps = E._stripOpBlocksForExtract(_respForHtmlCheck);
            if (_htmlSavedCount === 0) {
              const _hasFence = /```/.test(_respForHtmlCheckNoOps);
              const _fenceLooksHtml = /```html|<!doctype|<html/i.test(_respForHtmlCheckNoOps);
              if (_hasFence && _fenceLooksHtml) {
                _execNotes.push('❌ 回复中有HTML代码块但未识别为状态栏/前端界面（未保存）——状态栏必须含读变量入口：init 写 await waitGlobalInitialized(\'Mvu\'); populateCharacterData(); eventOn(Mvu.events.VARIABLE_UPDATE_ENDED, …)，populateCharacterData() 内用 getAllVariables() + _.get(all_variables,"stat_data.路径",默认值)；正文美化必须含 getMessageData()+extractContent()；静态演示面板不收');
                showToast('⚠️ AI回复中有HTML代码块，但未识别为状态栏/前端界面（未保存）。\n详情见浏览器Console的 [statusbar] / [frontend] 日志', 'warning', 7000);
              }
            }
            // 关键失败（HTML未保存）已经在 _execNotes 里，再加一次阻塞性 toast 保证用户不会漏看
            if (_htmlSavedCount === 0 && /```html|<!doctype|<html/i.test(_respForHtmlCheckNoOps)) {
              const _hint = _execNotes.filter(function(n) { return /^❌/.test(String(n)); })[0] || '';
              try {
                showToast('❌ AI 输出了 HTML，但未通过写卡器识别，尚未保存到卡片\n' + (_hint ? '原因：' + _hint.slice(0, 80) : ''), 'error', 9000);
              } catch (_) {}
            }
            if (_htmlSavedCount > 0) _stepProduced = true;

            // ========== Agent Loop 收尾（质量门禁 + 观察反馈 + 动态重规划 + 失败重试）==========
            // ★v317：删除 v193 轻思考解析（【本步思考】行）——思考走模型原生 reasoning 通道，不解析行首标签
            let _stepThink = '';
            // ★v193 质量门禁：验证通过才算完成（hardFail→retry 本步；软提示→进账本不阻断）
            // ★实测升级（微批）：opts.batchIdxs = 本次回复覆盖的多个计划步骤——逐步跑断言，
            //   通过的各自标 done，失败的打回（带"第N步"前缀）；拆分保证验证粒度，批量提升产出效率
            let _stepVerify = null;
            const _batchIdxs = (opts.agentStep && Array.isArray(opts.batchIdxs) && opts.batchIdxs.length) ? opts.batchIdxs : (typeof opts.stepIdx === 'number' ? [opts.stepIdx] : []);
            const _batchResults = [];   // {idx, desc, verify}
            if (opts.agentStep) {
              try {
                const _vStep0 = (E.agentPlan && E.agentPlan.steps && E.agentPlan.steps[opts.stepIdx]) ? E.agentPlan.steps[opts.stepIdx] : null;
                const _snapBase = (_vStep0 && _vStep0._snap0) || _beforeSnap;   // 批量共用起点快照（=首步 _snap0）
                let _mergedHard = false;
                const _mergedMissing = [];
                const _mergedWarns = [];
                _batchIdxs.forEach(function(bi) {
                  const _bs = (E.agentPlan && E.agentPlan.steps && E.agentPlan.steps[bi]) ? E.agentPlan.steps[bi] : null;
                  if (!_bs) return;
                  const _bv = E._verifyStepOutcome(String(_bs.desc || ''), _snapBase, _execNotes);
                  _batchResults.push({ idx: bi, desc: String(_bs.desc || ''), verify: _bv });
                  if (_bv.hardFail) {
                    _mergedHard = true;
                    _mergedMissing.push('第' + (bi + 1) + '步：' + _bv.missing.join('；'));
                  } else if (!_bv.pass) {
                    _mergedMissing.push('第' + (bi + 1) + '步(软)：' + _bv.missing.join('；'));
                  }
                  if (_bv.warns && _bv.warns.length) _mergedWarns.push('第' + (bi + 1) + '步：' + _bv.warns.join('；'));
                });
                _stepVerify = {
                  pass: !_mergedHard && _mergedMissing.length === 0,
                  hardFail: _mergedHard,
                  missing: _mergedMissing.slice(0, 4),
                  warns: _mergedWarns.slice(0, 3)
                };
                if (_stepVerify.hardFail) {
                  _execNotes.push('🚨 步骤验证未通过（本批未过的步骤不算完成，按下列修正项重做）：' + _stepVerify.missing.join('；'));
                } else if (!_stepVerify.pass) {
                  _execNotes.push('⚠️ 步骤质量提示（内容已保存，下轮可顺手优化）：' + _stepVerify.missing.join('；'));
                }
              } catch (_svErr) { logWarn('stepVerify', _svErr); }
            }
            // ★修复（BUG-2）：_agentCtl 声明已提升到 try 外（本函数 try 之前），此处不再重复声明
            // ★v191 自动修正轮互斥标志：本轮计划已被采纳 / AI 主动续跑 → 那些机制接管，不再触发失败修正轮
            let _planAdoptedThisRound = false;
            let _continueMarked = false;
            if (opts.agentStep && E.agentPlan && E.agentPlan.steps && typeof opts.stepIdx === 'number' && E.agentPlan.steps[opts.stepIdx]) {
              const _skipMark = /<agent:skip>/i.test(aiResponse || '');
              const _doneMark = /<agent:done>/i.test(aiResponse || '');
              const _actSum = String((_execNotes.filter(function(n) { return /^✅/.test(String(n)); })[0] || '')).slice(0, 80);
              // —— 动态重规划：AI在执行中途输出新 <agent_plan> → 替换剩余步骤（基于观察调整策略）——
              // 门槛放宽到1步：重规划时剩余工作可能只有一件（初始计划仍需≥2步才触发循环）
              const _replan = parseAgentPlan(aiResponse, 1);
              if (_replan && _replan.steps && _replan.steps.length >= 1) {
                _replan.stepRuns = E.agentPlan.stepRuns || 0; // 继承防失控计数
                E.agentPlan = _replan;
                _execNotes.push('📋 已采纳Agent的新计划（' + _replan.steps.length + '步，替换剩余步骤）');
                showToast('📋 Agent已重规划：新计划共 ' + _replan.steps.length + ' 步', 'info', 6000);
                E.saveToStorage();
                E.updateQuickActions();
                E.updateCtxBar();
                _agentCtl = { produced: true, control: 'replan', think: _stepThink, actionSummary: _actSum };
              } else if (_stepProduced && _stepVerify && _stepVerify.hardFail) {
                // —— ★v193 质量门禁拦截：有产出但验证硬伤 → 不标完成，重试 ——
                // ★实测升级（微批）：批内通过的步骤照常标 done（成果保留），只打回未过的步骤；
                //   retryStepIdx = 批内第一个 hardFail 步（agentLoop findIndex 自然落回它）
                let _firstFailIdx = opts.stepIdx;
                _batchResults.forEach(function(br) {
                  if (br.verify && !br.verify.hardFail) {
                    if (E.agentPlan.steps[br.idx]) E.agentPlan.steps[br.idx].done = true;
                  }
                });
                for (let k = 0; k < _batchResults.length; k++) {
                  if (_batchResults[k].verify && _batchResults[k].verify.hardFail) { _firstFailIdx = _batchResults[k].idx; break; }
                }
                _agentCtl = {
                  produced: false,
                  control: 'retry',
                  retryStepIdx: _firstFailIdx,
                  verified: false,
                  verifyMissing: _stepVerify.missing,
                  think: _stepThink,
                  actionSummary: _actSum
                };
              } else if (_stepProduced || _skipMark) {
                // —— 本步/本批有产出（或显式跳过）且过门禁 → 标记完成（软提示随账本带走，不阻断）——
                // ★实测升级（微批）：批内全部步骤各自标 done
                _batchIdxs.forEach(function(bi) {
                  if (E.agentPlan.steps[bi]) {
                    E.agentPlan.steps[bi].done = true;
                    if (_skipMark && !_stepProduced) E.agentPlan.steps[bi].skipped = true;
                  }
                });
                if (_batchResults.length) {
                  _batchResults.forEach(function(br) {
                    if (E.agentPlan.steps[br.idx] && br.verify && !br.verify.hardFail) E.agentPlan.steps[br.idx].done = true;
                  });
                }
                _agentCtl = {
                  produced: _stepProduced,
                  control: _doneMark ? 'done' : (_skipMark ? 'skip' : 'next'),
                  verified: _stepVerify ? _stepVerify.pass : true,
                  verifyMissing: (_stepVerify && !_stepVerify.pass) ? _stepVerify.missing : [],
                  warns: (_stepVerify && _stepVerify.warns) ? _stepVerify.warns : [],
                  think: _stepThink,
                  actionSummary: _actSum
                };
              } else {
                // —— 本步无任何产出且未跳过 → 不标记完成，agentLoop将带失败观察重试本步 ——
                if (_execNotes.length === 0) _execNotes.push('⚠️ 本轮没有产生任何卡片修改（未检测到有效操作块/HTML）');
                _agentCtl = {
                  produced: false,
                  control: 'retry',
                  retryStepIdx: opts.stepIdx,
                  verified: false,
                  think: _stepThink,
                  actionSummary: _actSum
                };
              }
            } else if (!opts.agentStep) {
              // —— 自由对话模式（全程Agent化）：检测 <agent_plan> 计划块 或 <agent:continue> 自主续跑标记 ——
              let _newPlan = parseAgentPlan(aiResponse);
              // ★ Agent体验修复：AI 未输出 <agent_plan> 时，从报告文本兜底构造计划
              if (!_newPlan) {
                try {
                  _newPlan = buildPlanFromReportText(aiResponse);
                  if (_newPlan) {
                    try { console.log('[Agent] AI 未输出 <agent_plan>，已从报告文本兜底构造计划：', _newPlan.steps.length, '步'); } catch (_) {}
                    showToast('📋 AI 未输出计划标签，已自动从报告里提取 ' + _newPlan.steps.length + ' 步计划', 'info', 5000);
                  }
                } catch (_autoErr) { logWarn('buildPlanFromReportText', _autoErr); }
              }
              // ★ 诊断：<agent_plan> 存在但解析失败 → 提示步骤行格式问题（修复 Agent 体验不到）
              if (!_newPlan && /<agent_plan>/i.test(aiResponse)) {
                try { console.warn('[Agent] <agent_plan> 存在但解析失败——请检查步骤行格式（应为 "1. xxx" 每行一步）'); } catch (_) {}
                showToast('⚠️ AI 输出了 <agent_plan> 但步骤行格式不标准（应为 "1. xxx" 每行一步）——请让 AI 重发计划', 'warning', 8000);
              }
              // ⚠️关键修复：只有用户已明确确认（上一条消息形如"我选择：xxx"）时才自动启动循环。
              // 否则——用户刚发了需求、AI 直接跳过理解阶段输出计划——不自动执行，等用户确认。
              const _lastUserMsgForPlan = (function() {
                try {
                  const _msgs = E.getCurrentMessages();
                  for (let _li = _msgs.length - 1; _li >= 0; _li--) {
                    if (_msgs[_li] && _msgs[_li].role === 'user') {
                      return String(_msgs[_li].content || '').trim();
                    }
                  }
                } catch (_eM) {}
                return '';
              })();
              // ★修复#12：允许"确认词+后跟修饰语"（如"好的，但是把第2步去掉"）——去掉 $ 锚定 + 否定词排除
              // ★v319.15：用户已经明确要求「执行」时，不再拦着等「开始」——
              //   旧逻辑只认确认词（确认/开始/好的…），用户说「直接修复/改一下/搞定」时，
              //   AI 出了计划也只挂起等确认，用户必须再打一句「开始」才动，体验极差。
              //   这里补「执行意图」识别：出现 修/改/直接/立即/搞定 等，且不是问句、不是否定/暂停 → 视为已授权执行。
              const _userExecIntent = (function(_t) {
                try {
                  const _s = String(_t || '').trim();
                  if (!_s) return false;
                  if (/[?？吗呢]\s*$/.test(_s)) return false;
                  if (/(为什么|怎么|能不能|可不可以|是否|如何|是不是)/.test(_s)) return false;
                  if (/(别|先别|不要|不用|暂停|等等|等一下|算了|取消|先不)/.test(_s)) return false;
      if (/(不了|不行|不对|没用|没效果|修不好|搞不定)/.test(_s)) return false;   // 失败/抱怨语气不自动跑
                  return /(直接|立即|马上|现在|立刻|开干|动手|修复|修好|修一下|改好|改一下|改掉|做吧|执行|继续|搞定|处理掉|别问|不用确认|无需确认)/.test(_s);
                } catch (_e) { return false; }
              })(_lastUserMsgForPlan);

              const _userConfirmedPlan =
                /^我选择\s*[:：]/.test(_lastUserMsgForPlan) ||
                (/^(确认|开始|ok|OK|可以|go|Go|做吧|执行|同意|好的|好|行|行吧|没问题|继续|就这样|干吧)[。！!，,\s]*/i.test(_lastUserMsgForPlan.trim()) &&
                 !/(不|别|先别|等等|等一下|暂停|不要|算了)/.test(_lastUserMsgForPlan)) ||
              _userExecIntent ||
                window.__cwAllowAgentPlan === true;
              // 用完重置标志
              try { window.__cwAllowAgentPlan = false; } catch (_) {}
              // ★松绑4.1：粒度过大的计划不再拒收——已采纳但记一笔提示（执行时单步产出仍有上限保护）
              if (_newPlan && _newPlan._vague) {
                try { showToast('⚠️ Agent 计划里有偏大的步骤，已采纳但执行时会限制单步产出', 'info', 5000); } catch (_) {}
                _execNotes.push('ℹ️ 计划含粗粒度步骤：' + String(_newPlan._vagueSteps || []).join('、'));
              }
              if (_newPlan && _newPlan.steps && _newPlan.steps.length >= 1 && !E.agentLoopActive && _userConfirmedPlan) {
                // 原自动启动逻辑（已确认，放行）
                _planAdoptedThisRound = true;
                E.agentPlan = _newPlan;
                E.agentLastObservation = '';
                E.saveToStorage();
                E.updateQuickActions();
                E.updateCtxBar();
                showToast('📋 已收到Agent计划：「' + _newPlan.goal + '」共 ' + _newPlan.steps.length + ' 步，即将自动逐步执行（可随时停止）', 'success', 7000);
                setTimeout(function() {
                  E.agentLoop().catch(function(err) {
                    logError('agentLoop.auto', err);
                  });
                }, 300);
              } else if (_newPlan && _newPlan.steps && _newPlan.steps.length >= 1 && !E.agentLoopActive && !_userConfirmedPlan) {
                // ★ 保留计划、显示快捷按钮，同时给用户明确提示（不再"拦截"）
                _planAdoptedThisRound = true;
                E.agentPlan = _newPlan;
                E.agentLastObservation = '';
                E.saveToStorage();
                E.updateQuickActions();
                E.updateCtxBar();
                showToast('📋 已收到Agent计划（' + _newPlan.steps.length + ' 步）——点底部「继续执行计划」或回复"确认"即可开始', 'info', 8000);
              } else if (/<agent:continue>/i.test(aiResponse || '') && !/<agent:done>/i.test(aiResponse || '') && !E.agentLoopActive) {
                // 自主续跑：上限15轮防失控
                _continueMarked = true;
                const _contRuns = (opts._autoRuns || 0) + 1;
                if (_contRuns <= 15) {
                  showToast('🤖 Agent续跑（第 ' + _contRuns + '/15 轮）：继续完成剩余任务…', 'info', 3000);
                  setTimeout(function() {
                    E.callAIChat({ _autoRuns: _contRuns }).catch(function(err) {
                      logError('agentAutoContinue', err);
                    });
                  }, 300);
                } else {
                  showToast('ℹ️ Agent已连续自主续跑15轮，本轮到此为止——如需继续请再告诉我', 'info', 6000);
                }
              }
            }

            // —— 每次非 Agent 步骤的自由对话结束，若本轮有产出，把完成小结合并到上一条 AI 消息 ——
            if (!opts.agentStep && _stepProduced) {
              // ★修复#17：轻量采集"本轮产物被接受"信号（不触发分析——分析仍限 save/export/手动白名单）
              try {
                const _cm = {};
                const _allE = ((S.cardData && S.cardData.character_book) || {}).entries || [];
                _allE.forEach(function(e) { if (e && e.comment) _cm[String(e.comment)] = String(e.content || ''); });
                UserProfile.attachAcceptedContent(_cm, E._snapTabKey());
              } catch (_at2) { logWarn('collectAccepted.tail', _at2); }
              try {
                const _summary = E._buildLightweightCompletionSummary();
                if (_summary) {
                  const _lastIdx = curTabMessages.length - 1;
                  if (_lastIdx >= 0 && curTabMessages[_lastIdx] && curTabMessages[_lastIdx].role === 'assistant') {
                    // 合并到上一条 AI 消息（不追加独立气泡）
                    curTabMessages[_lastIdx].content = curTabMessages[_lastIdx].content + '\n\n' + _summary;
                    // 增量重绘该条消息的 DOM（找到对应节点重新渲染 section）
                    const _chatC = E.doc.getElementById('chatMessages');
                    if (_chatC) {
                      const _nodes = _chatC.querySelectorAll('.chat-msg[data-msg-index="' + _lastIdx + '"]');
                      if (_nodes.length > 0) {
                        const _node = _nodes[_nodes.length - 1];
                        const _bubble = _node.querySelector('.bubble');
                        if (_bubble) {
                          try {
                            const _secs = CwRender.parseSections(curTabMessages[_lastIdx].content);
                            // ★3.1.28：摘要合并增量重绘必须带上 reasoning（旧版漏传 → 思考行被空值覆盖消失）
                            const _sumReasoning = curTabMessages[_lastIdx].reasoning ||
                              (typeof _cwReasoningByMsg !== 'undefined' && _cwReasoningByMsg['m' + _lastIdx]) || '';
                            _bubble.innerHTML = renderMessageSections(_secs, _lastIdx, _sumReasoning);
                            bindSectionToggles(_bubble);
                          } catch (_rErr) { logWarn('rerenderSummary', _rErr); }
                        }
                      }
                    }
                  }
                }
              } catch (_sErr) { logWarn('lightSummary', _sErr); }
            }

            // ========== ★v192 回执化观察（ReAct）：只回传"下一步需要的"——失败明细优先 ==========
            // 旧版把 execNotes 全文 + 结构化卡片快照整段注入下一步任务指令——与历史里的 execnotes 块
            // 双份重复、卡片状态与 qcBlock 三份重复。v192 拆分：
            //   observation       = execNotes 全文（兜底/向后兼容，auto-fix 等机制不受影响）
            //   observationFailures = 失败/回滚/警告类 note + validateCardData 的 error 级问题
            //                        （★复查修复：校验告警通道不能随结构化快照一起消失——条目缺keys/
            //                          MVU不完整这类错误仍须反馈给下一步修正；buildAgentDirective 只注入这份精简回执）
            if (_agentCtl) {
              _agentCtl.observation = _execNotes.join('\n');
              const _obsFailNotes = _execNotes.filter(function(n) {
                return /^\s*(❌|⚠️|⛔|🚨)/.test(String(n));
              });
              // 校验错误级问题并入失败回执（最多5条，一行一条——状态/进度类信息 qcBlock 已覆盖，不重复）
              // ⚠️排除 NAME_EMPTY/DESC_EMPTY 等"创作进度类"错误：它们是计划后续步骤的正常待办
              //   （qcBlock 进度总览已呈现），每步都报会把 AI 从当前步骤拽去补世界观——破坏步骤边界
              try {
                const _valR = validateCardData(S.cardData);
                if (_valR && _valR.valid === false && _valR.issues) {
                  _valR.issues.filter(function(x) {
                    return x && x.level === 'error' && x.code !== 'NAME_EMPTY' && x.code !== 'DESC_EMPTY';
                  })
                    .slice(0, 5)
                    .forEach(function(x) { _obsFailNotes.push('🚨 卡片校验：' + x.msg); });
                }
              } catch (_vObsErr) { logWarn('obsValidate', _vObsErr); }
              _agentCtl.observationFailures = _obsFailNotes.join('\n');
            }

            // 检测AI发出的 <preview_statusbar> 命令（Agent模式：不限Tab）
            if (aiResponse && aiResponse.indexOf('<preview_statusbar>') >= 0) {
              try {
                E.addAssistantMsg('🎛️ 当前状态栏预览：\n```html\n' + MVU_STATUS_BAR_HTML + '\n```');
              } catch (_pvErr) {
                logWarn('statusbarPreview', _pvErr);
              }
            }

            // ========== 关闭队列模式，合并所有系统消息到一条回复 ==========
            // ⚠️ 队列模式收尾统一放 finally：此处只读取队列内容用于拼接，清空/复位由 finally 完成
            let rawContent = aiResponse;
            if (E._aiChatNotesQueue.length > 0) {
              rawContent = (rawContent || '') + '\n\n---\n' + E._aiChatNotesQueue.join('\n\n');
            }
            // 剥掉控制标记（<agent:next>/<agent:done>/<agent:skip>/<agent:continue>），聊天中不显示协议噪音
            rawContent = String(rawContent || '')
              .replace(/<agent:(?:next|done|skip|continue)>/gi, '')
              .replace(/\n{3,}/g, '\n\n')
              .trim();
            // ReAct观察入消息流：执行结果区块持久化（用户可见，下一轮AI也能从对话历史读取）
            // 用 ```execnotes 包裹，交由 renderMessageSections 渲染成"失败置顶"的可折叠卡片
            if (_execNotes.length > 0) {
              const _fail = _execNotes.filter(function(n) { return /^❌/.test(String(n)); });
              const _warn = _execNotes.filter(function(n) { return /^⚠️/.test(String(n)); });
              const _ok   = _execNotes.filter(function(n) { return /^✅/.test(String(n)); });
              const _other = _execNotes.filter(function(n) { return !/^(❌|⚠️|✅)/.test(String(n)); });
              let _block = '```execnotes\n【执行结果】\n';
              if (_fail.length > 0) {
                _block += '❌ 未生效/失败（' + _fail.length + ' 项）：\n' + _fail.map(function(n) { return '· ' + String(n).replace(/^(❌|⚠️)\s*/, ''); }).join('\n') + '\n\n';
              }
              if (_warn.length > 0) {
        _block += '⚠️ 已保存但需注意（' + _warn.length + ' 项）：\n' + _warn.map(function(n) { return '· ' + String(n).replace(/^⚠️\s*/, ''); }).join('\n') + '\n\n';
      }
      if (_other.length > 0) {
                _block += '· ' + _other.join('\n· ') + '\n\n';
              }
              if (_ok.length > 0) {
                _block += '✅ 已生效（' + _ok.length + ' 项）：\n' + _ok.map(function(n) { return '· ' + String(n).replace(/^✅\s*/, ''); }).join('\n') + '\n';
              }
              _block += '\n```';
              rawContent = (rawContent || '') + '\n\n' + _block;
            }

            // 1. 先存储到历史（Agent模式：单一会话数组）
            //    ⚠️必须先 push 再 appendMsg：appendMsg 用 getCurrentMessages().length-1 算消息索引，
            //    若先 append 再 push，DOM 上的 data-msg-index 会比实际数组索引小1，导致头像菜单撤回/重新生成定位错位
            // ★v308：消息落盘最后一道保底——rawContent 为空（AI 调用返回空但预览有内容）时，
            //   用 _streamSnap 恢复；再不行才显示占位（用户诉求：不管 AI 回复什么都要正常输出）
            const _aiMsgContent = (rawContent && rawContent.trim().length > 0) ? rawContent
              : ((_streamSnap && String(_streamSnap).trim().length > 0) ? String(_streamSnap).trim()
              : '（已应用修改）');
            // ★v319.9 快照索引对齐：回复期间插入过辅助消息时，AI 消息索引已后移
            try {
              const _aiIdxNow = curTabMessages.length;
              if (_snapStartIdx >= 0 && _aiIdxNow !== _snapStartIdx) {
                const _tabNow = E._snapTabKey();
                E.cardDataSnapshots[_tabNow] = E.cardDataSnapshots[_tabNow] || {};
                const _oldKey = E._snapshotKey(_tabNow, _snapStartIdx);
                const _newKey = E._snapshotKey(_tabNow, _aiIdxNow);
                const _preSnapRaw = await E._IDB.get(_oldKey);
                const _newExists = await E._IDB.get(_newKey);
                if (_preSnapRaw && !_newExists) {
                  const _copyOk = await E._IDB.set(_newKey, _preSnapRaw);
                  if (_copyOk) {
                    E.cardDataSnapshots[_tabNow][_aiIdxNow] = true;
                    delete E.cardDataSnapshots[_tabNow][_snapStartIdx];
                    await E._IDB.del(_oldKey);
                  }
                }
              }
            } catch (_snapAlignErr) {}
            // 记录本次 AI 消息的卡片变更摘要（供撤回/重做时作为反馈素材）
            try {
              E._msgChangeMap[curTabMessages.length] = _pendingChangeSummary || (_stepProduced ? '（已修改）' : null);
              // 每次写入也顺手做一次上限检查（clearSnapshotsAfter 只在撤回/重试时触发，纯生成场景会漏）
              const _mcWriteKeys = Object.keys(E._msgChangeMap).map(Number).sort(function(a, b) { return a - b; });
              if (_mcWriteKeys.length > 300) {
                for (let _i = 0; _i < _mcWriteKeys.length - 300; _i++) delete E._msgChangeMap[_mcWriteKeys[_i]];
              }
            } catch (_) {}
            // ★v317：reasoning 独立字段随消息持久化（deepseek-harness：reasoning 块随消息保存）
            const _aiMsg = {
              role: 'assistant',
              content: _aiMsgContent
            };
            if (_reasoningFinal && String(_reasoningFinal).trim()) _aiMsg.reasoning = String(_reasoningFinal).trim();
            curTabMessages.push(_aiMsg);
            // ★v317.12 预览延迟到最终消息渲染前移除：消除"回放完→预览消失→空白等待→最终渲染"断层，
            //   思考行 ok 折叠态持续呈现到最终消息无缝替换（用户："文字生成结束很久才折叠"）
            E.finishStreamPreview();
            // 2. 显示完整内容到对话框（合并后的一条消息），显式传入索引确保与数组对齐
            try {
              E.appendMsg('assistant', _aiMsgContent, curTabMessages.length - 1, _aiMsg.reasoning);
            } catch (e) {
              logWarn('appendMsg', e);
            }
            // ★3.1.28（Andy 二次反馈「显示思考内容打开没反应、思考完只剩正文」）：
            //   开关只控制显示，无法凭空生成思考。若本轮模型/中转站未返回 reasoning 通道，
            //   明确告知原因并落诊断，避免被误认为开关失效；每会话只提示一次，不打扰。
            try {
              if (S._cwShowReasoning && !String(_reasoningFinal || '').trim()) {
                try {
                  window.__cwReasoningDiag = window.__cwReasoningDiag || {};
                  window.__cwReasoningDiag.agentTurn = { at: Date.now(), toggle: true, finalChars: 0 };
                } catch (_rd2) {}
                if (!window.__cwReasoningHintShown) {
                  window.__cwReasoningHintShown = true;
                  showToast('本轮模型/中转站未返回思考内容（reasoning 通道为空）；「显示思考内容」只控制显示，无法凭空生成。若模型支持深度思考，可在「更多 → 导出诊断信息」中反馈排查。', 'info', 7000);
                }
              }
            } catch (_rhErr) {}
            // Agent 模式：渲染选项条（在消息落 DOM 之后）
            if (_agentOptionsParsed) {
              E._pendingAgentOptions = _agentOptionsParsed;
              try { E.renderAgentOptionsBar(_agentOptionsParsed); } catch (_eOpt) { logWarn('renderAgentOptionsBar', _eOpt); }
            }
            E.saveToStorage();
            E.updateProgress();
            E.updateQuickActions();
            E.updateCtxBar();
            E.renderPreview();
            scheduleCtxBarUpdate();
            // ========== ★v191 失败自动重试闭环（solo agent auto-fix loop）==========
            // 普通对话模式下本轮操作有"明确失败"（编辑回滚/未命中/语法问题等）→ 写卡器自动把失败
            // 明细作为修正指令回传 AI 再来一轮，最多 2 轮——像 Claude Code/Cursor 一样"工具报错
            // 立即回传修正"，不再等用户催。本轮 AI 消息（含 execnotes 失败块）已落对话流，重试轮可见。
            if (!opts.agentStep && !E._abortRequested && !_planAdoptedThisRound && !_continueMarked && !E.agentLoopActive) {
              const _fixFails = E._collectAutoFixFailures(_execNotes);
              // ★v233：操作块"格式不完整"也算失败——否则只会提示用户，AI 永远不会被要求修正
              if (_opDiagText) {
                _fixFails.unshift('🔧【操作块格式错误】' + _opDiagText +
                  '\n修正方法：每个操作块必须以**单独一行的 :::** 结束；动作只能是 upsert / update / delete / set / rename。' +
                  '请只重发格式正确的操作块，不要重复已成功的内容。');
              }
              if (_fixFails.length > 0) {
                if ((opts._fixRuns || 0) < 2) {
                  const _nextRuns = (opts._fixRuns || 0) + 1;
                  showToast('🔁 检测到 ' + _fixFails.length + ' 处操作失败——写卡器自动回传修正（第 ' + _nextRuns + '/2 轮）', 'info', 6000);
                  setTimeout(function() {
                    E.callAIChat({ _fixRuns: _nextRuns, _fixDirectives: _fixFails }).catch(function(err) {
                      logError('autoFixRetry', err);
                    });
                  }, 800);
                } else {
                  showToast('⚠️ 自动修正 2 轮后仍有失败——请回复"修复失败的改动"让 AI 继续，或手动处理（失败明细见上方执行结果）', 'warning', 9000);
                }
              }
            }
            // Agent步骤模式：返回步骤执行结果（produced/control）给 agentLoop；普通模式返回 null
            return _agentCtl;
          } catch (err) {
            if (window.__cwAbortRequested || !E._sessionAlive) {
              // 用户主动中止：底层请求已被真中断，这不是错误——静默收尾（setEnabled(true) 由 finally 负责）
              E.removeTyping();
              if (E._sessionAlive) showToast('⏹ 已停止生成，本次结果未写入卡片', 'info', 4000);
              E._aiChatQueueMode = false;
              E._aiChatNotesQueue = [];
            } else {
              // 严重错误：AI 调用/响应解析/合并失败。控制台留完整错误栈（带 scope），对话内给用户可读提示
              logError('callAIChat', err);
              E.removeTyping();
              // ⚠️修复：关闭队列模式并清空队列，否则 addAssistantMsg 会把错误消息压进队列，
              // 随后 finally 的 _aiChatNotesQueue=[] 会直接丢弃，用户界面看不到任何错误提示
              E._aiChatQueueMode = false;
              E._aiChatNotesQueue = [];
              try {
                // ★修复（流式症状3-内容丢失）：报错时把本轮已流式渲染的内容附在错误消息后，
                //   而不是让用户看着刚生成的文字凭空消失（原实现预览 DOM 已被移除，只剩错误气泡）。
                const _snapMsg = (_streamSnap && _streamSnap.trim())
                  ? '\n\n━━━ 本次已生成的部分内容（未写入卡片，可选中复制保存）━━━\n' + _streamSnap.slice(0, 4000)
                  : '';
                // ★v229：错误不再是一串技术调用链——按类型给"一句话原因 + 可操作建议"，详情另存诊断
                const _cls = classifyError(err);
                reportError(err, 'callAIChat', { silent: true });
                E.addAssistantMsg('😞 ' + _cls.title + '\n\n' + _cls.message + (_cls.hint ? '\n\n💡 ' + _cls.hint : '') + _snapMsg);
              } catch (_e) {
                logWarn("callAIChat", _e);
                // ↓ 新增：连 addAssistantMsg 都失败，直接 toast 保证用户能看见
                try {
                  const _cls2 = classifyError(err);
                  showToast(_cls2.message + (_cls2.hint ? ('\n' + _cls2.hint) : ''), 'error', 8000, { detail: _cls2.detail });
                } catch (_) {}
              }
              try {
                E.setEnabled(true);
              } catch (e) { logWarn("callAIChat", e); }
              // ★v216 修复（用户实报"Agent停不下来，连续弹错误气泡"）：
              //   agentStep 模式下，严重错误（超时/网络失败/模型未连接）应立即停止 Agent Loop，
              //   而不是返回 undefined 让循环把超时当"无产出"计入失败计数、继续下一步 →
              //   连续超时弹 N 个"出错了"气泡，直到连续两步无产出才停（实测 #10/#11 连续超时）。
              //   修复：返回 control:'stop'，agentLoop 检测到后立即 break。
              if (opts && opts.agentStep) {
                _agentCtl = { produced: false, control: 'stop', observation: classifyError(err).message };
              }
            }
            // ★修复（BUG-2）：catch 末尾必须把 _agentCtl 返回给 agentLoop——原代码 catch 块后无 return，
            //   即使变量可见（作用域修复），control:'stop' 也传不出去（函数在 finally 后隐式返回 undefined），
            //   v216「Agent 出错即停」依然失效。此处显式 return（finally 仍会先执行，行为不变）。
            return _agentCtl;
          } finally {
            E._abortRequested = false;
            try { window.__cwAbortRequested = false; } catch (_abF) {}
            try { if (E._cwAbortWatchdog) { clearTimeout(E._cwAbortWatchdog); E._cwAbortWatchdog = 0; } } catch (_wdF) {}
            // ★v203 #8 RunningStatus：生成结束清除状态
            _hSetRunningStatus('');
            try {
              const _rsEl = document.getElementById('cwRunningStatus');
              if (_rsEl) _rsEl.classList.remove('show');
            } catch (_) {}
            // ⚠️修复：队列模式收尾统一放 finally，任何异常路径都不会残留 _aiChatQueueMode=true 或队列数据
            E._aiChatQueueMode = false;
            E._aiChatNotesQueue = [];
            E.setGenerating(false);
            // 关闭后仍在收尾的旧生成一旦退出，解除“禁止重开”锁。
            try {
              if (!E._isEditorSessionLive()) {
                window.__cwBackgroundGeneration = false;
              }
            } catch (_bgDone) {}
            try {
              E.setEnabled(true);
            } catch (e) { logWarn("callAIChat", e); }
            // 摩擦主动提示：每轮对话结束后检查一次（带冷却，不打扰）
            try { E.maybeShowFrictionTip(); } catch (_) {}
            // ★v202 TurnProcess + Stats + todo：本轮结束，更新 UI
            try {
              const _tpResult = _hTurnEnd();
              _hStatsTurnEnd();
              // ★v206 事件总线：回合结束（携带 steps/stats 摘要，供统计/回溯订阅）
              _cwEvents.emit('writer/turn-end', {
                at: Date.now(),
                steps: _tpResult ? _tpResult.steps : [],
                stats: _tpResult ? _tpResult.stats : null
              });
              _updateStatsPills();
              _renderTodoBar();
              // ★v202 TurnProcess：把流程可视化注入最后一条 assistant 消息
              if (_tpResult && _tpResult.steps && _tpResult.steps.length > 0) {
                try {
                  const _chatMsgs = E.doc.getElementById('chatMessages');
                  if (_chatMsgs) {
                    const _assistantMsgs = _chatMsgs.querySelectorAll('.chat-msg.assistant');
                    if (_assistantMsgs.length > 0) {
                      const _lastMsg = _assistantMsgs[_assistantMsgs.length - 1];
                      const _bubble = _lastMsg.querySelector('.bubble');
                      // ★防重复注入：最后一条消息已有 turn-process 则跳过（生成失败时可能复用上一轮消息）
                      if (_bubble && !_bubble.querySelector('.turn-process')) {
                        const _tpDiv = E.doc.createElement('div');
                        _tpDiv.innerHTML = _renderTurnProcess(_tpResult);
                        const _tpEl = _tpDiv.firstElementChild;
                        if (_tpEl) _bubble.appendChild(_tpEl);
                      }
                    }
                  }
                } catch (_tpInjectErr) { logWarn('turnProcess inject', _tpInjectErr); }
              }
              // ★v203 #5 turnUsage：记录本轮用量
              try {
                _hRecordTurnUsage({
                  turn: _HARNESS_STATE.turnUsage.length + 1,
                  inputTokens: _HARNESS_STATE.stats.inputTokens || 0,
                  outputTokens: _HARNESS_STATE.stats.tokens || 0,
                  reasoningTokens: _HARNESS_STATE.stats.reasoningTokens || 0,
                  durationMs: _HARNESS_STATE.stats.durationMs || 0,
                  opCount: _HARNESS_STATE.stats.opCount || 0,
                  at: Date.now()
                });
              } catch (_tuErr) { logWarn('turnUsage', _tuErr); }
              // ★v203 #3 workspace-changes + #1 ask-user + #5 turn-usage：注入最后一条消息
              try {
                const _chatMsgs2 = E.doc.getElementById('chatMessages');
                if (_chatMsgs2) {
                  const _asstMsgs2 = _chatMsgs2.querySelectorAll('.chat-msg.assistant');
                  if (_asstMsgs2.length > 0) {
                    const _lastMsg2 = _asstMsgs2[_asstMsgs2.length - 1];
                    const _bubble2 = _lastMsg2.querySelector('.bubble');
                    if (_bubble2) {
                      // workspace-changes
                      if (_HARNESS_STATE.workspaceChanges.changes.length && !_bubble2.querySelector('.workspace-changes')) {
                        const _wcDiv = E.doc.createElement('div');
                        _wcDiv.innerHTML = _renderChanges(_HARNESS_STATE.workspaceChanges.changes);
                        if (_wcDiv.firstElementChild) _bubble2.appendChild(_wcDiv.firstElementChild);
                      }
                      // ★v203 修复：注入后清空，防止下一轮重复注入
                      _HARNESS_STATE.workspaceChanges.changes = [];
                      _HARNESS_STATE.workspaceChanges.before = null;
                      // ask-user card
                      if (_HARNESS_STATE.askUser.pending.length && !_bubble2.querySelector('.ask-user-card')) {
                        const _auDiv = E.doc.createElement('div');
                        _auDiv.innerHTML = _renderAskUserCard(_HARNESS_STATE.askUser.pending);
                        if (_auDiv.firstElementChild) _bubble2.appendChild(_auDiv.firstElementChild);
                      }
                      // ★v207 plan-mode：计划卡注入（pending 状态才注入；批准/取消后卡片保持已答样式）
                      if (_HARNESS_STATE.plan.pending && _HARNESS_STATE.plan.status === 'pending' && !_bubble2.querySelector('.plan-card')) {
                        const _plDiv = E.doc.createElement('div');
                        _plDiv.innerHTML = _renderPlanCard(_HARNESS_STATE.plan.pending);
                        if (_plDiv.firstElementChild) _bubble2.appendChild(_plDiv.firstElementChild);
                      }
                      // turn-usage panel
                      if (_HARNESS_STATE.turnUsage.length && !_bubble2.querySelector('.turn-usage-panel')) {
                        const _tupDiv = E.doc.createElement('div');
                        _tupDiv.innerHTML = _renderTurnUsagePanel();
                        if (_tupDiv.firstElementChild) _bubble2.appendChild(_tupDiv.firstElementChild);
                      }
                    }
                  }
                }
              } catch (_v203InjectErr) { logWarn('v203 inject', _v203InjectErr); }
              // ★v203 #4 turn-navigator：更新聊天区侧边导航
              try {
                const _tnContainer = E.doc.getElementById('turnNavigator');
                if (_tnContainer) _tnContainer.innerHTML = _renderTurnNavigator();
              } catch (_tnErr) { logWarn('turnNavigator', _tnErr); }
              // ★v319.0 用户要求：以后不再显示会话标题（"没什么用"）——自动生成块已整体移除
            } catch (_v202EndErr) { logWarn('v202 turnEnd', _v202EndErr); }
            // ★ 修复：AI 对话结束后不再触发写作偏好分析——只在「写入酒馆」/「导出JSON」/「我的习惯→立即分析」时触发
          }
        };
}

export async function run(E) {

}
