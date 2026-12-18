import Link from 'next/link';
import { FormEvent, useState } from 'react';
import { ProtectedRoute } from '@/components/ProtectedRoute';
import { useCart } from '@/contexts/CartContext';
import { apiFetch, readApiError } from '@/lib/api';
import { formatIdr, getImageUrl } from '@/lib/format';
import { Order } from '@/lib/types';

export default function CartPage() {
  const {
    cart,
    loading,
    refreshCart,
    updateItemQuantity,
    removeItem,
    clearCart,
  } = useCart();
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [shippingAddress, setShippingAddress] = useState('');
  const [checkingOut, setCheckingOut] = useState(false);
  const [placedOrders, setPlacedOrders] = useState<Order[]>([]);

  const handleQtyChange = async (productId: string, nextQty: number) => {
    if (nextQty < 1) return;
    setError('');
    setBusyId(productId);
    try {
      await updateItemQuantity(productId, nextQty);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update quantity');
    } finally {
      setBusyId(null);
    }
  };

  const handleRemove = async (productId: string) => {
    setError('');
    setBusyId(productId);
    try {
      await removeItem(productId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove item');
    } finally {
      setBusyId(null);
    }
  };

  const handleClear = async () => {
    if (!window.confirm('Clear all items from your cart?')) return;
    setError('');
    try {
      await clearCart();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to clear cart');
    }
  };

  const handleCheckout = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setCheckingOut(true);

    try {
      const res = await apiFetch('/orders/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ shippingAddress }),
      });

      if (!res.ok) {
        throw new Error(await readApiError(res, 'Checkout failed'));
      }

      const data = (await res.json()) as { orders: Order[] };
      setPlacedOrders(data.orders);
      setShippingAddress('');
      await refreshCart();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Checkout failed');
    } finally {
      setCheckingOut(false);
    }
  };

  return (
    <ProtectedRoute roles={['CUSTOMER']}>
      <div className="d-flex justify-content-between align-items-center mb-3">
        <h1 className="h3 mb-0">Shopping Cart</h1>
        {cart.items.length > 0 && (
          <button
            type="button"
            className="btn btn-sm btn-outline-danger"
            onClick={() => void handleClear()}
          >
            Clear Cart
          </button>
        )}
      </div>

      {error && <div className="alert alert-danger">{error}</div>}

      {placedOrders.length > 0 && (
        <div className="alert alert-success">
          <h2 className="h5 alert-heading">Order placed successfully!</h2>
          <p className="mb-2">
            Created {placedOrders.length} order(s) (split by seller):
          </p>
          <ul className="mb-2">
            {placedOrders.map((order) => (
              <li key={order.id}>
                <Link href={`/orders/${order.id}`} className="alert-link">
                  <strong>{order.orderNumber}</strong>
                </Link>{' '}
                — {order.seller.name} — {formatIdr(order.totalIdr)} (
                {order.status})
              </li>
            ))}
          </ul>
          <Link href="/orders" className="btn btn-sm btn-success me-2">
            View My Orders
          </Link>
          <Link href="/" className="btn btn-sm btn-outline-success">
            Continue Shopping
          </Link>
        </div>
      )}

      {loading ? (
        <div className="text-center py-5">
          <div className="spinner-border text-primary" role="status" />
        </div>
      ) : cart.items.length === 0 ? (
        placedOrders.length === 0 ? (
          <div className="card shadow-sm">
            <div className="card-body text-center py-5">
              <p className="text-muted mb-3">Your cart is empty.</p>
              <Link href="/" className="btn btn-primary">
                Browse Products
              </Link>
            </div>
          </div>
        ) : null
      ) : (
        <div className="row g-4">
          <div className="col-lg-8">
            <div className="table-responsive bg-white rounded shadow-sm">
              <table className="table align-middle mb-0">
                <thead className="table-light">
                  <tr>
                    <th>Product</th>
                    <th>Price</th>
                    <th style={{ width: 140 }}>Quantity</th>
                    <th>Subtotal</th>
                    <th className="text-end">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {cart.items.map((item) => {
                    const thumb = item.product.images[0];
                    const busy = busyId === item.productId;
                    return (
                      <tr key={item.id}>
                        <td>
                          <div className="d-flex align-items-center gap-3">
                            {thumb ? (
                              <img
                                src={getImageUrl(thumb.filename)}
                                alt={item.product.name}
                                className="rounded border"
                                style={{
                                  width: 56,
                                  height: 56,
                                  objectFit: 'cover',
                                }}
                              />
                            ) : (
                              <div
                                className="rounded bg-light text-muted small d-flex align-items-center justify-content-center border"
                                style={{ width: 56, height: 56 }}
                              >
                                N/A
                              </div>
                            )}
                            <div>
                              <Link
                                href={`/products/${item.product.id}`}
                                className="fw-semibold text-decoration-none"
                              >
                                {item.product.name}
                              </Link>
                              <div className="text-muted small">
                                Seller: {item.product.seller.name} · Stock:{' '}
                                {item.product.stock}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td>{formatIdr(item.product.priceIdr)}</td>
                        <td>
                          <div className="input-group input-group-sm">
                            <button
                              type="button"
                              className="btn btn-outline-secondary"
                              disabled={busy || item.quantity <= 1}
                              onClick={() =>
                                void handleQtyChange(
                                  item.productId,
                                  item.quantity - 1,
                                )
                              }
                            >
                              -
                            </button>
                            <input
                              type="text"
                              className="form-control text-center"
                              readOnly
                              value={item.quantity}
                            />
                            <button
                              type="button"
                              className="btn btn-outline-secondary"
                              disabled={busy || item.quantity >= item.product.stock}
                              onClick={() =>
                                void handleQtyChange(
                                  item.productId,
                                  item.quantity + 1,
                                )
                              }
                            >
                              +
                            </button>
                          </div>
                        </td>
                        <td className="fw-semibold">
                          {formatIdr(item.subtotalIdr)}
                        </td>
                        <td className="text-end">
                          <button
                            type="button"
                            className="btn btn-sm btn-outline-danger"
                            disabled={busy}
                            onClick={() => void handleRemove(item.productId)}
                          >
                            Remove
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="col-lg-4">
            <div className="card shadow-sm">
              <div className="card-body">
                <h2 className="h5 mb-3">Checkout</h2>
                <div className="d-flex justify-content-between mb-2">
                  <span className="text-muted">Items ({cart.itemCount})</span>
                  <span>{formatIdr(cart.totalIdr)}</span>
                </div>
                <hr />
                <div className="d-flex justify-content-between fw-bold fs-5 mb-3">
                  <span>Total</span>
                  <span className="text-primary">{formatIdr(cart.totalIdr)}</span>
                </div>

                <form onSubmit={(e) => void handleCheckout(e)}>
                  <div className="mb-3">
                    <label htmlFor="shippingAddress" className="form-label">
                      Shipping Address
                    </label>
                    <textarea
                      id="shippingAddress"
                      className="form-control"
                      rows={3}
                      placeholder="Street, city, postal code..."
                      value={shippingAddress}
                      onChange={(e) => setShippingAddress(e.target.value)}
                      minLength={10}
                      required
                    />
                  </div>
                  <button
                    type="submit"
                    className="btn btn-success w-100"
                    disabled={checkingOut}
                  >
                    {checkingOut ? 'Placing Order...' : 'Place Order'}
                  </button>
                  <div className="form-text mt-2">
                    Items from different sellers will create separate orders.
                  </div>
                </form>
              </div>
            </div>
          </div>
        </div>
      )}
    </ProtectedRoute>
  );
}
