import { getBiginFinance } from './_lib/bigin-finance.js'
import { getBiginFinanceExpenses, saveBiginFinanceExpenses } from './_lib/bigin-finance-expenses.js'
export default async function handler(request, response) {
  response.setHeader('Cache-Control', 'no-store')
  if (!['GET', 'PUT'].includes(request.method)) { response.setHeader('Allow', 'GET, PUT'); return response.status(405).json({message:'Method not allowed'}) }
  try {
    const query = new URL(request.url, 'http://localhost').searchParams
    const result = request.method === 'PUT'
      ? await saveBiginFinanceExpenses(typeof request.body === 'string' ? JSON.parse(request.body) : request.body)
      : query.get('expenses') === '1'
        ? await getBiginFinanceExpenses(query.get('from'), query.get('to'))
        : await getBiginFinance(query)
    return response.status(200).json(result)
  }
  catch (error) { return response.status(error.status || 502).json({message:error.message, code:error.code}) }
}
