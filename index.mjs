import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { authorizeCode, promptValue } from './native.mjs'
import { createVault } from './vault.mjs'
import { spending } from './spending.mjs'
import { baseURL, bind, loader, models, npm } from './models.mjs'
import { exchange, origin, usage } from './platform.mjs'

const provider = 'xmu-token'
const icon = 'data:image/png;base64,' + readFileSync(new URL('./xmu.png', import.meta.url)).toString('base64')

async function login(storeId, signal, silent = false) {
  let code
  try {
    code = await authorizeCode(storeId, signal, silent)
  } catch (error) {
    // Never forward child process output or authentication URLs to a log.
    const messages = {
      2: '已取消登录。',
      3: '统一认证未返回有效授权码，请重新登录。',
      4: '无法打开校园认证页面，请检查校园网络后重试。',
    }
    return { type: 'failed', error: signal?.aborted ? messages[2] : error.killed ? '登录超时，请重试。'
      : messages[error.code] ?? (process.platform === 'win32' ? '请检查 Node.js、Edge 和 playwright-core 是否已安装。' : '请检查 Swift 6 命令行工具。') }
  }
  try {
    if (code) return { ...await exchange(code, signal), storeId }
  } catch {
    // An SSO code is single-use. A failed exchange needs a new sign-in.
  }
  return { type: 'failed', error: '厦大 Token 平台未完成授权，请检查网络后重新登录。' }
}

async function inputValue(id, signal) {
  try {
    return await promptValue(id, signal)
  } catch (error) {
    if (error.code === 2) return null
    throw new Error('输入窗口已关闭，请重试。')
  }
}

function signInMethod(withKey, vault) {
  return {
    type: 'oauth',
    label: withKey ? '校园 SSO 登录并绑定 API Key' : '校园 SSO 登录（仅查额度）',
    async authorize() {
      return {
        method: 'auto', opened: true, url: `${origin}/api/auth/sso/cas/login`,
        instructions: withKey ? '请先完成厦门大学统一身份认证，再在弹出的窗口粘贴该账号的 API Key。'
          : '请在弹出的厦门大学统一身份认证窗口中登录。完成后窗口会自动关闭。',
        async callback(_, { signal } = {}) {
          const result = await login(randomUUID(), signal)
          if (result.type !== 'success') return result
          if (!withKey) return vault.seal(result)
          const input = await inputValue('bind', signal)
          if (input === null) return { type: 'failed', error: '已取消绑定，原账号设置未更改。' }
          const { apiKey } = await bind(result, input, signal)
          return vault.seal({ ...result, apiKey })
        },
      }
    },
  }
}

