# 日程助手 · Schedule Assistant

> **当前版本：`v1.10.7`**（个人日程 + 中国科大教务课表 + AI 解析助手，Capacitor Android 应用）
> 核心链路：AI 把通知/截图/文件变成日程；教务课表登录后自动直取并展开到日程与提醒；日程按「未开始 / 未完成 / 已完成」三栏管理；可选把手机日程实时同步为电脑本地按天分三块的 Markdown 文件。


[![Build APK](https://github.com/juju080112/schedule-assistant/actions/workflows/build-apk.yml/badge.svg)](https://github.com/juju080112/schedule-assistant/actions/workflows/build-apk.yml)

> 一个**本地优先**的 Android 日程应用：AI 把一段通知 / 一张截图 / 一个文件变成日程，并把大学教务系统的课表同步成一条条独立日程，准点提醒。
>
> A **local-first** Android schedule app: AI turns a notice, a screenshot or a document into calendar items, and syncs your university timetable into individual, independently-manageable events with on-time reminders.

[中文说明](#中文说明) · [English](#english)

---

# 中文说明

## 这是什么

日程助手把「看到一条通知 → 记下来 → 到点提醒我」这条链路自动化：

1. **解析**：把群通知、会议纪要、通知单截图、PDF/Word 直接丢进来，AI 输出结构化日程；
2. **课表**：从教务系统只读同步整学期课表，按周次展开成**每一节课一条独立日程**；
3. **提醒**：准点 + 提前 1 小时，通知栏与锁屏常驻「今日日程」；
4. **闭环**：完成、删除、清理都在本机完成，没有服务器，没有账号体系。

> 本项目为**个人开源项目，与任何高校官方无关**，未获得也未暗示任何学校的背书，仓库内不含任何学校标识素材。请勿使用校名、校徽等标识性素材二次分发。

## 功能

### ⏰ 日程
- 五个主页使用纯白背景。底部导航、日程状态栏和半透明加号会折射背后滚过的内容。玻璃中央不加图案，控件边缘保留反光。
- 点按或左右拖动底栏和状态栏都能切换选项。按下时玻璃轻微放大，滑过中间选项时图标和文字保持原样，松手确认落点。支持系统的减少动态效果和减少透明度偏好，具体效果取决于 Android WebView。
- 点右下角 **＋** 新建日程。标题输入后按回车即可保存，也可以补充时间和备注。
- 待办和课程按日期分组。点放大镜搜索标题和备注，点日历筛选某天或未安排时间的事项。
- 「未开始」按时间正序排列，过时会标红并保留在原处。「未完成」和「已完成」按时间倒序，各栏分别记住滚动位置。
- 点右侧圆圈或左右横滑可以完成日程，再次操作会恢复到「未完成」。误操作可点 **撤销**。
- 点开日程可编辑、切换状态、复制或确认删除。课程的时间和地点随课表同步。已完成列表底部可清理显示的已完成事项及其原始来源。
- 提醒时机：**开始时准点提醒 + 开始前 1 小时预提醒**
- **常驻日程栏**：通知栏与锁屏常驻显示当天日程，上课期间显示「正在上课 · 08:00-09:35 高等数学 @二教101」

### ✨ 智能解析
| 输入 | 处理方式 |
|---|---|
| 文字 | 直接交给文本模型，可粘贴聊天记录、会议纪要、邮件正文 |
| 图片 | 本机压缩后交给视觉模型（通知截图、白板、纸质通知单） |
| 文件 | PDF 用 pdf.js、Word(docx) 用 mammoth 在**本机**抽取文本；另支持 txt / md / csv / json |

- 三类输入可混用；输出严格 JSON（`title` / `detail` / `due` / `remind`）
- 活动截图会先看报名状态：出现「取消报名 / 已报名 / 报名成功」说明你已报名，生成「参加活动」提醒（用活动开始时间），不会误生成报名截止事项
- 提示词会注入**当前时间**，因此「明天」「周五」「下周三」都能换算成具体日期
- 保存前可逐条编辑或移除。同一天的同名事项自动合并并保留各次备注，不同日期的同名事项分别保存。
- 保存后可在详情里 **查看原文件**（保留当时粘贴的原文 / 上传的图片 / 文件文本）
- 长按文字时只有日程/结果/聊天/课表内容可选中，UI 按钮和标签不会被「全选」选中

### ☁️ 云盘 Markdown 同步（可选）
- **方向与链路**：手机为准、电脑只看。手机日程 → 科大云盘「日程同步」资料库（`.md` 文件）→ 电脑上已登录的官方「科大云盘」客户端自动同步到本地文件夹（例如 `D:\日程同步`），无需在电脑装额外软件。
- **文件组织**：
  - 有时间的日程按日期生成 `YYYY-MM-DD.md`，文件内固定分「**未开始 / 未完成 / 已完成**」三块（对应 App 三栏；「未开始」块升序、「未完成」「已完成」块降序，空块写「（无）」）。
  - 无时间的日程统一放进 `未安排时间.md`，同样分这三块。
  - **不单独生成** `已完成.md` / `未完成.md`；旧版若生成过这两个文件，下次同步会自动从云端清理。
- **只传变化、不动其它文件**：本地记录内容哈希并结合云端 `mtime`/`size` 只上传真正变化的文件；云端被手改会自动刷回手机版本。只覆盖/删除上述命名规范的 `.md`，用户在文件夹里自建的其它文件一律不碰。
- **触发时机**：本地修改后约 2 秒防抖自动上传；前台每 15 秒兜底检查；切回 App 前台立即同步。设置 →「云盘同步」页也可手动「立即同步到云盘」。
- **配置一次即可**：粘贴一次科大云盘 Token（只保存在手机本机 `localStorage`），Token 不写进任何 `.md` 文件、不上传云盘正文。同步内容不含 AI 的 API Key、聊天历史或原始图片附件。

### 📌 关于界面与版本的说明
当前 `v1.10.x` 版本采用白底日程时间线与轻玻璃底栏界面，已**停用自定义壁纸功能**（固定干净浅色底）。仓库标签 `v1.9.64` 保留了此前的三栏液态玻璃折射尝试版本，可按需对照。

### 📅 课程表（教务同步）
- 首次打开点 **同步课表**，按提示登录学校教务系统。已有课表可点右上角 **同步** 刷新。
- 周视图从周日排到周六。课块标注开始时间、课程名和地点，点开可看教师、节次、教学周和完整时间。列表按钮可切换到整学期的课程清单。
- **逐周正确**：按教务返回的周次数据展开（含单双周），不同周次的课不同
- **遵循官方校历**：调课日与放假日会标注在日期旁（如 `9/20 · 补周五课`、`9/25 · 休`），课程表、日程与提醒三者一致。
  调课日取「**当天教务排的课 ∪ 调课目标星期的课**」的并集（同门同节次去重）：
  教务系统自己会把补课排成当天的活动（对 MyUSTC 的静态分析证实它只画 `weekday + weeksArray`、
  全 App 无校历无调休表，10/10 正确是因为教务返回的那条活动本来就是周六且周次含第 6 周），
  所以两边都收才不会漏——只认调课星期会漏掉教务已挪走的课（2026-10-10 格子空白的真因），
  只认当天又会漏掉教务没挪走的那部分
- **登录后全自动抓取（v1.10.2 修复）**：学校统一认证登录进入课表页后无需手动点「打印」，脚本自动从总览页或详情页提取学期 ID 与学生课表 ID 并直取官方 JSON 接口（实测约 1~3 秒抓取完成、自动返回 App）。
- **失败不踢人、重试不失灵**：网络或解析异常时登录窗口保持打开并在底部如实显示原因，可直接点「重新同步」重试或手动进入「我的课表」继续抓取（已清除旧结果缓存与重复定时器导致的「重试无响应」问题）。
- **登录会话免重复输入**：同步成功时把会话 Cookie 备份到**本机私有存储**，强杀 App、重启手机或覆盖安装新版 APK 后再次同步通常免重新登录；在「清除本地课表数据 / 清空所有数据」时会连同会话备份一并彻底清除。
- **每节课独立成条**：可单独完成、单独删除；课表临时调整后重新同步会**自动对账**（时间地点变化就地更新、取消的删除、新增的补建）
- **「全」视图**：周次条最右边的「全」→ 整学期课程清单（按星期分组，显示起止时间/节次/教师/地点/周次区间），再点回到周网格
- **自定义时间的活动不会漏**：教务把研讨课这类活动返回成「节次 0 + 起止时刻」（实测「“科学与社会”研讨课」= 周一 11:30–13:30、仅第 5 周）。
  解析器与 MyUSTC 同款降级链：先用 `startDate/endDate` 的时刻反推节次落位，卡片上显示**真实时刻**而不是编造的课表时间
- **提醒不再依赖每日重算**：网页层会把未来 **14 天**的精确排程计划（含调课日并集、自定义时间活动的真实时刻）推给原生，
  原生只按绝对时间排闹钟。每天 06:30 仍会后台静默同步课表；即使几天不打开 App，已排的提醒也不会断
  （若课表在 App 未打开时发生变化，提醒会在下次打开 App 后按新计划更新）

### 💬 AI 助手
- 一句话增删改查日程：「明天下午 3 点提醒我交作业」「把高数作业标记完成」
- AI 通过工具调用直接操作数据（查询 / 新增 / 修改 / 完成 / 恢复 / 删除 / 清空已完成 / 开关常驻栏 / 统计）
- 对话历史仅存本机（保留最近 60 条），右上角可开新对话

### ⚙️ 设置
- **云盘同步**：可选开启的科大云盘 Markdown 单向同步（按天分「未开始/未完成/已完成」三块，详见上方「云盘 Markdown 同步」小节）
- **AI 配置**：API Key、文本模型、图片理解模型、连通性测试（见下节）
- **课表同步**：隐私说明、已同步课表预览、开关、清除本地课表数据
- **通知与提醒**：常驻今日日程栏开关
- **使用指南**：权限自检（通知 / 精确闹钟 / 电池白名单，一键跳系统设置）+ 各品牌后台放行步骤
- **数据管理**：清空所有数据；**导出课表诊断文件**（把原始课表 JSON 与解析结果写到
  `Android/data/com.aitodo.app/files/`，排查「课表/日程对不上」用；只含课程信息，不含账号密码 Cookie）。
  自动化场景也可以直接用 adb 触发，不必进设置界面：
  `adb shell am start -a com.aitodo.app.EXPORT_DIAG -n com.aitodo.app/.MainActivity`

---

## AI 配置

v1.9.8 起不再绑定智谱，支持**多提供方 + 自定义**。协议支持：

- **OpenAI Chat Completions**：兼容绝大多数服务（OpenAI、智谱、DeepSeek、Kimi、Qwen、Gemini 兼容端点、SiliconFlow、OpenRouter、Ollama、LM Studio、自定义）
- **Anthropic Messages**：Claude 原生协议

### 内置提供方

| 提供方 | Base URL | 文本模型示例 | 图片模型示例 |
|---|---|---|---|
| 智谱 BigModel | `https://open.bigmodel.cn/api/paas/v4` | `glm-4-flash` / `glm-4-air` / `glm-4-plus` | `glm-4v-flash` / `glm-4v-plus` |
| OpenAI | `https://api.openai.com/v1` | `gpt-4o-mini` / `gpt-4o` / `gpt-4.1-mini` / `o4-mini` | `gpt-4o-mini` / `gpt-4o` |
| Anthropic Claude | `https://api.anthropic.com/v1`（Anthropic 协议） | `claude-sonnet-4-5` / `claude-haiku-4-5` / `claude-opus-4-1` | 同左 |
| Google Gemini | `https://generativelanguage.googleapis.com/v1beta/openai` | `gemini-2.5-flash` / `gemini-2.5-pro` | 同左 |
| DeepSeek | `https://api.deepseek.com/v1` | `deepseek-flash` / `deepseek-v4-pro` | `deepseek-flash`（支持图片） |
| Moonshot Kimi | `https://api.moonshot.cn/v1` | `moonshot-v1-8k` / `kimi-latest` | `moonshot-v1-8k-vision-preview` |
| 阿里云百炼 Qwen | `https://dashscope.aliyuncs.com/compatible-mode/v1` | `qwen-plus` / `qwen-max` | `qwen-vl-plus` / `qwen-vl-max` |
| 火山方舟 Doubao | `https://ark.cn-beijing.volces.com/api/v3` | 模型名或推理接入点 ID | 按账号可用模型填写 |
| 硅基流动 SiliconFlow | `https://api.siliconflow.cn/v1` | `deepseek-ai/DeepSeek-V3` 等 | `Qwen/Qwen2-VL-72B-Instruct` 等 |
| OpenRouter | `https://openrouter.ai/api/v1` | `openai/gpt-4o-mini`、`anthropic/claude-sonnet-4.5` 等 | 按 OpenRouter 模型列表 |
| Ollama（本地） | 模拟器 `http://10.0.2.2:11434/v1`；真机填电脑局域网 IP | `llama3.2` / `qwen2.5` | `llava` |
| LM Studio（本地） | 模拟器 `http://10.0.2.2:1234/v1` | `local-model` | 按加载的模型 |
| 自定义 | 任意 OpenAI 兼容 / Anthropic Base URL | 任意模型 ID | 任意模型 ID |

> 预设只是常用建议；模型名可以直接键入。不同账号、不同地区的可用模型可能不同，以服务商控制台为准。

### 怎么配置

1. **设置 → AI 配置 → 模型提供方**，选一个预设或「自定义」
2. 填 **API Key**（本地服务可留空）
3. 填 **接口地址 Base URL**：一般到 `/v1` 或 `/v1beta` 一级；也可以直接粘贴完整的 `.../chat/completions` 或 `.../messages`
4. 填 **文本模型**（必填）和 **图片理解模型**（可留空，留空则只能解析文字）
5. 需要时展开 **高级：额外请求头**，填 JSON（OpenRouter 统计头、Azure 的 `api-key` 等）
6. 点 **保存设置**；点 **测试 API 连通性** 会发一条「请回复连接成功」

### 协议与兼容性

- **OpenAI 兼容**：`POST {Base URL}/chat/completions`，`Authorization: Bearer <key>`；支持 `image_url` 图片和 `tools` 工具调用
- **Anthropic**：`POST {Base URL}/messages`，`x-api-key` + `anthropic-version: 2023-06-01`；system 单独传，图片转 base64，支持 `tool_use` / `tool_result`
- o 系列 / gpt-5 模型不发送 `temperature`，避免 400
- **AI 助手**的工具调用需要模型支持 function calling；**图片解析**需要视觉模型
- 本地 HTTP 仅放行 `localhost` / `127.0.0.1` / `10.0.2.2`（模拟器）；真机访问电脑局域网 IP 需要 HTTPS，或自行修改 `network_security_config.xml`

### Key 与隐私

- **每个提供方的 Key 分开保存在本机** `localStorage` 的 `settings.ai.providers`，切换提供方不会丢；「清空所有数据」会一并删除
- 请求**直接发往你选择的提供方**，不经过本项目作者的任何服务器（本项目没有自建服务器）
- 文字、图片、文件抽取出的文本会随请求发给你选择的提供方；如果不想用 AI，可以只用课表与待办功能
- 旧版智谱配置（`settings.apiKey` / `textModel` / `visionModel`）会在首次打开时自动迁移到「智谱 BigModel」预设

## 隐私说明

- **没有自建服务器**，不收集、不上传任何遥测；日程、课表、对话历史、API Key 全部只存本机
- **教务同步为只读接入**：仅请求课表数据（GET），**零写操作**；登录由用户在应用内登录窗口亲手输入，应用**不读取、不存储学号和密码**。
- **会话 Cookie 只存本机私有空间**：为免重复登录与保障每日 06:30 后台自动同步，同步成功后会把教务/统一认证的会话 Cookie 备份到应用私有 `MODE_PRIVATE` 存储（仅存本机、不上传、不进云盘 `.md` 与日志）；「清除本地课表数据 / 清空所有数据」或系统清除应用数据时会一并彻底删除。会话有效性最终以学校服务器为准。
- **云盘同步边界**：云盘同步只会把日程/课程的文字信息（标题、时间、备注、周次等）写入你自己云盘的「日程同步」资料库 `.md` 文件；云盘 Token 与 AI 的 API Key、聊天历史互不混用，也绝不写进 `.md` 文件。
- **AI 请求**只发往你在 AI 配置里选择的提供方，使用你自己的 Key；每个提供方的 Key 分开保存在本机
- 提供「一键清理已完成」与「清空所有数据」

## 下载与安装

- 当前源码版本为 **`v1.10.7`**（versionCode 135）。
- 冷启动或从最近任务划掉应用后重开时，图标的玻璃圆环和蓝圆在约一秒内展开成底栏和新建按钮。即使日程提醒服务还在运行，重新打开也会播放动画。普通切回前台、系统恢复原页面或关闭动画时，直接显示页面。
- 拖动导航滑块时，玻璃会同时折射按钮文字、图标和下层页面。按住只预览，松手切换，手势被取消时保留原页。
- 已发布的 APK 可在 [Releases](https://github.com/juju080112/schedule-assistant/releases) 下载。
- 系统要求：**Android 6.0 (API 23) 及以上**
- 首次安装需允许「安装未知来源应用」
- **国产 ROM 请务必按「设置 → 使用指南」放行后台**（自启动、允许后台运行、锁定后台卡片），否则提醒与自动同步可能被系统清掉

## 自行构建

### 环境
- Node.js 18+、JDK 17、Android SDK（compileSdk 35，需 build-tools）
- 无需 Android Studio，命令行即可出包

桌面图标与启动图已随源码提供。需要重新生成时，安装项目依赖后运行 `node tools/render-icon.js`。脚本使用本机 Chrome 或 Edge 绘制玻璃环和无加号的新建按钮，可通过 `CHROME_PATH` 指定浏览器。

```bash
npm install                 # 安装依赖
npx cap sync android        # 把 www/ 同步到原生工程（改了 www 必跑）
cd android && ./gradlew assembleRelease    # Windows: gradlew.bat assembleRelease
```

产物：`android/app/build/outputs/apk/release/app-release.apk`

### 签名
仓库**不含**签名密钥。未配置签名时 release 包会自动回落到 debug 签名（仍可安装）。要出正式签名包：

```bash
cp android/keystore.properties.example android/keystore.properties
# 填入你的 keystore 路径与口令（该文件已被 .gitignore 忽略）
```

### 自动构建
仓库内置 GitHub Actions 工作流 [`.github/workflows/build-apk.yml`](.github/workflows/build-apk.yml)：每次 push 到 `main`、或手动触发时自动构建 APK 作为构建产物（Artifacts）上传；推送 `v*` 标签时会**创建 Release**（未配置签名 Secrets 时 Release 只带说明、不附 APK，安装包从 Actions 的 `apk` 产物下载；配置了签名 Secrets 才把 APK 附到 Release）。

签名密钥**不在仓库**，CI 通过 4 个仓库 Secrets 取回（`KEYSTORE_BASE64`、`KEYSTORE_PASSWORD`、`KEY_ALIAS`、`KEY_PASSWORD`，2026-09-24 已配置）→ 推送 `v*` 标签时 CI 构建**正式签名**的 APK 并自动附加到 Release。未配置这些 Secrets 时，产物退化为 debug 签名、只上传为 Artifact（Release 仍会创建，只是不附 APK）。

### 逻辑自检（无需手机）
仓库自带不依赖浏览器与手机的测试台：

- `tools/course-logic-test.js`：在 Node 里桩化 DOM/插件后**直接加载真实的 `www/js/course.js`**，断言课表与校历算法（当前周与调课判定、节假日停课、补课日「教务把课挪到自然星期」的回归、单双周、课程时段、展开窗口、「全」视图、自定义时间活动、对账、后台同步结果采纳、14 天原生排程计划、已完成/已移除节次不排提醒、展开幂等等）共 **62 项**。
- `tools/ai-provider-test.js`：验证模型提供方预设、旧配置迁移、OpenAI / Anthropic 端点与请求头、图片与工具调用转换、响应解析、usage 解析、额外请求头覆盖等 **24 项**。
- `tools/todo-utils-test.js`：验证解析结果去重（同标题同日期）、过期判断、日期解析等 **5 项**。

- `tools/cloud-md-test.js`：验证按天三块 Markdown 结构、未完成/已完成块降序、不单独生成汇总文件、无 `window.store` 环境下自动触发上传与增量去重。
- `tools/course-ustc-script-test.js`：在虚拟 DOM 中验证注入抓取脚本在课表总览页（URL 无数字 ID）、旧详情页 `/info/{id}` 的接口拼取，跳过非数字周次项、不被旧失败缓存卡死重试，以及统一认证登录页不误抓。

```bash
npm ci
npm test
npm run test:ui
```

以上 **5 组**逻辑检查随 `npm test` 运行，CI 会在 `cap sync` 之前逐组执行。可选的界面测试 `npm run test:ui` 通过 Playwright 在临时浏览器中检查手机布局、滑动、撤销、编辑、课表和模拟提醒。使用本机 Chrome、Chromium 或 Edge，需要时用环境变量 `CHROME_PATH` 指定浏览器程序路径。测试数据只存在临时上下文内，测试会阻止外部服务请求。

## 项目结构

```
├── www/                        # 前端（无框架：原生 HTML/CSS/JS）
│   ├── index.html              # 五个页面的结构 + 设置子页
│   ├── css/style.css           # 纯白主题、响应式布局、触摸反馈
│   └── js/
│       ├── app.js              # 导航、解析、AI 助手、通知、常驻栏、使用指南
│       ├── schedule.js         # 日程列表、手势、日历筛选、编辑和提醒更新
│       ├── icons.js            # 本地 SVG 图标
│       ├── cloud-sync.js       # 单向同步 Markdown 到云盘
│       ├── ai-providers.js     # 模型提供方预设、协议适配、工具调用/图片转换
│       ├── todo-utils.js       # 解析结果去重、过期判断、日期解析
│       └── course.js           # 课表：同步流程、周课表网格、课程日程对账
├── android/                    # Capacitor 原生工程
│   └── app/src/main/
│       ├── java/com/aitodo/app/
│       │   ├── MainActivity.java          # 注册插件
│       │   ├── CourseLoginActivity.java   # 教务登录窗口（只读抓取）
│       │   ├── TimetableSyncService.java  # 每日后台同步（无头 WebView）
│       │   ├── CourseAutoSync.java        # 课程提醒排程（精确闹钟 + 降级）
│       │   ├── CourseAlarmReceiver.java   # 提醒触发
│       │   ├── BootReceiver.java          # 开机续排
│       │   ├── BarService.java            # 常驻通知栏前台服务
│       │   ├── CoursePlugin.java          # 课表同步桥（含清除会话备份）
│       │   ├── CourseSessionCookies.java  # 教务会话 Cookie 本机私有持久化备份
│       │   ├── CloudHttpPlugin.java       # 云盘 HTTPS / multipart 原生网络桥（绕 WebView CORS）
│       │   ├── AppWindow.java             # 窗口安全区与系统栏适配
│       │   ├── SystemPlugin.java          # 权限自检与跳转系统设置
│       │   └── BarPlugin.java             # 常驻栏 / 主题桥
│       ├── res/xml/network_security_config.xml  # 仅放行本机/模拟器回环 HTTP
│       └── assets/
│           ├── course-ustc.js             # 注入教务页的抓取脚本（总览页/详情页官方接口直取）
│           └── course-extract.js          # 通用 DOM 解析兜底
└── .github/workflows/build-apk.yml
```

## 适配其他学校

课表同步目前只内置适配**中国科学技术大学新版教务系统**（`jw.ustc.edu.cn`）。

**注意：适配外校不是只改两处。** 登录窗口的脚本注入门禁、会话 Cookie 持久化域名、注入脚本内部的就绪条件、内置中科大节假日/调休表、作息时刻表与周次锚点全都写死了中科大参数；少改一处就会出现「脚本根本不注入 / 永远不触发抓取 / 免登录与后台同步失效 / 外校课表被强套中科大放假调休」。日程三栏、原生提醒、常驻通知栏与 AI 解析跟学校无关，不需要改。

### 复用现有架构（不要重造）
- **登录**：沿用内置 `CourseLoginActivity`（WebView），由用户本人输入账号密码、亲手过滑块/短信二次认证；代码不读取、不保存密码。
- **取数**：登录后在教务域名页内注入 `course-ustc.js`，由脚本发同源只读 `GET`（`credentials: 'include'`）拉取课表 JSON 接口；若本校只有 HTML 表格课表页，则从 DOM 解析行数据。
- **回传与调度**：沿用脚本现成的 `send(report)`（同时写 `window.__aitodoLastResult` 并调 `Android.importCourse`）回传给 `course.js` 的 `processReport`，自动对账、展开日程、排原生闹钟。

### 9 处必改位置清单（按当前 `main` / `v1.10.2` 源码核对）

| # | 文件与符号（行号为 v1.10.2 参考） | 当前作用 | 外校要改成什么 |
|---|---|---|---|
| 1 | `CourseLoginActivity.java`：`DEFAULT_URL`（约 L65） | 登录窗口初始打开的教务课表入口地址 | 本校教务课表直达页 URL（未登录由 CAS/统一认证自动跳转） |
| 2 | `CourseLoginActivity.java`：`onPageFinished` 里的 `onJw`（`host.indexOf("jw.ustc.edu.cn")`，约 L264） | **是否向页面注入 `course-ustc.js`** 的域名门禁 | 精确匹配本校教务主机名（不要用泛匹配 `edu.cn`，避免在统一认证页乱注入） |
| 3 | `CourseLoginActivity.java`：`onSchedule` 与 `startGrab` 的域名条件（含 `jw.ustc.edu.cn`、`id.ustc.edu.cn`、`passport.ustc.edu.cn`，约 L267–274、L331–335） | 课表页状态文案判断；手动重试后通用 DOM 兜底跳过的认证域名 | 本校课表 URL/标题特征与本校统一认证域名（建议抽成类顶部常量一次改全） |
| 4 | `CourseSessionCookies.java`：`ORIGINS`（约 L32） | 免登录会话 Cookie 持久化备份/恢复的域名列表（仅本机私有存储） | 本校教务域名 + 统一认证域名（必要时加 SSO 跳转中转域名） |
| 5 | `course-ustc.js`：`elementsReady()` 里的 `host.indexOf('jw.ustc.edu.cn')` 与 `pathname.indexOf('course-table')` | 注入脚本**内部**的就绪门禁，不过则不触发抓取 | 改成本校教务域名与本校课表 URL 特征 |
| 6 | `course-ustc.js`：`extractSemesterId` / `extractStudentTableId` / `attempt` 的请求地址与解析 | 提取学期 ID 与学生课表 ID 并请求 `/for-std/course-table/semester/{semId}/print-data/{id}` | 改成本校接口参数与响应解析（或 HTML DOM 解析）。保留 `pollTimer`、`__aitodoUstcReset`（清定时器并清旧 `__aitodoLastResult`）、`stopPoll`、`send` 骨架；`ok:true` 只在确实拿到非空课程时返回 |
| 7 | `www/js/course.js`：`DEFAULT_TERM`（`label` / `week1Sunday` / `totalWeeks` / `overrides` / `holidays`，约 L18–38） | 中科大 2026 秋季学期周次锚点与内置节假日、调课覆盖表 | **必须清空或替换中科大的 `overrides` 与 `holidays`**——`getTerm()` 会把内置 `overrides` 覆盖合并、把 `holidays` 并集合并进已存配置，不清会让外校课表按中科大中秋/国庆/调休停课！没有本校校历数据时先设 `overrides: {}`、`holidays: []` |
| 8 | `www/js/course.js`：`weekNoOf` 用到的 `week1Sunday` 锚点 + `SLOT_START` / `SLOT_MINUTES`（约 L40–45） | 周次计算锚点（代码按周日起算周）与节次开始时刻/每小节分钟数 | 先读 `weekNoOf()` 与 `parseKey()` 源码按公式反推正确的 `week1Sunday` 值，**不要望文生义直接填开学第一天**；`SLOT_START` 换成本校各节上课时刻，`SLOT_MINUTES` 改每小节时长（若下午/晚上间隔不同，检查下课时刻推算与课表网格显示是否需按节次精确计算） |
| 9 | `tools/course-logic-test.js`、`tools/course-ustc-script-test.js` 的测试夹具 | 写死了中科大校历断言（如 `2026-08-30` 锚点、`2026-09-20` 校庆调课、`2026-09-25` 中秋放假、中科大接口样例 URL） | 换校历/接口后同步把测试夹具更新为本校样例，再跑 `npm test`；**不允许直接删掉测试断言凑通过** |

### 解析结果的数据契约（字段写错会串星期或丢课）
`send(report)` 发出的 JSON 顶层结构（`ok:true` 时 `courses` 必须非空，原生只收 `ok:true` 且非空的结果并返回 App；`ok:false` 只显示错误原因并保留窗口）：

```json
{
  "ok": true,
  "strategy": "school-api",
  "courses": [
    { "name": "课程名", "teacher": "教师", "location": "教室", "weekday": 1, "startSlot": 1, "endSlot": 2, "weeks": [1,2,3], "customTime": "" }
  ],
  "term": { "week1Sunday": "YYYY-MM-DD" },
  "debug": { "steps": ["接口与解析诊断说明"] }
}
```

各字段硬性约束（`course.js` `normalizeCourse` / `isoWeekday` 源码口径）：
- `weekday`：**`1` = 周一、`2` = 周二 … `6` = 周六、`7` = 周日**。若学校接口用「周日 = 0」或「周日 = 1」，必须先在脚本里换算成上述编码再放进 `courses`，并拿一门已知星期几的课抽查。
- `startSlot` / `endSlot`：整数且 **`1 <= startSlot <= 14`、`endSlot >= startSlot`**（超出 1~14 或 `0` 节会被 `normalizeCourse` 置空丢弃）。没有节次只有真实起止时间的讲座/研讨活动，用 `customTime: "HH:mm-HH:mm"` 记录真实时刻，同时给一个合理的分桶 `startSlot`。
- `weeks`：**展开后的整数数组**（1~30，去重升序）。第 2–4 周及第 8 周单周要展开成具体周数列表，不能只写起止数字或保留「单周」文字。
- `term`：可为 `null`（则沿用本地已存的 `week1Sunday`）；若上报 `week1Sunday` 必须与实际代码公式一致。

### 构建签名冲突与验收标准
- **签名不同不能互相覆盖**：自编译 APK 与 GitHub Release 的正式签名不同。不要先装官方版再覆盖装自编译版（会报签名冲突）；直接安装自编译版。若手机已有官方版，先备份确认数据处理方式，再卸载旧版安装自编译版。
- **验收全部通过再交付**：
  1. 更新夹具后的 `npm test` 全部通过，并为外校页面样例补充脚本单测（覆盖周次展开、weekday 映射、非课表页不抓）。
  2. 在模拟器或真机上由本人登录一次：进入课表页后无需手动点按钮即可自动抓回并关闭窗口返回 App。
  3. 至少抽查 3 门课（含单双周或不同周次）的星期、起止节次/时刻、地点、教师、周次与本校网页课表一致。
  4. **强杀 App 进程冷启动**后再点「同步」，无需重新输密码即可自动同步成功（会话经 SSO 自动跳转换票无需手输）。
  5. 连续同步两次成功，无重复节次、不卡在「正在同步」。

## 常见问题

**提醒不准点 / 后台同步不跑？**
Android 12+ 需要「闹钟与提醒」权限，国产 ROM 还需要自启动 + 后台运行白名单。到 **设置 → 使用指南** 按提示逐项打开。

**课表同步失败？**
先确认能在弹出的窗口里正常登录并进入课表页，且网络能访问教务系统（校外可能需学校 VPN）。抓取以教务官方接口直取为主；手动点「重新同步」约 6.5 秒未拿到结果且当前不在统一认证登录页时，会补跑一次页面 DOM 解析兜底。v1.10.2 起失败时窗口保持打开并在底部显示具体原因，可直接点「重新同步」重试。

**为什么日程里的课表只显示未来几天？**
课程日程按「当天 + 3 天」滚动展开，避免历史数据堆积；提醒由网页层生成的 **14 天精确计划**经原生闹钟执行，不依赖应用是否打开。若日程窗口内恰好全是假期，日程页顶部会显示「未来三天无课（假期/无排课）」，不是没生成。

**课程日程突然不再生成？**（v1.8.20 已修）
三个历史原因：① 每日 06:30 后台同步只更新课表与提醒，课程日程条目要等网页层展开；② 网页层每次启动先 push 后 pull，会把原生较新的同步时间戳覆盖掉，导致后台结果被判为「不新」而丢弃；③ 对账时把「暂时不在窗口内」的节次写进永久关闭名单，之后即使课表恢复也不再生成。
现在：后台同步成功即标记「待展开」并唤起存活的网页层立即展开；同步时间戳单独记账且只增不减；自动对账只移除不关闭，永久关闭只来自用户显式删除/清理。

**耗电吗？**
课程提醒依赖 `AlarmManager` 精确闹钟（不常驻），常驻日程栏由前台服务维持。想要更省电可在设置里关闭「并入常驻日程栏」。

## 许可

[MIT](LICENSE)

---

# English

## What it is

Schedule Assistant automates the path from "I saw a notice" to "it reminded me on time":

1. **Parse** — drop in a group-chat notice, meeting minutes, a screenshot or a PDF/Word file; AI returns structured calendar items.
2. **Timetable** — read-only sync of your university course table, expanded into **one independent event per class session**.
3. **Remind** — on-time plus a 1-hour-ahead pre-alert, with a persistent "today" notification on the lock screen.
4. **Local-only** — complete/delete/cleanup all happen on-device. No server, no account.

> This is a **personal open-source project, not affiliated with any university**. It contains no school logos or branding and implies no endorsement. Please do not redistribute it using institutional marks.

## Features

### ⏰ Schedule
- Three switchable top tabs: **Unstarted / Unfinished / Done**. Items stay in **Unstarted** (even overdue, shown in red in place) until you manually mark them; manual actions move them to **Unfinished** or **Done**. **Unstarted** is ascending by time; **Unfinished** and **Done** are descending (undated items newest-created first).
- Todo and class sessions share the timeline, grouped by date, with lazy batches of 36 rows and per-tab scroll memory.
- Tap or drag the floating navigation and status selectors. A white canvas keeps the timeline readable while the glass controls refract scrolling content on supported WebViews.
- Tap **+** from any main page to add an item. Search titles and notes or filter by date.
- Tap the circle on the right or swipe in either direction to complete or reopen an item. A short **Undo** prompt follows.
- Open an item to edit, change status, copy or delete it. The **Completed** list includes a cleanup action.
- Reminders: **on time, plus 1 hour before**
- **Persistent today bar** in the notification shade / lock screen, e.g. `In class · 08:00-09:35 Calculus @Room 101`

### ✨ AI parsing
| Input | Handling |
|---|---|
| Text | Sent to the text model (chat logs, meeting notes, emails) |
| Image | Compressed on-device, then sent to the vision model |
| File | PDF via pdf.js and Word (docx) via mammoth are extracted **on-device**; also txt / md / csv / json |

- The three input types can be combined; output is strict JSON (`title` / `detail` / `due` / `remind`)
- Activity screenshots are checked for registration status first: "cancel registration" / "registered" means you already signed up, so the app creates an attendance reminder at the event start instead of a registration deadline
- The prompt injects the **current time**, so "tomorrow", "Friday" and "next Wednesday" resolve to real dates
- Review and delete items before saving; re-parsing the same event **merges** it into one item
- Every item keeps its **original source** (pasted text / uploaded image / file text), viewable from the detail sheet

### 📅 Timetable (course sync)
- Tap **Sync timetable** and sign in through the university login page. Use **Sync** in the top right to refresh an existing timetable.
- **Fully automatic grab after login (v1.10.2 fix)**: once you reach the course-table page, no manual "Print" click is needed — the injected script extracts semester and table IDs from either the landing URL (`/course-table`) or detail URL (`/info/{id}`) and fetches the official JSON directly (typically 1–3 s, then returns to the app).
- **Errors never eject you**: on network/parse failure the login window stays open, shows the real reason at the bottom, and **Retry / 重新同步** always starts a clean run.
- **Password-free re-sync**: session cookies are backed up only in app-private local storage so background sync (06:30 daily), app cold starts after force-stop and APK updates normally skip password login; cleared together with **Clear local course data / Clear all data**.
- Rendered as a 13-period × 7-day weekly grid with week navigation, today highlight and per-block details
- **Correct per week**: expanded from the week data returned by the registrar (odd/even weeks included)
- **Follows the official academic calendar**: make-up and holiday days are labelled next to the date (e.g. `9/20 · 补周五课`, `9/25 · 休`), keeping the grid, schedule and reminders consistent
- **One independent event per session**: complete or delete them individually; after a timetable change a re-sync **reconciles** (updates moved sessions, removes cancelled ones, adds new ones)
- The web layer pushes a **14-day plan with absolute timestamps** (make-up days and custom-time activities included); native alarms only schedule those times, so reminders keep working even if the app is not opened for days. A daily 06:30 background sync still refreshes the timetable; plan changes take effect the next time the app opens

### 💬 AI assistant
- Manage the schedule in natural language; the model calls tools (list / add / update / complete / reopen / delete / clear completed / toggle today bar / stats)
- Chat history stays on-device (last 60 messages)

### ⚙️ Settings
- **Cloud sync (optional)**: one-way phone → USTC Seafile "日程同步" library → PC folder via the official Seafile desktop client. Each `YYYY-MM-DD.md` contains three fixed sections (**Unstarted / Unfinished / Done**; undated items go to `未安排时间.md` with the same three sections). No standalone `已完成.md`/`未完成.md` are generated (legacy ones are cleaned up automatically). Only managed filenames are ever touched; incremental upload skips unchanged files; Seafile token stays on the phone only.
- **AI config**, **Timetable**, **Notifications**, **User guide** (permission self-check + per-brand background whitelisting), **Data management**

## AI configuration

Since v1.9.8 the app is not tied to Zhipu. It supports **multiple providers + custom endpoints**:

- **OpenAI Chat Completions** — works with OpenAI, Zhipu, DeepSeek, Kimi, Qwen, Gemini's OpenAI-compatible endpoint, SiliconFlow, OpenRouter, Ollama, LM Studio and custom services
- **Anthropic Messages** — native Claude protocol

Built-in presets include Zhipu BigModel, OpenAI, Anthropic Claude, Google Gemini, DeepSeek, Moonshot Kimi, Alibaba Qwen, Volcano Doubao, SiliconFlow, OpenRouter, Ollama, LM Studio and **Custom**. Preset model IDs are suggestions only; every model field is free text.

### Setup

1. **Settings → AI config → Provider**, pick a preset or Custom
2. Enter the **API key** (local services may leave it empty)
3. Enter the **Base URL** (usually up to `/v1` or `/v1beta`; a full `.../chat/completions` or `.../messages` also works)
4. Enter a **text model** (required) and a **vision model** (optional; leave empty for text-only)
5. Optionally open **Advanced: extra headers** and enter a JSON object (OpenRouter attribution, Azure `api-key`, etc.)
6. **Save**, then **Test connection** (sends "please reply connected")

### Protocols

- **OpenAI-compatible**: `POST {Base URL}/chat/completions`, `Authorization: Bearer <key>`, supports `image_url` and `tools`
- **Anthropic**: `POST {Base URL}/messages`, `x-api-key` + `anthropic-version: 2023-06-01`, system prompt is sent separately, images are converted to base64, and `tool_use` / `tool_result` are supported
- o-series / gpt-5 models do not receive `temperature`
- The AI assistant needs a model that supports function calling; image parsing needs a vision model
- Cleartext HTTP is allowed only for `localhost` / `127.0.0.1` / `10.0.2.2` (emulator); a LAN IP from a real phone needs HTTPS or a network-security-config change

### Keys and privacy

- **Each provider's key is stored separately on-device** in `localStorage` (`settings.ai.providers`); switching providers does not lose it, and "Clear all data" removes it
- Requests go **directly to the provider you select**; there is no server operated by this project
- Text, images and extracted file text are sent to that provider. If you prefer not to use AI, the timetable and todo features work without it
- An old Zhipu config (`settings.apiKey` / `textModel` / `visionModel`) is migrated to the Zhipu preset on first launch

## Privacy

- No backend, no telemetry; todos, timetable, chat history and per-provider API keys live on-device
- **Course sync is read-only**: GET requests only, zero writes; you type your credentials yourself in the in-app login WebView and the app **never reads or stores your username or password**.
- **Session cookies on-device only**: to avoid repeated logins, session cookies are backed up in app-private `MODE_PRIVATE` storage (never uploaded, never written to cloud `.md` files or logs) and are permanently deleted when you tap **Clear local course data** or **Clear all data**. Server-side session expiry still applies.
- **One-tap cleanup** for completed items, plus "Clear all data"

## Download & build

- Grab the latest APK from [Releases](https://github.com/juju080112/schedule-assistant/releases) — requires **Android 6.0 (API 23)+**
- On Chinese OEM ROMs, please whitelist the app for background running via **Settings → User guide**, otherwise reminders may be killed

```bash
npm install
npx cap sync android
cd android && ./gradlew assembleRelease   # Windows: gradlew.bat assembleRelease
```

Output: `android/app/build/outputs/apk/release/app-release.apk`. The repo ships **no signing key**; without one the release build falls back to debug signing. Copy `android/keystore.properties.example` to `android/keystore.properties` to use your own.

A GitHub Actions workflow ([`.github/workflows/build-apk.yml`](.github/workflows/build-apk.yml)) builds the APK on every push to `main` and attaches it to a Release when a `v*` tag is pushed (if no signing secrets are configured, the artifact is named `-debug-signed` and is **not** attached to the Release).

### Logic self-test (no device needed)
The repo ships five Node test suites run by `npm test`:

- `tools/course-logic-test.js` stubs the DOM/plugins and loads the **real** `www/js/course.js`, asserting 62 cases around the timetable and academic-calendar logic.
- `tools/ai-provider-test.js` checks provider presets, migration and OpenAI / Anthropic protocol handling.
- `tools/todo-utils-test.js` checks schedule deduplication, overdue detection and date parsing.
- `tools/cloud-md-test.js` checks the three-section daily Markdown layout, descending sections and auto-upload triggers.
- `tools/course-ustc-script-test.js` tests the injected registrar script in a virtual DOM: landing vs `/info/{id}` URLs, non-numeric `.item` skipping, stale-result retry safety and no fetching on SSO login pages.

Run `npm ci` and `npm test` for all five logic suites. CI runs them before `cap sync`. Run `npm run test:ui` for the optional touch and layout checks. They run in an isolated browser context with mock data and external requests blocked. Use `CHROME_PATH` to specify a local Chrome, Chromium or Edge executable if necessary.

## Adapting to another university

Course sync currently targets the USTC registrar (`jw.ustc.edu.cn`). **It is NOT just two places.** Hardcoded USTC hosts and calendar rules live in the login window's injection gate, cookie persistence, the injected script itself, and the bundled term calendar — miss one and you get "script never injected", "fetch never starts", "session lost on background sync", or "your courses cancelled on USTC holidays".

### What you can reuse as-is
- **Login**: the built-in `CourseLoginActivity` WebView — the user types their own credentials and passes CAPTCHA / SMS checks themselves. Code never reads passwords.
- **Fetch & return**: inject `course-ustc.js` on the university's domain, make read-only same-origin `GET` requests (`credentials: 'include'`) to a JSON endpoint (or parse an HTML timetable), and return via the existing `send(report)` helper. `processReport` reconciliation, native alarms and all non-course features work unchanged.

### All 9 USTC-specific places to change (verified against `main` / `v1.10.2`)

1. `CourseLoginActivity.java` → `DEFAULT_URL` (~L65): initial course-table landing URL → your school's course-table URL.
2. `CourseLoginActivity.java` → `onJw` in `onPageFinished` (`host.indexOf("jw.ustc.edu.cn")`, ~L264): **whether `course-ustc.js` gets injected at all** → exact host match for your registrar (don't broadly match `edu.cn`, which would inject on SSO pages).
3. `CourseLoginActivity.java` → `onSchedule` & `startGrab` host conditions (`jw.ustc.edu.cn`, `id.ustc.edu.cn`, `passport.ustc.edu.cn`, ~L267–274, L331–335): schedule-page status check and domains skipped by the DOM fallback → your course-table URL/title hints and your SSO host(s) (prefer grouping them into class constants).
4. `CourseSessionCookies.java` → `ORIGINS` (~L32): domains whose session cookies are backed up/restored in private local storage for password-free sync → your registrar + SSO domain(s) (plus SSO bounce hosts if needed).
5. `android/app/src/main/assets/course-ustc.js` → `elementsReady()` gates (`host.indexOf('jw.ustc.edu.cn')` and `pathname.indexOf('course-table')`): the injected script's own readiness gate → your registrar host and course-table path patterns.
6. `course-ustc.js` → `extractSemesterId` / `extractStudentTableId` / `attempt` request URL and parser: semester/table ID extraction and `/semester/{semId}/print-data/{id}` fetch → your school's API params & JSON (or DOM) parser. Keep the `pollTimer` cleanup, `__aitodoUstcReset` (clears timer and stale `__aitodoLastResult`), `stopPoll` and `send` structure; only report `ok: true` with non-empty `courses`.
7. `www/js/course.js` → `DEFAULT_TERM` (`label` / `week1Sunday` / `totalWeeks` / `overrides` / `holidays`, ~L18–38): USTC 2026 autumn calendar. **`getTerm()` force-merges `DEFAULT_TERM.overrides` over saved overrides and unions `holidays` into saved holidays**, so you **must clear or replace USTC's overrides & holidays** (use `overrides: {}`, `holidays: []` if you have no school calendar data yet), otherwise courses get cancelled on USTC holidays/make-up days.
8. `www/js/course.js` → `weekNoOf` anchor `week1Sunday` + `SLOT_START` / `SLOT_MINUTES` (~L40–45): read `weekNoOf()` and `parseKey()` source first and compute the correct anchor value mathematically (don't guess by the name "week1Sunday" — the code counts weeks from Sunday); replace `SLOT_START` with your period start times and `SLOT_MINUTES` with minutes per period (check end-time rendering if afternoon/evening gaps differ).
9. `tools/course-logic-test.js` & `tools/course-ustc-script-test.js` fixtures: currently assert USTC-specific dates (`2026-08-30` anchor, `2026-09-20` override, `2026-09-25` holiday) and USTC URLs → update fixtures to your school samples, then run `npm test`; **never delete assertions just to make tests pass**.

### Output contract for `courses` (strict)
`send(report)` JSON: `{ ok: true, strategy: "school-api", courses: [...], term: { week1Sunday: "YYYY-MM-DD" } | null, debug: { steps: [...] } }`.

- `weekday`: **integer `1` = Monday … `6` = Saturday, `7` = Sunday** (`isoWeekday` convention). If your API uses Sunday=0 or Sunday=1, convert it in the script first.
- `startSlot` / `endSlot`: integers with **`1 <= startSlot <= 14`** and `endSlot >= startSlot` (`0` or >14 are dropped by `normalizeCourse`). For activities with no slot number but exact times, set `customTime: "HH:mm-HH:mm"` and a sensible bucket `startSlot`.
- `weeks`: **expanded integer array** of teaching weeks (1–30, sorted, unique) — odd/even weeks and ranges must be expanded, not left as start/end numbers.
- Only `ok: true` with non-empty `courses` completes and closes the login window; `ok: false` shows the reason in the window footer and keeps it open for retry.

### Build signature & acceptance checklist
- **Signature mismatch**: self-built APKs do not share the GitHub Release signature — don't install the official release over/under a self-built build expecting in-place overwrite. Install your self-built APK directly (back up data and confirm with the user before uninstalling an existing official copy).
- **Done means verified**:
  1. Updated `npm test` suites pass (plus a script unit test for your page/JSON fixture covering weekday mapping and week expansion).
  2. Real login on emulator or device: after reaching the course page, it fetches and returns automatically without extra taps.
  3. Spot-check at least 3 courses (including odd/even-week ones) for weekday, slot/time, room, teacher and weeks against the school's official page.
  4. After **force-stopping the app**, sync again without re-entering a password (automatic SSO ticket redirects are fine).
  5. Two consecutive syncs succeed without duplicate sessions or hanging on "syncing".

## License

[MIT](LICENSE)
