/* 我的写卡器 · storage-migrate.js 一次性键迁移回归测试（3.2.3 / 审计 C323）
 *
 * 运行：node tests/storage-migrate.test.mjs
 *
 * 覆盖任务要求的 5 个场景：
 *   ① 四个旧键都有值 → 新键有值、旧键被删、报告 migrated 齐全；
 *   ② 写新键抛 quota（QuotaExceededError）→ 旧键保留、读取回退仍拿到旧值；
 *   ③ 只有部分旧键存在 → 只迁移存在的，缺失键记 skipped；
 *   ④ 重复跑幂等：第二次 migrated 为空，数据不变；
 *   ⑤ 新键已有值 → 不被旧键覆盖（新键优先），旧键保守保留。
 * 另补：读旧键失败、删旧键失败、read/write helper 回退、window 全局与报告记账。
 */

import { test, before } from 'node:test';
import assert from 'node:assert/strict';

// 模块求值时会向 globalThis.window 安装 __cwStorageMigrate；先放假 window。
const fakeWindow = {};
globalThis.window = fakeWindow;

const mod = await import('../src/patch/storage-migrate.js');
const {
  LEGACY_KEY_MAP,
  LEGACY_KEYS,
  NEW_KEYS,
  migrateLegacyKeys,
  readWithFallback,
  writeWithFallback,
} = mod;

const OLD_VALUES = {
  userPersona: 'OLD_USER_PERSONA',
  aiPersona: 'OLD_AI_PERSONA',
  userAvatar: 'data:image/png;base64,OLD_USER_AVATAR',
  aiAvatar: 'data:image/png;base64,OLD_AI_AVATAR',
};

/* ----------------------------- 假 localStorage ----------------------------- */

class FakeStorage {
  constructor(initial = {}, options = {}) {
    this._m = new Map(Object.entries(initial));
    this.failSetKeys = new Set(options.failSetKeys || []);
    this.failGetKeys = new Set(options.failGetKeys || []);
    this.failRemoveKeys = new Set(options.failRemoveKeys || []);
    this.setCalls = [];
    this.removeCalls = [];
  }
  getItem(key) {
    if (this.failGetKeys.has(key)) {
      const e = new Error('SecurityError: blocked');
      e.name = 'SecurityError';
      throw e;
    }
    return this._m.has(key) ? this._m.get(key) : null;
  }
  setItem(key, value) {
    this.setCalls.push([key, String(value)]);
    if (this.failSetKeys.has(key)) {
      const e = new Error('QuotaExceededError: quota exceeded');
      e.name = 'QuotaExceededError';
      throw e;
    }
    this._m.set(key, String(value));
  }
  removeItem(key) {
    this.removeCalls.push(key);
    if (this.failRemoveKeys.has(key)) {
      const e = new Error('SecurityError: remove blocked');
      e.name = 'SecurityError';
      throw e;
    }
    this._m.delete(key);
  }
  key(index) { return Array.from(this._m.keys())[index] ?? null; }
  get length() { return this._m.size; }
  clear() { this._m.clear(); }
  snapshot() { return Object.fromEntries(this._m.entries()); }
}

function allOldInitial(overrides = {}) {
  return { ...OLD_VALUES, ...overrides };
}

function sorted(arr) { return [...arr].sort(); }

before(() => {
  assert.equal(typeof migrateLegacyKeys, 'function');
  assert.equal(typeof fakeWindow.__cwStorageMigrate, 'object', '模块求值应安装 window.__cwStorageMigrate');
  assert.equal(typeof fakeWindow.__cwStorageMigrate.migrateLegacyKeys, 'function');
});

/* ------------------------------- ① 全量迁移 ------------------------------- */

