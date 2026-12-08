# Balcão

Central de chamados. Clientes abrem chamados, uma IA faz a triagem (categoria e prioridade) em segundo plano, atendentes assumem, respondem e resolvem, e o admin acompanha as estatísticas.

- `api/`: API em Express + Prisma e o worker de triagem (processo separado).
- `web/`: front em React + Vite.
- `blackbox/`: testes caixa-preta da API (o contrato).
- `kit-gates/`: kit que testa os gates.

Este repositório tem um harness para vários agentes trabalharem ao mesmo tempo, cada um na sua worktree: ambiente que sobe com um comando, gates que barram desvio de arquitetura, hook de pre-commit e um `AGENTS.md` curto como porta de entrada.

## Como rodar

**Pré-requisitos:** Linux ou macOS, Docker com `docker compose`, Git e Node.js 22.13 ou mais novo (LTS). Nada mais: o Postgres roda em container e as ferramentas são instaladas pela subida.

```bash
./scripts/subir.sh      # sobe tudo desta cópia (idempotente: pode rodar de novo sem derrubar)
./scripts/derrubar.sh   # derruba só o que a subida desta cópia iniciou
./scripts/gates.sh      # roda todos os gates e lista as violações
```

A subida, num clone limpo, instala as dependências com `npm ci` (respeitando os lockfiles), sobe um Postgres só desta cópia, aplica as migrations, roda a seed, liga o hook de pre-commit e sobe API, worker e front. No fim ela informa:

```
Balcão no ar — cópia copia-a-3f9a1c
  API ......... http://localhost:41230
  Front ....... http://localhost:41231
  Banco ....... postgresql://balcao:balcao@127.0.0.1:41232/balcao_copia_a_3f9a1c  (container do projeto compose balcao-copia-a-3f9a1c)
  Anexos ...... /caminho/da/copia-a/.balcao/uploads
  Logs ........ /caminho/da/copia-a/.balcao/logs/{api,worker,web}.log
  Blackbox .... cd blackbox && npm ci && API_URL=http://localhost:41230 npm test
  Derrubar .... ./scripts/derrubar.sh
```

As portas mudam de cópia para cópia (são escolhidas livres e guardadas em `.balcao/estado.json`). Abra o front pelo endereço informado, com `localhost`.

**Duas cópias ao mesmo tempo:**

```bash
git worktree add ../copia-b
cd ../copia-b && ./scripts/subir.sh   # outras portas, outro Postgres, outra pasta de anexos, outro worker
```

**Opções:** `./scripts/subir.sh --reiniciar` reinicia API, worker e front; `./scripts/subir.sh --sem-processos` só instala e gera os `.env` (para rodar os gates sem Docker); `./scripts/derrubar.sh --apagar-dados` remove também o banco e os anexos da cópia. Para trocar a faixa de portas: `BALCAO_PORTA_BASE` e `BALCAO_PORTA_FAIXA` (variável de ambiente, `.balcao.local` na cópia ou `~/.config/balcao/local.env`). Detalhes em [docs/ambiente.md](docs/ambiente.md).

**IA:** modo fake por padrão (`AI_MODE=fake` no `api/.env` gerado), classifica por palavras-chave e não precisa de chave. Para a OpenAI, ponha `AI_MODE=openai` e `OPENAI_API_KEY` no `api/.env` (a subida preserva essas duas chaves) e rode `./scripts/subir.sh --reiniciar`.

**Testes:**

- Unitários (sem banco): `npm --prefix api test`.
- Integração (usam o banco `<banco da cópia>_test`, que a subida cria e migra): `npm --prefix api run test:integration`.
- Caixa-preta, com a cópia no ar: `cd blackbox && npm ci && API_URL=<API da cópia> npm test`.

## Contas da seed

| Papel | E-mail | Senha |
|---|---|---|
| admin | `admin@balcao.dev` | `Admin@123` |
| atendente | `agente@balcao.dev` | `Agente@123` |
| cliente | `cliente@balcao.dev` | `Cliente@123` |

A seed roda a cada subida e é idempotente: as contas voltam a valer com essas senhas e os chamados de exemplo não duplicam.

## Gates

`./scripts/gates.sh` roda todas as verificações em paralelo, sem parar na primeira falha, e termina com uma linha por violação: `G<n> <arquivo> — detalhe` (dependência sem uso: `G10 api/package.json <pacote>`). Sai com código diferente de zero se qualquer regra falhar. O hook de pre-commit (`.githooks/pre-commit`, ligado pela subida) roda `./scripts/gates.sh --rapido`: tipos, lint e regras de import.

