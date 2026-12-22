import { getHistoricalShopifySales, getSavedShopifySales, getSavedShopifySalesDates, getSavedShopifyMonth, syncShopifySales, updateHistoricalShopifySales } from '../_lib/shopify-sales.js'
import { importTikTokCsv } from '../_lib/tiktok-import.js'
import { importTikTokFeeFiles } from '../_lib/tiktok-fees.js'
import { saveProcessingFeeOverride } from '../_lib/shopify-sales.js'

export const config = { api: { bodyParser: { sizeLimit: '45mb' } } }

export default async function handler(request, response) {
  if (!['GET', 'POST'].includes(request.method)) {
    response.setHeader('Allow', 'GET, POST')
    return response.status(405).json({ message: 'Method not allowed' })
  }

  try {
    const body = typeof request.body === 'string' ? JSON.parse(request.body) : request.body ?? {}
    const result = request.method === 'GET'
      ? request.query?.month === '1'
        ? await getSavedShopifyMonth(String(request.query?.date ?? ''))
        : request.query?.history === '1'
        ? await getHistoricalShopifySales()
        : request.query?.dates === '1'
        ? await getSavedShopifySalesDates()
        : await getSavedShopifySales(String(request.query?.date ?? ''))
      : body.mode === 'processing-fee-override'
        ? await saveProcessingFeeOverride(body.date, body.value)
        : body.mode === 'tiktok-fees'
        ? await importTikTokFeeFiles(body.files)
        : body.mode === 'tiktok-import'
        ? await importTikTokCsv(body.date, body.csv)
        : body.mode === 'history'
        ? await updateHistoricalShopifySales(body.date)
        : await syncShopifySales(body.date)
    response.setHeader('Cache-Control', 'no-store')
    return response.status(200).json(result)
  } catch (error) {
    return response.status(502).json({
      message: error instanceof Error ? error.message : 'Unable to fetch Shopify sales',
    })
  }
}
