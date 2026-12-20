import { execFile } from "node:child_process"
import { promisify } from "node:util"

const exec = promisify(execFile)

async function localPort(container, port) {
  const { stdout } = await exec("docker", ["port", container, port], {
    timeout: 5000,
  })
  const match = /^127\.0\.0\.1:(\d+)\s*$/.exec(stdout)
  if (!match) throw new Error("E2E_MAIL_PORT_INVALID")
  return match[1]
}

// The app only allows plaintext SMTP on loopback. Share its network namespace
// in production tests and publish only the inbox to the host.
export async function startMailpit(name, application) {
  const network = application
    ? ["--network", `container:${application}`]
    : ["--publish", "127.0.0.1::1025", "--publish", "127.0.0.1::8025"]
  await exec(
    "docker",
    [
      "run",
      "--detach",
      "--rm",
      "--name",
      name,
      ...network,
      "axllent/mailpit:v1.34.0",
    ],
    { timeout: 90_000 }
  )
  return {
    PLAYWRIGHT_MAIL_PORT: await localPort(application ?? name, "8025/tcp"),
    PLAYWRIGHT_SMTP_PORT: application
      ? "1025"
      : await localPort(name, "1025/tcp"),
  }
}
