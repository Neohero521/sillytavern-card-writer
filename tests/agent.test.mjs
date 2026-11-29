import assert from 'node:assert/strict';
import { parseOps, validateOp } from '../src/ops.js';
import { parseStepAssertions, snapshot, verifyStep, collectFixDirectives, compactHistory, shouldCompact, sessionReport, sigOf } from '../src/kernel.js';

let pass = 0;
function ok(name, fn) {
  try { fn(); pass += 1; console.log('  ✓ ' + name); }
  catch (err) { console.error('  ✗ ' + name + '\n    ' + (err.stack || err)); process.exitCode = 1; }
}

const sample = `先补三条设定，再改脚本。

::: plan:
1. 补世界观三条
2. 写开场白

::: upsert worldinfo:公寓格局
keys: 公寓, 楼房, 房间
content: |
  三层旧公寓，走廊尽头有一扇永远锁着的门。

::: upsert script:状态栏
content: |
  const root = document.createElement('div');
  root.textContent = 'ok';

::: replace script:状态栏
_version: 2
find: |
  root.textContent = 'ok';
content: |
  root.textContent = 'ready';

::: ask:想要哪种基调？
_options: 冷硬|温柔

### 完成`;

console.log('\n[ops]');
const ops = parseOps(sample);
ok('解析出 5 个操作块', () => assert.equal(ops.length, 5));
ok('plan 无名字且读到两步', () => {
  assert.equal(ops[0].kind, 'plan');
  assert.ok(ops[0].body.join('\n').includes('补世界观三条'));
  assert.ok(ops[0].body.join('\n').includes('写开场白'));
});
ok('世界书 keys 原样保留（执行层再拆）', () => assert.equal(ops[1].fields.keys, '公寓, 楼房, 房间'));
ok('脚本多行正文保留', () => assert.ok(ops[2].fields.content.includes("document.createElement('div')")));
ok('replace 的 find 与 content 分离', () => {
  assert.equal(ops[3].action, 'replace');
  assert.match(ops[3].fields.find, /root\.textContent = 'ok';/);
  assert.match(ops[3].fields.content, /'ready'/);
});
ok('ask 解析 options（执行层再拆）', () => assert.equal(ops[4].fields._options, '冷硬|温柔'));
ok('replace 缺少定位会被拒', () => {
  const bad = parseOps('::: replace script:x\n_version: 1\ncontent: |\n  a')[0];
  assert.equal(validateOp(bad).ok, false);
});

console.log('\n[assertions]');
ok('数量断言：生成 3 条', () => {
  const a = parseStepAssertions('补全世界观，生成3条设定');
  assert.equal(a.find((x) => x.type === 'count').min, 3);
});
ok('名单断言：书括号', () => {
  const a = parseStepAssertions('新增【公寓格局、白娅、林月】三条');
  const names = a.find((x) => x.type === 'names');
  assert.deepEqual(names.list, ['公寓格局', '白娅', '林月']);
});
ok('字段断言：name 改成 X', () => {
  const a = parseStepAssertions('把 name 改成「白娅」');
  assert.equal(a.find((x) => x.type === 'field').expect, '白娅');
});

console.log('\n[gate]');
function snap(entries, scripts, rx, fields) {
  return {
    entries: Object.fromEntries(Object.entries(entries || {}).map(([k, v]) => [k, { sig: sigOf(v), content: v, name: k, keys: [] }])),
    entryCount: Object.keys(entries || {}).length,
    scripts: (scripts || []).map(([n, c]) => ({ name: n, sig: sigOf(c), content: c })),
    scriptSig: (scripts || []).map(([n, c]) => n + ':' + sigOf(c)).join(','),
    regexes: [],
    rxSig: '',
    fields: fields || { first_mes: sigOf('') },
  };
}
const before = snap({}, [], [], { first_mes: sigOf('') });

ok('生成 3 条但只写 2 条 → 不通过', () => {
  const after = snap({ A: '甲'.repeat(120), B: '乙'.repeat(120) }, [], [], before.fields);
  const v = verifyStep({ step: '生成3条设定', before, after, execLines: [] });
  assert.equal(v.pass, false);
  assert.ok(v.missing.some((m) => /实际新增 2 条/.test(m)));
});
ok('生成 2 条且不含占位 → 通过', () => {
  const after = snap({ A: '甲'.repeat(120), B: '乙'.repeat(120) }, [], [], before.fields);
  const v = verifyStep({ step: '补两条设定', before, after, execLines: [] });
  assert.equal(v.pass, true, JSON.stringify(v.missing));
});
ok('占位符 → 不通过', () => {
  const after = snap({ A: 'TODO 待补充'.repeat(20) }, [], [], before.fields);
  const v = verifyStep({ step: '补一条设定', before, after, execLines: [] });
  assert.equal(v.pass, false);
  assert.ok(v.missing.some((m) => /占位/.test(m)));
});
ok('开场白未变 → 不通过', () => {
  const after = snap({}, [], [], { first_mes: sigOf('') });
  const v = verifyStep({ step: '写开场白', before, after, execLines: [] });
  assert.equal(v.pass, false);
  assert.ok(v.missing.some((m) => /first_mes/.test(m)));
});
ok('脚本语法错误 → 不通过', () => {
  const after = snap({}, [['s', 'const a = 1;']], [], before.fields);
  const v = verifyStep({ step: '修改脚本逻辑', before, after, execLines: ['❌ 脚本「s」语法没过（x）'] });
  assert.equal(v.pass, false);
});

console.log('\n[fix]');
ok('失败按类型分派', () => {
  const d = collectFixDirectives(['❌ 脚本「x」语法没过（Unexpected token）', '定位未命中：找不到', '条目含占位符 TODO']);
  assert.equal(d.length, 3);
  assert.match(d[0], /语法/);
  assert.match(d[1], /定位/);
  assert.match(d[2], /占位/);
});

console.log('\n[compaction]');
ok('超阈值触发压缩，保留最近消息', () => {
  const history = [];
  for (let i = 0; i < 20; i += 1) history.push({ role: i % 2 ? 'assistant' : 'user', content: '第' + i + '条 ' + '内容'.repeat(1200) });
  const session = { history, goal: { objective: '写完整卡', status: 'active' }, plan: [{ text: '第一步', status: 'pending' }], todos: [] };
  assert.equal(shouldCompact(history, { chars: 24000, keep: 8 }), true);
  const view = compactHistory(session, { chars: 24000, keep: 8 });
  assert.ok(view.length <= 9);
  assert.match(view[0].content, /压缩检查点/);
  assert.equal(view[view.length - 1].content, history[history.length - 1].content);
});
ok('短会话不压缩', () => {
  const history = [{ role: 'user', content: '短' }];
  assert.equal(compactHistory({ history }, { chars: 100, keep: 8 }).length, 1);
});

console.log('\n[report]');
ok('复盘包含逐轮与计划', () => {
  const md = sessionReport({ draft: { name: '白娅' }, history: [{}], plan: [{ text: '写开场白', status: 'done', verify: { missing: [] } }], turnUsage: [{ round: 1, promptTokens: 900, ops: 2, failures: 0, ms: 1200 }] });
  assert.match(md, /白娅/);
  assert.match(md, /提示 900 tok/);
  assert.match(md, /写开场白/);
});

console.log('\n全部通过：' + pass + ' 项');
