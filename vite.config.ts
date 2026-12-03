import { applyWeeklyAircall } from './api/_lib/weekly-aircall.ts'
import { weeklyMessageDeals } from './api/_lib/weekly-messages.ts'
import { dailySalesOwnerOverride } from './api/_lib/daily-attribution.ts'
import { configureBiginReporting, biginReportSearch, biginReportPost, biginReportOwners, biginReportGet } from './api/_lib/bigin-reporting.js'
import { getBiginFinance } from './api/_lib/bigin-finance.js'
import { matchBiginContacts, normalizeContactPhone } from './api/_lib/bigin-phone-contacts.js'
import { findReport, publicReport, reportStore, validReportDate, type SavedReport } from './api/_lib/missed-call-reports'
import { authorizeOrders, getBiginOrders } from './api/_lib/bigin-orders.js'
import { getBiginTransactions, getBiginItems } from './api/_lib/bigin-transactions.js'
import { aggregateCsDeals, type CsSourceMetrics } from './api/_lib/weekly-cs.ts'
import { AircallLedger, agentCallMetrics, summarizeAircall, type LedgerRecord, talkSeconds } from './api/_lib/aircall-ledger.ts'
import { weeklyRevenueAdjustments, csInjectionUnits, weeklyProductCategory, canonicalWeeklySeller, addAppointment, type AppointmentBucket } from './api/_lib/weekly-summary.ts'
import { aggregateWeeklyAircall, aircallCallsFromCsv, contactName, combineWeeklyContact, type AircallMetric, type DoxyMetric } from './api/_lib/weekly-contact.ts'
import { execFile, spawn } from 'node:child_process'
import { existsSync, openSync, rmSync, writeFileSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { resolve } from 'node:path'
import { promisify } from 'node:util'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import { todoRequest } from './api/_lib/todo.js'
import react from '@vitejs/plugin-react'
import { createOnlineStripe } from './api/_lib/stripe-online.ts'
import { fetchShopifySupplementContacts, getSavedShopifyOrderDates, getSavedShopifyOrders, syncShopifyOrders } from './api/_lib/shopify-orders.js'
import { getHistoricalShopifySales, getSavedShopifySales, getSavedShopifySalesDates, getSavedShopifyMonth, syncShopifySales, updateHistoricalShopifySales } from './api/_lib/shopify-sales.js'
import { getSavedShopifyCogs, getSavedShopifyCogsDates, saveShopifyCogs, syncShopifyCogs } from './api/_lib/shopify-cogs.js'
import { fetchGoogleAdsCost } from './api/_lib/google-ads.js'
import { fetchMetaAdsCost } from './api/_lib/meta-ads.js'
import { getSupplementsAds, saveSupplementsAds } from './api/_lib/supplements-ads.js'
import { createSupplementProduct, deleteSupplementProduct, getSupplementProducts, updateSupplementProduct } from './api/_lib/supplement-products.js'

const execFileAsync = promisify(execFile)
const ACCOUNT_ID = 'act_653630476536860'
const GRAPH_VERSION = 'v20.0'
const SMG_CAMPAIGN_PATTERNS = [
  '{sp} smg campaign - 2047 [new ppl]',
  '{sp} smg campaign - 2047 [broad]',
  '{sp} smg campaign - 0123 v3 - secondary',
  '{sp} smg campaign - 0123 v2 - secondary',
  '{sp} smg campaign - new ppl - 0123 v3',
]
const CALL_CONFIRMATION_AGENTS = ['William Carcamo', 'Kathering Silva']
const BUSINESS_HOURS_END = 19
const RESPOND_IO_ORGANIZATION_ID = '236383'
const RESPOND_IO_SPACE_ID = '238284'
const AGENT_REPORT_AGENTS = [
  { name: 'Belizabett Gonzalez', aliases: ['Belizabett Gonzalez'] },
  { name: 'Laura Sanchez', aliases: ['Laura Sanchez', 'Laura Alejandra Sanchez Pinto'] },
  { name: 'William Carcamo', aliases: ['William Carcamo'] },
  { name: 'Kathering Silva', aliases: ['Kathering Silva'] },
  { name: 'Zara Meza', aliases: ['Zara Meza'] },
]
const DAILY_CS_AGENTS = [
  { name: 'Arles Martinez', aliases: ['Arles Martinez'] },
  { name: 'Aline Strelow', aliases: ['Aline Strelow', 'Ailene Nuevas', 'Alice F', 'Alice Strelow'] },
  { name: 'Brayam Zuluaga', aliases: ['Brayam Zuluaga', 'Brayan Zuluaga'] },
  { name: 'Edmilson Morales', aliases: ['Edmilson Morales', 'Edmilson Velasquez'] },
]
const DAILY_SALES_AGENTS = [
  { name: 'Andres Castro', aliases: ['Andres Castro', 'Andrés Castro'] },
  { name: 'Alejandra Oyala', aliases: ['Alejandra Oyala', 'Alejandra Olaya'] },
  { name: 'Ailin Isabel', aliases: ['Ailin Isabel', 'Ailín Isabel'] },
]
const APPOINTMENT_NUTRITIONISTS = [
  { name: 'Maria Sandoval', aliases: ['Maria Sandoval'] },
  { name: 'Paula Alfonso', aliases: ['Paula Alfonso'] },
]
const STAFF_PERFORMANCE_REPORT = [
  { name: 'Belizabett Gonzalez', respondAliases: ['Belizabett Gonzalez'], hubSpotAliases: ['Belizabett Gonzalez'], hasCalls: true },
  { name: 'Carol Fernandes', respondAliases: ['Carolina Lopez'], hubSpotAliases: ['Carol Fernandes'], hasCalls: false },
  { name: 'Laura Sanchez', respondAliases: ['Laura Sanchez'], hubSpotAliases: ['Laura Sanchez'], hasCalls: true },
  { name: 'Natasha Lorente', respondAliases: ['Jose Lorente'], hubSpotAliases: ['Natasha Lorente'], hasCalls: false },
  { name: 'William Carcamo', respondAliases: ['William Carcamo'], hubSpotAliases: ['William Carcamo'], hasCalls: true },
  { name: 'Kathering Silva', respondAliases: ['Kathering Silva'], hubSpotAliases: ['Kathering Silva'], hasCalls: true },
  { name: 'Zara Meza', respondAliases: ['Zara Meza'], hubSpotAliases: ['Zara Meza'], hasCalls: true },
]
const WEEKLY_LM_AGENTS = [
  { name: 'Laura Sanchez', aliases: ['Laura Sanchez', 'Laura Alejandra Sanchez Pinto'] },
  { name: 'William Carcamo', aliases: ['William Carcamo'] },
]
const WEEKLY_CC_AGENTS = [
  { name: 'Kathering Silva', aliases: ['Kathering Silva'] },
]
// Weekly history begins with the Monday-Sunday week containing October 1, 2026.
const WEEKLY_HISTORY_START = '2026-09-28'
// The Public Calls API marks these as missed, but dashboard review confirmed that
// an agent attempted to answer after the caller had already disconnected.
const EXCLUDED_MISSED_CALL_IDS = new Set([3979734082])

type GraphCampaign = {
  id: string
  name: string
  status: string
  effective_status: string
  daily_budget?: string
  lifetime_budget?: string
  budget_remaining?: string
}

type GraphInsight = {
  campaign_id: string
  spend?: string
  impressions?: string
  clicks?: string
  actions?: GraphAction[]
}

type GraphAction = {
  action_type: string
  value?: string
}

type GraphList<T> = {
  data?: T[]
}

type RespondIoContact = Record<string, unknown>

type RespondIoListResponse = {
  items?: RespondIoContact[]
  pagination?: unknown
  message?: string
}

type RespondIoChannel = {
  id: number
  name: string
  source: string
}

type RespondIoChannelResponse = {
  items?: RespondIoChannel[]
  message?: string
}

type RespondIoAnalyticsResponse = {
  opened?: { count?: number }
  values?: Record<string, unknown>
  [key: string]: unknown
}

type RespondIoUser = {
  id: number
  firstName?: string
  lastName?: string
}

type RespondIoUserPerformanceResponse = {
  data?: {
    data?: Array<{ userId: number; outgoingMessageCount?: number }>
  }
}

type AircallUser = {
  id?: number
  name?: string
  email?: string
}

type AircallNumber = {
  name?: string
  digits?: string
}

type AircallIvrOption = {
  title?: string
  key?: string
  branch?: string
  transition_started_at?: string
  transition_ended_at?: string
}

type AircallCall = {
  id: number
  direction: string
  status: string
  missed_call_reason: string | null
  started_at: number
  answered_at: number | null
  ended_at: number
  duration: number
  archived: boolean
  raw_digits: string
  user?: AircallUser | null
  assigned_to?: AircallUser | null
  transferred_by?: AircallUser | null
  transferred_to?: AircallUser | null
  number?: AircallNumber | null
  tags?: { name?: string }[]
  comments?: unknown[]
  recording_short_url?: string | null
  voicemail_short_url?: string | null
  ivr_options_selected?: AircallIvrOption[]
}

type AircallCallsResponse = {
  calls?: AircallCall[]
  meta?: {
    next_page_link?: string | null
  }
  message?: string
}

type AircallAssignee = {
  name: string
  email: string | null
  source: 'direct'
}

type AircallWebhookPayload = {
  event?: string
  resource?: string
  timestamp?: number
  token?: string
  data?: AircallCall
}

type StoredAircallRingEvent = {
  call_id: number
  agent_name: string | null
  event_timestamp: number
}

type HubSpotTask = {
  id: string
  properties: {
    hs_createdate?: string | null
    hs_task_contact_phone?: string | null
    hs_task_status?: string | null
    hs_task_subject?: string | null
    hubspot_owner_id?: string | null
  }
}

type HubSpotTaskSearchResponse = {
  results?: HubSpotTask[]
  paging?: { next?: { after?: string } }
  message?: string
}

type HubSpotOwner = {
  id: string
  firstName?: string
  lastName?: string
  archived?: boolean
}

type HubSpotDeal = {
  id: string
  properties: Record<string, string | null | undefined>
}

type HubSpotLineItem = {
  id: string
  properties: Record<string, string | null | undefined>
}

type HubSpotSearchResponse<T> = {
  results?: T[]
  paging?: { next?: { after?: string } }
  total?: number
  message?: string
}

function facebookBudgetApi(token: string): Plugin {
  return {
    name: 'facebook-budget-api',
    configureServer(server) {
      server.middlewares.use('/api/smg-campaign-budgets', async (request, response) => {
        try {
          if (!token) {
            sendJson(response, 500, {
              message: 'Missing FACEBOOK_SYSTEM_ACCESS_TOKEN in .env.local.',
            })
            return
          }

          const requestUrl = new URL(request.url ?? '', 'http://localhost')
          const timezone = requestUrl.searchParams.get('timezone') || 'America/New_York'

          if (timezone !== 'America/New_York') {
            sendJson(response, 400, {
              message: 'Meta budget reports must use America/New_York timezone.',
            })
            return
          }

          const reportDate = requestUrl.searchParams.get('date') || getYesterdayInNewYork()
          const campaigns = await graphGet<GraphList<GraphCampaign>>(`${ACCOUNT_ID}/campaigns`, {
            fields:
              'id,name,status,effective_status,daily_budget,lifetime_budget,budget_remaining',
            limit: '200',
            access_token: token,
          })

          // Current status is only appropriate for the live budget figure. A campaign
          // can be switched off after reportDate and still have spend/results for that
          // day, so historical totals and rows must be driven by dated insights.
          const activeCampaigns = (campaigns.data ?? []).filter(
            (campaign) => campaign.effective_status === 'ACTIVE',
          )

          const insights = await graphGet<GraphList<GraphInsight>>(`${ACCOUNT_ID}/insights`, {
            fields: 'campaign_id,spend,impressions,clicks,actions',
            level: 'campaign',
            time_range: JSON.stringify({ since: reportDate, until: reportDate }),
            limit: '200',
            access_token: token,
          })

          const insightsByCampaign = new Map(
            (insights.data ?? []).map((insight) => [insight.campaign_id, insight]),
          )
          const reportCampaigns = (campaigns.data ?? []).filter(
            (campaign) =>
              campaign.effective_status === 'ACTIVE' || insightsByCampaign.has(campaign.id),
          )
          const reportSmgCampaigns = reportCampaigns.filter((campaign) =>
            isSmgCampaign(campaign.name),
          )
          const reportJobCampaigns = reportCampaigns.filter(
            (campaign) => isJobCampaign(campaign.name) && !isSmgCampaign(campaign.name),
          )

          sendJson(response, 200, {
            reportDate,
            timezone,
            fetchedAt: new Date().toISOString(),
            accountName: 'Dtrix Ad Account #1',
            accountId: ACCOUNT_ID,
            currency: 'USD',
            metaTotalDailyBudget: activeCampaigns.reduce((total, campaign) =>
              total + (centsToDollars(campaign.daily_budget) ?? 0), 0),
            metaTotalSpending: (insights.data ?? []).reduce(
              (total, insight) => total + (decimalStringToNumber(insight.spend) ?? 0),
              0,
            ),
            // Keep job campaigns in the saved breakdown so the sheet can subtract
            // their spend without changing the all-campaign dashboard total.
            campaigns: [...reportSmgCampaigns, ...reportJobCampaigns].map((campaign) => {
              const insight = insightsByCampaign.get(campaign.id)

              return {
                campaignId: campaign.id,
                campaignName: campaign.name,
                status: campaign.status,
                effectiveStatus: campaign.effective_status,
                dailyBudget: centsToDollars(campaign.daily_budget),
                lifetimeBudget: centsToDollars(campaign.lifetime_budget),
                budgetRemaining: centsToDollars(campaign.budget_remaining),
                spendYesterday: decimalStringToNumber(insight?.spend),
                impressionsYesterday: integerStringToNumber(insight?.impressions),
                clicksYesterday: integerStringToNumber(insight?.clicks),
                resultsYesterday: getMessagingConversationResults(insight),
              }
            }),
          })
        } catch (error) {
          sendJson(response, 500, {
            message: error instanceof Error ? error.message : 'Unable to fetch Facebook data.',
          })
        }
      })
    },
  }
}

function respondIoReportMetricsApi(apiToken: string, analyticsToken: string): Plugin {
  return {
    name: 'respond-io-report-metrics-api',
    configureServer(server) {
      server.middlewares.use('/api/respondio-login', async (_request, response) => {
        try {
          const stdout = openSync('respond-login.out.log', 'a')
          const stderr = openSync('respond-login.err.log', 'a')
          const child = spawnNodeScript(['respond-login.mjs', '--profile'], {
            cwd: getAppRoot(),
            detached: true,
            stdio: ['ignore', stdout, stderr],
          })

          child.unref()
          sendJson(response, 202, {
            message:
              'respond.io login opened. Complete login and open Reports > Conversations in the browser window.',
          })
        } catch (error) {
          sendJson(response, 500, {
            message:
              error instanceof Error ? error.message : 'Unable to open respond.io login window.',
          })
        }
      })

      server.middlewares.use('/api/respondio-report-metrics', async (request, response) => {
        try {
          if (!apiToken) {
            sendJson(response, 500, {
              message: 'Missing RESPOND_IO_ACCESS_TOKEN in .env.local.',
            })
            return
          }

          const requestUrl = new URL(request.url ?? '', 'http://localhost')
          const reportDate = requestUrl.searchParams.get('date') || getYesterdayInNewYork()
          const platform = requestUrl.searchParams.get('platform') ?? 'all'
          const channels = await respondIoGet<RespondIoChannelResponse>('space/channel', apiToken, {
            limit: '100',
          })
          const excludedTiktokChannel = (channels.items ?? []).find(
            (channel) => channel.name === 'PT - 2034',
          )
          const enMetaChannel = (channels.items ?? []).find(
            (channel) => channel.name === '{EN} Dharma - (561) 884-4041',
          )

          if (!analyticsToken) {
            if (process.env.RENDER) {
              sendJson(response, 500, {
                message:
                  'Missing RESPOND_IO_ANALYTICS_ACCESS_TOKEN in Render. Browser login only works for local saved-session fetching.',
              })
              return
            }

            const report = await runRespondIoSessionReport(
              reportDate,
              platform,
              enMetaChannel?.id,
              excludedTiktokChannel?.id,
            )
            sendJson(response, 200, {
              ...report,
              excludedTiktokChannel: report.excludedTiktokChannel ?? excludedTiktokChannel,
            })
            return
          }

          const meta = await fetchRespondReportGroup({
            token: analyticsToken,
            reportDate,
            adPlatform: 'meta',
            includedChannelIds: getIncludedMetaChannelIds(channels.items ?? [], excludedTiktokChannel?.id),
          })
          const tiktok = await fetchRespondReportGroup({
            token: analyticsToken,
            reportDate,
            adPlatform: 'tiktok',
          })
          const enMeta = enMetaChannel
            ? await fetchRespondReportGroup({
                token: analyticsToken,
                reportDate,
                adPlatform: 'meta',
                includedChannelIds: [enMetaChannel.id],
              })
            : null

          sendJson(response, 200, {
            reportDate,
            timezone: 'America/New_York',
            excludedTiktokChannel,
            metrics: {
              enMeta: enMeta?.totalCount ?? null,
              newRespondMeta: meta.newCount,
              totalRespondMeta: meta.totalCount,
              newRespondTiktok: tiktok.newCount,
              totalRespondTiktok: tiktok.totalCount,
            },
          })
        } catch (error) {
          sendJson(response, 500, {
            message: error instanceof Error ? error.message : 'Unable to fetch respond.io report.',
          })
        }
      })
    },
  }
}

function tiktokAdsManagerApi(): Plugin {
  return {
    name: 'tiktok-ads-manager-api',
    configureServer(server) {
      server.middlewares.use('/api/tiktok-login', async (_request, response) => {
        try {
          const stdout = openSync('tiktok-login.out.log', 'a')
          const stderr = openSync('tiktok-login.err.log', 'a')
          const child = spawnNodeScript(['tiktok-login.mjs'], {
            cwd: getAppRoot(),
            detached: true,
            stdio: ['ignore', stdout, stderr],
          })

          child.unref()
          sendJson(response, 202, {
            message: 'TikTok Ads Manager login opened. Log in, then close that browser window.',
          })
        } catch (error) {
          sendJson(response, 500, {
            message:
              error instanceof Error ? error.message : 'Unable to open TikTok login window.',
          })
        }
      })

      server.middlewares.use('/api/tiktok-report', async (request, response) => {
        try {
          const requestUrl = new URL(request.url ?? '', 'http://localhost')
          const reportDate = requestUrl.searchParams.get('date') || getYesterdayInNewYork()
          const mode = requestUrl.searchParams.get('mode')
          const args = ['tiktok-report.mjs', `--date=${reportDate}`]

          if (mode === 'manual') {
            args.push('--manual')
          }

          const { stdout } = await execNodeScript(args, {
            cwd: getAppRoot(),
            timeout: 120_000,
          })

          sendJson(response, 200, JSON.parse(String(stdout)))
        } catch (error) {
          const message =
            error && typeof error === 'object' && 'stderr' in error
              ? parseRespondReportError(String(error.stderr))
              : error instanceof Error
                ? error.message
                : 'Unable to fetch TikTok Ads Manager data.'

          sendJson(response, 500, { message })
        }
      })
    },
  }
}

async function runRespondIoSessionReport(
  reportDate: string,
  platform: string,
  enMetaChannelId?: number,
  excludedTiktokChannelId?: number,
) {
  try {
    const channelArgs = [
      ...(enMetaChannelId ? [`--en-meta-channel-id=${enMetaChannelId}`] : []),
      ...(excludedTiktokChannelId
        ? [`--excluded-tiktok-channel-id=${excludedTiktokChannelId}`]
        : []),
    ]
    const { stdout } = await execNodeScript(
      ['respond-report.mjs', `--date=${reportDate}`, `--platform=${platform}`, ...channelArgs],
      {
        cwd: getAppRoot(),
        timeout: 120_000,
      },
    )

    return JSON.parse(String(stdout)) as {
      reportDate: string
      timezone: string
      excludedTiktokChannel?: RespondIoChannel
      metrics: {
        enMeta: number | null
        newRespondMeta: number | null
        totalRespondMeta: number | null
        newRespondTiktok: number | null
        totalRespondTiktok: number | null
      }
    }
  } catch (error) {
    const message =
      error && typeof error === 'object' && 'stderr' in error
        ? parseRespondReportError(String(error.stderr))
        : 'Unable to run saved-session respond.io report.'

    throw new Error(message, { cause: error })
  }
}

function aircallMissedCallsApi(
  apiId: string,
  apiToken: string,
  supabaseUrl: string,
  supabaseServiceRoleKey: string,
  biginEnv: Record<string, string | undefined>,
): Plugin {
  return {
    name: 'aircall-missed-calls-api',
    configureServer(server) {
      server.middlewares.use('/api/missed-call-reports', async (request, response) => {
        response.setHeader('Access-Control-Allow-Origin', '*')
        response.setHeader('Access-Control-Allow-Headers', 'Content-Type')
        response.setHeader('Access-Control-Allow-Methods', 'GET, PATCH, OPTIONS')
        response.setHeader('Cache-Control', 'no-store')
        if (request.method === 'OPTIONS') { response.statusCode=204; response.end(); return }
        try {
          const url = new URL(request.url ?? '', 'http://localhost')
          if (url.searchParams.has('token')) return sendJson(response,410,{message:'Task links are no longer available. Open Missed Calls from the dashboard.'})
          const token = url.searchParams.get('token') || undefined
          const date = url.searchParams.get('date') || ''
          if (token && !/^[a-f0-9-]{36}$/i.test(token)) return sendJson(response,404,{message:'Shared table not found.'})
          if (!token && !date && request.method === 'GET') {
            const rows = await reportStore(biginEnv,'missed_call_reports?select=report_date,state,created_at,updated_at&order=report_date.desc&limit=1000')
            return sendJson(response,200,{rows})
          }
          if (!token && !validReportDate(date)) return sendJson(response,400,{message:'Choose a valid report date.'})
          const report = await findReport(biginEnv,date,token)
          if (!report) return sendJson(response,404,{message:'Saved table not found.'})
          if (request.method === 'GET') {
            if (url.searchParams.get('changes') === '1') {
              if (token) return sendJson(response,403,{message:'History is available on the dashboard only.'})
              return sendJson(response,200,{changes:await reportStore(biginEnv,`missed_call_report_changes?report_date=eq.${report.report_date}&order=id.desc&limit=200`)})
            }
            return sendJson(response,200,publicReport(report,Boolean(token)))
          }
          if (request.method !== 'PATCH') return sendJson(response,405,{message:'Method not allowed.'})
          const body = await readJsonRequest<{ids:string[];field:string;value:string}>(request)
          if (!Array.isArray(body.ids) || !body.ids.length || body.ids.length>10000 || body.ids.some(id=>typeof id!=='string') || new Set(body.ids).size!==body.ids.length) return sendJson(response,400,{message:'Select valid calls.'})
          if (body.field !== 'status' && body.field !== 'assignedTo') return sendJson(response,400,{message:'Only status and assignment can be edited.'})
          if ((body.field==='status' && !['called','not-called'].includes(body.value)) || (body.field==='assignedTo' && body.value!=='' && !WEEKLY_LM_AGENTS.some(a=>a.name===body.value))) return sendJson(response,400,{message:'Choose a valid status or team member.'})
          if (report.state!=='ready' || body.ids.some(id=>!report.payload.calls.some(call=>String(call.id)===id))) return sendJson(response,400,{message:'Select calls in this saved table.'})
          const saved = await reportStore<SavedReport>(biginEnv,'rpc/edit_missed_call_report','POST',{p_date:report.report_date,p_ids:body.ids,p_field:body.field,p_value:body.value,p_source:token?'shared link':'dashboard'})
          return sendJson(response,200,publicReport(saved,Boolean(token)))
        } catch(error) { sendJson(response,502,{message:error instanceof Error?error.message:'Unable to load saved table.'}) }
      })
      server.middlewares.use('/api/aircall-unanswered', async (request, response) => {
        response.setHeader('Access-Control-Allow-Methods','GET, POST, OPTIONS')
        response.setHeader('Cache-Control','no-store')
        if (request.method==='OPTIONS') { response.statusCode=204; response.end(); return }
        let claimed: SavedReport | undefined
        try {
          const url = new URL(request.url ?? '', 'http://localhost')
          const reportDate = url.searchParams.get('date') || getTodayInNewYork()
          if (!validReportDate(reportDate)) throw new Error('Select a valid report date.')
          const existing = await findReport(biginEnv,reportDate)
          if (existing?.state==='ready') return sendJson(response,200,publicReport(existing))
          if (request.method!=='POST') return sendJson(response,405,{message:'Click Fetch to create this report.'})
          if (!apiId || !apiToken) throw new Error('Aircall API credentials are missing.')
          const claim = await reportStore<{claimed:boolean;report:SavedReport}>(biginEnv,'rpc/claim_missed_call_report','POST',{p_date:reportDate})
          if (!claim.claimed) return sendJson(response,claim.report.state==='ready'?200:409,claim.report.state==='ready'?publicReport(claim.report):{message:'This date is already being fetched. Please view it shortly.'})
          claimed = claim.report
          const { from, to } = getNewYorkUnixDayRange(reportDate)
          const calls = await fetchAircallCalls({ apiId, apiToken, from, to, phoneNumber: '', direction: 'inbound', includeTransferredCalls: true })
          const unanswered = calls.filter((call) => call.direction === 'inbound' && call.answered_at === null && call.status === 'done')
          const { matches, failed } = await matchBiginContacts(unanswered.map((call) => call.raw_digits), biginEnv)
          const payload = {
            reportDate,
            warning: failed ? `Bigin contact lookup failed for ${failed} numbers when this report was saved.` : null,
            leadManagementMembers: WEEKLY_LM_AGENTS.map((agent) => agent.name),
            calls: unanswered
              .sort((a, b) => b.started_at - a.started_at)
              .map((call) => ({ id: call.id, clientNumber: call.raw_digits, contacts: matches.get(normalizeContactPhone(call.raw_digits)) ?? [], contactLookupFailed: matches.get(normalizeContactPhone(call.raw_digits)) === null })),
          }
          const saved = await reportStore<SavedReport[]>(biginEnv,`missed_call_reports?report_date=eq.${reportDate}&claim_id=eq.${claimed!.claim_id}`,'PATCH',{state:'ready',payload,updated_at:new Date().toISOString()})
          if (!saved[0]) throw new Error('The fetch expired. Open the saved report again.')
          sendJson(response,200,publicReport(saved[0]))
        } catch (error) {
          if (claimed) await reportStore(biginEnv,`missed_call_reports?report_date=eq.${claimed.report_date}&claim_id=eq.${claimed.claim_id}&state=eq.fetching`,'PATCH',{state:'failed',updated_at:new Date().toISOString()}).catch(()=>{})
          sendJson(response, 500, { message: error instanceof Error ? error.message : 'Unable to fetch Aircall calls.' })
        }
      })
      server.middlewares.use('/api/missed-calls', async (request, response) => {
        try {
          if (!apiId || !apiToken) {
            sendJson(response, 500, {
              message: 'Missing AIRCALL_API_ID or AIRCALL_API_TOKEN in .env.local.',
            })
            return
          }

          const requestUrl = new URL(request.url ?? '', 'http://localhost')
          const reportDate = requestUrl.searchParams.get('date') || getTodayInNewYork()
          const clientNumber = requestUrl.searchParams.get('phone')?.replace(/\D/g, '') ?? ''
          const { from, to } = getNewYorkUnixDayRange(reportDate)
          const calls = await fetchAircallCalls({
            apiId,
            apiToken,
            from,
            to,
            phoneNumber: clientNumber,
          })

          const missedCallRows = calls
            .filter((call) => isUserDidNotAnswerCall(call))
            .filter((call) => !EXCLUDED_MISSED_CALL_IDS.has(call.id))
            .filter((call) =>
              clientNumber ? call.raw_digits.replace(/\D/g, '') === clientNumber : true,
            )
          const lastRungAgents = await fetchLastRungAgents(
            missedCallRows.map((call) => call.id),
            supabaseUrl,
            supabaseServiceRoleKey,
          ).catch(() => new Map<number, string>())
          const missedCalls = await Promise.all(missedCallRows.map(async (call) => {
            const detailedCall = (await fetchAircallCallDetail(call.id, apiId, apiToken)
              .catch(() => call)
            ) ?? call
            const enrichedCall = {
              ...call,
              ...detailedCall,
              number: detailedCall.number ?? call.number,
              ivr_options_selected:
                detailedCall.ivr_options_selected ?? call.ivr_options_selected,
            }
            const normalizedClientNumber = call.raw_digits.replace(/\D/g, '')
            const assignee = getCallAssignee(enrichedCall, 'direct')

            return {
              id: enrichedCall.id,
              reportDate,
              direction: enrichedCall.direction,
              status: enrichedCall.status,
              missedCallReason: enrichedCall.missed_call_reason,
              startedAt: new Date(enrichedCall.started_at * 1000).toISOString(),
              startedAtNewYork: formatAircallDateTime(enrichedCall.started_at),
              endedAt: new Date(enrichedCall.ended_at * 1000).toISOString(),
              durationSeconds: enrichedCall.duration,
              clientNumber: enrichedCall.raw_digits,
              displayClientNumber: normalizedClientNumber,
              aircallNumberName: enrichedCall.number?.name ?? '',
              aircallNumberDigits: enrichedCall.number?.digits ?? '',
              missedByName:
                lastRungAgents.get(enrichedCall.id) ??
                getVerifiedMissedByName(enrichedCall.id) ??
                assignee?.name ??
                null,
              assigneeName: assignee?.name ?? null,
              assigneeEmail: assignee?.email ?? null,
              assigneeSource: assignee?.source ?? null,
              tags: (enrichedCall.tags ?? []).map((tag) => tag.name).filter(Boolean),
              commentsCount: enrichedCall.comments?.length ?? 0,
              recordingUrl: enrichedCall.recording_short_url ?? null,
              voicemailUrl: enrichedCall.voicemail_short_url ?? null,
              archived: enrichedCall.archived,
            }
          }))
          const missedByNames = [
            ...new Set(missedCalls.map((call) => call.missedByName).filter(Boolean)),
          ] as string[]
          const users = missedByNames.length
            ? await fetchAircallUsers(apiId, apiToken)
            : []
          const agentCalls = (
            await Promise.all(
              missedByNames.map((agentName) => {
                const user = users.find(
                  (candidate) => candidate.name && namesMatch(candidate.name, agentName),
                )

                return user?.id
                  ? fetchAircallCalls({
                      apiId,
                      apiToken,
                      from,
                      to,
                      phoneNumber: '',
                      direction: null,
                      userId: user.id,
                    })
                  : Promise.resolve([])
              }),
            )
          ).flat()
          const availableMissedCalls = missedCalls.filter(
            (call) =>
              !call.missedByName ||
              !isAgentBusyDuringCall(
                call.missedByName,
                call.id,
                call.startedAt,
                call.endedAt,
                agentCalls,
              ),
          )

          sendJson(response, 200, {
            reportDate,
            timezone: 'America/New_York',
            calls: availableMissedCalls,
          })
        } catch (error) {
          sendJson(response, 500, {
            message: error instanceof Error ? error.message : 'Unable to fetch Aircall missed calls.',
          })
        }
      })
    },
  }
}

function aircallWebhookApi(
  supabaseUrl: string,
  supabaseServiceRoleKey: string,
  webhookToken: string,
): Plugin {
  const acceptedEvents = new Set([
    'call.created',
    'call.ringing_on_agent',
    'call.agent_declined',
    'call.answered',
    'call.hungup',
    'call.ended',
    'call.transferred',
    'call.external_transferred',
    'call.unsuccessful_transfer',
  ])

  return {
    name: 'aircall-webhook-api',
    configureServer(server) {
      server.middlewares.use('/api/aircall/webhook', async (request, response) => {
        if (request.method === 'OPTIONS') {
          sendJson(response, 200, { ok: true })
          return
        }

        if (request.method !== 'POST') {
          sendJson(response, 405, { message: 'Method not allowed.' })
          return
        }

        try {
          if (!supabaseUrl || !supabaseServiceRoleKey || !webhookToken) {
            throw new Error('Aircall webhook storage is not configured.')
          }

          const payload = await readJsonRequest<AircallWebhookPayload>(request)
          if (payload.token !== webhookToken) {
            sendJson(response, 401, { message: 'Invalid Aircall webhook token.' })
            return
          }

          if (!payload.event || !acceptedEvents.has(payload.event)) {
            sendJson(response, 200, { ok: true, ignored: true })
            return
          }

          const callId = Number(payload.data?.id)
          const eventTimestamp = Number(payload.timestamp)
          if (!Number.isFinite(callId) || !Number.isFinite(eventTimestamp)) {
            sendJson(response, 200, { ok: true, ignored: true })
            return
          }

          const agent = payload.data?.user
          await supabaseRest(
            supabaseUrl,
            supabaseServiceRoleKey,
            'aircall_call_events?on_conflict=event_key',
            {
              method: 'POST',
              headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
              body: JSON.stringify({
                event_key: `${callId}:${payload.event}:${eventTimestamp}:${agent?.id ?? 'none'}`,
                call_id: callId,
                event_type: payload.event,
                event_timestamp: eventTimestamp,
                agent_id: agent?.id ?? null,
                agent_name: agent?.name ?? null,
                payload,
              }),
            },
          )
          sendJson(response, 200, { ok: true })
        } catch (error) {
          sendJson(response, 500, {
            message: error instanceof Error ? error.message : 'Unable to store Aircall event.',
          })
        }
      })
    },
  }
}

function callConfirmationApi(hubSpotToken: string, apiId: string, apiToken: string): Plugin {
  return {
    name: 'call-confirmation-api',
    configureServer(server) {
      server.middlewares.use('/api/call-confirmation', async (request, response) => {
        try {
          if (!hubSpotToken || !apiId || !apiToken) {
            sendJson(response, 500, {
              message: 'Missing HUBSPOT_ACCESS_TOKEN or Aircall credentials in .env.local.',
            })
            return
          }

          const requestUrl = new URL(request.url ?? '', 'http://localhost')
          const reportDate = requestUrl.searchParams.get('date') || getTodayInNewYork()
          const previousReportDate = shiftIsoDate(reportDate, -1)
          const { from, to } = getNewYorkUnixDayRange(reportDate)
          const [tasks, previousTasks, outboundCalls, owners] = await Promise.all([
            fetchHubSpotMissedCallTasks(reportDate, hubSpotToken),
            fetchHubSpotMissedCallTasks(previousReportDate, hubSpotToken),
            fetchAircallCalls({ apiId, apiToken, from, to, phoneNumber: '', direction: 'outbound' }),
            fetchHubSpotOwners(hubSpotToken),
          ])
          const ownerNames = new Map(
            owners.map((owner) => [owner.id, `${owner.firstName ?? ''} ${owner.lastName ?? ''}`.trim()]),
          )
          const buildConfirmationNumbers = (sourceTasks: HubSpotTask[]) => {
            const uniqueTasks = Array.from(
              new Map(
                sourceTasks
                .map((task) => [normalizePhoneNumber(task.properties.hs_task_contact_phone), task] as const)
                .filter(([phone]) => phone),
              ).entries(),
            )
            return uniqueTasks.map(([phone, task]) => {
              const assignedTo = ownerNames.get(task.properties.hubspot_owner_id ?? '') ?? 'Unassigned'
              const confirmedCalls = outboundCalls.filter((call) => {
                const agentName = getCallAssignee(call, 'direct')?.name ?? ''
                return (
                  phoneNumbersMatch(phone, normalizePhoneNumber(call.raw_digits)) &&
                  CALL_CONFIRMATION_AGENTS.some((allowedAgent) =>
                    namesMatch(agentName, allowedAgent),
                  )
                )
              })

              return {
                phone,
                assignedTo,
                called: confirmedCalls.length > 0,
                calledBy: Array.from(
                  new Set(
                    confirmedCalls
                      .map((call) => getCallAssignee(call, 'direct')?.name)
                      .filter(Boolean),
                  ),
                ),
                callCount: confirmedCalls.length,
              }
            })
          }
          const makeRow = (date: string, outsideBusinessHours: boolean, rowTasks: HubSpotTask[]) => {
            const numbers = buildConfirmationNumbers(rowTasks)
            const notCalled = numbers.filter((number) => !number.called).length

            return {
              reportDate: date,
              outsideBusinessHours,
              totalNumbers: numbers.length,
              notCalled,
              notCalledPercent: numbers.length
                ? Math.round((notCalled / numbers.length) * 10000) / 100
                : 0,
              numbers,
            }
          }
          // Saturday tasks are carried into the following day's report, but they
          // must still appear on Saturday itself when they were created before
          // the 7 PM business-hours cutoff.
          const previousOutsideHoursTasks = previousTasks.filter(isOutsideBusinessHoursTask)
          const currentBusinessHoursTasks = tasks.filter((task) => !isAtOrAfterBusinessHoursEnd(task))
          const rows = [
            ...(previousOutsideHoursTasks.length
              ? [makeRow(previousReportDate, true, previousOutsideHoursTasks)]
              : []),
            makeRow(reportDate, false, currentBusinessHoursTasks),
          ]
          const currentRow = rows.at(-1)!

          sendJson(response, 200, {
            reportDate,
            timezone: 'America/New_York',
            totalNumbers: currentRow.totalNumbers,
            notCalled: currentRow.notCalled,
            notCalledPercent: currentRow.notCalledPercent,
            numbers: currentRow.numbers,
            rows,
          })
        } catch (error) {
          sendJson(response, 500, {
            message: error instanceof Error ? error.message : 'Unable to build call confirmation.',
          })
        }
      })
    },
  }
}

type DailyCsHubSpotMetrics = {
  injections: number
  nad: number
  lipoMino: number
  plan: number
  peptides: number
  sales: number
  refunds: number
  balance: number
  productSales: Record<string, { name: string; quantity: number }>
  peptideSales: Record<string, { name: string; quantity: number }>
}

function emptyDailyCsHubSpotMetrics(): DailyCsHubSpotMetrics {
  return { injections: 0, nad: 0, lipoMino: 0, plan: 0, peptides: 0, sales: 0, refunds: 0, balance: 0, productSales: {}, peptideSales: {} }
}

function addDailyProductSale(products: Record<string, { name: string; quantity: number }>, name: string, quantity: number) {
  const cleanName = name.trim()
  const key = cleanName.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
  if (!key || !Number.isFinite(quantity) || quantity <= 0) return
  const current = products[key] ?? { name: cleanName, quantity: 0 }
  current.quantity += quantity
  products[key] = current
}

function isDailyPeptideProduct(name: string) {
  const product = name.toLowerCase()
  if (/\bglp[\s-]*1\s+support\b/.test(product)) return false
  return /\bglp[\s-]*1\b/.test(product) || product.includes('peptide') || [
    'semaglutide', 'semaglutida', 'semiglutide',
    'tirzepatide', 'tirzepetide', 'tirzepitide', 'terzepatide',
    'liraglutide', 'retatrutide', 'retratrutide',
    'ozempic', 'wegovy', 'mounjaro', 'zepbound', 'rybelsus', 'saxenda', 'victoza',
    'bpc-157', 'bpc 157', 'cjc-1295', 'cjc 1295', 'ipamorelin', 'sermorelin',
    'tesamorelin', 'ghk-cu', 'ghk cu', 'pt-141', 'pt 141', 'aod-9604', 'aod 9604',
    'glutathione',
  ].some((term) => product.includes(term))
}

function isDailySupplementProduct(name: string) {
  const product = name.toLowerCase()
  // GLP-1 Support is a supplement product, not a GLP-1 medication. Keep it in
  // the supplements report even though its product name contains "GLP-1".
  if (/\bglp[\s-]*1\s+support\b/.test(product)) return true
  if (isDailyPeptideProduct(name) || /\bglp[\s-]*1\b/.test(product)) return false
  if ((product.includes('nad+') || /\bnad\b/.test(product)) && product.includes('injection')) return false
  if (/\blipo[\s-]*mino\b/.test(product)) return false
  if (['consultation', 'shipping', 'delivery fee', 'membership'].some((term) => product.includes(term))) return false
  return product.trim().length > 0
}

function classifyDailyCsProduct(name: string) {
  const product = name.toLowerCase()
  if (/\blipo[\s-]*mino\b/.test(product)) return 'lipoMino'
  const isNad = product.includes('nad+') || /\bnad\b/.test(product)
  if (isNad && product.includes('injection')) return 'nad'
  if (isNad) return null
  if (product.includes('nutrition')) return 'plan'
  if (
    (product.includes('peptide') && !product.includes('tirzepatide')) ||
    ['bpc-157', 'bpc 157', 'cjc-1295', 'cjc 1295', 'ipamorelin', 'sermorelin', 'tesamorelin', 'ghk-cu', 'ghk cu', 'glutathione'].some((name) => product.includes(name))
  ) return 'peptides'
  if (product.includes('semaglutide') || product.includes('tirzepatide') || product.includes('injection') || product.includes('slim boost')) return 'injections'
  return null
}

function parseDailyCsDealDescription(description: string) {
  const products: Array<{ name: string; quantity: number }> = []
  const itemPattern = /(?:^|,\s*)(\d+(?:\.\d+)?)x\s+(.+?)(?=,\s*\d+(?:\.\d+)?x\s+|$)/gi
  for (const match of description.matchAll(itemPattern)) {
    const quantity = Number(match[1])
    const name = match[2]?.trim()
    if (name && Number.isFinite(quantity)) products.push({ name, quantity })
  }
  return products
}

async function fetchDailyCsHubSpot(
  fromDate: string,
  toDate: string,
  token: string,
  teamAgents: Array<{ name: string; aliases: string[]; hubspotOwnerId?: string }>,
) {
  const fromPaidDate = String(Date.parse(`${fromDate}T00:00:00Z`))
  const toPaidDate = String(Date.parse(`${toDate}T00:00:00Z`))
  const deals = await biginReportSearch<HubSpotDeal>('deals', {
    filterGroups: [{ filters: [{
      propertyName: 'paid_date_all_pipelines',
      operator: fromDate === toDate ? 'EQ' : 'BETWEEN',
      value: fromPaidDate,
      ...(fromDate === toDate ? {} : { highValue: toPaidDate }),
    }] }],
    properties: ['dealname', 'amount', 'value_refund', 'hubspot_owner_id', 'deal_description_items__test'],
  }, token)
  const owners = await biginReportOwners(token)
  const ownerNames = new Map(owners.map((owner) => [
    owner.id,
    `${owner.firstName ?? ''} ${owner.lastName ?? ''}`.trim(),
  ]))

  const dealToLineItems = new Map<string, string[]>()
  for (let index = 0; index < deals.length; index += 100) {
    const dealBatch = deals.slice(index, index + 100)
    const associations = await biginReportPost<{ results?: Array<{ from: { id: string }; to: Array<{ toObjectId: string }> }> }>(
      '/crm/v4/associations/deals/line_items/batch/read',
      { inputs: dealBatch.map((deal) => ({ id: deal.id })) },
      token,
    )
    for (const row of associations.results ?? []) {
      dealToLineItems.set(row.from.id, row.to.map((item) => item.toObjectId))
    }
  }

  const lineItemIds = Array.from(new Set(Array.from(dealToLineItems.values()).flat()))
  const lineItemsById = new Map<string, HubSpotLineItem>()
  for (let index = 0; index < lineItemIds.length; index += 100) {
    const itemBatch = lineItemIds.slice(index, index + 100)
    const payload = await biginReportPost<{ results?: HubSpotLineItem[] }>(
      '/crm/v3/objects/line_items/batch/read',
      { inputs: itemBatch.map((id) => ({ id })), properties: ['name', 'quantity'] },
      token,
    )
    for (const item of payload.results ?? []) lineItemsById.set(item.id, item)
  }

  const metrics = new Map<string, DailyCsHubSpotMetrics>()
  for (const deal of deals) {
    const overriddenOwner = dailySalesOwnerOverride(deal.id, deal.properties.paid_date_all_pipelines)
    const ownerName = overriddenOwner ?? ownerNames.get(deal.properties.hubspot_owner_id ?? '')
    if (!ownerName) continue
    const matchingAgent = teamAgents.find((agent) =>
      (!overriddenOwner && agent.hubspotOwnerId === deal.properties.hubspot_owner_id) || contactName(ownerName, 'sales', [agent]) === agent.name,
    )
    if (!matchingAgent) continue
    const key = matchingAgent.name.toLowerCase()
    const row = metrics.get(key) ?? emptyDailyCsHubSpotMetrics()
    // Gross sales are always reported as a positive amount. Refunds are kept
    // separately below and deducted exactly once when calculating balance.
    row.sales += finiteNumber(deal.properties.value_refund) ? 0 : Math.max(0, finiteNumber(deal.properties.amount))
    // Bigin may store refunds as negative adjustments. Normalize their sign
    // so every refund is deducted from sales in the balance calculation below.
    row.refunds += Math.abs(finiteNumber(deal.properties.value_refund))
    const descriptionProducts = parseDailyCsDealDescription(
      deal.properties.deal_description_items__test ?? '',
    )
    const associatedProducts = (dealToLineItems.get(deal.id) ?? []).flatMap((itemId) => {
      const item = lineItemsById.get(itemId)
      const name = item?.properties.name?.trim() ?? ''
      return name ? [{ name, quantity: finiteNumber(item?.properties.quantity, 1) }] : []
    })
    // The Finance Items Report is backed by associated line items, so use those
    // exact labels first. The aggregate description remains a fallback for
    // older paid deals that do not have line-item associations.
    const reportProducts = associatedProducts.length ? associatedProducts : descriptionProducts
    for (const item of reportProducts) {
      if (isDailyPeptideProduct(item.name)) addDailyProductSale(row.peptideSales, item.name, item.quantity)
      else if (isDailySupplementProduct(item.name)) addDailyProductSale(row.productSales, item.name, item.quantity)
    }
    if (descriptionProducts.length) {
      for (const item of descriptionProducts) {
        const category = classifyDailyCsProduct(item.name)
        if (category) row[category] += item.quantity
      }
    } else {
      // Older deals may not have the Transactions table's aggregate field.
      // Associated line items remain a fallback, but are never added on top of
      // the aggregate description because that would count the same item twice.
      for (const itemId of dealToLineItems.get(deal.id) ?? []) {
        const item = lineItemsById.get(itemId)
        const category = classifyDailyCsProduct(item?.properties.name ?? '')
        if (category) row[category] += finiteNumber(item?.properties.quantity, 1)
      }
    }
    row.sales = roundMoney(row.sales)
    row.refunds = roundMoney(row.refunds)
    row.balance = roundMoney(row.sales - row.refunds)
    metrics.set(key, row)
  }
  return metrics
}

type WeeklyProductTotals = { revenue: number; units: number; bySeller: Record<string, { revenue: number; units: number }> }
type WeeklyNoShowBucket = AppointmentBucket
type WeeklyCsSourceMetrics = CsSourceMetrics


async function fetchWeeklyHubSpotPeriod(fromDate: string, toDate: string, token: string) {
  const deals = await biginReportSearch<HubSpotDeal>('deals', {
    filterGroups: [{ filters: [{ propertyName: 'paid_date_all_pipelines', operator: 'BETWEEN', value: String(Date.parse(`${fromDate}T00:00:00Z`)), highValue: String(Date.parse(`${toDate}T00:00:00Z`)) }] }],
    properties: ['amount', 'value_refund', 'refund_date_all_pipelines', 'hubspot_owner_id', 'deal_description_items__test', 'imported_source', 'source', 'installment_fee'],
  }, token)
  const owners = await biginReportOwners(token)
  const ownerNames = new Map(owners.map((owner) => [owner.id, canonicalWeeklySeller(`${owner.firstName ?? ''} ${owner.lastName ?? ''}`.trim())]))
  const dealToItems = new Map<string, string[]>()
  for (let index = 0; index < deals.length; index += 100) {
    const batch = deals.slice(index, index + 100)
    const payload = await biginReportPost<{ results?: Array<{ from: { id: string }; to: Array<{ toObjectId: string }> }> }>('/crm/v4/associations/deals/line_items/batch/read', { inputs: batch.map((deal) => ({ id: deal.id })), allowIncompleteProducts: true }, token)
    for (const row of payload.results ?? []) dealToItems.set(row.from.id, row.to.map((item) => String(item.toObjectId)))
  }
  const itemIds = [...new Set([...dealToItems.values()].flat())]
  const items = new Map<string, HubSpotLineItem>()
  for (let index = 0; index < itemIds.length; index += 100) {
    const batch = itemIds.slice(index, index + 100)
    const payload = await biginReportPost<{ results?: HubSpotLineItem[] }>('/crm/v3/objects/line_items/batch/read', { inputs: batch.map((id) => ({ id })), properties: ['name', 'quantity', 'amount', 'price'] }, token)
    for (const item of payload.results ?? []) items.set(item.id, item)
  }
  const contactAssociations: Array<{ from: { id: string }; to: Array<{ toObjectId: string | number }> }> = []
  for (let index = 0; index < deals.length; index += 100) {
    const batch = deals.slice(index, index + 100)
    const payload = await biginReportPost<{ results?: Array<{ from: { id: string }; to: Array<{ toObjectId: string | number }> }> }>('/crm/v4/associations/deals/contacts/batch/read', { inputs: batch.map((deal) => ({ id: deal.id })) }, token)
    contactAssociations.push(...(payload.results ?? []))
  }
  const contactIds = [...new Set(contactAssociations.flatMap((row) => row.to ?? []).map((contact) => String(contact.toObjectId)))]
  const contactSources = new Map<string, string | null | undefined>()
  for (let index = 0; index < contactIds.length; index += 100) {
    const batch = contactIds.slice(index, index + 100)
    const payload = await biginReportPost<{ results?: Array<{ id: string; properties: { source?: string | null } }> }>('/crm/v3/objects/contacts/batch/read', { properties: ['source'], inputs: batch.map((id) => ({ id })) }, token)
    for (const contact of payload.results ?? []) contactSources.set(String(contact.id), contact.properties.source)
  }
  const dealSources = new Map(contactAssociations.map((row) => [String(row.from.id), (row.to ?? []).map((contact) => contactSources.get(String(contact.toObjectId))).find(Boolean)]))
  const bySeller: Record<string, number> = {}
  const dealCountsBySeller: Record<string, number> = {}
  const averageTicketBySeller: Record<string, number> = {}
  const ticketAmountsBySeller: Record<string, number> = {}
  const refundsBySeller: Record<string, number> = {}
  const refundCountsBySeller: Record<string, number> = {}
  const newTreatmentsBySeller: Record<string, number> = {}
  const repurchaseTreatmentsBySeller: Record<string, number> = {}
  const productDetails: Array<{ seller: string; dealId: string; name: string; quantity: number | null; amount: number | null; dealRevenue: number; source: string }> = []
  const warnings: Array<{ seller: string; message: string }> = []
  const products: Record<string, WeeklyProductTotals> = {}
  const csInjectionUnitsBySeller: Record<string, number> = {}
  let revenue = 0
  let refunds = 0
  let newTreatments = 0
  for (const deal of deals) {
    const seller = ownerNames.get(deal.properties.hubspot_owner_id ?? '') || 'Unassigned'
    const rawAmount = deal.properties.amount
    const dealRevenue = finiteNumber(rawAmount)
    revenue += dealRevenue
    bySeller[seller] = roundMoney((bySeller[seller] ?? 0) + dealRevenue)
    if (!finiteNumber(deal.properties.value_refund) && rawAmount !== null && rawAmount !== undefined && String(rawAmount).trim() !== '' && Number.isFinite(Number(rawAmount))) {
      dealCountsBySeller[seller] = (dealCountsBySeller[seller] ?? 0) + 1
      ticketAmountsBySeller[seller] = (ticketAmountsBySeller[seller] ?? 0) + Number(rawAmount)
      averageTicketBySeller[seller] = roundMoney(ticketAmountsBySeller[seller] / dealCountsBySeller[seller])
    }
    const associated = (dealToItems.get(deal.id) ?? []).map((id) => items.get(id)).filter(Boolean) as HubSpotLineItem[]
    for (const item of associated) productDetails.push({ seller, dealId: deal.id, name: item.properties.name || 'Product name not recorded', quantity: item.properties.quantity == null ? null : finiteNumber(item.properties.quantity), amount: item.properties.amount == null ? null : finiteNumber(item.properties.amount), dealRevenue, source: item.properties.source || 'Bigin product' })
    const missingQuantities = associated.filter((item) => item.properties.quantity == null)
    if (missingQuantities.length) warnings.push({ seller, message: `Deal ${deal.id}: ${missingQuantities.length} product(s) have no recorded quantity. Revenue is included; product units, treatment counts and related conversion metrics are incomplete. Missing quantities are not estimated.` })
    const parsed = associated.length ? associated.map((item) => ({ name: item.properties.name ?? '', quantity: finiteNumber(item.properties.quantity, 0), amount: finiteNumber(item.properties.amount, finiteNumber(item.properties.price) * finiteNumber(item.properties.quantity, 0)) })) : parseDailyCsDealDescription(deal.properties.deal_description_items__test ?? '').map((item) => ({ ...item, amount: 0 }))
    for (const item of associated) csInjectionUnitsBySeller[seller] = (csInjectionUnitsBySeller[seller] ?? 0) + csInjectionUnits(item.properties.name ?? '', finiteNumber(item.properties.quantity, 0), dealRevenue)
    const isSalesOwner = Boolean(contactName(seller, 'sales'))
    const isRepurchase = [deal.properties.imported_source, deal.properties.source, dealSources.get(String(deal.id))].some((source) => String(source ?? '').toLowerCase().includes('repurchase'))
    let allocatedRevenue = 0
    for (const item of parsed) {
      const category = weeklyProductCategory(item.name) ?? (isDailyPeptideProduct(item.name) ? 'Peptides' : 'Other products')
      const row = products[category] ?? { revenue: 0, units: 0, bySeller: {} }
      const sellerRow = row.bySeller[seller] ?? { revenue: 0, units: 0 }
      row.revenue = roundMoney(row.revenue + item.amount)
      row.units += item.quantity
      sellerRow.revenue = roundMoney(sellerRow.revenue + item.amount)
      sellerRow.units += item.quantity
      row.bySeller[seller] = sellerRow
      products[category] = row
      allocatedRevenue += item.amount
      if (category === 'Weight Loss Injections' || category === 'Microdose') {
        const target = isRepurchase ? repurchaseTreatmentsBySeller : newTreatmentsBySeller
        target[seller] = (target[seller] ?? 0) + item.quantity
        if (isSalesOwner && !isRepurchase) newTreatments += item.quantity
      }
    }
    const adjustments = weeklyRevenueAdjustments(dealRevenue, allocatedRevenue, finiteNumber(deal.properties.installment_fee))
    for (const [category, difference] of Object.entries(adjustments)) {
      const row = products[category] ?? { revenue: 0, units: 0, bySeller: {} }
      const sellerRow = row.bySeller[seller] ?? { revenue: 0, units: 0 }
      row.revenue = roundMoney(row.revenue + difference); sellerRow.revenue = roundMoney(sellerRow.revenue + difference)
      row.bySeller[seller] = sellerRow; products[category] = row
    }
  }
  for (const deal of deals) {
    const value = Math.abs(finiteNumber(deal.properties.value_refund))
    if (!value) continue
    const seller = ownerNames.get(deal.properties.hubspot_owner_id ?? '') || 'Unassigned'
    refunds += value
    refundsBySeller[seller] = roundMoney((refundsBySeller[seller] ?? 0) + value)
    refundCountsBySeller[seller] = (refundCountsBySeller[seller] ?? 0) + 1
  }
  return { fromDate, toDate, csInjectionUnitsBySeller, revenue: roundMoney(revenue), refunds: roundMoney(refunds), dealCount: Object.values(dealCountsBySeller).reduce((sum, value) => sum + value, 0), bySeller, dealCountsBySeller, averageTicketBySeller, refundsBySeller, refundCountsBySeller, products, newTreatments, newTreatmentsBySeller, repurchaseTreatmentsBySeller, refundBasis: 'paid_date_all_pipelines', productDetails, warnings, checkedAt: new Date().toISOString() }
}

async function fetchWeeklyNoShows(fromDate: string, toDate: string, token: string) {
  const from = getNewYorkUnixDayRange(fromDate).from * 1000
  const to = getNewYorkUnixDayRange(toDate).to * 1000 + 999
  const meetings = await biginReportSearch<{ properties: { hs_meeting_start_time?: string | null; hs_meeting_title?: string | null; hs_meeting_outcome?: string | null; hubspot_owner_id?: string | null } }>('meetings', {
    filterGroups: [{ filters: [{ propertyName: 'hs_meeting_start_time', operator: 'GTE', value: String(from) }, { propertyName: 'hs_meeting_start_time', operator: 'LTE', value: String(to) }] }],
    properties: ['hs_meeting_start_time', 'hs_meeting_title', 'hs_meeting_outcome', 'hubspot_owner_id'],
  }, token)
  const owners = await biginReportOwners(token)
  const names = new Map(owners.map((owner) => [owner.id, canonicalWeeklySeller(`${owner.firstName ?? ''} ${owner.lastName ?? ''}`.trim())]))
  const bySeller: Record<string, WeeklyNoShowBucket> = {}
  const byWeekday: Record<string, WeeklyNoShowBucket> = {}
  const bySellerWeekday: Record<string, Record<string, WeeklyNoShowBucket>> = {}
  const add = (buckets: Record<string, WeeklyNoShowBucket>, key: string, outcome: string, title: string) => {
    const bucket = buckets[key] ?? { total: 0, noShows: 0, rate: 0 }
    addAppointment(bucket, outcome, title); buckets[key] = bucket
  }
  for (const meeting of meetings) {
    const outcome = String(meeting.properties.hs_meeting_outcome ?? '').toUpperCase()
    const seller = names.get(meeting.properties.hubspot_owner_id ?? '') || 'Unassigned'
    const date = meeting.properties.hs_meeting_start_time ? new Date(meeting.properties.hs_meeting_start_time) : null
    const weekday = date ? new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'long' }).format(date) : 'Unknown'
    const title = meeting.properties.hs_meeting_title ?? ''
    add(bySeller, seller, outcome, title); add(byWeekday, weekday, outcome, title)
    bySellerWeekday[seller] ??= {}
    add(bySellerWeekday[seller], weekday, outcome, title)
  }
  return { fromDate, toDate, bySeller, byWeekday, bySellerWeekday }
}

