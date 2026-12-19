import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { ProtectedRoute } from '@/components/ProtectedRoute';
import { apiFetch, readApiError } from '@/lib/api';
import { formatIdr, getImageUrl } from '@/lib/format';
import { Product } from '@/lib/types';

export default function SellerProductsPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [stockDrafts, setStockDrafts] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadMine = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch('/products/mine');
      if (!res.ok) {
        throw new Error(await readApiError(res, 'Failed to load products'));
      }
      const data = (await res.json()) as Product[];
      setProducts(data);
      const drafts: Record<string, string> = {};
      for (const p of data) {
        drafts[p.id] = String(p.stock);
      }
      setStockDrafts(drafts);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load products');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMine();
  }, [loadMine]);

  const handleSaveStock = async (product: Product) => {
    const raw = stockDrafts[product.id];
    const parsed = Number(raw);
    if (!Number.isInteger(parsed) || parsed < 0) {
      setError('Stock must be a whole number (0 or greater).');
      return;
    }

    setError('');
    setMessage('');
    setBusyId(product.id);
    try {
      const res = await apiFetch(`/products/${product.id}/stock`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stock: parsed }),
      });
      if (!res.ok) {
        throw new Error(await readApiError(res, 'Failed to update stock'));
      }
      const updated = (await res.json()) as Product;
      setProducts((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item)),
      );
      setStockDrafts((prev) => ({ ...prev, [updated.id]: String(updated.stock) }));
      setMessage(
        updated.stock < 10
          ? `Updated stock for "${updated.name}" to ${updated.stock}. Low-stock alert sent.`
          : `Updated stock for "${updated.name}" to ${updated.stock}.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update stock');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleAvailability = async (product: Product) => {
    setError('');
    setMessage('');
    setBusyId(product.id);
    try {
      const res = await apiFetch(`/products/${product.id}/stock`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isAvailable: !product.isAvailable }),
      });
      if (!res.ok) {
        throw new Error(await readApiError(res, 'Failed to update availability'));
      }
      const updated = (await res.json()) as Product;
      setProducts((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item)),
      );
      setMessage(
        updated.isAvailable
          ? `"${updated.name}" is now enabled.`
          : `"${updated.name}" marked as out of stock / hidden.`,
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to update availability',
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string, name: string) => {
    if (!window.confirm(`Delete "${name}"? Existing orders will be kept.`)) {
      return;
    }

    const res = await apiFetch(`/products/${id}`, { method: 'DELETE' });
    if (!res.ok) {
      setError(await readApiError(res, 'Failed to delete product'));
      return;
    }
    void loadMine();
  };

  const lowStockCount = products.filter((p) => p.stock < 10).length;

  return (
    <ProtectedRoute roles={['SELLER']}>
      <div className="d-flex justify-content-between align-items-center mb-3">
        <h1 className="h3 mb-0">My Products & Inventory</h1>
        <Link href="/seller/products/new" className="btn btn-success">
          + New Product
        </Link>
      </div>

      {lowStockCount > 0 && (
        <div className="alert alert-warning py-2">
          <strong>Low Stock Alert:</strong> {lowStockCount} product(s) have
          fewer than 10 units remaining.
        </div>
      )}

      {message && <div className="alert alert-success py-2">{message}</div>}
      {error && <div className="alert alert-danger">{error}</div>}

      {loading ? (
        <div className="text-center py-5">
          <div className="spinner-border text-primary" role="status" />
        </div>
      ) : products.length === 0 ? (
        <div className="alert alert-info">
          You have not added any products yet.
        </div>
      ) : (
        <div className="table-responsive bg-white rounded shadow-sm">
          <table className="table table-hover align-middle mb-0">
            <thead className="table-light">
              <tr>
                <th>Image</th>
                <th>Product</th>
                <th>SKU</th>
                <th>Price</th>
                <th style={{ width: 190 }}>Stock</th>
                <th>Status</th>
                <th className="text-end">Actions</th>
              </tr>
            </thead>
            <tbody>
              {products.map((product) => {
                const busy = busyId === product.id;
                return (
                  <tr key={product.id}>
                    <td style={{ width: 64 }}>
                      {product.images[0] ? (
                        <img
                          src={getImageUrl(product.images[0].filename)}
                          alt={product.name}
                          className="rounded"
                          style={{ width: 48, height: 48, objectFit: 'cover' }}
                        />
                      ) : (
                        <div
                          className="rounded bg-light text-muted small d-flex align-items-center justify-content-center"
                          style={{ width: 48, height: 48 }}
                        >
                          N/A
                        </div>
                      )}
                    </td>
                    <td>
                      <Link
                        href={`/products/${product.id}`}
                        className="fw-semibold text-decoration-none"
                      >
                        {product.name}
                      </Link>
                      <div className="text-muted small">
                        {product.category.name}
                      </div>
                    </td>
                    <td>
                      <code className="small">{product.sku}</code>
                    </td>
                    <td>{formatIdr(product.priceIdr)}</td>
                    <td>
                      <div className="input-group input-group-sm">
                        <input
                          type="number"
                          min={0}
                          step={1}
                          className="form-control"
                          value={stockDrafts[product.id] ?? String(product.stock)}
                          onChange={(e) =>
                            setStockDrafts((prev) => ({
                              ...prev,
                              [product.id]: e.target.value,
                            }))
                          }
                          disabled={busy}
                        />
                        <button
                          type="button"
                          className="btn btn-outline-primary"
                          disabled={busy}
                          onClick={() => void handleSaveStock(product)}
                        >
                          Save
                        </button>
                      </div>
                      {product.stock < 10 && (
                        <span className="badge bg-warning text-dark mt-1">
                          Low stock ({product.stock})
                        </span>
                      )}
                    </td>
                    <td>
                      {product.available ? (
                        <span className="badge bg-success">Available</span>
                      ) : (
                        <span className="badge bg-secondary">
                          {product.isAvailable ? 'Out of stock' : 'Hidden'}
                        </span>
                      )}
                    </td>
                    <td className="text-end text-nowrap">
                      <button
                        type="button"
                        className={`btn btn-sm me-2 ${
                          product.isAvailable
                            ? 'btn-outline-warning'
                            : 'btn-outline-success'
                        }`}
                        disabled={busy}
                        onClick={() => void handleToggleAvailability(product)}
                      >
                        {product.isAvailable ? 'Mark Out' : 'Enable'}
                      </button>
                      <Link
                        href={`/seller/products/${product.id}/edit`}
                        className="btn btn-sm btn-outline-primary me-2"
                      >
                        Edit
                      </Link>
                      <button
                        type="button"
                        className="btn btn-sm btn-outline-danger"
                        disabled={busy}
                        onClick={() =>
                          void handleDelete(product.id, product.name)
                        }
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </ProtectedRoute>
  );
}
