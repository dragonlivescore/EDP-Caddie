#!/usr/bin/env bash
# =============================================================================
# EDP Caddie — Cài đặt Bare-metal VPS Ubuntu 24.04 (1 vCPU · 2 GB RAM · 20 GB SSD)
# Chạy 1 lần với quyền root: sudo bash setup-ubuntu24.sh
# Script thiết kế idempotent (có thể chạy lại an toàn nếu bị ngắt giữa chừng).
# =============================================================================
set -euo pipefail

if [[ "${EUID}" -ne 0 ]]; then
  echo "[setup] LỖI: Vui lòng chạy bằng quyền root (sudo bash $0)." >&2
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_USER="edp"
APP_GROUP="edp"
RELEASES_DIR="/opt/edp-caddie-releases"
AVATARS_DIR="/var/lib/edp-caddie/avatars"
BACKUPS_DIR="/var/backups/edp-caddie"
CONFIG_DIR="/etc/edp-caddie"
PG_CONF_FILE="/etc/postgresql/16/main/conf.d/99-edp-1vcpu-2gb.conf"
DB_NAME="edp_caddie"
DB_ROLE="edp_app"

export DEBIAN_FRONTEND=noninteractive

echo "====================================================================="
echo "[setup] Bắt đầu cấu hình VPS Ubuntu 24.04 cho EDP Caddie"
echo "====================================================================="

# -----------------------------------------------------------------------------
# 1. Tạo /swapfile 2 GB (chỉ khi hệ thống chưa có swap >= 1 GB)
# -----------------------------------------------------------------------------
EXISTING_SWAP_MB="$(free -m | awk '/^Swap:/ {print $2}')"
if [[ "${EXISTING_SWAP_MB:-0}" -ge 1024 ]]; then
  echo "[setup] Hệ thống đã có sẵn ${EXISTING_SWAP_MB} MB swap — bỏ qua bước tạo /swapfile."
elif [[ ! -f /swapfile ]]; then
  echo "[setup] Tạo /swapfile 2 GB..."
  if ! fallocate -l 2G /swapfile 2>/dev/null; then
    dd if=/dev/zero of=/swapfile bs=1M count=2048 status=progress
  fi
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  if ! grep -q '^/swapfile ' /etc/fstab; then
    echo '/swapfile none swap sw 0 0' >> /etc/fstab
  fi
else
  echo "[setup] /swapfile đã tồn tại — kích hoạt lại..."
  swapon /swapfile 2>/dev/null || true
  if ! grep -q '^/swapfile ' /etc/fstab; then
    echo '/swapfile none swap sw 0 0' >> /etc/fstab
  fi
fi

cat > /etc/sysctl.d/99-edp-swap.conf <<'EOF'
vm.swappiness=10
vm.vfs_cache_pressure=50
EOF
sysctl --system >/dev/null

# -----------------------------------------------------------------------------
# 2. Cài đặt gói nền: PostgreSQL 16, Node.js 22 LTS, cloudflared, ufw, fail2ban, rclone
# -----------------------------------------------------------------------------
echo "[setup] Cập nhật apt và cài gói cơ bản..."
apt-get update -y
apt-get install -y \
  ca-certificates \
  curl \
  gnupg \
  lsb-release \
  ufw \
  fail2ban \
  rclone \
  openssl \
  tar \
  gzip \
  logrotate \
  postgresql-16 \
  postgresql-contrib

# Node.js 22 LTS (NodeSource)
NEED_NODE=true
if command -v node >/dev/null 2>&1; then
  NODE_MAJOR="$(node -p "process.versions.node.split('.')[0]" 2>/dev/null || echo 0)"
  if [[ "${NODE_MAJOR}" -ge 22 ]]; then
    NEED_NODE=false
    echo "[setup] Đã có Node.js $(node -v) — bỏ qua cài mới."
  fi
fi

if [[ "${NEED_NODE}" == "true" ]]; then
  echo "[setup] Cài Node.js 22 LTS..."
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://deb.nodesource.com/gpgkey/nodesource-repo.gpg.key \
    | gpg --dearmor --yes -o /etc/apt/keyrings/nodesource.gpg
  chmod a+r /etc/apt/keyrings/nodesource.gpg
  echo "deb [signed-by=/etc/apt/keyrings/nodesource.gpg] https://deb.nodesource.com/node_22.x nodistro main" \
    > /etc/apt/sources.list.d/nodesource.list
  apt-get update -y
  apt-get install -y nodejs
fi

# Cloudflare Tunnel (cloudflared)
if ! command -v cloudflared >/dev/null 2>&1; then
  echo "[setup] Cài cloudflared..."
  install -m 0755 -d /usr/share/keyrings
  curl -fsSL https://pkg.cloudflare.com/cloudflare-main.gpg \
    | tee /usr/share/keyrings/cloudflare-main.gpg >/dev/null
  echo "deb [signed-by=/usr/share/keyrings/cloudflare-main.gpg] https://pkg.cloudflare.com/cloudflared any main" \
    > /etc/apt/sources.list.d/cloudflared.list
  apt-get update -y
  apt-get install -y cloudflared
