import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><body></body>', { url: 'http://localhost/' });
global.window = dom.window;
global.document = dom.window.document;
global.localStorage = dom.window.localStorage;
global.requestAnimationFrame = (fn) => setTimeout(fn, 0);

const books = { '测试书': { entries: { 0: { comment: '旧条目', content: 'alpha\nbeta', key: ['旧'] } } } };

global.fetch = async (url, opts) => {
  const body = JSON.parse(opts.body || '{}');
  if (url === '/api/worldinfo/get') {
    return { ok: true, status: 200, text: async () => JSON.stringify({ entries: (books[body.name] || { entries: {} }).entries }) };
  }
  if (url === '/api/worldinfo/edit') {
    books[body.name] = { entries: body.data.entries };
    return { ok: true, status: 200, text: async () => 'OK' };
  }
  return { ok: false, status: 404, text: async () => 'not found: ' + url };
};

const { parseOps } = await import('../src/ops.js');
const { executeOps } = await import('../src/agent.js');

function makeState() {
  return {
    draft: { name: '测试', world: '测试书' },
    scripts: [{ name: 's', content: 'const a = 1;\nconst b = 2;\nconst c = 3;' }, { name: 't', content: 'const x = 1;' }],
    regexes: [],
    
    settings: { scriptScope: 'character', regexScope: 'character', readBudget: 2000 },
    session: { history: [], plan: [], todos: [], observed: {}, versions: { 'script|s': 1 }, opCounts: {}, bookName: '测试书' },
  };
}

function run(state, text) {
  return executeOps(parseOps(text), { state });
}

let pass = 0;
function ok(name, fn) {
  try { fn(); pass += 1; console.log('  ✓ ' + name); }
  catch (e) { console.error('  ✗ ' + name + '\n   ' + (e.stack || e)); process.exitCode = 1; }
}

console.log('\n[先读后改]');
const state = makeState();
const r1 = await run(state, '::: read script:s\n_lines: 1-3');
ok('read 回显行号与版本戳', () => {
  const msg = r1.lines.join('\n');
  if (!msg.includes('1| const a = 1;')) throw new Error(msg);
  if (!msg.includes('_version: 1')) throw new Error(msg);
  if (!/_stamp: \d+@/.test(msg)) throw new Error(msg);
});

const r2 = await run(state, '::: replace script:s\n_version: 1\nfind: const b = 2;\ncontent: |\n  const b = 22;');
ok('find 片段定位并替换', () => {
  const msg = r2.lines.join('\n');
  if (!msg.includes('原文片段定位')) throw new Error(msg);
  if (!state.scripts[0].content.includes('const b = 22;')) throw new Error(state.scripts[0].content);
  if (state.scripts[0].content.includes('const b = 2;\n')) throw new Error(state.scripts[0].content);
});

const r3 = await run(state, '::: replace script:s\n_version: 1\nfind: const a = 1;\ncontent: |\n  const a = 11;');
ok('同版本再次改会报冲突', () => {
  const msg = r3.lines.join('\n');
  if (!msg.includes('版本冲突')) throw new Error(msg);
});

const r4 = await run(state, '::: replace script:t\n_version: 1\nfind: x\ncontent: |\n  y');
ok('没 read 直接改会被拒绝', () => {
  if (!r4.lines.join('\n').includes('先读才能改')) throw new Error(r4.lines.join('\n'));
});

console.log('\n[世界书]');
const r5 = await run(state, '::: upsert worldinfo:新条目\nkeys: 甲, 乙\ncontent: |\n  gamma\ndelta');
ok('世界书条目写入', () => {
  const entry = Object.values(books['测试书'].entries).find((e) => e.comment === '新条目');
  if (!entry || !entry.content.includes('gamma')) throw new Error('没写进去');
});

const r6 = await run(state, '::: read worldinfo:新条目');
ok('世界书 read 带版本', () => {
  if (!r6.lines.join('\n').includes('_version: 1')) throw new Error(r6.lines.join('\n'));
});

const r7 = await run(state, '::: replace worldinfo:新条目\n_version: 1\nfind: delta\ncontent: |\n  DELTA');
ok('世界书片段替换', () => {
  const entry = Object.values(books['测试书'].entries).find((e) => e.comment === '新条目');
  if (!entry.content.includes('DELTA')) throw new Error(entry.content);
});

console.log('\n[括号体检]');
const r8 = await run(state, '::: upsert script:坏脚本\ncontent: |\n  const a = {');
ok('语法错误回传括号净差', () => {
  const msg = r8.lines.join('\n');
  if (!msg.includes('语法没过')) throw new Error(msg);
  if (!msg.includes('{} 净差 +1')) throw new Error(msg);
});

console.log('\n[计划]');
const r9 = await run(state, '::: plan:\n1. 写开场白\n2. 补设定');
ok('计划入库并定位当前步', () => {
  if (state.session.plan.length !== 2) throw new Error('计划条数不对');
  if (state.session.plan[0].text !== '写开场白') throw new Error(JSON.stringify(state.session.plan));
  if (state.session.planCursor !== 0) throw new Error(String(state.session.planCursor));
});

const r10 = await run(state, '::: todo:写开场白\n_status: doing');
ok('待办 doing 唯一', () => {
  const doing = state.session.todos.filter((t) => t.status === 'doing');
  if (doing.length !== 1) throw new Error('doing 不唯一');
});

console.log('\n全部通过：' + pass + ' 项');
