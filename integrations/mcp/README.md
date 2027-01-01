# Connect an AI app to Yogurt Record

[Desktop downloads](https://github.com/YuuhangXie/yogurt-record/releases/latest) · [Privacy](../../docs/guide.en.md#privacy-and-backup) · [中文权限说明](../../docs/privacy.md#凭据和助手权限)

The desktop app hosts the Model Context Protocol (MCP) server. Its bundled `yogurt-mcp` helper relays standard input and output to that server. This directory contains an optional Node.js launcher that locates the helper.

## Use the bundled helper

1. Install Yogurt Record and open it once. Use a profile containing only a sample meeting for the first test.
2. Under **Settings → Connections → AI apps** (设置 → 连接 → AI 应用), enable **Let AI apps read your meetings**. Leave changes off.
3. Copy the **MCP command** shown there. Configure your assistant with a local stdio server, using the executable path as a single command. Keep spaces inside the path. For JSON on Windows, escape each backslash as `\\`.
4. Restart the client, list tools and call `list_meetings` against the sample library. Confirm the expected title appears. A tool list alone does not prove the server can read a meeting.
5. Turn reading off when finished. Remove the server from the client if it is no longer needed.

Example for an installation in the system Applications folder on macOS, using the common `mcpServers` configuration format. Replace the command with the exact path from Settings on your machine.

```json
{
  "mcpServers": {
    "yogurt": {
      "command": "/Applications/Yogurt Record.app/Contents/Resources/bin/yogurt-mcp",
      "args": []
    }
  }
}
```

## Understand the permissions

| Setting | Effect |
| --- | --- |
| Reading off | Default. The client cannot use the desktop service to retrieve meetings. |
| Reading on | A client can search, list people and meetings, read notes and transcripts, inspect calendar details including emails, request recording paths and use Ask. |
| Changes on | A separate permission enables actions including editing, filing, importing or trashing meetings and controlling recording. |

Clients connect over a local socket on macOS and Linux or a named pipe on Windows. The switches apply to the service for the OS user. There is no separate grant per client. Displayed client names are self-reported. A client may send tool results to its own provider. The app's `ask` tool also follows the selected Ask model, which may be external.

## Optional Node launcher

The [launcher](bin/yogurt-mcp.mjs) runs on Node.js 18 or newer and has no runtime dependencies. A client can run `node` with the absolute path to this checkout's `bin/yogurt-mcp.mjs` as its sole argument. Set `YOGURT_MCP_HELPER` in that client's environment to select a specific executable. When set, this path is the only one checked.

| System | Where [discovery](src/find.mjs) looks |
| --- | --- |
| macOS | The launcher searches for the older `Yogurt.app` in `/Applications` and `~/Applications`. For `Yogurt Record.app` use the direct command above or the environment override. |
| Windows | Reads `mcp-launch` in the profile to find the installation's `resources\bin\yogurt-mcp.exe`, then tries the older default install directory. |
| Linux | Uses `bin/yogurt-mcp` in the user's Yogurt profile. Opening the AppImage installs this stable copy. |

If the launcher cannot find the executable, it can still advertise [cached tool definitions](tools.json). Calls then return an installation message. Check the actual path, OS user and reading permission before retrying. Open the desktop app manually if you previously quit it.

## Development

From the repository root, run `npm --prefix integrations/mcp test`. To compare the cached definitions with the app after the [workspace install](../../docs/building.md), run `pnpm -C app exec vitest run test/mcpLauncherTools.test.ts`. After an intentional schema change on a POSIX shell, `npm --prefix integrations/mcp run tools` rewrites the snapshot. Review its diff.

[Server implementation](../../app/src/main/mcp/server.ts) · [Hermes](../hermes/README.md) · [Raycast](../raycast/README.md) · [Launcher license](LICENSE)