async function fetchWeeklyRevenueHistory(throughWeek: string, toDate: string, token: string) {
  const weeks: Array<{ fromDate: string; toDate: string; bySeller: Record<string, number> }> = []
  for (let date = WEEKLY_HISTORY_START; date <= throughWeek; date = shiftIsoDate(date, 7)) weeks.push({ fromDate: date, toDate: shiftIsoDate(date, 5), bySeller: {} })
  if (!weeks.length) return weeks
  const deals = await biginReportSearch<HubSpotDeal>('deals', {
    filterGroups: [{ filters: [{ propertyName: 'paid_date_all_pipelines', operator: 'BETWEEN', value: String(Date.parse(`${WEEKLY_HISTORY_START}T00:00:00Z`)), highValue: String(Date.parse(`${toDate}T00:00:00Z`)) }] }],
    properties: ['amount', 'paid_date_all_pipelines', 'hubspot_owner_id'],
  }, token)
  const owners = await biginReportOwners(token)
  const names = new Map(owners.map((owner) => [owner.id, canonicalWeeklySeller(`${owner.firstName ?? ''} ${owner.lastName ?? ''}`.trim())]))
  for (const deal of deals) {
    // Bigin date-only properties represent calendar dates at UTC midnight.
    const date = String(deal.properties.paid_date_all_pipelines ?? '').slice(0, 10)
    const weekday = new Date(`${date}T12:00:00Z`).getUTCDay()
    if (!date || weekday === 0 || !Number.isFinite(weekday)) continue
    const monday = shiftIsoDate(date, -((weekday + 6) % 7))
    const week = weeks.find((candidate) => candidate.fromDate === monday)
    if (!week) continue
    const seller = names.get(deal.properties.hubspot_owner_id ?? '') || 'Unassigned'
    week.bySeller[seller] = roundMoney((week.bySeller[seller] ?? 0) + finiteNumber(deal.properties.amount))
  }
  return weeks
}

