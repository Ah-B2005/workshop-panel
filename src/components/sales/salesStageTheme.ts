import { CircleCheckBig, Factory, PhoneCall, ReceiptText } from 'lucide-react'
import type { SalesStage } from '../../types'
import { STAGE_PALETTE, type StageTheme } from '../content/stageTheme'

/**
 * The sales board's four columns, styled like بورد تولید: each stage its own colour, Lucide icon and Persian
 * step number, with `←` marks between them.
 */
export const SALES_STAGE_THEMES: Record<SalesStage, StageTheme> = {
  call_queue: { icon: PhoneCall, ...STAGE_PALETTE.sky },
  awaiting_workshop: { icon: Factory, ...STAGE_PALETTE.amber },
  pricing: { icon: ReceiptText, ...STAGE_PALETTE.indigo },
  won: { icon: CircleCheckBig, ...STAGE_PALETTE.emerald },
}
