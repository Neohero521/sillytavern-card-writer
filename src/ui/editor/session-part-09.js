import { logWarn } from '../../core/toast.js';
import { _buildEditExcerpt, _diffLinesStat, _rollbackGuard } from '../../edit/js-fix.js';
import { _LINES_RANGE_RE, _execCodeSegmentEdit, _readLinesWithNumbers, _recordSyntaxWarning, _searchCodeInCard, _syntaxCheckAfterEdit } from '../../edit/lines.js';
import { _applyStructuredEdit, _parseEditSpec } from '../../edit/structured.js';
import { _hSetTodos } from '../../harness/compact.js';
import { _hCreateGoal, _hGoalView, _hUpdateGoal } from '../../harness/goal.js';
import { _hObserveAbsent, _hObserveAfterWrite, _hObservePresent, _hVersionStamp } from '../../harness/observe.js';
import { _hParsePlan, _renderPlanCard } from '../../harness/planui.js';
import { _hParseAskUser, _renderAskUserCard } from '../../harness/render.js';
import { _HARNESS_STATE } from '../../harness/state.js';
import { _findMvuSchemaScriptIndex, _isMvuSchemaScript, neutralizeInitVarContent, normalizeInitVarContent, normalizeMvuSchemaSource } from '../../mvu/initvar.js';
import { normalizeStatusPlaceholderContent, normalizeVarListContent, normalizeVarOutputFormatContent, normalizeVarUpdateRuleContent } from '../../mvu/varlist.js';
import { isFixedMvuScript } from '../../worldbook/fixed-scripts.js';
import { getEntryTemplate, inferEntryConfig } from '../../worldbook/infer.js';
import { _deriveEntryKeys, _stripEntryConfigFromContent } from '../../worldbook/keys.js';
import { _entryCommentCore, _isEjsStageEntry, _isInitVarComment, _stripOuterBrackets, normalizeMvuEntryComment } from '../../worldbook/names.js';
import { _stripCodeFence } from '../../worldbook/normalize.js';
export function defs(E) {


        // ★v267 从 applyOps 迁出：goal 状态机（::: upsert goal:）
        //   为什么：这是主循环里最后一块“提前 return”的分支（get / create / update + 格式错误），约 60 行；
        //   迁出后 applyOps 只剩权限、校验、资产分发与批次收尾。
        //   返回值 = 是否消费该 op：命中 goal: 前缀且动作是 upsert/update 时返回 true（调用方直接 return），
        //   否则 false 交给后续分支。本块从不改卡片，所以不涉及 modified。
        E.applyGoalOp = function applyGoalOp(op, changeLog) {
          if (!((op.action === 'upsert' || op.action === 'update') && op.key && /^goal:/i.test(op.key))) return false;
          const _gc = String(op.content || '');
          const _ga = (_gc.match(/^_action:\s*([a-zA-Z_]+)/m) || [])[1] || '';
          if (_ga === 'get_goal') {
            const _gv = _hGoalView();
            changeLog._goalResults = changeLog._goalResults || [];
            if (!_gv.goal) {
              changeLog._goalResults.push('📌【当前目标】无。需要长任务断点续跑/防跑偏时创建：`::: upsert goal:目标名` + `_action: create_goal` + `_objective: 你要完成的目标` + 可选 `_max_rounds: 8`');
            } else {
              const _g = _gv.goal;
              changeLog._goalResults.push('📌【当前目标】「' + _g.objective + '」｜阶段：' + _g.phase +
                '｜已执行轮数：' + _g.roundsStarted + (_g.maxGoalRounds ? '/' + _g.maxGoalRounds : '') +
                (_g.phase === 'blocked' && _g.blockedReason ? '｜阻塞原因：' + _g.blockedReason.code + '(' + _g.blockedReason.message + ')' : '') +
                '——保持 active 目标不跑偏；用 `_action: update_goal` + `_update: complete|pause|edit…` 管理');
            }
            changeLog._readOnlyActions = true;
            return true;
          }
          if (_ga === 'create_goal') {
            const _obj = (_gc.match(/^_objective:\s*(.+)$/m) || [])[1];
            if (!_obj || !_obj.trim()) {
              changeLog._scriptEditFailures = changeLog._scriptEditFailures || [];
              changeLog._scriptEditFailures.push('⟦goal⟧ 创建失败——缺目标内容：`_action: create_goal` + 下一行 `_objective: 要完成的目标`');
              return true;
            }
            const _mr = (_gc.match(/^_max_rounds:\s*(\d+)/m) || [])[1];
            const _ng = _hCreateGoal(_obj.trim(), _mr ? +_mr : 0);
            changeLog._goalResults = changeLog._goalResults || [];
            changeLog._goalResults.push('🎯【目标已创建】「' + _ng.objective + '」阶段=active，最大轮数=' + (_ng.maxGoalRounds || '不限') +
              '（每轮执行 +1 轮，超过将提醒；完成用 `_action: update_goal` + `_update: complete`）');
            return true;
          }
          if (_ga === 'update_goal') {
            const _up = (_gc.match(/^_update:\s*([a-zA-Z_]+)/m) || [])[1] || '';
            const _obj2 = (_gc.match(/^_objective:\s*(.+)$/m) || [])[1];
            const _mr2 = (_gc.match(/^_max_rounds:\s*(\d+)/m) || [])[1];
            const _bc = (_gc.match(/^_blocked_code:\s*(.+)$/m) || [])[1];
            const _bm = (_gc.match(/^_blocked_message:\s*(.+)$/m) || [])[1];
            const _ur = _hUpdateGoal(_up, _obj2 ? _obj2.trim() : null, _mr2 ? +_mr2 : null, _bc, _bm);
            changeLog._goalResults = changeLog._goalResults || [];
            if (!_ur.ok) {
              changeLog._goalResults.push('⚠️【目标更新失败】' + _ur.error + '——先用 `_action: get_goal` 查看当前目标');
            } else if (_ur.cleared) {
              changeLog._goalResults.push('🗑️【目标已清除】如需新目标用 `_action: create_goal`');
            } else {
              changeLog._goalResults.push('🔄【目标已更新】「' + _ur.goal.objective + '」→ 阶段：' + _ur.goal.phase +
                '｜轮数：' + (_ur.goal.roundsStarted || 0) +
                (_ur.goal.phase === 'blocked' && _ur.goal.blockedReason ? '｜阻塞：' + _ur.goal.blockedReason.code + '(' + _ur.goal.blockedReason.message + ')' : ''));
            }
            return true;
          }
          // goal 块无合法 _action → 提示格式
          changeLog._scriptEditFailures = changeLog._scriptEditFailures || [];
          changeLog._scriptEditFailures.push('⟦goal⟧ 格式错误——content 第一行必须是 `_action: get_goal | create_goal | update_goal` 之一');
          return true;
        };


        // ★v265 从 applyOps 迁出：脚本资产（script: upsert/update）
        //   为什么：脚本分支是资产处理里最大的一块（search / read / 行级编辑 / append / 整体重写 / 新建），
        //   约 200 行嵌在 upsert/update 主分支里；迁出后 applyOps 只剩分发与条目 / 正则两块。
        //   返回值 = 是否修改卡片：固定脚本、只读 read/search、编辑失败/回滚、update 未命中都返回 false；
        //   行级编辑成功、append / 整体重写、新建脚本返回 true。
        //   坑 4 的正面做法：分支里不写 modified，只写 _didModify，所有出口统一 return _didModify。
        E.applyScriptOp = function applyScriptOp(op, cd, changeLog) {
          let _didModify = false;
          // ★v299 脚本名清洗：剥尾随杂符号（AI 常把名字写坏，实测 chatlog 出现 `::: upsert script:脚本1）`
          //   ——带右括号存成了"脚本1）"垃圾副本；统一清洗后匹配现有脚本）
          const scriptName = op.key.replace(/^script:\s*/i, '').replace(/[\s]*[）)\]\]}》、.。]+$/g, '').trim() || '未命名脚本';
          const scripts = cd.extensions.tavern_helper.scripts;
          // 查找现有脚本
          let sFoundIdx = -1;
          for (let si = 0; si < scripts.length; si++) {
            if ((scripts[si].name || '').toLowerCase() === scriptName.toLowerCase() ||
              (scripts[si].id || '') === scriptName) {
              sFoundIdx = si;
              break;
            }
          }
          if (sFoundIdx >= 0) {
            // 更新（固定脚本拦截）
            if (isFixedMvuScript(scripts[sFoundIdx])) {
              console.warn('[opblock] 拦截固定脚本修改:', scriptName);
              return _didModify;
            }
            const _opContent = String(op.content || '');
            // ★v190 Search 工具（solo 的 Grep）：_action: search + _search: 关键词 → 跨脚本/正则/世界书全局搜索
            //   （只读不落盘——目标脚本名只是入口标记，随便写，搜索范围永远是全卡片）
            if (/^_action:\s*search\b/m.test(_opContent)) {
              const _kwM = _opContent.match(/^_search:[ \t]*(.+)$/m) || _opContent.match(/^_find:[ \t]*(.+)$/m) ||
                _opContent.match(/^_query:[ \t]*(.+)$/m) || _opContent.match(/^_keyword:[ \t]*(.+)$/m);
              if (!_kwM || !_kwM[1].trim()) {
                changeLog._scriptEditFailures = changeLog._scriptEditFailures || [];
                changeLog._scriptEditFailures.push('⟦search⟧ 搜索失败——缺关键词：格式为 `_action: search` + 下一行 `_search: 要找的词`');
                return _didModify;
              }
              const _sr = _searchCodeInCard(cd, _kwM[1].trim(), 30);
              // ★v197 harness 观察策略：search 也登记"已见"（结果里已含命中原文片段，可作编辑认知来源）
              _hObservePresent('script:' + scriptName.toLowerCase(), scripts[sFoundIdx].content || '');
              changeLog._searchResults = changeLog._searchResults || [];
              changeLog._searchResults.push('关键词「' + _sr.kw + '」命中 ' + _sr.hits.length + ' 处' +
                (_sr.hits.length >= 30 ? '（已达上限30，可能还有更多）' : '') + '：\n' +
                (_sr.hits.length ? _sr.hits.join('\n') : '（无命中——换个关键词或先 `_action: read` 看看目标）'));
              changeLog._readOnlyActions = true;
              return _didModify;
            }
            // ★v190 Read 工具（solo 的 Read）：_action: read + _lines: a-b → 回显该区间带行号原文
            //   （每次最多60行，省略 _lines 默认前60行——超长脚本省略区想看哪段看哪段）
            if (/^_action:\s*read\b/m.test(_opContent)) {
              const _rdBody = _opContent.replace(/^_action:\s*read\s*[\r\n]+/gm, '')
                .replace(/^_field:\s*[a-zA-Z_]+\s*[\r\n]+/gm, '').trim();
              const _rdLm = _rdBody.match(_LINES_RANGE_RE);
              // ★v312：显式 _lines: a-b 区间按区间长度读（封顶 500），不再固定 60 行（见 mergePartial read 注释）
              const _rdMax2 = (_rdLm && _rdLm[1] && _rdLm[2]) ? Math.min(500, Math.max(1, parseInt(_rdLm[2], 10) - parseInt(_rdLm[1], 10) + 1)) : 60;
              const _rdRes = _readLinesWithNumbers(scripts[sFoundIdx].content || '',
                _rdLm ? _rdLm[1] : 1, _rdLm && _rdLm[2] ? _rdLm[2] : null, _rdMax2);
              // ★v197 harness 观察策略：#1 先读才能改的数据源——read 登记"已见 + 版本戳"
              _hObservePresent('script:' + scriptName.toLowerCase(), scripts[sFoundIdx].content || '');
              changeLog._readResults = changeLog._readResults || [];
              changeLog._readResults.push('⟦' + scriptName + '⟧ 第' + _rdRes.from + '-' + _rdRes.to + '行 / 共' + _rdRes.total + '行' +
                (_rdRes.truncated ? '（本次读取区间已按单次 500 行上限截断——请继续下一页 _lines: 再 read）' : '') +
                '｜版本 ' + _hVersionStamp('script:' + scriptName.toLowerCase()) +
                '（编辑时加 `_version: 上面这串` 可防基于旧版本覆盖）：\n' + _rdRes.text);
              changeLog._readOnlyActions = true;
              return _didModify;
            }
            // ★脚本行级编辑（像代码编辑器改代码，不整体重写；v184 扩展 insert/insert_before 任意位置插入）：
            //   _action: replace → 旧代码段\n---\n新代码段（精确替换任意一行/多行）
            //   _action: delete → 旧代码段原文（精确删除）
            //   _action: insert → 锚点段\n---\n新代码（插到锚点段之后）；insert_before → 插到锚点段之前
            const replaceMode = /^_action:\s*replace\b/m.test(_opContent);
            const deleteMode = /^_action:\s*delete\b/m.test(_opContent);
            const insertMode = /^_action:\s*insert\b/m.test(_opContent);
            const insertBeforeMode = /^_action:\s*insert_before\b/m.test(_opContent);
            if (replaceMode || deleteMode || insertMode || insertBeforeMode) {
              // ★v187.7 自动剥离元数据行：_action: 和 _field: 都从 body 中剥离
              //   （即使AI在脚本块里错误地写了 _field: replaceString，也不会被当成旧代码段的一部分）
              const _body = _opContent
                .replace(/^_action:\s*(?:replace|delete|insert|insert_before)\s*[\r\n]+/gm, '')
                .replace(/^_field:\s*[a-zA-Z_]+\s*[\r\n]+/gm, '')  // 自动剥离 _field: 行（正则用的字段，AI可能误写到脚本块里）
                .trim();
              const _target = scripts[sFoundIdx].content || '';
              const _segAct = deleteMode ? 'delete' : (insertBeforeMode ? 'insert_before' : (insertMode ? 'insert' : 'replace'));
              // ★v321.5 replace + 整段新代码（无 --- / find / _lines）→ 整脚本替换，不再误报“缺少 --- 分隔行”
              if (replaceMode && _body && !/\n\s*---\s*\n/.test('\n' + _body + '\n') && !/(^|\n)\s*find\s*:/.test(_body) && !/^_lines:/m.test(_body)) {
                const _oldWhole = String(_target || '');
                const _wholeRb = _rollbackGuard(changeLog, 'script', scriptName, _oldWhole, _body, null, '');
                if (_wholeRb) {
                  changeLog._scriptEditFailures = changeLog._scriptEditFailures || [];
                  changeLog._scriptEditFailures.push('⟦' + scriptName + '⟧ ' + _wholeRb.error);
                  return _didModify;
                }
                try {
                  const _dsW = _diffLinesStat(_oldWhole, _body);
                  if (_dsW && _dsW.sameRatio >= 0.6 && _dsW.changed >= 3) {
                    changeLog._fullRewriteWarnings = changeLog._fullRewriteWarnings || [];
                    changeLog._fullRewriteWarnings.push('⟦' + scriptName + '⟧ 被整体重写（' + _dsW.total + ' 行里只改了 ' + _dsW.changed + ' 行，' + Math.round(_dsW.sameRatio * 100) + '% 内容没变）——本轮已保存，但违反行级编辑协议');
                  }
                } catch (_dsWE) {}
                scripts[sFoundIdx].content = _body;
                _didModify = true;
                changeLog.updated++;
                _syntaxCheckAfterEdit(changeLog, 'script', scriptName, _oldWhole, _body);
                return _didModify;
              }
              // ★v188 统一编辑执行器（IDE式）：漂移补偿 + 编辑回显 + 语法体检
              //   （v184 原先只做鲁棒匹配——命中了但改错位置/改出语法错误都不会被发现）
              const _res = _execCodeSegmentEdit(changeLog, 'script', scriptName,
                'script:' + scriptName.toLowerCase(), _target, _segAct, _body);
              if (!_res.ok) {
                console.warn('[opblock] 脚本行级编辑失败：⟦' + scriptName + '⟧ ' + _res.error);
                // ★v183 失败必须反馈：写入 changeLog 供 ReAct 观察告诉 AI（原先静默失败，AI 以为改成功了）
                changeLog._scriptEditFailures = changeLog._scriptEditFailures || [];
                changeLog._scriptEditFailures.push('⟦' + scriptName + '⟧ ' + (deleteMode ? '删除' : (replaceMode ? '替换' : '插入')) + _res.error);
                return _didModify;
              }
              scripts[sFoundIdx].content = _res.content;
              _didModify = true;
              changeLog.updated++;
              return _didModify;
            }
            // ★大型脚本分段追加：块内第一行 _action: append → 新段拼接到已有脚本末尾（保留旧内容）
            const appendMode = /^_action:\s*append\b/m.test(_opContent);
            if (appendMode) {
              // ★v187.7 自动剥离元数据行：_action: 和 _field: 都剥离
              let _newSeg = String(op.content || '')
                .replace(/^_action:\s*append\s*[\r\n]+/gm, '')
                .replace(/^_field:\s*[a-zA-Z_]+\s*[\r\n]+/gm, '')
                .trim();
              // ★3.0.4 修复：原版提示词要求 append 用 `replace:`，但执行分支此前只认裸正文，
              //   会把 `replace:` 这行原样追加进脚本。这里按结构化编辑块再解析一次，
              //   兼容 `replace: 文本` / `replace: |-` 多行块；裸正文行为保持不变。
              try {
                const _appSpec = _parseEditSpec(_newSeg);
                if (_appSpec && _appSpec._hasReplace) {
                  const _appEdit = _applyStructuredEdit('', 'append', _appSpec);
                  if (_appEdit && _appEdit.ok) _newSeg = _appEdit.content;
                }
              } catch (_appSpecErr) {}
              const _oldScApp = String(scripts[sFoundIdx].content || '');
              // ★v190 edit-lint-rollback：追加段把语法从好改坏 → 回滚不落盘（附脚本末尾原文供对照）
              const _oldAppLines = _oldScApp.split(/\r?\n/);
              const _appEx = _buildEditExcerpt(_oldAppLines, Math.max(0, _oldAppLines.length - 3), _oldAppLines.length - 1, 3);
              const _appRb = _rollbackGuard(changeLog, 'script', scriptName, _oldScApp, _oldScApp + '\n' + _newSeg, null, _appEx);
              if (_appRb) {
                changeLog._scriptEditFailures = changeLog._scriptEditFailures || [];
                changeLog._scriptEditFailures.push('⟦' + scriptName + '⟧ 追加' + _appRb.error);
                return _didModify;
              }
              scripts[sFoundIdx].content = _oldScApp + '\n' + _newSeg;
              _didModify = true;
              changeLog.updated++;
              // ★v197 观察策略：append 后登记观察（写即观察，同轮后续行级编辑放行）
              _hObserveAfterWrite('script:' + scriptName.toLowerCase(), scripts[sFoundIdx].content);
              // ★v188 语法体检（追加后全文检查）
              _syntaxCheckAfterEdit(changeLog, 'script', scriptName, _oldScApp, scripts[sFoundIdx].content);
            } else {
              // ★v185 整体重写守卫（applyOps脚本路径）：老脚本被整段覆盖但只改了几十行 → 违规反馈（已保存）
              const _oldSc = String(scripts[sFoundIdx].content || '');
              let _newSc = String(op.content || '');
        // ★v319.13：更新变量结构脚本时同样做可运行化
        try {
          if (typeof normalizeMvuSchemaSource === 'function' &&
            /变量结构|mvu[-_]?schema|registerMvuSchema|mvu_zod/i.test(String(scriptName || '') + ' ' + _newSc)) {
            _newSc = normalizeMvuSchemaSource(_newSc);
          }
        } catch (_nzUpdE) {}
              // ★v190 edit-lint-rollback：整体重写把语法从好改坏 → 回滚不落盘（v185守卫只标记违规，语法坏是硬伤必须拦）
              const _rwRb = _rollbackGuard(changeLog, 'script', scriptName, _oldSc, _newSc, null, '');
              if (_rwRb) {
                changeLog._scriptEditFailures = changeLog._scriptEditFailures || [];
                changeLog._scriptEditFailures.push('⟦' + scriptName + '⟧ 整体重写' + _rwRb.error);
                return _didModify;
              }
              scripts[sFoundIdx].content = op.content || '';
              _didModify = true;
              changeLog.updated++;
              // ★v299 修复语义强制回执（治"AI 不主动行级替换、反复整体重写"）：用户明确要求修复
              //   （修复/修一下/又没了/还是没有/不显示/不见了）却整体重写整脚本 → 推入失败回执（⛔ 开头，
              //   必进下轮 observationFailures），不再只给 ⚠️ 软提示。实测 chatlog：悬浮窗 6 轮才修好，
              //   用户点名"行级替换"AI 才改用行级编辑——整体重写从未收到"失败"信号是主因。
              const _fixReq = /修复|修一下|修不好|修不了|又没了|还是没有|没反应|不见了|再修|怎么.*没了|不显示|不能用|还是没|重新弄/.test(String(E.lastUserInput || ''));
              if (_fixReq) {
                changeLog._scriptEditFailures = changeLog._scriptEditFailures || [];
                changeLog._scriptEditFailures.push('⛔⟦' + scriptName + '⟧ 用户本次是修复请求（"' + String(E.lastUserInput || '').replace(/\s+/g, ' ').slice(0, 40) + '"）而你整体重写了整脚本——整体重写是"修了又没"多轮往返的根因（同类问题已发生过：悬浮窗连续几轮修不好）。下一轮必须：①先用 `_action: read` + `_lines:` 看当前真实源码；②用 `_action: replace`/`_action: insert`/`_action: delete` + `_lines:` 行号只改问题行。若确实需要重构，先输出一句话说明"为什么必须整体重写"再动手');
              }
              // ★v197 观察策略：整体重写后登记观察（写即观察）
              _hObserveAfterWrite('script:' + scriptName.toLowerCase(), scripts[sFoundIdx].content);
              if (!changeLog._editedAssets) changeLog._editedAssets = [];
              const _akRW = 'script:' + scriptName.toLowerCase();
              if (changeLog._editedAssets.indexOf(_akRW) < 0) changeLog._editedAssets.push(_akRW);
              if (_oldSc.trim() && _newSc.trim()) {
                const _dsSc = _diffLinesStat(_oldSc, _newSc);
                if (_dsSc && _dsSc.sameRatio >= 0.6 && _dsSc.changed >= 3) {
                  changeLog._fullRewriteWarnings = changeLog._fullRewriteWarnings || [];
                  changeLog._fullRewriteWarnings.push('⟦' + scriptName + '⟧ 脚本被整体重写（' + _dsSc.total + ' 行里只改了 ' + _dsSc.changed + ' 行，' + Math.round(_dsSc.sameRatio * 100) + '% 内容没变）——本轮已保存，但违反行级编辑协议；下次同等改动必须用 ::: upsert script:' + scriptName + ' + _action: replace 只输出改动的行');
                }
                // ★v197 harness plan-mode（#10）：重大改动（整脚本重写且体量超阈值）→ 提示"计划待确认"
                //   写卡器为自动 Agent 环境（无法人工点批准），落地为"先计划后执行"契约：
                //   本次已执行但标记为待确认，要求 AI 下一轮要么确认该改动方向、要么用回滚+行级编辑重做
                const _rwLines = _dsSc ? _dsSc.total : (_oldSc.split(/\r?\n/).length);
                if (_rwLines >= 80) {
                  changeLog._planConfirmations = changeLog._planConfirmations || [];
                  changeLog._planConfirmations.push('🧭【计划模式】「' + scriptName + '」是重大改动（整脚本 ' + _rwLines + ' 行被整体重写）。harness plan-mode 同款：重大改动应先出计划待批准再执行——本轮已执行，请在下一轮回复开头确认这个方向（或说明为何需要整体重写），若判断不对：立即用行级编辑（_action: replace + _lines: 行号）把需要保留的旧段改回去，不要继续叠加重写');
                }
              }
              // ★v188 语法体检（整体重写后）
              _syntaxCheckAfterEdit(changeLog, 'script', scriptName, _oldSc, String(scripts[sFoundIdx].content || ''));
            }
          } else if (op.action === 'upsert') {
            // ★v190 只读工具兜底：search 不需要目标存在（全局搜索），目标名随便写
            const _opContentNE = String(op.content || '');
            if (/^_action:\s*search\b/m.test(_opContentNE)) {
              const _kwM = _opContentNE.match(/^_search:[ \t]*(.+)$/m) || _opContentNE.match(/^_find:[ \t]*(.+)$/m) ||
                _opContentNE.match(/^_query:[ \t]*(.+)$/m) || _opContentNE.match(/^_keyword:[ \t]*(.+)$/m);
              if (_kwM && _kwM[1].trim()) {
                const _sr = _searchCodeInCard(cd, _kwM[1].trim(), 30);
                changeLog._searchResults = changeLog._searchResults || [];
                changeLog._searchResults.push('关键词「' + _sr.kw + '」命中 ' + _sr.hits.length + ' 处' +
                  (_sr.hits.length >= 30 ? '（已达上限30，可能还有更多）' : '') + '：\n' +
                  (_sr.hits.length ? _sr.hits.join('\n') : '（无命中——换个关键词，或看看上方「当前已有脚本/正则脚本」清单核对资产名）'));
                changeLog._readOnlyActions = true;
              } else {
                changeLog._scriptEditFailures = changeLog._scriptEditFailures || [];
                changeLog._scriptEditFailures.push('⟦search⟧ 搜索失败——缺关键词：格式为 `_action: search` + 下一行 `_search: 要找的词`');
              }
              return _didModify;
            }
            // ★v188 修复：编辑指令（_action:/_lines:）打到不存在的脚本时，原先会把指令文本
            //   当代码新建一个坏脚本——现改为报失败并引导核对脚本名（正则路径v184已有此保护，脚本路径漏了）
            if (/^_action:\s*(?:replace|delete|insert|insert_before|append|read)\b/m.test(String(op.content || '')) || /^_lines:/m.test(String(op.content || ''))) {
              console.warn('[opblock] 编辑指令打到不存在的脚本:', scriptName);
              changeLog._scriptEditFailures = changeLog._scriptEditFailures || [];
              changeLog._scriptEditFailures.push('⟦' + scriptName + '⟧ 行级编辑失败——目标脚本不存在（请从上方「当前已有脚本」清单核对脚本名后重试；若想新建脚本，请去掉 _action:/_lines: 指令行、直接输出完整代码）');
              return _didModify;
            }
            // 新增脚本（★v183：若块内首行是 _action: append/replace 残留指令，剥离指令行再创建，
            //   避免"追加到不存在脚本"时把 _action 文本存进代码；v184 兼容 insert/insert_before）
            // ★v187.7 自动剥离元数据行：_action: 和 _field: 都剥离（防止AI误把正则字段写到脚本里）
            let _newScriptContent = String(op.content || '')
            .replace(/^_action:\s*(?:append|replace|delete|insert|insert_before)\s*[\r\n]+/gm, '')
            .replace(/^_field:\s*[a-zA-Z_]+\s*[\r\n]+/gm, '')
            .trim() || op.content || '';
          // ★v319.13：变量结构脚本走 ops 通道时也做「可运行化」——剥 import z、补 mvu_zod 注册头、
          //   包 $(() => registerMvuSchema(...))。此前只有「散装脚本」通道做，ops 通道会把坏 schema 原样落盘。
          try {
            if (typeof normalizeMvuSchemaSource === 'function' &&
              /变量结构|mvu[-_]?schema|registerMvuSchema|mvu_zod/i.test(String(scriptName || '') + ' ' + _newScriptContent)) {
              _newScriptContent = normalizeMvuSchemaSource(_newScriptContent);
            }
          } catch (_nzOpsE) {}
            // ★v311：操作块通道的"脚本N"垃圾防护（用户实况：生成状态栏时 AI 主动用
            //   `::: upsert script:脚本1/脚本3` 把状态栏 JS 拆成垃圾脚本落盘）。
            //   判定：名字是"脚本N"（无意义自动命名）且内容带状态栏 DOM/变量特征 → 拒绝落盘，
            //   强反馈要求并入状态栏 HTML 的 <script>（只挡"脚本N"格式 + 状态栏特征，不误伤真实脚本）
            try {
              const _sbNm = String(scriptName || '').trim();
              const _sbSc = String(_newScriptContent || '');
              if (/^脚本\d+$/.test(_sbNm) && /(?:document\.getElementById|const\s+(?:el|\$id)\s*=\s*\(?\s*id\b|populateCharacterData|getAllVariables|waitGlobalInitialized|VARIABLE_UPDATE_ENDED|renderChars\s*\(|sb-chars|sb-logs)/.test(_sbSc)) {
                changeLog._scriptEditFailures = changeLog._scriptEditFailures || [];
                changeLog._scriptEditFailures.push('⟦' + scriptName + '⟧ 疑似状态栏 JS 被拆出成独立脚本（状态栏 HTML 的 <script> 必须整体写在一个 ```html 代码块里，禁止拆成"脚本N"垃圾脚本）——已拒绝落盘。请把这段代码并入状态栏 HTML 的 <script> 标签重新输出');
                return _didModify;
              }
            } catch (_sbOp) {}
            // ★v319.17 变量结构去重：已有 schema 脚本时更新它，不要再 push 第二份（用户实况：生成两份变量结构）
          try {
            if (_isMvuSchemaScript({ name: scriptName, content: _newScriptContent })) {
              const _exIdx = _findMvuSchemaScriptIndex(scripts);
              if (_exIdx >= 0) {
                scripts[_exIdx].content = _newScriptContent;
                scripts[_exIdx].name = '变量结构';
                scripts[_exIdx].id = 'mvu-schema';
                _didModify = true;
                changeLog.updated++;
                _hObservePresent('script:变量结构', _newScriptContent);
                _syntaxCheckAfterEdit(changeLog, 'script', '变量结构', '', _newScriptContent);
                return _didModify;
              }
            }
          } catch (_dupScE) {}
          scripts.push({
            type: 'script',
            name: scriptName,
              enabled: true,
              content: _newScriptContent,
              id: 'script-' + Date.now() + '-' + Math.floor(Math.random() * 10000)
            });
            // ★v197 观察策略：新建即观察（本会话已见），同轮后续行级编辑放行
            _hObservePresent('script:' + scriptName.toLowerCase(), _newScriptContent);
            if (!changeLog._editedAssets) changeLog._editedAssets = [];
            if (changeLog._editedAssets.indexOf('script:' + scriptName.toLowerCase()) < 0) changeLog._editedAssets.push('script:' + scriptName.toLowerCase());
            _didModify = true;
            changeLog.added++;
            // ★v188 新建脚本同样体检（AI首次生成的代码可能带语法错误，落盘即报）
            _syntaxCheckAfterEdit(changeLog, 'script', scriptName, '', _newScriptContent);
          }
          return _didModify;
        };

        // ★v266 从 applyOps 迁出：正则资产（regex: upsert/update）
        //   为什么：正则分支是 applyOps 里最后一块资产处理（字段级合并 / 行级编辑 / read / search / 新建），
        //   约 190 行。迁出后 applyOps 只剩权限、校验、分发和 goal 状态机。
        //   返回值 = 是否修改卡片：空名、只读 read/search、目标不存在、固定正则、失败都返回 false；
        //   行级编辑成功、字段级合并、新建返回 true。坑 4 同款：只写 _didModify，出口统一 return。
        // ★v321.5 findRegex 有捕获组但 replaceString 没用 $1 → 警告（标签内正文只能靠 $1 渲染）
        // ★v322.9 完整 HTML 必须用 ```html 围栏；裸 HTML 记警告，下轮要求返工
        E._ensureHtmlFence = function _ensureHtmlFence(html) {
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
  E._checkCaptureString = function _checkCaptureString(changeLog, name, rx) {
          try {
            const fr = String((rx && rx.findRegex) || '');
            const rs = String((rx && rx.replaceString) || '');
            if (!fr || !rs) return;
            // ★v321.6 正文美化标准模板靠 getChatMessages+extractContent 取标签内容，不用 $1——跳过误报
            if (/extractContent|getMessageData/.test(rs)) return;
            if (/\[界面\]正文美化/.test(String(name || ''))) return;
            if (!/\((?!\?)/.test(fr)) return;
            if (rs.indexOf('$1') >= 0) return;
            _recordSyntaxWarning(changeLog, name, 'findRegex 有捕获组，但 replaceString 没用 $1' + (rs.indexOf('getChatMessages') >= 0 ? '（而是在用 getChatMessages 读整条消息）' : '') + '——标签内正文应直接用 $1 渲染');
          } catch (_e) {}
        };

        // ★3.0.13（真实会话实证）：AI 用 ::: upsert regex:[美化]MVU状态栏 交付了写死 defaultState 的静态面板，
        //   没有任何读变量入口，写卡器照单全收 → 门禁"正则有变化"放行 → 最终卡的状态栏永远不显示变量。
        //   规则：状态栏正则（名含 MVU状态栏，或渲染 StatusPlaceHolderImpl 的 markdownOnly 正则）的完整 HTML
        //   必须至少含 1 个读变量特征，否则记 🚨 语法体检（界面步骤门禁硬失败），要求按标准 init 重写。
        E._checkStatusBarMvu = function _checkStatusBarMvu(changeLog, name, rx) {
          try {
            if (!rx || typeof rx !== 'object') return true;
            const nm = String(name || '');
            const fr = String(rx.findRegex || '');
            const isSb = nm.indexOf('MVU状态栏') >= 0 ||
              (fr.indexOf('StatusPlaceHolder') >= 0 && !!rx.markdownOnly && !rx.promptOnly);
            if (!isSb) return true;
            const rs = String(rx.replaceString || '');
            if (!/<(!doctype|html|head|body)[\s>]/i.test(rs)) return true;   // 非完整 HTML 文档（片段/配置）不检 → 必须返回 true，否则调用方当成拒收
            const features = ['getAllVariables', 'getVariables', 'stat_data', 'populateCharacterData', 'Mvu.events', 'waitGlobalInitialized'];
            const hit = features.filter(function(f) { return rs.indexOf(f) >= 0; });
            if (hit.length === 0) {
              // ★3.0.14：完整 HTML 文档的状态栏一个读变量入口都没有 → 不再只是 🚨 警告后落盘，直接拒收
              //   （真实案例：艾莲诺拉卡最终落盘的 [美化]MVU状态栏 是一份"角色卡协议生成器"网页，上卡后不显示任何变量）
              changeLog._scriptEditFailures = changeLog._scriptEditFailures || [];
              changeLog._scriptEditFailures.push('⟦' + nm + '⟧ 状态栏 HTML 已拒绝落盘：整个文档没有任何读变量入口（缺 getAllVariables/getVariables/stat_data/Mvu.events），这是一份静态页面而不是 MVU 状态栏——' +
                '必须重写：await waitGlobalInitialized(\'Mvu\'); populateCharacterData(); ' +
                'eventOn(Mvu.events.VARIABLE_UPDATE_ENDED, (variables) => populateCharacterData(variables)); ' +
                'populateCharacterData() 内用 getAllVariables() + _.get(all_variables,"stat_data.路径",默认值) 逐项填充；禁止写死默认数据、禁止做成带按钮/选项卡的工具页面');
              return false;
            }
            if (hit.length < 2 && !/stat_data/.test(rs)) {
              _recordSyntaxWarning(changeLog, nm,
                '状态栏 HTML 读变量入口不完整（只命中 ' + hit.join('/') + '，缺 stat_data 路径读取），上卡后可能显示默认值——' +
                'populateCharacterData() 内必须用 getAllVariables() + _.get(all_variables,"stat_data.路径",默认值) 逐项填充，init 里 await waitGlobalInitialized(\'Mvu\') 并 eventOn(Mvu.events.VARIABLE_UPDATE_ENDED, ...) 刷新');
            }
          } catch (_e) {}
          return true;
        };
  E.applyRegexOp = function applyRegexOp(op, cd, changeLog) {
          let _didModify = false;
          const regexName = op.key.replace(/^regex:\s*/i, '').trim();
          if (!regexName) {
            console.warn('[opblock] 跳过空正则名');
            return _didModify;
          }
          const cfg = E._parseRegexOpConfig(op.content || '') || {};
          // ★空值清洗：parseYamlSimple 把 `replaceString:`（空值）解析为 {}，String({}) 会变 "[object Object]"
          const _rxStr = function(v) {
            if (v === undefined || v === null) return '';
            if (typeof v === 'object' && !Array.isArray(v)) return '';
            return String(v);
          };
          cd.extensions = cd.extensions || {};
          if (!Array.isArray(cd.extensions.regex_scripts)) cd.extensions.regex_scripts = [];
          let rFoundIdx = -1;
          for (let ri = 0; ri < cd.extensions.regex_scripts.length; ri++) {
            const rr = cd.extensions.regex_scripts[ri];
            if ((rr.scriptName || rr.script_name || '').toLowerCase() === regexName.toLowerCase() ||
              (rr.id || '') === regexName) {
              rFoundIdx = ri;
              break;
            }
          }
          // ★v184 正则内容行级编辑（IDE式增删改查）：块内 _action: + _field: → 对 findRegex/replaceString
          //   做段级编辑（改状态栏HTML一个标题/一段CSS不再整份重写）。格式：
          //   _action: replace（旧段\n---\n新段）/ delete（要删的段）/ insert（锚点\n---\n新代码，插锚点后）
          //   / insert_before（插锚点前）/ append（追加到末尾）；_field: replaceString|findRegex（默认 replaceString）
          const _rxRaw = String(op.content || '');
          const _rxSegM = _rxRaw.match(/^_action:\s*(replace|delete|insert|insert_before|append|read|search)\b/m);
          // ★v321.5 _action: replace + 整段新内容（没有 find:/---/_lines:）= 整字段替换，不是行级编辑
          let _rxWholeReplace = false;
          try {
            if (_rxSegM && _rxSegM[1] === 'replace') {
              const _fldW = (_rxRaw.match(/^_field:\s*(replaceString|findRegex)\b/m) || [])[1] || 'replaceString';
              const _bodyW = _rxRaw.replace(/^_action:\s*[a-z_]+\s*[\r\n]+/gm, '').replace(/^_field:\s*[a-zA-Z_]+\s*[\r\n]+/gm, '').trim();
              if (_fldW === 'replaceString' && _bodyW && !/\n\s*---\s*\n/.test('\n' + _bodyW + '\n') && !/(^|\n)\s*find\s*:/.test(_bodyW) && !/^_lines:/m.test(_bodyW)) {
                _rxWholeReplace = true;
              }
            }
          } catch (_rxWrE) {}
          if (_rxSegM && !_rxWholeReplace) {
            const _segAct = _rxSegM[1];
            // ★v190 Search 工具（与脚本路径同款全局搜索，目标正则名只是入口标记）
            if (_segAct === 'search') {
              const _kwM = _rxRaw.match(/^_search:[ \t]*(.+)$/m) || _rxRaw.match(/^_find:[ \t]*(.+)$/m) ||
                _rxRaw.match(/^_query:[ \t]*(.+)$/m) || _rxRaw.match(/^_keyword:[ \t]*(.+)$/m);
              if (!_kwM || !_kwM[1].trim()) {
                changeLog._scriptEditFailures = changeLog._scriptEditFailures || [];
                changeLog._scriptEditFailures.push('⟦search⟧ 搜索失败——缺关键词：格式为 `_action: search` + 下一行 `_search: 要找的词`');
                return _didModify;
              }
              const _sr = _searchCodeInCard(cd, _kwM[1].trim(), 30);
              changeLog._searchResults = changeLog._searchResults || [];
              changeLog._searchResults.push('关键词「' + _sr.kw + '」命中 ' + _sr.hits.length + ' 处' +
                (_sr.hits.length >= 30 ? '（已达上限30，可能还有更多）' : '') + '：\n' +
                (_sr.hits.length ? _sr.hits.join('\n') : '（无命中——换个关键词或看看上方「当前已有正则脚本」清单）'));
              changeLog._readOnlyActions = true;
              return _didModify;
            }
            // ★v190 Read 工具：_action: read + _lines: a-b → 回显该正则字段区间带行号原文
            if (_segAct === 'read') {
              if (rFoundIdx < 0) {
                changeLog._scriptEditFailures = changeLog._scriptEditFailures || [];
                changeLog._scriptEditFailures.push('⟦' + regexName + '⟧ 查看失败——目标正则不存在（请从上方「当前已有正则脚本」复制精确名称）');
                return _didModify;
              }
              const _oldRxRd = cd.extensions.regex_scripts[rFoundIdx];
              if (_oldRxRd && _oldRxRd.id && /^(d668c8a6-fa6a-444d-a5d6-8f68b73a3c36|5bb4b588-23ca-4564-8df5-882104eff764|6fb572ae-a9ea-436d-9779-ad100f1ff7f5|bf1b7441-5cf1-426d-bd6c-911332be9923|mvu-beautify-complete|mvu-beautify-thinking|mvu-status-hide)$/.test(_oldRxRd.id)) {
                changeLog._scriptEditFailures = changeLog._scriptEditFailures || [];
                changeLog._scriptEditFailures.push('⟦' + regexName + '⟧ 查看失败——系统固定正则受保护（思维链/变量更新/隐藏标记）');
                return _didModify;
              }
              const _rdFldM = _rxRaw.match(/^_field:\s*(replaceString|findRegex)\b/m);
              const _rdFld = _rdFldM ? _rdFldM[1] : 'replaceString';
              const _rdBody = _rxRaw.replace(/^_action:\s*[a-z_]+\s*[\r\n]+/gm, '').replace(/^_field:\s*[a-zA-Z_]+\s*[\r\n]+/gm, '').trim();
              const _rdLm = _rdBody.match(_LINES_RANGE_RE);
              // ★v312：显式 _lines: a-b 区间按区间长度读（封顶 500）——状态栏 replaceString 454 行一次读全
              const _rdMax3 = (_rdLm && _rdLm[1] && _rdLm[2]) ? Math.min(500, Math.max(1, parseInt(_rdLm[2], 10) - parseInt(_rdLm[1], 10) + 1)) : 60;
              const _rdRes = _readLinesWithNumbers(String(_oldRxRd[_rdFld] || ''),
                _rdLm ? _rdLm[1] : 1, _rdLm && _rdLm[2] ? _rdLm[2] : null, _rdMax3);
              // ★v197 观察策略：正则 read 登记"已见 + 版本戳"（assetKey 与 _execCodeSegmentEdit 一致用冒号）
              _hObservePresent('regex:' + regexName.toLowerCase() + ':' + _rdFld, String(_oldRxRd[_rdFld] || ''));
              changeLog._readResults = changeLog._readResults || [];
              changeLog._readResults.push('⟦' + regexName + '.' + _rdFld + '⟧ 第' + _rdRes.from + '-' + _rdRes.to + '行 / 共' + _rdRes.total + '行' +
                (_rdRes.truncated ? '（本次读取区间已按单次 500 行上限截断——请继续下一页 _lines: 再 read）' : '') +
                '｜版本 ' + _hVersionStamp('regex:' + regexName.toLowerCase() + ':' + _rdFld) +
                '（编辑时加 `_version: 上面这串` 可防基于旧版本覆盖）：\n' + _rdRes.text);
              changeLog._readOnlyActions = true;
              return _didModify;
            }
            if (rFoundIdx < 0) {
              changeLog._scriptEditFailures = changeLog._scriptEditFailures || [];
              changeLog._scriptEditFailures.push('⟦' + regexName + '⟧ 行级编辑失败——目标正则不存在（请从上方「当前已有正则脚本」复制精确名称）');
              return _didModify;
            }
            const _oldRx = cd.extensions.regex_scripts[rFoundIdx];
            // 系统固定正则1-5禁止编辑（状态栏 mvu-status-bar 是AI可编辑资产，放行）
            if (_oldRx && _oldRx.id && /^(d668c8a6-fa6a-444d-a5d6-8f68b73a3c36|5bb4b588-23ca-4564-8df5-882104eff764|6fb572ae-a9ea-436d-9779-ad100f1ff7f5|bf1b7441-5cf1-426d-bd6c-911332be9923|mvu-beautify-complete|mvu-beautify-thinking|mvu-status-hide)$/.test(_oldRx.id)) {
              console.warn('[opblock] 拦截系统固定正则行级编辑:', regexName);
              changeLog._scriptEditFailures = changeLog._scriptEditFailures || [];
              changeLog._scriptEditFailures.push('⟦' + regexName + '⟧ 系统固定正则受保护不可编辑（思维链/变量更新/隐藏标记）');
              return _didModify;
            }
            const _fldM = _rxRaw.match(/^_field:\s*(replaceString|findRegex)\b/m);
            const _segField = _fldM ? _fldM[1] : 'replaceString';
            const _segBody = _rxRaw.replace(/^_action:\s*[a-z_]+\s*[\r\n]+/gm, '').replace(/^_field:\s*[a-zA-Z_]+\s*[\r\n]+/gm, '').trim();
            // ★v188 统一编辑执行器（IDE式）：漂移补偿 + 编辑回显 + 语法体检（HTML配对/正则编译）
            const _segRes = _execCodeSegmentEdit(changeLog, 'regex', regexName + '.' + _segField,
              'regex:' + regexName.toLowerCase() + ':' + _segField,
              String(_oldRx[_segField] || ''), _segAct, _segBody, { field: _segField });
            if (!_segRes.ok) {
              console.warn('[opblock] 正则行级编辑失败：⟦' + regexName + '⟧ ' + _segRes.error);
              changeLog._scriptEditFailures = changeLog._scriptEditFailures || [];
              changeLog._scriptEditFailures.push('⟦' + regexName + '⟧ ' + _segField + ' 行级编辑' + _segRes.error);
              return _didModify;
            }
            _oldRx[_segField] = _segRes.content;
            E._checkStatusBarMvu(changeLog, regexName, _oldRx);
            _didModify = true;
            changeLog.updated++;
            return _didModify;
          }
          const _plc = (cfg.placement !== undefined && cfg.placement !== null) ? cfg.placement : [2];
          // ★字段级编辑：只收集 AI 实际提供的字段（未提供的字段不覆盖旧值，实现"改哪项贴哪项"）
          // ★键名别名：AI 常输出 regex= / replacement=（等号形式），兼容 findRegex/regex/find/find_regex 与 replaceString/replacement/replace/replace_string
          const _provided = {};
          const _frV = cfg.findRegex !== undefined ? cfg.findRegex : (cfg.regex !== undefined ? cfg.regex : (cfg.find !== undefined ? cfg.find : (cfg.find_regex !== undefined ? cfg.find_regex : undefined)));
          if (_frV !== undefined) _provided.findRegex = _rxStr(_frV);
          const _rsV = cfg.replaceString !== undefined ? cfg.replaceString : (cfg.replacement !== undefined ? cfg.replacement : (cfg.replace !== undefined ? cfg.replace : (cfg.replace_string !== undefined ? cfg.replace_string : undefined)));
          if (_rsV !== undefined) _provided.replaceString = _rxStr(_rsV);
          if (cfg.trimStrings !== undefined) _provided.trimStrings = Array.isArray(cfg.trimStrings) ? cfg.trimStrings : [];
          if (cfg.placement !== undefined) {
            let _p = _plc;
            if (typeof _p === 'string') {
              try { _p = JSON.parse(_p); } catch (_) { _p = [_p]; }
            }
            _provided.placement = Array.isArray(_p) ? _p : [Number(_p)];
          }
          if (cfg.disabled !== undefined) _provided.disabled = (cfg.disabled === true || cfg.disabled === 'true');
          if (cfg.markdownOnly !== undefined) _provided.markdownOnly = (cfg.markdownOnly === true || cfg.markdownOnly === 'true');
          if (cfg.promptOnly !== undefined) _provided.promptOnly = (cfg.promptOnly === true || cfg.promptOnly === 'true');
          if (cfg.runOnEdit !== undefined) _provided.runOnEdit = (cfg.runOnEdit === true || cfg.runOnEdit === 'true');
          if (cfg.minDepth !== undefined) _provided.minDepth = (cfg.minDepth !== undefined && cfg.minDepth !== null) ? Number(cfg.minDepth) : null;
          if (cfg.maxDepth !== undefined) _provided.maxDepth = (cfg.maxDepth !== undefined && cfg.maxDepth !== null) ? Number(cfg.maxDepth) : null;
          // 新增时的完整默认；更新时仅合并 provided（保留旧字段）
          const _newRx = Object.assign({
            id: 'regex-' + Date.now() + '-' + Math.floor(Math.random() * 10000),
            scriptName: regexName,
            findRegex: '',
            replaceString: '',
            trimStrings: [],
            placement: [2],
            disabled: false,
            markdownOnly: false,
            promptOnly: false,
            runOnEdit: false,
            minDepth: null,
            maxDepth: null,
            substituteRegex: 0
          }, _provided);
          if (rFoundIdx >= 0) {
            // ★v184：系统固定正则1-5（思维链/变量更新/隐藏标记）由系统保护禁止AI修改；
            //   状态栏正则6（mvu-status-bar）是AI可编辑资产——放行字段级编辑（与 mergePartial 白名单设计对齐，
            //   原先误拦截导致 ::: upsert regex: 改状态栏配置静默失败）
            const _old = cd.extensions.regex_scripts[rFoundIdx];
            if (_old && _old.id && /^(d668c8a6-fa6a-444d-a5d6-8f68b73a3c36|5bb4b588-23ca-4564-8df5-882104eff764|6fb572ae-a9ea-436d-9779-ad100f1ff7f5|bf1b7441-5cf1-426d-bd6c-911332be9923|mvu-beautify-complete|mvu-beautify-thinking|mvu-status-hide)$/.test(_old.id)) {
              console.warn('[opblock] 拦截固定正则修改:', regexName);
              return _didModify;
            }
            const _merged = {};
            Object.keys(_old || {}).forEach(function(k) { _merged[k] = _old[k]; });
            Object.keys(_provided).forEach(function(k) { _merged[k] = _provided[k]; });
            // ★v185 整体重写守卫（applyOps正则路径）：replaceString/findRegex 被整段覆盖但只改了几十行 → 违规反馈（已保存）
            ['replaceString', 'findRegex'].forEach(function(_fK) {
              if (_provided[_fK] !== undefined && _old && String(_old[_fK] || '').trim() && String(_provided[_fK]).trim()) {
                const _dsRx = _diffLinesStat(String(_old[_fK] || ''), String(_provided[_fK]));
                if (_dsRx && _dsRx.sameRatio >= 0.6 && _dsRx.changed >= 3) {
                  changeLog._fullRewriteWarnings = changeLog._fullRewriteWarnings || [];
                  changeLog._fullRewriteWarnings.push('⟦' + regexName + '⟧ ' + _fK + ' 被整体重写（' + _dsRx.total + ' 行里只改了 ' + _dsRx.changed + ' 行，' + Math.round(_dsRx.sameRatio * 100) + '% 内容没变）——本轮已保存，但违反行级编辑协议；下次同等改动必须用 ::: upsert regex:' + regexName + ' + _action: replace + _field: ' + _fK + ' 只输出改动的行');
                }
              }
            });
          const _isSbRx = regexName.indexOf('[美化]MVU状态栏') >= 0 || String(_merged.findRegex || '').indexOf('StatusPlaceHolder') >= 0;
          if (!_isSbRx) {
              const _beforeFence = String(_merged.replaceString || '');
              _merged.replaceString = E._ensureHtmlFence(_merged.replaceString);
              if (_merged.replaceString !== _beforeFence) changeLog._autoFenced = (changeLog._autoFenced || 0) + 1;
            }
            E._checkCaptureString(changeLog, regexName, _merged);
            if (_provided.replaceString !== undefined && !E._checkStatusBarMvu(changeLog, regexName, _merged)) {
              return _didModify;   // ★3.0.14 状态栏无读变量入口 → 拒收，不落盘
            }
            cd.extensions.regex_scripts[rFoundIdx] = _merged;
            _didModify = true;
            changeLog.updated++;
            // ★v197 观察策略：正则字段级编辑后登记观察（写即观察，同轮后续行级编辑放行）
            if (_provided.replaceString !== undefined) {
              _hObservePresent('regex:' + regexName.toLowerCase() + ':replaceString', String(_merged.replaceString || ''));
              if (!changeLog._editedAssets) changeLog._editedAssets = [];
              if (changeLog._editedAssets.indexOf('regex:' + regexName.toLowerCase() + ':replaceString') < 0) changeLog._editedAssets.push('regex:' + regexName.toLowerCase() + ':replaceString');
            }
            if (_provided.findRegex !== undefined) {
              _hObservePresent('regex:' + regexName.toLowerCase() + ':findRegex', String(_merged.findRegex || ''));
              if (!changeLog._editedAssets) changeLog._editedAssets = [];
              if (changeLog._editedAssets.indexOf('regex:' + regexName.toLowerCase() + ':findRegex') < 0) changeLog._editedAssets.push('regex:' + regexName.toLowerCase() + ':findRegex');
            }
            // ★v188 语法体检：字段级更新后按字段类型检查（HTML配对/正则编译）
            if (_provided.replaceString !== undefined) {
              _syntaxCheckAfterEdit(changeLog, 'regex', regexName, String(_old.replaceString || ''), String(_merged.replaceString || ''), { field: 'replaceString' });
            }
            if (_provided.findRegex !== undefined) {
              _syntaxCheckAfterEdit(changeLog, 'regex', regexName, String(_old.findRegex || ''), String(_merged.findRegex || ''), { field: 'findRegex' });
            }
          } else if (op.action === 'upsert') {
            // ★v186.5 源头堵漏：界面/美化类正则禁止空壳入库。真实案例：AI 用 ::: upsert regex
            //   手写 '[界面]正文美化' 只给 findRegex 没写 replaceString，空壳与正常同名正则并存，
            //   写入酒馆后保存角色卡一直失败（酒馆按名称索引正则）。空壳在源头拒绝，
            //   执行结果反馈给 AI 让其补全内容。
            const _isUiName = regexName.indexOf('[界面]') >= 0 || regexName.indexOf('[美化]') >= 0;
            if (_isUiName && !String(_newRx.replaceString || '').trim()) {
              changeLog._scriptEditFailures = changeLog._scriptEditFailures || [];
              changeLog._scriptEditFailures.push('⟦' + regexName + '⟧ 界面/美化类正则必须包含 replaceString（HTML/替换内容），空壳正则会破坏酒馆保存——请输出完整内容后重试');
              return _didModify;
            }
          const _isSbRxNew = regexName.indexOf('[美化]MVU状态栏') >= 0 || String(_newRx.findRegex || '').indexOf('StatusPlaceHolder') >= 0;
          if (!_isSbRxNew) {
              const _beforeFence = String(_newRx.replaceString || '');
              _newRx.replaceString = E._ensureHtmlFence(_newRx.replaceString);
              if (_newRx.replaceString !== _beforeFence) changeLog._autoFenced = (changeLog._autoFenced || 0) + 1;
            }
            E._checkCaptureString(changeLog, regexName, _newRx);
            if (!E._checkStatusBarMvu(changeLog, regexName, _newRx)) {
              return _didModify;   // ★3.0.14 状态栏无读变量入口 → 拒收，不落盘
            }
            cd.extensions.regex_scripts.push(_newRx);
            _didModify = true;
            changeLog.added++;
            // ★v197 观察策略：正则新建即观察（写即观察，同轮后续行级编辑放行）
            if (String(_newRx.replaceString || '').trim()) _hObservePresent('regex:' + regexName.toLowerCase() + ':replaceString', String(_newRx.replaceString || ''));
            if (String(_newRx.findRegex || '').trim()) _hObservePresent('regex:' + regexName.toLowerCase() + ':findRegex', String(_newRx.findRegex || ''));
            if (!changeLog._editedAssets) changeLog._editedAssets = [];
            ['replaceString', 'findRegex'].forEach(function(_k2) {
              const _ak2 = 'regex:' + regexName.toLowerCase() + ':' + _k2;
              if (changeLog._editedAssets.indexOf(_ak2) < 0) changeLog._editedAssets.push(_ak2);
            });
            // ★v188 新建正则同样体检（HTML配对/正则编译，落盘即报）
            if (String(_newRx.replaceString || '').trim()) {
              _syntaxCheckAfterEdit(changeLog, 'regex', regexName, '', String(_newRx.replaceString), { field: 'replaceString' });
            }
            if (String(_newRx.findRegex || '').trim()) {
              _syntaxCheckAfterEdit(changeLog, 'regex', regexName, '', String(_newRx.findRegex), { field: 'findRegex' });
            }
          }
          return _didModify;
        };

        // ★v263 从 applyOps 迁出：条目 upsert/update（世界书条目）——按「职责」切片第 1 步
        //   为什么：条目段是 upsert 的主干（read → 规范化 → patch → 匹配/模糊回退 → 模板/推断 → 写回），
        //   约 350 行夹在脚本/正则分支后面，把主循环撑得看不到边；先按职责把它整段外提，脚本/正则暂不动。
        //   返回值 = 是否修改了卡片：read / 空 key / update 未命中返回 false；更新与新增返回 true。
        //   安全网：preview/test-upsert.js 50 项断言（read、精确更新、模糊回退、歧义、模板、缩水警告）。
        // ★3.1.28（Andy 实况：AI 把条目正文包进自创的 <铁律_id10>、<写作提示词_id3> 标签）：
        //   精准剥离「中文名/英文名 + _id数字」形态的自创包裹标签，保留内部正文。
        //   合法酒馆标签（<StatusPlaceHolderImpl/> 自闭合、<UpdateVariable>、<story> 等无 _id 后缀）不受影响。
        E._stripModelIdWrapperTags = function _stripModelIdWrapperTags(content) {
          if (!content || typeof content !== 'string') return content;
          let out = content;
          const _idTagRe = /<([A-Za-z\u4e00-\u9fa5][\w\u4e00-\u9fa5-]*_id\d+)(?:\s[^>]*)?>([\s\S]*?)<\/\1\s*>/i;
          for (let _wi = 0; _wi < 4; _wi++) {
            if (!_idTagRe.test(out)) break;
            out = out.replace(_idTagRe, function(_m, _name, _inner) { return _inner; });
          }
          // 兜底：配对未闭合时，剥掉首尾孤立的 _id 包裹标签本身（保留其余正文）
          out = out.replace(/^\s*<[A-Za-z\u4e00-\u9fa5][\w\u4e00-\u9fa5-]*_id\d+(?:\s[^>]*)?>/, '');
          out = out.replace(/<\/[A-Za-z\u4e00-\u9fa5][\w\u4e00-\u9fa5-]*_id\d+\s*>\s*$/, '');
          // 逐行孤立标签（标签单独成行的情况）
          out = out.replace(/^[ \t]*<[A-Za-z\u4e00-\u9fa5][\w\u4e00-\u9fa5-]*_id\d+(?:\s[^>]*)?>\s*$/gm, '');
          out = out.replace(/^[ \t]*<\/[A-Za-z\u4e00-\u9fa5][\w\u4e00-\u9fa5-]*_id\d+\s*>\s*$/gm, '');
          return out.trim();
        };
  E.applyEntryOp = function applyEntryOp(op, cd, changeLog) {
          // ★v192 条目只读工具：`::: upsert 条目名` + `_action: read`（可带 `_lines: a-b`）
          //   → 回显条目 content 带行号原文。清单化注入后 AI 查看条目正文的唯一入口（同脚本/正则 read）。
          if (/^_action:\s*read\b/m.test(String(op.content || ''))) {
            const _eRdRaw = String(op.content || '');
            const _eRdBody = _eRdRaw.replace(/^_action:\s*read\s*[\r\n]+/gm, '').trim();
            const _eRdLm = _eRdBody.match(_LINES_RANGE_RE);
            const _eNk = E._opNormKey(op.key);
            let _eFound = null;
            for (let fi = 0; fi < cd.character_book.entries.length; fi++) {
              if (E._opNormKey(cd.character_book.entries[fi].comment) === _eNk) { _eFound = cd.character_book.entries[fi]; break; }
            }
            if (!_eFound) {
              changeLog._scriptEditFailures = changeLog._scriptEditFailures || [];
              changeLog._scriptEditFailures.push('⟦' + op.key + '⟧ 查看失败——条目不存在（请从上方「世界书条目清单」复制精确 comment）');
              return false;
            }
            // ★v312：显式 _lines: a-b 区间按区间长度读（封顶 500），不再固定 60 行
            const _rdMax4 = (_eRdLm && _eRdLm[1] && _eRdLm[2]) ? Math.min(500, Math.max(1, parseInt(_eRdLm[2], 10) - parseInt(_eRdLm[1], 10) + 1)) : 60;
            const _eRdRes = _readLinesWithNumbers(String(_eFound.content || ''),
              _eRdLm ? _eRdLm[1] : 1, _eRdLm && _eRdLm[2] ? _eRdLm[2] : null, _rdMax4);
            // ★v197 观察策略：条目 read 登记"已见 + 版本戳"
            const _eKey = 'entry:' + String(_eFound.comment || op.key || '').toLowerCase();
            _hObservePresent(_eKey, String(_eFound.content || ''));
            changeLog._readResults = changeLog._readResults || [];
            changeLog._readResults.push('⟦条目:' + (_eFound.comment || op.key) + '⟧ 第' + _eRdRes.from + '-' + _eRdRes.to + '行 / 共' + _eRdRes.total + '行' +
              (_eRdRes.truncated ? '（本次读取区间已按单次 500 行上限截断——请继续下一页 _lines: 再 read）' : '') +
              '｜版本 ' + _hVersionStamp(_eKey) +
              '（编辑时加 `_version: 上面这串` 可防基于旧版本覆盖）：\n' + _eRdRes.text);
            changeLog._readOnlyActions = true;
            return false;
          }

          const nk = E._opNormKey(op.key);
          if (!nk) {
            console.warn('[opblock] 跳过空key');
            return false;
          }

          // 剥去入存comment的外层装饰括号（复用顶层 _stripOuterBrackets）
          let cleanComment = normalizeMvuEntryComment(_stripOuterBrackets(op.key));

          // ===== ✅新增：构造基础增量对象（含 AI 块体元信息头里的 keys/secondary_keys/selectiveLogic/constant/...）=====
          const basePatch = {
            comment: cleanComment
          };
          // ===== 🧹清洗 MVU 条目 content 中混入的 enabled/content/comment 等配置字段 =====
          // ★修复：先剥离可能误加的外层代码围栏（AI 用 ```yaml 包裹正文时），再做 MVU 字段清洗
          let _cleanedContent = (op.content && op.content.trim().length > 0) ?
            E._stripModelIdWrapperTags(_stripEntryConfigFromContent(cleanComment, _stripCodeFence(op.content))) : op.content;
          // ⚠️严格核心名判定（剥 [xxx]/<xxx> 前缀后精确匹配）：
          // 避免"<自定义条目>变量当前状态使用说明"等普通条目被 indexOf 误伤、内容被强制改写成固定模板
          const _cleanCore = _entryCommentCore(cleanComment);
          // ★修复（用户实况"导出的角色卡和聊天气泡里的不一样"）：opblock 路径此前漏了 InitVar 规范化——
          //   AI 输出带 stat_data 根键 / JSON 结构 / yaml 围栏的正文时原样入库，导出时才剥掉导致两端不一致。
          //   与兜底路径（mergePartial 清洗区）同款：_stripCodeFence 已在 _cleanedContent 时做过，这里再做 InitVar 专属规范化。
          if (_cleanedContent && _isInitVarComment(cleanComment, _cleanedContent)) {
            _cleanedContent = normalizeInitVarContent(_cleanedContent);
          }
          // 变量当前状态条目：强制规范化为标准格式（丢弃变量实际值/配置字段）
          if (_cleanedContent && (_cleanCore === '变量当前状态' || _cleanCore === '变量列表')) {
            _cleanedContent = normalizeVarListContent(_cleanedContent);
          }
          // 变量输出格式/强调条目：强制使用固定模板，丢弃AI混入的变量值/配置字段
          if (_cleanedContent && (_cleanCore === '变量输出格式' || _cleanCore === '变量输出格式强调')) {
            _cleanedContent = normalizeVarOutputFormatContent(cleanComment, _cleanedContent);
          }
          // ★v280 第7条状态栏占位提醒：强制固定模板（用户实况：AI 写的提醒内容不统一）
          if (_cleanedContent && _cleanCore === '占位符提醒') {
            _cleanedContent = normalizeStatusPlaceholderContent(_cleanedContent);
          }
          // 变量更新规则条目：规范化缩进/range格式/移除string的type字段
          if (_cleanedContent && _cleanCore === '变量更新规则') {
            _cleanedContent = normalizeVarUpdateRuleContent(_cleanedContent);
          }
          if (_cleanedContent && _cleanedContent.trim().length > 0) basePatch.content = _cleanedContent;
          const metaKeysTop = ['keys', 'secondary_keys', 'selectiveLogic', 'constant', 'selective', 'depth', 'cooldown', 'sticky', 'delay',
            'vectorized', 'prevent_recursion', 'exclude_recursion', 'delay_until_recursion', 'use_regex',
            'probability', 'group', 'order', 'insertion_order', 'position', 'useProbability', 'scan_depth',
            'match_whole_words', 'enabled', 'group_weight', 'role', 'case_sensitive', 'use_group_scoring',
            'group_override', 'ignore_budget', 'addMemo', 'outlet_name', 'automation_id', 'triggers',
            'match_persona_description', 'match_character_description', 'match_character_personality',
            'match_character_depth_prompt', 'match_scenario', 'match_creator_notes'
          ];
          const extMap = {
            selectiveLogic: 'selectiveLogic',
            depth: 'depth',
            position: 'position',
            sticky: 'sticky',
            cooldown: 'cooldown',
            delay: 'delay',
            probability: 'probability',
            useProbability: 'useProbability',
            prevent_recursion: 'prevent_recursion',
            exclude_recursion: 'exclude_recursion',
            delay_until_recursion: 'delay_until_recursion',
            scan_depth: 'scan_depth',
            match_whole_words: 'match_whole_words',
            case_sensitive: 'case_sensitive',
            use_group_scoring: 'use_group_scoring',
            group: 'group',
            group_weight: 'group_weight',
            group_override: 'group_override',
            role: 'role',
            outlet_name: 'outlet_name',
            automation_id: 'automation_id',
            triggers: 'triggers',
            match_persona_description: 'match_persona_description',
            match_character_description: 'match_character_description',
            match_character_personality: 'match_character_personality',
            match_character_depth_prompt: 'match_character_depth_prompt',
            match_scenario: 'match_scenario',
            match_creator_notes: 'match_creator_notes',
            ignore_budget: 'ignore_budget',
            addMemo: 'addMemo',
            vectorized: 'vectorized'
          };
          let extPatch = null;
          for (let _mki = 0; _mki < metaKeysTop.length; _mki++) {
            const _mk = metaKeysTop[_mki];
            if (op[_mk] === undefined) continue;
            if (extMap[_mk] !== undefined) {
              extPatch = extPatch || {};
              extPatch[extMap[_mk]] = op[_mk];
            } else {
              basePatch[_mk] = op[_mk];
            }
          }
          // ★3.1.65：只认"AI 显式写 depth"——写盘时据此决定是否保留酒馆侧手改的深度，
          //   否则每次改内容都会把手改的 @D 压回卡内旧值（用户实况的"深度被调回去"）。
          const _depthExplicitByAI = (op.depth !== undefined);

          // 精确匹配现有条目
          let foundIdx = -1;
          for (let fi = 0; fi < cd.character_book.entries.length; fi++) {
            if (E._opNormKey(cd.character_book.entries[fi].comment) === nk) {
              foundIdx = fi;
              break;
            }
          }
          // ★v211 str_replace 闭环（harness str_replace 工具移植）：update 精确 comment
          //   未命中时，归一化模糊回退——目标名称（去 <前缀> 取名称）对现有条目名称做
          //   「双向子串包含」判定（白娅 ⊂ 白娅的银发 / 反向）；唯一候选才替换（防误伤），
          //   歧义（名字太泛命中多条）拒绝不落盘。不做字符集相似回退——单字差（白娅/
          //   白夜）极可能是不同实体，替换即误伤（harness 精神：精确+唯一，模糊仅限包含）。
          //   upsert 不触发回退：其语义是"新增或更新"，精确未命中按新增处理（保持现有行为）。
          //   注意：不能复用 _entryCommentCore（它提取尖括号内前缀如 <人物>→人物），
          //   必须去前缀取名称（<人物>白娅→白娅），否则同前缀条目全被误判为候选。
          let _fuzzyCands = [];
          if (foundIdx < 0 && op.action === 'update') {
            const _stripPrefix = function(c) { return String(c || '').replace(/^<[^>]+>\s*/, '').trim(); };
            const _nkCore = _stripPrefix(cleanComment);
            if (_nkCore && _nkCore.length >= 2) {
              const _nkNorm = E._opNormKey(_nkCore);
              for (let fi2 = 0; fi2 < cd.character_book.entries.length; fi2++) {
                const _ec = _stripPrefix(cd.character_book.entries[fi2].comment || '');
                if (!_ec || _ec.length < 2) continue;
                const _eNorm = E._opNormKey(_ec);
                if (_nkNorm && _eNorm &&
                    (_eNorm.indexOf(_nkNorm) >= 0 || _nkNorm.indexOf(_eNorm) >= 0)) {
                  _fuzzyCands.push(fi2);   // 双向子串包含
                }
              }
              if (_fuzzyCands.length === 1) foundIdx = _fuzzyCands[0];
            }
          }

          // ★3.2.8：精确名未命中时的「同一身份」回退——NFKC（全角→半角）+ 去空白 + 去装饰 后相同，即视为同一条。
          //   用户实况：把条目从「触发」改成「常驻」后，卡里多出一条除常驻/触发外完全一样的条目——
          //   写盘/落库只认「原样注释名」，AI 回写的名字多一点空格或全角括号就对不上，upsert 于是走「新建」。
          //   规则：①归一名称精确命中且唯一 → 原地改；②命中多条 → 拒绝并点名；③一条都没有但存在同核心名 →
          //   报「疑似同名不同源」，不自动新建（交给人）。
          let _nameDupCands = [];
          if (foundIdx < 0) {
            const _nrm = function(c) {
              let t = String(c == null ? '' : c);
              try { t = t.normalize('NFKC'); } catch (_eNrm) {}
              t = t.replace(/[\s\u3000]+/g, '').toLowerCase();
              return t.replace(/^[<\[【⟦『「〈《\(\[{]+|[>\]】⟧』」〉》\)\]}]+$/g, '');
            };
            const _nk2 = _nrm(cleanComment);
            if (_nk2) {
              for (let fi3 = 0; fi3 < cd.character_book.entries.length; fi3++) {
                if (_nrm(cd.character_book.entries[fi3] && cd.character_book.entries[fi3].comment) === _nk2) _nameDupCands.push(fi3);
              }
            }
            if (_nameDupCands.length === 1) {
              foundIdx = _nameDupCands[0];
              changeLog._fuzzyHits = changeLog._fuzzyHits || [];
              changeLog._fuzzyHits.push('⟦' + op.key + '⟧ 精确名未命中，按归一名称（全半角/空格/装饰）原地更新『' + cd.character_book.entries[foundIdx].comment + '』，未新建条目');
            }
          }
          if (foundIdx >= 0) {
            // 更新
            // ★v211：模糊回退命中的可追溯记录（AI 可看到"精确未命中→已按近似名更新"）
            if (_fuzzyCands.length === 1) {
              changeLog._fuzzyHits = changeLog._fuzzyHits || [];
              changeLog._fuzzyHits.push('⟦' + op.key + '⟧ 精确未命中，模糊回退命中『' + cd.character_book.entries[foundIdx].comment + '』');
            }
            const oldEntry = cd.character_book.entries[foundIdx];
            const mergedEntry = Object.assign({}, oldEntry, basePatch);
            // ★3.1.65：depth 显式标记（仅 AI 写 depth 时置位，写盘时用于保留酒馆侧手改值）
            if (_depthExplicitByAI) mergedEntry._depthExplicit = true;
            else delete mergedEntry._depthExplicit;
            if (extPatch) mergedEntry.extensions = Object.assign({}, (oldEntry && oldEntry.extensions) || {}, extPatch);
            // order 三向同步：AI 写的顶层 order / insertion_order 必须同步到三处，否则导出时 insertion_order 优先会吞掉新值
            if (basePatch.order !== undefined) {
              mergedEntry.insertion_order = basePatch.order;
              mergedEntry.extensions = mergedEntry.extensions || {};
              mergedEntry.extensions.order = basePatch.order;
            } else if (basePatch.insertion_order !== undefined) {
              mergedEntry.insertion_order = basePatch.insertion_order;
              mergedEntry.extensions = mergedEntry.extensions || {};
              mergedEntry.extensions.order = basePatch.insertion_order;
            }
            // ===== ✅新增：keys 为空时，按<标签>分类+实体名自动派生（蓝灯不派生）=====
            const _tmplHere = getEntryTemplate(mergedEntry.comment || '');
            // ★修复（用户实况"生成的MVU变量还是没有优先级权重"）：update 已有 MVU 条目时
            //   同样强制模板 meta（与 upsert/mergePartial 同口径）——AI 改条目写错 position/depth/order
            //   或乱加触发词都会被纠正回规范值；第7条 <状态栏>占位符提醒 恒为常驻(蓝灯)+高权重
            {
              const _updCore = _entryCommentCore(mergedEntry.comment || '');
              const _isUpdMvuSys = (_updCore === '变量输出格式' || _updCore === '变量输出格式强调' || _updCore === '变量更新规则' ||
                _isInitVarComment(mergedEntry.comment, mergedEntry.content) || (_updCore === '变量当前状态' || _updCore === '变量列表') ||
                (String(mergedEntry.comment || '').indexOf('状态栏') >= 0 && (String(mergedEntry.comment || '').indexOf('占位') >= 0 || String(mergedEntry.comment || '').indexOf('提醒') >= 0)));
              if (_isUpdMvuSys && _tmplHere) {
                mergedEntry.selective = _tmplHere.selective;
                mergedEntry.constant = _tmplHere.constant;
                mergedEntry.insertion_order = _tmplHere.order;
                mergedEntry.keys = [];
                mergedEntry.secondary_keys = [];
                if (_tmplHere.enabled !== undefined) mergedEntry.enabled = _tmplHere.enabled;
                mergedEntry.extensions = mergedEntry.extensions || {};
                mergedEntry.extensions.order = _tmplHere.order;
                mergedEntry.extensions.position = _tmplHere.position;
                mergedEntry.extensions.depth = _tmplHere.depth;
              }
            }
            // ★修复 P0-17：EJS 阶段条目（禁用、纯文本、命名含 _阶段NN_）不派生触发词——
            // 阶段条目由控制器 getwi 加载，意外获得 keys 会被 ST 自动激活，破坏多阶段互斥
            if ((!mergedEntry.keys || mergedEntry.keys.length === 0) && !_isEjsStageEntry(mergedEntry.comment, mergedEntry.content) && !((_tmplHere && _tmplHere.constant) || mergedEntry.constant)) {
              try {
                mergedEntry.keys = _deriveEntryKeys(mergedEntry.comment, _tmplHere, mergedEntry.content);
              } catch (derr) { logWarn("_deriveEntryKeys", derr); }
            }
            if (!mergedEntry.secondary_keys) mergedEntry.secondary_keys = [];
            // ★v192 清单化配套守卫（软性，不阻断）：旧正文较长而新正文大幅缩水 → 大概率是
            //   AI 没先 read 就凭摘要改条目（v191 全文注入时无此风险）。合法精简不受影响
            //   （只在缩到不足一半且旧文>200字时提示），AI 可下轮 read 后重发完整内容。
            if (basePatch.content !== undefined && basePatch.content !== null) {
              const _oldLen = String((oldEntry && oldEntry.content) || '').length;
              const _newLen = String(basePatch.content || '').length;
              if (_oldLen > 200 && _newLen > 0 && _newLen < _oldLen * 0.5) {
                changeLog._entryShrinkWarnings = changeLog._entryShrinkWarnings || [];
                changeLog._entryShrinkWarnings.push('⟦' + (mergedEntry.comment || op.key) + '⟧ 新正文仅' + _newLen + '字，不足原文(' + _oldLen + '字)一半——若是有意精简可忽略；若是修改该条，先 `_action: read` 该条目拿完整旧正文，再输出 旧内容+改动 的完整版（凭摘要改会丢内容）');
              }
            }
            cd.character_book.entries[foundIdx] = mergedEntry;
            changeLog.updated++;
            // ★v197 观察策略：条目更新登记观察（写即观察）
            _hObserveAfterWrite('entry:' + String(mergedEntry.comment || op.key || '').toLowerCase(), String(mergedEntry.content || ''));
            if (!changeLog._editedAssets) changeLog._editedAssets = [];
            const _eUpdKey = 'entry:' + String(mergedEntry.comment || op.key || '').toLowerCase();
            if (changeLog._editedAssets.indexOf(_eUpdKey) < 0) changeLog._editedAssets.push(_eUpdKey);
            return true;
          } else {
            // upsert: 新增；update: 警告不新增
            if (op.action === 'update') {
              console.warn('[opblock] update 找不到条目:', op.key);
              // ★v211：未命中/歧义都落到操作回执（触发 op-failed 摩擦、用户可见、可回溯）
              changeLog._opErrors = changeLog._opErrors || [];
              if (_fuzzyCands.length > 1) {
                changeLog._opErrors.push('🔒【update 歧义】「' + op.key + '」模糊匹配到 ' + _fuzzyCands.length + ' 条（' + _fuzzyCands.map(function(x) { return cd.character_book.entries[x].comment; }).join('、').slice(0, 120) + '）——名字太泛已拒绝修改，请用精确 comment 重发');
              } else {
                changeLog._opErrors.push('🔒【update 未命中】「' + op.key + '」——不存在该条目（可用 `_action: read` 查看现有条目名后重发）');
              }
            } else {
              // ★3.2.8：新建前先查「同名（归一/去装饰）」——命中多条的已在上面拒绝；这里再兜一层：
              //   任何同名条目存在（哪怕名字被改了装饰），都不自动新建，报「疑似同名不同源」交给人。
              if (_nameDupCands.length > 1) {
                changeLog._opErrors = changeLog._opErrors || [];
                changeLog._opErrors.push('🛑【拒绝新建·疑似重复】「' + (op.key || '') + '」归一后命中 ' + _nameDupCands.length + ' 条条目（' +
                  _nameDupCands.map(function(x2) { return '#' + x2 + '「' + String(cd.character_book.entries[x2].comment || '') + '」'; }).join('、') +
                  '）——未新建、未删除任何条目；请先在预览里人工确认哪一条是唯一保留者。');
                return false;
              }
              // ② 同核心名（再剥尾部「（…/…）」说明）存在 → 疑似同名不同源，仍不自动加
              let _coreCands = [];
              {
                const _coreOf = function(c) {
                  let t = String(c == null ? '' : c);
                  try { t = t.normalize('NFKC'); } catch (_eC2) {}
                  t = t.replace(/[\s\u3000]+/g, '').toLowerCase();
                  t = t.replace(/^[<\[【⟦『「〈《\(\[{]+|[>\]】⟧』」〉》\)\]}]+$/g, '');
                  t = t.replace(/[（(][^（()）]{0,16}[)）]$/g, '');
                  return t;
                };
                const _cc = _coreOf(cleanComment);
                if (_cc && _cc.length >= 2) {
                  for (let fi4 = 0; fi4 < cd.character_book.entries.length; fi4++) {
                    if (_coreOf(cd.character_book.entries[fi4] && cd.character_book.entries[fi4].comment) === _cc) _coreCands.push(fi4);
                  }
                }
              }
              if (_coreCands.length > 0) {
                changeLog._opErrors = changeLog._opErrors || [];
                changeLog._opErrors.push('🛑【拒绝新建·疑似同名不同源】「' + (op.key || '') + '」与已有条目 ' +
                  _coreCands.map(function(x3) { return '#' + x3 + '「' + String(cd.character_book.entries[x3].comment || '') + '」'; }).join('、') +
                  ' 同名（只差装饰/说明后缀）——未新建。若确实要新增同名的另一条，请先改名区分；若要改这条，请用 `_action: update` 并写出与现有条目完全一致的名称。');
                return false;
              }
              const newEntry = Object.assign({
                comment: cleanComment,
                content: op.content || '',
                keys: [],
                secondary_keys: [],
                extensions: {}
              }, basePatch);
              if (extPatch) newEntry.extensions = Object.assign({}, newEntry.extensions || {}, extPatch);
              // ★3.1.65：新建条目同样记录 depth 显式标记
              if (_depthExplicitByAI) newEntry._depthExplicit = true;

              // ★v317.4 新建 InitVar 初始值中性化（数字=0 / 其他=null，禁止编造剧情数值；更新已有条目不干预）
              if (_isInitVarComment(newEntry.comment || '', newEntry.content || '')) {
                const _neuInit = neutralizeInitVarContent(newEntry.content);
                if (_neuInit && _neuInit.trim()) newEntry.content = _neuInit;
              }

              // ===== 优先级：AI 显式元信息 > 内容特征推断 > 模板 > 通用兜底 =====
              // 1) 内容特征推断（只填 AI 没写的字段；ext 字段分流到 newEntry.extensions）
              try {
                const inferred = inferEntryConfig(newEntry.comment || '', newEntry.content);
                const _extMapForInfer = {
                  selectiveLogic:1, depth:1, position:1, sticky:1, cooldown:1, delay:1,
                  probability:1, useProbability:1, prevent_recursion:1, exclude_recursion:1,
                  delay_until_recursion:1, scan_depth:1, match_whole_words:1, case_sensitive:1,
                  use_group_scoring:1, group:1, group_weight:1, group_override:1, role:1,
                  outlet_name:1, automation_id:1, triggers:1, vectorized:1, ignore_budget:1, addMemo:1
                };
                if (!newEntry.extensions) newEntry.extensions = {};
                Object.keys(inferred).forEach(function(k) {
                  if (_extMapForInfer[k]) {
                    if (newEntry.extensions[k] === undefined) newEntry.extensions[k] = inferred[k];
                  } else {
                    if (newEntry[k] === undefined) newEntry[k] = inferred[k];
                  }
                });
              } catch (_) {}

              // 2) 模板兜底
              const _tmplNew = getEntryTemplate(newEntry.comment || '');
              if (_tmplNew) {
                // MVU 系统条目强制使用模板的 selective/constant 值
                const _isNewMvuSys = (String(newEntry.comment || '').toLowerCase().indexOf('变量输出格式') >= 0 ||
                  String(newEntry.comment || '').toLowerCase().indexOf('变量更新规则') >= 0 ||
                  String(newEntry.comment || '').toLowerCase().indexOf('[initvar]') >= 0 ||
                  String(newEntry.comment || '').indexOf('初始变量') >= 0 ||
                  (String(newEntry.comment || '').indexOf('变量当前状态') >= 0 || String(newEntry.comment || '').indexOf('变量列表') >= 0) ||
                  (String(newEntry.comment || '').indexOf('状态栏') >= 0 && (String(newEntry.comment || '').indexOf('占位') >= 0 || String(newEntry.comment || '').indexOf('提醒') >= 0)));
                if (_isNewMvuSys) {
                  // ★修复（用户实况"生成的MVU变量还是没有优先级权重"）：AI 生成走本路径（::: 操作块），
                  //   之前只有 selective/constant 强制模板，position/depth/order 在 AI 显式写错时被落库。
                  //   现与 mergePartial 同口径：MVU 规范条目 meta 一律模板为准（AI 错值也纠正），
                  //   常驻条目触发词清空（"变量占位符提醒的关键字有问题"），enabled 补模板值。
                  newEntry.selective = _tmplNew.selective;
                  newEntry.constant = _tmplNew.constant;
                  newEntry.insertion_order = _tmplNew.order;
                  newEntry.order = _tmplNew.order;
                  newEntry.keys = [];
                  newEntry.secondary_keys = [];
                  if (_tmplNew.enabled !== undefined) newEntry.enabled = _tmplNew.enabled;
                  if (!newEntry.extensions) newEntry.extensions = {};
                  newEntry.extensions.order = _tmplNew.order;
                  newEntry.extensions.position = _tmplNew.position;
                  newEntry.extensions.depth = _tmplNew.depth;
                } else {
                  if (newEntry.constant === undefined) newEntry.constant = _tmplNew.constant;
                  if (newEntry.selective === undefined) newEntry.selective = _tmplNew.selective;
                  if (newEntry.insertion_order === undefined) newEntry.insertion_order = _tmplNew.order;
                  // AI 显式写了顶层 order（操作块元信息）→ 优先级最高，覆盖模板值
                  if (newEntry.order !== undefined && newEntry.order !== null) {
                    newEntry.insertion_order = newEntry.order;
                  }
                  // 同步 extensions.order 与顶层 insertion_order：优先尊重 AI 显式写的 order
                  if (newEntry.extensions && newEntry.extensions.order !== undefined) {
                    newEntry.insertion_order = newEntry.extensions.order;
                  } else if (newEntry.extensions) {
                    newEntry.extensions.order = newEntry.insertion_order;
                  }
                  // AI 顶层 order 也回写到 extensions.order，保证导出/写入一致
                  if (newEntry.order !== undefined && newEntry.extensions) {
                    newEntry.extensions.order = newEntry.order;
                  }
                }
                if (newEntry.use_regex === undefined) newEntry.use_regex = _tmplNew.use_regex;
                if (!newEntry.extensions) newEntry.extensions = {};
                const ext = newEntry.extensions;
                if (ext.position === undefined) ext.position = _tmplNew.position;
                if (ext.depth === undefined) ext.depth = _tmplNew.depth;
                if (ext.probability === undefined) ext.probability = _tmplNew.probability;
                if (ext.useProbability === undefined) ext.useProbability = _tmplNew.useProbability;
                if (ext.selectiveLogic === undefined) ext.selectiveLogic = _tmplNew.selectiveLogic;
                if (ext.prevent_recursion === undefined) ext.prevent_recursion = _tmplNew.prevent_recursion;
                if (ext.exclude_recursion === undefined) ext.exclude_recursion = _tmplNew.exclude_recursion;
                if (ext.delay_until_recursion === undefined) ext.delay_until_recursion = _tmplNew.delay_until_recursion;
                if (ext.scan_depth === undefined) ext.scan_depth = _tmplNew.scan_depth;
                if (ext.group === undefined) ext.group = _tmplNew.group;
                if (ext.group_weight === undefined) ext.group_weight = _tmplNew.group_weight;
                if (ext.match_whole_words === undefined) ext.match_whole_words = _tmplNew.match_whole_words;
                if (ext.sticky === undefined) ext.sticky = _tmplNew.sticky;
                if (ext.cooldown === undefined) ext.cooldown = _tmplNew.cooldown;
                if (ext.delay === undefined) ext.delay = _tmplNew.delay;
              }
              if (newEntry.position === undefined) delete newEntry.position;
              // ===== ✅新增：新条目 keys 为空自动派生 =====
              // ★修复 P0-17：EJS 阶段条目（禁用、纯文本、命名含 _阶段NN_）不派生触发词——
              // 阶段条目由控制器 getwi 加载，意外获得 keys 会被 ST 自动激活，破坏多阶段互斥
              if ((!newEntry.keys || newEntry.keys.length === 0) && !_isEjsStageEntry(newEntry.comment, newEntry.content) && !(newEntry.constant || (_tmplNew && _tmplNew.constant))) {
                try {
                  newEntry.keys = _deriveEntryKeys(newEntry.comment, _tmplNew, newEntry.content);
                } catch (derr2) { logWarn("_deriveEntryKeys", derr2); }
              }
              if (!newEntry.secondary_keys) newEntry.secondary_keys = [];
              cd.character_book.entries.push(newEntry);
              changeLog.added++;
              // ★v197 观察策略：条目新建即观察（写即观察）
              _hObserveAfterWrite('entry:' + String(newEntry.comment || op.key || '').toLowerCase(), String(newEntry.content || ''));
              if (!changeLog._editedAssets) changeLog._editedAssets = [];
              const _eNewKey = 'entry:' + String(newEntry.comment || op.key || '').toLowerCase();
              if (changeLog._editedAssets.indexOf(_eNewKey) < 0) changeLog._editedAssets.push(_eNewKey);
              return true;
            }
          }

          return false;
        };

        // ★v262 从 applyOps 迁出：交互协议块（todo / ask_user / plan）分发
        //   为什么：这三块只写 changeLog、不落盘，而且都是"处理完即 return"的提前返回。
        //   留在主循环里，applyOps 的主干（权限 → 校验 → 写卡片）会被交互协议反复打断，读代码要来回跳。
        //   迁出后主循环只剩一行调用，主干连续；三个分支的返回语义收紧为 { handled, modified }，
        //   不再依赖函数体里的 modified = true 副作用（STATUS 坑 4 的同类风险：外提时容易丢 modified）。
        //   行为不变：todo 真正生效才算 modified；ask_user / plan 只渲染卡片，不落盘。
        E.applyProtocolOp = function applyProtocolOp(op, changeLog) {
          if (op.action !== 'upsert') return { handled: false, modified: false };
          const _key = String(op.key || '');

          // ===== ★v202 todo 待办列表特殊处理：::: upsert todo: 块体为 JSON 数组 =====
          if (/^todo\b/i.test(_key)) {
            try {
              const list = JSON.parse(op.content || '[]');
              const r = _hSetTodos(list);
              changeLog._todo = r.ok ? { ok: true, todos: r.todos } : { ok: false, error: r.error };
              if (r.ok) {
                changeLog._todoUpdated = true;
                return { handled: true, modified: true };
              }
              changeLog._opErrors = changeLog._opErrors || [];
              changeLog._opErrors.push('📋【todo 无效】' + r.error);
            } catch (_e) {
              changeLog._opErrors = changeLog._opErrors || [];
              changeLog._opErrors.push('📋【todo 解析失败】块体必须是 JSON 数组：' + _e.message);
            }
            return { handled: true, modified: false };
          }

          // ===== ★v203 #1 AI 主动问用户（tool-ask-user）：::: upsert ask_user: 块体为问题 JSON =====
          if (/^ask_user\b/i.test(_key)) {
            try {
              const questions = _hParseAskUser(op.content);
              _HARNESS_STATE.askUser.pending = questions;
              changeLog._askUser = { ok: true, questions: questions };
              changeLog._askUserRendered = _renderAskUserCard(questions);
            } catch (_e) {
              changeLog._opErrors = changeLog._opErrors || [];
              changeLog._opErrors.push('❓【ask_user 解析失败】' + _e.message);
            }
            return { handled: true, modified: false };
          }

          // ===== ★v207 plan-mode 批准制：::: upsert plan: 块体为 {overview, steps[]} =====
          // 渲染计划卡、**不落盘**（pending 拦截）；用户批准后由 callAIChat 的
          // _buildPlanExecutionBlock 注入执行指令，AI 下轮输出实际操作块执行。
          if (/^plan\b/i.test(_key)) {
            try {
              const plan = _hParsePlan(op.content);
              _HARNESS_STATE.plan.pending = plan;
              _HARNESS_STATE.plan.status = 'pending';
              changeLog._plan = { ok: true, steps: plan.steps.length };
              changeLog._planRendered = _renderPlanCard(plan);
            } catch (_e) {
              changeLog._opErrors = changeLog._opErrors || [];
              changeLog._opErrors.push('📋【plan 解析失败】' + _e.message);
            }
            return { handled: true, modified: false };
          }

          return { handled: false, modified: false };
        };


        // ★v260 从 applyOps 迁出的纯解析函数（只用字符串方法，无闭包依赖）
        E._parseRegexOpConfig = function _parseRegexOpConfig(text) {
          const cfg = {};
          const KNOWN = {
            findRegex: 1, replaceString: 1, placement: 1, markdownOnly: 1, promptOnly: 1, disabled: 1,
            runOnEdit: 1, minDepth: 1, maxDepth: 1, trimStrings: 1
          };
          const ALIAS = {
            regex: 'findRegex', find: 'findRegex', find_regex: 'findRegex', findRegex: 'findRegex',
            replacement: 'replaceString', replace: 'replaceString', replace_string: 'replaceString', replaceString: 'replaceString',
            prompt: 'promptOnly', markdown_only: 'markdownOnly', prompt_only: 'promptOnly',
            run_on_edit: 'runOnEdit', min_depth: 'minDepth', max_depth: 'maxDepth', trim_strings: 'trimStrings'
          };
          const lines = String(text || '').split(/\r?\n/);
          let li = 0;
          let bodyStart = -1;
          const _add = function(k, v) { cfg[k] = (cfg[k] === undefined ? '' : cfg[k] + '\n') + v; };
          for (; li < lines.length; li++) {
            const ln = lines[li];
            if (!ln.trim()) continue;
            const km = /^\s*([A-Za-z_][\w]*)\s*[:=]\s*(.*)$/.exec(ln);
            if (!km) { bodyStart = li; break; }
            let key = km[1];
            if (!KNOWN[key] && ALIAS[key]) key = ALIAS[key];
            // ★v321.1 未知字段行（如 prompt: false）跳过，不再当成正文/续行
            if (!KNOWN[key]) continue;
            const raw = String(km[2] || '').trim();
            if (/^[|>][-+]?$/.test(raw)) {
              // YAML 块标量：strip |-，收集缩进块并去公共缩进
              const buf = [];
              let j = li + 1;
              for (; j < lines.length; j++) {
                const l2 = lines[j];
                if (l2.trim() && /^[^\s]/.test(l2) && /^[A-Za-z_][\w]*\s*[:=]/.test(l2)) break;
                buf.push(l2);
              }
              const ne = buf.filter(function(x) { return x.trim(); });
              const minInd = ne.length ? Math.min.apply(null, ne.map(function(x) { return (x.match(/^[ \t]*/) || [''])[0].length; })) : 0;
              const val = buf.map(function(x) { return x.slice(Math.min(minInd, (x.match(/^[ \t]*/) || [''])[0].length)); })
                .join('\n').replace(/^\n+/, '').replace(/\s+$/, '');
              _add(key, val);
              li = j - 1;
              continue;
            }
            // 普通值：仅吸收缩进续行（顶格非字段行 = 正文开始）
            let val = raw;
            let j = li + 1;
            for (; j < lines.length; j++) {
              const l2 = lines[j];
              if (!l2.trim()) continue;
              if (/^[ \t]/.test(l2)) { val += '\n' + l2.replace(/\s+$/, ''); continue; }
              break;
            }
            _add(key, val);
            li = j - 1;
          }
          // ★v321.1 字段之后的裸正文（HTML/JS）默认作为 replaceString——AI 用 upsert regex 贴面板时不再丢内容
          if (bodyStart >= 0) {
            const body = lines.slice(bodyStart).join('\n').replace(/\s+$/, '');
            if (body.trim()) {
              if (cfg.replaceString === undefined || !String(cfg.replaceString).trim()) cfg.replaceString = body;
              else cfg.replaceString = String(cfg.replaceString) + '\n' + body;
            }
          }
          return cfg;
        };

        // ★v253 从 applyOps 拆出的动作处理器：delete
        E.applyDeleteOp = function applyDeleteOp(op, cd, changeLog) {
          let _didModify = false;
          // 检测是否是脚本删除（key以 script: 开头）
          if (op.key && /^script:/i.test(op.key)) {
            // ★v299 删除路径同样清洗脚本名（与 applyScriptOp 一致）
            const delScriptName = op.key.replace(/^script:\s*/i, '').replace(/[\s]*[）)\]\]}》、.。]+$/g, '').trim() || '未命名脚本';
            const delScripts = cd.extensions.tavern_helper.scripts;
            let delCount = 0;
            cd.extensions.tavern_helper.scripts = delScripts.filter(function(s) {
              const match = (s.name || '').toLowerCase() === delScriptName.toLowerCase() ||
                (s.id || '') === delScriptName;
              if (match && isFixedMvuScript(s)) {
                console.warn('[opblock] 拦截固定脚本删除:', delScriptName);
                return true; // 保留
              }
              if (match) delCount++;
              return !match;
            });
            if (delCount > 0) {
              _didModify = true;
              changeLog.deleted += delCount;
              // ★v200 观察策略：脚本删除后登记 absent——否则观察记录残留 present，
              //   后续对已删目标发编辑会被放行（观察策略失效），锚点未命中产生误导性报错
              _hObserveAbsent('script:' + delScriptName.toLowerCase());
              if (!changeLog._editedAssets) changeLog._editedAssets = [];
              const _akDel = 'script:' + delScriptName.toLowerCase();
              if (changeLog._editedAssets.indexOf(_akDel) < 0) changeLog._editedAssets.push(_akDel);
            }
            return _didModify;
          }

          // ★ 删除自由正则：::: delete regex:正则名
          if (op.key && /^regex:/i.test(op.key)) {
            const delRegexName = op.key.replace(/^regex:\s*/i, '').trim();
            cd.extensions = cd.extensions || {};
            if (!Array.isArray(cd.extensions.regex_scripts)) cd.extensions.regex_scripts = [];
            const _rxBefore = cd.extensions.regex_scripts.length;
            cd.extensions.regex_scripts = cd.extensions.regex_scripts.filter(function(rr) {
              const _m = (String(rr.scriptName || rr.script_name || '')).toLowerCase() === delRegexName.toLowerCase() ||
                (rr.id || '') === delRegexName;
              if (_m && rr.id && /^(d668c8a6-fa6a-444d-a5d6-8f68b73a3c36|5bb4b588-23ca-4564-8df5-882104eff764|6fb572ae-a9ea-436d-9779-ad100f1ff7f5|bf1b7441-5cf1-426d-bd6c-911332be9923|mvu-beautify-complete|mvu-beautify-thinking|mvu-status-hide)$/.test(rr.id)) {
                console.warn('[opblock] 拦截固定正则删除:', delRegexName);
                return true; // 保留
              }
              return !_m;
            });
            const _delCount = _rxBefore - cd.extensions.regex_scripts.length;
            if (_delCount > 0) {
              _didModify = true;
              changeLog.deleted += _delCount;
              // ★v200 观察策略：正则删除后登记 absent（与脚本删除同口径）
              _hObserveAbsent('regex:' + delRegexName.toLowerCase());
            }
            return _didModify;
          }

          const dk = E._opNormKey(op.key);
          if (!dk) {
            console.warn('[opblock] delete空key');
            return _didModify;
          }
          let removeCount = 0;
          const _deletedComments = []; // ★v200 实际被删条目的卡内 comment（登记 absent 观察用）
          const strippedDk = dk.replace(/^[<\[【⟦『「〈《\(\[{]+|[>\]】⟧』」〉》\)\]}]+$/g, '').trim();
          // ★3.2.8：命中多条（同名重复）不再「一起删」——那是数据丢失级的双删。
          //   规则：命中 1 条 → 直接删；命中 >1 条 → 必须先点名唯一保留者（op.uid / op.keep_index）
          //   才删其余；没点名就只出报告、绝不改结构（自检默认只报告）。
          {
            const _dm = [];
            for (let _dmi = 0; _dmi < cd.character_book.entries.length; _dmi++) {
              const _dme = cd.character_book.entries[_dmi];
              if (!_dme || typeof _dme !== 'object') continue;
              const _dek = E._opNormKey(_dme.comment || '');
              const _dst = _dek.replace(/^[<\[【⟦『「〈《\(\[{]+|[>\]】⟧』」〉》\)\]}]+$/g, '').trim();
              if ((_dek === dk) || (strippedDk && _dst && _dst === strippedDk)) _dm.push(_dmi);
            }
            if (_dm.length > 1) {
              const _desc = _dm.map(function(_i3) {
                const _e3 = cd.character_book.entries[_i3];
                return '#' + _i3 + '「' + String(_e3.comment || '') + '」' + (typeof _e3.uid === 'number' ? ' uid=' + _e3.uid : ' uid=-');
              }).join('、');
              const _keepUid = (op.uid !== undefined && op.uid !== null && op.uid !== '') ? String(op.uid) : '';
              const _keepIdx = (op.keep_index !== undefined && op.keep_index !== null && op.keep_index !== '') ? parseInt(op.keep_index) : -1;
              let _keepAt = -1;
              if (_keepUid) {
                for (let _k = 0; _k < _dm.length; _k++) {
                  if (String(cd.character_book.entries[_dm[_k]].uid) === _keepUid) { _keepAt = _dm[_k]; break; }
                }
              } else if (_keepIdx >= 0 && _dm.indexOf(_keepIdx) >= 0) {
                _keepAt = _keepIdx;
              }
              if (_keepAt < 0) {
                changeLog._opErrors = changeLog._opErrors || [];
                changeLog._opErrors.push('🛑【删除被拒绝·疑似重复】「' + (op.key || '') + '」命中 ' + _dm.length + ' 条同名条目（' + _desc + '）。为防止一次删光，本次未删除任何条目——请先在预览里人工确认，若确实要删，请点名唯一保留者：`::: delete ' + String(op.key || '') + '` 加上 `uid: <保留的 uid>`（或 `keep_index: <保留的下标>`）。');
                return _didModify;
              }
              // 点名了唯一保留者：只删其余，保留者原样留下
              const _keepEntry = cd.character_book.entries[_keepAt];
              cd.character_book.entries = cd.character_book.entries.filter(function(e, _ix2) {
                if (_ix2 === _keepAt) return true;
                const ek2 = E._opNormKey((e && e.comment) || '');
                const _st2 = ek2.replace(/^[<\[【⟦『「〈《\(\[{]+|[>\]】⟧』」〉》\)\]}]+$/g, '').trim();
                const hit = (ek2 === dk) || (strippedDk && _st2 && _st2 === strippedDk);
                if (hit && e && e.comment) _deletedComments.push(String(e.comment));
                return !hit;
              });
              removeCount = _deletedComments.length;
              changeLog._opErrors = changeLog._opErrors || [];
              changeLog._opErrors.push('🗑️【点名删除·保留一条】「' + (op.key || '') + '」按 uid/keep_index 保留「' + String(_keepEntry && _keepEntry.comment || '') + '」，已删除其余 ' + removeCount + ' 条重复同名条目。');
              if (removeCount > 0) {
                _didModify = true;
                changeLog.deleted += removeCount;
                _deletedComments.forEach(function(_dc2) { _hObserveAbsent('entry:' + _dc2.toLowerCase()); });
                if (!changeLog._editedAssets) changeLog._editedAssets = [];
                const _ak2 = 'entry:' + String(_keepEntry && _keepEntry.comment || op.key || '').toLowerCase();
                if (changeLog._editedAssets.indexOf(_ak2) < 0) changeLog._editedAssets.push(_ak2);
              }
              return _didModify;
            }
          }
          cd.character_book.entries = cd.character_book.entries.filter(function(e) {
            if (!e || typeof e !== 'object') {
              removeCount++;
              return false;
            } // 防御：null/字符串/数字直接当脏数据删掉
            const ek = E._opNormKey(e.comment || '');
            const strippedEk = ek.replace(/^[<\[【⟦『「〈《\(\[{]+|[>\]】⟧』」〉》\)\]}]+$/g, '').trim();
            // ★只走规范化后的精确相等（去括号、小写化）。
            //   原先用 indexOf 子串匹配会"删林月连带删林月之章"——误删不可挽回，漏删会经 _deleteFailures 提示 AI 用精确 comment 重试。
            const shouldDelete = (ek === dk) || (strippedDk && strippedEk && strippedEk === strippedDk);
            if (shouldDelete) {
              removeCount++;
              if (e.comment) _deletedComments.push(String(e.comment));
            }
            return !shouldDelete;
          });
          if (removeCount > 0) {
            _didModify = true;
            changeLog.deleted += removeCount;
            // ★v200 观察策略：条目删除后登记 absent（harness fs-observation-policy：删除后 read 才知道目标不存在）
            //   用卡内真实 comment 作 assetKey（与 read/更新登记口径一致；AI 删除名可能有装饰括号差异）
            (_deletedComments.length ? _deletedComments : [String(op.key || '')]).forEach(function(_dc) {
              _hObserveAbsent('entry:' + _dc.toLowerCase());
            });
            if (!changeLog._editedAssets) changeLog._editedAssets = [];
            const _akDelE = 'entry:' + String((_deletedComments[0] || op.key || '')).toLowerCase();
            if (changeLog._editedAssets.indexOf(_akDelE) < 0) changeLog._editedAssets.push(_akDelE);
          } else {
            // ⚠️【修复AI删除条目不生效 #2】用户反馈：AI写了删除指令，但预览里旧条目一直堆叠，完全看不到删除。
            // 原来删除失败只打 console.warn，用户看不到。这里把 applyOps 中 delete 没匹配到条目的 key 挂到
            // changeLog._deleteFailures 上，外层 callAIChat 会弹 Toast 明确告诉用户"删失败了，comment不对"。
            console.warn('[opblock] delete 找不到条目:', op.key);
            changeLog._deleteFailures = changeLog._deleteFailures || [];
            changeLog._deleteFailures.push(String(op.key || '').slice(0, 120));
          }
          return _didModify;
        };

        // ★v256 从 applyOps 迁出的纯函数（只依赖入参，不碰 changeLog）
        E._isMvuEntryKey = function _isMvuEntryKey(comment) {
          const c = (comment || '').toLowerCase();
          return c.indexOf('[initvar]') >= 0 || c.indexOf('变量当前状态') >= 0 || c.indexOf('变量列表') >= 0 ||
            c.indexOf('变量更新规则') >= 0 || c.indexOf('变量输出格式') >= 0 ||
            c.indexOf('mvu_update') >= 0 || c.indexOf('[mvu_update]') >= 0 ||
            c.indexOf('状态变量输出') >= 0;
        };


        // ⚠️修复：MVU内容检查（用于 set 顶层字段拦截——AI 可能把 MVU 内容塞进 description 等顶层字段绕过 Tab 隔离）
        E._isMvuContentCheck = function _isMvuContentCheck(text) {
          if (!text) return false;
          const t = String(text);
          const head = t.slice(0, 300);
          return /\[initvar\]/i.test(head) || /\[mvu_update\]/i.test(head) ||
            head.indexOf('变量当前状态') >= 0 || head.indexOf('变量列表') >= 0 || head.indexOf('变量更新规则') >= 0 ||
            head.indexOf('变量输出格式') >= 0 || head.indexOf('状态变量输出') >= 0 ||
            /<statusblock[\s>]/i.test(t) || /<StatusPlaceHolderImpl/.test(t) ||
            t.indexOf('stat_data') >= 0 || t.indexOf('getAllVariables') >= 0;
        };


        // ★v252 从 applyOps 拆出的两个动作处理器（行为不变，仅原样搬运 + 用返回值代替外部 modified）
        E.applySetOp = function applySetOp(op, cd, changeLog, validFields) {
          let _didModify = false;
          const fieldName = op.key.toLowerCase().trim();
          if (validFields.indexOf(fieldName) >= 0) {
            // ===== Agent模式：不再拦截MVU内容写入顶层字段 =====
            if (fieldName === 'alternate_greetings') {
              // alternate_greetings 转为数组：按 "---分割---" 或独立行 "---" 分隔（与输出协议一致；整段多行文本为一条）
              cd.alternate_greetings = op.content.split(/\s*---分割---\s*/).map(function(s) {
                return s.trim();
              }).filter(Boolean);
            } else {
              cd[fieldName] = op.content;
            }
            _didModify = true;
            changeLog.fieldUpdates++;
            changeLog._fieldNames = changeLog._fieldNames || [];
            if (changeLog._fieldNames.indexOf(fieldName) < 0) changeLog._fieldNames.push(fieldName);
          } else {
            console.warn('[opblock] set 未知字段:', fieldName);
          }
          return _didModify;
        };
  E.applyRenameOp = function applyRenameOp(op, cd, changeLog) {
          let _didModify = false;
          const oldK = E._opNormKey(op.oldKey);
          const newK = op.newKey.trim();
          if (!oldK || !newK) {
            console.warn('[opblock] rename 空key');
            return false;
          }
          // 剥去newKey装饰括号（复用顶层 _stripOuterBrackets）
          let cleanNewKey = _stripOuterBrackets(newK);
          let renamed = false;
          let _renamedFrom = '';
          for (let ri = 0; ri < cd.character_book.entries.length; ri++) {
            if (E._opNormKey(cd.character_book.entries[ri].comment) === oldK) {
              _renamedFrom = String(cd.character_book.entries[ri].comment || '');
              cd.character_book.entries[ri].comment = cleanNewKey;
              renamed = true;
              break;
            }
          }
          if (renamed) {
            _didModify = true;
            changeLog.renamed++;
            // ★v200 观察策略：rename 迁移观察——旧 key 登记 absent，新 key 登记 present（内容已变）
            if (_renamedFrom && cleanNewKey) {
              _hObserveAbsent('entry:' + _renamedFrom.toLowerCase());
              _hObservePresent('entry:' + String(cleanNewKey).toLowerCase(), String(cd.character_book.entries.find(function(e) {
                return E._opNormKey(e.comment) === E._opNormKey(cleanNewKey);
              }) ? cd.character_book.entries.find(function(e) {
                return E._opNormKey(e.comment) === E._opNormKey(cleanNewKey);
              }).content : ''));
              if (!changeLog._editedAssets) changeLog._editedAssets = [];
              const _akRen = 'entry:' + String(cleanNewKey).toLowerCase();
              if (changeLog._editedAssets.indexOf(_akRen) < 0) changeLog._editedAssets.push(_akRen);
            }
          } else {
            console.warn('[opblock] rename 找不到条目:', op.oldKey);
          }
          return _didModify;
        };

        // ===== 兜底：从AI回复中提取状态栏HTML（当AI只输出```html而非JSON时）=====
        // 场景：用户让AI"改状态栏"，AI直接输出了```html代码块而非JSON的regex_scripts
        // 此时extractJSON提取不到，需要这个兜底机制把HTML保存到cardData.extensions.regex_scripts
        // ★3.0.13 修复（真实会话实证）：自动提取器只看"散装"代码块，::: 操作块内的内容已由 applyOps 处理，
        //   不得再被提取器二次扫到。实测：AI ::: delete [前端正文美化] 后，同消息 ::: upsert regex:[美化]MVU状态栏
        //   块内的 ```html 被正文美化提取器再存一遍 → 删除永远不生效、最终卡仍带 [前端正文美化] 条目。
        //   规则：从 "::: action key" 行开始跳过，直到单独一行的 ":::" 闭合（或下一个 "::: action" 开头）。
        E._stripOpBlocksForExtract = function _stripOpBlocksForExtract(aiText) {
          if (!aiText) return '';
          const lines = String(aiText).split(/\r?\n/);
          const out = [];
          let inBlock = false;
          const openRe = /^[ \t]*:::\s*(?:upsert|update|delete|set|rename)\b/i;
          const closeRe = /^[ \t]*:::\s*$/;
          for (let i = 0; i < lines.length; i++) {
            const ln = lines[i];
            if (openRe.test(ln)) { inBlock = true; continue; }
            if (inBlock) {
              if (closeRe.test(ln)) { inBlock = false; continue; }
              continue;   // 块内行一律丢弃
            }
            out.push(ln);
          }
          return out.join('\n');
        };
  E.tryExtractStatusBarHtml = function tryExtractStatusBarHtml(aiText) {
          // 返回 { saved:boolean, reason:string, attempts:Array, suggestion:string }
          if (!aiText) return { saved: false, reason: 'NO_INPUT', attempts: [], suggestion: 'AI 未返回任何内容' };
          // ★v222 Fix-8：先剥离 AI 违规的 <thinking>...</thinking> XML 包裹（用户明确禁止 XML 包裹；
          //   thinking 内常出现"```html"字样，会让下方代码块正则错位、把真实状态栏 HTML 吞掉）
          {
            const _noThinking = String(aiText).replace(/<thinking>[\s\S]*?<\/thinking>/gi, '');
            if (_noThinking !== String(aiText)) aiText = _noThinking;
          }
          // ★3.0.13：剥离 ::: 操作块（块内 HTML 归 applyOps 管，不二次提取）
          aiText = E._stripOpBlocksForExtract(aiText);
          // 匹配所有 ```html 代码块（[ \t]*\r?\n? 容错 ```html 后无换行的情况，不吃内容缩进）
          // ★v222 Fix-8 块级验证：正文/思考里出现的 "```html" 字样不是真实代码块——块内容必须
          //   以 HTML 文档特征开头才收下，否则跳过继续向后扫描，避免假块吞掉后面的真实 HTML 块
          const htmlBlocks = [];
          const htmlRe = /^[ \t]*`{3,}html[ \t]*\r?\n([\s\S]*?)\r?\n[ \t]*`{3,}[ \t]*$/gim;
          let m;
          while ((m = htmlRe.exec(aiText)) !== null) {
            const _b = m[1];
            if (/<!doctype|<!DOCTYPE|<html|<head|<body/i.test(_b.slice(0, 400))) {
              htmlBlocks.push(_b);
            }
          }
          // 也匹配无语言标记的 ``` 代码块（可能含HTML）
          if (htmlBlocks.length === 0) {
            const genericRe = /^[ \t]*`{3,}[ \t]*\r?\n([\s\S]*?)\r?\n[ \t]*`{3,}[ \t]*$/gim;
            while ((m = genericRe.exec(aiText)) !== null) {
              if (m[1].indexOf('<html') >= 0 || m[1].indexOf('<!doctype') >= 0 || m[1].indexOf('<head') >= 0) {
                htmlBlocks.push(m[1]);
              }
            }
          }
          if (htmlBlocks.length === 0) {
            return { saved: false, reason: 'NO_HTML_BLOCK', attempts: [],
                     suggestion: 'AI 回复中没有任何 ```html 代码块' };
          }

          // 强负面关键词：含这些内容一定不是状态栏HTML（是写卡器进度块/世界书条目碎片等）
          // ⚠️P0修复：entries/comment 原先是裸子串匹配——StageDog zod 规范明确推荐 `_(data).entries()`，
          // AI 按规范生成的状态栏 JS 里出现 Object.entries()/_.entries()/注释 一律被误杀 → 提取失败
          // → 预览"未生成"+写入酒馆丢自定义状态栏。改为只匹配 JSON 键形态（"entries": / 'comment':）
          const wordBlacklist = ['<statusblock>', '</statusblock>', '信息完整度', '需要您补充的信息',
            '```json', '```js', '```yaml',
            'character_book', 'insertion_order'
          ];
          // 结构验证：完整HTML文档特征（doctype/html + style/script 至少各一）
          const mustHaveStructure = ['<!doctype', '<html', '<style', '<script'];
          // 状态栏HTML专属特征（⚠️对齐用户模板标准：populateCharacterData + getAllVariables + eventOn + errorCatched）
          // 旧表（matrix-card/m-bar-wrap/renderTree等）大半是历史模板专属词，按用户模板生成的
          // 新状态栏常只命中2-3个，导致提取失败（预览显示未生成+写入酒馆丢失），故大幅扩充并降阈值
          const statusBarKeywords = ['StatusPlaceHolderImpl', 'render-root', 'stat_data',
            'waitGlobalInitialized', 'getAllVariables', 'populateCharacterData',
            'errorCatched', 'eventOn', 'VARIABLE_UPDATE_ENDED', 'Mvu.events',
            'toggleSection', 'section-header', 'mvu-status', 'card-body',
            'refreshStatus', 'renderTree', 'matrix-card', 'matrix-grid',
            'm-bar-wrap', '.m-label', '.m-value', 'renderVars', 'loadVars',
            'mvu-matrix-ui', 'mvu-status-card', 'getVariables'
            // ★P3-1：移除冗余项 'stat_data.'——新模板先取根节点再用短路径（_.get(sd,"世界.当前时间")）不再出现 "stat_data."，
            //   旧写法 stat_data.xxx 仍会命中 'stat_data' 子串，无需单独列项
          ];
          // MVU核心特征（用户模板标准必备）：至少命中1个才可能是状态栏
          const mvuCoreFeatures = ['getAllVariables', 'stat_data', 'populateCharacterData', 'waitGlobalInitialized', 'Mvu.events', 'getVariables'];
          let statusBarHtml = null;
          for (let i = 0; i < htmlBlocks.length; i++) {
            const block = htmlBlocks[i];
            // 黑名单过滤：裸词命中（这些词不会出现在状态栏代码里）→ 跳过
            let hitBlack = false;
            for (let b = 0; b < wordBlacklist.length; b++) {
              if (block.indexOf(wordBlacklist[b]) >= 0) {
                hitBlack = true;
                break;
              }
            }
            if (hitBlack) continue;
            // JSON键形态黑名单：entries/comment 作为带引号的对象键（世界书JSON碎片特征），
            // 状态栏JS里的 Object.entries()/_.entries()/注释 不会命中
            if (/["']entries["']\s*:/.test(block) || /["']comment["']\s*:/.test(block)) continue;
            // 结构验证：至少出现2个HTML结构标签（非单纯CSS/JS碎片）
            let structCount = 0;
            for (let s = 0; s < mustHaveStructure.length; s++) {
              if (block.indexOf(mustHaveStructure[s]) >= 0) structCount++;
            }
            if (structCount < 2) continue;
            // MVU核心特征：至少1个（读变量的入口，状态栏必有）
            let coreCount = 0;
            for (let c = 0; c < mvuCoreFeatures.length; c++) {
              if (block.indexOf(mvuCoreFeatures[c]) >= 0) coreCount++;
            }
            if (coreCount < 1) continue;
            // 特征关键词：已通过"黑名单 + 完整文档结构 + MVU核心特征"三重防护，阈值降到 1 即可；
            // 再加 coreCount≥2 双保险：即使 AI 用极简自定义渲染（如 getVariables + #status-root）也能识别
            let matchCount = 0;
            for (let k = 0; k < statusBarKeywords.length; k++) {
              if (block.indexOf(statusBarKeywords[k]) >= 0) matchCount++;
            }
            if (matchCount >= 1 || coreCount >= 2) {
              let cleaned = block;
              // 仅当含 JSON 转义特征（\"）时才整体还原转义；AI 直接输出的 ```html 保持原样
              if (cleaned.indexOf('\\"') >= 0) {
                if (cleaned.indexOf('\\n') >= 0) cleaned = cleaned.replace(/\\n/g, '\n');
                cleaned = cleaned.replace(/\\"/g, '"');
                if (cleaned.indexOf('\\\\') >= 0) cleaned = cleaned.replace(/\\\\/g, '\\');
              }
              statusBarHtml = cleaned;
              break;
            }
          }
          if (!statusBarHtml) {
            // ⚠️迭代：日志留痕——提取失败时打印各代码块的判定详情，方便排查"生成了但没保存"
            const attempts = htmlBlocks.map(function(blk) {
              let mc = 0;
              for (let k2 = 0; k2 < statusBarKeywords.length; k2++) {
                if (blk.indexOf(statusBarKeywords[k2]) >= 0) mc++;
              }
              let sc = 0;
              for (let s2 = 0; s2 < mustHaveStructure.length; s2++) {
                if (blk.indexOf(mustHaveStructure[s2]) >= 0) sc++;
              }
              return { len: blk.length, structCount: sc, keywordCount: mc, head: blk.slice(0, 80) };
            });
            try {
              console.warn('[statusbar] 未识别到状态栏HTML：共', htmlBlocks.length, '个代码块。各块判定：', attempts);
            } catch (_logErr) {}
            return { saved: false, reason: 'INSUFFICIENT_FEATURES', attempts: attempts,
                     suggestion: 'HTML 块缺少状态栏特征（需含 getAllVariables/stat_data/populateCharacterData 中至少1项，' +
                                 '且 <!doctype>/<html>/<style>/<script> 中至少2项，状态栏关键词至少1个）' };
          }

          // 复用统一的保存函数，避免重复代码
          let _saveRes = {};
          try { _saveRes = E.saveStatusBarToCard(statusBarHtml) || {}; } catch (_sbSaveErr) {
            try { console.error('[statusbar] 保存异常:', _sbSaveErr); } catch (_e) {}
            return { saved: false, reason: 'SAVE_ERROR', attempts: [], suggestion: '保存状态栏异常：' + (_sbSaveErr && _sbSaveErr.message ? _sbSaveErr.message : _sbSaveErr) };
          }
          const _ok = !!_saveRes.ok;
          return { saved: _ok, reason: _ok ? 'OK' : 'SAVE_FAILED', attempts: [],
                   rewriteWarning: _saveRes.rewriteWarning || null,
                   syntaxWarning: _saveRes.syntaxWarning || null,
                              suggestion: _ok ? '' : '保存到卡片失败' };
        };
}

export async function run(E) {

}
