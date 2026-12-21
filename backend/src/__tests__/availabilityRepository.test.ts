import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  readAvailability,
  replaceAvailability,
  type AvailabilityInput,
} from '../availability.js'
import { openDatabase } from '../database.js'

let testDirectory: string
let databasePath: string

beforeEach(async () => {
  testDirectory = await mkdtemp(path.join(tmpdir(), 'call-calendar-'))
  databasePath = path.join(testDirectory, 'calendar.sqlite')
})

afterEach(async () => {
  await rm(testDirectory, { recursive: true, force: true })
})

const initial: AvailabilityInput = {
  timeZone: 'Europe/Moscow',
  weeklyWorkingHours: [
    { weekday: 1, startMinute: 540, endMinute: 720 },
    { weekday: 1, startMinute: 780, endMinute: 1080 },
  ],
  unavailabilityPeriods: [
    {
      startAt: '2027-01-01T09:00:00.000Z',
      endAt: '2027-01-01T10:00:00.000Z',
    },
  ],
}

describe('Availability repository', () => {
  it('откатывает зону, расписание и недоступность при сбое полной замены', () => {
    const database = openDatabase(databasePath)
    replaceAvailability(database, initial, 1000)
    const before = readAvailability(database)
    database.exec(`
      CREATE TRIGGER reject_second_unavailability_period
      BEFORE INSERT ON unavailability_periods
      WHEN (SELECT COUNT(*) FROM unavailability_periods) >= 1
      BEGIN
        SELECT RAISE(ABORT, 'forced availability failure');
      END;
    `)

    expect(() =>
      replaceAvailability(
        database,
        {
          timeZone: 'America/New_York',
          weeklyWorkingHours: [
            { weekday: 2, startMinute: 0, endMinute: 600 },
            { weekday: 2, startMinute: 600, endMinute: 1440 },
          ],
          unavailabilityPeriods: [
            {
              startAt: '2027-02-01T09:00:00.000Z',
              endAt: '2027-02-01T10:00:00.000Z',
            },
            {
              startAt: '2027-02-01T09:30:00.000Z',
              endAt: '2027-02-01T11:00:00.000Z',
            },
          ],
        },
        2000,
      ),
    ).toThrow()

    expect(readAvailability(database)).toEqual(before)
    database.close()
  })

  it('не затрагивает существующие бронирования при полной замене', () => {
    const database = openDatabase(databasePath)
    database.exec(`
      CREATE TABLE bookings (
        id TEXT PRIMARY KEY,
        starts_at INTEGER NOT NULL,
        ends_at INTEGER NOT NULL
      );
      INSERT INTO bookings (id, starts_at, ends_at)
      VALUES ('booking-1', 1799990000000, 1799993600000);
    `)

    replaceAvailability(database, initial)

    expect(
      database.prepare('SELECT id, starts_at, ends_at FROM bookings').all(),
    ).toEqual([
      {
        id: 'booking-1',
        starts_at: 1799990000000,
        ends_at: 1799993600000,
      },
    ])
    database.close()
  })
})
