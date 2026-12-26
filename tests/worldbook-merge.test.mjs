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
 * 3.2.3 追加（条目级并发，见 audit2/work-fix/A323.md）：
 *   ① 两个窗口并发改不同条目 → 两条新值都保留（旧实现后写整份覆盖会丢先写的一条）；
 *   ② 同一条目两侧都改 → 抛 WB_ENTRY_CONFLICT，错误点名 uid+条目名+期望/磁盘指纹前 8 位，不静默覆盖；
 *   ③ 磁盘外部删除/新增 → 未改的被删条目不复活、外部新增保留；本地改 vs 磁盘删仍算冲突；
 *   ④ 指纹一致（键顺序无关）零冲突快路径：不重试、不发 /edit；
 *   ⑤ 持续冲突最多重试 3 次（首次+3 次重试，共 4 轮 get）后抛错，不无限重试；
 *   另含顶层 bookMeta/version 保留，以及生产链路 updateWorldbookWith 的同进程交错快照传递。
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

/* ============================ 3.2.3 条目级并发 ============================ */

/** 带 uid1/uid2 与 bookMeta/version 的富顶层种子（3.2.3 顶层字段保留验收） */
function seedRichBook(name, extra = {}) {
  disk.set(name, {
    name,
    extensions: { custom: 'keep-me', nested: { a: 1, b: [1, 2] } },
    originalData: { uid: 9001, note: 'audit-b2' },
    bookMeta: { version: '3.2.3', keep: true },
    version: '3.2.3',
    entries: {
      1: {
        uid: 1, key: ['k1'], comment: '条1-冲突名', content: 'old1',
        disable: false, position: 0, depth: 4, role: 0, order: 100, extensions: {},
      },
      2: {
        uid: 2, key: ['k2'], comment: '条2-冲突名', content: 'old2',
        disable: false, position: 1, depth: 4, role: 0, order: 100, extensions: {},
      },
    },
    ...extra,
  });
}

/**
 * 加载一个独立模块实例（query 区分），模拟另一个浏览器窗口/标签页：
 * 每个实例拥有独立的 wbBaselines / 串行队列，等价于两个 JS realm。
 */
async function loadWindow(tag) {
  return await import('../src/compat/tavern-helper.js?wbwin=' + encodeURIComponent(tag));
}

function waitFor(predicate, timeoutMs = 1000, intervalMs = 5) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const tick = () => {
      let ok = false;
      try { ok = predicate(); } catch (_) { ok = false; }
      if (ok) return resolve();
      if (Date.now() - start > timeoutMs) return reject(new Error('waitFor 超时'));
      setTimeout(tick, intervalMs);
    };
    tick();
  });
}

test('3.2.3 ① 两个窗口并发改不同条目：两条新值都保留（旧实现后写整份覆盖会丢先写条）', async () => {
  const book = 'C323-不同条目并发';
  seedRichBook(book);
  const winA = await loadWindow('win-A');
  const winB = await loadWindow('win-B');

  // 两个窗口各自先读，建立自己的「已读指纹基线」
  const snapA = await winA.readBook(book);
  const snapB = await winB.readBook(book);

  // A 改条 1 并先落盘
  const entriesA = structuredClone(snapA.entries);
  entriesA['1'].content = 'A-条1新值';
  const rA = await winA.writeBook(book, { entries: entriesA });
  assert.equal(rA.ok, true);

  // B 拿着旧快照改条 2（其内存里条 1 仍是 old1，模拟未刷新）
  const entriesB = structuredClone(snapB.entries);
  entriesB['2'].content = 'B-条2新值';
  const rB = await winB.writeBook(book, { entries: entriesB });
  assert.equal(rB.ok, true);

  // 磁盘两条都必须是各自的新值
  const finalDisk = disk.get(book);
  assert.equal(finalDisk.entries['1'].content, 'A-条1新值', 'A 改的条1不能被 B 的旧快照覆盖');
  assert.equal(finalDisk.entries['2'].content, 'B-条2新值', 'B 改的条2正常写入');

  // B 实际发出的 /edit 请求体里，未改的条1必须已刷新为磁盘最新值（A 的值）
  const edits = editCalls(book);
  const bEdit = edits[edits.length - 1];
  assert.equal(bEdit.body.data.entries['1'].content, 'A-条1新值');
  assert.equal(bEdit.body.data.entries['2'].content, 'B-条2新值');

  // 顶层字段一个都不能掉（含 3.2.3 新增点名的 bookMeta/version）
  assert.equal(bEdit.body.data.name, book);
  assert.deepEqual(bEdit.body.data.extensions, { custom: 'keep-me', nested: { a: 1, b: [1, 2] } });
  assert.deepEqual(bEdit.body.data.originalData, { uid: 9001, note: 'audit-b2' });
  assert.deepEqual(bEdit.body.data.bookMeta, { version: '3.2.3', keep: true });
  assert.equal(bEdit.body.data.version, '3.2.3');
  assert.deepEqual(finalDisk.bookMeta, { version: '3.2.3', keep: true });
  assert.equal(finalDisk.version, '3.2.3');
});

