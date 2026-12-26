import { readFile } from 'node:fs/promises';
import * as acorn from 'acorn';
const src = await readFile('src/v329/cardwriter.js', 'utf8');
const ast = acorn.parse(src, { ecmaVersion: 2022, sourceType: 'script', locations: true });
const body = ast.body[0].expression.callee.body.body;
const decls = new Map(); const dup = []; const mutable = new Set(); const kinds = {};
let destructuring = 0;
for (const st of body) {
  if (st.type === 'FunctionDeclaration') { add(st.id.name, 'function'); }
  else if (st.type === 'VariableDeclaration') {
    for (const d of st.declarations) {
      if (d.id.type !== 'Identifier') { destructuring++; continue; }
      add(d.id.name, st.kind);
      if (st.kind !== 'const') mutable.add(d.id.name);
    }
  } else { kinds[st.type] = (kinds[st.type]||0)+1; }
}
function add(n,k){ if (decls.has(n)) dup.push(n+' ('+decls.get(n)+'/'+k+')'); else decls.set(n,k); }
console.log('top-level names:', decls.size, 'dups:', dup.length, dup.slice(0,10));
console.log('mutable(let/var):', mutable.size, 'destructuring:', destructuring);
console.log('other top-level stmt types:', kinds);
const counts = {}; for (const k of decls.values()) counts[k]=(counts[k]||0)+1; console.log(counts);
// openEditor internals
const oe = body.find(s => s.type === 'FunctionDeclaration' && s.id.name === 'openEditor');
const fnCount = []; let params = oe.params.map(p=>p.name);
const inner = []; const innerLocals = [];
for (const st of oe.body.body) {
  if (st.type === 'FunctionDeclaration') inner.push(st.id.name + ':' + (st.loc.end.line - st.loc.start.line + 1));
  else if (st.type === 'VariableDeclaration') for (const d of st.declarations) if (d.id.type==='Identifier') innerLocals.push(st.kind+' ' + d.id.name);
}
console.log('\nopenEditor params:', JSON.stringify(params));
console.log('openEditor lines:', oe.loc.end.line - oe.loc.start.line + 1);
console.log('openEditor nested function decls:', inner.length);
console.log(inner.join(' | ').slice(0, 2000));
console.log('\nopenEditor top-level const/let count:', innerLocals.length);
console.log(innerLocals.join(', ').slice(0, 1500));