test('① 四个旧键都有值：新键有值、旧键被删、migrated 报告齐全', () => {
  const ls = new FakeStorage(allOldInitial());
  const report = migrateLegacyKeys(ls);

  assert.deepEqual(sorted(report.migrated), sorted(LEGACY_KEYS));
  assert.deepEqual(report.failed, []);
  assert.deepEqual(report.kept, []);
  assert.equal(report.summary.migrated, 4);
  assert.equal(report.summary.failed, 0);

  for (const oldKey of LEGACY_KEYS) {
    const newKey = LEGACY_KEY_MAP[oldKey];
    assert.equal(ls.getItem(newKey), OLD_VALUES[oldKey], `${newKey} 应为旧值`);
    assert.equal(ls.getItem(oldKey), null, `${oldKey} 应已删除`);
  }

  // 报告可被 JSON 序列化（真机快照/控制台复制不炸）
  const json = JSON.stringify(report);
  assert.ok(json.includes('cw_userPersona'));
});

/* --------------------------- ② 写新键 quota 失败 --------------------------- */

test('② 写新键抛 QuotaExceededError：旧键保留，读取回退仍拿到旧值，报告 failed+kept', () => {
  const ls = new FakeStorage(allOldInitial(), { failSetKeys: NEW_KEYS });
  const report = migrateLegacyKeys(ls);

  assert.deepEqual(report.migrated, []);
  assert.deepEqual(sorted(report.failed), sorted(LEGACY_KEYS));
  assert.deepEqual(sorted(report.kept), sorted(LEGACY_KEYS));
  assert.equal(report.summary.failed, 4);

  for (const oldKey of LEGACY_KEYS) {
    const newKey = LEGACY_KEY_MAP[oldKey];
    // 旧键一个都不能被删、值不能变
    assert.equal(ls.getItem(oldKey), OLD_VALUES[oldKey], `失败后旧键 ${oldKey} 必须保留`);
    // 新键不应留下半成品（setItem 抛错即未写入）
    assert.equal(ls.getItem(newKey), null, `失败的新键 ${newKey} 不应存在`);
    // 读取回退：新键空 → 读旧键
    assert.equal(readWithFallback(newKey, oldKey, ls), OLD_VALUES[oldKey]);
  }

  // 失败原因被记账（错误名可断言）
  assert.match(report.details.userPersona.error, /QuotaExceededError/);
  assert.equal(report.details.userPersona.status, 'failed');
  assert.equal(report.details.userPersona.reason, 'write-new-error');
});

test('②b 写新键失败后手动复跑（恢复可写）：第二次迁移成功，旧键正常删除', () => {
  const ls = new FakeStorage(allOldInitial(), { failSetKeys: NEW_KEYS });
  const first = migrateLegacyKeys(ls);
  assert.equal(first.failed.length, 4);

  // 模拟配额恢复 / 隐私模式退出：解除写失败，手动复跑
  ls.failSetKeys.clear();
  const second = fakeWindow.__cwStorageMigrate.migrateLegacyKeys(ls);

  assert.deepEqual(sorted(second.migrated), sorted(LEGACY_KEYS));
  assert.deepEqual(second.failed, []);
  for (const oldKey of LEGACY_KEYS) {
    assert.equal(ls.getItem(LEGACY_KEY_MAP[oldKey]), OLD_VALUES[oldKey]);
    assert.equal(ls.getItem(oldKey), null);
  }
});

/* ------------------------------- ③ 部分键存在 ------------------------------- */

test('③ 只有部分旧键存在：只迁移存在的，缺失键 skipped 且不产生空新键', () => {
  const ls = new FakeStorage({
    userPersona: 'ONLY_USER_PERSONA',
    aiAvatar: 'ONLY_AI_AVATAR',
  });
  const report = migrateLegacyKeys(ls);

  assert.deepEqual(sorted(report.migrated), ['aiAvatar', 'userPersona']);
  assert.deepEqual(report.failed, []);
  assert.deepEqual(sorted(report.skipped), ['aiPersona', 'userAvatar']);

  assert.equal(ls.getItem('cw_userPersona'), 'ONLY_USER_PERSONA');
  assert.equal(ls.getItem('cw_aiAvatar'), 'ONLY_AI_AVATAR');
  assert.equal(ls.getItem('userPersona'), null);
  assert.equal(ls.getItem('aiAvatar'), null);

  // 不存在的键不应被写成空串
  assert.equal(ls.getItem('cw_aiPersona'), null);
  assert.equal(ls.getItem('cw_userAvatar'), null);
  assert.equal(ls.getItem('aiPersona'), null);
  assert.equal(ls.getItem('userAvatar'), null);
});

