# 仓库卫生记录：`bundle.tar.gz` 历史 blob 与 `tools/` 生成物跟踪

- 日期：2026-12-27（D323 专项）
- 分支 / HEAD：`feat/modular-plugin` @ `2842cd2`（3.2.2；工作树另有并行的 3.2.3 WIP，与本文无关）
- 本轮性质：**只做内容准备与只读校验，未执行任何 `git rm` / `commit` / `push` / 历史重写**；待执行命令集中在第 2.3、3 节，由用户本人操作。

---

## 1. `bundle.tar.gz`（3.1.66 同步包，1,229,722 字节）

### 1.1 当前分支工作树与索引：干净

在 `feat/modular-plugin` @ `2842cd2` 上取证：

```bash
$ git ls-files | grep -i bundle
# 无输出（退出码 1）

$ ls -la bundle.tar.gz
ls: cannot access 'bundle.tar.gz': No such file or directory
```

`.gitignore` 已覆盖该文件（`bundle.tar.gz`，注释为「3.1.66 时代的同步包（误入版本库，本地保留即可）」）。

注意：`.gitignore` 只对**未跟踪**文件生效；该文件在 `origin/main` 上仍被跟踪（见 1.2），所以忽略规则不能让 main 上的旧 blob 消失。

### 1.2 `origin/main` 仍跟踪该 blob（本轮不动 main）

```bash
$ git ls-tree -l origin/main -- bundle.tar.gz
100644 blob c47b46a87c4aec99e1fc193ca12940d604987bc5 1229722	bundle.tar.gz

$ git rev-parse --short origin/main
3a70d70
$ git log -1 --format='%ci %s' origin/main
2026-12-22 01:28:21 +0000 [cw-sync] 3.1.66
```

即 **`origin/main` 的 HEAD 就是引入该文件的提交 `3a70d70`**，main 上此后没有提交修改过该路径。本地 `main` 分支同样跟踪同一个 blob（`c47b46a8…`，1,229,722 字节）。

### 1.3 feat 历史同样含该 blob；受影响提交范围

路径维度的全部提交（任务指定取证命令）：

```bash
$ git log --oneline --all -- bundle.tar.gz
2984532 fix: 干净 clone 可跑 npm test；移除误入版本库的 bundle.tar.gz
3a70d70 [cw-sync] 3.1.66
```

提交关系（`git merge-base origin/main HEAD` = `3a70d703…`，即 `3a70d70`）：

| 提交 | 与 bundle 的关系 | 所在分支 |
| --- | --- | --- |
| `3a70d70` `[cw-sync] 3.1.66` | **引入** `bundle.tar.gz`（blob `c47b46a8…`，1,229,722 B）；同时是 `origin/main` HEAD 与 feat/main 的共同祖先 | `main`、`origin/main`、`feat/modular-plugin`、`origin/feat/modular-plugin` |
| `7321048` `refactor: 3.2.0 彻底重写为模块化 SillyTavern 扩展` | 该提交树中**仍含** bundle（`git ls-tree -l 7321048 -- bundle.tar.gz` 验证为同一 blob、同一大小） | `feat/modular-plugin` |
| `2984532` `fix: 干净 clone 可跑 npm test；移除误入版本库的 bundle.tar.gz` | **从索引/工作树删除**（`git ls-tree -l 2984532 -- bundle.tar.gz` 为空；该提交同时改了 `.gitignore`、`tests/plugin-port.test.mjs`、`tools/verify.mjs` 等） | 仅 `feat/modular-plugin`、`origin/feat/modular-plugin`；**未合入 `origin/main`** |
| `2984532` 之后至 HEAD `2842cd2` 的 8 个提交 | 当前树均无该文件，但 blob 仍可经历史到达 | `feat/modular-plugin` |

blob 维度全仓只有一个对象（内容从未变化）：

```bash
$ git rev-list --objects --all | grep "bundle.tar.gz"
c47b46a87c4aec99e1fc193ca12940d604987bc5 bundle.tar.gz
```

**结论**：

- `origin/main` 最新树仍含 1,229,722 字节的 `bundle.tar.gz`；
- `feat/modular-plugin` 当前工作树干净，但 `3a70d70`、`7321048` 两个提交的树含该文件，且删除提交 `2984532` 之前的历史对象仍在；
- 任何能 fetch `origin/main` 或 feat 历史的人都能从历史取出该包。结合宿主扩展静态路由对 `.git` 的下发行为（见 `README.md`「部署前提与安全边界」第 2 条），公网裸暴露时整个历史（含该包与内部审计文档）可能被按精确路径下载。

