import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Suppression des données | G-Marketing',
  description: 'Procédure pour demander la suppression des données associées à G-Marketing.',
  robots: { index: true, follow: true },
}

export default function DataDeletionPage() {
  return (
    <main className="min-h-screen bg-slate-950 px-5 py-14 text-slate-100 sm:px-8">
      <article className="mx-auto max-w-3xl rounded-2xl border border-white/10 bg-slate-900/80 p-6 shadow-2xl sm:p-10">
        <p className="text-sm font-semibold uppercase tracking-[0.18em] text-orange-400">G-Marketing</p>
        <h1 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">Suppression des données utilisateur</h1>
        <p className="mt-3 text-sm text-slate-400">Procédure de demande de suppression</p>
        <p className="mt-6 leading-7 text-slate-300">
          Vous pouvez demander la suppression des données associées à votre utilisation de
          G-Marketing, y compris les données liées à une connexion Facebook ou Instagram.
        </p>
        <ol className="mt-8 list-decimal space-y-5 pl-6 leading-7 text-slate-300">
          <li>
            Connectez-vous à votre espace G-Marketing et identifiez le compte Facebook ou Instagram
            concerné ainsi que l’adresse e-mail utilisée dans l’espace de travail.
          </li>
          <li>
            Adressez une demande de suppression à l’administrateur de votre espace de travail en
            précisant que vous souhaitez l’effacement des données G-Marketing associées à votre
            compte Meta. Indiquez uniquement les informations nécessaires pour retrouver le compte
            concerné ; ne transmettez jamais votre mot de passe Facebook ni un jeton d’accès.
          </li>
          <li>
            L’administrateur transmettra la demande à l’exploitant de la plateforme afin de vérifier
            son origine, identifier les données concernées et traiter leur suppression conformément
            aux obligations légales applicables.
          </li>
        </ol>
        <section className="mt-8 rounded-xl border border-orange-400/20 bg-orange-400/5 p-5">
          <h2 className="font-semibold text-white">Important : déconnexion et suppression sont différentes</h2>
          <p className="mt-2 leading-7 text-slate-300">
            La déconnexion d’un compte Meta dans G-Marketing arrête l’utilisation de cette connexion,
            mais ne supprime pas nécessairement les publications, statistiques ou autres historiques
            déjà enregistrés. Pour demander leur effacement, suivez la procédure ci-dessus.
          </p>
        </section>
        <p className="mt-8 leading-7 text-slate-300">
          Vous pouvez également retirer à tout moment l’autorisation de l’application depuis les
          paramètres Facebook, dans la rubrique « Applications et sites web ». Cette action auprès
          de Meta est distincte d’une demande d’effacement des données conservées dans G-Marketing.
        </p>
        <nav className="mt-10 border-t border-white/10 pt-6 text-sm">
          <a className="font-medium text-orange-400 hover:text-orange-300" href="/privacy-policy">
            Consulter la politique de confidentialité
          </a>
        </nav>
      </article>
    </main>
  )
}