/* -------------------------------- ④ 幂等 -------------------------------- */

test('④ 重复跑幂等：第二次 migrated 为空，新键值不变', () => {
  const ls = new FakeStorage(allOldInitial());
  const first = migrateLegacyKeys(ls);
  assert.equal(first.migrated.length, 4);

  const snapshotAfterFirst = ls.snapshot();
  const second = migrateLegacyKeys(ls);

  assert.deepEqual(second.migrated, []);
  assert.deepEqual(second.failed, []);
  assert.equal(second.summary.migrated, 0);
  assert.deepEqual(ls.snapshot(), snapshotAfterFirst);

  // 第三次同样无动作
  const third = migrateLegacyKeys(ls);
  assert.deepEqual(third.migrated, []);
});

/* ----------------------------- ⑤ 新键优先不覆盖 ----------------------------- */

test('⑤ 新键已有值：绝不被旧键覆盖（新键优先），旧键保守保留并记 conflict', () => {
  const ls = new FakeStorage({
    cw_userPersona: 'NEW_VALUE',
    userPersona: 'OLD_VALUE',
    // 只有新键、没有旧键：正常 skipped，不重写
    cw_aiPersona: 'NEW_AI_ONLY',
  });
  const report = migrateLegacyKeys(ls);

  assert.equal(ls.getItem('cw_userPersona'), 'NEW_VALUE', '新键不得被旧值覆盖');
  assert.equal(ls.getItem('userPersona'), 'OLD_VALUE', '冲突时旧键保守保留，不擅自删除');
  assert.equal(ls.getItem('cw_aiPersona'), 'NEW_AI_ONLY');

  assert.deepEqual(report.migrated, []);
  assert.ok(report.conflicts.includes('userPersona'));
  assert.ok(report.kept.includes('userPersona'));
  assert.equal(report.details.userPersona.reason, 'conflict-new-wins-old-retained');
  assert.equal(report.details.aiPersona.reason, 'new-exists');

  // 读取 helper 同样新键优先
  assert.equal(readWithFallback('cw_userPersona', 'userPersona', ls), 'NEW_VALUE');
});

test('⑤b 新键为空字符串时读取不回退旧键（用户主动清空不能被复活）', () => {
  const ls = new FakeStorage({ cw_userPersona: '', userPersona: 'OLD_VALUE' });
  migrateLegacyKeys(ls);
  assert.equal(readWithFallback('cw_userPersona', 'userPersona', ls), '');
});

/* --------------------------- 额外：读旧/删旧失败 --------------------------- */

test('读旧键抛 SecurityError：不删任何键，记 failed+kept', () => {
  const ls = new FakeStorage(allOldInitial(), { failGetKeys: LEGACY_KEYS });
  const report = migrateLegacyKeys(ls);
  assert.equal(report.failed.length, 4);
  assert.equal(report.kept.length, 4);
  // getItem 被注入抛错，直接读内部 Map 确认旧键原样保留
  for (const k of LEGACY_KEYS) assert.equal(ls._m.get(k), OLD_VALUES[k]);
  assert.match(report.details.userAvatar.error, /SecurityError/);
});

