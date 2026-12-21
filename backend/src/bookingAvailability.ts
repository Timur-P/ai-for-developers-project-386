import type { DatabaseSync } from 'node:sqlite'

interface BookingIntervalRow {
  starts_at: number
  ends_at: number
}

export function readBookingIntervals(database: DatabaseSync) {
  const bookingsTable = database
    .prepare(
      "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'bookings'",
    )
    .get()
  if (!bookingsTable) return []

  const rows = database
    .prepare(
      `SELECT starts_at, ends_at FROM bookings
       ORDER BY starts_at, ends_at`,
    )
    .all() as unknown as BookingIntervalRow[]
  return rows.map((row) => ({
    startAt: new Date(row.starts_at).toISOString(),
    endAt: new Date(row.ends_at).toISOString(),
  }))
}
