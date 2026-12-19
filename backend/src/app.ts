import Fastify from 'fastify'
import cors from '@fastify/cors'
import staticPlugin from '@fastify/static'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { healthRoutes } from './routes/health.js'

export async function buildApp() {
  const app = Fastify({ logger: true })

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

  await app.ready()
  return app
}
