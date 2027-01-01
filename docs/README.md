# Yogurt Record 使用指南

[项目首页](../README.md) · [English guide](guide.en.md) · [下载正式版](https://github.com/YuuhangXie/yogurt-record/releases/latest) · [版本变化](../CHANGELOG.md)

第一次使用，建议选一段可以公开的音频，先走通录制、校对和导出。已有会议文件可以直接从[导入录音或录屏](meetings.md#导入录音或录屏)开始。

## 按任务找答案

| 现在要做什么 | 对应说明 |
| --- | --- |
| 安装和首次设置 | [Windows](windows-zh-CN.md) · [macOS](getting-started.md#macos) · [Linux](getting-started.md#linux) |
| 只录会议声音、试录、入会提醒 | [Windows 录音检查](windows-zh-CN.md#只听会时怎么选) · [录制前的选择](meetings.md#开始录制) |
| 看长录屏的转写进度、关联旧视频 | [导入和回放](meetings.md#导入录音或录屏) |
| 改一个错字、合并重复分组、试听一句话 | [逐字稿和说话人](meetings.md#校对文字和说话人) |
| 生成摘要、按人和日期提问、导出文档与字幕 | [从原话到纪要](meetings.md#摘要与提问) |
| 整理文件夹、导入 Granola、自动保存 Markdown | [整理和迁移会议](meetings.md#整理和迁移会议) |
| 配置中文转写、实时预览、外部 API | [模型与联网](models.md) · [下载来源](models.md#模型下载慢) |
| 换电脑、管理本地录音、了解数据去向 | [隐私与备份](privacy.md) · [更新和卸载](getting-started.md#更新应用) |
| 排查无声、无法转写、摘要一直等待等问题 | [故障排查](troubleshooting.md) · [提交反馈](../CONTRIBUTING.md#report-a-problem) |

## 面向开发者

| 目标 | 入口 |
| --- | --- |
| 运行源码和测试 | [构建指南](building.md) · [代码导览](architecture.md) · [贡献指南](../CONTRIBUTING.md) |
| 接入其他应用 | [MCP](../integrations/mcp/README.md) · [Hermes](../integrations/hermes/README.md) · [Raycast](../integrations/raycast/README.md) |
| 维护发布、更新源和签名 | [发布手册](releases.md) · [文档检查](check-links.mjs) · [安全反馈](../SECURITY.md) |
| 了解许可和样本来源 | [MIT](../LICENSE) · [第三方声明](../THIRD_PARTY_NOTICES.md) · [测试音频](../app/e2e/fixtures/README.md) |
| 查看保留的移动端源码 | [iOS 开发说明](../ios/README.md)。桌面版没有手机配对入口。 |

文档跟随主分支。使用旧版本时，在[对应版本页面](https://github.com/YuuhangXie/yogurt-record/releases)选择标签，查看当时的源码和文档。
