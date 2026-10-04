import 'dotenv/config'

const port = Number(process.env.PORT ?? 5000)
const frontendUrl = process.env.FRONTEND_URL ?? 'http://localhost:5173'

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be an integer between 1 and 65535.')
}

try {
  new URL(frontendUrl)
} catch {
  throw new Error('FRONTEND_URL must be a valid URL.')
}

export const config = {
  port,
  frontendUrl,
}
