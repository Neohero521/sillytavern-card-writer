/* 生成树补丁层（POSTGEN）
 *
 * 背景：`src/**` 除 `compat/tavern-helper.js`、`st.js`、`main.js`、`patch/*` 外，全部由
 * `tools/split.mjs` 从 3.1.66 的单闭包脚本机器生成，`tools/equiv.mjs --strict` 要求这些模块
 * 与基线「标识符 / 字面量 / 注释 / 控制结构 / 顶层声明」逐字等价。等价闸门是重构期最硬的守门线，
 * 但审计发现的少数缺陷（finish_reason 正则、CDN 浮动引用）确实长在生成代码里。
 *
 * 因此设这一层：**所有对生成文件的修改都必须登记成一条 find/replace**，由工具统一应用：
 *   - `tools/split.mjs` 生成完模块树后，按顺序应用本表；
 *   - `tools/equiv.mjs` 校验前，对基线源码应用同样的 find/replace（多数片段在基线里逐字存在），
 *     从而让「等价」的语义变成「基线 + 已登记的补丁」；
 *   - `tests/postgen.test.mjs` 断言每条补丁在生成树里已生效（find 不存在、replace 存在），
 *     并且 find 在应用前的原文里唯一命中。
 *
 * 规则：
 *   1. `find` 必须唯一命中（应用时会断言），不要写跨文件/跨函数的宽松片段；
 *   2. `why` 写清缺陷与后果，`ref` 写依据（宿主源码 file:line / 官方文档 / 审计编号）；
 *   3. 宁可在 patch 层写新代码，也不要随手往这里加条目——只有「必须改生成代码本体」才登记。
 */

