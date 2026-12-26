/* 静态校验（模块化重构的守门人）
 *
 *  1) 每个生成模块可解析（ESM）；
 *  2) 「未绑定标识符」回归检查：以原脚本 3.1.66 为基线，生成代码里出现的未绑定名字
 *     必须是原脚本本来就未绑定的名字（宿主全局 / 历史遗留 typeof 探测）。
 *     任何“新增”的未绑定名字 = 重写遗漏（该加 S./E. 前缀或 import 却没加）；
 *  3) import ↔ export 一致性；
 *  4) 单模块内 export 重名；
 *  5) main.js 是否挂载了全部模块。
 */
import { readFile, readdir, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import * as acorn from 'acorn';

const SRC_DIR = 'src';
const BASELINE = 'tools/reference/cardwriter.3.1.66.js';

/** 取基线：本地备份 → git 历史（origin/main 或 main）落盘回 tools/reference。
 *  基线 3.4MB 不入库（.gitignore 排除 tools/reference/），干净 clone / CI 下靠 git 取回，
 *  与 tools/split.mjs、tools/equiv.mjs 的解析顺序保持一致；三处都失败才算真缺基线。 */
async function loadBaseline() {
  try {
    return { src: await readFile(BASELINE, 'utf8'), from: BASELINE };
  } catch (_) { /* 继续找 git */ }
  const { execSync } = await import('node:child_process');
  for (const ref of ['origin/main', 'main']) {
    try {
      const src = execSync(`git show ${ref}:src/v329/cardwriter.js`, {
        encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'],
      });
      await mkdir(path.dirname(BASELINE), { recursive: true });
      await writeFile(BASELINE, src, 'utf8');
      return { src, from: `${BASELINE} ← git show ${ref}:src/v329/cardwriter.js` };
    } catch (_) { /* 试下一个 ref */ }
  }
  return { src: null, from: null };
}

const HOST_GLOBALS = new Set([
  'window', 'document', 'console', 'localStorage', 'sessionStorage', 'navigator', 'location',
  'fetch', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'requestAnimationFrame',
  'cancelAnimationFrame', 'requestIdleCallback', 'queueMicrotask', 'structuredClone', 'crypto',
  'performance', 'Promise', 'JSON', 'Math', 'Date', 'Object', 'Array', 'String', 'Number', 'Boolean',
  'RegExp', 'Error', 'TypeError', 'RangeError', 'SyntaxError', 'Map', 'Set', 'WeakMap', 'WeakSet',
  'Symbol', 'Proxy', 'Reflect', 'ArrayBuffer', 'Uint8Array', 'Uint16Array', 'Uint32Array',
  'Int8Array', 'Int16Array', 'Int32Array', 'Float32Array', 'Float64Array', 'DataView', 'Blob',
  'File', 'FileReader', 'Image', 'URL', 'URLSearchParams', 'FormData', 'atob', 'btoa',
  'encodeURIComponent', 'decodeURIComponent', 'encodeURI', 'decodeURI', 'parseInt', 'parseFloat',
  'isNaN', 'isFinite', 'undefined', 'globalThis', 'Infinity', 'NaN', 'alert', 'confirm', 'prompt',
  'getComputedStyle', 'CustomEvent', 'Event', 'MutationObserver', 'ResizeObserver',
  'IntersectionObserver', 'TextEncoder', 'TextDecoder', 'AbortController', 'AbortSignal',
  'arguments', 'top', 'parent', 'self', 'frames', 'screen', 'history', 'matchMedia', 'importScripts',
  'Node', 'HTMLElement', 'Element', 'CSS', 'DOMParser', 'XMLHttpRequest', 'Function', 'indexedDB',
  'DOMException', 'MouseEvent', 'KeyboardEvent', 'PointerEvent', 'DecompressionStream',
  'CompressionStream', 'Response', 'Request', 'Headers', 'Notification', 'ClipboardItem',
  // SillyTavern 注入的全局
  '$', 'jQuery', 'toastr', 'SillyTavern', 'TavernHelper', 'YAML', 'hljs', 'moment', 'Handlebars',
  'DOMPurify', 'jsyaml', 'Swal', 'saveAs', 'dayjs', 'LZString', 'lzstring', 'st', 'uuidv4',
  'MENU_NAME', 'power_user', 'oai_settings', 'characters', 'this_chid', 'substituteParams',
  'generate', 'generateRaw', 'generateQuietPrompt', 'triggerSlash', 'eventOn', 'eventOff',
  'eventSource', 'event_types', 'saveSettingsDebounced', 'extension_settings', 'getContext',
  'callPopup', 'getRequestHeaders', 'renderExtensionTemplateAsync',
]);

function patternNames(p, out = []) {
  if (!p) return out;
  switch (p.type) {
    case 'Identifier': out.push(p.name); break;
    case 'ObjectPattern': for (const x of p.properties) x.type === 'RestElement' ? patternNames(x.argument, out) : patternNames(x.value, out); break;
    case 'ArrayPattern': for (const x of p.elements) if (x) patternNames(x, out); break;
    case 'AssignmentPattern': patternNames(p.left, out); break;
    case 'RestElement': patternNames(p.argument, out); break;
    default: break;
  }
  return out;
}

class Scope {
  constructor(parent = null) { this.parent = parent; this.names = new Set(); }
  has(n) { let s = this; while (s) { if (s.names.has(n)) return true; s = s.parent; } return false; }
  add(n) { this.names.add(n); }
}

function analyze(code, { sourceType, moduleInfo }) {
  const ast = acorn.parse(code, { ecmaVersion: 2022, sourceType, locations: true });
  const unbound = new Map();
  const exportsSet = new Set();
  const dupExports = [];
  const importsMap = new Map();
  const root = new Scope(null);
  for (const g of HOST_GLOBALS) root.add(g);
  const declExport = (n) => { if (exportsSet.has(n)) dupExports.push(n); exportsSet.add(n); };

  const collectDirect = (stmts, scope) => {
    for (const st of stmts) {
      if (st.type === 'ExportNamedDeclaration' && st.declaration) { collectDirect([st.declaration], scope); continue; }
      if ((st.type === 'FunctionDeclaration' || st.type === 'ClassDeclaration') && st.id) scope.add(st.id.name);
      else if (st.type === 'VariableDeclaration') for (const d of st.declarations) for (const n of patternNames(d.id)) scope.add(n);
    }
  };
  const hoistVars = (block, scope) => {
    (function rec(n) {
      if (!n || typeof n.type !== 'string') return;
      if (/Function/.test(n.type)) return;
      if (n.type === 'VariableDeclaration' && n.kind === 'var') for (const d of n.declarations) for (const x of patternNames(d.id)) scope.add(x);
      for (const k of Object.keys(n)) {
        if (k === 'loc' || k === 'start' || k === 'end') continue;
        const v = n[k];
        if (Array.isArray(v)) v.forEach(x => x && typeof x.type === 'string' && rec(x));
        else if (v && typeof v.type === 'string') rec(v);
      }
    })(block);
  };

  function walk(node, scope, parent, key) {
    if (!node || typeof node.type !== 'string') return;
    switch (node.type) {
      case 'Identifier':
        if (parent) {
          if (parent.type === 'Property' && key === 'key' && !parent.computed) return;
          if (parent.type === 'MemberExpression' && key === 'property' && !parent.computed) return;
          if ((parent.type === 'MethodDefinition' || parent.type === 'PropertyDefinition') && key === 'key' && !parent.computed) return;
          if (parent.type === 'BreakStatement' || parent.type === 'ContinueStatement' || parent.type === 'LabeledStatement') return;
          if (/Function|Class/.test(parent.type) && key === 'id') return;
          if (parent.type === 'VariableDeclarator' && key === 'id') return;
          if (/Pattern$|RestElement/.test(parent.type)) return;
          if (/^(Import|Export)\w*Specifier$/.test(parent.type)) return;
        }
        if (!scope.has(node.name)) {
          const prev = unbound.get(node.name);
          if (prev === undefined || node.loc.start.line < prev) unbound.set(node.name, node.loc.start.line);
        }
        return;
      case 'FunctionDeclaration': case 'FunctionExpression': case 'ArrowFunctionExpression': {
        const s = new Scope(scope);
        if (node.id) s.add(node.id.name);
        for (const p of node.params) for (const n of patternNames(p)) s.add(n);
        if (node.body.type === 'BlockStatement') {
          const bs = new Scope(s);
          collectDirect(node.body.body, bs); hoistVars(node.body, bs);
          for (const st of node.body.body) walk(st, bs, node.body, 'body');
        } else walk(node.body, s, node, 'body');
        return;
      }
      case 'BlockStatement': {
        const s = new Scope(scope);
        collectDirect(node.body, s); hoistVars(node, s);
        for (const st of node.body) walk(st, s, node, 'body');
        return;
      }
      case 'ForStatement': case 'ForInStatement': case 'ForOfStatement': {
        const s = new Scope(scope);
        for (const k of ['init', 'left', 'test', 'update', 'right', 'body']) {
          const v = node[k]; if (!v) continue;
          if (v.type === 'VariableDeclaration') for (const d of v.declarations) for (const n of patternNames(d.id)) s.add(n);
          walk(v, s, node, k);
        }
        return;
      }
      case 'CatchClause': {
        const s = new Scope(scope);
        for (const n of patternNames(node.param)) s.add(n);
        walk(node.body, s, node, 'body');
        return;
      }
      case 'VariableDeclaration':
        for (const d of node.declarations) { if (d.init) walk(d.init, scope, d, 'init'); walkDefaults(d.id, scope); }
        return;
      case 'Property': if (node.computed) walk(node.key, scope, node, 'key'); walk(node.value, scope, node, 'value'); return;
      case 'MemberExpression': walk(node.object, scope, node, 'object'); if (node.computed) walk(node.property, scope, node, 'property'); return;
      case 'LabeledStatement': walk(node.body, scope, node, 'body'); return;
      case 'BreakStatement': case 'ContinueStatement': case 'ImportDeclaration': case 'ExportAllDeclaration': return;
      default: break;
    }
    for (const k of Object.keys(node)) {
      if (k === 'loc' || k === 'start' || k === 'end' || k === 'type') continue;
      const v = node[k];
      if (Array.isArray(v)) { for (const x of v) if (x && typeof x.type === 'string') walk(x, scope, node, k); }
      else if (v && typeof v.type === 'string') walk(v, scope, node, k);
    }
  }
  function walkDefaults(pat, scope) {
    if (!pat) return;
    switch (pat.type) {
      case 'AssignmentPattern': walk(pat.right, scope, pat, 'right'); walkDefaults(pat.left, scope); break;
      case 'ObjectPattern': for (const p of pat.properties) { if (p.type === 'RestElement') walkDefaults(p.argument, scope); else walkDefaults(p.value, scope); } break;
      case 'ArrayPattern': for (const e of pat.elements) if (e) walkDefaults(e, scope); break;
      case 'RestElement': walkDefaults(pat.argument, scope); break;
      default: break;
    }
  }

  if (moduleInfo) {
    for (const st of ast.body) {
      if (st.type === 'ImportDeclaration') {
        for (const sp of st.specifiers) {
          const importedName = sp.type === 'ImportSpecifier' ? (sp.imported.name || sp.imported.value) : (sp.type === 'ImportNamespaceSpecifier' ? '*' : 'default');
          importsMap.set(sp.local.name, { from: st.source.value, importedName });
          root.add(sp.local.name);
        }
      } else if (st.type === 'FunctionDeclaration' && st.id) declExport(st.id.name);
      else if (st.type === 'VariableDeclaration') for (const d of st.declarations) for (const n of patternNames(d.id)) declExport(n);
      else if (st.type === 'ExportNamedDeclaration') {
        const decl = st.declaration;
        if (decl) {
          if (decl.type === 'FunctionDeclaration' && decl.id) declExport(decl.id.name);
          if (decl.type === 'VariableDeclaration') for (const d of decl.declarations) for (const n of patternNames(d.id)) declExport(n);
        }
        for (const sp of st.specifiers || []) declExport(sp.exported.name || sp.exported.value);
      } else if (st.type === 'ExportAllDeclaration' && st.exported) declExport(st.exported.name);
      else if (st.type === 'ClassDeclaration' && st.id) declExport(st.id.name);
    }
    collectDirect(ast.body, root); hoistVars(ast, root);
    for (const st of ast.body) walk(st, root, ast, 'body');
    return { unbound, exportsSet, dupExports, importsMap };
  }

  const fn = ast.body[0].expression.callee;
  const iifeScope = new Scope(root);
  for (const p of fn.params) for (const n of patternNames(p)) iifeScope.add(n);
  collectDirect(fn.body.body, iifeScope); hoistVars(fn.body, iifeScope);
  for (const st of fn.body.body) walk(st, iifeScope, fn.body, 'body');
  return { unbound, exportsSet, dupExports, importsMap };
}

async function listFiles(dir, out = []) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) await listFiles(p, out);
    else if (e.name.endsWith('.js')) out.push(p);
  }
  return out;
}

