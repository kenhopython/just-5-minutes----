[README.md](https://github.com/user-attachments/files/36845023/README.md)
# 「就5分钟」反拖延微信小程序

> **别的工具帮你管理时间，我们帮你度过“开始”那一刻。**

原生微信小程序工程，适配 **微信开发者工具（WeChat DevTools）**，支持 **本地优先 + Firebase Realtime Database 云端同步**。

## 目录结构

```text
just-5-min-miniprogram/
├── app.js                    # 小程序入口（初始化存储 + Firebase 启动同步）
├── app.json                  # 5 页底部导航配置（开始 / 日程 / 清单 / 5分钟 / 画像）
├── app.wxss                  # 全局暖色极简样式
├── project.config.json       # 微信开发者工具工程配置
├── assets/icons/             # 底部 5 个导航图标（共 10 张 81x81 PNG）
├── utils/
│   ├── firebase.js           # Firebase Realtime Database REST API 同步模块
│   ├── breakdown.js          # 自动拆步引擎（规则模板兜底 + 预留 AI 接口）
│   └── storage.js            # 日程、三态任务、提醒识别、标签分析与卡点画像数据层
└── pages/
    ├── index/                # 开始页：临近测验/作业「先5分钟练习」提醒 + 单一提问 + 拆步
    ├── schedule/             # 日程页：月历网格 + 彩色标签条 + 紧急度选择 + 悬浮添加
    ├── tasks/                # 清单页：三态制（待开始→已开始→已完成）+ if-then 启动句
    ├── timer/                # 5分钟页：极简圆环正向计时 +「我还在做」+ 卡点归档
    └── profile/              # 画像页：四类卡点分布 + 日程标签/紧急度分析 + 同步管理
```

## 接入 Firebase 步骤

1. 前往 [Firebase 控制台](https://console.firebase.google.com/) 创建项目，并启用 **Realtime Database**。
2. 打开 `utils/firebase.js`，修改 `FIREBASE_CONFIG`：
   ```js
   const FIREBASE_CONFIG = {
     enabled: true,
     databaseURL: 'https://你的项目ID-default-rtdb.firebaseio.com',
     authToken: '' // 若开启鉴权规则，填入对应的 token
   };
   ```
3. **开发调试**：在微信开发者工具右上角 **详情 → 本地设置** 中勾选 **「不校验合法域名、web-view（业务域名）、TLS 版本以及 HTTPS 证书」** 即可直接读写 Firebase。
4. **正式发布**：在微信公众平台 **开发管理 → 服务器域名 → request合法域名** 中加入你的 Firebase 数据库域名（如 `https://你的项目ID-default-rtdb.firebaseio.com`）。

## 体验完整流程

1. 打开微信开发者工具 → **导入项目** → 选择 `just-5-min-miniprogram`。
2. 可先到 **「画像」** 页底部点击 **「演示数据」**，自动填充本月日程（含今天/明天的测验与作业）、任务清单与画像数据。
3. 切回 **「开始」** 页即可看到自动识别出的临近测验/作业提醒，点击 **「先5分钟练习」** 直接进入极简 5 分钟陪跑。
