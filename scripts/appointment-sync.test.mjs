import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { configureBiginReporting, syncAppointmentHistory } from '../api/_lib/bigin-reporting.js'

test('sync saves progress, resumes across reloads, and retries failed windows', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'appointment-sync-'))
  const path = join(directory, 'checkpoint.json')
  const original = globalThis.fetch
  const windows = []
  let fail = false
  const env = { APPOINTMENT_SYNC_CHECKPOINT_PATH: path, BIGIN_API_DOMAIN: 'https://www.zohoapis.com', BIGIN_CLIENT_ID: 'test', BIGIN_CLIENT_SECRET: 'test', BIGIN_REFRESH_TOKEN: 'test' }
  globalThis.fetch = async url => {
    if (String(url).includes('/oauth/')) return Response.json({ access_token: 'test', expires_in: 3600 })
    const parsed = new URL(url)
    if (parsed.pathname.endsWith('/Events/search')) {
      windows.push(parsed.searchParams.get('criteria'))
      return Response.json({ data: [{ id: 'event' }], info: { more_records: false } })
    }
    if (parsed.pathname.endsWith('/Events/event')) {
      if (fail) throw new Error('temporary API failure')
      return Response.json({ data: [] })
    }
    throw new Error('Unexpected request: ' + url)
  }
  try {
    configureBiginReporting(env)
    await Promise.all([syncAppointmentHistory(), syncAppointmentHistory()])
    assert.equal(windows.length, 1, 'concurrent fetches share one sync')
    const saved = await readFile(path, 'utf8')
    const until = JSON.parse(saved).until
    assert.ok(windows[0].includes(new Date(until - 2 * 86400000).toISOString().replace(/\.\d{3}Z$/, '+00:00')))
    // Reload the module to verify progress is on disk, not only in memory.
    const reloaded = await import('../api/_lib/bigin-reporting.js?checkpoint-test')
    reloaded.configureBiginReporting(env)
    fail = true
    await assert.rejects(reloaded.syncAppointmentHistory(), /temporary API failure/)
    assert.equal(await readFile(path, 'utf8'), saved)
    fail = false
    await reloaded.syncAppointmentHistory()
    const expected = new Date(until - 2 * 60000).toISOString().replace(/\.\d{3}Z$/, '+00:00')
    assert.ok(windows[1].includes(expected))
    assert.ok(windows[2].includes(expected))
  } finally {
    globalThis.fetch = original
    await rm(directory, { recursive: true, force: true })
  }
})
