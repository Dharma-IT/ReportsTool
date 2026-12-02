import type { WeeklyReport } from '../components/weekly-types'

function pause(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason)
    const aborted = () => { clearTimeout(timer); reject(signal?.reason) }
    const timer = setTimeout(() => { signal?.removeEventListener('abort', aborted); resolve() }, ms)
    signal?.addEventListener('abort', aborted, { once: true })
  })
}

export async function fetchWeeklyReport(url: string, signal?: AbortSignal): Promise<WeeklyReport> {
  for (let attempt = 0; ; attempt++) {
    let response: Response
    try {
      response = await fetch(url, { signal, cache: 'no-store' })
    } catch (error) {
      if (signal?.aborted) throw error
      if (!(error instanceof TypeError)) throw error
      if (attempt >= 2) throw new Error('The reporting server could not be reached. Please retry.', { cause: error })
      await pause((attempt + 1) * 1000, signal)
      continue
    }
    if ([502, 503, 504].includes(response.status) && attempt < 2) {
      await pause((attempt + 1) * 1000, signal)
      continue
    }
    if (!response.headers.get('content-type')?.includes('application/json')) throw new Error(`The reporting server returned an unexpected response (${response.status}). Please retry.`)
    const payload = await response.json()
    if (!response.ok) throw new Error(payload.message ?? `Unable to load the weekly report (${response.status}).`)
    return payload as WeeklyReport
  }
}