async function fetchWeeklyCsSourceMetrics(fromDate: string, toDate: string, token: string): Promise<WeeklyCsSourceMetrics> {
  const from = getNewYorkUnixDayRange(fromDate).from * 1000
  const to = getNewYorkUnixDayRange(toDate).to * 1000 + 999
  const [deals, owners, pipelines] = await Promise.all([
    biginReportSearch<{ id: string; properties: Record<string, string | null | undefined> }>('deals', {
      filterGroups: [{ filters: [{ propertyName: 'createdate', operator: 'GTE', value: String(from) }, { propertyName: 'createdate', operator: 'LTE', value: String(to) }, { propertyName: 'classification', operator: 'HAS_PROPERTY' }] }],
      properties: ['createdate', 'classification', 'imported_source', 'hubspot_owner_id', 'dealstage'],
    }, token), biginReportOwners(token),
    biginReportGet<{ results: Array<{ stages: Array<{ id: string; label: string }> }> }>('https://api.hubapi.com/crm/v3/pipelines/deals', token),
  ])
  const names = new Map(owners.map((owner) => [owner.id, canonicalWeeklySeller(`${owner.firstName ?? ''} ${owner.lastName ?? ''}`.trim())]))
  const stages = new Map(pipelines.results.flatMap((pipeline) => pipeline.stages.map((stage) => [stage.id, stage.label] as const)))
  return aggregateCsDeals(deals, names, stages)
}

type WeeklyLeadAgent = { name: string; messages: number; calls: number; bookings: number; callSeconds: number }
async function fetchWeeklyLeadManagementPeriod(fromDate: string, toDate: string, token: string, teamAgents = WEEKLY_LM_AGENTS) {
  const from = zonedTimeToUtc(fromDate, 0, 0, 0, 'America/New_York').getTime()
  const to = zonedTimeToUtc(toDate, 23, 59, 59, 'America/New_York').getTime()
  const activityQuery = (timestampProperty: string, properties: string[]) => ({
    filterGroups: [{ filters: [{ propertyName: timestampProperty, operator: 'BETWEEN', value: String(from), highValue: String(to) }] }],
    properties,
  })
  const meetings = await biginReportSearch<{ id: string; properties: { hs_createdate?: string | null } }>('meetings', activityQuery('hs_createdate', ['hs_createdate']), token)
  const meetingAgents = new Map<string, string>()
  for (let index = 0; index < meetings.length; index += 100) {
    const batch = meetings.slice(index, index + 100)
    const associations = await biginReportPost<{ results?: Array<{ from: { id: string }; to: Array<{ toObjectId: number }> }> }>('/crm/v4/associations/meetings/contacts/batch/read', { inputs: batch.map((meeting) => ({ id: meeting.id })) }, token)
    const meetingToContact = new Map<string, string>()
    for (const association of associations.results ?? []) {
      const contactId = association.to[0]?.toObjectId
      if (contactId) meetingToContact.set(String(association.from.id), String(contactId))
    }
    const contactIds = [...new Set(meetingToContact.values())]
    if (!contactIds.length) continue
    const contacts = await biginReportPost<{ results?: Array<{ id: string; properties: { agent_lead_management?: string | null } }> }>('/crm/v3/objects/contacts/batch/read', { properties: ['agent_lead_management'], inputs: contactIds.map((id) => ({ id })) }, token)
    const agentsByContact = new Map((contacts.results ?? []).map((contact) => [String(contact.id), contact.properties.agent_lead_management?.trim() ?? '']))
    for (const [meetingId, contactId] of meetingToContact) {
      const agent = agentsByContact.get(contactId)
      if (agent) meetingAgents.set(meetingId, agent)
    }
  }
  const messageDeals = await biginReportSearch<HubSpotDeal>('deals', activityQuery('createdate', ['createdate', 'agent_lead_management', 'channel']), token)
  const rows = new Map<string, WeeklyLeadAgent>()
  const days = new Map<string, { date: string; messages: number; calls: number; bookings: number; callSeconds: number }>()
  for (let date = fromDate; date <= toDate; date = shiftIsoDate(date, 1)) days.set(date, { date, messages: 0, calls: 0, bookings: 0, callSeconds: 0 })
  const activityDay = (timestamp?: string | null) => timestamp ? new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(timestamp)) : ''
  const getNamedRow = (hubSpotName: string) => {
    const name = teamAgents.find((agent) => agent.aliases.some((alias) => namesMatch(alias, hubSpotName)))?.name || 'Unassigned'
    const row = rows.get(name) ?? { name, messages: 0, calls: 0, bookings: 0, callSeconds: 0 }
    rows.set(name, row)
    return row
  }
  for (const meeting of meetings) {
    const row = getNamedRow(meetingAgents.get(meeting.id) ?? '')
    if (row.name === 'Unassigned') continue
    row.bookings += 1
    const day = days.get(activityDay(meeting.properties.hs_createdate)); if (day) day.bookings += 1
  }
  for (const deal of weeklyMessageDeals(messageDeals, fromDate, toDate)) {
    const row = getNamedRow(deal.agent)
    if (row.name === 'Unassigned') continue
    row.messages += 1
    days.get(deal.date)!.messages += 1
  }

  const agents = [...rows.values()].filter((row) => row.name !== 'Unassigned').sort((a, b) => b.bookings - a.bookings || b.messages - a.messages || b.calls - a.calls)
  return {
    fromDate,
    toDate,
    agents,
    days: [...days.values()],
    totals: agents.reduce((total, row) => ({ messages: total.messages + row.messages, calls: total.calls + row.calls, bookings: total.bookings + row.bookings, callSeconds: total.callSeconds + row.callSeconds }), { messages: 0, calls: 0, bookings: 0, callSeconds: 0 }),
  }
}

function completedEasternWeeks() {
  const today = getTodayInNewYork()
  const day = new Date(`${today}T12:00:00Z`).getUTCDay()
  const currentMonday = shiftIsoDate(today, -((day + 6) % 7))
  return {
    last: { from: shiftIsoDate(currentMonday, -7), to: shiftIsoDate(currentMonday, -2) },
    prior: { from: shiftIsoDate(currentMonday, -14), to: shiftIsoDate(currentMonday, -9) },
  }
}

type StoredWeeklyPeriod = {
  version: number
  hubSpot: Awaited<ReturnType<typeof fetchWeeklyHubSpotPeriod>>
  leadManagement: Awaited<ReturnType<typeof fetchWeeklyLeadManagementPeriod>>
  customerCare: Awaited<ReturnType<typeof fetchWeeklyLeadManagementPeriod>>
  noShows: Awaited<ReturnType<typeof fetchWeeklyNoShows>>
  csSourceMetrics: Awaited<ReturnType<typeof fetchWeeklyCsSourceMetrics>>
  revenueHistory?: Awaited<ReturnType<typeof fetchWeeklyRevenueHistory>>
  doxy?: Partial<Record<'sales' | 'cs', DoxyMetric[]>>
  aircall?: { version: 1; fetchedAt: string; sales?: AircallMetric[]; cs?: AircallMetric[]; uploaded?: Partial<Record<'sales' | 'cs', { fileName: string; uploadedAt: string }>> }
}

async function loadStoredWeeklyPeriod(weekStart: string, supabaseUrl: string, serviceRoleKey: string) {
  if (!supabaseUrl || !serviceRoleKey) return null
  const response = await supabaseRest(supabaseUrl, serviceRoleKey, `weekly_reports?week_start=eq.${weekStart}&select=report_data&limit=1`)
  const rows = await response.json() as Array<{ report_data: StoredWeeklyPeriod }>
  const stored = rows[0]?.report_data
  return stored && stored.version >= 2 ? stored : null
}

async function saveWeeklyFields(from: string, fields: Partial<StoredWeeklyPeriod>, supabaseUrl: string, serviceRoleKey: string) {
  const response = await supabaseRest(supabaseUrl, serviceRoleKey, 'rpc/merge_weekly_report_fields', {
    method: 'POST', body: JSON.stringify({ p_week_start: from, p_fields: fields }),
  })
  return await response.json() as StoredWeeklyPeriod
}

async function upgradeStoredWeeklyPeriod(stored: StoredWeeklyPeriod, from: string, to: string, hubSpotToken: string, supabaseUrl: string, serviceRoleKey: string, force = false) {
  if (stored.version >= 20 && !force) return stored
  return buildAndStoreWeeklyPeriod(from, to, hubSpotToken, supabaseUrl, serviceRoleKey)
}

async function buildAndStoreWeeklyPeriod(from: string, to: string, hubSpotToken: string, supabaseUrl: string, serviceRoleKey: string) {
  const [hubSpot, hubSpotLeadManagement, hubSpotCustomerCare, noShows, csSourceMetrics, revenueHistory] = await Promise.all([
    fetchWeeklyHubSpotPeriod(from, to, hubSpotToken),
    fetchWeeklyLeadManagementPeriod(from, to, hubSpotToken),
    fetchWeeklyLeadManagementPeriod(from, to, hubSpotToken, WEEKLY_CC_AGENTS),
    fetchWeeklyNoShows(from, to, hubSpotToken),
    fetchWeeklyCsSourceMetrics(from, to, hubSpotToken),
    fetchWeeklyRevenueHistory(from, to, hubSpotToken),
  ])
  const leadManagement = hubSpotLeadManagement
  const customerCare = hubSpotCustomerCare
  const reportData: StoredWeeklyPeriod = { version: 20, hubSpot, leadManagement, customerCare, noShows, csSourceMetrics, revenueHistory }
  if (supabaseUrl && serviceRoleKey) return saveWeeklyFields(from, reportData, supabaseUrl, serviceRoleKey)
  return reportData
}

function normalizeAppointmentSalesSource(value: string | null | undefined) {
  const source = (value ?? '').trim().toLowerCase()
  if (source.includes('facebook') || source.includes('instagram') || source.includes('meta')) return 'meta'
  if (source.includes('tik') || source.includes('byte')) return 'tiktok'
  if (source.includes('repurchase')) return 'repurchase'
  if (source.includes('follow up') || source.includes('followup')) return 'follow-ups'
  return 'organic'
}

async function fetchDailySalesBySource(
  fromDate: string,
  toDate: string,
  token: string,
  teamAgents: Array<{ name: string; aliases: string[] }>,
  team: 'cs' | 'sales',
) {
  const fromPaidDate = String(Date.parse(`${fromDate}T00:00:00Z`))
  const toPaidDate = String(Date.parse(`${toDate}T00:00:00Z`))
  const allDeals = await biginReportSearch<HubSpotDeal>('deals', {
    filterGroups: [{ filters: [{
      propertyName: 'paid_date_all_pipelines',
      operator: fromDate === toDate ? 'EQ' : 'BETWEEN',
      value: fromPaidDate,
      ...(fromDate === toDate ? {} : { highValue: toPaidDate }),
    }] }],
    properties: ['paid_date_all_pipelines', 'hubspot_owner_id'],
  }, token)
  const owners = await biginReportOwners(token)
  const ownerNames = new Map(owners.map((owner) => [owner.id, `${owner.firstName ?? ''} ${owner.lastName ?? ''}`.trim()]))
  const deals = allDeals.filter((deal) => {
    if (finiteNumber(deal.properties.value_refund)) return false
    const ownerName = dailySalesOwnerOverride(deal.id, deal.properties.paid_date_all_pipelines) ?? ownerNames.get(deal.properties.hubspot_owner_id ?? '')
    return Boolean(ownerName && teamAgents.some((agent) => agent.aliases.some((alias) => namesMatch(ownerName, alias))))
  })
  const dealBatches = Array.from({ length: Math.ceil(deals.length / 100) }, (_, index) => deals.slice(index * 100, (index + 1) * 100))
  const associationGroups = await Promise.all(dealBatches.map((batch) => biginReportPost<{
    results?: Array<{ from: { id: string }; to: Array<{ toObjectId: number }> }>
  }>('/crm/v4/associations/deals/contacts/batch/read', {
    inputs: batch.map((deal) => ({ id: deal.id })),
  }, token)))
  const associations = associationGroups.flatMap((group) => group.results ?? [])
  const contactIds = [...new Set(associations.flatMap((row) => row.to ?? []).map((contact) => String(contact.toObjectId)))]
  const contactBatches = Array.from({ length: Math.ceil(contactIds.length / 100) }, (_, index) => contactIds.slice(index * 100, (index + 1) * 100))
  const contactGroups = await Promise.all(contactBatches.map((ids) => biginReportPost<{
    results?: Array<{ id: string; properties: { source?: string | null } }>
  }>('/crm/v3/objects/contacts/batch/read', {
    properties: ['source'], inputs: ids.map((id) => ({ id })),
  }, token)))
  const sources = new Map(contactGroups.flatMap((group) => group.results ?? []).map((contact) => [String(contact.id), contact.properties.source]))
  const dealSources = new Map(associations.map((row) => [String(row.from.id), (row.to ?? []).map((contact) => sources.get(String(contact.toObjectId))).find(Boolean)]))
  const bySource: Record<string, number> = { meta: 0, tiktok: 0, repurchase: 0, 'follow-ups': 0, organic: 0 }
  for (const deal of deals) {
    const normalizedSource = normalizeAppointmentSalesSource(deal.properties.source || dealSources.get(String(deal.id)))
    const source = team === 'sales' && !['meta', 'tiktok'].includes(normalizedSource) ? 'organic' : normalizedSource
    bySource[source] = (bySource[source] ?? 0) + 1
  }
  return { total: deals.length, bySource }
}

async function fetchValidAppointmentsBySource(
  fromDate: string,
  toDate: string,
  token: string,
  teamAgents: Array<{ name: string; aliases: string[] }>,
  team: 'cs' | 'sales',
) {
  const start = getNewYorkUnixDayRange(fromDate).from * 1000
  const end = getNewYorkUnixDayRange(toDate).to * 1000
  const meetings = await biginReportSearch<{
    id: string
    properties: { hs_meeting_outcome?: string | null; hubspot_owner_id?: string | null }
  }>('meetings', {
    filterGroups: [{ filters: [
      { propertyName: 'hs_meeting_start_time', operator: 'GTE', value: String(start) },
      { propertyName: 'hs_meeting_start_time', operator: 'LTE', value: String(end) },
    ] }],
    properties: ['hs_meeting_start_time', 'hs_meeting_outcome', 'hubspot_owner_id'],
  }, token)
  const owners = await biginReportOwners(token)
  const ownerNames = new Map(owners.map((owner) => [owner.id, `${owner.firstName ?? ''} ${owner.lastName ?? ''}`.trim()]))
  const completed = meetings.filter((meeting) => {
    if (String(meeting.properties.hs_meeting_outcome ?? '').toUpperCase() === 'CANCELED') return false
    const ownerName = ownerNames.get(meeting.properties.hubspot_owner_id ?? '')
    return Boolean(ownerName && teamAgents.some((agent) => agent.aliases.some((alias) => namesMatch(ownerName, alias))))
  })
  const batches = Array.from({ length: Math.ceil(completed.length / 100) }, (_, index) => completed.slice(index * 100, (index + 1) * 100))
  const associationGroups = await Promise.all(batches.map((batch) => biginReportPost<{
    results?: Array<{ from: { id: string }; to: Array<{ toObjectId: number }> }>
  }>('/crm/v4/associations/meetings/contacts/batch/read', {
    inputs: batch.map((meeting) => ({ id: meeting.id })),
  }, token)))
  const associations = associationGroups.flatMap((group) => group.results ?? [])
  const contactIds = [...new Set(associations.flatMap((row) => row.to ?? []).map((contact) => String(contact.toObjectId)))]
  const contactBatches = Array.from({ length: Math.ceil(contactIds.length / 100) }, (_, index) => contactIds.slice(index * 100, (index + 1) * 100))
  const contactGroups = await Promise.all(contactBatches.map((ids) => biginReportPost<{
    results?: Array<{ id: string; properties: { source?: string | null } }>
  }>('/crm/v3/objects/contacts/batch/read', {
    properties: ['source'], inputs: ids.map((id) => ({ id })),
  }, token)))
  const sources = new Map(contactGroups.flatMap((group) => group.results ?? []).map((contact) => [String(contact.id), contact.properties.source]))
  const meetingSources = new Map(associations.map((row) => [String(row.from.id), (row.to ?? []).map((contact) => sources.get(String(contact.toObjectId))).find(Boolean)]))
  const bySource: Record<string, number> = { meta: 0, tiktok: 0, repurchase: 0, 'follow-ups': 0, organic: 0 }
  for (const meeting of completed) {
    const normalizedSource = normalizeAppointmentSalesSource(meetingSources.get(String(meeting.id)))
    const source = team === 'sales' && !['meta', 'tiktok'].includes(normalizedSource) ? 'organic' : normalizedSource
    bySource[source] = (bySource[source] ?? 0) + 1
  }
  return { total: completed.length, bySource }
}

