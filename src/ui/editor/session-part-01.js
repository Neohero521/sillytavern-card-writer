import { _ctxMarkEndNow } from '../../ai/context-window.js';
import { _cwInitModelBadge, _cwLsRead } from '../../ai/model.js';
import { getErrorLog, reportError } from '../../core/errors.js';
import { CARDER_VERSION } from '../../core/meta.js';
import { S } from '../../core/state.js';
import { logError, logWarn, showToast } from '../../core/toast.js';
import { _cwRemountAll } from '../../harness/cards.js';
import { CONFIG } from '../../harness/parse.js';
import { _cwMountGlobal } from '../../harness/render.js';
import { _STORE_FORMAT_VERSION } from '../../harness/store.js';
import { escHtml } from '../../render/preview.js';
import { buildShell, buildWelcome } from '../../render/shell.js';
import { _tavernFn } from '../../st/tavern-core.js';
import { svgIcon } from '../icons.js';
import { closeModal, createModalIframe } from '../modal.js';
import { _cwShowChangelogModal } from '../prompt-modal.js';
import { _bindEmbeddedSendPanel, _openSendPanel } from '../send-bind.js';
import { _sendPanelStyle } from '../send-panel.js';
export function defs(E) {


        // ========== 明暗主题 ==========
        // 优先级：localStorage('cw-theme') 显式选择 > 系统 prefers-color-scheme（默认浅色）
        E._systemPrefersDark = function _systemPrefersDark() {
          try {
            return !!(E.doc.defaultView && E.doc.defaultView.matchMedia &&
              E.doc.defaultView.matchMedia('(prefers-color-scheme: dark)').matches);
          } catch (_) {
            return false;
          }
        };
  E._resolveTheme = function _resolveTheme() {
          try {
            const saved = localStorage.getItem('cw-theme');
            if (saved === 'dark' || saved === 'light') return saved;
          } catch (_) {}
          return E._systemPrefersDark() ? 'dark' : 'light';
        };
  E._syncThemeToggleIcon = function _syncThemeToggleIcon(theme) {
          try {
            const btns = E.doc.querySelectorAll('#themeToggleBtn');
            for (let i = 0; i < btns.length; i++) {
              // ★修复：主题按钮加大加字后保留文字（原 innerHTML 只设图标会覆盖掉文字）
              btns[i].innerHTML = svgIcon(theme === 'dark' ? 'sun' : 'moon', 15) + ' 切换主题';
            }
          } catch (_) {}
        };
  E.applyTheme = function applyTheme(theme) {
          try {
            if (theme === 'dark') E.doc.documentElement.setAttribute('data-theme', 'dark');
            else if (theme === 'light') E.doc.documentElement.setAttribute('data-theme', 'light');
            else E.doc.documentElement.removeAttribute('data-theme');
            E._syncThemeToggleIcon(theme);
            // iframe 外壳带内联背景色（不走 CSS 变量），同步真实 --bg 防止暗黑下白边闪烁
            try {
              if (window.frameElement) {
                const bg = E.doc.defaultView.getComputedStyle(E.doc.documentElement).getPropertyValue('--bg').trim();
                if (bg) window.frameElement.style.background = bg;
              }
            } catch (_) {}
          } catch (e) {
            logWarn('applyTheme', e);
          }
        };


        // 当前会话的messages访问器（Agent模式：恒返回唯一会话数组）
        E.getCurrentMessages = function getCurrentMessages() {
          return E.chatSessions.card.messages;
        };
  E.setCurrentMessages = function setCurrentMessages(arr) {
          E.chatSessions.card.messages = arr;
          E.cardMessages = arr;
          E.messages = arr;
        };
  E._isEditorSessionLive = function _isEditorSessionLive() {
          if (!E._sessionAlive) return false;
          try { return !window.__cwEditorSessionId || window.__cwEditorSessionId === E._editorSessionId; } catch (_) { return true; }
        };
  E.markDirty = function markDirty() {
          for (let _di = 0; _di < arguments.length; _di++) E._dirty[arguments[_di]] = true;
          E._schedule();
        };
  E._schedule = function _schedule() {
          if (E._rafId || E._schedTimer) return;
          // rAF 与 setTimeout 竞速：先到先跑，另一条立即清掉（后台标签页 rAF 会被节流）
          E._rafId = requestAnimationFrame(function() { E._rafId = 0; E._flush(); });
          E._schedTimer = setTimeout(function() { E._schedTimer = 0; E._flush(); }, 100);
        };
  E._flush = function _flush() {
          if (E._rafId) { try { cancelAnimationFrame(E._rafId); } catch (_) {} E._rafId = 0; }
          if (E._schedTimer) { clearTimeout(E._schedTimer); E._schedTimer = 0; }
          if (!E._sessionAlive) return;
          if (E._dirty.storage)  { E._dirty.storage  = false; E.saveToStorage(); }
          if (E._dirty.progress) { E._dirty.progress = false; E.updateProgress(); }
          if (E._dirty.ctx)      { E._dirty.ctx      = false; E.updateCtxBar(); }
          if (E._dirty.actions)  { E._dirty.actions  = false; E.updateQuickActions(); }
          if (E._dirty.preview)  {
            E._dirty.preview = false;
            if (E._previewTimer) clearTimeout(E._previewTimer);
            E._previewTimer = setTimeout(function() {
              E._previewTimer = 0;
              if (E._sessionAlive) E._renderPreviewImpl();
            }, CONFIG.PREVIEW_DEBOUNCE_MS);
          }
        };
  E.clearSessionTimers = function clearSessionTimers() {
          if (E._rafId) { try { cancelAnimationFrame(E._rafId); } catch (_) {} E._rafId = 0; }
          if (E._schedTimer)  { clearTimeout(E._schedTimer);  E._schedTimer  = 0; }
          if (E._previewTimer){ clearTimeout(E._previewTimer); E._previewTimer = 0; }
          try { if (E._liteBackupTimer) { clearTimeout(E._liteBackupTimer); E._liteBackupTimer = null; } } catch (_lbtErr) {}
          try { if (E._inputTokenTimer) { clearTimeout(E._inputTokenTimer); E._inputTokenTimer = null; } } catch (_ittErr) {}
          try { if (E._inputGrowRaf != null) { cancelAnimationFrame(E._inputGrowRaf); E._inputGrowRaf = null; } } catch (_igrErr) {}
        };

        // 统一数据写入口：默认全脏（性能优化交给哨兵，避免"漏标记"新 bug 类）
        E.commitCard = function commitCard(mutator) {
          try { mutator(S.cardData); } catch (e) { logError('commitCard', e); return; }
          E.markDirty('storage', 'progress', 'ctx', 'actions', 'preview');
        };
   // 长按停止看门狗：底层请求超时未退出时强制解锁 UI（迟到结果仍丢弃）

        E.requestAbort = function requestAbort() {
          if (!E.isGenerating) return;
          if (E._abortRequested) return;
          E._abortRequested = true;
          try { window.__cwAbortRequested = true; } catch (_wa) {}

          // ① 图片 quiet 视觉请求不走 generation_id：先触发其独立 AbortController。
          try { if (typeof window.__cwVisionAbort === 'function') window.__cwVisionAbort(); } catch (_vab) {}

          // ② 文本流：优先按 generation_id 精准停止（酒馆助手 JS-Slash-Runner stopGenerationById）。
          const _genId = window.__cwCurrentGenId;
          if (_genId) {
            try {
              const _stopById = _tavernFn('stopGenerationById');
              if (_stopById) _stopById(_genId);
            } catch (e) {
              console.warn('[写卡器] stopGenerationById 调用失败，继续全局兜底停止', e);
            }
          }

          // ③ 无条件兜底：写卡器同一时间只有一个生成，且为用户主动长按停止，
          //    即使 genId 缺失 / 酒馆助手不可用 / 精准停止失败，也尝试全局停止与 ST 原生停止，
          //    避免只置 _abortRequested 标志、底层 HTTP 流仍在跑的“假停止”。
          try {
            const _stopAll = _tavernFn('stopAllGeneration');
            if (_stopAll) _stopAll();
          } catch (e2) { try { console.warn('[写卡器] stopAllGeneration 调用失败', e2); } catch (_) {} }
          try {
            const _stopNative = _tavernFn('stopGeneration');
            if (_stopNative) _stopNative();
          } catch (e3) { try { console.warn('[写卡器] stopGeneration 调用失败', e3); } catch (_) {} }

          // ④ Agent 循环一并停止（当前步网络请求已由 ②③ 中断，循环标志同步置 false）。
          try { if (E.agentLoopActive) E.stopAgentLoop(); } catch (_e) {}

          // ⑤ UI：中性“停止中”（不再使用琥珀黄脉冲），并启动看门狗兜底复位。
          const _sb = E.doc.getElementById('sendBtn');
          if (_sb) {
            try { E._cwResetStopHold(false); } catch (_holdErr) {}
            _sb.classList.add('is-aborting');
            _sb.title = '正在停止生成…';
            _sb.setAttribute('aria-label', '正在停止生成');
          }
          showToast('⏹ 正在停止生成…', 'info', 3000);

          // ⑥ 看门狗：若底层请求在 6s 内未走 finally 复位（停止函数缺失 / 请求不响应 abort），
          //    强制解除按钮锁定，避免“停止中”永久卡住；_abortRequested 仍为 true，
          //    旧请求迟到结果会在 callAIChat 检查点被丢弃，不会写入卡片。
          try { if (E._cwAbortWatchdog) clearTimeout(E._cwAbortWatchdog); } catch (_wd0) {}
          E._cwAbortWatchdog = setTimeout(function () {
            E._cwAbortWatchdog = 0;
            try {
              if (E.isGenerating || (typeof E.agentLoopActive !== 'undefined' && E.agentLoopActive)) {
                try { if (E.agentLoopActive) E.stopAgentLoop(); } catch (_wdA) {}
                try { E.setGenerating(false); } catch (_wdG) {}
                try { E.setEnabled(true); } catch (_wdE) {}
                const _sb2 = E.doc.getElementById('sendBtn');
                if (_sb2) {
                  _sb2.classList.remove('is-waiting', 'is-aborting', 'is-stop-holding');
                  _sb2.style.setProperty('--cw-stop-progress', '0%');
                }
                showToast('⏹ 已强制停止：界面已解锁，迟到的生成结果将被丢弃', 'warning', 5000);
              }
            } catch (_wdErr) {}
          }, 6000);
        };
  E.setGenerating = function setGenerating(v) {
          if (E.isGenerating === v) return;
          E.isGenerating = v;                 // 兼容旧读取点（镜像）
          E.CwStore.set('generating', v);
        };
  E.setAgentLoop = function setAgentLoop(v) {
          if (E.agentLoopActive === v) return;
          if (!v && E.agentLoopActive) { try { _ctxMarkEndNow(); } catch (_ctxStopEnd) {} }
          E.agentLoopActive = v;              // 兼容旧读取点（镜像）
          E.CwStore.set('agentLoop', v);
        };


        // ★ 修复 Bug2：iframe 内 window.confirm 常被浏览器/酒馆拦截 → 用 doc 内自定义 modal
        E.showWelcomeConfirmModal = function showWelcomeConfirmModal(msg, onConfirm) {
          // ✅ 修复：DOM 弹窗创建失败时降级到原生 confirm，保证用户一定看到提示
          let mask = null;
          try {
            const existing = E.doc.getElementById('welcomeConfirmModal');
            if (existing) existing.remove();
            mask = E.doc.createElement('div');
            mask.id = 'welcomeConfirmModal';
            mask.className = 'modal';
            // ★ 修复 Bug2：给遮罩与内容加**内联关键样式**，不依赖 IFRAME_CSS 即可正常显示。
            //   只要 CSS 变量可用就用变量值，不可用则回退到显式色值，保证任何环境都能看到弹窗。
            mask.style.cssText =
              'position:fixed;top:0;left:0;width:100%;height:100%;' +
              'background:rgba(27,27,28,.42);' +
              'display:flex;align-items:center;justify-content:center;' +
              'z-index:100002;pointer-events:auto;';
            mask.innerHTML =
              '<div class="modal-content" style="' +
                'max-width:540px;width:90%;' +
                'background:var(--surface,#ffffff);color:var(--ink,#1b1b1c);' +
                'border:1px solid var(--line,#e5e7eb);border-radius:12px;padding:16px;' +
                'box-shadow:0 20px 60px rgba(27,27,28,.3);' +
                'display:flex;flex-direction:column;max-height:85vh;' +
              '">' +
              '<h3 style="color:var(--accent-deep,#2f4c8f);margin:0 0 10px;font-size:1em;' +
                'display:inline-flex;align-items:center;gap:7px">' +
                svgIcon('alert', 17) + ' 请确认</h3>' +
              '<div style="white-space:pre-wrap;font-size:.86em;line-height:1.7;' +
                'color:var(--ink-soft,#43454a);max-height:340px;overflow:auto;margin-bottom:12px">' +
                escHtml(msg) + '</div>' +
              '<div class="modal-actions" style="display:flex;justify-content:flex-end;gap:8px;' +
                'padding-top:11px;border-top:1px solid var(--line-soft,#e5e7eb)">' +
                '<button class="btn btn-ghost" id="wcmCancelBtn">取消</button>' +
                '<button class="btn btn-primary" id="wcmOkBtn">' + svgIcon('check', 15) + ' 确认</button>' +
              '</div></div>';
            E.doc.body.appendChild(mask);
            // ★ 第12轮：模态打开时锁定背景滚动（关闭时解锁）
            try { E.doc.body.classList.add('modal-open'); } catch (_) {}
            // ★ 修复 Bug2：显式校验弹框已挂载到 DOM，否则抛出让 catch 走兜底
            const _verify = E.doc.getElementById('welcomeConfirmModal');
            if (!_verify || !_verify.parentNode) {
              throw new Error('弹框挂载失败（DOM 未包含 #welcomeConfirmModal）');
            }
            // ★ 修复 Bug2：强制同步一次布局 + 尺寸/可见性双重校验
            // ⚠️修复：不再检查 opacity——.modal 有 modal-fade 入场动画（from{opacity:0}），
            //   挂载瞬间 computed opacity 为 0 会被误判"不可见"导致弹窗被移除、回调永不执行。
            //   真正的不可见只由尺寸/display/visibility 判定。
            void _verify.offsetWidth;
            const _rect = _verify.getBoundingClientRect();
            const _cstyle = (E.doc.defaultView || window).getComputedStyle(_verify);
            if (_rect.width === 0 || _rect.height === 0 ||
                _cstyle.display === 'none' ||
                _cstyle.visibility === 'hidden') {
              throw new Error('弹框尺寸为0或不可见');
            }
            const close = function() {
              // ★ 第12轮：关闭时解锁背景滚动
              try { E.doc.body.classList.remove('modal-open'); } catch (_) {}
              if (mask && mask.parentNode) mask.parentNode.removeChild(mask);
            };
            // 只允许通过明确按钮关闭，遮罩点击不关闭（避免误关后用户以为"没提示"）
            const _cancelBtn = E.doc.getElementById('wcmCancelBtn');
            const _okBtn = E.doc.getElementById('wcmOkBtn');
            if (_cancelBtn) _cancelBtn.addEventListener('click', close);
            if (_okBtn) _okBtn.addEventListener('click', function() {
              close();
              try { onConfirm && onConfirm(); } catch (err) { logError('welcomeConfirm', err); }
            });
            try { if (_okBtn) _okBtn.focus(); } catch (_) {}
            return;
          } catch (e) {
            logWarn('showWelcomeConfirmModal.dom', e);
            if (mask && mask.parentNode) { try { mask.parentNode.removeChild(mask); } catch (_) {} }
            try { E.doc.body.classList.remove('modal-open'); } catch (_) {}
          }
          // ⚠️修复 Bug1/Bug2（v2）：DOM 弹窗失败时**彻底禁用 iframe 内 confirm 兜底**。
          // 根因：iframe 内 window.confirm 在沙箱 / 严格模式 / 自动化环境下会被静默处理：
          //   ① 返回 false → 无可见弹窗，用户以为"点了没反应"（Bug ② 点击开始创作没有提示）
          //   ② 返回 true  → 无可见弹窗，直接执行 onConfirm 进入聊天页，用户以为"自动进入继续上次"（Bug ①）
          // 修复：DOM 弹窗失败 → 只显示明确的错误提示，让用户重试，绝不静默执行回调。
          try { showToast('⚠️ 确认对话框无法弹出，请关闭后重新打开写卡器再试', 'error', 8000); } catch (_) {}
        };


        // ★v226 应用内确认弹窗：替代原生 window.confirm
        //   用法：const ok = await uiConfirm('消息', { title:'标题', okText:'确定', danger:true });
        //   特性：遮罩点击取消 / Esc 取消 / Enter 确认 / 自动聚焦确认按钮 / 焦点回到原处
        E.uiConfirm = function uiConfirm(msg, opts) {
          opts = opts || {};
          return new Promise(function(resolve) {
            let done = false;
            let mask = null;
            let _lastFocus = null;
            const finish = function(v) {
              if (done) return;
              done = true;
              try { E.doc.removeEventListener('keydown', _onKey, true); } catch (_) {}
              if (mask && mask.parentNode) mask.parentNode.removeChild(mask);
              try { if (_lastFocus && _lastFocus.focus) _lastFocus.focus(); } catch (_) {}
              resolve(!!v);
            };
            const _onKey = function(e) {
              if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(false); }
              else if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); finish(true); }
              else if (e.key === 'Tab') {
                // 对话框内循环焦点，避免键盘用户 Tab 到遮罩后的页面。
                const _focusables = mask ? mask.querySelectorAll('button,[href],input,select,textarea,[tabindex]:not([tabindex="-1"])') : [];
                if (!_focusables.length) return;
                const _first = _focusables[0], _last = _focusables[_focusables.length - 1];
                if (e.shiftKey && E.doc.activeElement === _first) { e.preventDefault(); _last.focus(); }
                else if (!e.shiftKey && E.doc.activeElement === _last) { e.preventDefault(); _first.focus(); }
              }
            };
            try {
              _lastFocus = E.doc.activeElement;
              mask = E.doc.createElement('div');
              mask.className = 'ui-modal';
              mask.innerHTML =
                '<div class="ui-dialog" role="dialog" aria-modal="true">' +
                '<h3>' + escHtml(opts.title || '请确认') + '</h3>' +
                '<div class="ui-dialog-body">' + escHtml(String(msg == null ? '' : msg)) + '</div>' +
                '<div class="ui-dialog-actions">' +
                '<button class="ui-btn" id="uiConfirmCancel" type="button">' + escHtml(opts.cancelText || '取消') + '</button>' +
                '<button class="ui-btn ' + (opts.danger ? 'danger' : 'primary') + '" id="uiConfirmOk" type="button">' + escHtml(opts.okText || '确定') + '</button>' +
                '</div></div>';
              E.doc.body.appendChild(mask);
              const okBtn = mask.querySelector('#uiConfirmOk');
              const cancelBtn = mask.querySelector('#uiConfirmCancel');
              if (cancelBtn) cancelBtn.addEventListener('click', function() { finish(false); });
              if (okBtn) okBtn.addEventListener('click', function() { finish(true); });
              mask.addEventListener('click', function(e) { if (e.target === mask) finish(false); });
              E.doc.addEventListener('keydown', _onKey, true);
              setTimeout(function() { try { if (okBtn) okBtn.focus(); } catch (_) {} }, 0);
            } catch (e) {
              logWarn('uiConfirm', e);
              try { resolve(!!(E.doc.defaultView || window).confirm(msg)); } catch (_) { resolve(false); }
            }
          });
        };


        // ★v227 应用内提示条：编辑器是全屏 iframe，父页面的 toastr 会被 iframe 盖住，
        //   所以所有反馈都改在 iframe 内渲染（成功/警告/错误三色 + 自动消失 + 悬停暂停 + 手动关闭）
        E.uiToast = function uiToast(msg, type, duration, opts) {
          try {
            if (!E.doc || !E.doc.body) return false;
            let layer = E.doc.getElementById('cwToastLayer');
            if (!layer) {
              layer = E.doc.createElement('div');
              layer.id = 'cwToastLayer';
              layer.className = 'cw-toast-layer';
              E.doc.body.appendChild(layer);
            }
            const kind = (type === 'success' || type === 'error' || type === 'warning') ? type : 'info';
            const iconName = kind === 'success' ? 'checkCircle' : (kind === 'error' || kind === 'warning') ? 'alert' : 'info';
            const el = E.doc.createElement('div');
            el.className = 'cw-toast ' + kind;
            el.setAttribute('role', kind === 'error' ? 'alert' : 'status');
            const _detail = (opts && opts.detail) ? String(opts.detail) : '';
            el.innerHTML =
              '<span class="cw-toast-ic">' + svgIcon(iconName, 15) + '</span>' +
              '<span class="cw-toast-text"></span>' +
              (_detail ? '<button class="cw-toast-detail" type="button">详情</button>' : '') +
              '<button class="cw-toast-close" type="button" aria-label="关闭提示">' + svgIcon('close', 12) + '</button>';
            el.querySelector('.cw-toast-text').textContent = String(msg == null ? '' : msg);
            if (_detail) {
              const dbtn = el.querySelector('.cw-toast-detail');
              let panel = null;
              if (dbtn) dbtn.addEventListener('click', function() {
                if (panel) { panel.remove(); panel = null; dbtn.textContent = '详情'; return; }
                panel = E.doc.createElement('pre');
                panel.className = 'cw-toast-detail-panel';
                panel.textContent = _detail;
                el.appendChild(panel);
                dbtn.textContent = '收起';
                // 展开详情时暂停自动消失计时
                if (timer) { clearTimeout(timer); timer = null; }
              });
            }
            layer.appendChild(el);
            while (layer.children.length > 4) layer.removeChild(layer.firstChild);
            const ttl = (typeof duration === 'number' && duration > 0) ? duration
              : (kind === 'error' ? 6500 : kind === 'warning' ? 4200 : 2600);
            let timer = null, closed = false;
            const close = function() {
              if (closed) return;
              closed = true;
              if (timer) { clearTimeout(timer); timer = null; }
              el.classList.add('out');
              setTimeout(function() { if (el.parentNode) el.remove(); }, 180);
            };
            timer = setTimeout(close, ttl);
            el.addEventListener('mouseenter', function() { if (timer) { clearTimeout(timer); timer = null; } });
            el.addEventListener('mouseleave', function() {
              if (closed || timer) return;
              // 详情面板展开时不自动关闭，给用户阅读时间
              if (el.querySelector('.cw-toast-detail-panel')) return;
              timer = setTimeout(close, 1200);
            });
            const closeBtn = el.querySelector('.cw-toast-close');
            if (closeBtn) closeBtn.addEventListener('click', close);
            return true;
          } catch (e) {
            logWarn('uiToast', e);
            return false;
          }
        };


        // ★v229 诊断报告：用户遇到问题时一键导出（版本/环境/规模/最近错误），不再靠"截个图猜"
        E.exportDiagnostics = function exportDiagnostics() {
          const _now = new Date();
          const _ents = (S.cardData.character_book && S.cardData.character_book.entries) || [];
          const _rxs = (S.cardData.extensions && S.cardData.extensions.regex_scripts) || [];
          const _scripts = (S.cardData.extensions && S.cardData.extensions.tavern_helper && S.cardData.extensions.tavern_helper.scripts) || [];
          let _cardBytes = 0;
          try { _cardBytes = JSON.stringify(S.cardData).length; } catch (_) {}
          let _storeBytes = 0;
          try { _storeBytes = (localStorage.getItem(E.STORAGE_KEY) || '').length; } catch (_) {}
          let _env = '';
          try { _env = navigator.userAgent || ''; } catch (_) {}
          const _th = (typeof window.TavernHelper !== 'undefined') ? '可用' : '缺失';
          const _gen = (typeof generate !== 'undefined' && typeof generate === 'function') ? '可用' : '缺失';
          const _lines = [];
          _lines.push('# 写卡器诊断报告');
          _lines.push('');
          _lines.push('## 基本信息');
          _lines.push('- 版本：' + CARDER_VERSION);
          _lines.push('- 时间：' + _now.toLocaleString('zh-CN'));
          _lines.push('- 浏览器：' + _env);
          _lines.push('- 运行环境：' + (window.parent !== window ? 'iframe 内' : '顶层页面'));
          _lines.push('- TavernHelper：' + _th + ' / generate：' + _gen);
          _lines.push('');
          _lines.push('## 数据规模');
          _lines.push('- 世界书条目：' + _ents.length + ' 条（常驻 ' + _ents.filter(function(e){ return e && e.constant; }).length + '）');
          _lines.push('- 正则脚本：' + _rxs.length + ' 条 / 酒馆脚本：' + _scripts.length + ' 个');
          _lines.push('- 对话消息：' + (E.getCurrentMessages() ? E.getCurrentMessages().length : 0) + ' 条');
          _lines.push('- 卡片体积：' + Math.round(_cardBytes / 1024) + ' KB');
          _lines.push('- 存档体积：' + Math.round(_storeBytes / 1024) + ' KB');
          _lines.push('- 保存状态：' + (E._saveState ? (E._saveState.kind + (E._saveState.at ? (' @' + new Date(E._saveState.at).toLocaleTimeString('zh-CN')) : '')) : '未知'));
          _lines.push('');
          _lines.push('## 最近错误（最多 20 条）');
          const _log = getErrorLog();
          if (!_log.length) {
            _lines.push('（无记录）');
          } else {
            _log.slice(-20).reverse().forEach(function(e, i) {
              _lines.push('### ' + (i + 1) + '. [' + e.code + '] ' + (e.scope || '-'));
              _lines.push('- 时间：' + new Date(e.at).toLocaleString('zh-CN'));
              _lines.push('- 摘要：' + e.message);
              if (e.detail) {
                _lines.push('- 详情：');
                _lines.push('```');
                _lines.push(String(e.detail).slice(0, 2000));
                _lines.push('```');
              }
              _lines.push('');
            });
          }
          // ★v273 诊断：最近一条 AI 消息的渲染输入/输出（定位"条目消失/没有折叠条"）
          _lines.push('## 最近一条 AI 消息渲染');
          try {
            const _d = window.__cwLastMsgDebug;
            if (!_d) {
              _lines.push('（本次会话还没有渲染过 AI 消息）');
            } else {
              _lines.push('- 时间：' + _d.at + ' / 消息索引：' + _d.msgIdx);
              _lines.push('- 内容长度：' + _d.contentLen + ' 字');
              _lines.push('- 分段类型：' + _d.types);
              _lines.push('- 渲染 HTML：' + _d.htmlLen + ' 字节 / 含折叠条：' + (_d.hasSectionBar ? '是' : '否') + ' / 异常回退：' + (_d.anomaly ? '是' : '否'));
              _lines.push('');
              _lines.push('### 内容开头（800 字）');
              _lines.push('```');
              _lines.push(_d.head || '');
              _lines.push('```');
              _lines.push('### 内容结尾（800 字）');
              _lines.push('```');
              _lines.push(_d.tail || '');
              _lines.push('```');
            }
          } catch (_dbgExpErr) {
            _lines.push('（读取诊断埋点失败：' + (_dbgExpErr && _dbgExpErr.message ? _dbgExpErr.message : _dbgExpErr) + '）');
          }
          _lines.push('');
          // ★3.1.32 思考内容通道诊断（Andy 多次反馈「思考没有」）：导出开关状态 + 最近一次 reasoning 通道埋点，
          //   区分「开关没开」与「模型/中转站未返回 reasoning」，避免被误认为开关失效。
          _lines.push('## 思考内容通道');
          try {
            _lines.push('- 显示思考开关：' + (S._cwShowReasoning ? '开' : '关'));
            const _rd = window.__cwReasoningDiag;
            if (!_rd) {
              _lines.push('- 最近一次生成：（本次会话尚无生成记录）');
            } else {
              _lines.push('- 时间：' + new Date(_rd.at).toLocaleString('zh-CN') + ' / 通道：' + (_rd.channel || '-'));
              if (_rd.agentTurn) _lines.push('- Agent 轮次：toggle=' + _rd.agentTurn.toggle + ' / finalChars=' + _rd.agentTurn.finalChars);
              _lines.push('- 实时流收到：' + (_rd.realtimeGot ? '是' : '否') + '（' + (_rd.realtimeChars || 0) + ' 字）/ 原始提取：' + (_rd.rawChars || 0) + ' 字 / 最终：' + (_rd.finalChars || 0) + ' 字 / 流式：' + (_rd.streamed ? '是' : '否'));
              if (!_rd.finalChars && !(_rd.agentTurn && _rd.agentTurn.finalChars)) {
                _lines.push('- 结论：本轮 reasoning 通道为空——通常是模型/中转站未返回思考内容；「显示思考」开关只控制显示，无法凭空生成。若模型支持深度思考，请确认中转站已开启 reasoning，并把本报告发给开发者排查。');
              }
            }
          } catch (_rdExpErr) {
            _lines.push('（读取思考诊断失败：' + (_rdExpErr && _rdExpErr.message ? _rdExpErr.message : _rdExpErr) + '）');
          }
          _lines.push('');
          const _fname = '写卡器诊断-' + _now.getFullYear() + String(_now.getMonth() + 1).padStart(2, '0') + String(_now.getDate()).padStart(2, '0') + '-' + String(_now.getHours()).padStart(2, '0') + String(_now.getMinutes()).padStart(2, '0') + '.md';
          try {
            E._exportTextFile(_fname, _lines.join('\n'), 'text/markdown');
            showToast('已导出诊断报告：' + _fname, 'success', 4000);
          } catch (_e) {
            showToast('导出诊断失败：' + (_e && _e.message ? _e.message : '未知错误'), 'error');
            logError('exportDiagnostics', _e);
          }
        };
  E._setSaveState = function _setSaveState(kind, text) {
          try {
            E._saveState = { kind: kind, at: Date.now(), text: text || '' };
            const el = E.doc.getElementById('saveState');
            if (!el) return;
            const _map = { saving: '保存中…', saved: '已保存', warning: '空间紧张', error: '保存失败' };
            const _base = text || _map[kind] || '';
            const _time = (kind === 'saved' || kind === 'warning') && E._saveState.at
              ? new Date(E._saveState.at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
              : '';
            el.textContent = _base + (_time ? ' ' + _time : '');
            el.className = 'save-state is-' + kind;
            el.title = kind === 'saved' ? '最近一次保存成功的时间' : (text || '');
          } catch (_) {}
        };


        // ★v229 模板起步：让第一屏像产品而不是空表单（点一下就把提示词填进输入框，不直接消耗 AI 调用）
        E._startFromTemplate = function _startFromTemplate(tplText) {
          const _go = async function() {
            try {
              if (!(await E.resetAllWorkForNewCard())) return;
              E.renderChatUI();
              E.addAssistantMsg('你好！我是你的全能写卡Agent 🤖\n\n请先告诉我尺度和方向，我们就可以开始创作了！');
              const _inp = E.doc.getElementById('chatInput');
              if (_inp) {
                _inp.value = tplText;
                try { E.updateCharCount(); } catch (_uc) {}
                try { _inp.focus(); } catch (_fc) {}
              }
            } catch (e) {
              logError('startFromTemplate', e, '开始创作失败：' + (e && e.message ? e.message : '未知错误'));
            }
          };
          if (E.hasSavedData()) {
            E.uiConfirm('从模板开始会清空当前保存的创作进度，确定继续吗？', {
              title: '从模板开始', okText: '继续', danger: true
            }).then(function(ok) { if (ok) _go(); });
          } else {
            _go();
          }
        };
  E.renderWelcome = function renderWelcome() {
          // ★ 明确渲染欢迎页（防止任何异常路径下渲染了聊天界面/残留DOM干扰）
          try { E.clearAgentOptionsBar(); } catch (_) {}
          E.doc.body.innerHTML = buildWelcome(svgIcon, CARDER_VERSION, E.hasSavedData);
          E.doc.getElementById('closeBtn').addEventListener('click', closeModal);
          E.doc.getElementById('startBtn').addEventListener('click', function() {
            try {
              const _entryCount = (S.cardData.character_book && S.cardData.character_book.entries || []).length;
              const _hasWorkInMemory = !!(S.cardData.name || S.cardData.description || S.cardData.first_mes || _entryCount > 0);
              const _hasSavedWork = E.hasSavedData();

              let _confirmMsg = '';
              if (_hasWorkInMemory || _hasSavedWork) {
                // ===== 有内容/存档：详细确认（包含条目数、字数、对话条数）=====
                let _cardName = S.cardData.name || '';
                let _showEntryCount = _entryCount;
                let _showDescLen = (S.cardData.description || '').length;
                let _showFirstMesLen = (S.cardData.first_mes || '').length;
                let _showMsgCount = 0;
                try { _showMsgCount = E.getCurrentMessages().length; } catch (_) {}
                if (!_hasWorkInMemory && _hasSavedWork) {
                  try {
                    const _raw = localStorage.getItem(E.STORAGE_KEY) || localStorage.getItem('modelo_char_generator_state');
                    if (_raw) {
                      const _state = JSON.parse(_raw);
                      const _cd = _state && _state.cardData;
                      if (_cd) {
                        _cardName = _cd.name || '';
                        _showEntryCount = (_cd.character_book && _cd.character_book.entries || []).length;
                        _showDescLen = (_cd.description || '').length;
                        _showFirstMesLen = (_cd.first_mes || '').length;
                      }
                      if (_state && _state.chatSessions && _state.chatSessions.card &&
                          Array.isArray(_state.chatSessions.card.messages)) {
                        _showMsgCount = _state.chatSessions.card.messages.length;
                      } else if (_state && Array.isArray(_state.cardMessages)) {
                        _showMsgCount = _state.cardMessages.length;
                      }
                    }
                  } catch (_eSaved) { logWarn('startBtn.savedSummary', _eSaved); }
                }
                _confirmMsg =
                  '⚠️ 开始新卡会清空当前所有记录，且无法恢复。\n\n' +
                  '当前卡：「' + (_cardName || '(未命名)') + '」\n' +
                  '· 条目 ' + _showEntryCount + ' 条\n' +
                  '· 描述 ' + _showDescLen + ' 字 / 开场白 ' + _showFirstMesLen + ' 字\n' +
                  '· 对话 ' + _showMsgCount + ' 条\n\n' +
                  '确定要清空并开始新卡吗？\n' +
                  '（如需保留，请先点「取消」，用右上「工作区 → 导出角色卡JSON」备份）';
              } else {
                _confirmMsg =
                  '🆕 开始创作新的角色卡？\n\n' +
                  '将进入全新的创作会话，所有内容从零开始。\n' +
                  '之后你随时可以让 Agent 生成世界观、角色、MVU变量系统、前端界面等内容。\n\n' +
                  '确定继续？';
              }
              // ★ 修复 Bug2：删除"120ms 降级到 window.parent.confirm"逻辑。
              //   根因：iframe 内 window.parent.confirm 跨域调用会抛异常，catch 分支误把 ok 设为 true
              //   直接跳过确认进入聊天页（用户看到的"没提示"）。修复后只走 DOM modal。
              E.showWelcomeConfirmModal(_confirmMsg, async function() {
                try {
                  if (!(await E.resetAllWorkForNewCard())) return;
                  E.renderChatUI();
                  E.addAssistantMsg('你好！我是你的全能写卡Agent 🤖\n\n' +
                    '在一个对话里，我可以帮你完成角色卡创作的一切：\n' +
                    '   • **角色卡主体**：世界观、角色设定、世界书条目、开场白\n' +
                    '   • **MVU变量系统**：变量结构、初始变量、更新规则等8条工作流资产 + HTML状态栏\n' +
                    '   • **前端界面**：正文美化、结构化数据面板\n' +
                    '   • **全自动托管**：直接说你的需求即可\n\n' +
                    '请先告诉我尺度和方向，我们就可以开始创作了！');
                } catch (err) {
                  logError('startBtn.onConfirm', err, '进入创作界面失败：' + (err && err.message ? err.message : '未知错误'));
                }
              });

              // 兜底：150ms 后检查 modal 是否渲染成功，若失败则主动走 iframe 内 confirm 兜底（不再静默）
              setTimeout(async function() {
                let _visible = false;
                try {
                  const m = E.doc.getElementById('welcomeConfirmModal');
                  if (m && m.parentNode) {
                    const r = m.getBoundingClientRect();
                    const cs = (E.doc.defaultView || window).getComputedStyle(m);
                    _visible = r.width > 0 && r.height > 0 && cs.display !== 'none' &&
                               cs.visibility !== 'hidden' && parseFloat(cs.opacity || '1') > 0;
                  }
                } catch (_vc) { _visible = false; }
                if (!_visible) {
                  logWarn('startBtn', '自定义确认框不可见，走兜底路径');
                  // ★ 修复 Bug2：DOM 弹框未渲染 → 主动走 iframe 内 confirm 兜底（不再静默）
                  try {
                    const _localWin = (E.doc && E.doc.defaultView) ? E.doc.defaultView : null;
                    const _localConfirm = (_localWin && typeof _localWin.confirm === 'function')
                      ? _localWin.confirm.bind(_localWin) : null;
                    if (_localConfirm) {
                      // 无内容/存档 → 直接进入新卡；有内容 → 走详细确认
                      const _entryCount2 = (S.cardData.character_book && S.cardData.character_book.entries || []).length;
                      const _hasWork2 = !!(S.cardData.name || S.cardData.description || S.cardData.first_mes || _entryCount2 > 0);
                      const _msg2 = _hasWork2
                        ? '⚠️ 开始新卡会清空当前所有记录。\n\n确定要继续吗？'
                        : '🆕 开始创作新的角色卡？\n\n将进入全新的创作会话。\n\n确定继续？';
                      if (_localConfirm(_msg2)) {
                        try {
                          if (!(await E.resetAllWorkForNewCard())) return;
                          E.renderChatUI();
                          E.addAssistantMsg('你好！我是你的全能写卡Agent 🤖\n\n请先告诉我尺度和方向，我们就可以开始创作了！');
                        } catch (_e) {
                          logError('startBtn.fallbackConfirm', _e);
                        }
                      }
                    } else {
                      showToast('⚠️ 确认对话框未能弹出，请刷新酒馆页面后重试', 'error', 8000);
                    }
                  } catch (_eCf) {
                    showToast('⚠️ 确认对话框未能弹出，请刷新酒馆页面后重试', 'error', 8000);
                  }
                }
              }, 150);
            } catch (err) {
              // ✅ 修复：捕获回调内任何异常，并给出可见提示（不再静默失败）
              logError('startBtn', err);
              try { showToast('开始创作失败：' + (err && err.message ? err.message : '未知错误'), 'error', 6000); } catch (_) {}
            }
          });
          E.doc.getElementById('importBtn').addEventListener('click', E.showImportModal);
          // ★v229 模板按钮：点一下把提示词放进输入框（不直接发请求，用户还能改）
          try {
            const _tplBtns = E.doc.querySelectorAll('.wt-chip');
            for (let _ti = 0; _ti < _tplBtns.length; _ti++) {
              _tplBtns[_ti].addEventListener('click', function() {
                E._startFromTemplate(this.getAttribute('data-tpl') || '');
              });
            }
          } catch (_tplErr) { logWarn('welcomeTemplates', _tplErr); }
          const contBtn = E.doc.getElementById('continueBtn');
          if (contBtn) {
            // ★v328.9：localStorage 指针丢失时仍从 IndexedDB 探测存档，恢复入口不能消失。
            contBtn.style.display = 'none';
            const _showContinueBtn = function(relText) {
              contBtn.innerHTML = svgIcon('folderOpen', 15) + ' 恢复上次进度' +
                (relText ? '（' + relText + '）' : '');
              contBtn.style.display = 'inline-block';
            };
            if (E.hasSavedData()) {
              _showContinueBtn(E.getSavedRelTime());
            } else {
              Promise.resolve().then(function() { return E._pickBestIdbArchive(); }).then(function(_best) {
                if (!_best) return;
                try { if (typeof E._isEditorSessionLive === 'function' && !E._isEditorSessionLive()) return; } catch (_) {}
                if (!E.doc.getElementById('continueBtn')) return;
                const _ts = Number(_best.timestamp || 0);
                let _rel = '扩展存储存档';
                if (_ts > 0) {
                  const _min = Math.floor(Math.max(0, Date.now() - _ts) / 60000);
                  if (_min < 1) _rel = '扩展存储 · 刚刚';
                  else if (_min < 60) _rel = '扩展存储 · ' + _min + ' 分钟前';
                  else {
                    const _hr = Math.floor(_min / 60);
                    _rel = _hr < 24 ? ('扩展存储 · ' + _hr + ' 小时前') :
                      ('扩展存储 · ' + Math.floor(_hr / 24) + ' 天前');
                  }
                }
                _showContinueBtn(_rel);
              }).catch(function(_probeErr) { logWarn('welcome.idbArchiveProbe', _probeErr); });
            }
            // ★ 修复 Bug1：防重入——1秒内只允许触发一次，避免连点图标时二次触发
            let _contBtnClicked = false;
            contBtn.addEventListener('click', function(e) {
              e.preventDefault();
              e.stopImmediatePropagation();
              if (_contBtnClicked) return;
              _contBtnClicked = true;
              setTimeout(function() { _contBtnClicked = false; }, 1000);
              E.showWelcomeConfirmModal(
                '📂 恢复上次的创作进度？\n\n' +
                '将读取本地存档，恢复上次的角色卡数据与聊天记录。\n\n' +
                '（若想从零开始，请点「开始创作」）',
                function() {
                  try { E.continueFromSave(); } catch (err) {
                    logError('continueFromSave', err, '恢复存档失败：' + (err && err.message ? err.message : '未知错误'));
                  }
                }
              );
            });
          }
        };


        // ★v196 流式开关：读取持久化状态（默认 on），并渲染按钮视觉
        E.getStreamMode = function getStreamMode() {
          try { return localStorage.getItem('szxq_stream_mode') || 'on'; } catch (_) { return 'on'; }
        };
  E.renderStreamToggleState = function renderStreamToggleState(btn) {
          if (!btn) return;
          const on = E.getStreamMode() !== 'off';
          btn.classList.toggle('is-active', on);
          btn.classList.toggle('is-off', !on);
          btn.setAttribute('title', on ? '流式传输：开（打字机+思维链实时流动）' : '流式传输：关（一次性返回，思维链仍折叠显示）');
          // ★修复：按钮加大加字后保留文字（原 innerHTML 只设图标会覆盖掉文字）
          btn.innerHTML = svgIcon('bolt', 16) + ' 流式传输';
        };
  E.renderChatUI = function renderChatUI() {
          E.doc.body.innerHTML = buildShell(svgIcon, CARDER_VERSION);
          // ★v329.50：切档后界面「错位且点不动」的根因之一，是重建 body 后某个初始化抛错，
          //   导致 bindEvents 没跑完（看着有界面，其实所有点击都失效，面板也停在默认叠放态）。
          //   这里兜住异常并记下来，保证后续消息渲染/面板归一化照常执行。
          try { _sendPanelStyle(); _bindEmbeddedSendPanel(); } catch (_sendPanelMountErr) {}
          try { E._setActiveMainPanel('chat'); } catch (_panelInitErr) {}
          try {
            E.bindEvents();
          } catch (_bindEvErr) {
            try { logError('renderChatUI.bindEvents', _bindEvErr, '界面事件绑定失败：' + (_bindEvErr && _bindEvErr.message ? _bindEvErr.message : _bindEvErr)); } catch (_) {}
            try { window.__cwLastRenderError = 'bindEvents: ' + (_bindEvErr && _bindEvErr.stack ? _bindEvErr.stack : _bindEvErr); } catch (_) {}
          }
          // ★v318.5：重渲染后补回待发送附件芯片（div 重建会清空预览条）
          try { E._renderPendingFiles(); } catch (_rpErr2) {}
          // ★v226：body 重建后容器是空的，清掉幂等哨兵，确保快捷动作/上下文条一定重新渲染
          //   （否则导入卡、恢复存档、重开后按钮区会空白——旧版遗留的潜在问题）
          try { E._lastActionsHtml = null; E._lastCtxHtml = null; } catch (_resetSentinel) {}
          E.applyFontScale(E._appFontScale);
          E.initWorkspaceMenu();
          E.initMoreMenu();
          E.initQuickActionsToggle();
          E.initPreviewMore();
          // ★3.1.34 左上角当前模型徽章（事件绑定 + 首次读取 + 轮询）
          try { _cwInitModelBadge(); } catch (_mbInitErr) { try { logWarn('_cwInitModelBadge', _mbInitErr); } catch (_) {} }
          // ★v234 状态订阅（只注册一次）：生成中⇄空闲、Agent循环 的界面同步交给 store
          if (!E._cwStoreBound) {
            E._cwStoreBound = true;
            try {
              E.CwStore.subscribe('generating', function (v) { try { E.setEnabled(!v); } catch (_e1) { logWarn('store.generating', _e1); } });
              E.CwStore.subscribe('agentLoop', function () {
                try { E.updateQuickActions(); } catch (_e2) { logWarn('store.agentLoop.actions', _e2); }
                try { E.updateCtxBar(); } catch (_e3) { logWarn('store.agentLoop.ctx', _e3); }
              });
            } catch (_eStoreSub) { logWarn('store.subscribe', _eStoreSub); }
          }
          E.updateCtxBar();
          E.updateQuickActions();
          E.renderPreview();
          E.updateCharCount(true);
          // ★v229：把当前保存状态画到底部（重开/导入后立刻可见"已保存 22:41"）
          try { E._setSaveState(E._saveState.kind || 'idle', E._saveState.text || ''); } catch (_ssInit) {}
          // ★v226：桌面端打开即聚焦输入框（移动端不抢焦点，避免一进来就弹键盘）
          try {
            const _mm = E.doc.defaultView && E.doc.defaultView.matchMedia ? E.doc.defaultView.matchMedia('(pointer:coarse)') : null;
            const _inp = E.doc.getElementById('chatInput');
            if (_inp && !(_mm && _mm.matches)) _inp.focus();
          } catch (_focusErr) {}
          // ★v227 滚动跟随：只有用户本来在底部时才自动跟随；上滑阅读时显示「新消息」按钮
          try {
            const _cmsg = E.doc.getElementById('chatMessages');
            if (_cmsg) _cmsg.addEventListener('scroll', function() {
              E._chatStick = E._chatNearBottom(_cmsg);
              E._showJumpPill(!E._chatStick);
            }, { passive: true });
            const _jumpBtn = E.doc.getElementById('jumpLatestBtn');
            if (_jumpBtn) _jumpBtn.addEventListener('click', function() { E.scrollChat(true); });
          } catch (_scrollInit) {}
          // ★v227 代码块复制按钮（事件委托：#chatMessages 是常驻容器，innerHTML 重建不影响监听）
          try {
            const _cmsgCopy = E.doc.getElementById('chatMessages');
            if (_cmsgCopy) _cmsgCopy.addEventListener('click', function(e) {
              const btn = e.target && e.target.closest ? e.target.closest('.code-copy-btn') : null;
              if (!btn) return;
              e.stopPropagation();
              const pre = btn.closest('pre');
              const code = pre ? pre.querySelector('code') : null;
              const txt = code ? (code.textContent || '') : '';
              try {
                const _ta = E.doc.createElement('textarea');
                _ta.value = txt;
                E.doc.body.appendChild(_ta);
                _ta.select();
                try { E.doc.execCommand('copy'); } catch (_ce) {}
                _ta.remove();
                btn.classList.add('copied');
                setTimeout(function() { btn.classList.remove('copied'); }, 1200);
                showToast('已复制代码（' + txt.length + ' 字符）', 'success');
              } catch (_copyErr) { logWarn('codeCopy', _copyErr); }
            });
          } catch (_codeCopyInit) {}
          // ContextMeter：圆形仪表点击展开 token 明细与内联压缩操作（无弹窗）
          try {
            const _cm = E.doc.getElementById('contextMeter');
            const _cmTrigger = E.doc.getElementById('contextMeterTrigger');
            const _cmCompact = E.doc.getElementById('cmCompactBtn');
            const _cmPanel = E.doc.getElementById('cmPanel');
            // 面板提升到 body，避免被 chat-panel / send-content-panel 的层叠上下文压住。
            try { if (_cmPanel && _cmPanel.parentNode !== E.doc.body) E.doc.body.appendChild(_cmPanel); } catch (_cmPortalErr) {}
            const _syncCmPanelPosition = function() {
              const cmNow = E.doc.getElementById('contextMeter');
              const panelNow = E.doc.getElementById('cmPanel');
              const trigNow = E.doc.getElementById('contextMeterTrigger');
              if (!cmNow || !panelNow || !cmNow.classList.contains('open')) return;
              const trigRect = trigNow.getBoundingClientRect();
              const win = E.doc.defaultView || window;
              const vw = Math.max(0, Number(win.innerWidth || 0));
              const vh = Math.max(0, Number(win.innerHeight || 0));
              const pw = panelNow.offsetWidth || 296;
              const ph = panelNow.offsetHeight || 0;
              const minLeft = 10;
              const maxLeft = Math.max(minLeft, vw - pw - 10);
              const targetLeft = Math.min(maxLeft, Math.max(minLeft, trigRect.left));
              let targetTop = trigRect.top - ph - 10;
              if (targetTop < 10) targetTop = Math.min(Math.max(10, vh - ph - 10), trigRect.bottom + 10);
              panelNow.style.left = Math.round(targetLeft) + 'px';
              panelNow.style.top = Math.round(Math.max(10, targetTop)) + 'px';
            };
            try { window.__cwSyncContextPanelPosition = _syncCmPanelPosition; } catch (_) {}
            if (_cmTrigger && _cm) _cmTrigger.addEventListener('click', function(e) {
              e.stopPropagation();
              try { E.updateContextMeter(); } catch (_cmUpdateErr) {}
              _cm.classList.toggle('open');
              const _isOpen = _cm.classList.contains('open');
              if (_cmPanel) _cmPanel.classList.toggle('open', _isOpen);
              _cmTrigger.setAttribute('aria-expanded', _isOpen ? 'true' : 'false');
              _syncCmPanelPosition();
            });
            if (_cmCompact && _cm) _cmCompact.addEventListener('click', async function(e) {
              e.stopPropagation();
              if (_cmCompact.disabled) return;
              const _label = _cmCompact.querySelector('span');
              const _oldText = _label ? _label.textContent : '压缩对话';
              _cmCompact.disabled = true;
              if (_label) _label.textContent = '压缩中…';
              try {
                await E._requestCompaction('manual');
              } catch (_cmCompactErr) {
                logWarn('contextMeter.compact', _cmCompactErr);
                try { showToast('压缩失败：' + (_cmCompactErr && _cmCompactErr.message || '未知错误'), 'error', 6000); } catch (_) {}
              } finally {
                _cmCompact.disabled = false;
                if (_label) _label.textContent = _oldText;
                try { E.updateContextMeter(); } catch (_cmRefreshErr) {}
              }
            });
            if (!E.doc.__cwCtxMeterOutsideBound) {
              E.doc.__cwCtxMeterOutsideBound = true;
              E.doc.addEventListener('click', function(e) {
                const cmNow = E.doc.getElementById('contextMeter');
                const panelNow = E.doc.getElementById('cmPanel');
                if (cmNow && !cmNow.contains(e.target) && !(panelNow && panelNow.contains(e.target))) {
                  cmNow.classList.remove('open');
                  if (panelNow) panelNow.classList.remove('open');
                  const trig = E.doc.getElementById('contextMeterTrigger');
                  if (trig) trig.setAttribute('aria-expanded', 'false');
                }
              });
              E.doc.addEventListener('keydown', function(e) {
                if (e.key !== 'Escape') return;
                const cmNow = E.doc.getElementById('contextMeter');
                if (!cmNow || !cmNow.classList.contains('open')) return;
                cmNow.classList.remove('open');
                const panelNow = E.doc.getElementById('cmPanel');
                if (panelNow) panelNow.classList.remove('open');
                const trig = E.doc.getElementById('contextMeterTrigger');
                if (trig) { trig.setAttribute('aria-expanded', 'false'); try { trig.focus(); } catch (_) {} }
              });
              try {
                const _cmWin = E.doc.defaultView || window;
                if (_cmWin && !_cmWin.__cwCtxMeterResizeBound) {
                  _cmWin.__cwCtxMeterResizeBound = true;
                  _cmWin.addEventListener('resize', function() {
                    try {
                      if (typeof window.__cwSyncContextPanelPosition === 'function') window.__cwSyncContextPanelPosition();
                    } catch (_cmResizeErr) {}
                  });
                }
              } catch (_cmResizeBindErr) {}
            }
          } catch (_cmInitErr) {}
        };
  E.pushWorkToast = function pushWorkToast(text, kind) {
          const layer = E.doc.getElementById('workToastLayer');
          if (!layer) return;
          const id = ++E.workToastSeed;
          const toast = E.doc.createElement('div');
          toast.className = 'work-toast ' + (kind === 'done' ? 'is-done' : 'is-working');
          toast.innerHTML = svgIcon(kind === 'done' ? 'checkCircle' : 'spinner', 18, 'wt-icon' + (kind !== 'done' ? ' ic-spin' : '')) +
            '<span class="wt-text">' + escHtml(text) + '</span>';
          layer.appendChild(toast);
          // ★ 第12轮：堆叠上限3条——超出时移除最旧的（防长任务连发提示遮挡输入区）
          try {
            while (layer.children.length > 3) {
              const _oldest = layer.children[0];
              if (_oldest) { _oldest.classList.remove('show'); _oldest.parentNode.removeChild(_oldest); }
            }
          } catch (_stErr) {}
          // 触发动画
          setTimeout(function() {
            toast.classList.add('show');
          }, 10);
          // 3秒后自动消失
          setTimeout(function() {
            toast.classList.remove('show');
            setTimeout(function() {
              if (toast.parentNode) toast.remove();
            }, 300);
          }, 3000);
        };
     // 迭代1·M1：doc 级 toggle 捕获监听的一次性绑定标志

        E.initWorkspaceMenu = function initWorkspaceMenu() {
          const btn = E.doc.getElementById('wsMenuBtn');
          const dropdown = E.doc.getElementById('wsDropdown');
          if (!btn || !dropdown) return;
          btn.addEventListener('click', function(e) {
            e.stopPropagation();
            dropdown.classList.toggle('show');
            if (dropdown.classList.contains('show')) E.renderWorkspaceMenuItems();
          });
          if (!E._docClickBound) {
            E._docClickBound = true;
            E.doc.addEventListener('click', function(e) {
              // 事件发生时实时查找 dropdown（body.innerHTML 重建后旧引用会指向游离节点）
              const dd = E.doc.getElementById('wsDropdown');
              if (dd && (!e.target || !e.target.closest || !e.target.closest('#wsMenuWrap'))) dd.classList.remove('show');
            });
          }
        };
  E._closeMoreMenu = function _closeMoreMenu() {
          const m = E.doc.getElementById('moreMenu');
          const b = E.doc.getElementById('moreBtn');
          if (m) m.classList.remove('show');
          if (b) b.setAttribute('aria-expanded', 'false');
        };
  E.initMoreMenu = function initMoreMenu() {
          const btn = E.doc.getElementById('moreBtn');
          const menu = E.doc.getElementById('moreMenu');
          if (!btn || !menu) return;
          const _wbInput = E.doc.getElementById('wbNameInput');
          const _syncWbInput = function() {
            if (!_wbInput) return;
            _wbInput.value = String((typeof S.cardData !== 'undefined' && S.cardData && S.cardData.worldbook_name) || '');
          };
          btn.addEventListener('click', function(e) {
            e.stopPropagation();
            const open = !menu.classList.contains('show');
            menu.classList.toggle('show', open);
            btn.setAttribute('aria-expanded', open ? 'true' : 'false');
            if (open) _syncWbInput();
          });
          if (_wbInput) {
            _syncWbInput();
            _wbInput.addEventListener('input', function() {
              if (typeof S.cardData === 'undefined' || !S.cardData) return;
              S.cardData.worldbook_name = String(_wbInput.value || '').trim();
            });
          }
          const _sendExpandBtn = E.doc.getElementById('sendExpandBtn');
          if (_sendExpandBtn) _sendExpandBtn.addEventListener('click', function() {
            try { _openSendPanel(); } catch (_sendExpandErr) { logWarn('topbar.sendExpand', _sendExpandErr); }
          });
          const _sendContentsBtn = E.doc.getElementById('sendContentsBtn');
          if (_sendContentsBtn) _sendContentsBtn.addEventListener('click', function() {
            try { _openSendPanel(); } catch (_sendPanelErr) { logWarn('moreMenu.sendContents', _sendPanelErr); }
          });
          const _help = E.doc.getElementById('mmHelpBtn');
          if (_help) _help.addEventListener('click', function() {
            try { E.showShortcutHelp(); } catch (_helpErr) { logWarn('moreMenu.help', _helpErr); }
          });
          const _changelog = E.doc.getElementById('mmChangelogBtn');
          if (_changelog) _changelog.addEventListener('click', function() {
            try { _cwShowChangelogModal(); } catch (_clErr) { logWarn('moreMenu.changelog', _clErr); }
          });
          const _diag = E.doc.getElementById('mmDiagBtn');
          if (_diag) _diag.addEventListener('click', function() {
            try { E.exportDiagnostics(); } catch (_diagErr) { logError('moreMenu.diag', _diagErr, '导出诊断失败'); }
          });
          const _exportCorrupt = E.doc.getElementById('exportCorruptBtn');
          if (_exportCorrupt) _exportCorrupt.addEventListener('click', function() {
            try { window.__cwExportCorruptArchive(); } catch (_corruptBtnErr) { logError('moreMenu.corrupt', _corruptBtnErr, '导出损坏存档失败'); }
          });
          // 点了具体动作（非开关类）就收起浮层——符合原生菜单的预期
          menu.addEventListener('click', function(e) {
            const item = e.target && e.target.closest ? e.target.closest('.mm-item') : null;
            if (!item) return;
            const id = item.id;
            if (id === 'wsMenuBtn' || id === 'streamToggleBtn' || id === 'themeToggleBtn') return;
            E._closeMoreMenu();
          });
          if (E._moreDocBound) return;
          E._moreDocBound = true;
          E.doc.addEventListener('click', function(e) {
            const m = E.doc.getElementById('moreMenu');
            if (!m || !m.classList.contains('show')) return;
            const b = E.doc.getElementById('moreBtn');
            if (b && (e.target === b || b.contains(e.target))) return;
            if (m.contains(e.target)) return;
            E._closeMoreMenu();
          });
          E.doc.addEventListener('keydown', function(e) {
            if (e.key === 'Escape') E._closeMoreMenu();
          });
        };


        // ★v226 快捷指令：默认收起，点按钮展开（减少输入区上方的常驻按钮墙）
        E.initQuickActionsToggle = function initQuickActionsToggle() {
          const btn = E.doc.getElementById('qaToggleBtn');
          const qa = E.doc.getElementById('quickActions');
          if (!btn || !qa) return;
          btn.addEventListener('click', function() {
            const open = !qa.classList.contains('is-open');
            qa.classList.toggle('is-open', open);
            btn.setAttribute('aria-expanded', open ? 'true' : 'false');
          });
        };
  E.initPreviewMore = function initPreviewMore() {
          const btn = E.doc.getElementById('pvMoreBtn');
          const menu = E.doc.getElementById('pvMoreMenu');
          if (!btn || !menu) return;
          btn.addEventListener('click', function(e) {
            e.stopPropagation();
            const open = !menu.classList.contains('show');
            menu.classList.toggle('show', open);
            btn.setAttribute('aria-expanded', open ? 'true' : 'false');
          });
          const items = menu.querySelectorAll('.pv-more-item');
          for (let i = 0; i < items.length; i++) {
            items[i].addEventListener('click', function() {
              menu.classList.remove('show');
              btn.setAttribute('aria-expanded', 'false');
            });
          }
          if (E._pvMoreDocBound) return;
          E._pvMoreDocBound = true;
          E.doc.addEventListener('click', function(e) {
            const m = E.doc.getElementById('pvMoreMenu');
            if (!m || !m.classList.contains('show')) return;
            const b = E.doc.getElementById('pvMoreBtn');
            if (b && (e.target === b || b.contains(e.target))) return;
            if (m.contains(e.target)) return;
            m.classList.remove('show');
            if (b) b.setAttribute('aria-expanded', 'false');
          });
        };
}

