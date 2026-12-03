import type { Metadata } from 'next'
import { AuthPage } from '@/components/marketing/auth-page'

export const metadata: Metadata = {
  title: 'Connexion — G-Marketing',
  description: 'Connectez-vous à votre espace de travail G-Marketing.',
}

export default function LoginPage() {
  return <AuthPage mode="login" />
}