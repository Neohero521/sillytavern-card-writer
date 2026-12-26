import { readFile, writeFile } from 'node:fs/promises';
import * as acorn from 'acorn';
const src = await readFile('src/v329/cardwriter.js', 'utf8');
const ast = acorn.parse(src, { ecmaVersion: 2022, sourceType: 'script', locations: true });
const body = ast.body[0].expression.callee.body.body;
const rows = [];
for (const st of body) {
  if (st.type === 'FunctionDeclaration') rows.push({ kind: 'function', name: st.id.name, s: st.loc.start.line, e: st.loc.end.line, lines: st.loc.end.line - st.loc.start.line + 1 });
  else if (st.type === 'VariableDeclaration') for (const d of st.declarations) rows.push({ kind: st.kind, name: d.id.name, s: d.loc.start.line, e: d.loc.end.line, lines: d.loc.end.line - d.loc.start.line + 1 });
  else rows.push({ kind: st.type, name: '(stmt)', s: st.loc.start.line, e: st.loc.end.line, lines: st.loc.end.line - st.loc.start.line + 1 });
}
rows.sort((a, b) => a.s - b.s);
await writeFile('tools/symbols.txt', rows.map(r => `${r.kind}\t${r.name}\t${r.s}-${r.e}\t${r.lines}`).join('\n'));
const stat = rows.filter(r=>r.kind==='(stmt)');
console.log('non-decl stmts:'); for (const r of stat) console.log(' ', r.s+'-'+r.e, r.lines+'L');
console.log('total rows', rows.length, 'functions', rows.filter(r=>r.kind==='function').length, 'consts', rows.filter(r=>r.kind==='const').length, 'lets', rows.filter(r=>r.kind==='let').length);
