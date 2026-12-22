import { origin, request } from './platform.mjs'

export const baseURL = `${origin}/v1`
export const npm = '@ai-sdk/openai-compatible'

async function consoleData(auth, path, signal) {
  return request(`/api/admin/${path}`, { headers: { Authorization: `Bearer ${auth.access}` } }, signal)
}

async function visible(apiKey, signal) {
  const timeout = AbortSignal.timeout(15000)
  const response = await fetch(`${baseURL}/models`, {
    headers: { Authorization: `Bearer ${apiKey}` }, redirect: 'error',
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  })
  if (response.status === 401) throw new Error('API Key 无效或已停用，请重新绑定。')
  if (response.status === 403) throw new Error('当前网络或密钥没有访问模型列表的权限。')
  if (!response.ok) throw new Error('暂时无法获取厦大模型列表，请稍后重试。')
  const { data } = await response.json()
  if (!Array.isArray(data) || data.some(item => typeof item?.id !== 'string' || !item.id)) {
    throw new Error('厦大平台返回的模型列表格式异常。')
  }
  return data.map(item => item.id)
}

export async function bind(auth, input, signal) {
  const apiKey = input?.trim()
  if (!apiKey || /\s/.test(apiKey)) throw new Error('请粘贴完整的 API Key。')
  // Only read the signed-in account's metadata. Never request plaintext keys.
  for (let page = 1; ; page++) {
    const { records, total, size } = await consoleData(auth, `api-keys?page=${page}&size=100`, signal)
    const match = records.find(key => key.status === 1 &&
      (auth.userId != null ? String(key.userId) === String(auth.userId) : key.username === auth.accountId) &&
      key.apiKeyPrefix?.length >= 10 && apiKey.startsWith(key.apiKeyPrefix))
    if (match) {
      const ids = await visible(apiKey, signal)
      return { apiKey, count: ids.length }
    }
    if (!records.length || !(size > 0 && page * size < total)) break
  }
  throw new Error('当前校园账号下未找到匹配的可用密钥，请核对 API Key 和登录账号。')
}

export async function models(_, { auth, signal }) {
  if (!auth?.apiKey) return {}
  const [ids, catalog] = await Promise.all([
    visible(auth.apiKey, signal),
    consoleData(auth, 'auth/models', signal).catch(() => null),
  ])
  // The console catalog enriches the allowed list. It cannot grant access.
  const metadata = new Map((catalog?.models ?? []).map(model => [model.modelCode, model]))
  return Object.fromEntries(ids.map(id => {
    const m = metadata.get(id)
    const image = m?.modelTypes?.includes('MULTIMODAL_CHAT') === true
    return [id, {
      id, name: m?.modelName || id, api: { id, url: baseURL, npm }, status: 'active', free: true,
      limit: { context: m?.maxContextTokens ?? 0, output: m?.maxOutputTokens ?? 0 },
      attachment: image, modalities: { input: image ? ['text', 'image'] : ['text'], output: ['text'] },
    }]
  }))
}

export async function loader(getAuth) {
  const { apiKey } = await getAuth()
  if (!apiKey) throw new Error('请在该账号的额度卡片上绑定 API Key。')
  return { baseURL, apiKey }
}
