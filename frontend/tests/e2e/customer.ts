import { expect, type APIRequestContext, type Page } from '@playwright/test'
import { login, origin } from './session'

export const preview = '/?ui=preview#/'
export const legacy = '/?ui=legacy#/'
export async function customer(request:APIRequestContext, page:Page, index = 1) {
  const token = await login(request,index)
  await page.goto('/api/v1/health')
  await page.evaluate(value => localStorage.setItem('authorization', value),token)
  return token
}

export async function respond(page:Page,path:string,data:unknown) {
  await page.route(origin+'/api/v1/'+path,route => route.fulfill({json:{data}}))
}

export async function capture(page:Page,id:string) {
  await page.evaluate(async () => {
    await document.fonts.ready
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  })
  await page.screenshot({path:'test-results/P5-'+id+'.png',animations:'disabled'})
}

export async function fillAccount(page:Page, type:'register'|'forget', email = 'reader@example.test') {
  await page.getByTestId(type+'-email').fill(email)
  await page.getByTestId(type+'-password').fill(process.env.E2E_PASSWORD!)
  await page.getByTestId(type+'-confirm').fill(process.env.E2E_PASSWORD!)
}

export async function loginForm(page:Page) {
  await expect(page.getByTestId('login-submit')).toBeEnabled()
  await page.getByTestId('login-email').fill('sample1@example.test')
  await page.getByTestId('login-password').fill(process.env.E2E_PASSWORD!)
  await page.getByTestId('login-submit').click()
}
