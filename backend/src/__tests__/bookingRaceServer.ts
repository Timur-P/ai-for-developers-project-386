import { buildApp } from '../app.js'

const databasePath = process.env.BOOKING_RACE_DATABASE
if (!databasePath) throw new Error('BOOKING_RACE_DATABASE is required')

const app = await buildApp({
  databasePath,
  logger: false,
  now: () => Date.parse('2027-01-01T08:00:00.000Z'),
})
await app.listen({ host: '127.0.0.1', port: 0 })

const address = app.server.address()
if (!address || typeof address === 'string') {
  throw new Error('HTTP race server did not bind a TCP port')
}
process.send?.({ type: 'ready', port: address.port })

process.on('message', (message) => {
  if (message !== 'stop') return
  app.close().then(() => process.exit(0))
})
