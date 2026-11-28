# 我的写卡器 · SillyTavern 扩展

把「我的写卡器」做成 SillyTavern 第三方扩展：在酒馆界面里常驻一个悬浮图标，点开就是完整的 AI 写卡工作台。

> 当前版本：**v329.59**（与内核 `CARDER_VERSION` 一致）

## 安装

**方式一：酒馆内一键安装（推荐）**

1. 打开 SillyTavern → 顶栏「扩展」图标（Extensions）
2. 点「Install Extension」，粘贴仓库地址：
   ```
   https://github.com/Neohero521/sillytavern-card-writer
   ```
3. 安装后刷新页面（`F5`），页面上出现写卡器悬浮图标即成功

**方式二：手动放目录**

```bash
git clone https://github.com/Neohero521/sillytavern-card-writer.git \
  "<SillyTavern>/public/scripts/extensions/third-party/sillytavern-card-writer"
```

然后刷新酒馆页面。

## 使用

- **入口**：页面上的悬浮图标，单击打开 / 拖拽移动 / 长按弹快捷面板 / 可缩放
- **生成**：对话式生成角色卡、世界书条目、正则、脚本（`::: upsert script:` / `::: upsert regex:`）
- **交付**：生成结果可直接导入为角色卡（JSON / PNG），或写入世界书、正则、脚本
- **存档**：本地存档存在 IndexedDB（`my_carder_db`）+ localStorage 索引，关页面不会丢

写卡器依赖酒馆原生的角色卡、世界书、正则接口；装了「酒馆助手（JS-Slash-Runner）」时优先走它的流式生成通道，没装则回退到酒馆原生 `generate` / `generateQuietPrompt` / REST 接口。

## 仓库结构

| 文件 | 说明 |
| --- | --- |
| `manifest.json` | 酒馆扩展清单（显示名、入口 js、版本） |
| `index.js` | 写卡器内核（单文件 IIFE，v329.59） |
| `.github/workflows/sync-core.yml` | 手动流水线：从直链拉取新内核并提交 |
| `LICENSE` | MIT |

## 更新内核

内核是单文件 IIFE，体积 3MB 左右，超出 GitHub API 单次写入上限，所以走 Actions 拉取：

1. Actions → **Sync core script** → Run workflow
2. `url` 填新版 JS 的 https 直链，`path` 保持 `index.js`
3. 跑完会自动 `node --check` 语法校验后提交

版本号同步改 `manifest.json` 的 `version` 与 README 顶部版本标注，酒馆刷新后即生效。

## 说明

- 这是个**前端扩展**，所有卡数据都在你自己的浏览器里，不上传任何服务器
- 生成质量取决于你接的模型与预设；写卡器只负责组织提示词、解析结果、落盘

## License

MIT © Neohero521
