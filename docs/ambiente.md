# Ambiente: uma cópia isolada por clone ou worktree

## O que a subida faz (`./scripts/subir.sh`)

1. Confere Node 22.13 ou mais novo, Docker com `docker compose` e Git.
2. Calcula a identidade da cópia: nome da pasta + 6 caracteres do hash do caminho absoluto (ex.: `copia-a-3f9a1c`).
3. Escolhe um bloco de 3 portas livres (API, front, Postgres) e grava em `.balcao/estado.json`; as próximas subidas reusam as mesmas.
4. `npm ci` na raiz, em `api/` e em `web/` (só quando o lockfile mudou) e `prisma generate`.
5. Gera `api/.env` e `web/.env` com os endereços desta cópia (as chaves da cópia são reescritas; `AI_MODE` e `OPENAI_API_KEY` ficam como estiverem).
6. Sobe o Postgres desta cópia (projeto compose `balcao-<id>`, volume próprio), aplica as migrations e cria o banco de testes de integração (`<banco>_test`).
7. Roda a seed (idempotente) e liga o hook (`git config core.hooksPath .githooks`).
8. Sobe API, worker e front, cada um líder do próprio grupo de processos, com log em `.balcao/logs/`. O que já está no ar e saudável é reaproveitado (`--reiniciar` força).
9. Espera API (`/api/health`), front e worker responderem e imprime o resumo.

Opções: `--reiniciar` (reinicia os três processos), `--sem-processos` (só instala, gera os `.env` e liga o hook; serve para rodar os gates sem Docker).

## O que é de cada cópia

| Item | Onde |
|---|---|
| Portas | `.balcao/estado.json` (`portas.api`, `portas.web`, `portas.pg`) |
| Banco | Postgres próprio, projeto compose `balcao-<id>`, volume `balcao-<id>_pgdata` |
| Anexos | `.balcao/uploads/` (caminho absoluto em `UPLOAD_DIR`) |
| Processos | `.balcao/pids/`, logs em `.balcao/logs/` |
| Relatórios dos gates | `.balcao/gates/` |
| Rascunho de agentes (scripts de teste, temporários) | `.balcao/tmp/` |

- `.balcao/` e `.balcao.local` são ignorados pelo Git. Apagar a pasta da worktree leva o estado junto; o container e o volume saem com `./scripts/derrubar.sh --apagar-dados`.
- CORS da API (`CORS_ORIGIN`) e URL da API no front (`VITE_API_URL`) são derivados das portas da cópia: cada front conversa com a própria API.

## Derrubada (`./scripts/derrubar.sh`)

- Mata só os grupos de processo desta cópia (confere que a linha de comando cita o caminho dela) e roda `docker compose -p balcao-<id> down`.
- Nunca usa `docker stop`, `docker compose down` sem `-p` nem `kill` por porta. Outras cópias e outros projetos não são tocados.
- `--apagar-dados`: remove também o volume do Postgres e `.balcao/uploads/`.

## Portas e rede: sobreposição

Por padrão as portas saem da faixa 41000–41999 (blocos de 10). Para mudar, sem nenhum passo obrigatório:

| Variável | Padrão | Para quê |
|---|---|---|
| `BALCAO_PORTA_BASE` | `41000` | início da faixa |
| `BALCAO_PORTA_FAIXA` | `1000` | tamanho da faixa |

Precedência: variável de ambiente > `<cópia>/.balcao.local` > `~/.config/balcao/local.env` > padrão. Os arquivos usam `CHAVE=valor`, uma por linha.

O Postgres usa a rede `bridge` padrão do Docker (`network_mode: bridge`): nenhuma rede nova é criada por cópia, o que evita esgotar os pools de endereço do Docker.

## Dependências

- Instalar o que está no lockfile: só `./scripts/subir.sh` (usa `npm ci`, que respeita o lockfile como está).
- Adicionar ou remover pacote: `./scripts/dependencia.sh adicionar <api|web|.> <pacote>[@versão] [--dev]` ou `./scripts/dependencia.sh remover <api|web|.> <pacote>`. O `npm install`/`npm uninstall` direto reescreve metadados de dezenas de pacotes do lockfile (ex.: `"peer": true`); o script deixa só a mudança pedida.
- Depois: `./scripts/subir.sh` e `./scripts/gates.sh` (a G10 acusa dependência declarada sem uso).

## Diagnóstico

| Sintoma | O que fazer |
|---|---|
| A subida diz que um serviço não respondeu | Ela imprime as últimas linhas do log; o log inteiro está em `.balcao/logs/`. Os processos ficam no ar para investigar; `./scripts/derrubar.sh` encerra |
| "Outra subida desta cópia está em andamento" | Espere a outra terminar. Trava esquecida (mais de 10 min) é removida sozinha |
| Mudei o `api/.env` à mão | `./scripts/subir.sh --reiniciar` |
| Chamado parado em "Em triagem" | Veja `.balcao/logs/worker.log`; `./scripts/subir.sh` sobe o worker de novo se ele caiu |
| Gates saem com código 2 | Faltam dependências: `./scripts/subir.sh --sem-processos` |
| Quero zerar os dados desta cópia | `./scripts/derrubar.sh --apagar-dados` e `./scripts/subir.sh` |
