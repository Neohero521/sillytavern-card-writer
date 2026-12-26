import { _cwEvents } from '../core/events.js';
import { showToast } from '../core/toast.js';
import { _isAbortError, _refreshCharacterList, _tavern, _tavernFn, _tavernRetry } from './tavern-core.js';
import { normalizeDepthPrompt } from '../worldbook/normalize.js';


  // ★v186.4 真实 PNG 魔数校验：dataURL 前缀可以被伪装（"网页另存 .png 实际是 webp"的假 PNG 常见），
  //   酒馆后端保存角色时按图像实际二进制解码——伪 PNG（前缀 png / 实际 webp）会被拒：
  //   "保存角色时出错，或提供的图像文件格式无效。图像不能是 webp 格式。"
  //   判定依据 base64 解码后的文件魔数：PNG 文件头 89 50 4E 47 0D 0A 1A 0A 在 base64 中固定
  //   以 "iVBORw0KGgo" 开头；webp(RIFF) 是 "UklGR"；JPEG(FF D8 FF) 是 "/9j/"。
  //   只认"前缀是 png 且魔数也是真 PNG"的 dataURL，其余一律不算合法 PNG。
  export function isRealPngDataUrl(s) {
    if (typeof s !== 'string') return false;
    if (!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(s)) return false;
    return s.indexOf('iVBORw0KGgo') >= 0; // 真 PNG 的 base64 固定魔数开头
  }



  // ★v186.2 清除酒馆角色卡上残留的 webp 头像（保存必炸的元凶）：
  //   v183~v185 时代写卡器曾把 webp dataURL 直接写进角色卡 avatar 字段——酒馆每次保存角色都会
  //   检测到 avatar 是 data: 图像而走图片上传分支，webp 被后端拒绝（"图像不能是 webp 格式"），
  //   导致这张卡**之后每次写入全部失败**（与写卡器本轮传不传图片无关，残留值在酒馆内存里）。
  //   ★v186.4 升级：伪 PNG（前缀 png、实际 webp/JPEG）也算非法——同样会被酒馆后端拒绝，一并清除。
  //   每个写入回调先调本函数：非真 PNG 的 dataURL 头像一律清回 'none'（酒馆的"无头像"占位值）。
  //   返回 true 表示本次执行了清理。
  export function _sanitizeTavernAvatar(charData) {
    try {
      if (charData && typeof charData.avatar === 'string' &&
          /^data:image\/[a-z0-9.+-]+;base64,/.test(charData.avatar) &&
          !isRealPngDataUrl(charData.avatar)) {
        charData.avatar = 'none';
        return true;
      }
    } catch (_) {}
    return false;
  }



  // ★v186.5 正则写入酒馆前体检：真实用户案例——AI 用 ::: upsert regex 手写了同名 '[界面]正文美化'
  //   空壳正则（findRegex 有效 + replaceString 空），与写卡器 HTML 提取路径的正常同名正则并存，
  //   两条同名写入酒馆后保存角色卡失败（酒馆按名称索引正则，前端报通用文案"图像不能是 webp 格式"
  //   ——纯硬编码猜测，与图片无关）。体检规则：
  //   ① 界面/美化类空壳（scriptName 含 [界面]/[美化] 且 replaceString 空/全空白）→ 剔除——
  //     删除型正则（[不发送]隐藏状态栏标记、思维链清除）replaceString 空是合法用途，不受影响；
  //   ② 同名去重（scriptName 相同）→ 保留 replaceString 非空且更长的一条，防止酒馆端同名冲突。
  //   返回 { list: 体检后的列表, skipped: 被剔除的说明数组 }。
  export function _sanitizeRegexListForTavern(list) {
    const out = [];
    const skipped = [];
    const byName = {};
    for (let i = 0; i < (list || []).length; i++) {
      const r = list[i];
      if (!r) continue;
      const sn = String(r.script_name || r.scriptName || '').trim();
      const rep = String(r.replaceString || r.replace_string || '');
      const isUiLike = sn.indexOf('[界面]') >= 0 || sn.indexOf('[美化]') >= 0 ||
        String(r.id || '').indexOf('frontend-') === 0;
      if (isUiLike && !rep.trim()) {
        skipped.push('⟦' + (sn || '(无名)') + '⟧ 界面正则为空壳（无替换内容，写入会破坏酒馆保存），已跳过');
        continue;
      }
      if (sn && byName[sn] !== undefined) {
        const prev = out[byName[sn]];
        // 同名保留内容更完整的一条
        if (rep.length > String(prev.replaceString || prev.replace_string || '').length) {
          out[byName[sn]] = r;
        }
        skipped.push('⟦' + sn + '⟧ 同名重复，已保留内容更完整的一条（另一条已剔除）');
        continue;
      }
      if (sn) byName[sn] = out.length;
      out.push(r);
    }
    return { list: out, skipped: skipped };
  }



  // ★v186.5 原地版体检：写入函数里 scripts 多为 const 声明，直接清空重填保持绑定不变。返回被剔除的说明。
  export function _sanitizeRegexListInPlace(arr) {
    if (!Array.isArray(arr)) return [];
    const res = _sanitizeRegexListForTavern(arr);
    arr.length = 0;
    for (let i = 0; i < res.list.length; i++) arr.push(res.list[i]);
    return res.skipped;
  }

