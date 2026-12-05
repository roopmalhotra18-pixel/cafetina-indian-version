import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { createInitialDatabase, INITIAL_MENU } from './src/data/seedData.ts';
import type {
  CrmDatabase,
  CustomerRecord,
  DashboardAnalytics,
  EnquiryRecord,
  FeedbackRecord,
  MenuItem,
  OrderItemLine,
  OrderRecord,
  OrderStatus,
  PaymentRecord,
  ReservationRecord,
  StaffRecord,
} from './src/types/cafetina.ts';

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.resolve(DATA_DIR, 'cafetina-crm.json');
const SHEETS_CONFIG_FILE = path.resolve(DATA_DIR, 'sheets-config.json');
const IS_PROD = process.env.NODE_ENV === 'production';

interface StoredSheetsConfig {
  appsScriptUrl: string;
  spreadsheetId: string;
  lastRelayAt?: string;
  lastRelayStatus?: string;
}

function readSheetsConfig(): StoredSheetsConfig {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const envUrl = sanitizeText(process.env.GOOGLE_APPS_SCRIPT_URL || '', 300);
  const rawEnvSheetId = sanitizeText(process.env.GOOGLE_SHEETS_SPREADSHEET_ID || '', 300);
  const envSheetId = extractSpreadsheetId(rawEnvSheetId).id;

  if (!fs.existsSync(SHEETS_CONFIG_FILE)) {
    return {
      appsScriptUrl: isAllowedAppsScriptUrl(envUrl) ? envUrl : '',
      spreadsheetId: envSheetId,
    };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(SHEETS_CONFIG_FILE, 'utf8')) as Partial<StoredSheetsConfig>;
    const parsedSheetId =
      typeof parsed.spreadsheetId === 'string' ? extractSpreadsheetId(parsed.spreadsheetId).id : envSheetId;
    return {
      appsScriptUrl: isAllowedAppsScriptUrl(parsed.appsScriptUrl || '')
        ? parsed.appsScriptUrl || ''
        : isAllowedAppsScriptUrl(envUrl)
          ? envUrl
          : '',
      spreadsheetId: parsedSheetId,
      lastRelayAt: parsed.lastRelayAt,
      lastRelayStatus: parsed.lastRelayStatus,
    };
  } catch {
    return {
      appsScriptUrl: isAllowedAppsScriptUrl(envUrl) ? envUrl : '',
      spreadsheetId: envSheetId,
    };
  }
}

function saveSheetsConfig(cfg: StoredSheetsConfig): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(SHEETS_CONFIG_FILE, JSON.stringify(cfg, null, 2), 'utf8');
}

function maskUrl(raw: string): string {
  if (!raw) return '';
  try {
    const u = new URL(raw);
    const parts = u.pathname.split('/').filter(Boolean);
    const tail = parts[parts.length - 1] || '';
    return `${u.origin}/macros/s/.../${tail}`;
  } catch {
    return '';
  }
}

function ensureDb(): CrmDatabase {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DB_FILE)) {
    const initial = createInitialDatabase();
    fs.writeFileSync(DB_FILE, JSON.stringify(initial, null, 2), 'utf8');
    return initial;
  }
  try {
    const raw = fs.readFileSync(DB_FILE, 'utf8');
    const parsed = JSON.parse(raw) as CrmDatabase;
    if (!parsed.menu || !Array.isArray(parsed.menu) || parsed.menu.length === 0) {
      const seeded = createInitialDatabase();
      fs.writeFileSync(DB_FILE, JSON.stringify(seeded, null, 2), 'utf8');
      return seeded;
    }
    const seedPhotoMap = new Map(
      INITIAL_MENU.map((m) => [
        m.id,
        {
          imageUrl: m.imageUrl,
          imagePosition: m.imagePosition,
          imageScale: m.imageScale,
          imageOrigin: m.imageOrigin,
        },
      ])
    );
    let patched = false;
    for (const item of parsed.menu) {
      const target = seedPhotoMap.get(item.id);
      if (
        target &&
        (item.imageUrl !== target.imageUrl ||
          item.imagePosition !== target.imagePosition ||
          item.imageScale !== target.imageScale ||
          item.imageOrigin !== target.imageOrigin)
      ) {
        item.imageUrl = target.imageUrl;
        item.imagePosition = target.imagePosition;
        item.imageScale = target.imageScale;
        item.imageOrigin = target.imageOrigin;
        patched = true;
      }
    }
    if (patched) {
      fs.writeFileSync(DB_FILE, JSON.stringify(parsed, null, 2), 'utf8');
    }
    return parsed;
  } catch {
    const fallback = createInitialDatabase();
    fs.writeFileSync(DB_FILE, JSON.stringify(fallback, null, 2), 'utf8');
    return fallback;
  }
}

function saveDb(db: CrmDatabase): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2), 'utf8');
}

function computeAnalytics(db: CrmDatabase): DashboardAnalytics {
  const today = new Date().toISOString().slice(0, 10);
  const validOrders = db.orders.filter((o) => o.status !== 'Cancelled');
  const todayOrders = validOrders.filter((o) => o.createdAt.slice(0, 10) === today);
  const totalRevenue = validOrders.reduce((acc, o) => acc + o.total, 0);
  const todayRevenue = todayOrders.reduce((acc, o) => acc + o.total, 0);
  const activeOrdersCount = db.orders.filter((o) =>
    ['Pending', 'Preparing', 'Ready'].includes(o.status)
  ).length;
  const avgOrderValue = validOrders.length > 0 ? Math.round(totalRevenue / validOrders.length) : 0;
  const confirmedReservations = db.reservations.filter(
    (r) => r.status === 'Confirmed' || r.status === 'Seated'
  ).length;
  const lowStockCount = db.inventory.filter((i) => i.stockQty <= i.reorderLevel).length;
  const pendingEnquiries = db.enquiries.filter((e) => e.status !== 'Resolved').length;
  const avgRating =
    db.feedback.length > 0
      ? Number(
          (db.feedback.reduce((sum, f) => sum + f.rating, 0) / db.feedback.length).toFixed(1)
        )
      : 5.0;

  const categoryTotals = new Map<string, { itemsCount: number; revenueShare: number }>();
  for (const item of db.menu) {
    const entry = categoryTotals.get(item.category) ?? { itemsCount: 0, revenueShare: 0 };
    entry.itemsCount += 1;
    categoryTotals.set(item.category, entry);
  }
  const menuById = new Map(db.menu.map((m) => [m.id, m]));
  for (const ord of validOrders) {
    for (const line of ord.items) {
      const m = menuById.get(line.menuItemId);
      if (m) {
        const entry = categoryTotals.get(m.category);
        if (entry) {
          entry.revenueShare += line.price * line.quantity;
        }
      }
    }
  }

  return {
    totalRevenue,
    todayRevenue,
    totalOrders: validOrders.length,
    activeOrdersCount,
    avgOrderValue,
    confirmedReservations,
    lowStockCount,
    pendingEnquiries,
    avgRating,
    categoryBreakdown: Array.from(categoryTotals.entries()).map(([category, stats]) => ({
      category,
      itemsCount: stats.itemsCount,
      revenueShare: stats.revenueShare,
    })),
  };
}

function isAllowedAppsScriptUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return (
      parsed.protocol === 'https:' &&
      (parsed.hostname === 'script.google.com' || parsed.hostname === 'script.googleusercontent.com')
    );
  } catch {
    return false;
  }
}

function extractSpreadsheetId(rawInput: string): { id: string; error?: string } {
  const trimmed = sanitizeText(rawInput, 300);
  if (!trimmed) return { id: '' };
  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  const candidate = urlMatch ? urlMatch[1] : trimmed;
  if (candidate.startsWith('AKfycb') || trimmed.includes('script.google.com')) {
    return {
      id: '',
      error:
        'That is a Google Apps Script Deployment ID, not a Spreadsheet ID. Paste it under Apps Script Webhook, or paste the ID from docs.google.com/spreadsheets/d/<ID>.',
    };
  }
  if (!/^[a-zA-Z0-9-_]+$/.test(candidate)) {
    return { id: '', error: 'Invalid Google Spreadsheet ID format' };
  }
  return { id: candidate };
}

interface SheetAppendInstruction {
  tab: string;
  headers: string[];
  row: (string | number | boolean)[];
  upsertKey?: string;
}

async function relayToAppsScript(
  action: string,
  sheetName: string,
  payload: unknown,
  appendInstructions?: SheetAppendInstruction[],
  overrideUrl?: string
): Promise<{ relayed: boolean; status?: number; error?: string }> {
  const stored = readSheetsConfig();
  const targetUrl =
    overrideUrl && isAllowedAppsScriptUrl(overrideUrl)
      ? overrideUrl
      : stored.appsScriptUrl || '';
  if (!targetUrl || !isAllowedAppsScriptUrl(targetUrl)) {
    return { relayed: false };
  }
  try {
    const response = await fetch(targetUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action,
        tab: sheetName,
        sheet: sheetName,
        timestamp: new Date().toISOString(),
        data: payload,
        appends: appendInstructions || [],
      }),
    });
    const textBody = await response.text();
    let scriptOk = response.ok;
    let scriptError: string | undefined;
    try {
      const parsed = JSON.parse(textBody) as { ok?: boolean; error?: string };
      if (parsed && parsed.ok === false) {
        scriptOk = false;
        scriptError = parsed.error || 'Apps Script returned ok: false';
      }
    } catch {
      if (textBody.toLowerCase().includes('<html') && textBody.toLowerCase().includes('error')) {
        scriptOk = false;
        scriptError = 'Apps Script returned an HTML error page';
      }
    }
    stored.lastRelayAt = new Date().toISOString();
    stored.lastRelayStatus = scriptOk ? `Delivered (${response.status})` : `Error (${scriptError || response.status})`;
    saveSheetsConfig(stored);
    return { relayed: scriptOk, status: response.status, error: scriptError };
  } catch (err) {
    stored.lastRelayAt = new Date().toISOString();
    stored.lastRelayStatus = 'Connection failed';
    saveSheetsConfig(stored);
    return {
      relayed: false,
      error: err instanceof Error ? err.message : 'Apps Script request failed',
    };
  }
}

function sanitizeText(value: unknown, maxLen = 200): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

const SHEET_TABS = [
  'Customer Details',
  'Staff Details',
  'Order Details',
  'Inventory Details',
  'Menu Details',
  'Payments',
  'Customer Enquiries',
  'Reservations',
  'Feedback',
  'Daily Sales',
] as const;

const SHEET_HEADERS: Record<string, string[]> = {
  'Customer Details': ['ID', 'Name', 'Phone', 'Email', 'Loyalty Tier', 'Visits', 'Total Spent (INR)', 'Favorite Dish', 'Joined At'],
  'Staff Details': ['ID', 'Name', 'Role', 'Station', 'Shift', 'Phone', 'Status', 'Joined At'],
  'Order Details': ['ID', 'Order Number', 'Customer Name', 'Phone', 'Service Type', 'Table/Address', 'Items Summary', 'Subtotal', 'Tax', 'Total', 'Status', 'Payment Method', 'Payment Status', 'Created At'],
  'Inventory Details': ['ID', 'Ingredient', 'Category', 'Stock Qty', 'Unit', 'Reorder Level', 'Supplier', 'Last Updated'],
  'Menu Details': ['ID', 'Item Name', 'Category', 'Price (INR)', 'Spice Level', 'Prep Minutes', 'Dietary', 'Available', 'Signature', 'Description'],
  Payments: ['ID', 'Order ID', 'Order Number', 'Customer Name', 'Amount (INR)', 'Method', 'Status', 'Transaction Ref', 'Timestamp'],
  'Customer Enquiries': ['ID', 'Name', 'Email', 'Phone', 'Enquiry Type', 'Guests', 'Event Date', 'Message', 'Status', 'Created At'],
  Reservations: ['ID', 'Booking Ref', 'Guest Name', 'Phone', 'Email', 'Date', 'Time Slot', 'Party Size', 'Seating', 'Special Requests', 'Status', 'Created At'],
  Feedback: ['ID', 'Guest Name', 'Rating', 'Favorite Dish', 'Comment', 'Visit Date', 'Status'],
  'Daily Sales': ['Date', 'Total Orders', 'Gross Revenue (INR)', 'Dine-In Revenue', 'Takeaway Revenue', 'Top Category', 'Avg Order Value'],
};

