import {
  archiveOwnerMeetingType as archiveOwnerMeetingTypeOperation,
  createBooking as createBookingOperation,
  createOwnerMeetingType as createOwnerMeetingTypeOperation,
  createOwnerSession,
  deleteOwnerMeetingType as deleteOwnerMeetingTypeOperation,
  deleteOwnerSession,
  getConfirmation as getConfirmationOperation,
  getMeetingType as getMeetingTypeOperation,
  getMeetingTypeSlots as getMeetingTypeSlotsOperation,
  getOwnerAvailability as getOwnerAvailabilityOperation,
  getOwnerMeetingType as getOwnerMeetingTypeOperation,
  getOwnerSession as getOwnerSessionOperation,
  listMeetingTypes,
  listOwnerBookings,
  listOwnerMeetingTypes,
  replaceOwnerAvailability as replaceOwnerAvailabilityOperation,
  restoreOwnerMeetingType as restoreOwnerMeetingTypeOperation,
  updateOwnerMeetingType as updateOwnerMeetingTypeOperation,
  updateOwnerPassword,
} from './generated/sdk.gen'
import type {
  Availability,
  AvailabilityInput,
  AvailableSlots,
  BookingConfirmation,
  CreateBooking,
  ErrorCode,
  ErrorDetails,
  FieldError,
  OwnerBooking,
  OwnerBookingCollection,
  OwnerPassword,
  OwnerSession,
  PublicBooking,
} from './generated/types.gen'
import type {
  MeetingType,
  OwnerMeetingType,
  OwnerMeetingTypeInput,
  OwnerMeetingTypeUpdate,
} from '../meetingTypes'

export async function getMeetingTypes(): Promise<MeetingType[]> {
  const { data, error } = await listMeetingTypes()

  if (error || !data) {
    throw new Error('Failed to load meeting types')
  }

  return data.items
}

export type { AvailableSlots }
export type CreateBookingInput = CreateBooking
export type { BookingConfirmation, PublicBooking }

export async function getConfirmation(token: string): Promise<PublicBooking> {
  const { data, error, response } = await getConfirmationOperation({
    path: { token },
  })
  if (error || !data) throw apiError(response?.status ?? 0, error)
  return data
}

export async function createBooking(
  idempotencyKey: string,
  input: CreateBookingInput,
): Promise<BookingConfirmation> {
  const { data, error, response } = await createBookingOperation({
    headers: { 'Idempotency-Key': idempotencyKey },
    body: input,
  })
  if (error || !data) throw apiError(response?.status ?? 0, error, response)
  return data
}

export async function getMeetingType(id: string): Promise<MeetingType> {
  const { data, error, response } = await getMeetingTypeOperation({
    path: { meetingTypeId: id },
  })
  if (error || !data) throw apiError(response?.status ?? 0, error)
  return data
}

export async function getMeetingTypeSlots(
  meetingTypeId: string,
  timeZone: string,
): Promise<AvailableSlots> {
  const { data, error, response } = await getMeetingTypeSlotsOperation({
    path: { meetingTypeId },
    query: { timeZone },
  })
  if (error || !data) throw apiError(response?.status ?? 0, error)
  return data
}

export type { OwnerSession, Availability, AvailabilityInput }
export type { OwnerBooking, OwnerBookingCollection }
export type OwnerBookingView = 'upcoming' | 'past'

export async function getOwnerBookings(
  view: OwnerBookingView,
  cursor?: string,
): Promise<OwnerBookingCollection> {
  const { data, error, response } = await listOwnerBookings({
    query: { view, ...(cursor ? { cursor } : {}) },
  })
  if (error || !data) throw apiError(response?.status ?? 0, error)
  return data
}

export async function getOwnerAvailability(): Promise<Availability> {
  const { data, error, response } = await getOwnerAvailabilityOperation()
  if (error || !data) throw apiError(response?.status ?? 0, error)
  return data
}

export async function replaceOwnerAvailability(
  csrfToken: string,
  availability: AvailabilityInput,
): Promise<Availability> {
  const { data, error, response } = await replaceOwnerAvailabilityOperation({
    headers: {
      Origin: window.location.origin,
      'X-CSRF-Token': csrfToken,
    },
    body: availability,
  })
  if (error || !data) throw apiError(response?.status ?? 0, error)
  return data
}

export async function getOwnerMeetingTypes(
  status: 'active' | 'archived',
): Promise<OwnerMeetingType[]> {
  const { data, error, response } = await listOwnerMeetingTypes({
    query: { status },
  })
  if (error || !data) throw apiError(response?.status ?? 0, error)
  return data.items
}

