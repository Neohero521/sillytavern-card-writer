/**
 * src/patch/compliance.js 的宿主边界行为测试
 *
 * 为什么单独测：真机 1.19.1 的 /csrf-token 在本机配置下曾返回 'disabled'（服务端 session 未启用），
 * 真机上「补头」分支不会被触发，只能靠单测覆盖。这里用假的 window/document 复刻宿主形状，
 * Request / Headers / AbortSignal 直接用 Node 18+ 内置全局（归一化语义与浏览器一致），
 * 断言补丁层的硬约束：只补不改、请求体逐字不变、disabled 跳过、异常原样发送、异步取头失败退化、
 * Request 单参 / Request+init / 数组头 / Headers 实例四种入参形态不丢头、还原后标记复位且可重装。
 */
import test from 'node:test';
import assert from 'node:assert/strict';

const TOKEN = 'tok_abc123';
const API_URL = '/api/characters/create';

function installFakeHost({
    token = TOKEN,
    exposeGlobalGetter = true,
    getterThrows = false,
    wireInstalled = false,
} = {}) {
    const calls = [];
    const fakeWindow = {
        fetch: function hostFetch(input, init) {
            calls.push({ input, init, argCount: arguments.length });
            return Promise.resolve({ ok: true });
        },
        addEventListener() {},
        __cwV329: { cleanup() { calls.push({ cleanup: true }); } },
    };
    if (wireInstalled) fakeWindow.__cwWireTapInstalled = true;
    if (exposeGlobalGetter) {
        fakeWindow.getRequestHeaders = ({ omitContentType = false } = {}) => {
            if (getterThrows) throw new Error('getter boom');
            const h = { 'Content-Type': 'application/json', 'X-CSRF-Token': token };
            if (omitContentType) delete h['Content-Type'];
            return h;
        };
    }
    globalThis.window = fakeWindow;
    globalThis.document = { querySelector: () => null };
    return { calls, fakeWindow };
}

async function freshModule() {
    // 每次用 query 串制造新模块实例，避免 window.__cwComplianceInstalled / headerGetterPromise 等模块外状态串味
    const mod = await import('../src/patch/compliance.js?t=' + Math.random());
    return mod;
}

// 从任意 HeadersInit 形态读头：Headers 实例走 get，数组走归一化，普通对象按下标（大小写不敏感）。
function getHeader(headers, name) {
    if (headers == null) return undefined;
    if (typeof headers.get === 'function') return headers.get(name);
    if (Array.isArray(headers)) {
        const hit = headers.find(([k]) => String(k).toLowerCase() === name.toLowerCase());
        return hit ? hit[1] : undefined;
    }
    const key = Object.keys(headers).find((k) => k.toLowerCase() === name.toLowerCase());
    return key ? headers[key] : undefined;
}

function headerEntries(headers) {
    if (headers == null) return [];
    if (typeof headers.forEach === 'function') {
        const out = [];
        headers.forEach((v, k) => out.push([k, v]));
        return out;
    }
    if (Array.isArray(headers)) return headers.map(([k, v]) => [String(k).toLowerCase(), v]);
    return Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]);
}

test('非 GET 的 /api/ 请求会自动补宿主 CSRF 头（字符串 URL + 普通对象 init）', async () => {
    const { calls } = installFakeHost();
    const mod = await freshModule();
    mod.installCompliancePatch();
    await window.fetch(API_URL, { method: 'POST', body: '{}' });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].argCount, 2);
    assert.equal(getHeader(calls[0].init.headers, 'X-CSRF-Token'), TOKEN);
    // 普通对象形态保持（历史行为：调用方按对象下标读头）
    assert.equal(calls[0].init.headers['X-CSRF-Token'], TOKEN);
});

test('调用方自带 token 时绝不覆盖（普通对象，大小写不敏感）', async () => {
    const { calls } = installFakeHost();
    const mod = await freshModule();
    mod.installCompliancePatch();
    const originalHeaders = { 'x-csrf-token': 'mine', 'X-Extra': '1' };
    await window.fetch('/api/x', { method: 'POST', headers: originalHeaders });
    assert.equal(getHeader(calls[0].init.headers, 'X-CSRF-Token'), 'mine');
    assert.equal(calls[0].init.headers['x-csrf-token'], 'mine', '调用方原始键大小写必须保留');
    assert.equal(calls[0].init.headers['X-Extra'], '1', '其它头必须原样保留');
    assert.equal(calls[0].init.headers, originalHeaders, '已带 token 时连头对象都不应重塑');
});

