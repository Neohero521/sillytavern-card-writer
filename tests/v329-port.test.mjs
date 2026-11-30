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
  assert.match(v329, /if \(Date\.now\(\) - \(body\.__cwRenderTs \|\| 0\) < 400\) return;/, '重渲染后 400ms 内的 toggle 不应触发自动滚动');
  assert.match(v329, /focus\(\{ preventScroll: true \}\)/, '搜索框焦点恢复不应引发滚动');
}
assert.match(v329, /禁止新建重复条目——用 ::: rename 原条目名 → 期望名/, '名单不匹配的打回指令应要求改名而非新建');

// ===== 3.1.0：大卡输出被 4096 锁死 + 插件注入不可用 =====
// ① 生成参数必须集中构造，且 max_tokens 只能经 custom_api 透传（酒馆助手 GenerateConfig 只认 custom_api）
assert.doesNotMatch(v329, /max_tokens: typeof p\.max_tokens/, '顶层 max_tokens 会被酒馆助手丢弃，不得再平铺');
assert.doesNotMatch(v329, /const TAVERN_GENERATION_PARAMS = \{[\s\S]{0,300}?max_tokens/, 'TAVERN_GENERATION_PARAMS 不应再含 max_tokens');
assert.match(v329, /function _cwBuildGenParams\(opts\)/, '应集中构造生成参数');
assert.match(v329, /gp\.custom_api = \{ max_tokens: lim \}/, '输出上限必须经 custom_api.max_tokens 透传');
assert.match(v329, /const CW_OUTPUT_AUTO_FLOOR = 8192;/, '自动模式应有最低输出上限');
assert.equal((v329.match(/genParams = _cwBuildGenParams\(\);/g) || []).length, 2, 'callAI 与 callAIStream 都应走统一构造点');
assert.match(v329, /let genParams = _cwBuildGenParams\(\);\n/, 'callAI 的参数变量需可被 token 超限回退改写');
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
{
  // 行为断言：_cwBuildGenParams 在三种偏好下生成的对象（切出纯函数 + 打桩依赖后实际执行）
  const fn = new Function(
    'TAVERN_GENERATION_PARAMS', '_cwLsRead', '_cwPresetMaxTokens', 'CW_OUTPUT_AUTO_FLOOR', 'CW_OUTPUT_TOKENS_KEY',
    slice('function _cwOutputTokenPref(', 'function _cwIsTokenLimitError(') + '\nreturn { _cwOutputTokenPref, _cwOutputTokenLimit, _cwBuildGenParams, _cwEffectiveMaxTokens };'
  );
  const mk = (pref, preset) => fn({ temperature: 1, top_p: 0.9 }, () => pref, () => preset, 8192, 'szxq_output_tokens');
  const follow = mk('follow', 4096);
  assert.equal(follow._cwOutputTokenLimit(), 0, 'follow 模式不应覆盖');
  assert.equal(follow._cwEffectiveMaxTokens(), 4096, 'follow 模式生效值应为酒馆预设');
  assert.ok(!follow._cwBuildGenParams().custom_api, 'follow 模式不应传 custom_api');
  const auto = mk('auto', 4096);
  assert.equal(auto._cwOutputTokenLimit(), 8192, 'auto 模式应把 4096 抬到 8192');
  assert.equal(auto._cwBuildGenParams().custom_api.max_tokens, 8192, 'auto 模式应经 custom_api 传 8192');
  const big = mk('16384', 4096);
  assert.equal(big._cwBuildGenParams().custom_api.max_tokens, 16384, '手动档应按所选值透传');
  assert.ok(!big._cwBuildGenParams({ noCap: true }).custom_api, 'noCap 时不应覆盖（避免超模型能力反复失败）');
  assert.equal(auto._cwBuildGenParams().temperature, 1, '采样参数应保留');
}

console.log('v329 移植结构检查通过');
