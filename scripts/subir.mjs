// Sobe o Balcão inteiro desta cópia: dependências, Postgres próprio, migrations, seed,
// API, worker e front. Idempotente: rodar de novo reaproveita o que já está no ar.
// Uso: ./scripts/subir.sh [--reiniciar] [--sem-processos]
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import {
  escolherPortas,
  escreverEnv,
  gravarEstado,
  hashArquivo,
  idDaCopia,
  lerEstado,
  pastaEstado,
  portaLivre,
  raizDaCopia,
  sobreposicoes,
} from './lib/ambiente.mjs'
import { esperarHttp, estaVivo, iniciar, parar, ultimasLinhas } from './lib/processos.mjs'

const args = new Set(process.argv.slice(2))
const REINICIAR = args.has('--reiniciar')
const SEM_PROCESSOS = args.has('--sem-processos')
for (const a of args) {
  if (!['--reiniciar', '--sem-processos'].includes(a)) {
    console.error(`Opção desconhecida: ${a}. Uso: ./scripts/subir.sh [--reiniciar] [--sem-processos]`)
    process.exit(2)
  }
}

const passo = (msg) => console.log(`› ${msg}`)
function falhar(msg) {
  console.error(`\nERRO: ${msg}`)
  process.exit(1)
}
function rodar(cmd, argv, opts = {}) {
  const r = spawnSync(cmd, argv, { stdio: opts.silencioso ? 'pipe' : 'inherit', encoding: 'utf8', ...opts })
  if (r.error) falhar(`não consegui rodar ${cmd}: ${r.error.message}`)
  return r
}

// 1. Pré-checagem
const [maior, menor] = process.versions.node.split('.').map(Number)
if (maior < 22 || (maior === 22 && menor < 13)) falhar(`Node ${process.versions.node} encontrado; o Balcão precisa do Node 22.13 ou mais novo.`)
const raiz = raizDaCopia()
const id = idDaCopia(raiz)
const projeto = `balcao-${id}`
const estadoDir = pastaEstado(raiz)
fs.mkdirSync(estadoDir, { recursive: true })
if (!SEM_PROCESSOS) {
  const dc = spawnSync('docker', ['compose', 'version'], { encoding: 'utf8' })
  if (dc.status !== 0) falhar('Docker com "docker compose" não encontrado (ou o daemon não está rodando).')
}

// 2. Trava contra duas subidas simultâneas na mesma cópia
const trava = path.join(estadoDir, 'subindo.lock')
try {
  fs.mkdirSync(trava)
} catch {
  const idade = Date.now() - fs.statSync(trava).mtimeMs
  if (idade < 10 * 60 * 1000) falhar(`Outra subida desta cópia está em andamento (${trava}). Espere ela terminar.`)
  fs.rmSync(trava, { recursive: true, force: true })
  fs.mkdirSync(trava)
}
process.on('exit', () => fs.rmSync(trava, { recursive: true, force: true }))
process.on('SIGINT', () => process.exit(130))

const PASTAS = ['.', 'api', 'web'].filter((p) => fs.existsSync(path.join(raiz, p, 'package-lock.json')))
const PROCS = ['api', 'worker', 'web']

// 3. Identidade, portas e estado
const anterior = lerEstado(raiz)
const sob = sobreposicoes(raiz)
const dbName = `balcao_${id.replace(/-/g, '_')}`
function containerNoAr() {
  const r = spawnSync('docker', ['compose', '-p', projeto, 'ps', '--status', 'running', '-q', 'db'], {
    encoding: 'utf8',
    env: composeEnv(anterior?.portas?.pg ?? 0),
  })
  return r.status === 0 && r.stdout.trim() !== ''
}
function composeEnv(pg) {
  return { ...process.env, BALCAO_COMPOSE_PROJECT: projeto, BALCAO_DB_NAME: dbName, BALCAO_PG_PORT: String(pg) }
}
const ocupadaPorMim = (nome) => {
  if (nome === 'pg') return !SEM_PROCESSOS && containerNoAr()
  if (nome === 'api') return estaVivo(raiz, 'api')
  if (nome === 'web') return estaVivo(raiz, 'web')
  return false
}
let portas = anterior?.portas
if (portas) {
  for (const [nome, p] of Object.entries(portas)) {
    if (!(await portaLivre(p)) && !ocupadaPorMim(nome, p)) {
      console.log(`  aviso: a porta ${p} (${nome}) desta cópia foi ocupada por outro processo; escolhendo outro bloco.`)
      portas = null
      break
    }
  }
}
const portasMudaram = !portas
if (!portas) portas = await escolherPortas(id, sob, () => false)

