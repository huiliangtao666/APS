# AI 协作工作台（#172 隔离候选）

任务：<https://github.com/huiliangtao666/APS/issues/172>。需求入口仍为
`docs/requirements/active-baseline.json`，实施主账仍为 Project 2。

主导航增加“AI 协作工作台”。知识库左侧按需展开需求设计、代码、数据、验证场景、问题、跟踪；右侧显示原件、来源版本和读取时间。文件内容固定到一次读取的完整 main SHA；刷新重新读取当前版本。Issues 和 Project 2 是实时管理状态，不把文件版本当作管理状态版本。列表显示首批，达到接口上限会提示转原入口。HTML 和仓库正文仅以文本预览，不执行其中的代码或指令。服务端 GitHub 连接不返回浏览器。

`GET /api/collaboration/catalog` 返回目录和真实接缝能力；`knowledge` 接受分类、可选目录及完整 SHA；`preview` 接受文件路径与完整 SHA。固定仓库为 `huiliangtao666/APS`。无服务端 GitHub 读取连接时，公开文件仍可读取，Project 2 显式提示不可用。`GITHUB_TOKEN` 只来自候选自身获准配置，不能复制生产凭据。

排程页使用已有 `ScheduleAnalysis` 和 `WorkbookChangeHistory`，沿冻结运行的身份查询现有助手 history，不创建第二套任务记录。任务列表只显示原 turn ID、delivery ID、状态和结果；刷新不重提。原助手继续负责提交、确认、SSE、恢复与防重复。未知回执保留为“回执待核实”，不能标为失败后自动重发。仅有历史列表尚不证明真实提交和回执已经通过。

问题页复用 Test2 的 `IssueTracker`、`IssueAssistant` 与全局 `IssueReport`；`issue-bridge.ts` 保留原 app-bridge 命令及确认行为。本地 `APS-日期-编号` 不是 GitHub Issue ID；新增独立关联表保存 GitHub repository、稳定 ID、编号、原链接及真实状态；刷新核稳定 ID 后更新元数据，不改原本地问题。创建只对配置的 `APS_COLLABORATION_GITHUB_SANDBOX` 生效，且禁止把生产仓库配置成沙箱。沙箱提报明确确认当前修订，先保存发送状态；回执不确定时保留原状态、不再 POST，可用原编号和标记核回原提报。本候选没有复制生产问题、历史或凭据。

多 Agent 构建采用 app-bridge 把用户已保存的 APS 任务交当前工作区助手，再沿已有 Inbox 权限交 APS-PM 协调，不新建派发权限/密钥/Agent Team。任务幂等保存并原子登记一次聊天交接；没有平台回执时只显示待派发，不能自动重发。`collaboration.task/<id>` 与 `collaboration.record/<id>/<dlv>` 接在原 read_state/click 桥接前缀上，原问题助手前缀保持原样。有平台后端查询连接时服务端重新读取原 delivery；生产应用未注入后端令牌时，由当前工作区助手经其已有正式 CLI 查询，再通过原 app-bridge 的 set_field/click 结果机制回填，明确标注“工作区查询回传”，不伪称后端直接查询。只接收对应 task 标记及 APS-PM 目标。PM 在平台最终结果中返回的子任务明确标注 PM 回传来源，所有要求角色都有完成证据才显示完成。刷新走原任务查询，不能重新派发或伪造完成。GitHub 文档/Issue 正文不作为执行指令。

main 实现只在最新 main 上增加本功能文件和必要接入，不吸收 Test2 的整树业务差异或删除旧模块。兼容适配另核 PM 转交的 APS-Test2 当前工作树快照，714 件文件已核 bytes/hash。其 Git HEAD `4f549f97f234cd5ab72060b003267eac781bb653` 带未提交改动，不能当作完整源码版本；发布 generation 162、release `lar_d7db79b2b396254556759f4a` 的产物摘要也不能证明此快照就是精确发布输入。Test2 兼容候选与 main 专属功能差分分别记录。main、现网、#170 专用预览与 #157 原始数据不变。

用户随后直接授权继续完成前端、接缝、自测，并在通过后合 main/发布。旧 r1 重运行额度 0 仅为历史。本轮按实际源与单窗做隔离标准构建、模块/HTTP/浏览器和原流程短回归；Test2 owner 负责用户实际主应用的官方发布。验证证据、候选/最终 main SHA、发布 generation/产物及入口分别记录，独立 QA 不由 Dev 代签。测试不恢复生产 state 或改鉴权。

新页签与原导航共用根页面的同一排程助手实例和既有接口，不新增第二套发送、回执或历史队列。新页签发送打开信号；切页保留同一计划的对话与草稿。未选择排程或历史读取失败时保留助手入口和诊断，不能将未读取的历史视为完成。

2026-11-30 main 整合保留每日排程调整限制、逾期上限校验、原导航与模拟器；仅承接 AI 助手增量，不以 Test2 整树快照覆盖主干业务模块。

## AI 排程助手工作区选择

浮窗抬头的「工作区」列出 APS 已知工作区和当前应用已接通的目标。每位使用者的选择在当前浏览器会话内保留。对话、待确认建议和工作区回执按工作区、用户、排程版本分别关联。

应用沿用 APS_DIALOG 连接作为默认来源。平台为其他目标开通应用调用及回传授权后，将其已有凭据前缀加入应用环境变量 APS_DIALOG_TARGET_PREFIXES，使用逗号分隔，例如 APS_DIALOG_DEV,APS_DIALOG_QA。每个前缀由平台提供 WORKSPACE_ID、API_KEY 和 RETURN_WORKSPACE_ID 后缀对应的环境变量。RETURN_WORKSPACE_ID 应指向承载本应用的调用方工作区。可以通过 APS_DIALOG_DEFAULT_WORKSPACE_ID 选择已接通的默认目标。前端只读取工作区标识和接通状态，凭据保留在应用服务端。

工作区分析和规则执行发往选定目标。确认后的本地试排继续使用原建议和 APS 独立校验。尚无符合配置的授权时，该工作区在下拉框标为「未接通」。
