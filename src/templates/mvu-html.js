


  // ============================================================================
  // SECTION 3  卡片数据模板 + 世界书条目模板 + MVU 美化 HTML 模板
  // ============================================================================
  // ===== 世界书条目模板（通用标签默认配置 · 完整12项原生参数） =====
  // 参数体系：触发精准类(keys/secondary_keys/use_regex/match_whole_words/scan_depth)
  //          生效控制类(sticky/cooldown/delay) 递归安全类(prevent_recursion/exclude_recursion/delay_until_recursion)
  //          数量控制类(selectiveLogic/probability/use_probability) 分组管理类(group/groupWeight)
  // WI参数规范（对齐 ST world_info_logic / world_info_position）：
  //   scan_depth: 常驻=0（不扫描），触发类=3-8（限制关键词扫描的消息深度）
  //   useProbability: 常驻=false（无需概率掷骰），触发类=true（probability 才生效）
  //   group: 空字符串=无互斥分组（多条可共存）；非空=同组仅注入1条（用于叙事类互斥）
  //   selectiveLogic: 0=AND_ANY 1=NOT_ALL 2=NOT_ANY 3=AND_ALL（次级关键词逻辑，非随机选择）

  // ===== MVU 美化正则 HTML 模板（柔和高对比版本，括号内内容清晰可读）=====
  export const MVU_BEAUTIFY_COMPLETE = '<div style="text-align:center;margin:10px 0;width:100%;max-width:680px">\n<div style="display:inline-block;width:100%;text-align:left">\n  <details class="status-notice" style="border:none;background:none;margin:0">\n    <summary style="list-style:none;cursor:pointer;display:flex;align-items:center;gap:0;padding:0;width:100%">\n      <span style="flex:1;display:flex;align-items:center;height:34px;padding:0 18px;background:linear-gradient(135deg,var(--accent-soft) 0%,var(--accent-soft-strong) 100%);border:1px solid var(--accent-border);border-radius:14px;box-shadow:0 2px 8px rgba(65,118,230,0.12);position:relative;z-index:2">\n        <span style="flex:1;font-size:0.92em;font-weight:600;color:var(--ink)">变量完成</span>\n        <small style="font-size:0.78em;color:var(--muted);margin-left:10px"><span class="toggle-btn" data-close="展开 ▶" data-open="收起 ▼"></span></small>\n      </span>\n    </summary>\n    <!-- 内容面板：高对比浅灰蓝底+深灰字，确保括号/列表/JSON全部清晰 -->\n    <div style="width:100%;max-height:360px;overflow-y:auto;margin:7px 0 0 0;padding:12px 18px;color:var(--ink);line-height:1.78;white-space:pre-wrap;background:var(--surface-soft);border:1px solid var(--line);border-radius:12px;font-size:0.92em;box-shadow:var(--shadow-soft)">\n    $1\n    </div>\n  </details>\n</div>\n</div>\n\n<style>\n  .status-notice summary::marker { display: none; }\n  .status-notice[open] > div { animation: slideUp 0.35s ease forwards; }\n  .status-notice[open] .toggle-btn::after { content: attr(data-open); }\n  .status-notice:not([open]) .toggle-btn::after { content: attr(data-close); }\n  /* 内容区嵌套元素增强：列表、括号、JSON代码块全部加强对比度 */\n  .status-notice ul, .status-notice ol { padding-left: 22px; color: var(--ink); }\n  .status-notice li { margin: 3px 0; color: var(--ink); }\n  .status-notice code, .status-notice pre { font-size: 0.88em; color: var(--ink); background: var(--surface-sink); border: 1px solid var(--line); border-radius: 5px; padding: 2px 5px; }\n  .status-notice pre { padding: 8px 12px; overflow-x: auto; }\n  .status-notice strong, .status-notice b { color: #0f172a; }\n  @keyframes slideUp {\n    from { opacity: 0; transform: translateY(-6px); }\n    to { opacity: 1; transform: translateY(0); }\n  }\n</style>';

