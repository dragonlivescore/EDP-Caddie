#!/usr/bin/env bash
# =============================================================================
# EDP Caddie — Sao lưu tự động hằng đêm (02:30 sáng qua cron nice -n 19 ionice -c 3)
#
# Lệnh giải mã & khôi phục 1 dòng khi bật mã hóa (.sql.gz.enc):
#   BACKUP_ENCRYPT_PASSPHRASE='<pass>' openssl enc -d -aes-256-cbc -pbkdf2 -in db_YYYYMMDD_HHMM.sql.gz.enc -pass env:BACKUP_ENCRYPT_PASSPHRASE | gunzip -c | psql "$DATABASE_URL"
#
# Lệnh khôi phục bản không mã hóa (.sql.gz):
#   gunzip -c db_YYYYMMDD_HHMM.sql.gz | psql "$DATABASE_URL"
#
# Ghi chú cấu hình Google Drive / Cloudflare R2 trên VPS không có trình duyệt:
#   Xác thực `rclone config` ở máy cá nhân trước, rồi copy block `[gdrive]` và/hoặc `[r2]`
#   sang `/root/.config/rclone/rclone.conf` trên VPS (chmod 600).
# =============================================================================
set -euo pipefail
umask 077

EDP_ENV_FILE="${EDP_ENV_FILE:-/etc/edp-caddie/edp.env}"
BACKUP_ENV_FILE="${BACKUP_ENV_FILE:-/etc/edp-caddie/backup.env}"

if [[ -f "${EDP_ENV_FILE}" ]]; then
  set -a
  # shellcheck disable=SC1090
  source "${EDP_ENV_FILE}"
  set +a
fi

if [[ -f "${BACKUP_ENV_FILE}" ]]; then
  set -a
  # shellcheck disable=SC1090
  source "${BACKUP_ENV_FILE}"
  set +a
fi

if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "[backup] LỖI: Thiếu biến DATABASE_URL (kiểm tra ${EDP_ENV_FILE})." >&2
  exit 1
fi

BACKUP_DIR="${BACKUP_DIR:-/var/backups/edp-caddie}"
AVATAR_STORAGE_DIR="${AVATAR_STORAGE_DIR:-/var/lib/edp-caddie/avatars}"
LOCAL_RETENTION_DAYS="${BACKUP_RETENTION_LOCAL_DAYS:-14}"
CLOUD_DAILY_RETENTION_DAYS="${BACKUP_RETENTION_CLOUD_DAYS:-30}"
REMOTE_FOLDER="${BACKUP_REMOTE_FOLDER:-EDP-Caddie-Backups}"
CANDIDATE_REMOTES="${BACKUP_RCLONE_REMOTES:-gdrive r2}"

STAMP="$(date +%Y%m%d_%H%M)"
DAY_STAMP="$(date +%Y%m%d)"
DAY_OF_MONTH="$(date +%d)"

mkdir -p "${BACKUP_DIR}"
chmod 700 "${BACKUP_DIR}"

DB_DUMP_RAW="${BACKUP_DIR}/db_${STAMP}.sql.gz"
DB_DUMP_ENC="${DB_DUMP_RAW}.enc"
AVATARS_ARCHIVE="${BACKUP_DIR}/avatars_${DAY_STAMP}.tar.gz"
TMP_DB_DUMP="${DB_DUMP_RAW}.tmp"
TMP_DB_ENC="${DB_DUMP_ENC}.tmp"
TMP_AVATARS="${AVATARS_ARCHIVE}.tmp"

cleanup_tmp() {
  rm -f "${TMP_DB_DUMP}" "${TMP_DB_ENC}" "${TMP_AVATARS}"
}
trap cleanup_tmp EXIT

echo "[backup] $(date -Iseconds) — Bắt đầu sao lưu EDP Caddie..."

# 1. Dump toàn bộ PostgreSQL (gzip -9)
pg_dump --no-owner --no-privileges "${DATABASE_URL}" | gzip -9 > "${TMP_DB_DUMP}"
if [[ ! -s "${TMP_DB_DUMP}" ]]; then
  echo "[backup] LỖI: File dump PostgreSQL rỗng." >&2
  exit 1
fi
mv "${TMP_DB_DUMP}" "${DB_DUMP_RAW}"

