import { validateCardData } from '../../core/errors.js';
import { WRITER_DEBUG } from '../../core/meta.js';
import { S } from '../../core/state.js';
import { logWarn, showToast } from '../../core/toast.js';
import { checkMvu8Entries } from '../../edit/exec.js';
import { _cwMountGlobal } from '../../harness/render.js';
import { generateMvuSchemaScript } from '../../mvu/initvar.js';
import { extractCharNames, generateMvuStatusBarHtml } from '../../mvu/statusbar.js';
import { UserProfile, buildExportCard } from '../../profile/user-profile.js';
import { escHtml } from '../../render/preview.js';
import { _tavern } from '../../st/tavern-core.js';
import { _tavernWriteCustomRegexes, _tavernWriteFrontendRegexes, _tavernWriteRegexScripts } from '../../st/tavern-regex.js';
import { _tavernWriteMvuRuntime, _tavernWriteMvuSchema, _tavernWriteScript } from '../../st/tavern-scripts.js';
import { _cwDeleteSameNameCharacter, _cwOpenCharacterInTavern, _tavernBindWorldbookToChar, _tavernSwitchToCharacter, _tavernWriteWorldbook, normalizeMvuEntryContentForView } from '../../st/tavern-worldbook.js';
import { _tavernCreateOrGet, _tavernWriteCharacterData, _tavernWriteFirstMes } from '../../st/tavern-write.js';
import { svgIcon } from '../icons.js';
import { _cwHintOutside, closeModal } from '../modal.js';
import { EJS_PLUGIN_SCRIPT, EJS_PLUGIN_SCRIPT_ID, _hasEjsContent, ensureEjsPluginScriptInCardData } from '../../worldbook/fixed-scripts.js';
import { isMVUEntry } from '../../worldbook/keys.js';
import { normalizeRegexScripts } from '../../worldbook/regex.js';
export function defs(E) {


        // 状态栏预览区块：展示生成状态 + 已收集模块 + 预览/重置按钮
        E.buildStatusBarPreviewSection = function buildStatusBarPreviewSection() {
          const entries = (S.cardData.character_book || {}).entries || [];
          const hasMVU = entries.some(function(e) {
            return isMVUEntry(e.comment || '', e.content || '');
          });
          const rxScripts = normalizeRegexScripts(S.cardData.extensions && S.cardData.extensions.regex_scripts);
          let statusBarRegex = null;
          for (let i = 0; i < rxScripts.length; i++) {
            const r = rxScripts[i];
            if ((r.findRegex || '').indexOf('StatusPlaceHolder') >= 0 && r.markdownOnly && !r.promptOnly) {
              statusBarRegex = r;
              break;
            }
          }
          const hasStatusBar = !!statusBarRegex;
          const mvuChk = checkMvu8Entries(S.cardData);
          const _d = mvuChk.done;

          const dotCls = hasStatusBar ? 'full' : 'empty';
          const right = hasStatusBar ? '已生成' : (mvuChk.all7Done ? '待生成' : (hasMVU ? mvuChk.doneCount + '/7' : '未启用'));
          let sH = '<div class="pv-sub">';

          // ===== 8步进度可视化条（紧凑方块，绿=完成/灰=待办）=====
          const _stepNames = ['①zod变量结构', '②[InitVar]初始变量', '③[mvu_update]更新规则', '④变量列表', '⑤[mvu_update]输出格式', '⑥输出格式强调', '⑦<状态栏>占位提醒', '⑧状态栏HTML(正则6)'];
          const _stepStates = [_d[0], _d[1], _d[2], _d[3], _d[4], _d[5], _d[6], mvuChk.has8];
          const _stepShort = ['1', '2', '3', '4', '5', '6', '7', '栏'];
          sH += '<div style="display:flex;gap:5px;flex-wrap:wrap;margin:5px 0 10px 0">';
          for (let si = 0; si < 8; si++) {
            const _done = _stepStates[si];
            const _cls = _done ? 'sb-step ok' : 'sb-step todo';
            const _ic = _done ? svgIcon('checkCircle', 11) : svgIcon('circle', 11);
            sH += '<span class="' + _cls + '" title="' + _stepNames[si] + '">' + _ic + _stepShort[si] + '</span>';
          }
          sH += '</div>';

          // ===== 变量系统 + 状态栏HTML 双状态行 =====
          sH += '<details class="pv-entry"' + (hasMVU ? '' : ' open') + '><summary><span>变量系统</span><span class="sec-right">' + (hasMVU ? '<span class="pv-tag ok">已启用</span> ' + mvuChk.doneCount + '/7' : '<span class="pv-tag off">未启用</span>') + '</span></summary><div class="pv-entry-body"><div class="pv-entry-content">' + (hasMVU ? 'MVU变量系统已检测到。<br>导出时自动注入：bundle.js(MVU本体)、正则1-5(思维链移除/变量更新截断/状态栏隐藏等)。<br>状态栏HTML需前7条完成后生成。' : '未检测到MVU变量系统。请先在MVU Tab生成变量系统。') + '</div></div></details>';

          if (hasStatusBar) {
            const repLen = (statusBarRegex.replaceString || '').length;
            sH += '<details class="pv-entry" open><summary><span>状态栏HTML（正则6）</span><span class="sec-right">' + repLen + ' 字符</span></summary>';
            sH += '<div class="pv-entry-body"><div style="margin:2px 0"><span class="pv-tag ok">已生成</span><span class="pv-tag">仅显示</span></div>';
            sH += '<div class="pv-entry-content">findRegex: ' + escHtml(statusBarRegex.findRegex || '') + '</div></div></details>';
          } else if (mvuChk.all7Done) {
            sH += '<details class="pv-entry" open><summary><span>状态栏HTML（正则6）</span><span class="sec-right"><span class="pv-tag off">未生成</span></span></summary>';
            sH += '<div class="pv-entry-body"><div class="pv-entry-content">前7条已完成，点击「生成状态栏」让AI生成HTML。</div></div></details>';
          } else {
            sH += '<details class="pv-entry" open><summary><span>状态栏HTML（正则6）</span><span class="sec-right"><span class="pv-tag off">未生成</span></span></summary>';
            sH += '<div class="pv-entry-body"><div class="pv-entry-content">需先完成前7条MVU条目（当前' + mvuChk.doneCount + '/7）。</div></div></details>';
          }

          // ===== 操作按钮（阶段自适应）=====
          sH += '<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px">';
          if (hasStatusBar) {
            sH += '<button class="pv-mini-btn" data-pv-action="preview-statusbar">' + svgIcon('eye', 13) + ' 预览状态栏</button>';
            sH += '<button class="pv-mini-btn" data-pv-action="reset-statusbar">' + svgIcon('trash', 13) + ' 清除状态栏</button>';
          }
          if (mvuChk.all7Done) {
            sH += '<button class="pv-mini-btn" data-pv-action="gen-statusbar">' + svgIcon('sparkle', 13) + ' ' + (hasStatusBar ? '重新生成' : '生成状态栏') + '</button>';
          }
          sH += '</div>';

          sH += '</div>';
          return '<div class="pv-section"><h3><span class="sec-left"><span class="dot ' + dotCls + '"></span>' + svgIcon('sliders', 14) + ' 状态栏总览</span><span class="sec-right">' + right + '</span><span class="pv-toggle"></span></h3>' + sH + '</div>';
        };


        // 预览面板交互绑定：段落折叠 + 状态栏按钮
        // ★3.1.14：预览吸顶段标题条。段落一短，section 内的 h3 sticky 会随 section 一起滚出屏幕
        //   （用户实况：标题还是会被滚走、滚回来才能收起）。这里在 #previewBody 顶部常驻一条
        //   「当前段落名 + 收起/展开」，滚到任何位置都能一键收起，点标题还能跳回该段落。
        E._pvUpdateStickyBar = function _pvUpdateStickyBar(body) {
          try {
            const bar = body && body.querySelector('#pvStickyBar');
            if (!bar) return;
            // ★3.1.34 条目 summary 吸顶偏移：顶部常驻条显示时让条目头停在其下方，隐藏时归零
            const setEntryTop = function (px) { try { body.style.setProperty('--pv-entry-sticky-top', px + 'px'); } catch (_vErr) {} };
            if (body.scrollTop <= 2) { bar.style.display = 'none'; bar.__cwSec = null; setEntryTop(0); return; }
            const secs = body.querySelectorAll('.pv-section');
            if (!secs.length) { bar.style.display = 'none'; bar.__cwSec = null; setEntryTop(0); return; }
            const top = body.getBoundingClientRect().top;
            const barH = bar.offsetHeight || 30;
            let cur = null;
            for (let i = 0; i < secs.length; i++) {
              const r = secs[i].getBoundingClientRect();
              if (r.top - top <= barH + 8) cur = secs[i]; else break;
            }
            if (!cur) { bar.style.display = 'none'; bar.__cwSec = null; setEntryTop(0); return; }
            bar.__cwSec = cur;
            const t = cur.querySelector('h3 .sec-left') || cur.querySelector('h3');
            const name = t ? String(t.textContent || '').replace(/\u25be/g, '').trim() : '';
            const tBtn = bar.querySelector('.pv-sb-title');
            if (tBtn) tBtn.textContent = name || '当前段落';
            const sw = bar.querySelector('.pv-sb-toggle');
            if (sw) sw.textContent = cur.classList.contains('collapsed') ? '展开' : '收起';
            bar.style.display = 'flex';
            setEntryTop(barH);
          } catch (_sbErr) {}
        };
  E._pvMountStickyBar = function _pvMountStickyBar(body) {
          try {
            if (!body) return;
            let bar = body.querySelector('#pvStickyBar');
            if (!bar) {
              bar = E.doc.createElement('div');
              bar.className = 'pv-sticky-bar';
              bar.id = 'pvStickyBar';
              bar.innerHTML = '<button type="button" class="pv-sb-title" title="跳到这一段">当前段落</button>' +
                '<button type="button" class="pv-sb-toggle">收起</button>';
              bar.querySelector('.pv-sb-toggle').addEventListener('click', function(e) {
                e.stopPropagation();
                const sec = bar.__cwSec;
                if (!sec) return;
                sec.classList.toggle('collapsed');
                E._pvRememberSectionCollapsed(sec);
                E._pvUpdateStickyBar(body);
              });
              bar.querySelector('.pv-sb-title').addEventListener('click', function(e) {
                e.stopPropagation();
                const sec = bar.__cwSec;
                if (!sec) return;
                try { body.scrollTop = body.scrollTop + (sec.getBoundingClientRect().top - body.getBoundingClientRect().top) - 34; } catch (_jumpErr) {}
              });
              if (!body.__cwPvStickyBound) {
                body.__cwPvStickyBound = true;
                body.addEventListener('scroll', function() { E._pvUpdateStickyBar(body); }, { passive: true });
              }
            }
            if (body.firstChild !== bar) body.insertBefore(bar, body.firstChild);
            E._pvUpdateStickyBar(body);
          } catch (_msbErr) {}
        };
  E.bindPreviewInteractions = function bindPreviewInteractions() {
          const body = E.doc.getElementById('previewBody');
          if (!body) return;
          E._pvMountStickyBar(body);
          // 段落折叠（点击 h3 标题区或 pv-toggle）
          // ★v329.51：预览展开只滚动 #previewBody，绝对不能用 scrollIntoView——
          //   .main 是三张横排面板（scrollWidth=3×屏宽），scrollIntoView 会把它横向滚走，
          //   导致整个界面错位、点击命中错元素（用户实况：展开全部条目后界面全部错位且点不动）。
          const toggles = body.querySelectorAll('.pv-toggle');
          for (let i = 0; i < toggles.length; i++) {
            toggles[i].addEventListener('click', function(e) {
              e.stopPropagation();
              const section = this.closest('.pv-section');
              if (!section) return;
              section.classList.toggle('collapsed');
              E._pvRememberSectionCollapsed(section);
            });
          }
          // ★ 第15轮：预览代码块复制按钮（每个 .pv-code 右上角注入，hover 显示）
          const codeBlocks = body.querySelectorAll('.pv-code');
          for (let ci = 0; ci < codeBlocks.length; ci++) {
            const cb = codeBlocks[ci];
            const _btn = E.doc.createElement('button');
            _btn.type = 'button';
            _btn.className = 'pv-code-copy';
            _btn.title = '复制代码';
            _btn.innerHTML = svgIcon('clipboard', 12) + ' 复制';
            _btn.addEventListener('click', function(e) {
              e.stopPropagation();
              try {
                const txt = cb.textContent || '';
                const _ta = E.doc.createElement('textarea');
                _ta.value = txt;
                E.doc.body.appendChild(_ta);
                _ta.select();
                try { E.doc.execCommand('copy'); } catch (_ce2) {}
                _ta.remove();
                _btn.innerHTML = svgIcon('check', 12) + ' 已复制';
                setTimeout(function() { _btn.innerHTML = svgIcon('clipboard', 12) + ' 复制'; }, 1200);
              } catch (_ccErr) { logWarn('pvCodeCopy', _ccErr); }
            });
            cb.appendChild(_btn);
          }
          // ★ 第11轮：空状态横幅按钮——开始写角色卡（填充输入框并发送）
          const pebBtn = body.querySelector('.peb-btn[data-peb]');
          if (pebBtn) {
            pebBtn.addEventListener('click', function(e) {
              e.stopPropagation();
              try {
                const input = E.doc.getElementById('chatInput');
                if (!input) return;
                input.value = '帮我创建一张新角色卡：';
                input.focus();
                E.handleSend();
              } catch (_pebCk) { logWarn('pebBtn', _pebCk); }
            });
          }
          // 标题点击也可折叠（除按钮/链接/details外）
          const heads = body.querySelectorAll('.pv-section > h3');
          for (let j = 0; j < heads.length; j++) {
            heads[j].addEventListener('click', function(e) {
              if (e.target.closest('.pv-mini-btn') || e.target.closest('.pv-book-name') || e.target.closest('.pv-toggle') || e.target.closest('.module-item') || e.target.closest('.pv-entry') || e.target.closest('details') || e.target.closest('summary')) return;
              const section = this.closest('.pv-section');
              if (section) {
                section.classList.toggle('collapsed');
                E._pvRememberSectionCollapsed(section);
              }
            });
          }
          // 模块进度项点击：提示世界书条目现状（不再绑定AI完善指令）
          const modItems = body.querySelectorAll('.module-item[data-mod]');
          for (let mi = 0; mi < modItems.length; mi++) {
            modItems[mi].addEventListener('click', function(e) {
              e.stopPropagation();
              // 无操作：仅展示状态（提示用户可直接对话生成条目）
            });
          }
          // 状态栏按钮
          const btns = body.querySelectorAll('.pv-mini-btn[data-pv-action]');
          for (let k = 0; k < btns.length; k++) {
            btns[k].addEventListener('click', async function() {
              const act = this.getAttribute('data-pv-action');
              if (act === 'preview-statusbar') {
                E.showMvuStatusBarPreview();
              } else if (act === 'gen-statusbar') {
                const input = E.doc.getElementById('chatInput');
                if (input) {
                  input.value = '请根据已配置的MVU变量系统，生成状态栏HTML。输出一个完整的HTML文档（含CSS和JS），必须用标准模式：populateCharacterData() + getAllVariables() + eventOn(Mvu.events.VARIABLE_UPDATE_ENDED) + errorCatched。init 必须严格写成：await waitGlobalInitialized(\'Mvu\'); await waitUntil(() => _.has(getVariables({type: \'message\'}), \'stat_data\')); populateCharacterData(); eventOn(Mvu.events.VARIABLE_UPDATE_ENDED, () => populateCharacterData()); —— 注意事件回调签名是 (new_variables, old_variables)，禁止写 data?.new_variables（恒 undefined，状态栏永远读不到变量）。';
                  E.updateCharCount();
                  E.updateSendBtnPulse();
                  try {
                    input.focus();
                  } catch (_) {}
                }
              } else if (act === 'reset-statusbar') {
                if (!(await E.uiConfirm('确定清除已生成的美化状态栏正则（正则6）吗？', {
                  title: '清除状态栏', okText: '清除', danger: true
                }))) return;
                S.cardData.extensions = S.cardData.extensions || {};
                const rx = S.cardData.extensions.regex_scripts || [];
                for (let m = rx.length - 1; m >= 0; m--) {
                  if ((rx[m].findRegex || '').indexOf('StatusPlaceHolder') >= 0 && rx[m].markdownOnly && !rx[m].promptOnly) {
                    rx.splice(m, 1);
                  }
                }
                S.cardData.extensions.regex_scripts = rx;
                E.saveToStorage();
                E.renderPreview();
                showToast('✅ 已清除状态栏正则', 'success');
              } else if (act === 'preview-frontend') {
                // 前端界面沙箱预览（参考MVU状态栏预览）
                E.showFrontendPreview();
              } else if (act === 'reset-frontend') {
                if (!(await E.uiConfirm('确定清除全部「前端界面」正则吗？\n\n将删除正文美化正则、结构化数据面板正则及对应的世界书条目。角色卡主体、世界书、MVU 内容不受影响，可随时重新生成。', {
                  title: '清除前端界面', okText: '清除', danger: true
                }))) return;
                S.cardData.extensions = S.cardData.extensions || {};
                const _rxFeAll = Array.isArray(S.cardData.extensions.regex_scripts) ? S.cardData.extensions.regex_scripts : [];
                S.cardData.extensions.regex_scripts = _rxFeAll.filter(function(r) {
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
                showToast('✅ 已清除全部前端界面正则（含世界书条目）', 'success');
              } else if (act === 'add-alt-greeting') {
                // ★3.1.28：手动新增一条备用开场白并立即打开编辑弹窗
                if (!Array.isArray(S.cardData.alternate_greetings)) S.cardData.alternate_greetings = [];
                S.cardData.alternate_greetings.push('');
                E.saveToStorage();
                E.renderPreview();
                const _newAltIdx = S.cardData.alternate_greetings.length - 1;
                E.showPreviewEditModal('field', 'alternate_greetings', _newAltIdx);
              }
            });
          }
          // ========== 双击编辑：预览内容区双击弹出编辑窗口 ==========
          const editables = body.querySelectorAll('[data-edit-type]');
          for (let ei = 0; ei < editables.length; ei++) {
            editables[ei].style.cursor = 'pointer';
            editables[ei].addEventListener('dblclick', function(e) {
              e.stopPropagation();
              // ⚠️竞态修复：生成期间用户编辑与 AI 回写并发，AI 的 upsert 可能复活刚删的条目/覆盖编辑内容
              if (E.isGenerating) {
                showToast('AI正在生成中，请等待完成后再编辑', 'warning');
                return;
              }
              const type = this.getAttribute('data-edit-type');
              const key = this.getAttribute('data-edit-key');
              const index = this.getAttribute('data-edit-index');
              E.showPreviewEditModal(type, key, index);
            });
          }
          // ========== 预览面板条目折叠头：悬浮删除按钮一键删（不用进编辑弹窗）==========
          const pvDels = body.querySelectorAll('button.pv-entry-del[data-pv-entry-del]');
          for (let pdi = 0; pdi < pvDels.length; pdi++) {
            pvDels[pdi].addEventListener('click', async function(e) {
              e.stopPropagation();
              e.preventDefault();
              // ⚠️竞态修复：生成期间禁删（避免与 AI upsert 并发导致刚删条目被复活）
              if (E.isGenerating) {
                showToast('AI正在生成中，请等待完成后再删除条目', 'warning');
                return;
              }
              const rawIdx = this.getAttribute('data-entry-idx');
              const comment = this.getAttribute('data-entry-comment');
              const allEntries = (S.cardData.character_book || {}).entries || [];
              let idx = -1;
              if (comment != null) {
                // 筛选视图下索引会漂移，优先按 comment 精确定位
                for (let fi2 = 0; fi2 < allEntries.length; fi2++) {
                  if ((allEntries[fi2].comment || '') === comment) {
                    idx = fi2;
                    break;
                  }
                }
              } else {
                idx = parseInt(rawIdx);
              }
              if (isNaN(idx) || idx < 0) {
                showToast('⚠️ 无法确定要删除的条目', 'warning');
                return;
              }
              const en = allEntries[idx];
              if (!en) {
                showToast('⚠️ 未找到该条目，可能已被删除', 'warning');
                return;
              }
              const name = en.comment || ('条目' + (idx + 1));
              if (!(await E.uiConfirm('确认删除该条目吗？\n\n条目：' + name + '\n（此操作无法撤回，误删可用头像菜单→撤回AI修改恢复快照）', {
                title: '删除条目', okText: '删除', danger: true
              }))) return;
              // 反馈语料：用户手动删除 AI 生成的条目 = 明确负样本
              try {
                UserProfile.recordFeedback({
                  kind: 'manual-delete',
                  changeSummary: {
                    entries: [{ action: 'delete', comment: String(name).slice(0, 60) }],
                    fieldUpdates: 0, totalEntries: 1, source: 'preview-panel'
                  },
                  entryPairs: [{
                    name: String(name),
                    action: 'delete',
                    before: String(en.content || ''),
                    after: '',
                    semantics: 'user-rejected'
                  }],
                  aiReply: ''
                });
                UserProfile.recordFriction('manual-delete', name, 2);
              } catch (_) {}
              // 这里用 allEntries 里的真实引用直接 splice 掉
              allEntries.splice(idx, 1);
              delete E._pvFilter.selected[name];
              E.updateProgress();
              E.renderPreview();
              E.saveToStorage();
              showToast('🗑️ 已删除条目：' + name, 'success');
            });
          }
          // ========== 世界书：搜索/筛选/批量操作（每次重建后重绑，状态存于 _pvFilter）==========
          const fSearch = body.querySelector('.pv-f-search');
          if (fSearch) {
            fSearch.addEventListener('focus', function() {
              E._pvSearchHadFocus = true;
            });
            fSearch.addEventListener('blur', function() {
              E._pvSearchHadFocus = false;
            });
            // ★3.0.14 用户反馈："搜索每输入一个字都会划到底部，要重新划回去"+"写卡器会抢输入法"。
            //   根因：input 事件里同步整块重渲染（滚动位置丢失、输入框被重建）+ 组合(拼音)期间 focus/setSelectionRange 打断输入法。
            //   修复：组合中不渲染（compositionend 后再渲），非组合输入 180ms 防抖，_renderPreviewImpl 保留 scrollTop。
            const _applySearchNow = function() {
              E._pvFilter.q = fSearch.value;
              E._pvFilter.page = 1;
              E.renderPreview();
            };
            fSearch.addEventListener('compositionstart', function() { fSearch.__cwComposing = true; });
            fSearch.addEventListener('compositionend', function() {
              fSearch.__cwComposing = false;
              _applySearchNow();
            });
            fSearch.addEventListener('input', function(ev) {
              if (fSearch.__cwComposing || (ev && ev.isComposing)) return;
              E._pvSearchHadFocus = true;
              clearTimeout(E._pvSearchTimer);
              E._pvSearchTimer = setTimeout(_applySearchNow, 180);
            });
            const _pvSearchFocusedBefore = !!body.__pvSearchFocusedBefore;
            if (_pvSearchFocusedBefore || E._pvSearchHadFocus) {
              try {
                // ★3.0.14 只有"重建前焦点就在搜索框 / 焦点因重建掉到 body"才恢复；用户已在聊天框或别的控件上时不抢焦点
                //   （旧逻辑：_pvSearchHadFocus 一旦为 true 就每次重渲染都 focus 搜索框 → 手机键盘反复弹出、打断输入法）
                //   focus 必须 preventScroll：普通 focus() 会让浏览器把搜索框滚进视口 → 实测整个预览跳到底部（用户反馈"每输一个字划到底部"）
                const _ae = E.doc.activeElement;
                const _fellToBody = !_ae || _ae === E.doc.body;
                if (_pvSearchFocusedBefore || _fellToBody) {
                  try { fSearch.focus({ preventScroll: true }); } catch (_) { fSearch.focus(); }
                  if (!fSearch.__cwComposing) {
                    const vlen = fSearch.value.length;
                    fSearch.setSelectionRange(vlen, vlen);
                  }
                  try { if (typeof body.__pvKeepScrollTop === 'number') body.scrollTop = body.__pvKeepScrollTop; } catch (_) {}
                } else {
                  E._pvSearchHadFocus = false;
                }
              } catch (_) {}
            }
          }
          // ★3.0.14 分页器（顶部+底部各一组）
          const _pvGoPage = function(p) {
            const pg = parseInt(p, 10);
            if (isNaN(pg)) return;
            E._pvFilter.page = Math.max(1, pg);
            E.renderPreview();
          };
          const _pgBtns = body.querySelectorAll('[data-pv-page-prev]');
          for (let _pi = 0; _pi < _pgBtns.length; _pi++) {
            _pgBtns[_pi].addEventListener('click', function() { _pvGoPage(E._pvFilter.page - 1); });
          }
          const _pgBtnsN = body.querySelectorAll('[data-pv-page-next]');
          for (let _pi = 0; _pi < _pgBtnsN.length; _pi++) {
            _pgBtnsN[_pi].addEventListener('click', function() { _pvGoPage(E._pvFilter.page + 1); });
          }
          const _pgSizes = body.querySelectorAll('[data-pv-page-size]');
          for (let _pi = 0; _pi < _pgSizes.length; _pi++) {
            _pgSizes[_pi].addEventListener('change', function() {
              const n = Number(this.value);
              if (E._PV_PAGE_SIZES.indexOf(n) < 0) return;
              E._pvFilter.size = n;
              E._pvFilter.page = 1;
              E.renderPreview();
            });
          }
          const _pgGotos = body.querySelectorAll('[data-pv-page-goto]');
          for (let _pi = 0; _pi < _pgGotos.length; _pi++) {
            _pgGotos[_pi].addEventListener('change', function() { _pvGoPage(this.value); });
          }
          const fKind = body.querySelector('.pv-f-kind');
          if (fKind) {
            fKind.addEventListener('change', function() {
              E._pvFilter.kind = this.value;
              E._pvFilter.page = 1;
              E.renderPreview();
            });
          }
          const fGroup = body.querySelector('.pv-f-group');
          if (fGroup) {
            fGroup.addEventListener('change', function() {
              E._pvFilter.group = this.value;
              E._pvFilter.page = 1;
              E.renderPreview();
            });
          }
          // ★v194.4 ST对齐排序下拉
          const fSort = body.querySelector('.pv-f-sort');
          if (fSort) {
            fSort.addEventListener('change', function() {
              E._pvFilter.sort = this.value;
              E._pvFilter.page = 1;
              E.renderPreview();
            });
          }
          // ★v194.4 清除Agent产物高亮
          const clearHl = body.querySelector('[data-pv-clear-hl]');
          if (clearHl) {
            clearHl.addEventListener('click', function() {
              E.agentHighlight = {};
              E.renderPreview();
            });
          }
          const batchToggle = body.querySelector('[data-pv-batch-toggle]');
          if (batchToggle) {
            batchToggle.addEventListener('click', function() {
              E._pvFilter.batch = !E._pvFilter.batch;
              if (!E._pvFilter.batch) E._pvFilter.selected = {};
              E.renderPreview();
            });
          }
          // 条目勾选（checkbox 在 summary 内，必须阻止冒泡否则会折叠 details）
          const batchChecks = body.querySelectorAll('.pv-batch-check[data-pv-check-comment]');
          for (let bci = 0; bci < batchChecks.length; bci++) {
            batchChecks[bci].addEventListener('click', function(ev) {
              ev.stopPropagation();
            });
            batchChecks[bci].addEventListener('change', function() {
              const c = this.getAttribute('data-pv-check-comment');
              if (this.checked) E._pvFilter.selected[c] = 1;
              else delete E._pvFilter.selected[c];
              const de = this.closest('.pv-entry');
              if (de) de.classList.toggle('selected', !!this.checked);
              const cntEl = body.querySelector('[data-pv-sel-count]');
              if (cntEl) cntEl.textContent = String(Object.keys(E._pvFilter.selected).length);
            });
          }
          // 全选当前过滤结果
          const checkAll = body.querySelector('[data-pv-check-all]');
          if (checkAll) {
            checkAll.addEventListener('click', function(ev) {
              ev.stopPropagation();
            });
            checkAll.addEventListener('change', function() {
              const checks = body.querySelectorAll('.pv-batch-check[data-pv-check-comment]');
              for (let cai = 0; cai < checks.length; cai++) {
                checks[cai].checked = this.checked;
                const c = checks[cai].getAttribute('data-pv-check-comment');
                if (this.checked) E._pvFilter.selected[c] = 1;
                else delete E._pvFilter.selected[c];
                const de = checks[cai].closest('.pv-entry');
                if (de) de.classList.toggle('selected', this.checked);
              }
              const cntEl = body.querySelector('[data-pv-sel-count]');
              if (cntEl) cntEl.textContent = String(Object.keys(E._pvFilter.selected).length);
            });
          }
          // 批量动作：启用/禁用/删除/改分组（按 comment 命中，MVU 条目不受角色卡批量操作影响）
          const batchActs = body.querySelectorAll('[data-pv-batch-act]');
          const runBatch = async function(act) {
            if (E.isGenerating) {
              showToast('AI正在生成中，请等待完成后再批量操作', 'warning');
              return;
            }
            const allEnt = (S.cardData.character_book || {}).entries || [];
            const targets = allEnt.filter(function(en) {
              return !isMVUEntry(en.comment || '') && E._pvFilter.selected[en.comment || ''];
            });
            if (!targets.length) {
              showToast('请先勾选要操作的条目', 'warning');
              return;
            }
            if (act === 'delete') {
              if (!(await E.uiConfirm('确认删除勾选的 ' + targets.length + ' 个条目吗？\n（此操作无法撤回，误删可用头像菜单→撤回AI修改恢复快照）', {
                title: '批量删除条目', okText: '删除', danger: true
              }))) return;
            }
            // 反馈语料：批量操作也是用户态度信号
            try {
              const _batchEntries = targets.map(function(t) {
                return {
                  action: act === 'delete' ? 'delete' : (act === 'disable' ? 'disable' : 'enable'),
                  comment: String(t.comment || '').slice(0, 60)
                };
              });
              const _batchPairs = (act === 'delete') ? targets.slice(0, 6).map(function(t) {
                return { name: String(t.comment || ''), action: 'delete', before: String(t.content || ''), after: '', semantics: 'user-rejected' };
              }) : [];
              if (_batchEntries.length > 0) {
                UserProfile.recordFeedback({
                  kind: act === 'delete' ? 'manual-delete-batch' : ('manual-' + act + '-batch'),
                  changeSummary: { entries: _batchEntries.slice(0, 15), fieldUpdates: 0, totalEntries: _batchEntries.length, source: 'preview-panel-batch' },
                  entryPairs: _batchPairs,
                  aiReply: ''
                });
              }
            } catch (_) {}
            let changed = 0;
            for (let tai = targets.length - 1; tai >= 0; tai--) {
              const t = targets[tai];
              if (act === 'enable') {
                if (t.enabled === false) {
                  t.enabled = true;
                  changed++;
                }
              } else if (act === 'disable') {
                if (t.enabled !== false) {
                  t.enabled = false;
                  changed++;
                }
              } else if (act === 'delete') {
                const di = allEnt.indexOf(t);
                if (di >= 0) {
                  allEnt.splice(di, 1);
                  delete E._pvFilter.selected[t.comment || ''];
                  changed++;
                }
              }
            }
            if (changed > 0 || act !== 'delete') {
              E.updateProgress();
              E.saveToStorage();
              E.renderPreview();
              const verb = act === 'enable' ? '启用' : (act === 'disable' ? '禁用' : '删除');
              if (changed === 0 && act !== 'delete') {
                showToast('选中的条目已全部是该状态，无需变更', 'info');
              } else {
                showToast('已批量' + verb + ' ' + (act === 'enable' || act === 'disable' ? changed : targets.length) + ' 个条目', 'success');
              }
            }
          };
          for (let bai = 0; bai < batchActs.length; bai++) {
            batchActs[bai].addEventListener('click', function(ev) {
              ev.stopPropagation();
              runBatch(this.getAttribute('data-pv-batch-act'));
            });
          }
          const batchGroupSel = body.querySelector('[data-pv-batch-group]');
          if (batchGroupSel) {
            batchGroupSel.addEventListener('change', function() {
              const val = this.value;
              this.value = '';
              if (!val) return;
              if (E.isGenerating) {
                showToast('AI正在生成中，请等待完成后再改分组', 'warning');
                return;
              }
              const allEnt = (S.cardData.character_book || {}).entries || [];
              let changed = 0;
              allEnt.forEach(function(en) {
                if (!isMVUEntry(en.comment || '') && E._pvFilter.selected[en.comment || '']) {
                  en.extensions = en.extensions || {};
                  if (val === '__none__') delete en.extensions.group;
                  else en.extensions.group = val;
                  changed++;
                }
              });
              if (changed > 0) {
                E.saveToStorage();
                E.renderPreview();
                showToast('已将 ' + changed + ' 个条目' + (val === '__none__' ? '移出分组' : ('移入分组「' + val + '」')), 'success');
              } else {
                showToast('请先勾选要操作的条目', 'warning');
              }
            });
          }
        };


        // ===== 预览双击编辑弹窗 =====
        E.showPreviewEditModal = function showPreviewEditModal(type, key, index) {
          // 读取当前值
          let currentVal = '';
          let title = '';
          if (type === 'field') {
            const _fi = parseInt(index);
            if (index != null && !isNaN(_fi) && Array.isArray(S.cardData[key])) {
              // ★3.1.28：数组字段（如 alternate_greetings）按索引读取单项，旧版 String(数组) 会逗号拼接
              currentVal = S.cardData[key][_fi] != null ? String(S.cardData[key][_fi]) : '';
              title = '编辑字段：' + key + '[' + _fi + ']';
            } else {
              currentVal = S.cardData[key] != null ? String(S.cardData[key]) : '';
              title = '编辑字段：' + key;
            }
          } else if (type === 'entry') {
            const idx = parseInt(index);
            const entries = (S.cardData.character_book || {}).entries || [];
            const entry = entries[idx];
            if (!entry) return;
            // ★用户反馈"导出的角色卡和聊天气泡里的不一样"：编辑弹窗同样显示规范化内容（与预览/导出一致），
            //   保存时写回的就是规范化内容，避免"预览看到的和导出不同"
            const _nvE = normalizeMvuEntryContentForView(entry.comment || '', entry.content || '');
            currentVal = _nvE.content != null ? _nvE.content : (entry.content || '');
            title = '编辑条目：' + (entry.comment || ('条目' + (idx + 1)));
          } else {
            return;
          }
          // 创建弹窗
          const overlay = E.doc.createElement('div');
          overlay.className = 'json-modal';
          overlay.style.cssText = 'position:fixed;inset:0;background:rgba(27,27,28,.45);display:flex;align-items:center;justify-content:center;z-index:10001;padding:16px';
          const modal = E.doc.createElement('div');
          modal.style.cssText = 'background:var(--surface);border-radius:var(--radius);box-shadow:0 20px 60px rgba(27,27,28,.2);width:100%;max-width:600px;max-height:80vh;display:flex;flex-direction:column;overflow:hidden';
          const header = E.doc.createElement('div');
          header.style.cssText = 'padding:14px 18px;border-bottom:1px solid var(--line-soft);display:flex;align-items:center;justify-content:space-between;gap:10px';
          header.innerHTML = '<span style="font-weight:600;color:var(--accent-deep);font-size:.95em">' + escHtml(title) + '</span>';
          const closeBtn = E.doc.createElement('button');
          closeBtn.className = 'icon-btn icon-btn-square';
          closeBtn.innerHTML = svgIcon('close', 16);
          closeBtn.onclick = function() {
            overlay.remove();
          };
          header.appendChild(closeBtn);
          const textareaWrap = E.doc.createElement('div');
          textareaWrap.style.cssText = 'flex:1;overflow:auto;padding:14px 18px';
          const textarea = E.doc.createElement('textarea');
          textarea.style.cssText = 'width:100%;min-height:200px;padding:12px 14px;border:1px solid var(--line);border-radius:var(--radius);font-size:14px;font-family:inherit;line-height:1.6;resize:vertical;color:var(--ink);background:var(--surface-soft)';
          textarea.value = currentVal;
          textareaWrap.appendChild(textarea);
          const footer = E.doc.createElement('div');
          footer.style.cssText = 'padding:10px 18px;border-top:1px solid var(--line-soft);display:flex;justify-content:space-between;align-items:center;gap:8px';
          const footerLeft = E.doc.createElement('div');
          footerLeft.style.cssText = 'display:flex;align-items:center;gap:8px';
          // 删除按钮：给 entry / 顶层 field / 数组 field 三种情况用（用户反馈"AI删不掉时预览里没法手动删"）
          let canDelete = false;
          if (type === 'entry') canDelete = true;
          else if (type === 'field') {
            const idxNum = parseInt(index);
            if (index != null && !isNaN(idxNum) && Array.isArray(S.cardData[key])) canDelete = true;
            else canDelete = true; // 顶层字段也允许一键清空（删除按钮文案写"清空"而不是删除）
          }
          if (canDelete) {
            const delBtn = E.doc.createElement('button');
            delBtn.className = 'btn';
            delBtn.style.cssText = 'background:var(--terra-soft);color:var(--terra-text);border:1px solid transparent;display:inline-flex;align-items:center;gap:6px';
            delBtn.innerHTML = svgIcon('trash', 14) + (type === 'field' && (index == null || isNaN(parseInt(index))) ? ' 清空字段' : ' 删除');
            delBtn.onclick = async function() {
              let what = '';
              if (type === 'entry') {
                const idxE = parseInt(index);
                const en = (((S.cardData.character_book || {}).entries || [])[idxE] || {}).comment || ('条目' + (idxE + 1));
                what = '条目「' + en + '」';
                if (!(await E.uiConfirm('确认删除该条目吗？\n\n条目：' + en + '\n（此操作无法撤回，误删可用头像菜单→撤回AI修改恢复快照）', {
                  title: '删除条目', okText: '删除', danger: true
                }))) return;
                const es = (S.cardData.character_book || {}).entries || [];
                if (idxE >= 0 && idxE < es.length) es.splice(idxE, 1);
              } else if (type === 'field') {
                const iF = parseInt(index);
                if (index != null && !isNaN(iF) && Array.isArray(S.cardData[key])) {
                  what = '字段「' + key + '」第' + (iF + 1) + '项';
                  if (!(await E.uiConfirm('确认删除该数组项吗？\n\n' + what, {
                    title: '删除数组项', okText: '删除', danger: true
                  }))) return;
                  if (iF >= 0 && iF < S.cardData[key].length) S.cardData[key].splice(iF, 1);
                } else {
                  what = '顶层字段「' + key + '」（清空为 ""）';
                  if (!(await E.uiConfirm('确认清空该顶层字段吗？\n\n字段：' + key + '\n\n（置为空字符串，不会删除字段本身，避免渲染报错）', {
                    title: '清空字段', okText: '清空', danger: true
                  }))) return;
                  S.cardData[key] = '';
                }
              }
              overlay.remove();
              E.updateProgress();
              E.renderPreview();
              E.saveToStorage();
              showToast('🗑️ 已删除：' + what, 'success');
            };
            footerLeft.appendChild(delBtn);
          }
          footer.appendChild(footerLeft);
          const footerRight = E.doc.createElement('div');
          footerRight.style.cssText = 'display:flex;justify-content:flex-end;gap:8px';
          const cancelBtn = E.doc.createElement('button');
          cancelBtn.className = 'btn btn-ghost';
          cancelBtn.textContent = '取消';
          cancelBtn.onclick = function() {
            overlay.remove();
          };
          const saveBtn = E.doc.createElement('button');
          saveBtn.className = 'btn btn-primary';
          saveBtn.innerHTML = svgIcon('save', 14) + ' 保存';
          saveBtn.onclick = function() {
            const newVal = textarea.value;
            // ★反馈语料：人工编辑了 AI 生成的字段/条目内容 → 记录 diff（含完整对照）
            try {
              if (currentVal && currentVal !== newVal) {
                let _pairs = [];
                if (type === 'entry') {
                  const idx2 = parseInt(index);
                  const entry = ((S.cardData.character_book || {}).entries || [])[idx2];
                  _pairs.push({
                    name: (entry && entry.comment) || ('条目' + idx2),
                    action: 'update',
                    before: currentVal,
                    after: newVal,
                    semantics: 'ai-vs-user'
                  });
                } else if (type === 'field') {
                  _pairs.push({
                    name: '顶层字段·' + key,
                    action: 'update',
                    before: currentVal,
                    after: newVal,
                    semantics: 'ai-vs-user'
                  });
                }
                UserProfile.recordFeedback({
                  kind: 'edit',
                  entryPairs: _pairs,
                  aiReply: currentVal.slice(0, 1500),
                  userEdit: newVal.slice(0, 1500)
                });
              }
            } catch (_) {}
            if (type === 'field') {
              const _fiSave = parseInt(index);
              if (index != null && !isNaN(_fiSave) && Array.isArray(S.cardData[key])) {
                // ★3.1.28：数组字段按索引写回单项（备用开场白逐条编辑）
                S.cardData[key][_fiSave] = newVal;
              } else {
                S.cardData[key] = newVal;
              }
            } else if (type === 'entry') {
              const idx2 = parseInt(index);
              const entries2 = (S.cardData.character_book || {}).entries || [];
              if (entries2[idx2]) {
                entries2[idx2].content = newVal;
              }
            }
            overlay.remove();
            E.updateProgress();
            E.renderPreview();
            E.saveToStorage();
            try { UserProfile.recordEdit(type, key); } catch (_) {}
            showToast('✅ 已保存修改', 'success');
          };
          footerRight.appendChild(cancelBtn);
          footerRight.appendChild(saveBtn);
          footer.appendChild(footerRight);
          modal.appendChild(header);
          modal.appendChild(textareaWrap);
          modal.appendChild(footer);
          overlay.appendChild(modal);
          overlay.addEventListener('click', function(e) {
            if (e.target === overlay) overlay.remove();
          });
          E.doc.body.appendChild(overlay);
          try {
            textarea.focus();
          } catch (_) {}
        };
  E.saveCharacter = async function saveCharacter() {
          // ★ 防御：TDZ 安全检查（typeof 对 let/const 死区变量会抛 ReferenceError，需 try/catch 包裹）
          let _cdReady = false;
          try { _cdReady = !!(typeof S.cardData !== 'undefined' && S.cardData); } catch (_tdz) { _cdReady = false; }
          if (!_cdReady) {
            showToast('写卡器尚未初始化完成，请关闭后重新打开再写入', 'error');
            return;
          }
          if (!S.cardData.name || !S.cardData.name.trim()) {
            showToast('请先确定世界/角色名称', 'error');
            return;
          }
          // ⚠️写入前结构校验：发现错误时让用户确认是否仍要写入
          try {
            const _v = validateCardData(S.cardData);
            if (!_v.valid) {
              const _msg = _v.issues.filter(function(x){ return x.level === 'error'; })
                .slice(0, 5).map(function(x, i){ return (i+1) + '. ' + x.msg; }).join('\n');
              if (!(await E.uiConfirm('写入前发现 ' + _v.errorCount + ' 个错误：\n\n' + _msg +
                  (_v.errorCount > 5 ? '\n…还有 ' + (_v.errorCount - 5) + ' 项' : '') +
                  '\n\n仍然写入吗？建议先修正。', { title: '卡片还有错误', okText: '仍然写入', danger: true }))) {
                return;
              }
            }
          } catch (_ve) { logWarn('save.validate', _ve); }
          // 检测酒馆 API 可用性（必须在 try 之前判断，给出清晰提示）
          const st = (typeof _tavern === 'function') ? _tavern() : null;
          if (!st) {
            showToast('未检测到酒馆环境，无法直接写入角色卡', 'error');
            return;
          }
          const saveBtn = E.doc.getElementById('saveBtn');
          const originalHTML = saveBtn ? saveBtn.innerHTML : '';
          if (saveBtn) {
            saveBtn.disabled = true;
            saveBtn.innerHTML = svgIcon('spinner', 14, 'ic-spin') + ' 写入中…';
          }
          // ★修复（BUG-3）：_step 声明提升到 try 外——catch 块（保存失败分支）需读取它做错误定位，
          //   try 内 let 声明在 catch 块不可见（块级作用域），原代码在 catch 内引用抛 ReferenceError，
          //   错误定位 toast 永远不显示且原始错误被覆盖。
          let _step = '导出数据构建（buildExportCard）';
          const _saveWarnings = [];
          try {
            // ★v3.1.37 偏好开关：写入前删除同名旧角色（默认关 opt-in；函数内当次确认，用户取消则中止写入）
            if (S._cwDeleteSameNameBeforeSave) {
              _step = '步骤0 删除同名旧角色';
              const _cwDsnRes = await _cwDeleteSameNameCharacter(S.cardData.name, E.uiConfirm);
              if (_cwDsnRes && _cwDsnRes.cancelled) {
                showToast('已取消：未删除旧角色，也未写入', 'info', 2600);
                return;
              }
              if (_cwDsnRes && _cwDsnRes.warnings && _cwDsnRes.warnings.length) {
                _saveWarnings.push.apply(_saveWarnings, _cwDsnRes.warnings);
              }
              if (_cwDsnRes && _cwDsnRes.deleted > 0) {
                try {
                  showToast('已删除旧同名角色 ' + _cwDsnRes.deleted + ' 个' +
                    ((_cwDsnRes.worldbooks && _cwDsnRes.worldbooks.length) ? '、旧主世界书 ' + _cwDsnRes.worldbooks.length + ' 个' : '') +
                    '，开始全新写入…', 'info', 2800);
                } catch (_dsnToastErr) {}
              }
            }
            // ★v186.1 精确步骤追踪：报错时直接显示卡在哪一步（替代旧"API步骤/构建步骤"二分法的盲猜定位）
            // 复用 buildExportCard 完成MVU条目检测/填充、StatusPlaceHolderImpl注入、CRLF规范化等逻辑
            const exportCard = buildExportCard(S.cardData);
            const data = exportCard.data || {};
            // ===== 诊断日志（写入前数据实况）=====
            if (WRITER_DEBUG) console.log('[写卡诊断] 待写入数据：', {
              名称: S.cardData.name,
              description长度: (data.description || '').length,
              first_mes长度: (data.first_mes || '').length,
              personality长度: (data.personality || '').length,
              scenario长度: (data.scenario || '').length,
              条目数: ((data.character_book && data.character_book.entries) || []).length,
              条目清单: ((data.character_book && data.character_book.entries) || []).map(function(e) {
                return (e.comment || '?') + '(content:' + (e.content || '').length + '字)';
              })
            });
            // 世界书名称：优先 extensions.world（buildExportCard 写入位置），其次角色名
            const worldbookName = (data.extensions && data.extensions.world) || data.world || exportCard.name || S.cardData.name;
            const entries = (data.character_book && data.character_book.entries) || [];

            // MVU 系统检测（与 buildExportCard 内部判定保持一致）
            const filledForMvu = entries.some(function(e) {
              return isMVUEntry(e.comment || '', e.content || '');
            });
            const hasMVU = !!(filledForMvu || entries.some(function(e) {
              const c = (e.comment || '').toLowerCase();
              return c.indexOf('[initvar]') >= 0 || c.indexOf('[mvu_update]') >= 0 || ((e.comment || '').indexOf('变量当前状态') >= 0 || (e.comment || '').indexOf('变量列表') >= 0) || (e.comment || '').indexOf('变量输出格式') >= 0;
            }));

            // 提取角色名列表（用于状态栏 HTML 生成）
            const charNames = extractCharNames(S.cardData, (S.cardData.character_book || {}).entries || []);

            // ===== 步骤1：创建或获取角色卡 =====
            _step = '步骤1 创建/获取角色卡';
            await _tavernCreateOrGet(S.cardData.name);
            if (WRITER_DEBUG) console.log('[写卡诊断] 步骤1 角色卡已就绪');

            // ===== 步骤2：写入角色卡基础字段（description/personality/scenario/system_prompt 等）=====
            _step = '步骤2 写入基础字段';
            await _tavernWriteCharacterData(S.cardData.name, {
              description: data.description,
              personality: data.personality,
              scenario: data.scenario,
              system_prompt: data.system_prompt,
              creator_notes: data.creator_notes,
              creator: data.creator,
              character_version: data.character_version,
              alternate_greetings: data.alternate_greetings,
              depth_prompt: data.depth_prompt,
              // ★封面：写入角色卡 avatar（dataURL base64），酒馆角色列表即显示封面
              avatar: S.cardData.avatar,
              // 关联世界书：写入 character.data.world，让酒馆自动加载该世界书
              world: (entries.length > 0) ? worldbookName : undefined
            });
            if (WRITER_DEBUG) console.log('[写卡诊断] 步骤2 基础字段已写入');

            // ===== 步骤3：写入开场白 =====
            _step = '步骤3 写入开场白';
            if (data.first_mes && data.first_mes.trim()) {
              await _tavernWriteFirstMes(S.cardData.name, data.first_mes);
            }
            if (WRITER_DEBUG) console.log('[写卡诊断] 步骤3 开场白已写入');

            // ===== 步骤4：MVU 变量系统（仅在检测到 MVU 条目时写入）=====
            _step = '步骤4 MVU变量系统';
            if (hasMVU) {
              // 4a. 写入 MVU bundle.js 运行时脚本
              await _tavernWriteMvuRuntime(S.cardData.name);
              // 4b. 写入变量结构 zod schema 脚本
              // ⚠️优先使用 AI 在 MVU Tab 按 9.1.5/9.1.6 工作流生成的变量结构脚本；
              //   若 AI 未生成，则从 [InitVar] 条目内容兜底生成（保证导出到酒馆不缺 schema）
              const existingScripts = (S.cardData.extensions && S.cardData.extensions.tavern_helper && S.cardData.extensions.tavern_helper.scripts) || [];
              let aiSchemaScript = null;
              for (let _si = 0; _si < existingScripts.length; _si++) {
                const _ss = existingScripts[_si];
                if (!_ss) continue;
                if (_ss.id === 'mvu-schema' || String(_ss.name || '').indexOf('变量结构') >= 0 ||
                  String(_ss.content || '').indexOf('mvu_zod') >= 0) {
                  aiSchemaScript = _ss;
                  break;
                }
              }
              let schemaContent = '';
              if (aiSchemaScript && aiSchemaScript.content && String(aiSchemaScript.content).indexOf('z.object') >= 0) {
                schemaContent = aiSchemaScript.content;
              } else {
                const initVarEntry = entries.filter(function(e) {
                  return (e.comment || '').toLowerCase().indexOf('[initvar]') >= 0;
                })[0];
                const schemaInitContent = initVarEntry ? (initVarEntry.content || '') : '';
                schemaContent = generateMvuSchemaScript(schemaInitContent);
              }
              await _tavernWriteMvuSchema(S.cardData.name, schemaContent);
              // 4c. 写入正则脚本（5条固定正则1-5 + 1条正则6状态栏HTML）
              // ⚠️优先使用 AI 在 MVU Tab 按 9.1.6 工作流生成的状态栏 HTML；若 AI 未生成，才用默认状态栏兜底（保证不空）
              let statusBarHtml = '';
              // 4c-1. 检查 cardData 中是否已保存 AI 生成的状态栏正则（来自 saveStatusBarToCard）
              const existingRx = (S.cardData.extensions && S.cardData.extensions.regex_scripts) || [];
              let customSb = null;
              for (let si = 0; si < existingRx.length; si++) {
                const rxs = existingRx[si];
                if (!rxs) continue;
                const isSb = (rxs.id === 'mvu-status-bar') ||
                  ((rxs.findRegex || rxs.find_regex || '').indexOf('StatusPlaceHolder') >= 0 &&
                    (rxs.markdownOnly || (rxs.destination && rxs.destination.display)) &&
                    !(rxs.promptOnly || (rxs.destination && rxs.destination.prompt)));
                if (isSb && (rxs.replaceString || rxs.replace_string)) {
                  customSb = rxs.replaceString || rxs.replace_string;
                  break;
                }
              }
              if (customSb) {
                // 解包 ``` 围栏（saveStatusBarToCard 用 ``` 包裹，_tavernWriteRegexScripts 会重新包裹）
                // ⚠️修复：原先 /\n?```$/m 带 m 标志会匹配 HTML 内部任何"行尾```"（如 script 里嵌套反引号），
                // 导致只删到内部位置、尾部```残留进酒馆。改为无 m 标志只匹配整体首行/末行
                statusBarHtml = customSb
                  .replace(/^\s*```[a-zA-Z]*[ \t]*\r?\n/, '')   // 只剥开头的 ``` 语言行
                  .replace(/\r?\n?[ \t]*```\s*$/, '')            // 只剥结尾的 ```
                  .trim();
              }
              // 4c-2. 兜底：AI 完全没生成状态栏时，用统一模板生成默认状态栏（保证写入酒馆不缺状态栏）
              if (!statusBarHtml) statusBarHtml = generateMvuStatusBarHtml(charNames);
              await _tavernWriteRegexScripts(S.cardData.name, statusBarHtml, (S.cardData.extensions && Array.isArray(S.cardData.extensions.regex_scripts)) ? S.cardData.extensions.regex_scripts : [], { auto: true });
            }

            // ===== 步骤4.4：EJS 提示词模板插件（检测到 EJS 内容时写入酒馆）=====
            _step = '步骤4.4 EJS提示词模板插件';
            // 与 MVU 不同的是：EJS 可能在无 MVU 的卡里单独存在，所以这段独立于 hasMVU 判断
            if (_hasEjsContent(S.cardData)) {
              ensureEjsPluginScriptInCardData(S.cardData);
              try {
                await _tavernWriteScript(S.cardData.name, EJS_PLUGIN_SCRIPT);
                if (WRITER_DEBUG) console.log('[写卡诊断] 步骤4.4 EJS 提示词模板插件已写入');
              } catch (_ejsWErr) {
                console.warn('[我的写卡器] EJS 提示词模板插件写入失败:', _ejsWErr && _ejsWErr.message);
                _saveWarnings.push('EJS 插件：' + (_ejsWErr && _ejsWErr.message || '写入失败'));
              }
            }

            // ===== 步骤4.5：前端界面正则（[界面]正文美化 + [界面]页面名称 结构化面板）=====
            _step = '步骤4.5 前端界面正则';
            // ⚠️修复：此前写入酒馆只处理 MVU 正则，前端正则从未写入，导致酒馆里看不到正文美化/数据面板效果。
            // 前端世界书条目已随 entries（步骤5 _tavernWriteWorldbook）写入，这里补写正则。
            {
              const _feRxAll = (S.cardData.extensions && Array.isArray(S.cardData.extensions.regex_scripts)) ? S.cardData.extensions.regex_scripts : [];
              const frontendRxList = _feRxAll.filter(function(r) {
                if (!r) return false;
                return (r.id === 'frontend-beautify') ||
                  ((r.id || '').indexOf('frontend-structured-') === 0) ||
                  ((r.scriptName || '').indexOf('[界面]') === 0);
              });
              if (frontendRxList.length > 0) {
                await _tavernWriteFrontendRegexes(S.cardData.name, frontendRxList, { auto: true });
              }
            }

            // ===== 步骤4.6：用户自定义脚本全量写入（tavern_helper.scripts 除已单独写入的 mvu-schema/MVU runtime/EJS 插件外）=====
            _step = '步骤4.6 自定义脚本写入';
            // ★修复"用户自己做的脚本写入酒馆不显示"：此前完整流程只写 EJS 插件/mvu-schema，其他自定义脚本从未写入酒馆
            {
              const _allScripts = (S.cardData.extensions && S.cardData.extensions.tavern_helper && Array.isArray(S.cardData.extensions.tavern_helper.scripts)) ? S.cardData.extensions.tavern_helper.scripts : [];
              const _skipIds = {};
              _skipIds['mvu-schema'] = 1;
              _skipIds['961f366d-e403-45c2-8155-3d14ec86de53'] = 1; // MVU runtime
              _skipIds[EJS_PLUGIN_SCRIPT_ID] = 1;
              let _customScriptWrote = 0;
              for (let _si2 = 0; _si2 < _allScripts.length; _si2++) {
                const _sc = _allScripts[_si2];
                if (!_sc || typeof _sc !== 'object') continue;
                const _scId = String(_sc.id || '');
                if (_skipIds[_scId]) continue;
                try {
                  await _tavernWriteScript(S.cardData.name, _sc);
                  _customScriptWrote++;
                } catch (_scErr) {
                  console.warn('[我的写卡器] 自定义脚本写入失败:', _sc.name || _scId, _scErr && _scErr.message);
                  _saveWarnings.push('脚本「' + (_sc.name || _scId || '未命名') + '」：' + (_scErr && _scErr.message || '写入失败'));
                }
              }
              if (_customScriptWrote > 0 && WRITER_DEBUG) console.log('[写卡诊断] 步骤4.6 自定义脚本已写入：' + _customScriptWrote + ' 个');
            }

            // ===== 步骤4.7：非 MVU 卡的自定义正则写入（MVU 卡已在 4c 随固定6条一起写）=====
            _step = '步骤4.7 自定义正则写入';
            // ★修复"用户自己做的正则写入酒馆不显示"：自定义正则此前只在 hasMVU 分支写入，非 MVU 卡不写
            if (!hasMVU) {
              const _customRxOnly = (S.cardData.extensions && Array.isArray(S.cardData.extensions.regex_scripts)) ? S.cardData.extensions.regex_scripts : [];
              if (_customRxOnly.length > 0) {
                await _tavernWriteCustomRegexes(S.cardData.name, _customRxOnly, { auto: true });
                if (WRITER_DEBUG) console.log('[写卡诊断] 步骤4.7 自定义正则已写入：' + _customRxOnly.length + ' 条');
              }
            }

            // ===== 步骤5：写入世界书条目 =====
            _step = '步骤5 写入世界书';
            if (entries.length > 0) {
              await _tavernWriteWorldbook(worldbookName, entries);
            }
            if (WRITER_DEBUG) console.log('[写卡诊断] 步骤5 世界书已写入：' + worldbookName + '，共 ' + entries.length + ' 条');

            // ===== 步骤6：切换到角色卡 =====
            _step = '步骤6 切换角色卡';
            await _tavernSwitchToCharacter(S.cardData.name);
            if (WRITER_DEBUG) console.log('[写卡诊断] 步骤6 已切换到角色卡');

            // ===== 步骤7：将世界书绑定到当前角色卡（修复：世界书不关联到角色卡）=====
            // 必须在切换到角色卡之后调用，使该角色卡成为 current，rebindCharWorldbooks('current') 才能生效
            _step = '步骤7 绑定世界书到角色卡';
            if (entries.length > 0) {
              try {
                await _tavernBindWorldbookToChar(worldbookName, S.cardData.name);
              } catch (_be) {
                console.warn('[我的写卡器] 世界书关联角色卡失败:', _be && _be.message);
                _saveWarnings.push('世界书绑定：' + (_be && _be.message || '失败'));
              }
            }

            const mvuTip = hasMVU ? '（MVU变量系统已写入：bundle.js+变量结构脚本+世界书条目+正则1-5+正则6状态栏+开场白占位符）' : '';
            // ★修复"写入酒馆看不到"：自定义脚本/正则已全量写入，但酒馆助手脚本需角色加载/页面刷新才注册显示
            const _customAssetsExist = (
              (S.cardData.extensions && S.cardData.extensions.tavern_helper && Array.isArray(S.cardData.extensions.tavern_helper.scripts) && S.cardData.extensions.tavern_helper.scripts.length > 0) ||
              (S.cardData.extensions && Array.isArray(S.cardData.extensions.regex_scripts) && S.cardData.extensions.regex_scripts.length > 0)
            );
            if (_saveWarnings.length > 0) {
              showToast('⚠️ 角色卡主体已写入，但有 ' + _saveWarnings.length + ' 项资产失败：\n' +
                _saveWarnings.slice(0, 5).join('\n') +
                (_saveWarnings.length > 5 ? '\n…还有 ' + (_saveWarnings.length - 5) + ' 项' : '') +
                '\n\n请修复后重新写入；本次写入内容可用「导出角色卡 JSON」备份。',
                'warning', 12000, { detail: _saveWarnings.join('\n') });
            } else {
              showToast('✅ 角色卡已成功写入酒馆' + mvuTip + (_customAssetsExist ? '；若酒馆未即时显示，刷新页面或切换角色后生效' : ''), 'success', 6000);
            }
            // ★v3.1.36 偏好开关：写入酒馆成功后自动关闭写卡器并在酒馆打开该角色（默认关，opt-in；写入失败走 catch 不关闭）
            if (S._cwImportOpenChar) {
              try {
                await _cwOpenCharacterInTavern(S.cardData.name);
                try { _cwHintOutside('✅ 已写入酒馆，正在打开角色「' + S.cardData.name + '」…'); } catch (_iocHintErr) {}
              } catch (_iocOpenErr) {
                console.warn('[写卡器] 自动打开角色失败：', _iocOpenErr && _iocOpenErr.message);
                try { _cwHintOutside('已写入酒馆，但自动打开角色失败，可在酒馆角色列表手动打开'); } catch (_iocHint2Err) {}
              }
              try { closeModal(true); } catch (_iocCloseErr) {}
            }
          } catch (e) {
            // ★v186.1 错误定位增强：精确步骤追踪（_step 在各步骤前赋值），报错直接显示卡在哪一步，
            //   Console 输出完整堆栈方便回传精确定位（替代旧"API步骤/构建步骤"正则盲猜）
            console.error('[我的写卡器] 写入酒馆失败（' + _step + '）:', e);
            showToast('保存失败（' + _step + '）: ' + (e.message || String(e)), 'error', 8000);
          } finally {
            if (saveBtn) {
              saveBtn.disabled = false;
              saveBtn.innerHTML = originalHTML;
            }
          }
        };
}

export async function run(E) {


        // showJsonModal 已移除：导出功能改为直接写入酒馆角色卡（见 saveCharacter）

        // ===== 关闭钩子：flush 未消费的 dirty → 置 sessionAlive=false → 清定时器（E2/E3）=====
        try {
          const _cwBeforeCloseFn = function() {
            E._flush();                 // ⚠️必须在 _sessionAlive=false 之前，否则会短路丢最后一次编辑（D1）
            try { E._writeUnloadSnapshotSync('before-close'); } catch (_closeSnapErr) {}
            try { E.finishStreamPreview(); } catch (_closeSpErr) {}
            E._sessionAlive = false;
            E.clearSessionTimers();
          };
          window.__cwBeforeClose = _cwBeforeCloseFn;
          // ★v329.2：closeModal 从动态 iframe 的 contentWindow 调这个钩子，必须同步挂到 iframe。
          try { _cwMountGlobal('__cwBeforeClose', _cwBeforeCloseFn); } catch (_mountCloseHookErr) {}
          try { if (E.doc && E.doc.defaultView) E.doc.defaultView.__cwBeforeClose = _cwBeforeCloseFn; } catch (_directCloseHookErr) {}
        } catch (_eHook) {}

        // ★v321.2 退出/切后台兜底保存（移动端 WebView 常直接杀页面，X 按钮根本来不及点）
        try {
          let _lastExitSave = 0;
          const _flushOnExit = function() {
            // 切前后台可能连续触发：1.5s 内只写一次，避免大卡反复全量写导致卡顿
            const _now = Date.now();
            if (_now - _lastExitSave < 1500) return;
            _lastExitSave = _now;
            try { E._flush(); } catch (_f1) {}
            try { E._writeUnloadSnapshotSync('pagehide'); } catch (_fSnap) {}
            try { E.saveToStorage(); } catch (_f2) {}
          };
          window.addEventListener('pagehide', _flushOnExit);
          document.addEventListener('visibilitychange', function() {
            try { if (document.visibilityState === 'hidden') _flushOnExit(); } catch (_v1) {}
          });
          try {
            if (window.parent && window.parent !== window) {
              window.parent.addEventListener('pagehide', _flushOnExit);
              try {
                window.parent.document.addEventListener('visibilitychange', function() {
                  try { if (window.parent.document.visibilityState === 'hidden') _flushOnExit(); } catch (_v2) {}
                });
              } catch (_p2) {}
            }
          } catch (_p1) {}
        } catch (_exitBind) {}


        // ★ 修复 Bug1：每次打开时强制渲染欢迎页，独立 try-catch 保证后续步骤不受前序失败影响
        try { if (E.doc && E.doc.body) E.doc.body.innerHTML = ''; } catch (_preClear) {}
  try {
          if (typeof E.activeTab !== 'undefined') E.activeTab = 'card';
          if (typeof E.currentTab !== 'undefined') E.currentTab = 'card';
          if (typeof window !== 'undefined') window.__tab_activeTab = 'card';
        } catch (_tabReset) {}
  try {
          E.renderWelcome();
          // 渲染校验：DOM 里必须有 .welcome 容器，否则说明渲染失败
          let _welcomeCheck = E.doc.querySelector('.welcome');
          // ★ 修复 Bug1：首次渲染失败时清空 body 后重试一次（应对极端情况下 DOM 残留冲突）
          if (!_welcomeCheck) {
            console.warn('[写卡诊断] 欢迎页首次渲染失败，清空 body 后重试');
            try { E.doc.body.innerHTML = ''; } catch (_clr) {}
            E.renderWelcome();
            _welcomeCheck = E.doc.querySelector('.welcome');
          }
          if (!_welcomeCheck) throw new Error('renderWelcome 未产出 .welcome 容器（含重试）');
          // ★ 修复 Bug1：防御性清理残留聊天界面元素（禁止"打开即进入聊天"）
          const _strayChat = E.doc.querySelector('.chat-panel, .chat-messages, .chat-input-area');
          if (_strayChat) {
            console.warn('[写卡诊断] 检测到残留聊天界面元素，强制清空 body 后重渲染欢迎页');
            try { E.doc.body.innerHTML = ''; } catch (_clr2) {}
            E.renderWelcome();
          }
          if (WRITER_DEBUG) console.log('[写卡诊断] 欢迎页已强制渲染，当前状态=welcome');
        } catch (_welcomeErr) {
          console.error('[我的写卡器] renderWelcome 异常，触发纯净兜底:', _welcomeErr);
          try {
            E.doc.body.innerHTML =
              '<div class="app"><div class="topbar"><div class="topbar-left">' +
              '<h1>' + svgIcon('bolt', 18, 'topbar-ic') + ' 我的写卡器</h1></div>' +
              '<div class="topbar-right"><button class="icon-btn icon-btn-square danger" id="closeBtn">' +
              svgIcon('close', 16) + '</button></div></div>' +
              '<div class="welcome"><h2>我的写卡器</h2>' +
              '<p>欢迎页渲染异常。请关闭后重开，或刷新酒馆页面。</p></div></div>';
            const _cb = E.doc.getElementById('closeBtn');
            if (_cb) _cb.addEventListener('click', closeModal);
          } catch (_e2) {}
        }
}
