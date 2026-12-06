import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { readFileSync } from "node:fs"
import { parseEnv } from "node:util"

const host = "127.0.0.1"
const dev = {
  file: ".env.local",
  db: "couples_dev",
  dbPort: "5432",
  passwordKey: "PG_DEV_PASSWORD",
  appPort: 3000,
  smtpPort: "1025",
  mailPort: 8025,
  nodeEnv: "development",
}
const test = {
  file: ".env.phase2-test",
  db: "couples_test",
  dbPort: "55432",
  passwordKey: "PG_TEST_PASSWORD",
  appPort: 3100,
  smtpPort: "11025",
  mailPort: 18025,
  nodeEnv: "test",
}

function required(env, key) {
  if (!env[key]?.trim()) throw new Error(`Заполните ${key}`)
  return env[key]
}

function validate(env, target) {
  const password = required(env, target.passwordKey)
  const dsn = required(env, "DATABASE_URL")
  const database = URL.parse(dsn)
  let dsnPassword
  try {
    dsnPassword = decodeURIComponent(database?.password ?? "")
  } catch {
    throw new Error("Неверное кодирование пароля в DATABASE_URL")
  }
  if (
    !database ||
    !["postgres:", "postgresql:"].includes(database.protocol) ||
    database.hostname !== host ||
    database.port !== target.dbPort ||
    database.pathname !== `/${target.db}` ||
    database.username !== target.db ||
    dsnPassword !== password ||
    /[?#\s]/u.test(dsn)
  ) {
    throw new Error(`DATABASE_URL не соответствует ${target.file}`)
  }

  const expected = {
    BETTER_AUTH_URL: `http://${host}:${target.appPort}`,
    ...(target === test
      ? {
          SMTP_HOST: host,
          SMTP_PORT: target.smtpPort,
          SMTP_MODE: "mailpit",
          MAILPIT_URL: `http://${host}:${target.mailPort}`,
        }
      : {}),
  }
  for (const [key, value] of Object.entries(expected)) {
    if (env[key] !== value)
      throw new Error(`${key} не соответствует ${target.file}`)
  }

  const secret = required(env, "BETTER_AUTH_SECRET")
  if (secret.trim().length < 32) {
    throw new Error("BETTER_AUTH_SECRET должен содержать минимум 32 символа")
  }
  return {
    ...expected,
    NODE_ENV: target.nodeEnv,
    PHASE2_TEST: target === test ? "1" : "0",
    DATABASE_URL: dsn,
    BETTER_AUTH_SECRET: secret,
    PAIR_OWNER_EMAIL: env.PAIR_OWNER_EMAIL?.trim() ?? "",
    YANDEX_CLIENT_ID: env.YANDEX_CLIENT_ID?.trim() ?? "",
    YANDEX_CLIENT_SECRET: env.YANDEX_CLIENT_SECRET?.trim() ?? "",
    SMTP_HOST: env.SMTP_HOST?.trim() ?? "",
    SMTP_PORT: env.SMTP_PORT?.trim() ?? "",
    SMTP_MODE: env.SMTP_MODE?.trim() ?? "",
    SMTP_FROM:
      target === test
        ? required(env, "SMTP_FROM")
        : (env.SMTP_FROM?.trim() ?? ""),
    SMTP_USER: "",
    SMTP_PASSWORD: "",
  }
}

function selfTest() {
  const fixture = parseEnv(`
PG_TEST_PASSWORD=fixture-only
DATABASE_URL=postgresql://couples_test:fixture-only@127.0.0.1:55432/couples_test
BETTER_AUTH_URL=http://127.0.0.1:3100
BETTER_AUTH_SECRET=fixture-secret-for-guard-self-test
SMTP_HOST=127.0.0.1
SMTP_PORT=11025
SMTP_MODE=mailpit
SMTP_FROM=fixture@example.invalid
MAILPIT_URL=http://127.0.0.1:18025
SMTP_USER=fixture-user
SMTP_PASSWORD=fixture-smtp
`)
  const checked = validate(fixture, test)
  assert.equal(checked.PHASE2_TEST, "1")
  assert.equal(checked.SMTP_USER, "")
  assert.equal(checked.SMTP_PASSWORD, "")
  for (const dsn of [
    "postgresql://couples_dev:fixture-only@127.0.0.1:5432/couples_dev",
    fixture.DATABASE_URL.replace(host, "example.invalid"),
    fixture.DATABASE_URL.replace("couples_test:", "other_role:"),
    `${fixture.DATABASE_URL}?sslmode=require`,
    `${fixture.DATABASE_URL}?`,
    "",
  ]) {
    assert.throws(
      () => validate({ ...fixture, DATABASE_URL: dsn }, test),
      /DATABASE_URL/
    )
  }
  for (const key of ["BETTER_AUTH_URL", "SMTP_HOST", "MAILPIT_URL"]) {
    assert.throws(
      () => validate({ ...fixture, [key]: "example.invalid" }, test),
      new RegExp(key)
    )
  }
  console.log("Проверка защиты тестовой среды пройдена")
}

function main(args) {
  const [mode] = args
  if (mode === "self-test") {
    selfTest()
    return
  }

  const target = mode === "dev" ? dev : test
  const [command, ...commandArgs] = mode === "dev" ? args.slice(1) : args
  if (!command) throw new Error("Укажите check, self-test или команду запуска")
  let env
  try {
    env = parseEnv(readFileSync(target.file, "utf8"))
  } catch {
    throw new Error(`Не удалось прочитать ${target.file}`)
  }
  const checked = validate(env, target)
  if (mode === "check") {
    console.log(`Параметры ${target.file} проверены`)
    return
  }

  const systemEnv = Object.fromEntries(
    ["PATH", "HOME", "USER", "LOGNAME", "TMPDIR", "TEMP", "TMP", "SystemRoot"]
      .filter((key) => process.env[key] !== undefined)
      .map((key) => [key, process.env[key]])
  )
  const child = spawn(command, commandArgs, {
    env: { ...systemEnv, ...checked },
    stdio: "inherit",
  })
  child.on("error", () => {
    console.error("Не удалось запустить дочернюю команду")
    process.exitCode = 1
  })
  child.on("exit", (code) => {
    process.exitCode = code ?? 1
  })
}

try {
  main(process.argv.slice(2))
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
