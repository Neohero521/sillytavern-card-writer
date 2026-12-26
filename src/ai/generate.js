import { _cwPluginInjections } from './bridge.js';
import { CW_GEN_ROUTE_KEY, CW_PREFER_RAW_KEY, _cwBuildGenParams, _cwBuildLadder, _cwGenCtx, _cwIsTokenLimitError, _cwLearnCap, _cwLearnedCap, _cwLsRead, _cwOutputTokenLimit, _cwPresetMaxTokens } from './model.js';
import { _extractInlineImagePayload } from '../core/errors.js';
import { logWarn } from '../core/toast.js';
import { SYS_IDENTITY_CORE, SYS_OUTPUT_PROTOCOL } from '../prompts/sys.js';
import { _cwGenTimeoutMs } from '../render/preview.js';
import { _tavern, _tavernFn } from '../st/tavern-core.js';


  // ============================================================================
  // SECTION 6  AI 调用适配层 + 响应清洗（callAI · cleanAIReply · JSON修复）
  // ============================================================================
  // ===== AI调用 =====
  // ⚠️改进：
  //   1) 每个后端尝试均带超时（300s）——原先任一后端永久 pending 时整个调用链无限挂起，
  //      isGenerating 永远为 true，Tab 切换/发送/撤回全部被锁死，用户只能刷新页面
  //   2) 成功阈值 length>0（原先 >5 会把合法回复"本次无修改"当作失败继续降级重试）
  //   3) triggerSlash 兜底路径：prompt 用双引号包裹并转义——原先多行 prompt 裸拼进
  //      STScript 会在首个换行处截断，后续行被当作新命令解析执行（命令注入面）
  // ★v3.1.25：单后端超时改为用户可配（szxq_gen_timeout_sec，默认 600s；旧固定 300s 会误杀长生成），
  //   所有运行时引用统一走 _cwGenTimeoutMs()，改设置后下一次调用即生效。
  export function withTimeout(promise, ms, label, onTimeout) {
    label = label || 'AI调用';
    return new Promise(function(resolve, reject) {
      const timer = setTimeout(function() {
        // ★v206 P0-2 修复：超时先尝试真取消本次生成（stopGenerationById 精准停止），
        //   再 reject——否则后端请求在酒馆侧继续运行形成"幽灵生成"：
        //   token 持续消耗、迟到结果无人接收、isGenerating 已解锁与下一轮并发。
        if (typeof onTimeout === 'function') {
          try { onTimeout(); } catch (_otErr) { try { console.warn('[写卡器] 超时取消回调失败', _otErr); } catch (_) {} }
        }
        reject(new Error(label + ' 超时(' + (ms / 1000) + 's)'));
      }, ms);
      Promise.resolve(promise).then(
        function(v) {
          clearTimeout(timer);
          resolve(v);
        },
        function(e) {
          clearTimeout(timer);
          reject(e);
        }
      );
    });
  }



  // ★v206 P0-2：按 __cwCurrentGenId 真取消本次生成（与 requestAbort 同款链路：
  //   stopGenerationById 精准停止 → 失败兜底 stopAllGeneration）
  //   供 withTimeout 的 onTimeout 回调使用；取消失败只记警告，不阻塞超时上报。
  export function _cancelCurrentGeneration() {
    try {
      // ★v327.3：视觉请求使用独立 AbortController；先触发它，避免 quiet 生成无法按常规 generation_id 停止。
      try {
        if (typeof window.__cwVisionAbort === 'function') window.__cwVisionAbort();
      } catch (_vaErr) { try { console.warn('[写卡器] 图片视觉请求取消失败', _vaErr); } catch (_) {} }
      const _gid = window.__cwCurrentGenId;
      if (!_gid) {
        // 旧版 generateQuietPrompt 没有 signal/ID 时，用全局停止作为最后兜底。
        if (window.__cwVisionRequestActive) {
          try {
            const _stopVision = (typeof _tavernFn === 'function') ? _tavernFn('stopAllGeneration') : null;
            if (_stopVision) _stopVision();
          } catch (_stopVisionErr) {}
        }
        return;
      }
      let _stopped = false;
      try {
        const _stopById = (typeof _tavernFn === 'function') ? _tavernFn('stopGenerationById') : null;
        if (_stopById) { _stopById(_gid); _stopped = true; }
      } catch (_e1) { try { console.warn('[写卡器] stopGenerationById 调用失败，尝试 stopAllGeneration', _e1); } catch (_) {} }
      // 不可用/调用失败 → 兜底全局停止（写卡器同一时间只有一个请求，误伤概率低）
      if (!_stopped) {
        const _stopAll = (typeof _tavernFn === 'function') ? _tavernFn('stopAllGeneration') : null;
        if (_stopAll) _stopAll();
      }
    } catch (_cErr) { try { console.warn('[写卡器] 超时取消生成失败', _cErr); } catch (_) {} }
  }



  // ============================================================================
  // ★v327.6 图片输入适配层（与文字/文件共用 generate）
  // ----------------------------------------------------------------------------
  // 本机 SillyTavern 1.19.0 + JS-Slash-Runner 源码已核实：
  //   generate({ user_input, image: [dataURL] }) 会把消息转换成 text + image_url；
  //   实测单字符串 image 在预设路径会被丢弃，图片数组路径才真正进入最终 HTTP 请求。
  // 因此这里不再寻找 quietImage“图片专用接口”，也不会因为接口探测失败而阻止上传。
  // ============================================================================
  export function _findLatestInlineImagePayload(messages) {
    const arr = Array.isArray(messages) ? messages : [];
    // ★v327.11：只取“最近一条用户消息”的图片。
    // 不能向后扫描最近 40 条复用旧图：一旦某张图发送失败，之后所有普通文字都会反复附上它、
    // 反复报图片失败。自动续跑/自动修正期间最近用户消息不变，因此仍会沿用当前轮的图片。
    for (let i = arr.length - 1; i >= 0; i--) {
      const m = arr[i];
      if (!m || m.role !== 'user') continue;
      return _extractInlineImagePayload(m.content);
    }
    return '';
  }

