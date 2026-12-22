import { randomBytes } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join, resolve } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'

const cwd = fileURLToPath(new URL('../..', import.meta.url))
const desktop = join(process.env.LOCALAPPDATA || '', 'Programs/DockerDesktop/resources/bin/docker.exe')
const docker = process.platform === 'win32' && existsSync(desktop) ? desktop : 'docker'
const id = randomBytes(10).toString('hex')
const origin = 'http://127.0.0.1:18080'
const files = ['--env-file', '../.env.example', '-f', '../compose.testing.yaml']
// Reuse only Composer archives. Each run still installs its own locked vendor tree.
const archiveCache = process.env.V2BOARD_COMPOSER_FILES
const cacheOverride = archiveCache && JSON.stringify({ services: { 'test-deps': {
  environment: { COMPOSER_CACHE_DIR: '/tmp/composer-cache', COMPOSER_CACHE_READ_ONLY: '1' },
  volumes: [{ type: 'bind', source: resolve(archiveCache), target: '/tmp/composer-cache/files', read_only: true }],
} } })
if (cacheOverride) files.push('-f', '-')
const env = {
  ...process.env,
  E2E_RUN: id,
  E2E_APP_KEY: 'base64:' + randomBytes(32).toString('base64'),
  E2E_PASSWORD: randomBytes(24).toString('hex'),
  E2E_DB_PASSWORD: randomBytes(24).toString('hex'),
}
// Ignore host Compose overrides and local credentials. Each project owns its volumes.
for (const name of Object.keys(env)) {
  if (/^(COMPOSE_|DB_|MYSQL_|REDIS_|APP_|TEST_VENDOR_VOLUME$)/i.test(name)) delete env[name]
}

function compose(...args) {
  const result = spawnSync(docker, ['compose', '-p', 'v2board-e2e-' + id,
    ...files, ...args], { cwd, env, input: cacheOverride || undefined, stdio: ['pipe', 'inherit', 'inherit'] })
  if (result.status !== 0 && args[0] === 'up') compose('logs', '--tail=15', 'test-deps')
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
  compose('build', 'test-deps')
  if (process.argv[2] === '--backend') {
    compose('run', '--rm', '-T', 'test-web', 'backend')
  } else {
    await browserTests()
  }
} finally {
  compose('down', '--timeout', '10', '--volumes')
}

async function browserTests() {
  compose('up', '-d')
  await ready()
  for (const service of ['test-web', 'test-queue']) {
    compose('exec', '-T', service, 'php', 'docker/check-runtime.php', 'development')
  }
  compose('exec', '-T', 'test-web', 'php', 'tests/backend/check.php', 'negative')
  if (env.P12_USER === '1') {
    compose('exec', '-T', 'test-web', 'php', '-d', 'disable_functions=curl_init', 'tests/e2e/payments.php')
  }
  const result = spawnSync(process.execPath, ['node_modules/@playwright/test/cli.js', 'test',
    ...process.argv.slice(2)], { cwd, env, stdio: 'inherit' })
  process.exitCode = result.status ?? 1
}
