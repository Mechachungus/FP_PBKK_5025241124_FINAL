export type UserRole = 'SELLER' | 'CUSTOMER';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
}

export interface ProductImage {
  id: string;
  filename: string;
  sortOrder: number;
}

export interface Product {
  id: string;
  sku: string;
  name: string;
  description: string;
  priceIdr: number;
  stock: number;
  isAvailable: boolean;
  available: boolean;
  sellerId: string;
  seller: { id: string; name: string };
  categoryId: string;
  category: Category;
  images: ProductImage[];
  unitsSold?: number;
  createdAt: string;
  updatedAt: string;
}

export interface PaginatedResponse<T> {
  items: T[];
  meta: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}

export interface CartItem {
  id: string;
  productId: string;
  quantity: number;
  subtotalIdr: number;
  product: Product;
}

export interface CartResponse {
  items: CartItem[];
  totalIdr: number;
  itemCount: number;
}

export type OrderStatus =
  | 'PENDING'
  | 'PROCESSING'
  | 'SHIPPED'
  | 'DELIVERED'
  | 'CANCELLED';

export interface OrderItem {
  id: string;
  productId: string;
  productName: string;
  priceAtPurchase: number;
  quantity: number;
}

export interface Order {
  id: string;
  orderNumber: string;
  customerId: string;
  customer: { id: string; name: string; email: string };
  sellerId: string;
  seller: { id: string; name: string; email: string };
  status: OrderStatus;
  totalIdr: number;
  shippingAddress: string;
  items: OrderItem[];
  createdAt: string;
  updatedAt: string;
}
