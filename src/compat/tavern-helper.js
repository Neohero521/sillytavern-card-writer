/**
 * 329.59 宿主兼容层
 *
 * 原脚本原本跑在「酒馆助手 / JS-Slash-Runner」的脚本 iframe 里，依赖一批全局函数。
 * 这里把这些名字补到酒馆顶层 window 上：能代理到已安装的酒馆助手就代理，
 * 没有就回退到酒馆原生 getContext / REST，最后才用最小内存实现兜底。
 *
 * 只补 API，不改原脚本行为。
 */
import { getCtx, postJson, generate as stGenerate, generateStream, getStreamProfile } from '../st.js';
/* B1：无酒馆助手时为 window.updateCharacterWith 提供 REST 全量读-改-写兜底（见 patch/host-api.js）。
   必须在 main.js 模块图执行前安装：index.js 先 await installCompat() 再 import main.js。 */
import { installHostApi, restoreHostApi, updateCharacterWithRest } from '../patch/host-api.js';
/* 世界书 REST 兜底：只在原生 TavernHelper 对应 API 缺失或抛错时使用。
   注意 ST 世界书磁盘字段是 disable（true=禁用），助手格式是 enabled，必须显式转换。 */
function _wbPosNum(raw) {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  const t = String((raw && raw.type) || raw || '').toLowerCase();
  if (t === 'before_character_definition' || t === 'before_char' || t === '角色定义前') return 0;
  if (t === 'after_character_definition' || t === 'after_char' || t === '角色定义后') return 1;
  if (t === 'before_author_note' || t === 'before_an' || t === '作者注释前') return 2;
  if (t === 'after_author_note' || t === 'after_an' || t === '作者注释后') return 3;
  if (t === 'before_example_messages' || t === 'before_example' || t === '示例前') return 5;
  if (t === 'after_example_messages' || t === 'after_example' || t === '示例后') return 6;
  // ★3.1.65：outlet（出口）此前遗漏，'outlet'/7 会被兜底成 atDepth=4，导致 {{outlet::X}} 失效
  if (t === 'outlet' || t === '出口') return 7;
  return 4;
}
function _wbRoleNum(raw) {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  return String(raw || 'system').toLowerCase() === 'user' ? 1 : String(raw || '').toLowerCase() === 'assistant' ? 2 : 0;
}
function _wbToStEntry(e, index) {
  const src = (e && typeof e === 'object') ? e : {};
  const strat = (src.strategy && typeof src.strategy === 'object') ? src.strategy : {};
  const pos = (src.position && typeof src.position === 'object') ? src.position : {};
  const rec = (src.recursion && typeof src.recursion === 'object') ? src.recursion : {};
  const keys = Array.isArray(src.keys) ? src.keys : (Array.isArray(strat.keys) ? strat.keys : (Array.isArray(src.key) ? src.key : []));
  const secKeys = Array.isArray(src.secondary_keys) ? src.secondary_keys
    : (Array.isArray(src.keysecondary) ? src.keysecondary
    : (Array.isArray(strat.keys_secondary && strat.keys_secondary.keys) ? strat.keys_secondary.keys : []));
  const posNum = _wbPosNum(pos.type !== undefined ? pos.type : (src.position_num !== undefined ? src.position_num : src.position));
  const enabled = (src.enabled !== undefined ? !!src.enabled : !src.disable);
  return {
    uid: Number.isFinite(Number(src.uid)) ? Number(src.uid) : index,
    key: keys.filter((k) => typeof k === 'string' && k),
    keysecondary: secKeys.filter((k) => typeof k === 'string' && k),
    comment: String(src.name || src.comment || src.title || ('条目' + (index + 1))),
    content: String(src.content || ''),
    constant: (strat.type ? strat.type === 'constant' : !!src.constant),
    selective: (src.selective !== undefined ? !!src.selective : true),
    order: Number(pos.order !== undefined ? pos.order : (src.order !== undefined ? src.order : (src.insertion_order !== undefined ? src.insertion_order : 100))) || 0,
    position: posNum,
    disable: !enabled,
    depth: Number(pos.depth !== undefined ? pos.depth : (src.depth !== undefined ? src.depth : 4)) || 0,
    role: _wbRoleNum(pos.role !== undefined ? pos.role : src.role),
    // ★3.1.65：outlet 条目必须带 outletName，否则酒馆 world-info.js 的 outlet 分支会
    //   console.warn "no outlet name" 并整条跳过（内容直接丢失）。
    outletName: String(
      src.outletName ||
      (src.extensions && src.extensions.outlet_name) ||
      (src.extensions && src.extensions.outletName) ||
      ''
    ),
    probability: Number(src.probability !== undefined ? src.probability : 100) || 0,
    useProbability: (src.useProbability !== undefined ? !!src.useProbability : true),
    excludeRecursion: !!(rec.prevent_outgoing !== undefined ? rec.prevent_outgoing : src.excludeRecursion),
    preventRecursion: !!(rec.prevent_incoming !== undefined ? rec.prevent_incoming : src.preventRecursion),
    delayUntilRecursion: Number(rec.delay_until !== undefined ? rec.delay_until : (src.delayUntilRecursion || 0)) || 0,
    group: String(src.group || ''),
    groupOverride: !!src.groupOverride,
    groupWeight: Number(src.groupWeight !== undefined ? src.groupWeight : 100) || 100,
    scanDepth: (src.scanDepth !== undefined ? src.scanDepth : null),
    caseSensitive: (src.caseSensitive !== undefined ? src.caseSensitive : null),
    matchWholeWords: (src.matchWholeWords !== undefined ? src.matchWholeWords : null),
    vectorized: !!src.vectorized,
    extensions: (src.extensions && typeof src.extensions === 'object') ? src.extensions : {},
    extra: (src.extra && typeof src.extra === 'object') ? src.extra : {},
  };
}
/* 3.2.3 条目级并发：
   - wbBaselines：按书名保存「最近一次读到/成功写入」的 uid -> 条目内容指纹（完整 16 位 hex）。
     只有 writeBook 成功落盘后才更新；冲突/失败一律不更新（任务要求 3）。
   - callSnapshots：readBook 返回的整份 data 上挂一个不可枚举快照，entriesObject 把它随
     「读-改-写」链路传到本次 writeBook，保证同一页面内 A/B 两个流程交错时，各自按自己读到的
     旧指纹判断「本条是否被我改过」，而不是被后一次成功写入的全局基线覆盖。
   - 指纹 = 稳定序列化（键排序、数组保序）后 cyrb53 哈希，字段顺序无关；错误信息只展示前 8 位。 */
const WB_SNAPSHOT = Symbol('wbEntrySnapshot');
const wbBaselines = new Map();
const callSnapshots = new WeakMap();

