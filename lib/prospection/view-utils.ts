export const PROSPECTION_FIELD_ALIASES: Record<string, string[]> = {
  'E-mail': ['email', 'e-mail', 'mail'],
  'Téléphone': ['phone', 'telephone', 'tel', 'mobile', 'phone_number'],
  'Âge': ['age'],
  'Ville': ['city', 'ville', 'locality'],
  'Pays': ['country', 'pays'],
  'Code postal': ['postal_code', 'postcode', 'zip', 'zipcode', 'code_postal'],
  'Nom': ['name', 'nom', 'full_name', 'fullname'],
  'Prénom': ['first_name', 'firstname', 'prenom'],
  'Entreprise': ['company', 'company_name', 'organisation', 'organization'],
}

export const PROSPECTION_CANONICAL_FIELDS = [
  { key: 'name', label: 'Nom complet', aliases: ['name', 'nom', 'full_name', 'fullname'] },
  { key: 'firstName', label: 'Prénom', aliases: ['first_name', 'firstname', 'prenom', 'given_name'] },
  { key: 'lastName', label: 'Nom', aliases: ['last_name', 'lastname', 'surname', 'family_name'] },
  { key: 'email', label: 'E-mail', aliases: ['email', 'e-mail', 'mail'] },
  { key: 'phone', label: 'Téléphone', aliases: ['phone', 'telephone', 'tel', 'mobile', 'phone_number'] },
  { key: 'age', label: 'Âge', aliases: ['age'] },
  { key: 'city', label: 'Ville', aliases: ['city', 'ville', 'locality'] },
  { key: 'country', label: 'Pays', aliases: ['country', 'pays'] },
  { key: 'postalCode', label: 'Code postal', aliases: ['postal_code', 'postcode', 'zip', 'zipcode', 'code_postal'] },
  { key: 'address', label: 'Adresse', aliases: ['address', 'street', 'adresse'] },
] as const

const aliasLabelByField = new Map(
  Object.entries(PROSPECTION_FIELD_ALIASES).flatMap(([label, names]) => names.map(name => [name, label] as const)),
)
const suggestedFieldAliases = new Set(Object.values(PROSPECTION_FIELD_ALIASES).flat())

export function getProspectionFieldLabel(field: string): string {
  return aliasLabelByField.get(field.toLowerCase()) ?? field.replace(/[._-]/g, ' ').replace(/\\b\\w/g, letter => letter.toUpperCase())
}

export function readProspectionField(record: Record<string, unknown>, field: string): string {
  const value = field.split('.').reduce<unknown>(
    (current, key) => current && typeof current === 'object' ? (current as Record<string, unknown>)[key] : undefined,
    record,
  )
  return value == null ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value)
}

export function buildProspectionFieldMapping(fields: readonly string[]): Record<string, string> {
  const detectedByLowercase = new Map(fields.map(field => [field.toLowerCase(), field]))
  return Object.fromEntries(
    PROSPECTION_CANONICAL_FIELDS.map(item => [
      item.key,
      item.aliases.map(alias => detectedByLowercase.get(alias)).find(Boolean) ?? '',
    ]),
  )
}

export function getSuggestedProspectionFields(fields: readonly string[]): string[] {
  return fields.filter(field => suggestedFieldAliases.has(field.toLowerCase()))
}
