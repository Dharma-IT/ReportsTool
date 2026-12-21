const fields = { operationCost: 'operation_cost', adsCostMeta: 'ads_cost_meta', adsCostTiktok: 'ads_cost_tiktok' }

function connection(env) {
  const base = env.VITE_SUPABASE_URL?.trim().replace(/\/$/, '')
  const key = env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  if (!base || !key) throw new Error('Bigin finance expense storage is not configured.')
  return { url: `${base.endsWith('/rest/v1') ? base : `${base}/rest/v1`}/bigin_finance_expenses`,
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' } }
}

function validateRange(from, to) {
  const valid = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && Number.isFinite(Date.parse(`${value}T12:00:00Z`)) && new Date(`${value}T12:00:00Z`).toISOString().slice(0, 10) === value
  if (!valid(from) || !valid(to) || from > to) throw Object.assign(new Error('Choose a valid expense date range.'), { status: 400 })
}

function result(row) {
  return Object.fromEntries(Object.entries(fields).filter(([, column]) => row?.[column] != null)
    .map(([field, column]) => [field, Number(row[column])]))
}

function storageError(payload, fallback) {
  if (payload.code === 'PGRST205' || payload.code === '42P01') {
    return Object.assign(new Error('Manual expense saving is not available yet. Contact your administrator to initialize finance storage.'), { status: 503, code: 'EXPENSE_STORAGE_UNAVAILABLE' })
  }
  return new Error(payload.message || fallback)
}

export async function getBiginFinanceExpenses(from, to, env = process.env) {
  validateRange(from, to)
  const { url, headers } = connection(env)
  const query = new URLSearchParams({ from_date: `eq.${from}`, to_date: `eq.${to}`, limit: '1' })
  const response = await fetch(`${url}?${query}`, { headers, cache: 'no-store' })
  const payload = await response.json()
  if (!response.ok) throw storageError(payload, 'Unable to load saved Bigin expenses.')
  return { from, to, expenses: result(payload[0]) }
}

export async function saveBiginFinanceExpenses(body, env = process.env) {
  const { from, to, expenses } = body ?? {}
  validateRange(from, to)
  if (!expenses || typeof expenses !== 'object' || Array.isArray(expenses) || !Object.keys(expenses).length
    || Object.keys(expenses).some((field) => !Object.hasOwn(fields, field))) {
    throw Object.assign(new Error('Provide valid finance expense fields.'), { status: 400 })
  }
  const row = { from_date: from, to_date: to, updated_at: new Date().toISOString() }
  for (const [field, value] of Object.entries(expenses)) {
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 999999999999.99) {
      throw Object.assign(new Error('Expense amounts must be non-negative numbers.'), { status: 400 })
    }
    row[fields[field]] = Math.round((value + Number.EPSILON) * 100) / 100
  }
  const { url, headers } = connection(env)
  const response = await fetch(`${url}?on_conflict=from_date,to_date`, {
    method: 'POST', headers: { ...headers, Prefer: 'resolution=merge-duplicates,return=representation' }, body: JSON.stringify(row),
  })
  const payload = await response.json()
  if (!response.ok) throw storageError(payload, 'Unable to save Bigin expenses.')
  return { from, to, expenses: result(payload[0]) }
}
