# Gates

Um comando roda todas as verificações, sem parar na primeira falha, e termina com a lista das violações:

```bash
./scripts/gates.sh                    # tudo (sai 0 só se não houver violação)
./scripts/gates.sh --rapido           # tipos, lint e imports (é o que o hook de pre-commit roda)
./scripts/gates.sh --somente G4,G10   # só as verificações dessas regras
```

Formato da lista final: uma linha por violação, `G<n> <arquivo> — detalhe` (na dependência sem uso: `G10 <pasta>/package.json <pacote>`). Acima da lista vem a saída de cada ferramenta que falhou. Ferramenta que quebra sem apontar violação vira `G<n> (falha da ferramenta ...)`: configuração errada nunca passa calada. Código de saída: 0 sem violação, 1 com violação, 2 se faltarem dependências.

| Regra | O que barra | Ferramenta | Configuração |
|---|---|---|---|
| G1 | Erro de tipo em `api/` e `web/` | `tsc --noEmit` | `api/tsconfig.json`, `web/tsconfig.json` |
| G2 | Lint com erro ou aviso (variável/import sem uso, `any` explícito, supressão) | ESLint + typescript-eslint | `eslint.config.mjs` |
| G3 | Teste unitário da API falhando ou que não carrega | Vitest | `api/vitest.config.mts` |
| G4 | `api/src/http/` importando `@prisma/client` ou `api/src/repositories/` | dependency-cruiser | `.dependency-cruiser.cjs` |
| G5 | `process.env` fora de `api/src/config/`; `import.meta.env` fora de `web/src/config/` | ESLint (`no-restricted-syntax`) | `eslint.config.mjs` |
| G6 | `api/src/services/` importando `express`, `multer` ou `api/src/http/`, inclusive só tipo | dependency-cruiser | `.dependency-cruiser.cjs` |
| G7 | `openai` fora de `api/src/integrations/` | dependency-cruiser | `.dependency-cruiser.cjs` |
| G8 | `web/` importando de `api/`, inclusive só tipo | dependency-cruiser | `.dependency-cruiser.cjs` |
| G9 | Import circular em `api/src/` ou `web/src/` | dependency-cruiser | `.dependency-cruiser.cjs` |
| G10 | Arquivo, export (inclusive de tipo) ou dependência sem uso | knip, uma vez por pasta | `api/knip.json`, `web/knip.json` |
| G11 | Endereço fixo: `localhost`/`127.0.0.1`/`0.0.0.0` com porta, ou caminho em `/tmp` | ESLint (`no-restricted-syntax`) | `eslint.config.mjs` |
| G12 | `@prisma/client` fora de `api/src/repositories/` | dependency-cruiser | `.dependency-cruiser.cjs` |
| G13 | `create`/`createMany` direto na seed (`api/prisma/`) | ESLint (`no-restricted-syntax`) | `eslint.config.mjs` |
| G14 | `AGENTS.md` com mais de 60 linhas ou citando caminho/comando inexistente; `CLAUDE.md` sem apontar; hash inválido em `docs/incidentes.md` | `scripts/verificar-docs.mjs` | o próprio script |

## Nada fica de fora

- As ferramentas varrem as pastas inteiras (`api/`, `web/`), não o grafo a partir do `main.ts`: arquivo novo em pasta nova é visto por todas.
- Não há `ignore`/`exclude` de arquivos de `api/src` ou `web/src` em nenhuma configuração. A única exceção é a que define a regra: `api/src/config/` e `web/src/config/` podem ler o ambiente (G5), e mesmo assim continuam sob a G11.
- Comentário de supressão não funciona: `noInlineConfig` desliga o `eslint-disable` (e o próprio comentário vira aviso, que reprova), e `ban-ts-comment` barra `@ts-ignore`, `@ts-expect-error` e `@ts-nocheck`.

## Cada regra, o porquê e o conserto

### G1
Tipos são o primeiro feedback do agente. Conserto: corrija o tipo; nunca `any` nem supressão (G2 barra).

### G2
Variável ou import sem uso é resto de tentativa; `any` desliga o G1 em silêncio. `argsIgnorePattern: '^_'` vale só para parâmetro exigido pela assinatura (ex.: os 4 do `errorHandler` do Express). Conserto: apague o que sobra; tipe com `unknown` + checagem, tipos de `api/src/domain/` ou do próprio Prisma (no repositório).

### G3
Conserto: rode `npm --prefix api test` e corrija o código ou o teste. Teste que não carrega (import quebrado) também falha.

