import { execFile, spawn } from "node:child_process"
import { randomBytes, randomUUID } from "node:crypto"
import { setTimeout } from "node:timers/promises"
import { promisify } from "node:util"

import { authSecret, baseURL } from "./settings.mjs"
import { checkAiMigration } from "./check-ai-migration.mjs"
import { checkPairMigration } from "./check-pair-migration.mjs"

const exec = promisify(execFile)
const containerName = `couples-e2e-${randomUUID()}`
const password = randomBytes(24).toString("hex")
let child
let interrupted = false

function stop() {
  interrupted = true
  child?.kill("SIGTERM")
}
process.once("SIGINT", stop)
process.once("SIGTERM", stop)

try {
  await exec(
    "docker",
    [
      "run",
      "--detach",
      "--rm",
      "--name",
      containerName,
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
  let ready = false
  for (let attempt = 0; attempt < 30 && !interrupted; attempt += 1) {
    try {
      await exec(
        "docker",
        ["exec", containerName, "pg_isready", "-U", "playwright"],
        { timeout: 5000 }
      )
      ready = true
      break
    } catch {
      await setTimeout(1000)
    }
  }
  if (!ready || interrupted) throw new Error("E2E_DATABASE_NOT_READY")

  const { stdout } = await exec("docker", ["port", containerName, "5432/tcp"])
  const binding = /^127\.0\.0\.1:(\d+)\s*$/.exec(stdout)
  if (!binding) throw new Error("E2E_DATABASE_PORT_INVALID")
  const databaseURL = `postgresql://playwright:${password}@127.0.0.1:${binding[1]}/couples_e2e_test`
  const env = {
    ...process.env,
    PLAYWRIGHT_FLOWS: "1",
    PLAYWRIGHT_FLOW_DATABASE_URL: databaseURL,
    DATABASE_URL: databaseURL,
  }

  await checkPairMigration(databaseURL)
  console.log("E2E_PAIR_MIGRATION_OK")
  await checkAiMigration(databaseURL)
  console.log("E2E_AI_MIGRATION_OK")
  await exec(process.execPath, ["scripts/migrate.mjs"], {
    env,
    timeout: 75_000,
  })
  console.log("E2E_DATABASE_READY: isolated PostgreSQL, migrations applied")
  // Не наследуем конфигурацию приложения и настоящие реквизиты провайдера.
  await exec(process.execPath, ["scripts/e2e/check-ai-access.ts"], {
    env: {
      PLAYWRIGHT_FLOWS: "1",
      PLAYWRIGHT_FLOW_DATABASE_URL: databaseURL,
      DATABASE_URL: databaseURL,
      BETTER_AUTH_URL: baseURL,
      BETTER_AUTH_SECRET: authSecret,
      YANDEX_CLIENT_ID: randomUUID(),
      YANDEX_CLIENT_SECRET: randomUUID(),
      TIMEWEB_AI_MODEL: "synthetic",
      TIMEWEB_AI_TOKEN: randomUUID(),
    },
    timeout: 60_000,
  })
  console.log("E2E_AI_ACCESS_OK")

  if (interrupted) throw new Error("E2E_INTERRUPTED")
  child = spawn(
    process.execPath,
    ["node_modules/@playwright/test/cli.js", "test", ...process.argv.slice(2)],
    { env, stdio: "inherit" }
  )
  process.exitCode = await new Promise((resolve, reject) => {
    child.once("error", reject)
    child.once("exit", (code) => resolve(code ?? 1))
  })
} catch {
  // Child process errors can include environment or command details.
  console.error(
    "E2E_RUN_FAILED: check Docker, PostgreSQL image, free port 3200 and Chromium"
  )
  process.exitCode = 1
} finally {
  // Docker can create the container even if its client times out before replying.
  try {
    await exec("docker", ["rm", "--force", containerName], {
      timeout: 15_000,
    })
    console.log("E2E_DATABASE_REMOVED")
  } catch (error) {
    if (
      typeof error?.stderr === "string" &&
      /No such container/i.test(error.stderr)
    ) {
      console.log("E2E_DATABASE_NOT_CREATED")
    } else {
      console.error(
        `E2E_DATABASE_CLEANUP_FAILED: docker rm -f ${containerName}`
      )
      process.exitCode = 1
    }
  }
  process.removeListener("SIGINT", stop)
  process.removeListener("SIGTERM", stop)
}
