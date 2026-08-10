#!/usr/bin/env bash
set -euo pipefail

POSTS_URL="${POSTS_URL:-http://localhost:3000}"
COMMENTS_URL="${COMMENTS_URL:-http://localhost:3001}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"

declare -A RESULTS

step() { echo; echo "==> $*"; }

poll() {
  # poll <description> <timeout_seconds> <command...>
  local desc="$1"
  local timeout="$2"
  shift 2
  local waited=0
  local start
  start="$(date +%s%N)"
  until "$@" >/dev/null 2>&1; do
    waited=$((waited + 1))
    if [ "${waited}" -ge "${timeout}" ]; then
      echo "Erro: timeout aguardando '${desc}' após ${timeout}s." >&2
      return 1
    fi
    sleep 1
  done
  local end
  end="$(date +%s%N)"
  echo "  latência observada: $(( (end - start) / 1000000 )) ms"
}

# ---------------------------------------------------------------------------
# Cenário 1 — insert propaga
# ---------------------------------------------------------------------------
scenario_1() {
  step "Cenário 1 — insert propaga"

  local post_id
  post_id="$(curl -s -X POST "${POSTS_URL}/posts" \
    -H "Content-Type: application/json" \
    -d '{"content":"post e2e cenario 1"}' | jq -r '.id')"
  echo "post criado: id=${post_id}"

  curl -s -X POST "${COMMENTS_URL}/comments" \
    -H "Content-Type: application/json" \
    -d "{\"text\":\"comentario 1\",\"postId\":${post_id}}" >/dev/null
  curl -s -X POST "${COMMENTS_URL}/comments" \
    -H "Content-Type: application/json" \
    -d "{\"text\":\"comentario 2\",\"postId\":${post_id}}" >/dev/null
  echo "2 comentários criados para postId=${post_id}"

  poll "réplica com 2 comentários" 30 bash -c \
    "[ \"\$(curl -s '${POSTS_URL}/posts/${post_id}' | jq '.comments | length')\" = '2' ]" || return 1

  SCENARIO1_POST_ID="${post_id}"
}

# ---------------------------------------------------------------------------
# Cenário 2 — update propaga
# ---------------------------------------------------------------------------
scenario_2() {
  step "Cenário 2 — update propaga"

  local post_id="${SCENARIO1_POST_ID}"
  local comment_id
  comment_id="$(curl -s "${POSTS_URL}/posts/${post_id}" | jq -r '.comments[0].id')"
  echo "editando comentário id=${comment_id} direto em comments_db (sem chamada de API)"

  docker compose -f "${ROOT_DIR}/docker-compose.yml" exec -T postgres-comments psql -U cdc -d comments_db \
    -c "UPDATE comments SET text='texto editado' WHERE id=${comment_id};" >/dev/null

  poll "réplica com texto editado" 30 bash -c \
    "[ \"\$(curl -s '${POSTS_URL}/posts/${post_id}' | jq -r --arg id '${comment_id}' '.comments[] | select(.id == (\$id | tonumber)) | .text')\" = 'texto editado' ]" || return 1

  SCENARIO2_COMMENT_ID="${comment_id}"
}

# ---------------------------------------------------------------------------
# Cenário 3 — delete propaga
# ---------------------------------------------------------------------------
scenario_3() {
  step "Cenário 3 — delete propaga"

  local post_id="${SCENARIO1_POST_ID}"
  local comment_id="${SCENARIO2_COMMENT_ID}"
  echo "removendo comentário id=${comment_id} direto em comments_db"

  docker compose -f "${ROOT_DIR}/docker-compose.yml" exec -T postgres-comments psql -U cdc -d comments_db \
    -c "DELETE FROM comments WHERE id=${comment_id};" >/dev/null

  poll "comentário sumiu da réplica" 30 bash -c \
    "[ \"\$(curl -s '${POSTS_URL}/posts/${post_id}' | jq --arg id '${comment_id}' '[.comments[] | select(.id == (\$id | tonumber))] | length')\" = '0' ]" || return 1

  local remaining
  remaining="$(docker compose -f "${ROOT_DIR}/docker-compose.yml" exec -T postgres-posts psql -U cdc -d posts_db -tA \
    -c "SELECT count(*) FROM comments WHERE id=${comment_id};")"
  if [ "${remaining}" -ne 0 ]; then
    echo "Erro: linha ainda presente em posts_db.comments." >&2
    return 1
  fi
  echo "confirmado via psql: linha removida de posts_db.comments"
}

