import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { existsSync, mkdirSync, writeFileSync } from 'fs';
import { resolve } from 'path';
import { deflateSync } from 'zlib';

if (existsSync('.env')) {
  process.loadEnvFile('.env');
}

const prisma = new PrismaClient();
const UPLOAD_DIR = resolve(process.env.UPLOAD_DIR || './uploads');

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

/**
 * Generates a simple valid solid-color PNG with a light diagonal band so
 * every seeded product has a real local image file that serves via /upload/:filename.
 */
function createSamplePng(
  filename: string,
  rgb: [number, number, number],
): string {
  mkdirSync(UPLOAD_DIR, { recursive: true });
  const width = 320;
  const height = 240;

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const raw = Buffer.alloc(height * (1 + width * 3));
  for (let y = 0; y < height; y++) {
    const rowOffset = y * (1 + width * 3);
    raw[rowOffset] = 0; // filter type none
    for (let x = 0; x < width; x++) {
      const px = rowOffset + 1 + x * 3;
      const inStripe = Math.abs(x - y * 1.3) < 28;
      const factor = inStripe ? 1.25 : 1;
      raw[px] = Math.min(255, Math.round(rgb[0] * factor));
      raw[px + 1] = Math.min(255, Math.round(rgb[1] * factor));
      raw[px + 2] = Math.min(255, Math.round(rgb[2] * factor));
    }
  }

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const png = Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);

  writeFileSync(resolve(UPLOAD_DIR, filename), png);
  return filename;
}

function daysAgo(days: number): Date {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000);
}

