import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (p) => readFile(new URL('../' + p, import.meta.url), 'utf8');

const v329 = await read('src/v329/cardwriter.js');
const bridge = await read('src/bridge.js');
const index = await read('index.js');
const manifest = JSON.parse(await read('manifest.json'));

assert.ok(v329.split('\n').length > 43000, '原脚本正文应完整移植');
assert.equal((v329.match(/__cwAgentBridge\.applyAssetOp/g) || []).length, 6, '六个资产执行函数应接 Agent 桥');
assert.match(index, /src\/compat\/tavern-helper\.js/, '入口应先装宿主兼容层');
assert.match(index, /src\/bridge\.js/, '入口应先装 Agent 桥');
assert.match(index, /src\/v329\/cardwriter\.js/, '入口应加载原脚本');
assert.match(bridge, /固定脚本受保护/, '固定 MVU 脚本保护应存在');
assert.match(bridge, /系统固定正则受保护/, '固定正则保护应存在');
assert.match(bridge, /_action: read/, '应支持原版 read 协议');
assert.match(manifest.version, /^3\./);
assert.equal(manifest.version, JSON.parse(await read('package.json')).version);
assert.ok(!manifest.css, '不应再向宿主注入旧自建 UI 样式');

console.log('v329 移植结构检查通过');
