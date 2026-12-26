import { readFile } from 'node:fs/promises';
import * as acorn from 'acorn';
const src = await readFile('src/v329/cardwriter.js', 'utf8');
const ast = acorn.parse(src, { ecmaVersion: 2022, sourceType: 'script', locations: true });
const body = ast.body[0].expression.callee.body.body;
const oe = body.find(s => s.type === 'FunctionDeclaration' && s.id.name === 'openEditor');
const hist = {};
const stmtRows = [];
for (const st of oe.body.body) {
  hist[st.type] = (hist[st.type]||0)+1;
  stmtRows.push({ t: st.type, l: st.loc.end.line - st.loc.start.line + 1, s: st.loc.start.line, e: st.loc.end.line, txt: src.slice(st.start, st.start+100).replace(/\n/g,' ') });
}
console.log('openEditor body statements:', oe.body.body.length, hist);
stmtRows.sort((a,b)=>b.l-a.l);
for (const r of stmtRows.slice(0,15)) console.log(String(r.l).padStart(5), r.t, 'L'+r.s+'-'+r.e, '|', r.txt.slice(0,110));
// count nested functions at any depth within openEditor
let nf = 0, funcExpr = 0, big = [];
function walk(n, depth) {
  if (!n || typeof n.type !== 'string') return;
  if (n.type === 'FunctionDeclaration') nf++;
  if (n.type === 'FunctionExpression' || n.type === 'ArrowFunctionExpression') funcExpr++;
  for (const k of Object.keys(n)) {
    if (k==='loc'||k==='start'||k==='end') continue;
    const v = n[k];
    if (Array.isArray(v)) v.forEach(x => x && walk(x, depth+1));
    else if (v && typeof v.type === 'string') walk(v, depth+1);
  }
}
walk(oe, 0);
console.log('nested FunctionDeclaration:', nf, 'function/arrow expressions:', funcExpr);
