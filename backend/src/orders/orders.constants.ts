export const ORDER_STATUSES = [
  'PENDING',
  'PROCESSING',
  'SHIPPED',
  'DELIVERED',
  'CANCELLED',
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ORDER_INCLUDE = {
  customer: { select: { id: true, name: true, email: true } },
  seller: { select: { id: true, name: true, email: true } },
  items: {
    select: {
      id: true,
      productId: true,
      productName: true,
      priceAtPurchase: true,
      quantity: true,
    },
  },
};
