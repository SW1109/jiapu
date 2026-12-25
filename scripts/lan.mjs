import { networkInterfaces } from 'node:os'
import { randomBytes } from 'node:crypto'
import { createInterface } from 'node:readline/promises'
import { existsSync } from 'node:fs'
if (!existsSync('data/family.sqlite') || !existsSync('dist/index.html'))
  throw Error('请先启动电脑端并录入族谱')
const addresses = Object.entries(networkInterfaces()).flatMap(([name, items]) =>
  items
    .filter(
      (i) =>
        !i.internal && i.family === 'IPv4' && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(i.address),
    )
    .map((i) => ({ name, ip: i.address })),
)
if (!addresses.length) throw Error('未找到家庭网络地址，请检查 Wi-Fi 或网线连接。')
console.log(
  '此功能仅供可信家庭网络临时使用。HTTP 不加密，知道密码的人可查看和保存本谱及 PDF。关闭本窗口即可停止共享。',
)
let pick = 0
if (addresses.length > 1) {
  const input = createInterface({ input: process.stdin, output: process.stdout })
  addresses.forEach(({ name, ip }, i) => console.log(i + 1, name, ip))
  pick = Number(await input.question('请选择家庭网络对应的序号 ')) - 1
  input.close()
}
const chosen = addresses[pick]
if (!chosen) throw Error('序号无效，未开启共享')
process.env.HOST_IP = chosen.ip
process.env.READ_ONLY = '1'
process.env.BOOK_PASSWORD = randomBytes(10).toString('hex')
process.env.PORT = '4178'
console.log('请在同一网络的手机浏览器打开 http://' + chosen.ip + ':4178')
console.log('用户名 family    临时密码 ' + process.env.BOOK_PASSWORD)
await import('../server.mjs')