const baselineLoad = await loadBaseline();
const baselineRaw = baselineLoad.src;
const baseline = baselineRaw ? analyze(baselineRaw, { sourceType: 'script', moduleInfo: false }) : null;
const baselineNames = new Set(baseline ? baseline.unbound.keys() : []);
if (baseline) console.log('基线:', baselineLoad.from);

const files = (await listFiles(SRC_DIR)).sort();
const info = new Map();
for (const f of files) info.set(f, analyze(await readFile(f, 'utf8'), { sourceType: 'module', moduleInfo: true }));

const problems = [];
const warnings = [];
for (const [f, i] of info) {
  const regressions = [...i.unbound.entries()].filter(([n]) => !baselineNames.has(n));
  if (regressions.length) problems.push(`[未绑定·回归] ${f}: ` + regressions.map(([n, l]) => `${n}@L${l}`).join(', '));
  for (const [local, imp] of i.importsMap) {
    const target = path.normalize(path.join(path.dirname(f), imp.from));
    const ti = info.get(target);
    if (!ti) { problems.push(`[缺模块] ${f} → ${imp.from}`); continue; }
    if (imp.importedName === '*') continue;
    if (!ti.exportsSet.has(imp.importedName)) problems.push(`[缺导出] ${f} ← ${path.basename(target)} 无 ${imp.importedName}`);
  }
  if (i.dupExports.length) problems.push(`[重名导出] ${f}: ${[...new Set(i.dupExports)].join(',')}`);
}

