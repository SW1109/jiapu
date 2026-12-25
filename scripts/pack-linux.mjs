import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
  renameSync,
} from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { snapshot } from '../deploy/data.mjs'

const version = 'v24.24.0'
const hashes = {
  x64: 'e18f625c59096773a08eabc889e41a9b44a265478ca3ad36441b66f8216dde17',
  arm64: '1d72b6c0f94bed300f455af7a57c373b1b899cf6768c51176b336a200db5de31',
}
const digest = (buf) => createHash('sha256').update(buf).digest('hex')
const root = fileURLToPath(new URL('../', import.meta.url))
process.chdir(root)
const withData = process.argv.includes('--with-data')
if (process.argv.slice(2).some((arg) => arg !== '--with-data')) throw Error('可选参数 --with-data')
const cache = resolve('tmp/runtime')
const output = resolve('tmp/linux')
for (const path of [cache, output]) mkdirSync(path, { recursive: true, mode: 0o700 })
const stage = mkdtempSync(join(output, '.build-'))
const files = join(stage, 'payload')
const name = withData ? 'jiapu-private.run' : 'jiapu-update.run'
const text = (path) => readFileSync(path, 'utf8').replaceAll('\r\n', '\n').trimEnd() + '\n'
const run = (cmd, args, cwd) => {
  const result = spawnSync(cmd, args, { cwd, windowsHide: true, stdio: 'inherit' })
  if (result.error) throw result.error
  if (result.status !== 0) throw Error(cmd + ' 失败')
}
try {
  mkdirSync(join(files, 'app/src'), { recursive: true })
  mkdirSync(join(files, 'app/deploy'))
  for (const path of [
    'server.mjs',
    'src/model.mjs',
    'src/privacy.mjs',
    'src/login-page.mjs',
    'src/book.mjs',
    'src/archive.mjs',
    'src/relations.mjs',
    'src/heritage.mjs',
    'deploy/data.mjs',
    'deploy/jiapu.service',
  ])
    writeFileSync(join(files, 'app', path), text(path))
  writeFileSync(join(files, 'install.sh'), text('deploy/install.sh'))
  if (!existsSync('dist/index.html')) throw Error('请先构建前端')
  cpSync('dist', join(files, 'app/dist'), { recursive: true })
  for (const [arch, sha] of Object.entries(hashes)) {
    const archive = 'node-' + version + '-linux-' + arch + '.tar.xz'
    const path = join(cache, archive)
    if (!existsSync(path) || digest(readFileSync(path)) !== sha)
      run(
        'curl',
        [
          '-fsSL',
          '--retry',
          '2',
          '--max-time',
          '240',
          'https://nodejs.org/dist/' + version + '/' + archive,
          '-o',
          archive,
        ],
        cache,
      )
    if (digest(readFileSync(path)) !== sha) throw Error(archive + ' 校验失败')
    copyFileSync(path, join(files, 'node-' + arch + '.tar.xz'))
  }
  if (withData) {
    const info = await snapshot(resolve(process.env.DATA_DIR || 'data'), join(files, 'seed'))
    console.log('已核对私有快照', info)
  }
  run('tar', ['-czf', '../payload.tgz', '.'], files)
  const payload = readFileSync(join(stage, 'payload.tgz'))
  const header = text('deploy/bundle.sh')
    .replace('PAYLOAD_DIGEST', digest(payload))
    .replaceAll('RELEASE', version)
  const content = Buffer.concat([Buffer.from(header), payload])
  writeFileSync(join(stage, name), content, { mode: 0o600 })
  renameSync(join(stage, name), join(output, name))
  console.log(
    withData ? '私有包，包含真实族谱和历史版本，请勿公开' : '更新包，不含族谱数据',
    join(output, name),
  )
  console.log('SHA256', digest(content))
} finally {
  rmSync(stage, { recursive: true, force: true })
}
