# PRD — Estudo de CDC em arquitetura event-driven com microsserviços

## 1. Contexto e objetivo

Este projeto é um estudo prático de **Change Data Capture (CDC)** aplicado a uma arquitetura
event-driven de microsserviços. O objetivo é demonstrar como dois microsserviços com bancos de
dados independentes podem compartilhar dados **sem chamadas HTTP síncronas entre eles**, usando
apenas replicação de mudanças via log de transações do banco de origem.

O caso de negócio escolhido é simples de propósito, para que o foco fique na infraestrutura de
dados: um blog com **posts** e **comentários**, cada um pertencendo a um microsserviço distinto.

O desenho de referência está em [system-design.png](system-design.png).

Referência conceitual: [giuliana-bezerra/spring-boot-cdc](https://github.com/giuliana-bezerra/spring-boot-cdc).
Aquele projeto usa Spring Boot + MySQL como origem e Postgres como destino. Aqui a stack é
**Node.js + TypeScript + Express** e **Postgres em ambos os lados**, o que troca o conector de
origem de Debezium MySQL para **Debezium Postgres** (decodificação lógica via `pgoutput`).

### O problema que o CDC resolve aqui

O endpoint `GET /posts/:id` precisa devolver o post **com seus comentários**. As alternativas
tradicionais têm custos claros:

| Alternativa | Problema |
|---|---|
| `posts-service` chama `comments-service` via HTTP | Acoplamento temporal: se comments cair, GET de post cai. Latência somada. |
| Banco compartilhado entre os dois serviços | Quebra o isolamento de dados; deixa de ser microsserviço de fato. |
| `comments-service` publica evento na aplicação (dual write) | Dual write: gravar no banco e publicar no Kafka não é atômico. Evento pode ser perdido ou duplicado sem a transação. |
| **CDC (escolhido)** | A fonte da verdade é o WAL do Postgres. Se a transação comitou, o evento existe. Sem código de publicação no serviço. |

## 2. Escopo

### Dentro do escopo

- Dois microsserviços Express independentes, cada um em sua pasta na raiz do projeto.
- Dois bancos Postgres independentes, um por serviço.
- Kafka + Kafka Connect subindo via `docker-compose.yml` na raiz.
- Conector **source** Debezium Postgres lendo a tabela `comments` do banco de comentários.
- Conector **sink** JDBC gravando na tabela réplica `comments` do banco de posts.
- Endpoints: `POST /posts`, `GET /posts`, `GET /posts/:id`, `POST /comments`, `GET /comments`.
- Logs de requisição HTTP no terminal de cada serviço.
- Testes unitários dos casos de uso com fakes in-memory.
- README com o passo a passo de execução e o roteiro de validação manual do fluxo CDC.

### Fora do escopo

- Front-end web (o "web" do diagrama é o cliente HTTP: curl, HTTPie ou Postman).
- Autenticação, autorização e multi-tenancy.
- Schema Registry / Avro (usaremos JSON com schema embutido).
- Kafka em cluster, alta disponibilidade, tuning de performance.
- Replicação no sentido inverso (posts → banco de comentários). Decisão registrada na seção 6.
- Deploy em nuvem, CI/CD, observabilidade além dos logs de requisição.

## 3. Arquitetura

```
              cliente HTTP (curl / HTTPie / Postman)
                   |                        |
     POST /posts   |                        |  POST /comments
     GET  /posts   |                        |  GET  /comments
     GET  /posts/:id                        |
                   v                        v
         +------------------+      +---------------------+
         |   posts-service  |      |  comments-service   |
         |   Express :3000  |      |   Express :3001     |
         +------------------+      +---------------------+
                   |                        |
                   v                        v
         +------------------+      +---------------------+
         |  postgres-posts  |      | postgres-comments   |
         |  posts_db :5432  |      | comments_db :5433   |
         |  - posts         |      | - comments (origem) |
         |  - comments (RO) |      |   wal_level=logical |
         +------------------+      +---------------------+
                   ^                        |
                   |                        | WAL (decodificação lógica, pgoutput)
                   |                        v
                   |            +-------------------------+
                   |            | Debezium Postgres source|
                   |            +-------------------------+
                   |                        |
                   |                        v
                   |            +-------------------------+
                   |            | Kafka  :9092            |
                   |            | topic:                  |
                   |            | comments.public.comments|
                   |            +-------------------------+
                   |                        |
                   |                        v
                   |            +-------------------------+
                   +------------|   JDBC sink connector   |
                    upsert       +-------------------------+
```

### Fluxo de dados do CDC

1. Cliente faz `POST /comments` com `{ text, postId }`.
2. `comments-service` grava a linha na tabela `comments` de `comments_db` e comita.
3. O Postgres registra a mudança no WAL. O slot de replicação lógica criado pelo Debezium expõe
   essa mudança pelo plugin `pgoutput`.
4. O conector source Debezium lê a mudança, aplica a transformação `ExtractNewRecordState`
   (achatando o envelope `before`/`after` para a linha nova) e publica no tópico
   `comments.public.comments`.
5. O conector sink JDBC consome o tópico e faz **upsert** na tabela `comments` de `posts_db`,
   usando `id` como chave primária.
6. `GET /posts/:id` no `posts-service` lê post e comentários **do seu próprio banco**, com um
   único JOIN local. Nenhuma chamada de rede ao `comments-service`.

### Propriedade das tabelas

| Banco | Tabela | Quem escreve | Quem lê |
|---|---|---|---|
| `comments_db` | `comments` | `comments-service` (fonte da verdade) | `comments-service`, conector source |
| `posts_db` | `posts` | `posts-service` (fonte da verdade) | `posts-service` |
| `posts_db` | `comments` | **apenas o conector sink** | `posts-service` (somente leitura) |

Regra estrutural importante: `posts-service` trata `posts_db.comments` como **read-only**. A tabela
é criada por migration do `posts-service` (o sink precisa que ela exista, ou usaria `auto.create`),
mas nenhum caso de uso do serviço faz INSERT, UPDATE ou DELETE nela.

## 4. Stack

| Camada | Escolha |
|---|---|
| Runtime | Node.js 20+, TypeScript |
| HTTP | Express |
| Log de requisição | `morgan` no terminal |
| ORM | TypeORM (entidades de banco em `infra/db/entities`, migrations em `infra/db/migrations`) |
| Banco | Postgres 15 (dois containers) |
| Broker | Kafka (KRaft, imagem Bitnami, sem ZooKeeper) |
| CDC | Kafka Connect (`cp-kafka-connect-base`) + Debezium Postgres source + Confluent JDBC sink |
| Testes | Vitest, com fakes in-memory implementando os ports |
| Orquestração local | Docker Compose para a infra; serviços Node rodando no host |

## 5. Arquitetura interna de cada serviço

Cada serviço segue a Clean Architecture definida em
[.claude/skills/engineer/SKILL.md](../.claude/skills/engineer/SKILL.md), com as seis camadas e a
regra de dependência apontando sempre para dentro:

```
<servico>/
  src/
    domain/entities/
    usecases/
      ports/
      <feature>/
        in-memory/
        usecases/<usecase>/
          <usecase>.ts
          <usecase>.spec.ts
          dto/
    adapters/
      errors/
      presentation/controllers/<feature>/
    external/repositories/<feature>/
    infra/db/
      entities/<feature>/
      migrations/
    main/
      config/
      factories/
      middleware/
      routes/
      server.ts
```

Nenhuma pasta é criada vazia por precaução — cada uma aparece quando existe um arquivo real
para ela.

## 6. Decisões tomadas

| Decisão | Escolha | Motivo |
|---|---|---|
| Direção da replicação | Somente `comments` → `posts_db` | É o que o caso de uso exige. Bidirecional dobraria conectores e abriria risco de loop de replicação, sem ganho didático proporcional. |
| Banco de origem | Postgres (não MySQL como na referência) | Requisito do estudo. Troca Debezium MySQL por Debezium Postgres com `plugin.name=pgoutput`. |
| Organização do repositório | Serviços independentes, cada um com seu `package.json` e `node_modules` | Isolamento total entre microsserviços, coerente com a proposta arquitetural. |
| Execução dos serviços Node | No host, fora do Compose | Hot reload e debug diretos. O Compose sobe apenas a infra (bancos, Kafka, Connect). |
| ORM | TypeORM | Alinhado à convenção canônica da skill `engineer` (entidade de banco separada da entidade de domínio, repositório concreto por port). |
| Migrations vs `synchronize` | Migrations explícitas | `synchronize: true` poderia alterar ou apagar a tabela réplica `comments` em `posts_db`, que é propriedade do conector sink. |
| Modo de escrita do sink | `insert.mode=upsert` com `pk.mode=record_key` | Faz UPDATE e DELETE na origem se refletirem na réplica, não apenas INSERT. |
| Formato no tópico | JSON com schema embutido (`schemas.enable=true`) | O JDBC sink precisa de schema para montar o DDL/DML. Evita a dependência extra de um Schema Registry. |

## 7. Riscos e pontos de atenção

| Risco | Mitigação |
|---|---|
| `wal_level` padrão do Postgres é `replica`; Debezium exige `logical` | Subir o container de comentários com `-c wal_level=logical` e slots de replicação suficientes. Fase 1. |
| Slot de replicação abandonado retém WAL e enche o disco | Documentar no README como listar (`pg_replication_slots`) e remover o slot ao derrubar o ambiente. |
| Tabela `comments` inexistente em `posts_db` faz o sink falhar | Migration do `posts-service` cria a tabela antes de registrar o conector. Ordem explícita na fase 4. |
| Divergência de nome de coluna entre origem e réplica | Forçar `snake_case` explícito nas entidades TypeORM (`post_id`, não `postId`) nos dois serviços. |
| DELETE na origem não replicar | `ExtractNewRecordState` com tombstones preservados + `delete.enabled=true` no sink. Fase 4. |
| Conectores registrados antes do Kafka Connect estar pronto | Script de bootstrap com espera ativa no `GET /connectors` (HTTP 200) antes do POST. Fase 4. |
| Consistência eventual: comentário criado e ainda não replicado | Comportamento esperado do CDC, não bug. Documentado no README e validado no roteiro e2e da fase 6. |

## 8. Fases de implementação (specs)

Cada fase é entregável e verificável de forma independente. Não avançar sem os critérios de aceite
da fase anterior atendidos.

| Fase | Spec | Entrega |
|---|---|---|
| 1 | [phase-01-infra.md](specs/phase-01-infra.md) | `docker-compose.yml` na raiz: dois Postgres, Kafka, Kafka Connect com os plugins instalados |
| 2 | [phase-02-posts-service.md](specs/phase-02-posts-service.md) | `posts-service` com Clean Architecture, TypeORM, `POST /posts` e `GET /posts` |
| 3 | [phase-03-comments-service.md](specs/phase-03-comments-service.md) | `comments-service` com `POST /comments` e `GET /comments` |
| 4 | [phase-04-cdc-connectors.md](specs/phase-04-cdc-connectors.md) | Conectores source e sink registrados; réplica funcionando |
| 5 | [phase-05-post-with-comments.md](specs/phase-05-post-with-comments.md) | `GET /posts/:id` devolvendo post com comentários replicados |
| 6 | [phase-06-observability-e2e.md](specs/phase-06-observability-e2e.md) | Logs de requisição, README, roteiro e2e e verificação de update/delete |

## 9. Critérios de aceite do projeto

O estudo está concluído quando:

1. `docker compose up -d` sobe bancos, Kafka e Kafka Connect com os dois plugins carregados.
2. Um script registra os dois conectores e ambos ficam em estado `RUNNING`.
3. `POST /posts` cria um post em `posts_db`.
4. `POST /comments` cria um comentário em `comments_db`.
5. Em poucos segundos, o mesmo comentário aparece em `posts_db.comments` **sem** qualquer
   chamada HTTP entre os serviços.
6. `GET /posts/:id` devolve o post com a lista de comentários.
7. UPDATE e DELETE de um comentário na origem se refletem na réplica.
8. Derrubar o `comments-service` não afeta nenhum endpoint do `posts-service`.
9. Cada serviço loga suas requisições HTTP no terminal.
10. `npm test` passa nos dois serviços.
