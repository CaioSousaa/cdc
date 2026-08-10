# Troubleshooting

Diagnóstico consolidado dos erros mais prováveis ao rodar o projeto, da infra aos conectores CDC.

## Infra e serviços

| Sintoma | Verificação |
|---|---|
| Kafka Connect demora a subir | `confluent-hub install` roda a cada boot; acompanhar `docker compose logs -f kafka-connect` |
| Porta 5432 já em uso no host | Postgres local rodando; parar ou remapear a porta no Compose |
| Porta 5433 já em uso no host | Idem, para o Postgres de comentários |
| `npm run migration:run` recusa conexão | Container não está `healthy` ainda; conferir `docker compose ps` |
| Réplica não atualiza mais | Conferir `SELECT * FROM pg_replication_slots;` — `active` deve ser `t` |
| WAL crescendo sem parar | Slot inativo retendo WAL; rodar `reset-cdc.sh` |

## Conectores CDC

| Sintoma | Causa provável | Onde olhar |
|---|---|---|
| Source `FAILED` com "logical decoding requires wal_level >= logical" | Compose sem `-c wal_level=logical` | `docker-compose.yml`, serviço `postgres-comments` |
| Source `FAILED` com "replication slot already exists" | Slot de execução anterior | `scripts/reset-cdc.sh` |
| Sink `FAILED` com "Table comments is missing" | Migration da réplica não rodou | `cd posts-service && npm run migration:run` |
| Sink `FAILED` com "PK mode record_key requires a key" | Key converter é `StringConverter` | `CONNECT_KEY_CONVERTER` no `docker-compose.yml` |
| Sink `FAILED` com "Sink connector requires records with a non-null Struct value" | `unwrap` ausente no source | `transforms` de `connectors/comments-source.json` |
| Sink `FAILED` com violação de FK | FK criada na tabela réplica | `posts_db.comments` não deve ter FK — conferir migration |
| Tópico existe, mas a réplica fica vazia | Nome do tópico no sink diferente de `topic.prefix` do source | Comparar `connectors/comments-source.json` e `connectors/posts-sink.json` |
| DELETE não propaga | Tombstone descartado pela SMT | `delete.tombstone.handling.mode` em `connectors/comments-source.json` |

## Comandos de inspeção

```bash
# estado dos conectores
curl -s localhost:8083/connectors | jq
curl -s localhost:8083/connectors/comments-source-connector/status | jq
curl -s localhost:8083/connectors/posts-sink-connector/status | jq

# slot de replicação
docker compose exec postgres-comments psql -U cdc -d comments_db \
  -c "SELECT slot_name, active, restart_lsn FROM pg_replication_slots;"

# tópicos e mensagens
docker compose exec kafka kafka-topics.sh --bootstrap-server kafka:9092 --list
docker compose exec kafka kafka-console-consumer.sh --bootstrap-server kafka:9092 \
  --topic comments.public.comments --from-beginning

# conteúdo das tabelas
docker compose exec postgres-comments psql -U cdc -d comments_db -c "SELECT * FROM comments;"
docker compose exec postgres-posts psql -U cdc -d posts_db -c "SELECT * FROM comments;"
```
