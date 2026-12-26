import { readFile } from 'node:fs/promises';
import * as acorn from 'acorn';

const src = await readFile('src/v329/cardwriter.js', 'utf8');
const ast = acorn.parse(src, { ecmaVersion: 2022, sourceType: 'script', locations: true, allowAwaitOutsideFunction: true });

// IIFE body
const iife = ast.body[0];
console.log('top-level type:', iife.type);
const fn = (iife.expression.callee || iife.expression);
const body = fn.body.body;
console.log('statements in IIFE:', body.length);

// statement sizes
const rows = body.map((st, i) => {
  const lines = st.loc.end.line - st.loc.start.line + 1;
  let name = '';
  if (st.type === 'FunctionDeclaration') name = 'function ' + st.id.name;
  else if (st.type === 'VariableDeclaration') name = st.kind + ' ' + st.declarations.map(d => d.id.type === 'Identifier' ? d.id.name : '{..}').join(',');
  else name = st.type;
  return { i, start: st.loc.start.line, end: st.loc.end.line, lines, name };
});
rows.sort((a, b) => b.lines - a.lines);
console.log('\n== largest top-level statements ==');
for (const r of rows.slice(0, 25)) console.log(String(r.lines).padStart(6), 'L' + r.start + '-' + r.end, r.name.slice(0, 90));
console.log('total lines', src.split('\n').length);

// literal bulk: find all template/quasi and big strings by scanning AST for literal nodes
let litLines = 0; const bigs = [];
function walk(node, cb) {
  if (!node || typeof node.type !== 'string') return;
  cb(node);
  for (const k of Object.keys(node)) {
    if (k === 'loc' || k === 'start' || k === 'end') continue;
    const v = node[k];
    if (Array.isArray(v)) v.forEach(x => x && typeof x.type === 'string' && walk(x, cb));
    else if (v && typeof v.type === 'string') walk(v, cb);
  }
}
walk(ast, (n) => {
  if (n.type === 'TemplateLiteral' || (n.type === 'Literal' && typeof n.value === 'string')) {
    const lines = n.loc.end.line - n.loc.start.line + 1;
    if (lines >= 40) bigs.push({ lines, start: n.loc.start.line, end: n.loc.end.line, type: n.type });
  }
});
bigs.sort((a,b)=>b.lines-a.lines);
console.log('\n== literals >= 40 lines ==', bigs.length);
let sum = 0; for (const b of bigs) sum += b.lines;
console.log('sum lines in big literals:', sum);
for (const b of bigs.slice(0, 40)) console.log(String(b.lines).padStart(6), b.type, 'L' + b.start + '-' + b.end);
