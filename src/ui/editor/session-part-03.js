import { WRITER_DEBUG } from '../../core/meta.js';
import { S } from '../../core/state.js';
import { logWarn, showToast } from '../../core/toast.js';
import { countTokens } from '../../core/tokens.js';
import { _findLatestCompactMarkerIndex, _getModelContextMessages, _hLoadCompaction, _hShouldCompact } from '../../harness/compact.js';
import { CONFIG } from '../../harness/parse.js';
import { escHtml } from '../../render/preview.js';
import { svgIcon } from '../icons.js';
import { _releaseEditorGlobals, closeModal, hideModal } from '../modal.js';
export function defs(E) {
  E._cwSetStopProgress = function _cwSetStopProgress(percent) {
          try {
            const btn = E.doc.getElementById('sendBtn');
            if (btn) btn.style.setProperty('--cw-stop-progress', Math.max(0, Math.min(100, Number(percent) || 0)).toFixed(1) + '%');
          } catch (_) {}
        };
  E._cwStopVibrate = function _cwStopVibrate(pattern) {
          try {
            if (navigator && typeof navigator.vibrate === 'function') navigator.vibrate(pattern);
          } catch (_) {}
        };
  E._cwStopHint = function _cwStopHint() {
          const now = Date.now();
          if (now - E._cwStopHintAt < 1200) return;
          E._cwStopHintAt = now;
          try { showToast('长按停止键约 1 秒才会终止；短按不会停止', 'info', 2600); } catch (_) {}
        };
  E._cwResetStopHold = function _cwResetStopHold(resetProgress) {
          E._cwStopHoldToken++;
          if (E._cwStopHoldTimer) { clearTimeout(E._cwStopHoldTimer); E._cwStopHoldTimer = 0; }
          if (E._cwStopHoldRaf) {
            try { cancelAnimationFrame(E._cwStopHoldRaf); } catch (_) {}
            E._cwStopHoldRaf = 0;
          }
          E._cwStopHoldActive = false;
          E._cwStopHoldSource = '';
          try {
            const btn = E.doc.getElementById('sendBtn');
            if (btn) {
              try {
                if (E._cwStopPointerId != null && typeof btn.hasPointerCapture === 'function' &&
                    btn.hasPointerCapture(E._cwStopPointerId) && typeof btn.releasePointerCapture === 'function') {
                  btn.releasePointerCapture(E._cwStopPointerId);
                }
              } catch (_) {}
              btn.classList.remove('is-stop-holding');
              if (resetProgress !== false) btn.style.setProperty('--cw-stop-progress', '0%');
              if (E.isGenerating && !E._abortRequested) {
                btn.title = '生成中：长按约 1 秒停止';
                btn.setAttribute('aria-label', '生成中，长按约 1 秒停止');
              }
            }
          } catch (_) {}
          E._cwStopPointerId = null;
        };
  E._cwCompleteStopHold = function _cwCompleteStopHold(token) {
          if (!E._cwStopHoldActive || token !== E._cwStopHoldToken || !E.isGenerating) {
            if (E._cwStopHoldActive && token === E._cwStopHoldToken) E._cwResetStopHold(true);
            return;
          }
          if (E._cwStopHoldTimer) { clearTimeout(E._cwStopHoldTimer); E._cwStopHoldTimer = 0; }
          if (E._cwStopHoldRaf) {
            try { cancelAnimationFrame(E._cwStopHoldRaf); } catch (_) {}
            E._cwStopHoldRaf = 0;
          }
          E._cwStopHoldActive = false;
          E._cwSetStopProgress(100);
          E._cwStopVibrate([18, 32, 24]);
          try {
            const btn = E.doc.getElementById('sendBtn');
            if (btn) {
              btn.classList.remove('is-stop-holding');
              btn.classList.add('is-aborting');
            }
          } catch (_) {}
          E.requestAbort();
        };
  E._cwCancelStopHold = function _cwCancelStopHold(showHint) {
          if (!E._cwStopHoldActive) return;
          const elapsed = Date.now() - E._cwStopHoldStartedAt;
          E._cwResetStopHold(true);
          if (showHint && elapsed < E.CW_STOP_HOLD_MS) E._cwStopHint();
        };
  E._cwBeginStopHold = function _cwBeginStopHold(source) {
          if (!E.isGenerating || E._abortRequested) return false;
          if (E._cwStopHoldActive) return true;
          E._cwStopHoldActive = true;
          E._cwStopHoldSource = String(source || '');
          E._cwStopHoldStartedAt = Date.now();
          const holdToken = ++E._cwStopHoldToken;
          E._cwStopSuppressClickUntil = E._cwStopHoldStartedAt + E.CW_STOP_HOLD_MS + 650;
          E._cwSetStopProgress(0);
          let armed = false;
          try {
            const btn = E.doc.getElementById('sendBtn');
            if (btn) {
              btn.title = '继续按住约 1 秒停止…';
              btn.setAttribute('aria-label', '继续按住约 1 秒后终止生成');
            }
          } catch (_) {}
          const tick = function() {
            if (!E._cwStopHoldActive || holdToken !== E._cwStopHoldToken) return;
            const elapsed = Date.now() - E._cwStopHoldStartedAt;
            if (!armed && elapsed >= E.CW_STOP_ARM_MS) {
              armed = true;
              try {
                const btn = E.doc.getElementById('sendBtn');
                if (btn) btn.classList.add('is-stop-holding');
              } catch (_) {}
              E._cwStopVibrate(8);
            }
            const pct = armed
              ? Math.min(100, (elapsed - E.CW_STOP_ARM_MS) / (E.CW_STOP_HOLD_MS - E.CW_STOP_ARM_MS) * 100)
              : 0;
            E._cwSetStopProgress(pct);
            if (pct < 100) {
              try { E._cwStopHoldRaf = requestAnimationFrame(tick); } catch (_) { E._cwStopHoldRaf = 0; }
            }
          };
          try { E._cwStopHoldRaf = requestAnimationFrame(tick); } catch (_) { E._cwStopHoldRaf = 0; }
          E._cwStopHoldTimer = setTimeout(function() { E._cwCompleteStopHold(holdToken); }, E.CW_STOP_HOLD_MS);
          return true;
        };
  E.bindSendButton = function bindSendButton() {
          E.sendBtn.addEventListener('click', function() {
            if (!E.isGenerating) {
              E.handleSend();
              return;
            }
            // 关键修复：部分触摸环境不发 pointerup，但一定会发兼容 click。
            // 此时若 hold 仍 active，立刻作废；不能只吞 click 后让旧计时器继续。
            if (E._cwStopHoldActive) {
              E._cwCancelStopHold(true);
              return;
            }
            // 指针/键盘交互会先走长按处理器；它们产生的兼容 click 在这里吞掉。
            if (Date.now() < E._cwStopSuppressClickUntil) return;
            E._cwStopHint();
          });

          E.sendBtn.addEventListener('pointerdown', function(e) {
            if (!E.isGenerating) return;
            if (e.pointerType === 'mouse' && typeof e.button === 'number' && e.button !== 0) return;
            if (e.cancelable) e.preventDefault();
            E._cwStopHoldPoint = { x: Number(e.clientX) || 0, y: Number(e.clientY) || 0 };
            E._cwStopPointerId = (typeof e.pointerId === 'number') ? e.pointerId : null;
            if (E._cwBeginStopHold('pointer') && E._cwStopPointerId != null) {
              try { if (typeof E.sendBtn.setPointerCapture === 'function') E.sendBtn.setPointerCapture(E._cwStopPointerId); } catch (_) {}
            }
          });

          E.sendBtn.addEventListener('pointermove', function(e) {
            if (!E._cwStopHoldActive || E._cwStopHoldSource !== 'pointer') return;
            const dx = (Number(e.clientX) || 0) - E._cwStopHoldPoint.x;
            const dy = (Number(e.clientY) || 0) - E._cwStopHoldPoint.y;
            if (Math.sqrt(dx * dx + dy * dy) > 36) E._cwCancelStopHold(false);
          });

          const endPointerHold = function(showHint) {
            if (E._cwStopHoldActive && E._cwStopHoldSource === 'pointer') E._cwCancelStopHold(!!showHint);
          };
          const cancelPointerHold = function() {
            if (E._cwStopHoldActive && E._cwStopHoldSource === 'pointer') E._cwCancelStopHold(false);
          };
          // pointerup 在部分移动 WebView 会丢失：按钮、document(capture)、window 三层兜底。
          E.sendBtn.addEventListener('pointerup', function() { endPointerHold(true); }, { passive: true });
          E.sendBtn.addEventListener('lostpointercapture', cancelPointerHold, { passive: true });
          E.doc.addEventListener('pointerup', function() { endPointerHold(true); }, { passive: true, capture: true });
          window.addEventListener('pointerup', function() { endPointerHold(true); }, { passive: true });
          E.sendBtn.addEventListener('pointercancel', cancelPointerHold, { passive: true });
          E.doc.addEventListener('pointercancel', cancelPointerHold, { passive: true, capture: true });
          window.addEventListener('pointercancel', cancelPointerHold, { passive: true });
          // 老 WebView / 浏览器不支持 Pointer Events 时，用 touch/mouse release 兜底。
          E.sendBtn.addEventListener('touchend', function() { endPointerHold(true); }, { passive: true });
          E.sendBtn.addEventListener('touchcancel', cancelPointerHold, { passive: true });
          E.doc.addEventListener('touchend', function() { endPointerHold(true); }, { passive: true, capture: true });
          E.sendBtn.addEventListener('mouseup', function() { endPointerHold(true); }, { passive: true });
          E.doc.addEventListener('mouseup', function() { endPointerHold(true); }, { passive: true, capture: true });

          E.sendBtn.addEventListener('keydown', function(e) {
            if (!E.isGenerating || (e.key !== ' ' && e.key !== 'Enter')) return;
            if (e.cancelable) e.preventDefault();
            if (e.repeat || E._cwStopHoldActive) return;
            E._cwBeginStopHold('keyboard');
          });
          E.sendBtn.addEventListener('keyup', function(e) {
            if (e.key !== ' ' && e.key !== 'Enter') return;
            if (E._cwStopHoldActive && E._cwStopHoldSource === 'keyboard') E._cwCancelStopHold(true);
          });
          E.sendBtn.addEventListener('blur', function() {
            if (E._cwStopHoldActive) E._cwCancelStopHold(false);
          });
          window.addEventListener('blur', function() {
            if (E._cwStopHoldActive) E._cwCancelStopHold(false);
          });
          E.doc.addEventListener('visibilitychange', function() {
            if (E.doc.hidden && E._cwStopHoldActive) E._cwCancelStopHold(false);
          });
          E.sendBtn.addEventListener('contextmenu', function(e) {
            if (E.isGenerating && e.cancelable) e.preventDefault();
          });
        };


        // ★v241 关闭按钮绑定（从 bindEvents 抽出；依赖全部来自同一闭包，签名不变）
        E.bindCloseButton = function bindCloseButton() {
          E.doc.getElementById('closeBtn').addEventListener('click', async function() {
            // ★v329.45：关闭 = 收起界面（热插拔）。不中止生成、不销毁 iframe，
            //   正在进行的 AI 回复 / Agent 循环在后台继续，再点悬浮图标原样回到当前进度。
            if (typeof hideModal === 'function' && hideModal()) return;
            if (E.isGenerating || E.agentLoopActive || (typeof E._analyzingPrefs !== 'undefined' && E._analyzingPrefs)) {
              const _okToClose = await E.uiConfirm((E.agentLoopActive ? 'Agent自动循环正在执行中' : (E._analyzingPrefs ? '正在后台分析写作偏好' : 'AI 正在生成中')) + '，关闭后当前步骤的内容可能丢失。\n' + (E.agentLoopActive ? 'Agent循环将一并停止（已完成步骤全部保留，可重开后「继续执行计划」）。\n' : '写卡器会先请求停止生成；底层请求若未立即退出，将暂时禁止重新打开，避免双会话覆盖存档。\n') + '确定要关闭吗？', {
                title: '关闭写卡器', okText: '关闭', danger: true
              });
              if (!_okToClose) return;
              // v326.1：关闭前统一请求中止，并阻止新会话在旧闭包退出前启动。
              // 旧版仅停 Agent 循环、不停当前 AI 调用，重开后会出现两个闭包同时写存档。
              try { if (E.isGenerating) E.requestAbort(); } catch (_abClose) {}
              try { if (E.agentLoopActive) E.stopAgentLoop(); } catch (_e) {}
              try {
                window.__cwBackgroundGeneration = true;
                // 极端环境下底层请求可能不响应停止；兜底释放打开锁，避免永久无法重开。
                setTimeout(function() {
                  try { if (window.__cwBackgroundGeneration) window.__cwBackgroundGeneration = false; } catch (_) {}
                }, 120000);
              } catch (_bgClose) {}
              closeModal();
              // 后台任务仍在运行：保留 window.__* 访问器（后台闭包仍经其读写数据），下次 openEditor 覆盖
            } else {
              // 🐛 修复 Bug3：关闭编辑器时不再自动采集 accepted 样本 / 触发写作偏好分析。
              //   原因：_collectAcceptedSamples 会用 localStorage 中的历史快照构造"用户接受了 AI 产出"的正样本，
              //   写入 feedback 后立即触发 _maybeAutoAnalyze() → 后台静默调 AI 分析写作偏好。
              //   用户每次"打开 → 关闭"写卡器都会被触发，形成"打开/关闭此工具自动分析"的打扰。
              //   数据采集改由用户明确动作触发：写入酒馆（saveCharacter）/ 导出角色卡 JSON（exportCardJson）。
              // 便于排查误报：明确打印关闭时不会触发分析
              if (WRITER_DEBUG) console.log('[写卡诊断] closeBtn: 关闭编辑器，未触发偏好分析（白名单：save-character / export-json）');
              closeModal();
              // ⚠️无后台任务：立即释放 window.__* 持有的整份 cardData + 聊天历史引用，防会话数据泄漏
              _releaseEditorGlobals();
              try { window.__cwEditorSessionId = null; } catch (_) {}
            }
          });
        };

        // ★第18轮：快捷键总览浮层（按 ? 打开，Esc/点击背板/关闭按钮关闭）
        E.showShortcutHelp = function showShortcutHelp() {
          if (E.doc.getElementById('shortcutHelp')) return;
          const items = [
            ['Ctrl + Enter', '发送（桌面）'],
            ['Enter', '换行（手机键盘回车也是换行，发送用按钮）'],
            ['Shift + Enter', '换行（桌面，如需）'],
            ['↑ / ↓', '输入历史（20 条）'],
            ['Ctrl / Cmd + S', '一键写入酒馆'],
            ['1 – 9', 'Agent 选项快捷选择'],
            ['Esc', '关闭模态 / 选项条 / 下拉菜单'],
            ['?', '打开本快捷键总览']
          ];
          let rows = '';
          for (let _i = 0; _i < items.length; _i++) {
            rows += '<div class="sh-row"><span class="sh-keys">' + items[_i][0].replace(/\+/g, ' <span class="kbd">+</span> ').split(' ').map(function(t) {
              return t === '<span class="kbd">+</span>' ? t : '<span class="kbd">' + escHtml(t.trim()) + '</span>';
            }).join('') + '</span><span class="sh-desc">' + escHtml(items[_i][1]) + '</span></div>';
          }
          const wrap = E.doc.createElement('div');
          wrap.className = 'shortcut-help';
          wrap.id = 'shortcutHelp';
          wrap.innerHTML =
            '<div class="sh-backdrop"></div>' +
            '<div class="sh-panel" role="dialog" aria-label="快捷键总览">' +
            '<div class="sh-head"><span>' + svgIcon('key', 15) + ' 快捷键总览</span><button type="button" class="sh-close" title="关闭">' + svgIcon('close', 14) + '</button></div>' +
            '<div class="sh-body">' + rows + '</div>' +
            '<div class="sh-foot">按 <span class="kbd">Esc</span> 或点击空白处关闭</div>' +
            '</div>';
          E.doc.body.appendChild(wrap);
          const close = function() { if (wrap.parentNode) wrap.parentNode.removeChild(wrap); };
          const _cBtn = wrap.querySelector('.sh-close');
          if (_cBtn) _cBtn.addEventListener('click', close);
          const _bd = wrap.querySelector('.sh-backdrop');
          if (_bd) _bd.addEventListener('click', close);
        };
  E.updateCharCount = function updateCharCount(immediate) {
          // ★v318.8 用户要求：删掉「0 字 / 2000」字数统计；此函数保留为输入状态同步入口
          const input = E.doc.getElementById('chatInput');
          if (!input) return;
          const len = input.value.length;
          // ★v318.7 「有内容」= 有文字 或 挂了附件（附件在也不该是灰着的发送键）
          let _hasAttach = false;
          try {
            _hasAttach = (typeof E.pendingChatFiles !== 'undefined' && E.pendingChatFiles.length > 0) || !!E.pendingChatImage;
          } catch (_haErr) {}
          const _hasContent = len > 0 || _hasAttach;
          // ★ 第12轮：输入清除按钮显隐（有内容才显示）
          try {
            const _ci = E.doc.getElementById('clearInputBtn');
            if (_ci) _ci.classList.toggle('show', _hasContent);
          } catch (_ciErr) {}
          // ★ 第13轮：发送按钮空态（输入为空→半透明）
          try {
            const _sb = E.doc.getElementById('sendBtn');
            const _sbStopMode = (typeof E.isGenerating !== 'undefined' && E.isGenerating);
            if (_sb) _sb.classList.toggle('empty', !_hasContent && !_sbStopMode);
          } catch (_sbErr) {}
          // v326.1：输入状态即时更新；上下文估算防抖，避免每个按键都重算整段历史。
          try {
            if (E._inputTokenTimer) clearTimeout(E._inputTokenTimer);
            if (immediate) {
              E._inputTokenTimer = null;
              E.updateContextMeter();
            } else {
              E._inputTokenTimer = setTimeout(function() {
                E._inputTokenTimer = null;
                E.updateContextMeter();
              }, CONFIG.INPUT_TOKEN_DEBOUNCE_MS);
            }
          } catch (_cmErr) {}
        };
  E._estimateCardContextTokens = function _estimateCardContextTokens() {
          try {
            const cd = (typeof S.cardData !== 'undefined' && S.cardData) ? S.cardData : {};
            const entries = (cd.character_book && Array.isArray(cd.character_book.entries)) ? cd.character_book.entries : [];
            const scripts = (cd.extensions && cd.extensions.tavern_helper && Array.isArray(cd.extensions.tavern_helper.scripts))
              ? cd.extensions.tavern_helper.scripts : [];
            const regexes = (cd.extensions && Array.isArray(cd.extensions.regex_scripts)) ? cd.extensions.regex_scripts : [];
            const fields = [cd.description, cd.personality, cd.scenario, cd.first_mes, cd.mes_example, cd.system_prompt];
            const sig = fields.map(function(v) { return String(v || '').length; }).join(',') +
              '|' + entries.length + ':' + entries.reduce(function(n, e) { return n + String(e && e.content || '').length; }, 0) +
              '|' + scripts.length + ':' + scripts.reduce(function(n, s) { return n + String(s && s.content || '').length; }, 0) +
              '|' + regexes.length + ':' + regexes.reduce(function(n, r) { return n + String(r && r.replaceString || '').length; }, 0);
            if (sig === E._ctxCardTokensCache.sig) return E._ctxCardTokensCache.tokens;
            const chunks = fields.map(function(v) { return String(v || ''); });
            entries.forEach(function(e) { if (e) chunks.push(String(e.comment || ''), String(e.content || '')); });
            scripts.forEach(function(s) { if (s) chunks.push(String(s.content || '')); });
            regexes.forEach(function(r) { if (r) chunks.push(String(r.findRegex || ''), String(r.replaceString || '')); });
            const tokens = countTokens(chunks.join('\n'));
            E._ctxCardTokensCache = { sig: sig, tokens: tokens };
            return tokens;
          } catch (_ctxCardErr) { return 0; }
        };
  E.updateContextMeter = function updateContextMeter() {
          const cm = E.doc.getElementById('contextMeter');
          const fill = E.doc.getElementById('cmFill');
          const label = E.doc.getElementById('cmLabel');
          const ring = E.doc.getElementById('cmRing');
          if (!cm || !fill || !label) return;
          // 计算各部分 token 数
          let systemTokens = 0, historyTokens = 0, inputTokens = 0;
          let _rawMessages = [];
          try {
            // ★v205 修复：系统提示词用估算值（写卡器提示词含规则+格式约束，约3000 tokens）
            //   可通过 localStorage.cw_system_prompt_tokens 覆盖
            let _sysEst = E.SYSTEM_PROMPT_ESTIMATE_TOKENS;
            try {
              const _custom = localStorage.getItem('cw_system_prompt_tokens');
              if (_custom) _sysEst = parseInt(_custom, 10) || _sysEst;
            } catch (_) {}
            systemTokens = _sysEst + E._estimateCardContextTokens();
            // ★v205 修复：历史消息用 window.__getCurrentMessages()（全局可访问），
            //   不用 state.messages（sendMessage 内部状态，可能不完整）或 getCurrentMessages()（initApp 内部函数，作用域访问不到）
            let _msgs = null;
            if (typeof window !== 'undefined' && typeof window.__getCurrentMessages === 'function') {
              try { _msgs = window.__getCurrentMessages(); } catch (_) {}
            }
            if (!_msgs && typeof state !== 'undefined' && state.messages && state.messages.length) {
              _msgs = state.messages; // 降级：sendMessage 内部状态
            }
            if (Array.isArray(_msgs)) {
              _rawMessages = _msgs.slice();
              _msgs = _getModelContextMessages(_msgs);
              let _historySig = String(_msgs.length);
              for (const m of _msgs) {
                _historySig += '|' + String(m && m.content || '').length + ':' + String(m && m.reasoning || '').length;
                if (m && Array.isArray(m.attachments)) {
                  _historySig += ':' + m.attachments.map(function(a) { return String(a && a.text || '').length; }).join(',');
                }
              }
              if (_historySig === E._ctxHistoryTokensCache.sig) {
                historyTokens = E._ctxHistoryTokensCache.tokens;
              } else {
                for (const m of _msgs) {
                  historyTokens += countTokens(m.content || '');
                  if (m.reasoning) historyTokens += countTokens(m.reasoning);
                  if (Array.isArray(m.attachments)) {
                    for (const a of m.attachments) historyTokens += countTokens(a && a.text || '');
                  }
                }
                E._ctxHistoryTokensCache = { sig: _historySig, tokens: historyTokens };
              }
            }
            // 当前输入
            const inputEl = E.doc.getElementById('chatInput');
            if (inputEl) inputTokens = countTokens(inputEl.value || '');
            try {
              if (Array.isArray(E.pendingChatFiles)) {
                for (const f of E.pendingChatFiles) inputTokens += countTokens(f && f.text || '');
              }
            } catch (_pendingTokErr) {}
            // 最近一次真实 buildPrompt 的规模作为下限校准，避免“卡片很大但面板仍显示很低”。
            try {
              const _lastPromptTok = Number(window.__cwLastPromptTokens || 0);
              const _lastPromptAge = Date.now() - Number(window.__cwLastPromptAt || 0);
              if (_lastPromptTok > 0 && _lastPromptAge >= 0 && _lastPromptAge < 5 * 60 * 1000) {
                systemTokens = Math.max(systemTokens, _lastPromptTok - historyTokens - inputTokens);
              }
            } catch (_lastPromptTokErr) {}
          } catch (_e) {}
          const total = systemTokens + historyTokens + inputTokens;
          // ★v205 修复：上下文窗口可通过 localStorage.cw_context_window 覆盖
          let _window = E.CONTEXT_WINDOW_TOKENS;
          try {
            const _customWin = localStorage.getItem('cw_context_window');
            if (_customWin) _window = parseInt(_customWin, 10) || _window;
          } catch (_) {}
          const pct = Math.min(100, Math.round(total / _window * 100));
          const circumference = 2 * Math.PI * 7; // r=7
          const offset = circumference * (1 - pct / 100);
          fill.setAttribute('stroke-dashoffset', String(offset));
          label.textContent = pct + '%';
          let _needsCompact = false;
          let _canCompact = false;
          try {
            _needsCompact = pct >= 90 || _hShouldCompact(_rawMessages, systemTokens + inputTokens);
            const _cfg = _hLoadCompaction();
            const _retain = Math.max(2, Math.min(20, Number(_cfg.retainRounds || 6) * 2));
            const _markerIdx = _findLatestCompactMarkerIndex(_rawMessages);
            _canCompact = (_rawMessages.length - (_markerIdx + 1)) > (_retain + 2);
          } catch (_cmCompactStateErr) {}
          ring.classList.toggle('warn', !_needsCompact && pct >= 75);
          ring.classList.toggle('over', _needsCompact);
          cm.classList.toggle('is-warn', !_needsCompact && pct >= 75);
          cm.classList.toggle('is-over', _needsCompact);
          cm.classList.toggle('full', pct >= 100);
          // 更新详情面板
          const sysEl = E.doc.getElementById('cmSystem');
          const histEl = E.doc.getElementById('cmHistory');
          const inputEl2 = E.doc.getElementById('cmInput');
          const totalEl = E.doc.getElementById('cmTotal');
          const tokenNowEl = E.doc.getElementById('cmTokenNow');
          const tokenMaxEl = E.doc.getElementById('cmTokenMax');
          const statusEl = E.doc.getElementById('cmStatus');
          const compactBtnEl = E.doc.getElementById('cmCompactBtn');
          const compactHintEl = E.doc.getElementById('cmCompactHint');
          if (sysEl) sysEl.textContent = E._fmtTokens(systemTokens);
          if (histEl) histEl.textContent = E._fmtTokens(historyTokens);
          if (inputEl2) inputEl2.textContent = E._fmtTokens(inputTokens);
          if (totalEl) totalEl.textContent = E._fmtTokens(total) + ' / ' + E._fmtTokens(_window);
          if (tokenNowEl) tokenNowEl.textContent = Number(total || 0).toLocaleString('zh-CN');
          if (tokenMaxEl) tokenMaxEl.textContent = E._fmtTokens(_window);
          if (statusEl) {
            statusEl.classList.toggle('is-warn', !_needsCompact && pct >= 75);
            statusEl.classList.toggle('is-danger', _needsCompact);
            if (pct >= 100) {
              statusEl.textContent = _canCompact ? '上下文已达上限，请立即压缩' : '上下文已达上限，可压缩历史不足；请减少发送内容';
            } else if (_needsCompact) {
              statusEl.textContent = _canCompact ? '对话较长，建议压缩上下文' : '上下文接近上限，可压缩历史不足；请减少发送内容';
            } else if (pct >= 75) {
              statusEl.textContent = '上下文使用较高，仍可继续';
            } else {
              statusEl.textContent = '上下文余量充足';
            }
          }
          if (compactBtnEl) {
            compactBtnEl.classList.toggle('is-needed', _needsCompact);
            compactBtnEl.disabled = !_canCompact;
            compactBtnEl.title = _canCompact ? '把较早对话整理成压缩检查点（不使用弹窗）' : '当前可压缩的历史消息还不够多';
          }
          if (compactHintEl) {
            compactHintEl.textContent = _canCompact
              ? '压缩会保留完整聊天记录，只把较早内容整理成检查点。'
              : '当前可压缩历史不足；可关闭部分“发送内容”降低 token。';
          }
          const triggerEl = E.doc.getElementById('contextMeterTrigger');
          if (triggerEl) {
            triggerEl.title = '上下文 ' + Number(total || 0).toLocaleString('zh-CN') + ' / ' +
              Number(_window || 0).toLocaleString('zh-CN') + ' tokens（' + pct + '%）';
            triggerEl.setAttribute('aria-label', triggerEl.title + '，点击查看并压缩');
          }
          if (cm.classList.contains('open') && typeof window.__cwSyncContextPanelPosition === 'function') {
            try { window.__cwSyncContextPanelPosition(); } catch (_cmPosErr) {}
          }
        };
  E._fmtTokens = function _fmtTokens(n) {
          if (n >= 1000000) return (n / 1000000).toFixed(1) + 'M';
          if (n >= 1000) return Math.round(n / 1000) + 'K';
          return String(n);
        };


        // ===== ★3.1.47 加号底部面板（图三风图标网格）=====
        // 设计：保留所有原控件 id 与事件，仅在 renderChatUI 后把真实节点迁移进 sheet 网格；
        //       移动 DOM 节点不会丢失 addEventListener，动态重建（#ctxActions）也不受影响。
        E._cwInjectPlusSheetStyle = function _cwInjectPlusSheetStyle() {
          if (E.doc.getElementById('cw-plus-sheet-style')) return;
          const style = E.doc.createElement('style');
          style.id = 'cw-plus-sheet-style';
          style.textContent = `
  /* ========== ★3.1.48 豆包风长方形圆角 composer（文本区+底部按钮行）+ 加号网格面板 ========== */
  .composer{display:flex;flex-direction:column;align-items:stretch;gap:0;max-width:860px;margin:0 auto;
    padding:11px 12px 9px;border-radius:22px;background:var(--surface);border:1px solid var(--hairline);
    box-shadow:0 6px 22px rgba(15,23,42,.06);
    transition:border-color .15s ease,box-shadow .15s ease,border-radius .2s ease}
  .composer:focus-within{border-color:var(--accent-border);box-shadow:0 8px 26px rgba(15,23,42,.08),0 0 0 3px var(--accent-soft)}
  .composer .chat-input{flex:0 0 auto;width:100%;min-height:26px;max-height:none;padding:2px 4px 4px;border:none;background:transparent;
    box-shadow:none;font-size:15px;line-height:1.5;resize:none;color:var(--ink);vertical-align:top;overflow-y:hidden}
  .composer.can-expand .chat-input{padding-right:38px}
  .composer-bar{display:flex;flex:0 0 auto;align-items:center;gap:8px;margin-top:6px}
  .composer-left{display:none !important}
  .composer-right{display:flex;align-items:center;gap:8px;margin-left:auto;flex:0 0 auto}
  .composer .chat-clear-input{display:none !important}
  /* ⊕ 圆圈 + 粗加号（复刻豆包：外圈描边、加号加粗） */
  .composer #chatAttachBtn{width:36px;height:36px;border-radius:50%;border:2.4px solid var(--ink);background:transparent;color:var(--ink);
    display:inline-flex;align-items:center;justify-content:center;padding:0;flex:0 0 auto;
    transition:background .15s,color .15s,transform .25s cubic-bezier(.4,0,.2,1),border-color .15s}
  .composer #chatAttachBtn svg{width:20px;height:20px;stroke-width:2.8}
  .composer #chatAttachBtn:hover{background:var(--surface-soft);color:var(--accent-deep);border-color:var(--accent-deep)}
  .composer #chatAttachBtn.is-open{transform:rotate(45deg);background:var(--surface-soft);color:var(--accent-deep);border-color:var(--accent-deep)}
  .composer .btn-send{width:0;height:36px;padding:0;margin:0;border:none;border-radius:50%;background:var(--accent);color:#fff;
    display:inline-flex;align-items:center;justify-content:center;overflow:hidden;opacity:0;flex:0 0 auto;
    transition:width .22s cubic-bezier(.4,0,.2,1),opacity .18s ease,background .15s,transform .1s}
  .composer.has-text .btn-send,.composer.is-busy .btn-send{width:36px;opacity:1}
  .composer .btn-send:hover:not(:disabled){background:var(--accent-deep)}
  .composer .btn-send:active:not(:disabled){transform:scale(.94)}
  .composer .btn-send.empty{opacity:0}
  .composer.is-busy .btn-send,.composer.is-busy .btn-send.is-waiting{background:var(--ink);color:var(--surface)}
  .composer .chat-img-preview,.composer .chat-files{flex:0 0 100%;margin:0 0 4px}
  .composer-drop{display:none}
  .cw-migrated-hidden{display:none !important}
  /* 展开按钮：达到 3 行时出现在文本区右上角（↗ 向外展开） */
  .cw-composer-expand{position:absolute;top:9px;right:10px;width:30px;height:30px;border:none;border-radius:9px;background:transparent;color:var(--muted);
    display:none;align-items:center;justify-content:center;cursor:pointer;z-index:2;padding:0;transition:background .15s,color .15s}
  .composer.can-expand .cw-composer-expand{display:inline-flex}
  .cw-composer-expand:hover{background:var(--surface-soft);color:var(--ink)}
  .cw-composer-expand svg{width:18px;height:18px;animation:cwComposerIconPop .28s cubic-bezier(.34,1.56,.64,1)}
  /* 展开态：向上扩展为大编辑面板（移动近全屏 / PC 居中大卡），按钮变收起图标 */
  #composer.is-expanded{position:fixed;left:10px;right:10px;bottom:10px;top:auto;width:auto;max-width:none;margin:0;
    height:min(80vh,660px);border-radius:24px;z-index:1250;box-shadow:0 24px 70px rgba(15,23,42,.28)}
  #composer.is-expanded .chat-input{flex:1 1 auto;height:auto !important;min-height:0;overflow-y:auto;padding:10px 46px 4px 14px}
  #composer.is-expanded .composer-bar{margin-top:8px;justify-content:flex-end}
  /* 豆包展开态：底部只保留蓝色 ↑，隐藏 ⊕（收起后恢复） */
  #composer.is-expanded #chatAttachBtn{display:none}
  #composer.is-expanded .btn-send{width:38px;height:38px}
  /* 3.1.51 展开态收起钮固定在文本区右上留白区：提层 + 实底/毛玻璃，避免被文本、滚动条或遮罩遮挡 */
  #composer.is-expanded .cw-composer-expand{top:10px;right:12px;z-index:6;width:32px;height:32px;border-radius:10px;
    background:color-mix(in srgb,var(--surface) 88%,transparent);border:1px solid var(--hairline);
    box-shadow:0 2px 12px rgba(15,23,42,.12);backdrop-filter:blur(6px)}
  #composer.is-expanded .cw-composer-expand:hover{background:var(--surface-soft);color:var(--accent-deep)}
  .cw-composer-expand-mask{position:fixed;inset:0;z-index:1240;background:rgba(15,23,42,.42);opacity:0;pointer-events:none;transition:opacity .24s ease}
  .cw-composer-expand-mask.is-open{opacity:1;pointer-events:auto}
  /* 文本区细滚动条：超 3 行内部滚动时可见（贴近豆包真机），明暗主题自适应 */
  .composer .chat-input{scrollbar-width:thin;scrollbar-color:color-mix(in srgb,var(--ink) 24%,transparent) transparent}
  .composer .chat-input::-webkit-scrollbar{width:5px}
  .composer .chat-input::-webkit-scrollbar-track{background:transparent}
  .composer .chat-input::-webkit-scrollbar-thumb{background:color-mix(in srgb,var(--ink) 22%,transparent);border-radius:99px}
  .composer .chat-input::-webkit-scrollbar-thumb:hover{background:color-mix(in srgb,var(--ink) 38%,transparent)}
  @media (min-width:640px){
    #composer.is-expanded{left:50%;right:auto;transform:translateX(-50%);width:min(880px,calc(100vw - 48px));bottom:24px;height:min(74vh,660px)}
  }
  @media (max-width:480px){
    .composer{padding:9px 10px 8px;border-radius:20px}
    .composer .chat-input{font-size:16px;min-height:26px}
    .composer #chatAttachBtn{width:34px;height:34px;border-width:2.2px}
    .composer #chatAttachBtn svg{width:18px;height:18px}
    .composer .btn-send{height:34px}
    .composer.has-text .btn-send,.composer.is-busy .btn-send{width:34px}
    /* 3.1.53 移动展开：composer 作为 .chat-panel 内浮层（.chat-panel 靠 transform 滑入，绝不能解除，否则聊天栏横向跳走），
       相对聊天栏从底部输入栏向上扩展填满；消息区由 JS 锁定 .chat-input-area 占位，全程不重排、不位移 */
    #composer.is-expanded{left:0;right:0;top:0;bottom:0;width:100%;height:auto;max-height:none;border-radius:0;
      padding:12px 12px 0;
      box-shadow:none}
    #composer.is-expanded .composer-bar{margin-top:6px;padding-bottom:max(10px,env(safe-area-inset-bottom))}
    #composer.is-expanded .btn-send{width:42px;height:42px}
    /* 展开钮固定文本区右上（composer 顶部位于写卡器顶栏下方，无需再避让状态栏安全区） */
    #composer.is-expanded .cw-composer-expand{top:10px;right:12px}
    /* 全屏面板自身盖住遮罩，移动下不再压暗 */
    .cw-composer-expand-mask.is-open{background:transparent;backdrop-filter:none}
  }
  /* ★3.1.53 动画由 JS WAAPI 驱动：PC 用 FLIP 居中大卡（_cwFlipAnimate），移动竖屏相对 .chat-panel 底部锚定 FLIP 扩展（_cwMobileComposerContext）；is-closing 仅作状态标记 */
  @keyframes cwComposerIconPop{from{transform:scale(.55) rotate(-40deg);opacity:0}to{transform:scale(1) rotate(0);opacity:1}}
  /* —— 加号底部 sheet —— */
  .cw-plus-sheet{position:fixed;inset:0;z-index:1100;pointer-events:none}
  /* ★3.1.60 PC / 手机横屏 / 平板（>480）：sheet 作为模态浮层需高于 composer(z-1200)，避免面板底部按钮被输入栏遮挡；
     移动竖屏(≤480)仍用 z-1100 + JS 挂入 .chat-panel 并让 composer(z-1202) 抬升，保持 3.1.58 联动，不受此规则影响。 */
  @media (min-width:481px){.cw-plus-sheet{z-index:1250}}
  .cw-plus-sheet.is-open{pointer-events:auto}
  .cw-sheet-mask{position:absolute;inset:0;background:rgba(15,23,42,.42);opacity:0;transition:opacity .26s ease;backdrop-filter:blur(2px)}
  .cw-plus-sheet.is-open .cw-sheet-mask{opacity:1}
  .cw-sheet-panel{position:absolute;left:0;right:0;bottom:0;margin:0 auto;max-width:760px;max-height:82vh;display:flex;flex-direction:column;
    background:var(--surface);border-radius:24px 24px 0 0;box-shadow:0 -12px 44px rgba(15,23,42,.22);
    transform:translateY(102%);transition:transform .30s cubic-bezier(.32,.72,0,1);overflow:hidden}
  .cw-plus-sheet.is-open .cw-sheet-panel{transform:translateY(0)}
  @media (min-width:640px){.cw-sheet-panel{bottom:24px;width:min(1060px,calc(100vw - 48px));max-width:min(1060px,calc(100vw - 48px));border-radius:28px;max-height:84vh;box-shadow:0 20px 60px rgba(15,23,42,.28)}}
  .cw-sheet-grab{flex:0 0 auto;width:40px;height:4px;border-radius:99px;background:var(--line);margin:8px auto 2px}
  .cw-sheet-head{flex:0 0 auto;display:flex;align-items:center;justify-content:space-between;padding:8px 18px 10px}
  .cw-sheet-title{font-size:15px;font-weight:700;color:var(--ink)}
  .cw-sheet-x{width:32px;height:32px;border:none;border-radius:50%;background:var(--surface-soft);color:var(--ink-soft);
    display:inline-flex;align-items:center;justify-content:center;cursor:pointer;transition:background .15s,color .15s,transform .15s}
  .cw-sheet-x:hover{background:var(--line);color:var(--ink)}
  .cw-sheet-x:active{transform:scale(.92)}
  .cw-sheet-body{overflow-y:auto;-webkit-overflow-scrolling:touch;flex:1 1 auto;min-height:0;padding:14px 16px 18px;display:grid;grid-template-columns:repeat(4,1fr);gap:12px;align-content:start}
  #composer{position:relative;z-index:1200}
  .topbar--main .topbar-right > #closeBtn{display:inline-flex !important}
  .cw-sheet-status{display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:2px 2px 10px}
  .cw-sheet-status .phase,.cw-sheet-status .save-state{display:inline-flex;align-items:center;font-size:12px;color:var(--muted);
    background:var(--surface-soft);border:1px solid var(--hairline);border-radius:999px;padding:4px 11px}
  /* ★3.1.60 全端统一平铺：分组容器与内层 grid 拍平（display:contents），叶子按钮直接进入 .cw-sheet-body 的 4 列网格；
     分组标题隐藏。PC / 手机横屏 / 平板不再用 auto-fill 不定列数，避免按钮分散、按栏目分栏。≤480 竖屏紧凑尺寸由后续媒体查询覆盖。 */
  .cw-sheet-group{display:contents}
  .cw-sheet-group-title{display:none}
  .cw-sheet-grid{display:contents}
  /* 网格内叶子控件统一为格子（attachMenu / ctxActions 是容器，单独规则） */
  #cwPlusSheet .cw-sheet-grid > button,
  #cwPlusSheet .cw-sheet-grid > .pill-btn,
  #cwPlusSheet .cw-sheet-grid > .context-meter{
    appearance:none;-webkit-appearance:none;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:7px;
    min-height:74px;padding:12px 6px;border:1px solid transparent;border-radius:18px;background:var(--surface-soft);
    color:var(--ink-soft);font:inherit;font-size:12px;font-weight:500;line-height:1.25;text-align:center;cursor:pointer;
    transition:background .15s,border-color .15s,color .15s,transform .12s,box-shadow .15s;white-space:normal}
  #cwPlusSheet .cw-sheet-grid > button:hover,
  #cwPlusSheet .cw-sheet-grid > .pill-btn:hover{background:var(--accent-soft);color:var(--accent-deep);border-color:var(--accent-border)}
  #cwPlusSheet .cw-sheet-grid > button:active{transform:scale(.96)}
  #cwPlusSheet .cw-sheet-grid > button svg,
  #cwPlusSheet .cw-sheet-grid > .pill-btn svg{width:24px;height:24px;flex:none}
  #cwPlusSheet .pill-btn.is-on{background:var(--accent-soft);border-color:var(--accent-border);color:var(--accent-deep);font-weight:600}
  #cwPlusSheet .pill-btn.is-on svg{color:var(--accent-deep)}
  /* 上下文仪表格子 */
  #cwPlusSheet .context-meter{position:relative}
  #cwPlusSheet .context-meter-trigger{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:7px;width:100%;height:100%;
    padding:0;border:none;background:transparent;color:inherit;font:inherit;cursor:pointer}
  #cwPlusSheet .cm-ring-wrap{display:flex;align-items:center;justify-content:center;width:30px;height:30px}
  #cwPlusSheet .context-meter-ring{width:30px;height:30px}
  #cwPlusSheet .context-meter-label{font-size:12px;font-weight:600}
  /* 附件菜单（上传图片/文件）变两格 */
  #cwPlusSheet .attach-menu{position:static !important;display:grid !important;grid-column:1/-1;grid-template-columns:1fr 1fr;gap:10px;
    min-width:0;padding:0;border:none;background:transparent;box-shadow:none}
  #cwPlusSheet .attach-item{flex-direction:column;gap:7px;min-height:74px;padding:12px 6px;border-radius:18px;background:var(--surface-soft);
    border:1px solid transparent;color:var(--ink-soft);font-size:12px;font-weight:500;text-align:center;justify-content:center}
  #cwPlusSheet .attach-item:hover{background:var(--accent-soft);color:var(--accent-deep);border-color:var(--accent-border)}
  #cwPlusSheet .attach-item svg{width:24px;height:24px}
  #cwPlusSheet .attach-item .ai-hint{display:none}
  /* Agent 动作条 #ctxActions 变网格 */
  #cwPlusSheet .ctx-actions{display:grid !important;grid-template-columns:repeat(4,1fr);gap:10px;overflow:visible;flex:none;width:100%}
  #cwSheetGridAgent > .ctx-actions{grid-column:1/-1}
  #cwPlusSheet .ctx-actions .qa-group-label{grid-column:1/-1;display:flex;align-items:center;gap:6px;font-size:11px;font-weight:600;
    color:var(--muted);padding:2px 2px 0;border-right:none;margin:0;white-space:normal}
  #cwPlusSheet .ctx-actions .qa-group-label::before{content:'';width:5px;height:5px;border-radius:50%;background:var(--accent);opacity:.6}
  #cwPlusSheet .ctx-actions .quick-btn,#cwPlusSheet .ctx-actions .qa-mini{margin:0;display:flex;flex-direction:column;align-items:center;
    justify-content:center;gap:7px;min-height:68px;padding:10px 6px;border-radius:18px;background:var(--surface-soft);border:1px solid transparent;
    color:var(--ink-soft);font-size:12px;font-weight:500;line-height:1.25;text-align:center;white-space:normal;box-shadow:none}
  #cwPlusSheet .ctx-actions .quick-btn svg,#cwPlusSheet .ctx-actions .qa-mini svg{width:22px;height:22px}
  #cwPlusSheet .ctx-actions .quick-btn:hover,#cwPlusSheet .ctx-actions .qa-mini:hover{background:var(--accent-soft);color:var(--accent-deep);
    border-color:var(--accent-border);transform:none;box-shadow:none}
  #cwPlusSheet .ctx-actions .quick-btn.hl{background:var(--accent-soft);border-color:var(--accent-border);color:var(--accent-deep)}
  #cwPlusSheet .ctx-actions .qa-cmd-sep{display:none}
  #cwPlusSheet .ctx-actions #clearChatBtn{margin:0}
  /* 顶栏操作按钮（含文字 span）格子化 */
  #cwPlusSheet #cwSheetGridTop .icon-btn{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:7px;
    min-height:74px;padding:12px 6px;border-radius:18px;background:var(--surface-soft);border:1px solid transparent;color:var(--ink-soft);
    font-size:12px;font-weight:500;line-height:1.25;text-align:center}
  #cwPlusSheet #cwSheetGridTop .icon-btn svg{width:24px;height:24px}
  #cwPlusSheet #cwSheetGridTop .icon-btn .topbar-save-label{display:inline}
  #cwPlusSheet #cwSheetGridTop .icon-btn:hover{background:var(--accent-soft);color:var(--accent-deep);border-color:var(--accent-border)}
  #cmPanel{z-index:1300 !important}
  /* ★3.1.60 全端拍平补充：attach-menu / ctx-actions 基础规则带 !important 且位于本段之前，这里同特异性后定义胜出；
     头部（拖拽条 / 标题 / ×）与状态行在 PC / 横屏 / 平板一并隐藏，关闭统一走遮罩点击 / Esc / 输入栏 ⊕（展开后旋转为 ×）。 */
  #cwPlusSheet .ctx-actions{display:contents !important}
  #cwPlusSheet .attach-menu{display:contents !important}
  #cwPlusSheet .qa-group-label,#cwPlusSheet .qa-cmd-sep{display:none !important}
  .cw-plus-sheet .cw-sheet-grab,.cw-plus-sheet .cw-sheet-head,.cw-plus-sheet .cw-sheet-status{display:none !important}
  /* 宽屏（PC / 手机横屏 / 平板）按钮更饱满，贴近参考图的大圆角格子；≤480 竖屏由后续媒体查询覆盖为紧凑尺寸 */
  @media (min-width:640px){
    #cwPlusSheet .cw-sheet-grid > button,#cwPlusSheet .cw-sheet-grid > .pill-btn,#cwPlusSheet .cw-sheet-grid > .context-meter,
    #cwPlusSheet .ctx-actions .quick-btn,#cwPlusSheet .ctx-actions .qa-mini,#cwPlusSheet #cwSheetGridTop .icon-btn,#cwPlusSheet .attach-item{
      min-height:84px;padding:14px 8px;border-radius:22px;font-size:13px;gap:8px}
    #cwPlusSheet .cw-sheet-grid > button svg,#cwPlusSheet .cw-sheet-grid > .pill-btn svg,#cwPlusSheet .ctx-actions .quick-btn svg,
    #cwPlusSheet .ctx-actions .qa-mini svg,#cwPlusSheet #cwSheetGridTop .icon-btn svg,#cwPlusSheet .attach-item svg{width:26px;height:26px}
  }
  /* 移动端微调（全端统一形态，仅尺寸/安全区适配） */
  @media (max-width:480px){
    .cw-sheet-grid{grid-template-columns:repeat(4,1fr);gap:8px}
    #cwPlusSheet .cw-sheet-grid > button,#cwPlusSheet .cw-sheet-grid > .pill-btn,#cwPlusSheet .cw-sheet-grid > .context-meter{min-height:68px;padding:10px 4px;font-size:11px;border-radius:16px}
    #cwPlusSheet .ctx-actions{grid-template-columns:repeat(4,1fr);gap:8px}
    #cwPlusSheet .ctx-actions .quick-btn,#cwPlusSheet .ctx-actions .qa-mini{min-height:62px;font-size:11px;border-radius:16px}
    .cw-sheet-panel{max-height:86vh;border-radius:22px 22px 0 0}
  }
  /* 格子交叉轴拉伸 + 文本撑满居中，避免中文在 flex 列里被压成逐字竖排 */
  #cwPlusSheet .cw-sheet-grid > button,#cwPlusSheet .cw-sheet-grid > .pill-btn,#cwPlusSheet .cw-sheet-grid > .context-meter,#cwPlusSheet .ctx-actions .quick-btn,#cwPlusSheet .ctx-actions .qa-mini,#cwPlusSheet #cwSheetGridTop .icon-btn{align-items:stretch}
  #cwPlusSheet .cw-sheet-grid > button > svg,#cwPlusSheet .cw-sheet-grid > .pill-btn > svg,#cwPlusSheet .context-meter-trigger > svg,#cwPlusSheet .ctx-actions .quick-btn > svg,#cwPlusSheet .ctx-actions .qa-mini > svg,#cwPlusSheet #cwSheetGridTop .icon-btn > svg{align-self:center;flex:none}
  #cwPlusSheet .cw-sheet-grid > button > span,#cwPlusSheet .cw-sheet-grid > .pill-btn > span,#cwPlusSheet .ctx-actions .quick-btn > span,#cwPlusSheet .ctx-actions .qa-mini > span,#cwPlusSheet #cwSheetGridTop .icon-btn > span{width:100%;text-align:center}
  /* ========== ★3.1.57 移动竖屏主输入栏：初始单行胶囊；点 ⊕ 输入栏抬到更多操作面板上方；操作按钮统一四列平铺 ========== */
  @media (max-width:480px){
    /* 1) 初始单行：文本框与 ⊕/发送同一行（多行时按钮贴右下），不再“文本行 + 按钮行”堆叠成两行 */
    #composer{flex-direction:row;flex-wrap:wrap;align-items:flex-end;gap:6px;row-gap:6px;padding:8px 10px;
      transition:border-color .15s ease,box-shadow .15s ease}
    /* 非全屏展开态保留 transform 过渡：⊕ 面板开合时 composer 上移/回落都平滑（is-expanded 由 WAAPI 驱动，排除避免冲突） */
    #composer:not(.is-expanded){transition:transform .32s cubic-bezier(.32,.72,0,1),border-color .15s ease,box-shadow .15s ease}
    #composer .chat-input{flex:1 1 0;width:auto;min-width:0;min-height:34px;padding-top:7px;padding-bottom:7px;padding-left:4px;padding-right:4px;line-height:1.45}
    /* ★3.1.61 移动 row 布局：展开钮绝对定位于右侧按钮列上方（x 与 textarea 不重叠），
       不再给 textarea 预留 38px 右内边距；否则多行文本每行右侧空出一条竖白（真机红圈）。 */
    #composer.can-expand .chat-input{padding-right:4px}
    #composer .composer-bar{display:flex;flex:0 0 auto;margin:0;align-items:flex-end}
    #composer .chat-img-preview,#composer .chat-files{flex:0 0 100%;width:100%;min-width:0;margin:0}
    #composer .composer-right{gap:6px}
    /* 展开全屏编辑恢复纵向列布局，避免与移动单行横向布局冲突 */
    #composer.is-expanded{flex-direction:column;flex-wrap:nowrap;align-items:stretch}
    #composer.is-expanded .composer-bar{margin-top:6px}
    /* 2) 点 ⊕：composer 与面板同步平滑上移；lift 由 JS 按面板实测高 + 间隙校准，收起时 transform 平滑回落 */
    #composer.is-plus-open{transform:translateY(calc(-1 * var(--cw-composer-lift,340px)));
      transition:transform .32s cubic-bezier(.32,.72,0,1);z-index:1202}
    /* 面板：与 composer 同宽的悬浮圆角卡片（left/right 由 JS 按 composer 实测对齐），底部贴屏、顶部圆角，高度随内容、超高内部滚动 */
    .cw-plus-sheet.is-open .cw-sheet-panel{left:var(--cw-panel-left,12px);right:var(--cw-panel-right,12px);
      top:auto;bottom:0;height:auto;max-height:66vh;border-radius:22px 22px 0 0;
      box-shadow:0 -10px 36px rgba(15,23,42,.18);transition:transform .32s cubic-bezier(.32,.72,0,1)}
    .cw-plus-sheet.is-open .cw-sheet-body{padding:12px 12px calc(14px + env(safe-area-inset-bottom))}
    /* 豆包式轻遮罩：仍可点击关闭，不重度压暗 */
    .cw-plus-sheet.is-open .cw-sheet-mask{background:rgba(15,23,42,.16);backdrop-filter:none}
    /* 移动版隐藏面板头部：grab 拖拽条 /「更多操作」标题与头部 × / 0%·已保存状态行；关闭收敛到 composer 右端 ⊕→×、遮罩与 Esc */
    .cw-plus-sheet .cw-sheet-grab,.cw-plus-sheet .cw-sheet-head,.cw-plus-sheet .cw-sheet-status{display:none !important}
    /* 3) 更多操作：隐藏分组标题与子分组标签，group/grid/容器全部 display:contents 展平到同一四列网格，
          所有叶子按钮统一尺寸、平铺，不再按栏目分散 */
    .cw-sheet-body{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;align-content:start}
    #cwPlusSheet .cw-sheet-group{display:contents}
    #cwPlusSheet .cw-sheet-group-title{display:none !important}
    #cwPlusSheet .cw-sheet-grid{display:contents}
    #cwPlusSheet .ctx-actions{display:contents !important}
    #cwPlusSheet .attach-menu{display:contents !important}
    #cwPlusSheet .qa-group-label,#cwPlusSheet .qa-cmd-sep{display:none !important}
    #cwPlusSheet .cw-sheet-grid > button,#cwPlusSheet .cw-sheet-grid > .pill-btn,#cwPlusSheet .cw-sheet-grid > .context-meter,
    #cwPlusSheet .ctx-actions .quick-btn,#cwPlusSheet .ctx-actions .qa-mini,#cwPlusSheet #cwSheetGridTop .icon-btn,
    #cwPlusSheet .attach-item{grid-column:auto !important;justify-self:stretch;width:100%;min-height:64px;
      padding:8px 4px;font-size:11px;border-radius:16px;gap:6px}
    #cwPlusSheet .cw-sheet-grid > button svg,#cwPlusSheet .cw-sheet-grid > .pill-btn svg,
    #cwPlusSheet .ctx-actions .quick-btn svg,#cwPlusSheet .ctx-actions .qa-mini svg,
    #cwPlusSheet #cwSheetGridTop .icon-btn svg,#cwPlusSheet .attach-item svg{width:22px;height:22px}
  }
  `;
          (E.doc.head || E.doc.documentElement).appendChild(style);
        };
  E._cwMigrateToPlusSheet = function _cwMigrateToPlusSheet() {
          try {
            const sheet = E.doc.getElementById('cwPlusSheet');
            if (!sheet) return;
            const core = E.doc.getElementById('cwSheetGridCore');
            const agent = E.doc.getElementById('cwSheetGridAgent');
            const top = E.doc.getElementById('cwSheetGridTop');
            const status = E.doc.getElementById('cwSheetStatus');
            const move = function(id, target) {
              const el = E.doc.getElementById(id);
              if (el && target && el.parentNode !== target) target.appendChild(el);
            };
            // 状态行：阶段百分比 + 保存状态
            move('phaseLabel', status);
            move('saveState', status);
            // 输入与附件：深度思考 / 资料优先 / 上下文仪表 / 附件菜单（上传图片·文件）
            move('thinkToggleBtn', core);
            move('refToggleBtn', core);
            move('contextMeter', core);
            move('attachMenu', core);
            // Agent 与生成动作：#ctxActions 整体迁入（内部每次重建，事件重绑不受影响）
            move('ctxActions', agent);
            // 卡片与发送：发送内容 / 写入酒馆 / 导入角色卡
            move('sendExpandBtn', top);
            move('saveBtn', top);
            move('importCardTopBtn', top);
            // 原位置空壳隐藏（顶栏 right 迁移后只剩「更多」与关闭，无需隐藏）
            const hide = function(sel) { const e = E.doc.querySelector(sel); if (e) e.classList.add('cw-migrated-hidden'); };
            hide('.composer-left');
            hide('.ctx-bar');
            hide('.topbar-status');
            try { const _ci = E.doc.getElementById('chatInput'); const _cp = E.doc.getElementById('composer'); if (_ci && _cp) _cp.classList.toggle('has-text', !!( _ci.value && _ci.value.trim())); } catch (_) {}
            sheet.__cwMigrated = true;
          } catch (e) { try { console.warn('[cw] plus sheet migrate failed', e); } catch (_) {} }
        };
  E._cwOpenPlusSheet = function _cwOpenPlusSheet() {
          const sheet = E.doc.getElementById('cwPlusSheet');
          const btn = E.doc.getElementById('chatAttachBtn');
          const cp = E.doc.getElementById('composer');
          if (!sheet) return;
          // ★3.1.57 移动竖屏：面板高度贴合软键盘（点 ⊕ 瞬间键盘通常仍在；无实测时按视口比例兜底），
          // 并按 composer 原底边到视口底的留白（含安全区）校准上移量，使输入栏底边与面板顶边精确贴合。
          // 仅移动竖屏启用；PC/平板保持原分组面板，不写抬升 class 与变量。
          try {
            if (E._cwIsMobileComposer()) {
              // 移动 .chat-panel 的 transform 会形成独立堆叠上下文，而 sheet 默认挂在 .main 下、
              // 与 composer 不在同一上下文，z-1202 的 composer 会被 z-1100 的 sheet/mask 整体盖住（抬升的输入栏点不到）。
              // 打开时把 sheet 挂进 composer 所在的 .chat-panel，使二者同上下文、composer 稳定位于 mask 之上；关闭时延迟移回原父节点。
              const chatPanel = cp ? cp.closest('.chat-panel') : null;
              if (chatPanel && sheet.parentElement !== chatPanel) {
                if (!sheet.__cwOrigParent) sheet.__cwOrigParent = sheet.parentElement;
                chatPanel.appendChild(sheet);
              }
              if (sheet.__cwMoveBackTimer) { clearTimeout(sheet.__cwMoveBackTimer); sheet.__cwMoveBackTimer = null; }
              const win = E.doc.defaultView || window;
              const panel = sheet.querySelector('.cw-sheet-panel');
              if (panel && cp && chatPanel) {
                // ① 面板左右边距/宽度与 composer 严格对齐（同一 .chat-panel 坐标系），复刻豆包同宽悬浮卡片。
                //    Element 无 clientRight（undefined 会让 right 算出 NaN 而失效），右边框改用 computed borderRightWidth。
                const cpRect = cp.getBoundingClientRect();
                const cpPanelRect = chatPanel.getBoundingClientRect();
                const chatCs = win.getComputedStyle(chatPanel);
                const borderL = parseFloat(chatCs.borderLeftWidth) || 0;
                const borderR = parseFloat(chatCs.borderRightWidth) || 0;
                const sideL = Math.max(0, cpRect.left - cpPanelRect.left - borderL);
                const sideR = Math.max(0, cpPanelRect.right - borderR - cpRect.right);
                panel.style.left = sideL + 'px';
                panel.style.right = sideR + 'px';
                panel.style.height = '';
                // ② 先让面板进入 open 态应用最终尺寸（移动 body padding/height:auto/max-height），再测内容高；
                //    否则 open 前基础 body 的 96px 底部 padding 会让 H 虚高约 80px，composer 过度上移、与面板拉开大缝。
                sheet.classList.add('is-open');
                sheet.setAttribute('aria-hidden', 'false');
                void panel.offsetHeight;
                const H = panel.offsetHeight || 340;
                // ③ 按「面板高 + 间隙 - composer 原底到屏底留白」校准抬升，使 composer 底边停在面板顶上方 gap 处
                const gap = 10;
                const gap0 = Math.max(0, win.innerHeight - cpRect.bottom);
                const lift = Math.max(0, H + gap - gap0);
                cp.style.setProperty('--cw-composer-lift', lift + 'px');
                cp.classList.add('is-plus-open');
              }
              // 记忆软键盘高度（键盘态/后续校准用）；⊕ 面板主路径为无键盘展开，高度由内容决定
              try {
                const vv = win.visualViewport;
                if (vv) {
                  const cur = Math.max(0, win.innerHeight - vv.height - (vv.offsetTop || 0));
                  if (cur > 120) win.__cwLastKbH = cur;
                }
              } catch (_) {}
            }
          } catch (_) {}
          sheet.classList.add('is-open');
          sheet.setAttribute('aria-hidden', 'false');
          if (btn) { btn.classList.add('is-open'); btn.setAttribute('aria-expanded', 'true'); }
          try { if (typeof E.updateContextMeter === 'function') E.updateContextMeter(); } catch (_) {}
        };
  E._cwClosePlusSheet = function _cwClosePlusSheet() {
          const sheet = E.doc.getElementById('cwPlusSheet');
          const btn = E.doc.getElementById('chatAttachBtn');
          const cp = E.doc.getElementById('composer');
          if (!sheet) return;
          // ★3.1.58 移动关闭：在移除 is-open 前先锁定 panel 当前（open 态）高度，避免移除后移动 body 的
          // padding-bottom 从 14px 瞬回基础 96px 使面板高度跳增、下滑动画抖动；动画结束（340ms）后释放。
          const panel = sheet.querySelector('.cw-sheet-panel');
          const mobileClose = (typeof E._cwIsMobileComposer === 'function' && E._cwIsMobileComposer());
          if (panel && mobileClose) {
            panel.style.height = panel.offsetHeight + 'px';
          }
          sheet.classList.remove('is-open');
          sheet.setAttribute('aria-hidden', 'true');
          if (btn) { btn.classList.remove('is-open'); btn.setAttribute('aria-expanded', 'false'); }
          // ★3.1.57 复位 composer：移除抬升 class 与校准变量，transform 平滑回落至文档流原位
          if (cp) { cp.classList.remove('is-plus-open'); cp.style.removeProperty('--cw-composer-lift'); }
          // 移动打开时 sheet 被挂进 .chat-panel；关闭时等下滑收起动画结束再移回原父节点（.main），
          // 避免立即移动 DOM 打断 panel 的 translateY 收起过渡；快速重开时由 open 清除该 timer。
          try {
            if (sheet.__cwMoveBackTimer) { clearTimeout(sheet.__cwMoveBackTimer); sheet.__cwMoveBackTimer = null; }
            const orig = sheet.__cwOrigParent;
            const needMove = !!(orig && sheet.parentElement !== orig);
            // 移动关闭（含仅锁高、未跨父节点的防御情形）统一在收起动画结束后释放锁定高度并移回原父节点
            if (mobileClose || needMove) {
              sheet.__cwMoveBackTimer = setTimeout(function () {
                sheet.__cwMoveBackTimer = null;
                // 释放移动态写入的内联高度/左右定位，避免切到 PC（宽屏）后残留 left/right:10px 覆盖居中悬浮 CSS
                try { if (panel) { panel.style.height = ''; panel.style.left = ''; panel.style.right = ''; } } catch (_) {}
                try { if (needMove && sheet.parentElement !== orig) orig.appendChild(sheet); } catch (_) {}
              }, 340);
            }
          } catch (_) {}
        };
  E._cwTogglePlusSheet = function _cwTogglePlusSheet() {
          const sheet = E.doc.getElementById('cwPlusSheet');
          if (sheet && sheet.classList.contains('is-open')) E._cwClosePlusSheet();
          else E._cwOpenPlusSheet();
        };
  E._cwBindPlusSheet = function _cwBindPlusSheet() {
          const sheet = E.doc.getElementById('cwPlusSheet');
          if (!sheet) return;
          const mask = E.doc.getElementById('cwSheetMask');
          const close = E.doc.getElementById('cwSheetClose');
          if (mask && !mask.__cwBound) { mask.__cwBound = true; mask.addEventListener('click', E._cwClosePlusSheet); }
          if (close && !close.__cwBound) { close.__cwBound = true; close.addEventListener('click', E._cwClosePlusSheet); }
          if (!E.doc.__cwPlusEscBound) {
            E.doc.__cwPlusEscBound = true;
            E.doc.addEventListener('keydown', function(e) {
              if (e && e.key === 'Escape') {
                const s = E.doc.getElementById('cwPlusSheet');
                if (s && s.classList.contains('is-open')) E._cwClosePlusSheet();
              }
            });
          }
          if (!sheet.__cwClickBound) {
            sheet.__cwClickBound = true;
            sheet.addEventListener('click', function(e) {
              const t = e.target && e.target.closest ? e.target.closest('button') : null;
              if (!t) return;
              const id = t.id || '';
              // 开关/仪表类：保持面板打开
              if (id === 'thinkToggleBtn' || id === 'refToggleBtn' || id === 'contextMeterTrigger' || id === 'cmCompactBtn') return;
              // 附件项：触发文件选择后收起
              if (id === 'attachFileItem' || id === 'attachImgItem') { setTimeout(E._cwClosePlusSheet, 140); return; }
              // Agent 动作 / 顶栏操作：点击后收起
              if (t.closest('#cwSheetGridAgent') || t.closest('#cwSheetGridTop')) { setTimeout(E._cwClosePlusSheet, 180); }
            });
          }
          // ★3.1.57 移动竖屏：点输入框即收起加号面板并由本次点击自然呼出键盘；同时记忆软键盘高度供面板贴合
          const ci = E.doc.getElementById('chatInput');
          if (ci && !ci.__cwPlusKbBound) {
            ci.__cwPlusKbBound = true;
            const win = E.doc.defaultView || window;
            const rememberKb = function () {
              try {
                const vv = win.visualViewport;
                if (!vv) return;
                const kb = Math.max(0, win.innerHeight - vv.height - (vv.offsetTop || 0));
                if (kb > 120) win.__cwLastKbH = kb;
              } catch (_) {}
            };
            ci.addEventListener('focus', function () {
              const s = E.doc.getElementById('cwPlusSheet');
              if (s && s.classList.contains('is-open')) E._cwClosePlusSheet();
              setTimeout(rememberKb, 300);
              setTimeout(rememberKb, 700);
            });
            try { if (win.visualViewport) win.visualViewport.addEventListener('resize', rememberKb, { passive: true }); } catch (_) {}
          }
        };


        // ===== ★3.1.48 主 composer 豆包化：行数分档自适应 + 展开/收起大编辑面板 =====
        E._cwAutoGrowComposer = function _cwAutoGrowComposer(ta) {
          try {
            if (!ta) return;
            const composer = E.doc.getElementById('composer');
            if (!composer) return;
            const cs = E.doc.defaultView.getComputedStyle(ta);
            const lh = parseFloat(cs.lineHeight) || (parseFloat(cs.fontSize) || 15) * 1.5;
            const padY = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
            const expanded = composer.classList.contains('is-expanded');
            if (expanded) {
              // 展开态：textarea 弹性填满大面板，内部滚动
              ta.style.height = '';
              ta.style.overflowY = 'auto';
              composer.classList.add('can-expand');
              return;
            }
            // 内嵌态：先 auto 测完整内容高，按行数分档（1 行基础 / 2 行增高 / 3 行封顶+展开钮 / >3 行滚动）
            ta.style.height = 'auto';
            const contentH = ta.scrollHeight;
            const lines = Math.max(1, Math.round((contentH - padY) / lh));
            const MAX_LINES = 3;
            const maxH = padY + lh * MAX_LINES;
            if (lines <= 1) {
              ta.style.height = (padY + lh) + 'px';
              ta.style.overflowY = 'hidden';
              composer.classList.remove('can-expand');
            } else if (lines === 2) {
              ta.style.height = (padY + lh * 2) + 'px';
              ta.style.overflowY = 'hidden';
              composer.classList.remove('can-expand');
            } else {
              ta.style.height = maxH + 'px';
              const over = contentH > maxH + 1;
              ta.style.overflowY = over ? 'auto' : 'hidden';
              composer.classList.add('can-expand');
            }
          } catch (_e) {}
        };
  E._cwSetComposerExpandIcon = function _cwSetComposerExpandIcon(open) {
          const btn = E.doc.getElementById('cwComposerExpandBtn');
          if (!btn) return;
          try { btn.innerHTML = svgIcon(open ? 'shrink' : 'expand', 18); } catch (_) {}
          btn.setAttribute('aria-label', open ? '收起输入区' : '展开输入区');
          btn.title = open ? '收起输入区' : '展开输入区';
        };
  E._cwFlipReducedMotion = function _cwFlipReducedMotion() {
          try { return !!(E.doc.defaultView && E.doc.defaultView.matchMedia && E.doc.defaultView.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (_) { return false; }
        };

        // 移动竖屏（与 CSS @media(max-width:480px) 一致）：展开/收起走底部锚定的 FLIP 几何扩展；PC 仍用原 FLIP 居中大卡
        E._cwIsMobileComposer = function _cwIsMobileComposer() {
          try { return !!(E.doc.defaultView && E.doc.defaultView.matchMedia && E.doc.defaultView.matchMedia('(max-width:480px)').matches); } catch (_) { return false; }
        };

        // 移动三栏：聊天栏 .chat-panel 靠 transform 滑入可见，展开时必须保留该 transform（解除会让聊天栏横向跳回屏外）；
        // composer 展开为 fixed 浮层时包含块即 .chat-panel，FLIP 坐标需换算为相对 .chat-panel；
        // 同时锁定 .chat-input-area 占位高度，避免 composer 脱流后消息滚动区纵向重排（聊天界面全程不动）
        E._cwMobileComposerContext = function _cwMobileComposerContext(composer) {
          try {
            const cp = composer.closest ? composer.closest('.chat-panel') : null;
            if (!cp) return null;
            const cia = composer.closest ? composer.closest('.chat-input-area') : null;
            return {
              cp: cp, cia: cia,
              rel: function (r) { const cr = cp.getBoundingClientRect(); const rx = typeof r.x === 'number' ? r.x : r.left; const ry = typeof r.y === 'number' ? r.y : r.top; const rw = typeof r.w === 'number' ? r.w : r.width; const rh = typeof r.h === 'number' ? r.h : r.height; return { x: rx - cr.left, y: ry - cr.top, w: rw, h: rh }; }
            };
          } catch (_) { return null; }
        };
  E._cwLockMobileInputArea = function _cwLockMobileInputArea(cia) {
          if (!cia) return;
          try { if (!cia.__cwLockedH) { cia.__cwLockedH = cia.offsetHeight; cia.style.height = cia.__cwLockedH + 'px'; } } catch (_) {}
        };
  E._cwUnlockMobileInputArea = function _cwUnlockMobileInputArea(cia) {
          if (!cia) return;
          try { if (cia.__cwLockedH) { cia.style.height = ''; delete cia.__cwLockedH; } } catch (_) {}
        };

        // 遮罩与 composer 必须处于同一堆叠上下文，否则 mask(z-1240) 会盖住被困在嵌套上下文里的 composer(z-1250)，
        // 导致收起钮/文本区被遮罩拦截。3.1.55 真机回归：移动 .chat-panel 的滑入 transform 会形成独立堆叠上下文，
        // 仅挂 .app 时 mask 跨容器盖住整个移动面板（按钮与输入框的触摸实际落在透明遮罩上，表现为按钮点不动、键盘呼不出）。
        // 移动：composer 相对 .chat-panel 浮层且 .chat-panel 有 transform，mask 必须挂进 .chat-panel 同一上下文；
        // PC：.chat-panel 无 transform，挂 .app（isolation:isolate）保持全屏压暗遮罩与 composer 同上下文。
        E._cwFlipMountRoot = function _cwFlipMountRoot() {
          const composer = E.doc.getElementById('composer');
          if (composer && composer.closest) {
            if (E._cwIsMobileComposer()) { const cp = composer.closest('.chat-panel'); if (cp) return cp; }
            const app = composer.closest('.app'); if (app) return app;
          }
          return E.doc.body;
        };
  E._cwFlipRect = function _cwFlipRect(el) {
          const r = el.getBoundingClientRect();
          return { x: r.left, y: r.top, w: r.width, h: r.height };
        };
  E._cwFlipClearInline = function _cwFlipClearInline(composer) {
          if (!composer) return;
          composer.style.left = ''; composer.style.top = ''; composer.style.width = ''; composer.style.height = '';
          composer.style.right = ''; composer.style.bottom = ''; composer.style.transform = ''; composer.style.margin = ''; composer.style.position = '';
          composer.style.paddingTop = ''; composer.style.paddingRight = ''; composer.style.paddingBottom = ''; composer.style.paddingLeft = '';
          composer.style.borderRadius = ''; composer.style.boxShadow = '';
          composer.__cwFlipAnim = null;
        };
  E._cwFlipCancel = function _cwFlipCancel(composer) {
          if (!composer) return;
          if (composer.__cwFlipTimer) { clearTimeout(composer.__cwFlipTimer); composer.__cwFlipTimer = null; }
          if (composer.__cwFlipAnim) { try { composer.__cwFlipAnim.cancel(); } catch (_) {} composer.__cwFlipAnim = null; }
          E._cwFlipClearInline(composer);
        };
  E._cwFlipLock = function _cwFlipLock(composer, r) {
          composer.style.position = 'fixed';
          composer.style.left = r.x + 'px'; composer.style.top = r.y + 'px';
          composer.style.width = r.w + 'px'; composer.style.height = r.h + 'px';
          composer.style.right = 'auto'; composer.style.bottom = 'auto';
          composer.style.transform = 'none'; composer.style.margin = '0';
        };

        // WAAPI 几何 FLIP：从 from 平滑变形到 to（位置/尺寸/圆角/内边距），fill both，结束后由 onDone 清内联交还 class
        E._cwFlipAnimate = function _cwFlipAnimate(composer, from, to, opts) {
          opts = opts || {};
          const dur = opts.duration || 320;
          const ease = opts.easing || 'cubic-bezier(.32,.72,0,1)';
          const pad = function (p) { return p ? { paddingTop: p.t, paddingRight: p.r, paddingBottom: p.b, paddingLeft: p.l } : {}; };
          const kf = [
            Object.assign({ left: from.x + 'px', top: from.y + 'px', width: from.w + 'px', height: from.h + 'px', borderRadius: from.radius || '' }, pad(from.pad)),
            Object.assign({ left: to.x + 'px', top: to.y + 'px', width: to.w + 'px', height: to.h + 'px', borderRadius: to.radius || '' }, pad(to.pad))
          ];
          E._cwFlipLock(composer, from);
          void composer.offsetWidth;
          let anim;
          try { anim = composer.animate(kf, { duration: dur, easing: ease, fill: 'both' }); } catch (_) { if (opts.onDone) opts.onDone(); return; }
          composer.__cwFlipAnim = anim;
          const finish = function () {
            if (composer.__cwFlipAnim === anim) composer.__cwFlipAnim = null;
            if (composer.__cwFlipTimer) { clearTimeout(composer.__cwFlipTimer); composer.__cwFlipTimer = null; }
            try { anim.cancel(); } catch (_) {}
            if (opts.onDone) opts.onDone();
          };
          anim.onfinish = finish;
          anim.oncancel = function () { if (composer.__cwFlipAnim === anim) composer.__cwFlipAnim = null; };
          composer.__cwFlipTimer = setTimeout(finish, dur + 180);
        };
  E._cwOpenComposerExpand = function _cwOpenComposerExpand() {
          const composer = E.doc.getElementById('composer');
          if (!composer) return;
          const ta = E.doc.getElementById('chatInput');
          // 收起动画进行中又点开：取消收起并立即恢复展开终态（含遮罩/图标/全屏标记）
          const wasClosing = composer.classList.contains('is-closing') || !!composer.__cwFlipAnim;
          if (wasClosing) {
            E._cwFlipCancel(composer);
            composer.classList.remove('is-closing');
            try { E.doc.documentElement.classList.add('cw-composer-fullscreen'); } catch (_) {}
            const root0 = E._cwFlipMountRoot();
            const mask0 = E.doc.getElementById('cwComposerExpandMask');
            if (mask0) { if (mask0.parentElement !== root0) root0.appendChild(mask0); mask0.classList.add('is-open'); }
            E._cwSetComposerExpandIcon(true);
            requestAnimationFrame(function () { try { E._cwAutoGrowComposer(ta); if (ta) { ta.scrollTop = 0; ta.focus(); } } catch (_) {} });
            return;
          }
          if (composer.classList.contains('is-expanded')) return;
          // 移动竖屏：保留聊天栏 transform，composer 相对 .chat-panel 从底部输入栏向上 FLIP 扩展；锁输入区占位保证聊天区不动
          if (E._cwIsMobileComposer()) {
            const ctxM = E._cwMobileComposerContext(composer);
            const r0 = E._cwFlipRect(composer);
            const cs0 = E.doc.defaultView.getComputedStyle(composer);
            const pad0 = { t: cs0.paddingTop, r: cs0.paddingRight, b: cs0.paddingBottom, l: cs0.paddingLeft };
            const rad0 = cs0.borderTopLeftRadius;
            if (ctxM) E._cwLockMobileInputArea(ctxM.cia);
            composer.classList.add('is-expanded');
            try { E.doc.documentElement.classList.add('cw-composer-fullscreen'); } catch (_) {}
            // 3.1.54：键盘已呼出时，展开瞬间在同一用户手势内保持焦点，避免 composer 切 fixed / 几何动画导致失焦收键盘；onDone 不再重复 focus
            const keepKeyboardM = !!(ta && (E.doc.activeElement === ta || composer.__cwTaFocusedBefore));
            if (keepKeyboardM) { try { ta.focus({ preventScroll: true }); } catch (_) { try { ta.focus(); } catch (_2) {} } }
            composer.__cwTaFocusedBefore = false;
            const rootM = E._cwFlipMountRoot();
            const maskM = E.doc.getElementById('cwComposerExpandMask');
            if (maskM) { if (maskM.parentElement !== rootM) rootM.appendChild(maskM); maskM.classList.add('is-open'); }
            E._cwSetComposerExpandIcon(true);
            const focusM = function () { requestAnimationFrame(function () {
              try { E._cwAutoGrowComposer(ta); } catch (_) {}
              // 3.1.54：键盘仍在（焦点未丢）时不重复 focus，避免软键盘先收再弹 / 页面跳动；仅在失焦时补聚焦
              if (ta && E.doc.activeElement !== ta) { try { ta.scrollTop = 0; ta.focus({ preventScroll: true }); } catch (_) { try { ta.focus(); } catch (_2) {} } }
            }); };
            if (E._cwFlipReducedMotion() || !composer.animate || !ctxM) { focusM(); return; }
            const r1 = E._cwFlipRect(composer);
            const cs1 = E.doc.defaultView.getComputedStyle(composer);
            const pad1 = { t: cs1.paddingTop, r: cs1.paddingRight, b: cs1.paddingBottom, l: cs1.paddingLeft };
            const rad1 = cs1.borderTopLeftRadius;
            const fromM = ctxM.rel(r0), toM = ctxM.rel(r1);
            const validM = fromM.w > 10 && fromM.h > 10 && toM.w > 10 && toM.h > 10;
            if (!validM) { focusM(); return; }
            E._cwFlipAnimate(composer,
              { x: fromM.x, y: fromM.y, w: fromM.w, h: fromM.h, radius: rad0, pad: pad0 },
              { x: toM.x, y: toM.y, w: toM.w, h: toM.h, radius: rad1, pad: pad1 },
              { duration: 340, easing: 'cubic-bezier(.32,.72,0,1)', onDone: function () { E._cwFlipClearInline(composer); focusM(); } });
            return;
          }
          const r0 = E._cwFlipRect(composer);
          const cs0 = E.doc.defaultView.getComputedStyle(composer);
          const pad0 = { t: cs0.paddingTop, r: cs0.paddingRight, b: cs0.paddingBottom, l: cs0.paddingLeft };
          const rad0 = cs0.borderTopLeftRadius;
          composer.classList.add('is-expanded');
          try { E.doc.documentElement.classList.add('cw-composer-fullscreen'); } catch (_) {}
          const root = E._cwFlipMountRoot();
          const mask = E.doc.getElementById('cwComposerExpandMask');
          if (mask) { if (mask.parentElement !== root) root.appendChild(mask); mask.classList.add('is-open'); }
          E._cwSetComposerExpandIcon(true);
          const r1 = E._cwFlipRect(composer);
          const cs1 = E.doc.defaultView.getComputedStyle(composer);
          const pad1 = { t: cs1.paddingTop, r: cs1.paddingRight, b: cs1.paddingBottom, l: cs1.paddingLeft };
          const rad1 = cs1.borderTopLeftRadius;
          const valid = r0.w > 10 && r0.h > 10 && r1.w > 10 && r1.h > 10;
          const focus = function () { requestAnimationFrame(function () { try { E._cwAutoGrowComposer(ta); if (ta) { ta.scrollTop = 0; ta.focus(); } } catch (_) {} }); };
          if (E._cwFlipReducedMotion() || !valid || !composer.animate) { focus(); return; }
          E._cwFlipAnimate(composer,
            { x: r0.x, y: r0.y, w: r0.w, h: r0.h, radius: rad0, pad: pad0 },
            { x: r1.x, y: r1.y, w: r1.w, h: r1.h, radius: rad1, pad: pad1 },
            { duration: 340, easing: 'cubic-bezier(.32,.72,0,1)', onDone: function () { E._cwFlipClearInline(composer); focus(); } });
        };
  E._cwCloseComposerExpand = function _cwCloseComposerExpand() {
          const composer = E.doc.getElementById('composer');
          if (!composer || !composer.classList.contains('is-expanded') || composer.classList.contains('is-closing')) return;
          const ta = E.doc.getElementById('chatInput');
          if (composer.__cwFlipAnim) E._cwFlipCancel(composer);
          // 移动竖屏：相对 .chat-panel 反向 FLIP 缩回底部输入栏；输入区占位锁在收尾 _cwFinishComposerClose 解除
          if (E._cwIsMobileComposer()) {
            const ctxM = E._cwMobileComposerContext(composer);
            const r1 = E._cwFlipRect(composer);
            const cs1 = E.doc.defaultView.getComputedStyle(composer);
            const pad1 = { t: cs1.paddingTop, r: cs1.paddingRight, b: cs1.paddingBottom, l: cs1.paddingLeft };
            const rad1 = cs1.borderTopLeftRadius;
            // 临时移除展开态回内嵌测量目标几何（cia 占位锁仍在，位置稳定），同步恢复浏览器不渲染
            composer.classList.remove('is-expanded');
            try { E._cwAutoGrowComposer(ta); } catch (_) {}
            void composer.offsetWidth;
            const r0 = E._cwFlipRect(composer);
            const cs0 = E.doc.defaultView.getComputedStyle(composer);
            const pad0 = { t: cs0.paddingTop, r: cs0.paddingRight, b: cs0.paddingBottom, l: cs0.paddingLeft };
            const rad0 = cs0.borderTopLeftRadius;
            composer.classList.add('is-expanded');
            composer.classList.add('is-closing');
            const maskM = E.doc.getElementById('cwComposerExpandMask');
            if (maskM) maskM.classList.remove('is-open');
            E._cwSetComposerExpandIcon(false);
            if (E._cwFlipReducedMotion() || !composer.animate || !ctxM) { E._cwFinishComposerClose(); return; }
            const fromM = ctxM.rel(r1), toM = ctxM.rel(r0);
            const validM = fromM.w > 10 && fromM.h > 10 && toM.w > 10 && toM.h > 10;
            if (!validM) { E._cwFinishComposerClose(); return; }
            E._cwFlipAnimate(composer,
              { x: fromM.x, y: fromM.y, w: fromM.w, h: fromM.h, radius: rad1, pad: pad1 },
              { x: toM.x, y: toM.y, w: toM.w, h: toM.h, radius: rad0, pad: pad0 },
              { duration: 300, easing: 'cubic-bezier(.55,.06,.68,.19)', onDone: function () { E._cwFinishComposerClose(); } });
            return;
          }
          const r1 = E._cwFlipRect(composer);
          const cs1 = E.doc.defaultView.getComputedStyle(composer);
          const pad1 = { t: cs1.paddingTop, r: cs1.paddingRight, b: cs1.paddingBottom, l: cs1.paddingLeft };
          const rad1 = cs1.borderTopLeftRadius;
          // 临时移除展开态测量内嵌目标位置/尺寸（同步恢复，浏览器不渲染，无闪烁）
          composer.classList.remove('is-expanded');
          try { E._cwAutoGrowComposer(ta); } catch (_) {}
          void composer.offsetWidth;
          const r0 = E._cwFlipRect(composer);
          const cs0 = E.doc.defaultView.getComputedStyle(composer);
          const pad0 = { t: cs0.paddingTop, r: cs0.paddingRight, b: cs0.paddingBottom, l: cs0.paddingLeft };
          const rad0 = cs0.borderTopLeftRadius;
          composer.classList.add('is-expanded');
          composer.classList.add('is-closing');
          const mask = E.doc.getElementById('cwComposerExpandMask');
          if (mask) mask.classList.remove('is-open');
          E._cwSetComposerExpandIcon(false);
          const valid = r0.w > 10 && r0.h > 10 && r1.w > 10 && r1.h > 10;
          if (E._cwFlipReducedMotion() || !valid || !composer.animate) { E._cwFinishComposerClose(); return; }
          E._cwFlipAnimate(composer,
            { x: r1.x, y: r1.y, w: r1.w, h: r1.h, radius: rad1, pad: pad1 },
            { x: r0.x, y: r0.y, w: r0.w, h: r0.h, radius: rad0, pad: pad0 },
            { duration: 300, easing: 'cubic-bezier(.55,.06,.68,.19)', onDone: function () { E._cwFinishComposerClose(); } });
        };

        // 收起动画收尾：移除展开/收起 class、遮罩与全屏标记，恢复内嵌自适应
        E._cwFinishComposerClose = function _cwFinishComposerClose() {
          const composer = E.doc.getElementById('composer');
          if (!composer) return;
          if (composer.__cwFlipTimer) { clearTimeout(composer.__cwFlipTimer); composer.__cwFlipTimer = null; }
          if (composer.__cwFlipAnim) { try { composer.__cwFlipAnim.cancel(); } catch (_) {} composer.__cwFlipAnim = null; }
          // 先撤展开状态（回内嵌文档流），再清内联几何，避免动画终态 cancel 瞬间闪回展开态
          composer.classList.remove('is-closing');
          composer.classList.remove('is-expanded');
          try { E.doc.documentElement.classList.remove('cw-composer-fullscreen'); } catch (_) {}
          const mask = E.doc.getElementById('cwComposerExpandMask');
          if (mask) mask.classList.remove('is-open');
          // 解除移动输入区占位锁，恢复 .chat-input-area 由内容自适应（PC 未加锁时为空操作）
          const ciaClose = composer.closest ? composer.closest('.chat-input-area') : null;
          E._cwUnlockMobileInputArea(ciaClose);
          E._cwFlipClearInline(composer);
          const ta = E.doc.getElementById('chatInput');
          requestAnimationFrame(function () { try { E._cwAutoGrowComposer(ta); } catch (_) {} });
        };
  E._cwToggleComposerExpand = function _cwToggleComposerExpand() {
          const composer = E.doc.getElementById('composer');
          if (!composer) return;
          // 收起动画进行中再点视为重新展开；展开/静止态点击则收起
          if (composer.classList.contains('is-expanded') && !composer.classList.contains('is-closing')) E._cwCloseComposerExpand();
          else E._cwOpenComposerExpand();
        };
  E._cwInitComposerExpand = function _cwInitComposerExpand() {
          try {
            const composer = E.doc.getElementById('composer');
            if (!composer) return;
            let btn = E.doc.getElementById('cwComposerExpandBtn');
            if (!btn) {
              btn = E.doc.createElement('button');
              btn.type = 'button';
              btn.id = 'cwComposerExpandBtn';
              btn.className = 'cw-composer-expand';
              btn.setAttribute('aria-label', '展开输入区');
              btn.title = '展开输入区';
              try { btn.innerHTML = svgIcon('expand', 18); } catch (_) {}
              composer.appendChild(btn);
            }
            if (!btn.__cwBound) {
              btn.__cwBound = true;
              // 3.1.54：按下展开/收起钮时阻止按钮抢焦点（mousedown 默认会把焦点从输入框移到按钮，移动端导致软键盘先收起、动画结束后再 focus 重弹）
              btn.addEventListener('mousedown', function (e) {
                try {
                  const ta0 = E.doc.getElementById('chatInput');
                  if (ta0 && E.doc.activeElement === ta0) composer.__cwTaFocusedBefore = true;
                  e.preventDefault();
                } catch (_) {}
              });
              btn.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); E._cwToggleComposerExpand(); });
            }
            let mask = E.doc.getElementById('cwComposerExpandMask');
            if (!mask) {
              mask = E.doc.createElement('div');
              mask.id = 'cwComposerExpandMask';
              mask.className = 'cw-composer-expand-mask';
              // 初始挂载根与展开时一致（移动 .chat-panel / PC .app），避免首次展开前 mask 落在错误堆叠上下文
              const maskRoot = E._cwFlipMountRoot();
              maskRoot.appendChild(mask);
            }
            if (!mask.__cwBound) {
              mask.__cwBound = true;
              // 3.1.54：遮罩仅作视觉层与点击拦截，不再点击收起；展开态仅允许通过右上角缩放按钮收起，避免误触（Esc 仍保留给 PC 键盘）
            }
            if (!E.doc.__cwComposerEscBound) {
              E.doc.__cwComposerEscBound = true;
              E.doc.addEventListener('keydown', function (e) {
                if (!e || e.key !== 'Escape') return;
                const sheet = E.doc.getElementById('cwPlusSheet');
                if (sheet && sheet.classList.contains('is-open')) return; // 先让加号面板处理 Esc
                const composer = E.doc.getElementById('composer');
                if (composer && composer.classList.contains('is-expanded')) { e.preventDefault(); E._cwCloseComposerExpand(); }
              });
            }
            // 初始化一次高度（草稿恢复 / 历史输入）
            requestAnimationFrame(function () { try { E._cwAutoGrowComposer(E.doc.getElementById('chatInput')); } catch (_) {} });
          } catch (_e) {}
        };
  E.updateSendBtnPulse = function updateSendBtnPulse() {
          const input = E.doc.getElementById('chatInput');
          const btn = E.doc.getElementById('sendBtn');
          if (!input || !btn) return;
          let hasAttachments = false;
          try { hasAttachments = (E.pendingChatFiles && E.pendingChatFiles.length > 0) || !!E.pendingChatImage; } catch (_) {}
          const hasContent = input.value.trim().length > 0 || hasAttachments;
          // ★3.1.47 胶囊 composer：有内容时展开蓝色发送钮并让 ⊕ 左移（生成中由 .is-busy 常驻）
          try {
            const _composer = E.doc.getElementById('composer');
            if (_composer) _composer.classList.toggle('has-text', !!hasContent);
          } catch (_) {}
          // 不再对发送键做持续 box-shadow 呼吸动画：大面积重绘、在移动端尤其耗电。
          btn.classList.remove('send-btn-pulse');
          // 生成中按钮是“长按停止”，即使输入框为空也保持可操作。
          const _stopMode = (typeof E.isGenerating !== 'undefined' && E.isGenerating);
          btn.setAttribute('aria-disabled', _stopMode ? 'false' : ((!hasContent || btn.disabled) ? 'true' : 'false'));
        };


        // ===== 导入模态框 =====
        E.showImportModal = function showImportModal() {
          const h = '<div class="modal" id="importModal">' +
            '<div class="modal-content">' +
            '<h3 style="color:var(--accent-deep);margin-bottom:4px;font-size:1em;display:inline-flex;align-items:center;gap:7px">' + svgIcon('download', 17) + ' 导入角色卡</h3>' +
            '<p style="font-size:.78em;color:var(--ink-soft);margin-bottom:8px">导入现有角色卡继续编辑，支持chara_card_v2/v3格式</p>' +
            '<div class="import-tabs">' +
            '<div class="import-tab active" data-tab="paste">' + svgIcon('clipboard', 14) + ' 粘贴JSON</div>' +
            '<div class="import-tab" data-tab="file">' + svgIcon('folderOpen', 14) + ' 选择文件</div>' +
            '</div>' +
            '<div id="importTabPaste">' +
            '<textarea class="chat-input" id="importTextarea" placeholder="在此粘贴角色卡JSON..." rows="8" style="min-height:120px;font-family:var(--font-mono);font-size:.75em"></textarea>' +
            '</div>' +
            '<div id="importTabFile" style="display:none">' +
            '<div class="import-dropzone" id="importDropzone">' +
            '<div class="dz-icon">' + svgIcon('folderOpen', 36) + '</div>' +
            '<div class="dz-text">点击选择文件或拖拽 JSON / PNG 角色卡到此处<br><span style="font-size:.85em;opacity:.75">支持 .json 角色卡 与 .png 角色卡（SillyTavern/酒馆导出格式，自动识别内置卡数据）</span></div>' +
            '<input type="file" id="importFile" accept=".json,application/json,.png,image/png" style="display:none">' +
            '</div>' +
            '<div id="importFileInfo" style="font-size:.72em;color:var(--ink-soft);text-align:center;display:none"></div>' +
            '</div>' +
            '<div class="modal-actions">' +
            '<button class="btn btn-ghost" id="importCloseBtn">取消</button>' +
            '<button class="btn btn-primary" id="importConfirmBtn">' + svgIcon('check', 15) + ' 导入并开始</button>' +
            '</div>' +
            '</div></div>';
          const tmp = E.doc.createElement('div');
          tmp.innerHTML = h;
          const modalEl = tmp.firstElementChild;
          E.doc.body.appendChild(modalEl);
          modalEl.addEventListener('click', function(e) {
            if (e.target === modalEl) modalEl.remove();
          });
          E.doc.getElementById('importCloseBtn').addEventListener('click', function() {
            modalEl.remove();
          });

          const tabs = modalEl.querySelectorAll('.import-tab');
          tabs.forEach(function(t) {
            t.addEventListener('click', function() {
              tabs.forEach(function(x) {
                x.classList.remove('active');
              });
              t.classList.add('active');
              const tab = t.getAttribute('data-tab');
              E.doc.getElementById('importTabPaste').style.display = tab === 'paste' ? 'block' : 'none';
              E.doc.getElementById('importTabFile').style.display = tab === 'file' ? 'block' : 'none';
            });
          });

          const dz = E.doc.getElementById('importDropzone');
          const fileInput = E.doc.getElementById('importFile');
          if (dz && fileInput) {
            dz.addEventListener('click', function() {
              fileInput.click();
            });
            fileInput.addEventListener('change', function(e) {
              const file = e.target.files && e.target.files[0];
              if (file) E.handleImportFile(file);
            });
          }

          E.doc.getElementById('importConfirmBtn').addEventListener('click', async function() {
            const text = E.doc.getElementById('importTextarea').value.trim();
            if (!text) {
              showToast('请粘贴JSON内容或选择文件', 'warning');
              return;
            }
            try {
              const data = JSON.parse(text);
              const _ok = await E.importCardData(data);
              if (_ok !== false) modalEl.remove();
            } catch (e) {
              showToast('JSON解析失败: ' + e.message, 'error');
            }
          });
        };


        // ★PNG 角色卡解析：兼容两种格式——
        //   ①新版官方标准：JSON(base64) 存在 PNG tEXt chunk 内（keyword="chara"，SillyTavern 1.12+）
        //   ②旧版：JSON(base64) 追加在 IEND chunk 之后
        E.parsePngCharacterCard = function parsePngCharacterCard(arrayBuffer) {
          const _decodeB64ToJson = function(b64) {
            if (!b64) return null;
            let decoded = null;
            try {
              let s = b64.replace(/-/g, '+').replace(/_/g, '/');
              while (s.length % 4) s += '=';
              const binStr = atob(s);
              const bytes2 = new Uint8Array(binStr.length);
              for (let i = 0; i < binStr.length; i++) bytes2[i] = binStr.charCodeAt(i);
              try { decoded = new TextDecoder('utf-8').decode(bytes2); }
              catch (_tdErr) { decoded = binStr; }
            } catch (_b64Err) { return null; }
            if (!decoded) return null;
            try {
              const obj = JSON.parse(decoded);
              if (obj && typeof obj === 'object') return obj;
            } catch (_jsonErr) { return null; }
            return null;
          };
          try {
            const bytes = new Uint8Array(arrayBuffer);
            if (bytes.length < 24) return null;
            // PNG magic: 89 50 4E 47 0D 0A 1A 0A
            const magic = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];
            for (let i = 0; i < 8; i++) if (bytes[i] !== magic[i]) return null;

            // ① 遍历 PNG chunks 找 tEXt（keyword=chara），新版官方标准
            let idx = 8;
            while (idx + 8 < bytes.length) {
              const len = ((bytes[idx] << 24) | (bytes[idx + 1] << 16) | (bytes[idx + 2] << 8) | bytes[idx + 3]) >>> 0;
              const type = String.fromCharCode(bytes[idx + 4], bytes[idx + 5], bytes[idx + 6], bytes[idx + 7]);
              const dataStart = idx + 8;
              if (type === 'IEND') break;
              if (type === 'tEXt' && len > 0 && dataStart + len <= bytes.length) {
                const chunkData = bytes.slice(dataStart, dataStart + len);
                let nulIdx = -1;
                for (let k = 0; k < chunkData.length; k++) if (chunkData[k] === 0) { nulIdx = k; break; }
                if (nulIdx > 0) {
                  let kw = '';
                  for (let k = 0; k < nulIdx && k < 80; k++) kw += String.fromCharCode(chunkData[k]);
                  const kwLower = kw.toLowerCase();
                  if (kwLower === 'chara' || kwLower === 'character' || kwLower === 'card' || kwLower === 'ccv3' || kwLower === 'sillytavern') {
                    let txt = '';
                    for (let k = nulIdx + 1; k < chunkData.length; k++) txt += String.fromCharCode(chunkData[k]);
                    const obj = _decodeB64ToJson(txt);
                    if (obj) return obj;
                    // 可能直接是 JSON（非 base64）
                    try {
                      const o2 = JSON.parse(txt);
                      if (o2 && typeof o2 === 'object') return o2;
                    } catch (_e2) {}
                  }
                }
              }
              idx = dataStart + len + 4; // +4 CRC
              if (len > 100000000) return null; // 防异常长度死循环
            }

            // ② IEND 之后追加的 base64 JSON（旧版）
            const iendSig = [0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4E, 0x44, 0xAE, 0x42, 0x60, 0x82];
            let iendIdx = -1;
            for (let i = 0; i < bytes.length - 12; i++) {
              let match = true;
              for (let j = 0; j < 12; j++) if (bytes[i + j] !== iendSig[j]) { match = false; break; }
              if (match) { iendIdx = i; break; }
            }
            if (iendIdx < 0) return null;
            const rest = bytes.slice(iendIdx + 12);
            if (rest.length < 8) return null;
            let bin = '';
            for (let i = 0; i < rest.length; i++) bin += String.fromCharCode(rest[i]);
            const b64 = bin.replace(/\s+/g, '').trim();
            if (!b64) return null;
            return _decodeB64ToJson(b64);
          } catch (_pngErr) {
            logWarn('parsePngCharacterCard', _pngErr);
            return null;
          }
        };
}

