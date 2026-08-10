# Fase 4 — Conectores CDC (Debezium Postgres source + JDBC sink)

## Objetivo

Ligar os dois bancos pelo Kafka: capturar mudanças em `comments_db.comments` e materializá-las em
`posts_db.comments`, sem que nenhum dos serviços Node saiba que Kafka existe.

Esta é a fase central do estudo.

## Pré-requisitos

- Fase 1 pronta: infra no ar, plugins `PostgresConnector` e `JdbcSinkConnector` listados.
- Fase 2 pronta: `posts_db.comments` **já criada** pela migration. O sink está configurado com
  `auto.create=false` e falha se a tabela não existir.
- Fase 3 pronta: `comments_db.comments` já criada.

Ordem obrigatória: **migrations antes de registrar os conectores.**

## Entregáveis

```
connectors/
  comments-source.json
  posts-sink.json
scripts/
  register-connectors.sh
  reset-cdc.sh
```

## 1. Conector source — `connectors/comments-source.json`

```json
{
  "name": "comments-source-connector",
  "config": {
    "connector.class": "io.debezium.connector.postgresql.PostgresConnector",
    "tasks.max": "1",

    "database.hostname": "postgres-comments",
    "database.port": "5432",
    "database.user": "cdc",
    "database.password": "cdc",
    "database.dbname": "comments_db",

    "plugin.name": "pgoutput",
    "slot.name": "debezium_comments",
    "publication.name": "dbz_comments_publication",
    "publication.autocreate.mode": "filtered",

    "topic.prefix": "comments",
    "schema.include.list": "public",
    "table.include.list": "public.comments",
    "snapshot.mode": "initial",

    "transforms": "unwrap",
    "transforms.unwrap.type": "io.debezium.transforms.ExtractNewRecordState",
    "transforms.unwrap.delete.tombstone.handling.mode": "tombstone",

    "key.converter": "org.apache.kafka.connect.json.JsonConverter",
    "key.converter.schemas.enable": "true",
    "value.converter": "org.apache.kafka.connect.json.JsonConverter",
    "value.converter.schemas.enable": "true"
  }
}
```

### Cada bloco, e por quê

**`plugin.name: pgoutput`** — plugin de decodificação lógica nativo do Postgres 10+. Alternativas
(`decoderbufs`, `wal2json`) exigem instalar extensão no container. `pgoutput` não exige nada.

**`slot.name` e `publication.*`** — o Debezium cria um slot de replicação e uma publication no
banco de origem. Nomear explicitamente permite inspecionar e limpar depois.
`publication.autocreate.mode=filtered` cria a publication apenas para as tabelas de
`table.include.list`, em vez de `FOR ALL TABLES`.

**`topic.prefix: comments`** — define o nome do tópico como
`<prefix>.<schema>.<tabela>` = **`comments.public.comments`**. Esse nome precisa bater exatamente
com o `topics` do sink.

**`snapshot.mode: initial`** — no primeiro start, o Debezium lê a tabela inteira e emite um evento
por linha existente, depois passa a seguir o WAL. É o que garante que a réplica fique consistente
mesmo com dados criados antes do conector existir.

**`transforms.unwrap`** — sem essa SMT, o valor da mensagem é o envelope Debezium
(`{ before, after, source, op, ts_ms }`), que o JDBC sink não sabe gravar. A
`ExtractNewRecordState` achata para a linha nova: `{ id, text, post_id }`. Igual à referência.

**`delete.tombstone.handling.mode: tombstone`** — mantém o tombstone (registro com value `null`)
emitido no DELETE. É ele que faz o sink apagar a linha na réplica. Sem isso, DELETE na origem não
propaga.

> Compatibilidade: em Debezium anterior a 2.5, a opção equivalente é o par
> `"transforms.unwrap.drop.tombstones": "false"` + `"transforms.unwrap.delete.handling.mode": "none"`.
> Se o worker recusar a chave nova, usar essa forma.

**Converters com schema** — o JDBC sink precisa do schema para montar o SQL. Já são o default do
worker (fase 1), declarados aqui por clareza.

## 2. Conector sink — `connectors/posts-sink.json`

```json
{
  "name": "posts-sink-connector",
  "config": {
    "connector.class": "io.confluent.connect.jdbc.JdbcSinkConnector",
    "tasks.max": "1",

    "topics": "comments.public.comments",

    "connection.url": "jdbc:postgresql://postgres-posts:5432/posts_db",
    "connection.user": "cdc",
    "connection.password": "cdc",

    "table.name.format": "comments",
    "auto.create": "false",
    "auto.evolve": "false",

    "insert.mode": "upsert",
    "pk.mode": "record_key",
    "pk.fields": "id",
    "delete.enabled": "true",

    "key.converter": "org.apache.kafka.connect.json.JsonConverter",
    "key.converter.schemas.enable": "true",
    "value.converter": "org.apache.kafka.connect.json.JsonConverter",
    "value.converter.schemas.enable": "true"
  }
}
```

### Diferenças deliberadas em relação à referência

A referência usa apenas `connector.class`, `connection.*`, `topics` e `table.name.format` — ou
seja, `insert.mode=insert` (default) e sem tratamento de delete. Isso só funciona para INSERT: um
UPDATE na origem quebraria com violação de PK, e um DELETE seria ignorado.

