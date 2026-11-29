/**
 * 状态层
 * - 轻量配置写进酒馆 extension_settings.cardWriter（随酒馆设置一起保存）
 * - 重会话（对话历史 / 草稿 / 变更记录）写进 IndexedDB，避免撑爆 localStorage 配额
 */
import { getCtx, saveSettings } from './st.js';

const DB_NAME = 'card_writer_v2';
const DB_VERSION = 1;
const STORE = 'sessions';

export const DEFAULT_SETTINGS = {
  enabled: {},              // 提示词段落开关 id -> bool
  maxSteps: 8,              // Agent 循环上限
  autoApply: true,          // 生成后直接落盘；关闭则只出变更集
  historyLimit: 6,          // 回灌给模型的最近消息条数
  bookName: '',             // 目标世界书名，空则按卡名自动建
  stream: true,             // 走连接配置的流式生成（不可用时自动退回整段）
  scriptScope: 'character', // 脚本写进酒馆助手哪个范围：character | preset | global
  regexScope: 'character',  // 正则写进哪里：character（卡内，默认）| global（全局正则）
  panel: { width: 0, height: 0 },
  float: { x: null, y: null },
  floatDock: null,
  floatIcon: '',
  floatSize: 64,
  floatHidden: false,
  theme: 'auto',
  deepThink: true,
  refPriority: false,
};

let dbPromise = null;

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB 打不开'));
  }).catch((err) => { dbPromise = null; throw err; });
  return dbPromise;
}

export async function putSession(session) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(session);
    tx.oncomplete = () => resolve(session);
    tx.onerror = () => reject(tx.error);
  });
}

export async function getSession(id) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const req = tx.objectStore(STORE).get(id);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

export async function listSessions() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const req = tx.objectStore(STORE).getAll();
    req.onsuccess = () => {
      const all = (req.result || []).slice();
      all.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      resolve(all);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function removeSession(id) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(id);
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
  });
}

export function loadSettings() {
  const ctx = getCtx();
  const raw = (ctx && ctx.extensionSettings && ctx.extensionSettings.cardWriter) || {};
  const merged = Object.assign({}, DEFAULT_SETTINGS, raw);
  merged.panel = Object.assign({}, DEFAULT_SETTINGS.panel, raw.panel || {});
  merged.float = Object.assign({}, DEFAULT_SETTINGS.float, raw.float || {});
  merged.enabled = Object.assign({}, raw.enabled || {});
  return merged;
}

export function persistSettings(settings) {
  const ctx = getCtx();
  if (!ctx) return false;
  if (!ctx.extensionSettings) ctx.extensionSettings = {};
  ctx.extensionSettings.cardWriter = settings;
  saveSettings();
  return true;
}

export function emptyDraft() {
  return {
    name: '',
    description: '',
    personality: '',
    scenario: '',
    first_mes: '',
    mes_example: '',
    creator_notes: '',
    system_prompt: '',
    post_history_instructions: '',
    tags: [],
    alternate_greetings: [],
    character_book: null,
    extensions: {},
  };
}

export function emptySession(id, name) {
  return {
    id: id || ('slot-' + Date.now().toString(36)),
    name: name || '未命名草稿',
    updatedAt: Date.now(),
    history: [],
    draft: emptyDraft(),
    avatar: '',
    scripts: [],
    regexes: [],
    vars: {},
    versions: {},
    plan: [],
    todos: [],
    floors: [],
    trace: [],
    mvu: null,
    messageSnapshots: {},
  };
}
