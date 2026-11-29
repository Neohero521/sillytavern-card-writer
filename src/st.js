/**
 * 酒馆原生适配层
 * 原则：只调用酒馆公开接口（getContext / extensionSettings / generateQuietPrompt / REST），
 * 不做 window.parent 探测、不塞 mini jQuery、不自建 iframe。
 */

export function getCtx() {
  try {
    if (window.SillyTavern && typeof window.SillyTavern.getContext === 'function') {
      return window.SillyTavern.getContext();
    }
  } catch (_) { /* ignore */ }
  try {
    if (typeof window.getContext === 'function') return window.getContext();
  } catch (_) { /* ignore */ }
  return null;
}

export function getEventTypes() {
  const ctx = getCtx();
  if (ctx && ctx.eventTypes) return ctx.eventTypes;
  return window.event_types || {};
}

export function emit(eventName, ...args) {
  const ctx = getCtx();
  const es = ctx && ctx.eventSource;
  if (es && typeof es.emit === 'function' && eventName) {
    try { es.emit(eventName, ...args); } catch (_) { /* ignore */ }
  }
}

export function on(eventName, handler) {
  const ctx = getCtx();
  const es = ctx && ctx.eventSource;
  if (es && typeof es.on === 'function' && eventName) {
    try { es.on(eventName, handler); return () => { try { es.removeListener(eventName, handler); } catch (_) {} }; } catch (_) { /* ignore */ }
  }
  return () => {};
}

export function getHeaders() {
  const ctx = getCtx();
  try {
    if (ctx && typeof ctx.getRequestHeaders === 'function') return ctx.getRequestHeaders();
  } catch (_) { /* ignore */ }
  return { 'Content-Type': 'application/json' };
}

/**
 * 酒馆有些 POST 接口成功时只回纯文本 OK，不能直接 JSON.parse。
 * 这里优先按 JSON 解析，失败时把纯文本包成 { ok:true, text }，避免把成功误判成失败。
 */
export function parseResponseText(text, url) {
  const raw = String(text == null ? '' : text).trim();
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch (_) {
    if (/^(ok|success|true)$/i.test(raw)) return { ok: true, text: raw };
    // 非 JSON 的普通文本也按成功返回，只留原文给调用方判断；不要 throw。
    console.debug('[写卡器] 接口返回非 JSON 文本', url || '', raw.slice(0, 120));
    return { ok: true, text: raw };
  }
}

export async function postJson(url, body) {
  const res = await fetch(url, {
    method: 'POST',
    headers: Object.assign({ 'Content-Type': 'application/json' }, getHeaders()),
    body: JSON.stringify(body || {}),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(url + ' ' + res.status + ' ' + String(text || '').slice(0, 160));
  return parseResponseText(text, url);
}

export async function getJson(url) {
  const res = await fetch(url, { method: 'GET', headers: getHeaders() });
  const text = await res.text();
  if (!res.ok) throw new Error(url + ' ' + res.status + ' ' + String(text || '').slice(0, 160));
  return parseResponseText(text, url);
}

export function saveSettings() {
  const ctx = getCtx();
  try {
    if (ctx && typeof ctx.saveSettingsDebounced === 'function') ctx.saveSettingsDebounced();
  } catch (_) { /* ignore */ }
}

export function toast(kind, message) {
  try {
    const t = window.toastr;
    if (!t) return;
    const fn = t[kind] || t.info;
    if (typeof fn === 'function') fn(String(message), '写卡器');
  } catch (_) { /* ignore */ }
}

/**
 * 走酒馆原生静默生成（不污染当前聊天）。
 * generateQuietPrompt 存在两种签名：对象参数 / 位置参数，按顺序尝试。
 */
export async function generate(prompt) {
  const ctx = getCtx();
  if (!ctx) throw new Error('拿不到酒馆上下文（SillyTavern.getContext 不可用）');

  // 不在宿主层附加任何系统提示词：329.59 原脚本已经自带完整提示词，调用方传进来的 prompt 已包含它。
  //   这里若再塞一段"写卡器 Agent"身份说明，会在极深兜底路径上双重注入、干扰原版生成。
  const systemPrompt = '';
  let lastError = null;

  // 1) 连接配置非流式：和扩展的流式同一套连接，不依赖当前聊天/角色
  const profile = getStreamProfile();
  if (profile && ctx.ConnectionManagerRequestService) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 180000);
    try {
      const res = await ctx.ConnectionManagerRequestService.sendRequest(
        profile.id,
        prompt,
        4096,
        { stream: false, extractData: true, includePreset: true, includeInstruct: true, signal: controller.signal },
      );
      const text = res && (res.content || res.text || (typeof res === 'string' ? res : ''));
      if (String(text || '').trim()) return String(text);
      lastError = new Error('连接配置返回了空内容');
    } catch (e) {
      lastError = e;
    } finally {
      clearTimeout(timer);
    }
  }

  // 2) generateRaw：不依赖当前聊天/角色，没开卡也能写卡
  const raw = ctx.generateRaw;
  if (typeof raw === 'function') {
    try {
      return await raw.call(ctx, { prompt, systemPrompt, responseLength: 4096, trimNames: false });
    } catch (e) { lastError = e; }
  }

  const quiet = ctx.generateQuietPrompt;
  if (typeof quiet === 'function') {
    try {
      return await quiet.call(ctx, { quietPrompt: prompt, quietName: '写卡器', responseLength: 4096, removeReasoning: true });
    } catch (e) { lastError = e; }
  }

  if (typeof raw !== 'function' && typeof quiet !== 'function' && !profile) {
    throw new Error('当前酒馆版本没有 generateRaw / generateQuietPrompt / 连接配置，无法生成');
  }
  throw new Error('生成失败：' + describeError(lastError));
}

