# Fase 6 — Observabilidade, README e validação end-to-end

## Objetivo

Fechar o projeto como material de estudo reproduzível: logs úteis no terminal, documentação de
execução, roteiro end-to-end que exercita os cenários interessantes do CDC (insert, update, delete,
serviço fora do ar, snapshot inicial) e limpeza correta do ambiente.

## Entregáveis

```
README.md                        # raiz
scripts/e2e.sh                   # roteiro executável de validação
docs/troubleshooting.md          # consolidação dos erros comuns
```

Ajustes de log nos dois serviços.

## 1. Logs de requisição

Requisito explícito: requisições visíveis no terminal.

- `morgan("dev")` já entra nas fases 2 e 3. Nesta fase, revisar o resultado:

```
POST /posts 201 12.431 ms - 45
GET /posts/1 200 4.902 ms - 187
POST /comments 400 1.203 ms - 34
```

- Adicionar log de boot em cada serviço, uma linha por informação:

```
[posts-service] conectado em postgres://cdc@localhost:5432/posts_db
[posts-service] escutando em http://localhost:3000
```

- No error handler, logar erro não tratado com stack completo no terminal, mas **não** vazar stack
  na resposta HTTP.

Não introduzir logger estruturado (pino/winston): para um estudo local, morgan no terminal atende
e mantém o foco no CDC.

## 2. `README.md` na raiz

Seções, nesta ordem:

1. **O que é** — uma frase sobre CDC e o problema resolvido; link para
   [docs/system-design.png](system-design.png) e [docs/PRD.md](PRD.md).
2. **Arquitetura** — o diagrama ASCII do PRD e a tabela de propriedade das tabelas.
3. **Pré-requisitos** — Docker Compose v2, Node 20+, `curl`, `jq`.
4. **Como executar**, na ordem exata:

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

5. **Endpoints** — tabela com método, rota, serviço, exemplo de `curl` e resposta.
6. **Como o CDC funciona aqui** — os 6 passos do fluxo (PRD, seção 3) em texto curto.
7. **Verificando a replicação** — comandos de `psql`, listagem de tópicos, console consumer.
8. **Limpando o ambiente** — com o aviso do slot de replicação:

```bash
./scripts/reset-cdc.sh        # remove conectores + slot + dados da réplica
docker compose down -v        # remove containers e volumes
```

> Aviso a destacar no README: um slot de replicação abandonado faz o Postgres reter WAL até
> encher o disco. Sempre rodar `reset-cdc.sh` antes de abandonar o ambiente, ou usar
> `docker compose down -v`, que descarta o volume junto com o slot.

9. **Troubleshooting** — link para `docs/troubleshooting.md`.
10. **Limitações conhecidas** — lista honesta:
    - consistência eventual: um comentário recém-criado pode não aparecer imediatamente em
      `GET /posts/:id`;
    - `postId` não é validado contra a existência do post;
    - `posts_db.comments` não tem FK, por decisão (evita falha do sink);
    - sem Schema Registry: mudança de schema na origem exige revisar a réplica manualmente;
    - single-node em tudo: Kafka, Connect e bancos, sem HA.

## 3. `scripts/e2e.sh`

Roteiro executável, com `set -euo pipefail`, que imprime cada passo e falha alto no primeiro erro.
Cenários, em ordem:

**Cenário 1 — insert propaga**
1. `POST /posts` → captura o `id`.
2. `POST /comments` duas vezes com esse `postId`.
3. Polling em `GET /posts/:id` até `comments.length == 2`, timeout de 30s.
4. Imprime a latência observada de replicação.

**Cenário 2 — update propaga**
1. `UPDATE comments SET text='texto editado' WHERE id=<id>` direto em `comments_db` via `psql`
   (o serviço não tem endpoint de update — e isso demonstra que o CDC captura a mudança do banco,
   não uma chamada de API).
2. Polling em `GET /posts/:id` até o texto refletir.

**Cenário 3 — delete propaga**
1. `DELETE FROM comments WHERE id=<id>` na origem.
2. Polling até o comentário sumir de `GET /posts/:id`.
3. Confirma via `psql` que a linha sumiu de `posts_db.comments`.

**Cenário 4 — desacoplamento**
1. Instrui a derrubar o `comments-service` (ou detecta que a porta 3001 está fechada).
2. `GET /posts/:id` ainda responde `200` com os comentários.

**Cenário 5 — snapshot inicial**
1. `./scripts/reset-cdc.sh`.
2. Confirma `posts_db.comments` vazia.
3. `./scripts/register-connectors.sh`.
4. Polling até a réplica reconter todas as linhas de `comments_db.comments`.
5. Demonstra que a réplica é **reconstruível** a partir da origem — propriedade central do CDC.

Ao final, resumo com PASS/FAIL por cenário e código de saída agregado.

## 4. `docs/troubleshooting.md`

Consolidar a tabela de diagnóstico da fase 4 e acrescentar:

| Sintoma | Verificação |
|---|---|
| Kafka Connect demora a subir | `confluent-hub install` roda a cada boot; acompanhar `docker compose logs -f kafka-connect` |
| Porta 5432 já em uso no host | Postgres local rodando; parar ou remapear a porta no Compose |
| `npm run migration:run` recusa conexão | Container não está `healthy` ainda; conferir `docker compose ps` |
| Réplica não atualiza mais | Conferir `SELECT * FROM pg_replication_slots;` — `active` deve ser `t` |
| WAL crescendo sem parar | Slot inativo retendo WAL; rodar `reset-cdc.sh` |

Incluir os comandos de inspeção mais usados:

```bash
# estado dos conectores
curl -s localhost:8083/connectors | jq
curl -s localhost:8083/connectors/comments-source-connector/status | jq

# slot de replicação
docker compose exec postgres-comments psql -U cdc -d comments_db \
  -c "SELECT slot_name, active, restart_lsn FROM pg_replication_slots;"

# tópicos e mensagens
docker compose exec kafka kafka-topics.sh --bootstrap-server kafka:9092 --list
docker compose exec kafka kafka-console-consumer.sh --bootstrap-server kafka:9092 \
  --topic comments.public.comments --from-beginning
```

## Critérios de aceite

1. `./scripts/e2e.sh` passa nos cinco cenários em um ambiente recém-subido.
2. Um leitor que nunca viu o projeto consegue executá-lo seguindo só o README.
3. Requisições dos dois serviços aparecem no terminal com método, rota, status e tempo.
4. Erro não tratado loga stack no terminal e devolve `500` genérico ao cliente.
5. `docker compose down -v` seguido de todo o setup do zero reproduz o ambiente funcionando.
6. `npm test` passa nos dois serviços.
7. Todos os dez critérios de aceite do projeto (PRD, seção 9) verificados e marcados.
