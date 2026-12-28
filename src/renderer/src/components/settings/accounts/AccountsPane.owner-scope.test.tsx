// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi, type Mock } from 'vitest'
import { toast } from 'sonner'
import { i18n } from '@/i18n/i18n'
import { getDefaultSettings } from '../../../../../shared/orca-profiles/constants'
import type {
  ClaudeManagedAccountSummary,
  ClaudeRateLimitAccountsState
} from '../../../../../shared/agent-accounts/managed-account-types'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { AccountsPane } from './AccountsPane'
import { TooltipProvider } from '../../ui/tooltip'
import type { SettingsHostScope } from '@/runtime/hosts/selection/settings-host-scope'
import type { SettingsNavigationTarget } from '@/components/settings/navigation/settings-navigation-types'
import type * as RuntimeRpcCalls from '@/runtime/rpc/calls/runtime-rpc-call'

// Why: focus deliberately points at another server; the pane must follow hostScope only.
const focusedElsewhere = {
  ...getDefaultSettings('/synthetic'),
  activeRuntimeEnvironmentId: 'focused-server'
}
const scopeFor = (environmentId: string | null): SettingsHostScope => ({
  target: environmentId ? { kind: 'environment', environmentId } : { kind: 'local' },
  available: true
})
const renderPane = (scope: SettingsHostScope): React.JSX.Element => (
  <TooltipProvider>
    <AccountsPane
      settings={focusedElsewhere}
      updateSettings={vi.fn()}
      updateSettingsOrThrow={vi.fn()}
      hostScope={scope}
    />
  </TooltipProvider>
)

const fake = vi.hoisted(() => {
  const state: {
    query: string
    pendingSelect: ((roster: unknown) => void) | null
    write: ReturnType<typeof vi.fn>
    add: ReturnType<typeof vi.fn>
    navigate: (target: SettingsNavigationTarget) => void
    rosters: Map<string, unknown>
    watchedTargets: unknown[]
    selects: unknown[][]
    usageSettingsRpc: Mock<
      (
        target: RuntimeClientTarget,
        method: string,
        params?: unknown,
        options?: unknown
      ) => Promise<{
        settings: { directQuotaQueriesEnabled?: boolean; claudeOAuthUsageEnabled?: boolean }
      }>
    >
  } = {
    query: 'claude',
    pendingSelect: null,
    write: vi.fn(),
    add: vi.fn(),
    navigate: () => {},
    rosters: new Map(),
    watchedTargets: [],
    selects: [],
    usageSettingsRpc: vi.fn()
  }
  return state
})
vi.mock('sonner', () => ({
  toast: { dismiss: vi.fn(), error: vi.fn(), success: vi.fn(), info: vi.fn() }
}))
vi.mock('@/runtime/rpc/calls/runtime-rpc-call', async (importOriginal) => {
  const original = await importOriginal<typeof RuntimeRpcCalls>()
  return {
    ...original,
    callRuntimeRpc: (...args: Parameters<typeof original.callRuntimeRpc>) =>
      args[1] === 'settings.get' || args[1] === 'settings.update'
        ? fake.usageSettingsRpc(...args)
        : original.callRuntimeRpc(...args)
  }
})
vi.mock('@/store/index', async () => {
  const { create } = await import('zustand')
  const useAppStore = create(() => ({
    get settingsSearchQuery() {
      return fake.query
    },
    get settings() {
      return focusedElsewhere
    },
    openSettingsTarget: (target: SettingsNavigationTarget) => fake.navigate(target),
    openSettingsPage: fake.write,
    rateLimits: {
      codex: null,
      codexTarget: { runtime: 'host', wslDistro: null },
      minimax: null,
      cursor: { updatedAt: 0 },
      grok: { updatedAt: 0 },
      inactiveClaudeAccounts: [],
      claudeTarget: { runtime: 'host', wslDistro: null }
    },
    runtimeEnvironments: [],
    runtimeStatusByEnvironmentId: new Map(),
    recordFeatureInteraction: fake.write,
    fetchSettings: fake.write,
    fetchInactiveClaudeAccountUsage: fake.write
  }))
  return { useAppStore }
})
vi.mock('@/runtime/provider-accounts/sign-in/runtime-antigravity-accounts-client', () => ({
  callAntigravityAccounts: vi.fn(),
  callAntigravityChatSignIn: vi.fn(),
  subscribeAntigravityChatSignIn: vi.fn()
}))
vi.mock('@/runtime/provider-accounts/observations/runtime-provider-accounts-client', () => {
  const empty = () => ({
    accounts: [],
    activeAccountId: null,
    activeAccountIdsByRuntime: { host: null, wsl: {} }
  })
  return {
    emptyClaudeAccountsState: empty,
    emptyCodexAccountsState: empty,
    getProviderAccountsOwnerKey: (target: RuntimeClientTarget) =>
      target.kind === 'environment' ? target.environmentId : 'local',
    watchProviderAccounts: (
      target: RuntimeClientTarget,
      handlers: { onSnapshot: (snapshot: unknown) => void }
    ) => {
      fake.watchedTargets.push(target)
      handlers.onSnapshot({
        claude: fake.rosters.get(target.kind === 'environment' ? target.environmentId : 'local'),
        codex: empty(),
        rateLimits: null
      })
      return { close: vi.fn() }
    },
    fetchProviderAccountsSnapshot: async (target: RuntimeClientTarget) => ({
      claude: fake.rosters.get(target.kind === 'environment' ? target.environmentId : 'local')
    }),
    removeClaudeProviderAccount: fake.write,
    removeCodexProviderAccount: fake.write
  }
})

