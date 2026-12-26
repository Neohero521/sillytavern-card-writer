



  // ===== Iframe 样式表（已从 createModalIframe 中抽出，便于维护和复用）=====
  export const IFRAME_CSS = `
*{margin:0;padding:0;box-sizing:border-box}
html,body{height:100%;width:100%;overflow:hidden}
:root{
  /* 设计语言对齐 deepseek-harness（design-platform.css）：neutral-bluish 灰蓝底 + DeepSeek 蓝主色 + harness 状态色 */
  --bg:#f5f6f7;            /* 主背景：bluish-60 */
  --surface:#ffffff;       /* 卡面：bluish-00 */
  --surface-soft:#f1f3f5;  /* 次级面：bluish-75 */
  --surface-sink:#e9ecf2;  /* 下沉面：bluish-150 */
  --ink:#1b1b1c;           /* 主文字：bluish-900 */
  --ink-soft:#43454a;      /* 次文字：bluish-750 */
  --muted:#979da6;         /* 弱文字：bluish-500 */
  --accent:#4176e6;        /* 主色：deepseek-500 */
  --accent-deep:#2f4c8f;   /* 主色深：deepseek-700 */
  --accent-soft:rgba(65,118,230,.08);   /* 主色浅 */
  --accent-soft-strong:rgba(65,118,230,.12);
  --accent-border:rgba(65,118,230,.22);
  --accent-border-strong:rgba(65,118,230,.55);
  --accent-text:#4176e6;
  --sage:#22c54e;          /* 成功：green-500 */
  --sage-soft:rgba(34,197,78,.08);
  --sage-soft-strong:rgba(34,197,78,.16);
  --sage-border:rgba(34,197,78,.20);
  --sage-border-strong:rgba(34,197,78,.40);
  --sage-text:#16803a;
  --amber:#f59e0b;         /* 提醒：amber-500 */
  --amber-soft:rgba(245,158,11,.09);
  --amber-soft-strong:rgba(245,158,11,.16);
  --amber-border:rgba(245,158,11,.22);
  --amber-border-strong:rgba(245,158,11,.45);
  --amber-text:#dd8629;
  --terra:#ef4444;         /* 危险：red-500 */
  --terra-soft:rgba(239,68,68,.08);
  --terra-soft-strong:rgba(239,68,68,.14);
  --terra-border:rgba(239,68,68,.22);
  --terra-border-strong:rgba(239,68,68,.45);
  --terra-text:#dc2626;
  --line:rgba(27,27,28,.10);          /* 描边：bluish-900 @10% */
  --line-soft:rgba(27,27,28,.06);     /* 弱描边 */
  --radius:10px;           /* 圆角基线（harness 紧凑圆角）*/
  --radius-sm:6px;
  --radius-lg:14px;
  --shadow-soft:0 6px 20px rgba(27,27,28,.06);
  --shadow-card:0 12px 30px rgba(27,27,28,.08);
  --shadow-float:0 20px 60px rgba(27,27,28,.12);
  --font:'Segoe UI',system-ui,-apple-system,BlinkMacSystemFont,'Helvetica Neue','PingFang SC','Microsoft YaHei UI','Hiragino Sans GB',sans-serif;
  --font-mono:'Sarasa Mono SC','Cascadia Code','JetBrains Mono','Consolas',Menlo,monospace;
  --app-font-scale: 1;   /* 全局字体缩放（0.85~1.20），由JS按钮调整 */
  /* 滚动条 */
  --scrollbar-thumb:rgba(151,157,166,.4);
  --scrollbar-track:transparent;
  /* 链接色（走变量，便于主题化）*/
  --link:#4176e6;
  /* 权重可视化等级色（7 级 × {main/bg/border}，供 WEIGHT_LEVELS / _inferWeightLevel 引用，避免 JS 内联 hex）*/
  --w-level-max:      #c98b7a;  --w-level-max-bg:      rgba(201,139,122,.13);  --w-level-max-border:      rgba(201,139,122,.31);
  --w-level-max2:     #c98b7a;  --w-level-max2-bg:     rgba(201,139,122,.13);  --w-level-max2-border:     rgba(201,139,122,.31);
  --w-level-high:     #f59e0b;  --w-level-high-bg:     rgba(245,158,11,.13);   --w-level-high-border:     rgba(245,158,11,.31);
  --w-level-mid:      #16803a;  --w-level-mid-bg:      rgba(34,197,78,.13);    --w-level-mid-border:      rgba(34,197,78,.31);
  --w-level-midlow:   #979da6;  --w-level-midlow-bg:   rgba(151,157,166,.13);  --w-level-midlow-border:   rgba(151,157,166,.31);
  --w-level-low:      #979da6;  --w-level-low-bg:      rgba(151,157,166,.13);  --w-level-low-border:      rgba(151,157,166,.31);
  --w-level-min:      #b3aa98;  --w-level-min-bg:      rgba(179,170,152,.13);  --w-level-min-border:      rgba(179,170,152,.31);
}
/* ============ 暗黑主题：跟随系统（未显式选择时）或 html[data-theme="dark"] ============ */
:root[data-theme="dark"]{
  --bg:#151517;
  --surface:#1b1b1c;
  --surface-soft:#232324;
  --surface-sink:#2c2c2e;
  --ink:#e9ecf2;
  --ink-soft:#adb2b8;
  --muted:#979da6;
  --accent:#7aaaff;
  --accent-deep:#5686fe;
  --accent-soft:rgba(122,170,255,.16);
  --accent-soft-strong:rgba(122,170,255,.24);
  --accent-border:rgba(122,170,255,.32);
  --accent-border-strong:rgba(122,170,255,.6);
  --accent-text:#7aaaff;
  --sage:#4ed17e;
  --sage-soft:rgba(78,209,126,.12);
  --sage-soft-strong:rgba(78,209,126,.2);
  --sage-border:rgba(78,209,126,.26);
  --sage-border-strong:rgba(78,209,126,.45);
  --sage-text:#4ed17e;
  --amber:#f59e0b;
  --amber-soft:rgba(245,158,11,.12);
  --amber-soft-strong:rgba(245,158,11,.2);
  --amber-border:rgba(245,158,11,.28);
  --amber-border-strong:rgba(245,158,11,.5);
  --amber-text:#f59e0b;
  --terra:#f25a5a;
  --terra-soft:rgba(242,90,90,.12);
  --terra-soft-strong:rgba(242,90,90,.2);
  --terra-border:rgba(242,90,90,.28);
  --terra-border-strong:rgba(242,90,90,.5);
  --terra-text:#f25a5a;
  --line:rgba(255,255,255,.10);
  --line-soft:rgba(255,255,255,.06);
  --shadow-soft:0 6px 20px rgba(0,0,0,.3);
  --shadow-card:0 12px 30px rgba(0,0,0,.38);
  --shadow-float:0 20px 60px rgba(0,0,0,.5);
  --scrollbar-thumb:rgba(255,255,255,.22);
  --link:#7aaaff;
  /* 权重等级色·暗色主题 */
  --w-level-max:      #f8a58e;  --w-level-max-bg:      rgba(248,165,142,.18);  --w-level-max-border:      rgba(248,165,142,.42);
  --w-level-max2:     #f8a58e;  --w-level-max2-bg:     rgba(248,165,142,.18);  --w-level-max2-border:     rgba(248,165,142,.42);
  --w-level-high:     #f59e0b;  --w-level-high-bg:     rgba(245,158,11,.18);   --w-level-high-border:     rgba(245,158,11,.42);
  --w-level-mid:      #4ed17e;  --w-level-mid-bg:      rgba(78,209,126,.18);   --w-level-mid-border:      rgba(78,209,126,.42);
  --w-level-midlow:   #979da6;  --w-level-midlow-bg:   rgba(151,157,166,.18);  --w-level-midlow-border:   rgba(151,157,166,.42);
  --w-level-low:      #979da6;  --w-level-low-bg:      rgba(151,157,166,.18);  --w-level-low-border:      rgba(151,157,166,.42);
  --w-level-min:      #b8b0a0;  --w-level-min-bg:      rgba(184,176,160,.18);  --w-level-min-border:      rgba(184,176,160,.42);
  color-scheme:dark;
}
@media (prefers-color-scheme: dark){
  :root:not([data-theme="light"]):not([data-theme="dark"]){
  --bg:#151517;--surface:#1b1b1c;--surface-soft:#232324;--surface-sink:#2c2c2e;
  --ink:#e9ecf2;--ink-soft:#adb2b8;--muted:#979da6;
  --accent:#7aaaff;--accent-deep:#5686fe;
  --accent-soft:rgba(122,170,255,.16);--accent-soft-strong:rgba(122,170,255,.24);
  --accent-border:rgba(122,170,255,.32);--accent-border-strong:rgba(122,170,255,.6);--accent-text:#7aaaff;
  --sage:#4ed17e;--sage-soft:rgba(78,209,126,.12);--sage-soft-strong:rgba(78,209,126,.2);
  --sage-border:rgba(78,209,126,.26);--sage-border-strong:rgba(78,209,126,.45);--sage-text:#4ed17e;
  --amber:#f59e0b;--amber-soft:rgba(245,158,11,.12);--amber-soft-strong:rgba(245,158,11,.2);
  --amber-border:rgba(245,158,11,.28);--amber-border-strong:rgba(245,158,11,.5);--amber-text:#f59e0b;
  --terra:#f25a5a;--terra-soft:rgba(242,90,90,.12);--terra-soft-strong:rgba(242,90,90,.2);
  --terra-border:rgba(242,90,90,.28);--terra-border-strong:rgba(242,90,90,.5);--terra-text:#f25a5a;
  --line:rgba(255,255,255,.10);--line-soft:rgba(255,255,255,.06);
  --shadow-soft:0 6px 20px rgba(0,0,0,.3);--shadow-card:0 12px 30px rgba(0,0,0,.38);--shadow-float:0 20px 60px rgba(0,0,0,.5);
  --scrollbar-thumb:rgba(255,255,255,.22);--link:#7aaaff;
  --w-level-max:#f8a58e;--w-level-max-bg:rgba(248,165,142,.18);--w-level-max-border:rgba(248,165,142,.42);
  --w-level-max2:#f8a58e;--w-level-max2-bg:rgba(248,165,142,.18);--w-level-max2-border:rgba(248,165,142,.42);
  --w-level-high:#f59e0b;--w-level-high-bg:rgba(245,158,11,.18);--w-level-high-border:rgba(245,158,11,.42);
  --w-level-mid:#4ed17e;--w-level-mid-bg:rgba(78,209,126,.18);--w-level-mid-border:rgba(78,209,126,.42);
  --w-level-midlow:#979da6;--w-level-midlow-bg:rgba(151,157,166,.18);--w-level-midlow-border:rgba(151,157,166,.42);
  --w-level-low:#979da6;--w-level-low-bg:rgba(151,157,166,.18);--w-level-low-border:rgba(151,157,166,.42);
  --w-level-min:#b8b0a0;--w-level-min-bg:rgba(184,176,160,.18);--w-level-min-border:rgba(184,176,160,.42);
  color-scheme:dark;
  }
}
body{font-family:var(--font);background:var(--bg);color:var(--ink);font-size:calc(14px * var(--app-font-scale,1));-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale;text-rendering:optimizeLegibility}
/* 顶栏为固定尺寸工具条：基准字号在 .topbar 上固定为 14px，内部 em 均为定值，不随字体缩放变化；
   其余工作区关键模块的字体大小仍随缩放走，但保持最小字号保证可读性 */
.quick-btn,.qa-mini{font-size:calc(.8em * var(--app-font-scale,1))}
.pv-section h3{font-size:calc(.86em * var(--app-font-scale,1))}
.pv-section .pv-entry-content,.pv-section .pv-entry summary,.pv-section .pv-code,.pv-section .pv-content{font-size:calc(.82em * var(--app-font-scale,1));line-height:calc(1.65 * var(--app-font-scale,1))}
.bubble.user,.bubble.assistant{font-size:calc(.88em * var(--app-font-scale,1))}
.chat-input{font-size:calc(.9em * var(--app-font-scale,1))}
/* SVG 图标基线：统一对齐、currentColor 继承 */
svg.ic{display:inline-block;vertical-align:-.18em;flex-shrink:0;transition:color .2s}
.ic-spin{animation:spin 0.8s linear infinite}
.app{position:fixed;top:0;left:0;right:0;bottom:0;display:flex;flex-direction:column;height:100vh;height:100dvh;overflow:hidden;padding-left:env(safe-area-inset-left,0);padding-right:env(safe-area-inset-right,0);padding-bottom:env(safe-area-inset-bottom,0)}
.topbar{flex-shrink:0;display:flex;justify-content:space-between;align-items:center;gap:12px;padding:0 14px;font-size:14px;background:linear-gradient(180deg,var(--surface) 0%,var(--surface) 70%,rgba(65,118,230,.02) 100%);border-bottom:1px solid var(--line);min-height:50px;position:relative}
.topbar::after{content:'';position:absolute;bottom:0;left:0;right:0;height:1px;background:linear-gradient(90deg,transparent,rgba(65,118,230,.18),transparent)}
.topbar-left{display:flex;align-items:center;gap:10px;min-width:0;flex:1}
.topbar-right{display:flex;align-items:center;gap:6px;flex-shrink:0}
.topbar h1{font-size:.95em;color:var(--accent-deep);font-weight:700;white-space:nowrap;display:flex;align-items:center;gap:7px;flex-shrink:0;letter-spacing:.2px}
.topbar h1 .topbar-ic{color:var(--accent);filter:drop-shadow(0 1px 2px rgba(65,118,230,.2))}
.topbar .phase{font-size:.8em;color:var(--accent-text);background:linear-gradient(135deg,var(--accent-soft),rgba(65,118,230,.12));padding:4px 13px;border-radius:999px;font-weight:600;white-space:nowrap;flex-shrink:0;border:1px solid var(--accent-border);letter-spacing:.2px;box-shadow:0 1px 3px rgba(65,118,230,.08);transition:all .2s ease}
.topbar .phase:hover{border-color:var(--accent-border-strong);box-shadow:0 2px 8px rgba(65,118,230,.12)}
/* ===== 进度完成态（第15轮新增）：100% 时绿色徽标 ===== */
.topbar .phase.is-done{color:var(--sage-text);background:linear-gradient(135deg,var(--sage-soft),var(--sage-soft-strong));border-color:var(--sage-border);box-shadow:0 1px 3px rgba(34,197,78,.1)}
.icon-btn{display:inline-flex;align-items:center;justify-content:center;gap:5px;height:32px;padding:0 11px;background:var(--surface);border:1px solid var(--line);border-radius:8px;color:var(--ink-soft);cursor:pointer;transition:all .18s cubic-bezier(.4,0,.2,1);font-size:.82em;font-weight:600;font-family:inherit;white-space:nowrap;position:relative;overflow:hidden}
.icon-btn svg{width:15px;height:15px;transition:transform .18s ease}
.icon-btn:hover:not(:disabled){background:linear-gradient(135deg,var(--surface),var(--accent-soft));color:var(--accent-deep);border-color:var(--accent-border);box-shadow:0 3px 10px rgba(65,118,230,.1);transform:translateY(-1px)}
.icon-btn:hover:not(:disabled) svg{transform:scale(1.1)}
.icon-btn:active:not(:disabled){transform:translateY(0) scale(.98)}
.icon-btn.icon-btn-square{width:32px;padding:0}
.icon-btn.icon-btn-square svg{width:16px;height:16px}
/* ★用户要求（顶栏按钮太小没字）：顶栏内按钮统一加大加字为胶囊按钮——图标16px + 13px文字，
   高度 38px 更易点按；弹窗/面板等非顶栏按钮（upCloseTop 等）保持原方形图标不受影响 */
.topbar .icon-btn,.topbar .trace-btn{height:38px;padding:0 13px;font-size:13px;gap:6px;flex-shrink:0;min-width:0}
.topbar .icon-btn svg,.topbar .trace-btn svg{width:16px;height:16px;flex-shrink:0}
.topbar .icon-btn.icon-btn-square{width:auto;height:38px;padding:0 13px;font-size:13px}
.topbar .icon-btn.icon-btn-square svg{width:16px;height:16px;flex-shrink:0}
.topbar .trace-btn{line-height:1;font-weight:600}
/* ★用户要求（关闭按钮独立）：主界面顶栏变为 左(标题)+右(滚动区)+关闭 三段——
   关闭按钮脱离滚动区后，右侧滚动区需 margin-left:auto 保持靠右（topbar 原为两子项 space-between） */
.topbar--main .topbar-right{margin-left:auto}
.topbar--main > #closeBtn{flex-shrink:0;align-self:center}
/* ★v329.13：编辑器改悬浮窗，顶栏「关闭」按钮不再使用（关闭交给悬浮图标再次点击） */
.topbar--main > #closeBtn,*.topbar #closeBtn{display:none !important}
/* ★用户要求（权限模式/写卡风格没变大）：顶栏内次要选择器与按钮同规格——38px 高、13px 字、胶囊 */
.topbar .perm-select,.topbar .persona-select{height:38px;padding:0 13px;font-size:13px;gap:6px}
/* ★3.1.34 左上角「当前酒馆模型」徽章（PC 优先；写卡器跟随酒馆当前模型，可手动刷新同步） */
.cw-model-badge{position:relative;display:inline-flex;align-items:center;gap:7px;height:30px;padding:0 5px 0 10px;margin-left:6px;border-radius:999px;border:1px solid var(--accent-border);background:linear-gradient(135deg,var(--accent-soft),rgba(65,118,230,.10));color:var(--accent-deep);font-size:.78em;font-weight:600;cursor:pointer;user-select:none;white-space:nowrap;max-width:300px;flex-shrink:0;transition:border-color .18s ease,box-shadow .18s ease,background .18s ease}
.cw-model-badge:hover{border-color:var(--accent-border-strong);box-shadow:0 2px 8px rgba(65,118,230,.14)}
.cw-model-badge:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.cw-model-badge .cw-mb-ic{width:14px;height:14px;flex-shrink:0;color:var(--accent)}
.cw-model-badge .cw-mb-dot{width:7px;height:7px;border-radius:50%;flex-shrink:0;background:var(--sage-text,#22c55e);box-shadow:0 0 0 2px color-mix(in srgb,var(--sage-text,#22c55e) 22%,transparent)}
.cw-model-badge .cw-mb-dot.is-off{background:var(--muted,#979da6);box-shadow:none}
.cw-model-badge .cw-mb-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:168px;letter-spacing:.1px}
.cw-model-badge .cw-mb-src{font-size:.82em;font-weight:700;padding:1px 7px;border-radius:999px;background:color-mix(in srgb,var(--accent) 13%,transparent);color:var(--accent-deep);flex-shrink:0;line-height:1.5}
.cw-model-badge .cw-mb-refresh{display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;border:none;border-radius:50%;background:transparent;color:var(--accent-deep);cursor:pointer;flex-shrink:0;opacity:.72;transition:opacity .15s,background .15s}
.cw-model-badge .cw-mb-refresh:hover{opacity:1;background:color-mix(in srgb,var(--accent) 15%,transparent)}
.cw-model-badge .cw-mb-refresh.spinning svg{animation:cwMbSpin .7s linear infinite}
@keyframes cwMbSpin{to{transform:rotate(360deg)}}
.cw-model-badge .cw-mb-caret{width:10px;height:10px;flex-shrink:0;opacity:.6;transition:transform .2s ease}
.cw-model-badge.is-open .cw-mb-caret{transform:rotate(180deg)}
.cw-mb-pop{position:absolute;top:calc(100% + 9px);left:0;z-index:1200;width:312px;max-width:86vw;padding:12px 13px;border-radius:12px;border:1px solid var(--line);background:var(--surface);box-shadow:0 14px 38px rgba(27,27,28,.20);display:none;text-align:left;white-space:normal;cursor:default}
.cw-model-badge.is-open .cw-mb-pop{display:block;animation:cwMbPop .16s ease-out}
@keyframes cwMbPop{from{opacity:0;transform:translateY(-5px)}to{opacity:1;transform:translateY(0)}}
.cw-mb-pop::before{content:'';position:absolute;top:-6px;left:22px;width:11px;height:11px;background:var(--surface);border-left:1px solid var(--line);border-top:1px solid var(--line);transform:rotate(45deg)}
.cw-mb-pop-title{display:flex;align-items:center;gap:7px;font-size:.82em;font-weight:700;color:var(--ink);margin-bottom:8px}
.cw-mb-pop-title .cw-mb-dot{width:8px;height:8px}
.cw-mb-row{display:flex;align-items:flex-start;gap:8px;font-size:.76em;line-height:1.55;margin:5px 0;color:var(--ink-soft)}
.cw-mb-row .cw-mb-k{flex:0 0 46px;color:var(--muted);font-weight:600}
.cw-mb-row .cw-mb-v{flex:1;min-width:0;word-break:break-all;color:var(--ink);font-weight:600}
.cw-mb-pop-actions{display:flex;gap:8px;margin-top:10px}
.cw-mb-pop-btn{flex:1;display:inline-flex;align-items:center;justify-content:center;gap:6px;height:30px;padding:0 10px;border-radius:8px;border:1px solid var(--line);background:var(--surface-soft);color:var(--ink);font-size:.76em;font-weight:700;cursor:pointer;transition:all .15s ease}
.cw-mb-pop-btn:hover{border-color:var(--accent-border-strong);color:var(--accent-deep);background:var(--accent-soft)}
.cw-mb-pop-btn.primary{background:linear-gradient(135deg,var(--accent),var(--accent-deep));color:#fff;border-color:transparent}
.cw-mb-pop-btn.primary:hover{filter:brightness(1.06);color:#fff}
.cw-mb-pop-note{margin-top:9px;font-size:.7em;line-height:1.6;color:var(--muted)}
.cw-mb-switch-row{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:10px;padding-top:9px;border-top:1px solid var(--line-soft,var(--line))}
.cw-mb-switch-label{font-size:.76em;font-weight:700;color:var(--ink-soft);cursor:pointer;user-select:none}
.cw-mb-switch{position:relative;flex:0 0 auto;width:32px;height:18px;border-radius:999px;border:none;background:var(--surface-sink);cursor:pointer;transition:background .22s ease;padding:0}
.cw-mb-switch.on{background:var(--sage,#22c55e)}
.cw-mb-switch .cw-mb-knob{position:absolute;left:2px;top:2px;width:14px;height:14px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.35);transition:transform .28s cubic-bezier(.34,1.56,.64,1)}
.cw-mb-switch.on .cw-mb-knob{transform:translateX(14px)}
.cw-model-badge .cw-mb-dot.is-paused{background:var(--muted,#979da6);box-shadow:none}
@media (max-width:900px){.cw-model-badge{max-width:158px;height:28px;gap:5px;padding-left:8px}.cw-model-badge .cw-mb-name{max-width:74px}.cw-model-badge .cw-mb-src{display:none}.cw-mb-pop{left:0;right:auto;width:min(282px,calc(100vw - 24px));max-width:calc(100vw - 24px)}}
/* ★3.1.59 移动竖屏：模型详情弹层改为视口内悬浮卡，避免相对左侧徽章 right:0 + 固定宽把弹层左缘推出屏幕；
   JS 打开时会按徽章 rect 写精确 fixed top/left，这里仅作首帧 / JS 未执行时的 CSS 兜底 */
@media (max-width:480px){
  .cw-mb-pop{position:fixed;top:64px;left:12px;right:12px;width:auto;max-width:none;max-height:calc(100vh - 84px);max-height:calc(100dvh - 84px);overflow-y:auto;border-radius:14px;box-shadow:0 16px 44px rgba(27,27,28,.28)}
  .cw-mb-pop::before{display:none}
  .cw-mb-pop-actions{flex-wrap:wrap}
  .cw-mb-pop-btn{min-width:0}
  .cw-mb-pop-note{word-break:break-word}
}
.icon-btn.danger:hover:not(:disabled){background:linear-gradient(135deg,var(--surface),var(--terra-soft));color:var(--terra-text);border-color:var(--terra-border);box-shadow:0 3px 10px rgba(220,38,38,.1)}
/* 通用按钮焦点环（无障碍）*/
.quick-btn:focus-visible,.qa-mini:focus-visible,.ctx-mod:focus-visible,.icon-btn:focus-visible,.tab-btn:focus-visible,.pv-mini-btn:focus-visible,.btn-send:focus-visible,.btn:focus-visible{outline:none;box-shadow:0 0 0 3px var(--accent-soft-strong),0 0 0 1px var(--accent)}
.main{flex:1 1 0;display:flex;min-height:0;overflow:hidden;position:relative}
/* ★优化：滑动切换进度指示条——竖屏左右滑动时顶部的细条，随手指进度伸缩，切换成功即淡出 */
.swipe-indicator{position:absolute;top:0;left:0;height:3px;width:0;background:linear-gradient(90deg,var(--accent),var(--sage));opacity:0;transition:opacity .15s ease,width .15s ease,background .15s ease;z-index:30;pointer-events:none;border-radius:0 2px 2px 0}
.swipe-indicator.on{opacity:1}
.chat-panel{flex:1.4 1 0;display:flex;flex-direction:column;min-width:0;border-right:1px solid var(--line);min-height:0;overflow:hidden;background:var(--bg)}
.preview-panel{flex:1 1 0;display:flex;flex-direction:column;min-width:0;min-height:0;overflow:hidden;background:var(--surface-soft)}
.chat-messages{flex:1 1 0;overflow-y:auto;padding:12px 4px;min-height:0;-webkit-overflow-scrolling:touch}
/* ===== 聊天空状态引导（第10轮新增）===== */
.chat-empty{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;height:100%;min-height:280px;padding:24px 16px;text-align:center;color:var(--ink-soft)}
.chat-empty .ce-icon{display:flex;align-items:center;justify-content:center;width:64px;height:64px;border-radius:20px;background:var(--accent-soft);color:var(--accent);box-shadow:var(--shadow-soft)}
.chat-empty h3{margin:0;font-size:1.05em;color:var(--ink);font-weight:600}
.chat-empty p{margin:0;font-size:.84em;line-height:1.7;max-width:420px}
.chat-empty .ce-starts{display:flex;flex-wrap:wrap;gap:8px;justify-content:center;margin-top:4px}
.chat-empty .ce-btn{display:inline-flex;align-items:center;gap:7px;padding:9px 16px;border:1px solid var(--line);border-radius:var(--radius-sm);background:var(--surface);color:var(--ink-soft);font-size:.84em;cursor:pointer;transition:all .15s;box-shadow:var(--shadow-soft)}
.chat-empty .ce-btn:hover{border-color:var(--accent-border);color:var(--accent-deep);background:var(--accent-soft)}
.chat-empty .ce-btn:active{transform:scale(.97)}
.chat-msg{display:flex;flex-direction:column;gap:4px;margin-bottom:14px;align-items:flex-start}
.chat-msg.user{align-items:flex-end}
.chat-msg .avatar-row{display:flex;align-items:center;gap:6px}
.chat-msg .avatar{width:72px;height:72px;border-radius:var(--radius-sm);display:flex;align-items:center;justify-content:center;font-size:36px;flex-shrink:0;position:relative}
.chat-msg .avatar svg{width:40px;height:40px}
.chat-msg.assistant .avatar{background:var(--accent-soft);color:var(--accent-deep)}
.chat-msg.user .avatar{background:var(--surface-sink);color:var(--ink-soft)}
/* ===== 头像默认字符徽标（第14轮新增）===== */
.chat-msg .avatar.avatar-letter{font-weight:700;letter-spacing:.04em;font-size:20px;line-height:1}
/* 头像旁铅笔编辑按钮 */
.msg-edit-btn{width:28px;height:28px;border:1px solid var(--line);border-radius:50%;background:var(--surface);color:var(--muted);cursor:pointer;display:flex;align-items:center;justify-content:center;flex-shrink:0;transition:all .15s ease;box-shadow:var(--shadow-soft)}
.msg-edit-btn:hover{background:var(--accent-soft);color:var(--accent-deep);border-color:var(--accent-border);transform:scale(1.1)}
.msg-edit-btn:active{transform:scale(.95)}
.msg-edit-btn svg{width:14px;height:14px}
.msg-copy-btn{width:28px;height:28px;border:1px solid var(--line);border-radius:50%;background:var(--surface);color:var(--muted);cursor:pointer;display:flex;align-items:center;justify-content:center;flex-shrink:0;transition:all .15s ease;box-shadow:var(--shadow-soft)}
.msg-copy-btn:hover{background:var(--sage-soft);color:var(--sage-text);border-color:var(--sage-border);transform:scale(1.1)}
.msg-copy-btn:active{transform:scale(.95)}
.msg-copy-btn svg{width:14px;height:14px}
/* 头像点击弹出菜单（展开在头像旁边） */
.avatar-menu{position:absolute;z-index:500;background:linear-gradient(135deg,var(--surface) 0%,var(--surface-soft) 100%);border:1px solid var(--line);border-radius:999px;box-shadow:0 12px 36px rgba(27,27,28,.12),0 2px 6px rgba(27,27,28,.06);padding:5px 4px;display:flex;flex-direction:row;align-items:center;gap:3px;font-size:.84em;animation:avatarMenuPop .14s cubic-bezier(.34,1.56,.64,1)}
@keyframes avatarMenuPop{from{opacity:0;transform:scale(.6)}to{opacity:1;transform:scale(1)}}
/* AI头像在左→菜单向右展开（贴在头像右侧）；用户头像在右→菜单向左展开（贴在头像左侧） */
.avatar-menu.am-right{left:calc(100% + 8px);top:50%;transform:translateY(-50%);transform-origin:left center}
.avatar-menu.am-left{right:calc(100% + 8px);top:50%;transform:translateY(-50%);transform-origin:right center}
/* 弹出动画需保留 translateY，单独处理 */
.avatar-menu.am-right{animation:avatarMenuPopRight .14s cubic-bezier(.34,1.56,.64,1)}
.avatar-menu.am-left{animation:avatarMenuPopLeft .14s cubic-bezier(.34,1.56,.64,1)}
@keyframes avatarMenuPopRight{from{opacity:0;transform:translateY(-50%) translateX(-8px) scale(.6)}to{opacity:1;transform:translateY(-50%) translateX(0) scale(1)}}
@keyframes avatarMenuPopLeft{from{opacity:0;transform:translateY(-50%) translateX(8px) scale(.6)}to{opacity:1;transform:translateY(-50%) translateX(0) scale(1)}}
.avatar-menu-item{display:flex;align-items:center;justify-content:center;width:34px;height:34px;padding:0;border:none;background:transparent;font:inherit;border-radius:50%;cursor:pointer;color:var(--ink-soft);transition:background .15s ease,color .15s ease,transform .15s ease,box-shadow .15s ease;position:relative}
.avatar-menu-item:hover{background:var(--surface);color:var(--accent-deep);transform:scale(1.08);box-shadow:0 2px 8px rgba(65,118,230,.12)}
.avatar-menu-item:active{transform:scale(.95)}
.avatar-menu-item.danger{color:var(--terra-text)}
.avatar-menu-item.danger:hover{background:var(--terra-soft);color:var(--terra-text);box-shadow:0 0 0 1px var(--terra-border),0 2px 8px rgba(220,38,38,.12)}
.avatar-menu-item svg{flex-shrink:0;transition:transform .15s ease}
.avatar-menu-item:hover svg{transform:scale(1.08)}
.avatar-menu-item .am-tip{position:absolute;bottom:calc(100% + 7px);left:50%;transform:translateX(-50%) translateY(3px);background:linear-gradient(135deg,#0f172a,#1e293b);color:#fff;padding:4px 10px;border-radius:6px;font-size:.7em;white-space:nowrap;opacity:0;pointer-events:none;transition:opacity .15s ease,transform .15s ease;z-index:501;font-weight:500;box-shadow:0 6px 18px rgba(27,27,28,.22);letter-spacing:.2px}
.avatar-menu-item:hover .am-tip{opacity:1;transform:translateX(-50%) translateY(0)}
.avatar-menu-sep{width:1px;height:22px;background:linear-gradient(180deg,transparent,var(--line),transparent);margin:0 3px;flex-shrink:0}
.chat-msg .bubble{max-width:92%;padding:8px 4px;border-radius:var(--radius);font-size:1.14em;line-height:1.7;word-break:break-word}
.chat-msg.assistant .bubble{background:var(--surface);border:1px solid var(--line-soft);color:var(--ink);font-size:1.24em;padding:10px 6px;max-width:100%;width:100%;border-radius:var(--radius);box-shadow:var(--shadow-soft)}
.chat-msg.user .bubble{background:var(--surface);border:1px solid var(--line);color:var(--ink);border-bottom-right-radius:var(--radius-sm);box-shadow:var(--shadow-soft)}
.chat-msg .bubble b{color:var(--accent-deep)}
.chat-msg .msg-time{font-size:.68em;color:var(--muted);opacity:.75;margin-top:1px;display:inline-block;padding-left:2px}
.chat-msg.user .msg-time{align-self:flex-end;padding-right:2px}
.chat-msg .msg-quick-ops{display:flex;align-items:center;gap:4px;margin-top:3px;opacity:0;transition:opacity .15s ease}
.chat-msg:hover .msg-quick-ops{opacity:1}
.chat-msg .msg-qop{display:inline-flex;align-items:center;gap:4px;padding:3px 9px;border:1px solid var(--line);border-radius:var(--radius-sm);background:var(--surface);color:var(--muted);font-size:.74em;cursor:pointer;transition:all .15s}
.chat-msg .msg-qop:hover{color:var(--accent-deep);border-color:var(--accent-border);background:var(--accent-soft)}
.chat-msg .msg-qop[data-qop="revoke"]:hover{color:var(--terra);border-color:var(--terra-soft);background:var(--terra-soft)}
@media (pointer:coarse){.chat-msg .msg-quick-ops{opacity:1}}
.chat-msg .bubble code{background:var(--surface-sink);padding:1px 6px;border-radius:var(--radius-sm);font-size:.82em;color:var(--accent-deep);font-family:var(--font-mono)}
.chat-msg .bubble pre{background:var(--surface-soft);border:1px solid var(--line);border-radius:var(--radius-sm);padding:10px;overflow-x:auto;font-size:1em;margin:6px 0;white-space:pre-wrap;word-break:break-all;max-height:200px;overflow-y:auto}
.chat-msg .bubble pre code{background:none;padding:0;color:inherit}
.chat-msg .bubble .md-table-wrap{margin:8px 0;overflow-x:auto}
.chat-msg .bubble table{border-collapse:collapse;font-size:.92em}
.chat-msg .bubble th,.chat-msg .bubble td{border:1px solid var(--line);padding:6px 10px;vertical-align:top;min-width:60px}
.chat-msg .bubble th{background:var(--surface-sink);font-weight:700;color:var(--ink)}
.chat-msg .bubble tbody tr:nth-child(even) td{background:var(--surface-soft)}
.chat-msg .bubble h2{font-size:1.15em;font-weight:700;margin:10px 0 4px;color:var(--ink);border-bottom:1px solid var(--line-soft);padding-bottom:3px}
.chat-msg .bubble h3{font-size:1.05em;font-weight:700;margin:8px 0 3px;color:var(--ink)}
.chat-msg .bubble h4{font-size:1em;font-weight:700;margin:6px 0 2px;color:var(--ink)}
.chat-msg .bubble ul,.chat-msg .bubble ol{margin:4px 0 4px 18px;padding:0}
.chat-msg .bubble li{margin:2px 0}
.chat-msg .bubble blockquote{border-left:3px solid var(--accent-soft);margin:6px 0;padding:4px 12px;background:var(--surface-soft);color:var(--ink-soft);font-size:.92em;border-radius:0 var(--radius-sm) var(--radius-sm) 0}
.chat-msg .bubble hr{border:none;border-top:1px solid var(--line-soft);margin:8px 0}
.chat-msg .bubble i{font-style:italic;color:var(--ink-soft)}
.chat-msg .bubble del{color:var(--muted);text-decoration:line-through}
.chat-msg .bubble a{color:var(--link);text-decoration:underline}
.html-render-frame{display:block;margin:6px 0}
.typing{color:var(--muted);font-style:italic;font-size:.8em;padding:4px 8px}
.typing span{display:inline-block;animation:blink 1.4s infinite;color:var(--accent)}
.typing span:nth-child(2){animation-delay:.2s}
.typing span:nth-child(3){animation-delay:.4s}
@keyframes blink{0%,80%,100%{opacity:.2}40%{opacity:1}}
/* ===== Agent 理解阶段·选项条 ===== */
.agent-options-bar{flex-shrink:0;display:flex;flex-direction:column;gap:6px;padding:10px 14px;background:linear-gradient(180deg,var(--accent-soft) 0%,rgba(65,118,230,.03) 100%);border-top:1px solid var(--accent-border);animation:optBarIn .28s ease}
@keyframes optBarIn{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:translateY(0)}}
.agent-options-bar .opt-hint{display:flex;align-items:center;gap:6px;font-size:.78em;color:var(--accent-text);font-weight:600;margin-bottom:2px}
.agent-options-bar .opt-hint svg{color:var(--accent)}
.agent-options-bar .opt-btn{display:flex;align-items:center;gap:10px;width:100%;padding:10px 14px;background:var(--surface);border:1px solid var(--accent-border);border-radius:var(--radius-sm);color:var(--ink);font-size:.86em;line-height:1.5;text-align:left;cursor:pointer;transition:all .18s cubic-bezier(.4,0,.2,1);font-family:inherit;font-weight:500}
.agent-options-bar .opt-btn:hover:not(:disabled){background:var(--surface);border-color:var(--accent);transform:translateY(-1px);box-shadow:0 6px 18px rgba(65,118,230,.14)}
.agent-options-bar .opt-btn:active:not(:disabled){transform:translateY(0) scale(.99)}
.agent-options-bar .opt-btn:disabled{opacity:.45;cursor:not-allowed}
.agent-options-bar .opt-num{display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;background:linear-gradient(135deg,var(--accent),var(--accent-deep));color:#fff;border-radius:50%;font-size:.78em;font-weight:700;flex-shrink:0;box-shadow:0 2px 6px rgba(65,118,230,.22)}
.agent-options-bar .opt-text{flex:1;min-width:0}
.agent-options-bar .opt-cancel{align-self:flex-end;padding:4px 10px;background:transparent;border:none;color:var(--muted);font-size:.76em;cursor:pointer;font-family:inherit;border-radius:6px;transition:all .15s}
.agent-options-bar .opt-cancel:hover{color:var(--terra-text);background:var(--terra-soft)}
.quick-actions{flex-shrink:0;display:flex;gap:8px;padding:10px 14px;flex-wrap:wrap;align-items:center;border-top:1px solid var(--line-soft);background:linear-gradient(180deg,var(--surface-soft) 0%,var(--surface) 30%);max-height:110px;overflow-y:auto}
/* ===== 快速动作分组标签（第11轮新增）===== */
.qa-group-label{display:inline-flex;align-items:center;gap:5px;font-size:.68em;font-weight:600;letter-spacing:.06em;color:var(--muted);padding:1px 8px 1px 0;border-right:1px solid var(--line-soft);margin-right:2px;user-select:none;white-space:nowrap}
.qa-group-label::before{content:'';width:4px;height:4px;border-radius:50%;background:var(--accent);opacity:.55}
.quick-btn{display:inline-flex;align-items:center;gap:5px;padding:7px 14px;background:var(--surface);color:var(--ink-soft);border:1px solid var(--line);border-radius:999px;cursor:pointer;font-size:.82em;transition:all .18s cubic-bezier(.4,0,.2,1);white-space:nowrap;flex-shrink:0;font-weight:500;position:relative;overflow:hidden}
.quick-btn svg{width:14px;height:14px;transition:transform .18s ease}
.quick-btn:hover:not(:disabled){background:var(--surface);color:var(--accent-deep);border-color:var(--accent-border);box-shadow:0 4px 14px rgba(65,118,230,.12),0 1px 3px rgba(27,27,28,.06);transform:translateY(-1px)}
.quick-btn:hover:not(:disabled) svg{transform:scale(1.1)}
.quick-btn:active:not(:disabled){transform:translateY(0) scale(.98)}
.quick-btn.hl{border-color:var(--accent-border-strong);color:var(--accent-deep);background:linear-gradient(135deg,var(--accent-soft) 0%,rgba(65,118,230,.14) 100%);box-shadow:0 2px 10px rgba(65,118,230,.1)}
.quick-btn.hl:hover:not(:disabled){background:linear-gradient(135deg,var(--accent-soft-strong) 0%,var(--accent-soft) 100%);color:var(--accent-deep);border-color:var(--accent);box-shadow:0 6px 18px rgba(65,118,230,.18),0 2px 4px rgba(65,118,230,.1)}
.quick-btn:disabled{opacity:.4;cursor:not-allowed}
.qa-mini{margin-left:auto;display:inline-flex;align-items:center;gap:5px;padding:7px 13px;background:var(--surface);color:var(--ink-soft);border:1px solid var(--line);border-radius:999px;cursor:pointer;font-size:.82em;line-height:1;transition:all .18s cubic-bezier(.4,0,.2,1);flex-shrink:0;font-weight:500}
.qa-mini svg{width:14px;height:14px;transition:transform .18s ease}
.qa-mini+.qa-mini{margin-left:8px}
.qa-mini:hover:not(:disabled){background:var(--surface);color:var(--accent-deep);border-color:var(--accent-border);box-shadow:0 4px 14px rgba(65,118,230,.12),0 1px 3px rgba(27,27,28,.06);transform:translateY(-1px)}
.qa-mini:hover:not(:disabled) svg{transform:scale(1.1)}
.qa-mini:active:not(:disabled){transform:translateY(0) scale(.98)}
.qa-mini:disabled{opacity:.4;cursor:not-allowed}
/* 常驻指令组：继续/重做/查看进度（轻量填充样式，与右侧写入/清空区分）*/
.qa-cmd-sep{flex:1 1 auto;min-width:6px}
.qa-mini.qa-cmd{margin-left:0;background:var(--surface-soft);font-size:.78em;padding:6px 11px}
.qa-mini.qa-cmd+.qa-mini.qa-cmd{margin-left:6px}
/* ★v3.1.12 写入酒馆已移到顶栏，底栏只剩清空 */
#clearChatBtn{margin-left:auto}
.chat-input-area{flex-shrink:0;padding:12px 14px;border-top:1px solid var(--line-soft);background:linear-gradient(180deg,var(--surface) 0%,var(--surface) 60%,rgba(65,118,230,.02) 100%)}
.chat-input-row{display:flex;gap:9px;align-items:flex-end}
.chat-img-btn{flex-shrink:0;display:flex;align-items:center;justify-content:center;width:38px;height:38px;border-radius:var(--radius);border:1px solid var(--line);background:linear-gradient(135deg,var(--surface-soft) 0%,var(--surface) 100%);color:var(--ink-soft);cursor:pointer;transition:border-color .2s,color .2s,background .2s,transform .15s;margin-bottom:3px}
.chat-img-btn:hover{border-color:var(--accent-soft);color:var(--accent-deep);background:var(--surface)}
.chat-img-btn:active{transform:scale(.93)}
.chat-img-btn svg{width:17px;height:17px}
.chat-img-preview{display:flex;align-items:center;gap:9px;padding:7px 9px;margin-top:7px;border:1px solid var(--line-soft);border-radius:var(--radius-sm);background:linear-gradient(135deg,var(--surface-soft) 0%,var(--surface) 100%)}
.chat-img-preview img{width:44px;height:44px;object-fit:cover;border-radius:var(--radius-sm);border:1px solid var(--line);flex-shrink:0}
.chat-img-preview .cip-name{flex:1;font-size:.74em;color:var(--ink-soft);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.chat-img-preview .cip-remove{flex-shrink:0;width:26px;height:26px;border-radius:50%;border:none;background:var(--terra-soft);color:var(--terra-text);cursor:pointer;display:flex;align-items:center;justify-content:center;transition:transform .15s,filter .15s}
.chat-img-preview .cip-remove:hover{transform:scale(1.1);filter:brightness(1.06)}
.chat-img-preview .cip-remove svg{width:12px;height:12px}
/* ===== ★v318.4 文件附件（任意格式）===== */
.chat-file-btn{margin-left:-2px}
.chat-files{display:flex;flex-wrap:wrap;gap:6px;padding:7px 9px;margin-top:7px;border:1px solid var(--line-soft);border-radius:var(--radius-sm);background:linear-gradient(135deg,var(--surface-soft) 0%,var(--surface) 100%)}
.chat-files .caf-chip{display:inline-flex;align-items:center;gap:6px;max-width:100%;padding:4px 8px;border:1px solid var(--line);border-radius:999px;background:var(--surface);font-size:.72em;color:var(--ink-soft)}
.chat-files .caf-chip .caf-name{max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.chat-files .caf-chip .caf-meta{color:var(--muted);font-size:.92em;white-space:nowrap}
.chat-files .caf-x{border:none;background:transparent;color:var(--muted);cursor:pointer;padding:0 2px;line-height:1;font-size:1.05em}
.chat-files .caf-x:hover{color:var(--terra-text)}
.chat-files .caf-err{color:var(--terra-text)}
.chat-attach-files{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 6px}
.chat-attach-files .caf-chip{display:inline-flex;align-items:center;gap:5px;max-width:100%;padding:3px 9px;border:1px solid var(--line-soft);border-radius:999px;background:var(--surface-soft);font-size:.72em;color:var(--ink-soft)}
.chat-attach-files .caf-chip .caf-name{max-width:260px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.composer.drag-over{border-color:var(--accent-border)}
.chat-messages.drag-over{outline:2px dashed var(--accent);outline-offset:-6px;border-radius:var(--radius);background:var(--accent-soft)}
.composer-drop{position:absolute;inset:0;z-index:70;display:none;align-items:center;justify-content:center;gap:8px;border-radius:22px;
  border:2px dashed var(--accent-border);background:var(--accent-soft);color:var(--accent-deep);font-size:13.5px;font-weight:600;pointer-events:none}
.composer-drop svg{width:16px;height:16px}
.composer.drag-over .composer-drop{display:flex}
.chat-attach-img{max-width:min(240px,100%);max-height:240px;border-radius:var(--radius-sm);display:block;margin:2px 0 6px;border:1px solid var(--line)}
/* ===== 输入框清除按钮（第12轮新增）：有内容时显示，一键清空 ===== */
.chat-clear-input{display:none;align-items:center;justify-content:center;width:32px;height:32px;border:1px solid var(--line);border-radius:50%;background:var(--surface);color:var(--muted);cursor:pointer;flex-shrink:0;transition:all .15s;margin-bottom:6px}
.chat-clear-input:hover{background:var(--terra-soft);color:var(--terra-text);border-color:var(--terra-border)}
.chat-clear-input:active{transform:scale(.92)}
.chat-clear-input.show{display:inline-flex}
.chat-clear-input svg{width:13px;height:13px}
.chat-input{width:100%;padding:11px 15px;background:linear-gradient(135deg,var(--surface-soft) 0%,var(--surface) 100%);border:1px solid var(--line);border-radius:var(--radius);color:var(--ink);font-size:14px;resize:none;min-height:44px;max-height:140px;font-family:inherit;line-height:1.55;transition:border-color .25s cubic-bezier(.4,0,.2,1),box-shadow .25s cubic-bezier(.4,0,.2,1),background .2s;box-shadow:inset 0 1px 3px rgba(27,27,28,.03);overflow-y:auto}
.chat-input-row .chat-input{flex:1;width:auto}
.chat-input:hover:not(:disabled){border-color:var(--accent-soft);background:var(--surface)}
.chat-input:focus{outline:none;border-color:var(--accent);background:var(--surface);box-shadow:0 0 0 3px var(--accent-soft-strong),0 4px 14px rgba(65,118,230,.08)}
.chat-input.is-generating{border-color:var(--accent-border);box-shadow:0 0 0 3px var(--accent-soft),0 4px 14px rgba(65,118,230,.06);animation:gen-pulse 1.6s ease-in-out infinite}
@keyframes gen-pulse{0%,100%{box-shadow:0 0 0 2px var(--accent-soft),0 4px 14px rgba(65,118,230,.05)}50%{box-shadow:0 0 0 5px var(--accent-soft-strong),0 4px 18px rgba(65,118,230,.12)}}
.chat-input::placeholder{color:var(--muted)}
.chat-input:disabled{opacity:.5}
.btn-send{flex-shrink:0;width:44px;height:44px;border:none;border-radius:var(--radius);background:linear-gradient(135deg,var(--accent) 0%,var(--accent-deep) 100%);color:#fff;cursor:pointer;display:flex;align-items:center;justify-content:center;transition:all .25s cubic-bezier(.4,0,.2,1);box-shadow:0 4px 14px rgba(65,118,230,.25),0 1px 3px rgba(65,118,230,.15);position:relative;overflow:hidden}
.btn-send::before{content:'';position:absolute;top:0;left:0;right:0;bottom:0;background:linear-gradient(135deg,rgba(255,255,255,.15),transparent 50%);opacity:0;transition:opacity .25s ease}
.btn-send:hover:not(:disabled){background:linear-gradient(135deg,var(--accent-deep) 0%,#2f4c8f 100%);box-shadow:0 6px 20px rgba(65,118,230,.32),0 2px 6px rgba(65,118,230,.2);transform:translateY(-1px)}
.btn-send:hover:not(:disabled)::before{opacity:1}
.btn-send:hover:not(:disabled) svg{transform:scale(1.08) translateX(1px)}
/* ===== 发送按钮空态（第13轮新增）：输入为空时半透明，有内容恢复 ===== */
.btn-send.empty{opacity:.45;box-shadow:none;transform:none;cursor:default}
.btn-send.empty:hover{background:linear-gradient(135deg,var(--accent) 0%,var(--accent-deep) 100%);box-shadow:none;transform:none}
.btn-send.empty svg{transform:none}
.btn-send:active:not(:disabled){transform:translateY(0) scale(.97)}
.btn-send:disabled{background:var(--surface-sink);color:var(--muted);cursor:not-allowed;box-shadow:inset 0 1px 2px rgba(27,27,28,.04);transform:none}
.btn-send:disabled::before{display:none}
.btn-send svg{display:block;transition:transform .25s ease}
.btn-send .send-spinner{animation:spin .8s linear infinite;display:none}
.btn-send.is-waiting .send-icon{display:none}
.btn-send.is-waiting .send-spinner{display:block}
/* 生成中：隐藏发送箭头和 spinner，改显示"停止"方块 */
.btn-send .stop-icon{display:none!important;color:#fff}
/* 生成中不再显示黄色暂停方块：spinner 由上方 .is-waiting .send-spinner{display:block} 显示；停止统一由长按手势触发 */
/* 已请求停止：按钮变琥珀色提示 */
.btn-send.is-aborting{background:var(--ink-soft)!important;animation:none}
@keyframes spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;padding:9px 17px;border:none;border-radius:var(--radius-sm);font-size:.8em;cursor:pointer;font-weight:600;transition:all .2s cubic-bezier(.4,0,.2,1);font-family:inherit;letter-spacing:.15px;position:relative;overflow:hidden}
.btn svg{width:15px;height:15px;transition:transform .2s ease}
.btn:hover:not(:disabled) svg{transform:scale(1.1)}
.btn:disabled{opacity:.5;cursor:not-allowed}
.btn-primary{background:linear-gradient(135deg,var(--accent),var(--accent-deep));color:#fff;box-shadow:0 4px 12px rgba(65,118,230,.2)}
.btn-primary:hover:not(:disabled){background:linear-gradient(135deg,var(--accent-deep),#2f4c8f);box-shadow:0 6px 18px rgba(65,118,230,.28);transform:translateY(-1px)}
.btn-success{background:linear-gradient(135deg,var(--sage),#16803a);color:#fff;box-shadow:0 4px 12px rgba(34,197,78,.2)}
.btn-success:hover:not(:disabled){background:linear-gradient(135deg,#16803a,#125e2c);box-shadow:0 6px 18px rgba(34,197,78,.28);transform:translateY(-1px)}
.btn-ghost{background:linear-gradient(135deg,var(--surface-soft),var(--surface));color:var(--ink-soft);border:1px solid var(--line)}
.btn-ghost:hover:not(:disabled){background:var(--surface);color:var(--accent-deep);border-color:var(--accent-soft);box-shadow:0 3px 10px rgba(65,118,230,.08);transform:translateY(-1px)}
.preview-header{flex-shrink:0;padding:10px 14px;background:var(--surface);border-bottom:1px solid var(--line-soft);font-size:.86em;color:var(--accent-deep);display:flex;justify-content:space-between;align-items:center;gap:8px}
.preview-header .pv-title{display:inline-flex;align-items:center;gap:6px;font-weight:600}
.preview-header .pv-title svg{width:15px;height:15px;color:var(--accent)}
.preview-header .pv-export{margin-left:0;display:inline-flex;align-items:center;justify-content:center;width:30px;height:30px;border:1px solid var(--line);border-radius:var(--radius-sm);background:var(--surface-soft);color:var(--muted);cursor:pointer;transition:all .15s}
/* ★v3.1.26 导入/导出/更多收拢为右侧操作组，避免多个 margin-left:auto 把按钮均分拉开 */
.pv-header-actions{display:inline-flex;align-items:center;gap:6px;margin-left:auto}
.preview-header .pv-export:hover{background:var(--surface);color:var(--accent-deep);border-color:var(--accent-border)}
.preview-header .pv-export svg{width:15px;height:15px}
.preview-header .pv-export.is-active{background:var(--accent-soft);color:var(--accent-deep);border-color:var(--accent-border)}
/* v230 预览头部「更多」浮层 */
.pv-more-wrap{position:relative;display:inline-flex}
.pv-more{position:absolute;top:calc(100% + 6px);right:0;z-index:60;min-width:196px;background:var(--surface);border:1px solid var(--hairline);
  border-radius:var(--rd-md);box-shadow:var(--el-3);padding:4px;display:none}
.pv-more.show{display:block;animation:modal-pop .12s ease}
.pv-more-item{display:flex;align-items:center;gap:8px;width:100%;height:34px;padding:0 10px;border:none;background:transparent;
  border-radius:var(--rd-sm);color:var(--ink-soft);font-size:var(--fs-md);font-family:inherit;cursor:pointer;text-align:left}
.pv-more-item:hover{background:var(--surface-soft);color:var(--ink)}
.pv-more-item svg{width:14px;height:14px;opacity:.8}
/* ===== 预览空状态引导横幅（第11轮新增）===== */
.pv-empty-banner{display:flex;flex-direction:column;align-items:center;gap:10px;text-align:center;padding:28px 18px;margin-bottom:12px;background:linear-gradient(160deg,var(--accent-soft) 0%,var(--surface) 70%);border:1px dashed var(--accent-border);border-radius:var(--radius);color:var(--ink-soft)}
.pv-empty-banner .peb-icon{display:flex;align-items:center;justify-content:center;width:52px;height:52px;border-radius:16px;background:var(--surface);color:var(--accent);box-shadow:var(--shadow-soft)}
.pv-empty-banner strong{font-size:.98em;color:var(--ink)}
.pv-empty-banner span{font-size:.8em;line-height:1.7}
.pv-empty-banner .peb-btn{display:inline-flex;align-items:center;gap:6px;padding:8px 18px;border:none;border-radius:var(--radius-sm);background:var(--accent);color:#fff;font-size:.84em;cursor:pointer;transition:all .15s;box-shadow:var(--shadow-soft)}
.pv-empty-banner .peb-btn:hover{filter:brightness(1.08);transform:translateY(-1px)}
.pv-empty-banner .peb-btn:active{transform:scale(.97)}
.preview-body{flex:1;overflow-y:auto;padding:14px;min-height:0;-webkit-overflow-scrolling:touch}
/* ★3.1.14：overflow 从 hidden 改为 visible——hidden 会让内部 h3 的 sticky 只相对 section 自身，滚出屏幕时不吸顶（用户实况）。收起的裁剪改由子元素自己 overflow:hidden 承担。 */
.pv-section{background:var(--surface);border:1px solid var(--line-soft);border-radius:var(--radius);padding:13px 15px;margin-bottom:11px;transition:all .2s cubic-bezier(.4,0,.2,1);position:relative;overflow:visible}
.pv-section::before{content:'';position:absolute;top:0;left:0;right:0;height:2px;border-radius:var(--radius) var(--radius) 0 0;background:linear-gradient(90deg,transparent,var(--accent-soft),transparent);opacity:0;transition:opacity .25s ease}
.pv-section:hover{box-shadow:0 8px 24px rgba(27,27,28,.08),0 2px 6px rgba(27,27,28,.04);border-color:var(--accent-soft);transform:translateY(-1px)}
.pv-section:hover::before{opacity:1}
.pv-section h3{font-size:.86em;color:var(--accent-deep);margin-bottom:9px;display:flex;align-items:center;gap:6px;justify-content:space-between;padding-bottom:7px;border-bottom:1px solid var(--line-soft);transition:border-color .2s}
.pv-section:hover h3{border-color:var(--accent-soft)}
.pv-section h3 .sec-left{display:flex;align-items:center;gap:6px;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pv-section h3 .sec-right{font-size:.8em;color:var(--muted);font-weight:400;flex-shrink:0;display:inline-flex;align-items:center;gap:5px}
.pv-section .pv-content{font-size:.86em;color:var(--ink-soft);line-height:1.7;white-space:pre-wrap;word-break:break-word}
/* ===== 预览折叠过渡动画（第14轮新增）===== */
.pv-section .pv-content,.pv-section .pv-entry-list,.pv-section .pv-sub{transition:max-height .28s cubic-bezier(.4,0,.2,1),opacity .22s ease,margin .28s ease,padding .28s ease;max-height:none;opacity:1;overflow:visible}
.pv-section.collapsed .pv-content,.pv-section.collapsed .pv-entry-list,.pv-section.collapsed .pv-sub{max-height:0;opacity:0;margin:0;padding:0;overflow:hidden}
/* ★v3.1.12：段落标题吸顶——右侧栏滚下去后，不用滚回顶部也能直接点标题收起 */
/* ★3.1.14：预览常驻吸顶条（当前段落名 + 收起/展开）——段落本身较短时 h3 sticky 会跟着段落一起滚走 */
.pv-sticky-bar{position:sticky;top:0;z-index:14;display:none;align-items:center;gap:8px;padding:4px 8px;margin:0 0 8px;background:color-mix(in srgb,var(--surface) 92%,transparent);backdrop-filter:blur(8px);border:1px solid var(--line-soft);border-radius:8px;box-shadow:0 4px 12px rgba(27,27,28,.06)}
.pv-sticky-bar .pv-sb-title{flex:1;min-width:0;text-align:left;border:none;background:transparent;color:var(--accent-deep);font-size:.84em;font-weight:600;cursor:pointer;padding:2px 0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pv-sticky-bar .pv-sb-title:hover{text-decoration:underline}
.pv-sticky-bar .pv-sb-toggle{flex:none;border:1px solid var(--hairline);background:var(--surface);color:var(--ink-soft);font-size:11.5px;padding:3px 9px;border-radius:999px;cursor:pointer}
.pv-sticky-bar .pv-sb-toggle:hover{border-color:var(--accent-soft);color:var(--accent-deep)}
.pv-section > h3{position:sticky;top:0;z-index:8;background:var(--surface);border-radius:6px;padding-top:6px;margin-top:-6px}
/* ★v3.1.12：顶栏「写入酒馆」主操作（PC 带字，窄屏只留图标，紧跟其后的就是「更多」） */
/* ★3.1.31（开发者复核：3.1.30 的 AI 位图 + 蓝紫/青绿渐变实底「太丑」）：
   顶栏「写入酒馆」「导入角色卡」改为无底色描边（ghost）按钮——透明背景 + 主题变量描边/文字，
   图标换回 currentColor 线性 SVG（save/download），浅/深主题均跟随写卡器 data-theme 变量，
   不再写死蓝紫/青绿渐变与白色位图；hover 仅给主题次级面淡底 + 轻微上浮，active 按压。
   PC 为带文字胶囊；≤760px 统一收为 36px 圆形图标钮。 */
#saveBtn.topbar-save,#importCardTopBtn.topbar-import{position:relative;display:inline-flex;align-items:center;justify-content:center;gap:6px;height:32px;padding:0 14px;border-radius:999px;border:1px solid color-mix(in srgb,var(--ink) 22%,transparent);background:transparent;color:var(--ink-soft);font-size:.82em;font-weight:700;letter-spacing:.4px;cursor:pointer;flex-shrink:0;white-space:nowrap;overflow:hidden;transition:background .16s ease,border-color .16s ease,color .16s ease,transform .16s ease,box-shadow .2s ease}
#saveBtn.topbar-save svg.cw-topbar-ic,#importCardTopBtn.topbar-import svg.cw-topbar-ic{width:15px;height:15px;flex-shrink:0;stroke-width:1.8}
#saveBtn.topbar-save:hover,#importCardTopBtn.topbar-import:hover{transform:translateY(-1px);background:var(--surface-soft);border-color:color-mix(in srgb,var(--ink) 38%,transparent);color:var(--ink);box-shadow:0 2px 8px color-mix(in srgb,var(--ink) 12%,transparent)}
#saveBtn.topbar-save:active,#importCardTopBtn.topbar-import:active{transform:translateY(0) scale(.98);box-shadow:none}
#saveBtn.topbar-save:focus-visible,#importCardTopBtn.topbar-import:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
#saveBtn.topbar-save:disabled,#importCardTopBtn.topbar-import:disabled{opacity:.55;cursor:wait;transform:none;box-shadow:none;background:transparent}
@media (prefers-reduced-motion:reduce){#saveBtn.topbar-save,#importCardTopBtn.topbar-import{transition:none!important}}
@media (max-width:760px){
  #saveBtn.topbar-save,#importCardTopBtn.topbar-import{width:36px;height:36px;padding:0;border-radius:50%;gap:0}
  #saveBtn.topbar-save .topbar-save-label,#importCardTopBtn.topbar-import .topbar-save-label{display:none}
  #saveBtn.topbar-save svg.cw-topbar-ic,#importCardTopBtn.topbar-import svg.cw-topbar-ic{width:16px;height:16px}
}
.pv-section .pv-toggle{cursor:pointer;font-size:.82em;color:var(--muted);user-select:none;flex-shrink:0;padding:0 4px;transition:color .2s}
.pv-section:hover .pv-toggle{color:var(--accent-deep)}
.pv-section .pv-toggle::before{content:'▾';display:inline-block;transition:transform .25s cubic-bezier(.4,0,.2,1)}
.pv-section.collapsed .pv-toggle::before{transform:rotate(-90deg)}
.pv-section .pv-empty{color:var(--muted);font-style:italic;font-size:.82em}
.pv-editable{border-radius:var(--radius-sm);transition:background .18s ease,box-shadow .18s ease;position:relative}
.pv-editable:hover{background:var(--accent-soft);box-shadow:inset 0 0 0 1px var(--accent-border)}
.pv-edit-hint{font-size:.7em;color:var(--muted);cursor:pointer;flex-shrink:0;opacity:.6;transition:opacity .18s}
.pv-edit-hint:hover{opacity:1}
.pv-section .pv-entry{background:var(--surface-soft);padding:0;border-radius:var(--radius-sm);margin-bottom:8px;border-left:3px solid var(--accent-soft);transition:all .18s ease}
.pv-section .pv-entry:last-child{margin-bottom:0}
.pv-section .pv-entry:hover{background:var(--surface);border-left-color:var(--accent);box-shadow:0 2px 8px rgba(27,27,28,.05)}
.pv-section .pv-entry summary{cursor:pointer;font-size:.84em;color:var(--accent-deep);font-weight:600;padding:10px 12px;list-style:none;display:flex;align-items:center;justify-content:space-between;gap:6px;row-gap:5px;flex-wrap:wrap;transition:color .18s ease,background .18s ease,box-shadow .18s ease;border-radius:0 var(--radius-sm) var(--radius-sm) 0}
/* ★3.1.34 世界书条目头独立吸顶：展开长条目滚动时 summary 停在分区总标题下方，随时可收起；
   top 偏移由 #previewBody 上的 --pv-entry-sticky-top（JS 按吸顶条高度实时计算）注入 */
.pv-section .pv-entry > summary{position:sticky;top:var(--pv-entry-sticky-top,0px);z-index:7;background:var(--surface-soft);box-shadow:0 1px 0 var(--line-soft)}
.pv-section .pv-entry[open] > summary{background:var(--surface);box-shadow:0 2px 10px rgba(27,27,28,.07),0 1px 0 var(--line-soft)}
.pv-section .pv-entry > summary:hover{background:var(--surface)}
.pv-section .pv-entry summary:hover{color:var(--accent)}
.pv-section .pv-entry summary::-webkit-details-marker{display:none}
.pv-section .pv-entry summary::before{content:'▸';color:var(--muted);font-size:.9em;transition:transform .25s cubic-bezier(.4,0,.2,1);flex-shrink:0}
.pv-section .pv-entry[open] summary::before{transform:rotate(90deg);color:var(--accent)}
/* —— 预览面板条目折叠头的悬浮删除按钮（不用点进去编辑弹窗再删）—— */
/* ★3.1.63 世界书条目：元信息（字数/常驻触发/P/删除）固定在标题右侧同一行，不再换到标题下方占第二行 */
.pv-section .pv-entry.pv-entry-wb summary{flex-wrap:nowrap}
.pv-entry-summary-main{flex:1 1 0;min-width:56px;display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pv-entry-summary-tags{flex:0 1 auto;min-width:0;display:inline-flex;align-items:center;gap:6px;flex-wrap:nowrap;justify-content:flex-end;overflow:hidden}
.pv-entry-summary-tags .sec-right{display:inline-flex;align-items:center;flex-wrap:nowrap;justify-content:flex-end;gap:4px;min-width:0;overflow:hidden}
/* ★3.1.63 反转 3.1.34 的窄屏换行：元信息始终在标题右侧；空间不足时标题省略、标签组内次要标签收缩，删除叉叉始终可见 */
.pv-entry-del{flex:0 0 auto;display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;border:none;border-radius:6px;background:transparent;color:var(--muted);cursor:pointer;padding:0;margin-left:2px;transition:background .15s ease,color .15s ease}
.pv-entry-del svg{width:13px;height:13px}
.pv-entry-del:hover{background:var(--terra-soft);color:var(--terra-text)}
/* —— 预览-世界书：搜索/筛选/批量操作工具条 —— */
.pv-filter-bar{display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:6px 2px 8px}
.pv-f-search{flex:1 1 140px;min-width:120px;padding:5px 10px;font-size:.78em;border:1px solid var(--line);border-radius:999px;background:var(--surface);color:var(--ink)}
.pv-f-search:focus{outline:none;border-color:var(--accent-border);box-shadow:0 0 0 2px var(--accent-soft)}
.pv-f-kind,.pv-f-group,.pv-f-sort{padding:5px 8px;font-size:.76em;border:1px solid var(--line);border-radius:8px;background:var(--surface);color:var(--ink-soft);cursor:pointer;max-width:130px}
.pv-f-batch{padding:5px 12px;font-size:.76em;border:1px solid var(--line);border-radius:999px;background:var(--surface);color:var(--ink-soft);cursor:pointer;transition:all .18s;flex-shrink:0}
.pv-f-batch:hover{border-color:var(--accent-border);color:var(--accent-deep)}
.pv-f-batch.on{background:var(--accent);color:#fff;border-color:var(--accent)}
.pv-pager{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center;padding:6px 2px;font-size:.76em;color:var(--ink-soft)}
.pv-pager-info b{color:var(--ink)}
.pv-pager-size,.pv-pager-goto{display:inline-flex;align-items:center;gap:4px}
.pv-pager select,.pv-pager input{padding:4px 6px;font-size:1em;border:1px solid var(--line);border-radius:8px;background:var(--surface);color:var(--ink)}
.pv-pager input{width:56px}
.pv-pager button{padding:4px 10px;border:1px solid var(--line);border-radius:999px;background:var(--surface);color:var(--ink-soft);cursor:pointer;transition:all .18s}
.pv-pager button:hover:not(:disabled){border-color:var(--accent-border);color:var(--accent-deep)}
.pv-pager button:disabled{opacity:.4;cursor:default}
.pv-batch-bar{display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:6px 8px;margin:0 0 8px;background:var(--accent-soft);border:1px solid var(--accent-border);border-radius:var(--radius-sm);font-size:.76em}
.pv-batch-bar button{padding:4px 10px;border:1px solid var(--line);border-radius:7px;background:var(--surface);color:var(--ink-soft);cursor:pointer;font-size:1em;transition:all .15s}
.pv-batch-bar button:hover{border-color:var(--accent-border);color:var(--accent-deep)}
.pv-batch-bar button.danger{color:var(--terra-text)}
.pv-batch-bar button.danger:hover{background:var(--terra-soft);border-color:var(--terra-text)}
.pv-batch-bar select{padding:3px 6px;font-size:1em;border:1px solid var(--line);border-radius:7px;background:var(--surface);color:var(--ink-soft)}
.pv-batch-all{display:inline-flex;align-items:center;gap:4px;color:var(--ink-soft);cursor:pointer;font-weight:600}
.pv-batch-count{margin-left:auto;color:var(--muted);white-space:nowrap}
.pv-batch-check{flex-shrink:0;width:14px;height:14px;cursor:pointer;accent-color:var(--accent);margin:0 4px 0 2px}
.pv-entry.selected{border-left-color:var(--accent);background:var(--accent-soft)}
.pv-tag.grp{background:var(--sage-soft-strong);color:var(--sage-text)}
.pv-section .pv-entry .pv-entry-body{padding:0 12px 10px 12px}
.pv-section .pv-entry-content{font-size:.82em;color:var(--ink-soft);white-space:pre-wrap;word-break:break-word;line-height:1.65}
/* 合并 diff 闪光：新增=绿，更新=琥珀；3.2s 淡出，仅提示不打扰 */
.pv-entry.pv-flash-add{animation:pvFlashAdd 3.2s ease-out;border-left-color:#34a86b}
.pv-entry.pv-flash-upd{animation:pvFlashUpd 3.2s ease-out;border-left-color:#d9922b}
@keyframes pvFlashAdd{0%{background:#dff7e9;box-shadow:0 0 0 2px rgba(52,168,107,.45)}100%{background:transparent;box-shadow:none}}
@keyframes pvFlashUpd{0%{background:#fdf0da;box-shadow:0 0 0 2px rgba(217,146,43,.45)}100%{background:transparent;box-shadow:none}}
@media (prefers-reduced-motion: reduce){.pv-entry.pv-flash-add,.pv-entry.pv-flash-upd{animation:none}}
/* ★v194.4 Agent产物持久高亮：新增=绿边浅底，修改=琥珀边浅底（持续显示，区别于3.2s的合并闪光） */
.pv-entry.pv-agent-new{border-left:3px solid #34a86b;background:linear-gradient(90deg,rgba(52,168,107,.10) 0%,transparent 60%)}
.pv-entry.pv-agent-mod{border-left:3px solid #d9922b;background:linear-gradient(90deg,rgba(217,146,43,.10) 0%,transparent 60%)}
.pv-tag.hlnew{background:#dff7e9;color:#1d7a4c;border:1px solid #9fd8b8}
.pv-tag.hlmod{background:#fdf0da;color:#9a6416;border:1px solid #ecc98a}
.pv-f-clearhl{flex-shrink:0;padding:2px 8px;font-size:.75em;color:#1d7a4c;background:#dff7e9;border:1px solid #9fd8b8;border-radius:999px;cursor:pointer;font-family:var(--font);transition:all .15s}
.pv-f-clearhl:hover{background:#c9efd9}
.pv-section .pv-code{font-family:var(--font-mono);font-size:.8em;color:var(--ink);background:linear-gradient(135deg,var(--surface-soft) 0%,var(--surface) 100%);border:1px solid var(--line-soft);border-radius:var(--radius-sm);padding:10px 12px;white-space:pre-wrap;word-break:break-all;line-height:1.6;max-height:260px;overflow:auto;transition:border-color .2s,box-shadow .2s}
.pv-section .pv-code:hover{border-color:var(--accent-soft);box-shadow:inset 0 1px 3px rgba(65,118,230,.04)}
/* ===== 预览代码块复制按钮（第15轮新增）===== */
.pv-code{position:relative}
.pv-code .pv-code-copy{position:absolute;top:6px;right:6px;display:none;align-items:center;gap:4px;padding:3px 9px;font-size:.72em;color:var(--accent-deep);background:var(--surface);border:1px solid var(--accent-border);border-radius:999px;cursor:pointer;font-family:var(--font);line-height:1.6;transition:all .15s;box-shadow:var(--shadow-soft);z-index:2}
.pv-code:hover .pv-code-copy{display:inline-flex}
.pv-code .pv-code-copy:hover{background:var(--accent-soft);color:var(--accent)}
.pv-code .pv-code-copy svg{width:12px;height:12px}
.pv-section .pv-tag{display:inline-flex;align-items:center;font-size:.76em;padding:3px 10px;border-radius:999px;background:linear-gradient(135deg,var(--accent-soft) 0%,rgba(65,118,230,.1) 100%);color:var(--accent-deep);border:1px solid var(--accent-border);margin:0 6px 6px 0;white-space:nowrap;font-weight:500;transition:all .18s ease;letter-spacing:.2px}
.pv-section .pv-tag:hover{transform:translateY(-1px);box-shadow:0 3px 10px rgba(65,118,230,.12)}
.pv-section .pv-tag.off{color:var(--muted);background:linear-gradient(135deg,var(--surface-soft),var(--surface));border-color:var(--line-soft)}
.pv-section .pv-tag.off:hover{box-shadow:none;transform:none;border-color:var(--line)}
.pv-section .pv-tag.ok{color:var(--sage-text);background:linear-gradient(135deg,var(--sage-soft),rgba(34,197,78,.12));border-color:var(--sage-border)}
.pv-section .pv-tag.ok:hover{box-shadow:0 3px 10px rgba(34,197,78,.15)}
.pv-section .pv-mini-btn{font-size:.8em;padding:6px 13px;border-radius:999px;border:1px solid var(--line);background:var(--surface);color:var(--accent-deep);cursor:pointer;flex-shrink:0;transition:all .18s cubic-bezier(.4,0,.2,1);font-weight:500;display:inline-flex;align-items:center;gap:5px}
.pv-section .pv-mini-btn svg{width:13px;height:13px}
.pv-section .pv-mini-btn:hover{background:linear-gradient(135deg,var(--accent-soft),var(--surface));border-color:var(--accent-border);color:var(--accent);transform:translateY(-1px);box-shadow:0 4px 12px rgba(65,118,230,.1)}
.pv-sub{margin-top:7px}
.pv-book-name{font-size:.82em;color:var(--accent-deep);background:linear-gradient(135deg,var(--accent-soft),rgba(65,118,230,.1));padding:4px 12px;border-radius:999px;cursor:pointer;border:1px solid transparent;transition:all .2s ease;display:inline-block;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:500}
.pv-book-name:hover{border-color:var(--accent-border);transform:translateY(-1px);box-shadow:0 4px 12px rgba(65,118,230,.12)}
.dot{display:inline-block;width:7px;height:7px;border-radius:50%;flex-shrink:0;transition:all .2s ease}
.dot.full{background:linear-gradient(135deg,var(--sage),#22c54e);box-shadow:0 0 0 2px var(--sage-soft)}
.dot.empty{background:var(--accent-soft);box-shadow:inset 0 0 0 1px var(--line-soft)}
.progress-bar{height:5px;background:var(--line-soft);border-radius:999px;overflow:hidden;margin:5px 0}
.progress-bar-fill{height:100%;background:linear-gradient(90deg,var(--accent),var(--amber));transition:width .35s cubic-bezier(.4,0,.2,1);border-radius:999px;box-shadow:0 0 8px rgba(65,118,230,.2)}
.module-progress{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-top:5px}
.module-item{font-size:.82em;padding:7px 10px;background:var(--surface-soft);border-radius:var(--radius-sm);text-align:center;display:inline-flex;align-items:center;justify-content:center;gap:4px;line-height:1.4;transition:all .18s cubic-bezier(.4,0,.2,1);border:1px solid transparent}
.module-item svg{width:12px;height:12px;flex-shrink:0;transition:transform .18s ease}
.module-item:hover{background:var(--surface);box-shadow:0 4px 12px rgba(27,27,28,.08);transform:translateY(-1px)}
.module-item:hover svg{transform:scale(1.1)}
.module-item.done{color:var(--sage-text);background:linear-gradient(135deg,var(--sage-soft),rgba(34,197,78,.12));border:1px solid var(--sage-border);font-weight:500}
.module-item.done:hover{box-shadow:0 4px 12px rgba(34,197,78,.15)}
.module-item.partial{color:var(--amber-text);background:linear-gradient(135deg,var(--amber-soft),rgba(202,138,4,.12));border:1px solid var(--amber-border);font-weight:500}
.module-item.partial:hover{box-shadow:0 4px 12px rgba(202,138,4,.15)}
.module-item.todo{color:var(--muted);background:var(--surface-soft);border:1px solid var(--line-soft)}
.json-modal,.modal{position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(27,27,28,.55);display:flex;align-items:center;justify-content:center;z-index:100001}
/* ===== 模态增强（第12轮新增）：背景滚动锁定 + 入场动画 ===== */
body.modal-open{overflow:hidden}
.json-modal,.modal{animation:modal-fade .18s ease}
.modal-content{animation:modal-pop .22s cubic-bezier(.22,.61,.36,1)}
@keyframes modal-fade{from{opacity:0}to{opacity:1}}
@keyframes modal-pop{from{opacity:0;transform:translateY(10px) scale(.97)}to{opacity:1;transform:translateY(0) scale(1)}}
.modal-content{background:var(--surface);border:1px solid var(--line);border-radius:var(--radius-lg);padding:16px;width:90%;max-width:800px;max-height:85vh;display:flex;flex-direction:column;box-shadow:var(--shadow-card)}
.modal-body{flex:1;overflow-y:auto;min-height:200px}
.welcome{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-start;text-align:center;padding:28px;overflow:auto}
/* ★v329.18：原来 justify-content:center + overflow:auto 在内容高于窗口时会把首屏内容裁在顶部外边
   （flex 居中溢出无法滚动到负方向）。改用首尾 auto margin：空间够时仍然居中，不够时从顶部开始、可正常滚动。 */
.welcome>*:first-child{margin-top:auto}
.welcome>*:last-child{margin-bottom:auto}
.welcome h2{font-size:1.5em;color:var(--accent-deep);margin-bottom:14px;display:inline-flex;align-items:center;gap:9px;font-weight:700}
.welcome h2 .welcome-ic{color:var(--accent)}
.welcome p{color:var(--ink-soft);font-size:.88em;line-height:1.85;max-width:480px;margin-bottom:20px}
.welcome .start-btn{display:inline-flex;align-items:center;gap:8px;padding:13px 36px;background:var(--accent);color:#fff;border:none;border-radius:999px;font-size:.96em;font-weight:600;cursor:pointer;transition:all .3s;box-shadow:var(--shadow-soft)}
.welcome .start-btn svg{width:18px;height:18px}
.welcome .start-btn:hover{transform:translateY(-1px);background:var(--accent-deep);box-shadow:var(--shadow-card)}
.welcome-features{display:grid;grid-template-columns:repeat(2,1fr);gap:11px;margin:18px 0;max-width:480px}
.wf-item{background:var(--surface);border:1px solid var(--line-soft);border-radius:var(--radius);padding:13px;text-align:left;display:flex;gap:10px;align-items:flex-start;transition:box-shadow .2s,border-color .2s}
.wf-item:hover{box-shadow:var(--shadow-soft);border-color:var(--accent-soft)}
.wf-icon{display:flex;align-items:center;justify-content:center;width:32px;height:32px;border-radius:9px;background:var(--accent-soft);color:var(--accent-deep);flex-shrink:0}
.wf-icon svg{width:18px;height:18px}
.wf-copy{min-width:0}
.wf-title{font-size:.8em;color:var(--accent-deep);font-weight:600;margin-bottom:3px}
.wf-desc{font-size:.72em;color:var(--ink-soft);line-height:1.45}
.qc-item{background:var(--surface-soft);border:1px solid var(--line-soft);border-radius:var(--radius-sm);padding:9px 11px;margin-bottom:7px}
.qc-item.pass{border-color:var(--sage-border)}
.qc-item.fail{border-color:var(--terra-border);background:var(--terra-soft)}
.qc-title{font-size:.78em;font-weight:600;display:flex;align-items:center;gap:6px;margin-bottom:3px}
.qc-pass{color:var(--sage)}
.qc-fail{color:var(--terra)}
.qc-desc{font-size:.72em;color:var(--ink-soft);line-height:1.5}
.qc-fix{font-size:.72em;color:var(--amber);margin-top:3px}
.opt-compare{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:8px 0}
.opt-pane{background:var(--surface-soft);border:1px solid var(--line);border-radius:var(--radius-sm);padding:9px;font-size:.72em;line-height:1.55;max-height:300px;overflow-y:auto;white-space:pre-wrap;word-break:break-word}
.opt-pane.before{border-color:var(--line)}
.opt-pane.after{border-color:var(--sage-border)}
.opt-label{font-size:.72em;font-weight:600;margin-bottom:4px;padding-bottom:4px;border-bottom:1px solid var(--line-soft)}
.opt-label.before{color:var(--ink-soft)}
.opt-label.after{color:var(--sage-text)}
.opt-field-select{display:flex;flex-wrap:wrap;gap:4px;margin:6px 0}
.opt-field-tag{padding:3px 9px;background:var(--surface-soft);border:1px solid var(--line);border-radius:var(--radius-sm);font-size:.72em;cursor:pointer;transition:all .2s}
.opt-field-tag.selected{background:var(--accent-soft);border-color:var(--accent);color:var(--accent-deep)}
.modal-actions{display:flex;gap:8px;justify-content:flex-end;margin-top:11px;padding-top:11px;border-top:1px solid var(--line-soft);flex-shrink:0}
/* ===== statusblock 容器：Markdown 渲染后的样式 ===== */
.sb-wrap{display:block;margin-top:10px;padding:12px 14px;background:var(--surface-soft);border-radius:var(--radius);font-size:.88em;line-height:1.65;border:1px solid var(--line-soft)}
.sb-wrap h3{font-size:1em;color:var(--accent-deep);margin:4px 0 6px;padding-bottom:4px;border-bottom:1px solid var(--line-soft)}
.sb-wrap h3:first-child{margin-top:0}
.sb-wrap h4{font-size:.95em;color:var(--accent-deep);margin:6px 0 4px}
.sb-wrap ul,.sb-wrap ol{margin:4px 0 6px 20px;padding:0}
.sb-wrap li{margin:3px 0;color:var(--ink-soft);line-height:1.55}
.sb-wrap li b,.sb-wrap li strong{color:var(--ink)}
.sb-wrap p{margin:4px 0;color:var(--ink-soft)}
.sb-wrap p b,.sb-wrap p strong{color:var(--accent-deep)}
.sb-wrap hr{border:none;border-top:1px solid var(--line-soft);margin:8px 0}
.sb-wrap blockquote{margin:6px 0;padding:4px 12px;border-left:3px solid var(--accent-soft);color:var(--ink-soft);background:var(--surface)}

/* ===== 美化包裹元素溢出保护：字体放大时不超出容器 ===== */
/* 覆盖 MVU 美化模板 (status-notice / loading-notice) 的内联样式，防止溢出 */
.status-notice, .loading-notice,
.chat-msg .bubble .status-notice,
.chat-msg .bubble .loading-notice{
  max-width:100% !important;
  width:100% !important;
  box-sizing:border-box !important;
  margin:8px 0 !important;
  overflow-wrap:break-word !important;
  word-break:break-word !important;
}
.status-notice > div, .loading-notice > div,
.status-notice > div > div, .loading-notice > div > div{
  max-width:100% !important;
  width:100% !important;
  box-sizing:border-box !important;
}
/* 美化模板的 summary/标题栏：不超宽、自适应 */
.status-notice summary, .loading-notice summary,
.status-notice summary > span:first-child,
.loading-notice summary > span:first-child{
  max-width:100% !important;
  width:100% !important;
  box-sizing:border-box !important;
  height:auto !important;
  min-height:34px;
}
/* 美化模板的内容面板：不超宽、自适应换行、高度跟随字体缩放（不锁死）*/
.status-notice > div > div:last-child,
.loading-notice > div > div:last-child,
.status-notice details > div,
.loading-notice details > div{
  max-width:100% !important;
  width:100% !important;
  box-sizing:border-box !important;
  max-height:calc(360px * var(--app-font-scale,1));
  overflow-y:auto;
  overflow-x:hidden;
  word-break:break-word;
  overflow-wrap:break-word;
}
/* 美化包裹内的 code/pre/table 元素：防止横向溢出，支持滚动 */
.status-notice pre, .loading-notice pre,
.status-notice code, .loading-notice code,
.status-notice table, .loading-notice table,
.sb-wrap pre, .sb-wrap code, .sb-wrap table{
  max-width:100% !important;
  overflow-x:auto !important;
  box-sizing:border-box !important;
  word-break:break-word !important;
  overflow-wrap:break-word !important;
}
.status-notice pre, .loading-notice pre,
.sb-wrap pre{
  white-space:pre-wrap !important;
}
/* 通用保护：气泡内任意元素(含美化包裹)最大宽度不超过气泡宽度 */
.chat-msg .bubble > *,
.chat-msg .bubble > * > *,
.chat-msg .bubble > * > * > *{
  max-width:100%;
  box-sizing:border-box;
}
.chat-msg .bubble{
  overflow-wrap:break-word;
  word-break:break-word;
  overflow:hidden;
}
/* ★v3.1.26 消息分区标题吸顶：bubble 的 overflow:hidden 会成为 sticky 截断祖先，
   助手气泡改为 visible（圆角由分区头/体自身承担），让「正文/执行/结果」标题可悬浮折叠。 */
.chat-msg.assistant .bubble{overflow:visible}

/* ===== 上下文操作条：替代旧 mod-focus + mod-dash + mvu-info-panel 三件套 ===== */
.ctx-bar{flex-shrink:0;display:flex;align-items:center;gap:12px;padding:10px 14px;background:linear-gradient(180deg,var(--surface) 0%,var(--surface-soft) 100%);border-bottom:1px solid var(--line-soft);min-height:46px;position:relative}
.ctx-bar::after{content:'';position:absolute;bottom:0;left:14px;right:14px;height:1px;background:linear-gradient(90deg,transparent,var(--accent-soft),transparent);opacity:.6}
.ctx-stage{font-size:.8em;color:var(--muted);white-space:nowrap;flex-shrink:0;display:inline-flex;align-items:center;gap:6px;padding:4px 12px 4px 8px;background:var(--surface);border:1px solid var(--line-soft);border-radius:999px;box-shadow:0 1px 3px rgba(27,27,28,.03)}
.ctx-stage svg{width:13px;height:13px;color:var(--accent)}
.ctx-stage strong{color:var(--accent-deep);font-weight:600}
.ctx-actions{display:flex;align-items:center;gap:7px;flex:1;min-width:0;overflow-x:auto;scrollbar-width:none;-webkit-overflow-scrolling:touch}
.ctx-actions::-webkit-scrollbar{display:none}
.ctx-mod{display:inline-flex;align-items:center;gap:5px;padding:7px 13px;background:var(--surface);border:1px solid var(--line);border-radius:999px;font-size:.82em;color:var(--ink-soft);cursor:pointer;transition:all .18s cubic-bezier(.4,0,.2,1);white-space:nowrap;flex-shrink:0;font-weight:500;font-family:inherit;position:relative}
.ctx-mod svg{width:13px;height:13px;transition:transform .18s ease}
.ctx-mod:hover:not(:disabled){background:var(--surface);color:var(--accent-deep);border-color:var(--accent-border);box-shadow:0 4px 12px rgba(65,118,230,.1);transform:translateY(-1px)}
.ctx-mod:hover:not(:disabled) svg{transform:scale(1.1)}
.ctx-mod:active:not(:disabled){transform:translateY(0) scale(.98)}
.ctx-mod.done{color:var(--sage-text);background:linear-gradient(135deg,var(--sage-soft),rgba(34,197,78,.12));border-color:var(--sage-border);font-weight:500}
.ctx-mod.done:hover:not(:disabled){box-shadow:0 4px 12px rgba(34,197,78,.15);color:var(--sage-text)}
.ctx-mod.prog{color:var(--amber-text);background:linear-gradient(135deg,var(--amber-soft),rgba(202,138,4,.12));border-color:var(--amber-border);font-weight:500}
.ctx-mod.prog:hover:not(:disabled){box-shadow:0 4px 12px rgba(202,138,4,.15);color:var(--amber-text)}
.ctx-chip{display:inline-flex;align-items:center;gap:4px;padding:5px 11px;border-radius:999px;font-size:.78em;font-weight:500;white-space:nowrap;flex-shrink:0;transition:all .18s ease;cursor:default}
.ctx-chip svg{transition:transform .18s ease}
.ctx-chip:hover svg{transform:scale(1.15)}
.ctx-chip.ok{color:var(--sage-text);background:linear-gradient(135deg,var(--sage-soft),rgba(34,197,78,.12));border:1px solid var(--sage-border)}
.ctx-chip.todo{color:var(--muted);background:var(--surface);border:1px solid var(--line)}
.ctx-chip.info{color:var(--accent-text);background:linear-gradient(135deg,var(--accent-soft),rgba(65,118,230,.12));border:1px solid var(--accent-border)}
/* 状态栏8步进度step方块 */
.sb-step{flex:1;min-width:38px;text-align:center;padding:5px 3px;font-size:.72em;font-weight:600;border-radius:8px;cursor:default;transition:all .18s cubic-bezier(.4,0,.2,1);display:inline-flex;align-items:center;justify-content:center;gap:3px;letter-spacing:.3px}
.sb-step:hover{transform:translateY(-1px)}
.sb-step.ok{background:linear-gradient(135deg,var(--sage) 0%,#22c54e 100%);color:#fff;border:1px solid var(--sage-border);box-shadow:0 2px 8px rgba(34,197,78,.2)}
.sb-step.ok svg{color:#fff}
.sb-step.ok:hover{box-shadow:0 4px 14px rgba(34,197,78,.28)}
.sb-step.todo{background:linear-gradient(135deg,var(--surface) 0%,var(--surface-soft) 100%);color:var(--muted);border:1px solid var(--line)}
.sb-step.todo:hover{border-color:var(--accent-soft);color:var(--ink-soft);box-shadow:0 2px 8px rgba(27,27,28,.06)}

.chat-input-foot{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:4px 6px 0}
.chat-input-hint{font-size:.76em;color:var(--muted);display:flex;align-items:center;gap:4px;flex-wrap:wrap}
.chat-input-hint .kbd{display:inline-block;min-width:18px;padding:1px 6px;border-radius:5px;background:linear-gradient(180deg,var(--surface-soft),#fff);border:1px solid var(--line);border-bottom-width:2px;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:.92em;font-weight:600;color:var(--ink-soft);line-height:1.3;box-shadow:0 1px 0 rgba(27,27,28,.04)}
.chat-input-char-count{font-size:.78em;color:var(--muted);text-align:right;transition:color .2s;white-space:nowrap}
.chat-input-char-count.warn{color:var(--amber)}
.chat-input-char-count.over{color:var(--terra)}
.chat-input-char-count + .char-meter{display:inline-flex;width:64px;height:4px;border-radius:2px;background:var(--line);overflow:hidden;vertical-align:middle;margin-left:8px;flex-shrink:0}
.char-meter-fill{display:block;height:100%;width:0;background:var(--accent);border-radius:2px;transition:width .12s ease,background .2s}
.char-meter-fill.warn{background:var(--amber)}
.char-meter-fill.over{background:var(--terra)}
/* ContextMeter：资料优先旁圆形上下文仪表 + 内联压缩面板 */
.context-meter{display:inline-flex;position:relative;align-items:center;user-select:none;flex:none}
.context-meter-trigger{width:32px;height:32px;padding:0;border:1px solid var(--hairline);border-radius:50%;
  background:color-mix(in srgb,var(--surface) 90%,var(--surface-soft));display:inline-flex;align-items:center;justify-content:center;
  cursor:pointer;transition:background .15s,border-color .15s,box-shadow .15s,transform .15s}
.context-meter-trigger:hover{background:var(--accent-soft);border-color:var(--accent-border);box-shadow:0 0 0 3px var(--accent-soft)}
.context-meter-trigger:active{transform:scale(.94)}
.cm-ring-wrap{position:relative;width:24px;height:24px;display:inline-flex;align-items:center;justify-content:center}
.context-meter-ring{position:absolute;inset:0;width:24px;height:24px;flex-shrink:0}
.context-meter-ring circle{fill:none;stroke-width:2.4;stroke-linecap:round}
.context-meter-ring .cm-bg{stroke:var(--line)}
.context-meter-ring .cm-fill{stroke:var(--accent);transition:stroke-dashoffset .3s ease,stroke .2s}
.context-meter-ring.warn .cm-fill{stroke:var(--amber)}
.context-meter-ring.over .cm-fill{stroke:var(--terra)}
.context-meter.full .context-meter-trigger{border-color:color-mix(in srgb,var(--terra) 52%,var(--line));box-shadow:0 0 0 3px color-mix(in srgb,var(--terra) 12%,transparent)}
.context-meter-label{position:relative;z-index:1;font-size:8px;font-weight:750;color:var(--ink-soft);line-height:1;
  white-space:nowrap;font-variant-numeric:tabular-nums;transform:scale(.92)}
.context-meter.is-warn .context-meter-label{color:var(--amber-text)}
.context-meter.is-over .context-meter-label{color:var(--terra-text)}
.context-meter-panel{position:fixed;left:0;top:0;width:min(296px,calc(100vw - 28px));box-sizing:border-box;
  background:var(--surface);border:1px solid var(--line);border-radius:14px;box-shadow:0 16px 44px rgba(15,23,42,.18);
  padding:12px;z-index:130;max-height:min(380px,calc(100dvh - 96px));overflow:auto;
  visibility:hidden;opacity:0;pointer-events:none;transform:translateY(6px) scale(.98);
  transform-origin:left bottom;transition:opacity .16s ease,transform .16s ease,visibility .16s}
.context-meter-panel.open{visibility:visible;opacity:1;pointer-events:auto;transform:translateY(0) scale(1)}
.cmp-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:5px}
.cmp-title{font-size:.8em;font-weight:650;color:var(--ink)}
.cmp-live{font-size:10px;color:var(--muted);border:1px solid var(--hairline);border-radius:999px;padding:1px 6px}
.cmp-token-main{font-size:20px;font-weight:750;color:var(--ink);font-variant-numeric:tabular-nums;letter-spacing:-.02em;line-height:1.15;margin:3px 0 2px}
.cmp-token-unit{font-size:11px;font-weight:500;color:var(--muted);letter-spacing:0}
.cmp-status{font-size:11.5px;color:var(--muted);margin:2px 0 8px;min-height:16px}
.cmp-status.is-warn{color:var(--amber-text)}
.cmp-status.is-danger{color:var(--terra-text);font-weight:650}
.cmp-row{display:flex;align-items:center;justify-content:space-between;padding:4px 0;font-size:.74em;color:var(--ink-soft)}
.cmp-row .cmp-swatch{width:8px;height:8px;border-radius:2px;margin-right:6px;flex-shrink:0}
.cmp-row .cmp-val{font-variant-numeric:tabular-nums;color:var(--muted)}
.cmp-total{border-top:1px solid var(--line-soft);margin-top:5px;padding-top:7px;font-weight:600;color:var(--ink)}
.cmp-compact-btn{display:flex;align-items:center;justify-content:center;gap:6px;width:100%;height:32px;margin-top:9px;
  border:1px solid var(--accent-border);border-radius:9px;background:var(--accent-soft);color:var(--accent-deep);
  font:inherit;font-size:12px;font-weight:650;cursor:pointer;transition:background .15s,border-color .15s,color .15s}
.cmp-compact-btn:hover:not(:disabled){background:var(--accent-soft-strong);border-color:var(--accent)}
.cmp-compact-btn.is-needed{background:color-mix(in srgb,var(--terra) 10%,var(--surface));border-color:color-mix(in srgb,var(--terra) 50%,var(--line));color:var(--terra-text)}
.cmp-compact-btn.is-needed:hover:not(:disabled){background:color-mix(in srgb,var(--terra) 16%,var(--surface))}
.cmp-compact-btn:disabled{opacity:.5;cursor:not-allowed}
.cmp-compact-hint{font-size:10.5px;line-height:1.45;color:var(--muted);margin-top:6px;text-align:center}

.send-btn-pulse{animation:pulse-send 2s infinite}
@keyframes pulse-send{0%,100%{box-shadow:var(--shadow-soft)}50%{box-shadow:var(--shadow-card)}}

.welcome-actions{display:flex;gap:8px;margin-top:14px;flex-wrap:wrap;justify-content:center}
.welcome-actions .btn{flex:1;min-width:120px;max-width:180px}

.scroll-btns{position:absolute;right:12px;bottom:8px;display:flex;flex-direction:column;gap:3px;z-index:10;opacity:0;transition:opacity .2s;pointer-events:none}
.scroll-btns.show{opacity:1;pointer-events:auto}
.scroll-btns button{width:26px;height:26px;border-radius:50%;background:var(--surface);border:1px solid var(--line);color:var(--ink-soft);cursor:pointer;display:flex;align-items:center;justify-content:center;transition:all .15s;line-height:1;box-shadow:var(--shadow-soft)}
.scroll-btns button svg{width:14px;height:14px}
.scroll-btns button:hover{background:var(--accent);color:#fff;border-color:var(--accent)}
.scroll-btns button.is-active{background:var(--accent);color:#fff;border-color:var(--accent)}
/* ★v3.1.26 消息导航弹层（长对话目录 + 相邻跳转） */
.msg-nav-pop{position:absolute;right:46px;bottom:8px;width:278px;max-width:calc(100% - 64px);max-height:62vh;display:flex;flex-direction:column;background:var(--surface);border:1px solid var(--line);border-radius:12px;box-shadow:0 12px 32px rgba(27,27,28,.20);z-index:20;overflow:hidden;animation:cwMsgNavIn .16s ease}
.msg-nav-pop[hidden]{display:none}
.msg-nav-pop-head{display:flex;align-items:center;gap:6px;padding:9px 12px;border-bottom:1px solid var(--hairline);font-size:.82em;font-weight:700;color:var(--ink)}
.msg-nav-pop-head svg{color:var(--accent)}
.msg-nav-pop-head .mnp-count{margin-left:auto;font-weight:500;color:var(--muted);font-size:.92em}
.msg-nav-pop-list{overflow-y:auto;padding:5px;display:flex;flex-direction:column;gap:2px;min-height:0}
.mnp-item{display:flex;align-items:center;gap:8px;width:100%;text-align:left;padding:7px 9px;border:none;background:transparent;border-radius:8px;cursor:pointer;font-family:inherit;color:var(--ink)}
.mnp-item:hover{background:var(--surface-sink)}
.mnp-item.is-current{background:var(--accent-soft)}
.mnp-item .mnp-idx{flex:none;width:30px;font-size:.72em;color:var(--muted);font-variant-numeric:tabular-nums}
.mnp-item .mnp-role{flex:none;font-size:.68em;font-weight:700;padding:1px 6px;border-radius:999px;background:var(--surface-sink);color:var(--ink-soft)}
.mnp-item .mnp-role.user{background:var(--accent-soft);color:var(--accent-deep)}
.mnp-item .mnp-snip{flex:1;min-width:0;font-size:.78em;color:var(--ink-soft);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mnp-item .mnp-time{flex:none;font-size:.68em;color:var(--muted)}
.msg-nav-pop-list .mnp-empty{padding:20px 12px;text-align:center;font-size:.78em;color:var(--muted)}
@keyframes cwMsgNavIn{from{opacity:0;transform:translateY(6px) scale(.98)}to{opacity:1;transform:none}}
@keyframes cwMsgFlash{0%{box-shadow:0 0 0 0 rgba(65,118,230,.45)}100%{box-shadow:0 0 0 14px rgba(65,118,230,0)}}
.chat-msg.cw-msg-flash .bubble{animation:cwMsgFlash 1.1s ease-out 1}

.import-dropzone{padding:22px;text-align:center;border:2px dashed var(--accent-soft);border-radius:var(--radius);margin-bottom:11px;cursor:pointer;transition:all .2s}
.import-dropzone:hover{border-color:var(--accent);background:var(--accent-soft-strong)}
.import-dropzone .dz-icon{display:inline-flex;color:var(--accent);margin-bottom:8px}
.import-dropzone .dz-icon svg{width:36px;height:36px}
.import-dropzone .dz-text{font-size:.78em;color:var(--ink-soft)}
.import-tabs{display:flex;gap:5px;margin-bottom:11px}
.import-tab{flex:1;padding:7px 9px;background:var(--surface-soft);border:1px solid var(--line-soft);border-radius:var(--radius-sm);font-size:.75em;color:var(--ink-soft);cursor:pointer;text-align:center;transition:all .15s}
.import-tab.active{background:var(--accent-soft);border-color:var(--accent);color:var(--accent-deep)}

/* Tab 切换器（角色卡 / MVU）*/
.tab-switcher{display:flex;gap:3px;padding:4px;background:linear-gradient(135deg,var(--surface-soft) 0%,var(--surface-sink) 100%);border:1px solid var(--line-soft);border-radius:10px;flex-shrink:0;box-shadow:inset 0 1px 3px rgba(27,27,28,.04)}
.tab-btn{display:inline-flex;align-items:center;gap:6px;padding:6px 14px;background:transparent;border:none;border-radius:7px;font-size:.78em;color:var(--ink-soft);cursor:pointer;transition:all .2s cubic-bezier(.4,0,.2,1);font-weight:600;font-family:inherit;white-space:nowrap;position:relative}
.tab-btn .tab-icon{display:inline-flex;color:inherit}
.tab-btn .tab-icon svg{width:14px;height:14px;transition:transform .2s ease}
.tab-btn:hover:not(.active){color:var(--accent-deep);background:rgba(255,255,255,.5)}
.tab-btn:hover:not(.active) .tab-icon svg{transform:scale(1.1)}
.tab-btn.active{background:linear-gradient(135deg,var(--surface),#fff);color:var(--accent-deep);box-shadow:0 3px 10px rgba(27,27,28,.08),0 1px 2px rgba(27,27,28,.04);font-weight:700}
.tab-btn.active::after{content:'';position:absolute;bottom:0;left:20%;right:20%;height:2px;background:linear-gradient(90deg,var(--accent),var(--accent-deep));border-radius:2px 2px 0 0}

.wv-summary{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin-bottom:10px}
.wv-stat{background:var(--surface-soft);border:1px solid var(--line-soft);border-radius:var(--radius-sm);padding:7px 9px;text-align:center}
.wv-stat .wv-stat-val{font-size:1.1em;font-weight:700;display:block}
.wv-stat .wv-stat-lbl{font-size:.72em;color:var(--ink-soft);display:block;margin-top:2px}
.wv-legend{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px;font-size:.72em}
.wv-legend-item{display:flex;align-items:center;gap:3px;color:var(--ink-soft)}
.wv-legend-dot{width:8px;height:8px;border-radius:50%;display:inline-block}
.wv-entry{background:var(--surface-soft);border:1px solid var(--line-soft);border-radius:var(--radius-sm);padding:7px 9px;margin-bottom:6px;border-left:3px solid var(--accent-soft)}
.wv-entry-header{display:flex;align-items:center;gap:6px;margin-bottom:4px;flex-wrap:wrap}
.wv-entry-name{font-size:.78em;font-weight:600;color:var(--ink);flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.wv-entry-level{font-size:.72em;padding:2px 8px;border-radius:var(--radius-sm);font-weight:600;white-space:nowrap}
.wv-entry-token{font-size:.72em;color:var(--ink-soft);flex-shrink:0}
.wv-entry-meta{display:flex;flex-wrap:wrap;gap:4px;font-size:.72em;color:var(--ink-soft)}
.wv-entry-meta .wv-tag{background:var(--surface);border:1px solid var(--line-soft);border-radius:var(--radius-sm);padding:1px 6px;white-space:nowrap}
.wv-entry-meta .wv-tag.const{color:var(--sage-text);border-color:var(--sage-border)}
.wv-entry-meta .wv-tag.trig{color:var(--accent-deep);border-color:var(--accent-border)}
.wv-entry-meta .wv-tag.dyn{color:var(--amber-text);border-color:var(--amber-border)}
.wv-entry-meta .wv-tag.warn{color:var(--terra-text);border-color:var(--terra-border)}
.wv-group-header{font-size:.72em;font-weight:600;color:var(--accent-deep);margin:8px 0 4px;padding-bottom:3px;border-bottom:1px solid var(--line-soft);display:flex;justify-content:space-between;align-items:center}
.wv-group-count{font-size:.85em;color:var(--ink-soft);font-weight:400}


.group-mgr-list{margin:8px 0}
.group-mgr-item{display:flex;align-items:center;gap:6px;padding:6px 9px;background:var(--surface-soft);border:1px solid var(--line-soft);border-radius:8px;margin-bottom:5px;font-size:.72em}
.group-mgr-item .gm-color{width:10px;height:10px;border-radius:50%;flex-shrink:0}
.group-mgr-item .gm-name{flex:1;color:var(--ink);font-weight:600}
.group-mgr-item .gm-count{color:var(--ink-soft);font-size:.85em}
.group-mgr-item .gm-toggle{padding:3px 9px;border-radius:7px;font-size:.85em;cursor:pointer;border:1px solid var(--line);background:var(--surface);color:var(--ink-soft);transition:all .15s}
.group-mgr-item .gm-toggle.on{background:var(--sage-soft-strong);color:var(--sage-text);border-color:var(--sage-border)}
@media(max-width:900px), (pointer:coarse) and (max-height:600px){
  /* 移动端：对话/预览两面板横向并排等宽，靠 transform 滑入滑出（左滑进预览、右滑回对话）；
     垂直滚动交给原生（touch-action:pan-y），水平滑动由手势脚本接管 */
  .main{touch-action:pan-y}
  .chat-panel,.preview-panel{flex:0 0 100%;max-width:100%;width:100%;border:none;min-height:0;transition:transform .28s cubic-bezier(.22,.61,.36,1)}
  /* 行排中 chat 自然位[0,w]、preview 自然位[w,2w]（已在屏外），故初始无需位移；
     切到预览时两页同时 translateX(-100%)：chat→[-w,0]、preview→[0,w] */
  .preview-panel{display:flex}
  .main.tab-preview .chat-panel{transform:translateX(-100%)}
  .main.tab-preview .preview-panel{transform:translateX(-100%)}
  .main.swiping .chat-panel,.main.swiping .preview-panel{transition:none;will-change:transform;touch-action:none}
  /* ★用户要求（竖屏超长滚动）：顶栏标题固定、右侧按钮区横向滚动——
     按钮保持完整（flex-shrink:0）不被截断，超宽时平滑横滑查看（滚动条隐藏） */
  .topbar{gap:8px;padding:0 10px}
  .topbar-left{flex:0 0 auto}
  .topbar-right{flex:0 1 auto;min-width:0;max-width:100%;overflow-x:auto;overflow-y:hidden;scrollbar-width:none;-ms-overflow-style:none;-webkit-overflow-scrolling:touch}
  .topbar-right>*{flex-shrink:0}
  .topbar-right::-webkit-scrollbar{display:none;width:0;height:0}
  .topbar h1{font-size:.88em}
  .topbar h1 span:not(#sessionTitleText){display:none}  /* 竖屏隐藏版本号/Agent等次要文本，保留会话标题，给按钮腾空间 */
  .topbar .phase{font-size:.7em}
  /* ★用户要求：关闭按钮独立于滚动区（HTML 已移出），始终在右上角，
     不再需要 fixed 悬浮层（悬浮会遮挡滚动中的按钮） */
  .chat-msg .bubble{max-width:78%}
  .opt-compare{grid-template-columns:1fr}
  .quick-actions{max-height:70px}
}
@media(max-height:500px){
  .topbar{padding:6px 10px}
  .topbar h1{font-size:.85em;margin:0}
  .topbar .phase{font-size:.7em}
  .ctx-bar{padding:5px 10px;min-height:36px}
  .ctx-mod{font-size:.72em;padding:4px 8px}
  .chat-input-area{padding:6px 10px;gap:4px}
  .chat-input{min-height:36px;padding:6px;max-height:120px}
  .quick-actions{gap:4px}
  .quick-btn{font-size:.7em;padding:4px 8px}
  .preview-panel .preview-header{padding:6px 10px;font-size:.8em}
  .pv-section h3{font-size:.78em;margin-bottom:2px}
  .pv-section{padding:6px 10px}
  .pv-content{font-size:.72em;line-height:1.4}
.modal-content{padding:10px;max-height:90vh}
  .modal-body{max-height:60vh}
}
@media(orientation:landscape) and (max-height:600px){
  .app{height:100%;height:100vh}
  .topbar{padding:5px 8px;min-height:32px;padding-top:max(5px,env(safe-area-inset-top));padding-left:max(8px,env(safe-area-inset-left));padding-right:max(8px,env(safe-area-inset-right))}
  .topbar h1{font-size:.85em}
  /* ★用户要求（横屏超长滚动）：顶栏按钮区横向滚动不截断；统计胶囊收起——
     它是纯展示（本轮token/耗时/操作数），非按钮，收起后顶栏更清爽、不会被误认成按钮 */
  .topbar-left{flex:0 0 auto}
  .topbar-right{flex:0 1 auto;min-width:0;max-width:100%;overflow-x:auto;overflow-y:hidden;scrollbar-width:none;-ms-overflow-style:none;-webkit-overflow-scrolling:touch}
  .topbar-right>*{flex-shrink:0}
  .topbar-right::-webkit-scrollbar{display:none;width:0;height:0}
  .stats-pills{display:none}
  .ctx-bar{padding:4px 8px;min-height:34px}
  .ctx-mod{font-size:.7em;padding:3px 8px}
  .chat-input-area{padding:4px 8px;gap:3px;padding-bottom:max(4px,env(safe-area-inset-bottom))}
  .chat-input{min-height:32px;padding:5px;font-size:.85em;max-height:110px}
  .btn-send{width:34px;height:34px}
  .quick-actions{gap:3px;max-height:60px}
  .quick-btn{font-size:.68em;padding:3px 6px}
  .pv-section{padding:4px 8px}
  .pv-section h3{font-size:.78em}
  .pv-content{font-size:.72em;line-height:1.4}
  .welcome{padding:16px}
  .welcome h2{font-size:1.1em;margin-bottom:6px}
  .welcome p{font-size:.8em;margin-bottom:8px}
}
/* ===== 平板端精细适配（481px-768px）===== */
@media(min-width:481px) and (max-width:768px){
  .chat-panel{flex:1.3 1 0}
  .preview-panel{flex:1 1 0}
  .chat-msg .bubble{max-width:80%}
  .quick-actions{gap:5px;padding:6px 10px}
  .quick-btn{font-size:11px;padding:5px 10px}
  .qa-mini{font-size:11px;padding:5px 10px}
  .pv-section .pv-entry summary{padding:6px 10px}
  .pv-section .pv-entry-content{font-size:.72em}
  .welcome-features{grid-template-columns:repeat(2,1fr);gap:12px}
  .wf-item{padding:12px}
  /* tab-switcher：平板端适中 */
  .tab-switcher{padding:4px 8px;gap:3px}
  .tab-btn{padding:5px 10px;font-size:.78em}
  /* ctx-bar：平板端适中 */
  .ctx-bar{padding:6px 12px}
  .ctx-mod{font-size:.76em;padding:4px 10px}
  /* 模块进度：平板端4列保持 */
  .module-progress{grid-template-columns:repeat(4,1fr);gap:6px}
  .module-item{font-size:.76em;padding:5px 6px}
  .module-item svg{width:11px;height:11px}
}
/* ===== 手机端精细适配（≤480px）：追求"好用"而非"能用" ===== */
@media(max-width:480px){
  /* 安全区适配（刘海屏/全面屏）*/
  .app{padding-top:env(safe-area-inset-top,0);padding-left:env(safe-area-inset-left,0);padding-right:env(safe-area-inset-right,0);padding-bottom:env(safe-area-inset-bottom,0)}
  .topbar{padding:8px 12px;min-height:42px}
  .topbar h1{font-size:.88em}
  .topbar .phase{font-size:.68em}
  .topbar-right{gap:3px}
  /* 聊天气泡：手机端更宽，提升阅读体验 */
  .chat-messages{padding:8px 4px}
  .chat-msg .bubble{max-width:94%;font-size:1.14em;padding:7px 4px}
  .chat-msg.assistant .bubble{font-size:1.24em;padding:9px 6px}
  .chat-msg .avatar{width:64px;height:64px;font-size:32px;border-radius:12px}
  /* 输入区：防止 iOS 聚焦缩放（≥16px），增大触摸区 */
  .chat-input-area{padding:8px 10px;padding-bottom:max(8px,env(safe-area-inset-bottom))}
  .chat-input{font-size:16px;min-height:42px;padding:10px 14px;border-radius:12px;max-height:160px}
  .btn-send{width:42px;height:42px;border-radius:12px}
  /* 手机端：无实体 Ctrl 键，隐藏快捷键提示，字符计数居中 */
  .chat-input-hint{display:none}
  .chat-input-foot{justify-content:flex-end}
  /* 快捷按钮：手机端横向滚动，避免拥挤换行 */
  .quick-actions{gap:5px;padding:6px 8px;flex-wrap:nowrap;overflow-x:auto;overflow-y:hidden;max-height:none;-webkit-overflow-scrolling:touch}
  .quick-actions::-webkit-scrollbar{display:none}
  .quick-btn{font-size:11.5px;padding:6px 12px;min-height:32px;white-space:nowrap}
  .qa-mini{font-size:11.5px;padding:6px 10px;min-height:32px}
  /* 预览面板：手机端全屏切换 */
  .preview-panel .preview-header{padding:8px 10px;font-size:.86em}
  .preview-switch-btn{display:inline-flex}
  .pv-section{padding:10px 11px}
  .pv-section h3{font-size:.84em}
  .pv-section .pv-entry summary{padding:7px 9px}
  .pv-section .pv-entry-content{font-size:.78em;line-height:1.55}
  .pv-section .pv-code{font-size:.76em;padding:7px}
  .pv-section .pv-tag{font-size:.74em;padding:2px 7px}
  .pv-section .pv-mini-btn{font-size:.74em;padding:5px 10px;min-height:30px}
  /* 欢迎页：手机端单列 */
  .welcome{padding:16px 12px}
  .welcome h2{font-size:1.15em;margin-bottom:10px}
  .welcome p{font-size:.82em;line-height:1.7;max-width:100%}
  .welcome .start-btn{padding:14px 36px;font-size:1em;border-radius:28px}
  .welcome-features{grid-template-columns:1fr;gap:8px;max-width:100%}
  .wf-item{padding:10px}
  .wf-icon{font-size:1.2em}
  .wf-title{font-size:.82em}
  .wf-desc{font-size:.7em}
  /* 选项对比：手机端单列 */
  .opt-compare{grid-template-columns:1fr;gap:6px}
  .opt-pane{max-height:240px;font-size:.74em}
  /* 关闭按钮：避开刘海 */
  /* 移动端预览切换按钮（第10轮新增）：桌面两栏无需切换，仅窄屏显示。
     ★修复：手机端不再隐藏预览按钮（用户要求顶栏按钮全部可见有字，超长由右侧滚动承载） */
  .preview-switch-btn{display:inline-flex}
  .preview-switch-btn.is-active{background:var(--accent-soft);color:var(--accent-deep);border-color:var(--accent-border)}
  /* 模块进度：手机端2列 */
  .module-progress{grid-template-columns:repeat(2,1fr);gap:6px}
  .module-item{font-size:.76em;padding:5px 6px}
  /* 模态框：手机端全屏化 */
.modal-content{width:96%;max-width:none;padding:12px;border-radius:10px;max-height:92vh}
  .modal-body{max-height:70vh}
  /* 群组管理：手机端紧凑 */
  .group-mgr-item{padding:6px 8px}
  .group-mgr-item .gm-name{font-size:.88em}
  .group-mgr-item .gm-count{font-size:.78em}
  .group-mgr-item .gm-toggle{font-size:.78em;padding:3px 9px;min-height:30px}
  /* mobile 指示器已移除：面板切换改为左右滑动手势 */
  /* tab-switcher：手机端紧凑 + 更大触摸区 */
  .tab-switcher{padding:3px 6px;gap:3px}
  .tab-btn{padding:6px 10px;font-size:.76em}
  .tab-btn .tab-icon svg{width:13px;height:13px}
  /* ctx-bar：手机端紧凑 */
  .ctx-bar{padding:6px 10px;min-height:40px}
  .ctx-mod{font-size:.74em;padding:5px 9px;min-height:30px}
  .ctx-chip{font-size:.7em;padding:3px 8px}
  /* 代码块/表格：手机端可横向滚动 */
  .chat-msg .bubble pre{font-size:.85em;max-height:180px}
  .chat-msg .bubble table{font-size:.85em}
  .chat-msg .bubble th,.chat-msg .bubble td{padding:4px 7px;min-width:50px}
}
/* ===== 触摸设备优化（pointer:coarse）===== */
@media(pointer:coarse){
  .quick-btn,.qa-mini,.btn,.pv-section .pv-mini-btn,.pv-book-name,.group-mgr-item .gm-toggle{cursor:default;-webkit-tap-highlight-color:transparent;-webkit-touch-callout:none;user-select:none}
  .quick-btn:active:not(:disabled),.qa-mini:active:not(:disabled),.btn:active:not(:disabled){transform:scale(.96);transition:transform .1s}
  .chat-msg .bubble a{-webkit-tap-highlight-color:rgba(91,141,184,.2)}
}
/* ===== 滚动条增强（第10轮：Firefox 适配 + 触摸端细条）===== */
html{scrollbar-width:thin;scrollbar-color:var(--scrollbar-thumb) transparent}
html,body{scrollbar-gutter:stable}
@media(pointer:coarse){
  ::-webkit-scrollbar{width:3px;height:3px}
}
/* ===== 大屏平板/桌面端优化（≥769px）===== */
@media(min-width:769px){
  .chat-panel{flex:1.4 1 0}
  .preview-panel{flex:1.1 1 0}
  .chat-msg .bubble{max-width:80%}
}
::-webkit-scrollbar{width:5px;height:5px}
::-webkit-scrollbar-track{background:var(--scrollbar-track)}
::-webkit-scrollbar-thumb{background:var(--scrollbar-thumb);border-radius:3px}
::-webkit-scrollbar-thumb:hover{background:var(--accent-border-strong)}

/* Tab 隔离已由 updateCtxBar 按 activeTab 分支渲染，无需 CSS 切换 */
/* ★v210 session-query：会话回溯导出按钮 */
.trace-btn{display:inline-flex;align-items:center;gap:4px;padding:5px 11px;border:1px solid var(--line);border-radius:999px;background:var(--surface);font-size:12.5px;color:var(--ink-soft);cursor:pointer;user-select:none;transition:all .15s ease;line-height:1;font-family:inherit}
.trace-btn:hover{border-color:var(--accent-border);color:var(--accent);background:var(--surface-sink)}
.topbar--main .trace-btn{padding:5px 10px;justify-content:center}
.topbar--main .trace-btn svg{display:block}

/* ===== 消息 section 分区（参考专家工作区设计）===== */
.cp-section{margin:2px 0;border-radius:var(--radius-sm);overflow:visible}
/* ★v3.1.26 分区标题栏像右侧预览区一样吸顶悬浮，长消息滚动时随时可点折叠；
   背景色由各类型变体（content/opblock/execnotes/think）覆盖为不透明软色。 */
.cp-section-header{display:flex;align-items:center;gap:4px;padding:4px 6px;cursor:pointer;user-select:none;transition:background .15s;border-radius:var(--radius-sm);position:sticky;top:0;z-index:4;background:var(--surface);box-shadow:0 1px 0 var(--hairline)}
.cp-section-header:hover{background:var(--surface-sink)}
.cp-section-icon{width:18px;height:18px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:10px;font-weight:700;flex-shrink:0;background:var(--surface-sink);color:var(--muted)}
.cp-section-label{font-size:.9em;font-weight:600;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cp-section-preview{font-size:.8em;color:var(--muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:200px}
.cp-section-toggle{font-size:.78em;color:var(--accent);flex-shrink:0;padding:0 4px}
.cp-section-body{padding:6px 6px 8px 8px;font-size:1.02em;line-height:1.75;white-space:pre-wrap;word-break:break-word}
.cp-section-body.collapsed{display:none}
/* section 类型着色 */
/* ===== ★v318.1 思考行 = deepseek-harness 逐条移植（ReasoningRow + DisclosureRow + TextShimmer，从 app.asar 解出的真实 CSS）===== */
.sp-bubble{background:transparent!important}
/* 无卡片纯文本行（用户确认："无卡片纯文本（真实 dsh 样式）"，主界面工作台）：
     无背景、无圆角、无 padding——折叠态一行「思考图标 + 思考 + 摘要」灰字，
     展开后正文全宽平铺（dsh thinkBody 保留 calc(22px+delta) 缩进对齐标题）；
     行文字色 = dsh label-tertiary #81858c；展开正文 = compact MarkdownText（13px/20px、同灰）；
     分隔点 = label-caption #adb2b8；扫光 = label-shimmer rgba(0,0,0,.3)（浅色主题真值）。 */
.dsh-think{display:flex;flex-direction:column}
/* dsh ReasoningRow.module.css：.root:not([data-expanded]) 折叠约束（font-delta 跟随设置字号轴） */
.dsh-think:not([data-expanded]){contain:size layout;height:calc(24px + var(--dsh-content-font-delta, 0px))}
/* dsh DisclosureRow.module.css .root：数据 open 的弹性列容器 */
.dsh-think-open{display:flex;flex-direction:column;width:100%;min-width:0}
/* dsh DisclosureRow .header：行 + 可选 accessory（写卡器无 accessory） */
.dsh-think-header{display:flex;align-items:center;min-width:0}
/* 未封顶正文随对话滚动；保持折叠开关可达（dsh: .root[data-expanded] [data-open] [data-disclosure-header]） */
.dsh-think[data-expanded] .dsh-think-open[data-open] .dsh-think-header{position:sticky;top:0;z-index:1;background:var(--dsw-alias-bg-base, var(--surface,#fff))}
.dsh-think-row{flex:1 1 auto;position:relative;overflow:hidden;display:flex;align-items:center;height:calc(24px + var(--dsh-content-font-delta, 0px));min-width:0;color:var(--dsw-alias-label-tertiary, #81858C);transition:color 100ms ease}
.dsh-think-row[data-expandable]{cursor:pointer}
@media (hover:hover){.dsh-think-row:hover{color:var(--dsw-alias-label-secondary, #61666b)}}
.dsh-think-leading{position:relative;flex:none;width:calc(16px + var(--dsh-content-font-delta, 0px));height:calc(16px + var(--dsh-content-font-delta, 0px));display:inline-flex;align-items:center;justify-content:center;margin-right:6px;padding:0;border:none;background:none;color:inherit;flex-shrink:0}
.dsh-think-leading svg:not([data-state]){width:calc(14px + var(--dsh-content-font-delta, 0px));height:calc(14px + var(--dsh-content-font-delta, 0px))}
.dsh-think-icon-idle{display:inline-flex;opacity:1;transition:opacity 100ms ease}
.dsh-think-chevron{position:absolute;inset:0;margin:auto;opacity:0;transition:opacity 100ms ease}
@media (hover:hover){.dsh-think-row:hover .dsh-think-icon-idle{opacity:0}.dsh-think-row:hover .dsh-think-chevron{opacity:1}}
.dsh-think-title{flex:none;font-size:var(--dsh-content-font-size-secondary, 13px);line-height:calc(24px + var(--dsh-content-font-delta, 0px));color:inherit;font-weight:400}
.dsh-think-sep{background:var(--dsw-alias-label-caption, #adb2b8);border-radius:1px;flex:none;width:2px;height:2px;margin:0 8px}
/* 思考文本读次级字号层（dsh secondary tier：≤14 时 −1 档，之上 −2 档，与所有流程行标题/摘要共享） */
.dsh-think-summary{min-width:0;overflow:hidden;flex:1 1 auto;font-size:var(--dsh-content-font-size-secondary, 13px);line-height:calc(20px + var(--dsh-content-font-delta-secondary, 0px));white-space:nowrap}
.dsh-think-summary-text{display:block;overflow:hidden;text-overflow:ellipsis;color:inherit}
.dsh-think-summary[data-streaming]{mask-image:linear-gradient(to right,black calc(100% - 48px),transparent)}
.dsh-think-summary[data-streaming] .dsh-think-summary-text{overflow:visible;text-overflow:clip}
.dsh-think:not([data-preview]) .dsh-think-sep,
.dsh-think:not([data-preview]) .dsh-think-summary{display:none}
/* 展开正文：标题 leading(16+delta)+gap6 → 缩进 22+delta；正文由 MarkdownText compact 排版（写卡器以次级排版等价呈现） */
.dsh-think-body{padding:4px 0 4px calc(22px + var(--dsh-content-font-delta, 0px));min-width:0;font-size:var(--dsh-content-font-size-secondary, 13px);line-height:calc(20px + var(--dsh-content-font-delta-secondary, 0px));color:var(--dsw-alias-label-tertiary, #81858c);white-space:pre-wrap;word-break:break-word}
.dsh-think-body strong{font-weight:600;color:inherit}
.dsh-think-body em{font-style:italic}
.dsh-think-body code{display:inline;font:inherit;font-family:var(--ds-font-family-code, var(--font-mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace));font-size:1em;border-radius:4px;padding:0 3px;box-decoration-break:clone}
.dsh-think-body pre{margin:4px 0;color:inherit;white-space:pre-wrap;overflow-x:auto}
.dsh-think-body pre code{padding:0;background:none}
.dsh-think-body a{font-weight:inherit;color:inherit;text-decoration:underline dotted}
.dsh-think-body a:hover{text-decoration-color:currentColor}
/* ★v318.2 流式思考展开窗口：思考进行中自动展开约 5 行、正文跟随滚动；完成后自动折叠回摘要行 */
.dsh-think[data-live="true"][data-expanded] .dsh-think-body{max-height:calc(20px * 5 + 8px);overflow-y:auto;overscroll-behavior:contain}
/* dsh TextShimmer.module.css（当前 master） */
.dsh-think-shimmer{position:relative;display:inline-grid;width:max-content;max-width:100%;min-width:0;vertical-align:top;color:inherit}
.dsh-think-shimmer-content{display:flex;align-items:center;min-width:0}
.dsh-think-shimmer-text{color:inherit}
.dsh-think-shimmer-text[data-shimmer-text]::after{content:attr(data-shimmer-text)}
.dsh-think-shimmer .dsh-think-dec{position:absolute;inset:0;overflow:clip;pointer-events:none;user-select:none}
.dsh-think-sweep{position:absolute;inset:0;overflow:hidden;color:var(--dsw-alias-label-shimmer, rgba(0,0,0,.3));mask-image:linear-gradient(105deg,transparent 0%,black 40% 60%,transparent 100%);transform:translate(-100%);animation-name:dshRowShimmerSweep}
.dsh-think-sweep *{color:inherit!important}
.dsh-think-sweep [data-shimmer-decoration]{background:currentColor}
/* 反向平移让每个字形在共享 mask 移动时保持对齐 */
.dsh-think-highlight{width:100%;height:100%;transform:translateX(100%);animation-name:dshRowShimmerHighlight}
.dsh-think-sweep,.dsh-think-highlight{animation-duration:1.5s;animation-delay:.3s;animation-timing-function:steps(48,end);animation-iteration-count:infinite}
@keyframes dshRowShimmerSweep{0%{transform:translateX(-100%)}66.6667%,100%{transform:translateX(100%)}}
@keyframes dshRowShimmerHighlight{0%{transform:translateX(100%)}66.6667%,100%{transform:translateX(-100%)}}
@media (prefers-reduced-motion:reduce){.dsh-think-shimmer .dsh-think-dec{display:none}.dsh-think-sweep,.dsh-think-highlight{animation:none}.dsh-think-row{transition:none}}
.dsh-visually-hidden{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.sp-content{white-space:pre-wrap;word-break:break-word}
/* ========== ★v202 八件套 UI 样式 ========== */
/* --- todo 待办进度条（harness tool-todo 风格：顶部常驻，折叠行）--- */
.todo-bar{display:flex;flex-direction:column;gap:4px;padding:8px 12px;margin:0 0 8px;background:var(--surface-soft);border:1px solid var(--line-soft);border-radius:var(--radius-sm)}
.todo-bar-head{display:flex;align-items:center;gap:8px;cursor:pointer;user-select:none;font-size:13px;color:var(--ink-soft)}
.todo-bar-head:hover{color:var(--ink)}
.todo-bar-ic{width:16px;height:16px;flex:none;display:inline-flex;align-items:center;justify-content:center;color:var(--accent)}
.todo-bar-title{flex:none;font-weight:500}
.todo-bar-progress{flex:1;height:4px;background:var(--surface-sink);border-radius:2px;overflow:hidden;min-width:60px}
.todo-bar-fill{height:100%;background:linear-gradient(90deg,var(--accent),var(--accent-deep));border-radius:2px;transition:width .3s ease}
.todo-bar-count{flex:none;font-size:11px;color:var(--muted);font-variant-numeric:tabular-nums}
.todo-bar-chevron{flex:none;font-size:11px;color:var(--muted);transition:transform .15s ease}
.todo-bar[data-open] .todo-bar-chevron{transform:rotate(180deg)}
.todo-bar-body{display:none;flex-direction:column;gap:3px;padding-top:4px}
.todo-bar[data-open] .todo-bar-body{display:flex}
.todo-item{display:flex;align-items:center;gap:8px;font-size:12.5px;line-height:1.5;padding:2px 0}
.todo-dot{width:8px;height:8px;border-radius:50%;flex:none;border:1.5px solid var(--muted)}
.todo-item[data-status="in_progress"] .todo-dot{background:var(--accent);border-color:var(--accent);box-shadow:0 0 0 3px var(--accent-soft)}
.todo-item[data-status="completed"] .todo-dot{background:var(--sage);border-color:var(--sage)}
.todo-item[data-status="completed"] .todo-text{color:var(--muted);text-decoration:line-through}
.todo-item[data-status="in_progress"] .todo-text{color:var(--ink);font-weight:500}
.todo-text{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--ink-soft)}
/* --- TurnProcess 流程可视化（harness TurnProcessNodeView 风格：可折叠流程行）--- */
.turn-process{margin:6px 0 10px;border:1px solid var(--line-soft);border-radius:var(--radius-sm);overflow:hidden}
.turn-process-head{display:flex;align-items:center;gap:8px;padding:6px 10px;cursor:pointer;user-select:none;background:var(--surface-soft);font-size:12.5px;color:var(--ink-soft);transition:color .1s ease}
.turn-process-head:hover{color:var(--ink)}
.turn-process-ic{width:14px;height:14px;flex:none;color:var(--accent)}
.turn-process-title{flex:none;font-weight:500}
.turn-process-stats{flex:1;font-size:11px;color:var(--muted);font-variant-numeric:tabular-nums}
.turn-process-chevron{flex:none;font-size:11px;color:var(--muted);transition:transform .15s ease}
.turn-process[data-open] .turn-process-chevron{transform:rotate(180deg)}
.turn-process-body{display:none;padding:6px 10px 8px;background:var(--surface)}
.turn-process[data-open] .turn-process-body{display:block}
.tp-step{display:flex;align-items:center;gap:8px;padding:3px 0;font-size:12px;line-height:1.5}
.tp-step-dot{width:6px;height:6px;border-radius:50%;flex:none;background:var(--muted)}
.tp-step[data-status="running"] .tp-step-dot{background:var(--accent);box-shadow:0 0 0 3px var(--accent-soft);animation:tpPulse 1.2s ease-in-out infinite}
.tp-step[data-status="done"] .tp-step-dot{background:var(--sage)}
.tp-step[data-status="error"] .tp-step-dot{background:var(--terra)}
@keyframes tpPulse{0%,100%{opacity:1}50%{opacity:.4}}
.tp-step-label{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--ink-soft)}
.tp-step[data-status="running"] .tp-step-label{color:var(--ink)}
.tp-step-dur{flex:none;font-size:11px;color:var(--muted);font-variant-numeric:tabular-nums;font-family:var(--font-mono)}
/* --- spill 大结果溢出（harness spill 风格：预览+展开全文）--- */
.spill-block{position:relative;border:1px solid var(--line-soft);border-radius:var(--radius-sm);overflow:hidden;margin:4px 0}
.spill-preview{padding:8px 10px;font-family:var(--font-mono);font-size:.9em;line-height:1.6;color:var(--ink-soft);white-space:pre-wrap;word-break:break-word;max-height:120px;overflow:hidden;mask-image:linear-gradient(to bottom,black 60%,transparent)}
.spill-full{display:none;padding:8px 10px;font-family:var(--font-mono);font-size:.9em;line-height:1.6;color:var(--ink-soft);white-space:pre-wrap;word-break:break-word;max-height:400px;overflow-y:auto}
.spill-block[data-open] .spill-preview{display:none}
.spill-block[data-open] .spill-full{display:block}
.spill-toggle{display:flex;align-items:center;justify-content:center;gap:6px;padding:5px 10px;background:var(--surface-soft);border-top:1px solid var(--line-soft);font-size:11.5px;color:var(--accent);cursor:pointer;user-select:none;transition:background .15s ease}
.spill-toggle:hover{background:var(--surface-sink)}
.spill-toggle svg{width:12px;height:12px;transition:transform .15s ease}
.spill-block[data-open] .spill-toggle svg{transform:rotate(180deg)}
/* --- permission 权限预设选择器（顶栏）--- */
.perm-select{display:inline-flex;align-items:center;gap:4px;padding:3px 8px;border:1px solid var(--line);border-radius:999px;background:var(--surface);font-size:11.5px;color:var(--ink-soft);cursor:pointer;user-select:none;transition:all .15s ease}
.perm-select:hover{border-color:var(--accent-border);color:var(--accent)}
.perm-select[data-mode="auto"]{border-color:var(--sage-border);color:var(--sage-text);background:var(--sage-soft)}
.perm-select[data-mode="ask"]{border-color:var(--amber-border);color:var(--amber-text);background:var(--amber-soft)}
.perm-select[data-mode="deny"]{border-color:var(--terra-border);color:var(--terra-text);background:var(--terra-soft)}
.perm-dot{width:6px;height:6px;border-radius:50%;flex:none}
.perm-select[data-mode="auto"] .perm-dot{background:var(--sage)}
.perm-select[data-mode="ask"] .perm-dot{background:var(--amber)}
.perm-select[data-mode="deny"] .perm-dot{background:var(--terra)}
/* --- feedback 消息反馈按钮 --- */
.msg-feedback{display:inline-flex;align-items:center;gap:2px;margin-left:6px;opacity:0;transition:opacity .15s ease}
.chat-msg:hover .msg-feedback{opacity:1}
.fb-btn{display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;border:1px solid var(--line);border-radius:50%;background:var(--surface);color:var(--muted);cursor:pointer;transition:all .15s ease;padding:0}
.fb-btn:hover{border-color:var(--accent-border);color:var(--accent)}
.fb-btn[data-active="up"]{border-color:var(--sage-border);color:var(--sage-text);background:var(--sage-soft)}
.fb-btn[data-active="down"]{border-color:var(--terra-border);color:var(--terra-text);background:var(--terra-soft)}
.fb-btn svg{width:12px;height:12px}
/* --- checkpoint 检查点列表（设置/回滚面板）--- */
.ckpt-list{display:flex;flex-direction:column;gap:4px;max-height:300px;overflow-y:auto}
.ckpt-item{display:flex;align-items:center;gap:8px;padding:6px 10px;border:1px solid var(--line-soft);border-radius:var(--radius-sm);background:var(--surface);font-size:12px;transition:all .15s ease}
.ckpt-item:hover{border-color:var(--accent-border);background:var(--accent-soft)}
.ckpt-ic{width:14px;height:14px;flex:none;color:var(--accent)}
.ckpt-info{flex:1;min-width:0}
.ckpt-label{font-weight:500;color:var(--ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ckpt-meta{font-size:10.5px;color:var(--muted);font-variant-numeric:tabular-nums}
.ckpt-rollback{flex:none;padding:3px 10px;border:1px solid var(--accent-border);border-radius:999px;background:var(--accent-soft);color:var(--accent-text);font-size:11px;cursor:pointer;transition:all .15s ease}
.ckpt-rollback:hover{background:var(--accent);color:#fff}
/* --- StatsPills 统计胶囊（顶栏，harness StatsPills 风格）--- */
.stats-pills{display:inline-flex;align-items:center;gap:4px}
.stat-pill{display:inline-flex;align-items:center;gap:4px;padding:1px 8px;border-radius:var(--radius-sm);background:transparent;color:var(--muted);font-size:11.5px;font-variant-numeric:tabular-nums;white-space:nowrap;line-height:18px}
.stat-pill svg{width:12px;height:12px;flex:none}
.stat-pill[data-kind="tokens"]{color:var(--accent)}
.stat-pill[data-kind="time"]{color:var(--ink-soft)}
.stat-pill[data-kind="ops"]{color:var(--sage-text)}
/* --- compaction 压缩通知条 --- */
.compact-notice{display:flex;align-items:center;gap:8px;padding:6px 12px;margin:4px 0;background:var(--accent-soft);border:1px solid var(--accent-border);border-radius:var(--radius-sm);font-size:12px;color:var(--accent-text)}
.compact-notice svg{width:14px;height:14px;flex:none}
.compact-notice-text{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cp-section-content .cp-section-header{background:var(--sage-soft)}
.cp-section-content .cp-section-label,.cp-section-content .cp-section-icon{color:var(--sage-text)}
/* ★3.1.44 默认展开正文：去掉折叠条后正文直接平铺，收敛外层 margin 与 body 顶部 padding */
.cp-section-content.cp-section-flat{margin:0}
.cp-section-content.cp-section-flat .cp-section-body{padding:2px 4px 4px 6px}
.cp-section-code .cp-section-body{font-family:var(--font-mono);font-size:.96em;background:var(--surface-soft);border:1px solid var(--line-soft);border-radius:8px;margin:4px 4px 6px 6px;padding:8px 8px;tab-size:2;overflow-x:auto}
.cp-section-opblock .cp-section-header{background:var(--accent-soft)}
.cp-section-opblock .cp-section-label,.cp-section-opblock .cp-section-icon{color:var(--accent-text)}
.cp-opblock-pre{font-family:var(--font-mono);font-size:.96em;background:var(--surface-soft);border:1px solid var(--accent-border);border-radius:8px;margin:4px 4px 6px 6px;padding:8px 8px;tab-size:2;overflow-x:auto;white-space:pre-wrap;word-break:break-word;color:var(--ink-soft)}
/* ===== think 标签前后短正文：内联显示，不折叠 ===== */
.cp-inline-text{padding:2px 6px 6px}
.cp-inline-text p:last-child{margin-bottom:0}
/* ===== think 标签折叠：低对比灰色，默认收起 ===== */
.cp-section-think .cp-section-header{background:var(--surface-sink)}
.cp-section-think .cp-section-label,.cp-section-think .cp-section-icon{color:var(--muted)}
.cp-section-think .cp-section-body{font-size:.94em;line-height:1.7;color:var(--ink-soft)}
/* ===== 执行结果卡片（失败置顶，红色高亮）===== */
.cp-section-execnotes .cp-section-header{background:var(--terra-soft)}
.cp-section-execnotes .cp-section-label,
.cp-section-execnotes .cp-section-icon{color:var(--terra-text)}
.cp-section-execnotes .cp-section-body{
  font-family:var(--font-mono);font-size:.94em;line-height:1.6;
  background:var(--surface-soft);border:1px solid var(--line-soft);
  border-radius:8px;margin:4px 4px 6px 6px;padding:8px 10px;
}
.cp-section-execnotes .exec-line{padding:2px 0;word-break:break-word}
.cp-section-execnotes .exec-fail{
  color:var(--terra-text);font-weight:600;
  background:var(--terra-soft);border-left:3px solid var(--terra);
  padding:4px 8px;border-radius:0 6px 6px 0;margin:4px 0;
}
.cp-section-execnotes .exec-warn{
  color:var(--amber-text);font-weight:500;
  background:var(--amber-soft);border-left:3px solid var(--amber);
  padding:4px 8px;border-radius:0 6px 6px 0;margin:4px 0;
}
.cp-section-execnotes .exec-ok{color:var(--sage-text)}
.cp-section-execnotes .exec-title{color:var(--ink);font-weight:700;margin-top:2px}

/* ===== Work Toast 顶部工作提示 ===== */
.work-toast-layer{position:fixed;top:56px;left:50%;transform:translateX(-50%);width:min(340px,calc(100% - 32px));display:flex;flex-direction:column;gap:8px;z-index:200;pointer-events:none}
.shortcut-help{position:fixed;inset:0;z-index:260;display:flex;align-items:center;justify-content:center;padding:16px}
.shortcut-help .sh-backdrop{position:absolute;inset:0;background:rgba(27,27,28,.45);backdrop-filter:blur(2px);animation:modal-fade .18s ease}
.shortcut-help .sh-panel{position:relative;width:min(400px,calc(100% - 32px));background:var(--surface);border:1px solid var(--line);border-radius:var(--radius);box-shadow:var(--shadow-lg);overflow:hidden;animation:modal-pop .18s cubic-bezier(.2,.9,.3,1.2)}
.shortcut-help .sh-head{display:flex;align-items:center;justify-content:space-between;padding:12px 14px;border-bottom:1px solid var(--line);font-weight:600;color:var(--ink);font-size:.95em}
.shortcut-help .sh-close{display:flex;align-items:center;justify-content:center;width:26px;height:26px;border:1px solid var(--line);border-radius:50%;background:var(--surface);color:var(--muted);cursor:pointer;transition:all .15s}
.shortcut-help .sh-close:hover{color:var(--terra);border-color:var(--terra-soft);transform:scale(1.08)}
.shortcut-help .sh-body{padding:10px 14px;max-height:min(60vh,380px);overflow-y:auto;display:flex;flex-direction:column;gap:6px}
.shortcut-help .sh-row{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:6px 8px;border-radius:var(--radius-sm);background:var(--surface-soft);font-size:.84em}
.shortcut-help .sh-row:hover{background:var(--accent-soft)}
.shortcut-help .sh-keys{display:flex;align-items:center;gap:3px;flex-shrink:0}
.shortcut-help .sh-desc{color:var(--ink-soft);text-align:right;line-height:1.5}
.shortcut-help .sh-foot{padding:9px 14px;border-top:1px solid var(--line);color:var(--muted);font-size:.76em;text-align:center}
.work-toast{display:flex;align-items:center;gap:10px;padding:12px 16px;border-radius:var(--radius);border:1px solid var(--line);background:var(--surface);color:var(--ink);box-shadow:var(--shadow-card);backdrop-filter:blur(8px);opacity:0;transform:translateY(-8px);transition:opacity .24s ease,transform .24s ease}
.work-toast.show{opacity:1;transform:translateY(0)}
.work-toast.is-working{border-color:var(--accent-border);background:color-mix(in srgb,var(--surface) 84%,var(--accent-soft));color:var(--accent-text)}
.work-toast.is-done{border-color:var(--sage-border);background:color-mix(in srgb,var(--surface) 84%,var(--sage-soft));color:var(--sage-text)}
.work-toast .wt-icon{width:18px;height:18px;flex-shrink:0}
.work-toast .wt-text{flex:1;font-size:.85em;font-weight:500}

/* ===== 工作区下拉菜单 ===== */
.ws-dropdown-wrap{position:relative;display:inline-block}
.ws-dropdown{position:absolute;top:100%;left:0;margin-top:4px;min-width:200px;max-height:480px;overflow-y:auto;background:var(--surface);border:1px solid var(--line);border-radius:var(--radius);box-shadow:var(--shadow-float);z-index:150;padding:4px 0;opacity:0;transform:translateY(-4px);pointer-events:none;transition:opacity .18s ease,transform .18s ease}
.ws-dropdown.show{opacity:1;transform:translateY(0);pointer-events:auto}
/* ★用户要求（竖屏工作区打不开修复）：工作区下拉在竖屏改为底部抽屉（fixed 定位）——
   必须写在本基类之后，否则会被上面 position:absolute/top:100% 覆盖；fixed 脱离
   topbar-right 横向滚动容器（overflow 会裁剪 absolute 弹层），竖屏全宽弹出 */
@media(max-width:768px){
  .topbar .ws-dropdown{position:fixed;top:auto;left:10px;right:10px;bottom:calc(10px + env(safe-area-inset-bottom,0px));min-width:0;max-height:56vh;margin-top:0;transform:translateY(10px);border-radius:var(--radius)}
  .topbar .ws-dropdown.show{transform:translateY(0)}
}
.ws-dropdown-section{padding:6px 14px 4px;font-size:.68em;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:var(--muted)}
.ws-dropdown-divider{height:1px;background:var(--line-soft);margin:4px 0}
.ws-dropdown-item{display:flex;align-items:center;gap:8px;width:100%;padding:8px 14px;border:0;background:transparent;font:inherit;font-size:.82em;color:var(--ink-soft);cursor:pointer;text-align:left;transition:background .12s;border-radius:0}
.ws-dropdown-item:hover{background:var(--surface-sink);color:var(--ink)}
.ws-dropdown-item.active{color:var(--accent-deep);background:var(--accent-soft)}
.ws-dropdown-item svg{width:15px;height:15px;flex-shrink:0;opacity:.7}
.ws-dropdown-item:hover svg{opacity:1}
.ws-dropdown-item .ws-item-badge{margin-left:auto;font-size:.72em;padding:1px 6px;border-radius:4px;background:var(--accent-soft);color:var(--accent-deep)}
.ws-dropdown-item .ws-item-badge.done{background:var(--sage-soft);color:var(--sage-text)}
/* 工作区下拉中的字体控件展开栏 */
.ws-font-expand{padding:8px 14px 10px;background:var(--surface-soft);border-top:1px solid var(--line-soft);border-bottom:1px solid var(--line-soft);margin:2px 0}
.ws-font-expand .ws-font-header{display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;cursor:pointer;user-select:none;font-size:.78em;color:var(--ink-soft);font-weight:600}
.ws-font-expand .ws-font-header:hover{color:var(--accent-deep)}
.ws-font-expand .ws-font-arrow{display:inline-block;transition:transform .15s;font-size:.9em;margin-left:4px}
.ws-font-expand.collapsed .ws-font-arrow{transform:rotate(-90deg)}
.ws-font-expand.collapsed .ws-font-body{display:none}
.ws-font-body{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.ws-font-ctrl{display:inline-flex;align-items:center;gap:3px;background:var(--surface);border:1px solid var(--line);border-radius:8px;padding:2px 4px}
.ws-font-ctrl .ws-font-btn{height:26px;width:26px;font-size:.74em;font-weight:700;padding:0;color:var(--ink-soft);border:1px solid var(--line-soft);background:var(--surface-soft);border-radius:6px;cursor:pointer;font-family:inherit;transition:all .15s}
.ws-font-ctrl .ws-font-btn:hover:not(:disabled){background:var(--surface);color:var(--accent-deep);border-color:var(--accent-border)}
.ws-font-ctrl .ws-font-btn:disabled{opacity:.4;cursor:not-allowed}
.ws-font-ctrl .ws-font-size-label{font-size:.72em;color:var(--ink-soft);min-width:40px;text-align:center;font-weight:600}

/* ===== 手机竖版顶栏：始终保持单行，绝不换行；顶栏字号基准已固定14px，不随应用字体缩放变化 =====
   欢迎页顶栏无 .topbar--main 修饰类，不受以下规则影响 */
@media(max-width:560px){
  .topbar--main{flex-wrap:nowrap;gap:8px;padding:0 12px}
  .topbar--main .topbar-left{gap:6px;flex:0 1 auto;min-width:0}
  /* ★修复（竖屏超长滚动）：右侧按钮保留全部文字，超长时横向滚动（不挤压不裁切），
     滚动条隐藏保持美观；各按钮 flex-shrink 保持默认，由容器滚动承载溢出 */
  .topbar--main .topbar-right{gap:4px;margin-left:auto;flex-shrink:1;min-width:0;overflow-x:auto;-webkit-overflow-scrolling:touch;scrollbar-width:none}
  .topbar--main .topbar-right::-webkit-scrollbar{display:none}
  /* 长副标题隐藏（分隔符已移入span内一并隐藏），Tab按钮已表达当前模式 */
  .topbar--main h1 span{display:none}
  .topbar--main h1{flex:0 1 auto;min-width:0;overflow:hidden}
  /* Tab 切换器收紧，保持 ≥32px 触摸高度 */
  .topbar--main .tab-switcher{padding:3px 6px;gap:2px}
  .topbar--main .tab-btn{padding:6px 10px;gap:5px}
  /* ★修复：工作区按钮不再收为纯图标（保留文字），与全局一致 38px/13px */
  .topbar--main #wsMenuWrap .icon-btn{width:auto;height:38px;padding:0 13px;font-size:13px;gap:6px}
  .topbar--main #wsMenuWrap .icon-btn svg{width:16px;height:16px;flex-shrink:0}
  .topbar--main .phase{padding:4px 10px}
  /* ★v204 修复：移动端 StatsPills 收为单个胶囊，只显示token数 */
  .topbar--main .stats-pills{gap:2px}
  .topbar--main .stats-pills .stat-pill:not(:first-child){display:none}
  .topbar--main .stats-pills .stat-pill:first-child{padding:2px 6px;font-size:10px}
  /* ★用户要求：竖屏权限模式/写卡风格恢复为文字按钮（与回溯/压缩同款胶囊），不再收成圆点 */
  .topbar--main .perm-select{height:38px;padding:0 13px;font-size:13px;gap:6px;min-width:auto;justify-content:center;border-radius:999px}
  .topbar--main .perm-select #permLabel{display:inline}
  .topbar--main .persona-select{height:38px;padding:0 13px;font-size:13px;gap:6px;min-width:auto;justify-content:center;border-radius:999px}
  .topbar--main .persona-select #personaLabel{display:inline}
  /* ★用户要求：竖屏顶栏图标按钮与全局一致——38px 高、13px 字，不再缩小 */
  .topbar--main .icon-btn.icon-btn-square{height:38px;padding:0 13px;font-size:13px}
  /* ★v204 修复：关闭按钮禁止收缩，保证可见 */
  .topbar--main #closeBtn{flex-shrink:0}
}
/* 窄屏竖版（≤480px，主流手机）：标题文字让位，仅留18px品牌图标槽，保证单行宽松不挤 */
@media(max-width:480px){
  .topbar--main{gap:4px;padding:0 8px}
  .topbar--main .topbar-left{gap:0}
  .topbar--main h1{flex:0 0 auto;width:18px;gap:0;font-size:0;overflow:hidden}
  .topbar--main .topbar-right{gap:3px}
  .topbar--main .tab-switcher{padding:3px 5px;gap:2px}
  .topbar--main .tab-btn{padding:6px 8px;gap:4px}
  .topbar--main .phase{padding:4px 7px;font-size:11px}
  /* ★用户要求：≤480px 按钮跟随全局 38px 加大，超长由横向滚动承载 */
  .topbar--main .ws-dropdown-wrap .icon-btn,
  .topbar--main .icon-btn.icon-btn-square{height:38px;padding:0 13px;font-size:13px}
  /* ★用户要求：≤480px perm/persona 保留文字按钮样式 */
  .topbar--main .perm-select,
  .topbar--main .persona-select{min-width:auto;height:38px;padding:0 13px;font-size:13px}
  .topbar--main .stats-pills .stat-pill:first-child{padding:1px 4px;font-size:9px}
}
/* ===== v203 八件套样式 ===== */
.persona-select{display:inline-flex;align-items:center;gap:4px;padding:3px 8px;border-radius:var(--radius-sm);background:var(--surface-soft);border:1px solid var(--line-soft);font-size:11.5px;color:var(--ink-soft);cursor:pointer;transition:all .15s ease;white-space:nowrap}
.persona-select:hover{color:var(--accent);border-color:var(--accent-border)}
.persona-select[data-persona="rigorous"]{color:var(--sage-text)}
.persona-select[data-persona="creative"]{color:var(--amber-text)}
.persona-select[data-persona="minimal"]{color:var(--muted)}
.persona-select[data-persona="detailed"]{color:var(--accent)}
.ask-user-card{margin:8px 0;border:1px solid var(--accent-border);border-radius:var(--radius);overflow:hidden;background:var(--surface)}
.ask-user-head{display:flex;align-items:center;gap:8px;padding:8px 12px;background:var(--accent-soft);font-size:13px;font-weight:600;color:var(--accent-text)}
.ask-user-body{padding:10px 12px;display:flex;flex-direction:column;gap:10px}
.ask-user-q{display:flex;flex-direction:column;gap:6px}
.ask-user-qheader{font-size:11px;color:var(--muted);font-weight:600;text-transform:uppercase;letter-spacing:.5px}
.ask-user-qtext{font-size:13.5px;color:var(--ink);line-height:1.5}
.ask-user-options{display:flex;flex-wrap:wrap;gap:6px}
.ask-user-opt{padding:5px 12px;border-radius:var(--radius-sm);border:1px solid var(--line);background:var(--surface);font-size:12.5px;color:var(--ink-soft);cursor:pointer;transition:all .15s ease}
.ask-user-opt:hover{border-color:var(--accent);color:var(--accent);background:var(--accent-soft)}
.ask-user-opt.selected{background:var(--accent);color:#fff;border-color:var(--accent)}
.ask-user-opt.answered{opacity:.5;cursor:default}
.ask-user-input-wrap{display:flex}
.ask-user-input{flex:1;padding:6px 10px;border:1px solid var(--line);border-radius:var(--radius-sm);font-size:13px;background:var(--surface);color:var(--ink);outline:none}
.ask-user-input:focus{border-color:var(--accent)}
.ask-user-card.answered-all .ask-user-head{background:var(--sage-soft);color:var(--sage-text)}
/* ★v207 plan-mode：执行计划卡（复用 ask-user 主样式 + 专属子样式） */
.plan-overview{font-size:13px;color:var(--ink);line-height:1.5;padding:6px 10px;background:var(--surface-soft);border-radius:var(--radius-sm);border:1px solid var(--line-soft)}
.plan-steps{display:flex;flex-direction:column;gap:6px}
.plan-step{display:flex;align-items:baseline;gap:8px;font-size:12.5px;padding:5px 8px;border-radius:var(--radius-sm);background:var(--surface-soft);border-left:3px solid var(--line-soft);flex-wrap:wrap}
.plan-step-idx{color:var(--muted);font-variant-numeric:tabular-nums}
.plan-step-act{font-weight:600;color:var(--accent-text);background:var(--accent-soft);padding:0 6px;border-radius:4px}
.plan-step-target{color:var(--ink);font-weight:500}
.plan-step-risk{font-size:11px;padding:0 6px;border-radius:4px}
.plan-step-risk.risk-低{background:#d1fae5;color:#065f46}
.plan-step-risk.risk-中{background:#fef3c7;color:#92400e}
.plan-step-risk.risk-高{background:#fee2e2;color:#991b1b}
.plan-step-summary{flex-basis:100%;color:var(--muted);font-size:12px}
.plan-actions{display:flex;gap:8px;padding-top:4px}
.plan-btn{padding:7px 14px;border-radius:var(--radius-sm);font-size:13px;font-weight:600;cursor:pointer;border:1px solid var(--line);background:var(--surface);transition:all .15s ease}
.plan-btn.plan-approve{background:var(--accent);color:#fff;border-color:var(--accent)}
.plan-btn.plan-approve:hover{opacity:.9}
.plan-btn.plan-cancel{color:var(--ink-soft)}
.plan-btn.plan-cancel:hover{border-color:#f87171;color:#dc2626}
.plan-btn:disabled{opacity:.5;cursor:default}
.workspace-changes{margin:6px 0;border:1px solid var(--line-soft);border-radius:var(--radius-sm);overflow:hidden}
.wc-head{display:flex;align-items:center;gap:6px;padding:6px 10px;background:var(--surface-soft);font-size:12.5px;color:var(--ink-soft)}
.wc-title{font-weight:500}
.wc-body{padding:6px 10px;display:flex;flex-direction:column;gap:3px}
.wc-item{display:flex;align-items:center;gap:8px;font-size:12px}
.wc-label{flex:1;color:var(--ink-soft)}
.wc-count{color:var(--muted);font-variant-numeric:tabular-nums}
.wc-diff{font-weight:600;font-variant-numeric:tabular-nums}
.wc-diff.wc-add{color:var(--sage-text)}
.wc-diff.wc-del{color:var(--terra-text)}
.wc-diff.wc-same{color:var(--muted)}
.turn-navigator-wrap{position:absolute;right:0;top:50px;bottom:60px;width:140px;overflow-y:auto;z-index:10;opacity:0;transition:opacity .2s ease;pointer-events:none}
.turn-navigator-wrap:hover{opacity:1;pointer-events:auto}
.turn-navigator{background:var(--surface);border:1px solid var(--line-soft);border-radius:var(--radius-sm);padding:6px;box-shadow:var(--shadow-card)}
.tn-head{display:flex;align-items:center;gap:6px;padding:4px 6px 8px;font-size:11.5px;color:var(--muted);border-bottom:1px solid var(--line-soft);margin-bottom:4px}
.tn-title{font-weight:600;flex:1}
.tn-count{font-variant-numeric:tabular-nums}
.tn-body{display:flex;flex-direction:column;gap:2px}
.tn-item{display:flex;align-items:center;gap:6px;padding:4px 6px;border-radius:4px;cursor:pointer;font-size:11px;color:var(--ink-soft);transition:background .1s ease}
.tn-item:hover{background:var(--accent-soft);color:var(--accent)}
.tn-num{flex:none;font-weight:600;color:var(--muted);font-variant-numeric:tabular-nums}
.tn-text{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.turn-usage-panel{margin:6px 0;border:1px solid var(--line-soft);border-radius:var(--radius-sm);overflow:hidden}
.tup-head{display:flex;align-items:center;gap:6px;padding:6px 10px;background:var(--surface-soft);font-size:12.5px;color:var(--ink-soft)}
.tup-title{font-weight:500}
.tup-body{padding:6px 10px;display:flex;flex-direction:column;gap:2px}
.tup-row{display:flex;justify-content:space-between;font-size:12px;color:var(--ink-soft)}
.tup-row span:last-child{font-weight:600;font-variant-numeric:tabular-nums;color:var(--ink)}
.running-status{position:absolute;top:50px;left:50%;transform:translateX(-50%);padding:4px 12px;background:var(--surface);border:1px solid var(--line-soft);border-radius:12px;font-size:11.5px;color:var(--muted);z-index:20;pointer-events:none;opacity:0;transition:opacity .2s ease}
.running-status.show{opacity:1}

/* ============================================================================
 * ★v226 设计系统覆盖层（Design System v2）
 * 目的：把"功能堆叠的工具界面"收敛成"成熟的创作工作台"。
 * 原则：①一个主色 + 中性灰面 ②字号/间距/圆角/阴影四套刻度 ③取消渐变、发光、hover 位移
 *      ④信息密度靠留白而不是小字号 ⑤主要动作唯一、次要动作收进浮层
 * 说明：本层写在所有历史样式之后，只覆盖不删除——旧规则仍在，便于逐块回退。
 * ========================================================================== */
:root{
  /* 字号阶梯（唯一来源：全站不再出现 .68em/.72em/.78em… 的散乱字号） */
  --fs-xs:calc(11px * var(--app-font-scale,1));
  --fs-sm:calc(12px * var(--app-font-scale,1));
  --fs-md:calc(13px * var(--app-font-scale,1));
  --fs-base:calc(14px * var(--app-font-scale,1));
  --fs-lg:calc(16px * var(--app-font-scale,1));
  --fs-xl:calc(20px * var(--app-font-scale,1));
  /* 间距刻度 4 / 8 / 12 / 16 / 24 / 32 */
  --sp-1:4px; --sp-2:8px; --sp-3:12px; --sp-4:16px; --sp-5:24px; --sp-6:32px;
  /* 圆角与阴影层级（只保留三档，取消彩色发光） */
  --rd-sm:6px; --rd-md:10px; --rd-lg:14px;
  --el-1:0 1px 2px rgba(16,24,40,.05);
  --el-2:0 4px 12px rgba(16,24,40,.08);
  --el-3:0 16px 40px rgba(16,24,40,.16);
  --canvas:#f7f8fa;
  --hairline:rgba(16,24,40,.08);
}
:root[data-theme="dark"]{--canvas:#141416;--hairline:rgba(255,255,255,.09);--el-1:0 1px 2px rgba(0,0,0,.4);--el-2:0 4px 12px rgba(0,0,0,.45);--el-3:0 16px 40px rgba(0,0,0,.6)}
body{background:var(--canvas);font-size:var(--fs-base);letter-spacing:.005em}
.app{background:var(--canvas)}

/* ---------- 顶栏：只留品牌 / 阶段 / 更多 / 关闭 ---------- */
.topbar{min-height:52px;padding:0 var(--sp-4);background:var(--surface);border-bottom:1px solid var(--hairline);gap:var(--sp-2)}
.topbar::after{display:none}
.topbar h1{font-size:var(--fs-base);font-weight:600;color:var(--ink);gap:8px;letter-spacing:0}
.topbar h1 .topbar-ic{color:var(--accent);filter:none}
.topbar h1 span{font-size:var(--fs-xs)!important;color:var(--muted)!important;font-weight:400!important;margin-left:6px!important}
.topbar .phase{font-size:var(--fs-xs);font-weight:500;color:var(--muted);background:var(--surface-soft);border:1px solid transparent;box-shadow:none;padding:3px 9px;border-radius:999px;letter-spacing:0}
.topbar .phase:hover{border-color:var(--hairline);box-shadow:none}
.topbar .phase.is-done{color:var(--sage-text);background:var(--sage-soft);border-color:transparent}
.topbar .icon-btn,.topbar .trace-btn,.topbar .icon-btn.icon-btn-square{
  height:32px;padding:0 10px;font-size:var(--fs-md);border:1px solid transparent;background:transparent;
  color:var(--ink-soft);border-radius:var(--rd-sm);box-shadow:none;gap:5px;font-weight:500
}
.topbar .icon-btn svg,.topbar .trace-btn svg{width:16px;height:16px}
.topbar .icon-btn:hover:not(:disabled),.topbar .trace-btn:hover{background:var(--surface-soft);color:var(--ink);border-color:transparent;transform:none;box-shadow:none}
.topbar .icon-btn:active:not(:disabled){transform:none}
.topbar #closeBtn:hover{background:var(--terra-soft);color:var(--terra-text)}
.topbar .perm-select,.topbar .persona-select{height:32px;font-size:var(--fs-md);padding:0 10px;background:transparent;border-color:transparent}
.topbar .perm-select:hover,.topbar .persona-select:hover{background:var(--surface-soft);border-color:transparent}
.topbar-right{overflow:visible!important;gap:var(--sp-1);flex-wrap:nowrap}

/* 「更多」浮层：所有次要功能的家 */
.more-wrap{position:relative;display:inline-flex}
.more-menu{position:absolute;top:calc(100% + 8px);right:0;z-index:180;width:300px;max-height:min(72vh,560px);overflow-y:auto;
  background:var(--surface);border:1px solid var(--hairline);border-radius:var(--rd-lg);box-shadow:var(--el-3);
  padding:6px;display:none}
.more-menu.show{display:block;animation:modal-pop .14s ease}
.mm-label{font-size:var(--fs-xs);font-weight:600;color:var(--muted);letter-spacing:.04em;padding:10px 10px 4px;text-transform:uppercase}
.mm-sep{height:1px;background:var(--hairline);margin:6px 4px}
.mm-item{display:flex;align-items:center;gap:10px;width:100%;height:36px;padding:0 10px;border:none;background:transparent;
  border-radius:var(--rd-sm);color:var(--ink-soft);font-size:var(--fs-md);font-family:inherit;cursor:pointer;text-align:left}
.mm-item:hover{background:var(--surface-soft);color:var(--ink)}
.mm-item .mm-item-hint{margin-left:auto;font-size:var(--fs-xs);color:var(--muted)}
.mm-item svg{width:16px;height:16px;opacity:.8}
/* ★v3.1.24 菜单开关激活态（默认展开正文 / 显示思考内容 / 流式传输共用） */
.mm-item[aria-pressed="true"],.mm-item.is-active{background:var(--accent-soft);color:var(--accent-deep);font-weight:600}
.mm-item[aria-pressed="true"] svg,.mm-item.is-active svg{opacity:1;color:var(--accent-deep)}
.mm-item[aria-pressed="true"]::after,.mm-item.is-active::after{content:'✓';margin-left:auto;font-size:13px;font-weight:800;color:var(--accent-deep)}
.mm-field{display:flex;align-items:center;gap:8px;padding:2px 10px 6px}
.mm-field-label{font-size:var(--fs-sm);color:var(--ink-soft);white-space:nowrap}
.mm-field input{flex:1;min-width:0;height:30px;padding:0 8px;border:1px solid var(--hairline);border-radius:var(--rd-sm);
  background:var(--surface-soft);color:var(--ink);font:inherit;font-size:var(--fs-sm);outline:none}
.mm-field input:focus{border-color:var(--accent,#2a6fd1)}
#moreMenu .perm-select,#moreMenu .persona-select{display:flex;justify-content:space-between;width:100%;height:36px;margin:0;padding:0 10px;
  background:transparent;border:1px solid transparent;border-radius:var(--rd-sm);font-size:var(--fs-md);color:var(--ink-soft)}
#moreMenu .perm-select:hover,#moreMenu .persona-select:hover{background:var(--surface-soft);border-color:transparent}
#moreMenu .stats-pills{display:flex;gap:6px;padding:4px 10px 8px;flex-wrap:wrap}
#moreMenu .stat-pill{font-size:var(--fs-xs);padding:2px 8px;background:var(--surface-soft);border:none}
/* 工作区在浮层内展开为行内列表（不再二次浮层） */
#moreMenu .ws-dropdown-wrap{display:block;width:100%}
#moreMenu #wsMenuBtn{display:flex;width:100%;justify-content:flex-start;height:36px}
#moreMenu .ws-dropdown{position:static;display:none;opacity:1;transform:none;pointer-events:auto;box-shadow:none;border:none;
  border-radius:0;padding:2px 0 4px;margin:0;max-height:none;overflow:visible;background:transparent}
#moreMenu .ws-dropdown.show{display:block}
#moreMenu .ws-dropdown-item{border-radius:var(--rd-sm);font-size:var(--fs-md);padding:7px 10px}
#moreMenu .ws-dropdown-section{font-size:var(--fs-xs);padding:8px 10px 2px}
#moreMenu .ws-font-expand{border-radius:var(--rd-sm);background:var(--surface-soft)}

/* ---------- 上下文条：从"彩色胶囊墙"降为一行安静的导航 ---------- */
.ctx-bar{min-height:40px;padding:6px var(--sp-4);background:var(--surface);border-bottom:1px solid var(--hairline);gap:var(--sp-2)}
.ctx-bar::after{display:none}
.ctx-stage{background:transparent;border:none;box-shadow:none;padding:0;font-size:var(--fs-sm);color:var(--muted)}
.ctx-stage strong{color:var(--ink-soft);font-weight:600}
.ctx-actions{gap:6px}
.ctx-mod{background:transparent;border:1px solid var(--hairline);border-radius:var(--rd-sm);padding:4px 9px;font-size:var(--fs-sm);color:var(--ink-soft);font-weight:500}
.ctx-mod:hover:not(:disabled){background:var(--surface-soft);border-color:var(--hairline);color:var(--ink);transform:none;box-shadow:none}
.ctx-mod.done{background:transparent;border-color:var(--sage-border);color:var(--sage-text)}
.ctx-mod.prog{background:transparent;border-color:var(--amber-border);color:var(--amber-text)}
.ctx-chip{background:transparent;border:1px solid var(--hairline);font-size:var(--fs-sm);padding:4px 9px;color:var(--muted)}

/* ---------- 对话区：单列阅读流 ---------- */
.chat-panel{background:var(--canvas);border-right:1px solid var(--hairline)}
.chat-scroll-wrap{position:relative;flex:1 1 0;min-height:0;display:flex;flex-direction:column}
.chat-messages{flex:1 1 0;overflow-y:auto;padding:var(--sp-5) var(--sp-4) var(--sp-2);scroll-behavior:smooth}
.chat-msg{display:flex;flex-direction:row;align-items:flex-start;gap:10px;width:100%;max-width:860px;margin:0 auto var(--sp-5);padding:0}
.chat-msg.user{flex-direction:row-reverse;align-items:flex-start}
.chat-msg .avatar-row{display:flex;flex-direction:column;align-items:center;gap:2px;flex-shrink:0;width:30px}
.chat-msg.user .avatar-row{flex-direction:column}
.chat-msg .avatar{width:28px;height:28px;border-radius:50%;font-size:var(--fs-sm);background:var(--surface-soft);color:var(--ink-soft)}
.chat-msg .avatar svg{width:15px;height:15px}
.chat-msg.assistant .avatar{background:var(--accent-soft);color:var(--accent-deep)}
.chat-msg .avatar.avatar-letter{font-size:var(--fs-xs);font-weight:600;letter-spacing:0}
.msg-body{flex:1;min-width:0;display:flex;flex-direction:column;gap:3px}
.chat-msg.user .msg-body{align-items:flex-end}
.chat-msg .bubble{max-width:100%;padding:0;border:none;background:transparent;box-shadow:none;
  font-size:var(--fs-base);line-height:1.78;color:var(--ink);word-break:break-word}
.chat-msg.assistant .bubble{width:100%;max-width:100%;padding:0;background:transparent;border:none;box-shadow:none;font-size:var(--fs-base)}
.chat-msg.user .bubble{width:auto;max-width:min(92%,760px);padding:10px 15px;background:var(--surface-soft);
  border:1px solid var(--hairline);border-radius:var(--rd-lg);border-bottom-right-radius:6px;box-shadow:none;font-size:var(--fs-base)}
.chat-msg .bubble b{color:inherit;font-weight:650}
.chat-msg .bubble h2{font-size:var(--fs-lg);margin:var(--sp-3) 0 var(--sp-1);border:none;color:var(--ink);font-weight:650}
.chat-msg .bubble h3{font-size:var(--fs-base);margin:var(--sp-3) 0 4px;color:var(--ink);font-weight:650}
.chat-msg .bubble code{font-size:.92em;background:var(--surface-soft);padding:1px 5px;border-radius:4px;color:var(--ink)}
.chat-msg .bubble pre{background:var(--surface-soft);border:1px solid var(--hairline);border-radius:var(--rd-sm);padding:var(--sp-3);
  font-size:var(--fs-sm);line-height:1.6;max-height:420px}
/* v227 代码块复制按钮 */
.chat-msg .bubble pre.code-block{position:relative;padding-right:40px}
.chat-msg .bubble .code-copy-btn{position:absolute;top:6px;right:6px;display:inline-flex;align-items:center;justify-content:center;
  width:26px;height:26px;border:1px solid var(--hairline);border-radius:var(--rd-sm);background:var(--surface);color:var(--muted);
  cursor:pointer;opacity:0;transition:opacity .12s ease,color .12s ease;font-family:inherit}
.chat-msg .bubble pre.code-block:hover .code-copy-btn{opacity:1}
.chat-msg .bubble .code-copy-btn:hover{color:var(--accent);border-color:var(--accent-border)}
.chat-msg .bubble .code-copy-btn svg{width:13px;height:13px}
.chat-msg .bubble .code-copy-btn.copied{color:var(--sage-text);border-color:var(--sage-border)}
.chat-msg .bubble blockquote{border-left:2px solid var(--line);background:transparent;padding:2px 12px;border-radius:0}
.chat-msg .bubble table{font-size:var(--fs-sm)}
.chat-msg .bubble th{background:var(--surface-soft);font-weight:600}
.msg-edit-btn,.msg-copy-btn{width:24px;height:24px;border:none;background:transparent;box-shadow:none;opacity:0;transition:opacity .12s ease}
.msg-edit-btn svg,.msg-copy-btn svg{width:13px;height:13px}
.chat-msg:hover .msg-edit-btn,.chat-msg:hover .msg-copy-btn{opacity:1}
.msg-edit-btn:hover,.msg-copy-btn:hover{background:var(--surface-soft);transform:none;color:var(--ink-soft)}
.msg-edit-btn:hover{color:var(--accent)}
.msg-copy-btn:hover{color:var(--sage-text)}
.chat-msg .msg-time{font-size:var(--fs-xs);color:var(--muted);opacity:.7;margin-top:2px}
.msg-edit-btn,.msg-copy-btn{opacity:0}
@media(pointer:coarse){.msg-edit-btn,.msg-copy-btn{opacity:.75}}
.chat-msg:last-child{animation:cwMsgIn .22s cubic-bezier(.2,.8,.3,1)}
@keyframes cwMsgIn{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
.chat-msg .msg-quick-ops{opacity:0;gap:2px;margin-top:2px}
.chat-msg:hover .msg-quick-ops{opacity:1}
.chat-msg .msg-qop{border:none;background:transparent;padding:3px 6px;border-radius:var(--rd-sm);font-size:var(--fs-xs);color:var(--muted)}
.chat-msg .msg-qop:hover{background:var(--surface-soft);color:var(--ink-soft);border:none}
/* ---------- ★v329.41 气泡点按特效 + 气泡下操作条（修改/复制/撤回/重试）---------- */
.chat-msg .bubble{position:relative;cursor:default}
.chat-msg .bubble.cw-bubble-tap{animation:cwBubbleTap .34s cubic-bezier(.2,.8,.3,1)}
@keyframes cwBubbleTap{0%{transform:scale(1)}20%{transform:scale(.982)}58%{transform:scale(1.004)}100%{transform:scale(1)}}
.cw-tap-ripple{position:absolute;border-radius:50%;pointer-events:none;z-index:0;transform:translate(-50%,-50%) scale(.18);
  background:radial-gradient(circle,rgba(65,118,230,.30) 0%,rgba(65,118,230,.10) 58%,transparent 72%);
  animation:cwRipple .55s ease-out forwards}
@keyframes cwRipple{60%{opacity:.85}to{transform:translate(-50%,-50%) scale(1);opacity:0}}
.chat-msg .msg-actions{display:flex;align-items:center;gap:1px;margin-top:0;padding:0 5px;align-self:flex-start;
  width:max-content;max-width:100%;border:1px solid var(--hairline);border-radius:999px;background:var(--surface);
  max-height:0;overflow:hidden;opacity:0;visibility:hidden;transform:translateY(-4px) scale(.97);pointer-events:none;box-shadow:none;
  transition:max-height .24s cubic-bezier(.2,.8,.3,1),opacity .16s ease,transform .22s cubic-bezier(.2,.8,.3,1),margin-top .2s ease,padding .2s ease}
html[data-theme="dark"] .chat-msg .msg-actions{background:var(--surface-soft)}
.chat-msg.user .msg-actions{align-self:flex-end}
.chat-msg[data-actions="1"] .msg-actions{opacity:1;visibility:visible;transform:none;pointer-events:auto;
  max-height:46px;overflow:visible;margin-top:5px;padding:3px 5px;box-shadow:0 6px 20px rgba(27,27,28,.09)}
html[data-theme="dark"] .chat-msg[data-actions="1"] .msg-actions{box-shadow:0 6px 20px rgba(0,0,0,.45)}
.msg-act{display:inline-flex;align-items:center;gap:4px;border:none;background:transparent;color:var(--ink-soft);
  font:inherit;font-size:var(--fs-xs);font-weight:500;padding:5px 9px;border-radius:999px;cursor:pointer;white-space:nowrap;
  transition:background .14s ease,color .14s ease,transform .1s ease}
.msg-act svg{width:12px;height:12px;opacity:.8;flex:0 0 auto}
.msg-act:hover{background:var(--surface-soft);color:var(--ink)}
.msg-act:active{transform:scale(.96)}
.msg-act.is-danger:hover{background:var(--terra-soft);color:var(--terra-text)}
.msg-act-sep{width:1px;height:14px;background:var(--hairline);margin:0 1px;flex:0 0 auto}
@media(pointer:coarse){.msg-act{padding:6px 10px}.chat-msg .msg-actions{padding:3px 4px}}

/* ================= ★3.1.43 豆包风聊天气泡（用户蓝实心+白下划线 / AI 淡灰卡片 / 响应式字号） ================= */
:root{
  --cw-db-blue:#0064FC;
  --cw-db-blue-deep:#0057D9;
  --cw-db-ai-bg:#F5F5F5;
  --cw-db-ai-ink:#1D1D1D;
  --cw-db-ai-code-bg:#FFFFFF;
}
html[data-theme="dark"]{
  --cw-db-blue:#2F7BFF;
  --cw-db-blue-deep:#1F66E0;
  --cw-db-ai-bg:#232324;
  --cw-db-ai-ink:#E9ECF2;
  --cw-db-ai-code-bg:rgba(255,255,255,.08);
}
/* 用户气泡：豆包蓝实心 + 白字 + 白色多行下划线（对标手机端可点编辑视觉） */
.chat-messages .chat-msg.user .bubble{
  background:var(--cw-db-blue);
  color:#fff;
  border:1px solid transparent;
  border-radius:20px 20px 6px 20px;
  padding:11px 16px;
  font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Hiragino Sans GB","Microsoft YaHei","Segoe UI",sans-serif;
  font-size:var(--fs-base);
  line-height:1.68;
  letter-spacing:.01em;
  box-shadow:0 6px 18px rgba(0,100,252,.22);
  text-decoration:underline;
  text-decoration-color:rgba(255,255,255,.62);
  text-decoration-thickness:1.5px;
  text-underline-offset:.30em;
  text-decoration-skip-ink:none;
  word-break:break-word;
}
.chat-msg.user .bubble a{color:#fff;text-decoration:underline;text-decoration-color:rgba(255,255,255,.85)}
.chat-msg.user .bubble code{background:rgba(255,255,255,.18);color:#fff;border:1px solid rgba(255,255,255,.22);border-radius:5px;padding:1px 5px;text-decoration:none}
.chat-msg.user .bubble pre{background:rgba(0,0,0,.18);border-color:rgba(255,255,255,.20);text-decoration:none}
.chat-msg.user .bubble pre code{background:transparent;border:none;color:#fff;text-decoration:none}
.chat-msg.user .bubble blockquote{border-left-color:rgba(255,255,255,.55);color:rgba(255,255,255,.94);text-decoration:none}
.chat-msg.user .bubble .code-copy-btn{background:rgba(255,255,255,.16);color:#fff;border-color:rgba(255,255,255,.28);text-decoration:none}
.chat-msg.user .bubble img{border-radius:12px}
/* AI 气泡：淡灰圆角卡片 + 近黑字 + 行内 code 白底（对标视频非用户消息气泡） */
.chat-messages .chat-msg.assistant .bubble{
  background:var(--cw-db-ai-bg);
  color:var(--cw-db-ai-ink);
  border:1px solid var(--hairline);
  border-radius:20px;
  padding:12px 16px;
  font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Hiragino Sans GB","Microsoft YaHei","Segoe UI",sans-serif;
  font-size:var(--fs-base);
  line-height:1.72;
  box-shadow:var(--el-1);
}
.chat-msg.assistant .bubble code{background:var(--cw-db-ai-code-bg);border:1px solid var(--hairline);color:var(--cw-db-ai-ink)}
.chat-msg.assistant .bubble pre{background:var(--surface);border-color:var(--hairline)}
html[data-theme="dark"] .chat-msg.assistant .bubble pre{background:#161618}
.chat-msg.assistant .bubble .dsh-think{background:var(--surface);border-color:var(--hairline)}
/* 流式生成中的临时气泡保持透明，完成 rerender 后再套灰卡片 */
#streamPreview .bubble{background:transparent!important;border:none!important;padding:0!important;box-shadow:none!important}
/* 窄屏 / 触屏：正文放大到 15px、气泡更贴边、圆角收敛 */
@media (max-width:720px),(pointer:coarse){
  .chat-messages .chat-msg.user .bubble,.chat-messages .chat-msg.assistant .bubble{font-size:15px;line-height:1.7;padding:11px 14px}
  .chat-messages .chat-msg.user .bubble{border-radius:18px 18px 6px 18px}
  .chat-messages .chat-msg.assistant .bubble{border-radius:18px}
}
/* PC 精细指针：hover 用户消息即浮现操作条（复制/撤回/重试），单击气泡主体仍直进编辑 */
@media (hover:hover) and (pointer:fine){
  .chat-msg.user:hover .msg-actions{opacity:1;visibility:visible;transform:none;pointer-events:auto;max-height:46px;margin-top:5px;padding:3px 5px;box-shadow:0 6px 20px rgba(27,27,28,.09)}
}

/* ★3.1.43 消息编辑 composer 卡片（对标手机端图一/二/三：白大圆角 + 相机/⊕/蓝↑ + 三态） */
.cw-edit-mask{z-index:100000;display:flex;align-items:center;justify-content:center;padding:24px 16px}
.cw-edit-card{width:min(680px,94vw);max-height:88vh;display:flex;flex-direction:column;background:var(--surface);border:1px solid var(--hairline);border-radius:22px;box-shadow:var(--el-3);overflow:hidden;animation:cwEditIn .24s cubic-bezier(.2,.8,.3,1)}
@keyframes cwEditIn{from{opacity:0;transform:translateY(14px) scale(.985)}to{opacity:1;transform:none}}
.cw-edit-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:14px 16px 4px}
.cw-edit-title{display:inline-flex;align-items:center;gap:7px;font-size:var(--fs-md);font-weight:650;color:var(--ink)}
.cw-edit-title svg{color:var(--accent)}
.cw-edit-close{width:30px;height:30px;border:none;border-radius:50%;background:transparent;color:var(--muted);display:inline-flex;align-items:center;justify-content:center;cursor:pointer;transition:background .14s,color .14s}
.cw-edit-close:hover{background:var(--surface-soft);color:var(--ink)}
.cw-edit-hint{font-size:var(--fs-xs);line-height:1.6;color:var(--muted);padding:2px 16px 8px}
.cw-edit-composer{position:relative;margin:0 12px 12px;background:var(--surface-soft);border:1px solid var(--hairline);border-radius:22px;padding:10px 12px 8px;transition:border-color .15s,box-shadow .15s}
.cw-edit-composer:focus-within{border-color:var(--accent-border);box-shadow:0 0 0 3px var(--accent-soft)}
.cw-edit-textarea{width:100%;display:block;border:none;outline:none;background:transparent;resize:none;font-family:inherit;font-size:15px;line-height:1.62;color:var(--ink);padding:4px 38px 6px 6px;max-height:38vh;box-sizing:border-box}
.cw-edit-textarea::placeholder{color:var(--muted)}
.cw-edit-expand{position:absolute;top:8px;right:8px;width:28px;height:28px;border:none;border-radius:8px;background:transparent;color:var(--muted);display:inline-flex;align-items:center;justify-content:center;cursor:pointer;opacity:.75}
.cw-edit-expand:hover{background:var(--surface);color:var(--ink);opacity:1}
.cw-edit-bar{display:flex;align-items:center;gap:8px;margin-top:4px}
.cw-edit-icon{width:36px;height:36px;border:none;border-radius:50%;background:transparent;color:var(--ink-soft);display:inline-flex;align-items:center;justify-content:center;cursor:pointer;transition:background .14s,color .14s,transform .1s}
.cw-edit-icon:hover{background:var(--surface);color:var(--ink)}
.cw-edit-icon:active{transform:scale(.94)}
.cw-edit-spacer{flex:1}
.cw-edit-save{height:36px;padding:0 15px;border-radius:18px;border:1px solid var(--hairline);background:var(--surface);color:var(--ink-soft);font-size:var(--fs-sm);font-weight:550;cursor:pointer;transition:background .14s,color .14s,border-color .14s}
.cw-edit-save:hover{background:var(--surface-soft);color:var(--ink);border-color:var(--line)}
.cw-edit-send{width:40px;height:40px;border:none;border-radius:50%;background:var(--cw-db-blue);color:#fff;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;box-shadow:0 5px 14px rgba(0,100,252,.34);transition:background .14s,transform .1s,box-shadow .14s}
.cw-edit-send:hover:not(:disabled){background:var(--cw-db-blue-deep);transform:translateY(-1px)}
.cw-edit-send:active:not(:disabled){transform:scale(.93)}
.cw-edit-send:disabled{background:var(--surface-sink);color:var(--muted);box-shadow:none;cursor:not-allowed}
.cw-edit-moremenu{position:absolute;left:52px;bottom:52px;z-index:5;min-width:168px;background:var(--surface);border:1px solid var(--hairline);border-radius:14px;box-shadow:var(--el-3);padding:6px;display:flex;flex-direction:column;gap:2px}
.cw-edit-moremenu[hidden]{display:none}
.cw-edit-moremenu button{display:flex;align-items:center;gap:9px;width:100%;padding:8px 10px;border:none;border-radius:9px;background:transparent;color:var(--ink-soft);font-size:var(--fs-sm);font-family:inherit;text-align:left;cursor:pointer}
.cw-edit-moremenu button:hover{background:var(--surface-soft);color:var(--ink)}
.cw-edit-card.is-expanded{width:min(980px,96vw);max-height:96vh}
.cw-edit-card.is-expanded .cw-edit-textarea{min-height:46vh;max-height:62vh}
/* 窄屏/触屏：底部抽屉 + 键盘避让 + 安全区 */
@media (max-width:720px),(pointer:coarse){
  .cw-edit-mask{align-items:flex-end;padding:0}
  .cw-edit-mask.is-expanded{align-items:flex-start}
  .cw-edit-card{width:100%;max-width:100%;max-height:94vh;border-radius:22px 22px 0 0;padding-bottom:env(safe-area-inset-bottom);animation:cwSheetUp .28s cubic-bezier(.2,.8,.3,1);margin-bottom:var(--cw-kb,0px);transition:margin-bottom .12s ease}
  @keyframes cwSheetUp{from{transform:translateY(100%)}to{transform:none}}
  .cw-edit-textarea{font-size:16px;max-height:34vh}
  /* ★3.1.56 展开全屏：键盘弹出时不能再沿用抽屉的 margin-bottom 推高（height:100vh + margin-bottom:kb 会让卡片顶部与收起钮被顶出屏幕、点不到）；
     改用 visualViewport 可视高度 --cw-vh 铺满可见区并顶部对齐，composer 弹性收缩、操作栏固定底部，收起钮始终在可视区内可点 */
  .cw-edit-card.is-expanded{border-radius:0;height:var(--cw-vh,100vh);max-height:var(--cw-vh,100vh);margin-bottom:0}
  .cw-edit-card.is-expanded .cw-edit-composer{flex:1 1 auto;min-height:0;display:flex;flex-direction:column}
  .cw-edit-card.is-expanded .cw-edit-textarea{flex:1 1 auto;min-height:120px;max-height:none;height:auto !important}
  .cw-edit-card.is-expanded .cw-edit-bar{flex:0 0 auto}
  .cw-edit-moremenu{bottom:70px}
}
/* 空状态：安静、克制 */
.chat-empty{gap:var(--sp-3);min-height:100%;padding:var(--sp-6) var(--sp-4)}
.chat-empty .ce-icon{width:44px;height:44px;border-radius:12px;background:var(--surface-soft);color:var(--muted);box-shadow:none}
.chat-empty .ce-icon svg{width:22px;height:22px}
.chat-empty h3{font-size:var(--fs-lg);font-weight:600;color:var(--ink)}
.chat-empty p{font-size:var(--fs-md);color:var(--muted);line-height:1.8;max-width:420px}
.chat-empty .ce-btn{border-radius:var(--rd-md);background:var(--surface);border:1px solid var(--hairline);font-size:var(--fs-md);padding:9px 14px;box-shadow:none}
.chat-empty .ce-btn:hover{background:var(--surface-soft);border-color:var(--line);color:var(--ink);transform:none}

/* ---------- 输入区：一个 composer 容器 + 一条底部工具条 ---------- */
.chat-input-area{padding:var(--sp-2) var(--sp-4) var(--sp-4);background:var(--canvas);border-top:none}
.composer{max-width:860px;margin:0 auto;background:var(--surface);border:1px solid var(--hairline);border-radius:var(--rd-lg);
  box-shadow:var(--el-1);transition:border-color .15s ease,box-shadow .15s ease}
.composer:focus-within{border-color:var(--accent-border);box-shadow:0 0 0 3px var(--accent-soft)}
.composer-main{display:flex;align-items:flex-end;gap:var(--sp-1);padding:6px 6px 0 8px}
.chat-input-row{display:flex;align-items:flex-end;gap:var(--sp-1)}
.chat-input{min-height:38px;max-height:200px;padding:8px 6px;border:none;background:transparent;box-shadow:none;
  font-size:var(--fs-base);line-height:1.6;border-radius:0}
.chat-input:hover:not(:disabled){border:none;background:transparent}
.chat-input:focus{outline:none;border:none;background:transparent;box-shadow:none}
.chat-input.is-generating{box-shadow:none;animation:none;border:none}
.composer .chat-input-row{flex:1;min-width:0}
.chat-img-btn{width:32px;height:32px;margin-bottom:3px;border:none;background:transparent;color:var(--muted);border-radius:var(--rd-sm)}
.chat-img-btn:hover{background:var(--surface-soft);color:var(--ink);border:none}
.chat-clear-input{width:26px;height:26px;margin-bottom:6px;border:none;background:transparent;color:var(--muted)}
.chat-clear-input:hover{background:var(--surface-soft);color:var(--ink);border:none}
.btn-send{width:34px;height:34px;margin-bottom:3px;border-radius:var(--rd-sm);background:var(--accent);box-shadow:none}
.btn-send:hover:not(:disabled){background:var(--accent-deep);box-shadow:none;transform:none}
.btn-send::before{display:none}
.btn-send.empty{opacity:.35}
.btn-send:disabled{background:var(--surface-sink);color:var(--muted)}
.chat-input-foot{display:flex;align-items:center;gap:var(--sp-2);padding:0 10px 7px;font-size:var(--fs-xs);color:var(--muted)}
.chat-input-hint{font-size:var(--fs-xs);color:var(--muted);gap:3px}
.chat-input-hint .kbd{min-width:16px;padding:0 4px;font-size:10px;border-radius:4px;border:1px solid var(--hairline);border-bottom-width:1px;background:var(--surface-soft);box-shadow:none;color:var(--muted)}
.chat-input-char-count{font-size:var(--fs-xs);color:var(--muted)}
.composer-tool{display:inline-flex;align-items:center;gap:5px;height:24px;padding:0 8px;border:none;border-radius:var(--rd-sm);
  background:transparent;color:var(--muted);font-size:var(--fs-xs);font-family:inherit;cursor:pointer}
.composer-tool:hover{background:var(--surface-soft);color:var(--ink-soft)}
.composer-tool[aria-expanded="true"]{background:var(--accent-soft);color:var(--accent-deep)}
.composer .chat-input-row{flex:1;min-width:0;display:flex}
.composer-meters{display:inline-flex;align-items:center;gap:var(--sp-2);margin-left:var(--sp-2)}
/* v229 保存状态：把"存没存上"变成看得见的事实 */
.save-state{margin-left:auto;font-size:var(--fs-xs);color:var(--muted);white-space:nowrap;font-variant-numeric:tabular-nums}
.save-state.is-error{color:var(--terra-text)}
.save-state.is-warning{color:var(--amber-text)}
.save-state.is-saving{color:var(--muted)}
.chat-img-preview{margin:6px 8px 4px;padding:6px 8px;border-radius:var(--rd-md);background:var(--surface-soft);border:none}
.context-meter-ring{width:24px;height:24px}
.context-meter-label{font-size:8px}
.char-meter{width:48px;height:3px;background:var(--line)}
/* 快捷动作：默认收起 */
.quick-actions{display:none;gap:6px;padding:8px var(--sp-4);background:var(--surface);border-top:1px solid var(--hairline);max-height:132px}
.quick-actions.is-open{display:flex}
.quick-btn{background:var(--surface);border:1px solid var(--hairline);border-radius:var(--rd-sm);padding:6px 10px;font-size:var(--fs-sm);color:var(--ink-soft);font-weight:500}
.quick-btn svg{width:13px;height:13px}
.quick-btn:hover:not(:disabled){background:var(--surface-soft);border-color:var(--line);color:var(--ink);transform:none;box-shadow:none}
.quick-btn.hl{background:var(--accent-soft);border-color:var(--accent-border);color:var(--accent-deep);box-shadow:none}
.quick-btn.hl:hover:not(:disabled){background:var(--accent-soft-strong);border-color:var(--accent-border)}
.qa-mini{border-radius:var(--rd-sm);border-color:var(--hairline);background:transparent;font-size:var(--fs-sm);padding:6px 10px}
.qa-mini:hover:not(:disabled){background:var(--surface-soft);transform:none;box-shadow:none;border-color:var(--line)}
.qa-mini.qa-cmd{background:transparent;font-size:var(--fs-sm);padding:6px 8px}
.qa-group-label{font-size:var(--fs-xs);color:var(--muted);font-weight:600;letter-spacing:.03em}
.qa-cmd-sep{flex:1 1 auto}

/* ---------- 预览面板：卡片化但安静 ---------- */
.preview-panel{background:var(--surface)}
.preview-header{height:44px;padding:0 var(--sp-3);background:var(--surface);border-bottom:1px solid var(--hairline);color:var(--ink)}
.preview-header .pv-title{font-size:var(--fs-md);font-weight:600;color:var(--ink);gap:7px}
.preview-header .pv-title svg{color:var(--muted)}
.preview-header .pv-export{width:28px;height:28px;border:none;background:transparent;color:var(--muted);border-radius:var(--rd-sm)}
.preview-header .pv-export:hover{background:var(--surface-soft);color:var(--ink);border:none;transform:none}
.preview-body{padding:var(--sp-3);background:var(--canvas)}
.pv-section{border:1px solid var(--hairline);border-radius:var(--rd-md);padding:var(--sp-3);background:var(--surface);box-shadow:none;margin-bottom:var(--sp-2)}
.pv-section::before{display:none}
.pv-section:hover{transform:none;box-shadow:none;border-color:var(--line)}
.pv-section h3{font-size:var(--fs-md);color:var(--ink);font-weight:600;border-bottom:1px solid var(--hairline);padding-bottom:var(--sp-2);margin-bottom:var(--sp-2)}
.pv-section:hover h3{border-color:var(--hairline)}
.pv-section h3 .sec-right{font-size:var(--fs-xs);color:var(--muted)}
.pv-section .pv-content{font-size:var(--fs-sm);line-height:1.7;color:var(--ink-soft)}
.pv-section .pv-tag{font-size:var(--fs-xs);padding:2px 8px;background:var(--surface-soft);border:1px solid var(--hairline);color:var(--ink-soft);border-radius:999px}
.pv-section .pv-tag:hover{transform:none;box-shadow:none}
.pv-section .pv-mini-btn{border-radius:var(--rd-sm);font-size:var(--fs-xs);padding:5px 9px;background:var(--surface);border:1px solid var(--hairline);color:var(--ink-soft)}
.pv-section .pv-mini-btn:hover{background:var(--surface-soft);color:var(--ink);transform:none;box-shadow:none;border-color:var(--line)}
.pv-empty-banner{border:1px dashed var(--line);background:var(--surface);border-radius:var(--rd-md);padding:var(--sp-5) var(--sp-3)}
.pv-empty-banner .peb-icon{background:var(--surface-soft);color:var(--muted);box-shadow:none;border-radius:12px}
.pv-empty-banner strong{font-size:var(--fs-base);color:var(--ink)}
.pv-empty-banner span{font-size:var(--fs-sm);color:var(--muted)}
.pv-empty-banner .peb-btn{background:var(--accent);border-radius:var(--rd-sm);font-size:var(--fs-sm);padding:7px 14px;box-shadow:none}
.pv-empty-banner .peb-btn:hover{filter:none;background:var(--accent-deep);transform:none}

/* ---------- 通用按钮 / 弹窗 / 气泡外框统一 ---------- */
.icon-btn{border-radius:var(--rd-sm);box-shadow:none}
.btn{border-radius:var(--rd-sm);letter-spacing:0;font-size:var(--fs-md);padding:8px 14px;font-weight:500}
.btn-primary{background:var(--accent);box-shadow:none}
.btn-primary:hover:not(:disabled){background:var(--accent-deep);box-shadow:none;transform:none}
.btn-success{background:var(--sage);box-shadow:none}
.btn-success:hover:not(:disabled){background:#18a343;box-shadow:none;transform:none}
.btn-ghost{background:var(--surface);border:1px solid var(--hairline)}
.btn-ghost:hover:not(:disabled){background:var(--surface-soft);border-color:var(--line);color:var(--ink);transform:none;box-shadow:none}
.modal-content{border-radius:var(--rd-lg);box-shadow:var(--el-3);border-color:var(--hairline);padding:var(--sp-4)}
.scroll-btns button{border-color:var(--hairline);box-shadow:none}
.scroll-btns button:hover{background:var(--ink);border-color:var(--ink)}
.agent-options-bar{background:var(--surface);border-top:1px solid var(--hairline);gap:6px}
.agent-options-bar .opt-hint{color:var(--muted);font-size:var(--fs-xs)}
.agent-options-bar .opt-btn{border-color:var(--hairline);border-radius:var(--rd-md);font-size:var(--fs-md);padding:9px 12px}
.agent-options-bar .opt-btn:hover:not(:disabled){border-color:var(--accent-border);transform:none;box-shadow:none;background:var(--surface-soft)}
.agent-options-bar .opt-num{background:var(--surface-soft);color:var(--muted);box-shadow:none;font-size:var(--fs-xs)}
.todo-bar{background:var(--surface);border-bottom:1px solid var(--hairline);box-shadow:none}

/* ---------- 欢迎页 ---------- */
.welcome{padding:var(--sp-6) var(--sp-4)}
.welcome h2{font-size:var(--fs-xl);color:var(--ink);font-weight:650;gap:8px;margin-bottom:var(--sp-2)}
.welcome h2 .welcome-ic{color:var(--accent)}
.welcome p{font-size:var(--fs-base);color:var(--muted);line-height:1.75;max-width:520px;margin-bottom:var(--sp-4)}
.welcome .start-btn{background:var(--accent);border-radius:var(--rd-md);padding:11px 26px;font-size:var(--fs-base);font-weight:600;box-shadow:none;gap:7px}
.welcome .start-btn:hover{background:var(--accent-deep);transform:none;box-shadow:none}
.welcome-features{grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--sp-2);max-width:560px;margin:var(--sp-4) 0}
.wf-item{background:var(--surface);border:1px solid var(--hairline);border-radius:var(--rd-md);padding:var(--sp-3);box-shadow:none}
.wf-item:hover{transform:none;box-shadow:var(--el-1);border-color:var(--line)}
.wf-icon{width:28px;height:28px;border-radius:8px;background:var(--surface-soft);color:var(--ink-soft)}
.wf-icon svg{width:15px;height:15px}
.wf-title{font-size:var(--fs-md);color:var(--ink);font-weight:600;margin-bottom:2px}
.wf-desc{font-size:var(--fs-sm);color:var(--muted);line-height:1.6}
.welcome-actions{gap:var(--sp-2);margin-top:var(--sp-3)}
.welcome-actions .btn{min-width:150px}
/* v229 模板起步 */
.welcome-templates{display:flex;flex-wrap:wrap;gap:6px;align-items:center;justify-content:center;max-width:560px;margin:0 0 var(--sp-4)}
.wt-label{font-size:var(--fs-xs);color:var(--muted);margin-right:4px}
.wt-chip{height:30px;padding:0 12px;border-radius:999px;border:1px solid var(--hairline);background:var(--surface);color:var(--ink-soft);
  font-size:var(--fs-sm);font-family:inherit;cursor:pointer;transition:background .12s ease,color .12s ease,border-color .12s ease}
.wt-chip:hover{background:var(--surface-soft);color:var(--ink);border-color:var(--line)}
.wt-chip:active{transform:scale(.98)}
.welcome-saved-note{max-width:520px;width:100%;margin:0 auto var(--sp-4);padding:10px 14px;background:var(--surface);
  border:1px solid var(--hairline);border-radius:var(--rd-md);font-size:var(--fs-sm);line-height:1.7;color:var(--ink-soft);text-align:left}
.welcome-saved-note b{color:var(--ink);font-weight:600}
.welcome-foot{font-size:var(--fs-xs)!important;color:var(--muted)!important;margin-top:var(--sp-4)!important;line-height:1.6!important}
#moreMenu .preview-switch-btn{display:none}
@media(max-width:900px), (pointer:coarse) and (max-height:600px){#moreMenu .preview-switch-btn{display:flex}}

/* ---------- 应用内确认弹窗（替代原生 confirm） ---------- */
.ui-modal{position:fixed;inset:0;z-index:100010;border-radius:0;display:flex;align-items:center;justify-content:center;padding:var(--sp-4);background:rgba(16,24,40,.42);animation:modal-fade .12s ease}
:root[data-theme="dark"] .ui-modal{background:rgba(0,0,0,.6)}
.ui-dialog{width:min(440px,100%);max-height:80vh;display:flex;flex-direction:column;background:var(--surface);border:1px solid var(--hairline);
  border-radius:var(--rd-lg);box-shadow:var(--el-3);padding:var(--sp-5);animation:modal-pop .16s cubic-bezier(.2,.8,.3,1)}
.ui-dialog h3{font-size:var(--fs-lg);font-weight:650;color:var(--ink);margin-bottom:var(--sp-2)}
.ui-dialog .ui-dialog-body{font-size:var(--fs-base);line-height:1.75;color:var(--ink-soft);white-space:pre-wrap;overflow-y:auto}
.ui-dialog .ui-dialog-actions{display:flex;justify-content:flex-end;gap:var(--sp-2);margin-top:var(--sp-4);flex-shrink:0}
.ui-btn{height:36px;padding:0 16px;border-radius:var(--rd-sm);font-size:var(--fs-md);font-weight:500;font-family:inherit;cursor:pointer;
  border:1px solid var(--hairline);background:var(--surface);color:var(--ink-soft)}
.ui-btn:hover{background:var(--surface-soft);color:var(--ink)}
.ui-btn.primary{background:var(--accent);border-color:var(--accent);color:#fff}
.ui-btn.primary:hover{background:var(--accent-deep);border-color:var(--accent-deep)}
.ui-btn.danger{background:var(--terra);border-color:var(--terra);color:#fff}
.ui-btn.danger:hover{background:#dc2626;border-color:#dc2626}

/* ---------- 窄屏：顶栏只剩 3 个控件，不再横向滚动 ---------- */
@media(max-width:768px){
  .topbar{padding:0 var(--sp-3);min-height:48px}
  .topbar-right{overflow:visible!important}
  .topbar h1{font-size:var(--fs-md)}
  .more-menu{position:fixed;left:10px;right:10px;top:56px;width:auto;max-height:70vh}
  .chat-messages{padding:var(--sp-4) var(--sp-3) var(--sp-1)}
  .chat-msg{margin-bottom:var(--sp-4)}
  .chat-msg.user .bubble{max-width:86%}
  .chat-input-area{padding:var(--sp-1) var(--sp-3) var(--sp-3)}
  .quick-actions{padding:8px var(--sp-3)}
  .welcome-features{grid-template-columns:1fr}
  .welcome h2{font-size:18px}
  .pv-section{padding:var(--sp-3)}
}
@media(max-width:480px){
  .topbar--main .topbar-right{gap:2px;overflow:visible!important}
  .topbar--main #wsMenuWrap .icon-btn{width:auto}
  .chat-msg .avatar{width:24px;height:24px}
  .chat-msg .avatar-row{width:26px}
  .chat-msg.user .bubble{max-width:88%}
}
@media(prefers-reduced-motion:reduce){
  *{animation-duration:.001ms!important;transition-duration:.001ms!important;scroll-behavior:auto!important}
}

/* ---------- v227 应用内提示条（父页面的 toastr 被全屏 iframe 遮住，用户其实看不见） ---------- */
.cw-toast-layer{position:fixed;left:50%;bottom:104px;transform:translateX(-50%);z-index:100020;display:flex;flex-direction:column-reverse;
  align-items:center;gap:8px;pointer-events:none;width:min(440px,calc(100% - 28px))}
@media(max-width:768px){.cw-toast-layer{bottom:92px}}
.cw-toast{position:relative;overflow:hidden;pointer-events:auto;display:flex;align-items:flex-start;gap:9px;width:100%;padding:10px 12px;
  flex-wrap:wrap;background:var(--surface);border:1px solid var(--hairline);border-radius:var(--rd-md);box-shadow:var(--el-2);color:var(--ink);
  font-size:var(--fs-md);line-height:1.55;word-break:break-word;animation:cwToastIn .18s cubic-bezier(.2,.8,.3,1)}
/* v229 错误详情：默认收起，点「详情」在提示条内展开技术信息 */
.cw-toast .cw-toast-detail{flex-shrink:0;border:none;background:transparent;color:var(--accent);font-size:var(--fs-xs);cursor:pointer;padding:2px 4px;font-family:inherit}
.cw-toast .cw-toast-detail:hover{text-decoration:underline}
.cw-toast .cw-toast-detail-panel{flex-basis:100%;width:100%;margin:6px 0 0;max-height:200px;overflow:auto;background:var(--surface-soft);
  border:1px solid var(--hairline);border-radius:var(--rd-sm);padding:8px;font-family:var(--font-mono);font-size:calc(11px * var(--app-font-scale,1));
  line-height:1.5;color:var(--ink-soft);white-space:pre-wrap;word-break:break-word}
.cw-toast.out{animation:cwToastOut .16s ease forwards}
@keyframes cwToastIn{from{opacity:0;transform:translateY(8px) scale(.98)}to{opacity:1;transform:none}}
@keyframes cwToastOut{to{opacity:0;transform:translateY(4px)}}
.cw-toast .cw-toast-ic{flex-shrink:0;display:inline-flex;margin-top:1px;color:var(--muted)}
.cw-toast.success .cw-toast-ic{color:var(--sage-text)}
.cw-toast.error .cw-toast-ic{color:var(--terra-text)}
.cw-toast.warning .cw-toast-ic{color:var(--amber-text)}
.cw-toast.error{border-color:var(--terra-border)}
.cw-toast.warning{border-color:var(--amber-border)}
.cw-toast.success{border-color:var(--sage-border)}
.cw-toast .cw-toast-text{flex:1;min-width:0;white-space:pre-wrap}
.cw-toast .cw-toast-close{flex-shrink:0;width:20px;height:20px;display:inline-flex;align-items:center;justify-content:center;
  border:none;background:transparent;color:var(--muted);cursor:pointer;border-radius:4px;opacity:.7}
.cw-toast .cw-toast-close:hover{opacity:1;background:var(--surface-soft);color:var(--ink-soft)}

/* ---------- v227 回到底部：用户上滑阅读时不再强行拉回 ---------- */
.jump-latest{position:absolute;left:50%;bottom:12px;transform:translateX(-50%) translateY(6px);z-index:12;display:flex;align-items:center;gap:5px;
  height:30px;padding:0 12px;border-radius:999px;border:1px solid var(--hairline);background:var(--surface);color:var(--ink-soft);
  font-size:var(--fs-sm);font-family:inherit;cursor:pointer;box-shadow:var(--el-2);opacity:0;pointer-events:none;
  transition:opacity .15s ease,transform .15s ease}
.jump-latest.show{opacity:1;pointer-events:auto;transform:translateX(-50%) translateY(0)}
.jump-latest:hover{color:var(--ink);background:var(--surface-soft)}

/* ---------- v227 上下文条压缩：6 个统计胶囊收成一行文字 ---------- */
.ctx-summary{display:inline-flex;align-items:center;gap:4px;font-size:var(--fs-sm);color:var(--muted);white-space:nowrap;flex-shrink:0;padding:0 2px}
.ctx-summary b{color:var(--ink-soft);font-weight:600;font-variant-numeric:tabular-nums}
.ctx-summary .csep{opacity:.4;margin:0 2px}

/* ---------- ★v286：字号缩放只作用于内容/预览；顶栏·状态条·输入区底栏保持固定字号 ----------
   用户要求：调整字体大小时，图中圈出的顶部状态条与底部输入工具栏不要跟着变大变小。
   做法：在这些容器上把 --app-font-scale 重置为 1（容器内所有 calc(...*var) 随之固定），
   并给出固定基准字号（阻断从 body 继承的缩放字号）。输入框正文仍随缩放变化。 */
.topbar,.ctx-bar,.running-status,.chat-input-foot{--app-font-scale:1;--fs-xs:11px;--fs-sm:12px;--fs-md:13px;--fs-base:14px;--fs-lg:16px;--fs-xl:20px}
.topbar{font-size:14px}
.ctx-bar{font-size:13px}
.chat-input-foot{font-size:12px}

/* ========== ★v318.5 输入区重构：DeepSeek 式圆角 composer ========== */
.chat-input-area{padding:8px 16px 10px;background:var(--canvas);border-top:none}
.composer{position:relative;max-width:780px;margin:0 auto;padding:10px 12px 6px;background:var(--surface);
  border:1px solid var(--hairline);border-radius:22px;box-shadow:0 4px 18px rgba(15,23,42,.05);
  transition:border-color .15s ease,box-shadow .15s ease}
.composer:focus-within{border-color:var(--accent-border);box-shadow:0 6px 22px rgba(15,23,42,.07),0 0 0 3px var(--accent-soft)}
.composer .chat-input{display:block;width:100%;min-height:44px;max-height:220px;padding:4px 6px 8px;border:none;background:transparent;
  box-shadow:none;font-size:calc(15px * var(--app-font-scale,1));line-height:1.65;border-radius:0;resize:none;color:var(--ink);vertical-align:top}
.composer .chat-input:hover:not(:disabled),.composer .chat-input:focus{background:transparent;border:none;box-shadow:none;outline:none}
.composer .chat-input::placeholder{color:var(--muted)}
.composer-bar{display:flex;align-items:center;gap:8px;margin-top:2px}
.composer-left{display:flex;align-items:center;gap:8px;flex:1 1 auto;min-width:0;flex-wrap:wrap}
.pill-btn{display:inline-flex;align-items:center;gap:6px;height:30px;padding:0 12px;border-radius:999px;
  border:1px solid var(--hairline);background:transparent;color:var(--ink-soft);font:inherit;font-size:12.5px;
  cursor:pointer;white-space:nowrap;transition:background .15s,border-color .15s,color .15s}
.pill-btn svg{width:14px;height:14px;color:var(--muted);transition:color .15s}
.pill-btn:hover{border-color:var(--accent-border);color:var(--accent-deep)}
.pill-btn:hover svg{color:var(--accent-deep)}
.pill-btn.is-on{background:var(--accent-soft);border-color:var(--accent-border);color:var(--accent-deep);font-weight:600}
.pill-btn.is-on svg{color:var(--accent-deep)}
.composer-right{display:flex;align-items:center;gap:8px;flex:none}
.circle-btn{width:34px;height:34px;padding:0;border-radius:50%;border:1px solid var(--line);background:var(--surface);
  color:var(--ink-soft);display:inline-flex;align-items:center;justify-content:center;cursor:pointer;
  transition:background .15s,border-color .15s,color .15s,transform .1s}
.circle-btn:hover{border-color:var(--accent-border);background:var(--accent-soft);color:var(--accent-deep)}
.circle-btn:active{transform:scale(.94)}
.circle-btn svg{width:17px;height:17px}
.composer .chat-clear-input{display:none;width:30px;height:30px;padding:0;margin:0;border:none;border-radius:50%;background:transparent;
  color:var(--muted);align-items:center;justify-content:center;cursor:pointer;flex-shrink:0}
.composer .chat-clear-input.show{display:inline-flex}
.composer .chat-clear-input:hover{background:var(--surface-soft);color:var(--ink)}
.composer .btn-send{width:36px;height:36px;padding:0;margin:0;border:none;border-radius:50%;background:var(--accent);
  color:#fff;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;box-shadow:none;
  transition:background .15s,opacity .15s,transform .1s}
.composer .btn-send:hover:not(:disabled){background:var(--accent-deep);box-shadow:none;transform:none}
.composer .btn-send:active:not(:disabled){transform:scale(.94)}
.composer .btn-send.empty{opacity:.35}
.composer .btn-send:disabled{background:var(--surface-sink);color:var(--muted)}
.composer .btn-send svg{width:18px;height:18px}
.attach-menu{position:absolute;right:14px;bottom:52px;z-index:80;display:flex;flex-direction:column;min-width:190px;
  padding:6px;border:1px solid var(--line);border-radius:14px;background:var(--surface);box-shadow:0 14px 40px rgba(15,23,42,.16)}
.attach-item{display:flex;align-items:center;gap:9px;padding:9px 10px;border:none;border-radius:10px;background:transparent;
  color:var(--ink);font:inherit;font-size:13px;cursor:pointer;text-align:left}
.attach-item:hover{background:var(--surface-soft)}
.attach-item svg{width:15px;height:15px;color:var(--muted);flex:none}
.attach-item .ai-hint{margin-left:auto;font-size:11px;color:var(--muted)}
.composer .chat-img-preview{margin:0 0 8px;padding:6px 8px;border-radius:12px;background:var(--surface-soft);border:none}
.composer .chat-files{margin:0 0 8px;padding:0;border:none;background:transparent}
.composer .chat-files .caf-chip{background:var(--surface-soft);border-color:var(--hairline)}
.composer .chat-input-foot{padding:6px 4px 0;gap:8px;font-size:11.5px;flex-wrap:wrap}
/* 生成中：composer 边框提示 + 停止键变深色圆形（对齐主流工具） */
.composer.is-busy{border-color:var(--accent-border)}
.composer .btn-send.is-waiting{background:var(--ink);color:var(--surface)}
.composer .btn-send.is-waiting:hover:not(:disabled){background:var(--ink-soft);color:var(--surface)}
.composer .btn-send.is-aborting{background:var(--ink-soft);color:var(--surface)}
.composer .chat-input::-webkit-scrollbar{width:6px;height:6px}
.composer .chat-input::-webkit-scrollbar-thumb{background:var(--line);border-radius:3px}
/* 空输入时隐藏字数与进度条，保持界面干净 */
.chat-input-char-count[data-empty="true"],.char-meter[data-empty="true"]{display:none}
/* 附件芯片可点开查看提取出的文本 */
.caf-chip[data-att],.caf-chip[data-pending]{cursor:pointer}
.caf-chip[data-att]:hover,.caf-chip[data-pending]:hover{border-color:var(--accent-border);color:var(--accent-deep)}
/* 附件预览浮层 */
.attach-viewer{position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;padding:24px}
.av-backdrop{position:absolute;inset:0;background:rgba(15,23,42,.42)}
.av-panel{position:relative;display:flex;flex-direction:column;width:min(680px,92vw);max-height:80vh;background:var(--surface);
  border:1px solid var(--line);border-radius:16px;box-shadow:0 24px 70px rgba(15,23,42,.3);overflow:hidden}
.av-head{display:flex;align-items:center;gap:10px;padding:12px 14px;border-bottom:1px solid var(--hairline)}
.av-title{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600;font-size:13.5px}
.av-close{width:28px;height:28px;border:none;border-radius:8px;background:transparent;color:var(--muted);cursor:pointer;
  display:inline-flex;align-items:center;justify-content:center}
.av-close:hover{background:var(--surface-soft);color:var(--ink)}
.av-note{padding:8px 14px 0;font-size:12px;color:var(--amber-text)}
.av-body{margin:0;padding:12px 14px;overflow:auto;flex:1;font-size:12.5px;line-height:1.7;white-space:pre-wrap;word-break:break-word;
  color:var(--ink-soft);font-family:var(--font-mono,ui-monospace,SFMono-Regular,Consolas,monospace)}
.av-foot{padding:8px 14px;border-top:1px solid var(--hairline);font-size:11.5px;color:var(--muted)}
/* 附件类型徽标（扩展名，比统一 emoji 更像成熟工具） */
.caf-ext{flex:none;display:inline-flex;align-items:center;justify-content:center;min-width:30px;height:16px;padding:0 4px;
  border-radius:4px;font-size:9.5px;font-weight:700;letter-spacing:.02em;background:var(--surface-sink);color:var(--ink-soft)}
.caf-ext-pdf{background:rgba(242,90,90,.14);color:var(--terra-text)}
.caf-ext-doc{background:rgba(65,118,230,.14);color:var(--accent-deep)}
.caf-ext-sheet{background:rgba(34,160,90,.15);color:var(--sage-text)}
.caf-ext-slide{background:rgba(230,120,40,.15);color:var(--amber-text)}
.caf-ext-img{background:rgba(140,90,230,.14);color:#7c5cff}
.caf-ext-code{background:rgba(120,130,150,.16);color:var(--ink-soft)}
.caf-ext-txt{background:var(--surface-sink);color:var(--muted)}
/* 图片缩略图可点开看大图 */
.composer .chat-img-preview img{cursor:zoom-in}
.cw-lightbox{position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;padding:24px;
  background:rgba(8,12,20,.72);cursor:zoom-out}
.cw-lightbox .cw-lb-img{max-width:92vw;max-height:88vh;border-radius:12px;box-shadow:0 24px 80px rgba(0,0,0,.5);background:var(--surface)}
/* 上下文面板与 composer 视觉统一 */
.context-meter-panel{border-radius:14px;box-shadow:0 16px 44px rgba(15,23,42,.18);border-color:var(--line)}
/* 键盘可达性：胶囊/圆钮/发送键的 focus 环 */
.pill-btn:focus-visible,.context-meter-trigger:focus-visible,.cmp-compact-btn:focus-visible,.circle-btn:focus-visible,.composer .btn-send:focus-visible,.composer .chat-clear-input:focus-visible{
  outline:none;box-shadow:0 0 0 3px var(--accent-soft);border-color:var(--accent-border)}
/* 待发送芯片的 × 平时淡、悬停才明显 */
.composer .chat-files .caf-x{opacity:.45;transition:opacity .12s ease}
.composer .chat-files .caf-chip:hover .caf-x{opacity:1}
@media (max-width:640px){
  .chat-input-area{padding:6px 10px 8px}
  .composer{padding:8px 10px 4px;border-radius:20px}
  .composer .chat-input{font-size:16px;min-height:40px}
  .pill-btn{height:28px;padding:0 10px;font-size:12px}
  .context-meter-trigger{width:30px;height:30px}
  .context-meter-panel{width:min(286px,calc(100vw - 20px))}
  .circle-btn{width:32px;height:32px}
  .composer .btn-send{width:34px;height:34px}
  .chat-input-foot .chat-input-hint{display:none}
}
/* ========== ★v318.8 顶部快捷指令条（替代原「Agent创作中 · 条目/常驻/触发 · MVU」信息行） ========== */
.ctx-bar{min-height:44px;padding:6px 14px;gap:0;background:var(--surface);border-bottom:1px solid var(--hairline)}
.ctx-actions{display:flex;align-items:center;gap:6px;width:100%;min-width:0;overflow-x:auto;overflow-y:hidden;
  scrollbar-width:none;-ms-overflow-style:none;padding:1px 0}
.ctx-actions::-webkit-scrollbar{display:none}
.ctx-actions .qa-group-label{flex:none;font-size:10.5px;font-weight:600;letter-spacing:.04em;color:var(--muted);
  padding:0 2px;white-space:nowrap}
.ctx-actions .quick-btn{flex:none;display:inline-flex;align-items:center;gap:5px;height:28px;padding:0 10px;border-radius:999px;
  border:1px solid var(--hairline);background:var(--surface);color:var(--ink-soft);font-size:12px;font-weight:500;
  white-space:nowrap;cursor:pointer;transition:background .15s,border-color .15s,color .15s;box-shadow:none;transform:none}
.ctx-actions .quick-btn:hover:not(:disabled){border-color:var(--accent-border);color:var(--accent-deep);background:var(--accent-soft)}
.ctx-actions .quick-btn.hl{background:var(--accent-soft);border-color:var(--accent-border);color:var(--accent-deep)}
.ctx-actions .quick-btn svg{width:13px;height:13px}
.ctx-actions .qa-mini{flex:none;display:inline-flex;align-items:center;gap:5px;height:28px;padding:0 10px;border-radius:999px;
  border:1px solid var(--hairline);background:transparent;color:var(--ink-soft);font-size:12px;white-space:nowrap;cursor:pointer;
  box-shadow:none;transform:none}
.ctx-actions .qa-mini:hover:not(:disabled){border-color:var(--accent-border);color:var(--accent-deep);background:var(--accent-soft)}
.ctx-actions .qa-mini svg{width:13px;height:13px}
.ctx-actions .qa-cmd-sep{flex:none;width:1px;height:18px;margin:0 4px;background:var(--hairline)}
/* 顶部状态区：已保存 + 上下文占用（放在标题闪电旁） */
.topbar-left{min-width:0}
.topbar-left h1{min-width:0;flex-shrink:1;overflow:hidden}
#sessionTitleText{display:inline-block;max-width:min(38vw,360px);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;vertical-align:bottom}
.topbar-status{display:flex;align-items:center;gap:10px;flex:none;margin-left:2px}
.topbar-status .save-state{font-size:11.5px;color:var(--muted);margin-left:0;white-space:nowrap}
@media (max-width:760px){.topbar-status{display:none}}

/* ===== v326.1 最终响应式覆盖：修复旧媒体查询被设计系统反向覆盖 =====
   这些规则必须放在文件内全部历史样式之后，保证低高度横屏和粗指针设备最终生效。 */
@media(min-width:901px){
  .send-content-panel{flex:0 0 294px;max-width:320px}
  /* ★3.1.14：桌面端「回到聊天」= 收起左侧发送内容栏（原来 PC 是常驻列，点这两个按钮毫无反应） */
  .main.send-collapsed .send-content-panel{display:none}
  .chat-panel{flex:1.45 1 0}
  .preview-panel{flex:1.05 1 0}
}
@media(max-width:900px), (pointer:coarse) and (max-height:600px){
  .send-content-panel,.chat-panel,.preview-panel{flex:0 0 100%;width:100%;max-width:100%;min-width:0;transition:transform .28s cubic-bezier(.22,.61,.36,1)}
  .send-content-panel{order:1;transform:translateX(-100%)}
  .chat-panel{order:2;transform:translateX(-100%)}
  .preview-panel{order:3;transform:translateX(-100%)}
  .main.tab-send .send-content-panel,
  .main.tab-send .chat-panel,
  .main.tab-send .preview-panel{transform:translateX(0)}
  .main.tab-preview .send-content-panel,
  .main.tab-preview .chat-panel,
  .main.tab-preview .preview-panel{transform:translateX(-200%)}
  .main.swiping .send-content-panel,
  .main.swiping .chat-panel,
  .main.swiping .preview-panel{transition:none;will-change:transform;touch-action:none}
}
@media(max-width:760px){
  /* 小屏不再把保存状态完全隐藏：保留“已保存/失败”，上下文环收进更多菜单的空间。 */
  .topbar-status{display:flex;gap:4px;margin-left:2px}
  .topbar-status .save-state{font-size:10px;max-width:72px;overflow:hidden;text-overflow:ellipsis}
  .topbar-status .context-meter{display:none}
}
@media(orientation:landscape) and (max-height:600px){
  .topbar{min-height:38px;padding:4px max(8px,env(safe-area-inset-right)) 4px max(8px,env(safe-area-inset-left))}
  .topbar .icon-btn,.topbar .trace-btn,.topbar .icon-btn.icon-btn-square{height:32px;min-height:32px;padding:0 9px}
  .ctx-bar{min-height:34px;padding:4px 8px}
  .chat-input-area{padding:4px 8px max(4px,env(safe-area-inset-bottom))}
  .more-menu{max-height:calc(100vh - 52px);max-height:calc(100dvh - 52px)}
}
@media(pointer:coarse) and (min-height:601px), (pointer:coarse) and (orientation:portrait){
  .topbar .icon-btn,.topbar .trace-btn,.topbar .icon-btn.icon-btn-square{height:40px;min-height:40px}
  .msg-edit-btn,.msg-copy-btn,.fb-btn{min-width:30px;min-height:30px}
}
@supports(height:100dvh){
  .app{height:min(var(--cw-viewport-height,100dvh),100dvh);max-height:100dvh}
}

/* ===== v327.0 三工作台视觉系统 ===== */
:root{
  --workbench-panel:rgba(255,255,255,.86);
  --workbench-border:rgba(16,24,40,.085);
  --workbench-shadow:0 8px 26px rgba(16,24,40,.055);
}
:root[data-theme="dark"]{
  --workbench-panel:rgba(27,27,28,.92);
  --workbench-border:rgba(255,255,255,.085);
  --workbench-shadow:0 10px 30px rgba(0,0,0,.24);
}
.app{isolation:isolate;animation:cwWorkbenchIn .22s ease both}
.topbar{box-shadow:0 1px 0 rgba(16,24,40,.025)}
.main{background:var(--canvas)}
.send-content-panel{box-shadow:inset -1px 0 0 rgba(16,24,40,.025)}
.chat-panel{background:linear-gradient(180deg,var(--canvas),color-mix(in srgb,var(--canvas) 86%,var(--surface)))}
.preview-panel{background:var(--canvas)}
.preview-header{height:50px;padding:0 14px}
.preview-body{padding:14px 14px 24px}
.pv-section{border-radius:12px;box-shadow:0 1px 2px rgba(16,24,40,.035)}
.pv-section h3{padding-bottom:9px;margin-bottom:9px}
.chat-messages{padding:20px 18px 8px;scroll-padding:20px}
.chat-msg{max-width:780px;margin-bottom:20px}
.chat-msg .bubble{line-height:1.72}
.chat-msg.assistant .bubble{padding:12px 14px;border-color:var(--workbench-border);border-radius:16px;box-shadow:0 2px 8px rgba(16,24,40,.035)}
.chat-msg.user .bubble{padding:10px 14px;background:var(--accent-soft);border-color:var(--accent-border);border-radius:16px;border-bottom-right-radius:5px;box-shadow:none}
.chat-msg .avatar-row{gap:3px;width:32px}
.chat-msg .avatar{width:30px;height:30px;box-shadow:0 0 0 1px var(--hairline)}
.chat-msg .msg-body{gap:5px}
.ctx-bar{min-height:42px;padding:5px 14px;background:color-mix(in srgb,var(--surface) 94%,transparent);backdrop-filter:blur(10px)}
.ctx-actions{padding:2px 0}
.chat-input-area{padding:8px 16px max(10px,env(safe-area-inset-bottom));background:linear-gradient(180deg,transparent,var(--canvas) 34%)}
.composer{border-radius:18px;box-shadow:0 5px 20px rgba(16,24,40,.065),0 1px 2px rgba(16,24,40,.04)}
.composer.is-busy{box-shadow:0 0 0 3px var(--accent-soft),0 8px 24px rgba(16,24,40,.07)}
.composer:focus-within{box-shadow:0 0 0 3px var(--accent-soft),0 8px 26px rgba(16,24,40,.075)}
.pill-btn{background:color-mix(in srgb,var(--surface) 82%,var(--surface-soft))}
.btn-send{box-shadow:0 3px 10px color-mix(in srgb,var(--accent) 28%,transparent)}
/* ===== v327.4–v327.5 长按停止：轨道 + 进度条 + 呼吸反馈 ===== */
.composer .btn-send.is-waiting{
  --cw-stop-progress:0%;
  touch-action:none;
  -webkit-touch-callout:none;
  -webkit-user-select:none;
  user-select:none;
  overflow:hidden;
  isolation:isolate;
}
.composer .btn-send.is-waiting::before{
  display:block;
  content:'';
  position:absolute;
  left:5px;right:5px;bottom:3px;
  width:auto;height:3px;top:auto;
  background:rgba(255,255,255,.2);
  border-radius:999px;
  opacity:1;
}
.composer .btn-send.is-waiting::after{
  content:'';
  position:absolute;
  left:5px;bottom:3px;
  width:var(--cw-stop-progress,0%);
  max-width:calc(100% - 10px);
  height:3px;
  border-radius:999px;
  background:linear-gradient(90deg,rgba(255,255,255,.72),#fff);
  box-shadow:0 0 8px rgba(255,255,255,.55);
  opacity:0;
  pointer-events:none;
  transition:opacity .12s ease;
  z-index:2;
}
.composer .btn-send.is-waiting.is-stop-holding::after{opacity:1}
.composer .btn-send.is-waiting.is-stop-holding{
  background:var(--ink-soft)!important;
  box-shadow:0 0 0 4px rgba(255,255,255,.10),0 7px 20px rgba(0,0,0,.22)!important;
  transform:scale(.96);
}
.composer .btn-send.is-waiting:active:not(:disabled){transform:scale(.96)}
@keyframes cwStopIconBreathe{
  from{transform:scale(.88);opacity:.72}
  to{transform:scale(1.08);opacity:1}
}
.send-content-panel .cw-send-card{border-left:3px solid transparent}
.send-content-panel .cw-send-card.on{border-left-color:var(--accent)}
.send-content-panel .cw-send-card.danger.off{border-left-color:var(--terra)}
.cw-send-tabs{scrollbar-width:none}
.cw-send-tabs::-webkit-scrollbar{display:none}
.compact-checkpoint-msg{display:block!important;max-width:780px;margin:8px auto 22px!important;padding:0 12px}
.compact-checkpoint-card{border:1px solid var(--accent-border);border-radius:14px;background:linear-gradient(135deg,var(--accent-soft),var(--surface) 55%);box-shadow:0 4px 16px rgba(16,24,40,.045);overflow:hidden}
.compact-checkpoint-head{display:flex;align-items:center;gap:7px;padding:10px 12px 4px;color:var(--accent-deep)}
.compact-checkpoint-icon{display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;border-radius:8px;background:var(--accent-soft);flex:none}
.compact-checkpoint-title{font-size:13px;font-weight:650;flex:1;min-width:0}
.compact-checkpoint-meta{font-size:10.5px;color:var(--muted);white-space:nowrap}
.compact-checkpoint-time{padding:0 43px 8px;font-size:10.5px;color:var(--muted)}
.compact-checkpoint-details{padding:0 12px 9px}
.compact-checkpoint-details>summary{cursor:pointer;list-style:none;font-size:11.5px;color:var(--accent-deep);padding:4px 0}
.compact-checkpoint-details>summary::-webkit-details-marker{display:none}
.compact-checkpoint-body{margin-top:5px;padding:9px 11px;border-radius:9px;background:color-mix(in srgb,var(--surface) 76%,transparent);border:1px solid var(--hairline);font-size:12px;line-height:1.68;color:var(--ink-soft);max-height:260px;overflow:auto;white-space:pre-wrap;word-break:break-word}
.compact-checkpoint-body p,.compact-checkpoint-body ul,.compact-checkpoint-body ol{margin:4px 0}
.compact-checkpoint-body ul,.compact-checkpoint-body ol{padding-left:18px}
.compact-checkpoint-foot{display:flex;align-items:center;gap:8px;padding:8px 12px;border-top:1px solid var(--hairline);font-size:10.5px;color:var(--muted)}
.compact-checkpoint-undo{margin-left:auto;border:1px solid var(--accent-border);background:var(--surface);color:var(--accent-deep);border-radius:8px;padding:5px 9px;font:500 11px var(--font);cursor:pointer}
.compact-checkpoint-undo:hover{background:var(--accent-soft)}
.compact-checkpoint-msg.is-disabled .compact-checkpoint-card{border-color:var(--hairline);background:var(--surface-soft);box-shadow:none}
.compact-checkpoint-msg.is-disabled .compact-checkpoint-head,.compact-checkpoint-msg.is-disabled .compact-checkpoint-details>summary{color:var(--muted)}
.compact-checkpoint-disabled-label{margin-left:auto;color:var(--muted)}
@keyframes cwWorkbenchIn{from{opacity:0;transform:translateY(3px)}to{opacity:1;transform:none}}
@media(min-width:901px) and (max-width:1120px){
  .send-content-panel{flex-basis:244px}
  .preview-panel{flex:0 0 300px}
  .chat-panel{flex:1 1 0}
}
@media(min-width:1400px){
  .send-content-panel{flex-basis:320px;max-width:340px}
  .preview-panel{flex:1.08 1 0}
  .chat-messages{padding-left:28px;padding-right:28px}
}
@media(max-width:900px), (pointer:coarse) and (max-height:600px){
  .send-content-panel,.chat-panel,.preview-panel{
    flex:0 0 100%;width:100%;max-width:100%;min-width:0;
    transition:transform .28s cubic-bezier(.22,.61,.36,1)
  }
  .send-content-panel{order:1;transform:translateX(-100%)}
  .chat-panel{order:2;transform:translateX(-100%)}
  .preview-panel{order:3;transform:translateX(-100%)}
  .main.tab-send .send-content-panel,
  .main.tab-send .chat-panel,
  .main.tab-send .preview-panel{transform:translateX(0)}
  .main.tab-preview .send-content-panel,
  .main.tab-preview .chat-panel,
  .main.tab-preview .preview-panel{transform:translateX(-200%)}
  html.cw-keyboard-open .topbar,
  html.cw-keyboard-open .ctx-bar{display:none}
  html.cw-keyboard-open .main{border-radius:0}
  .chat-messages{padding:14px 10px 6px}
  .chat-msg{max-width:none;margin-bottom:16px}
  .chat-msg.assistant .bubble{padding:11px 12px;border-radius:15px}
  .chat-msg.user .bubble{padding:9px 12px;border-radius:15px;border-bottom-right-radius:5px}
  .chat-input-area{padding:6px 10px max(8px,env(safe-area-inset-bottom))}
  .composer{border-radius:17px;box-shadow:0 4px 16px rgba(16,24,40,.07)}
  .preview-header{height:46px}
  .preview-body{padding:12px}
  .send-content-panel .cw-send-head{padding-top:12px}
  /* ★v3.1.25 移动端左栏（通用提示词等按钮区）纵向滚动加固：高度链必须逐级约束，
     否则内容把面板撑高后外层裁切、内部 .cw-send-cols 不出现滚动条 */
  .send-content-panel{height:100%;max-height:100%;min-height:0;overflow:hidden}
  .send-content-panel .cw-send-panel{height:100%;max-height:100%;min-height:0;overflow:hidden}
  .send-content-panel .cw-send-cols{flex:1 1 0;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain}
  .send-content-panel .cw-send-cols>.cw-send-col.active{min-height:0}
  .compact-checkpoint-msg{padding:0 8px;margin-bottom:16px!important}
  .compact-checkpoint-meta{display:none}
  .compact-checkpoint-time{padding-left:43px}
}
@media(orientation:landscape) and (max-height:600px){
  .chat-messages{padding-top:8px}
  .chat-msg{margin-bottom:12px}
  .ctx-bar{min-height:36px;padding-top:3px;padding-bottom:3px}
  .chat-input-area{padding-top:4px}
  .composer{padding:6px 8px 4px;border-radius:14px}
  .composer .chat-input{min-height:34px;max-height:70px;padding-top:2px;padding-bottom:4px}
  .composer-bar{margin-top:0}
  .circle-btn,.composer .btn-send{width:32px;height:32px}
}
@media(prefers-reduced-motion:reduce){
  .app{animation:none}
  .composer .btn-send.is-waiting .send-spinner{animation:none}
  .composer .btn-send.is-waiting{transition:none}
}
/* 极矮横屏（常见于手机横屏 + 键盘）：保留输入/发送与顶栏，收起次要工作流栏，
   把有限高度优先留给聊天内容；正常 844×390 横屏不受此规则影响。 */
@media(orientation:landscape) and (max-height:240px){
  .topbar{min-height:30px;padding-top:2px;padding-bottom:2px}
  .topbar h1{font-size:.78em}
  .ctx-bar{display:none}
  .chat-messages{padding-top:4px}
  .chat-msg{margin-bottom:8px}
}
`;