function financeReportApi(
  hubSpotToken: string,
  supabaseUrl: string,
  supabaseServiceRoleKey: string,
  dailyAgentAdminPin: string,
): Plugin {
  return {
    name: 'hubspot-finance-report-api',
    configureServer(server) {
      server.middlewares.use('/api/daily-report-agents', async (request, response) => {
        response.setHeader('Cache-Control', 'no-store')
        try {
          if (request.method === 'GET') {
            const [sales, cs, owners] = await Promise.all([
              fetchDailyAgentRoster('sales', supabaseUrl, supabaseServiceRoleKey),
              fetchDailyAgentRoster('cs', supabaseUrl, supabaseServiceRoleKey),
              biginReportOwners(),
            ])
            const hubspotOwners = owners.filter((owner) => owner.archived !== true).map((owner) => ({
              id: String(owner.id),
              name: `${owner.firstName ?? ''} ${owner.lastName ?? ''}`.trim(),
            })).filter((owner) => owner.name).sort((left, right) => left.name.localeCompare(right.name))
            const configuredAgents = [...sales, ...cs]
            const configuredOwnerIds = new Set(hubspotOwners.filter((owner) => configuredAgents.some((agent) =>
              agent.hubspotOwnerId === owner.id || agent.aliases.some((alias) => namesMatch(alias, owner.name)),
            )).map((owner) => owner.id))
            sendJson(response, 200, { agents: { sales, cs }, hubspotOwners, configuredOwnerIds: [...configuredOwnerIds] })
            return
          }

          if (!['POST', 'DELETE'].includes(request.method ?? '')) {
            response.setHeader('Allow', 'GET, POST, DELETE')
            sendJson(response, 405, { message: 'Method not allowed.' })
            return
          }
          const body = await readJsonRequest<{ pin?: string; team?: string; hubspotOwnerId?: string; name?: string }>(request)
          if (body.pin !== dailyAgentAdminPin) {
            sendJson(response, 403, { message: 'Incorrect PIN.' })
            return
          }
          if (request.method === 'DELETE') {
            if (!['sales', 'cs'].includes(body.team ?? '') || !body.name?.trim()) {
              sendJson(response, 400, { message: 'Select a valid team member.' })
              return
            }
            if (!supabaseUrl || !supabaseServiceRoleKey) throw new Error('Agent roster storage is not configured.')
            const deleteResponse = await supabaseRest(
              supabaseUrl,
              supabaseServiceRoleKey,
              `daily_report_agents?team=eq.${body.team}&display_name=eq.${encodeURIComponent(body.name.trim())}`,
              { method: 'DELETE', headers: { Prefer: 'return=representation' } },
            )
            const removed = (await deleteResponse.json()) as unknown[]
            if (!removed.length) {
              sendJson(response, 404, { message: 'That person is no longer on this team.' })
              return
            }
            sendJson(response, 200, { message: `${body.name.trim()} was removed from future reports.` })
            return
          }
          if (!['sales', 'cs'].includes(body.team ?? '') || !body.hubspotOwnerId) {
            sendJson(response, 400, { message: 'Select a team and Bigin owner.' })
            return
          }
          if (!supabaseUrl || !supabaseServiceRoleKey) throw new Error('Agent roster storage is not configured.')
          const owner = (await biginReportOwners()).find((candidate) => String(candidate.id) === body.hubspotOwnerId)
          if (!owner) {
            sendJson(response, 404, { message: 'That Bigin owner is no longer available.' })
            return
          }
          const displayName = `${owner.firstName ?? ''} ${owner.lastName ?? ''}`.trim()
          if (!displayName) {
            sendJson(response, 400, { message: 'The selected Bigin owner has no name.' })
            return
          }
          const allConfiguredAgents = [
            ...await fetchDailyAgentRoster('sales', supabaseUrl, supabaseServiceRoleKey),
            ...await fetchDailyAgentRoster('cs', supabaseUrl, supabaseServiceRoleKey),
          ]
          if (allConfiguredAgents.some((agent) => agent.aliases.some((alias) => namesMatch(alias, displayName)))) {
            sendJson(response, 409, { message: `${displayName} is already on a Daily Dashboard team.` })
            return
          }
          const existingResponse = await supabaseRest(
            supabaseUrl,
            supabaseServiceRoleKey,
            `daily_report_agents?hubspot_owner_id=eq.${encodeURIComponent(body.hubspotOwnerId)}&select=id&limit=1`,
          )
          if (((await existingResponse.json()) as unknown[]).length) {
            sendJson(response, 409, { message: `${displayName} is already on a Daily Dashboard team.` })
            return
          }
          const roster = await fetchDailyAgentRoster(body.team as 'sales' | 'cs', supabaseUrl, supabaseServiceRoleKey)
          const saveResponse = await supabaseRest(supabaseUrl, supabaseServiceRoleKey, 'daily_report_agents', {
            method: 'POST',
            headers: { Prefer: 'return=representation' },
            body: JSON.stringify({
              team: body.team,
              display_name: displayName,
              hubspot_owner_id: String(owner.id),
              aliases: [displayName],
              sort_order: (roster.length + 1) * 10,
              active: true,
            }),
          })
          const saved = (await saveResponse.json()) as Array<{ id: number }>
          sendJson(response, 201, { message: `${displayName} was added to ${body.team === 'sales' ? 'Sales' : 'CS'}.`, id: saved[0]?.id })
        } catch (error) {
          sendJson(response, 500, { message: error instanceof Error ? error.message : 'Unable to manage the Daily Dashboard roster.' })
        }
      })

      server.middlewares.use('/api/refunds-report', async (request, response) => {
        try {
          const requestUrl = new URL(request.url ?? '', 'http://localhost')
          const toDate = requestUrl.searchParams.get('to') || getTodayInNewYork()
          const fromDate = requestUrl.searchParams.get('from') || shiftIsoDate(toDate, -55)
          if (!/^\d{4}-\d{2}-\d{2}$/.test(fromDate) || !/^\d{4}-\d{2}-\d{2}$/.test(toDate) || fromDate > toDate) {
            sendJson(response, 400, { message: 'Enter a valid date range using YYYY-MM-DD.' })
            return
          }
          if (requestUrl.searchParams.get('mode') === 'saved') {
            if (!supabaseUrl || !supabaseServiceRoleKey) {
              sendJson(response, 500, { message: 'Refund report storage is not configured.' })
              return
            }
            const savedResponse = await supabaseRest(
              supabaseUrl,
              supabaseServiceRoleKey,
              `refund_reports?from_date=eq.${encodeURIComponent(fromDate)}&to_date=eq.${encodeURIComponent(toDate)}&select=report_data&limit=1`,
            )
            const savedRows = await savedResponse.json() as Array<{ report_data: unknown }>
            if (!savedRows.length) {
              sendJson(response, 404, { message: 'No saved refund report exists for this date range.' })
              return
            }
            sendJson(response, 200, savedRows[0].report_data)
            return
          }
          if (!hubSpotToken) throw new Error('HubSpot reporting is not configured.')
          const fromValue = String(Date.parse(`${fromDate}T00:00:00Z`))
          const toValue = String(Date.parse(`${toDate}T00:00:00Z`))
          const [salesDeals, refundDeals, owners] = await Promise.all([
            searchAllHubSpotObjects<HubSpotDeal>('deals', {
              filterGroups: [{ filters: [{ propertyName: 'paid_date_all_pipelines', operator: 'BETWEEN', value: fromValue, highValue: toValue }] }],
              properties: ['dealname', 'amount', 'paid_date_all_pipelines', 'hubspot_owner_id'],
            }, hubSpotToken),
            searchAllHubSpotObjects<HubSpotDeal>('deals', {
              filterGroups: [{ filters: [
                { propertyName: 'paid_date_all_pipelines', operator: 'BETWEEN', value: fromValue, highValue: toValue },
                // HubSpot stores refunds as negative currency amounts.
                { propertyName: 'value_refund', operator: 'LT', value: '0' },
              ] }],
              properties: ['dealname', 'amount', 'value_refund', 'refund_date_all_pipelines', 'paid_date_all_pipelines', 'hubspot_owner_id', 'type_refund', 'refund_notes', 'observation'],
            }, hubSpotToken),
            fetchHubSpotOwners(hubSpotToken),
          ])
          const ownerNames = new Map(owners.map((owner) => [owner.id, `${owner.firstName ?? ''} ${owner.lastName ?? ''}`.trim()]))
          const weekStart = (date: string) => {
            const value = new Date(`${date}T12:00:00Z`)
            value.setUTCDate(value.getUTCDate() - ((value.getUTCDay() + 6) % 7))
            return value.toISOString().slice(0, 10)
          }
          const weeks = new Map<string, { weekStart: string; weekEnd: string; sales: number; refunds: number }>()
          const ownerWeekSales = new Map<string, number>()
          for (let cursor = weekStart(fromDate); cursor <= toDate; cursor = shiftIsoDate(cursor, 7)) {
            weeks.set(cursor, { weekStart: cursor, weekEnd: shiftIsoDate(cursor, 5), sales: 0, refunds: 0 })
          }
          for (const deal of salesDeals) {
            const date = deal.properties.paid_date_all_pipelines?.slice(0, 10)
            if (date && new Date(`${date}T12:00:00Z`).getUTCDay() === 0) continue
            const week = date ? weeks.get(weekStart(date)) : undefined
            const saleAmount = Math.max(0, finiteNumber(deal.properties.amount))
            if (week) week.sales += saleAmount
            if (date) {
              const ownerWeekKey = `${deal.properties.hubspot_owner_id ?? ''}|${weekStart(date)}`
              ownerWeekSales.set(ownerWeekKey, (ownerWeekSales.get(ownerWeekKey) ?? 0) + saleAmount)
            }
          }
          for (const deal of refundDeals) {
            const date = deal.properties.paid_date_all_pipelines?.slice(0, 10)
            if (date && new Date(`${date}T12:00:00Z`).getUTCDay() === 0) continue
            const week = date ? weeks.get(weekStart(date)) : undefined
            if (week) week.refunds += Math.abs(finiteNumber(deal.properties.value_refund))
          }
          const weekly = [...weeks.values()].map((week) => ({
            ...week,
            sales: roundMoney(week.sales),
            refunds: roundMoney(week.refunds),
            refundRate: week.sales ? Math.round((week.refunds / week.sales) * 10000) / 100 : 0,
          }))
          const details = refundDeals.filter((deal) => {
            const date = deal.properties.paid_date_all_pipelines?.slice(0, 10)
            return Boolean(date && new Date(`${date}T12:00:00Z`).getUTCDay() !== 0)
          }).map((deal) => {
            const paidDate = deal.properties.paid_date_all_pipelines?.slice(0, 10) || ''
            const saleAmount = ownerWeekSales.get(`${deal.properties.hubspot_owner_id ?? ''}|${weekStart(paidDate)}`) ?? 0
            const refundAmount = Math.abs(finiteNumber(deal.properties.value_refund))
            return {
              id: deal.id,
              dealName: deal.properties.dealname || `Deal ${deal.id}`,
              refundDate: deal.properties.refund_date_all_pipelines?.slice(0, 10) || deal.properties.paid_date_all_pipelines?.slice(0, 10) || '',
              paidDate,
              saleAmount: roundMoney(saleAmount),
              refundAmount: roundMoney(refundAmount),
              refundRate: saleAmount ? Math.round((refundAmount / saleAmount) * 10000) / 100 : 0,
              seller: ownerNames.get(deal.properties.hubspot_owner_id ?? '') || 'Unassigned',
              type: deal.properties.type_refund || '',
              observation: deal.properties.refund_notes || deal.properties.observation || '',
            }
          }).sort((left, right) => right.refundDate.localeCompare(left.refundDate))
          const reportData = {
            fromDate, toDate, timezone: 'America/New_York', weekly, details,
            fetchedAt: new Date().toISOString(),
            totals: {
              sales: roundMoney(weekly.reduce((sum, week) => sum + week.sales, 0)),
              refunds: roundMoney(weekly.reduce((sum, week) => sum + week.refunds, 0)),
              refundRate: weekly.reduce((sum, week) => sum + week.sales, 0) ? Math.round((weekly.reduce((sum, week) => sum + week.refunds, 0) / weekly.reduce((sum, week) => sum + week.sales, 0)) * 10000) / 100 : 0,
              refundCount: details.length,
            },
          }
          if (supabaseUrl && supabaseServiceRoleKey) {
            try {
              await supabaseRest(
                supabaseUrl,
                supabaseServiceRoleKey,
                'refund_reports?on_conflict=from_date,to_date',
                {
                  method: 'POST',
                  headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
                  body: JSON.stringify({
                    from_date: fromDate,
                    to_date: toDate,
                    timezone: reportData.timezone,
                    report_data: reportData,
                    fetched_at: reportData.fetchedAt,
                  }),
                },
              )
            } catch (storageError) {
              Object.assign(reportData, {
                storageWarning: storageError instanceof Error ? storageError.message : 'Unable to save the refund report.',
              })
            }
          }
          sendJson(response, 200, reportData)
        } catch (error) {
          sendJson(response, 500, { message: error instanceof Error ? error.message : 'Unable to build the refunds report.' })
        }
      })

      server.middlewares.use('/api/finance-report', async (request, response) => {
        try {
          if (!hubSpotToken) throw new Error('HubSpot reporting is not configured.')
          const requestUrl = new URL(request.url ?? '', 'http://localhost')
          const reportDate = requestUrl.searchParams.get('date') || getTodayInNewYork()
          if (!/^\d{4}-\d{2}-\d{2}$/.test(reportDate)) {
            sendJson(response, 400, { message: 'Date must use YYYY-MM-DD.' })
            return
          }

          const paidDate = String(new Date(`${reportDate}T00:00:00Z`).getTime())
          const [deals, savedAdSpend] = await Promise.all([
            searchAllHubSpotObjects<HubSpotDeal>('deals', {
            // Match the HubSpot Finance dashboard's business-date filter. Deals
            // can enter the PAID stage on a later calendar day, so stage-entry
            // timestamps do not reliably identify the date of the sale.
            filterGroups: [
              { filters: [
                { propertyName: 'paid_date_all_pipelines', operator: 'EQ', value: paidDate },
              ] },
            ],
            properties: ['dealname', 'amount', 'net_revenue', 'value_refund'],
            }, hubSpotToken),
            fetchSavedAdSpend(reportDate, supabaseUrl, supabaseServiceRoleKey),
          ])

          const dealIds = deals.map((deal) => deal.id)
          const associations = dealIds.length
            ? await hubSpotPost<{ results?: Array<{ from: { id: string }; to: Array<{ toObjectId: string }> }> }>(
                '/crm/v4/associations/deals/line_items/batch/read',
                { inputs: dealIds.map((id) => ({ id })) },
                hubSpotToken,
              )
            : { results: [] }
          const lineItemIds = Array.from(new Set(
            (associations.results ?? []).flatMap((row) => row.to.map((item) => item.toObjectId)),
          ))
          const lineItems = lineItemIds.length
            ? await hubSpotPost<{ results?: HubSpotLineItem[] }>(
                '/crm/v3/objects/line_items/batch/read',
                {
                  inputs: lineItemIds.map((id) => ({ id })),
                  properties: ['name', 'quantity', 'price', 'amount', 'hs_cost_of_goods_sold'],
                },
                hubSpotToken,
              )
            : { results: [] }

          const productRows = new Map<string, { category: string; product: string; quantity: number; revenue: number; cogs: number }>()
          for (const item of lineItems.results ?? []) {
            const sourceProduct = item.properties.name?.trim() || 'Other'
            const { category, product } = normalizeFinanceProduct(sourceProduct)
            const quantity = finiteNumber(item.properties.quantity, 1)
            const revenue = finiteNumber(item.properties.amount, finiteNumber(item.properties.price) * quantity)
            const cogs = finiteNumber(item.properties.hs_cost_of_goods_sold) * quantity
            const key = product.toLowerCase()
            const current = productRows.get(key) ?? {
              category, product, quantity: 0, revenue: 0, cogs: 0,
            }
            current.quantity += quantity
            current.revenue += revenue
            current.cogs += cogs
            productRows.set(key, current)
          }

          // Match the HubSpot Finance dashboard's (SUM) Amount card. Deal-level
          // Amount is authoritative because it also includes charges such as tax
          // or fees that do not always have their own line item. Net Revenue is
          // not used here: a value of zero previously removed otherwise-paid
          // deals and caused the report total to differ from HubSpot.
          const allocatedRevenue = roundMoney(Array.from(productRows.values()).reduce((sum, row) => sum + row.revenue, 0))
          const totalRevenue = roundMoney(deals.reduce(
            (sum, deal) => sum + finiteNumber(deal.properties.amount), 0,
          ))
          // Negative-amount deals are refunds and are already presented in the
          // Revenue Loss section. Exclude them from the reconciliation row so
          // they are not also labelled as taxes, fees, or unallocated revenue.
          const negativeDealRevenue = roundMoney(deals.reduce(
            (sum, deal) => sum + Math.min(0, finiteNumber(deal.properties.amount)), 0,
          ))
          const reconciliationDifference = roundMoney(totalRevenue - allocatedRevenue - negativeDealRevenue)
          if (Math.abs(reconciliationDifference) > 0.005) {
            productRows.set('__reconciliation__', {
              category: 'Others', product: 'Taxes / Fees / Unallocated Revenue', quantity: 0,
              revenue: reconciliationDifference, cogs: 0,
            })
          }
          const lineItemCogs = Array.from(productRows.values()).reduce((sum, row) => sum + row.cogs, 0)
          const cogs = roundMoney(lineItemCogs || totalRevenue * 0.32)

          sendJson(response, 200, {
            reportDate,
            timezone: 'America/New_York',
            fetchedAt: new Date().toISOString(),
            dealCount: deals.length,
            rows: Array.from(productRows.values()).sort((a, b) => b.revenue - a.revenue),
            totalRevenue,
            allocatedRevenue,
            reconciliationDifference,
            cogs,
            adsCostMeta: savedAdSpend.meta,
            adsCostTiktok: savedAdSpend.tiktok,
            revenueLoss: { cancelled: 0, dispute: 0, refund: deals.reduce((sum, deal) => sum + finiteNumber(deal.properties.value_refund), 0) },
          })
        } catch (error) {
          sendJson(response, 500, { message: error instanceof Error ? error.message : 'Unable to build finance report.' })
        }
      })
    },
  }
}

async function fetchSavedAdSpend(
  reportDate: string,
  supabaseUrl: string,
  serviceRoleKey: string,
) {
  if (!supabaseUrl || !serviceRoleKey) throw new Error('Saved ad-spend reporting is not configured.')
  const response = await supabaseRest(
    supabaseUrl,
    serviceRoleKey,
    `meta_budget_reports?select=meta_total_spending,tiktok_total_spending&report_date=eq.${encodeURIComponent(reportDate)}&limit=1`,
  )
  const rows = await response.json() as Array<{
    meta_total_spending?: number | null
    tiktok_total_spending?: number | null
  }>
  return {
    meta: rows[0]?.meta_total_spending ?? 0,
    tiktok: rows[0]?.tiktok_total_spending ?? 0,
  }
}

