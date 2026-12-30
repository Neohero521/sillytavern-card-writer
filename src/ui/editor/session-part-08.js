import { _ctxMarkEndPending } from '../../ai/context-window.js';
import { CwAI } from '../../ai/cwai.js';
import { _cwCloseUnclosedAngleTags } from '../../ai/truncation.js';
import { SCRIPT_ID } from '../../core/meta.js';
import { S } from '../../core/state.js';
import { logError, logWarn, showToast } from '../../core/toast.js';
import { cwTrimThinkOpMarkers } from '../../core/validate.js';
import { _hComputeChanges } from '../../harness/changes.js';
import { _hGoalRoundTicked, _hLoadGoal, _hSaveGoal } from '../../harness/goal.js';
import { _hOpId, _hTrackRepeat } from '../../harness/observe.js';
import { _H_OP_COUNT_LIMIT, _H_OP_TIME_LIMIT_MS } from '../../harness/parse.js';
import { _hSnapshotBefore } from '../../harness/persona.js';
import { _PERM_RISK_HIGH, _hPermissionCheck, _hPushCheckpoint, _hStatsAddOp } from '../../harness/report.js';
import { _HARNESS_STATE } from '../../harness/state.js';
import { UserProfile } from '../../profile/user-profile.js';
import { _stripOuterBrackets } from '../../worldbook/names.js';
import { _stripCodeFence } from '../../worldbook/normalize.js';
export function defs(E) {


        // ===== 停止Agent循环（当前AI调用无法中断，本步完成后停止）=====
        E.stopAgentLoop = function stopAgentLoop() {
          if (!E.agentLoopActive) return;
          try { _ctxMarkEndPending(); } catch (_ctxStop) {}
          E.setAgentLoop(false);
          showToast('⏹ 将在当前步骤完成后停止Agent', 'info');
          E.updateQuickActions();
        };


        // ===== 检查入口：全面检查创作进度，输出待办计划 → agentLoop 自动执行 =====
        E.startCheckFlow = async function startCheckFlow() {
          if (E.isGenerating || E.agentLoopActive) return;
          const input = E.doc.getElementById('chatInput');
          if (!input) return;
          // ★v3.1.23 修复：点「检查」不再直接发送并自动执行——先弹确认，
          //   且不再预置 __cwAllowAgentPlan（旧逻辑会把计划当作已确认，报告一出来就自动跑 Agent 循环）。
          //   现在流程：确认启动 → AI 出检查报告+计划 → 用户在对话里回复「确认」→ 才开始逐步执行。
          const _ok = await E.uiConfirm(
            '将发送「全面检查」指令：AI 先输出检查报告与待办计划，本轮不会自动执行；你回复「确认」后才会开始逐步修改。是否继续？',
            { title: '启动全面检查', okText: '开始检查', cancelText: '取消' }
          );
          if (!_ok) return;
          input.value =
            '请作为写卡Agent执行一次全面检查。\n\n' +
            '【检查范围 · 逐项核对「当前创作进度总览」】\n' +
            '1. 角色卡主体：名称 / 世界观描述 / 开场白 / 备选开场白 / 世界书条目（数量、覆盖、触发词、字段配置、正文格式）\n' +
            '2. MVU 变量系统 8 步：zod脚本 / [InitVar] / 更新规则 / 变量列表 / 输出格式 / 格式强调 / 占位提醒 / 状态栏HTML\n' +
            '3. 前端界面：[界面]正文美化 / [界面]X 结构化面板 / 对应世界书条目\n\n' +
            '【输出要求 · 本轮只做检查报告，不生成任何内容】\n' +
            '★ 本轮不输出 :::操作块 / ```html 代码块（写了会被剥离）。\n' +
            '★ **报告末尾请追加 <agent_plan>...</agent_plan> 计划块**：把待办拆成 2-8 个小步骤（每步只做一小块，如"生成世界观总纲"、"加主角条目"、"补 MVU 第1条 zod脚本"）。写卡器会自动逐步执行。\n' +
            '★ 按简明报告模板输出：\n' +
            '   🎯 我理解你想要：一句话\n' +
            '   📌 当前卡现状：有几条条目、缺什么（1-2 句）\n' +
            '   📋 新增条目（X 条）：条目名 + 一句话说明\n' +
            '   ✏️ 修改内容（有则写）\n' +
            '   🔧 优先级安排：一句话\n\n' +
            '★ 报告末尾以"请回复「确认」开始执行，或指出需要调整的地方。"收尾，然后停止。\n' +
            '★ 用户回复"确认"后，写卡器会自动调用 Agent 循环逐步执行你列出的计划——所以你**必须**在报告末尾输出 <agent_plan>…</agent_plan>。';
          // ★v3.1.23：不再预置 __cwAllowAgentPlan——计划必须等用户明确回复「确认」才启动 Agent 循环
          E.handleSend();
        };


        // ===== 客户端提示器（★松绑1.1/1.2）：不再拦截、不再强制报告 =====
        // 本函数只输出一个"提示信号"给用户：返回 true 只用于弹 Toast，
        // **不设置任何全局标记、不干预 AI**。判档权完全在 AI（agentIdentity"需求评估"段）。
        E._suggestReport = function _suggestReport(text, cd) {
          if (!text) return false;
          const t = String(text).trim();
          if (!t) return false;
          // 明确的"跳过确认" → 不提示
          if (/(直接做|别问了|你看着办|你自己决定|不要问|直接生成|立即执行|马上做|开始吧|不用确认|无需确认|我自己看|我自己处理)/.test(t)) return false;
          // 确认语 → 不提示
          if (/^(确认|开始|OK|ok|可以|go|Go|做吧|执行|同意|好的|好|行|我选择\s*[:：])/i.test(t)) return false;

          // 空卡：只有整套级别才提示（其余放行，让 AI 自主判断）
          const isBlank = !cd || (
            !String(cd.name || '').trim() &&
            !String(cd.description || '').trim() &&
            (!cd.character_book || !cd.character_book.entries || cd.character_book.entries.length === 0) &&
            !String(cd.first_mes || '').trim()
          );
          if (isBlank) {
            return /(整套|全套|一整套|全量|一次做完|全部做完)/.test(t);   // ★P2-18：删"从零/完整角色卡/完整世界观"等高频词
          }

          // 有卡：只在出现"整套/全量/从头/全部重写"这类极限词时提示
          return /(整套体系|整体重构|全部重写|全量替换|整张卡重做)/.test(t);   // ★P2-18：删"从头重做/完整角色卡/完整世界观"
        };
  E.analyzeWritingPreferences = async function analyzeWritingPreferences(force, source) {
          // ★ 修复 Bug3（v2）：非 force 调用必须显式传白名单 source（含 undefined/null/空串 一律拒绝）。
          // 原逻辑 `source !== undefined && source !== null && !_ALLOWED_SOURCES[source]` 允许"未传 source"绕过白名单，
          // 任何调用点只要漏传参数就会静默触发 AI 分析，用户感知为"打开 / 关闭工具自动分析写作偏好"。
          // 修复后：只有显式传入 'manual' / 'save-character' / 'export-json' 才允许执行。
          const _ALLOWED_SOURCES = { 'manual': 1, 'save-character': 1, 'export-json': 1 };
          if (!force) {
            if (!source || !_ALLOWED_SOURCES[source]) {
              try { console.log('[偏好分析] 双重守卫：非白名单来源「' + source + '」已拒绝（仅允许 manual / save-character / export-json）'); } catch (_) {}
              return;
            }
          }
          if (E.isGenerating || E._analyzingPrefs) return;
          let un;
          try { un = UserProfile.getUnanalyzedFeedback(); } catch (_) { return; }
          const minSamples = force ? 1 : 2;
          if (!un || un.length < minSamples) {
            showToast(
              force
                ? '还没有可分析的反馈样本，先撤回/重试一次 AI 修改再试'
                : '反馈样本还太少（当前 ' + (un ? un.length : 0) + ' 条，至少 2 条），再多撤回/重试几次后再分析',
              'info', 4000
            );
            return;
          }
          E._analyzingPrefs = true;
          // 分层采样：按 kind 分组，保证不同动作类型都被看到
          const _byKind = {};
          un.forEach(function(f) { (_byKind[f.kind] = _byKind[f.kind] || []).push(f); });
          const _kinds = Object.keys(_byKind);
          const _perKind = Math.max(3, Math.floor(20 / Math.max(1, _kinds.length)));
          let _picked = [];
          _kinds.forEach(function(k) {
            _picked = _picked.concat(_byKind[k].slice(-_perKind));
          });
          _picked.sort(function(a, b) { return (a.ts || 0) - (b.ts || 0); });
          const samples = _picked.slice(-20).map(function(f) {
            const s = {
              动作: (function() {
                const K = {
                  'revoke': '撤回',
                  'retry': '重做',
                  'edit': '人工编辑',
                  'user-rewrite': '用户重写自己的消息',
                  'accepted': '保留并写入酒馆',
                  'manual-delete': '预览面板手动删除条目',
                  'manual-delete-batch': '预览面板批量删除条目',
                  'manual-disable-batch': '预览面板批量禁用条目',
                  'manual-enable-batch': '预览面板批量启用条目'
                };
                return K[f.kind] || f.kind;
              })()
            };
            if (f.changeSummary) s['AI本次实际改动'] = f.changeSummary;
            if (Array.isArray(f.entryPairs) && f.entryPairs.length > 0) {
              s['内容对照'] = f.entryPairs.map(function(pr) {
                const out = { 条目: pr.name, 动作: pr.action };
                if (pr.before) out['用户认可的版本(或旧版)'] = pr.before;
                if (pr.after) out['AI给的版本(或新版)'] = pr.after;
                return out;
              });
            }
            if (f.aiReply) s['AI回复片段'] = f.aiReply.slice(0, 1200);
            if (f.userNextMsg) s['用户随后说'] = f.userNextMsg.slice(0, 600);
            if (f.userEdit) s['用户把内容改成'] = f.userEdit.slice(0, 1200);
            return s;
          });
          // 按 semantics 分组，让 AI 明白每对的"哪边是用户要的"
          const _grouped = { 'ai-vs-user': [], 'baseline-vs-ai': [], 'baseline-vs-accepted': [], 'user-rejected': [], 'other': [] };
          _picked.forEach(function(f) {
            (f.entryPairs || []).forEach(function(pr) {
              const sem = pr.semantics || 'baseline-vs-ai';
              const g = _grouped[sem] ? sem : 'other';
              _grouped[g].push({
                条目: pr.name,
                动作: pr.action,
                before: pr.before,
                after: pr.after,
                acceptedContent: pr.acceptedContent || ''
              });
            });
          });
          const _semDesc = {
            'ai-vs-user': '【AI vs 用户手改】before=AI 原版；after=用户手改成。→ **after 是金标准**，before 是要避免的',
            'baseline-vs-ai': '【基线 vs AI 版】before=AI 修改前；after=AI 修改后（被撤回/重试的）。→ **after 是被拒版本**；**acceptedContent（若有）是用户最终接受的金标准**；从 after→acceptedContent 的差异提取规则',
            'baseline-vs-accepted': '【基线 vs 最终接受版】before=AI 介入前；after=用户最终保留并写入酒馆的版本。→ **after 是金标准**',
            'user-rejected': '【用户主动删除/禁用】before=被删内容。→ before 是要避免的',
            'other': '（语义未知，谨慎参考）'
          };
          const _payload = { 动作汇总: samples.map(function(s) { return s.动作; }), 按语义分组: {} };
          Object.keys(_grouped).forEach(function(k) {
            if (_grouped[k].length === 0) return;
            _payload.按语义分组[k] = { 说明: _semDesc[k], 对照: _grouped[k].slice(0, 8) };
          });
          const _plainSamples = samples.filter(function(s) {
            return !s['内容对照'] || s['内容对照'].length === 0;
          }).slice(0, 5);

          const prompt =
            '你是写作偏好分析师。你将看到用户对 AI 写卡产出的反馈样本，需要从中提炼**可执行的写作规约**。\n\n' +
            '【核心要求】\n' +
            '1. 只从样本出发，禁止凭空推断。\n' +
            '2. 每条规则必须**可执行**（祈使句，具体到"写/不写什么"，禁止"用户喜欢简洁"这类空话）。\n' +
            '3. 每条规则必须带 `evidence`：从样本里引用一句具体差异（≤30字），便于用户审核。\n' +
            '4. 输出规则条数：avoid 3-8 条，prefer 3-8 条。\n' +
            '5. 每条带 category ∈ {writing, structure, fields, scale, general}。\n\n' +
            '【如何读对照】严格按每组"说明"判断哪边是用户要的：\n' +
            '- ai-vs-user：after 是用户要的\n' +
            '- baseline-vs-ai：after 是被拒的；acceptedContent（若有）才是用户要的\n' +
            '- baseline-vs-accepted：after 是用户认可的\n' +
            '- user-rejected：before 是要避免的\n' +
            '⚠️ 严禁把"被拒版"当成用户要的。\n\n' +
            '【★★★最高优先级：acceptedContent 是金标准★★★】\n' +
            '处理 baseline-vs-ai 样本时：after=用户不满的版本（要避免）；acceptedContent=用户最终接受的版本（要模仿）。直接从 after→acceptedContent 的对比提取规则。\n' +
            '例：after="她嘴角上扬，眼里闪过光芒" / acceptedContent="她看了他一眼" → 规则：避免微表情描写。\n' +
            '禁止只产出"避免用似乎/仿佛"这类通用规则；每条规则必须能在样本里找到出处（填 evidence）。\n' +
            '如果样本只能支撑通用规则，就把 avoid/prefer 减到 2-3 条，宁缺毋滥。\n\n' +
            '【重点维度】句子长短/段落密度；比喻/微表情/心理/环境描写；对话比例与语气描写；YAML结构与条目长度；触发词数量；开场白开场方式；dark/nsfw 尺度。\n\n' +
            '【输出格式】严格 JSON，无多余文字：\n' +
            '{ "avoid": [{"text":"...","category":"structure","evidence":"..."}], "prefer": [{"text":"...","category":"writing","evidence":"..."}] }\n\n' +
            '【样本数据】\n' +
            JSON.stringify(_payload, null, 2) +
            (_plainSamples.length ? '\n\n【无对照的辅助样本】\n' + JSON.stringify(_plainSamples, null, 2) : '');
          showToast('正在分析你的写作偏好（' + samples.length + ' 条样本）…', 'info', 4000);
          try {
            // 复用底层 callAI，避免污染聊天流
            const raw = await CwAI.call(prompt);
            const parsed = E.extractJSON(raw);
            const rules = (parsed && typeof parsed === 'object') ? parsed : null;
            if (!rules || (!Array.isArray(rules.avoid) && !Array.isArray(rules.prefer))) {
              showToast('分析结果无法解析，本次未写入规约', 'warning', 4000);
              return;
            }
            UserProfile.mergeWritingRules(rules);
            UserProfile.markFeedbackAnalyzed();
            const n = (rules.avoid ? rules.avoid.length : 0) + (rules.prefer ? rules.prefer.length : 0);
            // 把提炼结果回显到对话，让用户看到并可否决
            try {
              const _avoid = (rules.avoid || []).slice(0, 6).map(function(r, i) {
                return '  ' + (i + 1) + '. [避免] ' + (r.text || r) + (r.evidence ? '  ←' + r.evidence : '');
              }).join('\n');
              const _prefer = (rules.prefer || []).slice(0, 6).map(function(r, i) {
                return '  ' + (i + 1) + '. [偏好] ' + (r.text || r) + (r.evidence ? '  ←' + r.evidence : '');
              }).join('\n');
              E.addAssistantMsg(
                '🧠 从你的历史反馈中提炼了 ' + n + ' 条写作规约，今后写卡会自动遵守：\n\n' +
                (_avoid ? '【避免】\n' + _avoid + '\n\n' : '') +
                (_prefer ? '【偏好】\n' + _prefer + '\n\n' : '') +
                '不认可的规则可在「工作区 → 我的习惯 → 写作规约」逐条删除。'
              );
            } catch (_echoErr) { logWarn('analyze.echo', _echoErr); }
            showToast('✅ 已从反馈中提炼 ' + n + ' 条写作规则，今后写卡会自动遵守', 'success', 6000);
          } catch (e) {
            logError('analyzeWritingPreferences', e);
            showToast('分析失败：' + (e && e.message ? e.message : ''), 'error', 5000);
          } finally {
            E._analyzingPrefs = false;
          }
        };


        // 统一的"检查是否值得自动分析"入口
        // ★ 修复（Bug3 + 用户要求）：只允许「写入酒馆(save-character)」和「导出JSON(export-json)」两个触发点，
        //   任何其它路径（打开/关闭/AI对话结束/撤回/重试/循环等）一律 return，
        //   彻底杜绝"打开关闭工具就自动分析写作偏好"。
        //   注：用户在「我的习惯 → 立即分析」按钮里的手动触发，走的是 analyzeWritingPreferences(true)，
        //       不经过本函数，所以此处白名单无需包含 'manual'。
        E._maybeAutoAnalyze = function _maybeAutoAnalyze(trigger) {
          // ★ 修复 Bug3：白名单机制 + 显式日志，确保只有用户主动「写入酒馆 / 导出JSON」触发分析。
          //   打开/关闭/对话结束/撤回/重试/Agent循环 等路径一律不触发。
          const _ALLOWED = { 'save-character': 1, 'export-json': 1 };
          if (!trigger || !_ALLOWED[trigger]) {
            // 用 console.log（非 WRITER_DEBUG 门控），方便用户随时确认"没有触发分析"
            try { console.log('[偏好分析] 触发点「' + trigger + '」不在白名单内，跳过分析（仅允许 save-character / export-json）'); } catch (_) {}
            return;
          }
          // ★ 加固 Bug3：文档已不可见/iframe 已卸载 → 放弃分析
          try {
            const _cwDoc = window.document;
            if (!_cwDoc || _cwDoc.readyState === 'uninitialized' || !_cwDoc.body) return;
            const _pDoc = (window.parent && window.parent.document) ? window.parent.document : _cwDoc;
            if (!_pDoc || !_pDoc.getElementById(SCRIPT_ID + '-modal')) return;
          } catch (_visGuard) {}
          try {
            if (typeof UserProfile === 'undefined' || UserProfile.isDisabled()) return;
            if (E.isGenerating || E._analyzingPrefs) return;
            // 不做定时检查：shouldAnalyze() 内部有冷却，触发完全依赖事件节点。
            // 用微任务让位给当前 UI 操作完成（不是定时器），再执行分析。
            if (UserProfile.shouldAnalyze()) {
              Promise.resolve().then(function() {
                if (E.isGenerating || E._analyzingPrefs) return;
                // ★ 修复 Bug3：传入 trigger 供双重守卫校验
                E.analyzeWritingPreferences(false, trigger).catch(function(e) { logError('autoAnalyze', e); });
              });
            }
          } catch (_) {}
        };
     // ★v317.3 撤回前安全备份（一键恢复误删内容）
        E._markAccepted = function _markAccepted() {
          try { E._lastAcceptedSnapshot = JSON.parse(JSON.stringify(S.cardData)); } catch (_) {}
        };


        // 公共 accepted 采集函数：saveCharacter / exportCardJson / closeBtn 复用
        E._collectAcceptedSamples = async function _collectAcceptedSamples(source) {
          const _curTab = E._snapTabKey();
          const _accMsgs = E.getCurrentMessages();
          const _currentEntries = (S.cardData.character_book || {}).entries || [];
          const _currentMap = {};
          _currentEntries.forEach(function(e) {
            if (e && e.comment) _currentMap[String(e.comment)] = String(e.content || '');
          });
          try { UserProfile.attachAcceptedContent(_currentMap, _curTab); } catch (_atErr) { logWarn('collectAccepted.attach', _atErr); }
          try {
            const _curFields = {
              name: S.cardData.name || '',
              description: S.cardData.description || '',
              personality: S.cardData.personality || '',
              scenario: S.cardData.scenario || '',
              first_mes: S.cardData.first_mes || '',
              mes_example: S.cardData.mes_example || '',
              creator_notes: S.cardData.creator_notes || ''
            };
            UserProfile.attachAcceptedFields(_curFields, _curTab);
          } catch (_afErr) { logWarn('collectAccepted.attachFields', _afErr); }
          let _accCnt = 0;
          for (let _ai = _accMsgs.length - 1; _ai >= 0 && _accCnt < 3; _ai--) {
            if (!_accMsgs[_ai] || _accMsgs[_ai].role !== 'assistant') continue;
            const _snap = await E._pickSnapshotFor(_ai);
            if (!_snap) continue;
            const _pairs = E.buildEntryPairsFromSnapshot(_snap, _currentEntries, 'baseline-vs-accepted')
              .concat(E.buildFieldPairsFromSnapshot(_snap, S.cardData, 'baseline-vs-accepted'));
            if (!_pairs.length) continue;
            UserProfile.recordFeedback({
              kind: 'accepted',
              semantics: 'baseline-vs-accepted',
              entryPairs: _pairs.slice(0, 6),
              aiReply: String(_accMsgs[_ai].content || '').slice(0, 1500)
            });
            _accCnt++;
          }
          if (_accCnt > 0) {
            // ★ 修复 Bug3：分析触发彻底从采集函数剥离——采集只负责采集，触发交给调用方
            // （仅 saveCharacter / exportCardJson 两处会调用 _maybeAutoAnalyze）
            try { UserProfile.recordFriction('accepted:' + (source || 'unknown'), '', 1); } catch (_) {}
          }
          E._markAccepted();
          return _accCnt;
        };
  E._fmtFileSize = function _fmtFileSize(n) {
          if (n == null) return '';
          if (n < 1024) return n + ' B';
          if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
          return (n / 1024 / 1024).toFixed(1) + ' MB';
        };
  E._readFileArrayBuffer = function _readFileArrayBuffer(file) {
          return new Promise(function(resolve, reject) {
            try {
              const fr = new FileReader();
              fr.onload = function(e) { resolve(e.target.result); };
              fr.onerror = function() { reject(fr.error || new Error('读取失败')); };
              fr.readAsArrayBuffer(file);
            } catch (e) { reject(e); }
          });
        };
  E._xmlDecode = function _xmlDecode(s) {
          return String(s == null ? '' : s)
            .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
            .replace(/&quot;/g, '"').replace(/&apos;/g, "'")
            .replace(/&#x([0-9a-f]+);/gi, function(_, h) { return String.fromCharCode(parseInt(h, 16)); })
            .replace(/&#(\d+);/g, function(_, d) { return String.fromCharCode(+d); })
            .replace(/&amp;/g, '&');
        };
  E._decodeTextBytes = function _decodeTextBytes(buf) {
          const u8 = new Uint8Array(buf);
          try {
            if (u8.length >= 3 && u8[0] === 0xEF && u8[1] === 0xBB && u8[2] === 0xBF) return new TextDecoder('utf-8').decode(u8.subarray(3));
            if (u8.length >= 2 && u8[0] === 0xFF && u8[1] === 0xFE) return new TextDecoder('utf-16le').decode(u8.subarray(2));
            if (u8.length >= 2 && u8[0] === 0xFE && u8[1] === 0xFF) return new TextDecoder('utf-16be').decode(u8.subarray(2));
            // 先严格 UTF-8；失败再试 GBK（中文 txt 常见）；最后宽松 UTF-8 兜底
            try { return new TextDecoder('utf-8', { fatal: true }).decode(u8); } catch (_u8e) {}
            try { return new TextDecoder('gbk').decode(u8); } catch (_gbkE) {}
            return new TextDecoder('utf-8').decode(u8);
          } catch (_decE) { return ''; }
        };
  E._looksTextual = function _looksTextual(buf) {
          const u8 = new Uint8Array(buf);
          const n = Math.min(u8.length, 4096);
          let ctrl = 0;
          for (let i = 0; i < n; i++) {
            const b = u8[i];
            if (b === 0) return false;                       // NUL → 二进制
            if (b < 9 || (b > 13 && b < 32)) ctrl++;
          }
          return ctrl / Math.max(1, n) < 0.05;
        };
  E._inflateBytes = async function _inflateBytes(bytes, format, maxBytes) {
          if (typeof DecompressionStream === 'undefined') throw new Error('当前浏览器不支持解压（DecompressionStream 不可用）');
          const ds = new DecompressionStream(format || 'deflate-raw');
          const stream = new Blob([bytes]).stream().pipeThrough(ds);
          const reader = stream.getReader();
          const limit = Math.max(1, Number(maxBytes) || E.FILE_MAX_UNCOMPRESSED_BYTES);
          const chunks = [];
          let total = 0;
          while (true) {
            const part = await reader.read();
            if (part.done) break;
            const chunk = part.value instanceof Uint8Array ? part.value : new Uint8Array(part.value);
            total += chunk.length;
            if (total > limit) {
              try { await reader.cancel(); } catch (_) {}
              throw new Error('解压后文件超过 ' + Math.round(limit / 1024 / 1024) + 'MB 安全上限');
            }
            chunks.push(chunk);
          }
          const out = new Uint8Array(total);
          let pos = 0;
          chunks.forEach(function(chunk) { out.set(chunk, pos); pos += chunk.length; });
          return out;
        };

        // ---- ZIP（docx/xlsx/pptx 都是 zip）----
        E._zipEntries = function _zipEntries(buf) {
          const u8 = new Uint8Array(buf), dv = new DataView(buf);
          let eocd = -1;
          const min = Math.max(0, u8.length - 65558);
          for (let i = u8.length - 22; i >= min; i--) {
            if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
          }
          if (eocd < 0) throw new Error('不是有效的 ZIP/Office 文件');
          const count = Math.min(dv.getUint16(eocd + 10, true), 10000);
          let off = dv.getUint32(eocd + 16, true);
          const list = [];
          const dec = new TextDecoder('utf-8');
          for (let n = 0; n < count && off + 46 <= u8.length; n++) {
            if (dv.getUint32(off, true) !== 0x02014b50) break;
            const method = dv.getUint16(off + 10, true);
            const compSize = dv.getUint32(off + 20, true);
            const uncompSize = dv.getUint32(off + 24, true);
            const nameLen = dv.getUint16(off + 28, true);
            const extraLen = dv.getUint16(off + 30, true);
            const commentLen = dv.getUint16(off + 32, true);
            const localOff = dv.getUint32(off + 42, true);
            const name = dec.decode(u8.subarray(off + 46, off + 46 + nameLen));
            list.push({ name: name, method: method, compSize: compSize, uncompSize: uncompSize, localOff: localOff });
            off += 46 + nameLen + extraLen + commentLen;
          }
          return list;
        };
  E._readZipEntry = async function _readZipEntry(buf, entry) {
          const u8 = new Uint8Array(buf), dv = new DataView(buf);
          const lo = entry.localOff;
          if (lo + 30 > u8.length || dv.getUint32(lo, true) !== 0x04034b50) throw new Error('ZIP 本地头损坏');
          const nameLen = dv.getUint16(lo + 26, true);
          const extraLen = dv.getUint16(lo + 28, true);
          const start = lo + 30 + nameLen + extraLen;
          if (start + entry.compSize > u8.length) throw new Error('ZIP 条目越界');
          if (entry.uncompSize > E.FILE_MAX_UNCOMPRESSED_BYTES) throw new Error('ZIP 条目解压后过大');
          const data = u8.subarray(start, start + entry.compSize);
          if (entry.method === 0) return data;
          if (entry.method === 8) return await E._inflateBytes(data, 'deflate-raw', E.FILE_MAX_UNCOMPRESSED_BYTES);
          throw new Error('不支持的压缩方式');
        };
  E._xmlToText = function _xmlToText(xml) {
          let s = String(xml || '');
          s = s.replace(/<w:tab\/>/g, '\t').replace(/<w:br\/>/g, '\n').replace(/<a:br\/>/g, '\n');
          s = s.replace(/<\/w:p>/g, '\n').replace(/<\/a:p>/g, '\n').replace(/<\/text:p>/g, '\n');
          s = s.replace(/<[^>]+>/g, '');
          s = E._xmlDecode(s);
          return s.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
        };
  E._extractDocxText = async function _extractDocxText(buf) {
          const entries = E._zipEntries(buf);
          const targets = ['word/document.xml', 'word/footnotes.xml', 'word/endnotes.xml'];
          let out = '';
          for (const name of targets) {
            const e = entries.filter(function(x) { return x.name === name; })[0];
            if (!e) continue;
            const xml = new TextDecoder('utf-8').decode(await E._readZipEntry(buf, e));
            out += E._xmlToText(xml) + '\n';
          }
          return out.trim();
        };
  E._extractXlsxText = async function _extractXlsxText(buf) {
          const entries = E._zipEntries(buf);
          const dec = new TextDecoder('utf-8');
          // 共享字符串表
          const shared = [];
          const ss = entries.filter(function(x) { return x.name === 'xl/sharedStrings.xml'; })[0];
          if (ss) {
            const xml = dec.decode(await E._readZipEntry(buf, ss));
            const re = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
            let m;
            while ((m = re.exec(xml)) !== null) {
              const texts = [];
              const tre = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
              let tm;
              while ((tm = tre.exec(m[1])) !== null) texts.push(E._xmlDecode(tm[1]));
              shared.push(texts.join(''));
            }
          }
          const sheets = entries.filter(function(x) { return /^xl\/worksheets\/sheet\d+\.xml$/.test(x.name); })
            .sort(function(a, b) {
              const na = parseInt((a.name.match(/sheet(\d+)\.xml/) || [])[1] || 0, 10);
              const nb = parseInt((b.name.match(/sheet(\d+)\.xml/) || [])[1] || 0, 10);
              return na - nb;
            });
          let out = '';
          for (const sh of sheets) {
            const xml = dec.decode(await E._readZipEntry(buf, sh));
            const rows = [];
            const rowRe = /<row\b[^>]*>([\s\S]*?)<\/row>/g;
            let rm;
            while ((rm = rowRe.exec(xml)) !== null) {
              const cells = [];
              const cRe = /<c\b([^>]*)>([\s\S]*?)<\/c>/g;
              let cm;
              while ((cm = cRe.exec(rm[1])) !== null) {
                const attrs = cm[1] || '', inner = cm[2] || '';
                let val = '';
                const isM = inner.match(/<is\b[^>]*>([\s\S]*?)<\/is>/);
                const vM = inner.match(/<v\b[^>]*>([\s\S]*?)<\/v>/);
                if (isM) val = E._xmlToText(isM[1]).replace(/\n+/g, ' ');
                else if (vM) val = /t="s"/.test(attrs) ? (shared[+vM[1]] || '') : E._xmlDecode(vM[1]);
                cells.push(val);
              }
              if (cells.some(function(c) { return c !== ''; })) rows.push(cells.join('\t'));
            }
            if (rows.length) out += '【工作表 ' + (sh.name.match(/sheet(\d+)/) || [])[1] + '】\n' + rows.join('\n') + '\n\n';
          }
          return out.trim();
        };
  E._extractPptxText = async function _extractPptxText(buf) {
          const entries = E._zipEntries(buf);
          const dec = new TextDecoder('utf-8');
          const slides = entries.filter(function(x) { return /^ppt\/slides\/slide\d+\.xml$/.test(x.name); })
            .sort(function(a, b) {
              const na = parseInt((a.name.match(/slide(\d+)\.xml/) || [])[1] || 0, 10);
              const nb = parseInt((b.name.match(/slide(\d+)\.xml/) || [])[1] || 0, 10);
              return na - nb;
            });
          let out = '';
          for (const s of slides) {
            const xml = dec.decode(await E._readZipEntry(buf, s));
            const texts = [];
            const re = /<a:t>([\s\S]*?)<\/a:t>/g;
            let m;
            while ((m = re.exec(xml)) !== null) texts.push(E._xmlDecode(m[1]));
            if (texts.length) out += '【第 ' + ((s.name.match(/slide(\d+)/) || [])[1]) + ' 页】' + texts.join(' ') + '\n';
          }
          return out.trim();
        };

        // ---- PDF（文本型；扫描件会提取不到，给明确提示）----
        E._pdfDecodeString = function _pdfDecodeString(s) {
          return String(s).replace(/\\([nrtbf()\\]|[0-7]{1,3})/g, function(_, g) {
            const map = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f', '(': '(', ')': ')', '\\': '\\' };
            if (map[g]) return map[g];
            if (/^[0-7]+$/.test(g)) return String.fromCharCode(parseInt(g, 8));
            return g;
          });
        };
  E._pdfTextOperators = function _pdfTextOperators(content) {
          let out = '';
          const re = /\((?:\\.|[^\\()])*\)\s*Tj|\[(?:[^\[\]\\]|\\.)*\]\s*TJ|T\*|ET|Td|TD|Tm/g;
          let m;
          while ((m = re.exec(content)) !== null) {
            const tok = m[0];
            if (/\)\s*Tj$/.test(tok)) {
              const s = tok.slice(1, tok.lastIndexOf(')'));
              out += E._pdfDecodeString(s);
            } else if (/\]\s*TJ$/.test(tok)) {
              const arr = tok.slice(0, tok.lastIndexOf(']') + 1);
              const sre = /\((?:\\.|[^\\()])*\)/g;
              let sm;
              while ((sm = sre.exec(arr)) !== null) out += E._pdfDecodeString(sm[0].slice(1, -1));
            } else {
              out += '\n';
            }
          }
          return out;
        };
  E._extractPdfText = async function _extractPdfText(buf) {
          const u8 = new Uint8Array(buf);
          const latin = new TextDecoder('latin1').decode(u8);
          const chunks = [];
          const streamRe = /stream\r?\n/g;
          let m;
          while ((m = streamRe.exec(latin)) !== null) {
            const start = m.index + m[0].length;
            const end = latin.indexOf('endstream', start);
            if (end < 0) break;
            const dictStart = Math.max(0, latin.lastIndexOf('obj', m.index));
            const dict = latin.slice(dictStart, m.index);
            let decoded = '';
            try {
              if (/FlateDecode/.test(dict)) decoded = new TextDecoder('latin1').decode(await E._inflateBytes(u8.subarray(start, end), 'deflate', E.FILE_MAX_UNCOMPRESSED_BYTES));
              else decoded = latin.slice(start, end);
            } catch (_pdE) { streamRe.lastIndex = end + 9; continue; }
            if (/\bBT\b/.test(decoded) && /\bTj\b|\bTJ\b/.test(decoded)) chunks.push(decoded);
            streamRe.lastIndex = end + 9;
          }
          if (!chunks.length) return '';
          let out = '';
          for (const c of chunks) out += E._pdfTextOperators(c) + '\n';
          return out.replace(/[ \t]{2,}/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
        };

        // ---- 统一入口：File → {name,size,kind,text,note} ----
        E._extractAttachment = async function _extractAttachment(file) {
          const name = file.name || '未命名文件';
          const ext = ((name.match(/\.([a-z0-9]+)$/i) || [])[1] || '').toLowerCase();
          const mime = String(file.type || '');
          if (file.size > E.FILE_MAX_BYTES) throw new Error('超过 30MB 读取上限');
          const buf = await E._readFileArrayBuffer(file);
          let text = '';
          let note = '';
          if (ext === 'docx') {
            text = await E._extractDocxText(buf);
            note = text ? '' : '未提取到文字（文档可能为空）';
          } else if (ext === 'xlsx' || ext === 'xlsm') {
            text = await E._extractXlsxText(buf);
            note = text ? '' : '未提取到单元格文本';
          } else if (ext === 'pptx') {
            text = await E._extractPptxText(buf);
            note = text ? '' : '未提取到文字';
          } else if (ext === 'pdf' || /pdf/i.test(mime)) {
            text = await E._extractPdfText(buf);
            note = text ? '' : 'PDF 未提取到文本（可能是扫描件/图片型 PDF）';
          } else if (ext === 'doc' || ext === 'xls' || ext === 'ppt') {
            note = '旧版 Office 二进制格式（.doc/.xls/.ppt）暂不支持，请另存为 .docx/.xlsx/.pptx 再上传';
          } else if (/^text\//.test(mime) || /(json|xml|javascript|yaml|csv|markdown|x-sh)/.test(mime) ||
                     E.FILE_TEXT_EXT.test(name) || E._looksTextual(buf)) {
            text = E._decodeTextBytes(buf);
          } else {
            note = '二进制格式，未能提取文本';
          }
          // ★3.2.7：删除截断——素材按原文完整载入（30 万字也一样），只如实回报载入量
          if (text) {
            let _chapN = 0;
            try { _chapN = (text.match(/^第[0-9零一二三四五六七八九十百千两]+[章节回卷幕][^\n]{0,40}$/gm) || []).length; } catch (_mcN) {}
            const _fmtN = function(n) {
              let t = String(n), out = '';
              while (t.length > 3) { out = ',' + t.slice(-3) + out; t = t.slice(0, -3); }
              return t + out;
            };
            note = (note ? note + ' · ' : '') + '已载入全文 ' + _fmtN(text.length) + ' 字' + (_chapN ? '（约 ' + _chapN + ' 章/节）' : '');
          }
          return { name: name, size: file.size, kind: text ? 'text' : 'binary', text: text, note: note };
        };


        // ★聊天上传图片：压缩 dataURL（缩到 maxSize 内，JPEG 质量 quality），降低聊天记录体积
        E.compressImageDataUrl = function compressImageDataUrl(dataUrl, maxSize, quality) {
          return new Promise(function(resolve) {
            if (!dataUrl || !/^data:image\//.test(dataUrl)) { resolve(dataUrl); return; }
            const img = new Image();
            try { img.decoding = 'async'; } catch (_decErr) {}
            img.onload = function() {
              try {
                let w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
                const max = maxSize || 1280;
                if (Math.max(w, h) > max) {
                  const ratio = max / Math.max(w, h);
                  w = Math.round(w * ratio);
                  h = Math.round(h * ratio);
                }
                const canvas = E.doc.createElement('canvas');
                canvas.width = w;
                canvas.height = h;
                const ctx2d = canvas.getContext('2d');
                // 透明图片先铺白底，避免转 JPEG 后透明区域变黑（截图/表情包常见）。
                ctx2d.fillStyle = '#fff';
                ctx2d.fillRect(0, 0, w, h);
                ctx2d.drawImage(img, 0, 0, w, h);
                resolve(canvas.toDataURL('image/jpeg', quality || 0.90));
              } catch (_cErr) { resolve(dataUrl); }
            };
            img.onerror = function() { resolve(dataUrl); };
            img.src = dataUrl;
          });
        };
  E.handleSend = async function handleSend() {
          const input = E.doc.getElementById('chatInput');
          let text = input ? input.value.trim() : '';
          // 聊天图片：dataURL 随消息持久化；buildPrompt 只放文字占位，callAIChat 另行提取并通过 generate({ image }) 发送真实像素。
          if (E.pendingChatImage && /^data:image\//.test(E.pendingChatImage)) {
            text = text + '\n\n__CW_IMG__' + E.pendingChatImage;
          }
          const _textForHistory = String(text || '').replace(/__CW_IMG__data:image\/[^\s]+/g, '[图片]').trim();
          // ★v318.4：只带文件、不写字也能发
          const _filesForMsg = E.pendingChatFiles.slice();
          if (!text && !_filesForMsg.length) return;
          if (E.isGenerating) {
            showToast('AI 正在生成中——点击右下角⏹按钮可停止', 'info', 3000);
            return;
          }
          // 后台分析写作偏好期间，避免并发调用 AI
          if (typeof E._analyzingPrefs !== 'undefined' && E._analyzingPrefs) {
            showToast('正在后台分析你的写作偏好，请稍候再发送', 'info', 3000);
            return;
          }
          // 用户手动发送（不是点击选项）时，清掉待选选项条
          if (E._pendingAgentOptions && !/^我选择\s*[:：]/.test(text)) {
            E.clearAgentOptionsBar();
          }
          try {
            if (E._inputGrowRaf != null) { cancelAnimationFrame(E._inputGrowRaf); E._inputGrowRaf = null; }
          } catch (_) {}
          input.value = '';
          input.style.height = 'auto'; // 发送后重置输入框高度
          // ★v318.6 发送后把焦点还给输入框，方便连续输入
          try { input.focus(); } catch (_focE) {}
          // ★v318.7 发送后立即刷新字数/发送键状态（程序化清空不会触发 input 事件）
          try { E.updateCharCount(true); } catch (_ucAfterSend) {}
          // ★ 第14轮：发送后占位符切换为"下一步"提示（语境引导）
          try { input.setAttribute('placeholder', '已发送 —— 继续描述，或输入「继续」「重做」…'); } catch (_ph) {}
          // ★ 第12轮：记录输入历史（去重 + 上限20条）
          try {
            if (_textForHistory && (E._inputHistory.length === 0 || E._inputHistory[E._inputHistory.length - 1] !== _textForHistory)) {
              E._inputHistory.push(_textForHistory);
              if (E._inputHistory.length > 20) E._inputHistory.shift();
            }
            E._histIdx = -1;
            E._histDraft = '';
          } catch (_ihErr) {}
          E.lastUserInput = _textForHistory || '（见附件）';
          // 用户画像：记录用户输入（覆盖「生成角色卡」命令与普通对话两条路径，每发一条只记一次）
          // 带摩擦检测：疑问词/长消息/重复句
          try { UserProfile.recordUserMessageWithFriction(E.lastUserInput); } catch (_) {}
          // ★松绑1.1：只提示不拦截——不再设置 __cwForceUnderstandNext，判档权完全在 AI
          if (E._suggestReport(E.lastUserInput, S.cardData)) {
            showToast('💡 这看起来是较大的需求，如果 AI 判断需要，它会先出计划征求你确认', 'info', 5500);
          }
          // ⚠️已禁用一键生成完整卡：所有用户消息（含"生成角色卡""完整生成"等笼统请求）
          // 一律走 callAIChat → 报告流程（四档判档），先输出生成计划报告，让用户确认后再分步生成。
          // doGenerate 已删除（旧一键生成流程废弃，改走分步生成确认流程）。
          // ★★★ 新增：用户明确确认 + 已有待执行计划 → 直接启动 Agent 循环（不再绕道调用AI出计划）★★★
          // ★P2-12：必须短句、"好"必须独立成句（"好的，但改下第 2 步"不再触发）
          const _isUserConfirm = /^(确认|开始|OK|可以|go|做吧|执行|同意|好的|行|继续|就这样)[。！!，,\s]*$/i.test(text.trim())
            && text.trim().length <= 8
            && !/(不|别|等等|暂停|不要|算了)/.test(text);
          if (_isUserConfirm && E.agentPlan && Array.isArray(E.agentPlan.steps) &&
              E.agentPlan.steps.some(function(s) { return !s.done; }) && !E.agentLoopActive) {
            const _pending = E.agentPlan.steps.filter(function(s) { return !s.done; }).length;
            E.addUserMsg(text);
            showToast('✅ 已确认，Agent 开始执行计划（剩余 ' + _pending + ' 步）', 'success', 5000);
            E.agentLoop().catch(function(err) {
              logError('agentLoop.confirm', err);
            });
            return;
          }
          // ★松绑P1-1：__cwForceUnderstandNext 标记已拆除，无需恢复旧值
          E.addUserMsg(text || '（见附件）', _filesForMsg);
          // ★聊天上传图片：消息已入列，清空待发送图片与预览条
          if (E.pendingChatImage) {
            E.pendingChatImage = '';
            try {
              const _prev = E.doc.getElementById('chatImgPreview');
              if (_prev) { _prev.style.display = 'none'; }
              // ★3.2.4 预览条曾把 composer 撑出横向溢出，浏览器为露出被聚焦的输入框给 .chat-panel 留下 scrollLeft；归零。
              try {
                const _cpScroller = E.doc.querySelector('.chat-panel');
                if (_cpScroller && _cpScroller.scrollLeft) _cpScroller.scrollLeft = 0;
              } catch (_cpScrollErr) {}
            } catch (_cpErr) {}
          }
          // ★v318.4：文件附件已入列，清空待发送列表
          if (E.pendingChatFiles.length) {
            E.pendingChatFiles = [];
            try { E._renderPendingFiles(); } catch (_rfErr) {}
          }
          await E.callAIChat();
        };


        // ===== AI回复清理（移除思考链、内部标签等） =====
        E.cleanAIReply = function cleanAIReply(text) {
          if (text == null) return '';
          if (typeof text !== 'string') text = String(text);
          let t = text;
          // ★v317：reasoning 走独立通道（msg.reasoning），正文不再包含任何思考标签，
          //   此处不再做思考标签处理（旧 v195/v278/v302 标签剥离/截断机器全部移除）。
          t = t.replace(/<!--\s*End of The ECoT\s*-->/gi, '');
          t = t.replace(/^#\s*果农人格加载[^\n]*\n/gim, '');
          t = t.replace(/\*果农记录[：:][^*]*\*/g, '');
          t = t.replace(/<time_format>[\s\S]*?<\/time_format>/gi, '');
          t = t.replace(/<content>/gi, '').replace(/<\/content>/gi, '');
          // ★修复#13：状态标签剥离仅限回复开头 5 行——不再全文扫描（gim），避免误删正文中用户想要的标题（如叙事游戏"# 反思阶段"）
          // ★修复#9：按 \r?\n 分行，避免 CRLF 输入下 \r 残留导致换行错位
          const _clLines = t.split(/\r?\n/);
          const _clHead = Math.min(5, _clLines.length);
          for (let _clI = 0; _clI < _clHead; _clI++) {
            _clLines[_clI] = _clLines[_clI].replace(/^\[(语言检定|果农冒泡|NSFW判定|人物逻辑|基调锚定|角色认知迷雾|角色活性与自然回应|风格适配|反思\s*&?\s*设定校对|物理规则|正文字数检测|输出顺序检查|时间地点输出检查|善意视角|防重复|反思)\][^\n]*$/, '');
          }
          t = _clLines.join('\n');
          t = t.replace(/<角色认知迷雾>[\s\S]*?<\/角色认知迷雾>/gi, '');
          t = t.replace(/<角色活性与自然回应>[\s\S]*?<\/角色活性与自然回应>/gi, '');
          // ===== 剥离 EJS 多阶段人设输出的冗余标注（AI 偶尔还会保留旧格式）=====
          // 1) 【阶段条目】xxx 独立行
          t = t.replace(/^[ \t]*【阶段条目】[^\n]*$/gm, '');
          // 2) 含"阶段条目清单"关键词的 yaml 代码块（其他正常 yaml 保留，比如 InitVar）
          t = t.replace(/```ya?ml[ \t]*\r?\n([\s\S]*?)```/gi, function(_m, _body) {
            if (/控制器与阶段条目清单|EJS多阶段人设世界书配置|阶段条目(注册)?清单/.test(_body)) return '';
            return _m;
          });
          // 3) "### 二、阶段条目群（…）"这类解释性小标题
          t = t.replace(/^#{2,4}\s*二、\s*阶段条目群[^\n]*$/gm, '');
          // 4) 收尾：多余空行
          t = t.replace(/\n{3,}/g, '\n\n');
          t = t.replace(/\n{4,}/g, '\n\n\n');
          // ★v3.1.39：补全漏写结尾 '>' 的开标签（<Analysis 等），代码块 / 操作块内不处理
          try { t = _cwCloseUnclosedAngleTags(t); } catch (_angleErr) {}
          t = t.trim();
          return t;
        };


        // ===== 从AI回复中提取JSON =====
        E.extractJSON = function extractJSON(text) {
          if (typeof text !== 'string') return null;
          const patterns = [
            /```json\s*([\s\S]*?)\s*```/i,
            /```javascript\s*([\s\S]*?)\s*```/i,
            /```js\s*([\s\S]*?)\s*```/i,
            /```\s*([\s\S]*?)\s*```/i,
          ];
          for (let i = 0; i < patterns.length; i++) {
            const m = text.match(patterns[i]);
            if (m) {
              const jsonContent = m[1].trim();
              try {
                return JSON.parse(jsonContent);
              } catch (e) { logWarn("extractJSON", e); }
              const fixed = E.repairJSON(jsonContent);
              if (fixed) return fixed;
            }
          }
          const braceStart = text.indexOf('{');
          const braceEnd = text.lastIndexOf('}');
          if (braceStart >= 0 && braceEnd > braceStart) {
            const candidate = text.substring(braceStart, braceEnd + 1);
            try {
              return JSON.parse(candidate.trim());
            } catch (e) { logWarn("extractJSON", e); }
            const fixed2 = E.repairJSON(candidate);
            if (fixed2) return fixed2;
          }
          return null;
        };


        // ===== 🆕 ::: 操作块协议解析器 =====
        // 新协议：AI 用 ::: action key ... ::: 声明每条操作，无需JSON代码块
        // 支持5种操作：upsert / update / delete / set / rename
        // 兼容旧JSON：如果AI仍输出```json块，走原有 extractJSON + mergePartial 路径

        // 规范化key：去装饰括号 + trim + 大小写折叠（复用顶层 _stripOuterBrackets）
        E._opNormKey = function _opNormKey(s) {
          return _stripOuterBrackets(s).toLowerCase();
        };


        // ===== 🧹 剥离操作块正文外层包裹的 Markdown 代码围栏 =====
        // ★修复（BUG-1）：函数体已提升为顶层工具函数（见 mergePartial 上方定义），此处删除嵌套定义——
        //   parseOpBlocks/applyOps 内的调用自动解析到顶层同名函数，行为不变。
        // AI 有时把 ::: upsert / ::: set 的正文用 ```yaml ... ``` / ```json ... ``` / ``` ... ``` 包裹，
        // 导致保存的 content 里带着围栏文本（预览和导出都对不上）。
        // 只剥离"整段被一对围栏包裹"的情形；正文内部含代码片段/嵌套围栏时不剥离。

        // ★v231 CwOps：操作协议的统一入口（解析 / 校验 / 黑盒 parseAndValidate）
        //   实现仍是下面的 parseOpBlocks / hasOpBlocks / _validateOp；对外统一走 CwOps.*，
        //   旧调用点继续用原函数名（零改动）。下一步把 applyOps 的匹配逻辑也收进来，
        //   最终成为「任意 AI 回复 → 结构化操作或明确错误」的唯一入口。
        // 解析 ::: 操作块，返回操作数组
        E.parseOpBlocks = function parseOpBlocks(rawText) {
          if (typeof rawText !== 'string') return [];
          // ★v329.55：先剪掉 think 段内的 :::，避免思考内容被识别成操作块/条目
          rawText = cwTrimThinkOpMarkers(rawText);
          rawText = rawText.replace(/([^\r\n])[ \t]*:::[ \t]*(?=(?:upsert|update|delete|set|rename)\b)/gi, '$1\n:::');
          const ops = [];
          // 匹配 ::: action key ... 格式（key 到换行/行尾为止，content 到下一个 ::: 为止）
          // 用单个 \n 分隔 key 和 content，避免 [\r\n]+ 贪婪吃掉多个换行导致 content 起点错误
          // 前瞻允许中间有空行（\n\s*:::），解决 delete 后紧跟空行再接下一个操作的问题
          // ⚠️修复：用 (?:^|\n) 锚定行首，避免AI散文里的内联引用（如"使用`::: upsert script:xxx`协议"）
          //   被误匹配为操作块，从而生成垃圾脚本/条目并吞掉真正的:::块。
          // ⚠️【修复AI删除条目不生效 #1】强制要求每个 :::action key ... 必须用一个单独行的 ::: 结束（闭合）。
          //   原来前瞻写法 (?=\n[ \t]*:::|$) 允许 delete 后跟"没有闭合的:::"，AI在delete后直接写自然语言或另一个:::块开头，
          //   会导致块体错误吞掉后续大段文本，最终 parseOpBlocks 解析出的 delete.key 里混有"删除理由/下一动作"等垃圾内容，
          //   applyOps / mergePartial 都匹配不到条目。这是用户反馈"AI明明写了删除但预览还堆叠"的主要根因。
          //   新规则：块结束 = 【必须】行首（允许前导空格/制表）三冒号 + 行尾空白。
          //   delete/rename/set 这类无正文动作允许"紧凑写法"（闭合:::紧跟下一行，块体为空），
          //   也兼容 CRLF；若闭合:::后直接接下一个动作开头（"::: delete X\n\n::: set field"），
          //   该:::同时视为上一块闭合+下一块开头（提示词示例里存在这种写法）。
          const re = /(?:^|\r?\n)[ \t]*:::\s*(upsert|update|delete|set|rename)\s+([^\n\r]+?)(?:\r?\n([\s\S]*?))?(?=\r?\n?[ \t]*:::(?:[ \t]*(?:\r?\n|$)|[ \t]+(?:upsert|update|delete|set|rename)\b))/gi;
          let m;
          while ((m = re.exec(rawText)) !== null) {
            const action = m[1].toLowerCase();
            let key = m[2].trim();
            // ★v220 修复（聊天记录实证）：script:/regex: 操作块头行可能被 AI 追加多余描述文本
            //   如 "::: upsert script:雾港·变量结构 操作块，完整规范代码）。这既满足..."
            //   → 旧逻辑 key=script:雾港·变量结构 操作块，完整规范代码）... → scriptName 含垃圾
            //   → 查找现有脚本失败 → 创建名字错误的新脚本 → 后续操作找不到正确脚本 → 连续无产出停止。
            //   清理规则：script:/regex: 后提取核心名称（到第一个描述性词汇/句读标点为止），保留前缀。
            if (/^(script|regex):/i.test(key)) {
              const _pre = key.match(/^(script|regex):/i)[1] + ':';
              let _name = key.replace(/^(script|regex):\s*/i, '');
              // 截掉常见描述性后缀及之后内容（操作块/完整/规范/代码/格式/版本/新版/定稿/最终/重发/补发）
              _name = _name.replace(/\s+(?:操作块|完整|规范|代码|格式|版本|新版|定稿|最终|重发|补发|请看|如下|以下).*$/i, '');
              // 截掉句读标点及之后内容（。，、；！？）——脚本名/正则名不含这些
              _name = _name.replace(/[。，、；！？].*$/, '');
              // 去掉首尾括号/引号/空格
              _name = _name.replace(/^[（(\s"'「『]+|[）)\s"'」』]+$/g, '').trim();
              if (_name) key = _pre + _name;
            }
            // 从块体里剥离后面会被前瞻一并捕获的闭合:::行（前瞻只是锚定，内容里仍可能含尾空格/换行）
            const rawBody = (m[3] || '').replace(/\n[ \t]*:::[ \t]*$/, '').replace(/\n[ \t]*:::[ \t]*\n$/, '\n').trim();
            let content = rawBody;
            // ===== ✅新增：解析 upsert/update 块体开头的元信息头（keys/secondary_keys/selectiveLogic/constant/depth/cooldown等）=====
            //   格式：块体第1行开始，连续出现 `键=值`（单行）行，直到遇到第1个空行或遇到不以"键名="开头的行为止。
            //   之后的部分（空行之后 / 非键=值行开始之后）才是真正的 content 正文。
            //   支持的键（覆盖ST世界书40字段中可通过操作块配置的全部字段）：
            //   keys, secondary_keys, selectiveLogic, constant, depth, cooldown, sticky, delay, vectorized,
            //   prevent_recursion, exclude_recursion, delay_until_recursion, use_regex, probability, group, order,
            //   role, case_sensitive, use_group_scoring, group_override, ignore_budget, addMemo, outlet_name,
            //   automation_id, triggers, match_*（match_persona_description 等6个匹配字段）
            const metaFields = ['keys', 'secondary_keys', 'selectiveLogic', 'constant', 'selective', 'depth', 'cooldown', 'sticky', 'delay',
              'vectorized', 'prevent_recursion', 'exclude_recursion', 'delay_until_recursion', 'use_regex',
              'probability', 'group', 'order', 'insertion_order', 'position', 'useProbability', 'scan_depth',
              'match_whole_words', 'enabled', 'group_weight', 'role', 'case_sensitive', 'use_group_scoring',
              'group_override', 'ignore_budget', 'addMemo', 'outlet_name', 'automation_id', 'triggers',
              'match_persona_description', 'match_character_description', 'match_character_personality',
              'match_character_depth_prompt', 'match_scenario', 'match_creator_notes',
              'comment', 'name', 'uid', 'keep_index'
            ];
            const _stripMeta = function(bodyStr) {
              const lines = bodyStr.split(/\r?\n/);
              const meta = {};
              let splitIdx = -1; // 正文从第几行开始
              for (let li = 0; li < lines.length; li++) {
                const line = lines[li];
                const tline = line.trim();
                if (tline === '') {
                  splitIdx = li + 1;
                  break;
                } // 空行 → 元信息结束
                const eq = tline.indexOf('=');
                if (eq < 2) {
                  splitIdx = li;
                  break;
                } // 不以"键="开头 → 元信息结束
                const k = tline.substring(0, eq).trim();
                const v = tline.substring(eq + 1).trim();
                let matchedKey = null;
                // ★3.1.28（Andy 实况：AI 输出驼峰 ignoreBudget=true / matchWholeWords=false，
                //   旧版只做小写精确比较，蛇形/驼峰不匹配 → 元信息行残留进正文第一/二行）：
                //   归一化去掉下划线/连字符/空格后比较，ignoreBudget↔ignore_budget、matchWholeWords↔match_whole_words 均可命中。
                const _normMetaKey = function(s) { return String(s == null ? '' : s).toLowerCase().replace(/[_\-\s]/g, ''); };
                const _kNorm = _normMetaKey(k);
                // ★3.1.28 异形别名：提示词/ST 原生写法与解析器规范名不一致时的映射（disable 需布尔反转）
                const _META_ALIAS = { keysecondary: 'secondary_keys', disable: 'enabled' };
                for (let mi = 0; mi < metaFields.length; mi++) {
                  if (_normMetaKey(metaFields[mi]) === _kNorm) {
                    matchedKey = metaFields[mi];
                    break;
                  }
                }
                if (!matchedKey && _META_ALIAS[_kNorm]) matchedKey = _META_ALIAS[_kNorm];
                const _metaInvert = (_kNorm === 'disable');
                if (!matchedKey) {
                  splitIdx = li;
                  break;
                } // 不是已知元信息键 → 元信息结束
                // 值解析
                if (matchedKey === 'keys' || matchedKey === 'secondary_keys' || matchedKey === 'triggers') {
                  meta[matchedKey] = v.split(/[,，]/).map(function(s) {
                    return s.trim();
                  }).filter(function(s) {
                    return s.length > 0;
                  });
                } else if (matchedKey === 'constant' || matchedKey === 'vectorized' || matchedKey === 'prevent_recursion' ||
                  matchedKey === 'exclude_recursion' || matchedKey === 'use_regex' || matchedKey === 'useProbability' ||
                  matchedKey === 'match_whole_words' || matchedKey === 'enabled' || matchedKey === 'use_group_scoring' ||
                  matchedKey === 'group_override' || matchedKey === 'ignore_budget' || matchedKey === 'addMemo' ||
                  matchedKey === 'selective' ||
                  matchedKey === 'match_persona_description' || matchedKey === 'match_character_description' ||
                  matchedKey === 'match_character_personality' || matchedKey === 'match_character_depth_prompt' ||
                  matchedKey === 'match_scenario' || matchedKey === 'match_creator_notes') {
                  meta[matchedKey] = _metaInvert ? !/^(true|1|yes|是)$/i.test(v) : /^(true|1|yes|是)$/i.test(v);
                } else if (matchedKey === 'group' || matchedKey === 'outlet_name' || matchedKey === 'automation_id') {
                  meta[matchedKey] = v;
                } else if (matchedKey === 'role') {
                  const n = Number(v);
                  meta[matchedKey] = (!isNaN(n) && String(n) === v) ? n : v;
                } else {
                  const n = Number(v);
                  meta[matchedKey] = (!isNaN(n) && String(n) === v) ? n : v;
                }
              }
              const bodyLines = (splitIdx >= 0) ? lines.slice(splitIdx) : lines;
              return {
                meta: meta,
                content: bodyLines.join('\n').trim()
              };
            };
            if (action === 'delete') {
              // ★3.2.8：delete 块也解析元信息，让「同名多条 → 点名唯一保留者」的逃生口可达：
              //   `::: delete 名称` 之后写 `uid=3` 或 `keep_index=1`，空行再写（可选）说明。
              //   以前 delete 只构造 {action,key,content}，part-09 的 uid/keep_index 保留分支永远走不到。
              const rd = _stripMeta(rawBody);
              const _delOp = { action: 'delete', key: key, content: content };
              if (rd && rd.meta) {
                if (rd.meta.uid !== undefined) _delOp.uid = rd.meta.uid;
                if (rd.meta.keep_index !== undefined) _delOp.keep_index = rd.meta.keep_index;
              }
              ops.push(_delOp);
              continue;
            }
            if (action === 'upsert' || action === 'update') {
              const r = _stripMeta(rawBody);
              // 把解析出的元信息直接挂到 op 上（applyOps 里会用），content 用剥离元信息后的正文
              // ★修复：剥离AI误用代码块围栏包裹的正文（```yaml/```json/``` 等），避免围栏文本进入content
              content = _stripCodeFence(r.content);
              // ★v221 修正：MVU ZOD 规范默认值必须用 z.prefault(...)、严禁 z.default(...)（见指南 9.1.5）。
              //   旧版此处把 .prefault( 反向替换成 .default(，会把 AI 按规范生成的合规 schema 改成违规 schema，
              //   与结构校验的致命违规检测口径冲突——已移除该自动改写；误写 .default( 由校验环节反馈 AI 下轮修正。
              const opRec = {
                action: action,
                key: key,
                content: content
              };
              for (let _mk in r.meta) {
                if (r.meta.hasOwnProperty(_mk)) opRec[_mk] = r.meta[_mk];
              }
              ops.push(opRec);
              continue;
            }
            // rename 格式：::: rename oldKey → newKey
            if (action === 'rename') {
              const arrowMatch = key.match(/^(.+?)\s*(?:->|→|=>)\s*(.+)$/);
              if (arrowMatch) {
                ops.push({
                  action: 'rename',
                  oldKey: arrowMatch[1].trim(),
                  newKey: arrowMatch[2].trim(),
                  content: ''
                });
              } else {
                // 没有箭头，尝试用空格分割
                const parts = key.split(/\s+/);
                if (parts.length >= 2) {
                  ops.push({
                    action: 'rename',
                    oldKey: parts[0],
                    newKey: parts.slice(1).join(' '),
                    content: ''
                  });
                }
              }
            } else {
              ops.push({
                action: action,
                key: key,
                content: content
              });
            }
          }
          return ops;
        };


        // 检测AI回复是否包含:::操作块（行首锚定，避免散文内联引用误判）——同时要求块必须存在闭合:::行，
        // 否则 hasOpBlocks 会误判"我要输出:::协议"这种说明性文本也算有效块，导致旧JSON路径被跳过。
        E.hasOpBlocks = function hasOpBlocks(rawText) {
          if (typeof rawText !== 'string') return false;
          rawText = cwTrimThinkOpMarkers(rawText);
          // 至少要有 开始行 + 闭合行 两个:::。兼容紧凑写法（:::action key 换行即闭合:::）和 CRLF。
          return /(?:^|\r?\n)[ \t]*:::\s*(?:upsert|update|delete|set|rename)\s+[^\n\r]+?(?:\r?\n[\s\S]*?)?\r?\n?[ \t]*:::[ \t]*(?:\r?\n|$)/i.test(rawText);
        };


        // ===== 散装脚本代码块识别（★用户需求：AI 直接输出 ```javascript/typescript 代码块也要能成脚本）=====
        // 满足任一特征才识别为脚本，避免误抓示例代码：
        //   ① 含酒馆脚本 API 特征（tavern_helper / waitGlobalInitialized / Mvu / eventOn( / registerMvuSchema / toastr / import from）
        //   ② 代码块首行注释显式标注「脚本名称/脚本名」
        // 排除 ```html（前端界面走状态栏/面板提取器）与短示例（<60字符）
        E.extractStandaloneScripts = function extractStandaloneScripts(text) {
          const out = [];
          if (typeof text !== 'string' || !text.trim()) return out;
          // ★v299 散装脚本命名内容推断：不再一律"脚本N"（实测 chatlog：[7] 的 ```js zod schema 含
          //   registerMvuSchema 却兜底存成"脚本1"，用户按"变量结构"找不到 → "悬浮地图又没了"类困惑）
          function _inferScName(_b, _n) {
            if (/registerMvuSchema|z\.object|mvu_schema|export const Schema/.test(_b)) return '变量结构';
            if (/悬浮|地图|SVG|点位|coords|draggable/.test(_b)) return '悬浮地图';
            if (/状态栏|status[-_]?bar|MvuStatus|MagVarUpdate|MVU|magvar/i.test(_b)) return 'MVU状态栏';
            return '脚本' + _n;
          }
          const _blockRe = /```(javascript|js|typescript|ts)\s*\r?\n([\s\S]*?)```/gi;
          let _m;
          let _seq = 0;
          const _seen = {};
          while ((_m = _blockRe.exec(text))) {
            const _body = (_m[2] || '').trim();
            if (!_body) continue;
            const _hasApi = /tavern_helper|waitGlobalInitialized|Mvu\.|eventOn\s*\(|registerMvuSchema|toastr\.|getVariables|setVariables|import\s*\{[^}]*\}\s*from|\$\s*\(\s*\(?\s*\)?\s*=>|\$\s*\(\s*(?:document|window)\b|triggerSlash|addEventListener|document\.|window\.|export\s+(?:const|function|default|class)\b/.test(_body);
            const _nameM = _body.match(/\/\/\s*脚本(?:名称|名)?\s*[:：]\s*([^\r\n]+)/) ||
              _body.match(/\/\*+\s*脚本(?:名称|名)?\s*[:：]\s*([^*]+)\*\//) ||
              _body.match(/\/\/\s*【脚本\|?([^】\s]+)】/);
            // JSDoc 块注释首行 `* 名称` 仅作为命名来源（须已有 API 特征，避免普通函数块被误识别）
            const _jsdocM = _hasApi ? (_body.match(/\/\*\*[\s\S]*?\r?\n\s*\*\s*([^\n*]+)/) || null) : null;
            if ((_hasApi || _nameM) && _body.length > 60) {
              const _name = (_nameM ? _nameM[1].trim() : (_jsdocM ? _jsdocM[1].trim() : _inferScName(_body, ++_seq))).replace(/\s+/g, ' ').replace(/[）)\]\]}》、.。]+$/g, '').slice(0, 40);
              if (!_seen[_name]) {
                _seen[_name] = 1;
                out.push({ name: _name, content: _body });
              }
            }
          }
          return out;
        };


        // ===== 散装正则识别（★用户需求：AI 用「查找正则/替换规则/勾选参数」文字描述输出正则也要能成条目）=====
        // 按「查找正则：/.../」锚点分段（兼容 **加粗** 与无空行编号列表）；每段需含替换或参数标记才成条目
        E.extractStandaloneRegexes = function extractStandaloneRegexes(text) {
          const out = [];
          if (typeof text !== 'string' || !text.trim()) return out;
          const _src = String(text);
          const _rxStartRe = /(?:查找正则|查找|匹配正则|正则匹配|匹配)[^\n：:]*?[:：]\s*[`]?\/((?:\\.|[^/\\])+)\/[a-z]*/gi;
          let _m;
          const _segments = [];
          while ((_m = _rxStartRe.exec(_src))) {
            _segments.push({
              start: _m.index,
              findRegex: _m[0].replace(/^(?:查找正则|查找|匹配正则|正则匹配|匹配)[^\n：:]*?[:：]\s*[`]?/i, '')
            });
          }
          if (_segments.length === 0) return out;
          let _seq = 0;
          const _seen = {};
          _segments.forEach(function(seg, idx) {
            // 段起点回溯到标题行（`1. **[标签]名称**` 在「查找正则」行的上一行），保证名称归属正确
            let _segStart = seg.start;
            {
              const _ls = _src.lastIndexOf('\n', seg.start - 1) + 1;   // 「查找正则」所在行起点
              const _ls2 = _src.lastIndexOf('\n', _ls - 2) + 1;        // 上一行起点
              const _line2 = _src.slice(_ls2, _ls).trim();
              if (/\*\*\[[^\]]+\]/.test(_line2) || /^\d+\.\s*\*\*\[/.test(_line2)) _segStart = _ls2;
            }
            const _end = (idx + 1 < _segments.length) ? _segments[idx + 1].start : Math.min(_src.length, seg.start + 1200);
            const _segText = _src.slice(_segStart, _end);
            if (_segText.length > 4000) return;
            const _repM = _segText.match(/替换(?:规则|为|成)?[^\n：:]*[:：]\s*`?([^\n`]+)`?/i);
            const _optM = _segText.match(/(?:勾选参数|配置|参数)[^\n：:]*[:：]([^\n]+)/i);
            if (!_repM && !_optM) return;
            const _nameM = _segText.match(/(?:\*\*|^)\s*\[([^\]]+)\]\s*([^\n*：:]{1,30})/);
            const _name = _nameM ? ((_nameM[1] || '').trim() + (_nameM[2] ? '_' + _nameM[2].trim() : '')).replace(/\s+/g, ' ').slice(0, 40) : ('正则' + (++_seq));
            const opts = {};
            if (_optM) {
              const _ot = _optM[1];
              if (/markdownOnly\s*[:：]\s*true/i.test(_ot)) opts.markdownOnly = true;
              else if (/markdownOnly\s*[:：]\s*false/i.test(_ot)) opts.markdownOnly = false;
              if (/promptOnly\s*[:：]\s*true/i.test(_ot)) opts.promptOnly = true;
              else if (/promptOnly\s*[:：]\s*false/i.test(_ot)) opts.promptOnly = false;
              const _plM = _ot.match(/(?:placement|位置|楼层|范围|楼层范围)\s*[:：]?\s*\[([^\]]+)\]/i) ||
                _ot.match(/(?:楼层|范围|楼层范围)\s*[:：]?\s*(\d+)\s*[-~至]\s*(\d+)/i);
              if (_plM) {
                if (_plM[2] !== undefined && _plM[3] !== undefined) {
                  const _a = parseInt(_plM[2], 10), _b = parseInt(_plM[3], 10);
                  if (!isNaN(_a) && !isNaN(_b)) opts.placement = [_a, _b];
                } else {
                  const _nums = _plM[1].split(/[,\s]+/).map(Number).filter(function(n) { return !isNaN(n); });
                  if (_nums.length) opts.placement = _nums;
                }
              }
            }
            const item = { scriptName: _name, findRegex: seg.findRegex, replaceString: _repM ? _repM[1].trim() : '' };
            Object.keys(opts).forEach(function(k) { item[k] = opts[k]; });
            if (!_seen[_name]) {
              _seen[_name] = 1;
              out.push(item);
            }
          });
          return out;
        };
  E._validateOp = function _validateOp(op) {
          if (!op || typeof op !== 'object') return { ok: false, error: 'OP_NOT_OBJECT' };
          const schema = E.OP_SCHEMA[op.action];
          if (!schema) return { ok: false, error: 'UNKNOWN_ACTION: ' + String(op.action) };
          for (let i = 0; i < schema.required.length; i++) {
            const k = schema.required[i];
            if (op[k] === undefined || op[k] === null || String(op[k]).trim() === '') {
              return { ok: false, error: 'MISSING_FIELD: ' + op.action + '.' + k };
            }
          }
          if (op.action === 'set') {
            if (E.VALID_SET_FIELDS.indexOf(String(op.key).toLowerCase()) < 0) {
              return { ok: false, error: 'SET_UNKNOWN_FIELD: ' + op.key + '（合法字段：' + E.VALID_SET_FIELDS.join('/') + '）' };
            }
          }
          return { ok: true };
        };


        // ★v230 权限预检（前置到 await 可用的地方）：原来"要不要确认"埋在 applyOps 的同步循环里，
        //   只能用 window.confirm（全屏 iframe 下既难看又可能被挡）。现在在调用方先算清楚再 await 应用内弹窗。
        E._opsNeedsPermission = function _opsNeedsPermission(ops, mode) {
          const m = mode || 'auto';
          if (m !== 'ask') return { needed: false, mode: m, count: 0, high: [] };
          const isWrite = function(o) {
            return o && (o.action === 'upsert' || o.action === 'update' || o.action === 'delete' || o.action === 'rename');
          };
          const writes = (ops || []).filter(isWrite);
          const high = writes.filter(function(o) {
            // 交互协议块（todo/ask_user/plan）不落盘，不参与权限确认（plan 有自己的批准卡）
            if (/^(todo|ask_user|plan)\b/i.test(String(o.key || ''))) return false;
            return _PERM_RISK_HIGH.test(String(o.action || '') + ' ' + String(o.key || ''));
          });
          return { needed: high.length > 0, mode: m, count: writes.length, high: high };
        };
  E._buildPermMessage = function _buildPermMessage(info) {
          const lines = [];
          lines.push('本批次共 ' + info.count + ' 个写操作，其中 ' + info.high.length + ' 个属于高风险：');
          info.high.slice(0, 6).forEach(function(o) {
            lines.push('· ' + String(o.action || '').toUpperCase() + ' ' + String(o.key || '').slice(0, 40));
          });
          if (info.high.length > 6) lines.push('· …还有 ' + (info.high.length - 6) + ' 个');
          lines.push('');
          lines.push('允许后全部执行并写入卡片；拒绝则本批次不落盘（已生成的文字仍保留在对话里）。');
          return lines.join('\n');
        };
  E.applyOps = function applyOps(ops, cd, opts) {
          if (!ops || !ops.length || !cd) return {
            modified: false,
            changeLog: {
              added: 0,
              updated: 0,
              deleted: 0,
              fieldUpdates: 0,
              renamed: 0
            }
          };
          let modified = false;
          // ★正则操作块配置解析器：兼容 AI 常见输出变体——
          //   ① 键名别名：findRegex/regex/find/find_regex、replaceString/replacement/replace/replace_string
          //   ② 等号语法：regex=/.../g、replacement=...（parseYamlSimple 只认冒号，等号行会被整体跳过 → 字段全空）
          //   ③ 多行 replacement：replacement= 后跟裸 HTML/script 行（div/script 顶格或缩进）→ 续行拼接保留完整内容
          //   已知字段白名单防误判：script 内 `var raw = ...` 等行不会当成新键（unknown 键不中断 replacement 续行）
          const changeLog = {
            added: 0,
            updated: 0,
            deleted: 0,
            fieldUpdates: 0,
            renamed: 0
          };

          // 确保基础结构存在
          if (!cd.character_book) cd.character_book = {
            entries: []
          };
          if (!cd.character_book.entries) cd.character_book.entries = [];
          if (!cd.extensions) cd.extensions = {};
          if (!cd.extensions.tavern_helper) cd.extensions.tavern_helper = {
            scripts: []
          };
          if (!cd.extensions.tavern_helper.scripts) cd.extensions.tavern_helper.scripts = [];
          if (!cd.extensions.regex_scripts) cd.extensions.regex_scripts = [];

          // ★★ v197 harness timeout-policy（#12）+ 防御模式（#13-14）同步侧落地：
          //   单次回复操作块数量上限——超限批量直接截断，返回结构化错误（不挂死、不无限执行）
          if (ops.length > _H_OP_COUNT_LIMIT) {
            const _truncatedCount = ops.length - _H_OP_COUNT_LIMIT;
            changeLog._opErrors = changeLog._opErrors || [];
            changeLog._opErrors.push('⏱️【操作块超限】本回复共 ' + ops.length + ' 个操作块，超过上限 ' + _H_OP_COUNT_LIMIT +
              '，后 ' + _truncatedCount + ' 个已被截断未执行（harness timeout-policy 同款：超载报错而非挂死）。请分多轮小批量提交，或精简为必要操作。');
            ops = ops.slice(0, _H_OP_COUNT_LIMIT);
          }
          // 批次计时（#12/#15 性能证据）：applyOps 总耗时统计
          const _batchT0 = Date.now();
          // ★v203 #3 workspace-changes：applyOps 前快照卡内容，用于计算本轮变更
          try { _hSnapshotBefore(cd); } catch (_) {}
          // ★v202 permission ask 批次级确认：本批次第一次写操作弹一次 confirm，确认后全批次放行
          // ★v230：调用方若已用应用内弹窗问过（opts.preApproved 为布尔），直接采用其结论
          let _batchAskApproved = (opts && typeof opts.preApproved === 'boolean') ? opts.preApproved : null; // null=未询问, true=已批准, false=已拒绝
          const _writeOpCount = ops.filter(function(o) { return o.action === 'upsert' || o.action === 'update' || o.action === 'delete' || o.action === 'rename'; }).length;
          // ★v198 重复计数按批次重置：一次 applyOps 调用 = 一轮 AI 回复的写操作集合，
          //   同批次内连续 3/5/8 次相同操作块才提醒（AI 死磕同一坑）；跨批次不累计（不同回复的相同操作是新的尝试，不误报）
          _HARNESS_STATE.repeatCalls = {};

          // 合法的顶层字段（set操作用；与 _validateOp 共用 VALID_SET_FIELDS）
          const validFields = E.VALID_SET_FIELDS;

          // MVU条目关键词（Tab隔离时代遗留：Agent模式下 ::操作块 可自由增删改全部领域条目，这两个函数保留作参考，不再被调用）

          ops.forEach(function(op) {
            // ★v221 容错隔离：单条操作块执行异常只记入 _opErrors 并跳过，不中断同批次其余操作；
            //   旧版无 per-op 兜底，某条抛错会冒泡中断 applyOps，导致已成功的改动不刷新预览、不落盘，
            //   并被外层误报为 API 错误（对应"输出了文字、结束后报错、内容丢失"链路成因之一）。
            try {
            // ★v204 修复：permission-presets 接入——写操作前检查权限模式
            // ★v207 排除协议块：todo/ask_user/plan 为"交互协议块"（不落盘），不参与权限拦截——
            //   plan 已有计划卡批准按钮，ask_user 已有回答交互，再弹权限确认属双重确认
            if ((op.action === 'upsert' || op.action === 'update' || op.action === 'delete') &&
                !/^(todo|ask_user|plan)\b/i.test(op.key || '')) {
              try {
                // ★v212：noConfirm=true——批次级确认（22148 区域 _batchAskApproved）统一弹窗，
                //   单条不再重复弹（否则同批多条 delete 会弹 N+1 次确认）
                const _perm = _hPermissionCheck(String(op.action || '').toUpperCase() + ' ' + String(op.key || ''), true);
                if (!_perm.allow) {
                  changeLog._opErrors = changeLog._opErrors || [];
                  changeLog._opErrors.push('🔒【权限拒绝】' + (_perm.reason || '操作被权限模式阻止'));
                  return;
                }
              } catch (_permErr) { logWarn('permissionCheck', _permErr); }
            }
            // ===== ★v202/v203/v207 交互协议块（todo / ask_user / plan）=====
            // ★v262：三个"提前 return"的分支整段迁出到 applyProtocolOp（只写 changeLog、不落盘），
            //   这里只保留分发。handled 表示该 op 已被协议消费；modified 只在 todo 真正生效时为 true。
            const _protoOp = E.applyProtocolOp(op, changeLog);
            if (_protoOp.handled) {
              if (_protoOp.modified) modified = true;
              return;
            }
            // ===== ★v202 permission-presets 权限检查：写操作前校验当前权限模式 =====
            const _isWriteOp = op.action === 'upsert' || op.action === 'update' || op.action === 'delete' || op.action === 'rename';
            if (_isWriteOp) {
              // ★v202 permission：批次级确认——ask 模式只弹一次 confirm，确认后全批次放行
              const _pm = _HARNESS_STATE.permission;
              if (_pm === 'deny') {
                changeLog._opErrors = changeLog._opErrors || [];
                changeLog._opErrors.push('🔒【权限拦截】权限模式为「拒绝」——已阻止 ' + op.action + ' ' + String(op.key || '').slice(0, 30) + '（可在顶栏切换权限模式）');
                changeLog._permissionBlocked = (changeLog._permissionBlocked || 0) + 1;
                return;
              }
              if (_pm === 'ask') {
                // ★v207 分级：批次确认只在含高风险操作（删除/重命名/脚本/正则/计划）时弹出；
                //   纯新增/更新/设置字段的低风险批次自动放行（与 _hPermissionCheck 同源风险表）
                const _batchHasHighRisk = ops.some(function(_o) {
                  return _PERM_RISK_HIGH.test(String(_o.action || '') + ' ' + String(_o.key || ''));
                });
                if (_batchHasHighRisk && _batchAskApproved === null) {
                  try {
                    _batchAskApproved = window.confirm('【权限确认】本回复共 ' + _writeOpCount + ' 个写操作（含高风险：' + op.action + ' ' + String(op.key || '').slice(0, 20) + ' 等）。\n\n点击「确定」允许全部执行，「取消」全部拒绝。\n（可在顶栏切换为「自动」跳过确认）');
                  } catch (_e) { _batchAskApproved = false; }
                }
                if (_batchHasHighRisk && !_batchAskApproved) {
                  changeLog._opErrors = changeLog._opErrors || [];
                  changeLog._opErrors.push('🔒【权限拦截】用户拒绝了本批次写操作（' + op.action + ' ' + String(op.key || '').slice(0, 30) + '）');
                  changeLog._permissionBlocked = (changeLog._permissionBlocked || 0) + 1;
                  return;
                }
              }
            }
            // ★v202 StatsPills：每个通过权限检查的操作块计数
            try { _hStatsAddOp(); } catch (_) {}
            // ===== ★v197 harness repeat-tool-reminder（#11）统一钩子 =====
            // #11 同一操作块（同 action+同 key+同内容 hash）连续 3/5/8 次 → 注入提醒（先温和后详细），
            //     提示换方法或结束任务（与 v194 回滚统计互补：回滚统计防改坏，本钩子防卡死空转）
            // v198 修复：只读操作（read/search/get_goal 等 _action 只读类）不参与重复计数——
            //   轮询/翻页式查看属正常行为，不应被误报"空转"
            const _opContStr = String(op.content || '');
            const _opIsReadonly = /(?:^|[\r\n])_action:[ \t]*(?:read|search|get_goal|get_capability)\b/.test(_opContStr) ||
              op.action === 'read' || op.action === 'search' || op.action === 'get_goal';
            if (_opIsReadonly) {
              // 只读操作跳过重复计数
            } else {
              const _opId = _hOpId(op.action, op.key, op.content);
              const _rep = _hTrackRepeat(_opId);
              if (_rep.remind) {
                changeLog._repeatReminders = changeLog._repeatReminders || [];
                changeLog._repeatReminders.push(
                  (_rep.gentle
                    ? '🔁【重复提醒·温和】你已连续 ' + _rep.count + ' 次发起完全相同的操作（' + String(op.action) + ' ' + String(op.key || '').slice(0, 40) + '）——若前几次未生效，重复相同内容大概率仍不会生效，请换一种方式（先 read 看真实内容 / 改用 _lines 行号 / 缩小范围），或该目标已无需再改就结束这步。'
                    : '🔁【重复提醒·详细】同一操作已连续 ' + _rep.count + ' 次完全相同且未成功——harness repeat-tool-reminder 同款：继续重复只会空转烧 token。请：①先用 `_action: read` 查看目标当前真实内容，确认它到底在不在、长什么样；②根据 read 结果改用行级编辑（_lines 行号定位）精确修改；③若目标本就不存在或已满足需求，结束该操作。'));
              }
            }
            // #12 操作块计时（timeout-policy 同步侧）：每块执行耗时统计，超阈值进 _opTimings 供反馈
            const _opT0 = Date.now();
            // ===== op 前置校验（失败仅记录，不中断整批）=====
            const _v = E._validateOp(op);
            if (!_v.ok) {
              console.warn('[applyOps] op 校验失败:', _v.error, op);
              changeLog._opErrors = changeLog._opErrors || [];
              changeLog._opErrors.push(_v.error);
              return;
            }
            // ★v198 单块耗时检测落地（#12）：同步块完成时统计本块耗时；超 _H_OP_TIME_LIMIT_MS 记录慢块明细
            //   （原来只声明了 _H_OP_TIME_LIMIT_MS 未接入，v198 补上：慢块 + 数量进 _opTimings 供观察反馈）
            try {
              const _opMs = Date.now() - _opT0;
              if (_opMs > _H_OP_TIME_LIMIT_MS) {
                changeLog._opTimings = changeLog._opTimings || {};
                changeLog._opTimings.slowOps = changeLog._opTimings.slowOps || [];
                changeLog._opTimings.slowOps.push({ op: String(op.action || '') + ' ' + String(op.key || '').slice(0, 40), ms: _opMs });
              }
            } catch (_) {}
            // ===== Agent模式：不再按Tab拦截MVU条目（:::操作块可自由增删改全部领域条目）=====

            // ★v267 goal 状态机已迁出到 applyGoalOp（只写 changeLog，不改卡片）
            if (E.applyGoalOp(op, changeLog)) return;
            // ===== ★v265/v266 资产操作（script / regex / 条目）已按职责迁出，这里只做分发 =====
            if (op.action === 'upsert' || op.action === 'update') {
              if (op.key && /^script:/i.test(op.key)) {
                if (E.applyScriptOp(op, cd, changeLog)) modified = true;
                return;
              }
              if (op.key && /^regex:/i.test(op.key)) {
                if (E.applyRegexOp(op, cd, changeLog)) modified = true;
                return;
              }
              if (E.applyEntryOp(op, cd, changeLog)) modified = true;
            } else if (op.action === 'delete') {
              if (E.applyDeleteOp(op, cd, changeLog)) modified = true;
            } else if (op.action === 'set') {
              if (E.applySetOp(op, cd, changeLog, validFields)) modified = true;
            } else if (op.action === 'rename') {
              if (E.applyRenameOp(op, cd, changeLog)) modified = true;
            }
            } catch (_opErr) {
              changeLog._opErrors = changeLog._opErrors || [];
              changeLog._opErrors.push('⚠️【操作块执行异常·已跳过本条】' + (op.action || '?') + ':' + String(op.key || '').slice(0, 40) +
                ' —— ' + (_opErr && _opErr.message ? _opErr.message : String(_opErr)));
              logWarn('applyOps.opException', _opErr);
            }
          });

          // ★v197 批次计时结算（#12/#15 性能证据）：总耗时 + 单块耗时分布进 changeLog._opTimings
          changeLog._opTimings = changeLog._opTimings || {};
          changeLog._opTimings.batchMs = Date.now() - _batchT0;
          changeLog._opTimings.opCount = ops.length;
          // ★v197 goal 阻塞自动检测（#7 blockedReason）：本轮存在行级编辑失败 → 目标记一次失败轮，
          //   连续失败轮 ≥3 且目标 active → 自动标记 blocked（同 blockedReason 持续受阻，防 AI 死磕同一坑）
          try {
            if (changeLog._scriptEditFailures && changeLog._scriptEditFailures.length > 0) {
              const _g0 = _hLoadGoal();
              if (_g0 && (_g0.phase === 'active' || _g0.phase === 'blocked')) {
                _g0._failRounds = (_g0._failRounds || 0) + 1;
                if (_g0._failRounds >= 3 && _g0.phase === 'active') {
                  _g0.phase = 'blocked';
                  _g0.blockedReason = { code: 'repeated_edit_failures', message: '连续 ' + _g0._failRounds + ' 轮行级编辑失败（如未命中/回滚/版本过期），已自动标记阻塞——先 read 真实内容再换编辑方式' };
                }
                _g0.updatedAt = Date.now();
                _hSaveGoal(_g0);
                changeLog._goalResults = changeLog._goalResults || [];
                if (_g0.phase === 'blocked' && _g0._failRounds >= 3) {
                  changeLog._goalResults.push('⛔【目标已自动标记阻塞】连续 ' + _g0._failRounds + ' 轮编辑失败——请先 `_action: read` 目标真实内容、改用 `_lines: 行号` 定位重试；或 `_action: update_goal` + `_update: resume` 继续、`_update: edit` 缩小目标、`_update: block` 保持阻塞');
                } else {
                  changeLog._goalResults.push('⚠️【目标失败计数】' + _g0._failRounds + '/3 轮连续编辑失败——连续 3 轮将自动标记阻塞');
                }
              }
            } else {
              // 本轮无编辑失败：清空失败轮计数（目标健康推进）
              const _g1 = _hLoadGoal();
              if (_g1 && _g1._failRounds) { delete _g1._failRounds; _g1.updatedAt = Date.now(); _hSaveGoal(_g1); }
            }
          } catch (_) {}
          // #7 目标状态机：本批次是 AI 的一次执行轮次，目标轮数 +1（仅当存在 active 目标时计轮）
          _hGoalRoundTicked();
          // ★v202 session-checkpoint：有写操作且 modified=true 时自动快照（写卡前回滚点）
          if (modified) {
            try {
              const _ck = _hPushCheckpoint(cd, {
                label: '写操作快照 ' + new Date().toLocaleTimeString('zh-CN', { hour12: false }),
                changeLog: { added: changeLog.added, updated: changeLog.updated, deleted: changeLog.deleted, renamed: changeLog.renamed }
              });
              if (_ck && _ck.ok) changeLog._checkpoint = { id: _ck.id, total: _HARNESS_STATE.checkpoints.length };
            } catch (_ckErr) { logWarn('checkpoint', _ckErr); }
          }
          // ★v203 #3 workspace-changes：计算本轮变更 diff
          try {
            const _changes = _hComputeChanges(cd);
            if (_changes.length) changeLog._workspaceChanges = _changes;
          } catch (_wcErr) { logWarn('workspaceChanges', _wcErr); }
          return {
            modified: modified,
            changeLog: changeLog
          };
        };
}

export async function run(E) {


        // ===== 离线反馈分析：把撤回/重试语料提炼成 avoid/prefer 写作规约 =====
        // 触发：攒够样本且距上次≥冷却，或用户手动调用 analyzeWritingPreferences()
        E._analyzingPrefs = false;


        // 用户"最后接受基线"——撤回/重试对照以此为基准，避免连续撤回时 baseline 被污染
        E._lastAcceptedSnapshot = null;
  E._cwPreRevokeBackup = null;


        // ==========================================================================
        // ★v318.4 文件附件（任意格式）：选择/拖拽 → 提取文本 → 随消息发给 AI
        //   支持：纯文本与各类代码/配置（自动识别编码 UTF-8/UTF-16/GBK）、
        //         Word(.docx)、Excel(.xlsx/.xlsm)、PowerPoint(.pptx)、PDF（文本型）；
        //         图片走既有「上传图片」多模态通道；其余二进制给明确提示而不是塞乱码。
        // ==========================================================================
        E.FILE_MAX_BYTES = 30 * 1024 * 1024;
        // 单文件读取上限 30MB
        E.FILE_MAX_UNCOMPRESSED_BYTES = 64 * 1024 * 1024;
   // 防 ZIP/PDF 解压炸弹
        E.FILE_MAX_CHARS = 30000;
                   // 单文件提取文本上限
        E.FILE_MAX_TOTAL_CHARS = 60000;
             // 单条消息附件文本总上限
        E.FILE_MAX_COUNT = 6;
                       // 单条消息最多附件数
        E.FILE_TEXT_EXT = /\.(txt|md|markdown|mdx|json|json5|jsonl|yaml|yml|toml|ini|conf|cfg|env|csv|tsv|log|xml|html?|xhtml|css|scss|less|js|mjs|cjs|jsx|ts|tsx|vue|svelte|py|rb|php|java|kt|kts|go|rs|c|h|cpp|hpp|cs|swift|lua|pl|sql|sh|bash|zsh|bat|cmd|ps1|psm1|gradle|properties|svg|tex|bib|rtf|ejs|liquid|handlebars|hbs)$/i;


        // ★v231 CwOps 门面：解析 / 校验 / 黑盒一次到位（实现在本文件，入口只此一处）
        E.CwOps = (function () {
          function parse(raw) { return E.parseOpBlocks(raw); }
          function has(raw) { return E.hasOpBlocks(raw); }
          function validate(op) { return E._validateOp(op); }
          // 黑盒：任意 AI 文本 → { ok, count, ops(通过校验的), rejected[{index,action,key,error}] }
          function parseAndValidate(raw) {
            const ops = parse(raw) || [];
            const accepted = [];
            const rejected = [];
            ops.forEach(function (op, i) {
              let v = null;
              try { v = validate(op); } catch (e) {
                v = { ok: false, error: '校验异常：' + (e && e.message ? e.message : e) };
              }
              if (v && v.ok) accepted.push(op);
              else rejected.push({ index: i, action: (op && op.action) || '', key: (op && op.key) || '', error: (v && v.error) || 'UNKNOWN' });
            });
            return { ok: rejected.length === 0, count: ops.length, ops: accepted, rejected: rejected };
          }
          // ★v232 诊断：回答"为什么没生效"——统计 AI 文本里 ::: 开头/闭合行，指出未解析的原因
          function diagnose(raw) {
            const text = cwTrimThinkOpMarkers(typeof raw === 'string' ? raw : '');
            const ops = parse(text) || [];
            // 所有行首 ::: 后面跟单词的，都当作"疑似操作块"（不限于合法 action——拼错也要能被发现）
            const _openRe = /(?:^|\r?\n)[ \t]*:::[ \t]*([a-z_]+)\b/gi;
            const _known = /^(upsert|update|delete|set|rename)$/i;
            const actions = [];
            let _m;
            while ((_m = _openRe.exec(text)) !== null) actions.push(_m[1].toLowerCase());
            const opens = actions.length;
            const bad = actions.filter(function(a) { return !_known.test(a); });
            const closes = (text.match(/(?:^|\r?\n)[ \t]*:::[ \t]*(?:\r?\n|$)/g) || []).length;
            const issues = [];
            if (opens > 0 && !has(text)) {
              issues.push({
                code: 'OP_UNCLOSED',
                message: '检测到 ' + opens + ' 个操作块开头，但没有找到合法的闭合行（每个操作块必须以单独一行的 ::: 结束）'
              });
            }
            if (bad.length) {
              issues.push({
                code: 'OP_BAD_ACTION',
                message: '有 ' + bad.length + ' 个操作块的动作名不合法（' + Array.from(new Set(bad)).join(' / ') + '），只支持 upsert / update / delete / set / rename'
              });
            }
            if (opens > ops.length && !bad.length) {
              issues.push({
                code: 'OP_UNPARSED',
                message: '有 ' + (opens - ops.length) + ' 个操作块没有被解析（常见原因：块内缺少换行、键名写成了一行）'
              });
            }
            return {
              opens: opens,
              closes: closes,
              parsed: ops.length,
              ok: issues.length === 0,
              issues: issues,
              summary: issues.map(function(x) { return x.message; }).join('；')
            };
          }
          return { parse: parse, has: has, validate: validate, parseAndValidate: parseAndValidate, diagnose: diagnose };
        })();


        // 执行操作数组，返回 { modified, changeLog }
        // ===== op 参数 schema（applyOps 前置校验）=====
        E.VALID_SET_FIELDS = ['name','description','first_mes','system_prompt','personality','scenario','creator_notes','alternate_greetings','creator','character_version','depth_prompt','mes_example','nickname'];
  E.OP_SCHEMA = {
          upsert: { required: ['key'], optional: ['content','keys','secondary_keys','constant','position','selectiveLogic','depth','probability','order','group','sticky','cooldown','delay','role','enabled','match_whole_words'] },
          update: { required: ['key'], optional: ['content','keys','secondary_keys','constant','position','selectiveLogic','depth','probability','order','group'] },
          delete: { required: ['key'], optional: [] },
          set:    { required: ['key'], optional: ['content'] },
          rename: { required: ['oldKey','newKey'], optional: [] }
        };
}
