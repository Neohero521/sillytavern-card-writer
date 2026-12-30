import { _cwAutoContOn, _cwGenRoute, _cwListExtensionPromptSources, _cwPluginBridgeOn } from '../ai/bridge.js';
import { CW_OUTPUT_AUTO_FLOOR, _cwGenCapDiag, _cwOutputTokenPref } from '../ai/model.js';
import { _cwExtVersion } from '../core/meta.js';
import { _cwAutoRetryOn, _cwGenTimeoutSec, escHtml } from '../render/preview.js';
import { _cwGenBoxSummary, _cwPromptOverrideGet, _sendDoc } from './send-panel.js';

// ★v3.1.25 应用内更新日志：解决用户反馈「更新日志全屏才能看到且无法滚动」，弹窗 body 独立滚动、移动端 94dvh
export function _cwShowChangelogModal() {
  const D = _sendDoc();
  const old = D.getElementById('cwChangelogModal');
  if (old && old.parentNode) old.parentNode.removeChild(old);
  const ENTRIES = [
    { v: '3.2.8', date: '2026-12-30', items: [
      '修掉数据丢失级问题：把世界书条目从「触发」改成「常驻」，以前会多出一条除常驻/触发外完全一样的重复条目，接着让 AI 自检时两条被一起删光。现在状态切换一律原地改（uid → 内部 id → 归一名称逐级定位），条目数不变；定位不到时若已有同名条目，直接报「疑似同名不同源」交给人确认，不自动新建；同名多条时删除操作拒绝执行（文本块与 JSON 两条入口都拦），必须点名 uid / 保留者；每次写盘后回读世界书核对条目总数（状态切换必须 n→n），不一致立刻回滚并点名异常条目；自检只出报告不改结构。'
    ]},
    { v: '3.2.7', date: '2026-12-29', items: [
      '全仓不截断：30 万字的附件正文、整本粘贴的文本、聊天历史与前文、世界书条目、人物设定与示例对话、记忆与摘要，以及任何拼进提示词的字段，一律原样全文送入模型；界面上的省略只留在显示层、可以展开、且不会写回存档或提示词。原来那些「内容过长已截断 / 仅预览前 20000 字」的提示，改成如实回报载入字数（「已载入全文 N 字」）；模型上下文真的不够时直接报错说明原因，不再偷偷裁剪。'
    ]},
    { v: '3.2.6', date: '2026-12-28', items: [
      '修正 3.2.5 的过度改动：3.2.5 把非 yaml 的代码块也改成了默认展开，与本意不符。现只有 yaml 变量块恒平铺（不渲染折叠条，不存在折叠/展开），json / javascript / html 与无语言标记的代码块恢复 3.1.66 原行为——默认折叠成一条带标签的标题栏，点一下展开、再点收起。'
    ]},
    { v: '3.2.5', date: '2026-12-28', items: [
      'AI 回复里的 ```yaml 变量块不再折叠：此前所有代码围栏在气泡里都只显示一条 80 字预览的折叠条，要点开才看得到 MVU 变量块全文。现 yaml 直接平铺展开、连折叠条都不出（yaml 不参与折叠/展开这回事）。「默认展开正文」开关与 3.1.44 的「正文不渲染折叠条」行为保持原样。'
    ]},
    { v: '3.2.4', date: '2026-12-27', items: [
      '移动端竖屏发图后输入框打不进字、发送键点不到：根因是 `#composer` 的移动 row 布局遇上图片预览条 `flex:0 0 100%` 把输入区挤出行外。现 row 布局加 `flex-wrap`、预览条按行占位，并把 `.chat-panel` 的横向 scrollLeft 归零；真机 22/22 断言通过。'
    ]},
    { v: '3.2.3', date: '2026-12-27', items: [
      '清 3.2.2 残留：世界书改条目级三方合并（冲突显式报 `WB_ENTRY_CONFLICT`，不再整份覆盖）、REST 兜底补头像二进制替换与写后角色重载、四个裸 localStorage 键迁到 `cw_` 前缀（新键写成功才删旧键、失败回退、读取 `??` 兜底）、真实 JSR 4.12.2 共存验证与探测对账、新增 `README.en.md` 与 manifest 英文字段。'
    ]},
    { v: '3.2.2', date: '2026-12-27', items: [
      '按独立审计整改六项必修：不再硬依赖 JS-Slash-Runner（无 JSR 时走 `/api/characters/*`、`/api/worldinfo/*` 与 `generateRaw` 的 REST 兜底）、补官方 `disable` 生命周期 hook 与禁用后全局/监听器清理、宿主的 `fetch` 与 28 个全局做可还原包装、远程运行时 URL 全部锁 commit、工程卫生与合规文档。'
    ]},
    { v: '3.2.1', date: '2026-12-26', items: [
      '扩展可独立启动：安装目录名变化不再影响入口解析、补 CSRF 头获取（改走 import("/script.js") 具名导出）、宿主 `fetch` 可还原、补齐官方 lifecycle hooks。'
    ]},
    { v: '3.2.0', date: '2026-12-26', items: [
      '彻底重写为模块化 SillyTavern 扩展：3.1.66 那个 49524 行单闭包脚本拆成 `manifest.json` + 薄入口 `index.js` + `src/` 模块树（97 个模块、编辑器 13 个 part），功能与 3.1.66 一对一，由 `tools/equiv.mjs` AST 指纹闸门守等价。'
    ]},
    { v: '3.1.66', date: '2026-12-22', items: [
      '前端正则保存后少了 ```html 包裹的修复：此前「自动剥壳」（默认开启）会把查找式和替换内容的首尾代码围栏一并剥掉，替换内容里的 ```html 界面外壳在保存到卡、写入酒馆时被吃掉，界面渲染成纯文本。现自动剥壳只作用于「查找」，替换内容原样保留；正则管理器里的单条「剥掉查找式外壳」与「一键剥查找外壳」同样只处理查找，替换内容一律不动。',
      '自动剥壳相关说明与按钮文案同步更新（明确「只剥查找式，替换内容里的 ```html 包裹保留」），替换内容需要清理围栏时直接在编辑框里手改即可。'
    ]},
    { v: '3.1.65', date: '2026-12-21', items: [
      '深度保护：修复「在酒馆里手调好的 @D 深度，回到写卡器改一次内容就被压回卡内旧值」——全链路实测确认根因是写入时按条目名整条覆盖（position/depth/order 全量覆盖酒馆侧现值）。现给条目加内部标记 _depthExplicit，只有 AI 在操作块里显式写 depth 时才置位并允许覆盖；推断/模板/历史带入的 depth 一律沿用酒馆侧现值。首次新建条目仍用卡内值，MVU 系统条目逻辑不变。',
      '出口条目（position=7）修复：写入酒馆时此前被降级成 P4 深度注入，{{outlet::名称}} 完全不生效。根因是位置枚举转字符串时缺少 7→outlet 分支，sanitize 与兼容层 _wbPosNum 也都没有 outlet，最终兜底成 atDepth=4；同时兼容层没把 outlet_name 写成酒馆要求的 outletName 顶层字段，酒馆 world-info.js 的 outlet 分支会「no outlet name」整条跳过。现三处补 7→outlet，并写入 outletName。',
      '条目 order 兜底补 extensions.order：部分卡（含旧版写卡器导出、AI 只写 extensions 的情况）顺序值只存在 extensions.order，导出/写入时只读顶层字段会让所有条目统一塌成默认 100，预算裁剪顺序失效。现 buildExportCard、normalizeWorldInfoJSON、条目合并三处都做顶层与 extensions 双向同步。',
      '写入酒馆时不再自动给条目正文包裹 <名称_idN> 标签：此前每次写入都会给所有条目正文套一层 <自定义条目_id1>…</自定义条目_id1>，导入酒馆后正文里全是这类标记。现写入前只做浅拷贝，正文原样落库；AI 或作者自己写进内容的标签保留不动，MVU 系统条目行为不变。'
    ]},
    { v: '3.1.64', date: '2026-12-20', items: [
      '世界书条目生成支持 @D 注入深度按语义分配：此前新建条目的深度一律兜底 4，而 AI 输出的 upsert 示例里写死 depth=4、修改条目时照抄，手动调好的深度每次改动又被打回 4。现按酒馆官方机制（只有位置 P4/at_depth 读 depth：0=插在最后一条消息之后、离生成点最近影响最强；1=最后一条之前；2-3=近期场景；4=默认；5-8=远期伏笔；同深度同身份会合并成一条消息、order 决定拼接顺序）自动推断——当前状态/任务/进度→@D2，紧急/正在进行→@D1，伏笔/回忆→@D5，其余保持 4；MVU 系统条目仍由模板固定（变量列表 1、更新规则/输出格式 0），推断不介入。',
      '操作块示例不再预填 depth=4，改为说明「仅在确实要控制注入深度时才写」；修改原则明确禁止改内容时顺手重写 position/depth/order（尤其禁止把所有条目统一压成 depth=4）；条目正文注入时每条回显当前「定位:P/@D」，让 AI 有据可依地保持原有定位。',
      '预览卡片深度标签修正：改读 extensions.depth（卡内条目主存位，此前读顶层常为空导致看不到深度），且只在位置 P4 时显示为 @Dn（非 P4 写了也不生效，不再每条挂一个 D4），悬停可查看深度语义说明。'
    ]},
    { v: '3.1.63', date: '2026-12-17', items: [
      '预览面板「世界设定集」条目卡片紧凑化：把原本折到标题下方第二行的 ~Token 字数、常驻/触发徽章、P 优先级与删除钮全部移到条目标题右侧同一行，标题过长时以省略号让位，手机竖屏 / 横屏 / PC 窄窗都不再换行占高；删除钮由垃圾桶 emoji 改为常显的叉叉（×）图标，触屏可直接点击；P 标签增加悬停说明（ST 插入位置 position，P- 表示未显式设置）。脚本、正则等其他折叠条目沿用原布局，不受影响。'
    ]},
    { v: '3.1.62', date: '2026-12-17', items: [
      '消息导航弹层改为以用户消息为目录：此前按顺序列出全部消息，AI 思考 / 执行消息占多数，导航被噪声淹没；现只收集用户发送的消息（.chat-msg.user），按用户发言顺序编号、统一显示「我」标签与摘要，当前视口附近的用户消息高亮，点击平滑滚动并闪烁定位；没有用户消息时显示空态。相邻上一条 / 下一条仍在全部消息间逐条跳转，不受影响。'
    ]},
    { v: '3.1.61', date: '2026-12-16', items: [
      '修复移动竖屏软键盘弹出、输入多行文本时主输入框右侧空出一条竖白的问题：3.1.57 移动 row 布局下展开钮已绝对定位到右侧按钮列上方、与文本框水平不重叠，但仍沿用 PC 纵向布局为展开钮预留的 textarea 右内边距 38px，导致多行文本每行右侧空出一截；现移动竖屏文本框右内边距与左侧对称收为 4px、文本占满输入区，PC / 手机横屏（>480px 纵向布局）仍保留 38px 避让右上展开钮，移动单行与展开全屏态不受影响。'
    ]},
    { v: '3.1.60', date: '2026-12-16', items: [
      '「更多操作」面板全端统一为 4 列等大平铺网格：PC、手机横屏、平板与移动竖屏一致，拍平分组容器 / 内层网格 / Agent 动作条 / 附件菜单（display:contents），隐藏拖拽条、「更多操作」头部与 0% / 已保存状态行，去掉宽屏 auto-fill 不定列数与按栏目分栏；PC / 横屏面板改为宽幅大圆角浮卡（max-width 1060、按钮 84px 高），并把 sheet 层级提到 composer 之上（>480px z-index 1250）修复底部按钮被输入栏遮挡；移动竖屏保留 3.1.58 的等宽对齐、composer 同步抬升与开合动画。'
    ]},
    { v: '3.1.59', date: '2026-12-16', items: [
      '移动竖屏顶部模型徽章详情弹层修复窄屏左缘溢出：旧移动规则把弹层设为 right:0 + 固定 282px，而徽章位于顶部栏左侧，弹层右缘对齐徽章右缘后左缘被推出屏幕，模型名 / 同步按钮 / 接口地址开头被裁切；改为移动视口内悬浮卡（CSS 左对齐 + 宽度 clamp 兜底，JS 打开时按徽章 rect 做 fixed 定位并 clamp 进视口、下方空间不足时上翻），窄屏内部可滚动、操作按钮可换行，PC 端绝对定位与布局保持不变。'
    ]},
    { v: '3.1.58', date: '2026-12-16', items: [
      '移动竖屏加号「更多操作」面板复刻豆包样式与动效：去掉面板顶部的拖拽条、「更多操作」标题、头部关闭钮与 0%/已保存状态行，关闭统一收敛到输入栏右端 ⊕ 展开后旋转成的 ×（另保留遮罩点击与 Esc）。',
      '面板改为与输入栏左右严格等宽对齐的悬浮圆角卡片（JS 按输入栏实测左右边距校准），不再贴屏幕两边；面板高度随按钮内容自适应、超高内部滚动，输入栏按「面板高度 + 间距」同步平滑上移到面板上方，收起时输入栏与面板同步平滑回落。',
      '补全输入栏收起时的 transform 过渡（此前仅展开态有过渡，收起会瞬切），面板下滑与输入栏回落使用同一缓动和时长；关闭瞬间先锁定面板展开高度、动画结束再释放内联高度与左右定位，并延迟到滑出动画结束后把面板移回原容器，避免 body 内边距回跳造成下滑抖动、DOM 移动打断动画，也避免切到宽屏后残留移动定位。PC 端面板布局、头部与分组保持不变。'
    ]},
    { v: '3.1.57', date: '2026-12-16', items: [
      '移动竖屏主输入栏初始改为单行胶囊：文本框与 ⊕/发送按钮同一行（多行时按钮贴右下），不再出现文本行与按钮行上下堆叠成两行；展开全屏编辑时恢复纵向布局，PC 端上下结构不变。',
      '移动竖屏点 ⊕ 打开更多操作面板时，输入栏平滑上移到面板（软键盘区）正上方并保持可见可点，面板高度贴合上次软键盘高度（无实测时按视口比例兜底），并按输入栏原底边到视口底的留白校准上移量使二者精确贴合；关闭面板后输入栏平滑回落原位。',
      '更多操作面板在移动竖屏下去掉分组标题与 Agent 子分组标签，分组/网格/动作条/附件菜单全部展平到同一四列网格，所有按钮统一尺寸、平铺排列，不再按栏目分散；点输入框即收起面板并由本次点击自然呼出键盘。PC 端面板保持原有分组与布局。'
    ]},
    { v: '3.1.56', date: '2026-12-16', items: [
      '修复移动端点击历史消息进入编辑、展开全屏后软键盘弹出时收起钮与输入框被顶出屏幕、无法点击的问题：消息编辑弹窗的移动全屏态此前沿用底部抽屉的 margin-bottom 键盘避让，height:100vh 叠加 margin-bottom:var(--cw-kb) 后卡片整体上移溢出视口。现展开全屏态改用 visualViewport 可视高度 --cw-vh 铺满可见区并顶部对齐、取消 margin 推高，composer 弹性收缩、底部操作栏固定，收起钮始终位于正文右上方可视区内可点；键盘弹出/收起时高度实时跟随。',
      '展开全屏时同步给编辑遮罩切换 is-expanded 类以顶部对齐，展开瞬间按当前可视区校准 --cw-vh；未展开的底部抽屉仍保留原 margin-bottom 上移避让，PC 端编辑弹窗布局不变。'
    ]},
    { v: '3.1.55', date: '2026-12-16', items: [
      '修复移动竖屏展开后右上角缩放按钮点不动、点击输入区无法呼出键盘的回归：移动三栏 .chat-panel 的滑入 transform 会形成独立堆叠上下文，而展开遮罩此前挂在 .app 下，跨容器盖住了被困在 .chat-panel 内的展开面板（按钮与文本框的触摸/点击实际落在透明遮罩上）。现移动展开时遮罩改挂 .chat-panel，与 composer 处于同一堆叠上下文，展开面板（z-1250）稳定位于遮罩（z-1240）之上；PC 端仍挂 .app 保持全屏压暗遮罩。',
      '展开态仍仅允许右上角缩放按钮收起（遮罩/空白点击不收起，PC 保留 Esc）；3.1.54 的键盘保持（按钮 mousedown 不抢焦点、键盘已呼出时在展开手势内同步 focus、动画结束不重复 focus）保留。'
    ]},
    { v: '3.1.54', date: '2026-12-16', items: [
      '修复移动竖屏展开时软键盘先收起再重新弹出的问题：展开/收起按钮按下时阻止其抢占输入框焦点，键盘已呼出时在展开同一手势内保持焦点，动画结束后不再重复 focus。',
      '展开态不再响应遮罩/空白区域点击收起，仅右上角缩放按钮可收起（PC 保留 Esc 快捷键），避免误触导致面板意外缩回。'
    ]},
    { v: '3.1.53', date: '2026-12-16', items: [
      '修复移动竖屏展开 / 收起时聊天界面被带走的问题：移动三栏聊天栏 .chat-panel 靠 transform 滑入可见，展开时不再强制解除其 transform（此前会让聊天栏横向跳回屏外）；composer 改为相对 .chat-panel 的浮层，从底部输入栏位置向上平滑扩展填满聊天栏，收起反向缩回输入栏。',
      '展开期间锁定 .chat-input-area 占位高度，composer 脱流后消息滚动区不发生纵向重排，聊天消息位置与滚动位置全程保持不变；移动动画由整页 slide 改回底部锚定的 FLIP 几何扩展（坐标换算为相对 .chat-panel），PC 端继续使用原 FLIP 居中大卡动画，打断 / 减少动态 / 兜底机制沿用。'
    ]},
    { v: '3.1.52', date: '2026-12-16', items: [
      '移动竖屏展开 / 收起动画改为豆包式整页上滑进入、下滑退出（transform GPU 合成），不再用几何 FLIP 插值宽高 / 内边距 / 圆角，避免移动端内部布局随动画重排与掉帧；PC 端继续使用 FLIP 原地变形。',
      '移动 slide 复用同一套打断 / 兜底 / 减少动态机制，快速反复开合可正确中断重入；收起收尾先撤展开状态再清内联，避免滑出终态取消瞬间闪回全屏。'
    ]},
    { v: '3.1.51', date: '2026-12-16', items: [
      '彻底重做主输入区展开 / 收起动画：改用 WAAPI FLIP 原地几何变形，展开时输入卡从内嵌位置与尺寸连续扩展为 PC 居中大卡或移动近全屏页，收起时反向缩回内嵌位置，位置、尺寸、圆角、内边距同步过渡；快速反复开合可打断重入，系统开启减少动态效果时直接切换。',
      '修复展开态收起按钮被遮罩 / 文本遮挡、点击被拦截的问题：遮罩改挂到 composer 所在的 .app 堆叠上下文，使展开面板（z-1250）稳定位于遮罩（z-1240）之上；收起钮固定在文本区右上留白区并提层加底，展开态文本右侧预留 46px，不再与长文本或滚动条重叠，PC 与移动一致。'
    ]},
    { v: '3.1.50', date: '2026-12-16', items: [
      '主输入区展开 / 收起动画优化为双向连贯过渡：移动端展开自底部上滑进入、收起对称下滑退出，PC 居中大卡缩放淡入、缩小淡出，展开 / 收起图标带弹性切换；收起时先播放退出动画再移除展开态（animationend + 480ms 超时兜底），快速反复开合可正确打断重入，遮罩淡入淡出与面板同步。',
      '修复旧版收起无退出动画（移动移除 class 瞬切、PC 固定高度回到 auto 无法过渡）的生硬感；展开态不再叠加 height 过渡，改由 transform / opacity 主导，多端动画曲线统一；3.1.49 的展开隐藏 ⊕、移动近全屏贴边、细滚动条与解除移动栏 transform 包含块等行为保留。'
    ]},
    { v: '3.1.49', date: '2026-12-15', items: [
      '对照手机豆包真机录屏细化主输入区展开态：进入展开大编辑面板后底部只保留蓝色圆形 ↑ 发送钮、隐藏 ⊕（收起回内嵌后恢复），发送钮在展开态略放大并右对齐；移动端展开由带边距圆角浮卡改为近全屏白色编辑页贴边显示（去圆角 / 投影与压暗遮罩、自底部上滑进入、顶 / 底留安全区），PC 仍为居中大卡。',
      '超过 3 行的文本区内部滚动时显示 5px 细滚动条（color-mix 取主题墨色透明度，明暗自适应），展开态文本顶部对齐、弹性填满并独立滚动；内嵌态 1/2/3 行分档、右上角展开钮、⊕ 粗描边圆圈与 3.1.47 网格面板均保持不变。'
    ]},
    { v: '3.1.48', date: '2026-12-15', items: [
      '修复编辑靠前的用户消息后点向上箭头（修改并重试）未撤回后续内容的问题：现在会先无条件截断该用户消息之后的全部消息（含后续用户消息与 AI 回复）并回滚对应卡片修改，再以修改后的内容重新生成；不再依赖其后第一条必须是 AI 回复。',
      '主输入区复刻豆包长方形圆角 composer：文本区在上、底部按钮行在下，⊕ 改为粗描边圆圈并加粗加号；输入框按行数自适应（1 行基础高度、2 行增高、达到 3 行显示右上角展开按钮、超过 3 行文本区内部滚动），点展开按钮输入区向上扩展为大编辑面板（移动近全屏 / PC 居中大卡），按钮变为收起图标，Esc / 遮罩可收起；保留 3.1.47 的 ⊕ 更多操作网格面板、蓝色 ↑ 发送钮与全部原 id / 事件。'
    ]},
    { v: '3.1.47', date: '2026-12-15', items: [
      '输入区改为豆包风胶囊（手机 / PC 统一形态）：空态只保留最右侧 ⊕，输入内容或添加附件后 ⊕ 平滑左移、右侧滑入蓝色圆形 ↑ 发送钮；生成中发送钮常驻（spinner + 长按停止），不再显示多余的相机 / 语音入口与清空钮占位，输入框聚焦光标与多行自适应保留。',
      '新增 ⊕ 底部图标网格面板（参考豆包加号面板样式）：点 ⊕ 时图标旋转为 ×、面板自底部上滑并带遮罩，点遮罩 / × / Esc 关闭；深度思考、资料优先、上下文用量、上传图片 / 文件、Agent / MVU / 前端 / 继续 / 重做 / 查看进度 / 清空等全部快捷动作，以及发送内容、写入酒馆、导入角色卡、阶段百分比与保存状态统一收进面板网格，顶栏仅保留「更多」与「关闭」。所有控件保留原 id 与事件，仅在渲染后迁移 DOM 节点，开关高亮、上下文弹层、动态动作条重建与长按停止等行为保持不变。'
    ]},
    { v: '3.1.46', date: '2026-12-15', items: [
      '生成中发送按钮不再显示黄色圆形暂停方块：改为中性深色底 + 旋转 spinner，长按过程保留底部进度条与按压缩放反馈（进度条由琥珀色改为白色），停止中不再使用琥珀黄脉冲，避免“黄色暂停一直挂着却没真正停下”的误导。',
      '长按停止改为真正中断：requestAbort 在视觉请求 abort、按 generation_id 精准 stopGenerationById 之外，无条件兜底调用 stopAllGeneration 与 ST 原生 stopGeneration，并同步停止 Agent 循环；新增 6 秒停止看门狗——若底层请求因停止函数缺失 / 不响应 abort 而未在 finally 复位，强制解锁发送按钮与状态（迟到结果仍由 _abortRequested 检查点丢弃，不写入卡片），生成正常结束时 finally 清除看门狗。'
    ]},
    { v: '3.1.44', date: '2026-12-15', items: [
      '「更多 → 偏好 → 默认展开正文」开启后，AI 回复的正文分区直接平铺显示、不再渲染「答 正文 收起」折叠条（代码 / 操作块 / 思考 / 标签等分区仍保留各自折叠，不受影响）；关闭开关恢复原有折叠条与点击展开行为，切换即时重渲染。',
      '强化 Agent 聊天正文的 Markdown 规范：系统提示词把「跟用户说明的话」从一句话要求扩成完整强制清单（标题层级、段落空行、加粗 / 行内码、无序 / 有序列表、GFM 表格、引用、分隔线、代码围栏与标记成对闭合，禁止糊成一大段或用非 Markdown 符号代替结构），前端 fmtBubble 已支持对应渲染；::: 操作块内的世界书条目 content / description / 开场白仍遵循各自字段规范（条目 YAML 中文格式、描述分段分点），不整体套 Markdown 围栏。'
    ]},
    { v: '3.1.43', date: '2026-12-15', items: [
      '聊天气泡改为豆包风视觉（参考手机端录屏与三张编辑区截图）：用户消息由灰底深字改为豆包蓝 #0064FC 实心气泡 + 白字 + 白色半透明多行下划线 + 柔和蓝色投影，大圆角、尾角略收；AI 消息由透明无气泡改为淡灰 #F5F5F5 圆角卡片 + 近黑字 #1D1D1D，行内代码用白底胶囊；窄屏/触屏正文放大到 15px、行高放宽、系统无衬线字体，暗色主题同步适配（蓝气泡提亮、AI 灰卡转深灰），流式生成中的临时气泡保持透明、完成后再套卡片。',
      '点击气泡直接进入编辑：用户消息单击气泡主体即打开编辑（对标手机端「点蓝色消息→底部修改抽屉」），不再先弹操作条；AI 消息因含思考行/代码块/折叠分区，保留「修改/复制/撤回/重试」胶囊操作条避免误触。PC 精细指针下 hover 用户气泡浮现操作条，复制/撤回/重试入口不丢；点击图片、链接、代码、折叠头或正在选中文本时不触发编辑。',
      '消息编辑区 composer 化：旧的居中 640px 弹窗升级为参考图一/二/三的大圆角 composer 卡片——白色圆角卡 + 柔阴影、左侧相机、右侧 ⊕ 与蓝色圆形 ↑ 主按钮，空内容时主按钮禁用、有内容高亮，文本框多行自适应高度，右上角展开全屏编辑；窄屏/触屏变为底部抽屉并通过 visualViewport 做键盘避让与底部安全区适配。主按钮为「修改并重试」（支持 Ctrl/⌘+Enter），次按钮「仅保存」；⊕ 菜单兜底提供复制原文/撤回本条/重试生成/展开全屏，移动端用户消息也能访问这些操作。完整复用既有保存校验、图片 payload 保留、AI 改动 diff 反馈与修改后重试语义。',
      '本轮未做：图三的语音输入按钮（写卡器当前无语音输入能力，避免放假按钮）；相机按钮本轮仅保留本条已有图片、不新做图片上传管线（后续可接主输入框图片上传）。'
    ]},
    { v: '3.1.42', date: '2026-12-15', items: [
      '应反馈放宽 MVU 开场白口径：不再强制 <UpdateVariable> 内每个变量非空，移除 3.1.41 的空值 warn（MVU_OPENING_EMPTY_INITVAR）与导出空值告警——空集合 {} / []、nullable null、初始空串是否合法由该卡第3条 [mvu_update]变量更新规则与第1条 zod schema 决定，脱离卡片规则的静态判空会误报。',
      '开场白生成提示词改为「格式与更新规则合规优先」：<UpdateVariable> 的 <initvar>/<JSONPatch> 结构、操作（replace/delta/insert/remove/move）与路径严格遵循本卡第5条变量输出格式与第3条变量更新规则，并与 zod schema / [InitVar] 对应；规则允许的空值可保留、不编造数据，同时禁止非法 JSON、未知操作、路径错位与改写 _/$ 只读字段。保留 3.1.40 的 <UpdateVariable>/<StatusPlaceHolderImpl/> 标签存在性校验。'
    ]},
    { v: '3.1.41', date: '2026-12-15', items: [
      'MVU 开场白 <UpdateVariable> 内变量非空：新增 _cwCheckMvuOpeningEmptyVars 纯函数，解析开场白 <UpdateVariable> 块内 <initvar> YAML 的叶子空值（裸键留空、null/~、空字符串、空数组 []、空对象 {}、块标量无内容）与 <JSONPatch> add/replace 的空 value；父映射容器键（下有更深缩进子键）不误报，数值 0 与布尔 false 视为合法值。校验面板对空变量推 warn（code=MVU_OPENING_EMPTY_INITVAR，不阻断保存），导出 / 写入最终关口 console 告警；非 MVU、空开场白、无 UpdateVariable 块自动跳过。',
      '提示词三处强化开局块填实：主系统提示词开场白1、手动「生成开场白」模板、MVU_INITVAR_SPEC 方案A/B 均要求开场白 <initvar>/<JSONPatch> 每个变量填到叶子值，禁止空值与占位文案；同时明确静态 [InitVar] 世界书条目的 {} 动态集合占位（zod prefault）不受此限，只有开场白开局块代表这一局具体状态、必须填实。'
    ]},
    { v: '3.1.40', date: '2026-12-15', items: [
      '开场白改为按需生成：主系统提示词不再默认引导 AI 输出 first_mes / alternate_greetings，仅在用户明确要求写开场白 / 开局 / 第一句话，或手动点「生成开场白」按钮时才生成；空开场白不再报校验告警，进度行显示「—（按需生成）」。',
      'MVU 卡开场白强制双标签：使用 MVU 变量系统时，开场白1 与每条备用开场白都必须含 <UpdateVariable> 开局初始化块（<initvar> 或 <JSONPatch>）并以 <StatusPlaceHolderImpl/> 收尾；非 MVU 卡不手写占位标签。新增 _cwCheckMvuOpeningTags 检测，校验面板对缺失项给出 warn（不阻断保存），导出 / 写入最终关口 console 告警；StatusPlaceHolder 仍由装配层兜底追加，UpdateVariable 不自动编造以避免非法 YAML 导致开局解析失败。',
      '修复 MVU 状态栏「一次更新刷新全部楼层」：状态栏 iframe 新增 _cwIsLatestStatusMessage() 楼层守卫，仅最新 assistant 楼层监听 VARIABLE_UPDATE_ENDED 实时刷新，历史楼层只渲染本楼层 message 变量快照、不监听全局事件；第7条占位符提醒改为仅当前最新回复末尾输出一次，MVU 正则说明同步多楼层治理。'
    ]},
    { v: '3.1.39', date: '2026-12-15', items: [
      '修复 AI 偶发把 XML 风格开标签写成漏结尾尖括号（如 <Analysis 后直接换行或紧接下一个 <）导致后续解析 / 渲染吞内容：AI 回复最终清洗时自动补全——遇到下一个标签形态的 < 前先补 >，全文结束仍未闭合也在末尾补 >；仅处理 <字母 或 </字母 开头的标签形态，``` 代码围栏、::: 操作块内的 script/regex 代码与行内代码整体跳过，避免把 i<n 等比较运算符误补成标签。'
    ]},
    { v: '3.1.38', date: '2026-12-13', items: [
      '「更多 → 偏好」新增「展开时显示任务角标」开关（默认关闭）：开启后写卡器主面板展开、AI 生成或写入酒馆时，左下角悬浮球也会显示橙红运行角标，方便边看面板边切换窗口时保持任务状态可见；关闭则保持原有“仅面板收起 / 后台运行时显示”的行为，收起态角标不受影响。'
    ]},
    { v: '3.1.37', date: '2026-12-13', items: [
      '「更多 → 偏好」新增「写入前删除同名角色」开关（默认关闭，勾选才启用）：开启后点顶栏「写入酒馆」，若酒馆已存在同名角色，会先弹窗列出将删除的角色与绑定主世界书，确认后删除旧角色卡（保留历史聊天记录）并连带删除其绑定的旧主世界书，随后全新写入，避免旧世界书条目残留；无同名角色时直接写入不打扰，取消确认则不删不写。'
    ]},
    { v: '3.1.36', date: '2026-12-13', items: [
      '「更多 → 偏好」新增「写入后打开角色」开关（默认关闭，勾选才启用）：开启后点顶栏「写入酒馆」成功，会自动关闭写卡器界面，并在酒馆中切换打开该角色聊天；关闭时保持原有写入后停留在写卡器的行为。开关状态持久化，刷新后保留。'
    ]},
    { v: '3.1.35', date: '2026-12-13', items: [
      '模型徽章新增「自动刷新当前模型」开关（默认开启）：关闭后停止 4 秒轮询与每次生成前的自动刷新，仅在点「立即同步」或重新打开写卡器时更新显示；关闭状态下徽章状态点变灰并在悬停提示。',
      '悬浮图标 PC 端首次使用默认停靠左侧（写卡器预览面板在右侧，左侧不遮挡内容）；长按快捷菜单新增「停靠左侧 / 停靠右侧」单选项，当前停靠侧高亮并记忆，窗口缩放时按同侧锚定；老用户已有位置 / 边缘记忆不强制迁移，移动端仍保持右侧默认。',
      '修复悬浮图标长按弹出的快捷菜单在点击写卡器编辑器内部时不自动关闭的问题（编辑器是独立 iframe，父文档的点击监听收不到 iframe 内事件）：菜单打开时额外监听编辑器内指针按下，点击菜单与图标以外区域即关闭，Esc 同样可关闭；菜单关闭或扩展卸载时正确解绑监听。',
      '正则脚本管理新增「自动剥壳」开关（默认开启）：AI 输出、弹窗保存与写入酒馆转换时，自动剥除误加在正则外层的首尾 markdown 代码围栏，避免正则被壳包裹导致失效；原有的单条 / 一键「剥外壳」手动操作保留。',
      '正则脚本管理新增「写入时同步」开关（默认开启）：点顶栏「写入酒馆」时自动把本卡正则同步到酒馆；关闭后写入酒馆跳过正则同步（角色卡主体、世界书、脚本与封面不受影响），正则弹窗内的「保存并同步酒馆」仍可手动强制同步。'
    ]},
    { v: '3.1.34', date: '2026-12-13', items: [
      '左上角新增「当前酒馆模型」徽章（PC 优先设计）：实时显示酒馆当前模型名与来源（OpenAI 兼容 / Claude / Gemini / DeepSeek 等），状态点指示是否读取到模型；点击徽章展开详情（模型 / 来源 / 接口地址），支持「立即同步」手动重读酒馆配置、「复制模型名」。写卡器生成始终走酒馆生成接口、跟随酒馆当前模型，在酒馆切换模型后点「立即同步」或重新打开写卡器即可刷新显示。',
      '修复 PC 窗口收窄（三栏压缩 / 笔记本屏）时右侧预览「世界书条目」名称被右侧标签挤没、看不见的问题：条目头改为弹性换行布局，名称保留最小可见宽度并以省略号收尾，标签组在窄屏自动换到名称下方整行排列，名称始终可见。',
      '世界书条目头支持独立吸顶悬浮：展开较长条目向下滚动时，该条目标题停在分区总标题下方，无需滚回顶部即可收起；同时修复条目折叠 / 展开后预览滚动位置跳到下方条目的问题，折叠后视图稳定停留在当前条目（仅校正预览滚动容器，不使用会带偏三栏横排的 scrollIntoView）。'
    ]},
    { v: '3.1.33', date: '2026-12-10', items: [
      '修复 PC 端「通用提示词 / 写作内容 / 发送数据 / 专项规范」四个分类标签横滚到尽头后，滚轮继续冒泡、连带纵向滚动到下方按钮栏造成误操作：标签条可横滚时滚轮一律转为横向滚动并在边界吞掉，到头停住不再带动整栏；仅当标签内容不溢出时才保留整栏纵向滚动。',
      '修复写卡器 Agent 收不到原生思考（酒馆主聊天、chatbox-lite 等工具均有思考内容）：在酒馆助手实时 reasoning 事件之外，新增订阅酒馆核心 stream_reasoning_done 完成事件作为静默生成兜底；思考字段提取参考 chatbox-lite 补全 reasoning_content / reasoning / thinking 及 Anthropic thinking、Gemini thought 结构；「导出诊断信息」新增核心事件、助手事件、generate 返回结构与可用 reasoning 事件名，便于定位中转站通道。',
      '修复悬浮图标靠右时刷新并最大化窗口后跑回屏幕中间、最大化瞬间闪烁：自由位置新增水平比例记忆，窗口缩放按比例重算（靠右不再因旧绝对坐标偏移到中间）；resize 改为 rAF 逐帧跟随，消除 100ms 节流延迟跳动；图标首次定位前先隐藏，避免首帧闪到默认位置。'
    ]},
    { v: '3.1.32', date: '2026-12-10', items: [
      '修正 PC 端「通用提示词 / 写作内容 / 发送数据 / 专项规范」四个分类按钮的横向滚动：3.1.28 误把分类面板里带开关的发送项卡片横排成卡片行，现恢复为纵向列表；顶部四个分类标签改为对标聊天区快捷条，支持鼠标滚轮横向滚动与按住拖拽，到达边界自动交还给整栏纵向滚动，移动端仍保持触摸滑动。',
      'Agent / 正常（聊天）模式选择现在会被记住：切换后写入本地存储，刷新页面不再回到默认的 Agent 模式。',
      '消息「修改」弹窗新增「修改并重试」：保存修改后立即重新生成（用户消息以新内容重发并重生下方 AI 回复；AI 回复按既有重试规则重新生成），一次完成，无需先保存再手动点重试。',
      '新增正则脚本可视化管理：「发送内容 → 专项规范」顶部提供「正则脚本管理」入口，可直接查看 / 修改每条正则的名称、查找正则、替换字符串与停用状态，一键剥除 AI 误加的 markdown 代码外壳，支持新增 / 删除，保存到当前卡并可直接同步到酒馆正则面板。',
      '「更多 → 导出诊断信息」新增「思考内容通道」一节：导出显示思考开关状态与最近一次 reasoning 通道的实时 / 原始 / 最终字数，便于区分「开关未开」与「模型 / 中转站未返回思考内容」。'
    ]},
    { v: '3.1.31', date: '2026-12-10', items: [
      '顶栏「写入酒馆」「导入角色卡」改为无底色描边按钮：去掉蓝紫 / 青绿渐变实心底，透明背景配主题变量描边与文字，图标换回随主题变色的线性 SVG，浅色 / 深色主题下都清爽统一；hover 仅给次级面淡底与轻微上浮，移动端仍为 36px 圆形描边钮。'
    ]},
    { v: '3.1.30', date: '2026-12-10', items: [
      '顶栏「写入酒馆」「导入角色卡」两个主按钮改用 AI 生成的专属白色图标（透明底 PNG 以 base64 内嵌，PC 与移动端一致），替换原线性 SVG 字形；图标在蓝紫 / 青绿渐变底上保持高对比与小尺寸清晰度。',
      '图标资源直接内嵌扩展脚本，srcdoc 弹窗内无需额外静态文件路径，避免相对路径 404。'
    ]},
    { v: '3.1.29', date: '2026-12-10', items: [
      '顶栏「写入酒馆」（蓝紫）与「导入角色卡」（青绿）两个主按钮统一克制化重设计：保留品牌渐变、细描边、柔和投影与清晰图标（不做极简扁平），但移除常驻呼吸光晕、周期扫光、图标弹跳、hover 放大与霓虹外扩光环等炫技动效，只在悬停/按压时给出轻微反馈；PC 为带文字胶囊，手机端统一为 36px 圆形图标钮。',
      '恢复顶栏「导入角色卡」按钮：3.1.28 曾按反馈移除，现按复核意见保留在「写入酒馆」旁，点击仍打开同一个导入角色卡弹窗；预览头部与「更多 → 工作区」的导入入口保持不变。'
    ]},
    { v: '3.1.28', date: '2026-12-10', items: [
      '修复写世界书条目时正文被污染：AI 输出的驼峰元信息（ignoreBudget=true、matchWholeWords=false 等）现在与蛇形写法等价识别并从正文剥离，不再残留在条目第一、二行；同时自动清除 AI 自创的 <铁律_id10>、<写作提示词_id3> 这类包裹标签（保留内部正文，合法的 <StatusPlaceHolderImpl/>、<UpdateVariable> 等标签不受影响）。',
      '左侧「通用提示词」等按钮区在 PC 端改为横向滑动卡片行（类似聊天区顶部的快捷按钮条），鼠标滚轮在卡片行上直接横向滚动，到达边界后恢复整栏纵向滚动；手机端仍保持纵向堆叠。',
      '预览栏「备用开场白」支持逐条查看与双击手动编辑：每条备选开场白独立成段、显示字数，可直接修改保存，也可点「新增备用开场白」手动添加；修复旧版数组字段编辑被逗号拼接的问题。',
      '顶栏「导入角色卡」大按钮按反馈移除（导入入口保留在右侧预览头部与「更多 → 工作区」）；导入/导出图标换成更直观的托盘下载/上传语义图标（↓入托盘=导入、↑出托盘=导出），跨平台显示一致。',
      '「写入酒馆」按钮去掉常驻呼吸光晕、周期扫光和图标弹跳：主操作改为静态品牌渐变，仅在悬停/按压时给出克制反馈，避免持续闪烁干扰注意力；系统开启「减少动态效果」时完全无动画。',
      '「显示思考内容」二次修复：摘要合并等增量重绘不再丢失思考行（缓存回退 + 流式实时思考累积兜底）；当模型/中转站本轮未返回思考通道时，会明确提示「开关只控制显示、无法凭空生成」并记录诊断信息，不再表现为「打开没反应」。'
    ]},
    { v: '3.1.27', date: '2026-12-10', items: [
      '修复「一写备用开场白就提示变量/标签块未闭合、触发自动续写却反复失败」：自闭合状态栏占位标签（<StatusPlaceHolderImpl/>，开场白与 MVU 的标准写法）以及代码围栏内的标签示例不再被误判为输出截断；同时新增酒馆宏 {{...}} 断在中间的检测与自动补全。',
      '自动续写遇到中转站 502/503/连接重置或额度不足时立即停止，不再连续补发请求撞墙、多耗额度；改为明确提示「上游 AI 服务暂时不可用，已保留已生成内容，恢复后回复『继续』即可从断点续写」，不再只显示一直写失败。',
      '续写提示词按断点类型（操作块 / XML 标签 / 酒馆宏 / 代码围栏）给出精确规则：在备用开场白操作块内续写时不重发块头、不重复已写内容，块尾正确闭合，减少接缝重复与无效续写轮数。',
      '开场白生成提示词优化：备选开场白每条控制在 300-500 字、多条用分割线分隔、块尾单独闭合；正文不手写系统占位标签（保存时自动补全）、宏成对闭合，从源头降低单轮输出过长被截断的概率。',
      '续写中断或兜底闭合时，已生成的部分仍会保留，回复「继续」即可从断点补全，无需整段重新生成。'
    ]},
    { v: '3.1.26', date: '2026-12-09', items: [
      '修复 PC 端左侧「生成设置 / 通用提示词」区域鼠标滚轮无法滚动：整个左栏改为单一滚动容器，分类标签吸顶、底部操作条吸底，滚轮停在任意区块都能上下滚动。',
      '修复「显示思考内容」打开后思考过程仍丢失：流式实时思考现在会随最终消息一起保存，生成完成后可展开回看；切换开关会立即重绘已有消息，不再只对下一轮生效。',
      '长对话新增消息导航：右侧悬浮按钮组新增「消息目录」（按顺序列出每条消息与摘要，点击跳转并闪烁定位）和上一条 / 下一条相邻跳转；回顶、回底图标换成箭头带横线的语义图标。',
      '消息内「正文 / 执行结果 / 代码 / 操作块」分区标题改为吸顶悬浮，长消息滚动时标题始终可见、随时可点折叠，与右侧预览区标题栏体验一致。',
      '导入 / 导出图标集中到右侧预览头部：统一为横箭头出入图标（导入角色卡、导出角色卡），「⋯」菜单内的聊天记录导出也换成同款图标。',
      '聊天记录补齐导入能力：预览头部「⋯ → 导入聊天记录」选择此前导出的 chatlog JSON，覆盖前二次确认，自动恢复消息、卡片数据与模块进度。'
    ]},
    { v: '3.1.25', date: '2026-12-09', items: [
      '生成超时可自行调整：生成设置 →「生成超时」提供 2/5/10/15/30/60 分钟选项，默认 10 分钟；旧版固定 5 分钟会把仍在生成（300~400 秒以上）的长任务误判为「模型没回应」强制中断。',
      '新增「出错自动重试」开关（生成设置内，默认开启）：关闭后出现空正文、思考停滞、流式失败时不再自动补发 1~2 次请求，避免额度浪费；同一次调用内部的后端降级不受此开关影响。',
      '修复移动端左侧栏「通用提示词」等按钮区无法纵向滚动的问题；提示词查看/编辑弹窗在手机上改为 94dvh 并加固滚动。',
      '顶栏与欢迎页显示扩展版本号（扩展 x.y.z），更新后可直接核对是否生效；「更多」菜单新增「更新日志」入口（本弹窗可滚动）。',
      '右侧预览面板的世界观、开场白等长段落默认折叠，避免每次对话结束自动展开一大段；手动展开/折叠状态会被记住（刷新页面后仍生效）。'
    ]},
    { v: '3.1.24', date: '2026-12-09', items: [
      '「导入角色卡」外移到顶栏，放在「写入酒馆」旁，青绿渐变按钮，与写入按钮区分。',
      '「更多」菜单新增「默认展开正文」开关（默认关：仅正文分区默认展开，代码/操作块/思考仍折叠）。',
      '「检查」改为先弹确认框，计划必须等用户回复「确认」后才执行，不再自动放行。',
      '新增「显示思考内容」开关（默认开），可完全隐藏 AI 思考过程行。',
      '收起态悬浮图标新增任务角标（橙红转圈，轮询生成状态）；悬浮按钮边缘距离可记忆，拖动后按同侧同间距重新锚定。'
    ]}
  ];
  const mask = D.createElement('div');
  mask.id = 'cwChangelogModal';
  mask.style.cssText = 'position:fixed;inset:0;z-index:100031;background:rgba(27,27,28,.55);display:flex;align-items:center;justify-content:center;padding:18px';
  const card = D.createElement('div');
  card.style.cssText = 'width:100%;max-width:720px;max-height:86vh;display:flex;flex-direction:column;background:var(--surface);border-radius:14px;box-shadow:0 18px 50px rgba(0,0,0,.28);overflow:hidden';
  try {
    if (D.defaultView && D.defaultView.matchMedia('(max-width:900px),(pointer:coarse) and (max-height:600px)').matches) {
      mask.style.padding = '10px';
      card.style.maxHeight = '94dvh';
    }
  } catch (_clMqErr) {}
  const head = D.createElement('div');
  head.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:10px;padding:13px 18px;border-bottom:1px solid var(--line-soft);flex:0 0 auto';
  head.innerHTML = '<div style="font-weight:700;color:var(--accent-deep);font-size:15px">更新日志</div>' +
    '<div style="font-size:.74em;color:var(--muted)">当前扩展版本 v' + _cwExtVersion() + ' · 完整历史见 GitHub README</div>';
  const body = D.createElement('div');
  body.style.cssText = 'flex:1;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;padding:14px 18px 18px';
  let html = '';
  ENTRIES.forEach(function(en) {
    html += '<div style="margin-bottom:16px">' +
      '<div style="display:flex;align-items:baseline;gap:8px;margin-bottom:7px">' +
        '<span style="font-weight:700;color:var(--accent-deep);font-size:14px">v' + escHtml(en.v) + '</span>' +
        '<span style="font-size:.72em;color:var(--muted)">' + escHtml(en.date) + '</span>' +
        (en.v === _cwExtVersion() ? '<span style="font-size:.68em;padding:1px 7px;border-radius:999px;background:var(--accent-soft);color:var(--accent-deep);font-weight:700">当前版本</span>' : '') +
      '</div><ul style="margin:0;padding-left:18px;display:flex;flex-direction:column;gap:6px">' +
      en.items.map(function(it) { return '<li style="font-size:12.5px;line-height:1.65;color:var(--ink)">' + escHtml(it) + '</li>'; }).join('') +
      '</ul></div>';
  });
  body.innerHTML = html;
  const foot = D.createElement('div');
  foot.style.cssText = 'display:flex;justify-content:flex-end;gap:8px;padding:10px 18px;border-top:1px solid var(--line-soft);flex:0 0 auto';
  foot.innerHTML = '<button class="btn btn-primary" id="cwChangelogCloseBtn" type="button">知道了</button>';
  card.appendChild(head); card.appendChild(body); card.appendChild(foot);
  mask.appendChild(card);
  D.body.appendChild(mask);
  const close = function() {
    try { if (mask.parentNode) mask.parentNode.removeChild(mask); } catch (_e) {}
    try { D.removeEventListener('keydown', onKey); } catch (_k) {}
  };
  const onKey = function(e) { if (e.key === 'Escape') close(); };
  D.addEventListener('keydown', onKey);
  mask.addEventListener('click', function(e) { if (e.target === mask) close(); });
  D.getElementById('cwChangelogCloseBtn').addEventListener('click', close);
}