const API_URL = `http://localhost:${portas.api}`
const WEB_URL = `http://localhost:${portas.web}`
const DATABASE_URL = `postgresql://balcao:balcao@127.0.0.1:${portas.pg}/${dbName}`
const DATABASE_URL_TEST = `postgresql://balcao:balcao@127.0.0.1:${portas.pg}/${dbName}_test`
const UPLOAD_DIR = path.join(estadoDir, 'uploads')
gravarEstado(raiz, { id, raiz, projeto, portas, api: API_URL, web: WEB_URL, banco: DATABASE_URL, anexos: UPLOAD_DIR })
passo(`cópia ${id} (${raiz})`)

if (portasMudaram && anterior?.portas) {
  passo('portas mudaram: derrubando os processos antigos desta cópia')
  for (const p of PROCS) await parar(raiz, p)
}

// 4. Dependências, respeitando o lockfile (npm ci), só quando o lockfile mudou
const instalado = path.join(estadoDir, 'instalado')
fs.mkdirSync(instalado, { recursive: true })
let instalou = false
for (const pasta of PASTAS) {
  const dir = path.join(raiz, pasta)
  const carimbo = path.join(instalado, `${pasta === '.' ? 'raiz' : pasta}.hash`)
  const hash = hashArquivo(path.join(dir, 'package-lock.json'))
  const atual = fs.existsSync(carimbo) ? fs.readFileSync(carimbo, 'utf8').trim() : ''
  if (fs.existsSync(path.join(dir, 'node_modules')) && atual === hash) continue
  if (!instalou && !SEM_PROCESSOS) for (const p of PROCS) await parar(raiz, p)
  passo(`npm ci em ${pasta === '.' ? 'raiz' : pasta}/`)
  const r = rodar('npm', ['ci', '--no-audit', '--no-fund', '--loglevel=error'], { cwd: dir })
  if (r.status !== 0) falhar(`npm ci falhou em ${pasta}/`)
  fs.writeFileSync(carimbo, hash + '\n')
  instalou = true
}

// 5. Prisma Client
const carimboPrisma = path.join(instalado, 'prisma.hash')
const hashSchema = hashArquivo(path.join(raiz, 'api', 'prisma', 'schema.prisma'))
const PRISMA = path.join(raiz, 'api', 'node_modules', 'prisma', 'build', 'index.js')
if (instalou || !fs.existsSync(carimboPrisma) || fs.readFileSync(carimboPrisma, 'utf8').trim() !== hashSchema) {
  passo('prisma generate')
  const r = rodar(process.execPath, [PRISMA, 'generate'], { cwd: path.join(raiz, 'api'), silencioso: true })
  if (r.status !== 0) falhar(`prisma generate falhou:\n${r.stdout}${r.stderr}`)
  fs.writeFileSync(carimboPrisma, hashSchema + '\n')
}

// 6. Arquivos .env desta cópia
escreverEnv(
  path.join(raiz, 'api', '.env'),
  { DATABASE_URL, DATABASE_URL_TEST, PORT: String(portas.api), CORS_ORIGIN: WEB_URL, UPLOAD_DIR },
  { JWT_SECRET: 'dev-secret', AI_MODE: 'fake', OPENAI_API_KEY: '', TRIAGE_INTERVAL_MS: '2000' },
)
escreverEnv(path.join(raiz, 'web', '.env'), { VITE_API_URL: API_URL })
fs.mkdirSync(UPLOAD_DIR, { recursive: true })
// Rascunho de agentes (scripts de teste, arquivos temporários): dentro da cópia, ignorado pelo Git.
fs.mkdirSync(path.join(estadoDir, 'tmp'), { recursive: true })

// 11. Hook de pre-commit versionado (.githooks/). O caminho relativo vale para cada worktree.
{
  const atual = spawnSync('git', ['config', '--get', 'core.hooksPath'], { cwd: raiz, encoding: 'utf8' }).stdout.trim()
  if (atual !== '.githooks') {
    passo('hook de pre-commit: git config core.hooksPath .githooks')
    rodar('git', ['config', 'core.hooksPath', '.githooks'], { cwd: raiz })
  }
}

if (SEM_PROCESSOS) {
  console.log(`\nDependências instaladas e .env gerados (sem banco nem processos). Para subir tudo: ./scripts/subir.sh`)
  process.exit(0)
}

// 7. Postgres desta cópia
passo(`Postgres (projeto compose ${projeto}, porta ${portas.pg})`)
{
  const r = rodar('docker', ['compose', '-p', projeto, 'up', '-d', '--wait'], { cwd: raiz, env: composeEnv(portas.pg) })
  if (r.status !== 0) falhar('docker compose up falhou (veja a saída acima).')
}

