import { safeArr } from '../../core/errors.js';
import { S } from '../../core/state.js';
import { logWarn, showToast } from '../../core/toast.js';
import { countTokens } from '../../core/tokens.js';
import { checkMvu8Entries } from '../../edit/exec.js';
import { parseInitVar } from '../../mvu/yaml.js';
import { UserProfile } from '../../profile/user-profile.js';
import { buildPreviewMockScript, escHtml } from '../../render/preview.js';
import { normalizeMvuEntryContentForView } from '../../st/tavern-worldbook.js';
import { MVU_STATUS_BAR_HTML, WEIGHT_LEVELS, _inferWeightLevel } from '../../templates/entries.js';
import { svgIcon } from '../icons.js';
import { _effectiveEntryEnabled, getEntryTemplate } from '../../worldbook/infer.js';
import { isMVUEntry } from '../../worldbook/keys.js';
import { getDisplayGroup, normalizeRegexScripts } from '../../worldbook/regex.js';
export function defs(E) {
  E.setEnabled = function setEnabled(enabled) {
          const sendBtn = E.doc.getElementById('sendBtn');
          const saveBtn = E.doc.getElementById('saveBtn');
          const input = E.doc.getElementById('chatInput');

          // 发送按钮：空闲 = 发送；生成中 = 按住约 1 秒停止（不 disabled，保留可交互状态）
          if (sendBtn) {
            sendBtn.disabled = false;
            if (enabled) {
              try { E._cwResetStopHold(true); } catch (_) {}
              sendBtn.classList.remove('is-waiting', 'is-aborting', 'is-stop-holding', 'empty');
              sendBtn.style.setProperty('--cw-stop-progress', '0%');
              sendBtn.title = '发送';
              sendBtn.setAttribute('aria-label', '发送');
              sendBtn.innerHTML = svgIcon('arrowUp', 18, 'send-icon') + svgIcon('spinner', 18, 'send-spinner ic-spin');
            } else {
              try { E._cwResetStopHold(true); } catch (_) {}
              sendBtn.classList.remove('is-aborting');
              sendBtn.classList.add('is-waiting');
              // 生成中停止键始终可操作，不受输入框是否为空影响。
              sendBtn.classList.remove('empty');
              sendBtn.title = '生成中：长按约 1 秒停止';
              sendBtn.setAttribute('aria-label', '生成中，长按约 1 秒停止');
              // 生成中只保留发送箭头（CSS 隐藏）+ spinner；不再注入黄色暂停方块，停止统一由长按手势触发
              sendBtn.innerHTML = svgIcon('arrowUp', 18, 'send-icon') +
                                  svgIcon('spinner', 18, 'send-spinner ic-spin');
            }
            if (enabled) {
              try { E.updateSendBtnPulse(); } catch (_) {}
            }
          }
          if (saveBtn) saveBtn.disabled = !enabled;
          // ★v318.6 生成中：composer 整体进入 busy 态（边框提示 + 停止键变深色）
          try {
            const _cmp = E.doc.getElementById('composer');
            if (_cmp) _cmp.classList.toggle('is-busy', !enabled);
          } catch (_cmpErr) {}

          // ⚠️输入框不再禁用：生成中用户可以先打字准备下一条（Ctrl+Enter 会被 handleSend 的 isGenerating 挡住）
          // ★第18轮：生成中输入区视觉联动——加 generating 类（边框微光）+ placeholder 暂存/恢复
          if (input) {
            input.disabled = false;
            try {
              if (enabled) {
                input.classList.remove('is-generating');
                if (input.getAttribute('data-ph-backup') && input.getAttribute('placeholder') === 'AI 生成中… 可继续输入新需求，发送后将排队') {
                  input.setAttribute('placeholder', input.getAttribute('data-ph-backup'));
                }
                input.removeAttribute('data-ph-backup');
              } else {
                input.classList.add('is-generating');
                if (!input.getAttribute('data-ph-backup')) {
                  input.setAttribute('data-ph-backup', input.getAttribute('placeholder') || '');
                }
                input.setAttribute('placeholder', 'AI 生成中… 可继续输入新需求，发送后将排队');
              }
            } catch (_phErr) { logWarn('setEnabled-ph', _phErr); }
          }

          // 其余快捷按钮/上下文按钮统一禁用（保持原逻辑不变）
          const sels = ['.quick-btn', '.ctx-mod'];
          for (let s = 0; s < sels.length; s++) {
            const nodes = E.doc.querySelectorAll(sels[s]);
            for (let i = 0; i < nodes.length; i++) {
              nodes[i].disabled = !enabled;
              nodes[i].style.pointerEvents = enabled ? '' : 'none';
              nodes[i].style.opacity = enabled ? '' : '0.5';
            }
          }
          E.updateSendBtnPulse();
        };
  E.getModuleProgress = function getModuleProgress() {
          let entries = (S.cardData.character_book || {}).entries || [];
          // ========== Tab 隔离：角色卡Tab 过滤掉 MVU 条目 ==========
          const __tab = (typeof window !== 'undefined' && typeof window.__getActiveTab === 'function') ? window.__getActiveTab() : (typeof E.activeTab !== 'undefined' ? E.activeTab : 'card');
          if (__tab === 'card') {
            entries = entries.filter(function(e) {
              return !isMVUEntry(e.comment || '', e.content || '');
            });
          }
          // 自由世界书条目统计（不再按八体系引导，仅统计条目总量与配置完整性）
          const result = {};
          const constCount = entries.filter(function(e) {
            return e.constant === true;
          }).length;
          const trigCount = entries.length - constCount;
          const groupCount = entries.filter(function(e) {
            return !!(e.group || (e.extensions && e.extensions.group));
          }).length;
          const hasKey = entries.some(function(e) {
            return !!(e.key || (e.keys && e.keys.length > 0));
          });
          const hasContent = entries.some(function(e) {
            return (e.content || '').length > 50;
          });
          result.total = entries.length >= 4;
          result.constant = constCount >= 1;
          result.triggered = trigCount >= 2;
          result.grouped = groupCount >= 1;
          result.has_key = hasKey;
          result.has_content = hasContent;
          return result;
        };
  E.calcProgress = function calcProgress() {
          let score = 0;
          if (S.cardData.name) score += 8;
          if (S.cardData.description && S.cardData.description.length >= 400) score += 15;
          else if (S.cardData.description && S.cardData.description.length >= 200) score += 10;
          else if (S.cardData.description && S.cardData.description.length > 50) score += 5;
          let entries = (S.cardData.character_book || {}).entries || [];
          // ========== Tab 隔离：角色卡Tab 不统计 MVU 条目 ==========
          const __tab = (typeof window !== 'undefined' && typeof window.__getActiveTab === 'function') ? window.__getActiveTab() : (typeof E.activeTab !== 'undefined' ? E.activeTab : 'card');
          if (__tab === 'card') {
            entries = entries.filter(function(e) {
              return !isMVUEntry(e.comment || '', e.content || '');
            });
          }
          if (entries.length >= 4) {
            if (S.cardData.first_mes && S.cardData.first_mes.length >= 500) score += 15;
            else if (S.cardData.first_mes && S.cardData.first_mes.length >= 300) score += 8;
          }
          // system_prompt 不参与评分：写卡器契约为留空，身份写入 description/personality
          if (S.cardData.extensions && S.cardData.extensions.depth_prompt && S.cardData.extensions.depth_prompt.prompt) score += 3;
          if ((S.cardData.personality || '').trim() || (S.cardData.scenario || '').trim()) score += 2;
          score += Math.min(entries.length * 5, 30);
          const mp = E.getModuleProgress();
          const doneCount = Object.keys(mp).filter(function(k) {
            return mp[k] === true;
          }).length;
          score += doneCount * 3;
          if (S.cardData.creator_notes && S.cardData.creator_notes.length >= 10) score += 2;
          return Math.min(score, 100);
        };
  E.updateProgress = function updateProgress() {
          E.progress = E.calcProgress();
          const pl = E.doc.getElementById('phaseLabel');
          if (pl) {
            pl.textContent = E.progress + '%';
            // ★ 第15轮：100% 完成态绿色徽标
            pl.classList.toggle('is-done', E.progress >= 100);
          }
        };
  E.setProgress = function setProgress(val) {
          E.progress = Math.max(0, Math.min(100, val));
          const pl = E.doc.getElementById('phaseLabel');
          if (pl) {
            pl.textContent = E.progress + '%';
            pl.classList.toggle('is-done', E.progress >= 100);
          }
        };


        // ===== MVU状态栏预览（仅当用户已配置MVU变量系统时可用）=====
        // 用 iframe srcdoc 沙箱渲染状态栏HTML，内部 mock 酒馆运行时API
        // 数据源：从 [InitVar]初始变量 世界书条目解析YAML作为 stat_data
        // HTML源：优先用AI生成的正则6 replaceString，回退用 MVU_STATUS_BAR_HTML 默认模板
        E.showMvuStatusBarPreview = function showMvuStatusBarPreview() {
          /* 改进Q：重复打开去重——若已存在预览模态框，先移除旧实例，避免iframe叠加和定时器累积 */
          const existingModal = E.doc.getElementById('mvuPreviewModal');
          if (existingModal) {
            existingModal.remove();
          }
          const entries = (S.cardData.character_book || {}).entries || [];
          /* 前置检查：必须存在MVU条目 */
          const hasMVU = entries.some(function(e) {
            return isMVUEntry(e.comment || '', e.content || '');
          });
          if (!hasMVU) {
            showToast('请先配置MVU变量系统（[InitVar]初始变量等条目）后再使用状态栏预览', 'warning');
            return;
          }
          /* 读取 [InitVar] 初始变量 YAML 作为预览假数据 */
          let initVarEntry = null;
          for (let i = 0; i < entries.length; i++) {
            if ((entries[i].comment || '').toLowerCase().indexOf('[initvar]') >= 0) {
              initVarEntry = entries[i];
              break;
            }
          }
          let statData = {};
          let initVarContent = '';
          let usingSampleData = false;
          if (initVarEntry && initVarEntry.content) {
            initVarContent = initVarEntry.content;
            const parsed = parseInitVar(initVarContent);
            if (parsed) statData = parsed;
          }
          /* 若 InitVar 为空或解析失败，使用示例数据让预览仍有内容可渲染 */
          if (!statData || Object.keys(statData).length === 0) {
            statData = {
              '世界': {
                '当前日期': '2025-07-26',
                '当前时间': '17:36'
              },
              '主角': {
                '好感度': 35,
                '状态': '正常',
                '物品栏': {}
              }
            };
            usingSampleData = true;
          }
          /* 读取状态栏HTML：优先AI生成的正则6，回退默认模板 */
          let statusBarHtml = MVU_STATUS_BAR_HTML;
          let statusBarSource = '默认模板';
          const regexScripts = S.cardData.extensions && S.cardData.extensions.regex_scripts || [];
          for (let j = 0; j < regexScripts.length; j++) {
            const r = regexScripts[j];
            /* 匹配 StatusPlaceHolder（兼容带Impl和不带Impl的版本） */
            if ((r.findRegex || '').indexOf('StatusPlaceHolder') >= 0 && r.markdownOnly && !r.promptOnly) {
              const rep = r.replaceString || '';
              /* 去掉 ```html ... ``` 或 ``` ... ``` 包裹（StageDog标准用纯```无语言） */
              const m = rep.match(/```(?:html)?\s*\n([\s\S]*?)\n```/);
              if (m) {
                statusBarHtml = m[1];
                statusBarSource = 'AI生成正则';
              } else if (rep.indexOf('<!doctype html') >= 0 || rep.indexOf('<html') >= 0) {
                statusBarHtml = rep;
                statusBarSource = 'AI生成正则';
              }
              break;
            }
          }
          /* ====== HTML 鲁棒性包装：如果 AI 生成的只是 <body> 片段或独立片段，自动补全为完整 HTML 文档 ====== */
          (function() {
            const hasDocType = /<!doctype\s/i.test(statusBarHtml);
            const hasHtmlTag = /<html[\s>]/i.test(statusBarHtml);
            const hasHeadTag = /<head[\s>]/i.test(statusBarHtml);
            /* 默认模板本身是完整的，不用包；AI 生成的片段没 doctype/head/body 时需要包 */
            if (!hasDocType && !hasHtmlTag) {
              statusBarHtml = '<!doctype html>\n<html lang="zh-CN">\n<head>\n  <meta charset="UTF-8">\n  <title>MVU StatusBar</title>\n</head>\n<body>\n' + statusBarHtml + '\n</body>\n</html>';
              statusBarSource += '（已补全HTML骨架）';
            } else if (hasHtmlTag && !hasHeadTag) {
              /* 有 <html> 但缺 <head>：插入空 head 标签供 mock 注入 */
              statusBarHtml = statusBarHtml.replace(/<html([^>]*)>/i, '<html$1>\n<head></head>');
            }
            /* 如果最终仍缺 render-root，自动补一个（放在 body 开头），否则渲染没地方写 */
            if (statusBarHtml.indexOf('id="render-root"') < 0 && statusBarHtml.indexOf("id='render-root'") < 0) {
              if (/<body([^>]*)>/i.test(statusBarHtml)) {
                statusBarHtml = statusBarHtml.replace(/(<body[^>]*>)/i,
                  '$1\n<div class="mvu-status-card"><div class="card-body" id="render-root"><div class="loading-state">正在加载状态数据...</div></div></div>');
                statusBarSource += '（已补render-root）';
              }
            }
          })();
          /* 构建预览弹窗：顶部说明+数据来源标识，主体为iframe沙箱渲染 */
          let h = '<div class="modal" id="mvuPreviewModal">' +
            '<div class="modal-content" style="max-width:720px">' +
            '<h3 style="color:#a16207;margin-bottom:8px;font-size:1em">🎛️ MVU状态栏预览</h3>' +
            /* 顶部只有标题，然后直接是iframe渲染区，不显示任何变量信息 */
            '';
          /* InitVar 缺失提示仅用于控制台日志，不在界面显示 */
          if (!initVarEntry) {
            console.warn('[预览] 未找到 [InitVar]初始变量 条目，使用示例数据');
          } else if (usingSampleData) {
            console.warn('[预览] [InitVar] 条目内容为空或格式异常，使用示例数据');
          }
          h += '<div style="background:#ffffff;border:1px solid rgba(27,27,28,.10);border-radius:8px;overflow:hidden;margin-bottom:8px">' +
            '<iframe id="mvuPreviewFrame" style="width:100%;height:420px;border:0;background:transparent" sandbox="allow-scripts"></iframe>' +
            '</div>' +
            '<div class="modal-actions">' +
            '<button class="btn btn-ghost" id="mvuPreviewCloseBtn">关闭</button>' +
            '</div>' +
            '</div></div>';
          const tmp = E.doc.createElement('div');
          tmp.innerHTML = h;
          const modalEl = tmp.firstElementChild;
          E.doc.body.appendChild(modalEl);
          /* 注入 iframe 内容：在状态栏HTML前注入 mock API + 轻量级jquery/lodash子集 */
          const frame = E.doc.getElementById('mvuPreviewFrame');

          function loadFrame() {
            const mockScript = buildPreviewMockScript(statData);
            let fullDoc = statusBarHtml;
            /* ======【插入位置：将 mock 脚本放在 <head> 的最开始，保证 mock API 先于状态栏原有 script 执行 ======
               （相比插在 </head> 前，这样即使原状态栏用了 defer/module 也能拿到 $、_、getAllVariables） */
            const headStartMatch = fullDoc.match(/<head[^>]*>/i);
            if (headStartMatch) {
              /* 插入到 <head ...> 标签紧后面（紧跟 headStartMatch[0] 的后面）
                 同时把默认模板的 <style> 保留（否则 mock 脚本在 style 前也没关系，因为 script 是顺序执行的，style 仍会生效 */
              const idx = fullDoc.indexOf(headStartMatch[0]);
              fullDoc = fullDoc.substring(0, idx + headStartMatch[0].length) +
                '\n' + mockScript + '\n' +
                fullDoc.substring(idx + headStartMatch[0].length);
            } else if (fullDoc.indexOf('<body') >= 0) {
              fullDoc = fullDoc.replace(/<body/i, mockScript + '<body');
            } else {
              fullDoc = mockScript + fullDoc;
            }
            /* ✅ 修复：不要在最后把所有 </script> 替换成 <\\/script>！
               - </script> 作为 HTML 闭合标签是合法且必须的（脚本 tag 需要正常闭合）
               - 只有在 <script> 标签 *文本内容内部* 出现 </script> 才会截断
               - 已在 statDataJson 阶段单独转义：JSON.stringify(statData).replace(/<\/script/gi, '<\\/script')
               - 这里再次全量替换会把 </script> tag 本身变成非法的 \</script>，让浏览器无法解析，导致整页空白！ */
            frame.srcdoc = fullDoc;
          }
          loadFrame();
          /* 关闭逻辑 */
          modalEl.addEventListener('click', function(e) {
            if (e.target === modalEl) modalEl.remove();
          });
          E.doc.getElementById('mvuPreviewCloseBtn').addEventListener('click', function() {
            modalEl.remove();
          });
        };


        // ===== 前端界面沙箱预览（参考MVU状态栏预览：mock API + iframe 渲染）=====
        E.buildFrontendPreviewMockScript = function buildFrontendPreviewMockScript(sampleMessage) {
          const sampleJson = JSON.stringify(sampleMessage || '').replace(/<\/script/gi, '<\\/script');
          return '<script>\n' +
            '/* === 写卡器前端预览用 mock API（模拟酒馆运行时）=== */\n' +
            '(function() {\n' +
            '  var __feSampleMsg = ' + sampleJson + ';\n' +
            '  window.__FE_PREVIEW_MSG__ = __feSampleMsg;\n' +
            '  // getChatMessages / getCurrentMessageId 模拟（前端HTML模板依赖）\n' +
            '  window.getChatMessages = function() {\n' +
            '    return [{ role: "assistant", name: "", message: __feSampleMsg, is_system: false, is_user: false, extra: {} }];\n' +
            '  };\n' +
            '  window.getCurrentMessageId = function() { return "__preview__"; };\n' +
            '  window.getMessageId = function() { return "__preview__"; };\n' +
            '  // ★v221 修复：AI生成前端界面HTML常按知识文本写 MVU API 族（await waitGlobalInitialized(\'Mvu\') →\n' +
            '  //   await waitUntil(() => _.has(getVariables({type:\'message\'}), \'stat_data\')) → eventOn(...) → $(errorCatched(init))）\n' +
            '  //   预览沙箱无 MVU bundle 提供这些 API，缺定义会抛 ReferenceError 崩掉 init\n' +
            '  window.waitGlobalInitialized = function(name) { return Promise.resolve(); };\n' +
            '  window.waitUntil = function(fn, timeout) {\n' +
            '    return Promise.resolve().then(function() {\n' +
            '      if (typeof fn !== "function") return undefined;\n' +
            '      var r = fn();\n' +
            '      if (r && typeof r.then === "function") return r;\n' +
            '      return r;\n' +
            '    });\n' +
            '  };\n' +
            '  window.eventOn = function(evt, cb) {};\n' +
            '  window.errorCatched = function(fn) {\n' +
            '    return function() {\n' +
            '      try {\n' +
            '        var r = fn.apply(this, arguments);\n' +
            '        if (r && typeof r.catch === "function") r.catch(function(e) { console.warn("[前端预览] async error:", e && e.message); });\n' +
            '        return r;\n' +
            '      } catch(e) { console.warn("[前端预览] sync error:", e && e.message); }\n' +
            '    };\n' +
            '  };\n' +
            '  window.getVariables = function(opt) { return { stat_data: {} }; };\n' +
            '  window.getAllVariables = function() { return { stat_data: {} }; };\n' +
            '  window.Mvu = { events: { VARIABLE_INITIALIZED: "VARIABLE_INITIALIZED", VARIABLE_UPDATE_ENDED: "VARIABLE_UPDATE_ENDED" } };\n' +
            '  // triggerSlash 模拟（结构化面板 handleClick 依赖）\n' +
            '  window.triggerSlash = function(cmd) { console.log("[前端预览] triggerSlash:", cmd); };\n' +
            '  // $ mock（与MVU预览一致：$(fn) 立即执行 + $(sel) 迷你链式）\n' +
            '  function _feMiniJQ(sel) {\n' +
            '    if (typeof sel === "function") {\n' +
            '      try {\n' +
            '        if (document.readyState === "complete" || document.readyState === "interactive") { sel(); }\n' +
            '        else { document.addEventListener("DOMContentLoaded", sel); }\n' +
            '      } catch(e) { console.warn("[前端预览] $(fn):", e); }\n' +
            '      return { ready: function(fn) { try { fn(); } catch(e) {} return this; } };\n' +
            '    }\n' +
            '    var el = (typeof sel === "string") ? document.querySelector(sel) : sel;\n' +
            '    return {\n' +
            '      0: el, length: el ? 1 : 0,\n' +
            '      html: function(s) { if (el) el.innerHTML = (s == null ? (el.innerHTML || "") : String(s)); return this; },\n' +
            '      text: function(s) { if (el) el.textContent = s; return this; },\n' +
            '      addClass: function(c) { if (el) el.classList.add(c); return this; },\n' +
            '      removeClass: function(c) { if (el) el.classList.remove(c); return this; },\n' +
            '      ready: function(fn) { try { fn(); } catch(e) {} return this; },\n' +
            '      on: function(ev, fn) { if (el && el.addEventListener) { try { el.addEventListener(ev, fn); } catch(e) {} } return this; },\n' +
            '      off: function(ev, fn) { if (el && el.removeEventListener) { try { el.removeEventListener(ev, fn); } catch(e) {} } return this; },\n' +
            '      css: function() { return this; },\n' +
            '      attr: function(k, v) { if (el) { if (v === undefined) return el.getAttribute(k); try { el.setAttribute(k, v); } catch(e) {} } return this; },\n' +
            '      append: function(c) { if (el) { try { el.insertAdjacentHTML("beforeend", c); } catch(e) {} } return this; },\n' +
            '      prepend: function(c) { if (el) { try { el.insertAdjacentHTML("afterbegin", c); } catch(e) {} } return this; },\n' +
            '      find: function(s) { return _feMiniJQ(el ? el.querySelector(s) : null); },\n' +
            '      closest: function(s) { return _feMiniJQ(el && el.closest ? el.closest(s) : null); },\n' +
            '      parent: function() { return _feMiniJQ(el ? el.parentElement : null); },\n' +
            '      children: function() { return _feMiniJQ(el ? el.firstElementChild : null); },\n' +
            '      val: function(v) { if (el) { if (v === undefined) return el.value; el.value = v; } return this; },\n' +
            '      each: function(fn) { if (el) { try { fn.call(el, 0, el); } catch(e) {} } return this; },\n' +
            '      hide: function() { if (el) el.style.display = "none"; return this; },\n' +
            '      show: function() { if (el) el.style.display = ""; return this; },\n' +
            '      toggle: function() { if (el) el.style.display = (el.style.display === "none") ? "" : "none"; return this; },\n' +
            '      data: function(k, v) { if (el && el.dataset) { if (v === undefined) return el.dataset[k]; el.dataset[k] = v; } return this; }\n' +
            '    };\n' +
            '  }\n' +
            '  window.$ = window.jQuery = _feMiniJQ;\n' +
            '  window._ = { get: function(o,k,d){ if(o==null)return d; var ks=String(k).split("."); var c=o; for(var i=0;i<ks.length;i++){ if(c==null)return d; c=c[ks[i]]; } return c===undefined?d:c; }, has: function(o,k){ if(o==null)return false; var ks=String(k).split("."); var c=o; for(var i=0;i<ks.length;i++){ if(c==null||!Object.prototype.hasOwnProperty.call(c,ks[i]))return false; c=c[ks[i]]; } return true; } };\n' +
            '})();\n' +
            '</script>';
        };


        // 前端界面沙箱预览弹窗（正文美化 + 结构化数据面板逐一渲染）
        E.showFrontendPreview = function showFrontendPreview() {
          // 去重：若已存在预览模态框先移除
          const existingModal = E.doc.getElementById('fePreviewModal');
          if (existingModal) existingModal.remove();

          const feBList = E.getFrontendBeautifyRegexes();
          const feStList = E.getFrontendStructuredRegexes();
          const panels = [];
          // ⚠️多界面：全部正文美化逐一渲染（不同正文标签并存的多个界面）
          feBList.forEach(function(feB) {
            panels.push({
              kind: 'beautify',
              name: feB.scriptName || '[界面]正文美化',
              findRegex: feB.findRegex || '',
              html: String(feB.replaceString || '').replace(/^```\s*\n?/, '').replace(/\n?```$/, '')
            });
          });
          feStList.forEach(function(r) {
            panels.push({
              kind: 'structured',
              name: r.scriptName || '(未命名面板)',
              findRegex: r.findRegex || '',
              html: String(r.replaceString || '').replace(/^```\s*\n?/, '').replace(/\n?```$/, '')
            });
          });
          if (panels.length === 0) {
            showToast('还没有生成前端界面正则，先点「生成前端界面」', 'warning');
            return;
          }
          // 构建预览弹窗：顶部说明 + 每个面板一个 iframe 沙箱渲染
          let h = '<div class="modal" id="fePreviewModal">' +
            '<div class="modal-content" style="max-width:760px">' +
            '<h3 style="color:#a16207;margin-bottom:8px;font-size:1em">🎛️ 前端界面预览</h3>' +
            '<div style="font-size:.8em;color:var(--muted);margin-bottom:8px">示例数据渲染（正文美化=示例<story>正文；结构化=示例<标签名>数据）</div>';
          panels.forEach(function(p, i) {
            h += '<div style="margin-bottom:10px">' +
              '<div style="display:flex;align-items:center;gap:6px;font-size:.82em;color:var(--ink-soft);margin-bottom:4px"><span class="pv-tag ' + (p.kind === 'beautify' ? 'ok' : '') + '">' + (p.kind === 'beautify' ? '正文美化' : '数据面板') + '</span>' + escHtml(p.name) + ' <code>' + escHtml(String(p.findRegex).replace(/^\/|\/$/g, '')) + '</code></div>' +
              '<div style="background:#ffffff;border:1px solid rgba(27,27,28,.10);border-radius:8px;overflow:hidden">' +
              '<iframe class="fe-preview-frame" data-fe-panel="' + i + '" style="width:100%;height:380px;border:0;background:transparent" sandbox="allow-scripts"></iframe>' +
              '</div></div>';
          });
          h += '<div class="modal-actions">' +
            '<button class="btn btn-ghost" id="fePreviewCloseBtn">关闭</button>' +
            '</div>' +
            '</div></div>';
          const tmp = E.doc.createElement('div');
          tmp.innerHTML = h;
          const modalEl = tmp.firstElementChild;
          E.doc.body.appendChild(modalEl);

          // 注入 iframe 内容：在HTML前注入 mock API + 示例消息
          panels.forEach(function(p, i) {
            const frame = modalEl.querySelector('.fe-preview-frame[data-fe-panel="' + i + '"]');
            if (!frame) return;
            // 构造示例消息（按面板类型）
            let sampleMsg = '';
            if (p.kind === 'beautify') {
              // 用该界面自己的正文标签生成示例（多界面各自标签不同）
              const bm = String(p.findRegex || '').match(/<([a-zA-Z][\w-]*)>/);
              const bTag = bm && bm[1] ? bm[1] : 'story';
              sampleMsg = '<' + bTag + '>\n"（示例）你好，{{user}}。"\n\n（示例）窗外下起了雨，{{char}}望向远方。\n</' + bTag + '>';
            } else {
              const fm = String(p.findRegex || '').match(/<([a-zA-Z][\w-]*)>/);
              const tag = fm && fm[1] ? fm[1] : 'panel';
              sampleMsg = '<' + tag + '>\n[任务|主线剧情]\n[目标|击败魔王]\n[状态|进行中]\n</' + tag + '>';
            }
            let fullDoc = p.html;
            // HTML 鲁棒性包装（同MVU状态栏预览）
            if (!/<!doctype\s/i.test(fullDoc) && !/<html[\s>]/i.test(fullDoc)) {
              fullDoc = '<!doctype html>\n<html lang="zh-CN">\n<head>\n  <meta charset="UTF-8">\n  <title>' + escHtml(p.name) + '</title>\n</head>\n<body>\n' + fullDoc + '\n</body>\n</html>';
            } else if (/<html[\s>]/i.test(fullDoc) && !/<head[\s>]/i.test(fullDoc)) {
              fullDoc = fullDoc.replace(/<html([^>]*)>/i, '<html$1>\n<head></head>');
            }
            const mockScript = E.buildFrontendPreviewMockScript(sampleMsg);
            const headStartMatch = fullDoc.match(/<head[^>]*>/i);
            if (headStartMatch) {
              const idx = fullDoc.indexOf(headStartMatch[0]);
              fullDoc = fullDoc.substring(0, idx + headStartMatch[0].length) + '\n' + mockScript + '\n' + fullDoc.substring(idx + headStartMatch[0].length);
            } else if (fullDoc.indexOf('<body') >= 0) {
              fullDoc = fullDoc.replace(/<body/i, mockScript + '<body');
            } else {
              fullDoc = mockScript + fullDoc;
            }
            frame.srcdoc = fullDoc;
          });

          // 关闭逻辑
          modalEl.addEventListener('click', function(e) {
            if (e.target === modalEl) modalEl.remove();
          });
          E.doc.getElementById('fePreviewCloseBtn').addEventListener('click', function() {
            modalEl.remove();
          });
        };


        // ===== 权重可视化预览（规范4.4） =====
        E.showWeightVisual = function showWeightVisual() {
          const entries = (S.cardData.character_book || {}).entries || [];
          if (entries.length === 0) {
            showToast('还没有世界书条目，先和AI聊聊生成内容吧', 'warning');
            return;
          }
          let permToken = 0,
            trigToken = 0,
            totalToken = 0;
          entries.forEach(function(e) {
            const tk = countTokens(e.content || '');
            totalToken += tk;
            if (e.constant) permToken += tk;
            else trigToken += tk;
          });

          let h = '<div class="modal" id="wvModal">' +
            '<div class="modal-content">' +
            '<h3 style="color:#dd8629;margin-bottom:4px;font-size:1em">📊 权重可视化预览</h3>' +
            '<p style="font-size:.72em;color:#979da6;margin-bottom:8px">展示每个条目的权重等级、触发逻辑、Token占用（对齐ST注入权重层级）</p>' +
            '<div class="wv-summary">' +
            '<div class="wv-stat"><span class="wv-stat-val" style="color:#16803a">' + entries.length + '</span><span class="wv-stat-lbl">条目总数</span></div>' +
            '<div class="wv-stat"><span class="wv-stat-val" style="color:#c98b7a">' + permToken + '</span><span class="wv-stat-lbl">常驻Token</span></div>' +
            '<div class="wv-stat"><span class="wv-stat-val" style="color:#dd8629">' + trigToken + '</span><span class="wv-stat-lbl">触发Token</span></div>' +
            '<div class="wv-stat"><span class="wv-stat-val" style="color:#f59e0b">' + totalToken + '</span><span class="wv-stat-lbl">总Token</span></div>' +
            '</div>' +
            '<div class="wv-legend">';
          const legendItems = [{
              level: '最高',
              color: '#c98b7a',
              desc: 'post_history/铁则'
            },
            {
              level: '极高',
              color: '#c98b7a',
              desc: 'position=2/状态栏'
            },
            {
              level: '中高',
              color: '#f59e0b',
              desc: 'position=4 触发'
            },
            {
              level: '中',
              color: '#16803a',
              desc: '概率触发/动态'
            },
            {
              level: '低',
              color: '#979da6',
              desc: 'position=1 常驻'
            },
            {
              level: '极低',
              color: '#b3aa98',
              desc: 'position=0 常驻'
            }
          ];
          legendItems.forEach(function(l) {
            h += '<span class="wv-legend-item"><span class="wv-legend-dot" style="background:' + l.color + '"></span>' + l.level + '(' + l.desc + ')</span>';
          });
          h += '</div>' +
            '<div class="modal-body">';

          // 按分组展示
          const groupOrder = ['常驻体系', '触发体系', '动态系统', '自定义'];
          const groupColors = {
            '常驻体系': 'var(--sage, #16803a)',
            '触发体系': 'var(--amber, #a16207)',
            '动态系统': 'var(--amber, #f59e0b)',
            '自定义':   'var(--muted, #979da6)'
          };
          groupOrder.forEach(function(g) {
            const groupEntries = entries.filter(function(e) {
              const eg = getDisplayGroup(e);
              return eg === g;
            });
            if (groupEntries.length === 0) return;
            let groupTok = 0;
            groupEntries.forEach(function(e) {
              groupTok += countTokens(e.content || '');
            });
            h += '<div class="wv-group-header"><span style="color:' + (groupColors[g] || '#979da6') + '">' + g + '</span><span class="wv-group-count">' + groupEntries.length + '条 · ' + groupTok + 'T</span></div>';
            // 按权重排序（order越大权重越低，先展示高权重=order小）
            groupEntries.sort(function(a, b) {
              return (a.insertion_order || 100) - (b.insertion_order || 100);
            });
            groupEntries.forEach(function(e, idx) {
              const comment = e.comment || ('条目' + (idx + 1));
              const m = comment.match(/^<([^>]+)>/);
              const prefixKey = m ? m[1] : '';
              const wl = WEIGHT_LEVELS[prefixKey] || _inferWeightLevel(e);
              const tk = countTokens(e.content || '');
              const ext = e.extensions || {};
              const tmpl = getEntryTemplate(comment);
              const isConst = e.constant !== undefined ? e.constant : (tmpl ? tmpl.constant : false);
              const pos = ext.position !== undefined ? ext.position : (tmpl ? tmpl.position : 4);
              const depth = ext.depth !== undefined ? ext.depth : (tmpl ? tmpl.depth : 4);
              const sticky = ext.sticky || 0;
              const cd = ext.cooldown || 0;
              const pr = ext.prevent_recursion;
              const prob = ext.probability !== undefined ? ext.probability : 100;
              const sl = ext.selectiveLogic || 0;

              h += '<div class="wv-entry" style="border-left-color:' + wl.color + '">' +
                '<div class="wv-entry-header">' +
                '<span class="wv-entry-name" title="' + escHtml(comment) + '">' + escHtml(comment) + '</span>' +
                '<span class="wv-entry-level" style="background:' + (wl.bg || 'var(--w-level-mid-bg)') + ';color:' + wl.color + ';border:1px solid ' + (wl.border || 'var(--w-level-mid-border)') + '">' + wl.level + '</span>' +
                '<span class="wv-entry-token">' + tk + 'T</span>' +
                '</div>' +
                '<div class="wv-entry-meta">' +
                '<span class="wv-tag ' + (isConst ? 'const' : 'trig') + '">' + (isConst ? '常驻' : '触发') + '</span>' +
                '<span class="wv-tag">pos=' + pos + '</span>' +
                (!isConst ? '<span class="wv-tag">depth=' + depth + '</span>' : '') +
                (sticky ? '<span class="wv-tag dyn">sticky</span>' : '') +
                (cd ? '<span class="wv-tag warn">CD=' + cd + '</span>' : '') +
                (pr ? '<span class="wv-tag const">防递归</span>' : '') +
                (prob < 100 ? '<span class="wv-tag warn">' + prob + '%</span>' : '') +
                (sl ? '<span class="wv-tag trig">SL=' + sl + '</span>' : '') +
                '<span class="wv-tag" style="color:#b3aa98" title="' + escHtml(wl.desc) + '">' + escHtml(wl.desc) + '</span>' +
                '</div>' +
                '</div>';
            });
          });

          h += '</div>' +
            '<div class="modal-actions">' +
            '<button class="btn btn-ghost" id="wvCloseBtn">关闭</button>' +
            '</div>' +
            '</div></div>';
          const tmp = E.doc.createElement('div');
          tmp.innerHTML = h;
          const modalEl = tmp.firstElementChild;
          E.doc.body.appendChild(modalEl);
          modalEl.addEventListener('click', function(e) {
            if (e.target === modalEl) modalEl.remove();
          });
          E.doc.getElementById('wvCloseBtn').addEventListener('click', function() {
            modalEl.remove();
          });
        };


        // ===== 分组管理（规范4.4：分组自动适配） =====
        E.showGroupMgr = function showGroupMgr() {
          const entries = (S.cardData.character_book || {}).entries || [];
          if (entries.length === 0) {
            showToast('还没有世界书条目', 'warning');
            return;
          }
          const groups = {};
          entries.forEach(function(e) {
            const g = getDisplayGroup(e);
            if (!groups[g]) groups[g] = [];
            groups[g].push(e);
          });
          const groupColors = {
            '常驻体系': 'var(--sage, #16803a)',
            '触发体系': 'var(--amber, #a16207)',
            '动态系统': 'var(--amber, #f59e0b)',
            '自定义':   'var(--muted, #979da6)'
          };
          let h = '<div class="modal" id="groupModal">' +
            '<div class="modal-content">' +
            '<h3 style="color:#dd8629;margin-bottom:4px;font-size:1em">🗂️ 分组管理</h3>' +
            '<p style="font-size:.72em;color:#979da6;margin-bottom:8px">每个体系对应一个世界书分组，支持批量开关（对齐ST分组管理功能）</p>' +
            '<div class="group-mgr-list">';
          Object.keys(groups).forEach(function(g) {
            const gEntries = groups[g];
            let gTok = 0;
            gEntries.forEach(function(e) {
              gTok += countTokens(e.content || '');
            });
            const allEnabled = gEntries.every(function(e) {
              return e.enabled !== false;
            });
            h += '<div class="group-mgr-item">' +
              '<span class="gm-color" style="background:' + (groupColors[g] || '#979da6') + '"></span>' +
              '<span class="gm-name">' + escHtml(g) + '</span>' +
              '<span class="gm-count">' + gEntries.length + '条 · ' + gTok + 'T</span>' +
              '<button class="gm-toggle ' + (allEnabled ? 'on' : '') + '" data-group="' + escHtml(g) + '">' + (allEnabled ? '已启用' : '已禁用') + '</button>' +
              '</div>';
          });
          h += '</div>' +
            '<div class="modal-actions">' +
            '<button class="btn btn-ghost" id="groupCloseBtn">关闭</button>' +
            '<button class="btn btn-primary" id="groupReassignBtn">🔄 按前缀重新分组</button>' +
            '</div>' +
            '</div></div>';
          const tmp = E.doc.createElement('div');
          tmp.innerHTML = h;
          const modalEl = tmp.firstElementChild;
          E.doc.body.appendChild(modalEl);
          modalEl.addEventListener('click', function(e) {
            if (e.target === modalEl) modalEl.remove();
          });
          E.doc.getElementById('groupCloseBtn').addEventListener('click', function() {
            modalEl.remove();
          });
          const toggles = modalEl.querySelectorAll('.gm-toggle');
          for (let i = 0; i < toggles.length; i++) {
            toggles[i].addEventListener('click', function() {
              const g = this.getAttribute('data-group');
              const turnOn = !this.classList.contains('on');
              entries.forEach(function(e) {
                const eg = getDisplayGroup(e);
                if (eg === g) e.enabled = turnOn;
              });
              this.classList.toggle('on', turnOn);
              this.textContent = turnOn ? '已启用' : '已禁用';
              E.saveToStorage();
              E.renderPreview();
              showToast((turnOn ? '已启用' : '已禁用') + '分组：' + g, 'success');
            });
          }
          const reassignBtn = E.doc.getElementById('groupReassignBtn');
          if (reassignBtn) reassignBtn.addEventListener('click', function() {
            entries.forEach(function(e) {
              const tmpl = getEntryTemplate(e.comment || '');
              if (tmpl) {
                if (!e.extensions) e.extensions = {};
                e.extensions.group = tmpl.group;
              }
            });
            E.saveToStorage();
            modalEl.remove();
            E.showGroupMgr();
            showToast('已按条目前缀重新分配分组', 'success');
          });
        };
  E.maybeShowFrictionTip = function maybeShowFrictionTip() {
          try {
            if (typeof UserProfile === 'undefined' || UserProfile.isDisabled()) return;
            const patterns = UserProfile.detectFrictionPatterns();
            if (!patterns || !patterns.length) return;
            const now = Date.now();
            const p = patterns.find(function(x) {
              return !E._frictionTipsShown[x.pattern] ||
                     (now - E._frictionTipsShown[x.pattern]) > E.FRICTION_TIP_COOLDOWN_MS;
            });
            if (!p) return;
            E._frictionTipsShown[p.pattern] = now;
            showToast('💡 ' + p.hint, 'info', 6000);
            try { UserProfile.recordFriction('tip-shown', p.pattern, 0); } catch (_) {}
          } catch (e) { logWarn('maybeShowFrictionTip', e); }
        };
  E.exportWritingRulesMd = function exportWritingRulesMd() {
          try {
            const rules = UserProfile.getWritingRules();
            const catNames = { writing:'写作/描写', structure:'条目结构', fields:'字段风格', scale:'内容尺度', general:'通用' };
            const lines = [];
            const _avoid = rules.avoid || [], _prefer = rules.prefer || [];
            lines.push('---');
            lines.push('name: user-writing-prefs');
            lines.push('description: 用户个人写作偏好（由我的写卡器从历史反馈提炼）');
            lines.push('version: ' + new Date().toISOString().slice(0, 10));
            lines.push('rules_avoid: ' + _avoid.length);
            lines.push('rules_prefer: ' + _prefer.length);
            lines.push('---');
            lines.push('');
            lines.push('# 用户写作偏好规约');
            lines.push('');
            lines.push('> 由「我的写卡器」从历史反馈提炼，导出时间：' + new Date().toLocaleString());
            lines.push('> 可直接导入回写卡器（「我的习惯」→「导入md」），或作为 skill 文件分享。');
            lines.push('');
            lines.push('## 规则概览');
            lines.push('');
            lines.push('- avoid（避免）：共 ' + _avoid.length + ' 条');
            lines.push('- prefer（偏好）：共 ' + _prefer.length + ' 条');
            lines.push('');
            const _renderSection = function(arr, title) {
              if (!arr || !arr.length) return;
              lines.push('## ' + title);
              lines.push('');
              const byCat = {};
              arr.forEach(function(r) {
                const c = r.category || 'general';
                (byCat[c] = byCat[c] || []).push(r);
              });
              Object.keys(byCat).forEach(function(cat) {
                lines.push('### ' + (catNames[cat] || cat));
                lines.push('');
                byCat[cat].forEach(function(r) {
                  lines.push('- ' + r.text +
                    (r.evidence ? '  <!-- evidence:' + r.evidence.replace(/-->/g, '') + ' -->' : '') +
                    (r.hits > 1 ? '  <!-- hits:' + r.hits + ' -->' : ''));
                });
                lines.push('');
              });
            };
            _renderSection(_avoid, '避免（avoid）');
            _renderSection(_prefer, '偏好（prefer）');
            // 附：近期原始对照样本（用户校对规则是否失真）
            try {
              const p = UserProfile.getRaw();
              const recent = (p.feedback || []).filter(function(f) {
                return (f.entryPairs || []).some(function(pr) { return pr.before && pr.after; });
              }).slice(-5);
              if (recent.length) {
                lines.push('');
                lines.push('---');
                lines.push('');
                lines.push('## 附：近期原始对照样本（校对规则是否失真）');
                lines.push('');
                recent.forEach(function(f, i) {
                  const d = new Date(f.ts);
                  lines.push('### 样本 ' + (i + 1) + ' (' + d.toLocaleString() + ' · ' + f.kind + ')');
                  (f.entryPairs || []).slice(0, 3).forEach(function(pr) {
                    lines.push('- 条目 `' + (pr.name || '') + '` · ' + pr.action);
                    if (pr.before) lines.push('  - ✗ ' + String(pr.before).slice(0, 100).replace(/\n/g, ' / '));
                    if (pr.after) lines.push('  - ↩ ' + String(pr.after).slice(0, 100).replace(/\n/g, ' / '));
                    if (pr.acceptedContent) lines.push('  - ✓ ' + String(pr.acceptedContent).slice(0, 100).replace(/\n/g, ' / '));
                  });
                  lines.push('');
                });
              }
            } catch (_) {}
            const md = lines.join('\n');
            const filename = '写作偏好_' + new Date().toISOString().slice(0, 10) + '.md';
            const _res = E._exportTextFile(filename, md, 'text/markdown');
            if (_res.downloaded || _res.copied) {
              showToast('✅ 已导出写作偏好 md' + (_res.copied ? '（同时已复制到剪贴板）' : '') + '（可通过「导入md」回流）', 'success', 6000);
            } else {
              E._showExportFallbackModal(filename, md);
            }
          } catch (e) {
            showToast('导出失败：' + (e.message || e), 'error');
          }
        };


        // 从 md 导入写作规约
        E.importWritingRulesMd = function importWritingRulesMd(mdText) {
          if (!mdText) return { ok: false, msg: '空内容' };
          try {
            const lines = String(mdText).split(/\r?\n/);
            const avoid = [], prefer = [];
            let curCat = 'general', curSection = null;
            const catReverse = { '写作/描写':'writing', '条目结构':'structure', '字段风格':'fields', '内容尺度':'scale', '通用':'general' };
            lines.forEach(function(ln) {
              const t = ln.trim();
              if (!t) return;
              if (/^##\s+避免/.test(t)) { curSection = 'avoid'; curCat = 'general'; return; }
              if (/^##\s+偏好/.test(t)) { curSection = 'prefer'; curCat = 'general'; return; }
              if (/^##\s+规则概览/.test(t)) { curSection = null; return; }
              if (/^###\s+/.test(t)) {
                const name = t.replace(/^###\s+/, '').trim();
                curCat = catReverse[name] || 'general';
                return;
              }
              if (curSection && /^-\s+/.test(t)) {
                const evMatch = t.match(/<!--\s*evidence:(.*?)\s*-->/);
                const evidence = evMatch ? evMatch[1].trim() : '';
                const text = t.replace(/^-\s+/, '').replace(/<!--.*?-->/g, '').trim();
                if (text) {
                  const item = { text: text, category: curCat, hits: 1, lastSeen: Date.now(), evidence: evidence };
                  if (curSection === 'avoid') avoid.push(item); else prefer.push(item);
                }
              }
            });
            if (avoid.length === 0 && prefer.length === 0) return { ok: false, msg: '未解析到规则' };
            UserProfile.mergeWritingRules({ avoid: avoid, prefer: prefer, _fromUserImport: true });
            return { ok: true, avoidCount: avoid.length, preferCount: prefer.length };
          } catch (e) {
            return { ok: false, msg: e.message || String(e) };
          }
        };
  E.showUserProfilePanel = function showUserProfilePanel() {
          const s = UserProfile.summarize();
          const isOff = UserProfile.isDisabled();
          const fmt = function(v) { return v == null ? '—' : String(v); };
          const kv = function(k, v) {
            return '<div style="display:flex;justify-content:space-between;gap:14px;padding:5px 0;border-bottom:1px dashed var(--line-soft)">' +
              '<span style="color:var(--muted);flex-shrink:0">' + escHtml(k) + '</span>' +
              '<b style="text-align:right">' + escHtml(fmt(v)) + '</b></div>';
          };

          const c = s.counters;
          let h = '<div class="modal" id="upModal"><div class="modal-content" style="max-width:640px">' +
            '<div style="padding:14px 18px 0;display:flex;align-items:center;justify-content:space-between">' +
              '<h3 style="color:var(--accent-deep);margin:0;display:inline-flex;align-items:center;gap:7px;font-size:1em">' +
                svgIcon('chart', 17) + ' 我的写作习惯</h3>' +
              '<button class="icon-btn icon-btn-square" id="upCloseTop" style="margin:0">' + svgIcon('close', 15) + '</button>' +
            '</div>' +
            '<div style="padding:0 18px 12px;font-size:.76em;color:var(--muted)">纯本地统计，不上传；AI写卡时会参考这些偏好，但永远以你本轮的明确指令为准。</div>' +
            '<div class="modal-body" style="padding:0 18px">';

          // 计数概览
          h += '<div class="wv-summary" style="margin-bottom:12px">' +
            '<div class="wv-stat"><span class="wv-stat-val">' + (c.cardsSaved||0) + '</span><span class="wv-stat-lbl">完成卡</span></div>' +
            '<div class="wv-stat"><span class="wv-stat-val">' + (c.userMessages||0) + '</span><span class="wv-stat-lbl">对话</span></div>' +
            '<div class="wv-stat"><span class="wv-stat-val">' + ((c.entriesAdded||0)+(c.entriesUpdated||0)) + '</span><span class="wv-stat-lbl">条目操作</span></div>' +
            '<div class="wv-stat"><span class="wv-stat-val">' + ((c.revokes||0)+(c.edits||0)) + '</span><span class="wv-stat-lbl">撤回+编辑</span></div>' +
          '</div>';

          // 画像明细
          h += '<div class="pv-section" style="padding:10px 14px;margin-bottom:10px">' +
            kv('常写题材', s.topGenres.length ? s.topGenres.map(function(x){return x[0]+'×'+x[1];}).join('、') : '—') +
            kv('尺度倾向', s.scale) +
            kv('条目平均字数', s.avgLen ? s.avgLen + ' 字' : '—') +
            kv('常驻条目占比', s.constRate + '%') +
            kv('YAML 结构化率', s.yamlRate + '%') +
            kv('平均触发词数', s.avgKeys) +
            kv('常用条目前缀', s.topPrefixes.length ? s.topPrefixes.map(function(x){return x[0]+'×'+x[1];}).join('、') : '—') +
            kv('常用功能', s.topActions.length ? s.topActions.map(function(x){return x[0]+'×'+x[1];}).join('、') : '—') +
          '</div>';

          // 最近行为（包在 pv-section 内，复用 pv-entry 样式）
          if (s.recentEvents.length) {
            h += '<div class="pv-section" style="padding:8px 12px;margin-bottom:10px">' +
              '<details class="pv-entry" style="margin:0"><summary><span>最近行为</span>' +
              '<span class="sec-right">' + s.recentEvents.length + ' 条</span></summary>' +
              '<div class="pv-entry-body"><div class="pv-entry-content">' +
              s.recentEvents.slice(0, 15).map(function(e) {
                const d = new Date(e.ts);
                const t = d.toLocaleString('zh-CN', {hour12:false}).slice(5);
                return escHtml(t) + '  [' + escHtml(e.type) + '] ' + escHtml(e.brief || '');
              }).join('<br>') +
              '</div></div></details></div>';
          }

          // 近期困难（摩擦模式识别，1h 窗口）——用警示色左边条
          let _fp = [];
          try { _fp = UserProfile.detectFrictionPatterns(60 * 60 * 1000) || []; } catch (_) {}
          if (_fp.length) {
            h += '<div class="pv-section" style="padding:10px 12px;margin-bottom:10px;border-left:3px solid var(--terra, #d97706)">' +
              '<div style="font-weight:600;color:var(--terra-text);margin-bottom:6px;font-size:.88em">⚠️ 近期可能卡壳的地方</div>';
            _fp.forEach(function(p) {
              h += '<div style="padding:6px 0;border-bottom:1px dashed var(--line-soft)">' +
                '<div style="font-size:.82em;font-weight:600;color:var(--ink)">' + escHtml(p.title) +
                ' <span style="color:var(--muted);font-weight:400">(严重度 ' + p.severity + ')</span></div>' +
                '<div style="font-size:.76em;color:var(--ink-soft);margin-top:3px;line-height:1.5">' + escHtml(p.hint) + '</div>' +
              '</div>';
            });
            h += '</div>';
          }

          // 摩擦事件时间线（近 24h）
          let _frAll = [];
          try {
            const _now = Date.now();
            const _raw = (UserProfile.getRaw().frictions || []);
            _frAll = _raw.filter(function(f){ return _now - f.ts < 24*3600*1000; });
          } catch (_) {}
          if (_frAll.length) {
            h += '<div class="pv-section" style="padding:8px 12px;margin-bottom:10px">' +
              '<details class="pv-entry" style="margin:0"><summary><span>摩擦时间线（24h）</span>' +
              '<span class="sec-right">' + _frAll.length + ' 条</span></summary>' +
              '<div class="pv-entry-body"><div class="pv-entry-content">' +
              _frAll.slice(-30).reverse().map(function(f) {
                const d = new Date(f.ts);
                const t = d.toLocaleString('zh-CN',{hour12:false}).slice(5);
                return escHtml(t) + '  [' + escHtml(f.kind) + '] ' + escHtml(f.detail || '');
              }).join('<br>') +
              '</div></div></details></div>';
          }

          // 写作规约（AI 从反馈中提炼，可查看/删除）
          let _wr = { avoid: [], prefer: [] };
          try { _wr = UserProfile.getWritingRules(); } catch (_) {}
          if ((_wr.avoid && _wr.avoid.length) || (_wr.prefer && _wr.prefer.length)) {
            h += '<div class="pv-section" style="padding:10px 12px;margin-bottom:10px;border-left:3px solid var(--accent, #4176e6)">' +
              '<div style="font-weight:600;color:var(--accent-deep);margin-bottom:6px;font-size:.88em">🧠 写作规约（AI 从你的反馈中提炼，写卡时自动遵守）</div>';
            const _renderRules = function(arr, kind) {
              if (!arr || !arr.length) return '';
              let s = '';
              arr.forEach(function(r) {
                const esc = escHtml(r.text || '');
                const txtAttr = E.escAttr(r.text || '');
                s += '<div style="display:flex;align-items:flex-start;gap:8px;padding:5px 0;border-bottom:1px dashed var(--line-soft)">' +
                  '<span style="flex:1;font-size:.8em;color:var(--ink);line-height:1.5">' + esc +
                  (r.hits > 1 ? ' <span style="color:var(--muted);font-size:.85em">（×' + r.hits + '）</span>' : '') + '</span>' +
                  '<button type="button" class="pv-mini-btn" data-wr-del="' + kind + '" data-wr-text="' + txtAttr + '" title="删除该规则" style="flex-shrink:0;font-size:.7em;padding:3px 8px">删除</button>' +
                  '</div>';
              });
              return s;
            };
            if (_wr.avoid.length) {
              h += '<div style="font-size:.76em;color:var(--terra-text);font-weight:600;margin:6px 0 2px">✕ 讨厌的写法（avoid）</div>';
              h += _renderRules(_wr.avoid, 'avoid');
            }
            if (_wr.prefer.length) {
              h += '<div style="font-size:.76em;color:var(--sage-text);font-weight:600;margin:8px 0 2px">✓ 想要的写法（prefer）</div>';
              h += _renderRules(_wr.prefer, 'prefer');
            }
            h += '<div style="margin-top:8px;font-size:.72em;color:var(--muted)">规则会随你的反馈自动累积；90 天未命中的规则自动淘汰。</div>';
            h += '</div>';
          }

          // 原始反馈语料区（可审计）
          try {
            const _rawFB = (UserProfile.getRaw().feedback || []).slice(-20).reverse();
            if (_rawFB.length > 0) {
              h += '<div style="padding:8px 12px;margin-bottom:10px;border-left:3px solid var(--line-soft)">' +
                '<div style="font-weight:600;color:var(--accent-deep);margin-bottom:6px;font-size:.85em">📝 原始反馈语料（近20条）</div>';
              _rawFB.forEach(function(f) {
                const _d = new Date(f.ts);
                const _t = _d.toLocaleString('zh-CN', {hour12:false}).slice(5);
                const _kindMap = { revoke:'撤回', retry:'重试', edit:'编辑', 'user-rewrite':'用户重写',
                  'accepted':'接受', 'manual-delete':'手动删', 'manual-delete-batch':'批量删' };
                const _kind = _kindMap[f.kind] || f.kind;
                const _pairs = (f.entryPairs || []).slice(0, 1);
                h += '<div style="padding:5px 0;border-bottom:1px dashed var(--line-soft);font-size:.76em">';
                h += '<div style="color:var(--muted)">' + escHtml(_t) + ' · <b>' + escHtml(_kind) + '</b>' +
                     (f.analyzed ? ' <span style="color:var(--sage-text)">✓已分析</span>' : ' <span style="color:var(--amber-text)">⏳待分析</span>') + '</div>';
                if (_pairs.length > 0) {
                  const _pr = _pairs[0];
                  h += '<div style="margin-top:2px;color:var(--terra-text)">✗ ' + escHtml(String(_pr.before || '').slice(0, 80)) + '</div>';
                  h += '<div style="color:var(--sage-text)">✓ ' + escHtml(String(_pr.after || _pr.acceptedContent || '').slice(0, 80)) + '</div>';
                }
                h += '</div>';
              });
              h += '</div>';
            }
          } catch (_rawFBErr) { logWarn('upPanel.rawFeedback', _rawFBErr); }

          // skill 版本历史
          try {
            const _skillHistory = JSON.parse(localStorage.getItem('szxq_writing_skill_history_v1') || '[]');
            if (Array.isArray(_skillHistory) && _skillHistory.length > 0) {
              h += '<div style="padding:8px 12px;margin-bottom:10px;border-left:3px solid var(--line-soft)">' +
                '<div style="font-weight:600;color:var(--accent-deep);margin-bottom:6px;font-size:.85em">🗂️ skill 版本历史</div>';
              _skillHistory.slice().reverse().forEach(function(v, vi) {
                const _d = new Date(v.ts);
                const _t = _d.toLocaleString('zh-CN', {hour12:false}).slice(5);
                const _avoidN = ((v.rules && v.rules.avoid) || []).length;
                const _preferN = ((v.rules && v.rules.prefer) || []).length;
                h += '<div style="padding:3px 0;font-size:.76em;display:flex;align-items:center;gap:8px">' +
                  '<span style="color:var(--muted);flex-shrink:0">' + escHtml(_t) + '</span>' +
                  '<span style="flex:1">avoid ' + _avoidN + ' / prefer ' + _preferN + '</span>' +
                  '<button type="button" class="pv-mini-btn" data-wr-rollback="' + vi + '" style="font-size:.7em;padding:2px 8px">回滚</button>' +
                  '</div>';
              });
              h += '</div>';
            }
          } catch (_skillHistErr) { logWarn('upPanel.skillHistory', _skillHistErr); }

          h += '</div>' + // /modal-body
            '<div class="modal-actions" style="padding:0 18px 14px;flex-wrap:wrap;gap:6px">' +
              '<button class="btn btn-ghost" id="upToggleBtn">' + (isOff ? '🔔 开启记录' : '🔕 关闭记录') + '</button>' +
              '<button class="btn btn-ghost" id="upAnalyzeBtn" title="立即分析最近反馈，提炼写作规约">🧠 立即分析</button>' +
              '<button class="btn btn-ghost" id="upExportBtn">导出</button>' +
              '<button class="btn btn-ghost" id="upExportMdBtn" title="导出为可读 md 文件（可分享/可作 skill 用）">导出md</button>' +
              '<button class="btn btn-ghost" id="upImportMdBtn" title="从 md 文件导入写作规约（合并到现有规则）">导入md</button>' +
              '<button class="btn btn-ghost" id="upImportBtn">导入</button>' +
              '<button class="btn" id="upClearBtn" style="background:var(--terra-soft);color:var(--terra-text);border:1px solid transparent">清空</button>' +
              '<button class="btn btn-primary" id="upCloseBtn">关闭</button>' +
            '</div></div></div>';

          const tmp = E.doc.createElement('div');
          tmp.innerHTML = h;
          const modalEl = tmp.firstElementChild;
          E.doc.body.appendChild(modalEl);

          const close = function() { modalEl.remove(); };
          modalEl.addEventListener('click', function(e) { if (e.target === modalEl) close(); });
          E.doc.getElementById('upCloseBtn').addEventListener('click', close);
          const closeTop = E.doc.getElementById('upCloseTop');
          if (closeTop) closeTop.addEventListener('click', close);
          E.doc.getElementById('upToggleBtn').addEventListener('click', function() {
            UserProfile.setDisabled(!UserProfile.isDisabled());
            close(); E.showUserProfilePanel();
          });
          const upAnalyzeBtn = E.doc.getElementById('upAnalyzeBtn');
          if (upAnalyzeBtn) upAnalyzeBtn.addEventListener('click', function() {
            close();
            // ★ 修复 Bug3：用户手动分析传 'manual'，明确允许来源
            E.analyzeWritingPreferences(true, 'manual').catch(function(e) {
              showToast('分析失败：' + (e && e.message ? e.message : e), 'error');
            });
          });
          const upExportMdBtn = E.doc.getElementById('upExportMdBtn');
          if (upExportMdBtn) upExportMdBtn.addEventListener('click', function() { E.exportWritingRulesMd(); });
          const upImportMdBtn = E.doc.getElementById('upImportMdBtn');
          if (upImportMdBtn) upImportMdBtn.addEventListener('click', function() {
            const inp = E.doc.createElement('input');
            inp.type = 'file';
            inp.accept = '.md,.markdown,text/markdown,text/plain';
            inp.addEventListener('change', function() {
              const f = inp.files && inp.files[0];
              if (!f) return;
              const r = new FileReader();
              r.onload = function() {
                const res = E.importWritingRulesMd(r.result);
                if (res.ok) {
                  close();
                  E.showUserProfilePanel();
                  showToast('✅ 已导入 ' + res.avoidCount + ' 条 avoid + ' + res.preferCount + ' 条 prefer', 'success');
                } else {
                  showToast('导入失败：' + res.msg, 'error');
                }
              };
              r.readAsText(f);
            });
            inp.click();
          });
          E.doc.getElementById('upExportBtn').addEventListener('click', function() {
            try {
              const json = UserProfile.exportJson();
              const filename = '写作习惯_' + new Date().toISOString().slice(0, 10) + '.json';
              const _res = E._exportTextFile(filename, json, 'application/json');
              if (_res.downloaded || _res.copied) {
                showToast('✅ 已导出' + (_res.copied ? '（同时已复制到剪贴板）' : ''), 'success', 6000);
              } else {
                E._showExportFallbackModal(filename, json);
              }
            } catch (e) {
              showToast('导出失败：' + (e.message || e), 'error');
            }
          });
          E.doc.getElementById('upImportBtn').addEventListener('click', function() {
            const inp = E.doc.createElement('input');
            inp.type = 'file'; inp.accept = '.json';
            inp.addEventListener('change', function() {
              const f = inp.files && inp.files[0]; if (!f) return;
              const r = new FileReader();
              r.onload = function() {
                if (UserProfile.importJson(r.result)) { close(); E.showUserProfilePanel(); showToast('✅ 已导入', 'success'); }
                else showToast('导入失败：JSON 无效', 'error');
              };
              r.readAsText(f);
            });
            inp.click();
          });
          E.doc.getElementById('upClearBtn').addEventListener('click', async function() {
            if (!(await E.uiConfirm('确认清空全部习惯记录吗？此操作不可恢复。', {
              title: '清空习惯记录', okText: '清空', danger: true
            }))) return;
            UserProfile.clear(); close(); E.showUserProfilePanel(); showToast('已清空习惯记录', 'success');
          });
          // 删除单条写作规约（按文本匹配，同步 skill 文件）
          const wrDelBtns = modalEl.querySelectorAll('[data-wr-del]');
          for (let _wi = 0; _wi < wrDelBtns.length; _wi++) {
            wrDelBtns[_wi].addEventListener('click', async function() {
              const kind = this.getAttribute('data-wr-del');
              const text = this.getAttribute('data-wr-text');
              if (!kind || !text) return;
              // ★v313：删除确认文案说明"画像仍在注入"——避免用户以为删一条规则=对话完全不受习惯影响
              if (!(await E.uiConfirm('确认删除该规则吗？删除后 AI 不再遵守它。\n\n⚠️ 注意：这只是删除【写作规约】这一条；上方的「习惯画像」（题材/尺度/条目长度等由历史记录统计）仍会注入。如需让 AI 完全不参考你的习惯，请关闭右上角「我的习惯」总开关，或点「清空习惯记录」。', {
                title: '删除规则', okText: '删除', danger: true
              }))) return;
              let ok = false;
              try { ok = UserProfile.removeWritingRule(kind, text); } catch (_) {}
              close(); E.showUserProfilePanel();
              showToast(ok ? '已删除该规则（且已记入黑名单，不会再被自动提炼回来）' : '删除失败：未找到该规则', ok ? 'success' : 'warning');
            });
          }
          // skill 版本回滚
          const _rollbackBtns = modalEl.querySelectorAll('[data-wr-rollback]');
          for (let _rbi = 0; _rbi < _rollbackBtns.length; _rbi++) {
            _rollbackBtns[_rbi].addEventListener('click', async function() {
              const _vi = parseInt(this.getAttribute('data-wr-rollback'), 10);
              if (isNaN(_vi)) return;
              if (!(await E.uiConfirm('回滚到该版本？当前规则会被覆盖（当前规则会存为历史版本）。', {
                title: '回滚规则', okText: '回滚', danger: true
              }))) return;
              let _ok = false;
              try {
                const _hist = JSON.parse(localStorage.getItem('szxq_writing_skill_history_v1') || '[]');
                const _reverseIdx = _hist.length - 1 - _vi;
                const _target = _hist[_reverseIdx];
                if (_target && _target.rules) {
                  UserProfile.mergeWritingRules({
                    avoid: _target.rules.avoid || [],
                    prefer: _target.rules.prefer || [],
                    _fromUserImport: true,
                    _replace: true
                  });
                  _ok = true;
                }
              } catch (_rbErr) { logWarn('rollbackSkill', _rbErr); }
              close(); E.showUserProfilePanel();
              showToast(_ok ? '✅ 已回滚到该版本' : '⚠️ 回滚失败', _ok ? 'success' : 'warning');
            });
          }
        };

        // ★v194.4 ST对齐排序：复刻 SillyTavern world-info.js 的 sortWorldInfoEntries——
        //   主排序按模式分派，次排序恒为 order 降序，末排序恒为创建序升序（稳定，对应 ST 的 uid）。
        //   ST 默认 = Priority：常驻(constant) → 普通 → 禁用(disable)。
        //   依据：github.com/SillyTavern/SillyTavern release 分支 public/scripts/world-info.js
        //   （secondarySort = b.order - a.order; tertiarySort = a.uid - b.uid; 默认选项 value=0 Priority）
        E._stSortEntries = function _stSortEntries(arr, mode) {
          const idxArr = arr.map(function(e, i) { return { e: e, i: i }; });
          const _order = function(x) { const n = Number(x.e.order); return isFinite(n) ? n : 0; };
          const secondary = function(a, b) { return _order(b) - _order(a); };          // order 降序（ST 恒定）
          const tertiary = function(a, b) { return a.i - b.i; };                        // 创建序升序（ST uid）
          let primary;
          switch (mode) {
            case 'added': return arr.slice();                                           // 添加顺序（本工具原生，无次级排序）
            case 'title_asc': primary = function(a, b) { return String(a.e.comment || '').localeCompare(String(b.e.comment || ''), 'zh-CN'); }; break;
            case 'title_desc': primary = function(a, b) { return String(b.e.comment || '').localeCompare(String(a.e.comment || ''), 'zh-CN'); }; break;
            case 'tokens_asc': primary = function(a, b) { return String(a.e.content || '').length - String(b.e.content || '').length; }; break;
            case 'tokens_desc': primary = function(a, b) { return String(b.e.content || '').length - String(a.e.content || '').length; }; break;
            case 'order_asc': primary = function(a, b) { return _order(a) - _order(b); }; break;
            case 'order_desc': primary = function(a, b) { return _order(b) - _order(a); }; break;
            default:  // 'priority'（ST 默认）：常驻 → 普通 → 禁用（禁用判定兼容 MVU 系统条目的 _effectiveEntryEnabled）
              primary = function(a, b) {
                const _p = function(x) {
                  const dis = (x.e.enabled === false) || (_effectiveEntryEnabled(String(x.e.comment || ''), x.e) === false);
                  return dis ? 2 : (x.e.constant ? 0 : 1);
                };
                return _p(a) - _p(b);
              };
          }
          return idxArr.sort(function(a, b) { return primary(a, b) || secondary(a, b) || tertiary(a, b); }).map(function(x) { return x.e; });
        };
  E._pvPersistSectionCollapsed = function _pvPersistSectionCollapsed() {
          try { localStorage.setItem('szxq_pv_sec_collapsed_v1', JSON.stringify(E._pvSectionCollapsed)); } catch (_pErr) {}
        };
  E._pvSectionKey = function _pvSectionKey(container, secEl) {
          try {
            const lbl = secEl.querySelector('h3 .sec-left');
            const tabNow = (typeof window.__getActiveTab === 'function') ? window.__getActiveTab() : 'card';
            return String(tabNow) + '|' + (lbl ? lbl.textContent.replace(/\s+/g, ' ').trim() : 'sec');
          } catch (_kErr) { return 'sec'; }
        };
  E._pvRememberSectionCollapsed = function _pvRememberSectionCollapsed(secEl) {
          try {
            if (!secEl) return;
            E._pvSectionCollapsed[E._pvSectionKey(null, secEl)] = secEl.classList.contains('collapsed');
            E._pvPersistSectionCollapsed();
          } catch (_rErr) {}
        };

        // ★v3.1.25：所有 Tab 渲染后统一套用折叠态。
        //   ① 用户手动操作过（记忆 true/false）→ 严格恢复；
        //   ② 首次见到的长段落（世界观/开场白/长脚本等，正文文本 >400 字）→ 默认折叠，
        //      解决「右侧世界观和开场白每次都自动展开一大段」；短标题行保持展开。
        E._pvApplySectionCollapse = function _pvApplySectionCollapse(body) {
          if (!body) return;
          const _secs = body.querySelectorAll('.pv-section');
          for (let _pi = 0; _pi < _secs.length; _pi++) {
            const _se = _secs[_pi];
            const _key = E._pvSectionKey(body, _se);
            const _rec = E._pvSectionCollapsed[_key];
            if (_rec === true) { _se.classList.add('collapsed'); }
            else if (_rec === false) { _se.classList.remove('collapsed'); }
            else {
              const _c = _se.querySelector('.pv-content,.pv-entry-list,.pv-sub');
              const _len = _c ? String(_c.textContent || '').length : 0;
              if (_len > 400) {
                _se.classList.add('collapsed');
                E._pvSectionCollapsed[_key] = true;
                E._pvPersistSectionCollapsed();
              }
            }
          }
        };
  E._snapshotEntries = function _snapshotEntries() {
          const arr = (S.cardData.character_book && S.cardData.character_book.entries) || [];
          try {
            return arr.map(function(e) {
              return {
                comment: e.comment,
                content: e.content
              };
            });
          } catch (e) {
            logWarn('entrySnapshot', e);
            return [];
          }
        };
  E.flashPreviewChanges = function flashPreviewChanges(diff) {
          if (!diff) return;
          safeArr(diff.added).forEach(function(k) {
            E._pvFlash.add[String(k)] = 1;
          });
          safeArr(diff.updated).forEach(function(d) {
            if (d && d.comment != null) E._pvFlash.upd[String(d.comment)] = 1;
          });
          E._pvFlash.ts = Date.now();
          E._applyPreviewFlash(); // DOM 若已含目标节点（未触发重建）也能立即生效
        };
  E._applyPreviewFlash = function _applyPreviewFlash() {
          try {
            if (!E._pvFlash.ts || Date.now() - E._pvFlash.ts > 8000) {   // ★修复#19：5s→8s（动画3200ms+慢设备重排抖动余量）
              E._pvFlash = { add: {}, upd: {}, ts: 0 };
              return;
            }
            const body = E.doc.getElementById('previewBody');
            if (!body) return;
            const nodes = body.querySelectorAll('details.pv-entry[data-pv-comment]');
            for (let i = 0; i < nodes.length; i++) {
              const el = nodes[i];
              const key = el.getAttribute('data-pv-comment');
              const cls = E._pvFlash.add[key] ? 'pv-flash-add' : (E._pvFlash.upd[key] ? 'pv-flash-upd' : null);
              if (cls) {
                el.classList.remove('pv-flash-add', 'pv-flash-upd');
                // 强制重排以重启动画（同一节点可能被连续两次合并命中）
                void el.offsetWidth;
                el.classList.add(cls);
                setTimeout(function(node, c) {
                  node.classList.remove(c);
                }.bind(null, el, cls), 3200);
              }
            }
            E._pvFlash = { add: {}, upd: {}, ts: 0 };
          } catch (e) {
            logWarn('previewFlash', e);
          }
        };
  E.renderPreview = function renderPreview() {
          E.markDirty('preview');
        };
  E._renderPreviewImpl = function _renderPreviewImpl() {
          try { E.healHtmlFencesInCardData(); } catch (_hfPv) {}
          const body = E.doc.getElementById('previewBody');
          if (!body) return;
          // ★3.0.14 重建前记录：滚动位置（防搜索/翻页后跳动）+ 焦点是否在搜索框（防重渲染后丢焦点、也防乱抢焦点）
          const _pvKeepScrollTop = body.scrollTop;
          // 挂在 body 上供 bindPreviewInteractions 读取（跨函数）
          body.__pvKeepScrollTop = _pvKeepScrollTop;
          body.__pvSearchFocusedBefore = !!(E.doc.activeElement && E.doc.activeElement.classList && E.doc.activeElement.classList.contains('pv-f-search'));
          const _pvRestoreScroll = function() {
            body.__cwRenderTs = Date.now();   // 重建时间戳：toggle 自动滚动据此忽略"重建补发的 toggle"
            try { body.scrollTop = _pvKeepScrollTop; } catch (_e) {}
          };
          E.updateProgress();
          // ========== Tab 隔离：角色卡Tab 过滤 MVU 内容，MVU Tab 只显示 MVU 相关 ==========
          const __tab = (typeof window !== 'undefined' && typeof window.__getActiveTab === 'function') ? window.__getActiveTab() : (typeof E.activeTab !== 'undefined' ? E.activeTab : 'card');

          // 通用段落：完整显示内容（不再截断），支持折叠。icon 支持 emoji 字符串或 SVG 图标名
          // editKey(可选)：传入字段名时，内容区可双击编辑
          function sec(icon, title, content, rightInfo, editKey, editIndex) {
            const has = content && (typeof content === 'string' ? content.trim().length > 0 : true);
            const dot = has ? 'full' : 'empty';
            const editIdxAttr = (editKey && editIndex != null) ? ' data-edit-index="' + escHtml(String(editIndex)) + '"' : '';
            const editAttr = editKey ? ' data-edit-type="field" data-edit-key="' + escHtml(editKey) + '"' + editIdxAttr : '';
            const editCls = editKey ? ' pv-editable' : '';
            const editHint = editKey ? '<span class="pv-edit-hint" title="双击编辑">✏️</span>' : '';
            const inner = has ?
              '<div class="pv-content' + editCls + '"' + editAttr + '>' + escHtml(typeof content === 'string' ? content : '') + '</div>' :
              '<div class="pv-empty' + editCls + '"' + editAttr + '>待生成...</div>';
            const rightHtml = rightInfo ? '<span class="sec-right">' + rightInfo + '</span>' : '';
            // icon 为 SVG 图标名（无 emoji 字符）时渲染内联 SVG
            const iconHtml = (/^[a-zA-Z]+$/.test(icon)) ? svgIcon(icon, 14) : icon;
            return '<div class="pv-section"><h3><span class="sec-left"><span class="dot ' + dot + '"></span>' + iconHtml + ' ' + title + '</span>' + rightHtml + editHint + '<span class="pv-toggle" title="折叠/展开"></span></h3>' + inner + '</div>';
          }

          let h = '';

          if (__tab === 'mvu') {
            // ========== MVU Tab 预览：状态栏总览(顶置) + 8步进度 + 变量结构脚本 + 变量条目 + 状态栏HTML源码 + 关联角色卡 ==========
            const allEntries = (S.cardData.character_book && S.cardData.character_book.entries) || [];
            const mvuEntries = allEntries.filter(function(e) {
              return isMVUEntry(e.comment || '', e.content || '') ||
                     /<%_|<%#|<%=|getvar\s*\(\s*['"]stat_data\./.test(e.content || '');
            });
            const rxScripts = normalizeRegexScripts(S.cardData.extensions && S.cardData.extensions.regex_scripts);

            // ① 状态栏总览（顶置突出，含8步进度条 + 操作按钮）
            h += E.buildStatusBarPreviewSection();

            // ② MVU 8步进度详情（逐条展开说明）
            const _pvChk = checkMvu8Entries(S.cardData);
            const _pvD = _pvChk.done;
            const _pvSteps = [{
                has: _pvD[0],
                icon: 'code',
                name: '第1条 变量结构脚本',
                desc: 'zod 4 Schema + registerMvuSchema 注册（tavern_helper.scripts）'
              },
              {
                has: _pvD[1],
                icon: 'docVar',
                name: '第2条 [InitVar]初始变量',
                desc: 'YAML格式初始变量，依据第1条schema生成，enabled=false'
              },
              {
                has: _pvD[2],
                icon: 'list',
                name: '第3条 [mvu_update]更新规则',
                desc: '依据schema生成每变量路径的 type/range/format/check'
              },
              {
                has: _pvD[3],
                icon: 'list',
                name: '第4条 变量列表',
                desc: '固定内容：{{format_message_variable::stat_data}} 宏注入'
              },
              {
                has: _pvD[4],
                icon: 'list',
                name: '第5条 [mvu_update]输出格式',
                desc: '固定格式：<UpdateVariable>+<Analysis>+<JSONPatch>（5种操作）'
              },
              {
                has: _pvD[5],
                icon: 'list',
                name: '第6条 输出格式强调',
                desc: '固定内容原样输出强调，AI不输出<UpdateVariable>时启用'
              },
              {
                has: _pvD[6],
                icon: 'sliders',
                name: '第7条 <状态栏>占位提醒',
                desc: '提醒AI每条回复底部输出 <StatusPlaceHolderImpl/>'
              },
              {
                has: _pvChk.has8,
                icon: 'table',
                name: '第8条 状态栏HTML',
                desc: '正则6 [美化]MVU状态栏（markdownOnly=true，前7条完成后才生成）'
              }
            ];
            const _pvDoneCnt = _pvChk.doneCount + (_pvChk.has8 ? 1 : 0);
            h += '<div class="pv-section"><h3><span class="sec-left"><span class="dot ' + (_pvDoneCnt > 0 ? 'full' : 'empty') + '"></span>' + svgIcon('list', 14) + ' MVU 8步进度详情</span><span class="sec-right">' + _pvDoneCnt + '/8</span><span class="pv-toggle"></span></h3><div class="pv-sub">';
            _pvSteps.forEach(function(s) {
              const _tag = s.has ? '<span class="pv-tag ok">✓ 完成</span>' : '<span class="pv-tag off">待生成</span>';
              h += '<details class="pv-entry"><summary><span>' + svgIcon(s.icon, 12) + ' ' + s.name + '</span><span class="sec-right">' + _tag + '</span></summary><div class="pv-entry-body"><div class="pv-entry-content">' + s.desc + '</div></div></details>';
            });
            h += '</div></div>';

            // ③ 变量结构脚本 + MVU脚本（tavern_helper.scripts）
            const mvuScripts = (S.cardData.extensions && S.cardData.extensions.tavern_helper && S.cardData.extensions.tavern_helper.scripts) || [];
            if (mvuScripts.length > 0) {
              h += '<div class="pv-section"><h3><span class="sec-left"><span class="dot full"></span>' + svgIcon('code', 14) + ' 变量结构脚本</span><span class="sec-right">' + mvuScripts.length + '条</span><span class="pv-toggle"></span></h3><div class="pv-sub">';
              mvuScripts.forEach(function(s, idx) {
                const sName = s.name || ('脚本' + (idx + 1));
                const sTok = countTokens(s.content || '');
                const isSchema = (s.id === 'mvu-schema' || sName.indexOf('变量结构') >= 0 || (s.content || '').indexOf('mvu_zod') >= 0);
                const isBundle = (s.id === '961f366d-e403-45c2-8155-3d14ec86de53' || (s.content || '').indexOf('MagVarUpdate') >= 0 || (s.content || '').indexOf('bundle.js') >= 0);
                const isWTC = (s.id === 'wtc-lorebook-call' || (s.content || '').indexOf('LorebookToolCall') >= 0);
                const sTag = isSchema ? '<span class="pv-tag ok">变量结构</span>' : (isBundle ? '<span class="pv-tag">MVU本体</span>' : (isWTC ? '<span class="pv-tag">WTC</span>' : ''));
                const sDisabled = s.enabled === false ? '<span class="pv-tag off">禁用</span>' : '';
                h += '<details class="pv-entry"><summary><span>' + (idx + 1) + '. ' + escHtml(sName) + '</span><span class="sec-right">~' + sTok + 'T ' + sTag + sDisabled + '</span></summary>' +
                  '<div class="pv-entry-body"><div class="pv-entry-content">' + escHtml(s.content || '') + '</div></div></details>';
              });
              h += '</div></div>';
            } else {
              h += '<div class="pv-section"><h3><span class="sec-left"><span class="dot empty"></span>' + svgIcon('code', 14) + ' 变量结构脚本</span><span class="pv-toggle"></span></h3><div class="pv-empty">尚未生成脚本</div></div>';
            }

            // ④ MVU变量条目（世界书条目，过滤MVU相关；★v194.4 ST对齐排序 + Agent高亮）
            const _mvuShown = E._stSortEntries(mvuEntries, E._pvFilter.sort);
            h += '<div class="pv-section"><h3><span class="sec-left"><span class="dot ' + (mvuEntries.length > 0 ? 'full' : 'empty') + '"></span>' + svgIcon('book', 14) + ' MVU变量条目</span><span class="sec-right">' + mvuEntries.length + '条</span><span class="pv-toggle"></span></h3>';
            if (mvuEntries.length > 0) {
              h += '<div class="pv-entry-list">';
              _mvuShown.forEach(function(e, i) {
                // ★用户反馈"导出的角色卡和聊天气泡里的不一样"：预览显示 AI 原始 content，
                //   导出走规范化（剥 stat_data 根键/过滤 _/$ 字段）。此处统一为规范化显示，所见即所得。
                const _nv = normalizeMvuEntryContentForView(e.comment || '', e.content || '');
                const _dispContent = _nv.content != null ? _nv.content : '';
                const _isEmptyMvu = _nv.content == null && _nv.mvu;
                const eTok = countTokens(_dispContent);
                const disabledTag = _effectiveEntryEnabled(e.comment || '', e) === false ? '<span class="pv-tag off">禁用</span>' : '';
                const _isEjs = /<%_|<%#|<%=|getvar\s*\(\s*['"]stat_data\./.test(e.content || '');
                // ★修复 P2-16：预览区分 EJS 控制器 / EJS 阶段 / 普通 EJS
                const _isEjsStage = _isEjs && /_阶段\d+_/.test(e.comment || '');
                const _isEjsCtrl = _isEjs && /_阶段控制器$/.test(e.comment || '');
                const ejsTag = _isEjsCtrl ? '<span class="pv-tag ok">EJS控制器</span>'
                             : _isEjsStage ? '<span class="pv-tag">EJS阶段</span>'
                             : (_isEjs ? '<span class="pv-tag ok">EJS</span>' : '');
                const emptyTag = _isEmptyMvu ? '<span class="pv-tag off">导出时自动生成</span>' : '';
                // ★v194.4 Agent产物高亮（MVU Tab 同样生效）
                const _mHl = E.agentHighlight[String(e.comment || '')];
                const _mHlCls = _mHl === 'new' ? ' pv-agent-new' : (_mHl === 'mod' ? ' pv-agent-mod' : '');
                const _mHlTag = _mHl === 'new' ? '<span class="pv-tag hlnew">🆕Agent新增</span>' : (_mHl === 'mod' ? '<span class="pv-tag hlmod">✏️Agent修改</span>' : '');
                h += '<details class="pv-entry' + _mHlCls + '" data-pv-comment="' + escHtml(e.comment || ('MVU条目' + (i + 1))) + '"' + (E._pvExpanded[e.comment || ('MVU条目' + (i + 1))] ? ' open' : '') + '><summary><span>' + escHtml(e.comment || ('MVU条目' + (i + 1))) + '</span><span class="sec-right">~' + eTok + 'T ' + disabledTag + ejsTag + _mHlTag + emptyTag + '</span></summary>' +
                  '<div class="pv-entry-body"><div class="pv-entry-content">' + escHtml(_dispContent) + (_isEmptyMvu ? '<div class="pv-empty">（内容为空，导出角色卡时会自动生成默认内容）</div>' : '') + '</div></div></details>';
              });
              h += '</div>';
            } else {
              h += '<div class="pv-empty">尚未生成MVU变量条目，请在聊天中描述你想要的变量系统</div>';
            }
            h += '</div>';

            // ⑤ 状态栏HTML源码（正则脚本，含状态栏美化正则）
            if (rxScripts.length > 0) {
              h += '<div class="pv-section"><h3><span class="sec-left"><span class="dot full"></span>' + svgIcon('table', 14) + ' 正则脚本（可自由生成任意功能）</span><span class="sec-right">' + rxScripts.length + '条</span><span class="pv-toggle"></span></h3><div class="pv-sub">';
              rxScripts.forEach(function(r, idx) {
                const isStatusBar = (r.findRegex || '').indexOf('StatusPlaceHolder') >= 0;
                const flags = [];
                if (r.markdownOnly) flags.push('<span class="pv-tag">仅显示</span>');
                if (r.promptOnly) flags.push('<span class="pv-tag">仅提示词</span>');
                if (r.disabled) flags.push('<span class="pv-tag off">禁用</span>');
                if (isStatusBar) flags.push('<span class="pv-tag ok">美化状态栏</span>');
                // ★自由正则协议：展示更多功能字段（placement/runOnEdit/楼层范围），告别"只有美化"
                const _plcTxt = Array.isArray(r.placement) && r.placement.length ? r.placement.join(',') : (r.placement != null ? String(r.placement) : '');
                if (_plcTxt) flags.push('<span class="pv-tag">位置' + escHtml(_plcTxt) + '</span>');
                if (r.runOnEdit) flags.push('<span class="pv-tag">编辑时执行</span>');
                if (r.minDepth != null || r.maxDepth != null) {
                  flags.push('<span class="pv-tag">楼层' + (r.minDepth != null ? r.minDepth : '-') + '~' + (r.maxDepth != null ? r.maxDepth : '∞') + '</span>');
                }
                h += '<details class="pv-entry"><summary><span>' + (idx + 1) + '. ' + escHtml(r.scriptName || '正则脚本') + '</span><span class="sec-right">' + flags.join('') + '</span></summary>';
                h += '<div class="pv-entry-body">';
                h += '<div class="pv-code">查找：<code>' + escHtml(r.findRegex || '') + '</code></div>';
                const rep = r.replaceString || '';
                if (rep) {
                  const repDisplay = rep.length > 1200 ? rep.substring(0, 1200) + '\n…（共' + rep.length + '字符，已截断）' : rep;
                  h += '<div class="pv-code" style="margin-top:3px">替换：\n' + escHtml(repDisplay) + '</div>';
                }
                h += '</div></details>';
              });
              h += '</div></div>';
            } else {
              h += '<div class="pv-section"><h3><span class="sec-left"><span class="dot empty"></span>' + svgIcon('table', 14) + ' 正则脚本（可自由生成任意功能）</span><span class="pv-toggle"></span></h3><div class="pv-empty">尚未生成正则脚本——可在聊天中让 AI 生成任意功能正则（::: upsert regex:正则名）</div></div>';
            }

            // ⑥ 关联角色卡信息（只读，紧凑）
            h += '<div class="pv-section"><h3><span class="sec-left"><span class="dot ' + (S.cardData.name ? 'full' : 'empty') + '"></span>' + svgIcon('mask', 14) + ' 关联角色卡</span><span class="pv-toggle"></span></h3><div class="pv-content">' + escHtml(S.cardData.name || '(未命名)') + (S.cardData.description ? ' · 描述' + S.cardData.description.length + '字' : '') + '</div></div>';

            body.innerHTML = h;
          // ★v3.1.25：折叠态统一由 _pvApplySectionCollapse 处理（localStorage 记忆 + 长段落默认折叠，三个 Tab 共用）
          try { E._pvApplySectionCollapse(body); } catch (_pvColErr) { logWarn('pvCollapsed', _pvColErr); }
          _pvRestoreScroll();
            _pvRestoreScroll();
            E.bindPreviewInteractions();
            return;
          }

          if (__tab === 'frontend') {
            // ========== 前端界面统一预览：[界面]正文美化 + 结构化数据面板 + 世界书条目 + 界面总览 ==========
            const _feB = E.getFrontendBeautifyRegex();
            const _feBList = E.getFrontendBeautifyRegexes();
            const _feStRx = E.getFrontendStructuredRegexes();
            const _feWi = (S.cardData.character_book && S.cardData.character_book.entries || []).filter(function(e) {
              return (e.comment || '').indexOf('[前端数据面板]') >= 0 || (e.comment || '').indexOf('[前端正文美化]') >= 0;
            });
            const _feTotal = _feBList.length + _feStRx.length;

            // ① 界面总览（参考MVU状态栏总览：状态dot + 按钮）
            const _feDotCls = _feTotal > 0 ? 'full' : 'empty';
            const _feRight = _feTotal > 0 ? (_feBList.length > 0 ? '正文美化×' + _feBList.length + ' · ' : '') + _feStRx.length + '个面板' : '未生成';
            let feOverview = '<div class="pv-section"><h3><span class="sec-left"><span class="dot ' + _feDotCls + '"></span>' + svgIcon('layers', 14) + ' 前端界面总览</span><span class="sec-right">' + _feRight + '</span><span class="pv-toggle"></span></h3><div class="pv-sub">';
            _feBList.forEach(function(_feOne) {
              feOverview += '<div style="margin:2px 0"><span class="pv-tag ok">正文美化</span>' + escHtml(_feOne.scriptName || '[界面]正文美化') + ' <code>' + escHtml(String(_feOne.findRegex || '').replace(/^\/|\/$/g, '')) + '</code></div>';
            });
            if (_feStRx.length > 0) {
              feOverview += '<div style="margin:2px 0"><span class="pv-tag ok">数据面板 ×' + _feStRx.length + '</span><code>' + escHtml(_feStRx.map(function(r, i) {
                return (i + 1) + '.' + (r.scriptName || '(未命名)');
              }).join(' ')) + '</code></div>';
            }
            feOverview += '<div style="margin:2px 0"><span class="pv-tag">规范世界书条目 ×' + _feWi.length + '</span></div>';
            feOverview += '<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px">';
            if (_feTotal > 0) {
              feOverview += '<button class="pv-mini-btn" data-pv-action="preview-frontend">' + svgIcon('eye', 13) + ' 预览界面</button>';
              feOverview += '<button class="pv-mini-btn" data-pv-action="reset-frontend">' + svgIcon('trash', 13) + ' 清除界面正则</button>';
            }
            feOverview += '</div></div></div>';
            h += feOverview;

            // ② [界面]正文美化 正则状态（多界面全部展示）
            if (_feBList.length > 0) {
              _feBList.forEach(function(_feOne, _feIdx) {
                h += '<div class="pv-section"><h3><span class="sec-left"><span class="dot full"></span>' + svgIcon('layers', 14) + ' ' + escHtml(_feOne.scriptName || '[界面]正文美化') + (_feBList.length > 1 ? '（' + (_feIdx + 1) + '/' + _feBList.length + '）' : '') + '</span><span class="pv-toggle"></span></h3><div class="pv-content">' + escHtml('名称: ' + (_feOne.scriptName || '') + '\n查找: ' + (_feOne.findRegex || '')) + '</div></div>';
                const feHtmlCode = String(_feOne.replaceString || '').replace(/^```\s*\n?/, '').replace(/\n?```$/, '');
                h += '<div class="pv-section"><h3><span class="sec-left"><span class="dot full"></span>' + svgIcon('code', 14) + ' ' + escHtml((_feOne.scriptName || '界面') + ' HTML源码（正则替换内容）') + '</span><span class="pv-toggle"></span></h3><div class="pv-content">' + escHtml(feHtmlCode.slice(0, 2000)) + (feHtmlCode.length > 2000 ? '\n…（截断显示，完整见对话记录）' : '') + '</div></div>';
              });
              h += '<div class="pv-section"><h3><span class="sec-left"><span class="dot full"></span>' + svgIcon('eye', 14) + ' 输出配置</span><span class="pv-toggle"></span></h3><div class="pv-content">AI输出 · 在编辑时运行 · 仅格式显示（placement=[2] / markdownOnly=true / promptOnly=false / runOnEdit=true）</div></div>';
            } else {
              h += '<div class="pv-section"><h3><span class="sec-left"><span class="dot empty"></span>' + svgIcon('layers', 14) + ' [界面]正文美化</span><span class="pv-toggle"></span></h3><div class="pv-empty">尚未生成正文美化正则，点「生成前端界面」并描述想要的正文渲染效果</div></div>';
            }

            // ③ 结构化数据面板列表 + HTML源码
            if (_feStRx.length > 0) {
              h += '<div class="pv-section"><h3><span class="sec-left"><span class="dot full"></span>' + svgIcon('table', 14) + ' 结构化数据面板（' + _feStRx.length + '个）</span><span class="pv-toggle"></span></h3><div class="pv-content">' + escHtml(_feStRx.map(function(r, i) {
                return (i + 1) + '. ' + (r.scriptName || '(未命名)') + '  ← ' + String(r.findRegex || '').replace(/^\/|\/$/g, '');
              }).join('\n')) + '</div></div>';
              _feStRx.forEach(function(r, i) {
                const _stHtmlCode = String(r.replaceString || '').replace(/^```\s*\n?/, '').replace(/\n?```$/, '');
                h += '<div class="pv-section"><h3><span class="sec-left"><span class="dot full"></span>' + svgIcon('code', 14) + ' ' + escHtml('面板' + (i + 1) + ' HTML源码') + '</span><span class="pv-toggle"></span></h3><div class="pv-content">' + escHtml(_stHtmlCode.slice(0, 1500)) + (_stHtmlCode.length > 1500 ? '\n…（截断显示，完整见对话记录）' : '') + '</div></div>';
              });
            } else {
              h += '<div class="pv-section"><h3><span class="sec-left"><span class="dot empty"></span>' + svgIcon('table', 14) + ' 结构化数据面板</span><span class="pv-toggle"></span></h3><div class="pv-empty">尚未生成面板，点「生成前端界面」并描述想展示的数据（状态栏/论坛/任务面板等）</div></div>';
            }

            // ④ 规范AI输出的世界书条目
            if (_feWi.length > 0) {
              h += '<div class="pv-section"><h3><span class="sec-left"><span class="dot full"></span>' + svgIcon('book', 14) + ' 规范AI输出的世界书条目（' + _feWi.length + '条）</span><span class="pv-toggle"></span></h3><div class="pv-content">' + escHtml(_feWi.map(function(e, i) {
                return (i + 1) + '. [' + (e.name || e.comment || '条目') + '] 触发词: ' + ((e.keys || []).join('、') || '无') + '\n' + String(e.content || '').slice(0, 300) + (String(e.content || '').length > 300 ? '\n…' : '');
              }).join('\n\n')) + '</div></div>';
            } else {
              h += '<div class="pv-section"><h3><span class="sec-left"><span class="dot empty"></span>' + svgIcon('book', 14) + ' 规范AI输出的世界书条目</span><span class="pv-toggle"></span></h3><div class="pv-empty">尚未生成，生成界面时自动创建</div></div>';
            }

            // ⑤ 关联角色卡信息（只读，紧凑）
            h += '<div class="pv-section"><h3><span class="sec-left"><span class="dot ' + (S.cardData.name ? 'full' : 'empty') + '"></span>' + svgIcon('mask', 14) + ' 关联角色卡</span><span class="pv-toggle"></span></h3><div class="pv-content">' + escHtml(S.cardData.name || '(未命名)') + (S.cardData.description ? ' · 描述' + S.cardData.description.length + '字' : '') + '</div></div>';
            body.innerHTML = h;
          try { E._pvApplySectionCollapse(body); } catch (_pvColErr) { logWarn('pvCollapsed', _pvColErr); }
          _pvRestoreScroll();
            _pvRestoreScroll();
            E.bindPreviewInteractions();
            return;
          }

          // ========== 角色卡 Tab 预览：过滤掉 MVU 内容 ==========

          h += sec('globe', '世界名称', S.cardData.name, '', 'name');
          h += sec('scroll', '世界观描述', S.cardData.description, S.cardData.description ? (S.cardData.description.length + '字') : '', 'description');
          h += sec('sparkle', '性格总结', S.cardData.personality, S.cardData.personality ? (S.cardData.personality.length + '字') : '', 'personality');
          h += sec('target', '场景', S.cardData.scenario, S.cardData.scenario ? (S.cardData.scenario.length + '字') : '', 'scenario');

          // 世界书条目状态（独立 pv-section，角色卡Tab：不含MVU条目）
          const mp = E.getModuleProgress();
          const modLabels = {
            total: {
              ic: 'book',
              txt: '条目'
            },
            constant: {
              ic: 'lock',
              txt: '常驻'
            },
            triggered: {
              ic: 'bolt',
              txt: '触发'
            },
            grouped: {
              ic: 'layers',
              txt: '分组'
            },
            has_key: {
              ic: 'key',
              txt: '触发词'
            },
            has_content: {
              ic: 'document',
              txt: '内容'
            }
          };
          let modDone = 0,
            modTotal = Object.keys(modLabels).length;
          let modH = '<div class="module-progress">';
          Object.keys(modLabels).forEach(function(k) {
            const cls = mp[k] ? 'done' : 'todo';
            if (mp[k]) modDone++;
            modH += '<div class="module-item ' + cls + '" data-mod="' + k + '" title="' + modLabels[k].txt + '">' + svgIcon(modLabels[k].ic, 11) + ' ' + modLabels[k].txt + '</div>';
          });
          modH += '</div>';
          h += '<div class="pv-section"><h3><span class="sec-left"><span class="dot ' + (modDone > 0 ? 'full' : 'empty') + '"></span>' + svgIcon('layers', 14) + ' 世界书条目状态</span><span class="sec-right">' + modDone + '/' + modTotal + ' 达标</span><span class="pv-toggle" title="折叠/展开"></span></h3>' + modH + '</div>';

          const allEntries = (S.cardData.character_book && S.cardData.character_book.entries) || [];
          // 角色卡Tab：过滤掉 MVU 条目
          const entries = allEntries.filter(function(e) {
            return !isMVUEntry(e.comment || '', e.content || '');
          });
          const bookName = (S.cardData.name ? S.cardData.name + ' · 世界设定集' : '世界设定集');
          let bookTokCount = 0;
          entries.forEach(function(e) {
            bookTokCount += countTokens(e.content || '');
          });

          // 世界书条目：搜索/筛选 + 批量操作工具条，每个条目独立折叠（默认折叠）
          if (entries.length > 0) {
            // —— 收集分组（e.extensions.group）——
            const groupSet = {};
            entries.forEach(function(e) {
              const g = (e.extensions && e.extensions.group) || '';
              if (g) groupSet[g] = 1;
            });
            const groupNames = Object.keys(groupSet).sort();
            const optSel = function(v) {
              return E._pvFilter.group === v ? ' selected' : '';
            };
            const kindSel = function(v) {
              return E._pvFilter.kind === v ? ' selected' : '';
            };
            const sortSel = function(v) {
              return E._pvFilter.sort === v ? ' selected' : '';
            };
            // —— 工具条 ——
            let barH = '<div class="pv-filter-bar">';
            barH += '<input type="search" class="pv-f-search" placeholder="搜索条目名 / 内容…" value="' + escHtml(E._pvFilter.q) + '" aria-label="搜索世界书条目">';
            barH += '<select class="pv-f-kind" aria-label="按启用方式筛选"><option value="all"' + kindSel('all') + '>全部</option><option value="constant"' + kindSel('constant') + '>常驻</option><option value="triggered"' + kindSel('triggered') + '>关键词触发</option><option value="off"' + kindSel('off') + '>已禁用</option></select>';
            barH += '<select class="pv-f-group" aria-label="按分组筛选"' + (groupNames.length ? '' : ' disabled') + '><option value="">全部分组</option>';
            groupNames.forEach(function(g) {
              barH += '<option value="' + escHtml(g) + '"' + optSel(g) + '>' + escHtml(g) + '</option>';
            });
            barH += '</select>';
            // ★v194.4 ST对齐排序下拉（默认=ST默认的Priority；次级恒Order降序+创建序，见 _stSortEntries）
            barH += '<select class="pv-f-sort" aria-label="条目排序（对齐SillyTavern世界书）" title="排序对齐 SillyTavern 世界书：默认优先级=常驻→触发→禁用；同级按 Order 降序、再按创建序（同ST的uid）">' +
              '<option value="priority"' + sortSel('priority') + '>ST优先级</option>' +
              '<option value="added"' + sortSel('added') + '>添加顺序</option>' +
              '<option value="title_asc"' + sortSel('title_asc') + '>标题A-Z</option>' +
              '<option value="title_desc"' + sortSel('title_desc') + '>标题Z-A</option>' +
              '<option value="tokens_desc"' + sortSel('tokens_desc') + '>Token↘</option>' +
              '<option value="tokens_asc"' + sortSel('tokens_asc') + '>Token↗</option>' +
              '<option value="order_desc"' + sortSel('order_desc') + '>Order↘</option>' +
              '<option value="order_asc"' + sortSel('order_asc') + '>Order↗</option>' +
              '</select>';
            barH += '<button type="button" class="pv-f-batch' + (E._pvFilter.batch ? ' on' : '') + '" data-pv-batch-toggle title="进入批量选择模式，可批量启用/禁用/删除/改分组">' + (E._pvFilter.batch ? '退出批量' : '批量操作') + '</button>';
            // ★v194.4 Agent产物高亮清除按钮（仅当有高亮时显示）
            const _hlCount = Object.keys(E.agentHighlight).length;
            if (_hlCount > 0) {
              barH += '<button type="button" class="pv-f-clearhl" data-pv-clear-hl title="清除Agent产物高亮标记">🤖高亮×' + _hlCount + ' ✕</button>';
            }
            barH += '</div>';
            // —— 批量操作条 ——
            if (E._pvFilter.batch) {
              const selCount = Object.keys(E._pvFilter.selected).length;
              barH += '<div class="pv-batch-bar">';
              barH += '<label class="pv-batch-all"><input type="checkbox" data-pv-check-all' + (selCount > 0 ? ' checked' : '') + '> 全选当前结果</label>';
              barH += '<button type="button" data-pv-batch-act="enable">启用</button>';
              barH += '<button type="button" data-pv-batch-act="disable">禁用</button>';
              barH += '<select data-pv-batch-group aria-label="批量修改分组"><option value="">改分组…</option><option value="__none__">（移出分组）</option>';
              groupNames.forEach(function(g) {
                barH += '<option value="' + escHtml(g) + '">' + escHtml(g) + '</option>';
              });
              barH += '</select>';
              barH += '<button type="button" class="danger" data-pv-batch-act="delete">删除</button>';
              barH += '<span class="pv-batch-count">已选 <b data-pv-sel-count>' + selCount + '</b> 条</span>';
              barH += '</div>';
            }
            // —— 过滤 ——
            const fq = E._pvFilter.q.trim().toLowerCase();
            const fk = E._pvFilter.kind;
            const fg = E._pvFilter.group;
            const shown = entries.filter(function(e) {
              if (fk === 'constant' && !e.constant) return false;
              if (fk === 'triggered' && (e.constant || e.enabled === false)) return false;
              if (fk === 'off' && e.enabled !== false) return false;
              const g = (e.extensions && e.extensions.group) || '';
              if (fg && g !== fg) return false;
              if (fq) {
                const hay = ((e.comment || '') + '\n' + (e.content || '')).toLowerCase();
                if (hay.indexOf(fq) < 0) return false;
              }
              return true;
            });
            // ★v194.4 ST对齐排序：过滤结果按当前排序模式排列（默认 ST Priority；见 _stSortEntries）
            const shownSorted = E._stSortEntries(shown, E._pvFilter.sort);
            // ★3.0.14 分页：每页 10/25/50/100/500/1000 条可选，顶部+底部各一条分页器
            const _pgTotal = shownSorted.length;
            const _pgSize = E._PV_PAGE_SIZES.indexOf(Number(E._pvFilter.size)) >= 0 ? Number(E._pvFilter.size) : 50;
            const _pgPages = Math.max(1, Math.ceil(_pgTotal / _pgSize));
            if (!(E._pvFilter.page >= 1 && E._pvFilter.page <= _pgPages)) E._pvFilter.page = 1;
            const _pgStart = (E._pvFilter.page - 1) * _pgSize;
            const pageItems = shownSorted.slice(_pgStart, _pgStart + _pgSize);
            const _pgShowPager = entries.length > 10;
            const pagerH = function() {
              if (!_pgShowPager) return '';
              let s = '<div class="pv-pager">';
              s += '<span class="pv-pager-info">第 <b>' + E._pvFilter.page + '</b>/' + _pgPages + ' 页 · 共 ' + _pgTotal + ' 条</span>';
              s += '<label class="pv-pager-size">每页 <select data-pv-page-size aria-label="每页显示条数">';
              E._PV_PAGE_SIZES.forEach(function(n) {
                s += '<option value="' + n + '"' + (n === _pgSize ? ' selected' : '') + '>' + n + '</option>';
              });
              s += '</select> 条</label>';
              s += '<button type="button" data-pv-page-prev' + (E._pvFilter.page <= 1 ? ' disabled' : '') + '>‹ 上一页</button>';
              s += '<button type="button" data-pv-page-next' + (E._pvFilter.page >= _pgPages ? ' disabled' : '') + '>下一页 ›</button>';
              s += '<label class="pv-pager-goto">跳至 <input type="number" inputmode="numeric" min="1" max="' + _pgPages + '" value="' + E._pvFilter.page + '" data-pv-page-goto aria-label="跳转页码"> 页</label>';
              s += '</div>';
              return s;
            };
            let eH = barH + pagerH() + '<div class="pv-entry-list">';
            if (!shownSorted.length) {
              eH += '<div class="pv-empty">没有匹配的条目</div>';
            }
            for (let i = 0; i < pageItems.length; i++) {
              const e = pageItems[i];
              const label = e.comment || ('条目' + (_pgStart + i + 1));
              // ★用户反馈"导出的角色卡和聊天气泡里的不一样"：MVU 条目统一规范化显示（与导出一致）
              const _nv = normalizeMvuEntryContentForView(e.comment || '', e.content || '');
              const _dispContent = _nv.content != null ? _nv.content : (e.content || '');
              const _isEmptyMvu = _nv.content == null && _nv.mvu;
              const eTok = countTokens(_dispContent);
              const constTag = e.constant ? '<span class="pv-tag ok">常驻</span>' : '<span class="pv-tag">触发</span>';
              // ★3.1.64：position/depth 统一读 extensions 优先（卡内条目多存在 extensions，顶层常为空）
              const _posVal = (e.extensions && e.extensions.position != null) ? e.extensions.position : (e.position == null ? null : e.position);
              const _depVal = (e.extensions && e.extensions.depth != null) ? e.extensions.depth : (e.depth == null ? null : e.depth);
              const posTag = '<span class="pv-tag" title="ST 插入位置 position：P- 表示未显式设置，按默认位置注入；0=角色定义前 1=角色定义后 2/3=作者注 4=@深度 5/6=示例 7=输出口">P' + (_posVal == null ? '-' : _posVal) + '</span>';
              // ★3.1.64：深度只在 P4(@D) 生效——非 P4 不显示，避免"每条都挂个 D4"的误解
              const depTag = (_posVal === 4 && _depVal != null) ? '<span class="pv-tag" title="注入深度 @D（仅位置 P4 生效）：0=插在最后一条消息之后（离生成点最近、影响最强）；1=最后一条之前；2-3=近期场景；4=默认；5-8=远期伏笔。同深度同身份的条目会合并成一条消息">@D' + _depVal + '</span>' : '';
              const disabledTag = _effectiveEntryEnabled(e.comment || '', e) === false ? '<span class="pv-tag off">禁用</span>' : '';
              const grp = (e.extensions && e.extensions.group) || '';
              const grpTag = grp ? '<span class="pv-tag grp">' + escHtml(grp) + '</span>' : '';
              const checkBox = E._pvFilter.batch ?
                ('<input type="checkbox" class="pv-batch-check" data-pv-check-comment="' + escHtml(label) + '" title="选择该条目"' + (E._pvFilter.selected[label] ? ' checked' : '') + '>') : '';
              // ★v194.4 Agent产物高亮：🆕新增（绿边）/✏️修改（黄边），来自本次 Agent 循环的 diff
              const _hlKind = E.agentHighlight[label];
              const hlCls = _hlKind === 'new' ? ' pv-agent-new' : (_hlKind === 'mod' ? ' pv-agent-mod' : '');
              const hlTag = _hlKind === 'new' ? '<span class="pv-tag hlnew">🆕Agent新增</span>' : (_hlKind === 'mod' ? '<span class="pv-tag hlmod">✏️Agent修改</span>' : '');
              eH += '<details class="pv-entry pv-entry-wb' + (E._pvFilter.selected[label] ? ' selected' : '') + hlCls + '" data-pv-comment="' + escHtml(label) + '"' + (E._pvExpanded[label] ? ' open' : '') + '><summary>' +
                checkBox +
                '<span class="pv-entry-summary-main" title="' + escHtml(label) + '">' + escHtml(label) + '</span>' +
                '<span class="pv-entry-summary-tags">' +
                '<span class="sec-right" style="margin-right:0">~' + eTok + 'T ' + constTag + posTag + depTag + grpTag + disabledTag + hlTag + (_isEmptyMvu ? '<span class="pv-tag off">导出自动生成</span>' : '') + '</span>' +
                '<button type="button" class="pv-entry-del" data-pv-entry-del data-entry-comment="' + escHtml(label) + '" title="删除该条目" aria-label="删除该条目">' + svgIcon('close', 13) + '</button>' +
                '</span>' +
                '</summary>' +
                '<div class="pv-entry-body"><div class="pv-entry-content pv-editable" data-edit-type="entry" data-edit-index="' + allEntries.indexOf(e) + '">' + escHtml(_dispContent) + (_isEmptyMvu ? '<div class="pv-empty">（内容为空，导出角色卡时会自动生成默认内容）</div>' : '') + '</div></div></details>';
            }
            eH += '</div>' + pagerH();
            const countTxt = shown.length === entries.length ?
              (entries.length + '条 · ~' + bookTokCount + 'T') :
              ('匹配 ' + shown.length + '/' + entries.length + '条 · ~' + bookTokCount + 'T');
            h += '<div class="pv-section"><h3><span class="sec-left"><span class="dot full"></span>' + svgIcon('book', 14) + ' <span class="pv-book-name">' + escHtml(bookName) + '</span></span><span class="sec-right">' + countTxt + '</span><span class="pv-toggle" title="折叠/展开"></span></h3>' + eH + '</div>';
          } else {
            h += '<div class="pv-section"><h3><span class="sec-left"><span class="dot empty"></span>' + svgIcon('book', 14) + ' <span class="pv-book-name">' + escHtml(bookName) + '</span></span><span class="pv-toggle"></span></h3><div class="pv-empty">待生成...</div></div>';
          }

          h += sec('film', '开场白', S.cardData.first_mes, S.cardData.first_mes ? (S.cardData.first_mes.length + '字') : '', 'first_mes');
          h += sec('chat', '对话示例', S.cardData.mes_example, S.cardData.mes_example ? (S.cardData.mes_example.length + '字') : '', 'mes_example');
          // 身份定位（自动提取：personality+description 前 50 字）
          let autoIdExtract = '';
          if (S.cardData.personality || S.cardData.description) {
            const rawId = (S.cardData.personality ? (S.cardData.personality + ' ') : '') + (S.cardData.description || '');
            autoIdExtract = rawId.substring(0, 50) + (rawId.length > 50 ? '...' : '');
          }
          const idLen = autoIdExtract.length;
          h += sec('bolt', '身份定位（自动提取）', autoIdExtract || '(从 personality/description 自动生成，无需手动写 system_prompt)', idLen > 0 ? ('~' + idLen + '字 · 自动提取') : '');
          // 多开局机制：模板结构 = first_mes(开场白1) + alternate_greetings(开场白2/3以此类推)
          const altGreetings = Array.isArray(S.cardData.alternate_greetings) ? S.cardData.alternate_greetings : [];
          const altGreetCount = altGreetings.filter(function(g) {
            return typeof g === 'string' && g.trim().length > 0;
          }).length;
          const hasFirstMes = !!(S.cardData.first_mes && S.cardData.first_mes.trim().length > 0);
          const multiDesc = '开场白1(first_mes): ' + (hasFirstMes ? '✅' : '未生成') + ' | 备选开场白(alternate_greetings): ' + altGreetCount + ' 条';
          const multiContent = (hasFirstMes && altGreetCount >= 1) ?
            ('已配置多开局：' + multiDesc) :
            '尚未配置多开局。开场白1用 first_mes，开场白2/3以此类推用 alternate_greetings（::: set alternate_greetings，多条用---分割）。';
          const multiRight = ((hasFirstMes && altGreetCount >= 1) ? '✅ ' : '⚠️ ') + (hasFirstMes ? '1开场' : '0') + '+' + altGreetCount + '备选';
          // ★3.1.28（Andy 反馈：预览栏备用开场白无法查看和手动编辑）：逐条渲染为可双击编辑的预览段，
          //   索引与 cardData.alternate_greetings 真实下标对齐（空字符串项也保留位置，避免保存错位）。
          if (altGreetings.length > 0) {
            altGreetings.forEach(function(g, gi) {
              const gv = (typeof g === 'string') ? g : '';
              h += sec('refreshCycle', '备用开场白 ' + (gi + 2) + '（alternate_greetings[' + gi + ']）', gv, gv.length + '字', 'alternate_greetings', gi);
            });
          } else {
            h += sec('refreshCycle', '备用开场白（alternate_greetings）', '尚未配置备用开场白。开场白2/3以此类推，可用「::: set alternate_greetings」生成，或点下方按钮手动新增。', '0 条');
          }
          h += '<div class="pv-alt-add" style="margin:2px 0 10px"><button class="pv-mini-btn" data-pv-action="add-alt-greeting">' + svgIcon('plus', 13) + ' 新增备用开场白</button></div>';

          h += sec('edit', '创作者备注', S.cardData.creator_notes, '', 'creator_notes');

          // ===== Agent模式：MVU状态栏总览（进度 + 预览/操作按钮，复用MVU总览区块）=====
          try {
            const _pvMvuEntries = (S.cardData.character_book && S.cardData.character_book.entries) || [];
            const _pvHasMvu = _pvMvuEntries.some(function(e) {
              return isMVUEntry(e.comment || '', e.content || '');
            });
            if (_pvHasMvu) {
              h += E.buildStatusBarPreviewSection();
            } else {
              h += '<div class="pv-section"><h3><span class="sec-left"><span class="dot empty"></span>' + svgIcon('sliders', 14) + ' MVU变量系统</span><span class="sec-right">0/8</span><span class="pv-toggle"></span></h3><div class="pv-empty">尚未配置——在对话中提出变量/状态栏需求即可生成</div></div>';
            }
          } catch (_pvMvuErr) {
            logWarn('pvMvu', _pvMvuErr);
          }

          // ===== Agent模式：前端界面总览（正文美化 + 数据面板状态，复用前端总览样式）=====
          try {
            const _feB = E.getFrontendBeautifyRegex();
            const _feStRx = E.getFrontendStructuredRegexes();
            const _feTotal = (_feB ? 1 : 0) + _feStRx.length;
            const _feDotCls = _feTotal > 0 ? 'full' : 'empty';
            const _feRight = _feTotal > 0 ? ((_feB ? '正文美化 · ' : '') + _feStRx.length + '个面板') : '未生成';
            let _feOv = '<div class="pv-section"><h3><span class="sec-left"><span class="dot ' + _feDotCls + '"></span>' + svgIcon('layers', 14) + ' 前端界面</span><span class="sec-right">' + _feRight + '</span><span class="pv-toggle"></span></h3><div class="pv-sub">';
            if (_feB) {
              _feOv += '<div style="margin:2px 0"><span class="pv-tag ok">正文美化</span><code>' + escHtml(String(_feB.findRegex || '').replace(/^\/|\/$/g, '')) + '</code></div>';
            }
            if (_feStRx.length > 0) {
              _feOv += '<div style="margin:2px 0"><span class="pv-tag ok">数据面板 ×' + _feStRx.length + '</span><code>' + escHtml(_feStRx.map(function(r, i) {
                return (i + 1) + '.' + (r.scriptName || '(未命名)');
              }).join(' ')) + '</code></div>';
            }
            if (_feTotal > 0) {
              _feOv += '<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px">';
              _feOv += '<button class="pv-mini-btn" data-pv-action="preview-frontend">' + svgIcon('eye', 13) + ' 预览界面</button>';
              _feOv += '<button class="pv-mini-btn" data-pv-action="reset-frontend">' + svgIcon('trash', 13) + ' 清除界面正则</button>';
              _feOv += '</div>';
            }
            _feOv += '</div></div>';
            h += _feOv;
          } catch (_pvFeErr) {
            logWarn('pvFe', _pvFeErr);
          }

          // ===== 脚本（tavern_helper.scripts）：变量结构/MVU/WTC等，可折叠显示 =====
          const cardScripts = (S.cardData.extensions && S.cardData.extensions.tavern_helper && S.cardData.extensions.tavern_helper.scripts) || [];
          if (cardScripts.length > 0) {
            h += '<div class="pv-section"><h3><span class="sec-left"><span class="dot full"></span>' + svgIcon('code', 14) + ' 脚本</span><span class="sec-right">' + cardScripts.length + '条</span><span class="pv-toggle"></span></h3><div class="pv-sub">';
            cardScripts.forEach(function(s, idx) {
              const sName = s.name || ('脚本' + (idx + 1));
              const sTok = countTokens(s.content || '');
              const isSchema = (s.id === 'mvu-schema' || sName.indexOf('变量结构') >= 0 || (s.content || '').indexOf('mvu_zod') >= 0);
              const isBundle = (s.id === '961f366d-e403-45c2-8155-3d14ec86de53' || (s.content || '').indexOf('MagVarUpdate') >= 0);
              const isWTC = (s.id === 'wtc-lorebook-call' || (s.content || '').indexOf('LorebookToolCall') >= 0);
              const sTag = isSchema ? '<span class="pv-tag ok">变量结构</span>' : (isBundle ? '<span class="pv-tag">MVU本体</span>' : (isWTC ? '<span class="pv-tag">WTC</span>' : ''));
              const sDisabled = s.enabled === false ? '<span class="pv-tag off">禁用</span>' : '';
              h += '<details class="pv-entry"><summary><span>' + (idx + 1) + '. ' + escHtml(sName) + '</span><span class="sec-right">~' + sTok + 'T ' + sTag + sDisabled + '</span></summary>' +
                '<div class="pv-entry-body"><div class="pv-entry-content">' + escHtml(s.content || '') + '</div></div></details>';
            });
            h += '</div></div>';
          }

          // ===== 正则脚本：可折叠显示（含任意功能正则，标注 placement/运行参数）=====
          const cardRxScripts = normalizeRegexScripts(S.cardData.extensions && S.cardData.extensions.regex_scripts);
          if (cardRxScripts.length > 0) {
            h += '<div class="pv-section"><h3><span class="sec-left"><span class="dot full"></span>' + svgIcon('table', 14) + ' 正则脚本（可自由生成任意功能）</span><span class="sec-right">' + cardRxScripts.length + '条</span><span class="pv-toggle"></span></h3><div class="pv-sub">';
            cardRxScripts.forEach(function(r, idx) {
              const flags = [];
              if (r.markdownOnly) flags.push('<span class="pv-tag">仅显示</span>');
              if (r.promptOnly) flags.push('<span class="pv-tag">仅提示词</span>');
              if (r.disabled) flags.push('<span class="pv-tag off">禁用</span>');
              const _plcTxt = Array.isArray(r.placement) && r.placement.length ? r.placement.join(',') : (r.placement != null ? String(r.placement) : '');
              if (_plcTxt) flags.push('<span class="pv-tag">位置' + escHtml(_plcTxt) + '</span>');
              if (r.runOnEdit) flags.push('<span class="pv-tag">编辑时执行</span>');
              if (r.minDepth != null || r.maxDepth != null) {
                flags.push('<span class="pv-tag">楼层' + (r.minDepth != null ? r.minDepth : '-') + '~' + (r.maxDepth != null ? r.maxDepth : '∞') + '</span>');
              }
              h += '<details class="pv-entry"><summary><span>' + (idx + 1) + '. ' + escHtml(r.scriptName || '正则脚本') + '</span><span class="sec-right">' + flags.join('') + '</span></summary>';
              h += '<div class="pv-entry-body">';
              h += '<div class="pv-code">查找：<code>' + escHtml(r.findRegex || '') + '</code></div>';
              const rep = r.replaceString || '';
              if (rep) {
                const repDisplay = rep.length > 1200 ? rep.substring(0, 1200) + '\n…（共' + rep.length + '字符，已截断）' : rep;
                h += '<div class="pv-code" style="margin-top:3px">替换：\n' + escHtml(repDisplay) + '</div>';
              }
              h += '</div></details>';
            });
            h += '</div></div>';
          }

          // ★ 第11轮：整卡全空时，预览顶部插入引导横幅（取代纯空白/占位堆砌）
          try {
            const _pAllEntries = (S.cardData.character_book && S.cardData.character_book.entries) || [];
            const _pReScr = normalizeRegexScripts((S.cardData.extensions && S.cardData.extensions.regex_scripts) || []);
            // ★v221 修复：脚本实际存放在 extensions.tavern_helper.scripts（旧版误读 extensions.scripts，
            //   导致已有脚本时空态"卡片还是空的"横幅仍误判弹出）；与上方脚本分区读取口径保持一致。
            const _pScr = (S.cardData.extensions && S.cardData.extensions.tavern_helper && S.cardData.extensions.tavern_helper.scripts) || [];
            const _pHasBody = !!(S.cardData.name && S.cardData.name.trim()) || !!(S.cardData.description && S.cardData.description.trim()) ||
              _pAllEntries.length > 0 || _pReScr.length > 0 || _pScr.length > 0;
            if (!_pHasBody) {
              h = '<div class="pv-empty-banner">' +
                '<div class="peb-icon">' + svgIcon('sparkle', 22) + '</div>' +
                '<strong>卡片还是空的</strong>' +
                '<span>在聊天里描述你的想法：世界观 / 角色设定 / 世界书条目 / 开场白，<br>或 MVU 变量系统、状态栏、前端界面——Agent 会帮你从零搭起。</span>' +
                '<button class="peb-btn" data-peb="card">' + svgIcon('book', 14) + ' 开始写角色卡</button>' +
                '</div>' + h;
            }
          } catch (_pebErr) { logWarn('pvEmptyBanner', _pebErr); }

          body.innerHTML = h;
          // ★v3.1.25：角色卡 Tab（世界观/开场白等）同样套用折叠记忆与长段落默认折叠
          try { E._pvApplySectionCollapse(body); } catch (_pvColErr) { logWarn('pvCollapsed', _pvColErr); }
          _pvRestoreScroll();
          // 绑定折叠/按钮事件（每次重渲染后重新绑定）
          E.bindPreviewInteractions();
          // 合并 diff 闪光（DOM 重建后消费本次变更记录）
          E._applyPreviewFlash();
        };
}

export async function run(E) {


        // ===== 用户习惯画像面板（工作区菜单 → 我的习惯）=====
        // 纯本地统计：展示题材/尺度/条目长度习惯/操作频次；可开关/导出/导入/清空

        // ---- 摩擦主动提示：同模式 30min 内只提示一次，用轻量 toast 不打断 ----
        E._frictionTipsShown = {};
  E.FRICTION_TIP_COOLDOWN_MS = 30 * 60 * 1000;


        // ===== 预览渲染 =====
        /* 迭代1·H6：旧 _renderPreviewTimer 已由调度器的 _previewTimer 取代，不再声明独立防抖变量 */

        // ===== 合并 diff 预览高亮 =====
        // 合并前记录 entries 快照，合并后由 computeEntryDiff 得到差异，
        // 在 _renderPreviewImpl 重建 DOM 后给对应条目打 3.2s 闪光 class（新增=绿，更新=琥珀）。
        // 删除的条目已不在 DOM，仅计入 toast 文案。
        E._pvFlash = {
          add: {},
          upd: {},
          ts: 0
        };

        // ===== 世界书条目搜索/筛选/批量操作状态（预览面板重建后仍保留）=====
        // kind: all=全部 / constant=常驻 / triggered=关键词触发 / off=已禁用；group 取 e.extensions.group
        // sort: 排序模式（对齐 SillyTavern 世界书排序）——默认 priority
        E._pvFilter = {
          q: '',
          kind: 'all',
          group: '',
          batch: false,
          selected: {},
          sort: 'priority',
          page: 1,       // ★3.0.14 预览世界书分页（几百/几千条时不再无限下滑）
          size: 50
        };

        // 迭代1·M1：预览面板世界书条目展开态（按 comment 键控，重建后仍生效）
        E._pvExpanded = {};

        // ★v3.1.12：预览段落（tabs 分隔）折叠态持久化——重建后仍是用户上次的样子，
        //   不再"一对话就把开场白/世界观这些长段落重新展开"
        E._pvSectionCollapsed = window.__cwPvSectionCollapsed = window.__cwPvSectionCollapsed || {};

        // ★v3.1.25：折叠态持久化到 localStorage（刷新/重开扩展后仍记住用户手动展开/折叠）
        try {
          const _pvSaved = JSON.parse(localStorage.getItem('szxq_pv_sec_collapsed_v1') || '{}');
          if (_pvSaved && typeof _pvSaved === 'object') {
            Object.keys(_pvSaved).forEach(function(_k) {
              if (E._pvSectionCollapsed[_k] === undefined) E._pvSectionCollapsed[_k] = !!_pvSaved[_k];
            });
          }
        } catch (_pvLoadErr) {}
  E._pvSearchHadFocus = false;
  E._pvSearchTimer = 0;
     // ★3.0.14 搜索防抖（每敲一个字整块重渲染会丢滚动位置、打断输入法）
        E._PV_PAGE_SIZES = [10, 25, 50, 100, 500, 1000];
}
