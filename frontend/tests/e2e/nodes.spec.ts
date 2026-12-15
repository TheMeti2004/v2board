import { expect, test } from '@playwright/test'
import { isolate, signIn, state } from './session'
import { api, btn, path, response, saved } from './admin'

test.beforeEach(isolate)

const examples = {
  vmess: {network:'tcp',tls:0},
  vless: {network:'tcp',tls:0},
  trojan: {network:'tcp',allow_insecure:0},
  shadowsocks: {cipher:'aes-128-gcm'},
  anytls: {insecure:0},
  hysteria: {version:1,insecure:0},
  tuic: {insecure:0,disable_sni:0,zero_rtt_handshake:0},
  v2node: {protocol:'vmess',network:'tcp',tls:0,disable_sni:0,zero_rtt_handshake:0},
}

test('node forms round-trip each type and keep row identity across sorting, copy and delete', async ({page,request})=>{
  test.setTimeout(80000)
  await state(request)
  const token=await signIn(request,page)
  const list=()=>api(request,token,'test-admin/server/manage/getNodes')
  expect(await list()).toHaveLength(0)
  const node=(key:string)=>btn(page,'node-'+key)
  const row=(id:string)=>page.locator('tr[data-row-key="'+id+'"]')
  const rows=page.locator('tr[data-row-key]')
  for (const [type, extra] of Object.entries(examples)) {
    const sample={name:'Local '+type, group_id:[1], route_id:[], host:'node.example.invalid',
      port:'12345',server_port:12345,rate:1, ...extra}
    await api(request,token,'test-admin/server/'+type+'/save',sample)
  }
  await page.goto(path('server/manage'))
  await expect(rows).toHaveCount(8)
  await page.screenshot({path:'test-results/P4-nodes-populated.png',animations:'disabled'})
  await node('filter-type').click()
  await node('filter-type-vmess').click()
  await page.keyboard.press('Escape')
  await expect(rows).toHaveCount(1)
  await page.setViewportSize({width:390,height:844})
  await node('filter-type').click()
  await node('filter-reset').click()
  await expect(rows).toHaveCount(8)
  await expect(node('online')).toBeVisible()
  expect(await page.evaluate(()=>document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1)
  await page.screenshot({path:'test-results/P4-nodes-mobile.png',animations:'disabled'})
  await page.setViewportSize({width:1440,height:900})
  await node('add').click()
  await node('type-vmess').click()
  await node('save').click()
  await expect(node('save')).toBeVisible()
  await node('cancel').click()
  await expect(node('save')).toHaveCount(0)
  const records = await list()
  for (const {id,type,name} of records) {
    await row(type+'-'+id).getByTestId('node-actions').click()
    await node('edit').click()
    const title = page.locator('input[name=name]')
    await expect(title,type).toHaveValue(name)
    if (type === 'vmess') {
      await node('open-networkSettings').click()
      const json = page.locator('#node-json')
      await json.fill('{')
      await node('save').click()
      await expect(node('dialog').getByRole('alert')).toBeVisible()
      await json.fill('{"security":"auto"}')
      await node('save').click()
      await expect(node('dialog')).toHaveCount(0)
    }
    await title.fill('Demo '+type)
    await page.screenshot({path:'test-results/P4-node-'+type+'.png',animations:'disabled'})
    const body = await saved(page,'server/'+type+'/save','node-save')
    expect(body.id).toBe(id)
    if (type === 'vmess') expect(body.networkSettings).toEqual({security:'auto'})
    expect(body).not.toHaveProperty('install_command')
    await expect(row(type+'-'+id)).toContainText('Demo '+type)
  }
  const original = await rows.evaluateAll(items=>items.map(item=>item.getAttribute('data-row-key')))
  await node('sort').click()
  await node('down').first().click()
  await saved(page,'server/manage/sort','node-sort-save')
  await expect(node('sort')).toBeEnabled()
  await page.reload()
  await expect(rows).toHaveCount(8)
  const order = await rows.evaluateAll(items=>items.map(item=>item.getAttribute('data-row-key')))
  expect(order).toEqual([original[1],original[0],...original.slice(2)])
  const source = records.find((r:{type:string})=>r.type==='vmess')
  await row('vmess-'+source.id).getByTestId('node-actions').click()
  await saved(page,'server/vmess/copy','node-copy')
  await expect(rows).toHaveCount(9)
  const clone = (await list()).find((r:{type:string,id:number})=>r.type==='vmess'&&r.id!==source.id)
  await row('vmess-'+clone.id).getByTestId('node-actions').click()
  await node('delete').click()
  await saved(page,'server/vmess/drop','confirm-accept')
  await expect(rows).toHaveCount(8)
  const toggle = response(page,'server/vmess/update')
  await row('vmess-'+source.id).getByTestId('node-show').click()
  expect((await toggle).status()).toBe(200)
  await expect(node('sort')).toBeEnabled()
  for (const {type,id} of records) await api(request,token,'test-admin/server/'+type+'/drop',{id})
  expect(await list()).toHaveLength(0)
})
test('uncertain node writes retain the draft and reconcile without repeating the request', async ({page,request})=>{
  const token=await signIn(request,page)
  const endpoint='server/vmess/save'
  await api(request,token,'test-admin/'+endpoint,{
    name:'Before',group_id:[1],host:'sample.invalid',port:'12345',server_port:12345,rate:1,...examples.vmess,
  })
  const node=(key:string)=>btn(page,'node-'+key)
  await page.goto(path('server/manage'))
  await node('actions').click()
  await node('edit').click()
  const name=page.locator('input[name=name]')
  await name.fill('After')
  let writes=0
  await page.route('**/server/vmess/save', async route=>{
    writes++
    if (writes===1) return route.fulfill({ status:500, json:{message:'unconfirmed'} })
    const accepted=await route.fetch()
    expect(accepted.status()).toBe(200)
    await route.abort()
  })
  await node('save').click()
  await expect(node('reconcile')).toBeVisible()
  await expect(node('save')).toBeDisabled()
  await expect(name).toHaveValue('After')
  await node('reconcile').click()
  await expect(node('save')).toBeEnabled()
  await expect(name).toHaveValue('After')
  expect(writes).toBe(1)
  await node('save').click()
  await node('reconcile').click()
  await expect(node('save')).toHaveCount(0)
  await expect(page.locator('tbody')).toContainText('After')
  expect(writes).toBe(2)
  await node('actions').click()
  await node('delete').click()
  await saved(page,'server/vmess/drop','confirm-accept')
  await expect(node('actions')).toHaveCount(0)
})
