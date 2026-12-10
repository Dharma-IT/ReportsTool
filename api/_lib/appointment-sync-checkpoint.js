import { readFile, mkdir, writeFile, rename } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'

export function appointmentSyncCheckpoint(env) {
  const path = resolve(env.APPOINTMENT_SYNC_CHECKPOINT_PATH || '.cache/appointment-sync.json')
  return {
    async read() {
      try {
        const value = JSON.parse(await readFile(path, 'utf8'))
        if (!Number.isFinite(value.until) || value.until <= 0 || value.until > Date.now()) throw new Error('Invalid appointment sync checkpoint')
        return value.until
      } catch (error) {
        if (error.code === 'ENOENT') return null
        throw error
      }
    },
    async write(until) {
      await mkdir(dirname(path), { recursive: true })
      const temporary = `${path}.${process.pid}.tmp`
      await writeFile(temporary, JSON.stringify({ until }), { mode: 0o600 })
      await rename(temporary, path)
    },
  }
}
