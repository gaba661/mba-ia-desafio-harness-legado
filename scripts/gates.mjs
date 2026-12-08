// Gates do Balcão: roda TODAS as verificações (nenhuma falha interrompe as outras) e termina
// com a lista de violações, uma por linha: "G<n> <arquivo>" (na dependência sem uso, também o nome).
// Uso: ./scripts/gates.sh [--rapido] [--somente G4,G10]
//   --rapido   só tipos, lint e regras de import (é o que o hook de pre-commit roda)
// Saída: 0 sem violação, 1 com violação, 2 se faltarem dependências.
// O detalhe de cada regra e como consertar: docs/gates.md
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { raizDaCopia } from './lib/ambiente.mjs'

const argv = process.argv.slice(2)
const RAPIDO = argv.includes('--rapido')
const iSom = argv.indexOf('--somente')
const SOMENTE = iSom >= 0 ? new Set((argv[iSom + 1] || '').split(',').map((s) => s.trim().toUpperCase()).filter(Boolean)) : null

const raiz = raizDaCopia()
const SAIDAS = path.join(raiz, '.balcao', 'gates')
fs.mkdirSync(SAIDAS, { recursive: true })

const faltando = ['.', 'api', 'web'].filter((p) => !fs.existsSync(path.join(raiz, p, 'node_modules')))
if (faltando.length) {
  console.error(`Faltam dependências em: ${faltando.map((p) => (p === '.' ? 'raiz' : p + '/')).join(', ')}.`)
  console.error('Rode ./scripts/subir.sh (ou ./scripts/subir.sh --sem-processos, que só instala).')
  process.exit(2)
}

const rel = (arq, base = raiz) => path.relative(raiz, path.resolve(base, arq)).split(path.sep).join('/')
const bin = (...p) => path.join(raiz, ...p)

