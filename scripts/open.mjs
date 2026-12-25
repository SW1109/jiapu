import { spawn } from 'node:child_process'
const url = 'http://127.0.0.1:4177'
async function up() {
  try {
    return (
      (await (await fetch(url + '/api/book', { signal: AbortSignal.timeout(1200) })).json()).book
        ?.rows instanceof Array
    )
  } catch {
    return false
  }
}
if (!(await up())) {
  await import('../server.mjs')
  for (let i = 0; i < 20 && !(await up()); i++) await new Promise((r) => setTimeout(r, 200))
}
if (await up()) {
  const [cmd, args] =
    process.platform === 'win32'
      ? ['rundll32.exe', ['url.dll,FileProtocolHandler', url]]
      : process.platform === 'darwin'
        ? ['open', [url]]
        : ['xdg-open', [url]]
  spawn(cmd, args, { windowsHide: true, stdio: 'ignore' }).unref()
} else throw Error('服务启动失败，请检查端口 4177')
