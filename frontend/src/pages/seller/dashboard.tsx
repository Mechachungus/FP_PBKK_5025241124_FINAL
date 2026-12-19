import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ProtectedRoute } from '@/components/ProtectedRoute';
import { StatusBadge } from '@/components/StatusBadge';
import { apiFetch, readApiError } from '@/lib/api';
import { formatIdr } from '@/lib/format';
import { OrderStatus } from '@/lib/types';

interface SummaryBucket {
  revenueIdr: number;
  orderCount: number;
}

interface SummaryData {
  daily: SummaryBucket;
  weekly: SummaryBucket;
  monthly: SummaryBucket;
}

interface TrendPoint {
  label: string;
  revenueIdr: number;
  orderCount: number;
}

interface TopProduct {
  productId: string;
  productName: string;
  quantitySold: number;
  revenueIdr: number;
}

interface LowStockItem {
  id: string;
  sku: string;
  name: string;
  stock: number;
  isAvailable: boolean;
  priceIdr: number;
}

type Period = 'daily' | 'weekly' | 'monthly';

export default function SellerDashboardPage() {
  const [summary, setSummary] = useState<SummaryData | null>(null);
  const [trends, setTrends] = useState<TrendPoint[]>([]);
  const [topProducts, setTopProducts] = useState<TopProduct[]>([]);
  const [lowStock, setLowStock] = useState<LowStockItem[]>([]);
  const [statuses, setStatuses] = useState<Record<string, number>>({});
  const [period, setPeriod] = useState<Period>('daily');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reportMessage, setReportMessage] = useState('');
  const [sendingReport, setSendingReport] = useState(false);

  const loadDashboard = useCallback(async (selectedPeriod: Period) => {
    setLoading(true);
    setError('');
    try {
      const [sumRes, trendRes, topRes, lowRes, statusRes] = await Promise.all([
        apiFetch('/dashboard/summary'),
        apiFetch(`/dashboard/trends?period=${selectedPeriod}`),
        apiFetch('/dashboard/top-products'),
        apiFetch('/dashboard/low-stock'),
        apiFetch('/dashboard/status-breakdown'),
      ]);

      if (!sumRes.ok) {
        throw new Error(await readApiError(sumRes, 'Failed to load dashboard'));
      }

      setSummary((await sumRes.json()) as SummaryData);
      setTrends(trendRes.ok ? ((await trendRes.json()) as TrendPoint[]) : []);
      setTopProducts(topRes.ok ? ((await topRes.json()) as TopProduct[]) : []);
      setLowStock(lowRes.ok ? ((await lowRes.json()) as LowStockItem[]) : []);
      setStatuses(
        statusRes.ok ? ((await statusRes.json()) as Record<string, number>) : {},
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard(period);
  }, [loadDashboard, period]);

  const handleSendWeeklyReport = async () => {
    setError('');
    setReportMessage('');
    setSendingReport(true);
    try {
      const res = await apiFetch('/dashboard/reports/weekly', {
        method: 'POST',
      });
      if (!res.ok) {
        throw new Error(await readApiError(res, 'Failed to send weekly report'));
      }
      const data = (await res.json()) as {
        sent: boolean;
        recipient: string;
      };
      setReportMessage(
        data.sent
          ? `Weekly sales report sent to ${data.recipient}. Check Mailpit at http://localhost:8025.`
          : `Weekly report generated for ${data.recipient}, but SMTP delivery failed (is Mailpit running?).`,
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to send weekly report',
      );
    } finally {
      setSendingReport(false);
    }
  };

  const statusEntries = Object.entries(statuses) as [OrderStatus, number][];

  return (
    <ProtectedRoute roles={['SELLER']}>
      <div className="d-flex justify-content-between align-items-center mb-4">
        <h1 className="h3 mb-0">Seller Dashboard</h1>
        <div className="d-flex gap-2">
          <button
            type="button"
            className="btn btn-sm btn-success"
            disabled={sendingReport}
            onClick={() => void handleSendWeeklyReport()}
          >
            {sendingReport ? 'Sending...' : 'Send Weekly Report'}
          </button>
          <Link href="/seller/orders" className="btn btn-sm btn-outline-primary">
            Manage Orders
          </Link>
          <Link
            href="/seller/products"
            className="btn btn-sm btn-outline-secondary"
          >
            Manage Inventory
          </Link>
        </div>
      </div>

      {reportMessage && (
        <div className="alert alert-success py-2">{reportMessage}</div>
      )}
      {error && <div className="alert alert-danger">{error}</div>}

      {loading && !summary ? (
        <div className="text-center py-5">
          <div className="spinner-border text-primary" role="status" />
        </div>
      ) : (
        <>
          <div className="row g-3 mb-4">
            <div className="col-md-4">
              <div className="card shadow-sm h-100">
                <div className="card-body">
                  <div className="text-muted small text-uppercase">Today</div>
                  <div className="fs-3 fw-bold text-primary">
                    {formatIdr(summary?.daily.revenueIdr ?? 0)}
                  </div>
                  <div className="small text-muted">
                    {summary?.daily.orderCount ?? 0} order(s)
                  </div>
                </div>
              </div>
            </div>
            <div className="col-md-4">
              <div className="card shadow-sm h-100">
                <div className="card-body">
                  <div className="text-muted small text-uppercase">
                    Last 7 Days
                  </div>
                  <div className="fs-3 fw-bold text-success">
                    {formatIdr(summary?.weekly.revenueIdr ?? 0)}
                  </div>
                  <div className="small text-muted">
                    {summary?.weekly.orderCount ?? 0} order(s)
                  </div>
                </div>
              </div>
            </div>
            <div className="col-md-4">
              <div className="card shadow-sm h-100">
                <div className="card-body">
                  <div className="text-muted small text-uppercase">
                    Last 30 Days
                  </div>
                  <div className="fs-3 fw-bold text-dark">
                    {formatIdr(summary?.monthly.revenueIdr ?? 0)}
                  </div>
                  <div className="small text-muted">
                    {summary?.monthly.orderCount ?? 0} order(s)
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="card shadow-sm mb-4">
            <div className="card-body">
              <div className="d-flex justify-content-between align-items-center mb-3">
                <h2 className="h5 mb-0">Sales Trend</h2>
                <div className="btn-group btn-group-sm" role="group">
                  {(['daily', 'weekly', 'monthly'] as Period[]).map((p) => (
                    <button
                      key={p}
                      type="button"
                      className={`btn ${
                        period === p ? 'btn-primary' : 'btn-outline-primary'
                      }`}
                      onClick={() => setPeriod(p)}
                    >
                      {p.charAt(0).toUpperCase() + p.slice(1)}
                    </button>
                  ))}
                </div>
              </div>

              {trends.length === 0 ? (
                <p className="text-muted mb-0">No sales data yet.</p>
              ) : (
                <div style={{ width: '100%', height: 280 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={trends}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="label" />
                      <YAxis
                        tickFormatter={(v) =>
                          `${Math.round(Number(v) / 1000)}k`
                        }
                      />
                      <Tooltip
                        formatter={(value) => [
                          formatIdr(Number(value ?? 0)),
                          'Revenue',
                        ]}
                      />
                      <Bar dataKey="revenueIdr" fill="#0d6efd" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>

          <div className="row g-4">
            <div className="col-lg-5">
              <div className="card shadow-sm h-100">
                <div className="card-body">
                  <h2 className="h5 mb-3">Top-Selling Products</h2>
                  {topProducts.length === 0 ? (
                    <p className="text-muted mb-0">No product sales yet.</p>
                  ) : (
                    <table className="table table-sm align-middle mb-0">
                      <thead className="table-light">
                        <tr>
                          <th>Product</th>
                          <th className="text-center">Sold</th>
                          <th className="text-end">Revenue</th>
                        </tr>
                      </thead>
                      <tbody>
                        {topProducts.map((p) => (
                          <tr key={p.productId}>
                            <td>{p.productName}</td>
                            <td className="text-center">{p.quantitySold}</td>
                            <td className="text-end">
                              {formatIdr(p.revenueIdr)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            </div>

            <div className="col-lg-4">
              <div className="card shadow-sm h-100">
                <div className="card-body">
                  <h2 className="h5 mb-3">Low Stock Alerts (&lt; 10)</h2>
                  {lowStock.length === 0 ? (
                    <p className="text-success mb-0">
                      All products are well stocked.
                    </p>
                  ) : (
                    <ul className="list-group list-group-flush">
                      {lowStock.map((item) => (
                        <li
                          key={item.id}
                          className="list-group-item px-0 d-flex justify-content-between align-items-center"
                        >
                          <div>
                            <div className="fw-semibold">{item.name}</div>
                            <code className="small text-muted">{item.sku}</code>
                          </div>
                          <span
                            className={`badge ${
                              item.stock === 0 || !item.isAvailable
                                ? 'bg-danger'
                                : 'bg-warning text-dark'
                            }`}
                          >
                            {item.isAvailable
                              ? `${item.stock} left`
                              : 'Hidden'}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </div>

            <div className="col-lg-3">
              <div className="card shadow-sm h-100">
                <div className="card-body">
                  <h2 className="h5 mb-3">Order Statuses</h2>
                  <ul className="list-group list-group-flush">
                    {statusEntries.map(([st, count]) => (
                      <li
                        key={st}
                        className="list-group-item px-0 d-flex justify-content-between align-items-center"
                      >
                        <StatusBadge status={st} />
                        <span className="fw-bold">{count}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </ProtectedRoute>
  );
}
