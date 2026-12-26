import { _ctxMarkEndPending } from '../../ai/context-window.js';
import { _extractInlineImagePayload, _stripInlineImagePayload, classifyError, reportError } from '../../core/errors.js';
import { S } from '../../core/state.js';
import { logError, logWarn, showToast } from '../../core/toast.js';
import { checkMvu8Entries } from '../../edit/exec.js';
import { _getModelContextMessages, _hLoadCompaction, _hSaveCompaction } from '../../harness/compact.js';
import { _hGoalView } from '../../harness/goal.js';
import { _cwMountGlobal } from '../../harness/render.js';
import { _computeStepLimit } from '../../harness/steps.js';
import { UserProfile } from '../../profile/user-profile.js';
import { escHtml } from '../../render/preview.js';
import { _spBindThinkRow, _spBuildThinkRow, _spMarkdownCompact, _spReasoningText, _spShimmerHeaderHtml, _spThinkSummary } from '../../render/think-row.js';
import { svgIcon } from '../icons.js';
import { isMVUEntry } from '../../worldbook/keys.js';
export function defs(E) {
  E._undoCompactionAt = function _undoCompactionAt(index) {
          try {
            const msgs = E.getCurrentMessages();
            const marker = msgs[index];
            if (!marker || !marker._cwCompactCheckpoint) return false;
            marker._cwCompactDisabled = true;
            const cfg = _hLoadCompaction();
            cfg.lastCompactedAt = Date.now();
            cfg.lastCompactedMsgCount = _getModelContextMessages(msgs).length;
            _hSaveCompaction();
            E.saveToStorage();
            E.rerenderChatMessages();
            E.updateContextMeter();
            showToast('已取消该压缩检查点；模型上下文恢复为完整聊天记录', 'success', 5000);
            return true;
          } catch (_undoCompactErr) {
            logWarn('compact.undo', _undoCompactErr);
            return false;
          }
        };


        // ===== 重放当前Tab所有消息到聊天面板（撤回/重新生成后调用） =====
        E.rerenderChatMessages = function rerenderChatMessages() {
          const chatC = E.doc.getElementById('chatMessages');
          if (!chatC) return;
          chatC.innerHTML = '';
          const msgs = E.getCurrentMessages();
          // ★ 第10轮：空会话引导（无消息时显示快启动卡，点击直接发起）
          if (msgs.length === 0) {
            // ★ 第14轮：清空/新会话时复位占位符为初始引导语
            try {
              const _inp0 = E.doc.getElementById('chatInput');
              if (_inp0) _inp0.setAttribute('placeholder', '描述你想写的内容：一个世界、一个角色、一段开场白，或一个界面…');
            } catch (_ph0) {}
            chatC.innerHTML =
              '<div class="chat-empty">' +
              '<div class="ce-icon">' + svgIcon('bolt', 28) + '</div>' +
              '<h3>从一句话开始</h3>' +
              '<p>描述你想要的世界、角色或界面。我会拆成步骤，一件件写进这张卡里。</p>' +
              '<div class="ce-starts">' +
              '<button class="ce-btn" data-ce="card">' + svgIcon('book', 14) + ' 写一张角色卡</button>' +
              '<button class="ce-btn" data-ce="mvu">' + svgIcon('sliders', 14) + ' 搭 MVU 变量系统</button>' +
              '<button class="ce-btn" data-ce="summary">' + svgIcon('gauge', 14) + ' 看当前进度</button>' +
              '</div>' +
              '</div>';
            const _ceBtns = chatC.querySelectorAll('.ce-btn');
            for (let _ci = 0; _ci < _ceBtns.length; _ci++) {
              _ceBtns[_ci].addEventListener('click', function() {
                const _ce = this.getAttribute('data-ce');
                if (_ce === 'summary') { E.handleQuickAction('summary'); return; }
                const input = E.doc.getElementById('chatInput');
                if (!input) return;
                input.value = _ce === 'card' ? '帮我创建一张新角色卡：' : '帮我搭建 MVU 变量系统：';
                input.focus();
                E.handleSend();
              });
            }
            return;
          }
          // ★v317 旧存档一次性迁移：v272-v316 自产 `<thinking>…</thinking>` 前缀 → reasoning 字段（与 appendMsg 同判据），
          //   迁移后写回存储，思考标签不再残留在存档/提示词上下文
          let _legacyMigrated = false;
          for (let i = 0; i < msgs.length; i++) {
            const _m = msgs[i];
            if (_m && _m.role === 'assistant' && !_m.reasoning && _m.content) {
              const _lgM = String(_m.content).match(/^\s*<thinking>([\s\S]*?)<\/thinking>\s*/i);
              if (_lgM && _lgM[1] && _lgM[1].trim()) {
                _m.reasoning = _lgM[1].trim();
                _m.content = String(_m.content).slice(_lgM[0].length);
                _legacyMigrated = true;
              }
            }
            E.appendMsg(_m.role, _m.content, i, _m.reasoning);
          }
          if (_legacyMigrated) { try { E.saveToStorage(); } catch (_mErr) { logWarn('rerender.migrate', _mErr); } }
          try {
            E._chatStick = true;
            E._showJumpPill(false);
            chatC.scrollTop = chatC.scrollHeight;
          } catch (_) {}
          // 迭代1·E4：清理超出当前消息数的 cpSectionStates 孤儿键
          E._clearCpSectionStatesAfter(msgs.length - 1);
          // 刷新关联UI
          try {
            E.markDirty('preview', 'ctx', 'actions');
          } catch (_) {}
        };


        // ===== 撤回：移除某条AI消息 + 回滚其cardData修改 =====
        E.revokeAIMessage = async function revokeAIMessage(aiIdx, opts) {
          const msgs = E.getCurrentMessages();
          if (aiIdx < 0 || aiIdx >= msgs.length || msgs[aiIdx].role !== 'assistant') {
            showToast('无法撤回：该消息不是AI回复', 'warning');
            return;
          }
          if (E.isGenerating) {
            showToast('AI正在生成中，请稍候', 'warning');
            return;
          }
          // 统计本条AI之后的消息（AI/用户都算）——★v292 恢复截断语义（用户验收标准：
          //   "撤回重试不要删除之前的内容，只删除当前撤回重试和后续的所有内容"）：
          //   删除目标消息及其后所有消息、回滚到目标应用前快照（= 撤销目标及后续消息对
          //   卡片的修改）；目标消息**之前**轮次已确认的内容由快照完整保留。
          let aiCountAfter = 0;
          let userCountAfter = 0;
          for (let _i = aiIdx + 1; _i < msgs.length; _i++) {
            if (msgs[_i].role === 'user') userCountAfter++;
            else aiCountAfter++;
          }
          // 提示影响范围（★v292 删除本条及其后所有；之前的内容不受影响）
          let confirmMsg = '确定撤回此条AI回复吗？\n\n✅ 移除该AI回复消息';
          if (aiCountAfter > 0) confirmMsg += ' 及其后 ' + aiCountAfter + ' 条AI回复';
          if (userCountAfter > 0) confirmMsg += ' 及其后 ' + userCountAfter + ' 条用户消息';
          confirmMsg += '\n✅ 回滚对角色卡/变量系统的修改（此前已确认的内容保留）';
          confirmMsg += '\n✅ 保留上一条用户消息，可重新生成';
          // 迭代1·H1：silent 模式（Ctrl+Z / 快捷键）跳过 confirm 弹窗
          if (!opts || !opts.silent) {
            if (!(await E.uiConfirm(confirmMsg, { title: '撤回AI回复', okText: '撤回', danger: true }))) return;
          }
          // 回滚cardData到该AI消息应用修改前的快照
          // 关键：在 restore 之前，把"AI产物 vs 用户基线"对照抓下来
          let _entryPairs = [];
          try {
            const _snap = (await E._pickSnapshotFor(aiIdx)) || E._lastAcceptedSnapshot;
            if (_snap) {
              _entryPairs = E.buildEntryPairsFromSnapshot(_snap, (S.cardData.character_book || {}).entries || [], 'baseline-vs-ai')
                .concat(E.buildFieldPairsFromSnapshot(_snap, S.cardData, 'baseline-vs-ai'));
            }
          } catch (_ePair) { logWarn('buildEntryPairs', _ePair); }

          // 反馈：优先用"卡片实际改动摘要"，AI回复文本只留片段
          try {
            const _revokedReply = msgs[aiIdx] ? String(msgs[aiIdx].content || '') : '';
            const _changeSummary = E._msgChangeMap[aiIdx] || null;
            if (_revokedReply || _changeSummary || _entryPairs.length) {
              UserProfile.recordFeedback({
                kind: 'revoke',
                changeSummary: _changeSummary,
                entryPairs: _entryPairs,
                aiReply: _revokedReply.slice(0, 1500)
              });
            }
            delete E._msgChangeMap[aiIdx];
          } catch (_fb) {}
          // ★v292 恢复截断语义：回滚到目标消息应用前快照（撤销目标及其后消息对卡片的修改；
          //   目标之前的内容由快照完整保留），删除目标消息及其后所有消息，清理后续快照/索引。
          // ★v317.2：只有该消息**真的改过卡**（_msgChangeMap 有记录）才做回滚；
          //   辅助消息（开场白/完成摘要/阻塞提示等）没改过卡 → 跳过 restore，
          //   杜绝"精确快照缺失 → 兜底回退到别的轮次 → 误删此前做好的内容"。
          // ★v317.3 撤回前安全备份：无论回滚是否正确，先备份"撤回前"的完整 cardData，
          //   万一回滚误删了此前内容，可用 window.__cwRestorePreRevokeBackup() 一键恢复。
          try { E._cwPreRevokeBackup = { cardData: JSON.parse(JSON.stringify(S.cardData)), at: Date.now() }; } catch (_) {}
          const _targetChanged = E._msgHasChangeRecord(aiIdx) ? !!E._msgChangeMap[aiIdx] : await E._hasSnapshotAt(aiIdx);
          const ok = _targetChanged ? await E.restoreCardDataSnapshot(aiIdx) : true;
          // 注意：撤回时不主动回填 acceptedContent——保持为空，等用户真正"导出/写入/关闭"时
          // 由 _collectAcceptedSamples 用当时的真实 cardData 回填，避免把"回滚到的旧版"误当成用户要的版本。
          // 截断消息：保留到 aiIdx（不含），即移除该AI消息及其后所有（AI/用户都删）
          msgs.splice(aiIdx);
          await E.clearSnapshotsAfter(aiIdx - 1);
          E._clearCpSectionStatesAfter(aiIdx - 1);   // 迭代1·E4
          E.saveToStorage();
          E.progress = E.calcProgress();
          E.rerenderChatMessages();
          try { E.renderPreview(); } catch (_pvE) {}
          try { UserProfile.recordRevoke(aiIdx, E._snapTabKey()); } catch (_) {}
          showToast(ok ? '✅ 已撤回AI回复并回滚修改' : '⚠️ 已撤回AI回复（无快照可回滚，角色卡未变更）', ok ? 'success' : 'warning');
        };


        // ===== 撤回：用户消息之后所有消息和操作（含cardData，含之后的用户消息） =====
        E.revokeAfterUserMessage = async function revokeAfterUserMessage(userIdx) {
          const msgs = E.getCurrentMessages();
          if (userIdx < 0 || userIdx >= msgs.length || msgs[userIdx].role !== 'user') {
            showToast('无法撤回：该消息不是用户消息', 'warning');
            return;
          }
          if (E.isGenerating) {
            showToast('AI正在生成中，请稍候', 'warning');
            return;
          }
          // 统计该用户消息之后的消息数量（用户消息和AI回复）
          let userCountAfter = 0;
          let aiCountAfter = 0;
          for (let _wai = userIdx + 1; _wai < msgs.length; _wai++) {
            if (msgs[_wai].role === 'user') userCountAfter++;
            else aiCountAfter++;
          }
          let msg = '确定从这条用户消息之后全部撤回吗？\n\n';
          msg += '⚠️ 会移除：';
          if (aiCountAfter > 0) msg += aiCountAfter + ' 条AI回复';
          if (userCountAfter > 0) msg += ' + ' + userCountAfter + ' 条用户消息（之后的用户输入也会被删除，因上下文基于此条之前的对话）';
          if (aiCountAfter === 0 && userCountAfter === 0) msg += '当前之后无任何消息，无需撤回';
          msg += '\n✅ 回滚这些AI回复对角色卡/变量系统的全部修改';
          msg += '\n✅ 保留当前这条用户消息本身，可重新生成下面的AI回答';
          msg += '\nℹ️ 状态栏界面和角色卡界面互不影响（仅回滚当前Tab）';
          if (aiCountAfter === 0 && userCountAfter === 0) {
            // 该用户消息之后没有任何消息 → 撤回（删除）这条用户消息本身
            // （用户要求：从任意位置都能撤回，不再出现"点了没反应"的死循环）
            if (!(await E.uiConfirm('这条用户消息之后没有其他消息。\n\n确定撤回（删除）这条用户消息本身吗？', {
              title: '撤回用户消息', okText: '删除', danger: true
            }))) return;
            msgs.splice(userIdx, 1);
            await E.clearSnapshotsAfter(userIdx - 1);
            E._clearCpSectionStatesAfter(userIdx - 1);
            E.saveToStorage();
            E.progress = E.calcProgress();
            E.rerenderChatMessages();
            try { E.renderPreview(); } catch (_pvE) {}
            try { UserProfile.recordRevoke(userIdx, E._snapTabKey()); } catch (_) {}
            showToast('✅ 已撤回该用户消息', 'success');
            return;
          }
          if (!(await E.uiConfirm(msg, { title: '撤回此条之后', okText: '撤回', danger: true }))) return;
          // 该用户消息后的AI消息索引 = userIdx+1
          const aiIdx = userIdx + 1;
          // 抓取：用最早的快照（aiIdx）作为基线，当前 cardData 作为产物
          let _entryPairs = [];
          try {
            const _snap = (await E._pickSnapshotFor(aiIdx)) || E._lastAcceptedSnapshot;
            if (_snap) {
              _entryPairs = E.buildEntryPairsFromSnapshot(_snap, (S.cardData.character_book || {}).entries || [], 'baseline-vs-ai')
                .concat(E.buildFieldPairsFromSnapshot(_snap, S.cardData, 'baseline-vs-ai'));
            }
          } catch (_ePair) { logWarn('buildEntryPairs', _ePair); }

          // 反馈：聚合这一批所有被撤回的 AI 修改（不止第一条）
          try {
            const _aiIdxForFb = userIdx + 1;
            const _batchSummaries = [];
            const _firstReply = (_aiIdxForFb < msgs.length && msgs[_aiIdxForFb].role === 'assistant') ?
              String(msgs[_aiIdxForFb].content || '').slice(0, 1500) : '';
            for (let _bi = _aiIdxForFb; _bi < msgs.length; _bi++) {
              if (msgs[_bi].role === 'assistant' && E._msgChangeMap[_bi]) {
                _batchSummaries.push(E._msgChangeMap[_bi]);
              }
            }
            if (_batchSummaries.length > 0 || _entryPairs.length > 0) {
              UserProfile.recordFeedback({
                kind: 'revoke',
                changeSummary: _batchSummaries.length > 0 ? { batch: _batchSummaries.slice(0, 5), batchCount: _batchSummaries.length } : null,
                entryPairs: _entryPairs,
                aiReply: _firstReply
              });
            } else if (_firstReply) {
              UserProfile.recordFeedback({ kind: 'revoke', changeSummary: null, aiReply: _firstReply });
            }
            for (let _ci = _aiIdxForFb; _ci < msgs.length; _ci++) delete E._msgChangeMap[_ci];
          } catch (_fb) {}
          let ok = false;
          if (aiIdx < msgs.length) {
            // ★v317.2：仅当该批第一条AI消息改过卡才回滚（辅助消息不落快照 → 跳过，
            //   避免兜底回退误删此前做好的内容）
            try { E._cwPreRevokeBackup = { cardData: JSON.parse(JSON.stringify(S.cardData)), at: Date.now() }; } catch (_) {}
            const _batchChanged = E._msgHasChangeRecord(aiIdx) ? !!E._msgChangeMap[aiIdx] : await E._hasSnapshotAt(aiIdx);
            ok = _batchChanged ? await E.restoreCardDataSnapshot(aiIdx) : true;
          }
          // 截断消息：保留到userIdx+1（含用户消息，移除其后所有）
          msgs.length = userIdx + 1;
          await E.clearSnapshotsAfter(userIdx);
          E._clearCpSectionStatesAfter(userIdx);   // 迭代1·E4
          E.saveToStorage();
          E.progress = E.calcProgress();
          E.rerenderChatMessages();
          try { E.renderPreview(); } catch (_pvE) {}
          try { UserProfile.recordRevoke(userIdx, E._snapTabKey()); } catch (_) {}
          showToast(ok ? '✅ 已撤回此条之后所有AI消息并回滚修改' : '⚠️ 已撤回此条之后所有AI消息（无快照可回滚，角色卡未变更）', ok ? 'success' : 'warning');
        };


        // ===== 重新生成：某条AI消息（撤回该AI回复后重新调用AI）=====
        E.regenerateAIMessage = async function regenerateAIMessage(aiIdx, opts) {
          const msgs = E.getCurrentMessages();
          if (aiIdx < 0 || aiIdx >= msgs.length || msgs[aiIdx].role !== 'assistant') {
            showToast('无法重新生成：该消息不是AI回复', 'warning');
            return;
          }
          if (E.isGenerating) {
            showToast('AI正在生成中，请稍候', 'warning');
            return;
          }
          // （已删除"需要前一条用户消息"校验：无用户提问也可以重新生成，AI 会基于卡片现状 + 已有历史重建上下文）
          // 统计本条AI之后的消息（AI/用户都算）——★v292 恢复截断语义（用户验收标准：
          //   "撤回重试不要删除之前的内容，只删除当前撤回重试和后续的所有内容"）：
          //   删除本条AI及其后所有消息、回滚到本条应用前快照；本条之前的内容完整保留。
          let userCountAfter = 0;
          let aiCountAfter = 0;
          for (let _ri = aiIdx + 1; _ri < msgs.length; _ri++) {
            if (msgs[_ri].role === 'user') userCountAfter++;
            else aiCountAfter++;
          }
          const _trailParts = [];
          if (aiCountAfter > 0) _trailParts.push(aiCountAfter + ' 条AI回复');
          if (userCountAfter > 0) _trailParts.push(userCountAfter + ' 条用户消息');
          if (_trailParts.length > 0 && !(opts && opts.silent) && !(await E.uiConfirm('此条AI之后还有 ' + _trailParts.join(' + ') + '。\n\n重新生成将删除本条AI回复及上述后续消息，并回滚它们对角色卡的修改（此前已确认的内容保留）；新回答顶替原位置生成。确定继续？', {
            title: '重新生成AI回复', okText: '重新生成', danger: true
          }))) return;
          // 用户画像：这是一次重试（摩擦信号）
          try { UserProfile.recordRetry(aiIdx, E._snapTabKey()); } catch (_) {}
          // 抓对照
          let _entryPairs = [];
          try {
            const _snap = (await E._pickSnapshotFor(aiIdx)) || E._lastAcceptedSnapshot;
            if (_snap) {
              _entryPairs = E.buildEntryPairsFromSnapshot(_snap, (S.cardData.character_book || {}).entries || [], 'baseline-vs-ai')
                .concat(E.buildFieldPairsFromSnapshot(_snap, S.cardData, 'baseline-vs-ai'));
            }
          } catch (_ePair) {}
          // ★反馈语料：记录被重试的旧 AI 回复
          try {
            const _oldReply = msgs[aiIdx] ? String(msgs[aiIdx].content || '') : '';
            const _changeSummary = E._msgChangeMap[aiIdx] || null;
            if (_oldReply || _changeSummary || _entryPairs.length) {
              UserProfile.recordFeedback({
                kind: 'retry',
                changeSummary: _changeSummary,
                entryPairs: _entryPairs,
                aiReply: _oldReply.slice(0, 1500)
              });
            }
            delete E._msgChangeMap[aiIdx];
          } catch (_) {}
          // ★v292 恢复截断语义：回滚到本条应用前快照（本条及其后消息的修改一并撤销；
          //   本条之前的内容保留），删除本条AI及其后所有消息；新回答顶替原位置生成。
          // ★v303：检查回滚结果——无快照时明确提示（旧逻辑静默失败，用户看到"重写后卡片没回退"）
          // ★v317.2：同 revoke——仅当目标消息改过卡才回滚；辅助消息直接跳过 restore
          try { E._cwPreRevokeBackup = { cardData: JSON.parse(JSON.stringify(S.cardData)), at: Date.now() }; } catch (_) {}
          const _targetChangedRg = E._msgHasChangeRecord(aiIdx) ? !!E._msgChangeMap[aiIdx] : await E._hasSnapshotAt(aiIdx);
          const _okRg = _targetChangedRg ? await E.restoreCardDataSnapshot(aiIdx) : true;
          msgs.splice(aiIdx);
          await E.clearSnapshotsAfter(aiIdx - 1);
          E._clearCpSectionStatesAfter(aiIdx - 1);   // 迭代1·E4
          E.saveToStorage();
          E.progress = E.calcProgress();
          E.rerenderChatMessages();
          try { E.renderPreview(); } catch (_pvE) {}
          showToast(_okRg
            ? '✅ 已回滚该回答对角色卡的修改并重新生成'
            : '⚠️ 已重新生成（未找到该回答前的快照，角色卡可能保留旧修改；如不对可撤回新回答后告诉我）', _okRg ? 'success' : 'warning', 6000);
          // 重新调用AI（基于已有的最后一条用户消息）
          // ⚠️callAIChat是async，调用处非async上下文，用.catch兜底避免unhandled rejection
          E.callAIChat().catch(function(err) {
            const _cls = classifyError(err);
            reportError(err, 'regenerate', { silent: true });
            showToast('重新生成失败：' + _cls.message + (_cls.hint ? ('\n' + _cls.hint) : ''), 'error', 7000, { detail: _cls.detail });
          });
        };


        // ===== 重新生成：用户消息下面的AI回答 =====
        E.regenerateAnswerBelow = async function regenerateAnswerBelow(userIdx, opts) { // ★3.1.32 opts.silent：编辑态「修改并重试」跳过截断二次确认
          const msgs = E.getCurrentMessages();
          if (userIdx < 0 || userIdx >= msgs.length || msgs[userIdx].role !== 'user') {
            showToast('无法重新生成：该消息不是用户消息', 'warning');
            return;
          }
          if (E.isGenerating) {
            showToast('AI正在生成中，请稍候', 'warning');
            return;
          }
          // 统计该用户消息之后有多少用户消息和AI回复——★v292 恢复截断语义（用户验收标准：
          //   "撤回重试不要删除之前的内容，只删除当前撤回重试和后续的所有内容"）：
          //   重生成下方AI回答 = 删除该回答及其后所有消息、回滚到其应用前快照；之前的内容保留。
          let userCountAfter = 0;
          let aiCountAfter = 0;
          for (let _bai = userIdx + 1; _bai < msgs.length; _bai++) {
            if (msgs[_bai].role === 'user') userCountAfter++;
            else aiCountAfter++;
          }
          // 后面还有用户消息：提示将被一并删除（★v292 截断语义）；★3.1.32 编辑态「修改并重试」传 silent 跳过二次确认
          if (!(opts && opts.silent)) {
            if (userCountAfter > 0) {
              if (!(await E.uiConfirm('该用户消息之后还有 ' + userCountAfter + ' 条用户消息 + ' + aiCountAfter + ' 条AI回复。\n\n重新生成将删除下方AI回答及上述后续消息，并回滚它们对角色卡的修改（此前已确认的内容保留）；新回答顶替原位置生成。确定继续？', {
                title: '重新生成', okText: '继续', danger: true
              }))) return;
            } else if (aiCountAfter > 1) {
              if (!(await E.uiConfirm('该用户消息之后还有 ' + aiCountAfter + ' 条AI回复。\n\n重新生成将删除下方AI回答及上述后续消息，并回滚它们对角色卡的修改（此前已确认的内容保留）；新回答顶替原位置生成。确定继续？', {
                title: '重新生成', okText: '继续', danger: true
              }))) return;
            }
          }
          // 该用户消息下的AI回答索引 = userIdx+1
          const aiIdx = userIdx + 1;
          // ★3.1.48 该用户消息之后第一条 AI 回复（可能隔着连续用户消息/其他消息），用于快照回滚
          const firstAiAfter = (function () {
            for (let _fk = userIdx + 1; _fk < msgs.length; _fk++) {
              if (msgs[_fk].role === 'assistant') return _fk;
            }
            return -1;
          })();
          // 抓对照（基线 = 该用户消息之前的第一条快照）
          let _entryPairs2 = [];
          try {
            const _snap2 = (await E._pickSnapshotFor(userIdx + 1)) || E._lastAcceptedSnapshot;
            if (_snap2) {
              _entryPairs2 = E.buildEntryPairsFromSnapshot(_snap2, (S.cardData.character_book || {}).entries || [], 'baseline-vs-ai')
                .concat(E.buildFieldPairsFromSnapshot(_snap2, S.cardData, 'baseline-vs-ai'));
            }
          } catch (_ePair2) {}
          // ★反馈语料：记录被重做的旧 AI 回答
          try {
            const _aiIdxForFb2 = userIdx + 1;
            const _oldReply2 = (_aiIdxForFb2 < msgs.length && msgs[_aiIdxForFb2].role === 'assistant') ?
              String(msgs[_aiIdxForFb2].content || '').slice(0, 1500) : '';
            const _changeSummary2 = E._msgChangeMap[_aiIdxForFb2] || null;
            if (_oldReply2 || _changeSummary2 || _entryPairs2.length) {
              UserProfile.recordFeedback({
                kind: 'retry',
                changeSummary: _changeSummary2,
                entryPairs: _entryPairs2,
                aiReply: _oldReply2
              });
              try { UserProfile.recordRetry(_aiIdxForFb2, E._snapTabKey()); } catch (_) {}
            }
            delete E._msgChangeMap[_aiIdxForFb2];
          } catch (_fb) {}
          // ★3.1.48 修复：编辑靠前的用户消息点「向上箭头（修改并重试）」时，必须先撤回该消息
          //   之后的所有内容（含后续用户消息与 AI 回复）。旧逻辑仅在 userIdx+1 紧邻 assistant 时才
          //   splice，若其后第一条不是 assistant（连续用户消息/工具或系统消息穿插）就完全不截断，
          //   导致后续消息残留、新回答追加到末尾。现改为无条件截断到 userIdx+1。
          const _hasTrailing = (userIdx + 1 < msgs.length);
          let _okRb = true;
          if (firstAiAfter >= 0) {
            // 存在 AI 回答：回滚到第一条 AI 回答应用前快照（仅当它改过卡；辅助消息跳过 restore）
            try { E._cwPreRevokeBackup = { cardData: JSON.parse(JSON.stringify(S.cardData)), at: Date.now() }; } catch (_) {}
            const _targetChangedRb = E._msgHasChangeRecord(firstAiAfter) ? !!E._msgChangeMap[firstAiAfter] : await E._hasSnapshotAt(firstAiAfter);
            _okRb = _targetChangedRb ? await E.restoreCardDataSnapshot(firstAiAfter) : true;
          }
          if (_hasTrailing) {
            // 无条件截断：保留 [0..userIdx]（含被编辑的用户消息），移除其后所有消息（无论紧邻角色）
            msgs.length = userIdx + 1;
            await E.clearSnapshotsAfter(userIdx);
            E._clearCpSectionStatesAfter(userIdx);   // 迭代1·E4
            showToast(_okRb
              ? '✅ 已撤回该消息之后的全部内容并重新生成'
              : '⚠️ 已撤回后续内容并重新生成（未找到回答前快照，角色卡可能保留旧修改）', _okRb ? 'success' : 'warning', 6000);
          }
          E.saveToStorage();
          E.progress = E.calcProgress();
          E.rerenderChatMessages();
          try { E.renderPreview(); } catch (_pvE) {}
          // 重新调用AI（基于该用户消息）
          // ⚠️callAIChat是async，用.catch兜底
          E.callAIChat().catch(function(err) {
            const _cls = classifyError(err);
            reportError(err, 'regenerate', { silent: true });
            showToast('重新生成失败：' + _cls.message + (_cls.hint ? ('\n' + _cls.hint) : ''), 'error', 7000, { detail: _cls.detail });
          });
        };


        // ===== 修改：用户消息（原地修改内容，弹窗textArea确认，该消息之后的AI/用户消息全部移除并回滚快照）=====
        E.editUserMessage = function editUserMessage(userIdx) {
          const msgs = E.getCurrentMessages();
          if (userIdx < 0 || userIdx >= msgs.length || msgs[userIdx].role !== 'user') {
            showToast('无法修改：该消息不是用户消息', 'warning');
            return;
          }
          if (E.isGenerating) {
            showToast('AI正在生成中，请稍候', 'warning');
            return;
          }
          const origText = msgs[userIdx].content || '';
          const origImagePayload = _extractInlineImagePayload(origText);
          const editableText = _stripInlineImagePayload(origText, '[图片]');
          // 弹窗：textArea + 取消/确定
          const html = '<div class="modal-content" style="max-width:640px">' +
            '<h3 style="margin:0 0 8px;color:var(--accent-deep)">' + svgIcon('edit', 16) + ' 修改用户消息</h3>' +
            '<div style="font-size:.78em;color:var(--muted);margin-bottom:8px">修改本条消息后，本条之后的所有消息（含AI回答和后续用户消息）将被撤销并回滚对应改动。</div>' +
            '<textarea id="editMsgText" style="width:100%;min-height:160px;font-size:.88em;padding:10px;border:1px solid var(--line);border-radius:var(--radius);font-family:inherit;resize:vertical;box-sizing:border-box">' + escHtml(editableText) + '</textarea>' +
            '<div class="modal-actions">' +
            '<button class="btn" id="editMsgCancel" style="background:var(--surface-soft);color:var(--ink-soft);border:1px solid var(--line)">取消</button>' +
            '<button class="btn" id="editMsgOk" style="background:var(--accent);color:#fff">确认修改</button>' +
            '</div></div>';
          const mask = E.doc.createElement('div');
          mask.className = 'modal';
          mask.innerHTML = html;
          E.doc.body.appendChild(mask);
          const ta = E.doc.getElementById('editMsgText');
          if (ta) {
            try {
              ta.focus();
            } catch (_) {}
          }
          const close = function() {
            if (mask.parentNode) mask.parentNode.removeChild(mask);
          };
          E.doc.getElementById('editMsgCancel').addEventListener('click', close);
          mask.addEventListener('click', function(e) {
            if (e.target === mask) close();
          });
          E.doc.getElementById('editMsgOk').addEventListener('click', async function() {
            const newText = ta ? ta.value : '';
            if (!newText || !newText.trim()) {
              showToast('消息内容不能为空', 'warning');
              return;
            }
            // 1. 该用户消息之后的第一条AI消息：回滚快照（若存在）
            const aiIdx = userIdx + 1;
            if (aiIdx < msgs.length) await E.restoreCardDataSnapshot(aiIdx);
            // 2. 截断到 userIdx+1（保留[0..userIdx]，移除 userIdx 之后的所有）
            msgs.length = userIdx + 1;
            E._clearCpSectionStatesAfter(userIdx);   // 迭代1·E4
            // 3. 原地修改该用户消息内容
            let _storedUserText = _stripInlineImagePayload(newText, '').trim();
            if (origImagePayload) _storedUserText = (_storedUserText || '（见附件）') + '\n\n' + origImagePayload;
            msgs[userIdx].content = _storedUserText || newText;
            // 正/负样本：用户重写自己的提问 = 对之前 AI 回答的不满信号
            try {
              UserProfile.recordFeedback({
                kind: 'user-rewrite',
                changeSummary: null,
                aiReply: '',
                userEdit: _stripInlineImagePayload(newText, '[图片]').slice(0, 400)
              });
            } catch (_) {}
            // 4. 清除此消息之后的快照（此后所有被删的AI回答快照都应丢弃）
            await E.clearSnapshotsAfter(userIdx);
            await E.saveToStorage();
            E.progress = E.calcProgress();
            E.rerenderChatMessages();
            try { E.renderPreview(); } catch (_pvE) {}
            close();
            showToast('消息已修改，之后的回复已撤销', 'success');
            // 自动重新生成（基于修改后的用户消息）
            if (E.isGenerating) return;
            E.callAIChat().catch(function(err) {
              const _cls = classifyError(err);
              reportError(err, 'auto-regenerate', { silent: true });
              showToast('自动重新生成失败：' + _cls.message, 'error', 7000, { detail: _cls.detail });
            });
          });
        };

        // ===== 铅笔按钮：原地编辑消息内容（不截断后续消息、不重新生成）=====
        E.editMessageContent = function editMessageContent(msgIdx, role) {
          const msgs = E.getCurrentMessages();
          if (msgIdx < 0 || msgIdx >= msgs.length) {
            showToast('无法编辑：消息索引无效', 'warning');
            return;
          }
          if (msgs[msgIdx].role !== role) {
            showToast('无法编辑：消息角色不匹配', 'warning');
            return;
          }
          if (E.isGenerating) {
            showToast('AI正在生成中，请稍候', 'warning');
            return;
          }
          const origText = msgs[msgIdx].content || '';
          const isAI = (role === 'assistant');
          const origImagePayload = isAI ? '' : _extractInlineImagePayload(origText);
          const editableText = isAI ? origText : _stripInlineImagePayload(origText, '[图片]');
          const titleText = isAI ? '编辑AI消息' : '编辑用户消息';
          const hint = isAI ?
            '直接修改AI的回复文本。「保存」仅更新显示内容；点「修改并重试」会保存后按既有重试规则重新生成该回复。' :
            '直接修改本条消息文本。「保存」仅更新显示内容；点「修改并重试」将以新内容重发并重新生成下方AI回复（下方消息按重试规则处理）。';
          const html =
            '<div class="cw-edit-card" role="dialog" aria-modal="true" aria-label="' + (isAI ? '编辑AI消息' : '编辑用户消息') + '">' +
              '<div class="cw-edit-head">' +
                '<span class="cw-edit-title">' + svgIcon('edit', 15) + '<span>' + titleText + '</span></span>' +
                '<button type="button" class="cw-edit-close" id="editMsgInlineCancel" title="关闭（不保存）" aria-label="关闭">' + svgIcon('close', 18) + '</button>' +
              '</div>' +
              '<div class="cw-edit-hint">' + hint + '</div>' +
              '<div class="cw-edit-composer' + (editableText && editableText.trim() ? ' has-text' : '') + '" id="cwEditComposer">' +
                '<textarea id="editMsgTextInline" class="cw-edit-textarea" rows="3" placeholder="编辑消息内容…（Ctrl/⌘+Enter 修改并重试）">' + escHtml(editableText) + '</textarea>' +
                '<button type="button" class="cw-edit-expand" id="cwEditExpand" title="展开全屏编辑" aria-label="展开全屏编辑">' + svgIcon('expand', 18) + '</button>' +
                '<div class="cw-edit-bar">' +
                  '<button type="button" class="cw-edit-icon" id="cwEditImg" title="图片附件（保留本条已有图片）" aria-label="图片">' + svgIcon('image', 22) + '</button>' +
                  '<button type="button" class="cw-edit-icon" id="cwEditMore" title="更多操作" aria-label="更多">' + svgIcon('plus', 22) + '</button>' +
                  '<span class="cw-edit-spacer"></span>' +
                  '<button type="button" class="cw-edit-save" id="editMsgInlineOk">仅保存</button>' +
                  '<button type="button" class="cw-edit-send" id="editMsgInlineRetry" title="保存修改并立即重新生成（一次完成）" aria-label="修改并重试">' + svgIcon('arrowUp', 22) + '</button>' +
                '</div>' +
                '<div class="cw-edit-moremenu" id="cwEditMoreMenu" hidden></div>' +
              '</div>' +
            '</div>';
          const mask = E.doc.createElement('div');
          mask.className = 'modal cw-edit-mask';
          mask.innerHTML = html;
          E.doc.body.appendChild(mask);
          // ★ 第13轮：编辑模态与确认模态一致——锁定背景滚动
          try { E.doc.body.classList.add('modal-open'); } catch (_) {}
          const ta = E.doc.getElementById('editMsgTextInline');
          if (ta) {
            try {
              ta.focus();
            } catch (_) {}
          }
          const close = function() {
            // ★ 第13轮：关闭时解锁背景滚动
            try { E.doc.body.classList.remove('modal-open'); } catch (_) {}
            try {
              const _vv2 = (E.doc.defaultView || window).visualViewport;
              if (_vv2 && mask._cwOnVV) { _vv2.removeEventListener('resize', mask._cwOnVV); _vv2.removeEventListener('scroll', mask._cwOnVV); }
            } catch (_) {}
            if (mask.parentNode) mask.parentNode.removeChild(mask);
          };
          E.doc.getElementById('editMsgInlineCancel').addEventListener('click', close);
          mask.addEventListener('click', function(e) {
            if (e.target === mask) close();
          });
          // ★3.1.32 抽出提交逻辑：「保存」与「修改并重试」共用，避免两份保存代码漂移
          const commitEdit = function() {
            const newText = ta ? ta.value : '';
            if (!newText || !newText.trim()) {
              showToast('消息内容不能为空', 'warning');
              return false;
            }
            // ★反馈语料：AI 消息被人工修改 → 记录"AI原产出 vs 用户改成"的 diff
            if (isAI && origText && origText !== newText) {
              try {
                UserProfile.recordFeedback({
                  kind: 'edit',
                  aiReply: origText,
                  userEdit: newText,
                  entryPairs: [{ name: '（用户手改整条消息）', action: 'update', before: origText, after: newText, semantics: 'ai-vs-user' }]
                });
              } catch (_) {}
            }
            let _storedEditedText = isAI ? newText : _stripInlineImagePayload(newText, '').trim();
            if (!isAI && origImagePayload) _storedEditedText = (_storedEditedText || '（见附件）') + '\n\n' + origImagePayload;
            msgs[msgIdx].content = _storedEditedText || newText;
            E.saveToStorage();
            E.rerenderChatMessages();
            return true;
          };
          E.doc.getElementById('editMsgInlineOk').addEventListener('click', function() {
            if (!commitEdit()) return;
            close();
            showToast('✅ 消息已更新', 'success');
          });
          // ★3.1.32 Andy 反馈：编辑后直接「修改并重试」，一次完成。
          //   用户消息：保留被改消息，regenerateAnswerBelow 删下方 AI/后续并重新生成；
          //   AI 消息：按既有重试语义 regenerateAIMessage 重新生成（silent 跳过二次确认，编辑态即明确意图）。
          const retryBtn = E.doc.getElementById('editMsgInlineRetry');
          if (retryBtn) {
            retryBtn.addEventListener('click', function() {
              if (!commitEdit()) return;
              close();
              try {
                const rg = isAI
                  ? E.regenerateAIMessage(msgIdx, { silent: true })
                  : E.regenerateAnswerBelow(msgIdx, { silent: true });
                if (rg && rg.catch) rg.catch(function(err) { logWarn('editRetry', err); });
              } catch (_retryErr) { logWarn('editRetry', _retryErr); }
            });
          }
          // ★3.1.43 composer 化：自适应高度 + 空态禁用主按钮 + 同步 has-text
          const composer = E.doc.getElementById('cwEditComposer');
          const autoGrow = function() {
            if (!ta) return;
            ta.style.height = 'auto';
            const winH = (E.doc.defaultView && E.doc.defaultView.innerHeight) ? E.doc.defaultView.innerHeight : 800;
            ta.style.height = Math.min(ta.scrollHeight, winH * 0.42) + 'px';
            if (retryBtn) retryBtn.disabled = !(ta.value && ta.value.trim());
            if (composer) composer.classList.toggle('has-text', !!(ta.value && ta.value.trim()));
          };
          if (ta) { ta.addEventListener('input', autoGrow); autoGrow(); }
          if (ta) ta.addEventListener('keydown', function(e) {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); if (retryBtn && !retryBtn.disabled) retryBtn.click(); }
          });
          // 展开 / 收起全屏编辑
          const expBtn = E.doc.getElementById('cwEditExpand');
          if (expBtn) {
            // ★3.1.56 展开/收起钮按下时不抢占输入框焦点，避免移动软键盘先收起再重新弹出（与主 composer 展开钮一致）
            expBtn.addEventListener('mousedown', function(e) { e.preventDefault(); });
            expBtn.addEventListener('click', function() {
              const card = mask.querySelector('.cw-edit-card');
              if (!card) return;
              const expanded = card.classList.toggle('is-expanded');
              mask.classList.toggle('is-expanded', expanded);
              expBtn.title = expanded ? '收起全屏编辑' : '展开全屏编辑';
              try { expBtn.innerHTML = svgIcon(expanded ? 'shrink' : 'expand', 18); } catch (_) {}
              // ★3.1.56 展开瞬间按当前可视区高度校准 --cw-vh（键盘已弹出时也立即铺满可见区，避免 100vh+margin 顶部溢出）
              try {
                const _vv0 = (E.doc.defaultView || window).visualViewport;
                if (_vv0) mask.style.setProperty('--cw-vh', _vv0.height + 'px');
              } catch (_) {}
              // 焦点若被按钮/布局变化带走则在同一用户手势内补回以保持软键盘；仍在输入框时不重复 focus
              try { if (ta && E.doc.activeElement !== ta) ta.focus({ preventScroll: true }); } catch (_) { try { if (ta) ta.focus(); } catch (_2) {} }
              setTimeout(autoGrow, 60);
            });
          }
          // 相机：本轮保留本条已有图片，不新做上传管线（避免半成品）
          const imgBtn = E.doc.getElementById('cwEditImg');
          if (imgBtn) imgBtn.addEventListener('click', function() {
            if (origImagePayload) showToast('本条消息已含图片，保存时会原样保留', 'success');
            else showToast('可先在主输入框添加图片，再编辑该消息', 'warning');
          });
          // ⊕ 更多：复制原文 / 撤回 / 重试 / 展开（移动端用户消息无操作条，由此兜底）
          const moreBtn = E.doc.getElementById('cwEditMore');
          const moreMenu = E.doc.getElementById('cwEditMoreMenu');
          if (moreBtn && moreMenu) {
            const closeMore = function() { moreMenu.hidden = true; };
            moreBtn.addEventListener('click', function(e) {
              e.stopPropagation();
              const open = moreMenu.hidden;
              moreMenu.hidden = !open;
              if (open) {
                moreMenu.innerHTML =
                  '<button type="button" data-em="copy">' + svgIcon('clipboard', 15) + '<span>复制原文</span></button>' +
                  '<button type="button" data-em="revoke">' + svgIcon('undo', 15) + '<span>撤回本条</span></button>' +
                  '<button type="button" data-em="regen">' + svgIcon('refresh', 15) + '<span>重试生成</span></button>' +
                  '<button type="button" data-em="expand">' + svgIcon('expand', 15) + '<span>展开全屏</span></button>';
                moreMenu.querySelectorAll('button').forEach(function(b) {
                  b.addEventListener('click', function() {
                    const k = b.getAttribute('data-em');
                    closeMore();
                    if (k === 'copy') { E._cwCopyText(origText); return; }
                    if (k === 'expand') { if (expBtn) expBtn.click(); return; }
                    if (!commitEdit()) return;
                    close();
                    try {
                      if (k === 'revoke') {
                        const rr = isAI ? E.revokeAIMessage(msgIdx, {}) : E.revokeAfterUserMessage(msgIdx);
                        if (rr && rr.catch) rr.catch(function(err) { logWarn('editMoreRevoke', err); });
                      } else if (k === 'regen') {
                        const rg = isAI ? E.regenerateAIMessage(msgIdx, { silent: true }) : E.regenerateAnswerBelow(msgIdx, { silent: true });
                        if (rg && rg.catch) rg.catch(function(err) { logWarn('editMoreRegen', err); });
                      }
                    } catch (_e) { logWarn('editMore', _e); }
                  });
                });
              }
            });
            E.doc.addEventListener('click', function(e) { if (!moreMenu.hidden && !moreMenu.contains(e.target)) closeMore(); });
          }
          // 移动端键盘避让：visualViewport 高度差写入 --cw-kb，底部抽屉上移
          try {
            const _vv = (E.doc.defaultView || window).visualViewport;
            if (_vv) {
              const onVV = function() {
                const winH = (E.doc.defaultView || window).innerHeight || _vv.height;
                const kb = Math.max(0, winH - _vv.height - (_vv.offsetTop || 0));
                mask.style.setProperty('--cw-kb', kb + 'px');
                // ★3.1.56 展开全屏态高度跟随可视区（键盘弹出/收起实时收缩/恢复），抽屉态不使用该变量
                mask.style.setProperty('--cw-vh', _vv.height + 'px');
              };
              _vv.addEventListener('resize', onVV);
              _vv.addEventListener('scroll', onVV);
              mask._cwOnVV = onVV;
              onVV();
            }
          } catch (_) {}
        };
  E.startStreamPreview = function startStreamPreview() {
          E.finishStreamPreview();
          E.removeTyping();
          const c = E.doc.getElementById('chatMessages');
          if (!c) return null;
          const div = E.doc.createElement('div');
          div.className = 'chat-msg assistant';
          div.id = 'streamPreview';
          // ★v317 deepseek-harness ReasoningRow 结构（初始 running 态；reasoning 到达前隐藏，
          //   非思考模型不显示思考行——与 dsh「无 reasoning 块即不渲染」一致）
          div.innerHTML = E.buildAvatarHtml('assistant') +
            '<div class="msg-body"><div class="bubble sp-bubble">' +
              _spBuildThinkRow('', true) +
              '<div class="sp-content" id="spContent"></div>' +
            '</div></div>';
          c.appendChild(div);
          E.scrollChat();
          const thinkRoot = div.querySelector('.dsh-think');
          // ★v317.5 dsh block-start 语义：思考行在生成一开始就以 running 态出现（shimmer 空转），
          //   不再隐藏等 reasoning 到达——正文流式与思考行并行存在，视觉对齐 deepseek-harness。
          //   （无思考模型时生成结束后预览整体移除，思考行随之消失，等价 dsh「无 reasoning 块不渲染」）
          if (thinkRoot) { try { thinkRoot.style.display = S._cwShowReasoning ? '' : 'none'; } catch (_tbE) {} }
          // ★v318.2 流式预览专用：思考进行中自动展开一小段（限高见 CSS [data-live]）
          if (thinkRoot) { try { thinkRoot.setAttribute('data-live', 'true'); } catch (_tlE) {} }
          const thinkRow = thinkRoot ? thinkRoot.querySelector('.dsh-think-row') : null;
          if (thinkRow) {
            _spBindThinkRow(thinkRow, function() { return E._spHandle ? E._spHandle.reasoning : ''; }, E.doc);
            // 用户手动点过行 → 不再自动展开/折叠
            thinkRow.addEventListener('click', function() { if (E._spHandle) E._spHandle.userToggled = true; });
          }
          E._spHandle = {
            el: div,
            think: thinkRoot,
            content: div.querySelector('#spContent'),
            contentRaw: '',
            reasoning: '',
            reasoningComplete: false,
            prevLen: 0,
            prevFull: '',
            buffer: '',
            _rafId: null,
            _streaming: true,
            _frameCount: 0,
            _lastFeedAt: Date.now(),
            // ★v318.2 思考自动展开状态（running 自动展开 → 完成自动折叠；用户手动干预后不再托管）
            setOpen: thinkRow && thinkRow._spSetOpen ? thinkRow._spSetOpen : null,
            autoOpened: false,
            userToggled: false,
            _lastBodyAt: 0,
            // ★v317.13 思考先行：正文流式暂停缓冲（reasoning 回放完成前不渲染正文），
            //   顺序对齐 dsh：思考文字逐字流动 → 折叠 → 正文才打字机输出
            bodyPaused: true
          };
          return E._spHandle;
        };


        // reasoning 通道数据驱动（dsh ReasoningRow：running/ok、流式摘要、TextShimmer 扫光、自动折叠）
        E._spSetReasoning = function _spSetReasoning(st, text, complete) {
          if (!st || !st.think) return;
          // ★v3.1.23：关闭「显示思考内容」时，流式思考行直接隐藏，不做任何渲染
          if (!S._cwShowReasoning) { try { st.think.style.display = 'none'; } catch (_hrE) {} return; }
          // ★v317.6 dsh reasoning-text：流式/回放每帧都先剥离 <signature> 前缀再驱动思考行
          st.reasoning = _spReasoningText(String(text == null ? '' : text));
          st.reasoningComplete = !!complete;
          const running = !st.reasoningComplete;
          if (running && !st._thinkStartedAt) st._thinkStartedAt = Date.now();
          if (!running && st._thinkStartedAt && !st._thinkDurationSec) {
            st._thinkDurationSec = Math.max(1, Math.round((Date.now() - st._thinkStartedAt) / 1000));
            try { window.__cwLastReasoningMs = Date.now() - st._thinkStartedAt; } catch (_tdm) {}
          }
          // ★v318 dsh 空块语义：完成态且（剥离签名后）没有内容 → 不渲染思考行
          //   （dsh：没有 reasoning 块就没有 ReasoningRow；非思考模型不再挂一条空「思考」行）
          if (st.reasoningComplete && !st.reasoning.trim()) {
            try { st.think.style.display = 'none'; } catch (_stHideErr) {}
            return;
          }
          if (st.reasoning.trim()) st.think.style.display = ''; // 首次有内容 → 显示思考行
          // ★v318.2 思考进行中自动展开一小段（用户："正常的思考不是会稍微展开一点，然后流式飞快输出吗"）：
          //   running 且已有思考文本 → 自动展开（CSS 里 [data-live] 限高约 5 行、正文跟随滚动，
          //   排版仍是 dsh 的 thinkBody）；完成 → 自动折叠回「已思考 · 摘要」。
          //   用户手动点过整行 → 不再托管（userToggled），保持用户的选择。
          if (running) {
            if (!E._deepThinkOn && st.autoOpened && !st.userToggled) {
              // 用户中途关掉「深度思考」→ 立刻收回展开的实时流
              st.autoOpened = false;
              try { if (st.setOpen) st.setOpen(false); } catch (_dtcErr) {}
            } else if (E._deepThinkOn && !st.autoOpened && st.reasoning.trim() && st.setOpen && !st.userToggled) {
              st.autoOpened = true;
              try { st.setOpen(true); } catch (_aoErr) {}
            }
          } else if (st.autoOpened && !st.userToggled) {
            st.autoOpened = false;
            try { if (st.setOpen) st.setOpen(false); } catch (_acErr) {}
          }
          st.think.setAttribute('data-state', running ? 'running' : 'ok');
          const summary = _spThinkSummary(st.reasoning, running);
          const expandedNow = st.think.getAttribute('data-expanded') === 'true';
          // dsh: preview = !expanded && summary !== '' && (running || settledReasoningPreview)；写卡器 settledReasoningPreview=true
          const preview = !expandedNow && summary !== '';
          if (preview) st.think.setAttribute('data-preview', 'true');
          else st.think.removeAttribute('data-preview');
          // 头部 shimmer（标题+分隔点+摘要整体）随状态重建——dsh: TextShimmer active={running} 包整个 header 文本区
          const shimmer = st.think.querySelector('.dsh-think-shimmer');
          if (shimmer) {
            // ★v318 只在摘要/状态变化时重建 header：reasoning 流事件 ~30 次/秒，
            //   每帧全量 innerHTML 重建会让文字扫光和滚动发飘（"流式很卡"的观感来源之一）
            const _hdrKey = (running ? 'r|' : 'o|') + summary + '|' + (st._thinkDurationSec || 0);
            if (st._hdrKey !== _hdrKey) {
              st._hdrKey = _hdrKey;
              if (running) shimmer.setAttribute('data-shimmer', 'true');
              else shimmer.removeAttribute('data-shimmer');
              shimmer.innerHTML = _spShimmerHeaderHtml(running, escHtml(summary), st._thinkDurationSec || 0);
            }
          }
          // 展开状态下 body 实时跟随 reasoning 全文（dsh：展开渲染完整 Markdown compact 文本）
          const _bodyEl = st.think.querySelector('.dsh-think-body');
          if (_bodyEl) {
            // ★v318.2 流式思考正文节流重绘（~20fps 足够"飞快"，避免整段 Markdown 每 token 全量重建）
            const _nowBody = Date.now();
            if (!running || _nowBody - (st._lastBodyAt || 0) >= 50) {
              st._lastBodyAt = _nowBody;
              // dsh: 展开正文无论 streaming 与否都走 MarkdownText compact（streaming 部分标记渲染）
              _bodyEl.innerHTML = _spMarkdownCompact(st.reasoning);
              // dsh: data-text-interaction-source={textInteractionSource && !running ? '' : undefined}
              if (running) _bodyEl.removeAttribute('data-text-interaction-source');
              else _bodyEl.setAttribute('data-text-interaction-source', '');
            }
            // 思考进行中：正文跟到底（DeepSeek 思考面板行为）
            if (running) { try { _bodyEl.scrollTop = _bodyEl.scrollHeight; } catch (_bsErr) {} }
          }
          // a11y：dsh running 时输出隐藏的「运行中」状态文本
          const a11y = st.think.querySelector('.dsh-visually-hidden');
          if (running && !a11y) {
            const sp = E.doc.createElement('span');
            sp.className = 'dsh-visually-hidden';
            sp.textContent = '运行中';
            st.think.insertBefore(sp, st.think.firstChild);
          } else if (!running && a11y) {
            a11y.remove();
          }
          // ★v196 仅思考跟随滑动条：思考输出/回放阶段自动滚到最底（正文打字机阶段不强制滚动，
          //   避免把用户阅读中的正文强行拉走，对齐 deepseek-harness）
          if (running) {
            // ★v318 流式跟随用瞬时滚动：每帧 scrollTo({behavior:'smooth'}) 会不断重启动画，反而卡顿
            try {
              const _csEl = E.doc.getElementById('chatMessages');
              if (_csEl && E._chatStick) _csEl.scrollTop = _csEl.scrollHeight;
            } catch (_scErr2) {}
          }
        };


        // reasoning 通道入口（callAIStream 回放驱动：逐步喂完整思考文本 + isComplete 标记）
        E.updateStreamReasoning = function updateStreamReasoning(reasoningText, isComplete) {
          const st = E._spHandle;
          if (!st) return;
          st._lastFeedAt = Date.now();
          E._spSetReasoning(st, reasoningText, isComplete);
        };


        // ★v285：流式正文里的 ::: 操作块「闭合即折叠」——遇到下一个 ::: 就把整块收成折叠条，
        //   和思考行一致（用户要求：流式时能折叠的内容先折叠）。未闭合的块继续按原文显示。
        E._spEscHtml = function _spEscHtml(t) {
          return String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        };
  E._spContentHtml = function _spContentHtml(raw) {
          const src = String(raw || '');
          const re = /(?:^|\n)[ \t]*:::[ \t]*(upsert|update|delete|set|rename)[ \t]+([^\n\r]*)\r?\n([\s\S]*?)\r?\n[ \t]*:::[ \t]*(?=\r?\n|$)/gi;
          let out = '', last = 0, m;
          while ((m = re.exec(src)) !== null) {
            const _start = m.index + (m[0].charAt(0) === '\n' ? 1 : 0);
            out += E._spEscHtml(src.slice(last, _start));
            const _label = (m[1] + ' ' + String(m[2] || '').trim()).trim();
            const _body = m[0].replace(/^\n/, '');
            out += '<details class="sp-op-fold" style="margin:3px 0">' +
              '<summary style="cursor:pointer;font-size:.9em;color:var(--accent-text,#7aa2ff);padding:2px 0">📝 ' + E._spEscHtml(_label) + '</summary>' +
              '<pre style="white-space:pre-wrap;word-break:break-word;margin:4px 0 4px 10px;font-family:var(--font-mono,monospace);font-size:.92em;color:var(--ink-soft,#aaa)">' + E._spEscHtml(_body) + '</pre>' +
              '</details>';
            last = m.index + m[0].length;
          }
          out += E._spEscHtml(src.slice(last));
          return out;
        };
  E._spAppendContent = function _spAppendContent(st, text) {
          if (!st || !text) return;
          st.contentRaw = (st.contentRaw || '') + text;
          if (!st.content) return;
          // ★v318 纯文本（尚无 ::: 操作块）走 textContent：比每帧重建整段 HTML 快一个量级，
          //   流式长正文不再卡顿（出现操作块后自动切回折叠渲染）
          if (st.contentRaw.indexOf(':::') === -1) {
            try { st.content.textContent = st.contentRaw; return; } catch (_tcErr) {}
          }
          // 操作块出现后需要结构化折叠渲染；限制到约 20fps，避免每个 token 都扫描全文重建 O(n²)。
          const _opNow = Date.now();
          if (_opNow - (st._lastOpRenderAt || 0) < 50) {
            if (!st._opRenderTimer) {
              st._opRenderTimer = setTimeout(function() {
                st._opRenderTimer = null;
                if (E._spHandle !== st || !st.content) return;
                st._lastOpRenderAt = Date.now();
                try { st.content.innerHTML = E._spContentHtml(st.contentRaw); } catch (_lateOpErr) {}
              }, 50);
            }
            return;
          }
          st._lastOpRenderAt = _opNow;
          try { st.content.innerHTML = E._spContentHtml(st.contentRaw); }
          catch (_spRenderErr) { st.content.textContent = st.contentRaw; }
        };


        // ★v317.13 正文释放：reasoning 回放完成后解除正文暂停，缓冲正文打字机输出
        E._spResumeBody = function _spResumeBody() {
          const st = E._spHandle;
          if (!st) return;
          if (!st.bodyPaused) return; // 已释放（实时正文重复调用）→ 不改节奏
          st.bodyPaused = false;
          // ★v318 只有刚起头的少量缓冲才慢放；积压很多（补放路径）按自适应速度追帧，
          //   避免 2 字/帧把几千字正文拖成几十秒（此前"正文慢 / 最后一次性跳出"的两头问题）
          st._replaySlow = st.buffer.length > 0 && st.buffer.length <= 120;
          if (st.buffer.length > 0) st._rafId = E._SP_RAF(E._spFlush);
        };


        // ★v195 平滑刷帧循环：每帧从缓冲取自适应大小的 chunk 渲染（缓冲小→2字逐字；缓冲大→按比例加速）
        E._spFlush = function _spFlush() {
          const st = E._spHandle;
          if (!st) return;
          // ★v317.13 思考先行：正文暂停期只累积缓冲不渲染（思考行逐字流动完成后才释放正文）
          if (st.bodyPaused) { st._rafId = null; return; }
          st._rafId = null;
          if (st.buffer.length > 0) {
            const beforeLen = st.buffer.length;
            const chunkSize = st._replaySlow
              ? Math.min(st.buffer.length, 2)
              : Math.min(st.buffer.length, Math.max(3, Math.ceil(st.buffer.length / 8)));
            try { E._spAppendContent(st, st.buffer.slice(0, chunkSize)); } catch (_ae) {}
            st.buffer = st.buffer.slice(chunkSize);
            // ★死锁保护（最后兜底）：缓冲长度未减少且非空
            if (st.buffer.length === beforeLen && st.buffer.length > 0) {
              if (st._streaming) {
                // 空转：流式事件已停但 generate 迟迟不 resolve（正常结束前的窗口/断连）时，
                // 5s 无新事件 → 视为流式已结束，强制输出残留（防止无限 rAF 空转 CPU 空耗）
                if (st._lastFeedAt && Date.now() - st._lastFeedAt > 5000) {
                  st._streaming = false;
                  try { E._spAppendContent(st, st.buffer.charAt(0)); } catch (_) {}
                  st.buffer = st.buffer.slice(1);
                }
              } else {
                try { E._spAppendContent(st, st.buffer.charAt(0)); } catch (_) {}
                st.buffer = st.buffer.slice(1);
              }
            }
          }
          st._frameCount++;
          // v326.1：缓冲为空时停止空转。新 token 到达会由 updateStreamPreview 重新调度。
          // 旧逻辑在纯思考阶段也会 60fps 空跑，移动端耗电且拖慢 reasoning 动画。
          if (st.buffer.length > 0) {
            st._rafId = E._SP_RAF(E._spFlush);
          }
        };


        // 正文流式事件回调：只把增量入缓冲，不直接渲染（渲染由 rAF 循环统一调度）
        // instant=true：非流式整包结果直接一次性铺开，不走打字机（用户明确要求“无需一个一个字输出”）
        E.updateStreamPreview = function updateStreamPreview(fullText, instant) {
          const st = E._spHandle;
          if (!st) return;
          st._lastFeedAt = Date.now();
          // ★v317.16 新正文事件到达 → 切回实时节奏（慢放只用于缓冲一次性释放的场景）
          st._replaySlow = false;
          const t = String(fullText || '');
          if (t === st.prevFull) return;
          const delta = t.slice(st.prevLen);
          st.prevLen = t.length;
          st.prevFull = t;
          if (delta && instant && !st.bodyPaused) {
            st.buffer = '';
            try { E._spAppendContent(st, delta); } catch (_instErr) {}
            return;
          }
          if (delta) st.buffer += delta;
          if (st._rafId == null && st.buffer.length > 0) {
            st._rafId = E._SP_RAF(E._spFlush);
          }
        };
  E.finishStreamPreview = function finishStreamPreview() {
          if (!E._spHandle) return;
          const st = E._spHandle;
          E._spHandle = null;
          st._streaming = false;
          if (st._opRenderTimer) { clearTimeout(st._opRenderTimer); st._opRenderTimer = null; }
          if (st._rafId != null) { try { E._SP_CAF(st._rafId); } catch (_) {} st._rafId = null; }
          // 把剩余缓冲一次性刷完（预览即将移除，最终消息会全量渲染）
          if (st.buffer.length > 0) { try { E._spAppendContent(st, st.buffer); st.buffer = ''; } catch (_) {} }
          try {
            if (st.el && st.el.parentNode) st.el.parentNode.removeChild(st.el);
          } catch (_) {}
        };
  E.addTyping = function addTyping() {
          E.removeTyping();
          const c = E.doc.getElementById('chatMessages');
          if (!c) return;
          const div = E.doc.createElement('div');
          div.className = 'chat-msg assistant';
          div.id = 'typingInd';
          div.innerHTML = E.buildAvatarHtml('assistant') + '<div class="msg-body"><div class="bubble typing"><span>●</span><span>●</span><span>●</span> ' + (S._cwShowReasoning ? '思考中...' : '正在生成...') + '</div></div>';
          // 打字指示器不需要铅笔编辑按钮
          const typingEditBtn = div.querySelector('.msg-edit-btn');
          if (typingEditBtn) typingEditBtn.style.display = 'none';
          c.appendChild(div);
          E.scrollChat();
        };
  E.removeTyping = function removeTyping() {
          const t = E.doc.getElementById('typingInd');
          if (t) t.remove();
        };
  E._chatNearBottom = function _chatNearBottom(c) {
          try { return (c.scrollHeight - c.scrollTop - c.clientHeight) < 120; } catch (_) { return true; }
        };
  E._showJumpPill = function _showJumpPill(on) {
          const p = E.doc.getElementById('jumpLatestBtn');
          if (p) p.classList.toggle('show', !!on);
        };
  E.scrollChat = function scrollChat(force) {
          const c = E.doc.getElementById('chatMessages');
          if (!c) return;
          if (!force && !E._chatStick) { E._showJumpPill(true); return; }
          E._chatStick = true;
          requestAnimationFrame(function() {
            const _scrollReduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
            try { c.scrollTo({ top: c.scrollHeight, behavior: _scrollReduced ? 'auto' : 'smooth' }); }
            catch (_sc) { c.scrollTop = c.scrollHeight; }
            E._showJumpPill(false);
          });
        };

        // ===== 消息 section 分区渲染（参考专家工作区设计）=====


        E.escAttr = function escAttr(s) {
          if (!s) return '';
          // ★修复#18：补 ' → &#39;（统一 5 字符转义，与 escHtml 一致）
          return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/'/g, '&#39;');
        };

        // ============================================================================
        // SECTION 10 聊天消息发送 + AI 写卡流程主循环（callAIChat）
        // ============================================================================

        // ============================================================================
        // ========== Agent自主执行循环（Agent Loop · 真·Agent核心） ==========
        // 流程：AI输出 <agent_plan> 计划块 → 写卡器解析 → 自动循环执行每一步
        //（每步=一次完整AI调用+操作块/HTML自动应用）→ 全部完成汇报，用户可随时停止
        // 控制标记（AI在每步回复末尾输出）：<agent:next> 还有后续步骤 / <agent:done> 全部完成 / <agent:skip> 本步跳过
        // ============================================================================
        // 注：计划块解析 parseAgentPlan / 步数上限 AGENT_LOOP_MAX_STEPS 已提升至 IIFE 顶层（parseAgentPlan 无闭包依赖）

        // ===== 构造Agent执行指令（agentLoop每步传入buildPrompt第4参数）=====
        // ReAct核心：注入上一步执行结果观察 + 决策规则（修正失败→继续/重规划），让AI基于反馈动态决策
        E.buildAgentDirective = function buildAgentDirective(stepIdx) {
          if (!E.agentPlan || !E.agentPlan.steps[stepIdx]) return null;
          let planText = '用户总目标：' + E.agentPlan.goal + '\n执行计划（✅已完成 / ▫️待执行）：\n';
          E.agentPlan.steps.forEach(function(s, i) {
            planText += (s.done ? '✅' : '▫️') + ' 第' + (i + 1) + '步：' + s.desc + '\n';
          });
          let d = '';
          d += '你正在按上述计划自主创作（ReAct模式：思考→行动→观察→决策），无需用户参与。\n';
          d += planText + '\n';
          // ★★ v197 harness goal 状态机（#7）：持久目标阶段注入——active 目标在场时每轮提醒，防跑偏/防死磕
          try {
            const _goalView = _hGoalView();
            if (_goalView.goal) {
              const _g = _goalView.goal;
              d += '🎯【当前持久目标】「' + String(_g.objective).slice(0, 60) + '」｜阶段：' + _g.phase +
                '｜已执行轮数：' + _g.roundsStarted + (_g.maxGoalRounds ? '/' + _g.maxGoalRounds : '') +
                (_g.phase === 'blocked' && _g.blockedReason ? '｜⛔阻塞：' + _g.blockedReason.code + '(' + _g.blockedReason.message + ')' : '') +
                '\n  · 你的每一步都必须服务于达成该目标；若计划与目标冲突，优先重规划计划而非偏离目标。\n' +
                '  · 目标管理工具（deepseek-harness goal 同款）：`::: upsert goal:x` + `_action: get_goal`（查看）/`create_goal`+`_objective: 目标`（创建）/`update_goal`+`_update: complete|pause|resume|edit|block|clear`（管理）。\n' +
                (_g.maxGoalRounds && _g.roundsStarted >= _g.maxGoalRounds
                  ? '  · ⚠️【目标轮数达上限】已执行 ' + _g.roundsStarted + '/' + _g.maxGoalRounds + ' 轮——若仍未完成，请重新评估：用 update_goal 提升上限、edit 缩小目标，或输出 <agent:done>/<agent:skip> 收尾。\n'
                  : '');
            }
          } catch (_) {}
          // —— ★v193 执行账本（最近3步的产物/验证结果——比逐字历史更省token且更聚焦）——
          //   ★v317：账本不再注入思考摘要（think 字段停写，思考走模型原生 reasoning 通道）
          if (E.agentLedger && E.agentLedger.length > 0) {
            d += '【最近执行账本（最新在下；⚠️=有质量提示，✅=验证通过）】\n';
            E.agentLedger.slice(-3).forEach(function(L) {
              d += '· 第' + (L.step || '?') + '步 ' + (L.verified ? '✅' : '⚠️') +
                ' → ' + String(L.res || '').slice(0, 80) + '\n';
            });
            d += '\n';
          }
          // —— 上轮观察注入（本步可能因此被重试：上轮产出为空时写卡器不会标记完成）——
          // ★v192 回执化：只注入失败/回滚/警告明细（成功明细对话历史 execnotes 块里已有，不重复注入）
          if (E.agentLastObservation && E.agentLastObservation.trim()) {
            d += '【上一轮执行结果·需修正项（成功明细见对话历史，勿重复已成功改动）】\n' + E.agentLastObservation + '\n\n';
          }
          d += '▶【当前任务】';
          // ★实测升级（微批执行）：连续同类小步骤合并为一次回复——解决"一条一条输出"碎片化
          //   （拆分保证每步可独立验证，批量让一次回复产出多条，消息数与AI调用次数双降）
          const _batchIdxs = (Array.isArray(arguments[1]) && arguments[1].length) ? arguments[1] : [stepIdx];
          if (_batchIdxs.length > 1) {
            d += '本次回复**一次性**完成以下 ' + _batchIdxs.length + ' 步（依次输出每步的操作块，一个回复内全部给完，禁止只做第一条）：\n';
            _batchIdxs.forEach(function(bi, i) {
              d += '  ' + (i + 1) + '. 第' + (bi + 1) + '步：「' + (E.agentPlan.steps[bi] ? E.agentPlan.steps[bi].desc : '') + '」\n';
            });
            d += '\n';
          } else {
            d += '执行第' + (stepIdx + 1) + '步：「' + E.agentPlan.steps[stepIdx].desc + '」\n\n';
          }
          // ★实测修复（重做风暴）：同一小步打回 ≥2 次时升级指令——明确要求换方法而非复读（实测 AI 连写 6 遍
          //   first_mes，因为打回话术始终相同）；≥3 次由 agentLoop 自动跳过转人工，不无限烧
          const _rt = (E.agentPlan.steps[stepIdx] && E.agentPlan.steps[stepIdx]._retries) || 0;
          if (_rt >= 2) {
            d += '⚠️【重试升级】本步已重试 ' + _rt + ' 次仍未通过验证——**禁止重复上一轮的输出方式**。\n' +
              '请逐字比对【上一轮执行结果·需修正项】与本步要求，找出"你产出的形式"与"门禁要求的形式"的差异后再换一种做法：\n' +
              '· 门禁要世界书条目 → 用 `::: upsert <自定义条目>名称`；要顶层字段 → 用 `::: set 字段名`\n' +
              '· 锚点/行号不命中 → 先 `_action: read` 看真实原文再改\n' +
              '· 若你判断本步要求与用户需求矛盾，输出 <agent:skip> 并说明原因\n\n';
          }
          // ★v317：删除 v193 轻思考【本步思考】指令——思考不再由提示词要求产生，
          //   只消费模型原生 reasoning 通道（与 deepseek-harness 一致）。
          // ★v193 产出预算（按步骤类型给预期规模，防"20字条目也算完成"的粗制滥造）
          const _sd = String(E.agentPlan.steps[stepIdx].desc || '');
          if (/数据库|档案库|记录库|CRUD/i.test(_sd)) {
            d += '📏 本步产物要求：数据库三件套必须同时交付——完整数据库脚本/前端 + 记录协议世界书条目 + 隐藏标记正则；不强制 MVU/EJS，合并策略按用户要求\n';
          } else if (/状态栏|界面|面板|美化|HTML/i.test(_sd)) {
            d += '📏 本步产物要求：完整HTML文档（<!DOCTYPE>起、id↔选择器一致、无TODO/占位符）\n';
          } else if (/脚本|功能|监听|控制器|处理器/.test(_sd) && !/状态栏|界面/.test(_sd)) {
            d += '📏 本步产物要求：完整可运行代码（核心逻辑齐备、无TODO/占位/半截函数）\n';
          } else if (/initvar|初始变量|变量/i.test(_sd)) {
            d += '📏 本步产物要求：InitVar 覆盖该步计划的全部角色/维度（YAML结构完整、初始值具体）\n';
          } else if (/开场白|first_mes|greeting|问候/i.test(_sd)) {
            // ★v194.3：实测 AI 把开场白正文裸输出（叙事散文不带操作块）→ 不会写入卡片 → 判"无产出"打回
            d += '📏 本步产物要求：开场白正文**完整写进 `::: set first_mes` 操作块**（备选开场白逐条 `::: set alternate_greetings`），禁止裸输出叙事正文——裸正文不会写入卡片\n';
            d += '📏 开场白防截断：备选开场白每条控制在300-500字、多条之间用单独一行 `---分割---` 分隔，`::: set alternate_greetings` 块尾必须单独一行 `:::` 闭合；开场白正文不要手写 `<StatusPlaceHolderImpl/>` 占位标签（保存时自动追加），`{{宏}}` 必须成对闭合，避免单轮输出过长被截断后反复自动续写。\n';
          } else {
            d += '📏 本步产物要求：条目正文充分展开（每条≥100字、多维度「维度：内容」结构化，禁止占位符/一句话糊弄）\n';
          }
          d += '\n';
          d += '决策规则（先检查观察，再行动）：\n' +
            '1. 若上轮观察中有失败（❌/⚠️标记）：本轮**优先修正**失败项——删除未命中就改用上轮提示的精确comment重删；HTML未识别就按对应模板重新输出完整代码块。修正成功后再执行当前任务。\n' +
            '2. 若你判断当前计划已与实际不符（依赖缺失/顺序不对/内容已存在/目标已变）：直接输出一个新的 <agent_plan> 计划块替换剩余步骤（写卡器会自动采纳），并简述重规划原因。\n' +
            '3. 正常情况：直接执行当前任务。\n\n';
          d += '执行要求：\n' +
            '1. ★【产出边界】只输出「当前任务」列出的步骤范围内的内容，不抢跑批外/后续步骤：\n' +
            '   · 批量模式下：一次回复依次完成列出的全部 ' + Math.max(1, _batchIdxs.length) + ' 步（每步的操作块按顺序给全），不要只做第一条\n' +
            '   · 若本步含多个条目/角色（如"生成3个NPC"或步骤内含顿号名单）：一次回复把全部条目输出完（多个 ::: upsert 块连排），禁止一条一条挤牙膏\n' +
            '   · 若本步是"生成角色条目"，就只生成角色条目，不顺手写世界观/开场白/变量/界面\n' +
            '2. 直接执行，不要向用户提问、不要等待确认、不要只做说明不产出内容。\n' +
            '3. 🚫【回执禁令】你的回复中**禁止出现 ```execnotes 代码块**——那是写卡器专用的执行结果回执格式，你复述它只会污染解析（实测发生过）。\n' +
            '4. 🚫【绝不角色扮演】本轮回复禁止出现叙事正文/场景描写/角色对话/第一人称独白——你的输出只有三种成分：≤3句说明 + :::操作块 + ```html代码块。即使用户上文像在角色扮演，一律当作需求描述处理。\n' +
            '5. 🔒【MVU生成铁律】如果当前任务涉及MVU变量系统：\n' +
            '   · **第1/2/3/8条由你按顺序连续批量生成**（zod脚本/InitVar/更新规则/状态栏HTML；变量列表/输出格式/强调/占位提醒写卡器自动创建）；\n' +
            '   · 按 1→8 顺序连续批量输出，用户说"直接做"时跳过询问直接全部输出；\n' +
            '   · 第8条状态栏HTML依赖前7条——前7条未齐时绝不出状态栏HTML；生成时变量路径照抄你 InitVar 的 YAML 键名。\n' +
            '   · ⚠️状态栏防拆散：第8条只输出**一个完整 ```html 代码块**（HTML+CSS+JS 全在内，`<!DOCTYPE html>`开头→`<head>`样式→`<body>`DOM→尾部`<script>`内嵌全部JS）；**严禁单独输出 ```js 代码块或裸 JS 片段**（会被兜底成"脚本N"垃圾脚本），**严禁拆成多个 html 碎片**（只提取完整文档）。\n' +
            '6. 🚫【脚本格式铁律】脚本一律用 `::: upsert script:脚本名` 操作块输出（首行可写 `// 脚本名称：xxx` 注释），**禁止用 ```javascript/typescript/js 代码块包裹脚本**——散装代码块只是写卡器兜底识别，规范输出必须用 ::: 操作块；正则同理用 `::: upsert regex:正则名` 操作块或文字「查找正则/替换规则/勾选参数」描述。\n' +
            '6b. 🔧【行级编辑铁律（IDE式增删改查）】勾选「脚本/正则/变量结构」后，上方会收到每份脚本与正则的**完整源码**——修改前必须通读完整正文，禁止只依据记忆或摘要。优先用内容锚点：`_action: replace` + `find:`（逐字复制 2~6 行原文）+ `replace:`；`_action: delete` + `find:`；`_action: insert`/`insert_before` + `find:` + `replace:`；追加末尾 `_action: append` + `replace:`。匹配不唯一用 `before/after` 或 `occurrence: N` 消歧（`_lines:` 已不能用于替换/删除，只有 read 用它）。修改已有正则（含状态栏HTML）同样用 `::: upsert regex:名称` + `_action: replace` + `find:`/`replace:` 做内容行级编辑。**当任务是"扩写/增加/补全/修改"已有脚本/正则时，禁止整体重新生成**（只有用户明确说"重写/重构"或改动面覆盖大半脚本时才允许整体覆盖）。编辑生效后必须核对执行结果里的编辑回显（命中位置+原文摘录），🚨语法体检报出的问题下一轮优先修复。\n' +
            '7. 完成后在回复末尾单独一行输出控制标记：\n' +
            '   <agent:done> ——当前是计划的最后一步（或本步完成后目标已达成）\n' +
            '   <agent:next> ——后面还有待执行步骤\n' +
            '   <agent:skip> ——本步因信息不足/依赖缺失确实无法执行，说明原因后跳过\n' +
            '写卡器执行你的操作后会把【执行结果】附在你消息尾部，并在下一轮作为观察反馈给你。\n';
          return d;
        };


        // ===== Agent主循环：自动逐步执行计划直到完成/停止/超限 =====
        // ===== 状态距离：0=目标达成，100=空卡；仅用于检测"是否还在推进" =====
        E._computeStateDistance = function _computeStateDistance(cd) {
          let score = 0;
          if (cd.name) score += 10;
          const descLen = String(cd.description || '').length;
          if (descLen >= 400) score += 20;
          else if (descLen >= 200) score += 15;
          else if (descLen >= 100) score += 8;
          if (cd.first_mes) score += 10;
          const entries = (cd.character_book && cd.character_book.entries) || [];
          // 对数式饱和：条目越多新增一条的边际距离越小，避免 10 条后恒等于 0 触发假停滞
          score += 30 * (1 - 1 / (1 + entries.length / 3));
          try {
            const chk = checkMvu8Entries(cd);
            score += (chk.doneCount + (chk.has8 ? 1 : 0)) * 1;   // ★修复#8：MVU 权重 3→1（避免暂停在 MVU 中途时状态距离不敏感而提前判"停滞"）
          } catch (_) {}
          const rx = (cd.extensions && cd.extensions.regex_scripts) || [];
          score += Math.min(rx.filter(function(r) {
            return r && String(r.scriptName || '').indexOf('[界面]') === 0;
          }).length * 5, 15);
          return Math.max(0, 100 - score);
        };


        // ★ 新增：Agent 计划执行完成后的总结报告（完成情况 + 后续建议，Markdown格式）
        // ===== 智能建议生成：基于角色卡内容的类别分析，给出针对性下一步建议 =====
        E._buildSmartAdvice = function _buildSmartAdvice() {
          const entries = (S.cardData.character_book && S.cardData.character_book.entries) || [];
          const nonMvu = entries.filter(function(e) { return !isMVUEntry((e && e.comment) || '', (e && e.content) || ''); });
          const descLen = String(S.cardData.description || '').length;
          const firstLen = String(S.cardData.first_mes || '').length;
          const altCount = (S.cardData.alternate_greetings || []).filter(function(g){ return typeof g === 'string' && g.trim(); }).length;
          let chk = { doneCount: 0, all7Done: false, has8: false };
          try { chk = checkMvu8Entries(S.cardData); } catch (_) {}
          const mvuDone = chk.doneCount + (chk.has8 ? 1 : 0);
          const rx = (S.cardData.extensions && S.cardData.extensions.regex_scripts) || [];
          const feB = rx.filter(function(r){ return r && (r.id === 'frontend-beautify' || String(r.scriptName||'').indexOf('[界面]正文美化') >= 0); }).length;
          const feS = rx.filter(function(r){ return r && String(r.id||'').indexOf('frontend-structured-') === 0; }).length;

          // ---- 世界书条目类别识别（从 comment + content 前 150 字；★松绑4.3：每类 2-4 个最典型词）----
          const _catPatterns = {
            '角色': /人物|角色|NPC/i,
            '势力': /势力|组织|门派|家族/i,
            '地点': /地点|地图|城市|秘境/i,
            '规则': /规则|体系|等级|禁忌/i,
            '物品': /物品|道具|装备|法宝/i,
            '技能': /技能|能力|法术|功法/i,
            '事件': /事件|剧情|任务|主线/i,
            '关系': /关系|羁绊|好感/i,
          };
          const _catCount = {};
          Object.keys(_catPatterns).forEach(function(k) { _catCount[k] = 0; });
          nonMvu.forEach(function(e) {
            const txt = String(e.comment || '') + ' ' + String(e.content || '').slice(0, 150);
            Object.keys(_catPatterns).forEach(function(k) {
              if (_catPatterns[k].test(txt)) _catCount[k]++;
            });
          });

          const advice = [];

          // ---- 角色卡主体 ----
          if (descLen === 0) advice.push('- **还没写世界观** → 说"生成世界观总纲"');
          else if (descLen < 300) advice.push('- 世界观描述偏短（' + descLen + ' 字）→ 说"扩写世界观，补充历史/地理/势力"');
          if (firstLen === 0) advice.push('- **还没写开场白** → 说"生成开场白"');
          else if (altCount === 0) advice.push('- 只有一条开场白 → 说"再来一条备选开场白（换个场景或时间）"');

          // ---- 世界书条目类别缺口分析 ----
          if (nonMvu.length === 0) {
            advice.push('- **还没有世界书条目** → 说"先做世界观规则条目"或"加个主角条目"');
          } else {
            if (_catCount.角色 === 0) advice.push('- **缺少角色条目** → 说"加主角/配角/反派条目"');
            if (_catCount.势力 === 0 && nonMvu.length >= 2) advice.push('- 缺少势力/组织 → 说"加几个势力或组织（宗门/家族/阵营）"');
            if (_catCount.地点 === 0 && nonMvu.length >= 3) advice.push('- 缺少地点/地图 → 说"加几个关键地点（城市/秘境/学院）"');
            if (_catCount.规则 === 0 && nonMvu.length >= 3) advice.push('- 缺少世界观规则 → 说"加规则条目（等级体系/禁忌/机制）"');
            if (_catCount.物品 === 0 && _catCount.技能 === 0 && nonMvu.length >= 4) advice.push('- 缺少物品/技能 → 说"加装备/法宝/技能条目"');
            if (_catCount.事件 === 0 && nonMvu.length >= 4) advice.push('- 缺少事件/剧情 → 说"加主线任务或悬念事件"');
            if (advice.length === 0 && nonMvu.length < 4) advice.push('- 条目偏少（' + nonMvu.length + ' 条）→ 说"再丰富几个角色或地点条目"');
          }

          // ---- MVU 变量系统 ----
          if (mvuDone > 0 && !chk.all7Done) advice.push('- **MVU 前 7 条没齐** → 说"继续 MVU"补齐（缺 ' + (7 - chk.doneCount) + ' 条）');
          if (chk.all7Done && !chk.has8) advice.push('- MVU 差最后一步 → 说"生成状态栏"补上第 8 条');
          if (mvuDone === 0 && nonMvu.length >= 4) advice.push('- 还没做 MVU 变量系统 → 说"设计 MVU 变量系统"（追踪好感度/金钱/状态等）');

          // ---- 前端界面 ----
          if (feB === 0 && feS === 0 && nonMvu.length >= 3) advice.push('- 还没做前端界面 → 说"做个正文美化"或"做个任务面板"');

          // ---- 兜底 ----
          if (advice.length === 0) advice.push('- 卡片已经比较完整 → 点「生成并写入酒馆」装进酒馆试试，或说"检查一下还缺什么"');

          return advice;
        };
  E._buildAgentCompletionSummary = function _buildAgentCompletionSummary(goal) {
          const entries = (S.cardData.character_book && S.cardData.character_book.entries) || [];
          const nonMvu = entries.filter(function(e) { return !isMVUEntry((e && e.comment) || '', (e && e.content) || ''); });
          const constN  = nonMvu.filter(function(e) { return e.constant; }).length;
          const trigN   = nonMvu.length - constN;
          const descLen = String(S.cardData.description || '').length;
          const firstLen= String(S.cardData.first_mes || '').length;
          let chk = { doneCount: 0, all7Done: false, has8: false, missing: [] };
          try { chk = checkMvu8Entries(S.cardData); } catch (_) {}
          const mvuDone = chk.doneCount + (chk.has8 ? 1 : 0);
          const rx = (S.cardData.extensions && S.cardData.extensions.regex_scripts) || [];
          const feB = rx.filter(function(r) { return r && (r.id === 'frontend-beautify' || String(r.scriptName || '').indexOf('[界面]正文美化') >= 0); }).length;
          const feS = rx.filter(function(r) { return r && String(r.id || '').indexOf('frontend-structured-') === 0; }).length;

          const L = [];
          L.push('## ✅ Agent 执行完成');
          if (goal) L.push('> 目标：' + goal);
          L.push('');
          L.push('### 📦 完成情况');
          L.push('- 角色卡名称：' + (S.cardData.name ? '「' + S.cardData.name + '」' : '*（未命名）*'));
          L.push('- 世界观描述：**' + descLen + ' 字**' + (descLen === 0 ? ' ⚠️ 还没写' : (descLen < 200 ? '（偏短）' : '')));
          L.push('- 开场白：**' + firstLen + ' 字**' + (firstLen === 0 ? ' ⚠️ 还没写' : ''));
          L.push('- 世界书条目：**' + nonMvu.length + ' 条**（常驻 ' + constN + ' / 触发 ' + trigN + '）');
          if (mvuDone > 0) L.push('- MVU 变量系统：**' + mvuDone + '/8**' + (chk.all7Done ? '' : '（缺 ' + (7 - chk.doneCount) + ' 条工作流）'));
          if (feB > 0 || feS > 0) L.push('- 前端界面：' + (feB > 0 ? '正文美化 ×' + feB : '') + (feS > 0 ? (feB > 0 ? ' · ' : '') + '数据面板 ×' + feS : ''));
          L.push('');
          L.push('### 💡 建议下一步');
          L.push(E._buildSmartAdvice().join('\n'));
          L.push('');
          L.push('### 🎬 常用操作');
          L.push('- 单条重做：「重做 XX 条目」或「重做第 N 步」');
          L.push('- 一键写入：「生成并写入酒馆」');
          L.push('- 继续打磨：直接说你想要改的地方');
          return L.join('\n');
        };


        // ★ 新增：自由对话轮次结束后的轻量完成小结（非 Agent 循环场景）
        E._buildLightweightCompletionSummary = function _buildLightweightCompletionSummary() {
          const entries = (S.cardData.character_book && S.cardData.character_book.entries) || [];
          const nonMvu = entries.filter(function(e) { return !isMVUEntry((e && e.comment) || '', (e && e.content) || ''); });
          const descLen = String(S.cardData.description || '').length;
          const firstLen = String(S.cardData.first_mes || '').length;
          const altCount = (S.cardData.alternate_greetings || []).filter(function(g){ return typeof g==='string' && g.trim(); }).length;
          let chk = { doneCount: 0, all7Done: false, has8: false, missing: [] };
          try { chk = checkMvu8Entries(S.cardData); } catch (_) {}
          const mvuDone = chk.doneCount + (chk.has8 ? 1 : 0);
          const rx = (S.cardData.extensions && S.cardData.extensions.regex_scripts) || [];
          const feB = rx.filter(function(r){ return r && (r.id === 'frontend-beautify' || String(r.scriptName||'').indexOf('[界面]正文美化') >= 0); }).length;
          const feS = rx.filter(function(r){ return r && String(r.id||'').indexOf('frontend-structured-') === 0; }).length;

          const L = [];
          L.push('---');
          L.push('### ✅ 本次完成情况');
          if (nonMvu.length > 0) L.push('- 世界书条目：**' + nonMvu.length + ' 条**');
          if (descLen > 0) L.push('- 世界观描述：**' + descLen + ' 字**' + (descLen < 200 ? '（有点短，建议写更细）' : ''));
          if (firstLen > 0) L.push('- 开场白：**' + firstLen + ' 字**' + (altCount > 0 ? ' + 备选 ' + altCount + ' 条' : ''));
          if (mvuDone > 0) L.push('- MVU 变量系统：**' + mvuDone + '/8**');
          if (feB > 0 || feS > 0) L.push('- 前端界面：' + (feB > 0 ? '正文美化×' + feB : '') + (feS > 0 ? ' 数据面板×' + feS : ''));

          L.push('');
          L.push('### 💡 下一步可以做');
          L.push(E._buildSmartAdvice().join('\n'));
          L.push('');
          L.push('> 有什么想改的直接说，比如"主角性格再强势一点"、"开场白换个场景"。');
          return L.join('\n');
        };
  E.agentLoop = async function agentLoop() {
          if (E.agentLoopActive) return;
          if (!E.agentPlan) return;
          const pending = E.agentPlan.steps.filter(function(s) { return !s.done; }).length;
          if (pending <= 0) {
            _ctxMarkEndPending();
            E.addAssistantMsg(E._buildAgentCompletionSummary(E.agentPlan.goal));
            E.agentPlan = null;
            E.saveToStorage();
            E.updateQuickActions();
            E.updateCtxBar();
            return;
          }
          E.setAgentLoop(true);
          E.agentConsecutiveFailures = 0;
          // ★v194.4 Agent产物高亮：循环起点条目签名快照（comment→内容签名），结束时 diff 出本次新增/修改
          E.agentHighlight = {};
          try {
            E._agentLoopStartSig = new Map();
            (((S.cardData.character_book || {}).entries) || []).forEach(function(e) {
              if (e && e.comment != null) E._agentLoopStartSig.set(String(e.comment), E._contentSig(e.content));
            });
          } catch (_hlE) { E._agentLoopStartSig = null; }
          // ===== ★v193 门禁停滞检测状态（依据=账本 verified 连续 false，阈值 2——取代 v191 状态距离检测）=====
          let _stagnantCount = 0;
          const STAGNANT_THRESHOLD = 2;
          try {
            while (E.agentLoopActive && E.agentPlan) {
              const idx = E.agentPlan.steps.findIndex(function(s, i, arr) {
                if (s.done) return false;
                // 依赖未满足的步骤跳过
                if (s.dependsOn && s.dependsOn.length > 0) {
                  const allDepsDone = s.dependsOn.every(function(di) {
                    return arr[di] && arr[di].done;
                  });
                  if (!allDepsDone) return false;
                }
                return true;
              });
              if (idx < 0) {
                const _blocked = E.agentPlan.steps.filter(function(s){ return !s.done; }).length;
                if (_blocked > 0) {
                  _ctxMarkEndPending();
          _ctxMarkEndPending();
          E.addAssistantMsg('⚠️ 检测到 ' + _blocked + ' 个步骤因依赖未满足被阻塞（可能依赖成环）。已停止循环，请检查计划。');
                  E.setAgentLoop(false);
                  break;
                }
                _ctxMarkEndPending();
                E.addAssistantMsg(E._buildAgentCompletionSummary(E.agentPlan.goal));
                E.agentPlan = null;
                break;
              }
              // 防失控：动态步数上限（按计划长度取 min(50, max(12, steps*4))）
              const _stepLimit = _computeStepLimit(E.agentPlan);
              if ((E.agentPlan.stepRuns || 0) >= _stepLimit) {
                _ctxMarkEndPending();
          _ctxMarkEndPending();
          E.addAssistantMsg('⚠️ Agent已连续执行 ' + _stepLimit + ' 步（计划 ' + E.agentPlan.steps.length + ' 步的4倍）达到上限，循环已停止。\n剩余未完成步骤可点「继续执行计划」或对话继续。');
                break;
              }
              E.agentPlan.stepRuns = (E.agentPlan.stepRuns || 0) + 1;
              E.saveToStorage();
              E.updateCtxBar();
              E.updateQuickActions();
              // ★实测升级（微批收集）：从 idx 起收集连续 pending 同类步骤（≤3）合并为一次 AI 调用——
              //   解决"一条一条输出"：拆分保证每步可独立验证（names/count 断言），批量让一次回复产出多条。
              //   规则：①同类（条目/脚本/HTML/变量/开场白/其他 六类）②依赖已满足 ③批内互不依赖 ④重试轮不批（带失败观察只做当前步）
              const _stepKind = function(dd) {
                const t = String(dd || '');
                if (/initvar|初始变量|变量设计|变量系统/i.test(t)) return 'var';
                if (/状态栏|界面|面板|美化|HTML/i.test(t)) return 'html';
                if (/脚本|功能|监听|控制器|处理器/.test(t) && !/状态栏|界面|面板|美化/.test(t)) return 'script';
                if (/开场白|first_mes|greeting|问候/i.test(t)) return 'greet';
                if (/条目|角色|NPC|设定|人物|地点|势力|事件|世界书|世界观/.test(t)) return 'entry';
                return 'other';
              };
              const _batchIdxs = [idx];
              const _kind0 = _stepKind(E.agentPlan.steps[idx].desc);
              const _isRetrying = !!((E.agentPlan.steps[idx]._retries || 0) > 0);
              if (!_isRetrying) {
                for (let bi = idx + 1; bi < E.agentPlan.steps.length && _batchIdxs.length < 3; bi++) {
                  const bs = E.agentPlan.steps[bi];
                  if (!bs || bs.done) break;                       // 只批连续 pending（中断即停）
                  if (_stepKind(bs.desc) !== _kind0) break;         // 跨资产类型不合并
                  if (bs._retries) break;                           // 有失败历史的步不批（单独处理）
                  // ★复查修复（依赖全量检查）：任何未完成的依赖（不限 di>=idx）都阻止入批——
                  //   旧版只查批内依赖，漏掉"指向批前 pending 步骤"的跨指依赖 → 依赖未满足就并入批乱序执行
                  if (bs.dependsOn && bs.dependsOn.some(function(di) { return !E.agentPlan.steps[di] || !E.agentPlan.steps[di].done; })) break;
                  _batchIdxs.push(bi);
                }
              }
              const stepDesc = String(E.agentPlan.steps[idx].desc || '').slice(0, 50) + (_batchIdxs.length > 1 ? '（+' + (_batchIdxs.length - 1) + '步合并执行）' : '');
              E.pushWorkToast('Agent执行 ' + (idx + 1) + '/' + E.agentPlan.steps.length + '：' + stepDesc, 'working');
              // 执行（callAIChat内含完整应用链路：操作块/JSON/状态栏/前端HTML自动提取保存）
              const r = await E.callAIChat({ agentStep: true, stepIdx: idx, batchIdxs: _batchIdxs });
              // ReAct：保存本步执行结果观察，作为下一步任务指令的反馈
              // ★v192 回执化：优先存失败回执（精简）；成功明细历史 execnotes 块已有，不重复注入
              if (r && (r.observationFailures || r.observation)) {
                E.agentLastObservation = r.observationFailures || r.observation;
              }
              // ⚠️并发让位：用户在循环间隙插话（isGenerating=true导致本步被跳过）→ 短暂等待让用户那轮完成，
              //    等待期间本步未实际执行（补偿stepRuns后continue重试，不计失败）；超时仍占用则暂停循环让位
              if (r === null && E.isGenerating) {
                for (let w = 0; w < 3 && E.isGenerating; w++) {
                  await new Promise(function(res) { setTimeout(res, 2000); });
                  if (!E.agentLoopActive) break;
                }
                if (!E.agentLoopActive) break;
                if (E.isGenerating) {
                  E.addAssistantMsg('💬 检测到对话正被用户消息占用，Agent循环已暂停让位——\n剩余步骤可稍后点「继续执行计划」恢复执行。');
                  break;
                }
                E.agentPlan.stepRuns = Math.max(0, (E.agentPlan.stepRuns || 1) - 1); // 补偿：本步未实际执行
                continue;
              }
              // 用户中途停止
              if (!E.agentLoopActive) {
                showToast('⏹ Agent已停止（当前步骤成果已保留，剩余' + E.agentPlan.steps.filter(function(s) { return !s.done; }).length + '步可点「继续执行计划」）', 'info', 6000);
                break;
              }
              // ★v216 修复：AI 调用失败（超时/网络/模型未连接）立即停止循环——
              //   callAIChat catch 块返回 control:'stop'，避免继续下一步弹连续错误气泡。
              if (r && r.control === 'stop') {
                E.addAssistantMsg('⚠️ Agent因AI调用失败已停止（' + String(r.observation || '未知错误') + '）。\n请检查模型连接后点「继续执行计划」恢复，或对话说明需求让我重新开始。');
                E.setAgentLoop(false);
                break;
              }
              // 重试信号：本步无产出或未过门禁 → 循环回到同一步，带失败观察重试
              // ★复查修复：区分两种 retry——verifyMissing 非空 = 内容已落盘但没过质量门禁（≠空产出，
              //   不能计入"连续两步没有产出"的误杀计数，否则两次门禁不过循环就被带错误提示杀掉）
              const _verifyRetry = !!(r && r.control === 'retry' && r.verifyMissing && r.verifyMissing.length);
              if (r && r.control === 'retry') {
                // ★实测修复（重做风暴）：重试计数 + 3 次上限——实测同一小步被打回 6 次（AI 复读 first_mes），
                //   旧逻辑 retry 不进任何停滞统计（停滞只统计 next+软失败），也无每步上限 → 无限烧。
                //   现在：≥2 次触发指令升级（见 buildAgentDirective），≥3 次自动跳过该步转人工，绝不无限重试。
                // ★复查修复（微批计数错位）：计数必须加在 r.retryStepIdx（批内真正失败的步骤）上——
                //   旧版固定加 steps[idx]（批首步），批内非首步失败时首步已 done、失败步计数恒 0
                //   → 升级指令/3次上限对它完全失效（重做风暴在微批场景回归）
                const _rtIdx = (r && typeof r.retryStepIdx === 'number' && E.agentPlan.steps[r.retryStepIdx] && !E.agentPlan.steps[r.retryStepIdx].done) ? r.retryStepIdx : idx;
                const _rtStep = E.agentPlan.steps[_rtIdx];
                if (_rtStep) _rtStep._retries = (_rtStep._retries || 0) + 1;
                if (_rtStep && _rtStep._retries >= 3) {
                  _rtStep.done = true;
                  _rtStep.skipped = true;
                  E.addAssistantMsg('⚠️ 第' + (_rtIdx + 1) + '步「' + String(_rtStep.desc || '').slice(0, 40) + '」连续 3 次未通过验证，已自动跳过（其余步骤继续）。\n' +
                    '可能原因：步骤描述与期望产物形式不匹配。可在对话中说明这一步的具体要求（要条目还是要字段/脚本），我会单独重做。');
                  try {
                    E.agentLedger.push({ step: _rtIdx + 1, think: '', act: String(_rtStep.desc || '').slice(0, 50), res: '⛔ 3次未过门禁→自动跳过转人工', verified: false });
                    if (E.agentLedger.length > 30) E.agentLedger = E.agentLedger.slice(-30);
                  } catch (_) {}
                  E.saveToStorage();
                  showToast('⛔ 第' + (_rtIdx + 1) + '步连续3次未过验证，已跳过', 'warning', 6000);
                  continue;   // 跳到下一步（不进入下方 retry 分支的常规处理）
                }
                showToast(_verifyRetry ? '⚠️ 本步产出未通过质量门禁，Agent将带修正项重做' : '⚠️ 本步未产出有效内容，Agent将结合执行结果重试', 'warning', 5000);
                try { UserProfile.recordAgentStepRetry(_rtIdx); } catch (_) {}
              }
              // ★v193 账本追加：每步一条（思考/产物/验证结果）——下一步注入最近3条，重开可续
              try {
                const _lgVerified = !!(r && r.verified !== false && r.control !== 'retry');
                let _lgRes = '';
                if (r && r.control === 'retry') _lgRes = '未过门禁→重试' + ((r.verifyMissing && r.verifyMissing.length) ? '（' + r.verifyMissing.join('；').slice(0, 60) + '）' : '');
                else if (r && r.verified === false) _lgRes = '⚠️' + String(((r.verifyMissing || []).concat(r.warns || [])).join('；')).slice(0, 70);
                else _lgRes = (r && r.actionSummary) ? String(r.actionSummary).slice(0, 70) : '完成';
                E.agentLedger.push({ step: idx + 1, think: (r && r.think) || '', act: (r && r.actionSummary) || '', res: _lgRes, verified: _lgVerified });
                if (E.agentLedger.length > 30) E.agentLedger = E.agentLedger.slice(-30);
                E.saveToStorage();
              } catch (_lgErr) { logWarn('ledger', _lgErr); }
              // 产出检测（防AI空转；skip是显式跳过不算失败；★门禁重试=已产出，只走停滞检测不进误杀计数）
              if (r && (r.produced || r.control === 'skip' || r.control === 'replan' || _verifyRetry)) {
                E.agentConsecutiveFailures = 0;
              } else {
                E.agentConsecutiveFailures++;
                if (E.agentConsecutiveFailures >= 2) {
                  E.addAssistantMsg('⚠️ Agent连续两步没有产出有效内容（可能AI未按协议输出操作块），循环已自动停止。\n可对话说明需求后让我继续，或点「检查」重新检查创作进度。');
                  break;
                }
              }
              // 动态重规划信号：新计划已在callAIChat中替换agentPlan，继续循环从新计划第一步执行
              if (r && r.control === 'replan') {
                showToast('🔄 Agent已重规划，从新计划第一步继续', 'info', 5000);
              }
              // ===== ★v193 门禁停滞检查（取代 v191 状态距离检测）：连续 2 步"有产出但验证不达标"→ 停止并建议重规划 =====
              //   依据从"状态距离"改为"账本 verified"——距离对内容质量不敏感（20字糊弄条目也算进展），verified 直击质量
              try {
                if (r && r.control === 'next' && r.produced && r.verified === false) {
                  _stagnantCount++;
                  if (_stagnantCount >= STAGNANT_THRESHOLD) {
                    E.addAssistantMsg('⚠️ 已连续 ' + STAGNANT_THRESHOLD + ' 步产出未通过质量验证（账本有明细），可能计划粒度或方向有问题。\n\n' +
                      '建议：\n• 点「检查」让 Agent 重新评估\n• 或对话说明具体哪里不对，我重新规划\n\n' +
                      '剩余步骤：' + E.agentPlan.steps.filter(function(s){ return !s.done; }).length + ' 步');
                    E.setAgentLoop(false);
                    break;
                  }
                } else {
                  _stagnantCount = 0;
                }
              } catch (_sd) {}
              // 完成信号
              if (r && r.control === 'done') {
                E.agentPlan.steps.forEach(function(s) { s.done = true; });
                _ctxMarkEndPending();
                E.addAssistantMsg(E._buildAgentCompletionSummary(E.agentPlan.goal));
                E.agentPlan = null;
                E.agentLedger = [];   // ★v193 计划完成，账本随之作废（与计划同生命周期）
                E.agentLastObservation = ''; // 计划完成，观察随之作废
                break;
              }
            }
          } catch (err) {
            logError('agentLoop', err);
            try {
              E.addAssistantMsg('⚠️ Agent循环异常中断：' + (err && err.message) + '\n已执行的步骤成果均已保留。');
            } catch (_e) {}
          } finally {
            E.setAgentLoop(false);
            E.agentConsecutiveFailures = 0;
            // ★v194.4 Agent产物高亮：所有退出路径（完成/停止/让位/异常）统一在这里 diff——
            //   新 comment = 🆕新增；签名变化 = ✏️修改；随后预览面板持续高亮，用户可直观看到"这次Agent做了什么"
            try {
              if (E._agentLoopStartSig) {
                let _hlNew = 0, _hlMod = 0;
                (((S.cardData.character_book || {}).entries) || []).forEach(function(e) {
                  // ★验证修复（口径对齐）：空 comment 不入高亮表——渲染端 label 对空 comment 回退为
                  //   '条目N' 兜底名，若此处收录空串键，两端键永不相等 → 该条目永远亮不起来
                  if (!e || !e.comment) return;
                  const c = String(e.comment);
                  const prevSig = E._agentLoopStartSig.get(c);
                  if (prevSig === undefined) { E.agentHighlight[c] = 'new'; _hlNew++; }
                  else if (prevSig !== E._contentSig(e.content)) { E.agentHighlight[c] = 'mod'; _hlMod++; }
                });
                E._agentLoopStartSig = null;
                if (_hlNew + _hlMod > 0) {
                  E.addAssistantMsg('🤖 **本次 Agent 产物已在预览面板高亮**：🆕 新增 ' + _hlNew + ' 条 · ✏️ 修改 ' + _hlMod + ' 条（绿色边=新增，黄色边=修改）。\n可在「世界书条目」工具条点「清除高亮」恢复普通显示。');
                }
              }
            } catch (_hlE2) { logWarn('agentHighlight', _hlE2); }
            try {
              E.saveToStorage();
              E.updateQuickActions();
              E.updateCtxBar();
              E.renderPreview();
            } catch (_e2) {}
            // ★ 修复：Agent 循环收尾不再自动触发偏好分析（只在写入酒馆/导出JSON/手动"立即分析"时触发）
          }
        };
}

