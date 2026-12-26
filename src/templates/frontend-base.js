
export const FE_STRUCTURED_BASE_HTML = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
    <meta charset="UTF-8">
    <title>页面标题</title>
    <style>
        * {
            margin: 0;
            padding: 0;
            box-sizing: border-box;
        }

        body {
            font-family: "Microsoft YaHei", sans-serif;
            background: transparent;
            padding: 8px;
        }

        .container {
            max-width: 600px;
            margin: 0 auto;
            border-radius: 12px;
            padding: 16px;
        }

        .loading {
            text-align: center;
            padding: 20px;
            color: #999;
        }

        /* 根据用户需求自由设计样式 */
    </style>
</head>
<body>
    <div class="container" id="content">
        <div class="loading">正在加载...</div>
    </div>

    <script>
        /* ========== 获取消息内容 ========== */
        function getMessageData() {
            var chatMessages = getChatMessages(getCurrentMessageId());
            if (!chatMessages || chatMessages.length === 0) {
                console.error("无法获取消息内容");
                return null;
            }
            return chatMessages[0].message;
        }

        /* ========== 解析数据 ========== */
        function parseData(messageText) {
            var result = {};

            /* 从完整消息中提取标签内容，注意替换为你的真实标签名 */
            var tagMatch = messageText.match(/<标签名>([\s\S]*?)<\/标签名>/);
            if (!tagMatch || !tagMatch[1]) {
                console.error("未找到标签内容");
                return result;
            }
            var content = tagMatch[1];

            /* 根据选用的数据格式进行解析 */
            /* 方式一：[字段|值] 格式的解析方式 */
            var match = content.match(/\[字段名\|([^\]]+)\]/);
            if (match && match[1]) {
                var parts = match[1].split('|');
                result.field1 = parts[0] || '';
                result.field2 = parts[1] || '';
            }

            /* 方式二：键值对格式的解析方式 */
            var lines = content.trim().split('\\n');
            lines.forEach(function(line) {
                var kv = line.split(':');
                if (kv.length >= 2) {
                    var key = kv[0].trim();
                    var value = kv.slice(1).join(':').trim();
                    result[key] = value;
                }
            });

            return result;
        }

        /* ========== 渲染界面 ========== */
        function renderPage(data) {
            var html = '';
            /* 根据用户需求构建HTML */
            document.getElementById('content').innerHTML = html;
        }

        /* ========== 交互函数 ========== */
        function handleClick(keyword, param) {
            if (typeof triggerSlash === 'function') {
                triggerSlash('/send ' + keyword + '：' + param + '|/trigger');
            }
        }

        /* ========== 主函数 ========== */
        function init() {
            try {
                var messageText = getMessageData();
                if (!messageText) {
                    document.getElementById('content').innerHTML =
                        '<div class="loading">❌ 无法获取消息内容</div>';
                    return;
                }
                var data = parseData(messageText);
                renderPage(data);
            } catch (error) {
                console.error("错误:", error);
                document.getElementById('content').innerHTML =
                    '<div class="loading">❌ 加载失败：' + error.message + '</div>';
            }
        }

        $(function() { init(); });
    </script>
</body>
</html>`;



  // ===== 0层卡前端聊天界面基准模板（界面内游玩模式：消息只在前端展示，不创建酒馆楼层）=====
  // 核心特点：
  //   1. 用户消息和AI回复都只在前端iframe界面内展示（气泡式聊天），不调用 createChatMessages 创建酒馆楼层
  //   2. ★v195 流式静默调用AI：window.parent.TavernHelper.generate，参数 should_stream:true /
  //      should_return_reasoning:true / disable_extras:true / stop_everything:true；监听
  //      STREAM_TOKEN_RECEIVED_FULLY 实时渲染，思维链体验对齐 DeepSeek：
  //      「正在思考（正在传输思维链）…」→ 闭合折叠「已思考」，正文打字机
  //   3. 发送绑定：sendBtn.onclick = sendMessage + 回车发送（Enter 发送，Shift+Enter 换行）
  export const FE_CHAT_BASE_HTML = `
  
  <!DOCTYPE html>
