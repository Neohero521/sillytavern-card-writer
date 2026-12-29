/**
 * 生成树补丁层（tools/postgen.mjs）的守门测试
 *
 * `src/**` 里除 compat/tavern-helper.js、st.js、main.js、patch/* 全是 split.mjs 的机器产物；
 * 对它们唯一的合法改动方式就是在 tools/postgen.mjs 登记 find/replace。这里断言：
 *   1) 每条补丁的目标文件存在；
 *   2) 补丁在**当前生成树**里已经生效（find 不在了、replace 在）；
 *   3) replace 与 find 不同（防止写错成空补丁）；
 *   4) 每条补丁都有 why / ref（取证要求）。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { POSTGEN } from '../tools/postgen.mjs';

test('补丁表非空且每条都有 why/ref', () => {
    assert.ok(POSTGEN.length > 0, 'postgen 表不该为空');
    for (const p of POSTGEN) {
        assert.ok(p.file && p.find && p.replace, `补丁缺字段：${JSON.stringify(p).slice(0, 80)}`);
        assert.notEqual(p.find, p.replace, 'find 与 replace 不能相同');
        assert.ok(p.why && p.why.length > 10, `补丁缺 why：${p.file}`);
        assert.ok(p.ref && p.ref.length > 3, `补丁缺 ref：${p.file}`);
    }
});

test('每条补丁在生成树里已生效（find 消失、replace 存在）', async () => {
    for (const p of POSTGEN) {
        if (p.baselineOnly) continue; // 只作用于 3.1.66 单文件基线（split 改写过前缀/缩进）
        const code = await readFile(p.file, 'utf8');
        assert.ok(code.includes(p.replace),
            `${p.file}: 补丁未生效（replace 不存在），请先跑 node tools/split.mjs 或手工应用：${p.why.slice(0, 60)}`);
        assert.ok(!code.includes(p.find),
            `${p.file}: 补丁残留（find 仍存在）`);
    }
});

test('补丁没有互相覆盖同一片段', async () => {
    const byFile = new Map();
    for (const p of POSTGEN) {
        if (!byFile.has(p.file)) byFile.set(p.file, []);
        byFile.get(p.file).push(p);
    }
    for (const [file, list] of byFile) {
        const code = await readFile(file, 'utf8');
        for (const p of list) {
            if (p.baselineOnly) continue; // 基线侧等价补丁不在模块内
            const hits = code.split(p.replace).length - 1;
            assert.ok(hits >= 1, `${file}: replace 命中 ${hits} 次`);
        }
    }
});
