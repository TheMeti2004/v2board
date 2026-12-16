import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const json = path => JSON.parse(readFileSync(path, 'utf8'))
const mapping = value => value !== null && typeof value === 'object' &&
  (!Array.isArray(value) || value.length === 0)

export function review(report, baseline, lock, manifest, today = new Date().toISOString().slice(0, 10)) {
  if (!mapping(report?.advisories) || !mapping(report?.abandoned)) throw Error('Incomplete Composer audit')
  if (!baseline.owner || !baseline.reason || !/^\d{4}-\d{2}-\d{2}$/.test(baseline.expires))
    throw Error('Missing audit owner, reason or expiry')
  const config = manifest.config || {}
  if (config.audit || config.policy || Object.keys(report['ignored-advisories'] || {}).length)
    throw Error('Review any Composer suppression or policy change explicitly')
  for (const key of ['filter', 'cooldown']) {
    if (Object.keys(report[key] || {}).length) throw Error('New Composer policy result: ' + key)
  }
  const versions = new Map([...lock.packages, ...lock['packages-dev']].map(p => [p.name, p.version]))
  const errors = []
  let count = 0
  for (const [name, rows] of Object.entries(report.advisories)) {
    if (!Array.isArray(rows) || !rows.length) throw Error('Invalid audit records for ' + name)
    const previous = baseline.packages[name]
    for (const row of rows) {
      count++
      if (row.packageName !== name || !row.advisoryId || !row.severity || !versions.has(name) ||
          previous?.version !== versions.get(name) || previous?.advisories?.[row.advisoryId] !== row.severity)
        errors.push([name, versions.get(name), row.advisoryId, row.severity].join(' '))
    }
  }
  const abandoned = Object.entries(report.abandoned)
  for (const [name, replacement] of abandoned) {
    const previous = baseline.packages[name]
    if (!versions.has(name) || previous?.version !== versions.get(name) || previous?.replacement !== replacement)
      errors.push('Abandoned package: ' + name)
  }
  if ((count || abandoned.length) && today > baseline.expires)
    errors.push('Temporary baseline expired on ' + baseline.expires)
  if (errors.length) throw Error('Review required\n' + errors.join('\n'))
  return { count, abandoned: abandoned.length }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const baseline = json('tests/backend/composer-baseline.json')
  const result = review(json(process.argv[2] || 0), baseline, json('composer.lock'), json('composer.json'))
  if (process.argv[3] && process.argv[3] !== '0' && !(process.argv[3] === '1' && (result.count || result.abandoned)))
    throw Error('Composer exited unsuccessfully without reviewed records')
  console.log('Known advisories:', result.count, 'Abandoned:', result.abandoned)
  if (result.count || result.abandoned)
    console.warn('Development baseline only. Owner:', baseline.owner, 'through', baseline.expires)
}
