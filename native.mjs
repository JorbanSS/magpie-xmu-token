import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'

const run = promisify(execFile)
const windows = process.platform === 'win32'
const swift = fileURLToPath(new URL('./Login.swift', import.meta.url))
const edge = fileURLToPath(new URL('./edge.mjs', import.meta.url))

export async function authorizeCode(storeId, signal, silent) {
  const args = windows ? [edge, storeId] : ['-swift-version', '6', swift, storeId]
  if (silent) args.push('--silent')
  const result = await run(windows ? 'node.exe' : '/usr/bin/swift', args, {
    signal, timeout: silent ? 15000 : 300000, maxBuffer: 65536, windowsHide: true,
  })
  return result.stdout.trim()
}

// Only fixed UI strings are embedded in the script. The answer is read on
// stdout, never passed on the command line or written to a temporary file.
export async function promptValue(kind, signal) {
  const weekly = kind === 'weekly'
  const options = { signal, timeout: 120000, maxBuffer: 65536, windowsHide: true }
  if (!windows) {
    const { stdout } = await run('/usr/bin/swift', ['-swift-version', '6', swift, `--${kind}`], options)
    return stdout.trim()
  }
  const script = `
    Add-Type -AssemblyName System.Windows.Forms
    $form = New-Object Windows.Forms.Form
    $form.Text = '${weekly ? '设置每周额度（人民币，默认 30 元）' : '绑定当前校园账号的 API Key'}'
    $form.ClientSize = New-Object Drawing.Size(420,100)
    $form.StartPosition = 'CenterScreen'
    $form.TopMost = $true
    $inputBox = New-Object Windows.Forms.TextBox
    $inputBox.SetBounds(15,15,390,25)
    $inputBox.UseSystemPasswordChar = $${weekly ? 'false' : 'true'}
    $ok = New-Object Windows.Forms.Button
    $ok.Text = '确定'
    $ok.SetBounds(315,55,90,30)
    $ok.DialogResult = 'OK'
    $form.Controls.AddRange(@($inputBox,$ok))
    $form.AcceptButton = $ok
    if ($form.ShowDialog() -ne 'OK') { exit 2 }
    [Console]::Write($inputBox.Text)
  `
  const { stdout } = await run('powershell.exe', ['-NoProfile', '-STA', '-EncodedCommand',
    Buffer.from(script, 'utf16le').toString('base64')], options)
  return stdout.trim()
}
