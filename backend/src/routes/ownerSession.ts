import { verify } from '@node-rs/argon2'
import type { FastifyInstance } from 'fastify'
import {
  absoluteSessionLifetime,
  clearedSessionCookie,
  createCsrfToken,
  createSessionId,
  hashSessionId,
  idleSessionLifetime,
  sessionCookie,
  type OwnerContext,
} from '../ownerAuth.js'

export async function ownerSessionRoutes(
  app: FastifyInstance,
  context: OwnerContext,
) {
  const { database, owner, now } = context

  if (owner) {
    const settings = database
      .prepare('SELECT password_hash FROM owner_settings WHERE id = 1')
      .get() as { password_hash: string | null }
    if (settings.password_hash !== owner.passwordHash) {
      database.exec('BEGIN IMMEDIATE')
      try {
        database
          .prepare(
            'UPDATE owner_settings SET password_hash = ?, updated_at = ? WHERE id = 1',
          )
          .run(owner.passwordHash, now())
        database.prepare('DELETE FROM owner_sessions').run()
        database.exec('COMMIT')
      } catch (error) {
        database.exec('ROLLBACK')
        throw error
      }
    }
  }

  const cleanupExpiredSessions = () => {
    try {
      const timestamp = now()
      database
        .prepare(
          `DELETE FROM owner_sessions
           WHERE absolute_expires_at < ? OR last_seen_at + ? < ?`,
        )
        .run(timestamp, idleSessionLifetime, timestamp)
    } catch (error) {
      app.log.error({ err: error }, 'Owner session cleanup failed')
    }
  }
  cleanupExpiredSessions()
  const cleanupTimer = setInterval(cleanupExpiredSessions, 60 * 60 * 1000)
  cleanupTimer.unref()
  app.addHook('onClose', async () => {
    clearInterval(cleanupTimer)
  })

  interface LoginAttempts {
    failures: number
    windowStartedAt: number
    blockedUntil: number
  }
  const loginAttempts = new Map<string, LoginAttempts>()
  const attemptKeys = (login: string, ip: string) => [
    `login:${login}`,
    `ip:${ip}`,
  ]
  const retryAfter = (keys: string[]) => {
    const blockedUntil = Math.max(
      0,
      ...keys.map((key) => loginAttempts.get(key)?.blockedUntil ?? 0),
    )
    return Math.ceil((blockedUntil - now()) / 1000)
  }
  const recordFailure = (keys: string[]) => {
    const timestamp = now()
    for (const key of keys) {
      const previous = loginAttempts.get(key)
      const attempts =
        !previous || timestamp - previous.windowStartedAt >= 15 * 60 * 1000
          ? { failures: 0, windowStartedAt: timestamp, blockedUntil: 0 }
          : previous
      attempts.failures += 1
      if (attempts.failures >= 5) {
        const delaySeconds = Math.min(2 ** (attempts.failures - 5), 15 * 60)
        attempts.blockedUntil = timestamp + delaySeconds * 1000
      }
      loginAttempts.set(key, attempts)
    }
  }

  app.get('/api/owner/session', async (request) => {
    return {
      login: owner!.login,
      csrfToken: createCsrfToken(
        request.ownerSession!.idHash,
        owner!.csrfSecret,
      ),
    }
  })

  app.delete('/api/owner/session', async (request, reply) => {
    database
      .prepare('DELETE FROM owner_sessions WHERE id_hash = ?')
      .run(request.ownerSession!.idHash)
    reply.header('Set-Cookie', clearedSessionCookie(context.secureCookies))
    reply.code(204).send()
  })

  app.post(
    '/api/owner/session',
    {
      schema: {
        body: {
          type: 'object',
          properties: {
            login: { type: 'string', minLength: 1, maxLength: 254 },
            password: { type: 'string', minLength: 1, maxLength: 128 },
          },
          required: ['login', 'password'],
          additionalProperties: false,
        },
      },
    },
    async (request, reply) => {
      const credentials = request.body as { login: string; password: string }
      const keys = attemptKeys(credentials.login, request.ip)
      const retryAfterSeconds = retryAfter(keys)
      if (retryAfterSeconds > 0) {
        reply.header('Retry-After', retryAfterSeconds)
        reply.code(429).send({
          error: {
            code: 'RATE_LIMITED',
            message: 'Слишком много попыток входа. Повторите позже',
          },
        })
        return
      }

      const passwordMatches =
        owner!.passwordHash.startsWith('$argon2id$') &&
        (await verify(owner!.passwordHash, credentials.password))
      if (credentials.login !== owner!.login || !passwordMatches) {
        recordFailure(keys)
        reply.code(401).send({
          error: {
            code: 'INVALID_CREDENTIALS',
            message: 'Неверный логин или пароль',
          },
        })
        return
      }

      const sessionId = createSessionId()
      for (const key of keys) loginAttempts.delete(key)
      const idHash = hashSessionId(sessionId)
      const createdAt = now()
      database.exec('BEGIN IMMEDIATE')
      try {
        database
          .prepare(
            `INSERT INTO owner_sessions (
              id_hash, created_at, absolute_expires_at, last_seen_at
            ) VALUES (?, ?, ?, ?)`,
          )
          .run(
            idHash,
            createdAt,
            createdAt + absoluteSessionLifetime,
            createdAt,
          )
        database.exec('COMMIT')
      } catch (error) {
        database.exec('ROLLBACK')
        throw error
      }

      reply.header(
        'Set-Cookie',
        sessionCookie(sessionId, context.secureCookies),
      )
      return {
        login: owner!.login,
        csrfToken: createCsrfToken(idHash, owner!.csrfSecret),
      }
    },
  )
}