test('写新成功但删旧失败：新键已在、旧键保留，记 failed+kept（数据不丢，可复跑清理）', () => {
  const ls = new FakeStorage(allOldInitial(), { failRemoveKeys: LEGACY_KEYS });
  const report = migrateLegacyKeys(ls);

  assert.equal(report.failed.length, 4);
  assert.equal(report.migrated.length, 0); // 旧键未删，不算干净迁移
  for (const oldKey of LEGACY_KEYS) {
    assert.equal(ls.getItem(LEGACY_KEY_MAP[oldKey]), OLD_VALUES[oldKey], '新键已落盘');
    assert.equal(ls.getItem(oldKey), OLD_VALUES[oldKey], '旧键因删除失败仍保留');
  }
});

/* ----------------------------- helper 回退 ----------------------------- */

test('readWithFallback：新键缺失回退旧键；存储不可用返回 null 不抛', () => {
  const ls = new FakeStorage({ userPersona: 'OLD' });
  assert.equal(readWithFallback('cw_userPersona', 'userPersona', ls), 'OLD');
  assert.equal(readWithFallback('cw_aiPersona', 'aiPersona', ls), null);
  assert.equal(readWithFallback('cw_x', 'old_x', null), null);
});

test('writeWithFallback：新键成功写新键；新键 quota 时改写旧键并返回 fallback 标记', () => {
  const ok = new FakeStorage();
  const r1 = writeWithFallback('cw_userPersona', 'userPersona', 'V1', ok);
  assert.equal(r1.ok, true);
  assert.equal(r1.key, 'cw_userPersona');
  assert.equal(r1.fallback, false);
  assert.equal(ok.getItem('cw_userPersona'), 'V1');

  const bad = new FakeStorage({}, { failSetKeys: ['cw_aiPersona'] });
  const r2 = writeWithFallback('cw_aiPersona', 'aiPersona', 'V2', bad);
  assert.equal(r2.ok, true);
  assert.equal(r2.key, 'aiPersona');
  assert.equal(r2.fallback, true);
  assert.match(r2.error, /QuotaExceededError/);
  assert.equal(bad.getItem('aiPersona'), 'V2');

  const bothFail = new FakeStorage({}, { failSetKeys: ['cw_userPersona', 'userPersona'] });
  const r3 = writeWithFallback('cw_userPersona', 'userPersona', 'V3', bothFail);
  assert.equal(r3.ok, false);
  assert.match(r3.error, /QuotaExceededError/);
  assert.match(r3.fallbackError, /QuotaExceededError/);
});

/* ----------------------------- 全局与报告记账 ----------------------------- */

test('window.__cwStorageMigrate 可手动复跑，__cwStorageMigrateReport 每次更新且为最新报告', () => {
  const ls = new FakeStorage({ userPersona: 'MANUAL' });
  const api = fakeWindow.__cwStorageMigrate;
  assert.equal(api.LEGACY_KEY_MAP.userPersona, 'cw_userPersona');

  const report = api.migrateLegacyKeys(ls);
  assert.equal(fakeWindow.__cwStorageMigrateReport, report);
  assert.equal(api.lastReport, report);
  assert.equal(ls.getItem('cw_userPersona'), 'MANUAL');
  assert.equal(ls.getItem('userPersona'), null);

  // 复跑幂等
  const again = api.migrateLegacyKeys(ls);
  assert.deepEqual(again.migrated, []);
  assert.equal(fakeWindow.__cwStorageMigrateReport, again);
});

test('无可用存储（残缺 storage 对象）时 migrateLegacyKeys 不抛，四键记 failed/kept', () => {
  const report = migrateLegacyKeys({});
  assert.equal(report.storageAvailable, false);
  assert.equal(report.failed.length, 4);
  assert.equal(report.kept.length, 4);
  assert.equal(report.summary.failed, 4);

  // 传 null 表示「使用默认 localStorage」，在无全局存储的环境同样不抛
  const viaDefault = migrateLegacyKeys(null);
  assert.ok(Array.isArray(viaDefault.migrated));
});
