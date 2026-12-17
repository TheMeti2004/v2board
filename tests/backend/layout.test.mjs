import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'

const root = new URL('../../', import.meta.url)
const read = file => readFileSync(new URL(file, root), 'utf8')

test('the preview guide caches configuration as the local PHP worker', () => {
  const commands = read('frontend/README.fa.md').split(/\r?\n/).filter(line => line.endsWith('artisan config:cache'))
  assert.deepEqual(commands, ['docker compose exec -T --user www-data app php artisan config:cache'])
})

test('daily and clean installs share the root runtime files', () => {
  const clean = read('tests/php85/compose.yaml')
  assert.match(clean, /^    build: \.\.\/\.\.\/docker\s*$/m)
  for (const name of ['composer.json','composer.lock','phpunit.xml']) {
    assert.ok(clean.includes('../../'+name+':/var/www/html/'+name+':ro'), name)
    assert.ok(existsSync(new URL(name,root)), name)
  }
  for (const file of ['Dockerfile','composer.json','composer.lock','phpunit.xml','local.yaml','compose.yaml']) {
    assert.equal(existsSync(new URL('docker/php85/'+file,root)),false, file)
  }
  for (const file of ['compose.yaml','compose.testing.yaml','frontend/tests/e2e/run.mjs',
    'scripts/test-php85.mjs','tests/backend/install.mjs','tests/php85/compose.yaml']) {
    assert.doesNotMatch(read(file), /docker\/php85|--php85|NEXT_CACHE|v2board-upgrade:|v2board-local:dev/,file)
  }
})

test('setup and release guides link to files in the checkout', () => {
  for (const file of ['readme.md','CONTRIBUTING.md','docker/README.fa.md','frontend/README.fa.md',
    'docs/assets.md','docs/changes.md','docs/release.md','docs/p9-baseline.md']) {
    for (const [,href] of read(file).matchAll(/\]\(([^)\s]+)\)/g)) {
      if (/^(?:https?:|mailto:)/.test(href)) continue
      const url = new URL(href,new URL(file,root))
      assert.ok(url.href.startsWith(root.href) && existsSync(url), file+' links to '+href)
      if (url.hash) assert.ok(readFileSync(url,'utf8').includes('id="'+url.hash.slice(1)+'"'),href)
    }
  }
})
