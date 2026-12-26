/*
 * host-api-avatar.test.mjs —— 3.2.3 REST 兜底：PNG 头像二进制替换 + 写后角色重载
 *
 * 运行：node tests/host-api-avatar.test.mjs
 *
 * 覆盖（对应 audit2/work-fix/B323.md 验收标准）：
 *   ① dataURL 头像：先 merge-attributes 后 edit-avatar 的调用顺序；multipart 文件字段名必须是 avatar，
 *      另带 avatar_url=<当前 PNG 文件名>；上传字节就是解码后的 PNG。
 *   ② 非 PNG dataURL（错误 MIME / 魔数不符 / base64 损坏 / 解码超 8MB）被拒：不 merge、不 edit-avatar，
 *      原 PNG 与字段不动；merge 失败时同样不得换图。
 *   ③ 卡 JSON（merge 请求体，含 data.avatar）绝不残留 dataURL/base64；返回视图 avatar 归一为文件名。
 *   ④ 非 dataURL 头像（文件名 / 'none' / 未改）走原路径：只 merge，不 edit-avatar，路由 avatar 仍是文件名。
 *   ⑤ 写后重载：getOneCharacter(avatar) 调用、character_edited 事件 detail、characters[chid] 新值、
 *      report.avatarReplaced/reloaded/eventEmitted/charactersUpdated；旧版缺 API 时静默降级
 *      （无 getOneCharacter → event；两者皆无 → none + /get 兜底；getOneCharacter 抛错 → event）。
 *   ⑥ JSR/宿主已有 updateCharacterWith 时 probeExisting 不覆盖（逻辑不动）。
 */

import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';

const HOST_API_URL = new URL('../src/patch/host-api.js', import.meta.url).href;
const AVATAR = 'TestChar.png';
const OLD_NAME = '旧名字';
const NEW_NAME = '新名字';

/* ----------------------------- 工具 ----------------------------- */

function pngBytes(extra = []) {
  // 合法 PNG 8 字节魔数 + 任意载荷（单测不经过真实图片解码，只校验魔数与字节透传）。
  return Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...extra]);
}

function dataUrl(bytes, mime = 'image/png') {
  return `data:${mime};base64,${Buffer.from(bytes).toString('base64')}`;
}

function makeCard(name) {
  const data = {
    name,
    description: 'desc-' + name,
    first_mes: 'hi',
    alternate_greetings: [],
    personality: '',
    scenario: '',
    mes_example: '',
    creator: '',
    creator_notes: '',
    character_version: '1.0',
    tags: [],
    system_prompt: '',
    post_history_instructions: '',
    extensions: { talkativeness: 0.5, fav: false, world: '' },
  };
  return {
    avatar: AVATAR,
    name,
    description: data.description,
    first_mes: 'hi',
    alternate_greetings: [],
    personality: '',
    scenario: '',
    mes_example: '',
    creator: '',
    creator_notes: '',
    creatorcomment: '',
    character_version: '1.0',
    tags: [],
    system_prompt: '',
    post_history_instructions: '',
    talkativeness: 0.5,
    fav: false,
    world: '',
    extensions: { ...data.extensions },
    data,
  };
}

class FakeFormData {
  constructor() {
    this.entries = [];
    this._map = new Map();
  }
  append(key, value, filename) {
    const rec = { key, value, filename: filename || null };
    this.entries.push(rec);
    if (!this._map.has(key)) this._map.set(key, []);
    this._map.get(key).push(value);
  }
  get(key) {
    const arr = this._map.get(key);
    return arr && arr.length ? arr[0] : null;
  }
  getAll(key) {
    return this._map.get(key) || [];
  }
  has(key) {
    return this._map.has(key);
  }
}

function jsonResponse(obj, status = 200) {
  const text = JSON.stringify(obj);
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => text,
    json: async () => obj,
  };
}

function textResponse(text, status = 200) {
  return { ok: status >= 200 && status < 300, status, text: async () => text };
}

