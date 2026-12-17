import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { RaccoonProbeService } from '../src/probe-service.ts'
import type { RaccoonProbeServiceOptions } from '../src/probe-service.ts'
import { RaccoonProbeStore } from '../src/probe-store.ts'
import type { RaccoonProbeAttempt } from '../src/upstream.ts'

/**
 * The probe service's result contract.
 *
 * The composer probe control reads `validation` and `efforts` straight out of
 * the probe response (`state: 'ok'`) to show its result note; the settings card
 * only reads the refreshed status document. A service that answered a bare
 * `{ ok: true }` made every composer detection report "probe failed" even
 * though the sweep ran and the record landed — pinned here.
 */

const dir = mkdtempSync(join(tmpdir(), 'raccoon-probe-service-'))
afterEach(() => {
  rmSync(dir, { recursive: true, force: true, maxRetries: 4 })
})

function makeService(attempt: (effort?: string) => RaccoonProbeAttempt): RaccoonProbeService {
  const options = {
    catalog: { current: () => [{ id: 'm1', label: 'Model One', tags: [] }] },
    store: { current: async () => ({ accountId: 'acc' }), resolve: async () => ({ accessToken: 'tok' }) },
    upstream: { probeEffort: async (_token: string, _modelId: string, opts?: { effort?: string }) => attempt(opts?.effort) },
    probeStore: new RaccoonProbeStore(join(dir, '.raccoon-probe.json')),
    consent: () => false,
    pluginVersion: 'test',
    notify: () => {},
  }
  return new RaccoonProbeService(options as unknown as RaccoonProbeServiceOptions)
}

describe('RaccoonProbeService.probe result', () => {
  it('reports validation and efforts of the sweep instead of a bare ok', async () => {
    const service = makeService(() => ({ status: 200, accepted: true, streamed: true }))
    const result = await service.probe('m1', true)
    expect(result).toEqual({ ok: true, validation: 'non-validating', efforts: [] })
  })

  it('reports the accepted levels when the sentinel is refused', async () => {
    const service = makeService(effort => {
      if (effort?.startsWith('probe_sentinel_') === true) {
        return { status: 400, accepted: false, streamed: false, errorCode: '100002' }
      }
      return { status: 200, accepted: true, streamed: true }
    })
    const result = await service.probe('m1', true)
    expect(result).toEqual({
      ok: true,
      validation: 'validating',
      efforts: ['low', 'medium', 'high', 'xhigh', 'max'],
    })
  })
})
