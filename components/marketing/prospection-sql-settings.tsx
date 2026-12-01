'use client'

import { useEffect, useState, type FormEvent } from 'react'
import { Server, ShieldCheck } from 'lucide-react'
import { useToast } from '@/components/ui/toast'

type Config = {
  provider: string; host: string; port: string; database: string; username: string
  password: string; passwordConfigured: boolean; ssl: boolean; schema: string; table: string; mapping: Record<string, string>
}

export function ProspectionSqlSettings() {
  const toast = useToast()
  const [config, setConfig] = useState<Config>({
    provider: 'rest', host: '', port: '5432', database: '', username: '',
    password: '', passwordConfigured: false, ssl: true, schema: 'public', table: '', mapping: {},
  })
  const [tables, setTables] = useState<string[]>([])
  const [columns, setColumns] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    fetch('/api/admin/prospection-sql-config', { cache: 'no-store' })
      .then(async response => {
        const result = await response.json()
        if (!response.ok) throw new Error(result.error || 'Chargement impossible.')
        if (active && result.config) setConfig(current => ({
          ...current, ...result.config, port: String(result.config.port || 5432),
          password: '', passwordConfigured: Boolean(result.config.passwordConfigured), mapping: result.config.mapping || {},
        }))
      })
      .catch(reason => { if (active) setError(reason instanceof Error ? reason.message : 'Configuration SQL indisponible.') })
    return () => { active = false }
  }, [])

  async function action(name: string) {
    setBusy(true); setError(''); setMessage('')
    try {
      const response = await fetch('/api/admin/prospection-sql-test', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ ...config, port: Number(config.port), password: config.password || undefined, action: name }),
      })
      const result = await response.json()
      if (!response.ok || result.success === false) throw new Error(result.error || 'Opération impossible.')
      if (name === 'tables') setTables((result.tables || []).map((item: { name: string }) => item.name))
      if (name === 'columns') setColumns((result.columns || []).map((item: { name: string }) => item.name))
      setMessage(name === 'test' ? 'Connexion réussie.' : name === 'tables' ? 'Liste des tables chargée.' : 'Liste des colonnes chargée.')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Erreur SQL.')
    } finally { setBusy(false) }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(''); setMessage('')
    try {
      const response = await fetch('/api/admin/prospection-sql-config', {
        method: 'PUT', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ ...config, port: Number(config.port) }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Enregistrement impossible.')
      setConfig(current => ({ ...current, password: '', passwordConfigured: true }))
      setMessage('Configuration SQL enregistrée.')
      toast.success('Connexion SQL enregistrée', 'Les identifiants sont chiffrés côté serveur.')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Enregistrement impossible.')
    } finally { setBusy(false) }
  }

  return (
    <section className="workspace-panel settings-card prospection-api-settings">
      <div className="settings-section-heading">
        <span className="settings-heading-icon settings-heading-secure"><Server aria-hidden="true" /></span>
        <div><h3>Connexion SQL — Prospection</h3><p>PostgreSQL, Supabase (connexion PostgreSQL), MySQL, MariaDB et Microsoft SQL Server. Utilisez un compte SQL en lecture seule.</p></div>
      </div>
      <form onSubmit={save}>
        <div className="settings-fields">
          <label className="settings-field"><span>Type de base</span><select value={config.provider} onChange={event => setConfig(current => ({ ...current, provider: event.target.value, port: event.target.value === 'sqlserver' ? '1433' : event.target.value === 'mysql' || event.target.value === 'mariadb' ? '3306' : '5432', schema: event.target.value === 'sqlserver' ? 'dbo' : event.target.value === 'mysql' || event.target.value === 'mariadb' ? current.database : 'public' }))}><option value="rest">REST API existante (SQL désactivé)</option><option value="postgres">PostgreSQL</option><option value="supabase">Supabase (PostgreSQL)</option><option value="mysql">MySQL</option><option value="mariadb">MariaDB</option><option value="sqlserver">Microsoft SQL Server</option></select></label>
          {config.provider !== 'rest' && <>
          <label className="settings-field"><span>Serveur / Host</span><input required value={config.host} onChange={event => setConfig(current => ({ ...current, host: event.target.value }))} placeholder="db.example.com" /></label>
          <label className="settings-field"><span>Port</span><input required type="number" min="1" max="65535" value={config.port} onChange={event => setConfig(current => ({ ...current, port: event.target.value }))} /></label>
          <label className="settings-field"><span>Base de données</span><input required value={config.database} onChange={event => setConfig(current => ({ ...current, database: event.target.value }))} /></label>
          <label className="settings-field"><span>Utilisateur SQL</span><input required value={config.username} onChange={event => setConfig(current => ({ ...current, username: event.target.value }))} autoComplete="username" /></label>
          <label className="settings-field"><span>Mot de passe {config.passwordConfigured ? '(déjà enregistré — vide pour conserver)' : ''}</span><input type="password" value={config.password} onChange={event => setConfig(current => ({ ...current, password: event.target.value }))} autoComplete="new-password" /></label>
          <label className="settings-field"><span>Schéma</span><input value={config.schema} onChange={event => setConfig(current => ({ ...current, schema: event.target.value }))} /></label>
          <label className="settings-field"><span>Table source</span><select value={config.table} onChange={event => setConfig(current => ({ ...current, table: event.target.value }))}><option value="">Choisir une table</option>{tables.map(table => <option key={table} value={table}>{table}</option>)}</select></label>
          </>}
        </div>
        {config.provider !== 'rest' && <label className="settings-api-clear"><input type="checkbox" checked={config.ssl} onChange={event => setConfig(current => ({ ...current, ssl: event.target.checked }))} /> Activer SSL/TLS</label>}
        {config.provider === 'rest' && <p>La prospection utilise actuellement la configuration REST existante. Choisissez un fournisseur SQL pour activer une connexion en lecture seule.</p>}
        <div className="settings-form-footer">
          <p><ShieldCheck aria-hidden="true" /> Mot de passe chiffré AES-256-GCM. Privilégiez un utilisateur SQL SELECT uniquement.</p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {config.provider !== 'rest' && <>
            <button type="button" className="workspace-secondary" disabled={busy} onClick={() => action('test')}>Tester la connexion</button>
            <button type="button" className="workspace-secondary" disabled={busy} onClick={() => action('tables')}>Lister les tables</button>
            <button type="submit" className="workspace-primary" disabled={busy}>{busy ? 'Enregistrement…' : 'Enregistrer SQL'}</button>
            </>}
            {config.provider === 'rest' && <button type="button" className="workspace-secondary" disabled={busy} onClick={async () => { setBusy(true); setError(''); try { const response = await fetch('/api/admin/prospection-sql-config', { method: 'DELETE', credentials: 'same-origin' }); const result = await response.json(); if (!response.ok) throw new Error(result.error || 'Désactivation impossible.'); setConfig(current => ({ ...current, provider: 'rest', password: '', passwordConfigured: false, table: '' })); setMessage('Connexion SQL désactivée. La configuration REST est utilisée.'); } catch (reason) { setError(reason instanceof Error ? reason.message : 'Désactivation impossible.'); } finally { setBusy(false); } }}>Désactiver SQL / revenir à REST</button>}
          </div>
        </div>
      </form>
      {config.provider !== 'rest' && config.table && <div style={{ marginTop: 16 }}><button type="button" className="workspace-secondary" disabled={busy} onClick={() => action('columns')}>Lister les colonnes de {config.table}</button>{columns.length > 0 && <div className="settings-fields" style={{ marginTop: 14 }}>
        {(['name','firstName','lastName','email','phone','city','postalCode','address','country'] as const).map(field => <label className="settings-field" key={field}>
          <span>{{ name: 'Nom complet', firstName: 'Prénom', lastName: 'Nom', email: 'E-mail', phone: 'Téléphone', city: 'Ville', postalCode: 'Code postal', address: 'Adresse', country: 'Pays' }[field]}</span>
          <select value={config.mapping[field] || ''} onChange={event => setConfig(current => ({ ...current, mapping: { ...current.mapping, [field]: event.target.value } }))}>
            <option value="">Détection automatique</option>{columns.map(column => <option key={column} value={column}>{column}</option>)}
          </select>
        </label>)}
      </div>}</div>}
      {error && <p role="alert" style={{ color: '#b91c1c', marginTop: 12 }}>{error}</p>}
      {message && <p role="status" style={{ color: '#166534', marginTop: 12 }}>{message}</p>}
    </section>
  )
}
