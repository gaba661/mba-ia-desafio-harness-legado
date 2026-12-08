// Endereço da API desta cópia. Sem valor padrão: ./scripts/subir.sh grava VITE_API_URL em web/.env.
const apiUrl: string | undefined = import.meta.env.VITE_API_URL

if (!apiUrl) {
  throw new Error('VITE_API_URL ausente: suba o ambiente com ./scripts/subir.sh')
}

export const API_URL: string = apiUrl
