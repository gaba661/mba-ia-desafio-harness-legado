import { z } from 'zod'

// Pasta de anexos desta cópia (.balcao/uploads). Sem valor padrão: quem gera é ./scripts/subir.sh.
const schema = z.object({
  UPLOAD_DIR: z.string().min(1, 'UPLOAD_DIR ausente: suba com ./scripts/subir.sh'),
})

export const uploadsConfig = {
  dir: schema.parse(process.env).UPLOAD_DIR,
}
