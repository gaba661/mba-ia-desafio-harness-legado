// Derruba tudo o que a subida desta cópia iniciou: API, worker, front e o Postgres dela.
// Não toca em outra cópia: mata só grupos de processo cujo comando cita esta pasta
// e só o projeto compose balcao-<id>.
// Uso: ./scripts/derrubar.sh [--apagar-dados]
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { idDaCopia, lerEstado, pastaEstado, raizDaCopia } from './lib/ambiente.mjs'
import { gruposDaCopia, parar, pararGrupo } from './lib/processos.mjs'

const args = process.argv.slice(2)
const APAGAR = args.includes('--apagar-dados')
for (const a of args) {
  if (a !== '--apagar-dados') {
    console.error(`Opção desconhecida: ${a}. Uso: ./scripts/derrubar.sh [--apagar-dados]`)
    process.exit(2)
  }
}

const raiz = raizDaCopia()
const id = idDaCopia(raiz)
const projeto = `balcao-${id}`
const estado = lerEstado(raiz)

for (const nome of ['web', 'worker', 'api']) {
  await parar(raiz, nome)
  console.log(`› ${nome}: parado`)
}
for (const pgid of gruposDaCopia(raiz)) {
  console.log(`› processo restante desta cópia (grupo ${pgid}): parando`)
  await pararGrupo(pgid)
}

const temDocker = spawnSync('docker', ['compose', 'version'], { encoding: 'utf8' }).status === 0
if (temDocker) {
  const env = {
    ...process.env,
    BALCAO_COMPOSE_PROJECT: projeto,
    BALCAO_DB_NAME: `balcao_${id.replace(/-/g, '_')}`,
    BALCAO_PG_PORT: String(estado?.portas?.pg ?? 0),
  }
  const argv = ['compose', '-p', projeto, 'down', ...(APAGAR ? ['-v'] : [])]
  const r = spawnSync('docker', argv, { cwd: raiz, env, stdio: 'inherit' })
  if (r.status !== 0) {
    console.error(`docker compose -p ${projeto} down falhou.`)
    process.exit(1)
  }
  console.log(`› Postgres (${projeto}): ${APAGAR ? 'removido com os dados' : 'removido; o volume com os dados fica'}`)
}
if (APAGAR) {
  fs.rmSync(path.join(pastaEstado(raiz), 'uploads'), { recursive: true, force: true })
  console.log('› anexos apagados')
}
console.log(`\nCópia ${id} derrubada.`)