function wbStableStringify(value) {
  if (value === null || value === undefined) return 'null';
  const t = typeof value;
  if (t === 'string') return JSON.stringify(value);
  if (t === 'number' || t === 'boolean') return JSON.stringify(value);
  if (t === 'bigint') return JSON.stringify(String(value));
  if (Array.isArray(value)) {
    return '[' + value.map((v) => wbStableStringify(v)).join(',') + ']';
  }
  if (t === 'object') {
    const keys = Object.keys(value).sort();
    return '{' + keys.map((k) => JSON.stringify(k) + ':' + wbStableStringify(value[k])).join(',') + '}';
  }
  return JSON.stringify(String(value));
}

function wbCyrb53(str, seed = 0) {
  let h1 = 0xdeadbeef ^ seed;
  let h2 = 0x41c6ce57 ^ seed;
  for (let i = 0, ch; i < str.length; i += 1) {
    ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(16, '0');
}

/* 条目指纹：统一过一遍 _wbToStEntry 归一化，避免磁盘原始条目缺默认字段（outletName/scanDepth 等）
   与调用方传入的助手格式在字段集合上的差异造成「假修改」。归一化对 ST 原生条目幂等。 */
function wbEntryFingerprint(entry, uidFallback) {
  const src = (entry && typeof entry === 'object') ? entry : {};
  const normalized = _wbToStEntry(src, Number.isFinite(Number(uidFallback)) ? Number(uidFallback) : 0);
  return wbCyrb53(wbStableStringify(normalized));
}

function wbFingerprintBook(book) {
  const map = new Map();
  const entries = (book && book.entries) || {};
  Object.keys(entries).forEach((uid) => {
    map.set(String(uid), wbEntryFingerprint(entries[uid], uid));
  });
  return map;
}

function wbFp8(fp) {
  return fp ? String(fp).slice(0, 8) : null;
}

async function readBookRaw(name) {
  const data = await postJson('/api/worldinfo/get', { name });
  if (!data || typeof data !== 'object') return { entries: {} };
  if (!data.entries || typeof data.entries !== 'object') data.entries = {};
  return data;
}

/* B2：/api/worldinfo/get 返回的是整份世界书 JSON（宿主 src/endpoints/worldinfo.js:71-79
   直接 response.send(readWorldInfoFile(...))，文件不存在时返回 {entries:{}} 占位，:17-20）。
   这里必须把顶层 name/extensions/originalData 等字段原样保留给 writeBook 合并，
   旧实现只回 { entries }，导致写回时顶层字段全部丢失（审计 B2，uid 9001 实测）。 */
export async function readBook(name) {
  const data = await readBookRaw(name);
  const bookName = String(name || '');
  const snapshot = wbFingerprintBook(data);
  // 显式读取即更新「上次读到的指纹基线」（writeBook 内部读盘走 readBookRaw，不会提前覆盖）
  wbBaselines.set(bookName, snapshot);
  try {
    Object.defineProperty(data, WB_SNAPSHOT, {
      value: snapshot,
      enumerable: false,
      configurable: true,
      writable: true,
    });
  } catch (_) { /* 极端情况下 data 不可扩展时退化为仅全局基线 */ }
  return data;
}

/* B2 并发保护：同一个世界书名在本进程内串行化读-改-写，避免两个保存流程交错
   （A 读 → B 读 → A 写 → B 写，B 的写基于旧快照覆盖 A）。队列只按书名隔离，不同书并行。 */
const worldbookQueues = new Map();
function enqueueWorldbookWrite(name, task) {
  const key = String(name || '');
  const prev = worldbookQueues.get(key) || Promise.resolve();
  const run = prev.then(task, task);
  // 队列尾部永远保持 resolved，避免一次失败把后续写全部短路；调用方仍从 run 收到 rejection
  worldbookQueues.set(key, run.catch(() => {}));
  return run;
}

/* 顶层内容指纹：排除 entries（条目级并发由 buildEntryMerge 负责），
   只比对 name/extensions/originalData/bookMeta/version 等文件级字段，用于检测写前是否被其他标签页/进程改动。
   稳定序列化使键顺序变化（外部编辑器重排）不构成伪冲突。 */
function worldbookTopFingerprint(book) {
  const src = (book && typeof book === 'object') ? book : {};
  const top = {};
  Object.keys(src).forEach((k) => {
    if (k !== 'entries') top[k] = src[k];
  });
  return wbStableStringify(top);
}

const WB_WRITE_MAX_ATTEMPTS = 4; // 首次尝试 + 最多 3 次重试（任务要求「重试最多 3 次」）
const WB_WRITE_RETRY_BASE_MS = 40;

function wbEntryDisplayName(entry) {
  if (!entry || typeof entry !== 'object') return '';
  return String(entry.comment || entry.name || entry.title || '').trim();
}

/* 条目级三方合并。
   oldMap   ：本次写者「读到时」的 uid->指纹（调用方快照，或全局基线，或首轮 base 读）
   diskEntries：写前最新一次 /get 的磁盘原始条目
   localEntries：本次调用方期望写入的归一化条目（_wbToStEntry 之后），缺 uid 视为本地删除意图
   返回 merged（可直接落盘的条目对象）、conflicts（不可自动合并的条目）、diskMap。

   判定矩阵（按 uid）：
   - 本地改/新增（localFp≠oldFp 或 old 中不存在）：
       磁盘也改/删/新增同一 uid → 冲突（两侧都改，含 改vs删、新增vs新增）；否则用本地值。
   - 本地删除（old 有、local 无）：
       磁盘也删 → 一致，保持删除；磁盘改过 → 删vs改冲突；磁盘未动 → 执行删除。
   - 本地未改（localFp==oldFp）：
       一律采用磁盘最新值（磁盘改了就跟进、磁盘删了就接受删除），绝不拿本地旧值覆盖。
   - 本地与旧基线都没有、仅磁盘有：外部新增条目，原样保留。 */
function buildEntryMerge({ oldMap, diskEntries, localEntries }) {
  const diskMap = wbFingerprintBook({ entries: diskEntries });
  const localMap = wbFingerprintBook({ entries: localEntries });
  const conflicts = [];
  const merged = {};
  const allUids = new Set([
    ...(oldMap ? oldMap.keys() : []),
    ...diskMap.keys(),
    ...localMap.keys(),
  ]);

  allUids.forEach((uid) => {
    const hasOld = !!(oldMap && oldMap.has(uid));
    const oldFp = hasOld ? oldMap.get(uid) : null;
    const diskEntry = diskEntries ? diskEntries[uid] : undefined;
    const hasDisk = diskMap.has(uid);
    const diskFp = hasDisk ? diskMap.get(uid) : null;
    const localEntry = localEntries ? localEntries[uid] : undefined;
    const hasLocal = localMap.has(uid);
    const localFp = hasLocal ? localMap.get(uid) : null;

    const localChanged = hasLocal && (!hasOld || localFp !== oldFp);
    const localDeleted = !hasLocal && hasOld;
    const diskChanged = (hasDisk !== hasOld)
      || (hasDisk && hasOld && diskFp !== oldFp);

    const name = wbEntryDisplayName(localEntry)
      || wbEntryDisplayName(diskEntry)
      || ('uid=' + uid);

    if (localChanged) {
      if (diskChanged) {
        conflicts.push({
          uid,
          name,
          reason: hasDisk ? 'both-modified' : 'local-modified-disk-deleted',
          expectedFp: oldFp,
          localFp,
          diskFp,
        });
        return;
      }
      merged[uid] = localEntry;
      return;
    }

    if (localDeleted) {
      if (hasDisk && diskFp !== oldFp) {
        conflicts.push({
          uid,
          name,
          reason: 'local-deleted-disk-modified',
          expectedFp: oldFp,
          localFp: null,
          diskFp,
        });
        return;
      }
      // 磁盘同样删除，或磁盘未变化：接受本地删除（不写入该 uid）
      return;
    }

    if (hasLocal) {
      // 本地未修改：磁盘有就用磁盘最新对象（保留外部修改与未知字段），磁盘已删则不复活
      if (hasDisk) merged[uid] = diskEntry;
      return;
    }

    // 仅磁盘存在：外部新增，保留
    if (hasDisk) merged[uid] = diskEntry;
  });

  return { merged, conflicts, diskMap };
}

function formatEntryConflictError(bookName, conflicts, attempt) {
  const retriesUsed = attempt - 1;
  const lines = conflicts.map((c) => {
    const expected = c.expectedFp ? wbFp8(c.expectedFp) : '无基线';
    const disk = c.diskFp ? wbFp8(c.diskFp) : '条目已被磁盘删除';
    const local = c.localFp ? wbFp8(c.localFp) : '本地已删除';
    return '  - uid=' + c.uid + ' 条目名「' + c.name + '」：期望指纹(读取基线) ' + expected
      + '，本地待写指纹 ' + local + '，磁盘指纹 ' + disk;
  });
  const err = new Error(
    '世界书「' + bookName + '」存在 ' + conflicts.length + ' 个条目级并发冲突，'
    + '已重试 ' + retriesUsed + ' 次（最多 ' + (WB_WRITE_MAX_ATTEMPTS - 1) + ' 次重试）仍无法自动合并，'
    + '为避免静默覆盖已中止写入、磁盘内容未被修改：\n' + lines.join('\n')
    + '\n请重新读取该世界书，合并其他窗口/标签页的修改后再保存。',
  );
  err.code = 'WB_ENTRY_CONFLICT';
  err.conflicts = conflicts.map((c) => ({
    uid: c.uid,
    name: c.name,
    reason: c.reason,
    expectedFp: c.expectedFp ? wbFp8(c.expectedFp) : null,
    localFp: c.localFp ? wbFp8(c.localFp) : null,
    diskFp: c.diskFp ? wbFp8(c.diskFp) : null,
  }));
  return err;
}

function wbMapsEqual(a, b) {
  if (a.size !== b.size) return false;
  for (const [k, v] of a) {
    if (b.get(k) !== v) return false;
  }
  return true;
}

export async function writeBook(name, data) {
  const entries = (data && data.entries) || {};
  const normalized = {};
  Object.keys(entries).forEach((uid, i) => {
    normalized[uid] = _wbToStEntry(entries[uid], Number.isFinite(Number(uid)) ? Number(uid) : i);
  });
  const bookName = String(name || '');

  return enqueueWorldbookWrite(bookName, async () => {
    let lastConflict = null;
    // 优先使用本次调用链上 readBook 挂的快照（同进程多流程交错时各写各的旧基线），
    // 其次用全局基线（直接 writeBook 的调用方），都没有则在首轮 base 读时播种。
    let oldMap = callSnapshots.get(entries) || wbBaselines.get(bookName) || null;

    for (let attempt = 1; attempt <= WB_WRITE_MAX_ATTEMPTS; attempt += 1) {
      // 1) 读全量（含顶层 name/extensions/bookMeta/version/...）
      const base = await readBookRaw(bookName);
      if (!oldMap) oldMap = wbFingerprintBook(base);
      // 2) 写前再读一次：顶层指纹变了说明有外部写者，丢弃本次快照重试，避免覆盖其文件级字段
      const fresh = await readBookRaw(bookName);
      if (worldbookTopFingerprint(base) !== worldbookTopFingerprint(fresh)) {
        lastConflict = new Error('世界书「' + bookName + '」在保存过程中被其他标签页或进程修改（顶层字段变化），已重试 ' + (attempt - 1) + ' 次');
        if (attempt < WB_WRITE_MAX_ATTEMPTS) {
          await new Promise((r) => setTimeout(r, WB_WRITE_RETRY_BASE_MS * attempt));
          continue;
        }
        throw lastConflict;
      }

      // 3) 条目级三方合并：未改条目跟随磁盘最新值，仅本次真正改动的条目覆盖；
      //    两侧同改/改删冲突时不写盘，重读后按原意图重试，超过上限抛带条目名的错误。
      const { merged, conflicts, diskMap } = buildEntryMerge({
        oldMap,
        diskEntries: fresh.entries,
        localEntries: normalized,
      });
      if (conflicts.length) {
        lastConflict = formatEntryConflictError(bookName, conflicts, attempt);
        if (attempt < WB_WRITE_MAX_ATTEMPTS) {
          await new Promise((r) => setTimeout(r, WB_WRITE_RETRY_BASE_MS * attempt));
          continue;
        }
        throw lastConflict;
      }

      // 4) 零变更快路径：合并结果与磁盘逐条同指纹（含 uid 集合），无需整份重写，
      //    也避免把磁盘未知字段经归一化后丢掉。
      const mergedMap = wbFingerprintBook({ entries: merged });
      if (wbMapsEqual(mergedMap, diskMap)) {
        return {
          ok: true,
          attempts: attempt,
          skipped: true,
          preservedTopLevelKeys: Object.keys(fresh).filter((k) => k !== 'entries'),
        };
      }

      // 5) 整份回写：data 必须含 entries（worldinfo.js:144-146 否则 400），且是整份对象；
      //    顶层字段全部以 fresh 磁盘副本为底原样带回（宿主 /edit 整份落盘，worldinfo.js:154）。
      const payloadData = Object.assign({}, fresh);
      payloadData.entries = merged;
      if (payloadData.name === undefined || payloadData.name === null || payloadData.name === '') {
        payloadData.name = bookName; // 新书占位对象没有 name，补齐为文件名（/list 也以文件名兜底，worldinfo.js:55）
      }
      await postJson('/api/worldinfo/edit', { name: bookName, data: payloadData });

      // 6) 只有写入成功才更新「已读指纹基线」；冲突/失败路径均不会执行到这里。
      wbBaselines.set(bookName, wbFingerprintBook(payloadData));
      callSnapshots.delete(entries);

      return {
        ok: true,
        attempts: attempt,
        skipped: false,
        preservedTopLevelKeys: Object.keys(payloadData).filter((k) => k !== 'entries'),
      };
    }
    throw lastConflict || new Error('世界书「' + bookName + '」保存冲突，重试失败');
  });
}

const native = {};
const generationAborts = new Map();
let streamSeq = 0;

function ctx() { return getCtx(); }
function th() {
  try { return window.TavernHelper || null; } catch (_) { return null; }
}
const COMPAT_GLOBALS = new Set([
  'eventOn', 'eventEmit', 'getVariables', 'setVariables', 'insertOrAssignVariables',
  'getChatMessages', 'setChatMessages', 'createChatMessages', 'getCurrentMessageId', 'getLastMessageId',
  'generate', 'generateRaw', 'stopGenerationById', 'getWorldbook', 'createWorldbook', 'updateWorldbookWith',
  'createWorldbookEntries', 'deleteWorldbookEntries', 'createCharacter', 'getCharData', 'getCharWorldbookNames',
  'rebindCharWorldbooks', 'replaceCharacter', 'substitudeMacros', 'triggerSlash', 'getButtonEvent'
]);
function pick(name) {
  const t = th();
  if (t && typeof t[name] === 'function') return t[name].bind(t);
  if (!COMPAT_GLOBALS.has(name) && typeof window[name] === 'function') return window[name].bind(window);
  return null;
}
function hasTavernHelper() { const t = th(); return !!(t && typeof t.generate === 'function'); }

/* ---------------- 事件 ---------------- */
function eventTypes() {
  const c = ctx();
  return (c && c.eventTypes) || window.event_types || {};
}
function eventOn(eventName, handler) {
  const direct = pick('eventOn');
  if (direct && !native._installedEventOn) return direct(eventName, handler);
  const c = ctx();
  const es = c && c.eventSource;
  if (es && typeof es.on === 'function') {
    es.on(eventName, handler);
    return () => { try { es.removeListener(eventName, handler); } catch (_) { /* ignore */ } };
  }
  return () => {};
}
function eventEmit(eventName, ...args) {
  const c = ctx();
  const es = c && c.eventSource;
  if (es && typeof es.emit === 'function') { try { es.emit(eventName, ...args); } catch (_) { /* ignore */ } }
}

/* ---------------- 聊天 ---------------- */
function chatArray() {
  const c = ctx();
  return (c && Array.isArray(c.chat)) ? c.chat : [];
}
function getCurrentMessageId() {
  const fn = pick('getCurrentMessageId');
  if (fn) { try { return fn(); } catch (_) { /* ignore */ } }
  return Math.max(0, chatArray().length - 1);
}
function getLastMessageId() {
  const fn = pick('getLastMessageId');
  if (fn) { try { return fn(); } catch (_) { /* ignore */ } }
  return Math.max(0, chatArray().length - 1);
}
function toTavernMessage(m, id) {
  const role = m && (m.role || (m.is_user ? 'user' : (m.is_system ? 'system' : 'assistant')));
  return {
    message_id: id,
    id,
    name: (m && m.name) || '',
    role: role === 'user' ? 'user' : (role === 'system' ? 'system' : 'assistant'),
    is_user: !!(m && m.is_user),
    is_system: !!(m && m.is_system),
    message: String((m && (m.mes ?? m.message)) || ''),
    data: (m && m.data) || {},
    extra: (m && m.extra) || {},
  };
}
function getChatMessages(range, option) {
  const fn = pick('getChatMessages');
  if (fn) { try { return fn(range, option); } catch (_) { /* ignore */ } }
  const chat = chatArray();
  let start = 0;
  let end = chat.length - 1;
  if (typeof range === 'number') { start = range; end = range; }
  else if (typeof range === 'string' && range.trim()) {
    const parts = range.split('-').map((x) => x.trim());
    if (parts.length === 2) { start = Number(parts[0]); end = Number(parts[1]); }
    else if (parts.length === 1) { start = end = Number(parts[0]); }
  }
  if (start < 0) start = chat.length + start;
  if (end < 0) end = chat.length + end;
  if (end < start) [start, end] = [end, start];
  const out = [];
  for (let i = Math.max(0, start); i <= Math.min(chat.length - 1, end); i += 1) {
    if (option && option.role && option.role !== toTavernMessage(chat[i], i).role) continue;
    out.push(toTavernMessage(chat[i], i));
  }
  return out;
}
async function setChatMessages(ids, messages, options) {
  const fn = pick('setChatMessages');
  if (fn) return fn(ids, messages, options);
  const c = ctx();
  const chat = chatArray();
  const list = Array.isArray(ids) ? ids : [ids];
  const msgList = Array.isArray(messages) ? messages : [messages];
  list.forEach((id, i) => {
    const at = Number(id);
    const m = msgList[i] || msgList[0];
    if (!chat[at] || !m) return;
    if (m.message != null) chat[at].mes = String(m.message);
    if (m.role) chat[at].is_user = m.role === 'user';
    if (m.data != null) chat[at].data = m.data;
  });
  try { if (c && typeof c.saveChat === 'function') await c.saveChat(); } catch (_) { /* ignore */ }
  try { if (c && typeof c.saveMetadata === 'function') await c.saveMetadata(); } catch (_) { /* ignore */ }
  eventEmit(eventTypes().MESSAGE_UPDATED, list);
}
async function createChatMessages(msgs, options) {
  const fn = pick('createChatMessages');
  if (fn) return fn(msgs, options);
  const c = ctx();
  const chat = chatArray();
  (Array.isArray(msgs) ? msgs : [msgs]).forEach((m) => {
    if (!m) return;
    chat.push({ mes: String(m.message || ''), is_user: m.role === 'user', is_system: m.role === 'system', name: m.name || '', data: m.data || {} });
  });
  try { if (c && typeof c.saveChat === 'function') await c.saveChat(); } catch (_) { /* ignore */ }
  return [];
}

/* ---------------- 生成 ---------------- */
function textOf(result) {
  if (result == null) return '';
  if (typeof result === 'string') return result;
  if (typeof result === 'object') {
    if (typeof result.content === 'string') return result.content;
    if (typeof result.text === 'string') return result.text;
    if (typeof result.message === 'string') return result.message;
  }
  return String(result);
}
function extractRawPrompt(config) {
  if (typeof config === 'string') return { system: '', prompt: config };
  const c = config || {};
  let system = String(c.systemPrompt || c.system_prompt || '');
  let prompt = String(c.user_input || c.prompt || '');
  if (Array.isArray(c.ordered_prompts)) {
    const sys = c.ordered_prompts.filter((x) => x && x.role === 'system').map((x) => x.content).filter(Boolean).join('\n\n');
    const user = c.ordered_prompts.filter((x) => x && x.role !== 'system').map((x) => x.content).filter(Boolean).join('\n\n');
    if (sys) system = sys;
    if (user) prompt = user;
  }
  return { system, prompt: prompt || String(c.prompt || '') };
}
async function nativeGenerate(config) {
  const c = ctx();
  const { system, prompt } = extractRawPrompt(config);
  const full = system ? (system + '\n\n' + prompt) : prompt;
  const stream = !!(config && config.should_stream) && !!(getStreamProfile());
  if (stream) {
    const genId = String((config && config.generation_id) || ('cw-' + (++streamSeq)));
    const controller = new AbortController();
    generationAborts.set(genId, controller);
    try {
      const text = await generateStream(full, (delta, fullText) => {
        eventEmit('iframe_events::STREAM_TOKEN_RECEIVED_FULLY', fullText, genId);
      }, controller.signal, null);
      eventEmit('iframe_events::STREAM_TOKEN_RECEIVED_FULLY', text, genId);
      return text;
    } finally {
      generationAborts.delete(genId);
    }
  }
  if (c && typeof c.generateRaw === 'function') {
    try {
      const r = await c.generateRaw({ prompt, systemPrompt: system, responseLength: 4096, trimNames: false });
      return textOf(r);
    } catch (_) { /* fall through */ }
  }
  if (c && typeof c.generateQuietPrompt === 'function') {
    const r = await c.generateQuietPrompt({ quietPrompt: full, quietName: '写卡器', responseLength: 4096, removeReasoning: true });
    return textOf(r);
  }
  return stGenerate(full);
}
function generate(config) {
  const direct = pick('generate');
  if (direct && !native._installedGenerate) {
    try { return direct(config); } catch (_) { /* fall through */ }
  }
  return nativeGenerate(config);
}
function generateRaw(config) {
  const direct = pick('generateRaw');
  if (direct && !native._installedGenerateRaw) {
    try { return direct(config); } catch (_) { /* fall through */ }
  }
  if (th() && typeof th().generateRaw === 'function') {
    try { return th().generateRaw(config); } catch (_) { /* fall through */ }
  }
  return nativeGenerate(config);
}
function stopGenerationById(id) {
  const direct = pick('stopGenerationById');
  if (direct && !native._installedStop) { try { return direct(id); } catch (_) { /* ignore */ } }
  const a = generationAborts.get(String(id));
  if (a) { try { a.abort(); } catch (_) { /* ignore */ } }
  const c = ctx();
  if (c && typeof c.stopGeneration === 'function') { try { return c.stopGeneration(); } catch (_) { /* ignore */ } }
}

/* ---------------- 变量 ---------------- */
const memVars = { global: {}, character: {}, chat: {}, script: {} };
function getVariables(opt) {
  const direct = pick('getVariables');
  if (direct && !native._installedVars) { try { return direct(opt); } catch (_) { /* fall through */ } }
  const type = String((opt && opt.type) || 'chat');
  const c = ctx();
  if (type === 'character') {
    const ch = c && c.characters && c.characters[c.characterId];
    return (ch && ch.data && ch.data.extensions && ch.data.extensions.variables) || {};
  }
  if (type === 'global') return (c && c.extensionSettings && c.extensionSettings.variables) || {};
  if (type === 'chat') return (c && c.chatMetadata && c.chatMetadata.variables) || {};
  return memVars[type] || {};
}
function setVariables(vars, opt) {
  const direct = pick('setVariables');
  if (direct && !native._installedVars) { try { return direct(vars, opt); } catch (_) { /* fall through */ } }
  const type = String((opt && opt.type) || 'chat');
  const c = ctx();
  if (type === 'chat' && c && c.chatMetadata) c.chatMetadata.variables = JSON.parse(JSON.stringify(vars || {}));
  else if (type === 'global' && c && c.extensionSettings) c.extensionSettings.variables = JSON.parse(JSON.stringify(vars || {}));
  else memVars[type] = JSON.parse(JSON.stringify(vars || {}));
}
function insertOrAssignVariables(vars, opt) {
  const direct = pick('insertOrAssignVariables');
  if (direct) { try { return direct(vars, opt); } catch (_) { /* fall through */ } }
  const cur = getVariables(opt) || {};
  setVariables(Object.assign({}, cur, vars || {}), opt);
}

/* ---------------- 世界书 ---------------- */
function entryArray(raw) {
  const entries = (raw && raw.entries) || {};
  return Object.keys(entries)
    .sort((a, b) => Number(a) - Number(b))
    .map((uid) => Object.assign({ uid: Number(uid) }, entries[uid]));
}
function entriesObject(list, old) {
  const base = (old && old.entries) || {};
  const out = {};
  (Array.isArray(list) ? list : []).forEach((e, i) => {
    const uid = e && e.uid != null ? Number(e.uid) : i;
    out[uid] = Object.assign({}, base[uid] || {}, e, { uid });
  });
  // 3.2.3：把本次 readBook 的条目指纹快照挂到新 entries 对象上，供 writeBook 做条目级三方合并
  if (old && old[WB_SNAPSHOT]) callSnapshots.set(out, old[WB_SNAPSHOT]);
  return out;
}
async function getWorldbook(name) {
  const direct = pick('getWorldbook');
  if (direct) {
    try { const r = await direct(name); if (r) return Array.isArray(r) ? r : entryArray(r); } catch (_) { /* fall through */ }
  }
  const data = await readBook(name);
  return entryArray(data);
}
async function createWorldbook(name, entries) {
  const direct = pick('createWorldbook');
  if (direct) {
    try { return await direct(name, entries); } catch (_) { /* fall through */ }
  }
  const existing = await readBook(name).catch(() => ({ entries: {} }));
  if (existing && existing.entries && Object.keys(existing.entries).length) return;
  await writeBook(name, { entries: entriesObject(entries || [], null) });
}
async function updateWorldbookWith(name, updater, options) {
  const direct = pick('updateWorldbookWith');
  if (direct) { try { return await direct(name, updater, options); } catch (_) { /* fall through */ } }
  const data = await readBook(name);
  const before = entryArray(data);
  const after = await updater(before);
  await writeBook(name, { entries: entriesObject(Array.isArray(after) ? after : before, data) });
}
async function createWorldbookEntries(name, entries, options) {
  const direct = pick('createWorldbookEntries');
  if (direct) { try { return await direct(name, entries, options); } catch (_) { /* fall through */ } }
  const data = await readBook(name).catch(() => ({ entries: {} }));
  const old = entryArray(data);
  await writeBook(name, { entries: entriesObject(old.concat(Array.isArray(entries) ? entries : []), data) });
}
async function deleteWorldbookEntries(name, predicate, options) {
  const direct = pick('deleteWorldbookEntries');
  if (direct) { try { return await direct(name, predicate, options); } catch (_) { /* fall through */ } }
  const data = await readBook(name);
  const before = entryArray(data);
  const after = typeof predicate === 'function' ? before.filter((e) => !predicate(e)) : before.filter((e) => !(predicate || []).includes(e.uid));
  await writeBook(name, { entries: entriesObject(after, data) });
}

/* ---------------- 角色卡 ---------------- */
function currentChar() {
  const c = ctx();
  return (c && c.characters && c.characters[c.characterId]) || null;
}
function charDataOf(ch) {
  if (!ch) return null;
  return ch.data || ch;
}
async function createCharacter(name, opts) {
  const direct = pick('createCharacter');
  if (direct && !native._installedChar) {
    try { return await direct(name, opts); } catch (_) { /* fall through */ }
  }
  const n = String(name || '').trim();
  if (!n) throw new Error('角色名为空');
  opts = opts && typeof opts === 'object' ? opts : {};

  // B3：JSR 风格入参 first_messages: string[]（[0]=首条，[1:]=备选开场白）；
  // 兼容直接给 first_mes / alternate_greetings 的调用方。
  const firstMessages = Array.isArray(opts.first_messages)
    ? opts.first_messages.map((x) => (x == null ? '' : String(x)))
    : (opts.first_mes !== undefined ? [String(opts.first_mes)] : []);
  const firstMes = firstMessages[0] || '';
  const alternateGreetings = Array.isArray(opts.alternate_greetings)
    ? opts.alternate_greetings.map((x) => (x == null ? '' : String(x)))
    : firstMessages.slice(1);
  const tags = Array.isArray(opts.tags) ? opts.tags.map(String) : [];
  const description = String(opts.description || '');
  const personality = String(opts.personality || '');
  const scenario = String(opts.scenario || '');
  const mesExample = String(opts.mes_example || '');
  const creatorNotes = String(opts.creator_notes || '');
  const systemPrompt = String(opts.system_prompt || '');
  const postHistory = String(opts.post_history_instructions || '');
  const creator = String(opts.creator || 'Neohero521');
  const characterVersion = String(opts.character_version || '1.0');
  const world = String(opts.world || '');

  // 完整 V2 卡：/api/characters/create 的 charaFormatData 以 json_data 为底
  // （宿主 src/endpoints/characters.js:567），再用表单字段覆盖（:580-654）。
  // 因此 json_data 必须自带 data.name / first_mes / alternate_greetings / tags 等，
  // 表单字段也逐一 append，避免任何一个字段被默认值清空。
  const card = {
    spec: 'chara_card_v2',
    spec_version: '2.0',
    data: {
      name: n,
      description,
      personality,
      scenario,
      first_mes: firstMes,
      mes_example: mesExample,
      creator_notes: creatorNotes,
      system_prompt: systemPrompt,
      post_history_instructions: postHistory,
      tags,
      creator,
      character_version: characterVersion,
      alternate_greetings: alternateGreetings,
      extensions: { world },
    },
  };

  const fd = new FormData();
  // B3 关键：宿主 characters.js:1029 第一行就 sanitize(request.body.ch_name)，
  // 缺 ch_name（只发 name）会抛 Input must be string → 500（audit2/08 §1.3 实测）。
  fd.append('ch_name', n);
  fd.append('description', description);
  fd.append('personality', personality);
  fd.append('scenario', scenario);
  fd.append('first_mes', firstMes);
  fd.append('mes_example', mesExample);
  fd.append('creator_notes', creatorNotes);
  fd.append('system_prompt', systemPrompt);
  fd.append('post_history_instructions', postHistory);
  fd.append('creator', creator);
  fd.append('character_version', characterVersion);
  fd.append('talkativeness', '0.5');
  fd.append('fav', 'false');
  fd.append('world', world);
  fd.append('tags', tags.join(',')); // charaFormatData 对字符串 tags 按逗号拆分（characters.js:593,609）
  fd.append('extensions', JSON.stringify({ world }));
  // 备选开场白：charaFormatData.getAlternateGreetings 只把数组当数组（characters.js:573-577），
  // 字符串会被整体包成单元素数组；multer 对同名字段重复 append 会解析成数组，故逐条 append。
  alternateGreetings.forEach((greeting) => fd.append('alternate_greetings', greeting));
  fd.append('json_data', JSON.stringify(card));

  const c = ctx();
  const headers = (c && typeof c.getRequestHeaders === 'function') ? c.getRequestHeaders({ omitContentType: true }) : {};
  const res = await fetch('/api/characters/create', { method: 'POST', headers, body: fd, cache: 'no-cache' });
  if (!res.ok) {
    let detail = '';
    try { detail = await res.text(); } catch (_) { /* ignore */ }
    throw new Error('创建角色失败：' + res.status + ' ' + String(detail || '').slice(0, 160));
  }
  // 成功响应是纯文本头像文件名（characters.js:1040/1046，res.send(avatarName)），不是 JSON。
  const avatar = String(await res.text()).trim().replace(/^"|"$/g, '');
  try { if (c && typeof c.getCharacters === 'function') await c.getCharacters(); } catch (_) { /* ignore */ }
  return avatar;
}
async function getCharData(name) {
  const direct = pick('getCharData');
  if (direct) { try { return await direct(name); } catch (_) { /* fall through */ } }
  const c = ctx();
  const chars = (c && c.characters) || [];
  const hit = chars.find((x) => x && (x.name === name || x.avatar === name));
  return hit ? charDataOf(hit) : null;
}
async function getCharWorldbookNames(scope) {
  const direct = pick('getCharWorldbookNames');
  if (direct) { try { return await direct(scope); } catch (_) { /* fall through */ } }
  const ch = currentChar();
  const d = charDataOf(ch) || {};
  const ext = d.extensions || {};
  return { primary: ext.world || d.world || '', additional: Array.isArray(ext.worlds) ? ext.worlds.slice() : [] };
}
async function rebindCharWorldbooks(scope, payload) {
  const direct = pick('rebindCharWorldbooks');
  if (direct) { try { return await direct(scope, payload); } catch (_) { /* fall through */ } }
  const ch = currentChar();
  if (!ch || !ch.avatar) throw new Error('没有当前角色，无法绑定世界书');
  const p = payload || {};
  const ext = Object.assign({}, ((charDataOf(ch) || {}).extensions || {}), { world: p.primary || '' });
  if (Array.isArray(p.additional)) ext.worlds = p.additional.slice();
  await postJson('/api/characters/merge-attributes', { avatar: ch.avatar, data: { extensions: ext, world: p.primary || '' } });
  const d = charDataOf(ch);
  if (d) {
    d.world = p.primary || '';
    d.extensions = Object.assign({}, d.extensions || {}, ext);
  }
}
/* B1 相邻加固：旧实现是必抛桩（audit2/08 §5 实测：旧卡缺 alternate_greetings 时
   _tavernEnsureCharacter 在 tavern-write.js:164-172 调用它并立即失败，后续保存全部中断）。
   无酒馆助手时复用 host-api 的全量读-改-写：把 JSR 风格 partial 合并进完整视图后落盘。 */
async function replaceCharacterData(name, patch, options) {
  const direct = pick('replaceCharacter');
  if (direct) {
    try { return await direct(name, patch, options); } catch (_) { /* fall through to REST */ }
  }
  return updateCharacterWithRest(name, (charData) => {
    if (patch && typeof patch === 'object') {
      Object.keys(patch).forEach((key) => {
        if (key === 'extensions' && patch.extensions && typeof patch.extensions === 'object') {
          charData.extensions = Object.assign({}, charData.extensions || {}, patch.extensions);
        } else {
          charData[key] = patch[key];
        }
      });
    }
    return charData;
  });
}

/* ---------------- 其它 ---------------- */
function substitudeMacros(text) {
  const direct = pick('substitudeMacros') || pick('substituteParams');
  if (direct) { try { return direct(text); } catch (_) { /* ignore */ } }
  const c = ctx();
  if (c && typeof c.substituteParams === 'function') {
    try { return c.substituteParams(text); } catch (_) { /* ignore */ }
  }
  return String(text || '');
}
function triggerSlash(cmd) {
  const direct = pick('triggerSlash');
  if (direct && !native._installedSlash) { try { return direct(cmd); } catch (_) { /* ignore */ } }
  const c = ctx();
  const exec = c && (c.executeSlashCommandsWithOptions || c.executeSlashCommands);
  if (typeof exec === 'function') {
    try { return exec.call(c, cmd, { showOutput: false }); } catch (_) { /* fall through */ }
  }
  return Promise.resolve('');
}
function getButtonEvent(name) {
  const direct = pick('getButtonEvent');
  if (direct) { try { return direct(name); } catch (_) { /* ignore */ } }
  return null;
}
function tavernEvents() {
  const types = eventTypes();
  return {
    CHAT_CHANGED: types.CHAT_CHANGED || 'chat_changed',
    MESSAGE_RECEIVED: types.MESSAGE_RECEIVED || 'message_received',
    MESSAGE_UPDATED: types.MESSAGE_UPDATED || 'message_updated',
    MESSAGE_SENT: types.MESSAGE_SENT || 'message_sent',
    GENERATION_STARTED: types.GENERATION_STARTED || 'generation_started',
    GENERATION_ENDED: types.GENERATION_ENDED || 'generation_ended',
  };
}

/* ================= B5：28 个宿主全局的描述符记账 / 缺失补齐 / 可还原 =================
 * 旧实现（审计 B5，tavern-helper.js:499-505 旧行号）无条件 defineProperty 覆盖，
 * 不存原描述符、clean 不还原；与酒馆助手共存时会整体替换 JSR 的 iframe_events(7键)、
 * tavern_events(40+键)，并把 eventOn 的 {stop()} 契约换成函数。
 * 现在：
 *   1) 每个名字安装前记录原始描述符（含「原本不存在」）到 compatDescriptors；
 *   2) 原生/JSR 已存在且有定义值（或为访问器）时保留原值，只把我们的值存进
 *      window.__cwCompatValues 备查，绝不覆盖；仅当属性缺失或值为 undefined 才补；
 *   3) tavern_events / iframe_events 走 defineEnum 按键合并，只补缺失键；
 *   4) restoreCompat()（同时挂 window.__cwCompatRestore）按原描述符还原：
 *      原本没有的 delete，原本有的 defineProperty 还原，枚举对象只删本次新增键。
 */
const compatDescriptors = new Map();
const compatValues = {};

function _ownDescriptor(name) {
  try { return Object.getOwnPropertyDescriptor(window, name) || null; } catch (_) { return null; }
}
function _ownKeyDescriptor(obj, key) {
  try { return Object.getOwnPropertyDescriptor(obj, key) || null; } catch (_) { return null; }
}
function _isPlainObject(v) {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function define(name, value) {
  const original = _ownDescriptor(name);
  const existed = !!original;
  const isAccessor = !!original && !('value' in original);
  const hasDefinedValue = !!original && ('value' in original) && original.value !== undefined;
  const record = {
    name,
    existed,
    original,
    ourValue: value,
    mode: 'created', // created | filled-undefined | preserved | assigned-fallback | failed
    addedKeys: null,
    keyOriginals: null,
    replacedWhole: false,
  };

  // 原生/JSR 已存在：保留，不覆盖；我们的值仅挂自有命名空间备查
  if (existed && (isAccessor || hasDefinedValue)) {
    record.mode = 'preserved';
    compatDescriptors.set(name, record);
    compatValues[name] = value;
    return false;
  }

  try {
    Object.defineProperty(window, name, { configurable: true, enumerable: true, writable: true, value });
    record.mode = existed ? 'filled-undefined' : 'created';
  } catch (_) {
    try {
      window[name] = value;
      record.mode = 'assigned-fallback';
    } catch (__) {
      record.mode = 'failed';
    }
  }
  compatDescriptors.set(name, record);
  compatValues[name] = value;
  return true;
}

/* 枚举型全局合并：宿主/JSR 已有同名对象时，只把缺失键补进去（不覆盖已有键值），
 * 并逐键记录原描述符；对象不可扩展（冻结）时才整体替换为合并副本并保存原描述符。 */
function defineEnum(name, ours) {
  const original = _ownDescriptor(name);
  const existed = !!original;
  const existing = existed ? window[name] : undefined;
  const record = {
    name,
    existed,
    original,
    ourValue: ours,
    mode: 'enum-merge', // enum-merge | enum-created | enum-replaced-frozen | failed
    addedKeys: [],
    keyOriginals: {},
    replacedWhole: false,
  };

  if (_isPlainObject(existing)) {
    Object.keys(ours).forEach((key) => {
      const keyExisted = Object.prototype.hasOwnProperty.call(existing, key);
      const keyDesc = _ownKeyDescriptor(existing, key);
      const missing = !keyExisted || existing[key] === undefined;
      if (!missing) return; // 已有定义值（含 JSR 的 js_* 键 / 40+ 事件名）：保留
      record.keyOriginals[key] = keyDesc; // 原本不存在时为 undefined，还原时 delete
      try {
        existing[key] = ours[key];
        record.addedKeys.push(key);
      } catch (_) { /* 只读/冻结：留到整体替换兜底 */ }
    });

    const stillMissing = Object.keys(ours).filter(
      (key) => !Object.prototype.hasOwnProperty.call(existing, key),
    );
    if (stillMissing.length) {
      const merged = Object.assign({}, ours, existing); // 宿主/JSR 键优先
      try {
        Object.defineProperty(window, name, {
          configurable: true, enumerable: true, writable: true, value: merged,
        });
        record.replacedWhole = true;
        record.mode = 'enum-replaced-frozen';
      } catch (_) {
        record.mode = 'failed';
      }
    }
    compatDescriptors.set(name, record);
    compatValues[name] = ours;
    return;
  }

  // 原本不存在，或同名值不是对象：走普通缺失补齐
  define(name, ours);
  const rec = compatDescriptors.get(name);
  if (rec) rec.mode = 'enum-created';
}

/** 按安装时保存的描述符还原全部 28 个全局；返回逐项结果供审计/报告使用。 */
export function restoreCompat() {
  const results = [];
  compatDescriptors.forEach((rec, name) => {
    try {
      if (rec.mode === 'enum-merge' && !rec.replacedWhole && rec.addedKeys.length) {
        const target = window[name];
        if (_isPlainObject(target)) {
          rec.addedKeys.forEach((key) => {
            const keyDesc = rec.keyOriginals[key];
            try {
              if (keyDesc) Object.defineProperty(target, key, keyDesc);
              else delete target[key];
            } catch (_) { /* 单个键还原失败不影响其余 */ }
          });
        }
      } else if (rec.mode === 'preserved') {
        // 原生属性从未被改动，无需还原
      } else if (rec.original) {
        Object.defineProperty(window, name, rec.original);
      } else {
        delete window[name];
      }
      results.push({ name, ok: true, mode: rec.mode });
    } catch (err) {
      results.push({ name, ok: false, mode: rec.mode, error: String((err && err.message) || err) });
    }
  });
  try { delete window.__cwCompatValues; } catch (_) { /* ignore */ }
  try { window.__cwCompatRestoredAt = Date.now(); } catch (_) { /* ignore */ }
  try { window.__cwCompatInstalled = false; } catch (_) { /* ignore */ }
  // B1 兜底函数不属于 28 个全局，但同属本扩展安装的 window 能力，clean/失败时一并还原。
  // 先调本模块静态实例；若 index.js 的 ?ver 动态实例才是定义者，再走全局 namespace 兜底。
  try { restoreHostApi(); } catch (_) { /* ignore */ }
  try { if (window.__cwHostApi && typeof window.__cwHostApi.restore === 'function') window.__cwHostApi.restore(); } catch (_) { /* ignore */ }
  return results;
}

function buildCompatLedger() {
  return Array.from(compatDescriptors.values()).map((rec) => ({
    name: rec.name,
    nativeExists: rec.existed,
    nativeKind: rec.original
      ? (('value' in rec.original)
        ? (rec.original.value === undefined ? 'data-undefined' : typeof rec.original.value)
        : 'accessor')
      : 'absent',
    installedMode: rec.mode,
    ourValueType: typeof compatValues[rec.name],
    addedEnumKeys: rec.addedKeys ? rec.addedKeys.slice() : null,
    restoreAction: rec.mode === 'preserved'
      ? 'unchanged-native'
      : (rec.mode === 'enum-merge'
        ? 'remove-added-keys'
        : (rec.original ? 'restore-original-descriptor' : 'delete-property')),
  }));
}

export function installCompat() {
  if (window.__cwCompatInstalled) return window.__cwCompatReport;
  window.__cwCompatInstalled = true;

  // B1：最先安装 updateCharacterWith 的 REST 兜底（内部自行探测 JSR，已存在则不覆盖）
  const hostApiReport = installHostApi();

  native._installedEventOn = !!(th() && typeof th().eventOn === 'function');
  native._installedGenerate = !!(th() && typeof th().generate === 'function');
  native._installedGenerateRaw = false;
  native._installedStop = !!(th() && typeof th().stopGenerationById === 'function');
  native._installedVars = !!(th() && typeof th().getVariables === 'function');
  native._installedWI = !!(th() && (typeof th().updateWorldbookWith === 'function' || typeof th().getWorldbook === 'function'));
  native._installedChar = !!(th() && typeof th().createCharacter === 'function');
  native._installedSlash = !!(th() && typeof th().triggerSlash === 'function');

  define('eventOn', eventOn);
  define('eventEmit', eventEmit);
  defineEnum('tavern_events', tavernEvents());
  define('getVariables', getVariables);
  define('setVariables', setVariables);
  define('insertOrAssignVariables', insertOrAssignVariables);
  define('getChatMessages', getChatMessages);
  define('setChatMessages', setChatMessages);
  define('createChatMessages', createChatMessages);
  define('getCurrentMessageId', getCurrentMessageId);
  define('getLastMessageId', getLastMessageId);
  define('generate', generate);
  define('generateRaw', generateRaw);
  define('stopGenerationById', stopGenerationById);
  define('getWorldbook', getWorldbook);
  define('createWorldbook', createWorldbook);
  define('updateWorldbookWith', updateWorldbookWith);
  define('createWorldbookEntries', createWorldbookEntries);
  define('deleteWorldbookEntries', deleteWorldbookEntries);
  define('createCharacter', createCharacter);
  define('getCharData', getCharData);
  define('getCharWorldbookNames', getCharWorldbookNames);
  define('rebindCharWorldbooks', rebindCharWorldbooks);
  define('replaceCharacter', replaceCharacterData);
  define('substitudeMacros', substitudeMacros);
  define('triggerSlash', triggerSlash);
  define('getButtonEvent', getButtonEvent);
  // B5：枚举型全局改为按键合并，JSR 已有的 js_* 键 / 40+ 事件名全部保留
  defineEnum('iframe_events', {
    STREAM_TOKEN_RECEIVED_FULLY: 'iframe_events::STREAM_TOKEN_RECEIVED_FULLY',
    STREAM_TOKEN_RECEIVED: 'iframe_events::STREAM_TOKEN_RECEIVED',
    GENERATION_STARTED: 'iframe_events::GENERATION_STARTED',
    GENERATION_ENDED: 'iframe_events::GENERATION_ENDED',
  });

  const ledger = buildCompatLedger();
  const report = {
    tavernHelper: hasTavernHelper() ? 'available' : 'missing',
    worldbook: native._installedWI ? 'tavern-helper' : 'rest',
    characters: native._installedChar ? 'tavern-helper' : 'rest',
    generation: native._installedGenerate ? 'tavern-helper' : 'native',
    stream: getStreamProfile() ? 'connection-manager' : 'fallback',
    // B1：updateCharacterWith 能力探测（tavern-helper | rest | none）
    hostApi: hostApiReport.updateCharacterWith,
    hostApiSource: hostApiReport.source,
    hostApiReport,
    // B5：28 个全局的安装/还原记账
    globalsLedger: ledger,
    globalsCount: ledger.length,
  };
  window.__cwCompatReport = report;
  window.__cwCompatLedger = ledger;
  // 我们提供的值统一挂自有命名空间备查（不污染宿主命名空间）
  try { window.__cwCompatValues = compatValues; } catch (_) { /* ignore */ }
  // B5：clean/disable/delete 时由 lifecycle 调用（lifecycle.js 由其他负责人维护，
  // 接线建议见 audit2/work-fix/A.md「生成文件补丁请求」之外的 lifecycle 接线项）
  window.__cwCompatRestore = restoreCompat;
  return report;
}

export default installCompat;
