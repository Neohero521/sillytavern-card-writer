/* v329 移植体检测试（v3.2 插件化后）
 *
 * v3.2 把 3.1.66 的 49524 行单文件拆成了 src/ 下的模块树，所以本文件分两层：
 *   A. 行为断言：跑在「3.1.66 基线源码」上（tools/reference/cardwriter.3.1.66.js，
 *      缺失时自动 git show main:src/v329/cardwriter.js）。这里所有 new Function 切片、
 *      文案与结构断言，验证的是「原版缺陷确实修过、功能确实存在」。
 *   B. 等价性：tools/equiv.mjs 用 AST 指纹证明模块树与基线逐项等价（标识符/字面量/
 *      顶层声明全等、S/E 前缀 0 越界）。两层合起来才等于「插件版功能与 3.1.66 一致」。
 *   C. 插件形态断言：manifest/package 版本、薄入口、装配顺序、单文件体量上限、编辑器 part。
 */
import assert from 'node:assert/strict';
import { readFile, readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { loadBaseline as loadBaselineShared } from '../tools/baseline.mjs';

const read = (p) => readFile(new URL('../' + p, import.meta.url), 'utf8');

const v329 = (await loadBaselineShared()).src;
const index = await read('index.js');
const manifest = JSON.parse(await read('manifest.json'));

assert.ok(v329.split('\n').length > 43000, '3.1.66 基线正文应完整（49524 行）');
for (const fn of ['applyScriptOp', 'applyRegexOp', 'applyEntryOp', 'applyDeleteOp', 'applySetOp', 'applyRenameOp']) {
  assert.match(v329, new RegExp('function ' + fn + '\\('), '缺少原版函数 ' + fn);
}
assert.ok(!v329.includes('__cwAgentBridge.applyAssetOp'), '资产函数不应再被简化桥接替换');
assert.match(v329, /_execCodeSegmentEdit/, '应保留 DSH 式行级编辑/版本/回滚逻辑');
assert.match(index, /src\/compat\/tavern-helper\.js/, '入口应先装宿主兼容层');
assert.doesNotMatch(index, /src\/v329\/cardwriter\.js/, '入口不应再引用单文件脚本');
assert.match(index, /src\/main\.js/, '入口应装配 src/main.js 模块树');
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
// ④ 状态栏 upsert regex 必须校验 MVU 读变量特征（3.0.14：零入口 → 拒收，不再只是警告）
{
  const warned = [];
  const check = new Function('warned', 'const _recordSyntaxWarning = (cl, label, msg) => warned.push(label + "|" + msg);\n' + slice('function _checkStatusBarMvu(', 'function applyRegexOp(') + '\nreturn _checkStatusBarMvu;')(warned);
  const staticHtml = '<!DOCTYPE html><html><head><script>const defaultState = { a: 1 }; function updateDashboard(data){}</script></head><body></body></html>';
  const cl1 = {};
  const r1 = check(cl1, '[美化]MVU状态栏', { findRegex: '/<StatusPlaceHolderImpl\\/>/g', markdownOnly: true, promptOnly: false, replaceString: staticHtml });
  assert.equal(r1, false, '静态假状态栏（角色卡构建器页面）必须被拒收');
  assert.equal((cl1._scriptEditFailures || []).length, 1, '拒收原因要回给 AI');
  assert.match(cl1._scriptEditFailures[0], /getAllVariables/);
  assert.match(cl1._scriptEditFailures[0], /已拒绝落盘/);
  // 只命中 1 个入口且无 stat_data → 放行但 🚨
  const cl2 = {};
  const r2 = check(cl2, '[美化]MVU状态栏', { findRegex: '/<StatusPlaceHolderImpl\\/>/g', markdownOnly: true, promptOnly: false, replaceString: staticHtml.replace('updateDashboard', 'getAllVariables') });
  assert.equal(r2, true, '有读变量入口的状态栏应放行');
  assert.equal(warned.length, 1, '缺 stat_data 路径应记 🚨');
  // 完整写法 → 放行不告警
  const okHtml = '<!DOCTYPE html><html><head></head><body><span id="v1"></span><script>async function init(){ await waitGlobalInitialized("Mvu"); populateCharacterData(); eventOn(Mvu.events.VARIABLE_UPDATE_ENDED, v => populateCharacterData(v)); } function populateCharacterData(v){ const a = v || getAllVariables(); $("#v1").text(_.get(a, "stat_data.x", 0)); } $(errorCatched(init));</script></body></html>';
  const cl3 = {};
  assert.equal(check(cl3, '[美化]MVU状态栏', { findRegex: '/<StatusPlaceHolderImpl\\/>/g', markdownOnly: true, promptOnly: false, replaceString: okHtml }), true, '标准状态栏放行');
  assert.equal(warned.length, 1, '标准状态栏不应告警');
  // 非状态栏 / 早退路径必须返回 true（否则调用方当拒收）
  assert.equal(check({}, '[界面]正文美化', { findRegex: '/<story>/g', markdownOnly: true, promptOnly: false, replaceString: staticHtml }), true, '非状态栏正则不检');
  assert.equal(check({}, '[美化]MVU状态栏', { findRegex: '/<StatusPlaceHolderImpl\\/>/g', markdownOnly: true, promptOnly: false, replaceString: '<div>x</div>' }), true, '非完整HTML文档不检');
  assert.equal(check({}, '[美化]MVU状态栏', null), true, '空对象不检');
  assert.match(v329, /if \(_provided\.replaceString !== undefined && !_checkStatusBarMvu\(changeLog, regexName, _merged\)\) \{\s*return _didModify;/, '更新路径：状态栏无读变量入口应拒收且不落盘');
  assert.match(v329, /if \(!_checkStatusBarMvu\(changeLog, regexName, _newRx\)\) \{\s*return _didModify;/, '新建路径：状态栏无读变量入口应拒收且不落盘');
  // 路由：用户提"状态栏"或卡里有 MVU 资产但缺第8条 → 无视 _bigTask 直接给完整规范（治"检查一遍然后做MVU"只拿精简版）
  assert.match(v329, /const _mvuFullSpec = _bigTask \|\| \/状态栏\/\.test\(intentText\) \|\| \(hasMvuAssets && !_hasSbRx\);/, 'MVU 完整规范路由应覆盖状态栏缺失场景');
  assert.match(v329, /mvuIntent \? \(_mvuFullSpec \? mvuSpecBlock : MVU_SPEC_L1\) : mvuBrief/, 'MVU 规范注入应使用 _mvuFullSpec');
  // 状态栏提示词已还原：不得残留 3.0.14 早期的骨架注入
  assert.doesNotMatch(v329, /MVU_STATUS_BAR_SKELETON/, '状态栏骨架注入已按用户要求还原');
  assert.doesNotMatch(v329, /状态栏视觉定位/, '状态栏视觉定位文案已按用户要求还原');
}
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
  // ★3.1.12：详情条目展开的自动滚动整段移除——展开/收起一律不动滚动位置
  assert.ok(!v329.includes('body.__cwEntryAutoScroll'), '不应保留条目展开的自动滚动监听');
  assert.match(v329, /focus\(\{ preventScroll: true \}\)/, '搜索框焦点恢复不应引发滚动');
}
assert.match(v329, /禁止新建重复条目——用 ::: rename 原条目名 → 期望名/, '名单不匹配的打回指令应要求改名而非新建');

// ===== 3.1.0：大卡输出被 4096 锁死 + 插件注入不可用 =====
// ① 生成参数必须集中构造，且 max_tokens 只能经 custom_api 透传（酒馆助手 GenerateConfig 只认 custom_api）
assert.doesNotMatch(v329, /max_tokens: typeof p\.max_tokens/, '顶层 max_tokens 会被酒馆助手丢弃，不得再平铺');
assert.doesNotMatch(v329, /const TAVERN_GENERATION_PARAMS = \{[\s\S]{0,300}?max_tokens/, 'TAVERN_GENERATION_PARAMS 不应再含 max_tokens');
assert.match(v329, /function _cwBuildGenParams\(opts\)/, '应集中构造生成参数');
assert.match(v329, /gp\.custom_api = \{ max_tokens: lim \}/, '输出上限必须经 custom_api.max_tokens 透传');
assert.match(v329, /const CW_OUTPUT_AUTO_FLOOR = 8192;/, '「预设偏低」提示阈值常量应保留');
assert.equal((v329.match(/genParams = _cwBuildGenParams\(\{?/g) || []).length, 2, 'callAI 与 callAIStream 都应走统一构造点');
assert.match(v329, /let genParams = _cwBuildGenParams\(/, 'callAI 的参数变量需可被 token 超限回退改写');
assert.match(v329, /_cwPromptOverrideTake/, '应有一次性提示词覆盖取用');
assert.match(v329, /window\.__cwEmptyRetry/, '正文为空重试要留证据');
assert.match(v329, /_cwIsTokenLimitError\(_capErr\)/, 'max_tokens 超模型能力时应自动退回跟随预设重试');
assert.match(v329, /responseLength: lim > 0 \? lim : null/, '原生管线通道应用 responseLength 传输出上限');
// ② 插件注入桥：extensionPrompts 必须进写卡器提示词
assert.match(v329, /function _cwPluginInjections\(/, '应有插件注入收集器');
assert.match(v329, /ctx\.extensionPrompts|\beps = ctx && ctx\.extensionPrompts/, '应读取酒馆 extensionPrompts');
assert.match(v329, /promptForGen = String\(prompt\) \+ _plug\.text/, '插件注入应拼到本轮 user 消息末尾');
assert.match(v329, /user_input: promptForGen/, '流式/直连 generate 应使用接入插件后的提示词');
assert.match(v329, /content: promptForGen/, 'generateRaw 应使用接入插件后的提示词');
assert.match(v329, /const CW_GEN_ROUTE_KEY = 'szxq_gen_route';/, '应有生成通道选择（直连/酒馆原生管线）');
assert.match(v329, /if \(_nativeFirst\) \{/, '原生管线模式应优先走 generateQuietPrompt');
assert.match(v329, /if \(\/\\u005Eszxq_\/i|if \(\/\^szxq_\/i/, '写卡器自身注入键不得回流');
assert.match(v329, /const _sendGenBoxHtml = |function _sendGenBoxHtml\(/, '发送内容面板应有生成设置块');
assert.match(v329, /_sendGenBoxHtml\(\) \+/, '生成设置块应渲染进发送面板');
assert.match(v329, /id="cwOutTokensSel"/, '应有单次输出上限下拉');
assert.match(v329, /id="cwPlugBridgeBtn"/, '应有插件注入开关');
// ③ 截断要明示 + 变量标签块也要判截断
assert.match(v329, /window\.__cwLastTruncation = \{/, '截断应记录到全局诊断对象');
assert.match(v329, /📏【长度上限】当前单次输出上限/, '截断应给用户明示上限并给建议');
assert.ok(v329.includes("['<UpdateVariable', '</UpdateVariable>']"), '未闭合的 <UpdateVariable> 也应判截断');
assert.match(v329, /trunc\.closeTag/, '标签类兜底应补配对闭合标签');
assert.match(v329, /const v = _cwLsRead\(CW_PLUGIN_BRIDGE_KEY, '1'\)/, '插件注入默认开启（否则用户永远看不到插件）');
// ===== 3.1.1：上限阶梯 / 学到的模型上限 / raw 优先 / 禁止多通道级联 =====
assert.match(v329, /const CW_MODEL_CAP_KEY = 'szxq_model_out_cap';/, '应记录模型实测输出上限');
assert.match(v329, /function _cwCapLadder\(lim\)/, '应有上限阶梯');
assert.match(v329, /function _cwLearnCap\(n, rejected\)/, '成功档位应可记忆（且必须带被拒证据）');
assert.match(v329, /let _ladder = _cwBuildLadder\(_seed\);/, 'callAI 主通道应走上限阶梯');
assert.match(v329, /if \(_cwIsTokenLimitError\(_capErr\) && _i < _ladder\.length - 1\)/, '上限错误只在同一通道内降档，不换通道');
assert.match(v329, /const _apiLevelFail = /, '应识别 API 层失败并禁止多通道级联');
assert.match(v329, /if \(!_apiLevelFail\) \{/, 'API 层失败时跳过中间通道级联');
assert.match(v329, /const _preferRaw = /, '应支持确认被压上限后优先 raw 通道');
assert.match(v329, /const CW_PREFER_RAW_KEY = 'szxq_prefer_raw';/, 'raw 优先偏好需持久化');
// ★v318 一次完成（329.59 兼容）：默认开，禁用 plan 采纳 / 逐步循环 / 自动修正轮
{
  // ★v319 默认对齐 329.59：请求层把 max_tokens 抬到保底 32768（4h/4c/4n 65536）
{
  assert.ok(v329.includes('? 65536 : 32768'), '保底必须与 329.59 一致：4h/4c/4n 65536，其余 32768');
  assert.ok(v329.includes("if (_v < _floor) { body[k] = _floor; floored = _floor; }"), '只加不减：低于保底必须抬到保底');
  assert.ok(v329.includes("else if (_learned > 0 && _v > _learned)"), '有实测上限时必须收敛到实测值');
  assert.ok(v329.includes("const CW_OUTPUT_TOKENS_KEY = 'szxq_output_tokens'"), '上限键必须存在');
  assert.match(v329, /_cwLsRead\(CW_OUTPUT_TOKENS_KEY, 'follow'\)/, '默认档位必须是 follow（与 329.59 一致：完全不改请求）');
  assert.ok(v329.includes("if (pref === 'follow') return 0;"), '跟随预设档位必须不写 custom_api');
}
assert.ok(!v329.includes('szxq_single_shot') && !v329.includes('单次完成模式'), '3.1.11：不应保留一次完成特例（与 329.59 行为一致，交给原生 Agent 流程）');
}
assert.ok(v329.includes('info.providerCapChars = Math.round'), '续写时应记录服务端固定长度砍断的实测字符数');
assert.match(v329, /📏【服务端砍断】/, '服务端砍断应给用户明示');
{
  // 行为断言：_cwBuildGenParams 在三种偏好下生成的对象（切出纯函数 + 打桩依赖后实际执行）
  const fn = new Function(
    'TAVERN_GENERATION_PARAMS', '_cwLsRead', '_cwPresetMaxTokens', 'CW_OUTPUT_AUTO_FLOOR', 'CW_OUTPUT_TOKENS_KEY',
    'CW_MODEL_CAP_KEY', 'CW_CAP_LADDER_MIN',
    slice('function _cwOutputTokenPref(', 'function _cwIsTokenLimitError(') + '\nreturn { _cwOutputTokenPref, _cwOutputTokenLimit, _cwBuildGenParams, _cwEffectiveMaxTokens, _cwCapLadder };'
  );
  // _cwLsRead 打桩：上限偏好键返回 pref，模型上限键返回 learned
  const lsRead = (pref, learned) => (key, dft) => key === 'szxq_output_tokens' ? pref : (key === 'szxq_model_out_cap' ? String(learned || '') : dft);
  const mk = (pref, preset, learned) => fn({ temperature: 1, top_p: 0.9 }, lsRead(pref, learned), () => preset, 8192, 'szxq_output_tokens', 'szxq_model_out_cap', 2048);
  const follow = mk('follow', 4096);
  assert.equal(follow._cwOutputTokenLimit(), 0, 'follow 模式不应覆盖');
  assert.equal(follow._cwEffectiveMaxTokens(), 4096, 'follow 模式生效值应为酒馆预设');
  assert.ok(!follow._cwBuildGenParams().custom_api, 'follow 模式不应传 custom_api');
  const auto = mk('auto', 4096);
  assert.equal(auto._cwOutputTokenLimit(), 8192, '★v313 auto 在预设偏小时必须抬到地板 8192（否则被预设的 4092/4096 钉死）');
  assert.equal(auto._cwBuildGenParams().custom_api.max_tokens, 8192, 'auto 抬升时应把 8192 写进 custom_api');
  assert.equal(auto._cwEffectiveMaxTokens(), 8192, '面板生效值必须与实际请求一致');
  const autoBig = mk('auto', 8192);
  assert.equal(autoBig._cwOutputTokenLimit(), 0, '预设已 ≥ 地板时 auto 仍真跟随预设（不覆盖）');
  assert.ok(!autoBig._cwBuildGenParams().custom_api, '预设够大时不应传 custom_api');
  const big = mk('16384', 4096);
  assert.equal(big._cwBuildGenParams().custom_api.max_tokens, 16384, '手动档应按所选值透传');
  assert.ok(!big._cwBuildGenParams({ noCap: true }).custom_api, 'noCap 时不应覆盖（避免超模型能力反复失败）');
  assert.equal(auto._cwBuildGenParams().temperature, 1, '采样参数应保留');
  // ★v3.1.3 行为断言：learned 只在"撞过一档"后才生成，且高于它时按其收敛
  const learnedAuto = mk('auto', 300, JSON.stringify({ cap: 4096, rejected: 8192, at: Date.now() }));
  assert.equal(learnedAuto._cwOutputTokenLimit(), 4096, '预设 300 要抬到地板，但已知实测 4096 更低 → 按 4096');
  assert.equal(learnedAuto._cwEffectiveMaxTokens(), 4096, 'auto 生效值应… 与 learned 对齐');
  const manualBigger = mk('16384', 300, JSON.stringify({ cap: 4096, rejected: 8192, at: Date.now() }));
  assert.equal(manualBigger._cwOutputTokenLimit(), 16384, '手动档不受学到的上限限制（用户显式选择优先）');
  assert.equal(JSON.stringify(mk('auto', 300)._cwCapLadder(16384)), JSON.stringify([16384, 8192, 4096, 2048, 0]), '阶梯应逐级折半并以 0（跟随预设）收尾');
  assert.equal(JSON.stringify(mk('auto', 300)._cwCapLadder(0)), JSON.stringify([0]), '无上限时阶梯只有 0');
}

// ===== 3.1.2：默认跟随预设（对齐 329.59 实机行为）+ 流式补阶梯 =====
assert.match(v329, /if \(pref === 'follow'\) return 0;/, 'follow（旧值）仍应等价于不覆盖酒馆预设上限');
assert.match(v329, /async function _cwGenerateWithLadder\(/, '应抽出共用的上限阶梯执行器');
assert.match(v329, /const _r = await _cwGenerateWithLadder\(promptForGen, genParams, _cwReqDiag/, 'callAI 主通道应复用共用阶梯');
assert.match(v329, /generate\(stream→ladder\)/, '流式撞上限应在同通道降档重试，不落 callAI 整条回退链');
assert.match(v329, /自动（不低于 8192）/, '面板 auto 文案应说明不会被预设的小值锁死');
assert.match(v329, /仅作背景参考/, '注入桥文案应降级为参考信息（不得抢输出协议优先级）');
assert.match(v329, /一律以输出协议为准/, '注入桥应明确冲突时以写卡器协议为准');
assert.match(v329, /rows\.sort\(function\(a, b\) \{ return a\.score - b\.score; \}\);/, '注入应按贴近度（depth）排序，近的在前');
assert.ok(v329.includes(`_sgOn('macros') && /(\\{\\{|宏|getvar`), '宏规范应恢复提及门控（不再无条件注入）');
assert.match(v329, /const _ctxN = _cwGenCtx\(\);/, '原生管线应经 ST 上下文取 generateQuietPrompt');
assert.match(v329, /_cwBuildGenParams\(\{ limit: _cwOutputTokenLimit\(\), noCap: false \}\)/, '图片视觉通道也应走统一上限策略');
assert.ok(v329.includes('capReq: _streamCap'), '流式诊断应记录实际请求上限（capReq），与阶梯分支字段对齐');
assert.ok(v329.includes('_lrq.ok = true'), '流式成功应把 ok 写进 __cwLastReq，不再是 ok:null');
// ★v3.1.25 反馈批次：超时可调 / 重试开关 / 更新日志 / 预览默认折叠
assert.ok(v329.includes('szxq_gen_timeout_sec'), '生成超时应可配并持久化');
assert.ok(v329.includes('szxq_auto_retry'), '出错自动重试开关应持久化');
assert.match(v329, /id="cwGenTimeoutSel"/, '生成设置应有超时下拉');
assert.match(v329, /id="cwAutoRetryBtn"/, '生成设置应有出错自动重试开关');
assert.match(v329, /function _cwShowChangelogModal/, '应有应用内更新日志弹窗');
assert.match(v329, /function _pvApplySectionCollapse/, '预览折叠应统一由 helper 应用');
assert.ok(v329.includes('szxq_pv_sec_collapsed_v1'), '预览段落折叠态应持久化');
assert.match(v329, /扩展 ' \+ _cwExtVersion\(\)/, '顶栏应显示扩展版本徽标');
assert.ok(!/if \(_cand > 0\) _cwLearnCap\(_cand\); else _cwLearnCap/.test(v329), '跟随预设成功不得写入 learned（否则 raw 兜底会被砍到预设值）');
{
  // ★v312 行为断言：共用阶梯真实执行——第一枪 8192 撞上限，第二枪 4096 成功，并记住上限
  const body = slice('function _cwLsRead(', 'function _cwGenCapDiag(') + '\n' +
    slice('async function _cwGenerateWithLadder(', 'async function callAI(');
  assert.ok(body.includes('async function _cwGenerateWithLadder'), '切片应包含共用阶梯函数');
  const runLadder = (stubGen, store, preset) => {
    const ls = {
      getItem: (k) => (Object.prototype.hasOwnProperty.call(store, k) ? String(store[k]) : null),
      setItem: (k, v) => { store[k] = String(v); },
    };
    const fn = new Function(
      'TAVERN_GENERATION_PARAMS', 'CW_OUTPUT_AUTO_FLOOR', 'CW_OUTPUT_TOKENS_KEY', 'CW_MODEL_CAP_KEY', 'CW_CAP_LADDER_MIN',
      'CW_TOKEN_LIMIT_ERR_RE', 'CW_PREFER_RAW_KEY', 'withTimeout', 'CALLAI_TIMEOUT_MS', 'generate',
      'cwExtractAIText', 'cwExtractAIReasoning', 'logWarn', '_cancelCurrentGeneration', 'window', 'localStorage', '_tavern', '_cwGenTimeoutMs',
      body + '\nreturn { _cwGenerateWithLadder, _cwCapLadder, _cwBuildGenParams, _cwBuildLadder, _cwStreamFirstLimit, _cwLearnedCap };'
    );
    return fn(
      { temperature: 1, top_p: 0.9 }, 8192, 'szxq_output_tokens', 'szxq_model_out_cap', 2048,
      /max_tokens|maximum context length|too large|超过|超出/i, 'szxq_prefer_raw',
      (p) => p, 300000, stubGen,
      (r) => (typeof r === 'string' ? r : (r && (r.content || r.text)) || ''),
      () => '', () => {}, () => {}, { __cwAbortRequested: false }, ls,
      () => ({ getContext: () => ({ chatCompletionSettings: { openai_max_tokens: typeof preset === 'number' ? preset : 300 } }) }),
      () => 300000,
    );
  };
  // ★3.1.15：follow 档不再写 learned（避免一次撞墙后全局限死），这里用显式档位验证学习逻辑
  const storeA = { szxq_output_tokens: '8192' };
  const callsA = [];
  const apiA = runLadder(async (args) => {
    callsA.push(args.custom_api ? args.custom_api.max_tokens : 0);
    if (callsA.length === 1) throw new Error('max_tokens is too large for this model');
    return 'OK-TEXT';
  }, storeA);
  const diagA = { at: Date.now(), channel: '', attempts: 0, capReq: 0, capUsed: 0 };
  let got = null;
  let thrown = null;
  // 手动档 8192：阶梯 8192 → 4096 → 2048 → 0
  await apiA._cwGenerateWithLadder('P', apiA._cwBuildGenParams({ limit: 8192 }), diagA, 'gid', (ms) => ms)
    .then((r) => { got = r; })
    .catch((e) => { thrown = e; });
  assert.equal(thrown, null, '降到 4096 成功后不应抛错');
  assert.deepEqual(callsA, [8192, 4096], '应只打两次：8192 失败后同通道降到 4096');
  assert.equal(got.text, 'OK-TEXT', '应返回成功档的文本');
  assert.equal(got.attempts, 2, '尝试次数应为 2');
  assert.equal(diagA.capRejected, 8192, '应记录被拒的上限');
  assert.equal(diagA.ok, true, '成功应标记 ok');
  const _capA = JSON.parse(storeA['szxq_model_out_cap']);
  assert.equal(_capA.cap, 4096, '应记住真正吃得住的上限 4096');
  assert.equal(_capA.rejected, 8192, '★v314 必须同时记下"被拒的证据值"，否则这格数据下次不采信');

  const storeB = {};
  const callsB = [];
  const apiB = runLadder(async (args) => {
    callsB.push(args.custom_api ? args.custom_api.max_tokens : 0);
    throw new Error('HTTP 401 Unauthorized');
  }, storeB);
  let thrownB = null;
  await apiB._cwGenerateWithLadder('P', apiB._cwBuildGenParams({ limit: 8192 }), {}, 'gid2', (ms) => ms)
    .catch((e) => { thrownB = e; });
  assert.ok(thrownB, '非上限类错误必须抛出');
  assert.deepEqual(callsB, [8192], '非上限类错误不得降档重试（否则又是一轮白花钱的请求）');

  // 默认（跟随预设）：不写 custom_api，只打一枪，cap=0
  const storeC = {};
  const callsC = [];
  const apiC = runLadder(async (args) => {
    callsC.push(args.custom_api ? args.custom_api.max_tokens : 0);
    return 'OK';
  }, storeC);
  const rC = await apiC._cwGenerateWithLadder('P', apiC._cwBuildGenParams({ limit: 0 }), {}, 'gid3', (ms) => ms);
  assert.deepEqual(callsC, [0], '跟随预设时只应发一次请求，且不带 custom_api');
  assert.equal(rC.text, 'OK');
  assert.equal(storeC['szxq_model_out_cap'], undefined, '跟随预设成功不得写 learned（否则 raw 兜底会被预设小值砍断）');

  // ★ 预设本身超模型能力（预设 8192、模型只吃 4096）：0 档被拒 → 用预设值继续降档
  const storeD = { szxq_output_tokens: 'auto' };
  const callsD = [];
  const apiD = runLadder(async (args) => {
    const cap = args.custom_api ? args.custom_api.max_tokens : 0;
    callsD.push(cap);
    // 0 档 = 跟随预设（预设 8192 本身超模型能力）→ 也拒；8192 拒；4096 可行
    if (cap === 0 || cap > 4096) throw new Error('max_tokens too large');
    return 'OK-4096';
  }, storeD, 8192);
  const rD = await apiD._cwGenerateWithLadder('P', apiD._cwBuildGenParams({ limit: 0 }), {}, 'gid4', (ms) => ms);
  assert.deepEqual(callsD, [0, 4096], '0 档被拒后应直接降到 4096：显式写预设值 = 0 档物理同值，不再重复一枪');
  assert.equal(rD.text, 'OK-4096');
  assert.equal(JSON.parse(storeD['szxq_model_out_cap']).cap, 4096, '降档成功后应记住 4096');

  // ★v312.1-a 流式撞上限后进阶梯（startIdx=1）：物理同值的档位（0 档 = 预设值 8192）必须跳过
  const storeE = { szxq_output_tokens: 'auto' };
  const callsE = [];
  const apiE = runLadder(async (args) => {
    const cap = args.custom_api ? args.custom_api.max_tokens : 0;
    callsE.push(cap);
    if (cap === 0 || cap > 4096) throw new Error('max_tokens too large');
    return 'OK-STREAM-SKIP';
  }, storeE, 8192);
  const diagE = {};
  const rE = await apiE._cwGenerateWithLadder('P', apiE._cwBuildGenParams({ limit: 0 }), diagE, 'gid5', (ms) => ms, 'generate(stream→ladder)', 1);
  assert.deepEqual(callsE, [4096], '流式失败后进阶梯应跳过与失败值物理同值的 0 档，第一枪就是 4096');
  assert.equal(rE.text, 'OK-STREAM-SKIP');
  assert.equal(rE.attempts, 1, 'attempts 只统计本阶梯实际发出的请求数');
  assert.equal(diagE.capReq, 4096, 'capReq 应记录实际第一枪的上限');

  // ★v312.1-e 所有档位都被跳过（预设太小，没有更低的档）→ 不重试，直接抛原始上限错误
  const storeK = {};
  const callsK = [];
  const apiK = runLadder(async (args) => {
    callsK.push(args.custom_api ? args.custom_api.max_tokens : 0);
    throw new Error('max_tokens too large, limit 300');
  }, storeK, 300);
  let thrownK = null;
  const diagK = {};
  await apiK._cwGenerateWithLadder('P', apiK._cwBuildGenParams({ limit: 0 }), diagK, 'gid8', (ms) => ms, 'generate(stream→ladder)', 1, new Error('max_tokens too large, limit 300'))
    .then(() => {}).catch((e) => { thrownK = e; });
  assert.deepEqual(callsK, [], '预设只有一档且已失败时不得再发等价请求');
  assert.equal(String(thrownK && thrownK.message), 'max_tokens too large, limit 300', '应把原始上限错误抛回上层');
  assert.equal(diagK.channel, 'generate(stream)', '一枪都没进阶梯时诊断不得记成 ladder');
  assert.equal(diagK.skippedAll, true, '应标记全部档位被跳过');

  // ★v312.1-b 预设远超模型能力且已学到实测上限：直接从 learned 起，不再每次从预设顶格重撞
  const storeF = { szxq_output_tokens: 'auto', szxq_model_out_cap: JSON.stringify({ cap: 4096, rejected: 8192, at: Date.now() }) };
  const callsF = [];
  const apiF = runLadder(async (args) => {
    callsF.push(args.custom_api ? args.custom_api.max_tokens : 0);
    return 'OK-LEARNED';
  }, storeF, 64000);
  const rF = await apiF._cwGenerateWithLadder('P', apiF._cwBuildGenParams({ limit: 0 }), {}, 'gid6', (ms) => ms);
  assert.deepEqual(callsF, [4096], '预设 64000 但实测上限 4096 时，应一枪打到 4096，不再撞 0 档/64000/32000…');
  assert.equal(rF.text, 'OK-LEARNED');

  // ★v312.1-c 用户把预设调回 ≤learned（说明预设本身已能用）→ 回到「真跟随预设」的 0 档
  const storeG = { szxq_output_tokens: 'auto', szxq_model_out_cap: JSON.stringify({ cap: 4096, rejected: 8192, at: Date.now() }) };
  const callsG = [];
  const apiG = runLadder(async (args) => {
    callsG.push(args.custom_api ? args.custom_api.max_tokens : 0);
    return 'OK-PRESET';
  }, storeG, 2048);
  await apiG._cwGenerateWithLadder('P', apiG._cwBuildGenParams({ limit: 0 }), {}, 'gid7', (ms) => ms);
  assert.deepEqual(callsG, [0], '预设 ≤ learned 时应回到不覆盖（0 档），不被 learned 顶替');

  // ★v312.1-d 流式首枪上限：预设过大且已学到实测值 → 首枪就用 learned；否则 0（真跟随预设）
  const apiH = runLadder(async () => 'X', { szxq_output_tokens: 'auto', szxq_model_out_cap: JSON.stringify({ cap: 4096, rejected: 8192, at: Date.now() }) }, 64000);
  assert.equal(apiH._cwStreamFirstLimit(), 4096, '预设 64000 > learned 4096 时，流式首枪应用 learned');
  const apiI = runLadder(async () => 'X', { szxq_output_tokens: 'auto', szxq_model_out_cap: JSON.stringify({ cap: 4096, rejected: 8192, at: Date.now() }) }, 2048);
  assert.equal(apiI._cwStreamFirstLimit(), 4096, '★v313 预设 2048 偏小，先抬地板再被实测 4096 收敛');
  const apiJ = runLadder(async () => 'X', { szxq_output_tokens: 'auto' }, 300);
  assert.equal(apiJ._cwStreamFirstLimit(), 8192, '★v313 预设 300 时首枪必须是地板 8192，不再照抄 300');

  // ★v317 新默认：不设上限（inf）——不写 custom_api、只发一枪、并开启"删字段"开关
  const storeInf = {};
  const callsInf = [];
  const apiInf = runLadder(async (args) => {
    callsInf.push(args.custom_api && args.custom_api.max_tokens !== undefined ? args.custom_api.max_tokens : 0);
    return 'OK-INF';
  }, storeInf, 30000);
  assert.equal(apiInf._cwBuildLadder(0).length, 1, '不设上限模式不得生成降档阶梯（降档等于自己又设上限）');
  assert.equal(apiInf._cwBuildLadder(0)[0], 0, '不设上限模式只保留 0 档（不写 max_tokens）');
  const gpN = apiInf._cwBuildGenParams();
  assert.equal(gpN.custom_api, undefined, '不设上限模式不得写 custom_api.max_tokens');
  const rN = await apiInf._cwGenerateWithLadder('P', gpN, {}, 'gidN', (ms) => ms);
  assert.deepEqual(callsInf, [0], '不设上限模式只应发一次请求');
  assert.equal(rN.text, 'OK-INF');

  // ★v313 真机场景复现：预设 4092（用户实况"只能输出 4092"）+ auto → 首枪必须抬到 8192
  const storeM = { szxq_output_tokens: 'auto' };
  const callsM = [];
  const apiM = runLadder(async (args) => {
    const cap = args.custom_api ? args.custom_api.max_tokens : 0;
    callsM.push(cap);
    if (cap > 4092) throw new Error('max_tokens is too large, limit 4092');
    return 'OK-LONG';
  }, storeM, 4092);
  const gpM = apiM._cwBuildGenParams();
  assert.equal(gpM.custom_api.max_tokens, 8192, '预设 4092 时 auto 首枪应主动写 8192（不再被 4092 锁死）');
  const rM = await apiM._cwGenerateWithLadder('P', gpM, {}, 'gid9', (ms) => ms);
  assert.deepEqual(callsM, [8192, 4096, 2048], '撞顶后应逐档折半，直到模型吃得下');
  assert.equal(rM.text, 'OK-LONG');
  assert.equal(JSON.parse(storeM['szxq_model_out_cap']).cap, 2048, '★v313 只有"撞过一档后降档成功"才算实测上限');


  // ★v314 回归：localStorage 里遗留的裸数字（旧 bug 把预设值写成实测上限，用户预设 30000 却被钉在 4092）
  //   必须被当成"无证据"直接作废，而不是继续把上限压在 4092。
  const storeP = { szxq_model_out_cap: '4092' };
  const callsP = [];
  const apiP = runLadder(async (args) => {
    callsP.push(args.custom_api ? args.custom_api.max_tokens : 0);
    return 'OK-30000';
  }, storeP, 30000);
  assert.equal(apiP._cwLearnedCap(), 0, '旧格式裸数字必须作废（无被拒证据）');
  assert.equal(storeP['szxq_model_out_cap'], '', '旧格式应被清掉，不留残值');
  assert.equal(apiP._cwStreamFirstLimit(), 0, '预设 30000 且无实测上限时，auto 应真跟随预设（不再被 4092 钉住）');
  // ★v313 阶梯物理值去重：预设 4096 时 0 档（=4096）与 4096 显式档等价，不得连开两枪
  const apiN = runLadder(async () => 'X', {}, 4096);
  assert.deepEqual(apiN._cwBuildLadder(8192), [8192, 4096, 2048], '0 档与预设同值的档位应被去重（避免等价请求）');
}


// ===== 3.1.5：请求抓包 + 按 finish_reason 判定截断 =====
assert.match(v329, /window\.fetch = function\(input, init\)/, '应旁听真实请求（只读，不改请求体）');
assert.match(v329, /window\.__cwWireLast = rec;/, '应记录最近一次真实请求');
assert.ok(v329.includes('finish_reason'), '应解析响应里的 finish_reason');
assert.match(v329, /function _cwWireTruncated\(maxAgeMs\)/, '应把 finish_reason=length 当成截断信号');
assert.match(v329, /detectTruncation\(cur\) \|\| \(_wireCut/, '截断判定应是"语法判据 ∪ finish_reason"');
assert.ok(v329.includes("trunc.type === 'wire') break;"), '纯长度截断不得补闭合符（交给续写）');

// ===== 3.1.13：自动续写与主轮共用「流式传输」开关 =====
assert.match(v329, /const _contPrompt = buildContinuationPrompt\(cur, trunc\);/, '续写应复用同一个续写提示词构造点');
assert.match(v329, /typeof getStreamMode === 'function'/) && assert.match(v329, /getStreamMode\(\) !== 'off'/, '续写应读取主轮同一个流式开关');
assert.match(v329, /CwAI\.stream\(_contPrompt, \{ noPlugins: true \}\)/, '流式开时续写应走 CwAI.stream');
assert.match(v329, /cont = await CwAI\.call\(_contPrompt, \{ noPlugins: true \}\);/, '流式关/流式无产出时应回退非流式续写');
assert.ok(!v329.includes('cont = await CwAI.call(buildContinuationPrompt('), '续写不得再恒走非流式（3.1.12 及以前的问题）');
assert.ok(v329.includes("if (!handlers.noPlugins && typeof _cwPluginInjections === 'function')"), '流式路径应支持 noPlugins（续写不带插件注入）');
assert.match(v329, /window\.__cwContinueReq = _contDiag;/, '续写请求应留诊断（可核对 stream/streamed/fallback）');

// ===== 3.1.14：五个交互缺陷 =====
assert.ok(v329.includes("st.edge === 'right'") && v329.includes("st.edge === 'left'"), '悬浮图标应记录贴边锚定并在尺寸变化时重算');
assert.ok(v329.includes('edge: st.edge || null'), '贴边锚定应持久化');
assert.ok(v329.includes('function _cwGenBoxOpen') && v329.includes('cwGenBoxToggle'), '生成设置应可折叠');
assert.ok(v329.includes('function _cwMountStickyBar') || v329.includes('function _pvMountStickyBar'), '预览应有吸顶段标题条');
assert.ok(v329.includes('pvStickyBar'), '吸顶条应有稳定 id');
assert.ok(!v329.includes('.pv-section{background:var(--surface);border:1px solid var(--line-soft);border-radius:var(--radius);padding:13px 15px;margin-bottom:11px;transition:all .2s cubic-bezier(.4,0,.2,1);position:relative;overflow:hidden}'), 'section 不能再 overflow:hidden（会让 h3 sticky 失效）');
assert.ok(v329.includes('.main.send-collapsed .send-content-panel{display:none}'), '桌面端应能收起发送内容栏');
assert.ok(v329.includes('__cwHScrollBound'), '快捷条应绑定滚轮/拖拽');
assert.ok(v329.includes('is-scrollable'), '快捷条溢出态应有可滚提示');

assert.ok(v329.includes('__cwStreamVsGen'), '流式全文优先应有长度诊断');
assert.ok(v329.includes('String(_streamFullText).trim().length > String(finalText'), '流式累积全文更长时应优先采用');

assert.ok(v329.includes('__cwSwipeNavBound'), '滑动手势应绑在 document 上（UI 重建不丢）');
assert.ok(v329.includes("doc.addEventListener('touchstart'"), '手势监听器应挂在 document');
assert.ok(v329.includes('const getMain = function'), '手势应惰性解析 .main');

assert.ok(v329.includes('(doc.defaultView || window).addEventListener(\'resize\', _updateState'), '快捷条 resize 刷新应使用 doc 自己的 window（pWin 未定义会中断绑定）');
assert.ok(!v329.includes("pWin.addEventListener('resize', _updateState)"), '不得再引用未定义的 pWin');

// ★3.1.15 截断检测：围栏内 ::: 排除 + 标签位置化判定（防"经常误报截断"）
{
  const body = 'const IDE_CONT_TAIL_LINES = 30;\n' +
    v329.slice(v329.indexOf('function detectTruncation('), v329.indexOf('function salvageUnclosedBlocks(')) +
    '\nreturn detectTruncation;';
  const detect = new Function(body)();
  const pad = '填充正文内容，用来越过 200 字的最小判定门槛。'.repeat(10);
  assert.equal(detect(pad + '\n```js\nconst a=1;\n```\n完成。'), null, '闭合围栏不应判截断');
  assert.equal(detect(pad + '\n```js\nconst a=1;').type, 'fence', '未闭合围栏应判截断');
  assert.equal(detect(pad + '\n::: upsert script:foo\n```js\nconst a=1;\n```\n:::'), null, '闭合操作块不应判截断');
  assert.equal(detect(pad + '\n::: upsert script:foo\n_action: append\nconst b=2;').type, 'opblock', '未闭合操作块应判截断');
  assert.equal(detect(pad + '\n写法示例：\n```\n::: upsert script:xx\n```\n以上是格式说明。'), null, '围栏内的 ::: 示例不算截断');
  assert.equal(detect(pad + '\n先写 <UpdateVariable>\n```json\n{"a":1}\n```\n再写 </UpdateVariable> 收尾。'), null, '最后出现的是闭标签就不算截断');
  const t7 = detect(pad + '\n开始更新变量：\n<UpdateVariable>\n<JSONPatch>');
  assert.equal(t7 && t7.type, 'tag', '未闭合变量标签应判截断');
}

// ===== 3.1.26：PC 左栏滚轮 / 思考持久化 / 消息导航 / 分区吸顶 / 导入导出集中 / 聊天记录导入 =====
// ① PC 左栏单一滚动容器（旧结构只有 .cw-send-cols 内部滚，滚轮落在生成设置上无效）
assert.match(v329, /@media\(min-width:901px\)\{\.send-content-panel \.cw-send-panel\{overflow-y:auto/, 'PC 左栏应改为面板级滚动');
assert.match(v329, /\.send-content-panel \.cw-send-cols\{flex:0 0 auto;min-height:0;overflow:visible\}/, 'PC 下内部列应放开高度、不再自滚');
assert.match(v329, /\.send-content-panel \.cw-send-tabs\{position:sticky;top:0/, 'PC 分类标签应吸顶');
assert.match(v329, /\.send-content-panel \.cw-send-foot\{position:sticky;bottom:0/, 'PC 底部操作条应吸底');
// ② 流式思考必须随最终返回值落盘（旧 return 只取 _reasoningRaw，实时 _realtimeLast 被丢）
assert.match(v329, /const _finalReasoningOut = \(_reasoningRaw && String\(_reasoningRaw\)\.trim\(\)\) \? String\(_reasoningRaw\)\.trim\(\)\s*:\s*\(\(_realtimeLast \|\| ''\)\.trim\(\) \|\| \(_coreReasoningDone \|\| ''\)\.trim\(\)\);/, '思考返回值应回退实时帧与核心完成事件');
assert.match(v329, /return \{ text: finalText\.trim\(\), reasoning: _finalReasoningOut, streamed: !!_realStreamed \};/, 'callAIStream 成功返回应使用兜底后的 reasoning');
// ③ 消息导航：目录弹层 + 相邻跳转 + 箭头带横线图标
assert.match(v329, /id="msgNavBtn"/, '应有消息目录按钮');
assert.match(v329, /id="msgNavPopover"/, '应有消息目录弹层');
assert.match(v329, /id="prevMsgBtn"/) && assert.match(v329, /id="nextMsgBtn"/, '应有上一条/下一条按钮');
assert.match(v329, /arrowToTop:/); assert.match(v329, /arrowToBottom:/, '顶/底图标应为箭头带横线语义');
assert.match(v329, /function _cwBuildMsgNav\(/, '消息目录应由统一 builder 渲染');
assert.match(v329, /cw-msg-flash/, '跳转后应闪烁定位目标消息');
// ④ 消息分区标题吸顶（bubble 与 cp-section 的 overflow:hidden 必须放开，否则 sticky 失效）
assert.match(v329, /\.cp-section-header\{[^}]*position:sticky;top:0;z-index:4/, '分区标题应 sticky 吸顶');
assert.match(v329, /\.chat-msg\.assistant \.bubble\{overflow:visible\}/, '助手气泡 overflow 应放开以允许 sticky');
assert.match(v329, /\.cp-section\{margin:2px 0;border-radius:var\(--radius-sm\);overflow:visible\}/, '分区容器 overflow 应放开');
// ⑤ 导入导出集中到预览头部 + 横箭头出入图标
assert.match(v329, /id="importCardJsonBtn"/, '预览头部应有导入角色卡按钮');
assert.match(v329, /id="exportCardJsonBtn"/, '预览头部应有导出角色卡按钮');
assert.match(v329, /id="importLogBtn"/, '更多菜单应有导入聊天记录入口');
assert.match(v329, /importArrow:/); assert.match(v329, /exportArrow:/, '应有横箭头出入图标');
// ⑥ 聊天记录导入：文件读取 + 覆盖确认 + 恢复三数组/卡片/进度 + 重渲染落盘
assert.match(v329, /function importChatLogs\(/, '应有聊天记录导入函数');
assert.match(v329, /uiConfirm\('导入将覆盖当前会话的聊天记录/, '导入覆盖前必须二次确认');
assert.match(v329, /setCurrentMessages\(_cardMsgs\)/, '导入消息应经统一会话写入器恢复');
assert.match(v329, /rerenderChatMessages\(\)/, '导入后应重渲染消息');
assert.match(v329, /saveToStorage\(\)/, '导入后应持久化');
// ⑦ 版本号三处同步
assert.equal(v329.match(/const CW_EXT_VERSION = '([^']+)'/)[1], '3.1.66', '基线自身版本号应保持 3.1.66');
// 版本号以 package.json 为唯一真源：meta.js 里的 CW_EXT_VERSION 必须与之逐字一致（发布 bump 时不用改测试）
const pkg = JSON.parse(await read('package.json'));
assert.match(
  await read('src/core/meta.js'),
  new RegExp("export const CW_EXT_VERSION = '" + pkg.version.replace(/\./g, '\\.') + "'"),
  'meta.js 的 CW_EXT_VERSION 应与 package.json 版本一致（当前 ' + pkg.version + '）'
);
assert.ok(index.includes("'" + pkg.version + "'"), '入口版本兜底应与 package.json 一致（当前 ' + pkg.version + '）');
assert.equal(manifest.version, pkg.version, 'manifest 版本应与 package.json 一致（当前 ' + pkg.version + '）');

// 入口里的静态 import/export-from 必须能落到真实文件：ST 用 <script type="module" src=".../index.js">
// 注入入口，相对说明符是相对 index.js 自身解析的（真机踩过 ./patch/ → 404 的坑）。
for (const m of index.matchAll(/from\s+'(\.\/[^']+)'/g)) {
  const rel = m[1].replace(/^\.\//, '');
  const exists = await read(rel).then(() => true, () => false);
  assert.ok(exists, '入口静态导入的相对路径必须存在：' + m[1] + '（相对扩展根目录）');
}

// ===== 3.1.46：去掉黄色暂停 UI + 长按真正停止 =====
assert.doesNotMatch(v329, /svgIcon\('stop', 16, 'stop-icon'\)/, '生成中不再注入黄色暂停方块图标');
assert.doesNotMatch(v329, /\.btn-send\.is-aborting\{background:linear-gradient\(135deg,var\(--amber\)/, 'is-aborting 不再使用琥珀黄渐变脉冲');
assert.match(v329, /_cwAbortWatchdog/, '应有长按停止看门狗变量');
assert.match(v329, /_tavernFn\('stopAllGeneration'\)/, 'requestAbort 应无条件兜底 stopAllGeneration');
assert.match(v329, /_tavernFn\('stopGeneration'\)/, 'requestAbort 应兜底 ST 原生 stopGeneration');
assert.match(v329, /clearTimeout\(_cwAbortWatchdog\)/, '生成 finally 应清除停止看门狗');
assert.match(v329, /setGenerating\(false\)/, '看门狗应能强制复位生成状态');

// ===== 3.1.47：豆包风胶囊 composer + ⊕ 底部图标网格面板（全端统一、控件全收纳）=====
assert.match(v329, /id="cwPlusSheet"/, '应有加号底部面板根容器');
assert.match(v329, /id="cwSheetMask"/, '应有面板遮罩');
assert.match(v329, /id="cwSheetClose"/, '应有面板关闭钮');
assert.match(v329, /id="cwSheetStatus"/, '应有面板状态行（阶段/保存）');
assert.match(v329, /id="cwSheetGridCore"/, '应有输入与附件网格');
assert.match(v329, /id="cwSheetGridAgent"/, '应有 Agent 动作网格');
assert.match(v329, /id="cwSheetGridTop"/, '应有卡片与发送网格');
assert.match(v329, /function _cwInjectPlusSheetStyle\(/, '应有面板样式注入函数');
assert.match(v329, /function _cwMigrateToPlusSheet\(/, '应有控件迁移函数');
assert.match(v329, /function _cwOpenPlusSheet\(/, '应有打开面板函数');
assert.match(v329, /function _cwClosePlusSheet\(/, '应有关闭面板函数');
assert.match(v329, /function _cwTogglePlusSheet\(/, '应有切换面板函数');
assert.match(v329, /function _cwBindPlusSheet\(/, '应有面板交互绑定函数');
assert.match(v329, /_cwMigrateToPlusSheet\(\)/, 'bindEvents 应调用迁移（每次渲染幂等）');
assert.match(v329, /move\('thinkToggleBtn',\s*core\)/, '深度思考应迁入核心网格');
assert.match(v329, /move\('refToggleBtn',\s*core\)/, '资料优先应迁入核心网格');
assert.match(v329, /move\('contextMeter',\s*core\)/, '上下文仪表应迁入核心网格');
assert.match(v329, /move\('attachMenu',\s*core\)/, '附件菜单应迁入核心网格');
assert.match(v329, /move\('ctxActions',\s*agent\)/, 'Agent 动作条应整体迁入动作网格');
assert.match(v329, /move\('sendExpandBtn',\s*top\)/, '发送内容应迁入顶栏操作网格');
assert.match(v329, /move\('saveBtn',\s*top\)/, '写入酒馆应迁入顶栏操作网格');
assert.match(v329, /move\('importCardTopBtn',\s*top\)/, '导入角色卡应迁入顶栏操作网格');
assert.match(v329, /move\('phaseLabel',\s*status\)/, '阶段百分比应迁入状态行');
assert.match(v329, /move\('saveState',\s*status\)/, '保存状态应迁入状态行');
assert.match(v329, /_cwTogglePlusSheet\(\)/, '⊕ 点击应切换底部面板');
assert.match(v329, /classList\.toggle\('has-text'/, '输入内容应切换 composer has-text 态');
assert.match(v329, /\.cw-plus-sheet\{position:fixed/, '面板应为 fixed 底部 sheet');
assert.match(v329, /translateY\(102%\)/, '面板应有底部上滑初始位移');
assert.match(v329, /#cwPlusSheet \.ctx-actions\{display:grid/, 'Agent 动作条在面板内应重绘为网格');
assert.match(v329, /grid-template-columns:repeat\(4,1fr\)/, '网格应为 4 列图标布局');
assert.match(v329, /#cwPlusSheet \.attach-menu\{position:static/, '附件菜单在面板内应改为静态网格');
assert.match(v329, /v: '3\.1\.47'/, '应用内更新日志应有 3.1.47 条目');

// ===== 3.1.48：编辑用户消息截断后续 + 豆包风长方形圆角 composer =====
// 编辑靠前用户消息点 ↑（修改并重试）必须无条件截断该消息之后全部内容
assert.match(v329, /★3\.1\.48 修复：编辑靠前的用户消息/, '应有 3.1.48 编辑截断修复注释');
assert.match(v329, /firstAiAfter/, 'regenerateAnswerBelow 应计算其后第一条 AI 回复用于快照回滚');
assert.match(v329, /_hasTrailing/, '应判断该用户消息之后是否存在消息');
assert.match(v329, /msgs\.length = userIdx \+ 1/, '编辑用户消息重试应截断到该用户消息（保留本条、删除其后全部）');
assert.match(v329, /clearSnapshotsAfter\(userIdx\)/, '截断后应清理该用户消息之后的快照');
// 主 composer 豆包化：上下结构 / 长方形圆角 / 粗圆圈 ⊕ / 行数分档 / 展开面板
assert.match(v329, /function _cwAutoGrowComposer\(/, '应有 composer 行数分档自适应函数');
assert.match(v329, /function _cwInitComposerExpand\(/, '应有展开功能幂等初始化函数');
assert.match(v329, /function _cwOpenComposerExpand\(/, '应有展开大面板函数');
assert.match(v329, /function _cwCloseComposerExpand\(/, '应有收起大面板函数');
assert.match(v329, /function _cwToggleComposerExpand\(/, '应有展开/收起切换函数');
assert.match(v329, /cwComposerExpandBtn/, '应有文本区右上角展开按钮（运行时创建）');
assert.match(v329, /cwComposerExpandMask/, '应有展开态遮罩（运行时创建）');
assert.match(v329, /_cwInitComposerExpand\(\)/, 'bindEvents 渲染后应初始化展开功能');
assert.match(v329, /_cwAutoGrowComposer\(_inputEl\)/, 'textarea input 自适应应接入分档函数');
assert.match(v329, /\.composer\{display:flex;flex-direction:column/, 'composer 应为文本区+按钮行的上下结构');
assert.match(v329, /border-radius:22px/, 'composer 应为长方形圆角（非 999 全胶囊）');
assert.match(v329, /\.composer #chatAttachBtn\{width:36px;height:36px;border-radius:50%;border:2\.4px solid var\(--ink\)/, '⊕ 应为粗描边圆圈');
assert.match(v329, /stroke-width:2\.8/, '⊕ 加号应加粗');
assert.match(v329, /\.composer\.can-expand \.cw-composer-expand\{display:inline-flex/, '达到 3 行应显示展开按钮');
assert.match(v329, /MAX_LINES = 3/, '内嵌态最多 3 行');
assert.match(v329, /over \? 'auto' : 'hidden'/, '超过 3 行时文本区内部滚动');
assert.match(v329, /#composer\.is-expanded\{position:fixed/, '展开态应为 fixed 大编辑面板');
assert.match(v329, /#composer\.is-expanded \.chat-input\{flex:1 1 auto/, '展开态 textarea 应弹性填满');
assert.match(v329, /v: '3\.1\.48'/, '应用内更新日志应有 3.1.48 条目');

// ===== 3.1.49：展开态对齐手机豆包（隐藏 ⊕ / 移动近全屏 / 细滚动条） =====
assert.match(v329, /#composer\.is-expanded #chatAttachBtn\{display:none\}/, '展开态应隐藏 ⊕，只留蓝色 ↑');
assert.match(v329, /_cwOpenComposerExpand/, '应有展开入口函数（3.1.51 FLIP）');
assert.match(v329, /#composer\.is-expanded\{left:0;right:0;top:0;bottom:0;width:100%;height:auto/, '移动展开应相对聊天栏 top/bottom 填满（height:auto）');
assert.match(v329, /::-webkit-scrollbar\{width:5px\}/, '超 3 行滚动应显示细滚动条');
assert.match(v329, /v: '3\.1\.49'/, '应用内更新日志应有 3.1.49 条目');
assert.match(v329, /cw-composer-fullscreen/, '展开时应使用全屏 class 解除移动栏 transform 包含块');
assert.doesNotMatch(v329, /cw-composer-fullscreen \.chat-panel\{transform:none/, '3.1.53 起移动展开不得解除 .chat-panel transform（否则聊天栏横向跳走）');
assert.match(v329, /classList\.add\('cw-composer-fullscreen'\)/, '打开展开时应加全屏 class');
assert.match(v329, /classList\.remove\('cw-composer-fullscreen'\)/, '收起展开时应移除全屏 class');
assert.match(v329, /#composer\.is-expanded \.cw-composer-expand\{top:10px;right:12px\}/, '移动展开钮应固定文本区右上（composer 顶部在顶栏下方）');

// ===== 3.1.51：FLIP 原地动画 + 收起钮遮挡修复 =====
assert.match(v329, /_cwFlipAnimate/, '应有 WAAPI FLIP 动画函数');
assert.match(v329, /__cwFlipAnim/, '应记录当前 FLIP 动画句柄以便打断');
assert.match(v329, /composer\.animate\(/, '应使用 WAAPI animate 驱动几何变形');
assert.match(v329, /_cwFlipMountRoot/, '应有遮罩挂载根解析函数');
assert.match(v329, /closest\('\.app'\)/, '遮罩应挂到 .app 堆叠上下文');
assert.match(v329, /is-closing/, '收起应保留 is-closing 状态标记');
assert.match(v329, /function _cwFinishComposerClose\(/, '应有收起收尾函数');
assert.match(v329, /__cwFlipTimer/, '应有 FLIP 兜底定时器');
assert.match(v329, /composer\.style\.position = ''/, 'FLIP 清理必须清空内联 position，避免收起后残留 fixed 导致目标测量错误');
assert.match(v329, /prefers-reduced-motion/, '应尊重减少动态偏好');
assert.match(v329, /#composer\.is-expanded \.chat-input\{flex:1 1 auto;height:auto !important;min-height:0;overflow-y:auto;padding:10px 46px 4px 14px\}/, '展开态文本右侧应预留收起钮空间');
assert.match(v329, /#composer\.is-expanded \.cw-composer-expand\{top:10px;right:12px;z-index:6/, '展开态收起钮应提层固定在文本右上');
assert.match(v329, /v: '3\.1\.51'/, '应用内更新日志应有 3.1.51 条目');

// ===== 3.1.52：移动竖屏分流判定（3.1.53 起移动动画改为底部锚定 FLIP，slide 函数已移除） =====
assert.match(v329, /function _cwIsMobileComposer\(/, '应有移动竖屏判定函数');
assert.match(v329, /max-width:480px/, '移动判定应与 CSS 媒体查询一致');
assert.match(v329, /_cwIsMobileComposer\(\)\) \{/, 'open/close 应按移动判定分流');
assert.match(v329, /v: '3\.1\.52'/, '应用内更新日志应保留 3.1.52 条目');

// ===== 3.1.53：移动展开聊天区不动 + 输入栏向上扩展 =====
assert.match(v329, /function _cwMobileComposerContext\(/, '应有移动聊天栏上下文（相对坐标/占位容器）函数');
assert.match(v329, /closest\('\.chat-panel'\)/, '移动展开应定位 .chat-panel 包含块');
assert.match(v329, /closest\('\.chat-input-area'\)/, '移动展开应定位 .chat-input-area 占位容器');
assert.match(v329, /function _cwLockMobileInputArea\(/, '应有输入区占位锁定函数');
assert.match(v329, /function _cwUnlockMobileInputArea\(/, '应有输入区占位解锁函数');
assert.match(v329, /cia\.style\.height = cia\.__cwLockedH \+ 'px'/, '展开期间应锁定 .chat-input-area 高度');
assert.match(v329, /rx - cr\.left/, '移动 FLIP 坐标应换算为相对 .chat-panel');
assert.match(v329, /typeof r\.x === 'number'/, '移动 rel 应兼容 _cwFlipRect 的 {x,y,w,h} 字段（修复字段名不匹配致 validM=false 动画被拦截）');
assert.doesNotMatch(v329, /function _cwSlideAnimate\(/, '3.1.53 起移除整页 slide 函数');
assert.match(v329, /v: '3\.1\.53'/, '应用内更新日志应有 3.1.53 条目');

// ===== 3.1.54：移动展开键盘保持 + 仅缩放按钮收起 =====
assert.match(v329, /btn\.addEventListener\('mousedown'/, '展开/收起钮应在 mousedown 阻止抢焦点，避免移动端键盘先收再弹');
assert.match(v329, /__cwTaFocusedBefore/, '应记录展开前输入框焦点状态，用于手势内保持键盘');
assert.match(v329, /ta\.focus\(\{ preventScroll: true \}\)/, '键盘已呼出时应在展开手势内同步保持焦点');
assert.match(v329, /doc\.activeElement !== ta/, '动画结束后仅在失焦时补 focus，避免重复弹键盘');
assert.doesNotMatch(v329, /mask\.addEventListener\('click', function \(\) \{ _cwCloseComposerExpand/, '遮罩点击不得再触发收起（展开态仅缩放按钮可收起）');
assert.match(v329, /v: '3\.1\.54'/, '应用内更新日志应有 3.1.54 条目');

// ===== 3.1.55：修复移动遮罩跨堆叠上下文遮挡按钮/输入框 =====
assert.match(v329, /if \(_cwIsMobileComposer\(\)\) \{ const cp = composer\.closest\('\.chat-panel'\); if \(cp\) return cp; \}/, '移动展开遮罩应挂到 .chat-panel，与 composer 处于同一堆叠上下文');
assert.match(v329, /const maskRoot = _cwFlipMountRoot\(\);/, '遮罩初始化挂载根应复用 _cwFlipMountRoot，避免首次展开落在错误上下文');
assert.match(v329, /v: '3\.1\.55'/, '应用内更新日志应有 3.1.55 条目');

// ===== 3.1.56：历史消息编辑展开全屏在移动键盘下溢出修复 =====
assert.match(v329, /\.cw-edit-mask\.is-expanded\{align-items:flex-start\}/, '编辑展开态遮罩应顶部对齐，避免 flex-end 把满高卡片顶出屏幕');
assert.match(v329, /\.cw-edit-card\.is-expanded\{border-radius:0;height:var\(--cw-vh,100vh\);max-height:var\(--cw-vh,100vh\);margin-bottom:0\}/, '编辑展开全屏应使用 visualViewport 可视高度并取消抽屉 margin 推高');
assert.match(v329, /\.cw-edit-card\.is-expanded \.cw-edit-composer\{flex:1 1 auto;min-height:0;display:flex;flex-direction:column\}/, '展开态 composer 应弹性填充');
assert.match(v329, /\.cw-edit-card\.is-expanded \.cw-edit-textarea\{flex:1 1 auto;min-height:120px;max-height:none;height:auto !important\}/, '展开态 textarea 应弹性收缩并内部滚动');
assert.match(v329, /mask\.classList\.toggle\('is-expanded', expanded\)/, '展开按钮应同步编辑遮罩 is-expanded 类');
assert.match(v329, /mask\.style\.setProperty\('--cw-vh', _vv\.height \+ 'px'\)/, 'visualViewport 监听应持续写入 --cw-vh 可视高度');
assert.match(v329, /expBtn\.addEventListener\('mousedown', function\(e\) \{ e\.preventDefault\(\); \}\)/, '编辑展开/收起钮 mousedown 应阻止抢焦，避免键盘先收再弹');
assert.match(v329, /if \(ta && doc\.activeElement !== ta\) ta\.focus\(\{ preventScroll: true \}\)/, '编辑展开后焦点丢失时应在手势内补回输入框');
assert.match(v329, /v: '3\.1\.56'/, '应用内更新日志应有 3.1.56 条目');

// ===== 3.1.57：移动竖屏 composer 单行初始 + ⊕ 面板抬升 + 更多操作按钮平铺 =====
// ① 初始单行胶囊：移动媒体查询内 composer 横向 flex，展开全屏恢复纵向
assert.match(v329, /#composer\{flex-direction:row;align-items:flex-end/, '移动初始 composer 应为横向单行布局');
assert.match(v329, /#composer\.is-expanded\{flex-direction:column;align-items:stretch\}/, '移动展开全屏应恢复纵向列布局');
assert.match(v329, /#composer \.chat-input\{flex:1 1 auto;min-width:0/, '移动单行 textarea 应弹性占满剩余宽度');
// ② 点 ⊕ 抬升 composer 到面板上方：is-plus-open + lift 变量 + 面板等宽自适应 + JS 开关 class
assert.match(v329, /#composer\.is-plus-open\{transform:translateY\(calc\(-1 \* var\(--cw-composer-lift/, '打开面板时 composer 应按 lift 变量上移');
assert.match(v329, /left:var\(--cw-panel-left,12px\);right:var\(--cw-panel-right,12px\)/, '移动面板应与 composer 等宽对齐（left/right 变量）');
assert.match(v329, /height:auto;max-height:66vh/, '移动面板高度应随内容自适应并限高滚动');
assert.match(v329, /cp\.classList\.add\('is-plus-open'\)/, '打开面板应给 composer 加 is-plus-open');
assert.match(v329, /cp\.classList\.remove\('is-plus-open'\)/, '关闭面板应移除 is-plus-open 复位');
assert.match(v329, /__cwLastKbH/, '应记忆上次软键盘高度供键盘态校准');
assert.match(v329, /const lift = Math\.max\(0, H \+ gap - gap0\)/, 'lift 应按面板实测高 + 间隙 - composer 底部留白校准');
assert.match(v329, /chatPanel\.appendChild\(sheet\)/, '移动打开应把 sheet 挂进 .chat-panel，与 composer 同堆叠上下文避免被 mask 盖住');
assert.match(v329, /__cwMoveBackTimer = setTimeout/, '关闭应延迟到收起动画结束后移回原父节点');
assert.match(v329, /orig\.appendChild\(sheet\)/, '收起动画结束后应把 sheet 移回原父节点，恢复默认层级');
// ③ 更多操作按钮统一四列平铺：展平分组/容器、隐藏标题与子分组、统一叶子尺寸
assert.match(v329, /\.cw-sheet-body\{display:grid;grid-template-columns:repeat\(4,1fr\)/, '移动面板 body 应为四列网格');
assert.match(v329, /#cwPlusSheet \.cw-sheet-group\{display:contents\}/, '分组容器应展平');
assert.match(v329, /#cwPlusSheet \.cw-sheet-group-title\{display:none !important\}/, '移动应隐藏分组标题');
assert.match(v329, /#cwPlusSheet \.cw-sheet-grid\{display:contents\}/, '内层网格应展平');
assert.match(v329, /#cwPlusSheet \.ctx-actions\{display:contents !important\}/, 'Agent 动作条应展平');
assert.match(v329, /#cwPlusSheet \.attach-menu\{display:contents !important\}/, '附件菜单应展平');
assert.match(v329, /#cwPlusSheet \.qa-group-label,#cwPlusSheet \.qa-cmd-sep\{display:none !important\}/, '应隐藏 Agent 子分组标签与分隔');
assert.match(v329, /min-height:64px;/, '移动叶子按钮应统一最小高度');
assert.match(v329, /justify-self:stretch;width:100%/, '叶子按钮应拉伸填满列宽（修复顶栏按钮仅 36px 宽）');
// ④ 点输入框聚焦即收起面板并自然呼出键盘
assert.match(v329, /if \(s && s\.classList\.contains\('is-open'\)\) _cwClosePlusSheet\(\);/, '点输入框时应收起加号面板');
assert.match(v329, /v: '3\.1\.57'/, '应用内更新日志应有 3.1.57 条目');

// ===== 3.1.58：移动加号面板复刻豆包：隐藏头部 + 等宽对齐 + 同步动画 =====
// ① 移动版隐藏 grab/标题/头部×/状态行，关闭收敛到 composer 右端 ⊕→×
assert.match(v329, /\.cw-plus-sheet \.cw-sheet-grab,\.cw-plus-sheet \.cw-sheet-head,\.cw-plus-sheet \.cw-sheet-status\{display:none !important\}/, '移动版应隐藏加号面板头部（拖拽条/标题/头部×/状态行）');
// ② 面板左右由 JS 按 composer 实测对齐（同一 .chat-panel 坐标系）
assert.match(v329, /panel\.style\.left = sideL \+ 'px';/, '面板左边距应按 composer 实测对齐');
assert.match(v329, /panel\.style\.right = sideR \+ 'px';/, '面板右边距应按 composer 实测对齐');
// ③ composer 非展开态补 transform 过渡，保证收起平滑（此前仅展开态有过渡）
assert.match(v329, /#composer:not\(\.is-expanded\)\{transition:transform \.32s/, 'composer 收起应保留 transform 过渡');
// ④ 关闭延迟移回 + 重开清除 timer，避免打断 panel 滑出动画
assert.match(v329, /if \(sheet\.__cwMoveBackTimer\) \{ clearTimeout\(sheet\.__cwMoveBackTimer\)/, '重新打开应清除延迟移回定时器');
// ⑤ 移动遮罩减淡贴近豆包
assert.match(v329, /\.cw-plus-sheet\.is-open \.cw-sheet-mask\{background:rgba\(15,23,42,\.16\)/, '移动遮罩应减淡为轻遮罩');
// ⑥ 打开测量时序：先应用 is-open 最终尺寸再测 offsetHeight，避免基础 body 96px 底部 padding 让 H 虚高、composer 过度上移
assert.match(v329, /sheet\.classList\.add\('is-open'\);\s*sheet\.setAttribute\('aria-hidden', 'false'\);\s*void panel\.offsetHeight;\s*const H = panel\.offsetHeight \|\| 340;/, '打开面板应先应用 is-open 最终尺寸再测内容高');
// ⑦ 右边距用 computed borderRightWidth（Element 无 clientRight，undefined 会让 right 算成 NaN 失效）
assert.match(v329, /const borderR = parseFloat\(chatCs\.borderRightWidth\) \|\| 0;/, '面板右边距应按 computed borderRightWidth 计算');
// ⑧ 关闭动画平滑：移除 is-open 前锁定 open 态高度，防止 body padding 14→96 瞬回导致面板高度跳增、下滑抖动
assert.match(v329, /if \(panel && mobileClose\) \{\s*panel\.style\.height = panel\.offsetHeight \+ 'px';\s*\}/, '移动关闭应在移除 is-open 前锁定 panel 高度');
// ⑨ 动画结束统一释放内联高度/左右定位并移回原父节点，避免切 PC 后残留 left/right:10px 覆盖居中 CSS
assert.match(v329, /if \(mobileClose \|\| needMove\) \{/, '移动关闭或跨父节点时应统一安排动画结束后的释放/移回定时器');
assert.match(v329, /panel\.style\.height = ''; panel\.style\.left = ''; panel\.style\.right = '';/, '收起动画结束应释放移动态内联高度与左右定位');
// ⑩ changelog 3.1.58
assert.match(v329, /v: '3\.1\.58'/, '应用内更新日志应有 3.1.58 条目');

// ===== 3.1.59：移动竖屏模型徽章详情弹层窄屏溢出修复（视口内 fixed clamp 定位） =====
// ① 900px 块不再用 right:0 + 固定宽把弹层推出左屏，改为左对齐 + 视口宽度 clamp
assert.match(v329, /\.cw-mb-pop\{left:0;right:auto;width:min\(282px,calc\(100vw - 24px\)\)/, '窄屏模型弹层应左对齐并按视口宽度 clamp');
// ② ≤480px 移动竖屏 CSS 兜底：fixed 视口内悬浮卡、隐藏错位箭头、内部可滚动、按钮可换行
assert.match(v329, /@media \(max-width:480px\)\{\s*\.cw-mb-pop\{position:fixed;top:64px;left:12px;right:12px/, '移动竖屏模型弹层应有 fixed 视口内兜底定位');
assert.match(v329, /\.cw-mb-pop::before\{display:none\}/, '移动弹层应隐藏相对徽章的小箭头避免错位');
// ③ JS 打开时按徽章 rect 做 fixed clamp 定位，左右不越界、下方不足上翻
assert.match(v329, /pop\.style\.position = 'fixed'/, '移动打开模型弹层应使用 fixed 定位');
assert.match(v329, /const left = Math\.max\(12, Math\.min\(br\.left, vw - pw - 12\)\)/, '模型弹层移动定位应 clamp 进视口左右边界');
assert.match(v329, /if \(top \+ ph > vh - 12\) top = Math\.max\(12, vh - ph - 12\)/, '弹层下方空间不足时应上翻避免超出视口底部');
assert.match(v329, /win\.addEventListener\('resize', positionPop, true\)/, '模型弹层应在 resize / scroll 时重定位');
// ④ changelog 3.1.59
assert.match(v329, /v: '3\.1\.59'/, '应用内更新日志应有 3.1.59 条目');

// ===== 3.1.60：更多操作面板全端统一平铺（PC / 横屏 / 平板 4 列等大网格） =====
// ① 基础 body 全端即 4 列网格（区别于 ≤480 移动块），并带 flex 收缩与紧凑内边距
assert.match(v329, /\.cw-sheet-body\{overflow-y:auto;[^}]*display:grid;grid-template-columns:repeat\(4,1fr\)/, '更多操作 body 应全端为 4 列网格');
// ② 基础分组 / 内层 grid 拍平（无 #cwPlusSheet 前缀的全端规则）
assert.match(v329, /\.cw-sheet-group\{display:contents\}/, '全端分组容器应拍平');
assert.match(v329, /\.cw-sheet-grid\{display:contents\}/, '全端内层 grid 应拍平');
// ③ 宽屏不再使用 auto-fill 不定列数
assert.doesNotMatch(v329, /auto-fill,minmax\(96px/, '宽屏不应再用 auto-fill 不定列数');
// ④ >480（PC / 横屏 / 平板）sheet 层级高于 composer，修复底部按钮被输入栏遮挡
assert.match(v329, /@media \(min-width:481px\)\{\.cw-plus-sheet\{z-index:1250\}\}/, 'PC / 横屏 sheet 应提升到 composer 之上');
// ⑤ PC / 横屏宽幅大圆角浮卡
assert.match(v329, /@media \(min-width:640px\)\{\.cw-sheet-panel\{[^}]*width:min\(1060px/, 'PC / 横屏面板应为宽幅浮卡');
// ⑥ changelog 3.1.60
assert.match(v329, /v: '3\.1\.60'/, '应用内更新日志应有 3.1.60 条目');

// ===== 3.1.61：移动竖屏多行 composer 右侧多余 padding 修复 =====
// ① 移动 row 布局 can-expand 文本框右内边距收为 4px（与左内边距对称）
assert.match(v329, /#composer\.can-expand \.chat-input\{padding-right:4px\}/, '移动竖屏 can-expand 文本框右内边距应为 4px');
// ② 移动块不应再保留 38px 右内边距（PC 基础规则 .composer.can-expand 无 #composer 前缀，不受影响）
assert.doesNotMatch(v329, /#composer\.can-expand \.chat-input\{padding-right:38px\}/, '移动块不应再保留 38px 右内边距');
// ③ PC / 横屏 column 布局基础规则仍保留 38px 避让右上展开钮
assert.match(v329, /\.composer\.can-expand \.chat-input\{padding-right:38px\}/, 'PC / 横屏纵向布局应保留 38px 右内边距');
// ④ changelog 3.1.61
assert.match(v329, /v: '3\.1\.61'/, '应用内更新日志应有 3.1.61 条目');

// ===== 3.1.62：消息导航以用户消息为目录 =====
// ① 导航构建只收集 .chat-msg.user（从全部消息中过滤）
assert.match(v329, /const userNodes = allNodes\.filter\(function\(n\)\s*\{\s*return n\.classList\.contains\('user'\);\s*\}\)/, '消息导航应只过滤用户消息');
// ② 目录条目遍历用户消息子集
assert.match(v329, /userNodes\.forEach\(function\(n, i\)/, '导航条目应遍历用户消息子集');
// ③ 点击条目滚动定位到目标用户节点
assert.match(v329, /if \(target\) _cwScrollToMsgNode\(target\)/, '点击导航项应滚动定位到对应用户消息');
// ④ 无用户消息时的空态节点 / 样式
assert.match(v329, /mnp-empty/, '无用户消息时应有空态节点 / 样式');
// ⑤ 不再混合渲染 AI / 我 角色标签（旧 isUser 分支已移除）
assert.doesNotMatch(v329, /\(isUser \? '我' : 'AI'\)/, '消息导航不应再混合渲染 AI 角色标签');
// ⑥ 按钮 title 同步为跳转我的消息
assert.match(v329, /消息导航：跳转我的消息/, '消息导航按钮 title 应说明跳转我的消息');
// ⑦ changelog 3.1.62
assert.match(v329, /v: '3\.1\.62'/, '应用内更新日志应有 3.1.62 条目');

// ===== 3.1.66：前端正则只剥查找式外壳，替换内容（含 ```html）原样保留 =====
{
  const stripSrc = slice('function _cwStripRegexMarkdown(', 'function openRegexManager(');
  const fn = new Function(stripSrc + '\nreturn _cwStripRegexMarkdown;')();
  assert.equal(fn('```regex\n/abc/g\n```'), '/abc/g', '查找式仍可剥壳');
  assert.equal(fn('```html\n<div>x</div>\n```'), '<div>x</div>', '辅助函数本身仍可剥（手动用途）');
}
// ① 保存卡路径：normalizeRegexScripts 自动剥壳只动 findRegex
{
  const normSrc = slice('function normalizeRegexScripts(', '// UI显示分组');
  assert.doesNotMatch(normSrc, /replaceString = _cwStripRegexMarkdown\(replaceString\)/, '保存卡时不得自动剥替换内容');
  assert.match(normSrc, /findRegex = _cwStripRegexMarkdown\(findRegex\)/, '保存卡时应只剥查找式');
}
// ② 写入酒馆路径：_convertRegexScript 只剥 findRegex
assert.doesNotMatch(v329, /_convRepl = _cwStripRegexMarkdown\(_convRepl\)/, '写入酒馆不得自动剥替换内容');
assert.match(v329, /_convFind = _cwStripRegexMarkdown\(_convFind\)/, '写入酒馆应只剥查找式');
// ③ 手动单条/一键剥壳只处理 findRegex
assert.doesNotMatch(v329, /draft\[i\]\.replaceString = _cwStripRegexMarkdown\(draft\[i\]\.replaceString\)/, '单条剥壳不得动替换内容');
assert.doesNotMatch(v329, /r\.replaceString = b;/, '一键剥壳不得覆盖替换内容');
assert.ok(v329.includes('剥掉查找式外壳'), '单条按钮文案应明确只剥查找式');
assert.ok(v329.includes('一键剥查找外壳'), '一键按钮文案应明确只剥查找式');
// ④ changelog
assert.match(v329, /v: '3\.1\.66'/, '应用内更新日志应有 3.1.66 条目');

// ===== 3.1.65：深度保护 / 出口位置 / order 兜底 / 去掉自动标签 =====
// ① 写入酒馆不再自动包裹 <名称_idN> 标签（正文原样落库）
assert.doesNotMatch(v329, /const wrappedEntries = assignAndWrapTagIds/, '写入前不得再自动包裹 <名称_idN> 标签');
assert.match(v329, /const wrappedEntries = \(entries \|\| \[\]\)\.slice\(\)/, '写入前只做浅拷贝');
assert.match(v329, /function assignAndWrapTagIds\(entries\)/, '包裹函数本身保留（其它路径可能复用）');
// ② 深度保护：只有 AI 显式写 depth 才标记，写盘时非显式一律沿用酒馆侧现值
assert.match(v329, /const _depthExplicitByAI = \(op\.depth !== undefined\);/, 'meta 解析应记录 AI 是否显式写 depth');
assert.match(v329, /mergedEntry\._depthExplicit = true;/, 'update 命中时应置位深度显式标记');
assert.match(v329, /newEntry\._depthExplicit = true;/, '新建条目应同样记录深度显式标记');
assert.match(v329, /_depthExplicit: e\._depthExplicit === true \? true : undefined,/, 'buildExportCard 应透传深度显式标记到写入数据');
assert.match(v329, /const _depthExplicit = \(newEntry && newEntry\._depthExplicit === true\)/, '写盘合并时应读取深度显式标记');
assert.match(v329, /if \(!_depthExplicit\) \{[\s\S]{0,600}?_merged\.depth = _oldDepth;/, '非显式时应沿用酒馆侧现有 depth');
assert.match(v329, /delete _merged\._depthExplicit;/, '内部标记不得写进酒馆');
// ③ 出口条目：convert / sanitize 三处都要有 7→outlet
assert.match(v329, /\(posNum === 7\) \? 'outlet' :/, '_convertToWorldbookEntry 应支持 position=7 → outlet');
assert.match(v329, /\(e\.position === 'outlet' \|\| e\.position === 7 \? 'outlet' :/, '_sanitizeWorldbookEntriesForWrite 应支持 outlet');
assert.match(compat, /if \(t === 'outlet' \|\| t === '出口'\) return 7;/, '兼容层 _wbPosNum 应识别 outlet');
assert.match(compat, /outletName: String\(/, '兼容层应输出酒馆顶层 outletName');
assert.match(compat, /src\.extensions\.outlet_name/, 'outletName 应回落到 extensions.outlet_name');
// ④ order 兜底：extensions.order 需与顶层双向同步
assert.match(v329, /insertion_order: e\.insertion_order \|\| e\.order \|\| \(ext && ext\.order\) \|\| order,/, 'buildExportCard 的 order 兜底应包含 extensions.order');
assert.match(v329, /ne\.insertion_order = ne\.extensions\.order;/, 'normalizeWorldInfoJSON 应把 extensions.order 提升为 insertion_order');
assert.match(v329, /existing\[match\.index\]\.insertion_order = _eoBack;/, '条目合并时 extensions.order 应反向同步回顶层');
assert.match(v329, /order: ext\.order !== undefined \? ext\.order : \(e\.order !== undefined/, '卡导入的 extensions 白名单应保留 order');
// ⑤ changelog
assert.match(v329, /v: '3\.1\.65'/, '应用内更新日志应有 3.1.65 条目');

// ===== 3.1.64：世界书条目 @D 注入深度按语义推断 + 改内容不再被打回 depth=4 =====
// ① 深度推断纯函数存在且行为符合 ST 官方语义（仅 position=4 生效；0=最后一条之后…）
assert.match(v329, /function _inferAtDepth\(comment, content\)/, '应有 @D 深度推断函数');
{
  const fnSrc = slice('function _inferAtDepth(', 'function inferEntryConfig(');
  const inferSrc = slice('function inferEntryConfig(', '// ===== 条目 enabled 统一判定');
  const fn = new Function(fnSrc + '\n' + inferSrc + '\nreturn { _inferAtDepth: _inferAtDepth, inferEntryConfig: inferEntryConfig };')();
  assert.equal(fn._inferAtDepth('变量列表', 'x'), null, 'MVU 系统条目深度交给模板，不做推断');
  assert.equal(fn._inferAtDepth('当前紧急状况', ''), 1, '紧急/正在进行应贴到生成点（@D1）');
  assert.equal(fn._inferAtDepth('当前任务进度', '当前进度 3/10'), 2, '当前状态/进度应落近期层（@D2）');
  assert.equal(fn._inferAtDepth('旧伤伏笔', '多年前的往事'), 5, '伏笔/回忆应靠前（@D5）');
  assert.equal(fn._inferAtDepth('杂项', '一般内容'), 4, '无特征时保持默认 4');
  assert.equal(fn.inferEntryConfig('当前紧急状况', '').depth, 1, '新建紧急类条目应带 @D1');
  assert.equal(fn.inferEntryConfig('当前任务进度', '').depth, 2, '新建任务类条目应带 @D2');
  assert.equal(fn.inferEntryConfig('世界观总纲', '').depth, undefined, '非 position=4 条目不写 depth');
}
// ② 预览只在 P4 显示 @D，且读 extensions.depth（卡内条目主存位是 extensions）
assert.match(v329, /const _depVal = \(e\.extensions && e\.extensions\.depth != null\) \? e\.extensions\.depth/, '深度标签应读 extensions.depth');
assert.match(v329, /\(_posVal === 4 && _depVal != null\)/, '深度标签应仅对 position=4 显示');
assert.doesNotMatch(v329, /\(e\.depth != null\) \? '<span class="pv-tag">D'/, '旧的顶层 depth 标签应移除');
// ③ 操作块示例不再写死 depth=4（根因：AI 每轮照抄示例导致深度被打回 4）
assert.doesNotMatch(v329, /constant=false\\n   position=4\\n   depth=4/, 'upsert 示例不得预填 depth=4');
assert.ok(v329.includes('depth 只在确实要控制注入深度时才写'), 'upsert 示例应说明 depth 可选');
assert.doesNotMatch(v329, /depth=扫描深度/, '元信息表不得把 depth 说成扫描深度（scanDepth 是另一回事）');
// ④ 注入正文时回显当前定位，并禁止改内容时顺手重写定位
assert.match(v329, /定位:P' \+ _posV/, '条目正文注入应回显当前 position/@depth');
assert.ok(v329.includes('改内容时不要顺手重写 position/depth/order'), '修改原则应禁止顺手重写定位');
// ⑤ changelog
assert.match(v329, /v: '3\.1\.64'/, '应用内更新日志应有 3.1.64 条目');

// ===== 3.1.63：世界书条目元信息移标题右侧 + 删除改叉叉 =====
// ① 世界书条目 details 带专属 class 以限定单行布局（不影响脚本/正则条目）
assert.match(v329, /pv-entry-wb/, '世界书条目应有 pv-entry-wb 专属 class');
// ② 世界书条目 summary 单行不换行
assert.match(v329, /\.pv-section \.pv-entry\.pv-entry-wb summary\{flex-wrap:nowrap\}/, '世界书条目 summary 应单行不换行');
// ③ 标题主区可收缩并省略
assert.match(v329, /\.pv-entry-summary-main\{flex:1 1 0;min-width:56px/, '标题主区应可收缩并省略');
// ④ 右侧元信息组单行不换行
assert.match(v329, /\.pv-entry-summary-tags\{flex:0 1 auto;min-width:0;display:inline-flex;align-items:center;gap:6px;flex-wrap:nowrap/, '右侧元信息组应单行不换行');
// ⑤ 删除叉叉常显（不再仅 hover 显示，触屏可用）
assert.match(v329, /\.pv-entry-del\{flex:0 0 auto;display:inline-flex/, '删除钮应常显为叉叉');
// ⑥ 删除钮使用 close 叉叉图标，不再是垃圾桶 emoji
assert.match(v329, /class="pv-entry-del"[\s\S]{0,220}?svgIcon\('close', 13\)/, '删除钮应使用 close 叉叉图标');
assert.doesNotMatch(v329, /pv-entry-del[^>]*>🗑/, '删除钮不应再使用垃圾桶 emoji');
// ⑦ 不再在窄屏把元信息组强制换到标题下方整行（3.1.34 旧规则已移除）
assert.doesNotMatch(v329, /\.pv-entry-summary-tags\{flex:1 1 100%/, '不应再在窄屏把元信息组强制换行到标题下方');
// ⑧ P 优先级标签增加悬停说明
assert.match(v329, /const posTag = '<span class="pv-tag" title="ST 插入位置 position/, 'P 优先级标签应有悬停说明');
// ⑨ changelog 3.1.63
assert.match(v329, /v: '3\.1\.63'/, '应用内更新日志应有 3.1.63 条目');

// ===== 3.1.34：左上角模型徽章 / 世界书条目窄窗防挤压 / 条目吸顶与折叠滚动校正 =====
assert.match(v329, /id="cwModelBadge"/, '顶栏应有当前模型徽章容器');
assert.match(v329, /function _cwInitModelBadge\(/, '应有模型徽章初始化函数');
assert.match(v329, /function _cwReadCurrentModelInfo\(/, '应读取酒馆当前模型信息');
assert.match(v329, /function _cwSyncModelBadge\(/, '应支持手动同步模型');
assert.match(v329, /async function _cwSyncModelBadge\(\)\s*\{/, '同步函数不得声明同名形参遮蔽外层 showToast（3.1.34 真机回归）');
assert.doesNotMatch(v329, /_cwSyncModelBadge\(true\)/, '同步调用不得传入 true 导致形参遮蔽 showToast');
assert.match(v329, /chatCompletionSettings/, '模型读取应走 ctx.chatCompletionSettings');
// 3.1.63：世界书条目标题弹性收缩与窄屏单行响应式已迁移到 3.1.63 测试段（flex:1 1 0 + nowrap，移除 1400px 强制换行 media）
assert.match(v329, /\.pv-section \.pv-entry > summary\{position:sticky/, '条目头应独立吸顶');
assert.match(v329, /--pv-entry-sticky-top/, '吸顶偏移应由 JS 注入 CSS 变量');
assert.match(v329, /__cwAnchor/, '折叠滚动校正应记录点击锚点');
assert.match(v329, /body\.scrollTop \+= delta/, '折叠后应仅用 scrollTop 校正（禁用 scrollIntoView 防三栏横偏）');
assert.match(v329, /v: '3\.1\.34'/, '应用内更新日志应有 3.1.34 条目');

// ===== 3.1.35：模型自动刷新开关 / 悬浮球左右停靠+跨iframe关闭 / 正则自动剥壳+写入同步 =====
assert.match(v329, /cw_model_auto_refresh/, '模型徽章应有自动刷新持久化键');
assert.match(v329, /function _cwModelAutoRefreshOn\(/, '应有模型自动刷新开关读取函数');
assert.match(v329, /id="cwMbAuto"/, '徽章弹层应有自动刷新开关');
assert.match(v329, /cw_rx_auto_strip/, '正则自动剥壳应有持久化键');
assert.match(v329, /cw_rx_auto_sync_on_save/, '正则写入同步应有持久化键');
assert.match(v329, /function _cwRxAutoStripOn\(/, '应有自动剥壳开关函数');
assert.match(v329, /function _cwRxAutoSyncOn\(/, '应有写入同步开关函数');
assert.match(v329, /id="cwRxAutoStrip"/, '正则弹窗应有自动剥壳开关');
assert.match(v329, /id="cwRxAutoSync"/, '正则弹窗应有写入同步开关');
assert.match(v329, /function placeSide\(/, '悬浮球应有左右停靠函数');
assert.match(v329, /qmItem\('side-left'/, '长按菜单应有停靠左侧项');
assert.match(v329, /qmItem\('side-right'/, '长按菜单应有停靠右侧项');
assert.match(v329, /act === 'side-left'[\s\S]{0,120}placeSide\('left'\)/, '停靠左侧点击应分发到 placeSide(left)');
assert.match(v329, /act === 'side-right'[\s\S]{0,120}placeSide\('right'\)/, '停靠右侧点击应分发到 placeSide(right)');
assert.match(v329, /_bindIframeOutsideClose/, '长按菜单应监听编辑器 iframe 外部点击关闭');
assert.match(v329, /_unbindIframeOutsideClose/, '菜单关闭/卸载应解绑 iframe 监听');
assert.match(v329, /opts\.auto && !_cwRxAutoSyncOn\(\)/, '写入酒馆正则函数应支持 auto 开关拦截');
assert.match(v329, /\{ auto: true \}/, 'saveCharacter 正则写入调用应传 auto 标志');
assert.match(v329, /_cwStripRegexMarkdown\(findRegex\)/, 'normalize 应按开关剥壳 findRegex');
assert.match(v329, /v: '3\.1\.35'/, '应用内更新日志应有 3.1.35 条目');

// ===== 3.1.36：更多→偏好「写入后打开角色」开关（默认关，opt-in）=====
assert.match(v329, /id="importOpenCharBtn"/, '更多→偏好应有写入后打开角色开关');
assert.match(v329, /szxq_import_open_char/, '开关应有持久化键');
assert.match(v329, /let _cwImportOpenChar = false/, '开关默认必须关闭（opt-in）');
assert.match(v329, /_cwImportOpenChar = localStorage\.getItem\('szxq_import_open_char'\) === '1'/, '开关应从 localStorage 读取，缺省为关');
assert.match(v329, /function _cwOpenCharacterInTavern\(/, '应有酒馆打开角色函数');
assert.match(v329, /_tavernFn\('selectCharacterById'\)/, '应经 _tavernFn 间接取酒馆切换 API');
assert.match(v329, /if \(_cwImportOpenChar\)\s*\{[\s\S]{0,500}_cwOpenCharacterInTavern\(cardData\.name\)[\s\S]{0,700}closeModal\(true\)/, '写入成功且开关开启时应先打开角色再关闭界面');
assert.match(v329, /v: '3\.1\.36'/, '应用内更新日志应有 3.1.36 条目');

// ===== 3.1.37：更多→偏好「写入前删除同名角色」开关（默认关，opt-in；连带主世界书、保留聊天、当次确认）=====
assert.match(v329, /id="deleteSameNameBtn"/, '更多→偏好应有写入前删除同名角色开关');
assert.match(v329, /szxq_delete_same_name_before_save/, '开关应有持久化键');
assert.match(v329, /let _cwDeleteSameNameBeforeSave = false/, '开关默认必须关闭（opt-in）');
assert.match(v329, /_cwDeleteSameNameBeforeSave = localStorage\.getItem\('szxq_delete_same_name_before_save'\) === '1'/, '开关应从 localStorage 读取，缺省为关');
assert.match(v329, /getElementById\('deleteSameNameBtn'\)/, '开关应在偏好面板绑定');
assert.match(v329, /async function _cwDeleteSameNameCharacter\(/, '应有写入前删除同名角色函数');
assert.match(v329, /\/api\/characters\/delete/, '应走酒馆角色删除 REST 端点');
assert.match(v329, /delete_chats:\s*false/, '删除角色时必须保留聊天记录（delete_chats=false）');
assert.match(v329, /\/api\/worldinfo\/delete/, '应连带删除绑定主世界书 REST 端点');
assert.match(v329, /data\.extensions\.world/, '应读取角色绑定的主世界书字段');
assert.match(v329, /confirmFn\([\s\S]{0,600}删除同名旧角色并重新写入/, '删除前必须经传入的确认函数当次确认并说明后果');
assert.match(v329, /_cwDeleteSameNameCharacter\(cardData\.name,\s*uiConfirm\)/, 'saveCharacter 必须把内层 uiConfirm 传入删除函数');
assert.match(v329, /if \(_cwDsnRes && _cwDsnRes\.cancelled\)/, '用户取消确认时应中止写入');
assert.match(v329, /if \(_cwDeleteSameNameBeforeSave\)\s*\{[\s\S]{0,700}_cwDeleteSameNameCharacter\(cardData\.name,\s*uiConfirm\)/, 'saveCharacter 步骤1前应调用删除函数并传入确认器');
assert.match(v329, /v: '3\.1\.37'/, '应用内更新日志应有 3.1.37 条目');

// ===== 3.1.38：更多→偏好「展开时显示任务角标」开关（默认关，opt-in；展开态悬浮球运行角标）=====
assert.match(v329, /id="floatBadgeWhenOpenBtn"/, '更多→偏好应有展开时显示任务角标开关');
assert.match(v329, /szxq_float_badge_when_open/, '开关应有持久化键');
assert.match(v329, /let _cwFloatBadgeWhenOpen = false/, '开关默认必须关闭（opt-in）');
assert.match(v329, /_cwFloatBadgeWhenOpen = localStorage\.getItem\('szxq_float_badge_when_open'\) === '1'/, '开关应从 localStorage 读取，缺省为关');
assert.match(v329, /getElementById\('floatBadgeWhenOpenBtn'\)/, '开关应在偏好面板绑定');
assert.match(v329, /busy && \(_hidden \|\| _badgeWhenOpen\)/, '角标显示条件应在开关开启时放行面板展开态');
assert.match(v329, /v: '3\.1\.38'/, '应用内更新日志应有 3.1.38 条目');

// ===== 3.1.39：AI 回复尖括号开标签自动补全（cleanAIReply；仅标签形态 + 代码区保护）=====
assert.match(v329, /function _cwCloseUnclosedAngleTags\(/, '应有尖括号开标签补全函数');
assert.match(v329, /_cwCloseUnclosedAngleTags\(t\)/, 'cleanAIReply 收尾应调用补全函数');
assert.match(v329, /v: '3\.1\.39'/, '应用内更新日志应有 3.1.39 条目');
{
  const body = v329.slice(v329.indexOf('function _cwCloseUnclosedAngleTags('), v329.indexOf('function stitchContinuation(')) +
    '\nreturn _cwCloseUnclosedAngleTags;';
  const closeAngle = new Function(body)();
  // 前提：无 < 原样
  assert.equal(closeAngle('普通文本没有尖括号'), '普通文本没有尖括号', '无 < 时必须原样返回');
  // 正常成对 / 自闭合 / 闭合标签不变
  assert.equal(closeAngle('<Analysis>x</Analysis>'), '<Analysis>x</Analysis>', '成对标签不应改动');
  assert.equal(closeAngle('<StatusPlaceHolderImpl/>'), '<StatusPlaceHolderImpl/>', '自闭合标签不应改动');
  assert.equal(closeAngle('</Analysis>'), '</Analysis>', '完整闭合标签不应改动');
  // 文末缺 > 补全
  assert.equal(closeAngle('<Analysis'), '<Analysis>', '文末漏写 > 应在末尾补上');
  assert.equal(closeAngle('</Analysis'), '</Analysis>', '闭合标签漏写 > 也应补上');
  // 下一个标签 < 前补 >
  assert.equal(closeAngle('<Analysis<UpdateVariable'), '<Analysis><UpdateVariable>', '下一个标签前应先补前一个的 >');
  // 非标签形态 < 不处理
  assert.equal(closeAngle('a < b 且 x<=y 且 <1'), 'a < b 且 x<=y 且 <1', '比较运算符 / 小于号数字不得误补');
  // 代码围栏保护（含未闭合围栏）
  const fence = '```js\nconst x = i<n;\n```';
  assert.equal(closeAngle(fence), fence, '闭合代码围栏内的 < 不得补全');
  const openFence = '```js\nconst x=i<n;';
  assert.equal(closeAngle(openFence), openFence, '未闭合代码围栏内的 < 不得补全');
  // ::: 操作块保护
  const op = '::: upsert script:foo\nconst x = i<n;\n:::';
  assert.equal(closeAngle(op), op, '::: 操作块内 script 代码不得补全');
  // 行内代码保护
  const inline = '用 `i<n` 比较';
  assert.equal(closeAngle(inline), inline, '行内反引号代码不得补全');
  // 跨代码块：代码块内 < 不补；外层未闭合标签态跨代码块保留，在下一个标签形态 <（</Analysis）前补 >
  const mixed = '<Analysis\n```js\ni<n\n```\n</Analysis>';
  assert.equal(closeAngle(mixed), '<Analysis\n```js\ni<n\n```\n></Analysis>', '代码块内 < 不补；外层标签态跨代码块保留并在下一个标签 < 前补 >');
  // 幂等
  const fixed = closeAngle('<Analysis<UpdateVariable');
  assert.equal(closeAngle(fixed), fixed, '补全结果再次清洗应幂等不变');
}

// ===== 3.1.27：备用开场白误报截断修复 + 续写上游故障快速失败 + 断点续写协议感知 =====
// ① 检测器：自闭合占位标签 / 围栏内标签示例不得误报；真未闭合标签与断在宏中间仍要检出
{
  const body = 'const IDE_CONT_TAIL_LINES = 30;\n' +
    v329.slice(v329.indexOf('function detectTruncation('), v329.indexOf('function salvageUnclosedBlocks(')) +
    '\nreturn detectTruncation;';
  const detect = new Function(body)();
  const pad = '填充正文内容，用来越过 200 字的最小判定门槛。'.repeat(10);
  assert.equal(detect(pad + '\n开场白正文……<StatusPlaceHolderImpl/>\n结束。'), null, '自闭合 StatusPlaceHolderImpl 不应判截断');
  assert.equal(detect(pad + '\n<UpdateVariable><initvar>x: 1</initvar></UpdateVariable>\n<StatusPlaceHolderImpl/>'), null, '成对标签 + 自闭合占位不应判截断');
  assert.equal(detect(pad + '\n```html\n<div><StatusPlaceHolderImpl/></div>\n```\n完成。'), null, '代码围栏内的标签示例不应判截断');
  const tTag = detect(pad + '\n<UpdateVariable>\n<initvar>');
  assert.equal(tTag && tTag.type, 'tag', '真正未闭合的配对标签应判 tag');
  const tMacro = detect(pad + '\n她说道：{{char');
  assert.equal(tMacro && tMacro.type, 'macro', '断在 {{宏}} 中间应判 macro');
  assert.equal(detect(pad + '\n{{char}} 与 {{user}} 对话。'), null, '成对酒馆宏不应判截断');
}
// ② salvage 支持 macro 补闭合
assert.match(v329, /trunc\.type === 'macro'[\s\S]{0,140}?t = t \+ '\}\}'/, 'macro 截断兜底应补 }}');
// ③ 续写循环：上游故障结构化上抛 + 跳过非流式补枪 + 中断标记
assert.match(v329, /info\.upstreamError = \{/, '续写循环应记录 upstreamError 结构化错误');
assert.match(v329, /_contDiag\.fallback = 'skipped-upstream'/, '流式上游故障时应跳过非流式补枪');
assert.match(v329, /info\.interrupted = !!info\.upstreamError/, '续写结果应带 interrupted 标记');
// ④ Agent 调用方：处理续写上游中断并给可恢复提示
assert.match(v329, /_ideRes\.info\.upstreamError/, '调用方应把上游中断纳入 _ideContInfo');
assert.match(v329, /续写中断：上游 AI 服务暂时不可用/, '应有用户可理解的上游中断 toast');
assert.match(v329, /回复「继续」即可从断点续写/, '中断提示应给出可恢复动作');
// ⑤ 续写提示词按断点类型协议感知
assert.match(v329, /断点类型：::: 操作块未闭合/, 'opblock 断点应有专门续写规则');
assert.match(v329, /断点类型：酒馆宏未闭合/, 'macro 断点应有专门续写规则');
assert.match(v329, /禁止重发该操作块的开头行/, '操作块续写禁止重发块头');
assert.match(v329, /若断点在 `::: set alternate_greetings` 块内/, '备用开场白块内续写应有专门约束');
// ⑥ 开场白生成提示词防超长 / 不手写占位标签 / 宏成对
assert.match(v329, /每条300-500字/, '开场白提示词应限制单条长度');
// 3.1.40：开场白按需生成 + MVU 双标签（旧“一律禁止手写占位标签”改为 MVU/非 MVU 区分）
assert.ok(v329.includes('★按需生成，默认不输出'), '主提示词应默认不主动生成开场白');
assert.ok(v329.includes('仅当用户明确要求「写开场白 / 开局 / 第一句话 / 开场」'), '开场白应仅在用户明确要求时生成');
assert.ok(v329.includes('开场白1 必须包含 <UpdateVariable> 开局初始化块'), 'MVU 开场白1 应强制 UpdateVariable 块');
assert.ok(v329.includes('每条开场白（first_mes 与 alternate_greetings）都必须含 <UpdateVariable>'), '手动开场白模板应强制 MVU 双标签');
assert.ok(v329.includes('非 MVU 卡不要手写 <StatusPlaceHolderImpl/>'), '非 MVU 卡仍不应手写占位标签');
assert.match(v329, /所有\{\{宏\}\}必须成对闭合/, '开场白提示词应要求宏成对闭合');
// ⑦ 更新日志含 3.1.27
assert.match(v329, /v: '3\.1\.27'/, '应用内更新日志应有 3.1.27 条目');

// ===== 3.1.28：世界书污染修复 / 横向滚动 / 备用开场白编辑 / 图标动效 / 思考链路 =====
// ① 自创 _id 包裹标签清洗：只剥标签保留正文，合法酒馆标签不受影响
{
  const body = v329.slice(v329.indexOf('function _stripModelIdWrapperTags('), v329.indexOf('function applyEntryOp(')) +
    '\nreturn _stripModelIdWrapperTags;';
  const strip = new Function(body)();
  assert.equal(strip('<铁律_id10>第一条铁律正文</铁律_id10>'), '第一条铁律正文', '中文 _id 包裹标签应剥离并保留正文');
  assert.equal(strip('<写作提示词_id3>提示词内容</写作提示词_id3>'), '提示词内容', '英文前缀 _id 包裹标签应剥离');
  assert.equal(strip('前缀\n<铁律_id10>包裹正文</铁律_id10>\n后缀'), '前缀\n包裹正文\n后缀', '多行包裹应保留前后正文');
  assert.equal(strip('<StatusPlaceHolderImpl/>'), '<StatusPlaceHolderImpl/>', '自闭合占位标签不得被误剥');
  assert.equal(strip('<UpdateVariable><Analysis>x</Analysis></UpdateVariable>'), '<UpdateVariable><Analysis>x</Analysis></UpdateVariable>', '无 _id 后缀的合法配对标签不得被误剥');
  assert.equal(strip('普通正文没有标签'), '普通正文没有标签', '无标签正文原样返回');
}
// ② 元信息键归一化：驼峰/蛇形等价 + disable 别名反转 + keysecondary 别名
assert.match(v329, /const _normMetaKey = function/, 'meta 键应有归一化函数');
assert.match(v329, /keysecondary: 'secondary_keys', disable: 'enabled'/, '应有异形别名映射');
assert.ok(v329.includes('_metaInvert ? !/^(true|1|yes|是)$/i.test(v)'), 'disable 别名应布尔反转');
// ③ 通用提示词 PC 横向滚动（3.1.32 纠正对象）：开关卡片恢复纵向，顶部四分类 tab 滚轮+拖拽横滚
assert.match(v329, /class="cw-send-cards"/, '左栏卡片应包进 .cw-send-cards 容器');
assert.match(v329, /\.cw-send-cards\{display:flex;flex-direction:column/, '3.1.32 开关卡片行应恢复纵向堆叠（撤销 3.1.28 误横排）');
assert.match(v329, /_cwBindSendTabsHScroll/, '四分类 tab 条应有滚轮横滚+拖拽绑定');
assert.match(v329, /\.cw-send-tabs\{[^}]*flex-wrap:nowrap/, '分类 tab 条应不换行并横向溢出');
assert.match(v329, /\.cw-send-tabs\{[^}]*flex:0 0 auto/, 'tab 条应禁止在 flex 纵向面板中被压缩塌陷');
assert.match(v329, /\.cw-send-tab\{[^}]*min-height:28px/, '分类 tab 应为 28px 胶囊按钮（对标聊天区快捷条）');
assert.match(v329, /t\.scrollLeft \+= d/, 'tab 条滚轮 deltaY/deltaX 应转为 scrollLeft');
// ④ 备用开场白预览逐条编辑 + 新增
assert.ok(v329.includes("data-edit-index=\"' + escHtml(String(editIndex))"), 'sec() 应支持数组索引属性');
assert.match(v329, /data-pv-action="add-alt-greeting"/, '应有新增备用开场白按钮');
assert.ok(v329.includes('cardData[key][_fiSave] = newVal;'), '数组字段保存应按索引写回');
assert.ok(v329.includes('cardData[key][_fi] != null ? String(cardData[key][_fi])'), '数组字段读取应按索引取值');
// ⑤ 顶栏双主钮：导入钮恢复 + 写入/导入去闪烁但保留渐变质感（3.1.29 复核）
assert.ok(/id="importCardTopBtn"/.test(v329), '顶栏导入角色卡按钮应恢复');
assert.match(v329, /#saveBtn\.topbar-save,#importCardTopBtn\.topbar-import\{[^}]*background:transparent/, '双钮应为无底色透明描边（3.1.31）');
assert.match(v329, /color-mix\(in srgb,var\(--ink\) 22%,transparent\)/, '描边应使用主题变量自适应浅深主题');
assert.match(v329, /#saveBtn\.topbar-save,#importCardTopBtn\.topbar-import\{[^}]*color:var\(--ink-soft\)/, '按钮文字/图标应跟随主题次级墨色');
assert.ok(v329.includes('#saveBtn.topbar-save,#importCardTopBtn.topbar-import{width:36px;height:36px;padding:0;border-radius:50%'), '移动端双钮应统一为 36px 圆形图标钮');
assert.ok(/importTopBtn\.__cwImportBound/.test(v329), '恢复的导入钮应有事件绑定');
assert.ok(!/cwSavePulse/.test(v329), '写入酒馆常驻呼吸动画应移除');
assert.ok(!/cwImportShine/.test(v329), '导入钮周期扫光关键帧应移除');
assert.ok(!/animation:cwSaveShine/.test(v329), '写入酒馆周期扫光应移除');
assert.match(v329, /#saveBtn\.topbar-save:hover,#importCardTopBtn\.topbar-import:hover\{transform:translateY\(-1px\)/, '双钮应保留克制悬停上浮反馈');
// ⑥ 导入导出图标换托盘语义图标
assert.match(v329, /importArrow: 'M12 3v11m0 0l-4-4m4 4l4-4M4 17v2/, '导入图标应为托盘下载形态');
assert.match(v329, /exportArrow: 'M12 15V4m0 0L8 8m4-4l4 4M4 17v2/, '导出图标应为托盘上传形态');
// ⑦ 思考链路：摘要重绘带 reasoning + 缓存回退 + 无通道诊断
assert.match(v329, /_sumReasoning = curTabMessages\[_lastIdx\]\.reasoning/, '摘要合并重绘应携带 reasoning');
assert.match(v329, /_cwReasoningByMsg\['m' \+ msgIdx\]\) \? String\(_cwReasoningByMsg/, 'renderMessageSections 应回退缓存 reasoning');
assert.match(v329, /window\.__cwReasoningDiag = \{/, '流式结束应落思考通道诊断');
assert.match(v329, /reasoning 通道为空/, '无思考通道时应有明确用户提示');
assert.match(v329, /_streamReasoningAccum = reasoningText \|\| ''/, 'Agent 流式应累积 reasoning 快照兜底');
// ⑧ 更新日志含 3.1.28
assert.match(v329, /v: '3\.1\.28'/, '应用内更新日志应有 3.1.28 条目');
// ⑨ 更新日志含 3.1.29（顶栏双钮克制化重设计 + 导入钮恢复）
assert.match(v329, /v: '3\.1\.29'/, '应用内更新日志应有 3.1.29 条目');
assert.match(v329, /恢复顶栏「导入角色卡」按钮/, '3.1.29 日志应说明导入钮恢复');
// ⑩ 3.1.31：顶栏双钮无底色描边 + 主题自适应 currentColor 线性 SVG
assert.match(v329, /id="saveBtn"[\s\S]{0,400}?svgIcon\('save',\s*15,\s*'cw-topbar-ic'\)/, '写入酒馆钮应使用 currentColor 线性 SVG');
assert.match(v329, /id="importCardTopBtn"[\s\S]{0,400}?svgIcon\('download',\s*15,\s*'cw-topbar-ic'\)/, '导入角色卡钮应使用 currentColor 线性 SVG');
assert.ok(!v329.includes('CW_ICON_SAVE_B64'), '3.1.30 白色位图 base64 常量应移除');
assert.ok(!v329.includes('CW_ICON_IMPORT_B64'), '3.1.30 白色位图 base64 常量应移除');
assert.ok(v329.includes('svg.cw-topbar-ic{width:15px;height:15px'), 'PC 顶栏 SVG 图标应为 15px');
assert.ok(v329.includes('svg.cw-topbar-ic{width:16px;height:16px'), '移动端顶栏 SVG 图标应为 16px');
assert.match(v329, /v: '3\.1\.31'/, '应用内更新日志应有 3.1.31 条目');
assert.match(v329, /v: '3\.1\.30'/, '应保留 3.1.30 历史更新日志');
// ⑪ 3.1.32：四分类 tab 横滚纠正 / 模式记忆 / 修改并重试 / 正则编辑器 / 思考诊断导出
assert.match(v329, /v: '3\.1\.32'/, '应用内更新日志应有 3.1.32 条目');
assert.match(v329, /_cwLsRead\('cw_agent_auto_mode', '1'\)/, 'Agent/正常模式初始化应读本地持久化（默认 Agent）');
assert.match(v329, /_cwLsWrite\('cw_agent_auto_mode', agentAutoMode \? '1' : '0'\)/, '切换模式应写入 localStorage');
assert.ok(v329.includes('id="editMsgInlineRetry"'), '消息编辑弹窗应有「修改并重试」按钮');
assert.match(v329, /regenerateAnswerBelow\(msgIdx, \{ silent: true \}\)/, '用户消息修改并重试应走 regenerateAnswerBelow(silent)');
assert.match(v329, /regenerateAIMessage\(msgIdx, \{ silent: true \}\)/, 'AI 消息修改并重试应走 regenerateAIMessage(silent)');
assert.match(v329, /function openRegexManager\(/, '应有正则脚本管理模态函数');
assert.ok(v329.includes('id="cwRegexMgrBtn"'), '专项规范列应有正则管理入口按钮');
assert.match(v329, /function _cwStripRegexMarkdown\(/, '应有 markdown 外壳剥除函数');
assert.match(v329, /_tavernWriteCustomRegexes\(name, normalized\)/, '正则保存并同步应复用酒馆自定义正则写入链路');
assert.match(v329, /## 思考内容通道/, '诊断报告应新增思考内容通道节');
assert.match(v329, /window\.__cwReasoningDiag/, '诊断导出应能读取思考通道埋点');

// ===== 3.1.33：tab 滚轮边界吞掉 / 思考核心事件兜底 / 悬浮钮比例锚定 =====
// ① tab 条可横滚时到边界也 preventDefault（旧 canRight/canLeft 条件放行已移除，杜绝冒泡到整栏纵向）
assert.doesNotMatch(v329, /const canRight = t\.scrollLeft \+ t\.clientWidth < t\.scrollWidth - 1;/, 'tab 滚轮不得再按边界条件放行冒泡');
assert.match(v329, /可横滚：无条件吞掉并转横向/, 'tab 滚轮应无条件 preventDefault 并累加 scrollLeft');
// ② 思考通道：核心 STREAM_REASONING_DONE 兜底 + 多厂商字段提取 + 诊断增强（参考 chatbox-lite）
assert.match(v329, /STREAM_REASONING_DONE/, 'callAIStream 与 FE 路径应订阅酒馆核心 reasoning 完成事件');
assert.match(v329, /'stream_reasoning_done'/, '应回退字符串事件名 stream_reasoning_done');
assert.match(v329, /_coreReasoningDone/, '应累积核心完成态思考作为最终回退');
assert.match(v329, /coreDoneGot/, '诊断应记录核心完成事件是否收到');
assert.match(v329, /p\.thought === true/, '思考提取应支持 Gemini parts[].thought');
assert.match(v329, /p\.type === 'thinking'/, '思考提取应支持 Anthropic content[].thinking');
assert.match(v329, /_feCoreReasoning/, 'FE/Agent 父页面路径也应累积核心思考');
// ③ 悬浮钮：自由位置比例记忆 + rAF resize + 首帧防闪
assert.match(v329, /ratioX/, '悬浮钮应持久化自由位置水平比例');
assert.match(v329, /st\.posX = st\.ratioX \* Math\.max\(0, w - bw\)/, 'applyPosition 应按比例随视口宽度重算');
assert.match(v329, /_resizeRafId/, 'resize 应改 rAF 节流');
assert.match(v329, /pWin\.requestAnimationFrame\(function\(\) \{/, 'resize 回调应经 rAF 逐帧重定位');
assert.match(v329, /wrap\.style\.visibility = 'hidden'/, '图标 append 前应隐藏防首帧闪烁');
assert.match(v329, /wrap\.style\.visibility = 'visible'/, '首次定位后应恢复可见');
// ④ 更新日志含 3.1.33
assert.match(v329, /v: '3\.1\.33'/, '应用内更新日志应有 3.1.33 条目');

// ===== 3.1.40：开场白按需 + MVU 开场白双标签 + 状态栏多楼层联动 =====
// ① _cwCheckMvuOpeningTags 纯函数（new Function 提取函数体，不含 window 钩子）
{
  const body = v329.slice(v329.indexOf('function _cwCheckMvuOpeningTags('), v329.indexOf('try { window.__cwCheckMvuOpeningTags')) +
    '\nreturn _cwCheckMvuOpeningTags;';
  const checkMvuOpen = new Function(body)();
  // 非 MVU 一律跳过
  assert.deepEqual(checkMvuOpen('<UpdateVariable>x</UpdateVariable><StatusPlaceHolderImpl/>', [], false), [], '非 MVU 卡不应检查开场白标签');
  // MVU 但空开场白（按需未生成）跳过
  assert.deepEqual(checkMvuOpen('', [], true), [], '空开场白应跳过检查');
  assert.deepEqual(checkMvuOpen('   ', [''], true), [], '空白开场白与空备用开场白应跳过');
  // MVU 缺两个标签：first_mes + 1 条 alt 各缺 2 项 = 4
  const miss = checkMvuOpen('开场白正文', ['备用开场'], true);
  assert.equal(miss.length, 4, 'first_mes + 1 条 alt 各缺 2 标签应报 4 项');
  assert.ok(miss[0].includes('first_mes') && miss[0].includes('UpdateVariable'), '首项应定位 first_mes 缺 UpdateVariable');
  assert.ok(miss[1].includes('StatusPlaceHolderImpl'), '第二项应报 first_mes 缺占位符');
  assert.ok(miss[2].includes('备用开场白1') && miss[2].includes('UpdateVariable'), '第三项应定位备用开场白1');
  // 齐全不报错
  const ok = '<UpdateVariable><initvar>x: 1</initvar></UpdateVariable>\n<StatusPlaceHolderImpl/>';
  assert.deepEqual(checkMvuOpen(ok, [ok], true), [], 'MVU 开场白双标签齐全应无缺失');
  // 仅有 UpdateVariable、缺占位符
  const onlyPh = checkMvuOpen('<UpdateVariable>x</UpdateVariable>', [], true);
  assert.equal(onlyPh.length, 1, '有 UpdateVariable 但缺占位符应只报 1 项');
  assert.ok(onlyPh[0].includes('StatusPlaceHolderImpl'), '应报缺占位符');
}
// ② 提示词 / 校验 / 导出接入字符串断言
assert.ok(v329.includes('MVU_OPENING_MISSING_TAGS'), '校验面板应有 MVU 开场白缺失 warn code');
assert.ok(v329.includes('_cwCheckMvuOpeningTags(cardFirstMes, cardAltGreetings, hasMVUEntries)'), '导出装配应复核 MVU 开场白标签');
assert.ok(v329.includes('FIRST_MES_EMPTY') === false, '按需生成后不应再保留 FIRST_MES_EMPTY 告警');
// ③ 状态栏多楼层联动治理
assert.ok(v329.includes('function _cwIsLatestStatusMessage('), '状态栏模板应有楼层守卫函数');
assert.ok(v329.includes('仅最新楼层监听变量更新事件'), '状态栏 init 应仅最新楼层监听事件');
assert.ok(v329.includes('历史楼层保持快照，避免一次更新刷新全部楼层状态栏'), '历史楼层应保留快照不联动');
assert.ok(v329.includes('仅在当前最新一条回复的最末尾'), '第7条提醒应限定仅最新回复输出占位符');
assert.ok(v329.includes('多楼层联动治理（3.1.40）'), 'MVU_EXTRA_SPEC 应有多楼层治理说明');
// ④ 更新日志含 3.1.40
assert.match(v329, /v: '3\.1\.40'/, '应用内更新日志应有 3.1.40 条目');

// ===== 3.1.42：MVU 开场白改为遵循输出格式/更新规则，不再强制非空 =====
// ① 3.1.41 空值检测函数与 warn 接入应已移除（changelog 历史文本里出现函数名/code 不算）
assert.ok(!/function _cwCheckMvuOpeningEmptyVars\(/.test(v329), '空值检测函数定义应已移除');
assert.ok(!v329.includes("code: 'MVU_OPENING_EMPTY_INITVAR'"), '保存校验不应再 push 空值 warn code');
assert.ok(!v329.includes('_cwCheckMvuOpeningEmptyVars(cardFirstMes, cardAltGreetings, hasMVUEntries)'), '导出关口不应再调用空值检测');
// ② 3.1.40 标签存在性校验保留
assert.ok(v329.includes('function _cwCheckMvuOpeningTags('), '3.1.40 标签校验函数应保留');
assert.ok(v329.includes('MVU_OPENING_MISSING_TAGS'), '标签缺失 warn code 应保留');
// ③ 提示词新口径：格式/规则合规、允许规则内空值、五种操作
assert.ok(v329.includes('开局块遵循本卡格式与更新规则'), '主提示词应有 3.1.42 格式规则合规口径');
assert.ok(v329.includes('不强制非空'), '应明确不强制非空');
assert.ok(v329.includes('replace/delta/insert/remove/move'), '应列出 JSONPatch 五种操作');
assert.ok(v329.includes('第5条 [mvu_update]变量输出格式'), '应引用第5条变量输出格式');
assert.ok(v329.includes('第3条 [mvu_update]变量更新规则'), '应引用第3条变量更新规则');
assert.ok(v329.includes('规则允许的空集合'), '应说明规则允许的空集合可保留');
// ④ 旧的一刀切非空铁律文案应已从提示词移除（3.1.41 changelog 历史条目不含这些短语）
assert.ok(!v329.includes('开局变量非空铁律'), '旧 3.1.41 非空铁律提示词应已替换');
assert.ok(!v329.includes('开场白开局块非空'), '旧 MVU spec 非空标题应已替换');
// ⑤ 更新日志含 3.1.42
assert.match(v329, /v: '3\.1\.42'/, '应用内更新日志应有 3.1.42 条目');

// ===== 3.1.43：豆包风气泡 + 点击气泡直编 + composer 编辑区 =====
// ① 气泡皮肤：豆包蓝用户气泡/白下划线、AI 淡灰卡片、窄屏响应式
assert.ok(v329.includes('--cw-db-blue:#0064FC'), '应有豆包蓝变量');
assert.ok(v329.includes('--cw-db-ai-bg:#F5F5F5'), '应有 AI 淡灰底变量');
assert.ok(v329.includes('.chat-msg.user .bubble{'), '应有用户气泡样式规则');
assert.ok(v329.includes('text-decoration:underline'), '用户气泡应有白色下划线');
assert.ok(v329.includes('.chat-msg.assistant .bubble{'), '应有 AI 气泡样式规则');
assert.ok(v329.includes('@media (max-width:720px),(pointer:coarse)'), '应有窄屏/触屏响应式规则');
// ② 用户消息点击气泡直进编辑（AI 保留操作条）
assert.ok(v329.includes("logWarn('bubbleEdit'"), '用户气泡点击应直调编辑并带诊断');
assert.ok(v329.includes('用户消息（对标手机端豆包）单击气泡主体直接进入编辑'), '应有用户消息直编分流说明');
// ③ 编辑区 composer 化
assert.ok(v329.includes('cw-edit-card'), '编辑弹窗应有 composer 卡片');
assert.ok(v329.includes('cw-edit-textarea'), '应有 composer 文本框');
assert.ok(v329.includes('cw-edit-send'), '应有蓝色圆形主按钮');
assert.ok(v329.includes('cw-edit-mask'), '应有编辑遮罩');
assert.ok(v329.includes('cwEditMoreMenu'), '应有 ⊕ 更多菜单');
assert.ok(v329.includes('mask._cwOnVV'), '应接入 visualViewport 键盘避让');
assert.ok(v329.includes('cwSheetUp'), '窄屏底部抽屉应有上滑动画');
assert.ok(v329.includes('id="editMsgInlineRetry"'), '主按钮应复用修改并重试 id');
assert.ok(v329.includes('id="editMsgInlineOk"'), '次按钮应复用仅保存 id');
assert.ok(v329.includes('id="editMsgTextInline"'), '文本框应复用原 id');
assert.ok(v329.includes('Ctrl/⌘+Enter'), '应提示快捷键');
// ④ 更新日志含 3.1.43
assert.match(v329, /v: '3\.1\.43'/, '应用内更新日志应有 3.1.43 条目');

// ===== 3.1.44：默认展开正文去折叠条 + Agent 正文 Markdown 规范 =====
// ① 默认展开正文时正文分区平铺、不渲染 cp-section-header
assert.ok(v329.includes('cp-section-flat'), '应有默认展开平铺样式类');
assert.ok(v329.includes('_cwDefaultExpandBody && _isBodySec'), '正文分区应在开关开启时走平铺分支');
assert.ok(v329.includes('默认展开正文」开启时，正文分区直接平铺'), '应有平铺分支说明注释');
assert.ok(v329.includes('正文直接平铺显示，不显示折叠条'), '开关 title 应说明去折叠条');
// ② Agent 聊天正文 Markdown 强制规范
assert.ok(v329.includes('必须严格按 Markdown 规范排版'), '系统提示词应强制 Markdown 排版');
assert.ok(v329.includes('GFM 表格'), '应要求 GFM 表格');
assert.ok(v329.includes('标记必须成对闭合'), '应要求 Markdown 标记成对闭合');
assert.ok(v329.includes('世界书条目用 YAML 中文格式'), '应保留条目 YAML 规范边界');
// ③ 更新日志含 3.1.44
assert.match(v329, /v: '3\.1\.44'/, '应用内更新日志应有 3.1.44 条目');

// ===== C. 插件形态与模块树（v3.2）=====
{
  // 复用文件顶部读到的 pkg（避免重复声明）
  assert.equal(manifest.version, pkg.version, 'manifest 与 package 版本必须一致');
  assert.match(manifest.version, /^3\.2\./, 'v3.2 起为插件化版本号');
  assert.equal(manifest.js, 'index.js', 'manifest 入口应为 index.js');
  // 官方要求 hook 必须是入口模块的导出函数（public/scripts/extensions.js:406-465 按 manifest.hooks 取导出）
  const entry = await read('index.js');
  for (const [hook, fn] of Object.entries(manifest.hooks || {})) {
    assert.ok(new RegExp(`\\b${fn}\\b`).test(entry), `manifest.hooks.${hook} 指向 ${fn}，入口必须导出它`);
  }
  assert.ok(!manifest.css, '不应再向宿主注入旧自建 UI 样式');
  // 文档/构建常量的版本同步（审计 D1）：README 与架构文档允许保留历史版本号，
  // 所以断言「包含当前版本」；split.mjs 的 BUILD_VERSION 必须逐字等于 package.json。
  const readme = await read('README.md');
  const arch = await read('docs/ARCHITECTURE-3.2.md');
  const splitSrc = await read('tools/split.mjs');
  assert.ok(readme.includes(pkg.version), 'README 必须包含当前版本 ' + pkg.version);
  assert.ok(arch.includes(pkg.version), 'docs/ARCHITECTURE-3.2.md 必须包含当前版本 ' + pkg.version);
  assert.match(splitSrc, new RegExp(`BUILD_VERSION = '${pkg.version.replace(/\./g, '\\.')}'`),
    'tools/split.mjs 的 BUILD_VERSION 必须等于 package.json 的版本');
  // 远程代码引用必须锁 commit（审计 C4）：jsDelivr 的 gh/ 引用不带 @<sha> 就是浮动供应链
  const ghFloating = [];
  for (const f of await (async () => {
    const out = [];
    const walk = async (dir) => {
      for (const e of await readdir(dir, { withFileTypes: true })) {
        const full = join(dir, e.name);
        if (e.isDirectory()) await walk(full);
        else if (e.name.endsWith('.js')) out.push(full);
      }
    };
    await walk('src');
    return out;
  })()) {
    const code = await read(f);
    // 注意主机名：真实运行时 URL 走的是 testingcf.jsdelivr.net / fastly.jsdelivr.net 等
    // 子域，只匹配 cdn.jsdelivr.net 会空转（audit2/work-fix/D323.md 提醒 1）。
    for (const m of code.matchAll(/(?:[a-z0-9-]+\.)?jsdelivr\.net\/gh\/[^'"`\s)]+/g)) {
      if (!/@[0-9a-f]{7,40}\//.test(m[0])) ghFloating.push(f + ': ' + m[0]);
    }
  }
  assert.deepEqual(ghFloating, [], 'jsDelivr gh/ 远程引用必须锁 commit（审计 C4）');


  // 入口必须够薄：只做 base URL 解析 + 兼容层 + import 模块树
  const indexLines = index.split('\n').length;
  // 3.2.3 的入口多了 storage-migrate 迁移调用（压缩成 6 行），仍守在 90 行内。
  assert.ok(indexLines < 90, 'index.js 应保持薄入口（实际 ' + indexLines + ' 行）');
  assert.match(index, /__cardWriterV329Loaded/, '入口应有重入保护');
  assert.match(index, /installCompat\(\)/, '入口应先装宿主兼容层');

  // 单文件脚本必须已经消失
  const gone = await read('src/v329/cardwriter.js').then(() => false, () => true);
  assert.ok(gone, '单文件脚本 src/v329/cardwriter.js 应已删除');

  // 装配顺序：state 最先、boot 最后
  const main = await read('src/main.js');
  const imports = [...main.matchAll(/^import '\.\/(.+?)';$/gm)].map((m) => m[1]);
  assert.ok(imports.length >= 95, 'main.js 应装配全部模块（实际 ' + imports.length + '）');
  assert.equal(imports[0], 'core/state.js', '可变状态必须最先就位');
  assert.equal(imports[imports.length - 1], 'core/boot.js', '副作用与入口派发必须最后执行');

  // 体量分散：任何单文件不得超过 3200 行（原单文件 49524 行）
  const files = [];
  const scan = async (dir) => {
    for (const name of await readdir(dir)) {
      const full = dir + '/' + name;
      const st = await stat(full);
      if (st.isDirectory()) await scan(full);
      else if (name.endsWith('.js')) files.push(full);
    }
  };
  await scan('src');
  let biggest = ['', 0];
  let total = 0;
  for (const f of files) {
    const n = (await readFile(f, 'utf8')).split('\n').length;
    total += n;
    if (n > biggest[1]) biggest = [f, n];
  }
  assert.ok(biggest[1] < 3200, '单模块不应超过 3200 行：' + biggest[0] + ' ' + biggest[1] + ' 行');
  assert.ok(total > 45000, '模块合计行数应覆盖原脚本体量（实际 ' + total + ' 行 / ' + files.length + ' 个文件）');

  // 编辑器会话：E 注册表 + 13 个 part（声明相 defs / 语句相 run）
  const parts = files.filter((f) => /ui\/editor\/session-part-\d+\.js$/.test(f));
  assert.equal(parts.length, 13, '编辑器应拆成 13 个 part');
  for (const p of parts) {
    const code = await readFile(p, 'utf8');
    assert.match(code, /export function defs\(E\)/, 'part 应导出 defs(E) 声明相');
    assert.match(code, /export async function run\(E\)/, 'part 应导出 async run(E) 语句相');
  }
  const sessionParts = await read('src/ui/editor/session-parts.js');
  for (let i = 1; i <= 13; i++) {
    assert.match(sessionParts, new RegExp('part0?' + i + '\\b'), 'session-parts 应聚合 part' + i);
  }
  const stateJs = await read('src/core/state.js');
  assert.match(stateJs, /export const S = \{\};/, '可变状态应集中在 S 对象');
  const bootJs = await read('src/core/boot.js');
  assert.match(bootJs, /__cwV329/, 'boot 应注册 window.__cwV329');

  console.log('v3.2 插件形态检查通过：' + files.length + ' 个模块 / ' + total + ' 行 / 最大 ' + biggest[0] + ' ' + biggest[1] + ' 行');
}

console.log('v329 移植结构检查通过');

// ===== D323：英文上架文档 / manifest 英文字段 / 零 dependencies 硬门禁 / 工作树无 bundle.tar.gz =====
{
  const { existsSync } = await import('node:fs');
  const { execFileSync } = await import('node:child_process');
  const { fileURLToPath } = await import('node:url');
  const repoRoot = fileURLToPath(new URL('../', import.meta.url));

  // ① README.en.md 必须存在且非空，并覆盖安装步骤、jsDelivr 远程运行时说明、SillyTavern-Content 规则 10 说明
  const enReadmePath = join(repoRoot, 'README.en.md');
  assert.ok(existsSync(enReadmePath), 'README.en.md 必须存在');
  const enReadme = await readFile(enReadmePath, 'utf8');
  assert.ok(enReadme.trim().length > 0, 'README.en.md 不能为空');
  for (const token of ['Install', 'jsDelivr', 'SillyTavern-Content']) {
    assert.ok(enReadme.includes(token), 'README.en.md 必须包含关键内容：' + token);
  }

  // ② manifest.display_name / description 必须存在且为纯 ASCII 英文（SillyTavern-Content 规则 7）
  const asciiEnglish = /^[\x20-\x7E]+$/;
  assert.ok(
    typeof manifest.display_name === 'string' && asciiEnglish.test(manifest.display_name),
    'manifest.display_name 必须是非空英文（ASCII）字符串'
  );
  assert.ok(
    typeof manifest.description === 'string' && asciiEnglish.test(manifest.description),
    'manifest.description 必须是非空英文（ASCII）字符串'
  );

  // ③ 硬门禁：运行时零依赖，manifest 刻意不声明 dependencies（devDependencies 只属于 package.json 测试工具链）
  assert.ok(
    !Object.prototype.hasOwnProperty.call(manifest, 'dependencies'),
    'manifest.json 不得声明 dependencies（运行时零依赖硬门禁）'
  );
  const manifestRaw = await readFile(join(repoRoot, 'manifest.json'), 'utf8');
  assert.ok(
    !/"dependencies"\s*:/.test(manifestRaw),
    'manifest.json 文本中不得出现 dependencies 键（含嵌套）'
  );

  // ④ 工作树不得残留误入版本库的 bundle.tar.gz：文件系统检查始终执行；
  //    git 可用时再断言它未被索引跟踪（非 git 环境如源码包下载则跳过跟踪检查）
  assert.ok(
    !existsSync(join(repoRoot, 'bundle.tar.gz')),
    '工作树不得存在 bundle.tar.gz（3.1.66 误入的同步包）'
  );
  try {
    const trackedBundle = execFileSync('git', ['ls-files', '--', 'bundle.tar.gz'], {
      cwd: repoRoot,
      encoding: 'utf8',
    }).trim();
    assert.equal(trackedBundle, '', 'bundle.tar.gz 不得被 git 跟踪（git ls-files 应为空）');
  } catch (_gitErr) {
    // git 不可用或当前目录不是仓库：文件系统断言已覆盖，跳过索引检查
  }

  console.log('D323 双语/卫生断言通过：README.en.md、英文 manifest 字段、无 dependencies、无 bundle.tar.gz');
}
