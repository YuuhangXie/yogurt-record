# 安装与首次使用

[文档首页](README.md) · [Windows 专项指南](windows-zh-CN.md) · [English](guide.en.md)

从[最新正式版](https://github.com/YuuhangXie/yogurt-record/releases/latest)下载与电脑架构匹配的安装包。三个桌面版本至少需要 8 GB 内存。安装文件、后续下载的模型、导入视频的本地副本各自占用空间。第一次先用短录音确认声音来源，再录长会。

## Windows

下载 [Windows x64 安装包](https://github.com/YuuhangXie/yogurt-record/releases/latest/download/Yogurt-windows-x64.exe)。支持 Windows 10 版本 2004 及以上。安装包目前没有 Windows 发布者签名。请按 [Windows 指南](windows-zh-CN.md)核对文件、选择模型目录并试录。

## macOS

需要 Apple 芯片和 macOS 14.4 或更高版本。下载 [Apple 芯片版 DMG](https://github.com/YuuhangXie/yogurt-record/releases/latest/download/Yogurt-mac-arm64.dmg)，在下载目录运行 `shasum -a 256 Yogurt-mac-arm64.dmg`，与同一版本的 `SHA256SUMS.txt` 核对。将 Yogurt Record 拖进「应用程序」，推出磁盘映像，从「应用程序」打开。

0.4.3 和 0.4.4 的正式版经过 Apple 开发者签名和公证。其他版本请看对应发布说明。如果系统提示来源或文件异常，先停下核对文件和版本。

| 要做什么 | 需要检查的系统权限 |
| --- | --- |
| 收录自己的声音 | 「麦克风」，另需开启应用内的「录制麦克风」 |
| 录制对方声音或屏幕 | 「录屏与系统录音」中的相应权限。仅系统录音权限无法捕获画面。 |
| 根据会议窗口识别发言者或会中控件 | 「辅助功能」。支持情况取决于会议客户端提供的信息。 |
| 收到入会提示 | 「通知」以及应用中的「自动检测会议」 |
| 显示本机日程 | 「日历」。在「设置 → 连接」里选择需要显示的日历。 |

按需授权。修改权限后按系统提示重新打开应用。有多个副本时，先确认运行的是「应用程序」中的正式版。

## Linux

使用 x86_64、Ubuntu 22.04 或兼容的较新系统，准备 PulseAudio 或带 PulseAudio 兼容层的 PipeWire。下载 [AppImage](https://github.com/YuuhangXie/yogurt-record/releases/latest/download/Yogurt-linux-x86_64.AppImage)，放在有写权限的固定目录，在该目录运行下列命令。

```sh
sha256sum Yogurt-linux-x86_64.AppImage
```

结果与同版本的 `SHA256SUMS.txt` 一致后，运行应用。

```sh
chmod +x Yogurt-linux-x86_64.AppImage
./Yogurt-linux-x86_64.AppImage
```

- 如果系统提示缺少 FUSE 2，Ubuntu 22.04 可安装 `libfuse2`，24.04 可安装 `libfuse2t64`。要在 GNOME 顶栏看到托盘图标，请检查 AppIndicator 支持。
- Linux 版支持会议录音、导入文件、说话人分组和摘要。桌面录屏选择器目前限 Windows 和 macOS。
- 蓝牙耳机开启麦克风时，系统可能切换到通话音质并短暂重建设备。优先试用电脑内置麦克风配合蓝牙输出，或使用有线耳机。确认会议软件和系统正在使用预期的设备。

<details>
<summary>WirePlumber 0.5 及以上如何关闭蓝牙自动切换</summary>

这会影响当前用户的其他音频应用。先用 `wireplumber --version` 检查版本，结束通话。保留已有配置，把以下内容放入 `~/.config/wireplumber/wireplumber.conf.d/51-no-bt-autoswitch.conf`。

```text
wireplumber.settings = {
  bluetooth.autoswitch-to-headset-profile = false
}
```

执行 `systemctl --user restart wireplumber`，再重新连接耳机。要还原，撤销刚添加的配置后再次重启服务。0.4 使用另一套配置格式，请勿直接套用。

</details>

## 第一次打开

1. 在设置向导中选择语言和需要的录音权限。若出现「先进入应用，模型就绪后再转写」，可先开始录音。本地语音模型准备好后再处理，手动模式需要自己启动转写。
2. Windows 和 Linux 会测试本机转写速度。若当前设备或所选模型跟不上实时速度，可选「通话结束后」。摘要和提问需等待各自的模型就绪。
3. 可选连接日历。Windows 和 Linux 使用私有日历链接，macOS 可读取本机日历。把日历链接当作凭据保管。
4. 录一小段自己允许使用的内容，确认有声音、有文字，再打开[会议工作流程](meetings.md)学习校对与分享。

## 更新应用

打开「设置 → 通用」中的「更新」。正式版通道接收正式版本，测试版通道也接收更新的正式版本。切换通道不会立即降级。下载完成后，结束录制，点击「重启以更新」。

- Windows 在应用内核验签名清单和安装文件。macOS 使用 Sparkle。Linux 请直接从可写目录运行 AppImage。
- 旧版 Mac 用户若仍使用 0.4.0-beta.10 或更早版本，请先用最新正式版 DMG 手动升级一次。
- Windows 和 macOS 可在「应用更新镜像」填写兼容的 HTTPS 地址，留空使用 GitHub。项目不要求配置对象存储。模型下载单独在[模型下载来源](models.md#模型下载慢)设置。
- Actions 的预览包关闭了应用内更新。需要自动更新时，请安装 Releases 提供的包。

## 卸载或换机

先[导出备份并检查内容](privacy.md#换机与备份)，再完全退出应用。Windows 从已安装的应用中卸载，macOS 移除「应用程序」中的应用，Linux 移除 AppImage。应用、用户数据、自选模型目录和另存的导出文件分开存放。清理数据前，请确认新电脑能打开会议、看到人工修改并回放重要录音。
