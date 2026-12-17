
import type { Metadata } from 'next'
import './globals.css'
import './styles/60-workspace-feature-overrides.css'
import './styles/70-design-system.css'
import './styles/80-prospection-email-theme.css'
import './styles/95-sms-brand-polish.css'
import './styles/96-campaign-tracking.css'
import { ToastProvider } from '@/components/ui/toast'
import { ReduxProvider } from '@/components/providers/redux-provider'
import SecurityGuard from '@/components/SecurityGuard'

export const metadata: Metadata = {
  title: 'G-Marketing — Plateforme multicanal',
  description:
    'Gérez vos campagnes e-mail, WhatsApp et SMS depuis votre espace G-Marketing.',
  icons: {
    icon: '/favicon.svg',
    shortcut: '/favicon.svg',
  },
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="fr" data-workspace-theme="dark" suppressHydrationWarning>
      <body>
        <ReduxProvider>
          <ToastProvider>
            <SecurityGuard />
            {children}
          </ToastProvider>
        </ReduxProvider>
      </body>
    </html>
  )
}
