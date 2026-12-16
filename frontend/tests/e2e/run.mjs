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
const next = process.argv[2] === '--php85'
if (next && !process.env.NEXT_CACHE) throw Error('Set NEXT_CACHE to the PHP 8.5 Composer cache')
const files = ['-f', '../compose.testing.yaml']
if (next) files.push('-f', '../tests/release/browser.yaml')
const env = {
  ...process.env,
  E2E_RUN: id,
  E2E_APP_KEY: 'base64:' + randomBytes(32).toString('base64'),
  E2E_PASSWORD: randomBytes(24).toString('hex'),
  E2E_DB_PASSWORD: randomBytes(24).toString('hex'),
}
function compose(...args) {
  const result = spawnSync(docker, ['compose', '-p', 'v2board-e2e-' + id,
    ...files, ...args], { cwd, env, stdio: 'inherit' })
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
  // Only the new random project owns browser-vendor. The local volume stays external.
  compose('down', '--timeout', '3', ...(next ? ['--volumes'] : []))
}

async function browserTests() {
  compose('up', '-d')
  await ready()
  if (next) compose('exec', '-T', 'test-web', 'php', '-r',
    'require "vendor/autoload.php"; $v=Illuminate\\Foundation\\Application::VERSION; echo "Browser runtime Laravel $v, PHP ",PHP_VERSION,"\\n"; if (!str_starts_with($v,"13.") || PHP_VERSION_ID < 80500) exit(1);')
  compose('exec', '-T', 'test-web', 'php', 'tests/backend/check.php', 'negative')
  const result = spawnSync(process.execPath, ['node_modules/@playwright/test/cli.js', 'test',
    ...process.argv.slice(next ? 3 : 2)], { cwd, env, stdio: 'inherit' })
  process.exitCode = result.status ?? 1
}
