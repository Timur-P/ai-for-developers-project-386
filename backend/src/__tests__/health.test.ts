import { describe, expect, it } from 'vitest'
import { buildApp } from '../app.js'

describe('GET /health', () => {
  it('поднимается и отвечает 200 на healthcheck', async () => {
    const app = await buildApp()

    try {
      const res = await app.inject({ method: 'GET', url: '/health' })

      expect(res.statusCode).toBe(200)
      expect(JSON.parse(res.body)).toEqual({
        status: 'ok',
      })
    } finally {
      await app.close()
    }
  })
})
