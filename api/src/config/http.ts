import { z } from 'zod'

// Endereços da API desta cópia. Sem valor padrão: quem gera é ./scripts/subir.sh (api/.env).
const schema = z.object({
  PORT: z.coerce.number().int().positive({ message: 'PORT ausente: suba com ./scripts/subir.sh' }),
  CORS_ORIGIN: z.string().min(1, 'CORS_ORIGIN ausente: suba com ./scripts/subir.sh'),
})

const env = schema.parse(process.env)

export const httpConfig = {
  port: env.PORT,
  corsOrigin: env.CORS_ORIGIN,
}
