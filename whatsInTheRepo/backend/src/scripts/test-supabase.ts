import { config } from '../config/env'
import { supabase } from '../config/supabase'

function redactSecret(message: string): string {
  const secret = config.supabaseSecretKey

  if (!secret) {
    return message
  }

  return message.replaceAll(secret, '[REDACTED]').replaceAll(
    encodeURIComponent(secret),
    '[REDACTED]',
  )
}

async function testSupabaseConnectivity(): Promise<void> {
  const { data, error } = await supabase
    .from('repositories')
    .select('repository_id')
    .limit(1)

  if (error) {
    const details = error.code ? `${error.code}: ${error.message}` : error.message
    throw new Error(redactSecret(details))
  }

  if (!Array.isArray(data)) {
    throw new Error('Supabase returned no data for the repositories query.')
  }

  const rows = data.length === 0 ? 'no rows returned' : `${data.length} row returned`
  console.info(`Supabase connectivity verified: repositories query succeeded (${rows}).`)
}

void testSupabaseConnectivity().catch((error: unknown) => {
  const message = error instanceof Error ? redactSecret(error.message) : 'Unknown error.'
  console.error('Supabase connectivity test failed:', message)
  process.exitCode = 1
})