test('GET 与请求体一律不碰（GET 保持单参透传，body 引用逐字不变）', async () => {
    const { calls } = installFakeHost();
    const mod = await freshModule();
    mod.installCompliancePatch();
    await window.fetch('/api/characters/all');
    assert.equal(calls[0].argCount, 1);
    assert.equal(calls[0].init, undefined, 'GET 不带 init 时要保持 getter 语义');
    const body = JSON.stringify({ a: 1 });
    await window.fetch('/api/y', { method: 'POST', body });
    assert.equal(calls[1].init.body, body, '请求体必须逐字不变');
});

test('宿主 token 为 disabled 时跳过补头（与宿主行为一致，且不合成 headers）', async () => {
    const { calls } = installFakeHost({ token: 'disabled' });
    const mod = await freshModule();
    mod.installCompliancePatch();
    const init = { method: 'POST' };
    await window.fetch('/api/z', init);
    assert.equal(calls[0].init, init);
    assert.equal(calls[0].init.headers, undefined);
});

test('restoreHostFetch 把 window.fetch 还原成宿主原生实现', async () => {
    const { fakeWindow } = installFakeHost();
    const hostFetch = fakeWindow.fetch;
    const mod = await freshModule();
    mod.installCompliancePatch();
    assert.notEqual(window.fetch, hostFetch);
    mod.restoreHostFetch();
    assert.equal(window.fetch, hostFetch);
});

test('bindComplianceCleanup 让 __cwV329.cleanup 顺带还原 fetch', async () => {
    const { fakeWindow } = installFakeHost();
    const hostFetch = fakeWindow.fetch;
    const mod = await freshModule();
    mod.installCompliancePatch();
    mod.bindComplianceCleanup();
    window.__cwV329.cleanup();
    assert.equal(window.fetch, hostFetch);
});

test('Request 单参 fetch(new Request(...)) 不丢 token，且 Request 自带头/体保留（审计 P1/C1）', async () => {
    const { calls } = installFakeHost();
    const mod = await freshModule();
    mod.installCompliancePatch();

    const req = new Request('http://127.0.0.1:8104/api/worldinfo/get', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Probe': 'p1' },
        body: '{}',
    });
    await window.fetch(req);

    assert.equal(calls.length, 1);
    assert.equal(calls[0].input, req, '必须原样转发同一个 Request，不能 clone/消费 body');
    assert.equal(calls[0].argCount, 2, '补头后必须以两参调用，单参形式会丢合成的 headers');
    assert.ok(calls[0].init.headers instanceof Headers, 'Request 入参统一回 Headers 实例');
    assert.equal(calls[0].init.headers.get('x-csrf-token'), TOKEN);
    assert.equal(calls[0].init.headers.get('content-type'), 'application/json', 'Request 的 Content-Type 不能丢');
    assert.equal(calls[0].init.headers.get('x-probe'), 'p1', 'Request 的自定义头不能丢');
    // body 没有被补丁读取/重序列化：init 不带 body，body 仍由原 Request 提供且可逐字读出
    assert.equal(calls[0].init.body, undefined);
    assert.equal(await calls[0].input.text(), '{}');
});

test('fetch(req, undefined) 合成头以 Request 头为底，不整体替换（审计 P2/C2）', async () => {
    const { calls } = installFakeHost();
    const mod = await freshModule();
    mod.installCompliancePatch();

    const req = new Request('http://127.0.0.1:8104/api/worldinfo/get', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Probe': 'p2' },
        body: '{"name":"x"}',
    });
    await window.fetch(req, undefined);

    assert.equal(calls[0].input, req);
    assert.equal(calls[0].init.headers.get('x-csrf-token'), TOKEN);
    assert.equal(calls[0].init.headers.get('content-type'), 'application/json');
    assert.equal(calls[0].init.headers.get('x-probe'), 'p2');
    assert.equal(await calls[0].input.text(), '{"name":"x"}');
});

