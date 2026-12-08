import { NextFunction, Request, Response } from 'express'
import { DomainError, DomainErrorCode } from '../domain/errors'

const STATUS_DO_CODIGO: Record<DomainErrorCode, number> = {
  validation_error: 422,
  forbidden: 403,
  not_found: 404,
  invalid_transition: 409,
  file_too_large: 413,
  unsupported_type: 415,
}

export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message)
  }
}

export function asyncHandler(fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>) {
  return (req: Request, res: Response, next: NextFunction) => {
    fn(req, res, next).catch(next)
  }
}

export function notFoundHandler(_req: Request, res: Response) {
  res.status(404).json({ error: 'not_found', message: 'Rota não encontrada' })
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof DomainError) {
    return res.status(STATUS_DO_CODIGO[err.code]).json({ error: err.code, message: err.message })
  }
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.code, message: err.message })
  }
  const info = (typeof err === 'object' && err !== null ? err : {}) as { name?: unknown; type?: unknown; message?: unknown }
  if (info.name === 'MulterError') {
    return res.status(422).json({ error: 'validation_error', message: info.message })
  }
  if (info.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'bad_request', message: 'JSON inválido' })
  }
  console.log('erro inesperado', err)
  res.status(500).json({ error: 'internal_error', message: 'Erro interno' })
}