export async function run(E) {


        // ★v242 bindSendButton（从 bindEvents 抽出，依赖同闭包，签名不变）
        // ★v327.5：生成中停止键改为 1000ms 长按；短按/松手只提示，不执行 requestAbort。
        E.CW_STOP_HOLD_MS = 1000;
  E.CW_STOP_ARM_MS = 120;
  E._cwStopHoldTimer = 0;
  E._cwStopHoldRaf = 0;
  E._cwStopHoldStartedAt = 0;
  E._cwStopHoldActive = false;
  E._cwStopHoldSource = '';
  E._cwStopHoldToken = 0;
  E._cwStopPointerId = null;
  E._cwStopHoldPoint = { x: 0, y: 0 };
  E._cwStopSuppressClickUntil = 0;
  E._cwStopHintAt = 0;
  E._inputTokenTimer = null;


        // ★v205 ContextMeter：计算并显示上下文占用率（对标 deepseek-harness）
        E.CONTEXT_WINDOW_TOKENS = 128000;
   // 默认上下文窗口（可在 localStorage cw_context_window 覆盖）
        E.SYSTEM_PROMPT_ESTIMATE_TOKENS = 3000;
   // 系统提示词估算（写卡器提示词较长，含规则+格式约束）
        E._ctxCardTokensCache = { sig: '', tokens: 0 };
  E._ctxHistoryTokensCache = { sig: '', tokens: 0 };
}
