import Link from 'next/link';
import { useRouter } from 'next/router';
import { useAuth } from '@/contexts/AuthContext';
import { useCart } from '@/contexts/CartContext';

export function Navbar() {
  const { user, logout, loading } = useAuth();
  const { cart } = useCart();
  const router = useRouter();

  const handleLogout = async () => {
    await logout();
    void router.push('/auth/login');
  };

  return (
    <nav className="navbar navbar-expand-lg navbar-dark bg-dark mb-4">
      <div className="container">
        <Link href="/" className="navbar-brand fw-bold">
          ShopDash
        </Link>

        <div className="d-flex align-items-center gap-3 ms-auto">
          <Link href="/" className="nav-link text-light">
            Browse
          </Link>

          {user?.role === 'CUSTOMER' && (
            <>
              <Link href="/orders" className="nav-link text-light">
                My Orders
              </Link>
              <Link href="/cart" className="btn btn-sm btn-outline-warning">
                Cart{' '}
                {cart.itemCount > 0 && (
                  <span className="badge bg-warning text-dark ms-1">
                    {cart.itemCount}
                  </span>
                )}
              </Link>
            </>
          )}

          {user?.role === 'SELLER' && (
            <>
              <Link href="/seller/dashboard" className="nav-link text-light">
                Dashboard
              </Link>
              <Link href="/seller/products" className="nav-link text-light">
                My Products
              </Link>
              <Link href="/seller/orders" className="nav-link text-light">
                Orders
              </Link>
              <Link href="/seller/products/new" className="btn btn-sm btn-success">
                + New Product
              </Link>
            </>
          )}

          {!loading && user && (
            <div className="d-flex align-items-center gap-2">
              <span className="text-light small">
                {user.name}{' '}
                <span className="badge bg-secondary">{user.role}</span>
              </span>
              <button
                type="button"
                className="btn btn-sm btn-outline-light"
                onClick={() => void handleLogout()}
              >
                Logout
              </button>
            </div>
          )}

          {!loading && !user && (
            <div className="d-flex gap-2">
              <Link href="/auth/login" className="btn btn-sm btn-outline-light">
                Login
              </Link>
              <Link href="/auth/register" className="btn btn-sm btn-primary">
                Register
              </Link>
            </div>
          )}
        </div>
      </div>
    </nav>
  );
}