const mainSrc = await readFile(path.join(SRC_DIR, 'main.js'), 'utf8').catch(() => '');
const imported = new Set([...mainSrc.matchAll(/import '([^']+)'/g)].map(m => path.normalize(path.join(SRC_DIR, m[1]))));
const EXTRA_ENTRY = new Set(['src/compat/tavern-helper.js', 'src/st.js']); // 由 index.js 直接加载
const orphans = files.filter(f => !imported.has(path.normalize(f)) && !f.endsWith('main.js') && !EXTRA_ENTRY.has(path.normalize(f)));
if (orphans.length) warnings.push(`[未挂载] 没有被 main.js 引入：${orphans.join(', ')}`);
if (baseline) warnings.push(`原脚本自带未绑定名字 ${baselineNames.size} 个（历史遗留 typeof 探测/宿主全局）：${[...baselineNames].sort().join(', ')}`);

console.log(problems.length ? problems.join('\n') : '✔ 无回归问题');
if (warnings.length) console.log('\n' + warnings.join('\n'));
console.log(`\n检查模块 ${info.size} 个，回归问题 ${problems.length} 个`);
await writeFile('tools/verify-report.txt', [...problems, '', ...warnings, `\n模块 ${info.size} / 回归 ${problems.length}`].join('\n'), 'utf8');
if (problems.length && process.argv.includes('--strict')) process.exit(1);
