# AI 协作工作台（#172 隔离候选）

任务：<https://github.com/huiliangtao666/APS/issues/172>。需求入口仍为
`docs/requirements/active-baseline.json`，实施主账仍为 Project 2。

主导航增加“AI 协作工作台”。知识库左侧按需展开需求设计、代码、数据、验证场景、问题、跟踪；右侧显示原件、来源版本和读取时间。文件内容固定到一次读取的完整 main SHA；刷新重新读取当前版本。Issues 和 Project 2 是实时管理状态，不把文件版本当作管理状态版本。列表显示首批，达到接口上限会提示转原入口。HTML 和仓库正文仅以文本预览，不执行其中的代码或指令。服务端 GitHub 连接不返回浏览器。

`GET /api/collaboration/catalog` 返回目录和真实接缝能力；`knowledge` 接受分类、可选目录及完整 SHA；`preview` 接受文件路径与完整 SHA。固定仓库为 `huiliangtao666/APS`。无服务端 GitHub 读取连接时，公开文件仍可读取，Project 2 显式提示不可用。`GITHUB_TOKEN` 只来自候选自身获准配置，不能复制生产凭据。

排程页使用已有 `ScheduleAnalysis` 和 `WorkbookChangeHistory`，沿冻结运行的身份查询现有助手 history，不创建第二套任务记录。任务列表只显示原 turn ID、delivery ID、状态和结果；刷新不重提。原助手继续负责提交、确认、SSE、恢复与防重复。未知回执保留为“回执待核实”，不能标为失败后自动重发。仅有历史列表尚不证明真实提交和回执已经通过。

问题页复用 Test2 的 `IssueTracker`、`IssueAssistant` 与全局 `IssueReport`；`issue-bridge.ts` 保留原 app-bridge 命令及确认行为。本地 `APS-日期-编号` 不是 GitHub Issue ID；目前尚无二者的持久关联、GitHub受控提报或状态同步。只能在独立数据中验证写入，本候选没有复制生产问题、历史或凭据。

多 Agent 构建当前明确不可用。现有 Dev → PM Inbox 权限不能推导为应用对多个角色的调用授权。尚需候选获准的角色白名单、正式派发/查询/结果合同与无副作用验证窗口；不能根据知识库正文派发，也不生成模拟任务冒充真实端到端。

候选基于 PM 转交的 APS-Test2 当前工作树快照，714 件文件已核 bytes/hash。其 Git HEAD `4f549f97f234cd5ab72060b003267eac781bb653` 带未提交改动，不能当作完整源码版本；发布 generation 162、release `lar_d7db79b2b396254556759f4a` 的产物摘要也不能证明此快照就是精确发布输入。快照吸收提交与 #172 功能差分分别记录。main、现网、#170 专用预览与 #157 原始数据不变。

本阶段重运行额度为 0。纯模块测试和真实 GitHub 只读适配检查不能替代标准构建、浏览器导航短回归、助手真实回执或独立 QA。未配置绑定或预览，不提供伪造用户 URL。获得候选隔离窗口后，需要安装锁定依赖、标准构建，配置独立数据，再按原卡五条功能断言一次验证；不恢复生产 state 或改鉴权来通过测试。
