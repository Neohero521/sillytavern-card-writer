import { CwAI } from '../../ai/cwai.js';
import { _sanitizeUntrustedObject, _stripInlineImagePayload } from '../../core/errors.js';
import { CARDER_VERSION } from '../../core/meta.js';
import { S } from '../../core/state.js';
import { logError, logWarn, showToast } from '../../core/toast.js';
import { _findLatestCompactMarkerIndex, _getModelContextMessages, _hLoadCompaction, _hSaveCompaction } from '../../harness/compact.js';
import { _hSetRunningStatus } from '../../harness/navigator.js';
import { UserProfile, buildExportCard } from '../../profile/user-profile.js';
import { CwRender, fmtBubble } from '../../render/cwrender.js';
import { bindSectionToggles, renderMessageSections } from '../../render/messages.js';
import { cpSectionStates, escHtml } from '../../render/preview.js';
import { _cwReasoningByMsg, _cwThinkOpenByMsg, _spBindThinkRow, _spMarkdownCompact } from '../../render/think-row.js';
import { svgIcon } from '../icons.js';
export function defs(E) {


        // ===== Agent 理解阶段：选项条渲染 / 选项发送 / 清理 =====
        E.renderAgentOptionsBar = function renderAgentOptionsBar(options) {
          const bar = E.doc.getElementById('agentOptionsBar');
          if (!bar) return;
          if (!options || options.length === 0) {
            bar.style.display = 'none';
            bar.innerHTML = '';
            return;
          }
          let h = '<div class="opt-hint">' + svgIcon('target', 14) + ' 请选择下一步方向（或直接在下方输入你的想法）：</div>';
          options.forEach(function(opt, i) {
            // ⚠️不要在此处根据 isGenerating 写死 disabled：本函数在 callAIChat 的 try 块内被调用，
            // 此刻 finally 尚未执行、isGenerating 仍为 true——会导致按钮一渲染就永久置灰、无法点击。
            // 可点性统一交给下方 click 事件里的运行时守卫判断。
            h += '<button class="opt-btn" data-opt-index="' + i + '">' +
              '<span class="opt-num">' + (i + 1) + '</span>' +
              '<span class="opt-text">' + escHtml(opt) + '</span>' +
              '</button>';
          });
          h += '<button class="opt-cancel" data-opt-cancel title="取消选择，重新描述需求">× 取消选择</button>';
          bar.innerHTML = h;
          bar.style.display = 'flex';
          // 绑定选项点击
          bar.querySelectorAll('.opt-btn').forEach(function(btn) {
            btn.addEventListener('click', function() {
              if (E.isGenerating) { showToast('AI 正在处理中，请稍候', 'warning'); return; }
              const idx = parseInt(this.getAttribute('data-opt-index'), 10);
              const chosen = options[idx];
              if (chosen) E.sendAgentChoice(chosen);
            });
          });
          const cancelBtn = bar.querySelector('[data-opt-cancel]');
          if (cancelBtn) {
            cancelBtn.addEventListener('click', function() {
              E._pendingAgentOptions = null;
              E.renderAgentOptionsBar(null);
              showToast('已取消选择，可重新描述你的需求', 'info');
            });
          }
          // 滚动到可见
          try {
            const _barReduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
            bar.scrollIntoView({ block: 'nearest', behavior: _barReduced ? 'auto' : 'smooth' });
          } catch (_) {}
        };
  E.sendAgentChoice = function sendAgentChoice(choiceText) {
          if (!choiceText || E.isGenerating) return;
          const input = E.doc.getElementById('chatInput');
          if (!input) return;
          // 用户画像：记录用户在 Agent 理解阶段选择了哪个方向
          try { UserProfile.recordAgentChoice(choiceText); } catch (_) {}
          // 清空选项条 & 状态
          E._pendingAgentOptions = null;
          E.renderAgentOptionsBar(null);
          // 用前缀标记"这是用户对理解阶段的确认"，供 buildPrompt 判断进入确认阶段
          input.value = '我选择：' + choiceText;
          E.updateCharCount && E.updateCharCount();
          E.updateSendBtnPulse && E.updateSendBtnPulse();
          E.handleSend();
        };
  E.clearAgentOptionsBar = function clearAgentOptionsBar() {
          E._pendingAgentOptions = null;
          E.renderAgentOptionsBar(null);
        };

        // ============================================================================
        // 统一文件导出辅助：优先下载（父窗口触发，绕过酒馆下载拦截），
        // 同时写剪贴板作为兜底，最差降级到手动复制模态框
        // ============================================================================
        E._exportTextFile = function _exportTextFile(filename, content, mime) {
          const pDoc = (window.parent && window.parent.document) ? window.parent.document : E.doc;
          const pWin = (window.parent && window.parent.window) ? window.parent.window : (E.doc.defaultView || window);
          let downloaded = false;
          let copied = false;

          // 1) 优先在【父窗口】创建 a 元素触发下载
          //    （iframe 内 srcdoc/about:blank 下载常被浏览器或酒馆拦截）
          try {
            const BlobCtor = pWin.Blob || Blob;
            const URLCtor = pWin.URL || URL;
            const blob = new BlobCtor([content], { type: mime + ';charset=utf-8' });
            const url = URLCtor.createObjectURL(blob);
            const a = pDoc.createElement('a');
            a.href = url;
            a.download = filename;
            a.rel = 'noopener';
            a.style.cssText = 'position:fixed;left:-99999px;top:0;';
            pDoc.body.appendChild(a);
            try {
              const MouseEventCtor = pWin.MouseEvent || MouseEvent;
              // ⚠️ bubbles:false —— 绕过酒馆在 document 上委托的下载拦截器
              a.dispatchEvent(new MouseEventCtor('click', {
                bubbles: false,
                cancelable: true,
                view: pWin
              }));
            } catch (_me) {
              a.click();
            }
            downloaded = true;
            setTimeout(function() {
              try { a.remove(); } catch (_) {}
              try { URLCtor.revokeObjectURL(url); } catch (_) {}
            }, 5000);
          } catch (_dlErr) {
            // 父窗口下载失败：回退到 iframe 内下载
            try {
              const blob2 = new Blob([content], { type: mime + ';charset=utf-8' });
              const url2 = URL.createObjectURL(blob2);
              const a2 = E.doc.createElement('a');
              a2.href = url2;
              a2.download = filename;
              E.doc.body.appendChild(a2);
              a2.click();
              E.doc.body.removeChild(a2);
              setTimeout(function() {
                try { URL.revokeObjectURL(url2); } catch (_) {}
              }, 5000);
              downloaded = true;
            } catch (_e2) {
              logWarn('_exportTextFile.download', _e2);
            }
          }

          // 2) 同时写剪贴板，作为兜底（无论下载是否成功，用户都能粘贴拿到内容）
          // ⚠️writeText 异步返回，不参与同步返回值判断：成功仅作为"额外加分"异步提示，失败静默
          let _asyncCopied = false;
          try {
            const nav = pWin.navigator || (typeof navigator !== 'undefined' ? navigator : null);
            if (nav && nav.clipboard && typeof nav.clipboard.writeText === 'function') {
              nav.clipboard.writeText(content).then(function() {
                _asyncCopied = true;
                try { showToast('📋 已复制到剪贴板（异步生效）', 'success', 2500); } catch (_) {}
              }, function() {});
            }
          } catch (_cpErr) { logWarn('_exportTextFile.cp', _cpErr); }

          // 剪贴板 API 不可用 / 未授权：用 execCommand 兜底
          if (!copied) {
            try {
              const ta = E.doc.createElement('textarea');
              ta.value = content;
              ta.style.cssText = 'position:fixed;left:-99999px;top:0;opacity:0;';
              E.doc.body.appendChild(ta);
              ta.select();
              try { ta.setSelectionRange(0, ta.value.length); } catch (_) {}
              const ok = E.doc.execCommand && E.doc.execCommand('copy');
              E.doc.body.removeChild(ta);
              copied = !!ok;
            } catch (_e3) { logWarn('_exportTextFile.execCopy', _e3); }
          }

          return { downloaded: downloaded, copied: copied || _asyncCopied };
        };


        // 手动复制兜底模态框：下载与剪贴板都失败时使用
        E._showExportFallbackModal = function _showExportFallbackModal(filename, content) {
          const _pWin = (window.parent && window.parent.window) ? window.parent.window : (E.doc.defaultView || window);
          const modal = E.doc.createElement('div');
          modal.className = 'modal';
          modal.style.zIndex = '100002';
          modal.innerHTML =
            '<div class="modal-content" style="max-width:720px">' +
            '<h3 style="color:var(--accent-deep);margin-bottom:6px;font-size:1em;display:inline-flex;align-items:center;gap:7px">' +
            svgIcon('fileExport', 16) + ' 导出内容（请手动复制保存）</h3>' +
            '<p style="font-size:.78em;color:var(--muted);margin-bottom:8px">浏览器/酒馆拦截了自动下载。请全选下方内容复制，或点「复制到剪贴板」后粘贴到文本文件，保存为 <b>' + escHtml(filename) + '</b></p>' +
            '<textarea id="exportFallbackText" readonly style="width:100%;height:320px;font-family:var(--font-mono);font-size:.72em;padding:10px;border:1px solid var(--line);border-radius:var(--radius);background:var(--surface-soft);color:var(--ink);resize:vertical;box-sizing:border-box"></textarea>' +
            '<div class="modal-actions">' +
            '<button class="btn btn-ghost" id="exportFallbackCopyBtn">' + svgIcon('clipboard', 14) + ' 复制到剪贴板</button>' +
            '<button class="btn btn-primary" id="exportFallbackCloseBtn">关闭</button>' +
            '</div></div>';
          E.doc.body.appendChild(modal);
          const ta = E.doc.getElementById('exportFallbackText');
          if (ta) ta.value = content;
          modal.addEventListener('click', function(e) {
            if (e.target === modal) modal.remove();
          });
          const closeBtn = E.doc.getElementById('exportFallbackCloseBtn');
          if (closeBtn) closeBtn.addEventListener('click', function() { modal.remove(); });
          const copyBtn = E.doc.getElementById('exportFallbackCopyBtn');
          if (copyBtn) copyBtn.addEventListener('click', function() {
            let ok = false;
            try {
              if (ta) {
                ta.focus();
                ta.select();
                try { ta.setSelectionRange(0, ta.value.length); } catch (_) {}
              }
              ok = !!(E.doc.execCommand && E.doc.execCommand('copy'));
            } catch (_) {}
            if (!ok) {
              try {
                const nav = _pWin.navigator || (typeof navigator !== 'undefined' ? navigator : null);
                if (nav && nav.clipboard && nav.clipboard.writeText) {
                  nav.clipboard.writeText(content).then(function() {
                    showToast('✅ 已复制到剪贴板', 'success');
                  }, function() {
                    showToast('复制失败，请手动全选下方文本复制', 'warning');
                  });
                  return;
                }
              } catch (_) {}
            }
            if (ok) showToast('✅ 已复制到剪贴板', 'success');
            else showToast('复制失败，请手动全选下方文本复制', 'warning');
          });
          try { if (ta) { ta.focus(); ta.select(); } } catch (_) {}
        };

        /* 导出完整角色卡JSON（含世界书、正则、脚本）—— 复用 buildExportCard 装配逻辑，与「写入酒馆」数据一致 */
        // （封面由导入角色卡自动携带；手动上传封面功能已按用户要求移除）

        E.exportCardJson = function exportCardJson() {
          // ★ 防御：TDZ 安全检查——typeof 对 let/const 死区变量也会抛 ReferenceError，
          //   必须 try/catch 包裹（iframe 加载竞态/热重载等时序下 cardData 可能尚未初始化）
          let _cdReady = false;
          try { _cdReady = !!(typeof S.cardData !== 'undefined' && S.cardData); } catch (_tdz) { _cdReady = false; }
          if (!_cdReady) {
            showToast('写卡器尚未初始化完成，请关闭后重新打开再导出', 'error');
            return;
          }
          try {
            if (!S.cardData.name || !S.cardData.name.trim()) {
              showToast('请先确定世界/角色名称，再导出角色卡', 'warning');
              return;
            }
            const exportCard = buildExportCard(S.cardData);
            let json;
            try {
              json = JSON.stringify(exportCard, null, 2);
            } catch (_cycErr) {
              // ★修复（用户实况"导出报错，把 <%__%> 写进角色卡才不报错"）：数据若含循环引用（用户手动
              //   编辑/历史遗留数据常见），JSON.stringify 抛 "Converting circular structure" 直接失败——
              //   用 replacer 跳过循环引用安全序列化兜底，保证导出永不因循环引用失败
              logWarn('exportCardJson.cyclic', _cycErr);
              const _seen = new WeakSet();
              json = JSON.stringify(exportCard, function(_k, _v) {
                if (_v && typeof _v === 'object') {
                  if (_seen.has(_v)) return '[Circular]';
                  _seen.add(_v);
                }
                return _v;
              }, 2);
              try {
                showToast('⚠️ 角色卡数据存在循环引用，已自动清理后导出（可能丢失少量重复引用数据）', 'warning', 8000);
              } catch (_toastErr) {}
            }
            const safeName = S.cardData.name.trim().replace(/[\\/:*?"<>|]/g, '_');
            const filename = '角色卡_' + safeName + '_' + new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-') + '.json';
            const _res = E._exportTextFile(filename, json, 'application/json');
            try {
              E._collectAcceptedSamples('export-json').catch(function(_ea) { logWarn('exportCardJson.accepted', _ea); });
            } catch (_eaSync) { logWarn('exportCardJson.acceptedSync', _eaSync); }
            // ★ 修复 Bug4：只有 export-json 白名单触发分析
            try { E._maybeAutoAnalyze('export-json'); } catch (_) {}
            if (_res.downloaded || _res.copied) {
              showToast('✅ 角色卡JSON已导出' + (_res.copied ? '（同时已复制到剪贴板，若浏览器拦截下载可直接粘贴保存）' : ''), 'success', 6000);
            } else {
              E._showExportFallbackModal(filename, json);
            }
          } catch (err) {
            // ★错误定位增强：明确报错阶段（导出构建/JSON序列化），Console 输出完整堆栈，方便定位具体条目
            logError('exportCardJson', err, '❌ 导出失败：' + (err && err.message ? err.message : '未知错误'));
            try {
              showToast('❌ 导出失败：' + (err && err.message ? err.message : '未知错误') + '（详见控制台）', 'error', 8000);
            } catch (_toastErr2) {}
          }
        };

        /* 导出聊天记录和后台记录（调试用，放在预览面板右上角不起眼位置） */
        E.exportChatLogs = function exportChatLogs() {
          // ★ 防御：TDZ 安全检查（与 exportCardJson 一致）
          let _cdReady2 = false;
          try { _cdReady2 = !!(typeof S.cardData !== 'undefined' && S.cardData); } catch (_tdz2) { _cdReady2 = false; }
          if (!_cdReady2) {
            showToast('写卡器尚未初始化完成，请关闭后重新打开再导出', 'error');
            return;
          }
          try {
            const _exportMsgs = function(arr) {
              return (Array.isArray(arr) ? _sanitizeUntrustedObject(arr) : []).map(function(m) {
                if (!m || typeof m !== 'object') return m;
                return Object.assign({}, m, {
                  content: _stripInlineImagePayload(m.content, '[图片]'),
                  reasoning: m.reasoning ? _stripInlineImagePayload(m.reasoning, '[图片]') : m.reasoning
                });
              });
            };
            const log = {
              exportTime: new Date().toISOString(),
              toolVersion: CARDER_VERSION,
              cardData: S.cardData,
              currentTab: E.currentTab,
              cardMessages: _exportMsgs(E.cardMessages),
              mvuMessages: _exportMsgs(E.mvuMessages),
              frontendMessages: _exportMsgs(E.frontendMessages),
              progress: E.progress,
              moduleProgress: E.moduleProgress
            };
            const json = JSON.stringify(log, null, 2);
            const filename = 'chatlog_' + new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-') + '.json';
            const _res = E._exportTextFile(filename, json, 'application/json');
            if (_res.downloaded || _res.copied) {
              showToast('✅ 已导出聊天记录' + (_res.copied ? '（同时已复制到剪贴板）' : ''), 'success', 6000);
            } else {
              E._showExportFallbackModal(filename, json);
            }
          } catch (err) {
            logError('exportChatLogs', err, '❌ 导出失败：' + (err && err.message ? err.message : '未知错误'));
          }
        };


        // ★v3.1.26 聊天记录导入（与 exportChatLogs 对称，补齐「只能导出不能导入」缺口）：
        //   读取导出的 chatlog_*.json → 结构校验 → 覆盖确认 → 恢复消息/卡片/进度 → 存档 + 重渲染。
        E.importChatLogs = function importChatLogs() {
          const _inp = E.doc.createElement('input');
          _inp.type = 'file';
          _inp.accept = '.json,application/json';
          _inp.style.cssText = 'position:fixed;left:-99999px;top:0;opacity:0';
          let _done = false;
          const _cleanup = function() { if (_done) return; _done = true; try { if (_inp.parentNode) _inp.parentNode.removeChild(_inp); } catch (_) {} };
          _inp.addEventListener('change', function() {
            const file = _inp.files && _inp.files[0];
            if (!file) { _cleanup(); return; }
            const reader = new FileReader();
            reader.onload = function() {
              let data = null;
              try { data = JSON.parse(String(reader.result || '')); }
              catch (e) { showToast('❌ 文件不是有效的 JSON，请选择本扩展导出的聊天记录文件', 'error', 6000); _cleanup(); return; }
              if (!data || typeof data !== 'object') { showToast('❌ 文件内容为空或格式不正确', 'error', 6000); _cleanup(); return; }
              const _hasMsgs = Array.isArray(data.cardMessages) || Array.isArray(data.mvuMessages) || Array.isArray(data.frontendMessages);
              if (!_hasMsgs && !data.cardData) {
                showToast('❌ 未找到聊天记录或角色卡数据；角色卡请用预览头部的「导入角色卡」按钮', 'error', 7000);
                _cleanup(); return;
              }
              const _normMsgs = function(arr) {
                if (!Array.isArray(arr)) return null;
                try {
                  const clean = _sanitizeUntrustedObject(arr);
                  return Array.isArray(clean) ? clean.filter(function(m) { return m && typeof m === 'object' && (typeof m.content === 'string' || m.role); }) : [];
                } catch (_) { return arr.filter(function(m) { return m && typeof m === 'object'; }); }
              };
              const _cardMsgs = _normMsgs(data.cardMessages);
              const _mvuMsgs = _normMsgs(data.mvuMessages);
              const _feMsgs = _normMsgs(data.frontendMessages);
              const _count = (_cardMsgs ? _cardMsgs.length : 0) + (_mvuMsgs ? _mvuMsgs.length : 0) + (_feMsgs ? _feMsgs.length : 0);
              const _doImport = function() {
                try {
                  // 1) 消息：Agent 模式以 chatSessions.card.messages 为唯一会话数组
                  if (_cardMsgs) {
                    try { E.setCurrentMessages(_cardMsgs); }
                    catch (_scm) { try { E.cardMessages = _cardMsgs; E.messages = _cardMsgs; } catch (_) {} }
                  }
                  if (_mvuMsgs) { try { E.chatSessions.mvu.messages = _mvuMsgs; E.mvuMessages = _mvuMsgs; } catch (_) {} }
                  if (_feMsgs) { try { E.chatSessions.frontend.messages = _feMsgs; E.frontendMessages = _feMsgs; } catch (_) {} }
                  // 2) 卡片数据 / 模块进度
                  if (data.cardData && typeof data.cardData === 'object') { try { S.cardData = data.cardData; } catch (_cd) {} }
                  if (data.progress && typeof data.progress === 'object') { try { E.progress = data.progress; } catch (_p) {} }
                  if (data.moduleProgress && typeof data.moduleProgress === 'object') { try { E.moduleProgress = data.moduleProgress; } catch (_mp) {} }
                  // 3) 持久化 + 重渲染
                  try { if (typeof E.saveToStorage === 'function') E.saveToStorage(); } catch (_sv) {}
                  try { E.rerenderChatMessages(); } catch (_rr) {}
                  try { E._renderPreviewImpl(); } catch (_pv) {}
                  try { if (typeof E.markDirty === 'function') E.markDirty('preview'); } catch (_md) {}
                  showToast('✅ 聊天记录已导入（共 ' + _count + ' 条消息），如显示异常可切换会话标签或刷新预览', 'success', 7000);
                } catch (err) {
                  logError('importChatLogs', err, '❌ 导入失败：' + (err && err.message ? err.message : '未知错误'));
                  showToast('❌ 导入失败：' + (err && err.message ? err.message : '未知错误'), 'error', 7000);
                } finally { _cleanup(); }
              };
              E.uiConfirm('导入将覆盖当前会话的聊天记录' + (data.cardData ? '与卡片数据' : '') + '（建议先导出当前记录备份）。确定继续？', {
                title: '导入聊天记录', danger: true, okText: '覆盖导入', cancelText: '取消'
              }).then(function(ok) { if (ok) _doImport(); else _cleanup(); });
            };
            reader.onerror = function() { showToast('❌ 读取文件失败，请重试', 'error'); _cleanup(); };
            try { reader.readAsText(file); } catch (_) { _cleanup(); }
          });
          E.doc.body.appendChild(_inp);
          try { _inp.click(); } catch (_) {}
          // 兜底：60s 后清理未选择的 input
          setTimeout(_cleanup, 60000);
        };


        // ★第18轮：消息时间戳渲染（旧消息无 time 字段时返回空串）
        E.formatMsgTimeHtml = function formatMsgTimeHtml(msgIdx, content) {
          try {
            const _msgs = E.getCurrentMessages();
            const _m = (_msgs && _msgs[msgIdx]) ? _msgs[msgIdx] : null;
            if (!_m || !_m.time) return '';
            const _d = new Date(_m.time);
            if (isNaN(_d.getTime())) return '';
            const _hh = String(_d.getHours()).padStart(2, '0');
            const _mm = String(_d.getMinutes()).padStart(2, '0');
            return '<span class="msg-time">' + _hh + ':' + _mm + '</span>';
          } catch (_tErr) { return ''; }
        };


        // ★v317：reasoning 独立通道（deepseek-harness 语义）——msg.reasoning 与正文分离存储/渲染
        E.appendMsg = function appendMsg(role, content, explicitIdx, reasoning) {
          const c = E.doc.getElementById('chatMessages');
          if (!c) return;
          // ★v317 旧存档一次性迁移：v272-v316 写卡器自产格式 `<thinking>…</thinking>` 前缀 → reasoning 字段。
          //   只识别本写卡器旧版自己写出的这一对成对标签（无启发式猜测）；新输出不再包含思考标签。
          if (role === 'assistant' && (reasoning === undefined || reasoning == null)) {
            const _lgM = String(content == null ? '' : content).match(/^\s*<thinking>([\s\S]*?)<\/thinking>\s*/i);
            if (_lgM && _lgM[1] && _lgM[1].trim()) {
              reasoning = _lgM[1].trim();
              content = String(content).slice(_lgM[0].length);
            }
          }
          const div = E.doc.createElement('div');
          div.className = 'chat-msg ' + role;
          const msgId = 'msg-' + Date.now() + '-' + Math.floor(Math.random() * 10000);
          div.setAttribute('data-msg-id', msgId);
          // 记录消息在当前Tab消息数组中的索引（供头像菜单撤回/重新生成定位）
          // explicitIdx 由重放场景（rerenderChatMessages）显式传入；
          // 正常流程（push后立即append）用 getCurrentMessages().length-1 兜底
          let msgIdx = (typeof explicitIdx === 'number' && explicitIdx >= 0) ? explicitIdx : -1;
          if (msgIdx < 0) {
            try {
              msgIdx = E.getCurrentMessages().length - 1;
            } catch (_eIdx) {}
          }
          if (msgIdx < 0) msgIdx = (c.querySelectorAll('.chat-msg').length);
          div.setAttribute('data-msg-index', String(msgIdx));
          div.setAttribute('data-msg-role', role);
          let _compactCheckpoint = null;
          try {
            const _msgNow = E.getCurrentMessages()[msgIdx];
            if (_msgNow && _msgNow._cwCompactCheckpoint) _compactCheckpoint = _msgNow;
          } catch (_checkpointReadErr) {}
          if (_compactCheckpoint) {
            const disabled = _compactCheckpoint._cwCompactDisabled === true;
            const created = _compactCheckpoint._cwCreatedAt ? new Date(_compactCheckpoint._cwCreatedAt).toLocaleString('zh-CN', { hour12: false }) : '';
            div.className = 'chat-msg compact-checkpoint-msg' + (disabled ? ' is-disabled' : '');
            div.innerHTML =
              '<div class="compact-checkpoint-card">' +
                '<div class="compact-checkpoint-head">' +
                  '<span class="compact-checkpoint-icon">' + svgIcon('scroll', 15) + '</span>' +
                  '<span class="compact-checkpoint-title">' + (disabled ? '压缩检查点已取消' : 'AI 上下文压缩检查点') + '</span>' +
                  '<span class="compact-checkpoint-meta">压缩 ' + (Number(_compactCheckpoint._cwSourceCount) || 0) + ' 条 · 保留 ' + (Number(_compactCheckpoint._cwRetainCount) || 0) + ' 条</span>' +
                '</div>' +
                (created ? '<div class="compact-checkpoint-time">' + escHtml(created) + '</div>' : '') +
                '<details class="compact-checkpoint-details">' +
                  '<summary>查看压缩摘要</summary>' +
                  '<div class="compact-checkpoint-body">' + _spMarkdownCompact(_compactCheckpoint._cwSummary || _compactCheckpoint.content || '') + '</div>' +
                '</details>' +
                '<div class="compact-checkpoint-foot">' +
                  '<span>完整聊天记录仍保留在上方</span>' +
                  (disabled ? '<span class="compact-checkpoint-disabled-label">当前模型使用完整上下文</span>' :
                    '<button type="button" class="compact-checkpoint-undo" data-compact-undo="' + msgIdx + '">取消此压缩</button>') +
                '</div>' +
              '</div>';
            c.appendChild(div);
            const undoBtn = div.querySelector('[data-compact-undo]');
            if (undoBtn) undoBtn.addEventListener('click', function() { window.__cwUndoCompactionAt(msgIdx); });
            E.scrollChat();
            return;
          }
          const avatarHtml = E.buildAvatarHtml(role);
          let bubbleHtml;
          let _dbgTypes = '(未解析)';
          let _dbgAnomaly = false;
          // AI 消息：使用 section 分区渲染（思维链/正文/代码块可折叠）
          if (role === 'assistant') {
            try {
              const sections = CwRender.parseSections(content);
              _dbgTypes = sections.map(function (s) { return s.type; }).join(',');
              bubbleHtml = renderMessageSections(sections, msgIdx, reasoning);
            } catch (e) {
              _dbgTypes = '(parse/render error: ' + (e && e.message ? e.message : e) + ')';
              logWarn('renderMessageSections', e);
              try {
                bubbleHtml = fmtBubble(content);
              } catch (e2) {
                bubbleHtml = '';
              }
            }
          } else {
            try {
              // ★聊天上传图片：检测 __CW_IMG__dataURL 标记 → 气泡顶部渲染图片缩略图（dataURL 白名单校验防注入）
              const _imgM = String(content || '').match(/__CW_IMG__(data:image\/(?:png|jpe?g|gif|webp);base64,[A-Za-z0-9+/=]+)/);
              let _imgHtml = '';
              if (_imgM) {
                _imgHtml = '<img class="chat-attach-img" src="' + _imgM[1] + '" alt="用户上传图片">';
                content = String(content).replace(/__CW_IMG__data:image\/(?:png|jpe?g|gif|webp);base64,[A-Za-z0-9+/=]+/g, '[图片]');
              }
              // ★v318.4 文件附件：气泡顶部渲染附件芯片（正文不展开，避免长文本刷屏）
              let _filesHtml = '';
              try {
                const _msgsNow = E.getCurrentMessages();
                const _mNow = _msgsNow && _msgsNow[msgIdx];
                const _atts = (_mNow && Array.isArray(_mNow.attachments)) ? _mNow.attachments : null;
                if (_atts && _atts.length) {
                  _filesHtml = '<div class="chat-attach-files">' + _atts.map(function(a, _ai) {
                    const _bad = a.kind !== 'text';
                    return '<span class="caf-chip' + (_bad ? ' caf-err' : '') + '" data-att="' + _ai + '" data-msg="' + msgIdx + '" title="' + E.escAttr(String(a.name || '') + (a.note ? '｜' + a.note : '')) + '">' +
                      '<span class="caf-ext ' + E._fileExtClass(a.name) + '">' + escHtml(E._fileExtLabel(a.name)) + '</span>' +
                      '<span class="caf-name">' + escHtml(String(a.name || '')) + '</span>' +
                      '<span class="caf-meta">' + escHtml(E._fmtFileSize(a.size)) + '</span></span>';
                  }).join('') + '</div>';
                }
              } catch (_afErr) {}
              bubbleHtml = _imgHtml + _filesHtml + fmtBubble(content);
            } catch (e) {
              logWarn('fmtBubble', e);
              bubbleHtml = '';
            }
          }
          // ★v274 安全网：内容不短（>200 字）却渲染不出任何分段（一个 cp-section 都没有）——
          //   正常情况 >200 字的消息至少会有一个「正文」折叠条（单段长文本也折叠），出现这种结果说明
          //   分段渲染异常。此时退回 Markdown 原文，保证条目/思考内容不会在气泡里“凭空消失”，
          //   并提示用户导出诊断（配合 __cwLastMsgDebug 取证）。
          try {
            if (role === 'assistant') {
              const _rawLen = String(content == null ? '' : content).length;
              if (_rawLen > 200 && String(bubbleHtml || '').indexOf('cp-section') < 0) {
                _dbgAnomaly = true;
                bubbleHtml = fmtBubble(content);
                showToast('⚠️ 消息分段渲染异常，已回退显示原文（可「更多 → 导出诊断信息」反馈）', 'warning', 6000);
              }
            }
          } catch (_fbErr) {}
          // ★v273 诊断埋点（用户实况「生成结束后气泡里条目消失/没有折叠条」）：
          //   记录最近一条 AI 消息的渲染输入与输出，供「更多菜单 → 导出诊断」取证。
          //   只记录长度/分段类型/首尾各 800 字，不落存储、不改变渲染结果。
          try {
            if (role === 'assistant') {
              const _dbgContent = String(content == null ? '' : content);
              window.__cwLastMsgDebug = {
                at: new Date().toISOString().slice(0, 19),
                msgIdx: msgIdx,
                contentLen: _dbgContent.length,
                types: _dbgTypes,
                anomaly: _dbgAnomaly,
                htmlLen: String(bubbleHtml || '').length,
                hasSectionBar: String(bubbleHtml || '').indexOf('cp-section') >= 0,
                head: _dbgContent.slice(0, 800),
                tail: _dbgContent.slice(-800)
              };
            }
          } catch (_dbgErr) {}
          if (bubbleHtml) {
            // 🐛修复：转义顺序必须是 & → " → < → >，否则 &lt; 等已有实体会被二次解码
            // ★v226：气泡与时间包进 .msg-body，头像成为左侧/右侧独立一列（主流对话产品布局）
            const _rawDisplayText = _stripInlineImagePayload(content, '[图片]');
            div.innerHTML = avatarHtml + '<div class="msg-body"><div class="bubble" data-raw-text="' + _rawDisplayText.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;') + '">' + bubbleHtml + '</div>' + E.formatMsgTimeHtml(msgIdx, content) + '</div>';
          } else {
            div.innerHTML = avatarHtml + '<div class="msg-body"><div class="bubble"></div>' + E.formatMsgTimeHtml(msgIdx, content) + '</div>';
            const bubbleEl = div.querySelector('.bubble');
            if (bubbleEl) bubbleEl.textContent = (content == null ? '' : String(content));
          }
          c.appendChild(div);
          // ★v329.41：气泡点击特效 + 气泡下操作条（修改/复制/撤回/重试）
          try { E._cwBuildMsgActions(role, msgIdx, div); } catch (_maErr) { logWarn('msgActions', _maErr); }
          // 头像点击：弹出操作菜单（修改头像/人设/撤回/重新生成等），不再直接上传
          const avEl = div.querySelector('.avatar-clickable');
          if (avEl) {
            avEl.style.position = 'relative';
            avEl.addEventListener('click', function(e) {
              if (e) {
                e.stopPropagation();
              }
              E.showAvatarMenu(role, msgIdx, avEl);
            });
          }
          // ★ 第10轮：复制按钮——点击复制该条消息完整原文（data-raw-text）
          const copyBtnEl = div.querySelector('.msg-copy-btn');
          if (copyBtnEl) {
            copyBtnEl.addEventListener('click', function(e) {
              if (e) { e.stopPropagation(); e.preventDefault(); }
              try {
                const raw = div.querySelector('.bubble');
                const txt = raw ? (raw.getAttribute('data-raw-text') || raw.textContent || '') : '';
                const _ta = E.doc.createElement('textarea');
                _ta.value = txt;
                E.doc.body.appendChild(_ta);
                _ta.select();
                try { E.doc.execCommand('copy'); } catch (_ce) {}
                _ta.remove();
                showToast('已复制消息内容（' + txt.length + ' 字）', 'success');
              } catch (_copyErr) { logWarn('copyMsg', _copyErr); }
            });
          }
          // 铅笔按钮：点击直接编辑该条消息内容（不截断后续、不重新生成，仅原地改文本）
          const editBtnEl = div.querySelector('.msg-edit-btn');
          if (editBtnEl) {
            editBtnEl.addEventListener('click', function(e) {
              if (e) {
                e.stopPropagation();
                e.preventDefault();
              }
              E.editMessageContent(msgIdx, role);
            });
          }
          // AI 消息：绑定 section 折叠交互
          if (role === 'assistant') {
            const bubbleDiv = div.querySelector('.bubble');
            if (bubbleDiv) bindSectionToggles(bubbleDiv);
            // ★v317 思考行交互（deepseek-harness ReasoningRow：expandOnRowClick + 键盘 Enter/Space）
            if (bubbleDiv) {
              const thinkRows = bubbleDiv.querySelectorAll('.dsh-think-row');
              for (let _ti = 0; _ti < thinkRows.length; _ti++) {
                _spBindThinkRow(thinkRows[_ti], reasoning, E.doc);
              }
            }
            // ★v329.41：AI 消息尾部的「重新生成/撤回」已并入气泡下的统一操作条（修改/复制/撤回/重试）
          }
          E.scrollChat();
        };


        // ================= ★v329.41：Grok 风格气泡点按特效 + 气泡下操作条 =================
        E._cwCloseMsgActions = function _cwCloseMsgActions(except) {
          try {
            const all = E.doc.querySelectorAll('.chat-msg[data-actions="1"]');
            for (let i = 0; i < all.length; i++) if (all[i] !== except) all[i].removeAttribute('data-actions');
          } catch (_) {}
        };
  E._cwRipple = function _cwRipple(bubble, ev) {
          try {
            if (!bubble) return;
            if ((E.doc.defaultView || window).getComputedStyle(bubble).position === 'static') bubble.style.position = 'relative';
            const r = bubble.getBoundingClientRect();
            const x = (ev && typeof ev.clientX === 'number') ? (ev.clientX - r.left) : (r.width / 2);
            const y = (ev && typeof ev.clientY === 'number') ? (ev.clientY - r.top) : (r.height / 2);
            const d = Math.max(56, Math.max(r.width, r.height) * 1.15);
            const sp = E.doc.createElement('span');
            sp.className = 'cw-tap-ripple';
            sp.style.width = d + 'px';
            sp.style.height = d + 'px';
            sp.style.left = x + 'px';
            sp.style.top = y + 'px';
            bubble.appendChild(sp);
            bubble.classList.remove('cw-bubble-tap');
            void bubble.offsetWidth;
            bubble.classList.add('cw-bubble-tap');
            setTimeout(function() { if (sp.parentNode) sp.parentNode.removeChild(sp); }, 640);
          } catch (_) {}
        };
  E._cwBubbleText = function _cwBubbleText(div) {
          try {
            const b = div.querySelector('.bubble');
            return b ? (b.getAttribute('data-raw-text') || b.textContent || '') : '';
          } catch (_) { return ''; }
        };
  E._cwCopyText = function _cwCopyText(txt) {
          try {
            const _ta = E.doc.createElement('textarea');
            _ta.value = txt;
            E.doc.body.appendChild(_ta);
            _ta.select();
            try { E.doc.execCommand('copy'); } catch (_ce) {}
            _ta.remove();
            showToast('已复制消息内容（' + txt.length + ' 字）', 'success');
          } catch (_e) { logWarn('copyMsg', _e); }
        };
  E._cwBuildMsgActions = function _cwBuildMsgActions(role, msgIdx, div) {
          try {
            const bubble = div.querySelector('.bubble');
            const body = div.querySelector('.msg-body');
            if (!bubble || !body) return;
            if (!div.querySelector('.msg-actions')) {
              const bar = E.doc.createElement('div');
              bar.className = 'msg-actions';
              const items = [
                { k: 'edit', label: '修改', icon: 'edit' },
                { k: 'copy', label: '复制', icon: 'clipboard' },
                { k: 'revoke', label: '撤回', icon: 'undo', danger: true },
                { k: 'regen', label: '重试', icon: 'refresh' }
              ];
              let html = '';
              items.forEach(function(it, i) {
                if (i) html += '<span class="msg-act-sep"></span>';
                html += '<button type="button" class="msg-act' + (it.danger ? ' is-danger' : '') + '" data-ma="' + it.k + '" title="' + it.label + '">' + svgIcon(it.icon, 12) + '<span class="msg-act-label">' + it.label + '</span></button>';
              });
              bar.innerHTML = html;
              const timeEl = body.querySelector('.msg-time');
              if (timeEl && timeEl.parentNode === body) body.insertBefore(bar, timeEl);
              else body.appendChild(bar);
              bar.querySelectorAll('.msg-act').forEach(function(btn) {
                btn.addEventListener('click', function(e) {
                  if (e) { e.stopPropagation(); e.preventDefault(); }
                  const k = btn.getAttribute('data-ma');
                  const isAI = role === 'assistant';
                  if (k === 'copy') { E._cwCopyText(E._cwBubbleText(div)); return; }
                  div.removeAttribute('data-actions');
                  try {
                    if (k === 'edit') { E.editMessageContent(msgIdx, role); return; }
                    if (k === 'revoke') {
                      const rr = isAI ? E.revokeAIMessage(msgIdx, {}) : E.revokeAfterUserMessage(msgIdx);
                      if (rr && rr.catch) rr.catch(function(err) { logWarn('msgActRevoke', err); });
                      return;
                    }
                    if (k === 'regen') {
                      const rg = isAI ? E.regenerateAIMessage(msgIdx, {}) : E.regenerateAnswerBelow(msgIdx);
                      if (rg && rg.catch) rg.catch(function(err) { logWarn('msgActRegen', err); });
                      return;
                    }
                  } catch (err) { logWarn('msgAct', err); }
                });
              });
            }
            if (!bubble.__cwTapBound) {
              bubble.__cwTapBound = true;
              // ★v329.46：折叠的长消息第一次点就展开（用户要求）。
              //   仍走捕获阶段先出操作条，然后让事件继续交给分区的 header 自己展开/收起；
              //   点「展开/收起」小字只切分区、不弹操作条。
              bubble.addEventListener('click', function(e) {
                const t = e && e.target;
                if (t && t.closest && t.closest('button,a,input,textarea,select,pre,img,.cp-section-toggle,.spill-block,.spill-toggle,.dsh-think-row .dsh-think-head,.turn-process-head,.ask-user-card,.code-copy-btn')) return;
                try {
                  const sel = (E.doc.defaultView || window).getSelection();
                  if (sel && String(sel).trim()) return;
                } catch (_) {}
                E._cwRipple(bubble, e);
                // ★3.1.43：用户消息（对标手机端豆包）单击气泡主体直接进入编辑；
                //   AI 消息含思考行/代码块/折叠分区，保留「修改/复制/撤回/重试」操作条，避免误触。
                if (role === 'user') {
                  try { E.editMessageContent(msgIdx, role); } catch (_e) { logWarn('bubbleEdit', _e); }
                  return;
                }
                if (div.getAttribute('data-actions') === '1') div.removeAttribute('data-actions');
                else {
                  E._cwCloseMsgActions(div);
                  div.setAttribute('data-actions', '1');
                }
              }, true);
            }
          } catch (_e) { logWarn('buildMsgActions', _e); }
        };
  E.buildAvatarHtml = function buildAvatarHtml(role) {
          // ★v329.41：按用户要求撤掉聊天里的 AI / 用户头像（连同点头像换头像的入口一起不渲染）
          //   释放出来的头像列宽度全部让给气泡；消息操作改为气泡下的操作条。
          return '';
        };
  E.triggerAvatarUpload = function triggerAvatarUpload(role) {
          const key = role === 'user' ? 'cw_userAvatar' : 'cw_aiAvatar';
          const input = E.doc.createElement('input');
          input.type = 'file';
          input.accept = 'image/*';
          input.style.display = 'none';
          E.doc.body.appendChild(input);
          let inputRemoved = false;
          const removeInput = function() {
            if (!inputRemoved && input.parentNode) {
              E.doc.body.removeChild(input);
              inputRemoved = true;
            }
          };
          // 取消文件选择对话框不触发 change：用窗口 focus + 延迟兜底清理临时 input（防 DOM 残留）
          let cancelTimer = null;
          const win = E.doc.defaultView || window;
          const onFocusCleanup = function() {
            if (cancelTimer) clearTimeout(cancelTimer);
            cancelTimer = setTimeout(function() {
              removeInput();
              win.removeEventListener('focus', onFocusCleanup);
            }, 1500);
          };
          win.addEventListener('focus', onFocusCleanup);
          input.addEventListener('change', function(e) {
            if (cancelTimer) clearTimeout(cancelTimer);
            win.removeEventListener('focus', onFocusCleanup);
            const file = e.target.files && e.target.files[0];
            // 无论是否选中文件都移除临时 input，避免 DOM 节点泄漏
            removeInput();
            if (!file) return;
            const reader = new FileReader();
            reader.onload = function(ev) {
              const img = new Image();
              img.onload = function() {
                const size = Math.min(img.width, img.height);
                const canvas = E.doc.createElement('canvas');
                canvas.width = 128;
                canvas.height = 128;
                const ctx = canvas.getContext('2d');
                const sx = (img.width - size) / 2,
                  sy = (img.height - size) / 2;
                ctx.drawImage(img, sx, sy, size, size, 0, 0, 128, 128);
                const dataUrl = canvas.toDataURL('image/png');
                (function (_cwAvatarK, _cwAvatarV) { try { localStorage.setItem(_cwAvatarK, _cwAvatarV); } catch (_cwAvatarSetErr) { try { localStorage.setItem(role === 'user' ? 'userAvatar' : 'aiAvatar', _cwAvatarV); } catch (_cwAvatarSetErr2) { /* cw_ 新键与旧键均不可写（quota/隐私模式/SecurityError）：本次头像保存放弃，已有存档的读取回退不受影响 */ } } })(key, dataUrl);
                E.refreshAllAvatars(role);
                showToast((role === 'user' ? '用户' : 'AI') + '头像已更新', 'success');
              };
              // 损坏图片不再静默失败
              img.onerror = function() {
                showToast('图片文件已损坏，无法设为头像', 'error');
              };
              img.src = ev.target.result;
            };
            reader.onerror = function() {
              showToast('读取图片文件失败', 'error');
            };
            reader.readAsDataURL(file);
          });
          input.click();
        };
  E.refreshAllAvatars = function refreshAllAvatars(role) {
          const key = role === 'user' ? 'cw_userAvatar' : 'cw_aiAvatar';
          const saved = localStorage.getItem(key) ?? localStorage.getItem(role === 'user' ? 'userAvatar' : 'aiAvatar');
          if (!saved) return;
          const avatars = E.doc.querySelectorAll('.chat-msg.' + role + ' .avatar-clickable');
          for (let i = 0; i < avatars.length; i++) {
            avatars[i].innerHTML = '';
            avatars[i].style.backgroundImage = 'url(' + saved + ')';
            avatars[i].style.backgroundSize = 'cover';
            avatars[i].style.backgroundPosition = 'center';
          }
        };
  E.buildChangeSummary = function buildChangeSummary(diff, fieldUpdates, fieldNames) {
          if (!diff && !fieldUpdates) return null;
          const entries = [];
          if (diff) {
            (diff.added || []).forEach(function(c) {
              entries.push({ action: 'add', comment: String(c).slice(0, 60) });
            });
            (diff.updated || []).forEach(function(u) {
              if (u && u.comment != null) {
                entries.push({ action: 'update', comment: String(u.comment).slice(0, 60), addLines: u.addLines || 0, delLines: u.delLines || 0 });
              }
            });
            (diff.deleted || []).forEach(function(c) {
              entries.push({ action: 'delete', comment: String(c).slice(0, 60) });
            });
          }
          if (entries.length === 0 && !fieldUpdates) return null;
          return {
            entries: entries.slice(0, 15),
            fieldUpdates: fieldUpdates || 0,
            fieldNames: Array.isArray(fieldNames) ? fieldNames.slice(0, 10) : [],
            totalEntries: entries.length,
            truncated: entries.length > 15
          };
        };
  E._snapTabKey = function _snapTabKey() {
          if (E.activeTab === 'frontend') return 'frontend';
          return (E.activeTab === 'mvu') ? 'mvu' : 'card';
        };


        // ===== 从快照与当前 cardData 构造"AI产物 vs 用户基线"对照样本 =====
        // 行级 diff：只保留前后版本不一致的行，避免长条目改动点被 1500 字截断吞掉
        E._lineDiff = function _lineDiff(before, after) {
          const bl = String(before || '').split(/\r?\n/);
          const al = String(after || '').split(/\r?\n/);
          const bSet = {}, aSet = {};
          bl.forEach(function(l) { if (l.trim()) bSet[l.trim()] = true; });
          al.forEach(function(l) { if (l.trim()) aSet[l.trim()] = true; });
          const onlyBefore = [], onlyAfter = [];
          bl.forEach(function(l) { const t = l.trim(); if (t && !aSet[t]) onlyBefore.push(l); });
          al.forEach(function(l) { const t = l.trim(); if (t && !bSet[t]) onlyAfter.push(l); });
          return { before: onlyBefore.join('\n'), after: onlyAfter.join('\n') };
        };
  E.buildEntryPairsFromSnapshot = function buildEntryPairsFromSnapshot(snap, currentEntries, semantics) {
          if (!snap) return [];
          const sem = semantics || 'baseline-vs-ai';
          const beforeMap = {};
          const beforeEntries = (snap.character_book && snap.character_book.entries) || [];
          beforeEntries.forEach(function(e) {
            if (e && e.comment) beforeMap[String(e.comment)] = String(e.content || '');
          });
          const afterMap = {};
          (currentEntries || []).forEach(function(e) {
            if (e && e.comment) afterMap[String(e.comment)] = String(e.content || '');
          });
          const pairs = [];
          Object.keys(beforeMap).forEach(function(k) {
            const before = beforeMap[k];
            const after = (k in afterMap) ? afterMap[k] : '';
            if (before === after) return;
            if (k in afterMap) {
              const _d = E._lineDiff(before, after);
              pairs.push({
                name: k, action: 'update', semantics: sem,
                before: (_d.before || before).slice(0, 1500),
                after: (_d.after || after).slice(0, 1500)
              });
            } else {
              pairs.push({ name: k, action: 'delete', before: before, after: '', semantics: sem });
            }
          });
          Object.keys(afterMap).forEach(function(k) {
            if (!(k in beforeMap)) {
              pairs.push({ name: k, action: 'add', before: '', after: afterMap[k], semantics: sem });
            }
          });
          return pairs;
        };
  E.buildFieldPairsFromSnapshot = function buildFieldPairsFromSnapshot(snap, cd, semantics) {
          if (!snap || !cd) return [];
          const sem = semantics || 'baseline-vs-ai';
          const fields = ['name','description','personality','scenario','first_mes','mes_example','creator_notes'];
          const out = [];
          fields.forEach(function(f) {
            const before = String(snap[f] || '');
            const after = String(cd[f] || '');
            if (before === after) return;
            out.push({ name: '顶层字段·' + f, action: before && after ? 'update' : (after ? 'add' : 'delete'), before: before, after: after, semantics: sem });
          });
          const bg = (snap.alternate_greetings || []).join('\n---\n');
          const ag = (cd.alternate_greetings || []).join('\n---\n');
          if (bg !== ag) {
            out.push({ name: '顶层字段·alternate_greetings', action: bg && ag ? 'update' : (ag ? 'add' : 'delete'), before: bg, after: ag, semantics: sem });
          }
          return out;
        };
  E._snapshotGet = async function _snapshotGet(tab, aiMsgIndex) {
          try {
            const _raw = await E._IDB.get(E._snapshotKey(tab, aiMsgIndex));
            return _raw ? JSON.parse(_raw) : null;
          } catch (_snapReadErr) {
            logWarn('snapshot.read', _snapReadErr);
            return null;
          }
        };
  E._pickSnapshotFor = async function _pickSnapshotFor(aiIdx) {
          const tab = E._snapTabKey();
          const exact = await E._snapshotGet(tab, aiIdx);
          if (exact) return exact;
          try {
            const prefix = E._IDB_SNAPSHOT_PREFIX + tab + ':';
            const keys = await E._IDB.keys(prefix);
            const _SNAP_FALLBACK_MAX_GAP = 5;
            const nearest = keys.map(function(k) {
              return { key: k, idx: E._snapshotIndexFromKey(k) };
            }).filter(function(x) {
              return x.idx >= 0 && x.idx < aiIdx && (aiIdx - x.idx) <= _SNAP_FALLBACK_MAX_GAP;
            }).sort(function(a, b) { return b.idx - a.idx; });
            for (const item of nearest) {
              const raw = await E._IDB.get(item.key);
              if (raw) return JSON.parse(raw);
            }
          } catch (_snapPickErr) {
            logWarn('snapshot.pick', _snapPickErr);
          }
          return null;
        };
  E.saveCardDataSnapshot = async function saveCardDataSnapshot(aiMsgIndex) {
          const tab = E._snapTabKey();
          let _snapJson = '';
          try {
            _snapJson = JSON.stringify(S.cardData);
            const ok = await E._IDB.set(E._snapshotKey(tab, aiMsgIndex), _snapJson);
            if (!ok) {
              delete E.cardDataSnapshots[tab][aiMsgIndex];
              if (!E._snapPersistWarned) {
                E._snapPersistWarned = true;
                showToast('撤销快照写入 IndexedDB 失败；请检查浏览器存储权限或磁盘空间。', 'warning', 7000);
              }
              return false;
            }
            E.cardDataSnapshots[tab][aiMsgIndex] = true;
            return true;
          } catch (e) {
            delete E.cardDataSnapshots[tab][aiMsgIndex];
            if (!E._snapPersistWarned) {
              E._snapPersistWarned = true;
              showToast('撤销快照保存失败：' + (e && e.message || '未知错误'), 'warning', 7000);
            }
            return false;
          }
        };
  E.restoreCardDataSnapshot = async function restoreCardDataSnapshot(aiMsgIndex) {
          const snap = await E._snapshotGet(E._snapTabKey(), aiMsgIndex);
          if (!snap) return false;
          try {
            // 原地替换 cardData 的内容（保留引用，避免各处引用失效）
            for (let k in S.cardData) {
              if (S.cardData.hasOwnProperty(k)) delete S.cardData[k];
            }
            for (let k2 in snap) {
              if (snap.hasOwnProperty(k2)) S.cardData[k2] = snap[k2];
            }
            return true;
          } catch (e) {
            console.warn('[snapshot] restore failed:', e && e.message);
            return false;
          }
        };


        // ★v319.9 撤回/重试回滚判定：以「快照是否存在」为准，而不是内存里的 _msgChangeMap。
  //   原因：_msgChangeMap 只在内存、刷新/重开后为空；旧逻辑刷新后重试会跳过 restore，
  //   角色卡保持旧修改（用户实况："撤回重试，角色卡内容没变"）。快照是持久化的，
  //   只要该消息有快照就应该回滚；没有快照时 restoreCardDataSnapshot 会安全返回 false。
  // ★v319.10 判定某条消息「是否有改动记录」：
  //   · 有记录且为真 → 改过卡，需要回滚；
  //   · 有记录但为假（纯聊天回复）→ 不回滚，避免误伤消息之后的手动编辑；
  //   · 没有记录（旧存档/旧消息，_msgChangeMap 未持久化过）→ 回落到快照存在性，兼容老数据。
  E._msgHasChangeRecord = function _msgHasChangeRecord(idx) {
    try {
      return Object.prototype.hasOwnProperty.call(E._msgChangeMap, idx) ||
        Object.prototype.hasOwnProperty.call(E._msgChangeMap, String(idx));
    } catch (_e) { return false; }
  };
  E._hasSnapshotAt = async function _hasSnapshotAt(idx) {
    try {
      const _tab = E._snapTabKey();
      if (E.cardDataSnapshots[_tab] && E.cardDataSnapshots[_tab][idx]) return true;
      return !!(await E._IDB.get(E._snapshotKey(_tab, idx)));
    } catch (_e) { return false; }
  };
  E.clearSnapshotsAfter = async function clearSnapshotsAfter(msgIndex) {
          const tab = E._snapTabKey();
          const snaps = E.cardDataSnapshots[tab];
          for (let k in snaps) {
            if (snaps.hasOwnProperty(k) && Number(k) > msgIndex) delete snaps[k];
          }
          // 清理 IndexedDB 中该 tab 序号更大的快照
          try {
            const _prefix = E._IDB_SNAPSHOT_PREFIX + tab + ':';
            const _keys = await E._IDB.keys(_prefix);
            const _toDel = _keys.filter(function(key) {
              const idx = E._snapshotIndexFromKey(key);
              return idx >= 0 && idx > msgIndex;
            });
            if (_toDel.length > 0) await E._IDB.delMany(_toDel);
          } catch (_eC) {}
          // 旧版 local 快照只做兼容清理；新快照不再写入这里。
          try {
            const _legacyToDel = [];
            for (let i = 0; i < localStorage.length; i++) {
              const key = localStorage.key(i);
              if (!E._keyIsLegacySnapshot(key)) continue;
              const idx = parseInt(String(key).slice(String(key).lastIndexOf('_') + 1), 10);
              if (!isNaN(idx) && idx > msgIndex) _legacyToDel.push(key);
            }
            _legacyToDel.forEach(function(k) { localStorage.removeItem(k); });
          } catch (_legacySnapClearErr) {}
          // 同步清理 _msgChangeMap
          for (let k in E._msgChangeMap) {
            if (E._msgChangeMap.hasOwnProperty(k) && Number(k) > msgIndex) delete E._msgChangeMap[k];
          }
          // ★v318.4 P1-4：思考缓存同步按索引清理 + 上限保护
          //   （此前只写不清：删消息/压缩后索引错位会张冠李戴，长会话只增不减）
          try {
            const _pruneThinkMap = function(m) {
              for (const k in m) {
                if (!Object.prototype.hasOwnProperty.call(m, k)) continue;
                const i = parseInt(String(k).slice(1), 10);
                if (!isNaN(i) && i > msgIndex) delete m[k];
              }
              const _ks = Object.keys(m);
              if (_ks.length > 600) _ks.slice(0, _ks.length - 600).forEach(function(k) { delete m[k]; });
            };
            if (typeof _cwReasoningByMsg !== 'undefined') _pruneThinkMap(_cwReasoningByMsg);
            if (typeof _cwThinkOpenByMsg !== 'undefined') _pruneThinkMap(_cwThinkOpenByMsg);
          } catch (_tkErr) { logWarn('clearThinkCache', _tkErr); }
        };


        // ★v297：压缩后的快照链重置（压缩=历史折叠，旧索引全部失效）
        //   —— 用户实况：对话压缩后，在靠前一点的位置撤回/重试，角色卡内容整体回退到压缩前早期状态。
        //   根因：压缩（手动/自动）只把消息数组替换为 [摘要]+最近消息，cardDataSnapshots 与
        //   localStorage 的 szxq_snap_* 持久化快照完全没动；撤回按【新数组索引】去取【压缩前的
        //   同索引旧快照】→ 恢复成很久以前的角色卡状态（全量覆盖，等于把压缩前辛苦做的内容全回退了）。
        //   修复：压缩完成时清空【当前 Tab】的旧快照（v303：只清当前 Tab，其他 Tab 快照保留），
        //   并以【压缩完成时刻的 cardData】为基线，
        //   为保留的最近消息里每条 AI 消息重建快照——压缩后再撤回/重试：
        //   ① 不会捡到压缩前早期快照（灾难消除）；
        //   ② 撤回保留段内消息 = 截断到该消息并恢复压缩时刻状态（符合 v292 截断语义，
        //      压缩后新增的编辑会被正确截断）；后续新增对话照常存新快照。
        E._cwResetSnapshotsForCompact = async function _cwResetSnapshotsForCompact(newMsgs) {
          try {
            // 1) 清空【当前 Tab】的内存快照（★v303：不再清三个 Tab——压缩只影响当前 Tab 的消息，
            //    误清其他 Tab 会让切过去撤回时无快照可回退）
            const _tab0 = E._snapTabKey();
            try { E.cardDataSnapshots[_tab0] = {}; } catch (_) {}
            // ★v319.10 压缩后消息索引全部重排 → 旧的「每条消息是否改过卡」记录必须一起清，
            //   否则撤回/重试会按错位索引判定"改过卡"，回滚到不该回滚的状态
            try {
              for (const _mkc in E._msgChangeMap) { if (E._msgChangeMap.hasOwnProperty(_mkc)) delete E._msgChangeMap[_mkc]; }
            } catch (_mkClearE) {}
            // 2) 清空【当前 Tab】的 IndexedDB 快照，避免压缩后新索引命中旧快照。
            await E._IDB.delPrefix(E._IDB_SNAPSHOT_PREFIX + _tab0 + ':');
            try {
              const _legacyDel = [];
              for (let _i = 0; _i < localStorage.length; _i++) {
                const _k = localStorage.key(_i);
                if (_k && _k.indexOf('szxq_snap_' + _tab0 + '_') === 0) _legacyDel.push(_k);
              }
              _legacyDel.forEach(function(_k) { localStorage.removeItem(_k); });
            } catch (_legacyCompactClearErr) {}
            // 3) 以压缩时刻的 cardData 为基线，为保留的最近消息中每条 AI 消息重建快照
            if (Array.isArray(newMsgs) && newMsgs.length > 0) {
              const _tab = E._snapTabKey();
              const _tabSnaps = E.cardDataSnapshots[_tab];
              const _cloneJson = JSON.stringify(S.cardData);
              const _writes = [];
              newMsgs.forEach(function(_m, _idx) {
                if (_idx >= 1 && _m && _m.role === 'assistant') {
                  _tabSnaps[_idx] = true;
                  _writes.push({ key: E._snapshotKey(_tab, _idx), value: _cloneJson });
                }
              });
              if (_writes.length > 0) {
                const _ok = await E._IDB.setMany(_writes);
                if (!_ok) _writes.forEach(function(_w) { delete _tabSnaps[_w.key.slice(_w.key.lastIndexOf(':') + 1)]; });
              }
            }
          } catch (_eCompactSnap) { logWarn('snapshotCompact', _eCompactSnap); }
        };


        // 全局人设：AI人设 / 用户人设（存localStorage，buildPrompt注入）
        E.getPersonaHeader = function getPersonaHeader() {
          const aiP = (localStorage.getItem('cw_aiPersona') ?? localStorage.getItem('aiPersona') ?? '').trim();
          const userP = (localStorage.getItem('cw_userPersona') ?? localStorage.getItem('userPersona') ?? '').trim();
          let hdr = '';
          if (aiP) hdr += '【AI全局人设】\n' + aiP + '\n';
          if (userP) hdr += '【用户全局人设】\n' + userP + '\n';
          return hdr;
        };


        // 修改头像（复用原triggerAvatarUpload的文件上传逻辑）
        E.editAvatar = function editAvatar(role) {
          E.triggerAvatarUpload(role);
        };


        // 编辑全局人设（弹窗textarea）
        E.editPersona = function editPersona(role) {
          const key = role === 'user' ? 'cw_userPersona' : 'cw_aiPersona';
          const title = role === 'user' ? '用户全局人设' : 'AI全局人设';
          const cur = localStorage.getItem(key) ?? localStorage.getItem(role === 'user' ? 'userPersona' : 'aiPersona') ?? '';
          const html = '<div class="modal-content" style="max-width:560px">' +
            '<h3 style="margin:0 0 8px;color:var(--accent-deep)">' + svgIcon('settings', 16) + ' ' + title + '</h3>' +
            '<div style="font-size:.78em;color:var(--muted);margin-bottom:8px">该人设会注入到每次AI对话的开头，对当前工具内的AI生效（与状态栏/角色卡界面互不影响，仅影响工具内对话）。</div>' +
            '<textarea id="personaEditArea" style="width:100%;min-height:160px;font-size:.88em;padding:10px;border:1px solid var(--line);border-radius:var(--radius);font-family:inherit;resize:vertical;box-sizing:border-box">' + escHtml(cur) + '</textarea>' +
            '<div class="modal-actions">' +
            '<button class="btn" id="personaCancelBtn" style="background:var(--surface-soft);color:var(--ink-soft);border:1px solid var(--line)">取消</button>' +
            '<button class="btn" id="personaSaveBtn" style="background:var(--accent);color:#fff">保存</button>' +
            '</div></div>';
          const mask = E.doc.createElement('div');
          mask.className = 'modal';
          mask.innerHTML = html;
          E.doc.body.appendChild(mask);
          const ta = E.doc.getElementById('personaEditArea');
          if (ta) {
            try {
              ta.focus();
            } catch (_) {}
          }
          const close = function() {
            if (mask.parentNode) mask.parentNode.removeChild(mask);
          };
          E.doc.getElementById('personaCancelBtn').addEventListener('click', close);
          E.doc.getElementById('personaSaveBtn').addEventListener('click', function() {
            const val = ta ? ta.value : '';
            (function (_cwPersonaK, _cwPersonaV) { try { localStorage.setItem(_cwPersonaK, _cwPersonaV); } catch (_cwPersonaSetErr) { try { localStorage.setItem(role === 'user' ? 'userPersona' : 'aiPersona', _cwPersonaV); } catch (_cwPersonaSetErr2) { /* cw_ 新键与旧键均不可写（quota/隐私模式/SecurityError）：本次人设保存放弃，已有存档仍可经读取回退访问 */ } } })(key, val);
            close();
            showToast(title + '已保存', 'success');
          });
          mask.addEventListener('click', function(e) {
            if (e.target === mask) close();
          });
        };


        // 关闭所有已打开的头像菜单
        E.closeAllAvatarMenus = function closeAllAvatarMenus() {
          const ms = E.doc.querySelectorAll('.avatar-menu');
          for (let i = 0; i < ms.length; i++) {
            if (ms[i].parentNode) ms[i].parentNode.removeChild(ms[i]);
          }
        };


        // 显示头像菜单（展开在头像旁边）
        E.showAvatarMenu = function showAvatarMenu(role, msgIdx, anchorEl) {
          E.closeAllAvatarMenus();
          const msgs = E.getCurrentMessages();
          const menu = E.doc.createElement('div');
          menu.className = 'avatar-menu';
          // AI头像在左(user右对齐)，菜单展开在右侧；用户头像在右，菜单展开在左侧
          menu.classList.add(role === 'user' ? 'am-left' : 'am-right');
          const items = [];
          if (role === 'assistant') {
            items.push({
              icon: 'image',
              label: '修改头像',
              act: function() {
                E.editAvatar('assistant');
              }
            });
            items.push({
              icon: 'settings',
              label: '人设设置(AI全局人设)',
              act: function() {
                E.editPersona('assistant');
              }
            });
            items.push({
              sep: true
            });
            items.push({
              icon: 'undo',
              label: '撤回',
              title: '撤回此条AI回复及其对角色卡的修改',
              danger: true,
              act: function() {
                E.revokeAIMessage(msgIdx);
              }
            });
            items.push({
              icon: 'refresh',
              label: '重新生成',
              title: '重新生成此条AI回复',
              act: function() {
                E.regenerateAIMessage(msgIdx);
              }
            });
          } else {
            items.push({
              icon: 'image',
              label: '修改头像',
              act: function() {
                E.editAvatar('user');
              }
            });
            items.push({
              icon: 'settings',
              label: '人设设置(用户全局人设)',
              act: function() {
                E.editPersona('user');
              }
            });
            items.push({
              sep: true
            });
            items.push({
              icon: 'edit',
              label: '修改',
              title: '修改此条消息',
              act: function() {
                E.editUserMessage(msgIdx);
              }
            });
            items.push({
              icon: 'refresh',
              label: '重新生成',
              title: '重新生成下面的AI回答',
              act: function() {
                E.regenerateAnswerBelow(msgIdx);
              }
            });
            items.push({
              sep: true
            });
            items.push({
              icon: 'undo',
              label: '撤回',
              title: '撤回AI从此条之后所有的消息和操作(含角色卡内容)',
              danger: true,
              act: function() {
                E.revokeAfterUserMessage(msgIdx);
              }
            });
          }
          let html = '';
          items.forEach(function(it) {
            if (it.sep) {
              html += '<div class="avatar-menu-sep"></div>';
              return;
            }
            // 横向图标条：只显示图标，hover 时顶部弹出 tooltip（label/title）
            const tipText = it.title || it.label || '';
            html += '<button type="button" class="avatar-menu-item' + (it.danger ? ' danger' : '') + '" aria-label="' + E.escAttr(tipText) + '" title="' + E.escAttr(tipText) + '">' + svgIcon(it.icon, 18) + '<span class="am-tip">' + escHtml(tipText) + '</span></button>';
          });
          menu.innerHTML = html;
          // 定位：挂到 avatar 元素本身（avatar 已设 position:relative），菜单横向展开在 avatar 旁边
          // AI头像在左→菜单 left:calc(100%+6px) 展开到右侧；用户头像在右→菜单 right:calc(100%+6px) 展开到左侧
          if (!anchorEl) {
            E.doc.body.appendChild(menu);
            menu.style.position = 'fixed';
          } else {
            anchorEl.appendChild(menu);
          }
          // 绑定点击
          const itemEls = menu.querySelectorAll('.avatar-menu-item');
          let actIdx = 0;
          items.forEach(function(it) {
            if (it.sep) return;
            const el = itemEls[actIdx];
            actIdx++;
            if (!el || !it.act) return;
            el.addEventListener('click', function(e) {
              if (e) {
                e.stopPropagation();
              }
              E.closeAllAvatarMenus();
              try {
                const _actResult = it.act();
                if (_actResult && typeof _actResult.catch === 'function') {
                  _actResult.catch(function(err) { logError('avatarMenu', err, '操作失败：' + (err && err.message ? err.message : '')); });
                }
              } catch (err) {
                logError('avatarMenu', err, '操作失败：' + (err && err.message ? err.message : ''));
              }
            });
          });
        };


        // 迭代1·E4：清理 cpSectionStates 中索引超过 maxKeepIdx 的孤儿键（消息截断后调用）
        E._clearCpSectionStatesAfter = function _clearCpSectionStatesAfter(maxKeepIdx) {
          try {
            Object.keys(cpSectionStates).forEach(function(k) {
              const m = /^m(\d+)-/.exec(k);
              if (m && parseInt(m[1], 10) > maxKeepIdx) delete cpSectionStates[k];
            });
          } catch (_eClearCp) {}
        };
  E._shiftCompactionIndexes = async function _shiftCompactionIndexes(startIndex, delta) {
          try {
            const tab = E._snapTabKey();
            const snaps = E.cardDataSnapshots[tab] || {};
            const shifted = {};
            Object.keys(snaps).map(Number).sort(function(a, b) { return a - b; }).forEach(function(idx) {
              shifted[idx >= startIndex ? idx + delta : idx] = snaps[idx];
            });
            E.cardDataSnapshots[tab] = shifted;
            try {
              const prefix = E._IDB_SNAPSHOT_PREFIX + tab + ':';
              const keys = (await E._IDB.keys(prefix)).sort(function(a, b) {
                return E._snapshotIndexFromKey(b) - E._snapshotIndexFromKey(a);
              });
              for (const k of keys) {
                const idx = E._snapshotIndexFromKey(k);
                if (isNaN(idx) || idx < startIndex) continue;
                const raw = await E._IDB.get(k);
                if (raw != null) await E._IDB.set(prefix + (idx + delta), raw);
                await E._IDB.del(k);
              }
            } catch (_shiftStorageErr) {}
            const mapShifted = {};
            Object.keys(E._msgChangeMap).forEach(function(k) {
              const idx = Number(k);
              mapShifted[idx >= startIndex ? idx + delta : idx] = E._msgChangeMap[k];
            });
            for (const k in E._msgChangeMap) { if (E._msgChangeMap.hasOwnProperty(k)) delete E._msgChangeMap[k]; }
            Object.assign(E._msgChangeMap, mapShifted);
            const shiftKeyed = function(map) {
              const next = {};
              for (const k in map) {
                if (!map.hasOwnProperty(k)) continue;
                const m = String(k).match(/^m(\d+)(.*)$/);
                if (!m) { next[k] = map[k]; continue; }
                const idx = Number(m[1]);
                const nextKey = 'm' + (idx >= startIndex ? idx + delta : idx) + m[2];
                next[nextKey] = map[k];
              }
              for (const k in map) { if (map.hasOwnProperty(k)) delete map[k]; }
              Object.assign(map, next);
            };
            shiftKeyed(cpSectionStates);
            shiftKeyed(_cwReasoningByMsg);
            shiftKeyed(_cwThinkOpenByMsg);
          } catch (_shiftIndexErr) { logWarn('compact.shiftIndexes', _shiftIndexErr); }
        };
  E._requestCompaction = async function _requestCompaction(reason) {
          if (E._compactionRequestBusy) return false;
          E._compactionRequestBusy = true;
          const _wasGenerating = E.isGenerating;
          try {
            // v329.0：自动检查只把圆环标红，不弹确认框；是否压缩由用户点击内联按钮决定。
            if (reason === 'auto') {
              try { E.updateContextMeter(); } catch (_autoMeterErr) {}
              return false;
            }
            const cfg = _hLoadCompaction();
            const all = E.getCurrentMessages();
            const markerIdx = _findLatestCompactMarkerIndex(all);
            const retain = Math.max(2, Math.min(20, Number(cfg.retainRounds || 6) * 2));
            const afterMarker = all.slice(markerIdx + 1);
            if (afterMarker.length <= retain + 2) {
              showToast('当前可压缩的对话还不够多；至少要比最近保留的 ' + retain + ' 条再多一些', 'info', 5000);
              return false;
            }
            const modelMsgs = _getModelContextMessages(all);
            const summarizeMsgs = modelMsgs.slice(0, Math.max(0, modelMsgs.length - retain));
            const startIndex = Math.max(markerIdx + 1, all.length - retain);
            const oldSummary = markerIdx >= 0 ? String(all[markerIdx]._cwSummary || all[markerIdx].content || '') : '';
            const estChars = String(oldSummary || '').length + summarizeMsgs.reduce(function(n, m) {
              return n + String(m && m.content || '').length;
            }, 0);
            // v329.0：用户已经通过圆环内联按钮或“更多 → 压缩对话”明确触发，
            // 不再二次弹窗确认。完整聊天记录始终保留，可随时撤销压缩。
            if (!_wasGenerating) {
              E.setGenerating(true);
              E.setEnabled(false);
            }
            _hSetRunningStatus('AI 正在整理压缩检查点…');
            try {
              const _compactStatusEl = E.doc.getElementById('cwRunningStatus');
              if (_compactStatusEl) _compactStatusEl.classList.add('show');
            } catch (_) {}
            const transcript = summarizeMsgs.map(function(m, i) {
              const role = m && m.role === 'user' ? '用户' : (m && m.role === 'system' ? (m._cwSyntheticPromptMarker ? '旧压缩检查点' : '系统') : '助手');
              let body = _stripInlineImagePayload(m && m.content || '', '[图片]');
              body = body.replace(/```[\s\S]*?```/g, function(block) { return '\n[代码/资产块约 ' + block.length + ' 字符]\n'; });
              return '#' + (i + 1) + ' ' + role + '：\n' + body.slice(0, 5000);
            }).join('\n\n').slice(0, 60000);
            const summaryPrompt =
              '你是对话上下文压缩器。下面是从当前写卡器会话中抽出的旧上下文。\n' +
              '请生成一份供另一个模型无缝继续工作的结构化检查点。只输出摘要正文，不要输出操作块或工具调用。\n\n' +
              '必须保留：用户目标与偏好、已确认方案、当前角色卡状态、已修改资产及关键名称、尚未完成事项、重要约束、用户明确否定过的方向。\n' +
              '去掉：重复客套、完整代码、完整世界书原文、思维链、无关解释。\n' +
              '使用简洁 Markdown，控制在 1200 中文字以内。\n\n' +
              '<待压缩上下文>\n' + transcript + '\n</待压缩上下文>';
            let summary = '';
            try {
              summary = String(await CwAI.call(summaryPrompt) || '').trim();
            } catch (_compactAiErr) {
              logWarn('compact.aiSummary', _compactAiErr);
              throw new Error('AI 生成压缩摘要失败：' + (_compactAiErr && _compactAiErr.message || '未知错误'));
            }
            if (!summary) throw new Error('AI 没有返回有效摘要');
            summary = summary
              .replace(/<analysis>[\s\S]*?<\/analysis>/gi, '')
              .replace(/^```(?:markdown|md)?\s*/i, '')
              .replace(/\s*```$/i, '')
              .trim()
              .slice(0, 8000);
            if (!summary) throw new Error('AI 返回的压缩摘要为空');
            const marker = {
              role: 'system',
              content: '【上下文压缩检查点】\n' + summary,
              _cwCompactCheckpoint: true,
              _cwSummary: summary,
              _cwCreatedAt: Date.now(),
              _cwSourceCount: summarizeMsgs.length,
              _cwRetainCount: retain,
              _cwAiGenerated: true
            };
            await E._shiftCompactionIndexes(startIndex, 1);
            all.splice(startIndex, 0, marker);
            E.setCurrentMessages(all);
            cfg.compactedCount = (cfg.compactedCount || 0) + Math.floor(summarizeMsgs.length / 2);
            cfg.lastCompactedAt = Date.now();
            cfg.lastCompactedMsgCount = _getModelContextMessages(all).length;
            _hSaveCompaction();
            E.saveToStorage();
            E.rerenderChatMessages();
            E.renderPreview();
            E.updateContextMeter();
            showToast('✅ AI 已生成压缩检查点；完整聊天记录仍保留，可点击检查点取消压缩', 'success', 7000);
            return true;
          } catch (_compactRequestErr) {
            logError('compact.request', _compactRequestErr);
            showToast('压缩未执行：' + (_compactRequestErr && _compactRequestErr.message || '未知错误'), 'error', 7000);
            return false;
          } finally {
            _hSetRunningStatus('');
            try {
              const _compactStatusEl2 = E.doc.getElementById('cwRunningStatus');
              if (_compactStatusEl2) _compactStatusEl2.classList.remove('show');
            } catch (_) {}
            if (!_wasGenerating) {
              try { E.setGenerating(false); E.setEnabled(true); } catch (_) {}
            }
            E._compactionRequestBusy = false;
          }
        };
}

export async function run(E) {
  try {
          if (!E.doc.__cwMsgActOutsideBound) {
            E.doc.__cwMsgActOutsideBound = true;
            E.doc.addEventListener('click', function(e) {
              const t = e && e.target;
              // ★v329.41：折叠条会重渲染气泡 innerHTML，事件冒到 document 时 target 已脱离文档，
              //   此时 t.closest('.chat-msg') 恒为 null，会误判成“点了空白”而把刚展开的操作条收掉。
              if (t && !t.isConnected) return;
              if (t && t.closest && t.closest('.chat-msg')) return;
              E._cwCloseMsgActions();
            });
          }
        } catch (_) {}


        // ====================================================================
        // ========== 头像菜单系统 + cardData快照撤回系统 ==========
        // ====================================================================
        // 每个 Tab 仅维护轻量索引：{ card: {msgIndex: true}, ... }。
        // 完整 cardData 快照统一存 IndexedDB，避免大卡多轮对话把整卡 JSON 复制几十份到内存。
        E.cardDataSnapshots = {
          card: {},
          mvu: {},
          frontend: {}
        };
  E._snapPersistWarned = false;


        // ===== AI消息索引 → 本次变更摘要（供撤回/重试时作为反馈素材）=====
        E._msgChangeMap = {};

        // 点击页面其他位置关闭菜单
        E.doc.addEventListener('click', function() {
          E.closeAllAvatarMenus();
        });
  E._compactionRequestBusy = false;
}