function buildSheetRowsForDatabase(db: CrmDatabase): Record<string, (string | number | boolean)[][]> {
  return {
    'Customer Details': [
      SHEET_HEADERS['Customer Details'],
      ...db.customers.map((c) => [c.id, c.name, c.phone, c.email, c.loyaltyTier, c.visits, c.totalSpent, c.favoriteDish, c.joinedAt]),
    ],
    'Staff Details': [
      SHEET_HEADERS['Staff Details'],
      ...db.staff.map((s) => [s.id, s.name, s.role, s.station, s.shift, s.phone, s.status, s.joinedAt]),
    ],
    'Order Details': [
      SHEET_HEADERS['Order Details'],
      ...db.orders.map((o) => [
        o.id,
        o.orderNumber,
        o.customerName,
        o.customerPhone,
        o.serviceType,
        o.tableOrAddress,
        o.items.map((i) => `${i.name} x${i.quantity}`).join(', '),
        o.subtotal,
        o.tax,
        o.total,
        o.status,
        o.paymentMethod,
        o.paymentStatus,
        o.createdAt,
      ]),
    ],
    'Inventory Details': [
      SHEET_HEADERS['Inventory Details'],
      ...db.inventory.map((i) => [i.id, i.ingredient, i.category, i.stockQty, i.unit, i.reorderLevel, i.supplier, i.lastUpdated]),
    ],
    'Menu Details': [
      SHEET_HEADERS['Menu Details'],
      ...db.menu.map((m) => [m.id, m.name, m.category, m.price, m.spiceLevel, m.prepMinutes, m.dietary, m.available ? 'Yes' : 'No', m.signature ? 'Yes' : 'No', m.description]),
    ],
    Payments: [
      SHEET_HEADERS.Payments,
      ...db.payments.map((p) => [p.id, p.orderId, p.orderNumber, p.customerName, p.amount, p.method, p.status, p.transactionRef, p.timestamp]),
    ],
    'Customer Enquiries': [
      SHEET_HEADERS['Customer Enquiries'],
      ...db.enquiries.map((e) => [e.id, e.name, e.email, e.phone, e.enquiryType, e.guests, e.eventDate, e.message, e.status, e.createdAt]),
    ],
    Reservations: [
      SHEET_HEADERS.Reservations,
      ...db.reservations.map((r) => [r.id, r.bookingRef, r.guestName, r.phone, r.email, r.date, r.timeSlot, r.partySize, r.seatingPreference, r.specialRequests, r.status, r.createdAt]),
    ],
    Feedback: [
      SHEET_HEADERS.Feedback,
      ...db.feedback.map((f) => [f.id, f.guestName, f.rating, f.favoriteDish, f.comment, f.visitDate, f.status]),
    ],
    'Daily Sales': [
      SHEET_HEADERS['Daily Sales'],
      ...db.dailySales.map((d) => [d.date, d.totalOrders, d.grossRevenue, d.dineInRevenue, d.takeawayRevenue, d.topCategory, d.avgOrderValue]),
    ],
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/bootstrap', (_req: Request, res: Response) => {
    const db = ensureDb();
    const cfg = readSheetsConfig();
    res.json({
      menu: db.menu,
      feedback: db.feedback,
      analytics: computeAnalytics(db),
      sheetsConfig: {
        hasAppsScriptWebhook: isAllowedAppsScriptUrl(cfg.appsScriptUrl),
        maskedAppsScriptUrl: maskUrl(cfg.appsScriptUrl),
        defaultSpreadsheetId: cfg.spreadsheetId,
        lastRelayAt: cfg.lastRelayAt,
        lastRelayStatus: cfg.lastRelayStatus,
        tabs: SHEET_TABS,
      },
    });
  });

  app.post('/api/sheets/config', (req: Request, res: Response) => {
    const current = readSheetsConfig();
    if (typeof req.body.appsScriptUrl === 'string') {
      const trimmed = req.body.appsScriptUrl.trim();
      if (trimmed && !isAllowedAppsScriptUrl(trimmed)) {
        res.status(400).json({
          error: 'Apps Script URL must start with https://script.google.com/macros/s/ or https://script.googleusercontent.com/',
        });
        return;
      }
      current.appsScriptUrl = trimmed;
    }
    if (typeof req.body.spreadsheetId === 'string') {
      const parsedId = extractSpreadsheetId(req.body.spreadsheetId);
      if (parsedId.error) {
        res.status(400).json({ error: parsedId.error });
        return;
      }
      current.spreadsheetId = parsedId.id;
    }
    saveSheetsConfig(current);
    res.json({
      hasAppsScriptWebhook: isAllowedAppsScriptUrl(current.appsScriptUrl),
      maskedAppsScriptUrl: maskUrl(current.appsScriptUrl),
      defaultSpreadsheetId: current.spreadsheetId,
    });
  });

  app.get('/api/crm/all', (_req: Request, res: Response) => {
    const db = ensureDb();
    res.json({
      ...db,
      analytics: computeAnalytics(db),
    });
  });

  app.get('/api/analytics', (_req: Request, res: Response) => {
    const db = ensureDb();
    res.json(computeAnalytics(db));
  });

  app.get('/api/menu', (_req: Request, res: Response) => {
    const db = ensureDb();
    res.json({ menu: db.menu });
  });

  app.patch('/api/menu/:id', async (req: Request, res: Response) => {
    const db = ensureDb();
    const item = db.menu.find((m) => m.id === req.params.id);
    if (!item) {
      res.status(404).json({ error: 'Menu item not found' });
      return;
    }
    if (typeof req.body.price === 'number' && Number.isFinite(req.body.price) && req.body.price >= 10 && req.body.price <= 25000) {
      item.price = Math.round(req.body.price);
    }
    if (typeof req.body.available === 'boolean') {
      item.available = req.body.available;
    }
    if (typeof req.body.name === 'string' && req.body.name.trim()) {
      item.name = sanitizeText(req.body.name, 80);
    }
    if (typeof req.body.description === 'string' && req.body.description.trim()) {
      item.description = sanitizeText(req.body.description, 260);
    }
    saveDb(db);
    const appendRows: SheetAppendInstruction[] = [
      {
        tab: 'Menu Details',
        headers: SHEET_HEADERS['Menu Details'],
        upsertKey: item.id,
        row: [
          item.id,
          item.name,
          item.category,
          item.price,
          item.spiceLevel,
          item.prepMinutes,
          item.dietary,
          item.available ? 'Yes' : 'No',
          item.signature ? 'Yes' : 'No',
          item.description,
        ],
      },
    ];
    const relay = await relayToAppsScript('UPDATE_MENU', 'Menu Details', item, appendRows);
    res.json({
      item,
      analytics: computeAnalytics(db),
      sheetAppends: appendRows,
      appsScriptRelayed: relay.relayed,
    });
  });

  app.post('/api/menu', async (req: Request, res: Response) => {
    const db = ensureDb();
    const name = sanitizeText(req.body.name, 80);
    const category = sanitizeText(req.body.category, 40) as MenuItem['category'];
    const price = Number(req.body.price);
    if (!name || !category || !Number.isFinite(price) || price < 10) {
      res.status(400).json({ error: 'Valid name, category, and price (>= 10) required' });
      return;
    }
    const newItem: MenuItem = {
      id: `item-${Date.now()}`,
      name,
      category,
      price: Math.round(price),
      description: sanitizeText(req.body.description, 240) || 'Chef crafted CAFETINA specialty.',
      spiceLevel: (['Mild', 'Medium', 'Hot', 'Sweet', 'Savory'].includes(req.body.spiceLevel)
        ? req.body.spiceLevel
        : 'Medium') as MenuItem['spiceLevel'],
      prepMinutes: Math.max(4, Math.min(45, Number(req.body.prepMinutes) || 15)),
      available: true,
      dietary: 'Veg · Contains Dairy',
      imageUrl: db.menu.find((m) => m.category === category)?.imageUrl || db.menu[0].imageUrl,
    };
    db.menu.unshift(newItem);
    saveDb(db);
    const appendRows: SheetAppendInstruction[] = [
      {
        tab: 'Menu Details',
        headers: SHEET_HEADERS['Menu Details'],
        upsertKey: newItem.id,
        row: [
          newItem.id,
          newItem.name,
          newItem.category,
          newItem.price,
          newItem.spiceLevel,
          newItem.prepMinutes,
          newItem.dietary,
          'Yes',
          'No',
          newItem.description,
        ],
      },
    ];
    const relay = await relayToAppsScript('ADD_MENU', 'Menu Details', newItem, appendRows);
    res.status(201).json({
      item: newItem,
      sheetAppends: appendRows,
      appsScriptRelayed: relay.relayed,
    });
  });

  app.post('/api/customers', async (req: Request, res: Response) => {
    const db = ensureDb();
    const name = sanitizeText(req.body.name, 80);
    const phone = sanitizeText(req.body.phone, 24);
    const email = sanitizeText(req.body.email, 120);
    if (!name || !phone) {
      res.status(400).json({ error: 'Customer name and phone are required' });
      return;
    }
    const newCustomer: CustomerRecord = {
      id: `cust-${Date.now().toString().slice(-5)}`,
      name,
      phone,
      email: email || 'guest@cafetina.in',
      loyaltyTier: (['Bronze', 'Silver', 'Gold'].includes(req.body.loyaltyTier) ? req.body.loyaltyTier : 'Bronze') as CustomerRecord['loyaltyTier'],
      visits: Math.max(1, Number(req.body.visits) || 1),
      totalSpent: Math.max(0, Number(req.body.totalSpent) || 0),
      favoriteDish: sanitizeText(req.body.favoriteDish, 80) || 'Masala Chai',
      joinedAt: new Date().toISOString().slice(0, 10),
    };
    db.customers.unshift(newCustomer);
    saveDb(db);
    const appendRows: SheetAppendInstruction[] = [
      {
        tab: 'Customer Details',
        headers: SHEET_HEADERS['Customer Details'],
        upsertKey: newCustomer.id,
        row: [
          newCustomer.id,
          newCustomer.name,
          newCustomer.phone,
          newCustomer.email,
          newCustomer.loyaltyTier,
          newCustomer.visits,
          newCustomer.totalSpent,
          newCustomer.favoriteDish,
          newCustomer.joinedAt,
        ],
      },
    ];
    const relay = await relayToAppsScript('ADD_CUSTOMER', 'Customer Details', newCustomer, appendRows);
    res.status(201).json({ customer: newCustomer, sheetAppends: appendRows, appsScriptRelayed: relay.relayed });
  });

  app.post('/api/orders', async (req: Request, res: Response) => {
    const db = ensureDb();
    const customerName = sanitizeText(req.body.customerName, 80);
    const customerPhone = sanitizeText(req.body.customerPhone, 24);
    const serviceType = (['Dine-In', 'Takeaway', 'Delivery'].includes(req.body.serviceType)
      ? req.body.serviceType
      : 'Dine-In') as OrderRecord['serviceType'];
    const tableOrAddress = sanitizeText(req.body.tableOrAddress, 140) || 'Main Hall';
    const paymentMethod = (['UPI', 'Card', 'Cash'].includes(req.body.paymentMethod)
      ? req.body.paymentMethod
      : 'UPI') as OrderRecord['paymentMethod'];

    const rawItems = Array.isArray(req.body.items) ? req.body.items : [];
    if (!customerName || !customerPhone || rawItems.length === 0) {
      res.status(400).json({ error: 'Customer name, phone, and at least one menu item are required' });
      return;
    }

    const menuMap = new Map(db.menu.map((m) => [m.id, m]));
    const orderLines: OrderItemLine[] = [];
    for (const line of rawItems) {
      const menuItem = menuMap.get(String(line.menuItemId || ''));
      const qty = Math.max(1, Math.min(25, Math.round(Number(line.quantity) || 1)));
      if (menuItem && menuItem.available) {
        orderLines.push({
          menuItemId: menuItem.id,
          name: menuItem.name,
          price: menuItem.price,
          quantity: qty,
        });
      }
    }

    if (orderLines.length === 0) {
      res.status(400).json({ error: 'No available menu items found in order' });
      return;
    }

    const subtotal = orderLines.reduce((sum, l) => sum + l.price * l.quantity, 0);
    const tax = Math.round(subtotal * 0.05);
    const total = subtotal + tax;
    const nowIso = new Date().toISOString();
    const today = nowIso.slice(0, 10);
    const orderNumber = `CAF-${Math.floor(5100 + Math.random() * 4800)}`;

    const order: OrderRecord = {
      id: `ord-${Date.now()}`,
      orderNumber,
      customerName,
      customerPhone,
      serviceType,
      tableOrAddress,
      items: orderLines,
      subtotal,
      tax,
      total,
      status: 'Pending',
      paymentMethod,
      paymentStatus: paymentMethod === 'Cash' ? 'Pending' : 'Paid',
      createdAt: nowIso,
    };

    db.orders.unshift(order);

    const payment: PaymentRecord = {
      id: `pay-${Date.now().toString().slice(-6)}`,
      orderId: order.id,
      orderNumber,
      customerName,
      amount: total,
      method: paymentMethod,
      status: order.paymentStatus,
      transactionRef: `${paymentMethod}-${Math.floor(100000 + Math.random() * 900000)}`,
      timestamp: nowIso,
    };
    db.payments.unshift(payment);

    let customerRecord: CustomerRecord;
    const existingCustomer = db.customers.find(
      (c) => c.phone.replace(/\s+/g, '') === customerPhone.replace(/\s+/g, '')
    );
    if (existingCustomer) {
      existingCustomer.visits += 1;
      existingCustomer.totalSpent += total;
      existingCustomer.favoriteDish = orderLines[0].name;
      if (existingCustomer.totalSpent >= 10000) existingCustomer.loyaltyTier = 'Gold';
      else if (existingCustomer.totalSpent >= 4500) existingCustomer.loyaltyTier = 'Silver';
      customerRecord = existingCustomer;
    } else {
      customerRecord = {
        id: `cust-${Date.now().toString().slice(-5)}`,
        name: customerName,
        phone: customerPhone,
        email: sanitizeText(req.body.customerEmail, 120) || 'guest@cafetina.in',
        loyaltyTier: total >= 4500 ? 'Silver' : 'Bronze',
        visits: 1,
        totalSpent: total,
        favoriteDish: orderLines[0].name,
        joinedAt: today,
      };
      db.customers.unshift(customerRecord);
    }

    let todaySales = db.dailySales.find((d) => d.date === today);
    if (!todaySales) {
      todaySales = {
        date: today,
        totalOrders: 0,
        grossRevenue: 0,
        dineInRevenue: 0,
        takeawayRevenue: 0,
        topCategory: 'Indian Food',
        avgOrderValue: 0,
      };
      db.dailySales.push(todaySales);
    }
    todaySales.totalOrders += 1;
    todaySales.grossRevenue += total;
    if (serviceType === 'Dine-In') todaySales.dineInRevenue += total;
    else todaySales.takeawayRevenue += total;
    todaySales.avgOrderValue = Math.round(todaySales.grossRevenue / todaySales.totalOrders);

    saveDb(db);

    const sheetAppends: SheetAppendInstruction[] = [
      {
        tab: 'Order Details',
        headers: SHEET_HEADERS['Order Details'],
        upsertKey: order.id,
        row: [
          order.id,
          order.orderNumber,
          order.customerName,
          order.customerPhone,
          order.serviceType,
          order.tableOrAddress,
          order.items.map((i) => `${i.name} x${i.quantity}`).join(', '),
          order.subtotal,
          order.tax,
          order.total,
          order.status,
          order.paymentMethod,
          order.paymentStatus,
          order.createdAt,
        ],
      },
      {
        tab: 'Payments',
        headers: SHEET_HEADERS.Payments,
        upsertKey: payment.id,
        row: [
          payment.id,
          payment.orderId,
          payment.orderNumber,
          payment.customerName,
          payment.amount,
          payment.method,
          payment.status,
          payment.transactionRef,
          payment.timestamp,
        ],
      },
      {
        tab: 'Customer Details',
        headers: SHEET_HEADERS['Customer Details'],
        upsertKey: customerRecord.id,
        row: [
          customerRecord.id,
          customerRecord.name,
          customerRecord.phone,
          customerRecord.email,
          customerRecord.loyaltyTier,
          customerRecord.visits,
          customerRecord.totalSpent,
          customerRecord.favoriteDish,
          customerRecord.joinedAt,
        ],
      },
      {
        tab: 'Daily Sales',
        headers: SHEET_HEADERS['Daily Sales'],
        upsertKey: todaySales.date,
        row: [
          todaySales.date,
          todaySales.totalOrders,
          todaySales.grossRevenue,
          todaySales.dineInRevenue,
          todaySales.takeawayRevenue,
          todaySales.topCategory,
          todaySales.avgOrderValue,
        ],
      },
    ];

    const relay = await relayToAppsScript('CREATE_ORDER', 'Order Details', order, sheetAppends);
    res.status(201).json({
      order,
      payment,
      analytics: computeAnalytics(db),
      sheetAppends,
      appsScriptRelayed: relay.relayed,
    });
  });

  app.patch('/api/orders/:id/status', async (req: Request, res: Response) => {
    const db = ensureDb();
    const order = db.orders.find((o) => o.id === req.params.id);
    if (!order) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }
    const nextStatus = req.body.status as OrderStatus;
    if (!['Pending', 'Preparing', 'Ready', 'Served', 'Cancelled'].includes(nextStatus)) {
      res.status(400).json({ error: 'Invalid order status' });
      return;
    }
    order.status = nextStatus;
    let updatedPayment: PaymentRecord | undefined;
    if (nextStatus === 'Served' && order.paymentStatus === 'Pending') {
      order.paymentStatus = 'Paid';
      const pmt = db.payments.find((p) => p.orderId === order.id);
      if (pmt) {
        pmt.status = 'Paid';
        updatedPayment = pmt;
      }
    }
    saveDb(db);
    const sheetAppends: SheetAppendInstruction[] = [
      {
        tab: 'Order Details',
        headers: SHEET_HEADERS['Order Details'],
        upsertKey: order.id,
        row: [
          order.id,
          order.orderNumber,
          order.customerName,
          order.customerPhone,
          order.serviceType,
          order.tableOrAddress,
          order.items.map((i) => `${i.name} x${i.quantity}`).join(', '),
          order.subtotal,
          order.tax,
          order.total,
          order.status,
          order.paymentMethod,
          order.paymentStatus,
          order.createdAt,
        ],
      },
    ];
    if (updatedPayment) {
      sheetAppends.push({
        tab: 'Payments',
        headers: SHEET_HEADERS.Payments,
        upsertKey: updatedPayment.id,
        row: [
          updatedPayment.id,
          updatedPayment.orderId,
          updatedPayment.orderNumber,
          updatedPayment.customerName,
          updatedPayment.amount,
          updatedPayment.method,
          updatedPayment.status,
          updatedPayment.transactionRef,
          updatedPayment.timestamp,
        ],
      });
    }
    const relay = await relayToAppsScript('UPDATE_ORDER_STATUS', 'Order Details', order, sheetAppends);
    res.json({
      order,
      analytics: computeAnalytics(db),
      sheetAppends,
      appsScriptRelayed: relay.relayed,
    });
  });

  app.patch('/api/inventory/:id', async (req: Request, res: Response) => {
    const db = ensureDb();
    const item = db.inventory.find((i) => i.id === req.params.id);
    if (!item) {
      res.status(404).json({ error: 'Inventory item not found' });
      return;
    }
    const qty = Number(req.body.stockQty);
    if (!Number.isFinite(qty) || qty < 0) {
      res.status(400).json({ error: 'Valid non-negative stock quantity required' });
      return;
    }
    item.stockQty = Math.round(qty * 10) / 10;
    item.lastUpdated = new Date().toISOString().slice(0, 10);
    saveDb(db);
    const sheetAppends: SheetAppendInstruction[] = [
      {
        tab: 'Inventory Details',
        headers: SHEET_HEADERS['Inventory Details'],
        upsertKey: item.id,
        row: [
          item.id,
          item.ingredient,
          item.category,
          item.stockQty,
          item.unit,
          item.reorderLevel,
          item.supplier,
          item.lastUpdated,
        ],
      },
    ];
    const relay = await relayToAppsScript('UPDATE_INVENTORY', 'Inventory Details', item, sheetAppends);
    res.json({
      item,
      analytics: computeAnalytics(db),
      sheetAppends,
      appsScriptRelayed: relay.relayed,
    });
  });

  app.post('/api/staff', async (req: Request, res: Response) => {
    const db = ensureDb();
    const name = sanitizeText(req.body.name, 80);
    const role = sanitizeText(req.body.role, 80);
    const station = sanitizeText(req.body.station, 80);
    const phone = sanitizeText(req.body.phone, 24);
    if (!name || !role) {
      res.status(400).json({ error: 'Staff name and role are required' });
      return;
    }
    const staff: StaffRecord = {
      id: `stf-${Date.now().toString().slice(-4)}`,
      name,
      role,
      station: station || 'Main Kitchen',
      shift: (['Morning', 'Evening', 'Full Day'].includes(req.body.shift) ? req.body.shift : 'Full Day') as StaffRecord['shift'],
      phone: phone || '+91 98200 00000',
      status: 'On Duty',
      joinedAt: new Date().toISOString().slice(0, 10),
    };
    db.staff.unshift(staff);
    saveDb(db);
    const appendRows: SheetAppendInstruction[] = [
      {
        tab: 'Staff Details',
        headers: SHEET_HEADERS['Staff Details'],
        upsertKey: staff.id,
        row: [staff.id, staff.name, staff.role, staff.station, staff.shift, staff.phone, staff.status, staff.joinedAt],
      },
    ];
    const relay = await relayToAppsScript('ADD_STAFF', 'Staff Details', staff, appendRows);
    res.status(201).json({
      staff,
      sheetAppends: appendRows,
      appsScriptRelayed: relay.relayed,
    });
  });

  app.patch('/api/staff/:id', async (req: Request, res: Response) => {
    const db = ensureDb();
    const staff = db.staff.find((s) => s.id === req.params.id);
    if (!staff) {
      res.status(404).json({ error: 'Staff record not found' });
      return;
    }
    if (['On Duty', 'Off Duty', 'On Leave'].includes(req.body.status)) {
      staff.status = req.body.status;
    }
    saveDb(db);
    const sheetAppends: SheetAppendInstruction[] = [
      {
        tab: 'Staff Details',
        headers: SHEET_HEADERS['Staff Details'],
        upsertKey: staff.id,
        row: [staff.id, staff.name, staff.role, staff.station, staff.shift, staff.phone, staff.status, staff.joinedAt],
      },
    ];
    const relay = await relayToAppsScript('UPDATE_STAFF', 'Staff Details', staff, sheetAppends);
    res.json({
      staff,
      sheetAppends,
      appsScriptRelayed: relay.relayed,
    });
  });

  app.post('/api/reservations', async (req: Request, res: Response) => {
    const db = ensureDb();
    const guestName = sanitizeText(req.body.guestName, 80);
    const phone = sanitizeText(req.body.phone, 24);
    const email = sanitizeText(req.body.email, 120);
    const date = sanitizeText(req.body.date, 20);
    const timeSlot = sanitizeText(req.body.timeSlot, 20);
    const partySize = Math.max(1, Math.min(24, Number(req.body.partySize) || 2));

    if (!guestName || !phone || !date || !timeSlot) {
      res.status(400).json({ error: 'Guest name, phone, date, and time slot are required' });
      return;
    }

    const reservation: ReservationRecord = {
      id: `res-${Date.now()}`,
      bookingRef: `RES-${Math.floor(100 + Math.random() * 899)}`,
      guestName,
      phone,
      email: email || 'guest@cafetina.in',
      date,
      timeSlot,
      partySize,
      seatingPreference: (['Courtyard', 'Chef Counter', 'Main Hall', 'Rooftop'].includes(
        req.body.seatingPreference
      )
        ? req.body.seatingPreference
        : 'Courtyard') as ReservationRecord['seatingPreference'],
      specialRequests: sanitizeText(req.body.specialRequests, 240),
      status: 'Confirmed',
      createdAt: new Date().toISOString().slice(0, 10),
    };

    db.reservations.unshift(reservation);

    // Also capture customer details if not already in Customer Details
    let customerAdded: CustomerRecord | null = null;
    const existingCust = db.customers.find(
      (c) => c.phone.replace(/\s+/g, '') === phone.replace(/\s+/g, '')
    );
    if (!existingCust) {
      customerAdded = {
        id: `cust-${Date.now().toString().slice(-5)}`,
        name: guestName,
        phone,
        email: email || 'guest@cafetina.in',
        loyaltyTier: 'Bronze',
        visits: 1,
        totalSpent: 0,
        favoriteDish: 'Table Guest',
        joinedAt: new Date().toISOString().slice(0, 10),
      };
      db.customers.unshift(customerAdded);
    }

    saveDb(db);

    const sheetAppends: SheetAppendInstruction[] = [
      {
        tab: 'Reservations',
        headers: SHEET_HEADERS.Reservations,
        upsertKey: reservation.id,
        row: [
          reservation.id,
          reservation.bookingRef,
          reservation.guestName,
          reservation.phone,
          reservation.email,
          reservation.date,
          reservation.timeSlot,
          reservation.partySize,
          reservation.seatingPreference,
          reservation.specialRequests,
          reservation.status,
          reservation.createdAt,
        ],
      },
    ];
    if (customerAdded) {
      sheetAppends.push({
        tab: 'Customer Details',
        headers: SHEET_HEADERS['Customer Details'],
        upsertKey: customerAdded.id,
        row: [
          customerAdded.id,
          customerAdded.name,
          customerAdded.phone,
          customerAdded.email,
          customerAdded.loyaltyTier,
          customerAdded.visits,
          customerAdded.totalSpent,
          customerAdded.favoriteDish,
          customerAdded.joinedAt,
        ],
      });
    }

    const relay = await relayToAppsScript('CREATE_RESERVATION', 'Reservations', reservation, sheetAppends);
    res.status(201).json({
      reservation,
      analytics: computeAnalytics(db),
      sheetAppends,
      appsScriptRelayed: relay.relayed,
    });
  });

  app.patch('/api/reservations/:id', async (req: Request, res: Response) => {
    const db = ensureDb();
    const reservation = db.reservations.find((r) => r.id === req.params.id);
    if (!reservation) {
      res.status(404).json({ error: 'Reservation not found' });
      return;
    }
    if (['Confirmed', 'Seated', 'Completed', 'Cancelled'].includes(req.body.status)) {
      reservation.status = req.body.status;
    }
    saveDb(db);
    const sheetAppends: SheetAppendInstruction[] = [
      {
        tab: 'Reservations',
        headers: SHEET_HEADERS.Reservations,
        upsertKey: reservation.id,
        row: [
          reservation.id,
          reservation.bookingRef,
          reservation.guestName,
          reservation.phone,
          reservation.email,
          reservation.date,
          reservation.timeSlot,
          reservation.partySize,
          reservation.seatingPreference,
          reservation.specialRequests,
          reservation.status,
          reservation.createdAt,
        ],
      },
    ];
    const relay = await relayToAppsScript('UPDATE_RESERVATION', 'Reservations', reservation, sheetAppends);
    res.json({
      reservation,
      analytics: computeAnalytics(db),
      sheetAppends,
      appsScriptRelayed: relay.relayed,
    });
  });

  app.post('/api/enquiries', async (req: Request, res: Response) => {
    const db = ensureDb();
    const name = sanitizeText(req.body.name, 80);
    const email = sanitizeText(req.body.email, 120);
    const phone = sanitizeText(req.body.phone, 24);
    const message = sanitizeText(req.body.message, 600);
    if (!name || !email || !message) {
      res.status(400).json({ error: 'Name, email, and message are required' });
      return;
    }
    const enquiry: EnquiryRecord = {
      id: `enq-${Date.now()}`,
      name,
      email,
      phone: phone || 'Not provided',
      enquiryType: (['Private Dining', 'Catering', 'Corporate Event', 'General'].includes(
        req.body.enquiryType
      )
        ? req.body.enquiryType
        : 'Private Dining') as EnquiryRecord['enquiryType'],
      guests: Math.max(1, Math.min(1000, Number(req.body.guests) || 20)),
      eventDate: sanitizeText(req.body.eventDate, 20) || new Date().toISOString().slice(0, 10),
      message,
      status: 'New',
      createdAt: new Date().toISOString().slice(0, 10),
    };
    db.enquiries.unshift(enquiry);
    saveDb(db);

    const sheetAppends: SheetAppendInstruction[] = [
      {
        tab: 'Customer Enquiries',
        headers: SHEET_HEADERS['Customer Enquiries'],
        upsertKey: enquiry.id,
        row: [
          enquiry.id,
          enquiry.name,
          enquiry.email,
          enquiry.phone,
          enquiry.enquiryType,
          enquiry.guests,
          enquiry.eventDate,
          enquiry.message,
          enquiry.status,
          enquiry.createdAt,
        ],
      },
    ];
    const relay = await relayToAppsScript('CREATE_ENQUIRY', 'Customer Enquiries', enquiry, sheetAppends);
    res.status(201).json({
      enquiry,
      analytics: computeAnalytics(db),
      sheetAppends,
      appsScriptRelayed: relay.relayed,
    });
  });

  app.patch('/api/enquiries/:id', async (req: Request, res: Response) => {
    const db = ensureDb();
    const enquiry = db.enquiries.find((e) => e.id === req.params.id);
    if (!enquiry) {
      res.status(404).json({ error: 'Enquiry not found' });
      return;
    }
    if (['New', 'In Review', 'Resolved'].includes(req.body.status)) {
      enquiry.status = req.body.status;
    }
    saveDb(db);
    const sheetAppends: SheetAppendInstruction[] = [
      {
        tab: 'Customer Enquiries',
        headers: SHEET_HEADERS['Customer Enquiries'],
        upsertKey: enquiry.id,
        row: [
          enquiry.id,
          enquiry.name,
          enquiry.email,
          enquiry.phone,
          enquiry.enquiryType,
          enquiry.guests,
          enquiry.eventDate,
          enquiry.message,
          enquiry.status,
          enquiry.createdAt,
        ],
      },
    ];
    const relay = await relayToAppsScript('UPDATE_ENQUIRY', 'Customer Enquiries', enquiry, sheetAppends);
    res.json({
      enquiry,
      analytics: computeAnalytics(db),
      sheetAppends,
      appsScriptRelayed: relay.relayed,
    });
  });

  app.post('/api/feedback', async (req: Request, res: Response) => {
    const db = ensureDb();
    const guestName = sanitizeText(req.body.guestName, 80);
    const comment = sanitizeText(req.body.comment, 500);
    const rating = Math.max(1, Math.min(5, Math.round(Number(req.body.rating) || 5)));
    if (!guestName || !comment) {
      res.status(400).json({ error: 'Guest name and feedback comment are required' });
      return;
    }
    const entry: FeedbackRecord = {
      id: `fb-${Date.now()}`,
      guestName,
      rating,
      favoriteDish: sanitizeText(req.body.favoriteDish, 80) || 'Masala Chai',
      comment,
      visitDate: new Date().toISOString().slice(0, 10),
      status: rating >= 5 ? 'Featured' : 'Published',
    };
    db.feedback.unshift(entry);
    saveDb(db);

    const sheetAppends: SheetAppendInstruction[] = [
      {
        tab: 'Feedback',
        headers: SHEET_HEADERS.Feedback,
        upsertKey: entry.id,
        row: [
          entry.id,
          entry.guestName,
          entry.rating,
          entry.favoriteDish,
          entry.comment,
          entry.visitDate,
          entry.status,
        ],
      },
    ];
    const relay = await relayToAppsScript('CREATE_FEEDBACK', 'Feedback', entry, sheetAppends);
    res.status(201).json({
      feedback: entry,
      analytics: computeAnalytics(db),
      sheetAppends,
      appsScriptRelayed: relay.relayed,
    });
  });

  // Google Sheets 1P API: Provision new 10-tab spreadsheet
  app.post('/api/sheets/provision', async (req: Request, res: Response) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Google Sheets sign-in required' });
      return;
    }

    try {
      const createRes = await fetch('https://sheets.googleapis.com/v4/spreadsheets', {
        method: 'POST',
        headers: {
          Authorization: authHeader,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          properties: {
            title: 'CAFETINA — Café CRM & Operations',
          },
          sheets: SHEET_TABS.map((title) => ({
            properties: { title },
          })),
        }),
      });

      const created = (await createRes.json()) as {
        spreadsheetId?: string;
        spreadsheetUrl?: string;
        error?: { message?: string };
      };
      if (!createRes.ok || !created.spreadsheetId) {
        res.status(createRes.status).json({
          error: created.error?.message || 'Failed to create Google Spreadsheet',
        });
        return;
      }

      const db = ensureDb();
      const sheetRows = buildSheetRowsForDatabase(db);
      const data = SHEET_TABS.map((tab) => ({
        range: `'${tab}'!A1`,
        values: sheetRows[tab],
      }));

      const batchRes = await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(created.spreadsheetId)}/values:batchUpdate`,
        {
          method: 'POST',
          headers: {
            Authorization: authHeader,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            valueInputOption: 'USER_ENTERED',
            data,
          }),
        }
      );

      if (!batchRes.ok) {
        const errBody = (await batchRes.json()) as { error?: { message?: string } };
        res.status(batchRes.status).json({
          error: errBody.error?.message || 'Spreadsheet created, but failed to populate tabs',
        });
        return;
      }

      // Persist spreadsheet ID on server config for instant auto-append
      const cfg = readSheetsConfig();
      cfg.spreadsheetId = created.spreadsheetId;
      saveSheetsConfig(cfg);

      res.status(201).json({
        spreadsheetId: created.spreadsheetId,
        spreadsheetUrl: created.spreadsheetUrl,
        tabsSynced: SHEET_TABS.length,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Google Sheets provision error',
      });
    }
  });

  // Google Sheets 1P API: Append specific customer form rows in real time
  app.post('/api/sheets/append', async (req: Request, res: Response) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Google Sheets sign-in required' });
      return;
    }

    const parsedId = extractSpreadsheetId(req.body.spreadsheetId);
    const spreadsheetId = parsedId.id;
    const appends = Array.isArray(req.body.appends) ? (req.body.appends as SheetAppendInstruction[]) : [];
    if (!spreadsheetId || parsedId.error) {
      res.status(400).json({ error: parsedId.error || 'Valid Google Spreadsheet ID is required' });
      return;
    }
    if (appends.length === 0) {
      res.status(400).json({ error: 'At least one row append instruction is required' });
      return;
    }

    try {
      const metaRes = await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?fields=sheets.properties.title`,
        { headers: { Authorization: authHeader } }
      );
      const meta = (await metaRes.json()) as {
        sheets?: Array<{ properties?: { title?: string } }>;
        error?: { message?: string };
      };
      if (!metaRes.ok) {
        res.status(metaRes.status).json({ error: meta.error?.message || 'Unable to inspect Google Sheet' });
        return;
      }

      const existingTitles = new Set(
        (meta.sheets || []).map((s) => s.properties?.title).filter((t): t is string => Boolean(t))
      );

      for (const item of appends) {
        let updatedInPlace = false;
        if (!existingTitles.has(item.tab)) {
          await fetch(
            `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
            {
              method: 'POST',
              headers: {
                Authorization: authHeader,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                requests: [{ addSheet: { properties: { title: item.tab } } }],
              }),
            }
          );
          await fetch(
            `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(`'${item.tab}'!A1`)}?valueInputOption=USER_ENTERED`,
            {
              method: 'PUT',
              headers: {
                Authorization: authHeader,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({ values: [item.headers] }),
            }
          );
          existingTitles.add(item.tab);
        } else {
          // Ensure header row exists and check if upsertKey matches an existing row in Column A
          const colARes = await fetch(
            `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(`'${item.tab}'!A:A`)}`,
            { headers: { Authorization: authHeader } }
          );
          if (colARes.ok) {
            const colAData = (await colARes.json()) as { values?: string[][] };
            const rowsA = colAData.values || [];
            if (rowsA.length === 0 && Array.isArray(item.headers) && item.headers.length > 0) {
              await fetch(
                `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(`'${item.tab}'!A1`)}?valueInputOption=USER_ENTERED`,
                {
                  method: 'PUT',
                  headers: {
                    Authorization: authHeader,
                    'Content-Type': 'application/json',
                  },
                  body: JSON.stringify({ values: [item.headers] }),
                }
              );
            } else if (item.upsertKey) {
              const matchIndex = rowsA.findIndex(
                (r, idx) => idx > 0 && String(r[0] || '').trim() === item.upsertKey
              );
              if (matchIndex !== -1) {
                const rowNumber = matchIndex + 1;
                const updateRes = await fetch(
                  `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(`'${item.tab}'!A${rowNumber}`)}?valueInputOption=USER_ENTERED`,
                  {
                    method: 'PUT',
                    headers: {
                      Authorization: authHeader,
                      'Content-Type': 'application/json',
                    },
                    body: JSON.stringify({ values: [item.row] }),
                  }
                );
                if (!updateRes.ok) {
                  const errBody = (await updateRes.json()) as { error?: { message?: string } };
                  res.status(updateRes.status).json({
                    error: errBody.error?.message || `Failed to update row in ${item.tab}`,
                  });
                  return;
                }
                updatedInPlace = true;
              }
            }
          }
        }

        if (!updatedInPlace) {
          const appendRes = await fetch(
            `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(`'${item.tab}'!A1`)}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
            {
              method: 'POST',
              headers: {
                Authorization: authHeader,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({ values: [item.row] }),
            }
          );

          if (!appendRes.ok) {
            const errBody = (await appendRes.json()) as { error?: { message?: string } };
            res.status(appendRes.status).json({
              error: errBody.error?.message || `Failed to append row to ${item.tab}`,
            });
            return;
          }
        }
      }

      res.json({
        appendedTabs: appends.map((a) => a.tab),
        syncedAt: new Date().toISOString(),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Google Sheets append failed' });
    }
  });

  app.post('/api/sheets/sync', async (req: Request, res: Response) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Google Sheets sign-in required' });
      return;
    }

    const parsedId = extractSpreadsheetId(req.body.spreadsheetId);
    const spreadsheetId = parsedId.id;
    if (!spreadsheetId || parsedId.error) {
      res.status(400).json({ error: parsedId.error || 'Valid Google Spreadsheet ID is required' });
      return;
    }

    try {
      const metaRes = await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?fields=sheets.properties.title,spreadsheetUrl`,
        {
          headers: { Authorization: authHeader },
        }
      );
      const meta = (await metaRes.json()) as {
        spreadsheetUrl?: string;
        sheets?: Array<{ properties?: { title?: string } }>;
        error?: { message?: string };
      };

      if (!metaRes.ok) {
        res.status(metaRes.status).json({ error: meta.error?.message || 'Unable to read Google Sheet' });
        return;
      }

      const existingTitles = new Set(
        (meta.sheets || []).map((s) => s.properties?.title).filter((t): t is string => Boolean(t))
      );

      const missingTabs = SHEET_TABS.filter((tab) => !existingTitles.has(tab));
      if (missingTabs.length > 0) {
        await fetch(
          `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
          {
            method: 'POST',
            headers: {
              Authorization: authHeader,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              requests: missingTabs.map((title) => ({ addSheet: { properties: { title } } })),
            }),
          }
        );
      }

      const db = ensureDb();
      const sheetRows = buildSheetRowsForDatabase(db);
      await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchClear`,
        {
          method: 'POST',
          headers: {
            Authorization: authHeader,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            ranges: SHEET_TABS.map((tab) => `'${tab}'!A:Z`),
          }),
        }
      );

      const syncRes = await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
        {
          method: 'POST',
          headers: {
            Authorization: authHeader,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            valueInputOption: 'USER_ENTERED',
            data: SHEET_TABS.map((tab) => ({
              range: `'${tab}'!A1`,
              values: sheetRows[tab],
            })),
          }),
        }
      );

      if (!syncRes.ok) {
        const errBody = (await syncRes.json()) as { error?: { message?: string } };
        res.status(syncRes.status).json({ error: errBody.error?.message || 'Sync failed' });
        return;
      }

      const cfg = readSheetsConfig();
      cfg.spreadsheetId = spreadsheetId;
      saveSheetsConfig(cfg);

      res.json({
        spreadsheetId,
        spreadsheetUrl: meta.spreadsheetUrl,
        tabsSynced: SHEET_TABS.length,
        syncedAt: new Date().toISOString(),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Google Sheets sync error' });
    }
  });

  app.post('/api/sheets/pull-menu', async (req: Request, res: Response) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Google Sheets sign-in required' });
      return;
    }

    const parsedId = extractSpreadsheetId(req.body.spreadsheetId);
    const spreadsheetId = parsedId.id;
    if (!spreadsheetId || parsedId.error) {
      res.status(400).json({ error: parsedId.error || 'Valid Google Spreadsheet ID is required' });
      return;
    }

    try {
      const range = encodeURIComponent("'Menu Details'!A2:J200");
      const sheetRes = await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${range}`,
        {
          headers: { Authorization: authHeader },
        }
      );
      const data = (await sheetRes.json()) as {
        values?: string[][];
        error?: { message?: string };
      };
      if (!sheetRes.ok) {
        res.status(sheetRes.status).json({ error: data.error?.message || 'Unable to read Menu Details tab' });
        return;
      }

      const db = ensureDb();
      const rows = data.values || [];
      let updatedCount = 0;
      const menuById = new Map(db.menu.map((m) => [m.id, m]));
      const menuByName = new Map(db.menu.map((m) => [m.name.toLowerCase(), m]));

      for (const row of rows) {
        const [id, name, , priceRaw, , , , availRaw, , desc] = row;
        const target = menuById.get(id) || (name ? menuByName.get(name.toLowerCase()) : undefined);
        if (target) {
          const parsedPrice = Number(priceRaw);
          if (Number.isFinite(parsedPrice) && parsedPrice >= 10) {
            target.price = Math.round(parsedPrice);
          }
          if (typeof availRaw === 'string' && availRaw.trim()) {
            target.available = !['no', 'false', '0'].includes(availRaw.trim().toLowerCase());
          }
          if (typeof desc === 'string' && desc.trim()) {
            target.description = sanitizeText(desc, 260);
          }
          updatedCount += 1;
        }
      }

      saveDb(db);
      res.json({ updatedCount, menu: db.menu });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to pull menu from Sheet' });
    }
  });

  app.post('/api/sheets/apps-script-relay', async (req: Request, res: Response) => {
    const customUrl = sanitizeText(req.body.appsScriptUrl, 300);
    if (customUrl && !isAllowedAppsScriptUrl(customUrl)) {
      res.status(400).json({
        error: 'Apps Script URL must be an HTTPS script.google.com or script.googleusercontent.com endpoint',
      });
      return;
    }
    if (customUrl) {
      const cfg = readSheetsConfig();
      cfg.appsScriptUrl = customUrl;
      saveSheetsConfig(cfg);
    }
    const db = ensureDb();
    const result = await relayToAppsScript('FULL_SYNC', 'All Tabs', buildSheetRowsForDatabase(db), undefined, customUrl);
    if (!result.relayed) {
      res.status(400).json({
        error: result.error || 'No valid Google Apps Script URL configured or endpoint did not accept sync',
      });
      return;
    }
    res.json({ relayed: true, status: result.status, syncedAt: new Date().toISOString() });
  });

  if (IS_PROD) {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CAFETINA server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