/**
 * 搭建假宿主：fetch 路由 + 内存 characters + 可配置 context。
 * ctxOverrides 可覆盖/删除 getOneCharacter、eventSource 等。
 */
function createHost({ mergeStatus = 200, getOneThrows = false, noGetOne = false, noEvent = false } = {}) {
  const calls = [];
  const mergeBodies = [];
  const avatarUploads = [];
  const events = [];
  const thumbCalls = [];
  const getCharactersCalls = [];

  let savedCard = makeCard(OLD_NAME);
  const characters = [structuredClone(savedCard)];

  async function fetchImpl(input, init = {}) {
    const url = typeof input === 'string' ? input : (input && input.url) || String(input);
    const method = String(init.method || 'GET').toUpperCase();
    const rec = { url, method, headers: init.headers || {}, body: init.body ?? null, cache: init.cache || null };
    calls.push(rec);

    if (url === '/api/characters/all' && method === 'POST') {
      return jsonResponse([{ avatar: AVATAR, name: OLD_NAME }]);
    }

    if (url === '/api/characters/get' && method === 'POST') {
      return jsonResponse(structuredClone(savedCard));
    }

    if (url === '/api/characters/merge-attributes' && method === 'POST') {
      const body = JSON.parse(init.body);
      mergeBodies.push(body);
      if (mergeStatus !== 200) return textResponse('merge boom', mergeStatus);
      savedCard.avatar = body.avatar;
      savedCard.name = body.name || savedCard.name;
      if (body.data && typeof body.data === 'object') {
        savedCard.data = { ...savedCard.data, ...body.data, name: body.data.name || body.name || savedCard.data.name };
      }
      return textResponse('OK', 200);
    }

    if (url === '/api/characters/edit-avatar' && method === 'POST') {
      avatarUploads.push(init.body);
      return textResponse('OK', 200);
    }

    if (url.startsWith('/thumbnail')) {
      thumbCalls.push({ url, cache: init.cache });
      return textResponse('thumb-bytes', 200);
    }

    if (url.startsWith('/characters/')) {
      thumbCalls.push({ url, cache: init.cache });
      return textResponse('png-bytes', 200);
    }

    return textResponse('not found: ' + url, 404);
  }

  const eventSource = noEvent ? null : {
    emit: async (name, payload) => { events.push({ name, payload }); },
  };

  const ctx = {
    characters,
    characterId: 0,
    eventTypes: { CHARACTER_EDITED: 'character_edited' },
    eventSource,
    getRequestHeaders: () => ({}),
    getCharacters: async () => { getCharactersCalls.push(Date.now()); },
    getThumbnailUrl: (type, file, t = false) =>
      `/thumbnail?type=${type}&file=${encodeURIComponent(file)}${t ? `&t=${Date.now()}` : ''}`,
  };

  if (!noGetOne) {
    // 复刻 public/script.js:1223-1238 getOneCharacter：POST /get 后按 avatar 替换数组元素。
    ctx.getOneCharacter = async (avatar) => {
      if (getOneThrows) throw new Error('getOneCharacter boom');
      const idx = characters.findIndex((c) => c.avatar === avatar);
      const res = await fetchImpl('/api/characters/get', {
        method: 'POST',
        body: JSON.stringify({ avatar_url: avatar }),
      });
      const data = JSON.parse(await res.text());
      data.name = String(data.name ?? '');
      data.chat = String(data.chat ?? '');
      if (idx !== -1) characters[idx] = data;
    };
  }

  const windowLike = {
    fetch: fetchImpl,
    FormData: FakeFormData,
    Blob: globalThis.Blob,
    document: { querySelectorAll: () => [] },
    SillyTavern: { getContext: () => ctx },
    addEventListener() {},
    console,
  };
  windowLike.window = windowLike;
  windowLike.parent = windowLike;
  windowLike.self = windowLike;

  return {
    w: windowLike,
    ctx,
    characters,
    calls,
    mergeBodies,
    avatarUploads,
    events,
    thumbCalls,
    getCharactersCalls,
  };
}