export const MVU_BEAUTIFY_THINKING = '<div style="text-align:center;margin:10px 0;width:100%;max-width:680px">\n<div style="display:inline-block;width:100%;text-align:left">\n  <details class="loading-notice" style="border:none;background:none;margin:0">\n    <summary style="list-style:none;cursor:pointer;display:flex;align-items:center;gap:0;padding:0;width:100%">\n      <span style="flex:1;display:flex;align-items:center;height:34px;padding:0 18px;background:linear-gradient(135deg,var(--accent-soft) 0%,var(--accent-soft-strong) 100%);border:1px solid var(--accent-border);border-radius:14px;box-shadow:0 2px 8px rgba(65,118,230,0.12);position:relative;overflow:hidden;z-index:2">\n        <span style="flex:1;font-size:0.92em;font-weight:600;color:var(--ink)">正在变量更新</span>\n        <small style="font-size:0.78em;color:var(--muted);margin-left:10px"><span class="toggle-btn" data-close="展开 ▶" data-open="收起 ▼"></span></small>\n        <span class="flow-light" style="position:absolute;top:0;left:0;width:100%;height:100%;background:linear-gradient(90deg,transparent,var(--accent-soft-strong),transparent);animation:slide-flow 3s linear infinite;pointer-events:none"></span>\n      </span>\n    </summary>\n    <div style="width:100%;max-height:360px;overflow-y:auto;margin:7px 0 0 0;padding:12px 18px;color:var(--ink);line-height:1.78;white-space:pre-wrap;background:var(--surface-soft);border:1px solid var(--line);border-radius:12px;font-size:0.92em;box-shadow:var(--shadow-soft)">\n    $1\n    </div>\n  </details>\n</div>\n</div>\n\n<style>\n  .loading-notice summary::marker { display: none; }\n  .loading-notice[open] .flow-light { animation: none; opacity: 0; }\n  .loading-notice[open] > div { animation: slideUp 0.35s ease forwards; }\n  .loading-notice[open] .toggle-btn::after { content: attr(data-open); }\n  .loading-notice:not([open]) .toggle-btn::after { content: attr(data-close); }\n  /* 内容区嵌套元素增强 */\n  .loading-notice ul, .loading-notice ol { padding-left: 22px; color: var(--ink); }\n  .loading-notice li { margin: 3px 0; color: var(--ink); }\n  .loading-notice code, .loading-notice pre { font-size: 0.88em; color: var(--ink); background: var(--surface-sink); border: 1px solid var(--line); border-radius: 5px; padding: 2px 5px; }\n  .loading-notice pre { padding: 8px 12px; overflow-x: auto; }\n  .loading-notice strong, .loading-notice b { color: #0f172a; }\n  @keyframes slide-flow {\n    0% { transform: translateX(-100%); }\n    100% { transform: translateX(100%); }\n  }\n  @keyframes slideUp {\n    from { opacity: 0; transform: translateY(-6px); }\n    to { opacity: 1; transform: translateY(0); }\n  }\n</style>';



  // ===== MVU 状态栏 HTML 模板（用户模板标准：populateCharacterData + getAllVariables + eventOn + errorCatched）=====
  // 用途：渲染 <StatusPlaceHolderImpl/> 占位符为可视化状态栏
  // 配套正则：markdownOnly=true, promptOnly=false, runOnEdit=false, 用 ``` 代码块包裹（不指定语言）
  // MVU_STATUS_BAR_TEMPLATE：用户提供的标准模板（CSS和body为占位注释，由AI按需填充）
  // MVU_STATUS_BAR_HTML：兜底模板（填充默认CSS+自动遍历stat_data，AI未生成时使用）
  // 设计要点（对齐用户模板标准实现）：
  //   1. 完整 <!doctype html> 文档结构
  //   2. populateCharacterData() 函数：直接 getAllVariables() 读变量（不再用_getVars helper）
  //   3. 逐变量 $('#id').text(value) 手动填充（不再用renderTree递归渲染）
  //   4. eventOn(Mvu.events.VARIABLE_UPDATE_ENDED) 事件驱动刷新（不再用setInterval轮询）
  //   5. $(errorCatched(init)) 入口（不再用 $(async function(){try/catch}) ）
  //   6. await waitGlobalInitialized('Mvu') 等MVU就绪
  //   7. body内每个变量有唯一id
  //   8. 兜底模板自动遍历stat_data所有键填入#render-root（因兜底不知具体变量名）
  export const MVU_STATUS_BAR_TEMPLATE = '<!doctype html>\n' +
    '<html lang="zh-CN">\n' +
    '<head>\n' +
    '  <style>\n' +
    '  body {\n' +
    '    margin: 0;\n' +
    '    padding: 0;\n' +
    '  }\n' +
    '\n' +
    '  /* 在这里根据用户要求的UI风格自由设计样式 */\n' +
    '  </style>\n' +
    '  <script type="module">\n' +
    '    function populateCharacterData(vars) {\n' +
    '      const all_variables = vars || getAllVariables();\n' +
    '\n' +
    '      // 注意：所有变量路径必须以 \'stat_data.\' 开头\n' +
    '\n' +
    '      // 普通变量\n' +
    '      const variable1 = _.get(all_variables, \'stat_data.xxx\', \'N/A\');\n' +
    '      $(\'#id1\').text(variable1);\n' +
    '\n' +
    '      // 数组类型变量（如背包、记忆列表）\n' +
    '      const items = _.get(all_variables, \'stat_data.背包\', []);\n' +
    '      const html = items.map(i => `<li>${i}</li>`).join(\'\');\n' +
    '      $(\'#items-list\').html(html);\n' +
    '\n' +
    '      // 对象类型变量（如NPCs）\n' +
    '      const npcs = _.get(all_variables, \'stat_data.NPCs\', {});\n' +
    '      Object.entries(npcs).forEach(([name, data]) => {\n' +
    '        const relation = _.get(data, \'关系值\', 0);\n' +
    '        console.log(`${name}: 关系${relation}`);\n' +
    '      });\n' +
    '\n' +
    '      // 嵌套对象（推荐使用可选链）\n' +
    '      const user = _.get(all_variables, \'stat_data.用户信息\', {});\n' +
    '      const weapon = user.法宝?.本命法宝 || \'无\';\n' +
    '      $(\'#weapon\').text(weapon);\n' +
    '\n' +
    '      // ... 更多变量\n' +
    '    }\n' +
    '\n' +
    '    // 楼层守卫：仅最新 assistant 楼层实时监听全局变量更新；历史楼层只渲染本楼层快照，不随最新变量联动刷新\n' +
    '    function _cwIsLatestStatusMessage() {\n' +
    '      try {\n' +
    '        var mid = (typeof getMessageId === "function") ? getMessageId() : null;\n' +
    '        if (mid === null || mid === undefined) return true; // 取不到楼层上下文时回退原行为，保证最新楼层正常\n' +
    '        var msgs = (typeof getChatMessages === "function") ? getChatMessages(-1) : null;\n' +
    '        if (!msgs || !msgs.length) return true;\n' +
    '        var last = msgs[msgs.length - 1];\n' +
    '        var lastId = last && (last.message_id !== undefined ? last.message_id : last.id);\n' +
    '        if (lastId === undefined || lastId === null) return true;\n' +
    '        return String(mid) === String(lastId);\n' +
    '      } catch (e) { return true; }\n' +
    '    }\n' +
    '    async function init() {\n' +
    '      await waitGlobalInitialized(\'Mvu\');\n' +
    '      // 优先用当前楼层 message 变量渲染（楼层快照）；未挂载时回退全局变量\n' +
    '      var _floorVars = null;\n' +
    '      try { _floorVars = getVariables({type: "message"}); } catch (e) { _floorVars = null; }\n' +
    '      populateCharacterData(_floorVars && Object.keys(_floorVars).length ? _floorVars : undefined);\n' +
    '      // 仅最新楼层监听变量更新事件；历史楼层保持快照，避免一次更新刷新全部楼层状态栏\n' +
    '      if (_cwIsLatestStatusMessage()) {\n' +
    '        eventOn(Mvu.events.VARIABLE_UPDATE_ENDED, (variables) => {\n' +
    '          populateCharacterData(variables);\n' +
    '        });\n' +
    '      }\n' +
    '\n' +
    '      $(".section-header").on("click", function () {\n' +
    '        toggleSection($(this));\n' +
    '      });\n' +
    '    }\n' +
    '\n' +
    '    $(errorCatched(init));\n' +
    '  </script>\n' +
    '</head>\n' +
    '<body>\n' +
    '  <!-- 在这里根据用户要求的UI风格自由设计HTML结构 -->\n' +
    '  <!-- 每个需要显示的变量必须有唯一的 id，在 populateCharacterData 中用 $(\'#id\').text(value) 填充 -->\n' +
    '</body>\n' +
    '</html>';

