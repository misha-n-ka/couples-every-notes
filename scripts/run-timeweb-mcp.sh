#!/bin/sh
set +x
set -eu

COUPLES_MCP_DATABASE_URL="$(
  node --env-file=.env.mcp-timeweb --input-type=module <<'NODE'
import { execFileSync } from "node:child_process"

const connection = URL.parse(process.env.COUPLES_MCP_DATABASE_URL ?? "")
if (!connection || !["postgres:", "postgresql:"].includes(connection.protocol)) {
  console.error("Set COUPLES_MCP_DATABASE_URL in .env.mcp-timeweb")
  process.exit(1)
}

const service = process.env.COUPLES_MCP_KEYCHAIN_SERVICE
if (service) {
  try {
    const password = execFileSync(
      "/usr/bin/security",
      ["find-generic-password", "-s", service, "-a", decodeURIComponent(connection.username), "-w"],
      { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }
    ).replace(/\n$/, "")
    if (!password) throw new Error("Empty Keychain password")
    connection.password = encodeURIComponent(password)
  } catch {
    console.error("Cannot read the PostgreSQL password from macOS Keychain. Check the item name, account and access.")
    process.exit(1)
  }
}

process.stdout.write(connection.href)
NODE
)"
export COUPLES_MCP_DATABASE_URL

exec node --env-file=.env.mcp-timeweb "$(command -v npx)" -y @bytebase/dbhub@1.6.0 \
  --transport stdio --config .codex/timeweb-mcp.toml
