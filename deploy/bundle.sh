#!/usr/bin/env bash
set -euo pipefail
umask 077
case "$#:$*" in
  0:|1:--check) ;;
  *) echo '用法：bash 安装包.run [--check]' >&2; exit 2 ;;
esac
for name in tar gzip xz sha256sum awk tail mktemp; do
  command -v "$name" >/dev/null || { echo "缺少命令 $name" >&2; exit 1; }
done
if [ "$#" = 0 ] && [ "$(id -u)" != 0 ]; then echo '请使用 root 安装' >&2; exit 1; fi
case "$(uname -m)" in
  x86_64|amd64) arch=x64 ;;
  aarch64|arm64) arch=arm64 ;;
  *) echo '仅支持 Linux x86_64 和 ARM64' >&2; exit 1 ;;
esac
line=$(awk '/^__JIAPU_PAYLOAD__$/{print NR+1;exit}' "$0")
payload() { tail -n +"$line" "$0"; }
echo '正在校验安装包…'
actual=$(payload | sha256sum | awk '{print $1}')
[ "$actual" = 'PAYLOAD_DIGEST' ] || { echo '安装包校验失败，请重新上传' >&2; exit 1; }
[ "$(uname -s)" = Linux ] || { echo '请在 Linux 服务器上运行此安装包' >&2; exit 1; }
if [ "$#" = 0 ]; then
  [ -d /run/systemd/system ] || { echo '服务器需要 systemd' >&2; exit 1; }
  work=$(mktemp -d /opt/.jiapu-XXXXXXXX)
else
  work=$(mktemp -d)
fi
trap 'rm -rf -- "$work"' EXIT
payload | tar -xzf - --no-same-owner -C "$work"
cd "$work"
tar -xJf "node-$arch.tar.xz" --no-same-owner -C app --strip-components=1 'node-RELEASE-linux-'$arch'/bin/node' 'node-RELEASE-linux-'$arch'/LICENSE'
chmod 755 app/bin/node
app/bin/node -e "require('node:sqlite')" || { echo 'Node.js 无法启动，请检查 glibc、系统架构和挂载执行权限' >&2; exit 1; }
if [ -d seed ]; then app/bin/node app/deploy/data.mjs check seed; fi
if [ "$#" = 1 ]; then echo '校验通过，未安装服务'; exit 0; fi
bash install.sh
exit 0
__JIAPU_PAYLOAD__
