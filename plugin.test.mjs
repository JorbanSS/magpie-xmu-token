import { test } from 'node:test'
import assert from 'node:assert/strict'
import plugin from './index.mjs'
import { exchange, summary, usage } from './platform.mjs'

const profile = { username: 'sample', quotaBalance: '17.55', quotaTotal: 50,
  groupQuotaBalance: 2, groupQuotaTotal: 10, walletBalance: 5 }
const auth = { access: 'demo', accountId: 'sample', storeId: 'demo-store' }
const getAuth = async () => auth

test('Magpie exposes SSO and quota without registering any models', async () => {
  const hooks = await plugin()
  const config = {}
  hooks.config(config)
  assert.deepEqual(config.provider['xmu-token'].models, {})
  assert.equal(hooks.auth.provider, 'xmu-token')
  assert.equal(hooks.auth.methods.length, 2)
  assert.match(hooks.auth.methods[0].label, /绑定 API Key/)
  assert.match(hooks.auth.methods[1].label, /仅查额度/)
  const flow = await hooks.auth.methods[0].authorize()
  assert.equal(flow.method, 'auto')
  assert.equal(flow.opened, true)
  assert.equal(flow.url, 'https://token.xmu.edu.cn/api/auth/sso/cas/login')
})

test('personal amount, group grant and wallet use the console accounting rules', () => {
  const { balance, windows } = summary(profile, Date.parse('2026-12-27T15:59:59Z'))
  assert.equal(balance, '¥19.55')
  assert.equal(windows[0].balance, 17.55)
  assert.equal(windows[0].used, undefined)
  assert.equal(windows[0].display, '剩余 ¥17.55 / ¥30.00')
  assert.equal(windows[0].span, 604800)
  assert.equal(windows[0].resetsAt, Date.parse('2026-12-27T16:00:00Z'))
  assert.equal(windows[1].display, '剩余 ¥2.00 / ¥10.00')
  assert.equal(windows[2].balanceText, '¥5.00')
  const monday = summary(profile, windows[0].resetsAt)
  assert.equal(monday.windows[0].resetsAt, Date.parse('2027-01-03T16:00:00Z'))
  assert.equal(monday.balance, balance)
})

test('missing amounts never become false zeroes or percentages', () => {
  for (const quotaBalance of [null, '', ' ', 'NaN', false, undefined]) {
    assert.throws(() => summary({ quotaBalance }))
  }
  const { windows } = summary({ quotaBalance: 0, quotaTotal: 0 })
  assert.equal(windows.length, 1)
  assert.equal(windows[0].used, undefined)
  assert.equal(windows[0].display, '剩余 ¥0.00 / ¥30.00')
  assert.equal(summary({ quotaBalance: 0 }, Date.now(), true).windows[0].used, 100)
})

test('SSO exchanges a one-time code and reads the profile with Bearer auth', async t => {
  const calls = t.mock.method(globalThis, 'fetch', async () => Response.json({ code: 0, data: { token: 'demo', profile } }))
  const result = await exchange('example')
  assert.equal(result.accountId, 'sample')
  const [url, options] = calls.mock.calls[0].arguments
  assert.equal(url, 'https://token.xmu.edu.cn/api/auth/sso/cas/exchange')
  assert.equal(options.method, 'POST')
  assert.deepEqual(JSON.parse(options.body), { code: 'example' })
  calls.mock.mockImplementation(async () => Response.json({ code: 0, data: profile }))
  assert.equal((await usage(async () => result)).balance, '¥19.55')
  const [me, request] = calls.mock.calls[1].arguments
  assert.equal(me, 'https://token.xmu.edu.cn/api/admin/auth/me')
  assert.equal(request.headers.Authorization, 'Bearer demo')
  assert.equal(request.redirect, 'error')
})

test('401 triggers one silent renewal and one retry', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ code: 401 }))
  const renew = t.mock.fn(async () => true)
  assert.equal((await usage(getAuth, {}, {}, renew)).signIn, 'expired')
  assert.equal(renew.mock.callCount(), 1)
  assert.equal(fetch.mock.callCount(), 2)
  const result = await usage(getAuth, {}, {}, async () => {
    fetch.mock.mockImplementation(async () => Response.json({ code: 0, data: profile }))
    return true
  })
  assert.equal(result.signIn, 'renewed')
  assert.equal(result.balance, '¥19.55')
})

test('network errors neither expire the session nor expose request details', async t => {
  t.mock.method(globalThis, 'fetch', async () => { throw Error('demo') })
  const result = await usage(getAuth, {}, {}, assert.fail)
  assert.equal(result.signIn, undefined)
  assert.doesNotMatch(result.error, /demo/)
  assert.equal(result.balance, undefined)
})
