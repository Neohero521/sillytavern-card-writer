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

console.log('v329 移植结构检查通过');
