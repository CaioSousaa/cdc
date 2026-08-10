# Fase 2 — posts-service

## Objetivo

Criar o microsserviço de posts em Express + TypeScript seguindo a Clean Architecture da skill
`engineer`, com persistência TypeORM em `posts_db`, expondo `POST /posts` e `GET /posts`.

O endpoint `GET /posts/:id` (que depende dos comentários replicados) fica para a fase 5, mas a
tabela réplica `comments` **é criada nesta fase**, porque o conector sink da fase 4 depende dela.

## Entregáveis

```
posts-service/
  package.json
  tsconfig.json
  .env.example
  .env                    # não versionado
  src/
    domain/entities/
      post.ts
    usecases/
      ports/
        IPost-repository.ts
      post/
        in-memory/
          in-memory-post-repository.ts
        usecases/
          create-post/
            create-post.ts
            create-post.spec.ts
            dto/ICreate-post-dto.ts
          list-posts/
            list-posts.ts
            list-posts.spec.ts
            dto/IList-posts-dto.ts
    adapters/
      errors/
        app-error.ts
      presentation/controllers/post/
        create-post-controller.ts
        list-posts-controller.ts
    external/repositories/post/
      typeOrm-post-repository.ts
    infra/db/
      data-source.ts
      entities/post/
        post-entity-db.ts
        comment-entity-db.ts        # réplica, read-only
      migrations/
        <timestamp>-create-posts.ts
        <timestamp>-create-comments-replica.ts
    main/
      config/
        env.ts
      factories/
        create-post-factory.ts
        list-posts-factory.ts
      middleware/
        error-handler.ts
        request-logger.ts
      routes/
        post-routes.ts
        index.ts
      server.ts
```

## Dependências

Produção: `express`, `morgan`, `typeorm`, `pg`, `reflect-metadata`, `dotenv`, `zod`.
Dev: `typescript`, `tsx`, `vitest`, `@types/express`, `@types/morgan`, `@types/node`.

Scripts no `package.json`:

```json
{
  "dev": "tsx watch src/main/server.ts",
  "build": "tsc",
  "start": "node dist/main/server.js",
  "test": "vitest run",
  "migration:run": "typeorm-ts-node-commonjs migration:run -d src/infra/db/data-source.ts",
  "migration:revert": "typeorm-ts-node-commonjs migration:revert -d src/infra/db/data-source.ts"
}
```

`tsconfig.json` precisa de `experimentalDecorators: true`, `emitDecoratorMetadata: true` e
`strict: true`.

## Camada a camada

### `domain/entities/post.ts`

Entidade de negócio pura. Sem decorators de ORM, sem import de `typeorm`.

```ts
export class Post {
  constructor(
    public readonly content: string,
    public readonly id?: number,
    public readonly comments: PostComment[] = []
  ) {}
}

export class PostComment {
  constructor(
    public readonly id: number,
    public readonly text: string,
    public readonly postId: number
  ) {}
}
```

Regra de negócio a validar aqui: `content` não pode ser vazio nem exceder 5000 caracteres.
Se violado, lançar erro de domínio.

`PostComment` mora no domínio de posts porque, do ponto de vista deste serviço, um comentário é
um dado que ele **lê** — a fonte da verdade é outro serviço, mas o conceito existe no seu modelo.

### `usecases/ports/IPost-repository.ts`

```ts
export interface IPostRepository {
  create(post: Post): Promise<Post>;
  findAll(): Promise<Post[]>;
  findById(id: number): Promise<Post | null>;   // usado na fase 5
}
```

O port é definido pelo usecase e implementado por fora. Não importa nada de `typeorm`.

### Casos de uso

**`create-post`** — recebe `ICreatePostDto { content: string }`, instancia `Post` (que valida),
persiste pelo port, devolve o post criado.

**`list-posts`** — sem entrada, devolve `Post[]` pelo port.

Cada usecase tem seu `.spec.ts` ao lado, usando `in-memory-post-repository.ts`. Casos de teste
mínimos:
- cria post com conteúdo válido e devolve id preenchido;
- rejeita conteúdo vazio;
- rejeita conteúdo acima do limite;
- lista posts retornando o que foi criado;
- lista vazia quando não há posts.

### `adapters/`

`app-error.ts`: classe `AppError` com `message` e `statusCode` (default 400).

Controllers recebem o request Express, validam o corpo com `zod`, chamam o usecase e devolvem a
resposta. Não conhecem TypeORM.

- `create-post-controller.ts`: valida `{ content: string }`, chama o usecase, responde `201`.
- `list-posts-controller.ts`: chama o usecase, responde `200`.

### `external/repositories/post/typeOrm-post-repository.ts`

Implementa `IPostRepository` usando o `Repository<PostEntityDb>` do TypeORM. Responsável por
traduzir entidade de banco ↔ entidade de domínio, nos dois sentidos. É o único lugar do serviço
que conhece as duas representações.