export function _cwVisionApiError(code, message, hint) {
    const err = new Error(message);
    err.cwCode = code;
    err.cwHint = hint || '';
    return err;
  }

export function _cwIsImageProviderRejection(err) {
    const raw = String((err && err.message) || err || '');
    return /(?:does not|doesn't|not)\s+support(?:ed)?[\s\S]{0,80}(?:image|vision)|unsupported[\s\S]{0,50}(?:image|vision)|invalid[\s\S]{0,60}(?:image_url|image input|content type)|image input[\s\S]{0,30}(?:not supported|unsupported)|vision[\s\S]{0,30}(?:not supported|unsupported)|当前模型[\s\S]{0,20}(?:不支持|无法).*(?:图片|视觉)|无法读取图片/i.test(raw);
  }

export function _cwVisionResultText(result) {
    try { return cwExtractAIText(result); } catch (_) { return ''; }
  }

export function _cwBuildVisionPrompt(prompt) {
    const instruction =
      '\n\n【真实视觉输入 · 高优先级】\n' +
      '用户本轮（或最近一轮）上传的图片已经作为本条消息的 image 多模态内容一并发送给你，' +
      '它不是文字占位符，也不是本地预览。请直接观察图片像素中的文字、界面布局、组件、颜色、' +
      '报错信息和视觉关系，再结合用户的最新文字指令处理。不要声称“看不到图片”，也不要凭空猜测；' +
      '若图中信息与用户明确文字冲突，以明确文字要求为准。\n' +
      '⚠️ 能力自检：如果这条多模态消息实际没有附带任何图像（你只收到文字），请只输出 ' +
      '__CW_VISION_MISSING__，不要猜测图中内容；只有真正收到图像时才正常作答。\n';
    const text = String(prompt == null ? '' : prompt);
    const endCue = /(\s*助手:\s*)$/;
    if (endCue.test(text)) return text.replace(endCue, instruction + '\n助手: ');
    return text + instruction;
  }

export async function _callImageAwareAI(prompt, imageDataUrl, timeoutMs) {
    const image = String(imageDataUrl || '');
    try {
      window.__cwImageDebug = {
        at: Date.now(),
        length: image.length,
        prefix: image.slice(0, 48),
        suffix: image.slice(-24),
        validPayload: /^data:image\/(?:png|jpe?g|gif|webp);base64,[A-Za-z0-9+/=]+$/.test(image),
        bareGenerate: typeof generate,
        windowGenerate: typeof window.generate,
        tavernGenerate: typeof window.TavernHelper?.generate,
        parentGenerate: typeof window.parent?.generate
      };
    } catch (_) {}
    if (!/^data:image\/(?:png|jpe?g|gif|webp);base64,[A-Za-z0-9+/=]+$/.test(image)) {
      throw _cwVisionApiError('vision-unavailable', '图片视觉通道没有拿到有效的图片数据，请重新上传图片。',
        '请点图片预览右上角删除后重新选择；支持 PNG、JPG、WEBP、GIF。');
    }

    const candidates = [];
    const addCandidate = function(owner, fn, label) {
      if (typeof fn !== 'function') return;
      if (candidates.some(function(x) { return x.fn === fn; })) return;
      candidates.push({ owner: owner || null, fn: fn, label: label });
    };

    // 和 callAI 的普通文字同一条模型通道；图片用数组触发 image_url 结构化转换。
    // 不再依赖酒馆的 quietImage/Generate('quiet')，也不需要任何“图片专用接口”。
    try { if (typeof generate === 'function') addCandidate(window, generate, 'generate'); } catch (_genErr) {}
    try { if (typeof window.generate === 'function') addCandidate(window, window.generate, 'window.generate'); } catch (_wgenErr) {}
    try { if (window.parent && typeof window.parent.generate === 'function') addCandidate(window.parent, window.parent.generate, 'parent.generate'); } catch (_pgenErr) {}
    try {
      const th = window.TavernHelper;
      if (th && typeof th.generate === 'function') addCandidate(th, th.generate, 'TavernHelper.generate');
    } catch (_thErr) {}
    try {
      window.__cwImageDebug.candidates = candidates.map(function(c) { return c.label; });
      window.__cwImageDebug.image = image.slice(0, 48);
    } catch (_) {}

    if (!candidates.length) {
      throw _cwVisionApiError(
        'vision-unavailable',
        '当前页面找不到模型生成函数，图片没有发送给模型。',
        '这说明整条 AI 生成通道都不可用，不只是图片。请确认酒馆模型已连接并刷新脚本。'
      );
    }

    // 本轮图片按 high 细节发送，便于读取截图文字；结束后恢复用户原设置。
    let _visionQualityCtx = null;
    let _visionOldQuality = null;
    try {
      const _stForQuality = _tavern();
      const _ctxForQuality = (_stForQuality && typeof _stForQuality.getContext === 'function') ? _stForQuality.getContext() : null;
      const _qualitySettings = _ctxForQuality && _ctxForQuality.chatCompletionSettings;
      if (_qualitySettings && typeof _qualitySettings === 'object') {
        _visionQualityCtx = _qualitySettings;
        _visionOldQuality = _qualitySettings.inline_image_quality;
        _qualitySettings.inline_image_quality = 'high';
      }
    } catch (_qualityErr) {}

    const controller = (typeof AbortController === 'function') ? new AbortController() : null;
    const abortHook = function() {
      try { if (controller) controller.abort(); } catch (_) {}
    };
    try { window.__cwVisionAbort = abortHook; } catch (_vhErr) {}
    try { window.__cwVisionRequestActive = true; } catch (_vraErr) {}
    const visionPrompt = _cwBuildVisionPrompt(prompt);
    const errors = [];
    const startedAt = Date.now();
    try {
      for (let i = 0; i < candidates.length; i++) {
        const c = candidates[i];
        try {
          const invoke = function() {
            let _imgGenP = {};
            try {
              // ★v312：图片通道同样走统一上限策略（auto/跟随预设时不覆盖，手动档时才写 custom_api）
              _imgGenP = _cwBuildGenParams({ limit: _cwOutputTokenLimit(), noCap: false }) || {};
            } catch (_igErr) { _imgGenP = {}; }
            return c.fn.call(c.owner, Object.assign({
              user_input: visionPrompt,
              // ★关键：必须是数组。JS-Slash-Runner 的单字符串图片在预设路径会丢图；
              // 数组会进入 content parts 处理，最终生成 text + image_url。
              image: [image],
              should_silence: true,
              should_stream: false,
              should_return_reasoning: true,
              max_chat_history: 0,
              generation_id: window.__cwCurrentGenId || ('szxq-image-' + Date.now())
            }, _imgGenP));
          };
          const result = await withTimeout(
            Promise.resolve().then(invoke),
            Math.max(10000, Number(timeoutMs) || _cwGenTimeoutMs()),
            '图片视觉生成',
            function() { abortHook(); _cancelCurrentGeneration(); }
          );
          if (window.__cwAbortRequested || (controller && controller.signal.aborted)) throw new Error('__USER_ABORT__');
          const text = _cwVisionResultText(result);
          if (!text) throw new Error(c.label + ' 返回了空内容');
          if (text.indexOf('__CW_VISION_MISSING__') >= 0) {
            throw _cwVisionApiError(
              'vision-unsupported',
              '模型表示这次请求实际没有收到图片像素；图片没有被降级为普通文字。',
              '当前模型/API 可能在酒馆端静默过滤了图片。请切换到明确支持视觉输入的多模态模型后重试。'
            );
          }
          try { window.__cwLastReasoning = (result && typeof result === 'object' && result.reasoning) ? String(result.reasoning).trim() : ''; } catch (_vrErr) {}
          try {
            window.__cwLastVisionInfo = {
              at: Date.now(),
              api: c.label,
              imageKB: Math.round(image.length / 1024),
              latencyMs: Date.now() - startedAt
            };
            console.info('[写卡器] 图片视觉输入已发送', window.__cwLastVisionInfo);
          } catch (_viErr) {}
          return text;
        } catch (e) {
          if (window.__cwAbortRequested || e && (e.name === 'AbortError' || /aborted|__USER_ABORT__/i.test(String(e.message || '')))) {
            throw new Error('__USER_ABORT__');
          }
          if (e && (e.cwCode === 'vision-unavailable' || e.cwCode === 'vision-unsupported' || e.cwCode === 'vision-request-failed')) {
            throw e;
          }
          if (_cwIsImageProviderRejection(e)) {
            throw _cwVisionApiError(
              'vision-unsupported',
              '当前模型不支持图片视觉输入，这次图片请求已被后端拒绝。',
              '请切换到支持图片输入的多模态模型，再重新发送这张图片。'
            );
          }
          errors.push(c.label + ': ' + String((e && e.message) || e));
        }
      }
    } finally {
      try {
        if (_visionQualityCtx) _visionQualityCtx.inline_image_quality = _visionOldQuality;
      } catch (_restoreQualityErr) {}
      try { if (window.__cwVisionAbort === abortHook) window.__cwVisionAbort = null; } catch (_clearVErr) {}
      try { window.__cwVisionRequestActive = false; } catch (_clearVraErr) {}
    }
    throw _cwVisionApiError(
      'vision-request-failed',
      '图片视觉生成调用失败，图片没有作为普通文字重发。',
      '请先在酒馆普通聊天里测试当前模型能否读图；若普通聊天可以，请刷新页面后重试。技术详情：' + errors.join('; ').slice(0, 1200)
    );
  }



  // ★v329.56：统一 AI 返回结构 → 纯文本。
  //   有些通道/中转在 should_stream:true 下仍一次性返回「非流式结构」：
  //   { content: [...] }、{ message: { content } }、{ choices:[{message:{content}}] }、
  //   { text }、[{type:'text',text}]、甚至 content 里嵌 content。
  //   旧代码只认 result.content 的 String()，其它结构会变成 '[object Object]' 或空串，
  //   上层就显示“没有内容”。这里递归取出真正的正文；reasoning 单独取，绝不混入正文。
  export function _cwAITextFromNode(node, depth) {
    if (node == null || depth > 8) return '';
    if (typeof node === 'string') return node;
    if (typeof node === 'number' || typeof node === 'boolean') return String(node);
    if (Array.isArray(node)) {
      const parts = [];
      for (let i = 0; i < node.length; i++) {
        const t = _cwAITextFromNode(node[i], depth + 1);
        if (t) parts.push(t);
      }
      return parts.join('');
    }
    if (typeof node === 'object') {
      // 文本片段对象：{type:'text', text:'...'}
      if (typeof node.text === 'string' && (node.type === 'text' || node.type === 'output_text' || !node.content)) {
        return node.text;
      }
      // ★v329.58：补 OpenAI 常见分片/非流式结构：
      //   choices[0].delta.content / choices[0].text / output_text /
      //   completion / answer / reply / body / payload。
      const keys = ['content', 'text', 'delta', 'message', 'output_text', 'output', 'response',
        'result', 'data', 'choices', 'parts', 'completion', 'answer', 'reply', 'body', 'payload'];
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        if (!(k in node)) continue;
        const v = node[k];
        // ★数组统一交给函数开头的 Array 分支递归拼接（content parts / choices 都适用），
        //   这里不能再对 v[0] 提前返回——那会把 content 数组的第 2 段之后全部丢掉。
        const t = _cwAITextFromNode(v, depth + 1);
        if (t && String(t).trim()) return t;
      }
    }
    return '';
  }

