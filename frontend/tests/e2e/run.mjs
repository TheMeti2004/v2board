import { randomBytes } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'

const cwd = fileURLToPath(new URL('../..', import.meta.url))
const desktop = join(process.env.LOCALAPPDATA || '', 'Programs/DockerDesktop/resources/bin/docker.exe')
const docker = process.platform === 'win32' && existsSync(desktop) ? desktop : 'docker'
const id = randomBytes(10).toString('hex')
const origin = 'http://127.0.0.1:18080'
const env = {
  ...process.env,
  E2E_RUN: id,
  E2E_APP_KEY: 'base64:' + randomBytes(32).toString('base64'),
  E2E_PASSWORD: randomBytes(24).toString('hex'),
  E2E_DB_PASSWORD: randomBytes(24).toString('hex'),
}
function compose(...args) {
  const result = spawnSync(docker, ['compose', '-p', 'v2board-e2e-' + id,
    '-f', '../compose.testing.yaml', ...args], { cwd, env, stdio: 'inherit' })
  if (result.status !== 0) throw result.error || new Error('Test Compose failed: ' + args[0])
}
async function ready() {
  for (let n = 0; n < 45; n++) {
    try {
      const result = await fetch(origin + '/__e2e', { redirect: 'error', signal: AbortSignal.timeout(2000) })
      if (result.ok && (await result.json()).run === id) return
    } catch { /* PHP may not be listening yet. */ }
    await sleep(600)
  }
  compose('logs', '--tail=12', 'test-web', 'test-queue')
  throw new Error('Test server did not confirm run identity')
}
try {
  if (process.argv[2] === '--backend') {
    compose('run', '--rm', '-T', 'test-web', 'backend')
  } else {
    await browserTests()
  }
} finally {
  // Only the fresh, random project. The installed read-only Composer volume is external.
  compose('down', '--timeout', '3')
}

async function browserTests() {
  compose('up', '-d')
  await ready()
  compose('exec', '-T', 'test-web', 'php', 'tests/backend/check.php', 'negative')
  const result = spawnSync(process.execPath, ['node_modules/@playwright/test/cli.js', 'test',
    ...process.argv.slice(2)], { cwd, env, stdio: 'inherit' })
  process.exitCode = result.status ?? 1
}
