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
global.confirm = () => true;

const { createShell } = await import('../src/ui/shell329.js');

let sent = 0;
const shell = createShell({
  version: '329.59',
  settings: { maxSteps: 8, budget: 6000, stream: true, autoFix: true, compactChars: 24000, fontScale: 1, theme: 'auto', deepThink: true },
  onSend: () => { sent += 1; },
  onSettingsChange: () => {},
  onClose: () => {},
  onListSessions: async () => ({
    sessions: [
      { id: 'a', name: '雾港守夜人', updatedAt: Date.now(), history: [{ role: 'user', content: 'x' }] },
      { id: 'b', name: '赛博酒馆', updatedAt: Date.now() - 1000, history: [] },
    ],
    currentId: 'a',
  }),
  onLoadSession: () => {},
  onDeleteSession: async () => {},
  onExport: () => {},
});
shell.mount();
shell.open(true);
await new Promise((r) => setTimeout(r, 20));

const panel = document.querySelector('#cw-panel');
if (!panel || panel.hidden) throw new Error('面板没有打开');
if (!panel.classList.contains('app')) throw new Error('面板没有使用 329.59 的 .app 外壳');
if (panel.querySelector('#closeBtn') || panel.querySelector('#cw-close') || panel.querySelector('.cw-hbtn-close')) throw new Error('不应存在右上角关闭按钮');
if (!panel.querySelector('.topbar.topbar--main')) throw new Error('缺少 329.59 顶栏');
if (!panel.querySelector('.chat-panel .chat-messages')) throw new Error('缺少原版 chat-panel/chat-messages');
if (!panel.querySelector('.send-content-panel') || !panel.querySelector('.preview-panel')) throw new Error('缺少原版三栏');
if (!panel.querySelector('.composer .chat-input')) throw new Error('缺少原版 composer');
if (panel.querySelector('.pv-empty-banner') || panel.querySelector('[data-peb="card"]')) throw new Error('不应再有「开始写角色卡」空卡欢迎界面');

// 悬浮图标：原版 64px 圆角头像 + 长按快捷菜单，且使用内嵌图避免移动端断网消失
const float = document.querySelector('#cw-float');
if (!float || !float.querySelector('.szxq-fi-anim img') || !float.querySelector('.szxq-fi-ring')) throw new Error('悬浮图标没有按 329.59 挂载');
if (!float.querySelector('img').src.startsWith('data:image/webp;base64,')) throw new Error('悬浮图标没有使用内嵌原版头像');
if (!document.querySelector('#cw-float-menu .szxq-qm-items [data-action="icon"]')) throw new Error('悬浮快捷菜单缺少上传图标');
const cssText = (await import('node:fs')).readFileSync(new URL('../style.css', import.meta.url), 'utf8');
if (!/\.szxq-sl-page\{[^}]*z-index:2147483500/.test(cssText)) throw new Error('存档列表必须压在其他界面上');
if (!/#cw-float\{[^}]*z-index:2147483647/.test(cssText)) throw new Error('悬浮图标必须始终在界面之上');
if (!/#cw-float\{[^}]*pointer-events:auto/.test(cssText)) throw new Error('悬浮图标必须可点击');



// 存档列表：原版全屏页 + 原版卡片
document.querySelector('#cw-float-menu [data-action="list"]').click();
await new Promise((r) => setTimeout(r, 30));
const slPage = document.querySelector('#cw-sl-page');
if (!slPage || slPage.hidden) throw new Error('存档页没有显示');
if (slPage.querySelector('.szxq-sl-head')) throw new Error('存档页不应再有自建标题栏');
if (!slPage.querySelector('.szxq-sl-list')) throw new Error('存档列表没有按 329.59 结构渲染');
slPage.click();
if (slPage.hidden) throw new Error('点列表空白不应退回二级界面');

// 新卡不再有欢迎页
shell.renderChat([], []);
if (document.querySelector('#cw-log').innerHTML) throw new Error('空卡不应再渲染「开始一张新的角色卡」欢迎界面');

// 真实 DOM 渲染
shell.renderChat([{ role: 'user', content: '写个白娅' }, { role: 'assistant', content: '开场白写好了', reasoning: '先确定语气', time: Date.now() }], []);
const logEl = document.querySelector('#cw-log');
if (!logEl.querySelector('.chat-msg.user .bubble') || !logEl.querySelector('.chat-msg.assistant .bubble')) throw new Error('消息没有按原版 .chat-msg 渲染');
if (!logEl.querySelector('.dsh-think-row')) throw new Error('思考行没有渲染');

shell.renderPreview({ draft: { name: '白娅', description: '酒馆老板娘', tags: ['赛博'] }, resources: {}, scripts: [] });
if (!document.querySelector('#cw-preview .pv-section')) throw new Error('预览没有按 .pv-section 渲染');

shell.renderInspector({ sections: [{ id: 'draft', title: '角色卡草稿', desc: 'x', enabled: true, chars: 10 }], promptText: 'prompt', budget: 6000 });
if (!document.querySelector('#cw-inspector .cw-send-card')) throw new Error('发送内容没有按原版面板渲染');

// token 仪表
shell.setTokens(12345, 6000);
const chip = document.querySelector('#cw-ctx-chip');
if (!chip || !chip.textContent.includes('%')) throw new Error('上下文仪表没有更新');

// 发送
const input = document.querySelector('#cw-input');
input.value = '继续补世界书';
document.querySelector('[data-act="send"]').click();
if (sent !== 1) throw new Error('发送回调没有触发');
if (input.value) throw new Error('发送后输入框没有清空');

// 移动端三页切换类
shell.setPhase('思考中 · 第 4 轮', 'think');
if (!document.querySelector('#cw-phase').textContent.includes('%')) throw new Error('阶段没有按 329.59 显示百分比');

const order = ['世界名称','世界观描述','性格总结','场景','世界书条目状态','开场白','对话示例','身份定位（自动提取）','多开局机制（开场白1/2/3以此类推）','创作者备注','MVU变量系统','前端界面'];
const pvText = document.querySelector('#cw-preview').textContent;
let cursor = -1;
for (const t of order) {
  const idx = pvText.indexOf(t);
  if (idx < 0 || idx < cursor) throw new Error('预览区块顺序未对齐 329.59: ' + t);
  cursor = idx;
}
if (document.querySelector('#cw-preview .pv-hero')) throw new Error('预览仍在渲染原版没有的 pv-hero');
if (!document.querySelector('.topbar h1').textContent.includes('v329.59')) throw new Error('顶栏版本没有对齐 329.59');
if (!document.querySelector('#cw-preview .pv-section h3 svg')) throw new Error('预览字段图标没有渲染成 SVG');
if (/globe|scroll|sparkle|target|film|chat|edit/.test(document.querySelector('#cw-preview .pv-section h3').textContent)) throw new Error('预览图标回落成了字面文字');

console.log('UI 烟测通过：329 顶栏 / 三栏 / composer / 存档页 / 消息 / 预览 / 发送面板 / 发送');
