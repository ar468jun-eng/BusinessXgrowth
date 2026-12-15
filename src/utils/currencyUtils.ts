/**
 * Utility functions for currency formatting with INR as default.
 */

export const DEFAULT_CURRENCY = {
  name: 'Indian Rupee',
  code: 'INR',
  symbol: '₹'
};

/**
 * Format an amount into currency representation (default INR ₹).
 * Examples:
 *  - 850 -> ₹850
 *  - 12500 -> ₹12,500
 *  - 125000 -> ₹1,25,000
 */
export function formatCurrency(
  amount: number | string | undefined | null,
  symbol: string = '₹',
  decimals: number = 0
): string {
  if (amount === undefined || amount === null || amount === '') {
    return `${symbol}0`;
  }

  const num = typeof amount === 'number' ? amount : parseFloat(String(amount));
  if (isNaN(num)) return `${symbol}0`;

  // Format using Indian locale 'en-IN' for proper lakh / crore grouping if INR or ₹
  const formatter = new Intl.NumberFormat('en-IN', {
    maximumFractionDigits: decimals,
    minimumFractionDigits: decimals
  });

  return `${symbol}${formatter.format(num)}`;
}
