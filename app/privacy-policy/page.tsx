import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Politique de confidentialité | G-Marketing',
  description: 'Informations sur la collecte et l’utilisation des données dans G-Marketing.',
  robots: { index: true, follow: true },
}

const sections = [
  {
    title: '1. Responsable et périmètre',
    body: 'G-Marketing est une plateforme de gestion marketing exploitée sur le domaine marketing.anntel.fr. Cette page décrit le traitement des informations utilisées par les fonctionnalités de la plateforme, notamment la connexion aux services Meta (Facebook et Instagram). Les coordonnées juridiques et le contact du responsable du traitement doivent être confirmés par l’exploitant de la plateforme avant la mise en production publique.',
  },
  {
    title: '2. Données traitées',
    body: 'Selon les autorisations accordées et les fonctionnalités utilisées, la plateforme peut traiter les identifiants de comptes et de Pages, les informations de profil professionnel, les comptes Instagram associés, les comptes publicitaires, les publications et leurs statistiques, ainsi que les jetons d’accès nécessaires à la connexion aux API Meta. Les contenus et données sont accessibles selon les rôles et autorisations configurés dans l’espace de travail.',
  },
  {
    title: '3. Finalités',
    body: 'Ces informations servent à connecter les comptes que l’utilisateur choisit, afficher les Pages et comptes associés, préparer ou gérer des publications, consulter les statistiques et gérer les campagnes publicitaires lorsque les autorisations Meta correspondantes sont accordées.',
  },
  {
    title: '4. Services tiers et partage',
    body: 'La connexion Meta est fournie par Meta Platforms. Lorsque l’utilisateur connecte un compte, les échanges nécessaires sont effectués avec les services Meta conformément aux autorisations présentées lors de la connexion et aux conditions et politiques de Meta. G-Marketing ne vend pas les données personnelles à des tiers.',
  },
  {
    title: '5. Conservation et sécurité',
    body: 'Les données sont conservées pendant la durée nécessaire au fonctionnement des fonctionnalités demandées et à la gestion de l’espace de travail, sous réserve des obligations applicables. Des mesures techniques et organisationnelles sont mises en œuvre pour limiter l’accès aux personnes autorisées. La déconnexion d’un compte Meta désactive sa connexion dans la plateforme ; elle ne constitue pas, à elle seule, une demande d’effacement de toutes les données historiques.',
  },
  {
    title: '6. Vos choix et demandes',
    body: 'L’utilisateur peut retirer l’autorisation accordée à G-Marketing depuis les paramètres de son compte Facebook, dans la rubrique consacrée aux applications et sites web. Il peut également demander la suppression des données associées à son utilisation de G-Marketing en suivant la procédure décrite sur la page Suppression des données. Les demandes doivent être adressées à l’administrateur de l’espace de travail, qui les transmettra à l’exploitant de la plateforme.',
  },
  {
    title: '7. Mise à jour',
    body: 'Cette politique peut être mise à jour pour refléter les évolutions du service ou des exigences légales. La date de mise à jour sera indiquée sur cette page.',
  },
]

export default function PrivacyPolicyPage() {
  return (
    <main className="min-h-screen bg-slate-950 px-5 py-14 text-slate-100 sm:px-8">
      <article className="mx-auto max-w-3xl rounded-2xl border border-white/10 bg-slate-900/80 p-6 shadow-2xl sm:p-10">
        <p className="text-sm font-semibold uppercase tracking-[0.18em] text-orange-400">G-Marketing</p>
        <h1 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">Politique de confidentialité</h1>
        <p className="mt-3 text-sm text-slate-400">Dernière mise à jour : 15 décembre 2026</p>
        <p className="mt-6 leading-7 text-slate-300">
          La présente politique explique quelles informations peuvent être utilisées lorsque vous
          accédez à G-Marketing et connectez des services tiers, notamment Facebook et Instagram.
        </p>
        <div className="mt-8 space-y-7">
          {sections.map((section) => (
            <section key={section.title}>
              <h2 className="text-lg font-semibold text-white">{section.title}</h2>
              <p className="mt-2 leading-7 text-slate-300">{section.body}</p>
            </section>
          ))}
        </div>
        <nav className="mt-10 border-t border-white/10 pt-6 text-sm">
          <a className="font-medium text-orange-400 hover:text-orange-300" href="/data-deletion">
            Consulter la procédure de suppression des données
          </a>
        </nav>
      </article>
    </main>
  )
}
