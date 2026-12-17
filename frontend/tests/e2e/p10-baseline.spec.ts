import { expect, test, type Locator, type Page } from '@playwright/test'
import { customer, respond } from './customer'
import { isolate, origin, signIn, state } from './session'

type UI = 'legacy' | 'preview'
const mobile = { width: 390, height: 844 }
const desktop = { width: 1440, height: 900 }

test.beforeEach(isolate)
test.use({ reducedMotion: 'reduce', screenshot: 'on' })

// Wait for layout and finite transitions, including the legacy sliding tab panes.
async function settled(page: Page) {
  await page.evaluate(async () => {
    await document.fonts.ready
    const frame = () => new Promise(resolve => requestAnimationFrame(resolve))
    await frame()
    await Promise.allSettled(document.getAnimations()
      .filter(animation => animation instanceof CSSTransition)
      .map(animation => animation.finished))
    await frame()
  })
}

async function expectTabInStrip(tab: Locator) {
  const clipped = await tab.evaluate(element => {
    const strip = element.closest('.ant-tabs-nav-scroll')!.getBoundingClientRect()
    const box = element.getBoundingClientRect()
    return Math.max(0, strip.left - box.left, box.right - strip.right)
  })
  expect(clipped, 'pixels beyond the tab strip').toBeLessThanOrEqual(1)
}

async function open(page: Page, ui: UI, locale: string, panel: 'admin' | 'user', route: string) {
  const unexpected: string[] = []
  const bundles = new Set<UI>()
  page.on('pageerror', e => unexpected.push(e.name))
  page.on('console', m => {
    if (m.type() === 'error' || m.type() === 'warning') unexpected.push(m.type())
  })
  page.on('response', r => {
    if (r.status() >= 400) unexpected.push(String(r.status()) + ' ' + new URL(r.url()).pathname)
  })
  page.on('request', r => {
    const path = new URL(r.url()).pathname
    // Both theme editors read the current field values through this POST.
    const readTheme = panel === 'admin' && route === 'config/theme' &&
      r.method() === 'POST' && path === '/api/v1/test-admin/theme/getThemeConfig'
    if (r.method() !== 'GET' && !readTheme) unexpected.push(r.method() + ' ' + path)
    if (path.endsWith('/umi.js')) bundles.add('legacy')
    if (path.startsWith('/build/v2board/') && path.endsWith('.js')) bundles.add('preview')
  })
  await page.context().addCookies([{ url: origin, name: 'i18n', value: locale }])
  await page.addInitScript(({ origin, locale }) => {
    if (location.origin !== origin) return
    localStorage.setItem('v2board.admin.locale', locale)
    localStorage.setItem('umi_locale', locale)
  }, { origin, locale })
  const path = (panel === 'admin' ? '/test-admin' : '/') + '?ui=' + ui + '#/' + route
  const response = await page.goto(path)
  expect(response?.status()).toBe(200)
  await expect(page).toHaveTitle(/\S/)
  if (panel === 'admin') await expect(page.locator('html')).toHaveAttribute('lang', locale)

  return async (observed: string[]) => {
    await expect(page).toHaveURL(origin + path)
    expect([...bundles]).toEqual([ui])
    await expect(page.locator('vite-error-overlay, #webpack-dev-server-client-overlay')).toHaveCount(0)
    expect(unexpected).toEqual([])
    expect(observed, 'P10 acceptance criteria').toEqual([])
  }
}

for (const ui of ['legacy', 'preview'] as const) {
  for (const [locale, description] of [['fa-IR', 'قالب پیش‌فرض'], ['en-US', 'Default theme'], ['zh-CN', '默认主题']] as const) {
    test(`P10 F17 offline theme card and settings ${ui} ${locale}`, async ({ page, request }) => {
      await signIn(request, page)
      const external: string[] = []
      page.on('request', request => {
        const url = new URL(request.url())
        if (url.protocol.startsWith('http') && url.origin !== origin) external.push(url.hostname)
      })
      const check = await open(page, ui, locale, 'admin', 'config/theme')
      const card = page.locator('.block.bg-image.bg-primary').filter({ has: page.getByRole('heading', { name: 'default', exact: true }) })
      const edit = card.getByRole('button').last()
      await expect(card.locator('p')).toHaveText(description)
      const art = new URL('/theme/default/assets/images/preview.svg', origin).href
      await page.evaluate(async src => {
        const image = new Image()
        image.src = src
        await image.decode()
      }, art)
      await expect(card.getByRole('button').first()).toBeDisabled()
      for (const size of [desktop, { width: 320, height: 700 }]) {
        await page.setViewportSize(size)
        await settled(page)
        await expect(card).toHaveCSS('background-image', /\/theme\/default\/assets\/images\/preview\.svg/)
        await expect(edit).toHaveCSS('color', 'rgb(23, 47, 73)')
        await expect(edit).toBeInViewport({ ratio: 1 })
        await expect(edit).toBeEnabled()
      }
      await edit.focus()
      await page.keyboard.press('Enter')
      const modal = page.locator('.ant-modal:visible')
      await expect(modal.locator('textarea')).toBeVisible()
      await expect(modal.locator('label')).toHaveCount(5)
      await expect(modal.locator('label').first()).toHaveText(
        locale === 'fa-IR' ? 'رنگ قالب' : locale === 'en-US' ? 'Theme color' : '主题色')
      await expect(modal.locator('textarea')).toHaveAccessibleName(
        locale === 'fa-IR' ? 'کد HTML پانوشت' : locale === 'en-US' ? 'Custom footer HTML' : '自定义页脚HTML')
      await page.keyboard.press('Escape')
      await expect(modal).toHaveCount(0)
      await expect(edit).toBeFocused()
      await check(external)
    })
  }
}

