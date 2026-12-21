export type OwnerBookingView = 'upcoming' | 'past'

export interface OwnerBookingCursor {
  view: OwnerBookingView
  startAt: number
  id: string
}

export class InvalidOwnerBookingCursor extends Error {}

export function encodeOwnerBookingCursor(cursor: OwnerBookingCursor) {
  return Buffer.from(
    JSON.stringify({
      version: 1,
      view: cursor.view,
      startAt: cursor.startAt,
      id: cursor.id,
    }),
  ).toString('base64url')
}

export function decodeOwnerBookingCursor(
  value: string,
  view: OwnerBookingView,
): OwnerBookingCursor {
  try {
    const parsed: unknown = JSON.parse(
      Buffer.from(value, 'base64url').toString(),
    )
    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      !('version' in parsed) ||
      parsed.version !== 1 ||
      !('view' in parsed) ||
      parsed.view !== view ||
      !('startAt' in parsed) ||
      typeof parsed.startAt !== 'number' ||
      !Number.isSafeInteger(parsed.startAt) ||
      parsed.startAt < 0 ||
      !('id' in parsed) ||
      typeof parsed.id !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        parsed.id,
      )
    ) {
      throw new InvalidOwnerBookingCursor()
    }
    return { view, startAt: parsed.startAt, id: parsed.id }
  } catch {
    throw new InvalidOwnerBookingCursor()
  }
}