export function cwExtractAIText(result) {
    const t = _cwAITextFromNode(result, 0);
    if (!t) return '';
    const s = String(t).trim();
    // ★v329.58：有的桥接把整包分片序列化成 JSON 字符串塞进 content/text。
    //   只对明显的 JSON 容器尝试解析；解析后仍取正文，普通文本原样返回。
    if (s && (s.charAt(0) === '{' || s.charAt(0) === '[') && s.length < 2000000) {
      try {
        const parsed = JSON.parse(s);
        const t2 = _cwAITextFromNode(parsed, 0);
        if (t2 && String(t2).trim()) return String(t2).trim();
      } catch (_jsonErr) {}
    }
    return s;
  }



  // ★v329.56：流式分片吸收（纯函数，便于回归）。
  //   兼容两种通道：累计快照（每帧全文）/ 独立片段（一堆非流式片段）。
  //   state: { full, prevRaw, mode:'unknown'|'snapshot'|'chunk', received }
  //   返回本帧新增的增量文本（用于诊断，不参与渲染）。
  export function cwAbsorbStreamText(state, raw) {
    if (!state || typeof state !== 'object') return '';
    const t = String(raw == null ? '' : raw);
    if (!t) return '';
    if (typeof state.full !== 'string') state.full = '';
    if (typeof state.prevRaw !== 'string') state.prevRaw = '';
    if (!state.mode) state.mode = 'unknown';
    // 第一帧之后判定通道类型：能形成前缀关系 → 累计快照；否则 → 独立片段
    if (state.mode === 'unknown' && state.full) {
      state.mode = (t.indexOf(state.full) === 0 || state.full.indexOf(t) === 0) ? 'snapshot' : 'chunk';
    }
    if (state.mode === 'chunk') {
      // 独立片段模式，但如果这一帧其实是从头重发的累计全文（以当前全文开头），
      //   说明通道中途切回了快照语义 → 只取新增尾部，避免整段重复。
      if (state.full && t.indexOf(state.full) === 0) {
        const d = t.slice(state.full.length);
        state.full = t;
        state.prevRaw = t;
        if (d) state.received = true;
        return d;
      }
      if (state.full && state.full.indexOf(t) === 0) return ''; // 迟到的短快照
      // 独立片段：原样追加。
      state.full += t;
      state.prevRaw = t;
      state.received = true;
      return t;
    }
    // 累计快照：只取比已有全文多出来的尾部
    if (t === state.full || t === state.prevRaw) return '';
    if (state.full && t.length >= state.full.length && t.indexOf(state.full) === 0) {
      const d = t.slice(state.full.length);
      state.full = t;
      state.prevRaw = t;
      if (d) state.received = true;
      return d;
    }
    // ★注意：不再拿 prevRaw 做前缀增长。prevRaw 可能是「迟到的短快照」，
    //   拿它切片会把已有正文后面再补一段重复内容（实测 '你好世界'+'你'+'你好' → '你好世界好'）。
    // 迟到的旧快照（是当前全文的前缀）→ 忽略，不能把正文截短
    if (state.full && state.full.indexOf(t) === 0) {
      state.prevRaw = t;
      return '';
    }
    // 不是前缀也不比已有内容短：当成独立片段并入（避免丢字）
    state.prevRaw = t;
    state.full += t;
    state.received = true;
    return t;
  }

