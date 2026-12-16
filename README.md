# 自习计划本 · Web 版

学习计划 + 自习打卡：记任务、专注计时、按天/按周/按科目统计，并给出智能建议。纯前端单页应用，数据保存在本机浏览器（localStorage），不需要服务器与注册。

## 在线访问（已部署）

- GitHub Pages：https://q334-mac.github.io/study-plan-web/
- 源码仓库：https://github.com/q334-mac/study-plan-web

## 怎么跑

- 方式一：双击 `index.html`，用 Edge / Chrome / Safari 打开。
- 方式二：在本目录起一个静态服务，例如 `python -m http.server 8794`，然后访问 `http://127.0.0.1:8794/`。
- 不需要安装任何依赖。

## 功能

- **任务**：添加学习任务（标题必填，科目、截止日期、预计时长、优先级可选），筛选全部 / 未完成 / 已完成，标记完成或撤销、删除、去专注。
- **专注**：25 / 45 / 60 分钟预设或 1—180 分钟自定义，关联任务或自由自习；暂停、继续、提前结束或倒计时结束自动打卡；今日打卡记录可删除。
- **补录**：手动补记一次自习（1—300 分钟、日期、可选关联任务与备注）。
- **统计**：今日 / 本周 / 累计专注分钟、连续打卡天数、打卡天数、任务完成率；近 7 天柱状图、近 7 天科目分布、一周明细。
- **智能建议**：默认本地规则（不联网）；在「智能设置」里填兼容 OpenAI 接口的地址、模型与 API Key 后改为调用大模型，失败自动退回本地。

## 目录

```
study-plan-web/
├─ index.html            页面骨架
├─ css/style.css         样式
├─ js/model.js           数据规则（校验、统计、本地建议）
├─ js/store.js           localStorage 读写
├─ js/ai.js              智能建议（本地规则 + 可选大模型）
├─ js/app.js             hash 路由、视图渲染、专注计时
├─ tests/qa.mjs          自动化测试（Node + playwright-core + 系统 Edge）
├─ tests/docshots.mjs    文档用截图脚本
├─ tests/qa-result.txt   最近一次测试日志
└─ screenshots/          自动化过程截图（doc/ 为文档用图）
```

## 测试

```
node tests\qa.mjs
node tests\docshots.mjs
```

`tests/qa.mjs` 会起本地静态服务、跑 23 条断言并读写 localStorage 验证持久化，结果写入 `tests/qa-result.txt`。

## 数据

- `study.tasks.v1`：任务数组。
- `study.sessions.v1`：打卡记录数组（存秒数，展示与汇总按每条记录先换算分钟再相加）。
- `study.ai.v1`：可选的大模型设置（地址、模型、Key）。
