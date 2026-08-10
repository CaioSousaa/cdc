---
name: engineer
description: Orienta a definição e organização da arquitetura de pastas de um back-end seguindo Clean Architecture. Use sempre que o usuário pedir para estruturar, organizar ou definir a arquitetura de pastas de um projeto back-end, iniciar um novo projeto back-end do zero, decidir onde colocar um novo arquivo/caso de uso/entidade/repositório, aplicar Clean Architecture, ou revisar se a estrutura atual do projeto respeita a regra de dependência — mesmo que a frase não seja exatamente essa (ex: "como organizo essa pasta de usecases", "cria a estrutura desse novo serviço", "isso deveria ficar em domain ou usecases?").
---

# Arquitetura de Pastas Back-end (Clean Architecture)

## Princípios (não negociáveis)

- O domínio nunca depende de detalhes externos (framework, banco, HTTP).
- Sistema deve ser testável, independente de UI/banco, e desacoplado de agentes externos.
- **Regra de dependência**: código sempre aponta para dentro (para o domínio). O fluxo de execução vai de fora para dentro (API → Application → Domain), mas nenhuma camada interna importa de uma camada mais externa.
- DDD define **o quê** modelar (o negócio); Clean Architecture define **como** organizar (a estrutura que protege esse negócio).

## As camadas e suas pastas

```
src/
  domain/
    entities/                  # entidades e regras de negócio puras. Não depende de nada.

  usecases/
    ports/                     # interfaces (contratos) que o usecase precisa. Ex: IUser-repository.ts
    <feature>/
      in-memory/                # implementação fake dos ports, usada só em teste
      usecases/<usecase>/
        <usecase>.ts             # orquestra o caso de uso
        <usecase>.spec.ts        # teste do caso de uso, usando o fake in-memory
        dto/                      # I<Nome>-dto.ts — formato de entrada/saída do usecase
        functions/                # funções auxiliares puras usadas só por esse usecase

  adapters/
    errors/                    # erros customizados da aplicação (app-error.ts)
    presentation/
      controllers/<feature>/    # controllers HTTP: recebem request, chamam usecase, devolvem response

  external/
    repositories/<feature>/     # implementação concreta dos ports (ex: typeOrm-user-repository.ts)
    <servico-externo>/           # implementação concreta de serviços externos (email, pagamento, etc.)

  infra/
    db/
      entities/<feature>/        # entidades/schema do ORM (mapeamento de tabela)
      migrations/                 # migrations do banco

  main/
    config/                     # configuração de app, env, registro de dependências
    factories/                  # composition root: monta usecase + repo + controller
    middleware/                 # middlewares (autenticação, tratamento de erro, etc.)
    routes/                     # define rotas HTTP e liga ao controller via factory
    server.ts                   # entrypoint
```

### Responsabilidade de cada camada

| Camada | Depende de | Responsabilidade |
|---|---|---|
| `domain` | nada | Entidades e regras de negócio puras |
| `usecases` | `domain` | Orquestra regras de negócio; define `ports` (interfaces) para o que precisa de fora, sem saber a implementação |
| `adapters` | `usecases` | Traduz protocolo externo (HTTP) para chamada de usecase e vice-versa |
| `external` | `usecases` (implementa os `ports`) | Implementação concreta de repositórios e serviços externos |
| `infra` | nada de dentro; é implementação técnica usada por `external`/`main` | Detalhes de persistência: schema do ORM, migrations |
| `main` | todas as outras | Composition root — único lugar que instancia e liga tudo (DI manual via factories), define rotas e sobe o servidor |

## Convenção de nomes

- Port (interface): prefixo `I`, ex. `IUser-repository.ts`, dentro de `usecases/ports/`.
- DTO: prefixo `I`, sufixo `-dto`, dentro de `dto/` do próprio usecase.
- Implementação concreta de repositório: `<orm>-<feature>-repository.ts`, ex. `typeOrm-user-repository.ts`.
- Entidade de banco (schema ORM): `<feature>-entity-db.ts`, separada da entidade de domínio.
- Teste do usecase: `<usecase>.spec.ts`, colocado junto do próprio usecase (não em pasta `__tests__` separada).
- Fake para teste: `in-memory-<feature>-repository.ts`, implementa o mesmo port usado em produção.
- Factory: `<usecase>-factory.ts` em `main/factories/`, monta a cadeia completa (repo → usecase → controller).

## Como aplicar

1. **Identifique o contexto**: projeto novo ou existente? Se existente, verifique se já há um padrão de pastas — **siga o padrão já estabelecido no projeto antes de impor esta estrutura**. Só aplique esta estrutura do zero em projeto novo ou quando o usuário pedir explicitamente para reestruturar.
2. **Não crie pastas vazias por precaução.** Crie cada pasta só quando houver um arquivo real para colocar nela.
3. **Ao adicionar uma nova funcionalidade**, siga a ordem de dentro para fora:
   - Entidade de domínio (se for conceito novo de negócio) → `domain/entities/`
   - Port da interface necessária (se ainda não existir) → `usecases/ports/`
   - DTO de entrada/saída → `usecases/<feature>/usecases/<usecase>/dto/`
   - Usecase + teste (com fake in-memory) → `usecases/<feature>/usecases/<usecase>/`
   - Controller → `adapters/presentation/controllers/<feature>/`
   - Implementação concreta do repositório/serviço → `external/repositories/<feature>/` ou `external/<servico>/`
   - Entidade de banco / migration, se envolver persistência nova → `infra/db/`
   - Factory ligando tudo → `main/factories/`
   - Rota → `main/routes/`
4. **Antes de importar algo, valide a regra de dependência**: `domain` nunca importa de fora; `usecases` nunca importa de `adapters`, `external`, `infra` ou `main`; apenas `main` pode conhecer todas as camadas.
5. **Adapte a stack, mantenha o conceito.** A estrutura acima é o exemplo canônico (Node/TypeScript/TypeORM/Express). Em outra linguagem/framework, adapte nomes de pasta e convenções de arquivo, mas preserve as 6 camadas e a regra de dependência.
6. **Em caso de dúvida** se algo é regra de negócio (`domain`) ou orquestração (`usecases`), ou se a stack do projeto diverge muito do exemplo (não é HTTP/REST, não usa ORM, etc.), pergunte ao usuário antes de decidir a pasta.