export function cwExtractAIReasoning(result) {
    if (!result || typeof result !== 'object') return '';
    // ★3.1.33 参考 chatbox-lite 的多厂商思考结构：Anthropic content[].thinking、
    //   Gemini parts[].thought、OpenAI 兼容 delta/message.reasoning(_content)。
    const _fromArrayNode = function(node) {
      if (!node || typeof node !== 'object') return '';
      if (Array.isArray(node.content)) {
        const t = node.content.map(function(p) {
          if (!p || typeof p !== 'object') return '';
          if (typeof p.thinking === 'string' && p.thinking.trim()) return p.thinking;
          if (p.type === 'thinking' && typeof p.text === 'string') return p.text;
          return '';
        }).filter(Boolean).join('\n\n');
        if (t.trim()) return t.trim();
      }
      if (Array.isArray(node.parts)) {
        const t = node.parts.map(function(p) {
          return (p && p.thought === true && typeof p.text === 'string') ? p.text : '';
        }).filter(Boolean).join('\n\n');
        if (t.trim()) return t.trim();
      }
      return '';
    };
    const pick = function(obj, d) {
      if (!obj || typeof obj !== 'object' || d > 6) return '';
      const keys = ['reasoning', 'reasoning_content', 'reasoningContent', 'thinking', 'reasoning_text'];
      for (let i = 0; i < keys.length; i++) {
        const v = obj[keys[i]];
        if (typeof v === 'string' && v.trim()) return v.trim();
        if (v && typeof v === 'object') {
          const t = pick(v, d + 1) || _cwAITextFromNode(v, 0);
          if (t && String(t).trim()) return String(t).trim();
        }
      }
      const _arr = _fromArrayNode(obj);
      if (_arr) return _arr;
      if (obj.message && typeof obj.message === 'object') { const t = pick(obj.message, d + 1); if (t) return t; }
      if (obj.delta && typeof obj.delta === 'object') { const t = pick(obj.delta, d + 1); if (t) return t; }
      if (obj.responseContent && typeof obj.responseContent === 'object') { const t = pick(obj.responseContent, d + 1); if (t) return t; }
      if (Array.isArray(obj.choices) && obj.choices[0]) { const t = pick(obj.choices[0], d + 1); if (t) return t; }
      return '';
    };
    try { return pick(result, 0); } catch (_) { return ''; }
  }

