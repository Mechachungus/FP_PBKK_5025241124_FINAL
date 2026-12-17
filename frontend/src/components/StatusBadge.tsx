import { OrderStatus } from '@/lib/types';

const STATUS_BADGE_MAP: Record<OrderStatus, string> = {
  PENDING: 'bg-warning text-dark',
  PROCESSING: 'bg-info text-dark',
  SHIPPED: 'bg-primary',
  DELIVERED: 'bg-success',
  CANCELLED: 'bg-danger',
};

export function StatusBadge({ status }: { status: OrderStatus }) {
  return (
    <span className={`badge ${STATUS_BADGE_MAP[status] ?? 'bg-secondary'}`}>
      {status}
    </span>
  );
}
