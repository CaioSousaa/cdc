# Fase 5 — `GET /posts/:id` com comentários replicados

## Objetivo

Fechar o ciclo do estudo: o `posts-service` passa a devolver um post **com seus comentários**,
lendo tudo do próprio banco, sem nenhuma chamada de rede ao `comments-service`. É aqui que o valor
do CDC fica visível na API.

## Pré-requisitos

- Fase 4 concluída: réplica sendo alimentada e verificada.
- Existir pelo menos um post com comentários replicados.

## Entregáveis

Alterações no `posts-service`:

```
src/
  usecases/post/usecases/get-post-with-comments/
    get-post-with-comments.ts
    get-post-with-comments.spec.ts
    dto/IGet-post-with-comments-dto.ts
  adapters/presentation/controllers/post/
    get-post-with-comments-controller.ts
  external/repositories/post/
    typeOrm-post-repository.ts        # implementar findById com os comentários
  main/factories/
    get-post-with-comments-factory.ts
  main/routes/
    post-routes.ts                    # + GET /posts/:id
```

Nenhum arquivo novo no `comments-service`. Nenhuma alteração nos conectores.

## Implementação

### Usecase `get-post-with-comments`

Entrada: `IGetPostWithCommentsDto { id: number }`.
Saída: entidade `Post` com o array `comments` preenchido.

Lógica: chama `postRepository.findById(id)`; se `null`, lança `AppError("post não encontrado", 404)`.

O port `IPostRepository.findById` já foi declarado na fase 2 — nada muda no contrato. O usecase
continua sem saber de onde vêm os comentários (CDC, HTTP ou banco próprio): é exatamente essa
ignorância que a arquitetura protege.

Specs, com o fake in-memory:
- post existente com dois comentários devolve os dois;
- post existente sem comentários devolve `comments: []`;
- post inexistente lança erro `404`.

### Repositório concreto

`findById` faz um único SELECT com JOIN local, aproveitando o relacionamento `@OneToMany` já
mapeado na fase 2:

```ts
const row = await this.repository.findOne({
  where: { id },
  relations: { comments: true },
  order: { comments: { id: "ASC" } },
});
```

O JOIN é possível porque `posts` e `comments` estão **no mesmo banco** — o que só é verdade graças
ao sink. Vale um comentário no código registrando que `comments` é uma tabela réplica read-only.

### Controller e rota

`GET /posts/:id`:
- valida o parâmetro com `zod` (inteiro positivo); inválido → `400`;
- não encontrado → `404`;
- encontrado → `200`.

Registrar `GET /posts/:id` **depois** de `GET /posts` no router, para evitar ambiguidade de match.

### Contrato de resposta

```
GET /posts/1

200:
{
  "id": 1,
  "content": "Vídeo novo no canal",
  "comments": [
    { "id": 1, "text": "Excelente vídeo!", "postId": 1 },
    { "id": 2, "text": "Muito bom",        "postId": 1 }
  ]
}

404: { "error": "post não encontrado" }
400: { "error": "id inválido" }
```

Decisão sobre `GET /posts` (lista): mantém-se **sem** comentários, para não gerar N+1 nem payload
inflado. Comentários só em `GET /posts/:id`. Documentar no README.

> Observação sobre o diagrama: no desenho, `GET /post/{:id}` está no `posts-service`. Na
> referência em Spring, esse endpoint devolvia apenas a lista de comentários. Aqui ele devolve o
> post **completo** com os comentários aninhados, que é a forma mais útil e deixa mais claro o
> ganho do CDC.

## Critérios de aceite

1. Fluxo completo, do zero:
   ```bash
   curl -X POST localhost:3000/posts    -H 'Content-Type: application/json' -d '{"content":"post CDC"}'
   curl -X POST localhost:3001/comments -H 'Content-Type: application/json' -d '{"text":"primeiro","postId":1}'
   curl -X POST localhost:3001/comments -H 'Content-Type: application/json' -d '{"text":"segundo","postId":1}'
   sleep 3
   curl localhost:3000/posts/1
   ```
   Devolve o post com os dois comentários.
2. `GET /posts/999` devolve `404`.
3. `GET /posts/abc` devolve `400`.
4. **Teste de desacoplamento** — o mais importante desta fase:
   ```bash
   # derrubar o comments-service (Ctrl+C no terminal dele)
   curl localhost:3000/posts/1
   ```
   Continua respondendo `200` com os comentários. Prova que não existe chamada síncrona entre os
   serviços.
5. Nenhum import de cliente HTTP (`axios`, `fetch`, `node:http`) apontando para o
   `comments-service` no código do `posts-service`:
   ```bash
   grep -rniE "3001|comments-service|axios" posts-service/src
   ```
   Sem resultados relevantes.
6. `npm test` passa no `posts-service`.

## Fora do escopo desta fase

- Paginação de comentários.
- Cache.
- Ordenação configurável.