Aqui:

| Config | Efeito |
|---|---|
| `insert.mode=upsert` | INSERT novo, UPDATE se o `id` já existe. Cobre insert e update com o mesmo caminho. |
| `pk.mode=record_key` + `pk.fields=id` | A PK da réplica vem da **chave** da mensagem, não do valor. É por isso que o key converter precisa ser JSON com schema, e não `StringConverter`. |
| `delete.enabled=true` | Tombstone vira `DELETE FROM comments WHERE id = ?`. Requer `pk.mode=record_key`. |
| `auto.create=false` | A tabela é criada por migration do `posts-service`, sob controle do time, não inferida pelo conector. |

## 3. `scripts/register-connectors.sh`

Script idempotente que:

1. Espera o Kafka Connect responder — loop de até 60 tentativas em `GET localhost:8083/connectors`
   com `sleep 5`, abortando com mensagem clara se estourar.
2. Para cada arquivo em `connectors/*.json`, faz `PUT /connectors/<nome>/config` com o objeto
   `config`, em vez de `POST /connectors` com o envelope inteiro.
   - `POST` falha com `409 Conflict` se o conector já existe; `PUT` de config atualiza. Isso torna
     o script re-executável.
   - Extrair o `config` do JSON com `jq`.
3. Ao final, imprime o estado de cada conector e de suas tasks:
   `curl -s localhost:8083/connectors/<nome>/status | jq '{name, state: .connector.state, tasks: [.tasks[].state]}'`.
4. Sai com código diferente de zero se algum estado não for `RUNNING`.

Dependência: `jq` e `curl` no host. Documentar no README.

## 4. `scripts/reset-cdc.sh`

Volta o pipeline ao zero sem derrubar o Compose:

1. `DELETE /connectors/posts-sink-connector` e `DELETE /connectors/comments-source-connector`.
2. Dropar o slot de replicação órfão:
   ```bash
   docker compose exec -T postgres-comments psql -U cdc -d comments_db \
     -c "SELECT pg_drop_replication_slot('debezium_comments');"
   ```
3. `TRUNCATE posts_db.comments`.

> **Por que isto importa**: um slot de replicação inativo faz o Postgres **reter WAL
> indefinidamente**, até encher o disco. Deletar o conector não remove o slot. Este script é a
> forma correta de limpar o ambiente. O README precisa avisar sobre isso.

## Roteiro de validação

```bash
# 1. registrar
./scripts/register-connectors.sh

# 2. ambos RUNNING
curl -s localhost:8083/connectors/comments-source-connector/status | jq
curl -s localhost:8083/connectors/posts-sink-connector/status | jq

# 3. tópico criado
docker compose exec kafka kafka-topics.sh --bootstrap-server kafka:9092 --list | grep comments

# 4. gerar uma mudança
curl -X POST localhost:3001/comments -H 'Content-Type: application/json' \
  -d '{"text":"replicado por CDC","postId":1}'

# 5. ver o evento no tópico
docker compose exec kafka kafka-console-consumer.sh \
  --bootstrap-server kafka:9092 --topic comments.public.comments --from-beginning --max-messages 1

# 6. confirmar a réplica
docker compose exec postgres-posts psql -U cdc -d posts_db -c "SELECT * FROM comments;"
```

## Critérios de aceite

1. Os dois conectores ficam `RUNNING`, tasks `RUNNING`.
2. O tópico `comments.public.comments` existe.
3. Um `POST /comments` aparece em `posts_db.comments` em poucos segundos.
4. O `id` na réplica é **o mesmo** da origem.
5. `UPDATE comments SET text='editado' WHERE id=1` na origem atualiza a réplica.
6. `DELETE FROM comments WHERE id=1` na origem apaga a linha na réplica.
7. Reiniciar o `comments-service` ou o Kafka Connect e criar um novo comentário continua
   replicando (o offset é retomado do slot).
8. `./scripts/register-connectors.sh` rodado duas vezes seguidas não dá erro.
9. `./scripts/reset-cdc.sh` remove conectores, slot e dados da réplica; registrar de novo faz o
   snapshot inicial recarregar tudo que existe na origem.

## Diagnóstico dos erros mais prováveis

| Sintoma | Causa provável | Onde olhar |
|---|---|---|
| Source `FAILED` com "logical decoding requires wal_level >= logical" | Compose sem `-c wal_level=logical` | Fase 1 |
| Source `FAILED` com "replication slot already exists" | Slot de execução anterior | `scripts/reset-cdc.sh` |
| Sink `FAILED` com "Table comments is missing" | Migration da réplica não rodou | Fase 2 |
| Sink `FAILED` com "PK mode record_key requires a key" | Key converter é `StringConverter` | Fase 1, `CONNECT_KEY_CONVERTER` |
| Sink `FAILED` com "Sink connector requires records with a non-null Struct value" | `unwrap` ausente no source | `transforms` do source |
| Sink `FAILED` com violação de FK | FK criada na tabela réplica | Migration da fase 2 — a réplica não tem FK |
| Tópico existe, mas a réplica fica vazia | Nome do tópico no sink diferente de `topic.prefix` do source | Comparar os dois JSON |
| DELETE não propaga | Tombstone descartado pela SMT | `delete.tombstone.handling.mode` |

Logs do worker: `docker compose logs -f kafka-connect`.