else
  echo "[setup] Đã có cloudflared ($(cloudflared --version | head -n 1)) — bỏ qua."
fi

# -----------------------------------------------------------------------------
# 3. Tường lửa UFW (chỉ mở 22/tcp; đóng 80, 443, 3000, 5432 ra Internet) & fail2ban
# -----------------------------------------------------------------------------
echo "[setup] Cấu hình UFW (chỉ cho phép 22/tcp SSH)..."
ufw default deny incoming
ufw default allow outgoing
ufw allow 22/tcp comment 'OpenSSH'
# Lưu ý: 80/tcp, 443/tcp, 3000/tcp và 5432/tcp đều bị chặn mặc định (traffic web đi qua Cloudflare Tunnel outbound).
ufw --force enable

cat > /etc/fail2ban/jail.d/sshd-edp.local <<'EOF'
[sshd]
enabled = true
port = ssh
maxretry = 5
findtime = 10m
bantime = 1h
EOF
systemctl enable --now fail2ban

# -----------------------------------------------------------------------------
# 4. Giới hạn dung lượng log journald (bảo vệ ổ 20 GB SSD)
# -----------------------------------------------------------------------------
echo "[setup] Giới hạn log journald (SystemMaxUse=150M, MaxRetentionSec=14day)..."
mkdir -p /etc/systemd/journald.conf.d
cat > /etc/systemd/journald.conf.d/99-edp-limits.conf <<'EOF'
[Journal]
SystemMaxUse=150M
MaxRetentionSec=14day
EOF
systemctl restart systemd-journald

# -----------------------------------------------------------------------------
# 5. Tạo user hệ thống edp và cây thư mục chuẩn
# -----------------------------------------------------------------------------
if ! id -u "${APP_USER}" >/dev/null 2>&1; then
  echo "[setup] Tạo user hệ thống '${APP_USER}'..."
  useradd --system --shell /usr/sbin/nologin --home-dir /var/lib/edp-caddie --create-home "${APP_USER}"
else
  echo "[setup] User '${APP_USER}' đã tồn tại."
fi

mkdir -p "${RELEASES_DIR}" "${AVATARS_DIR}" "${BACKUPS_DIR}" "${CONFIG_DIR}"
chown -R "${APP_USER}:${APP_GROUP}" "${RELEASES_DIR}" /var/lib/edp-caddie
chmod 755 "${RELEASES_DIR}"
chmod 750 /var/lib/edp-caddie "${AVATARS_DIR}"
chown root:root "${BACKUPS_DIR}"
chmod 700 "${BACKUPS_DIR}"
chown "root:${APP_GROUP}" "${CONFIG_DIR}"
chmod 750 "${CONFIG_DIR}"

# -----------------------------------------------------------------------------
# 6. Tối ưu PostgreSQL 16 riêng cho 1 vCPU / 2 GB RAM NVMe
# -----------------------------------------------------------------------------
echo "[setup] Ghi cấu hình PostgreSQL 16 tại ${PG_CONF_FILE}..."
mkdir -p "$(dirname "${PG_CONF_FILE}")"
cat > "${PG_CONF_FILE}" <<'EOF'
# EDP Caddie — PostgreSQL 16 tuning for 1 vCPU / 2 GB RAM SSD/NVMe VPS
listen_addresses = '127.0.0.1'
max_connections = 20
shared_buffers = 256MB
effective_cache_size = 768MB
work_mem = 4MB
maintenance_work_mem = 64MB
max_parallel_workers_per_gather = 0
max_parallel_workers = 0
random_page_cost = 1.1
effective_io_concurrency = 200
EOF

systemctl enable --now postgresql
systemctl restart postgresql

# Khởi tạo role & database edp_caddie (idempotent)
DB_ROLE_EXISTS="$(su - postgres -c "psql -tAc \"SELECT 1 FROM pg_roles WHERE rolname='${DB_ROLE}'\"")"
GENERATED_DB_PASS=""
if [[ "${DB_ROLE_EXISTS}" != "1" ]]; then
  GENERATED_DB_PASS="$(openssl rand -hex 24)"
  echo "[setup] Tạo PostgreSQL role '${DB_ROLE}'..."
  su - postgres -c "psql -v ON_ERROR_STOP=1 -c \"CREATE ROLE ${DB_ROLE} LOGIN PASSWORD '${GENERATED_DB_PASS}';\""
  cat > /root/.edp-db-init.txt <<EOF
# Thông tin khởi tạo 1 lần cho PostgreSQL EDP Caddie (xóa sau khi đã điền vào /etc/edp-caddie/edp.env)
DATABASE_URL=postgresql://${DB_ROLE}:${GENERATED_DB_PASS}@127.0.0.1:5432/${DB_NAME}
EOF
  chmod 600 /root/.edp-db-init.txt
else
  echo "[setup] PostgreSQL role '${DB_ROLE}' đã tồn tại."
fi

