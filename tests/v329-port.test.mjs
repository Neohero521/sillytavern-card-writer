import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (p) => readFile(new URL('../' + p, import.meta.url), 'utf8');

const v329 = await read('src/v329/cardwriter.js');
const index = await read('index.js');
const manifest = JSON.parse(await read('manifest.json'));

assert.ok(v329.split('\n').length > 43000, '原脚本正文应完整移植');
for (const fn of ['applyScriptOp', 'applyRegexOp', 'applyEntryOp', 'applyDeleteOp', 'applySetOp', 'applyRenameOp']) {
  assert.match(v329, new RegExp('function ' + fn + '\\('), '缺少原版函数 ' + fn);
}
assert.ok(!v329.includes('__cwAgentBridge.applyAssetOp'), '资产函数不应再被简化桥接替换');
assert.match(v329, /_execCodeSegmentEdit/, '应保留 DSH 式行级编辑/版本/回滚逻辑');
assert.match(index, /src\/compat\/tavern-helper\.js/, '入口应先装宿主兼容层');
assert.match(index, /src\/v329\/cardwriter\.js/, '入口应加载原脚本');
assert.match(v329, /固定脚本受保护|拦截固定脚本修改/, '固定 MVU 脚本保护应存在');
assert.match(v329, /_version:/, '行级编辑应保留版本 CAS');
assert.match(v329, /_parseEditSpec\(_newSeg\)/, 'append 应兼容原版 replace: 语法');
assert.match(v329, /_tavernPersistPrimaryWorld/, '首存应直接写 data.extensions.world');
assert.match(v329, /merge-attributes/, '首存绑定应走 merge-attributes');
assert.doesNotMatch(v329, /await st\.selectCharacterById/, '写入流程不应打开新卡聊天');
assert.match(v329, /_action:\s*read/, '应支持原版 read 协议');
assert.match(v329, /getContext\(\)/, '应通过 getContext 兼容新版酒馆');
assert.match(manifest.version, /^3\./);
assert.equal(manifest.version, JSON.parse(await read('package.json')).version);
assert.ok(!manifest.css, '不应再向宿主注入旧自建 UI 样式');
const compat = await read('src/compat/tavern-helper.js');
assert.match(v329, /worldbook_name/, '应支持世界书名显式覆盖');
assert.match(v329, /const bookName = _wbOverride \|\| cardName/, '世界书名留空时应跟随卡名');
assert.match(v329, /world: bookName/, '导出 extensions.world 应使用最终世界书名');
assert.doesNotMatch(compat, /direct && !native\._installedWI/, '原生助手存在时不应跳过原生世界书 API');
assert.match(compat, /disable: !enabled/, 'REST 兜底必须把助手 enabled 转成酒馆 disable');
const st = await read('src/st.js');
assert.doesNotMatch(st, /systemPrompt\s*=\s*['"`][^'"`]*[\u4e00-\u9fa5]/, '宿主层不得附加自带中文系统提示词，提示词只能来自 329.59 原脚本');
assert.doesNotMatch(compat, /systemPrompt\s*[:=]\s*['"`][^'"`]*[\u4e00-\u9fa5]/, '兼容层不得附加自带中文系统提示词');
assert.doesNotMatch(compat, /from '\.\.\/resources\.js'/, '不应再依赖旧 v2 资源层');
for (const legacy of ['agent.js','kernel.js','mvu.js','ops.js','prompt.js','resources.js','store.js']) {
  assert.ok(!(await read('src/' + legacy).catch(() => '')), '历史模块应已删除：' + legacy);
}

// ===== 3.0.13：真实会话暴露的 6 个原版缺陷（行为级断言：从源码切出纯函数实际执行）=====
const slice = (startPat, endPat) => {
  const s = v329.indexOf(startPat);
  assert.ok(s >= 0, '源码缺少 ' + startPat);
  const e = v329.indexOf(endPat, s);
  assert.ok(e > s, '源码缺少 ' + endPat + '（' + startPat + ' 之后）');
  return v329.slice(s, e);
};
// ① 导出正则必须是 ST 原生 camelCase RegexScript（ST regex/engine.js 读 scriptName/findRegex/placement/markdownOnly/promptOnly）
assert.match(v329, /const exportedRegex = mvuRegex\.map\(function\(r\) \{ return _toStRegexScript\(r\); \}\)/, '导出正则应走 ST camelCase 转换');
assert.doesNotMatch(v329, /const exportedRegex = mvuRegex\.map\(function\(r\) \{ return _convertRegexScript\(r\); \}\)/, '导出正则不得再用 TavernHelper snake_case 结构');
assert.match(v329, /mes_example: cd\.mes_example \|\| '',\n      creator_notes: cardCreatorNotes/, 'builtCardData（V3 data）必须带 mes_example');
{
  const fn = new Function(slice('function normalizeRegexScripts(', '// UI显示分组') + '\n' + slice('function _toStRegexScript(', 'function _convertRegexScript(') + '\nreturn { normalizeRegexScripts, _toStRegexScript };')();
  const out = fn._toStRegexScript({ scriptName: '[美化]MVU状态栏', findRegex: '/<StatusPlaceHolderImpl\\/>/g', replaceString: '```html\n<!DOCTYPE html>', placement: [2], markdownOnly: true, promptOnly: false, runOnEdit: true });
  assert.deepEqual(Object.keys(out).sort(), ['disabled','findRegex','id','markdownOnly','maxDepth','minDepth','placement','promptOnly','replaceString','runOnEdit','scriptName','substituteRegex','trimStrings'].sort(), '导出正则字段应为 ST RegexScript 集合');
  assert.equal(out.markdownOnly, true); assert.equal(out.promptOnly, false); assert.deepEqual(out.placement, [2]); assert.equal(out.disabled, false);
  assert.equal(fn._toStRegexScript({ findRegex: '/x/' }), null, '无名正则不得导出');
}
// ② 自动提取器必须先剥离 ::: 操作块（delete 后同消息操作块内 HTML 不得再被存回正文美化）
assert.match(v329, /function _stripOpBlocksForExtract\(/, '应有操作块剥离函数');
assert.ok((v329.match(/aiText = _stripOpBlocksForExtract\(aiText\);/g) || []).length >= 2, '状态栏与正文美化提取器都应剥离操作块');
{
  const strip = new Function(slice('function _stripOpBlocksForExtract(', 'function tryExtractStatusBarHtml(') + '\nreturn _stripOpBlocksForExtract;')();
  const msg = [
    '已删除。',
    '::: delete [前端正文美化]',
    ':::',
    '::: upsert regex:[美化]MVU状态栏',
    'findRegex: /<StatusPlaceHolderImpl\\/>/g',
    '',
    '```html',
    '<!DOCTYPE html><html><head></head><body>x</body></html>',
    '```',
    ':::',
    '',
    '散装说明',
    '```html',
    '<!DOCTYPE html><html><head></head><body>y</body></html>',
    '```',
    ':::'
  ].join('\n');
  const out = strip(msg);
  assert.ok(!out.includes('<body>x</body>'), '操作块内 HTML 必须被剥离');
  assert.ok(out.includes('<body>y</body>'), '散装 HTML 必须保留');
  assert.ok(!/upsert|delete/.test(out), '操作块头不得残留');
}
// ③ 正文美化提取器必须有特征门控（没有 getMessageData/extractContent/renderPage 的静态面板不收）
assert.match(v329, /if \(!\/\(getMessageData\|extractContent\|renderPage\)\/i\.test\(block\)\) continue;/, '正文美化提取器应有 TavernHelper 特征门控');
// ④ 状态栏 upsert regex 必须校验 MVU 读变量特征
{
  const warned = [];
  const check = new Function('warned', 'const _recordSyntaxWarning = (cl, label, msg) => warned.push(label + "|" + msg);\n' + slice('function _checkStatusBarMvu(', 'function applyRegexOp(') + '\nreturn _checkStatusBarMvu;')(warned);
  const staticHtml = '<!DOCTYPE html><html><head><script>const defaultState = { a: 1 }; function updateDashboard(data){}</script></head><body></body></html>';
  check({}, '[美化]MVU状态栏', { findRegex: '/<StatusPlaceHolderImpl\\/>/g', markdownOnly: true, promptOnly: false, replaceString: staticHtml });
  assert.equal(warned.length, 1, '静态假状态栏必须记 🚨');
  assert.match(warned[0], /getAllVariables/);
  check({}, '[美化]MVU状态栏', { findRegex: '/<StatusPlaceHolderImpl\\/>/g', markdownOnly: true, promptOnly: false, replaceString: staticHtml.replace('updateDashboard', 'getAllVariables().then(updateDashboard)') });
  assert.equal(warned.length, 1, '含读变量入口的状态栏不应告警');
  check({}, '[界面]正文美化', { findRegex: '/<story>/g', markdownOnly: true, promptOnly: false, replaceString: staticHtml });
  assert.equal(warned.length, 1, '非状态栏正则不检');
  assert.match(v329, /_checkStatusBarMvu\(changeLog, regexName, _newRx\)/, '新建状态栏正则路径应调用校验');
  assert.match(v329, /_checkStatusBarMvu\(changeLog, regexName, _merged\)/, '更新状态栏正则路径应调用校验');
}
// ⑤ 步骤门禁：顶层字段步骤不得按条目步骤判定；字段名不参与条目名单断言
assert.match(v329, /const isEntryStep = !isTopFieldStep && \/条目\|角色\|NPC/, '条目步骤判定应排除顶层字段步骤');
assert.match(v329, /if \(\(a\.type === 'count' \|\| a\.type === 'names'\) && isTopFieldStep\) return false;/, '字段步骤应豁免 count/names 断言');
assert.match(v329, /_TOP_FIELD_NAME_RE\.test\(String\(n\)\.trim\(\)\)\) return false;/, '字段名应跳过条目名单校验');
{
  const mL = v329.match(/const _TOP_FIELD_LABELS = '([^']+)';/);
  assert.ok(mL, '应能取出顶层字段标签表');
  const labels = mL[1];
  const re = new RegExp('`?(?:' + labels + ')`?[ \\t]*(?:[、,，)）]|$)', 'i');
  const structRe = /顶层|基础属性|基础信息|基础档案|基础字段|顶层字段/;
  const isTop = (d) => !/条目/.test(d) && (structRe.test(d) || re.test(d));   // 源码 = !/条目/ && (结构词 || 标签正则)
  assert.ok(isTop('写入角色基础档案（`name`、`description`、`personality`、`scenario`）'), '步骤1 应判为字段步骤');
  assert.ok(!isTop('新增配套世界书条目（地理、以太契约法、关键鉴定道具）'), '条目步骤不应判为字段步骤');
  assert.ok(!isTop('输出 MVU 状态栏（HTML 文档）'), '状态栏步骤不应判为字段步骤');
  assert.ok(!isTop('新增条目：name 含义说明（name、description 字段）'), '含"条目"的步骤一律不豁免');
  assert.ok(!isTop('写人物档案（外貌/性格/口头禅）'), '人物条目步骤不应判为字段步骤');
  // ★3.0.14：计划步骤用中文标签（第二次真实会话：步骤1 三连败 + 被迫新建 5 条 <设定>名称 等垃圾条目）
  assert.ok(isTop('为角色卡配置顶层基础属性（名称、世界观描述、性格、场景、对话范例）'), '中文标签的顶层字段步骤应判为字段步骤');
  assert.ok(isTop('写入角色基础档案（顶层字段 name/scenario）'), '含"顶层"结构词应判为字段步骤');
  assert.ok(!isTop('新增世界书条目：闺蜜骗局与伪装机制'), '普通条目步骤不应判为字段步骤');
  assert.match(v329, /const _TOP_FIELD_NAME_RE = \/\^\(\?:name\|[\s\S]*?\|名称\|世界观描述\|[\s\S]*?\|对话范例\|对话示例\|开场白\|备用开场白\)\$\/i;/, '条目名单校验应跳过中文顶层字段标签');
  // ★3.0.14 预览世界书分页 + 搜索不打断输入法
  assert.match(v329, /const _PV_PAGE_SIZES = \[10, 25, 50, 100, 500, 1000\];/, '预览世界书应支持每页 10/25/50/100/500/1000 条');
  assert.match(v329, /data-pv-page-size/, '分页器应有每页条数选择');
  assert.match(v329, /fSearch\.addEventListener\('compositionend'/, '搜索框应处理输入法组合结束');
  assert.match(v329, /if \(fSearch\.__cwComposing \|\| \(ev && ev\.isComposing\)\) return;/, '输入法组合中不应重渲染');
  assert.match(v329, /const _pvKeepScrollTop = body\.scrollTop;/, '预览重渲染应保留滚动位置');
  // ★3.0.14 根因修复：重渲染重建 <details open> 补发 toggle → 自动滚动把预览划到底部
  assert.match(v329, /body\.__cwRenderTs = Date\.now\(\);/, '重渲染后应记录时间戳');
  assert.match(v329, /if \(Date\.now\(\) - \(body\.__cwRenderTs \|\| 0\) < 400\) return;/, '重渲染后 400ms 内的 toggle 不应触发自动滚动');
  assert.match(v329, /focus\(\{ preventScroll: true \}\)/, '搜索框焦点恢复不应引发滚动');
  // ★3.0.14 状态栏骨架注入提示词（治"首次总生成角色卡管理器式状态栏"）
  assert.match(v329, /const MVU_STATUS_BAR_SKELETON = \[/, '应有注入提示词的状态栏骨架');
  assert.match(v329, /'```html\\n' \+ MVU_STATUS_BAR_SKELETON \+ '\\n```\\n' \+/, 'MVU 规范块应包含状态栏骨架');
  assert.match(v329, /禁止做成后台管理系统\/角色卡管理器\/数据看板/, '状态栏视觉定位应明确禁止管理器布局');
}
assert.match(v329, /禁止新建重复条目——用 ::: rename 原条目名 → 期望名/, '名单不匹配的打回指令应要求改名而非新建');

console.log('v329 移植结构检查通过');
