import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";

const DEFAULT_PORT = Number(process.env.OBSIDIAN_INSPECTOR_PORT || 27123);
const DEFAULT_HOST = process.env.OBSIDIAN_INSPECTOR_HOST || "127.0.0.1";
const DEFAULT_TOKEN = process.env.OBSIDIAN_INSPECTOR_TOKEN || "";

export function getRegistryFilePath() {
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

export function listRegisteredInstances() {
  const regPath = getRegistryFilePath();
  try {
    if (!fs.existsSync(regPath)) return [];
    const data = JSON.parse(fs.readFileSync(regPath, "utf8"));
    const list = Array.isArray(data.instances) ? data.instances : [];
    return list.filter((item) => isPidAlive(item.pid));
  } catch {
    return [];
  }
}

export function resolveEndpoint(vaultQuery) {
  if (process.env.OBSIDIAN_INSPECTOR_PORT) {
    return { host: DEFAULT_HOST, port: DEFAULT_PORT };
  }

  const instances = listRegisteredInstances();
  if (instances.length > 0) {
    if (vaultQuery) {
      const q = String(vaultQuery).toLowerCase();
      const matched = instances.find(
        (inst) =>
          (inst.vaultName && inst.vaultName.toLowerCase() === q) ||
          (inst.vaultPath && inst.vaultPath.toLowerCase().includes(q))
      );
      if (matched) {
        return { host: matched.host || DEFAULT_HOST, port: matched.port, instance: matched };
      }
    }
    const latest = [...instances].sort((a, b) =>
      String(b.updatedAt || "").localeCompare(String(a.updatedAt || ""))
    )[0];
    return { host: latest.host || DEFAULT_HOST, port: latest.port, instance: latest };
  }

  return { host: DEFAULT_HOST, port: DEFAULT_PORT };
}

export function requestInspector(method, endpointPath, body = null, options = {}) {
  const { host, port } = options.port
    ? { host: options.host || DEFAULT_HOST, port: Number(options.port) }
    : resolveEndpoint(options.vault);
  const timeoutMs = options.timeoutMs || 15000;
  const token = options.token ?? DEFAULT_TOKEN;

  return new Promise((resolve, reject) => {
    const payload = body !== null && body !== undefined ? JSON.stringify(body) : null;
    const headers = {
      Accept: "application/json",
    };
    if (payload !== null) {
      headers["Content-Type"] = "application/json; charset=utf-8";
      headers["Content-Length"] = Buffer.byteLength(payload);
    }
    if (token) {
      headers["Authorization"] = `Bearer ${token}`;
    }

    const req = http.request(
      {
        hostname: host,
        port,
        path: endpointPath,
        method,
        headers,
      },
      (res) => {
        const chunks = [];
        res.on("data", (chunk) => chunks.push(chunk));
        res.on("end", () => {
          const text = Buffer.concat(chunks).toString("utf8");
          try {
            const parsed = text ? JSON.parse(text) : {};
            resolve({ statusCode: res.statusCode || 200, data: parsed, host, port });
          } catch (err) {
            reject(
              new Error(
                `Invalid JSON response from Obsidian Inspector (${host}:${port}${endpointPath}): ${text.slice(0, 300)}`
              )
            );
          }
        });
      }
    );

    req.setTimeout(timeoutMs, () => {
      req.destroy(
        new Error(`Request to Obsidian Inspector (${host}:${port}${endpointPath}) timed out after ${timeoutMs}ms`)
      );
    });

    req.on("error", (err) => {
      if (err && err.code === "ECONNREFUSED") {
        reject(
          new Error(
            `Cannot connect to Obsidian Inspector at http://${host}:${port}. ` +
              `Make sure Obsidian is running and the "Obsidian Inspector" community plugin is enabled (Settings -> Community plugins).`
          )
        );
        return;
      }
      reject(err);
    });

    if (payload !== null) {
      req.write(payload);
    }
    req.end();
  });
}
