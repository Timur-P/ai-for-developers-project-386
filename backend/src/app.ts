import Fastify from 'fastify'
import type { FastifyInstance } from 'fastify'
import cors from '@fastify/cors'
import staticPlugin from '@fastify/static'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { openDatabase } from './database.js'
import { registerApiContract } from './apiContract.js'
import { healthRoutes } from './routes/health.js'
import { meetingTypeRoutes } from './routes/meetingTypes.js'

interface BuildAppOptions {
  databasePath?: string
  logger?: boolean
  registerRoutes?: (app: FastifyInstance) => void
}

export async function buildApp(options: BuildAppOptions = {}) {
  const app = Fastify({
    logger: options.logger ?? true,
    bodyLimit: 64 * 1024,
    ajv: { customOptions: { removeAdditional: false } },
  })
  const database = openDatabase(options.databasePath)
  registerApiContract(app)
  app.addHook('onClose', async () => {
    database.close()
  })

  const frontendDist =
    process.env.FRONTEND_DIST ??
    path.join(import.meta.dirname, '../../frontend/dist')

  await app.register(cors, {
    origin: ['http://localhost:5173', 'http://127.0.0.1:5173'],
  })
  if (existsSync(frontendDist)) {
    app.register(staticPlugin, { root: frontendDist, prefix: '/' })
  }
  app.register(healthRoutes)
  app.register(meetingTypeRoutes, database)
  options.registerRoutes?.(app)

  await app.ready()
  return app
}
