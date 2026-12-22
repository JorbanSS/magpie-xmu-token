import { systemStore } from './system-store.mjs'

const unavailable = '无法访问系统凭据，请解锁钥匙串或检查 Windows 凭据管理器。'
const invalid = '账号凭据不匹配，请重新登录 XMU Token。'
const migrating = new Map()

// Only this allowlist can cross the Magpie persistence boundary. The empty
// OAuth fields satisfy the plugin protocol without containing bearer tokens.
function reference(auth, credentialId) {
  const { accountId, userId, storeId, weekly } = auth
  return { type: auth.type, access: '', refresh: '', expires: 0,
    accountId, userId, storeId, weekly, credentialId }
}

export function createVault(store = systemStore) {
  async function seal(auth) {
    if (!auth.accountId || !auth.access) throw new Error(invalid)
    const { accountId, access, apiKey } = auth
    const value = JSON.stringify({ accountId, access, apiKey })
    let id
    try {
      id = await store.add(value)
      if (await store.read(id) !== value) throw Error()
      return reference(auth, id)
    } catch {
      if (id) await store.remove(id).catch(() => {})
      throw new Error(unavailable)
    }
  }

  async function open(auth) {
    if (!auth?.credentialId) return auth
    let secrets
    try {
      secrets = JSON.parse(await store.read(auth.credentialId))
    } catch {
      throw new Error(unavailable)
    }
    if (!secrets?.access || secrets.accountId !== auth.accountId) throw new Error(invalid)
    return { ...auth, access: secrets.access, apiKey: secrets.apiKey }
  }

  async function replace(getAuth, save, previous, next) {
    const record = await seal({ ...next, type: 'oauth' })
    const current = await getAuth()
    if (current?.accountId !== previous.accountId || current.storeId !== previous.storeId ||
        current.credentialId !== previous.credentialId || current.access !== previous.access) {
      await store.remove(record.credentialId)
      throw new Error('账号已更新，请重试。')
    }
    // Magpie saves the previous JSON as .bak. A second distinct write
    // rotates that copy too, without directly editing another plugin's data.
    await save({ ...record, pendingRotation: true })
    await finishRotation(getAuth, save, record)
    if (previous.credentialId) {
      try { await store.remove(previous.credentialId) } catch {
        throw new Error('新凭据已保存，旧凭据未能从系统凭据管理器删除。')
      }
    }
    return record
  }

  async function finishRotation(getAuth, save, record) {
    const current = await getAuth()
    if (current?.credentialId !== record.credentialId) throw new Error('凭据保存失败，请重试。')
    await save(reference(current, current.credentialId))
    const saved = await getAuth()
    if (saved?.credentialId !== record.credentialId || saved.pendingRotation) {
      throw new Error('凭据备份尚未更新，请再次刷新。')
    }
  }

  async function ensure(getAuth, save) {
    const auth = await getAuth()
    if (auth?.pendingRotation && auth.credentialId) await finishRotation(getAuth, save, auth)
    if (!auth || auth.credentialId || !auth.access) return auth
    const key = auth.storeId || auth.accountId
    if (!migrating.has(key)) {
      migrating.set(key, replace(getAuth, save, auth, auth).finally(() => migrating.delete(key)))
    }
    return migrating.get(key)
  }

  return { seal, open, replace, ensure, reference }
}