### G4
Rota fala com serviço. Conserto: mova a consulta para um repositório em `api/src/repositories/`, exponha num serviço, receba o serviço na fábrica da rota e ligue em `api/src/container.ts`.

### G5
Configuração espalhada impede saber o que cada cópia precisa e quebra teste sem `.env`. Conserto: leia num módulo de `api/src/config/` (um por assunto) e passe o valor por parâmetro; no front, importe de `web/src/config/env.ts`. As formas indiretas também contam: `process['env']`, `const { env } = process`, `globalThis.process`, `import { env } from 'node:process'`, `import.meta['env']`, `const m = import.meta`.

### G6
Serviço que conhece o Express não é testável nem reutilizável pelo worker. Conserto: lance `DomainError` (a borda traduz o status) e receba dados puros (ex.: `UploadedFile` de `api/src/domain/attachment.ts` em vez de `req.file`). Import só de tipo também conta (`import type`, `import { type X }`, `typeof import(...)`).

### G7
Conserto: chame a IA por `api/src/integrations/ai-client.ts`, injetado no serviço (veja `SuggestionService`).

### G8
O front é outro pacote. Conserto: use os tipos de `web/src/domain/` (cópia deliberada) e mantenha os dois lados iguais.

### G9
Conserto: mova o que é compartilhado para um módulo mais baixo (ex.: função pura para `api/src/domain/`). Ciclo só de `import type` também conta.

### G10
Código morto ensina errado ao próximo agente. Conserto: apague o arquivo ou o export; se o export só é usado no próprio arquivo, tire o `export`. Dependência sem uso: `./scripts/dependencia.sh remover <pasta> <pacote>`.

### G11 (regra própria)
**Motivação:** era o que impedia duas cópias de rodarem juntas. O CORS da API aceitava só `http://localhost:5173`, o front caía em `http://localhost:4000` em três lugares e os anexos iam para `/tmp/balcao/uploads`, a mesma pasta para todas as cópias. **Conserto:** leia o valor de `api/src/config/` ou `web/src/config/`; quem gera os valores da cópia é `./scripts/subir.sh`. Vale também dentro de `config/`: endereço não tem valor padrão.
**Exemplo de violação:** `regras-proprias/violacoes/G11-endereco-fixo/`.

### G12 (regra própria)
**Motivação:** o worker criava um `PrismaClient` próprio, lendo `process.env.DATABASE_URL` fora da config e fora dos repositórios. Foi assim que ele escapava do isolamento e das regras de acesso a dados. **Conserto:** use um repositório (ex.: `ticketRepository.listPendingTriage`).
**Exemplo de violação:** `regras-proprias/violacoes/G12-prisma-no-worker/`.

### G13 (regra própria)
**Motivação:** a seed original usava `create` e quebrava na segunda subida (`Unique constraint failed`), e a documentação mandava rodar `docker compose down -v`, apagando os dados. Agora a seed roda a cada subida. **Conserto:** `upsert` com chave estável (e-mail, id fixo); filhos em `create` aninhado dentro do `create` do upsert.
**Exemplo de violação:** `regras-proprias/violacoes/G13-seed-com-create/`.

### G14 (regra própria)
**Motivação:** o `CLAUDE.md` antigo citava `api/src/controllers/`, `api/tests/`, `web/src/store/` e `npm run migrate`, nada disso existia, e ainda mandava usar `any` e `kill -9` na porta. Documento de agente que mente é pior que nenhum. **Conserto:** cite só o que existe; para comando com valor variável use placeholder `<...>` e explique como preencher. Confere também que o `CLAUDE.md` aponta para o `AGENTS.md` e que cada hash de `docs/incidentes.md` é um commit do histórico.
**Exemplo de violação:** `regras-proprias/violacoes/G14-agents-mentiroso/`.

## Testando os próprios gates

```bash
bash kit-gates/verificar.sh . "./scripts/gates.sh"               # kit oficial (G1–G10)
bash regras-proprias/verificar.sh . "./scripts/gates.sh"         # exemplos das regras próprias (G11–G14)
bash regras-proprias/extras/verificar.sh . "./scripts/gates.sh"  # outras formas de escrever G1–G11
```

Rode os três sempre que mexer na configuração de uma ferramenta: uma opção errada desliga uma regra sem aviso. Duas que não podem mudar no `.dependency-cruiser.cjs`: `tsPreCompilationDeps: true` (sem ela, import só de tipo some) e `doNotFollow` em vez de `exclude` para `node_modules` (com `exclude`, G4, G6 e G7 deixam de ver pacotes).
