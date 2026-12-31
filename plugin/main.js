"use strict";

const obsidian = require("obsidian");
const http = require("http");
const fs = require("fs");
const path = require("path");
const os = require("os");

const DEFAULT_SETTINGS = {
  port: 27123,
  maxLogs: 500,
  showStatusBar: true,
  authToken: "",
};

const KEY_STYLE_PROPS = [
  "display",
  "position",
  "visibility",
  "opacity",
  "width",
  "height",
  "min-width",
  "min-height",
  "max-width",
  "max-height",
  "padding",
  "margin",
  "border",
  "border-radius",
  "box-sizing",
  "flex-direction",
  "align-items",
  "justify-content",
  "flex-wrap",
  "gap",
  "grid-template-columns",
  "overflow",
  "overflow-x",
  "overflow-y",
  "color",
  "background-color",
  "font-family",
  "font-size",
  "font-weight",
  "line-height",
  "text-align",
  "z-index",
  "box-shadow",
  "transform",
];

function getRegistryPath() {
  return path.join(os.homedir(), ".obsidian-inspector", "instances.json");
}

function isPidAlive(pid) {
  if (!pid || typeof pid !== "number") return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err && err.code === "EPERM";
  }
}

function readRegistry() {
  const regPath = getRegistryPath();
  try {
    if (!fs.existsSync(regPath)) return { instances: [] };
    const raw = JSON.parse(fs.readFileSync(regPath, "utf8"));
    const list = Array.isArray(raw.instances) ? raw.instances : [];
    return { instances: list.filter((item) => isPidAlive(item.pid)) };
  } catch (_e) {
    return { instances: [] };
  }
}

function writeRegistry(updater) {
  const regPath = getRegistryPath();
  const dir = path.dirname(regPath);
  try {
    fs.mkdirSync(dir, { recursive: true });
    const current = readRegistry();
    const updated = updater(current.instances);
    fs.writeFileSync(regPath, JSON.stringify({ instances: updated }, null, 2), "utf8");
  } catch (_e) {
    // Non-fatal if home directory registry cannot be updated
  }
}

function formatLogArg(arg) {
  if (arg === null) return "null";
  if (arg === undefined) return "undefined";
  if (typeof arg === "string") return arg;
  if (typeof arg === "number" || typeof arg === "boolean" || typeof arg === "bigint") {
    return String(arg);
  }
  if (arg instanceof Error) {
    return arg.stack || `${arg.name}: ${arg.message}`;
  }
  if (typeof HTMLElement !== "undefined" && arg instanceof HTMLElement) {
    const id = arg.id ? `#${arg.id}` : "";
    const cls =
      typeof arg.className === "string" && arg.className.trim()
        ? "." + arg.className.trim().split(/\s+/).join(".")
        : "";
    return `<${arg.tagName.toLowerCase()}${id}${cls}>`;
  }
  try {
    const seen = new WeakSet();
    const json = JSON.stringify(arg, (_key, value) => {
      if (value instanceof Error) {
        return { name: value.name, message: value.message, stack: value.stack };
      }
      if (typeof value === "object" && value !== null) {
        if (seen.has(value)) return "[Circular]";
        seen.add(value);
      }
      return value;
    });
    return json && json.length > 4000 ? json.slice(0, 4000) + "...[truncated]" : String(json);
  } catch (_e) {
    return Object.prototype.toString.call(arg);
  }
}

function getElectronRemote() {
  const loaders = [
    () => require("@electron/remote"),
    () => {
      const el = require("electron");
      return el ? el.remote : null;
    },
  ];
  for (const load of loaders) {
    try {
      const remote = load();
      if (remote && typeof remote.getCurrentWindow === "function") {
        return remote;
      }
    } catch (_e) {
      // Try next loader
    }
  }
  return null;
}

function getWebFrame() {
  try {
    const el = require("electron");
    return el && el.webFrame ? el.webFrame : null;
  } catch (_e) {
    return null;
  }
}

function waitFrames(ms = 50) {
  return new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (!settled) {
        settled = true;
        resolve();
      }
    };
    // Always resolve on timer even when Obsidian window is occluded in background
    // (Chromium pauses requestAnimationFrame on occluded windows).
    setTimeout(done, ms);
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(() => {
        setTimeout(done, Math.min(ms, 25));
      });
    }
  });
}

function buildElementSelectorHint(el) {
  if (!el || !el.tagName) return "";
  const tag = el.tagName.toLowerCase();
  const id = el.id ? `#${el.id}` : "";
  const dataType = el.getAttribute && el.getAttribute("data-type");
  if (dataType) return `${tag}${id}[data-type="${dataType}"]`;
  const classes =
    typeof el.className === "string"
      ? el.className
          .trim()
          .split(/\s+/)
          .filter(Boolean)
          .slice(0, 3)
      : [];
  return `${tag}${id}${classes.length ? "." + classes.join(".") : ""}`;
}

