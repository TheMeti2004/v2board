import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const cwd = fileURLToPath(new URL('../docker/php85/', import.meta.url))
const project = 'v2board-php85-' + randomBytes(10).toString('hex')
const env = {
  ...process.env,
  UPGRADE_DB_PASSWORD: randomBytes(24).toString('hex'),
  UPGRADE_APP_KEY: 'base64:' + randomBytes(32).toString('base64'),
}
function compose(...args) {
  const result = spawnSync('docker', ['compose', '-p', project, '-f', 'compose.yaml', ...args],
    { cwd, env, stdio: 'inherit' })
  if (result.status !== 0) throw result.error || Error('PHP 8.5 check failed: ' + args[0])
}

function versions(path) {
  const lock = JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'))
  return new Map([...lock.packages, ...lock['packages-dev']].map(p => [p.name, p.version]))
}

const current = versions('../composer.lock')
const target = versions('../docker/php85/composer.lock')
const counts = { added: 0, removed: 0, changed: 0, unchanged: 0 }
for (const name of [...new Set([...current.keys(), ...target.keys()])].sort()) {
  const before = current.get(name)
  const after = target.get(name)
  const kind = !before ? 'added' : !after ? 'removed' : before === after ? 'unchanged' : 'changed'
  counts[kind]++
  if (kind !== 'unchanged') console.log(name, before ?? '-', '→', after ?? '-')
}
console.log('Target lock compared with current runtime', counts)
compose('build', 'verify')
for (const mode of ['development', 'production']) {
  try {
    console.log('Clean install:', mode)
    compose('run', '--rm', '-T', 'verify', mode)
  } finally {
    // The development checks seed MySQL and start Horizon. Give no-dev fresh services.
    compose('down', '--timeout', '5', '--volumes')
  }
}
