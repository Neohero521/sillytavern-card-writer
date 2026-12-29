import { S } from '../../core/state.js';
import { logWarn, showToast } from '../../core/toast.js';
import { _escapeHtml } from '../../harness/parse.js';
import { _PERSONA_PRESETS, _hSetPersona } from '../../harness/persona.js';
import { _cwMountGlobal } from '../../harness/render.js';
import { _hLoadPermission, _hSavePermission, _hSetFeedback } from '../../harness/report.js';
import { _HARNESS_STATE } from '../../harness/state.js';
import { escHtml } from '../../render/preview.js';
import { svgIcon } from '../icons.js';
export function defs(E) {
  E.renderWorkspaceMenuItems = function renderWorkspaceMenuItems() {
          const dropdown = E.doc.getElementById('wsDropdown');
          if (!dropdown) return;
          let items = '';
          const hasFirstDef = S.cardData.first_mes && S.cardData.first_mes.length > 50;
          const hasEntriesDef = S.cardData.character_book && S.cardData.character_book.entries && S.cardData.character_book.entries.length > 0;
          // ===== 字体大小：可展开的控件（工作区下拉中）=====
          items += '<div class="ws-font-expand collapsed" id="wsFontExpand">' +
            '<div class="ws-font-header" id="wsFontHeader">' + svgIcon('eye', 14) + ' 字体大小 <span style="margin-left:auto;display:inline-flex;align-items:center;gap:6px"><span class="ws-font-arrow">▾</span></span></div>' +
            '<div class="ws-font-body">' +
            '<div class="ws-font-ctrl">' +
            '<button class="ws-font-btn" id="wsFontDec" title="缩小字体">A-</button>' +
            '<span class="ws-font-size-label" id="wsFontSizeLabel">' + Math.round(E._appFontScale * 100) + '%</span>' +
            '<button class="ws-font-btn" id="wsFontInc" title="放大字体">A+</button>' +
            '<button class="ws-font-btn" id="wsFontReset" title="恢复默认" style="font-size:.7em">↺</button>' +
            '</div>' +
            '</div>' +
            '</div>';
          // Agent模式：无视图切换（旧三Tab已合并）
          // 工具（进度总览/开场白/权重/分组）
          items += '<div class="ws-dropdown-divider"></div>';
          items += '<div class="ws-dropdown-section">工具</div>';
          items += '<button type="button" class="ws-dropdown-item" data-action="qa-summary">' + svgIcon('chart', 15) + ' 进度总览</button>';
          if (!hasFirstDef && E.progress >= 20) {
            items += '<button type="button" class="ws-dropdown-item" data-action="qa-opening">' + svgIcon('film', 15) + ' 生成开场白</button>';
          }
          items += '<button type="button" class="ws-dropdown-item" data-action="qa-weight">' + svgIcon('gauge', 15) + ' 权重可视化</button>';
          items += '<button type="button" class="ws-dropdown-item" data-action="qa-group">' + svgIcon('layers', 15) + ' 分组管理</button>';
          items += '<button type="button" class="ws-dropdown-item" data-action="user-profile" title="查看本地记录的写作习惯（题材/尺度/条目长度/常驻比例等），AI会据此个性化写卡，纯本地可关闭可清空">' + svgIcon('chart', 15) + ' 我的习惯</button>';
          items += '<div class="ws-dropdown-divider"></div>';
          items += '<div class="ws-dropdown-section">导入导出</div>';
          items += '<button type="button" class="ws-dropdown-item" data-action="export-card" title="导出完整角色卡JSON（含世界书、正则、脚本，chara_card_v3格式）">' + svgIcon('fileExport', 15) + ' 导出角色卡JSON</button>';
          items += '<button type="button" class="ws-dropdown-item" data-action="export-log">' + svgIcon('fileExport', 15) + ' 导出聊天记录</button>';
          items += '<button type="button" class="ws-dropdown-item" data-action="import-card">' + svgIcon('download', 15) + ' 导入角色卡</button>';
          dropdown.innerHTML = items;
          // ===== 字体大小展开栏：折叠/展开切换 =====
          const fontHeader = E.doc.getElementById('wsFontHeader');
          const fontExpand = E.doc.getElementById('wsFontExpand');
          if (fontHeader && fontExpand) {
            fontHeader.addEventListener('click', function(e) {
              e.stopPropagation();
              fontExpand.classList.toggle('collapsed');
            });
          }
          // ===== 字体加减按钮绑定（下拉菜单中）=====
          const wsDecBtn = E.doc.getElementById('wsFontDec');
          const wsIncBtn = E.doc.getElementById('wsFontInc');
          const wsResetBtn = E.doc.getElementById('wsFontReset');
          if (wsDecBtn) wsDecBtn.addEventListener('click', function(e) {
            e.stopPropagation();
            E.applyFontScale(E._appFontScale - E._FONT_STEP);
            try {
              E.saveToStorage();
            } catch (e) { logWarn("renderWorkspaceMenuItems", e); }
          });
          if (wsIncBtn) wsIncBtn.addEventListener('click', function(e) {
            e.stopPropagation();
            E.applyFontScale(E._appFontScale + E._FONT_STEP);
            try {
              E.saveToStorage();
            } catch (e) { logWarn("renderWorkspaceMenuItems", e); }
          });
          if (wsResetBtn) wsResetBtn.addEventListener('click', function(e) {
            e.stopPropagation();
            E.applyFontScale(1);
            try {
              E.saveToStorage();
            } catch (e) { logWarn("renderWorkspaceMenuItems", e); }
          });
          // 应用当前字体缩放状态到下拉控件（按钮禁用/百分比）
          E.applyFontScale(E._appFontScale);
          // 绑定点击
          dropdown.querySelectorAll('.ws-dropdown-item').forEach(function(item) {
            item.addEventListener('click', function() {
              const action = this.getAttribute('data-action');
              dropdown.classList.remove('show');
              if (action === 'export-card') E.exportCardJson();
              else if (action === 'export-log') {
                const btn = E.doc.getElementById('exportLogBtn');
                if (btn) btn.click();
              } else if (action === 'import-card') E.showImportModal();
              else if (action === 'qa-summary') E.handleQuickAction('summary');
              else if (action === 'qa-opening') E.handleQuickAction('opening');
              else if (action === 'qa-weight') E.handleQuickAction('weight');
              else if (action === 'qa-group') E.handleQuickAction('group');
              else if (action === 'user-profile') E.showUserProfilePanel();
            });
          });
        };
  E.bindEvents = function bindEvents() {
          // ⚠️竞态修复：生成期间关闭编辑器 → 旧闭包的 callAI 返回后仍会写 storage，与用户重新打开的
          // 新闭包形成双写者竞态（AI 修改可能被覆盖丢失）。改为关闭前二次确认
          E.bindCloseButton();
          // ★3.1.47 加号底部面板：注入样式 + 把真实控件迁入网格 + 绑定 sheet 交互（每次 renderChatUI 幂等）
          try { E._cwInjectPlusSheetStyle(); } catch (_cwStyleErr) {}
          try { E._cwMigrateToPlusSheet(); } catch (_cwMigErr) {}
          try { E._cwBindPlusSheet(); } catch (_cwBindErr) {}
          try { E._cwInitComposerExpand(); } catch (_cwExpandErr) {}
          // ★v271：input / sendBtn 已在 openEditor 闭包层声明（见该处注释），这里只赋值不重复声明
          E.input = E.doc.getElementById('chatInput');
          E.sendBtn = E.doc.getElementById('sendBtn');
          E.bindInitPreferences();
          // ★ 第12轮：输入历史（内存记录最近20条，↑/↓ 快速翻回，桌面体验）
          // ★修复（BUG-5）：_inputHistory/_histIdx/_histDraft 声明已提升到 bindEvents 外层（本层顶部），
          //   handleSend 与 bindEvents 共用同一份，此处不再重复声明。
          E.bindClearInput();
          E.bindChatImageUpload();
          E.bindSendButton();
          E.bindKeyboard();
          E.bindPreviewControls();
          E.bindScrollControls();
          E.bindSwipeGesture();
        };


        // ★v242 bindClearInput（从 bindEvents 抽出，依赖同闭包，签名不变）
        E.bindClearInput = function bindClearInput() {
          // ★ 第12轮：清空输入按钮
          const clearInputBtn = E.doc.getElementById('clearInputBtn');
          if (clearInputBtn) {
            clearInputBtn.addEventListener('click', function(e) {
              if (e) e.stopPropagation();
              try {
                E.input.value = '';
                E.input.style.height = 'auto';
                E._histIdx = -1;
                E._histDraft = '';
                E.updateCharCount();
                E.updateSendBtnPulse();
                E.input.focus();
              } catch (_clErr) { logWarn('clearInput', _clErr); }
            });
          }
        };


        // ★v242 bindInitPreferences（从 bindEvents 抽出，依赖同闭包，签名不变）
        E.bindInitPreferences = function bindInitPreferences() {
          // ★v196 流式开关：初始化按钮状态（持久化记忆）
          try { E.renderStreamToggleState(E.doc.getElementById('streamToggleBtn')); } catch (_stInitErr) {}
          // ★v202 八件套初始化：权限模式 + todo 折叠 + stats
          try {
            _hLoadPermission();
            const _permEl = E.doc.getElementById('permSelect');
            if (_permEl) {
              const _pm = _HARNESS_STATE.permission;
              _permEl.setAttribute('data-mode', _pm);
              E.doc.getElementById('permLabel').textContent = _pm === 'auto' ? '自动' : (_pm === 'ask' ? '询问' : '拒绝');
              _permEl.addEventListener('click', function() {
                const _cur = _HARNESS_STATE.permission;
                const _next = _cur === 'auto' ? 'ask' : (_cur === 'ask' ? 'deny' : 'auto');
                _hSavePermission(_next);
                _permEl.setAttribute('data-mode', _next);
                E.doc.getElementById('permLabel').textContent = _next === 'auto' ? '自动' : (_next === 'ask' ? '询问' : '拒绝');
                showToast('权限模式：' + (_next === 'auto' ? '自动批准' : (_next === 'ask' ? '智能询问（仅高风险确认）' : '全部拒绝')), 'info', 2000);
              });
            }
            // ★v203 #2 persona 写卡风格选择器
            try {
              const _savedPersona = localStorage.getItem('cw_persona');
              if (_savedPersona && _PERSONA_PRESETS[_savedPersona]) _hSetPersona(_savedPersona);
            } catch (_) {}
            const _personaEl = E.doc.getElementById('personaSelect');
            if (_personaEl) {
              const _pKeys = Object.keys(_PERSONA_PRESETS);
              // ★v203 修复：初始化时同步 data-persona 属性和标签
              _personaEl.setAttribute('data-persona', _HARNESS_STATE.persona);
              E.doc.getElementById('personaLabel').textContent = _PERSONA_PRESETS[_HARNESS_STATE.persona].name;
              _personaEl.addEventListener('click', function() {
                const _cur = _HARNESS_STATE.persona;
                const _idx = _pKeys.indexOf(_cur);
                const _next = _pKeys[(_idx + 1) % _pKeys.length];
                _hSetPersona(_next);
                _personaEl.setAttribute('data-persona', _next);
                E.doc.getElementById('personaLabel').textContent = _PERSONA_PRESETS[_next].name;
                showToast('写卡风格：' + _PERSONA_PRESETS[_next].name + '（' + _PERSONA_PRESETS[_next].desc + '）', 'info', 2500);
              });
            }
            // ★v319.0 用户要求：以后不再显示会话标题（"没什么用"）——
            //   清除历史残留并彻底停用（标题元素已从顶栏移除，不再推导/生成/展示）
            try {
              localStorage.removeItem('cw_session_title');
              localStorage.removeItem('cw_session_title_off');
              if (typeof _HARNESS_STATE !== 'undefined') _HARNESS_STATE.sessionTitle = '';
            } catch (_tCleanErr) {}
            // ★v203 #7 手动压缩按钮
            const _compactBtn = E.doc.getElementById('compactBtn');
            if (_compactBtn) {
              _compactBtn.addEventListener('click', function() { window.__cwManualCompact(); });
            }
            const _restoreCompactBtn = E.doc.getElementById('restoreCompactBtn');
            if (_restoreCompactBtn) {
              _restoreCompactBtn.addEventListener('click', function() {
                if (typeof window.__cwRestoreLatestCompact === 'function') window.__cwRestoreLatestCompact();
              });
            }
            const _todoHead = E.doc.getElementById('todoBarHead');
            if (_todoHead) {
              _todoHead.addEventListener('click', function() {
                const _bar = E.doc.getElementById('todoBar');
                const _open = _bar.getAttribute('data-open') === 'true';
                _bar.setAttribute('data-open', _open ? 'false' : 'true');
              });
            }
            // ★v202 feedback：消息反馈按钮事件委托（👍/👎）
            const _chatMsgs = E.doc.getElementById('chatMessages');
            if (_chatMsgs) {
              _chatMsgs.addEventListener('click', function(e) {
                try {
                  const btn = e.target && e.target.closest ? e.target.closest('.fb-btn') : null;
                  if (!btn) return;
                  e.stopPropagation();
                  const msgIdx = btn.getAttribute('data-msg');
                  const rating = btn.getAttribute('data-fb');
                  if (msgIdx && rating) {
                    _hSetFeedback(msgIdx, { rating: rating, at: Date.now() });
                    const row = btn.closest('.msg-row') || btn.closest('.chat-msg');
                    if (row) {
                      row.querySelectorAll('.fb-btn').forEach(function(b) { b.removeAttribute('data-active'); });
                      btn.setAttribute('data-active', rating);
                    }
                    showToast(rating === 'up' ? '已标记为有用' : '已标记为需改进', 'info', 1500);
                  }
                } catch (_fbErr) {}
              });
            }
          } catch (_v202InitErr) { logWarn('v202 init', _v202InitErr); }
        };
  E._setActiveMainPanel = function _setActiveMainPanel(name) {
          try {
            const mainEl = E.doc.querySelector('.main');
            if (!mainEl) return;
            const panelName = (name === 'send' || name === 'preview') ? name : 'chat';
            mainEl.classList.toggle('tab-send', panelName === 'send');
            mainEl.classList.toggle('tab-preview', panelName === 'preview');
            // ★v329.51：切面板时把 .main 的横向滚动归零（scrollIntoView 曾把它滚偏）
            try { mainEl.scrollLeft = 0; mainEl.scrollTop = 0; } catch (_) {}
            const win = E.doc.defaultView || window;
            const mobile = win.matchMedia('(max-width:900px)').matches ||
              (win.matchMedia('(pointer:coarse)').matches && win.matchMedia('(max-height:600px)').matches);
            const panels = [
              ['send', mainEl.querySelector('.send-content-panel')],
              ['chat', mainEl.querySelector('.chat-panel')],
              ['preview', mainEl.querySelector('.preview-panel')]
            ];
            panels.forEach(function(pair) {
              const el = pair[1];
              if (!el) return;
              const hidden = mobile && pair[0] !== panelName;
              if (hidden) {
                el.setAttribute('aria-hidden', 'true');
                el.setAttribute('inert', '');
                try { el.inert = true; } catch (_) {}
              } else {
                el.removeAttribute('aria-hidden');
                el.removeAttribute('inert');
                try { el.inert = false; } catch (_) {}
              }
            });
            try { window.__cwActiveMainPanel = panelName; } catch (_) {}
          } catch (_) {}
        };


        // ★v242 bindSwipeGesture（从 bindEvents 抽出，依赖同闭包，签名不变）
        E.bindSwipeGesture = function bindSwipeGesture() {
          // ========== 移动端滑动：对话页左滑进预览、右滑打开发送内容；预览页右滑回对话 ==========
          // ★优化（体验）：①方向判定更稳（水平需≥10px且≥1.5倍垂直），减少上下滚动误触切页；
          //   ②接管点补偿（从判定瞬间起算跟手，消除起点偏移）；③顶部进度指示条实时反馈
          (function setupSwipeNav() {
            // ★3.1.14 修复：旧实现把 touchstart/move/end 绑在 `.main` 这个节点上。UI 一旦重建
            //   （切主题、重开面板、renderChatUI 重新挂载），新 `.main` 上没有任何监听器，
            //   而 bindEvents 只在打开时跑一次 → 左右滑动悄悄失效（用户实况：滑动进界面没了）。
            //   现在改为绑在 document 上（document 不会被替换），每次手势再惰性解析 `.main` / 三栏，
            //   并给 document 打 `__cwSwipeNavBound` 防重复绑定。
            const win = E.doc.defaultView || window;
            if (E.doc.__cwSwipeNavBound) return;
            E.doc.__cwSwipeNavBound = true;
            const SWIPE_THRESHOLD = 55;   // 超过该位移才切换
            const EDGE_RATIO = 0.28;      // 首页/末页继续拖动时的阻尼系数
            const BACK_EDGE_GUARD = 24;   // 避开系统“右滑返回”边缘手势
            const getMain = function() { try { return E.doc.querySelector('.main'); } catch (_gm) { return null; } };
            const getPanels = function(mainEl) {
              if (!mainEl) return {};
              return {
                chatPanel: mainEl.querySelector('.chat-panel'),
                previewPanel: mainEl.querySelector('.preview-panel'),
                sendPanel: mainEl.querySelector('.send-content-panel')
              };
            };
            let _ind = null;
            let startX = 0, startY = 0, lock = null, dx = 0, lockDx = 0, fromPanel = 'chat';
            try {
              if (localStorage.getItem('szxq_swipe_gesture_hint_v2') !== '1') {
                localStorage.setItem('szxq_swipe_gesture_hint_v2', '1');
                win.setTimeout(function() {
                  try { showToast('手势提示：聊天区右滑进入发送内容，左滑进入预览；发送内容左滑、预览右滑回到聊天', 'info', 6500); } catch (_hintErr) {}
                }, 700);
              }
            } catch (_gestureHintErr) {}

            // 起点是否落在可横向滚动的容器内（如快捷按钮横滚条/宽表格），若是则不拦截手势
            function inHScroller(node, mainEl) {
              let el = node;
              while (el && el !== mainEl && el.nodeType === 1) {
                const ovx = win.getComputedStyle(el).overflowX;
                if ((ovx === 'auto' || ovx === 'scroll') && el.scrollWidth - el.clientWidth > 4) return true;
                el = el.parentNode;
              }
              return false;
            }
            function applyTransform(mainEl, panels) {
              if (!mainEl || !panels || !panels.chatPanel || !panels.previewPanel || !panels.sendPanel) return;
              const w = mainEl.clientWidth;
              const idx = fromPanel === 'preview' ? 2 : (fromPanel === 'send' ? 0 : 1);
              const x = (-idx * w + dx) + 'px';
              panels.sendPanel.style.transform = 'translateX(' + x + ')';
              panels.chatPanel.style.transform = 'translateX(' + x + ')';
              panels.previewPanel.style.transform = 'translateX(' + x + ')';
            }
            function finishSwipe() {
              if (lock !== 'horizontal') { lock = null; return; }
              const mainEl = getMain();
              const panels = getPanels(mainEl);
              if (mainEl) mainEl.classList.remove('swiping'); // 恢复过渡；内联 transform 仍占住当前手势位置
              let nextPanel = fromPanel;
              if (dx < -SWIPE_THRESHOLD) {
                if (fromPanel === 'send') nextPanel = 'chat';
                else if (fromPanel === 'chat') nextPanel = 'preview';
              } else if (dx > SWIPE_THRESHOLD) {
                if (fromPanel === 'preview') nextPanel = 'chat';
                else if (fromPanel === 'chat') nextPanel = 'send';
              }
              const moved = nextPanel !== fromPanel;
              if (typeof window.__cwSetMainPanel === 'function') window.__cwSetMainPanel(nextPanel);
              else if (mainEl) {
                mainEl.classList.toggle('tab-send', nextPanel === 'send');
                mainEl.classList.toggle('tab-preview', nextPanel === 'preview');
              }
              // ★优化：进度条收尾——切换成功显示目标色后淡出，未达标回弹色淡出
              if (_ind) {
                _ind.classList.remove('on');
                _ind.style.background = moved ? 'var(--sage)' : 'var(--accent)';
                _ind.style.width = '100%';
                win.setTimeout(function () { if (_ind) { _ind.style.width = '0'; _ind.style.background = ''; } }, 170);
              }
              if (moved) {
                try { if (navigator && navigator.vibrate) navigator.vibrate(8); } catch (_vibErr) {}
              }
              // 双 rAF：先让浏览器按内联位置绘制一帧（与手指离开点一致，无跳变），再清内联触发 CSS 过渡
              win.requestAnimationFrame(function () {
                win.requestAnimationFrame(function () {
                  const _m2 = getMain();
                  const _p2 = getPanels(_m2);
                  if (!_p2.chatPanel) return;
                  _p2.sendPanel.style.transform = '';
                  _p2.chatPanel.style.transform = '';
                  _p2.previewPanel.style.transform = '';
                });
              });
              lock = null;
            }
            E.doc.addEventListener('touchstart', function (e) {
              const mainEl = getMain();
              if (!mainEl) { lock = 'skip'; return; }
              const panels = getPanels(mainEl);
              if (!panels.chatPanel || !panels.previewPanel || !panels.sendPanel) { lock = 'skip'; return; }
              const _singlePanelMode = win.matchMedia('(max-width:900px)').matches ||
                (win.matchMedia('(pointer:coarse)').matches && win.matchMedia('(max-height:600px)').matches);
              if (!_singlePanelMode) { lock = 'skip'; return; }
              const t = e.touches && e.touches[0];
              if (!t) { lock = 'skip'; return; }
              const node = e.target;
              startX = t.clientX; startY = t.clientY; lock = null; dx = 0; lockDx = 0;
              try { _ind = E.doc.getElementById('swipeIndicator'); } catch (_indErr) { _ind = null; }
              if (_ind) { _ind.style.width = '0'; _ind.classList.remove('on'); }
              if (node && node.closest && node.closest('input,textarea,select,[contenteditable="true"]')) { lock = 'skip'; return; }
              if (inHScroller(node, mainEl)) { lock = 'skip'; return; }
              fromPanel = mainEl.classList.contains('tab-preview') ? 'preview' :
                (mainEl.classList.contains('tab-send') ? 'send' : 'chat');
            }, { passive: true });
            E.doc.addEventListener('touchmove', function (e) {
              if (lock === 'skip' || lock === 'vertical') return;
              const mainEl = getMain();
              if (!mainEl) return;
              const t = e.touches && e.touches[0];
              if (!t) return;
              const rawDx = t.clientX - startX, rawDy = t.clientY - startY;
              if (lock !== 'horizontal') {
                // ★优化：方向判定更稳——水平位移≥10px 且明显强于垂直（≥1.5倍）才接管，
                //   聊天/预览的上下滚动不再容易被轻微水平分量误劫持
                if (Math.abs(rawDx) < 10 || Math.abs(rawDx) <= Math.abs(rawDy) * 1.5) return;
                if (rawDx > 0 && startX < BACK_EDGE_GUARD) {
                  lock = 'skip';
                  return;
                }
                lock = 'horizontal';
                lockDx = rawDx;   // ★优化：记录接管瞬间位移，后续从接管点跟手
                mainEl.classList.add('swiping');
              }
              dx = rawDx - lockDx;
              if (fromPanel === 'send' && dx > 0) dx *= EDGE_RATIO;
              if (fromPanel === 'preview' && dx < 0) dx *= EDGE_RATIO;
              // ★优化：进度指示条实时跟随（达到阈值即满，反向拖动弱化）
              if (_ind) {
                const _pct = Math.min(Math.abs(dx) / SWIPE_THRESHOLD, 1) * 100;
                _ind.style.width = _pct + '%';
                if (_pct > 0) _ind.classList.add('on');
              }
              applyTransform(mainEl, getPanels(mainEl));
              if (e.cancelable) e.preventDefault();
            }, { passive: false });
            E.doc.addEventListener('touchend', finishSwipe, { passive: true });
            E.doc.addEventListener('touchcancel', finishSwipe, { passive: true });
          })();
          // ========== Agent模式：无Tab切换按钮（renderChatUI 已移除 tab-switcher，此绑定自然为空，仅留注释说明） ==========
        };


        // ★v242 bindScrollControls（从 bindEvents 抽出，依赖同闭包，签名不变）
        E.bindScrollControls = function bindScrollControls() {
          // ctx-bar 模块按钮（updateCtxBar 内部已绑定，这里兜底）
          const ctxMods = E.doc.querySelectorAll('.ctx-mod');
          for (let cm = 0; cm < ctxMods.length; cm++) {
            if (!ctxMods[cm].getAttribute('data-bound')) {
              ctxMods[cm].setAttribute('data-bound', '1');
              ctxMods[cm].addEventListener('click', function() {
                const mod = this.getAttribute('data-mod');
                if (mod) E.handleQuickAction(mod);
              });
            }
          }
          // ★3.1.14：顶部快捷指令条（Agent / 检查 / 写入酒馆…）在 PC 上只能靠横向滚动条，
          //   而这条样式里 scrollbar-width:none，鼠标既滚不动也拖不动 → 补「滚轮横向滚 + 按住拖拽」。
          const qa = E.doc.getElementById('ctxActions');
          if (qa && !qa.__cwHScrollBound) {
            qa.__cwHScrollBound = true;
            const _canScroll = function() { return qa.scrollWidth > qa.clientWidth + 2; };
            const _updateState = function() { try { qa.classList.toggle('is-scrollable', _canScroll()); } catch (_usErr) {} };
            try { _updateState(); setTimeout(_updateState, 260); } catch (_usInitErr) {}
            qa.addEventListener('wheel', function(e) {
              if (!_canScroll()) return;
              const d = (e.deltaY || 0) + (e.deltaX || 0);
              if (!d) return;
              e.preventDefault();
              qa.scrollLeft += d;
            }, { passive: false });
            let _drag = null;
            qa.addEventListener('pointerdown', function(e) {
              if (e.button !== 0 || !_canScroll()) return;
              _drag = { id: (typeof e.pointerId === 'number') ? e.pointerId : null, x: e.clientX, left: qa.scrollLeft, moved: false };
            });
            qa.addEventListener('pointermove', function(e) {
              if (!_drag) return;
              if (_drag.id != null && typeof e.pointerId === 'number' && e.pointerId !== _drag.id) return;
              const dx = e.clientX - _drag.x;
              if (!_drag.moved && Math.abs(dx) > 4) { _drag.moved = true; qa.classList.add('is-dragging'); }
              if (!_drag.moved) return;
              qa.scrollLeft = _drag.left - dx;
              e.preventDefault();
            });
            const _endDrag = function() {
              if (!_drag) return;
              if (_drag.moved) qa.__cwDragGuard = Date.now();
              _drag = null;
              qa.classList.remove('is-dragging');
            };
            qa.addEventListener('pointerup', _endDrag);
            qa.addEventListener('pointercancel', _endDrag);
            qa.addEventListener('pointerleave', function(e) { if (_drag && e.buttons === 0) _endDrag(); });
            // 拖拽结束时系统补发的那次 click 不应触发快捷动作
            qa.addEventListener('click', function(e) {
              if (qa.__cwDragGuard && Date.now() - qa.__cwDragGuard < 260) {
                e.stopPropagation();
                e.preventDefault();
              }
            }, true);
            // ★3.1.15 修复：这里误用了只在外层浮动图标闭包里定义的 pWin → ReferenceError，
            //   抛在 bindScrollControls 中间，导致后面的 bindSwipeGesture() 永远执行不到，
            //   移动端左右滑动整块失效（用户实况）。改用 doc 自己的 window。
            try { (E.doc.defaultView || window).addEventListener('resize', _updateState, { passive: true }); } catch (_rsErr) {}
          }
          const sbBtn = E.doc.getElementById('scrollBottomBtn');
          if (sbBtn) {
            sbBtn.addEventListener('click', E.scrollChat);
          }
          // ★ 第14轮：回顶部按钮（滚动离开顶部时显示，点击平滑回顶）
          const stBtn = E.doc.getElementById('scrollTopBtn');
          if (stBtn) {
            stBtn.addEventListener('click', function() {
              let _pvReduced = false;
              try { _pvReduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (_) {}
              try { cm.scrollTo({ top: 0, behavior: _pvReduced ? 'auto' : 'smooth' }); }
              catch (_stc) { cm.scrollTop = 0; }
            });
          }
          const cm = E.doc.getElementById('chatMessages');
          if (cm) {
            cm.addEventListener('scroll', function() {
              const btns = E.doc.getElementById('scrollBtns');
              if (btns) {
                if (cm.scrollTop < cm.scrollHeight - cm.clientHeight - 100) {
                  btns.classList.add('show');
                } else {
                  btns.classList.remove('show');
                }
              }
              // ★ 第14轮：回顶部按钮显隐（离开顶部>120px 才出现）
              try {
                const _st = E.doc.getElementById('scrollTopBtn');
                if (_st) _st.style.display = cm.scrollTop > 120 ? 'inline-flex' : 'none';
              } catch (_stE) {}
            });
          }
          // ★v3.1.26 消息导航：相邻消息上下条跳转 + 消息目录弹层（长对话快速定位）
          function _cwMsgNodes() { return cm ? Array.prototype.slice.call(cm.querySelectorAll('.chat-msg')) : []; }
          function _cwScrollToMsgNode(node) {
            if (!node) return;
            let _navReduced = false;
            try { _navReduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (_) {}
            try { node.scrollIntoView({ behavior: _navReduced ? 'auto' : 'smooth', block: 'center' }); }
            catch (_si) { try { node.scrollIntoView(); } catch (_) {} }
            try {
              node.classList.remove('cw-msg-flash');
              void node.offsetWidth;
              node.classList.add('cw-msg-flash');
              setTimeout(function() { node.classList.remove('cw-msg-flash'); }, 1200);
            } catch (_fl) {}
          }
          function _cwCurrentMsgIndex(nodes) {
            if (!cm || !nodes.length) return -1;
            const _cy = cm.getBoundingClientRect().top + cm.clientHeight * 0.4;
            let cur = -1;
            nodes.forEach(function(n, i) { const r = n.getBoundingClientRect(); if (r.top <= _cy) cur = i; });
            return cur;
          }
          const prevMsgBtn = E.doc.getElementById('prevMsgBtn');
          if (prevMsgBtn) {
            prevMsgBtn.addEventListener('click', function() {
              const nodes = _cwMsgNodes();
              if (!nodes.length) return;
              const cur = _cwCurrentMsgIndex(nodes);
              _cwScrollToMsgNode(cur > 0 ? nodes[cur - 1] : nodes[0]);
            });
          }
          const nextMsgBtn = E.doc.getElementById('nextMsgBtn');
          if (nextMsgBtn) {
            nextMsgBtn.addEventListener('click', function() {
              const nodes = _cwMsgNodes();
              if (!nodes.length) return;
              const cur = _cwCurrentMsgIndex(nodes);
              _cwScrollToMsgNode(cur >= 0 && cur < nodes.length - 1 ? nodes[cur + 1] : nodes[nodes.length - 1]);
            });
          }
          const msgNavBtn = E.doc.getElementById('msgNavBtn');
          const msgNavPop = E.doc.getElementById('msgNavPopover');
          function _cwBuildMsgNav() {
            if (!msgNavPop || !cm) return;
            // ★3.1.62 消息导航以「用户消息」为目录主体：只收集 .chat-msg.user，
            //   不再把 AI 思考 / 执行消息混入导航；序号按用户发言顺序编号。
            const allNodes = _cwMsgNodes();
            const userNodes = allNodes.filter(function(n) { return n.classList.contains('user'); });
            const cur = _cwCurrentMsgIndex(userNodes);
            let html = '<div class="msg-nav-pop-head">' + svgIcon('msgNav', 14) + '<span>消息导航</span><span class="mnp-count">' + userNodes.length + ' 条</span></div><div class="msg-nav-pop-list">';
            if (!userNodes.length) {
              html += '<div class="mnp-empty">暂无你的消息</div>';
            } else {
              userNodes.forEach(function(n, i) {
                const snip = (n.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60) || '(空消息)';
                html += '<button class="mnp-item' + (i === cur ? ' is-current' : '') + '" data-idx="' + i + '" type="button" title="' + _escapeHtml(snip) + '">' +
                  '<span class="mnp-idx">#' + (i + 1) + '</span>' +
                  '<span class="mnp-role user">我</span>' +
                  '<span class="mnp-snip">' + _escapeHtml(snip) + '</span></button>';
              });
            }
            html += '</div>';
            msgNavPop.innerHTML = html;
            msgNavPop.querySelectorAll('.mnp-item').forEach(function(b) {
              b.addEventListener('click', function() {
                const idx = parseInt(b.getAttribute('data-idx'), 10);
                // 点击时重新取一次用户节点，避免弹层打开期间聊天重渲染导致引用失效
                const fresh = _cwMsgNodes().filter(function(n) { return n.classList.contains('user'); });
                const target = fresh[idx] || userNodes[idx];
                if (target) _cwScrollToMsgNode(target);
                msgNavPop.hidden = true;
                if (msgNavBtn) msgNavBtn.classList.remove('is-active');
              });
            });
          }
          if (msgNavBtn && msgNavPop) {
            msgNavBtn.addEventListener('click', function(e) {
              e.stopPropagation();
              const willOpen = msgNavPop.hidden;
              if (willOpen) {
                _cwBuildMsgNav();
                msgNavPop.hidden = false;
                msgNavBtn.classList.add('is-active');
              } else {
                msgNavPop.hidden = true;
                msgNavBtn.classList.remove('is-active');
              }
            });
            E.doc.addEventListener('click', function(e) {
              if (msgNavPop.hidden) return;
              if (!msgNavPop.contains(e.target) && !(msgNavBtn && msgNavBtn.contains(e.target))) {
                msgNavPop.hidden = true;
                if (msgNavBtn) msgNavBtn.classList.remove('is-active');
              }
            });
            E.doc.addEventListener('keydown', function(e) {
              if (e.key === 'Escape' && !msgNavPop.hidden) {
                msgNavPop.hidden = true;
                if (msgNavBtn) msgNavBtn.classList.remove('is-active');
              }
            });
          }
        };


        // ★v242 bindPreviewControls（从 bindEvents 抽出，依赖同闭包，签名不变）
        E.bindPreviewControls = function bindPreviewControls() {
          const exportLogBtn = E.doc.getElementById('exportLogBtn');
          if (exportLogBtn) {
            exportLogBtn.addEventListener('click', E.exportChatLogs);
          }
          // ★v3.1.26 导入聊天记录（与导出对称，隐藏 file input 由 importChatLogs 自建）
          const importLogBtn = E.doc.getElementById('importLogBtn');
          if (importLogBtn) {
            importLogBtn.addEventListener('click', function(e) {
              if (e) e.stopPropagation();
              try { E.importChatLogs(); } catch (_ilErr) { logWarn('importLogBtn', _ilErr); }
            });
          }
          // ★ 第11轮：刷新预览按钮（强制重建预览面板）
          const refreshPreviewBtn = E.doc.getElementById('refreshPreviewBtn');
          if (refreshPreviewBtn) {
            refreshPreviewBtn.addEventListener('click', function(e) {
              if (e) e.stopPropagation();
              try {
                E._renderPreviewImpl();
                showToast('预览已刷新', 'success');
              } catch (_rpErr) { logWarn('refreshPreview', _rpErr); }
            });
          }
          // ★ 第12轮：导出角色卡JSON快捷按钮（复用工作区菜单 export-card 逻辑）
          const exportCardJsonBtn = E.doc.getElementById('exportCardJsonBtn');
          if (exportCardJsonBtn) {
            exportCardJsonBtn.addEventListener('click', function(e) {
              if (e) e.stopPropagation();
              try { E.exportCardJson(); } catch (_ecErr) { logWarn('exportCardJsonBtn', _ecErr); }
            });
          }
          // ★v3.1.26 预览头部导入角色卡（与导出按钮并排，复用 showImportModal）
          const importCardJsonBtn = E.doc.getElementById('importCardJsonBtn');
          if (importCardJsonBtn) {
            importCardJsonBtn.addEventListener('click', function(e) {
              if (e) e.stopPropagation();
              try { E.showImportModal(); } catch (_icErr) { logWarn('importCardJsonBtn', _icErr); }
            });
          }
          // ★ 第11轮：预览全部展开/收起开关（统一折叠所有 pv-section）
          const toggleAllPreviewBtn = E.doc.getElementById('toggleAllPreviewBtn');
          if (toggleAllPreviewBtn) {
            toggleAllPreviewBtn.addEventListener('click', function(e) {
              if (e) e.stopPropagation();
              try {
                const body = E.doc.getElementById('previewBody');
                if (!body) return;
                const sections = body.querySelectorAll('.pv-section');
                if (!sections.length) { showToast('预览还没有内容', 'info'); return; }
                let anyCollapsed = false;
                for (let _si = 0; _si < sections.length; _si++) {
                  if (sections[_si].classList.contains('collapsed')) { anyCollapsed = true; break; }
                }
                // 有收起的→全部展开；全部展开→统一收起
                const goCollapse = !anyCollapsed;
                for (let _si2 = 0; _si2 < sections.length; _si2++) {
                  sections[_si2].classList.toggle('collapsed', goCollapse);
                }
                this.classList.toggle('is-active', goCollapse);
                this.setAttribute('title', goCollapse ? '全部展开' : '全部收起');
              } catch (_taErr) { logWarn('toggleAllPreview', _taErr); }
            });
          }
          const qBtns = E.doc.querySelectorAll('.quick-btn');
          for (let i = 0; i < qBtns.length; i++) {
            qBtns[i].addEventListener('click', function() {
              const action = this.getAttribute('data-action');
              E.handleQuickAction(action);
            });
          }
        };


        // ★v242 bindKeyboard（从 bindEvents 抽出，依赖同闭包，签名不变）
        E.bindKeyboard = function bindKeyboard() {
          // 键盘事件：
          //   · 桌面：单纯 Enter = 换行（textarea 默认行为，不拦截）；Ctrl/Cmd + Enter = 发送
          //   · 移动端：软键盘 Enter/Send 键 = 换行（textarea 默认行为），点击纸飞机按钮才发送
          //   · 通用：中文/日文输入法合成中（isComposing）一律不触发发送，避免候选上屏阶段误发送
          //   · Shift+Enter 与 Ctrl+Enter 区分：Shift 保留给"语义换段"（仍换行），Ctrl/Cmd 才发送
          E.input.addEventListener('keydown', function(e) {
            // ★ 第12轮：↑/↓ 翻输入历史（仅桌面/物理键盘，不拦截合成输入与修饰键组合）
            if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && !e.isComposing && !e.ctrlKey && !e.metaKey && !e.altKey) {
              e.preventDefault();
              if (E._inputHistory.length === 0) return;
              if (e.key === 'ArrowUp') {
                if (E._histIdx === -1) { E._histDraft = E.input.value; E._histIdx = E._inputHistory.length - 1; }
                else if (E._histIdx > 0) E._histIdx--;
                E.input.value = E._inputHistory[E._histIdx];
              } else {
                if (E._histIdx === -1) return;
                E._histIdx++;
                if (E._histIdx >= E._inputHistory.length) { E._histIdx = -1; E.input.value = E._histDraft; }
                else E.input.value = E._inputHistory[E._histIdx];
              }
              try { if (typeof E._cwAutoGrowComposer === 'function') E._cwAutoGrowComposer(E.input); else { E.input.style.height = 'auto'; E.input.style.height = E.input.scrollHeight + 'px'; } } catch (_) { E.input.style.height = 'auto'; E.input.style.height = E.input.scrollHeight + 'px'; }
              return;
            }
            if (e.key !== 'Enter') return;
            // 合成中：直接 return，交给 textarea 默认换行
            if (e.isComposing) return;
            // Ctrl(Mac:Cmd) + Enter → 发送（所有设备）
            const sendModifier = e.ctrlKey || e.metaKey;
            // ★ 用户要求（修正）：手机/平板键盘的回车键 = 换行（发送用右下角发送按钮），
            //   不再让触摸设备 Enter 直接发送；桌面保持 Ctrl+Enter 发送 / Enter 换行
            if (sendModifier) {
              e.preventDefault();
              E.handleSend();
            }
            // 其他情况（纯 Enter / Shift+Enter / 触摸回车）：不 prevent，textarea 默认换行
          });
          // 提示：在 sendBtn title / 底部 hint 动态加上正确的发送方式（Mac=⌘, Win/Linux=Ctrl；触摸设备=点发送按钮，回车换行）
          try {
            const _ua = typeof navigator !== 'undefined' ? (navigator.platform || navigator.userAgent || '') : '';
            const _isMac = /Mac|iPhone|iPad|iPod/i.test(_ua);
            const _mod = _isMac ? '⌘' : 'Ctrl';
            let _coarse = false;
            try {
              const _uaH = (typeof navigator !== 'undefined') ? (navigator.userAgent || '') : '';
              const _mobileUA2 = /Android|iPhone|iPad|iPod|Mobile|Windows Phone/i.test(_uaH);
              _coarse = !!(window.matchMedia && window.matchMedia('(pointer:coarse)').matches) ||
                (_mobileUA2 && (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0));
            } catch (_) {}
            const _sendHint = _coarse ? '点发送按钮' : (_mod + '+Enter');
            const _newlineHint = 'Enter';
            E.sendBtn.setAttribute('title', '发送（' + _sendHint + '）');
            E.sendBtn.setAttribute('aria-label', '发送（' + _sendHint + '）');
            const _hintEl = E.doc.getElementById('chatInputHint');
            if (_hintEl) {
              // ★ 第15轮：桌面端补 Ctrl+S 写入提示（触摸端无修饰键不显示）
              const _saveHint = _coarse ? '' : (' · <span class="kbd">' + _mod + '+S</span> 写入');
              _hintEl.innerHTML = '<span class="kbd">' + _sendHint + '</span> 发送 · <span class="kbd">' + _newlineHint + '</span> 换行' + _saveHint;
            }
          } catch (_hm) {}
          E.input.addEventListener('input', function() {
            E.updateCharCount();
            E.updateSendBtnPulse();
            // ★ 第12轮：用户手动输入时退出历史浏览模式
            E._histIdx = -1;
            // 自动变高按动画帧合并，避免输入法高频 input 事件触发多次同步布局。
            try {
              if (E._inputGrowRaf != null) cancelAnimationFrame(E._inputGrowRaf);
              const _inputEl = this;
              E._inputGrowRaf = requestAnimationFrame(function() {
                E._inputGrowRaf = null;
                if (!_inputEl || !_inputEl.isConnected) return;
                try { if (typeof E._cwAutoGrowComposer === 'function') E._cwAutoGrowComposer(_inputEl); else { _inputEl.style.height = 'auto'; _inputEl.style.height = _inputEl.scrollHeight + 'px'; } } catch (_) { _inputEl.style.height = 'auto'; _inputEl.style.height = _inputEl.scrollHeight + 'px'; }
              });
            } catch (_growErr) {}
          });
          // 迭代1·M1+H2：`<details>` 展开态捕获监听——必须绑 doc（body 随 renderChatUI 重建，绑 body 会丢）
          if (!E._pvToggleBound) {
            E._pvToggleBound = true;
            // ★3.1.34 点击条目 summary 前记录其相对 #previewBody 视口顶的位置，供 toggle 后校正滚动
            E.doc.addEventListener('click', function(e) {
              try {
                const sm = e.target && e.target.closest ? e.target.closest('.pv-entry > summary') : null;
                if (!sm) return;
                const d = sm.closest('details.pv-entry[data-pv-comment]');
                if (!d) return;
                const body = d.closest('#previewBody');
                if (!body) return;
                const br = body.getBoundingClientRect();
                d.__cwAnchor = { body: body, top: sm.getBoundingClientRect().top - br.top };
              } catch (_aErr) {}
            }, true);
            E.doc.addEventListener('toggle', function(e) {
              const d = e.target;
              if (!d || d.tagName !== 'DETAILS') return;
              const c = d.getAttribute('data-pv-comment');
              if (!c) return;
              if (d.open) E._pvExpanded[c] = true; else delete E._pvExpanded[c];
              // ★3.1.34 折叠/展开后校正 #previewBody 滚动：原生 details 收起时内容高度骤减，
              //   scrollTop 不校正会让视口跳到下方条目（用户反馈「收起后跑到下方」）。
              //   只用 scrollTop 手动补偿，绝不用 scrollIntoView（.main 三栏横排会被横向滚偏）。
              const anchor = d.__cwAnchor;
              if (anchor && anchor.body) {
                const body = anchor.body;
                const correct = function() {
                  try {
                    const sm = d.querySelector('summary');
                    if (!sm || !body.isConnected) return;
                    const br = body.getBoundingClientRect();
                    const now = sm.getBoundingClientRect().top - br.top;
                    const delta = now - anchor.top;
                    if (Math.abs(delta) > 0.5) body.scrollTop += delta;
                  } catch (_scErr) {}
                  d.__cwAnchor = null;
                };
                requestAnimationFrame(correct);
                // 折叠动画 / 高度 clamp 可能在首帧后才稳定，320ms 后再补一次
                setTimeout(correct, 320);
              }
            }, true);
          }
          // Esc：关闭最上层模态框
          if (!E._docKeydownBound) {
            E._docKeydownBound = true;
            E.doc.addEventListener('keydown', function(e) {
              // ★ 第13轮：Ctrl/Cmd+S 一键写入酒馆（覆盖浏览器默认保存页）
              if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (e.key === 's' || e.key === 'S')) {
                e.preventDefault();
                try {
                  E.saveCharacter();
                } catch (err) { logWarn('ctrlS-save', err); }
                return;
              }
              // ★第18轮：按 ? 打开快捷键总览浮层（输入框/输入控件内不触发，避免打字误弹）
              if (e.key === '?' && !e.ctrlKey && !e.metaKey && !e.altKey) {
                try {
                  const _tg = e.target;
                  const _inInput = _tg && (_tg.tagName === 'TEXTAREA' || _tg.tagName === 'INPUT' || (_tg.isContentEditable));
                  if (!_inInput) {
                    e.preventDefault();
                    E.showShortcutHelp();
                  }
                } catch (_shErr) { logWarn('shortcutHelp', _shErr); }
                return;
              }
              // ★ 第13轮：Agent选项数字快捷键（仅选项条可见时，桌面按1/2/3快速选择；输入框内打字数字不劫持）
              if (e.key >= '1' && e.key <= '9' && !e.ctrlKey && !e.metaKey && !e.altKey) {
                try {
                  const _tgN = e.target;
                  const _inInputN = _tgN && (_tgN.tagName === 'TEXTAREA' || _tgN.tagName === 'INPUT' || (_tgN.isContentEditable));
                  if (_inInputN) return;
                  const _obar = E.doc.getElementById('agentOptionsBar');
                  if (_obar && _obar.style.display !== 'none') {
                    const _obtns = _obar.querySelectorAll('.opt-btn');
                    const _oidx = parseInt(e.key, 10) - 1;
                    if (_oidx >= 0 && _oidx < _obtns.length && _obtns[_oidx]) {
                      _obtns[_oidx].click();
                      e.preventDefault();
                      return;
                    }
                  }
                } catch (_okErr) {}
              }
              if (e.key !== 'Escape') return;
              // ★第18轮：Esc 优先关闭快捷键总览浮层
              try {
                const _shp = E.doc.getElementById('shortcutHelp');
                if (_shp && _shp.parentNode) { _shp.parentNode.removeChild(_shp); e.preventDefault(); return; }
              } catch (_shpErr) {}
              // 1) 先尝试关闭最上层模态框（json-modal / modal）
              const modals = E.doc.querySelectorAll('.json-modal, .modal');
              for (let i = modals.length - 1; i >= 0; i--) {
                if (modals[i].parentNode) {
                  modals[i].remove();
                  e.preventDefault();
                  return;
                }
              }
              // ★ 第13轮：无模态时，Esc 取消 Agent 选项条
              try {
                const _obar2 = E.doc.getElementById('agentOptionsBar');
                if (_obar2 && _obar2.style.display !== 'none') {
                  const _oc = _obar2.querySelector('[data-opt-cancel]');
                  if (_oc) { _oc.click(); e.preventDefault(); return; }
                }
              } catch (_ocErr) {}
              // ★ 第15轮：Esc 关闭工作区下拉菜单（与模态/选项条一致）
              try {
                const _wsdd = E.doc.getElementById('wsDropdown');
                if (_wsdd && _wsdd.classList.contains('show')) {
                  _wsdd.classList.remove('show');
                  e.preventDefault();
                  return;
                }
              } catch (_wsErr) {}
              // ★ 第13轮：Esc 关闭后若无任何模态，解锁背景滚动（防锁定残留）
              try {
                if (!E.doc.querySelector('.json-modal, .modal')) E.doc.body.classList.remove('modal-open');
              } catch (_ul) {}
            });
          }
        };


        // ★v242 bindChatImageUpload（从 bindEvents 抽出，依赖同闭包，签名不变）
        E.bindChatImageUpload = function bindChatImageUpload() {
          // ★聊天上传图片：选图 → 压缩 → 待发送 dataURL + 预览条显示
          const chatImgBtn = E.doc.getElementById('chatImgBtn');
          if (chatImgBtn) {
            let _imgInput = null;
            chatImgBtn.addEventListener('click', function(e) {
              if (e) e.stopPropagation();
              if (E.isGenerating) {
                showToast('AI 生成中，请等待完成后再上传图片', 'info', 3000);
                return;
              }
              if (!_imgInput) {
                _imgInput = E.doc.createElement('input');
                _imgInput.type = 'file';
                _imgInput.accept = 'image/*';
                _imgInput.style.display = 'none';
                _imgInput.addEventListener('change', function(ev) {
                  const f = ev.target.files && ev.target.files[0];
                  if (!f) return;
                  const fr = new FileReader();
                  fr.onload = function(ev2) {
                    const raw = String(ev2.target.result || '');
                    E.compressImageDataUrl(raw, 1280, 0.90).then(function(small) {
                      E.pendingChatImage = small;
                      const prev = E.doc.getElementById('chatImgPreview');
                      const thumb = E.doc.getElementById('chatImgThumb');
                      const nameEl = E.doc.getElementById('chatImgName');
                      if (prev) prev.style.display = 'flex';
                      if (thumb) thumb.src = small;
                      if (nameEl) nameEl.textContent = f.name + '（' + Math.round(small.length / 1024) + ' KB · 视觉输入）';
                      try { showToast('📷 图片已准备为视觉输入；发送后会交给当前模型直接读取', 'success', 5000); } catch (_imgToastErr) {}
                      // ★3.2.4 只挂图不写字时发送键必须可点：has-text（决定 .btn-send 从 width:0;opacity:0 展开）只由 updateSendBtnPulse 刷新，
                      //   而选图这条路径此前只改预览条、没有刷新发送键 → 纯图片消息永远没有可点的发送键。
                      try { if (typeof E.updateSendBtnPulse === 'function') E.updateSendBtnPulse(); } catch (_imgSbErr) {}
                      try { if (typeof E.updateCharCount === 'function') E.updateCharCount(true); } catch (_imgUcErr) {}
                      // ★3.2.4 移动端：系统文件选择器关闭后焦点落在 body，键盘不回位；只在焦点确实丢了时还给输入框。
                      try {
                        const _imgAe = E.doc.activeElement;
                        if (typeof E._cwIsMobileComposer === 'function' && E._cwIsMobileComposer() && (!_imgAe || _imgAe === E.doc.body)) {
                          const _imgCi = E.doc.getElementById('chatInput');
                          if (_imgCi) _imgCi.focus({ preventScroll: true });
                        }
                      } catch (_imgFocErr) {}
                    }).catch(function() {
                      try { showToast('图片处理失败，请换一张', 'error'); } catch (_) {}
                    });
                  };
                  fr.onerror = function() {
                    try { showToast('图片读取失败', 'error'); } catch (_) {}
                  };
                  fr.readAsDataURL(f);
                  ev.target.value = '';
                });
                E.doc.body.appendChild(_imgInput);
              }
              _imgInput.click();
            });
          }
          const chatImgRemove = E.doc.getElementById('chatImgRemove');
          if (chatImgRemove) {
            chatImgRemove.addEventListener('click', function(e) {
              if (e) e.stopPropagation();
              E.pendingChatImage = '';
              const prev = E.doc.getElementById('chatImgPreview');
              if (prev) { prev.style.display = 'none'; }
              try { if (typeof E.updateSendBtnPulse === 'function') E.updateSendBtnPulse(); } catch (_rmSbErr) {}
              try { E.updateCharCount(true); } catch (_rmUcErr) {}
            });
          }
          // ★v318.7 点缩略图看大图
          const _chatImgThumb = E.doc.getElementById('chatImgThumb');
          if (_chatImgThumb) {
            _chatImgThumb.addEventListener('click', function(e) {
              if (e) e.stopPropagation();
              if (E.pendingChatImage) E._openImageLightbox(E.pendingChatImage);
            });
          }
          // ===== ★v318.4 文件附件：按钮 / 多选 / 拖拽 =====
          const chatFileBtn = E.doc.getElementById('chatFileBtn');
          let _fileInput = null;
          if (chatFileBtn) {
            chatFileBtn.addEventListener('click', function(e) {
              if (e) e.stopPropagation();
              if (E.isGenerating) {
                showToast('AI 生成中，请等待完成后再上传文件', 'info', 3000);
                return;
              }
              if (!_fileInput) {
                _fileInput = E.doc.createElement('input');
                _fileInput.type = 'file';
                _fileInput.multiple = true;
                // 不限格式：不设 accept
                _fileInput.style.display = 'none';
                _fileInput.addEventListener('change', function(ev) {
                  E._addChatFiles(ev.target.files);
                  ev.target.value = '';
                });
                E.doc.body.appendChild(_fileInput);
              }
              _fileInput.click();
            });
          }
          // ===== ★v318.5「+」附件菜单 + 两个胶囊开关 =====
          const _attachBtn = E.doc.getElementById('chatAttachBtn');
          const _attachMenu = E.doc.getElementById('attachMenu');
          const _closeAttachMenu = function() {
            if (_attachMenu) _attachMenu.style.display = 'none';
            if (_attachBtn) _attachBtn.setAttribute('aria-expanded', 'false');
          };
          if (_attachBtn && _attachMenu) {
            _attachBtn.addEventListener('click', function(e) {
              e.stopPropagation();
              // ★3.1.47 ⊕ 改为打开底部加号面板（图三风网格）；原 attachMenu 已迁入面板作为「上传图片/文件」格子
              if (E.isGenerating) { showToast('AI 生成中，请等待完成后再添加附件', 'info', 3000); return; }
              if (typeof E._cwTogglePlusSheet === 'function') { E._cwTogglePlusSheet(); return; }
              _attachMenu.style.display = 'flex';
              _attachBtn.setAttribute('aria-expanded', 'true');
            });
            // 外部点击关闭：document 级监听只绑一次（renderChatUI 会重跑 bindEvents，避免监听叠加）
            if (!E.doc.__cwAttachMenuOutside) {
              E.doc.__cwAttachMenuOutside = true;
              E.doc.addEventListener('click', function(e) {
                const m = E.doc.getElementById('attachMenu');
                if (!m || m.style.display === 'none') return;
                const b = E.doc.getElementById('chatAttachBtn');
                if (m.contains(e.target) || (b && (b === e.target || b.contains(e.target)))) return;
                m.style.display = 'none';
                if (b) b.setAttribute('aria-expanded', 'false');
              });
            }
          }
          // ★v318.6 消息气泡里的附件芯片：点开查看提取到的文本（document 级只绑一次）+ Esc 关闭菜单
          if (!E.doc.__cwAttChipBound) {
            E.doc.__cwAttChipBound = true;
            E.doc.addEventListener('click', function(e) {
              const chip = (e.target && e.target.closest) ? e.target.closest('.caf-chip[data-att]') : null;
              if (!chip) return;
              const mi = parseInt(chip.getAttribute('data-msg'), 10);
              const ai = parseInt(chip.getAttribute('data-att'), 10);
              try {
                const msgs = E.getCurrentMessages();
                const m = msgs && msgs[mi];
                const a = m && m.attachments && m.attachments[ai];
                if (a) E._openAttachmentViewer(a.name, a.text, a.note);
              } catch (_attClickErr) { logWarn('attachmentChip', _attClickErr); }
            });
            E.doc.addEventListener('keydown', function(e) {
              if (!e || e.key !== 'Escape') return;
              const m = E.doc.getElementById('attachMenu');
              if (m && m.style.display !== 'none') {
                m.style.display = 'none';
                const b = E.doc.getElementById('chatAttachBtn');
                if (b) b.setAttribute('aria-expanded', 'false');
              }
            });
          }
          const _attachFileItem = E.doc.getElementById('attachFileItem');        if (_attachFileItem) {
            _attachFileItem.addEventListener('click', function() {
              _closeAttachMenu();
              const b = E.doc.getElementById('chatFileBtn');
              if (b) b.click();
            });
          }
          const _attachImgItem = E.doc.getElementById('attachImgItem');
          if (_attachImgItem) {
            _attachImgItem.addEventListener('click', function() {
              _closeAttachMenu();
              const b = E.doc.getElementById('chatImgBtn');
              if (b) b.click();
            });
          }
          // 深度思考
          const _thinkBtn = E.doc.getElementById('thinkToggleBtn');
          const _syncThinkBtn = function() {
            if (!_thinkBtn) return;
            _thinkBtn.classList.toggle('is-on', !!E._deepThinkOn);
            _thinkBtn.setAttribute('aria-pressed', E._deepThinkOn ? 'true' : 'false');
          };
          _syncThinkBtn();
          if (_thinkBtn) {
            _thinkBtn.addEventListener('click', function() {
              E._deepThinkOn = !E._deepThinkOn;
              try { localStorage.setItem('szxq_deep_think', E._deepThinkOn ? '1' : '0'); } catch (_dtW) {}
              _syncThinkBtn();
              // ★v318.6 用户要求：点一下亮/灭即可，不弹提示
            });
          }
          // 资料优先
          const _refBtn = E.doc.getElementById('refToggleBtn');
          const _syncRefBtn = function() {
            if (!_refBtn) return;
            _refBtn.classList.toggle('is-on', !!E._refPriorityOn);
            _refBtn.setAttribute('aria-pressed', E._refPriorityOn ? 'true' : 'false');
          };
          _syncRefBtn();
          if (_refBtn) {
            _refBtn.addEventListener('click', function() {
              E._refPriorityOn = !E._refPriorityOn;
              try { window.__cwRefPriority = E._refPriorityOn; } catch (_rp1) {}
              try { localStorage.setItem('szxq_ref_priority', E._refPriorityOn ? '1' : '0'); } catch (_rpW2) {}
              _syncRefBtn();
              // ★v318.6 用户要求：点一下亮/灭即可，不弹提示
            });
          }
          // ★v3.1.23 默认展开正文开关（持久化 szxq_default_expand_body）
          const _expandBodyBtn = E.doc.getElementById('defaultExpandBodyBtn');
          const _syncExpandBodyBtn = function() {
            if (!_expandBodyBtn) return;
            _expandBodyBtn.classList.toggle('is-active', !!S._cwDefaultExpandBody);
            _expandBodyBtn.setAttribute('aria-pressed', S._cwDefaultExpandBody ? 'true' : 'false');
            _expandBodyBtn.title = S._cwDefaultExpandBody
              ? '默认展开正文：开（正文直接平铺显示，不显示折叠条；代码/操作块/思考仍可折叠）'
              : '默认展开正文：关（回答结束后正文默认折叠，点「展开」查看）';
          };
          _syncExpandBodyBtn();
          if (_expandBodyBtn) {
            _expandBodyBtn.addEventListener('click', function() {
              S._cwDefaultExpandBody = !S._cwDefaultExpandBody;
              try { localStorage.setItem('szxq_default_expand_body', S._cwDefaultExpandBody ? '1' : '0'); } catch (_ebW) {}
              _syncExpandBodyBtn();
              try { E.rerenderChatMessages(); } catch (_ebR) {}
              showToast(S._cwDefaultExpandBody ? '📖 已开启：以后 AI 回复的正文默认展开' : '📖 已关闭：AI 回复正文回答后默认折叠', 'info', 3200);
            });
          }
          // ★v3.1.23 显示思考内容开关（持久化 szxq_show_reasoning）
          const _showReasoningBtn = E.doc.getElementById('showReasoningBtn');
          const _syncShowReasoningBtn = function() {
            if (!_showReasoningBtn) return;
            _showReasoningBtn.classList.toggle('is-active', !!S._cwShowReasoning);
            _showReasoningBtn.setAttribute('aria-pressed', S._cwShowReasoning ? 'true' : 'false');
            _showReasoningBtn.title = S._cwShowReasoning
              ? '显示思考内容：开（模型返回思考过程时展示「思考」行）'
              : '显示思考内容：关（完全隐藏思考行，只看正文）';
          };
          _syncShowReasoningBtn();
          if (_showReasoningBtn) {
            _showReasoningBtn.addEventListener('click', function() {
              S._cwShowReasoning = !S._cwShowReasoning;
              try { localStorage.setItem('szxq_show_reasoning', S._cwShowReasoning ? '1' : '0'); } catch (_srW) {}
              _syncShowReasoningBtn();
              // ★v3.1.26 切换思考显隐时保留当前阅读位置（rerender 默认滚到底部，回看历史时会被打断）
              try {
                const _srChat = E.doc.getElementById('chatMessages');
                const _srKeep = _srChat ? _srChat.scrollTop : 0;
                E.rerenderChatMessages();
                if (_srChat) _srChat.scrollTop = _srKeep;
              } catch (_srR) {}
              showToast(S._cwShowReasoning ? '💭 已开启：显示思考内容' : '💭 已关闭：隐藏思考内容', 'info', 3200);
            });
          }
          // ★v3.1.36 「写入后打开角色」开关（持久化 szxq_import_open_char，默认关=opt-in）
          const _importOpenCharBtn = E.doc.getElementById('importOpenCharBtn');
          const _syncImportOpenCharBtn = function() {
            if (!_importOpenCharBtn) return;
            _importOpenCharBtn.classList.toggle('is-active', !!S._cwImportOpenChar);
            _importOpenCharBtn.setAttribute('aria-pressed', S._cwImportOpenChar ? 'true' : 'false');
            _importOpenCharBtn.title = S._cwImportOpenChar
              ? '写入后打开角色：开（写入酒馆成功后自动关闭写卡器，并在酒馆打开该角色）'
              : '写入后打开角色：关（默认；写入成功后停留在写卡器界面，不自动切换）';
          };
          _syncImportOpenCharBtn();
          if (_importOpenCharBtn) {
            _importOpenCharBtn.addEventListener('click', function() {
              S._cwImportOpenChar = !S._cwImportOpenChar;
              try { localStorage.setItem('szxq_import_open_char', S._cwImportOpenChar ? '1' : '0'); } catch (_iocW) {}
              _syncImportOpenCharBtn();
              showToast(S._cwImportOpenChar ? '✅ 已开启：写入酒馆成功后自动关闭并打开角色' : '已关闭：写入后保持写卡器界面', 'info', 3200);
            });
          }
          // ★v3.1.37 「写入前删除同名角色」开关（持久化 szxq_delete_same_name_before_save，默认关=opt-in）
          const _deleteSameNameBtn = E.doc.getElementById('deleteSameNameBtn');
          const _syncDeleteSameNameBtn = function() {
            if (!_deleteSameNameBtn) return;
            _deleteSameNameBtn.classList.toggle('is-active', !!S._cwDeleteSameNameBeforeSave);
            _deleteSameNameBtn.setAttribute('aria-pressed', S._cwDeleteSameNameBeforeSave ? 'true' : 'false');
            _deleteSameNameBtn.title = S._cwDeleteSameNameBeforeSave
              ? '写入前删除同名角色：开（点写入酒馆时先确认删除同名旧角色及其绑定主世界书，保留聊天记录，再全新写入）'
              : '写入前删除同名角色：关（默认；写入时复用/覆盖同名角色，不删除旧卡）';
          };
          _syncDeleteSameNameBtn();
          if (_deleteSameNameBtn) {
            _deleteSameNameBtn.addEventListener('click', function() {
              S._cwDeleteSameNameBeforeSave = !S._cwDeleteSameNameBeforeSave;
              try { localStorage.setItem('szxq_delete_same_name_before_save', S._cwDeleteSameNameBeforeSave ? '1' : '0'); } catch (_dsnW) {}
              _syncDeleteSameNameBtn();
              showToast(S._cwDeleteSameNameBeforeSave ? '✅ 已开启：写入前将先确认并删除同名旧角色（保留聊天记录）' : '已关闭：写入时不删除同名旧角色', 'info', 3400);
            });
          }
          // ★v3.1.38 「展开时显示任务角标」开关（持久化 szxq_float_badge_when_open，默认关=opt-in）
          const _floatBadgeWhenOpenBtn = E.doc.getElementById('floatBadgeWhenOpenBtn');
          const _syncFloatBadgeWhenOpenBtn = function() {
            if (!_floatBadgeWhenOpenBtn) return;
            _floatBadgeWhenOpenBtn.classList.toggle('is-active', !!S._cwFloatBadgeWhenOpen);
            _floatBadgeWhenOpenBtn.setAttribute('aria-pressed', S._cwFloatBadgeWhenOpen ? 'true' : 'false');
            _floatBadgeWhenOpenBtn.title = S._cwFloatBadgeWhenOpen
              ? '展开时显示任务角标：开（主面板展开时悬浮球也显示运行角标）'
              : '展开时显示任务角标：关（默认；仅面板收起 / 后台运行时显示）';
          };
          _syncFloatBadgeWhenOpenBtn();
          if (_floatBadgeWhenOpenBtn) {
            _floatBadgeWhenOpenBtn.addEventListener('click', function() {
              S._cwFloatBadgeWhenOpen = !S._cwFloatBadgeWhenOpen;
              try { localStorage.setItem('szxq_float_badge_when_open', S._cwFloatBadgeWhenOpen ? '1' : '0'); } catch (_fbwoW) {}
              _syncFloatBadgeWhenOpenBtn();
              showToast(S._cwFloatBadgeWhenOpen ? '✅ 已开启：主面板展开时悬浮球也显示任务角标' : '已关闭：仅面板收起时显示任务角标', 'info', 3200);
            });
          }
          // 拖拽：拖到输入区/聊天区都能接收
          const _dropTargets = [E.doc.getElementById('composer'), E.doc.getElementById('chatMessages')];
          _dropTargets.forEach(function(t) {
            if (!t) return;
            t.addEventListener('dragover', function(ev) {
              if (!ev.dataTransfer || !ev.dataTransfer.types || ev.dataTransfer.types.indexOf('Files') < 0) return;
              ev.preventDefault();
              ev.dataTransfer.dropEffect = 'copy';
              t.classList.add('drag-over');
            });
            t.addEventListener('dragleave', function() { t.classList.remove('drag-over'); });
            t.addEventListener('drop', function(ev) {
              if (!ev.dataTransfer || !ev.dataTransfer.files || !ev.dataTransfer.files.length) return;
              ev.preventDefault();
              t.classList.remove('drag-over');
              if (E.isGenerating) { showToast('AI 生成中，请等待完成后再上传文件', 'info', 3000); return; }
              E._addChatFiles(ev.dataTransfer.files);
            });
          });
          // 粘贴文件（Ctrl+V 图片/文件）
          const _chatInputEl = E.doc.getElementById('chatInput');
          if (_chatInputEl) {
            _chatInputEl.addEventListener('paste', function(ev) {
              try {
                const dt = ev.clipboardData;
                if (!dt || !dt.files || !dt.files.length) return;
                ev.preventDefault();
                E._addChatFiles(dt.files);
              } catch (_pasteErr) {}
            });
          }
        };


        // ★v318.6 附件预览浮层：点芯片查看「AI 实际读到的文本」，避免黑箱
        E._openAttachmentViewer = function _openAttachmentViewer(title, text, note) {
          try {
            const old = E.doc.getElementById('attachViewer');
            if (old && old.parentNode) old.parentNode.removeChild(old);
            const _full = String(text || '');
            // ★3.2.7：预览不再砍到 2 万字——附件预览框里看到的就是 AI 读到的全文
            const _body = _full;
            const wrap = E.doc.createElement('div');
            wrap.id = 'attachViewer';
            wrap.className = 'attach-viewer';
            wrap.innerHTML =
              '<div class="av-backdrop"></div>' +
              '<div class="av-panel" role="dialog" aria-label="附件预览">' +
                '<div class="av-head"><span class="av-title">' + escHtml(title || '附件') + '</span>' +
                  '<button class="av-close" type="button" title="关闭">' + svgIcon('close', 14) + '</button></div>' +
                (note ? '<div class="av-note">' + escHtml(note) + '</div>' : '') +
                '<pre class="av-body">' + escHtml(_body || '（空）') + '</pre>' +
                '<div class="av-foot">已载入全文 ' + _full.length + ' 字（与原文逐字一致，未截断）</div>' +
              '</div>';
            E.doc.body.appendChild(wrap);
            let _avKey = null;
            const _close = function() {
              try { if (_avKey) E.doc.removeEventListener('keydown', _avKey, true); } catch (_) {}
              try { wrap.remove(); } catch (_rm) {}
            };
            const _bd = wrap.querySelector('.av-backdrop');
            if (_bd) _bd.addEventListener('click', _close);
            const _cl = wrap.querySelector('.av-close');
            if (_cl) _cl.addEventListener('click', _close);
            _avKey = function(e) {
              if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); _close(); }
              else if (e.key === 'Tab') { e.preventDefault(); if (_cl) _cl.focus(); }
            };
            E.doc.addEventListener('keydown', _avKey, true);
            try { if (_cl) _cl.focus(); } catch (_) {}
          } catch (_avErr) { logWarn('attachmentViewer', _avErr); }
        };


        // ★v318.7 附件类型徽标（用扩展名而不是统一 emoji，更像成熟工具）
        E._fileExtLabel = function _fileExtLabel(name) {
          const m = String(name || '').match(/\.([a-z0-9]+)$/i);
          const e = m ? m[1].toUpperCase() : '';
          return (e || 'FILE').slice(0, 4);
        };
  E._fileExtClass = function _fileExtClass(name) {
          const m = String(name || '').match(/\.([a-z0-9]+)$/i);
          const e = (m ? m[1] : '').toLowerCase();
          if (e === 'pdf') return 'caf-ext-pdf';
          if (/^(docx?|rtf|odt|pages)$/.test(e)) return 'caf-ext-doc';
          if (/^(xlsx?|csv|tsv|ods|numbers)$/.test(e)) return 'caf-ext-sheet';
          if (/^(pptx?|odp|key)$/.test(e)) return 'caf-ext-slide';
          if (/^(png|jpe?g|gif|webp|svg|bmp|ico)$/.test(e)) return 'caf-ext-img';
          if (/^(js|mjs|cjs|ts|tsx|jsx|vue|svelte|py|rb|php|java|kt|go|rs|c|h|cpp|hpp|cs|swift|lua|pl|r|sql|sh|bash|zsh|bat|cmd|ps1|json|json5|jsonl|ya?ml|toml|ini|xml|html?|css|scss|less|md|markdown|tex|ejs)$/.test(e)) return 'caf-ext-code';
          return 'caf-ext-txt';
        };

        // ★v318.7 图片灯箱（点缩略图看大图）
        E._openImageLightbox = function _openImageLightbox(src) {
          try {
            const old = E.doc.getElementById('cwLightbox');
            if (old && old.parentNode) old.parentNode.removeChild(old);
            const wrap = E.doc.createElement('div');
            wrap.id = 'cwLightbox';
            wrap.className = 'cw-lightbox';
            wrap.innerHTML = '<div class="cw-lb-backdrop"></div><img class="cw-lb-img" alt="预览">';
            const img = wrap.querySelector('img');
            if (img) img.src = src;
            wrap.setAttribute('role', 'dialog');
            wrap.setAttribute('aria-label', '图片预览');
            wrap.setAttribute('tabindex', '-1');
            E.doc.body.appendChild(wrap);
            let _lbKey = null;
            const _close = function() {
              try { if (_lbKey) E.doc.removeEventListener('keydown', _lbKey, true); } catch (_) {}
              try { wrap.remove(); } catch (_e) {}
            };
            wrap.addEventListener('click', _close);
            _lbKey = function(e) {
              if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); _close(); }
            };
            E.doc.addEventListener('keydown', _lbKey, true);
            try { wrap.focus(); } catch (_) {}
          } catch (_lbErr) { logWarn('imageLightbox', _lbErr); }
        };


        // ★v318.4 文件附件：渲染待发送列表
        E._renderPendingFiles = function _renderPendingFiles() {
          const box = E.doc.getElementById('chatFilesPreview');
          if (!box) return;
          if (!E.pendingChatFiles.length) {
            box.style.display = 'none';
            box.innerHTML = '';
            try { E.updateCharCount(); } catch (_uc0Err) {}
            return;
          }
          box.style.display = 'flex';
          box.innerHTML = E.pendingChatFiles.map(function(f, i) {
            const _bad = f.kind !== 'text';
            return '<span class="caf-chip' + (_bad ? ' caf-err' : '') + '" data-pending="' + i + '" title="' + E.escAttr(f.name) + (f.note ? '｜' + E.escAttr(f.note) : '') + '">' +
              '<span class="caf-ext ' + E._fileExtClass(f.name) + '">' + escHtml(E._fileExtLabel(f.name)) + '</span>' +
              '<span class="caf-name">' + escHtml(f.name) + '</span>' +
              '<span class="caf-meta">' + escHtml(E._fmtFileSize(f.size)) + (f.text ? ' · ' + f.text.length + '字' : '') + '</span>' +
              '<button class="caf-x" data-fi="' + i + '" title="移除">×</button>' +
            '</span>';
          }).join('');
          box.querySelectorAll('.caf-x').forEach(function(btn) {
            btn.addEventListener('click', function(ev) {
              ev.stopPropagation();
              const i = parseInt(btn.getAttribute('data-fi'), 10);
              if (!isNaN(i)) E.pendingChatFiles.splice(i, 1);
              E._renderPendingFiles();
            });
          });
          // ★v318.6 点芯片查看提取出的文本
          box.querySelectorAll('.caf-chip[data-pending]').forEach(function(chip) {
            chip.addEventListener('click', function(ev) {
              if (ev.target && ev.target.classList && ev.target.classList.contains('caf-x')) return;
              const i = parseInt(chip.getAttribute('data-pending'), 10);
              const f = E.pendingChatFiles[i];
              if (f) E._openAttachmentViewer(f.name, f.text, f.note);
            });
          });
          // 附件变化后刷新发送键的"有内容"状态
          try { E.updateCharCount(); } catch (_ucErr2) {}
        };


        // ★v318.4 文件附件：把用户选的文件读成文本（图片仍走多模态通道）
        E._addChatFiles = async function _addChatFiles(fileList) {
          const files = Array.prototype.slice.call(fileList || []);
          if (!files.length) return;
          let _added = 0;
          let _addedImages = 0;
          let _hasTextAttachment = false;
          for (let i = 0; i < files.length; i++) {
            const f = files[i];
            if (E.pendingChatFiles.length >= E.FILE_MAX_COUNT) {
              showToast('一次最多附加 ' + E.FILE_MAX_COUNT + ' 个文件', 'warning');
              break;
            }
            const _isImage = /^image\//.test(String(f.type || '')) && !/svg/i.test(String(f.type || ''));
            // ★v318.7 去重：同名同大小视为同一个文件，不重复添加
            if (E.pendingChatFiles.some(function(x) { return x.name === f.name && x.size === f.size; })) {
              continue;
            }
            if (_isImage) {
              if (E.pendingChatImage || _addedImages > 0) {
                showToast('每条消息暂只支持一张图片，已忽略：' + f.name, 'warning', 4500);
                continue;
              }
              // 图片压缩后随消息持久化，并在发送时通过 generate({ image }) 交给当前模型。
              try {
                const _dataUrl = await new Promise(function(resolve, reject) {
                  const fr = new FileReader();
                  fr.onload = function(e2) { resolve(String(e2.target.result || '')); };
                  fr.onerror = function() { reject(fr.error || new Error('读取失败')); };
                  fr.readAsDataURL(f);
                });
                const small = await E.compressImageDataUrl(_dataUrl, 1280, 0.90);
                E.pendingChatImage = small;
                const prev = E.doc.getElementById('chatImgPreview');
                const thumb = E.doc.getElementById('chatImgThumb');
                const nameEl = E.doc.getElementById('chatImgName');
                if (prev) prev.style.display = 'flex';
                if (thumb) thumb.src = small;
                if (nameEl) nameEl.textContent = f.name + '（' + Math.round(small.length / 1024) + ' KB · 视觉输入）';
                _added++;
                _addedImages++;
                try { showToast('📷 图片已准备为视觉输入', 'success', 3500); } catch (_dragImgToast) {}
                try { E.updateCharCount(); } catch (_imgUcErr) {}
              } catch (_imgErr) { showToast('图片读取失败：' + f.name, 'error'); }
              continue;
            }
            try {
              const item = await E._extractAttachment(f);
              // ★3.2.7：60k 字「附件总量」硬上限改为提示——不再把整本小说挡在门外，也不再裁剪
              const _total = E.pendingChatFiles.reduce(function(s, x) { return s + (x.text ? x.text.length : 0); }, 0) + (item.text ? item.text.length : 0);
              if (_total > E.FILE_MAX_TOTAL_CHARS) {
                try { showToast('已加入超长素材：本条消息附件合计 ' + Math.round(_total / 1000) + 'k 字，全文载入（未截断）', 'info', 5000); } catch (_mTotToast) {}
              }
              E.pendingChatFiles.push(item);
              _added++;
              _hasTextAttachment = true;
              if (item.kind !== 'text') showToast('⚠️ ' + f.name + '：' + (item.note || '无法提取文本'), 'warning', 5000);
            } catch (e) {
              showToast('读取失败：' + f.name + '（' + ((e && e.message) || '未知错误') + '）', 'error', 5000);
            }
          }
          E._renderPendingFiles();
          if (_added > 0) {
            try {
              let _attachMsg = '📎 已附加 ' + _added + ' 个附件';
              if (_hasTextAttachment) _attachMsg += '，文本内容会发送给 AI';
              if (_addedImages) _attachMsg += '；图片会通过视觉通道交给当前模型读取';
              showToast(_attachMsg, 'success', _addedImages ? 5000 : 3000);
            } catch (_) {}
          }
        };
}

export async function run(E) {


        // ★修复（BUG-5）：输入历史变量提升到本层（bindEvents 与 handleSend 共用）——
        //   原声明在 bindEvents 函数内（let 函数作用域），handleSend（L21667 附近）引用时越界 →
        //   ReferenceError 被 try 静默吞掉，输入历史记录完全失效（↑ 键回看永远为空）。
        E._inputHistory = [];
  E._histIdx = -1;
  E._histDraft = '';
  E._inputGrowRaf = null;
  try {
          let _panelResizeTimer = null;
          (E.doc.defaultView || window).addEventListener('resize', function() {
            if (_panelResizeTimer) clearTimeout(_panelResizeTimer);
            _panelResizeTimer = setTimeout(function() {
              _panelResizeTimer = null;
              E._setActiveMainPanel(window.__cwActiveMainPanel || 'chat');
            }, 80);
          }, { passive: true });
        } catch (_) {}
  _cwMountGlobal('__cwSetMainPanel', E._setActiveMainPanel);
}
