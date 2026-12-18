function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatRp(amount: number): string {
  return `Rp ${Math.round(amount).toLocaleString('id-ID')}`;
}

export interface EmailOrderItem {
  productName: string;
  priceAtPurchase: number;
  quantity: number;
}

export interface OrderEmailData {
  orderNumber: string;
  customerName: string;
  sellerName: string;
  totalIdr: number;
  status: string;
  shippingAddress: string;
  items: EmailOrderItem[];
}

function renderItemsTable(items: EmailOrderItem[]): string {
  const rows = items
    .map(
      (item) =>
        `<tr>
          <td style="padding:6px;border-bottom:1px solid #eee">${escapeHtml(item.productName)}</td>
          <td style="padding:6px;border-bottom:1px solid #eee;text-align:center">${item.quantity}</td>
          <td style="padding:6px;border-bottom:1px solid #eee;text-align:right">${formatRp(item.priceAtPurchase * item.quantity)}</td>
        </tr>`,
    )
    .join('');

  return `<table style="width:100%;border-collapse:collapse;margin:12px 0">
    <thead>
      <tr style="background:#f8f9fa">
        <th style="padding:6px;text-align:left">Product</th>
        <th style="padding:6px;text-align:center">Qty</th>
        <th style="padding:6px;text-align:right">Subtotal</th>
      </tr>
    </thead>
    <tbody>${rows}</tbody>
  </table>`;
}

export function buildOrderConfirmationEmail(data: OrderEmailData) {
  return {
    subject: `Order Confirmation — ${data.orderNumber}`,
    text: `Hi ${data.customerName}, your order ${data.orderNumber} from ${data.sellerName} has been placed. Total: ${formatRp(data.totalIdr)}.`,
    html: `<h2>Order Confirmed</h2>
      <p>Hi ${escapeHtml(data.customerName)},</p>
      <p>Thank you for your order <strong>${escapeHtml(data.orderNumber)}</strong> from <strong>${escapeHtml(data.sellerName)}</strong>.</p>
      ${renderItemsTable(data.items)}
      <p><strong>Total:</strong> ${formatRp(data.totalIdr)}</p>
      <p><strong>Shipping Address:</strong> ${escapeHtml(data.shippingAddress)}</p>
      <p>Status: <strong>${escapeHtml(data.status)}</strong></p>`,
  };
}

export function buildNewOrderAlertEmail(data: OrderEmailData) {
  return {
    subject: `New Order Received — ${data.orderNumber}`,
    text: `Hi ${data.sellerName}, you received a new order ${data.orderNumber} from ${data.customerName}. Total: ${formatRp(data.totalIdr)}.`,
    html: `<h2>New Order Received</h2>
      <p>Hi ${escapeHtml(data.sellerName)},</p>
      <p>You have a new order <strong>${escapeHtml(data.orderNumber)}</strong> from <strong>${escapeHtml(data.customerName)}</strong>.</p>
      ${renderItemsTable(data.items)}
      <p><strong>Total:</strong> ${formatRp(data.totalIdr)}</p>
      <p><strong>Ship To:</strong> ${escapeHtml(data.shippingAddress)}</p>`,
  };
}

export function buildOrderStatusUpdateEmail(data: OrderEmailData) {
  return {
    subject: `Order ${data.orderNumber} Status: ${data.status}`,
    text: `Hi ${data.customerName}, your order ${data.orderNumber} status is now ${data.status}.`,
    html: `<h2>Order Status Updated</h2>
      <p>Hi ${escapeHtml(data.customerName)},</p>
      <p>Your order <strong>${escapeHtml(data.orderNumber)}</strong> from <strong>${escapeHtml(data.sellerName)}</strong> is now <strong>${escapeHtml(data.status)}</strong>.</p>
      <p><strong>Total:</strong> ${formatRp(data.totalIdr)}</p>`,
  };
}

export function buildLowStockAlertEmail(data: {
  sellerName: string;
  productName: string;
  sku: string;
  stock: number;
}) {
  return {
    subject: `Low Stock Alert — ${data.productName} (${data.stock} left)`,
    text: `Hi ${data.sellerName}, stock for ${data.productName} (${data.sku}) is low: ${data.stock} unit(s) remaining.`,
    html: `<h2>Low Stock Warning</h2>
      <p>Hi ${escapeHtml(data.sellerName)},</p>
      <p>Your product <strong>${escapeHtml(data.productName)}</strong> (SKU: <code>${escapeHtml(data.sku)}</code>) is running low on stock.</p>
      <p><strong>Remaining stock:</strong> ${data.stock} unit(s)</p>
      <p>Please restock soon to avoid missing orders.</p>`,
  };
}

export function buildWeeklySalesReportEmail(data: {
  sellerName: string;
  periodStart: string;
  periodEnd: string;
  orderCount: number;
  revenueIdr: number;
  lowStockCount: number;
  topProducts: { productName: string; quantitySold: number }[];
}) {
  const topList =
    data.topProducts.length === 0
      ? '<p>No products sold this week.</p>'
      : `<ul>${data.topProducts
          .map(
            (p) =>
              `<li>${escapeHtml(p.productName)} — ${p.quantitySold} unit(s)</li>`,
          )
          .join('')}</ul>`;

  return {
    subject: `Weekly Sales Report (${data.periodStart} to ${data.periodEnd})`,
    text: `Hi ${data.sellerName}, weekly summary: ${data.orderCount} orders, ${formatRp(data.revenueIdr)} revenue, ${data.lowStockCount} low-stock item(s).`,
    html: `<h2>Weekly Sales Report</h2>
      <p>Hi ${escapeHtml(data.sellerName)},</p>
      <p>Period: <strong>${escapeHtml(data.periodStart)}</strong> to <strong>${escapeHtml(data.periodEnd)}</strong></p>
      <ul>
        <li><strong>Orders:</strong> ${data.orderCount}</li>
        <li><strong>Revenue:</strong> ${formatRp(data.revenueIdr)}</li>
        <li><strong>Low-stock items (&lt; 10 units):</strong> ${data.lowStockCount}</li>
      </ul>
      <h3>Top Products</h3>
      ${topList}`,
  };
}