export async function run(E) {
  _cwMountGlobal('__cwRequestCompaction', E._requestCompaction);
  _cwMountGlobal('__cwUndoCompactionAt', E._undoCompactionAt);


        // ===== ★v317 流式预览（deepseek-harness ReasoningRow 1:1：💭思考 + 流式摘要 + shimmer + 折叠）=====
        //   双通道模型（dsh：reasoning 块与正文块分离）：
        //     · reasoning 通道：onReasoning(text, isComplete) 数据驱动思考行——
        //       运行中 → data-state=running + 摘要=最新完成段落首行（latestCompletedParagraphFirstLine）+ TextShimmer 扫光
        //       完成   → data-state=ok + 摘要=第一行（firstLine）+ 自动折叠（点击整行展开完整内容）
        //     · 正文通道：onStream(fullText) → 增量缓冲 → rAF 打字机渲染（::: 操作块闭合即折叠）
        //   酒馆助手流式事件不透传 reasoning（STREAM_TOKEN_RECEIVED_* 仅含正文），原生思考在
        //   generate resolve 后由 callAIStream 以打字机节奏回放进 reasoning 通道——这是 dsh 原生
        //   增量在酒馆通道限制下的等价物（思考行流式摘要逐帧刷新，与 DeepSeek 页面一致）。
        //   生成结束由 callAIChat 调 finishStreamPreview 移除预览，再走完整消息渲染（思考行+正文折叠分区）。
        E._spHandle = null;


        // rAF 兼容（极少数环境无 requestAnimationFrame 时退化为 setTimeout 16ms）
        E._SP_RAF = (typeof requestAnimationFrame === 'function') ? requestAnimationFrame.bind(window) : function(cb) { return setTimeout(cb, 16); };
  E._SP_CAF = (typeof cancelAnimationFrame === 'function') ? cancelAnimationFrame.bind(window) : clearTimeout;


        // ★v227 智能滚动跟随：用户在往上读的时候不再被强行拉回底部
        E._chatStick = true;
  E.lastUserInput = '';

        // ★聊天上传图片（多模态）：当前待发送的图片 dataURL（发送后清空）
        E.pendingChatImage = '';

        // ★v318.4 文件附件：当前待发送的文件（[{name,size,kind,text,note}]，发送后清空）
        E.pendingChatFiles = [];
}
