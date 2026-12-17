import Link from 'next/link';
import { useRouter } from 'next/router';
import { useCallback, useEffect, useState } from 'react';
import { ProtectedRoute } from '@/components/ProtectedRoute';
import { StatusBadge } from '@/components/StatusBadge';
import { apiFetch, readApiError } from '@/lib/api';
import { formatIdr } from '@/lib/format';
import { Order, OrderStatus } from '@/lib/types';

const NEXT_STATUS_OPTIONS: Record<OrderStatus, OrderStatus[]> = {
  PENDING: ['PROCESSING', 'CANCELLED'],
  PROCESSING: ['SHIPPED', 'CANCELLED'],
  SHIPPED: ['DELIVERED'],
  DELIVERED: [],
  CANCELLED: [],
};

export default function SellerOrderDetailPage() {
  const router = useRouter();
  const { id } = router.query;

  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [updating, setUpdating] = useState(false);

  const loadOrder = useCallback(async () => {
    if (!id || typeof id !== 'string') return;
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch(`/orders/${id}`);
      if (!res.ok) {
        throw new Error(await readApiError(res, 'Order not found'));
      }
      setOrder((await res.json()) as Order);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load order');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadOrder();
  }, [loadOrder]);

  const handleStatusChange = async (nextStatus: OrderStatus) => {
    if (!order) return;
    if (
      nextStatus === 'CANCELLED' &&
      !window.confirm('Cancel this order and restore product stock?')
    ) {
      return;
    }

    setError('');
    setUpdating(true);
    try {
      const res = await apiFetch(`/orders/${order.id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      });

      if (!res.ok) {
        throw new Error(await readApiError(res, 'Failed to update status'));
      }

      setOrder((await res.json()) as Order);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update status');
    } finally {
      setUpdating(false);
    }
  };

  const nextStatuses = order ? NEXT_STATUS_OPTIONS[order.status] : [];

  return (
    <ProtectedRoute roles={['SELLER']}>
      <div className="d-flex justify-content-between align-items-center mb-3">
        <h1 className="h3 mb-0">Order Details</h1>
        <Link href="/seller/orders" className="btn btn-outline-secondary btn-sm">
          ← Back to Orders
        </Link>
      </div>

      {error && <div className="alert alert-danger">{error}</div>}

      {loading ? (
        <div className="text-center py-5">
          <div className="spinner-border text-primary" role="status" />
        </div>
      ) : !order ? (
        <div className="alert alert-warning">Order not found.</div>
      ) : (
        <div className="row g-4">
          <div className="col-lg-8">
            <div className="card shadow-sm mb-4">
              <div className="card-body">
                <div className="d-flex justify-content-between align-items-center mb-3">
                  <div>
                    <h2 className="h5 mb-1">
                      <code>{order.orderNumber}</code>
                    </h2>
                    <div className="text-muted small">
                      Placed on{' '}
                      {new Date(order.createdAt).toLocaleString('id-ID')}
                    </div>
                  </div>
                  <StatusBadge status={order.status} />
                </div>

                <div className="table-responsive">
                  <table className="table align-middle mb-0">
                    <thead className="table-light">
                      <tr>
                        <th>Product</th>
                        <th>Unit Price</th>
                        <th>Qty</th>
                        <th className="text-end">Subtotal</th>
                      </tr>
                    </thead>
                    <tbody>
                      {order.items.map((item) => (
                        <tr key={item.id}>
                          <td>{item.productName}</td>
                          <td>{formatIdr(item.priceAtPurchase)}</td>
                          <td>{item.quantity}</td>
                          <td className="text-end">
                            {formatIdr(item.priceAtPurchase * item.quantity)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr>
                        <th colSpan={3} className="text-end">
                          Total
                        </th>
                        <th className="text-end text-primary fs-5">
                          {formatIdr(order.totalIdr)}
                        </th>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            </div>
          </div>

          <div className="col-lg-4">
            <div className="card shadow-sm mb-3">
              <div className="card-body">
                <h2 className="h6 text-muted text-uppercase">Customer</h2>
                <div className="fw-semibold">{order.customer.name}</div>
                <div className="small text-muted mb-3">
                  {order.customer.email}
                </div>
                <h2 className="h6 text-muted text-uppercase">
                  Shipping Address
                </h2>
                <p className="mb-0" style={{ whiteSpace: 'pre-line' }}>
                  {order.shippingAddress}
                </p>
              </div>
            </div>

            <div className="card shadow-sm">
              <div className="card-body">
                <h2 className="h6 text-muted text-uppercase mb-3">
                  Update Status
                </h2>
                {nextStatuses.length === 0 ? (
                  <p className="text-muted small mb-0">
                    This order is in a final state ({order.status}) and cannot
                    be updated further.
                  </p>
                ) : (
                  <div className="d-grid gap-2">
                    {nextStatuses.map((nextStatus) => (
                      <button
                        key={nextStatus}
                        type="button"
                        disabled={updating}
                        className={`btn ${
                          nextStatus === 'CANCELLED'
                            ? 'btn-outline-danger'
                            : 'btn-primary'
                        }`}
                        onClick={() => void handleStatusChange(nextStatus)}
                      >
                        {updating ? 'Updating...' : `Mark as ${nextStatus}`}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </ProtectedRoute>
  );
}
