import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Pagination } from '@/components/Pagination';
import { ProtectedRoute } from '@/components/ProtectedRoute';
import { StatusBadge } from '@/components/StatusBadge';
import { apiFetch, readApiError } from '@/lib/api';
import { formatIdr } from '@/lib/format';
import { Order, PaginatedResponse } from '@/lib/types';

export default function CustomerOrdersPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [meta, setMeta] = useState({
    total: 0,
    page: 1,
    limit: 10,
    totalPages: 1,
  });
  const [status, setStatus] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadOrders = useCallback(
    async (targetPage: number) => {
      setLoading(true);
      setError('');
      try {
        const params = new URLSearchParams();
        if (status) params.set('status', status);
        if (startDate) params.set('startDate', startDate);
        if (endDate) params.set('endDate', endDate);
        params.set('page', String(targetPage));
        params.set('limit', '10');

        const res = await apiFetch(`/orders/my?${params.toString()}`);
        if (!res.ok) {
          throw new Error(await readApiError(res, 'Failed to load orders'));
        }
        const data = (await res.json()) as PaginatedResponse<Order>;
        setOrders(data.items);
        setMeta(data.meta);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load orders');
      } finally {
        setLoading(false);
      }
    },
    [status, startDate, endDate],
  );

  useEffect(() => {
    void loadOrders(page);
  }, [loadOrders, page]);

  const handleReset = () => {
    setStatus('');
    setStartDate('');
    setEndDate('');
    setPage(1);
  };

  return (
    <ProtectedRoute roles={['CUSTOMER']}>
      <div className="d-flex justify-content-between align-items-center mb-3">
        <h1 className="h3 mb-0">My Orders</h1>
        <span className="text-muted small">{meta.total} orders</span>
      </div>

      <div className="card card-body shadow-sm mb-4">
        <div className="row g-2 align-items-end">
          <div className="col-md-3">
            <label htmlFor="status" className="form-label small mb-1">
              Status
            </label>
            <select
              id="status"
              className="form-select form-select-sm"
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All Statuses</option>
              <option value="PENDING">PENDING</option>
              <option value="PROCESSING">PROCESSING</option>
              <option value="SHIPPED">SHIPPED</option>
              <option value="DELIVERED">DELIVERED</option>
              <option value="CANCELLED">CANCELLED</option>
            </select>
          </div>
          <div className="col-md-3">
            <label htmlFor="startDate" className="form-label small mb-1">
              From Date
            </label>
            <input
              id="startDate"
              type="date"
              className="form-control form-control-sm"
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                setPage(1);
              }}
            />
          </div>
          <div className="col-md-3">
            <label htmlFor="endDate" className="form-label small mb-1">
              To Date
            </label>
            <input
              id="endDate"
              type="date"
              className="form-control form-control-sm"
              value={endDate}
              onChange={(e) => {
                setEndDate(e.target.value);
                setPage(1);
              }}
            />
          </div>
          <div className="col-md-3">
            <button
              type="button"
              className="btn btn-sm btn-outline-secondary w-100"
              onClick={handleReset}
            >
              Reset Filters
            </button>
          </div>
        </div>
      </div>

      {error && <div className="alert alert-danger">{error}</div>}

      {loading ? (
        <div className="text-center py-5">
          <div className="spinner-border text-primary" role="status" />
        </div>
      ) : orders.length === 0 ? (
        <div className="card shadow-sm">
          <div className="card-body text-center py-5">
            <p className="text-muted mb-3">No orders found.</p>
            <Link href="/" className="btn btn-primary">
              Browse Products
            </Link>
          </div>
        </div>
      ) : (
        <>
          <div className="table-responsive bg-white rounded shadow-sm">
            <table className="table table-hover align-middle mb-0">
              <thead className="table-light">
                <tr>
                  <th>Order #</th>
                  <th>Seller</th>
                  <th>Items</th>
                  <th>Total</th>
                  <th>Status</th>
                  <th>Date</th>
                  <th className="text-end">Action</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((order) => (
                  <tr key={order.id}>
                    <td>
                      <code className="fw-semibold">{order.orderNumber}</code>
                    </td>
                    <td>{order.seller.name}</td>
                    <td>
                      {order.items.reduce((sum, i) => sum + i.quantity, 0)}{' '}
                      unit(s)
                    </td>
                    <td className="fw-semibold">
                      {formatIdr(order.totalIdr)}
                    </td>
                    <td>
                      <StatusBadge status={order.status} />
                    </td>
                    <td className="small text-muted">
                      {new Date(order.createdAt).toLocaleDateString('id-ID')}
                    </td>
                    <td className="text-end">
                      <Link
                        href={`/orders/${order.id}`}
                        className="btn btn-sm btn-outline-primary"
                      >
                        Details
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination
            page={meta.page}
            totalPages={meta.totalPages}
            onPageChange={setPage}
          />
        </>
      )}
    </ProtectedRoute>
  );
}
