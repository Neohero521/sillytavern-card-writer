import { _cwAutoContOn, _cwGenRoute, _cwPluginBridgeOn } from '../ai/bridge.js';
import { _cwGenCapDiag, _cwLsRead, _cwLsWrite, _cwOutputTokenPref } from '../ai/model.js';
import { S } from '../core/state.js';
import { showToast } from '../core/toast.js';
import { buildPrompt } from '../prompts/build.js';
import { _cwAutoRetryOn, _cwGenTimeoutSec } from '../render/preview.js';
import { _sendRefreshGenBox } from './prompt-modal.js';


// ★v326.9 嵌入式发送内容面板（桌面在聊天左侧；移动端为第一张左滑页）
export const _SEND_COLS = [
  { k: 'general', label: '通用提示词', hint: '所有情况都适用' },
  { k: 'writing', label: '写作内容', hint: '开场白/世界书/描述等' },
  { k: 'data', label: '发送数据', hint: '聊天/文件/图片/卡内容' },
  { k: 'domain', label: '专项规范', hint: 'MVU/脚本/正则/前端' }
];

export function _sendDoc() { try { return S._sendUIDoc || document; } catch (_e) { return document; } }

export function _sendEsc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function _sendPanelStyle() {
  const D = _sendDoc();
  // ★3.2.2（审计 D6）：_sendDoc() 在 S._sendUIDoc 缺失时回退到宿主 document，
  //   那份样式里有 4 条无前缀选择器（.send-content-panel / .ctx-actions*），
  //   注入父页面就会污染酒馆全局样式。面板只属于编辑器/预览 iframe，宿主文档直接跳过。
  if (!D || D === document) return;
  if (D.getElementById('cwSendStyle')) return;
  const st = D.createElement('style');
  st.id = 'cwSendStyle';
  st.textContent = [
    '.send-content-panel{display:flex;flex-direction:column;min-width:0;min-height:0;overflow:hidden;background:var(--surface);border-right:1px solid var(--hairline)}',
    '.send-content-panel .cw-send-panel{width:100%;height:100%;max-height:none;display:flex;flex-direction:column;background:var(--surface);border:0;border-radius:0;box-shadow:none;color:var(--ink);overflow:hidden}',
    '.cw-send-head{display:flex;align-items:flex-start;justify-content:space-between;gap:8px;padding:14px 14px 8px;border-bottom:1px solid var(--hairline)}',
    '.cw-send-head b{display:flex;align-items:center;gap:6px;font-size:14px;color:var(--ink);font-weight:650}',
    '.cw-send-head span{display:block;margin-top:3px;font-size:11px;line-height:1.45;color:var(--muted)}',
    '.cw-send-x{border:1px solid var(--hairline);background:var(--surface);color:var(--ink-soft);font-size:11px;cursor:pointer;padding:5px 8px;border-radius:8px;transition:background .18s,border-color .18s;white-space:nowrap}',
    '.cw-send-x:hover{background:var(--surface-soft);border-color:var(--line)}',
    '.cw-send-x:active{transform:scale(.9)}',
    '.cw-send-stats{display:flex;flex-wrap:wrap;gap:6px 12px;padding:8px 14px;font-size:10.5px;color:var(--muted);border-bottom:1px solid var(--hairline-soft,var(--hairline))}',
    '.cw-send-tabs{display:flex;flex-wrap:nowrap;align-items:center;flex:0 0 auto;gap:6px;padding:8px 12px;overflow-x:auto;overflow-y:hidden;overscroll-behavior-x:contain;border-bottom:1px solid var(--hairline);scrollbar-width:none}',
    '.cw-send-tab{flex:0 0 auto;display:inline-flex;align-items:center;justify-content:center;min-height:28px;height:auto;line-height:1;white-space:nowrap;border:1px solid var(--hairline);background:var(--surface);color:var(--ink-soft);font-size:12px;padding:6px 13px;border-radius:999px;cursor:pointer;transition:all .18s}',
    '.cw-send-tab.on{background:var(--accent-soft);border-color:var(--accent-border);color:var(--accent-deep);font-weight:600}',
    '.cw-send-cols{flex:1;min-height:0;display:block;padding:8px 12px 12px;overflow:auto;overscroll-behavior:contain}',
    '.cw-send-col{min-width:0;display:flex;flex-direction:column;gap:8px}',
    '.cw-send-cards{display:flex;flex-direction:column;gap:8px;min-width:0}',
    '.cw-send-cols>.cw-send-col{display:none}',
    '.cw-send-cols>.cw-send-col.active{display:flex}',
    '.cw-send-col-head{position:sticky;top:0;z-index:1;display:flex;align-items:center;justify-content:space-between;gap:6px;padding:6px 3px;background:var(--surface);font-size:12px;font-weight:700;color:var(--ink)}',
    '.cw-send-col-head em{font-style:normal;font-size:10px;font-weight:400;color:var(--muted)}',
    '.cw-send-card{display:flex;align-items:flex-start;gap:9px;padding:9px 10px;border:1px solid var(--hairline);border-radius:10px;background:var(--surface);cursor:pointer;transition:border-color .18s,background .18s,transform .18s;animation:cwSendCardIn .28s cubic-bezier(.16,1,.3,1) both}',
    '.cw-send-card:hover{border-color:var(--accent-border);background:var(--surface-soft)}',
    '.cw-send-card:active{transform:scale(.985)}',
    '.cw-send-card.on{border-color:var(--accent-border)}',
    '.cw-send-card.danger.off{border-color:var(--terra-border);background:var(--terra-soft)}',
    '.cw-send-card-main{flex:1;min-width:0}',
    '.cw-send-title{font-size:12px;font-weight:600;color:var(--ink);display:flex;align-items:center;gap:5px}',
    '.cw-send-desc{margin-top:3px;font-size:10.5px;line-height:1.5;color:var(--muted)}',
    '.cw-send-warn{margin-top:4px;font-size:10px;color:var(--terra-text);display:none}',
    '.cw-send-tok{flex:0 0 auto;font-size:9.5px;color:var(--muted);margin-top:3px;min-width:28px;text-align:right;font-variant-numeric:tabular-nums}',
    '.cw-send-card.danger.off .cw-send-warn{display:block}',
    '.cw-switch{position:relative;flex:0 0 auto;width:32px;height:18px;border-radius:999px;border:none;background:var(--surface-sink);cursor:pointer;transition:background .22s ease;margin-top:2px}',
    '.cw-switch.on{background:var(--sage)}',
    '.cw-switch .cw-knob{position:absolute;left:2px;top:2px;width:16px;height:16px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.35);transition:transform .28s cubic-bezier(.34,1.56,.64,1)}',
    '.cw-switch.on .cw-knob{transform:translateX(14px)}',
    '.cw-switch:active .cw-knob{width:19px}',
    '.cw-send-foot{display:flex;align-items:center;flex-wrap:wrap;gap:6px;padding:9px 12px 12px;border-top:1px solid var(--hairline);background:var(--surface)}',
    '.cw-preset{border:1px solid var(--hairline);background:var(--surface);color:var(--ink-soft);font-size:10.5px;padding:6px 9px;border-radius:999px;cursor:pointer;transition:all .18s}',
    '.cw-preset:hover{color:var(--ink);border-color:var(--line);background:var(--surface-soft)}',
    '.cw-preset.primary{background:var(--accent);border-color:transparent;color:#fff}',
    '.cw-send-done{margin-left:auto;border:none;background:var(--accent);color:#fff;font-size:11.5px;padding:7px 12px;border-radius:8px;cursor:pointer;transition:transform .16s,filter .2s}',
    '.cw-send-done:hover{filter:brightness(1.08)}',
    '.cw-send-done:active{transform:scale(.95)}',
    // ★3.1.14 生成设置折叠头
    '.cw-gen-head{display:flex;align-items:center;gap:6px;width:100%;border:none;background:transparent;padding:0 0 6px;cursor:pointer;text-align:left}',
    '.cw-gen-head-t{font-size:11.5px;font-weight:600;color:var(--ink-soft);white-space:nowrap}',
    '.cw-gen-head-s{flex:1;min-width:0;font-size:11px;color:var(--muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:right;margin-right:2px}',
    '.cw-gen-chev{flex:none;font-size:11px;color:var(--muted);transition:transform .22s ease}',
    '.cw-gen-box.is-collapsed .cw-gen-chev{transform:rotate(-90deg)}',
    '.cw-gen-box.is-collapsed .cw-gen-body{display:none}',
    // ★3.1.14 上下文快捷条：可滚 / 可拖的鼠标光标提示
    '.ctx-actions.is-scrollable{cursor:grab}',
    '.ctx-actions.is-dragging{cursor:grabbing}',
    '.ctx-actions.is-dragging *{pointer-events:none}',
    '.cw-send-expand-btn{display:none}',
    '@media(min-width:901px){body.cw-send-collapsed .cw-send-expand-btn{display:inline-flex}}',
    '.cw-gen-box{padding:9px 14px 4px;border-bottom:1px solid var(--hairline);background:var(--surface-soft)}',
    '.cw-gen-line{display:flex;align-items:center;gap:8px;min-height:26px}',
    '.cw-gen-label{font-size:11.5px;color:var(--ink-soft);flex:0 0 auto;min-width:76px}',
    '.cw-gen-sel{flex:1;min-width:0;font-size:11.5px;padding:4px 6px;border-radius:7px;border:1px solid var(--hairline);background:var(--surface);color:var(--ink)}',
    '.cw-gen-hint{font-size:10.5px;line-height:1.5;color:var(--muted);padding:2px 0 6px 84px;word-break:break-all}',
    '.cw-gen-hint.warn{color:var(--terra)}',
    '@keyframes cwSendCardIn{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}',
    '@media(max-width:900px),(pointer:coarse) and (max-height:600px){.send-content-panel{height:100%;max-height:100%;min-height:0;overflow:hidden}.send-content-panel .cw-send-panel{width:100%;height:100%;max-height:100%;min-height:0;display:flex;flex-direction:column;overflow:hidden}.cw-send-cols{flex:1 1 0;min-height:0;-webkit-overflow-scrolling:touch;overflow-y:auto;overscroll-behavior:contain;padding-bottom:max(18px,env(safe-area-inset-bottom))}.cw-send-cols>.cw-send-col.active{min-height:0}.cw-send-tabs{-webkit-overflow-scrolling:touch}}',
    // ★v3.1.26 PC 左栏：旧结构只有 .cw-send-cols 内部滚动，鼠标落在生成设置/提示词卡片上滚轮无效。
    //   PC 改为整个面板单一滚动容器：所有区块随面板滚动，分类 Tab 吸顶、底部操作条吸底，滚轮 anywhere 可用。
    '@media(min-width:901px){.send-content-panel .cw-send-panel{overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain}.send-content-panel .cw-send-cols{flex:0 0 auto;min-height:0;overflow:visible}.send-content-panel .cw-send-tabs{position:sticky;top:0;z-index:6;background:var(--surface);box-shadow:0 1px 0 var(--hairline)}.send-content-panel .cw-send-foot{position:sticky;bottom:0;z-index:6;background:var(--surface);box-shadow:0 -1px 0 var(--hairline)}.send-content-panel .cw-send-head{background:var(--surface)}}',
    // ★3.1.32（Andy PC 反馈纠正 3.1.28 做错对象）：要横滚的是顶部【通用提示词/写作内容/发送数据/专项规范】
    //   四个分类 tab（.cw-send-tabs），对标聊天区顶部 #ctxActions：PC 鼠标滚轮横向滚动 + 按住拖拽；
    //   3.1.28 误把分类面板里带开关的发送项卡片（.cw-send-cards）横排成 252px 卡片行，现恢复纵向堆叠。
    '@media(min-width:901px){.send-content-panel .cw-send-cards{display:flex;flex-direction:column;gap:8px;overflow:visible;padding:0}.send-content-panel .cw-send-tabs{flex:0 0 auto;align-items:center;height:auto;min-height:0;flex-wrap:nowrap;overflow-x:auto;overflow-y:hidden;-webkit-overflow-scrolling:touch;overscroll-behavior-x:contain}.send-content-panel .cw-send-tabs.is-scrollable{cursor:grab}.send-content-panel .cw-send-tabs.is-dragging{cursor:grabbing}.send-content-panel .cw-send-tabs.is-dragging *{pointer-events:none}}',
    '.cw-rx-mgr-btn{display:flex;align-items:center;gap:6px;width:100%;margin:2px 0 8px;padding:8px 10px;border:1px dashed var(--accent-border);background:var(--accent-soft);color:var(--accent-deep);font-size:11.5px;font-weight:600;border-radius:10px;cursor:pointer;transition:background .18s,border-color .18s}',
    '.cw-rx-mgr-btn:hover{border-style:solid;background:var(--accent-soft)}',
    '.cw-rx-modal .modal-content{max-width:780px;width:calc(100vw - 32px);max-height:88vh;display:flex;flex-direction:column}',
    '.cw-rx-modal .cw-rx-head{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;margin-bottom:6px}',
    '.cw-rx-modal .cw-rx-head h3{margin:0;font-size:15px;color:var(--accent-deep);display:flex;align-items:center;gap:7px}',
    '.cw-rx-modal .cw-rx-sub{font-size:11.5px;line-height:1.6;color:var(--muted);margin:0 0 10px}',
    '.cw-rx-list{flex:1;min-height:120px;overflow-y:auto;display:flex;flex-direction:column;gap:10px;padding-right:4px}',
    '.cw-rx-item{border:1px solid var(--hairline);border-radius:12px;padding:10px;background:var(--surface);display:flex;flex-direction:column;gap:8px}',
    '.cw-rx-item-head{display:flex;align-items:center;gap:8px}',
    '.cw-rx-item-head input[type=text]{flex:1;min-width:0;font-size:12.5px;padding:6px 9px;border:1px solid var(--line);border-radius:8px;background:var(--surface);color:var(--ink)}',
    '.cw-rx-item-head label{display:inline-flex;align-items:center;gap:4px;font-size:11px;color:var(--ink-soft);white-space:nowrap;cursor:pointer}',
    '.cw-rx-item-head .cw-rx-del{border:1px solid var(--terra-border);background:var(--terra-soft);color:var(--terra-text);font-size:11px;padding:5px 9px;border-radius:8px;cursor:pointer;white-space:nowrap}',
    '.cw-rx-field{display:flex;flex-direction:column;gap:3px}',
    '.cw-rx-field label{font-size:10.5px;font-weight:700;color:var(--muted)}',
    '.cw-rx-field textarea{width:100%;min-height:62px;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:11px;line-height:1.55;padding:7px 9px;border:1px solid var(--line);border-radius:8px;background:var(--surface-soft);color:var(--ink);resize:vertical;box-sizing:border-box}',
    '.cw-rx-item-tools{display:flex;gap:6px;flex-wrap:wrap}',
    '.cw-rx-mini{border:1px solid var(--hairline);background:var(--surface);color:var(--ink-soft);font-size:10.5px;padding:4px 9px;border-radius:7px;cursor:pointer}',
    '.cw-rx-mini:hover{border-color:var(--accent-border);color:var(--accent-deep)}',
    '.cw-rx-foot{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding-top:10px;margin-top:10px;border-top:1px solid var(--hairline)}',
    '.cw-rx-foot .cw-rx-spacer{flex:1}',
    '.cw-rx-switch-label{display:inline-flex;align-items:center;gap:6px;font-size:11.5px;font-weight:600;color:var(--ink-soft);white-space:nowrap;cursor:pointer;user-select:none}',
    '.cw-rx-switch-label .cw-switch{margin-top:0}',
    '.cw-rx-empty{padding:22px 10px;text-align:center;color:var(--muted);font-size:12px;border:1px dashed var(--hairline);border-radius:12px}',
    '@media(prefers-reduced-motion:reduce){.cw-send-card,.cw-switch,.cw-switch .cw-knob{transition:none!important;animation:none!important}}'
  ].join('');
  (D.head || D.documentElement).appendChild(st);
}


