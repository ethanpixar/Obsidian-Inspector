#!/usr/bin/env node
import { listRegisteredInstances, requestInspector } from "./client.mjs";

const SERVER_INFO = {
  name: "obsidian-inspector",
  version: "1.0.0",
};

const SUPPORTED_PROTOCOLS = new Set(["2025-03-26", "2024-11-05"]);

const TOOLS = [
  {
    name: "obsidian_status",
    description:
      "Check connection to the running Obsidian desktop app, returning active vault name/path, viewport dimensions, enabled plugin count, and captured console error/warning counts.",
    inputSchema: {
      type: "object",
      properties: {
        vault: {
          type: "string",
          description: "Optional vault name or path substring when multiple Obsidian vaults are open.",
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "obsidian_list_plugins",
    description:
      "List all installed Obsidian community plugins in the vault along with their id, version, enabled state, and loaded state.",
    inputSchema: {
      type: "object",
      properties: {
        vault: {
          type: "string",
          description: "Optional vault name or path substring.",
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "obsidian_reload_plugin",
    description:
      "Hot-reload an Obsidian plugin by its manifest id (e.g. 'my-plugin') without restarting Obsidian. Automatically refreshes manifests for newly built plugins, enables it if disabled, and returns any console logs or errors emitted during reload.",
    inputSchema: {
      type: "object",
      properties: {
        pluginId: {
          type: "string",
          description: "Plugin ID from manifest.json (e.g. 'my-plugin').",
        },
        enableIfDisabled: {
          type: "boolean",
          description: "Enable the plugin automatically if it is currently disabled (default: true).",
        },
        reloadCssSnippets: {
          type: "boolean",
          description: "Also reload vault CSS snippets (default: false).",
        },
        vault: {
          type: "string",
          description: "Optional vault name or path substring.",
        },
      },
      required: ["pluginId"],
      additionalProperties: false,
    },
  },
  {
    name: "obsidian_get_workspace",
    description:
      "List all open workspace leaves/views, active modals, ribbon buttons, status bar items, theme (dark/light), and their CSS selectors and bounding rectangles. Useful for locating a plugin's rendered UI container.",
    inputSchema: {
      type: "object",
      properties: {
        vault: {
          type: "string",
          description: "Optional vault name or path substring.",
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "obsidian_inspect_dom",
    description:
      "Inspect the live DOM structure, attributes, text content, bounding box (x, y, width, height, visible), and key computed CSS styles of a plugin UI region or element matching a CSS selector.",
    inputSchema: {
      type: "object",
      properties: {
        selector: {
          type: "string",
          description: "CSS selector for the target plugin container or element (e.g. '.workspace-leaf.mod-active', '.modal', '[data-type=\"my-view\"]').",
        },
        index: {
          type: "number",
          description: "0-based match index when multiple elements match (default: 0).",
        },
        all: {
          type: "boolean",
          description: "Return up to 10 matching elements instead of a single element (default: false).",
        },
        maxDepth: {
          type: "number",
          description: "Maximum child DOM tree depth to serialize (0-10, default: 3).",
        },
        maxChildren: {
          type: "number",
          description: "Maximum children per node to serialize (default: 30).",
        },
        includeStyles: {
          type: "boolean",
          description: "Include computed CSS layout & visual styles on each node (default: true).",
        },
        styleProps: {
          type: "array",
          items: { type: "string" },
          description: "Optional specific CSS property names (including CSS variables like '--background-primary') to read.",
        },
        includeOuterHTML: {
          type: "boolean",
          description: "Include raw outerHTML of the matched root element (default: false).",
        },
        vault: {
          type: "string",
          description: "Optional vault name or path substring.",
        },
      },
      required: ["selector"],
      additionalProperties: false,
    },
  },
  {
    name: "obsidian_inspect_css",
    description:
      "Inspect detailed computed CSS styles, inline styles, and all matching stylesheet rules (selectors + declarations) for an element in Obsidian.",
    inputSchema: {
      type: "object",
      properties: {
        selector: {
          type: "string",
          description: "CSS selector for the target element.",
        },
        index: {
          type: "number",
          description: "0-based match index (default: 0).",
        },
        props: {
          type: "array",
          items: { type: "string" },
          description: "Optional list of specific CSS properties or custom properties (e.g. ['color', 'padding', '--text-normal']) to inspect.",
        },
        matchedRules: {
          type: "boolean",
          description: "Include stylesheet CSS rules matching this element (default: true).",
        },
        vault: {
          type: "string",
          description: "Optional vault name or path substring.",
        },
      },
      required: ["selector"],
      additionalProperties: false,
    },
  },
  {
    name: "obsidian_get_logs",
    description:
      "Read captured console errors, warnings, info/log output, uncaught errors, and unhandled Promise rejections from Obsidian.",
    inputSchema: {
      type: "object",
      properties: {
        levels: {
          type: "array",
          items: {
            type: "string",
            enum: ["error", "warn", "info", "log", "all"],
          },
          description: "Log levels to return (default: ['error', 'warn']). Pass ['all'] for all levels.",
        },
        sinceSeq: {
          type: "number",
          description: "Only return log entries with sequence number greater than sinceSeq.",
        },
        search: {
          type: "string",
          description: "Optional case-insensitive substring filter on message/stack.",
        },
        limit: {
          type: "number",
          description: "Maximum number of recent log entries to return (default: 100).",
        },
        clear: {
          type: "boolean",
          description: "If true, clear the captured log buffer instead of reading.",
        },
        vault: {
          type: "string",
          description: "Optional vault name or path substring.",
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "obsidian_screenshot",
    description:
      "Capture a pixel-accurate PNG screenshot of a specific plugin UI region (by CSS selector) or the full Obsidian window, returning both the saved PNG file path and inline image data.",
    inputSchema: {
      type: "object",
      properties: {
        selector: {
          type: "string",
          description: "Optional CSS selector of the plugin view/modal/element to screenshot. Omit to screenshot the entire Obsidian window.",
        },
        index: {
          type: "number",
          description: "0-based match index if selector matches multiple elements (default: 0).",
        },
        padding: {
          type: "number",
          description: "Extra padding in CSS pixels around the target element (default: 0).",
        },
        scrollIntoView: {
          type: "boolean",
          description: "Scroll the target element into view before capturing (default: true).",
        },
        outputPath: {
          type: "string",
          description: "Optional absolute file path where the PNG screenshot should be saved.",
        },
        inlineImage: {
          type: "boolean",
          description: "Include base64 PNG image directly in MCP response content (default: true).",
        },
        vault: {
          type: "string",
          description: "Optional vault name or path substring.",
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "obsidian_command",
    description:
      "List or execute registered Obsidian commands (for example, opening a plugin's custom view or modal after reloading it).",
    inputSchema: {
      type: "object",
      properties: {
        action: {
          type: "string",
          enum: ["list", "execute"],
          description: "'list' to search commands, or 'execute' to trigger a command by commandId.",
        },
        commandId: {
          type: "string",
          description: "Command ID to execute (e.g. 'my-plugin:open-view'). Required when action='execute'.",
        },
        filter: {
          type: "string",
          description: "Substring filter when action='list' (e.g. your plugin ID).",
        },
        vault: {
          type: "string",
          description: "Optional vault name or path substring.",
        },
      },
      additionalProperties: false,
    },
  },
];

async function executeTool(name, args = {}) {
  const opts = { vault: args.vault };

  switch (name) {
    case "obsidian_status": {
      const res = await requestInspector("GET", "/status", null, opts);
      const instances = listRegisteredInstances();
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ ...res.data, registeredVaultInstances: instances }, null, 2),
          },
        ],
        isError: !res.data.ok,
      };
    }

    case "obsidian_list_plugins": {
      const res = await requestInspector("GET", "/plugins", null, opts);
      return {
        content: [{ type: "text", text: JSON.stringify(res.data, null, 2) }],
        isError: !res.data.ok,
      };
    }

    case "obsidian_reload_plugin": {
      const res = await requestInspector(
        "POST",
        "/reload",
        {
          pluginId: args.pluginId,
          enableIfDisabled: args.enableIfDisabled,
          reloadCssSnippets: args.reloadCssSnippets,
        },
        opts
      );
      return {
        content: [{ type: "text", text: JSON.stringify(res.data, null, 2) }],
        isError: !res.data.ok,
      };
    }

    case "obsidian_get_workspace": {
      const res = await requestInspector("GET", "/workspace", null, opts);
      return {
        content: [{ type: "text", text: JSON.stringify(res.data, null, 2) }],
        isError: !res.data.ok,
      };
    }

    case "obsidian_inspect_dom": {
      const res = await requestInspector("POST", "/dom", args, opts);
      return {
        content: [{ type: "text", text: JSON.stringify(res.data, null, 2) }],
        isError: !res.data.ok,
      };
    }

    case "obsidian_inspect_css": {
      const res = await requestInspector("POST", "/css", args, opts);
      return {
        content: [{ type: "text", text: JSON.stringify(res.data, null, 2) }],
        isError: !res.data.ok,
      };
    }

    case "obsidian_get_logs": {
      if (args.clear) {
        const res = await requestInspector("POST", "/logs/clear", {}, opts);
        return {
          content: [{ type: "text", text: JSON.stringify(res.data, null, 2) }],
          isError: !res.data.ok,
        };
      }
      const res = await requestInspector("POST", "/logs", args, opts);
      return {
        content: [{ type: "text", text: JSON.stringify(res.data, null, 2) }],
        isError: !res.data.ok,
      };
    }

    case "obsidian_screenshot": {
      const returnBase64 = args.inlineImage !== false;
      const res = await requestInspector(
        "POST",
        "/screenshot",
        {
          selector: args.selector,
          index: args.index,
          padding: args.padding,
          scrollIntoView: args.scrollIntoView,
          outputPath: args.outputPath,
          returnBase64,
        },
        opts
      );

      if (!res.data.ok) {
        return {
          content: [{ type: "text", text: JSON.stringify(res.data, null, 2) }],
          isError: true,
        };
      }

      const { base64, ...meta } = res.data;
      const content = [{ type: "text", text: JSON.stringify(meta, null, 2) }];
      if (base64 && returnBase64) {
        content.push({
          type: "image",
          data: base64,
          mimeType: "image/png",
        });
      }
      return { content, isError: false };
    }

    case "obsidian_command": {
      const res = await requestInspector("POST", "/command", args, opts);
      return {
        content: [{ type: "text", text: JSON.stringify(res.data, null, 2) }],
        isError: !res.data.ok,
      };
    }

    default:
      return {
        content: [{ type: "text", text: `Unknown tool: ${name}` }],
        isError: true,
      };
  }
}

let useContentLengthFraming = false;

function sendMessage(msg) {
  const json = JSON.stringify(msg);
  if (useContentLengthFraming) {
    const byteLen = Buffer.byteLength(json, "utf8");
    process.stdout.write(`Content-Length: ${byteLen}\r\n\r\n${json}`);
  } else {
    process.stdout.write(`${json}\n`);
  }
}

async function handleRpcMessage(msg) {
  if (!msg || typeof msg !== "object") return;

  const { id, method, params } = msg;
  const isNotification = id === undefined || id === null;

  try {
    if (method === "initialize") {
      const requested = params && params.protocolVersion;
      const negotiated = SUPPORTED_PROTOCOLS.has(requested) ? requested : "2024-11-05";
      sendMessage({
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: negotiated,
          capabilities: {
            tools: {},
          },
          serverInfo: SERVER_INFO,
        },
      });
      return;
    }

    if (method === "notifications/initialized" || isNotification) {
      return;
    }

    if (method === "ping") {
      sendMessage({ jsonrpc: "2.0", id, result: {} });
      return;
    }

    if (method === "tools/list") {
      sendMessage({
        jsonrpc: "2.0",
        id,
        result: { tools: TOOLS },
      });
      return;
    }

    if (method === "tools/call") {
      const toolName = params && params.name;
      const toolArgs = (params && params.arguments) || {};
      try {
        const result = await executeTool(toolName, toolArgs);
        sendMessage({ jsonrpc: "2.0", id, result });
      } catch (err) {
        sendMessage({
          jsonrpc: "2.0",
          id,
          result: {
            content: [
              {
                type: "text",
                text: err && err.message ? err.message : String(err),
              },
            ],
            isError: true,
          },
        });
      }
      return;
    }

    sendMessage({
      jsonrpc: "2.0",
      id,
      error: {
        code: -32601,
        message: `Method not found: ${method}`,
      },
    });
  } catch (err) {
    if (!isNotification) {
      sendMessage({
        jsonrpc: "2.0",
        id,
        error: {
          code: -32603,
          message: err && err.message ? err.message : "Internal error",
        },
      });
    }
  }
}

let rawBuffer = Buffer.alloc(0);

function processStdinBuffer() {
  while (rawBuffer.length > 0) {
    let offset = 0;
    while (
      offset < rawBuffer.length &&
      (rawBuffer[offset] === 0x20 ||
        rawBuffer[offset] === 0x09 ||
        rawBuffer[offset] === 0x0d ||
        rawBuffer[offset] === 0x0a)
    ) {
      offset++;
    }
    if (offset > 0) {
      rawBuffer = rawBuffer.subarray(offset);
    }
    if (rawBuffer.length === 0) break;

    const prefix = rawBuffer.subarray(0, Math.min(20, rawBuffer.length)).toString("ascii");
    if (/^content-length:/i.test(prefix)) {
      useContentLengthFraming = true;
      const headerEnd = rawBuffer.indexOf("\r\n\r\n");
      if (headerEnd === -1) break;
      const headerStr = rawBuffer.subarray(0, headerEnd).toString("ascii");
      const match = headerStr.match(/content-length:\s*(\d+)/i);
      if (!match) {
        rawBuffer = rawBuffer.subarray(headerEnd + 4);
        continue;
      }
      const bodyLen = parseInt(match[1], 10);
      const totalLen = headerEnd + 4 + bodyLen;
      if (rawBuffer.length < totalLen) break;

      const bodyStr = rawBuffer.subarray(headerEnd + 4, totalLen).toString("utf8");
      rawBuffer = rawBuffer.subarray(totalLen);
      try {
        const parsed = JSON.parse(bodyStr);
        void handleRpcMessage(parsed);
      } catch {
        // Ignore malformed frame
      }
    } else {
      const newlineIdx = rawBuffer.indexOf(0x0a);
      if (newlineIdx === -1) break;
      const line = rawBuffer.subarray(0, newlineIdx).toString("utf8").trim();
      rawBuffer = rawBuffer.subarray(newlineIdx + 1);
      if (!line) continue;
      try {
        const parsed = JSON.parse(line);
        void handleRpcMessage(parsed);
      } catch {
        // Ignore malformed line
      }
    }
  }
}

process.stdin.on("data", (chunk) => {
  rawBuffer = Buffer.concat([rawBuffer, chunk]);
  processStdinBuffer();
});

process.stdin.on("end", () => {
  process.exit(0);
});
