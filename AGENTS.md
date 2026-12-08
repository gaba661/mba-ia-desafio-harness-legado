# Balcão — guia do agente

Central de chamados: API Express + Prisma (`api/`), worker de triagem (`api/src/jobs/triage-worker.ts`)
e front React + Vite (`web/`). Cada clone ou worktree é uma cópia isolada: portas, Postgres, anexos e worker próprios.

## Ambiente (sempre pelos scripts)
- Subir: `./scripts/subir.sh` — idempotente; instala com `npm ci`, migra, roda a seed e imprime API, front, banco e anexos desta cópia.
- Derrubar: `./scripts/derrubar.sh` (só esta cópia; `--apagar-dados` zera banco e anexos).
- Endereços desta cópia: saída da subida ou `.balcao/estado.json`. Logs em `.balcao/logs/`.
- Script ou arquivo temporário de teste: em `.balcao/tmp/` (ignorada pelo Git), nunca em /tmp nem fora da cópia.
- Não suba nada à mão (`docker compose`, scripts `dev` e `worker` de `api/`), não rode `npm install` e não mate processo por porta: isso derruba ou suja outra cópia.
- Dependência nova ou removida: siga `docs/ambiente.md#dependencias` (o lockfile não pode ganhar ruído).

## Antes de dizer "pronto"
- `./scripts/gates.sh` sai 0. Cada linha da lista final é `G<n> <arquivo>`; como consertar: `docs/gates.md`.
- Contrato HTTP intocado: `API_URL=<API desta cópia> npm --prefix blackbox test` (rode `npm --prefix blackbox ci` uma vez).
- Não edite `blackbox/` nem `kit-gates/`. Sem `eslint-disable`, `@ts-ignore`, `@ts-expect-error`, `@ts-nocheck` e sem `git commit --no-verify`.
- O hook `.githooks/pre-commit` roda tipos, lint e imports (`./scripts/gates.sh --rapido`); os gates completos são seus.

## Contas da seed
| Papel | E-mail | Senha |
|---|---|---|
| admin | `admin@balcao.dev` | `Admin@123` |
| atendente | `agente@balcao.dev` | `Agente@123` |
| cliente | `cliente@balcao.dev` | `Cliente@123` |

## Camadas (detalhe em `docs/arquitetura.md`)
- `api/src/http/` (rotas) → `api/src/services/` (regras) → `api/src/repositories/` (Prisma). Quem monta é `api/src/container.ts`.
- Rota não importa `@prisma/client` nem repositório. Serviço não importa `express`, `multer` nem `api/src/http/`; lança `DomainError` (`api/src/domain/errors.ts`).
- `process.env` só em `api/src/config/`; `import.meta.env` só em `web/src/config/`. Nenhum endereço fixo (porta, localhost, pasta /tmp).
- `openai` só em `api/src/integrations/`. `@prisma/client` só em `api/src/repositories/`. `web/` não importa nada de `api/`.
- Seed (`api/prisma/seed.ts`) só com upsert: roda a cada subida.
- Testes unitários ao lado do código (`api/src/**/*.test.ts`), sem banco: `npm --prefix api test`.

## Onde está o detalhe
- `docs/arquitetura.md` — camadas, como criar rota, serviço e repositório.
- `docs/gates.md` — cada regra (G1 a G14), ferramenta e conserto.
- `docs/ambiente.md` — isolamento por cópia, portas, `.balcao/`, dependências, diagnóstico.
- `docs/incidentes.md` — erros reais de agentes e a mudança no harness que impede a repetição.
