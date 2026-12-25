#!/usr/bin/env bash
set -Eeuo pipefail
umask 077
base=/opt/jiapu
data=/var/lib/jiapu
keys=/etc/jiapu/credentials
unit=/etc/systemd/system/jiapu.service
for name in systemctl flock getent useradd curl od; do
  command -v "$name" >/dev/null || { echo "缺少命令 $name" >&2; exit 1; }
done
exec 9>/run/jiapu-install.lock
flock -n 9 || { echo '已有安装正在进行'; exit 1; }
previous=
if [ -L "$base/current" ]; then
  previous=$(readlink -f "$base/current")
  [[ "$previous" == "$base"/releases/* && -f "$previous/server.mjs" && -f "$unit" && -s "$keys" && -s "$data/family.sqlite" ]] || { echo '原安装不完整，请检查服务、账号与数据'; exit 1; }
  echo '已检测到云端族谱，将保留服务器数据和账号，忽略包内数据。'
  app/bin/node app/deploy/data.mjs check "$data"
else
  [ -d seed ] || { echo '首次安装请使用包含数据的私有安装包'; exit 1; }
  if [ -e "$base" ] || [ -e "$data" ] || [ -e /etc/jiapu ] || [ -e "$unit" ] || getent passwd jiapu >/dev/null || getent group jiapu >/dev/null || systemctl cat jiapu.service >/dev/null 2>&1; then
    echo '已有同名文件、服务或账号，已停止以免覆盖。' >&2
    exit 1
  fi
  app/bin/node -e "require('node:net').createServer().listen(4177,'127.0.0.1',function(){this.close()})" || { echo '本机 4177 端口被占用'; exit 1; }
  useradd --system --user-group --no-create-home --home-dir "$data" --shell /sbin/nologin jiapu
  install -d -m 755 "$base" "$base/releases"
  install -d -m 700 /etc/jiapu
  secret() { od -An -N24 -tx1 /dev/urandom | tr -d ' \n'; }
  printf 'ADMIN_PASSWORD=%s\nBOOK_PASSWORD=%s\n' "$(secret)" "$(secret)" > "$keys"
  app/bin/node app/deploy/data.mjs backup seed "$data"
  chown -R jiapu:jiapu "$data"
fi
install -d -m 700 /var/backups/jiapu
release=$(mktemp -d "$base/releases/$(date +%Y%m%d-%H%M%S)-XXXXXXXX")
mv app/* "$release/"
chmod -R u=rwX,go=rX "$release"
chmod 755 "$release" "$release/bin/node"
switch_release() {
  ln -s "$1" "$base/.next-$$"
  mv -Tf "$base/.next-$$" "$base/current"
  install -m 644 "$1/deploy/jiapu.service" "$unit"
  systemctl daemon-reload
}
recover() {
  trap - ERR
  echo '部署未完成。请用 journalctl -u jiapu -n 40 查看原因。' >&2
  if [ -n "$previous" ]; then
    switch_release "$previous"
    systemctl restart jiapu
    echo '已切回原程序版本，未回写数据库。' >&2
  fi
}
if [ -n "$previous" ]; then
  systemctl stop jiapu
  trap recover ERR
  "$release/bin/node" "$release/deploy/data.mjs" backup "$data" "/var/backups/jiapu/$(basename "$release")"
  # 仅保留最近 10 份升级备份，避免小容量云盘长期累积写满
  if [ -d /var/backups/jiapu ]; then
    ls -1dt /var/backups/jiapu/* 2>/dev/null | tail -n +11 | xargs -r rm -rf --
  fi
fi
switch_release "$release"
systemctl enable --now jiapu
ok=0
for try in $(seq 1 30); do
  if systemctl is-active --quiet jiapu && [ "$(curl --noproxy '*' -s --max-time 2 -o /dev/null -w '%{http_code}' http://127.0.0.1:4177/api/book)" = 401 ]; then
    ok=1
    break
  fi
  sleep 1
done
if [ "$ok" != 1 ]; then
  trap - ERR
  recover
  exit 1
fi
trap - ERR
echo '部署成功。宝塔反向代理目标 http://127.0.0.1:4177 ，启用 HTTPS 后访问。'
echo '查看登录密码请执行 cat /etc/jiapu/credentials'
echo 'admin 对应 ADMIN_PASSWORD，family 对应 BOOK_PASSWORD。请勿公开密码或安装包。'
