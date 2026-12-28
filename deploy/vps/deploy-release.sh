#!/usr/bin/env bash
# =============================================================================
# EDP Caddie — Triển khai bản phát hành standalone lên VPS Ubuntu 24.04 (~5 giây)
# Cách dùng:
#   sudo bash deploy-release.sh /tmp/edp-caddie-release.tar.gz [--skip-migrations] [--keep-releases 5]
# =============================================================================
set -euo pipefail

if [[ "${EUID}" -ne 0 ]]; then
  echo "[deploy] LỖI: Vui lòng chạy bằng quyền root (sudo bash $0 ...)." >&2
  exit 1
fi

ARCHIVE_PATH=""
SKIP_MIGRATIONS=false
KEEP_RELEASES=5

while [[ $# -gt 0 ]]; do
  case "$1" in
    --skip-migrations)
      SKIP_MIGRATIONS=true
      shift
      ;;
    --keep-releases)
      if [[ $# -lt 2 || ! "$2" =~ ^[0-9]+$ || "$2" -lt 1 ]]; then
        echo "[deploy] LỖI: --keep-releases yêu cầu số nguyên dương." >&2
        exit 1
      fi
      KEEP_RELEASES="$2"
      shift 2
      ;;
    -h|--help)
      echo "Cách dùng: sudo bash $0 <path-to-edp-caddie-release.tar.gz> [--skip-migrations] [--keep-releases 5]"
      exit 0
      ;;
    -*)
      echo "[deploy] LỖI: Tham số không hỗ trợ: $1" >&2
      exit 1
      ;;
    *)
      if [[ -z "${ARCHIVE_PATH}" ]]; then
        ARCHIVE_PATH="$1"
      else
        echo "[deploy] LỖI: Thừa tham số: $1" >&2
        exit 1
      fi
      shift
      ;;
  esac
done

if [[ -z "${ARCHIVE_PATH}" || ! -f "${ARCHIVE_PATH}" ]]; then
  echo "[deploy] LỖI: Không tìm thấy file gói phát hành (.tar.gz): '${ARCHIVE_PATH}'" >&2
  exit 1
fi

APP_USER="edp"
APP_GROUP="edp"
RELEASES_ROOT="/opt/edp-caddie-releases"
CURRENT_LINK="/opt/edp-caddie"
EDP_ENV_FILE="${EDP_ENV_FILE:-/etc/edp-caddie/edp.env}"
SERVICE_NAME="edp-caddie.service"

STAMP="$(date +%Y%m%d_%H%M%S)"
NEW_RELEASE_DIR="${RELEASES_ROOT}/release_${STAMP}"

mkdir -p "${RELEASES_ROOT}" "${NEW_RELEASE_DIR}"

echo "[deploy] Giải nén ${ARCHIVE_PATH} -> ${NEW_RELEASE_DIR}..."
tar -xzf "${ARCHIVE_PATH}" -C "${NEW_RELEASE_DIR}"

if [[ ! -f "${NEW_RELEASE_DIR}/server.js" || ! -d "${NEW_RELEASE_DIR}/.next/static" ]]; then
  echo "[deploy] LỖI: Gói phát hành thiếu server.js hoặc .next/static — hủy triển khai." >&2
  rm -rf "${NEW_RELEASE_DIR}"
  exit 1
fi

chown -R "${APP_USER}:${APP_GROUP}" "${NEW_RELEASE_DIR}"