test('P10 F17 dark theme preview can use the local artwork under the test CSP', async ({ page, request }) => {
  await signIn(request, page)
  await page.context().addCookies([{ url: origin, name: 'dark_mode', value: '1' }])
  const check = await open(page, 'preview', 'fa-IR', 'admin', 'config/theme')
  await expect(page.locator('html')).toHaveAttribute('data-darkreader-mode', 'dynamic')
  const edit = page.getByTestId('theme-customize')
  await edit.click()
  await expect(page.getByTestId('theme-theme_color')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(edit).toBeFocused()
  await check([])
})

// Measure real glyphs. A visible, nonempty box can still clip the leading digits.
async function checkStats(page: Page, description: string) {
  const issues = await page.locator('.v2board-stats-bar').evaluateAll(bars => {
    const errors: string[] = []
    function rects(element: Element) {
      const range = document.createRange()
      range.selectNodeContents(element)
      return [...range.getClientRects()].filter(r => r.width && r.height)
    }
    function intersects(a: DOMRect, b: DOMRect) {
      return Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
        Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1
    }
    for (const [index, bar] of bars.entries()) {
      if (bar.scrollWidth > bar.clientWidth + 1) errors.push('scrolling bar ' + index)
      for (const card of bar.querySelectorAll('.d-flex > div')) {
        const label = card.querySelector(':scope > .text-muted')!
        const value = card.querySelector('.display-4, .fs-3')!
        const title = label.textContent!.trim()
        const text = rects(label)
        const amount = rects(value)
        const box = card.getBoundingClientRect()
        const icon = card.querySelector('i')?.getBoundingClientRect()
        if (!title || !text.length || !amount.length) errors.push('missing metric')
        if (index === 0 && (!icon?.width || !icon.height)) errors.push('missing icon ' + title)
        if (icon && text.some(r => intersects(r, icon))) errors.push('title overlaps icon ' + title)
        if (amount.some(r => text.some(t => intersects(r, t)) || (icon && intersects(r, icon)))) {
          errors.push('value overlaps header ' + title)
        }
        const parts = [...text, ...amount]
        if (icon) parts.push(icon)
        if (parts.some(r => r.left < Math.max(0, box.left) - 1 || r.right > Math.min(innerWidth, box.right) + 1)) {
          errors.push('outside card ' + title)
        }
        if (value.scrollWidth > value.clientWidth + 1 || getComputedStyle(value).direction !== 'ltr') {
          errors.push('unreadable number ' + title)
        }
        // A multi-line number could still fit in its box after wrapping between digits.
        const first = document.createTreeWalker(value, NodeFilter.SHOW_TEXT).nextNode()!
        const digits = document.createRange()
        digits.setStart(first, 0)
        digits.setEnd(first, first.textContent!.trimEnd().split(' ')[0]!.length)
        if (digits.getClientRects().length !== 1) errors.push('split digits ' + title)
      }
    }
    return errors
  })
  expect(issues, description).toEqual([])
}

// Legacy installs the resize handler as soon as the first chart mounts. It
// assumes all five instances exist, so resize an already rendered dashboard.
async function dashboardReady(page: Page, ui: UI) {
  if (ui === 'legacy') {
    await expect(page.locator('#orderChart svg')).toBeVisible()
    await expect(page.locator('[id$="RankChart"][_echarts_instance_]')).toHaveCount(4)
  } else {
    await expect(page.locator('#orderChart [role="status"]')).toHaveCount(0)
  }
}

for (const ui of ['legacy', 'preview'] as const) {
  for (const locale of ['fa-IR', 'en-US', 'zh-CN']) {
    for (const size of [mobile, desktop]) {
      test('P10 F01 A14 settings forms in view ' + ui + ' ' + locale + ' ' + size.width, async ({ page, request }) => {
        await signIn(request, page)
        await page.setViewportSize(size)
        const finish = await open(page, ui, locale, 'admin', 'config/system')
        const tabs = page.getByRole('tab')
        await expect(tabs).toHaveCount(11)
        const pane = page.locator(ui === 'legacy' ? '.ant-tabs-tabpane-active' : '#system-panel')
        const fields = pane.locator('input:visible, select:visible, button:visible, textarea:visible')
        for (let index = 0; index < 11; index++) {
          const tab = tabs.nth(index)
          if (index) await tab.click()
          await expect(tab).toHaveAttribute('aria-selected', 'true')
          await expect(fields.first()).toBeVisible()
          await settled(page)
          await expectTabInStrip(tab)
          await expect(pane).toHaveCSS('direction', locale === 'fa-IR' ? 'rtl' : 'ltr')
          // A nonempty bounding box can be entirely outside the viewport.
          const reachable = await fields.first().evaluate(node => {
            const rect = node.getBoundingClientRect()
            const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)
            return node.contains(hit)
          })
          expect(reachable, 'first control of tab ' + (index + 1)).toBe(true)
        }
        await finish([])
      })
    }
  }

  for (const locale of ['en-US', 'fa-IR', 'zh-CN']) {
    test('P10 F02 F03 A07 dashboard icons and full amounts ' + ui + ' ' + locale, async ({ page, request }) => {
      await signIn(request, page)
      const examples = [
        { cents: 0, amount: '0.00', unit: 'CNY' },
        { cents: 987654321, amount: '9876543.21', unit: 'USDT' },
        { cents: 8912345678901234, amount: '89123456789012.34', unit: 'تومان' },
      ]
      let sample = examples[0]!
      await page.route('**/stat/getOverride*', async route => {
        const response = await route.fetch()
        const json = await response.json()
        Object.assign(json.data, {
          online_user: 123456, day_income: sample.cents, day_register_total: 34567,
          month_income: sample.cents, last_month_income: 12345678901234,
          commission_last_month_payout: 125, month_register_total: 123456789,
        })
        await route.fulfill({ response, json })
      })
      await page.route('**/config/fetch*', async route => {
        const response = await route.fetch()
        const json = await response.json()
        json.data.site.currency = sample.unit
        await route.fulfill({ response, json })
      })
      const finish = await open(page, ui, locale, 'admin', 'dashboard')
      const bars = page.locator('.v2board-stats-bar')
      for (const example of examples) {
        if (example !== sample) {
          sample = example
          await page.reload()
        }
        const { amount, unit } = sample
        await expect(bars).toHaveCount(2)
        await expect(bars.locator('.display-4')).toHaveText(['123456', amount + unit, '34567'])
        await expect(bars.locator('.fs-3')).toHaveText([
          amount + ' ' + unit, '123456789012.34 ' + unit, '1.25 ' + unit, '123456789',
        ])
        await dashboardReady(page, ui)
        if (ui === 'legacy' && locale === 'fa-IR') {
          await expect(page.locator('#orderChart svg')).toHaveCSS('direction', 'ltr')
        }
        for (const width of [1440, 992, 768, 577, 576, 390, 320]) {
          await page.setViewportSize({ width, height: 900 })
          await settled(page)
          await checkStats(page, locale + ' ' + amount + ' ' + unit + ' @' + width)
        }
      }
      await finish([])
    })
  }

  test('P10 F09 A07 dashboard fits the document ' + ui, async ({ page, request }) => {
    await signIn(request, page)
    const finish = await open(page, ui, 'fa-IR', 'admin', 'dashboard')
    await expect(page.locator('.fa-chart-line.fa-2x')).toBeVisible()
    await expect(page.locator('#orderChart')).toBeVisible()
    await dashboardReady(page, ui)
    const overflow: string[] = []
    for (const size of [desktop, { width: 768, height: 1024 }, mobile, { width: 320, height: 700 }]) {
      await page.setViewportSize(size)
      await settled(page)
      if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) {
        overflow.push(String(size.width))
      }
    }
    await finish(overflow)
  })

  test('P10 F06 U01 Persian language and direction ' + ui, async ({ page, request }) => {
    await state(request)
    await page.setViewportSize(mobile)
    const finish = await open(page, ui, 'fa-IR', 'user', 'login')
    await expect(page.locator('input[type=password]')).toBeVisible()
    await expect(page.locator('body')).toContainText(/[\u0600-\u06ff]/)
    const issues = await page.evaluate(() => {
      const root = document.documentElement
      const result = []
      if (root.lang !== 'fa-IR') result.push('lang=' + root.lang)
      if (getComputedStyle(root).direction !== 'rtl') result.push('direction=' + getComputedStyle(root).direction)
      return result
    })
    await finish(issues)
  })

  test('P10 F07 U11 mobile order amount includes the unit ' + ui, async ({ page, request }) => {
    await customer(request, page, 2)
    await page.setViewportSize(mobile)
    const finish = await open(page, ui, 'fa-IR', 'user', 'order')
    // Legacy keeps the desktop table on narrow screens. Preview renders a list.
    const row = ui === 'legacy'
      ? page.locator('tbody tr').filter({ hasText: 'E2E-COMPLETE-001' }).locator('td')
      : page.locator('a[href="#/order/E2E-COMPLETE-001"] .am-list-extra')
    const amount = row.filter({ hasText: '10.00' }).first()
    await expect(amount).toBeVisible()
    await expect(amount).toContainText('10.00 CNY')
    await finish([])
  })
}

