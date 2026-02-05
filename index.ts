#!/usr/bin/env bun

import path from "path";
import fs from "fs";
import { Watcher } from "./watcher";
import type { ServerWebSocket } from "bun";
import { spawn } from "child_process";

function openInBrowser(url: string) {
  const platform = process.platform;
  if (platform === "darwin") {
    spawn("open", [url]);
  } else if (platform === "win32") {
    spawn("cmd", ["/c", "start", url]);
  } else {
    spawn("xdg-open", [url]);
  }
}
const rawArgs = process.argv.slice(2);
if (rawArgs.includes("--help")) {
  console.log(`
Usage:
  livex [path] [port] [--open]

Examples:
  livex
  livex ./public
  livex ./public 4000
  livex --open
`);
  process.exit(0);
}
const shouldOpen = rawArgs.includes("--open");
const args = rawArgs.filter((arg) => !arg.startsWith("--"));
const rootDir = args[0] ? path.resolve(args[0]) : process.cwd();
const port = args[1] ? Number(args[1]) : 3000;

if (!fs.existsSync(rootDir)) {
  console.error("Path does not exist", rootDir);
  process.exit(1);
}
if (!fs.statSync(rootDir).isDirectory()) {
  console.error("Path is not a directory:", rootDir);
  process.exit(1);
}
const clients = new Set<ServerWebSocket<undefined>>();
const watcher = new Watcher(rootDir);

watcher.on("change", (file: string) => {
  if (file.includes("node_modules") || file.includes(".git")) return;

  if (!file.match(/\.(html|css|js)$/)) return;
  for (const ws of clients) {
    ws.send("reload");
  }
});

Bun.serve({
  port,
  fetch(req, server) {
    if (server.upgrade(req)) return;

    const url = new URL(req.url);
    const requestedPath = url.pathname === "/" ? "/index.html" : url.pathname;
    const resolvedPath = path.resolve(rootDir, "." + requestedPath);

    if (!resolvedPath.startsWith(rootDir)) {
      return new Response("Forbidden", { status: 403 });
    }

    if (!fs.existsSync(resolvedPath)) {
      return new Response("Not Found", { status: 404 });
    }

    // HTML → inject websocket
    if (resolvedPath.endsWith(".html")) {
      let html = fs.readFileSync(resolvedPath, "utf8");

      if (!html.includes("__livex_ws__")) {
        html += `
<script>
  if (!window.__livex_ws__) {
    window.__livex_ws__ = new WebSocket("ws://localhost:${port}");
    window.__livex_ws__.onmessage = () => location.reload();
  }
</script>
`;
      }

      return new Response(html, {
        headers: { "Content-Type": "text/html" },
      });
    }

    // other files (css, js, images, etc.)
    return new Response(fs.readFileSync(resolvedPath));
  },
  websocket: {
    open(ws) {
      clients.add(ws);
    },
    close(ws) {
      clients.delete(ws);
    },
    message: function (
      ws: ServerWebSocket<undefined>,
      message: string | Buffer<ArrayBuffer>,
    ): void | Promise<void> {},
  },
});

process.on("SIGINT", () => {
  console.log("\n Stopping Livex...");
  watcher.stop();
  process.exit(0);
});
console.log("");
console.log("Livex started");
console.log("Watching:", rootDir);
console.log(`http://localhost:${port}`);
console.log("");

if (shouldOpen) {
  openInBrowser(`http://localhost:${port}`);
}

process.stdin.setRawMode(true);
process.stdin.resume();
process.stdin.setEncoding("utf8");
process.stdin.on("data", (key) => {
  if (key === "\u0003") {
    process.emit("SIGINT");
  }
  if (key === "r") {
    console.log("🔄 Manual reload (r pressed)");
    for (const ws of clients) {
      ws.send("reload");
    }
  }
});
