/**
 * tests/worldbook-merge.test.mjs —— B2 世界书整份覆盖写缺陷回归测试
 *
 * 复刻 SillyTavern 1.19.1 宿主端点语义（源码依据）：
 *   POST /api/worldinfo/get  body {name}
 *     src/endpoints/worldinfo.js:71-79
 *       -> readWorldInfoFile() 读整份 JSON（:17-35）；文件不存在时返回 {entries:{}} 占位（:18）
 *   POST /api/worldinfo/edit body {name, data}
 *     src/endpoints/worldinfo.js:143-158
 *       - data.entries 缺失/非对象 -> 400（:144-146）
 *       - writeFileAtomicSync(path, JSON.stringify(request.body.data, null, 4))（:154）
 *         即 data 被【整份】落盘：请求只发 {entries} 会把顶层 name/extensions 等全部抹掉
 *         （审计 B2，audit2 实测 uid 9001 顶层字段丢失）。
 *
 * 运行：node --test tests/worldbook-merge.test.mjs
 *   或：node tests/worldbook-merge.test.mjs
 *
 * 注意：本测试只依赖 node 内置能力（node:test / node:assert / 全局 fetch / Response），
 * 不安装新包、不访问网络。
 */

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

// tavern-helper.js 在函数内才访问 window，这里把 window 指向 globalThis 即可在 node 中导入
if (!globalThis.window) globalThis.window = globalThis;

const { writeBook, readBook } = await import('../src/compat/tavern-helper.js');

/** @type {Map<string, any>} 模拟服务端磁盘：书名 -> 整份 worldinfo JSON */
let disk;
/** @type {Array<{seq:number, url:string, body:any}>} */
let calls;
let seq;
/** 每个书名的 get 次数（用于注入外部并发修改） */
let getCounts;
/** 可选钩子：每次 /get 处理前调用，可改 disk 模拟其他标签页写入 */
let onGet;