for (const ui of ['legacy', 'preview'] as const) {
  for (const locale of ['fa-IR', 'en-US', 'zh-CN']) {
    test('P10 F04 A14 keyboard order and visible selection ' + ui + ' ' + locale, async ({ page, request }) => {
      await signIn(request, page)
      await page.setViewportSize({ width: 320, height: 700 })
      const finish = await open(page, ui, locale, 'admin', 'config/system')
      const tabs = page.getByRole('tab')
      await expect(tabs).toHaveCount(11)
      const bar = page.getByRole('tablist').first()
      await (ui === 'legacy' ? bar : tabs.first()).focus()
      const forward = locale === 'fa-IR' ? 'ArrowLeft' : 'ArrowRight'
      const back = locale === 'fa-IR' ? 'ArrowRight' : 'ArrowLeft'
      async function move(key: string, index: number) {
        await page.keyboard.press(key)
        const selected = tabs.nth(index)
        await expect(selected).toHaveAttribute('aria-selected', 'true')
        await expect(ui === 'legacy' ? bar : selected).toBeFocused()
        await settled(page)
        await expectTabInStrip(selected)
      }
      for (let i = 1; i < 11; i++) await move(forward, i)
      for (let i = 9; i >= 0; i--) await move(back, i)
      await move('End', 10)
      await move('Home', 0)
      await move(back, 10)
      await page.setViewportSize(desktop)
      await settled(page)
      await page.setViewportSize(mobile)
      await settled(page)
      await expectTabInStrip(tabs.last())
      await finish([])
    })
  }
}