<html lang="zh-CN">
<head>
    <meta charset="UTF-8">
    <title>聊天界面</title>
    <style>
        * {
            margin: 0;
            padding: 0;
            box-sizing: border-box;
        }

        body {
            font-family: "Microsoft YaHei", "PingFang SC", sans-serif;
            background: transparent;
            padding: 8px;
        }

        .chat-container {
            max-width: 650px;
            margin: 0 auto;
            display: flex;
            flex-direction: column;
            height: 100%;
        }

        .messages {
            flex: 1;
            overflow-y: auto;
            padding: 12px 0;
            display: flex;
            flex-direction: column;
            gap: 12px;
        }

        .msg-row {
            display: flex;
            max-width: 85%;
            animation: fadeInUp 0.3s ease;
        }

        .msg-row.user {
            align-self: flex-end;
            flex-direction: row-reverse;
        }

        .msg-avatar {
            width: 32px;
            height: 32px;
            border-radius: 50%;
            flex-shrink: 0;
            display: flex;
            align-items: center;
            justify-content: center;
            font-size: 14px;
            color: #fff;
            margin: 0 8px;
        }

        .msg-row.user .msg-avatar {
            background: hsl(210, 60%, 50%);
        }

        .msg-row.assistant .msg-avatar {
            background: hsl(30, 60%, 50%);
        }

        .msg-bubble {
            padding: 10px 14px;
            border-radius: 16px;
            line-height: 1.7;
            font-size: 14px;
            word-break: break-word;
            white-space: pre-wrap;
        }

        .msg-row.user .msg-bubble {
            background: hsl(210, 60%, 45%);
            color: #fff;
            border-bottom-right-radius: 4px;
        }

        .msg-row.assistant .msg-bubble {
            background: hsla(0, 0%, 100%, 0.08);
            color: #e0e0e0;
            border-bottom-left-radius: 4px;
        }

        .msg-bubble.loading {
            opacity: 0.6;
            font-style: italic;
        }

        /* ★v317 思考行照抄 deepseek-harness ReasoningRow（ReasoningRow.module.css + DisclosureRow.module.css + TextShimmer.module.css 逐条移植）*/
        /* ★v317.8 无卡片纯文本（真实 dsh 样式，暗色界面天然对齐 dsh 深色观感）：
           无背景、无圆角、无 padding；标题灰 #9a9a9a，正文 #9a9a9a 之上正文稍亮（暗色界面反相） */
        .fe-think { display: flex; flex-direction: column; }
        /* dsh DisclosureRow.root：data-open 弹性列容器 */
        .fe-think-open { display: flex; flex-direction: column; width: 100%; min-width: 0; }
        .fe-think-header { display: flex; align-items: center; min-width: 0; }
        /* 未封顶正文随对话滚动；折叠开关可达（dsh: .root[data-expanded] [data-open] [data-disclosure-header]） */
        .fe-think[data-expanded] .fe-think-open[data-open] .fe-think-header { position: sticky; top: 0; z-index: 1; background: var(--dsw-alias-bg-base, rgba(0,0,0,0.4)); }
        .fe-think:not([data-expanded]) { contain: size layout; height: calc(24px + var(--dsh-content-font-delta, 0px)); }
        .fe-think-row { flex: 1 1 auto; position: relative; overflow: hidden; display: flex; align-items: center; height: calc(24px + var(--dsh-content-font-delta, 0px)); min-width: 0; color: var(--dsw-alias-label-tertiary, #9a9a9a); transition: color 100ms ease; cursor: pointer; }
        .fe-think-row[data-expandable] { cursor: pointer; }
        @media (hover: hover) { .fe-think-row:hover { color: var(--dsw-alias-label-secondary, #333); } }
        .fe-think-leading { position: relative; flex: none; width: calc(16px + var(--dsh-content-font-delta, 0px)); height: calc(16px + var(--dsh-content-font-delta, 0px)); display: inline-flex; align-items: center; justify-content: center; margin-right: 6px; padding: 0; border: none; background: none; color: inherit; }
        .fe-think-leading svg:not([data-state]) { width: calc(14px + var(--dsh-content-font-delta, 0px)); height: calc(14px + var(--dsh-content-font-delta, 0px)); }
        .fe-think-icon-idle { display: inline-flex; opacity: 1; transition: opacity 100ms ease; }
        .fe-think-chevron { position: absolute; inset: 0; margin: auto; opacity: 0; transition: opacity 100ms ease; }
        .fe-think-row:hover .fe-think-icon-idle { opacity: 0; }
        .fe-think-row:hover .fe-think-chevron { opacity: 1; }
        .fe-think-title { flex: none; font-size: var(--dsh-content-font-size-secondary, 13px); line-height: calc(24px + var(--dsh-content-font-delta, 0px)); color: inherit; font-weight: 400; }
        .fe-think-sep { flex: none; width: 2px; height: 2px; margin: 0 8px; border-radius: 1px; background: rgba(255,255,255,.28); }
        .fe-think-summary { min-width: 0; overflow: hidden; flex: 1 1 auto; font-size: var(--dsh-content-font-size-secondary, 13px); line-height: calc(20px + var(--dsh-content-font-delta-secondary, 0px)); white-space: nowrap; }
        .fe-think-summary-text { display: block; overflow: hidden; text-overflow: ellipsis; color: inherit; }
        .fe-think-summary[data-streaming] { mask-image: linear-gradient(to right, black calc(100% - 48px), transparent); }
        .fe-think-summary[data-streaming] .fe-think-summary-text { overflow: visible; text-overflow: clip; }
        .fe-think:not([data-preview]) .fe-think-sep,
        .fe-think:not([data-preview]) .fe-think-summary { display: none; }
        .fe-think-body { padding: 4px 0 4px calc(22px + var(--dsh-content-font-delta, 0px)); min-width: 0; font-size: var(--dsh-content-font-size-secondary, 13px); line-height: calc(20px + var(--dsh-content-font-delta-secondary, 0px)); color: #9a9a9a; white-space: pre-wrap; word-break: break-word; }
        .fe-think-body strong { font-weight: 600; color: inherit; }
        /* ★v318.2 流式思考展开窗口：思考进行中自动展开约 5 行、正文跟随滚动 */
        .fe-think[data-live][data-expanded] .fe-think-body { max-height: calc(20px * 5 + 8px); overflow-y: auto; overscroll-behavior: contain; }
        .fe-think-body em { font-style: italic; }
        .fe-think-body code { padding: 1px 5px; border-radius: 4px; background: rgba(255,255,255,.09); font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: .92em; }
        .fe-think-body pre { margin: 6px 0; padding: 8px 10px; border-radius: 6px; background: rgba(255,255,255,.07); overflow-x: auto; }
        .fe-think-body pre code { padding: 0; background: none; white-space: pre; }
        .fe-think-body a { color: #7ab0ff; text-decoration: underline; }
        .fe-think-shimmer { position: relative; display: inline-grid; width: max-content; max-width: 100%; min-width: 0; vertical-align: top; color: inherit; }
        .fe-think-shimmer-content { display: flex; align-items: center; min-width: 0; }
        .fe-think-shimmer-text { color: inherit; }
        .fe-think-shimmer-text[data-shimmer-text]::after { content: attr(data-shimmer-text); }
        .fe-think-shimmer .fe-think-dec { position: absolute; inset: 0; overflow: clip; pointer-events: none; user-select: none; }
        .fe-think-sweep { position: absolute; inset: 0; overflow: hidden; color: var(--dsw-alias-label-shimmer, rgba(255,255,255,.45)); mask-image: linear-gradient(105deg, transparent 0%, black 40% 60%, transparent 100%); transform: translate(-100%); animation-name: feRowShimmerSweep; }
        .fe-think-sweep * { color: inherit !important; }
        .fe-think-sweep [data-shimmer-decoration] { background: currentColor; }
        .fe-think-highlight { width: 100%; height: 100%; transform: translateX(100%); animation-name: feRowShimmerHighlight; }
        .fe-think-sweep, .fe-think-highlight { animation-duration: 1.5s; animation-delay: .3s; animation-timing-function: steps(48, end); animation-iteration-count: infinite; }
        @keyframes feRowShimmerSweep { 0% { transform: translateX(-100%); } 66.6667%, 100% { transform: translateX(100%); } }
        @keyframes feRowShimmerHighlight { 0% { transform: translateX(100%); } 66.6667%, 100% { transform: translateX(-100%); } }
        @media (prefers-reduced-motion: reduce) { .fe-think-shimmer .fe-think-dec { display: none; } .fe-think-sweep, .fe-think-highlight { animation: none; } }
        .fe-visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }

        .fe-stream-content {
            white-space: pre-wrap;
            word-break: break-word;
        }

        .input-area {
            display: flex;
            gap: 8px;
            padding-top: 12px;
            border-top: 1px solid hsla(0, 0%, 100%, 0.1);
        }

        #inputBox {
            flex: 1;
            min-height: 40px;
            max-height: 120px;
            padding: 10px 12px;
            border: 1px solid hsla(0, 0%, 100%, 0.15);
            border-radius: 10px;
            background: hsla(0, 0%, 100%, 0.05);
            color: #e0e0e0;
            font-size: 14px;
            font-family: inherit;
            resize: none;
            outline: none;
            line-height: 1.5;
        }

        #inputBox:focus {
            border-color: hsl(210, 60%, 50%);
        }

        #inputBox::placeholder {
            color: hsla(0, 0%, 100%, 0.3);
        }

        #sendBtn {
            width: 44px;
            height: 40px;
            border: none;
            border-radius: 10px;
            background: hsl(210, 60%, 50%);
            color: #fff;
            font-size: 18px;
            cursor: pointer;
            display: flex;
            align-items: center;
            justify-content: center;
            transition: background 0.2s;
            flex-shrink: 0;
        }

        #sendBtn:hover {
            background: hsl(210, 60%, 60%);
        }

        #sendBtn:disabled {
            opacity: 0.5;
            cursor: not-allowed;
        }

        @keyframes fadeInUp {
            from {
                opacity: 0;
                transform: translateY(8px);
            }
            to {
                opacity: 1;
                transform: translateY(0);
            }
        }
    </style>
