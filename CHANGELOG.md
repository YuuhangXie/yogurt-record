# 更新记录

[项目首页](README.md) · [最新正式版](https://github.com/YuuhangXie/yogurt-record/releases/latest) · [完整发布历史与测试版](https://github.com/YuuhangXie/yogurt-record/releases)

这里记录 0.4 系列正式版中影响使用和升级的变化。日期按 GitHub 发布时间的 UTC 日期记录。安装包、校验文件和签名信息见各版本页面。

## [0.4.4](https://github.com/YuuhangXie/yogurt-record/releases/tag/v0.4.4) · 2027-01-01

- **长会议**。配置了外部长文件模型且本机语音模型可用时，导入过程中可先读本地预览，不额外请求一次云端转写。
- **视频回放**。支持导入单条 AAC 音轨的非分片 MP4 后查看视频和字幕。旧会议可[关联匹配的原视频](docs/meetings.md#视频回放)。
- **校对**。中文阅读和字幕支持精简口头语，编辑时保留原文。
- **摘要**。支持逐步显示正文和分段进度，兼容普通 JSON 返回。重新生成失败时保留旧摘要。

## [0.4.3](https://github.com/YuuhangXie/yogurt-record/releases/tag/v0.4.3) · 2027-01-01

- macOS 应用和 DMG 使用 Developer ID Application 签名，通过 Apple 公证并附带票据。安装包验证增加团队、票据和 Gatekeeper 检查。
- 从旧签名版本升级后，系统可能再次询问麦克风或录屏权限。[权限说明](docs/getting-started.md#macos)

## [0.4.2](https://github.com/YuuhangXie/yogurt-record/releases/tag/v0.4.2) · 2026-12-31

- 修复 DeepSeek 思考模式造成摘要为空或被截断的问题，改进中文长稿分段。可从原会议重新生成，无需再次转写。
- 推理耗尽输出额度时，可增加预算并重试当前步骤一次。服务商可能分别计费。

## [0.4.1](https://github.com/YuuhangXie/yogurt-record/releases/tag/v0.4.1) · 2026-12-30

- 同一版本提供 Windows x64、macOS Apple 芯片和 Linux x86_64 安装包，统一发布时的文件与更新清单检查。
- 改进 Windows 会议录制时间轴检查，覆盖暂停、麦克风静音和最后一段录音。

## [0.4.0](https://github.com/YuuhangXie/yogurt-record/releases/tag/v0.4.0) · 2026-12-30

- 此次正式版只发布 Windows x64。提供录前试音、入会提醒、说话人重新分组、MP4 导出、Word 文档和字幕导出。
- Windows 应用内更新核验签名清单与下载文件。安装程序未附带 Windows 发布者签名。