# ---------------------------------------------------------------------------
# Cenário 4 — desacoplamento
# ---------------------------------------------------------------------------
scenario_4() {
  step "Cenário 4 — desacoplamento (comments-service fora do ar)"

  local post_id="${SCENARIO1_POST_ID}"

  if curl -s -o /dev/null -f "${COMMENTS_URL}/comments"; then
    echo "AVISO: comments-service ainda está no ar em ${COMMENTS_URL}."
    echo "Derrube o processo (Ctrl+C no terminal do comments-service) e pressione ENTER para continuar."
    read -r _
  else
    echo "comments-service já está fora do ar."
  fi

  local status
  status="$(curl -s -o /dev/null -w '%{http_code}' "${POSTS_URL}/posts/${post_id}")"
  if [ "${status}" != "200" ]; then
    echo "Erro: GET /posts/${post_id} retornou ${status}, esperado 200." >&2
    return 1
  fi
  echo "GET /posts/${post_id} respondeu 200 com comments-service fora do ar"
}

# ---------------------------------------------------------------------------
# Cenário 5 — snapshot inicial
# ---------------------------------------------------------------------------
scenario_5() {
  step "Cenário 5 — snapshot inicial (réplica é reconstruível)"

  "${SCRIPT_DIR}/reset-cdc.sh" || return 1

  local replica_count
  replica_count="$(docker compose -f "${ROOT_DIR}/docker-compose.yml" exec -T postgres-posts psql -U cdc -d posts_db -tA \
    -c "SELECT count(*) FROM comments;")"
  if [ "${replica_count}" -ne 0 ]; then
    echo "Erro: posts_db.comments não está vazia após reset (${replica_count} linhas)." >&2
    return 1
  fi
  echo "confirmado: posts_db.comments vazia após reset"

  local origin_count
  origin_count="$(docker compose -f "${ROOT_DIR}/docker-compose.yml" exec -T postgres-comments psql -U cdc -d comments_db -tA \
    -c "SELECT count(*) FROM comments;")"
  echo "linhas na origem (comments_db.comments): ${origin_count}"

  "${SCRIPT_DIR}/register-connectors.sh" || return 1

  poll "réplica reconter ${origin_count} linhas via snapshot inicial" 60 bash -c \
    "[ \"\$(docker compose -f '${ROOT_DIR}/docker-compose.yml' exec -T postgres-posts psql -U cdc -d posts_db -tA -c 'SELECT count(*) FROM comments;')\" = '${origin_count}' ]" || return 1

  echo "réplica reconstruída a partir da origem — propriedade central do CDC confirmada"
}

run_scenario() {
  local name="$1"
  local fn="$2"
  if "${fn}"; then
    RESULTS["${name}"]="PASS"
  else
    RESULTS["${name}"]="FAIL"
  fi
}

run_scenario "1 - insert propaga"      scenario_1
run_scenario "2 - update propaga"      scenario_2
run_scenario "3 - delete propaga"      scenario_3
run_scenario "4 - desacoplamento"      scenario_4
run_scenario "5 - snapshot inicial"    scenario_5

echo
echo "===================== RESUMO ====================="
exit_code=0
for name in "1 - insert propaga" "2 - update propaga" "3 - delete propaga" "4 - desacoplamento" "5 - snapshot inicial"; do
  result="${RESULTS[${name}]:-FAIL}"
  echo "[${result}] ${name}"
  if [ "${result}" != "PASS" ]; then
    exit_code=1
  fi
done
echo "===================================================="

exit "${exit_code}"
