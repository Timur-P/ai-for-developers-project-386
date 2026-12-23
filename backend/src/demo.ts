import type { DatabaseSync } from 'node:sqlite'
import { runWriterTransaction } from './writer.js'

const meetingTypes = [
  {
    id: '00000000-0000-4000-8000-000000000201',
    name: 'Знакомство',
    description: 'Короткая демонстрационная встреча для проверки записи гостя.',
    durationMinutes: 30,
  },
  {
    id: '00000000-0000-4000-8000-000000000202',
    name: 'Консультация',
    description: 'Длинный тип встречи для проверки запрета пересечения слотов.',
    durationMinutes: 60,
  },
]

export function seedDemoData(database: DatabaseSync) {
  return runWriterTransaction(database, () => {
    const existing = database
      .prepare(
        `SELECT
           (SELECT COUNT(*) FROM meeting_types) AS meeting_types,
           (SELECT COUNT(*) FROM weekly_working_hours) AS working_hours`,
      )
      .get() as { meeting_types: number; working_hours: number }
    if (existing.meeting_types > 0 || existing.working_hours > 0) return false

    const createdAt = Date.parse('2026-01-01T00:00:00.000Z')
    const insertMeetingType = database.prepare(
      `INSERT INTO meeting_types (
        id, name, description, duration_minutes, status, created_at
      ) VALUES (?, ?, ?, ?, 'active', ?)`,
    )
    for (const meetingType of meetingTypes) {
      insertMeetingType.run(
        meetingType.id,
        meetingType.name,
        meetingType.description,
        meetingType.durationMinutes,
        createdAt,
      )
    }

    const insertWorkingHours = database.prepare(
      `INSERT INTO weekly_working_hours (
        id, weekday, start_minute, end_minute
      ) VALUES (?, ?, ?, ?)`,
    )
    for (let weekday = 0; weekday <= 6; weekday += 1) {
      insertWorkingHours.run(
        `00000000-0000-4000-8000-0000000003${weekday.toString().padStart(2, '0')}`,
        weekday,
        9 * 60,
        18 * 60,
      )
    }
    database
      .prepare(
        'UPDATE owner_settings SET time_zone = ?, updated_at = ? WHERE id = 1',
      )
      .run('UTC', createdAt)
    return true
  })
}