test('3.2.3 ② 同一条目两侧都改：抛 WB_ENTRY_CONFLICT 且点名条目名/uid/指纹，绝不静默覆盖', async () => {
  const book = 'C323-同条冲突';
  seedRichBook(book);
  const winA = await loadWindow('conf-A');
  const winB = await loadWindow('conf-B');

  const snapA = await winA.readBook(book);
  const snapB = await winB.readBook(book);

  const entriesA = structuredClone(snapA.entries);
  entriesA['1'].content = 'A-覆盖值';
  await winA.writeBook(book, { entries: entriesA });

  const editsBeforeB = editCalls(book).length;
  const getsBeforeB = getCalls(book).length;

  const entriesB = structuredClone(snapB.entries);
  entriesB['1'].content = 'B-覆盖值';

  await assert.rejects(
    () => winB.writeBook(book, { entries: entriesB }),
    (err) => {
      assert.equal(err.code, 'WB_ENTRY_CONFLICT');
      assert.match(err.message, /条1-冲突名/, '错误信息必须含条目名/comment');
      assert.match(err.message, /uid=1/, '错误信息必须含 uid');
      assert.match(err.message, /期望指纹/, '必须标注期望指纹');
      assert.match(err.message, /磁盘指纹/, '必须标注磁盘指纹');
      const hashes = err.message.match(/[0-9a-f]{8}/g) || [];
      assert.ok(hashes.length >= 3, '应至少给出基线/本地/磁盘三个 8 位指纹，实际：' + err.message);
      assert.ok(err.conflicts[0].diskFp && /^[0-9a-f]{8}$/.test(err.conflicts[0].diskFp));
      assert.equal(err.conflicts[0].name, '条1-冲突名');
      assert.equal(err.conflicts[0].uid, '1');
      return true;
    },
  );

  // 冲突的写者一次 /edit 都不能发（绝不静默覆盖）
  assert.equal(editCalls(book).length, editsBeforeB, '冲突尝试不得落盘');
  // 磁盘保持先写入者 A 的值
  assert.equal(disk.get(book).entries['1'].content, 'A-覆盖值');
  // 重试上限：首次 + 3 次重试，每轮 base/fresh 两次 get，共 8 次
  assert.equal(getCalls(book).length - getsBeforeB, 8);
});

test('3.2.3 ③ 磁盘外部删除/新增：未改的被删条目不复活、外部新增保留；本地改 vs 磁盘删报冲突', async () => {
  const book = 'C323-删增并存';
  seedRichBook(book);
  const win = await loadWindow('deladd-1');
  const snap = await win.readBook(book);

  // 外部写者在本窗口读取后：删除 uid2、新增 uid3
  const external = disk.get(book);
  delete external.entries['2'];
  external.entries['3'] = {
    uid: 3, key: ['k3'], comment: '外部新增条', content: 'external-3',
    disable: false, position: 2, depth: 4, role: 0, order: 100, extensions: {},
  };
  disk.set(book, external);

  // 本窗口只改 uid1；uid2 保持快照旧值（本地未改）
  const entries = structuredClone(snap.entries);
  entries['1'].content = 'local-1-new';
  const result = await win.writeBook(book, { entries });
  assert.equal(result.ok, true);

  const finalDisk = disk.get(book);
  assert.equal(finalDisk.entries['1'].content, 'local-1-new', '本地改动正常写入');
  assert.equal(finalDisk.entries['2'], undefined, '磁盘已删且本地未改：不得用旧快照复活 uid2');
  assert.equal(finalDisk.entries['3'].content, 'external-3', '外部新增 uid3 必须保留');
  assert.deepEqual(finalDisk.bookMeta, { version: '3.2.3', keep: true });

  // 本地修改 uid2、磁盘同时删除 uid2 → 改 vs 删冲突，不得复活也不得覆盖
  const book2 = 'C323-改删冲突';
  seedRichBook(book2);
  const win2 = await loadWindow('deladd-2');
  const snap2 = await win2.readBook(book2);
  delete disk.get(book2).entries['2'];
  const entries2 = structuredClone(snap2.entries);
  entries2['2'].content = 'local-edit-deleted';

  await assert.rejects(
    () => win2.writeBook(book2, { entries: entries2 }),
    (err) => {
      assert.equal(err.code, 'WB_ENTRY_CONFLICT');
      assert.match(err.message, /条2-冲突名/);
      assert.match(err.message, /uid=2/);
      return true;
    },
  );
  assert.equal(disk.get(book2).entries['2'], undefined, '冲突中止后不得把已删条目写回');
});

