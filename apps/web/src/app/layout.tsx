import type { Metadata, Viewport } from 'next'
import { headers } from 'next/headers'
import { getMessages } from '@lifedeck/i18n'
import { resolveLocaleFromHeader } from '@/lib/i18n/get-locale'
import { SITE_DESCRIPTION, SITE_NAME, siteUrl } from '@/lib/site'
import { Providers } from '@/app/providers'
import { ServiceWorkerRegister } from '@/components/service-worker-register'
import { WebVitals } from '@/components/web-vitals'
import '@/app/globals.css'

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  applicationName: SITE_NAME,
  title: {
    default: `${SITE_NAME} - ${SITE_DESCRIPTION}`,
    template: `%s · ${SITE_NAME}`,
  },
  description: SITE_DESCRIPTION,
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    title: SITE_NAME,
    statusBarStyle: 'default',
  },
  openGraph: {
    type: 'website',
    siteName: SITE_NAME,
    title: `${SITE_NAME} - ${SITE_DESCRIPTION}`,
    description: SITE_DESCRIPTION,
    url: siteUrl(),
  },
  twitter: {
    card: 'summary_large_image',
    title: `${SITE_NAME} - ${SITE_DESCRIPTION}`,
    description: SITE_DESCRIPTION,
  },
  verification: {
    other: {
      'zoom-domain-verification':
        'ZOOM_verify_4876e0b3e39243daa657fe8439f7ff24',
    },
  },
}

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#6d4ae6' },
    { media: '(prefers-color-scheme: dark)', color: '#0d0e14' },
  ],
  width: 'device-width',
  initialScale: 1,
}

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const headerList = await headers()
  const locale = resolveLocaleFromHeader(headerList.get('accept-language'))
  const messages = getMessages(locale)

  return (
    <html lang={locale}>
      <body className="font-sans antialiased">
        <Providers locale={locale} messages={messages}>
          {children}
        </Providers>
        <ServiceWorkerRegister />
        <WebVitals />
      </body>
    </html>
  )
}
