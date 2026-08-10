# Fase 1 — Infraestrutura (Docker Compose)

## Objetivo

Subir toda a infraestrutura de dados e streaming com um único comando na raiz do projeto: dois
bancos Postgres independentes, um broker Kafka e um worker Kafka Connect com os plugins Debezium
Postgres e JDBC Sink instalados.

Nenhum código de aplicação nesta fase.

## Pré-requisitos

- Docker e Docker Compose v2 instalados.
- Portas livres no host: `5432`, `5433`, `9092`, `8083`.

## Entregáveis

```
docker-compose.yml          # raiz do projeto
.env.example                # variáveis de infra (opcional, mas recomendado)
.gitignore                  # ignora node_modules, dist, .env
```

## Serviços do Compose

### 1. `postgres-comments` — banco de origem do CDC

Este é o banco monitorado pelo Debezium. Exige configuração especial.

- Imagem: `postgres:15`
- Porta no host: **5433** (interna 5432)
- `POSTGRES_DB=comments_db`, `POSTGRES_USER=cdc`, `POSTGRES_PASSWORD=cdc`
- Comando obrigatório para habilitar decodificação lógica:

```yaml
command:
  - postgres
  - -c
  - wal_level=logical
  - -c
  - max_wal_senders=10
  - -c
  - max_replication_slots=10
```

Por que: o `wal_level` padrão do Postgres é `replica`, que não expõe o conteúdo lógico das
mudanças. Sem `logical`, o Debezium falha ao criar o slot de replicação. `max_replication_slots`
precisa comportar o slot que o conector vai criar.

O usuário `cdc` é superusuário por ser o `POSTGRES_USER` da imagem — suficiente para o estudo.
Em produção seria um usuário dedicado com `REPLICATION` e `SELECT` nas tabelas monitoradas.

- Healthcheck com `pg_isready -U cdc -d comments_db`.
- Volume nomeado para os dados.

### 2. `postgres-posts` — banco de destino

- Imagem: `postgres:15`
- Porta no host: **5432**
- `POSTGRES_DB=posts_db`, `POSTGRES_USER=cdc`, `POSTGRES_PASSWORD=cdc`
- Sem configuração especial de WAL: este banco só recebe escrita do sink e da aplicação.
- Healthcheck e volume nomeado, mesmo padrão.

### 3. `kafka` — broker em modo KRaft

Baseado na referência, mas com listener acessível também pelo host (necessário para inspecionar
tópicos a partir da máquina, na fase 6).

- Imagem: `bitnami/kafka:3.7`
- Variáveis:

```yaml
KAFKA_CFG_NODE_ID: 0
KAFKA_CFG_PROCESS_ROLES: controller,broker
KAFKA_CFG_LISTENERS: PLAINTEXT://:9092,CONTROLLER://:9093,EXTERNAL://:9094
KAFKA_CFG_ADVERTISED_LISTENERS: PLAINTEXT://kafka:9092,EXTERNAL://localhost:9094
KAFKA_CFG_LISTENER_SECURITY_PROTOCOL_MAP: CONTROLLER:PLAINTEXT,PLAINTEXT:PLAINTEXT,EXTERNAL:PLAINTEXT
KAFKA_CFG_CONTROLLER_QUORUM_VOTERS: 0@kafka:9093
KAFKA_CFG_CONTROLLER_LISTENER_NAMES: CONTROLLER
KAFKA_CFG_INTER_BROKER_LISTENER_NAME: PLAINTEXT
KAFKA_CFG_OFFSETS_TOPIC_REPLICATION_FACTOR: 1
KAFKA_CFG_TRANSACTION_STATE_LOG_REPLICATION_FACTOR: 1
KAFKA_CFG_AUTO_CREATE_TOPICS_ENABLE: "true"
```

- Porta publicada no host: `9094`.

Por que dois listeners: `kafka:9092` é o endereço interno usado pelo Kafka Connect dentro da rede
do Compose; `localhost:9094` é o endereço externo para ferramentas rodando no host.

### 4. `kafka-connect` — worker com os plugins CDC