test.describe('A14 Persian touch navigation', () => {
  test.use({ hasTouch: true, viewport: mobile })
  for (const ui of ['legacy', 'preview'] as const) {
    test('P10 F04 scroll buttons, touch and route re-entry ' + ui, async ({ page, request }) => {
      await signIn(request, page)
      const finish = await open(page, ui, 'fa-IR', 'admin', 'config/system')
      const strip = page.locator('.ant-tabs-nav-scroll')
      const left = page.getByRole('button', { name: 'صفحه بعد', exact: true })
      const right = page.getByRole('button', { name: 'صفحه قبل', exact: true })
      const tabs = page.getByRole('tab')
      await expect(tabs).toHaveCount(11)
      await settled(page)
      await expect(right).toBeDisabled()
      await left.tap()
      await expect.poll(() => strip.evaluate(el => el.scrollLeft)).toBeLessThan(-1)
      await right.tap()
      await expect.poll(() => strip.evaluate(el => Math.abs(el.scrollLeft))).toBeLessThanOrEqual(1)
      await left.press('Enter')
      await expect.poll(() => strip.evaluate(el => el.scrollLeft)).toBeLessThan(-1)
      await right.press('Space')
      await expect.poll(() => strip.evaluate(el => Math.abs(el.scrollLeft))).toBeLessThanOrEqual(1)
      await expect(tabs.first()).toHaveAttribute('aria-selected', 'true')
      await tabs.nth(1).tap()
      await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true')
      await settled(page)
      await expectTabInStrip(tabs.nth(1))
      await page.evaluate(() => { location.hash = '/config/payment' })
      await expect(tabs).toHaveCount(0)
      await page.goBack()
      await expect(tabs).toHaveCount(11)
      await tabs.nth(2).tap()
      await expect(tabs.nth(2)).toHaveAttribute('aria-selected', 'true')
      await settled(page)
      await expectTabInStrip(tabs.nth(2))
      const panel = page.getByRole('tabpanel')
      await expect(panel).toBeInViewport()
      await finish([])
    })
  }
})