export async function getOwnerMeetingType(
  id: string,
): Promise<OwnerMeetingType> {
  const { data, error, response } = await getOwnerMeetingTypeOperation({
    path: { id },
  })
  if (error || !data) throw apiError(response?.status ?? 0, error)
  return data
}

export async function updateOwnerMeetingType(
  id: string,
  input: OwnerMeetingTypeUpdate,
  csrfToken: string,
): Promise<OwnerMeetingType> {
  const { data, error, response } = await updateOwnerMeetingTypeOperation({
    path: { id },
    headers: { Origin: window.location.origin, 'X-CSRF-Token': csrfToken },
    body: input,
  })
  if (error || !data) throw apiError(response?.status ?? 0, error)
  return data
}

export async function archiveOwnerMeetingType(
  id: string,
  csrfToken: string,
): Promise<OwnerMeetingType> {
  const { data, error, response } = await archiveOwnerMeetingTypeOperation({
    path: { id },
    headers: { Origin: window.location.origin, 'X-CSRF-Token': csrfToken },
  })
  if (error || !data) throw apiError(response?.status ?? 0, error)
  return data
}

export async function restoreOwnerMeetingType(
  id: string,
  csrfToken: string,
): Promise<OwnerMeetingType> {
  const { data, error, response } = await restoreOwnerMeetingTypeOperation({
    path: { id },
    headers: { Origin: window.location.origin, 'X-CSRF-Token': csrfToken },
  })
  if (error || !data) throw apiError(response?.status ?? 0, error)
  return data
}

export async function deleteOwnerMeetingType(
  id: string,
  csrfToken: string,
): Promise<void> {
  const { error, response } = await deleteOwnerMeetingTypeOperation({
    path: { id },
    headers: { Origin: window.location.origin, 'X-CSRF-Token': csrfToken },
  })
  if (error) throw apiError(response?.status ?? 0, error)
}

export async function createOwnerMeetingType(
  input: OwnerMeetingTypeInput,
  csrfToken: string,
): Promise<OwnerMeetingType> {
  const { data, error, response } = await createOwnerMeetingTypeOperation({
    headers: { Origin: window.location.origin, 'X-CSRF-Token': csrfToken },
    body: input,
  })
  if (error || !data) throw apiError(response?.status ?? 0, error)
  return data
}

export class OwnerApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly fieldErrors: FieldError[] = [],
    public readonly code?: ErrorCode,
    public readonly retryAfter?: number,
  ) {
    super(message)
  }
}

function apiError(status: number, error: unknown, response?: Response) {
  const retryAfterHeader = response?.headers.get('Retry-After')
  const parsedRetryAfter = retryAfterHeader
    ? Number(retryAfterHeader)
    : undefined
  const retryAfter =
    parsedRetryAfter !== undefined &&
    Number.isFinite(parsedRetryAfter) &&
    parsedRetryAfter >= 0
      ? parsedRetryAfter
      : undefined
  const details =
    typeof error === 'object' &&
    error !== null &&
    'error' in error &&
    typeof error.error === 'object' &&
    error.error !== null
      ? (error.error as ErrorDetails)
      : undefined
  return new OwnerApiError(
    status,
    typeof details?.message === 'string'
      ? details.message
      : 'Не удалось выполнить запрос',
    Array.isArray(details?.fieldErrors) ? details.fieldErrors : [],
    details?.code,
    retryAfter,
  )
}

export async function getOwnerSession(): Promise<OwnerSession> {
  const { data, error, response } = await getOwnerSessionOperation()
  if (error || !data) throw apiError(response?.status ?? 0, error)
  return data
}

export async function loginOwner(
  login: string,
  password: string,
): Promise<OwnerSession> {
  const { data, error, response } = await createOwnerSession({
    headers: { Origin: window.location.origin },
    body: { login, password },
  })
  if (error || !data) throw apiError(response?.status ?? 0, error)
  return data
}

export async function changeOwnerPassword(
  currentPassword: string,
  newPassword: string,
  csrfToken: string,
): Promise<OwnerPassword> {
  const { data, error, response } = await updateOwnerPassword({
    headers: {
      Origin: window.location.origin,
      'X-CSRF-Token': csrfToken,
    },
    body: { currentPassword, newPassword },
  })
  if (error || !data) throw apiError(response?.status ?? 0, error)
  return data
}

export async function logoutOwner(csrfToken: string): Promise<void> {
  const { error, response } = await deleteOwnerSession({
    headers: {
      Origin: window.location.origin,
      'X-CSRF-Token': csrfToken,
    },
  })
  if (error) throw apiError(response?.status ?? 0, error)
}