DB_EXISTS="$(su - postgres -c "psql -tAc \"SELECT 1 FROM pg_database WHERE datname='${DB_NAME}'\"")"
if [[ "${DB_EXISTS}" != "1" ]]; then
  echo "[setup] Tạo database '${DB_NAME}'..."
  su - postgres -c "createdb -O ${DB_ROLE} -E UTF8 ${DB_NAME}"
else
  echo "[setup] Database '${DB_NAME}' đã tồn tại."
fi

# Tiền khởi tạo extension, roles nộm & schema shim cho bare-metal PostgreSQL 16 (idempotent)
# và cấp BYPASSRLS cho role ứng dụng (phân quyền được kiểm tra ở tầng 67 API routes).
su - postgres -c "psql -v ON_ERROR_STOP=1 -d ${DB_NAME}" <<EOF
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "unaccent";
DO \$\$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    CREATE ROLE anon NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    CREATE ROLE authenticated NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    CREATE ROLE service_role NOLOGIN;
  END IF;
END \$\$;
CREATE SCHEMA IF NOT EXISTS auth AUTHORIZATION ${DB_ROLE};
CREATE SCHEMA IF NOT EXISTS storage AUTHORIZATION ${DB_ROLE};
CREATE SCHEMA IF NOT EXISTS app AUTHORIZATION ${DB_ROLE};
GRANT ALL ON SCHEMA public TO ${DB_ROLE};
ALTER ROLE ${DB_ROLE} WITH BYPASSRLS;
EOF

# -----------------------------------------------------------------------------
# 7. Cài systemd unit, mẫu env, script backup & cron 02:30 sáng (nếu có sẵn cạnh script)
# -----------------------------------------------------------------------------
if [[ -f "${SCRIPT_DIR}/edp-caddie.service" ]]; then
  echo "[setup] Cài /etc/systemd/system/edp-caddie.service..."
  install -m 644 "${SCRIPT_DIR}/edp-caddie.service" /etc/systemd/system/edp-caddie.service
  systemctl daemon-reload
  systemctl enable edp-caddie.service
fi

if [[ -f "${SCRIPT_DIR}/edp.env.example" && ! -f "${CONFIG_DIR}/edp.env" ]]; then
  echo "[setup] Tạo ${CONFIG_DIR}/edp.env từ mẫu..."
  install -m 640 -o root -g "${APP_GROUP}" "${SCRIPT_DIR}/edp.env.example" "${CONFIG_DIR}/edp.env"
fi

if [[ -f "${SCRIPT_DIR}/backup-daily.sh" ]]; then
  echo "[setup] Cài /usr/local/sbin/edp-backup-daily.sh và cron 02:30 sáng..."
  install -m 750 -o root -g root "${SCRIPT_DIR}/backup-daily.sh" /usr/local/sbin/edp-backup-daily.sh
  cat > /etc/cron.d/edp-caddie-backup <<'EOF'
SHELL=/bin/bash
PATH=/usr/local/sbin:/usr/local/bin:/sbin:/bin:/usr/sbin:/usr/bin
30 2 * * * root nice -n 19 ionice -c 3 /usr/local/sbin/edp-backup-daily.sh >> /var/log/edp-backup.log 2>&1
EOF
  chmod 644 /etc/cron.d/edp-caddie-backup

  cat > /etc/logrotate.d/edp-backup <<'EOF'
/var/log/edp-backup.log {
  weekly
  rotate 4
  compress
  missingok
  notifempty
  create 640 root root
}
EOF
fi

if [[ -f "${SCRIPT_DIR}/deploy-release.sh" ]]; then
  echo "[setup] Cài /usr/local/sbin/edp-deploy-release.sh..."
  install -m 750 -o root -g root "${SCRIPT_DIR}/deploy-release.sh" /usr/local/sbin/edp-deploy-release.sh
fi

echo "====================================================================="
echo "[setup] HOÀN TẤT CÀI ĐẶT NỀN VPS UBUNTU 24.04"
echo "Các bước tiếp theo:"
echo "  1. Điền DATABASE_URL và EDP_SESSION_SECRET trong /etc/edp-caddie/edp.env"
if [[ -n "${GENERATED_DB_PASS}" ]]; then
  echo "     (DATABASE_URL mới tạo đã lưu tạm tại /root/.edp-db-init.txt — nhớ xóa sau khi copy)"
fi
echo "     Sinh secret: openssl rand -base64 32"
echo "  2. Kích hoạt Cloudflare Tunnel: sudo cloudflared service install <TUNNEL_TOKEN>"
echo "  3. Cấu hình rclone (gdrive: và/hoặc r2:) tại /root/.config/rclone/rclone.conf (chmod 600)"
echo "     Tùy chọn mã hóa PII backup: đặt BACKUP_ENCRYPT_PASSPHRASE trong /etc/edp-caddie/backup.env (chmod 600)"
echo "  4. Triển khai bản release: sudo /usr/local/sbin/edp-deploy-release.sh /tmp/edp-caddie-release.tar.gz"
echo "====================================================================="