export function isValidAIReply(r) {
    return !!(r && typeof r === 'string' && r.trim().length > 0);
  }



  // ============================================================================
  // ★v312 上限阶梯（同一通道、同一提示词逐档试）——callAI 与 callAIStream 共用
  // ----------------------------------------------------------------------------
  // 为什么抽出来：v311 只给非流式 callAI 装了阶梯，界面默认走流式（szxq_stream_mode
  // 默认 'on'），流式一撞上限就直接落到 callAI 再打一遍整套提示词——用户感知到的
  // "弹错误、分多次请求、成果不照提示"有一半是这条缝造成的。
  // 现在两条通道共用同一套降档逻辑：只有 token 超限才降一档，其余错误立即抛出。
  // 返回 { text, capUsed, attempts }；全档失败抛最后一个错误。
  // ============================================================================
  export async function _cwGenerateWithLadder(promptForGen, genParams, diag, genId, budgeted, channelLabel, startIdx, failedErr) {
    // ★v312 阶梯起点：
    //   手动档 → 从用户选的值往下折半；
    //   自动/跟随预设（0）→ 第一枪必须"完全不覆盖"（真·跟随预设），只有这一枪被判定超限时，
    //   才退回去用"预设值本身"继续降档（预设也可能是过大值，比如用户预设了 64000 而模型只吃 8k）。
    const _seed = (genParams && genParams.custom_api) ? Number(genParams.custom_api.max_tokens) || 0 : 0;
    let _ladder = _cwBuildLadder(_seed);
    // ★v312.1 流式撞上限后进入阶梯时，跳过"与刚失败那次请求物理同值"的档位：
    //   token 超限是服务端校验、与 stream 无关，同值重试必败（每档白烧一次请求）。
    //   注意 0 档（不写 custom_api）物理上就是预设值，要和预设值比较，不能只比字面 0。
    const _failedCap = _seed > 0 ? Math.floor(_seed) : 0;
    const _phys = function(v) { const n = Number(v) || 0; return n > 0 ? n : _cwPresetMaxTokens(); };
    const _failedPhys = _phys(_failedCap);
    let _si = (Number(startIdx) > 0) ? Number(startIdx) : 0;
    if (_si > 0) {
      // 连续跳过所有"物理等于失败值"的档位（正常情况下最多一档）
      while (_si < _ladder.length && _phys(_ladder[_si]) === _failedPhys) _si++;
      // 全被跳过（含阶梯只有一档的情况）= 没有别的档可试 → 循环不执行，直接把原错误抛回上层
    }
    const _bg = (typeof budgeted === 'function') ? budgeted : function(ms) { return ms; };
    let _lastErr = failedErr || null;
    let _hadReject = !!failedErr;   // 流式首枪已被拒 → 也算"本轮拒过一档"
    let _rejSeen = 0;               // ★v314 记住"被拒的那个值"作为学上限的证据
    if (_si >= _ladder.length) {
      // 全部档位都被跳过 = 没有别的档可试：一枪都不打，把原始上限错误抛回上层。
      // 诊断也得说实话：没有发出任何阶梯请求，就不要记成 generate(stream→ladder)。
      if (diag) { diag.channel = 'generate(stream)'; diag.attempts = 0; diag.skippedAll = true; diag.ok = false; }
      throw (_lastErr || new Error('generate 无更小的档位可试（全部档位与失败值同值）'));
    }
    for (let _i = _si; _i < _ladder.length; _i++) {
      if (window.__cwAbortRequested) throw new Error('__USER_ABORT__');
      const _cand = _ladder[_i];
      const _gp = _cwBuildGenParams({ limit: _cand, noCap: _cand <= 0 });
      const _args = Object.assign({
        user_input: promptForGen,
        should_silence: true,
        max_chat_history: 0,
        generation_id: genId + (_i ? '-r' + _i : ''),
        should_return_reasoning: true
      }, _gp);
      if (diag) {
        diag.channel = channelLabel || 'generate';
        diag.attempts = _i - _si + 1;   // ★v312.1 只统计本阶梯实际发出去的请求数（跳过第 0 档时不再虚高）
        diag.capUsed = _cand;
        if (_i === _si) diag.capReq = _cand;
      }
      let _res = null;
      try {
        _res = await withTimeout(generate(_args), _bg(_cwGenTimeoutMs()), 'generate', _cancelCurrentGeneration);
      } catch (_capErr) {
        if (_cwIsTokenLimitError(_capErr) && _i < _ladder.length - 1) {
          logWarn('callAI.capLadder', _capErr);
          _lastErr = _capErr;
          _hadReject = true;
          // 0 档被拒时记录"预设值"更有意义（0 在诊断里读不出真实请求上限）
          const _rej = _cand > 0 ? _cand : (_cwPresetMaxTokens() || 0);
          _rejSeen = _rej;
          if (diag) diag.capRejected = _rej;
          try { window.__cwTokenCapRejected = { at: Date.now(), requested: _rej, msg: String((_capErr && _capErr.message) || _capErr).slice(0, 200) }; } catch (_tcrErr) {}
          continue;
        }
        throw _capErr;
      }
      const _genText = cwExtractAIText(_res);
      // ★v312 只学"有信息量"的样本：手动档（_cand>0）成功 → 记该档；
      //   跟随预设（0 档）成功不写 learned —— 那只是"预设值能用"，写进去会把 learned
      //   从"模型实测上限"污染成预设值，进而让 raw 兜底（_cwLearnedCap() 优先）被 300 这种小值砍断。
      if (_genText) {
        // ★v313 只在"本轮确实被拒过一档、随后降档成功"时才算实测上限——
        //   否则任何一次成功（包括首枪就在地板值上成功）都会写成 learned，
        //   而 learned 又优先于预设，等于把上限永久钉死在"当初随手试到的那个值"。
        if (_hadReject && _rejSeen > 0) {
          // ★v314 写入时必须带"被拒证据"（_rejSeen），否则这格数据不可信、下次读直接被无视
          if (_cand > 0) _cwLearnCap(_cand, _rejSeen);
          else _cwLearnCap(_cwPresetMaxTokens() || 0, _rejSeen);
        }
        if (diag) { diag.ok = true; diag.respChars = String(_genText).length; }
        try { window.__cwLastReasoning = cwExtractAIReasoning(_res); } catch (_rr) {}
        return { text: _genText, capUsed: _cand, attempts: _i - _si + 1 };
      }
      // 返回空文本：不再降档（不是上限问题），交给上层判断；带回原始返回用于诊断
      return { text: '', raw: _res, capUsed: _cand, attempts: _i - _si + 1 };
    }
    throw _lastErr || new Error('generate 全部档位失败');
  }

