import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body></body></html>', { pretendToBeVisual: true, url: 'http://localhost/' });
global.window = dom.window;
global.document = dom.window.document;
global.localStorage = dom.window.localStorage;
global.requestAnimationFrame = (fn) => setTimeout(fn, 0);
global.cancelAnimationFrame = (id) => clearTimeout(id);
global.getComputedStyle = dom.window.getComputedStyle;
global.CSS = dom.window.CSS || { escape: (s) => s };
global.Blob = dom.window.Blob;
global.URL.createObjectURL = () => 'blob:x';
global.URL.revokeObjectURL = () => {};

const { createShell } = await import('../src/ui/shell.js');

let sent = 0;
const shell = createShell({
  version: '2.17.0',
  settings: { maxSteps: 8, budget: 6000, stream: true, autoFix: true, compactChars: 24000, fontScale: 1.1 },
  onSend: () => { sent += 1; },
  onSettingsChange: () => {},
  onNewCard: () => {},
  onClose: () => {},
});
shell.mount();
shell.open();
await new Promise((r) => setTimeout(r, 20));

const panel = document.querySelector('#cw-panel');
if (!panel || panel.hidden) throw new Error('面板没有打开');

// 字号变量生效
const root = document.querySelector('.cw-root');
if (root.style.getPropertyValue('--cw-fs').trim() !== '1.1') throw new Error('字号变量没生效');

// v2.17.1：右上角不再有关闭按钮；存档列表是面板内一级页，不是浮层
if (panel.querySelector('.cw-hbtn-close')) throw new Error('右上角关闭按钮还在');
const slPage = document.querySelector('#cw-sl-page');
if (!slPage || slPage.parentElement !== panel.querySelector('.cw-body')) throw new Error('存档页没有放进 panel body');
document.querySelector('.cw-hbtn-slots').click();
await new Promise((r) => setTimeout(r, 20));
if (panel.querySelector('.cw-body').dataset.tab !== 'slots') throw new Error('存档页签没有切到 slots');
if (slPage.hidden) throw new Error('存档页没有显示');
// 空对话不再出现“开始一张新的角色卡”首屏
document.querySelector('.cw-tabs .cw-tab[data-tab="chat"]').click();
shell.renderChat([]);
const logEmpty = document.querySelector('#cw-log');
if (/开始一张新的角色卡/.test(logEmpty.textContent)) throw new Error('欢迎首屏还在');
if (!logEmpty.querySelector('.cw-empty-plain')) throw new Error('空状态没渲染');

// token 芯片
shell.setTokens(12345, 6000);
const chip = document.querySelector('#cw-ctx-chip');
if (!chip || chip.hidden || !chip.textContent.includes('12.3kT')) throw new Error('token 芯片异常：' + (chip && chip.textContent));

// 对话 + 轨迹 + 门禁
shell.renderChat([
  { role: 'user', content: '写个白娅' },
  { role: 'assistant', content: '开场白写好了', time: Date.now() },
  { role: 'ask', content: '要什么基调？', ask: { options: ['冷硬', '温柔'] } },
], [{ step: 1, phase: 'done', ops: [], verdict: { pass: false, step: '写开场白', missing: ['first_mes 没有变化'] } }]);

const log = document.querySelector('#cw-log');
if (!log.textContent.includes('开场白写好了')) throw new Error('消息没渲染');
const verdict = document.querySelector('.cw-trace-verdict');
if (!verdict || !verdict.textContent.includes('门禁未过')) throw new Error('门禁结果没显示');
if (!verdict.textContent.includes('first_mes 没有变化')) throw new Error('门禁失败项没显示');

// 宽读按钮
const msg = document.querySelector('.cw-msg-ai');
msg.classList.add('cw-actions-open');
const wideBtn = msg.querySelector('[data-msg-act="wide"]');
if (!wideBtn) throw new Error('缺少宽读按钮');
wideBtn.click();
if (!msg.classList.contains('cw-wide')) throw new Error('宽读没生效');

// 设置面板
document.querySelector('[data-act="settings"]').click();
const settingsPanel = document.querySelector('#cw-settings-drawer');
if (!settingsPanel || settingsPanel.hidden) throw new Error('设置面板没打开');
const fontInput = settingsPanel.querySelector('[data-set="fontScale"]');
if (!fontInput || fontInput.value !== '1.1') throw new Error('字号设置没回显');

// 发送
const ta = document.querySelector('#cw-input');
ta.value = '写一张卡';
document.querySelector('[data-act="send"]').click();
if (sent !== 1) throw new Error('发送没有触发');

console.log('UI 烟测通过：面板 / 字号 / 存档一级页 / 空状态 / token / 消息 / 门禁 / 宽读 / 设置 / 发送');
