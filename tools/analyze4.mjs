import { readFile } from 'node:fs/promises';
import * as acorn from 'acorn';
const src = await readFile('src/v329/cardwriter.js', 'utf8');
const ast = acorn.parse(src, { ecmaVersion: 2022, sourceType: 'script', locations: true });
const body = ast.body[0].expression.callee.body.body;
const oe = body.find(s => s.type === 'FunctionDeclaration' && s.id.name === 'openEditor');
const bigTry = oe.body.body.find(s => s.type === 'TryStatement' && (s.loc.end.line - s.loc.start.line) > 20000);
console.log('try L', bigTry.loc.start.line, '-', bigTry.loc.end.line);
console.log('block stmts:', bigTry.block.body.length, 'handler:', bigTry.handler && bigTry.handler.loc.start.line + '-' + bigTry.handler.loc.end.line, 'finalizer:', bigTry.finalizer && bigTry.finalizer.loc.start.line + '-' + bigTry.finalizer.loc.end.line, 'hasHandler param:', bigTry.handler && bigTry.handler.param && bigTry.handler.param.name);
// top-level return count in try block
let returns = 0; const retLines = [];
for (const st of bigTry.block.body) if (st.type === 'ReturnStatement') { returns++; retLines.push(st.loc.start.line); }
console.log('direct ReturnStatements in try block:', returns, retLines.slice(0,20));
// declarations in try block
const kinds = {}; let mut = [];
for (const st of bigTry.block.body) {
  kinds[st.type] = (kinds[st.type]||0)+1;
  if (st.type === 'VariableDeclaration') for (const d of st.declarations) if (d.id.type !== 'Identifier') console.log('DESTRUCTURING at', d.loc.start.line);
}
console.log(kinds);
// print structure: sequence of statement types with line numbers (first 80)
let out = [];
for (const st of bigTry.block.body) out.push(st.loc.start.line + ':' + st.type + (st.type==='FunctionDeclaration' ? '(' + st.id.name + ')' : ''));
console.log(out.slice(0, 60).join('  '));
console.log('...total', out.length);
// handler/finalizer text preview
if (bigTry.handler) console.log('HANDLER:', src.slice(bigTry.handler.body.start, bigTry.handler.body.start + 600));
if (bigTry.finalizer) console.log('FINALLY:', src.slice(bigTry.finalizer.start, bigTry.finalizer.end).slice(0, 600));
