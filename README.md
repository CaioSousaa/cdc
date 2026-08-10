# CDC study — posts & comments

Estudo prático de **Change Data Capture (CDC)**: dois microsserviços com bancos independentes
compartilham dados sem chamada HTTP síncrona entre eles, usando replicação via log de transações
do Postgres (Debezium). Detalhes de contexto e decisões em [docs/PRD.md](docs/PRD.md); desenho de
referência em [docs/system-design.png](docs/system-design.png).

### Propriedade das tabelas

| Banco | Tabela | Quem escreve | Quem lê |
|---|---|---|---|
| `comments_db` | `comments` | `comments-service` (fonte da verdade) | `comments-service`, conector source |
| `posts_db` | `posts` | `posts-service` (fonte da verdade) | `posts-service` |
| `posts_db` | `comments` | **apenas o conector sink** | `posts-service` (somente leitura) |

## Pré-requisitos

- Docker Compose v2
- Node.js 20+
- `curl`
- `jq`

## Como executar

```bash
# 1. infra
docker compose up -d
docker compose ps            # esperar os Postgres healthy

# 2. migrations (criam as tabelas; obrigatório ANTES dos conectores)
cd posts-service    && npm install && npm run migration:run && cd ..
cd comments-service && npm install && npm run migration:run && cd ..

# 3. conectores CDC
./scripts/register-connectors.sh

# 4. serviços (um terminal cada)
cd posts-service    && npm run dev     # :3000
cd comments-service && npm run dev     # :3001
```

## Endpoints

| Método | Rota | Serviço | Exemplo | Resposta |
|---|---|---|---|---|
| POST | `/posts` | posts-service :3000 | `curl -X POST localhost:3000/posts -H 'Content-Type: application/json' -d '{"content":"meu post"}'` | `201 {"id":1,"content":"meu post"}` |
| GET | `/posts` | posts-service :3000 | `curl localhost:3000/posts` | `200 [{"id":1,"content":"meu post"}]` |
| GET | `/posts/:id` | posts-service :3000 | `curl localhost:3000/posts/1` | `200 {"id":1,"content":"meu post","comments":[{"id":1,"text":"...","postId":1}]}` |
| POST | `/comments` | comments-service :3001 | `curl -X POST localhost:3001/comments -H 'Content-Type: application/json' -d '{"text":"comentario","postId":1}'` | `201 {"id":1,"text":"comentario","postId":1}` |
| GET | `/comments` | comments-service :3001 | `curl localhost:3001/comments` | `200 [{"id":1,"text":"comentario","postId":1}]` |

## Como o CDC funciona aqui

1. Cliente faz `POST /comments` com `{ text, postId }`.
2. `comments-service` grava a linha na tabela `comments` de `comments_db` e comita.
3. O Postgres registra a mudança no WAL; o slot de replicação lógica do Debezium expõe essa
   mudança via `pgoutput`.
4. O conector source Debezium lê a mudança, achata o envelope `before`/`after` para a linha nova
   e publica no tópico `comments.public.comments`.
5. O conector sink JDBC consome o tópico e faz **upsert** na tabela `comments` de `posts_db`,
   usando `id` como chave primária.
6. `GET /posts/:id` no `posts-service` lê post e comentários **do seu próprio banco**, com um
   único JOIN local. Nenhuma chamada de rede ao `comments-service`.

## Verificando a replicação

```bash
# comparar origem e réplica
docker compose exec postgres-comments psql -U cdc -d comments_db -c "SELECT * FROM comments;"
docker compose exec postgres-posts    psql -U cdc -d posts_db    -c "SELECT * FROM comments;"

# listar tópicos
docker compose exec kafka kafka-topics.sh --bootstrap-server kafka:9092 --list

# consumir o tópico do zero
docker compose exec kafka kafka-console-consumer.sh --bootstrap-server kafka:9092 \
  --topic comments.public.comments --from-beginning
```

Roteiro completo e automatizado dos cenários (insert, update, delete, serviço fora do ar,
snapshot inicial):

```bash
./scripts/e2e.sh
```

## Limpando o ambiente

```bash
./scripts/reset-cdc.sh        # remove conectores + slot + dados da réplica
docker compose down -v        # remove containers e volumes
```

> **Aviso:** um slot de replicação abandonado faz o Postgres reter WAL até encher o disco. Sempre
> rodar `reset-cdc.sh` antes de abandonar o ambiente, ou usar `docker compose down -v`, que
> descarta o volume junto com o slot.

## Troubleshooting

Erros comuns e como diagnosticar: [docs/troubleshooting.md](docs/troubleshooting.md).

## Limitações conhecidas

- Consistência eventual: um comentário recém-criado pode não aparecer imediatamente em
  `GET /posts/:id`.
- `postId` não é validado contra a existência do post.
- `posts_db.comments` não tem FK, por decisão (evita falha do sink).
- Sem Schema Registry: mudança de schema na origem exige revisar a réplica manualmente.
- Single-node em tudo: Kafka, Connect e bancos, sem HA.
