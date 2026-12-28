import { S } from '../core/state.js';
import { _renderFeedbackButtons } from '../harness/render.js';
import { _SPILL_THRESHOLD, _hSpillWrap } from '../harness/report.js';
import { CwRender, fmtBubble, renderHtmlToIframe } from './cwrender.js';
import { cpSectionStates, escHtml } from './preview.js';
import { _cwReasoningByMsg, _cwThinkOpenByMsg, _spBindThinkRow, _spBuildThinkRow } from './think-row.js';
import { normalizeMvuEntryContentForView } from '../st/tavern-worldbook.js';
import { getEntryTemplate } from '../worldbook/infer.js';


  // ★v317：思考不再来自消息文本解析——msg.reasoning 走独立通道，渲染时在正文前
  //   输出 deepseek-harness ReasoningRow 1:1 移植的思考行（data-state=ok，初始折叠）。
  export function renderMessageSections(sections, msgIdx, reasoning) {
    let _thinkHtml = '';
    // dsh: 空块判定用 trim（hasNonWhitespace），正文保留原始文本（「omits blank blocks without trimming body text」）
    // ★3.1.28：reasoning 缺省时回退 msgIdx 缓存（摘要合并重绘等调用方可能漏传），且绝不用空值覆盖已有缓存
    let _reasoning;
    if (reasoning == null) {
      _reasoning = (msgIdx != null && typeof msgIdx === 'number' && _cwReasoningByMsg['m' + msgIdx]) ? String(_cwReasoningByMsg['m' + msgIdx]) : '';
    } else {
      _reasoning = String(reasoning);
      // ★v317：msgIdx→reasoning 缓存（bindSectionToggles 折叠切换重渲染时取用，避免思考行丢失）
      if (msgIdx != null && typeof msgIdx === 'number') {
        try { _cwReasoningByMsg['m' + msgIdx] = _reasoning; } catch (_rcErr) {}
      }
    }
    if (S._cwShowReasoning && _reasoning.trim()) {
      // ★v317：重渲染恢复展开状态（dsh 测试：保留已展开的思考行）
      let _thinkOpen = false;
      if (msgIdx != null && typeof msgIdx === 'number') _thinkOpen = !!_cwThinkOpenByMsg['m' + msgIdx];
      let _thinkDur = 0;
      try {
        const _msgs = getCurrentMessages();
        const _mm = (msgIdx != null && msgIdx >= 0) ? _msgs[msgIdx] : null;
        if (_mm && _mm.reasoningMs) _thinkDur = Math.max(1, Math.round(Number(_mm.reasoningMs) / 1000));
      } catch (_tdErr) {}
      _thinkHtml = _spBuildThinkRow(_reasoning, false, _thinkOpen, _thinkDur);
    }
    // 🐛修复：单段长文本（>200字）也用折叠包裹，让用户可以缩放
    // 之前只有多段才折叠，导致第一句话（欢迎语）等单段长文本无法缩放
    if (!sections || (sections.length === 1 && sections[0].type === 'content' && sections[0].content.length <= 200)) {
      let _shortHtml = _thinkHtml + fmtBubble(sections ? sections[0].content : '');
      // ★v202 feedback：短消息也加反馈按钮
      try {
        if (msgIdx != null && typeof msgIdx === 'number') _shortHtml += _renderFeedbackButtons(msgIdx);
      } catch (_) {}
      return _shortHtml;
    }
    // ★v329.53：消息里只要有 think 折叠段，前后的短正文就内联显示，
    //   避免出现「后文…」这种只有几个字的独立“正文”折叠条。
    const _hasThinkSec = sections.some(function(s) { return s && s.type === 'think'; });
    let html = _thinkHtml;
    sections.forEach(function(sec, idx) {
      // ★v3.1.23：关闭「显示思考内容」时，旧 <thinking> 解析出的 think 分区也不渲染
      if (sec.type === 'think' && !S._cwShowReasoning) return;
      if (_hasThinkSec && sec.type === 'content' && String(sec.content || '').length <= 500) {
        try { html += '<div class="cp-inline-text">' + fmtBubble(sec.content) + '</div>'; } catch (_inlErr) {}
        return;
      }
      // 迭代1·E4：stateKey 由 msgIdx 决定（不再用随机 msgId），rerenderChatMessages 重放后仍能命中
      const stateKey = 'm' + (msgIdx == null ? 'x' : msgIdx) + '-' + idx;
      // ★气泡=酒馆一致性：MVU 操作块在 label 分支里计算最终生效版本，preview 与正文都用它
      let _opDisplay = null;
      // ========== 默认折叠（★v283 用户要求：回答结束后全部自动折叠，不要展开态）==========
      //   所有分段初次渲染都收起，只显示标题/预览行；点击标题展开。
      //   cpSectionStates[key]: undefined=默认(折叠), true=用户展开, false=用户收起
      // ★v3.1.23：默认展开正文开关开启时，仅「正文」分区默认展开；代码/操作块/思考仍保持折叠
      const _isBodySec = !sec.type || sec.type === 'content';
      // ★3.2.5：标出「是否代码围栏 / 是否 yaml」；yaml 走下面 flat 分支直接平铺，不参与折叠
      const _isCodeSec = sec.type === 'code';
      const _isYamlSec = _isCodeSec && /^ya?ml$/i.test(String(sec.lang || '').trim());
      const _defaultCollapsed = (S._cwDefaultExpandBody && _isBodySec) ? false : true;
      // ★3.2.5/3.2.6：只有 yaml 恒展开——它走下面的 flat 分支，不参与折叠/展开这回事；
      //   其它代码围栏（json/js/html/无标记）保持 3.1.66 原行为：默认折叠、点一下可展开、再点可收起。
      const isCollapsed = _isYamlSec ? false : ((cpSectionStates[stateKey] === undefined) ? _defaultCollapsed : (cpSectionStates[stateKey] !== true));
      let icon, label, cls;
      if (sec.type === 'code' && sec.lang === 'execnotes') {
        icon = '📋';
        label = '执行结果';
        cls = 'cp-section-execnotes';
      } else if (sec.type === 'code') {
        icon = '{}';
        label = escHtml(sec.lang || '代码');
        cls = 'cp-section-code';
      } else if (sec.type === 'opblock') {
        icon = '📝';
        cls = 'cp-section-opblock';
        // 从:::行提取操作类型作为label
        // ⚠️ XSS修复：label 来自 AI 输出的 ::: 行剩余文本，必须转义后再拼接
        const opMatch = (sec.content || '').match(/^:::\s*(upsert|update|delete|set|rename)\s+([^\n\r]*)/i);
        if (opMatch) {
          // ★体验：script:xxx 操作块显示为"脚本:xxx"（变量结构脚本等），比裸 script: 前缀直观
          // ★自由正则协议：regex:xxx 操作块显示为"正则:xxx"，与脚本同级直观展示
          let _opName = (opMatch[2] || '').trim();
          if (/^script:/i.test(_opName)) _opName = '脚本:' + _opName.replace(/^script:\s*/i, '');
          else if (/^regex:/i.test(_opName)) _opName = '正则:' + _opName.replace(/^regex:\s*/i, '');
          label = escHtml(opMatch[1] + ' ' + _opName);
        } else {
          label = '操作块';
        }
        // ★气泡=酒馆一致性（用户实况"气泡里的和写入酒馆的内容感觉不一样"）：AI 原始输出是草稿，
        //   落库会规范化——第4/5条固定模板强制、InitVar 剥根键/围栏、meta 模板纠正。
        //   气泡 MVU 操作块改显示"最终生效版本"（与酒馆/导出一致），所见即所得。
        //   script: 操作块与普通条目操作块保持 AI 原文显示。
        _opDisplay = sec.content;
        try {
          const _opLines = String(sec.content || '').split(/\r?\n/);
          const _opHm = (_opLines[0] || '').match(/^:::\s*(upsert|update|delete|set|rename)\s+([^\n\r]*)/i);
          if (_opHm) {
            const _opCmtRaw = String(_opHm[2] || '').trim();
            if (!/^script:/i.test(_opCmtRaw)) {
              const _opTmpl = getEntryTemplate(_opCmtRaw);
              const _isMvuTmpl = _opTmpl && (
                /^\[initvar\]/i.test(_opCmtRaw) || _opCmtRaw === '变量列表' || _opCmtRaw === '变量当前状态' ||
                _opCmtRaw.indexOf('变量更新规则') >= 0 || _opCmtRaw.indexOf('变量输出格式') >= 0 ||
                _opCmtRaw.indexOf('变量输出格式强调') >= 0 || _opCmtRaw.indexOf('状态栏') >= 0 ||
                _opCmtRaw.indexOf('占位') >= 0 || _opCmtRaw.indexOf('StatusPlaceHolder') >= 0 ||
                _opCmtRaw.indexOf('状态变量输出') >= 0);
              if (_isMvuTmpl) {
                // 剥离 meta 行取正文（AI 写的 meta 不采用，改显示模板生效值）
                const _metaRe = /^(constant|selective|position|depth|order|insertion_order|enabled|match_whole_words|use_regex|role|scan_depth|probability|useProbability|keys|secondary_keys|group|group_weight|prevent_recursion|exclude_recursion|delay_until_recursion|sticky|cooldown|delay)\s*[=:]\s*\S+/i;
                const _bodyParts = [];
                for (let _li = 1; _li < _opLines.length; _li++) {
                  const _ln = _opLines[_li];
                  if (/^:::\s*$/.test(_ln.trim())) break;
                  if (_metaRe.test(_ln)) continue;
                  _bodyParts.push(_ln);
                }
                let _opContent = _bodyParts.join('\n').trim();
                const _norm = normalizeMvuEntryContentForView(_opCmtRaw, _opContent);
                if (_norm.content != null) _opContent = _norm.content;
                // 重建显示：::: 行 + 模板 meta 行 + 规范化正文（与落库一致）
                const _metaLines = [];
                if (_opTmpl.constant === true) _metaLines.push('constant=true');
                if (_opTmpl.selective === true) _metaLines.push('selective=true');
                if (_opTmpl.position !== undefined) _metaLines.push('position=' + _opTmpl.position);
                if (_opTmpl.depth !== undefined) _metaLines.push('depth=' + _opTmpl.depth);
                if (_opTmpl.order !== undefined) _metaLines.push('order=' + _opTmpl.order);
                if (_opTmpl.enabled !== undefined) _metaLines.push('enabled=' + (_opTmpl.enabled ? 'true' : 'false'));
                _opDisplay = _opLines[0] + '\n' + _metaLines.join('\n') + (_opContent ? ('\n' + _opContent) : '') + '\n:::';
              }
            }
          }
        } catch (_opNormErr) {}
      } else if (sec.type === 'think') {
        icon = '💭';
        label = '思考';
        cls = 'cp-section-think';
      } else if (sec.type === 'tag') {
        icon = '🏷️';
        label = '&lt;' + escHtml(sec.tag) + '&gt;';
        cls = 'cp-section-tag';
      } else {
        icon = '答';
        label = '正文';
        cls = 'cp-section-content';
      }
      // ★v317：折叠预览统一取正文/操作块首段（思考预览由 ReasoningRow 摘要承担）
      let preview;
      preview = String(_opDisplay != null ? _opDisplay : (sec.content || '')).slice(0, 80).replace(/&/g, '&amp;').replace(/</g, '&lt;');
      // ★3.1.44：「默认展开正文」开启时，正文分区直接平铺、不渲染折叠条（用户明确要求）；
      //   代码/操作块/思考/标签等其他分区仍走原折叠逻辑，不受开关影响。
      if (S._cwDefaultExpandBody && _isBodySec) {
        html += '<div class="cp-section cp-section-content cp-section-flat">';
        html += '<div class="cp-section-body">' + fmtBubble(sec.content) + '</div>';
        html += '</div>';
        return;
      }
      if (_isYamlSec) {
        // ★3.2.5：yaml 变量块直接平铺渲染——无 header、无 preview、无 toggle，手动折叠对它无效
        const _yamlHtml = String(sec.content || '').replace(/&/g, '&amp;').replace(/</g, '&lt;');
        html += '<div class="cp-section cp-section-code cp-section-flat cp-section-yaml">';
        html += '<div class="cp-section-body">' + _yamlHtml + '</div>';
        html += '</div>';
        return;
      }
      html += '<div class="cp-section ' + cls + '">';
      html += '<div class="cp-section-header" data-section-key="' + stateKey + '" data-lang="' + escHtml(sec.lang || '') + '" data-collapsed="' + (isCollapsed ? 'true' : 'false') + '">';
      html += '<span class="cp-section-icon">' + icon + '</span>';
      html += '<span class="cp-section-label">' + label + '</span>';
      if (isCollapsed && preview) html += '<span class="cp-section-preview">' + preview + '...</span>';
      html += '<span class="cp-section-toggle">' + (isCollapsed ? '展开' : '收起') + '</span>';
      html += '</div>';
      if (!isCollapsed) {
        if (sec.type === 'code' && sec.lang === 'execnotes') {
          // 按行渲染：失败/警告行置顶并加红/琥珀背景，成功行绿色
          const _lines = String(sec.content || '').split(/\r?\n/);
          let _bodyHtml = '';
          _lines.forEach(function(ln) {
            const _t = ln.trim();
            if (!_t) { _bodyHtml += '<div style="height:4px"></div>'; return; }
            if (/^❌|失败|未生效|未命中|未识别|校验失败/.test(_t)) {
              _bodyHtml += '<div class="exec-line exec-fail">' + escHtml(_t) + '</div>';
            } else if (/^✅/.test(_t)) {
              _bodyHtml += '<div class="exec-line exec-ok">' + escHtml(_t) + '</div>';
            } else if (/^⚠️|警告/.test(_t)) {
              _bodyHtml += '<div class="exec-line exec-warn">' + escHtml(_t) + '</div>';
            } else if (/^【|^(❌|✅)\s|项）：$/.test(_t)) {
              _bodyHtml += '<div class="exec-line exec-title">' + escHtml(_t) + '</div>';
            } else {
              _bodyHtml += '<div class="exec-line">' + escHtml(_t) + '</div>';
            }
          });
          html += '<div class="cp-section-body">' + _bodyHtml + '</div>';
        } else if (sec.type === 'code' && /<(?:!doctype|html|body|head|div|span|script|style|iframe|svg|section|p|a|ul|ol|li|table|img|button|pre|code)\b/i.test(sec.content || '') && (sec.lang === 'html' || sec.lang === '')) {
          // ★ HTML 代码块：直接渲染成 iframe（状态栏 / 前端界面 等），而不是显示源码文本
          const _rendered = renderHtmlToIframe(sec.content);
          if (_rendered) {
            html += '<div class="cp-section-body">' + _rendered + '</div>';
          } else {
            // 内容过短 / 渲染失败 → 回退显示源码，防止丢内容
            const esc = sec.content.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
            html += '<div class="cp-section-body">' + esc + '</div>';
          }
        } else if (sec.type === 'code') {
          const esc = sec.content.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
          html += '<div class="cp-section-body">' + esc + '</div>';
        } else if (sec.type === 'tag') {
          const _tagEsc = String(sec.content || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
          html += '<div class="cp-section-body"><pre class="cp-opblock-pre" style="margin:0;border:none;padding:0;white-space:pre-wrap;word-break:break-word">' + _tagEsc + '</pre></div>';
        } else if (sec.type === 'opblock') {
          // 操作块：转义后等宽字体显示（MVU 条目显示最终生效版本，与酒馆/导出一致）
          const opRaw = String(_opDisplay != null ? _opDisplay : (sec.content || ''));
          const opEsc = opRaw.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
          // ★v202 spill：操作块内容超阈值自动折叠预览+展开全文
          if (opRaw.length > _SPILL_THRESHOLD) {
            const _spill = _hSpillWrap(opRaw, '全文 ' + opRaw.length + ' 字符');
            html += '<div class="cp-section-body">' +
              '<div class="spill-block" role="button" tabindex="0" aria-expanded="false" onclick="this.setAttribute(\'data-open\',this.getAttribute(\'data-open\')===\'true\'?\'false\':\'true\');this.setAttribute(\'aria-expanded\',this.getAttribute(\'data-open\')===\'true\'?\'true\':\'false\')" onkeydown="if(event.key===\'Enter\'||event.key===\' \'){event.preventDefault();this.click();}">' +
              '<div class="spill-preview"><pre class="cp-opblock-pre" style="margin:0;border:none;padding:0">' + _spill.preview.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;') + '</pre></div>' +
              '<div class="spill-full"><pre class="cp-opblock-pre" style="margin:0;border:none;padding:0">' + opEsc + '</pre></div>' +
              '<div class="spill-toggle"><span>' + _spill.label + '</span> <span>▾</span></div>' +
              '</div></div>';
          } else {
            html += '<div class="cp-section-body"><pre class="cp-opblock-pre">' + opEsc + '</pre></div>';
          }
        } else {
          html += '<div class="cp-section-body">' + fmtBubble(sec.content) + '</div>';
        }
      }
      html += '</div>';
    });
    // ★v202 feedback：assistant 消息末尾加 👍/👎 反馈按钮
    try {
      if (msgIdx != null && typeof msgIdx === 'number') {
        html += _renderFeedbackButtons(msgIdx);
      }
    } catch (_fbRenderErr) {}
    return html;
  }

export function bindSectionToggles(container) {
    if (!container) return;
    const headers = container.querySelectorAll('.cp-section-header');
    for (let i = 0; i < headers.length; i++) {
      (function(h) {
        h.addEventListener('click', function(e) {
          const key = h.getAttribute('data-section-key');
          if (!key) return;
          // 当前是否收起：以本次渲染写进 DOM 的状态为准（v282 起正文/操作块默认展开）
          const wasCollapsed = h.getAttribute('data-collapsed') === 'true';
          // 切换：收起→展开(true)，展开→收起(false)
          cpSectionStates[key] = wasCollapsed ? true : false;
          // ⚠️泄漏修复：msgId 含 Date.now()+random，rerenderChatMessages 重放会生成全新 id，
          // 旧键永不清理导致无界增长。超过上限时清掉最早的键
          const _cpKeys = Object.keys(cpSectionStates);
          if (_cpKeys.length > 500) {
            for (let _ck = 0; _ck < _cpKeys.length - 400; _ck++) delete cpSectionStates[_cpKeys[_ck]];
          }
          const msgEl = h.closest('.chat-msg');
          if (msgEl) {
            const msgIdx = parseInt(msgEl.getAttribute('data-msg-index'), 10);
            const bubble = msgEl.querySelector('.bubble');
            const raw = bubble ? bubble.getAttribute('data-raw-text') : '';
            if (bubble && raw) {
              // ★v317：重渲染时携带 reasoning 缓存（思考行不因折叠切换丢失）
              const _reasoning = (msgEl && !isNaN(msgIdx) && _cwReasoningByMsg['m' + msgIdx]) ? _cwReasoningByMsg['m' + msgIdx] : undefined;
              const secs = CwRender.parseSections(raw);
              bubble.innerHTML = renderMessageSections(secs, isNaN(msgIdx) ? -1 : msgIdx, _reasoning);
              bindSectionToggles(bubble);
              // ★v317：重渲染后重新绑定思考行交互（deepseek-harness expandOnRowClick）
              const _trs = container.querySelectorAll('.dsh-think-row');
              for (let _ti = 0; _ti < _trs.length; _ti++) {
                try { _spBindThinkRow(_trs[_ti], _reasoning || '', container.ownerDocument); } catch (_tbErr) {}
              }
            }
          }
        });
      })(headers[i]);
    }
  }

