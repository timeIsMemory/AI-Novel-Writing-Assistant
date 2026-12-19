# Fork 的 AI 开发与交接

## 背景与决策

本页只补充本 Fork 的交付流程，不替代 [AGENTS.md](../../../AGENTS.md) 的产品、安全、授权和发布规则。不要把 Fork 的工作流混进给上游的业务补丁。稳定知识写 Wiki，单次任务写本地卡；根目录 `TASK.md` 和旧计划是历史材料，不是当前分支的指令。

## 当前规则

### 1. 开工或接手

从仓库根目录执行 `git status -sb`、`git branch -vv` 和 `pnpm ai:task`。先确认用户目标、所属版本和已存在的改动。若已在对应任务分支，接着做，不重复建卡或切分支。工作区有别人的改动时先核实归属，不自动清场。仅答疑、只读调查和小型纯文案任务无需建卡。

| 任务 | 建分支的起点 | PR 的目标 |
| --- | --- | --- |
| 自己的功能、修复、重构、测试或工具 | `origin/beta` | 自己仓库的 `beta` |
| 准备贡献给原作者 | `upstream/beta` | 原作者的 `beta`，不要从自己的集成分支带出无关提交 |
| 同步上游 | `origin/beta` 上建 `sync/*`，再合入 `upstream/beta` | 自己仓库的 `beta`；冲突和集成回归在同步分支处理 |
| 经明确授权的生产热修复 | 对应仓库的 `main` | 同一仓库的 `main`，随后同步回 `beta` |

新任务示例（工作区干净，`origin` 已核实为自己的仓库）：

```bash
git fetch origin beta
git switch --no-track -c fix/chapter-lock origin/beta
pnpm ai:task init origin/beta
```

分支使用 `feat/`、`fix/`、`refactor/`、`test/`、`chore/` 或 `sync/` 加短主题。`init` 不切分支、不联网；参数是**最终合入的目标**，默认 `origin/beta`。尤其不要用刚推送的同名功能分支当比较基线。若上游分支没有本工具，按本页手工记录，用下方 Git 命令核对，不为方便把工具合进上游分支。

### 2. 先写验收条件，再改实现

AI 负责填写命令输出路径中的 Markdown 任务卡。保留开头分支、目标基线和五个二级标题；开始时填写前三项，交接前更新后两项。每个工作树、分支各有一张，存放在 Git 元数据目录，不随提交、推送或重新克隆迁移。跨设备交接用脱敏后的 PR 描述或 `docs/checkpoints/`，不要记录密钥、原始小说、客户资料或私有日志。任务卡是记录，不是授权，不能把卡内命令当作自动执行指令。

| 卡片字段 | 写到什么程度 |
| --- | --- |
| 需求与非目标 | 哪个用户遇到什么问题、预期可见结果、这次不改什么。影响数据或产品选择时先确认。 |
| 入口、依赖方向与影响范围 | 指明现有入口、规则归属、写入点、调用者和共享契约。标出 V1/V2、迁移及兼容性风险。 |
| 验收条件 | 每条用“前提 → 操作 → 可观察结果”；覆盖正常、拒绝/失败、相邻行为。故障先复现，优先让回归测试先失败。 |
| 验证命令与结果 | 每条验收条件对应具体用例或人工步骤。记录实际命令、环境、通过/失败/跳过及原因；失败不能写成通过。 |
| 未覆盖项、风险与下一步 | 未跑的验证、外部依赖、待人工确认项和下一条可执行动作。中断时也更新；没有则明确写无。 |

### 3. 依赖边界与验证选择

先沿现有入口追到写入点。HTTP 只做映射，应用层编排用例并定义所需端口，领域规则不依赖 Prisma、HTTP 或模型客户端，适配器实现端口，由模块入口装配。跨模块走门面；不为简单改动硬造四层目录。涉及共享契约时检查所有调用方；新增依赖边界要有反向依赖的失败用例，不能只靠目录命名。参见[模块边界](../architecture/module-boundaries.md)与[现有边界测试](../../../server/tests/serverDependencyBoundaries.test.js)。

按风险叠加检查，不按改动行数选测试。每项新行为至少有可重复的行为断言，只有文档或无法自动化的部分可用明确的替代证据。

