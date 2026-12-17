import { spawnSync } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { mkdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { audit } from './check-composer-audit.mjs'
import { fileURLToPath } from 'node:url'

const modes = ['development', 'production']
const args = process.argv.slice(2)
if (args.length > 1 || (args.length && !modes.includes(args[0]))) {
  throw Error('Usage: node scripts/test-php85.mjs [development|production]')
}
// Cache only downloaded archives. The audit and each vendor tree start empty.
const cache = []
if (process.env.V2BOARD_COMPOSER_FILES) {
  const files = resolve(process.env.V2BOARD_COMPOSER_FILES)
  mkdirSync(files, { recursive: true })
  cache.push('--volume', files + ':/tmp/composer-cache/files', '--env', 'COMPOSER_CACHE_DIR=/tmp/composer-cache')
}

const cwd = fileURLToPath(new URL('../tests/php85/', import.meta.url))
const project = 'v2board-php85-' + randomBytes(10).toString('hex')
const env = {
  ...process.env,
  VERIFY_DB_PASSWORD: randomBytes(24).toString('hex'),
  VERIFY_APP_KEY: 'base64:' + randomBytes(32).toString('base64'),
}
function compose(...args) {
  const result = spawnSync('docker', ['compose', '-p', project, '-f', 'compose.yaml', ...args],
    { cwd, env, stdio: 'inherit' })
  if (result.status !== 0) throw result.error || Error('PHP 8.5 check failed: ' + args[0])
}

const rootLock = new URL('../composer.lock', import.meta.url)
const digest = () => createHash('sha256').update(readFileSync(rootLock)).digest('hex')
const initial = digest()
console.log('Root composer.lock SHA-256', initial)
compose('build', 'verify')
for (const mode of args.length ? args : modes) {
  audit(mode)
  try {
    console.log('Clean install:', mode)
    compose('run', '--rm', '-T', ...cache, 'verify', mode)
    if (digest() !== initial) throw Error('Root composer.lock changed during ' + mode)
    console.log('Verified clean ' + mode + ' install and FPM health with an unchanged lock.')
  } finally {
    // The development checks seed MySQL and start Horizon. Give no-dev fresh services.
    compose('down', '--timeout', '5', '--volumes')
  }
}
