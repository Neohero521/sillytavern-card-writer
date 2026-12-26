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
 *      宿主与其他扩展。（net.js 的包装层在 boot 里安装，此处以「装前 pristine」为基准整体覆盖还原，
 *      并复位其 __cwWireTapInstalled 标记；net.js 是机器生成文件、没有独立 uninstall 导出，不能改。）
 *
 * 入参形态（2026-12 审计 C2/#20 修复）：
 *   fetch(url, init) / fetch(new Request(url, init)) / fetch(req, undefined) / fetch(req, {headers})
 *   四种调用都要正确：Request 自带头是合并底，init.headers 叠加；数组/Headers/普通对象三种 HeadersInit
 *   统一经 new Headers() 归一化，禁止对数组做 Object.assign（会写出 0:/1: 数字键坏头）。
 */

  const PRISTINE_KEY = '__cwCompliancePristineFetch';

  // 宿主取头的三种来源，按可靠性排序：
  //   1. window.getRequestHeaders —— 老版本/其他分支把它挂成全局时可用；
  //   2. import('/script.js') 的具名导出 —— 1.19.x 是 ESM 导出，**不是**全局（真机实测 window 上没有）；
  //   3. <meta name="csrf-token"> —— 留作兜底（1.19.1 未输出该 meta，未来版本若有则自动生效）。
  let headerGetterPromise = null;

  function resolveHostHeaderGetter() {
    try {
      if (typeof window.getRequestHeaders === 'function') return Promise.resolve(window.getRequestHeaders);
    } catch (_) { /* ignore */ }
    if (headerGetterPromise) return headerGetterPromise;
    headerGetterPromise = import('/script.js')
      .then((mod) => (mod && typeof mod.getRequestHeaders === 'function' ? mod.getRequestHeaders : null))
      .catch(() => null)
      .then((fn) => {
        if (fn) return fn;
        let token = null;
        try {
          const meta = document.querySelector('meta[name="csrf-token"], meta[name="csrf_token"]');
          token = meta && meta.getAttribute('content');
        } catch (_) { token = null; }
        if (!token) return null;
        return () => ({ 'X-CSRF-Token': token });
      });
    return headerGetterPromise;
  }

  // 把任意 HeadersInit（Headers 实例 / [['k','v']] 数组 / 普通对象 / URLSearchParams）
  // 归一化进 target。必须走 Headers 构造器：数组不是普通记录，Object.assign 会生成
  // 「0: ['X-Probe','1']」这种数字键坏头（审计 H4 真机实测线上头变成 `0: X-Probe,array-form`）。
  function copyHeadersInto(target, source) {
    if (source == null) return;
    // new Headers(source) 对 Headers 实例是复制，对数组/对象是标准解析；
    // 同名头（含数组里重复出现的键）由 Headers 合并成逗号拼接值，符合 Fetch 规范。
    new Headers(source).forEach((value, key) => {
      target.set(key, value);
    });
  }

  // 鸭子类型识别 Request 入参（不依赖当前 realm 的 instanceof，兼容跨 iframe 的 Request）。
  // Request 一定有字符串 url、Headers 形态的 headers 与 method；字符串 URL 没有这些字段。
  function isRequestInput(input) {
    return !!input && typeof input === 'object' &&
      typeof input.url === 'string' &&
      !!input.headers && typeof input.headers === 'object' &&
      (typeof input.method === 'string' || typeof input.clone === 'function');
  }

  // 普通键值记录（用于决定是否保留「普通对象头」的返回形态）。
  // 数组、Headers、URLSearchParams 都不算记录；跨 realm 普通对象的原型不是本 realm Object.prototype，
  // 因此这里只做排除法，不校验原型。
  function isRecordHeaders(headers) {
    if (headers === null || typeof headers !== 'object' || Array.isArray(headers)) return false;
    if (typeof headers.get === 'function' && typeof headers.has === 'function') return false;
    return true;
  }

  // 计算需要转发给原生 fetch 的最终 init。
  //   返回 { sendOriginal: true } 表示一个头都不用改，按调用方原始参数原样发出；
  //   否则返回 { headers }（Headers 实例或普通对象），调用方负责 Object.assign 进 init。
  //
  // 头集合的合并顺序（与 Fetch 规范的「init 覆盖 Request」对齐，但补丁只做加法、不丢 Request 头）：
  //   1. input 是 Request 时，先以 input.headers 为底；
  //   2. init.headers 叠加（同名键以 init 为准）；
  //   3. 归一化后大小写不敏感判重，调用方已带 x-csrf-token 则绝不覆盖。
  function buildCsrfForward(input, init, token) {
    const reqLike = isRequestInput(input);
    const rawInitHeaders = init && init.headers;

    const merged = new Headers();
    if (reqLike && input.headers) copyHeadersInto(merged, input.headers);
    if (rawInitHeaders != null) copyHeadersInto(merged, rawInitHeaders);

    const alreadyHasToken = merged.has('x-csrf-token');
    if (!alreadyHasToken) merged.set('X-CSRF-Token', token);

    // 调用方已带 token：默认原样发送、不重塑任何头对象（只补不改）。
    // 唯一例外：Request 入参 + 显式 init.headers 时，Fetch 规范下 init.headers 会整体替换
    // Request 自带的头；若直接原样转发，Request 上的 Content-Type / 自定义头会被抹掉
    // （审计 P2：fetch(req, {headers}) 线上 content-type 与 x-probe 均消失）。
    // 此时用并集重建，token 保持调用方原值，不覆盖。
    if (alreadyHasToken && !(reqLike && rawInitHeaders != null)) {
      return { sendOriginal: true };
    }

    // 形态保持：字符串 URL + 普通对象（或未传）头时，仍回普通对象并保留原始键大小写，
    // 与历史行为一致（旧实现 Object.assign({}, headers, {token})）；
    // Request 入参 / 数组 / Headers 实例 / URLSearchParams 统一回 Headers 实例。
    const plainRecord = !reqLike && (rawInitHeaders == null || isRecordHeaders(rawInitHeaders));
    if (plainRecord) {
      const headers = Object.assign({}, rawInitHeaders || {});
      if (!alreadyHasToken) headers['X-CSRF-Token'] = token;
      return { sendOriginal: false, headers };
    }
    return { sendOriginal: false, headers: merged };
  }

  export function installCompliancePatch() {
    try {
      if (window.__cwComplianceInstalled) return;
      const pristine = window.fetch;
      if (typeof pristine !== 'function') return;
      // 先存 pristine 再置安装标记：即使后续赋值异常，还原入口也拿得到原生引用。
      window[PRISTINE_KEY] = pristine;
      window.__cwComplianceInstalled = true;
      try { window.__cwComplianceRestore = restoreHostFetch; } catch (_) { /* ignore */ }

      window.fetch = function cwComplianceFetch(input, init) {
        const args = arguments;
        const self = this;
        // 原样发送：保持调用方参数个数（单参 fetch(req) 不能被偷偷改成两参），
        // 任何异常 / 取头失败都走这里，绝不让补丁把请求卡死或改掉。
        const sendOriginal = () => pristine.apply(self, args.length > 1 ? [input, init] : [input]);
        try {
          const url = String(typeof input === 'string' ? input : ((input && input.url) || ''));
          const method = String((init && init.method) || (input && input.method) || 'GET').toUpperCase();
          // csrf-sync 默认 ignoredMethods = ["GET","HEAD","OPTIONS"]（node_modules/csrf-sync/lib/index.js:5），
          // 与服务端 src/server-main.js:170-200 的 csrfSynchronisedProtection 中间件一致；其余方法命中 /api/ 才补。
          const needsCsrf = method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS' && /\/api\//.test(url);
          if (!needsCsrf) return sendOriginal();

          // 取头是异步的（可能要 import('/script.js')），先把它解析出来再发原始请求；
          // 任何失败都退化为「原样发送」，绝不让补头把请求卡死。
          return resolveHostHeaderGetter().then((get) => {
            let nextInit;
            try {
              let host = null;
              try { host = typeof get === 'function' ? get({ omitContentType: true }) : null; } catch (_) { host = null; }
              const token = host && (host['X-CSRF-Token'] || host['x-csrf-token']);
              // 宿主关闭 CSRF 时 /csrf-token 返回 'disabled'（src/server-main.js:203-209），
              // 此时不补头，保持与宿主 getRequestHeaders 一致的跳过行为。
              if (!token || token === 'disabled') return sendOriginal();

              const built = buildCsrfForward(input, init, token);
              if (built.sendOriginal) return sendOriginal();

              // 始终以两参调用：单参 fetch(new Request(...)) 时第二个 init 是我们合成的完整头集合，
              // 不能再按 arguments.length===1 只传 input（旧实现因此丢 token → 403，审计 P1/C1）。
              nextInit = Object.assign({}, init || {}, { headers: built.headers });
            } catch (_) {
              // 仅「我们自己的头归一化 / Request 读取 / init 拷贝」异常时退化原样发送；
              // 原生 fetch 自身的异常在 try 外抛出，按原生语义传播，不二次调用（避免重复校验/发送）。
              return sendOriginal();
            }
            return pristine.call(self, input, nextInit);
          }, () => sendOriginal());
        } catch (_) { /* 任何异常都不影响原请求发出 */ }
        return sendOriginal();
      };
    } catch (_) { /* 装不上就退化为宿主原生 fetch */ }
  }

  export function restoreHostFetch() {
    let restoredToPristine = false;
    try {
      const pristine = window[PRISTINE_KEY];
      if (typeof pristine === 'function') {
        // 以「装前的 pristine fetch」为唯一基准整体覆盖：net.js 抓包层（外层）与本补头层（内层）
        // 都会随这一次赋值一起脱离 window.fetch，不需要、也不存在 net 的独立卸载入口
        // （src/core/net.js 是机器生成文件，仅导出 _cwWireInstall/_cwWireRec，受 equiv 闸门保护）。
        if (window.fetch !== pristine) window.fetch = pristine;
        restoredToPristine = true;
      }
    } catch (_) { /* ignore */ }
    // 复位安装标记：否则同页不刷新重新启用时 installCompliancePatch 会被短路（审计 #21 保留项）。
    try { window.__cwComplianceInstalled = false; } catch (_) { /* ignore */ }
    // net.js 的 __cwWireTapInstalled 同步复位：外层包装已被 pristine 覆盖移除，
    // 标记必须与实际 fetch 一致；未来 boot 重新执行 _cwWireInstall 时不会被旧 true 短路，
    // 且它捕获的 _of 是当时的 window.fetch（还原后即原生），不会嵌套旧包装。
    try { window.__cwWireTapInstalled = false; } catch (_) { /* ignore */ }
    return restoredToPristine;
  }

  // 启动失败路径（index.js 的 async catch）可直接调用 window.__cwComplianceRestore?.() 还原，
  // 即使 installCompliancePatch 自身抛错、或 main.js 尚未加载，模块求值时全局就已挂上。
  try {
    if (typeof window !== 'undefined') window.__cwComplianceRestore = restoreHostFetch;
  } catch (_) { /* ignore */ }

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
