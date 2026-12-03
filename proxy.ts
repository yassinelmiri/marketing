import { NextRequest, NextResponse } from 'next/server'

export function proxy(request: NextRequest) {
  const isWorkspaceRoute = request.nextUrl.pathname.startsWith('/workspace')
  if (isWorkspaceRoute && !request.cookies.get('marketing_session')?.value) {
    const loginUrl = new URL('/login', request.url)
    loginUrl.searchParams.set('next', request.nextUrl.pathname)
    return NextResponse.redirect(loginUrl)
  }
  return NextResponse.next()
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}