# 2. Tùy chọn mã hóa PII bằng AES-256-CBC + PBKDF2 trước khi đẩy lên cloud
DB_UPLOAD_FILE="${DB_DUMP_RAW}"
if [[ -n "${BACKUP_ENCRYPT_PASSPHRASE:-}" ]]; then
  export BACKUP_ENCRYPT_PASSPHRASE
  openssl enc -aes-256-cbc -pbkdf2 -salt \
    -in "${DB_DUMP_RAW}" \
    -out "${TMP_DB_ENC}" \
    -pass env:BACKUP_ENCRYPT_PASSPHRASE
  if [[ ! -s "${TMP_DB_ENC}" ]]; then
    echo "[backup] LỖI: Mã hóa bản dump thất bại." >&2
    exit 1
  fi
  mv "${TMP_DB_ENC}" "${DB_DUMP_ENC}"
  rm -f "${DB_DUMP_RAW}"
  DB_UPLOAD_FILE="${DB_DUMP_ENC}"
  echo "[backup] Đã mã hóa bản dump DB -> $(basename "${DB_UPLOAD_FILE}")"
else
  echo "[backup] Đã tạo bản dump DB -> $(basename "${DB_UPLOAD_FILE}")"
fi

# 3. Nén cục bộ thư mục ảnh chân dung (bảo vệ trên ổ VPS)
if [[ -d "${AVATAR_STORAGE_DIR}" ]]; then
  tar -czf "${TMP_AVATARS}" -C "${AVATAR_STORAGE_DIR}" .
  mv "${TMP_AVATARS}" "${AVATARS_ARCHIVE}"
  echo "[backup] Đã nén ảnh chân dung -> $(basename "${AVATARS_ARCHIVE}")"
else
  echo "[backup] CẢNH BÁO: Không tìm thấy thư mục ảnh ${AVATAR_STORAGE_DIR} — bỏ qua nén ảnh."
fi

# 4. Xoay vòng bản cũ > 14 ngày trên VPS (bảo vệ ổ 20 GB SSD)
find "${BACKUP_DIR}" -maxdepth 1 -type f \
  \( -name 'db_*.sql.gz' -o -name 'db_*.sql.gz.enc' -o -name 'avatars_*.tar.gz' \) \
  -mtime +"${LOCAL_RETENTION_DAYS}" -delete

# 5. Đẩy tự động qua rclone (hỗ trợ song song gdrive: và/hoặc r2:)
if command -v rclone >/dev/null 2>&1; then
  CONFIGURED_REMOTES="$(rclone listremotes 2>/dev/null | sed 's/:$//' || true)"
  SYNCED_COUNT=0

  for remote in ${CANDIDATE_REMOTES}; do
    if ! printf '%s\n' "${CONFIGURED_REMOTES}" | grep -Fxq "${remote}"; then
      echo "[backup] Remote '${remote}:' chưa được cấu hình trong rclone — bỏ qua."
      continue
    fi

    echo "[backup] Đẩy daily backup lên ${remote}:${REMOTE_FOLDER}/daily/..."
    rclone copy "${DB_UPLOAD_FILE}" "${remote}:${REMOTE_FOLDER}/daily/"
    rclone delete --min-age "${CLOUD_DAILY_RETENTION_DAYS}d" "${remote}:${REMOTE_FOLDER}/daily/"

    # Bản chốt hằng tháng vào ngày mùng 01 — lưu dài hạn, KHÔNG tự xóa
    if [[ "${DAY_OF_MONTH}" == "01" ]]; then
      echo "[backup] Ngày mùng 01 — lưu bản chốt hằng tháng vào ${remote}:${REMOTE_FOLDER}/monthly/ (lưu dài hạn)..."
      rclone copy "${DB_UPLOAD_FILE}" "${remote}:${REMOTE_FOLDER}/monthly/"
    fi

    # Đồng bộ ảnh chân dung gia tăng (chỉ đẩy file mới/sửa)
    if [[ -d "${AVATAR_STORAGE_DIR}" ]]; then
      echo "[backup] Đồng bộ ảnh lên ${remote}:${REMOTE_FOLDER}/avatars..."
      rclone sync "${AVATAR_STORAGE_DIR}" "${remote}:${REMOTE_FOLDER}/avatars"
    fi

    SYNCED_COUNT=$((SYNCED_COUNT + 1))
  done

  if [[ "${SYNCED_COUNT}" -eq 0 ]]; then
    echo "[backup] CẢNH BÁO: Chưa có remote rclone nào khớp (${CANDIDATE_REMOTES}). Bản sao lưu hiện mới lưu cục bộ tại ${BACKUP_DIR}."
  fi
else
  echo "[backup] CẢNH BÁO: Không tìm thấy lệnh rclone — chỉ lưu bản sao lưu cục bộ tại ${BACKUP_DIR}."
fi

DB_SIZE="$(du -h "${DB_UPLOAD_FILE}" | cut -f1)"
echo "[backup] $(date -Iseconds) — HOÀN TẤT (DB=${DB_SIZE}, file=$(basename "${DB_UPLOAD_FILE}"))."
