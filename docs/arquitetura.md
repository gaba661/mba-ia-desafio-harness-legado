# Arquitetura do Balcão

## Camadas da API (`api/src/`)

```
main.ts ──► container.ts ──► services/ ──► repositories/ ──► Postgres (Prisma)
   │                            ▲   │
   └──► http/ (Express) ────────┘   └──► integrations/ (IA fake ou OpenAI, por injeção)
jobs/triage-worker.ts ──► repositories/ + integrations/      (processo separado da API)
```

| Pasta | Papel | Pode importar | Não pode importar |
|---|---|---|---|
| `config/` | Único lugar que lê `process.env` (um módulo por assunto) | `zod` | o resto da API |
| `domain/` | Tipos, `DomainError`, funções puras | nada da API | — |
| `http/` | App Express, rotas, middlewares, tradução de erro | `services/`, `domain/`, `config/` | `@prisma/client`, `repositories/` (G4) |
| `services/` | Regras de negócio | `domain/`, `repositories/` (interfaces), outros serviços | `express`, `multer`, `http/` (G6) |
| `repositories/` | Acesso a dados | `@prisma/client`, `domain/`, `config/env.ts` | — |
| `integrations/` | Cliente de IA, real e fake | `openai`, `domain/`, `config/ai.ts` | — |
| `jobs/` | Worker de triagem | `repositories/`, `integrations/`, `config/` | `@prisma/client` direto (G12) |
| `container.ts` | Raiz de composição: monta repositórios e serviços | tudo acima | — |

- `@prisma/client` só em `repositories/` (G12); `openai` só em `integrations/` (G7).
- Os serviços recebem dependências e configuração pelo construtor (ex.: `AttachmentService` recebe a pasta de anexos). Por isso os testes unitários rodam sem `.env` e sem banco.

## Erros

- Serviço lança `DomainError(code, message)` (`api/src/domain/errors.ts`).
- `api/src/http/errors.ts` traduz o código: `validation_error` 422, `forbidden` 403, `not_found` 404, `invalid_transition` 409, `file_too_large` 413, `unsupported_type` 415.
- Erros que só existem na borda (401 de token, 409 `email_taken`, 401 `invalid_credentials`) continuam como `HttpError`, lançados nas rotas.
- Corpo de erro: sempre `{ "error": "<código>", "message": "<texto>" }`.

## Usuário autenticado

- `requireAuth` valida o JWT e grava o usuário em `res.locals.user`; a rota lê com `currentUser(res)` (`api/src/http/middlewares/auth.ts`) e passa para o serviço.

## Front (`web/src/`)

- `config/env.ts`: único lugar que lê `import.meta.env` (G5). `VITE_API_URL` vem do `web/.env` gerado pela subida.
- `domain/ticket.ts`: cópia deliberada dos tipos de domínio; o front não importa nada de `api/` (G8).
- `api/`: chamadas HTTP; `pages/` e `components/`: telas.

## Como criar...

- **Rota nova**: fábrica em `api/src/http/routes/<recurso>.ts` que recebe os serviços (`export default function xRoutes(service: XService)`), registrada em `api/src/http/app.ts` (`AppServices` + `app.use`).
- **Serviço novo**: classe em `api/src/services/`, dependências no construtor, erros com `DomainError`, teste ao lado (`*.test.ts`) com repositório fake que implementa a interface.
- **Repositório novo**: interface + classe Prisma em `api/src/repositories/`, instância exportada; o serviço depende da interface. Ligue tudo em `api/src/container.ts`.
- **Variável de ambiente nova**: leia num módulo de `api/src/config/` (ou `web/src/config/`) e, se for desta cópia (porta, caminho, URL), gere em `scripts/subir.mjs`.