test('P10 A14 dismissing tab and language changes preserves the draft and locale', async ({ page, request }) => {
  await signIn(request, page)
  await page.setViewportSize(mobile)
  const finish = await open(page, 'preview', 'fa-IR', 'admin', 'config/system')
  const site = page.getByTestId('system-tab-site')
  const input = page.getByTestId('system-app_name')
  const language = page.locator('.admin-language select')
  await input.fill('Unsaved P10')
  await expect(page.getByTestId('system-save')).toBeVisible()
  const prompts: string[] = []
  page.on('dialog', async dialog => {
    prompts.push(dialog.type())
    await dialog.dismiss()
  })
  await site.press('End')
  await expect(site).toBeFocused()
  await expect(site).toHaveAttribute('aria-selected', 'true')
  await expectTabInStrip(site)
  await language.selectOption('en-US')
  expect(prompts).toEqual(['confirm', 'confirm'])
  await expect(language).toHaveValue('fa-IR')
  expect(await page.evaluate(() => localStorage.getItem('v2board.admin.locale'))).toBe('fa-IR')
  await expect(input).toHaveValue('Unsaved P10')
  await page.getByTestId('system-cancel').click()
  await expect(page.getByTestId('system-save')).toHaveCount(0)
  await finish([])
})

const narrowSizes = [mobile, { width: 320, height: 700 }, { width: 768, height: 1024 }]

async function fitsPage(page: Page) {
  await settled(page)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1)
}

// Check actual pointer targets, including the transparent padding around switches.
async function hitTarget(control: Locator) {
  await expect(control).toBeVisible()
  expect(await control.evaluate(node => {
    const box = node.getBoundingClientRect()
    return [-11.5, 0, 11.5].every(dx => [-11.5, 0, 11.5].every(dy =>
      node.contains(document.elementFromPoint(box.x + box.width / 2 + dx, box.y + box.height / 2 + dy))
    ))
  }), '24px target free of adjacent controls').toBe(true)
}

async function visibleColumn(body: Locator, index: number) {
  const hidden = await body.evaluate((element, index) => {
    const bounds = element.getBoundingClientRect()
    return ['thead', 'tbody'].filter(section => {
      const row = element.querySelector<HTMLTableRowElement>(section + ' tr')!
      const cell = row.cells[index < 0 ? row.cells.length + index : index]!
      const box = cell.getBoundingClientRect()
      const y = box.top + box.height / 2
      return box.left < bounds.left - 1 || box.right > bounds.right + 1 ||
        cell.scrollWidth > cell.clientWidth + 1 ||
        [box.left + 2, box.left + box.width / 2, box.right - 2].some(x =>
          !cell.contains(document.elementFromPoint(x, y)))
    })
  }, index)
  expect(hidden, 'covered column ' + index).toEqual([])
}

async function scrollTable(page: Page, body: Locator) {
  await expect(body).toHaveAttribute('tabindex', '0')
  await body.focus()
  await expect(body).toBeFocused()
  const rtl = await body.evaluate(el => getComputedStyle(el).direction === 'rtl')
  const offset = () => body.evaluate(el => Math.abs(el.scrollLeft))
  await page.keyboard.press(rtl ? 'ArrowLeft' : 'ArrowRight')
  await expect.poll(offset).toBeGreaterThan(1)
  await body.evaluate((el, direction) => { el.scrollLeft = direction * el.scrollWidth }, rtl ? -1 : 1)
  await settled(page)
  await expect.poll(() => body.evaluate(el => el.scrollWidth - el.clientWidth - Math.abs(el.scrollLeft)))
    .toBeLessThanOrEqual(1)
  // The final data column must clear the pinned actions at the end.
  await visibleColumn(body, -2)
  await page.keyboard.press(rtl ? 'ArrowRight' : 'ArrowLeft')
  await expect.poll(() => body.evaluate(el => el.scrollWidth - el.clientWidth - Math.abs(el.scrollLeft)))
    .toBeGreaterThan(1)
  await body.evaluate(el => { el.scrollLeft = 0 })
  await expect.poll(offset).toBeLessThanOrEqual(1)
  await fitsPage(page)
}

