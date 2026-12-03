import { biginGet } from './bigin-transactions.js'

export function normalizeContactPhone(value) {
  const digits = String(value || '').replace(/\D/g, '').replace(/^00/, '')
  return digits.length === 11 && digits.startsWith('1') ? digits.slice(1) : digits
}

export async function matchBiginContacts(numbers, env, get = biginGet) {
  const matches = new Map()
  const unique = [...new Set(numbers.map(normalizeContactPhone).filter(phone => phone.length >= 7))]
  let failed = 0
  for (let offset = 0; offset < unique.length; offset += 4) {
    await Promise.all(unique.slice(offset, offset + 4).map(async phone => {
      try {
        const contacts = new Map()
        for (let page = 1; page <= 10; page++) {
          const result = await get('/Contacts/search?' + new URLSearchParams({ phone, page: String(page), per_page: '200', fields: 'Full_Name,First_Name,Last_Name,Email,Phone,Mobile' }), env)
          for (const contact of result.data || []) {
            if ([contact.Phone, contact.Mobile].some(value => normalizeContactPhone(value) === phone)) {
              contacts.set(contact.id, { id: contact.id, name: contact.Full_Name || [contact.First_Name, contact.Last_Name].filter(Boolean).join(' ') || 'Unnamed contact', email: contact.Email || '' })
            }
          }
          if (!result.info?.more_records) break
          if (page === 10) throw new Error('Contact search limit reached')
        }
        matches.set(phone, [...contacts.values()])
      } catch { failed++; matches.set(phone, null) }
    }))
  }
  return { matches, failed }
}