### 1.4 处理选项（彻底重写历史需用户拍板，本轮不做）

**选项 A：只让 main 的最新树干净（不改历史、不强推）。**

把 `feat/modular-plugin` 合入 `main`（合并会带上 `2984532` 的删除），或在 `main` 上等价执行：

```bash
git checkout main
git pull origin main
git checkout feat/modular-plugin -- .gitignore   # 可选：带上忽略规则
git rm bundle.tar.gz
git commit -m "chore(repo): 移除误入版本库的 bundle.tar.gz（3.1.66 同步包）"
git push origin main
```

效果：`origin/main` HEAD 树不再有该文件；**历史 blob 仍在**，旧提交仍可检出，clone 体积不会立刻下降。这是风险最低、不需要协作者重新 clone 的做法。

**选项 B：从所有历史中彻底清除 blob（重写历史 + 强推，需用户明确批准）。**

仅当确认要让仓库历史中不再出现该文件时执行。推荐先做仓库外镜像备份：

```bash
# 1) 仓库外完整镜像备份（含所有分支/标签/远端配置）
git clone --mirror https://github.com/Neohero521/sillytavern-card-writer.git \
  /home/user/Doubao/chats/38457203020613890/cw-mirror-backup.git

# 2a) 方式一：git filter-repo（推荐；需先安装 git-filter-repo）
cd /home/user/Doubao/chats/38457203020613890/cw-mirror-backup.git
git filter-repo --path bundle.tar.gz --invert-paths
# filter-repo 会移除 origin remote，需要时重新添加：
# git remote add origin https://github.com/Neohero521/sillytavern-card-writer.git

# 2b) 方式二：BFG（若已安装）
# bfg --delete-files bundle.tar.gz
# git reflog expire --expire=now --all
# git gc --prune=now --aggressive

# 3) 强推所有分支与标签（会改写全部相关提交 hash）
git push --force --all origin
git push --force --tags origin
```

必须知悉的后果：

1. **所有提交 hash 改变**：`main`、`feat/modular-plugin` 及其它分支上的提交都被重写；所有协作者必须重新 clone，或按 filter-repo 文档做 rebase，直接 `git pull` 会产生冲突/重复提交。
2. **GitHub 侧残留不保证立即清除**：旧 PR、commit 引用、fork、GitHub 缓存以及他人已下载的 clone 仍可能保留该 blob；服务端 GC 与缓存清除可能需要等待或联系 GitHub 支持，fork 独立存在、不受强推影响。
3. 强推前确认没有未推送的本地分支、未合并 PR 或其他仓库依赖当前 commit hash；`feat/modular-plugin` 上的并行 3.2.3 WIP 必须先提交或 stash，避免重写时丢失。
4. 该文件是 3.1.66 的同步压缩包（约 1.2 MB），非密钥、非凭据；若主要诉求是「最新树不被静态路由下载」，**选项 A + 部署访问控制**通常已足够，不必承担重写历史的协作成本。

**仓库外的同名包（不在 git 内，本次不处理）**：项目根目录 `/home/user/Doubao/chats/38457203020613890/` 下还散落 `cw-sync-3.1.33-bundle.tar.gz` … `cw-sync-3.1.66-bundle.tar.gz` 等历史同步包，其中 `cw-sync-3.1.66-bundle.tar.gz` 为 1,229,722 字节，与被跟踪 blob 同尺寸。它们位于 git 仓库之外、不受版本控制，是否删除由用户决定；本专项不移动、不删除用户文件。

---

## 2. `tools/symbols.txt` 与 `tools/verify-report.txt`：从索引移除方案

### 2.1 现状

两个文件在 `feat/modular-plugin` HEAD 被跟踪（`origin/main` 未跟踪，属 3.2 工具链新增）：

```bash
$ git ls-tree -l HEAD -- tools/symbols.txt tools/verify-report.txt
100644 blob 421a4db51ea9084890381d47ad9290249295e25e   21687	tools/symbols.txt
100644 blob 1ad8024f566c3f4e826b2c5b5b70cf65f600f67d     383	tools/verify-report.txt
```

