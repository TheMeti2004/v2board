import { writeFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { legacy, origin, preview, signIn } from './session'

// Playwright routing turns off the HTTP cache. The test proxy enforces same-origin CSP.
test('compare cold and warm plan loads in three independent browser contexts per UI', async ({ browser, request }) => {
  const samples = []
  for (let run = 1; run <= 3; run++) {
    const order = run % 2 ? [legacy, preview] : [preview, legacy]
    for (const path of order) {
      const context = await browser.newContext({ baseURL:origin, serviceWorkers:'block', viewport:{width:1440,height:900} })
      try {
        const unexpected: string[] = []
        context.on('request', r => {
          if (new URL(r.url()).origin !== origin) unexpected.push(r.resourceType())
        })
        const page = await context.newPage()
        await signIn(request, page)
        for (const cache of ['cold','warm']) {
          if (cache === 'warm') await page.goto('about:blank')
          await page.goto(path)
          await page.waitForFunction(() => {
            const cells = document.querySelectorAll('.ant-table-tbody td')
            return Array.from(cells).some(cell => cell.textContent?.includes('Demo Ultimate') && cell.getBoundingClientRect().width)
          })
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
            return { readyMs: Math.round(performance.now()), js: assets('.js'), css: assets('.css') }
          })
          expect(unexpected).toEqual([])
          expect(sample.js.bytes).toBeGreaterThan(0)
          expect(sample.css.bytes).toBeGreaterThan(0)
          if (cache === 'warm') expect(sample.js.cached + sample.css.cached).toBeGreaterThan(0)
          samples.push({ run, ui:path === legacy ? 'legacy' : 'preview', cache, ...sample })
        }
      } finally {
        await context.close()
      }
    }
  }
  writeFileSync('test-results/plan-loads.json', JSON.stringify(samples, null, 2) + '\n')
})