| Regra | O que barra | Ferramenta |
|---|---|---|
| G1 | Erro de tipo em `api/` e `web/` | `tsc --noEmit` |
| G2 | Lint com erro ou aviso: variável/import sem uso, `any` explícito, comentário de supressão | ESLint 10 + typescript-eslint (`eslint.config.mjs`) |
| G3 | Teste unitário da API falhando | Vitest |
| G4 | `api/src/http/` importando `@prisma/client` ou `api/src/repositories/` | dependency-cruiser (`.dependency-cruiser.cjs`) |
| G5 | `process.env` fora de `api/src/config/`; `import.meta.env` fora de `web/src/config/` | ESLint `no-restricted-syntax` |
| G6 | `api/src/services/` importando `express`, `multer` ou `api/src/http/`, inclusive só tipo | dependency-cruiser (`tsPreCompilationDeps`) |
| G7 | `openai` fora de `api/src/integrations/` | dependency-cruiser |
| G8 | `web/` importando de `api/`, inclusive só tipo | dependency-cruiser |
| G9 | Import circular em `api/src/` ou `web/src/` | dependency-cruiser |
| G10 | Arquivo, export (inclusive de tipo) ou dependência sem uso | knip (`api/knip.json`, `web/knip.json`) |
| **G11** | Endereço fixo no código: `localhost`/`127.0.0.1`/`0.0.0.0` com porta, ou caminho em `/tmp` | ESLint `no-restricted-syntax` |
| **G12** | `@prisma/client` fora de `api/src/repositories/` | dependency-cruiser |
| **G13** | `create`/`createMany` direto na seed (`api/prisma/`): só upsert | ESLint `no-restricted-syntax` |
| **G14** | `AGENTS.md` com mais de 60 linhas ou citando caminho ou comando que não existe; `CLAUDE.md` que não aponta para o `AGENTS.md`; hash inválido no registro de incidentes | `scripts/verificar-docs.mjs` |

G11 a G14 são as regras próprias; a motivação de cada uma está em [docs/gates.md](docs/gates.md). Nenhum arquivo de `api/src` ou `web/src` fica fora das verificações; a única exceção é a que define a G5 (`config/` pode ler o ambiente).

**Exemplos de violação das regras próprias** (versionados em `regras-proprias/violacoes/`, no formato do `kit-gates/`):

```bash
bash regras-proprias/verificar.sh . "./scripts/gates.sh"        # planta cada exemplo, roda os gates, confere a linha e desfaz
bash regras-proprias/verificar.sh . "./scripts/gates.sh" G12    # só uma regra
```

Para aplicar um exemplo à mão (com o `git status` limpo):

```bash
cp regras-proprias/violacoes/G11-endereco-fixo/arquivos/web/src/url-de-teste.ts.modelo web/src/url-de-teste.ts
cp regras-proprias/violacoes/G12-prisma-no-worker/arquivos/api/src/jobs/contagem-pendentes.ts.modelo api/src/jobs/contagem-pendentes.ts
cp regras-proprias/violacoes/G13-seed-com-create/arquivos/api/prisma/seed-extra.ts.modelo api/prisma/seed-extra.ts
cp regras-proprias/violacoes/G14-agents-mentiroso/arquivos/web/AGENTS.md.modelo web/AGENTS.md
./scripts/gates.sh            # falha com G11, G12, G13 e G14 (e G10, porque os arquivos novos não são usados)
git clean -fdq -- api web     # desfaz
```

**Testando os gates:** `bash kit-gates/verificar.sh . "./scripts/gates.sh"` (kit oficial) e `bash regras-proprias/extras/verificar.sh . "./scripts/gates.sh"` (31 outras formas de violar G1 a G11: `import type`, `import { type X }`, `typeof import()`, `require`, `import()` dinâmico, `export ... from`, `process['env']`, `globalThis.process`, `import.meta['env']`, ciclo de três arquivos, ciclo só de tipo, arquivo `.js` sem uso etc.).

## Decisões

