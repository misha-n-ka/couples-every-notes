import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"

const image = `sha256:${"a".repeat(64)}`

function run(scenario: string, imageId?: string) {
  const directory = mkdtempSync(join(tmpdir(), "couples-e2e-test-"))
  const logPath = join(directory, "docker.jsonl")
  try {
    writeFileSync(
      join(directory, "docker"),
      `#!${process.execPath}
const fs = require('node:fs')
const args = process.argv.slice(2)
fs.appendFileSync(process.env.FAKE_DOCKER_LOG, JSON.stringify(args) + '\\n')
if (args[0] === 'image') {
  if (process.env.FAKE_SCENARIO === 'missing') process.exit(1)
  console.log(process.env.PLAYWRIGHT_IMAGE)
} else if (args[0] === 'port') {
  console.log('127.0.0.1:54321')
} else if (args[0] === 'run' && args.includes('--pull=never')) {
  if (process.env.FAKE_SCENARIO === 'app-fail') process.exit(1)
} else if (args[0] === 'run' && process.env.FAKE_SCENARIO === 'db-fail') {
  process.exit(1)
}
`,
      { mode: 0o700 }
    )
    const result = spawnSync(
      process.execPath,
      ["scripts/e2e/production.mjs", "guest"],
      {
        encoding: "utf8",
        timeout: 10_000,
        env: {
          ...process.env,
          PATH: `${directory}:${process.env.PATH ?? ""}`,
          FAKE_DOCKER_LOG: logPath,
          FAKE_SCENARIO: scenario,
          PLAYWRIGHT_IMAGE: imageId ?? "",
        },
      }
    )
    const calls = readFileSync(logPath, "utf8")
      .trim()
      .split("\n")
      .filter(Boolean)
      .map((line): string[] => JSON.parse(line))
    return { result, calls }
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
}

function assertOwnCleanup(calls: string[][]) {
  const cleanup = calls.filter(
    (args) => args[0] === "rm" || (args[0] === "network" && args[1] === "rm")
  )
  assert.equal(cleanup.length, 3)
  const names = cleanup.map((args) => args.at(-1))
  const app = names[0]?.match(/^couples-e2e-app-([\da-f-]{36})$/)
  assert.ok(app)
  assert.equal(names[1], `couples-e2e-db-${app[1]}`)
  assert.equal(names[2], `couples-e2e-${app[1]}`)
}

test("production runner refuses missing and invalid image IDs", () => {
  for (const invalid of [
    undefined,
    "couples-dashboard:latest",
    `sha256:${"A".repeat(64)}`,
  ]) {
    const { result, calls } = run("invalid", invalid)
    assert.equal(result.status, 1)
    assert.match(result.stderr, /E2E_INPUT_INVALID/)
    assert.equal(
      calls.some((args) => args[0] === "image"),
      false
    )
    assert.equal(
      calls.some((args) => args[0] === "run"),
      false
    )
    assertOwnCleanup(calls)
  }
})

test("production runner rejects missing local image before creating services", () => {
  const { result, calls } = run("missing", image)
  assert.equal(result.status, 1)
  assert.match(result.stderr, /E2E_IMAGE_UNAVAILABLE/)
  assert.equal(
    calls.some(
      (args) =>
        args[0] === "run" || (args[0] === "network" && args[1] === "create")
    ),
    false
  )
  assertOwnCleanup(calls)
})

test("partial database startup failure cleans only the run's resources", () => {
  const { result, calls } = run("db-fail", image)
  assert.equal(result.status, 1)
  assert.match(result.stderr, /E2E_DATABASE_START_FAILED/)
  assert.equal(calls.filter((args) => args[0] === "run").length, 1)
  assertOwnCleanup(calls)
})

test("application startup failure does not fall back to a dev server", () => {
  const { result, calls } = run("app-fail", image)
  assert.equal(result.status, 1)
  assert.match(result.stderr, /E2E_APP_START_FAILED/)
  assert.doesNotMatch(
    result.stdout + result.stderr,
    /E2E_PRODUCTION_READY|next dev/
  )
  const app = calls.find(
    (args) => args[0] === "run" && args.includes("--pull=never")
  )
  assert.ok(app)
  assert.ok(app.includes(image))
  assert.equal(
    app.at(-1),
    "node scripts/migrate.mjs && HOSTNAME=0.0.0.0 PORT=3000 exec node server.js"
  )
  assertOwnCleanup(calls)
})
