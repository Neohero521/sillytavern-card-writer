/**
 * src/patch/compliance.js 的宿主边界行为测试
 *
 * 为什么单独测：真机 1.19.1 的 /csrf-token 在本机配置下返回 'disabled'（服务端 session 未启用），
 * 真机上「补头」分支不会被触发，只能靠单测覆盖。这里用假的 window/document 复刻宿主形状，
 * 断言 6 条硬约束，任何一条破了都说明适配宿主规范的补丁层越界或失效。
 */
import test from 'node:test';
import assert from 'node:assert/strict';

const TOKEN = 'tok_abc123';

function installFakeHost({ token = TOKEN, exposeGlobalGetter = true } = {}) {
    const calls = [];
    const fakeWindow = {
        fetch: function hostFetch(input, init) {
            calls.push({ input, init });
            return Promise.resolve({ ok: true });
        },
        addEventListener() {},
        __cwV329: { cleanup() { calls.push({ cleanup: true }); } },
    };
    if (exposeGlobalGetter) fakeWindow.getRequestHeaders = ({ omitContentType = false } = {}) => {
        const h = { 'Content-Type': 'application/json', 'X-CSRF-Token': token };
        if (omitContentType) delete h['Content-Type'];
        return h;
    };
    globalThis.window = fakeWindow;
    globalThis.document = { querySelector: () => null };
    return { calls, fakeWindow };
}

async function freshModule() {
    // 每次用 query 串制造新模块实例，避免 window.__cwComplianceInstalled 之类的模块外状态串味
    const mod = await import('../src/patch/compliance.js?t=' + Math.random());
    return mod;
}

test('非 GET 的 /api/ 请求会自动补宿主 CSRF 头', async () => {
    const { calls } = installFakeHost();
    const mod = await freshModule();
    mod.installCompliancePatch();
    await window.fetch('/api/characters/create', { method: 'POST', body: '{}' });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].init.headers['X-CSRF-Token'], TOKEN);
});

test('调用方自带 token 时绝不覆盖', async () => {
    const { calls } = installFakeHost();
    const mod = await freshModule();
    mod.installCompliancePatch();
    await window.fetch('/api/x', { method: 'POST', headers: { 'X-CSRF-Token': 'mine', 'X-Extra': '1' } });
    assert.equal(calls[0].init.headers['X-CSRF-Token'], 'mine');
    assert.equal(calls[0].init.headers['X-Extra'], '1', '其它头必须原样保留');
});

test('GET 与请求体一律不碰', async () => {
    const { calls } = installFakeHost();
    const mod = await freshModule();
    mod.installCompliancePatch();
    await window.fetch('/api/characters/all');
    assert.equal(calls[0].init, undefined, 'GET 不带 init 时要保持 getter 语义');
    const body = JSON.stringify({ a: 1 });
    await window.fetch('/api/y', { method: 'POST', body });
    assert.equal(calls[1].init.body, body, '请求体必须逐字不变');
});

test('宿主 token 为 disabled 时跳过补头（与宿主行为一致）', async () => {
    const { calls } = installFakeHost({ token: 'disabled' });
    const mod = await freshModule();
    mod.installCompliancePatch();
    await window.fetch('/api/z', { method: 'POST' });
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