`.gitignore` 已包含 `tools/verify-report.txt`、`tools/symbols.txt`（并注明「已被 git 跟踪，本规则只对未跟踪文件生效；要从版本库移除需另行 `git rm --cached`」）。

### 2.2 依赖核查：只有「写」，没有「读」

在 `tools/*.mjs`、`tests/*.mjs`、`.github/`（当前仓库**不存在** `.github/` 目录）以及 `*.json / *.sh / *.yml` 中检索 `verify-report`、`symbols.txt`（排除 `node_modules`）：

| 文件 | 引用位置 | 性质 |
| --- | --- | --- |
| `tools/symbols.txt` | `tools/symbols.mjs:13` `await writeFile('tools/symbols.txt', …)` | **仅写出**；全仓无任何 `readFile`/`readFileSync`/`createReadStream` 读取该路径 |
| `tools/verify-report.txt` | `tools/verify.mjs:250` `await writeFile('tools/verify-report.txt', …)` | **仅写出**；全仓无读取方 |

补充核查：

- `tools/symbols.mjs` 本身**没有被** `package.json` scripts、`tools/ci-fresh.sh` 或 `tests/` 引用，是手动运行的开发工具（`npm test` 不调用它）。
- `tools/verify.mjs` 在写报告文件之前，已把同样的 `problems` / `warnings` 摘要打印到 stdout（`tools/verify.mjs:244-248`）；`--strict` 模式下存在回归时 `process.exit(1)`（`tools/verify.mjs:251`）。`npm test` 的第一关就是 `node tools/verify.mjs --strict`，判据是退出码，不读 txt。
- 文档中的提及（`docs/FIXES-3.2.2.md:152`、`docs/COMPLIANCE.md:84-85`、`docs/ARCHITECTURE-3.2.md:333`）是审计记录与说明，不是代码依赖；移除跟踪后本地文件仍在，这些历史描述依然成立。

**结论：`git rm --cached` 两个文件不影响 `npm test`、CI 复现脚本或任何测试。**

若将来需要让测试或 CI 断言 verify 的结果，**不要改为读取 `verify-report.txt`**（它是每次运行覆盖的生成物，且路径依赖 cwd），应使用：

1. 退出码：`node tools/verify.mjs --strict`，退出码 `0` 表示无回归、`1` 表示有问题；或
2. 捕获 stdout 断言摘要，例如匹配 `/检查模块 \d+ 个，回归问题 0 个/`，并断言问题列表为空。

### 2.3 待用户执行的命令（本轮未执行 `git rm`）

```bash
cd /home/user/Doubao/chats/38457203020613890/repo

# 只从索引移除，工作区本地文件保留（--cached）
git rm --cached tools/symbols.txt tools/verify-report.txt

# 核对：
git ls-files tools/symbols.txt tools/verify-report.txt   # 应为空
ls -l tools/symbols.txt tools/verify-report.txt          # 两个本地文件仍在
git status --short                                       # 暂存区显示 D（索引删除）；
                                                         # 因 .gitignore 命中，不会再出现在 ?? 未跟踪列表

git commit -m "chore(repo): 停止跟踪 tools 生成物 symbols.txt/verify-report.txt（本地保留，.gitignore 已覆盖）"
```

说明：

- `--cached` 只取消跟踪，不删除磁盘文件；之后 `node tools/symbols.mjs` / `node tools/verify.mjs` 仍会正常覆盖生成它们。
- 这两个是小型文本生成物（合计约 22 KB），不含密钥或大体积二进制，**不建议**为它们重写历史；旧版本留在历史中无实质风险。
- 提交后注意不要用 `git add -A` 把重新生成的 txt 加回；`.gitignore` 规则会阻止普通 `git add`（除非 `git add -f`）。

---

## 3. 本轮明确未做的 git 写操作

- 未 `commit`、未 `push`、未 `git rm`（含 `--cached`）、未执行 `filter-repo` / BFG / 强推、未改动 `origin/main`。
- 未启动 SillyTavern 服务、未触碰 8000 实例与 `config.yaml`。
- 工作树中并行存在的 3.2.3 WIP（`src/patch/host-api.js` 修改，以及新增的 `src/patch/storage-migrate.js`、`tests/host-api-avatar.test.mjs`）不属于本专项，未读取改动内容之外的操作、未暂存、未提交。
