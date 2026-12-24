import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Algorithm, hashSync } from '@node-rs/argon2'
import type { FastifyInstance } from 'fastify'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildApp } from '../app.js'

const origin = 'http://localhost:5173'
const login = 'demo-owner'
const password = 'call-calendar-demo-2026'

let app: FastifyInstance | undefined
let testDirectory: string
let databasePath: string

beforeEach(async () => {
  testDirectory = await mkdtemp(path.join(tmpdir(), 'call-calendar-demo-'))
  databasePath = path.join(testDirectory, 'calendar.sqlite')
})

afterEach(async () => {
  await app?.close()
  app = undefined
  await rm(testDirectory, { recursive: true, force: true })
})

async function createApp() {
  app = await buildApp({
    databasePath,
    logger: false,
    demo: true,
    now: () => Date.parse('2027-01-01T08:00:00.000Z'),
    owner: {
      login,
      passwordHash: hashSync(password, { algorithm: Algorithm.Argon2id }),
      csrfSecret: 'demo-csrf-secret-with-at-least-256-bits',
      allowedOrigins: [origin],
    },
  })
  return app
}

describe('Деморежим публичного стенда', () => {
  it('однократно добавляет типы встреч и доступное время в пустую БД', async () => {
    await createApp()
    const catalog = await app!.inject({
      method: 'GET',
      url: '/api/meeting-types',
    })

    expect(catalog.statusCode).toBe(200)
    expect(catalog.json().items).toEqual([
      expect.objectContaining({
        name: 'Знакомство',
        durationMinutes: 30,
        hasAvailableSlots: true,
      }),
      expect.objectContaining({
        name: 'Консультация',
        durationMinutes: 60,
        hasAvailableSlots: true,
      }),
    ])

    await app!.close()
    app = undefined
    await createApp()
    const restarted = await app!.inject({
      method: 'GET',
      url: '/api/meeting-types',
    })
    expect(restarted.json()).toEqual(catalog.json())
  })

  it('разрешает владельцу чтение и выход, но запрещает изменения', async () => {
    await createApp()
    const loginResponse = await app!.inject({
      method: 'POST',
      url: '/api/owner/session',
      headers: { origin },
      payload: { login, password },
    })
    expect(loginResponse.statusCode).toBe(200)
    const cookie = (loginResponse.headers['set-cookie'] as string).split(
      ';',
      1,
    )[0]
    const csrfToken = loginResponse.json().csrfToken as string
    const headers = { cookie, origin, 'x-csrf-token': csrfToken }

    const availability = await app!.inject({
      method: 'GET',
      url: '/api/owner/availability',
      headers: { cookie },
    })
    expect(availability.statusCode).toBe(200)
    expect(availability.json()).toMatchObject({
      timeZone: 'UTC',
      weeklyWorkingHours: Array.from({ length: 7 }, (_, weekday) =>
        expect.objectContaining({ weekday, startMinute: 540, endMinute: 1080 }),
      ),
    })

    for (const request of [
      {
        method: 'POST',
        url: '/api/owner/meeting-types',
        payload: {
          name: 'Новый тип',
          description: 'Изменение',
          durationMinutes: 30,
        },
      },
      {
        method: 'PUT',
        url: '/api/owner/availability',
        payload: {
          timeZone: 'UTC',
          weeklyWorkingHours: [],
          unavailabilityPeriods: [],
        },
      },
      {
        method: 'PUT',
        url: '/api/owner/password',
        payload: {
          currentPassword: password,
          newPassword: 'another-demo-password',
        },
      },
    ] as const) {
      const response = await app!.inject({ ...request, headers })
      expect(response.statusCode).toBe(403)
      expect(response.json().error.code).toBe('OWNER_READ_ONLY')
    }

    const logout = await app!.inject({
      method: 'DELETE',
      url: '/api/owner/session',
      headers,
    })
    expect(logout.statusCode).toBe(204)
  })

  it('не выполняет запрещённый обработчик после реального production HTTP-запроса', async () => {
    const productionOrigin = 'https://calendar.example'
    app = await buildApp({
      databasePath,
      logger: false,
      demo: true,
      nodeEnv: 'production',
      appOrigin: productionOrigin,
      trustProxy: true,
      owner: {
        login,
        passwordHash: hashSync(password, { algorithm: Algorithm.Argon2id }),
        csrfSecret: 'demo-csrf-secret-with-at-least-256-bits',
        allowedOrigins: [productionOrigin],
      },
    })
    const address = await app.listen({ port: 0, host: '127.0.0.1' })
    const requestHeaders = {
      origin: productionOrigin,
      'x-forwarded-proto': 'https',
      'content-type': 'application/json',
    }
    const loginResponse = await fetch(`${address}/api/owner/session`, {
      method: 'POST',
      headers: requestHeaders,
      body: JSON.stringify({ login, password }),
    })
    expect(loginResponse.status).toBe(200)
    const cookie = loginResponse.headers.get('set-cookie')!.split(';', 1)[0]
    const session = (await loginResponse.json()) as { csrfToken: string }

    const forbiddenName = 'Запрещённый production-тип'
    const response = await fetch(`${address}/api/owner/meeting-types`, {
      method: 'POST',
      headers: {
        ...requestHeaders,
        cookie,
        'x-csrf-token': session.csrfToken,
      },
      body: JSON.stringify({
        name: forbiddenName,
        description: 'Не должно попасть в БД',
        durationMinutes: 30,
      }),
    })

    expect(response.status).toBe(403)
    expect(await response.json()).toMatchObject({
      error: { code: 'OWNER_READ_ONLY' },
    })
    const catalog = await fetch(`${address}/api/meeting-types`, {
      headers: { 'x-forwarded-proto': 'https' },
    })
    const { items } = (await catalog.json()) as { items: { name: string }[] }
    expect(items.map((item) => item.name)).not.toContain(forbiddenName)
  })
})