export function _tavernValidateName(name) {
    const e = (name || '').trim();
    if (!e) throw new Error('角色卡名称不能为空');
    if (e === 'current') throw new Error('角色卡名称不能是 current');
    const lower = e.replace(/\s+/g, ' ').toLowerCase();
    if (lower === 'sillytavern system') throw new Error('SillyTavern System 是系统占位角色，请填写新的角色卡名称');
    return e;
  }



  // 确保角色卡存在并补全 alternate_greetings 兼容字段（Wr）
  export async function _tavernEnsureCharacter(name) {
    const validated = _tavernValidateName(name);
    const st = _tavern();
    if (!st || !st.characters) throw new Error('无法访问酒馆角色列表');
    let idx = -1;
    if (typeof st.characters.findIndex === 'function') {
      idx = st.characters.findIndex(function(c) {
        return c.name === validated;
      });
    } else {
      for (let i = 0; i < st.characters.length; i++) {
        if (st.characters[i].name === validated) {
          idx = i;
          break;
        }
      }
    }
    if (idx < 0) {
      await _refreshCharacterList();
      if (typeof st.characters.findIndex === 'function') {
        idx = st.characters.findIndex(function(c) {
          return c.name === validated;
        });
      } else {
        for (let j = 0; j < st.characters.length; j++) {
          if (st.characters[j].name === validated) {
            idx = j;
            break;
          }
        }
      }
    }
    if (idx < 0) throw new Error('角色卡不存在：' + validated);
    let char = st.characters[idx];
    if (char.data && Array.isArray(char.data.alternate_greetings)) return;
    if (typeof st.unshallowCharacter === 'function') {
      await _tavernRetry('读取角色卡详情', function() {
        return st.unshallowCharacter(String(idx));
      });
    }
    if (typeof st.characters.findIndex === 'function') {
      idx = st.characters.findIndex(function(c) {
        return c.name === validated;
      });
    }
    if (idx < 0) throw new Error('读取详情后角色卡从列表中消失：' + validated);
    char = st.characters[idx];
    // ★v186.3 预检清理：酒馆里这张卡若残留 webp dataURL 头像（早期版本写入的），直接在内存
    //   对象上清成 'none'——不等 updateCharacterWith，确保酒馆后续任何保存都不再因 webp 被拒。
    if (_sanitizeTavernAvatar(char)) {
      try {
        showToast('⚠️ 检测到酒馆角色卡上残留 webp 头像（之前一直保存报错的原因），已自动清除；写入成功后可在酒馆角色编辑里重新上传头像', 'warning', 9000);
      } catch (_) {}
    }
    if (!char.data) char.data = {};
    const altG = char.data.alternate_greetings;
    if (Array.isArray(altG)) return;
    let greetings = (typeof altG === 'string' && altG.trim()) ? [altG] : [];
    if (greetings.length === 0) greetings = ['\u200b'];
    char.data.alternate_greetings = greetings;
    const firstMes = char.first_mes || (char.data && char.data.first_mes) || '';
    const replaceCharacter = _tavernFn('replaceCharacter');
    if (replaceCharacter) {
      await _tavernRetry('补全角色卡兼容字段', function() {
        return replaceCharacter(validated, {
          first_messages: [firstMes].concat(greetings)
        }, {
          render: 'none'
        });
      });
    }
    const updated = st.characters.find(function(c) {
      return c.name === validated;
    });
    if (updated) {
      if (!updated.data) updated.data = {};
      if (!Array.isArray(updated.data.alternate_greetings)) updated.data.alternate_greetings = greetings;
    }
  }



  // 创建或获取角色卡（Nr）
  export async function _tavernCreateOrGet(name) {
    const validated = _tavernValidateName(name);
    const getCharacterNames = _tavernFn('getCharacterNames');
    // ⚠️修复：部分 ST 版本 getCharacterNames 可能返回 undefined/对象，.indexOf 会崩，统一兜底成数组
    const _resolveNames = function() {
      if (!getCharacterNames) return [];
      const n = getCharacterNames() || [];
      return Array.isArray(n) ? n : [];
    };
    let names = _resolveNames();
    let created = false;

    if (names.indexOf(validated) >= 0) {
      await _tavernEnsureCharacter(validated);
    } else {
      const createCharacter = _tavernFn('createCharacter');
      if (!createCharacter) {
        // 兜底：酒馆 JS API 不支持 createCharacter（新版 ST 或 iframe 隔离），
        // 直接用 REST API POST /api/characters/create 创建空角色卡
        await _tavernCreateCharacterViaFetch(validated);
        created = true;
        await _refreshCharacterList();
        await _tavernEnsureCharacter(validated);
        return {
          name: validated,
          created: created
        };
      }
      let lastErr;
      for (let attempt = 1; attempt <= 3; attempt++) {
        try {
          await createCharacter(validated, {
            first_messages: ['', '\u200b']
          });
          created = true;
          break;
        } catch (e) {
          if (!_isAbortError(e)) throw e;
          lastErr = e;
          console.warn('[我的写卡器] 创建角色卡被中止，正在确认（' + attempt + '/3）', e);
          await new Promise(function(r) {
            setTimeout(r, 350 * attempt);
          });
          try {
            await _refreshCharacterList();
          } catch (_) {}
          names = _resolveNames();
          if (names.indexOf(validated) >= 0) {
            break;
          }
        }
      }
      await _tavernEnsureCharacter(validated);
      if (!created) {
        const getCharacter = _tavernFn('getCharacter');
        if (getCharacter) {
          try {
            await getCharacter(validated);
          } catch (e) {
            throw new Error('创建角色卡失败：' + validated);
          }
        }
      }
    }
    return {
      name: validated,
      created: created
    };
  }



  // 兜底：通过 REST API 创建角色卡（不依赖 SillyTavern JS createCharacter 函数）
  // 直接 POST /api/characters/create，兼容所有 ST 版本
  export async function _tavernCreateCharacterViaFetch(name) {
    const formData = new FormData();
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
    formData.append('json_data', JSON.stringify(_emptyV2));
    formData.append('description', '');
    formData.append('first_mes', '');
    formData.append('mes_example', '');
    formData.append('creator', '');
    formData.append('creator_notes', '');
    formData.append('character_version', '');
    formData.append('system_prompt', '');
    formData.append('tags', '');
    // 多值字段：空备用开场白直接不 append（传字符串会被包成 ['[]']）
    // srcdoc iframe 的 baseURI 可能是 about:srcdoc，相对路径 /api/... 会解析失败。
    // 优先用父窗口 origin 拼绝对 URL；父窗口不可访问时回退相对路径（同域场景仍可用）。
    let _createUrl = '/api/characters/create';
    try {
      const _parentLoc = (window.parent && window.parent.location) ? window.parent.location : null;
      const _origin = _parentLoc ? _parentLoc.origin : '';
      if (_origin && _origin !== 'null' && /^https?:/.test(_origin)) _createUrl = _origin + _createUrl;
    } catch (_eOrigin) { /* 跨域时父窗口 location 不可读，保持相对路径 */ }
    // CSRF：ST 1.19.1 默认开启（src/server-main.js:168-200），/api/characters/create 是 POST。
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
    });
    if (!resp.ok) {
      let txt = '';
      try {
        txt = await resp.text();
      } catch (_) {}
      throw new Error('REST API 创建角色卡失败 (HTTP ' + resp.status + '): ' + (txt || resp.statusText));
    }
    let data = null;
    try {
      data = await resp.json();
    } catch (_) {}
    // 创建后刷新角色列表，确保后续 _tavernEnsureCharacter 能找到它
    await _refreshCharacterList();
    return data;
  }



  // 写入开场白（Yr）
  export async function _tavernWriteFirstMes(name, firstMes) {
    const validated = _tavernValidateName(name);
    const content = (firstMes || '').trim();
    if (!content) throw new Error('开场白不能为空');
    await _tavernEnsureCharacter(validated);
    const updateCharacterWith = _tavernFn('updateCharacterWith');
    if (!updateCharacterWith) throw new Error('酒馆不支持 updateCharacterWith API');
    await updateCharacterWith(validated, function(charData) {
      _sanitizeTavernAvatar(charData); // ★v186.2 清残留webp头像（防保存必炸）
      const msgs = charData.first_messages || [];
      charData.first_messages = [content].concat(msgs.slice(1));
      return charData;
    });
  }



  // ★v186 封面强转 PNG（严格版）：酒馆后端保存角色时拒绝 webp 头像（报"Failed to replace the character card /
  //   图像不能是 webp 格式"导致整卡写入失败）——任何非 PNG 的 dataURL 封面写入酒馆前必须重编码。
  //   成功返回 PNG dataURL；已是 PNG 原样返回；转换失败返回 null（调用方跳过封面，保住整卡数据写入）。
  export async function convertAvatarToPngStrict(dataUrl) {
    const s = String(dataUrl || '');
    if (!s || s === 'none') return 'none';
    if (isRealPngDataUrl(s)) return s; // 已是真 PNG（★v186.4 魔数校验：前缀 png 实际 webp 的假 PNG 不再直接放行，走下方重编码）
    if (!/^data:image\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]+$/.test(s)) return null; // 不是 dataURL 图片
    // webp / jpeg / gif → canvas 重编码为 PNG（动图取首帧）
    return new Promise(function(resolve) {
      try {
        const img = new Image();
        img.onload = function() {
          try {
            const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
            if (!w || !h) { resolve(null); return; }
            const cv = document.createElement('canvas');
            cv.width = w; cv.height = h;
            cv.getContext('2d').drawImage(img, 0, 0);
            const png = cv.toDataURL('image/png');
            resolve(/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(png) ? png : null);
          } catch (_) { resolve(null); }
        };
        img.onerror = function() { resolve(null); };
        img.src = s;
      } catch (_) { resolve(null); }
    });
  }



  // 写入角色卡基础字段（对齐 tavern_helper Character 规范）
  export async function _tavernWriteCharacterData(name, data) {
    const validated = _tavernValidateName(name);
    await _tavernEnsureCharacter(validated);
    // ★v186.1 图片保存关闭（用户要求"不要图片保存"）：写入酒馆只接受 PNG 封面（原样写入，与 v185 行为一致）；
    //   非 PNG（webp 等）一律跳过封面不写入、不做任何 canvas 转换（转换流程曾引发保存失败），
    //   其余数据照写——绝不让封面把整卡写入搞失败。
    let _avatarSkip = false;
    let _avatarCleaned = false;
    if (data.avatar !== undefined && data.avatar !== 'none' &&
        !isRealPngDataUrl(String(data.avatar))) {
      _avatarSkip = true;
      try {
        showToast('⚠️ 封面不是有效的真 PNG 图像（可能是伪装成 PNG 的 webp——网页另存的图片常见），已跳过封面，其余数据正常写入；重新上传封面可自动转换', 'warning', 8000);
      } catch (_) {}
    }
    const updateCharacterWith = _tavernFn('updateCharacterWith');
    if (!updateCharacterWith) throw new Error('酒馆不支持 updateCharacterWith API');
    await updateCharacterWith(validated, function(charData) {
      // ★v186.2 清残留webp头像（防保存必炸）：酒馆角色卡 avatar 若是 webp dataURL（早期版本写入的），
      //   酒馆每次保存都会因它失败——与写卡器本轮传不传图片无关。清回 'none' 让保存通过。
      _avatarCleaned = _sanitizeTavernAvatar(charData) || _avatarCleaned;
      // ===== 对齐 tavern_helper Character 规范 =====
      // 规范顶层字段：description / creator / creator_notes / version / first_messages
      // 非规范字段 → extensions（extensions 支持 [other: string]: any）
      // V3 data.* 兼容写入（SillyTavern 提示词构建器从 data.* 读取）

      // ===== 前置规范化：酒馆读回来的 depth_prompt/data.depth_prompt 可能是 JSON 字符串
      //   （tavern 在某些版本会把 depth_prompt 序列化为字符串存储），
      //   如果不先反序列化，后续任意赋值 .depth/.prompt 都会抛 "Cannot create property 'depth' on string"
      if (!charData.extensions) charData.extensions = {};
      charData.extensions.depth_prompt = normalizeDepthPrompt(charData.extensions.depth_prompt, 4);
      if (!charData.data) charData.data = {};
      charData.data.depth_prompt = normalizeDepthPrompt(charData.data.depth_prompt, 4);

      // --- 规范顶层字段 ---
      if (data.description !== undefined) {
        charData.description = data.description;
      }
      // ★封面：写入角色卡 avatar（dataURL base64，'none' 表示无封面——不写入覆盖已有封面）
      // ★v186 _avatarSkip：webp 转换失败的封面不写入（防止酒馆后端拒绝导致整卡保存失败）
      if (data.avatar !== undefined && data.avatar !== 'none' && !_avatarSkip) {
        charData.avatar = data.avatar;
      }
      if (data.creator !== undefined) {
        charData.creator = data.creator;
      }
      if (data.creator_notes !== undefined) {
        charData.creator_notes = data.creator_notes;
      }
      // character_version → version（规范字段名为 version）
      if (data.character_version !== undefined) {
        charData.version = data.character_version;
      }
      // alternate_greetings → first_messages（规范用 first_messages: string[] 统一承载首条+备选）
      if (data.alternate_greetings !== undefined && Array.isArray(data.alternate_greetings)) {
        if (!Array.isArray(charData.first_messages)) charData.first_messages = [''];
        // 保留 [0]（首条由 _tavernWriteFirstMes 写入），[1:] 替换为备选开场白
        charData.first_messages = [charData.first_messages[0] || ''].concat(data.alternate_greetings);
      }

      // --- 非规范字段 → extensions ---
      if (data.system_prompt !== undefined) {
        charData.extensions.system_prompt = data.system_prompt;
      }
      if (data.personality !== undefined) {
        charData.extensions.personality = data.personality;
      }
      if (data.scenario !== undefined) {
        charData.extensions.scenario = data.scenario;
      }
      if (data.depth_prompt !== undefined) {
        // 防御：depth_prompt 必须是对象；JSON 字符串 / 纯 prompt 字符串统一规范化
        const _dp = normalizeDepthPrompt(data.depth_prompt, 4);
        charData.extensions.depth_prompt = _dp;
      }

      // --- V3 兼容：同时写入 data.* 供 SillyTavern 提示词构建器读取 ---
      if (!charData.data) charData.data = {};
      if (data.description !== undefined) charData.data.description = data.description;
      if (data.personality !== undefined) charData.data.personality = data.personality;
      if (data.scenario !== undefined) charData.data.scenario = data.scenario;
      if (data.system_prompt !== undefined) charData.data.system_prompt = data.system_prompt;
      if (data.creator_notes !== undefined) charData.data.creator_notes = data.creator_notes;
      if (data.creator !== undefined) charData.data.creator = data.creator;
      if (data.character_version !== undefined) charData.data.character_version = data.character_version;
      if (data.alternate_greetings !== undefined && Array.isArray(data.alternate_greetings)) {
        charData.data.alternate_greetings = data.alternate_greetings;
      }
      if (data.depth_prompt !== undefined) {
        const _dp2 = normalizeDepthPrompt(data.depth_prompt, 4);
        charData.data.depth_prompt = _dp2;
      }

      // --- 关联世界书（保持原样）---
      if (data.world !== undefined && data.world) {
        charData.data.world = data.world;
        charData.world = data.world;
      }
      // ★v206 事件总线：卡片已写入（订阅方可做保存计数/联动刷新）
      _cwEvents.emit('writer/card-change', {
        at: Date.now(),
        name: String(charData.name || data.name || '').slice(0, 80),
        hasAvatar: !!(charData.avatar && charData.avatar !== 'none')
      });
      return charData;
    });
    if (_avatarCleaned) {
      try {
        showToast('⚠️ 已清除角色卡上残留的 webp 格式头像（此前一直保存失败的原因）——本次保存通过后，可在酒馆角色编辑里重新上传头像', 'warning', 8000);
      } catch (_) {}
    }
  }

