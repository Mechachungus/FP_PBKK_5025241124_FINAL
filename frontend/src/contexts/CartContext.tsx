import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import { apiFetch, readApiError } from '@/lib/api';
import { CartResponse } from '@/lib/types';
import { useAuth } from './AuthContext';

interface CartContextValue {
  cart: CartResponse;
  loading: boolean;
  refreshCart: () => Promise<void>;
  addToCart: (productId: string, quantity: number) => Promise<void>;
  updateItemQuantity: (productId: string, quantity: number) => Promise<void>;
  removeItem: (productId: string) => Promise<void>;
  clearCart: () => Promise<void>;
}

const EMPTY_CART: CartResponse = {
  items: [],
  totalIdr: 0,
  itemCount: 0,
};

const CartContext = createContext<CartContextValue | undefined>(undefined);

export function CartProvider({ children }: { children: ReactNode }) {
  const { user, loading: authLoading } = useAuth();
  const [cart, setCart] = useState<CartResponse>(EMPTY_CART);
  const [loading, setLoading] = useState(false);

  const refreshCart = useCallback(async () => {
    if (!user || user.role !== 'CUSTOMER') {
      setCart(EMPTY_CART);
      return;
    }

    setLoading(true);
    try {
      const res = await apiFetch('/cart');
      if (res.ok) {
        setCart((await res.json()) as CartResponse);
      }
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (authLoading) return;
    void refreshCart();
  }, [authLoading, refreshCart]);

  const addToCart = async (productId: string, quantity: number) => {
    const res = await apiFetch('/cart/items', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ productId, quantity }),
    });

    if (!res.ok) {
      throw new Error(await readApiError(res, 'Failed to add item to cart'));
    }

    setCart((await res.json()) as CartResponse);
  };

  const updateItemQuantity = async (productId: string, quantity: number) => {
    const res = await apiFetch(`/cart/items/${productId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ quantity }),
    });

    if (!res.ok) {
      throw new Error(await readApiError(res, 'Failed to update cart item'));
    }

    setCart((await res.json()) as CartResponse);
  };

  const removeItem = async (productId: string) => {
    const res = await apiFetch(`/cart/items/${productId}`, {
      method: 'DELETE',
    });

    if (!res.ok) {
      throw new Error(await readApiError(res, 'Failed to remove cart item'));
    }

    setCart((await res.json()) as CartResponse);
  };

  const clearCart = async () => {
    const res = await apiFetch('/cart', { method: 'DELETE' });
    if (!res.ok) {
      throw new Error(await readApiError(res, 'Failed to clear cart'));
    }
    setCart((await res.json()) as CartResponse);
  };

  return (
    <CartContext.Provider
      value={{
        cart,
        loading,
        refreshCart,
        addToCart,
        updateItemQuantity,
        removeItem,
        clearCart,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) {
    throw new Error('useCart must be used inside CartProvider');
  }
  return ctx;
}
