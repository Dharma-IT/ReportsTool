import { downloadCsv } from '../lib/csv'

export default function CsvExportButton<T>({ filename, columns, rows, disabled, label }: {
  filename: string
  columns: readonly { key: keyof T; label: string }[]
  rows: readonly T[]
  disabled: boolean
  label: string
}) {
  return <button type="button" className="bigin-export-button" disabled={disabled || !rows.length}
    aria-label={label} title="Export all rows in the applied date range"
    onClick={() => downloadCsv(filename, columns.map(column => column.label), rows.map(row => columns.map(column => row[column.key])))}>
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5" /></svg>
    Export CSV
  </button>
}
