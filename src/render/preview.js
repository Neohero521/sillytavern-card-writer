import { S } from '../core/state.js';
import { CONFIG } from '../harness/parse.js';
import { parseInitVar } from '../mvu/yaml.js';
import { fmtBubble } from './cwrender.js';
import { _isInitVarComment } from '../worldbook/names.js';
export function getStatDataForRender() {
    let statData = {};
    const entries = (S.cardData.character_book && S.cardData.character_book.entries) || [];
    let initVarEntry = null;
    for (let i = 0; i < entries.length; i++) {
      if (_isInitVarComment(entries[i].comment, entries[i].content)) {
        initVarEntry = entries[i];
        break;
      }
    }
    if (initVarEntry && initVarEntry.content) {
      const parsed = parseInitVar(initVarEntry.content);
      if (parsed) statData = parsed;
    }
    return statData;
  }


  // 构建预览用 mock 运行时脚本（模拟酒馆环境），供聊天内 iframe 预览与状态栏预览弹窗共用
  // 提供 getAllVariables / waitGlobalInitialized / eventOn / errorCatched / Mvu / _ / $ + fallback 渲染
  export function buildPreviewMockScript(statData) {
    statData = statData || {};
    const statDataJson = JSON.stringify(statData).replace(/<\/script/gi, '<\\/script');
    return '<script>\n' +
      '/* === 写卡器预览用 mock API（模拟酒馆运行时）=== */\n' +
      '(function() {\n' +
      '  var statData = ' + statDataJson + ';\n' +
      '  window.__PREVIEW_MOCK_STAT_DATA__ = statData;\n' +
      '  window.getAllVariables = function() { return { stat_data: statData }; };\n' +
      '  window.waitGlobalInitialized = function(name) { return Promise.resolve(); };\n' +
      '  // ★v221 修复：AI生成HTML常按知识文本用 await waitUntil(() => _.has(getVariables({type:\'message\'}), \'stat_data\'))\n' +
      '  //   预览沙箱没有 MVU bundle 提供 waitUntil，缺此定义会抛 ReferenceError: waitUntil is not defined 崩掉 init\n' +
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
      '        if (r && typeof r.catch === "function") {\n' +
      '          r.catch(function(e) { console.warn("[预览 mock] statusbar async error:", e && e.message, e && e.stack); });\n' +
      '        }\n' +
      '        return r;\n' +
      '      } catch(e) { console.warn("[预览 mock] statusbar sync error:", e && e.message, e && e.stack); }\n' +
      '    };\n' +
      '  };\n' +
      '  window.Mvu = { events: { VARIABLE_INITIALIZED: "VARIABLE_INITIALIZED", VARIABLE_UPDATE_ENDED: "VARIABLE_UPDATE_ENDED" } };\n' +
      '  // ★修复 P1-11：EJS 预览兼容——getvar / getwi / activewi / print / YAML\n' +
      '  window.getvar = function(key, opt) {\n' +
      '    if (key == null) return window.__PREVIEW_MOCK_STAT_DATA__ || {};\n' +
      '    var k = String(key);\n' +
      '    if (k === "stat_data") return window.__PREVIEW_MOCK_STAT_DATA__ || {};\n' +
      '    if (k.indexOf("stat_data.") === 0) k = k.slice(10);\n' +
      '    var keys = k.split(".");\n' +
      '    var cur = window.__PREVIEW_MOCK_STAT_DATA__ || {};\n' +
      '    for (var i = 0; i < keys.length; i++) {\n' +
      '      if (cur == null) return (opt && opt.defaults !== undefined) ? opt.defaults : undefined;\n' +
      '      cur = cur[keys[i]];\n' +
      '    }\n' +
      '    if (cur === undefined && opt && opt.defaults !== undefined) return opt.defaults;\n' +
      '    return cur;\n' +
      '  };\n' +
      '  window.getwi = async function() { console.warn("[预览 mock] getwi 在预览中返回空串"); return ""; };\n' +
      '  window.activewi = async function() { console.warn("[预览 mock] activewi 在预览中为 no-op"); return false; };\n' +
      '  window.print = function() { try { console.log.apply(console, ["[预览 mock] print:"].concat(Array.prototype.slice.call(arguments))); } catch(_) {} };\n' +
      '  window.YAML = { stringify: function(o) { try { return JSON.stringify(o, null, 2); } catch(_) { return String(o); } } };\n' +
      '  // StageDog 标准变量 API：getVariables(option) 消息级 scope\n' +
      '  window.getVariables = function(opt) {\n' +
      '    opt = opt || {};\n' +
      '    // type: "message" → 当前楼层变量；默认"latest"\n' +
      '    // 返回结构与 getAllVariables 一致（预览模式下不区分楼层）\n' +
      '    return { stat_data: window.__PREVIEW_MOCK_STAT_DATA__ || {} };\n' +
      '  };\n' +
      '  window._ = {\n' +
      '    get: function(obj, path, def) {\n' +
      '      if (obj == null) return def;\n' +
      '      var keys = String(path).split(".");\n' +
      '      var cur = obj;\n' +
      '      for (var i = 0; i < keys.length; i++) {\n' +
      '        if (cur == null) return def;\n' +
      '        cur = cur[keys[i]];\n' +
      '      }\n' +
      '      return cur === undefined ? def : cur;\n' +
      '    },\n' +
      '    has: function(obj, path) {\n' +
      '      if (obj == null) return false;\n' +
      '      var keys = String(path).split(".");\n' +
      '      var cur = obj;\n' +
      '      for (var i = 0; i < keys.length; i++) {\n' +
      '        if (cur == null || !Object.prototype.hasOwnProperty.call(cur, keys[i])) return false;\n' +
      '        cur = cur[keys[i]];\n' +
      '      }\n' +
      '      return true;\n' +
      '    }\n' +
      '  };\n' +
      '  function _miniJQ(sel) {\n' +
      '    if (typeof sel === "function") {\n' +
      '      try {\n' +
      '        if (document.readyState === "complete" || document.readyState === "interactive") { sel(); }\n' +
      '        else { document.addEventListener("DOMContentLoaded", sel); }\n' +
      '      } catch(e) { console.warn("[预览 mock] $(fn):", e); }\n' +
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
      '      find: function(s) { return _miniJQ(el ? el.querySelector(s) : null); },\n' +
      '      closest: function(s) { return _miniJQ(el && el.closest ? el.closest(s) : null); },\n' +
      '      parent: function() { return _miniJQ(el ? el.parentElement : null); },\n' +
      '      children: function() { return _miniJQ(el ? el.firstElementChild : null); },\n' +
      '      val: function(v) { if (el) { if (v === undefined) return el.value; el.value = v; } return this; },\n' +
      '      each: function(fn) { if (el) { try { fn.call(el, 0, el); } catch(e) {} } return this; },\n' +
      '      hide: function() { if (el) el.style.display = "none"; return this; },\n' +
      '      show: function() { if (el) el.style.display = ""; return this; },\n' +
      '      toggle: function() { if (el) el.style.display = (el.style.display === "none") ? "" : "none"; return this; },\n' +
      '      data: function(k, v) { if (el && el.dataset) { if (v === undefined) return el.dataset[k]; el.dataset[k] = v; } return this; }\n' +
      '    };\n' +
      '  }\n' +
      '  window.$ = window.jQuery = _miniJQ;\n' +
      '  function fallbackRender() {\n' +
      '    var root = document.getElementById("render-root") || document.querySelector(".card-body") || document.body;\n' +
      '    if (!root) return;\n' +
      '    var stillLoading = root.querySelector(".loading-state");\n' +
      '    if (!stillLoading) return;\n' +
      '    var htmlStr = "";\n' +
      '    var data = statData || {};\n' +
      '    function rt(obj, level) {\n' +
      '      level = level || 0;\n' +
      '      var indentClass = "indent-" + Math.min(level, 4);\n' +
      '      var itemsHtml = "";\n' +
      '      var keys = Object.keys(obj || {});\n' +
      '      for (var k = 0; k < keys.length; k++) {\n' +
      '        var key = keys[k];\n' +
      '        var value = obj[key];\n' +
      '        if (key.indexOf("_") === 0 || key.indexOf("$") === 0) continue;\n' +
      '        var isPlainObj = value !== null && typeof value === "object" && !Array.isArray(value);\n' +
      '        if (isPlainObj) {\n' +
      '          if (itemsHtml) { htmlStr += "<div class=\\"stat-grid " + indentClass + "\\">" + itemsHtml + "</div>"; itemsHtml = ""; }\n' +
      '          if (level > 0) { htmlStr += "<div class=\\"category-title " + indentClass + "\\">" + key + "</div>"; }\n' +
      '          rt(value, level + 1);\n' +
      '          continue;\n' +
      '        }\n' +
      '        itemsHtml += "<div class=\\"stat-item\\"><span class=\\"stat-label\\">" + key + "</span><span class=\\"stat-value\\">";\n' +
      '        if (typeof value === "number") itemsHtml += "<span class=\\"value-number\\">" + value + "</span>";\n' +
      '        else if (typeof value === "boolean") itemsHtml += value ? "<span class=\\"value-true\\">✓</span>" : "<span class=\\"value-false\\">✕</span>";\n' +
      '        else if (Array.isArray(value)) itemsHtml += "<span class=\\"value-text\\">[" + value.join(", ") + "]</span>";\n' +
      '        else itemsHtml += "<span class=\\"value-text\\">" + String(value == null ? "" : value) + "</span>";\n' +
      '        itemsHtml += "</span></div>";\n' +
      '      }\n' +
      '      if (itemsHtml) htmlStr += "<div class=\\"stat-grid " + indentClass + "\\">" + itemsHtml + "</div>";\n' +
      '    }\n' +
      '    rt(data, 0);\n' +
      '    try {\n' +
      '      root.innerHTML = htmlStr;\n' +
      '      root.classList.add("flash-update");\n' +
      '      setTimeout(function() { try { root.classList.remove("flash-update"); } catch(_) {} }, 300);\n' +
      '    } catch(_) {}\n' +
      '  }\n' +
      '  setTimeout(fallbackRender, 500);\n' +
      '  setTimeout(fallbackRender, 1500);\n' +
      '  setTimeout(fallbackRender, 3500);\n' +
      '})();\n' +
      '<\/script>\n';
  }


  // ===== statusblock 渲染：统一走 Markdown 管道（兼容旧 HTML 格式自动转换） =====
  export function parseStatusblock(inner) {
    let md = inner;
    // ===== 向后兼容：把旧 HTML 标签格式自动转成 Markdown =====
    // <details open><summary><b>标题</b></summary> → ### 标题
    md = md.replace(/<details(?:\s+open)?\s*>[\s\S]*?<summary>(?:<b>)?([\s\S]*?)(?:<\/b>)?<\/summary>/gi, function(_, title) {
      return '\n### ' + title.trim() + '\n\n';
    });
    md = md.replace(/<\/details>/gi, '\n');
    // <ul><li><b>key</b>：value</li> → - **key**：value
    md = md.replace(/<ul>/gi, '\n').replace(/<\/ul>/gi, '\n');
    md = md.replace(/<ol>/gi, '\n').replace(/<\/ol>/gi, '\n');
    md = md.replace(/<li>/gi, '- ').replace(/<\/li>/gi, '\n');
    // <p><b>key</b>：value</p> → **key**：value
    md = md.replace(/<p>/gi, '\n').replace(/<\/p>/gi, '\n');
    // <b>text</b> → **text**
    md = md.replace(/<b>/gi, '**').replace(/<\/b>/gi, '**');
    // <br> → 换行
    md = md.replace(/<br\s*\/?>/gi, '\n');
    // 清理残留 HTML 标签
    md = md.replace(/<\/?(?:span|div|button)[^>]*>/gi, '');
    // 清理多余空行
    md = md.replace(/\n{3,}/g, '\n\n').trim();
    // ===== 走 fmtBubble 的 Markdown 管道渲染 =====
    return fmtBubble(md);
  }

