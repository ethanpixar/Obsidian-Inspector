#!/usr/bin/env node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "..");
const PLUGIN_SRC_DIR = path.join(REPO_ROOT, "plugin");
const MCP_SERVER_PATH = path.join(REPO_ROOT, "mcp", "server.mjs");
const SKILL_SRC_PATH = path.join(REPO_ROOT, ".agents", "skills", "obsidian-inspector", "SKILL.md");

function parseArgs(argv) {
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const tok = argv[i];
    if (tok.startsWith("--")) {
      const eq = tok.indexOf("=");
      if (eq !== -1) {
        flags[tok.slice(2, eq)] = tok.slice(eq + 1);
      } else {
        const key = tok.slice(2);
        const next = argv[i + 1];
        if (next && !next.startsWith("--")) {
          flags[key] = next;
          i++;
        } else {
          flags[key] = true;
        }
      }
    }
  }
  return flags;
}

function getObsidianGlobalConfigPath() {
  if (process.platform === "win32") {
    const appData = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
    return path.join(appData, "obsidian", "obsidian.json");
  }
  if (process.platform === "darwin") {
    return path.join(
      os.homedir(),
      "Library",
      "Application Support",
      "obsidian",
      "obsidian.json"
    );
  }
  const xdg = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config");
  return path.join(xdg, "obsidian", "obsidian.json");
}

function discoverObsidianVaults() {
  const cfgPath = getObsidianGlobalConfigPath();
  if (!fs.existsSync(cfgPath)) return [];
  try {
    const raw = JSON.parse(fs.readFileSync(cfgPath, "utf8"));
    const vaultsObj = raw && raw.vaults ? raw.vaults : {};
    return Object.entries(vaultsObj)
      .map(([id, info]) => ({
        id,
        path: info.path,
        open: Boolean(info.open),
        ts: Number(info.ts || 0),
      }))
      .filter((v) => v.path && fs.existsSync(v.path))
      .sort((a, b) => Number(b.open) - Number(a.open) || b.ts - a.ts);
  } catch {
    return [];
  }
}

function installToVault(vaultPath, enablePlugin = true) {
  const resolvedVault = path.resolve(vaultPath);
  const obsidianDir = path.join(resolvedVault, ".obsidian");
  if (!fs.existsSync(obsidianDir)) {
    throw new Error(
      `Directory "${resolvedVault}" does not contain a ".obsidian" folder. Please specify a valid Obsidian vault path.`
    );
  }

  const targetDir = path.join(obsidianDir, "plugins", "obsidian-inspector");
  fs.mkdirSync(targetDir, { recursive: true });

  for (const file of ["manifest.json", "main.js", "styles.css"]) {
    const src = path.join(PLUGIN_SRC_DIR, file);
    const dest = path.join(targetDir, file);
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, dest);
    }
  }

  console.log(`[OK] Installed Obsidian plugin -> ${targetDir}`);

  if (enablePlugin) {
    const communityPluginsPath = path.join(obsidianDir, "community-plugins.json");
    let list = [];
    if (fs.existsSync(communityPluginsPath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(communityPluginsPath, "utf8"));
        if (Array.isArray(parsed)) list = parsed;
      } catch {
        list = [];
      }
    }
    if (!list.includes("obsidian-inspector")) {
      list.push("obsidian-inspector");
      fs.writeFileSync(communityPluginsPath, JSON.stringify(list, null, 2) + "\n", "utf8");
      console.log(`[OK] Enabled "obsidian-inspector" in ${communityPluginsPath}`);
    } else {
      console.log(`[OK] "obsidian-inspector" is already enabled in community-plugins.json`);
    }
  }
}

function configureAntigravityMcp() {
  const mcpConfigPath = path.join(os.homedir(), ".gemini", "config", "mcp_config.json");
  fs.mkdirSync(path.dirname(mcpConfigPath), { recursive: true });

  let config = { mcpServers: {} };
  if (fs.existsSync(mcpConfigPath)) {
    const rawText = fs.readFileSync(mcpConfigPath, "utf8").trim();
    if (rawText) {
      try {
        const parsed = JSON.parse(rawText);
        if (parsed && typeof parsed === "object") {
          config = parsed;
          if (!config.mcpServers || typeof config.mcpServers !== "object") {
            config.mcpServers = {};
          }
        }
      } catch (err) {
        throw new Error(`Existing ${mcpConfigPath} is not valid JSON: ${err.message}`);
      }
    }
  }

  config.mcpServers["obsidian-inspector"] = {
    command: process.execPath,
    args: [MCP_SERVER_PATH],
  };

  fs.writeFileSync(mcpConfigPath, JSON.stringify(config, null, 2) + "\n", "utf8");
  console.log(`[OK] Configured Antigravity global MCP server in ${mcpConfigPath}`);

  if (fs.existsSync(SKILL_SRC_PATH)) {
    const globalSkillPath = path.join(
      os.homedir(),
      ".gemini",
      "config",
      "skills",
      "obsidian-inspector",
      "SKILL.md"
    );
    fs.mkdirSync(path.dirname(globalSkillPath), { recursive: true });
    fs.copyFileSync(SKILL_SRC_PATH, globalSkillPath);
    console.log(`[OK] Installed Antigravity global skill in ${globalSkillPath}`);
  }
}

function printHelp() {
  console.log(`Obsidian Inspector Cross-Platform Installer (Windows & macOS)

Usage:
  node scripts/install.mjs [--vault "/path/to/Vault"] [--antigravity] [--no-enable]

Options:
  --vault <path>    Target Obsidian vault path. If omitted, auto-detects the currently open/most recent Obsidian vault.
  --all-vaults      Install into all known local Obsidian vaults.
  --no-enable       Copy plugin files without adding 'obsidian-inspector' to community-plugins.json.
  --antigravity     Automatically register the MCP server in ~/.gemini/config/mcp_config.json.
  --help            Show this message.
`);
}

function main() {
  const flags = parseArgs(process.argv.slice(2));
  if (flags.help) {
    printHelp();
    return;
  }

  const enablePlugin = !flags["no-enable"];

  if (typeof flags.vault === "string") {
    installToVault(flags.vault, enablePlugin);
  } else {
    const vaults = discoverObsidianVaults();
    if (vaults.length === 0) {
      console.error(
        `No Obsidian vaults auto-detected from ${getObsidianGlobalConfigPath()}.\n` +
          `Please specify your vault path explicitly: node scripts/install.mjs --vault "/path/to/Vault"`
      );
      process.exit(1);
    }

    const targets = flags["all-vaults"] ? vaults : [vaults[0]];
    for (const v of targets) {
      installToVault(v.path, enablePlugin);
    }
  }

  if (flags.antigravity) {
    configureAntigravityMcp();
  }
}

main();
