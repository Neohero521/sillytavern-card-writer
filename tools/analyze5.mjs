import { readFile } from 'node:fs/promises';
import * as acorn from 'acorn';
const src = await readFile('src/v329/cardwriter.js', 'utf8');
const ast = acorn.parse(src, { ecmaVersion: 2022, sourceType: 'script', locations: true });
const body = ast.body[0].expression.callee.body.body;
const lets = [];
for (const st of body) {
  if (st.type === 'VariableDeclaration') {
    if (st.declarations.length > 1) console.log('multi-declarator', st.kind, 'L' + st.loc.start.line, st.declarations.map(d=>d.id.name).join(','));
    if (st.kind !== 'const') st.declarations.forEach(d => lets.push(d.id.name));
  }
}
console.log('mutable names:', lets.join(', '));
// nested vars (module scope): vars inside nested blocks but not inside functions
function walkVar(n, inFn, out) {
  if (!n || typeof n.type !== 'string') return;
  const isFn = /Function/.test(n.type) || n.type === 'ClassDeclaration' || n.type === 'ClassExpression' || n.type === 'ArrowFunctionExpression';
  if (isFn) inFn = true;
  if (!inFn && n.type === 'VariableDeclaration' && n.kind === 'var') out.push(n.loc.start.line + ':' + n.declarations.map(d=>d.id.type==='Identifier'?d.id.name:'{pat}').join(','));
  for (const k of Object.keys(n)) {
    if (k==='loc'||k==='start'||k==='end') continue;
    const v = n[k];
    if (Array.isArray(v)) v.forEach(x => x && walkVar(x, inFn, out));
    else if (v && typeof v.type === 'string') walkVar(v, inFn, out);
  }
}
const out = []; walkVar(ast.body[0], false, out);
console.log('var decls anywhere in module scope:', out.length, out.slice(0,20));
// shorthand usage count & destructuring at module refs (rough): count "{" shorthand? skip
