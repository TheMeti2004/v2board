import { expect, test } from '@playwright/test'
import { capture, customer, fillAccount, legacy, loginForm, preview, respond } from './customer'
import { isolate, login, origin, state } from './session'

test.beforeEach(isolate)

test('entry, login, direct link, dark mode and sign out use one isolated customer session', async ({page,request}) => {
  await state(request)
  await page.goto(preview)
  await expect(page.getByTestId('login-submit')).toBeEnabled()
  await page.keyboard.press('Tab')
  await expect(page.getByTestId('login-email')).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(page.getByTestId('login-password')).toBeFocused()
  await page.goto(preview+'traffic')
  await expect(page).toHaveURL(origin+preview+'login?redirect=traffic')
  await loginForm(page)
  await expect(page.getByTestId('user-account')).toBeVisible()
  await expect(page).toHaveURL(origin+preview+'traffic')
  await page.goto('/?ui=preview#dashboard?tab=usage')
  await expect(page).toHaveURL(origin+preview+'dashboard?tab=usage')
  await expect(page.getByTestId('dashboard-usage')).toBeVisible()
  await page.getByTestId('user-dark').click()
  await expect(page.getByTestId('user-dark')).toHaveAttribute('aria-pressed','true')
  await page.reload()
  await expect(page.getByTestId('user-dark')).toHaveAttribute('aria-pressed','true')
  await page.getByTestId('user-dark').click()
  await page.goto(preview)
  await expect(page).toHaveURL(origin+preview+'dashboard')
  await page.getByTestId('user-account').click()
  await page.getByTestId('user-logout').click()
  await expect(page.getByTestId('login-submit')).toBeEnabled()
  await page.goBack()
  await expect(page.getByTestId('login-submit')).toBeVisible()
  await expect(page.locator('#sidebar')).toHaveCount(0)
})

test('login link consumed only once, redirects internally, no retry after expiry or reload', async ({page,request}) => {
  const token = await login(request,1)
  let calls = 0
  await page.route('**/passport/auth/token2Login?*',route => {
    calls++
    return calls === 1 ? route.fulfill({json:{data:{auth_data:token}}}) :
      route.fulfill({status:500,json:{message:'Token error'}})
  })
  await page.goto(preview+'login?verify=example&redirect=https%3A%2F%2Fexample.invalid')
  await expect(page.getByTestId('user-account')).toBeVisible()
  await expect(page).toHaveURL(origin+preview+'dashboard')
  await page.reload()
  await expect(page.getByTestId('user-account')).toBeVisible()
  expect(calls).toBe(1)
  await page.getByTestId('user-account').click()
  await page.getByTestId('user-logout').click()
  await page.goto(preview+'login?verify=expired')
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(page).toHaveURL(origin+preview+'login')
  await page.reload()
  await expect(page.getByTestId('login-submit')).toBeEnabled()
  expect(calls).toBe(2)
})

test('custom homepage stays isolated for both guest and member, bad input falls back', async ({page,request}) => {
  let homepage = Buffer.from(encodeURI('<h1>Test home</h1><a href="/elsewhere">Read</a><script>window.open("/")</script>')).toString('base64')
  await page.route(origin+'/?ui=preview',async route => {
    const response = await route.fetch()
    const body = (await response.text()).replace('window.settings = {','window.settings = { homepage:'+JSON.stringify(homepage)+',')
    await route.fulfill({response,body})
  })
  for (const guest of [true,false]) {
    if (!guest) await customer(request,page)
    await page.goto(preview)
    await expect(page.frameLocator('iframe').getByRole('heading')).toHaveText('Test home')
    await expect(page.frameLocator('iframe').locator('script,a[href]')).toHaveCount(0)
    await expect(page.locator('iframe')).toHaveAttribute('sandbox','')
    if (guest) await capture(page,'homepage')
  }
  homepage = '?'
  await page.reload()
  await expect(page.getByTestId('user-account')).toBeVisible()
})

