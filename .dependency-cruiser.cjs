// Regras de import do Balcão (G4, G6, G7, G8, G9 e a própria G12). Rodado por ./scripts/gates.sh sobre api/ e web/.
// O ID da regra é o prefixo do nome, até o primeiro "-".
//
// Duas opções que NÃO podem mudar sem rodar o kit-gates de novo:
// - tsPreCompilationDeps: true -> sem ela, "import type" some do grafo e G6/G8 passam com violação.
// - doNotFollow em node_modules (nunca "exclude") -> "exclude" apaga as arestas para pacotes e
//   G4/G6/G7 param de ver @prisma/client, express e openai sem nenhum aviso.

// Pacote resolvido (node_modules/<nome>) ou não resolvido (<nome> cru, ex.: openai importado em web/).
const pkg = (n) => `(^|/)node_modules/${n}(/|$)|^${n}(/|$)`

module.exports = {
  forbidden: [
    {
      name: 'G4-http-sem-prisma-nem-repositorio',
      comment: 'api/src/http/ fala com serviços, nunca com @prisma/client nem com api/src/repositories/ (docs/gates.md#g4)',
      severity: 'error',
      from: { path: '^api/src/http/' },
      to: { path: [pkg('@prisma/client'), pkg('\\.prisma'), '^api/src/repositories/'] },
    },
    {
      name: 'G6-servico-sem-express-multer-http',
      comment: 'api/src/services/ não conhece express, multer nem api/src/http/, nem por tipo (docs/gates.md#g6)',
      severity: 'error',
      from: { path: '^api/src/services/' },
      to: {
        path: [
          pkg('express'),
          pkg('multer'),
          pkg('@types/express'),
          pkg('@types/multer'),
          pkg('express-serve-static-core'),
          pkg('@types/express-serve-static-core'),
          '^api/src/http/',
        ],
      },
    },
    {
      name: 'G7-openai-so-em-integrations',
      comment: 'o pacote openai só é importado em api/src/integrations/ (docs/gates.md#g7)',
      severity: 'error',
      from: { pathNot: '^api/src/integrations/' },
      to: { path: [pkg('openai')] },
    },
    {
      name: 'G8-web-nao-importa-api',
      comment: 'nada em web/ importa arquivos de api/, nem por tipo (docs/gates.md#g8)',
      severity: 'error',
      from: { path: '^web/' },
      to: { path: '^api/' },
    },
    {
      name: 'G9-sem-ciclo',
      comment: 'nenhum import circular em api/src nem em web/src (docs/gates.md#g9)',
      severity: 'error',
      from: {},
      to: { circular: true },
    },
    {
      name: 'G12-prisma-so-em-repositories',
      comment: 'regra própria: @prisma/client só em api/src/repositories/; o resto usa os repositórios (docs/gates.md#g12)',
      severity: 'error',
      from: { path: '^api/src/', pathNot: '^api/src/repositories/' },
      to: { path: [pkg('@prisma/client'), pkg('\\.prisma')] },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    tsPreCompilationDeps: true,
    detectJSDocImports: true,
    moduleSystems: ['es6', 'cjs', 'tsd', 'amd'],
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default', 'types'],
      mainFields: ['main', 'types', 'typings'],
      extensions: ['.ts', '.tsx', '.d.ts', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs', '.json'],
    },
  },
}