# Chạy migration mới TRƯỚC khi chuyển symlink (nếu lỗi, bản cũ vẫn chạy an toàn)
if [[ "${SKIP_MIGRATIONS}" == "false" ]]; then
  if [[ ! -f "${EDP_ENV_FILE}" ]]; then
    echo "[deploy] LỖI: Không tìm thấy ${EDP_ENV_FILE} để chạy migration." >&2
    exit 1
  fi
  set -a
  # shellcheck disable=SC1090
  source "${EDP_ENV_FILE}"
  set +a

  if [[ -z "${DATABASE_URL:-}" ]]; then
    echo "[deploy] LỖI: Thiếu DATABASE_URL trong ${EDP_ENV_FILE}." >&2
    exit 1
  fi

  if [[ -f "${NEW_RELEASE_DIR}/scripts/vps/apply-schema.mjs" ]]; then
    echo "[deploy] Áp dụng migration PostgreSQL (idempotent)..."
    (
      cd "${NEW_RELEASE_DIR}"
      TARGET_DATABASE_URL="${DATABASE_URL}" node scripts/vps/apply-schema.mjs
    )
  else
    echo "[deploy] CẢNH BÁO: Không thấy scripts/vps/apply-schema.mjs — bỏ qua bước migration."
  fi
else
  echo "[deploy] Bỏ qua bước migration theo cờ --skip-migrations."
fi

# Ghi nhận bản cũ để rollback nếu cần
PREV_RELEASE=""
if [[ -L "${CURRENT_LINK}" ]]; then
  PREV_RELEASE="$(readlink -f "${CURRENT_LINK}" || true)"
elif [[ -e "${CURRENT_LINK}" ]]; then
  if [[ -d "${CURRENT_LINK}" && -z "$(ls -A "${CURRENT_LINK}")" ]]; then
    rmdir "${CURRENT_LINK}"
  else
    echo "[deploy] LỖI: ${CURRENT_LINK} đang là thư mục thực (không phải symlink) và không rỗng. Hãy di chuyển/dọn thủ công trước khi deploy." >&2
    exit 1
  fi
fi

echo "[deploy] Trỏ symlink ${CURRENT_LINK} -> ${NEW_RELEASE_DIR} và khởi động lại ${SERVICE_NAME}..."
ln -sfn "${NEW_RELEASE_DIR}" "${CURRENT_LINK}"
systemctl restart "${SERVICE_NAME}"

# Kiểm tra sức khỏe dịch vụ (chờ tối đa 15 giây)
HEALTH_OK=false
for _ in $(seq 1 15); do
  if systemctl is-active --quiet "${SERVICE_NAME}"; then
    HTTP_CODE="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 3 http://127.0.0.1:3000/login || echo "000")"
    if [[ "${HTTP_CODE}" =~ ^[234][0-9][0-9]$ ]]; then
      HEALTH_OK=true
      break
    fi
  fi
  sleep 1
done

if [[ "${HEALTH_OK}" != "true" ]]; then
  echo "[deploy] LỖI: Dịch vụ ${SERVICE_NAME} không phản hồi ổn định sau 15 giây!" >&2
  echo "[deploy] Xem log chi tiết: journalctl -u ${SERVICE_NAME} -n 50 --no-pager" >&2
  if [[ -n "${PREV_RELEASE}" ]]; then
    echo "[deploy] Lệnh rollback khẩn cấp về bản trước:" >&2
    echo "  sudo ln -sfn \"${PREV_RELEASE}\" \"${CURRENT_LINK}\" && sudo systemctl restart ${SERVICE_NAME}" >&2
  fi
  exit 1
fi

# Dọn các bản release cũ (giữ lại KEEP_RELEASES bản mới nhất)
mapfile -t OLD_RELEASES < <(ls -1dt "${RELEASES_ROOT}"/release_* 2>/dev/null | tail -n +"$((KEEP_RELEASES + 1))" || true)
for old_dir in "${OLD_RELEASES[@]:-}"; do
  if [[ -n "${old_dir}" && "${old_dir}" != "${NEW_RELEASE_DIR}" ]]; then
    echo "[deploy] Dọn bản cũ: ${old_dir}"
    rm -rf "${old_dir}"
  fi
done

echo "[deploy] OK — Đã triển khai thành công ${NEW_RELEASE_DIR} (HTTP ${HTTP_CODE})."
