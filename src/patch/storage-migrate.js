/* 我的写卡器 · 本地存储键前缀迁移层（3.2.3 / 审计 C323）
 *
 * 背景：
 *   3.2.2 之前，编辑器的四个全局人设/头像键以**无前缀**名字直接写在 localStorage：
 *     userPersona / aiPersona / userAvatar / aiAvatar
 *   它们与酒馆宿主及其他扩展的键共用同一个 localStorage 命名空间，删除扩展数据、
 *   前缀扫描清理、键名冲突都容易误伤或漏清（见 src/patch/lifecycle.js 的
 *   LS_EXPLICIT_UNPREFIXED 取证注释）。3.2.3 起统一改为 cw_ 前缀：
 *     cw_userPersona / cw_aiPersona / cw_userAvatar / cw_aiAvatar
 *
 * 为什么不能直接改名（一句话风险）：
 *   只改写入键名而不迁移，老用户浏览器里的旧键不会被任何新代码读到，
 *   全局人设与头像会「凭空消失」；而迁移若在写新键失败（quota 超限、隐私模式、
 *   SecurityError）时先删旧键，又会造成**不可逆丢存档**。因此本模块的铁律是：
 *     1) 新键已存在 → 新键优先，绝不用旧键覆盖；
 *     2) 旧键存在且新键缺失 → 先写新键，写成功后才删旧键；
 *     3) 读旧键 / 写新键 / 删旧键任一步抛错 → 旧键原样保留，并计入 failed/kept；
 *     4) 读取侧（session-part-06.js 的 postgen 补丁）永远「新键空 → 回退旧键」，
 *        即使迁移完全失败，旧键仍可被读到、编辑器仍可继续用。
 *
 * 纯函数 / 幂等：
 *   - 核心 migrateLegacyKeys(storage) 不依赖模块级可变状态，给定同一个 storage，
 *     重复执行结果稳定；第二次执行时旧键已删、新键已在，migrated 为空。
 *   - storage 可注入（node:test 假 localStorage）；缺省取 globalThis.localStorage。
 *   - 唯一的「对外副作用」是把最近一次报告记账到 window.__cwStorageMigrateReport
 *     （任务要求可观测、可手动复跑），且该写入本身被 try/catch 包住，失败不影响迁移。
 *
 * 浏览器手动复跑：
 *   window.__cwStorageMigrate.migrateLegacyKeys()
 *   window.__cwStorageMigrateReport   // 最近一次 {migrated,kept,failed,...}
 */

// 旧无前缀键 → 新 cw_ 前缀键的唯一映射表（lifecycle.js 的清理清单与本表保持一致）。
export const LEGACY_KEY_MAP = Object.freeze({
  userPersona: 'cw_userPersona',
  aiPersona: 'cw_aiPersona',
  userAvatar: 'cw_userAvatar',
  aiAvatar: 'cw_aiAvatar',
});

export const LEGACY_KEYS = Object.freeze(Object.keys(LEGACY_KEY_MAP));
export const NEW_KEYS = Object.freeze(Object.values(LEGACY_KEY_MAP));

export const MIGRATION_VERSION = '3.2.3';

/* ----------------------------------------------------------------------------
 * 存储访问兜底：隐私模式 / 禁用 Cookie / 安全策略下，访问 localStorage 本身
 * 或 getItem/setItem/removeItem 都可能抛 SecurityError / QuotaExceededError。
 * 任何一个调用失败都返回 { ok:false, error }，绝不向上抛。
 * --------------------------------------------------------------------------*/

function resolveDefaultStorage() {
  try {
    if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch (_e) { /* 访问 localStorage 即抛（隐私模式等） */ }
  return null;
}

function safeGet(ls, key) {
  try {
    return { ok: true, value: ls.getItem(key) };
  } catch (e) {
    return { ok: false, error: serializeError(e) };
  }
}

function safeSet(ls, key, value) {
  try {
    ls.setItem(key, value);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: serializeError(e) };
  }
}

function safeRemove(ls, key) {
  try {
    ls.removeItem(key);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: serializeError(e) };
  }
}

function serializeError(e) {
  if (!e) return 'unknown error';
  if (typeof e === 'string') return e;
  const name = e.name || 'Error';
  const message = e.message || String(e);
  return name + ': ' + message;
}

/* ----------------------------------------------------------------------------
 * 读取 / 写入 helper（供控制台、测试与潜在的其他补丁层复用；
 * 生成代码里的热路径使用内联 ?? 回退表达式，避免模块尚未加载时依赖全局）。
 *
 * readWithFallback：新键存在（包括空字符串 ''）就返回新值，否则回退旧键。
 *   注意必须用「非 null 判断」而不是真值判断：用户主动清空人设后新键是 ''，
 *   此时不能再用旧键把已删除的内容「复活」。
 * --------------------------------------------------------------------------*/

