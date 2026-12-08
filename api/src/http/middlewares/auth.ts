import { NextFunction, Request, Response } from 'express'
import jwt from 'jsonwebtoken'
import { authConfig } from '../../config/auth'
import { CurrentUser } from '../../domain/ticket'

const secret = authConfig.jwtSecret

export function signToken(user: { id: string; role: string }) {
  return jwt.sign({ sub: user.id, role: user.role }, secret, { expiresIn: '8h' })
}

// O usuário autenticado fica em res.locals.user; as rotas leem com currentUser(res).
export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'unauthorized', message: 'Token ausente' })
  }
  try {
    const payload = jwt.verify(header.slice(7), secret)
    if (typeof payload === 'string') throw new Error('payload inesperado')
    const user: CurrentUser = { id: payload.sub as string, role: payload.role }
    res.locals.user = user
    next()
  } catch {
    return res.status(401).json({ error: 'unauthorized', message: 'Token inválido' })
  }
}

export function currentUser(res: Response): CurrentUser {
  return res.locals.user
}

export function requireRole(...roles: string[]) {
  return (_req: Request, res: Response, next: NextFunction) => {
    const user: CurrentUser | undefined = res.locals.user
    if (!user || !roles.includes(user.role)) {
      return res.status(403).json({ error: 'forbidden', message: 'Sem permissão' })
    }
    next()
  }
}
