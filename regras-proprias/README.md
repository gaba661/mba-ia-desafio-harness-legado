# Regras próprias do Balcão (G11 a G14)

Exemplos de violação versionados, no mesmo formato do `kit-gates/`: arquivos `.modelo` que o
script planta um de cada vez, roda os gates, confere a linha `G<n> <arquivo>` e desfaz.

```bash
bash regras-proprias/verificar.sh . "./scripts/gates.sh"        # as quatro
bash regras-proprias/verificar.sh . "./scripts/gates.sh" G11    # só uma
```

`regras-proprias/verificar.sh` é um link para `kit-gates/verificar.sh`: o script procura
`violacoes/` ao lado do caminho pelo qual foi chamado. Motivação e conserto de cada regra: `docs/gates.md`.

| Pasta | Planta | Regra barrada |
|---|---|---|
| `violacoes/G11-endereco-fixo` | `web/src/url-de-teste.ts` com `'http://localhost:4000/api'` | G11 endereço fixo |
| `violacoes/G12-prisma-no-worker` | `api/src/jobs/contagem-pendentes.ts` com `new PrismaClient()` | G12 Prisma fora de `repositories/` |
| `violacoes/G13-seed-com-create` | `api/prisma/seed-extra.ts` com `prisma.user.create(...)` | G13 seed não idempotente |
| `violacoes/G14-agents-mentiroso` | `web/AGENTS.md` citando `web/src/store/` e um script inexistente | G14 documentação mentirosa |

A pasta `extras/` tem formas alternativas de violar G1 a G10 (import só de tipo, `require`,
`import()` dinâmico, `process['env']`, ciclo de três arquivos etc.), para provar que os gates
não reconhecem só as violações do `kit-gates/`:

```bash
bash regras-proprias/extras/verificar.sh . "./scripts/gates.sh"
```
