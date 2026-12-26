
export const CARDER_VERSION = 'v329.59';


  // ★v3.1.25：扩展自身版本号（index.js 注入 window.__cwBuildTag；兜底常量与 index.js/manifest/package 同步）
  export const CW_EXT_VERSION = '3.2.0';

export function _cwExtVersion() {
    try {
      if (typeof window !== 'undefined' && window.__cwBuildTag) return String(window.__cwBuildTag);
    } catch (_) {}
    return CW_EXT_VERSION;
  }


  // 写入诊断开关：true 时打印分步写入日志（排障用），false 时静默
  export const WRITER_DEBUG = false;


  /* ============================================================================
   * 我的写卡器 · Agent 版（单界面智能写卡）
   * ----------------------------------------------------------------------------
   * 与旧版（三 Tab：角色卡/MVU/前端）不同，本版本是 Agent 模式：
   *   · 只有一个角色卡生成界面（单一对话会话）
   *   · AI 是全能写卡 Agent：根据用户需求和提示词智能生成——
   *       角色卡（世界观/世界书条目/开场白）、MVU变量系统（8条工作流+状态栏）、
   *       前端界面（正文美化正则/结构化数据面板）
   *   · 后处理按「内容特征」自动路由：:::操作块 / 状态栏HTML / 前端HTML
   *     全部自动提取保存，不再依赖 Tab 切换
   *
   * 项目类型：后台脚本（Tavern Helper Script · 相当于模板里的 index.ts）
   * 运行形式：单文件 JS，导入到酒馆脚本库，点击脚本按钮打开写卡器
   * 技术栈：原生 JS + 自建 iframe UI（无需构建工具，便于酒馆用户使用）
   *
   * 依据 tavern-helper-template 脚本规范 + sillytavern-dev 技能进行整理：
   *   1) 入口/卸载时序：用 $(() => scriptEntryPoint()) 替代顶层 tryInit()
   *                     pagehide 时统一 cleanupScriptArtifacts()
   *   2) 常量与模板集中在顶部：IFRAME_CSS、SVG 图标库、cardData 模板等
   *   3) 工具函数在业务逻辑之前
   *   4) 所有写卡/酒馆 API 调用封装在 "酒馆适配层" 中
   *   5) 脚本自身 UI（写卡器 iframe） 的样式和 JS 分离
   *
   * 本文件分块索引（按代码顺序从上到下）：
   *   ▌SECTION 0  脚本元信息 & 全局常量
   *   ▌SECTION 1  IFRAME 外观样式（已抽到顶部 IFRAME_CSS 常量）
   *   ▌SECTION 2  通用工具函数（Toast、SVG图标、Token估算、iframe创建/销毁）
   *   ▌SECTION 3  卡片数据模板 + 世界书条目模板 + MVU美化模板
   *   ▌SECTION 4  写卡预设 + 系统提示词（含 AI 输出格式约束）
   *   ▌SECTION 5  条目匹配 + 智能合并引擎（mergePartial · 去重/删除屏障）
   *   ▌SECTION 6  AI 调用适配层 + 响应清洗（callAI · cleanAIReply · JSON修复）
   *   ▌SECTION 7  MVU 8步工作流 + 统一 Agent 提示词构建（buildPrompt）
   *   ▌SECTION 8  酒馆 SillyTavern API 适配层（_tavern() 封装 · 导入导出）
   *   ▌SECTION 9  写卡器主界面 UI 渲染（欢迎页 · 聊天页 · 预览面板）
   *   ▌SECTION 10 聊天消息发送与 AI 流式回复（callAIChat · 写卡流程主循环）
   *   ▌SECTION 11 脚本注册按钮 + 浮动按钮 + 入口 / 卸载清理
   *   ▌SECTION 12 用户使用习惯画像（本地记录 · 个性化写卡辅助）
   *   ▌SECTION 12.5 摩擦事件与困难点推测（显式疑问信号 · 摩擦权重）
   * ==========================================================================
   */
  export const SCRIPT_ID = 'modelo-char-generator';



  // ===== Agent 模式总开关：本文件为 Agent 版（单界面/单会话/内容级路由），恒为 true =====
  // 旧版三 Tab 隔离逻辑（角色卡Tab↔MVU Tab 双向拦截、按 Tab 分发提示词/后处理）
  // 在 Agent 版中全部依据此常量跳过，改为内容级自动路由。
  export const AGENT_MODE = true;

