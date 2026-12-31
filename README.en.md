# Obsidian Inspector

[中文详细文档](./README.md)

Lightweight local bridge plugin + zero-dependency MCP Server & CLI connecting **Antigravity** (as well as Cursor, Claude Code, and any MCP client) directly to a running **Obsidian** desktop instance.

Eliminates blind UI guessing when building Obsidian plugins or themes by giving your AI coding agent four closed-loop capabilities:

1. **Hot-Reload Plugins (`obsidian_reload_plugin`)** — Reload any plugin by `pluginId` without restarting Obsidian or manually toggling switches. Automatically refreshes manifests for newly added plugins and returns any console errors emitted during `onload()`.
2. **Inspect Live DOM & CSS (`obsidian_inspect_dom`, `obsidian_inspect_css`, `obsidian_get_workspace`)** — Query any view, modal, ribbon icon, or status bar item by CSS selector. Read DOM hierarchy, bounding boxes (`x, y, width, height, visible`), computed CSS properties/variables, and matched stylesheet rules.
3. **Read Console Errors & Warnings (`obsidian_get_logs`)** — Captures `console.error`, `console.warn`, `console.info`, `console.log`, uncaught `window.error` exceptions, and unhandled Promise rejections.
4. **Capture Region Screenshots (`obsidian_screenshot`)** — Uses Electron's native `webContents.capturePage(rect)` (zoom-aware, zero third-party dependencies) to capture pixel-accurate PNG screenshots of a specific plugin selector or the entire Obsidian window.

---

## Architecture

```text
Antigravity / AI Agent
   │  MCP Stdio JSON-RPC 2.0  OR  CLI
   ▼
mcp/server.mjs  (Zero npm dependencies, Node.js >= 18)
   │  Loopback HTTP 127.0.0.1:27123 (auto-discovered via ~/.obsidian-inspector/instances.json)
   ▼
plugin/main.js  (Obsidian Desktop Plugin: "obsidian-inspector")
```

- **Zero `npm install` required**: Pure Node.js / Electron / Obsidian built-in APIs.
- **No `--remote-debugging-port` flags needed**: Launch Obsidian normally from your Desktop or macOS Dock.
- **Loopback-only security**: Listens strictly on `127.0.0.1`, with automatic multi-vault port allocation (`27123`–`27133`).

---

## Quick Start (Windows & macOS)

> **Prerequisite**: [Node.js](https://nodejs.org/) v18+ and Obsidian Desktop.

### Windows

```powershell
git clone https://github.com/ethanpixar/Obsidian-Inspector.git
cd Obsidian-Inspector

# Auto-detects open Obsidian vault, installs & enables the plugin,
# and configures Antigravity global MCP + Skill:
.\scripts\install.ps1
```
*(Or target a specific vault)*: `node .\scripts\install.mjs --vault "D:\MyVault" --antigravity`

Then press `Ctrl + R` once in Obsidian (with Community Plugins enabled) until you see `● Inspector :27123` in the bottom status bar, and verify:
```powershell
node .\mcp\cli.mjs status
```

### macOS

```bash
git clone https://github.com/ethanpixar/Obsidian-Inspector.git
cd Obsidian-Inspector

chmod +x scripts/install.sh
./scripts/install.sh
```
*(Or target a specific vault)*: `node ./scripts/install.mjs --vault "$HOME/Documents/MyVault" --antigravity`

Press `Cmd + R` once in Obsidian until `● Inspector :27123` appears in the bottom status bar, and verify:
```bash
node ./mcp/cli.mjs status
```
> **macOS Note**: Because screenshots use Electron's internal `webContents.capturePage`, **no macOS Screen Recording permission is required**. Just avoid hiding the app completely with `Cmd + H`.

---

## Manual MCP Configuration (Cursor / Claude Desktop / Windsurf)

```json
{
  "mcpServers": {
    "obsidian-inspector": {
      "command": "node",
      "args": ["/absolute/path/to/Obsidian-Inspector/mcp/server.mjs"]
    }
  }
}
```

---

## Uninstall

Remove the plugin from your vaults, clean up Antigravity's global MCP & Skill entries, and delete `~/.obsidian-inspector` with one command:

- **Windows**: `.\scripts\uninstall.ps1`
- **macOS / Linux**: `chmod +x scripts/uninstall.sh && ./scripts/uninstall.sh`
- **Preview without deleting**: `node ./scripts/uninstall.mjs --dry-run`

---

## License

MIT
