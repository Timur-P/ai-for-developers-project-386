import { randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'

export interface AvailabilityInput {
  timeZone: string
  weeklyWorkingHours: {
    weekday: number
    startMinute: number
    endMinute: number
  }[]
  unavailabilityPeriods: []
}

export interface Availability {
  timeZone: string
  weeklyWorkingHours: {
    id: string
    weekday: number
    startMinute: number
    endMinute: number
  }[]
  unavailabilityPeriods: []
}

interface WeeklyWorkingHoursRow {
  id: string
  weekday: number
  start_minute: number
  end_minute: number
}

export function readAvailability(database: DatabaseSync): Availability {
  const settings = database
    .prepare('SELECT time_zone FROM owner_settings WHERE id = 1')
    .get() as { time_zone: string }
  const weeklyWorkingHours = database
    .prepare(
      `SELECT id, weekday, start_minute, end_minute
       FROM weekly_working_hours
       ORDER BY weekday, start_minute, end_minute, id`,
    )
    .all() as unknown as WeeklyWorkingHoursRow[]

  return {
    timeZone: settings.time_zone,
    weeklyWorkingHours: weeklyWorkingHours.map((interval) => ({
      id: interval.id,
      weekday: interval.weekday,
      startMinute: interval.start_minute,
      endMinute: interval.end_minute,
    })),
    unavailabilityPeriods: [],
  }
}

export interface AvailabilityFieldError {
  field: string
  message: string
}

export function validateAvailability(input: AvailabilityInput) {
  const fieldErrors: AvailabilityFieldError[] = []
  if (!/^[A-Za-z][A-Za-z0-9_+-]*(?:\/[A-Za-z0-9_+-]+)*$/.test(input.timeZone)) {
    fieldErrors.push({
      field: 'timeZone',
      message: 'Выберите существующий часовой пояс IANA',
    })
  } else {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: input.timeZone }).format(0)
    } catch {
      fieldErrors.push({
        field: 'timeZone',
        message: 'Выберите существующий часовой пояс IANA',
      })
    }
  }

  input.weeklyWorkingHours.forEach((interval, index) => {
    if (interval.startMinute >= interval.endMinute) {
      fieldErrors.push({
        field: `weeklyWorkingHours.${index}.endMinute`,
        message: 'Начало должно быть раньше окончания',
      })
    }
  })

  for (let index = 0; index < input.weeklyWorkingHours.length; index += 1) {
    const interval = input.weeklyWorkingHours[index]
    for (
      let otherIndex = index + 1;
      otherIndex < input.weeklyWorkingHours.length;
      otherIndex += 1
    ) {
      const other = input.weeklyWorkingHours[otherIndex]
      if (
        interval.weekday === other.weekday &&
        interval.startMinute < other.endMinute &&
        other.startMinute < interval.endMinute
      ) {
        const message = 'Рабочие интервалы одного дня не должны пересекаться'
        fieldErrors.push({
          field: `weeklyWorkingHours.${index}`,
          message,
        })
        fieldErrors.push({
          field: `weeklyWorkingHours.${otherIndex}`,
          message,
        })
      }
    }
  }

  if (input.unavailabilityPeriods.length > 0) {
    fieldErrors.push({
      field: 'unavailabilityPeriods',
      message: 'Разовые периоды недоступности пока не поддерживаются',
    })
  }
  return fieldErrors
}

export function replaceAvailability(
  database: DatabaseSync,
  input: AvailabilityInput,
  now = Date.now(),
) {
  database.exec('BEGIN IMMEDIATE')
  try {
    database
      .prepare(
        'UPDATE owner_settings SET time_zone = ?, updated_at = ? WHERE id = 1',
      )
      .run(input.timeZone, now)
    database.prepare('DELETE FROM weekly_working_hours').run()
    const insert = database.prepare(
      `INSERT INTO weekly_working_hours (
        id, weekday, start_minute, end_minute
      ) VALUES (?, ?, ?, ?)`,
    )
    for (const interval of input.weeklyWorkingHours) {
      insert.run(
        randomUUID(),
        interval.weekday,
        interval.startMinute,
        interval.endMinute,
      )
    }
    database.exec('COMMIT')
  } catch (error) {
    database.exec('ROLLBACK')
    throw error
  }
  return readAvailability(database)
}
