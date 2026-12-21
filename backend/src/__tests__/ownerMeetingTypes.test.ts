import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Algorithm, hashSync } from '@node-rs/argon2'
import type { FastifyInstance } from 'fastify'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildApp } from '../app.js'
import { openDatabase } from '../database.js'

const login = 'owner'
const password = 'correct horse battery staple'
const passwordHash = hashSync(password, { algorithm: Algorithm.Argon2id })
const origin = 'http://localhost:5173'
const initialNow = Date.parse('2026-01-01T00:00:00.000Z')

let app: FastifyInstance | undefined
let testDirectory: string
let databasePath: string
let now: number

beforeEach(async () => {
  testDirectory = await mkdtemp(path.join(tmpdir(), 'call-calendar-'))
  databasePath = path.join(testDirectory, 'calendar.sqlite')
  now = initialNow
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
    now: () => now,
    owner: {
      login,
      passwordHash,
      csrfSecret: 'test-csrf-secret-with-at-least-256-bits',
      allowedOrigins: [origin],
    },
  })
  return app
}

async function authenticate(target: FastifyInstance) {
  const response = await target.inject({
    method: 'POST',
    url: '/api/owner/session',
    headers: { origin },
    payload: { login, password },
  })
  expect(response.statusCode).toBe(200)
  return {
    cookie: (response.headers['set-cookie'] as string).split(';', 1)[0],
    csrfToken: response.json().csrfToken as string,
  }
}

describe('POST /api/owner/meeting-types', () => {
  it('создаёт активный тип после Unicode trim, сохраняет его и сразу показывает гостям', async () => {
    const currentApp = await createApp()
    const auth = await authenticate(currentApp)

    const response = await currentApp.inject({
      method: 'POST',
      url: '/api/owner/meeting-types',
      headers: {
        cookie: auth.cookie,
        origin,
        'x-csrf-token': auth.csrfToken,
      },
      payload: {
        name: '\u00a0 Знакомство \u2007',
        description: '\u202f Обсудим задачу и ответим на вопросы. \u3000',
        durationMinutes: 30,
      },
    })

    expect(response.statusCode).toBe(201)
    expect(response.headers['cache-control']).toBe('no-store')
    expect(response.json()).toEqual({
      id: expect.stringMatching(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
      ),
      name: 'Знакомство',
      description: 'Обсудим задачу и ответим на вопросы.',
      durationMinutes: 30,
      status: 'active',
      createdAt: '2026-01-01T00:00:00.000Z',
    })

    const catalog = await currentApp.inject({
      method: 'GET',
      url: '/api/meeting-types',
    })
    const { status, ...publicFields } = response.json()
    expect(status).toBe('active')
    expect(catalog.json().items).toEqual([
      {
        ...publicFields,
        hasAvailableSlots: false,
      },
    ])

    await currentApp.close()
    app = undefined
    const restarted = await createApp()
    const ownerTypes = await restarted.inject({
      method: 'GET',
      url: '/api/owner/meeting-types?status=active',
      headers: { cookie: auth.cookie },
    })
    expect(ownerTypes.statusCode).toBe(200)
    expect(ownerTypes.json()).toEqual({ items: [response.json()] })
  })

  it('возвращает ошибки полей после trim и принимает точные Unicode-границы', async () => {
    const app = await createApp()
    const auth = await authenticate(app)
    const request = (payload: unknown) =>
      app.inject({
        method: 'POST',
        url: '/api/owner/meeting-types',
        headers: {
          cookie: auth.cookie,
          origin,
          'x-csrf-token': auth.csrfToken,
        },
        payload: payload as Record<string, unknown>,
      })

    const invalid = await request({
      name: '\u00a0\u2007',
      description: 'x'.repeat(2001),
      durationMinutes: 4.5,
    })
    expect(invalid.statusCode).toBe(422)
    expect(invalid.json()).toEqual({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Проверьте поля формы',
        fieldErrors: [
          {
            field: 'name',
            message: 'Введите название длиной от 1 до 100 символов',
          },
          {
            field: 'description',
            message: 'Введите описание длиной от 1 до 2000 символов',
          },
          {
            field: 'durationMinutes',
            message: 'Введите целую длительность от 5 до 480 минут',
          },
        ],
      },
    })

    const boundaries = [
      {
        name: '😀'.repeat(100),
        description: 'ё'.repeat(2000),
        durationMinutes: 5,
      },
      {
        name: 'x'.repeat(100),
        description: '😀'.repeat(2000),
        durationMinutes: 480,
      },
    ]
    for (const payload of boundaries) {
      const response = await request(payload)
      expect(response.statusCode).toBe(201)
      expect(response.json().name).toBe(payload.name)
      expect(response.json().description).toBe(payload.description)
    }

    for (const payload of [
      { ...boundaries[1], name: '😀'.repeat(101) },
      { ...boundaries[1], description: '😀'.repeat(2001) },
      { ...boundaries[1], durationMinutes: 481 },
      { ...boundaries[1], durationMinutes: 5.5 },
    ]) {
      const response = await request(payload)
      expect(response.statusCode).toBe(422)
      expect(response.json().error.code).toBe('VALIDATION_ERROR')
    }
  })
})