vi.mock('@/runtime/provider-accounts/observations/runtime-provider-account-selection', () => ({
  selectClaudeProviderAccount: (...args: unknown[]) => {
    fake.selects.push(args)
    return new Promise((resolve) => {
      fake.pendingSelect = resolve
    })
  },
  selectCodexProviderAccount: fake.write
}))

function claudeRoster(id: string, email: string, active: boolean): ClaudeRateLimitAccountsState {
  const account: ClaudeManagedAccountSummary = {
    id,
    email,
    authMethod: 'subscription-oauth',
    createdAt: 1,
    updatedAt: 1,
    lastAuthenticatedAt: 1
  }
  const activeId = active ? id : null
  return {
    accounts: [account],
    activeAccountId: activeId,
    activeAccountIdsByRuntime: { host: activeId, wsl: {} }
  }
}

vi.mock('@/lib/claude-account-switch-sessions', () => ({
  handleRunningClaudeSessionsAfterSwitch: vi.fn(async () => 'no-running-sessions')
}))
vi.mock('@/runtime/use-worktree-runtime-target', () => ({
  useActiveAccountOwner: () => ({ target: { kind: 'local' }, wslHostDistro: null })
}))
vi.mock('@/lib/windows-terminal-capabilities', () => ({
  getWindowsTerminalCapabilityOwnerKey: () => 'local',
  useWindowsTerminalCapabilities: () => ({ wslDistros: ['Ubuntu'] })
}))

beforeEach(async () => {
  await i18n.changeLanguage('en')
  vi.mocked(toast.error).mockClear()
  fake.query = 'claude'
  fake.write.mockClear()
  fake.add.mockReset()
  fake.add.mockImplementation(async () => fake.rosters.get('local'))
  fake.pendingSelect = null
  fake.watchedTargets = []
  fake.selects = []
  fake.usageSettingsRpc.mockReset()
  fake.usageSettingsRpc.mockResolvedValue({ settings: {} })
  fake.rosters.set('local', claudeRoster('acct-l', 'local@desktop.test', false))
  fake.rosters.set('server-a', claudeRoster('acct-a', 'alpha@server-a.test', false))
  fake.rosters.set('server-b', claudeRoster('acct-b', 'beta@server-b.test', false))
  Object.assign(window, {
    api: {
      claudeAccounts: { add: fake.add },
      minimaxCredentials: {
        getStatus: vi.fn(async () => ({ cookieConfigured: false, apiKeyConfigured: false }))
      },
      codexConfigSync: {
        status: vi.fn(async () => ({ state: 'synced', reason: null, systemConfigPath: '/x' }))
      }
    }
  })
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  Reflect.deleteProperty(window, 'api')
})