export async function callAI(prompt, _opts) {
    const errors = [];
    // ★修复（流式症状2-卡死）：6 级回退链加总预算——原实现每级固定 _cwGenTimeoutMs()(300s)，
    //   后端无响应时 generate→generateQuietPrompt→parent.generateQuietPrompt→TavernHelper.generate→
    //   generateRaw→triggerSlash 逐级吃满超时，最坏阻塞约 30 分钟，用户感知"卡死"。
    //   现：总预算默认 _cwGenTimeoutMs()（正常长输出第一级仍可吃满），预算耗尽后其余级仅保留
    //   10s 保底快速失败——总最坏 ≈ 300s + 4×10s ≈ 6 分钟，且正常路径（generate 一次成功）零影响。
    const _budgetMs = (_opts && _opts.timeoutMs) || _cwGenTimeoutMs();
    const _deadline = Date.now() + _budgetMs;
    const _budgeted = function(ms) {
      const rem = _deadline - Date.now();
      return Math.max(10000, Math.min(ms, rem));
    };
    // ★v327.6：带图请求和文字共用 generate，只是多传 image；不能落到没有图片的回退链。
    const _visionImage = (_opts && _opts.imageDataUrl) ? String(_opts.imageDataUrl) : '';
    if (_visionImage) {
      try { window.__cwCurrentGenId = 'szxq-image-' + Date.now() + '-' + Math.floor(Math.random() * 9999); } catch (_vgidErr) {}
      return await _callImageAwareAI(prompt, _visionImage, _budgeted(_cwGenTimeoutMs()));
    }
    // ===== 【写卡预设】AI生成参数（与写卡.json数值一致） =====
    // ★v310：生成参数统一从 _cwBuildGenParams() 取（输出上限走 custom_api，见该函数注释）
    let genParams = _cwBuildGenParams((_opts && _opts.maxTokens) ? { limit: Number(_opts.maxTokens) } : undefined);
    // ★v310 插件注入桥：把其它插件 setExtensionPrompt 的内容拼进本轮 user 消息
    //   （generateRaw / TavernHelper.generate 这两条直连通道要靠它才能让插件"看得见"；
    //    generateQuietPrompt 走 ST 原生管线，ST 自己会合并 extensionPrompts，不能重复拼）
    let promptForGen = prompt;
    if (!_opts || !_opts.noPlugins) {
      const _plug = _cwPluginInjections();
      if (_plug && _plug.text) promptForGen = String(prompt) + _plug.text;
    }
    // system prompt：身份约束 + 写作原则（原则仅适用于卡内容字段，不适用于对话回复）
    // ★v206 P0-1 修复：消除双轨漂移——回退路径与主链路（buildPrompt）共用权威常量
    //   SYS_IDENTITY_CORE（思维链协议+身份铁律+范围控制）+ SYS_OUTPUT_PROTOCOL（:::操作块协议）。
    //   原内嵌副本缺 ::: 操作块协议，回退到 generateRaw 时 AI 输出格式纪律失守
    //   （不用 ::: 包裹、改用 ```json 代码块）；现删内嵌副本，并保留两段独有内容
    //   （写作原则 writing_principles / P2-5 咨询豁免）保证行为等价。
    const sysPrompt =
      '🧠【系统提示词 · v206 起与主链路共用权威常量】\n\n' +
      SYS_IDENTITY_CORE + '\n\n' +
      SYS_OUTPUT_PROTOCOL + '\n\n' +
      '【以下写作原则仅作用于你生成的"角色卡内容字段"内部文本（条目 content / first_mes / description / mes_example），绝不适用于你与用户的对话回复本身】\n' +
      '<writing_principles>\n' +
      '默认风格建议（若用户在本次需求中指定了题材/文风，一律以用户指令为准）：\n' +
      '· 避免堆砌微表情（"嘴角上扬/眼里闪过光芒"）\n' +
      '· 避免用"似乎/仿佛/宛如"含糊代替具体描写\n' +
      '· 用行为与对话展现性格，而非直接贴标签（"她是温柔的人"）\n' +
      '</writing_principles>\n\n' +
      '（★P2-5 配套：与用户讨论/建议/头脑风暴时正常对话即可，不必强行输出操作块）';
    // ===== 生成中止（真中断）：为本次生成分配唯一 generation_id，requestAbort 用它精准停止 =====
    // 酒馆助手(JS-Slash-Runner)的 stopGenerationById 只认这个 ID；静默生成下这是唯一能真正中断请求的方式
    const _genId = 'szxq-writer-' + Date.now();
    try { window.__cwCurrentGenId = _genId; } catch (_gidErr) {}
    // ★v310：ST 原生管线（Generate('quiet')）选项——会合并 extensionPrompts、触发
    //   CHAT_COMPLETION_SETTINGS_READY / GENERATE_AFTER_DATA 等事件，插件改造请求体的钩子在这里生效；
    //   代价是会把当前聊天的上下文一起带上（更适合"只装了插件、没有聊天洁癖"的用法），所以默认关。
    const _quietOpts = function() {
      const lim = _cwOutputTokenLimit();
      return { quietPrompt: String(prompt), quietToLoud: false, skipWIAN: false, responseLength: lim > 0 ? lim : null };
    };
    const _nativeFirst = (function() {
      try { return _cwLsRead(CW_GEN_ROUTE_KEY, 'direct') === 'native'; } catch (_nrErr) { return false; }
    })();
    if (_nativeFirst) {
      try {
        // ★v312：主窗口的 generateQuietPrompt 在酒馆助手环境下不存在（真机探测 undefined），
        //   原逻辑只能落到 parent，实际常常一个都调不到 → 这个选项半残。
        //   改为按 ST 上下文拿：ctx.generateQuietPrompt 才是 ST 原生对象式入口
        //   （public/script.js:3084，支持 responseLength 临时改输出长度）。
        const _nq = (function() {
          try {
            const _ctxN = _cwGenCtx();
            if (_ctxN && typeof _ctxN.generateQuietPrompt === 'function') return _ctxN.generateQuietPrompt.bind(_ctxN);
          } catch (_ctxNErr) {}
          if (typeof generateQuietPrompt === 'function') return generateQuietPrompt;
          if (window.parent && typeof window.parent.generateQuietPrompt === 'function') return window.parent.generateQuietPrompt.bind(window.parent);
          return null;
        })();
        if (_nq) {
          // _quietOpts 里已经用原始 prompt 作 quietPrompt（native 走 ST 管线，ST 自己会合并 extensionPrompts）
          const _nr = await withTimeout(_nq(_quietOpts()), _budgeted(_cwGenTimeoutMs()), 'nativeQuietPrompt', _cancelCurrentGeneration);
          const _nrt = cwExtractAIText(_nr);
          if (_nrt) return _nrt;
        } else {
          logWarn('callAI.nativeRoute', '找不到 generateQuietPrompt（ctx/global/parent 都不可用）');
        }
      } catch (_nqErr) { logWarn('callAI.nativeRoute', _nqErr); }
      if (window.__cwAbortRequested) throw new Error('__USER_ABORT__');
    }
    // ★v311 已确认「真上限被服务端压住」→ 优先走 raw 通道：raw 不套酒馆预设，max_tokens 不会被预设归一化覆盖，
    //   从根上绕开"设了 16384 却被砍到 4096"的墙。失败就落回正常通道，不影响可用性。
    const _preferRaw = (function() {
      try { return _cwLsRead(CW_PREFER_RAW_KEY, '0') === '1'; } catch (_prFlagErr) { return false; }
    })();
    if (_preferRaw && typeof generateRaw === 'function') {
      const _prLim = _cwLearnedCap() || _cwOutputTokenLimit();
      try {
        const _prRes = await withTimeout(generateRaw(Object.assign({
          should_silence: true,
          ordered_prompts: [
            { role: 'system', content: sysPrompt },
            { role: 'user', content: promptForGen }
          ]
        }, _cwBuildGenParams({ limit: _prLim, noCap: _prLim <= 0 }))), _budgeted(_cwGenTimeoutMs()), 'generateRaw(preferred)', _cancelCurrentGeneration);
        const _prText = cwExtractAIText(_prRes);
        if (_prText) {
          try { window.__cwLastReq = { at: Date.now(), channel: 'generateRaw(preferred)', capUsed: _prLim, ok: true, respChars: String(_prText).length }; } catch (_prDiagErr) {}
          return _prText;
        }
      } catch (_prErr) { logWarn('callAI.preferRaw', _prErr); }
    }
    // ★v311 生成主通道：上限阶梯（模型吃不住大 max_tokens 时自动折半重试，成功后记住）
    //   用户实况：写卡器要 16384、模型只吃 8192 → 每次都先报错，然后旧逻辑换通道重发整套提示词，
    //   既多花额度又因各通道拼装方式不同导致"成果不照提示"。现在只在同一通道内降档，绝不重建提示词。
    let _cwReqDiag = { at: Date.now(), channel: '', attempts: 0, capReq: 0, capUsed: 0, promptChars: String(promptForGen).length, learned: _cwLearnedCap() };
    try { window.__cwLastReq = _cwReqDiag; } catch (_lrErr) {}
    try {
      if (typeof generate === 'function') {
        const _r = await _cwGenerateWithLadder(promptForGen, genParams, _cwReqDiag, _genId, _budgeted, 'generate');
        if (_r && _r.text) return _r.text;
        if (_r && !_r.text) errors.push('generate returned: ' + (_r.raw && typeof _r.raw === 'string' ? _r.raw.substring(0, 80) : '(empty)'));
      }
    } catch (e) {
      errors.push('generate: ' + e.message);
    }
    // ⚠️用户已请求停止：主路径被中止后不得落到下一条回退策略（否则会发起一次新的生成，停止失效）
    if (window.__cwAbortRequested) throw new Error('__USER_ABORT__');
    // ★v311 禁止"整套提示词多通道级联"：主通道若是 API 层失败（4xx/5xx/网络/超时），
    //   换通道重发同一套提示词只会多花额度、产出不一致。此时只再给一次 generateRaw（不带预设），
    //   仍失败就明确报错，不再依次试 generateQuietPrompt / TavernHelper.generate / triggerSlash。
    const _lastErrText = String(errors[errors.length - 1] || '');
    const _apiLevelFail = /HTTP\s*\d|\b4\d\d\b|\b5\d{2}\b|failed to fetch|NetworkError|timeout|超时|请求失败|ECONN/i.test(_lastErrText);
    if (!_apiLevelFail) {
      try {
        if (typeof generateQuietPrompt === 'function') {
          const r6 = await withTimeout(generateQuietPrompt(_quietOpts()), _budgeted(_cwGenTimeoutMs()), 'generateQuietPrompt', _cancelCurrentGeneration);
          const _r6t = cwExtractAIText(r6);
          if (_r6t) return _r6t;
        }
      } catch (e) {
        errors.push('generateQuietPrompt: ' + e.message);
      }
      try {
        if (window.parent && typeof window.parent.generateQuietPrompt === 'function') {
          const r5 = await withTimeout(window.parent.generateQuietPrompt(_quietOpts()), _budgeted(_cwGenTimeoutMs()), 'parent.generateQuietPrompt', _cancelCurrentGeneration);
          const _r5t = cwExtractAIText(r5);
          if (_r5t) return _r5t;
        }
      } catch (e) {
        errors.push('parent.generateQuietPrompt: ' + e.message);
      }
      try {
        if (window.TavernHelper && typeof window.TavernHelper.generate === 'function') {
          const r2 = await withTimeout(window.TavernHelper.generate(Object.assign({
            user_input: promptForGen,
            should_silence: true,
            max_chat_history: 0,
            generation_id: _genId + '-tb'
          }, genParams)), _budgeted(_cwGenTimeoutMs()), 'TavernHelper.generate', _cancelCurrentGeneration);
          const _r2t = cwExtractAIText(r2);
          if (_r2t) return _r2t;
        }
      } catch (e) {
        errors.push('TavernHelper.generate: ' + e.message);
      }
    }
    try {
      if (typeof generateRaw === 'function') {
        // ★v311：raw 通道不带酒馆预设（也不会被助手按预设覆盖参数），用「学到/最后一档」的上限
        const _rawLim = _cwLearnedCap() || (_cwReqDiag.capUsed || 0);
        const _rawParams = _cwBuildGenParams({ limit: _rawLim, noCap: _rawLim <= 0 });
        const r3 = await withTimeout(generateRaw(Object.assign({
          should_silence: true,
          ordered_prompts: [{
              role: 'system',
              content: sysPrompt
            },
            {
              role: 'user',
              content: promptForGen
            }
          ]
        }, _rawParams)), _budgeted(_cwGenTimeoutMs()), 'generateRaw', _cancelCurrentGeneration);
        const _r3t = cwExtractAIText(r3);
        if (_r3t) { _cwReqDiag.channel = 'generateRaw'; _cwReqDiag.ok = true; _cwReqDiag.capUsed = _rawLim; return _r3t; }
      }
    } catch (e) {
      errors.push('generateRaw: ' + e.message);
    }
    // ★v311：API 层失败时不再用 triggerSlash 再发一次整套提示词（省额度、避免两份不一致的产出）
    if (!_apiLevelFail) {
    try {
      if (typeof triggerSlash === 'function') {
        // ⚠️ 取消截断：之前 .substring(0, 8000) 会导致提示词丢失后半部分内容，
        // 现在传递完整 prompt；多行内容用双引号包裹+转义，避免在换行处被 STScript 截断
        // （已知局限：prompt 中的 {{宏}} 仍会被 triggerSlash 替换，此为第5级兜底路径的固有行为）
        const _tsEscaped = String(prompt).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
        const r4 = await withTimeout(triggerSlash('/generate "' + _tsEscaped + '"'), _budgeted(_cwGenTimeoutMs()), 'triggerSlash', _cancelCurrentGeneration);
        const _r4t = cwExtractAIText(r4);
        if (_r4t) return _r4t;
      }
    } catch (e) {
      errors.push('triggerSlash: ' + e.message);
    }
    }
    throw new Error('AI调用失败: ' + errors.join('; '));
  }

