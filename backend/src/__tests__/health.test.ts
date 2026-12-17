import { describe, expect, it } from 'vitest'
import { buildApp } from '../app.js'

describe('GET /api/health', () => {
  it('отвечает по контракту', async () => {
    const app = await buildApp()
    const res = await app.inject({ method: 'GET', url: '/api/health' })

    expect(res.statusCode).toBe(200)
    expect(JSON.parse(res.body)).toEqual({
      status: 'ok',
      service: 'call-calendar',
    })
  })
})