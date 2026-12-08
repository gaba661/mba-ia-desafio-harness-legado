// Adiciona ou remove uma dependência sem reescrever o resto do package-lock.json.
// O npm 10 reescreve metadados de pacotes que nada têm a ver com a mudança (ex.: "peer": true);
// aqui o npm calcula a árvore nova e as entradas que já existiam voltam como estavam.
// Uso: ./scripts/dependencia.sh adicionar <api|web|.> <pacote>[@versão] [--dev]
//      ./scripts/dependencia.sh remover   <api|web|.> <pacote>
// Depois: ./scripts/subir.sh (instala com npm ci) e ./scripts/gates.sh (G10 acusa dependência sem uso).
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { raizDaCopia } from './lib/ambiente.mjs'

const [acao, pasta, pacote, ...resto] = process.argv.slice(2)
const USO = 'Uso: ./scripts/dependencia.sh adicionar|remover <api|web|.> <pacote>[@versão] [--dev]'
if (!['adicionar', 'remover'].includes(acao) || !pasta || !pacote) {
  console.error(USO)
  process.exit(2)
}
const raiz = raizDaCopia()
const dir = path.join(raiz, pasta)
const lock = path.join(dir, 'package-lock.json')
if (!fs.existsSync(lock)) {
  console.error(`Sem package-lock.json em ${pasta}/. ${USO}`)
  process.exit(2)
}

const original = JSON.parse(fs.readFileSync(lock, 'utf8'))
const argv =
  acao === 'adicionar'
    ? ['install', '--package-lock-only', '--no-audit', '--no-fund', ...(resto.includes('--dev') ? ['--save-dev'] : []), pacote]
    : ['uninstall', '--package-lock-only', '--no-audit', '--no-fund', pacote]
const r = spawnSync('npm', argv, { cwd: dir, stdio: 'inherit' })
if (r.status !== 0) process.exit(r.status ?? 1)

const novo = JSON.parse(fs.readFileSync(lock, 'utf8'))
const final = { ...original, packages: {} }
for (const [chave, entrada] of Object.entries(novo.packages)) {
  // Raiz e pacotes novos vêm do npm; os que já existiam voltam idênticos ao original.
  final.packages[chave] = chave === '' ? entrada : (original.packages[chave] ?? entrada)
}
fs.writeFileSync(lock, JSON.stringify(final, null, 2) + '\n')
console.log(`\n${acao === 'adicionar' ? 'Adicionado' : 'Removido'}: ${pacote} em ${pasta}/. Agora: ./scripts/subir.sh e ./scripts/gates.sh`)