test('fetch(req, {headers}) 时 Request 头与 init 头取并集，init 头优先，token 只补不覆盖', async () => {
    const { calls } = installFakeHost();
    const mod = await freshModule();
    mod.installCompliancePatch();

    const ac = new AbortController();
    const req = new Request('http://127.0.0.1:8104/api/worldinfo/get', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Probe': 'req' },
        body: '{}',
    });
    const originalInit = {
        headers: { 'X-Init': 'i', 'X-Probe': 'init-wins' },
        signal: ac.signal,
        credentials: 'include',
        duplex: 'half',
    };
    await window.fetch(req, originalInit);

    const h = calls[0].init.headers;
    assert.ok(h instanceof Headers);
    assert.equal(h.get('x-csrf-token'), TOKEN);
    assert.equal(h.get('content-type'), 'application/json', 'Request 自带 CT 必须保留');
    assert.equal(h.get('x-init'), 'i', 'init.headers 必须并入');
    assert.equal(h.get('x-probe'), 'init-wins', '同名头以 init 为准（与 init 覆盖 Request 的语义一致）');
    // 其它 init 字段原样保留（浅拷贝，引用不变）
    assert.equal(calls[0].init.signal, ac.signal);
    assert.equal(calls[0].init.credentials, 'include');
    assert.equal(calls[0].init.duplex, 'half');
    // 不污染调用方原始 init / headers 对象
    assert.equal(originalInit.headers['X-CSRF-Token'], undefined);
    assert.equal(originalInit.headers['X-Probe'], 'init-wins');
});

test('数组形式 headers 经 new Headers 归一化，不产生 0:/1: 数字键坏头（审计 H4/C3）', async () => {
    const { calls } = installFakeHost();
    const mod = await freshModule();
    mod.installCompliancePatch();

    await window.fetch('/api/worldinfo/get', {
        method: 'POST',
        headers: [['X-Probe', 'array-form'], ['Content-Type', 'application/json']],
    });

    const h = calls[0].init.headers;
    assert.ok(h instanceof Headers);
    assert.equal(h.get('x-probe'), 'array-form');
    assert.equal(h.get('content-type'), 'application/json');
    assert.equal(h.get('x-csrf-token'), TOKEN);
    const entries = headerEntries(h);
    assert.ok(!entries.some(([k]) => k === '0' || k === '1'), '不得出现数字键坏头');
    assert.deepEqual(
        entries.map(([k]) => k).sort(),
        ['content-type', 'x-csrf-token', 'x-probe'].sort(),
    );
});

test('Headers 实例入参：复制后补 token，不修改调用方原 Headers', async () => {
    const { calls } = installFakeHost();
    const mod = await freshModule();
    mod.installCompliancePatch();

    const original = new Headers({ 'X-Probe': 'headers-instance', 'Content-Type': 'application/json' });
    await window.fetch('/api/x', { method: 'POST', headers: original });

    assert.equal(calls[0].init.headers.get('x-csrf-token'), TOKEN);
    assert.equal(calls[0].init.headers.get('x-probe'), 'headers-instance');
    assert.equal(original.has('x-csrf-token'), false, '调用方的 Headers 实例不能被原地 set');
});

test('数组 headers 里已带 token 时不覆盖、不重塑（大小写不敏感）', async () => {
    const { calls } = installFakeHost();
    const mod = await freshModule();
    mod.installCompliancePatch();

    const originalHeaders = [['x-csrf-token', 'mine-array'], ['X-Probe', '1']];
    const originalInit = { method: 'POST', headers: originalHeaders };
    await window.fetch('/api/x', originalInit);

    assert.equal(calls[0].init, originalInit, '已带 token 时按原始参数透传');
    assert.equal(getHeader(calls[0].init.headers, 'X-CSRF-Token'), 'mine-array');
    assert.equal(getHeader(calls[0].init.headers, 'X-Probe'), '1');
});

test('Request 自带 token 且单参调用时原样透传，不合成第二参', async () => {
    const { calls } = installFakeHost();
    const mod = await freshModule();
    mod.installCompliancePatch();

    const req = new Request('http://127.0.0.1:8104/api/x', {
        method: 'POST',
        headers: { 'X-CSRF-Token': 'req-token', 'X-Probe': 'p' },
        body: '{}',
    });
    await window.fetch(req);

    assert.equal(calls[0].argCount, 1);
    assert.equal(calls[0].init, undefined);
    assert.equal(await calls[0].input.text(), '{}');
});

test('disabled 时 Request 单参也不合成 headers（CSRF 关闭，零行为变化）', async () => {
    const { calls } = installFakeHost({ token: 'disabled' });
    const mod = await freshModule();
    mod.installCompliancePatch();

    const req = new Request('http://127.0.0.1:8104/api/x', { method: 'POST', headers: { 'X-Probe': 'p' }, body: '{}' });
    await window.fetch(req);

    assert.equal(calls[0].argCount, 1);
    assert.equal(calls[0].init, undefined);
});

