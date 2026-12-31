#!/usr/bin/env node
import { listRegisteredInstances, requestInspector } from "./client.mjs";

function parseArgs(argv) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token.startsWith("--")) {
      const eq = token.indexOf("=");
      if (eq !== -1) {
        flags[token.slice(2, eq)] = token.slice(eq + 1);
      } else {
        const key = token.slice(2);
        const next = argv[i + 1];
        if (next && !next.startsWith("--")) {
          flags[key] = next;
          i++;
        } else {
          flags[key] = true;
        }
      }
    } else {
      positional.push(token);
    }
  }
  return { command: positional[0] || "help", args: positional.slice(1), flags };
}

function printHelp() {
  console.log(`Obsidian Inspector CLI

Usage:
  node mcp/cli.mjs status [--vault <name>]
  node mcp/cli.mjs plugins [--vault <name>]
  node mcp/cli.mjs reload <pluginId> [--vault <name>] [--css]
  node mcp/cli.mjs workspace [--vault <name>]
  node mcp/cli.mjs dom <selector> [--depth 3] [--html] [--all] [--index 0]
  node mcp/cli.mjs css <selector> [--props color,padding,--text-normal] [--index 0]
  node mcp/cli.mjs logs [--levels error,warn] [--search <text>] [--limit 50] [--clear]
  node mcp/cli.mjs screenshot [<selector>] [--out ./shot.png] [--padding 8] [--index 0]
  node mcp/cli.mjs command [<commandId>] [--filter <text>]
`);
}

async function main() {
  const { command, args, flags } = parseArgs(process.argv.slice(2));
  const opts = {
    vault: typeof flags.vault === "string" ? flags.vault : undefined,
    port: flags.port ? Number(flags.port) : undefined,
  };

  if (command === "help" || flags.help) {
    printHelp();
    return;
  }

  if (command === "status") {
    const res = await requestInspector("GET", "/status", null, opts);
    console.log(
      JSON.stringify({ ...res.data, registeredInstances: listRegisteredInstances() }, null, 2)
    );
    return;
  }

  if (command === "plugins") {
    const res = await requestInspector("GET", "/plugins", null, opts);
    console.log(JSON.stringify(res.data, null, 2));
    return;
  }

  if (command === "reload") {
    const pluginId = args[0] || flags.id;
    if (!pluginId) {
      console.error("Error: Missing <pluginId>. Example: node mcp/cli.mjs reload my-plugin");
      process.exit(1);
    }
    const res = await requestInspector(
      "POST",
      "/reload",
      {
        pluginId,
        enableIfDisabled: flags["no-enable"] ? false : true,
        reloadCssSnippets: Boolean(flags.css),
      },
      opts
    );
    console.log(JSON.stringify(res.data, null, 2));
    if (!res.data.ok) process.exit(1);
    return;
  }

  if (command === "workspace") {
    const res = await requestInspector("GET", "/workspace", null, opts);
    console.log(JSON.stringify(res.data, null, 2));
    return;
  }

  if (command === "dom") {
    const selector = args[0] || flags.selector;
    if (!selector) {
      console.error("Error: Missing <selector>. Example: node mcp/cli.mjs dom '.status-bar'");
      process.exit(1);
    }
    const res = await requestInspector(
      "POST",
      "/dom",
      {
        selector,
        index: flags.index ? Number(flags.index) : 0,
        all: Boolean(flags.all),
        maxDepth: flags.depth !== undefined ? Number(flags.depth) : 3,
        includeStyles: flags["no-styles"] ? false : true,
        includeOuterHTML: Boolean(flags.html),
        styleProps:
          typeof flags.props === "string"
            ? flags.props.split(",").map((s) => s.trim()).filter(Boolean)
            : [],
      },
      opts
    );
    console.log(JSON.stringify(res.data, null, 2));
    if (!res.data.ok) process.exit(1);
    return;
  }

  if (command === "css") {
    const selector = args[0] || flags.selector;
    if (!selector) {
      console.error("Error: Missing <selector>. Example: node mcp/cli.mjs css '.workspace-leaf'");
      process.exit(1);
    }
    const res = await requestInspector(
      "POST",
      "/css",
      {
        selector,
        index: flags.index ? Number(flags.index) : 0,
        props:
          typeof flags.props === "string"
            ? flags.props.split(",").map((s) => s.trim()).filter(Boolean)
            : [],
        matchedRules: flags["no-rules"] ? false : true,
      },
      opts
    );
    console.log(JSON.stringify(res.data, null, 2));
    if (!res.data.ok) process.exit(1);
    return;
  }

  if (command === "logs") {
    if (flags.clear) {
      const res = await requestInspector("POST", "/logs/clear", {}, opts);
      console.log(JSON.stringify(res.data, null, 2));
      return;
    }
    const levels =
      typeof flags.levels === "string"
        ? flags.levels.split(",").map((s) => s.trim()).filter(Boolean)
        : ["error", "warn"];
    const res = await requestInspector(
      "POST",
      "/logs",
      {
        levels,
        sinceSeq: flags.since ? Number(flags.since) : 0,
        search: typeof flags.search === "string" ? flags.search : "",
        limit: flags.limit ? Number(flags.limit) : 100,
      },
      opts
    );
    console.log(JSON.stringify(res.data, null, 2));
    return;
  }

  if (command === "screenshot") {
    const selector = args[0] || (typeof flags.selector === "string" ? flags.selector : "");
    const res = await requestInspector(
      "POST",
      "/screenshot",
      {
        selector: selector || undefined,
        index: flags.index ? Number(flags.index) : 0,
        padding: flags.padding ? Number(flags.padding) : 0,
        outputPath: typeof flags.out === "string" ? flags.out : undefined,
        returnBase64: false,
      },
      opts
    );
    console.log(JSON.stringify(res.data, null, 2));
    if (!res.data.ok) process.exit(1);
    return;
  }

  if (command === "command") {
    const commandId = args[0] || (typeof flags.id === "string" ? flags.id : "");
    const res = await requestInspector(
      "POST",
      "/command",
      commandId
        ? { action: "execute", commandId }
        : { action: "list", filter: typeof flags.filter === "string" ? flags.filter : "" },
      opts
    );
    console.log(JSON.stringify(res.data, null, 2));
    if (!res.data.ok) process.exit(1);
    return;
  }

  console.error(`Unknown command: ${command}`);
  printHelp();
  process.exit(1);
}

main().catch((err) => {
  console.error(`Error: ${err.message || err}`);
  process.exit(1);
});
