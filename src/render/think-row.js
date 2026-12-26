import { escHtml } from './preview.js';


  // ★v275 修复（用户实况「有时候思考未折叠」「一个折叠条都没有」）：
  //   _SP_THINK_SVG / _spFirstLine 原来声明在 openEditor 闭包里（110-section-9），
  //   而 renderMessageSections 在 v238 外提到模块级后仍然引用它们 →
  //   真实环境里渲染任何「思考」分区都会 ReferenceError，appendMsg 的 catch 回退到 fmtBubble，
  //   整条消息变成纯文本：没有折叠条、思考不折叠、操作块只剩原始 :::
  //   （单测用桩兜住了这两个依赖，所以 147+ 项测试一直没发现）。
  //   修法：把两者提升到模块级；110 的流式预览继续用同一份。
  // ★v318.1 dsh 当前版本 IconThinkOutlineRegular（artwork.ts 原样 path，regular=1px 描边）：
  //   旧版 3 段叶片图标已过期——dsh 现在是「一笔实心弧 + 三个描边圆点」的新图标。
  export const _SP_THINK_SVG =
    '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg" stroke="currentColor" stroke-width="1" aria-hidden="true">' +
    '<path d="M6.51867 12.3282C7.29816 12.6011 8.16475 12.6514 9.02269 12.4216C9.57879 12.2726 10.0784 12.0185 10.5087 11.6888C10.7819 12.0555 11.1606 12.3304 11.5913 12.4805C10.9688 13.029 10.2149 13.4478 9.35911 13.6771C8.13946 14.0038 6.90632 13.8971 5.82126 13.4533C6.15821 13.1562 6.4021 12.7652 6.51867 12.3282ZM9.17629 2.89409C11.1101 3.34433 12.739 4.81872 13.2889 6.87043C13.4219 7.3665 13.4811 7.8649 13.4774 8.35466C13.0924 8.13213 12.6422 8.01837 12.1741 8.05276L12.1711 8.05257C12.1539 7.77199 12.109 7.48889 12.0334 7.20684C11.6363 5.72533 10.5048 4.6372 9.13549 4.22844C9.25559 3.87667 9.29214 3.49087 9.22309 3.09892C9.2108 3.02922 9.19451 2.96108 9.17629 2.89409ZM4.7311 3.89107L4.78302 4.11879C4.87648 4.4488 5.04146 4.74263 5.25579 4.98896C3.98078 6.01355 3.35848 7.72904 3.8089 9.41059C3.81828 9.44559 3.82866 9.48025 3.83885 9.51479C3.38217 9.61268 2.98548 9.84137 2.68107 10.1556C2.63414 10.022 2.5897 9.88632 2.55244 9.74726C1.93301 7.43489 2.86717 5.07173 4.71504 3.76697L4.7311 3.89107Z" fill="currentColor"/>' +
    '<path d="M7.99136 5.28105C8.87501 5.28105 9.59136 4.56471 9.59136 3.68105C9.59136 2.7974 8.87501 2.08105 7.99136 2.08105C7.1077 2.08105 6.39136 2.7974 6.39136 3.68105C6.39136 4.56471 7.1077 5.28105 7.99136 5.28105Z" stroke="currentColor"/>' +
    '<path d="M3.94009 12.9417C4.82374 12.9417 5.54009 12.2254 5.54009 11.3417C5.54009 10.458 4.82374 9.7417 3.94009 9.7417C3.05643 9.7417 2.34009 10.458 2.34009 11.3417C2.34009 12.2254 3.05643 12.9417 3.94009 12.9417Z" stroke="currentColor"/>' +
    '<path d="M12.0851 12.9417C12.9688 12.9417 13.6851 12.2254 13.6851 11.3417C13.6851 10.458 12.9688 9.7417 12.0851 9.7417C11.2015 9.7417 10.4851 10.458 10.4851 11.3417C10.4851 12.2254 11.2015 12.9417 12.0851 12.9417Z" stroke="currentColor"/>' +
    '</svg>';


  // ★v317 以下四件套逐字照抄 deepseek-harness（ReasoningRow.tsx）：
  //   firstLine / latestCompletedParagraphFirstLine / 摘要合成 / TextShimmer 结构。
  // ★v317：消息 reasoning 缓存（模块级，供 bindSectionToggles 等非 openEditor 作用域的模块函数取用）
  export const _cwReasoningByMsg = {};


  // ★v317：思考行展开状态缓存（dsh 测试要求：重渲染后保留展开行——「retains an expanded earlier row」）
  export const _cwThinkOpenByMsg = {};


  // ★v317 正文最小安全 Markdown（dsh ReasoningContent → MarkdownText variant=compact 的子集）：
  //   先 escHtml 再应用内联标记（**加粗** / *斜体* / `行内码` / ~~删除线~~ / [链接](http…)）。
  //   原始 HTML 永不透传（先转义），与写卡器全局转义安全模型一致。
  // ★v317.6 dsh reasoning-text.ts 1:1：展示前剥离 <signature>…</signature> 思维签名前缀。
  //   DeepSeek 多轮上下文签名（reasoning 前导标记）不属可读思考内容；规则逐字照抄 dsh：
  //   ① 非 '<' 开头 → 原文；② '<signature>' 前缀未完整（opening.startsWith(text)）→ ''（流式中隐藏）；
  //   ③ 不以 '<signature>' 开头 → 原文；④ 以 '<signature>' 开头 → 找 '</signature>'，未闭合 → ''（隐藏）；
  //   已闭合 → 跳过闭合标记后的换行，返回剩余文本。
  export function _spReasoningText(text) {
    const s = String(text == null ? '' : text);
    if (s.charAt(0) !== '<') return s;
    const opening = '<signature>';
    if (opening.startsWith(s)) return '';
    if (s.indexOf(opening) !== 0) return s;
    const closing = '</signature>';
    const end = s.indexOf(closing, opening.length);
    if (end === -1) return '';
    let start = end + closing.length;
    while (start < s.length) {
      if (s.charAt(start) === '\n') start++;
      else if (s.charAt(start) === '\r' && s.charAt(start + 1) === '\n') start += 2;
      else break;
    }
    return s.slice(start);
  }