export const POSTGEN = [
  {
    file: 'src/core/net.js',
    find: `                    const fm = last.match(/"([A-Za-z_]+)"/);`,
    replace: `                    const fm = last.match(/"finish_reason"\\s*:\\s*"([A-Za-z_]+)"/);`,
    why: '抓包面板的 finish_reason 解析用 last.match(/"([A-Za-z_]+)"/) 抓的是 JSON 的**键名**，'
      + '实测把 finish 恒填成 "finish_reason"，导致「上次请求」面板永远显示错误值。'
      + '改成从 "finish_reason":"xxx" 里取捕获组。',
    ref: '审计 D7；src/core/net.js:99-103（命中点在模块内唯一）',
  },
  {
    file: 'src/ui/send-panel.js',
    find: `  const D = _sendDoc();
  if (D.getElementById('cwSendStyle')) return;`,
    replace: `  const D = _sendDoc();
  // ★3.2.2（审计 D6）：_sendDoc() 在 S._sendUIDoc 缺失时回退到宿主 document，
  //   那份样式里有 4 条无前缀选择器（.send-content-panel / .ctx-actions*），
  //   注入父页面就会污染酒馆全局样式。面板只属于编辑器/预览 iframe，宿主文档直接跳过。
  if (!D || D === document) return;
  if (D.getElementById('cwSendStyle')) return;`,
    why: '发送面板样式在「没有 iframe 文档」时会回退注入宿主 document，携带 4 条无前缀选择器，'
      + '污染酒馆父页面样式（审计 #19/D6）。加一道「只在扩展自己的文档里注入」的闸。',
    ref: '审计 D6；src/ui/send-panel.js:24-30（_sendDoc 回退 document）、:30 无前缀选择器',
  },
  {
    file: 'src/st/tavern-write.js',
    find: `    const formData = new FormData();
    formData.append('name', name);
    // 最小化字段：只需 name，其余字段后续由 _tavernWriteCharacterData 填充`,
    replace: `    const formData = new FormData();
    // ★3.2.2（审计 B3）：ST 1.19.1 的 /api/characters/create 强制 ch_name
    //   （src/endpoints/characters.js:1029 sanitize(request.body.ch_name)，缺失即 500），
    //   name 只是旧宿主的冗余镜像；同时补完整 json_data（服务端以 tryParse(json_data)||{} 打底，
    //   见 characters.js:567），并按服务端真实解析规则修正 tags / alternate_greetings 的形态：
    //   tags 是逗号分隔字符串（characters.js:609-611），alternate_greetings 是多值字段（:573-577）。
    formData.append('ch_name', name);
    formData.append('name', name);
    const _emptyV2 = {
      name: name, description: '', personality: '', scenario: '', first_mes: '', mes_example: '',
      creator_notes: '', system_prompt: '', post_history_instructions: '', tags: [], creator: '',
      character_version: '', alternate_greetings: [], extensions: {},
    };
    formData.append('json_data', JSON.stringify(_emptyV2));`,
    why: '兜底建卡只发 {name}，宿主 1.19.1 需要 ch_name（否则 500）与完整 json_data（否则卡片 data 全空）；'
      + 'tags/alternate_greetings 传 "[]" 会被服务端切成元素本身。该分支当前不可达（compat 已安装 createCharacter），'
      + '此处做防御性加固，避免接线变化后重新踩坑（审计 B3）。',
    ref: '审计 B3；/home/user/st-dev/src/endpoints/characters.js:1029,567,573-577,609-611；audit2/work-fix/A-postgen-requests.md',
  },
  {
    file: 'src/st/tavern-write.js',
    find: `    formData.append('tags', '[]');
    formData.append('alternate_greetings', '[]');`,
    replace: `    formData.append('tags', '');
    // 多值字段：空备用开场白直接不 append（传字符串会被包成 ['[]']）`,
    why: '同一条 B3 加固的后半段：tags 按逗号 split，传 "[]" 会得到 ["[]"]；alternate_greetings 是多值字段，'
      + '传字符串同样被包成单元素。空值应传空串/不传。',
    ref: '审计 B3；characters.js:573-577,609-611',
  },
  {
    file: 'src/st/tavern-write.js',
    find: `    const resp = await fetch(_createUrl, {
      method: 'POST',
      body: formData
    });`,
    replace: `    // CSRF：ST 1.19.1 默认开启（src/server-main.js:168-200），/api/characters/create 是 POST。
    //   取头口径与 src/patch/compliance.js 一致：getRequestHeaders 在 1.19.x 是 script.js 的 ESM 导出，
    //   window 上通常没有，所以这里同时支持 context 与全局两条路，取不到就不带头（CSRF 关闭场景）。
    let _createHeaders = {};
    try {
      const _ctxH = (window.SillyTavern && window.SillyTavern.getContext) ? window.SillyTavern.getContext() : null;
      if (_ctxH && typeof _ctxH.getRequestHeaders === 'function') _createHeaders = _ctxH.getRequestHeaders({ omitContentType: true }) || {};
      else if (typeof window.getRequestHeaders === 'function') _createHeaders = window.getRequestHeaders({ omitContentType: true }) || {};
    } catch (_eHdr) { _createHeaders = {}; }
    const resp = await fetch(_createUrl, {
      method: 'POST',
      headers: _createHeaders,
      body: formData
    });`,
    why: '兜底建卡的裸 fetch 不带 X-CSRF-Token，CSRF 开启时必然 403（审计 B3/C2 同源问题，'
      + '正常路径已由 patch/compliance.js 兜住，这里给死代码也补上，避免将来重新启用时静默 403）。',
    ref: '审计 B3/C2；src/server-main.js:168-200；public/script.js:647',
  },

  // ---- 远程 CDN 引用锁定（审计 C4；取证与 curl 证据见 audit2/work-fix/D.md 与 curl-evidence/）

  {
    file: 'src/mvu/initvar.js',
    find: `const _head = "import { registerMvuSchema } from 'https://testingcf.jsdelivr.net/gh/StageDog/tavern_resource/dist/util/mvu_zod.js';";`,
    replace: `const _head = "import { registerMvuSchema } from 'https://testingcf.jsdelivr.net/gh/StageDog/tavern_resource@1d4ff741c1a11646a4466e4e5b1211d06f783ca6/dist/util/mvu_zod.js';";`,
    why: `补写 MVU zod 头的 _head 常量把 mvu_zod.js 写成不带 commit 的 gh 浮动引用（jsDelivr 实测解析到 0.3.464，响应 max-age=604800），上游若移动/投毒会随缓存窗口影响所有新生成的角色卡脚本。锁到默认分支 HEAD 1d4ff741（200，x-jsd-version=完整 sha，cache-control: immutable，与浮动 URL 下载体 sha256 一致 e540ab99589ad83d…）。`,
    ref: `审计 C4/R39；curl-evidence/mvu_zod_unpinned.headers、mvu_zod_pinned.headers；https://github.com/SillyTavern/SillyTavern-Content/blob/main/README.md 规则10；基线 tools/reference/cardwriter.3.1.66.js:21245`,
  },
  {
    file: 'src/mvu/initvar.js',
    find: `const HEADER = "import { registerMvuSchema } from 'https://testingcf.jsdelivr.net/gh/StageDog/tavern_resource/dist/util/mvu_zod.js';`,
    replace: `const HEADER = "import { registerMvuSchema } from 'https://testingcf.jsdelivr.net/gh/StageDog/tavern_resource@1d4ff741c1a11646a4466e4e5b1211d06f783ca6/dist/util/mvu_zod.js';`,
    why: `generateMvuSchemaScript 的 HEADER 模板同样是未锁 commit 的 mvu_zod.js 浮动 URL（initvar.js:197），锁到 1d4ff741；find 在分号前截断以避开源码里的字面 \\n\\n 转义，替换不改动后续模板。`,
    ref: `审计 C4/R39；curl-evidence/mvu_zod_pinned.headers；基线 cardwriter.3.1.66.js:21295`,
  },
  {
    file: 'src/worldbook/normalize.js',
    find: `https://testingcf.jsdelivr.net/gh/StageDog/tavern_resource/dist/util/mvu_zod.js`,
    replace: `https://testingcf.jsdelivr.net/gh/StageDog/tavern_resource@1d4ff741c1a11646a4466e4e5b1211d06f783ca6/dist/util/mvu_zod.js`,
    why: `世界书规范化补 import 头（normalize.js:376）写入的 mvu_zod.js 浮动 URL；该文件内完整 URL 仅 1 处（其余 mvu_zod 字样为检测 token），锁 commit。`,
    ref: `审计 C4；curl-evidence/mvu_zod_pinned.headers；基线 cardwriter.3.1.66.js:11083`,
  },
  {
    file: 'src/ui/editor/session-part-11.js',
    find: `https://testingcf.jsdelivr.net/gh/StageDog/tavern_resource/dist/util/mvu_zod.js`,
    replace: `https://testingcf.jsdelivr.net/gh/StageDog/tavern_resource@1d4ff741c1a11646a4466e4e5b1211d06f783ca6/dist/util/mvu_zod.js`,
    why: `编辑器保存时把任意 mvu_schema/mvu_zod import 归一化到标准 URL 的替换串（session-part-11.js:1508）；该文件完整 URL 仅 1 处（1425/1500 行的 indexOf('mvu_zod') 是检测字符串，不含 URL），锁 commit。`,
    ref: `审计 C4；curl-evidence/mvu_zod_pinned.headers；基线 cardwriter.3.1.66.js:41012`,
  },
  {
    file: 'src/prompts/domain-spec.js',
    find: `    '【变量结构脚本模板】\\n' +
    '  import { registerMvuSchema } from \\'https://testingcf.jsdelivr.net/gh/StageDog/tavern_resource/dist/util/mvu_zod.js\\';`,
    replace: `    '【变量结构脚本模板】\\n' +
    '  import { registerMvuSchema } from \\'https://testingcf.jsdelivr.net/gh/StageDog/tavern_resource@1d4ff741c1a11646a4466e4e5b1211d06f783ca6/dist/util/mvu_zod.js\\';`,
    why: `【变量结构脚本模板】提示词示例（domain-spec.js:540）要求模型逐字照抄的浮动 URL。改成 pin 后 AI 新产出的卡脚本默认带 commit；这是给模型看的文本，不影响扩展自身运行时，旧卡需重新生成或经保存归一化才会更新。`,
    ref: `审计 C4/R39（c 类：提示词文本）；curl-evidence/mvu_zod_pinned.headers；基线 cardwriter.3.1.66.js:16961`,
  },
  {
    file: 'src/prompts/domain-spec.js',
    find: `    '【完整示例】\\n' +
    '  import { registerMvuSchema } from \\'https://testingcf.jsdelivr.net/gh/StageDog/tavern_resource/dist/util/mvu_zod.js\\';`,
    replace: `    '【完整示例】\\n' +
    '  import { registerMvuSchema } from \\'https://testingcf.jsdelivr.net/gh/StageDog/tavern_resource@1d4ff741c1a11646a4466e4e5b1211d06f783ca6/dist/util/mvu_zod.js\\';`,
    why: `【完整示例】提示词（domain-spec.js:554）中的同一浮动 URL；与 540 行字面相同，用前一行【完整示例】锚点保证唯一命中。`,
    ref: `审计 C4/R39（c 类）；curl-evidence/mvu_zod_pinned.headers；基线 cardwriter.3.1.66.js:16975`,
  },
  {
    file: 'src/prompts/domain-spec.js',
    find: `路径逐字照抄：\`import { registerMvuSchema } from \\'https://testingcf.jsdelivr.net/gh/StageDog/tavern_resource/dist/util/mvu_zod.js\\';\``,
    replace: `路径逐字照抄：\`import { registerMvuSchema } from \\'https://testingcf.jsdelivr.net/gh/StageDog/tavern_resource@1d4ff741c1a11646a4466e4e5b1211d06f783ca6/dist/util/mvu_zod.js\\';\``,
    why: `import 铁律（domain-spec.js:739）要求模型逐字照抄的浮动 URL；改 pin 后模型输出的 import 头可复现。注意该行同时是给模型的强约束，改动会改变后续 AI 生成内容（影响评估见 D.md §3.5）。`,
    ref: `审计 C4/R39（c 类）；curl-evidence/mvu_zod_pinned.headers；基线 cardwriter.3.1.66.js:17158`,
  },
  {
    file: 'src/profile/user-profile.js',
    find: `import'https://testingcf.jsdelivr.net/gh/MagicalAstrogy/MagVarUpdate/artifact/bundle.js';`,
    replace: `import'https://testingcf.jsdelivr.net/gh/MagicalAstrogy/MagVarUpdate@008f155167284a2201dd68c700199eef195845cb/artifact/bundle.js';`,
    why: `自动注入 MVU 运行时脚本（user-profile.js:399）写入的 MagVarUpdate bundle 为不带版本的 gh 浮动引用（实测解析到 0.201.0，max-age=604800）。锁默认分支 HEAD 008f1551（200，immutable；与浮动体 sha256 一致 67a07d2b…）。注意：bundle 内部仍有 7 个未锁版本的 npm +esm 传递依赖，pin 入口不等于全依赖锁定（见 D.md §4.2）。`,
    ref: `审计 C4/R39；curl-evidence/mvu_bundle_unpinned.headers、mvu_bundle_pinned.headers；基线 cardwriter.3.1.66.js:22408`,
  },
  {
    file: 'src/st/tavern-scripts.js',
    find: `import'https://testingcf.jsdelivr.net/gh/MagicalAstrogy/MagVarUpdate/artifact/bundle.js';`,
    replace: `import'https://testingcf.jsdelivr.net/gh/MagicalAstrogy/MagVarUpdate@008f155167284a2201dd68c700199eef195845cb/artifact/bundle.js';`,
    why: `_tavernWriteMvuRuntime 写入的同一 MVU bundle 浮动 URL（tavern-scripts.js:151），锁 008f1551。`,
    ref: `审计 C4/R39；curl-evidence/mvu_bundle_pinned.headers；基线 cardwriter.3.1.66.js:24183`,
  },
  {
    file: 'src/ui/editor/session-part-11.js',
    find: `import'https://testingcf.jsdelivr.net/gh/MagicalAstrogy/MagVarUpdate/artifact/bundle.js';`,
    replace: `import'https://testingcf.jsdelivr.net/gh/MagicalAstrogy/MagVarUpdate@008f155167284a2201dd68c700199eef195845cb/artifact/bundle.js';`,
    why: `编辑器会话内自动注入 MVU bundle（session-part-11.js:193）的同一浮动 URL，锁 008f1551；该文件内完整 URL 仅 1 处（1426/1882 行的 indexOf('bundle.js') 为检测 token）。`,
    ref: `审计 C4/R39；curl-evidence/mvu_bundle_pinned.headers；基线 cardwriter.3.1.66.js:39703`,
  },
  {
    file: 'src/worldbook/fixed-scripts.js',
    find: `import 'https://testingcf.jsdelivr.net/gh/StageDog/tavern_resource/dist/酒馆助手/自动安装插件/index.js'`,
    replace: `import 'https://testingcf.jsdelivr.net/gh/StageDog/tavern_resource@1d4ff741c1a11646a4466e4e5b1211d06f783ca6/dist/酒馆助手/自动安装插件/index.js'`,
    why: `EJS 卡自动安装器脚本（fixed-scripts.js:26，审计 hint 未列、本次全量扫描新增）同样是未锁 commit 的远程代码，会作为卡脚本在酒馆助手环境执行（实测解析到 0.3.471；pin 后 200 immutable，sha256 66c1349a…）。锁 1d4ff741。其 data 里的 codeberg.org/zonde306/ST-Prompt-Template 是交给安装器的 git 目标 URL（由酒馆 /api/extensions/install 克隆），不是本扩展直接 import 的代码，不在本条目范围。`,
    ref: `审计 C4 补充项；curl-evidence/ejs_installer_unpinned.headers、ejs_installer_pinned.headers；基线 cardwriter.3.1.66.js:10379`,
  },
];

