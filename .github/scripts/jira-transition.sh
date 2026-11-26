#!/usr/bin/env bash
# Chuyển trạng thái các task Jira có key trong TEXT sang TARGET_STATUS.
# Dùng bởi .github/workflows/jira-sync.yml. Xem docs/08-van-hanh.md mục 2.
#
# Env bắt buộc: JIRA_BASE_URL, JIRA_EMAIL, JIRA_API_TOKEN (GitHub secrets),
#               TEXT (tên nhánh / tiêu đề PR), TARGET_STATUS ("In Progress" | "In Review" | "Done")
# Không đủ secret thì bỏ qua, không làm hỏng workflow.
set -euo pipefail

if [[ -z "${JIRA_BASE_URL:-}" || -z "${JIRA_EMAIL:-}" || -z "${JIRA_API_TOKEN:-}" ]]; then
  echo "::warning::Chưa cấu hình JIRA_BASE_URL / JIRA_EMAIL / JIRA_API_TOKEN, bỏ qua."
  exit 0
fi

# Thứ tự trạng thái: chỉ đi tới, không kéo lùi (vd. task đã Done thì không về In Review).
rank() {
  case "$1" in
    "To Do") echo 0 ;;
    "In Progress") echo 1 ;;
    "In Review") echo 2 ;;
    "Done") echo 3 ;;
    *) echo -1 ;;
  esac
}

KEYS=$(printf '%s' "${TEXT:-}" | grep -oiE 'SAA-[0-9]+' | tr '[:lower:]' '[:upper:]' | sort -u || true)
if [[ -z "$KEYS" ]]; then
  echo "Không thấy key SAA-<số> trong: ${TEXT:-}"
  exit 0
fi

AUTH=(-u "${JIRA_EMAIL}:${JIRA_API_TOKEN}" -H "Accept: application/json")
target_rank=$(rank "$TARGET_STATUS")

for KEY in $KEYS; do
  current=$(curl -fsS "${AUTH[@]}" "${JIRA_BASE_URL}/rest/api/3/issue/${KEY}?fields=status" \
    | jq -r '.fields.status.name') || { echo "::warning::Không đọc được ${KEY}"; continue; }

  if [[ "$(rank "$current")" -ge "$target_rank" ]]; then
    echo "${KEY}: đang '${current}', không chuyển về '${TARGET_STATUS}'."
    continue
  fi

  tid=$(curl -fsS "${AUTH[@]}" "${JIRA_BASE_URL}/rest/api/3/issue/${KEY}/transitions" \
    | jq -r --arg s "$TARGET_STATUS" '.transitions[] | select(.to.name == $s) | .id' | head -n1)

  if [[ -z "$tid" ]]; then
    echo "::warning::${KEY}: không có transition tới '${TARGET_STATUS}' (đã thêm cột này trên board chưa?)."
    continue
  fi

  curl -fsS "${AUTH[@]}" -H "Content-Type: application/json" -X POST \
    --data "{\"transition\":{\"id\":\"${tid}\"}}" \
    "${JIRA_BASE_URL}/rest/api/3/issue/${KEY}/transitions" >/dev/null
  echo "${KEY}: '${current}' → '${TARGET_STATUS}'"
done