- Imagem: `confluentinc/cp-kafka-connect-base:7.6.1`
- **Não** copiar o `platform: linux/arm64` da referência (aquilo é específico de Mac Apple Silicon).
- `depends_on` com `condition: service_healthy` nos dois Postgres e `service_started` no Kafka.
- Porta no host: `8083`.
- Variáveis:

```yaml
CONNECT_BOOTSTRAP_SERVERS: kafka:9092
CONNECT_REST_PORT: 8083
CONNECT_REST_ADVERTISED_HOST_NAME: kafka-connect
CONNECT_GROUP_ID: cdc-connect-cluster
CONNECT_CONFIG_STORAGE_TOPIC: _connect-configs
CONNECT_OFFSET_STORAGE_TOPIC: _connect-offsets
CONNECT_STATUS_STORAGE_TOPIC: _connect-status
CONNECT_CONFIG_STORAGE_REPLICATION_FACTOR: 1
CONNECT_OFFSET_STORAGE_REPLICATION_FACTOR: 1
CONNECT_STATUS_STORAGE_REPLICATION_FACTOR: 1
CONNECT_KEY_CONVERTER: org.apache.kafka.connect.json.JsonConverter
CONNECT_VALUE_CONVERTER: org.apache.kafka.connect.json.JsonConverter
CONNECT_KEY_CONVERTER_SCHEMAS_ENABLE: "true"
CONNECT_VALUE_CONVERTER_SCHEMAS_ENABLE: "true"
CONNECT_PLUGIN_PATH: /usr/share/java,/usr/share/confluent-hub-components
```

**Diferença deliberada em relação à referência**: lá o key converter era `StringConverter`. Aqui
precisa ser `JsonConverter` com schema, porque o sink vai usar `pk.mode=record_key` para fazer
upsert e delete — e para isso ele precisa ler a chave estruturada (`{"id": 1}`), não uma string
opaca.

- Comando de bootstrap instalando os plugins:

```yaml
command:
  - bash
  - -c
  - |
    echo "Instalando conectores..."
    confluent-hub install --no-prompt debezium/debezium-connector-postgresql:2.5.4
    confluent-hub install --no-prompt confluentinc/kafka-connect-jdbc:10.7.6
    echo "Subindo o worker do Kafka Connect"
    /etc/confluent/docker/run
```

Notas:
- Versões fixadas em vez de `latest`, para o ambiente ser reproduzível.
- O conector é o **postgresql**, não o mysql da referência.
- O driver JDBC do Postgres já vem embutido no `kafka-connect-jdbc`; não precisa baixar `.jar` avulso.
- Diferente da referência, o `run` fica em foreground (sem `&` + `sleep infinity`): assim o
  container morre se o worker morrer, o que é o comportamento correto.

- Healthcheck: `curl -f http://localhost:8083/connectors` (dar `start_period` generoso, ~90s,
  porque o `confluent-hub install` leva tempo no primeiro boot).

### Rede e volumes

Uma rede bridge `cdc-net` compartilhada por todos os serviços, e volumes nomeados
`posts-data` e `comments-data`.

## Critérios de aceite

1. `docker compose up -d` sobe os quatro containers sem erro.
2. `docker compose ps` mostra os dois Postgres como `healthy`.
3. `psql` no banco de comentários confirma a configuração de WAL:
   ```bash
   docker compose exec postgres-comments psql -U cdc -d comments_db -c "SHOW wal_level;"
   ```
   Deve retornar `logical`.
4. Kafka Connect responde e lista os plugins instalados:
   ```bash
   curl -s localhost:8083/connector-plugins | grep -E "PostgresConnector|JdbcSinkConnector"
   ```
   Deve encontrar as duas classes.
5. `curl -s localhost:8083/connectors` retorna `[]` (nenhum conector ainda — correto nesta fase).
6. `docker compose down && docker compose up -d` funciona de forma repetível.

## Fora do escopo desta fase

- Registrar conectores (fase 4).
- Criar tabelas (fases 2 e 3, via migrations do TypeORM).
- Qualquer código Node.
