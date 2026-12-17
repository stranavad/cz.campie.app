// The single source of truth for Campie's pricing across the home page, FAQ, SEO and JSON-LD.
export const pricing = {
  freeParticipants: 30,
  pricePerParticipant: 29,
  currency: 'CZK',
  currencyLabel: 'Kč',
} as const;

export function seasonPrice(participants: number): number {
  return Math.max(0, participants - pricing.freeParticipants) * pricing.pricePerParticipant;
}

export function formatCzk(amount: number): string {
  const digits = String(Math.round(amount)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return `${digits} ${pricing.currencyLabel}`;
}
