import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { expect, it } from 'vitest'
import { languages } from '../src/user/i18n'

// Read the actual scripts used by Blade and by the React entry point.
const assets = '../public/theme/default/assets/'
const dictionaries: Record<string, Record<string, string>> = {}
const locales = [...Object.keys(languages), 'ru-RU']
for (const locale of locales) {
  const file = assets + 'i18n/' + locale + '.js'
  runInNewContext(readFileSync(file, 'utf8'), { window: { settings: { i18n: dictionaries } } })
}

// The original bundle has escaped message IDs and no source message catalog.
const bundle = readFileSync(assets + 'umi.js', 'utf8')
  .replace(/\\u([\da-f]{4})/gi, (_, code) => String.fromCharCode(parseInt(code, 16)))
const ids = [...bundle.matchAll(/id:\s*"([^"]*[\u4e00-\u9fa5][^"]*)"/g)].map(match => match[1]!)
const keys = new Set([...ids, ...Object.keys(dictionaries['en-US']!), '已售罄', '确认密码', '确认新密码'])
const placeholders = (value: string) => [...new Set(value.match(/\{\w+\}/g))].sort()

it.each(locales)('covers customer labels and preserves placeholders in %s', locale => {
  expect(ids.length).toBeGreaterThan(0)
  const dict = dictionaries[locale]!
  for (const key of keys) {
    // The opt-in article states are only shipped for current panel languages.
    if (['当前语言暂无文章', '未找到匹配文章'].includes(key) && !['en-US', 'fa-IR', 'ru-RU', 'zh-CN'].includes(locale)) continue
    const value = dict[key]?.trim()
    expect(value, key).toBeTruthy()
    expect(placeholders(value!), key).toEqual(placeholders(key))
    if (!/^(zh|ja)-/.test(locale)) expect(value, key).not.toMatch(/[\u4e00-\u9fa5]/)
  }
})
