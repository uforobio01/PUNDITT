import type { BillingCycle, VipTierName } from './types';

export interface VipPlanDefinition {
  name: VipTierName;
  audience: string;
  monthlyNaira: number;
  annualNaira: number;
  annualSavingsNaira: number;
  highlights: string[];
}

export const VIP_PLANS: VipPlanDefinition[] = [
  {
    name: 'Silver VIP',
    audience: 'For regular matchday analysts',
    monthlyNaira: 10000,
    annualNaira: 100000,
    annualSavingsNaira: 20000,
    highlights: [
      'Daily curated fixture shortlist & market reasoning',
      'Weekly pools highlight digest (strong homes & draws)',
      'Direct WhatsApp delivery updates',
      'No account or login required',
    ],
  },
  {
    name: 'Gold VIP',
    audience: 'For focused multi-market tracking',
    monthlyNaira: 25000,
    annualNaira: 250000,
    annualSavingsNaira: 50000,
    highlights: [
      'Everything in Silver VIP',
      'Priority Favourite 20 & Alternative odds briefings',
      'Live model-edge comparison across active fixtures',
      'Custom fixture review priority (up to 5 games)',
    ],
  },
  {
    name: 'Premium VIP',
    audience: 'For bespoke sports intelligence support',
    monthlyNaira: 50000,
    annualNaira: 500000,
    annualSavingsNaira: 100000,
    highlights: [
      'Everything in Gold VIP',
      'Full Poisson high-edge value scanner across all loaded leagues',
      'Direct analyst consultation via administrator WhatsApp',
      'Weekend pools portfolio structuring support',
    ],
  },
];

export const DEFAULT_VIP_BANK_DETAILS = {
  bankName: 'OPAY',
  accountName: 'UFORO ETIM',
  accountNumber: '8073490067',
} as const;

export const VIP_REVIEW_HOLD_HOURS = 2;
export const VIP_REVIEW_HOLD_MS = VIP_REVIEW_HOLD_HOURS * 60 * 60 * 1000;

export function formatNaira(amount: number): string {
  return `₦${amount.toLocaleString('en-NG')}`;
}

export function getPlanPriceNaira(tier: VipTierName, cycle: BillingCycle): number {
  const plan = VIP_PLANS.find((p) => p.name === tier) ?? VIP_PLANS[0];
  return cycle === 'annual' ? plan.annualNaira : plan.monthlyNaira;
}