test.describe('P10 narrow tables', () => {
  test.use({ hasTouch: true })

  for (const ui of ['legacy', 'preview'] as const) {
    for (const locale of ['fa-IR', 'en-US', 'zh-CN']) {
      test(`F09 A19 mirrored server toolbar ${ui} ${locale}`, async ({ page, request }) => {
        await signIn(request, page)
        const finish = await open(page, ui, locale, 'admin', 'server/manage')
        const search = page.locator('#main-container input.ant-input')
        await expect(search).toBeVisible()
        for (const size of [desktop, ...narrowSizes]) {
          await page.setViewportSize(size)
          await fitsPage(page)
          const layout = await search.evaluate(input => {
            const bar = input.parentElement!
            const [add, sort] = bar.querySelectorAll('button')
            const rtl = getComputedStyle(bar).direction === 'rtl'
            // Compare logical coordinates measured from the start of the row.
            function rect(node: Element) {
              const { left, right, top, bottom } = node.getBoundingClientRect()
              return { start: rtl ? -right : left, end: rtl ? -left : right, top, bottom }
            }
            const a = rect(add!), b = rect(input), c = rect(sort!), bounds = rect(bar)
            return {
              rtl, addInset: a.start - bounds.start, sortInset: bounds.end - c.end,
              searchGap: b.start - a.end, orderGap: c.top >= b.bottom ? c.top - b.bottom : c.start - b.end,
              singleRow: Math.abs(c.top - a.top) < 1,
            }
          })
          expect(layout.rtl).toBe(locale === 'fa-IR')
          expect(layout.addInset).toBeGreaterThan(0)
          expect(Math.abs(layout.addInset - layout.sortInset)).toBeLessThanOrEqual(1)
          expect(layout.searchGap).toBeGreaterThanOrEqual(7)
          expect(layout.orderGap).toBeGreaterThanOrEqual(7)
          if (size.width >= 390) expect(layout.singleRow).toBe(true)
        }
        await search.fill('test')
        await expect(search).toHaveValue('test')
        await search.clear()
        await finish([])
      })
    }

    for (const locale of ['fa-IR', 'en-US']) {
      for (const [panel, route, id] of [
        ['admin', 'user', 'A05'], ['admin', 'ticket', 'A10'], ['user', 'ticket', 'U15'],
      ] as const) {
        test(`F05 F10 ${id} status, actions and scrolling ${ui} ${locale}`, async ({ page, request }) => {
          if (panel === 'admin') await signIn(request, page)
          else await customer(request, page, 2)
          // Other workflows close the seeded ticket. Keep this layout check
          // independent of their order without saving or reopening a ticket.
          if (route === 'ticket') {
            await page.route('**/ticket/fetch*', async route => {
              const response = await route.fetch()
              const json = await response.json()
              json.data = [{
                id: 987, subject: 'Layout test 待处理', status: 0, reply_status: 0, level: 1,
                created_at: 1700000000, updated_at: 1700000000,
              }]
              if (panel === 'admin') json.total = 1
              await route.fulfill({ response, json })
            })
          }
          await page.setViewportSize(mobile)
          const finish = await open(page, ui, locale, panel, route)
          const body = page.locator('#main-container .ant-table-body').first()
          await expect(body.locator('tbody tr').first()).toBeVisible()
          if (route === 'ticket') {
            await expect(body.locator('tbody')).toContainText('Layout test 待处理')
            if (panel === 'user') {
              await expect(body.locator('tbody tr td').nth(3)).toContainText(locale === 'fa-IR' ? 'در انتظار بررسی' : 'Pending')
            }
          }
          for (const size of narrowSizes) {
            await page.setViewportSize(size)
            await fitsPage(page)
            if (route === 'ticket') await visibleColumn(body, 2)
            await visibleColumn(body, route === 'user' ? 2 : 3)
            // Ant renders a separate physical copy of the last cell on wider screens.
            const copy = page.locator('.ant-table-fixed-right')
            const actions = (await copy.isVisible() ? copy : body).locator('tbody tr').first().locator('td').last()
            const links = actions.locator('a,button')
            await expect(links).toHaveCount(route === 'user' ? 1 : 2)
            for (const link of await links.all()) await hitTarget(link)
            await scrollTable(page, body)
          }
          if (ui === 'preview') {
            await page.setViewportSize(mobile)
            await settled(page)
            if (id === 'A05') {
              await page.getByTestId('user-row-actions').first().tap()
              await expect(page.getByRole('menu')).toBeVisible()
              await page.keyboard.press('Escape')
              await expect(page.getByRole('menu')).toHaveCount(0)
            } else if (id === 'U15') {
              await page.getByTestId('ticket-close').first().tap()
              await expect(page.getByTestId('ticket-close-confirm')).toBeVisible()
              await page.getByTestId('ticket-cancel').tap()
              await expect(page.getByTestId('ticket-close-confirm')).toHaveCount(0)
            }
          }
          await finish([])
        })
      }

      test(`F10 A01 plan sort and switch targets ${ui} ${locale}`, async ({ page, request }) => {
        await signIn(request, page)
        await page.setViewportSize(mobile)
        const finish = await open(page, ui, locale, 'admin', 'plan')
        const body = page.locator('.ant-table-scroll .ant-table-body')
        const row = body.locator('tbody tr').first()
        await expect(row).toBeVisible()
        const switches = row.getByRole('switch')
        await expect(switches).toHaveCount(2)
        for (const size of narrowSizes) {
          await page.setViewportSize(size)
          await fitsPage(page)
          await hitTarget(row.locator('.plan-sort, .anticon-menu'))
          for (const control of await switches.all()) await hitTarget(control)
          await scrollTable(page, body)
        }
        await finish([])
      })

      test(`F09 A04 group operations fit ${ui} ${locale}`, async ({ page, request }) => {
        await signIn(request, page)
        const finish = await open(page, ui, locale, 'admin', 'server/group')
        const body = page.locator('#main-container .ant-table-body')
        await expect(body.locator('tbody tr').first()).toBeVisible()
        for (const size of narrowSizes) {
          await page.setViewportSize(size)
          await fitsPage(page)
          await visibleColumn(body, -1)
        }
        await finish([])
      })
    }

    test('F09 U13 invitation action fits ' + ui, async ({ page, request }) => {
      await customer(request, page, 2)
      const finish = await open(page, ui, 'en-US', 'user', 'invite')
      const action = page.locator('#main-container .block-header button').first()
      for (const size of narrowSizes) {
        await page.setViewportSize(size)
        await fitsPage(page)
        await expect(action).toBeInViewport({ ratio: 1 })
      }
      await finish([])
    })
  }
})

