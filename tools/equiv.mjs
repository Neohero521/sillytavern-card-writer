/* 等价性校验：把「3.1.66 单文件」与「v3.2 模块树」归一化成同一套指纹再比对。
 *
 * 为什么需要它：split.mjs 的语义保持策略是「只给被搬迁的绑定加前缀，其余逐字保留」。
 * verify.mjs 只能看到「未绑定标识符集合」，看不到「绑定被错误改写」——例如把函数内部的
 * 局部 `let used` 误改成 `S.used`，在作用域分析里依然是「有定义」的合法引用，静态检查查不出来。
 * 本脚本补的正是这一类：
 *
 *   ① 前缀白名单：模块里每一处 `S.x` 的 x 必须是 20 个模块级可变状态之一；
 *      每一处 `E.x` 的 x 必须是编辑器会话里真实声明过的字段（436 个）。
 *      任何越界即说明「普通局部变量被误加了前缀」——这是静默语义损坏，必须 0 容忍。
 *   ② 标识符多重集：原文每个 Identifier 在模块树里都必须恰好出现一次（顺序无关，
 *      因为编辑器 312 个 function 声明被前置成「声明相」、模块按字母序装配）。
 *      归一化：`S.x` / `E.x` → `x`；工具生成的骨架名（S/E/defs/run/partNN）不计。
 *   ③ 字面量多重集：字符串/数字/正则字面量逐个比对，确保没有文案或常量被改写。
 *   ④ 注释集合：用 acorn 的 onComment 取注释原文（正则抓取会把字符串里的 /* 误当注释），
 *      折叠空白后按集合比对——只查「有没有丢」，重复不算问题（被搬迁单元的注释块会跟着单元走）。
 *   ⑤ 顶层声明：原文每个顶层 function/const/let/var 名字都必须在模块树里被 export。
 *   ⑥ 控制结构计数：try / catch / finally / return / throw 的 AST 节点数必须与基线相等
 *      （标识符比对看不到「语句形状」，把 finally 生成成 catch 后接裸块时一个标识符都不少）。
 *
 * 用法：node tools/equiv.mjs [基线路径] [--strict]
 *   基线缺省 tools/reference/cardwriter.3.1.66.js，缺失时自动 git show main:src/v329/cardwriter.js
 */
