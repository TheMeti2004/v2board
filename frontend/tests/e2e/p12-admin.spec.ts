import { mkdirSync, writeFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { isolate, login, origin, state } from './session'

const profile = process.env.P12_ADMIN
const full = profile === 'full'
const output = process.env.P124_CAPTURE
const features = {
  'X-E2E-Panel-Language': 'enabled', 'X-E2E-Panel-Time': 'enabled', 'X-E2E-Panel-Account': 'enabled',
}
test.use({ reducedMotion: 'reduce', locale: 'en-US', timezoneId: 'UTC', extraHTTPHeaders: features })
test.beforeEach(isolate)

// Assert a specific fixture value or a real empty result, not just the presence of a toolbar.
const tables = new Map([
  ['plan', 'Demo Basic'], ['server/group', 'Local Demo'], ['user', 'sample2@example.test'],
  ['order', 'Demo Premium'], ['notice', 'P12 notice'], ['knowledge', 'P12 article'],
  ['ticket', 'Demo ticket'], ['coupon', 'P12 coupon'], ['giftcard', 'P12 giftcard'],
  ['config/payment', 'P12 offline'], ['server/route', 'P12 route'], ['server/manage', 'P12 node'],
  ['queue', 'Traffic usage'],
])
const queues = ['order_handle', 'traffic_fetch', 'stat', 'send_email', 'send_email_mass', 'send_telegram']
const routes = ['login', '', 'dashboard', 'config/system', 'config/theme', 'ticket/1', ...tables.keys()]
const sizes = [[1440, 900], [768, 1024], [390, 844], [320, 700]] as const
const base = (ui: string) => '/test-admin?ui=' + ui + '#/'

async function ready(page: Page, path: string, preview: boolean) {
  const sample = tables.get(path)
  if (sample) {
    if (full) {
      await expect(page.locator('tbody').filter({ hasText: sample }).first()).toBeVisible()
      if (path === 'queue') {
        const names = page.locator('tbody tr td:first-child')
        await expect(names).toHaveText(['Orders', 'Traffic usage', 'Statistics', 'Email', 'Bulk email', 'Telegram messages'])
      }
    } else {
      await expect(page.locator('.ant-table-placeholder').first()).toBeVisible()
      await expect(page.locator('tbody td:visible')).toHaveCount(0)
    }
  } else if (path === 'login') {
    const email = page.locator('input:not([type=password]):visible').first()
    await expect(page.locator('input[type=password]')).toBeVisible()
    if (full) await email.fill('sample0@example.test')
    await expect(email).toHaveValue(full ? 'sample0@example.test' : '')
  } else if (path === 'config/system') {
    await expect(page.getByTestId('languages-admin-default')).toBeVisible()
    await expect(page.locator('#main-container input').first()).toHaveValue(full ? 'P12 Site' : 'V2Board')
  } else if (path === 'config/theme') {
    await expect(page.locator('.bg-image.bg-primary').first()).toBeVisible()
    if (preview) await expect(page.getByTestId('theme-customize')).toBeEnabled()
  } else if (path === 'ticket/1') {
    await expect(page.locator('body')).toContainText(full ? 'Sample question' : 'Empty thread')
    if (!full) await expect(page.locator('[data-testid=ticket-message],.js-chat-messages .media')).toHaveCount(0)
  } else {
    await expect(page.locator('.v2board-stats-bar').first()).toBeVisible()
    await expect(page.locator('body')).toContainText(full ? 'EUR' : 'CNY')
    if (preview) await expect(page.locator('#orderChart [role=status]')).toHaveCount(0)
    else {
      await expect(page.locator('#orderChart svg')).toBeVisible()
      await expect(page.locator('[id$="RankChart"][_echarts_instance_]')).toHaveCount(4)
    }
  }
}

if (profile === 'empty' || full) {
  for (const ui of ['legacy', 'preview']) test('P12.4 admin routes ' + profile + ' ' + ui, async ({ page, request }) => {
    test.setTimeout(150_000)
    const seed = await state(request)
    expect(seed.plans).toHaveLength(full ? 3 : 0)
    const token = await login(request, 0)
    if (output) mkdirSync(output, { recursive: true })
    // An authenticated site always has an administrator. Ask Laravel for a real zero-match list.
    if (!full) await page.route(url => url.pathname.endsWith('/user/fetch'), async route => {
      const url = new URL(route.request().url())
      url.searchParams.set('filter[0][key]', 'email')
      url.searchParams.set('filter[0][condition]', '=')
      url.searchParams.set('filter[0][value]', 'absent@example.test')
      await route.continue({ url: url.href })
    })
    // A worker is running but these tests have no external jobs or live Horizon supervisors.
    if (full) await page.route('**/system/getQueueWorkload', route =>
      route.fulfill({ json: { data: queues.map(name => ({ name, processes: 2, length: 3, wait: 1 })) } }))
    const issues: string[] = []
    const bundles = new Set<string>()
    const checks: { route: string, width: number, ui: string, profile: string }[] = []
    let current = ''
    page.on('pageerror', e => issues.push(current + ' ' + e.name))
    page.on('console', m => {
      if (['error', 'warning'].includes(m.type())) issues.push(current + ' ' + m.type() + ' ' + m.text().slice(0, 80))
    })
    page.on('response', r => {
      const path = new URL(r.url()).pathname
      if (r.status() >= 400) issues.push(current + ' HTTP ' + r.status())
      if (path.endsWith('/umi.js')) bundles.add('legacy')
      if (path.startsWith('/build/v2board/') && path.endsWith('.js')) bundles.add('preview')
    })
    await page.route('**/api/**', route => {
      const r = route.request()
      if (r.method() === 'GET' || (r.method() === 'POST' && r.url().endsWith('/theme/getThemeConfig'))) return route.fallback()
      issues.push(current + ' unexpected ' + r.method())
      return route.abort()
    })
    await page.goto('/api/v1/health')
    for (const path of routes) {
      current = path || 'root'
      await test.step(current, async () => {
        await page.evaluate(token => {
          localStorage.clear()
          if (token) localStorage.setItem('authorization', token)
        }, path === 'login' ? '' : token)
        await page.goto('about:blank')
        await page.setViewportSize({ width: 1440, height: 900 })
        bundles.clear()
        const target = origin + base(ui) + (path || 'dashboard')
        expect((await page.goto(base(ui) + path))?.status()).toBe(200)
        await expect(page).toHaveURL(target)
        await expect(page).toHaveTitle(/\S/)
        try {
          await ready(page, path, ui === 'preview')
          await page.evaluate(() => document.fonts.ready)
          for (const [width, height] of sizes) {
            await page.setViewportSize({ width, height })
            await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
            await page.evaluate(() => Promise.allSettled(document.getAnimations()
              .filter(animation => animation instanceof CSSTransition).map(animation => animation.finished)).then(() => undefined))
            const metrics = await page.evaluate(() => ({
              overflow: document.documentElement.scrollWidth > innerWidth + 1,
              blank: !document.body.innerText.trim(),
              overlay: !!document.querySelector('vite-error-overlay,#webpack-dev-server-client-overlay'),
              rebuilt: !!document.querySelector('[data-testid=plan-preview],[data-testid=login-submit],[data-testid=ticket-thread]'),
            }))
            expect(metrics).toEqual({ overflow: false, blank: false, overlay: false, rebuilt: ui === 'preview' })
            expect([...bundles]).toEqual([ui])
            expect(page.url()).toBe(target)
            if (output) await page.screenshot({path: output + '/' + [profile, ui, current.replace('/', '-'), width].join('-') + '.png', animations:'disabled'})
            checks.push({ route: current, width, ui, profile: profile! })
          }
        } catch (e) {
          issues.push(current + ' ' + String(e).split('\n').slice(0, 13).join(' ').slice(0, 440))
          if (output) await page.screenshot({ path: output + '/failed-' + ui + '-' + current.replace('/', '-') + '.png' })
        }
      })
    }
    expect(issues).toEqual([])
    expect(new Set(checks.map(c => c.route + ':' + c.width)).size).toBe(19 * sizes.length)
    if (output) writeFileSync(output + '/' + profile + '-' + ui + '.json', JSON.stringify(checks, null, 2))
  })
}
