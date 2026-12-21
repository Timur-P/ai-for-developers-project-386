import createClient from 'openapi-fetch'
import type { components, paths } from './api'
import type { MeetingType } from '../meetingTypes'

export const client = createClient<paths>({
  baseUrl: import.meta.env.VITE_API_URL || window.location.origin,
  credentials: 'include',
})

export async function getMeetingTypes(): Promise<MeetingType[]> {
  const { data, error } = await client.GET('/api/meeting-types')

  if (error || !data) {
    throw new Error('Failed to load meeting types')
  }

  return data.items
}

export type OwnerSession = components['schemas']['OwnerSession']

export class OwnerApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

function apiError(status: number, error: unknown) {
  const message =
    typeof error === 'object' &&
    error !== null &&
    'error' in error &&
    typeof error.error === 'object' &&
    error.error !== null &&
    'message' in error.error &&
    typeof error.error.message === 'string'
      ? error.error.message
      : 'Не удалось выполнить запрос'
  return new OwnerApiError(status, message)
}

export async function getOwnerSession(): Promise<OwnerSession> {
  const { data, error, response } = await client.GET('/api/owner/session')
  if (error || !data) throw apiError(response.status, error)
  return data
}

export async function loginOwner(
  login: string,
  password: string,
): Promise<OwnerSession> {
  const { data, error, response } = await client.POST('/api/owner/session', {
    params: { header: { Origin: window.location.origin } },
    body: { login, password },
  })
  if (error || !data) throw apiError(response.status, error)
  return data
}

export async function changeOwnerPassword(
  currentPassword: string,
  newPassword: string,
  csrfToken: string,
): Promise<components['schemas']['OwnerPassword']> {
  const { data, error, response } = await client.PUT('/api/owner/password', {
    params: {
      header: {
        Origin: window.location.origin,
        'X-CSRF-Token': csrfToken,
      },
    },
    body: { currentPassword, newPassword },
  })
  if (error || !data) throw apiError(response.status, error)
  return data
}

export async function logoutOwner(csrfToken: string): Promise<void> {
  const { error, response } = await client.DELETE('/api/owner/session', {
    params: {
      header: {
        Origin: window.location.origin,
        'X-CSRF-Token': csrfToken,
      },
    },
  })
  if (error) throw apiError(response.status, error)
}