function executar(args, cwd = raiz) {
  return new Promise((resolve) => {
    const filho = spawn(process.execPath, args, { cwd, env: { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1' } })
    let out = ''
    filho.stdout.on('data', (d) => (out += d))
    filho.stderr.on('data', (d) => (out += d))
    filho.on('close', (code) => resolve({ code: code ?? 1, out }))
    filho.on('error', (err) => resolve({ code: 1, out: String(err) }))
  })
}

const lerJson = (arq) => {
  try {
    return JSON.parse(fs.readFileSync(arq, 'utf8'))
  } catch {
    return null
  }
}

// Cada verificação devolve { violacoes: [{regra, arquivo, detalhe}], relato: texto legível }.
function tsc(pasta) {
  return {
    nome: `tsc ${pasta}`,
    regras: ['G1'],
    rapido: true,
    async rodar() {
      const r = await executar([bin(pasta, 'node_modules', 'typescript', 'bin', 'tsc'), '--noEmit', '--pretty', 'false', '-p', pasta])
      const violacoes = []
      for (const linha of r.out.split('\n')) {
        const m = linha.match(/^(.+?)\((\d+),(\d+)\): error (TS\d+): (.*)$/)
        if (m) violacoes.push({ regra: 'G1', arquivo: rel(m[1]), detalhe: `${m[4]} linha ${m[2]}: ${m[5]}` })
        else if (/error TS\d+/.test(linha)) violacoes.push({ regra: 'G1', arquivo: `${pasta}/tsconfig.json`, detalhe: linha.trim() })
      }
      return { code: r.code, violacoes, relato: r.out.trim() }
    },
  }
}

const eslint = {
  nome: 'eslint',
  regras: ['G2', 'G5', 'G11', 'G13'],
  rapido: true,
  async rodar() {
    const arq = path.join(SAIDAS, 'eslint.json')
    fs.rmSync(arq, { force: true })
    const r = await executar([bin('node_modules', 'eslint', 'bin', 'eslint.js'), 'api', 'web', '--max-warnings=0', '-f', 'json', '-o', arq])
    const dados = lerJson(arq) || []
    const violacoes = []
    const linhas = []
    for (const f of dados) {
      for (const m of f.messages) {
        const tag = m.message.match(/^\[(G\d+)\]/)
        const regra = tag ? tag[1] : 'G2'
        const arquivo = rel(f.filePath)
        const detalhe = tag ? m.message.replace(/^\[G\d+\]\s*/, '') : `${m.ruleId || 'parse'}: ${m.message}`
        violacoes.push({ regra, arquivo, detalhe })
        linhas.push(`${arquivo}:${m.line}:${m.column}  ${m.severity === 2 ? 'erro' : 'aviso'}  ${m.ruleId || ''}  ${m.message}`)
      }
    }
    return { code: r.code, violacoes, relato: linhas.join('\n') || r.out.trim() }
  },
}

const depcruise = {
  nome: 'dependency-cruiser',
  regras: ['G4', 'G6', 'G7', 'G8', 'G9', 'G12'],
  rapido: true,
  async rodar() {
    const arq = path.join(SAIDAS, 'depcruise.json')
    fs.rmSync(arq, { force: true })
    const r = await executar([
      bin('node_modules', 'dependency-cruiser', 'bin', 'dependency-cruiser.mjs'),
      'api',
      'web',
      '--config',
      '.dependency-cruiser.cjs',
      '--output-type',
      'json',
      '--output-to',
      arq,
    ])
    const dados = lerJson(arq)
    const violacoes = []
    const linhas = []
    for (const v of dados?.summary?.violations || []) {
      const regra = v.rule.name.split('-')[0]
      if (v.cycle?.length) {
        const membros = [v.from, ...v.cycle.map((c) => (typeof c === 'string' ? c : c.name))]
        const ciclo = membros.join(' -> ')
        for (const m of new Set(membros)) {
          if (!m.includes('node_modules')) violacoes.push({ regra, arquivo: rel(m), detalhe: `import circular: ${ciclo}` })
        }
        linhas.push(`${regra}  ciclo: ${ciclo}`)
      } else {
        violacoes.push({ regra, arquivo: rel(v.from), detalhe: `importa ${v.to}` })
        linhas.push(`${regra}  ${v.from} -> ${v.to}`)
      }
    }
    const code = dados ? r.code : r.code || 1
    return { code, violacoes, relato: linhas.join('\n') || r.out.trim() }
  },
}

const vitest = {
  nome: 'vitest api',
  regras: ['G3'],
  rapido: false,
  async rodar() {
    const arq = path.join(SAIDAS, 'vitest.json')
    fs.rmSync(arq, { force: true })
    const r = await executar(
      [bin('api', 'node_modules', 'vitest', 'vitest.mjs'), 'run', '--reporter=default', '--reporter=json', `--outputFile.json=${arq}`],
      bin('api'),
    )
    const dados = lerJson(arq)
    const violacoes = []
    for (const t of dados?.testResults || []) {
      if (t.status !== 'passed') {
        const falhos = (t.assertionResults || []).filter((a) => a.status === 'failed').map((a) => a.title)
        violacoes.push({ regra: 'G3', arquivo: rel(t.name), detalhe: falhos.length ? `falhou: ${falhos.join('; ')}` : (t.message || 'arquivo de teste não carregou').split('\n')[0] })
      }
    }
    return { code: r.code, violacoes, relato: r.out.trim().split('\n').slice(-40).join('\n') }
  },
}

const TIPOS_DEP = new Set(['dependencies', 'devDependencies', 'optionalPeerDependencies'])
const ROTULO = {
  files: 'arquivo sem uso',
  dependencies: 'dependência declarada sem uso',
  devDependencies: 'devDependency declarada sem uso',
  optionalPeerDependencies: 'peerDependency declarada sem uso',
  exports: 'export sem uso',
  types: 'export de tipo sem uso',
  namespaceMembers: 'membro de namespace sem uso',
  enumMembers: 'membro de enum sem uso',
  duplicates: 'export duplicado',
  unlisted: 'dependência usada e não declarada',
  unresolved: 'import não resolvido',
  binaries: 'binário não declarado',
}
function knip(pasta) {
  return {
    nome: `knip ${pasta}`,
    regras: ['G10'],
    rapido: false,
    async rodar() {
      const r = await executar([bin('node_modules', 'knip', 'bin', 'knip.js'), '--directory', pasta, '--no-progress', '--reporter', 'json'])
      let dados = null
      try {
        dados = JSON.parse(r.out.slice(r.out.indexOf('{')))
      } catch {
        dados = null
      }
      const violacoes = []
      const linhas = []
      for (const issue of dados?.issues || []) {
        const arquivo = `${pasta}/${issue.file}`
        for (const [tipo, itens] of Object.entries(issue)) {
          if (!Array.isArray(itens) || !itens.length || !ROTULO[tipo]) continue
          for (const it of itens) {
            const nome = it.name || ''
            if (TIPOS_DEP.has(tipo)) violacoes.push({ regra: 'G10', arquivo: `${arquivo} ${nome}`, detalhe: ROTULO[tipo] })
            else if (tipo === 'files') violacoes.push({ regra: 'G10', arquivo, detalhe: ROTULO[tipo] })
            else violacoes.push({ regra: 'G10', arquivo, detalhe: `${ROTULO[tipo]}: ${nome}` })
            linhas.push(`${arquivo}  ${ROTULO[tipo]}${nome && tipo !== 'files' ? `: ${nome}` : ''}`)
          }
        }
      }
      const code = dados ? r.code : r.code || 1
      return { code, violacoes, relato: linhas.join('\n') || r.out.trim() }
    },
  }
}

let verificacoes = [tsc('api'), tsc('web'), eslint, depcruise, vitest, knip('api'), knip('web')]
const docs = path.join(raiz, 'scripts', 'verificar-docs.mjs')
if (fs.existsSync(docs)) {
  verificacoes.push({
    nome: 'verificar-docs',
    regras: ['G14'],
    rapido: false,
    async rodar() {
      const r = await executar([docs])
      const violacoes = []
      for (const linha of r.out.split('\n')) {
        const m = linha.match(/^(G14) (\S+)(?: — (.*))?$/)
        if (m) violacoes.push({ regra: m[1], arquivo: m[2], detalhe: m[3] || '' })
      }
      return { code: r.code, violacoes, relato: r.out.trim() }
    },
  })
}
if (RAPIDO) verificacoes = verificacoes.filter((v) => v.rapido)
if (SOMENTE) verificacoes = verificacoes.filter((v) => v.regras.some((g) => SOMENTE.has(g)))

const inicio = Date.now()
const resultados = await Promise.allSettled(verificacoes.map((v) => v.rodar()))

const todas = []
const resumo = []
resultados.forEach((res, i) => {
  const v = verificacoes[i]
  let { code, violacoes, relato } = res.status === 'fulfilled' ? res.value : { code: 1, violacoes: [], relato: String(res.reason) }
  // Ferramenta que falhou sem violação reconhecida (config quebrada, crash) nunca vira "passou".
  if (code !== 0 && violacoes.length === 0) {
    violacoes.push({ regra: v.regras[0], arquivo: `(falha da ferramenta ${v.nome})`, detalhe: 'veja a saída acima' })
  }
  if (SOMENTE) violacoes = violacoes.filter((x) => SOMENTE.has(x.regra) || x.arquivo.startsWith('(falha'))
  const ok = violacoes.length === 0
  resumo.push(`  ${ok ? 'ok   ' : 'FALHA'} ${v.nome} (${v.regras.join(', ')})`)
  if (!ok) console.log(`\n--- ${v.nome} ---\n${relato}`)
  todas.push(...violacoes)
})

const unicas = new Map()
for (const x of todas) {
  const chave = `${x.regra} ${x.arquivo}`
  if (!unicas.has(chave)) unicas.set(chave, x.detalhe)
}
const ordem = (a) => {
  const [g, ...resto] = a.split(' ')
  return `${String(Number(g.slice(1))).padStart(2, '0')} ${resto.join(' ')}`
}
const chaves = [...unicas.keys()].sort((a, b) => ordem(a).localeCompare(ordem(b)))

console.log(`\n== Verificações (${((Date.now() - inicio) / 1000).toFixed(1)}s${RAPIDO ? ', modo rápido' : ''}) ==\n${resumo.join('\n')}`)
if (chaves.length === 0) {
  console.log('\n== Violações (0) ==\nNenhuma. Gates passaram.')
  process.exit(0)
}
console.log(`\n== Violações (${chaves.length}) ==`)
for (const c of chaves) console.log(`${c}${unicas.get(c) ? ` — ${unicas.get(c)}` : ''}`)
console.log('\nComo consertar cada regra: docs/gates.md')
process.exit(1)
