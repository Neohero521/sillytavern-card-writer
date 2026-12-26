import { safeStr } from '../core/errors.js';
import { cwTrimThinkOpMarkers } from '../core/validate.js';
import { buildPreviewMockScript, getStatDataForRender, parseStatusblock } from './preview.js';
import { svgIcon } from '../ui/icons.js';
export const CwRender = (function () {
  // ★v329.53：把成对的 <think…>…</think…> 抽成可折叠的「思考」段。
  //   规则（用户确认）：开标签以 <think 开头、闭标签以 </think 开头，后面任意字符都算，
  //   按最近一个未闭合的开标签配对；代码围栏（```）里的 think 标签不参与折叠。
  //   未闭合（还没有 </think…>）时保持普通正文，闭合后自动变折叠段。
  function _thinkFenceRanges(src) {
    const ranges = [];
    const re = /```[\s\S]*?(?:```|$)/g;
    let m;
    while ((m = re.exec(src)) !== null) {
      ranges.push([m.index, m.index + m[0].length]);
      if (m[0].length === 0) re.lastIndex++;
    }
    return ranges;
  }
  function _thinkPosInRanges(pos, ranges) {
    for (let i = 0; i < ranges.length; i++) {
      if (pos >= ranges[i][0] && pos < ranges[i][1]) return true;
    }
    return false;
  }
  function splitThinkBlocks(text) {
    const src = String(text || '');
    if (!/<think/i.test(src)) return src ? [{ type: 'content', content: src }] : [];
    const fences = _thinkFenceRanges(src);
    const tokRe = /<\/?think[^<>]*>/gi;
    const out = [];
    const stack = [];
    let last = 0;
    let m;
    while ((m = tokRe.exec(src)) !== null) {
      // 代码围栏里的 think 标签一律当普通文本
      if (_thinkPosInRanges(m.index, fences)) continue;
      const isClose = m[0].charAt(1) === '/';
      if (!isClose) {
        stack.push({ start: m.index, end: m.index + m[0].length });
        continue;
      }
      if (!stack.length) continue; // 孤立的闭标签，保持原文
      const open = stack.pop();
      if (stack.length) continue; // 嵌套：只折叠最外层，内部标签作为文本保留
      if (open.start > last) {
        const before = src.slice(last, open.start);
        if (before.trim()) out.push({ type: 'content', content: before });
      }
      const inner = src.slice(open.end, m.index);
      if (inner.trim()) out.push({ type: 'think', content: inner.trim() });
      last = m.index + m[0].length;
    }
    if (last < src.length) {
      const after = src.slice(last);
      if (after.trim()) out.push({ type: 'content', content: after });
    }
    return out;
  }
  function parseMessageSections(text) {
    text = cwTrimThinkOpMarkers(safeStr(text));
    const sections = [];
    // ★v317：思考不再由消息文本解析——reasoning 走独立通道（msg.reasoning），
    //   由 renderMessageSections 在正文前渲染 deepseek-harness 思考行（ReasoningRow 1:1）；
    //   正文按 dsh 语义就是普通文本：不再识别任何思考标签/裸文本思考/编号思考段。
    // ★v329.53：先拆 think 段，再进入代码块/操作块拆分；think 内容里即使有围栏也整段保留
    const _thinkSections = splitThinkBlocks(text.trim());
    _thinkSections.forEach(function(_ts) { sections.push(_ts); });

    // 对 content section 进一步拆分代码块
    const expanded = [];
    sections.forEach(function(sec) {
      if (sec.type !== 'content') {
        expanded.push(sec);
        return;
      }
      const codeRe = /```(\w*)\s*\n?([\s\S]*?)```/g;
      let lastPos = 0,
        m2;
      while ((m2 = codeRe.exec(sec.content)) !== null) {
        if (m2.index > lastPos) {
          const before2 = sec.content.slice(lastPos, m2.index).trim();
          if (before2) expanded.push({
            type: 'content',
            content: before2
          });
        }
        // ★v279（用户实况）：AI 有时用 ```html 包住普通说明文字（不是代码），
        //   旧逻辑一律当代码块 → 气泡里出现一个「html」折叠条，把这段文字藏起来。
        //   规则：lang=html 但正文里没有任何 HTML 标签 → 视为普通正文（去掉围栏，按 content 渲染）；
        //   真的含标签才当代码/iframe。
        const _lang = String(m2[1] || '');
        const _body = m2[2] || '';
        const _looksHtml = /<(?:!doctype|html|body|head|div|span|script|style|iframe|svg|section|p|a|ul|ol|li|table|img|button|pre|code)\b/i.test(_body);
        if (/^html$/i.test(_lang) && !_looksHtml) {
          const _plain = String(_body).trim();
          if (_plain) expanded.push({
            type: 'content',
            content: _plain
          });
        } else {
          expanded.push({
            type: 'code',
            content: _body,
            lang: _lang
          });
        }
        lastPos = m2.index + m2[0].length;
      }
      if (lastPos < sec.content.length) {
        const after2 = sec.content.slice(lastPos).trim();
        if (after2) expanded.push({
          type: 'content',
          content: after2
        });
      }
    });
    // 合并连续 content
    let merged = [];
    expanded.forEach(function(s) {
      const last = merged[merged.length - 1];
      if (last && last.type === 'content' && s.type === 'content') {
        last.content += '\n' + s.content;
      } else {
        merged.push(s);
      }
    });
    // 🆕 第三遍：从 content section 中拆出 :::操作块（让操作块也能折叠）
    let finalSections = [];
    merged.forEach(function(sec) {
      if (sec.type !== 'content') {
        finalSections.push(sec);
        return;
      }
      // 操作块头必须【独占一行】（消息开头或换行后的行首 :::），行内/文字中夹杂的 :::
      // 一律不算操作块头。AI 输出规范本就是"::: 独占一行"，此收紧不影响任何合法输出。
      const opRe = /(?:^|\n)[ \t]*:::\s*(upsert|update|delete|set|rename)\s+[^\n\r]+/gi;
      if (!opRe.test(sec.content)) {
        finalSections.push(sec);
        return;
      }
      // 重置 lastIndex（test 会移动它）
      opRe.lastIndex = 0;
      let lastOpEnd = 0,
        opMatch;
      while ((opMatch = opRe.exec(sec.content)) !== null) {
        if (opMatch.index > lastOpEnd) {
          const before = sec.content.slice(lastOpEnd, opMatch.index).trim();
          if (before) finalSections.push({
            type: 'content',
            content: before
          });
        }
        // 操作块体从行首 ::: 开始（跳过前导换行；消息开头的 ^ 匹配无换行）
        const _opStart = sec.content.charAt(opMatch.index) === '\n' ? opMatch.index + 1 : opMatch.index;
        // 找到对应的结束 ::: （从当前位置开始找下一个单独的 ::: 行）
        const afterStart = _opStart + opMatch[0].length - (opMatch[0].charAt(0) === '\n' ? 1 : 0);
        const closeRe = /\n\s*:::/g;
        closeRe.lastIndex = afterStart;
        const closeMatch = closeRe.exec(sec.content);
        let opBody, opEnd;
        if (closeMatch) {
          opBody = sec.content.slice(_opStart, closeMatch.index + closeMatch[0].length);
          opEnd = closeMatch.index + closeMatch[0].length;
        } else {
          opBody = sec.content.slice(_opStart);
          opEnd = sec.content.length;
        }
        finalSections.push({
          type: 'opblock',
          content: opBody
        });
        lastOpEnd = opEnd;
      }
      if (lastOpEnd < sec.content.length) {
        const afterOps = sec.content.slice(lastOpEnd).trim();
        if (afterOps) finalSections.push({
          type: 'content',
          content: afterOps
        });
      }
    });
    // 🆕 第四遍：如果存在:::操作块，剥除冗余的JSON代码块
    // AI有时同时输出:::操作块和JSON代码块（两者内容重复），此时JSON是冗余的，应从显示中移除
    const hasOpBlock = finalSections.some(function(s) {
      return s.type === 'opblock';
    });
    if (hasOpBlock) {
      finalSections = finalSections.filter(function(s, si) {
        if (s.type !== 'code') return true;
        // ★v272 修复（用户实况「条目在流式时有、生成结束后气泡里没了」）：
        //   AI 把条目正文用 ```json 包在 ::: 操作块里时，这段 JSON 是操作块的正文，不是
        //   “冗余的整卡 JSON”。旧逻辑一律剥除 → 气泡只剩 ::: upsert xxx 头，正文消失（预览里还在）。
        //   判据：紧邻上一个 section 是未闭合的操作块头（内容以 ::: 开头且没有单独一行的 :::）。
        const _prev = finalSections[si - 1];
        if (_prev && (_prev.type === 'opblock' || _prev.type === 'content')) {
          const _pt = String(_prev.content || '');
          if (/^[ \t]*:::\s*(upsert|update|delete|set|rename)\s+[^\n\r]*/i.test(_pt.trim()) &&
              !/^[ \t]*:::\s*$/m.test(_pt)) {
            return true; // 操作块正文，保留（后续会并入 opblock）
          }
        }
        // JSON代码块（含 { "name" / "entries" / "character_book" 等角色卡字段）视为冗余
        const c = (s.content || '').trim();
        if (c.charAt(0) === '{' && (c.indexOf('"name"') >= 0 || c.indexOf('"entries"') >= 0 || c.indexOf('"character_book"') >= 0 || c.indexOf('"description"') >= 0)) {
          return false; // 剥除
        }
        return true;
      });
    }
    // ★修复（用户实况升级）：气泡里仍出现独立的 ```yaml / ```json 代码块折叠栏。
    //   规则改为全面合并：只要消息里存在 ::: 操作块，所有独立 yaml/json 代码块都并入
    //   就近的操作块（前后皆可，优先前面最近的；AI 常见"先写操作块再跟正文"，也兼容
    //   "先给代码块再写操作块"），不再单独显示；操作块原文里的围栏标记行一并剥除。
    //   无操作块时（如 AI 直接给 EJS/HTML/JSON 模板）保留原样，不误伤；html/execnotes 不合并。
    {
      // ⚠️前置重组：AI 把围栏写在操作块内部时（::: 头 + ```yaml/```js 正文 + ::: 闭合），
      //   代码块拆分会先执行，把 ::: 头尾拆散（content section 以 ::: 开头但无闭合）。
      //   此处把这些片段重组成一个 opblock，正文取围栏内内容，孤立闭合行（":::"）吞掉。
      //   语言白名单含 js/javascript/ts/txt：AI 生成变量结构脚本(zod)、WTC 脚本时常用
      //   ```js 包裹内容，若只认 yaml/json，脚本正文会落在独立"js"折叠栏、操作块只剩头。
      //   仅当 content 无闭合行才重组（有闭合 = 正常操作块，其后代码块是独立示例，不吞）。
      const _rebuilt = [];
      for (let si = 0; si < finalSections.length; si++) {
        const _s = finalSections[si];
        // 操作块拆分先于本逻辑执行：拆散场景里"::: 头"可能是 content，也可能是 opblock（无闭合）。
        // 两者都按"操作块头 + 无闭合 + 后跟代码块"重组；有闭合的 opblock 是正常操作块，不吞其后代码。
        const _isOpHead = _s.type === 'content' || _s.type === 'opblock';
        if (_isOpHead) {
          const _ct = String(_s.content || '').trim();
          if (/^:::\s*(upsert|update|delete|set|rename)\s+[^\n\r]+/.test(_ct)) {
            const _ctLines = _ct.split(/\r?\n/);
            const _hasClose = _ctLines.some(function(l) { return /^:::\s*$/.test(l.trim()); });
            const _nx = finalSections[si + 1];
            if (!_hasClose && _nx && _nx.type === 'code' &&
                /^(ya?ml|json|yaml+|js|javascript|typescript|ts|txt|text)\s*$/i.test(_nx.lang || '')) {
              let _body = _ct + '\n' + String(_nx.content || '');
              let _j = si + 2;
              if (_j < finalSections.length && finalSections[_j].type === 'content' &&
                  /^:::\s*$/.test(String(finalSections[_j].content || '').trim())) _j++;
              _rebuilt.push({ type: 'opblock', content: _body });
              si = _j - 1;
              continue;
            }
          }
        }
        _rebuilt.push(_s);
      }
      finalSections = _rebuilt;
      // 就近合并：独立 yaml/json 代码块并入 opblock
      const _opIdx = [];
      finalSections.forEach(function(s, i) {
        if (s.type === 'opblock') _opIdx.push(i);
      });
      if (_opIdx.length > 0) {
        // 归属计算：每个 yaml/json code section → 就近 opblock 的原始索引
        const _own = new Array(finalSections.length).fill(-1);
        for (let si = 0; si < finalSections.length; si++) {
          const _s = finalSections[si];
          if (_s.type === 'code' && /^(ya?ml|json|yaml+)\s*$/i.test(_s.lang || '')) {
            let _target = -1;
            for (let oi = _opIdx.length - 1; oi >= 0; oi--) {
              if (_opIdx[oi] < si) { _target = _opIdx[oi]; break; }
            }
            if (_target < 0) _target = _opIdx[0];
            _own[si] = _target;
          }
        }
        // 重建：opblock 携带归属它的 yaml/json 正文；code(yaml/json) 不再单独 push
        const _final = [];
        let _seenOp = false;
        finalSections.forEach(function(s, si) {
          if (s.type === 'opblock') {
            _seenOp = true;
            let _extra = '';
            for (let ci = 0; ci < _own.length; ci++) {
              if (_own[ci] === si && ci !== si) _extra += '\n' + String(finalSections[ci].content || '');
            }
            let _c = String(s.content || '');
            _c = _c.replace(/^\s*```ya?ml\s*$/gmi, '').replace(/^\s*```json\s*$/gmi, '').replace(/^\s*```\s*$/gmi, '');
            if (_extra) _c += _extra;
            _final.push({ type: 'opblock', content: _c });
          } else if (_own[si] < 0) {
            // 孤立闭合行（仅 ":::"）在已出现 opblock 时是残留片段，直接丢弃
            if (s.type === 'content' && _seenOp && /^:::\s*$/.test(String(s.content || '').trim())) return;
            _final.push(s);
          }
          // 归属到 opblock 的 code section 此处跳过（不单独显示）
        });
        finalSections = _final;
      }
    }
    // ★v329.52：取消「<> 包裹内容单独折叠」。
    //   旧逻辑会把正文里任意成对 <tag>…</tag> 拆成一个带 <tag> 标题的折叠段；
    //   用户要求按普通正文折叠——即只保留长消息的「正文」折叠，不再识别标签包裹。
    //   （标签文本仍作为正文原样显示，不再被拆成独立折叠条。）
    return finalSections;
  }

  return { parseSections: parseMessageSections };
  })();



  // ★v237：Markdown 渲染族（同样从闭包外提，保持同名，调用点零改动）
  export function fmtBubble(t) {
    t = safeStr(t);
    const parts = [];
    const re = /<statusblock>([\s\S]*?)<\/statusblock>/gi;
    let last = 0;
    let m;
    while ((m = re.exec(t)) !== null) {
      if (m.index > last) {
        parts.push({
          type: 'text',
          content: t.substring(last, m.index)
        });
      }
      parts.push({
        type: 'status',
        content: m[1]
      });
      last = m.index + m[0].length;
    }
    if (last < t.length) {
      parts.push({
        type: 'text',
        content: t.substring(last)
      });
    }
    let out = '';
    parts.forEach(function(p) {
      if (p.type === 'status') {
        out += '<div class="sb-wrap">' + parseStatusblock(p.content) + '</div>';
      } else {
        let h = p.content;
        const placeholders = [];
        const iframes = [];
        // ===== 保护阶段：先做 iframe → 再做代码块 → 最后做 Markdown =====
        // ⚠️占位符用 \u0000 包裹，避免被 Markdown 的 __bold__ 正则吃掉
        // 1) ```html 代码块优先转 iframe（必须放在一般 ```\w* 之前）
        // ⚠️修复：不再把字面 \n 还原成换行——前端模板的 split(/\n\s*\n/) 依赖字面转义，iframe 内直接原样渲染（\n 是合法 JS 转义）
        h = h.replace(/```html\s*\n([\s\S]*?)```/gi, function(_, code) {
          iframes.push(renderHtmlToIframe(code));
          return '\u0000HTML_IFRAME_' + (iframes.length - 1) + '\u0000';
        });
        // 2) 检测消息中直接包含的完整HTML文档（非代码块格式）
        h = h.replace(/(?:html\s*[\n\\n]+)?(<!doctype html>[\s\S]*?<\/html>)/gi, function(_, htmlCode) {
          let code = htmlCode;
          // 仅当是 JSON 转义字符串（含 \"）时才还原转义，普通代码保持字面 \n
          if (code.indexOf('\\"') >= 0) {
            if (code.indexOf('\\n') >= 0) code = code.replace(/\\n/g, '\n');
            code = code.replace(/\\"/g, '"').replace(/\\\\/g, '\\');
          }
          iframes.push(renderHtmlToIframe(code));
          return '\u0000HTML_IFRAME_' + (iframes.length - 1) + '\u0000';
        });
        // 3) 所有 ``` 代码块存占位符（含 ```json / ```js 等），内容必须 HTML 转义后再塞回
        h = h.replace(/```(\w*)\s*\n([\s\S]*?)```/gi, function(_, lang, code) {
          const escaped = code.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
          const cls = lang ? ' class="lang-' + lang.replace(/[^a-zA-Z0-9_-]/g, '') + '"' : '';
          placeholders.push('<pre class="code-block"><code' + cls + '>' + escaped + '</code><button class="code-copy-btn" type="button" title="复制代码" aria-label="复制代码">' + svgIcon('clipboard', 13) + '</button></pre>');
          return '\u0000PROTECTED_BLOCK_' + (placeholders.length - 1) + '\u0000';
        });
        // ===== 转义 + Markdown 渲染 =====
        h = h.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        // 标题 ### / ## / #
        h = h.replace(/^###\s+(.+)$/gm, '<h4>$1</h4>');
        h = h.replace(/^##\s+(.+)$/gm, '<h3>$1</h3>');
        h = h.replace(/^#\s+(.+)$/gm, '<h2>$1</h2>');
        // 分隔线
        h = h.replace(/^(---|\*\*\*)$/gm, '<hr>');
        // 引用块
        h = h.replace(/^&gt;\s?(.*)$/gm, function(_, txt) {
          return '__BQ__' + txt;
        });
        h = h.replace(/(__BQ__(?:.*\n?)*)/g, function(m) {
          const inner = m.replace(/__BQ__/g, '').replace(/\n$/, '');
          return '<blockquote>' + inner + '</blockquote>';
        });
        // ===== GFM 表格（必须在换行 → <br> 之前处理，按段落解析） =====
        h = h.replace(/^((?:\|.*\|\n)+)$/gm, function(block) {
          const lines = block.replace(/\n$/, '').split(/\n/);
          if (lines.length < 2) return block;
          // 取第二行判断是否为分隔线（:---|:---:|---: 之类）
          const sep = lines[1].replace(/^\s*\||\|\s*$/g, '').split(/\s*\|\s*/);
          const isSep = sep.length > 0 && sep.every(function(s) {
            return /^:?-{3,}:?$/.test(s.trim());
          });
          if (!isSep) return block;
          // 解析表头
          const headers = lines[0].replace(/^\s*\||\|\s*$/g, '').split(/\s*\|\s*/);
          const aligns = sep.map(function(s) {
            const t = s.trim();
            if (t.charAt(0) === ':' && t.charAt(t.length - 1) === ':') return 'center';
            if (t.charAt(t.length - 1) === ':') return 'right';
            if (t.charAt(0) === ':') return 'left';
            return '';
          });
          const thead = '<thead><tr>' + headers.map(function(hd, i) {
            const st = aligns[i] ? ' style="text-align:' + aligns[i] + '"' : '';
            return '<th' + st + '>' + hd.trim() + '</th>';
          }).join('') + '</tr></thead>';
          let bodyRows = '';
          for (let ri = 2; ri < lines.length; ri++) {
            const cells = lines[ri].replace(/^\s*\||\|\s*$/g, '').split(/\s*\|\s*/);
            bodyRows += '<tr>' + cells.map(function(ce, ci) {
              const st = aligns[ci] ? ' style="text-align:' + aligns[ci] + '"' : '';
              return '<td' + st + '>' + ce.trim() + '</td>';
            }).join('') + '</tr>';
          }
          const tbody = bodyRows ? '<tbody>' + bodyRows + '</tbody>' : '';
          return '<div class="md-table-wrap"><table>' + thead + tbody + '</table></div>';
        });
        // 无序列表 - 或 *
        h = h.replace(/^[\-\*]\s+(.+)$/gm, function(_, txt) {
          return '__UL__' + txt;
        });
        h = h.replace(/(__UL__(?:.*\n?)*)/g, function(m) {
          const items = m.replace(/__UL__/g, '').split(/\n/).filter(function(x) {
            return x;
          });
          return '<ul>' + items.map(function(it) {
            return '<li>' + it + '</li>';
          }).join('') + '</ul>';
        });
        // 有序列表 1.
        h = h.replace(/^\d+\.\s+(.+)$/gm, function(_, txt) {
          return '__OL__' + txt;
        });
        h = h.replace(/(__OL__(?:.*\n?)*)/g, function(m) {
          const items = m.replace(/__OL__/g, '').split(/\n/).filter(function(x) {
            return x;
          });
          return '<ol>' + items.map(function(it) {
            return '<li>' + it + '</li>';
          }).join('') + '</ol>';
        });
        // 链接 [文本](url) —— 必须在行内 code 之前处理，避免被反引号规则吃掉
        h = h.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
        // 行内
        h = h.replace(/`([^`]+)`/g, '<code>$1</code>');
        h = h.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
        h = h.replace(/__(.+?)__/g, '<b>$1</b>');
        // 行内斜体：⚠️兼容性修复——lookbehind (?<!\*) 在 Safari<16.4/旧Chrome 会抛 SyntaxError，
        // 且正则字面量在脚本解析期求值，会导致整个脚本加载失败。改用捕获组排除法实现同样语义：
        // 匹配单个 *xx* 且两侧都不是 *（避免误吃 **粗体** 残留的星号）
        h = h.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, function(_m, pre, txt) {
          return pre + '<i>' + txt + '</i>';
        });
        h = h.replace(/~~(.+?)~~/g, '<del>$1</del>');
        // 换行
        h = h.replace(/\n{3,}/g, '\n\n');
        h = h.replace(/\n\n/g, '<br><br>').replace(/\n/g, '<br>');
        // 还原 iframe → 代码块（用 split/join 全局替换，避免 replace 只替换首个）
        for (let ii = 0; ii < iframes.length; ii++) {
          h = h.split('\u0000HTML_IFRAME_' + ii + '\u0000').join(iframes[ii]);
        }
        for (let pi = 0; pi < placeholders.length; pi++) {
          h = h.split('\u0000PROTECTED_BLOCK_' + pi + '\u0000').join(placeholders[pi]);
        }
        out += h;
      }
    });
    return out;
  }

export function renderHtmlToIframe(htmlCode) {
    if (!htmlCode || htmlCode.length < 50) return '';
    /* 注入与状态栏预览一致的完整 mock 运行时（getAllVariables/_/$/waitGlobalInitialized/eventOn/Mvu/errorCatched），
       保证状态栏 HTML 在聊天内预览也能正确渲染变量 */
    const mockScript = buildPreviewMockScript(getStatDataForRender());
    if (htmlCode.indexOf('<head') >= 0) {
      htmlCode = htmlCode.replace(/<head([^>]*)>/i, '<head$1>' + mockScript);
    } else if (htmlCode.indexOf('<html') >= 0) {
      htmlCode = htmlCode.replace(/<html([^>]*)>/i, '<html$1><head>' + mockScript + '</head>');
    } else {
      htmlCode = mockScript + htmlCode;
    }
    const escapedSrcdoc = htmlCode.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    return '<iframe class="html-render-frame" loading="lazy" srcdoc="' + escapedSrcdoc + '" sandbox="allow-scripts" style="width:100%;min-height:280px;border:1px solid #e6dfd0;border-radius:6px;background:transparent"></iframe>';
  }

