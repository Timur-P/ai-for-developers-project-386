import { randomUUID } from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import type { DatabaseSync } from 'node:sqlite'

interface MeetingTypeRow {
  id: string
  name: string
  description: string
  duration_minutes: number
  status: 'active' | 'archived'
  created_at: number
}

interface OwnerMeetingTypeContext {
  database: DatabaseSync
  now: () => number
}

function toOwnerMeetingType(row: MeetingTypeRow) {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    durationMinutes: row.duration_minutes,
    status: row.status,
    createdAt: new Date(row.created_at).toISOString(),
  }
}

export async function ownerMeetingTypeRoutes(
  app: FastifyInstance,
  { database, now }: OwnerMeetingTypeContext,
) {
  app.get(
    '/api/owner/meeting-types',
    {
      schema: {
        querystring: {
          type: 'object',
          properties: {
            status: { type: 'string', enum: ['active', 'archived'] },
          },
          additionalProperties: false,
        },
      },
    },
    async (request) => {
      const { status } = request.query as {
        status?: 'active' | 'archived'
      }
      const rows = database
        .prepare(
          `SELECT id, name, description, duration_minutes, status, created_at
           FROM meeting_types
           ${status ? 'WHERE status = ?' : ''}
           ORDER BY created_at, id`,
        )
        .all(...(status ? [status] : [])) as unknown as MeetingTypeRow[]
      return { items: rows.map(toOwnerMeetingType) }
    },
  )

  app.post(
    '/api/owner/meeting-types',
    {
      schema: {
        body: {
          type: 'object',
          properties: {
            name: { type: 'string' },
            description: { type: 'string' },
            durationMinutes: { type: 'number' },
          },
          required: ['name', 'description', 'durationMinutes'],
          additionalProperties: false,
        },
      },
    },
    async (request, reply) => {
      const input = request.body as {
        name: string
        description: string
        durationMinutes: number
      }
      const name = input.name.trim()
      const description = input.description.trim()
      const fieldErrors: { field: string; message: string }[] = []
      if ([...name].length < 1 || [...name].length > 100) {
        fieldErrors.push({
          field: 'name',
          message: 'Введите название длиной от 1 до 100 символов',
        })
      }
      if ([...description].length < 1 || [...description].length > 2000) {
        fieldErrors.push({
          field: 'description',
          message: 'Введите описание длиной от 1 до 2000 символов',
        })
      }
      if (
        !Number.isInteger(input.durationMinutes) ||
        input.durationMinutes < 5 ||
        input.durationMinutes > 480
      ) {
        fieldErrors.push({
          field: 'durationMinutes',
          message: 'Введите целую длительность от 5 до 480 минут',
        })
      }
      if (fieldErrors.length > 0) {
        reply.code(422).send({
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Проверьте поля формы',
            fieldErrors,
          },
        })
        return
      }

      const row: MeetingTypeRow = {
        id: randomUUID(),
        name,
        description,
        duration_minutes: input.durationMinutes,
        status: 'active',
        created_at: now(),
      }
      database.exec('BEGIN IMMEDIATE')
      try {
        database
          .prepare(
            `INSERT INTO meeting_types (
              id, name, description, duration_minutes, status, created_at
            ) VALUES (?, ?, ?, ?, ?, ?)`,
          )
          .run(
            row.id,
            row.name,
            row.description,
            row.duration_minutes,
            row.status,
            row.created_at,
          )
        database.exec('COMMIT')
      } catch (error) {
        database.exec('ROLLBACK')
        throw error
      }
      reply.code(201)
      return toOwnerMeetingType(row)
    },
  )
}
