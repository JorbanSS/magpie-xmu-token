import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bind, loader, models } from './models.mjs'
import { summary } from './platform.mjs'
import { spending } from './spending.mjs'
import plugin from './index.mjs'
import { systemStore } from './system-store.mjs'

const auth = { accountId: 'sample', userId: 42, access: 'console-session', weekly: 40 }
const json = data => Response.json({ data })

test('percentage uses the custom weekly allowance, ignoring the platform lifetime allocation', () => {
  const p = { quotaBalance: 10, quotaTotal: 1000, walletBalance: 12 }
  assert.equal(summary(p).windows[0].display, '剩余 ¥10.00 / ¥30.00')
  const result = summary(p, Date.now(), true, 40)
  assert.equal(result.balance, '剩余 25%')
  assert.equal(result.windows[0].used, 75)
  assert.equal(result.windows[1].balanceText, '¥12.00')
})

test('a key must match an active record belonging to the signed-in account', async t => {
  const record = { userId: 42, status: 1, apiKeyPrefix: 'example-prefix' }
  const input = `${record.apiKeyPrefix}-value`
  const calls = t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url.startsWith('https://token.xmu.edu.cn/api/admin/api-keys?')) {
      assert.equal(options.headers.Authorization, 'Bearer console-session')
      return json({ records: [record], total: 1, size: 100 })
    }
    assert.equal(url, 'https://token.xmu.edu.cn/v1/models')
    assert.equal(options.headers.Authorization, `Bearer ${input}`)
    assert.equal(options.redirect, 'error')
    return json([{ id: 'permitted' }])
  })
  await assert.rejects(bind({ ...auth, userId: 7 }, input))
  await assert.rejects(bind(auth, 'different'))
  record.status = 0
  await assert.rejects(bind(auth, input))
  assert.equal(calls.mock.callCount(), 3)
  record.status = 1
  assert.deepEqual(await bind(auth, input), { apiKey: input, count: 1 })
})

test('models and loader are scoped to each key, with no fallback to the SSO token', async t => {
  t.mock.method(globalThis, 'fetch', async (url, options) => url.endsWith('/v1/models')
    ? json([{ id: options.headers.Authorization.split(' ')[1] }])
    : json({ models: [{ modelCode: 'alpha', maxContextTokens: 4096 }, { modelCode: 'extra' }] }))
  assert.deepEqual(await models({}, { auth }), {})
  await assert.rejects(loader(async () => auth))
  for (const apiKey of ['alpha', 'beta']) {
    const account = { ...auth, apiKey }
    const catalog = await models({}, { auth: account })
    assert.deepEqual(Object.keys(catalog), [apiKey])
    assert.equal(catalog[apiKey].free, true)
    assert.equal(catalog[apiKey].limit.context, apiKey === 'alpha' ? 4096 : 0)
    assert.deepEqual(await loader(async () => account), { baseURL: 'https://token.xmu.edu.cn/v1', apiKey })
  }
})

test('lifetime cost adds historical charges only once and rejects incomplete totals', async t => {
  const data = { monthlyConsumption: [{ month: '2026-05', costYuan: '6.38', requests: 1 }] }
  const records = [{ callAt: '2026-05-02', chargeAmount: 6.38 }, { callAt: '2026-04-30', chargeAmount: 2 }]
  t.mock.method(globalThis, 'fetch', async url => url.includes('dashboard') ? json(data) : json({ total: 2, size: 100, records }))
  assert.equal(await spending(auth), 8.38)
  records.pop()
  assert.equal(await spending(auth), undefined)
})

test('the Magpie card shows cumulative spending and account actions', async t => {
  t.mock.method(globalThis, 'fetch', async url => {
    if (url.endsWith('/auth/me')) return json({ quotaBalance: 20 })
    if (url.includes('dashboard')) return json({ monthlyConsumption: [{ costYuan: 9.5, requests: 3 }] })
    return json({ total: 3 })
  })
  let account = auth
  t.mock.method(systemStore, 'read', async () => JSON.stringify(account))
  const getAuth = async () => ({ accountId: 'sample', weekly: 40, credentialId: 'fixture' })
  const hooks = await plugin({ magpie: { option: () => true } })
  const result = await hooks.auth.usage(getAuth)
  assert.equal(result.windows[0].display, '剩余 50%')
  assert.equal(result.windows.at(-1).display, '¥9.50')
  assert.deepEqual(result.actions.map(x => x.id), ['bind', 'weekly'])
  assert.equal(result.windows[0].free, true)
  const config = {}
  hooks.config(config)
  assert.equal(config.provider['xmu-token'].name, 'XMU Token')
  assert.match(hooks.auth.icon, /^data:image\/png;base64,iVBOR/)

  account = { ...auth }
  for (const tail of ['1234', '5678']) {
    account.apiKey = 'fixture-key-' + tail
    const card = await hooks.auth.usage(getAuth)
    assert.equal(card.user, 'sample · ••••' + tail)
    assert.equal(card.actions[0].label, '更换 API Key ••••' + tail)
    assert.ok(!JSON.stringify(card).includes(account.apiKey))
    assert.equal(account.accountId, auth.accountId)
  }
  delete account.apiKey
  const unbound = await hooks.auth.usage(getAuth)
  assert.ok(!JSON.stringify(unbound).includes('••••'))
  assert.equal(unbound.actions[0].label, '绑定 API Key')
})