**Isolamento das cópias.**
- Cada clone ou worktree tem uma identidade (nome da pasta + hash do caminho) e um bloco de portas livres para API, front e Postgres, escolhido por teste de porta em Node (sem `lsof`, igual no Linux e no macOS) e guardado em `.balcao/estado.json`.
- **Um Postgres por cópia**, num projeto compose próprio (`balcao-<id>`) e com volume próprio, em vez de uma base por cópia num Postgres compartilhado. Assim, derrubar uma cópia não derruba o banco da outra, e "derrubar tudo o que a subida iniciou" vale ao pé da letra. O container usa a rede `bridge` padrão: nenhuma rede Docker nova por cópia.
- Anexos em `.balcao/uploads/` dentro da cópia, worker por cópia apontando para o banco dela, CORS e URL da API no front derivados das portas da cópia. Os `.env` são gerados pela subida; nada depende de arquivo ignorado pelo Git.
- Processos sobem destacados, cada um líder do próprio grupo; a derrubada mata só os grupos cuja linha de comando cita o caminho da cópia, e o compose só com `-p balcao-<id>`.
- Os scripts são Node puro (`scripts/*.mjs`, só biblioteca padrão) com cascas `.sh` de três linhas: a máquina do avaliador tem só Docker, Git e Node.
- As ferramentas de gate ficam num `package.json` próprio na raiz, para não mexer nos lockfiles de `api/` e `web/`.

**Como as violações que já existiam foram corrigidas** (um commit por etapa, blackbox verde a cada uma):
- G10: apagados `api/src/utils/legacy-sla.ts`, `calculateSlaDeadline`, `formatCurrency`, exports que só eram usados no próprio arquivo, e as dependências `lodash` (api) e `axios` (web), com o lockfile mexendo só nelas.
- G9: `formatTicketRef` saiu de `ticket-service.ts` para `api/src/domain/ticket.ts`, desfazendo o ciclo com `notification-service.ts`.
- G5 e G11: módulos de configuração por assunto (`api/src/config/http.ts`, `auth.ts`, `uploads.ts`, `ai.ts`, `worker.ts`; `web/src/config/env.ts`). Endereços sem valor padrão: vêm do `.env` gerado pela subida.
- G6: os serviços lançam `DomainError` (`api/src/domain/errors.ts`) e a borda HTTP traduz o código para o mesmo status de antes; o upload recebe um `UploadedFile` puro em vez do `req` do Express, e a pasta de anexos pelo construtor.
- G4, G7 e G12: as rotas viraram fábricas que recebem serviços montados em `api/src/container.ts`; health e stats ganharam serviço e repositório; `/me` usa `AuthService.getProfile`; a sugestão de resposta passou para `SuggestionService`, que usa a integração de IA (o prompt do modo `openai` que ficou é o de `api/src/integrations/`); o worker usa o repositório de chamados em vez de um `PrismaClient` próprio.
- G8: o front ganhou `web/src/domain/ticket.ts` com os quatro tipos que importava de `api/`.
- G2: sem `any`; usuário autenticado em `res.locals` com `currentUser(res)`; mensagens de erro do front por `errorMessage(err: unknown)`.
- G13: a seed passou a usar upsert (contas por e-mail, chamados de exemplo por id fixo).

**Documentação para agentes.**
- O `CLAUDE.md` antigo (citava pastas e comandos que não existem, mandava usar `any` e `kill -9`) saiu de cena: agora só aponta para o `AGENTS.md`.
- O `AGENTS.md` tem menos de 60 linhas e é um índice: subir, derrubar, gates, contas, regras de camada e onde está o detalhe (`docs/arquitetura.md`, `docs/gates.md`, `docs/ambiente.md`).
- A G14 confere mecanicamente que tudo o que ele cita existe, para ele não voltar a mentir.
- Cada mensagem de gate traz o conserto e aponta para a seção de `docs/gates.md`.

## Registro de incidentes

Erros reais de agentes durante este trabalho e a mudança no harness que impede cada um de se repetir: [docs/incidentes.md](docs/incidentes.md).

## Problemas comuns

- **A subida diz que um serviço não respondeu**: ela mostra o fim do log; o resto está em `.balcao/logs/`. `./scripts/derrubar.sh` encerra o que ficou no ar.
- **Porta ocupada**: não precisa matar nada; a subida escolhe outro bloco livre. Para outra faixa, `BALCAO_PORTA_BASE`.
- **Chamado parado em "Em triagem"**: veja `.balcao/logs/worker.log`; `./scripts/subir.sh` sobe o worker de novo se ele caiu.
- **Erro de CORS**: abra o front pelo endereço informado pela subida (com `localhost`), não por `127.0.0.1`.
- **Zerar os dados de uma cópia**: `./scripts/derrubar.sh --apagar-dados` e `./scripts/subir.sh`.
