import { _cwLsWrite } from '../../ai/model.js';
import { S } from '../../core/state.js';
import { logError, logWarn, showToast } from '../../core/toast.js';
import { checkMvu8Entries } from '../../edit/exec.js';
import { _STORE_FORMAT_VERSION } from '../../harness/store.js';
import { buildMissingMvuHint } from '../../mvu/check.js';
import { UserProfile } from '../../profile/user-profile.js';
import { MVU_8STEPS_SHORT } from '../../prompts/mvu-spec.js';
import { scheduleCtxBarUpdate } from '../../render/preview.js';
import { svgIcon } from '../icons.js';
import { normalizeDepthPrompt } from '../../worldbook/normalize.js';
export function defs(E) {

  // 浏览器强制关闭/切后台时 IndexedDB 异步事务可能来不及完成。
  // 这里只写一份同步“退出尾快照”，下次启动参与时间比较，恢复成功后立即清掉。
  E._writeUnloadSnapshotSync = function _writeUnloadSnapshotSync(reason) {
    try {
      if (E._cwRestoringArchive || typeof S.cardData === 'undefined' || !S.cardData) return false;
      const _exitEntries = (S.cardData.character_book && Array.isArray(S.cardData.character_book.entries)) ? S.cardData.character_book.entries : [];
      const _exitScripts = (S.cardData.extensions && S.cardData.extensions.tavern_helper &&
        Array.isArray(S.cardData.extensions.tavern_helper.scripts)) ? S.cardData.extensions.tavern_helper.scripts : [];
      const _exitRegex = (S.cardData.extensions && Array.isArray(S.cardData.extensions.regex_scripts)) ? S.cardData.extensions.regex_scripts : [];
      const _exitMsgs = (E.chatSessions && E.chatSessions.card && Array.isArray(E.chatSessions.card.messages)) ? E.chatSessions.card.messages : [];
      const _hasMeaningfulExitData = !!(
        String(S.cardData.name || '').trim() ||
        String(S.cardData.description || '').trim() ||
        String(S.cardData.first_mes || '').trim() ||
        _exitEntries.length || _exitScripts.length || _exitRegex.length || _exitMsgs.length
      );
      if (!_hasMeaningfulExitData) return false;
      const _base = {
        cardData: S.cardData,
        activeTab: E.activeTab || 'card',
        currentTab: E.activeTab || 'card',
        chatSessions: E.chatSessions,
        cardGenerated: E.cardGenerated,
        msgChangeMap: (function() {
          const o = {};
          try { for (const k in E._msgChangeMap) if (E._msgChangeMap.hasOwnProperty(k)) o[k] = E._msgChangeMap[k]; } catch (_) {}
          return o;
        })(),
        progress: E.progress,
        moduleProgress: E.moduleProgress,
        fontScale: typeof E._appFontScale === 'number' ? E._appFontScale : 1,
        agentPlan: E.agentPlan,
        agentLedger: E.agentLedger,
        formatVersion: _STORE_FORMAT_VERSION,
        timestamp: Date.now(),
        _cwUnloadJournal: true,
        _cwUnloadReason: String(reason || 'pagehide')
      };
      let raw = '';
      try { raw = JSON.stringify(_base); } catch (_serializeExitErr) { return false; }
      try {
        localStorage.setItem(E._UNLOAD_SNAPSHOT_KEY, raw);
        return true;
      } catch (_fullExitQuotaErr) {
        // 超大卡仍需保留最新一段聊天作为崩溃兜底；完整版本继续由 IndexedDB 保存。
        try {
          const slim = JSON.parse(raw);
          if (slim.chatSessions && slim.chatSessions.card && Array.isArray(slim.chatSessions.card.messages)) {
            slim.chatSessions.card.messages = slim.chatSessions.card.messages.slice(-80);
            localStorage.setItem(E._UNLOAD_SNAPSHOT_KEY, JSON.stringify(slim));
            return true;
          }
        } catch (_slimExitQuotaErr) {}
        return false;
      }
    } catch (_exitSnapshotErr) {
      return false;
    }
  };
  E.saveToStorage = function saveToStorage() {
          try { E.healHtmlFencesInCardData(); } catch (_hfE) {}
          // ★v223 Fix-15：state 构建提升到 try 外——原代码 const state 在 try 块内（块级作用域），
          //   Quota 分支 catch(e2) 内引用 state 会 ReferenceError（ESLint no-undef 抓到）
          const state = {
            cardData: S.cardData,
            activeTab: E.activeTab || 'card',
            chatSessions: E.chatSessions,
            currentTab: E.activeTab || 'card',
            cardGenerated: E.cardGenerated,
            // ★v319.10 持久化「每条AI消息是否改过卡」——刷新/重开后撤回重试才能正确判定要不要回滚
            msgChangeMap: (function() { try { const o = {}; for (const _k in E._msgChangeMap) { if (E._msgChangeMap.hasOwnProperty(_k)) o[_k] = E._msgChangeMap[_k]; } return o; } catch (_m) { return {}; } })(),
            progress: E.progress,
            moduleProgress: E.moduleProgress,
            fontScale: typeof E._appFontScale === 'number' ? E._appFontScale : 1,
            agentPlan: E.agentPlan, // Agent计划（含步骤done状态，重开后可「继续执行计划」）
            agentLedger: E.agentLedger, // ★v193 Agent账本（每步思考/产物/验证摘要，续跑上下文）
            formatVersion: _STORE_FORMAT_VERSION, // ★v209 持久化 schema 版本
            timestamp: Date.now()
          };
          // 先序列化并判断是否真的变化；未变化时连精简备份也一并跳过。
          let _snapJson = '';
          try {
            _snapJson = JSON.stringify(state);
          } catch (_serializeErr) {
            logError('saveToStorage.serialize', _serializeErr);
            try { E._setSaveState('error', '序列化失败'); } catch (_serStateErr) {}
            return;
          }
          let _idbOnly = false;
          try { _idbOnly = !!localStorage.getItem(E._IDB_PTR_KEY); } catch (_ptE0) {}
          // 顶层时间戳不参与指纹；当前脚本的 timestamp 永远是对象最后一个字段。
          const _snapFingerprint = _snapJson.replace(/,"timestamp":\d+\}$/, '');
          let _hasExistingArchive = false;
          try { _hasExistingArchive = _idbOnly || !!localStorage.getItem(E.STORAGE_KEY); } catch (_fpReadErr0) {}
          if (_hasExistingArchive && _snapFingerprint === E._lastStorageFingerprint) {
            let _archiveMatchesMemory = !!_idbOnly;
            if (!_idbOnly) {
              try {
                const _existingRaw = localStorage.getItem(E.STORAGE_KEY) || '';
                _archiveMatchesMemory = !!_existingRaw &&
                  _existingRaw.replace(/,"timestamp":\d+\}$/, '') === _snapFingerprint;
              } catch (_fpCompareErr) {}
            }
            if (_archiveMatchesMemory) {
              try { E._setSaveState('saved'); } catch (_fpSaved0) {}
              return;
            }
          }
          // ★v328.6：IndexedDB 成为主存储。完整存档/完整聊天不再先抢占 localStorage。
          // v329.1：恢复期间也强制使用 IndexedDB，禁止短暂写回 localStorage 后被下次启动误当成主存档。
          if (typeof E._IDB !== 'undefined' && E._IDB && typeof E._IDB.set === 'function') {
            try { E._setSaveState('saving', '扩展存储'); } catch (_) {}
            return E._saveIdbPrimaryState(state, _snapJson, _snapFingerprint);
          }
          // 精简备份必须晚于主存档，避免它先占用配额导致主存档反而写不进去。
          const _queueLiteBackup = function() {
            if (E._liteBackupTimer) clearTimeout(E._liteBackupTimer);
            E._liteBackupTimer = setTimeout(function() {
              E._liteBackupTimer = null;
              try {
                const _liteMsgs = (E.chatSessions.card && Array.isArray(E.chatSessions.card.messages)) ? E.chatSessions.card.messages.slice(-12) : [];
                const _lite = {
                  lite: true, cardData: S.cardData,
                  msgChangeMap: (function() { try { const o = {}; for (const _k in E._msgChangeMap) { if (E._msgChangeMap.hasOwnProperty(_k)) o[_k] = E._msgChangeMap[_k]; } return o; } catch (_e2) { return {}; } })(),
                  activeTab: E.activeTab || 'card', cardGenerated: E.cardGenerated, progress: E.progress, moduleProgress: E.moduleProgress,
                  fontScale: typeof E._appFontScale === 'number' ? E._appFontScale : 1,
                  formatVersion: _STORE_FORMAT_VERSION, timestamp: Date.now(),
                  chatSessions: { card: { messages: _liteMsgs, mode: 'normal' }, mvu: { messages: [] }, frontend: { messages: [] } }
                };
                localStorage.setItem(E.STORAGE_KEY + ':lite', JSON.stringify(_lite));
              } catch (_liteErr) {}
            }, 80);
          };
          try {
            // 同步别名引用（chatSessions 是唯一真源）
            E.cardMessages = E.chatSessions.card.messages;
            E.mvuMessages = E.chatSessions.mvu.messages;
            E.frontendMessages = E.chatSessions.frontend.messages;

            // state 已在上方只序列化一次；这里直接复用。
            if (_idbOnly && typeof E._IDB !== 'undefined' && E._IDB && typeof E._IDB.set === 'function') {
              try { E._setSaveState('saving'); } catch (_ss0) {}
              try {
                E._IDB.set(E.STORAGE_KEY, _snapJson).then(function(_ok2) {
                  if (_ok2) E._lastStorageFingerprint = _snapFingerprint;
                  if (_ok2) { E._clearCorruptStorageMarker(); _queueLiteBackup(); }
                  try { E._setSaveState(_ok2 ? 'saved' : 'error'); } catch (_ss1) {}
                  if (!_ok2 && typeof showToast === 'function') {
                    try { showToast('⚠️ 扩展存储写入失败，本次改动可能未保存，请导出角色卡备份', 'error', 9000); } catch (_st) {}
                  }
                }).catch(function(_ide) { logWarn('storage.idbOnly', _ide); });
              } catch (_idbW) {}
              return;
            }
            localStorage.setItem(E.STORAGE_KEY, _snapJson);
            E._lastStorageFingerprint = _snapFingerprint;
            E._clearCorruptStorageMarker();
            _queueLiteBackup();
            try { E._setSaveState('saved'); } catch (_ss) {}
            // ★v318.4 P0-3：异步双写 IndexedDB（扩展存储备份；大卡走 IDB 不受 5MB 限制）。
            //   指针只需在 local 写入成功后清除——local 已是全量副本，与 IDB 写入先后无关。
            try {
              if (localStorage.getItem(E._IDB_PTR_KEY)) localStorage.removeItem(E._IDB_PTR_KEY); // 已有指针 → 已恢复/已迁移，清掉
              E._IDB.set(E.STORAGE_KEY, _snapJson);
            } catch (_idbE) { /* IDB 不可用时静默降级为仅 local */ }
          } catch (e) {
            if (E._isStorageQuotaError(e)) {
              console.warn('[storage] Quota exceeded, 尝试精简冗余字段后重试...');
              // ★v321.2 先清旧的持久化快照（它们和主存档抢 5MB），再原样重试一次
              try {
                localStorage.setItem(E.STORAGE_KEY, JSON.stringify(state));
                E._clearCorruptStorageMarker();
                _queueLiteBackup();
                try { E._setSaveState('saved'); } catch (_sq) {}
                return;
              } catch (_retryQuota) {}
              /* 改进E：去掉向后兼容的冗余副本字段（chatSessions已是唯一真源），仅保留核心数据重试一次 */
              try {
                const slimState = {
                  cardData: S.cardData,
                  msgChangeMap: (function() { try { const o = {}; for (const _k in E._msgChangeMap) { if (E._msgChangeMap.hasOwnProperty(_k)) o[_k] = E._msgChangeMap[_k]; } return o; } catch (_m) { return {}; } })(),
                  activeTab: E.activeTab || 'card',
                  chatSessions: E.chatSessions,
                  cardGenerated: E.cardGenerated,
                  progress: E.progress,
                  moduleProgress: E.moduleProgress,
                  fontScale: typeof E._appFontScale === 'number' ? E._appFontScale : 1,
                  agentPlan: E.agentPlan, // Agent计划不可丢（丢=执行中计划无法继续）
                  agentLedger: E.agentLedger, // ★v193 账本同样不可丢
                  formatVersion: _STORE_FORMAT_VERSION, // ★v209 持久化 schema 版本
                  timestamp: Date.now()
                };
                localStorage.setItem(E.STORAGE_KEY, JSON.stringify(slimState));
                E._clearCorruptStorageMarker();
                _queueLiteBackup();
                try { E._setSaveState('warning', '空间紧张'); } catch (_ss2) {}
                console.warn('[storage] 精简重试成功（已去除向后兼容冗余字段）');
                if (typeof showToast === 'function') {
                  try {
                    showToast('存储空间不足，已精简冗余字段后保存成功', 'warning');
                  } catch (_) {}
                }
              } catch (e2) {
                console.error('[storage] 精简重试仍失败:', e2 && e2.message);
                // ★v327.7：绝不把裁剪后的聊天记录写回主存档。localStorage 只是热缓存，
                // 配额不足时完整 state 直接转 IndexedDB；否则用户点“回到上次”会永久少掉旧消息。
                try { E._setSaveState('saving', '转存中'); } catch (_ss3) {}
                // ★v223 Fix-15：local 5MB 真的装不下 → 完整 state 转存 IndexedDB（大卡），
                //   local 只留指针；下次打开「恢复上次进度」时 restoreFromIdb 自动取回
                // ★v318.4 P0-3：必须等 IDB 事务真正完成再删本地全量——
                //   原实现 fire-and-forget 后立即 removeItem，写盘途中关页面 = 两边都没有（界面却显示已保存）。
                let _idbHandled = false;
                try {
                  E._IDB.set(E.STORAGE_KEY, JSON.stringify(state)).then(function(_ok) {
                    if (_ok) {
                      try {
                        localStorage.removeItem(E.STORAGE_KEY);
                        localStorage.setItem(E._IDB_PTR_KEY, '1');
                        E._clearCorruptStorageMarker();
                        _queueLiteBackup();
                        try { E._setSaveState('saved'); } catch (_s1) {}
                        console.warn('[storage] ★v223 完整存档已转入扩展存储(IndexedDB)，localStorage 仅留指针');
                        if (typeof showToast === 'function') {
                          try { showToast('本地空间不足，存档已转存扩展存储（恢复时自动读取）', 'warning', 6000); } catch (_) {}
                        }
                      } catch (_lpE) { logWarn('storage.idbptr', _lpE); }
                    } else {
                      // IDB 事务失败：本地已经装不下、扩展存储也没写进去 → 明确报错，绝不谎报已保存
                      try { E._setSaveState('error', '保存失败'); } catch (_s2) {}
                      if (typeof showToast === 'function') {
                        try { showToast('⚠️ 本地与扩展存储均未能写入，本次改动未保存！请立即导出角色卡 JSON 备份', 'error', 9000); } catch (_) {}
                      }
                    }
                  }).catch(function(_pErr) {
                    console.error('[storage] IDB 写入异常:', _pErr && _pErr.message);
                    try { E._setSaveState('error', '保存失败'); } catch (_s3) {}
                    if (typeof showToast === 'function') {
                      try { showToast('⚠️ 存档转存扩展存储失败，本次改动未保存！请立即导出角色卡 JSON 备份', 'error', 9000); } catch (_) {}
                    }
                  });
                  _idbHandled = true;
                } catch (_idbE2) {
                  console.error('[storage] 扩展存储(IndexedDB)不可用，数据未能保存:', _idbE2 && _idbE2.message);
                }
                if (!_idbHandled) {
                  try { E._setSaveState('error', '保存失败'); } catch (_ssErr) {}
                  if (typeof showToast === 'function') {
                    try {
                      showToast('⚠️ 本地与扩展存储均不可用，本次改动未能保存！请立即导出角色卡 JSON 备份（如已导出过 JSON，改动仍保留在界面上，可先导出再继续）', 'error', 9000);
                    } catch (_) {}
                  }
                }
              }
            } else {
              console.warn('[storage] save error:', e && e.message);
              try { E._setSaveState('error', '保存失败'); } catch (_ss4) {}
            }
          }
        };
  E.loadFromStorage = function loadFromStorage(_rawOverride) {
          E._loadErrKind = 'none';
          try {
            // ★v321.2 允许直接传入 raw（IndexedDB 恢复时不再强塞 localStorage，避免大存档塞不下再次失败）
            // Agent版独立存档key；若无Agent存档，回退旧三Tab存档 → 再回退精简备份
            let raw = _rawOverride || localStorage.getItem(E.STORAGE_KEY);
            if (!raw) {
              raw = localStorage.getItem('modelo_char_generator_state'); // 旧版key
            }
            // ★v321.2 有 IDB 指针时优先走 IDB（全量存档在那边），lite 只在 IDB 也拿不到时兜底
            if (!raw) {
              let _hasIdbPtr = false;
              try { _hasIdbPtr = !!localStorage.getItem(E._IDB_PTR_KEY); } catch (_pp) {}
              let _hasPrevIdbPtr = false;
              try { _hasPrevIdbPtr = !!localStorage.getItem(E._IDB_STATE_PREV_PTR_KEY); } catch (_ppPrev) {}
              if (!_hasIdbPtr) {
                // 优先读“上一次会话”备份（开新卡/导入前的旧会话），再读精简备份
                if (!_hasPrevIdbPtr) raw = localStorage.getItem(E.STORAGE_KEY + ':prev');
                if (raw) {
                  try { window.__cwLoadedPrev = true; } catch (_lp) {}
                } else if (!_hasPrevIdbPtr) {
                  raw = localStorage.getItem(E.STORAGE_KEY + ':prev:lite');
                  if (raw) { try { window.__cwLoadedPrev = true; window.__cwLoadedLite = true; } catch (_lp2) {} }
                }
                if (!raw && !_hasPrevIdbPtr) {
                  raw = localStorage.getItem(E.STORAGE_KEY + ':lite'); // 精简备份（卡+最近对话）
                  if (raw) { try { window.__cwLoadedLite = true; } catch (_lw) {} }
                }
              }
            }
            if (!raw) return false;
            // 全量存档成功读取时清掉上一次的“精简备份”标记，避免恢复提示误报
            try { window.__cwLoadedLite = false; } catch (_ll) {}
            const state = JSON.parse(raw);
            // ★v209：主存档未来版本守卫——回退旧脚本读到新数据时拒绝加载，
            //   避免旧代码覆盖新数据（本存档已有防御性结构恢复，不逐字段迁移）
            if (state.formatVersion && state.formatVersion > _STORE_FORMAT_VERSION) {
              console.warn('[storage] 主存档为未来格式 v' + state.formatVersion + '（当前 v' + _STORE_FORMAT_VERSION + '），拒绝加载以免覆盖');
              E._loadErrKind = 'future';
              return false;
            }
            // ★v319.10 还原「每条AI消息是否改过卡」
            try {
              if (state.msgChangeMap && typeof state.msgChangeMap === 'object') {
                for (const _mk0 in E._msgChangeMap) { if (E._msgChangeMap.hasOwnProperty(_mk0)) delete E._msgChangeMap[_mk0]; }
                for (const _mk1 in state.msgChangeMap) { if (state.msgChangeMap.hasOwnProperty(_mk1)) E._msgChangeMap[_mk1] = state.msgChangeMap[_mk1]; }
              }
            } catch (_mcmE) {}
            if (state.cardData) {
              S.cardData = state.cardData;
              if (typeof window !== 'undefined') window.__cardData = S.cardData;
              // 防御性恢复结构：避免旧版/损坏数据导致后续访问崩溃
              if (!S.cardData.character_book) S.cardData.character_book = {
                entries: []
              };
              if (!S.cardData.character_book.entries) S.cardData.character_book.entries = [];
              if (!S.cardData.extensions) S.cardData.extensions = {};
              S.cardData.extensions.depth_prompt = normalizeDepthPrompt(S.cardData.extensions.depth_prompt, 0);
              // 顶层 depth_prompt（V3 字段）同样需要规范化：防止它是字符串导致后续 buildExportCard / mergePartial 崩溃
              if (typeof S.cardData.depth_prompt !== 'undefined') {
                S.cardData.depth_prompt = normalizeDepthPrompt(S.cardData.depth_prompt, 0);
              } else {
                // 与 extensions.depth_prompt 双向同步，保持旧代码（直接读 cd.depth_prompt 的）一致
                S.cardData.depth_prompt = normalizeDepthPrompt(S.cardData.extensions.depth_prompt, 0);
              }
              if (!S.cardData.extensions.tavern_helper) S.cardData.extensions.tavern_helper = {
                scripts: [],
                variables: {}
              };
              if (!S.cardData.extensions.tavern_helper.scripts) S.cardData.extensions.tavern_helper.scripts = [];
              if (!S.cardData.alternate_greetings) S.cardData.alternate_greetings = [];

              // ========== Agent模式：还原唯一会话，旧三Tab存档（card/mvu/frontend）历史消息自动合并进唯一会话 ==========
              let _migCard = [], _migMvu = [], _migFrontend = [];
              if (state.chatSessions && typeof state.chatSessions === 'object') {
                // 新版结构：从 chatSessions 对象还原三组消息
                _migCard = (state.chatSessions.card && Array.isArray(state.chatSessions.card.messages)) ? state.chatSessions.card.messages.slice() : [];
                _migMvu = (state.chatSessions.mvu && Array.isArray(state.chatSessions.mvu.messages)) ? state.chatSessions.mvu.messages.slice() : [];
                _migFrontend = (state.chatSessions.frontend && Array.isArray(state.chatSessions.frontend.messages)) ? state.chatSessions.frontend.messages.slice() : [];
                if (!_migCard.length && Array.isArray(state.messages)) _migCard = state.messages.slice();
                if (!_migCard.length && Array.isArray(state.cardMessages)) _migCard = state.cardMessages.slice();
              } else {
                // 更旧的版本：从独立字段迁移
                if (state.cardMessages && Array.isArray(state.cardMessages)) {
                  _migCard = state.cardMessages.slice();
                } else if (state.messages && Array.isArray(state.messages)) {
                  _migCard = state.messages.slice();
                }
                _migMvu = (state.mvuMessages && Array.isArray(state.mvuMessages)) ? state.mvuMessages.slice() : [];
              }
              // ★ 旧三Tab消息合并进唯一会话：无法恢复原始交织顺序，按 card → mvu → frontend 串联；
              //   非空会话段之间插入系统分隔消息，避免连续两条user消息产生歧义
              const _merged = _migCard.slice();
              if (_migMvu.length > 0) {
                if (_merged.length > 0) _merged.push({ role: 'assistant', content: '（以下为旧版「MVU变量」界面的对话记录，已合并入本会话）' });
                Array.prototype.push.apply(_merged, _migMvu);
              }
              if (_migFrontend.length > 0) {
                if (_merged.length > 0) _merged.push({ role: 'assistant', content: '（以下为旧版「前端界面」界面的对话记录，已合并入本会话）' });
                Array.prototype.push.apply(_merged, _migFrontend);
              }
              E.chatSessions.card = {
                messages: _merged,
                mode: 'normal'
              };
              E.chatSessions.mvu = {
                messages: []
              };
              E.chatSessions.frontend = {
                messages: []
              };
              // 同步别名引用
              E.cardMessages = E.chatSessions.card.messages;
              E.mvuMessages = E.chatSessions.mvu.messages;
              E.frontendMessages = E.chatSessions.frontend.messages;

              // Agent模式：activeTab 恒为 'card'（旧存档记录的Tab值不再生效）
              E.activeTab = 'card';
              E.currentTab = E.activeTab; // 兼容别名
              if (typeof window !== 'undefined') {
                window.__tab_activeTab = E.activeTab;
              }
              // messages 全局兼容别名：指向唯一会话（不 .slice() 复制，保持与 chatSessions 唯一真源的引用）
              E.messages = E.chatSessions.card.messages;

              E.cardGenerated = state.cardGenerated || false;
              E.progress = state.progress || 0;
              E.moduleProgress = state.moduleProgress || {
                total: 0,
                constant: 0,
                triggered: 0,
                grouped: 0,
                has_key: 0,
                has_content: 0
              };
              if (typeof state.fontScale === 'number') E._appFontScale = state.fontScale;

              // ========== Agent模式：恢复未完成的Agent计划（含步骤done状态）==========
              // ★修复#10：门槛 >= 2 → >= 1（只剩 1 步未完成时重新打开不应丢弃计划）
              if (state.agentPlan && state.agentPlan.steps && Array.isArray(state.agentPlan.steps) && state.agentPlan.steps.length >= 1) {
                E.agentPlan = {
                  goal: String(state.agentPlan.goal || 'Agent创作计划'),
                  steps: state.agentPlan.steps.map(function(s) {
                    // ★v194 复查修复：恢复时保留 dependsOn/_snap0——旧逻辑只回 {desc,done}，
                    //   重开后依赖等待丢失（步骤乱序执行）、重试累计基准丢失（断言假失败）
                    return {
                      desc: String((s && s.desc) || ''),
                      done: !!(s && s.done),
                      dependsOn: (s && Array.isArray(s.dependsOn)) ? s.dependsOn.filter(function(n) { return typeof n === 'number' && n >= 0; }) : [],
                      _snap0: (s && s._snap0 && typeof s._snap0 === 'object') ? s._snap0 : undefined,
                      // ★复查修复：恢复保留 _retries——否则重开后重试计数归零，升级指令/3次上限失效
                      _retries: (s && typeof s._retries === 'number') ? s._retries : 0
                    };
                  }).filter(function(s) {
                    return s.desc.length > 1;
                  }),
                  createdAt: state.agentPlan.createdAt || Date.now(),
                  stepRuns: 0 // 重开后重置执行计数（防失控上限按新一轮会话计）
                };
                if (E.agentPlan.steps.length < 2) E.agentPlan = null;
              } else {
                E.agentPlan = null;
              }
              // ★v193 恢复Agent账本（与计划同生命周期：计划在账本在，计划清空账本清空）
              E.agentLedger = Array.isArray(state.agentLedger) ? state.agentLedger.slice(-30) : [];

              // 用户要求：不做定时检查。分析只在撤回/重试/编辑/写入等事件节点由 _maybeAutoAnalyze 触发，
              // 或用户在「我的习惯」面板点「立即分析」。

              E._corruptRecoveryTried = false; // 本次加载成功 → 允许将来再次触发损坏恢复
              return true;
            }
          } catch (e) {
            E._cwRestoringArchive = false;
            E._loadErrKind = (e && (e.name === 'SyntaxError' || e instanceof SyntaxError)) ? 'corrupt' : 'error';
            logWarn("loadFromStorage", e);
          }
          return false;
        };
  E.hasSavedData = function hasSavedData() {
          let raw = '';
          try {
            raw = localStorage.getItem(E.STORAGE_KEY) || localStorage.getItem('modelo_char_generator_state');
            if (!raw) {
              // ★v316：本地无全量存档但有扩展存储(IndexedDB)指针 → 存档真实存在（大卡转入扩展存储场景），
              //   必须判定为"有存档"——否则「恢复上次进度」按钮在指针场景下消失，
              //   用户看不到恢复入口（实际点「开始创作」还会把扩展存档一起清掉）。
              if (localStorage.getItem(E._IDB_PTR_KEY)) return true;
              if (localStorage.getItem(E._IDB_STATE_PREV_PTR_KEY)) return true;
              if (localStorage.getItem(E._IDB_META_KEY)) return true;
              if (localStorage.getItem(E._UNLOAD_SNAPSHOT_KEY)) return true;
              // ★v321.2 精简备份同样算有存档（全量写失败时的兜底）
              if (localStorage.getItem(E.STORAGE_KEY + ':lite')) return true;
        if (localStorage.getItem(E.STORAGE_KEY + ':prev')) return true;
              return false;
            }
            const state = JSON.parse(raw);
            // 放宽条件：有 name 或有 entries 或有 description 都算有数据
            if (!state || !state.cardData) return false;
            const cd = state.cardData;
            const hasName = cd.name && cd.name.length > 0;
            const hasDesc = cd.description && cd.description.length > 0;
            const hasEntries = cd.character_book && cd.character_book.entries && cd.character_book.entries.length > 0;
            let _hasPrevArchive = false;
            try {
              _hasPrevArchive = !!localStorage.getItem(E.STORAGE_KEY + ':prev') ||
                !!localStorage.getItem(E.STORAGE_KEY + ':prev:lite') ||
                !!localStorage.getItem(E._IDB_STATE_PREV_PTR_KEY);
            } catch (_) {}
            return hasName || hasDesc || hasEntries || _hasPrevArchive;
          } catch (e) {
            // ★v316：local 解析失败但有指针 → 仍算有存档（数据在扩展存储，待恢复时回填）
            try { if (localStorage.getItem(E._IDB_PTR_KEY)) return true; } catch (_) {}
            try { if (localStorage.getItem(E._IDB_STATE_PREV_PTR_KEY)) return true; } catch (_) {}
            // ★v318.4 P0-1：解析失败=存档损坏 → 也要让「恢复上次进度」入口出现，
            //   点进去才会走 recoverCorruptSave（否则按钮消失，用户以为存档没了）
            try {
              if (raw && raw.length > 0) return true;
              if (localStorage.getItem(E.STORAGE_KEY + ':corrupt')) return true;
            } catch (_) {}
            return false;
          }
        };


        // ★ 第15轮：读取存档保存时间（相对时间），供欢迎页"恢复上次进度"按钮展示
        E.getSavedRelTime = function getSavedRelTime() {
          try {
            let raw = localStorage.getItem(E.STORAGE_KEY) || localStorage.getItem('modelo_char_generator_state');
            if (!raw) {
              try {
                const _unloadRaw = localStorage.getItem(E._UNLOAD_SNAPSHOT_KEY);
                if (_unloadRaw) {
                  const _unloadTs = Number((JSON.parse(_unloadRaw) || {}).timestamp || 0);
                  if (_unloadTs > 0) {
                    const _min = Math.floor(Math.max(0, Date.now() - _unloadTs) / 60000);
                    if (_min < 1) return '退出保护 · 刚刚';
                    if (_min < 60) return '退出保护 · ' + _min + ' 分钟前';
                    const _hr = Math.floor(_min / 60);
                    if (_hr < 24) return '退出保护 · ' + _hr + ' 小时前';
                  }
                  return '退出保护存档';
                }
              } catch (_unloadMetaErr) {}
              // ★v328.9：小 meta 比 :ptr 更容易留存；即使指针丢失也显示真实保存时间。
              try {
                const _meta = JSON.parse(localStorage.getItem(E._IDB_META_KEY) || '{}');
                if (_meta && _meta.timestamp) {
                  const _diff = Math.max(0, Date.now() - Number(_meta.timestamp));
                  const _min = Math.floor(_diff / 60000);
                  if (_min < 1) return '扩展存储 · 刚刚';
                  if (_min < 60) return '扩展存储 · ' + _min + ' 分钟前';
                  const _hr = Math.floor(_min / 60);
                  if (_hr < 24) return '扩展存储 · ' + _hr + ' 小时前';
                }
              } catch (_) {}
              if (localStorage.getItem(E._IDB_PTR_KEY)) return '扩展存储存档';
              if (localStorage.getItem(E._IDB_STATE_PREV_PTR_KEY)) return '扩展存储存档';
              return '';
            }
            const state = JSON.parse(raw);
            const ts = state && state.timestamp ? state.timestamp : 0;
            if (!ts) {
              if (localStorage.getItem(E._IDB_PTR_KEY)) return '扩展存储存档';
              if (localStorage.getItem(E._IDB_STATE_PREV_PTR_KEY)) return '扩展存储存档';
              return '';
            }
            const diff = Math.max(0, Date.now() - ts);
            const min = Math.floor(diff / 60000);
            if (min < 1) return '刚刚';
            if (min < 60) return min + ' 分钟前';
            const hr = Math.floor(min / 60);
            if (hr < 24) return hr + ' 小时前';
            const day = Math.floor(hr / 24);
            if (day < 7) return day + ' 天前';
            return new Date(ts).toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' });
          } catch (e) {
            return '';
          }
        };


        // ★v319.10 统一清空撤回/重试快照（内存 + localStorage + 变更摘要 + 对照基线）
        //   会话边界（新卡/导入/清空对话）必须调用，否则索引复用时
        //   撤回/重试会捡到上一张卡或上一段对话的快照，把无关内容回滚掉。
        E._clearAllRevokeSnapshots = async function _clearAllRevokeSnapshots() {
          try {
            if (typeof E.cardDataSnapshots !== 'undefined') {
              ['card', 'mvu', 'frontend'].forEach(function(k) { try { E.cardDataSnapshots[k] = {}; } catch (_e1) {} });
            }
          } catch (_e2) {}
          try {
            for (const _mk in E._msgChangeMap) { if (E._msgChangeMap.hasOwnProperty(_mk)) delete E._msgChangeMap[_mk]; }
          } catch (_e3) {}
          try { E._lastAcceptedSnapshot = null; } catch (_e4) {}
          try {
            await E._IDB.delPrefix(E._IDB_SNAPSHOT_PREFIX);
            await E._IDB.del(E._IDB_ACCEPTED_SNAPSHOT_KEY);
          } catch (_idbSnapClearErr) {
            logWarn('snapshot.clearIdb', _idbSnapClearErr);
          }
          try {
            const _del = [];
            for (let i = 0; i < localStorage.length; i++) {
              const k = localStorage.key(i);
              if (E._keyIsLegacySnapshot(k)) _del.push(k);
            }
            _del.forEach(function(k) { try { localStorage.removeItem(k); } catch (_e5) {} });
          } catch (_e6) {}
        };
  E._backupCurrentArchiveToIdb = async function _backupCurrentArchiveToIdb() {
          try {
            await E._migrateLegacyStorageToIdb();
            try { await E._idbPrimaryQueue; } catch (_pendingSaveErr) {}
            const _memoryEntries = (S.cardData.character_book && Array.isArray(S.cardData.character_book.entries)) ? S.cardData.character_book.entries : [];
            const _memoryScripts = (S.cardData.extensions && S.cardData.extensions.tavern_helper &&
              Array.isArray(S.cardData.extensions.tavern_helper.scripts)) ? S.cardData.extensions.tavern_helper.scripts : [];
            const _memoryRegex = (S.cardData.extensions && Array.isArray(S.cardData.extensions.regex_scripts)) ? S.cardData.extensions.regex_scripts : [];
            const _memoryMsgs = (E.chatSessions.card && Array.isArray(E.chatSessions.card.messages)) ? E.chatSessions.card.messages : [];
            const _memoryHasArchive = !!(
              String(S.cardData.name || '').trim() ||
              String(S.cardData.description || '').trim() ||
              String(S.cardData.first_mes || '').trim() ||
              _memoryEntries.length || _memoryScripts.length || _memoryRegex.length || _memoryMsgs.length
            );
            const _memoryStateJson = JSON.stringify({
              cardData: S.cardData,
              activeTab: E.activeTab || 'card',
              currentTab: E.activeTab || 'card',
              chatSessions: E.chatSessions,
              cardGenerated: E.cardGenerated,
              msgChangeMap: (function() {
                const o = {};
                try { for (const k in E._msgChangeMap) if (E._msgChangeMap.hasOwnProperty(k)) o[k] = E._msgChangeMap[k]; } catch (_) {}
                return o;
              })(),
              progress: E.progress,
              moduleProgress: E.moduleProgress,
              fontScale: typeof E._appFontScale === 'number' ? E._appFontScale : 1,
              agentPlan: E.agentPlan,
              agentLedger: E.agentLedger,
              formatVersion: _STORE_FORMAT_VERSION,
              timestamp: Date.now()
            });
            // 欢迎页/刚打开写卡器时内存卡可能是空的。此时不能把空卡写成 prev，
            // 否则开新卡或导入后会覆盖真正的上一会话，导致记录“消失”。
            let _prevStateJson = _memoryStateJson;
            if (!_memoryHasArchive) {
              const _bestExisting = await E._pickBestIdbArchive();
              if (_bestExisting && _bestExisting.raw) _prevStateJson = _bestExisting.raw;
            }
            let _prevMessages = _memoryMsgs;
            try {
              const _prevObj = JSON.parse(_prevStateJson);
              _prevMessages = (_prevObj && _prevObj.chatSessions && _prevObj.chatSessions.card &&
                Array.isArray(_prevObj.chatSessions.card.messages)) ? _prevObj.chatSessions.card.messages : [];
            } catch (_prevMsgParseErr) {}
            const _prevMessagesJson = JSON.stringify(_prevMessages || []);
            const _ok = await E._IDB.setMany([
              { key: E._IDB_STATE_PREV_KEY, value: _prevStateJson },
              { key: E._IDB_MESSAGES_PREV_KEY, value: _prevMessagesJson }
            ]);
            if (!_ok) return false;
            try { localStorage.setItem(E._IDB_STATE_PREV_PTR_KEY, '1'); } catch (_) {}
            try { window.__cwPrevStateRaw = _prevStateJson; } catch (_) {}
            return true;
          } catch (_prevIdbErr) {
            logWarn('storage.prevIdb', _prevIdbErr);
            return false;
          }
        };
  E.clearStorage = async function clearStorage() {
          try {
            if (E._liteBackupTimer) { clearTimeout(E._liteBackupTimer); E._liteBackupTimer = null; }
            // 完整上一会话只写 IndexedDB；localStorage 不再复制整卡。
            if (!(await E._backupCurrentArchiveToIdb())) {
              showToast('已取消清空：无法把当前完整会话写入 IndexedDB。请先导出角色卡 JSON。', 'error', 9000);
              return false;
            }
            try { localStorage.removeItem(E.STORAGE_KEY); } catch (_) {}
            E._lastStorageFingerprint = '';
            try { localStorage.removeItem('modelo_char_generator_state'); } catch (_eL) {}
            try { localStorage.removeItem(E.STORAGE_KEY + ':lite'); } catch (_eLite) {}
            try { localStorage.removeItem(E._UNLOAD_SNAPSHOT_KEY); } catch (_eUnload) {}
            try { localStorage.removeItem(E.STORAGE_KEY + ':prev'); } catch (_ePrevFull) {}
            try { localStorage.removeItem(E.STORAGE_KEY + ':prev:lite'); } catch (_ePrevLite) {}
            try { E._hClearSessionTitle(); } catch (_tClear) {}
            try { localStorage.removeItem(E._IDB_PTR_KEY); } catch (_eP) {}
            try { localStorage.removeItem(E._IDB_META_KEY); } catch (_eMeta) {}
            E._clearCorruptStorageMarker();
            // 当前 IDB 槽保留到新卡第一次保存时被原子覆盖；恢复入口只认 prev 指针，
            // 因此不会把旧卡误当成新卡。
            try { await E._IDB.del(E._COMPACT_BACKUP_KEY); } catch (_cbClearErr) {}
            E._compactUndoInMemory = null;
            await E._clearAllRevokeSnapshots();
            return true;
          } catch (e) {
            logWarn('clearStorage', e);
            return false;
          }
        };
  E.continueFromSave = function continueFromSave(_rawOverride) {
          // v329.1：无显式 raw 时统一进入存档比较器（IDB current / prev / 本地应急），
          // 不再让 loadFromStorage 无条件优先旧 localStorage 副本。
          if (!_rawOverride && typeof E._IDB !== 'undefined' && E._IDB && typeof E._IDB.get === 'function') {
            return E.restoreFromIdb();
          }
          E._cwRestoringArchive = true;
          if (E.loadFromStorage(_rawOverride)) {
            const _mirrorIsPrev = !!window.__cwLoadedPrev;
            const _loadedLocalState = !!window.__cwLoadedLocalState;
            // ★v319.1 恢复老卡时把 5/6/7 条固定模板刷成最新版（变量块位置/占位符顺序/新规则）
            let _restoreHealed = false;
            try { if (E.healMvuOutputTemplates()) _restoreHealed = true; } catch (_healE) {}
            try { if (E.healHtmlFencesInCardData()) _restoreHealed = true; } catch (_healF) {}
            if (_restoreHealed) E.saveToStorage();
            // 先取消息再重建 UI（避免重建过程中初始化清空消息数组）
            const curMsgs = E.getCurrentMessages();
            const savedMessages = curMsgs.slice();
            E.renderChatUI();
            try { E.applyFontScale(E._appFontScale); } catch (_fsRestoreErr) { logWarn('restore.applyFontScale', _fsRestoreErr); }
            // ========== Agent模式：恢复唯一会话的历史消息到对话区 ==========
            // 先把消息数组完整装回，再逐条渲染——单条渲染失败也不会把后面的消息丢掉
            E.setCurrentMessages(savedMessages.slice());
            const chatC = E.doc.getElementById('chatMessages');
            if (chatC) chatC.innerHTML = '';
            savedMessages.forEach(function(m, _ri) {
              try { E.appendMsg(m.role, m.content, _ri, m.reasoning); } catch (_apErr) { logWarn('restore.appendMsg', _apErr); }
            });
            // ★v329.50：后续初始化彼此独立兜底——某一项因旧存档数据形状异常而抛错时，
            //   不再中断整个恢复流程（否则会停在「有界面但错位、点不动」的半成品状态）。
            try { E.updateProgress(); } catch (_upErr) { logWarn('restore.updateProgress', _upErr); }
            try { E.updateQuickActions(); } catch (_uqaErr) { logWarn('restore.updateQuickActions', _uqaErr); }
            try { E.updateCtxBar(); } catch (_ucbErr) { logWarn('restore.updateCtxBar', _ucbErr); }
            try { E.renderPreview(); } catch (_rpvErr) { logWarn('restore.renderPreview', _rpvErr); }
            try { scheduleCtxBarUpdate(); } catch (_scbErr) { logWarn('restore.scheduleCtxBar', _scbErr); }
            // ★v329.50：恢复完成后把主面板钉回聊天态（旧存档/手势可能留下预览或发送态）
            try { E._setActiveMainPanel('chat'); } catch (_panelFixErr) {}
            try { const _mm = E.doc.getElementById('moreMenu'); if (_mm) _mm.classList.remove('show'); } catch (_) {}
            try { E.doc.documentElement.removeAttribute('data-szxq-saves'); } catch (_) {}
            E._cwRestoringArchive = false;
            window.__cwLoadedLocalState = false;
            if (_loadedLocalState) {
              // 本地应急存档比 IDB 更新时直接采用它；随后规范化写回 IDB，避免下次又读到旧镜像。
              try { E.saveToStorage(); } catch (_localCanonicalErr) { logWarn('storage.localCanonicalize', _localCanonicalErr); }
            } else {
              Promise.resolve().then(function() {
                return E._reconcileMessagesFromMirror(_mirrorIsPrev);
              }).catch(function(_mirrorAsyncErr) { logWarn('storage.messageMirror.async', _mirrorAsyncErr); });
            }
            try { E._setSaveState('saved'); } catch (_ssLoad) {}
            if (window.__cwLoadedPrev) {
          window.__cwLoadedPrev = false;
          showToast('已恢复上一次会话（开新卡前的备份，' + savedMessages.length + ' 条消息）', 'warning', 9000);
        } else if (window.__cwLoadedLite) {
              window.__cwLoadedLite = false;
              showToast('已从精简备份恢复（完整存档过大/丢失，最近对话可能有缺失）', 'warning', 8000);
            } else {
              showToast(savedMessages.length > 0 ? ('已恢复上次创作进度（' + savedMessages.length + ' 条消息）') : '已恢复角色卡，但存档里没有聊天记录', savedMessages.length > 0 ? 'success' : 'warning', 7000);
            }
            return true;
          } else {
            E._cwRestoringArchive = false;
            // ★v318.4 P0-1：本地存档损坏（JSON 解析失败）→ 不当"没存档"处理，
            //   先尝试扩展存储里的同源备份（每次保存都双写），再决定隔离策略。
            if (E._loadErrKind === 'future') {
              showToast('这份存档由更新版本的写卡器创建，当前版本拒绝加载以避免覆盖。请升级/重新加载最新脚本后再恢复。', 'error', 12000);
              return false;
            }
            if (E._loadErrKind === 'corrupt') {
              if (!E._corruptRecoveryTried) E.recoverCorruptSave();
              else showToast('存档损坏且自动恢复未成功：请从之前导出的角色卡 JSON 恢复', 'error', 9000);
              return false;
            }
            // ★v223 Fix-15：local 无全量存档 → 尝试从扩展存储(IndexedDB)恢复大卡（指针存在时）
            if (E.restoreFromIdb()) {
              // restoreFromIdb 会异步读取 IndexedDB，成功后直接继续恢复
              return true;
            }
            showToast('没有找到保存的数据', 'warning');
            return false;
          }
        };
  E.recoverCorruptSave = function recoverCorruptSave() {
          if (E._recoveringCorrupt || E._corruptRecoveryTried) return;
          E._recoveringCorrupt = true;
          E._corruptRecoveryTried = true;
          // ★v319.10 恢复的是备份那一刻的卡，现有快照可能来自更新的状态 → 全部作废，
          //   避免之后撤回/重试拿旧快照回滚出与备份不一致的内容
          Promise.resolve(E._clearAllRevokeSnapshots()).catch(function(_crSnapE) { logWarn('corrupt.snapshotClear', _crSnapE); });
          const _corruptRaw = (function() {
            try {
              return localStorage.getItem(E.STORAGE_KEY) || localStorage.getItem('modelo_char_generator_state') || '';
            } catch (_crE) { return ''; }
          })();
          Promise.resolve().then(function() {
            return E._IDB.get(E.STORAGE_KEY);
          }).then(function(_bak) {
            if (_bak && typeof _bak === 'string') {
              let _backupState = null;
              try {
                _backupState = JSON.parse(_bak);
              } catch (_bakParse) { _backupState = null; }
              if (_backupState && _backupState.cardData) {
                // 大卡备份通常本来就塞不回 localStorage：直接喂 raw override，并保持 IDB 指针，
                // 避免“备份有效但 setItem 抛 Quota 后又被误判为备份损坏”。
                try { localStorage.removeItem(E.STORAGE_KEY); } catch (_rmCorrupt) {}
                try { localStorage.setItem(E._IDB_PTR_KEY, '1'); } catch (_ptrSetErr) {}
                E._clearCorruptStorageMarker();
                E._recoveringCorrupt = false;
                const _backupOk = (typeof E.continueFromSave === 'function') ? E.continueFromSave(_bak) : false;
                if (_backupOk) {
                  showToast('本地存档损坏，已直接从扩展存储备份恢复（最近一次自动保存）', 'warning', 9000);
                  return;
                }
                E._recoveringCorrupt = false;
                showToast('扩展存储里存在备份，但当前版本无法加载。请升级/重载最新脚本后再试。', 'error', 10000);
                return;
              }
            }
            // 没有可用备份：隔离损坏内容
            return (async function() {
              let _preserved = !_corruptRaw;
              if (_corruptRaw) {
                try {
                  const _qRes = await Promise.all([
                    E._IDB.set(E.STORAGE_KEY + ':corrupt:' + Date.now(), _corruptRaw),
                    E._IDB.set(E.STORAGE_KEY + ':corrupt:latest', _corruptRaw)
                  ]);
                  _preserved = !!(_qRes[0] || _qRes[1]);
                } catch (_cqE) { logWarn('corrupt.quarantine', _cqE); }
              }
              E._recoveringCorrupt = false;
              if (_corruptRaw && !_preserved) {
                // 隔离失败时保留 localStorage 原损坏内容，绝不先删后报“已隔离”。
                showToast('存档损坏且隔离写入失败：原损坏内容仍保留在 localStorage，请先导出诊断备份再重试。', 'error', 12000);
                return;
              }
              try { localStorage.removeItem(E.STORAGE_KEY); } catch (_rmE) {}
              try { localStorage.setItem(E.STORAGE_KEY + ':corrupt', '1'); } catch (_mkE) {}
              E._loadErrKind = 'none';
              showToast('⚠️ 本地存档已损坏且没有可用备份：损坏内容已隔离保存（未删除）。请从之前导出的角色卡 JSON 恢复。', 'error', 12000);
            })();
          }).catch(function(_rcErr) {
            E._recoveringCorrupt = false;
            logWarn('recoverCorruptSave', _rcErr);
            showToast('存档损坏，恢复流程异常：请手动导出/恢复角色卡 JSON', 'error', 9000);
          });
        };
  E.updateCtxBar = function updateCtxBar() {
          // ★v318.8 用户要求：原「Agent创作中 · 条目/常驻/触发 · MVU / 界面」信息行没有用，整行删掉，
          //   改为快捷指令条（由 updateQuickActions 渲染到 #ctxActions）。此函数保留为空壳，
          //   因为 markDirty('ctx') 与多处调用点仍在（避免大范围改调用链）。
          return;
        };
  E.updateQuickActions = function updateQuickActions() {
          // ★v318.8 快捷指令改为顶部常驻条（替代原「Agent创作中」信息行），不再收在折叠面板里
          const qa = E.doc.getElementById('ctxActions') || E.doc.getElementById('quickActions');
          if (!qa) return;
          const p = E.progress || 0;

          // ========== Agent模式：统一快捷动作（按当前卡片缺口自适应，不分Tab）==========
          // 结构：Agent循环动作（模式切换/检查/停止/继续计划） + MVU动作 + 前端动作 + 常驻组（继续/重做/进度/写入/清空）
          const actions = [];
          const _chk = checkMvu8Entries(S.cardData);
          const _feB = E.getFrontendBeautifyRegex();
          const _feS = E.getFrontendStructuredRegexes();
          const _hasFe = !!_feB || _feS.length > 0;
          const _planPending = E.agentPlan && E.agentPlan.steps && E.agentPlan.steps.some(function(s) { return !s.done; });
          // ★ 第11轮：动作分组标签（Agent / MVU / 前端），渲染时组间插入小标签
          const _grpLabel = { agent: 'Agent', mvu: 'MVU', fe: '前端' };

          // —— 模式切换（始终显示，点击切换 Agent ⇄ 正常）——
          actions.push({
            action: 'toggle_mode',
            group: 'agent',
            icon: E.agentAutoMode ? 'bot' : 'chat',
            label: E.agentAutoMode ? 'Agent模式' : '正常模式',
            title: E.agentAutoMode
              ? '当前：Agent 模式 —— AI先理解你的意图并给出2-3个选项，你确认后才开始生成计划并自动执行。点击切换到「正常模式」'
              : '当前：正常模式 —— AI直接根据你的描述生成内容。点击切换到「Agent模式」（先理解+选项+确认再生成）',
            hl: E.agentAutoMode
          });
          // —— 检查（始终显示，独立于模式）——
          actions.push({
            action: 'start_check',
            group: 'agent',
            icon: 'target',
            label: '检查',
            title: '全面检查创作进度：逐项核对角色卡主体 / MVU 8步工作流 / 前端界面，输出待办计划并由Agent自动逐步执行'
          });
          // —— Agent循环状态（循环中/有待续计划时才显示）——
          if (E.agentLoopActive) {
            actions.push({
              action: 'stop_agent',
              group: 'agent',
              icon: 'close',
              label: '停止Agent',
              title: '在当前步骤完成后停止自动执行（成果保留，剩余步骤可随时继续）',
              hl: true
            });
          } else if (_planPending) {
            actions.push({
              action: 'resume_agent',
              group: 'agent',
              icon: 'play',
              label: '继续执行计划',
              title: '继续自动执行未完成的Agent计划（剩余' + E.agentPlan.steps.filter(function(s) { return !s.done; }).length + '步）',
              hl: true
            });
          }
          // —— MVU动作（按8步状态自适应）——
          if (!_chk.all7Done) {
            if (_chk.doneCount === 0) {
              actions.push({
                action: 'init_var',
                group: 'mvu',
                icon: 'code',
                label: '生成MVU变量系统',
                title: '启动MVU 8条工作流：从第1条zod变量结构脚本开始批量生成（一次回复输出全部缺失条目）'
              });
            } else {
              actions.push({
                action: 'continue_mvu',
                group: 'mvu',
                icon: 'play',
                label: '继续MVU工作流',
                title: '继续生成下一条MVU条目（当前' + _chk.doneCount + '/7）'
              });
            }
          } else if (!_chk.has8) {
            actions.push({
              action: 'start_sb',
              group: 'mvu',
              icon: 'sliders',
              label: '生成状态栏HTML',
              title: '前7条已完成，生成第8条MVU状态栏HTML（正则6）'
            });
          } else {
            actions.push({
              action: 'mvuPreview',
              group: 'mvu',
              icon: 'eye',
              label: '预览状态栏',
              title: '沙箱预览MVU状态栏渲染效果'
            });
            actions.push({
              action: 'reset_sb',
              group: 'mvu',
              icon: 'trash',
              label: '清除状态栏'
            });
          }
          // —— 前端动作（按产物状态自适应）——
          if (!_hasFe) {
            actions.push({
              action: 'generate_frontend',
              group: 'fe',
              icon: 'layers',
              label: '生成前端界面',
              title: '描述想要的界面效果（正文美化 / 结构化数据面板），AI自动判断生成对应正则+世界书条目'
            });
          } else {
            actions.push({
              action: 'preview_frontend',
              group: 'fe',
              icon: 'eye',
              label: '预览界面',
              title: '在沙箱预览界面渲染效果（正文美化 + 数据面板）'
            });
            actions.push({
              action: 'generate_frontend',
              group: 'fe',
              icon: 'refreshCycle',
              label: '重新生成界面'
            });
            actions.push({
              action: 'reset_frontend',
              group: 'fe',
              icon: 'trash',
              label: '清除界面正则'
            });
          }
          // ★ 新增：EJS 动态脚本快捷入口（始终显示）
          actions.push({
            action: 'ejs',
            group: 'agent',
            icon: 'code',
            label: '写EJS脚本',
            title: '根据变量/条件动态加载内容（多阶段人设组 / 装饰器 / 注入）'
          });
          let h = '';
          // ★ 第11轮：渲染时按 group 插入小组标签（Agent / MVU / 前端），组切换处加分隔标签
          let _lastGrp = '';
          actions.forEach(function(a) {
            const g = a.group || '';
            if (g && g !== _lastGrp) {
              const _gl = _grpLabel[g] || g;
              h += '<span class="qa-group-label" data-grp="' + g + '">' + _gl + '</span>';
              _lastGrp = g;
            }
            const icHtml = a.icon ? svgIcon(a.icon, 14) + ' ' : '';
            const titleAttr = a.title ? (' title="' + a.title.replace(/"/g, '&quot;') + '"') : '';
            const ariaLabel = a.title ? (' aria-label="' + a.title.replace(/"/g, '&quot;') + '"') : '';
            h += '<button class="quick-btn' + (a.hl ? ' hl' : '') + '" data-action="' + a.action + '"' + titleAttr + ariaLabel + '>' + icHtml + a.label + '</button>';
          });
          // 常驻指令组：继续 / 重做上一条 / 查看进度
          h += '<span class="qa-cmd-sep"></span>';
          h += '<button class="qa-mini qa-cmd" data-action="continue" title="一键发送「继续」，让AI接着上一步输出">' + svgIcon('play', 13) + ' 继续</button>';
          h += '<button class="qa-mini qa-cmd" data-action="redo" title="撤销并重新生成最后一条AI回复（自动回滚该次卡片修改）">' + svgIcon('refreshCycle', 13) + ' 重做</button>';
          h += '<button class="qa-mini qa-cmd" data-action="summary" title="让Agent梳理当前已完成内容、缺口与下一步">' + svgIcon('gauge', 13) + ' 查看进度</button>';
          // ★v3.1.12：写入酒馆已移到顶栏，这里只留「清空」
          h += '<button class="qa-mini" id="clearChatBtn" title="清空对话记录（不影响角色卡内容）">' + svgIcon('trash', 14) + ' 清空</button>';
          // 迭代1·H3：幂等哨兵
          if (h === E._lastActionsHtml) return;
          E._lastActionsHtml = h;
          qa.innerHTML = h;
          const btns = qa.querySelectorAll('.quick-btn');
          for (let i = 0; i < btns.length; i++) {
            btns[i].addEventListener('click', function() {
              E.handleQuickAction(this.getAttribute('data-action'));
            });
          }
          // 常驻指令按钮绑定
          const cmdBtns = qa.querySelectorAll('.qa-cmd');
          for (let ci2 = 0; ci2 < cmdBtns.length; ci2++) {
            cmdBtns[ci2].addEventListener('click', function() {
              E.handleQuickAction(this.getAttribute('data-action'));
            });
          }
          E.bindToolbarButtons();
        };




        // 绑定导出/清空按钮（位于 quick-actions 内，每次重建后需重新绑定）
        E.bindToolbarButtons = function bindToolbarButtons() {
          const saveBtn = E.doc.getElementById('saveBtn');
          // ★v3.1.12 顶栏按钮常驻，避免每次重建快捷条都叠加一次监听
          if (saveBtn && !saveBtn.__cwSaveBound) {
            saveBtn.__cwSaveBound = true;
            saveBtn.addEventListener('click', function() {
              try { E.saveCharacter(); } catch (err) { logError('topbar.save', err, '写入酒馆失败：' + (err && err.message ? err.message : '未知错误')); }
            });
          }
          // ★3.1.29：恢复顶栏「导入角色卡」按钮绑定（复用工作区同一个 showImportModal）
          const importTopBtn = E.doc.getElementById('importCardTopBtn');
          if (importTopBtn && !importTopBtn.__cwImportBound) {
            importTopBtn.__cwImportBound = true;
            importTopBtn.addEventListener('click', function() {
              try { E.showImportModal(); } catch (err) { logError('topbar.import', err, '打开导入角色卡失败：' + (err && err.message ? err.message : '未知错误')); }
            });
          }
          const clearChatBtn = E.doc.getElementById('clearChatBtn');
          if (clearChatBtn) {
            clearChatBtn.addEventListener('click', async function() {
              if (E.isGenerating) {
                showToast('⚠️ AI正在生成中，请稍后再清除', 'warning');
                return;
              }
              // ========== Agent模式：清空唯一会话的聊天记录 ==========
              const curMsgs = E.getCurrentMessages();
              if (curMsgs.length === 0) {
                showToast('对话已经是空的', 'info');
                return;
              }
              if (!(await E.uiConfirm('确定清空全部对话记录吗？\n\n角色卡内容不会被影响，仍会保留。', {
                title: '清空对话记录', okText: '清空', danger: true
              }))) return;
              E.setCurrentMessages([]);
              // ★v319.10 清空对话 = 会话边界：撤回快照/变更摘要一起清，
              //   否则新对话的消息索引会命中旧对话的快照，撤回/重试回滚出无关内容
              try { await E._clearAllRevokeSnapshots(); } catch (_csE) {}
              // ★v318.9 清空对话 = 会话结束，标题一并清掉（否则顶栏留着旧标题，还会阻止新标题生成）
              try { E._hClearSessionTitle(); } catch (_tce) {}
              // ★ 第11轮：走重渲染而非直接置空——清空后自动显示空状态引导卡（快启动入口）
              E.rerenderChatMessages();
              E.saveToStorage();
              showToast('✅ 对话已清空（角色卡内容不受影响）', 'success');
            });
          }
          // 同步禁用态（生成中）
          if (saveBtn) saveBtn.disabled = E.isGenerating;
        };
  E.handleQuickAction = async function handleQuickAction(action) {
          const input = E.doc.getElementById('chatInput');
          // 用户画像：记录快捷动作使用频次
          try { UserProfile.recordAction(action); } catch (_) {}

          // ========== Agent模式：无Tab跳转（旧 goto_mvu/goto_card 与跨Tab跳转器已移除）==========

          // —— 模式切换（Agent ⇄ 正常）——
          if (action === 'toggle_mode') {
            E.agentAutoMode = !E.agentAutoMode;
            if (typeof window !== 'undefined') window.__agentAutoMode = E.agentAutoMode;
            try { _cwLsWrite('cw_agent_auto_mode', E.agentAutoMode ? '1' : '0'); } catch (_modeLsErr) {} // ★3.1.32 记忆模式选择，刷新不回退
            E.updateQuickActions();
            showToast(
              E.agentAutoMode
                ? '✅ 已切换到「Agent模式」——AI 会先理解你的意图并给出 2-3 个选项，你确认后再开始生成'
                : '✅ 已切换到「正常模式」——AI 会直接根据你的描述生成',
              'success', 4500
            );
            return;
          }
          // —— 检查（原「自动创作」功能，独立按钮）——
          if (action === 'start_check' || action === 'auto_create') {
            if (E.isGenerating) {
              showToast('AI正在处理中，请稍候再点「检查」', 'warning');
              return;
            }
            if (E.agentLoopActive) return;
            E.startCheckFlow();
            return;
          }
          if (action === 'stop_agent') {
            E.stopAgentLoop();
            return;
          }
          if (action === 'resume_agent') {
            if (E.isGenerating) {
              showToast('AI正在处理中，请稍候再继续计划', 'warning');
              return;
            }
            E.agentLoop().catch(function(err) {
              logError('agentLoop.resume', err);
            });
            return;
          }

          // MVU专属快捷动作（Agent模式：不限Tab）
          if (action === 'start_sb') {
            // ===== 前置检查：生成状态栏前，必须先完成前7条（第8条=状态栏本身）=====
            const _chkSB = checkMvu8Entries(S.cardData);
            if (!_chkSB.all7Done) {
              E.addAssistantMsg(buildMissingMvuHint(_chkSB.missing));
              showToast('前7条未齐全：缺' + _chkSB.missingCount + '条', 'warning');
              return;
            }
            // 生成状态栏前，确保固定资产已注入（bundle.js/正则1-5等）
            E.ensureFixedMvuAssetsInCardData();
            // 让AI生成完整状态栏HTML（统一模板，写卡器自动提取保存）
            if (input) {
              input.value = '请根据已配置的MVU变量系统，生成状态栏HTML。输出一个完整的HTML文档（含CSS和JS），必须用标准模式：populateCharacterData() + getAllVariables() + eventOn(Mvu.events.VARIABLE_UPDATE_ENDED) + errorCatched。init 必须严格写成：await waitGlobalInitialized(\'Mvu\'); populateCharacterData(); eventOn(Mvu.events.VARIABLE_UPDATE_ENDED, (variables) => populateCharacterData(variables));（不要写 waitUntil——iframe 里没有这个全局）—— 回调签名是 (variables, variables_before_update)，variables 是 MvuData（含 stat_data），禁止写 data?.new_variables（恒 undefined，已渲染过的楼层不会刷新）。';
              E.handleSend();
            }
            return;
          }
          if (action === 'continue_sb') {
            // 继续状态栏生成
            if (input) {
              input.value = '继续生成状态栏';
              E.handleSend();
            }
            return;
          }
          if (action === 'continue_mvu') {
            // 继续MVU逐条生成：自动发送"继续"两个字
            if (input) {
              input.value = '继续';
              E.handleSend();
            }
            return;
          }
          if (action === 'reset_sb') {
            // 清除已生成的状态栏正则（正则6）
            if (!(await E.uiConfirm('确定清除已生成的美化状态栏正则（正则6）吗？\n\n仅删除状态栏 HTML 正则，不影响前 7 条 MVU 变量条目，可随时重新生成。', {
              title: '清除状态栏', okText: '清除', danger: true
            }))) return;
            S.cardData.extensions = S.cardData.extensions || {};
            const _rx = S.cardData.extensions.regex_scripts || [];
            for (let _m = _rx.length - 1; _m >= 0; _m--) {
              if ((_rx[_m].findRegex || '').indexOf('StatusPlaceHolder') >= 0 && _rx[_m].markdownOnly && !_rx[_m].promptOnly) {
                _rx.splice(_m, 1);
              }
            }
            S.cardData.extensions.regex_scripts = _rx;
            E.saveToStorage();
            E.renderPreview();
            E.updateQuickActions();
            E.updateCtxBar();
            showToast('✅ 已清除状态栏正则，可重新生成', 'success');
            return;
          }

          // ========== 前端界面 Tab 专属动作（统一：正文美化 + 结构化数据面板，AI自动判断类型）==========
          if (action === 'generate_frontend') {
            if (E.isGenerating) {
              showToast('AI正在处理中，请稍候再点「生成前端界面」', 'warning');
              return;
            }
            if (input) {
              if (input.value && input.value.trim()) {
                // 用户已描述想要的界面 → 直接发送
                E.handleSend();
              } else {
                // 无输入 → 填入统一引导指令（AI按描述自动判断生成正文美化或结构化数据面板）
                input.value = '请根据现有角色卡的风格，生成一个「前端界面」正则。AI根据我接下来的描述自动判断类型：\n' +
                  '- 若我描述的是正文美化（如信纸/日记/气泡等渲染风格）→ 输出 ```html 完整HTML（getMessageData + extractContent + renderPage），保存为[界面]正文美化正则，并自动生成对应世界书条目。\n' +
                  '- 若我描述的是结构化数据面板（如任务面板/论坛/状态栏等展示AI特定格式数据）→ 输出【页面名称】+【标签名】+ ```html 完整HTML（getMessageData + parseData + renderPage + handleClick），保存为[界面]页面名称正则，并生成规范AI输出的世界书条目。';
                E.handleSend();
              }
            }
            return;
          }
          if (action === 'preview_frontend') {
            // 沙箱预览所有前端界面正则（正文美化 + 结构化数据面板），参考MVU状态栏预览
            const _feB = E.getFrontendBeautifyRegex();
            const _feS = E.getFrontendStructuredRegexes();
            if (!_feB && _feS.length === 0) {
              showToast('还没有生成前端界面正则，先点「生成前端界面」', 'warning');
              return;
            }
            E.showFrontendPreview();
            return;
          }
          if (action === 'reset_frontend') {
            if (!(await E.uiConfirm('确定清除全部「前端界面」正则吗？\n\n将删除正文美化正则、结构化数据面板正则及对应的世界书条目。角色卡主体、世界书、MVU 内容不受影响，可随时重新生成。', {
              title: '清除前端界面', okText: '清除', danger: true
            }))) return;
            S.cardData.extensions = S.cardData.extensions || {};
            const _rxFe = Array.isArray(S.cardData.extensions.regex_scripts) ? S.cardData.extensions.regex_scripts : [];
            S.cardData.extensions.regex_scripts = _rxFe.filter(function(r) {
              if (!r) return true;
              const isFe = (r.id === 'frontend-beautify' || (r.scriptName || '').indexOf('[界面]') === 0);
              if (isFe) console.warn('[frontend] 清除界面正则:', r.scriptName);
              return !isFe;
            });
            E.removeBeautifyWorldInfoEntry();
            E.removeStructuredFrontendAll();
            E.saveToStorage();
            E.renderPreview();
            E.updateQuickActions();
            E.updateCtxBar();
            showToast('✅ 已清除全部前端界面正则（含世界书条目），可重新生成', 'success');
            return;
          }

          // 通用快捷指令（两个 Tab 通用）：继续 / 重做最后一条AI回复
          if (action === 'continue') {
            if (E.isGenerating) {
              showToast('AI正在处理中，请稍候再点「继续」', 'warning');
              return;
            }
            try { UserProfile.recordContinue(); } catch (_) {}
            if (input) {
              input.value = '继续';
              E.handleSend();
            }
            return;
          }
          if (action === 'redo') {
            if (E.isGenerating) {
              showToast('AI正在处理中，请稍候再点「重做」', 'warning');
              return;
            }
            const msgs = E.getCurrentMessages();
            let lastAi = -1;
            for (let ri = msgs.length - 1; ri >= 0; ri--) {
              if (msgs[ri].role === 'assistant') {
                lastAi = ri;
                break;
              }
            }
            if (lastAi < 0) {
              showToast('当前还没有AI回复可以重做', 'info');
              return;
            }
            E.regenerateAIMessage(lastAi);
            return;
          }

          // 通用动作（Agent模式：不限Tab）
          if (action === 'generate_entry') {
            // 让AI自由生成世界书条目（用户描述什么就生成什么）
            if (input) {
              input.value = '请帮我生成世界书条目。请先告诉我你想在世界书里添加什么内容（任何设定等），或者我直接根据当前进度给你建议。可以直接输出符合ST世界书JSON规范的条目（```json代码块）或用:::操作块。';
              E.handleSend();
            }
            return;
          }
          if (action === 'weight') {
            E.showWeightVisual();
            return;
          }
          if (action === 'group') {
            E.showGroupMgr();
            return;
          }
          if (action === 'mvuPreview') {
            E.showMvuStatusBarPreview();
            return;
          }
          if (action === 'generate') {
            // 新版：不再让AI生成完整JSON（旧版）。当前流程是「渐进写卡 + 写卡器自动装配 + 酒馆API」，
            // 点击「生成并写入酒馆」直接执行写入酒馆（与 qa-mini 写入酒馆按钮一致，按钮位置更显眼）。
            // Agent模式：不限Tab
            E.saveCharacter();
            return;
          }

          // ========== Agent模式：统一 Prompt 字典（合并旧三Tab字典，覆盖角色卡/MVU/前端全领域）==========
          const prompts = {
            next: '下一步我该做什么？请根据「当前创作进度总览」分析三大领域缺口（角色卡主体/世界书条目；MVU 8步工作流：' + MVU_8STEPS_SHORT + '；前端界面正则），给出2-3条具体可执行的建议，并说明每条建议会丰富哪个方向。用简洁列表呈现。',
            summary: '帮我作为写卡Agent梳理当前创作进度：\n1) 角色卡主体：名称/世界观描述/开场白/世界书条目现状\n2) MVU变量系统：按8条顺序检查完成情况（' + MVU_8STEPS_SHORT + '）\n3) 前端界面：正文美化正则与结构化数据面板状态\n4) 还缺什么、推荐的下一步。用简洁列表呈现。',
            opening: '请根据现有世界观设定生成开场白。开场白1用 ::: set first_mes（500-800字：场景描写→主角出场→冲突/悬念→结尾留钩；用 {{char}}/{{user}} 代角色与玩家名，可结合 {{time}}/{{date}}/{{random}}/{{pick}}/{{idleDuration}}/{{roll}} 等酒馆宏增强真实感，但禁止占位符/未定文案）；同时生成2条以上备选开场白用 ::: set alternate_greetings（每条300-500字、多条用单独一行---分割，与开场白1不同的场景/视角/时机；酒馆聊天界面可切换，{{charFirstMessage::N}} 可取第N条；★占位标签与MVU：若本卡是 MVU 变量系统（含 [InitVar]/<UpdateVariable> 体系），每条开场白（first_mes 与 alternate_greetings）都必须含 <UpdateVariable> 开局初始化块（<initvar>YAML</initvar> 或 <JSONPatch>），且块内结构/操作/路径严格遵循本卡第5条变量输出格式与第3条变量更新规则（JSONPatch 操作限 replace/delta/insert/remove/move，路径与 zod schema / [InitVar] 对应；规则允许的空集合/null/空串可保留，不强制非空、不编造，禁止非法 JSON 与未知操作），并以 <StatusPlaceHolderImpl/> 作为最后一行；非 MVU 卡不要手写 <StatusPlaceHolderImpl/>，保存时自动补全。所有{{宏}}必须成对闭合，块尾单独一行:::收尾）。全部用:::操作块输出。',
            generate_entry: '请帮我自由生成世界书条目（不限制标签前缀，用户要什么就生成什么）。只用:::upsert操作块输出，生成/修改条目时按需填写会影响生效的字段（触发型必填 keys/constant=false，常驻型 constant=true，需要自定义位置的写 position/depth/order/selectiveLogic/probability 等），其余保持默认；正文用YAML中文格式。★优先级智能分配：按条目类型选 position 与 constant——世界观/底层规则/人设总纲/系统条目→constant=true 常驻(position=0或4,order 60~120)；人物/NPC/地点档案→position=1(人物档案区,order 100~150)；当前剧情/任务/实时状态→position=4(at_depth,低depth,order 150~250,常驻)；示例→position=5~6；作者注→2~3；注入点→7。同一张卡体现层级差异，严禁全部堆在 position=1 且非常驻。',
            init_var: '请帮我设计MVU变量系统（注意：变量相关内容一律走MVU体系，不要做成普通条目）：先收集我的变量需求（角色/世界观/场景/需要追踪什么状态）；若我已说清需求或让你看着办，则按8条固定顺序**一次回复批量生成全部条目**（第1条zod脚本→第7条占位提醒连续输出，前7条完成后可继续生成第8条状态栏HTML）。\n' +
              '★条目命名铁律：第2条 [InitVar]初始变量、第3条 [mvu_update]变量更新规则、第4条 变量列表（无前缀）、第5条 [mvu_update]变量输出格式、第6条 [mvu_update]变量输出格式强调、第7条 <状态栏>占位符提醒——comment 必须逐字使用这些标准名，**严禁 [MVU] 或任何其他自创前缀**（否则写卡器无法自动归类、会重复堆积、mvu_update 分流失效）。\n' +
              '★正文输出铁律：各条目的 YAML 正文**直接写在 ::: upsert 块内**（::: 行后直接跟 YAML），禁止输出独立 ```yaml / ```json 代码块、禁止 content: | 前缀、禁止 ```yaml / ```json 围栏包正文（正文在操作块外=条目存成空内容、预览多一个代码折叠栏；正文一律 YAML 结构，禁止 JSON 结构）。' +
              '★初始值中性化铁律：第1条 zod schema 字段默认值与第2条 InitVar 初始值一律中性——数字=0（zod 用 prefault(0)）、字符串/布尔/对象/数组=null（zod 必须 `z.string().nullable().prefault(null)` 这样写，先 .nullable() 再 .prefault(null)）；**严禁编造具体剧情数值**（好感度/地点/余额等），字段全量列出但初始值留空，具体值由游玩时剧情更新填充。',
            var_update_rule: '请检查当前MVU系统已有的条目，按8条固定顺序从缺失的第一条开始补齐，**一次回复批量输出所有缺失条目**（已存在的不重复生成）；前7条全部完成后才生成第8条状态栏。\n' +
              '★条目命名铁律：comment 必须用标准名——[InitVar]初始变量 / [mvu_update]变量更新规则 / 变量列表(无前缀) / [mvu_update]变量输出格式 / [mvu_update]变量输出格式强调 / <状态栏>占位符提醒；**严禁 [MVU] 等自创前缀**。' +
              '★初始值中性化铁律：补齐/新建条目时，第2条 InitVar 初始值与第1条 zod schema 字段默认值一律中性——数字=0、字符串/布尔/对象/数组=null（zod 写 `z.string().nullable().prefault(null)`：null 默认值必须配 .nullable()，否则开局报「期望 string，实际接收 null」）；严禁编造具体剧情数值，具体值由游玩时剧情更新填充。',
            generate_frontend: '请根据现有角色卡风格设计一个前端界面。AI根据我的需求自动判断类型：若为正文美化（信纸/日记/气泡等）输出```html完整HTML（getMessageData+extractContent+renderPage）；若为结构化数据面板（任务面板/论坛/状态栏等）输出【页面名称】+【标签名】+```html完整HTML（getMessageData+parseData+renderPage+handleClick）。写卡器会自动保存为正则并生成世界书条目。',
            // ★ 修改：EJS 快捷动作 → 30/31 两阶段流程
            //   阶段一：设计（只输出 <EJS多阶段人设创作提示词>，不出代码）
            //   多阶段人设 = 1 控制器（启用）+ N 阶段条目（禁用）分组交付
            ejs:
              '请帮我创建一个 EJS 动态内容控制器。先判断属于下列哪一种场景（一次只做一种）：\n\n' +
              '① **单角色多阶段人设**（30/31 两阶段）—— 根据好感度/阶段/等级等变量切换人设文字。\n' +
              '   · 阶段一：先输出 `<EJS多阶段人设创作提示词>`（text 代码块），我确认后再编译。\n' +
              '   · 阶段二：**控制器 + 全部阶段条目一律用 ::: upsert 操作块输出**（控制器 constant=true，阶段条目 enabled=false）。\n' +
              '   · ⚠️ 禁止输出：【阶段条目】标注行、末尾 yaml 清单、"### 二、阶段条目群"之类小标题。\n' +
              '   · 命名统一前缀：角色名_阶段控制器 / 角色名_阶段01_陌生接触期 / …\n' +
              '② **@@preprocessing 动态关键词激活** —— 生成关键词去激活其他绿灯条目（如节日活动）。\n' +
              '③ **@@if 简洁条件条目** —— 单行条件排除条目内容（无需写 <% %>）。\n' +
              '④ **@@iframe 隔离渲染界面** —— 楼层末尾挂状态栏，样式不污染全局。\n' +
              '⑤ **@INJECT Prompt 注入** —— 以独立 {role,content} 消息精确插入提示词（比世界书条目更精准）。\n\n' +
              '【第一步：先确认场景，再确认材料】\n' +
              '1. 先确认用哪个场景（若我不明确说，请根据我的需求描述推荐一个）。\n' +
              '2. 场景① 需要我重新粘贴最新 [InitVar] 和 [mvu_update] 变量更新规则。\n' +
              '3. 场景②/③ 需要我确认触发条件（日期/天气/关键词/变量路径）。\n' +
              '4. 场景④ 需要我确认要展示哪些内容、UI 风格。\n' +
              '5. 场景⑤ 需要我确认注入位置（pos/target/regex）与插入文本。\n\n' +
              '【第二步：按场景输出】\n' +
              '· 场景①（多阶段人设组）：\n' +
              '  a) 先输出 `<EJS多阶段人设创作提示词>`（text 代码块），我确认后再进入编译。\n' +
              '  b) 编译阶段：\n' +
              '     - 控制器用 `::: upsert 角色名_阶段控制器` 操作块输出（constant=true，content 里放 `<#escape-ejs>...</#escape-ejs>` 包裹的控制器代码）；\n' +
              '     - 然后**为每个阶段各输出一个 `::: upsert 角色名_阶段NN_xxx` 操作块**（enabled=false；正文为阶段纯文本，可含 {{char}}/{{user}}/{{time}} 宏，不得含 <% 或 %>）；\n' +
              '     - ⚠️ 禁止输出【阶段条目】标注行、末尾 yaml 清单、"### 二、阶段条目群"之类小标题——写完 ::: 操作块就停。\n' +
              '     ⚠️ 不要把全部阶段塞进一个 EJS 条目——阶段正文与控制器必须**分条存储**。\n' +
              '· 场景②：输出 @@preprocessing + 条件代码（用 <#escape-ejs> 包裹）。\n' +
              '· 场景③：输出 @@if + 单行条件条目内容。\n' +
              '· 场景④：输出 @@render_after + @@iframe + @@if + HTML。\n' +
              '· 场景⑤：输出 @INJECT ... + 注入文本（并明确提示该条目需设 enabled=false）。\n\n' +
              '【通用要求】\n' +
              '- 变量路径必须带 stat_data. 前缀；字字对应 MVU 中定义的路径。\n' +
              '- 控制器内允许 getvar + getwi；禁止 activewi/setvar/injectPrompt/装饰器/import/fetch。\n' +
              '- 阶段条目是纯文本，不得含 <% 或 %>。\n' +
              '- 控制器里每个 getwi 的目标条目名，必须与下方阶段条目代码块的名称、yaml 清单里的名称**逐字一致**。\n' +
              '- 不要输出第二个角色/脚本/正则/安装说明/备用版本。'
          };
          if (prompts[action] && input) {
            // ⚠️修复：生成期间禁止触发——整段提示词不再填入输入框
            if (E.isGenerating) {
              showToast('AI正在处理中，请稍候再点「' + action + '」', 'warning');
              return;
            }
            // ★修复#11：快捷动作改为标志位注入——指令存入 window.__cwQuickAction，
            // 由 buildPrompt 注入到系统侧（agentDirective），不再把 500+ 字系统指令写进用户消息（避免污染对话历史/让用户困惑）
            try { window.__cwQuickAction = { action: action, prompt: prompts[action] }; } catch (_) {}
            if (input.value && input.value.trim()) {
              // 用户已有输入 → 正常发送，动作指令作为系统侧补充
              E.handleSend();
            } else {
              input.value = '（快捷动作：' + action + '）';
              E.handleSend();
            }
          }
        };


        // ★v317：reasoning 随消息独立字段持久化（deepseek-harness：reasoning 块随消息保存）
        E.addAssistantMsg = function addAssistantMsg(content, reasoning) {
          // ★v317 旧存档迁移（与 appendMsg 同一判据）：本写卡器旧版前缀 `<thinking>…</thinking>` → reasoning 字段，
          //   push 前剥离，避免思考标签残留在存档与提示词上下文里
          if (reasoning === undefined || reasoning == null) {
            const _lgM = String(content == null ? '' : content).match(/^\s*<thinking>([\s\S]*?)<\/thinking>\s*/i);
            if (_lgM && _lgM[1] && _lgM[1].trim()) {
              reasoning = _lgM[1].trim();
              content = String(content).slice(_lgM[0].length);
            }
          }
          // 队列模式：不立即显示，收集到队列
          if (E._aiChatQueueMode) {
            E._aiChatNotesQueue.push(content);
            return;
          }
          // ========== Agent 模式：写入唯一会话的聊天记录数组 ==========
          const curMsgs = E.getCurrentMessages();
          const _newMsg = {
            role: 'assistant',
            content: content,
            time: Date.now()   // ★第18轮：消息时间戳
          };
          if (reasoning != null && String(reasoning).trim()) _newMsg.reasoning = String(reasoning).trim();
          try {
            if (window.__cwCtxPending) { _newMsg._ctxStart = String(window.__cwCtxPending); window.__cwCtxPending = null; }
            if (window.__cwCtxEndPending) { _newMsg._ctxEnd = true; window.__cwCtxEndPending = false; }
          } catch (_ctxE) {}
          try {
            if (window.__cwLastReasoningMs && Number(window.__cwLastReasoningMs) > 0) {
              _newMsg.reasoningMs = Number(window.__cwLastReasoningMs);
              window.__cwLastReasoningMs = 0;
            }
          } catch (_rms) {}
          curMsgs.push(_newMsg);
          E.appendMsg('assistant', content, curMsgs.length - 1, reasoning);
          E.saveToStorage();
          scheduleCtxBarUpdate();
        };
  E.addUserMsg = function addUserMsg(content, attachments) {
          // ★v227：用户主动发言一定跳到底部（哪怕此前在往上翻）
          E._chatStick = true;
          // ========== Agent 模式：写入唯一会话的聊天记录数组 ==========
          const curMsgs = E.getCurrentMessages();
          const _userMsg = {
            role: 'user',
            content: content,
            time: Date.now()   // ★第18轮：消息时间戳（渲染 HH:MM；旧消息无 time 时省略）
          };
          // ★v318.4：文件附件随消息持久化（只存已提取文本 + 元信息，已按上限截断）
          if (attachments && attachments.length) {
            _userMsg.attachments = attachments.map(function(a) {
              return { name: String(a.name || ''), size: a.size || 0, kind: a.kind || 'text', text: String(a.text || ''), note: a.note || '' };
            });
          }
          curMsgs.push(_userMsg);
          E.appendMsg('user', content, curMsgs.length - 1);
          // ★反馈语料：把用户这条消息回填到最近被撤回/重试的样本（用户不满原因的最强信号）
          try { UserProfile.attachNextMessage(content); } catch (_) {}
          // 撤回/重试后用户发新消息 = 当前 cardData 是用户最终接受的基线，立即回填 acceptedContent
          try {
            const _curEntries = (S.cardData.character_book || {}).entries || [];
            const _curMap = {};
            _curEntries.forEach(function(e) {
              if (e && e.comment) _curMap[String(e.comment)] = String(e.content || '');
            });
            const _tab = E._snapTabKey();
            UserProfile.attachAcceptedContent(_curMap, _tab);
            UserProfile.attachAcceptedFields({
              name: S.cardData.name || '',
              description: S.cardData.description || '',
              personality: S.cardData.personality || '',
              scenario: S.cardData.scenario || '',
              first_mes: S.cardData.first_mes || '',
              mes_example: S.cardData.mes_example || '',
              creator_notes: S.cardData.creator_notes || ''
            }, _tab);
          } catch (_acErr) { logWarn('addUserMsg.accepted', _acErr); }
          E.saveToStorage();
        };
}

export async function run(E) {


        // ★v318.4 P0-1：记录本次加载失败的类别（'none' | 'corrupt' | 'error'），
        //   供启动流程区分"没有存档"与"存档损坏"——后者绝不能静默当空白处理。
        E._loadErrKind = 'none';


        // ★v318.4 P0-1：损坏存档恢复流程
        //   ① 先读 IndexedDB 里同一 key 的备份（每次保存双写，通常就是上一份好数据）；
        //   ② 备份可用 → 回填 localStorage 并重新恢复；
        //   ③ 备份不可用 → 把损坏内容隔离到 IDB（绝不直接删除，也不让后续自动保存覆盖它），
        //      明确提示用户"可以从之前导出的角色卡 JSON 恢复"。
        E._recoveringCorrupt = false;
  E._corruptRecoveryTried = false;
  try {
          window.__cwUpdateCtxBar = function() {
            try { if (E._isEditorSessionLive()) E.updateCtxBar(); } catch (_) {}
          };
        } catch (_) {}


        // 队列模式：callAIChat处理期间，addAssistantMsg的调用改为收集到队列，最后合并为一条消息
        E._aiChatNotesQueue = [];
  E._aiChatQueueMode = false;
}
