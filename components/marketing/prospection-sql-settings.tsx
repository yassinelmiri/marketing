'use client'

import { useEffect, useState, type FormEvent } from 'react'
import { Globe, LockKeyhole, Server, ShieldCheck, Eye, EyeOff, Database, CheckCircle2 } from 'lucide-react'
import { useToast } from '@/components/ui/toast'

type Provider = 'rest' | 'postgres' | 'supabase' | 'mysql' | 'mariadb' | 'sqlserver'
type Config = {
  provider: Provider; host: string; port: string; database: string; username: string
  password: string; passwordConfigured: boolean; ssl: boolean; schema: string; table: string; mapping: Record<string, string>
}
type ApiConfig = { baseUrl: string; authType: string; authHeader: string; secret: string; secretConfigured: boolean; clearSecret: boolean }

const emptySql: Config = {
  provider: 'rest', host: '', port: '5432', database: '', username: '', password: '',
  passwordConfigured: false, ssl: true, schema: 'public', table: '', mapping: {},
}

export function ProspectionSqlSettings() {
  const toast = useToast()
  const [config, setConfig] = useState<Config>(emptySql)
  const [api, setApi] = useState<ApiConfig>({
    baseUrl: '', authType: 'bearer', authHeader: 'x-api-key', secret: '', secretConfigured: false, clearSecret: false,
  })
  const [tables, setTables] = useState<string[]>([])
  const [columns, setColumns] = useState<string[]>([])
  const [connected, setConnected] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [showSecret, setShowSecret] = useState(false)

  useEffect(() => {
    let active = true
    Promise.all([
      fetch('/api/admin/prospection-config', { cache: 'no-store' }).then(async r => {
        const data = await r.json()
        if (!r.ok) throw new Error(data.error || 'Chargement API impossible.')
        return data.config
      }),
      fetch('/api/admin/prospection-sql-config', { cache: 'no-store' }).then(async r => {
        const data = await r.json()
        if (!r.ok) throw new Error(data.error || 'Chargement SQL impossible.')
        return data.config
      }),
    ]).then(([apiConfig, sqlConfig]) => {
      if (!active) return
      setApi(current => ({ ...current, ...apiConfig, secret: '', clearSecret: false }))
      setConfig(current => ({
        ...current, ...sqlConfig, port: String(sqlConfig.port || 5432), password: '',
        passwordConfigured: Boolean(sqlConfig.passwordConfigured), mapping: sqlConfig.mapping || {},
      }))
    }).catch(reason => {
      if (active) setError(reason instanceof Error ? reason.message : 'Chargement de la configuration impossible.')
    })
    return () => { active = false }
  }, [])

  function selectProvider(provider: Provider) {
    setConfig(current => ({
      ...current, provider,
      port: provider === 'sqlserver' ? '1433' : provider === 'mysql' || provider === 'mariadb' ? '3306' : '5432',
      schema: provider === 'sqlserver' ? 'dbo' : provider === 'mysql' || provider === 'mariadb' ? current.database : 'public',
    }))
    setConnected(false)
    setTables([])
    setColumns([])
    setMessage('')
    setError('')
  }

  async function sqlAction(actionName: 'test' | 'tables' | 'columns') {
    setBusy(true); setError(''); setMessage('')
    try {
      const response = await fetch('/api/admin/prospection-sql-test', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          ...config, port: Number(config.port), password: config.password || undefined,
          action: actionName, table: config.table,
        }),
      })
      const result = await response.json()
      if (!response.ok || result.success === false) throw new Error(result.error || 'Opération impossible.')
      if (actionName === 'test') {
        setConnected(true)
        setMessage('Connexion réussie. Vous pouvez maintenant lister les tables.')
      }
      if (actionName === 'tables') {
        setTables((result.tables || []).map((item: { name: string }) => item.name))
        setMessage('Tables chargées. Choisissez la table source.')
      }
      if (actionName === 'columns') {
        setColumns((result.columns || []).map((item: { name: string }) => item.name))
        setMessage('Colonnes chargées. Configurez le mapping puis enregistrez.')
      }
    } catch (reason) {
      if (actionName === 'test') setConnected(false)
      setError(reason instanceof Error ? reason.message : 'Erreur de connexion SQL.')
    } finally { setBusy(false) }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true); setError(''); setMessage('')
    try {
      if (config.provider === 'rest') {
        const response = await fetch('/api/admin/prospection-config', {
          method: 'PUT', credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({
            baseUrl: api.baseUrl, authType: api.authType, authHeader: api.authHeader,
            secret: api.secret, clearSecret: api.clearSecret,
          }),
        })
        const result = await response.json().catch(() => ({}))
        if (!response.ok) throw new Error(result.error || 'Enregistrement API impossible.')
        setApi(current => ({ ...current, secret: '', secretConfigured: Boolean(result.secretConfigured), clearSecret: false }))
        setMessage('Configuration API enregistrée dans la base de données.')
        toast.success('Configuration API enregistrée', 'Les identifiants sont conservés de manière sécurisée.')
      } else {
        if (!connected) throw new Error('Testez la connexion SQL avant de choisir et enregistrer la table source.')
        if (!config.table || !tables.includes(config.table)) throw new Error('Choisissez une table dans la liste des tables disponibles.')
        const response = await fetch('/api/admin/prospection-sql-config', {
          method: 'PUT', credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ ...config, port: Number(config.port) }),
        })
        const result = await response.json()
        if (!response.ok) throw new Error(result.error || 'Enregistrement SQL impossible.')
        setConfig(current => ({ ...current, password: '', passwordConfigured: true }))
        setMessage('Connexion SQL et table source enregistrées dans la base de données.')
        toast.success('Configuration SQL enregistrée', 'Les identifiants sont chiffrés côté serveur.')
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Enregistrement impossible.')
    } finally { setBusy(false) }
  }

  const isApi = config.provider === 'rest'

  return (
    <section className="workspace-panel settings-card prospection-api-settings">
      <div className="settings-section-heading">
        <span className="settings-heading-icon settings-heading-secure"><Server aria-hidden="true" /></span>
        <div>
          <h3>Connexion — Prospection</h3>
          <p>Choisissez une seule source de données. La configuration est sauvegardée dans la base de données et reste disponible après actualisation.</p>
        </div>
      </div>

      <form onSubmit={save}>
        <div className="settings-fields">
          <label className="settings-field settings-field-wide">
            <span>Type de connexion</span>
            <select value={config.provider} onChange={event => selectProvider(event.target.value as Provider)}>
              <option value="rest">Connexion API — Prospection</option>
              <option value="postgres">PostgreSQL</option>
              <option value="supabase">Supabase (PostgreSQL)</option>
              <option value="mysql">MySQL</option>
              <option value="mariadb">MariaDB</option>
              <option value="sqlserver">Microsoft SQL Server</option>
            </select>
          </label>

          {isApi ? <>
            <label className="settings-field settings-field-wide">
              <span>URL de base de l’API</span>
              <div className="settings-input-icon"><Globe aria-hidden="true" /><input type="url" required placeholder="https://api.exemple.com/v1" value={api.baseUrl} onChange={event => setApi(current => ({ ...current, baseUrl: event.target.value }))} /></div>
            </label>
            <label className="settings-field">
              <span>Type d’authentification</span>
              <select value={api.authType} onChange={event => setApi(current => ({ ...current, authType: event.target.value, clearSecret: false }))}>
                <option value="none">Aucune</option><option value="bearer">Bearer Token</option><option value="api_key">API Key (header)</option>
              </select>
            </label>
            {api.authType === 'api_key' && <label className="settings-field"><span>Nom de l’en-tête</span><input required value={api.authHeader} onChange={event => setApi(current => ({ ...current, authHeader: event.target.value }))} placeholder="x-api-key" /></label>}
            {api.authType !== 'none' && <label className="settings-field settings-field-wide">
              <span>Clé secrète {api.secretConfigured ? '(déjà enregistrée — vide pour conserver)' : ''}</span>
              <div className="settings-input-icon"><LockKeyhole aria-hidden="true" /><input type={showSecret ? 'text' : 'password'} autoComplete="new-password" value={api.secret} onChange={event => setApi(current => ({ ...current, secret: event.target.value, clearSecret: false }))} placeholder={api.secretConfigured ? '••••••••••••' : 'Saisir le token API'} /><button type="button" className="settings-secret-toggle" onClick={() => setShowSecret(value => !value)} aria-label={showSecret ? 'Masquer la clé' : 'Afficher la clé'}>{showSecret ? <EyeOff /> : <Eye />}</button></div>
            </label>}
            {api.secretConfigured && <label className="settings-api-clear"><input type="checkbox" checked={api.clearSecret} onChange={event => setApi(current => ({ ...current, clearSecret: event.target.checked, secret: '' }))} /> Supprimer la clé secrète enregistrée</label>}
          </> : <>
            <label className="settings-field"><span>Serveur / Host</span><input required value={config.host} onChange={event => setConfig(current => ({ ...current, host: event.target.value }))} placeholder="db.example.com" /></label>
            <label className="settings-field"><span>Port</span><input required type="number" min="1" max="65535" value={config.port} onChange={event => setConfig(current => ({ ...current, port: event.target.value }))} /></label>
            <label className="settings-field"><span>Base de données</span><input required value={config.database} onChange={event => setConfig(current => ({ ...current, database: event.target.value, schema: current.provider === 'mysql' || current.provider === 'mariadb' ? event.target.value : current.schema }))} /></label>
            <label className="settings-field"><span>Utilisateur SQL (lecture seule)</span><input required value={config.username} onChange={event => setConfig(current => ({ ...current, username: event.target.value }))} autoComplete="username" /></label>
            <label className="settings-field"><span>Mot de passe {config.passwordConfigured ? '(déjà enregistré — vide pour conserver)' : ''}</span><input type="password" required={!config.passwordConfigured} value={config.password} onChange={event => setConfig(current => ({ ...current, password: event.target.value }))} autoComplete="new-password" /></label>
            <label className="settings-field"><span>Schéma</span><input value={config.schema} onChange={event => setConfig(current => ({ ...current, schema: event.target.value }))} /></label>
            <label className="settings-api-clear"><input type="checkbox" checked={config.ssl} onChange={event => setConfig(current => ({ ...current, ssl: event.target.checked }))} /> Activer SSL/TLS</label>
            {config.passwordConfigured && <p className="settings-field-wide" style={{ fontSize: 12, color: '#64748b' }}>Le mot de passe déjà enregistré est conservé si le champ reste vide.</p>}
            {connected && <div className="settings-field-wide" role="status" style={{ color: '#15803d', display: 'flex', alignItems: 'center', gap: 8 }}><CheckCircle2 size={17} /> Connexion SQL testée avec succès</div>}
            {connected && <>
              <div className="settings-field-wide" style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <button type="button" className="workspace-secondary" disabled={busy} onClick={() => sqlAction('tables')}><Database size={16} /> Lister les tables</button>
                {tables.length > 0 && <span style={{ fontSize: 12, color: '#64748b' }}>{tables.length} table(s) trouvée(s)</span>}
              </div>
              {tables.length > 0 && <label className="settings-field settings-field-wide">
                <span>Table source</span>
                <select required value={config.table} onChange={event => { setConfig(current => ({ ...current, table: event.target.value })); setColumns([]) }}>
                  <option value="">Sélectionner la table source</option>{tables.map(table => <option key={table} value={table}>{table}</option>)}
                </select>
              </label>}
            </>}
            {config.table && tables.includes(config.table) && <div className="settings-field-wide">
              <button type="button" className="workspace-secondary" disabled={busy} onClick={() => sqlAction('columns')}>Lister les colonnes de {config.table}</button>
              {columns.length > 0 && <div className="settings-fields" style={{ marginTop: 14 }}>
                {(['name','firstName','lastName','email','phone','city','postalCode','address','country'] as const).map(field => <label className="settings-field" key={field}>
                  <span>{{ name: 'Nom complet', firstName: 'Prénom', lastName: 'Nom', email: 'E-mail', phone: 'Téléphone', city: 'Ville', postalCode: 'Code postal', address: 'Adresse', country: 'Pays' }[field]}</span>
                  <select value={config.mapping[field] || ''} onChange={event => setConfig(current => ({ ...current, mapping: { ...current.mapping, [field]: event.target.value } }))}>
                    <option value="">Détection automatique</option>{columns.map(column => <option key={column} value={column}>{column}</option>)}
                  </select>
                </label>)}
              </div>}
            </div>}
          </>}
        </div>

        <div className="settings-form-footer">
          <p><ShieldCheck aria-hidden="true" /> {isApi ? 'La clé API est chiffrée côté serveur et jamais renvoyée au navigateur.' : 'Mot de passe SQL chiffré AES-256-GCM. Utilisez un compte SELECT uniquement.'}</p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {!isApi && <button type="button" className="workspace-secondary" disabled={busy} onClick={() => sqlAction('test')}>{busy ? 'Test en cours…' : 'Connecter & tester'}</button>}
            <button type="submit" className="workspace-primary" disabled={busy || (!isApi && (!connected || !config.table || !tables.includes(config.table)))}>
              {busy ? 'Enregistrement…' : isApi ? 'Enregistrer la configuration API' : 'Enregistrer la configuration SQL'}
            </button>
          </div>
        </div>
      </form>
      {error && <p role="alert" style={{ color: '#b91c1c', marginTop: 12 }}>{error}</p>}
      {message && <p role="status" style={{ color: '#166534', marginTop: 12 }}>{message}</p>}
    </section>
  )
}
