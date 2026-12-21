import { useEffect, useRef, useState } from 'react'
import { createAdsAutosave } from './ads-autosave'
import type { SaveStatus } from './ads-autosave'

export type ExpenseValues = Partial<Record<'operationCost' | 'adsCostMeta' | 'adsCostTiktok', number>>
type ExpenseWrite = { date: string; from: string; to: string; expenses: ExpenseValues }
const apiUrl = () => `${['localhost', '127.0.0.1'].includes(window.location.hostname) ? ''
  : (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') || ''}/api/bigin-finance`

export async function fetchBiginExpenseValues(from: string, to: string, allowUninitialized = false) {
  const response = await fetch(`${apiUrl()}?${new URLSearchParams({ expenses: '1', from, to })}`, { cache: 'no-store' })
  const payload = await response.json() as { expenses?: ExpenseValues; message?: string; code?: string }
  if (allowUninitialized && payload.code === 'EXPENSE_STORAGE_UNAVAILABLE') return {}
  if (!response.ok) throw new Error(payload.message || 'Unable to load saved expenses.')
  return payload.expenses ?? {}
}

export function useBiginExpenseAutosave(enabled: boolean, from: string, to: string) {
  const scope = `${from}|${to}`
  const [record, setRecord] = useState<{ scope: string; values: ExpenseValues; drafts: Partial<Record<keyof ExpenseValues, string>> }>({ scope: '', values: {}, drafts: {} })
  const current = useRef(record)
  const [loadFailure, setLoadFailure] = useState<{ scope: string; message: string } | null>(null)
  const loadError = loadFailure?.scope === scope ? loadFailure.message : ''
  const [reload, setReload] = useState(0)
  const [statuses, setStatuses] = useState<Record<string, { status: SaveStatus; error?: string }>>({})
  const [queue] = useState(() => createAdsAutosave<ExpenseWrite>(async (row) => {
    const response = await fetch(apiUrl(), { method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: row.from, to: row.to, expenses: row.expenses }), keepalive: true })
    const payload = await response.json() as { message?: string }
    if (!response.ok) throw new Error(payload.message || 'Unable to save Bigin expenses.')
  }, (date, status, error) => setStatuses((values) => ({ ...values, [date]: { status, error } })), 1000))

  useEffect(() => {
    if (!enabled || !from || !to || from > to) return
    let cancelled = false
    void (async () => {
      if (!await queue.flushAll()) throw new Error('An expense edit could not be saved. Retry saving before switching reports.')
      const values = await fetchBiginExpenseValues(from, to)
      if (cancelled) return
      const next = { scope, values, drafts: {} }
      setLoadFailure(null)
      current.current = next; setRecord(next)
    })().catch((error: unknown) => {
      if (!cancelled) setLoadFailure({ scope, message: error instanceof Error ? error.message : 'Unable to load expenses.' })
    })
    return () => { cancelled = true }
  }, [enabled, from, to, scope, reload, queue])

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (queue.hasPending()) { event.preventDefault(); event.returnValue = '' }
    }
    window.addEventListener('beforeunload', warn)
    return () => { window.removeEventListener('beforeunload', warn); void queue.flushAll() }
  }, [queue])

  function edit(field: keyof ExpenseValues, text: string) {
    const value = text === '' ? 0 : Number(text)
    if (!Number.isFinite(value) || value < 0 || value > 999999999999.99 || current.current.scope !== scope) return
    const next = { scope, values: { ...current.current.values, [field]: Math.round((value + Number.EPSILON) * 100) / 100 },
      drafts: { ...current.current.drafts, [field]: text } }
    current.current = next; setRecord(next)
    queue.schedule({ date: scope, from, to, expenses: next.values })
  }
  return { values: record.scope === scope ? record.values : {}, drafts: record.scope === scope ? record.drafts : {},
    edit, loading: record.scope !== scope, loadError, statuses,
    flush: () => queue.flushAll(), retry: async () => { if (await queue.flushAll()) setReload((value) => value + 1) } }
}
