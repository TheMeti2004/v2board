import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import ts from 'typescript'
import { expect, it } from 'vitest'
import { russian } from '../src/admin/locales/ru-RU'

// Include multiline messages, escaped newlines and the two tuple-based callers.
it('covers every admin Preview prompt, plan message and payment label in Russian', () => {
  const keys = new Set<string>()
  for (const file of readdirSync('src/admin', { recursive: true, encoding: 'utf8' })) {
    if (!/\.tsx?$/.test(file)) continue
    const code = readFileSync(join('src/admin', file), 'utf8')
    const source = ts.createSourceFile(file, code, ts.ScriptTarget.Latest)
    function visit(node: ts.Node) {
      if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'tr') {
        const first = node.arguments[0]
        if (first && ts.isStringLiteralLike(first)) keys.add(first.text)
        else expect(file).toMatch(/gatewayText\.ts|Plans[\\/]messages\.ts/)
      }
      if (/gatewayText\.ts|Plans[\\/]messages\.ts/.test(file) && ts.isArrayLiteralExpression(node)) {
        const first = node.elements[0]
        if (first && ts.isStringLiteralLike(first) && node.elements.length <= 3) keys.add(first.text)
      }
      ts.forEachChild(node, visit)
    }
    visit(source)
  }
  expect([...keys].sort()).toEqual(Object.keys(russian).sort())
  for (const key of keys) {
    expect(russian[key], key).toMatch(/\p{Script=Cyrillic}/u)
    expect(russian[key], key).not.toMatch(/\p{Script=Han}/u)
  }
})