let lastEnv = null;

async function setup(options = {}) {
  const env = createHost(options);
  globalThis.window = env.w;
  globalThis.document = env.w.document;
  const mod = await import(HOST_API_URL + '?t=' + Math.random() + '-' + Date.now() + '-' + Math.random());
  const report = mod.installHostApi();
  env.mod = mod;
  env.report = report;
  lastEnv = env;
  return env;
}

beforeEach(() => {
  lastEnv = null;
  delete globalThis.window;
  delete globalThis.document;
});

afterEach(() => {
  // E323：REST 安装后会启动后台对账 timer，用 restore 清掉，避免跨用例串扰。
  try { if (lastEnv && lastEnv.mod) lastEnv.mod.restoreHostApi(); } catch (_) { /* ignore */ }
  lastEnv = null;
  delete globalThis.window;
  delete globalThis.document;
});

/* ----------------------------- 测试 ----------------------------- */

test('① dataURL：先 merge 后 edit-avatar；FormData 字段名 avatar 且带 avatar_url；字节为原 PNG', async () => {
  const env = await setup();
  const bytes = pngBytes([1, 2, 3, 4, 5]);
  const b64 = Buffer.from(bytes).toString('base64');

  const returned = await env.w.updateCharacterWith(OLD_NAME, (c) => {
    c.name = NEW_NAME;
    c.avatar = 'data:image/png;base64,' + b64;
    return c;
  });

  const mergeIdx = env.calls.findIndex((c) => c.url.endsWith('/merge-attributes'));
  const avatarIdx = env.calls.findIndex((c) => c.url.endsWith('/edit-avatar'));
  assert.ok(mergeIdx >= 0, '必须调用 merge-attributes');
  assert.ok(avatarIdx >= 0, '合法 PNG 必须调用 edit-avatar');
  assert.ok(mergeIdx < avatarIdx, '顺序必须是先 merge 写字段、后 edit-avatar 换图');

  // merge 请求体：路由 avatar 是文件名，名字已更新，且不含 dataURL。
  const mergeBody = env.mergeBodies[0];
  assert.equal(mergeBody.avatar, AVATAR);
  assert.equal(mergeBody.name, NEW_NAME);
  assert.equal(mergeBody.data.name, NEW_NAME);
  assert.ok(!JSON.stringify(mergeBody).includes(b64), 'merge 体不得包含 base64 头像');
  assert.ok(!JSON.stringify(mergeBody).includes('data:image'), 'merge 体不得包含 dataURL');

  // edit-avatar multipart 形状（src/server-main.js:269 multer single('avatar')）。
  assert.equal(env.avatarUploads.length, 1);
  const fd = env.avatarUploads[0];
  const fileField = fd.entries.find((e) => e.key === 'avatar');
  assert.ok(fileField, "FormData 必须有文件字段 'avatar'");
  assert.equal(fileField.filename, AVATAR, '上传文件名应为当前 PNG 文件名');
  assert.ok(fileField.value instanceof Blob, 'avatar 字段必须是 Blob 文件');
  const uploaded = new Uint8Array(await fileField.value.arrayBuffer());
  assert.deepEqual(uploaded, bytes, '上传字节必须等于解码后的 PNG 字节');
  assert.equal(fd.get('avatar_url'), AVATAR, '必须带 avatar_url=<当前 PNG 文件名>');
  assert.equal(fd.entries.filter((e) => e.key === 'avatar').length, 1, 'avatar 字段只能有一个');

  // 缓存清理走宿主同款 reload。
  assert.ok(env.thumbCalls.some((t) => t.url.startsWith('/thumbnail') && t.cache === 'reload'),
    '应 cache:reload 缩略图');
  assert.ok(env.thumbCalls.some((t) => t.url.startsWith('/characters/') && t.cache === 'reload'),
    '应 cache:reload 原图 /characters/<file>');

  // report 记账。
  const rep = env.w.__cwHostApiReport;
  assert.equal(rep.avatarReplaced, true);
  assert.equal(rep.reloaded, 'getOneCharacter');
  assert.equal(rep.eventEmitted, true);
  assert.equal(rep.charactersUpdated, true);
  assert.equal(rep.lastAvatarError, null);

  // 内存角色已刷新（无需手动刷新页面）。
  assert.equal(env.ctx.characters[0].name, NEW_NAME);
  assert.equal(env.ctx.characters[0].avatar, AVATAR);

  // character_edited 事件与宿主 script.js:9902 同形。
  assert.equal(env.events.length, 1);
  assert.equal(env.events[0].name, 'character_edited');
  assert.equal(env.events[0].payload.detail.id, 0);
  assert.equal(env.events[0].payload.detail.character.name, NEW_NAME);
  assert.equal(env.events[0].payload.detail.character.avatar, AVATAR);

  // 返回视图的 avatar 也归一为文件名，不残留 dataURL。
  assert.equal(returned.avatar, AVATAR);
  assert.ok(!JSON.stringify(returned.data || {}).includes('data:image'));
});

