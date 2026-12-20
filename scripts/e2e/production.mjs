import { execFile, spawn } from "node:child_process"
import { randomBytes, randomUUID } from "node:crypto"
import { setTimeout } from "node:timers/promises"
import { promisify } from "node:util"

import { authSecret, baseURL, pairOwnerEmail } from "./settings.mjs"
import { startMailpit } from "./mailpit.mjs"

const exec = promisify(execFile)
const runId = randomUUID()
const network = `couples-e2e-${runId}`
const database = `couples-e2e-db-${runId}`
const application = `couples-e2e-app-${runId}`
const password = randomBytes(24).toString("hex")
const image = process.env.PLAYWRIGHT_IMAGE
const suite = process.argv[2]
const mailbox = suite === "flows" ? `couples-e2e-mail-${runId}` : null
let child
let interrupted = false
let stage = "E2E_INPUT_INVALID"

function stop() {
  interrupted = true
  child?.kill("SIGTERM")
}

async function remove(kind, name) {
  try {
    const args =
      kind === "network" ? ["network", "rm", name] : ["rm", "--force", name]
    await exec("docker", args, { timeout: 15_000 })
  } catch (error) {
    const message = typeof error?.stderr === "string" ? error.stderr : ""
    if (!/No such (container|network)/i.test(message)) {
      console.error(`E2E_CLEANUP_FAILED: ${kind} ${name}`)
      process.exitCode = 1
    }
  }
}

process.once("SIGINT", stop)
process.once("SIGTERM", stop)

try {
  if (
    !/^sha256:[a-f0-9]{64}$/.test(image ?? "") ||
    !["guest", "flows"].includes(suite)
  ) {
    throw new Error(stage)
  }
  stage = "E2E_IMAGE_UNAVAILABLE"
  const inspected = await exec(
    "docker",
    ["image", "inspect", "--format", "{{.Id}}", image],
    { timeout: 15_000 }
  )
  if (inspected.stdout.trim() !== image) throw new Error(stage)

  stage = "E2E_NETWORK_FAILED"
  await exec("docker", ["network", "create", network], { timeout: 30_000 })
  if (interrupted) throw new Error("E2E_INTERRUPTED")

  stage = "E2E_DATABASE_START_FAILED"
  await exec(
    "docker",
    [
      "run",
      "--detach",
      "--rm",
      "--name",
      database,
      "--network",
      network,
      "--network-alias",
      "db",
      "--publish",
      "127.0.0.1::5432",
      "--env",
      "POSTGRES_DB=couples_e2e_test",
      "--env",
      "POSTGRES_USER=playwright",
      "--env",
      "POSTGRES_PASSWORD",
      "postgres:17.12-bookworm",
    ],
    { env: { ...process.env, POSTGRES_PASSWORD: password }, timeout: 120_000 }
  )

  stage = "E2E_DATABASE_NOT_READY"
  let databaseReady = false
  for (let attempt = 0; attempt < 30 && !interrupted; attempt += 1) {
    try {
      await exec(
        "docker",
        [
          "exec",
          database,
          "pg_isready",
          "-h",
          "127.0.0.1",
          "-U",
          "playwright",
          "-d",
          "couples_e2e_test",
        ],
        { timeout: 5000 }
      )
      databaseReady = true
      break
    } catch {
      await setTimeout(1000)
    }
  }
  if (!databaseReady || interrupted) throw new Error(stage)
  const { stdout: binding } = await exec(
    "docker",
    ["port", database, "5432/tcp"],
    { timeout: 15_000 }
  )
  const port = /^127\.0\.0\.1:(\d+)\s*$/.exec(binding)?.[1]
  if (!port) throw new Error("E2E_DATABASE_PORT_INVALID")
  const hostDatabaseURL = `postgresql://playwright:${password}@127.0.0.1:${port}/couples_e2e_test`
  const containerDatabaseURL = `postgresql://playwright:${password}@db:5432/couples_e2e_test`

  stage = "E2E_APP_START_FAILED"
  const appEnv = {
    ...process.env,
    DATABASE_URL: containerDatabaseURL,
    BETTER_AUTH_URL: baseURL,
    PAIR_OWNER_EMAIL: pairOwnerEmail,
    BETTER_AUTH_SECRET: authSecret,
    YANDEX_CLIENT_ID: "playwright-test-only",
    YANDEX_CLIENT_SECRET: "playwright-test-only",
  }
  await exec(
    "docker",
    [
      "run",
      "--detach",
      "--rm",
      "--pull=never",
      "--name",
      application,
      "--network",
      network,
      "--publish",
      "127.0.0.1:3200:3000",
      ...(mailbox
        ? [
            "--publish",
            "127.0.0.1::8025",
            "--env",
            "SMTP_MODE=mailpit",
            "--env",
            "SMTP_HOST=127.0.0.1",
            "--env",
            "SMTP_PORT=1025",
            "--env",
            "SMTP_FROM=notes@example.invalid",
          ]
        : []),
      "--env",
      "DATABASE_URL",
      "--env",
      "BETTER_AUTH_URL",
      "--env",
      "PAIR_OWNER_EMAIL",
      "--env",
      "BETTER_AUTH_SECRET",
      "--env",
      "YANDEX_CLIENT_ID",
      "--env",
      "YANDEX_CLIENT_SECRET",
      image,
      "sh",
      "-c",
      "node scripts/migrate.mjs && HOSTNAME=0.0.0.0 PORT=3000 exec node server.js",
    ],
    { env: appEnv, timeout: 30_000 }
  )

  stage = "E2E_MAIL_START_FAILED"
  const mailEnv = mailbox ? await startMailpit(mailbox, application) : {}
  stage = "E2E_APP_NOT_READY"
  let appReady = false
  for (let attempt = 0; attempt < 120 && !interrupted; attempt += 1) {
    try {
      const state = await exec(
        "docker",
        ["inspect", "--format", "{{.State.Running}}", application],
        { timeout: 5000 }
      )
      if (state.stdout.trim() !== "true") throw new Error("E2E_APP_EXITED")
    } catch {
      stage = "E2E_APP_EXITED"
      throw new Error(stage)
    }
    try {
      const response = await fetch(`${baseURL}/api/health`, {
        signal: AbortSignal.timeout(1000),
      })
      if (response.ok) {
        appReady = true
        break
      }
    } catch {
      // Server may still be applying migrations.
    }
    await setTimeout(1000)
  }
  if (!appReady || interrupted) throw new Error(stage)
  console.log(`E2E_PRODUCTION_READY: ${image}`)

  child = spawn(
    process.execPath,
    ["node_modules/@playwright/test/cli.js", "test", ...process.argv.slice(3)],
    {
      stdio: "inherit",
      env: {
        ...process.env,
        ...mailEnv,
        PLAYWRIGHT_PRODUCTION: "1",
        PLAYWRIGHT_FLOWS: suite === "flows" ? "1" : "0",
        PLAYWRIGHT_FLOW_DATABASE_URL: hostDatabaseURL,
      },
    }
  )
  process.exitCode = await new Promise((resolve, reject) => {
    child.once("error", reject)
    child.once("exit", (code) => resolve(code ?? 1))
  })
} catch {
  console.error(interrupted ? "E2E_INTERRUPTED" : stage)
  process.exitCode = 1
} finally {
  if (mailbox) await remove("container", mailbox)
  await remove("container", application)
  await remove("container", database)
  await remove("network", network)
  process.removeListener("SIGINT", stop)
  process.removeListener("SIGTERM", stop)
}
