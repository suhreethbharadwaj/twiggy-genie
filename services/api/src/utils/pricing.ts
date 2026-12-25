export const FREE_DELIVERY_THRESHOLD_INR = 500;
export const STANDARD_DELIVERY_FEE_INR = 40;
export const TAX_RATE = 0.05; // 5% GST

export interface OrderPricingBreakdown {
  subtotalInr: number;
  deliveryFeeInr: number;
  taxInr: number;
  totalInr: number;
}

export function calculateOrderTotals(subtotalInr: number): OrderPricingBreakdown {
  const safeSubtotal = Math.max(0, Math.round(subtotalInr));
  if (safeSubtotal === 0) {
    return {
      subtotalInr: 0,
      deliveryFeeInr: 0,
      taxInr: 0,
      totalInr: 0
    };
  }

  const deliveryFeeInr = safeSubtotal >= FREE_DELIVERY_THRESHOLD_INR ? 0 : STANDARD_DELIVERY_FEE_INR;
  const taxInr = Math.round(safeSubtotal * TAX_RATE);
  const totalInr = safeSubtotal + deliveryFeeInr + taxInr;

  return {
    subtotalInr: safeSubtotal,
    deliveryFeeInr,
    taxInr,
    totalInr
  };
}