test('② 非法头像（错误 MIME / 非 PNG 魔数 / base64 损坏 / 超 8MB）一律拒绝，且不写盘不换图', async () => {
  const cases = [
    ['jpeg MIME', 'data:image/jpeg;base64,' + Buffer.from([0xff, 0xd8, 0xff, 0xe0]).toString('base64')],
    ['png 前缀但魔数不符', dataUrl(Buffer.from('this-is-not-a-png-file'))],
    ['base64 字符损坏', 'data:image/png;base64,@@@not-base64@@@'],
    ['解码后超过 8MB', dataUrl(Buffer.alloc(8 * 1024 * 1024 + 1, 7))],
  ];

  for (const [label, badAvatar] of cases) {
    const env = await setup();
    await assert.rejects(
      env.w.updateCharacterWith(OLD_NAME, (c) => {
        c.name = NEW_NAME;
        c.avatar = badAvatar;
        return c;
      }),
      /头像校验未通过/,
      label + ' 应被拒绝',
    );

    assert.equal(env.mergeBodies.length, 0, label + '：预检失败不得调用 merge，原字段/PNG 不动');
    assert.equal(env.avatarUploads.length, 0, label + '：不得调用 edit-avatar');
    assert.equal(env.events.length, 0, label + '：写盘未发生，不应发 character_edited');
    const rep = env.w.__cwHostApiReport;
    assert.equal(rep.avatarReplaced, false, label);
    assert.ok(typeof rep.lastAvatarError === 'string' && rep.lastAvatarError.length > 0, label + '：应记录原因');
  }
});

test('②b merge 失败时不得调用 edit-avatar（先 merge 后换图的顺序保证）', async () => {
  const env = await setup({ mergeStatus: 500 });
  const bytes = pngBytes([9, 9, 9]);
  await assert.rejects(
    env.w.updateCharacterWith(OLD_NAME, (c) => {
      c.name = NEW_NAME;
      c.avatar = dataUrl(bytes);
      return c;
    }),
    /HTTP 500/,
  );
  assert.equal(env.mergeBodies.length, 1);
  assert.equal(env.avatarUploads.length, 0, '字段合并失败时绝不能换图，否则 edit-avatar 会把旧字段嵌进新图');
  assert.equal(env.w.__cwHostApiReport.avatarReplaced, false);
});

