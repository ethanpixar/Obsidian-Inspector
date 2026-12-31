#!/usr/bin/env node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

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
    return Object.values(vaultsObj)
      .map((info) => info && info.path)
      .filter((p) => p && fs.existsSync(p));
  } catch {
    return [];
  }
}

function uninstallFromVault(vaultPath, dryRun = false) {
  const resolvedVault = path.resolve(vaultPath);
  const obsidianDir = path.join(resolvedVault, ".obsidian");
  if (!fs.existsSync(obsidianDir)) return;

  const pluginDir = path.join(obsidianDir, "plugins", "obsidian-inspector");
  if (fs.existsSync(pluginDir)) {
    if (dryRun) {
      console.log(`[DRY-RUN] Would remove ${pluginDir}`);
    } else {
      fs.rmSync(pluginDir, { recursive: true, force: true });
      console.log(`[OK] Removed Obsidian plugin folder -> ${pluginDir}`);
    }
  }

  const communityPluginsPath = path.join(obsidianDir, "community-plugins.json");
  if (fs.existsSync(communityPluginsPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(communityPluginsPath, "utf8"));
      if (Array.isArray(parsed) && parsed.includes("obsidian-inspector")) {
        const filtered = parsed.filter((id) => id !== "obsidian-inspector");
        if (dryRun) {
          console.log(`[DRY-RUN] Would remove "obsidian-inspector" from ${communityPluginsPath}`);
        } else {
          fs.writeFileSync(communityPluginsPath, JSON.stringify(filtered, null, 2) + "\n", "utf8");
          console.log(`[OK] Removed "obsidian-inspector" from ${communityPluginsPath}`);
        }
      }
    } catch {
      // Ignore malformed JSON
    }
  }
}

function cleanAntigravityConfig(dryRun = false) {
  const mcpConfigPath = path.join(os.homedir(), ".gemini", "config", "mcp_config.json");
  if (fs.existsSync(mcpConfigPath)) {
    try {
      const rawText = fs.readFileSync(mcpConfigPath, "utf8").trim();
      if (rawText) {
        const config = JSON.parse(rawText);
        if (config && config.mcpServers && config.mcpServers["obsidian-inspector"]) {
          delete config.mcpServers["obsidian-inspector"];
          if (dryRun) {
            console.log(`[DRY-RUN] Would remove "obsidian-inspector" from ${mcpConfigPath}`);
          } else {
            fs.writeFileSync(mcpConfigPath, JSON.stringify(config, null, 2) + "\n", "utf8");
            console.log(`[OK] Removed "obsidian-inspector" from ${mcpConfigPath}`);
          }
        }
      }
    } catch (err) {
      console.warn(`[WARN] Could not parse ${mcpConfigPath}: ${err.message}`);
    }
  }

  const globalSkillDir = path.join(
    os.homedir(),
    ".gemini",
    "config",
    "skills",
    "obsidian-inspector"
  );
  if (fs.existsSync(globalSkillDir)) {
    if (dryRun) {
      console.log(`[DRY-RUN] Would remove ${globalSkillDir}`);
    } else {
      fs.rmSync(globalSkillDir, { recursive: true, force: true });
      console.log(`[OK] Removed Antigravity global skill -> ${globalSkillDir}`);
    }
  }
}

function cleanRuntimeRegistry(dryRun = false) {
  const runtimeDir = path.join(os.homedir(), ".obsidian-inspector");
  if (fs.existsSync(runtimeDir)) {
    if (dryRun) {
      console.log(`[DRY-RUN] Would remove ${runtimeDir}`);
    } else {
      fs.rmSync(runtimeDir, { recursive: true, force: true });
      console.log(`[OK] Removed runtime port registry -> ${runtimeDir}`);
    }
  }
}

function printHelp() {
  console.log(`Obsidian Inspector Cross-Platform Uninstaller (Windows & macOS)

Usage:
  node scripts/uninstall.mjs [--vault "/path/to/Vault"] [--dry-run]

Options:
  --vault <path>    Remove plugin only from a specific Obsidian vault (default: cleans all discovered vaults).
  --keep-mcp        Keep Antigravity global MCP & Skill configuration.
  --dry-run         Show what would be removed without deleting anything.
  --help            Show this message.
`);
}

function main() {
  const flags = parseArgs(process.argv.slice(2));
  if (flags.help) {
    printHelp();
    return;
  }

  const dryRun = Boolean(flags["dry-run"]);

  if (typeof flags.vault === "string") {
    uninstallFromVault(flags.vault, dryRun);
  } else {
    const vaults = discoverObsidianVaults();
    for (const v of vaults) {
      uninstallFromVault(v, dryRun);
    }
  }

  if (!flags["keep-mcp"]) {
    cleanAntigravityConfig(dryRun);
  }

  cleanRuntimeRegistry(dryRun);
  console.log(
    dryRun
      ? "\n[DRY-RUN] Preview complete. No files were deleted."
      : "\n[DONE] Obsidian Inspector has been cleanly removed. Press Ctrl+R / Cmd+R in Obsidian if it is currently open."
  );
}

main();
