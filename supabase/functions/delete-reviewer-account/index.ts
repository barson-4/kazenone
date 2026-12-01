import { createClient } from 'npm:@supabase/supabase-js@2'

const allowedOrigins = new Set([
  'https://barson-4.github.io',
  'http://127.0.0.1:8000',
])

function corsHeaders(origin: string | null) {
  return {
    'Access-Control-Allow-Origin': origin && allowedOrigins.has(origin) ? origin : 'null',
    'Access-Control-Allow-Headers': 'authorization, apikey, x-client-info, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  }
}

Deno.serve(async (request) => {
  const origin = request.headers.get('origin')
  const headers = corsHeaders(origin)

  if (request.method === 'OPTIONS') return new Response('ok', { headers })
  if (origin && !allowedOrigins.has(origin)) {
    return Response.json({ error: 'Origin is not allowed.' }, { status: 403, headers })
  }
  if (request.method !== 'POST') {
    return Response.json({ error: 'Method not allowed.' }, { status: 405, headers })
  }

  const authorization = request.headers.get('authorization')
  const accessToken = authorization?.match(/^Bearer\s+(.+)$/i)?.[1]
  if (!accessToken) {
    return Response.json({ error: 'Sign in before deleting your account.' }, { status: 401, headers })
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const secretKeysJson = Deno.env.get('SUPABASE_SECRET_KEYS')
  if (!supabaseUrl || !secretKeysJson) {
    console.error('Supabase server credentials are unavailable.')
    return Response.json({ error: 'Account deletion is not configured.' }, { status: 500, headers })
  }

  let secretKey: string
  try {
    const secretKeys = JSON.parse(secretKeysJson)
    secretKey = secretKeys.default
    if (typeof secretKey !== 'string' || !secretKey) throw new Error('Default secret key is missing.')
  } catch {
    console.error('Supabase secret key configuration is invalid.')
    return Response.json({ error: 'Account deletion is not configured.' }, { status: 500, headers })
  }

  const admin = createClient(supabaseUrl, secretKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })

  const { data: userData, error: userError } = await admin.auth.getUser(accessToken)
  if (userError || !userData.user) {
    return Response.json({ error: 'Your session is invalid. Sign in again and retry.' }, { status: 401, headers })
  }

  const { error: deleteError } = await admin.auth.admin.deleteUser(userData.user.id, false)
  if (deleteError) {
    console.error('Could not delete authenticated reviewer.', deleteError.message)
    return Response.json({ error: 'The account could not be deleted. Please try again later.' }, { status: 500, headers })
  }

  return Response.json({ success: true }, { status: 200, headers })
})
