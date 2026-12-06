import { validateDeploymentEnvironment } from "../lib/server/deployment-env.ts"

try {
  validateDeploymentEnvironment(process.env)
  console.log("DEPLOY_ENV_OK")
} catch (error) {
  console.error(error instanceof Error ? error.message : "DEPLOY_ENV_INVALID")
  process.exitCode = 1
}
