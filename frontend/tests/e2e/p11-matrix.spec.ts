import { expect, test } from '@playwright/test'
import { isolate, login, origin, state } from './session'

// Route, preview marker, legacy marker and sample account (-1 means guest).
const routes = {
  admin: [
    ['plan', 'plan-add', 'tbody td', 0],
    ['login', 'login-submit', 'input[type=password]', -1],
    ['', 'dashboard-commission', '.v2board-stats-bar', 0],
    ['server/group', 'group-edit', 'tbody', 0],
    ['user', 'user-row-actions', 'tbody', 0],
    ['order', 'order-detail', 'tbody', 0],
    ['dashboard', 'dashboard-commission', '.v2board-stats-bar', 0],
    ['notice', 'notice-add', '.ant-table-placeholder', 0],
    ['knowledge', 'knowledge-add', '.ant-table-placeholder', 0],
    ['ticket', 'ticket-view', 'tbody', 0],
    ['ticket/1', 'ticket-message', '.js-chat-messages,main', 0],
    ['coupon', 'coupon-add', '.ant-table-placeholder', 0],
    ['giftcard', 'giftcard-add', '.ant-table-placeholder', 0],
    ['config/system', 'system-app_name', '.form-control', 0],
    ['config/theme', 'theme-customize', '.bg-image.bg-primary', 0],
    ['config/payment', 'payment-add', '.ant-table-placeholder', 0],
    ['queue', 'queue-stats', '.block-header', 0],
    ['server/route', 'route-add', '.ant-table-placeholder', 0],
    ['server/manage', 'node-add', '.ant-table-placeholder', 0],
  ],
  user: [
    ['login', 'login-submit', 'input[type=password]', -1],
    ['', 'login-submit', 'input[type=password]', -1],
    ['register', 'register-submit', 'input[type=password]', -1],
    ['forgetpassword', 'forget-submit', 'input[type=password]', -1],
    ['dashboard', 'dashboard-usage', '.progress', 1],
    ['profile', 'profile-deposit', 'input[type=password]', 1],
    ['node', 'user-nodes', '.alert-dark', 1],
    ['traffic', 'user-traffic', '.ant-table-placeholder', 1],
    ['plan', 'user-plans', '.block-header.plan', 2],
    ['plan/2', 'user-plan-detail', '.v2board-select', 2],
    ['order', 'user-orders', 'tbody td', 2],
    ['order/E2E-COMPLETE-001', 'user-order-detail', '.v2board-order-info', 2],
    ['invite', 'user-invite', '.display-4', 2],
    ['knowledge', 'user-knowledge', '.v2board-knowledge-search-bar', 2],
    ['ticket', 'user-tickets', 'tbody td', 2],
    ['ticket/1', 'user-ticket-thread', '.js-chat-messages', 2],
  ],
} as const
const sizes = [[1440, 900], [768, 1024], [390, 844], [320, 700]] as const
const languages = ['en-US', 'fa-IR', 'zh-CN', 'ru-RU'] as const
test.use({ reducedMotion: 'reduce', extraHTTPHeaders: {
  'X-E2E-Panel-Language': 'enabled', 'X-E2E-Panel-Time': 'enabled', 'X-E2E-Panel-Account': 'enabled',
} })

