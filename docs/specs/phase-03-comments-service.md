# Fase 3 — comments-service

## Objetivo

Criar o microsserviço de comentários em Express + TypeScript, mesma Clean Architecture, persistindo
em `comments_db`. Este é o **banco de origem do CDC**: o formato da tabela `comments` aqui define o
schema dos eventos publicados no Kafka.

## Entregáveis

```
comments-service/
  package.json
  tsconfig.json
  .env.example
  .env                    # não versionado
  src/
    domain/entities/
      comment.ts
    usecases/
      ports/
        IComment-repository.ts
      comment/
        in-memory/
          in-memory-comment-repository.ts
        usecases/
          create-comment/
            create-comment.ts
            create-comment.spec.ts
            dto/ICreate-comment-dto.ts
          list-comments/
            list-comments.ts
            list-comments.spec.ts
            dto/IList-comments-dto.ts
    adapters/
      errors/
        app-error.ts
      presentation/controllers/comment/
        create-comment-controller.ts
        list-comments-controller.ts
    external/repositories/comment/
      typeOrm-comment-repository.ts
    infra/db/
      data-source.ts
      entities/comment/
        comment-entity-db.ts
      migrations/
        <timestamp>-create-comments.ts
    main/
      config/env.ts
      factories/
        create-comment-factory.ts
        list-comments-factory.ts
      middleware/
        error-handler.ts
        request-logger.ts
      routes/
        comment-routes.ts
        index.ts
      server.ts
```

Mesmas dependências e scripts da fase 2.

## Camada a camada

### `domain/entities/comment.ts`

```ts
export class Comment {
  constructor(
    public readonly text: string,
    public readonly postId: number,
    public readonly id?: number
  ) {}
}
```

Regras de negócio validadas na construção:
- `text` não vazio, máximo 2000 caracteres;
- `postId` inteiro positivo.

**Decisão explícita**: o serviço **não** valida se o post existe. Validar exigiria chamada HTTP ao
`posts-service` ou replicação inversa — ambos fora do escopo (ver PRD, seção 6). O `postId` é
tratado como referência lógica, sem integridade referencial cruzando o limite do serviço. Este é
um trade-off real de microsserviços, e faz parte do que o estudo demonstra.

### `usecases/ports/IComment-repository.ts`

```ts
export interface ICommentRepository {
  create(comment: Comment): Promise<Comment>;
  findAll(): Promise<Comment[]>;
}
```

### Casos de uso

**`create-comment`** — recebe `ICreateCommentDto { text: string; postId: number }`, instancia
`Comment`, persiste, devolve.

**`list-comments`** — devolve todos os comentários.

Specs com fake in-memory:
- cria comentário válido e devolve id;
- rejeita `text` vazio;
- rejeita `text` acima do limite;
- rejeita `postId` zero, negativo ou não inteiro;
- lista devolve o que foi criado.

### `infra/db/entities/comment/comment-entity-db.ts`

Esta entidade é a mais sensível do projeto: as colunas aqui viram os campos do evento Kafka e
precisam bater com a tabela réplica criada na fase 2.

```ts
@Entity({ name: "comments" })
export class CommentEntityDb {
  @PrimaryGeneratedColumn({ type: "bigint" }) id: number;
  @Column({ name: "text", type: "text" }) text: string;
  @Column({ name: "post_id", type: "bigint" }) postId: number;
}
```

Contrato de schema entre origem e réplica:

| Coluna | Tipo em `comments_db` | Tipo em `posts_db` | Observação |
|---|---|---|---|
| `id` | `bigserial` PK | `bigint` PK | Gerado só na origem |
| `text` | `text NOT NULL` | `text` | — |
| `post_id` | `bigint NOT NULL` | `bigint` | Sem FK dos dois lados |

Qualquer mudança de nome ou tipo aqui exige mudança na migration da réplica, senão o sink falha.
Registrar esse acoplamento como comentário no topo do arquivo.

### Migration `create-comments`

Cria `comments (id bigserial PK, text text NOT NULL, post_id bigint NOT NULL)` e um índice em
`post_id`.

Não é necessário `REPLICA IDENTITY FULL`: o sink usa `pk.mode=record_key`, e a identidade default
(`DEFAULT`, que usa a PK) já entrega o `id` nos eventos de UPDATE e DELETE. Adicionar
`REPLICA IDENTITY FULL` só seria preciso se quiséssemos os valores antigos das colunas não-chave
no campo `before` do evento.

### `main/`

Igual à fase 2, com:
- `PORT` default **3001**;
- `DB_PORT` **5433** e `DB_NAME=comments_db`;
- morgan e error handler idênticos.

## Contratos HTTP

**`POST /comments`**

```
Request:  { "text": "Excelente vídeo!", "postId": 1 }
201:      { "id": 1, "text": "Excelente vídeo!", "postId": 1 }
400:      { "error": "text é obrigatório" }
```

**`GET /comments`**

```
200: [ { "id": 1, "text": "Excelente vídeo!", "postId": 1 } ]
```

Nota de estilo: o JSON da API usa `postId` (camelCase, convenção HTTP), enquanto a coluna é
`post_id` (snake_case, exigido pelo contrato com o sink). A tradução acontece no repositório
concreto.

## Critérios de aceite

1. `npm run migration:run` cria a tabela `comments` em `comments_db`.
2. `npm run dev` sobe na porta 3001.
3. `POST /comments` com `{ "text": "Excelente vídeo!", "postId": 1 }` devolve `201`.
4. `GET /comments` lista o comentário.
5. Payload inválido devolve `400`.
6. Confirmação do schema no banco:
   ```bash
   docker compose exec postgres-comments psql -U cdc -d comments_db -c "\d comments"
   ```
   Deve mostrar exatamente `id`, `text`, `post_id`.
7. Requisições logadas no terminal.
8. `npm test` passa.
9. Mesma verificação de regra de dependência da fase 2, apontando para `comments-service/src`.

## Fora do escopo desta fase

- Publicar qualquer evento a partir do código. O serviço não conhece Kafka — esse é justamente o
  ponto do CDC.
- Conectores (fase 4).