export function scheduleCtxBarUpdate() {
    if (S._ctxBarRenderTimer) return;
    S._ctxBarRenderTimer = setTimeout(function() {
      S._ctxBarRenderTimer = null;
      try {
        if (typeof window.__cwUpdateCtxBar === 'function') window.__cwUpdateCtxBar();
      } catch (_ctxCbErr) {}
    }, CONFIG.CTX_BAR_DEBOUNCE_MS);
  }

export function escHtml(t) {
    /* 改进O：改用字符串替换避免每次创建DOM节点（高频调用场景性能提升） */
    if (!t) return '';
    return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }



  // ★v238：消息分区 HTML 组装（外提，保持同名）
  export const cpSectionStates = {};



  // ★v3.1.25 生成总超时（秒）：旧固定 300s 会误杀 300~400s 的长生成；默认放宽到 600s，用户可在生成设置里调
  export function _cwGenTimeoutSec() {
    try {
      const v = parseInt(localStorage.getItem('szxq_gen_timeout_sec'), 10);
      if (isFinite(v) && v >= 60 && v <= 3600) return v;
    } catch (_) {}
    return 600;
  }

export function _cwGenTimeoutMs() { return _cwGenTimeoutSec() * 1000; }


  // ★v3.1.25 出错自动重试开关（默认开，保持旧行为；关闭后空正文/思考停滞/流失败不再自动补发请求，避免浪费额度）
  export function _cwAutoRetryOn() {
    try { return localStorage.getItem('szxq_auto_retry') !== '0'; } catch (_) { return true; }
  }