// Run separately on a clean seed. Workflow tests may add rows to the empty lists.
if (process.env.P11_MATRIX === '1') {
  test.describe.configure({ mode: 'parallel' })
  for (const panel of ['admin', 'user'] as const) for (const ui of ['legacy', 'preview'] as const) {
    for (const language of languages) {
      test('P11.9 ' + panel + ' ' + ui + ' ' + language, async ({ page, request }) => {
        test.setTimeout(180_000)
        await state(request)
        await isolate({ page })
        const tokens = new Map<number, string>()
        const failures: string[] = []
        const bundles = new Set<string>()
        const checked = new Set<string>()
        const base = (panel === 'admin' ? '/test-admin' : '/') + '?ui=' + ui + '#/'
        let route = ''
        page.on('pageerror', e => failures.push(route + ' ' + e.name + ' ' + e.message.slice(0, 100)))
        page.on('console', m => {
          if (['error', 'warning'].includes(m.type())) failures.push(route + ' ' + m.type() + ' ' + m.text().slice(0, 90))
        })
        page.on('response', r => {
          const path = new URL(r.url()).pathname
          if (r.status() >= 400) failures.push(route + ' ' + r.status() + ' ' + path)
          if (path.endsWith('/umi.js')) bundles.add('legacy')
          if (path.startsWith('/build/v2board/') && path.endsWith('.js')) bundles.add('preview')
        })

        await page.goto('/api/v1/health')
        for (const [path, marker, legacy, sample] of routes[panel]) {
          route = path || '(root)'
          await test.step(route, async () => {
            if (sample >= 0 && !tokens.has(sample)) tokens.set(sample, await login(request, sample))
            await page.evaluate(({ panel, language, token }) => {
              localStorage.clear()
              localStorage.setItem('v2board.' + panel + '.language.v1', language)
              if (token) localStorage.setItem('authorization', token)
            }, { panel, language, token: tokens.get(sample) })
            await page.goto('about:blank')
            await page.setViewportSize({ width: 1440, height: 900 })
            bundles.clear()
            const target = origin + base + (path || (panel === 'admin' ? 'dashboard' : 'login'))
            const ready = ui === 'preview' ? page.getByTestId(marker).first() : page.locator(legacy).first()
            try {
              expect((await page.goto(base + path))?.status()).toBe(200)
              await expect(ready).toBeVisible()
              await expect(page).toHaveTitle(/\S/)
              await expect(page).toHaveURL(target)
              if (panel === 'user' && process.env.P12_USER_ROUTES === '1') {
                expect([...bundles]).toEqual([ui])
                bundles.clear()
                expect((await page.reload())?.status()).toBe(200)
                await expect(ready).toBeVisible()
                await expect(page).toHaveTitle(/\S/)
                await expect(page).toHaveURL(target)
              }
              if (path === 'ticket/1') await expect(page.locator('body')).toContainText('Sample question')
              // The legacy dashboard mounts its containers before the charts have
              // registered their resize listeners. Wait for the rendered page.
              if (panel === 'admin' && (!path || path === 'dashboard')) {
                if (ui === 'legacy') {
                  await expect(page.locator('#orderChart svg')).toBeVisible()
                  await expect(page.locator('[id$="RankChart"][_echarts_instance_]')).toHaveCount(4)
                } else {
                  await expect(page.locator('#orderChart [role="status"]')).toHaveCount(0)
                }
              }
              await page.evaluate(() => document.fonts.ready)
              for (const [width, height] of sizes) {
                await page.setViewportSize({ width, height })
                await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
                await page.evaluate(() => Promise.allSettled(document.getAnimations()
                  .filter(animation => animation instanceof CSSTransition).map(animation => animation.finished)).then(() => undefined))
                const id = route + ' ' + width
                const title = page.locator('#page-header .v2board-container-title:visible')
                if (await title.count()) {
                  const clipped = await title.evaluate(node => {
                    const box = node.getBoundingClientRect()
                    const header = node.closest('#page-header')!.getBoundingClientRect()
                    return node.scrollWidth > node.clientWidth + 1 || node.scrollHeight > node.clientHeight + 1 ||
                      box.top < header.top - 1 || box.bottom > header.bottom + 1 ? node.textContent : null
                  })
                  expect.soft(clipped, id + ' clipped heading').toBeNull()
                }
                const metrics = await page.evaluate(() => ({
                  width: innerWidth, height: innerHeight, lang: document.documentElement.lang,
                  dir: document.documentElement.dir, url: location.href,
                  overflow: Math.max(0, document.documentElement.scrollWidth - innerWidth - 1),
                  overlay: !!document.querySelector('vite-error-overlay,#webpack-dev-server-client-overlay'),
                  blank: !document.body.innerText.trim(),
                }))
                expect.soft(metrics, id).toEqual({ width, height, lang: language,
                  dir: language === 'fa-IR' ? 'rtl' : 'ltr', url: target, overflow: 0, overlay: false, blank: false })
                expect.soft([...bundles], id).toEqual([ui])
                expect.soft(await ready.isVisible(), id + ' marker').toBe(true)
                if (process.env.P119_CAPTURE && path === 'login' && language === 'fa-IR' && [1440,390].includes(width)) {
                  await page.screenshot({path: process.env.P119_CAPTURE + '/' + [panel,ui,width].join('-') + '.png', animations:'disabled'})
                }
                checked.add(id)
              }
            } catch (error) {
              failures.push(route + ' ' + String(error).split('\n').slice(0, 6).join(' '))
            }
          })
        }
        expect(failures).toEqual([])
        expect(checked.size).toBe((panel === 'admin' ? 19 : 16) * 4)
      })
    }
  }
}
