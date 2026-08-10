#!/usr/bin/env bash
set -euo pipefail

CONNECT_URL="${CONNECT_URL:-http://localhost:8083}"

echo "Parando conector source e resetando offsets..."
# Sem isso, recriar o conector com o mesmo nome faz o Debezium retomar do WAL onde parou
# em vez de rodar um snapshot novo (offset fica associado ao nome do conector, não ao slot).
curl -s -X PUT "${CONNECT_URL}/connectors/comments-source-connector/stop" > /dev/null || true
curl -s -X DELETE "${CONNECT_URL}/connectors/comments-source-connector/offsets" > /dev/null || true

echo "Removendo conectores..."
curl -s -X DELETE "${CONNECT_URL}/connectors/posts-sink-connector" > /dev/null || true
curl -s -X DELETE "${CONNECT_URL}/connectors/comments-source-connector" > /dev/null || true

echo "Removendo slot de replicação órfão..."
docker compose exec -T postgres-comments psql -U cdc -d comments_db \
  -c "SELECT pg_drop_replication_slot('debezium_comments');" || true

echo "Limpando réplica em posts_db.comments..."
docker compose exec -T postgres-posts psql -U cdc -d posts_db \
  -c "TRUNCATE comments;"

echo "Reset concluído."
