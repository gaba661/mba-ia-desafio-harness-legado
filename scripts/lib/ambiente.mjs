// Identidade, estado, portas e arquivos .env de uma cópia (clone ou worktree) do Balcão.
// Só stdlib do Node: roda igual no Linux e no macOS.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const AQUI = path.dirname(fileURLToPath(import.meta.url))

export function raizDaCopia() {
  const topo = execFileSync('git', ['rev-parse', '--show-toplevel'], { cwd: AQUI, encoding: 'utf8' }).trim()
  return fs.realpathSync(topo)
}

export function idDaCopia(raiz) {
  const slug =
    path
      .basename(raiz)
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 20)
      .replace(/-+$/, '') || 'copia'
  const hash = createHash('sha1').update(raiz).digest('hex').slice(0, 6)
  return `${slug}-${hash}`
}

export function pastaEstado(raiz) {
  return path.join(raiz, '.balcao')
}

function lerChaveValor(arquivo) {
  const out = {}
  if (!fs.existsSync(arquivo)) return out
  for (const linha of fs.readFileSync(arquivo, 'utf8').split(/\r?\n/)) {
    const m = linha.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/)
    if (m) out[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2')
  }
  return out
}

// Precedência: variável de ambiente > <raiz>/.balcao.local > ~/.config/balcao/local.env > padrão.
export function sobreposicoes(raiz) {
  const global = lerChaveValor(path.join(os.homedir(), '.config', 'balcao', 'local.env'))
  const local = lerChaveValor(path.join(raiz, '.balcao.local'))
  const pega = (k, padrao) => process.env[k] ?? local[k] ?? global[k] ?? padrao
  return {
    portaBase: Number(pega('BALCAO_PORTA_BASE', '41000')),
    portaFaixa: Number(pega('BALCAO_PORTA_FAIXA', '1000')),
  }
}

export function lerEstado(raiz) {
  const arq = path.join(pastaEstado(raiz), 'estado.json')
  if (!fs.existsSync(arq)) return null
  try {
    return JSON.parse(fs.readFileSync(arq, 'utf8'))
  } catch {
    return null
  }
}

export function gravarEstado(raiz, estado) {
  fs.mkdirSync(pastaEstado(raiz), { recursive: true })
  fs.writeFileSync(path.join(pastaEstado(raiz), 'estado.json'), JSON.stringify(estado, null, 2) + '\n')
}

function escutaEm(porta, host) {
  return new Promise((resolve) => {
    const srv = net.createServer()
    srv.once('error', (err) => {
      // Sem IPv6 na máquina: o host não existe, então a porta não está ocupada nele.
      if (err.code === 'EADDRNOTAVAIL' || err.code === 'EAFNOSUPPORT') resolve(true)
      else resolve(false)
    })
    srv.listen({ port: porta, host, exclusive: true }, () => srv.close(() => resolve(true)))
  })
}

export async function portaLivre(porta) {
  return (await escutaEm(porta, '127.0.0.1')) && (await escutaEm(porta, '::'))
}

// Blocos de 10 portas: API = base, front = base+1, Postgres = base+2.
export async function escolherPortas(id, { portaBase, portaFaixa }, ocupadaPorMim = () => false) {
  const blocos = Math.max(1, Math.floor(portaFaixa / 10))
  const inicio = parseInt(createHash('sha1').update(id).digest('hex').slice(0, 8), 16) % blocos
  for (let i = 0; i < blocos; i++) {
    const b = portaBase + ((inicio + i) % blocos) * 10
    const portas = { api: b, web: b + 1, pg: b + 2 }
    let ok = true
    for (const [nome, p] of Object.entries(portas)) {
      if (!(await portaLivre(p)) && !ocupadaPorMim(nome, p)) {
        ok = false
        break
      }
    }
    if (ok) return portas
  }
  throw new Error(`Nenhum bloco de portas livre entre ${portaBase} e ${portaBase + portaFaixa - 1}. Ajuste BALCAO_PORTA_BASE/BALCAO_PORTA_FAIXA (veja docs/ambiente.md).`)
}

// Reescreve só as chaves dadas e preserva as outras (ex.: AI_MODE, OPENAI_API_KEY).
export function escreverEnv(arquivo, chaves, padroes = {}) {
  const atual = lerChaveValor(arquivo)
  const final = { ...padroes, ...atual, ...chaves }
  const linhas = ['# Gerado por scripts/subir.sh. As chaves desta cópia são reescritas a cada subida; as outras ficam.']
  for (const [k, v] of Object.entries(final)) linhas.push(`${k}=${v}`)
  fs.writeFileSync(arquivo, linhas.join('\n') + '\n')
}

export function hashArquivo(arquivo) {
  if (!fs.existsSync(arquivo)) return 'ausente'
  return createHash('sha1').update(fs.readFileSync(arquivo)).digest('hex')
}
