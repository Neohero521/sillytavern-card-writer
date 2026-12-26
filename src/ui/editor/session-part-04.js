import { _sanitizeUntrustedObject } from '../../core/errors.js';
import { S } from '../../core/state.js';
import { logError, logWarn, showToast } from '../../core/toast.js';
import { _findLatestCompactMarkerIndex, _hLoadCompaction } from '../../harness/compact.js';
import { _hSessionFingerprint } from '../../harness/navigator.js';
import { _cwMountGlobal } from '../../harness/render.js';
import { _HARNESS_STATE } from '../../harness/state.js';
import { _STORE_FORMAT_VERSION } from '../../harness/store.js';
import { _dedupeMvuSchemaScripts, normalizeMvuSchemaSource } from '../../mvu/initvar.js';
import { generateStatusPlaceholder, generateVarListContent, generateVarOutputEmphasis, generateVarOutputFormat, normalizeVarListContent } from '../../mvu/varlist.js';
import { UserProfile } from '../../profile/user-profile.js';
import { cpSectionStates, scheduleCtxBarUpdate } from '../../render/preview.js';
import { _shimStatusBarHtml } from '../../st/tavern-regex.js';
import { convertAvatarToPngStrict } from '../../st/tavern-write.js';
import { getEntryTemplate } from '../../worldbook/infer.js';
import { _entryCommentCore, _isInitVarComment, normalizeMvuEntryComment } from '../../worldbook/names.js';
import { normalizeWorldInfoJSON } from '../../worldbook/normalize.js';
import { normalizeRegexScripts } from '../../worldbook/regex.js';
export function defs(E) {
  E.handleImportFile = async function handleImportFile(file) {
          const reader = new FileReader();
          reader.onload = async function(e) {
            try {
              const arrBuf = e.target.result;
              // ★先缓存模态 DOM 引用：importCardData 内部会 renderChatUI() 重渲染，
              //   可能移除模态节点，后续 getElementById 会返回 null（曾报 Cannot set properties of null）
              const _ta = E.doc.getElementById('importTextarea');
              const _info = E.doc.getElementById('importFileInfo');
              const _m = E.doc.getElementById('importModal');
              // 尝试 PNG 角色卡解析（含卡数据的 PNG）
              const pngCard = E.parsePngCharacterCard(arrBuf);
              if (pngCard) {
                await E.importCardData(pngCard);
                if (_info) {
                  _info.style.display = 'block';
                  const name = (pngCard.data && pngCard.data.name) || pngCard.name || '未知';
                  _info.textContent = '✅ 已识别 PNG 角色卡: ' + name + ' (' + file.name + ')';
                }
                if (_ta) _ta.value = '';
                // 关闭导入模态（用缓存的引用，可能已被 renderChatUI 移除——null 保护）
                try {
                  if (_m) _m.remove();
                } catch (_mErr) {}
                return;
              }
              // 普通 JSON 文本
              const text = new TextDecoder('utf-8').decode(arrBuf);
              const data = JSON.parse(text);
              if (_info) {
                _info.style.display = 'block';
                const name = (data.data && data.data.name) || data.name || '未知';
                _info.textContent = '✅ 已加载: ' + name + ' (' + file.name + ')';
              }
              if (_ta) _ta.value = text;
            } catch (err) {
              showToast('文件解析失败: ' + err.message, 'error');
            }
          };
          reader.onerror = function() {
            showToast('文件读取失败', 'error');
          };
          reader.readAsArrayBuffer(file);
        };
  E.importCardData = async function importCardData(data) {
          let _beforeImportCard = null;
          let _beforeImportMessages = null;
          try {
            _beforeImportCard = JSON.parse(JSON.stringify(S.cardData));
            _beforeImportMessages = JSON.parse(JSON.stringify(E.getCurrentMessages() || []));
          } catch (_importBackupErr) {}
          try {
            return await E._importCardDataImpl(data);
          } catch (_importErr) {
            logError('importCardData', _importErr);
            // 导入途中任何异常都恢复调用前的内存状态；磁盘还有 :prev 备份作为第二道保险。
            if (_beforeImportCard && typeof _beforeImportCard === 'object') {
              try {
                for (const _ik in S.cardData) { if (Object.prototype.hasOwnProperty.call(S.cardData, _ik)) delete S.cardData[_ik]; }
                Object.assign(S.cardData, _beforeImportCard);
              } catch (_restoreCardErr) {}
            }
            if (Array.isArray(_beforeImportMessages)) {
              try { E.setCurrentMessages(_beforeImportMessages); } catch (_restoreMsgErr) {}
            }
            try { E.rerenderChatMessages(); } catch (_restoreUiErr) {}
            try { E.saveToStorage(); } catch (_restoreSaveErr) {}
            showToast('导入失败，已恢复导入前的卡片与对话：' + (_importErr && _importErr.message || '未知错误'), 'error', 9000);
            return false;
          }
        };
  E._importCardDataImpl = async function _importCardDataImpl(data) {
          const rawData = _sanitizeUntrustedObject(data);
          const cd = rawData && (rawData.data || rawData);
          if (!cd || typeof cd !== 'object') {
            showToast('无效的角色卡格式', 'error');
            return;
          }
          const _importedName = String(cd.name || '').trim();
          // v328.7：上一会话备份直接写 IndexedDB，禁止再把完整旧卡复制到 localStorage。
          // 3MB 角色卡曾在这一步被复制成第二份 local 数据，直接触发 QuotaExceededError。
          // ★v315：导入前先清旧存档（local 主键 + 旧版key + IDB指针 + 扩展存储）——"先清后写"
          //   用户实况：导入前上一张卡存档还在（「恢复上次进度」按钮在），若新卡较大导致 saveToStorage
          //   覆盖失败（local 超限且扩展存储不可用），旧存档残留 → 刷新/重开/点恢复会回到上一张卡内容。
          //   先清旧档再写新档，从根上杜绝"旧卡残留恢复"。
          if (!(await E.clearStorage())) return false;
          try {
            E.pendingChatFiles = [];
            E.pendingChatImage = '';
            E.lastUserInput = '';
            try { window.__cwLastPromptTokens = 0; window.__cwLastPromptAt = 0; } catch (_lpImpResetErr) {}
            try { window.__cwLastPromptTokens = 0; window.__cwLastPromptAt = 0; } catch (_lpResetErr) {}
            E._inputHistory = [];
            E._histIdx = -1;
            E._histDraft = '';
          } catch (_importComposerResetErr) {}
          S.cardData.name = cd.name || '';
          S.cardData.description = cd.description || '';
          // ★封面导入：JSON/PNG 角色卡自带 avatar（dataURL base64 校验，防脏数据），异步自动转为 PNG 格式
          // ★v186：改用严格版转换——webp 等酒馆不支持的格式转换失败时清回 'none'（不留存根导致写入酒馆整卡失败）
          const _pendingImportAvatar = (cd.avatar && /^data:image\/(?:png|jpe?g|gif|webp);base64,[A-Za-z0-9+/=]+$/.test(String(cd.avatar))) ? String(cd.avatar) : 'none';
          S.cardData.avatar = _pendingImportAvatar;
          S.cardData.personality = cd.personality || '';
          S.cardData.scenario = cd.scenario || '';
          S.cardData.first_mes = cd.first_mes || '';
          S.cardData.mes_example = cd.mes_example || '';
          S.cardData.creator_notes = cd.creator_notes || (rawData.creatorcomment !== undefined ? rawData.creatorcomment : '');
          S.cardData.system_prompt = cd.system_prompt || '';
          S.cardData.creator = cd.creator || '我的写卡器';
          S.cardData.character_version = cd.character_version !== undefined ? cd.character_version : '';
          S.cardData.alternate_greetings = cd.alternate_greetings || [];
          let _incomingExtensions = {};
          try {
            _incomingExtensions = (cd.extensions && typeof cd.extensions === 'object') ? JSON.parse(JSON.stringify(cd.extensions)) : {};
          } catch (_extCloneErr) { _incomingExtensions = {}; }
          // 保留第三方扩展的未知字段，只覆盖写卡器负责规范化的字段。
          S.cardData.extensions = Object.assign({}, _incomingExtensions, {
            talkativeness: '0.5',
            fav: false,
            world: cd.extensions && cd.extensions.world ? cd.extensions.world : '',
            depth_prompt: cd.extensions && cd.extensions.depth_prompt ? cd.extensions.depth_prompt : {
              prompt: '',
              depth: 0,
              role: 'system'
            },
            regex_scripts: normalizeRegexScripts(cd.extensions && cd.extensions.regex_scripts),
            'xiaobaix-template': cd.extensions && cd.extensions['xiaobaix-template'] ? cd.extensions['xiaobaix-template'] : {
              enabled: false,
              template: '',
              customRegex: '',
              disableParsers: false,
              skipFirstMessage: false,
              recentMessageCount: 0,
              limitToRecentMessages: false
            },
            tavern_helper: (cd.extensions && cd.extensions.tavern_helper) ?
              {
                scripts: (cd.extensions.tavern_helper.scripts || []),
                variables: (cd.extensions.tavern_helper.variables || {})
              } :
              {
                scripts: [],
                variables: {}
              }
          });
          S.cardData.group_only_greetings = cd.group_only_greetings || [];
          // CCv3 新字段：导入时一并读取（nickname/多语言注释/来源/时间戳），保证导入→编辑→导出不丢失
          S.cardData.nickname = cd.nickname || '';
          S.cardData.creator_notes_multilingual = (cd.creator_notes_multilingual && typeof cd.creator_notes_multilingual === 'object' && !Array.isArray(cd.creator_notes_multilingual)) ?
            cd.creator_notes_multilingual : {};
          S.cardData.source = Array.isArray(cd.source) ? cd.source : [];
          S.cardData.creation_date = (typeof cd.creation_date === 'number') ? cd.creation_date :
            ((rawData && typeof rawData.creation_date === 'number') ? rawData.creation_date : 0);
          S.cardData.modification_date = (typeof cd.modification_date === 'number') ? cd.modification_date :
            ((rawData && typeof rawData.modification_date === 'number') ? rawData.modification_date : 0);

          // 导入时无论原卡是否含 character_book 都重置，避免残留旧卡条目
          S.cardData.character_book = {
            entries: []
          };
          // ⚠️完善：兼容 ST 独立世界书 JSON 导入（官方"世界书导入/导出"格式，顶层 entries 对象/数组，无 data/character_book）
          // 归一化后转成 character_book，复用下方同一套条目规范化逻辑；顶层元数据一并保留
          if (!cd.character_book && cd.entries && (Array.isArray(cd.entries) || (typeof cd.entries === 'object' && cd.entries !== null))) {
            const _wiPartial = { entries: cd.entries };
            try { normalizeWorldInfoJSON(_wiPartial); } catch (_eWi) {}
            if (Array.isArray(_wiPartial.entries)) {
              const _wiName = (typeof cd.name === 'string' && cd.name) ? cd.name : (S.cardData.name || '世界书');
              cd.character_book = {
                name: _wiName,
                entries: _wiPartial.entries
              };
              if (typeof cd.description === 'string' && cd.description) cd.character_book.description = cd.description;
              if (typeof cd.scan_depth === 'number' && !isNaN(cd.scan_depth)) cd.character_book.scan_depth = cd.scan_depth;
              if (typeof cd.token_budget === 'number' && !isNaN(cd.token_budget)) cd.character_book.token_budget = cd.token_budget;
              if (typeof cd.recursive_scanning === 'boolean') cd.character_book.recursive_scanning = cd.recursive_scanning;
            }
          }
          // ⚠️完善：保留 Lorebook 顶层元数据（description/scan_depth/token_budget/recursive_scanning）
          // 与 buildExportCard 导出逻辑闭环：有明确值才写，无值时省略（ST 按全局设置处理）
          if (cd.character_book && typeof cd.character_book === 'object') {
            if (typeof cd.character_book.description === 'string' && cd.character_book.description) S.cardData.character_book.description = cd.character_book.description;
            if (typeof cd.character_book.scan_depth === 'number' && !isNaN(cd.character_book.scan_depth)) S.cardData.character_book.scan_depth = cd.character_book.scan_depth;
            if (typeof cd.character_book.token_budget === 'number' && !isNaN(cd.character_book.token_budget)) S.cardData.character_book.token_budget = cd.character_book.token_budget;
            if (typeof cd.character_book.recursive_scanning === 'boolean') S.cardData.character_book.recursive_scanning = cd.character_book.recursive_scanning;
          }
          if (cd.character_book) {
            // ⚠️修复：ST 独立世界书导出格式里 entries 可能是对象（{"0":{...},"1":{...}}）而非数组，
            // 直接 .map 会抛 TypeError。先归一化成数组，再做下方条目规范化。
            try {
              if (cd.character_book.entries && !Array.isArray(cd.character_book.entries) && typeof cd.character_book.entries === 'object') {
                normalizeWorldInfoJSON({ character_book: cd.character_book });
              }
            } catch (_normErr) { logWarn('import.normalize', _normErr); }
            const _rawBookEntries = Array.isArray(cd.character_book.entries) ? cd.character_book.entries : [];
            S.cardData.character_book = {
              entries: _rawBookEntries.map(function(e, i) {
                // 通过模板获取默认值（支持 MVU [InitVar] 等前缀）
                const comment = e.comment || '';
                const tmpl = getEntryTemplate(comment);
                const defaultPos = tmpl ? tmpl.position : 4;
                const defaultDepth = tmpl ? tmpl.depth : 4;
                const defaultOrder = tmpl ? tmpl.order : 100;
                const defaultEnabled = tmpl && tmpl.enabled !== undefined ? tmpl.enabled : true;
                // [InitVar] 条目 enabled=false（MVU 只读取禁用的 initvar 条目进行初始化）
                const isInitVar = _isInitVarComment(comment, e.content);
                const isVarList = (_entryCommentCore(comment) === '变量当前状态' || _entryCommentCore(comment) === '变量列表');
                const enabledVal = isInitVar ? false : (e.enabled !== undefined ? e.enabled : defaultEnabled);
                const ext = e.extensions || {};
                return {
                  comment: comment,
                  content: isVarList ? normalizeVarListContent(e.content || '') : (e.content || ''),
                  keys: e.keys || [],
                  secondary_keys: e.secondary_keys || (tmpl && tmpl.secondary_keys) || [],
                  constant: e.constant !== undefined ? e.constant : (tmpl ? tmpl.constant : false),
                  selective: e.selective !== undefined ? e.selective : (tmpl ? tmpl.selective : true),
                  insertion_order: e.insertion_order || e.order || (ext.order !== undefined ? ext.order : 0) || defaultOrder,
                  enabled: enabledVal,
                  use_regex: e.use_regex !== undefined ? e.use_regex : true,
                  position: ext.position !== undefined ? ext.position : defaultPos,
                  extensions: {
                    position: ext.position !== undefined ? ext.position : defaultPos,
                    // ★3.1.65：导入时保留 extensions.order（此前白名单漏了这一项，导致只把顺序
                    //   存在 extensions 的卡导入后 order 全塌成默认 100）
                    order: ext.order !== undefined ? ext.order : (e.order !== undefined ? e.order : (e.insertion_order !== undefined ? e.insertion_order : defaultOrder)),
                    depth: ext.depth !== undefined ? ext.depth : defaultDepth,
                    role: ext.role !== undefined ? ext.role : 0,
                    probability: ext.probability !== undefined ? ext.probability : (tmpl ? tmpl.probability : 100),
                    useProbability: ext.useProbability !== undefined ? ext.useProbability : (ext.use_probability !== undefined ? ext.use_probability : (tmpl ? tmpl.useProbability : false)),
                    selectiveLogic: ext.selectiveLogic !== undefined ? ext.selectiveLogic : (tmpl ? tmpl.selectiveLogic : 0),
                    group: ext.group || (tmpl ? tmpl.group : '') || '',
                    group_weight: ext.group_weight !== undefined ? ext.group_weight : (ext.groupWeight !== undefined ? ext.groupWeight : 100),
                    prevent_recursion: ext.prevent_recursion !== undefined ? ext.prevent_recursion : (tmpl ? tmpl.prevent_recursion : false),
                    exclude_recursion: ext.exclude_recursion !== undefined ? ext.exclude_recursion : (tmpl ? tmpl.exclude_recursion : false),
                    delay_until_recursion: ext.delay_until_recursion !== undefined ? ext.delay_until_recursion : (tmpl ? tmpl.delay_until_recursion : false),
                    /* 改进T：保留原值 */
                    use_group_scoring: ext.use_group_scoring !== undefined ? ext.use_group_scoring : false,
                    vectorized: ext.vectorized !== undefined ? ext.vectorized : false,
                    group_override: ext.group_override !== undefined ? !!ext.group_override : false,
                    sticky: ext.sticky !== undefined && ext.sticky !== null ? ext.sticky : null,
                    cooldown: ext.cooldown !== undefined && ext.cooldown !== null ? ext.cooldown : null,
                    delay: ext.delay !== undefined && ext.delay !== null ? ext.delay : null,
                    scan_depth: ext.scan_depth !== undefined ? ext.scan_depth : (tmpl ? tmpl.scan_depth : null),
                    match_whole_words: ext.match_whole_words !== undefined ? ext.match_whole_words : null,
                    case_sensitive: ext.case_sensitive !== undefined ? ext.case_sensitive : null,
                    automation_id: ext.automation_id || '',
                    display_index: ext.display_index !== undefined ? ext.display_index : i,
                    outlet_name: ext.outlet_name || '',
                    triggers: ext.triggers || [],
                    ignore_budget: ext.ignore_budget !== undefined ? ext.ignore_budget : false,
                    character_filter: ext.character_filter !== undefined ? ext.character_filter : null,
                    addMemo: ext.addMemo !== undefined ? !!ext.addMemo : false,
                    match_persona_description: ext.match_persona_description !== undefined ? ext.match_persona_description : false,
                    match_character_description: ext.match_character_description !== undefined ? ext.match_character_description : false,
                    match_character_personality: ext.match_character_personality !== undefined ? ext.match_character_personality : false,
                    match_character_depth_prompt: ext.match_character_depth_prompt !== undefined ? ext.match_character_depth_prompt : false,
                    match_scenario: ext.match_scenario !== undefined ? ext.match_scenario : false,
                    match_creator_notes: ext.match_creator_notes !== undefined ? ext.match_creator_notes : false
                  }
                };
              })
            };
          }

          E.cardGenerated = !!(S.cardData.name && (S.cardData.description || (S.cardData.character_book.entries && S.cardData.character_book.entries.length > 0)));
          E.progress = E.calcProgress();
          // ========== Agent模式：导入角色卡时重置唯一会话聊天记录（回到全新起始状态） ==========
          E.chatSessions.card.messages = [];
          E.chatSessions.mvu.messages = [];
          E.chatSessions.frontend.messages = [];
          E.cardMessages = E.chatSessions.card.messages;
          E.mvuMessages = E.chatSessions.mvu.messages;
          E.frontendMessages = E.chatSessions.frontend.messages;
          // 同步到全局 messages 别名（向后兼容）
          E.messages = [];
          // Agent模式：activeTab 恒为 'card'，无需切回；导入新卡时作废旧Agent计划
          E.agentPlan = null;
          E.setAgentLoop(false);
          E.agentConsecutiveFailures = 0;
          E.agentLastObservation = '';
          // ★v319.1 导入老卡时把 5/6/7 条固定模板刷成最新版（变量块位置/占位符顺序/新规则）
          try { E.healMvuOutputTemplates(); } catch (_healImpE) {}
          E.renderChatUI();
          E.applyFontScale(E._appFontScale);
          const entriesLen = (S.cardData.character_book && S.cardData.character_book.entries) ? S.cardData.character_book.entries.length : 0;
          const greeting = '你好！已成功导入角色卡「' + (S.cardData.name || '未命名') + '」🎭\n\n' +
            '卡片数据：描述 ' + (S.cardData.description || '').length + ' 字、开场白 ' + (S.cardData.first_mes || '').length + ' 字、世界书 ' + entriesLen + ' 条\n\n' +
            '**我已读取了角色卡的全部内容（含MVU资产/正则脚本），可以直接进行增/删/改操作：**\n' +
            '• 想修改某个字段？直接说"把名字改成XXX"或"修改世界观描述"\n' +
            '• 想添加世界书条目？说"添加一个XX的条目"\n' +
            '• 想修改条目？说"把XX改成XXX"或"修改XXX条目"\n' +
            '• 想删除条目？说"删掉XXX条目"\n' +
            '• 想做变量系统/状态栏/前端界面？直接描述需求即可，无需切换任何界面\n\n' +
            '请告诉我你想做什么！';
          E.addAssistantMsg(greeting);
          // ★v224 全链路审计：导入即存量自愈（只修不增，不注入固定资产/不派生条目——避免普通卡被 MVU 化）：
          //   · 开场白/备用开场白 <story> 错误包裹解包（Fix-14 存量段在 ensureFixedMvuAssetsInCardData，导入不触发）
          //   · 正则2 findRegex 纠偏（窄版漏 JSONPatch|initvar）
          //   · 坏 zod schema 副本清理（id≠mvu-schema 且含 registerMvuSchema/mvu_zod/mvu_schema）
          //   · MVU 条目名归一化 + 模板 meta 强制（违规前缀 ⟦MVU·xxx⟧ 等）
          //   · 状态栏 mvu-status-bar 补 waitUntil 兼容兜底（Fix-12 只在保存时注入，导入的旧卡直接导出会报错）
          try {
            if (typeof _shimStatusBarHtml === 'function') {
              const _rx = S.cardData.extensions && Array.isArray(S.cardData.extensions.regex_scripts) ? S.cardData.extensions.regex_scripts : [];
              for (let _ri = 0; _ri < _rx.length; _ri++) {
                const _r = _rx[_ri];
                if (!_r) continue;
                if (_r.id === '5bb4b588-23ca-4564-8df5-882104eff764') {
                  const _rf = _r.findRegex || _r.find_regex || '';
                  if (_rf.indexOf('JSONPatch') < 0 || _rf.indexOf('initvar') < 0) {
                    const _f2 = '/<(UpdateVariable|JSONPatch|initvar)>[\\s\\S]*?<\\/\\1>/gm';
                    if (_r.findRegex !== undefined) _r.findRegex = _f2;
                    if (_r.find_regex !== undefined) _r.find_regex = _f2;
                  }
                }
                if (_r.id === 'mvu-status-bar' && typeof _r.replaceString === 'string') {
                  const _sh = _shimStatusBarHtml(_r.replaceString);
                  if (_sh !== _r.replaceString) _r.replaceString = _sh;
                }
              }
            }
            const _th = S.cardData.extensions && S.cardData.extensions.tavern_helper && Array.isArray(S.cardData.extensions.tavern_helper.scripts) ?
              S.cardData.extensions.tavern_helper.scripts : [];
            // ★v294：外部导入卡的"变量结构"脚本 id 归一化——MVU runtime 只认 id='mvu-schema'
            //   （写卡器生成路径 Fix-10 同语义）。外部酒馆卡脚本 id 是随机 UUID/时间戳，不归一化会导致：
            //   ① 该脚本被下方"坏 zod schema 副本清理"误删（清理判据只看 id≠mvu-schema + 内容关键字，
            //     而"变量结构"内容必然含 registerMvuSchema——这是协议要求，不是坏副本）；
            //   ② 即使保留，酒馆 MVU runtime 按 id 加载不到 schema，变量系统不生效（用户实况"变量结构不见了"）。
            //   归一化只改 id/名、完整保留内容（保护外部卡定制的 zod：takeRight/enum/intersection 等高级特性）。
            if (_th.length) {
              const _hasMvuSchemaId = _th.some(function(_s) { return _s && _s.id === 'mvu-schema'; });
              if (!_hasMvuSchemaId) {
                for (let _si2 = 0; _si2 < _th.length; _si2++) {
                  const _s2 = _th[_si2];
                  if (!_s2) continue;
                  const _sc2 = String(_s2.content || '');
                  const _isSchemaScript = (String(_s2.name || '').indexOf('变量结构') >= 0) ||
                    (_sc2.indexOf('registerMvuSchema') >= 0) || (_sc2.indexOf('z.object') >= 0);
                  if (_isSchemaScript) {
                    _s2.id = 'mvu-schema';
                    if (!_s2.name || String(_s2.name).indexOf('变量结构') < 0) _s2.name = '变量结构';
                    break; // 只归一化第一个 schema 脚本
                  }
                }
              }
            }
            for (let _si = _th.length - 1; _si >= 0; _si--) {
              const _s = _th[_si];
              if (!_s || _s.id === 'mvu-schema') continue;
              if ((_s.name || '').indexOf('变量结构') >= 0) continue;   // ★v294 name 合法 → 保护（双保险）
              const _sc = String(_s.content || '');
              if (_sc.indexOf('registerMvuSchema') >= 0 || _sc.indexOf('mvu_zod') >= 0 || _sc.indexOf('mvu_schema') >= 0) {
                _th.splice(_si, 1);
              }
            }
            const _fmRaw = String(S.cardData.first_mes || '');
            const _fmMatch = _fmRaw.match(/^\s*<(story|diary|letter|log|note|paper|message)[^>]*>([\s\S]*?)<\/\1>\s*$/i);
            if (_fmMatch) S.cardData.first_mes = _fmMatch[2].trim();
            if (Array.isArray(S.cardData.alternate_greetings)) {
              for (let _gi = 0; _gi < S.cardData.alternate_greetings.length; _gi++) {
                if (typeof S.cardData.alternate_greetings[_gi] === 'string') {
                  const _agm = S.cardData.alternate_greetings[_gi].match(/^\s*<(story|diary|letter|log|note|paper|message)[^>]*>([\s\S]*?)<\/\1>\s*$/i);
                  if (_agm) S.cardData.alternate_greetings[_gi] = _agm[2].trim();
                }
              }
            }
            if (S.cardData.character_book && Array.isArray(S.cardData.character_book.entries)) {
              for (let _ei = 0; _ei < S.cardData.character_book.entries.length; _ei++) {
                const _en = S.cardData.character_book.entries[_ei];
                if (!_en || !_en.comment) continue;
                const _nn = normalizeMvuEntryComment(_en.comment);
                if (_nn !== _en.comment) {
                  const _tp = getEntryTemplate(_nn);
                  _en.comment = _nn;
                  if (_tp) {
                    _en.selective = _tp.selective;
                    _en.constant = _tp.constant;
                    _en.insertion_order = _tp.order;
                    _en.keys = [];
                    _en.secondary_keys = [];
                    if (_tp.enabled !== undefined) _en.enabled = _tp.enabled;
                    _en.extensions = _en.extensions || {};
                    _en.extensions.position = _tp.position;
                    _en.extensions.depth = _tp.depth;
                    _en.extensions.order = _tp.order;
                  }
                }
              }
            }
          } catch (_rcErr) { logWarn('import.recover', _rcErr); }
          await E.saveToStorage();
          // 存档一致性校验放在新卡字段、条目、脚本全部就绪后再执行。
          try {
            let _savedRaw = localStorage.getItem(E.STORAGE_KEY) || '';
            if (!_savedRaw && localStorage.getItem(E._IDB_PTR_KEY)) {
              // 全量在 IndexedDB，localStorage 只留指针——这是正常保存状态。
            } else if (_savedRaw) {
              const _savedState = JSON.parse(_savedRaw);
              const _savedName = String((_savedState && _savedState.cardData && _savedState.cardData.name) || '').trim();
              if (_savedName !== _importedName) {
                showToast('⚠️ 导入已生效，但存档仍不是当前卡——请立即导出角色卡 JSON 备份', 'error', 9000);
              }
            } else {
              showToast('⚠️ 导入已生效，但完整存档未落盘——请立即导出角色卡 JSON 备份', 'error', 9000);
            }
          } catch (_importSaveCheck) { logWarn('import.saveCheck', _importSaveCheck); }
          // 封面转换移到完整卡落盘之后，避免异步回调在导入中途覆盖半成品状态。
          if (_pendingImportAvatar && _pendingImportAvatar !== 'none') {
            convertAvatarToPngStrict(_pendingImportAvatar).then(function(png) {
              try {
                if (!E._isEditorSessionLive() || String(S.cardData.name || '').trim() !== _importedName) return;
                if (png && png !== 'none') {
                  S.cardData.avatar = png;
                  if (/^data:image\/png;base64,/.test(png)) showToast('✅ 封面已导入并自动转为 PNG', 'success', 4000);
                } else {
                  S.cardData.avatar = 'none';
                  showToast('⚠️ 角色卡自带封面格式无法转换为 PNG，已忽略该封面', 'warning', 6000);
                }
                E.saveToStorage();
              } catch (_icvErr) { logWarn('importCoverConvert', _icvErr); }
            });
          }
          // ★v314：导入另一张卡后彻底清掉旧卡残留状态——与「开始创作」同级清理。
          //   用户实况：导入新卡后撤回/重试/资产状态仍带上一张卡内容（快照表/观察缓存/状态变量未随导入重置）。
          //   1) 撤回快照（内存 + localStorage）——防撤回/重试恢复旧卡内容
          try {
            if (typeof E.cardDataSnapshots !== 'undefined') {
              ['card', 'mvu', 'frontend'].forEach(function(k) { try { E.cardDataSnapshots[k] = {}; } catch (_) {} });
            }
          } catch (_eSnap) {}
          // 2) 撤回/重试对照基线 + AI变更摘要 + 预览筛选 归零
          try { E._lastAcceptedSnapshot = null; } catch (_e) {}
          try {
            for (const _mk in E._msgChangeMap) { if (E._msgChangeMap.hasOwnProperty(_mk)) delete E._msgChangeMap[_mk]; }
          } catch (_e) {}
          try {
            if (typeof E._pvFilter !== 'undefined' && E._pvFilter) {
              E._pvFilter.q = ''; E._pvFilter.kind = 'all'; E._pvFilter.group = ''; E._pvFilter.batch = false; E._pvFilter.selected = {};
            }
          } catch (_e) {}
          // 3) 生成进度/状态归零——UI 与 AI 上下文不再误判"旧卡已完成"
          E.cardGenerated = false;
          E.progress = 0;
          E.moduleProgress = { total: 0, constant: 0, triggered: 0, grouped: 0, has_key: 0, has_content: 0 };
          // 4) 观察缓存清空——旧卡资产版本戳不再干扰 read/编辑校验
          try { _HARNESS_STATE.observed = {}; } catch (_eObs) {}
          // 5) Agent Loop 状态归零
          try { E.agentPlan = null; E.setAgentLoop(false); E.agentConsecutiveFailures = 0; E.agentLastObservation = ''; } catch (_eAg) {}
          try { E._aiChatQueueMode = false; E._aiChatNotesQueue = []; } catch (_eQ) {}
          try { if (typeof cpSectionStates !== 'undefined' && cpSectionStates) { Object.keys(cpSectionStates).forEach(function(k){ delete cpSectionStates[k]; }); } } catch (_eCp) {}
          try { UserProfile.recordCardImported(); } catch (_) {}
        };


        // v328.7：旧版把主存档、上一会话和逐消息快照塞在 localStorage。这里只执行一次迁移：
        // 确认数据已写入 IndexedDB 后才删除旧大键；失败时保留原数据，绝不先删后报错。
        E._migrateLegacyStorageToIdb = function _migrateLegacyStorageToIdb() {
          if (E._legacyStorageMigrationPromise) return E._legacyStorageMigrationPromise;
          E._legacyStorageMigrationPromise = (async function() {
            const _entries = [];
            const _removeAfter = [];
            try {
              const _mainRaw = localStorage.getItem(E.STORAGE_KEY) ||
                localStorage.getItem('modelo_char_generator_state') || '';
              if (_mainRaw) {
                const _idbMain = await E._IDB.get(E.STORAGE_KEY);
                const _localMainInfo = E._archiveCandidateInfo(_mainRaw, 'local', false);
                const _idbMainInfo = E._archiveCandidateInfo(_idbMain, 'current', false);
                const _shouldReplaceMain = !_idbMain ||
                  (_localMainInfo && (!_idbMainInfo ||
                    _localMainInfo.timestamp > _idbMainInfo.timestamp ||
                    (_localMainInfo.timestamp === _idbMainInfo.timestamp &&
                      _localMainInfo.messageCount > _idbMainInfo.messageCount)));
                if (_shouldReplaceMain) {
                  _entries.push({ key: E.STORAGE_KEY, value: _mainRaw });
                  try {
                    const _stateObj = JSON.parse(_mainRaw);
                    const _msgs = (_stateObj && _stateObj.chatSessions && _stateObj.chatSessions.card &&
                      _stateObj.chatSessions.card.messages) || [];
                    _entries.push({ key: E._IDB_MESSAGES_FULL_KEY, value: JSON.stringify(_msgs) });
                  } catch (_legacyMainParseErr) {}
                }
                _removeAfter.push(E.STORAGE_KEY, 'modelo_char_generator_state');
              }

              const _prevRaw = localStorage.getItem(E.STORAGE_KEY + ':prev') || '';
              const _prevLite = localStorage.getItem(E.STORAGE_KEY + ':prev:lite') || '';
              const _prevSource = _prevRaw || _prevLite;
              if (_prevSource) {
                const _idbPrev = await E._IDB.get(E._IDB_STATE_PREV_KEY);
                const _localPrevInfo = E._archiveCandidateInfo(_prevSource, 'prev', false);
                const _idbPrevInfo = E._archiveCandidateInfo(_idbPrev, 'prev', false);
                const _shouldReplacePrev = !_idbPrev ||
                  (_localPrevInfo && (!_idbPrevInfo ||
                    _localPrevInfo.timestamp > _idbPrevInfo.timestamp ||
                    (_localPrevInfo.timestamp === _idbPrevInfo.timestamp &&
                      _localPrevInfo.messageCount > _idbPrevInfo.messageCount)));
                if (_shouldReplacePrev) {
                  _entries.push({ key: E._IDB_STATE_PREV_KEY, value: _prevSource });
                  try {
                    const _prevObj = JSON.parse(_prevSource);
                    const _prevMsgs = (_prevObj && _prevObj.chatSessions && _prevObj.chatSessions.card &&
                      _prevObj.chatSessions.card.messages) || [];
                    _entries.push({ key: E._IDB_MESSAGES_PREV_KEY, value: JSON.stringify(_prevMsgs) });
                  } catch (_legacyPrevParseErr) {}
                }
                _removeAfter.push(E.STORAGE_KEY + ':prev', E.STORAGE_KEY + ':prev:lite');
              }

              const _legacySnapKeys = [];
              for (let _i = 0; _i < localStorage.length; _i++) {
                const _k = localStorage.key(_i);
                if (E._keyIsLegacySnapshot(_k)) _legacySnapKeys.push(_k);
              }
              for (const _k of _legacySnapKeys) {
                const _raw = localStorage.getItem(_k);
                if (_raw == null) continue;
                const _m = /^szxq_snap_(card|mvu|frontend)_(\d+)$/.exec(_k);
                if (!_m) continue;
                _entries.push({ key: E._snapshotKey(_m[1], Number(_m[2])), value: _raw });
                _removeAfter.push(_k);
              }

              if (_entries.length > 0) {
                const _ok = await E._IDB.setMany(_entries);
                if (!_ok) return false;
              }
              _removeAfter.forEach(function(_k) { try { localStorage.removeItem(_k); } catch (_) {} });
              if (_prevSource) {
                try { localStorage.setItem(E._IDB_STATE_PREV_PTR_KEY, '1'); } catch (_) {}
              }
              if (_mainRaw) {
                try {
                  localStorage.setItem(E._IDB_PTR_KEY, '1');
                  localStorage.removeItem(E.STORAGE_KEY + ':lite');
                } catch (_) {}
              }
              return true;
            } catch (_legacyMigrateErr) {
              logWarn('storage.legacyMigration', _legacyMigrateErr);
              return false;
            }
          })();
          return E._legacyStorageMigrationPromise;
        };
  E._keyIsLegacySnapshot = function _keyIsLegacySnapshot(key) {
          return !!key && String(key).indexOf('szxq_snap_') === 0;
        };
  E._snapshotKey = function _snapshotKey(tab, index) {
          return E._IDB_SNAPSHOT_PREFIX + String(tab || 'card') + ':' + String(index);
        };
  E._snapshotTabFromKey = function _snapshotTabFromKey(key) {
          const _s = String(key || '');
          if (_s.indexOf(E._IDB_SNAPSHOT_PREFIX) !== 0) return '';
          return _s.slice(E._IDB_SNAPSHOT_PREFIX.length).split(':')[0] || '';
        };
  E._snapshotIndexFromKey = function _snapshotIndexFromKey(key) {
          const _s = String(key || '');
          const _v = _s.slice(_s.lastIndexOf(':') + 1);
          return /^\d+$/.test(_v) ? Number(_v) : -1;
        };
  E._backupMessagesBeforeCompact = async function _backupMessagesBeforeCompact(messages, label) {
          try {
            const payload = {
              at: Date.now(),
              label: String(label || '对话压缩'),
              messages: Array.isArray(messages) ? JSON.parse(JSON.stringify(messages)) : [],
              compaction: JSON.parse(JSON.stringify(_hLoadCompaction()))
            };
            E._compactUndoInMemory = payload;
            let persisted = false;
            try { persisted = await E._IDB.set(E._COMPACT_BACKUP_KEY, JSON.stringify(payload)); } catch (_cbIdbErr) {}
            return persisted === true;
          } catch (_cbErr) {
            logWarn('compact.backup', _cbErr);
            return false;
          }
        };
  E._restoreLatestCompactBackup = async function _restoreLatestCompactBackup() {
          try {
            const _markerIdx = _findLatestCompactMarkerIndex(E.getCurrentMessages());
            if (_markerIdx >= 0 && typeof E._undoCompactionAt === 'function') return E._undoCompactionAt(_markerIdx);
            showToast('当前没有启用中的压缩检查点；完整聊天记录本来就在界面中', 'info', 4500);
            return false;
          } catch (_cbRestoreErr) {
            logWarn('compact.undoLatest', _cbRestoreErr);
            showToast('取消压缩检查点失败：' + (_cbRestoreErr && _cbRestoreErr.message || '未知错误'), 'error', 7000);
            return false;
          }
        };
  E._exportCorruptArchive = async function _exportCorruptArchive() {
          try {
            let raw = '';
            try { raw = await E._IDB.get(E.STORAGE_KEY + ':corrupt:latest'); } catch (_corruptIdbErr) {}
            if (!raw) {
              try { raw = localStorage.getItem(E.STORAGE_KEY) || ''; } catch (_corruptLsErr) {}
            }
            if (!raw) {
              showToast('没有找到损坏存档的隔离内容', 'info', 4000);
              return false;
            }
            const filename = 'corrupt-save-' + new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-') + '.txt';
            const res = E._exportTextFile(filename, String(raw), 'text/plain');
            if (!res.downloaded && !res.copied) E._showExportFallbackModal(filename, String(raw));
            return true;
          } catch (_corruptExportErr) {
            logError('exportCorruptArchive', _corruptExportErr);
            showToast('损坏存档导出失败：' + (_corruptExportErr && _corruptExportErr.message || '未知错误'), 'error', 7000);
            return false;
          }
        };


        // ★v328.9：恢复不能只依赖 localStorage 指针。浏览器重启、移动端 WebView 清理、配额失败
        //   都可能让 :ptr 丢失，但 IndexedDB 里的完整存档仍在。这里直接读取 current / prev
        //   两份存档，按真实保存时间、消息完整度选最新且可用的一份。
        E._archiveCandidateInfo = function _archiveCandidateInfo(raw, source, pointerMatch) {
          if (!raw || typeof raw !== 'string') return null;
          try {
            const state = JSON.parse(raw);
            if (!state || !state.cardData || typeof state.cardData !== 'object') return null;
            const messages = (state.chatSessions && state.chatSessions.card &&
              Array.isArray(state.chatSessions.card.messages)) ? state.chatSessions.card.messages : [];
            return {
              raw: raw,
              source: source,
              isPrev: source === 'prev',
              timestamp: Number(state.timestamp || 0),
              messageCount: messages.length,
              cardName: String(state.cardData.name || ''),
              pointerMatch: !!pointerMatch
            };
          } catch (_archiveParseErr) {
            return null;
          }
        };
  E._pickBestIdbArchive = async function _pickBestIdbArchive() {
          try {
            if (typeof E._IDB === 'undefined' || !E._IDB || typeof E._IDB.get !== 'function') return null;
            let _mainPtr = false;
            let _prevPtr = false;
            try { _mainPtr = !!localStorage.getItem(E._IDB_PTR_KEY); } catch (_) {}
            try { _prevPtr = !!localStorage.getItem(E._IDB_STATE_PREV_PTR_KEY); } catch (_) {}
            const _memoryPrev = window.__cwPrevStateRaw || '';
            let _localRaw = '';
            let _unloadRaw = '';
            try {
              _localRaw = localStorage.getItem(E.STORAGE_KEY) ||
                localStorage.getItem('modelo_char_generator_state') || '';
            } catch (_localArchiveErr) {}
            try { _unloadRaw = localStorage.getItem(E._UNLOAD_SNAPSHOT_KEY) || ''; } catch (_unloadArchiveErr) {}
            const _rows = await Promise.all([
              E._IDB.get(E.STORAGE_KEY),
              _memoryPrev || E._IDB.get(E._IDB_STATE_PREV_KEY)
            ]);
            const _candidates = [
              E._archiveCandidateInfo(_rows[0], 'current', _mainPtr),
              E._archiveCandidateInfo(_rows[1], 'prev', _prevPtr),
              E._archiveCandidateInfo(_localRaw, 'local', false),
              E._archiveCandidateInfo(_unloadRaw, 'unload', false)
            ].filter(Boolean);
            if (_candidates.length === 0) return null;
            const _preferred = _mainPtr ? 'current' : (_prevPtr ? 'prev' : 'current');
            _candidates.sort(function(a, b) {
              if (b.timestamp !== a.timestamp) return b.timestamp - a.timestamp;
              if (b.messageCount !== a.messageCount) return b.messageCount - a.messageCount;
              if (a.source === _preferred && b.source !== _preferred) return -1;
              if (b.source === _preferred && a.source !== _preferred) return 1;
              const _rank = { current: 0, prev: 1, local: 2, unload: 3 };
              return (_rank[a.source] || 0) - (_rank[b.source] || 0);
            });
            return _candidates[0];
          } catch (_bestArchiveErr) {
            logWarn('storage.pickBestArchive', _bestArchiveErr);
            return null;
          }
        };
  E.restoreFromIdb = function restoreFromIdb() {
          try {
            if (typeof E._IDB === 'undefined' || !E._IDB || typeof E._IDB.get !== 'function') {
              const _lite0 = (function() { try { return localStorage.getItem(E.STORAGE_KEY + ':lite'); } catch (_l0) { return null; } })();
              if (_lite0 && typeof E.continueFromSave === 'function') {
                E.continueFromSave(_lite0);
                return true;
              }
              return false;
            }
            Promise.resolve().then(function() {
              return E._pickBestIdbArchive();
            }).then(function(candidate) {
              try {
                if (candidate && candidate.raw) {
                  try { window.__cwLoadedPrev = !!candidate.isPrev; } catch (_) {}
                  try { window.__cwLoadedLocalState = candidate.source === 'local' || candidate.source === 'unload'; } catch (_) {}
                  console.warn('[storage] ★v329.1 恢复存档来自' +
                    (candidate.source === 'unload' ? '退出同步尾快照' :
                      (candidate.source === 'local' ? '本地应急存档' : (candidate.isPrev ? '上一会话' : '当前存档'))) +
                    '：' + (candidate.cardName || '(未命名)') +
                    '，' + candidate.messageCount + ' 条消息，时间戳 ' + candidate.timestamp);
                  const _ok = (typeof E.continueFromSave === 'function') ? E.continueFromSave(candidate.raw) : false;
                  if (_ok) {
                    try {
                      if (candidate.source === 'local' || candidate.source === 'unload') {
                        // 本地应急存档恢复后由正常保存流程重新写回 IDB，不伪造指针。
                      } else if (candidate.isPrev) {
                        localStorage.removeItem(E._IDB_PTR_KEY);
                        localStorage.setItem(E._IDB_STATE_PREV_PTR_KEY, '1');
                      } else {
                        localStorage.setItem(E._IDB_PTR_KEY, '1');
                      }
                    } catch (_ptrRepairErr) {}
                    E._clearCorruptStorageMarker();
                  } else if (typeof showToast === 'function') {
                    showToast('IndexedDB 存档读取失败（可能已损坏），未覆盖当前数据', 'error', 9000);
                  }
                  return;
                }
                const _liteRaw = (function() {
                  try {
                    return localStorage.getItem(E.STORAGE_KEY) ||
                      localStorage.getItem('modelo_char_generator_state') ||
                      localStorage.getItem(E.STORAGE_KEY + ':prev') ||
                      localStorage.getItem(E.STORAGE_KEY + ':prev:lite') ||
                      localStorage.getItem(E.STORAGE_KEY + ':lite');
                  } catch (_lr) { return null; }
                })();
                if (_liteRaw) {
                  if (typeof E.continueFromSave === 'function') E.continueFromSave(_liteRaw);
                } else {
                  try { localStorage.removeItem(E._IDB_PTR_KEY); } catch (_) {}
                  try { localStorage.removeItem(E._IDB_STATE_PREV_PTR_KEY); } catch (_) {}
                  if (typeof showToast === 'function') showToast('IndexedDB 和本地都没有找到可恢复存档', 'warning', 6000);
                }
              } catch (_applyErr) {
                logWarn('idbRestore.apply', _applyErr);
                try { showToast('恢复存档时发生异常：' + (_applyErr && _applyErr.message || '未知错误'), 'error', 9000); } catch (_) {}
              }
            }).catch(function(_pickErr) {
              logWarn('idbRestore.pick', _pickErr);
              try { showToast('读取 IndexedDB 存档失败：' + (_pickErr && _pickErr.message || '未知错误'), 'error', 9000); } catch (_) {}
            });
            return true;
          } catch (_e) {
            logWarn('idbRestore', _e);
            return false;
          }
        };


        // ★v327.7：主存档可能只是最近 12/40 条的兼容副本；IndexedDB 消息镜像才是完整聊天。
        // 角色卡先按原流程恢复，随后比较镜像；只有镜像更长且尾部与当前消息一致时才替换，
        // 避免把上一张卡的旧聊天误塞进当前卡。
        E._reconcileMessagesFromMirror = async function _reconcileMessagesFromMirror(isPrev) {
          try {
            if (!E._IDB || typeof E._IDB.get !== 'function') return false;
            const key = isPrev ? E._IDB_MESSAGES_PREV_KEY : E._IDB_MESSAGES_FULL_KEY;
            let raw = await E._IDB.get(key);
            let full = null;
            let sourceLabel = '消息镜像';
            if (raw) {
              full = JSON.parse(raw);
            } else {
              // 兼容升级前已有存档：当时没有独立消息镜像，但 IDB 主/prev state 里通常已有完整消息。
              const stateRaw = await E._IDB.get(isPrev ? E._IDB_STATE_PREV_KEY : E.STORAGE_KEY);
              if (!stateRaw) return false;
              const stateObj = JSON.parse(stateRaw);
              const stateName = String((stateObj && stateObj.cardData && stateObj.cardData.name) || '').trim();
              const currentName = String(S.cardData && S.cardData.name || '').trim();
              if (stateName && currentName && stateName !== currentName) return false;
              full = (stateObj && stateObj.chatSessions && stateObj.chatSessions.card &&
                stateObj.chatSessions.card.messages) || null;
              sourceLabel = 'IndexedDB 完整存档';
            }
            if (!Array.isArray(full) || full.length === 0) return false;
            const current = E.getCurrentMessages();
            if (full.length <= current.length) return false;
            const sig = function(m) {
              try { return String(m && m.role || '') + '|' + E._contentSig(m && m.content || ''); } catch (_) {
                return String(m && m.role || '') + '|' + String(m && m.content || '').length;
              }
            };
            const sample = Math.min(3, current.length);
            let tailMatches = true;
            for (let i = 1; i <= sample; i++) {
              if (sig(full[full.length - i]) !== sig(current[current.length - i])) { tailMatches = false; break; }
            }
            if (sample > 0 && !tailMatches) {
              console.warn('[storage] 消息镜像尾部与当前会话不一致，跳过自动补回');
              return false;
            }
            E._cwRestoringArchive = true;
            try { await E._clearAllRevokeSnapshots(); } catch (_) {}
            E.setCurrentMessages(full.slice());
            E.rerenderChatMessages();
            E.updateProgress();
            E.updateQuickActions();
            E.updateCtxBar();
            scheduleCtxBarUpdate();
            E._cwRestoringArchive = false;
            E.saveToStorage();
            showToast('已从' + sourceLabel + '补回完整聊天记录（' + full.length + ' 条；本地热缓存只含 ' + current.length + ' 条）', 'success', 7000);
            return true;
          } catch (_mirrorRestoreErr) {
            E._cwRestoringArchive = false;
            logWarn('storage.messageMirror.restore', _mirrorRestoreErr);
            return false;
          }
        };


        // ===== 创建全新空 cardData 对象（写新卡/新建工作区时用，保证彻底无旧值残留）=====
        //   模板与 openEditor 入口处 L8154 初始化完全一致，保证新建与首次打开状态等价
        E.createEmptyCardData = function createEmptyCardData() {
          return {
            name: '',
            worldbook_name: '',
            description: '',
            personality: '',
            scenario: '',
            first_mes: '',
            creator_notes: '',
            system_prompt: '',
            creator: '我的写卡器',
            character_version: '',
            alternate_greetings: [],
            group_only_greetings: [],
            extensions: {
              talkativeness: '0.5',
              fav: false,
              world: '',
              depth_prompt: {
                prompt: '',
                depth: 4,
                role: 'system'
              },
              regex_scripts: [],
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
                scripts: [],
                variables: {}
              }
            },
            character_book: {
              entries: []
            }
          };
        };


        // ===== 「开始创作」全新开始：重置角色卡 + 聊天记录 + 本地存档（不重置字体、不切Tab）=====
        // ★v318.9 清空会话标题（localStorage + 顶栏文字 + 文档标题）
        //   dismiss=true：用户手动点掉标题 → 记一个「本会话不再显示标题」标记；
        //   dismiss=false（新卡/导入/清空对话）：一并清掉该标记，新会话可以重新有标题。
        E._hClearSessionTitle = function _hClearSessionTitle(dismiss) {
          try {
            if (typeof _HARNESS_STATE !== 'undefined') _HARNESS_STATE.sessionTitle = '';
            try { localStorage.removeItem('cw_session_title'); } catch (_rmT) {}
            try {
              if (dismiss) localStorage.setItem('cw_session_title_off', _hSessionFingerprint() || '1');
              else localStorage.removeItem('cw_session_title_off');
            } catch (_offErr) {}
            const el = E.doc.getElementById('sessionTitleText');
            if (el) { el.textContent = ''; el.title = ''; }
            try { if (E.doc.title) E.doc.title = '我的写卡器'; } catch (_dt2) {}
          } catch (_clrErr) {}
        };


        // ★v319.2 第5/6/7条固定模板：由写卡器**本地生成/维护**，不依赖 AI 输出
        //   · 有 [InitVar] 的卡（= 用了 MVU）→ 缺哪条补哪条，已有则把内容刷成最新模板；
        //   · 非 MVU 卡 → 一条都不加（避免普通卡被 MVU 化）。
        //   调用点：恢复存档 / 导入卡 / 每批 ::: 操作块落盘后。
        E.healMvuOutputTemplates = function healMvuOutputTemplates() {
          let _changed = false;
          try {
            S.cardData.character_book = S.cardData.character_book || { entries: [] };
            if (!Array.isArray(S.cardData.character_book.entries)) S.cardData.character_book.entries = [];
            const _entries = S.cardData.character_book.entries;
            const _core = function(c) { return _entryCommentCore(String(c || '')); };
            const _hasInitVar = _entries.some(function(e) {
              return e && /\[initvar\]|<initvar>/i.test(String(e.comment || ''));
            });
            const _find = function(core) {
              for (let i = 0; i < _entries.length; i++) {
                if (_core(_entries[i].comment) === core) return _entries[i];
              }
              return null;
            };
            const _find7 = function() {
              for (let i = 0; i < _entries.length; i++) {
                const c = String(_entries[i].comment || '');
                if ((c.indexOf('状态栏') >= 0 && (c.indexOf('占位符') >= 0 || c.indexOf('提醒') >= 0)) ||
                  (c.indexOf('占位') >= 0 && c.indexOf('提醒') >= 0)) return _entries[i];
              }
              return null;
            };
            const _create = function(comment, content, cfg) {
              _entries.push({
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
                  role: 0, probability: 100, useProbability: true,
                  prevent_recursion: false, exclude_recursion: false,
                  delay_until_recursion: false, group: '', group_weight: 100,
                  match_whole_words: false
                }
              });
            };
            const _sync = function(entry, content) {
              if (entry) {
                if (entry.content !== content) { entry.content = content; _changed = true; }
                return true;
              }
              return false;
            };
            // ★v319.4 固定条目的 meta 也强制对齐（常驻/position/depth/order/keys）
            const _syncMeta = function(entry, cfg) {
              if (!entry) return;
              if (entry.constant !== true) { entry.constant = true; _changed = true; }
              if (entry.selective !== false) { entry.selective = false; _changed = true; }
              const _ord = (cfg && cfg.order) || 200;
              if (entry.insertion_order !== _ord) { entry.insertion_order = _ord; _changed = true; }
              entry.extensions = entry.extensions || {};
              const _pos = (cfg && cfg.position !== undefined) ? cfg.position : 4;
              const _dep = (cfg && cfg.depth !== undefined) ? cfg.depth : 0;
              if (entry.extensions.position !== _pos) { entry.extensions.position = _pos; _changed = true; }
              if (entry.extensions.depth !== _dep) { entry.extensions.depth = _dep; _changed = true; }
              if (entry.extensions.order !== _ord) { entry.extensions.order = _ord; _changed = true; }
              if (cfg && cfg.enabled !== undefined && entry.enabled !== cfg.enabled) { entry.enabled = cfg.enabled; _changed = true; }
              if (cfg && Array.isArray(cfg.keys)) {
                const _cur = Array.isArray(entry.keys) ? entry.keys : [];
                if (JSON.stringify(_cur) !== JSON.stringify(cfg.keys)) { entry.keys = cfg.keys.slice(); _changed = true; }
              }
            };

            // ★v319.4 第4条：变量列表（固定模板，写卡器自动生成）
            //   · 取消「变量当前状态」这个对外别名：老卡里的同名条目先改名成「变量列表」；
            //   · 若标准名与旧名同时存在，旧名内容等于固定模板时直接删掉重复项（不碰定制内容）。
            const _listContent = generateVarListContent();
            let _varList = _find('变量列表');
            let _alias = _find('变量当前状态');
            if (_alias) {
              if (!_varList) {
                _alias.comment = '变量列表';
                _varList = _alias;
                _changed = true;
              } else if (_alias !== _varList) {
                const _aliasContent = String(_alias.content || '').trim();
                if (!_aliasContent || _aliasContent === _listContent.trim() || _aliasContent.indexOf('status_current_variable') >= 0) {
                  const _ai2 = _entries.indexOf(_alias);
                  if (_ai2 >= 0) { _entries.splice(_ai2, 1); _changed = true; }
                }
                // 定制内容保留（不删），只把标准名条目规范化
              }
            }
            if (_varList) {
              _sync(_varList, _listContent);
              _syncMeta(_varList, { order: 200, position: 4, depth: 1, keys: [] });
            } else if (_hasInitVar) {
              _create('变量列表', _listContent, { order: 200, position: 4, depth: 1 });
              _changed = true;
            }

            // ★v319.8 状态栏 HTML 自愈：修 VARIABLE_UPDATE_ENDED 回调签名（waitUntil 不再强塞）
            try {
              const _rxHeal = (S.cardData.extensions && S.cardData.extensions.regex_scripts) || [];
              for (let _rhi = 0; _rhi < _rxHeal.length; _rhi++) {
                const _rh = _rxHeal[_rhi];
                if (!_rh) continue;
                const _isSbH = _rh.id === 'mvu-status-bar' ||
                  (((String(_rh.findRegex || _rh.find_regex || '')).indexOf('StatusPlaceHolderImpl') >= 0) && !_rh.promptOnly);
                if (!_isSbH || typeof _rh.replaceString !== 'string') continue;
                const _fh = _shimStatusBarHtml(_rh.replaceString);
                if (_fh !== _rh.replaceString) { _rh.replaceString = _fh; _changed = true; }
              }
            } catch (_sbHealErr) {}
            // ★v319.5 zod 变量结构脚本：把 z.string().prefault(null) 修成 z.string().nullable().prefault(null)
            try {
              const _scList = (S.cardData.extensions && S.cardData.extensions.tavern_helper && S.cardData.extensions.tavern_helper.scripts) || [];
              for (let _si = 0; _si < _scList.length; _si++) {
                const _s = _scList[_si];
                if (!_s) continue;
                const _c = String(_s.content || '');
                if (_s.id !== 'mvu-schema' && (_s.name || '').indexOf('变量结构') < 0 && _c.indexOf('registerMvuSchema') < 0) continue;
                const _n = normalizeMvuSchemaSource(_c);
                if (_n !== _c) { _s.content = _n; _changed = true; }
              }
            } catch (_nzHealErr) {}
            // ★v319.17 打开/导入时清掉重复的变量结构脚本
            try {
              const _scList2 = (S.cardData.extensions && S.cardData.extensions.tavern_helper && S.cardData.extensions.tavern_helper.scripts) || [];
              if (_dedupeMvuSchemaScripts(_scList2) > 0) _changed = true;
            } catch (_healDupE) {}
            const _fmt = generateVarOutputFormat();
            const _emph = generateVarOutputEmphasis();
            const _hold = generateStatusPlaceholder();
            if (!_sync(_find('变量输出格式'), _fmt) && _hasInitVar) { _create('[mvu_update]变量输出格式', _fmt, { order: 200, position: 4, depth: 0 }); _changed = true; }
            if (!_sync(_find('变量输出格式强调'), _emph) && _hasInitVar) { _create('[mvu_update]变量输出格式强调', _emph, { order: 200, position: 4, depth: 0, enabled: false }); _changed = true; }
            if (!_sync(_find7(), _hold) && _hasInitVar) { _create('<状态栏>占位符提醒', _hold, { order: 250, position: 4, depth: 0, keys: ['StatusPlaceHolderImpl', '状态栏', '占位符提醒'] }); _changed = true; }
          } catch (_healErr) { logWarn('healMvuOutputTemplates', _healErr); }
          return _changed;
        };
  E.resetAllWorkForNewCard = async function resetAllWorkForNewCard() {
          // 先完成旧档备份与清理；失败时保持当前会话不动。
          if (!(await E.clearStorage())) return false;
          try {
            E.pendingChatFiles = [];
            E.pendingChatImage = '';
            E.lastUserInput = '';
            E._inputHistory = [];
            E._histIdx = -1;
            E._histDraft = '';
            const _newInput = E.doc.getElementById('chatInput');
            if (_newInput) _newInput.value = '';
            E._renderPendingFiles();
          } catch (_composerResetErr) {}
          // ★v318.9 新卡：清掉上一张卡的会话标题（顶栏标题 + localStorage）
          try { E._hClearSessionTitle(); } catch (_ctErr) {}
          // 1. 角色卡数据：替换为全新空对象（彻底切断旧引用）
          S.cardData = E.createEmptyCardData();
          if (typeof window !== 'undefined') window.__cardData = S.cardData;

          // 2. 聊天记录：所有 Tab 全部清空 + 所有别名同步（兼容旧代码对 messages/cardMessages/mvuMessages/frontendMessages 的直接引用）
          E.chatSessions.card = {
            messages: [],
            mode: 'normal'
          };
          E.chatSessions.mvu = {
            messages: []
          };
          E.chatSessions.frontend = {
            messages: []
          };
          E.cardMessages = E.chatSessions.card.messages;
          E.mvuMessages = E.chatSessions.mvu.messages;
          E.frontendMessages = E.chatSessions.frontend.messages;
          // 全局 messages 兼容别名：默认回到角色卡 Tab（与首次打开时 L8220 一致）
          E.messages = E.chatSessions.card.messages;

          // 3. 当前 Tab 强制回到「角色卡生成」（与首次打开 welcome 起点一致）
          E.activeTab = 'card';
          E.currentTab = 'card';
          if (typeof window !== 'undefined') {
            window.__tab_activeTab = E.activeTab;
          }

          // 4. 进度/生成状态归零
          E.cardGenerated = false;
          E.progress = 0;
          E.moduleProgress = {
            total: 0,
            constant: 0,
            triggered: 0,
            grouped: 0,
            has_key: 0,
            has_content: 0
          };
          // 5. 撤回快照 / AI 队列 归零
          try {
            if (typeof E.cardDataSnapshots !== 'undefined') {
              // const 对象不能整体重新赋值，改为清空每个 tab 的键
              ['card', 'mvu', 'frontend'].forEach(function(k) {
                try { E.cardDataSnapshots[k] = {}; } catch (_) {}
              });
            }
          } catch (_eSnap) {}
          try {
            E._aiChatQueueMode = false;
          } catch (_eQ) {}
          try {
            E._aiChatNotesQueue = [];
          } catch (_eQ) {}
          // 6. Agent Loop 状态归零（计划/循环/失败计数/观察）
          E.agentPlan = null;
          E.setAgentLoop(false);
          E.agentConsecutiveFailures = 0;
          E.agentLastObservation = '';
          // 6.5 撤回/重试对照基线 + AI变更摘要 + 预览筛选状态 归零
          try { E._lastAcceptedSnapshot = null; } catch (_e) {}
          try {
            for (const _mk in E._msgChangeMap) {
              if (E._msgChangeMap.hasOwnProperty(_mk)) delete E._msgChangeMap[_mk];
            }
          } catch (_e) {}
          try {
            if (typeof E._pvFilter !== 'undefined' && E._pvFilter) {
              E._pvFilter.q = '';
              E._pvFilter.kind = 'all';
              E._pvFilter.group = '';
              E._pvFilter.batch = false;
              E._pvFilter.selected = {};
            }
          } catch (_e) {}
          try { cpSectionStates && Object.keys(cpSectionStates).forEach(function(k){ delete cpSectionStates[k]; }); } catch (_e) {}
          // 8. Agent 理解阶段选项条归零
          E.clearAgentOptionsBar();
          return true;
        };
  E.applyFontScale = function applyFontScale(scale) {
          if (typeof scale !== 'number' || isNaN(scale)) scale = 1;
          if (scale < E._MIN_FONT_SCALE) scale = E._MIN_FONT_SCALE;
          if (scale > E._MAX_FONT_SCALE) scale = E._MAX_FONT_SCALE;
          // 精确到2位小数，避免浮点累计误差
          scale = Math.round(scale * 100) / 100;
          E._appFontScale = scale;
          // 修复：必须作用到 iframe 内的 doc，而非外层 document
          const docEl = (E.doc && E.doc.documentElement) ? E.doc.documentElement : document.documentElement;
          if (docEl) docEl.style.setProperty('--app-font-scale', String(scale));
          // 同步更新下拉菜单中的字体控件（如果已打开）
          const wsLabel = E.doc ? E.doc.getElementById('wsFontSizeLabel') : null;
          const wsDecBtn = E.doc ? E.doc.getElementById('wsFontDec') : null;
          const wsIncBtn = E.doc ? E.doc.getElementById('wsFontInc') : null;
          const wsResetBtn = E.doc ? E.doc.getElementById('wsFontReset') : null;
          if (wsLabel) wsLabel.textContent = Math.round(scale * 100) + '%';
          if (wsDecBtn) wsDecBtn.disabled = scale <= E._MIN_FONT_SCALE + 0.001;
          if (wsIncBtn) wsIncBtn.disabled = scale >= E._MAX_FONT_SCALE - 0.001;
          // ★v287：把顶栏/状态条/输入区底栏的字号“钉死”（用户实况：只在 CSS 里重置变量没生效——
          //   因为 --fs-* 是在 :root 上算好再继承的，容器里改 --app-font-scale 影响不到它们）。
          //   直接给这些容器写内联字号 + 重定义 --fs-*，子孙全部固定；输入框正文不在此列，仍随缩放。
          try {
            const _pins = [
              ['.topbar', '14px'],
              ['.ctx-bar', '13px'],
              ['.running-status', '12px'],
              ['.chat-input-foot', '12px']
            ];
            for (let _pi = 0; _pi < _pins.length; _pi++) {
              const _els = E.doc ? E.doc.querySelectorAll(_pins[_pi][0]) : [];
              for (let _ei = 0; _ei < _els.length; _ei++) {
                const _el = _els[_ei];
                _el.style.setProperty('font-size', _pins[_pi][1], 'important');
                _el.style.setProperty('--app-font-scale', '1');
                _el.style.setProperty('--fs-xs', '11px');
                _el.style.setProperty('--fs-sm', '12px');
                _el.style.setProperty('--fs-md', '13px');
                _el.style.setProperty('--fs-base', '14px');
                _el.style.setProperty('--fs-lg', '16px');
                _el.style.setProperty('--fs-xl', '20px');
              }
            }
          } catch (_pinErr) { logWarn('pinFixedFonts', _pinErr); }
        };


        // 完整 HTML 文档（含 body/html/doctype）在正则里必须以 ```html 围栏包裹，酒馆才按独立界面渲染
  E._wrapCompleteHtmlFence = function _wrapCompleteHtmlFence(html) {
    try {
          const s = String(html || '');
          let _b = s;
          while (/^\s*```[^\n]*\n/.test(_b)) _b = _b.replace(/^\s*```[^\n]*\n/, '');
          _b = _b.replace(/\n```\s*$/, '');
          _b = _b.replace(/^\s*html[ \t]*\r?\n/i, '').replace(/^\s+/, '');
          if (!/<(!DOCTYPE|html|body)[\s>]/i.test(_b)) return s;
          return '```html\n' + _b + '\n```';
    } catch (_e) { return html; }
  };
  E.healHtmlFencesInCardData = function healHtmlFencesInCardData(cdArg) {
    try {
      const cd = cdArg || ((typeof S.cardData !== 'undefined') ? S.cardData : null);
      if (!cd) return 0;
      const rx = (cd.extensions && cd.extensions.regex_scripts) || [];
      let n = 0;
      rx.forEach(function(r) {
        if (!r) return;
        const s = String(r.replaceString || '');
        const _isSb = (r.id === 'mvu-status-bar') || ((r.findRegex || '').indexOf('StatusPlaceHolder') >= 0 && r.markdownOnly && !r.promptOnly);
        if (_isSb) return;
        if (/<(!DOCTYPE|html|body)[\s>]/i.test(s)) {
          const _w = E._wrapCompleteHtmlFence(s);
          if (_w !== s) { r.replaceString = _w; n++; }
        }
      });
      return n;
    } catch (_e) { return 0; }
  };
  E._isStorageQuotaError = function _isStorageQuotaError(e) {
    if (!e) return false;
    const name = String(e.name || '');
    const msg = String(e.message || '');
    return name === 'QuotaExceededError' ||
      name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
      e.code === 22 || e.code === 1014 ||
      /quotaexceeded|quota_reached|storage quota|空间不足|存储空间不足/i.test(msg);
  };
  E._clearCorruptStorageMarker = function _clearCorruptStorageMarker() {
    try { localStorage.removeItem(E.STORAGE_KEY + ':corrupt'); } catch (_corruptMarkerErr) {}
  };
  E._saveIdbPrimaryState = function _saveIdbPrimaryState(state, stateJson, fingerprint) {
    const meta = {
      timestamp: Date.now(),
      cardName: String((state && state.cardData && state.cardData.name) || ''),
      messageCount: (state && state.chatSessions && state.chatSessions.card && Array.isArray(state.chatSessions.card.messages))
        ? state.chatSessions.card.messages.length : 0,
      formatVersion: _STORE_FORMAT_VERSION
    };
    const messagesJson = JSON.stringify((state && state.chatSessions && state.chatSessions.card && state.chatSessions.card.messages) || []);
    const run = function() {
      let _legacyMigrated = false;
      return E._migrateLegacyStorageToIdb().then(function(migrated) {
        _legacyMigrated = migrated === true;
        return E._IDB.setMany([
          { key: E.STORAGE_KEY, value: stateJson },
          { key: E._IDB_MESSAGES_FULL_KEY, value: messagesJson }
        ]);
      }).then(function(ok) {
        if (!ok) throw new Error('IndexedDB主存档写入失败');
        E._lastStorageFingerprint = fingerprint;
        try { localStorage.setItem(E._IDB_PTR_KEY, '1'); } catch (_) {}
        try { localStorage.setItem(E._IDB_META_KEY, JSON.stringify(meta)); } catch (_) {}
        try { localStorage.removeItem(E.STORAGE_KEY); } catch (_) {}
        try { localStorage.removeItem('modelo_char_generator_state'); } catch (_) {}
        try { localStorage.removeItem(E.STORAGE_KEY + ':lite'); } catch (_) {}
        try { localStorage.removeItem(E._UNLOAD_SNAPSHOT_KEY); } catch (_) {}
        if (_legacyMigrated) {
          try { localStorage.removeItem(E.STORAGE_KEY + ':prev'); } catch (_) {}
          try { localStorage.removeItem(E.STORAGE_KEY + ':prev:lite'); } catch (_) {}
        }
        E._clearCorruptStorageMarker();
        try { E._setSaveState('saved', '扩展存储'); } catch (_) {}
        try { window.__cwLastStorageMode = 'indexeddb'; } catch (_) {}
        return true;
      }).catch(function(err) {
        console.warn('[storage] IndexedDB主存储失败，尝试本地应急存档:', err && err.message);
        try {
          const emergency = JSON.parse(JSON.stringify(state));
          if (emergency.chatSessions && emergency.chatSessions.card && Array.isArray(emergency.chatSessions.card.messages)) {
            emergency.chatSessions.card.messages = emergency.chatSessions.card.messages.slice(-20);
          }
          emergency.timestamp = Date.now();
          localStorage.setItem(E.STORAGE_KEY, JSON.stringify(emergency));
          localStorage.setItem(E._IDB_META_KEY, JSON.stringify(meta));
          try { localStorage.removeItem(E._IDB_PTR_KEY); } catch (_) {}
          E._lastStorageFingerprint = fingerprint;
          try { E._setSaveState('warning', '本地应急'); } catch (_) {}
          try { showToast('IndexedDB 写入失败，已退回本地最近 20 条应急存档', 'warning', 7000); } catch (_) {}
        } catch (localErr) {
          console.error('[storage] 本地应急存档也失败:', localErr && localErr.message);
          try { E._setSaveState('error', '保存失败'); } catch (_) {}
          try { showToast('完整存储与本地应急存档均失败，请立即导出角色卡 JSON', 'error', 10000); } catch (_) {}
        }
        return false;
      });
    };
    E._idbPrimaryQueue = E._idbPrimaryQueue.catch(function() {}).then(run);
    return E._idbPrimaryQueue;
  };
}

export async function run(E) {


        // ============================================================================
        // SECTION 9  持久化 & 酒馆 SillyTavern API 适配层
        // ============================================================================
        // ===== localStorage 持久化 =====
        E.STORAGE_KEY = 'modelo_char_generator_agent_state';
   // Agent版独立存档key：避免与旧三Tab版存档互相覆盖（旧key: modelo_char_generator_state）

        // ★v223 Fix-15：存储扩容——localStorage 单键 5MB 上限（桌面/移动端浏览器同此限制），
        //   大卡（超大世界书/长会话/AI多轮上下文）存不下会丢失进度。
        //   新增 IndexedDB 持久层（桌面/移动端浏览器配额通常远大于 5MB，且不弹配额提示）：
        //   · 保存：local 成功 → 异步双写 IDB（幂等备份）；local 超限（含精简重试失败）
        //     → 完整 state 写 IDB + local 写指针（:ptr），下次恢复走 IDB
        //   · 加载：local 优先（同步兼容现状）；local 无全量但指针存在 → 异步从 IDB 回填再恢复
        //   · 清空：开新卡 clearStorage 同步清 local + 指针 + IDB，保证"开新卡清干净"
        E._IDB = (function() {
          let _db = null, _openPromise = null;
          const DB_NAME = 'my_carder_db';
          const STORE_NAME = 'state';
          function _open() {
            if (_db) return Promise.resolve(_db);
            if (_openPromise) return _openPromise;
            _openPromise = new Promise(function(resolve, reject) {
              try {
                if (typeof indexedDB === 'undefined') { reject(new Error('no-indexeddb')); return; }
                const req = indexedDB.open(DB_NAME, 1);
                req.onupgradeneeded = function() {
                  try {
                    const db = req.result;
                    if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
                  } catch (_) {}
                };
                req.onsuccess = function() { _db = req.result; resolve(_db); };
                req.onerror = function() { reject(req.error || new Error('idb-open-error')); };
                req.onblocked = function() { /* 等旧连接释放 */ };
              } catch (e) { reject(e); }
            }).catch(function(_e) { _openPromise = null; throw _e; });
            return _openPromise;
          }
          return {
            set: function(key, value) {
              try {
                return _open().then(function(db) {
                  return new Promise(function(resolve) {
                    try {
                      const tx = db.transaction(STORE_NAME, 'readwrite');
                      tx.objectStore(STORE_NAME).put(value, key);
                      tx.oncomplete = function() { resolve(true); };
                      tx.onerror = function() { resolve(false); };
                      tx.onabort = function() { resolve(false); };
                    } catch (_) { resolve(false); }
                  });
                });
              } catch (_) { return Promise.resolve(false); }
            },
            get: function(key) {
              try {
                return _open().then(function(db) {
                  return new Promise(function(resolve) {
                    try {
                      const tx = db.transaction(STORE_NAME, 'readonly');
                      const rq = tx.objectStore(STORE_NAME).get(key);
                      rq.onsuccess = function() { resolve(rq.result); };
                      rq.onerror = function() { resolve(undefined); };
                    } catch (_) { resolve(undefined); }
                  });
                });
              } catch (_) { return Promise.resolve(undefined); }
            },
            del: function(key) {
              try {
                return _open().then(function(db) {
                  return new Promise(function(resolve) {
                    try {
                      const tx = db.transaction(STORE_NAME, 'readwrite');
                      tx.objectStore(STORE_NAME).delete(key);
                      tx.oncomplete = function() { resolve(true); };
                      tx.onerror = function() { resolve(false); };
                      tx.onabort = function() { resolve(false); };
                    } catch (_) { resolve(false); }
                  });
                });
              } catch (_) { return Promise.resolve(false); }
            },
            clear: function() {
              try {
                return _open().then(function(db) {
                  return new Promise(function(resolve) {
                    try {
                      const tx = db.transaction(STORE_NAME, 'readwrite');
                      tx.objectStore(STORE_NAME).clear();
                      tx.oncomplete = function() { resolve(true); };
                      tx.onerror = function() { resolve(false); };
                      tx.onabort = function() { resolve(false); };
                    } catch (_) { resolve(false); }
                  });
                });
              } catch (_) { return Promise.resolve(false); }
            },
            setMany: function(entries) {
              try {
                if (!Array.isArray(entries) || entries.length === 0) return Promise.resolve(true);
                return _open().then(function(db) {
                  return new Promise(function(resolve) {
                    try {
                      const tx = db.transaction(STORE_NAME, 'readwrite');
                      const store = tx.objectStore(STORE_NAME);
                      entries.forEach(function(entry) {
                        if (entry && entry.key) store.put(entry.value, entry.key);
                      });
                      tx.oncomplete = function() { resolve(true); };
                      tx.onerror = function() { resolve(false); };
                      tx.onabort = function() { resolve(false); };
                    } catch (_) { resolve(false); }
                  });
                });
              } catch (_) { return Promise.resolve(false); }
            },
            delMany: function(keys) {
              try {
                if (!Array.isArray(keys) || keys.length === 0) return Promise.resolve(true);
                return _open().then(function(db) {
                  return new Promise(function(resolve) {
                    try {
                      const tx = db.transaction(STORE_NAME, 'readwrite');
                      const store = tx.objectStore(STORE_NAME);
                      keys.forEach(function(key) { if (key) store.delete(key); });
                      tx.oncomplete = function() { resolve(true); };
                      tx.onerror = function() { resolve(false); };
                      tx.onabort = function() { resolve(false); };
                    } catch (_) { resolve(false); }
                  });
                });
              } catch (_) { return Promise.resolve(false); }
            },
            keys: function(prefix) {
              try {
                return _open().then(function(db) {
                  return new Promise(function(resolve) {
                    try {
                      const tx = db.transaction(STORE_NAME, 'readonly');
                      const store = tx.objectStore(STORE_NAME);
                      if (typeof store.getAllKeys !== 'function') { resolve([]); return; }
                      const rq = store.getAllKeys();
                      rq.onsuccess = function() {
                        const all = Array.isArray(rq.result) ? rq.result : [];
                        resolve(prefix ? all.filter(function(key) { return String(key).indexOf(prefix) === 0; }) : all);
                      };
                      rq.onerror = function() { resolve([]); };
                    } catch (_) { resolve([]); }
                  });
                });
              } catch (_) { return Promise.resolve([]); }
            },
            delPrefix: function(prefix) {
              try {
                return _open().then(function(db) {
                  return new Promise(function(resolve) {
                    try {
                      const tx = db.transaction(STORE_NAME, 'readwrite');
                      const store = tx.objectStore(STORE_NAME);
                      if (typeof store.getAllKeys !== 'function') { resolve(false); return; }
                      const rq = store.getAllKeys();
                      rq.onsuccess = function() {
                        const all = Array.isArray(rq.result) ? rq.result : [];
                        all.filter(function(key) { return String(key).indexOf(prefix) === 0; })
                          .forEach(function(key) { store.delete(key); });
                      };
                      rq.onerror = function() { resolve(false); };
                      tx.oncomplete = function() { resolve(true); };
                      tx.onerror = function() { resolve(false); };
                      tx.onabort = function() { resolve(false); };
                    } catch (_) { resolve(false); }
                  });
                });
              } catch (_) { return Promise.resolve(false); }
            }
          };
        })();

        // 尽量申请持久化存储，降低浏览器在磁盘紧张时自动清理 IndexedDB 的概率。
        try {
          if (navigator && navigator.storage && typeof navigator.storage.persist === 'function') {
            Promise.resolve(navigator.storage.persisted ? navigator.storage.persisted() : false)
              .then(function(already) { if (!already) return navigator.storage.persist(); })
              .catch(function() {});
          }
        } catch (_persistStorageErr) {}
  E._IDB_PTR_KEY = E.STORAGE_KEY + ':ptr';
   // local 指针：全量存档在 IDB 时置 '1'，恢复后删除
        E._IDB_STATE_PREV_KEY = E.STORAGE_KEY + ':state:prev';
  E._IDB_STATE_PREV_PTR_KEY = E.STORAGE_KEY + ':state:prev:ptr';
  E._IDB_MESSAGES_FULL_KEY = E.STORAGE_KEY + ':messages:full:latest';
  E._IDB_MESSAGES_PREV_KEY = E.STORAGE_KEY + ':messages:full:prev';
  E._IDB_META_KEY = E.STORAGE_KEY + ':meta';
  E._UNLOAD_SNAPSHOT_KEY = E.STORAGE_KEY + ':unload:latest';
  E._COMPACT_BACKUP_KEY = E.STORAGE_KEY + ':compact-backup:latest';
  E._IDB_SNAPSHOT_PREFIX = E.STORAGE_KEY + ':snap:';
  E._IDB_ACCEPTED_SNAPSHOT_KEY = E._IDB_SNAPSHOT_PREFIX + 'accepted';
  E._compactUndoInMemory = null;
  E._legacyStorageMigrationPromise = null;


        // 启动即迁移旧 localStorage 大键；迁移函数内部失败会保留原键，不影响本次使用。
        Promise.resolve().then(function() { return E._migrateLegacyStorageToIdb(); })
          .catch(function(_migrateStartErr) { logWarn('storage.legacyMigration.start', _migrateStartErr); });
  _cwMountGlobal('__cwBackupMessagesBeforeCompact', E._backupMessagesBeforeCompact);
  _cwMountGlobal('__cwRestoreLatestCompact', E._restoreLatestCompactBackup);
  _cwMountGlobal('__cwExportCorruptArchive', E._exportCorruptArchive);


        // 全局字体缩放：0.85 (最小) ~ 5.0 (最大，接近无限大)，步进0.1
        E._MIN_FONT_SCALE = 0.85;
  E._MAX_FONT_SCALE = 5.0;
  E._FONT_STEP = 0.1;
  E._appFontScale = 1;
  E._lastStorageFingerprint = '';
  E._liteBackupTimer = null;
  E._cwRestoringArchive = false;
  E._idbPrimaryQueue = Promise.resolve();
}
