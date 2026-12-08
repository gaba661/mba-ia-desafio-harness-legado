# Balcão — guia do agente

Central de chamados: API Express + Prisma (`api/`), worker de triagem e front React + Vite (`web/`).
O harness (scripts de ambiente, gates e hook) está sendo instalado. Até lá, vale só o que está abaixo.

## Fatos conferidos
- Testes unitários da API: `npm --prefix api test` (sem banco).
- Testes ficam ao lado do código: `api/src/**/*.test.ts`.
- Rotas em `api/src/http/routes/`, serviços em `api/src/services/`, repositórios em `api/src/repositories/`.
- Não edite `blackbox/` nem `kit-gates/`: são o contrato da API e o teste dos gates.
- Sem `eslint-disable`, `@ts-ignore`, `@ts-expect-error` nem `@ts-nocheck`.