function agentReportApi(
  apiId: string,
  apiToken: string,
  respondIoToken: string,
  respondIoAnalyticsToken: string,
  hubSpotToken: string,
  supabaseUrl: string,
  supabaseServiceRoleKey: string,
): Plugin {
  const ledger = supabaseUrl && supabaseServiceRoleKey ? new AircallLedger(supabaseUrl, supabaseServiceRoleKey) : null
  async function ledgerPeriod(fromDate: string, toDate: string, syncApi = false) {
    if (!ledger) throw new Error('Aircall ledger storage is not configured.')
    const from = getNewYorkUnixDayRange(fromDate).from, to = getNewYorkUnixDayRange(toDate).to
    const apiError = syncApi ? (!apiId || !apiToken ? 'Aircall API credentials are unavailable' : await ledger.sync(from, to, (persist) => fetchAircallCalls({ apiId, apiToken, from, to, phoneNumber: '', direction: null, includeTransferredCalls: true, onPage: persist }), true)) : undefined
    const [records, status] = await Promise.all([ledger.read(from, to), ledger.syncStatus(from, to)])
    return { records, calls: records.map((row) => row.call_data), apiError: apiError ?? status?.last_error ?? undefined }
  }
  function scopedQuality(records: LedgerRecord[], aliases: string[], apiError?: string) {
    return summarizeAircall(records.filter((row) => aliases.some((name) => namesMatch(name, row.call_data.user?.name ?? '')) || (!row.call_data.user?.name && (!row.finalized || talkSeconds(row.call_data) > 0))), apiError)
  }
  return {
    name: 'aircall-agent-report-api',
    configureServer(server) {
      if (ledger && server.httpServer && process.env.AIRCALL_BACKGROUND_SYNC !== 'false') {
        let timer: ReturnType<typeof setInterval> | undefined
        let running = false
        const reconcileRecent = async () => {
          if (running) return
          running = true
          try {
            const to = Math.floor(Date.now() / 1000), from = to - 86400
            const error = await ledger.sync(from, to, (persist) => fetchAircallCalls({ apiId, apiToken, from, to, phoneNumber: '', direction: null, includeTransferredCalls: true, onPage: persist }))
            if (error) server.config.logger.error(`Aircall background reconciliation: ${error}`)
          } finally { running = false }
        }
        server.httpServer.once('listening', () => {
          void reconcileRecent()
          timer = setInterval(() => { void reconcileRecent() }, 30 * 60000)
          timer.unref()
        })
        server.httpServer.once('close', () => { if (timer) clearInterval(timer) })
      }
      // Disabled by request: stop legacy clients before any report/API work.
      for (const path of ['/api/weekly-report', '/api/agent-report']) {
        server.middlewares.use(path, (_request, response) => {
          sendJson(response, 410, { message: 'Report fetching is disabled to reduce backend load.' })
        })
      }
      server.middlewares.use('/api/weekly-report', async (request, response) => {
        try {
          const weeks = completedEasternWeeks()
          const requestUrl = new URL(request.url ?? '', 'http://localhost')
          const selectedStart = requestUrl.searchParams.get('week') || weeks.last.from
          const selectedDay = new Date(`${selectedStart}T12:00:00Z`).getUTCDay()
          if (!/^\d{4}-\d{2}-\d{2}$/.test(selectedStart) || selectedDay !== 1 || selectedStart > weeks.last.from || selectedStart < WEEKLY_HISTORY_START) {
            return sendJson(response, 400, { message: 'Choose a completed week beginning on Monday, starting with September 28, 2026.' })
          }
          const selected = { from: selectedStart, to: shiftIsoDate(selectedStart, 5) }
          const prior = { from: shiftIsoDate(selectedStart, -7), to: shiftIsoDate(selectedStart, -2) }
          if (request.method === 'POST') {
            if (!supabaseUrl || !supabaseServiceRoleKey) return sendJson(response, 500, { message: 'Weekly report storage is not configured.' })
            const team = requestUrl.searchParams.get('team') === 'cs' ? 'cs' : 'sales'
            const isAircall = requestUrl.searchParams.get('mode') === 'aircall'
            const body = await readJsonRequest<{ agents?: Array<Partial<DoxyMetric & AircallMetric> & { name: string }>; fileName?: string; csvText?: string }>(request, 8_000_000)
            const supplied = (body.agents ?? []).filter((agent) => agent.name?.trim())
            if (!isAircall && !supplied.length) return sendJson(response, 400, { message: 'No matching calls were supplied.' })
            const stored = await loadStoredWeeklyPeriod(selected.from, supabaseUrl, supabaseServiceRoleKey)
            if (!stored) await buildAndStoreWeeklyPeriod(selected.from, selected.to, hubSpotToken, supabaseUrl, supabaseServiceRoleKey)
            let savedCalls = 0
            if (isAircall) {
              if (!ledger || !body.csvText) return sendJson(response, 400, { message: 'Upload the original Aircall CSV so Daily and Weekly can share its call records.' })
              const imported = aircallCallsFromCsv(body.csvText, selected.from, selected.to)
              const agents = aggregateWeeklyAircall(imported, team, await fetchDailyAgentRoster(team, supabaseUrl, supabaseServiceRoleKey))
              if (!agents.length) return sendJson(response, 400, { message: 'No matching team calls exist in this Aircall export.' })
              await ledger.ingest(imported, 'export')
              savedCalls = agents.reduce((sum, agent) => sum + agent.aircallCalls, 0)
            } else {
              const agents = supplied.map((agent) => ({ name: agent.name.trim(), doxySeconds: Math.max(0, finiteNumber(String(agent.doxySeconds))), doxyCalls: Math.max(0, finiteNumber(String(agent.doxyCalls))), unknownDurationCalls: Math.max(0, finiteNumber(String(agent.unknownDurationCalls ?? 0))) }))
              await saveWeeklyFields(selected.from, { doxy: { [team]: agents } }, supabaseUrl, supabaseServiceRoleKey)
              savedCalls = agents.reduce((sum, agent) => sum + agent.doxyCalls, 0)
            }
            return sendJson(response, 200, { saved: true, calls: savedCalls })
          }
          let selectedStored = await loadStoredWeeklyPeriod(selected.from, supabaseUrl, supabaseServiceRoleKey)
          let priorStored = await loadStoredWeeklyPeriod(prior.from, supabaseUrl, supabaseServiceRoleKey)
          ;[selectedStored, priorStored] = await Promise.all([
            selectedStored ? upgradeStoredWeeklyPeriod(selectedStored, selected.from, selected.to, hubSpotToken, supabaseUrl, supabaseServiceRoleKey, requestUrl.searchParams.get('refresh') === 'bigin') : null,
            priorStored ? upgradeStoredWeeklyPeriod(priorStored, prior.from, prior.to, hubSpotToken, supabaseUrl, supabaseServiceRoleKey, requestUrl.searchParams.get('refresh') === 'bigin') : null,
          ])
          const selectedSource = selectedStored ? 'saved' : 'live'
          const priorSource = priorStored ? 'saved' : 'live'
          if (!selectedStored && !priorStored) {
            ;[selectedStored, priorStored] = await Promise.all([
              buildAndStoreWeeklyPeriod(selected.from, selected.to, hubSpotToken, supabaseUrl, supabaseServiceRoleKey),
              buildAndStoreWeeklyPeriod(prior.from, prior.to, hubSpotToken, supabaseUrl, supabaseServiceRoleKey),
            ])
          } else {
            if (!selectedStored) selectedStored = await buildAndStoreWeeklyPeriod(selected.from, selected.to, hubSpotToken, supabaseUrl, supabaseServiceRoleKey)
            if (!priorStored) priorStored = await buildAndStoreWeeklyPeriod(prior.from, prior.to, hubSpotToken, supabaseUrl, supabaseServiceRoleKey)
          }
          const lastWeek = selectedStored.hubSpot
          const twoWeeksAgo = priorStored.hubSpot
          lastWeek.toDate = selected.to
          twoWeeksAgo.toDate = prior.to
          let leadManagementLastWeek = selectedStored.leadManagement
          let leadManagementTwoWeeksAgo = priorStored.leadManagement
          let customerCareLastWeek = selectedStored.customerCare
          let customerCareTwoWeeksAgo = priorStored.customerCare
          const [selectedLedger, priorLedger, salesRoster, csRoster] = await Promise.all([
            ledgerPeriod(selected.from, selected.to, requestUrl.searchParams.get('refresh') === 'aircall'),
            ledgerPeriod(prior.from, prior.to, requestUrl.searchParams.get('refresh') === 'aircall'),
            fetchDailyAgentRoster('sales', supabaseUrl, supabaseServiceRoleKey),
            fetchDailyAgentRoster('cs', supabaseUrl, supabaseServiceRoleKey),
          ])
          leadManagementLastWeek = applyWeeklyAircall(leadManagementLastWeek, selectedLedger.calls, WEEKLY_LM_AGENTS)
          leadManagementTwoWeeksAgo = applyWeeklyAircall(leadManagementTwoWeeksAgo, priorLedger.calls, WEEKLY_LM_AGENTS)
          customerCareLastWeek = applyWeeklyAircall(customerCareLastWeek, selectedLedger.calls, WEEKLY_CC_AGENTS)
          customerCareTwoWeeksAgo = applyWeeklyAircall(customerCareTwoWeeksAgo, priorLedger.calls, WEEKLY_CC_AGENTS)
          const contactPeriod = (period: typeof selectedLedger, stored: StoredWeeklyPeriod, team: 'sales' | 'cs') => {
            const roster = team === 'sales' ? salesRoster : csRoster
            const records = period.records.filter((row) => contactName(row.call_data.user?.name ?? '', team, roster) || (!row.call_data.user?.name && (!row.finalized || talkSeconds(row.call_data) > 0)))
            return {
              ...combineWeeklyContact(aggregateWeeklyAircall(period.calls, team, roster), stored.doxy?.[team]),
              agents: combineWeeklyContact(aggregateWeeklyAircall(period.calls, team, roster), stored.doxy?.[team]).agents.map((agent) => ({ ...agent, aircallValidCalls: agentCallMetrics(period.calls.filter((call) => contactName(call.user?.name ?? '', team, roster) === (contactName(agent.name, team, roster) ?? agent.name))).validCalls })),
              aircallUploaded: records.some((row) => row.source === 'export'), aircallAvailable: true,
              aircallQuality: summarizeAircall(records, period.apiError),
            }
          }
          const salesCalls = contactPeriod(selectedLedger, selectedStored, 'sales')
          const salesPriorCalls = contactPeriod(priorLedger, priorStored, 'sales')
          const csCalls = contactPeriod(selectedLedger, selectedStored, 'cs')
          const csPriorCalls = contactPeriod(priorLedger, priorStored, 'cs')
          const revenueDelta = roundMoney(lastWeek.revenue - twoWeeksAgo.revenue)
          const lastUnits = Object.values(lastWeek.products).reduce((sum, product) => sum + product.units, 0)
          const priorUnits = Object.values(twoWeeksAgo.products).reduce((sum, product) => sum + product.units, 0)
          const topSeller = Object.entries(lastWeek.bySeller).sort((left, right) => right[1] - left[1])[0] ?? ['No seller', 0]
          const weeklyMoney = (value: number) => value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
          sendJson(response, 200, {
            timezone: 'America/New_York', lastWeek, twoWeeksAgo, revenueHistory: selectedStored.revenueHistory ?? [], contactRosters: { sales: salesRoster, cs: csRoster }, source: { selected: selectedSource, prior: priorSource },
            leadManagement: { lastWeek: leadManagementLastWeek, twoWeeksAgo: leadManagementTwoWeeksAgo },
            customerCare: { lastWeek: customerCareLastWeek, twoWeeksAgo: customerCareTwoWeeksAgo },
            noShows: { lastWeek: selectedStored.noShows, twoWeeksAgo: priorStored.noShows },
            csSourceMetrics: { lastWeek: selectedStored.csSourceMetrics, twoWeeksAgo: priorStored.csSourceMetrics },
            calls: { sales: { lastWeek: salesCalls, twoWeeksAgo: salesPriorCalls }, cs: { lastWeek: csCalls, twoWeeksAgo: csPriorCalls } },
            insights: [
              { kind: revenueDelta >= 0 ? 'up' : 'down', title: `Revenue ${revenueDelta >= 0 ? 'increased' : 'decreased'} by $${weeklyMoney(Math.abs(revenueDelta))} this week`, detail: `Revenue was $${weeklyMoney(lastWeek.revenue)} versus $${weeklyMoney(twoWeeksAgo.revenue)} last week.` },
              { kind: lastUnits >= priorUnits ? 'up' : 'down', title: `Product units ${lastUnits >= priorUnits ? 'increased' : 'decreased'} by ${Math.abs(lastUnits - priorUnits)}`, detail: `${lastUnits.toLocaleString('en-US')} units were sold this week versus ${priorUnits.toLocaleString('en-US')} last week.` },
              { kind: 'seller', title: `${topSeller[0]} led this week's revenue`, detail: `$${weeklyMoney(Number(topSeller[1]))} in paid Bigin deals.` },
            ],
          })
        } catch (error) {
          sendJson(response, 502, { message: error instanceof Error ? error.message : 'Unable to build the weekly Bigin report.' })
        }
      })

      server.middlewares.use('/api/daily-cs-report', async (request, response) => {
        try {
          const requestUrl = new URL(request.url ?? '', 'http://localhost')
          const team = requestUrl.searchParams.get('team') === 'sales' ? 'sales' : 'cs'
          const teamAgents = await fetchDailyAgentRoster(team, supabaseUrl, supabaseServiceRoleKey)
          const fromDate = requestUrl.searchParams.get('from') || getTodayInNewYork()
          const toDate = requestUrl.searchParams.get('to') || fromDate
          if (!/^\d{4}-\d{2}-\d{2}$/.test(fromDate) || !/^\d{4}-\d{2}-\d{2}$/.test(toDate)) {
            sendJson(response, 400, { message: 'Dates must use YYYY-MM-DD.' })
            return
          }
          if (fromDate > toDate) {
            sendJson(response, 400, { message: 'The start date must be before the end date.' })
            return
          }
          const rangeDays = Math.floor((Date.parse(`${toDate}T12:00:00Z`) - Date.parse(`${fromDate}T12:00:00Z`)) / 86400000) + 1
          if (rangeDays > 31) {
            sendJson(response, 400, { message: 'Choose a date range of 31 days or fewer.' })
            return
          }

          if (requestUrl.searchParams.get('mode') === 'sales-summary') {
            const [sales, validAppointments] = await Promise.all([
              fetchDailySalesBySource(fromDate, toDate, hubSpotToken, teamAgents, team),
              fetchValidAppointmentsBySource(fromDate, toDate, hubSpotToken, teamAgents, team),
            ])
            sendJson(response, 200, { fromDate, toDate, timezone: 'America/New_York', ...sales, validAppointments })
            return
          }

          if (requestUrl.searchParams.get('mode') === 'doxy' && request.method === 'POST') {
            if (!supabaseUrl || !supabaseServiceRoleKey) return sendJson(response, 500, { message: 'Daily report storage is not configured.' })
            const body = await readJsonRequest<{ agents?: Array<{ name: string; doxyCalls: number; doxyValid: number; doxyAverageSeconds: number; doxyTotalSeconds: number }> }>(request)
            const savedResponse = await supabaseRest(supabaseUrl, supabaseServiceRoleKey, `daily_reports?team=eq.${team}&from_date=eq.${encodeURIComponent(fromDate)}&to_date=eq.${encodeURIComponent(toDate)}&select=report_data&limit=1`)
            const savedRows = await savedResponse.json() as Array<{ report_data: { agents?: Array<Record<string, unknown>>; [key: string]: unknown } }>
            if (!savedRows.length) return sendJson(response, 409, { message: 'Fetch this Daily report before uploading Doxy data.' })
            const reportData = savedRows[0].report_data
            const doxyByName = new Map((body.agents ?? []).map((agent) => [agent.name.toLowerCase(), agent]))
            reportData.agents = (reportData.agents ?? []).map((agent) => ({ ...agent, ...(doxyByName.get(String(agent.name ?? '').toLowerCase()) ?? {}) }))
            await supabaseRest(supabaseUrl, supabaseServiceRoleKey, 'daily_reports?on_conflict=team,from_date,to_date', {
              method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
              body: JSON.stringify({ team, from_date: fromDate, to_date: toDate, timezone: 'America/New_York', report_data: reportData, fetched_at: new Date().toISOString() }),
            })
            return sendJson(response, 200, { saved: true })
          }

          if (requestUrl.searchParams.get('mode') === 'saved') {
            if (!supabaseUrl || !supabaseServiceRoleKey) {
              sendJson(response, 500, { message: 'Daily report storage is not configured.' })
              return
            }
            const savedResponse = await supabaseRest(
              supabaseUrl,
              supabaseServiceRoleKey,
              `daily_reports?team=eq.${team}&from_date=eq.${encodeURIComponent(fromDate)}&to_date=eq.${encodeURIComponent(toDate)}&select=report_data&limit=1`,
            )
            const savedRows = await savedResponse.json() as Array<{ report_data: unknown }>
            if (!savedRows.length) {
              sendJson(response, 404, { message: 'No saved daily report exists for this team and date range.' })
              return
            }
            const reportData = savedRows[0].report_data as { agents: Array<Record<string, unknown>>; [key: string]: unknown }
            if (reportData.crmSource !== 'bigin') return sendJson(response, 404, { message: 'Fetch this report to load Bigin data.' })
            if (reportData.crmVersion !== 3 || reportData.hubSpotAvailable === false) {
              const corrected = await fetchDailyCsHubSpot(fromDate, toDate, hubSpotToken, teamAgents)
              reportData.agents = teamAgents.map((agent) => ({
                ...(reportData.agents.find((saved) => namesMatch(String(saved.name), agent.name)) ?? {}),
                name: agent.name, ...(corrected.get(agent.name.toLowerCase()) ?? emptyDailyCsHubSpotMetrics()), hubSpotMissing: false,
              }))
              reportData.crmVersion = 3
              reportData.hubSpotAvailable = true
              reportData.hubSpotError = null
            }
            const period = await ledgerPeriod(fromDate, toDate)
            reportData.agents = reportData.agents.map((agent) => {
              const configured = teamAgents.find((candidate) => namesMatch(candidate.name, String(agent.name)))
              const aliases = configured?.aliases ?? [String(agent.name)]
              return { ...agent, ...agentCallMetrics(period.calls.filter((call) => aliases.some((name) => namesMatch(name, call.user?.name ?? '')))) }
            })
            const restored = teamAgents.filter((agent) => !reportData.agents.some((saved) => namesMatch(String(saved.name), agent.name))).map((agent) => ({
              name: agent.name, ...agentCallMetrics(period.calls.filter((call) => agent.aliases.some((name) => namesMatch(name, call.user?.name ?? '')))), hubSpotMissing: true,
            })).filter((agent) => agent.totalIntents > 0)
            reportData.agents.push(...restored)
            const quality = scopedQuality(period.records, teamAgents.flatMap((agent) => agent.aliases), period.apiError)
            if (restored.length) quality.warnings.push(`Restored call activity for ${restored.map((agent) => agent.name).join(', ')}. Fetch this Daily report to load their sales figures; current sales totals are partial.`)
            reportData.aircallQuality = quality
            reportData.aircallSource = 'ledger'
            sendJson(response, 200, reportData)
            return
          }

          let hubSpotError: string | null = null
          const [period, hubSpotRows] = await Promise.all([
            ledgerPeriod(fromDate, toDate, true),
            fetchDailyCsHubSpot(fromDate, toDate, hubSpotToken, teamAgents).catch((error: unknown) => {
              hubSpotError = error instanceof Error ? error.message : 'Unable to load Bigin sales.'
              return new Map<string, DailyCsHubSpotMetrics>()
            }),
          ])
          const agents = teamAgents.map(({ name, aliases }) => {
            const agentCalls = period.calls.filter((call) => aliases.some((alias) => namesMatch(call.user?.name ?? '', alias)))
            const hubSpot = hubSpotRows.get(name.toLowerCase()) ?? emptyDailyCsHubSpotMetrics()
            return { name, ...agentCallMetrics(agentCalls), ...hubSpot, hubSpotMissing: hubSpotError !== null }
          })
          const reportData = {
            fromDate, toDate, team, crmSource: 'bigin', crmVersion: 3, timezone: 'America/New_York', agents,
            aircallSource: 'ledger', aircallQuality: scopedQuality(period.records, teamAgents.flatMap((agent) => agent.aliases), period.apiError),
            hubSpotAvailable: hubSpotError === null,
            hubSpotError,
            fetchedAt: new Date().toISOString(),
          }
          if (supabaseUrl && supabaseServiceRoleKey) {
            try {
              await supabaseRest(
                supabaseUrl,
                supabaseServiceRoleKey,
                'daily_reports?on_conflict=team,from_date,to_date',
                {
                  method: 'POST',
                  headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
                  body: JSON.stringify({
                    team,
                    from_date: fromDate,
                    to_date: toDate,
                    timezone: reportData.timezone,
                    report_data: reportData,
                    fetched_at: reportData.fetchedAt,
                  }),
                },
              )
            } catch (storageError) {
              Object.assign(reportData, {
                storageWarning: storageError instanceof Error ? storageError.message : 'Unable to save the daily report.',
              })
            }
          }
          sendJson(response, 200, reportData)
        } catch (error) {
          sendJson(response, 500, { message: error instanceof Error ? error.message : 'Unable to build the CS daily report.' })
        }
      })

      server.middlewares.use('/api/agent-report', async (request, response) => {
        try {
          const requestUrl = new URL(request.url ?? '', 'http://localhost')
          if (requestUrl.searchParams.get('action') === 'respond-login') {
            const host = request.headers.host?.split(':')[0] ?? ''
            if (!['localhost', '127.0.0.1'].includes(host)) {
              sendJson(response, 400, {
                message:
                  'respond.io login can only open from the local or desktop dashboard. Run the dashboard locally to refresh its Playwright session.',
              })
              return
            }
            const loginProcess = spawnNodeScript(['respond-login.mjs', '--auto'], {
              cwd: getAppRoot(),
              detached: true,
              stdio: 'ignore',
              windowsHide: false,
            })
            loginProcess.unref()
            sendJson(response, 202, {
              message:
                'respond.io login opened. After Reports > Conversations loads, click the green "Save session & close" button in that browser.',
            })
            return
          }

          const reportDate = requestUrl.searchParams.get('date') || getTodayInNewYork()
          const mode = requestUrl.searchParams.get('mode') === 'live' ? 'live' : 'saved'
          if (!/^\d{4}-\d{2}-\d{2}$/.test(reportDate)) {
            sendJson(response, 400, { message: 'Date must use YYYY-MM-DD.' })
            return
          }

          if (!supabaseUrl || !supabaseServiceRoleKey) {
            sendJson(response, 500, { message: 'Agent report storage is not configured.' })
            return
          }

          if (mode === 'saved') {
            const savedResponse = await supabaseRest(
              supabaseUrl,
              supabaseServiceRoleKey,
              `agent_reports?report_date=eq.${encodeURIComponent(reportDate)}&select=report_data`,
            )
            const savedRows = (await savedResponse.json()) as Array<{ report_data: unknown }>
            if (!savedRows.length) {
              sendJson(response, 404, {
                message: 'No saved report exists for this date. Use Fetch Live to create it.',
              })
              return
            }
            sendJson(response, 200, savedRows[0].report_data)
            return
          }

          if (!apiId || !apiToken) {
            sendJson(response, 500, { message: 'Missing Aircall credentials.' })
            return
          }

          const { from, to } = getNewYorkUnixDayRange(reportDate)
          const [calls, users, hubSpotBookings, botBookings] = await Promise.all([
            fetchAircallCalls({ apiId, apiToken, from, to, phoneNumber: '', direction: null }),
            fetchAircallUsers(apiId, apiToken),
            fetchHubSpotStaffBookings(reportDate, hubSpotToken).catch(() => null),
            fetchHubSpotBotBookings(reportDate, hubSpotToken).catch(() => null),
          ])
          const agents = AGENT_REPORT_AGENTS.map(({ name, aliases }) => {
            const matchingUsers = users.filter(
              (candidate) =>
                candidate.name && aliases.some((alias) => namesMatch(candidate.name!, alias)),
            )
            const matchingUserIds = new Set(
              matchingUsers.map((candidate) => candidate.id).filter(Boolean),
            )
            const agentCalls = calls.filter((call) => {
              if (call.user?.id && matchingUserIds.has(call.user.id)) return true
              return Boolean(
                call.user?.name && aliases.some((alias) => namesMatch(call.user!.name!, alias)),
              )
            })
            const inbound = agentCalls.filter((call) => call.direction === 'inbound').length
            const outbound = agentCalls.filter((call) => call.direction === 'outbound').length
            const callLengthSeconds = agentCalls.reduce((total, call) => {
              if (!call.answered_at) return total
              return total + Math.max(0, call.ended_at - call.answered_at)
            }, 0)

            return {
              id: matchingUsers[0]?.id ?? null,
              name,
              callLengthSeconds,
              inbound,
              outbound,
              totalCalls: inbound + outbound,
            }
          })
          let respondIoError: string | null = null
          const respondMessages = await fetchRespondStaffMessages(
            reportDate,
            respondIoToken,
            respondIoAnalyticsToken,
          ).catch((error: unknown) => {
            respondIoError =
              error instanceof Error ? error.message : 'Unknown respond.io reporting error.'
            return null
          })
          const staff = STAFF_PERFORMANCE_REPORT.map(({ name, respondAliases, hasCalls }) => {
            const agent = agents.find((candidate) => namesMatch(candidate.name, name))
            const matchingAircallConfig = AGENT_REPORT_AGENTS.find((candidate) =>
              namesMatch(candidate.name, name),
            )
            const matchingUserIds = new Set(
              users
                .filter(
                  (user) =>
                    user.id &&
                    matchingAircallConfig?.aliases.some(
                      (alias) => user.name && namesMatch(user.name, alias),
                    ),
                )
                .map((user) => user.id!),
            )
            const matchingCalls = calls.filter(
              (call) => call.user?.id && matchingUserIds.has(call.user.id),
            )
            const connectedOver30Seconds = matchingCalls.filter(
              (call) =>
                call.direction === 'outbound' &&
                call.answered_at !== null &&
                call.ended_at - call.answered_at > 30,
            ).length
            const hubSpotAliases =
              STAFF_PERFORMANCE_REPORT.find((candidate) => candidate.name === name)
                ?.hubSpotAliases ?? [name]
            const bookingsByMessages = hubSpotBookings === null
              ? null
              : hubSpotAliases.reduce(
                  (sum, alias) => sum + (hubSpotBookings.get(`${alias.toLowerCase()}|message`) ?? 0),
                  0,
                )
            const bookingsByCall = hubSpotBookings === null
              ? null
              : hubSpotAliases.reduce(
                  (sum, alias) => sum + (hubSpotBookings.get(`${alias.toLowerCase()}|call`) ?? 0),
                  0,
                )

            return {
              name,
              messages: respondMessages
                ? respondAliases.reduce(
                    (count, alias) => count + (respondMessages.get(alias.toLowerCase()) ?? 0),
                    0,
                  )
                : null,
              calls: hasCalls ? (agent?.outbound ?? 0) : null,
              connectedOver30Seconds: hasCalls ? connectedOver30Seconds : null,
              bookingsByMessages,
              bookingsByCall,
              totalBookings:
                bookingsByMessages === null || bookingsByCall === null
                  ? null
                  : bookingsByMessages + bookingsByCall,
            }
          })

          // A deployed live fetch cannot use the browser session that is available
          // locally. If this date was already fetched locally, retain those saved
          // message counts instead of replacing them with null values.
          if (respondMessages === null) {
            try {
              const savedResponse = await supabaseRest(
                supabaseUrl,
                supabaseServiceRoleKey,
                `agent_reports?report_date=eq.${encodeURIComponent(reportDate)}&select=report_data`,
              )
              const savedRows = (await savedResponse.json()) as Array<{
                report_data?: {
                  respondIoAvailable?: boolean
                  staff?: Array<{ name?: string; messages?: number | null }>
                }
              }>
              const savedReport = savedRows[0]?.report_data
              if (savedReport?.respondIoAvailable && Array.isArray(savedReport.staff)) {
                const savedMessages = new Map(
                  savedReport.staff
                    .filter(
                      (row): row is { name: string; messages: number } =>
                        typeof row.name === 'string' && typeof row.messages === 'number',
                    )
                    .map((row) => [row.name.toLowerCase(), row.messages]),
                )
                for (const row of staff) {
                  const savedCount = savedMessages.get(row.name.toLowerCase())
                  if (savedCount !== undefined) row.messages = savedCount
                }
                if (savedMessages.size > 0) {
                  respondIoError = null
                }
              }
            } catch {
              // Continue with unavailable message values when no usable saved
              // report exists; the rest of the live report is still valid.
            }
          }

          const hasRespondMessages = staff.some((row) => row.messages !== null)

          const reportData = {
            reportDate,
            timezone: 'America/New_York',
            botPerformance: {
              totalBookings: botBookings,
            },
            agents,
            totals: {
              callLengthSeconds: agents.reduce((sum, agent) => sum + agent.callLengthSeconds, 0),
              inbound: agents.reduce((sum, agent) => sum + agent.inbound, 0),
              outbound: agents.reduce((sum, agent) => sum + agent.outbound, 0),
              totalCalls: agents.reduce((sum, agent) => sum + agent.totalCalls, 0),
            },
            staff,
            staffTotals: {
              messages: staff.reduce((sum, row) => sum + (row.messages ?? 0), 0),
              calls: staff.reduce((sum, row) => sum + (row.calls ?? 0), 0),
              connectedOver30Seconds: staff.reduce(
                (sum, row) => sum + (row.connectedOver30Seconds ?? 0),
                0,
              ),
              bookingsByMessages:
                hubSpotBookings === null
                  ? null
                  : staff.reduce((sum, row) => sum + (row.bookingsByMessages ?? 0), 0),
              bookingsByCall:
                hubSpotBookings === null
                  ? null
                  : staff.reduce((sum, row) => sum + (row.bookingsByCall ?? 0), 0),
              totalBookings:
                hubSpotBookings === null
                  ? null
                  : staff.reduce((sum, row) => sum + (row.totalBookings ?? 0), 0),
            },
            respondIoAvailable: hasRespondMessages,
            respondIoError,
          }
          await supabaseRest(
            supabaseUrl,
            supabaseServiceRoleKey,
            'agent_reports?on_conflict=report_date',
            {
              method: 'POST',
              headers: { Prefer: 'resolution=merge-duplicates' },
              body: JSON.stringify({
                report_date: reportDate,
                timezone: reportData.timezone,
                report_data: reportData,
                fetched_at: new Date().toISOString(),
              }),
            },
          )
          sendJson(response, 200, reportData)
        } catch (error) {
          sendJson(response, 500, {
            message: error instanceof Error ? error.message : 'Unable to build agent report.',
          })
        }
      })
    },
  }
}

async function fetchRespondStaffMessages(
  reportDate: string,
  apiToken: string,
  analyticsToken: string,
) {
  if (!apiToken) throw new Error('respond.io reporting is not configured.')
  const userPayload = await respondIoGet<{ items?: RespondIoUser[] }>('space/user', apiToken, {
    limit: '100',
  })
  const usersById = new Map(
    (userPayload.items ?? []).map((user) => [
      user.id,
      `${user.firstName ?? ''} ${user.lastName ?? ''}`.trim(),
    ]),
  )
  if (!analyticsToken) {
    if (process.env.RENDER) {
      throw new Error(
        'respond.io message reporting needs RESPOND_IO_ANALYTICS_ACCESS_TOKEN in Render.',
      )
    }
    return runRespondIoSessionMessageReport(reportDate, usersById)
  }
  try {
    const performance = await respondIoAnalyticsPost<RespondIoUserPerformanceResponse>(
      'user/performance',
      {
        date: getNewYorkDateRange(reportDate),
        pagination: {
          page: 1,
          itemsPerPage: 100,
          sortBy: ['closedCount'],
          sortDesc: [true],
        },
      },
      analyticsToken,
    )
    const messages = new Map<string, number>()
    for (const row of performance.data?.data ?? []) {
      const name = usersById.get(row.userId)
      if (name) messages.set(name.toLowerCase(), row.outgoingMessageCount ?? 0)
    }
    return messages
  } catch (error) {
    // A saved browser session is only available to local/desktop runs. On Render,
    // preserve a concise analytics error instead of invoking Playwright and
    // leaking its child-process command and stack trace into the report UI.
    if (process.env.RENDER) {
      throw new Error(
        `respond.io analytics request failed: ${
          error instanceof Error ? error.message : 'Unknown analytics error.'
        }`,
        { cause: error },
      )
    }
    return runRespondIoSessionMessageReport(reportDate, usersById)
  }
}

async function runRespondIoSessionMessageReport(
  reportDate: string,
  usersById: Map<number, string>,
) {
  const reportNames = new Set(
    STAFF_PERFORMANCE_REPORT.flatMap(({ respondAliases }) =>
      respondAliases.map((alias) => alias.toLowerCase()),
    ),
  )
  const reportUsers = [...usersById].filter(([, name]) => reportNames.has(name.toLowerCase()))
  let stdout: string | Buffer
  try {
    const result = await execNodeScript(
      [
        'respond-message-report.mjs',
        `--date=${reportDate}`,
        `--user-ids=${JSON.stringify(reportUsers.map(([id]) => id))}`,
      ],
      { cwd: getAppRoot(), timeout: 120_000, maxBuffer: 1024 * 1024 },
    )
    stdout = result.stdout
  } catch (error) {
    const message =
      error && typeof error === 'object' && 'stderr' in error
        ? parseRespondReportError(String(error.stderr))
        : 'Unable to run saved-session respond.io message report.'
    throw new Error(message, { cause: error })
  }
  const payload = JSON.parse(String(stdout)) as { counts?: Record<string, number> }
  return new Map(
    reportUsers.map(([id, name]) => [name.toLowerCase(), payload.counts?.[String(id)] ?? 0]),
  )
}

function getNodeScriptEnv() {
  return process.versions.electron
    ? { ...process.env, ELECTRON_RUN_AS_NODE: '1' }
    : process.env
}

function getAppRoot() {
  return process.env.DHARMA_APP_ROOT || process.cwd()
}

function resolveScriptArg(scriptName: string) {
  return resolve(getAppRoot(), 'scripts', scriptName)
}

function spawnNodeScript(
  args: string[],
  options: Parameters<typeof spawn>[2],
) {
  const [scriptName, ...scriptArgs] = args

  return spawn(process.execPath, [resolveScriptArg(scriptName), ...scriptArgs], {
    ...options,
    env: getNodeScriptEnv(),
  })
}

function execNodeScript(
  args: string[],
  options: Parameters<typeof execFile>[2],
) {
  const [scriptName, ...scriptArgs] = args

  return execFileAsync(process.execPath, [resolveScriptArg(scriptName), ...scriptArgs], {
    ...options,
    env: getNodeScriptEnv(),
  })
}

function parseRespondReportError(stderr: string) {
  try {
    const payload = JSON.parse(stderr)
    return payload.message ?? stderr
  } catch {
    return stderr || 'Unable to run saved-session respond.io report.'
  }
}

function respondIoSampleApi(token: string): Plugin {
  return {
    name: 'respond-io-sample-api',
    configureServer(server) {
      server.middlewares.use('/api/respondio-contact-sample', async (_request, response) => {
        try {
          if (!token) {
            sendJson(response, 500, {
              message: 'Missing RESPOND_IO_ACCESS_TOKEN in .env.local.',
            })
            return
          }

          const payload = await respondIoPost<RespondIoListResponse>(
            'contact/list',
            {
              search: '',
              timezone: 'UTC',
              filter: { $and: [] },
            },
            token,
            { limit: '1' },
          )
          const contacts = payload.items ?? []
          const firstContact = contacts[0]

          sendJson(response, 200, {
            fetchedAt: new Date().toISOString(),
            endpoint: 'POST /v2/contact/list?limit=1',
            returnedItems: contacts.length,
            hasPagination: Boolean(payload.pagination),
            firstContactId: typeof firstContact?.id === 'number' ? firstContact.id : null,
            firstContactFields: firstContact ? Object.keys(firstContact) : [],
          })
        } catch (error) {
          sendJson(response, 500, {
            message: error instanceof Error ? error.message : 'Unable to fetch respond.io data.',
          })
        }
      })
    },
  }
}

async function graphGet<T>(path: string, params: Record<string, string>) {
  const url = new URL(`https://graph.facebook.com/${GRAPH_VERSION}/${path}`)
  Object.entries(params).forEach(([key, value]) => url.searchParams.set(key, value))

  const response = await fetch(url)
  const payload = (await response.json()) as { error?: { message?: string } }

  if (!response.ok) {
    throw new Error(payload?.error?.message ?? `Facebook API failed with ${response.status}.`)
  }

  return payload as T
}

async function fetchAircallCalls({
  apiId,
  apiToken,
  from,
  to,
  phoneNumber,
  direction = 'inbound',
  userId,
  includeTransferredCalls = false,
  onPage,
}: {
  apiId: string
  apiToken: string
  from: number
  to: number
  phoneNumber: string
  direction?: 'inbound' | 'outbound' | null
  userId?: number
  includeTransferredCalls?: boolean
  onPage?: (calls: AircallCall[]) => Promise<void>
}) {
  // Call Search omits calls transferred between Aircall users. The general
  // Calls endpoint includes those records and exposes transferred_by/to.
  const url = new URL(`https://api.aircall.io/v1/${includeTransferredCalls ? 'calls' : 'calls/search'}`)
  url.searchParams.set('from', String(from))
  url.searchParams.set('to', String(to))
  url.searchParams.set('per_page', '100')
  url.searchParams.set('fetch_call_timeline', 'true')

  if (direction && !includeTransferredCalls) {
    url.searchParams.set('direction', direction)
  }

  if (phoneNumber && !includeTransferredCalls) {
    url.searchParams.set('phone_number', phoneNumber)
  }

  if (userId && !includeTransferredCalls) {
    url.searchParams.set('user_id', String(userId))
  }

  const calls: AircallCall[] = []
  let nextUrl: string | null = url.toString()

  const visited = new Set<string>()
  while (nextUrl) {
    if (visited.has(nextUrl)) throw new Error('Aircall API pagination repeated a page.')
    visited.add(nextUrl)
    const requestUrl: string = nextUrl
    const payload: AircallCallsResponse = await aircallGet(requestUrl, apiId, apiToken)
    if (!Array.isArray(payload.calls)) throw new Error('Aircall returned an invalid calls page.')
    await onPage?.(payload.calls)
    calls.push(...payload.calls)
    nextUrl = payload.meta?.next_page_link ?? null
  }

  // Apply these filters locally too because the general Calls endpoint does
  // not support every Call Search filter consistently.
  return [...new Map(calls.map((call) => [call.id, call])).values()].filter((call) =>
    (!direction || call.direction === direction) &&
    (!phoneNumber || call.raw_digits.replace(/\D/g, '') === phoneNumber.replace(/\D/g, '')) &&
    (!userId || call.user?.id === userId),
  )
}

