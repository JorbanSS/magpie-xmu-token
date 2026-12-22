import { chromium } from 'playwright-core'
import { pathToFileURL } from 'node:url'
import { join } from 'node:path'
import { origin } from './platform.mjs'

export async function edgeLogin(storeId, silent, browser = chromium) {
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(storeId)) throw Error()
  const directory = join(process.env.LOCALAPPDATA, 'MagpieXmuToken', storeId)
  const context = await browser.launchPersistentContext(directory, {
    channel: 'msedge', headless: silent, serviceWorkers: 'block',
  })
  try {
    const page = context.pages()[0] ?? await context.newPage()
    // Keep the console SPA from consuming the single-use code on its own.
    await context.route(`${origin}/assets/**`, route => route.abort())
    const deadline = Date.now() + (silent ? 10000 : 285000)
    await page.goto(`${origin}/api/auth/sso/cas/login`, { waitUntil: 'domcontentloaded', timeout: 10000 })
    if (silent && new URL(page.url()).hostname === 'ids.xmu.edu.cn') return
    await page.waitForURL(url => url.origin === origin && url.pathname === '/login/sso', {
      waitUntil: 'commit', timeout: Math.max(1, deadline - Date.now()),
    })
    const url = new URL(page.url())
    const codes = url.searchParams.getAll('code')
    if (url.origin !== origin || url.pathname !== '/login/sso' || url.searchParams.has('error') || codes.length !== 1) return
    if (codes[0] && !/\s/.test(codes[0])) return codes[0]
  } finally {
    await context.close().catch(() => {})
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const code = await edgeLogin(process.argv[2], process.argv.includes('--silent'))
    if (code) process.stdout.write(code)
    else process.exitCode = 3
  } catch {
    process.exitCode = 4
  }
}