it('toggles direct quota queries on the selected host', async () => {
  fake.query = 'Query other provider quotas'
  fake.usageSettingsRpc.mockImplementation(async (target: RuntimeClientTarget, method: string) => ({
    settings: {
      directQuotaQueriesEnabled:
        method === 'settings.update' &&
        target.kind === 'environment' &&
        target.environmentId === 'server-a'
    }
  }))
  const view = render(renderPane(scopeFor('server-a')))
  const toggle = await screen.findByRole('switch', { name: 'Query other provider quotas' })
  expect(toggle).not.toBeChecked()

  await act(async () => {
    fireEvent.click(toggle)
  })
  expect(toggle).toBeChecked()
  expect(fake.usageSettingsRpc).toHaveBeenCalledWith(
    { kind: 'environment', environmentId: 'server-a' },
    'settings.update',
    { directQuotaQueriesEnabled: true },
    expect.anything()
  )

  await act(async () => view.rerender(renderPane(scopeFor('server-b'))))
  expect(
    await screen.findByRole('switch', { name: 'Query other provider quotas' })
  ).not.toBeChecked()
})

it('updates Claude polling only on the selected host and hides it on older hosts', async () => {
  fake.query = 'claude'
  fake.usageSettingsRpc.mockImplementation(async (target: RuntimeClientTarget, method: string) => ({
    settings:
      target.kind === 'environment' && target.environmentId === 'server-a'
        ? { claudeOAuthUsageEnabled: method === 'settings.update' }
        : {}
  }))
  const view = render(renderPane(scopeFor('server-a')))
  fireEvent.click(await screen.findByRole('button', { name: 'Claude settings' }))
  const toggle = await screen.findByRole('switch', { name: 'Check Claude usage' })
  expect(toggle).not.toBeChecked()

  await act(async () => {
    fireEvent.click(toggle)
  })
  expect(toggle).toBeChecked()
  expect(fake.usageSettingsRpc).toHaveBeenCalledWith(
    { kind: 'environment', environmentId: 'server-a' },
    'settings.update',
    { claudeOAuthUsageEnabled: true },
    expect.anything()
  )

  await act(async () => view.rerender(renderPane(scopeFor('server-b'))))
  expect(screen.queryByRole('switch', { name: 'Check Claude usage' })).toBeNull()
})

it("drops a server's late account result after the page moves to another server", async () => {
  const view = render(renderPane(scopeFor('server-a')))
  await act(async () => {})
  fireEvent.click(screen.getByRole('button', { name: /^Switch · Claude · alpha@server-a\.test/ }))
  expect(fake.pendingSelect).not.toBeNull()

  await act(async () => view.rerender(renderPane(scopeFor('server-b'))))
  expect(screen.getByText('beta@server-b.test')).toBeTruthy()

  await act(async () => fake.pendingSelect?.(claudeRoster('acct-a', 'alpha@server-a.test', true)))

  expect(screen.queryByText('alpha@server-a.test')).toBeNull()
  expect(screen.getByText('beta@server-b.test')).toBeTruthy()
})

it('keeps a late account result once the pane is back on the server it was sent to', async () => {
  const view = render(renderPane(scopeFor('server-a')))
  await act(async () => {})
  fireEvent.click(screen.getByRole('button', { name: /^Switch · Claude · alpha@server-a\.test/ }))
  for (const environmentId of ['server-b', 'server-a']) {
    await act(async () => view.rerender(renderPane(scopeFor(environmentId))))
  }
  expect(
    screen.getByRole('button', { name: /^Switch · Claude · alpha@server-a\.test/ })
  ).toBeTruthy()

  await act(async () => fake.pendingSelect?.(claudeRoster('acct-a', 'alpha@server-a.test', true)))

  expect(screen.getByText('alpha@server-a.test')).toBeTruthy()
  expect(
    screen.queryByRole('button', { name: /^Switch · Claude · alpha@server-a\.test/ })
  ).toBeNull()
  expect(screen.getByText('Active')).toBeTruthy()
})
