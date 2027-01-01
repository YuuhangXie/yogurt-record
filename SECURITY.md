# 安全问题报告 · Security reporting

[项目首页](README.md) · [数据与凭据](docs/privacy.md) · [Ordinary bugs](CONTRIBUTING.md#report-a-problem)

## 私下报告

请勿在公开 Issue、PR、截图或附件中披露未修复漏洞的利用细节、真实会议数据或凭据。

1. 查看[仓库的 Security 页面](https://github.com/YuuhangXie/yogurt-record/security)。如果显示 **Report a vulnerability**，请使用私密报告。
2. 如果该入口不可用，在[项目 Issues](https://github.com/YuuhangXie/yogurt-record/issues) 里仅请求维护者提供私下联系方式。标题可用「请求安全报告渠道」。不要在公开内容中描述漏洞、触发方法或受影响用户。等双方确认私密渠道后再发送详情。
3. 私下说明受影响的版本、平台、前提条件、可观察到的结果及预期行为。用合成数据复现，并标明是否启用了外部服务、连接或备份功能。

若已经公开了 API 密钥或私有日历链接，请先到相应服务撤销或更换它，再清理公开内容。不要把替换后的凭据发给维护者。

## Report privately

Check the [repository Security page](https://github.com/YuuhangXie/yogurt-record/security) for **Report a vulnerability**. If private reporting is unavailable, open a [public issue](https://github.com/YuuhangXie/yogurt-record/issues) containing only a request for a private contact channel. Withhold the affected component, reproduction details and attachments until a private channel is confirmed.

In private, include the version, platform, prerequisites, expected result, observed impact and a minimal example with synthetic data. Mention whether external APIs, AI app access or shared folders are involved. Never include real credentials, transcripts, recordings, backups or signing materials.

If a credential has already been exposed, revoke or replace it at the issuer first. Removing a post cannot invalidate a copied credential. For ordinary installation and transcription problems use the [support instructions](CONTRIBUTING.md#report-a-problem).

## Versions

Use the [current stable release](https://github.com/YuuhangXie/yogurt-record/releases/latest) as the reference when safe to do so. If the problem is specific to a beta, older version or source build, include its exact tag or commit. Avoid reproducing destructive behavior against a real meeting library.
