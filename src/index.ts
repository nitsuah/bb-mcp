#!/usr/bin/env node
/**
 * blackboard-learn-mcp — MCP server entry point
 *
 * Transport: HTTP Streamable (default, port 3100) or stdio (--stdio flag,
 * for Claude Desktop / Cursor integration).
 *
 * Extra HTTP endpoints (not MCP):
 *   GET /health   — liveness probe
 *   GET /metrics  — Prometheus text format
 */

import "dotenv/config";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { buildProviderManifest } from "./manifest.js";
import { SERVER_NAME, SERVER_VERSION } from "./constants.js";
import {
  buildDoctorReport,
  formatDoctorReport,
  formatProbeReport,
  formatToolCatalog,
  getCliHelpText,
  getManifestBaseUrl,
  parseCliCommand,
  runBlackboardProbe,
} from "./cli.js";
import { buildServer } from "./server.js";
import { startHttpServer } from "./http-server.js";

// ── stdio mode (Claude Desktop, Cursor) ──────────────────────────────────

async function startStdioServer(): Promise<void> {
  await import("./config.js");
  const server = buildServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

// ── Entrypoint ────────────────────────────────────────────────────────────

const command = parseCliCommand(process.argv.slice(2));

switch (command.mode) {
  case "help":
    console.log(getCliHelpText());
    break;
  case "version":
    console.log(`${SERVER_NAME} v${SERVER_VERSION}`);
    break;
  case "manifest": {
    const manifest = buildProviderManifest(getManifestBaseUrl(command.baseUrl));
    console.log(JSON.stringify(manifest, null, command.json ? 2 : 0));
    break;
  }
  case "tools": {
    if (command.json) {
      const manifest = buildProviderManifest(
        getManifestBaseUrl(command.baseUrl),
      );
      console.log(JSON.stringify(manifest.tools, null, 2));
    } else {
      console.log(formatToolCatalog(command.baseUrl));
    }
    break;
  }
  case "doctor": {
    const report = buildDoctorReport();
    if (command.json) {
      console.log(JSON.stringify(report, null, 2));
    } else {
      console.log(formatDoctorReport(report));
    }
    break;
  }
  case "probe": {
    const report = await runBlackboardProbe();
    if (command.json) {
      console.log(JSON.stringify(report, null, 2));
    } else {
      console.log(formatProbeReport(report));
    }

    if (!report.blackboard.api) {
      process.exitCode = 1;
    }
    break;
  }
  case "server": {
    const runner = command.useStdio ? startStdioServer : startHttpServer;
    runner().catch((err) => {
      console.error("Fatal:", err);
      process.exit(1);
    });
    break;
  }
}
