import { request } from './platform.mjs'

// The dashboard covers only six months. Cache the older, settled records
// per login, without keeping any individual request details.
// The platform bills in 10^-8 yuan. Sum integer units before formatting.
function units(value) {
  if (value == null || value === '' || !Number.isFinite(Number(value))) throw new Error('无效消费金额')
  const n = Math.round(Number(value) * 1e8)
  if (!Number.isSafeInteger(n)) throw new Error('消费金额超出范围')
  return BigInt(n)
}
const yuan = total => Number(total) / 1e8

const older = new Map()

export async function spending(auth, signal) {
  const read = path => request(`/api/admin/${path}`, {
    headers: { Authorization: `Bearer ${auth.access}` },
  }, signal)
  const [dashboard, first] = await Promise.all([
    read('console/dashboard?range=7d'), read('call-records?page=1&size=1'),
  ])
  const months = dashboard.monthlyConsumption
  if (!Array.isArray(months) || !months.length || !Number.isSafeInteger(first.total)) return
  const recent = months.reduce((sum, m) => sum + Number(m.requests), 0)
  const amount = months.reduce((sum, m) => sum + units(m.costYuan), 0n)
  if (!Number.isSafeInteger(recent) || recent < 0) return
  if (first.total === recent) return yuan(amount)
  if (first.total < recent) return
  const cutoff = months[0].month
  if (!/^\d{4}-\d\d$/.test(cutoff)) return
  const count = first.total - recent
  const cached = older.get(auth.storeId)
  if (auth.storeId && cached?.cutoff === cutoff && cached.count === count) return yuan(amount + cached.cost)

  // The list is newest first. Resume at the page crossing the cutoff.
  let cost = 0n, seen = 0
  for (let page = Math.floor(recent / 100) + 1; page <= Math.ceil(first.total / 100); page++) {
    const data = await read(`call-records?page=${page}&size=100`)
    if (data.total !== first.total || data.size !== 100) return
    for (const row of data.records) {
      if (typeof row.callAt !== 'string' || row.callAt.slice(0, 7) >= cutoff) continue
      cost += units(row.chargeAmount)
      seen++
    }
  }
  if (seen !== count) return
  if (auth.storeId) older.set(auth.storeId, { cutoff, count, cost })
  return yuan(amount + cost)
}
