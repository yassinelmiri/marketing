import {
  BarChart3, LayoutDashboard, Mail, MessageCircle, Settings, ShieldCheck, Smartphone, Share2,
  Users, Globe, ListTodo, Search,
} from 'lucide-react'
import type { ViewKey } from '@/lib/permissions'

type NavigationItem = {
  key: ViewKey | 'listes'
  label: string
  icon: typeof LayoutDashboard
  adminOnly?: boolean
  section: string
}

export const NAV_ITEMS: NavigationItem[] = [
  { key: 'dashboard', label: 'Tableau de bord', icon: LayoutDashboard, section: 'Général' },
  { key: 'tasks', label: 'Gestion des tâches', icon: ListTodo, section: 'Général' },
  { key: 'prospection', label: 'Prospection', icon: Search, section: 'Général' },
  { key: 'campagnes', label: 'Campagnes', icon: BarChart3, section: 'Campagnes' },
  { key: 'listes', label: 'Listes & contacts', icon: Users, section: 'Campagnes' },
  { key: 'scraping', label: 'Scraping', icon: Globe, section: 'Campagnes' },
  { key: 'email', label: 'E-mail', icon: Mail, section: 'Communication' },
  { key: 'whatsapp', label: 'WhatsApp', icon: MessageCircle, section: 'Communication' },
  { key: 'sms', label: 'SMS', icon: Smartphone, section: 'Communication' },
  { key: 'social-media', label: 'Social Media & Ads', icon: Share2, section: 'Communication' },
  { key: 'admin-users', label: 'Administration', icon: ShieldCheck, adminOnly: true, section: 'Administration' },
  { key: 'settings', label: 'Paramètres', icon: Settings, section: 'Administration' },
]

export const PAGE_TITLES: Record<string, { title: string; subtitle: string }> = {
  dashboard: { title: 'Tableau de bord', subtitle: 'Retrouvez en un coup d’œil vos campagnes, vos contacts et l’activité de votre équipe.' },
  prospection: { title: 'Prospection', subtitle: 'Recherchez des prospects, créez des listes ciblées et suivez vos actions de contact.' },
  campagnes: { title: 'Campagnes', subtitle: 'Créez vos campagnes, associez vos listes de contacts et suivez leur avancement.' },
  listes: { title: 'Listes & contacts', subtitle: 'Ajoutez des contacts, classez-les dans des listes et retrouvez facilement leurs informations.' },
  scraping: { title: 'Scraping', subtitle: 'Collectez, suivez et exportez des données publiques avec un traitement local asynchrone.' },
  tasks: { title: 'Gestion des tâches', subtitle: 'Créez des tâches, attribuez un responsable et suivez chaque étape jusqu’à la réalisation.' },
  whatsapp: { title: 'Campagnes WhatsApp', subtitle: 'Importez vos contacts, préparez vos messages et suivez les envois manuels via WhatsApp Web.' },
  email: { title: 'Envoi e-mail', subtitle: 'Configurez vos expéditeurs, choisissez une liste et consultez l’historique des envois.' },
  sms: { title: 'Envoi SMS', subtitle: 'Gérez vos téléphones Android, les consentements, les modèles et les campagnes envoyées via carte SIM.' },
  'social-media': { title: 'Social Media & Ads', subtitle: 'Connectez les comptes officiels de chaque projet, suivez les performances et pilotez les publicités.' },
  'admin-users': { title: 'Administration', subtitle: 'Gérez les comptes utilisateurs, attribuez les rôles et contrôlez les accès à chaque module.' },
  settings: { title: 'Paramètres', subtitle: 'Mettez à jour votre profil et modifiez votre mot de passe en toute sécurité.' },
}