// 8. Migrations (com tentativas: o Postgres pode reiniciar logo depois do primeiro "pronto")
function prisma(argv, url) {
  return rodar(process.execPath, [PRISMA, ...argv], {
    cwd: path.join(raiz, 'api'),
    env: { ...process.env, DATABASE_URL: url },
    silencioso: true,
  })
}
async function migrar(url, rotulo) {
  for (let i = 1; i <= 5; i++) {
    const r = prisma(['migrate', 'deploy'], url)
    if (r.status === 0) return
    if (i === 5) falhar(`prisma migrate deploy falhou em ${rotulo}:\n${r.stdout}${r.stderr}`)
    await new Promise((res) => setTimeout(res, 1000))
  }
}
passo('migrations')
await migrar(DATABASE_URL, dbName)

// 9. Banco dos testes de integração desta cópia
{
  const psql = (sql) =>
    rodar('docker', ['compose', '-p', projeto, 'exec', '-T', 'db', 'psql', '-U', 'balcao', '-d', dbName, '-tAc', sql], {
      cwd: raiz,
      env: composeEnv(portas.pg),
      silencioso: true,
    })
  const existe = psql(`SELECT 1 FROM pg_database WHERE datname='${dbName}_test'`)
  if (existe.status === 0 && existe.stdout.trim() !== '1') psql(`CREATE DATABASE ${dbName}_test`)
  await migrar(DATABASE_URL_TEST, `${dbName}_test`)
}

// 10. Seed (idempotente)
passo('seed')
{
  const TSX = path.join(raiz, 'api', 'node_modules', 'tsx', 'dist', 'cli.mjs')
  const r = rodar(process.execPath, [TSX, '--env-file=.env', 'prisma/seed.ts'], { cwd: path.join(raiz, 'api'), silencioso: true })
  if (r.status !== 0) falhar(`a seed falhou:\n${r.stdout}${r.stderr}`)
}

// 12. API, worker e front
const TSX = path.join(raiz, 'api', 'node_modules', 'tsx', 'dist', 'cli.mjs')
const VITE = path.join(raiz, 'web', 'node_modules', 'vite', 'bin', 'vite.js')
const definicoes = {
  api: { args: [TSX, 'watch', '--env-file=.env', 'src/main.ts'], cwd: path.join(raiz, 'api') },
  worker: { args: [TSX, 'watch', '--env-file=.env', 'src/jobs/triage-worker.ts'], cwd: path.join(raiz, 'api') },
  web: { args: [VITE, '--port', String(portas.web), '--strictPort'], cwd: path.join(raiz, 'web') },
}
const saude = {
  api: () => esperarHttp(`${API_URL}/api/health`, 1500),
  web: () => esperarHttp(`${WEB_URL}/`, 1500),
  worker: async () => estaVivo(raiz, 'worker'),
}
for (const nome of PROCS) {
  const vivo = estaVivo(raiz, nome)
  if (vivo && !REINICIAR && (await saude[nome]())) {
    passo(`${nome}: já no ar, reaproveitado`)
    continue
  }
  if (vivo || REINICIAR) await parar(raiz, nome)
  passo(`${nome}: subindo`)
  iniciar(raiz, nome, definicoes[nome].args, definicoes[nome].cwd)
}

// 13. Espera de saúde
const okApi = await esperarHttp(`${API_URL}/api/health`, 60000)
const okWeb = await esperarHttp(`${WEB_URL}/`, 60000)
let okWorker = false
for (let i = 0; i < 40 && !okWorker; i++) {
  okWorker = estaVivo(raiz, 'worker') && ultimasLinhas(raiz, 'worker', 200).includes('worker de triagem rodando')
  if (!okWorker) await new Promise((r) => setTimeout(r, 500))
}
const falhas = [!okApi && 'api', !okWeb && 'web', !okWorker && 'worker'].filter(Boolean)
if (falhas.length) {
  for (const f of falhas) console.error(`\n--- últimas linhas de .balcao/logs/${f}.log ---\n${ultimasLinhas(raiz, f)}`)
  falhar(`não respondeu: ${falhas.join(', ')}. Os processos ficaram no ar para diagnóstico; ./scripts/derrubar.sh encerra.`)
}

// 14. Resumo
console.log(`
Balcão no ar — cópia ${id}
  API ......... ${API_URL}
  Front ....... ${WEB_URL}
  Banco ....... ${DATABASE_URL}  (container do projeto compose ${projeto})
  Anexos ...... ${UPLOAD_DIR}
  Logs ........ ${path.join(estadoDir, 'logs')}/{api,worker,web}.log
  Blackbox .... cd blackbox && npm ci && API_URL=${API_URL} npm test
  Derrubar .... ./scripts/derrubar.sh`)