test('③ 卡 JSON 不残留 dataURL：顶层与 data.avatar 均清理，avatar 始终是文件名', async () => {
  const env = await setup();
  const bytes = pngBytes([1, 1, 1]);
  const b64 = Buffer.from(bytes).toString('base64');
  const dataUrlValue = 'data:image/png;base64,' + b64;

  const returned = await env.w.updateCharacterWith(OLD_NAME, (c) => {
    c.name = NEW_NAME;
    c.avatar = dataUrlValue;
    // 防御 mutator 直接写 V2 data.avatar（理论上 V2 无此字段，但全量 data 会被 deepMerge）。
    c.data.avatar = dataUrlValue;
    return c;
  });

  const body = env.mergeBodies[0];
  const serialized = JSON.stringify(body);
  assert.ok(!serialized.includes('data:image'), 'merge 请求体不得出现 dataURL 前缀');
  assert.ok(!serialized.includes(b64), 'merge 请求体不得出现头像 base64 载荷');
  assert.equal(body.avatar, AVATAR);
  assert.equal(Object.prototype.hasOwnProperty.call(body.data, 'avatar'), false,
    'data.avatar 的 dataURL 必须在发送前删除');
  assert.equal(returned.avatar, AVATAR);
  assert.equal(Object.prototype.hasOwnProperty.call(returned.data, 'avatar'), false);
});

test('④ 非 dataURL 头像路径不变：文件名 / none / 未设置都只 merge，不换图', async () => {
  const variants = [
    ['显式文件名', AVATAR],
    ['none 占位', 'none'],
    ['未修改（undefined）', undefined],
  ];

  for (const [label, avatarValue] of variants) {
    const env = await setup();
    await env.w.updateCharacterWith(OLD_NAME, (c) => {
      c.name = NEW_NAME;
      if (avatarValue !== undefined) c.avatar = avatarValue;
      return c;
    });

    assert.equal(env.avatarUploads.length, 0, label + '：不得调用 edit-avatar');
    assert.equal(env.mergeBodies.length, 1, label + '：仍走 merge');
    const body = env.mergeBodies[0];
    assert.equal(body.avatar, AVATAR, label + '：路由 avatar 始终是 /all 解析的磁盘文件名');
    assert.equal(body.name, NEW_NAME);
    assert.ok(!JSON.stringify(body).includes('"avatar":"none"'),
      label + '：none 不得作为 avatar 路由值/卡内 avatar 落盘');
    const rep = env.w.__cwHostApiReport;
    assert.equal(rep.avatarReplaced, false, label);
    assert.equal(rep.reloaded, 'getOneCharacter', label + '：写后重载不受头像路径影响');
    assert.equal(env.events.length, 1, label);
  }
});

test('⑤a 重载：getOneCharacter 成功时 report=getOneCharacter，事件携带最新角色', async () => {
  const env = await setup();
  await env.w.updateCharacterWith(OLD_NAME, (c) => {
    c.name = NEW_NAME;
    return c;
  });

  // 假宿主 getOneCharacter 内部通过 /get 替换了数组元素。
  assert.equal(env.characters[0].name, NEW_NAME);
  assert.equal(env.w.__cwHostApiReport.reloaded, 'getOneCharacter');
  assert.equal(env.w.__cwHostApiReport.eventEmitted, true);
  assert.equal(env.w.__cwHostApiReport.charactersUpdated, true);
  assert.equal(env.w.__cwHostApiReport.manualPatch, false);
  assert.ok(env.getCharactersCalls.length >= 1, '应先 getCharacters 刷列表');
});

test('⑤b 旧版无 getOneCharacter：/get 兜底替换数组 + 发事件，report=event，不抛错', async () => {
  const env = await setup({ noGetOne: true });
  await env.w.updateCharacterWith(OLD_NAME, (c) => {
    c.name = NEW_NAME;
    return c;
  });

  assert.equal(env.w.__cwHostApiReport.reloaded, 'event');
  assert.equal(env.w.__cwHostApiReport.eventEmitted, true);
  assert.equal(env.w.__cwHostApiReport.charactersUpdated, true);
  assert.equal(env.w.__cwHostApiReport.manualPatch, true, '应自行 /get 替换 characters[chid]');
  assert.equal(env.characters[0].name, NEW_NAME);
  assert.equal(env.events[0].name, 'character_edited');
  assert.equal(env.events[0].payload.detail.id, 0);
});