test('还原后 __cwComplianceInstalled / __cwWireTapInstalled 复位，且全局 restore 可用（审计 #21）', async () => {
    const { fakeWindow } = installFakeHost({ wireInstalled: true });
    const hostFetch = fakeWindow.fetch;
    const mod = await freshModule();
    mod.installCompliancePatch();

    assert.equal(window.__cwComplianceInstalled, true);
    assert.equal(window.__cwWireTapInstalled, true);
    assert.equal(typeof window.__cwComplianceRestore, 'function');
    assert.equal(window.__cwComplianceRestore, mod.restoreHostFetch);

    window.__cwComplianceRestore();

    assert.equal(window.fetch, hostFetch);
    assert.equal(window.__cwComplianceInstalled, false, '还原后安装标记必须复位，否则同页重装被短路');
    assert.equal(window.__cwWireTapInstalled, false, 'net 抓包层随 pristine 覆盖移除，其标记一并复位');
});

test('还原后可同页重新安装并再次补头（标记复位不是一次性）', async () => {
    const { calls, fakeWindow } = installFakeHost();
    const hostFetch = fakeWindow.fetch;
    const mod = await freshModule();

    mod.installCompliancePatch();
    assert.notEqual(window.fetch, hostFetch);
    mod.restoreHostFetch();
    assert.equal(window.fetch, hostFetch);

    mod.installCompliancePatch();
    assert.notEqual(window.fetch, hostFetch, '复位后重装必须生效');
    await window.fetch('/api/reinstall', { method: 'POST', body: '{}' });
    assert.equal(getHeader(calls.at(-1).init.headers, 'x-csrf-token'), TOKEN);
});

test('restoreHostFetch 幂等，重复调用不抛错', async () => {
    installFakeHost();
    const mod = await freshModule();
    mod.installCompliancePatch();
    assert.doesNotThrow(() => {
        mod.restoreHostFetch();
        mod.restoreHostFetch();
    });
    assert.equal(window.__cwComplianceInstalled, false);
});

test('异步取头失败（无全局 getter、import 失败、无 meta）时按原始参数原样发送', async () => {
    const { calls } = installFakeHost({ exposeGlobalGetter: false });
    const mod = await freshModule();
    mod.installCompliancePatch();

    const originalInit = { method: 'POST', body: '{}', headers: { 'X-Probe': 'fallback' } };
    await window.fetch('/api/x', originalInit);

    assert.equal(calls.length, 1, '取头失败也必须把请求发出去');
    assert.equal(calls[0].init, originalInit, '失败退化必须保持原始 init 引用与参数个数');
    assert.equal(calls[0].init.headers['X-Probe'], 'fallback');
    assert.equal(calls[0].init.headers['X-CSRF-Token'], undefined);
});

test('宿主 getter 同步抛错时同样退化原样发送', async () => {
    const { calls } = installFakeHost({ getterThrows: true });
    const mod = await freshModule();
    mod.installCompliancePatch();

    await window.fetch('/api/x', { method: 'POST', body: '{}' });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].init.body, '{}');
    assert.equal(calls[0].init.headers, undefined);
});

test('URL 解析阶段异常也不阻断请求（外层 catch 兜底）', async () => {
    const { calls } = installFakeHost();
    const mod = await freshModule();
    mod.installCompliancePatch();

    const evilInput = { get url() { throw new Error('url boom'); }, method: 'POST' };
    await window.fetch(evilInput, { method: 'POST' });
    assert.equal(calls.length, 1);
});

test('非 /api/ 路径与 PUT/PATCH/DELETE 之外的方法判定：PUT 补头、GET 不补', async () => {
    const { calls } = installFakeHost();
    const mod = await freshModule();
    mod.installCompliancePatch();

    await window.fetch('/api/things/1', { method: 'PUT' });
    assert.equal(getHeader(calls[0].init.headers, 'x-csrf-token'), TOKEN);

    const proxyInit = { method: 'POST' };
    await window.fetch('/proxy/https://example.com/x', proxyInit);
    assert.equal(calls[1].init, proxyInit, '/proxy/ 不在本补丁范围，必须原样透传');
    assert.equal(getHeader(calls[1].init.headers, 'x-csrf-token'), undefined);

    const headInit = { method: 'HEAD' };
    await window.fetch('/api/things/1', headInit);
    assert.equal(calls[2].init, headInit, 'HEAD 与 csrf-sync 默认 ignoredMethods 一致，不补头');
    assert.equal(getHeader(calls[2].init.headers, 'x-csrf-token'), undefined);
});