export default async function XmuTokenPlugin({ client, magpie } = {}) {
  const vault = createVault()
  const ensure = getAuth => vault.ensure(getAuth, save)
  const unlock = async getAuth => vault.open(await ensure(getAuth))
  const pending = new Map()
  const save = body => client.auth.set({ path: { id: provider }, body })
  async function renew(auth, signal, getAuth) {
    if (pending.has(auth.storeId)) return pending.get(auth.storeId)
    const task = login(auth.storeId, signal, true).then(async result => {
      signal?.throwIfAborted()
      if (result.type !== 'success' || result.accountId !== auth.accountId) return false
      const current = await getAuth()
      if (current?.storeId !== auth.storeId || current.credentialId !== auth.credentialId) return false
      await vault.replace(getAuth, save, current, { ...auth, ...result })
      return true
    }).finally(() => pending.delete(auth.storeId))
    pending.set(auth.storeId, task)
    return task
  }

  async function action(getAuth, _, { signal, id }) {
    const record = await ensure(getAuth)
    const auth = await vault.open(record)
    if (id === 'reauth') {
      const result = await login(randomUUID(), signal)
      if (result.type !== 'success') throw new Error(result.error)
      const current = await getAuth()
      if (!result.accountId || result.accountId !== auth.accountId || current?.storeId !== auth.storeId) {
        throw new Error('登录账号与原账号不一致。请通过添加账号登录其他用户。')
      }
      await vault.replace(getAuth, save, record, { ...auth, ...result })
      return { message: '已重新登录，原有密钥和周额度设置已保留。' }
    }
    if (id === 'unbind') {
      const { apiKey, ...rest } = auth
      await vault.replace(getAuth, save, record, rest)
      return { message: '已解除本机绑定，平台密钥仍可使用。' }
    }
    if (id !== 'bind' && id !== 'weekly') throw new Error('未知操作。')
    const input = await inputValue(id, signal)
    if (input === null) return { message: '已取消。' }
    const change = {}
    let message
    if (id === 'weekly') {
      if (!/^\d+(?:\.\d{1,2})?$/.test(input) || Number(input) <= 0 || !Number.isSafeInteger(Math.round(Number(input) * 100))) {
        throw new Error('请输入大于零的人民币金额，最多保留两位小数。')
      }
      change.weekly = Number(input)
      message = `每周额度已设为 ¥${change.weekly.toFixed(2)}。`
    } else {
      const { apiKey, count } = await bind(auth, input, signal)
      change.apiKey = apiKey
      message = `已绑定，可用模型 ${count} 个。请刷新模型列表。`
    }
    const current = await getAuth()
    if (!current || current.accountId !== auth.accountId || current.credentialId !== auth.credentialId) {
      throw new Error('账号已切换，请重试。')
    }
    if (id === 'weekly') await save(vault.reference({ ...current, ...change }, current.credentialId))
    else await vault.replace(getAuth, save, record, { ...auth, ...change })
    return { message }
  }

  return {
    provider: {
      id: provider,
      async models(info, options) {
        return models(info, { ...options, auth: await vault.open(options.auth) })
      },
    },
    config(config) {
      config.provider ??= {}
      config.provider[provider] = { name: 'XMU Token', website: `${origin}/console`, api: baseURL, npm, models: {} }
    },
    auth: {
      provider, loader: getAuth => loader(() => unlock(getAuth)), action, icon,
      options: [{ key: 'percentage', label: '显示剩余百分比', placement: 'top', default: false,
        description: '默认显示人民币剩余额度。开启后按个人和课题组各自的总额度显示比例。' }],
      async usage(getAuth, info, options) {
        let auth = await unlock(getAuth)
        const result = await usage(async () => auth, info, options, async (old, signal) => {
          if (!await renew(old, signal, getAuth)) return false
          auth = await unlock(getAuth)
          return true
        }, magpie?.option(provider, 'percentage'))
        if (result.signIn === 'expired') result.actions = [{ id: 'reauth', label: '重新登录校园账号' }]
        if (result.error) return result
        // Keep the stable accountId for routing, renewals and key ownership.
        const hint = auth.apiKey?.length >= 10 ? `••••${auth.apiKey.slice(-4)}` : ''
        if (hint) result.user = `${result.user || auth.accountId} · ${hint}`
        const timeout = AbortSignal.timeout(5000)
        const signal = options?.signal ? AbortSignal.any([options.signal, timeout]) : timeout
        const spent = await spending(auth, signal).catch(() => undefined)
        if (spent != null) result.windows.push({ name: '累计消费', aside: true, display: `¥${spent.toFixed(2)}` })
        result.actions = [{ id: 'bind', label: auth.apiKey ? `更换 API Key ${hint}`.trim() : '绑定 API Key' }, { id: 'weekly', label: `设置周额度（¥${auth.weekly ?? 30}）` }]
        if (auth.apiKey) result.actions.push({ id: 'unbind', label: '解除绑定', confirm: '停止在本机使用这把密钥？平台上的密钥将保留。' })
        return result
      },
      methods: [signInMethod(true, vault), signInMethod(false, vault)],
    },
  }
}