test('⑤c getOneCharacter 抛错：降级到 /get 兜底 + 事件，report=event，不抛错', async () => {
  const env = await setup({ getOneThrows: true });
  await env.w.updateCharacterWith(OLD_NAME, (c) => {
    c.name = NEW_NAME;
    return c;
  });

  assert.equal(env.w.__cwHostApiReport.reloaded, 'event');
  assert.equal(env.w.__cwHostApiReport.eventEmitted, true);
  assert.equal(env.w.__cwHostApiReport.charactersUpdated, true);
  assert.equal(env.w.__cwHostApiReport.manualPatch, true);
  assert.equal(env.characters[0].name, NEW_NAME);
});

test('⑤d 事件 API 也缺失：静默降级 report=none，/get 兜底仍更新内存，不抛错', async () => {
  const env = await setup({ noGetOne: true, noEvent: true });
  await assert.doesNotReject(env.w.updateCharacterWith(OLD_NAME, (c) => {
    c.name = NEW_NAME;
    return c;
  }));

  const rep = env.w.__cwHostApiReport;
  assert.equal(rep.reloaded, 'none');
  assert.equal(rep.eventEmitted, false);
  assert.equal(rep.manualPatch, true);
  assert.equal(rep.charactersUpdated, true);
  assert.equal(env.characters[0].name, NEW_NAME);
});

test('⑤e 事件名优先取 ctx.eventTypes.CHARACTER_EDITED，缺失时回退字面量 character_edited', async () => {
  const env = await setup({ noGetOne: true });
  env.ctx.eventTypes = { CHARACTER_EDITED: 'custom_edited_event' };
  await env.w.updateCharacterWith(OLD_NAME, (c) => { c.name = NEW_NAME; return c; });
  assert.equal(env.events[0].name, 'custom_edited_event');

  const env2 = await setup({ noGetOne: true });
  env2.ctx.eventTypes = {};
  await env2.w.updateCharacterWith(OLD_NAME, (c) => { c.name = NEW_NAME; return c; });
  assert.equal(env2.events[0].name, 'character_edited');
});

test('⑥ JSR/宿主已提供 updateCharacterWith：installHostApi 不覆盖、不调用 REST', async () => {
  const env = await setup();
  // setup 已安装 REST；这里重建一个「已有实现」的窗口模拟 JSR 在场。
  const jsrFn = () => 'tavern-helper-result';
  env.w.updateCharacterWith = jsrFn;

  const mod2 = await import(HOST_API_URL + '?t=jsr-' + Math.random());
  const rep = mod2.installHostApi();

  assert.equal(rep.updateCharacterWith, 'tavern-helper');
  assert.equal(rep.source, 'window');
  assert.equal(env.w.updateCharacterWith, jsrFn, '已有实现必须原样保留');
  assert.equal(env.w.updateCharacterWith(), 'tavern-helper-result');
  assert.equal(env.mergeBodies.length, 0, 'JSR 在场时 REST 流程不得执行');
});

test('⑦ 裸 base64 PNG（无 data: 前缀）也能换图；裸 base64 非 PNG 串按普通值放行不报错', async () => {
  // 裸 PNG
  const env1 = await setup();
  const bytes = pngBytes([7, 7, 7]);
  await env1.w.updateCharacterWith(OLD_NAME, (c) => {
    c.name = NEW_NAME;
    c.avatar = Buffer.from(bytes).toString('base64');
    return c;
  });
  assert.equal(env1.avatarUploads.length, 1);
  assert.equal(env1.w.__cwHostApiReport.avatarReplaced, true);

  // 裸 base64 但解码不是 PNG（'none' 本身也恰好是合法 base64 字符）：不换图、不拒绝。
  const env2 = await setup();
  await env2.w.updateCharacterWith(OLD_NAME, (c) => {
    c.name = NEW_NAME;
    c.avatar = 'none';
    return c;
  });
  assert.equal(env2.avatarUploads.length, 0);
  assert.equal(env2.mergeBodies.length, 1);
  assert.equal(env2.w.__cwHostApiReport.avatarReplaced, false);
});
