// Processos de longa duração de uma cópia: cada um nasce líder do próprio grupo,
// com PID gravado em .balcao/pids/, e morre junto com os filhos (tsx watch, esbuild do Vite).
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const dormir = (ms) => new Promise((r) => setTimeout(r, ms))

function arquivoPid(raiz, nome) {
  return path.join(raiz, '.balcao', 'pids', `${nome}.json`)
}

export function comandoDoPid(pid) {
  try {
    return execFileSync('ps', ['-o', 'command=', '-p', String(pid)], { encoding: 'utf8' }).trim()
  } catch {
    return ''
  }
}

function existe(pid) {
  try {
    process.kill(pid, 0)
    return true
  } catch (err) {
    return err.code === 'EPERM'
  }
}

export function lerPid(raiz, nome) {
  try {
    return JSON.parse(fs.readFileSync(arquivoPid(raiz, nome), 'utf8'))
  } catch {
    return null
  }
}

// Vivo = PID existe e a linha de comando cita esta cópia (protege contra PID reaproveitado
// e contra a pasta vizinha com nome parecido).
export function estaVivo(raiz, nome) {
  const info = lerPid(raiz, nome)
  if (!info || !existe(info.pid)) return false
  return comandoDoPid(info.pid).includes(`${raiz}/`)
}

export function iniciar(raiz, nome, args, cwd) {
  const logs = path.join(raiz, '.balcao', 'logs')
  fs.mkdirSync(logs, { recursive: true })
  fs.mkdirSync(path.dirname(arquivoPid(raiz, nome)), { recursive: true })
  const log = fs.openSync(path.join(logs, `${nome}.log`), 'a')
  const filho = spawn(process.execPath, args, { cwd, detached: true, stdio: ['ignore', log, log], env: process.env })
  filho.unref()
  fs.closeSync(log)
  const info = { pid: filho.pid, pgid: filho.pid, comando: [process.execPath, ...args].join(' '), inicio: new Date().toISOString() }
  fs.writeFileSync(arquivoPid(raiz, nome), JSON.stringify(info, null, 2) + '\n')
  return info
}

function matarGrupo(pgid, sinal) {
  try {
    process.kill(-pgid, sinal)
    return true
  } catch {
    return false
  }
}

async function esperarGrupoMorrer(pgid, ms) {
  const fim = Date.now() + ms
  while (Date.now() < fim) {
    try {
      process.kill(-pgid, 0)
    } catch {
      return true
    }
    await dormir(100)
  }
  return false
}

export async function pararGrupo(pgid) {
  if (!matarGrupo(pgid, 'SIGTERM')) return
  if (!(await esperarGrupoMorrer(pgid, 5000))) {
    matarGrupo(pgid, 'SIGKILL')
    await esperarGrupoMorrer(pgid, 2000)
  }
}

export async function parar(raiz, nome) {
  const info = lerPid(raiz, nome)
  if (info && existe(info.pid) && comandoDoPid(info.pid).includes(`${raiz}/`)) {
    await pararGrupo(info.pgid)
  }
  fs.rmSync(arquivoPid(raiz, nome), { force: true })
}

// Rede de segurança: grupos de processo cujo comando roda binário de node_modules desta cópia.
export function gruposDaCopia(raiz) {
  if (!raiz) return []
  let saida = ''
  try {
    saida = execFileSync('ps', ['-axo', 'pid=,pgid=,command='], { encoding: 'utf8' })
  } catch {
    return []
  }
  const marcas = [`${raiz}/api/node_modules/`, `${raiz}/web/node_modules/`]
  const grupos = new Set()
  for (const linha of saida.split('\n')) {
    const m = linha.match(/^\s*(\d+)\s+(\d+)\s+(.*)$/)
    if (!m) continue
    if (Number(m[1]) === process.pid) continue
    if (marcas.some((x) => m[3].includes(x))) grupos.add(Number(m[2]))
  }
  return [...grupos]
}

export async function esperarHttp(url, ms) {
  const fim = Date.now() + ms
  while (Date.now() < fim) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(2000) })
      if (res.status === 200) return true
    } catch {
      // ainda subindo
    }
    await dormir(500)
  }
  return false
}

export function ultimasLinhas(raiz, nome, n = 20) {
  try {
    const linhas = fs.readFileSync(path.join(raiz, '.balcao', 'logs', `${nome}.log`), 'utf8').trimEnd().split('\n')
    return linhas.slice(-n).join('\n')
  } catch {
    return '(sem log)'
  }
}
