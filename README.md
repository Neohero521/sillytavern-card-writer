# 我的写卡器 · SillyTavern 扩展（v2）

写在酒馆里的 AI 写卡 Agent：一句需求进去，角色卡字段、世界书条目、正则、脚本各自落到酒馆真正的位置，而不是先攒一堆 JSON 再手动粘贴。

> 版本 **2.0.0**，完全重写。旧 v329 单文件版留作归档，不再从这个仓库加载。

## 安装

**酒馆内安装**

扩展 → Install Extension → 粘贴 `https://github.com/Neohero521/sillytavern-card-writer` → 刷新页面。

**手动**

```bash
git clone https://github.com/Neohero521/sillytavern-card-writer.git \
  "<SillyTavern>/public/scripts/extensions/third-party/sillytavern-card-writer"
```

刷新后页面右下角出现写卡器圆形入口。

## 它和旧单文件版的区别

旧版是「酒馆助手脚本」：跑在隐藏 iframe 里，靠 `window.parent` 桥接、自带 mini jQuery、自己注入样式、自己维护 localStorage + IndexedDB 存档。搬成扩展后这些东西全部去掉，改成酒馆原生接口：

| 事项 | 旧脚本做法 | v2 扩展做法 |
| --- | --- | --- |
| 运行环境 | 沙箱 iframe + 父窗口探测 | 酒馆同一页面，直接用 `SillyTavern.getContext()` |
| 生成 | 自己拼 fetch / 多级兜底 / TavernHelper 桥 | `ctx.generateQuietPrompt()`，走酒馆连接配置 |
| 世界书 | 写进卡数据或自建副本 | `/api/worldinfo/get` → 改 → `/api/worldinfo/edit` |
| 正则 | 自建格式再转换 | 直接写 `extensionSettings.regex`（酒馆正则扩展真实结构） |
| 角色卡 | 手搓 PNG / JSON 导入 | `createOrEditCharacter`，失败退 REST，再退导出 JSON |
| 样式 | `teleportStyle` 注入 head | 扩展自带 `style.css`，吃酒馆主题变量 |
| 配置 | 自维护 localStorage 键 | `extensionSettings.cardWriter`，随酒馆设置保存 |
| 大存档 | 塞 localStorage | IndexedDB `card_writer_v2` |

## 怎么用

1. 点右下角悬浮图标打开面板
2. 左边「发送内容」是这轮发给模型的提示词清单，逐项可关，底部能看组装后的全文
3. 中间直接说需求，例如：`做一个冷面药剂师女主，带三条世界观条目和一条隐藏思考的正则`
4. Agent 自己循环：写计划 → 交 `::: 操作块` → 系统执行 → 执行结果回灌 → 接着改，最多 `maxSteps` 轮
5. 右边「预览」实时显示卡字段、资源概况、本轮变更；不满意点「回滚本轮」整体撤回
6. 满意了点「建卡进酒馆」直接进角色列表，或「导出卡 JSON」

## 交付协议

模型只能输出文本，所以约定用 `:::` 操作块当工具调用：

```
::: upsert character:描述
content: |
  正文

::: upsert worldinfo:世界规则
keys: 魔法, 元素
position: before_char
constant: false
content: |
  条目正文

::: upsert regex:隐藏思考
find: <think[\s\S]*?</think>
replace:
flags: g
placement: ai

::: upsert script:浮窗前端
content: |
  脚本正文

::: delete worldinfo:旧条目
```

解析器对缩进、块取值（`|`）、中文字段名（正文/查找/替换/位置…）都做了兼容；缺字段、类型不认识会在执行结果里明确报错，模型下一轮自己修。

## 目录

```
manifest.json          酒馆扩展清单
index.js               入口：加载模块、单实例保护
src/st.js              酒馆原生适配（context / generate / REST / toast）
src/store.js           配置持久化 + IndexedDB 会话
src/ops.js             ::: 操作块解析与校验
src/resources.js       世界书 / 正则 / 角色卡 / 脚本 的真实读写
src/agent.js           变更集、批量执行、观察回灌
src/prompt.js          提示词分段编排（可开关、带预算裁剪）
src/ui/shell.js        悬浮球 + 面板 + 扩展设置抽屉
src/ui/views.js        发送内容 / 对话 / 预览 三视图
style.css              面板样式
```

## 变更集与回滚

每次写入都带一条 undo：世界书回滚恢复原条目（新增的删掉），正则回滚恢复原脚本或删除新增，卡字段回滚恢复旧值。整轮结束点「回滚本轮」按倒序撤回，避免模型一次跑偏毁掉攒好的卡。

## 已知边界

- 角色卡建卡依赖 `createOrEditCharacter`；部分酒馆分支没有这个全局函数，会退到 REST，再不行就给导出 JSON 自己导入
- 脚本目前存进会话草稿并随卡交付；装了酒馆助手时才会尝试同步脚本库
- 世界书写入后，酒馆里已打开的条目编辑器要刷新一次才能看到
- 生成是整段返回，没有逐字流式（`generateQuietPrompt` 本身不带流式事件）

## License

MIT © Neohero521