export function readWithFallback(newKey, oldKey, storage) {
  const ls = storage || resolveDefaultStorage();
  if (!ls || typeof ls.getItem !== 'function') return null;
  if (newKey) {
    const r = safeGet(ls, newKey);
    if (r.ok && r.value !== null) return r.value;
  }
  if (oldKey) {
    const r = safeGet(ls, oldKey);
    if (r.ok) return r.value;
  }
  return null;
}

/* 写入：优先新键；新键写失败（quota/隐私模式/SecurityError）时回退写旧键，
 * 尽量保证本次保存不丢。旧键也失败时返回 ok:false 与两段错误，由调用方提示。 */
export function writeWithFallback(newKey, oldKey, value, storage) {
  const ls = storage || resolveDefaultStorage();
  if (!ls || typeof ls.setItem !== 'function') {
    return { ok: false, key: null, fallback: false, error: 'localStorage-unavailable' };
  }

  const first = safeSet(ls, newKey, value);
  if (first.ok) return { ok: true, key: newKey, fallback: false };

  if (oldKey) {
    const second = safeSet(ls, oldKey, value);
    if (second.ok) {
      return {
        ok: true,
        key: oldKey,
        fallback: true,
        error: first.error,
        fallbackError: null,
      };
    }
    return {
      ok: false,
      key: null,
      fallback: true,
      error: first.error,
      fallbackError: second.error,
    };
  }
  return { ok: false, key: null, fallback: false, error: first.error };
}

/* ----------------------------------------------------------------------------
 * 核心迁移（可注入 storage；无模块级可变状态）。
 *
 * 返回摘要（三个主数组按「旧键最终处置」互斥分桶，另附 kept 保留语义与明细）：
 *   migrated : 旧键存在、新键缺失，复制成功且旧键已删除
 *   failed   : 迁移过程中抛错（读旧/写新/删旧）；旧键一律保留，且同时计入 kept
 *   kept     : 迁移结束后旧键仍在存储中的键（failed 项 + 新键已存在而保守保留的冲突项）
 *   skipped  : 未执行迁移的键（旧键不存在；或新键已存在——新键优先，不覆盖）
 *   conflicts: 新键与旧键同时存在且值不同的键（新键优先，旧键保守保留，不删）
 *   details  : 每个旧键的处置明细，便于真机取证
 * --------------------------------------------------------------------------*/