async function fetchAircallUsers(apiId: string, apiToken: string) {
  const users: AircallUser[] = []
  let nextUrl: string | null = 'https://api.aircall.io/v1/users?per_page=100'

  while (nextUrl) {
    const payload: { users?: AircallUser[]; meta?: { next_page_link?: string | null } } =
      await aircallGet(nextUrl, apiId, apiToken)
    users.push(...(payload.users ?? []))
    nextUrl = payload.meta?.next_page_link ?? null
  }

  return users
}

async function fetchAircallCallDetail(callId: number, apiId: string, apiToken: string) {
  const url = new URL(`https://api.aircall.io/v1/calls/${callId}`)
  url.searchParams.set('fetch_contact', 'true')
  url.searchParams.set('fetch_short_urls', 'true')
  url.searchParams.set('fetch_call_timeline', 'true')
  const payload = await aircallGet<{ call?: AircallCall }>(url.toString(), apiId, apiToken)

  return payload.call ?? null
}

async function fetchHubSpotMissedCallTasks(reportDate: string, token: string) {
  const { from, to } = getNewYorkUnixDayRange(reportDate)
  const tasks: HubSpotTask[] = []
  let after: string | undefined

  do {
    const response = await hubSpotPost<HubSpotTaskSearchResponse>(
      '/crm/v3/objects/tasks/search',
      {
        filterGroups: [
          {
            filters: [
              { propertyName: 'hs_createdate', operator: 'GTE', value: new Date(from * 1000).toISOString() },
              { propertyName: 'hs_createdate', operator: 'LTE', value: new Date(to * 1000).toISOString() },
            ],
          },
        ],
        properties: [
          'hs_createdate',
          'hs_task_contact_phone',
          'hs_task_status',
          'hs_task_subject',
          'hubspot_owner_id',
        ],
        limit: 200,
        ...(after ? { after } : {}),
      },
      token,
    )
    tasks.push(...(response.results ?? []))
    after = response.paging?.next?.after
  } while (after)

  return tasks.filter(
    (task) => task.properties.hs_task_subject?.trim().toLowerCase() === 'missed calls',
  )
}

async function fetchHubSpotStaffBookings(reportDate: string, token: string) {
  if (!token) throw new Error('HubSpot reporting is not configured.')
  const { from, to } = getNewYorkUnixDayRange(reportDate)
  const bookings = new Map<string, number>()
  const meetingIds: string[] = []
  let after: string | undefined

  do {
    const response = await hubSpotPost<{
      results?: Array<{ id: string }>
      paging?: { next?: { after?: string } }
    }>(
      '/crm/v3/objects/meetings/search',
      {
        filterGroups: [
          {
            filters: [
              {
                propertyName: 'hs_createdate',
                operator: 'GTE',
                value: String(from * 1000),
              },
              {
                propertyName: 'hs_createdate',
                operator: 'LTE',
                value: String(to * 1000),
              },
            ],
          },
        ],
        properties: ['hs_createdate'],
        limit: 200,
        ...(after ? { after } : {}),
      },
      token,
    )
    meetingIds.push(...(response.results ?? []).map((meeting) => meeting.id))
    after = response.paging?.next?.after
  } while (after)

  const meetingToContact = new Map<string, string>()
  for (let index = 0; index < meetingIds.length; index += 100) {
    const ids = meetingIds.slice(index, index + 100)
    const associations = await hubSpotPost<{
      results?: Array<{
        from: { id: string }
        to: Array<{ toObjectId: number }>
      }>
    }>('/crm/v4/associations/meetings/contacts/batch/read', {
      inputs: ids.map((id) => ({ id })),
    }, token)

    for (const association of associations.results ?? []) {
      const contactId = association.to[0]?.toObjectId
      if (contactId) meetingToContact.set(String(association.from.id), String(contactId))
    }
  }

  const contactIds = [...new Set(meetingToContact.values())]
  const contacts = new Map<string, { agent?: string | null; channel?: string | null }>()
  for (let index = 0; index < contactIds.length; index += 100) {
    const ids = contactIds.slice(index, index + 100)
    const batch = await hubSpotPost<{
      results?: Array<{
        id: string
        properties: {
          agent_lead_management?: string | null
          chanel?: string | null
        }
      }>
    }>('/crm/v3/objects/contacts/batch/read', {
      properties: ['agent_lead_management', 'chanel'],
      inputs: ids.map((id) => ({ id })),
    }, token)

    for (const contact of batch.results ?? []) {
      contacts.set(String(contact.id), {
        agent: contact.properties.agent_lead_management,
        channel: contact.properties.chanel,
      })
    }
  }

  for (const meetingId of meetingIds) {
    const contactId = meetingToContact.get(meetingId)
    const contact = contactId ? contacts.get(contactId) : undefined
    const staffName = contact?.agent?.trim().toLowerCase()
    const channel = contact?.channel?.trim().toLowerCase()
    if (!staffName || (channel !== 'call' && channel !== 'message')) continue
    const key = `${staffName}|${channel}`
    bookings.set(key, (bookings.get(key) ?? 0) + 1)
  }

  return bookings
}

async function fetchHubSpotBotBookings(reportDate: string, token: string) {
  if (!token) throw new Error('HubSpot reporting is not configured.')
  const { from, to } = getNewYorkUnixDayRange(reportDate)
  let totalBookings = 0
  let after: string | undefined

  do {
    const response = await hubSpotPost<HubSpotSearchResponse<HubSpotDeal>>(
      '/crm/v3/objects/deals/search',
      {
        filterGroups: [
          {
            filters: [
              {
                propertyName: 'hs_createdate',
                operator: 'GTE',
                value: String(from * 1000),
              },
              {
                propertyName: 'hs_createdate',
                operator: 'LTE',
                value: String(to * 1000),
              },
              {
                propertyName: 'created_by_ai_bot',
                operator: 'EQ',
                value: 'true',
              },
            ],
          },
        ],
        properties: ['hs_createdate'],
        limit: 200,
        ...(after ? { after } : {}),
      },
      token,
    )
    totalBookings += (response.results ?? []).length
    after = response.paging?.next?.after
  } while (after)

  return totalBookings
}

let hubSpotOwnerCache: { token: string; expiresAt: number; owners: HubSpotOwner[] } | null = null
let hubSpotRequestQueue = Promise.resolve()
let lastHubSpotRequestAt = 0

async function paceHubSpotRequest() {
  const previous = hubSpotRequestQueue
  let release = () => {}
  hubSpotRequestQueue = new Promise<void>((resolve) => { release = resolve })
  await previous
  const wait = Math.max(0, 250 - (Date.now() - lastHubSpotRequestAt))
  if (wait) await new Promise((resolve) => setTimeout(resolve, wait))
  lastHubSpotRequestAt = Date.now()
  release()
}

async function fetchHubSpotOwners(token: string) {
  if (hubSpotOwnerCache?.token === token && hubSpotOwnerCache.expiresAt > Date.now()) return hubSpotOwnerCache.owners
  const ownersById = new Map<string, HubSpotOwner>()

  // Deals retain their original owner ID after that owner is deactivated.
  // Load archived owners as well so historical sales remain attributable.
  for (const archived of ['false', 'true']) {
    let after = ''
    do {
      const url = new URL('https://api.hubapi.com/crm/v3/owners')
      url.searchParams.set('limit', '100')
      url.searchParams.set('archived', archived)
      if (after) url.searchParams.set('after', after)
      const payload = await hubSpotGet<{
        results?: HubSpotOwner[]
        paging?: { next?: { after?: string } }
      }>(url.toString(), token)
      for (const owner of payload.results ?? []) ownersById.set(String(owner.id), owner)
      after = payload.paging?.next?.after ?? ''
    } while (after)
  }

  const owners = [...ownersById.values()]
  hubSpotOwnerCache = { token, owners, expiresAt: Date.now() + 5 * 60_000 }
  return owners
}

async function hubSpotGet<T>(url: string, token: string): Promise<T> {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    await paceHubSpotRequest()
    const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } })
    const payload = (await response.json().catch(() => ({}))) as T & { message?: string }
    if (response.ok) return payload
    if (response.status !== 429 || attempt === 3) throw new Error(payload.message ?? `HubSpot API failed with ${response.status}.`)
    const retryAfter = Number(response.headers.get('retry-after'))
    await new Promise((resolve) => setTimeout(resolve, Number.isFinite(retryAfter) ? retryAfter * 1000 : 1000 * (attempt + 1)))
  }
  throw new Error('HubSpot API request could not be completed.')
}

async function hubSpotPost<T>(path: string, body: unknown, token: string): Promise<T> {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    await paceHubSpotRequest()
    const response = await fetch(`https://api.hubapi.com${path}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const payload = (await response.json().catch(() => ({}))) as T & { message?: string }
    if (response.ok) return payload
    if (response.status !== 429 || attempt === 3) throw new Error(payload.message ?? `HubSpot API failed with ${response.status}.`)
    const retryAfter = Number(response.headers.get('retry-after'))
    await new Promise((resolve) => setTimeout(resolve, Number.isFinite(retryAfter) ? retryAfter * 1000 : 1000 * (attempt + 1)))
  }
  throw new Error('HubSpot API request could not be completed.')
}

async function searchAllHubSpotObjects<T>(
  objectType: string,
  query: Record<string, unknown>,
  token: string,
) {
  const results: T[] = []
  let after: string | undefined
  do {
    const payload = await hubSpotPost<HubSpotSearchResponse<T>>(
      `/crm/v3/objects/${objectType}/search`,
      { ...query, limit: 100, ...(after ? { after } : {}) },
      token,
    )
    results.push(...(payload.results ?? []))
    after = payload.paging?.next?.after
  } while (after)
  return results
}

function finiteNumber(value: string | null | undefined, fallback = 0) {
  if (value === null || value === undefined || value.trim() === '') return fallback
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : fallback
}

function roundMoney(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100
}

function normalizeFinanceProduct(product: string) {
  const name = product.toLowerCase()
  // Subscription products often also contain a medication name. Classify the
  // commercial product type first so they do not inflate medication quantity.
  if (name.includes('subscription') || name.includes('membership')) {
    return { category: 'Subscription', product }
  }
  if (name.includes('lipo mino')) return { category: 'Medication/Treatment', product: 'Lipo Mino' }
  if (name.includes('metformin')) return { category: 'Medication/Treatment', product: 'Metformin' }
  if (name.includes('nad+')) return { category: 'Medication/Treatment', product: 'NAD+' }
  if (name.includes('nutrition consultation')) return { category: 'Medication/Treatment', product: 'Nutritional Consultation' }
  if (name.includes('semaglutide')) return { category: 'Medication/Treatment', product: 'Semaglutide' }
  if (name.includes('tirzepatide')) return { category: 'Medication/Treatment', product: 'Tirzepatide' }

  // Finance's approved medication list is intentionally closed. Everything
  // not matched above belongs in Supplements, including newly-created names.
  return { category: 'Supplements', product }
}

function normalizePhoneNumber(value?: string | null) {
  return value?.replace(/\D/g, '') ?? ''
}

function phoneNumbersMatch(left: string, right: string) {
  if (!left || !right) return false

  const comparisonLength = Math.min(10, left.length, right.length)
  return comparisonLength >= 7 && left.slice(-comparisonLength) === right.slice(-comparisonLength)
}

function namesMatch(left: string, right: string) {
  return left.trim().toLowerCase() === right.trim().toLowerCase()
}

function isOutsideBusinessHoursTask(task: HubSpotTask) {
  const createdAt = task.properties.hs_createdate
  if (!createdAt) return false

  const newYorkParts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    weekday: 'short',
    hour: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(createdAt))
  const weekday = newYorkParts.find((part) => part.type === 'weekday')?.value
  const hour = Number(newYorkParts.find((part) => part.type === 'hour')?.value)

  return weekday === 'Sat' || hour >= BUSINESS_HOURS_END
}

function isAtOrAfterBusinessHoursEnd(task: HubSpotTask) {
  const createdAt = task.properties.hs_createdate
  if (!createdAt) return false

  const hour = Number(
    new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/New_York',
      hour: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(new Date(createdAt))
      .find((part) => part.type === 'hour')?.value,
  )

  return hour >= BUSINESS_HOURS_END
}

function shiftIsoDate(value: string, days: number) {
  const date = new Date(`${value}T12:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

function isAgentBusyDuringCall(
  agentName: string,
  missedCallId: number,
  missedCallStartedAt: string,
  missedCallEndedAt: string,
  calls: AircallCall[],
) {
  const missedCallStart = Date.parse(missedCallStartedAt) / 1000
  const missedCallEnd = Date.parse(missedCallEndedAt) / 1000

  return calls.some((call) => {
    if (call.id === missedCallId || !call.user?.name || !namesMatch(call.user.name, agentName)) {
      return false
    }

    // Aircall assigns the user field to the agent making or answering a call.
    // Any overlap means that agent was occupied during this missed call.
    return call.started_at < missedCallEnd && call.ended_at > missedCallStart
  })
}

function getCallAssignee(
  call: AircallCall,
  source: AircallAssignee['source'],
): AircallAssignee | null {
  const user = call.assigned_to ?? call.transferred_to ?? call.user ?? null

  if (!user?.name) {
    return null
  }

  return {
    name: user.name,
    email: user.email ?? null,
    source,
  }
}

function getVerifiedMissedByName(callId: number) {
  // Aircall's public call timeline omits agent ring attempts. Keep dashboard-verified
  // attempts here as a fallback when route timing is unavailable in the API response.
  const verifiedMissedBy: Record<number, string> = {
    3957724828: 'William Carcamo',
  }

  return verifiedMissedBy[callId] ?? null
}

let aircallRequestGate = Promise.resolve()
let lastAircallRequestAt = 0
async function paceAircallRequest() {
  const slot = aircallRequestGate.then(async () => {
    await new Promise((resolve) => setTimeout(resolve, Math.max(0, 1100 - (Date.now() - lastAircallRequestAt))))
    lastAircallRequestAt = Date.now()
  })
  aircallRequestGate = slot.catch(() => {})
  await slot
}

async function aircallGet<T>(url: string, apiId: string, apiToken: string): Promise<T> {
  const target = new URL(url)
  if (target.protocol !== 'https:' || target.hostname !== 'api.aircall.io') throw new Error('Invalid Aircall pagination URL.')
  for (let attempt = 0; attempt < 3; attempt += 1) {
    let response: Response
    try {
      await paceAircallRequest()
      response = await fetch(url, {
        signal: AbortSignal.timeout(20000),
        headers: { Authorization: `Basic ${Buffer.from(`${apiId}:${apiToken}`).toString('base64')}` },
      })
    } catch (error) {
      if (attempt === 2) throw error
      await new Promise((resolve) => setTimeout(resolve, 1000 * (attempt + 1)))
      continue
    }
    if ((response.status === 429 || response.status >= 500) && attempt < 2) {
      const seconds = Number(response.headers.get('Retry-After'))
      await new Promise((resolve) => setTimeout(resolve, response.status === 429 ? Math.min(60, Math.max(1, seconds || 5)) * 1000 : 1000 * (attempt + 1)))
      continue
    }
    const payload = (await response.json().catch(() => ({}))) as AircallCallsResponse
    if (!response.ok) throw new Error(payload.message ?? `Aircall API failed with ${response.status}.`)
    return payload as T
  }
  throw new Error('Aircall API retries exhausted.')
}

function getSupabaseRestUrl(supabaseUrl: string, path: string) {
  const baseUrl = supabaseUrl.endsWith('/') ? supabaseUrl : `${supabaseUrl}/`
  const restUrl = baseUrl.includes('/rest/v1/') ? baseUrl : `${baseUrl}rest/v1/`
  return new URL(path, restUrl).toString()
}

async function supabaseRest(
  supabaseUrl: string,
  serviceRoleKey: string,
  path: string,
  init: RequestInit = {},
) {
  const response = await fetch(getSupabaseRestUrl(supabaseUrl, path), {
    ...init,
    headers: {
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`,
      'Content-Type': 'application/json',
      ...init.headers,
    },
  })

  if (!response.ok) {
    const payload = (await response.json().catch(() => ({}))) as { message?: string }
    throw new Error(payload.message ?? `Supabase failed with ${response.status}.`)
  }

  return response
}

type DailyAgentRosterEntry = {
  name: string
  aliases: string[]
  hubspotOwnerId?: string
}

async function fetchDailyAgentRoster(
  team: 'sales' | 'cs',
  supabaseUrl: string,
  serviceRoleKey: string,
): Promise<DailyAgentRosterEntry[]> {
  const fallback = team === 'sales'
    ? DAILY_SALES_AGENTS.filter((agent) => agent.name === 'Alejandra Oyala')
    : DAILY_CS_AGENTS
  if (!supabaseUrl || !serviceRoleKey) return fallback.map((agent) => ({ ...agent }))
  try {
    const response = await supabaseRest(
      supabaseUrl,
      serviceRoleKey,
      `daily_report_agents?team=eq.${team}&active=eq.true&select=display_name,aliases,hubspot_owner_id&order=sort_order.asc,display_name.asc`,
    )
    const rows = (await response.json()) as Array<{
      display_name: string
      aliases: unknown
      hubspot_owner_id?: string | null
    }>
    if (!rows.length) return []
    return rows.filter((row) => !['natasha lopez', 'erika vargas', 'maria claudia', 'laura camila'].includes(row.display_name.trim().toLowerCase())).map((row) => ({
      name: row.display_name,
      aliases: [...new Set([
        row.display_name,
        ...(Array.isArray(row.aliases) && row.aliases.every((alias) => typeof alias === 'string') ? row.aliases : []),
        ...fallback.filter((agent) => agent.aliases.some((alias) => namesMatch(alias, row.display_name)))
          .flatMap((agent) => agent.aliases),
      ])],
      ...(row.hubspot_owner_id ? { hubspotOwnerId: row.hubspot_owner_id } : {}),
    }))
  } catch (error) {
    throw new Error(`Unable to load the report team roster: ${error instanceof Error ? error.message : 'database request failed'}`, { cause: error })
  }
}

async function fetchLastRungAgents(
  callIds: number[],
  supabaseUrl: string,
  serviceRoleKey: string,
) {
  const result = new Map<number, string>()
  if (!callIds.length || !supabaseUrl || !serviceRoleKey) return result

  const params = new URLSearchParams({
    select: 'call_id,agent_name,event_timestamp',
    event_type: 'eq.call.ringing_on_agent',
    call_id: `in.(${callIds.join(',')})`,
    order: 'event_timestamp.desc',
  })
  const response = await supabaseRest(
    supabaseUrl,
    serviceRoleKey,
    `aircall_call_events?${params.toString()}`,
  )
  const rows = (await response.json()) as StoredAircallRingEvent[]
  rows.forEach((row) => {
    if (row.agent_name && !result.has(row.call_id)) result.set(row.call_id, row.agent_name)
  })
  return result
}

async function readJsonRequest<T>(request: IncomingMessage, maxBytes = 1_000_000): Promise<T> {
  const chunks: Buffer[] = []
  let size = 0

  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    size += buffer.length
    if (size > maxBytes) throw new Error('Request payload is too large.')
    chunks.push(buffer)
  }

  return JSON.parse(Buffer.concat(chunks).toString('utf8')) as T
}

function isUserDidNotAnswerCall(call: AircallCall) {
  return (
    call.direction === 'inbound' &&
    call.answered_at === null &&
    call.duration > 0 &&
    call.missed_call_reason === 'agents_did_not_answer'
  )
}

async function respondIoPost<T>(
  path: string,
  body: unknown,
  token: string,
  params: Record<string, string> = {},
) {
  const url = new URL(`https://api.respond.io/v2/${path}`)
  Object.entries(params).forEach(([key, value]) => url.searchParams.set(key, value))

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  })
  const payload = (await response.json()) as RespondIoListResponse

  if (!response.ok) {
    throw new Error(payload?.message ?? `respond.io API failed with ${response.status}.`)
  }

  return payload as T
}

async function respondIoGet<T>(path: string, token: string, params: Record<string, string> = {}) {
  const url = new URL(`https://api.respond.io/v2/${path}`)
  Object.entries(params).forEach(([key, value]) => url.searchParams.set(key, value))

  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  })
  const payload = (await response.json()) as RespondIoChannelResponse

  if (!response.ok) {
    throw new Error(payload?.message ?? `respond.io API failed with ${response.status}.`)
  }

  return payload as T
}

async function respondIoAnalyticsPost<T>(path: string, body: unknown, token: string) {
  const response = await fetch(`https://app.respond.io/analytics/${path}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      orgid: RESPOND_IO_ORGANIZATION_ID,
      botid: RESPOND_IO_SPACE_ID,
      timezone: 'America/New_York',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  })
  const payload = (await response.json().catch(() => ({}))) as { message?: string }

  if (!response.ok) {
    throw new Error(payload?.message ?? `respond.io analytics failed with ${response.status}.`)
  }

  return payload as T
}

async function fetchRespondReportGroup({
  token,
  reportDate,
  adPlatform,
  includedChannelIds,
}: {
  token: string
  reportDate: string
  adPlatform: string
  includedChannelIds?: number[]
}) {
  const baseFilters = {
    date: getNewYorkDateRange(reportDate),
    adPlatform: [adPlatform],
    ...(includedChannelIds?.length
      ? { conversationOpenedChannels: includedChannelIds }
      : {}),
  }
  const overview = await respondIoAnalyticsPost<RespondIoAnalyticsResponse>(
    'conversation',
    baseFilters,
    token,
  )
  const openedByContactType = await respondIoAnalyticsPost<RespondIoAnalyticsResponse>(
    'conversation/open-group',
    { ...baseFilters, groupBy: 'contactType' },
    token,
  )

  return {
    totalCount: overview.opened?.count ?? 0,
    newCount: readCountByPossibleKeys(openedByContactType, ['new', 'New Contact', 'new_contact']),
  }
}

function getIncludedMetaChannelIds(channels: RespondIoChannel[], excludedChannelId?: number) {
  return channels
    .map((channel) => channel.id)
    .filter((channelId) => channelId !== excludedChannelId)
}

function readCountByPossibleKeys(payload: RespondIoAnalyticsResponse, keys: string[]) {
  for (const key of keys) {
    const count = readCountAtKey(payload, key)

    if (count !== null) {
      return count
    }
  }

  const values = Array.isArray(payload.values) ? payload.values : Array.isArray(payload) ? payload : []

  for (const row of values) {
    if (!row || typeof row !== 'object') {
      continue
    }

    const item = row as Record<string, unknown>
    const label = String(
      item.key ?? item.label ?? item.name ?? item.type ?? item.contactType ?? '',
    ).toLowerCase()

    if (keys.some((key) => label === key.toLowerCase())) {
      const count = item.count ?? item.value ?? item.total
      return typeof count === 'number' ? count : 0
    }
  }

  return 0
}

function readCountAtKey(payload: RespondIoAnalyticsResponse, key: string) {
  const value = payload[key] ?? payload.values?.[key]

  if (typeof value === 'number') {
    return value
  }

  if (typeof value === 'object' && value) {
    const count = (value as { count?: unknown; value?: unknown; total?: unknown }).count ??
      (value as { count?: unknown; value?: unknown; total?: unknown }).value ??
      (value as { count?: unknown; value?: unknown; total?: unknown }).total

    return typeof count === 'number' ? count : 0
  }

  return null
}

function getNewYorkDateRange(reportDate: string) {
  return {
    from: `${reportDate} 00:00:00`,
    to: `${reportDate} 23:59:59`,
  }
}

function getYesterdayInNewYork() {
  const newYorkDate = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
  const noonUtc = new Date(`${newYorkDate}T12:00:00Z`)
  noonUtc.setUTCDate(noonUtc.getUTCDate() - 1)

  return noonUtc.toISOString().slice(0, 10)
}

function getTodayInNewYork() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

function getNewYorkUnixDayRange(reportDate: string) {
  const start = zonedTimeToUtc(reportDate, 0, 0, 0, 'America/New_York')
  const end = zonedTimeToUtc(reportDate, 23, 59, 59, 'America/New_York')

  return {
    from: Math.floor(start.getTime() / 1000),
    to: Math.floor(end.getTime() / 1000),
  }
}

function zonedTimeToUtc(
  date: string,
  hour: number,
  minute: number,
  second: number,
  timeZone: string,
) {
  const [year, month, day] = date.split('-').map(Number)
  const utcGuess = new Date(Date.UTC(year, month - 1, day, hour, minute, second))
  const offset = getTimeZoneOffset(utcGuess, timeZone)
  const firstPass = new Date(utcGuess.getTime() - offset)
  const correctedOffset = getTimeZoneOffset(firstPass, timeZone)

  return new Date(utcGuess.getTime() - correctedOffset)
}

function getTimeZoneOffset(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date)
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]))
  const zonedAsUtc = Date.UTC(
    Number(values.year),
    Number(values.month) - 1,
    Number(values.day),
    Number(values.hour),
    Number(values.minute),
    Number(values.second),
  )

  return zonedAsUtc - date.getTime()
}

function formatAircallDateTime(timestamp: number) {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    year: '2-digit',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(timestamp * 1000))
}

function centsToDollars(value?: string) {
  return value ? Number(value) / 100 : null
}

function decimalStringToNumber(value?: string) {
  return value ? Number(value) : null
}

function isSmgCampaign(campaignName: string) {
  const normalizedName = normalizeCampaignName(campaignName)
  return /^\{en\}\s*smg campaign\b/.test(normalizedName) || SMG_CAMPAIGN_PATTERNS.some((pattern) =>
    normalizedName.includes(normalizeCampaignName(pattern)),
  )
}

function isJobCampaign(campaignName: string) {
  return /\bjob\b/i.test(campaignName)
}

function normalizeCampaignName(campaignName: string) {
  return campaignName.trim().toLowerCase().replace(/\s+/g, ' ')
}

function integerStringToNumber(value?: string) {
  return value ? Number.parseInt(value, 10) : null
}

function getMessagingConversationResults(insight?: GraphInsight) {
  const messagingActionTypes = [
    'onsite_conversion.messaging_conversation_started_7d',
    'onsite_conversion.messaging_conversation_started',
  ]
  const action = messagingActionTypes
    .map((actionType) =>
      (insight?.actions ?? []).find((currentAction) => currentAction.action_type === actionType),
    )
    .find(Boolean)

  return integerStringToNumber(action?.value) ?? null
}

function sendJson(response: ServerResponse, status: number, data: unknown) {
  response.statusCode = status
  response.setHeader('Content-Type', 'application/json')
  response.setHeader('Access-Control-Allow-Origin', '*')
  response.setHeader('Access-Control-Allow-Headers', 'Content-Type')
  response.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS')
  response.end(JSON.stringify(data))
}

function appointmentPhone(value: unknown) {
  const digits = String(value ?? '').replace(/\D/g, '')
  return digits.length > 10 ? digits.slice(-10) : digits
}

async function fetchManualHubSpotAppointments(token: string, fromDate?: string, toDate?: string, dateField?: string, fromTime?: string, toTime?: string) {
  if (!token) throw new Error('HubSpot reporting is not configured.')
  const fallback = new Date().toISOString().slice(0, 10)
  const start = /^\d{4}-\d{2}-\d{2}$/.test(fromDate ?? '') ? fromDate! : fallback
  const end = /^\d{4}-\d{2}-\d{2}$/.test(toDate ?? '') ? toDate! : start
  const startTime = /^\d{2}:\d{2}$/.test(fromTime ?? '') ? fromTime! : '00:00'
  const endTime = /^\d{2}:\d{2}$/.test(toTime ?? '') ? toTime! : '23:59'
  const [startHour, startMinute] = startTime.split(':').map(Number)
  const [endHour, endMinute] = endTime.split(':').map(Number)
  const overnight = start === end && endTime < startTime
  const throughDate = overnight ? shiftIsoDate(end, 1) : end
  const from = zonedTimeToUtc(start, startHour, startMinute, 0, 'America/New_York').getTime()
  const to = zonedTimeToUtc(throughDate, endHour, endMinute, 0, 'America/New_York').getTime() + 60_000
  const dateProperty = dateField === 'meeting' ? 'hs_meeting_start_time' : 'hs_createdate'
  const meetings = await searchAllHubSpotObjects<{
    id: string
    properties: Record<string, string | null | undefined>
  }>('meetings', {
    filterGroups: [{ filters: [
      { propertyName: dateProperty, operator: 'GTE', value: String(from) },
      { propertyName: dateProperty, operator: 'LT', value: String(to) },
    ] }],
    properties: ['hs_createdate', 'hs_meeting_start_time', 'hs_meeting_title', 'hs_meeting_body', 'hs_internal_meeting_notes', 'hs_meeting_outcome', 'hubspot_owner_id'],
  }, token)
  const ownerNames = new Map((await fetchHubSpotOwners(token)).map((owner) => [String(owner.id), `${owner.firstName ?? ''} ${owner.lastName ?? ''}`.trim()]))
  const teamAppointments = meetings.flatMap((meeting) => {
    const assignee = ownerNames.get(String(meeting.properties.hubspot_owner_id)) ?? ''
    const teamGroups = [
      { team: 'sales', agents: DAILY_SALES_AGENTS },
      { team: 'nutritionist', agents: APPOINTMENT_NUTRITIONISTS },
      { team: 'cs', agents: DAILY_CS_AGENTS },
    ] as const
    const assignedGroup = teamGroups.find((group) => group.agents.some((agent) => agent.aliases.some((alias) => namesMatch(assignee, alias))))
    const assignedAgent = assignedGroup?.agents.find((agent) => agent.aliases.some((alias) => namesMatch(assignee, alias)))
    const meetingAt = meeting.properties.hs_meeting_start_time || meeting.properties.hs_createdate
    return assignedGroup && assignedAgent && meetingAt ? [{ team: assignedGroup.team, agent: assignedAgent.name, meeting_start_at: meetingAt }] : []
  })
  const teamCounts = {
    nutritionist: teamAppointments.filter((appointment) => appointment.team === 'nutritionist').length,
    cs: teamAppointments.filter((appointment) => appointment.team === 'cs').length,
    sales: teamAppointments.filter((appointment) => appointment.team === 'sales').length,
  }
  const meetingBatches = Array.from({ length: Math.ceil(meetings.length / 100) }, (_, index) => meetings.slice(index * 100, (index + 1) * 100))
  const associationGroups = await Promise.all(meetingBatches.map((meetingBatch) => hubSpotPost<{
      results?: Array<{ from: { id: string }; to: Array<{ toObjectId: number }> }>
    }>('/crm/v4/associations/meetings/contacts/batch/read', {
      inputs: meetingBatch.map((meeting) => ({ id: meeting.id })),
    }, token)))
  const allAssociations = associationGroups.flatMap((group) => group.results ?? [])
  const contactIds = [...new Set(allAssociations.flatMap((item) => item.to ?? []).map((item) => String(item.toObjectId)))]
  const contactBatches = Array.from({ length: Math.ceil(contactIds.length / 100) }, (_, index) => contactIds.slice(index * 100, (index + 1) * 100))
  const contactGroups = await Promise.all(contactBatches.map((batchIds) => hubSpotPost<{
      results?: Array<{ id: string; properties: { source?: string | null } }>
    }>('/crm/v3/objects/contacts/batch/read', {
      properties: ['source'],
      inputs: batchIds.map((id) => ({ id })),
    }, token)))
  const contactSources = new Map(contactGroups.flatMap((group) => group.results ?? []).map((contact) => [String(contact.id), contact.properties.source]))
  const sourceByMeeting = new Map<string, string>()
  for (const association of allAssociations) {
    const source = (association.to ?? []).map((item) => contactSources.get(String(item.toObjectId))).find(Boolean)
    if (source) sourceByMeeting.set(String(association.from.id), source)
  }
  const manualRows = meetings.flatMap((meeting) => {
    const text = Object.values(meeting.properties).filter(Boolean).join(' ')
    const match = text.match(/([+\d][\d\s().-]{6,})@dummy\.com/i)
    const phone = match ? appointmentPhone(match[1]) : ''
    const source = sourceByMeeting.get(String(meeting.id)) || 'unknown'
    const status = String(meeting.properties.hs_meeting_outcome ?? '').toUpperCase() === 'CANCELED' ? 'Cancelled' : 'Completed'
    const bookedAt = meeting.properties.hs_createdate
    if (!phone || !bookedAt) return []
    return [{
      id: `hubspot-${meeting.id}`,
      respond_contact_id: meeting.id,
      contact_phone: phone,
      booked_at: bookedAt,
      meeting_start_at: meeting.properties.hs_meeting_start_time || bookedAt,
      source_platform: source,
      source_type: source,
      campaign_name: null,
      ad_name: null,
      meeting_name: meeting.properties.hs_meeting_title || null,
      status,
    }]
  })
  return { manualRows, teamCounts, teamAppointments }
}

function botReportsApi(hubSpotToken: string): Plugin {
  return {
    name: 'bot-reports-api',
    configureServer(server) {
      server.middlewares.use('/api/bot-reports/bookings', async (request, response) => {
        try {
          const requestUrl = new URL(request.url ?? '/', 'http://localhost')
          const [hubSpotResult, botResult] = await Promise.allSettled([
            fetchManualHubSpotAppointments(
              hubSpotToken,
              requestUrl.searchParams.get('from') ?? undefined,
              requestUrl.searchParams.get('to') ?? undefined,
              requestUrl.searchParams.get('dateField') ?? undefined,
              requestUrl.searchParams.get('fromTime') ?? undefined,
              requestUrl.searchParams.get('toTime') ?? undefined,
            ),
            fetch('https://dharma-agent-yd5l.onrender.com/api/reports/bookings').then(async (upstream) => {
              const payload = await upstream.json() as { message?: string; summary?: unknown; rows?: unknown[] }
              if (!upstream.ok) throw new Error(payload.message ?? `Bot reports API failed with ${upstream.status}`)
              return payload
            }),
          ])
          const hubSpotAppointments = hubSpotResult.status === 'fulfilled' ? hubSpotResult.value : { manualRows: [], teamCounts: { nutritionist: 0, cs: 0, sales: 0 }, teamAppointments: [] }
          const botReport = botResult.status === 'fulfilled' ? botResult.value as { summary?: unknown; rows?: unknown[] } : { summary: { total: 0, fromAds: 0, byPlatform: {} }, rows: [] }
          const report = {
            summary: botReport.summary ?? { total: 0, fromAds: 0, byPlatform: {} }, rows: botReport.rows ?? [],
            manualRows: hubSpotAppointments.manualRows,
            teamCounts: hubSpotAppointments.teamCounts,
            teamAppointments: hubSpotAppointments.teamAppointments,
            ...(hubSpotResult.status === 'rejected' ? { hubSpotWarning: hubSpotResult.reason instanceof Error ? hubSpotResult.reason.message : 'Unable to load manual appointments' } : {}),
            ...(botResult.status === 'rejected' ? { botWarning: botResult.reason instanceof Error ? botResult.reason.message : 'Unable to load bot appointments' } : {}),
          }
          response.statusCode = 200
          response.setHeader('Content-Type', 'application/json')
          response.end(JSON.stringify(report))
        } catch (error) {
          sendJson(response, 502, {
            message: error instanceof Error ? error.message : 'Unable to load manual appointments',
          })
        }
      })
    },
  }
}

// Stripe responses are heterogeneous and include expandable objects.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type StripeObject = Record<string, any>

function stripePhone(value: unknown) {
  const digits = String(value ?? '').replace(/\D/g, '')
  if (digits.length === 10) return `1${digits}`
  return digits.length >= 7 ? digits : ''
}

function canonicalClientEmail(value: string) {
  const [rawLocal = '', rawDomain = ''] = value.trim().toLowerCase().split('@')
  const domain = rawDomain === 'googlemail.com' ? 'gmail.com' : rawDomain
  let local = rawLocal.split('+')[0]
  if (domain === 'gmail.com') local = local.replaceAll('.', '')
  return local && domain ? `${local}@${domain}` : ''
}

function comparableIdentity(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '')
}

function editDistance(left: string, right: string) {
  const row = Array.from({ length: right.length + 1 }, (_, index) => index)
  for (let leftIndex = 1; leftIndex <= left.length; leftIndex += 1) {
    let diagonal = row[0]
    row[0] = leftIndex
    for (let rightIndex = 1; rightIndex <= right.length; rightIndex += 1) {
      const above = row[rightIndex]
      row[rightIndex] = Math.min(
        row[rightIndex] + 1,
        row[rightIndex - 1] + 1,
        diagonal + (left[leftIndex - 1] === right[rightIndex - 1] ? 0 : 1),
      )
      diagonal = above
    }
  }
  return row[right.length]
}

function likelySameStripeContact(
  left: { email: string; firstName: string; lastName: string },
  right: { email: string; firstName: string; lastName: string },
) {
  const leftEmail = canonicalClientEmail(left.email)
  const rightEmail = canonicalClientEmail(right.email)
  const [leftLocal, leftDomain] = leftEmail.split('@')
  const [rightLocal, rightDomain] = rightEmail.split('@')
  if (!leftLocal || !rightLocal || leftDomain !== rightDomain) return false
  const leftName = comparableIdentity(`${left.firstName}${left.lastName}`)
  const rightName = comparableIdentity(`${right.firstName}${right.lastName}`)
  if (leftName.length < 6 || rightName.length < 6) return false
  const nameDistance = editDistance(leftName, rightName)
  const namesMatch = nameDistance <= Math.max(2, Math.floor(Math.max(leftName.length, rightName.length) * 0.18))
  if (!namesMatch) return false
  const emailDistance = editDistance(leftLocal, rightLocal)
  const emailsMatch = emailDistance <= 2 || (nameDistance <= 2 && emailDistance <= 3) || leftLocal.includes(rightLocal) || rightLocal.includes(leftLocal)
  return emailsMatch
}

const activeStripeDashboardCrawls = new Map<string, Promise<{ phones: Record<string, string>; warning: string }>>()

function crawlStripeDashboardPhones(ids: string[]) {
  const key = [...ids].sort().join(',')
  const active = activeStripeDashboardCrawls.get(key)
  if (active) return active
  const crawl = runStripeDashboardPhoneCrawl(ids).finally(() => activeStripeDashboardCrawls.delete(key))
  activeStripeDashboardCrawls.set(key, crawl)
  return crawl
}

async function runStripeDashboardPhoneCrawl(ids: string[]) {
  if (!ids.length) return { phones: {} as Record<string, string>, warning: '' }
  if (process.env.RENDER) {
    return {
      phones: {} as Record<string, string>,
      warning: 'Stripe Dashboard crawling is available only in the local or desktop dashboard.',
    }
  }
  try {
    const result = await execNodeScript(
      ['stripe-phones.mjs', `--ids=${ids.join(',')}`, '--headless'],
      { cwd: getAppRoot(), timeout: 180_000, maxBuffer: 1024 * 1024 },
    )
    const payload = JSON.parse(String(result.stdout)) as { phones?: Record<string, string> }
    // A completed authenticated crawl is stronger evidence than a stale marker.
    // Restore the marker if an overlapping run removed it incorrectly.
    writeFileSync(resolve(getAppRoot(), '.auth', 'stripe-session-ready.json'), JSON.stringify({ connectedAt: new Date().toISOString(), verifiedBy: 'dashboard-crawl' }))
    return { phones: payload.phones ?? {}, warning: '' }
  } catch (error) {
    const stderr = error && typeof error === 'object' && 'stderr' in error ? String(error.stderr) : ''
    const processMessage = error instanceof Error ? error.message : ''
    try {
      const payload = JSON.parse(stderr) as { message?: string }
      const warning = payload.message || 'Stripe Dashboard phone recovery failed.'
      if (/session expired|not connected/i.test(warning)) {
        rmSync(resolve(getAppRoot(), '.auth', 'stripe-session-ready.json'), { force: true })
      }
      return { phones: {} as Record<string, string>, warning }
    } catch {
      return { phones: {} as Record<string, string>, warning: stderr.trim() || processMessage || 'Stripe Dashboard phone recovery failed.' }
    }
  }
}

const STRIPE_RECOVERY_STATUSES = new Set(['failed', 'expired', 'incomplete'])

async function stripeGet(secretKey: string, path: string, params: URLSearchParams = new URLSearchParams()) {
  const upstream = await fetch(`https://api.stripe.com/v1/${path}${params.size ? `?${params}` : ''}`, {
    headers: { Authorization: `Bearer ${secretKey}` },
  })
  const payload = await upstream.json() as StripeObject
  if (!upstream.ok) throw new Error(payload.error?.message || `Stripe request failed (${upstream.status}).`)
  return payload
}

