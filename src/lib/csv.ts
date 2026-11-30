function csvCell(value: unknown): string {
  let text = value == null ? '' : String(value)
  // Keep imported text from being evaluated as a spreadsheet formula.
  if (typeof value === 'string' && /^\s*[=+\-@]/.test(text)) text = `'${text}`
  return `"${text.replace(/"/g, '""')}"`
}

export function createCsv(headers: readonly string[], rows: readonly (readonly unknown[])[]): string {
  return '\uFEFF' + [headers, ...rows].map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n'
}

export function downloadCsv(filename: string, headers: readonly string[], rows: readonly (readonly unknown[])[]) {
  const url = URL.createObjectURL(new Blob([createCsv(headers, rows)], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
