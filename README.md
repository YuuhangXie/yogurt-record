# Yogurt Record

**在电脑上录制会议、校对每个人的发言，再从原话里找回决定和待办。**

简体中文 · [English](README.en.md)　|　[使用指南](docs/README.md) · [更新记录](CHANGELOG.md) · [参与贡献](CONTRIBUTING.md)

[![CI](https://github.com/YuuhangXie/yogurt-record/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/YuuhangXie/yogurt-record/actions/workflows/ci.yml) [![Release](https://github.com/YuuhangXie/yogurt-record/actions/workflows/release.yml/badge.svg)](https://github.com/YuuhangXie/yogurt-record/actions/workflows/release.yml)

Yogurt Record 直接录制电脑播放的声音和你选择的麦克风，无需注册，也没有机器人加入会议。已有录音或录屏可以直接导入。**转写、摘要、提问默认在本机运行**，也可以只把其中一项切换到自己的 API。

[下载 Windows 版](https://github.com/YuuhangXie/yogurt-record/releases/latest/download/Yogurt-windows-x64.exe)　·　[下载 macOS 版](https://github.com/YuuhangXie/yogurt-record/releases/latest/download/Yogurt-mac-arm64.dmg)　·　[下载 Linux 版](https://github.com/YuuhangXie/yogurt-record/releases/latest/download/Yogurt-linux-x86_64.AppImage)

![Yogurt Record 示例会议。左侧按文件夹归档，中间列出关键决定和待办，右侧追问试骑前还有哪些准备工作。](docs/assets/summary-zh-CN.png)

*图中是虚构的「城市骑行地图」评审。[看看这场会议的逐字稿和校对步骤](docs/meetings.md#校对文字和说话人)。*

## 选择安装包

| 系统 | 正式版 | 安装前须知 |
| --- | --- | --- |
| Windows 10 版本 2004 及以上，x64 | [EXE](https://github.com/YuuhangXie/yogurt-record/releases/latest/download/Yogurt-windows-x64.exe) | 当前安装包没有 Windows 发布者签名。[核对文件与试录](docs/windows-zh-CN.md) |
| macOS 14.4 及以上，Apple 芯片 | [DMG](https://github.com/YuuhangXie/yogurt-record/releases/latest/download/Yogurt-mac-arm64.dmg) | 拖入「应用程序」，再[配置录音权限](docs/getting-started.md#macos)。 |
| Linux x86_64，Ubuntu 22.04 及以上或兼容系统 | [AppImage](https://github.com/YuuhangXie/yogurt-record/releases/latest/download/Yogurt-linux-x86_64.AppImage) | 需要 PulseAudio 或兼容的 PipeWire。[设置执行权限](docs/getting-started.md#linux) |

至少需要 8 GB 内存。首次使用本地模型需要联网下载，大小取决于硬件和模型。请为录音、视频副本和模型预留空间。

[最新正式版与校验文件](https://github.com/YuuhangXie/yogurt-record/releases/latest) · [全部版本与测试版](https://github.com/YuuhangXie/yogurt-record/releases) · [更新和备份](docs/getting-started.md#更新应用)

## 先试一场会议

1. **选声音。** 告知参会者并取得所需同意。只听会时，关闭 Yogurt Record 的「录制麦克风」。会议软件里的静音开关只管会议软件。
2. **录制或导入。** 点「录音」，或在 Windows 和 macOS 上从旁边的菜单选择「录制屏幕或窗口」。已有文件就选「上传文件」，支持 MP3、M4A、WAV 和[符合条件的 MP4](docs/meetings.md#导入录音或录屏)。
3. **核对谁说了什么。** 本地声音分组可在「设置 → 测试版功能 → 区分发言人」开启。在「文字记录 → 编辑逐字稿」里点时间听单句。点说话人可以只改这一段、给整组改名，或把重复的组并到同一人。
4. **整理和分享。** 在「摘要」查看决定与待办。用「提问」追问「谁负责周四前确认名单？」。核对原话后，导出 Word、Markdown、纯文本或 SRT 字幕。

## 按场景查找

| 你想做的事 | 从这里开始 |
| --- | --- |
| 腾讯会议开始时提醒我，只录会议声音 | [Windows 录前检查与入会提醒](docs/windows-zh-CN.md) |
| 处理长录屏，查看预览、视频和字幕 | [录制、回放与导出](docs/meetings.md) |
| 三个人被识别成八组，或者想去掉「嗯」「呃」 | [校对文字和说话人](docs/meetings.md#校对文字和说话人) |
| 本地转写，单独用外部模型做摘要，或配置千问实时转写 | [模型选择与配置](docs/models.md) |
| 查清哪些内容会离开电脑，换机时迁移会议 | [隐私、存储和备份](docs/privacy.md) |
| 模型下载慢、没录到声音、摘要迟迟没出字 | [故障排查](docs/troubleshooting.md) |
| 让其他 AI 应用检索会议 | [MCP 接入与权限](integrations/mcp/README.md) |

> 说话人数是分组提示。多人抢话、回声和专有名词都会影响识别结果。分享前请回听关键段落，核对人名、数字和承诺。

## 开发与反馈

- [从源码运行](docs/building.md) · [代码导览](docs/architecture.md) · [发布流程](docs/releases.md)
- [报告问题或建议功能](https://github.com/YuuhangXie/yogurt-record/issues/new/choose) · [安全问题](SECURITY.md) · [贡献指南](CONTRIBUTING.md)

Yogurt Record 基于 Frigade 的 Yogurt 开发，项目代码采用 [MIT 许可证](LICENSE)。模型和第三方组件各自保留许可，包括 Parakeet TDT 0.6B v3 (NVIDIA, CC BY 4.0)、Nemotron 3 Diarization 和 TitaNet Large (NVIDIA, CC BY 4.0)。详见[第三方声明](THIRD_PARTY_NOTICES.md)。