async function listStripeObjects(secretKey: string, path: string, start: number, end: number, expands: string[] = []) {
  const objects: StripeObject[] = []
  let startingAfter = ''
  do {
    const params = new URLSearchParams({ limit: '100', 'created[gte]': String(start), 'created[lt]': String(end) })
    for (const expand of expands) params.append('expand[]', expand)
    if (startingAfter) params.set('starting_after', startingAfter)
    const payload = await stripeGet(secretKey, path, params) as { data?: StripeObject[]; has_more?: boolean }
    objects.push(...(payload.data ?? []))
    startingAfter = payload.has_more && payload.data?.length ? String(payload.data.at(-1)?.id ?? '') : ''
  } while (startingAfter)
  return objects
}

function stripeContact(payment: StripeObject) {
  const customer = payment.customer && typeof payment.customer === 'object' ? payment.customer : {}
  const charge = payment.object === 'charge' ? payment : payment.latest_charge && typeof payment.latest_charge === 'object' ? payment.latest_charge : {}
  const billing = charge.billing_details && typeof charge.billing_details === 'object' ? charge.billing_details : {}
  const failedBilling = payment.last_payment_error?.payment_method?.billing_details ?? {}
  const shipping = payment.shipping && typeof payment.shipping === 'object' ? payment.shipping : {}
  const customerShipping = customer.shipping && typeof customer.shipping === 'object' ? customer.shipping : {}
  const fullName = String(customer.name || customerShipping.name || billing.name || failedBilling.name || shipping.name || payment.metadata?.name || '').trim()
  const nameIsPhone = !/[a-z]/i.test(fullName) ? stripePhone(fullName) : ''
  const phone = stripePhone(customer.phone || customerShipping.phone || billing.phone || failedBilling.phone || shipping.phone || payment.metadata?.phone) || nameIsPhone
  const email = String(customer.email || billing.email || failedBilling.email || payment.receipt_email || '').trim().toLowerCase()
  const pieces = fullName.split(/\s+/).filter(Boolean)
  return {
    phone,
    email,
    firstName: nameIsPhone ? '' : pieces.shift() ?? '',
    lastName: nameIsPhone ? '' : pieces.join(' '),
  }
}

async function listStripePaymentIntents(secretKey: string, start: number, end: number) {
  const payments: StripeObject[] = []
  let startingAfter = ''
  do {
    const params = new URLSearchParams({ limit: '100', 'created[gte]': String(start), 'created[lt]': String(end) })
    params.append('expand[]', 'data.customer')
    params.append('expand[]', 'data.latest_charge')
    if (startingAfter) params.set('starting_after', startingAfter)
    const upstream = await fetch(`https://api.stripe.com/v1/payment_intents?${params}`, {
      headers: { Authorization: `Bearer ${secretKey}` },
    })
    const payload = await upstream.json() as { data?: StripeObject[]; has_more?: boolean; error?: { message?: string } }
    if (!upstream.ok) throw new Error(payload.error?.message || 'Stripe rejected the payment report request.')
    payments.push(...(payload.data ?? []))
    startingAfter = payload.has_more && payload.data?.length ? String(payload.data.at(-1)?.id ?? '') : ''
  } while (startingAfter)
  return payments
}

async function listStripeCharges(secretKey: string, start: number, end: number) {
  const charges: StripeObject[] = []
  let startingAfter = ''
  do {
    const params = new URLSearchParams({ limit: '100', 'created[gte]': String(start), 'created[lt]': String(end) })
    params.append('expand[]', 'data.customer')
    if (startingAfter) params.set('starting_after', startingAfter)
    const upstream = await fetch(`https://api.stripe.com/v1/charges?${params}`, { headers: { Authorization: `Bearer ${secretKey}` } })
    const payload = await upstream.json() as { data?: StripeObject[]; has_more?: boolean; error?: { message?: string } }
    if (!upstream.ok) throw new Error(payload.error?.message || 'Stripe rejected the charge report request.')
    charges.push(...(payload.data ?? []))
    startingAfter = payload.has_more && payload.data?.length ? String(payload.data.at(-1)?.id ?? '') : ''
  } while (startingAfter)
  return charges
}

function acAutomationApi(stripeSecretKey: string, hubSpotToken: string, onlineCrawl?: (ids: string[]) => Promise<{ phones: Record<string, string>; warning: string; pending?: number; estimatedSeconds?: number }>): Plugin {
  return {
    name: 'ac-automation-api',
    configureServer(server) {
      server.middlewares.use('/api/ac-automation', async (request, response) => {
        try {
          const url = new URL(request.url ?? '', 'http://localhost')
          if (url.searchParams.get('action') === 'status') {
            return sendJson(response, 200, {
              connected: existsSync(resolve(getAppRoot(), '.auth', 'stripe-session-ready.json')),
            })
          }
          if (url.searchParams.get('action') === 'connect') {
            const host = request.headers.host?.split(':')[0] ?? ''
            if (process.env.RENDER || !['localhost', '127.0.0.1'].includes(host)) {
              return sendJson(response, 400, {
                message: 'Stripe login can only open from the local or desktop dashboard. The hosted Vercel page cannot open a browser on your computer.',
              })
            }
            // Clear the previous marker before opening the browser so status
            // cannot mistake an older session for the one being saved now.
            rmSync(resolve(getAppRoot(), '.auth', 'stripe-session-ready.json'), { force: true })
            const stdout = openSync('stripe-login.out.log', 'a')
            const stderr = openSync('stripe-login.err.log', 'a')
            const child = spawnNodeScript(['stripe-login.mjs'], {
              cwd: getAppRoot(),
              detached: true,
              stdio: ['ignore', stdout, stderr],
            })
            child.unref()
            return sendJson(response, 202, { message: 'Stripe login opened. Sign in, then click “Save Stripe session & close” in the browser window.' })
          }
          if (!stripeSecretKey) return sendJson(response, 500, { message: 'STRIPE_SECRET_KEY is not configured.' })
          const selectedDate = url.searchParams.get('date') ?? ''
          if (!/^\d{4}-\d{2}-\d{2}$/.test(selectedDate)) {
            return sendJson(response, 400, { message: 'Choose a valid EST date.' })
          }
          const selectedStatuses = (url.searchParams.get('statuses') ?? 'failed,expired,incomplete')
            .split(',').map((status) => status.trim().toLowerCase()).filter((status) => STRIPE_RECOVERY_STATUSES.has(status))
          if (!selectedStatuses.length) return sendJson(response, 400, { message: 'Select at least one Stripe status.' })
          const selected = new Set(selectedStatuses)
          const nextDate = new Date(`${selectedDate}T12:00:00Z`)
          nextDate.setUTCDate(nextDate.getUTCDate() + 1)
          const start = Math.floor(zonedTimeToUtc(selectedDate, 0, 0, 0, 'America/New_York').getTime() / 1000)
          const end = Math.floor(zonedTimeToUtc(nextDate.toISOString().slice(0, 10), 0, 0, 0, 'America/New_York').getTime() / 1000)
          const [paymentIntents, charges, sessions] = await Promise.all([
            listStripePaymentIntents(stripeSecretKey, start, end),
            listStripeCharges(stripeSecretKey, start, end),
            listStripeObjects(stripeSecretKey, 'checkout/sessions', start, end, ['data.customer', 'data.payment_intent']),
          ])
          type Candidate = { source: StripeObject; status: string; customerId: string; paymentIntentId: string; session?: StripeObject }
          const candidates: Candidate[] = []
          const addCandidate = (source: StripeObject, status: string, session?: StripeObject) => {
            if (status !== 'succeeded' && !selected.has(status)) return
            const customerValue = session?.customer ?? source.customer
            const intentValue = session?.payment_intent ?? source.payment_intent ?? (source.object === 'payment_intent' ? source.id : '')
            candidates.push({ source, status, session, customerId: String(typeof customerValue === 'object' ? customerValue?.id ?? '' : customerValue ?? ''), paymentIntentId: String(typeof intentValue === 'object' ? intentValue?.id ?? '' : intentValue ?? '') })
          }
          for (const charge of charges) addCandidate(charge, charge.status === 'succeeded' ? 'succeeded' : 'failed')
          for (const intent of paymentIntents) {
            if (intent.status === 'succeeded') addCandidate(intent, 'succeeded')
            else if (intent.last_payment_error) addCandidate(intent, 'failed')
            else addCandidate(intent, 'incomplete')
          }
          for (const session of sessions) {
            if (session.status === 'expired') addCandidate(session, 'expired', session)
            else if (session.payment_status === 'paid') addCandidate(session, 'succeeded', session)
            else addCandidate(session, 'incomplete', session)
          }

          const objectId = (value: unknown) => String(value && typeof value === 'object' ? (value as StripeObject).id ?? '' : value ?? '')
          const sessionContact = (session: StripeObject | undefined) => {
            const details = session?.customer_details ?? {}
            const shipping = session?.shipping_details ?? session?.collected_information?.shipping_details ?? {}
            const customPhone = Array.isArray(session?.custom_fields)
              ? session.custom_fields.find((field: StripeObject) => /phone|mobile|telephone/i.test(`${field.key ?? ''} ${field.label?.custom ?? ''}`))?.text?.value
              : ''
            return {
              phone: stripePhone(details.phone || shipping.phone || session?.metadata?.phone || session?.metadata?.phone_number || customPhone),
              email: String(details.email || session?.customer_email || '').trim().toLowerCase(),
              name: String(details.name || shipping.name || '').trim(),
            }
          }
          const customerCache = new Map<string, Promise<StripeObject>>()
          const paymentMethodCache = new Map<string, Promise<StripeObject>>()
          const sessionDetailCache = new Map<string, Promise<StripeObject>>()
          const sessionByIntent = new Map<string, StripeObject>()
          const sessionsByCustomer = new Map<string, StripeObject[]>()
          const sessionsByEmail = new Map<string, StripeObject[]>()
          for (const session of sessions) {
            const intent = objectId(session.payment_intent)
            if (intent) sessionByIntent.set(String(intent), session)
            const customerId = objectId(session.customer)
            if (customerId) sessionsByCustomer.set(customerId, [...(sessionsByCustomer.get(customerId) ?? []), session])
            const email = canonicalClientEmail(sessionContact(session).email)
            if (email) sessionsByEmail.set(email, [...(sessionsByEmail.get(email) ?? []), session])
          }
          const failures: string[] = []
          const fetchCustomer = (id: string) => {
            if (!customerCache.has(id)) customerCache.set(id, stripeGet(stripeSecretKey, `customers/${encodeURIComponent(id)}`))
            return customerCache.get(id)!
          }
          const fetchPaymentMethod = (id: string) => {
            if (!paymentMethodCache.has(id)) paymentMethodCache.set(id, stripeGet(stripeSecretKey, `payment_methods/${encodeURIComponent(id)}`))
            return paymentMethodCache.get(id)!
          }
          const fetchSessionDetails = (session: StripeObject) => {
            const id = objectId(session)
            if (!id) return Promise.resolve(session)
            if (!sessionDetailCache.has(id)) sessionDetailCache.set(id, stripeGet(stripeSecretKey, `checkout/sessions/${encodeURIComponent(id)}`))
            return sessionDetailCache.get(id)!
          }
          const closestSession = (options: StripeObject[], created: number) => options.toSorted((left, right) => Math.abs(Number(left.created ?? 0) - created) - Math.abs(Number(right.created ?? 0) - created))[0]
          const resolved: Array<ReturnType<typeof stripeContact> & { status: string; customerId: string; phoneSource: string; lookupId: string; livemode: boolean }> = []
          for (const candidate of candidates) {
            let customer: StripeObject = candidate.source.customer && typeof candidate.source.customer === 'object' ? candidate.source.customer : {}
            if (candidate.customerId) {
              try { customer = await fetchCustomer(candidate.customerId) } catch (error) { failures.push(`customer ${candidate.customerId}: ${error instanceof Error ? error.message : 'lookup failed'}`) }
            }
            let session = candidate.session || sessionByIntent.get(candidate.paymentIntentId)
            const base = stripeContact({ ...candidate.source, customer })
            if (!session && candidate.customerId) session = closestSession(sessionsByCustomer.get(candidate.customerId) ?? [], Number(candidate.source.created ?? 0))
            if (!session && base.email) session = closestSession(sessionsByEmail.get(canonicalClientEmail(base.email)) ?? [], Number(candidate.source.created ?? 0))
            if (session && !base.phone) {
              try { session = await fetchSessionDetails(session) } catch (error) { failures.push(`checkout session ${objectId(session)}: ${error instanceof Error ? error.message : 'lookup failed'}`) }
            }
            const checkout = sessionContact(session)
            const intent = candidate.source.object === 'payment_intent' ? candidate.source : candidate.source.payment_intent && typeof candidate.source.payment_intent === 'object' ? candidate.source.payment_intent : {}
            const charge = candidate.source.object === 'charge' ? candidate.source : intent.latest_charge ?? {}
            const customerPhone = stripePhone(customer.phone)
            const customerShippingPhone = stripePhone(customer.shipping?.phone)
            const chargePhone = stripePhone(charge.billing_details?.phone)
            const failedPhone = stripePhone(intent.last_payment_error?.payment_method?.billing_details?.phone)
            const paymentMethodValue = candidate.source.payment_method || intent.payment_method || charge.payment_method || intent.last_payment_error?.payment_method
            let paymentMethod: StripeObject = paymentMethodValue && typeof paymentMethodValue === 'object' ? paymentMethodValue : {}
            const paymentMethodId = objectId(paymentMethodValue)
            if (!checkout.phone && !customerPhone && !customerShippingPhone && !chargePhone && !failedPhone && paymentMethodId) {
              try { paymentMethod = await fetchPaymentMethod(paymentMethodId) } catch (error) { failures.push(`payment method ${paymentMethodId}: ${error instanceof Error ? error.message : 'lookup failed'}`) }
            }
            const paymentMethodPhone = stripePhone(paymentMethod.billing_details?.phone)
            const metadataPhone = stripePhone(candidate.source.metadata?.phone || candidate.source.metadata?.phone_number || charge.metadata?.phone || charge.metadata?.phone_number || customer.metadata?.phone || customer.metadata?.phone_number)
            const phone = checkout.phone || customerPhone || customerShippingPhone || chargePhone || failedPhone || paymentMethodPhone || metadataPhone
            const phoneSource = checkout.phone ? 'checkout_session' : customerPhone ? 'customer' : customerShippingPhone ? 'customer_shipping' : chargePhone ? 'charge' : failedPhone ? 'failed_payment' : paymentMethodPhone ? 'payment_method' : metadataPhone ? 'metadata' : 'unavailable'
            const enriched = stripeContact({ ...candidate.source, customer: { ...customer, name: customer.name || checkout.name, email: customer.email || checkout.email, phone } })
            resolved.push({ ...enriched, status: candidate.status, customerId: candidate.customerId, phoneSource, lookupId: candidate.paymentIntentId || objectId(candidate.source), livemode: candidate.source.livemode !== false })
          }

          // Some payment methods (notably Affirm) show a phone in Stripe's
          // Dashboard checkout summary but do not expose it on the public
          // PaymentIntent, Charge, PaymentMethod, or Customer objects. Recover
          // those numbers from the matching HubSpot contact when possible.
          if (hubSpotToken) {
            const missingByEmail = new Map<string, typeof resolved[number][]>()
            for (const contact of resolved) {
              const email = canonicalClientEmail(contact.email)
              if (!contact.phone && email) missingByEmail.set(email, [...(missingByEmail.get(email) ?? []), contact])
            }
            const emails = [...missingByEmail.keys()]
            for (let startIndex = 0; startIndex < emails.length; startIndex += 100) {
              const batchEmails = emails.slice(startIndex, startIndex + 100)
              try {
                const batch = await hubSpotPost<{
                  results?: Array<{ properties?: { email?: string | null; phone?: string | null; mobilephone?: string | null; firstname?: string | null; lastname?: string | null } }>
                }>('/crm/v3/objects/contacts/batch/read', {
                  idProperty: 'email',
                  properties: ['email', 'phone', 'mobilephone', 'firstname', 'lastname'],
                  inputs: batchEmails.map((email) => ({ id: email })),
                }, hubSpotToken)
                for (const result of batch.results ?? []) {
                  const properties = result.properties ?? {}
                  const email = canonicalClientEmail(properties.email ?? '')
                  const phone = stripePhone(properties.phone || properties.mobilephone)
                  if (!email || !phone) continue
                  for (const contact of missingByEmail.get(email) ?? []) {
                    contact.phone = phone
                    contact.phoneSource = 'hubspot'
                    contact.firstName ||= String(properties.firstname ?? '').trim()
                    contact.lastName ||= String(properties.lastname ?? '').trim()
                  }
                }
              } catch (error) {
                failures.push(`HubSpot phone recovery: ${error instanceof Error ? error.message : 'lookup failed'}`)
              }
            }
          }

          // A few payment methods expose the phone only in Stripe's authenticated
          // Dashboard. Crawl just the remaining unresolved abandoned payments.
          // Failure is intentionally non-fatal so hosted/API results still load.
          const dashboardCandidates = resolved.filter((contact) =>
            contact.status !== 'succeeded' &&
            !contact.phone &&
            Boolean(canonicalClientEmail(contact.email)) &&
            contact.lookupId,
          )
          const dashboardIds = [...new Set(dashboardCandidates.map((contact) => `${contact.livemode ? '' : 'test:'}${contact.lookupId}`))]
          const dashboardRecovery: { phones: Record<string, string>; warning: string; pending?: number; estimatedSeconds?: number } = await (onlineCrawl ? onlineCrawl(dashboardIds) : crawlStripeDashboardPhones(dashboardIds))
          for (const contact of dashboardCandidates) {
            const phone = stripePhone(dashboardRecovery.phones[contact.lookupId])
            if (phone) {
              contact.phone = phone
              contact.phoneSource = 'stripe_dashboard'
            }
          }

          const contacts: Array<ReturnType<typeof stripeContact> & { customerId: string; phoneSource: string }> = []
          const aliases = new Map<string, number>()
          let fuzzyDuplicates = 0
          const identityKeys = (contact: ReturnType<typeof stripeContact> & { customerId: string }) => {
            const email = canonicalClientEmail(contact.email)
            const name = `${contact.firstName} ${contact.lastName}`.trim().toLowerCase().replace(/\s+/g, ' ')
            return [contact.customerId && `cus:${contact.customerId}`, email && `email:${email}`, contact.phone && `phone:${contact.phone}`, name && (email || contact.phone) && `name:${name}|${email || contact.phone}`].filter(Boolean) as string[]
          }
          const succeededKeys = new Set(resolved.filter((contact) => contact.status === 'succeeded').flatMap(identityKeys))
          let unusableContacts = 0
          for (const contact of resolved) {
            if (contact.status === 'succeeded') continue
            // Stripe can return incomplete PaymentIntents and Sessions without
            // any customer details. They are not actionable recovery contacts
            // and previously became blank rows with frontend defaults filled in.
            if (!canonicalClientEmail(contact.email) && !contact.phone) {
              unusableContacts += 1
              continue
            }
            const keys = identityKeys(contact)
            if (keys.some((key) => succeededKeys.has(key))) continue
            let index = keys.map((key) => aliases.get(key)).find((value) => value !== undefined)
            if (index === undefined) {
              const fuzzyIndex = contacts.findIndex((existing) => likelySameStripeContact(existing, contact))
              if (fuzzyIndex >= 0) {
                index = fuzzyIndex
                fuzzyDuplicates += 1
              }
            }
            if (index === undefined) { index = contacts.length; contacts.push(contact) }
            else {
              const existing = contacts[index]
              const preferIncomingIdentity = Boolean(contact.phone && !existing.phone) || (!existing.phone && !contact.phone)
              contacts[index] = {
                customerId: existing.customerId || contact.customerId,
                email: preferIncomingIdentity ? contact.email || existing.email : existing.email || contact.email,
                phone: existing.phone || contact.phone,
                firstName: preferIncomingIdentity ? contact.firstName || existing.firstName : existing.firstName || contact.firstName,
                lastName: preferIncomingIdentity ? contact.lastName || existing.lastName : existing.lastName || contact.lastName,
                phoneSource: existing.phone ? existing.phoneSource : contact.phoneSource,
              }
            }
            for (const key of keys) aliases.set(key, index)
          }
          const output = contacts.map((contact) => ({ email: contact.email, phone: contact.phone, firstName: contact.firstName, lastName: contact.lastName }))
          const unavailablePhones = output.filter((contact) => !contact.phone).length
          const phoneRecovery = Object.fromEntries([...new Set(contacts.map((contact) => contact.phoneSource))].map((source) => [source, contacts.filter((contact) => contact.phoneSource === source).length]))
          for (const failure of failures) console.warn(`[AC Automation] Stripe lookup failed: ${failure}`)
          sendJson(response, 200, { date: selectedDate, timezone: 'America/New_York', statuses: selectedStatuses, contacts: output, unavailablePhones, unusableContacts, fuzzyDuplicates, phoneRecovery, lookupFailures: failures.length, dashboardWarning: dashboardRecovery.warning, dashboardPending: dashboardRecovery.pending ?? 0, dashboardEstimatedSeconds: dashboardRecovery.estimatedSeconds, message: `${output.length} unique contacts imported. ${unavailablePhones} phone numbers unavailable.${fuzzyDuplicates ? ` ${fuzzyDuplicates} probable duplicate${fuzzyDuplicates === 1 ? '' : 's'} merged.` : ''}${unusableContacts ? ` ${unusableContacts} Stripe records without an email or phone were skipped.` : ''}${dashboardRecovery.warning ? ` Dashboard recovery unavailable: ${dashboardRecovery.warning}` : ''}` })
        } catch (error) {
          sendJson(response, 500, { message: error instanceof Error ? error.message : 'Unable to load Stripe abandoned carts.' })
        }
      })
    },
  }
}

