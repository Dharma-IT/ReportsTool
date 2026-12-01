import { useState } from 'react'
import type { BiginItem, BiginTransaction } from '../../api/_lib/bigin-transactions'
import { downloadCsv } from '../lib/csv'

const apiBase = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') || ''

export default function BiginTransactionsExport({ rows, filename, disabled }: {
  rows: BiginTransaction[]; filename: string; disabled: boolean
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function exportTransactions() {
    setBusy(true); setError('')
    try {
      const items: BiginItem[] = []
      for (let index = 0; index < rows.length; index += 20) {
        const ids = rows.slice(index, index + 20).map(row => row.id).join(',')
        const base = ['localhost', '127.0.0.1'].includes(window.location.hostname) ? '' : apiBase
        const response = await fetch(`${base}/api/bigin-items?${new URLSearchParams({ ids })}`)
        const payload = await response.json()
        if (!response.ok) throw new Error(payload.message || 'Unable to load product descriptions.')
        items.push(...payload.items)
      }
      const descriptions = new Map<string, string[]>()
      for (const item of items) {
        const parts = descriptions.get(item.dealId) || []
        // Do not supply a fabricated quantity to the pricing verifier.
        if (item.quantity === null || !Number.isInteger(item.quantity) || item.quantity <= 0) {
          throw new Error('Some products have no valid quantity in Bigin. Correct them before exporting for the Verifier.')
        }
        parts.push(`${item.quantity}x ${item.name}`)
        descriptions.set(item.dealId, parts)
      }
      if (rows.some(row => !descriptions.has(row.id))) throw new Error('Some transactions have no products in Bigin. Correct them before exporting for the Verifier.')
      downloadCsv(filename,
        ['Paid date', 'Deal owner', 'Total Collected', 'Associated contact', 'Pipeline', 'Phone number', 'Deal name', 'Deal stage', 'Tender Note', 'Description', 'Discount Name'],
        rows.map(row => [row.paidDate, row.owner, row.amount, row.contact, row.pipeline, row.phone, row.dealName, row.stage,
          row.paymentNotes || '', descriptions.get(row.id)!.join(', '), '']))
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Unable to export transactions.')
    } finally { setBusy(false) }
  }
  return <div><button type="button" className="bigin-export-button" aria-label="Export transactions CSV"
    disabled={disabled || busy || !rows.length} onClick={exportTransactions}>{busy ? 'Preparing CSV…' : 'Export CSV'}</button>
    {error && <p role="alert">{error}</p>}</div>
}
