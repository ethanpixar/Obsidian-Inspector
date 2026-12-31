---
name: obsidian-inspector
description: Live Obsidian plugin UI debugging & inspection workflow using Obsidian Inspector (MCP tools or CLI). Use when developing, testing, hot-reloading, inspecting DOM/CSS, checking console errors, or capturing screenshots of Obsidian plugins.
---

# Obsidian Inspector Skill

Use **Obsidian Inspector** whenever you edit or debug an Obsidian plugin or theme so you never have to guess UI layout, styles, or runtime errors.

## Preferred Workflow After Editing a Plugin

1. **Build** your plugin (if using TypeScript/esbuild/rollup) so `main.js` / `styles.css` in `.obsidian/plugins/<plugin-id>/` are updated.
2. **Hot-reload** the plugin:
   - MCP tool: `obsidian_reload_plugin` with `{ "pluginId": "<plugin-id>" }`
   - CLI fallback: `node mcp/cli.mjs reload <plugin-id>`
3. **Check console errors & warnings**:
   - Reload responses already include `logsDuringReload`.
   - For subsequent interactions, call `obsidian_get_logs` (`{ "levels": ["error", "warn"] }`) or `node mcp/cli.mjs logs`.
4. **Locate & inspect DOM / CSS**:
   - Call `obsidian_get_workspace` to find active view types, modals, ribbon buttons, and their CSS selectors.
   - Call `obsidian_inspect_dom` (`{ "selector": "..." }`) to check DOM hierarchy, bounding box (`width`, `height`, `visible`), and key computed styles.
   - Call `obsidian_inspect_css` (`{ "selector": "..." }`) to inspect computed CSS variables and matched stylesheet rules.
5. **Capture a region screenshot**:
   - Call `obsidian_screenshot` (`{ "selector": "...", "padding": 8 }`) to visually verify spacing, alignment, colors, and typography.
