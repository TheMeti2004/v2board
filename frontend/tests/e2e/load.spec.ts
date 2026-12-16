import { writeFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { legacy, origin, preview, signIn } from './session'
import { customer, legacy as userLegacy, preview as userPreview } from './customer'

// The same ready signal is used for both implementations of each page.
const routes = [
  ['plan','/plan','tbody td','Demo Ultimate'],
  ['A02','/login','input[type=password]',''],
  ['A03','/','input[type=password]',''],
  ['A04','/server/group','tbody','Local Demo'],
  ['A05','/user','tbody','sample2@example.test'],
  ['A06','/order','tbody','Demo Premium'],
  ['A07','/dashboard','.v2board-stats-bar',''],
  ['A08','/notice','.ant-table-placeholder',''],
  ['A09','/knowledge','.ant-table-placeholder',''],
  ['A10','/ticket','tbody','Demo ticket'],
  ['A11','/ticket/1','main, .js-chat-messages','Sample question'],
  ['A12','/coupon','.ant-table-placeholder',''],
  ['A13','/giftcard','.ant-table-placeholder',''],
  ['A14','/config/system','.form-control',''],
  ['A15','/config/theme','.bg-image.bg-primary',''],
  ['A16','/config/payment','.ant-table-placeholder',''],
  ['A17','/queue','.block-header','Overview'],
  ['A18','/server/route','.ant-table-placeholder',''],
  ['A19','/server/manage','.ant-table-placeholder',''],
  ['U01','/login','input[type=password]',''],
  ['U02','/','input[type=password]',''],
  ['U03','/register','input[type=password]',''],
  ['U04','/forgetpassword','input[type=password]',''],
  ['U05','/dashboard','.progress',''],
  ['U06','/profile','input[type=password]',''],
  ['U07','/node','.alert-dark',''],
  ['U08','/traffic','.ant-table-placeholder',''],
  ['U09','/plan','.block-header.plan','Demo Premium'],
  ['U10','/plan/2','.v2board-select','10.00'],
  ['U11','/order','tbody td','E2E-COMPLETE-001'],
  ['U12','/order/E2E-COMPLETE-001','.v2board-order-info','E2E-COMPLETE-001'],
  ['U13','/invite','.display-4','0.00'],
  ['U14','/knowledge','.v2board-knowledge-search-bar',''],
  ['U15','/ticket','tbody td','Demo ticket'],
  ['U16','/ticket/1','.js-chat-messages','Sample question'],
] as const

// Playwright routing turns off the HTTP cache. The test proxy enforces same-origin CSP.
for (const [id, route, target, content] of routes) {
  test('compare cold and warm loads for ' + id, async ({ browser, request }) => {
    const samples = []
    for (let run = 1; run <= 3; run++) {
      const order = run % 2 ? [legacy, preview] : [preview, legacy]
      for (const path of order) {
        const user = id.startsWith('U')
        const context = await browser.newContext({ baseURL:origin, serviceWorkers:'block', viewport:{width:1440,height:900} })
        try {
          const unexpected: string[] = []
          context.on('request', r => {
            const url = new URL(r.url())
            // The old A15 bundle hardcodes this photo. The gateway CSP blocks it
            // before transfer. Fail for any other origin or any external response.
            if (id === 'A15' && path === legacy && r.resourceType() === 'image' &&
              url.origin === 'https://images.unsplash.com' && url.pathname === '/photo-1567095761054-7a02e69e5c43') return
            if (url.origin !== origin) unexpected.push(r.resourceType())
          })
          context.on('response', r => {
            if (new URL(r.url()).origin !== origin) unexpected.push('external response')
          })
          const page = await context.newPage()
          if (user) await page.addInitScript(() => {
            if (location.origin === 'http://127.0.0.1:18080') localStorage.setItem('umi_locale','en-US')
          })
          let documents = 0
          page.on('request', request => {
            if (request.isNavigationRequest() && request.frame() === page.mainFrame()) documents++
          })
          if (user) {
            if (id >= 'U05') await customer(request,page,id >= 'U09' ? 2 : 1)
          } else if (id !== 'A02' && id !== 'A03') await signIn(request, page)
          for (const cache of ['cold','warm']) {
            if (cache === 'warm') await page.goto('about:blank')
            // A legacy redirect can replace the document and reset performance.now() in the tab.
            documents = 0
            const start = performance.now()
            await page.goto(user ? (path === legacy ? userLegacy : userPreview) + route.slice(1) : path.replace('/plan',route))
            await page.waitForFunction(([selector, text]) => Array.from(document.querySelectorAll(selector!))
              .some(node => node.textContent?.includes(text!) && node.getBoundingClientRect().width),[target,content])
            const sample = await page.evaluate(async () => {
              await document.fonts.ready
              await new Promise(resolve => requestAnimationFrame(resolve))
              const entries = performance.getEntriesByType('resource') as PerformanceResourceTiming[]
              function assets(extension: string) {
                const files = entries.filter(entry => new URL(entry.name).pathname.endsWith(extension))
                return {
                  bytes: files.reduce((total, file) => total + file.decodedBodySize, 0),
                  transferred: files.reduce((total, file) => total + file.transferSize, 0),
                  cached: files.filter(file => !file.transferSize && file.decodedBodySize).length,
                }
              }
              return { documentMs: Math.round(performance.now()), js: assets('.js'), css: assets('.css') }
            })
            const readyMs = Math.round(performance.now() - start)
            if (!user && run === 1 && cache === 'cold' && id !== 'plan' && path === legacy) {
              const phase = id >= 'A12' ? 'P4' : 'P3'
              await page.screenshot({path:'test-results/'+phase+'-'+id+'-legacy.png',animations:'disabled'})
            }
            expect(unexpected).toEqual([])
            expect(sample.js.bytes).toBeGreaterThan(0)
            expect(sample.css.bytes).toBeGreaterThan(0)
            if (cache === 'warm') expect(sample.js.cached + sample.css.cached).toBeGreaterThan(0)
            samples.push({ run, ui:path === legacy ? 'legacy' : 'preview', cache, readyMs, documents, ...sample })
          }
        } finally {
          await context.close()
        }
      }
    }
    writeFileSync('test-results/'+id+'-loads.json', JSON.stringify(samples, null, 2) + '\n')
  })
}