test('3.2.3 ④ 指纹一致（键顺序打乱）零冲突快路径：attempts=1、skipped、不发 /edit、不重试', async () => {
  const book = 'C323-零冲突快路径';
  seedRichBook(book);
  const win = await loadWindow('fastpath-1');
  const snap = await win.readBook(book);

  // 语义完全相同，仅把条目对象与顶层对象的键插入顺序全部反转，验证指纹字段顺序无关
  const reorderedEntries = {};
  for (const uid of Object.keys(snap.entries).reverse()) {
    const entry = snap.entries[uid];
    const reversed = {};
    for (const key of Object.keys(entry).reverse()) reversed[key] = entry[key];
    reorderedEntries[uid] = reversed;
  }

  const editsBefore = editCalls(book).length;
  const getsBefore = getCalls(book).length;
  const result = await win.writeBook(book, { entries: reorderedEntries });

  assert.equal(result.ok, true);
  assert.equal(result.skipped, true, '内容指纹一致应走跳过写入的快路径');
  assert.equal(result.attempts, 1, '零冲突不得重试');
  assert.equal(editCalls(book).length, editsBefore, '指纹一致不得发 /edit');
  assert.equal(getCalls(book).length - getsBefore, 2, '仅 base+fresh 两次读盘');
  // 磁盘原样未动
  assert.equal(disk.get(book).entries['1'].content, 'old1');
});

test('3.2.3 ⑤ 连续冲突最多重试 3 次（共 4 轮）后抛错：不无限重试、不覆盖磁盘', async () => {
  const book = 'C323-重试上限';
  seedRichBook(book);
  const win = await loadWindow('retrycap-1');
  const snap = await win.readBook(book);

  // 外部先改 uid1，且之后磁盘一直保持该值（每轮重读都与基线不一致 → 持续冲突）
  disk.get(book).entries['1'].content = 'external-persistent';

  const entries = structuredClone(snap.entries);
  entries['1'].content = 'local-persistent';

  const editsBefore = editCalls(book).length;
  const getsBefore = getCalls(book).length;
  const startedAt = Date.now();

  await assert.rejects(
    () => win.writeBook(book, { entries }),
    (err) => {
      assert.equal(err.code, 'WB_ENTRY_CONFLICT');
      assert.match(err.message, /条1-冲突名/);
      assert.match(err.message, /已重试 3 次/);
      assert.match(err.message, /最多 3 次重试/);
      return true;
    },
  );

  const elapsedMs = Date.now() - startedAt;
  assert.equal(editCalls(book).length, editsBefore, '任何冲突轮次都不得落盘');
  // 首次尝试 + 3 次重试 = 4 轮，每轮 base/fresh 两次 /get
  assert.equal(getCalls(book).length - getsBefore, 8);
  assert.ok(elapsedMs < 5000, '退避等待应很短，实际 ' + elapsedMs + 'ms');
  assert.equal(disk.get(book).entries['1'].content, 'external-persistent', '磁盘保持外部值，未被本地覆盖');
});

test('3.2.3 ⑥ 生产链路 updateWorldbookWith：同进程两流程交错，各自按 readBook 快照合并（WeakMap 传递）', async () => {
  const book = 'C323-生产链路交错';
  seedRichBook(book);
  const helper = await import('../src/compat/tavern-helper.js?prodflow=1');
  helper.installCompat();

  let releaseA;
  let releaseB;
  const gateA = new Promise((resolve) => { releaseA = resolve; });
  const gateB = new Promise((resolve) => { releaseB = resolve; });

  // 两个 updateWorldbookWith 流程：各自先 readBook，再在 updater 内挂起，模拟并发编辑
  const pA = window.updateWorldbookWith(book, async (entries) => {
    await gateA;
    return entries.map((e) => (e.uid === 1 ? { ...e, content: 'A-prod-条1' } : e));
  });
  const pB = window.updateWorldbookWith(book, async (entries) => {
    await gateB;
    return entries.map((e) => (e.uid === 2 ? { ...e, content: 'B-prod-条2' } : e));
  });

  // 等两次初始 readBook 都发起
  await waitFor(() => getCalls(book).length >= 2);

  releaseA();
  await pA; // A 完整落盘后再放 B，B 仍持有自己的旧快照
  releaseB();
  await pB;

  const finalDisk = disk.get(book);
  assert.equal(finalDisk.entries['1'].content, 'A-prod-条1');
  assert.equal(finalDisk.entries['2'].content, 'B-prod-条2');
  assert.deepEqual(finalDisk.bookMeta, { version: '3.2.3', keep: true });
});
