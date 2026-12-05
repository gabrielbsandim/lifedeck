import { NextResponse } from 'next/server'
import { openApiDocument } from '@/server/api/openapi'
import { withRequestId } from '@/server/api/request-context'

function handleGet() {
  return NextResponse.json(openApiDocument)
}

export const GET = withRequestId(handleGet)
