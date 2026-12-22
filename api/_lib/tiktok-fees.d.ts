export type TikTokFeeFiles = Partial<Record<'settled' | 'unsettled', { base64: string }>>
export function importTikTokFeeFiles(files: TikTokFeeFiles): Promise<{
  updatedOrders: number; updatedDates: string[]; unmatched: string[]; preservedSettled: number;
  dateMismatches: { orderId: string; reportDate: string; createdDate: string }[];
  failures: { date: string; message: string }[]; settledOrders: number; unsettledOrders: number; skippedRows: number
}>
