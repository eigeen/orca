import { useState } from 'react'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { useOrcaTeamFeatureBlocked } from '@/lib/orca-team-policy'
import { ORCA_CLOUD_TEAM_POLICY_FLAGS } from '../../../../shared/orca-profiles/orca-cloud-team-policy'
import type { OrcaProfileAuthStatus } from '../../../../shared/orca-profiles/orca-profiles'
import {
  nextMobilePairingConnectionMode,
  resolveMobilePairingConnectionMode,
  type MobilePairingConnectionMode
} from '../../../../shared/remote-runtime/pairing/mobile-pairing-connection-mode'

export function selectMobileRelayAuthorized(state: {
  orcaProfileAuthStatus?: OrcaProfileAuthStatus | null
}): boolean {
  const status = state.orcaProfileAuthStatus
  return status?.selfHostedRelayOrigin !== undefined
    ? status.selfHostedRelayOrigin !== null
    : status?.state === 'connected'
}

/** Resolve persisted mode and sign-in consistently across MobilePage and MobilePane. */
export function useMobilePairingConnectionMode(): [
  MobilePairingConnectionMode,
  React.Dispatch<React.SetStateAction<MobilePairingConnectionMode>>
] {
  const savedConnectionMode = useAppStoreKey(
    'settings',
    (settings) => settings?.mobilePairingConnectionMode
  )
  const signedIn = useAppStoreKey('orcaProfileAuthStatus', (orcaProfileAuthStatus) =>
    selectMobileRelayAuthorized({ orcaProfileAuthStatus })
  )
  const relayBlocked = useOrcaTeamFeatureBlocked(ORCA_CLOUD_TEAM_POLICY_FLAGS.mobileRelay)
  const [connectionMode, setConnectionMode] = useState<MobilePairingConnectionMode>(() =>
    resolveMobilePairingConnectionMode(savedConnectionMode, { signedIn })
  )
  const [resolvedFrom, setResolvedFrom] = useState({ savedConnectionMode, signedIn })
  if (
    resolvedFrom.savedConnectionMode !== savedConnectionMode ||
    resolvedFrom.signedIn !== signedIn
  ) {
    const previousSaved = resolvedFrom.savedConnectionMode
    setResolvedFrom({ savedConnectionMode, signedIn })
    setConnectionMode((current) =>
      nextMobilePairingConnectionMode({
        current,
        previousSaved,
        saved: savedConnectionMode,
        signedIn
      })
    )
  }
  return [relayBlocked ? 'local-only' : connectionMode, setConnectionMode]
}