/** 把补丁应用到一段文本；assertUnique 为真时要求 find 唯一命中 */
export function applyToText(file, text, { assertUnique = true } = {}) {
  let out = text;
  const applied = [];
  for (const p of POSTGEN) {
    if (p.file !== file) continue;
    if (!out.includes(p.find)) {
      if (out.includes(p.replace)) continue; // 已应用（幂等）
      throw new Error(`[postgen] ${file}: find 片段未命中，补丁已漂移：${p.why.slice(0, 40)}…`);
    }
    const hits = out.split(p.find).length - 1;
    if (assertUnique && hits !== 1) {
      throw new Error(`[postgen] ${file}: find 命中 ${hits} 次（要求唯一）：${p.why.slice(0, 40)}…`);
    }
    out = out.split(p.find).join(p.replace);
    applied.push(p);
  }
  return { text: out, applied };
}

/** 基线源码侧的补丁：只应用 find 在基线里确实存在的条目（模块树专属补丁命中不了基线） */
export function applyToBaseline(src) {
  let out = src;
  const skipped = [];
  for (const p of POSTGEN) {
    if (!out.includes(p.find)) { skipped.push(p); continue; }
    out = out.split(p.find).join(p.replace);
  }
  return { src: out, skipped };
}

export function filesTouched() {
  return [...new Set(POSTGEN.map((p) => p.file))];
}
