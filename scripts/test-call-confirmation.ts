import assert from 'node:assert/strict'
import { verifyMissedCalls } from '../api/_lib/call-confirmation.ts'

const miss = (id: number, started_at: number, raw_digits = '+1 (212) 555-0100') => ({ id, started_at, ended_at: started_at + 10, raw_digits, direction: 'inbound', status: 'done', answered_at: null })
const outbound = (id: number, started_at: number, raw_digits = '2125550100') => ({ ...miss(id, started_at, raw_digits), direction: 'outbound', user: { name: 'Any agent' } })

assert.equal(verifyMissedCalls([miss(1, 100)], [outbound(2, 90)])[0].called, false, 'Earlier outbound does not clear miss')
assert.equal(verifyMissedCalls([miss(1, 100)], [outbound(2, 105)])[0].called, false, 'Outbound during missed call does not clear it')
const verified = verifyMissedCalls([miss(1, 100)], [outbound(2, 86400)])
assert.equal(verified[0].called, true, 'Next-day callback counts and US formats match')
assert.deepEqual(verified[0].calledBy, ['Any agent'])
const repeat = verifyMissedCalls([miss(1, 100), miss(2, 200)], [outbound(3, 150)])
assert.equal(repeat.length, 1, 'Repeated number counts once')
assert.equal(repeat[0].missedCount, 2)
assert.equal(repeat[0].called, false, 'A later missed call requires another callback')
assert.equal(verifyMissedCalls([miss(1, 100)], [outbound(2, 200, '+442125550100')])[0].called, false, 'Different country code does not match by suffix')
assert.equal(verifyMissedCalls([{ ...miss(1, 100), answered_at: 101 }], []).length, 0)
assert.equal(verifyMissedCalls([miss(1, 100, '')], [outbound(2, 200, '')])[0].called, false, 'Unknown numbers remain unresolved')
assert.deepEqual(verifyMissedCalls([], []), [])
console.log('Callback verification checks passed.')
