import { _cwPluginInjections } from './bridge.js';
import { _cancelCurrentGeneration, _cwGenerateWithLadder, callAI, cwAbsorbStreamText, cwExtractAIReasoning, cwExtractAIText } from './generate.js';
import { _cwBuildGenParams, _cwEffectiveMaxTokens, _cwIsTokenLimitError, _cwLearnedCap, _cwStreamFirstLimit } from './model.js';
import { _cwEvents } from '../core/events.js';
import { logWarn, showToast } from '../core/toast.js';
import { _cwAutoRetryOn, _cwGenTimeoutMs } from '../render/preview.js';


  // ============================================================================
  // ★v195 ★酒馆原生流式传输 + DeepSeek 式思维链调用层（callAIStream）★
  // ----------------------------------------------------------------------------
  // 原理：generate({ should_stream:true }) 启用酒馆助手原生流式，事件
  //   iframe_events.STREAM_TOKEN_RECEIVED_FULLY(full_text, generation_id) 持续回传
  //   当前完整文本（回调带 generation_id，据此过滤只收本次生成——同环境其他生成/玩家
  //   聊天互不干扰）。同时传 should_return_reasoning:true 拿详细结果 {content, reasoning}
  //   （DeepSeek 等 reasoning 模型），reasoning 用 <thinking> 包裹拼入最终文本，
  //   下游 cleanAIReply / parseMessageSections 照常把它渲染为可折叠的思维链区块。
  // 返回 { text, streamed }：
  //   streamed=true  → 走通了原生流式（handlers.onStream 已实时回传全文，UI 可打字机渲染）
  //   streamed=false → 环境无流式能力/注册失败/调用失败，已自动回退 callAI 非流式
  //   （最终文本与流式路径完全一致，只少打字机动画）。
  // handlers（全部可选）：
  //   onStream(fullText) —— 每次流式事件回传当前完整文本
  //   onPhase(phase)     —— 'thinking'（检测到思维链开始）/ 'content'（正文开始）
  //   onDone(finalText)  —— 完整文本组装完成
  // ============================================================================
  export async function callAIStream(prompt, handlers) {
    handlers = handlers || {};
    // 生成中止（真中断）：与 callAI 同款 generation_id 分配，requestAbort 的 stopGenerationById 可精准停止
    const _genId = 'szxq-writer-' + Date.now() + '-' + Math.floor(Math.random() * 9999);
    try { window.__cwCurrentGenId = _genId; } catch (_gidErr) {}
    // ★v310：与 callAI 共用同一个参数构造点（输出上限走 custom_api，不再被酒馆预设 4096 锁死）
    // ★v312.1：流式首枪在"预设已被实测证明过大"时直接用 learned，不必先撞一次再降档
    const genParams = _cwBuildGenParams({ limit: _cwStreamFirstLimit() });
    // ★v310 插件注入桥（与 callAI 同语义）：流式走的是 generate 直连，ST 不会合并 extensionPrompts
    // ★3.1.13：续写等"只补断点几行"的场景可以传 handlers.noPlugins 关掉注入（与 callAI 的 noPlugins 对齐）
    let promptForGen = prompt;
    if (!handlers.noPlugins && typeof _cwPluginInjections === 'function') {
      const _plug = _cwPluginInjections();
      if (_plug && _plug.text) promptForGen = String(prompt) + _plug.text;
    }
    // ===== 环境探测：eventOn + iframe_events + generate 齐备才走原生流式 =====
    const _evtOn = (typeof eventOn === 'function') ? eventOn : ((typeof window.eventOn === 'function') ? window.eventOn : null);
    const _evts = (typeof iframe_events !== 'undefined') ? iframe_events : ((window && window.iframe_events) ? window.iframe_events : null);
    // ★修复（流式症状1-不流式）：generate 也补 window 兜底——iframe 场景下全局 generate 可能不可见，
    //   但 window.generate 可用。原代码只有裸 generate 探测，iframe 下 canStream 恒为 false → 永远回退非流式。
    const _genFn = (typeof generate === 'function') ? generate : ((window && typeof window.generate === 'function') ? window.generate : null);
    // ★v321.3 已知流式损坏环境（如 Tauri 的 ReadableStream 被锁）→ 之后一律走非流式
    const canStream = !!(_evtOn && _evts && _evts.STREAM_TOKEN_RECEIVED_FULLY && _genFn) && !window.__cwStreamBroken;
    if (!canStream) {
      // 无流式能力：保持「正在思考」状态提示，回退非流式（reasoning 走 __cwLastReasoning 通道）
      try { if (handlers.onPhase) handlers.onPhase('thinking'); } catch (_) {}
      const text = await callAI(prompt);
      let _rFallback = '';
      try { _rFallback = window.__cwLastReasoning || ''; } catch (_rf) {}
      try { if (handlers.onReasoning) handlers.onReasoning(_rFallback, true); } catch (_) {}
      // ★v317.13 非流式回退：无流式事件，正文无需缓冲，直接释放
      try { if (handlers.onBodyReady) handlers.onBodyReady(); } catch (_) {}
      try { if (handlers.onDone) handlers.onDone(text); } catch (_) {}
      return { text: text, reasoning: _rFallback, streamed: false };
    }
    // ===== 原生流式路径：按 generation_id 过滤流式事件 =====
    let _streamFullText = '';          // ★v306：流式事件累积的最后完整文本（generate resolve 无 content 时的兜底）
    let _streamReceivedAny = false;
    const _streamState = { full: '', prevRaw: '', mode: 'unknown', received: false };
    const _absorbStreamText = function(raw) {
      const d = cwAbsorbStreamText(_streamState, raw);
      _streamFullText = _streamState.full;
      _streamReceivedAny = _streamState.received;
      return d;
    };
    // v326.1：不设短超时，但必须有“长期完全无事件”的失联保护；
    // 收到正文或 reasoning 事件都会续命，因此慢模型/长思考不会被误杀。
    const STREAM_IDLE_TIMEOUT_MS = 10 * 60 * 1000;
    // ★3.1.18：只思考不出正文的保护。长上下文时模型可能把整段预算耗在思考上，
    //   甚至一直不停（用户实况：「对话一会儿就不输出了，只显示思考」）。
    //   思考事件在续命的同时不会触发这个判定——它只认「思考开始后 5 分钟仍零正文」。
    const REASONING_ONLY_STALL_MS = 5 * 60 * 1000;
    let _streamWatchdogTimer = null;
    let _streamWatchdogReject = null;
    let _lastStreamActivityAt = Date.now();
    const _clearStreamWatchdog = function() {
      if (_streamWatchdogTimer) clearTimeout(_streamWatchdogTimer);
      _streamWatchdogTimer = null;
      _streamWatchdogReject = null;
    };
    const _armStreamWatchdog = function() {
      if (_streamWatchdogTimer) clearTimeout(_streamWatchdogTimer);
      _streamWatchdogTimer = setTimeout(function() {
        const idleMs = Date.now() - _lastStreamActivityAt;
        try {
          if (!_bodyStarted && _reasoningStartedAt && (Date.now() - _reasoningStartedAt) >= REASONING_ONLY_STALL_MS) {
            if (_streamWatchdogReject) _streamWatchdogReject(new Error('REASONING_ONLY_STALL：思考超过 ' + Math.round(REASONING_ONLY_STALL_MS / 60000) + ' 分钟仍无正文'));
            try { _cancelCurrentGeneration(); } catch (_rcg) {}
            return;
          }
        } catch (_rosErr) {}
        if (idleMs >= STREAM_IDLE_TIMEOUT_MS) {
          try { _cancelCurrentGeneration(); } catch (_) {}
          if (_streamWatchdogReject) _streamWatchdogReject(new Error('流式生成失联：超过 ' + Math.round(STREAM_IDLE_TIMEOUT_MS / 60000) + ' 分钟未收到任何正文或思考事件'));
          return;
        }
        _armStreamWatchdog();
      }, 30000);
    };
    const _touchStreamActivity = function() {
      _lastStreamActivityAt = Date.now();
      _armStreamWatchdog();
    };
    const _streamWatchdogPromise = new Promise(function(_resolve, _reject) {
      _streamWatchdogReject = _reject;
      _armStreamWatchdog();
    });

    // ★★★ v318 实时思考通道（酒馆助手 reasoning 流事件）★★★
    //   酒馆助手 4.x 的 StreamingProcessor 每个流式分片都会触发：
    //     js_reasoning_token_received_fully(reasoning, generation_id)
    //     js_reasoning_token_received_incrementally(delta, generation_id)
    //   订阅 FULLY 即可拿到与模型输出同步的完整思考（dsh reasoning-delta 语义）。
    let _realtimeGot = false;       // 是否收到过酒馆助手 reasoning 流事件
    let _realtimeLast = '';         // 最近一帧完整思考
    let _reasoningClosed = false;   // 思考行是否已折叠（完成态）
    let _bodyStarted = false;       // 正文是否已开始
    let _skipReplay = false;        // 正文已实时流出但没等到思考 → 不再事后补放
    let _finishReasoning = null;    // 思考阶段收尾（折叠 + 释放正文），由 _onStream 首帧调用
    let _reasoningStopHandles = []; // ★3.1.33 多事件句柄（酒馆助手实时 + 酒馆核心完成态）
    let _reasoningStartedAt = 0;
    let _assistantEventGot = false; // ★3.1.33 酒馆助手 reasoning 事件是否触发过（诊断用）
    let _coreDoneGot = false;        // ★3.1.33 酒馆核心 STREAM_REASONING_DONE 是否收到
    let _coreReasoningDone = '';     // ★3.1.33 核心完成态完整思考（静默生成兜底）
    const _removeReasoningListener = function() {
      for (let _ri = 0; _ri < _reasoningStopHandles.length; _ri++) {
        const _h = _reasoningStopHandles[_ri];
        if (_h && typeof _h.stop === 'function') { try { _h.stop(); } catch (_rlErr) {} }
      }
      _reasoningStopHandles = [];
    };
    // 停止由用户 / 模型端 resolve / reject 决定；另加 10 分钟“零事件”失联保护。
    const _onStream = function(full_text, gid) {
      // v326.1：事件带 ID 时必须严格等于本次生成 ID。旧逻辑只过滤本插件前缀，
      // 会接收其他插件/普通聊天的任意 generation_id，造成串字。
      if (gid != null && gid !== '' && String(gid) !== _genId) return;
      try { if (window.__cwCurrentGenId && String(window.__cwCurrentGenId) !== _genId) return; } catch (_) {}
      _touchStreamActivity();
      // ★v329.57：事件载荷也可能是对象（有的中转/桥接把整段非流式结果当 token 事件发），
      //   直接 String() 会变成 '[object Object]'。字符串保持原样，对象先抽正文。
      let _ft = '';
      if (typeof full_text === 'string') _ft = full_text;
      else if (full_text && typeof full_text === 'object') _ft = cwExtractAIText(full_text);
      else _ft = String(full_text == null ? '' : full_text);
      // ★v306：STREAM_TOKEN_RECEIVED_FULLY 事件每次携带【完整文本】（FULLY 语义）——
      //   累积最后一份作为 finalText 的兜底：某些通道 generate() resolve 不返回 content 字段
      //   （正文只通过流式事件推送），不兜底的话 _sr.text 为空 → 上层误报"AI 未输出任何内容"
      //   且正文整体丢失（用户实况：预览实时显示过完整回复，最终消息却只剩失败弹窗）。
      if (_ft && _ft.length > 0) _absorbStreamText(_ft);
      // ★v318 dsh 顺序：思考流完 → 折叠 → 正文。正文首字到达即思考阶段结束：
      //   有实时思考 → 补最终完成帧（折叠「已思考」）；无思考 → 隐藏思考行（dsh 无 reasoning 块即无行）。
      //   随后解除正文暂停，正文按真实 token 节奏流出（不再憋到生成结束一次性弹出）。
      if (!_bodyStarted && _ft) {
        _bodyStarted = true;
        try { if (typeof handlers.onPhase === 'function') handlers.onPhase('content'); } catch (_phErr) {}
        const _startBody = function() {
          try { if (_finishReasoning) _finishReasoning(); } catch (_fr2Err) {}
          try { if (handlers.onBodyReady) handlers.onBodyReady(); } catch (_brErr) {}
        };
        // 酒馆助手同一分片里「先发正文、后发思考」：延后 60ms 收尾，让本分片的思考事件先落到思考行，
        //   再折叠 + 释放正文（既保证思考尾巴完整，也避免把刚到的思考误判成"无思考模型"）
        setTimeout(_startBody, 60);
      }
      // ★v206 事件总线：流式 token（节流 50ms，payload 只带长度与生成ID，避免频繁复制全文）
      const _now = Date.now();
      if (_now - (_onStream._lastEmit || 0) > 50) {
        _onStream._lastEmit = _now;
        _cwEvents.emit('writer/stream-token', { at: _now, len: _ft.length, generationId: _genId });
      }
      try { if (handlers.onStream) handlers.onStream(_streamFullText); } catch (_sErr) {}
    };
    // 监听移除：同时支持 eventOn 返回 {stop} 句柄 和 eventOff(event, cb) 两种方式（酒馆助手规范）
    const _evtOff = (typeof eventOff === 'function') ? eventOff : ((typeof window.eventOff === 'function') ? window.eventOff : null);
    let _stopHandle = null;
    const _removeStreamListener = function() {
      if (_stopHandle && typeof _stopHandle.stop === 'function') { try { _stopHandle.stop(); } catch (_s1) {} }
      if (_evtOff) { try { _evtOff(_evts.STREAM_TOKEN_RECEIVED_FULLY, _onStream); } catch (_s2) {} }
      _stopHandle = null;
    };
    try {
      _stopHandle = _evtOn(_evts.STREAM_TOKEN_RECEIVED_FULLY, _onStream);
    } catch (_evErr) {
      _clearStreamWatchdog();
      // 注册失败 → 回退非流式（与无能力分支同语义）
      const text = await callAI(prompt);
      let _rFallback2 = '';
      try { _rFallback2 = window.__cwLastReasoning || ''; } catch (_rf2) {}
      try { if (handlers.onReasoning) handlers.onReasoning(_rFallback2, true); } catch (_) {}
      try { if (handlers.onBodyReady) handlers.onBodyReady(); } catch (_) {}
      try { if (handlers.onDone) handlers.onDone(text); } catch (_) {}
      return { text: text, reasoning: _rFallback2, streamed: false };
    }
    let _streamFallbackTried = false;
    try {
      // ★v317.5 思考行启动（dsh block-start 语义）：正文流式开始的同时通知思考行以 running 态
      //   先出现（shimmer 空转，等待原生 reasoning 增量）。无 onThinkingStart 回调的环境跳过。
      try { if (handlers.onThinkingStart) handlers.onThinkingStart(); } catch (_tsErr) {}
      // ★★★ v318 真·实时思考：订阅酒馆助手 reasoning 流事件 ★★★
      //   v317.15/16 靠轮询主页面 .mes_reasoning 拿思考增量——但 generate({should_silence:true})
      //   是静默生成，主聊天里没有正在生成的 .mes 节点：轮询要么空等 8s 才回退补放，
      //   要么 querySelector 命中历史消息里旧的 .mes_reasoning，把旧思考当成新思考显示。
      //   「思考半天不出来 / 出来时生成早结束」的根因就在这里。
      //   官方事件（酒馆助手 4.x）：
      //     js_reasoning_token_received_fully(reasoning, generation_id)
      //     js_reasoning_token_received_incrementally(delta, generation_id)
      //   订阅即得与模型同步的思考增量（dsh reasoning-delta），不需要 DOM、不需要事后补放。
      //   旧版酒馆助手没有该事件 → _realtimeGot 保持 false，落回「generate 完成后补放」兜底。
      try {
        // 通道①：酒馆助手 4.x 实时 reasoning 增量（js_reasoning_token_received_fully）
        const _evtReasoning = (_evts && _evts.REASONING_TOKEN_RECEIVED_FULLY) || 'js_reasoning_token_received_fully';
        const _hReasoning = _evtOn(_evtReasoning, function(_fullReasoning, _rgid) {
          // 与正文流一致：带 ID 时必须严格匹配，避免其他生成污染思考内容。
          if (_rgid != null && _rgid !== '' && String(_rgid) !== _genId) return;
          try { if (window.__cwCurrentGenId && String(window.__cwCurrentGenId) !== _genId) return; } catch (_) {}
          _touchStreamActivity();
          if (_reasoningClosed) return;
          let _rt = '';
          if (typeof _fullReasoning === 'string') _rt = _fullReasoning;
          else if (_fullReasoning && typeof _fullReasoning === 'object') _rt = cwExtractAIReasoning(_fullReasoning) || cwExtractAIText(_fullReasoning);
          else _rt = String(_fullReasoning == null ? '' : _fullReasoning);
          if (!_rt || _rt === _realtimeLast) return;
          if (!_reasoningStartedAt) _reasoningStartedAt = Date.now();
          _realtimeGot = true;
          _assistantEventGot = true;
          _realtimeLast = _rt;
          try { if (handlers.onReasoning) handlers.onReasoning(_rt, false); } catch (_rrErr) {}
        });
        if (_hReasoning) _reasoningStopHandles.push(_hReasoning);
      } catch (_rSubErr) {}
      // ★3.1.33 通道②：酒馆核心 STREAM_REASONING_DONE（stream_reasoning_done，
      //   payload = 完整思考, duration, messageId, state）。Andy 实况：酒馆主聊天正常有思考，
      //   但写卡器静默 generate（should_silence）下酒馆助手实时事件未透传、generate resolve
      //   也不返回 reasoning → 实时/原始/最终三路皆空。核心完成事件由 StreamingProcessor 在
      //   思考结束时全局 emit；监听在本次 generate resolve 后立即移除，生命周期天然限定在
      //   本次生成窗口，无需用数字 messageId 与字符串 _genId 严格匹配。
      try {
        const _evtCoreDone = (_evts && _evts.STREAM_REASONING_DONE) || 'stream_reasoning_done';
        const _hCoreDone = _evtOn(_evtCoreDone, function(_doneReasoning) {
          try {
            if (_reasoningClosed) return;
            let _rt = '';
            if (typeof _doneReasoning === 'string') _rt = _doneReasoning;
            else if (_doneReasoning && typeof _doneReasoning === 'object') _rt = cwExtractAIReasoning(_doneReasoning) || cwExtractAIText(_doneReasoning);
            if (!_rt || !_rt.trim()) return;
            _coreDoneGot = true;
            _coreReasoningDone = _rt.trim();
            _touchStreamActivity();
            // 酒馆助手实时通道已逐字推送时不重复；否则用核心完成态补一帧并折叠思考行。
            if (!_realtimeGot) {
              if (!_reasoningStartedAt) _reasoningStartedAt = Date.now();
              _realtimeLast = _coreReasoningDone;
              _reasoningClosed = true;
              try { if (handlers.onReasoning) handlers.onReasoning(_coreReasoningDone, true); } catch (_cdErr) {}
            }
          } catch (_cdErr) {}
        });
        if (_hCoreDone) _reasoningStopHandles.push(_hCoreDone);
      } catch (_cdSubErr) {}
      // 思考阶段收尾（dsh block-end）：有思考 → 折叠「已思考」；无思考 → 隐藏思考行
      _finishReasoning = function() {
        if (_reasoningClosed) return;
        _reasoningClosed = true;
        try {
          if (!handlers.onReasoning) { _skipReplay = true; return; }
          if (_realtimeGot && _realtimeLast) handlers.onReasoning(_realtimeLast, true);
          else { _skipReplay = true; handlers.onReasoning('', true); }
        } catch (_frErr) {}
      };
      // ★v311 诊断：流式请求也记录一份，方便确认"到底发出去多少上限、提示词多大"
      try {
        const _streamCap = (genParams && genParams.custom_api) ? genParams.custom_api.max_tokens : 0;
        window.__cwLastReq = {
          at: Date.now(), channel: 'generate(stream)', attempts: 1, ok: null,
          capReq: _streamCap, capUsed: _streamCap, promptChars: String(promptForGen).length, learned: _cwLearnedCap()
        };
      } catch (_sdErr) {}
      const result = await Promise.race([
        Promise.resolve().then(function() {
          return _genFn(Object.assign({
            user_input: promptForGen,
            should_silence: true,
            should_stream: true,
            should_return_reasoning: true,
            max_chat_history: 0,
            generation_id: _genId
          }, genParams));
        }),
        _streamWatchdogPromise
      ]);
      _clearStreamWatchdog();
      _removeReasoningListener();
      // ===== 组装最终结果：正文与 reasoning 彻底分离（deepseek-harness BlockAssembler 语义）=====
      //   reasoning 是独立内容块（dsh: {type:'reasoning', text}），不再用 <thinking> 包裹拼入正文；
      //   上层通过 handlers.onReasoning 驱动思考行（running 摘要 → 完成折叠），正文走 onStream 通道。
      let finalText = cwExtractAIText(result);
      let _reasoningRaw = cwExtractAIReasoning(result);
      // ★v306：generate() 未返回 content（正文只走了流式事件）→ 用流式累积全文兜底，
      //   避免上层拿到空文本误报"AI 未输出任何内容"并丢失正文
      if (!finalText || String(finalText).trim().length === 0) {
        finalText = _streamFullText;
      }
      // ★3.1.14：流式全文优先。部分通道 generate() resolve 回来的 content 只是「最后一段」或
      //   被后端裁短过的版本，比实时累积的全文短。旧版直接采用它 → 用户眼前明明流出了很长一段，
      //   生成结束瞬间正文变短、随即被判「截断」（用户实况：脚本版不截断、插件版常截断）。
      //   规则：流式确实收到过正文，且累积全文比 generate 返回的长 → 取累积全文。
      try {
        if (_streamReceivedAny && _streamFullText.trim() &&
            String(_streamFullText).trim().length > String(finalText || '').trim().length) {
          finalText = _streamFullText;
        }
        window.__cwStreamVsGen = {
          at: Date.now(),
          gen: String(cwExtractAIText(result) || '').length,
          stream: _streamFullText.length,
          picked: String(finalText || '').length
        };
      } catch (_svgErr) {}
      // ★v329.59：流式模式拿不到有效流内容（通道没发 token 事件，或 generate 在
      //   should_stream:true 下只回了结构不明的对象/流对象）→ 按非流式的方式再取一次。
      //   非流式路径本来就是直接拿 generate 的返回文本，这里复用它，不再逐个猜分片结构。
      const _finalTrim = String(finalText || '').trim();
      // ★v3.1.25：自动重试开关关闭时，不再补发非流式兜底请求（避免额度浪费）
      if (_cwAutoRetryOn() && (!_finalTrim || /^\[object Object\]$/i.test(_finalTrim) || _finalTrim === 'undefined' || _finalTrim === 'null')
          && !_streamReceivedAny && !_streamFullText.trim()) {
        try {
          if (!window.__cwAbortRequested) {
            const _fbText = await callAI(prompt);
            if (_fbText && String(_fbText).trim()) {
              finalText = String(_fbText).trim();
              _reasoningRaw = String(window.__cwLastReasoning || _reasoningRaw || '').trim();
            }
          }
        } catch (_fbErr) { logWarn('streamNonStreamFallback', _fbErr); }
      }
      // ★3.1.17「对话一会儿就只显示思考、正文一句没有」：长上下文时模型把预算耗在思考上，
      //   正文被输出上限直接掐成空。旧逻辑只在「完全没有流事件」时兜底一次，且沿用同一个
      //   小上限 → 同样被掐空。这里改成：正文为空但确实思考过 → 用显式大上限再取一次。
      // ★v3.1.25：受「出错自动重试」开关控制；关闭时不补发，直接走下方错误提示。
      if (_cwAutoRetryOn() && !String(finalText || '').trim() && !window.__cwAbortRequested) {
        try {
          const _capNow = Math.max(16384, Number(typeof _cwEffectiveMaxTokens === 'function' ? _cwEffectiveMaxTokens() : 0) || 0);
          const _fbDiag = { at: Date.now(), cap: _capNow, reasoningChars: String(_reasoningRaw || '').length, ok: false };
          try { window.__cwEmptyRetry = _fbDiag; } catch (_erdErr) {}
          if (String(_reasoningRaw || '').trim()) {
            try { showToast('本轮模型只输出了思考，已用更宽的输出上限（' + _capNow + '）自动重试一次', 'info', 3200); } catch (_ertErr) {}
          }
          const _fb2 = await callAI(prompt, { maxTokens: _capNow });
          if (_fb2 && String(_fb2).trim()) {
            finalText = String(_fb2).trim();
            _reasoningRaw = String(window.__cwLastReasoning || _reasoningRaw || '').trim();
            _fbDiag.ok = true;
          }
        } catch (_fb2Err) { logWarn('emptyContentRetry', _fb2Err); }
      }
      // 重试后仍然空正文 → 明说原因，别再让用户对着「只有思考」的界面干等
      if (!String(finalText || '').trim() && !window.__cwAbortRequested) {
        try {
          const _w = window.__cwWireLast || {};
          const _fin = _w.finish || '未知';
          const _retryHint = _cwAutoRetryOn()
            ? '已自动放大上限重试一次仍为空，可点「重试」，或新建对话/删减历史后再试'
            : '自动重试已关闭，可点「重试」手动再发，或新建对话/删减历史后再试';
          showToast('⚠️ 本轮没有正文：模型只产出了思考（请求上限 ' + (_w.maxTokens || '跟随预设') + '，结束原因 ' + _fin +
            '）。' + _retryHint, 'error', 9000);
        } catch (_emptyToastErr) {}
      }
      // ★v318 思考收尾：实时通道已在正文首字时折叠；此处只补最终帧 / 兜底补放
      if (typeof handlers.onReasoning === 'function') {
        const _finalReasoning = _reasoningRaw ? _reasoningRaw.trim() : (_realtimeLast || '');
        if (_realtimeGot) {
          // 实时思考已逐字显示 → 仅补最终完成帧（思考行切 ok 折叠）
          _reasoningClosed = true;
          if (_finalReasoning) { try { handlers.onReasoning(_finalReasoning, true); } catch (_f1Err) {} }
        } else if (_finalReasoning && !_skipReplay) {
          // 兜底补放（旧版酒馆助手无 reasoning 流事件）：逐帧打字，视觉等价 reasoning-delta
          const _replayFull = _finalReasoning;
          const _replayStep = _replayFull.length > 800 ? 3 : 2;
          await new Promise(function(_replayResolve) {
            let _rp = 0;
            const _replayTick = function() {
              _rp = Math.min(_replayFull.length, _rp + _replayStep);
              try { handlers.onReasoning(_replayFull.slice(0, _rp), _rp >= _replayFull.length); } catch (_replayErr) {}
              if (_rp >= _replayFull.length) { _replayResolve(); return; }
              // 刚推完一个段落（最近 6 字符以空行结尾）→ 停顿 40ms（思考段落间歇）
              const _tail = _replayFull.slice(Math.max(0, _rp - 6), _rp);
              setTimeout(_replayTick, /\n\s*\n\s*$/.test(_tail) ? 40 : 8);
            };
            _replayTick();
          });
        }
      }
      // ★v318 正文释放：实时路径已在正文首字时释放（幂等，此处直接返回）；
      //   补放路径在思考推完折叠后才释放缓冲，用户看到「思考逐字 → 折叠 → 正文」。
      try { if (handlers.onBodyReady) handlers.onBodyReady(); } catch (_brErr) {}
      if (handlers.onDone) { try { handlers.onDone(finalText); } catch (_dErr) {} }
      // ★v329.56：只有真的收到过流事件才标 streamed。
      //   通道返回的是一坨非流式内容（没有任何 token 事件）时标 false，
      //   上层会把最终文本一次性灌进预览并快照，不会出现“预览空 → 判定没有内容”。
      const _realStreamed = _streamReceivedAny || _bodyStarted;
      // ★v312：流式成功也把 ok/respChars 落进诊断（之前只有 ok:null，排查时看不出一枪到底成没成）
      try {
        const _lrq = window.__cwLastReq;
        if (_lrq && _lrq.channel === 'generate(stream)') { _lrq.ok = true; _lrq.respChars = String(finalText).length; }
      } catch (_lrqErr) {}
      // ★v3.1.26 修复「思考完只剩正文」：流式实时思考走 _realtimeLast 通道，
      //   旧逻辑返回值只取 _reasoningRaw（非流式结果提取），导致 _sr.reasoning 为空、
      //   最终消息不持久化思考行。这里优先提取值、回退实时帧，保证完成后思考行可渲染。
      const _finalReasoningOut = (_reasoningRaw && String(_reasoningRaw).trim()) ? String(_reasoningRaw).trim()
        : ((_realtimeLast || '').trim() || (_coreReasoningDone || '').trim());
      // ★3.1.28：思考通道诊断落 window（「更多→导出诊断信息」可带出），区分「开关没反应」与「模型/中转站没返回 reasoning」
      try {
        window.__cwReasoningDiag = {
          at: Date.now(), channel: 'generate(stream)',
          realtimeGot: !!_realtimeGot, realtimeChars: String(_realtimeLast || '').length,
          rawChars: String(_reasoningRaw || '').length, finalChars: String(_finalReasoningOut || '').length,
          streamed: !!_realStreamed,
          // ★3.1.33 增强可观测性：核心完成事件 / 酒馆助手事件 / generate 返回结构 / 可用 reasoning 事件名
          coreDoneGot: !!_coreDoneGot, coreDoneChars: String(_coreReasoningDone || '').length,
          assistantEventGot: !!_assistantEventGot,
          resultType: (result == null ? String(result) : (Array.isArray(result) ? 'array' : typeof result)),
          resultKeys: (result && typeof result === 'object' ? Object.keys(result).slice(0, 12).join(',') : ''),
          reasoningEvents: (_evts ? Object.keys(_evts).filter(function(k) { return /reasoning|thinking/i.test(k); }).join(',') : '')
        };
      } catch (_rdErr) {}
      return { text: finalText.trim(), reasoning: _finalReasoningOut, streamed: !!_realStreamed };
    } catch (e) {
      // 流式失败 → 确保监听移除后抛给上层（上层已有完整的错误/中止处理链）
      _removeStreamListener();
      _removeReasoningListener();
      // ★v321.3 Tauri/部分 WebView：response.body 已被锁定，TavernHelper 内部 pipeThrough 会抛
      //   "Cannot pipe a locked stream"。这不是提示词/模型问题——自动降级普通生成重试一次。
      const _emsg = String((e && e.message) || e);
      // ★v312 流式通道撞输出上限 → 同一通道逐档降档重试（非流式拿全文），
      //   不再落到 callAI 走整条回退链（那是"分多次请求、成果不照提示"的另一半来源）。
      // ★v3.1.25：受「出错自动重试」开关控制，关闭时直接抛原始上限错误。
      if (_cwAutoRetryOn() && _cwIsTokenLimitError(e)) {
        try {
          const _bud = function(ms) { return Math.max(10000, Math.min(ms, _cwGenTimeoutMs())); };
          const _diag = { at: Date.now(), channel: 'generate(stream→ladder)', attempts: 0, capReq: 0, capUsed: 0, promptChars: String(promptForGen).length, learned: _cwLearnedCap() };
          try { window.__cwLastReq = _diag; } catch (_ldErr) {}
          // ★v312.1 传 startIdx=1 + 原始错误：阶梯内部按"物理同值"跳过已失败档位，
          //   全部档位都被跳过时把原来的上限错误抛回上层（不再白打一枪）
          const _lr = await _cwGenerateWithLadder(promptForGen, genParams, _diag, _genId, _bud, 'generate(stream→ladder)', 1, e);
          if (_lr && _lr.text) {
            try { if (handlers.onPhase) handlers.onPhase('content'); } catch (_ph3) {}
            try { if (handlers.onBodyReady) handlers.onBodyReady(); } catch (_br4) {}
            try { if (handlers.onDone) handlers.onDone(_lr.text); } catch (_dn3) {}
            let _lrReasoning = '';
            try { _lrReasoning = window.__cwLastReasoning || ''; } catch (_lrR) {}
            if (_lrReasoning) { try { if (handlers.onReasoning) handlers.onReasoning(_lrReasoning, true); } catch (_lrRn) {} }
            return { text: String(_lr.text).trim(), reasoning: String(_lrReasoning).trim(), streamed: false };
          }
        } catch (_lErr) { logWarn('streamTokenLadder', _lErr); }
        // 阶梯也没救回来 → 把原始上限错误抛给上层，让用户看到真实原因
      }
      // ★v3.1.25：思考停滞补发同样受开关控制；关闭时不自动重取，直接抛错给上层提示
      if (_cwAutoRetryOn() && /REASONING_ONLY_STALL/.test(_emsg)) {
        try { showToast('模型思考超过 5 分钟仍无正文，已中止并用更宽的上限重取一次', 'warning', 5000); } catch (_rosT) {}
        try {
          // 刚才是我们自己中止的生成，清掉中止标志，否则 callAI 入口会直接判 __USER_ABORT__
          try { window.__cwAbortRequested = false; } catch (_rosAb) {}
          const _rosCap = Math.max(16384, Number(typeof _cwEffectiveMaxTokens === 'function' ? _cwEffectiveMaxTokens() : 0) || 0);
          const _rosText = await callAI(prompt, { maxTokens: _rosCap });
          let _rosReasoning = '';
          try { _rosReasoning = window.__cwLastReasoning || _realtimeLast || ''; } catch (_rosR) {}
          try { if (handlers.onReasoning) handlers.onReasoning(_rosReasoning, true); } catch (_rosRn) {}
          try { if (handlers.onBodyReady) handlers.onBodyReady(); } catch (_rosB) {}
          try { if (handlers.onDone) handlers.onDone(_rosText); } catch (_rosD) {}
          return { text: String(_rosText || '').trim(), reasoning: String(_rosReasoning || '').trim(), streamed: false };
        } catch (_rosErr) { logWarn('reasoningOnlyStallRetry', _rosErr); }
      }
      // ★v3.1.25：流锁定降级补发也受开关控制（关闭时不自动发非流式请求，仅抛错）
      if (_cwAutoRetryOn() && !_streamFallbackTried && /pipeThrough|locked stream|ReadableStream/i.test(_emsg)) {
        _streamFallbackTried = true;
        try { window.__cwStreamBroken = true; } catch (_sb) {}
            // 记住本环境的流式不可用：关掉流式开关（用户可在顶栏重新开启），下次直接走非流式
            try { localStorage.setItem('szxq_stream_mode', 'off'); } catch (_smOff) {}
            try {
              const _toggleBtn = document.getElementById('streamToggleBtn');
              if (_toggleBtn && typeof renderStreamToggleState === 'function') renderStreamToggleState(_toggleBtn);
            } catch (_tg) {}
        try {
          if (typeof showToast === 'function') showToast('当前环境不支持流式传输，已自动切回普通模式（内容不受影响）', 'warning', 5000);
        } catch (_st2) {}
        try { if (handlers.onPhase) handlers.onPhase('thinking'); } catch (_ph2) {}
        const _fbText = await callAI(prompt);
        let _fbReasoning = '';
        try { _fbReasoning = window.__cwLastReasoning || ''; } catch (_fr3) {}
        try { if (handlers.onReasoning) handlers.onReasoning(_fbReasoning, true); } catch (_rr4) {}
        try { if (handlers.onBodyReady) handlers.onBodyReady(); } catch (_br3) {}
        try { if (handlers.onDone) handlers.onDone(_fbText); } catch (_dn2) {}
        return { text: _fbText, reasoning: _fbReasoning, streamed: false };
      }
      // ★v317.13 异常也释放正文缓冲（不因暂停吞掉已生成内容）
      try { if (handlers.onBodyReady) handlers.onBodyReady(); } catch (_br2) {}
      throw e;
    } finally {
      _clearStreamWatchdog();
      _removeStreamListener();
      _removeReasoningListener();
    }
  }

