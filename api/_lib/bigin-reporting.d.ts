export function configureBiginReporting(env: Record<string, string | undefined>): void
export function biginReportOwners(token?: string): Promise<Array<{ id: string; firstName: string; lastName: string; archived: boolean }>>
export function biginReportSearch<T>(module: string, query: Record<string, unknown>, token?: string): Promise<T[]>
export function biginReportPost<T>(path: string, body: Record<string, unknown>, token?: string): Promise<T>
export function biginReportGet<T>(url?: string, token?: string): Promise<T>

export function appointmentDealSummary(fromDate: string, toDate: string, start: string, end: string): Promise<{ originalAppointments: number; rescheduledAppointments: number; historyNotice: string; totalDeals: number; total: number; unclassified: number; bySource: Record<string, number>; totalAppointments: { total: number; unclassified: number; bySource: Record<string, number> }; validAppointments: { total: number; unclassified: number; bySource: Record<string, number> } }>

export function syncAppointmentHistory(): Promise<void>
