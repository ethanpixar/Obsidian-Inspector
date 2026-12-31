# Obsidian Inspector

Lightweight local bridge plugin + zero-dependency MCP Server / CLI that connects **Antigravity** (as well as Claude Code, Cursor, or any MCP client) directly to a running **Obsidian** desktop instance.

Designed for AI-assisted Obsidian plugin & theme development—eliminating blind UI guessing with **plugin hot-reload**, **live DOM & computed CSS inspection**, **console error/warning capture**, and **pixel-accurate region screenshots**.

---

## Core Capabilities

1. **Hot-Reload Plugins (`obsidian_reload_plugin`)**  
   Reload any community plugin by `pluginId` without restarting Obsidian or manually toggling switches. Automatically scans newly added plugin manifests and returns any console errors emitted during `onload()`.
2. **Inspect Live DOM & CSS (`obsidian_inspect_dom`, `obsidian_inspect_css`, `obsidian_get_workspace`)**  
   Query any plugin view, modal, ribbon button, or status-bar item by CSS selector. Inspect DOM hierarchy, bounding boxes (`x, y, width, height, visible`), computed styles (including Obsidian CSS variables like `--text-normal`), and matched stylesheet rules.
3. **Read Console Errors & Warnings (`obsidian_get_logs`)**  
   Captures `console.error`, `console.warn`, `console.info`, `console.log`, uncaught `window.error` exceptions, and unhandled Promise rejections in real time.
4. **Capture Region Screenshots (`obsidian_screenshot`)**  
   Uses Electron's native Chromium `webContents.capturePage(rect)` (zoom-aware, zero third-party dependencies) to capture pixel-accurate PNG screenshots of either a specific plugin UI selector or the full Obsidian window.

---

## Architecture

```text
Antigravity / AI Agent
   │  (MCP Stdio JSON-RPC 2.0  OR  CLI)
   ▼
mcp/server.mjs  (Zero npm dependencies, Node.js >= 18)
   │  (HTTP loopback 127.0.0.1:27123, auto-discovered via ~/.obsidian-inspector/instances.json)
   ▼
plugin/main.js  (Obsidian Desktop Plugin: "obsidian-inspector")
```

- **Zero `npm install` required**: Both the Obsidian plugin and the MCP server use only built-in Node.js / Electron / Obsidian APIs.
- **Loopback-only security**: Listens strictly on `127.0.0.1` (never exposed to LAN), with multi-vault automatic port discovery (`27123`–`27133`).

---

## Quick Start: Windows & macOS

> **Prerequisite**: [Node.js](https://nodejs.org/) v18+ and Obsidian Desktop.

### Windows

1. **Clone & Run One-Click Installer (PowerShell)**:
   ```powershell
   git clone https://github.com/ethanpixar/Obsidian-Inspector.git
   cd Obsidian-Inspector

   # Auto-detects your open Obsidian vault, installs & enables the plugin,
   # and registers the MCP server in ~/.gemini/config/mcp_config.json:
   .\scripts\install.ps1
   ```
   *(To specify a particular vault path manually)*:
   ```powershell
   node .\scripts\install.mjs --vault "D:\MyVault" --antigravity
   ```

2. **Activate in Obsidian (First Time Only)**:
   - Open Obsidian → **Settings (设置) → Community plugins (第三方插件)**.
   - Ensure **Restricted mode (安全模式)** is turned off, refresh plugins (or press `Ctrl+R` to reload Obsidian), and verify **Obsidian Inspector** is enabled.
   - Look at the bottom-right status bar for the green `● Inspector :27123` indicator.

3. **Verify Connection**:
   ```powershell
   node .\mcp\cli.mjs status
   ```

---

### macOS

1. **Clone & Run One-Click Installer (Terminal / zsh)**:
   ```bash
   git clone https://github.com/ethanpixar/Obsidian-Inspector.git
   cd Obsidian-Inspector

   # Auto-detects your open Obsidian vault from ~/Library/Application Support/obsidian/obsidian.json,
   # installs & enables the plugin, and configures Antigravity's ~/.gemini/config/mcp_config.json:
   chmod +x scripts/install.sh
   ./scripts/install.sh
   ```
   *(To specify a particular vault path manually)*:
   ```bash
   node ./scripts/install.mjs --vault "$HOME/Documents/MyVault" --antigravity
   ```
   > **Tip if your Vault is synced via Git / iCloud across Windows & Mac**:  
   > Since `.obsidian/plugins/obsidian-inspector` is already inside your synced Vault, on your Mac you only need to clone this repo and register the MCP server:
   > ```bash
   > node ./scripts/install.mjs --vault "/path/to/SyncedVault" --antigravity
   > ```

2. **Activate in Obsidian (First Time Only)**:
   - Press `Cmd+R` in Obsidian (or go to **Settings → Community plugins** and make sure **Obsidian Inspector** is toggled on).
   - You will see `● Inspector :27123` in Obsidian's bottom status bar.
   - *(macOS Screenshot Note)*: Capturing Obsidian's own window via Electron's internal `webContents.capturePage` renders directly from Chromium's compositor—**no macOS Screen Recording permission popup is required**. (Just keep the Obsidian window open and not hidden with `Cmd+H`.)

3. **Verify Connection**:
   ```bash
   node ./mcp/cli.mjs status
   ```

---

## Manual MCP Configuration (`mcp_config.json`)

The installer (`--antigravity`) writes this automatically to `~/.gemini/config/mcp_config.json` (`C:\Users\<You>\.gemini\config\mcp_config.json` on Windows, `/Users/<You>/.gemini/config/mcp_config.json` on macOS):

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

## Available MCP Tools

| Tool Name | Purpose |
| :--- | :--- |
| `obsidian_status` | Check active vault, port, viewport dimensions, and error/warning counts |
| `obsidian_list_plugins` | List all installed community plugins and enabled/loaded status |
| `obsidian_reload_plugin` | Hot-reload a plugin by `pluginId` and return logs emitted during reload |
| `obsidian_get_workspace` | List open workspace leaves/views, modals, ribbon icons, and selectors |
| `obsidian_inspect_dom` | Grab DOM tree, attributes, bounding box, and key computed styles |
| `obsidian_inspect_css` | Grab exact computed CSS properties/variables and matched stylesheet rules |
| `obsidian_get_logs` | Read captured console errors, warnings, uncaught errors & rejections |
| `obsidian_screenshot` | Capture PNG screenshot of a specific CSS selector region or full window |
| `obsidian_command` | List or execute registered Obsidian commands (e.g. open your plugin view) |

---

## CLI Usage (Optional Direct Terminal Debugging)

```bash
# Check connection & active vault
node mcp/cli.mjs status

# Hot-reload a plugin after building
node mcp/cli.mjs reload my-plugin-id

# List open views and selectors
node mcp/cli.mjs workspace

# Inspect DOM & computed CSS of a plugin container
node mcp/cli.mjs dom ".workspace-leaf.mod-active" --depth 3
node mcp/cli.mjs css ".my-plugin-container" --props "display,gap,padding,--background-primary"

# Read recent console errors & warnings
node mcp/cli.mjs logs --levels error,warn

# Screenshot a specific plugin UI element with 8px padding
node mcp/cli.mjs screenshot ".my-plugin-container" --padding 8 --out ./preview.png
```