function shopifyOrdersApi(env: Record<string, string>): Plugin {
  return {
    name: 'shopify-orders-api',
    configureServer(server) {
      server.middlewares.use('/api/shopify/orders', async (request, response) => {
        if (!['GET', 'POST'].includes(request.method ?? '')) {
          response.setHeader('Allow', 'GET, POST')
          return sendJson(response, 405, { message: 'Method not allowed' })
        }

        try {
          process.env.SHOPIFY_STORE_DOMAIN = env.SHOPIFY_STORE_DOMAIN || process.env.SHOPIFY_STORE_DOMAIN || ''
          process.env.SHOPIFY_CLIENT_ID = env.SHOPIFY_CLIENT_ID || process.env.SHOPIFY_CLIENT_ID || ''
          process.env.SHOPIFY_CLIENT_SECRET = env.SHOPIFY_CLIENT_SECRET || process.env.SHOPIFY_CLIENT_SECRET || ''
          process.env.SHOPIFY2_CLIENT_ID = env.SHOPIFY2_CLIENT_ID || process.env.SHOPIFY2_CLIENT_ID || ''
          process.env.SHOPIFY2_CLIENT_SECRET = env.SHOPIFY2_CLIENT_SECRET || process.env.SHOPIFY2_CLIENT_SECRET || ''
          process.env.SHOPIFY_API_VERSION = env.SHOPIFY_API_VERSION || process.env.SHOPIFY_API_VERSION || ''
          process.env.VITE_SUPABASE_URL = env.VITE_SUPABASE_URL || process.env.VITE_SUPABASE_URL || ''
          process.env.SUPABASE_SERVICE_ROLE_KEY = env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || ''
          const requestUrl = new URL(request.url ?? '', 'http://localhost')
          const result = request.method === 'GET'
            ? requestUrl.searchParams.get('dates') === '1'
              ? await getSavedShopifyOrderDates()
              : await getSavedShopifyOrders(requestUrl.searchParams.get('date') ?? '')
            : await (async () => {
              const body = await readJsonRequest<{ date?: string; mode?: string }>(request)
              return body.mode === 'contacts'
              ? await fetchShopifySupplementContacts(body.date ?? '')
                : await syncShopifyOrders(body.date ?? '', body.date ?? '')
            })()
          response.setHeader('Cache-Control', 'no-store')
          return sendJson(response, 200, result)
        } catch (error) {
          return sendJson(response, 502, {
            message: error instanceof Error ? error.message : 'Unable to sync Shopify orders.',
          })
        }
      })
    },
  }
}

function shopifySalesApi(env: Record<string, string>): Plugin {
  return {
    name: 'shopify-sales-api',
    configureServer(server) {
      server.middlewares.use('/api/shopify/sales', async (request, response) => {
        if (!['GET', 'POST'].includes(request.method ?? '')) {
          response.setHeader('Allow', 'GET, POST')
          return sendJson(response, 405, { message: 'Method not allowed' })
        }

        try {
          process.env.SHOPIFY_STORE_DOMAIN = env.SHOPIFY_STORE_DOMAIN || process.env.SHOPIFY_STORE_DOMAIN || ''
          process.env.SHOPIFY_CLIENT_ID = env.SHOPIFY_CLIENT_ID || process.env.SHOPIFY_CLIENT_ID || ''
          process.env.SHOPIFY_CLIENT_SECRET = env.SHOPIFY_CLIENT_SECRET || process.env.SHOPIFY_CLIENT_SECRET || ''
          process.env.SHOPIFY_API_VERSION = env.SHOPIFY_API_VERSION || process.env.SHOPIFY_API_VERSION || ''
          process.env.VITE_SUPABASE_URL = env.VITE_SUPABASE_URL || process.env.VITE_SUPABASE_URL || ''
          process.env.SUPABASE_SERVICE_ROLE_KEY = env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || ''
          const requestUrl = new URL(request.url ?? '', 'http://localhost')
          const result = request.method === 'GET'
            ? requestUrl.searchParams.get('month') === '1'
              ? await getSavedShopifyMonth(requestUrl.searchParams.get('date') ?? '')
              : requestUrl.searchParams.get('history') === '1'
              ? await getHistoricalShopifySales()
              : requestUrl.searchParams.get('dates') === '1'
              ? await getSavedShopifySalesDates()
              : await getSavedShopifySales(requestUrl.searchParams.get('date') ?? '')
            : await (async () => {
              const body = await readJsonRequest<{ date?: string; mode?: string }>(request)
              return body.mode === 'history'
                ? await updateHistoricalShopifySales(body.date ?? '')
                : await syncShopifySales(body.date ?? '')
            })()
          response.setHeader('Cache-Control', 'no-store')
          return sendJson(response, 200, result)
        } catch (error) {
          return sendJson(response, 502, {
            message: error instanceof Error ? error.message : 'Unable to fetch Shopify sales.',
          })
        }
      })
    },
  }
}

function shopifyCogsApi(env: Record<string, string>): Plugin {
  return {
    name: 'shopify-cogs-api',
    configureServer(server) {
      server.middlewares.use('/api/shopify/cogs', async (request, response) => {
        if (!['GET', 'POST', 'PUT'].includes(request.method ?? '')) {
          response.setHeader('Allow', 'GET, POST, PUT')
          return sendJson(response, 405, { message: 'Method not allowed' })
        }
        try {
          process.env.SHOPIFY_STORE_DOMAIN = env.SHOPIFY_STORE_DOMAIN || process.env.SHOPIFY_STORE_DOMAIN || ''
          process.env.SHOPIFY_CLIENT_ID = env.SHOPIFY_CLIENT_ID || process.env.SHOPIFY_CLIENT_ID || ''
          process.env.SHOPIFY_CLIENT_SECRET = env.SHOPIFY_CLIENT_SECRET || process.env.SHOPIFY_CLIENT_SECRET || ''
          process.env.SHOPIFY2_CLIENT_ID = env.SHOPIFY2_CLIENT_ID || process.env.SHOPIFY2_CLIENT_ID || ''
          process.env.SHOPIFY2_CLIENT_SECRET = env.SHOPIFY2_CLIENT_SECRET || process.env.SHOPIFY2_CLIENT_SECRET || ''
          process.env.SHOPIFY_API_VERSION = env.SHOPIFY_API_VERSION || process.env.SHOPIFY_API_VERSION || ''
          process.env.VITE_SUPABASE_URL = env.VITE_SUPABASE_URL || process.env.VITE_SUPABASE_URL || ''
          process.env.SUPABASE_SERVICE_ROLE_KEY = env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || ''
          const requestUrl = new URL(request.url ?? '', 'http://localhost')
          const result = request.method === 'GET'
            ? requestUrl.searchParams.get('dates') === '1'
              ? await getSavedShopifyCogsDates()
              : await getSavedShopifyCogs(requestUrl.searchParams.get('date') ?? '')
            : await (async () => {
              const body = await readJsonRequest<{ date?: string; rows?: Parameters<typeof saveShopifyCogs>[1] }>(request)
              return request.method === 'PUT'
                ? await saveShopifyCogs(body.date ?? '', body.rows ?? [])
                : await syncShopifyCogs(body.date ?? '')
            })()
          response.setHeader('Cache-Control', 'no-store')
          return sendJson(response, 200, result)
        } catch (error) {
          return sendJson(response, 502, { message: error instanceof Error ? error.message : 'Unable to process Shopify COGS.' })
        }
      })
    },
  }
}

function googleAdsCostApi(env: Record<string, string>): Plugin {
  return {
    name: 'google-ads-cost-api',
    configureServer(server) {
      server.middlewares.use('/api/google-ads/cost', async (request, response) => {
        if (request.method !== 'GET') {
          response.setHeader('Allow', 'GET')
          return sendJson(response, 405, { message: 'Method not allowed' })
        }
        try {
          for (const name of ['GOOGLE_ADS_CLIENT_ID', 'GOOGLE_ADS_CLIENT_SECRET', 'GOOGLE_ADS_REFRESH_TOKEN', 'GOOGLE_ADS_CUSTOMER_ID', 'GOOGLE_ADS_DEVELOPER_TOKEN', 'GOOGLE_ADS_LOGIN_CUSTOMER_ID']) {
            process.env[name] = env[name] || process.env[name] || ''
          }
          const requestUrl = new URL(request.url ?? '', 'http://localhost')
          const result = await fetchGoogleAdsCost(requestUrl.searchParams.get('date') ?? '')
          response.setHeader('Cache-Control', 'no-store')
          return sendJson(response, 200, result)
        } catch (error) {
          return sendJson(response, 502, { message: error instanceof Error ? error.message : 'Unable to fetch Google Ads cost.' })
        }
      })
    },
  }
}

function metaAdsCostApi(env: Record<string, string>): Plugin {
  return {
    name: 'supplements-meta-ads-cost-api',
    configureServer(server) {
      server.middlewares.use('/api/meta-ads/cost', async (request, response) => {
        if (request.method !== 'GET') {
          response.setHeader('Allow', 'GET')
          return sendJson(response, 405, { message: 'Method not allowed' })
        }
        try {
          process.env.META_USER_TOKEN = env.META_USER_TOKEN || process.env.META_USER_TOKEN || ''
          process.env.META_APP_ID = env.META_APP_ID || process.env.META_APP_ID || ''
          process.env.AD_ACCOUNT_ID = env.AD_ACCOUNT_ID || process.env.AD_ACCOUNT_ID || ''
          const requestUrl = new URL(request.url ?? '', 'http://localhost')
          const result = await fetchMetaAdsCost(requestUrl.searchParams.get('date') ?? '')
          response.setHeader('Cache-Control', 'no-store')
          return sendJson(response, 200, result)
        } catch (error) {
          return sendJson(response, 502, { message: error instanceof Error ? error.message : 'Unable to fetch Meta Ads cost.' })
        }
      })
    },
  }
}

function supplementsAdsApi(env: Record<string, string>): Plugin {
  return {
    name: 'supplements-ads-api',
    configureServer(server) {
      server.middlewares.use('/api/supplements/ads', async (request, response) => {
        if (!['GET', 'POST'].includes(request.method ?? '')) {
          response.setHeader('Allow', 'GET, POST')
          return sendJson(response, 405, { message: 'Method not allowed' })
        }
        try {
          process.env.VITE_SUPABASE_URL = env.VITE_SUPABASE_URL || process.env.VITE_SUPABASE_URL || ''
          process.env.SUPABASE_SERVICE_ROLE_KEY = env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || ''
          const requestUrl = new URL(request.url ?? '', 'http://localhost')
          const result = request.method === 'GET'
            ? await getSupplementsAds(requestUrl.searchParams.get('date') ?? '')
            : await saveSupplementsAds(await readJsonRequest(request))
          response.setHeader('Cache-Control', 'no-store')
          return sendJson(response, 200, result)
        } catch (error) {
          return sendJson(response, 502, { message: error instanceof Error ? error.message : 'Unable to process ADS data.' })
        }
      })
    },
  }
}

function supplementProductsApi(env: Record<string, string>): Plugin {
  return {
    name: 'supplement-products-api',
    configureServer(server) {
      server.middlewares.use('/api/supplements/products', async (request, response) => {
        if (!['GET', 'POST', 'PUT', 'DELETE'].includes(request.method ?? '')) {
          response.setHeader('Allow', 'GET, POST, PUT, DELETE')
          return sendJson(response, 405, { message: 'Method not allowed' })
        }
        try {
          process.env.VITE_SUPABASE_URL = env.VITE_SUPABASE_URL || process.env.VITE_SUPABASE_URL || ''
          process.env.SUPABASE_SERVICE_ROLE_KEY = env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || ''
          const body = request.method === 'GET' ? {} : await readJsonRequest<{ id?: string; name?: string; unit_cost?: number }>(request)
          const result = request.method === 'GET' ? await getSupplementProducts()
            : request.method === 'POST' ? await createSupplementProduct(body)
              : request.method === 'PUT' ? await updateSupplementProduct(body)
                : await deleteSupplementProduct(body.id ?? '')
          response.setHeader('Cache-Control', 'no-store')
          return sendJson(response, 200, result)
        } catch (error) {
          return sendJson(response, 502, { message: error instanceof Error ? error.message : 'Unable to manage supplement products.' })
        }
      })
    },
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  configureBiginReporting(env)
  const onlineStripe = createOnlineStripe({
    enabled: Boolean(process.env.RENDER) && env.STRIPE_ONLINE_ENABLED === 'true',
    dataDir: env.STRIPE_ONLINE_DATA_DIR ?? '',
    adminKey: env.STRIPE_ONLINE_ADMIN_KEY || '1234',
  })

  return {
    server: {
      cors: {
        origin: ['https://dharma-reports.vercel.app'],
      },
      allowedHosts: [
        'dharma-campaignreport-503z.onrender.com',
        'reportstool.onrender.com',
      ],
    },
    plugins: [
      react(),
      {
        name: 'bigin-transactions-api',
        configureServer(server) {
          server.middlewares.use('/api/bigin-orders', async (request, response) => {
            response.setHeader('Cache-Control', 'no-store')
            if (request.method !== 'GET') return sendJson(response, 405, { message: 'Method not allowed' })
            try {
              authorizeOrders(request.headers.authorization, env)
              return sendJson(response, 200, await getBiginOrders(new URL(request.url || '/', 'http://localhost').searchParams, env))
            } catch (error) { return sendJson(response, Number((error as { status?: number }).status) || 502, { message: error instanceof Error ? error.message : 'Unable to load orders.' }) }
          })
          server.middlewares.use('/api/bigin-finance', async (request, response) => {
            response.setHeader('Cache-Control', 'no-store')
            if (request.method !== 'GET') return sendJson(response, 405, { message: 'Method not allowed' })
            try { return sendJson(response, 200, await getBiginFinance(new URL(request.url || '/', 'http://localhost').searchParams, env)) }
            catch (error) { return sendJson(response, Number((error as { status?: number }).status) || 502, { message: error instanceof Error ? error.message : 'Unable to load Bigin finance.' }) }
          })
          server.middlewares.use('/api/bigin-items', async (request, response) => {
            response.setHeader('Cache-Control', 'no-store')
            if (request.method !== 'GET') return sendJson(response, 405, { message: 'Method not allowed' })
            try { return sendJson(response, 200, await getBiginItems(new URL(request.url || '/', 'http://localhost').searchParams, env)) }
            catch (error) { return sendJson(response, Number((error as { status?: number }).status) || 502, { message: error instanceof Error ? error.message : 'Unable to load Bigin items.' }) }
          })
          server.middlewares.use('/api/bigin-transactions', async (request, response) => {
            response.setHeader('Cache-Control', 'no-store')
            if (request.method !== 'GET') return sendJson(response, 405, { message: 'Method not allowed' })
            try {
              return sendJson(response, 200, await getBiginTransactions(new URL(request.url || '/', 'http://localhost').searchParams, env))
            } catch (error) {
              return sendJson(response, Number((error as { status?: number }).status) || 502, { message: error instanceof Error ? error.message : 'Unable to load Bigin transactions.' })
            }
          })
        },
      },
      {
        name: 'shared-todo-api',
        configureServer(server) {
          server.middlewares.use('/api/todo', async (request, response) => {
            response.setHeader('Cache-Control', 'no-store')
            response.setHeader('Content-Type', 'application/json')
            response.setHeader('Access-Control-Allow-Origin', '*')
            response.setHeader('Access-Control-Allow-Headers', 'Content-Type')
            response.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, OPTIONS')
            if (request.method === 'OPTIONS') { response.statusCode = 204; response.end(); return }
            try {
              const body = ['POST', 'PATCH'].includes(request.method ?? '') ? await readJsonRequest(request) : undefined
              response.end(JSON.stringify(await todoRequest(request.method ?? 'GET', body, env)))
            } catch (error) {
              response.statusCode = Number((error as { status?: number }).status) || 502
              response.end(JSON.stringify({ message: error instanceof Error ? error.message : 'Unable to manage shared checklist' }))
            }
          })
        },
      },
      metaAdsCostApi(env),
      supplementsAdsApi(env),
      supplementProductsApi(env),
      googleAdsCostApi(env),
      shopifyCogsApi(env),
      shopifySalesApi(env),
      shopifyOrdersApi(env),
      onlineStripe.plugin,
      acAutomationApi(env.STRIPE_SECRET_KEY ?? '', env.HUBSPOT_ACCESS_TOKEN ?? '', process.env.RENDER ? onlineStripe.crawl : undefined),
      botReportsApi(env.HUBSPOT_ACCESS_TOKEN ?? ''),
      facebookBudgetApi(env.FACEBOOK_SYSTEM_ACCESS_TOKEN ?? ''),
      respondIoReportMetricsApi(
        env.RESPOND_IO_ACCESS_TOKEN ?? '',
        env.RESPOND_IO_ANALYTICS_ACCESS_TOKEN ?? '',
      ),
      respondIoSampleApi(env.RESPOND_IO_ACCESS_TOKEN ?? ''),
      tiktokAdsManagerApi(),
      aircallWebhookApi(
        env.VITE_SUPABASE_URL ?? '',
        env.SUPABASE_SERVICE_ROLE_KEY ?? '',
        env.AIRCALL_WEBHOOK_TOKEN ?? '',
      ),
      aircallMissedCallsApi(
        env.AIRCALL_API_ID ?? '',
        env.AIRCALL_API_TOKEN ?? '',
        env.VITE_SUPABASE_URL ?? '',
        env.SUPABASE_SERVICE_ROLE_KEY ?? '',
        env,
      ),
      agentReportApi(
        env.AIRCALL_API_ID ?? '',
        env.AIRCALL_API_TOKEN ?? '',
        env.RESPOND_IO_ACCESS_TOKEN ?? '',
        env.RESPOND_IO_ANALYTICS_ACCESS_TOKEN ?? '',
        env.HUBSPOT_ACCESS_TOKEN ?? '',
        env.VITE_SUPABASE_URL ?? '',
        env.SUPABASE_SERVICE_ROLE_KEY ?? '',
      ),
      callConfirmationApi(
        env.HUBSPOT_ACCESS_TOKEN ?? '',
        env.AIRCALL_API_ID ?? '',
        env.AIRCALL_API_TOKEN ?? '',
      ),
      financeReportApi(
        env.HUBSPOT_ACCESS_TOKEN ?? '',
        env.VITE_SUPABASE_URL ?? '',
        env.SUPABASE_SERVICE_ROLE_KEY ?? '',
        env.DAILY_AGENT_ADMIN_PIN || '1234',
      ),
    ],
  }
})