export function migrateLegacyKeys(storage) {
  const ls = storage || resolveDefaultStorage();
  const storageAvailable = !!ls
    && typeof ls.getItem === 'function'
    && typeof ls.setItem === 'function'
    && typeof ls.removeItem === 'function';

  const report = {
    version: MIGRATION_VERSION,
    storageAvailable,
    migrated: [],
    failed: [],
    kept: [],
    skipped: [],
    conflicts: [],
    details: {},
    summary: { total: LEGACY_KEYS.length, migrated: 0, failed: 0, kept: 0, skipped: 0, conflicts: 0 },
  };

  const pushUnique = (arr, key) => { if (arr.indexOf(key) === -1) arr.push(key); };

  for (let i = 0; i < LEGACY_KEYS.length; i++) {
    const oldKey = LEGACY_KEYS[i];
    const newKey = LEGACY_KEY_MAP[oldKey];
    const detail = {
      oldKey,
      newKey,
      status: 'skipped',
      reason: null,
      error: null,
      hadOld: false,
      hadNew: false,
      oldLength: 0,
      newLength: 0,
    };
    report.details[oldKey] = detail;

    // 没有可用存储：不抛错，四个键全部记 failed/kept，读取侧仍会尝试原生 localStorage。
    if (!storageAvailable) {
      detail.status = 'failed';
      detail.reason = 'storage-unavailable';
      detail.error = 'localStorage is unavailable';
      pushUnique(report.failed, oldKey);
      pushUnique(report.kept, oldKey);
      continue;
    }

    // 1) 先读新键（读失败不影响旧键：保守起见不做任何删除）。
    const newRead = safeGet(ls, newKey);
    if (!newRead.ok) {
      detail.status = 'failed';
      detail.reason = 'read-new-error';
      detail.error = newRead.error;
      pushUnique(report.failed, oldKey);
      pushUnique(report.kept, oldKey);
      continue;
    }
    detail.hadNew = newRead.value !== null;
    detail.newLength = newRead.value == null ? 0 : String(newRead.value).length;

    // 2) 再读旧键。
    const oldRead = safeGet(ls, oldKey);
    if (!oldRead.ok) {
      detail.status = 'failed';
      detail.reason = 'read-old-error';
      detail.error = oldRead.error;
      pushUnique(report.failed, oldKey);
      pushUnique(report.kept, oldKey);
      continue;
    }
    detail.hadOld = oldRead.value !== null;
    detail.oldLength = oldRead.value == null ? 0 : String(oldRead.value).length;

    // 3) 新键已存在：新键优先，绝不用旧键覆盖；旧键保守保留（可能是旧版本/回退写入，
    //    也可能是上次「写新成功但删旧失败」的残留——值相同也不擅自删，避免任何丢存档风险）。
    if (detail.hadNew) {
      detail.status = 'skipped';
      detail.reason = detail.hadOld ? 'new-exists-old-retained' : 'new-exists';
      pushUnique(report.skipped, oldKey);
      if (detail.hadOld) {
        pushUnique(report.kept, oldKey);
        if (newRead.value !== oldRead.value) {
          pushUnique(report.conflicts, oldKey);
          detail.reason = 'conflict-new-wins-old-retained';
        }
      }
      continue;
    }

    // 4) 旧键不存在且新键也不存在：无事可做（幂等重跑的主要路径）。
    if (!detail.hadOld) {
      detail.status = 'skipped';
      detail.reason = 'absent';
      pushUnique(report.skipped, oldKey);
      continue;
    }

    // 5) 旧键有值、新键缺失：先写新键。写失败（quota/隐私模式/SecurityError）时
    //    旧键从未被触碰，原样保留，记 failed+kept，读取回退继续可用。
    const write = safeSet(ls, newKey, oldRead.value);
    if (!write.ok) {
      detail.status = 'failed';
      detail.reason = 'write-new-error';
      detail.error = write.error;
      pushUnique(report.failed, oldKey);
      pushUnique(report.kept, oldKey);
      continue;
    }

    // 6) 新键已落盘，才删除旧键。删旧失败不影响新数据（新键已在），但旧键残留，
    //    记 failed+kept 以便下次手动复跑/清理；不会把它算作干净迁移。
    const remove = safeRemove(ls, oldKey);
    if (!remove.ok) {
      detail.status = 'failed';
      detail.reason = 'remove-old-error';
      detail.error = remove.error;
      pushUnique(report.failed, oldKey);
      pushUnique(report.kept, oldKey);
      continue;
    }

    detail.status = 'migrated';
    detail.reason = 'copied-and-removed';
    pushUnique(report.migrated, oldKey);
  }

  report.summary = {
    total: LEGACY_KEYS.length,
    migrated: report.migrated.length,
    failed: report.failed.length,
    kept: report.kept.length,
    skipped: report.skipped.length,
    conflicts: report.conflicts.length,
  };

  publishReport(report);
  return report;
}

/* 记账到 window.__cwStorageMigrateReport（任务要求；浏览器外/无 window 时静默跳过）。 */
export function publishReport(report) {
  try {
    if (typeof globalThis !== 'undefined' && globalThis.window) {
      globalThis.window.__cwStorageMigrateReport = report;
      const api = globalThis.window.__cwStorageMigrate;
      if (api && typeof api === 'object') api.lastReport = report;
    }
  } catch (_e) { /* 记账失败绝不影响迁移结果 */ }
  return report;
}

/* 安装浏览器全局 API：可在控制台手动复跑。模块被 index.js 动态 import 时即安装，
 * 这样即使 index.js 的启动调用因任何原因没走到，控制台仍可手动 migrate。 */
export function installGlobal(storage) {
  let target = null;
  try {
    if (typeof globalThis !== 'undefined' && globalThis.window) target = globalThis.window;
  } catch (_e) { target = null; }
  if (!target) return null;

  const api = {
    version: MIGRATION_VERSION,
    LEGACY_KEY_MAP,
    LEGACY_KEYS: LEGACY_KEYS.slice(),
    NEW_KEYS: NEW_KEYS.slice(),
    lastReport: null,
    migrateLegacyKeys(storageArg) {
      return migrateLegacyKeys(storageArg || storage);
    },
    read(newKey, oldKey, storageArg) {
      return readWithFallback(newKey, oldKey, storageArg || storage);
    },
    write(newKey, oldKey, value, storageArg) {
      return writeWithFallback(newKey, oldKey, value, storageArg || storage);
    },
  };

  try {
    target.__cwStorageMigrate = api;
  } catch (_e) { /* 某些宿主可能冻结 window；忽略 */ }
  return api;
}

// 模块求值即安装全局（不自动执行迁移；启动迁移由 index.js 在 compat 之后显式调用，
// 保证时序与 try/catch 边界清晰；手动复跑走 window.__cwStorageMigrate）。
installGlobal();

export default {
  LEGACY_KEY_MAP,
  LEGACY_KEYS,
  NEW_KEYS,
  MIGRATION_VERSION,
  migrateLegacyKeys,
  readWithFallback,
  writeWithFallback,
  publishReport,
  installGlobal,
};
