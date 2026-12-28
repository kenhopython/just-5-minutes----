# 就 5 分钟 · v2

原生微信小程序，用一个具体的动作开始学习。可以离线记录事项、日程和计时，浏览澳门自修地图。腾讯街道图和外部服务需要联网。

## 本地运行

在微信开发者工具里选择「导入」，选中含有 `project.config.json`、`app.json` 的项目目录。沿用已有的 AppID，用具备项目权限的账号打开并编译。无需安装 npm 包。使用普通编译模式查看冷启动页。

第一次使用时可以输入事项名称，或点右上角 × 进入日程。如果只想看示例，在**没有个人记录的测试环境**中，进入「我 → 演示与清空 → 演示数据」。演示和清空都会在确认后替换当前数据，已配置同步的设备也会写入云端。

## 使用路径

- **日程**固定显示月历。点日期可查看当天日程，浅灰色事项仅作提醒。通过底栏切换到「清单」管理事项。日程页顶部最多两条今天或明天的测验、作业提醒，可关闭。「我 → 通知提醒」只控制小程序内提示，没有发送微信订阅消息。
- **清单**只列出事项，按标签分组，支持多选标签和状态筛选。没有指定日期的事项按创建日显示。圆圈切换完成状态，点标题打开详情。点右下角 ＋ 新增。
- **事项**可以不设步骤，也可以自己写 1–5 步，调整顺序或勾选。手写部分步骤后，点「AI 建议」补空白，已全部填写时会先确认是否替换。可直接选日期，点「更多」填启动句、关联日程。计时从 0 正向累计，满 5 分钟可继续。返回后再打开同一事项可续计，「收工」保存本次专注和留言。
- **自修室**收录 19 个自修地点。首次进入该页时申请定位，授权后按直线距离排序。在「全部」下可分别跳到最近的自修室、图书馆和咖啡厅。支持区域和类别筛选。未授权时也能点地图空白处选起点。「复位」清除起点和筛选。选择时间和地点后点「下一步」，可修改预填的日程。开放时间按澳门当地时间推算。
- 内置澳门示意图支持拖动、双指缩放及 ＋、− 按钮，最高 18 级。第 13 级起自动显示商户，点标签查看全名。商户来自下方 Geofabrik 澳门数据，保存在 `pages/study-room/merchants.js`，按 ODbL 1.0 提供。商户仅作定位参考，可能有遗漏或变动。腾讯街道图最高设置为 20 级，地标由腾讯提供。底图空白时可点「切回离线图」。
- **我**可编辑昵称头像、管理标签和联系人、查看分析和学习小贴士。复习时段按已设时间的复习、自修日程统计。标签占比按标签使用次数统计，多标签记录可出现在多个分组。
- **关联与分享**点「标签」或「关联的人」多选。从编辑页进入管理页后新建标签或联系人，保存后会自动选中并返回。在「更多」里可以一对一关联事项和日程，两边分别勾选。取消关联或删除其中一项会保留另一项。联系人为自建记录，预留 `openid`。分享给朋友会打开一份可另存的草稿，仅带标题与日期时间，不带内部 ID、地点、联系人、步骤或备注。

## 数据与配置

点「导航」时，手机直接打开微信内置地图。电脑和开发者工具优先展示目的地面板，可用手机相机扫码，或复制地址、路线链接。微信地图空白时返回该面板即可选择其他方式。扫码或将链接粘贴到浏览器后，由 Google 地图规划路线。链接只含目的地，不含定位或手动起点。如需更改出发地，请在地图中选择。

微信地图使用 `utils/studyPlaces.js` 中的 GCJ-02 坐标。外部路线使用同一地点的原始 WGS84 坐标。更改地点位置时，同步更新 `pages/study-room/destination.js` 以及 `assets/study/routes/<地点编号>.png`，二维码内容与该地点的路线链接相同。

