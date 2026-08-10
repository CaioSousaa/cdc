#!/usr/bin/env bash
set -euo pipefail

CONNECT_URL="${CONNECT_URL:-http://localhost:8083}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CONNECTORS_DIR="$(cd "${SCRIPT_DIR}/../connectors" && pwd)"

echo "Aguardando Kafka Connect em ${CONNECT_URL}..."
attempt=0
until curl -s -f -o /dev/null "${CONNECT_URL}/connectors"; do
  attempt=$((attempt + 1))
  if [ "${attempt}" -ge 60 ]; then
    echo "Erro: Kafka Connect não respondeu após 60 tentativas." >&2
    exit 1
  fi
  sleep 5
done
echo "Kafka Connect disponível."

for file in "${CONNECTORS_DIR}"/*.json; do
  name="$(jq -r '.name' "${file}")"
  config="$(jq -c '.config' "${file}")"
  echo "Registrando/atualizando conector '${name}'..."
  curl -s -X PUT \
    -H "Content-Type: application/json" \
    -d "${config}" \
    "${CONNECT_URL}/connectors/${name}/config" > /dev/null
done

echo
echo "Status dos conectores:"
failed=0
for file in "${CONNECTORS_DIR}"/*.json; do
  name="$(jq -r '.name' "${file}")"
  status="$(curl -s "${CONNECT_URL}/connectors/${name}/status")"
  echo "${status}" | jq '{name, state: .connector.state, tasks: [.tasks[].state]}'

  connector_state="$(echo "${status}" | jq -r '.connector.state')"
  non_running_tasks="$(echo "${status}" | jq -r '[.tasks[].state] | map(select(. != "RUNNING")) | length')"
  if [ "${connector_state}" != "RUNNING" ] || [ "${non_running_tasks}" -ne 0 ]; then
    failed=1
  fi
done

if [ "${failed}" -ne 0 ]; then
  echo "Erro: nem todos os conectores/tasks estão RUNNING." >&2
  exit 1
fi

echo "Todos os conectores estão RUNNING."