async function main() {
  console.log('Resetting existing demo data...');
  await prisma.orderItem.deleteMany();
  await prisma.order.deleteMany();
  await prisma.cartItem.deleteMany();
  await prisma.productImage.deleteMany();
  await prisma.product.deleteMany();
  await prisma.category.deleteMany();
  await prisma.user.deleteMany();

  const passwordHash = await bcrypt.hash('Password123', 10);

  console.log('Creating 2 sellers and 3 customers...');
  const seller1 = await prisma.user.create({
    data: {
      email: 'seller1@shopdash.local',
      name: 'Nusantara Tech',
      password: passwordHash,
      role: 'SELLER',
    },
  });

  const seller2 = await prisma.user.create({
    data: {
      email: 'seller2@shopdash.local',
      name: 'Karya Living',
      password: passwordHash,
      role: 'SELLER',
    },
  });

  const customer1 = await prisma.user.create({
    data: {
      email: 'andi@shopdash.local',
      name: 'Andi Pratama',
      password: passwordHash,
      role: 'CUSTOMER',
    },
  });

  const customer2 = await prisma.user.create({
    data: {
      email: 'budi@shopdash.local',
      name: 'Budi Santoso',
      password: passwordHash,
      role: 'CUSTOMER',
    },
  });

  const customer3 = await prisma.user.create({
    data: {
      email: 'citra@shopdash.local',
      name: 'Citra Dewi',
      password: passwordHash,
      role: 'CUSTOMER',
    },
  });

  console.log('Creating categories...');
  const electronics = await prisma.category.create({
    data: { name: 'Electronics', slug: 'electronics' },
  });
  const fashion = await prisma.category.create({
    data: { name: 'Fashion', slug: 'fashion' },
  });
  const food = await prisma.category.create({
    data: { name: 'Food & Drink', slug: 'food-drink' },
  });
  const home = await prisma.category.create({
    data: { name: 'Home & Living', slug: 'home-living' },
  });

  console.log('Creating products with local sample images...');
  const productsData: Array<{
    sku: string;
    name: string;
    description: string;
    priceIdr: number;
    stock: number;
    isAvailable: boolean;
    sellerId: string;
    categoryId: string;
    image: string;
    color: [number, number, number];
  }> = [
    {
      sku: 'SKU-ELE-2026-0001AA',
      name: 'Mechanical Keyboard 75%',
      description: 'Hot-swappable tactile switches with aluminum chassis and USB-C.',
      priceIdr: 899000,
      stock: 22,
      isAvailable: true,
      sellerId: seller1.id,
      categoryId: electronics.id,
      image: 'seed-keyboard.png',
      color: [33, 86, 150],
    },
    {
      sku: 'SKU-ELE-2026-0002BB',
      name: 'Wireless Ergonomic Mouse',
      description: 'Silent click mouse with 2.4GHz receiver and rechargeable battery.',
      priceIdr: 349000,
      stock: 6, // low stock
      isAvailable: true,
      sellerId: seller1.id,
      categoryId: electronics.id,
      image: 'seed-mouse.png',
      color: [56, 118, 178],
    },
    {
      sku: 'SKU-ELE-2026-0003CC',
      name: 'USB-C 7-in-1 Hub',
      description: 'HDMI 4K, PD 100W pass-through, SD/microSD reader, and USB 3.0 ports.',
      priceIdr: 425000,
      stock: 0, // out of stock
      isAvailable: true,
      sellerId: seller1.id,
      categoryId: electronics.id,
      image: 'seed-hub.png',
      color: [79, 98, 128],
    },
    {
      sku: 'SKU-ELE-2026-0004DD',
      name: 'LED Monitor Light Bar',
      description: 'Asymmetric desk lighting to reduce screen glare during late coding.',
      priceIdr: 550000,
      stock: 15,
      isAvailable: true,
      sellerId: seller1.id,
      categoryId: electronics.id,
      image: 'seed-lightbar.png',
      color: [45, 65, 110],
    },
    {
      sku: 'SKU-ELE-2026-0005EE',
      name: 'Noise Cancelling Headphones',
      description: 'Over-ear wireless headphones with 30-hour battery life.',
      priceIdr: 1450000,
      stock: 4, // low stock
      isAvailable: true,
      sellerId: seller1.id,
      categoryId: electronics.id,
      image: 'seed-headphones.png',
      color: [70, 50, 120],
    },
    {
      sku: 'SKU-FAS-2026-0006FF',
      name: 'Canvas Chore Jacket',
      description: 'Heavyweight cotton twill jacket suitable for daily campus wear.',
      priceIdr: 475000,
      stock: 18,
      isAvailable: true,
      sellerId: seller2.id,
      categoryId: fashion.id,
      image: 'seed-jacket.png',
      color: [148, 92, 58],
    },
    {
      sku: 'SKU-FAS-2026-0007GG',
      name: 'Minimalist Leather Tote',
      description: 'Everyday tote bag with padded 14-inch laptop sleeve.',
      priceIdr: 620000,
      stock: 5, // low stock
      isAvailable: true,
      sellerId: seller2.id,
      categoryId: fashion.id,
      image: 'seed-tote.png',
      color: [120, 74, 52],
    },
    {
      sku: 'SKU-FOO-2026-0008HH',
      name: 'Gayo Arabica Coffee Beans',
      description: 'Single-origin 250g whole bean coffee roasted medium-dark.',
      priceIdr: 95000,
      stock: 40,
      isAvailable: true,
      sellerId: seller2.id,
      categoryId: food.id,
      image: 'seed-coffee.png',
      color: [96, 62, 42],
    },
    {
      sku: 'SKU-HOM-2026-0009II',
      name: 'Ceramic Pour-Over Dripper',
      description: 'Handmade V60-style ceramic coffee dripper with wooden base.',
      priceIdr: 185000,
      stock: 12,
      isAvailable: true,
      sellerId: seller2.id,
      categoryId: home.id,
      image: 'seed-dripper.png',
      color: [72, 130, 110],
    },
    {
      sku: 'SKU-HOM-2026-0010JJ',
      name: 'Linen Desk Organizer',
      description: 'Foldable multi-compartment storage box for cables and stationery.',
      priceIdr: 135000,
      stock: 0, // out of stock
      isAvailable: false, // explicitly hidden
      sellerId: seller2.id,
      categoryId: home.id,
      image: 'seed-organizer.png',
      color: [110, 128, 108],
    },
  ];

  const createdProducts = new Map<string, { id: string; name: string; priceIdr: number; sellerId: string }>();
  for (const p of productsData) {
    const filename = createSamplePng(p.image, p.color);
    const created = await prisma.product.create({
      data: {
        sku: p.sku,
        name: p.name,
        description: p.description,
        priceIdr: p.priceIdr,
        stock: p.stock,
        isAvailable: p.isAvailable,
        sellerId: p.sellerId,
        categoryId: p.categoryId,
        images: {
          create: {
            filename,
            sortOrder: 0,
          },
        },
      },
    });
    createdProducts.set(p.sku, created);
  }

  console.log('Creating historical orders across all statuses over the past 3 months...');
  const seedOrders: Array<{
    orderNumber: string;
    customerId: string;
    sellerId: string;
    status: string;
    daysAgo: number;
    address: string;
    items: Array<{ sku: string; qty: number }>;
  }> = [
    // Seller 1 orders across all 5 statuses & past ~90 days
    {
      orderNumber: 'ORD-SEED-1001',
      customerId: customer1.id,
      sellerId: seller1.id,
      status: 'DELIVERED',
      daysAgo: 82,
      address: 'Jl. Teknik Kimia No. 12, Sukolilo, Surabaya',
      items: [{ sku: 'SKU-ELE-2026-0001AA', qty: 1 }],
    },
    {
      orderNumber: 'ORD-SEED-1002',
      customerId: customer2.id,
      sellerId: seller1.id,
      status: 'DELIVERED',
      daysAgo: 55,
      address: 'Jl. Raya Darmo No. 45, Surabaya',
      items: [
        { sku: 'SKU-ELE-2026-0002BB', qty: 2 },
        { sku: 'SKU-ELE-2026-0004DD', qty: 1 },
      ],
    },
    {
      orderNumber: 'ORD-SEED-1003',
      customerId: customer3.id,
      sellerId: seller1.id,
      status: 'CANCELLED',
      daysAgo: 40,
      address: 'Jl. Pemuda No. 88, Surabaya',
      items: [{ sku: 'SKU-ELE-2026-0005EE', qty: 1 }],
    },
    {
      orderNumber: 'ORD-SEED-1004',
      customerId: customer1.id,
      sellerId: seller1.id,
      status: 'DELIVERED',
      daysAgo: 21,
      address: 'Jl. Teknik Kimia No. 12, Sukolilo, Surabaya',
      items: [{ sku: 'SKU-ELE-2026-0005EE', qty: 1 }],
    },
    {
      orderNumber: 'ORD-SEED-1005',
      customerId: customer2.id,
      sellerId: seller1.id,
      status: 'SHIPPED',
      daysAgo: 6,
      address: 'Jl. Raya Darmo No. 45, Surabaya',
      items: [{ sku: 'SKU-ELE-2026-0001AA', qty: 2 }],
    },
    {
      orderNumber: 'ORD-SEED-1006',
      customerId: customer3.id,
      sellerId: seller1.id,
      status: 'PROCESSING',
      daysAgo: 2,
      address: 'Jl. Pemuda No. 88, Surabaya',
      items: [{ sku: 'SKU-ELE-2026-0004DD', qty: 1 }],
    },
    {
      orderNumber: 'ORD-SEED-1007',
      customerId: customer1.id,
      sellerId: seller1.id,
      status: 'PENDING',
      daysAgo: 0,
      address: 'Jl. Teknik Kimia No. 12, Sukolilo, Surabaya',
      items: [{ sku: 'SKU-ELE-2026-0002BB', qty: 1 }],
    },

    // Seller 2 orders across all 5 statuses & past ~90 days
    {
      orderNumber: 'ORD-SEED-2001',
      customerId: customer2.id,
      sellerId: seller2.id,
      status: 'DELIVERED',
      daysAgo: 74,
      address: 'Jl. Raya Darmo No. 45, Surabaya',
      items: [{ sku: 'SKU-FAS-2026-0006FF', qty: 1 }],
    },
    {
      orderNumber: 'ORD-SEED-2002',
      customerId: customer3.id,
      sellerId: seller2.id,
      status: 'DELIVERED',
      daysAgo: 35,
      address: 'Jl. Pemuda No. 88, Surabaya',
      items: [
        { sku: 'SKU-FOO-2026-0008HH', qty: 3 },
        { sku: 'SKU-HOM-2026-0009II', qty: 1 },
      ],
    },
    {
      orderNumber: 'ORD-SEED-2003',
      customerId: customer1.id,
      sellerId: seller2.id,
      status: 'SHIPPED',
      daysAgo: 10,
      address: 'Jl. Teknik Kimia No. 12, Sukolilo, Surabaya',
      items: [{ sku: 'SKU-FAS-2026-0007GG', qty: 1 }],
    },
    {
      orderNumber: 'ORD-SEED-2004',
      customerId: customer2.id,
      sellerId: seller2.id,
      status: 'PROCESSING',
      daysAgo: 3,
      address: 'Jl. Raya Darmo No. 45, Surabaya',
      items: [{ sku: 'SKU-FOO-2026-0008HH', qty: 2 }],
    },
    {
      orderNumber: 'ORD-SEED-2005',
      customerId: customer3.id,
      sellerId: seller2.id,
      status: 'CANCELLED',
      daysAgo: 14,
      address: 'Jl. Pemuda No. 88, Surabaya',
      items: [{ sku: 'SKU-FAS-2026-0006FF', qty: 1 }],
    },
    {
      orderNumber: 'ORD-SEED-2006',
      customerId: customer1.id,
      sellerId: seller2.id,
      status: 'PENDING',
      daysAgo: 0,
      address: 'Jl. Teknik Kimia No. 12, Sukolilo, Surabaya',
      items: [{ sku: 'SKU-HOM-2026-0009II', qty: 1 }],
    },
  ];

  for (const ord of seedOrders) {
    const resolvedItems = ord.items.map((item) => {
      const prod = createdProducts.get(item.sku)!;
      return {
        productId: prod.id,
        productName: prod.name,
        priceAtPurchase: prod.priceIdr,
        quantity: item.qty,
      };
    });

    const totalIdr = resolvedItems.reduce(
      (sum, i) => sum + i.priceAtPurchase * i.quantity,
      0,
    );
    const timestamp = daysAgo(ord.daysAgo);

    await prisma.order.create({
      data: {
        orderNumber: ord.orderNumber,
        customerId: ord.customerId,
        sellerId: ord.sellerId,
        status: ord.status,
        totalIdr,
        shippingAddress: ord.address,
        createdAt: timestamp,
        updatedAt: timestamp,
        items: { create: resolvedItems },
      },
    });
  }

  console.log('Seed complete!');
  console.log('Accounts (password for all: Password123):');
  console.log('  SELLER   : seller1@shopdash.local (Nusantara Tech)');
  console.log('  SELLER   : seller2@shopdash.local (Karya Living)');
  console.log('  CUSTOMER : andi@shopdash.local');
  console.log('  CUSTOMER : budi@shopdash.local');
  console.log('  CUSTOMER : citra@shopdash.local');
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
