import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { join } from 'node:path'

const root = fileURLToPath(new URL('../', import.meta.url))
const sections = ['advisories', 'abandoned', 'filter', 'cooldown']

export function checkPolicy(manifest) {
  const config = manifest.config ?? {}
  if (Object.hasOwn(config, 'audit') || Object.hasOwn(config, 'policy')) {
    throw Error('Composer policy overrides require review')
  }
  // An empty report from a disabled or substituted registry is not evidence.
  const repos = manifest.repositories
  if (Object.keys(repos ?? {}).length !== 1 || repos.packagist?.type !== 'composer' ||
      repos.packagist.url !== 'https://packagist.org' || Object.keys(repos.packagist).length !== 2) {
    throw Error('Expected the project Packagist repository')
  }
}

export function review(result) {
  if (result.error) throw result.error
  if (result.signal || result.status !== 0 || result.stderr?.trim()) {
    throw Error('Composer audit failed or emitted diagnostics (status ' + result.status + '): ' +
      (result.stderr || result.stdout || '').trim().slice(0, 1200))
  }
  // Composer 2.11.3 emits all four sections even for a clean result.
  const report = JSON.parse(result.stdout)
  if (!report || typeof report !== 'object' || Array.isArray(report) ||
      sections.some(key => !Object.hasOwn(report, key))) throw Error('Incomplete Composer audit')
  for (const [key, values] of Object.entries(report)) {
    if (!sections.includes(key) || !Array.isArray(values) || values.length !== 0) {
      throw Error('Unexpected Composer audit result for ' + key + ': ' + JSON.stringify(values).slice(0, 1000))
    }
  }
}

export function audit(mode, run = spawnSync) {
  if (!['development', 'production'].includes(mode)) throw Error('Choose development or production')
  checkPolicy(JSON.parse(readFileSync(join(root, 'composer.json'), 'utf8')))
  // The audit has a fresh Composer home and no access to the install cache or local credentials.
  const mounts = ['composer.json', 'composer.lock'].flatMap(name => [
    '--mount', 'type=bind,source=' + join(root, name) + ',target=/var/www/html/' + name + ',readonly',
  ])
  const result = run('docker', ['run', '--rm', '--pull', 'never', ...mounts, '--entrypoint', 'composer',
    'v2board-p9:php85', 'audit', '--locked', '--format=json', '--abandoned=fail', '--no-cache',
    '--no-interaction', '--no-plugins', '--no-scripts', ...(mode === 'production' ? ['--no-dev'] : [])],
  { encoding: 'utf8', timeout: 180000 })
  review(result)
  console.log('Composer audit passed for ' + mode + ' dependencies.')
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) audit(process.argv[2])