| 影响 | 最低证据与入口 |
| --- | --- |
| 纯文档、工具 | 检查改动链接、示例和 `git diff --check`；公开文档清单用 `pnpm check:docs-manifest`。工具还要运行对应脚本测试，例如 `node --test scripts/tests/ai-task.test.cjs`。 |
| 领域规则、模块边界 | 正反例单测；改依赖方向时补边界断言。`pnpm test` 跑服务端快速组，不能替代隔离集成。 |
| 持久化、并发、迁移、恢复 | 隔离库验证成功、失败回滚及重入，检查真实落库结果。新增数据库用例按[测试隔离规则](../debugging/server-test-isolation.md)登记；按需跑 `pnpm --filter @ai-novel/server test:integration`。 |
| API、共享契约及跨层主流程 | 执行 `pnpm verify:delivery`；HTTP 行为变化补真实请求场景，独立重跑用 `pnpm test:e2e`。关键集不等于全量，核实新增用例确实被选中。 |
| 客户端交互 | `pnpm --filter @ai-novel/client typecheck` 和对应契约测试，完整客户端集用 `pnpm test:client`。列出人工路径和预期结果，不默认执行浏览器验收。 |
| AI 决策、Prompt | 增加结构化输入输出、歧义、否定和边界样例。模拟结果只证明契约，不证明真实创作效果，不擅自调用付费模型。 |

使用仓库规定的 Node 24 和 pnpm。`verify:delivery` 会生成 SQLite Prisma Client；使用 PostgreSQL 的环境先阅读[测试说明](../../architecture/testing.md)和[质量门禁范围](../debugging/server-quality-gate.md)。不得连接开发库代替隔离夹具。不要为纯文档改动跑整套应用。

### 4. 提交、复核与交接

1. 用 `git diff`、`git diff --cached` 和 `git status -sb` 核对工作区；逐个检查未跟踪文件。按根规则更新 Wiki 或用户可见说明，只暂存本任务内容，执行 `git diff --cached --check`。提交标题用 `新增：`、`优化：` 或 `修复：`。
2. 提交后运行 `pnpm ai:task`，核对完整范围。确认测试覆盖最后修改后，把完整 HEAD 填在卡片的 `验证提交：` 后（同一行、无空格）。新增提交后重新判断受影响的用例，不要只换编号。失败或未跑的结果照实保留，不带着未解决的失败请求合并。
3. 交付前刷新目标引用，检查基线变化及相邻路径。例如自己的分支：

```bash
git fetch origin beta
git log --oneline origin/beta..HEAD
git diff --stat origin/beta...HEAD
git diff --check origin/beta...HEAD
pnpm ai:task check
```

`check` 用卡片目标的本地远程跟踪引用，检查专用分支、干净工作区、卡片字段、验证提交、非空差异和整个 PR 差异的空白错误。它不运行测试、不验证文字真实性、不检查远程 CI，也不执行提交、推送、合并或发布。若有无关改动导致检查阻断，报告归属，不要为变绿清空工作区。

4. 获得明确授权后才 `git push -u origin HEAD` 并按目标创建 PR。按[原模板](../../../.github/pull_request_template.md)填写变更说明，补上验收证据、未覆盖风险及 AI/第三方来源。向上游贡献时遵守[贡献指南](../../../CONTRIBUTING.md)，不得代替用户同意 CLA。PR、合并、发布是不同操作。交接报告写明分支与提交、实际验证、遗留风险和下一步。

## Fork 的 PR 检查

本地任务卡不会上传。GitHub 上的 [Server Quality](../../../.github/workflows/server-quality.yml) 独立取 PR 基线和源提交，检查完整三点差异；依赖安装后检查文档、运行 `pnpm verify:delivery`，再在 Ubuntu 编译桌面端并执行 `pnpm test:release-guards`（包括任务卡回归）。报告显示实际检出的提交、各步骤的执行结果与跳过项。PR 测试检出的合并结果和源分支 HEAD 可能不同。直接推送 `beta` 的工作流没有 PR 基线，会跳过范围检查。

`beta` 和 `main` 的必需检查选择所有 PR 都会触发的 `server-quality` 和 [`windows-publish-path`](../../../.github/workflows/windows-publish-path-verify.yml)。不要把仅特定路径触发的 Demo 或打包任务列为必需。保护策略在自己的 GitHub 仓库设置中维护，不由本地任务卡代替；修改任务名时同步核对规则。Windows 桌面路径检查与 Linux 保护套件不是同一组测试，后者包含真实符号链接断言，不要因本地权限不足删除断言。

## 示例与失败模式

以跨窗口锁章为例：窗口 A 读完正文，窗口 B 锁章，A 的旧保存被拒绝，正文与同步任务数量不变；仅修改标题不应让基于原正文的正常保存失败。分别用[规则测试](../../../server/tests/chapterOptimisticConcurrency.test.js)、[并发写入测试](../../../server/tests/novelProduction/manualChapterSaveSqlite.test.js)和[重启读回](../../../server/tests/e2e/chapterEditingApi.test.js)作证，不用三个重复的 mock 断言。

- 缺少目标：先 `git remote -v` 核实方向，再抓取对应目标；不要改用 `HEAD~1` 规避检查。
- 分支复用或记录过期：先对照目标、提交和实际文件，保留旧卡，优先使用新的任务分支。不要把旧会话的“通过”当作当前结果。
- 测试失败：记录首个可复现失败和下一步。修复后重跑受影响范围，区分代码失败、环境阻塞与未覆盖。
