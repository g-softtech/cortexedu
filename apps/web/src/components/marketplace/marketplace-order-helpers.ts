export interface SafeOrderItemsSummary {
  items: any[];
  fallbackLabel: string | null;
}

export function getOrderItemsSummary(order: {
  items?: any[] | null;
  _count?: { items?: number } | null;
} | null | undefined): SafeOrderItemsSummary {
  const items = Array.isArray(order?.items) ? order!.items : [];
  if (items.length > 0) {
    return { items, fallbackLabel: null };
  }
  const count = order?._count?.items;
  if (typeof count === 'number' && count >= 0) {
    return {
      items: [],
      fallbackLabel: `${count} item(s) — open receipt for details`,
    };
  }
  return {
    items: [],
    fallbackLabel: 'Open receipt to view item details',
  };
}