export function _sendRefreshGenBox() {
  try {
    const D = _sendDoc();
    const root = D.getElementById('sendContentPanel');
    if (!root) return;
    const sel = root.querySelector('#cwOutTokensSel');
    if (sel) sel.value = _cwOutputTokenPref();
    const _sum = root.querySelector('#cwGenBoxSum');
    if (_sum) _sum.textContent = _cwGenBoxSummary();
    const btn = root.querySelector('#cwPlugBridgeBtn');
    if (btn) {
      const on = _cwPluginBridgeOn();
      btn.classList.toggle('on', on);
      btn.setAttribute('aria-checked', on ? 'true' : 'false');
    }
    const _acBtn = root.querySelector('#cwAutoContBtn');
    if (_acBtn) {
      const _acOn = _cwAutoContOn();
      _acBtn.classList.toggle('on', _acOn);
      _acBtn.setAttribute('aria-checked', _acOn ? 'true' : 'false');
    }
    const _acHint = root.querySelector('#cwAutoContHint');
    if (_acHint) _acHint.textContent = _cwAutoContOn()
      ? '输出被上限截断（未闭合的代码围栏 / ::: 操作块 / 变量标签）时，自动从断点续写并拼接；关掉后只提示不请求。'
      : '已关闭：截断时不会自动续写，长脚本可能只保存到断点为止。';
    // ★v3.1.25 生成超时下拉 + 出错自动重试开关同步
    const _toSel = root.querySelector('#cwGenTimeoutSel');
    if (_toSel) _toSel.value = String(_cwGenTimeoutSec());
    const _toHint = root.querySelector('#cwGenTimeoutHint');
    if (_toHint) _toHint.textContent = '单次生成等待上限（当前 ' + _cwGenTimeoutSec() + ' 秒）。模型仍在生成时不会提前判死；若酒馆生成超过该时长才会中断，可按实况调大。';
    const _arBtn = root.querySelector('#cwAutoRetryBtn');
    if (_arBtn) {
      const _arOn = _cwAutoRetryOn();
      _arBtn.classList.toggle('on', _arOn);
      _arBtn.setAttribute('aria-checked', _arOn ? 'true' : 'false');
    }
    const _arHint = root.querySelector('#cwAutoRetryHint');
    if (_arHint) _arHint.textContent = _cwAutoRetryOn()
      ? '开启：空正文 / 思考停滞 / 流式失败时自动补发 1~2 次请求兜底（同一次调用内的后端降级不受此开关影响）。'
      : '已关闭：出现「模型没回应」、空正文或流式错误时不再自动补发请求，只提示，避免浪费额度；可手动点重试。';
    const _povHint = root.querySelector('#cwPromptOvHint');
    if (_povHint) {
      const _ov = _cwPromptOverrideGet();
      _povHint.textContent = _ov
        ? '已保存自定义提示词（' + _ov.length + ' 字），将在下一次发送时整段替换；发送后自动失效。'
        : '查看/编辑本轮实际发送的完整提示词（改完只影响下一次发送，不动卡片数据）。';
      _povHint.classList.toggle('warn', !!_ov);
    }
    const hint = root.querySelector('#cwOutTokensHint');
    if (hint) {
      const diag = _cwGenCapDiag();
      const presetTxt = diag.preset ? String(diag.preset) : '读取不到';
      let s = '实际生效：' + (diag.effective ? diag.effective : '未知') + ' tokens（酒馆预设 ' + presetTxt + '）';
      // ★v312：默认"跟随预设"——上限就是酒馆的响应长度，想写更长内容去酒馆里调，
      //   不必也不该在这里硬塞一个大值（那正是 3.1.0 每次先撞墙的原因）。
      if (diag.pref === 'follow') {
        s = '与 329.59 一致：插件完全不改请求，max_tokens 就是酒馆预设（' + presetTxt + '）。不降档、不按实测值收敛。';
      } else if (diag.pref === 'parity') {
        s = '对齐 329.59：请求里的 max_tokens 会被抬到保底 32768（4h/4c/4n 类模型 65536），只加不减；若这个渠道被 400 证明过真实上限更低，自动收敛到实测值。酒馆预设 ' + presetTxt + ' 仅供参考。';
      } else if (diag.pref === 'inf') {
        s = '不设上限：插件不写上限，并把请求体里的 max_tokens 删掉，完全交给服务端默认（通常=模型最大输出）；不降档、不按实测值收敛。酒馆预设 ' + presetTxt + ' 仅供参考。';
      } else if (diag.pref === 'auto' || diag.pref === 'follow') {
        if (diag.pref === 'follow') {
          s += ' · 纯跟随酒馆预设（旧设置，可能被预设的小值锁住）';
        } else if (diag.lowPreset && !(diag.learned > 0 && diag.preset > diag.learned)) {
          // ★v313 预设比地板小 → 不再照抄（那正是"改了还是只能输出 4092"的原因）
          s += ' · 预设 ' + presetTxt + ' 偏小，已自动抬到 ' + (diag.effective || CW_OUTPUT_AUTO_FLOOR) + '；模型吃不下会自动降档并记住实测上限';
        } else {
          s += ' · 跟随预设（有实测上限时按实测收敛）';
        }
        // ★v312.1 预设被实测证明过大时，首枪已自动收敛到实测上限（否则每次先撞一次再降档）
        if (diag.learned > 0 && diag.preset > diag.learned) {
          const _dAgo = diag.learnedAt ? Math.max(0, Math.round((Date.now() - diag.learnedAt) / 86400000)) : 0;
          s += ' · 实测上限 ' + diag.learned + '（被拒 ' + diag.learnedRejected + ' 后降档成功' + (_dAgo > 0 ? '，' + _dAgo + ' 天前' : '') + '），首枪直接用它';
        }
      }
      if (diag.learned > 0 && diag.pref !== 'inf' && diag.pref !== 'auto' && diag.pref !== 'follow') s += ' · 实测本模型约 ' + diag.learned + '（超了会自动降档并记住）';
      if (diag.lowPreset && diag.pref === 'follow') s += ' ⚠️ 预设偏低，大脚本/长条目会被截断 → 建议改回「自动」';
      hint.textContent = s;
      hint.classList.toggle('warn', !!(diag.lowPreset && diag.pref === 'follow'));
    }
    const wireHint = root.querySelector('#cwWireHint');
    if (wireHint) {
      try {
        const rec = window.__cwWireLast;
        if (!rec) {
          wireHint.textContent = '上次请求：暂无记录（生成一次后这里会显示真实 max_tokens 与是否被截断）';
          wireHint.classList.remove('warn');
        } else {
          const _t = new Date(rec.at);
          const _hhmm = String(_t.getHours()).padStart(2, '0') + ':' + String(_t.getMinutes()).padStart(2, '0');
          const cut = rec.finish === 'length';
          wireHint.textContent = '上次请求 ' + _hhmm + '：' +
            (rec.stripped ? 'max_tokens 已删（不设上限）' : 'max_tokens=' + (rec.maxTokens === null ? '未传' : rec.maxTokens)) +
            (rec.floored ? '（已抬到保底 ' + rec.floored + '）' : '') +
            (rec.maxCompletion !== null ? ' / max_completion_tokens=' + rec.maxCompletion : '') +
            ' ｜ ' + (rec.stream ? '流式' : '非流式') +
            ' ｜ 结束原因 ' + (rec.finish || '未知') + (cut ? '（被截断）' : '') +
            ' ｜ 返回 ' + rec.bytes + ' 字符' + (rec.status !== 200 ? ' ｜ HTTP ' + rec.status : '');
          wireHint.classList.toggle('warn', cut);
        }
      } catch (_whErr) {}
    }
    const resetRow = root.querySelector('#cwCapResetRow');
    if (resetRow) {
      const diagL = _cwGenCapDiag();
      if (diagL.learned > 0) {
        resetRow.style.display = '';
        const what = root.querySelector('#cwCapResetWhat');
        if (what) {
          const _d = diagL.learnedAt ? new Date(diagL.learnedAt) : null;
          const _ago = _d ? Math.max(0, Math.round((Date.now() - diagL.learnedAt) / 86400000)) : 0;
          what.textContent = '当前：' + diagL.learned + '（' + (_ago > 0 ? _ago + ' 天前' : '今天') + '，被拒 ' + diagL.learnedRejected + ' 后降档成功）';
        }
      } else {
        resetRow.style.display = 'none';
      }
    }
    const routeSel = root.querySelector('#cwGenRouteSel');
    if (routeSel) routeSel.value = _cwGenRoute();
    const rh = root.querySelector('#cwGenRouteHint');
    if (rh) {
      if (_cwGenRoute() === 'native') {
        rh.textContent = '原生管线：ST 会合并插件注入并触发插件请求钩子（生成质量最稳），但会带上当前聊天上下文，且不走流式预览';
        rh.classList.remove('warn');
      } else {
        rh.textContent = '直连：只发写卡器自己拼的提示词（干净、快、可流式）；其它插件的内容靠下面「插件注入」手动接入';
        rh.classList.remove('warn');
      }
    }
    const ph = root.querySelector('#cwPlugHint');
    if (ph) {
      if (!_cwPluginBridgeOn()) {
        ph.textContent = '已关闭：其它插件对你注入的指令不会进入写卡器提示词';
        ph.classList.remove('warn');
      } else {
        const srcs = _cwListExtensionPromptSources();
        if (!srcs.length) {
          ph.textContent = '当前没有检测到其它插件的注入（酒馆里没启用插件，或插件只在你聊天时才注入）';
          ph.classList.remove('warn');
        } else {
          ph.textContent = '已接入 ' + srcs.length + ' 条：' + srcs.slice(0, 4).map(function(s) {
            return s.key + '(' + s.chars + '字)';
          }).join('、') + (srcs.length > 4 ? ' 等' : '');
          ph.classList.remove('warn');
        }
      }
    }
  } catch (_rgbErr) {}
}