function jsonResponse(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function installFakeFetch() {
  disk = new Map();
  calls = [];
  seq = 0;
  getCounts = new Map();
  onGet = null;

  globalThis.fetch = async (url, options = {}) => {
    const u = String(url);
    const body = options.body ? JSON.parse(options.body) : {};
    calls.push({ seq: seq++, url: u, body });

    // 让出事件循环，放大「读-改-写」交错窗口（旧实现下两个并发写会互相覆盖）
    await new Promise((r) => setTimeout(r, 0));

    if (u.endsWith('/api/worldinfo/get')) {
      const name = body.name;
      getCounts.set(name, (getCounts.get(name) || 0) + 1);
      if (typeof onGet === 'function') onGet(name, getCounts.get(name));
      const stored = disk.get(name);
      // 宿主：文件不存在返回 {entries:{}}（worldinfo.js:18）
      return jsonResponse(stored ? structuredClone(stored) : { entries: {} });
    }

    if (u.endsWith('/api/worldinfo/edit')) {
      const { name, data } = body;
      // 宿主 worldinfo.js:144-146
      if (!data || typeof data !== 'object' || !data.entries || typeof data.entries !== 'object') {
        return jsonResponse({ error: 'Invalid request: entries must be an object' }, 400);
      }
      // 宿主 worldinfo.js:154：整份 data 原子落盘
      disk.set(name, structuredClone(data));
      return jsonResponse({ ok: true });
    }

    return jsonResponse({ error: 'not found: ' + u }, 404);
  };
}

beforeEach(() => {
  installFakeFetch();
});

function editCalls(bookName) {
  return calls.filter((c) => c.url.endsWith('/api/worldinfo/edit') && c.body.name === bookName);
}
function getCalls(bookName) {
  return calls.filter((c) => c.url.endsWith('/api/worldinfo/get') && c.body.name === bookName);
}

function seedBook(name, extra = {}) {
  disk.set(name, {
    name,
    extensions: {
      custom: 'keep-me',
      nested: { a: 1, b: [1, 2] },
    },
    originalData: { uid: 9001, note: 'audit-b2' },
    entries: {
      0: { uid: 0, key: ['old'], content: 'old-content', disable: false },
    },
    ...extra,
  });
}

test('B2 回归：两次并发写都保留顶层 name/extensions/originalData（旧实现会整份抹掉）', async () => {
  const book = '并发覆盖书';
  seedBook(book);

  // 两个保存流程同时发起，entries 是各自完整期望集合（调用方已做条目级合并/删除）
  const p1 = writeBook(book, {
    entries: { 1: { uid: 1, key: ['k1'], content: 'c1', disable: false } },
  });
  const p2 = writeBook(book, {
    entries: { 2: { uid: 2, key: ['k2'], content: 'c2', disable: false } },
  });
  const [r1, r2] = await Promise.all([p1, p2]);

  assert.equal(r1.ok, true);
  assert.equal(r2.ok, true);

  // 1) 每次 /edit 请求体的 data 都必须带全量顶层字段（B2 的直接回归断言）
  const edits = editCalls(book);
  assert.equal(edits.length, 2, '两次写应产生两次 edit');
  for (const edit of edits) {
    assert.equal(edit.body.data.name, book, 'edit.data.name 不能丢');
    assert.deepEqual(edit.body.data.extensions, {
      custom: 'keep-me',
      nested: { a: 1, b: [1, 2] },
    }, 'edit.data.extensions 必须原样带回');
    assert.deepEqual(edit.body.data.originalData, { uid: 9001, note: 'audit-b2' },
      '未知顶层字段 originalData 也不能丢（整份落盘语义）');
    assert.ok(edit.body.data.entries && typeof edit.body.data.entries === 'object');
  }

  // 2) 最终磁盘文件顶层字段完好（audit2 实测 uid 9001 场景）
  const finalDisk = disk.get(book);
  assert.equal(finalDisk.name, book);
  assert.deepEqual(finalDisk.extensions, {
    custom: 'keep-me',
    nested: { a: 1, b: [1, 2] },
  });
  assert.deepEqual(finalDisk.originalData, { uid: 9001, note: 'audit-b2' });

  // 3) 进程内按书名串行：第二次写的第一次 get 必须发生在第一次写的 edit 之后，
  //    即不存在 A 读→B 读→A 写→B 写 的交错（队列保证读-改-写原子）
  const all = calls.filter((c) => c.body.name === book);
  const firstEditSeq = edits[0].seq;
  const secondWriteFirstGet = getCalls(book)[2]; // 第一次写消耗 get#1(base) get#2(fresh)
  assert.ok(secondWriteFirstGet, '应有 4 次 get（两次写各 base+fresh）');
  assert.ok(
    secondWriteFirstGet.seq > firstEditSeq,
    '第二次写的读必须在第一次写落盘之后（串行队列）',
  );
  // 顺序严格为 get,get,edit,get,get,edit
  const kinds = all.map((c) => (c.url.endsWith('/get') ? 'get' : 'edit'));
  assert.deepEqual(kinds, ['get', 'get', 'edit', 'get', 'get', 'edit']);

  // 4) entries 为完整状态替换语义：最后完成的写决定条目集合（同进程全量 API 的固有语义，
  //    条目级并发合并不在 B2 范围；顶层字段与串行化才是本缺陷的保证）
  const finalUids = Object.keys(finalDisk.entries).sort();
  assert.ok(finalUids.length === 1, '最终应只剩最后一次写的完整 entries');
  assert.ok(['1', '2'].includes(finalUids[0]));
});

test('B2 指纹重试：写前再读发现外部标签页改了顶层字段，重试后保留外部修改且不盲写', async () => {
  const book = '外部并发书';
  seedBook(book, { extensions: { v: 1 } });

  // 第一次写的 base 读取（get#1）之后、fresh 读取（get#2）时，模拟另一个标签页写入
  let mutated = false;
  onGet = (name, count) => {
    if (name === book && count === 2 && !mutated) {
      mutated = true;
      const current = disk.get(name);
      current.extensions = { v: 1, external: 'from-other-tab' };
      current.externalTopLevel = true;
      disk.set(name, current);
    }
  };

  const result = await writeBook(book, {
    entries: { 7: { uid: 7, key: ['k'], content: 'c', disable: false } },
  });

  assert.equal(result.attempts, 2, '应检测到指纹变化并重试一次');
  const edits = editCalls(book);
  assert.equal(edits.length, 1, '冲突尝试不得落盘，重试成功后只写一次');

  const payload = edits[0].body.data;
  // 外部标签页写入的顶层字段必须在重试合并时保留
  assert.equal(payload.extensions.external, 'from-other-tab');
  assert.equal(payload.extensions.v, 1);
  assert.equal(payload.externalTopLevel, true);
  // 我们本次的 entries 正常写入
  assert.ok(payload.entries['7']);
  // 调用顺序：get(base#1) get(fresh#2 冲突) get(base#3) get(fresh#4) edit
  const kinds = calls.filter((c) => c.body.name === book).map((c) => (c.url.endsWith('/get') ? 'get' : 'edit'));
  assert.deepEqual(kinds, ['get', 'get', 'get', 'get', 'edit']);
});

test('B2 新书：/get 返回 {entries:{}} 占位时，写回补齐顶层 name 且 entries 合法', async () => {
  const book = '全新书';
  // 不 seed：磁盘无此文件，fake fetch 返回宿主占位对象 {entries:{}}
  const result = await writeBook(book, {
    entries: { 0: { uid: 0, key: ['a'], content: 'hello', disable: true } },
  });

  assert.equal(result.ok, true);
  const edit = editCalls(book)[0];
  assert.equal(edit.body.name, book, '请求体文件名正确');
  assert.equal(edit.body.data.name, book, 'data 内顶层 name 补齐');
  assert.ok(edit.body.data.entries['0']);
  // _wbToStEntry 语义（tavern-helper.js）：enabled 默认由 !disable 推导，输出 disable=!enabled；
  // 输入 disable:true（禁用）必须原样落为 disable:true，不能被反转。
  assert.equal(edit.body.data.entries['0'].disable, true);
  // 启用条目（disable:false）落盘为 false
  const r2 = await writeBook(book, { entries: { 1: { uid: 1, key: ['b'], content: 'y', disable: false } } });
  assert.equal(r2.ok, true);
  assert.equal(disk.get(book).entries['1'].disable, false);

  const onDisk = disk.get(book);
  assert.equal(onDisk.name, book);
  // 第二次写是完整 entries 集合（uid 1），全量替换后只剩 uid 1（与调用方删除语义一致）
  assert.equal(onDisk.entries['1'].content, 'y');
  assert.equal(onDisk.entries['1'].disable, false);
});

test('B2 不同世界书名的写队列互不阻塞（按名串行而非全局串行）', async () => {
  const a = '书A';
  const b = '书B';
  seedBook(a);
  seedBook(b);

  // 让 A 的第一个 get 挂起，验证 B 不被 A 的队列阻塞
  let releaseA;
  const aGate = new Promise((r) => { releaseA = r; });
  let aGetStarted = false;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    const u = String(url);
    if (u.endsWith('/api/worldinfo/get') && JSON.parse(options.body).name === a && !aGetStarted) {
      aGetStarted = true;
      await aGate;
    }
    return originalFetch(url, options);
  };

  const pA = writeBook(a, { entries: { 1: { uid: 1, key: [], content: 'a' } } });
  await new Promise((r) => setTimeout(r, 20)); // 等 A 进入 get 并挂起
  const pB = writeBook(b, { entries: { 2: { uid: 2, key: [], content: 'b' } } });

  // B 应在 A 未完成时就落盘（不同 key 的队列独立）
  await Promise.race([
    pB,
    new Promise((_, reject) => setTimeout(() => reject(new Error('B 被 A 的队列阻塞')), 1000)),
  ]);
  releaseA();
  await pA;

  assert.equal(disk.get(b).entries['2'].content, 'b');
  assert.equal(disk.get(a).entries['1'].content, 'a');
});

test('readBook 返回整份对象（含顶层字段），供调用方直接使用', async () => {
  const book = '读取书';
  seedBook(book);
  const data = await readBook(book);
  assert.equal(data.name, book);
  assert.deepEqual(data.extensions, { custom: 'keep-me', nested: { a: 1, b: [1, 2] } });
  assert.equal(data.originalData.uid, 9001);
  assert.ok(data.entries['0']);
});
