import { fork, type ChildProcess } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { replaceAvailability } from '../availability.js'
import { openDatabase } from '../database.js'

const meetingTypeId = '00000000-0000-4000-8000-000000000001'
const payload = {
  meetingTypeId,
  startAt: '2027-01-01T09:00:00.000Z',
  expectedDurationMinutes: 30,
  guest: { name: 'Ада Лавлейс', phone: '+79991234567' },
}
const raceServerPath = fileURLToPath(
  new URL('./bookingRaceServer.ts', import.meta.url),
)

interface RaceServer {
  child: ChildProcess
  origin: string
}

let testDirectory: string
let servers: RaceServer[] = []

async function startServer(databasePath: string): Promise<RaceServer> {
  const child = fork(raceServerPath, [], {
    execArgv: ['--import', 'tsx'],
    env: { ...process.env, BOOKING_RACE_DATABASE: databasePath },
    stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
  })
  const port = await new Promise<number>((resolve, reject) => {
    const timeout = setTimeout(
      () => reject(new Error('HTTP race server startup timed out')),
      10_000,
    )
    child.once('error', reject)
    child.once('exit', (code) =>
      reject(new Error(`HTTP race server exited with ${code}`)),
    )
    child.on('message', (message) => {
      if (
        typeof message === 'object' &&
        message !== null &&
        'type' in message &&
        message.type === 'ready' &&
        'port' in message &&
        typeof message.port === 'number'
      ) {
        clearTimeout(timeout)
        resolve(message.port)
      }
    })
  })
  return { child, origin: `http://127.0.0.1:${port}` }
}

async function stopServer({ child }: RaceServer) {
  if (child.exitCode !== null) return
  const exited = new Promise<void>((resolve) =>
    child.once('exit', () => resolve()),
  )
  child.send('stop')
  await Promise.race([
    exited,
    new Promise<void>((resolve) => {
      setTimeout(() => {
        child.kill()
        resolve()
      }, 5_000).unref()
    }),
  ])
}

afterEach(async () => {
  await Promise.all(servers.map(stopServer))
  servers = []
  if (testDirectory) await rm(testDirectory, { recursive: true, force: true })
})

describe('POST /api/bookings independent HTTP processes', () => {
  it('после барьера готовности атомарно создаёт одну запись для одинаковых запросов', async () => {
    testDirectory = await mkdtemp(path.join(tmpdir(), 'call-calendar-race-'))
    const databasePath = path.join(testDirectory, 'calendar.sqlite')
    const database = openDatabase(databasePath)
    database
      .prepare(
        `INSERT INTO meeting_types (
          id, name, description, duration_minutes, status, created_at
        ) VALUES (?, ?, ?, ?, 'active', ?)`,
      )
      .run(
        meetingTypeId,
        'Знакомство',
        'Обсудим задачу.',
        30,
        Date.parse('2026-01-01T00:00:00.000Z'),
      )
    replaceAvailability(database, {
      timeZone: 'UTC',
      weeklyWorkingHours: [{ weekday: 5, startMinute: 540, endMinute: 720 }],
      unavailabilityPeriods: [],
    })
    database.close()

    servers = await Promise.all([
      startServer(databasePath),
      startServer(databasePath),
    ])
    const responses = await Promise.all(
      servers.map(({ origin }) =>
        fetch(`${origin}/api/bookings`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Idempotency-Key': 'shared-race-key',
          },
          body: JSON.stringify(payload),
        }),
      ),
    )
    expect(responses.map((response) => response.status).sort()).toEqual([
      200, 201,
    ])
    const confirmations = await Promise.all(
      responses.map((response) => response.json()),
    )
    expect(confirmations[0].booking).toEqual(confirmations[1].booking)
    expect(confirmations[0].confirmationToken).not.toBe(
      confirmations[1].confirmationToken,
    )

    for (const { confirmationToken } of confirmations) {
      const confirmation = await fetch(
        `${servers[0].origin}/api/confirmations/${confirmationToken}`,
      )
      expect(confirmation.status).toBe(200)
    }

    const stored = openDatabase(databasePath)
    expect(
      stored.prepare('SELECT COUNT(*) AS count FROM bookings').get(),
    ).toEqual({ count: 1 })
    expect(
      stored.prepare('SELECT COUNT(*) AS count FROM idempotency_records').get(),
    ).toEqual({ count: 1 })
    expect(
      stored.prepare('SELECT COUNT(*) AS count FROM confirmation_tokens').get(),
    ).toEqual({ count: 2 })
    stored.close()
  }, 15_000)
})
