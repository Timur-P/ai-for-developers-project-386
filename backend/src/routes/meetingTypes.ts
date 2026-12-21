import type { FastifyInstance } from 'fastify'
import type { DatabaseSync } from 'node:sqlite'

interface MeetingTypeRow {
  id: string
  name: string
  description: string
  duration_minutes: number
  created_at: number
}

export async function meetingTypeRoutes(
  app: FastifyInstance,
  database: DatabaseSync,
) {
  app.get(
    '/api/meeting-types',
    {
      schema: {
        querystring: {
          type: 'object',
          properties: {},
          additionalProperties: false,
        },
      },
    },
    async () => {
      const meetingTypes = database
        .prepare(
          `
        SELECT id, name, description, duration_minutes, created_at
        FROM meeting_types
        WHERE status = 'active'
        ORDER BY created_at, id
      `,
        )
        .all() as unknown as MeetingTypeRow[]

      return {
        items: meetingTypes.map((meetingType) => ({
          id: meetingType.id,
          name: meetingType.name,
          description: meetingType.description,
          durationMinutes: meetingType.duration_minutes,
          createdAt: new Date(meetingType.created_at).toISOString(),
          hasAvailableSlots: false,
        })),
      }
    },
  )
}