export async function run(E) {
  E.doc = await createModalIframe();

        // v326.1：虚拟键盘/移动浏览器工具栏会改变 visualViewport，但未必改变 100dvh。
        // 用 visualViewport 高度驱动 .app，避免输入框和发送键落到键盘下方。
        try {
          const _cwWin = E.doc.defaultView || window;
          const _syncViewportHeight = function() {
            const _vv = _cwWin.visualViewport;
            const _h = _vv && _vv.height ? _vv.height : (_cwWin.innerHeight || 0);
            if (_h > 0) E.doc.documentElement.style.setProperty('--cw-viewport-height', Math.max(240, Math.round(_h)) + 'px');
            try {
              const _layoutH = _cwWin.innerHeight || _h;
              const _zoomed = !!(_vv && _vv.scale > 1.05);
              const _keyboardOpen = !!(_vv && !_zoomed && _layoutH - _h > 120);
              E.doc.documentElement.classList.toggle('cw-keyboard-open', _keyboardOpen);
            } catch (_kbDetectErr) {}
          };
          _syncViewportHeight();
          if (_cwWin.visualViewport) {
            _cwWin.visualViewport.addEventListener('resize', _syncViewportHeight, { passive: true });
            _cwWin.visualViewport.addEventListener('scroll', _syncViewportHeight, { passive: true });
          }
          _cwWin.addEventListener('resize', _syncViewportHeight, { passive: true });
          // 部分移动浏览器在横竖屏切换后分多阶段更新 visualViewport：
          // 立即同步一次，再在一个动画帧和 350ms 后校准，避免沿用上一方向的旧像素高度。
          const _syncViewportAfterRotate = function() {
            _syncViewportHeight();
            try { _cwWin.requestAnimationFrame(_syncViewportHeight); } catch (_) {}
            setTimeout(_syncViewportHeight, 350);
          };
          _cwWin.addEventListener('orientationchange', _syncViewportAfterRotate, { passive: true });
          try {
            if (_cwWin.screen && _cwWin.screen.orientation &&
                typeof _cwWin.screen.orientation.addEventListener === 'function') {
              _cwWin.screen.orientation.addEventListener('change', _syncViewportAfterRotate);
            }
          } catch (_orientationApiErr) {}
        } catch (_vvInitErr) { logWarn('visualViewport', _vvInitErr); }

      // 发送内容面板：记录 UI document；v326.8 起由聊天区右滑触发，不再绑定输入框长按。
      try { S._sendUIDoc = E.doc; S._sendUIConfirm = (typeof E.uiConfirm === 'function' ? E.uiConfirm : null); } catch (_sgBindE) { try { logWarn('sendPanel.bind', _sgBindE); } catch (_) {} }

        // ★v307：UI 已渲染进动态 iframe——立即把全部 __cwXxx 补挂到 iframe window（及其 parent/top），
        //   否则顶栏「导出会话复盘」等按钮 onclick 里的 window（about:blank iframe）找不到全局函数
        //   报 "window.__cwSessionReport is not a function"（用户实况）。createModalIframe 之后
        //   iframe 已在 DOM 中，_cwRemountAll 内的 querySelectorAll('iframe') 能覆盖它。
        try { _cwRemountAll(); } catch (_rem) {}

        // ★v271 修复（用户实况「进入创作界面失败：sendBtn is not defined」）：
        //   v242 把 bindEvents 拆成 9 个处理器后，抽出的 bindSendButton / bindKeyboard / bindClearInput
        //   仍然引用 input / sendBtn；但这两个 const 还留在 bindEvents 函数体里（兄弟函数看不到）→
        //   打开编辑器调用 bindSendButton 时抛 ReferenceError，整个创建界面打不开。
        //   修法：提到 openEditor 闭包层，由 bindEvents 在绑定时赋值——所有处理器都能看到。
        E.input = null;
  E.sendBtn = null;

        // ★★★ 加固 Bug1：打开即锁欢迎页状态 ★★★
        try {
          if (E.doc && E.doc.body) E.doc.body.innerHTML = '';
          if (typeof E.renderWelcome === 'function') E.renderWelcome();
          if (typeof window !== 'undefined') {
            window.__cwAbortRequested = false;
            window.__cwCurrentGenId = null;
            window.__cwLastPromptTokens = 0;
            window.__cwLastPromptAt = 0;
            window.__tab_activeTab = 'card';
          }
        } catch (_openForce) {}


        // ★v329.4：悬浮图标长按面板「返回上次」直连入口——挂在弹层 iframe window 上，
        //   由父页面（悬浮图标）调用；不经过欢迎页二次确认，失败时自行 toast。
        try {
          const _cwWin = E.doc.defaultView;
          if (_cwWin) {
            _cwWin.__cwQuickResume = function() {
              try {
                return E.continueFromSave();
              } catch (err) {
                try { showToast('恢复上次进度失败：' + (err && err.message ? err.message : err), 'error', 7000); } catch (_) {}
                return false;
              }
            };
            // ★v329.33：多存档切卡——父页面已有目标存档的 raw，直接注入 iframe 内存里载入，
            //   不再重建 iframe（重建要重跑整个应用，最卡的就是那一下）
            _cwWin.__cwQuickLoadRaw = function(raw) {
              try {
                if (!raw) return false;
                return E.continueFromSave(raw) === true;
              } catch (err) {
                try { showToast('载入存档失败：' + (err && err.message ? err.message : err), 'error', 7000); } catch (_) {}
                return false;
              }
            };
            // ★v329.43：切换存档前不再依赖「退出快照写 localStorage」——
            //   大卡时这一步会 Quota 失败，直接把切换判死。现在只做一次 flush，
            //   真正的兜底由 __cwQuickSnapshot 从内存里直接序列化。
            _cwWin.__cwQuickFlush = function(reason) {
              try { if (E._sessionAlive) E._flush(); } catch (_quickFlushErr) {}
              try {
                // 切档场景已经有内存快照兜底，再往 localStorage 写一份整包只会白费时间/撞 Quota
                if (E._sessionAlive && String(reason || '').indexOf('before-switch') < 0) {
                  E._writeUnloadSnapshotSync(reason || 'switch-flush');
                }
              } catch (_quickFlushIgnored) {}
              return true;
            };
            // 直接返回 iframe 内存里的实时状态（JSON 字符串），父页面用它做切档备份，
            // 不再经过 localStorage / IndexedDB 落盘这一环，避免大卡写盘失败导致无法切档。
            _cwWin.__cwQuickSnapshot = function() {
              try {
                try { E._flush(); } catch (_qsFlushErr) {}
                const _qsState = {
                  cardData: (typeof S.cardData !== 'undefined' ? S.cardData : null),
                  activeTab: (typeof E.activeTab !== 'undefined' ? E.activeTab : 'card'),
                  currentTab: (typeof E.activeTab !== 'undefined' ? E.activeTab : 'card'),
                  chatSessions: (typeof E.chatSessions !== 'undefined' ? E.chatSessions : null),
                  cardGenerated: (typeof E.cardGenerated !== 'undefined' ? E.cardGenerated : false),
                  msgChangeMap: (function() {
                    const o = {};
                    try { for (const k in E._msgChangeMap) if (E._msgChangeMap.hasOwnProperty(k)) o[k] = E._msgChangeMap[k]; } catch (_qsMapErr) {}
                    return o;
                  })(),
                  progress: (typeof E.progress !== 'undefined' ? E.progress : null),
                  moduleProgress: (typeof E.moduleProgress !== 'undefined' ? E.moduleProgress : null),
                  fontScale: (typeof E._appFontScale === 'number' ? E._appFontScale : 1),
                  agentPlan: (typeof E.agentPlan !== 'undefined' ? E.agentPlan : null),
                  agentLedger: (typeof E.agentLedger !== 'undefined' ? E.agentLedger : []),
                  formatVersion: _STORE_FORMAT_VERSION,
                  timestamp: Date.now()
                };
                return JSON.stringify(_qsState);
              } catch (_qsErr) { return ''; }
            };
            // ★v329.46：删除「当前」存档时用——把正在编辑的会话直接重置成空白新卡（不写问候语），
            //   这样删完之后列表里不会又冒出同一份；内部会先中止正在跑的生成，避免回写污染。
            _cwWin.__cwQuickBlank = function() {
              try { if (E.isGenerating) E.requestAbort(); } catch (_) {}
              try { if (E.agentLoopActive) E.stopAgentLoop(); } catch (_) {}
              return Promise.resolve(E.resetAllWorkForNewCard()).then(function(ok) {
                if (!ok) return false;
                try {
                  if (typeof E.renderWelcome === 'function') E.renderWelcome();
                  else if (typeof E.renderChatUI === 'function') E.renderChatUI();
                } catch (_) {}
                return true;
              }).catch(function() { return false; });
            };
            // ★v329.45：热插拔状态查询——父页面用它判断「现在切档/开新卡会不会把正在跑的回复打断」
            _cwWin.__cwIsBusy = function() {
              try {
                return !!(E.isGenerating || E.agentLoopActive || (typeof E._analyzingPrefs !== 'undefined' && E._analyzingPrefs));
              } catch (_) { return false; }
            };
            // 新卡：不再做任何清空确认（v329.5），直接备份旧进度并进入创作页
            _cwWin.__cwQuickNewCard = function() {
              try {
                // v329.5：用户要求「新卡创作无需确认」——直接开新卡进创作页。
                //   上一份进度由 resetAllWorkForNewCard 备份到 prev，仍可用「返回上次」找回。
                return Promise.resolve(E.resetAllWorkForNewCard()).then(function(ok) {
                  if (!ok) return false;
                  E.renderChatUI();
                  try { showToast('已开始新卡（上一份进度已备份，可用「返回上次」找回）', 'info', 4200); } catch (_) {}
                  E.addAssistantMsg('你好！我是你的全能写卡Agent 🤖\n\n' +
                    '在一个对话里，我可以帮你完成角色卡创作的一切：\n' +
                    '   • **角色卡主体**：世界观、角色设定、世界书条目、开场白\n' +
                    '   • **MVU变量系统**：变量结构、初始变量、更新规则等8条工作流资产 + HTML状态栏\n' +
                    '   • **前端界面**：正文美化、结构化数据面板\n' +
                    '   • **全自动托管**：直接说你的需求即可\n\n' +
                    '请先告诉我尺度和方向，我们就可以开始创作了！');
                  return true;
                });
              } catch (err) {
                try { showToast('开始新卡失败：' + (err && err.message ? err.message : err), 'error', 7000); } catch (_) {}
                return false;
              }
            };
          }
        } catch (_quickHookErr) {}
  E.applyTheme(E._resolveTheme());

        // 事件委托：topbar 随 doc.body.innerHTML 多次重建，监听挂 doc 只需绑定一次
        E.doc.addEventListener('click', function(e) {
          const btn = e.target && e.target.closest ? e.target.closest('#themeToggleBtn') : null;
          if (!btn) return;
          const next = E.doc.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
          try {
            localStorage.setItem('cw-theme', next);
          } catch (_) {}
          E.applyTheme(next);
        });

        // ★ 第10轮：移动端预览切换按钮（窄屏显式切换 对话⇄预览，与手势滑动等效）
        E.doc.addEventListener('click', function(e) {
          const btn = e.target && e.target.closest ? e.target.closest('#previewSwitchBtn') : null;
          if (!btn) return;
          try {
            const mainEl = E.doc.querySelector('.main');
            if (!mainEl) return;
            const nowPreview = !mainEl.classList.contains('tab-preview');
            E._setActiveMainPanel(nowPreview ? 'preview' : 'chat');
            btn.classList.toggle('is-active', nowPreview);
            btn.setAttribute('title', nowPreview ? '返回对话' : '切换预览面板');
            try {
              const cm = E.doc.getElementById('chatMessages');
              if (cm) cm.scrollTop = cm.scrollHeight;
              const pv = E.doc.getElementById('previewBody');
              if (pv) pv.scrollTop = 0;
            } catch (_) {}
          } catch (_pvErr) { logWarn('previewSwitch', _pvErr); }
        });

        // ★v196 流式开关：顶栏按钮切换 流式/非流式 输出（持久化 localStorage，重新打开仍记忆）
        E.doc.addEventListener('click', function(e) {
          const btn = e.target && e.target.closest ? e.target.closest('#streamToggleBtn') : null;
          if (!btn) return;
          try {
            const next = E.getStreamMode() === 'off' ? 'on' : 'off';
            try { localStorage.setItem('szxq_stream_mode', next); } catch (_) {}
            E.renderStreamToggleState(btn);
            showToast(next === 'on' ? '⚡ 已开启流式输出（打字机+思维链实时流动）' : '⏸ 已关闭流式输出（一次性返回，思维链仍折叠显示）', 'info', 3500);
          } catch (_stErr) { logWarn('streamToggle', _stErr); }
        });


        // ========== Agent 模式会话系统：单一界面/单一会话 ==========
        // 旧版三 Tab（角色卡/MVU/前端）已合并：activeTab 恒为 'card'，
        // chatSessions.mvu / chatSessions.frontend 仅作旧存档迁移兼容保留（loadFromStorage 会把历史消息合并进 card）
        E.activeTab = 'card';
   // Agent模式：恒为 'card'（顶层函数 calcProgress/getModuleProgress 等按此过滤MVU条目统计，行为正确）
        // ===== Agent 模式开关（true=Agent模式：先理解+选项+确认；false=正常模式：直接生成）=====
        // ★3.1.32 持久化 Agent/正常模式（Andy：刷新后总回默认 Agent）；默认仍为 Agent（'1'）
        E.agentAutoMode = _cwLsRead('cw_agent_auto_mode', '1') !== '0';

        // 待用户选择的选项列表（AI 输出 <agent_options> 后填充，用户选择/取消后清空）
        E._pendingAgentOptions = null;
  if (typeof window !== 'undefined') {
          window.__agentAutoMode = E.agentAutoMode;
          window.__getAgentAutoMode = function() { return E.agentAutoMode; };
        }

        // 暴露到 window：让 mergePartial / checkMvu8Entries 等顶层作用域函数也能正确取到当前Tab和cardData
        if (typeof window !== 'undefined') {
          window.__cardData = S.cardData;
          window.__tab_activeTab = E.activeTab;
          window.__getActiveTab = function() {
            return E.activeTab;
          };
          window.__agentMode = true; // Agent模式标记：顶层逻辑据此跳过旧Tab隔离（防御性，实际隔离代码已按 AGENT_MODE 常量停用）
          /* 灰色模式开关（旧版遗留兼容）：Agent版无隔离，此开关不再有实际作用 */
          window.__mvuDiscussMode = false;
          window.setMvuDiscussMode = function(on) {
            window.__mvuDiscussMode = !!on;
            return window.__mvuDiscussMode;
          };
        }

        // 向后兼容别名：activeTab === currentTab，两边代码都能跑
        E.currentTab = E.activeTab;
  E.chatSessions = {
          card: {
            messages: [], // Agent版唯一会话（chatSessions 命名保留以兼容旧存档结构）
            mode: 'normal'
          },
          mvu: {
            messages: [] // 仅作旧存档迁移兼容（loadFromStorage 合并后恒为空数组）
          },
          frontend: {
            messages: [] // 仅作旧存档迁移兼容（loadFromStorage 合并后恒为空数组）
          }
        };

        // 会话数组别名：实际以 chatSessions.card.messages 为准
        E.cardMessages = E.chatSessions.card.messages;
  E.mvuMessages = E.chatSessions.mvu.messages;
  E.frontendMessages = E.chatSessions.frontend.messages;

        // ★ 向后兼容别名：旧代码各处仍直接引用 messages 变量（importCardData/loadFromStorage等）
        // let 与原 var 同作用域语义一致（仅无前向提升，本函数声明前无 messages 引用，已核查）
        E.messages = E.chatSessions.card.messages;

        // ★ 暴露到 window：让顶层作用域的 buildPrompt / callAIChat / calcProgress 等函数也能访问
        if (typeof window !== 'undefined') {
          window.__getCurrentTab = function() {
            return E.currentTab;
          };
          window.__getCurrentMessages = E.getCurrentMessages;
          window.__setCurrentMessages = E.setCurrentMessages;
          window.__getChatSessions = function() {
            return E.chatSessions;
          };
          window.__setChatSessionsCardMessages = function(arr) {
            E.chatSessions.card.messages = arr;
            E.cardMessages = arr;
            E.messages = arr;
          };
          window.__setChatSessionsMvuMessages = function(arr) {
            E.chatSessions.mvu.messages = arr;
            E.mvuMessages = arr;
          };
          window.__setChatSessionsFrontendMessages = function(arr) {
            E.chatSessions.frontend.messages = arr;
            E.frontendMessages = arr;
          };
          // 压缩命令在顶层 _cwMountGlobal 回调中执行，不能直接访问 openEditor 内的函数。
          // 统一经此入口应用消息、重建快照、重绘并立即落盘。
          const _applyCompactionMessages = async function(newMsgs) {
            E.setCurrentMessages(newMsgs);
            try { await E._cwResetSnapshotsForCompact(newMsgs); } catch (_cmpSnapErr) {}
            try { E.rerenderChatMessages(); } catch (_cmpRenderErr) {}
            try { E.renderPreview(); } catch (_cmpPvErr) {}
            try { E.updateContextMeter(); } catch (_cmpCtxErr) {}
            try { E.saveToStorage(); } catch (_cmpSaveErr) {}
          };
          _cwMountGlobal('__cwApplyCompactionMessages', _applyCompactionMessages);
          _cwMountGlobal('__cwResetSnapshotsForCompact', E._cwResetSnapshotsForCompact);
          /* ===== Agent Loop 调试/自动化接口（控制台可操作，不影响正常使用）===== */
          window.__agentLoopApi = {
            startCheckFlow: E.startCheckFlow,
            startAgentFlow: E.startCheckFlow, // 旧别名兼容（原「自动创作」入口现为「检查」）
            agentLoop: E.agentLoop,
            stopAgentLoop: E.stopAgentLoop,
            handleSend: E.handleSend,
            getPlan: function() { return E.agentPlan; },
            setPlan: function(p) { E.agentPlan = p; },
            isLoopActive: function() { return E.agentLoopActive; }
          };
        }
  E.isGenerating = false;

        // ★v318.5 输入区胶囊开关（持久化）：深度思考 = 思考实时展开；资料优先 = 提示词要求先引用附件/世界书
        E._deepThinkOn = (function() {
          try { const v = localStorage.getItem('szxq_deep_think'); return v === null ? true : v === '1'; } catch (_dtE) { return true; }
        })();
  E._refPriorityOn = (function() {
          try { return localStorage.getItem('szxq_ref_priority') === '1'; } catch (_rpE) { return false; }
        })();
  try { window.__cwRefPriority = E._refPriorityOn; } catch (_rpW) {}


        // ==========================================================================
        // 双层调度器（迭代1 · P0-1）
        //   · markDirty(flags...) → rAF + setTimeout 竞速 → _flush() 一次消费
        //   · preview 单独走 debounce（保批量合并只重建 1 次预览）
        //   · 全部状态收敛在 openEditor 作用域内，随会话销毁（D2）
        //   · 100ms setTimeout 竞速：解决后台标签页 rAF 被节流（D3）
        // ==========================================================================
        E._dirty = { storage:false, progress:false, ctx:false, actions:false, preview:false };
  E._rafId = 0;
  E._schedTimer = 0;
  E._previewTimer = 0;
  E._lastCtxHtml = null;
  E._lastActionsHtml = null;
     // H3：初始 null，避免"空串"被误判为"未计算"
        E._sessionAlive = true;


        // ===== 生成中止 =====
        // 文本流走 stopGenerationById；v327.3 图片视觉请求走独立 AbortController（Generate.signal）。
        // 两者都不可用时仍以标志丢弃迟到结果，不写入 cardData、不追加聊天记录。
        E._abortRequested = false;
  E._cwAbortWatchdog = 0;
  E.cardGenerated = false;
  E.progress = 0;


        // ========== Agent自主执行循环（Agent Loop · ReAct模式）状态 ==========
        // ★v193 Agent账本：每步一条 { step, think, act, res, verified }——轻思考+产物+验证结果
        //   下一步只注入最近3条（取代注入完整观察）；随 saveToStorage 持久化，重开可续
        E.agentLedger = [];

        // agentPlan：AI输出的创作计划 { goal, steps:[{desc,done}], createdAt, stepRuns }
        // agentLoopActive：循环运行中（每步=一次完整AI调用+应用+提取）
        // agentLastObservation：上一步的执行结果观察（ReAct核心：行动→观察→决策，供下一步任务指令注入）
        E.agentPlan = null;
  E.agentLoopActive = false;
  E.agentConsecutiveFailures = 0;
  E.agentLastObservation = '';


        // ★★★ v234 CwStore：生命周期状态的唯一写入点 + 订阅 ★★★
        //   以前 isGenerating / agentLoopActive 在十几处被直接赋值，UI 靠"记得同时调 setEnabled"维护，
        //   忘一处就会出现"生成结束了按钮还是停止图标"这类状态错位。现在：
        //   - 状态只能通过 setGenerating / setAgentLoop 改；
        //   - 改完自动通知订阅者（UI 同步），调用方不再需要记得手动刷新。
        E.CwStore = (function () {
          const state = {
            generating: false,
            agentLoop: false,
            progress: 0,
            cardGenerated: false
          };
          const subs = Object.create(null);
          function get(k) { return state[k]; }
          function set(k, v) {
            if (state[k] === v) return false;
            state[k] = v;
            const list = subs[k];
            if (list) {
              for (let i = 0; i < list.length; i++) {
                try { list[i](v); } catch (e) { logWarn('CwStore.' + k, e); }
              }
            }
            return true;
          }
          function subscribe(k, fn) {
            (subs[k] = subs[k] || []).push(fn);
            return function () {
              const l = subs[k]; if (!l) return;
              const i = l.indexOf(fn); if (i >= 0) l.splice(i, 1);
            };
          }
          function snapshot() { return Object.assign({}, state); }
          return { get: get, set: set, subscribe: subscribe, snapshot: snapshot };
        })();
  E._cwStoreBound = false;

        // ★v194.4 Agent产物高亮：循环结束后 diff 出本次新增/修改的条目（comment→'new'|'mod'），
        //   预览面板持续高亮（🆕绿=新增 / ✏️黄=修改），下次 Agent 启动自动重置，也可在预览工具条手动清除
        E.agentHighlight = {};
  E._agentLoopStartSig = null;
  E.moduleProgress = {
          total: 0,
          constant: 0,
          triggered: 0,
          grouped: 0,
          has_key: 0,
          has_content: 0
        };
  try { window.__cwToast = E.uiToast; } catch (_toastHook) {}


        // ★v229 全局错误边界：iframe 内未捕获异常 / 未处理 Promise 不再"消失"，
        //   统一进诊断日志并给出可读提示（同类 30 秒内只提示一次，避免错误风暴）
        try {
          const _cwWin = E.doc.defaultView || window;
          _cwWin.addEventListener('error', function(ev) {
            try {
              const _e = (ev && ev.error) ? ev.error : new Error((ev && ev.message) || '未知脚本错误');
              reportError(_e, 'window');
            } catch (_) {}
          });
          _cwWin.addEventListener('unhandledrejection', function(ev) {
            try {
              const _r = ev && ev.reason;
              reportError(_r instanceof Error ? _r : new Error(String(_r)), 'promise');
            } catch (_) {}
          });
        } catch (_errBoundary) {}


        // ★v229 保存状态：把"存没存上"变成用户看得见的事实（底部一行小字）
        E._saveState = { kind: 'idle', at: 0, text: '' };


        // ===== Work Toast 工作提示系统 =====
        E.workToastSeed = 0;


        // ===== 工作区下拉菜单 =====
        // ⚠️修复：document 级监听器一次性绑定标志——renderChatUI 每次导入卡/继续上次都会重跑
        // bindEvents/initWorkspaceMenu，原先 doc.addEventListener 直接累积（N次导入=N倍监听器+游离DOM引用）
        E._docClickBound = false;
  E._docKeydownBound = false;
  E._pvToggleBound = false;


        // ★v226 「更多」浮层：顶栏瘦身后的次要功能容器（DOM id 全部保留，绑定不变）
        E._moreDocBound = false;


        // ★v230 预览头部「更多」：主操作留一个导出，其余进浮层
        E._pvMoreDocBound = false;
}