// These three surfaces use solid backgrounds with a possible translucent input layer.
async function textContrast(target: Locator) {
  await expect(target).toBeVisible()
  return target.evaluate(node => {
    const channels = (color: string) => color.match(/[\d.]+/g)!.map(Number)
    const blend = (rgba: number[], base: number[], alpha = rgba[3] ?? 1) =>
      base.map((value, i) => value * (1 - alpha) + rgba[i]! * alpha)
    const luminance = (rgb: number[]) => rgb.reduce((sum, channel, i) => {
      const c = channel / 255
      return sum + [0.2126, 0.7152, 0.0722][i]! * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
    }, 0)
    const style = getComputedStyle(node, node.matches('input') ? '::placeholder' : null)
    const layers: number[][] = []
    for (let el: Element | null = node; el; el = el.parentElement) {
      const layer = channels(getComputedStyle(el).backgroundColor)
      layers.push(layer)
      if (layer[3] === undefined || layer[3] === 1) break
    }
    const bg = layers.reduceRight((base, layer) => blend(layer, base), [255, 255, 255])
    const color = channels(style.color)
    const a = luminance(blend(color, bg, Number(style.opacity) * (color[3] ?? 1)))
    const b = luminance(bg)
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
  })
}

for (const ui of ['legacy', 'preview'] as const) {
  test('P10 F06 F11 switch language, reload, sign in and open usage ' + ui, async ({ page, request }) => {
    await state(request)
    await page.setViewportSize(mobile)
    await page.context().addCookies([{ url: origin, name: 'i18n', value: 'en-US' }])
    const errors: string[] = []
    page.on('pageerror', e => errors.push(e.name))
    await page.goto('/?ui=' + ui + '#/login')
    const html = page.locator('html')
    await expect(html).toHaveAttribute('lang', 'en-US')
    await expect(html).toHaveCSS('direction', 'ltr')
    if (ui === 'legacy') {
      await page.locator('.v2board-login-i18n-btn').click()
      await page.locator('.ant-dropdown-menu-item').filter({ hasText: 'فارسی' }).click()
    } else await page.getByTestId('user-language').selectOption('fa-IR')
    await expect(html).toHaveAttribute('lang', 'fa-IR')
    await page.reload()
    await expect(html).toHaveAttribute('dir', 'rtl')
    const email = page.locator('input[type=text]').first()
    await expect(email).toHaveAccessibleName('ایمیل')
    await expect(email).toHaveCSS('direction', 'ltr')
    await email.fill('sample1@example.test')
    await page.locator('input[type=password]').fill(process.env.E2E_PASSWORD!)
    await page.locator('button.font-w400, [data-testid=login-submit]').first().click()
    await expect(page).toHaveURL(/#\/dashboard$/)
    await page.locator('header .fa-bars, [data-testid=user-menu]').first().click()
    const menu = page.locator('#sidebar')
    await menu.getByText('جزئیات مصرف', { exact: true }).click()
    await expect(page).toHaveURL(/#\/traffic$/)
    await expect(page.locator('#main-container')).toContainText('جزئیات مصرف')
    await expect(html).toHaveAttribute('lang', 'fa-IR')
    await expect(html).toHaveCSS('direction', 'rtl')
    // An RTL popup can escape the left edge without increasing scrollWidth.
    await page.setViewportSize({ width: 320, height: 700 })
    await fitsPage(page)
    await page.locator('#page-header .fa-user-circle, [data-testid=user-account]').first().click()
    const account = page.locator('#page-header .dropdown-menu')
    await expect(account).toBeVisible()
    await settled(page)
    await expect(account).toBeInViewport({ ratio: 1 })
    await hitTarget(account.getByText('پروفایل', { exact: true }))
    await hitTarget(account.getByText('خروج', { exact: true }))
    expect(errors).toEqual([])
  })

  for (const locale of ['en-US', 'fa-IR']) {
    test(`P10 F11 U09 plan label without translating the name ${ui} ${locale}`, async ({ page, request }) => {
      await customer(request, page, 2)
      await respond(page, 'user/plan/fetch', [{
        id: 1, name: 'Demo 即将售罄', show: 1, renew: 1, capacity_limit: 2, content: '30 GB',
        transfer_enable: 30, month_price: 500, onetime_price: null,
      }])
      const finish = await open(page, ui, locale, 'user', 'plan')
      await expect(page.locator('.v2board-sold-out-tag')).toHaveText(locale === 'fa-IR' ? 'ظرفیت رو به اتمام' : 'Almost sold out')
      await expect(page.locator('.block-title').filter({ hasText: 'Demo 即将售罄' })).toBeVisible()
      await finish([])
    })
  }

  for (const locale of ['en-US', 'fa-IR', 'zh-CN', 'zh-TW', 'ja-JP', 'ko-KR', 'vi-VN']) {
    test(`P10 F12 filled password fields and mismatch ${ui} ${locale}`, async ({ page, request }) => {
      test.setTimeout(60_000)
      await state(request)
      await page.setViewportSize({ width: 320, height: 700 })
      for (const route of ['register', 'forgetpassword', 'profile']) {
        const profile = route === 'profile'
        if (profile) await customer(request, page)
        // A hash-only change has no document response for open() to verify.
        if (route === 'forgetpassword') await page.goto('about:blank')
        const finish = await open(page, ui, locale, 'user', route)
        const fields = page.locator('input[type=password]')
        await expect(fields).toHaveCount(profile ? 3 : 2)
        await expect(page.locator('html')).toHaveAttribute('lang', locale)
        await expect(page.locator('html')).toHaveCSS('direction', locale === 'fa-IR' ? 'rtl' : 'ltr')
        if (!profile) await page.locator('input[type=text]').first().fill('layout@example.test')
        if (route === 'forgetpassword') await page.locator('input[type=text]').nth(1).fill('123456')
        for (const field of await fields.all()) await field.fill('Temporary#102')
        const confirm = fields.last()
        await confirm.fill('Temporary#103')
        const labels = await fields.evaluateAll(nodes => nodes.map(node => {
          const label = (node as HTMLInputElement).labels?.[0]
          return label?.offsetWidth && label.offsetHeight ? label.innerText.trim() : ''
        }))
        expect(labels).not.toContain('')
        expect(new Set(labels).size).toBe(labels.length)
        const submit = profile
          ? confirm.locator('xpath=ancestor::div[contains(@class,"row")][1]').locator('button.ant-btn-primary')
          : page.locator('button.btn-block.font-w400, [data-testid=register-submit], [data-testid=forget-submit]').first()
        await submit.click()
        const error = page.locator('.password-error[role=alert]')
        await expect(error).toBeVisible()
        await expect(confirm).toHaveAccessibleDescription(await error.innerText())
        await expect(confirm).toHaveAttribute('aria-invalid', 'true')
        await expect(confirm).toBeFocused()
        await fitsPage(page)
        await confirm.fill('Temporary#102')
        await expect(error).toHaveCount(0)
        await expect(confirm).not.toHaveAttribute('aria-invalid', 'true')
        await finish([])
      }
    })
  }

  for (const dark of [false, true]) {
    test(`P10 F13 readable hints ${ui} ${dark ? 'dark' : 'light'}`, async ({ page, request }) => {
      await state(request)
      await page.setViewportSize(mobile)
      await page.context().addCookies([
        { url: origin, name: 'i18n', value: 'fa-IR' },
        { url: origin, name: 'dark_mode', value: dark ? '1' : '0' },
      ])
      for (const [route, selector, sample] of [
        ['login', '.v2board-auth-box input', 0],
        ['register', '.password-error', 0],
        ['dashboard', '.v2board-shortcuts-item .description', 1],
        ['plan/2', '.v2board-input-coupon', 2],
      ] as const) {
        if (sample) await customer(request, page, sample)
        if (route === 'register') await page.goto('about:blank')
        const response = await page.goto('/?ui=' + ui + '#/' + route)
        expect(response?.status()).toBe(200)
        if (route === 'register') {
          await page.locator('input[type=text]').first().fill('layout@example.test')
          const passwords = page.locator('input[type=password]')
          await passwords.first().fill('Temporary#102')
          await passwords.last().fill('Temporary#103')
          await passwords.last().press('Enter')
          await expect(passwords.last()).toBeFocused()
        }
        const hint = page.locator(selector).first()
        await expect(hint).toBeVisible()
        if (dark) await expect(page.locator('html')).toHaveAttribute('data-darkreader-mode', 'dynamic')
        await settled(page)
        expect(await textContrast(hint), route).toBeGreaterThanOrEqual(4.5)
        if (route === 'login' || route === 'plan/2') {
          await hint.focus()
          await settled(page)
          expect(await textContrast(hint), route + ' focused').toBeGreaterThanOrEqual(4.5)
        }
      }
    })
  }
}
