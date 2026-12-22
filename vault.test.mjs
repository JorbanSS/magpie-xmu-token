import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createVault } from './vault.mjs'
import { systemStore } from './system-store.mjs'
import plugin from './index.mjs'

const legacy = { type: 'oauth', accountId: 'sample', userId: 13, weekly: 35, storeId: 'session-id',
  apiKey: 'example-only-key', access: 'example-only-token', refresh: '', expires: 0 }

function fixture() {
  const items = new Map()
  let id = 0
  const store = {
    async add(value) { const ref = String(++id); items.set(ref, value); return ref },
    async read(ref) { return items.get(ref) },
    async remove(ref) { items.delete(ref) },
  }
  const db = { current: { ...legacy }, backup: null }
  const save = async value => {
    assert.ok(!JSON.stringify(value).includes(legacy.apiKey))
    assert.ok(!JSON.stringify(value).includes(legacy.access))
    db.backup = db.current
    db.current = structuredClone(value)
  }
  const get = async () => structuredClone(db.current)
  return { vault: createVault(store), items, store, get, save, db }
}

test('migration verifies credentials, rotates the host backup and preserves settings', async () => {
  const { vault, items, get, save, db } = fixture()
  const [record, other] = await Promise.all([vault.ensure(get, save), vault.ensure(get, save)])
  assert.equal(items.size, 1)
  assert.equal(record.credentialId, other.credentialId)
  for (const copy of [db.current, db.backup]) {
    assert.equal(copy.access, '')
    assert.equal(copy.apiKey, undefined)
    assert.equal(copy.credentialId, record.credentialId)
    const recovered = await vault.open(copy)
    assert.equal(recovered.apiKey, legacy.apiKey)
    assert.equal(recovered.access, legacy.access)
    assert.equal(recovered.weekly, legacy.weekly)
  }
  await vault.ensure(get, assert.fail)
})

test('new login never returns secrets to the host and rejects wrong-account references', async () => {
  const { vault } = fixture()
  const record = await vault.seal({ ...legacy, type: 'success' })
  assert.equal(record.type, 'success')
  assert.equal(record.access, '')
  assert.equal(record.apiKey, undefined)
  await assert.rejects(vault.open({ ...record, accountId: 'other' }), /不匹配/)
})

test('unavailable vault or failed verification leaves original sign-in untouched', async () => {
  const { vault, store, get, db, items } = fixture()
  store.read = async () => 'wrong value'
  await assert.rejects(vault.ensure(get, assert.fail), /系统凭据/)
  assert.equal(items.size, 0)
  store.add = async () => { throw new Error(legacy.apiKey) }
  await assert.rejects(vault.ensure(get, assert.fail), err => !err.message.includes(legacy.apiKey))
  assert.deepEqual(db.current, legacy)
})

test('interrupted backup rotation resumes on next read', async () => {
  const { vault, get, db, save } = fixture()
  await assert.rejects(vault.ensure(get, async record => {
    if (!record.pendingRotation) throw new Error('disk busy')
    await save(record)
  }))
  assert.ok(db.current.pendingRotation)
  await vault.ensure(get, save)
  assert.ok(!db.current.pendingRotation)
  assert.ok(!db.backup.access && !db.backup.apiKey)
})

test('renewal keeps API key and unbinding removes the old vault item', async t => {
  const { vault, items, store, save, get, db } = fixture()
  for (const name of ['read', 'add', 'remove']) t.mock.method(systemStore, name, store[name])
  const hooks = await plugin({ client: { auth: { set: ({ body }) => save(body) } } })
  assert.equal((await hooks.auth.loader(get)).apiKey, legacy.apiKey)
  const old = await get()
  const renewed = await vault.replace(get, save, old, { ...legacy, access: 'renewed' })
  assert.equal(items.has(old.credentialId), false)
  assert.equal((await hooks.auth.loader(get)).apiKey, legacy.apiKey)
  await hooks.auth.action(get, {}, { id: 'unbind' })
  assert.equal(items.has(renewed.credentialId), false)
  assert.equal(items.size, 1)
  for (const copy of [db.current, db.backup]) {
    const account = await vault.open(copy)
    assert.equal(account.access, 'renewed')
    assert.equal(account.apiKey, undefined)
  }
  await assert.rejects(hooks.auth.loader(get), /绑定 API Key/)
})