class ObsidianInspectorSettingTab extends obsidian.PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display() {
    const { containerEl } = this;
    containerEl.empty();

    containerEl.createEl("h2", { text: "Obsidian Inspector Settings" });

    const activePort = this.plugin.activePort;
    const statusText = activePort
      ? `Running on http://127.0.0.1:${activePort}`
      : "Server is not running";
    containerEl.createEl("p", {
      text: `Status: ${statusText} | Captured logs: ${this.plugin.logs.length}`,
    });

    new obsidian.Setting(containerEl)
      .setName("Preferred Local Port")
      .setDesc(
        "Loopback port on 127.0.0.1 (default 27123). If busy in multi-vault setups, the next free port is used automatically."
      )
      .addText((text) =>
        text
          .setPlaceholder("27123")
          .setValue(String(this.plugin.settings.port))
          .onChange(async (value) => {
            const parsed = parseInt(value, 10);
            if (!Number.isNaN(parsed) && parsed >= 1024 && parsed <= 65535) {
              this.plugin.settings.port = parsed;
              await this.plugin.saveSettings();
            }
          })
      )
      .addButton((btn) =>
        btn.setButtonText("Restart Server").onClick(async () => {
          await this.plugin.restartServer();
          this.display();
          new obsidian.Notice(
            this.plugin.activePort
              ? `Obsidian Inspector listening on 127.0.0.1:${this.plugin.activePort}`
              : "Failed to bind Obsidian Inspector server"
          );
        })
      );

    new obsidian.Setting(containerEl)
      .setName("Max Console Log Buffer")
      .setDesc("Maximum number of console messages and errors retained in memory.")
      .addText((text) =>
        text
          .setPlaceholder("500")
          .setValue(String(this.plugin.settings.maxLogs))
          .onChange(async (value) => {
            const parsed = parseInt(value, 10);
            if (!Number.isNaN(parsed) && parsed >= 50 && parsed <= 5000) {
              this.plugin.settings.maxLogs = parsed;
              await this.plugin.saveSettings();
            }
          })
      );

    new obsidian.Setting(containerEl)
      .setName("Show Status Bar Indicator")
      .setDesc("Show active Inspector port in Obsidian's bottom status bar.")
      .addToggle((toggle) =>
        toggle.setValue(this.plugin.settings.showStatusBar).onChange(async (value) => {
          this.plugin.settings.showStatusBar = value;
          await this.plugin.saveSettings();
          this.plugin.updateStatusBar();
        })
      );
  }
}

