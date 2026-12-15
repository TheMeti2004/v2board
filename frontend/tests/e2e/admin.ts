import { expect, type APIRequestContext, type Page } from '@playwright/test'

export const path = (at: string) => '/test-admin?ui=preview#/' + at
export const btn = (page: Page, id: string) => page.getByTestId(id)
const admin = '/api/v1/test-admin/'
export function response(page: Page, endpoint: string) {
  return page.waitForResponse(r => r.url().split('?')[0]?.endsWith(admin + endpoint) === true)
}
export async function saved(page: Page, endpoint: string, button: string) {
  const wait = response(page, endpoint)
  await btn(page, button).click()
  const result = await wait
  expect(result.status(), endpoint).toBe(200)
  return result.request().postDataJSON()
}
export async function api(request: APIRequestContext, token: string, endpoint: string, data?: object, status = 200) {
  const result = await request.fetch('/api/v1/' + endpoint, {
    headers: { Authorization: token, Accept: 'application/json' },
    method: data ? 'POST' : 'GET', data, maxRedirects: 0,
  })
  expect(result.status(), endpoint).toBe(status)
  if (status === 200) return (await result.json()).data
}
