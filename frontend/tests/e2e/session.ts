import { expect, type APIRequestContext, type Page } from '@playwright/test'

export const origin = 'http://127.0.0.1:18080'
export const preview = '/test-admin?ui=preview#/plan'
export const legacy = '/test-admin?ui=legacy#/plan'
export const link = (page: Page) => page.getByTestId('exit-preview')
export const rows = (page: Page) => page.locator('.ant-table-scroll .ant-table-body tbody tr')

export async function state(request: APIRequestContext) {
  const data = await (await request.get('/__e2e', { maxRedirects: 0 })).json()
  if (!process.env.E2E_RUN || data.run !== process.env.E2E_RUN) throw Error('Wrong test stack')
  return data
}

export async function login(request: APIRequestContext, sample: number) {
  await state(request)
  const response = await request.post('/api/v1/passport/auth/login', {
    maxRedirects: 0, form: { email: `sample${sample}@example.test`, password: process.env.E2E_PASSWORD! },
  })
  expect(response.status()).toBe(200)
  const { data } = await response.json()
  expect(typeof data.auth_data).toBe('string')
  return data.auth_data as string
}

export async function signIn(request: APIRequestContext, page: Page) {
  const token = await login(request, 0)
  await page.context().addInitScript(token => {
    if (location.origin === 'http://127.0.0.1:18080' && !localStorage.getItem('authorization')) {
      localStorage.setItem('authorization', token)
    }
  }, token)
  return token
}

export async function isolate({ page }: { page: Page }) {
  await page.context().route('**/*', route =>
    new URL(route.request().url()).origin === origin ? route.continue() : route.abort())
  await page.clock.setFixedTime(new Date('2026-12-15T12:00:00Z'))
}
