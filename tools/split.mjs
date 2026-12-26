/* 一次性重构工具：把 3.1.66 的单闭包脚本（src/v329/cardwriter.js，49524 行）
 * 拆成 SillyTavern 扩展形态的 ES 模块树（extensions/ + manifest.json + index.js + 分模块 src）。
 *
 * 语义保持策略（唯一改动 = 给被搬迁的绑定加前缀，逐字保留其余原文）：
 *  1) 模块级 function 声明 → `export function`（原文逐字保留，仅补 export 关键字）；
 *     模块级 const → `export const`；
 *     模块级可变的 let/var（20 个）→ 统一收进 `S` 状态对象（S.xxx）；
 *     顶层副作用语句（_cwMountGlobal / window 钩子 / 入口派发）→ core/boot.js，按原顺序执行。
 *  2) openEditor 的 21180 行 try 块：块内局部变量 → `E.xxx`（每次打开编辑器新建一个 E），
 *     块内 function 声明 → `E.fn = function fn(){}` 的「声明相」，先于全部语句相执行（等价函数提升），
 *     其余语句按原顺序切成若干 part，逐 part 顺序 await。
 *  3) 所有标识符按作用域解析重写；verify.mjs 会用回环比对逐字校验「只加前缀」。
 */
import { readFile, writeFile, mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import * as acorn from 'acorn';

const DEFAULT_SRC = 'tools/reference/cardwriter.3.1.66.js';
const BUILD_VERSION = '3.2.0';
const ROOT = 'src';

// [目标文件, 起始行上限(不含)]，按顺序匹配 unit 起始行
const MODULE_RANGES = [
  ['core/net.js', 1600],
  ['core/meta.js', 1740],
  ['harness/steps.js', 1840],
  ['harness/state.js', 1885],
  ['harness/observe.js', 1950],
  ['harness/store.js', 1995],
  ['harness/goal.js', 2068],
  ['harness/compact.js', 2160],
  ['harness/report.js', 2420],
  ['harness/render.js', 2560],
  ['harness/cards.js', 2680],
  ['harness/planui.js', 2760],
  ['harness/persona.js', 2805],
  ['harness/changes.js', 2860],
  ['harness/navigator.js', 3030],
  ['harness/parse.js', 3240],
  ['styles/iframe-css.js', 5625],
  ['core/toast.js', 5700],
  ['core/errors.js', 5900],
  ['core/validate.js', 6100],
  ['render/think-trim.js', 6130],
  ['render/cwrender.js', 6600],
  ['render/preview.js', 6880],
  ['render/think-row.js', 7140],
  ['render/messages.js', 7410],
  ['render/shell.js', 7660],
  ['core/events.js', 7740],
  ['core/tokens.js', 7830],
  ['ui/icons.js', 7925],
  ['ui/modal.js', 8340],
  ['ui/editor-globals.js', 8370],
  ['templates/mvu-html.js', 8469],
  ['templates/entries.js', 8800],
  ['worldbook/infer.js', 9005],
  ['worldbook/names.js', 9140],
  ['worldbook/keys.js', 9356],
  ['worldbook/regex.js', 9431],
  ['ai/model.js', 9930],
  ['ai/bridge.js', 10033],
  ['prompts/sys.js', 10366],
  ['worldbook/fixed-scripts.js', 10470],
  ['worldbook/match.js', 10735],
  ['worldbook/normalize.js', 10950],
  ['worldbook/merge.js', 12158],
  ['worldbook/deletes.js', 12258],
  ['ai/generate.js', 12999],
  ['ai/stream.js', 13486],
  ['ai/cwai.js', 13539],
  ['ai/truncation.js', 14026],
  ['ai/segment-find.js', 14208],
  ['edit/metrics.js', 14220],
  ['edit/structured.js', 14584],
  ['edit/segment.js', 15037],
  ['edit/js-fix.js', 15300],
  ['edit/lines.js', 15560],
  ['edit/exec.js', 15705],
  ['mvu/check.js', 15820],
  ['prompts/mvu-spec.js', 16430],
  ['prompts/domain-spec.js', 17130],
  ['prompts/mvu-spec-2.js', 17180],
  ['templates/frontend-base.js', 18330],
  ['ui/send-config.js', 18542],
  ['ui/send-panel.js', 18790],
  ['ui/prompt-modal.js', 19095],
  ['ui/regex-manager.js', 19440],
  ['ui/send-stats.js', 19580],
  ['ui/send-bind.js', 19833],
  ['ai/context-window.js', 19864],
  ['prompts/build.js', 20990],
  ['mvu/yaml.js', 21110],
  ['mvu/initvar.js', 21380],
  ['mvu/varlist.js', 21645],
  ['mvu/statusbar.js', 21730],
  ['st/tavern-core.js', 21830],
  ['st/tavern-write.js', 22274],
  ['st/tavern-scripts.js', 22443],
  ['st/tavern-regex.js', 22912],
  ['st/tavern-worldbook.js', 23780],
  ['st/export-card.js', 23800],
  // 23800..45602 = openEditor，单独处理
  ['profile/user-profile.js', 46560],
  ['ui/buttons.js', 46620],
  ['ui/float-icon.js', 49445],
  ['ui/entry.js', 49515],
];
const BOOT_FILE = 'core/boot.js';
const STATE_FILE = 'core/state.js';
const EDITOR_DIR = 'ui/editor';
const EDITOR_PART_BUDGET = 1400;

// 基线来源：显式参数 → tools/reference 备份 → 从 git 历史的 main 分支取（保证新克隆也能重跑）
async function loadSource(argPath) {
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
const loaded = await loadSource(process.argv[2]);
const SRC = loaded.from;
const src = loaded.src;
const ast = acorn.parse(src, { ecmaVersion: 2022, sourceType: 'script', locations: true });
const iifeBody = ast.body[0].expression.callee.body.body;

function moduleFor(line) {
  for (const [file, end] of MODULE_RANGES) if (line < end) return file;
  return null;
}

class Scope {
  constructor(parent = null, fnScope = false) { this.parent = parent; this.map = new Map(); this.fnScope = fnScope; }
  get(name) {
    let s = this;
    while (s) { if (s.map.has(name)) return s.map.get(name); s = s.parent; }
    return null;
  }
  define(name, info) { this.map.set(name, info); }
}

const isFnNode = (n) => /Function/.test(n.type);

function patternNames(pat, out = []) {
  if (!pat) return out;
  switch (pat.type) {
    case 'Identifier': out.push(pat.name); break;
    case 'ObjectPattern':
      for (const p of pat.properties) {
        if (p.type === 'RestElement') patternNames(p.argument, out);
        else patternNames(p.value, out);
      }
      break;
    case 'ArrayPattern': for (const el of pat.elements) if (el) patternNames(el, out); break;
    case 'AssignmentPattern': patternNames(pat.left, out); break;
    case 'RestElement': patternNames(pat.argument, out); break;
    default: break;
  }
  return out;
}

// var 任意深度（不跨函数）收集
function collectVars(node, varScope, relocate) {
  if (!node || typeof node.type !== 'string') return;
  if (isFnNode(node) || node.type === 'ClassDeclaration' || node.type === 'ClassExpression') return;
  if (node.type === 'VariableDeclaration') {
    if (node.kind === 'var') {
      for (const d of node.declarations) {
        for (const name of patternNames(d.id)) varScope.define(name, { kind: 'var', relocate });
      }
    }
    for (const d of node.declarations) if (d.init) collectVars(d.init, varScope, relocate);
    return;
  }
  for (const key of Object.keys(node)) {
    if (key === 'loc' || key === 'start' || key === 'end') continue;
    const v = node[key];
    if (Array.isArray(v)) { for (const x of v) if (x && typeof x.type === 'string') collectVars(x, varScope, relocate); }
    else if (v && typeof v.type === 'string') collectVars(v, varScope, relocate);
  }
}

// 直接层声明（fn/let/const/class）+ 任意深度 var
function collectDirectDecls(stmts, scope, varScope, relocate) {
  for (const st of stmts) {
    if (st.type === 'FunctionDeclaration') {
      scope.define(st.id.name, { kind: 'fn', relocate });
    } else if (st.type === 'ClassDeclaration' && st.id) {
      scope.define(st.id.name, { kind: 'class', relocate });
    } else if (st.type === 'VariableDeclaration' && st.kind !== 'var') {
      for (const d of st.declarations) {
        for (const name of patternNames(d.id)) scope.define(name, { kind: st.kind, relocate });
      }
    } else {
      collectVars(st, varScope, relocate);
    }
  }
}

const SKIP_LABEL_PARENTS = new Set(['BreakStatement', 'ContinueStatement', 'LabeledStatement']);

function makeRewriter(moduleScope, currentModule, sink) {
  const repl = [];
  const extRefs = new Map();
  let needsState = false;

  function walk(node, scope, parent, key) {
    if (!node || typeof node.type !== 'string') return;
    switch (node.type) {
      case 'Identifier': handleIdentifier(node, scope, parent, key); return;
      case 'FunctionDeclaration': {
        const fnScope = new Scope(scope, true);
        for (const p of node.params) declareParams(p, fnScope);
        for (const p of node.params) if (p.type === 'AssignmentPattern') walk(p.right, fnScope, p, 'right');
        const bodyScope = new Scope(fnScope, false);
        collectDirectDecls(node.body.body, bodyScope, fnScope, null);
        for (const st of node.body.body) walk(st, bodyScope, node.body, 'body');
        return;
      }
      case 'FunctionExpression':
      case 'ArrowFunctionExpression': {
        const fnScope = new Scope(scope, true);
        if (node.id) fnScope.define(node.id.name, { kind: 'self' });
        for (const p of node.params) declareParams(p, fnScope);
        for (const p of node.params) if (p.type === 'AssignmentPattern') walk(p.right, fnScope, p, 'right');
        if (node.body.type === 'BlockStatement') {
          const bodyScope = new Scope(fnScope, false);
          collectDirectDecls(node.body.body, bodyScope, fnScope, null);
          for (const st of node.body.body) walk(st, bodyScope, node.body, 'body');
        } else {
          walk(node.body, fnScope, node, 'body');
        }
        return;
      }
      case 'BlockStatement': {
        const blockScope = new Scope(scope, false);
        collectDirectDecls(node.body, blockScope, nearestFn(scope), null);
        for (const st of node.body) walk(st, blockScope, node, 'body');
        return;
      }
      case 'ForStatement':
      case 'ForInStatement':
      case 'ForOfStatement': {
        const forScope = new Scope(scope, false);
        if (node.init && node.init.type === 'VariableDeclaration' && node.init.kind !== 'var') collectDirectDecls([node.init], forScope, nearestFn(scope), null);
        if (node.left && node.left.type === 'VariableDeclaration' && node.left.kind !== 'var') collectDirectDecls([node.left], forScope, nearestFn(scope), null);
        for (const k of ['init', 'left', 'right', 'test', 'update', 'body']) if (node[k]) walk(node[k], forScope, node, k);
        return;
      }
      case 'SwitchStatement': {
        walk(node.discriminant, scope, node, 'discriminant');
        const swScope = new Scope(scope, false);
        for (const c of node.cases) collectDirectDecls(c.consequent, swScope, nearestFn(scope), null);
        for (const c of node.cases) {
          if (c.test) walk(c.test, swScope, c, 'test');
          for (const st of c.consequent) walk(st, swScope, c, 'consequent');
        }
        return;
      }
      case 'CatchClause': {
        const cScope = new Scope(scope, false);
        if (node.param) for (const name of patternNames(node.param)) cScope.define(name, { kind: 'param' });
        walk(node.body, cScope, node, 'body');
        return;
      }
      case 'VariableDeclaration': {
        for (const d of node.declarations) {
          if (d.id && (d.id.type === 'ObjectPattern' || d.id.type === 'ArrayPattern')) walkPatternDefaults(d.id, scope);
          if (d.init) walk(d.init, scope, d, 'init');
        }
        return;
      }
      case 'ClassDeclaration':
      case 'ClassExpression': {
        if (node.superClass) walk(node.superClass, scope, node, 'superClass');
        for (const el of node.body.body) {
          if (el.computed) walk(el.key, scope, el, 'key');
          if (el.value) walk(el.value, scope, el, 'value');
        }
        return;
      }
      case 'Property': {
        if (node.computed) walk(node.key, scope, node, 'key');
        walk(node.value, scope, node, 'value');
        return;
      }
      case 'MemberExpression': {
        walk(node.object, scope, node, 'object');
        if (node.computed) walk(node.property, scope, node, 'property');
        return;
      }
      case 'LabeledStatement': walk(node.body, scope, node, 'body'); return;
      case 'BreakStatement':
      case 'ContinueStatement':
      case 'ImportDeclaration':
        return;
      default: break;
    }
    for (const k of Object.keys(node)) {
      if (k === 'loc' || k === 'start' || k === 'end' || k === 'type') continue;
      const v = node[k];
      if (Array.isArray(v)) { for (const x of v) if (x && typeof x.type === 'string') walk(x, scope, node, k); }
      else if (v && typeof v.type === 'string') walk(v, scope, node, k);
    }
  }

  function walkPatternDefaults(pat, scope) {
    if (!pat) return;
    switch (pat.type) {
      case 'AssignmentPattern': walk(pat.right, scope, pat, 'right'); walkPatternDefaults(pat.left, scope); break;
      case 'ObjectPattern':
        for (const p of pat.properties) {
          if (p.type === 'RestElement') walkPatternDefaults(p.argument, scope);
          else { if (p.computed) walk(p.key, scope, p, 'key'); walkPatternDefaults(p.value, scope); }
        }
        break;
      case 'ArrayPattern': for (const el of pat.elements) if (el) walkPatternDefaults(el, scope); break;
      case 'RestElement': walkPatternDefaults(pat.argument, scope); break;
      default: break;
    }
  }

  function declareParams(p, scope) { for (const name of patternNames(p)) scope.define(name, { kind: 'param' }); }

  function handleIdentifier(node, scope, parent, key) {
    const name = node.name;
    if (parent) {
      if (parent.type === 'Property' && key === 'key' && !parent.computed) return;
      if (parent.type === 'MemberExpression' && key === 'property' && !parent.computed) return;
      if ((parent.type === 'MethodDefinition' || parent.type === 'PropertyDefinition') && key === 'key' && !parent.computed) return;
      if (SKIP_LABEL_PARENTS.has(parent.type)) return;
      if ((parent.type === 'FunctionDeclaration' || parent.type === 'FunctionExpression' || parent.type === 'ClassDeclaration' || parent.type === 'ClassExpression') && key === 'id') return;
    }
    const binding = scope.get(name);
    if (!binding) {
      if (sink) sink.unresolved && sink.unresolved.add(name);
      return;
    }
    if (binding.kind === 'param' || binding.kind === 'self') return;
    // 前缀只来自绑定的 relocate 标记（S.= 模块级可变状态、E.= 编辑器会话局部量），
    // 不再按 kind 兜底推断，避免误伤函数内部局部变量。
    let prefix = binding.relocate || null;
    if (!prefix) {
      if (binding.module && binding.module !== currentModule) extRefs.set(name, binding.module);
      return;
    }
    if (prefix === 'S.') needsState = true;
    const shorthand = parent && parent.type === 'Property' && parent.shorthand && key === 'value';
    repl.push({ start: node.start, end: node.end, text: shorthand ? `${name}: ${prefix}${name}` : prefix + name });
  }

  return { walk, repl, extRefs, needsState: () => needsState };
}

function nearestFn(scope) {
  let s = scope;
  while (s && !s.fnScope) s = s.parent;
  return s || scope;
}

function applyRewrites(text, base, repl) {
  const list = repl.filter(r => r.start >= base && r.end <= base + text.length).sort((a, b) => a.start - b.start);
  let out = '', pos = 0;
  for (const r of list) {
    const s = r.start - base, e = r.end - base;
    if (s < pos) continue;
    out += text.slice(pos, s) + r.text;
    pos = e;
  }
  return out + text.slice(pos);
}
const cut = (node) => src.slice(node.start, node.end);
const rewriteOf = (node, scope, file) => {
  const rw = makeRewriter(moduleScope, file, null);
  rw.walk(node, scope, null, null);
  return rw;
};

// ---------------------------------------------------------------------------
// 顶层 unit 规划
// ---------------------------------------------------------------------------
const units = [];
let editorUnit = null;
for (const st of iifeBody) {
  if (st.type === 'FunctionDeclaration' && st.id.name === 'openEditor') { editorUnit = { type: 'editor', node: st }; continue; }
  if (st.type === 'FunctionDeclaration') units.push({ type: 'fn', name: st.id.name, node: st, line: st.loc.start.line });
  else if (st.type === 'VariableDeclaration') {
    for (const d of st.declarations) units.push({ type: st.kind, name: d.id.name, node: d, declStmt: st, line: d.loc.start.line });
  } else if (st.type === 'ExpressionStatement' && st.expression.type === 'Literal' && typeof st.expression.value === 'string') {
    // 'use strict' 指令
  } else units.push({ type: 'stmt', node: st, line: st.loc.start.line });
}

const moduleScope = new Scope(null, true);
for (const u of units) {
  if (u.type === 'stmt') continue;
  u.module = moduleFor(u.line);
  if (!u.module) throw new Error(`未分配模块: ${u.name} @L${u.line}`);
}
for (const u of units) {
  if (u.type === 'stmt') continue;
  // 只有「模块级可变的 let/var」才搬进 S；其余绑定保持原名。
  // 这里必须显式打 relocate 标记：早先版本在 handleIdentifier 里按 kind==='let' 兜底加 S. 前缀，
  // 会把普通函数内部的局部 let/var（如 `let used`、`let body`、循环变量 i）也改写成 S.xxx，
  // 造成「看起来有定义、实际读到 undefined」的静默语义损坏。
  const relocate = (u.type === 'let' || u.type === 'var') ? 'S.' : null;
  moduleScope.define(u.name, { kind: u.type, module: u.module, unit: u, relocate });
}
// openEditor 本身也是模块级绑定（导出在 ui/editor/index.js）
moduleScope.define('openEditor', { kind: 'fn', module: `${EDITOR_DIR}/index.js` });
const STATE_NAMES = units.filter(u => u.type === 'let' || u.type === 'var').map(u => u.name);

// ------- 注释保真：把 unit 之间的注释块挂到后面那个 unit 上 -------
const bigCommentBlocks = [];
const prefixByStart = new Map();
function isCommentOnly(text) {
  const t = text
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^[ \t]*\/\/.*$/gm, '')
    .replace(/^[ \t]*'use strict';[ \t]*$/gm, '')
    .trim();
  return t.length === 0;
}
function computePrefixes(seq, fromOffset) {
  let prevEnd = fromOffset;
  for (const node of seq) {
    const gap = src.slice(prevEnd, node.start);
    if (gap.trim()) {
      if (!isCommentOnly(gap)) {
        throw new Error('unit 之间出现非注释代码: L' + node.loc.start.line + ' 片段=' + JSON.stringify(gap.slice(0, 80)));
      }
      if (gap.split('\n').length > 300) bigCommentBlocks.push(gap);
      else prefixByStart.set(node.start, gap);
    }
    prevEnd = node.end;
  }
  return prevEnd;
}
const bodyStart = ast.body[0].expression.callee.body.start + 1;
// 按「声明语句」粒度排序去重（多条 declarator 共用一条语句）
const seen = new Set();
const orderedNodes = [];
for (const u of units) {
  const n = u.type === 'stmt' ? u.node : (u.declStmt || u.node);
  if (seen.has(n.start)) continue;
  seen.add(n.start);
  orderedNodes.push(n);
}
orderedNodes.sort((a, b) => a.start - b.start);
const seqNodes = [...orderedNodes, editorUnit.node].sort((a, b) => a.start - b.start);
computePrefixes(seqNodes, bodyStart);

const outFiles = new Map();
const refs = new Map(); // file -> Map(name -> module)
const buf = (file) => {
  if (!outFiles.has(file)) outFiles.set(file, { code: [] });
  return outFiles.get(file);
};
const addRef = (file, name, mod) => {
  if (!refs.has(file)) refs.set(file, new Map());
  refs.get(file).set(name, mod);
};
const relImport = (from, to) => {
  let rel = path.posix.relative(path.posix.dirname(from), to);
  return rel.startsWith('.') ? rel : './' + rel;
};
function applyRefs(file, rw) {
  for (const [n, m] of rw.extRefs) addRef(file, n, m);
  if (rw.needsState()) addRef(file, 'S', STATE_FILE);
}

// ------- 模块级 unit 输出（带前置注释）-------
const prefixFor = (node) => prefixByStart.get(node.start) || '';
// openEditor 自身的文件用 raw 重写生成（见下方 editorIndexSrc），它的前置注释要单独留存
let openEditorPrefix = prefixFor(editorUnit.node);
for (const u of units) {
  const stmtStart = u.type === 'stmt' ? u.node.start : (u.declStmt ? u.declStmt.start : u.node.start);
  const prefix = prefixByStart.get(stmtStart) || '';
  if (u.type === 'stmt') {
    const rw = rewriteOf(u.node, new Scope(moduleScope, true), BOOT_FILE);
    applyRefs(BOOT_FILE, rw);
    buf(BOOT_FILE).code.push(prefix + applyRewrites(cut(u.node), u.node.start, rw.repl) + '\n');
    continue;
  }
  const file = u.module;
  const rw = rewriteOf(u.type === 'fn' ? u.node : u.node.init || u.node, new Scope(moduleScope, true), file);
  applyRefs(file, rw);
  if (u.type === 'fn') {
    if (u === editorUnit) { openEditorPrefix = prefix; continue; } // 由 editorIndexSrc 负责落地
    buf(file).code.push(prefix + 'export ' + applyRewrites(cut(u.node), u.node.start, rw.repl) + '\n');
  } else if (u.type === 'const') {
    buf(file).code.push(prefix + 'export const ' + applyRewrites(cut(u.node), u.node.start, rw.repl) + ';\n');
  } else {
    const init = u.node.init ? applyRewrites(cut(u.node.init), u.node.init.start, rw.repl) : 'undefined';
    buf(STATE_FILE).code.push(prefix + `S.${u.name} = ${init};`);
  }
}

// ---------------------------------------------------------------------------
// openEditor 拆解
// ---------------------------------------------------------------------------
const oe = editorUnit.node;
const oeBody = oe.body.body;
const bigTry = oeBody.find(s => s.type === 'TryStatement' && (s.loc.end.line - s.loc.start.line) > 20000);
const bigTryIdx = oeBody.indexOf(bigTry);
const editorFile = `${EDITOR_DIR}/index.js`;

// 编辑器作用域：openEditor 本体声明 + try 块直接声明，全部 → E.*
const eScope = new Scope(moduleScope, true);
collectDirectDecls(oeBody, eScope, eScope, 'E.');
collectDirectDecls(bigTry.block.body, eScope, eScope, 'E.');
const eDeclNames = [...eScope.map.keys()];
if (new Set(eDeclNames).size !== eDeclNames.length) throw new Error('编辑器作用域存在重名声明');

// 注释保真：openEditor 本体序列 + try 块语句序列
computePrefixes(oeBody, oe.body.start + 1);
computePrefixes(bigTry.block.body, bigTry.block.start + 1);

// 切 part
const partLines = (n) => n.loc.end.line - n.loc.start.line + 1;
const parts = [];
{
  let cur = [];
  let lines = 0;
  for (const st of bigTry.block.body) {
    cur.push(st); lines += partLines(st);
    if (lines >= EDITOR_PART_BUDGET) { parts.push(cur); cur = []; lines = 0; }
  }
  if (cur.length) parts.push(cur);
}

const partNames = parts.map((_, i) => 'part' + String(i + 1).padStart(2, '0'));
const editorRefs = new Map();

parts.forEach((stmts, idx) => {
  const file = `${EDITOR_DIR}/session-part-${String(idx + 1).padStart(2, '0')}.js`;
  const defs = [], runs = [];
  for (const st of stmts) (st.type === 'FunctionDeclaration' ? defs : runs).push(st);
  const defTexts = [];
  for (const st of defs) {
    const rw = rewriteOf(st, eScope, file);
    applyRefs(file, rw);
    defTexts.push(prefixFor(st) + `E.${st.id.name} = ${applyRewrites(cut(st), st.start, rw.repl)};`);
  }
  const runTexts = [];
  for (const st of runs) {
    const prefix = prefixFor(st);
    if (st.type === 'VariableDeclaration') {
      st.declarations.forEach((d, di) => {
        if (d.id.type !== 'Identifier') throw new Error('编辑器作用域解构声明未处理 L' + d.loc.start.line + ' ' + d.id.type);
        const rw = rewriteOf(d, eScope, file);
        applyRefs(file, rw);
        const init = d.init ? applyRewrites(cut(d.init), d.init.start, rw.repl) : 'undefined';
        runTexts.push((di === 0 ? prefix : '') + `E.${d.id.name} = ${init};`);
      });
    } else {
      const rw = rewriteOf(st, eScope, file);
      applyRefs(file, rw);
      runTexts.push(prefix + applyRewrites(cut(st), st.start, rw.repl));
    }
  }
  buf(file).editorPart = { defs: defTexts.join('\n'), runs: runTexts.join('\n') };
});

// 开头的语句（_editorSessionId 等）也走 E
const preTexts = [];
for (const st of oeBody.slice(0, bigTryIdx)) {
  const prefix = prefixFor(st);
  if (st.type === 'VariableDeclaration') {
    st.declarations.forEach((d, di) => {
      if (d.id.type !== 'Identifier') throw new Error('openEditor 解构声明未处理 L' + d.loc.start.line);
      const rw = rewriteOf(d, eScope, editorFile);
      applyRefs(editorFile, rw);
      const init = d.init ? applyRewrites(cut(d.init), d.init.start, rw.repl) : 'undefined';
      preTexts.push((di === 0 ? prefix : '') + `E.${d.id.name} = ${init};`);
    });
  } else {
    const rw = rewriteOf(st, eScope, editorFile);
    applyRefs(editorFile, rw);
    preTexts.push(prefix + applyRewrites(cut(st), st.start, rw.repl));
  }
}
const handlerText = rewriteOf(bigTry.handler, new Scope(moduleScope, true), editorFile);
applyRefs(editorFile, handlerText);
const handlerSrc = applyRewrites(cut(bigTry.handler), bigTry.handler.start, handlerText.repl);
let finallySrc = '';
if (bigTry.finalizer) {
  const rw = rewriteOf(bigTry.finalizer, new Scope(moduleScope, true), editorFile);
  applyRefs(editorFile, rw);
  finallySrc = applyRewrites(cut(bigTry.finalizer), bigTry.finalizer.start, rw.repl);
}

const editorIndexSrc = [
  openEditorPrefix.trimEnd(),
  `import { ${partNames.join(', ')} } from './session-parts.js';`,
  ``,
  `/* openEditor：编辑器会话。所有编辑器局部量挂在 E 上，跨 part 共享；`,
  ` * 声明相（全部 function 声明）先执行，等价原脚本 try 块内的函数提升。 */`,
  `export async function openEditor() {`,
  `  const E = {};`,
  ...partNames.map(n => `  ${n}.defs(E);`),
  ...preTexts.map(t => '  ' + t.replace(/\n/g, '\n  ')),
  // try 块自己前面的注释（如「全局 cardData 已上移」）
  ...prefixFor(bigTry).trimEnd().split('\n').filter(Boolean).map(l => '  ' + l),
  `  try {`,
  ...partNames.map(n => `    await ${n}.run(E);`),
  `  } ${handlerSrc}${finallySrc ? ' finally ' + finallySrc.replace(/\n/g, '\n  ') : ''}`,
  `}`,
  ``,
].filter(l => l !== '').join('\n');
buf(editorFile).raw = editorIndexSrc;

buf(`${EDITOR_DIR}/session-parts.js`).raw = partNames
  .map((n, i) => `export * as ${n} from './session-part-${String(i + 1).padStart(2, '0')}.js';`)
  .join('\n') + '\n';

// 尾部残留（`})();` 之前）只允许注释
{
  const lastUnit = seqNodes[seqNodes.length - 1];
  const tailRaw = src.slice(lastUnit.end).replace(/\}\)\(\);\s*$/, '');
  if (tailRaw.trim() && !isCommentOnly(tailRaw)) {
    throw new Error('文件尾部出现非注释代码: ' + JSON.stringify(tailRaw.slice(-200)));
  }
}
// 超长注释块（原脚本文件头的超长变更日志）单独成文件
if (bigCommentBlocks.length) {
  const body = bigCommentBlocks
    .map((b) => b.replace(/^[ \t]*\/\//gm, '//').trim())
    .join('\n\n');
  buf('core/changelog.js').raw = '/* 原脚本文件头部的版本变更记录（仅供查阅，不参与运行） */\n' + body + '\n';
}

// ---------------------------------------------------------------------------
// 落盘
// ---------------------------------------------------------------------------
await rm(path.join(ROOT, 'v329'), { recursive: true, force: true });

const indent = (text, pad) => text.split('\n').map(l => (l ? pad + l : l)).join('\n');

function renderImports(file) {
  const map = refs.get(file);
  if (!map || !map.size) return '';
  const byMod = new Map();
  for (const [name, mod] of map) {
    if (mod === file) continue;
    if (!byMod.has(mod)) byMod.set(mod, new Set());
    byMod.get(mod).add(name);
  }
  return [...byMod.entries()].sort((a, b) => a[0].localeCompare(b[0]))
    .map(([mod, names]) => `import { ${[...names].sort().join(', ')} } from '${relImport(file, mod)}';`)
    .join('\n');
}

for (const [file, b] of outFiles) {
  const full = path.join(ROOT, file);
  // 版本号随插件形态升到 3.2.0（manifest/package/index.js 三处一致）
  await mkdir(path.dirname(full), { recursive: true });
  let text;
  if (b.raw) { const im = renderImports(file); text = (im ? im + '\n\n' : '') + b.raw; }
  else if (b.editorPart) {
    text = [
      renderImports(file),
      '',
      `export function defs(E) {`,
      indent(b.editorPart.defs, '  '),
      `}`,
      '',
      `export async function run(E) {`,
      indent(b.editorPart.runs, '  '),
      `}`,
      '',
    ].filter((l, i) => l !== '' || i !== 1).join('\n');
  } else {
    let body = b.code.join('\n');
    if (file === STATE_FILE) body = `export const S = {};\n\n/* 原脚本顶层的可变 let/var，按原声明顺序初始化 */\n` + body;
    text = [renderImports(file), '', body].filter((l, i) => l !== '' || i !== 1).join('\n') + '\n';
  }
  if (file === 'core/meta.js') text = text.replace(/const CW_EXT_VERSION = '3\.1\.66'/, `const CW_EXT_VERSION = '${BUILD_VERSION}'`);
  await writeFile(full, text, 'utf8');
}

const allModules = [...outFiles.keys()].sort();
// 评估顺序：state 最先（可变状态先就位），boot 最后（副作用/入口派发最后跑）
const head = allModules.filter(m => m === STATE_FILE);
const tail = allModules.filter(m => m === BOOT_FILE);
const mid = allModules.filter(m => m !== STATE_FILE && m !== BOOT_FILE);
await writeFile(path.join(ROOT, 'main.js'), [
  '/* 模块装配入口：index.js 只负责装宿主兼容层，然后 import 这个文件。',
  ' * 顺序：state（可变状态）→ 其余模块 → boot（副作用与入口派发）。 */',
  ...head.map(m => `import '${relImport('main.js', m)}';`),
  '',
  ...mid.map(m => `import '${relImport('main.js', m)}';`),
  '',
  ...tail.map(m => `import '${relImport('main.js', m)}';`),
  '',
].join('\n'), 'utf8');

await writeFile('tools/module-manifest.json', JSON.stringify({
  source: SRC,
  modules: allModules,
  editorParts: parts.length,
  stateNames: STATE_NAMES,
  editorLocals: eDeclNames.length,
}, null, 2), 'utf8');

console.log('模块数:', allModules.length, '| 编辑器 part:', parts.length, '| S 字段:', STATE_NAMES.length, '| E 字段:', eDeclNames.length);
