type Env = Record<string, string | undefined>
export const MISSED_CALL_ASSIGNEES = ['Laura Sanchez', 'William Carcamo', 'Kathering Silva', 'Gabriela']
export type SavedCall = { id: number; clientNumber: string; status?: string; assignedTo?: string; contacts?: { id: string; name: string; email: string }[]; contactLookupFailed?: boolean }
export type SavedReport = { report_date: string; share_token: string; claim_id: string; state: string; added_count?: number; payload: { calls: SavedCall[]; warning?: string; leadManagementMembers: string[] }; created_at: string; updated_at: string }
export function validReportDate(date: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(date)) && new Date(date).toISOString().slice(0,10) === date
}
export async function reportStore<T = unknown>(env: Env, path: string, method = 'GET', body?: unknown): Promise<T> {
  const base = env.VITE_SUPABASE_URL?.replace(/\/$/, '')
  const key = env.SUPABASE_SERVICE_ROLE_KEY
  if (!base || !key) throw new Error('Missed Calls shared storage is not configured.')
  const rest = base.endsWith('/rest/v1') ? base : `${base}/rest/v1`
  const response = await fetch(`${rest}/${path}`, { method, headers: { apikey:key, Authorization:`Bearer ${key}`, 'Content-Type':'application/json', Prefer:'return=representation' }, ...(body === undefined ? {} : { body:JSON.stringify(body) }), signal:AbortSignal.timeout(20000) })
  const payload = await response.json().catch(() => null)
  const code = (payload as {code?:string} | null)?.code
  if (!response.ok) throw new Error(code === 'PGRST205' || code === 'PGRST202' ? 'Missed Calls storage needs the create-missed-call-reports.sql migration.' : 'Unable to load or save the shared Missed Calls report. Please retry.')
  return payload as T
}
export async function findReport(env: Env, date: string, token?: string): Promise<SavedReport | undefined> {
  const query = new URLSearchParams({ select:'*', limit:'1', ...(token ? {share_token:`eq.${token}`,state:'eq.ready'} : {report_date:`eq.${date}`}) })
  return (await reportStore<SavedReport[]>(env,`missed_call_reports?${query}`))[0]
}
export function publicReport(report: SavedReport, shared = false) {
  return { ...report.payload, leadManagementMembers:MISSED_CALL_ASSIGNEES, reportDate:report.report_date, state:report.state, savedAt:report.created_at, updatedAt:report.updated_at, ...(!shared ? { shareToken:report.share_token } : {}) }
}
