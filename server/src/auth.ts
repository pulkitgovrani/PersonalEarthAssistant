import type { Request, Response, NextFunction } from 'express'
import { createRemoteJWKSet, jwtVerify } from 'jose'

const AUTH0_DOMAIN = process.env.AUTH0_DOMAIN
const AUTH0_AUDIENCE = process.env.AUTH0_AUDIENCE

if (!AUTH0_DOMAIN || !AUTH0_AUDIENCE) {
  console.warn(
    'AUTH0_DOMAIN or AUTH0_AUDIENCE missing — /api/* will reject until set.',
  )
}

const issuer = AUTH0_DOMAIN
  ? `https://${AUTH0_DOMAIN.replace(/^https?:\/\//, '').replace(/\/$/, '')}/`
  : ''

const JWKS = AUTH0_DOMAIN
  ? createRemoteJWKSet(
      new URL(
        `https://${AUTH0_DOMAIN.replace(/^https?:\/\//, '').replace(/\/$/, '')}/.well-known/jwks.json`,
      ),
    )
  : null

export type AuthedUser = { sub: string; email?: string }

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    if (!JWKS || !AUTH0_AUDIENCE) {
      return res.status(500).json({ error: 'Server auth is not configured' })
    }
    const header = req.headers.authorization
    const token = header?.startsWith('Bearer ') ? header.slice(7) : null
    if (!token) {
      return res.status(401).json({ error: 'Missing bearer token' })
    }
    const { payload } = await jwtVerify(token, JWKS, {
      issuer,
      audience: AUTH0_AUDIENCE,
    })
    const sub = typeof payload.sub === 'string' ? payload.sub : null
    if (!sub) {
      return res.status(401).json({ error: 'Invalid token (no sub)' })
    }
    const email =
      typeof payload.email === 'string'
        ? payload.email
        : typeof payload['https://personal-earth/email'] === 'string'
          ? (payload['https://personal-earth/email'] as string)
          : undefined
    req.user = { sub, email }
    next()
  } catch (e) {
    console.error('JWT verify failed', e)
    return res.status(401).json({ error: 'Invalid or expired token' })
  }
}
