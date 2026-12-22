import { execFile } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { access, mkdir, readFile, rename, rm } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const run = promisify(execFile)
const source = fileURLToPath(new URL('./Keychain.swift', import.meta.url))
const manager = new URL('./CredentialManager.ps1', import.meta.url)
let compiled

// Reuse the same signed executable across processes so the login keychain
// can identify its creator. No credential is involved in compilation.
async function compile() {
  const dir = join(homedir(), 'Library', 'Application Support', 'MagpieXmuToken')
  await mkdir(dir, { recursive: true, mode: 0o700 })
  const version = createHash('sha256').update(await readFile(source)).digest('hex').slice(0, 16)
  const executable = join(dir, `keychain-${version}`)
  try {
    await access(executable)
  } catch {
    const temp = join(dir, randomUUID())
    try {
      await run('/usr/bin/swiftc', [source, '-o', temp], { timeout: 60000 })
      await rename(temp, executable)
    } finally {
      await rm(temp, { force: true })
    }
  }
  return executable
}

async function command(action, id, input = '') {
  if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id)) throw Error()
  let executable, args, env
  if (process.platform === 'darwin') {
    compiled ??= compile().catch(error => { compiled = undefined; throw error })
    executable = await compiled
    args = [action, id]
  } else if (process.platform === 'win32') {
    executable = join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
    const script = await readFile(manager, 'utf8')
    args = ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')]
    env = { ...process.env, XMU_VAULT_ACTION: action, XMU_VAULT_ID: id }
  } else throw Error()

  return new Promise((resolve, reject) => {
    const child = execFile(executable, args, { env, timeout: 20000, maxBuffer: 65536, windowsHide: true },
      (error, stdout) => error ? reject(Error()) : resolve(stdout))
    child.stdin.on('error', () => reject(Error()))
    child.stdin.end(input)
  })
}

export const systemStore = {
  async add(value) {
    const id = randomUUID()
    await command('add', id, value)
    return id
  },
  read: id => command('read', id),
  remove: id => command('remove', id),
}
