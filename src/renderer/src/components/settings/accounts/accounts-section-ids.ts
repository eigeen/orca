import { ACCOUNTS_COPILOT_SECTION_ID } from './accounts-copilot-search'
import { ACCOUNTS_DEEPSEEK_SECTION_ID } from './accounts-deepseek-search'

export const ACCOUNTS_SECTION_IDS = {
  codex: 'accounts-codex',
  minimax: 'accounts-minimax',
  grok: 'accounts-grok',
  antigravity: 'accounts-antigravity',
  cursor: 'accounts-cursor',
  copilot: ACCOUNTS_COPILOT_SECTION_ID,
  deepseek: ACCOUNTS_DEEPSEEK_SECTION_ID
} as const
