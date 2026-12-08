// G14 (regra própria): a documentação para agentes não pode mentir.
// - todo AGENTS.md do repositório tem no máximo 60 linhas;
// - todo caminho citado entre crases num AGENTS.md existe;
// - todo comando citado (./scripts/..., npm run, npm --prefix <pasta> run|test) existe;
// - CLAUDE.md existe e aponta para o AGENTS.md;
// - docs/incidentes.md tem pelo menos 3 hashes, todos de commits do histórico do HEAD.
// Saída: uma linha "G14 <arquivo> — detalhe" por problema; código 1 se houver algum.
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { raizDaCopia } from './lib/ambiente.mjs'

const raiz = raizDaCopia()
const problemas = []
const acusar = (arquivo, detalhe) => problemas.push(`G14 ${arquivo} — ${detalhe}`)
const PULAR = new Set(['node_modules', '.git', '.balcao', 'dist'])

function acharAgents(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (PULAR.has(e.name)) continue
    const p = path.join(dir, e.name)
    if (e.isDirectory()) acharAgents(p, out)
    else if (e.name === 'AGENTS.md') out.push(p)
  }
  return out
}

function lerJson(arq) {
  try {
    return JSON.parse(fs.readFileSync(arq, 'utf8'))
  } catch {
    return null
  }
}

function scriptExiste(pasta, nome) {
  const pkg = lerJson(path.join(raiz, pasta, 'package.json'))
  return Boolean(pkg?.scripts?.[nome])
}

function conferirComando(rel, cmd) {
  const partes = cmd.trim().split(/\s+/)
  // Prefixo de variáveis (ex.: API_URL=<...> npm --prefix blackbox test)
  while (partes.length && /^[A-Z_][A-Z0-9_]*=/.test(partes[0])) partes.shift()
  const [primeiro, ...resto] = partes
  if (primeiro.startsWith('./scripts/')) {
    const arq = path.join(raiz, primeiro)
    if (!fs.existsSync(arq)) acusar(rel, `comando inexistente: ${primeiro}`)
    else if (!(fs.statSync(arq).mode & 0o111)) acusar(rel, `comando sem permissão de execução: ${primeiro}`)
    return true
  }
  if (primeiro === 'npm') {
    let pasta = '.'
    const i = resto.indexOf('--prefix')
    if (i >= 0) {
      pasta = resto[i + 1]
      resto.splice(i, 2)
    }
    if (!fs.existsSync(path.join(raiz, pasta, 'package.json'))) {
      acusar(rel, `pasta sem package.json: ${pasta}`)
      return true
    }
    const script = resto[0] === 'run' ? resto[1] : resto[0]
    if (['run', 'test', 'start'].includes(resto[0]) && script && !scriptExiste(pasta, script)) {
      acusar(rel, `script npm inexistente: "${script}" em ${pasta}/package.json`)
    }
    return true
  }
  return false
}

function pareceCaminho(t) {
  if (/\s/.test(t) || /^[a-z]+:\/\//i.test(t) || t.includes('<') || t.startsWith('@')) return false
  return t.includes('/') || /\.(md|json|ts|tsx|mjs|cjs|sh|yml|yaml)$/.test(t)
}

function conferirCaminho(rel, dirDoc, t) {
  const limpo = t.replace(/:\d+(:\d+)?$/, '').replace(/#.*$/, '')
  // Caminho com glob: confere a parte fixa (ex.: api/src/**/*.test.ts -> api/src/)
  const fixo = limpo.split(/[*{]/)[0]
  const candidatos = [path.join(raiz, fixo), path.join(dirDoc, fixo)]
  if (!candidatos.some((c) => fs.existsSync(c))) acusar(rel, `caminho inexistente: ${t}`)
}

for (const arq of acharAgents(raiz)) {
  const rel = path.relative(raiz, arq)
  const texto = fs.readFileSync(arq, 'utf8')
  const linhas = texto.replace(/\n$/, '').split('\n').length
  if (linhas > 60) acusar(rel, `${linhas} linhas (máximo 60)`)
  for (const m of texto.matchAll(/`([^`\n]+)`/g)) {
    const t = m[1].trim()
    if (conferirComando(rel, t)) continue
    if (pareceCaminho(t)) conferirCaminho(rel, path.dirname(arq), t)
  }
}
if (!fs.existsSync(path.join(raiz, 'AGENTS.md'))) acusar('AGENTS.md', 'arquivo ausente na raiz')

const claude = path.join(raiz, 'CLAUDE.md')
if (!fs.existsSync(claude)) acusar('CLAUDE.md', 'arquivo ausente')
else if (!fs.readFileSync(claude, 'utf8').includes('AGENTS.md')) acusar('CLAUDE.md', 'não aponta para o AGENTS.md')

const incidentes = path.join(raiz, 'docs', 'incidentes.md')
if (!fs.existsSync(incidentes)) {
  acusar('docs/incidentes.md', 'arquivo ausente')
} else {
  const hashes = [...new Set([...fs.readFileSync(incidentes, 'utf8').matchAll(/`([0-9a-f]{7,40})`/g)].map((m) => m[1]))]
  if (hashes.length < 3) acusar('docs/incidentes.md', `${hashes.length} hash(es) de commit; o registro precisa de pelo menos 3`)
  for (const h of hashes) {
    const existe = spawnSync('git', ['cat-file', '-e', `${h}^{commit}`], { cwd: raiz }).status === 0
    const ancestral = existe && spawnSync('git', ['merge-base', '--is-ancestor', h, 'HEAD'], { cwd: raiz }).status === 0
    if (!ancestral) acusar('docs/incidentes.md', `hash ${h} não é um commit do histórico do HEAD`)
  }
}

for (const p of problemas) console.log(p)
process.exit(problemas.length ? 1 : 0)