describe('Защита owner meeting types', () => {
  it('требует сессию для чтения и Origin с CSRF для создания', async () => {
    const app = await createApp()
    const unauthenticatedRead = await app.inject({
      method: 'GET',
      url: '/api/owner/meeting-types',
    })
    expect(unauthenticatedRead.statusCode).toBe(401)
    expect(unauthenticatedRead.json().error.code).toBe('UNAUTHENTICATED')

    const unauthenticatedCreate = await app.inject({
      method: 'POST',
      url: '/api/owner/meeting-types',
      payload: { name: 'Звонок', description: 'Описание', durationMinutes: 30 },
    })
    expect(unauthenticatedCreate.statusCode).toBe(401)

    const auth = await authenticate(app)
    const validPayload = {
      name: 'Звонок',
      description: 'Описание',
      durationMinutes: 30,
    }
    const missingCsrf = await app.inject({
      method: 'POST',
      url: '/api/owner/meeting-types',
      headers: { cookie: auth.cookie, origin },
      payload: validPayload,
    })
    expect(missingCsrf.statusCode).toBe(403)
    expect(missingCsrf.json().error.code).toBe('CSRF_INVALID')

    const wrongOrigin = await app.inject({
      method: 'POST',
      url: '/api/owner/meeting-types',
      headers: {
        cookie: auth.cookie,
        origin: 'https://attacker.example',
        'x-csrf-token': auth.csrfToken,
      },
      payload: validPayload,
    })
    expect(wrongOrigin.statusCode).toBe(403)
    expect(wrongOrigin.json().error.code).toBe('CSRF_INVALID')

    const read = await app.inject({
      method: 'GET',
      url: '/api/owner/meeting-types',
      headers: { cookie: auth.cookie },
    })
    expect(read.statusCode).toBe(200)
    expect(read.json()).toEqual({ items: [] })
  })
})

describe('GET /api/owner/meeting-types', () => {
  it('фильтрует статус, сортирует по createdAt и id и разрешает одинаковые названия', async () => {
    const database = openDatabase(databasePath)
    database
      .prepare(
        `INSERT INTO meeting_types (
          id, name, description, duration_minutes, status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(
        '00000000-0000-4000-8000-000000000000',
        'Архивный',
        'Старый тип',
        15,
        'archived',
        initialNow - 1000,
      )
    database.close()
    const app = await createApp()
    const auth = await authenticate(app)
    const create = () =>
      app.inject({
        method: 'POST',
        url: '/api/owner/meeting-types',
        headers: {
          cookie: auth.cookie,
          origin,
          'x-csrf-token': auth.csrfToken,
        },
        payload: {
          name: 'Одинаковое название',
          description: 'Дубликаты разрешены',
          durationMinutes: 30,
        },
      })
    const first = (await create()).json()
    const second = (await create()).json()
    expect(first.id).not.toBe(second.id)

    const active = await app.inject({
      method: 'GET',
      url: '/api/owner/meeting-types?status=active',
      headers: { cookie: auth.cookie },
    })
    expect(active.statusCode).toBe(200)
    expect(active.json().items).toEqual(
      [first, second].sort((left, right) => left.id.localeCompare(right.id)),
    )

    const archived = await app.inject({
      method: 'GET',
      url: '/api/owner/meeting-types?status=archived',
      headers: { cookie: auth.cookie },
    })
    expect(archived.json()).toEqual({
      items: [
        {
          id: '00000000-0000-4000-8000-000000000000',
          name: 'Архивный',
          description: 'Старый тип',
          durationMinutes: 15,
          status: 'archived',
          createdAt: '2025-12-31T23:59:59.000Z',
        },
      ],
    })

    const invalidStatus = await app.inject({
      method: 'GET',
      url: '/api/owner/meeting-types?status=deleted',
      headers: { cookie: auth.cookie },
    })
    expect(invalidStatus.statusCode).toBe(400)
    expect(invalidStatus.json().error.code).toBe('INVALID_REQUEST')
  })
})
