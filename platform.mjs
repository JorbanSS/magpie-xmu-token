export const origin = 'https://token.xmu.edu.cn'
const week = 7 * 86400
const expired = '登录已过期，请重新通过厦门大学统一身份认证登录。'

class PlatformError extends Error {}

export async function request(path, options, signal) {
  const timeout = AbortSignal.timeout(15000)
  const response = await fetch(origin + path, {
    ...options, redirect: 'error', signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  })
  const body = await response.json().catch(() => null)
  if (response.status === 401 || body?.code === 401) throw new PlatformError(expired)
  if (!response.ok || (body?.code != null && body.code !== 0) || !body?.data) {
    throw new PlatformError('厦大 Token 平台未返回有效数据，请稍后重试。')
  }
  return body.data
}

export async function exchange(code, signal) {
  const { token, profile } = await request('/api/auth/sso/cas/exchange', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }),
  }, signal)
  if (typeof token !== 'string' || !token.trim()) throw new PlatformError(expired)
  return {
    type: 'success', access: token, refresh: '', expires: 0,
    userId: profile?.userId,
    accountId: String(profile?.username ?? profile?.userId ?? ''),
  }
}

// Monday 00:00 in Shanghai. Only the countdown is calculated locally.
function nextMonday(now) {
  const offset = 8 * 3600000
  const local = new Date(now + offset)
  local.setUTCHours(0, 0, 0, 0)
  local.setUTCDate(local.getUTCDate() + 7 - (local.getUTCDay() + 6) % 7)
  return local.getTime() - offset
}

function number(value) {
  if (typeof value === 'string' && value.trim()) value = Number(value)
  return Number.isFinite(value) ? value : undefined
}

const yuan = value => `¥${value.toFixed(2)}`

function quota(name, left, total, percentage) {
  if (percentage && total > 0) {
    const remaining = Math.min(100, Math.max(0, left * 100 / total))
    return { name, used: 100 - remaining, display: `剩余 ${Number(remaining.toFixed(2))}%` }
  }
  // Magpie adds a percentage whenever used is present, even with custom text.
  const display = `剩余 ${yuan(left)}` + (total > 0 ? ` / ${yuan(total)}` : '')
  return { name, balance: left, unit: '元', display, balanceText: display }
}

export function summary(profile, now = Date.now(), percentage = false, weekly = 30) {
  const left = number(profile.quotaBalance)
  if (left == null) throw new PlatformError('平台未返回个人额度，请在厦大 Token 控制台核对。')
  const windows = [{
    ...quota('本周个人额度', left, weekly, percentage), free: true,
    span: week, resetsAt: nextMonday(now),
  }]
  const group = number(profile.groupQuotaBalance)
  const groupTotal = number(profile.groupQuotaTotal)
  if (group != null && (group !== 0 || groupTotal > 0)) {
    windows.push({ ...quota('课题组共享额度', group, groupTotal, percentage), aside: true })
  }
  const wallet = number(profile.walletBalance)
  if (wallet != null) {
    windows.push({ name: '钱包余额', balance: wallet, balanceText: yuan(wallet), display: yuan(wallet), unit: '元', aside: true })
  }
  return { plan: 'XMU Token', user: profile.realName || profile.username,
    balance: windows[0].used == null ? yuan(left + (group ?? 0)) : windows[0].display, windows, signIn: 'kept' }
}

export async function usage(getAuth, _provider, { signal } = {}, renew, percentage = false) {
  const auth = await getAuth()
  try {
    if (!auth?.access) throw new PlatformError(expired)
    const profile = await request('/api/admin/auth/me', {
      headers: { Authorization: `Bearer ${auth.access}` },
    }, signal)
    return summary(profile, Date.now(), percentage, auth.weekly)
  } catch (error) {
    signal?.throwIfAborted()
    if (error instanceof PlatformError) {
      if (error.message !== expired) return { error: error.message }
      if (renew && auth?.storeId && auth.accountId) {
        const refreshed = await renew(auth, signal, getAuth)
        if (refreshed) {
          const result = await usage(getAuth, _provider, { signal }, undefined, percentage)
          if (!result.error) result.signIn = 'renewed'
          return result
        }
      }
      return { error: expired, signIn: 'expired' }
    }
    return { error: '无法连接厦大 Token 平台，请检查网络后刷新额度。' }
  }
}
