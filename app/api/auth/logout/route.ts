import { NextResponse, type NextRequest } from 'next/server'
import { destroyCurrentSession } from '@/lib/auth'
import { sameOriginError } from '@/lib/api/request-security'

export const runtime = 'nodejs'

export async function POST(request: NextRequest) {
  const originError = sameOriginError(request, { missing: 'En-tête Origin manquant.', forbidden: 'Origine non autorisée.' })
  if (originError) return originError
  await destroyCurrentSession()
  return NextResponse.json({ success: true })
}
