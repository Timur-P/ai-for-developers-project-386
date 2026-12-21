import createClient from 'openapi-fetch'
import type { paths } from './api'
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
