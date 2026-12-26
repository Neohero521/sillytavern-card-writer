/* 我的写卡器 · 宿主合规补丁层（手写，不属于 329 自动拆分的模块树）
 *
 * 为什么单独一层：
 *   src/** 下除 main.js 外全部由 tools/split.mjs 从 3.1.66 单闭包生成，tools/equiv.mjs --strict 要求
 *   「标识符 / 字面量 / 注释 / 控制结构 / 顶层声明」与基线逐一相等。任何就地改动（哪怕只加一个
 *   局部变量）都会打破等价性闸门，因此把「适配宿主规范」的修复集中到这个由 index.js 直接 import 的
 *   桥接层里：它不参与 329 等价性比对，改动范围只限宿主边界。
 *
 * 这层解决两个 ST 规范问题：
 *   1. CSRF：扩展里有裸 fetch 打 /api/*（如 POST /api/characters/create），默认配置的 ST 由 csrf-sync
 *      校验 POST/PUT/PATCH/DELETE，缺 X-CSRF-Token 直接 403。这里统一在出口补齐宿主 token（只在
 *      调用方没带 token 时补，绝不覆盖调用方自带的头，也不碰请求体）。
 *   2. 宿主函数还原：329 的「请求抓包」会包装 window.fetch 改写 max_tokens。定位在兼容层里先接管
 *      pristine fetch，卸载/禁用/热重载时把 window.fetch 还原成宿主原生实现，避免扩展禁用后仍影响
 *      宿主与其他扩展。（net.js 的包装层在 boot 里安装，此处还原一步到位）
 */

  const PRISTINE_KEY = '__cwCompliancePristineFetch';

  function hostGetRequestHeaders() {
    try {
      if (typeof window.getRequestHeaders === 'function') return window.getRequestHeaders;
      if (window.parent && window.parent !== window && typeof window.parent.getRequestHeaders === 'function') return window.parent.getRequestHeaders;
    } catch (_) { /* 跨域/隔离时读不到父窗口，按无 token 处理 */ }
    return null;
  }

  function mergeCsrfHeader(headers) {
    const get = hostGetRequestHeaders();
    if (typeof get !== 'function') return headers;
    let host = null;
    try { host = get({ omitContentType: true }); } catch (_) { host = null; }
    if (!host) return headers;
    const token = host['X-CSRF-Token'] || host['x-csrf-token'];
    if (!token || token === 'disabled') return headers;

    // 调用方已经带了 token 就不要动
    if (headers && typeof headers.has === 'function') {
      if (headers.has('x-csrf-token')) return headers;
      const copy = new Headers(headers);
      copy.set('X-CSRF-Token', token);
      return copy;
    }
    if (headers && typeof headers === 'object') {
      const hasIt = Object.keys(headers).some((k) => String(k).toLowerCase() === 'x-csrf-token');
      if (hasIt) return headers;
      return Object.assign({}, headers, { 'X-CSRF-Token': token });
    }
    return { 'X-CSRF-Token': token };
  }

  export function installCompliancePatch() {
    try {
      if (window.__cwComplianceInstalled) return;
      const pristine = window.fetch;
      if (typeof pristine !== 'function') return;
      window.__cwComplianceInstalled = true;
      window[PRISTINE_KEY] = pristine;

      window.fetch = function cwComplianceFetch(input, init) {
        try {
          const url = String(typeof input === 'string' ? input : ((input && input.url) || ''));
          const method = String((init && init.method) || (input && input.method) || 'GET').toUpperCase();
          const needsCsrf = method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS' && /\/api\//.test(url);
          if (needsCsrf) {
            const headers = mergeCsrfHeader(init && init.headers);
            if (headers !== (init && init.headers)) {
              init = Object.assign({}, init || {}, { headers });
            }
          }
        } catch (_) { /* 任何异常都不影响原请求发出 */ }
        return pristine.apply(this, arguments.length > 1 ? [input, init] : [input]);
      };
    } catch (_) { /* 装不上就退化为宿主原生 fetch */ }
  }

  export function restoreHostFetch() {
    try {
      const pristine = window[PRISTINE_KEY];
      if (typeof pristine === 'function' && window.fetch !== pristine) window.fetch = pristine;
    } catch (_) { /* ignore */ }
  }

  // main.js 装配完成后调用：把「还原宿主 fetch」挂到卸载路径上（pagehide + __cwV329.cleanup）
  export function bindComplianceCleanup() {
    try { window.addEventListener('pagehide', restoreHostFetch); } catch (_) { /* ignore */ }
    try {
      const cw = window.__cwV329;
      if (cw && typeof cw.cleanup === 'function' && !cw.__cwComplianceWrapped) {
        const orig = cw.cleanup;
        cw.cleanup = function () {
          try { return orig.apply(this, arguments); } finally { restoreHostFetch(); }
        };
        cw.__cwComplianceWrapped = true;
      }
    } catch (_) { /* ignore */ }
  }