import { readFile, readdir, stat, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import * as acorn from 'acorn';

const ROOT = 'src';
const DEFAULT_SRC = 'tools/reference/cardwriter.3.1.66.js';
const STRICT = process.argv.includes('--strict');
const argPath = process.argv.slice(2).find((a) => !a.startsWith('--'));

// 重构前就存在的独立文件（宿主壳/兼容层/装配入口），不在 3.1.66 单文件之内
const NOT_IN_BASELINE = new Set(['compat/tavern-helper.js', 'st.js', 'main.js']);
// 工具生成的骨架标识符
const SCAFFOLD_NAMES = new Set(['S', 'E', 'defs', 'run']);
const isScaffoldName = (n) => SCAFFOLD_NAMES.has(n) || /^part\d+$/.test(n);

const SKIP_KEYS = new Set(['type', 'start', 'end', 'loc', 'range', 'raw', 'sourceType', 'phase']);

async function loadBaseline() {
  if (argPath) return { src: await readFile(argPath, 'utf8'), from: argPath };
  try {
    return { src: await readFile(DEFAULT_SRC, 'utf8'), from: DEFAULT_SRC };
  } catch (_) {
    const { execSync } = await import('node:child_process');
    let src = null;
    for (const ref of ['origin/main', 'main']) {
      try {
        src = execSync(`git show ${ref}:src/v329/cardwriter.js`, {
          encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'],
        });
        break;
      } catch (_) { /* 试下一个 ref */ }
    }
    if (!src) throw new Error('基线缺失：' + DEFAULT_SRC + ' 不存在，且 git 里也取不到 main:src/v329/cardwriter.js（先 git fetch origin main）');
    await mkdir(path.dirname(DEFAULT_SRC), { recursive: true });
    await writeFile(DEFAULT_SRC, src, 'utf8');
    return { src, from: DEFAULT_SRC + '（来自 git 历史的 main:src/v329/cardwriter.js）' };
  }
}

const isPrefixObj = (n) => n && n.type === 'Identifier' && (n.name === 'S' || n.name === 'E');

/** 归一化采集：一次深度遍历，同时收标识符、字面量，并把 S.x / E.x 还原成 x */
function collect(node, ids, lits, stateRefs) {
  if (!node) return;
  if (Array.isArray(node)) { for (const c of node) collect(c, ids, lits, stateRefs); return; }
  if (typeof node.type !== 'string') return;
  switch (node.type) {
    case 'ImportDeclaration':
    case 'ExportAllDeclaration':
      return;
    case 'ExportNamedDeclaration':
      if (node.source) return;
      if (node.declaration) {
        const d = node.declaration;
        // 编辑器 part 的 `export function defs(E)` / `export async function run(E)` 是工具骨架
        if (d.type === 'FunctionDeclaration' && d.id && (d.id.name === 'defs' || d.id.name === 'run')) {
          collect(d.body.body, ids, lits, stateRefs);
          return;
        }
        collect(d, ids, lits, stateRefs);
      }
      return;
    case 'MemberExpression':
      if (!node.computed && isPrefixObj(node.object) && node.property.type === 'Identifier') {
        // S.x / E.x → x；同时记录「前缀 + 字段名」供白名单校验
        ids.push(node.property.name);
        if (stateRefs) stateRefs.push([node.object.name, node.property.name]);
        return;
      }
      break;
    case 'AssignmentExpression': {
      // `E.fn = function fn(){}`（声明相）等价于原 `function fn(){}`：名字只记一次
      const { left, right } = node;
      if (
        left.type === 'MemberExpression' && !left.computed && isPrefixObj(left.object)
        && left.property.type === 'Identifier'
        && right.type === 'FunctionExpression' && right.id && right.id.name === left.property.name
      ) {
        ids.push(left.property.name);
        if (stateRefs) stateRefs.push([left.object.name, left.property.name]);
        collect(right.params, ids, lits, stateRefs);
        collect(right.body.body, ids, lits, stateRefs);
        return;
      }
      break;
    }
    case 'Identifier':
      ids.push(node.name);
      return;
    case 'Literal':
      // 版本串按 3.x 归一：插件形态把 CW_EXT_VERSION 从 3.1.66 升到 3.2.0 是有意为之
      if (typeof node.value === 'string') lits.push(node.value.replace(/^3\.\d+\.\d+$/, '3.x').replace(/^s:/, '') === '3.x' ? 's:3.x' : 's:' + node.value);
      else if (typeof node.value === 'number') lits.push('n:' + node.value);
      else if (node.regex) lits.push('r:' + node.regex.pattern + '/' + node.regex.flags);
      return;
    default:
      break;
  }
  for (const key of Object.keys(node)) {
    if (SKIP_KEYS.has(key)) continue;
    const v = node[key];
    if (Array.isArray(v)) { for (const c of v) collect(c, ids, lits, stateRefs); }
    else if (v && typeof v.type === 'string') collect(v, ids, lits, stateRefs);
  }
}

const toMultiset = (arr) => {
  const m = new Map();
  for (const k of arr) m.set(k, (m.get(k) || 0) + 1);
  return m;
};

function diffMultiset(a, b, label, limit = 20) {
  const ma = toMultiset(a);
  const mb = toMultiset(b);
  const missing = [];
  const extra = [];
  for (const [k, v] of ma) { const w = mb.get(k) || 0; if (v > w) missing.push([k, v - w]); }
  for (const [k, v] of mb) { const w = ma.get(k) || 0; if (v > w) extra.push([k, v - w]); }
  missing.sort((x, y) => y[1] - x[1]);
  extra.sort((x, y) => y[1] - x[1]);
  const missSum = missing.reduce((s, [, d]) => s + d, 0);
  const extraSum = extra.reduce((s, [, d]) => s + d, 0);
  console.log(`  ${label}: 原文 ${a.length} / 模块 ${b.length}｜原文多 ${missSum}，模块多 ${extraSum}`);
  for (const [k, d] of missing.slice(0, limit)) console.log(`    缺 ${d}× ${JSON.stringify(k.length > 110 ? k.slice(0, 110) + '…' : k)}`);
  for (const [k, d] of extra.slice(0, limit)) console.log(`    多 ${d}× ${JSON.stringify(k.length > 110 ? k.slice(0, 110) + '…' : k)}`);
  return missSum + extraSum;
}

async function collectFiles(dir, acc = []) {
  for (const name of await readdir(dir)) {
    const full = path.join(dir, name);
    const st = await stat(full);
    if (st.isDirectory()) await collectFiles(full, acc);
    else if (name.endsWith('.js')) acc.push(full);
  }
  return acc;
}

// ---------------------------------------------------------------------------
console.log('== 等价性校验 ==');
const baseline = await loadBaseline();
console.log('基线:', baseline.from, `(${baseline.src.split('\n').length} 行)`);

const baseComments = [];
const baseAst = acorn.parse(baseline.src, {
  ecmaVersion: 2022, sourceType: 'script', allowReturnOutsideFunction: true,
  allowHashBang: true, onComment: (block, text) => baseComments.push([block, text]),
});
const baseIds = [];
const baseLits = [];
collect(baseAst, baseIds, baseLits, null);

const files = (await collectFiles(ROOT))
  .filter((f) => !NOT_IN_BASELINE.has(path.relative(ROOT, f).split(path.sep).join('/')))
  .sort();
const modParts = [];
for (const f of files) {
  const code = await readFile(f, 'utf8');
  const comments = [];
  const ast = acorn.parse(code, {
    ecmaVersion: 2022, sourceType: 'module', allowAwaitOutsideFunction: true,
    onComment: (block, text) => comments.push([block, text]),
  });
  modParts.push({ file: f, code, ast, comments });
}
console.log('模块:', files.length, '个文件，', modParts.reduce((s, p) => s + p.code.split('\n').length, 0), '行');

const modIds = [];
const modLits = [];
const modStateRefs = [];
for (const p of modParts) collect(p.ast, modIds, modLits, modStateRefs);

const manifest = JSON.parse(await readFile('tools/module-manifest.json', 'utf8'));
const STATE = new Set(manifest.stateNames);

// E 字段：模块里所有 `E.x = ...` 赋值（声明相与语句相都算）
const eFields = new Set();
for (const p of modParts) {
  (function scan(node) {
    if (!node || typeof node.type !== 'string') return;
    if (node.type === 'AssignmentExpression' && node.left.type === 'MemberExpression'
      && !node.left.computed && node.left.object.type === 'Identifier' && node.left.object.name === 'E'
      && node.left.property.type === 'Identifier') {
      eFields.add(node.left.property.name);
    }
    for (const key of Object.keys(node)) {
      if (SKIP_KEYS.has(key)) continue;
      const v = node[key];
      if (Array.isArray(v)) v.forEach(scan);
      else if (v && typeof v.type === 'string') scan(v);
    }
  })(p.ast);
}

let problems = 0;
let soft = 0;

// ① 前缀白名单
{
  const badS = new Map();
  const badE = new Map();
  for (const [obj, field] of modStateRefs) {
    if (obj === 'S' && !STATE.has(field)) badS.set(field, (badS.get(field) || 0) + 1);
    if (obj === 'E' && !eFields.has(field)) badE.set(field, (badE.get(field) || 0) + 1);
  }
  console.log(`  前缀白名单: S 字段 ${STATE.size} 个（越界 ${badS.size}）／E 字段 ${eFields.size} 个（越界 ${badE.size}）`);
  if (badS.size) console.log('    越界 S.:', [...badS.keys()].slice(0, 15).join(', '));
  if (badE.size) console.log('    越界 E.:', [...badE.keys()].slice(0, 15).join(', '));
  problems += badS.size + badE.size;
}

// ② 标识符 / ③ 字面量
problems += diffMultiset(
  baseIds.filter((n) => !isScaffoldName(n)),
  modIds.filter((n) => !isScaffoldName(n)),
  '标识符',
);
problems += diffMultiset(baseLits, modLits, '字面量');

// ④ 注释：只查丢失（注释块随单元搬迁，重复无害）
{
  const KEY = (c) => (c[0] ? '/*' : '//') + c[1].replace(/\s+/g, ' ').trim();
  const baseSet = new Set(baseComments.map(KEY));
  const modSet = new Set(modParts.flatMap((p) => p.comments.map(KEY)));
  const lost = [...baseSet].filter((k) => !modSet.has(k));
  console.log(`  注释: 原文 ${baseSet.size} 条 / 模块 ${modSet.size} 条｜丢失 ${lost.length} 条`);
  if (lost.length) lost.slice(0, 8).forEach((k) => console.log('    丢失:', JSON.stringify(k.slice(0, 110))));
  soft += lost.length;
}

// ⑥ 控制结构计数：try/catch/finally 是「语句形状」，标识符比对看不出来
{
  const count = (ast) => {
    const acc = { TryStatement: 0, finallyBlock: 0, catchBlock: 0, ReturnStatement: 0, ThrowStatement: 0 };
    (function scan(node) {
      if (!node || typeof node.type !== 'string') return;
      if (node.type === 'TryStatement') {
        acc.TryStatement += 1;
        if (node.finalizer) acc.finallyBlock += 1;
        if (node.handler) acc.catchBlock += 1;
      } else if (node.type === 'ReturnStatement') acc.ReturnStatement += 1;
      else if (node.type === 'ThrowStatement') acc.ThrowStatement += 1;
      for (const key of Object.keys(node)) {
        if (SKIP_KEYS.has(key)) continue;
        const v = node[key];
        if (Array.isArray(v)) v.forEach(scan);
        else if (v && typeof v.type === 'string') scan(v);
      }
    })(ast);
    return acc;
  };
  const a = count(baseAst);
  let b = { TryStatement: 0, finallyBlock: 0, catchBlock: 0, ReturnStatement: 0, ThrowStatement: 0 };
  for (const p of modParts) {
    const c = count(p.ast);
    for (const k of Object.keys(b)) b[k] += c[k];
  }
  const keys = ['TryStatement', 'catchBlock', 'finallyBlock', 'ReturnStatement', 'ThrowStatement'];
  const bad = keys.filter((k) => a[k] !== b[k]);
  console.log('  控制结构: ' + keys.map((k) => k + ' ' + a[k] + '/' + b[k]).join('，') + (bad.length ? `（不一致：${bad.join(', ')}）` : ''));
  problems += bad.length;
}

// ⑤ 顶层声明
{
  const exported = new Set();
  for (const p of modParts) {
    for (const stmt of p.ast.body) {
      let decl = stmt;
      if (stmt.type === 'ExportNamedDeclaration' && stmt.declaration) decl = stmt.declaration;
      if (decl.type === 'FunctionDeclaration' && decl.id) exported.add(decl.id.name);
      if (decl.type === 'VariableDeclaration') {
        for (const d of decl.declarations) if (d.id.type === 'Identifier') exported.add(d.id.name);
      }
      // 原顶层 let/var 被收进 S：state.js 里 `S.x = ...` 等价于 `let x = ...`
      if (stmt.type === 'ExpressionStatement' && stmt.expression.type === 'AssignmentExpression') {
        const { left } = stmt.expression;
        if (left.type === 'MemberExpression' && !left.computed && left.object.type === 'Identifier'
          && left.object.name === 'S' && left.property.type === 'Identifier') {
          exported.add(left.property.name);
        }
      }
    }
  }
  const iifeFn = baseAst.body[0].type === 'ExpressionStatement' && baseAst.body[0].expression.type === 'CallExpression'
    ? baseAst.body[0].expression.callee : null;
  const topBody = iifeFn && iifeFn.body && iifeFn.body.body ? iifeFn.body.body : baseAst.body;
  const baseTop = new Set();
  for (const s of topBody) {
    if (s.type === 'FunctionDeclaration' && s.id) baseTop.add(s.id.name);
    else if (s.type === 'VariableDeclaration') {
      for (const d of s.declarations) if (d.id.type === 'Identifier') baseTop.add(d.id.name);
    }
  }
  const lostTop = [...baseTop].filter((n) => !exported.has(n));
  const extraTop = [...exported].filter((n) => !baseTop.has(n) && !isScaffoldName(n));
  console.log(`  顶层声明: 原文 ${baseTop.size} 个 / 模块 export ${exported.size} 个｜缺失 ${lostTop.length}，额外 ${extraTop.length}`);
  if (lostTop.length) console.log('    缺失:', lostTop.slice(0, 30).join(', '));
  if (extraTop.length) console.log('    额外:', extraTop.slice(0, 30).join(', '));
  problems += lostTop.length + extraTop.length;
}

console.log(
  problems === 0
    ? `✔ 等价性校验通过：前缀白名单 / 标识符 / 字面量 / 顶层声明 全部对上${soft ? `（注释差异 ${soft} 条，属重排）` : ''}`
    : `✘ 等价性校验发现 ${problems} 处差异${soft ? `（另有注释差异 ${soft} 条）` : ''}`,
);
if (STRICT && problems) process.exit(1);
