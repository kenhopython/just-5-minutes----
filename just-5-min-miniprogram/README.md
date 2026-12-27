# 「就5分钟」反拖延微信小程序

> **别的工具帮你管理时间，我们帮你度过“开始”那一刻。**

原生微信小程序工程，适配 **微信开发者工具（WeChat DevTools）**，支持 **本地优先 + Firebase Realtime Database 云端同步**。

## 目录结构

```text
just-5-min-miniprogram/
├── app.js                    # 小程序入口（初始化存储 + Firebase 启动同步）
├── app.json                  # 4 个底部入口（开始 / 计划 / 自修室 / 我的节奏）
├── app.wxss                  # 全局暖色极简样式
├── project.config.json       # 微信开发者工具工程配置
├── assets/icons/             # 底部导航图标
├── assets/study/             # 自修地图标记
├── utils/
│   ├── firebase.js           # Firebase Realtime Database REST API 同步模块
│   ├── breakdown.js          # 自动拆步引擎（规则模板兜底 + 预留 AI 接口）
│   ├── studyPlaces.js        # 澳门自修地点与 GCJ-02 坐标
│   ├── studyPlanner.js       # 澳门时区、开放时段、距离及自修建议
│   ├── studyStart.js         # 从日程及自修室启动同一计时任务
│   └── storage.js            # 日程、三态任务、提醒识别、标签分析与卡点画像数据层
└── pages/
    ├── index/                # 开始页：临近测验/作业「先5分钟练习」提醒 + 单一提问 + 拆步
    ├── schedule/             # 计划内日程组件，月历、周历和当日事项
    ├── study/                # 微信原生地图、地点筛选及自修建议
    ├── tasks/                # 清单页：三态制（待开始→已开始→已完成）+ if-then 启动句
    ├── timer/                # 5分钟页：极简圆环正向计时 +「我还在做」+ 卡点归档
    └── profile/              # 画像页：四类卡点分布 + 日程标签/紧急度分析 + 同步管理
```

## 运行和体验

在微信开发者工具导入含 project.config.json 的项目根目录。无需安装 npm 依赖。

1. 点「开始」的快捷词或输入任务，确认第一步，按一次开始正向计时。返回后可以从原任务续做。
2. 「计划」默认显示月历，点月份切换周历，点日期查看当天任务。清单中的「查看步骤」可展开启动句和其他步骤。
3. 点「收工」记录卡点。「我的节奏」展示建议及统计；点「日程分析与设置」可管理演示数据。清空操作会移除记录。
4. 在「自修室」选择地区和类型，点数字气泡放大，点图钉或列表切换地点，点「导航」打开微信位置页。双指或加减按钮缩放。点地图空白处设置出发点，按直线距离排序。出发点只保留在当前页面内存，不申请设备定位。

## 自修安排

底图使用[微信原生 map](https://developers.weixin.qq.com/miniprogram/dev/component/map.html)，需要联网。地点、日程及建议逻辑在本地，无需 AI、地图 WebService 密钥或 Firebase。场地没有接入实时座位或预约服务。

系统按澳门时间优先显示已加入的下一场自修。新建议在未来 8 个自然日中查找，至少留 15 分钟准备，最晚 22:30 结束。优先选择时段明确的地点，按较早时段和起点距离排序。只避开已有起止时间的自修，普通的全天任务不代表占用一整天。路线、跨海交通和上课时间请自行核对。

主题按日期、紧急度从未完成的测验、作业、复习及比赛中选择，其次为清单任务。可修改主题和时长，加入日程，或先做 5 分钟。自修室及木土咖啡未核实当前营业时间，只显示待确认草案。新增地点时沿用已有地点编号，避免旧日程对应错误。

## 场地资料

核对日期为 2026-12-26。地点为近似位置，部分取建筑中心。安静程度会受时段和客流影响。

- [澳门公共图书馆分馆](https://www.library.gov.mo/zh-hant/branch-libraries/public-library/macao)及[开放时间与假期](https://www.library.gov.mo/zh-hant/service-guide/opening-hours)。已录入 2026 和 2027 年假期，此后需更新 studyPlanner.js，临时闭馆以公告为准。
- [教青局场地资料](https://portal.dsedj.gov.mo/webdsejspace/addon/upload/Upload_viewfile_page.jsp?id=698508)及[FreeWiFi.MO 场地地图](https://www.freewifi.mo/cn/search/1121/map)。
- [CUPPACOFFEE 店铺资料](https://www.macaubakery.com/pages/our-stores)、[氹仔店到访评价](https://wanderlog.com/place/details/3256360/cuppacoffee-taipa)、[木土咖啡地址](https://wanderlog.com/place/details/9185913/motal-coffee)与[自习体验](https://hk.trip.com/moments/detail/macau-39-132969524/)。
- 地点坐标含 [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright)，经 [Geofabrik 澳门区域数据](https://download.geofabrik.de/asia/china/macau/)核对，转换为微信地图坐标。相关地理数据按 [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) 提供。

## 本机模式

Firebase 默认关闭。utils/firebase.js 的 databaseURL 和 authToken 均为空，未配置时不显示同步入口。以后接入前须另行配置身份验证、数据库访问规则和微信请求域名。请勿在客户端写入长期密钥。自动拆步默认使用本地模板。
