/**
 * Agent 编排：变更集 + 操作执行 + 观察回灌
 * 模型只吐文本，所以这里负责"把文本变成事务，再把事务结果变回文本"。
 */
import { validateOp } from './ops.js';
import { executeOp } from './resources.js';

export class ChangeSet {
  constructor() {
    this.items = [];
    this.closed = false;
  }

  record(entry) {
    if (this.closed) return;
    this.items.push(entry);
  }

  get size() { return this.items.length; }
  get isEmpty() { return this.items.length === 0; }

  async rollback() {
    const undone = [];
    for (let i = this.items.length - 1; i >= 0; i -= 1) {
      const item = this.items[i];
      try {
        if (typeof item.undo === 'function') await item.undo();
        undone.push(item.label);
      } catch (err) {
        undone.push(item.label + '（回滚失败：' + (err.message || err) + '）');
      }
    }
    this.items = [];
    return undone;
  }

  summary() {
    return this.items.map((it) => ({ label: it.label, kind: it.kind, name: it.name, message: it.message }));
  }
}

/**
 * 执行一批操作，返回给模型看的观察文本。
 * 单条失败不中断整批——模型需要知道"哪条挂了、为什么"，才能自己改。
 */
function clipObservation(text, budgetTokens) {
  const chars = Math.max(1200, Math.min(12000, Number(budgetTokens || 2000) * 2));
  const raw = String(text || '');
  if (raw.length <= chars) return raw;
  let cut = raw.lastIndexOf('\n', chars);
  if (cut < chars / 2) cut = chars;
  return raw.slice(0, cut) + '\n…结果过长，已按单次读取预算 ' + Number(budgetTokens || 2000) + ' tokens 截断；需要后续内容就把范围缩小（read 用 _lines、search 换更具体的关键词）';
}

export async function executeOps(ops, { state, changes, onEvent }) {
  const lines = [];
  let lastAsk = null;
  const holder = (state && state.session) || state || {};
  holder.opCounts = holder.opCounts || {};
  const writtenThisTurn = new Set();
  const warnedThisTurn = new Set();

  for (const op of ops) {
    const label = op.action + ' ' + op.kind + (op.name ? ':' + op.name : '');
    const isWrite = op.action !== 'read' && op.action !== 'search';
    let fieldSig = '';
    try { fieldSig = JSON.stringify(op.fields || {}); } catch (_) { fieldSig = String((op.fields && op.fields.content) || ''); }
    const sig = [op.action, op.kind, op.name || '', fieldSig].join('|');
    if (isWrite && writtenThisTurn.has(sig)) {
      const skipped = '- ↺ ' + label + ' → 本轮已经写过同样的内容，跳过重复写入（要改内容就换 content）';
      lines.push(skipped);
      if (typeof onEvent === 'function') onEvent({ phase: 'skip', label, action: op.action, kind: op.kind, name: op.name, message: '重复写入已跳过' });
      continue;
    }
    const count = (holder.opCounts[sig] || 0) + 1;
    holder.opCounts[sig] = count;
    if ((count === 3 || count === 5 || count === 8) && !warnedThisTurn.has(sig)) {
      warnedThisTurn.add(sig);
      lines.push('- ⚠ ' + label + ' 已经连续第 ' + count + ' 次，确认是不是在原地打转；换个做法或先 read 看看现状');
      if (count >= 8) continue;
    }
    const invalid = validateOp(op);
    if (!invalid.ok) {
      lines.push('- ' + label + ' → 未执行：' + invalid.reason);
      if (typeof onEvent === 'function') onEvent({ phase: 'fail', label, action: op.action, kind: op.kind, name: op.name, message: invalid.reason });
      continue;
    }
    const startedAt = Date.now();
    if (typeof onEvent === 'function') onEvent({ phase: 'start', label, action: op.action, kind: op.kind, name: op.name });
    try {
      const result = await executeOp(op, state);
      if (op.kind === 'ask' && result && result.ask) lastAsk = result.ask;
      if (changes && result && typeof result.undo === 'function') {
        changes.record({ label, kind: op.kind, name: op.name, message: result.message || '', undo: result.undo });
      }
      if (isWrite) writtenThisTurn.add(sig);
      const budget = state && state.settings ? state.settings.readBudget : 2000;
      const msg = !isWrite && (op.action === 'read' || op.action === 'search')
        ? clipObservation(result.message || '', budget)
        : (result.message || '已写入');
      lines.push('- ' + label + ' → ' + (isWrite ? '✅ 已写入：' : '成功：') + msg);
      if (typeof onEvent === 'function') onEvent({ phase: 'ok', label, action: op.action, kind: op.kind, name: op.name, message: result.message || '', ms: Date.now() - startedAt });
    } catch (err) {
      const reason = err && err.message ? err.message : String(err);
      lines.push('- ' + label + ' → 失败：' + reason);
      if (typeof onEvent === 'function') onEvent({ phase: 'fail', label, action: op.action, kind: op.kind, name: op.name, message: reason, ms: Date.now() - startedAt });
    }
  }
  if (lastAsk) {
    return { lines, ask: lastAsk };
  }
  return { lines, ask: null };
}

/** 组装回灌文本：让下一轮知道自己上一轮做了什么 */
export function buildObservation(ops, resultLines) {
  const lines = Array.isArray(resultLines) ? resultLines : [];
  const failed = lines.filter((line) => /失败|未执行|版本冲突|语法没过|找不到/.test(line)).length;
  const written = lines.filter((line) => /✅\s*已写入/.test(line)).length;
  const read = lines.filter((line) => /成功：读取|成功：关键词/.test(line)).length;
  const head = '【执行结果】第 ' + ops.length + ' 个操作块 · 写入 ' + written + ' · 读取 ' + read + (failed ? ' · 失败 ' + failed : '');
  return head + '\n' + lines.join('\n') + '\n\n' +
    '按这个结果执行下一轮：①失败项先按报错修；②改过已有脚本/正则/长世界书条目时，必要时用 read 回读刚改的区间确认落盘；' +
    '③成功项不要重复写；④检查用户要求是否全部覆盖。仍有缺口就继续交操作块，全部达成后才单独输出「### 完成」。';
}

/** 判断模型是否宣告收工 */
export function isFinished(text) {
  const s = String(text || '');
  return /###\s*完成/.test(s) || /任务完成/.test(s) || /^\s*完成\s*$/m.test(s);
}
