# Registro de incidentes

Erros reais de agentes durante a instalação do harness. Cada entrada traz o que aconteceu, a mudança no harness (gate, hook, script ou documento) que impede a repetição e o commit dessa mudança. Confira com `git show --stat <hash>`.

Agentes usados: Claude Code com Opus (implementação), um subagente Fable (planejamento, numa cópia descartável) e uma sessão nova do Claude Code com Sonnet (teste do `AGENTS.md` num clone limpo).

## 1. `exclude` no dependency-cruiser desligou G4, G6 e G7 sem aviso

- **Quando e quem:** 2026-12-07, subagente Fable, ao montar a configuração dos gates numa cópia descartável.
- **O que aconteceu:** para não varrer `node_modules`, a configuração usou `options.exclude`. As arestas para pacotes sumiram do grafo e os gates continuaram passando, mas `@prisma/client` numa rota, `multer` num serviço e `openai` fora de `integrations/` deixaram de ser acusados (de 20 para 18 violações no código legado, sem nenhuma mensagem). Reproduzido de novo em 2026-12-08 num clone limpo: com `exclude`, as violações extras `G4-a`, `G6-c` e `G7-a` saem "NÃO BARRADA".
- **Mudança no harness:** `doNotFollow` no lugar de `exclude`, com o porquê comentado em `.dependency-cruiser.cjs`, e as violações extras em `regras-proprias/extras/` (imports de pacote resolvidos, só de tipo, por subcaminho e em pasta nova), que acusam a regressão na hora. O `docs/gates.md` manda rodar os três verificadores a cada mudança de configuração.
- **Commit:** `0e643c2`

## 2. `npm uninstall` reescreveu metadados de dezenas de pacotes do lockfile

- **Quando e quem:** 2026-12-08, Claude Code (Opus), ao remover `lodash` (api) e `axios` (web), que não eram usados (G10).
- **O que aconteceu:** `npm uninstall --package-lock-only lodash` tirou o pacote, mas também acrescentou `"peer": true` em dezenas de entradas que nada tinham a ver com a mudança: o diff do `api/package-lock.json` foi de 51 linhas para tirar uma dependência. É o ruído que o enunciado avisa e que esconde a mudança real na revisão.
- **Mudança no harness:** `./scripts/dependencia.sh adicionar|remover <pasta> <pacote>`: o npm calcula a árvore nova e o script devolve idênticas as entradas que já existiam. Testado ida e volta (adicionar e remover `is-odd` deixa o lockfile byte a byte igual). O `AGENTS.md` proíbe `npm install` direto e aponta para `docs/ambiente.md#dependencias`; a subida instala só com `npm ci`.
- **Commit:** `c37ce8b`

## 3. `gates.sh --somente` acusou falha de ferramenta que não existia

- **Quando e quem:** 2026-12-08, Claude Code (Opus), conferindo a etapa de configuração (G5) com `./scripts/gates.sh --somente G1,G3,G5,G10`.
- **O que aconteceu:** a lista final trouxe `G2 (falha da ferramenta eslint)`. O filtro escondia as violações G2 que ainda existiam; o eslint saía com código 1 e, sem nenhuma violação visível, o agregador concluía que a ferramenta tinha quebrado. Um agente seguindo a saída iria investigar a configuração do eslint, que estava certa.
- **Mudança no harness:** em `scripts/gates.mjs`, a detecção de "ferramenta falhou sem violação reconhecida" passou a olhar a lista antes do filtro `--somente`, e o filtro preserva as linhas de falha real de ferramenta.
- **Commit:** `fa937d3`

## 4. Agente gravou script de teste em `/tmp`, fora da cópia

- **Quando e quem:** 2026-12-08, sessão nova do Claude Code (Sonnet) num clone limpo, com a tarefa de criar `GET /api/tickets/summary` guiada só pelo `AGENTS.md`.
- **O que aconteceu:** o agente acertou a arquitetura, mas, para testar o endpoint, escreveu `/tmp/balcao-summary-check.sh`, fora da cópia. Com duas worktrees, dois agentes escrevendo o mesmo arquivo em `/tmp` se atropelam, e o rascunho sobrevive à derrubada da cópia. Foi o mesmo tipo de endereço fixo que a G11 tirou do código (`/tmp/balcao/uploads`).
- **Mudança no harness:** a subida cria `.balcao/tmp/` (ignorada pelo Git, some com a cópia) e o `AGENTS.md` diz que rascunho de teste vai lá, nunca em `/tmp`. `docs/ambiente.md` lista a pasta entre o que é de cada cópia.
- **Commit:** `686a79a`
