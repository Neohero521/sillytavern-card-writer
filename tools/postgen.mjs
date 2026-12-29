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

  // ---- 3.2.3（审计 C323）：四个全局人设/头像 localStorage 键加 cw_ 前缀 + 旧键读取/写入回退 ----
  // 背景：userPersona/aiPersona/userAvatar/aiAvatar 是无前缀键，与宿主/其他扩展共用命名空间，
  //   且直接改名会让老存档读不到。迁移模块 src/patch/storage-migrate.js 负责一次性「读旧→写新→删旧」，
  //   失败保留旧键；生成代码侧的读取必须永远能回退旧键，写入新键失败时也回退写旧键。
  // 注意：以下 find 均为**不含行首缩进的单行子串**，因为生成树（E. 前缀、缩进重排）与 3.1.66 基线
  //   （function 声明、doc 局部变量、8 空格缩进）的多行文本并不逐字相同；单行子串在两边都逐字存在，
  //   applyToBaseline 才能把同一补丁应用到基线，equiv --strict 的字面量/标识符/控制结构多重集才一致。

  {
    file: 'src/ui/editor/session-part-06.js',
    find: `const key = role === 'user' ? 'userAvatar' : 'aiAvatar';`,
    replace: `const key = role === 'user' ? 'cw_userAvatar' : 'cw_aiAvatar';`,
    replaceAll: true,
    why: '头像选键三元组在 triggerAvatarUpload（写入，session-part-06.js:758）与 refreshAllAvatars（读取，:820）各出现一次，文本完全相同且两处都要改成 cw_ 前缀，故 replaceAll 全量替换；替换后写入口写 cw_ 键、读取口先读 cw_ 键。',
    ref: '审计 C323；src/ui/editor/session-part-06.js:758,820；基线 tools/reference/cardwriter.3.1.66.js:32556,32619',
  },
  {
    file: 'src/ui/editor/session-part-06.js',
    find: `const saved = localStorage.getItem(key);`,
    replace: `const saved = localStorage.getItem(key) ?? localStorage.getItem(role === 'user' ? 'userAvatar' : 'aiAvatar');`,
    why: '头像读取回退：cw_ 新键为 null（未迁移/迁移失败/隐私模式）时回退读旧无前缀键，旧头像不丢。必须用 ?? 而非 ||：新键是空字符串（用户主动清空）时不能再用旧值把头像「复活」。',
    ref: '审计 C323；src/ui/editor/session-part-06.js:821；基线 cardwriter.3.1.66.js:32620',
  },
  {
    file: 'src/ui/editor/session-part-06.js',
    find: `localStorage.setItem(key, dataUrl);`,
    replace: `(function (_cwAvatarK, _cwAvatarV) { try { localStorage.setItem(_cwAvatarK, _cwAvatarV); } catch (_cwAvatarSetErr) { try { localStorage.setItem(role === 'user' ? 'userAvatar' : 'aiAvatar', _cwAvatarV); } catch (_cwAvatarSetErr2) { /* cw_ 新键与旧键均不可写（quota/隐私模式/SecurityError）：本次头像保存放弃，已有存档的读取回退不受影响 */ } } })(key, dataUrl);`,
    why: '头像写入回退：cw_ 新键 setItem 抛错（配额超限/隐私模式/SecurityError）时改写旧键，尽量保证本次头像不丢；旧键也失败则吞掉异常，不阻断编辑器后续流程。读取侧 ?? 回退保证旧键仍生效。用 IIFE 传参而非原样包 try/catch，是为了让 find 的原语句不成为 replace 的子串（postgen 幂等与「find 必须消失」守门要求）。',
    ref: '审计 C323；src/ui/editor/session-part-06.js:802；基线 cardwriter.3.1.66.js:32600',
  },
  {
    file: 'src/ui/editor/session-part-06.js',
    find: `const aiP = (localStorage.getItem('aiPersona') || '').trim();`,
    replace: `const aiP = (localStorage.getItem('cw_aiPersona') ?? localStorage.getItem('aiPersona') ?? '').trim();`,
    why: 'AI 全局人设读取：先读 cw_aiPersona，缺失（null）再回退旧 aiPersona；?? 链保留空串语义，用户清空后不会被旧键复活。',
    ref: '审计 C323；src/ui/editor/session-part-06.js:1128；基线 cardwriter.3.1.66.js:32943',
  },
  {
    file: 'src/ui/editor/session-part-06.js',
    find: `const userP = (localStorage.getItem('userPersona') || '').trim();`,
    replace: `const userP = (localStorage.getItem('cw_userPersona') ?? localStorage.getItem('userPersona') ?? '').trim();`,
    why: '用户全局人设读取：先读 cw_userPersona，缺失再回退旧 userPersona；语义同 AI 人设。',
    ref: '审计 C323；src/ui/editor/session-part-06.js:1129；基线 cardwriter.3.1.66.js:32944',
  },
  {
    file: 'src/ui/editor/session-part-06.js',
    find: `const key = role === 'user' ? 'userPersona' : 'aiPersona';`,
    replace: `const key = role === 'user' ? 'cw_userPersona' : 'cw_aiPersona';`,
    why: '人设编辑弹窗选键（editPersona，session-part-06.js:1145）改为 cw_ 前缀；保存写入点 :1172 与读取点 :1147 共用该 key。',
    ref: '审计 C323；src/ui/editor/session-part-06.js:1145；基线 cardwriter.3.1.66.js:32958',
  },
  {
    file: 'src/ui/editor/session-part-06.js',
    find: `const cur = localStorage.getItem(key) || '';`,
    replace: `const cur = localStorage.getItem(key) ?? localStorage.getItem(role === 'user' ? 'userPersona' : 'aiPersona') ?? '';`,
    why: '人设编辑弹窗打开时的当前值读取（session-part-06.js:1147）也要回退旧键：迁移失败/未迁移时 textarea 仍显示旧人设，而不是空白。?? 链保证新键为空串（用户已清空）时不被旧值复活。',
    ref: '审计 C323；src/ui/editor/session-part-06.js:1147；基线 cardwriter.3.1.66.js:32960',
  },
  {
    file: 'src/ui/editor/session-part-06.js',
    find: `localStorage.setItem(key, val);`,
    replace: `(function (_cwPersonaK, _cwPersonaV) { try { localStorage.setItem(_cwPersonaK, _cwPersonaV); } catch (_cwPersonaSetErr) { try { localStorage.setItem(role === 'user' ? 'userPersona' : 'aiPersona', _cwPersonaV); } catch (_cwPersonaSetErr2) { /* cw_ 新键与旧键均不可写（quota/隐私模式/SecurityError）：本次人设保存放弃，已有存档仍可经读取回退访问 */ } } })(key, val);`,
    why: '人设保存写入回退：cw_ 新键 setItem 失败时改写旧键，避免迁移失败/配额异常时用户编辑的人设丢失；旧键也失败则吞错，不影响弹窗关闭等后续 UI。IIFE 传参同样是为保证 postgen 幂等（find 不成为 replace 子串）。',
    ref: '审计 C323；src/ui/editor/session-part-06.js:1172；基线 cardwriter.3.1.66.js:32985',
  },
  // ★3.2.4 移动端竖屏发图后 composer 不可用（row 布局 + 预览条 + 发送键 has-text + 残留横向滚动）
  {
    file: 'src/ui/editor/session-part-03.js',
    find: `#composer{flex-direction:row;align-items:flex-end;gap:6px;padding:8px 10px;`,
    replace: `#composer{flex-direction:row;flex-wrap:wrap;align-items:flex-end;gap:6px;row-gap:6px;padding:8px 10px;`,
    why: `3.2.4 移动竖屏（≤480px）发图后输入框打不进字、发送键点不到：3.1.57 把 #composer 改成 row 单行胶囊，而图片/文件预览条是 flex:0 0 100%——row 不换行时它独占这一行，把 textarea 压成约 8px 细条、把 .composer-bar（⊕ 与 ↑）顶到 composer 右边界之外（真机实测 textarea x=354/w=8、composer-bar x=368..408，视口只有 370）。给 row 开 wrap：预览条独占第一行，textarea 与按钮行落到第二行；没有预览时的单行态不受影响。`,
    ref: `src/ui/editor/session-part-03.js:691（@media(max-width:480px) 的 #composer row 规则）；:524（预览条 flex:0 0 100%）；真机 8119 实测`,
  },
  {
    file: 'src/ui/editor/session-part-03.js',
    find: `#composer .chat-input{flex:1 1 auto;min-width:0;min-height:34px;`,
    replace: `#composer .chat-input{flex:1 1 0;width:auto;min-width:0;min-height:34px;`,
    why: `3.2.4 同上：row + wrap 之后 textarea 的 flex-basis 必须从 auto（= 自身 width:100%）改成 0，否则它仍按整行宽度占位，会把 .composer-bar 挤到第三行。`,
    ref: `src/ui/editor/session-part-03.js:694（#composer .chat-input 移动规则）；iframe-css.js:2034（.composer .chat-input{width:100%}）`,
  },
  {
    file: 'src/ui/editor/session-part-03.js',
    find: `#composer .composer-bar{flex:0 0 auto;margin:0;display:flex;align-items:flex-end}`,
    replace: `#composer .composer-bar{display:flex;flex:0 0 auto;margin:0;align-items:flex-end}
    #composer .chat-img-preview,#composer .chat-files{flex:0 0 100%;width:100%;min-width:0;margin:0}`,
    why: `3.2.4 预览条在移动 row 布局里显式钉成整行（flex-basis/width 100%、min-width:0），配合 wrap 让图片芯片独占第一行，而不是把输入框与按钮挤出行外。（原 .composer-bar 规则同处重排声明顺序，语义不变，仅为了让补丁的 find 不残留在 replace 里。）`,
    ref: `src/ui/editor/session-part-03.js:524（.composer .chat-img-preview,.composer .chat-files{flex:0 0 100%}）、:698（.composer-bar）`,
  },
  {
    file: 'src/ui/editor/session-part-03.js',
    find: `#composer.is-expanded{flex-direction:column;align-items:stretch}`,
    replace: `#composer.is-expanded{flex-direction:column;flex-wrap:nowrap;align-items:stretch}`,
    why: `3.2.4 #composer 开了 flex-wrap:wrap 后，展开态（column 布局）内容超高时会排出多列；展开态显式锁回 nowrap，3.1.53/3.1.54 的全屏编辑面板布局保持原样。`,
    ref: `src/ui/editor/session-part-03.js:700（#composer.is-expanded column 规则）`,
  },
  {
    file: 'src/ui/editor/session-part-02.js',
    find: `try { showToast('📷 图片已准备为视觉输入；发送后会交给当前模型直接读取', 'success', 5000); } catch (_) {}`,
    replace: `try { showToast('📷 图片已准备为视觉输入；发送后会交给当前模型直接读取', 'success', 5000); } catch (_imgToastErr) {}
                      // ★3.2.4 只挂图不写字时发送键必须可点：has-text（决定 .btn-send 从 width:0;opacity:0 展开）只由 updateSendBtnPulse 刷新，
                      //   而选图这条路径此前只改预览条、没有刷新发送键 → 纯图片消息永远没有可点的发送键。
                      try { if (typeof E.updateSendBtnPulse === 'function') E.updateSendBtnPulse(); } catch (_imgSbErr) {}
                      try { if (typeof E.updateCharCount === 'function') E.updateCharCount(true); } catch (_imgUcErr) {}
                      // ★3.2.4 移动端：系统文件选择器关闭后焦点落在 body，键盘不回位；只在焦点确实丢了时还给输入框。
                      try {
                        const _imgAe = E.doc.activeElement;
                        if (typeof E._cwIsMobileComposer === 'function' && E._cwIsMobileComposer() && (!_imgAe || _imgAe === E.doc.body)) {
                          const _imgCi = E.doc.getElementById('chatInput');
                          if (_imgCi) _imgCi.focus({ preventScroll: true });
                        }
                      } catch (_imgFocErr) {}`,
    why: `3.2.4 移动端“发送图片之后按不了发送”：选图成功只更新了预览条，没有调用 updateSendBtnPulse，composer 缺 has-text → .btn-send 保持 width:0;opacity:0（空态设计），纯图片消息没有可点的发送键；同时在移动端把被文件选择器带到 body 的焦点还给输入框（只在 activeElement 确实是 body 时，绝不抢别处的焦点）。`,
    ref: `src/ui/editor/session-part-02.js:928-936（图片 change 处理器）；:519/:563（.btn-send width:0 / has-text 展开）；:1290-1296（updateSendBtnPulse 刷 has-text）`,
  },
  {
    file: 'src/ui/editor/session-part-02.js',
    find: `if (prev) prev.style.display = 'none';`,
    replace: `if (prev) { prev.style.display = 'none'; }
              try { if (typeof E.updateSendBtnPulse === 'function') E.updateSendBtnPulse(); } catch (_rmSbErr) {}`,
    why: `3.2.4 移除待发图片后发送键状态要跟着收：这里此前只调 updateCharCount（只切 empty 样式），has-text 不回退，空输入时蓝色发送键会一直挂在输入框右侧。`,
    ref: `src/ui/editor/session-part-02.js:963-967（chatImgRemove 处理器）`,
  },
  {
    file: 'src/ui/editor/session-part-08.js',
    find: `if (_prev) _prev.style.display = 'none';`,
    replace: `if (_prev) { _prev.style.display = 'none'; }
              // ★3.2.4 预览条曾把 composer 撑出横向溢出，浏览器为露出被聚焦的输入框给 .chat-panel 留下 scrollLeft；归零。
              try {
                const _cpScroller = E.doc.querySelector('.chat-panel');
                if (_cpScroller && _cpScroller.scrollLeft) _cpScroller.scrollLeft = 0;
              } catch (_cpScrollErr) {}`,
    why: `3.2.4 发图后输入区“消失”：图片预览把 #composer 撑出横向溢出（scrollWidth 397 > clientWidth 347）时，浏览器为露出被聚焦的 8px 输入框会给 .chat-panel 留下 scrollLeft（真机实测 135），预览收掉后 composer 仍停在 x=-125；发送后显式把 .chat-panel 的横向滚动归零。`,
    ref: `src/ui/editor/session-part-08.js:738-745（handleSend 清待发图片）；真机 8119 实测 scrollLeft=135`,
  },
  {
    file: 'src/render/messages.js',
    find: `      const _isBodySec = !sec.type || sec.type === 'content';
      const _defaultCollapsed = `,
    replace: `      const _isBodySec = !sec.type || sec.type === 'content';
      // ★3.2.5：标出「是否代码围栏 / 是否 yaml」；yaml 走下面 flat 分支直接平铺，不参与折叠
      const _isCodeSec = sec.type === 'code';
      const _isYamlSec = _isCodeSec && /^ya?ml$/i.test(String(sec.lang || '').trim());
      const _defaultCollapsed = `,
    why: '3.2.5 用户反馈 AI 输出的 yaml 变量块在气泡里被折成一条「yaml」标题栏，只露 80 字预览。'
      + '根因是 messages.js 对所有 code 分区一律 _defaultCollapsed=true，与语言、行数、字节数都无关；此处先给每个分区算出「是否代码围栏 / 是否 yaml」。',
    ref: '真机 8133 复现：yaml/json/javascript/html/无标记 5 种围栏全部 collapsed=true（audit3/yaml325/evidence/before.json）',
  },
  {
    file: 'src/render/messages.js',
    find: `      const isCollapsed = (cpSectionStates[stateKey] === undefined) ? _defaultCollapsed : (cpSectionStates[stateKey] !== true);`,
    replace: `      // ★3.2.5/3.2.6：只有 yaml 恒展开——它走下面的 flat 分支，不参与折叠/展开这回事；
      //   其它代码围栏（json/js/html/无标记）保持 3.1.66 原行为：默认折叠、点一下可展开、再点可收起。
      const isCollapsed = _isYamlSec ? false : ((cpSectionStates[stateKey] === undefined) ? _defaultCollapsed : (cpSectionStates[stateKey] !== true));`,
    why: '代码围栏在 3.1.66 是默认收起、点击可展开（cpSectionStates 只存用户显式动作、不持久化）。'
      + '3.2.5 误把非 yaml 也改成默认展开，3.2.6 撤回：仅 yaml 强制 false，其余原样走 _defaultCollapsed。',
    ref: '真机 8133 复现 5 种围栏 collapsed=true（audit3/yaml325/evidence/before.json）；3.2.6 复核见 audit3/yaml326/evidence',
  },
  {
    file: 'src/render/messages.js',
    find: `      html += '<div class="cp-section ' + cls + '">';
      html += '<div class="cp-section-header" data-section-key="' + stateKey + '" data-collapsed="' + (isCollapsed ? 'true' : 'false') + '">';`,
    replace: `      if (_isYamlSec) {
        // ★3.2.5：yaml 变量块直接平铺渲染——无 header、无 preview、无 toggle，手动折叠对它无效
        const _yamlHtml = String(sec.content || '').replace(/&/g, '&amp;').replace(/</g, '&lt;');
        html += '<div class="cp-section cp-section-code cp-section-flat cp-section-yaml">';
        html += '<div class="cp-section-body">' + _yamlHtml + '</div>';
        html += '</div>';
        return;
      }
      html += '<div class="cp-section ' + cls + '">';
      html += '<div class="cp-section-header" data-section-key="' + stateKey + '" data-lang="' + escHtml(sec.lang || '') + '" data-collapsed="' + (isCollapsed ? 'true' : 'false') + '">';`,
    why: '用户要求 yaml 变量块「一律不折叠、直接展开渲染」，而其它语言保留手动开合。'
      + 'yaml 走 flat 分区（无 header/preview/toggle），顺带给 header 补 data-lang 便于选择器与回归断言定位。',
    ref: 'audit3/yaml325/repro.py 复现 + docs/FIXES-3.2.5.md',
  },
  {
    file: 'src/ui/prompt-modal.js',
    find: `  const ENTRIES = [
    { v: '3.1.66', date: '2026-12-22', items: [`,
    replace: `  const ENTRIES = [
    { v: '3.2.7', date: '2026-12-29', items: [
      '全仓不截断：30 万字的附件正文、整本粘贴的文本、聊天历史与前文、世界书条目、人物设定与示例对话、记忆与摘要，以及任何拼进提示词的字段，一律原样全文送入模型；界面上的省略只留在显示层、可以展开、且不会写回存档或提示词。原来那些「内容过长已截断 / 仅预览前 20000 字」的提示，改成如实回报载入字数（「已载入全文 N 字」）；模型上下文真的不够时直接报错说明原因，不再偷偷裁剪。'
    ]},
    { v: '3.2.6', date: '2026-12-28', items: [
      '修正 3.2.5 的过度改动：3.2.5 把非 yaml 的代码块也改成了默认展开，与本意不符。现只有 yaml 变量块恒平铺（不渲染折叠条，不存在折叠/展开），json / javascript / html 与无语言标记的代码块恢复 3.1.66 原行为——默认折叠成一条带标签的标题栏，点一下展开、再点收起。'
    ]},
    { v: '3.2.5', date: '2026-12-28', items: [
      'AI 回复里的 \`\`\`yaml 变量块不再折叠：此前所有代码围栏在气泡里都只显示一条 80 字预览的折叠条，要点开才看得到 MVU 变量块全文。现 yaml 直接平铺展开、连折叠条都不出（yaml 不参与折叠/展开这回事）。「默认展开正文」开关与 3.1.44 的「正文不渲染折叠条」行为保持原样。'
    ]},
    { v: '3.2.4', date: '2026-12-27', items: [
      '移动端竖屏发图后输入框打不进字、发送键点不到：根因是 \`#composer\` 的移动 row 布局遇上图片预览条 \`flex:0 0 100%\` 把输入区挤出行外。现 row 布局加 \`flex-wrap\`、预览条按行占位，并把 \`.chat-panel\` 的横向 scrollLeft 归零；真机 22/22 断言通过。'
    ]},
    { v: '3.2.3', date: '2026-12-27', items: [
      '清 3.2.2 残留：世界书改条目级三方合并（冲突显式报 \`WB_ENTRY_CONFLICT\`，不再整份覆盖）、REST 兜底补头像二进制替换与写后角色重载、四个裸 localStorage 键迁到 \`cw_\` 前缀（新键写成功才删旧键、失败回退、读取 \`??\` 兜底）、真实 JSR 4.12.2 共存验证与探测对账、新增 \`README.en.md\` 与 manifest 英文字段。'
    ]},
    { v: '3.2.2', date: '2026-12-27', items: [
      '按独立审计整改六项必修：不再硬依赖 JS-Slash-Runner（无 JSR 时走 \`/api/characters/*\`、\`/api/worldinfo/*\` 与 \`generateRaw\` 的 REST 兜底）、补官方 \`disable\` 生命周期 hook 与禁用后全局/监听器清理、宿主的 \`fetch\` 与 28 个全局做可还原包装、远程运行时 URL 全部锁 commit、工程卫生与合规文档。'
    ]},
    { v: '3.2.1', date: '2026-12-26', items: [
      '扩展可独立启动：安装目录名变化不再影响入口解析、补 CSRF 头获取（改走 import("/script.js") 具名导出）、宿主 \`fetch\` 可还原、补齐官方 lifecycle hooks。'
    ]},
    { v: '3.2.0', date: '2026-12-26', items: [
      '彻底重写为模块化 SillyTavern 扩展：3.1.66 那个 49524 行单闭包脚本拆成 \`manifest.json\` + 薄入口 \`index.js\` + \`src/\` 模块树（97 个模块、编辑器 13 个 part），功能与 3.1.66 一对一，由 \`tools/equiv.mjs\` AST 指纹闸门守等价。'
    ]},
    { v: '3.1.66', date: '2026-12-22', items: [`,
    why: '应用内更新日志（更多操作 → 更新日志）的 ENTRIES 停在 3.1.66，3.2.0–3.2.5 六个版本的变更在插件内完全看不到，只有 docs/FIXES-*.md 有记录。'
      + '补上 3.2.0/3.2.1/3.2.2/3.2.3/3.2.4/3.2.5 六条，保持「新→旧」排序。',
    ref: 'src/ui/prompt-modal.js:12-204（ENTRIES 停在 3.1.66）；docs/FIXES-3.2.{2,3,4,5}.md 与 git 14 个提交',
  },
  {
    file: 'src/prompts/build.js',
    find: `    const _layeredHist = _hn > 20;`,
    replace: `    // ★3.2.7：历史分层折叠整条停用——>20 条也按「近区」全文路径装配，历史一个字都不丢
    const _layeredHist = false;`,
    why: '3.2.7：历史超过 20 条时启用三层折叠（中区 user 首 60 字、assistant 只留摘要行；远区无摘要整条丢弃），等于裁掉前文。关闭分层，全部走近区全文路径。',
    ref: 'audit3/yaml327/scan-B.md 附录 A1',
  },
  {
    file: 'src/prompts/build.js',
    find: `            .replace(/\`\`\`(?!execnotes\\b)(\\w*)\\s*([\\s\\S]*?)\`\`\`/g, function(_, lang, code) {
              return '（已保存的' + (lang ? lang.toUpperCase() : '代码') + '块，约' + String(code||'').split('\\n').length + '行）';
            })`,
    replace: `            // ★3.2.7：代码围栏不再折叠成「已保存的X块，约N行」——围栏连内容原文进入提示词`,
    why: '3.2.7：近区完整清洗把每个代码围栏替换成「已保存的 X 块，约 N 行」，历史里的代码/资产内容被吃掉；整条 replace 删除。',
    ref: 'audit3/yaml327/scan-B.md A1',
  },
  {
    file: 'src/prompts/build.js',
    find: `        const _prevUsers = tabMessages.slice(0, -1).filter(function(m) { return m && m.role === 'user'; }).slice(-2)
          .map(function(m) { return String(m.content || '').replace(/\\s+/g, ' ').slice(0, 120); });`,
    replace: `        // ★3.2.7：上一轮需求不再截 120 字
        const _prevUsers = tabMessages.slice(0, -1).filter(function(m) { return m && m.role === 'user'; }).slice(-2)
          .map(function(m) { return String(m.content || ''); });`,
    why: '3.2.7：历史关闭时「最小上下文摘要」把上一轮用户需求压到 120 字，属提示词内容裁剪。',
    ref: 'docs/FIXES-3.2.7.md',
  },
  {
    file: 'src/prompts/build.js',
    find: `          if (_ei >= 0) _d += _c.slice(_ei, _ei + 1200) + '\\n';
          if (!_d) _d += _c.slice(0, 800);
        }
        if (_d.trim()) fullPrompt += '\\n【上下文摘要（历史已关闭，仅保留上一轮结果）】\\n' + _d.slice(0, 1800) + '\\n';`,
    replace: `          if (_ei >= 0) _d += _c.slice(_ei) + '\\n';
          if (!_d) _d += _c;
        }
        if (_d.trim()) fullPrompt += '\\n【上下文摘要（历史已关闭，仅保留上一轮结果）】\\n' + _d + '\\n';`,
    why: '3.2.7：上一轮回复 1200/800 字、整体 1800 字三处裁剪删除，上一轮结果全文进提示词。',
    ref: 'docs/FIXES-3.2.7.md',
  },
  {
    file: 'src/ui/editor/session-part-06.js',
    find: `              body = body.replace(/\`\`\`[\\s\\S]*?\`\`\`/g, function(block) { return '\\n[代码/资产块约 ' + block.length + ' 字符]\\n'; });
              return '#' + (i + 1) + ' ' + role + '：\\n' + body.slice(0, 5000);
            }).join('\\n\\n').slice(0, 60000);`,
    replace: `              // ★3.2.7：压缩前的转录不再替换代码块、也不再按 5000 字/条、60000 字/轮裁剪
              return '#' + (i + 1) + ' ' + role + '：\\n' + body;
            }).join('\\n\\n');`,
    why: '3.2.7：对话压缩把旧消息按 5000 字/条裁、代码块换成「约 N 字符」、整轮再裁到 60000 字，压缩结果永久丢细节。三处裁剪全部删除。',
    ref: 'audit3/yaml327/scan-B.md M 组',
  },
  {
    file: 'src/ui/editor/session-part-06.js',
    find: `              .replace(/\\s*\`\`\`$/i, '')
              .trim()
              .slice(0, 8000);`,
    replace: `              .replace(/\\s*\`\`\`$/i, '')
              .trim();`,
    why: '3.2.7：压缩摘要输出再裁 8000 字，检查点被截断后回灌主请求，删除该裁剪。',
    ref: 'docs/FIXES-3.2.7.md',
  },
  {
    file: 'src/ai/bridge.js',
    find: `        if (used >= CW_PLUGIN_INJECT_MAX_CHARS) return;
        let body = r.s;
        const room = CW_PLUGIN_INJECT_MAX_CHARS - used;
        if (body.length > room) body = body.slice(0, room) + '\\n…（以下因长度上限被截断）';`,
    replace: `        // ★3.2.7：删掉 24000 字注入上限与「以下因长度上限被截断」——插件上下文原样并入本轮提示词
        let body = r.s;`,
    why: '3.2.7：其它插件 setExtensionPrompt 的内容超 24000 字会被 slice 并追加「以下因长度上限被截断」，这是拼进请求体的内容裁剪。',
    ref: 'audit3/yaml327/scan-A.md',
  },
  {
    file: 'src/ui/editor/session-part-08.js',
    baselineOnly: true,
    find: `        if (text && text.length > FILE_MAX_CHARS) {
          text = text.slice(0, FILE_MAX_CHARS) + '\\n…（内容过长已截断，原文件 ' + _fmtFileSize(file.size) + '）';
          note = note || '内容已截断';
        }`,
    replace: `        // ★3.2.7：删除截断——素材按原文完整载入（30 万字也一样），只如实回报载入量
        if (text) {
          let _chapN = 0;
          try { _chapN = (text.match(/^第[0-9零一二三四五六七八九十百千两]+[章节回卷幕][^\\n]{0,40}$/gm) || []).length; } catch (_mcN) {}
          const _fmtN = function(n) {
            let t = String(n), out = '';
            while (t.length > 3) { out = ',' + t.slice(-3) + out; t = t.slice(0, -3); }
            return t + out;
          };
          note = (note ? note + ' · ' : '') + '已载入全文 ' + _fmtN(text.length) + ' 字' + (_chapN ? '（约 ' + _chapN + ' 章/节）' : '');
        }`,
    why: '3.2.7（基线侧等价补丁）：单文件 30000 字截断删除，如实回报载入量。',
    ref: 'audit3/yaml327/evidence/before.json',
  },
  {
    file: 'src/ui/editor/session-part-02.js',
    baselineOnly: true,
    find: `            if (_total > FILE_MAX_TOTAL_CHARS) {
              showToast('附件文本总量超过 ' + (FILE_MAX_TOTAL_CHARS / 1000) + 'k 字上限，未加入：' + f.name, 'warning', 5000);
              continue;
            }`,
    replace: `            // ★3.2.7：60k 字「附件总量」硬上限改为提示——不再把整本小说挡在门外，也不再裁剪
            if (_total > FILE_MAX_TOTAL_CHARS) {
              try { showToast('已加入超长素材：本条消息附件合计 ' + Math.round(_total / 1000) + 'k 字，全文载入（未截断）', 'info', 5000); } catch (_mTotToast) {}
            }`,
    why: '3.2.7（基线侧等价补丁）：附件合计 60000 字不再拒绝。',
    ref: 'docs/FIXES-3.2.7.md',
  },
  {
    file: 'src/ui/editor/session-part-02.js',
    baselineOnly: true,
    find: `          const _body = _full.slice(0, 20000);`,
    replace: `          // ★3.2.7：预览不再砍到 2 万字——附件预览框里看到的就是 AI 读到的全文
          const _body = _full;`,
    why: '3.2.7（基线侧等价补丁）：附件预览展示全文。',
    ref: 'docs/FIXES-3.2.7.md',
  },
  {
    file: 'src/ui/editor/session-part-02.js',
    baselineOnly: true,
    find: `              '<div class="av-foot">共 ' + _full.length + ' 字' + (_full.length > 20000 ? ' · 仅预览前 20000 字' : '') + '</div>' +`,
    replace: `              '<div class="av-foot">已载入全文 ' + _full.length + ' 字（与原文逐字一致，未截断）</div>' +`,
    why: '3.2.7（基线侧等价补丁）：预览 footer 如实回报字数。',
    ref: 'docs/FIXES-3.2.7.md',
  },
  {
    file: 'src/ui/editor/session-part-06.js',
    baselineOnly: true,
    find: `            body = body.replace(/\`\`\`[\\s\\S]*?\`\`\`/g, function(block) { return '\\n[代码/资产块约 ' + block.length + ' 字符]\\n'; });
            return '#' + (i + 1) + ' ' + role + '：\\n' + body.slice(0, 5000);
          }).join('\\n\\n').slice(0, 60000);`,
    replace: `            // ★3.2.7：压缩前的转录不再替换代码块、也不再按 5000 字/条、60000 字/轮裁剪
            return '#' + (i + 1) + ' ' + role + '：\\n' + body;
          }).join('\\n\\n');`,
    why: '3.2.7（基线侧等价补丁）：对话压缩转录不再替换代码块、不按 5000/60000 裁剪。',
    ref: 'audit3/yaml327/scan-B.md M 组',
  },
  {
    file: 'src/ui/editor/session-part-06.js',
    baselineOnly: true,
    find: `            .replace(/\\s*\`\`\`$/i, '')
            .trim()
            .slice(0, 8000);`,
    replace: `            .replace(/\\s*\`\`\`$/i, '')
            .trim();`,
    why: '3.2.7（基线侧等价补丁）：压缩摘要输出不再裁 8000 字。',
    ref: 'docs/FIXES-3.2.7.md',
  },
  {
    file: 'src/harness/compact.js',
    find: `    const conv = oldMessages.map(m => (m.role === 'user' ? '用户' : (m.role === 'system' ? '系统' : '助手')) + '：' + String(m.content || '').slice(0, 2000)).join('\\n\\n');`,
    replace: `    // ★3.2.7：旧消息不再按 2000 字/条裁剪——压缩输入是原文
    const conv = oldMessages.map(m => (m.role === 'user' ? '用户' : (m.role === 'system' ? '系统' : '助手')) + '：' + String(m.content || '')).join('\\n\\n');`,
    why: '3.2.7：对话压缩的输入把每条旧消息裁到 2000 字，压缩结果因此丢细节；改为原文。',
    ref: 'audit3/yaml327/scan-A.md',
  },
  {
    file: 'src/harness/compact.js',
    baselineOnly: true,
    find: `    const conv = oldMessages.map(m => (m.role === 'user' ? '用户' : (m.role === 'system' ? '系统' : '助手')) + '：' + String(m.content || '').slice(0, 2000)).join('\\n\\n');`,
    replace: `    // ★3.2.7：旧消息不再按 2000 字/条裁剪——压缩输入是原文
    const conv = oldMessages.map(m => (m.role === 'user' ? '用户' : (m.role === 'system' ? '系统' : '助手')) + '：' + String(m.content || '')).join('\\n\\n');`,
    why: '3.2.7（基线侧等价补丁）：压缩输入不再按 2000 字/条裁剪。',
    ref: 'audit3/yaml327/scan-A.md',
  },
];

/** 把补丁应用到一段文本；assertUnique 为真时要求 find 唯一命中 */
export function applyToText(file, text, { assertUnique = true } = {}) {
  let out = text;
  const applied = [];
  for (const p of POSTGEN) {
    if (p.file !== file) continue;
    if (p.baselineOnly) continue;   // 只作用于 3.1.66 单文件基线（split 改写过前缀/缩进，模块侧另有等价补丁）
    if (!out.includes(p.find)) {
      if (out.includes(p.replace)) continue; // 已应用（幂等）
      throw new Error(`[postgen] ${file}: find 片段未命中，补丁已漂移：${p.why.slice(0, 40)}…`);
    }
    const hits = out.split(p.find).length - 1;
    // replaceAll 用于「同一行片段在多个函数里逐字重复、且替换内容完全相同」的场景
    // （如 session-part-06.js 头像选键三元组在写入/读取两处各出现一次）；
    // 缺省仍要求 find 唯一命中，历史 16 条补丁行为不变。
    if (!p.replaceAll && assertUnique && hits !== 1) {
      throw new Error(`[postgen] ${file}: find 命中 ${hits} 次（要求唯一；确需全量替换请显式标 replaceAll:true）：${p.why.slice(0, 40)}…`);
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