定位使用 `wx.getLocation`（GCJ-02）。请在小程序后台核对接口权限和《用户隐私保护指引》中的位置用途，并用真机测试授权、拒绝和重试。起点只保存在页面内存中，距离在本机计算，不写入日程或 Firebase。不会后台持续定位。

`utils/storage.js` 统一读写本地 `just5_*`。独立集合为 `tasks`、`schedules`、`tags`、`contacts`、`places`、`settings`、`stats`、`profile`。首次打开由 `utils/schema.js` 迁移旧分类和日程标签，包括自定义分类、旧自修时间和地点。版本号存放在 `settings.schemaVersion`。保留原 ID、完成状态、卡点和专注记录。删除标签或联系人仅清除相关引用。

**Firebase 和 AI 均默认关闭，用户配置留空。** 生产环境请通过受控服务提供凭证，配置用户认证、数据库访问权限及微信 request 合法域名，避免把长期密钥打包到小程序。

- `utils/firebase.js` 的 `FIREBASE_CONFIG` 预留 `databaseURL` 与 `authToken`。启用后以设备标识访问 `/users/{uid}`。本机先写，再按节点排队推送。冷启动和「我 → 手动同步」时先拉取，待上传的本地节点优先，失败项留待重试。同步按整个集合覆盖，同一设备标识不提供多人并发合并。空集合用 `{emptyList: true}` 表示。
- `utils/breakdown.js` 的 `AI_CONFIG` 控制拆步和分析。启用后 `endpoint` 接收 POST 的 `task` 和 `instruction`，返回 `{steps: string[]}`。未配置或请求失败时使用本地模板。
- `analysisEndpoint` 接收汇总数据，返回 `{lines: string[], advice: string}`，结论 3–4 条，每项最多 40 字。未配置、不可用或返回格式不合要求时标记「本地分析」。`tipsEndpoint` 可选，GET 返回 `[{title, text}]`，默认使用静态小贴士。

## 验证

在项目目录使用 Node.js 18 或更新版本运行 `node tests/run.cjs`。测试使用内存数据和模拟网络，不修改真实用户数据。覆盖迁移、多标签、双向关联、清单和日历、提醒、分享字段、续计、自修场地、分析回退、模拟同步、页面事件和底栏图标。另可把微信 wcc 编译出的 JavaScript 文件路径作为首个参数，检查各页模板渲染。测试文件不参与小程序打包。

## 场地资料

内置图 `assets/study/macau.png` 和近景分块 `assets/study/detail/` 依据下方 OpenStreetMap 澳门道路、水域、用地和岛屿数据绘制，海岸线经过简化，仅显示澳门区域，用于查看地点分布。要查看街道名称和导航，请切换腾讯街道图或点「导航」。

核对日期为 2026-12-26。地点为近似位置，部分取建筑中心。安静程度会受时段和客流影响。

- [澳门公共图书馆分馆](https://www.library.gov.mo/zh-hant/branch-libraries/public-library/macao)及[开放时间与假期](https://www.library.gov.mo/zh-hant/service-guide/opening-hours)。已录入 2026 和 2027 年假期，此后需更新 studyPlanner.js，临时闭馆以公告为准。
- [教青局场地资料](https://portal.dsedj.gov.mo/webdsejspace/addon/upload/Upload_viewfile_page.jsp?id=698508)及[FreeWiFi.MO 场地地图](https://www.freewifi.mo/cn/search/1121/map)。
- [CUPPACOFFEE 店铺资料](https://www.macaubakery.com/pages/our-stores)、[氹仔店到访评价](https://wanderlog.com/place/details/3256360/cuppacoffee-taipa)、[木土咖啡地址](https://wanderlog.com/place/details/9185913/motal-coffee)与[自习体验](https://hk.trip.com/moments/detail/macau-39-132969524/)。
- 地点坐标含 [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright)，经 [Geofabrik 澳门区域数据](https://download.geofabrik.de/asia/china/macau/)核对，转换为微信地图坐标。相关地理数据按 [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) 提供。