module.exports = class ObsidianInspectorPlugin extends obsidian.Plugin {
  async onload() {
    this.logs = [];
    this.logSeq = 0;
    this.server = null;
    this.activePort = null;
    this.sockets = new Set();

    await this.loadSettings();
    this.installLogHooks();

    this.statusBarEl = this.addStatusBarItem();
    this.statusBarEl.addClass("obsidian-inspector-status");
    this.statusBarEl.addEventListener("click", () => {
      const errCount = this.logs.filter((l) => l.level === "error").length;
      new obsidian.Notice(
        this.activePort
          ? `Obsidian Inspector active on 127.0.0.1:${this.activePort} (${this.logs.length} logs, ${errCount} errors)`
          : "Obsidian Inspector server is offline"
      );
    });

    this.addSettingTab(new ObsidianInspectorSettingTab(this.app, this));

    this.addCommand({
      id: "show-status",
      name: "Show Inspector bridge status",
      callback: () => {
        new obsidian.Notice(
          this.activePort
            ? `Obsidian Inspector: http://127.0.0.1:${this.activePort}`
            : "Obsidian Inspector: server offline"
        );
      },
    });

    this.addCommand({
      id: "clear-captured-logs",
      name: "Clear captured console logs",
      callback: () => {
        this.logs = [];
        new obsidian.Notice("Obsidian Inspector: cleared captured logs");
      },
    });

    await this.startServer();
    this.updateStatusBar();
  }

  async onunload() {
    this.uninstallLogHooks();
    await this.stopServer();
  }

  async loadSettings() {
    this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
  }

  async saveSettings() {
    await this.saveData(this.settings);
  }

  getVaultPath() {
    const adapter = this.app && this.app.vault && this.app.vault.adapter;
    return adapter && typeof adapter.getBasePath === "function"
      ? adapter.getBasePath()
      : (adapter && adapter.basePath) || "";
  }

  updateStatusBar() {
    if (!this.statusBarEl) return;
    this.statusBarEl.empty();
    if (!this.settings.showStatusBar) {
      this.statusBarEl.style.display = "none";
      return;
    }
    this.statusBarEl.style.display = "";
    const dot = this.statusBarEl.createSpan({ cls: "obsidian-inspector-dot" });
    if (!this.activePort) dot.addClass("is-error");
    this.statusBarEl.createSpan({
      text: this.activePort ? `Inspector :${this.activePort}` : "Inspector offline",
    });
  }

  pushLog(level, source, message, stack) {
    this.logs.push({
      seq: ++this.logSeq,
      timestamp: new Date().toISOString(),
      level,
      source,
      message,
      stack: stack || undefined,
    });
    const max = this.settings.maxLogs || 500;
    if (this.logs.length > max) {
      this.logs.splice(0, this.logs.length - max);
    }
  }

  installLogHooks() {
    this._origConsole = {};
    this._wrappedConsole = {};
    const levels = ["log", "info", "warn", "error"];
    const self = this;

    for (const level of levels) {
      const orig = console[level];
      if (typeof orig !== "function") continue;
      this._origConsole[level] = orig;
      const wrapped = function (...args) {
        try {
          let stack;
          for (const a of args) {
            if (a instanceof Error && a.stack) {
              stack = a.stack;
              break;
            }
          }
          const msg = args.map(formatLogArg).join(" ");
          self.pushLog(level, "console", msg, stack);
        } catch (_e) {
          // Never break console logging
        }
        return orig.apply(console, args);
      };
      this._wrappedConsole[level] = wrapped;
      console[level] = wrapped;
    }

    this.registerDomEvent(window, "error", (evt) => {
      const err = evt.error;
      const loc = evt.filename ? ` (${evt.filename}:${evt.lineno}:${evt.colno})` : "";
      const msg = `${evt.message || "Uncaught Error"}${loc}`;
      const stack = err && err.stack ? err.stack : undefined;
      this.pushLog("error", "window.error", msg, stack);
    });

    this.registerDomEvent(window, "unhandledrejection", (evt) => {
      const reason = evt.reason;
      const msg = `Unhandled Promise Rejection: ${formatLogArg(reason)}`;
      const stack = reason instanceof Error ? reason.stack : undefined;
      this.pushLog("error", "unhandledrejection", msg, stack);
    });
  }

  uninstallLogHooks() {
    if (!this._origConsole || !this._wrappedConsole) return;
    for (const level of Object.keys(this._origConsole)) {
      if (console[level] === this._wrappedConsole[level]) {
        console[level] = this._origConsole[level];
      }
    }
    this._origConsole = null;
    this._wrappedConsole = null;
  }

  async restartServer() {
    await this.stopServer();
    await this.startServer();
    this.updateStatusBar();
  }

  async startServer() {
    const basePort = this.settings.port || 27123;
    for (let offset = 0; offset <= 10; offset++) {
      const candidatePort = basePort + offset;
      try {
        await this.tryListen(candidatePort);
        this.activePort = candidatePort;
        this.registerInstance();
        return;
      } catch (err) {
        if (!err || err.code !== "EADDRINUSE") {
          console.error("[Obsidian Inspector] Failed to start server:", err);
          break;
        }
      }
    }
    this.activePort = null;
  }

  tryListen(port) {
    return new Promise((resolve, reject) => {
      const server = http.createServer((req, res) => {
        this.handleRequest(req, res);
      });

      server.on("connection", (socket) => {
        this.sockets.add(socket);
        socket.on("close", () => this.sockets.delete(socket));
      });

      const onError = (err) => {
        server.removeListener("listening", onListening);
        reject(err);
      };
      const onListening = () => {
        server.removeListener("error", onError);
        this.server = server;
        resolve();
      };

      server.once("error", onError);
      server.once("listening", onListening);
      server.listen(port, "127.0.0.1");
    });
  }

  async stopServer() {
    const portToRemove = this.activePort;
    const vaultPath = this.getVaultPath();
    this.activePort = null;

    if (portToRemove || vaultPath) {
      writeRegistry((instances) =>
        instances.filter(
          (item) => !(item.vaultPath === vaultPath && item.port === portToRemove)
        )
      );
    }

    if (!this.server) return;
    const srv = this.server;
    this.server = null;

    if (typeof srv.closeAllConnections === "function") {
      srv.closeAllConnections();
    }
    for (const sock of this.sockets) {
      try {
        sock.destroy();
      } catch (_e) {
        // ignore
      }
    }
    this.sockets.clear();

    await new Promise((resolve) => {
      srv.close(() => resolve());
    });
  }

  registerInstance() {
    const vaultPath = this.getVaultPath();
    const vaultName = this.app.vault.getName();
    const entry = {
      vaultName,
      vaultPath,
      host: "127.0.0.1",
      port: this.activePort,
      pid: process.pid,
      version: this.manifest.version,
      updatedAt: new Date().toISOString(),
    };
    writeRegistry((instances) => {
      const filtered = instances.filter(
        (item) => item.vaultPath !== vaultPath && item.port !== entry.port
      );
      filtered.push(entry);
      return filtered;
    });
  }

  sendJson(res, statusCode, payload) {
    const body = JSON.stringify(payload);
    res.writeHead(statusCode, {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Length": Buffer.byteLength(body),
      "Cache-Control": "no-store",
    });
    res.end(body);
  }

  readJsonBody(req) {
    return new Promise((resolve, reject) => {
      const chunks = [];
      let size = 0;
      req.on("data", (chunk) => {
        size += chunk.length;
        if (size > 5 * 1024 * 1024) {
          reject(new Error("Request body too large"));
          req.destroy();
          return;
        }
        chunks.push(chunk);
      });
      req.on("end", () => {
        if (chunks.length === 0) {
          resolve({});
          return;
        }
        try {
          const text = Buffer.concat(chunks).toString("utf8").trim();
          resolve(text ? JSON.parse(text) : {});
        } catch (err) {
          reject(new Error(`Invalid JSON body: ${err.message}`));
        }
      });
      req.on("error", reject);
    });
  }

  async handleRequest(req, res) {
    try {
      if (this.settings.authToken) {
        const authHeader = req.headers["authorization"] || "";
        if (authHeader !== `Bearer ${this.settings.authToken}`) {
          return this.sendJson(res, 401, { ok: false, error: "Unauthorized" });
        }
      }

      const parsedUrl = new URL(req.url || "/", `http://127.0.0.1:${this.activePort || 27123}`);
      const pathname = parsedUrl.pathname;
      const method = (req.method || "GET").toUpperCase();

      if (method === "GET" && (pathname === "/" || pathname === "/status" || pathname === "/health")) {
        return this.sendJson(res, 200, this.getStatus());
      }

      if (method === "GET" && pathname === "/plugins") {
        return this.sendJson(res, 200, this.listPlugins());
      }

      if (method === "POST" && pathname === "/reload") {
        const body = await this.readJsonBody(req);
        if (body.pluginId === this.manifest.id) {
          this.sendJson(res, 200, {
            ok: true,
            pluginId: this.manifest.id,
            selfReloadScheduled: true,
            message: "Obsidian Inspector will reload itself in 50ms.",
          });
          setTimeout(async () => {
            await this.app.plugins.disablePlugin(this.manifest.id);
            await this.app.plugins.enablePlugin(this.manifest.id);
          }, 50);
          return;
        }
        const result = await this.reloadPlugin(body);
        return this.sendJson(res, result.ok ? 200 : 400, result);
      }

      if (method === "GET" && pathname === "/workspace") {
        return this.sendJson(res, 200, this.inspectWorkspace());
      }

      if (method === "POST" && pathname === "/command") {
        const body = await this.readJsonBody(req);
        const result = await this.handleCommandEndpoint(body);
        return this.sendJson(res, result.ok ? 200 : 400, result);
      }

      if (method === "POST" && pathname === "/dom") {
        const body = await this.readJsonBody(req);
        const result = this.inspectDom(body);
        return this.sendJson(res, result.ok ? 200 : 404, result);
      }

      if (method === "POST" && pathname === "/css") {
        const body = await this.readJsonBody(req);
        const result = this.inspectCss(body);
        return this.sendJson(res, result.ok ? 200 : 404, result);
      }

      if ((method === "GET" || method === "POST") && pathname === "/logs") {
        const params =
          method === "POST"
            ? await this.readJsonBody(req)
            : Object.fromEntries(parsedUrl.searchParams.entries());
        return this.sendJson(res, 200, this.queryLogs(params));
      }

      if (method === "POST" && pathname === "/logs/clear") {
        const cleared = this.logs.length;
        this.logs = [];
        return this.sendJson(res, 200, { ok: true, cleared, latestSeq: this.logSeq });
      }

      if (method === "POST" && pathname === "/screenshot") {
        const body = await this.readJsonBody(req);
        const result = await this.captureScreenshot(body);
        return this.sendJson(res, result.ok ? 200 : 400, result);
      }

      return this.sendJson(res, 404, {
        ok: false,
        error: `Unknown endpoint: ${method} ${pathname}`,
      });
    } catch (err) {
      return this.sendJson(res, 500, {
        ok: false,
        error: err && err.message ? err.message : String(err),
        stack: err && err.stack ? err.stack : undefined,
      });
    }
  }

  getStatus() {
    const activeFile = this.app.workspace.getActiveFile();
    const errorCount = this.logs.filter((l) => l.level === "error").length;
    const warnCount = this.logs.filter((l) => l.level === "warn").length;
    return {
      ok: true,
      pluginVersion: this.manifest.version,
      vaultName: this.app.vault.getName(),
      vaultPath: this.getVaultPath(),
      port: this.activePort,
      pid: process.pid,
      platform: process.platform,
      electronVersion: process.versions.electron || null,
      activeFile: activeFile ? activeFile.path : null,
      viewport: {
        width: window.innerWidth,
        height: window.innerHeight,
        devicePixelRatio: window.devicePixelRatio || 1,
      },
      logs: {
        buffered: this.logs.length,
        latestSeq: this.logSeq,
        errors: errorCount,
        warnings: warnCount,
      },
      enabledPluginsCount: this.app.plugins.enabledPlugins
        ? this.app.plugins.enabledPlugins.size
        : Object.keys(this.app.plugins.plugins || {}).length,
    };
  }

  listPlugins() {
    const manifests = this.app.plugins.manifests || {};
    const enabledSet = this.app.plugins.enabledPlugins || new Set();
    const loadedMap = this.app.plugins.plugins || {};
    const plugins = Object.keys(manifests)
      .sort()
      .map((id) => {
        const m = manifests[id];
        return {
          id,
          name: m.name,
          version: m.version,
          description: m.description,
          author: m.author,
          dir: m.dir,
          enabled: enabledSet.has(id),
          loaded: Boolean(loadedMap[id]),
        };
      });
    return { ok: true, count: plugins.length, plugins };
  }

  async reloadPlugin(body) {
    const pluginId = (body.pluginId || "").trim();
    const enableIfDisabled = body.enableIfDisabled !== false;
    const reloadCssSnippets = Boolean(body.reloadCssSnippets);

    if (!pluginId) {
      return { ok: false, error: "Missing required field: pluginId" };
    }

    const seqBefore = this.logSeq;

    if (typeof this.app.plugins.loadManifests === "function") {
      await this.app.plugins.loadManifests();
    }

    const manifest = this.app.plugins.manifests && this.app.plugins.manifests[pluginId];
    if (!manifest) {
      const available = Object.keys(this.app.plugins.manifests || {}).sort();
      return {
        ok: false,
        error: `Plugin "${pluginId}" not found in .obsidian/plugins.`,
        availablePlugins: available,
      };
    }

    const wasLoaded = Boolean(this.app.plugins.plugins && this.app.plugins.plugins[pluginId]);
    const wasEnabled =
      this.app.plugins.enabledPlugins && this.app.plugins.enabledPlugins.has(pluginId);

    try {
      if (wasLoaded || wasEnabled) {
        await this.app.plugins.disablePlugin(pluginId);
        await this.app.plugins.enablePlugin(pluginId);
      } else if (enableIfDisabled) {
        if (typeof this.app.plugins.enablePluginAndSave === "function") {
          await this.app.plugins.enablePluginAndSave(pluginId);
        } else {
          await this.app.plugins.enablePlugin(pluginId);
        }
      } else {
        return {
          ok: false,
          pluginId,
          error: `Plugin "${pluginId}" is currently disabled and enableIfDisabled=false.`,
        };
      }

      if (reloadCssSnippets && this.app.customCss && typeof this.app.customCss.readCssFolders === "function") {
        await this.app.customCss.readCssFolders();
      }

      await waitFrames(50);
    } catch (err) {
      this.pushLog(
        "error",
        "reload",
        `Error reloading plugin "${pluginId}": ${err.message || err}`,
        err.stack
      );
    }

    const isLoaded = Boolean(this.app.plugins.plugins && this.app.plugins.plugins[pluginId]);
    const logsDuringReload = this.logs.filter((l) => l.seq > seqBefore);
    const errorsDuringReload = logsDuringReload.filter((l) => l.level === "error");

    return {
      ok: isLoaded && errorsDuringReload.length === 0,
      pluginId,
      name: manifest.name,
      version: manifest.version,
      wasLoaded,
      loaded: isLoaded,
      latestSeq: this.logSeq,
      logsDuringReload,
    };
  }

  inspectWorkspace() {
    const leaves = [];
    const activeLeaf = this.app.workspace.activeLeaf;
    this.app.workspace.iterateAllLeaves((leaf) => {
      const view = leaf.view;
      const containerEl = leaf.containerEl || (view && view.containerEl);
      const r = containerEl ? containerEl.getBoundingClientRect() : null;
      const viewType = view && typeof view.getViewType === "function" ? view.getViewType() : "unknown";
      leaves.push({
        viewType,
        displayText:
          view && typeof view.getDisplayText === "function" ? view.getDisplayText() : "",
        isActive: leaf === activeLeaf,
        selector: `.workspace-leaf-content[data-type="${viewType}"]`,
        containerSelector: buildElementSelectorHint(containerEl),
        rect: r
          ? {
              x: Math.round(r.left),
              y: Math.round(r.top),
              width: Math.round(r.width),
              height: Math.round(r.height),
              visible: r.width > 0 && r.height > 0,
            }
          : null,
      });
    });

    const modals = Array.from(document.querySelectorAll(".modal-container .modal, .prompt")).map(
      (el) => {
        const r = el.getBoundingClientRect();
        return {
          selector: buildElementSelectorHint(el),
          title: (el.querySelector(".modal-title")?.textContent || "").trim(),
          rect: {
            x: Math.round(r.left),
            y: Math.round(r.top),
            width: Math.round(r.width),
            height: Math.round(r.height),
          },
        };
      }
    );

    const ribbonActions = Array.from(
      document.querySelectorAll(".side-dock-ribbon-action[aria-label]")
    ).map((el) => ({
      ariaLabel: el.getAttribute("aria-label"),
      selector: `.side-dock-ribbon-action[aria-label="${CSS.escape(el.getAttribute("aria-label") || "")}"]`,
    }));

    const statusBarItems = Array.from(document.querySelectorAll(".status-bar .status-bar-item")).map(
      (el) => ({
        selector: buildElementSelectorHint(el),
        text: (el.textContent || "").trim().slice(0, 120),
      })
    );

    return {
      ok: true,
      theme: document.body.classList.contains("theme-dark") ? "dark" : "light",
      bodyClasses: Array.from(document.body.classList),
      leaves,
      modals,
      ribbonActions,
      statusBarItems,
    };
  }

  async handleCommandEndpoint(body) {
    const action = body.action || (body.commandId ? "execute" : "list");
    const commandsMap = (this.app.commands && this.app.commands.commands) || {};

    if (action === "list") {
      const filter = (body.filter || "").toLowerCase();
      const commands = Object.values(commandsMap)
        .filter((cmd) => {
          if (!filter) return true;
          return (
            (cmd.id && cmd.id.toLowerCase().includes(filter)) ||
            (cmd.name && cmd.name.toLowerCase().includes(filter))
          );
        })
        .map((cmd) => ({ id: cmd.id, name: cmd.name }));
      return { ok: true, count: commands.length, commands };
    }

    const commandId = (body.commandId || "").trim();
    if (!commandId) {
      return { ok: false, error: "Missing commandId" };
    }
    if (!commandsMap[commandId]) {
      return {
        ok: false,
        error: `Command "${commandId}" not found.`,
      };
    }

    const seqBefore = this.logSeq;
    const executed = this.app.commands.executeCommandById(commandId);
    await waitFrames(50);
    return {
      ok: Boolean(executed),
      commandId,
      name: commandsMap[commandId].name,
      logsEmitted: this.logs.filter((l) => l.seq > seqBefore),
    };
  }

  serializeElement(el, options, depth) {
    const r = el.getBoundingClientRect();
    const attrs = {};
    if (el.attributes) {
      for (const attr of Array.from(el.attributes)) {
        if (attr.name === "class" || attr.name === "id") continue;
        attrs[attr.name] =
          attr.value.length > 300 ? attr.value.slice(0, 300) + "...[truncated]" : attr.value;
      }
    }

    let directText = "";
    for (const child of Array.from(el.childNodes || [])) {
      if (child.nodeType === Node.TEXT_NODE) {
        const t = (child.nodeValue || "").trim();
        if (t) directText += (directText ? " " : "") + t;
      }
    }
    if (directText.length > 300) directText = directText.slice(0, 300) + "...";

    const node = {
      tag: el.tagName.toLowerCase(),
      id: el.id || undefined,
      classes:
        typeof el.className === "string" && el.className.trim()
          ? el.className.trim().split(/\s+/)
          : [],
      attributes: Object.keys(attrs).length > 0 ? attrs : undefined,
      text: directText || undefined,
      rect: {
        x: Math.round(r.left),
        y: Math.round(r.top),
        width: Math.round(r.width),
        height: Math.round(r.height),
        visible: r.width > 0 && r.height > 0,
      },
      childElementCount: el.children ? el.children.length : 0,
    };

    if (options.includeStyles) {
      const cs = window.getComputedStyle(el);
      const propsToRead =
        Array.isArray(options.styleProps) && options.styleProps.length > 0
          ? options.styleProps
          : KEY_STYLE_PROPS;
      const styles = {};
      for (const prop of propsToRead) {
        const val = cs.getPropertyValue(prop).trim();
        if (val !== "" && val !== "none" && val !== "normal" && val !== "auto" && val !== "0px") {
          styles[prop] = val;
        } else if (
          prop === "display" ||
          prop === "position" ||
          prop === "width" ||
          prop === "height" ||
          prop === "opacity" ||
          prop === "visibility" ||
          (Array.isArray(options.styleProps) && options.styleProps.includes(prop))
        ) {
          styles[prop] = val;
        }
      }
      node.computedStyles = styles;
    }

    if (depth === 0 && options.includeOuterHTML) {
      const maxHtml = options.maxHtmlLength || 15000;
      const html = el.outerHTML || "";
      node.outerHTML = html.length > maxHtml ? html.slice(0, maxHtml) + "...[truncated]" : html;
    }

    if (depth < options.maxDepth && el.children && el.children.length > 0) {
      const childrenArr = Array.from(el.children);
      const limit = options.maxChildren || 30;
      node.children = childrenArr
        .slice(0, limit)
        .map((child) => this.serializeElement(child, options, depth + 1));
      if (childrenArr.length > limit) {
        node.truncatedChildren = childrenArr.length - limit;
      }
    }

    return node;
  }

  inspectDom(body) {
    const selector = (body.selector || "").trim();
    if (!selector) {
      return { ok: false, error: "Missing required field: selector" };
    }

    let matches;
    try {
      matches = Array.from(document.querySelectorAll(selector));
    } catch (err) {
      return { ok: false, error: `Invalid CSS selector "${selector}": ${err.message}` };
    }

    if (matches.length === 0) {
      return {
        ok: false,
        selector,
        matchCount: 0,
        error: `No DOM element matched selector "${selector}". Use workspace inspection to check active view selectors.`,
      };
    }

    const options = {
      maxDepth: typeof body.maxDepth === "number" ? Math.min(Math.max(body.maxDepth, 0), 10) : 3,
      maxChildren:
        typeof body.maxChildren === "number" ? Math.min(Math.max(body.maxChildren, 1), 100) : 30,
      includeStyles: body.includeStyles !== false,
      styleProps: Array.isArray(body.styleProps) ? body.styleProps : [],
      includeOuterHTML: Boolean(body.includeOuterHTML),
      maxHtmlLength: body.maxHtmlLength || 15000,
    };

    if (body.all) {
      const maxMatches = Math.min(matches.length, body.maxMatches || 10);
      return {
        ok: true,
        selector,
        matchCount: matches.length,
        elements: matches
          .slice(0, maxMatches)
          .map((el) => this.serializeElement(el, options, 0)),
      };
    }

    const index = typeof body.index === "number" ? body.index : 0;
    if (index < 0 || index >= matches.length) {
      return {
        ok: false,
        selector,
        matchCount: matches.length,
        error: `Requested index ${index}, but selector matched ${matches.length} element(s).`,
      };
    }

    return {
      ok: true,
      selector,
      matchCount: matches.length,
      index,
      element: this.serializeElement(matches[index], options, 0),
    };
  }

  inspectCss(body) {
    const selector = (body.selector || "").trim();
    if (!selector) {
      return { ok: false, error: "Missing required field: selector" };
    }

    let matches;
    try {
      matches = Array.from(document.querySelectorAll(selector));
    } catch (err) {
      return { ok: false, error: `Invalid CSS selector "${selector}": ${err.message}` };
    }

    if (matches.length === 0) {
      return { ok: false, selector, matchCount: 0, error: `No element matched "${selector}".` };
    }

    const index = typeof body.index === "number" ? body.index : 0;
    const el = matches[index];
    if (!el) {
      return {
        ok: false,
        selector,
        matchCount: matches.length,
        error: `Index ${index} out of bounds (matched ${matches.length}).`,
      };
    }

    const cs = window.getComputedStyle(el);
    const requestedProps =
      Array.isArray(body.props) && body.props.length > 0 ? body.props : KEY_STYLE_PROPS;
    const computed = {};
    for (const prop of requestedProps) {
      computed[prop] = cs.getPropertyValue(prop).trim();
    }

    const inlineStyle = el.getAttribute("style") || "";
    const matchedRules = [];

    if (body.matchedRules !== false) {
      for (const sheet of Array.from(document.styleSheets || [])) {
        let rules;
        try {
          rules = sheet.cssRules;
        } catch (_e) {
          continue;
        }
        if (!rules) continue;
        const source =
          sheet.href ||
          (sheet.ownerNode &&
            (sheet.ownerNode.id ||
              sheet.ownerNode.getAttribute?.("data-plugin-id") ||
              sheet.ownerNode.tagName?.toLowerCase())) ||
          "stylesheet";

        for (const rule of Array.from(rules)) {
          if (!rule.selectorText || !rule.style) continue;
          try {
            if (el.matches(rule.selectorText)) {
              const declarations = {};
              for (let i = 0; i < rule.style.length; i++) {
                const p = rule.style[i];
                const priority = rule.style.getPropertyPriority(p);
                declarations[p] =
                  rule.style.getPropertyValue(p).trim() + (priority ? ` !${priority}` : "");
              }
              matchedRules.push({
                selectorText: rule.selectorText,
                source,
                declarations,
              });
            }
          } catch (_e) {
            // Ignore selectors not supported by el.matches (e.g., pseudo-elements)
          }
        }
      }
    }

    const r = el.getBoundingClientRect();
    return {
      ok: true,
      selector,
      matchCount: matches.length,
      index,
      elementHint: buildElementSelectorHint(el),
      rect: {
        x: Math.round(r.left),
        y: Math.round(r.top),
        width: Math.round(r.width),
        height: Math.round(r.height),
      },
      inlineStyle: inlineStyle || undefined,
      computedStyles: computed,
      matchedRules: matchedRules.slice(-40),
    };
  }

  queryLogs(params) {
    let levels = params.levels;
    if (typeof levels === "string") {
      levels = levels
        .split(",")
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);
    }
    if (!Array.isArray(levels) || levels.length === 0) {
      levels = params.level ? [String(params.level).toLowerCase()] : ["error", "warn"];
    }
    const includeAll = levels.includes("all");
    const levelSet = new Set(levels);

    const sinceSeq = Number(params.sinceSeq || 0);
    const search = (params.search || "").toLowerCase();
    const limit = Math.min(Math.max(Number(params.limit || 100), 1), 1000);

    const filtered = this.logs.filter((entry) => {
      if (entry.seq <= sinceSeq) return false;
      if (!includeAll && !levelSet.has(entry.level)) return false;
      if (search) {
        const hay = `${entry.message}\n${entry.stack || ""}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });

    const entries = filtered.slice(-limit);
    return {
      ok: true,
      totalMatched: filtered.length,
      returned: entries.length,
      latestSeq: this.logSeq,
      entries,
    };
  }

  async captureScreenshot(body) {
    const remote = getElectronRemote();
    if (!remote) {
      return {
        ok: false,
        error: "Electron remote module is unavailable in this Obsidian runtime.",
      };
    }

    const win = remote.getCurrentWindow();
    const wc = remote.getCurrentWebContents();
    if (!win || !wc) {
      return { ok: false, error: "Unable to access Obsidian BrowserWindow / WebContents." };
    }

    if (typeof win.isMinimized === "function" && win.isMinimized()) {
      win.restore();
      await waitFrames(120);
    }

    const selector = (body.selector || "").trim();
    const padding = typeof body.padding === "number" ? Math.max(0, body.padding) : 0;
    const webFrame = getWebFrame();
    const zoomFactor =
      webFrame && typeof webFrame.getZoomFactor === "function" ? webFrame.getZoomFactor() : 1;

    let captureRect = null;
    let cssRect = null;

    if (selector) {
      let matches;
      try {
        matches = Array.from(document.querySelectorAll(selector));
      } catch (err) {
        return { ok: false, error: `Invalid CSS selector "${selector}": ${err.message}` };
      }
      if (matches.length === 0) {
        return {
          ok: false,
          selector,
          error: `No DOM element matched selector "${selector}".`,
        };
      }
      const index = typeof body.index === "number" ? body.index : 0;
      const el = matches[index];
      if (!el) {
        return {
          ok: false,
          selector,
          matchCount: matches.length,
          error: `Requested index ${index}, matched ${matches.length} element(s).`,
        };
      }

      if (body.scrollIntoView !== false && typeof el.scrollIntoView === "function") {
        el.scrollIntoView({ block: "nearest", inline: "nearest" });
        await waitFrames(50);
      }

      const r = el.getBoundingClientRect();
      const cs = window.getComputedStyle(el);
      if (r.width <= 0 || r.height <= 0) {
        return {
          ok: false,
          selector,
          error: `Matched element has zero visible size (${Math.round(r.width)}x${Math.round(r.height)}).`,
          computedDisplay: cs.display,
          computedVisibility: cs.visibility,
        };
      }

      const left = Math.max(0, r.left - padding);
      const top = Math.max(0, r.top - padding);
      const right = Math.min(window.innerWidth, r.right + padding);
      const bottom = Math.min(window.innerHeight, r.bottom + padding);
      const width = right - left;
      const height = bottom - top;

      if (width <= 0 || height <= 0) {
        return {
          ok: false,
          selector,
          error: "Element is completely outside the visible Obsidian viewport.",
          elementRect: {
            x: Math.round(r.left),
            y: Math.round(r.top),
            width: Math.round(r.width),
            height: Math.round(r.height),
          },
          viewport: { width: window.innerWidth, height: window.innerHeight },
        };
      }

      cssRect = {
        x: Math.round(left),
        y: Math.round(top),
        width: Math.round(width),
        height: Math.round(height),
      };

      captureRect = {
        x: Math.max(0, Math.round(left * zoomFactor)),
        y: Math.max(0, Math.round(top * zoomFactor)),
        width: Math.max(1, Math.round(width * zoomFactor)),
        height: Math.max(1, Math.round(height * zoomFactor)),
      };
    }

    const nativeImg = captureRect ? await wc.capturePage(captureRect) : await wc.capturePage();
    if (!nativeImg || nativeImg.isEmpty()) {
      return {
        ok: false,
        error:
          "Captured image was empty. Ensure the Obsidian window is open and visible on screen.",
      };
    }

    const pngBuffer = nativeImg.toPNG();
    const imgSize = nativeImg.getSize();

    let filePath = body.outputPath ? path.resolve(body.outputPath) : "";
    if (!filePath) {
      const outDir = path.join(os.tmpdir(), "obsidian-inspector");
      fs.mkdirSync(outDir, { recursive: true });
      filePath = path.join(outDir, `obsidian-${Date.now()}.png`);
    } else {
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
    }
    fs.writeFileSync(filePath, pngBuffer);

    return {
      ok: true,
      selector: selector || null,
      filePath,
      width: imgSize.width,
      height: imgSize.height,
      byteLength: pngBuffer.length,
      cssRect,
      base64: body.returnBase64 !== false ? pngBuffer.toString("base64") : undefined,
    };
  }
};
