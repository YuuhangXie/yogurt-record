# Yogurt Record for Raycast

[Desktop app](https://github.com/YuuhangXie/yogurt-record/releases/latest) · [MCP permissions](../mcp/README.md#understand-the-permissions) · [Extension changelog](CHANGELOG.md)

This macOS extension contains commands for searching and reading meetings, exporting Markdown, checking the calendar, asking questions and controlling recording. The manifest also exposes tools to Raycast AI.

> **Compatibility note**
>
> The current [transport](src/lib/mcp.ts) looks for `/Applications/Yogurt.app/Contents/Resources/bin/yogurt-mcp`. The current desktop release installs as `Yogurt Record.app`. An unmodified checkout can report a missing app even while Yogurt Record is open.

## Run a development copy

1. Install Yogurt Record in Applications and open it. In **Settings → Connections → AI apps**, enable reading and copy the helper path. For recording controls you also need the separate change permission. Calendar commands require a connected calendar.
2. In your development copy, compare `helperPath` in [src/lib/mcp.ts](src/lib/mcp.ts) with that path. If they differ, set the constant to the actual executable path before building. This extension calls the executable directly. The Node launcher's `YOGURT_MCP_HELPER` setting does not change it.
3. From this directory, install and test with Node.js 24 and npm.

```sh
npm ci
npm run typecheck
npm test
npm run build
```

4. Load the local extension in Raycast for development. With a sample meeting open, try **Recent Meetings** and **Search Meetings**. Check the title and date against the app. Keep Yogurt Record running. The extension passes `YOGURT_MCP_NO_LAUNCH=1`.

The tests use a stub MCP server. They cover client behavior without proving the installed helper path, permissions or Raycast UI work on a specific computer.

## Privacy

The bridge talks to the local helper. **Ask Yogurt** follows the app's configured Ask provider. When you use `@yogurt` in Raycast AI, returned content also enters that chat. Review your chosen model and sharing settings before using real meetings. Keep the change switch off when you only need to search or read.