</head>
<body>
    <div class="chat-container">
        <div class="messages" id="messages"></div>
        <div class="input-area">
            <textarea id="inputBox" placeholder="输入消息，Enter 发送，Shift+Enter 换行" rows="1"></textarea>
            <button id="sendBtn" title="发送">➤</button>
        </div>
    </div>

    <script>
        /* ========== 状态管理 ========== */
        var state = {
            character: null,      // 当前角色信息（从酒馆获取）
            messages: [],         // 聊天历史（内存中，不写入酒馆楼层）
            isGenerating: false   // 生成中标志
        };

        /* ========== DOM 引用 ========== */
        var dom = {
            messages: document.getElementById('messages'),
            inputBox: document.getElementById('inputBox'),
            sendBtn: document.getElementById('sendBtn')
        };

        /* ========== 渲染消息到前端界面 ========== */
        function renderMessage(role, content, isLoading) {
            var row = document.createElement('div');
            row.className = 'msg-row ' + role;

            var avatar = document.createElement('div');
            avatar.className = 'msg-avatar';
            avatar.textContent = role === 'user' ? '我' : 'AI';

            var bubble = document.createElement('div');
            bubble.className = 'msg-bubble' + (isLoading ? ' loading' : '');
            bubble.textContent = content;

            row.appendChild(avatar);
            row.appendChild(bubble);
            dom.messages.appendChild(row);

            // 滚动到底部
            dom.messages.scrollTop = dom.messages.scrollHeight;
            return bubble;
        }

        /* ========== 流式静默调用AI（不显示在酒馆聊天中） ==========
         * ★v317（deepseek-harness 语义）：reasoning 独立通道，不拼入正文。
         * 参数 should_stream:true / should_return_reasoning:true / disable_extras:true / stop_everything:true
         * 监听 iframe_events.STREAM_TOKEN_RECEIVED_FULLY(full_text, generation_id) 按 generation_id
         * 过滤实时回传，onStream(fullText) 逐段渲染正文（纯文本，无思考标签）；
         * 完成后返回 { text, reasoning } —— reasoning 交由「思考」行按 dsh ReasoningRow 渲染。
         * 生成结果不创建酒馆楼层，只在前端界面展示
         */
        /* ★v318.1 dsh 当前版本 IconThinkOutlineRegular 思考图标（0 层卡版，同主界面 artwork） */
        var FE_THINK_SVG =
            '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg" stroke="currentColor" stroke-width="1" aria-hidden="true">' +
            '<path d="M6.51867 12.3282C7.29816 12.6011 8.16475 12.6514 9.02269 12.4216C9.57879 12.2726 10.0784 12.0185 10.5087 11.6888C10.7819 12.0555 11.1606 12.3304 11.5913 12.4805C10.9688 13.029 10.2149 13.4478 9.35911 13.6771C8.13946 14.0038 6.90632 13.8971 5.82126 13.4533C6.15821 13.1562 6.4021 12.7652 6.51867 12.3282ZM9.17629 2.89409C11.1101 3.34433 12.739 4.81872 13.2889 6.87043C13.4219 7.3665 13.4811 7.8649 13.4774 8.35466C13.0924 8.13213 12.6422 8.01837 12.1741 8.05276L12.1711 8.05257C12.1539 7.77199 12.109 7.48889 12.0334 7.20684C11.6363 5.72533 10.5048 4.6372 9.13549 4.22844C9.25559 3.87667 9.29214 3.49087 9.22309 3.09892C9.2108 3.02922 9.19451 2.96108 9.17629 2.89409ZM4.7311 3.89107L4.78302 4.11879C4.87648 4.4488 5.04146 4.74263 5.25579 4.98896C3.98078 6.01355 3.35848 7.72904 3.8089 9.41059C3.81828 9.44559 3.82866 9.48025 3.83885 9.51479C3.38217 9.61268 2.98548 9.84137 2.68107 10.1556C2.63414 10.022 2.5897 9.88632 2.55244 9.74726C1.93301 7.43489 2.86717 5.07173 4.71504 3.76697L4.7311 3.89107Z" fill="currentColor"/>' +
            '<path d="M7.99136 5.28105C8.87501 5.28105 9.59136 4.56471 9.59136 3.68105C9.59136 2.7974 8.87501 2.08105 7.99136 2.08105C7.1077 2.08105 6.39136 2.7974 6.39136 3.68105C6.39136 4.56471 7.1077 5.28105 7.99136 5.28105Z" stroke="currentColor"/>' +
            '<path d="M3.94009 12.9417C4.82374 12.9417 5.54009 12.2254 5.54009 11.3417C5.54009 10.458 4.82374 9.7417 3.94009 9.7417C3.05643 9.7417 2.34009 10.458 2.34009 11.3417C2.34009 12.2254 3.05643 12.9417 3.94009 12.9417Z" stroke="currentColor"/>' +
            '<path d="M12.0851 12.9417C12.9688 12.9417 13.6851 12.2254 13.6851 11.3417C13.6851 10.458 12.9688 9.7417 12.0851 9.7417C11.2015 9.7417 10.4851 10.458 10.4851 11.3417C10.4851 12.2254 11.2015 12.9417 12.0851 12.9417Z" stroke="currentColor"/>' +
            '</svg>';
        /* ★v317 deepseek-harness IconChevronDownOutlineRegular 折叠箭头（artwork.ts 原样 path，0 层卡版） */
        var FE_CHEVRON_DOWN_SVG =
            '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg" stroke-width="1" aria-hidden="true">' +
            '<path d="M4 6L7.29289 9.29289C7.68342 9.68342 8.31658 9.68342 8.70711 9.29289L12 6" stroke="currentColor"/>' +
            '</svg>';
        /* ★v317.6 dsh reasoning-text.ts 1:1：展示前剥离 <signature>…</signature> 思维签名前缀 */
        function feReasoningText(text) {
            var s = String(text == null ? '' : text);
            if (s.charAt(0) !== '<') return s;
            var opening = '<signature>';
            if (opening.startsWith(s)) return '';
            if (s.indexOf(opening) !== 0) return s;
            var closing = '</signature>';
            var end = s.indexOf(closing, opening.length);
            if (end === -1) return '';
            var start = end + closing.length;
            while (start < s.length) {
                if (s.charAt(start) === '\n') start++;
                else if (s.charAt(start) === '\r' && s.charAt(start + 1) === '\n') start += 2;
                else break;
            }
            return s.slice(start);
        }
        /* deepseek-harness 折叠摘要逻辑：running 取「最新完成的段落首行」，done 取「第一行」 */
        function feFirstLine(text) {
            var nl = text.indexOf('\n');
            return nl === -1 ? text : text.slice(0, nl);
        }
        function feLatestCompletedParagraphFirstLine(text) {
            var summary = '', paragraphStart = 0;
            var separator = /\r?\n(?:[\t ]*\r?\n)+/g;
            while (true) {
                var nextParagraph = separator.exec(text);
                var paragraphEnd = nextParagraph === null ? text.length : nextParagraph.index + nextParagraph[0].indexOf('\n');
                var newline = text.indexOf('\n', paragraphStart);
                if (newline !== -1 && newline <= paragraphEnd) {
                    var candidate = text.slice(paragraphStart, newline).trim();
                    if (candidate !== '') summary = candidate;
                }
                if (nextParagraph === null) return summary;
                paragraphStart = nextParagraph.index + nextParagraph[0].length;
            }
        }
        async function callParentApi(promptToUse, onStream, useStream, onReasoning) {
            // ★v205 修复：useStream 参数控制是否流式（默认 true），与顶栏流式开关联动
            if (useStream === undefined) useStream = true;
            if (window.parent && window.parent.TavernHelper &&
                typeof window.parent.TavernHelper.generate === 'function') {
                var tavernGenerateFunc = window.parent.TavernHelper.generate;
                var evtOn = (typeof eventOn === 'function') ? eventOn :
                    (window.parent.eventOn ? window.parent.eventOn.bind(window.parent) : null);
                var evts = (typeof iframe_events !== 'undefined') ? iframe_events :
                    (window.parent.iframe_events || null);
                var genId = 'fe-chat-' + Date.now() + '-' + Math.floor(Math.random() * 9999);
                var stopHandle = null;
                // ★复核修复（流式症状2-0层卡死）：fe 的 generate 原为裸调用（无任何超时），
                //   模型/后端挂起时 0 层界面永久 loading。补超时：
                //   ★用户要求取消 60s 空闲超时：流式模式（useStream=true）不再设任何时间限制，
                //   无限等待（慢思考/长停顿不被误杀），停止由用户/模型端决定；
                //   非流式模式（无活跃信号）保留固定 5 分钟预算防永久 loading。
                //   中止前尝试 stopGenerationById 真停止本次生成。
                var _feIdleTimer = null;
                var _feClearIdle = function() { if (_feIdleTimer) { clearInterval(_feIdleTimer); _feIdleTimer = null; } };
                var _feTimeoutWatch = null;
                if (!useStream) {
                    var _feDeadline = Date.now() + 300000;
                    _feTimeoutWatch = new Promise(function(_feRes, _feRej) {
                        _feIdleTimer = setInterval(function() {
                            if (Date.now() >= _feDeadline) {
                                clearInterval(_feIdleTimer);
                                _feIdleTimer = null;
                                try {
                                    if (window.parent && window.parent.TavernHelper &&
                                        typeof window.parent.TavernHelper.stopGenerationById === 'function') {
                                        window.parent.TavernHelper.stopGenerationById(genId);
                                    }
                                } catch (_feStopErr) {}
                                _feRej(new Error('生成超时（5分钟）'));
                            }
                        }, 3000);
                    });
                }
                if (useStream && evtOn && evts && evts.STREAM_TOKEN_RECEIVED_FULLY) {
                    try {
                        stopHandle = evtOn(evts.STREAM_TOKEN_RECEIVED_FULLY, function(fullText, gid) {
                            // ★修复（流式症状1-不流式）：与 callAIStream 同款放宽——仅确认是本次本机
                            //   生成的 ID（fe-chat- 前缀）且不匹配时才丢弃；其他回调参数格式一律放行，
                            //   避免版本差异导致领域规范同步"开了流式却不流式"。
                            if (gid && /^fe-chat-/.test(String(gid)) && String(gid) !== genId) return;
                            var ft = String(fullText || '');
                            if (onStream) onStream(ft);
                        });
                    } catch (e) { stopHandle = null; }
                }
                // ★v318 真·实时思考：订阅酒馆助手 reasoning 流事件（与主界面 callAIStream 同一通道）
                // ★3.1.33 增加酒馆核心 STREAM_REASONING_DONE 完成态兜底（静默 generate 下助手事件可能不透传）
                var reasoningStopHandles = [];
                var _feCoreReasoning = '';
                var _feRealtimeGot = false;
                var _pushFeReasoning = function(text, done) {
                    if (onReasoning) { try { onReasoning(text, done); } catch (e) {} }
                };
                if (evtOn && evts) {
                    try {
                        var _evtReasoningFe = evts.REASONING_TOKEN_RECEIVED_FULLY || 'js_reasoning_token_received_fully';
                        var _hReasoningFe = evtOn(_evtReasoningFe, function(fullReasoning, gid) {
                            if (gid && /^fe-chat-/.test(String(gid)) && String(gid) !== genId) return;
                            var _rt = (typeof fullReasoning === 'string') ? fullReasoning
                                : (fullReasoning && typeof fullReasoning === 'object' ? (cwExtractAIReasoning(fullReasoning) || cwExtractAIText(fullReasoning)) : String(fullReasoning || ''));
                            if (!_rt) return;
                            _feRealtimeGot = true;
                            _pushFeReasoning(_rt, false);
                        });
                        if (_hReasoningFe) reasoningStopHandles.push(_hReasoningFe);
                    } catch (e) {}
                    try {
                        var _evtCoreDoneFe = evts.STREAM_REASONING_DONE || 'stream_reasoning_done';
                        var _hCoreDoneFe = evtOn(_evtCoreDoneFe, function(doneReasoning) {
                            var _rt = (typeof doneReasoning === 'string') ? doneReasoning
                                : (doneReasoning && typeof doneReasoning === 'object' ? (cwExtractAIReasoning(doneReasoning) || cwExtractAIText(doneReasoning)) : '');
                            if (!_rt || !_rt.trim()) return;
                            _feCoreReasoning = _rt.trim();
                            if (!_feRealtimeGot) _pushFeReasoning(_feCoreReasoning, true);
                        });
                        if (_hCoreDoneFe) reasoningStopHandles.push(_hCoreDoneFe);
                    } catch (e) {}
                }
                var _stopReasoningFe = function() {
                    for (var _ri = 0; _ri < reasoningStopHandles.length; _ri++) {
                        var _h = reasoningStopHandles[_ri];
                        if (_h && typeof _h.stop === 'function') { try { _h.stop(); } catch (e) {} }
                    }
                    reasoningStopHandles = [];
                };
                try {
                    var params = {
                        user_input: promptToUse,
                        should_stream: useStream,
                        should_return_reasoning: true,
                        disable_extras: true,
                        stop_everything: true,
                        generation_id: genId
                    };
                    var response;
                    try {
                        // ★用户要求取消 60s 空闲超时：流式模式直接 await（无限等待）；
                        //   仅非流式模式有 5 分钟固定预算（_feTimeoutWatch 存在时 race）。
                        response = _feTimeoutWatch
                            ? await Promise.race([tavernGenerateFunc(params), _feTimeoutWatch])
                            : await tavernGenerateFunc(params);
                        _feClearIdle();
                    } catch (err2) {
                        _feClearIdle();
                        throw err2;
                    }
                    if (stopHandle && typeof stopHandle.stop === 'function') { try { stopHandle.stop(); } catch (e) {} }
                    _stopReasoningFe();
                    // ★v317（deepseek-harness）：reasoning 独立交付，正文不含思考标签
                    // ★3.1.33：response.reasoning 缺失时用多字段提取（reasoning_content/thinking/
                    //   Anthropic/Gemini 结构），再回退核心 STREAM_REASONING_DONE 累积值。
                    if (response && typeof response === 'object' && response.content !== undefined) {
                        var content = String(response.content || '');
                        var reasoning = (response.reasoning ? String(response.reasoning) : '')
                            || cwExtractAIReasoning(response)
                            || _feCoreReasoning || '';
                        return { text: content.trim(), reasoning: String(reasoning || '').trim() };
                    }
                    var _feFallbackReasoning = cwExtractAIReasoning(response) || _feCoreReasoning || '';
                    return { text: String(response || '').trim(), reasoning: String(_feFallbackReasoning || '').trim() };
                } catch (err) {
                    if (stopHandle && typeof stopHandle.stop === 'function') { try { stopHandle.stop(); } catch (e2) {} }
                    _stopReasoningFe();
                    throw err;
                }
            } else {
                // 没有 TavernHelper 时走本地模拟回复（开发调试用）
                console.warn('[聊天界面] TavernHelper 不可用，返回模拟回复');
                return { text: '（模拟回复）收到你的消息：' + promptToUse, reasoning: '' };
            }
        }

        /* ========== 发送消息 ========== */
        // ★v205 斜杠命令系统（对标 deepseek-harness commands）：/xxx 直接执行，不发送给 AI
        var _SLASH_COMMANDS = {
          help: { desc: '显示所有可用命令', handler: function() {
            var cmds = Object.keys(_SLASH_COMMANDS).map(function(k){ return '/' + k + ' — ' + _SLASH_COMMANDS[k].desc; }).join('\n');
            renderMessage('assistant', '**可用斜杠命令：**\n\n' + cmds + '\n\n输入普通文本则正常对话。');
          }},
          clear: { desc: '清空对话历史（保留卡片数据）', handler: function() {
            state.messages = [];
            var c = document.getElementById('chatMessages');
            if (c) c.innerHTML = '';
            showToast('对话已清空', 'info', 2000);
          }},
          export: { desc: '导出当前角色卡为 JSON', handler: function() {
            try {
              var data = typeof getCardData === 'function' ? getCardData() : (window.__cardData || {});
              var blob = new Blob([JSON.stringify(data, null, 2)], {type: 'application/json'});
              var url = URL.createObjectURL(blob);
              var a = document.createElement('a');
              a.href = url; a.download = 'character_card.json'; a.click();
              URL.revokeObjectURL(url);
              showToast('卡片已导出', 'success', 2000);
            } catch(e) { showToast('导出失败: ' + e.message, 'error', 3000); }
          }},
          reset: { desc: '重置卡片到初始状态', handler: function() {
            if (window.confirm('确定要重置卡片吗？所有未导出的修改将丢失。')) {
              try {
                if (typeof resetCardData === 'function') resetCardData();
                state.messages = [];
                var c = document.getElementById('chatMessages');
                if (c) c.innerHTML = '';
                showToast('卡片已重置', 'info', 2000);
              } catch(e) { showToast('重置失败: ' + e.message, 'error', 3000); }
            }
          }},
          theme: { desc: '切换明暗主题', handler: function() {
            try {
              var cur = document.documentElement.getAttribute('data-theme') || 'light';
              var next = cur === 'light' ? 'dark' : 'light';
              document.documentElement.setAttribute('data-theme', next);
              localStorage.setItem('cw-theme', next);
              showToast('已切换到' + (next === 'dark' ? '暗色' : '亮色') + '主题', 'info', 1500);
            } catch(e) {}
          }},
          compact: { desc: '手动压缩对话历史', handler: function() {
            try {
              if (typeof window.__cwManualCompact === 'function') window.__cwManualCompact();
              else showToast('压缩功能不可用', 'error', 2000);
            } catch(e) { showToast('压缩失败: ' + e.message, 'error', 3000); }
          }},
          status: { desc: '显示当前会话状态', handler: function() {
            var msgs = state.messages ? state.messages.length : 0;
            var gen = state.isGenerating ? '生成中' : '空闲';
            var tab = window.__tab_activeTab || 'card';
            renderMessage('assistant', '**会话状态**\n\n- 消息数：' + msgs + '\n- 状态：' + gen + '\n- 当前Tab：' + tab + '\n- 版本：' + (typeof CARDER_VERSION !== 'undefined' ? CARDER_VERSION : 'unknown'));
          }},
          stop: { desc: '停止当前生成', handler: function() {
            try {
              window.__cwAbortRequested = true;
              if (typeof window.__cwCurrentGenId !== 'undefined' && window.__cwCurrentGenId && typeof requestAbort === 'function') {
                requestAbort(window.__cwCurrentGenId);
              }
              showToast('已请求停止', 'info', 1500);
            } catch(e) {}
          }}
        };
        async function sendMessage() {
            var text = dom.inputBox.value.trim();
            if (!text || state.isGenerating) return;

            // ★v205 斜杠命令检测：/xxx 格式直接执行，不发送给 AI
            if (text.charAt(0) === '/' && text.length > 1) {
              var _cmdMatch = text.match(/^\/([a-z]+)(?:\s+(.*))?$/i);
              if (_cmdMatch) {
                var _cmd = _cmdMatch[1].toLowerCase();
                var _arg = _cmdMatch[2] || '';
                if (_SLASH_COMMANDS[_cmd]) {
                  dom.inputBox.value = '';
                  dom.inputBox.style.height = 'auto';
                  try { _SLASH_COMMANDS[_cmd].handler(_arg); } catch(_ce) { showToast('命令执行失败: ' + _ce.message, 'error', 3000); }
                  return;
                } else {
                  showToast('未知命令: /' + _cmd + '（输入 /help 查看可用命令）', 'error', 3000);
                  return;
                }
              }
            }

            // 1. 清空输入框
            dom.inputBox.value = '';
            dom.inputBox.style.height = 'auto';

            // 2. 渲染用户消息（只在前端界面展示）
            renderMessage('user', text);
            state.messages.push({ role: 'user', content: text });

            // 3. 显示AI加载中 → ★v317 思考行（deepseek-harness ReasoningRow 移植：running 摘要+扫光，完成折叠首行摘要，点击展开）
            state.isGenerating = true;
            dom.sendBtn.disabled = true;
            var aiRow = renderMessage('assistant', '', false);
            var bubble = aiRow.querySelector('.msg-bubble') || aiRow;
            var thinkHead = document.createElement('div');
            thinkHead.className = 'fe-think';
            thinkHead.setAttribute('data-live', 'true'); // v318.2 思考进行中自动展开的限高窗口
            thinkHead.setAttribute('data-state', 'running');
            thinkHead.setAttribute('tabindex', '0');
            thinkHead.setAttribute('role', 'button');
            thinkHead.setAttribute('aria-expanded', 'false');
            thinkHead.innerHTML =
                '<span class="fe-visually-hidden">运行中</span>' +
                '<div class="fe-think-open">' +
                '<div class="fe-think-header" data-disclosure-header>' +
                '<div class="fe-think-row" data-disclosure-row data-expandable>' +
                '<span class="fe-think-leading">' +
                '<span class="fe-think-icon-idle">' + FE_THINK_SVG + '</span>' +
                '<span class="fe-think-chevron">' + FE_CHEVRON_DOWN_SVG + '</span>' +
                '</span>' +
                '<span class="fe-think-shimmer" data-shimmer="true">' +
                '<span class="fe-think-shimmer-content">' +
                '<span class="fe-think-title fe-think-shimmer-text">思考</span>' +
                '<span class="fe-think-sep" data-shimmer-decoration aria-hidden="true"></span>' +
                '<span class="fe-think-summary" data-streaming="true"><span class="fe-think-summary-text"><span class="fe-think-shimmer-text"></span></span></span>' +
                '</span>' +
                '<span class="fe-think-dec" aria-hidden="true" inert="">' +
                '<span class="fe-think-sweep"><span class="fe-think-shimmer-content fe-think-highlight">' +
                '<span class="fe-think-title fe-think-shimmer-text" data-shimmer-text="思考"></span>' +
                '<span class="fe-think-sep" data-shimmer-decoration aria-hidden="true"></span>' +
                '<span class="fe-think-summary" data-streaming="true"><span class="fe-think-summary-text"><span class="fe-think-shimmer-text" data-shimmer-text=""></span></span></span>' +
                '</span></span></span>' +
                '</span>' +
                '</div></div></div>';
            var thinkShimmer = thinkHead.querySelector('.fe-think-shimmer');
            function feEsc(t) { return String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }
            // ★v317 正文最小安全 Markdown（dsh MarkdownText compact 子集）：先转义再应用内联标记
            function feMarkdownCompact(raw) {
                var h = feEsc(raw == null ? '' : String(raw));
                var _fences = [];
                h = h.replace(/\`\`\`([\w-]*)\n([\s\S]*?)\`\`\`/g, function(mm, ll, bb) {
                    _fences.push('<pre class="fe-think-pre"><code>' + bb.replace(/\s+$/, '') + '</code></pre>');
                    return '\u0000FENCE' + (_fences.length - 1) + '\u0000';
                });
                var _codes = [];
                h = h.replace(/\`([^\`\n]+)\`/g, function(mm, cc) { _codes.push('<code>' + cc + '</code>'); return '\u0000CODE' + (_codes.length - 1) + '\u0000'; });
                h = h.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
                h = h.replace(/~~([^~\n]+)~~/g, '<s>$1</s>');
                h = h.replace(/(^|[^\w*])\*([^*\n]+)\*(?=$|[^\w*])/g, '$1<em>$2</em>');
                h = h.replace(/\[([^\]\n]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
                h = h.replace(/\u0000CODE(\d+)\u0000/g, function(mm, ii) { return _codes[+ii]; });
                return h.replace(/\u0000FENCE(\d+)\u0000/g, function(mm, ii) { return _fences[+ii]; });
            }
            // ★v318.1 dsh 逐层结构：外层 shimmer(active) > content > [内层标题 shimmer + 分隔点 + summary > summaryText > 内层摘要 shimmer]
            //   装饰副本仅在 running 时渲染，副本里的内层 shimmer 退化为 data-shimmer-text 文本 span
            function feHeaderShimmerHtml(running, sum) {
                var _feTitle = running ? '思考中…' : '已深度思考';
                var sep = '<span class="fe-think-sep" data-shimmer-decoration aria-hidden="true"></span>';
                var stAttr = running ? ' data-streaming="true"' : '';
                var titleReal = '<span class="fe-think-shimmer fe-think-title">' +
                    '<span class="fe-think-shimmer-content"><span class="fe-think-shimmer-text">' + _feTitle + '</span></span></span>';
                var sumReal = '<span class="fe-think-summary"' + stAttr + '><span class="fe-think-summary-text">' +
                    '<span class="fe-think-shimmer"><span class="fe-think-shimmer-content">' +
                    '<span class="fe-think-shimmer-text">' + sum + '</span></span></span>' +
                    '</span></span>';
                var real = '<span class="fe-think-shimmer-content">' + titleReal + sep + sumReal + '</span>';
                if (!running) return real;
                var decTitle = '<span class="fe-think-title fe-think-shimmer-text" data-shimmer-text="' + _feTitle + '"></span>';
                var decSum = '<span class="fe-think-summary"' + stAttr + '><span class="fe-think-summary-text">' +
                    '<span class="fe-think-shimmer-text" data-shimmer-text="' + sum + '"></span></span></span>';
                return real +
                    '<span class="fe-think-dec" aria-hidden="true" inert="">' +
                    '<span class="fe-think-sweep"><span class="fe-think-shimmer-content fe-think-highlight">' + decTitle + sep + decSum + '</span></span></span>';
            }
            var thinkSum = thinkHead.querySelector('.fe-think-summary');
            var thinkBody = document.createElement('div');
            thinkBody.className = 'fe-think-body';
            thinkBody.setAttribute('data-markdown-variant', 'compact');
            thinkBody.style.display = 'none';
            var contentEl = document.createElement('div');
            contentEl.className = 'fe-stream-content';
            bubble.appendChild(thinkHead);
            bubble.appendChild(thinkBody);
            bubble.appendChild(contentEl);
            var streamState = { bodyOpen: false };
            // dsh ReasoningRow 语义：收起=summary（running 用 latestCompletedParagraphFirstLine，settled 用 firstLine，均去 **）；展开=完整 text
            var thinkState = { bodyOpen: false, reasoning: '', done: false };
            function feUpdateSummary() {
                if (!thinkShimmer) return;
                var t = thinkState.reasoning || '';
                var sum = '';
                if (thinkState.done) sum = feFirstLine(t);
                else sum = feLatestCompletedParagraphFirstLine(t);
                sum = sum.replace(/\*\*/g, '');
                // dsh: preview = !expanded && summary !== ''——摘要非空才显示 sep+summary（展开时 CSS :not([data-preview]) 隐藏）
                if (!thinkState.bodyOpen && sum !== '') thinkHead.setAttribute('data-preview', 'true');
                else thinkHead.removeAttribute('data-preview');
                var running = !thinkState.done;
                // ★v318.1 只有摘要/状态变化才重建 header：reasoning 流事件 ~30 次/秒，
                //   每帧 innerHTML 重建会让扫光动画不断从头重启（看起来像"没动画"）
                var _feHdrKey = (running ? 'r|' : 'o|') + sum;
                if (thinkHead._feHdrKey === _feHdrKey) return;
                thinkHead._feHdrKey = _feHdrKey;
                if (running) thinkShimmer.setAttribute('data-shimmer', 'true');
                else thinkShimmer.removeAttribute('data-shimmer');
                thinkShimmer.innerHTML = feHeaderShimmerHtml(running, feEsc(sum));
            }
            var thinkOpenEl = thinkHead.querySelector('.fe-think-open');
            function feSetExpanded(expanded) {
                thinkState.bodyOpen = !!expanded;
                thinkHead.setAttribute('aria-expanded', thinkState.bodyOpen ? 'true' : 'false');
                // dsh: data-expanded 在 ReasoningRow.root、data-open 在 DisclosureRow.root——关闭时移除属性
                if (thinkState.bodyOpen) {
                    thinkHead.setAttribute('data-expanded', 'true');
                    if (thinkOpenEl) thinkOpenEl.setAttribute('data-open', 'true');
                } else {
                    thinkHead.removeAttribute('data-expanded');
                    if (thinkOpenEl) thinkOpenEl.removeAttribute('data-open');
                }
                // dsh keepContentWhenOpen=false：展开时 data-preview 移除 → CSS 隐藏 sep+summary（正文替代其位置）
                feUpdateSummary();
                thinkBody.style.display = thinkState.bodyOpen ? '' : 'none';
                if (thinkState.bodyOpen) thinkBody.scrollTop = thinkBody.scrollHeight;
            }
            // 点击整行切换展开/收起（deepseek-harness expandOnRowClick + 键盘）
            thinkHead.onclick = function() { feUserToggled = true; feSetExpanded(!thinkState.bodyOpen); };
            thinkHead.onkeydown = function(e) {
                var k = e && e.key;
                if (k === 'Enter' || k === ' ') { if (e.preventDefault) e.preventDefault(); feUserToggled = true; feSetExpanded(!thinkState.bodyOpen); }
            };
            // ★v317：正文纯文本流式通道（reasoning 独立通道，无思考标签解析/状态机）
            var prevLen = 0, prevFull = '';
            var feLastFeedAt = 0;
            var streamBuf = '', feRafId = null, feStreaming = true, feFrame = 0;
            function feApplyDelta(delta) {
                if (!delta) return;
                contentEl.textContent += delta;
            }
            function feFlush() {
                feRafId = null;
                if (streamBuf.length > 0) {
                    var beforeLen = streamBuf.length;
                    var chunkSize = Math.min(streamBuf.length, Math.max(2, Math.ceil(streamBuf.length / 6)));
                    var chunk = streamBuf.slice(0, chunkSize);
                    feApplyDelta(chunk);
                    streamBuf = streamBuf.slice(chunkSize);
                    // 死锁保护：流式进行中跳过本帧等新内容；流式结束/5s 无新事件 → 强制刷残留
                    if (streamBuf.length === beforeLen && streamBuf.length > 0) {
                        if (!feStreaming || (feLastFeedAt && Date.now() - feLastFeedAt > 5000)) {
                            contentEl.textContent += streamBuf.charAt(0);
                            streamBuf = streamBuf.slice(1);
                        }
                    }
                }
                feFrame++;
                dom.messages.scrollTop = dom.messages.scrollHeight;
                if (streamBuf.length > 0) feRafId = requestAnimationFrame(feFlush);
            }

            // ★v318 真·实时思考（FE 0 层）：reasoning 流事件直接驱动思考行，
            //   正文首字到达即折叠，生成结束不再补放（与主界面 callAIStream 同一语义）
            var feLiveThink = false;
            var feThinkClosed = false;
            var feBodyStarted = false;
            // ★v318.2 思考进行中自动展开一小段（同主界面）；用户手动点开/收起后不再托管
            var feAutoOpened = false;
            var feUserToggled = false;
            var feLastBodyAt = 0;
            function feOnReasoning(fullText) {
                if (feThinkClosed) return;
                var _t = feReasoningText(String(fullText || ''));
                if (!_t) return;
                feLiveThink = true;
                thinkState.reasoning = _t;
                thinkState.done = false;
                thinkHead.style.display = '';
                thinkHead.setAttribute('data-state', 'running');
                if (!feAutoOpened && !feUserToggled && !thinkState.bodyOpen) {
                    feAutoOpened = true;
                    feSetExpanded(true);
                }
                feUpdateSummary();
                var _nowB = Date.now();
                if (thinkState.bodyOpen && _nowB - feLastBodyAt >= 50) {
                    feLastBodyAt = _nowB;
                    thinkBody.innerHTML = feMarkdownCompact(_t);
                }
                if (thinkState.bodyOpen) { try { thinkBody.scrollTop = thinkBody.scrollHeight; } catch (_feScErr) {} }
            }
            function feFinishThink(finalText) {
                if (feThinkClosed) return;
                feThinkClosed = true;
                var _t = feReasoningText(String(finalText || thinkState.reasoning || ''));
                if (!_t.trim()) {
                    thinkHead.style.display = 'none';
                    thinkBody.style.display = 'none';
                    return;
                }
                thinkState.reasoning = _t;
                thinkState.done = true;
                thinkHead.style.display = '';
                thinkHead.setAttribute('data-state', 'ok');
                var _a11yEl = thinkHead.querySelector('.fe-visually-hidden');
                if (_a11yEl) _a11yEl.remove();
                thinkBody.innerHTML = feMarkdownCompact(_t);
                thinkBody.setAttribute('data-text-interaction-source', '');
                feAutoOpened = false;
                // 用户手动展开过 → 保留用户的展开状态；否则自动折叠回「已思考 · 摘要」
                if (!feUserToggled) feSetExpanded(false);
            }

            // 4. 流式调用AI（正文纯文本增量渲染 + 缓冲平滑）
            try {
                // 拼接提示词：聊天历史 + 当前用户消息
                var prompt = buildPrompt(state.messages);
                // ★v205 修复：与顶栏流式开关联动，关闭时走非流式
                var _useStream = (typeof getStreamMode === 'function') ? getStreamMode() !== 'off' : true;
                var aiResponse = await callParentApi(prompt, function(fullText) {
                    var t = String(fullText || '');
                    // ★v318 正文首字到达 = 思考阶段结束 → 折叠思考行（先把正文上屏顺序对齐 dsh）
                    if (!feBodyStarted && t) {
                        feBodyStarted = true;
                        setTimeout(function() { feFinishThink(thinkState.reasoning); }, 80);
                    }
                    feLastFeedAt = Date.now();
                    if (t === prevFull) return;
                    var delta = t.slice(prevLen);
                    prevLen = t.length;
                    prevFull = t;
                    if (delta) streamBuf += delta;
                    if (feRafId == null && streamBuf.length > 0) feRafId = requestAnimationFrame(feFlush);
                }, _useStream, feOnReasoning);

                // 5. 最终渲染：reasoning → 思考行逐帧回放（dsh reasoning-delta 增量视觉）；
                //    正文 → contentEl（流式期间已实时填充，此处兜底赋值）
                var _contentText = String((aiResponse && aiResponse.text) || '').trim();
                var _r = (aiResponse && aiResponse.reasoning) ? String(aiResponse.reasoning).trim() : '';
                if (feLiveThink) {
                    // ★v318 实时思考已逐字显示 → 直接收尾折叠（不再补放，避免"生成结束后又演一遍"）
                    feFinishThink(_r || thinkState.reasoning);
                } else if (_r) {
                    // ★v317.5 FE 思考逐帧回放：不再生成结束瞬间 done——以逐帧打字节奏喂入 thinkState
                    //   （每帧 16ms 推进 1~3 字符），running 摘要逐帧刷新（latestCompletedParagraphFirstLine），
                    //   文字逐字实时增长（dsh reasoning-delta 语义）；推完后 block-end → ok 态 + 自动收起。
                    // ★v317.6 dsh reasoning-text：每帧先剥离 <signature> 前缀（hidden 语义），
                    //   剥离后无内容 → 思考行不渲染（等价 dsh「无 reasoning 块不渲染」）。
                    var _feRpRaw = feReasoningText(_r);
                    if (!_feRpRaw.trim()) {
                        thinkHead.style.display = 'none';
                        thinkBody.style.display = 'none';
                    } else {
                        thinkHead.style.display = ''; // 正文首字时可能已隐藏（无实时思考）→ 补放前恢复
                        thinkState.reasoning = '';
                        thinkState.done = false;
                        thinkHead.setAttribute('data-state', 'running');
                        var _feRpFull = _feRpRaw;
                        // ★v317.9 节奏对齐真实中文推理（同主界面）：24ms/帧推 1 字符（长思考 2），
                        //   段落（空行）边界后停顿 220ms——不再是 16ms×3 的匀速刷屏
                        var _feRpStep = _feRpFull.length > 800 ? 3 : 2;
                        var _feRpPos = 0;
                        var _feRpTick = function() {
                            _feRpPos = Math.min(_feRpFull.length, _feRpPos + _feRpStep);
                            thinkState.reasoning = feReasoningText(_feRpFull.slice(0, _feRpPos));
                            thinkState.done = _feRpPos >= _feRpFull.length;
                            feUpdateSummary();
                            if (thinkState.done) {
                                thinkBody.innerHTML = feMarkdownCompact(_feRpFull);
                                thinkHead.setAttribute('data-state', 'ok');
                                // dsh: running 才渲染「运行中」a11y 文本——settled 移除
                                var _feA11y = thinkHead.querySelector('.fe-visually-hidden');
                                if (_feA11y) _feA11y.remove();
                                thinkBody.setAttribute('data-text-interaction-source', '');
                                feUpdateSummary();
                                feSetExpanded(false);
                                return;
                            }
                            var _feTail = _feRpFull.slice(Math.max(0, _feRpPos - 6), _feRpPos);
                            setTimeout(_feRpTick, /\n\s*\n\s*$/.test(_feTail) ? 40 : 8);
                        };
                        _feRpTick();
                    }
                } else {
                    thinkHead.style.display = 'none';
                    thinkBody.style.display = 'none';
                }
                contentEl.textContent = _contentText;
                dom.messages.scrollTop = dom.messages.scrollHeight;
                bubble.classList.remove('loading');
                state.messages.push({ role: 'assistant', content: aiResponse.text, reasoning: aiResponse.reasoning || '' });
            } catch (err) {
                bubble.classList.remove('loading');
                contentEl.textContent = '⚠️ 生成失败：' + err.message;
            } finally {
                feStreaming = false;
                if (feRafId != null) { cancelAnimationFrame(feRafId); feRafId = null; }
                if (streamBuf.length > 0) { feApplyDelta(streamBuf); streamBuf = ''; }
                state.isGenerating = false;
                dom.sendBtn.disabled = false;
                // ★v205 ContextMeter：消息完成后更新上下文占用率
                try { if (typeof updateContextMeter === 'function') updateContextMeter(); } catch (_) {}
            }
        }

        /* ========== 构建提示词（聊天历史 + 系统提示） ========== */

        /* ========== 构建提示词（聊天历史 + 系统提示） ========== */
        function buildPrompt(history) {
            // 这里可以拼接角色设定、系统提示、聊天历史
            // 简化版：直接把最近几条消息拼成对话
            var parts = [];
            history.forEach(function(msg) {
                parts.push((msg.role === 'user' ? '用户：' : 'AI：') + msg.content);
            });
            return parts.join('\\n\\n');
        }

        /* ========== 绑定发送事件 ========== */
        dom.sendBtn.onclick = sendMessage;

        dom.inputBox.onkeydown = function(e) {
            // Enter 发送，Shift+Enter 换行
            if (e.key === 'Enter' && !e.shiftKey && state.character) {
                e.preventDefault();
                sendMessage();
            }
        };

        // 输入框自适应高度
        dom.inputBox.addEventListener('input', function() {
            this.style.height = 'auto';
            this.style.height = Math.min(this.scrollHeight, 120) + 'px';
        });

        /* ========== 初始化 ========== */
        function init() {
            // 获取当前角色信息（从酒馆）
            try {
                if (window.parent && window.parent.TavernHelper) {
                    // 可以在这里获取角色设定、世界书等信息
                    state.character = { name: '角色' };
                }
            } catch (e) {
                console.warn('[聊天界面] 初始化失败：', e);
            }

            // 显示欢迎消息
            renderMessage('assistant', '你好！我是你的AI伙伴，有什么想聊的吗？');
        }

        $(function() { init(); });
    </script>
</body>
</html>`;



  // ===== 意图分类规则（顶层常量，避免每轮 buildPrompt 重建对象）=====
  export const INTENT_RULES = {
    mvu: [
      { re: /mvu|initvar|zod|schema|stat_data|状态栏/i, w: 4 },
      { re: /变量|数值|属性|追踪|进度条/i, w: 3 },
      { re: /好感度|金钱|物品栏|背包|库存|装备/i, w: 3 },
      { re: /等级|经验|境界|亲密度|信任度|理智|恐惧/i, w: 3 },
      { re: /[\[［]mvu_update[\]］]/i, w: 5 }
    ],
    frontend: [
      // ⚠️修复：移除"美化/正则"泛词——用户提"正则/美化状态栏"等不含前端界面意图时
      //   此前会误命中 frontend（feIntent≥2）→ AI 收到前端规范后顺带输出正文美化HTML
      //   被提取器保存（"未经允许生成正文美化"通道之一）；正文美化场景由下方具体词覆盖
      { re: /界面|前端|面板|信纸|日记|气泡|论坛|数据卡|美化|正文美化|包装|包裹/i, w: 4 },
      { re: /渲染|排版|配色|样式|风格化|html模板/i, w: 3 },
      { re: /正文美化|\[界面\]/i, w: 5 },
      // 0层卡/界面内聊天（消息只在前端展示，不创建酒馆楼层）
      { re: /0层卡|零层卡|纯前端聊天|界面内聊天|界面内游玩|前端聊天界面|聊天界面卡/i, w: 5 },
      { re: /消息只在前端|不创建楼层|静默调用|静默生成|callParentApi|TavernHelper\.generate/i, w: 4 }
    ],
    card: [
      { re: /角色设定|人设|开场白|first_mes|世界观总纲/i, w: 2 },
      { re: /添加.{0,4}条目|写.{0,4}设定|删.{0,4}条目/i, w: 2 },
      { re: /世界书|触发词|keys\s*=/i, w: 1 }
    ],
    // EJS 领域（对齐《EJS实战指南_2026_ZOD版》）
    ejs: [
      { re: /\bejs\b/i, w: 5 },
      { re: /动态加载|条件加载|按条件展示|根据.{0,6}(变量|好感|阶段|等级|日期|时间|天气).{0,6}(显示|加载|切换|发送)/, w: 4 },
      { re: /多阶段|阶段切换|人设切换|分阶段|动态人设|角色成长/, w: 3 },
      { re: /动态控制器|内容控制器|控制器条目|别名映射/, w: 4 },
      { re: /根据日期|根据时间|按日期|按时间|现实时间|currentDate/, w: 3 },
      // —— 新增：装饰器家族（实战指南第 12 节）——
      { re: /@@preprocessing|@@activate|@@dont_activate|@@generate_(before|after)|@@render_(before|after)|@@iframe|@@private|@@if\s|@@initial_variables|@@only_preload|@@dont_preload|装饰器/, w: 5 },
      // —— 新增：Prompt 注入（@INJECT，指南第 14 节）——
      { re: /@INJECT|injectPrompt|getPromptsInjected|hasPromptsInjected|提示词注入/, w: 5 },
      // —— 新增：激活正则（指南第 16 节）——
      { re: /activateRegex|动态正则|临时正则|预处理正则/, w: 4 },
      // —— 新增：模拟绿灯（指南第 8 节）——
      { re: /matchChatMessages|模拟绿灯|扫描聊天|扫描楼层|最近.{0,4}楼.{0,4}(提到|命中)|最近.{0,6}提到/, w: 3 },
      // —— 新增：EJS 组合（多条目协作）——
      { re: /蓝灯.{0,4}条目|永久激活.{0,4}条目|条件激活条目|getwi\s*\(|activewi\s*\(/, w: 3 },
      { re: /世界书.{0,4}(分支|条件|选择)/, w: 3 },
      // —— 新增：30/31 流程与交付标记 ——
      { re: /阶段控制器|阶段条目|EJS多阶段人设|@qk-unit|@qk-complete|#escape-ejs/, w: 5 }
    ],
    // 周回·跨周回记录领域（提炼自《周回指南》《酒馆变量》《前端项目改造指南》《项目总解析》）
    round: [
      { re: /周回|二周目|多周目|新周目|周目数|重开新档/i, w: 4 },
      { re: /跨周回|CG解锁|CG图鉴|CG收藏|成就|图鉴|永久解锁|永久记录|永久收藏/i, w: 4 },
      { re: /角色卡变量|character变量|type.{0,4}character|insertOrAssignVariables/i, w: 5 },
      { re: /编年史|剧情摘要|剧情日志|剧情标签|系统日志|玩家操作记录|<sum>|<maintext>|<option>|<parallel>/i, w: 3 }
    ],
    // 酒馆助手运行时·脚本/界面 API 领域（提炼自《酒馆助手接口》《酒馆变量》《mvu变量框架》）
    // 适用：写 tavern_helper 脚本、状态栏/界面、主脚本、事件监听、楼层/消息操作、世界书读写
    runtime: [
      { re: /状态栏|数据面板|信息面板|脚本|主脚本|界面脚本/i, w: 3 },
      { re: /事件监听|监听|eventOn|MESSAGE_UPDATED|MESSAGE_RECEIVED|VARIABLE_UPDATE_ENDED|COMMAND_PARSED/i, w: 4 },
      { re: /楼层|消息楼层|getChatMessages|createChatMessages|getLastMessageId|deleteChatMessages/i, w: 4 },
      { re: /getVariables|replaceVariables|insertOrAssignVariables|updateVariablesWith|replaceMvuData|getMvuData|parseMessage|waitGlobalInitialized/i, w: 5 },
      { re: /世界书读写|getWorldbook|replaceWorldbook|updateWorldbookWith|编年史条目/i, w: 4 },
      { re: /generate\b|generateRaw|injectPrompts|按钮|触发指令|triggerSlash/i, w: 3 }
    ],
    // 游戏化楼层架构领域（提炼自《前端项目改造指南》《项目总解析》）
    // 适用：adventure/horr/mhjg 风格游戏卡片——消息标签协议、请求处理器、变量回退读取、编年史、开局流程
    game: [
      { re: /游戏化|楼层架构|楼层标签|消息标签|标签协议|统一请求|请求处理器|战斗楼层|并行事件/i, w: 4 },
      { re: /<maintext>|<option>|<sum>|<UpdateVariable>|<parallel>|parseMessage|replaceMvuData|变量读取优先级|多级回退/i, w: 4 },
      { re: /开局流程|开局表单|开局消息|初始化游戏变量|编年史更新|读档|重roll|消息隐藏|剧情摘要/i, w: 3 }
    ],
    // 数据库资产领域：属于脚本制作类；不强制 MVU / EJS
    database: [
      { re: /数据库|数据表|资料库|档案库|记录库|信息库/i, w: 5 },
      { re: /增删改查|CRUD|主键|按\s*key|去重合并|合并策略|记录捕获|自动建档|档案面板/i, w: 4 },
      { re: /人物档案|角色档案|物品记录|任务记录|收集图鉴|剧情记录|数据库脚本|数据库前端/i, w: 3 },
      { re: /<[a-z][\w-]*_db>|<database\b|teacher_database/i, w: 4 }
    ],
    // 卡片维护·体检领域（★第7轮新增：用户说"看看缺啥/检查/哪里不对/体验反馈"时走轻量体检，不注入大段领域规范）
    // 适用：卡片体检/诊断/维护、缺口检查、体验反馈（用着舒服/太啰嗦/简洁点）、状态询问
    maintain: [
      { re: /看看缺啥|看看少什么|检查一下|体检|诊断|哪里不对|有什么问题|有没有问题|是不是漏|帮我看看|帮我看下|盘点/i, w: 5 },
      { re: /缺什么|少什么|还差什么|需要补充什么|接下来做什么|下一步做什么|还能加什么/i, w: 4 },
      { re: /用着舒服|体验不好|太啰嗦|太长了|简洁点|简短点|废话太多|说得太详细|别扯太多|直接点|说重点/i, w: 4 },
      { re: /条目.*对不对|正则.*对不对|变量.*对不对|哪里要改|怎么改|怎么优化|如何优化|怎么完善|维护|整理|清理/i, w: 3 },
      { re: /质量.*怎么样|做得怎么样|卡.*怎么样|当前进度|现在做到哪|做到哪一步了/i, w: 3 },
      { re: /^继续$|继续做|接着来|接着做|往下做|继续写|继续生成|继续上一步|从上一步/i, w: 3 }
    ]
  };