### `infra/db/`

**`data-source.ts`** — `DataSource` do TypeORM apontando para `posts_db`, com
`synchronize: false` e `migrations` registradas.

> `synchronize: false` é obrigatório. Com `true`, o TypeORM poderia alterar ou dropar a tabela
> `comments`, que pertence ao conector sink.

**`post-entity-db.ts`**

```ts
@Entity({ name: "posts" })
export class PostEntityDb {
  @PrimaryGeneratedColumn({ type: "bigint" }) id: number;
  @Column({ name: "content", type: "text" }) content: string;
  @OneToMany(() => CommentEntityDb, (c) => c.post) comments: CommentEntityDb[];
}
```

**`comment-entity-db.ts`** — mapeia a tabela réplica. Nomes de coluna em `snake_case` explícito,
porque precisam bater exatamente com as colunas de `comments_db.comments` que o Debezium emite.

```ts
@Entity({ name: "comments" })
export class CommentEntityDb {
  @PrimaryColumn({ type: "bigint" }) id: number;          // sem generated: o id vem da origem
  @Column({ name: "text", type: "text" }) text: string;
  @Column({ name: "post_id", type: "bigint" }) postId: number;
  @ManyToOne(() => PostEntityDb, (p) => p.comments)
  @JoinColumn({ name: "post_id" })
  post: PostEntityDb;
}
```

Detalhe crítico: `id` **não** é `@PrimaryGeneratedColumn`. O valor é gerado no banco de origem e
chega pronto pelo sink. Se fosse `GeneratedColumn`, a migration criaria uma sequence e o upsert do
sink brigaria com ela.

**Migrations**

1. `create-posts`: cria `posts (id bigserial PK, content text NOT NULL)`.
2. `create-comments-replica`: cria `comments (id bigint PK, text text, post_id bigint)`.
   - **Sem** foreign key para `posts`. O sink pode entregar um comentário de um post que ainda não
     existe (ou que foi apagado localmente), e uma FK faria o conector entrar em estado `FAILED`.
     Registrar isso como comentário no arquivo da migration.
   - Índice em `post_id`, que é como o `GET /posts/:id` vai filtrar.

### `main/`

**`config/env.ts`** — lê e valida as variáveis com `zod`, falhando no boot se faltar alguma:
`PORT` (default 3000), `DB_HOST`, `DB_PORT` (5432), `DB_USER`, `DB_PASSWORD`, `DB_NAME` (posts_db).

**`middleware/request-logger.ts`** — `morgan("dev")` (requisito de log no terminal). Formato:

```
POST /posts 201 12.431 ms - 45
```

**`middleware/error-handler.ts`** — middleware de erro (4 argumentos). `AppError` vira o
`statusCode` declarado; qualquer outro erro vira `500` com corpo genérico e stack logado no
terminal.

**`factories/`** — composition root: cada factory monta repositório concreto → usecase →
controller e devolve o handler pronto.

**`routes/post-routes.ts`** — `POST /posts` e `GET /posts` ligados às factories.

**`server.ts`** — ordem: `reflect-metadata` → carregar env → `dataSource.initialize()` →
`express.json()` → `request-logger` → rotas → `error-handler` → `listen`. Logar no boot a porta e
o banco conectado.

## Contratos HTTP

**`POST /posts`**

```
Request:  { "content": "Vídeo novo no canal" }
201:      { "id": 1, "content": "Vídeo novo no canal" }
400:      { "error": "content é obrigatório" }
```

**`GET /posts`**

```
200: [ { "id": 1, "content": "Vídeo novo no canal" } ]
```

Nesta fase `GET /posts` **não** devolve comentários — a réplica ainda não é alimentada.

## Critérios de aceite

1. `npm run migration:run` cria as tabelas `posts` e `comments` em `posts_db`.
2. `npm run dev` sobe na porta 3000 e loga a conexão com o banco.
3. `curl -X POST localhost:3000/posts -H 'Content-Type: application/json' -d '{"content":"post 1"}'`
   devolve `201` com o id.
4. `curl localhost:3000/posts` lista o post criado.
5. `curl -X POST localhost:3000/posts -H 'Content-Type: application/json' -d '{"content":""}'`
   devolve `400`.
6. Cada requisição aparece no terminal via morgan.
7. `npm test` passa; os specs de usecase não tocam o Postgres.
8. Verificação da regra de dependência:
   ```bash
   grep -rE "from ['\"].*(adapters|external|infra|main)" posts-service/src/domain posts-service/src/usecases
   ```
   Não pode ter nenhum resultado.

## Fora do escopo desta fase

- `GET /posts/:id` com comentários (fase 5).
- Conectores Kafka (fase 4).
- Qualquer escrita na tabela `comments`.
