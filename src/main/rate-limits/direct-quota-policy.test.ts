import { afterEach, describe, expect, it, vi } from 'vitest'
import { setMainHttpClient } from '../network/http-client'
import { projectClientReadableSettings } from '../runtime/client/settings/client-readable-settings'
import { directQuotaDisabledSnapshot } from './service/disabled-usage-snapshot'
import { applyStalePolicy } from './service/service-result-policy'
import { fetchBackendUsage } from './providers/codex/codex-app-server-spawn'
import { fetchCursorRateLimits } from './providers/cursor/cursor-fetcher'
import { fetchGrokRateLimits } from './providers/grok/grok-fetcher'
import { fetchKimiRateLimits } from './providers/kimi/kimi-fetcher'
import { fetchMiniMaxRateLimits } from './providers/minimax/minimax-fetcher'
import { fetchOpenCodeGoUsage } from './providers/opencode-go/opencode-go-usage-source-selection'
import { fetchZcodeRateLimits } from './providers/zcode/zcode-usage-fetcher'

afterEach(() => {
  setMainHttpClient(null)
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('direct quota query policy', () => {
  it.each([undefined, false, true])('projects only explicit quota opt-in (%s)', (enabled) => {
    expect(
      projectClientReadableSettings({
        directQuotaQueriesEnabled: enabled,
        claudeOAuthUsageEnabled: enabled
      })
    ).toMatchObject({
      directQuotaQueriesEnabled: enabled === true,
      claudeOAuthUsageEnabled: enabled === true
    })
  })

  it('clears stale quota windows on a direct-disabled reading', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(1_800_000_000_000)
    const disabled = directQuotaDisabledSnapshot('codex')
    const previous = {
      ...disabled,
      status: 'ok' as const,
      session: {
        usedPercent: 20,
        windowMinutes: 300,
        resetsAt: 1_800_000_300_000,
        resetDescription: null
      }
    }
    expect(applyStalePolicy(disabled, previous)).toMatchObject({
      status: 'idle',
      session: null,
      weekly: null,
      usageMetadata: { failureKind: 'direct-quota-disabled' }
    })
  })

  it.each([undefined, false])(
    'does not send direct credential requests when opt-in is %s',
    async (allowDirectQuotaQueries) => {
      const fetch = vi.fn(async () => new Response(null, { status: 401 }))
      setMainHttpClient({ fetch, proxySession: () => null })
      vi.stubGlobal('fetch', fetch)
      const options = { allowDirectQuotaQueries }
      const readings = await Promise.all([
        fetchCursorRateLimits(options),
        fetchGrokRateLimits(options),
        fetchKimiRateLimits(options),
        fetchMiniMaxRateLimits({ ...options, apiKey: 'synthetic-key' }),
        fetchOpenCodeGoUsage({ ...options, cookie: 'synthetic-cookie' }),
        fetchZcodeRateLimits(options)
      ])
      for (const reading of readings) {
        expect(reading.status).toBe('idle')
        expect(reading.usageMetadata?.failureKind).toBe('direct-quota-disabled')
      }
      const readBackend = vi.fn(async () => null)
      await expect(fetchBackendUsage(options, readBackend)).resolves.toBeNull()
      expect(readBackend).not.toHaveBeenCalled()
      expect(fetch).not.toHaveBeenCalled()
    }
  )
})