test('closed, invited, verified and captcha registration with terms and validation feedback', async ({page}) => {
  const config = { is_register_closed:1, is_recaptcha:1, recaptcha_site_key:'mock', is_invite_force:1,
    is_email_verify:1, tos_url:origin+'/terms', email_whitelist_suffix:['example.test'] }
  await respond(page,'guest/comm/config',config)
  await page.goto(preview+'register')
  await expect(page.getByRole('alert')).toContainText('closed')
  await expect(page.getByTestId('register-submit')).toHaveCount(0)
  await respond(page,'guest/comm/config',{...config,is_register_closed:0})
  // The isolated test gateway deliberately forbids all third-party scripts.
  await page.addInitScript(`window.grecaptcha = {
      ready(cb){ cb() },reset(){},render(el,config){
        const btn = document.createElement('button')
        btn.type='button'; btn.textContent='Simulated verification'
        btn.onclick=()=>config.callback('simulated')
        el.append(btn); return 1
      }}`)
  let sent = 0, registrations = 0
  await page.route('**/passport/comm/sendEmailVerify',route => {
    expect(route.request().postDataJSON()).toEqual({email:'reader@example.test',isforget:0,recaptcha_data:'simulated'})
    sent++
    return route.fulfill({json:{data:true}})
  })
  await page.route('**/passport/auth/register',route => {
    const body = route.request().postDataJSON()
    expect([body.invite_code,body.email,body.email_code,body.recaptcha_data]).toEqual(['TRIAL','reader@example.test','123456','simulated'])
    registrations++
    return registrations === 1 ? route.fulfill({status:500,json:{message:'Invalid invitation code'}}) :
      route.fulfill({json:{data:{auth_data:'unused'}}})
  })
  await page.goto('about:blank')
  await page.goto(preview+'register?code=TRIAL')
  await expect(page.getByTestId('register-invite')).toHaveValue('TRIAL')
  await fillAccount(page,'register','reader')
  const verify = page.getByText('Simulated verification')
  await expect(page.getByTestId('send-code')).toBeDisabled()
  await verify.click()
  await expect(page.getByTestId('register-submit')).toBeDisabled()
  await page.getByTestId('send-code').click()
  await expect(page.getByTestId('send-code')).toBeDisabled()
  await page.getByTestId('register-code').fill('123456')
  await page.locator('label[for=register-tos]').click({position:{x:1,y:8}})
  await expect(page.getByTestId('register-tos')).toBeChecked()
  await verify.click()
  await page.getByTestId('register-submit').click()
  await expect(page.getByRole('alert')).toContainText('Invalid code')
  await verify.click()
  await page.getByTestId('register-submit').click()
  await expect(page.getByTestId('login-email')).toBeVisible()
  expect([sent,registrations]).toEqual([1,2])
})

test('password recovery waits before resend, rejects wrong code, then returns to login', async ({page}) => {
  await page.clock.install()
  let sends = 0
  await page.route('**/passport/comm/sendEmailVerify',route => {
    sends++
    expect(route.request().postDataJSON().isforget).toBe(1)
    return route.fulfill({json:{data:true}})
  })
  await page.route('**/passport/auth/forget',route => route.request().postDataJSON().email_code === '123456'
    ? route.fulfill({json:{data:true}}) : route.fulfill({status:500,json:{message:'Incorrect email verification code'}}))
  await page.goto(preview+'forgetpassword')
  await fillAccount(page,'forget')
  await page.getByTestId('send-code').click()
  await expect(page.getByTestId('send-code')).toBeDisabled()
  await page.clock.runFor(61000)
  await expect(page.getByTestId('send-code')).toBeEnabled()
  expect(sends).toBe(1)
  await page.getByTestId('forget-code').fill('111111')
  await page.getByTestId('forget-submit').click()
  await expect(page.getByRole('alert')).toContainText('Invalid code')
  await page.getByTestId('forget-code').fill('123456')
  await page.getByTestId('forget-submit').click()
  await expect(page.getByTestId('login-submit')).toBeEnabled()
})

test('a prior code sent in another tab produces a wait message', async ({page}) => {
  await page.route('**/passport/comm/sendEmailVerify',route => route.fulfill({
    status:500,json:{message:'Email verification code has been sent, please request again later'},
  }))
  await page.goto(preview+'forgetpassword')
  await page.getByTestId('forget-email').fill('reader@example.test')
  await page.getByTestId('send-code').click()
  await expect(page.getByRole('alert')).toContainText('Please wait')
})

test('an expired session retains the requested customer page after authentication', async ({page}) => {
  for (const path of ['?redirect=traffic','traffic?tab=month']) {
    await page.goto('/api/v1/health')
    await page.evaluate(() => localStorage.setItem('authorization','expired'))
    await page.goto(preview+path)
    await expect(page.getByTestId('login-submit')).toBeEnabled()
    await expect(page).toHaveURL(/#\/login\?redirect=traffic/)
    await loginForm(page)
    await expect(page.getByTestId('user-traffic')).toBeVisible()
    await expect(page).toHaveURL(origin+preview+(path.startsWith('?')?'traffic':path))
  }
})

test('unknown user build falls back once, and the default still uses legacy', async ({page}) => {
  await page.goto('/#/login')
  await expect(page.locator('input[type=password]')).toBeVisible()
  await expect(page.getByTestId('login-submit')).toHaveCount(0)
  let failed = 0
  await page.route('**/build/v2board/user/*.js',route => { failed++; return route.abort() })
  await page.goto(preview+'login')
  await expect(page).toHaveURL(origin+legacy+'login')
  await expect(page.locator('input[type=password]')).toBeVisible()
  expect(failed).toBe(1)
})
