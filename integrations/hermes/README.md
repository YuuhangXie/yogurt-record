# Yogurt Record for Hermes

[MCP setup](../mcp/README.md) · [Desktop downloads](https://github.com/YuuhangXie/yogurt-record/releases/latest) · [Privacy](../../docs/guide.en.md#privacy-and-backup)

This directory contains a Hermes plugin definition and a meeting lookup skill. The server ID is `yogurt`. The plugin can help find a conversation, read a specific passage or compare decisions across meetings.

## Inspect the package

| File | What it controls |
| --- | --- |
| [plugin.json](plugin.json) | Plugin identity and the Hermes extension's `untrusted` server setting |
| [mcp.json](mcp.json) | A local stdio command using `npx -y yogurt-mcp@0.1.0` |
| [skills/yogurt/SKILL.md](skills/yogurt/SKILL.md) | How the agent chooses tools, checks sources and handles permission errors |

The manifest invokes a pinned npm package. The first invocation may download and execute that package. Review the package source and your client policy before enabling it. You can instead use the installed desktop helper directly in a local MCP configuration.

## Configure and verify

1. Open Yogurt Record and enable **Settings → Connections → AI apps → Let AI apps read your meetings**. Keep the change permission off for lookup.
2. If your Hermes installation accepts a local plugin, point it at the reviewed directory containing `plugin.json`. For a client configured through MCP, use the [direct stdio example](../mcp/README.md#use-the-bundled-helper) and the server name `yogurt`. Register only one copy of the server.
3. On macOS, the optional launcher searches for the old bundle name. Choose the direct helper path from Settings or pass `YOGURT_MCP_HELPER` to the launcher process.
4. In a sample profile, request “Find the cycling map review and tell me who will confirm the riders.” Compare the returned title and date with the meeting, then check the transcript. Seeing a tool list alone does not verify connectivity.

The desktop helper can start the app in the background. If you quit it yourself, reopen it before retrying. If access is refused, check the two Yogurt Record switches separately. The client may add confirmation prompts of its own.

## Data handling

The assistant receives tool output, including any returned calendar details, names, emails or transcript text. Its selected model may run online. Calling `ask` also uses Yogurt Record's configured Ask provider. Use only the access needed for the task and turn it off when done. Never paste real meeting content, credentials or calendar links into an issue.