// ★v310 生成设置块：单次输出上限 + 插件注入桥（两处都在"发送内容"面板顶部，改了立即生效）
export function _sendGenBoxHtml() {
  const opts = [
    ['follow', '跟随预设（默认，与 329.59 一致）'],
    ['parity', '抬保底 32768/65536'],
    ['inf', '不设上限（请求里删掉 max_tokens）'],
    ['auto', '自动（不低于 8192）'],
    ['8192', '8192（手动）'],
    ['16384', '16384（手动）'],
    ['32768', '32768（手动）'],
    ['64000', '64000（手动）']
  ];
  const cur = _cwOutputTokenPref();
  const _open = _cwGenBoxOpen();
  // ★3.1.14：整块「生成设置」可折叠（默认折叠，省左侧栏空间）。折叠时标题行仍显示当前档位摘要，
  //   需要改上限/通道时点一下展开。
  return '<div class="cw-gen-box' + (_open ? '' : ' is-collapsed') + '" id="cwGenBox">' +
    '<button type="button" class="cw-gen-head" id="cwGenBoxToggle" aria-expanded="' + (_open ? 'true' : 'false') + '" aria-controls="cwGenBody">' +
      '<span class="cw-gen-head-t">⚙ 生成设置</span>' +
      '<span class="cw-gen-head-s" id="cwGenBoxSum">' + _cwGenBoxSummary() + '</span>' +
      '<span class="cw-gen-chev" aria-hidden="true">▾</span>' +
    '</button>' +
    '<div class="cw-gen-body" id="cwGenBody">' +
    '<div class="cw-gen-line">' +
      '<span class="cw-gen-label">单次输出上限</span>' +
      '<select id="cwOutTokensSel" class="cw-gen-sel" aria-label="单次输出上限">' +
        opts.map(function(o) { return '<option value="' + o[0] + '"' + (o[0] === cur ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') +
      '</select>' +
    '</div>' +
    '<div class="cw-gen-hint" id="cwOutTokensHint">—</div>' +
    '<div class="cw-gen-hint" id="cwWireHint">—</div>' +
    '<div class="cw-gen-hint cw-gen-reset-row" id="cwCapResetRow" style="display:none">' +
      '<button class="cw-preset" id="cwCapResetBtn" type="button">重置实测上限</button>' +
      '<span id="cwCapResetWhat" style="margin-left:6px"></span>' +
    '</div>' +
    '<div class="cw-gen-line">' +
      '<span class="cw-gen-label">生成通道</span>' +
      '<select id="cwGenRouteSel" class="cw-gen-sel" aria-label="生成通道">' +
        '<option value="direct"' + (_cwGenRoute() === 'direct' ? ' selected' : '') + '>直连（默认，不带聊天上下文）</option>' +
        '<option value="native"' + (_cwGenRoute() === 'native' ? ' selected' : '') + '>酒馆原生管线（插件钩子全生效）</option>' +
      '</select>' +
    '</div>' +
    '<div class="cw-gen-hint" id="cwGenRouteHint">—</div>' +
    '<div class="cw-gen-line">' +
      '<span class="cw-gen-label">生成超时</span>' +
      '<select id="cwGenTimeoutSel" class="cw-gen-sel" aria-label="生成超时时间（秒）">' +
        [120, 300, 600, 900, 1800, 3600].map(function(s) { return '<option value="' + s + '"' + (s === _cwGenTimeoutSec() ? ' selected' : '') + '>' + (s / 60) + ' 分钟</option>'; }).join('') +
      '</select>' +
    '</div>' +
    '<div class="cw-gen-hint" id="cwGenTimeoutHint">—</div>' +
    '<div class="cw-gen-line">' +
      '<span class="cw-gen-label">插件注入</span>' +
      '<button class="cw-switch ' + (_cwPluginBridgeOn() ? 'on' : '') + '" id="cwPlugBridgeBtn" role="switch" aria-checked="' + (_cwPluginBridgeOn() ? 'true' : 'false') + '" aria-label="插件注入"><span class="cw-knob"></span></button>' +
    '</div>' +
    '<div class="cw-gen-hint" id="cwPlugHint">—</div>' +
    '<div class="cw-gen-line">' +
      '<span class="cw-gen-label">自动续写</span>' +
      '<button class="cw-switch ' + (_cwAutoContOn() ? 'on' : '') + '" id="cwAutoContBtn" role="switch" aria-checked="' + (_cwAutoContOn() ? 'true' : 'false') + '" aria-label="自动续写"><span class="cw-knob"></span></button>' +
    '</div>' +
    '<div class="cw-gen-hint" id="cwAutoContHint">—</div>' +
    '<div class="cw-gen-line">' +
      '<span class="cw-gen-label">出错自动重试</span>' +
      '<button class="cw-switch ' + (_cwAutoRetryOn() ? 'on' : '') + '" id="cwAutoRetryBtn" role="switch" aria-checked="' + (_cwAutoRetryOn() ? 'true' : 'false') + '" aria-label="出错自动重试"><span class="cw-knob"></span></button>' +
    '</div>' +
    '<div class="cw-gen-hint" id="cwAutoRetryHint">—</div>' +
    '<div class="cw-gen-line">' +
      '<span class="cw-gen-label">提示词</span>' +
      '<button class="cw-preset" id="cwPromptViewBtn" type="button" title="查看这一轮实际发给 AI 的完整提示词，可直接改">查看 / 编辑本轮提示词</button>' +
    '</div>' +
    '<div class="cw-gen-hint" id="cwPromptOvHint">—</div>' +
    '</div>' +
  '</div>';
}


// ★3.1.14：生成设置折叠状态（默认折叠）
export function _cwGenBoxOpen() {
  try { return _cwLsRead('szxq_genbox_open', '0') === '1'; } catch (_e) { return false; }
}

export function _cwGenBoxSummary() {
  try {
    const pref = _cwOutputTokenPref();
    const names = { follow: '跟随预设', parity: '保底 32768', inf: '不设上限', auto: '自动 ≥8192' };
    const label = names[pref] || ('手动 ' + pref);
    const d = _cwGenCapDiag();
    const eff = d && d.effective ? String(d.effective) : '';
    return label + (eff ? ' · ' + eff + ' tokens' : '');
  } catch (_e) { return '跟随预设'; }
}

export function _cwGenBoxApply(open) {
  try {
    const D = _sendDoc();
    const box = D.getElementById('cwGenBox');
    const btn = D.getElementById('cwGenBoxToggle');
    if (box) box.classList.toggle('is-collapsed', !open);
    if (btn) btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    const sum = D.getElementById('cwGenBoxSum');
    if (sum) sum.textContent = _cwGenBoxSummary();
  } catch (_e) {}
}


// ★3.1.17 提示词查看/编辑：把「这一轮实际发给 AI 的完整提示词」摊开给用户改
//   只影响下一次发送（发送后自动失效），不动任何卡片数据，避免和自动续写/Agent 步骤抢提示词。
export const CW_PROMPT_OV_KEY = 'szxq_prompt_override_v1';

export function _cwPromptOverrideGet() {
  try { return String(_cwLsRead(CW_PROMPT_OV_KEY, '') || ''); } catch (_e) { return ''; }
}

export function _cwPromptOverrideSet(txt) {
  try {
    const v = String(txt == null ? '' : txt);
    if (!v.trim()) { _cwLsWrite(CW_PROMPT_OV_KEY, ''); return ''; }
    _cwLsWrite(CW_PROMPT_OV_KEY, v);
    return v;
  } catch (_e) { return ''; }
}

export function _cwPromptOverrideTake() {
  try {
    const v = _cwPromptOverrideGet();
    if (v) _cwLsWrite(CW_PROMPT_OV_KEY, '');
    return v;
  } catch (_e) { return ''; }
}

export function _cwPromptSnapshot() {
  try {
    const last = window.__cwLastPrompt;
    if (last && String(last).trim()) return String(last);
  } catch (_e) {}
  try {
    if (typeof buildPrompt !== 'function') return '';
    const msgs = (typeof getCurrentMessages === 'function') ? getCurrentMessages() : [];
    return buildPrompt(S.cardData, false, msgs);
  } catch (_e) { return ''; }
}

export function _cwShowPromptModal() {
  const D = _sendDoc();
  const old = D.getElementById('cwPromptModal');
  if (old && old.parentNode) old.parentNode.removeChild(old);
  const shot = _cwPromptSnapshot();
  const ov = _cwPromptOverrideGet();
  const mask = D.createElement('div');
  mask.id = 'cwPromptModal';
  mask.style.cssText = 'position:fixed;inset:0;z-index:100030;background:rgba(27,27,28,.55);display:flex;align-items:center;justify-content:center;padding:18px';
  const card = D.createElement('div');
  card.style.cssText = 'width:100%;max-width:860px;max-height:86vh;display:flex;flex-direction:column;background:var(--surface);border-radius:14px;box-shadow:0 18px 50px rgba(0,0,0,.28);overflow:hidden';
  // ★v3.1.25 移动端：遮罩留白收窄、卡片用 94dvh，保证头部/底部按钮可见且正文区可滚
  try {
    if (D.defaultView && D.defaultView.matchMedia('(max-width:900px),(pointer:coarse) and (max-height:600px)').matches) {
      mask.style.padding = '10px';
      card.style.maxHeight = '94dvh';
    }
  } catch (_pmMqErr) {}
  const head = D.createElement('div');
  head.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:10px;padding:12px 16px;border-bottom:1px solid var(--line-soft)';
  head.innerHTML = '<div style="font-weight:600;color:var(--accent-deep)">本轮实际发送的提示词</div>' +
    '<div style="font-size:.74em;color:var(--muted)">' + (shot ? shot.length + ' 字' : '还没有发送记录') + ' · 改完只影响下一次发送</div>';
  const body = D.createElement('div');
  body.style.cssText = 'flex:1;min-height:0;padding:12px 16px;overflow:auto';
  const ta = D.createElement('textarea');
  ta.style.cssText = 'width:100%;height:100%;min-height:320px;box-sizing:border-box;font:12.5px/1.6 ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--ink);background:var(--surface-soft);border:1px solid var(--line);border-radius:10px;padding:10px 12px;resize:vertical';
  try {
    if (D.defaultView && D.defaultView.matchMedia('(max-width:900px),(pointer:coarse) and (max-height:600px)').matches) {
      ta.style.minHeight = '56vh';
    }
  } catch (_taMqErr) {}
  ta.value = ov || shot || '';
  ta.placeholder = '这里显示这一轮真正发给 AI 的完整提示词；没有记录时先发一句话再回来查看。';
  body.appendChild(ta);
  const foot = D.createElement('div');
  foot.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 16px;border-top:1px solid var(--line-soft)';
  foot.innerHTML = '<div id="cwPromptModalMsg" style="font-size:.76em;color:var(--muted)">' +
      (ov ? '已有自定义提示词，发送后自动失效' : '不修改就直接关闭') + '</div>' +
    '<div style="display:flex;gap:8px">' +
      '<button class="btn btn-ghost" id="cwPromptClearBtn" type="button">清除覆盖</button>' +
      '<button class="btn btn-ghost" id="cwPromptCancelBtn" type="button">关闭</button>' +
      '<button class="btn btn-primary" id="cwPromptSaveBtn" type="button">保存覆盖</button>' +
    '</div>';
  card.appendChild(head); card.appendChild(body); card.appendChild(foot);
  mask.appendChild(card);
  D.body.appendChild(mask);
  const close = function() { try { if (mask.parentNode) mask.parentNode.removeChild(mask); } catch (_e) {} };
  mask.addEventListener('click', function(e) { if (e.target === mask) close(); });
  D.getElementById('cwPromptCancelBtn').addEventListener('click', close);
  D.getElementById('cwPromptClearBtn').addEventListener('click', function() {
    _cwPromptOverrideSet('');
    try { showToast('已清除自定义提示词', 'info', 2200); } catch (_e) {}
    _sendRefreshGenBox();
    close();
  });
  D.getElementById('cwPromptSaveBtn').addEventListener('click', function() {
    const v = String(ta.value || '');
    if (!v.trim()) { try { showToast('提示词不能为空', 'warning'); } catch (_e) {} return; }
    _cwPromptOverrideSet(v);
    try { showToast('已保存：下一次发送使用这段提示词（发送后自动失效）', 'success', 2800); } catch (_e) {}
    _sendRefreshGenBox();
    close();
  });
}