/* ------------------------- 流式生成（连接配置） ------------------------- */

export function getStreamProfile() {
  const ctx = getCtx();
  const svc = ctx && ctx.ConnectionManagerRequestService;
  if (!svc) return null;
  let profiles = [];
  try { profiles = svc.getSupportedProfiles() || []; } catch (_) { return null; }
  if (!profiles.length) return null;
  const selected = ctx.extensionSettings && ctx.extensionSettings.connectionManager
    && ctx.extensionSettings.connectionManager.selectedProfile;
  return profiles.find((p) => p.id === selected) || profiles[0];
}

export function streamSupported() {
  return !!getStreamProfile();
}

function describeError(err) {
  if (!err) return '未知错误';
  const own = err.message || String(err);
  const cause = err.cause;
  if (cause) {
    const c = cause.message || String(cause);
    if (c && c !== own) return own + '：' + c;
  }
  return own;
}

/**
 * 走 ConnectionManagerRequestService 的流式接口。
 * sendRequest(..., {stream:true, extractData:false}) 返回一个生成器工厂，
 * 生成器每次 yield { text } 且 text 是累计文本，这里换算成增量回调。
 */
export async function generateStream(prompt, onDelta, signal, onReasoning) {
  const ctx = getCtx();
  const svc = ctx && ctx.ConnectionManagerRequestService;
  if (!svc) throw new Error('当前酒馆没有连接配置服务');
  const profile = getStreamProfile();
  if (!profile) throw new Error('没有可用的连接配置（先装并启用 Connection Manager 扩展）');

  const timeoutMs = 150000;
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs);
  const onOuterAbort = () => controller.abort();
  if (signal && typeof signal.addEventListener === 'function') {
    if (signal.aborted) controller.abort();
    else signal.addEventListener('abort', onOuterAbort, { once: true });
  }
  const timeoutError = () => {
    const err = new Error('流式生成超过 ' + Math.round(timeoutMs / 1000) + ' 秒没有完成，已中止');
    err.code = 'CW_TIMEOUT';
    return err;
  };

  try {
    const started = await svc.sendRequest(profile.id, prompt, 4096, {
      stream: true,
      extractData: false,
      includePreset: true,
      includeInstruct: true,
      signal: controller.signal,
    });
    if (typeof started !== 'function') throw new Error('连接配置没有返回流');

    let last = '';
    let lastReasoning = '';
    try {
      for await (const chunk of started()) {
        if (timedOut) throw timeoutError();
        const reasoning = chunk && (
          typeof chunk.reasoning === 'string' ? chunk.reasoning :
          typeof chunk.reasoning_content === 'string' ? chunk.reasoning_content :
          typeof chunk.reasoningContent === 'string' ? chunk.reasoningContent : ''
        );
        if (reasoning && reasoning.length > lastReasoning.length) {
          lastReasoning = reasoning;
          if (onReasoning) onReasoning(lastReasoning);
        }
        const text = chunk && typeof chunk.text === 'string' ? chunk.text : last;
        if (text.length > last.length) {
          const delta = text.slice(last.length);
          last = text;
          if (onDelta) onDelta(delta, last);
        }
      }
    } catch (err) {
      if (timedOut) throw timeoutError();
      throw err;
    }
    return last;
  } catch (err) {
    if (timedOut) throw timeoutError();
    throw new Error('流式请求失败：' + describeError(err));
  } finally {
    clearTimeout(timer);
    if (signal && typeof signal.removeEventListener === 'function') signal.removeEventListener('abort', onOuterAbort);
  }
}

export function userName() {
  const ctx = getCtx();
  return (ctx && (ctx.name1 || ctx.userName)) || 'User';
}

export function charName() {
  const ctx = getCtx();
  if (!ctx) return '';
  const chars = ctx.characters || [];
  const idx = typeof ctx.characterId === 'number' ? ctx.characterId : -1;
  const cur = chars[idx];
  return (cur && (cur.name || cur.ch_name)) || '';
}

export function uuid() {
  try {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
  } catch (_) { /* ignore */ }
  return 'cw-' + Math.random().toString(36).slice(2) + '-' + Date.now().toString(36);
}

export function escapeHtml(input) {
  return String(input == null ? '' : input)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

export function estimateTokens(text) {
  const s = String(text || '');
  if (!s) return 0;
  const cjk = (s.match(/[\u4e00-\u9fff\u3040-\u30ff]/g) || []).length;
  const rest = s.length - cjk;
  return Math.round(cjk / 1.15 + rest / 3.6);
}
