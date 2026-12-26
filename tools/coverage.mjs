import { readFile } from 'node:fs/promises';
import * as acorn from 'acorn';
const src = await readFile('tools/reference/cardwriter.3.1.66.js', 'utf8');
const ast = acorn.parse(src, { ecmaVersion: 2022, sourceType: 'script', locations: true });
const iifeBody = ast.body[0].expression.callee.body.body;
// 模拟 split.mjs 的 unit 收集，标出被 emit 的行
const covered = new Set();
const mark = (n) => { for (let l = n.loc.start.line; l <= n.loc.end.line; l++) covered.add(l); };
let oe = null;
for (const st of iifeBody) {
  if (st.type === 'FunctionDeclaration' && st.id.name === 'openEditor') { oe = st; continue; }
  if (st.type === 'ExpressionStatement' && st.expression.type === 'Literal') continue;
  mark(st);
}
// 编辑器：openEditor 本体声明 + try 块全部语句（除大 try 之外的本体语句）
for (const st of oe.body.body) {
  if (st.type === 'TryStatement' && (st.loc.end.line - st.loc.start.line) > 20000) {
    for (const s of st.block.body) mark(s);
    mark(st.handler); if (st.finalizer) mark(st.finalizer);
  } else mark(st);
}
const total = src.split('\n').length;
const gaps = [];
let run = null;
for (let l = 1; l <= total; l++) {
  if (!covered.has(l)) { if (!run) run = [l, l]; else run[1] = l; }
  else if (run) { gaps.push(run); run = null; }
}
if (run) gaps.push(run);
const gapLines = gaps.reduce((a, [s, e]) => a + (e - s + 1), 0);
console.log('total lines', total, 'covered', covered.size, 'gap lines', gapLines, 'gap ranges', gaps.length);
for (const [s, e] of gaps) console.log('  gap L' + s + '-' + e + ' (' + (e - s + 1) + 'L):', src.slice(0, 0) || '', JSON.stringify(src.split('\n')[s-1] || '').slice(0, 100));