export function _spMarkdownCompact(raw) {
    let h = escHtml(raw == null ? '' : String(raw));
    // 块级优先：fenced code（```lang\n…\n```，转义后进占位；dsh MarkdownText compact 代码块）
    const _fences = [];
    h = h.replace(/```([\w-]*)\n([\s\S]*?)```/g, function(m, lang, body) {
      _fences.push('<pre class="dsh-think-pre"><code>' + body.replace(/\s+$/, '') + '</code></pre>');
      return '\u0000FENCE' + (_fences.length - 1) + '\u0000';
    });
    // 行内码（防误伤：先占位，最后还原）
    const _codes = [];
    h = h.replace(/`([^`\n]+)`/g, function(m, c) { _codes.push('<code>' + c + '</code>'); return '\u0000CODE' + (_codes.length - 1) + '\u0000'; });
    h = h.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
    h = h.replace(/~~([^~\n]+)~~/g, '<s>$1</s>');
    h = h.replace(/(^|[^\w*])\*([^*\n]+)\*(?=$|[^\w*])/g, '$1<em>$2</em>');
    // 链接：仅 http(s)，href 已转义，rel 防钓鱼
    h = h.replace(/\[([^\]\n]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
    h = h.replace(/\u0000CODE(\d+)\u0000/g, function(m, i) { return _codes[+i]; });
    return h.replace(/\u0000FENCE(\d+)\u0000/g, function(m, i) { return _fences[+i]; });
  }

export function _spFirstLine(text) {
    // dsh firstLine：取第一个换行之前的整段（不做任何 trim，与 dsh 完全一致）
    const s = String(text == null ? '' : text);
    const newline = s.indexOf('\n');
    return newline === -1 ? s : s.slice(0, newline);
  }

export function _spLatestCompletedParagraphFirstLine(text) {
    // dsh latestCompletedParagraphFirstLine：只取「已完成段落」的首行——
    //   段落以空行（含制表/空白空行）分隔；当前未完成的段落不计入摘要。
    const s = String(text == null ? '' : text);
    let summary = '';
    let paragraphStart = 0;
    const separator = /\r?\n(?:[\t ]*\r?\n)+/g;
    while (true) {
      const nextParagraph = separator.exec(s);
      const paragraphEnd = nextParagraph === null ? s.length
        : nextParagraph.index + nextParagraph[0].indexOf('\n');
      const newline = s.indexOf('\n', paragraphStart);
      if (newline !== -1 && newline <= paragraphEnd) {
        const candidate = s.slice(paragraphStart, newline).trim();
        if (candidate !== '') summary = candidate;
      }
      if (nextParagraph === null) return summary;
      paragraphStart = nextParagraph.index + nextParagraph[0].length;
    }
  }

export function _spThinkSummary(text, running) {
    // dsh：running → 最新完成段落首行；settled → 第一行；摘要去除 **（dsh: replaceAll('**','')）
    return (running ? _spLatestCompletedParagraphFirstLine(text) : _spFirstLine(text)).replace(/\*\*/g, '');
  }


  // ★v318.1 与 dsh 逐层对齐（ReasoningRow > DisclosureRow > TextShimmer）：
  //   · 外层 TextShimmer active=running，包住「内层标题 TextShimmer + 分隔点 + 摘要」；
  //   · 内层标题/摘要 TextShimmer 不激活（dsh: <TextShimmer> 无 active），只做布局壳；
  //   · 装饰副本只在 running 时渲染，副本里的 TextShimmer 退化为 data-shimmer-text 文本 span
  //     （dsh TextShimmer：decorative Provider 内 TextShimmerText 用 ::after 呈现文本）。
  export function _spShimmerHeaderHtml(running, summaryHtml, durationSec) {
    // ★v321.4 对齐 DeepSeek：运行态「思考中…」；完成态「已深度思考（用时 X 秒）」
    const _sec = (typeof durationSec === 'number' && durationSec > 0) ? Math.max(1, Math.round(durationSec)) : 0;
    const _title = running ? '思考中…' : ('已深度思考' + (_sec ? '（用时 ' + _sec + ' 秒）' : ''));
    const sepHtml = '<span class="dsh-think-sep" data-shimmer-decoration aria-hidden="true"></span>';
    const streamingAttr = running ? ' data-streaming="true"' : '';
    // 真实内容：标题（内层 shimmer，不激活）
    const titleReal = '<span class="dsh-think-shimmer dsh-think-title">' +
      '<span class="dsh-think-shimmer-content"><span class="dsh-think-shimmer-text">' + _title + '</span></span>' +
    '</span>';
    // 真实内容：摘要（summary > summaryText > 内层 shimmer，不激活）
    const sumReal = '<span class="dsh-think-summary"' + streamingAttr + '><span class="dsh-think-summary-text">' +
      '<span class="dsh-think-shimmer"><span class="dsh-think-shimmer-content">' +
        '<span class="dsh-think-shimmer-text">' + summaryHtml + '</span>' +
      '</span></span>' +
    '</span></span>';
    const realHtml = '<span class="dsh-think-shimmer-content">' + titleReal + '</span>';
    if (!running) return realHtml;
    // 装饰副本（dsh：同一 children 以 decorative 上下文再渲染一遍，文本走 ::after）
    const titleDec = '<span class="dsh-think-title dsh-think-shimmer-text" data-shimmer-text="' + _title + '"></span>';
    const sumDec = '<span class="dsh-think-summary"' + streamingAttr + '><span class="dsh-think-summary-text">' +
      '<span class="dsh-think-shimmer-text" data-shimmer-text="' + summaryHtml + '"></span>' +
    '</span></span>';
    return realHtml +
      '<span class="dsh-think-dec" aria-hidden="true" inert="">' +
        '<span class="dsh-think-sweep"><span class="dsh-think-shimmer-content dsh-think-highlight">' + titleDec + '</span></span>' +
      '</span>';
  }


  // dsh IconChevronUpOutlineRegular / IconChevronDownOutlineRegular（16px outline，与 think 图标同一视觉）
  // dsh IconChevronUpOutlineRegular / IconChevronDownOutlineRegular（artwork.ts 原样 path，regular=1px 描边）
  export const _SP_CHEVRON_UP_SVG =
    '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg" stroke-width="1" aria-hidden="true">' +
    '<path d="M12 10L8.70711 6.70711C8.31658 6.31658 7.68342 6.31658 7.29289 6.70711L4 10" stroke="currentColor"/>' +
    '</svg>';

export const _SP_CHEVRON_DOWN_SVG =
    '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg" stroke-width="1" aria-hidden="true">' +
    '<path d="M4 6L7.29289 9.29289C7.68342 9.68342 8.31658 9.68342 8.70711 9.29289L12 6" stroke="currentColor"/>' +
    '</svg>';


  // ★v317 deepseek-harness ReasoningRow 1:1 移植（纯 DOM 版）——思考行 HTML 构建
  //   data-state=running（流式）/ok（完成）；data-expanded=展开；data-preview=显示折叠摘要；
  //   初始折叠（dsh useDisclosure 默认 collapsed）；点击整行展开（expandOnRowClick）；
  //   leading = Think 图标（折叠）↔ hover 换 chevron-down、展开后 chevron-up（dsh previewChevron）。
  // dsh ReasoningRow.tsx + DisclosureRow.tsx（当前 master）DOM 1:1：
  //   .root(data-variant/state/expanded/preview) > [visuallyHidden 运行中] + [data-open].open
  //     > [data-disclosure-header].header > .row(data-disclosure-row data-expandable role=button tabindex aria-expanded)
  //       > .leading(iconIdle + chevronHover，折叠；展开换 chevron-up) + TextShimmer(title + collapsedContent)
  //   正文 body 仅展开时条件渲染（dsh: expanded ? <div className=thinkBody> : undefined）。
  export function _spBuildThinkRow(text, running, initialOpen, durationSec) {
    // ★v317.6 dsh ReasoningRow hidden 语义：rawText 经 reasoningText 预处理，
    //   剥离 <signature> 后无内容（text !== rawText && text.trim()===''）→ 不渲染思考行
    const rawText = String(text == null ? '' : text);
    const dt = _spReasoningText(rawText);
    // ★v317.10 dsh ReasoningRow 空块语义：ok 态 reasoning 为空 → 不渲染思考行
    //   （dsh：无 reasoning 块即无 ReasoningRow；running 空转保留 = dsh block-start）
    if (dt.trim() === '' && (!running || dt !== rawText)) return '';
    const open = !!initialOpen;
    const summary = _spThinkSummary(dt, running);
    const summaryHtml = escHtml(summary);
    // dsh: preview = !expanded && summary !== '' && (running || settledReasoningPreview)；写卡器 settledReasoningPreview=true（dsh detailed 默认）
    const preview = !open && summary !== '';
    const shimmer = '<span class="dsh-think-shimmer"' + (running ? ' data-shimmer="true"' : '') + '>' +
      _spShimmerHeaderHtml(running, summaryHtml, durationSec) +
    '</span>';
    // 展开态 leading = chevron-up（dsh: open ? IconChevronUp : collapsedLeading）
    const leading = open
      ? '<span class="dsh-think-leading">' + _SP_CHEVRON_UP_SVG + '</span>'
      : '<span class="dsh-think-leading">' +
          '<span class="dsh-think-icon-idle">' + _SP_THINK_SVG + '</span>' +
          '<span class="dsh-think-chevron">' + _SP_CHEVRON_DOWN_SVG + '</span>' +
        '</span>';
    // body 仅展开时渲染（dsh: expanded ? thinkBody : undefined）；settled 带 data-text-interaction-source
    const bodyHtml = open
      ? '<div class="dsh-think-body" data-markdown-variant="compact"' + (running ? '' : ' data-text-interaction-source=""') + '>' +
          _spMarkdownCompact(dt) +
        '</div>'
      : '';
    return (
      '<div class="dsh-think" data-variant="think" data-state="' + (running ? 'running' : 'ok') + '"' +
        (open ? ' data-expanded="true"' : '') + (preview ? ' data-preview="true"' : '') + '>' +
        (running ? '<span class="dsh-visually-hidden">' + escHtml('运行中') + '</span>' : '') +
        '<div class="dsh-think-open"' + (open ? ' data-open="true"' : '') + '>' +
          '<div class="dsh-think-header" data-disclosure-header>' +
            '<div class="dsh-think-row" data-disclosure-row data-expandable role="button" tabindex="0" aria-expanded="' + (open ? 'true' : 'false') + '">' +
              leading +
              shimmer +
            '</div>' +
          '</div>' +
          bodyHtml +
        '</div>' +
      '</div>'
    );
  }


  // 思考行交互（dsh DisclosureRow：expandOnRowClick + Enter/Space 键盘切换）：
  //   点击整行 → toggle data-expanded；展开时注入 body（dsh 条件渲染 body）+ leading 换 chevron-up。
  export function _spBindThinkRow(rowEl, text, docRef) {
    if (!rowEl || rowEl.getAttribute('data-sp-bound') === '1') return;
    rowEl.setAttribute('data-sp-bound', '1');
    const d = docRef || (typeof document !== 'undefined' ? document : null);
    if (!d) return;
    const root = rowEl.closest('.dsh-think');
    if (!root) return;
    const chevronLeading = function(open) {
      const lead = rowEl.querySelector('.dsh-think-leading');
      if (!lead) return;
      lead.innerHTML = open ? _SP_CHEVRON_UP_SVG
        : '<span class="dsh-think-icon-idle">' + _SP_THINK_SVG + '</span><span class="dsh-think-chevron">' + _SP_CHEVRON_DOWN_SVG + '</span>';
    };
    // ★v317：text 支持字符串（初值）或函数（动态读取器）——流式预览展开时实时取 _spHandle.reasoning，
    //   避免 String(fn) 把函数源码渲染成正文
    const _readText = function() {
      if (typeof text === 'function') {
        try { const _v = text(); return String(_v == null ? '' : _v); } catch (_e) { return ''; }
      }
      return String(text == null ? '' : text);
    };
    const openEl = rowEl.closest('.dsh-think-open') || root;
    const ensureBody = function(open) {
      // dsh: body 仅在展开时渲染（children = expanded ? thinkBody : undefined）；展开实时取全文
      const existing = root.querySelector('.dsh-think-body');
      if (open && !existing) {
        const body = d.createElement('div');
        body.className = 'dsh-think-body';
        body.setAttribute('data-markdown-variant', 'compact');
        // dsh: data-text-interaction-source={textInteractionSource && !running ? '' : undefined}
        if (root.getAttribute('data-state') === 'ok') body.setAttribute('data-text-interaction-source', '');
        body.textContent = _readText();
        openEl.appendChild(body);
      } else if (!open && existing) {
        existing.remove();
      }
    };
    const setOpen = function(open) {
      // dsh: data-expanded 在 ReasoningRow.root；data-open 在 DisclosureRow.root（.dsh-think-open）——关闭时移除属性
      if (open) {
        root.setAttribute('data-expanded', 'true');
        openEl.setAttribute('data-open', 'true');
      } else {
        root.removeAttribute('data-expanded');
        openEl.removeAttribute('data-open');
      }
      rowEl.setAttribute('aria-expanded', open ? 'true' : 'false');
      // dsh keepContentWhenOpen=false：展开时 data-preview 移除 → CSS :not([data-preview]) 隐藏 sep+summary（无需内联样式）
      // ★v317：展开状态持久化（重渲染保留，dsh 测试要求）
      const _msgEl = root.closest('[data-msg-index]');
      if (_msgEl) {
        const _mi = parseInt(_msgEl.getAttribute('data-msg-index'), 10);
        if (!isNaN(_mi)) { try { _cwThinkOpenByMsg['m' + _mi] = !!open; } catch (_ce2) {} }
      }
      ensureBody(open);
      chevronLeading(open);
    };
    rowEl.addEventListener('click', function(ev) {
      ev.preventDefault();
      setOpen(root.getAttribute('data-expanded') !== 'true');
    });
    rowEl.addEventListener('keydown', function(ev) {
      if (ev.key !== 'Enter' && ev.key !== ' ') return;
      ev.preventDefault();
      setOpen(root.getAttribute('data-expanded') !== 'true');
    });
    // ★v318.2 暴露给流式预览：程序化展开/收起（思考进行中自动展开一小段）
    try { rowEl._spSetOpen = setOpen; } catch (_soe) {}
  }

