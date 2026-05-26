# 智能计划本

基于 uni-app (Vue 3) 的跨平台每日任务计划器，支持智能排程与蓝牙外设连接。

## 功能

- **任务创建**：任务名称、时长（分钟）、优先级（1-10 滑块）
- **智能排程**：按优先级自动排入每日时间表，支持多日溢出、自定义时间窗口和任务间隔
- **任务管理**：勾选完成（划线）、删除、统计（总数/已完成/待完成）
- **每日语录**：随机推送励志语录，不重复
- **设置页**：规划天数、每日工作时段、任务间隔，实时预览容量
- **蓝牙连接**：BLE 设备扫描、连接/断开、服务/特征值读写通知（原生 Android/iOS）
- **本地持久化**：uni.setStorageSync 本地存储，无需后端

## 技术栈

| 层 | 技术 |
|----|------|
| 框架 | uni-app (DCloud) |
| 前端 | Vue 3 + Vite |
| 蓝牙 | sand-plugin-bluetooth |
| 存储 | uni.storage (localStorage) |
| 平台 | Android / iOS / H5 / 小程序 |

## 项目结构

```
├── App.vue             # 应用入口
├── main.js             # 启动逻辑
├── manifest.json       # 跨平台配置
├── pages.json          # 页面路由
├── pages/
│   └── tabbar/
│       ├── index.vue   # 主计划页（任务列表 + 排程 + 语录 + 统计）
│       ├── input.vue   # 新建任务
│       ├── base.vue    # 设置
│       └── bluetooth.vue # BLE 蓝牙
├── static/             # 静态资源
├── package.json
└── vite.config.js
```

## 运行

```bash
npm install
npx uni-app dev        # H5 开发
# 或通过 HBuilderX 运行至 Android/iOS
```

## 打包

```bash
npx uni-app build       # 生产构建
# .apk 需通过 HBuilderX 云打包
```
