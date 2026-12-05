import 'dotenv/config';
import crypto from 'node:crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenAI, Type } from '@google/genai';
import { createServer as createViteServer } from 'vite';
import {
  getChatbotCategory,
  resolveLineCustomization,
} from './src/data/chatbotData.ts';
import {
  deriveCustomerCategory,
  migrateDatabaseWithErpDefaults,
  STAFF_ROLES,
} from './src/data/erpDefaults.ts';
import { createInitialDatabase, INITIAL_MENU } from './src/data/seedData.ts';
import type {
  AttendanceRecord,
  BackupSnapshotMeta,
  CafeTableRecord,
  CouponRecord,
  CrmDatabase,
  CustomerRecord,
  DashboardAnalytics,
  EnquiryRecord,
  FeedbackRecord,
  InventoryRecord,
  MarketingCampaignRecord,
  MenuItem,
  OrderItemLine,
  OrderRecord,
  OrderStatus,
  PaymentRecord,
  PurchaseEntryRecord,
  ReservationRecord,
  RewardHistoryRecord,
  StaffRecord,
  StaffRole,
  SupplierRecord,
} from './src/types/cafetina.ts';

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.resolve(process.cwd(), 'data');
const BACKUPS_DIR = path.resolve(DATA_DIR, 'backups');
const DB_FILE = path.resolve(DATA_DIR, 'cafetina-crm.json');
const AUTH_FILE = path.resolve(DATA_DIR, 'cafetina-auth.json');
const SHEETS_CONFIG_FILE = path.resolve(DATA_DIR, 'sheets-config.json');
const IS_PROD = process.env.NODE_ENV === 'production';

// Runtime-safe signing secret (uses configured env secret or fresh CSPRNG secret)
const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
    ? process.env.SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

interface StoredSheetsConfig {
  appsScriptUrl: string;
  spreadsheetId: string;
  lastRelayAt?: string;
  lastRelayStatus?: string;
}

interface StoredAuthUser {
  id: string;
  name: string;
  email: string;
  role: StaffRole;
  staffId?: string;
  salt: string;
  passwordHash: string;
  active: boolean;
  createdAt: string;
}

interface StoredAuthDb {
  users: StoredAuthUser[];
}

interface AuthenticatedUser {
  id: string;
  name: string;
  email: string;
  role: StaffRole;
  staffId?: string;
}

interface AuthenticatedRequest extends Request {
  crmUser?: AuthenticatedUser;
}

let mutationCounter = 0;
const sseClients = new Set<Response>();

function broadcastEvent(type: string, detail?: Record<string, unknown>): void {
  const payload = JSON.stringify({
    type,
    timestamp: new Date().toISOString(),
    ...(detail || {}),
  });
  for (const client of sseClients) {
    try {
      client.write(`data: ${payload}\n\n`);
    } catch {
      sseClients.delete(client);
    }
  }
}

function ensureDirectories(): void {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(BACKUPS_DIR)) fs.mkdirSync(BACKUPS_DIR, { recursive: true });
}

function readAuthDb(): StoredAuthDb {
  ensureDirectories();
  if (!fs.existsSync(AUTH_FILE)) {
    return { users: [] };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(AUTH_FILE, 'utf8')) as Partial<StoredAuthDb>;
    return { users: Array.isArray(parsed.users) ? parsed.users : [] };
  } catch {
    return { users: [] };
  }
}

function saveAuthDb(authDb: StoredAuthDb): void {
  ensureDirectories();
  const tmp = `${AUTH_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(authDb, null, 2), 'utf8');
  fs.renameSync(tmp, AUTH_FILE);
}

function hashPassword(password: string, existingSalt?: string): { salt: string; hash: string } {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash };
}

function verifyPassword(password: string, salt: string, storedHash: string): boolean {
  try {
    const computed = crypto.scryptSync(password, salt, 64);
    const storedBuf = Buffer.from(storedHash, 'hex');
    if (computed.length !== storedBuf.length) return false;
    return crypto.timingSafeEqual(computed, storedBuf);
  } catch {
    return false;
  }
}

function signSessionToken(user: AuthenticatedUser): string {
  const payload = {
    sub: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    staffId: user.staffId,
    exp: Date.now() + 1000 * 60 * 60 * 16, // 16-hour shift token
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySessionToken(token: string): AuthenticatedUser | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [encoded, sig] = parts;
    const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
    const sigBuf = Buffer.from(sig, 'utf8');
    const expBuf = Buffer.from(expectedSig, 'utf8');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    const decoded = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as {
      sub?: string;
      name?: string;
      email?: string;
      role?: StaffRole;
      staffId?: string;
      exp?: number;
    };
    if (!decoded.sub || !decoded.email || !decoded.role || !decoded.exp || decoded.exp < Date.now()) {
      return null;
    }
    const authDb = readAuthDb();
    const record = authDb.users.find((u) => u.id === decoded.sub && u.active);
    if (!record) return null;
    return {
      id: record.id,
      name: record.name,
      email: record.email,
      role: record.role,
      staffId: record.staffId,
    };
  } catch {
    return null;
  }
}

function extractBearerUser(req: Request): AuthenticatedUser | null {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    return verifySessionToken(header.slice(7).trim());
  }
  return null;
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const user = extractBearerUser(req);
  if (!user) {
    res.status(401).json({ error: 'Staff authentication required' });
    return;
  }
  req.crmUser = user;
  next();
}

function requireRoles(...roles: StaffRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    const user = req.crmUser || extractBearerUser(req);
    if (!user) {
      res.status(401).json({ error: 'Staff authentication required' });
      return;
    }
    req.crmUser = user;
    if (!roles.includes(user.role)) {
      res.status(403).json({ error: `Role '${user.role}' does not have permission for this action` });
      return;
    }
    next();
  };
}

function sanitizeText(value: unknown, maxLen = 200): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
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

function readSheetsConfig(): StoredSheetsConfig {
  ensureDirectories();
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
  ensureDirectories();
  const tmp = `${SHEETS_CONFIG_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(cfg, null, 2), 'utf8');
  fs.renameSync(tmp, SHEETS_CONFIG_FILE);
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

function createBackupSnapshot(db: CrmDatabase, trigger: 'auto' | 'manual'): BackupSnapshotMeta {
  ensureDirectories();
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const filename = `cafetina-${trigger}-${stamp}.json`;
  const targetPath = path.resolve(BACKUPS_DIR, filename);
  const payload = JSON.stringify(
    {
      meta: {
        createdAt: new Date().toISOString(),
        trigger,
        ordersCount: db.orders.length,
        customersCount: db.customers.length,
      },
      database: db,
    },
    null,
    2
  );
  fs.writeFileSync(targetPath, payload, 'utf8');
  const stats = fs.statSync(targetPath);

  if (db.settings) {
    db.settings.lastBackupAt = new Date().toISOString();
  }

  // Keep latest 16 auto-backups cleanly rotated
  const allAuto = fs
    .readdirSync(BACKUPS_DIR)
    .filter((f) => f.startsWith('cafetina-auto-') && f.endsWith('.json'))
    .sort()
    .reverse();
  for (const stale of allAuto.slice(16)) {
    try {
      fs.unlinkSync(path.resolve(BACKUPS_DIR, stale));
    } catch {
      // Ignore cleanup race
    }
  }

  return {
    filename,
    createdAt: new Date().toISOString(),
    sizeBytes: stats.size,
    ordersCount: db.orders.length,
    customersCount: db.customers.length,
    trigger,
  };
}

function listBackupSnapshots(): BackupSnapshotMeta[] {
  ensureDirectories();
  const files = fs
    .readdirSync(BACKUPS_DIR)
    .filter((f) => f.startsWith('cafetina-') && f.endsWith('.json'))
    .sort()
    .reverse();

  return files.map((filename) => {
    const full = path.resolve(BACKUPS_DIR, filename);
    const stats = fs.statSync(full);
    let ordersCount = 0;
    let customersCount = 0;
    let createdAt = stats.mtime.toISOString();
    const trigger: 'auto' | 'manual' = filename.includes('-manual-') ? 'manual' : 'auto';
    try {
      const parsed = JSON.parse(fs.readFileSync(full, 'utf8')) as {
        meta?: { createdAt?: string; ordersCount?: number; customersCount?: number };
      };
      if (parsed.meta) {
        createdAt = parsed.meta.createdAt || createdAt;
        ordersCount = parsed.meta.ordersCount || 0;
        customersCount = parsed.meta.customersCount || 0;
      }
    } catch {
      // Fall back to file stats
    }
    return {
      filename,
      createdAt,
      sizeBytes: stats.size,
      ordersCount,
      customersCount,
      trigger,
    };
  });
}

function ensureDb(): CrmDatabase {
  ensureDirectories();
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

    const migration = migrateDatabaseWithErpDefaults(parsed);
    if (patched || migration.changed) {
      fs.writeFileSync(DB_FILE, JSON.stringify(migration.db, null, 2), 'utf8');
    }
    return migration.db;
  } catch {
    const fallback = createInitialDatabase();
    fs.writeFileSync(DB_FILE, JSON.stringify(fallback, null, 2), 'utf8');
    return fallback;
  }
}

function saveDb(db: CrmDatabase, skipAutoBackup = false): void {
  ensureDirectories();
  mutationCounter += 1;
  if (!skipAutoBackup && db.settings?.autoBackupEnabled && mutationCounter % 10 === 0) {
    createBackupSnapshot(db, 'auto');
  }
  const tmp = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmp, DB_FILE);
}

function computeAnalytics(db: CrmDatabase): DashboardAnalytics {
  const today = new Date().toISOString().slice(0, 10);
  const validOrders = db.orders.filter((o) => o.status !== 'Cancelled');
  const todayOrders = validOrders.filter((o) => o.createdAt.slice(0, 10) === today);
  const totalRefunds = db.orders.reduce((sum, o) => sum + (o.refundAmount || 0), 0);
  const totalRevenue = Math.max(
    0,
    validOrders.reduce((acc, o) => acc + o.total, 0) - totalRefunds
  );
  const todayRevenue = todayOrders.reduce(
    (acc, o) => acc + Math.max(0, o.total - (o.refundAmount || 0)),
    0
  );
  const activeOrdersCount = db.orders.filter((o) =>
    ['New', 'Pending', 'Preparing', 'Ready'].includes(o.status)
  ).length;
  const pendingOrdersCount = db.orders.filter((o) =>
    ['New', 'Pending', 'Preparing'].includes(o.status)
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
  const totalGstCollected = validOrders.reduce((sum, o) => sum + o.tax, 0);

  const categoryTotals = new Map<string, { itemsCount: number; revenueShare: number }>();
  for (const item of db.menu) {
    const entry = categoryTotals.get(item.category) ?? { itemsCount: 0, revenueShare: 0 };
    entry.itemsCount += 1;
    categoryTotals.set(item.category, entry);
  }
  const menuById = new Map(db.menu.map((m) => [m.id, m]));
  const productTotals = new Map<
    string,
    { menuItemId: string; name: string; category: string; quantity: number; revenue: number }
  >();

  for (const ord of validOrders) {
    for (const line of ord.items) {
      const m = menuById.get(line.menuItemId);
      const cat = m?.category || line.category || 'Meals';
      const entry = categoryTotals.get(cat);
      if (entry) {
        entry.revenueShare += line.price * line.quantity;
      }
      const prod = productTotals.get(line.menuItemId) ?? {
        menuItemId: line.menuItemId,
        name: line.name,
        category: cat,
        quantity: 0,
        revenue: 0,
      };
      prod.quantity += line.quantity;
      prod.revenue += line.price * line.quantity;
      productTotals.set(line.menuItemId, prod);
    }
  }

  const bestSellingProducts = Array.from(productTotals.values())
    .sort((a, b) => b.revenue - a.revenue || b.quantity - a.quantity)
    .slice(0, 8);

  const revenueMap = new Map<string, { revenue: number; orders: number; tax: number }>();
  for (const d of db.dailySales) {
    revenueMap.set(d.date, {
      revenue: d.grossRevenue,
      orders: d.totalOrders,
      tax: Math.round(d.grossRevenue * ((db.settings?.gstRate ?? 5) / 105)),
    });
  }
  for (const o of validOrders) {
    const dateKey = o.createdAt.slice(0, 10);
    if (!db.dailySales.some((ds) => ds.date === dateKey)) {
      const cur = revenueMap.get(dateKey) ?? { revenue: 0, orders: 0, tax: 0 };
      cur.revenue += Math.max(0, o.total - (o.refundAmount || 0));
      cur.orders += 1;
      cur.tax += o.tax;
      revenueMap.set(dateKey, cur);
    }
  }
  const revenueSeries = Array.from(revenueMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([label, stats]) => ({
      label,
      revenue: stats.revenue,
      orders: stats.orders,
      tax: stats.tax,
    }));

  return {
    totalRevenue,
    todayRevenue,
    totalOrders: validOrders.length,
    todayOrdersCount: todayOrders.length,
    totalCustomers: db.customers.length,
    activeOrdersCount,
    pendingOrdersCount,
    avgOrderValue,
    confirmedReservations,
    lowStockCount,
    pendingEnquiries,
    avgRating,
    totalGstCollected,
    totalRefunds,
    bestSellingProducts,
    revenueSeries,
    categoryBreakdown: Array.from(categoryTotals.entries()).map(([category, stats]) => ({
      category,
      itemsCount: stats.itemsCount,
      revenueShare: stats.revenueShare,
    })),
  };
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
    stored.lastRelayStatus = scriptOk
      ? `Delivered (${response.status})`
      : `Error (${scriptError || response.status})`;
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
  'Customer Details': [
    'ID',
    'Name',
    'Phone',
    'Email',
    'Loyalty Tier',
    'Visits',
    'Total Spent (INR)',
    'Favorite Dish',
    'Joined At',
    'Category',
    'Loyalty Points',
    'Birthday',
  ],
  'Staff Details': ['ID', 'Name', 'Role', 'Station', 'Shift', 'Phone', 'Status', 'Joined At'],
  'Order Details': [
    'ID',
    'Order Number',
    'Customer Name',
    'Phone',
    'Service Type',
    'Table/Address',
    'Items Summary',
    'Subtotal',
    'Tax',
    'Total',
    'Status',
    'Payment Method',
    'Payment Status',
    'Created At',
  ],
  'Inventory Details': [
    'ID',
    'Ingredient',
    'Category',
    'Stock Qty',
    'Unit',
    'Reorder Level',
    'Supplier',
    'Last Updated',
  ],
  'Menu Details': [
    'ID',
    'Item Name',
    'Category',
    'Price (INR)',
    'Spice Level',
    'Prep Minutes',
    'Dietary',
    'Available',
    'Signature',
    'Description',
  ],
  Payments: [
    'ID',
    'Order ID',
    'Order Number',
    'Customer Name',
    'Amount (INR)',
    'Method',
    'Status',
    'Transaction Ref',
    'Timestamp',
  ],
  'Customer Enquiries': [
    'ID',
    'Name',
    'Email',
    'Phone',
    'Enquiry Type',
    'Guests',
    'Event Date',
    'Message',
    'Status',
    'Created At',
  ],
  Reservations: [
    'ID',
    'Booking Ref',
    'Guest Name',
    'Phone',
    'Email',
    'Date',
    'Time Slot',
    'Party Size',
    'Seating',
    'Special Requests',
    'Status',
    'Created At',
  ],
  Feedback: ['ID', 'Guest Name', 'Rating', 'Favorite Dish', 'Comment', 'Visit Date', 'Status'],
  'Daily Sales': [
    'Date',
    'Total Orders',
    'Gross Revenue (INR)',
    'Dine-In Revenue',
    'Takeaway Revenue',
    'Top Category',
    'Avg Order Value',
  ],
};

function buildSheetRowsForDatabase(db: CrmDatabase): Record<string, (string | number | boolean)[][]> {
  return {
    'Customer Details': [
      SHEET_HEADERS['Customer Details'],
      ...db.customers.map((c) => [
        c.id,
        c.name,
        c.phone,
        c.email,
        c.loyaltyTier,
        c.visits,
        c.totalSpent,
        c.favoriteDish,
        c.joinedAt,
        c.customerCategory || 'Regular',
        c.loyaltyPoints || 0,
        c.birthday || '',
      ]),
    ],
    'Staff Details': [
      SHEET_HEADERS['Staff Details'],
      ...db.staff.map((s) => [
        s.id,
        s.name,
        s.role,
        s.station,
        s.shift,
        s.phone,
        s.status,
        s.joinedAt,
      ]),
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
      ...db.inventory.map((i) => [
        i.id,
        i.ingredient,
        i.category,
        i.stockQty,
        i.unit,
        i.reorderLevel,
        i.supplier,
        i.lastUpdated,
      ]),
    ],
    'Menu Details': [
      SHEET_HEADERS['Menu Details'],
      ...db.menu.map((m) => [
        m.id,
        m.name,
        m.category,
        m.price,
        m.spiceLevel,
        m.prepMinutes,
        m.dietary,
        m.available ? 'Yes' : 'No',
        m.signature ? 'Yes' : 'No',
        m.description,
      ]),
    ],
    Payments: [
      SHEET_HEADERS.Payments,
      ...db.payments.map((p) => [
        p.id,
        p.orderId,
        p.orderNumber,
        p.customerName,
        p.amount,
        p.method,
        p.status,
        p.transactionRef,
        p.timestamp,
      ]),
    ],
    'Customer Enquiries': [
      SHEET_HEADERS['Customer Enquiries'],
      ...db.enquiries.map((e) => [
        e.id,
        e.name,
        e.email,
        e.phone,
        e.enquiryType,
        e.guests,
        e.eventDate,
        e.message,
        e.status,
        e.createdAt,
      ]),
    ],
    Reservations: [
      SHEET_HEADERS.Reservations,
      ...db.reservations.map((r) => [
        r.id,
        r.bookingRef,
        r.guestName,
        r.phone,
        r.email,
        r.date,
        r.timeSlot,
        r.partySize,
        r.seatingPreference,
        r.specialRequests,
        r.status,
        r.createdAt,
      ]),
    ],
    Feedback: [
      SHEET_HEADERS.Feedback,
      ...db.feedback.map((f) => [
        f.id,
        f.guestName,
        f.rating,
        f.favoriteDish,
        f.comment,
        f.visitDate,
        f.status,
      ]),
    ],
    'Daily Sales': [
      SHEET_HEADERS['Daily Sales'],
      ...db.dailySales.map((d) => [
        d.date,
        d.totalOrders,
        d.grossRevenue,
        d.dineInRevenue,
        d.takeawayRevenue,
        d.topCategory,
        d.avgOrderValue,
      ]),
    ],
  };
}

function validateAndApplyCoupon(
  coupon: CouponRecord | undefined,
  subtotal: number
): { valid: boolean; discount: number; error?: string } {
  if (!coupon) return { valid: false, discount: 0, error: 'Coupon code not found' };
  if (!coupon.active) return { valid: false, discount: 0, error: 'Coupon is currently inactive' };
  if (coupon.validUntil && coupon.validUntil < new Date().toISOString().slice(0, 10)) {
    return { valid: false, discount: 0, error: 'Coupon has expired' };
  }
  if (subtotal < coupon.minOrderAmount) {
    return {
      valid: false,
      discount: 0,
      error: `Minimum order ₹${coupon.minOrderAmount} required for ${coupon.code}`,
    };
  }
  let discount =
    coupon.discountType === 'Percent'
      ? Math.round((subtotal * coupon.discountValue) / 100)
      : Math.round(coupon.discountValue);
  if (coupon.maxDiscount && coupon.maxDiscount > 0) {
    discount = Math.min(discount, coupon.maxDiscount);
  }
  discount = Math.min(subtotal, Math.max(0, discount));
  return { valid: true, discount };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  // Ensure initial backup exists on startup
  const startupDb = ensureDb();
  if (startupDb.settings?.autoBackupEnabled && listBackupSnapshots().length === 0) {
    createBackupSnapshot(startupDb, 'auto');
    saveDb(startupDb, true);
  }

  // Periodic automatic database backup every 15 minutes
  setInterval(() => {
    try {
      const db = ensureDb();
      if (db.settings?.autoBackupEnabled) {
        createBackupSnapshot(db, 'auto');
        saveDb(db, true);
      }
    } catch {
      // Non-fatal background backup tick
    }
  }, 15 * 60 * 1000);

  // =========================================================================
  // 1. AUTHENTICATION & RBAC ENDPOINTS
  // =========================================================================
  app.get('/api/auth/status', (req: Request, res: Response) => {
    const authDb = readAuthDb();
    const user = extractBearerUser(req);
    res.json({
      initialized: authDb.users.length > 0,
      user,
    });
  });

  app.post('/api/auth/setup-admin', (req: Request, res: Response) => {
    const authDb = readAuthDb();
    if (authDb.users.length > 0) {
      res.status(409).json({
        error: 'Super Admin account is already configured. Please sign in with your staff credentials.',
      });
      return;
    }

    const name = sanitizeText(req.body.name, 80);
    const email = sanitizeText(req.body.email, 120).toLowerCase();
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    const phone = sanitizeText(req.body.phone, 24) || '+91 98200 00001';

    if (!name || !email || !email.includes('@')) {
      res.status(400).json({ error: 'Valid name and work email are required' });
      return;
    }
    if (password.length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters long' });
      return;
    }

    const { salt, hash } = hashPassword(password);
    const db = ensureDb();
    let staffId = db.staff.find((s) => s.email?.toLowerCase() === email)?.id;
    if (!staffId) {
      staffId = `stf-${Date.now().toString().slice(-4)}`;
      db.staff.unshift({
        id: staffId,
        name,
        role: 'Cafe Founder & Super Admin',
        accessRole: 'Super Admin',
        email,
        station: 'Executive HQ',
        shift: 'Full Day',
        phone,
        status: 'On Duty',
        ordersHandled: 0,
        salesProcessed: 0,
        joinedAt: new Date().toISOString().slice(0, 10),
      });
      saveDb(db);
    }

    const newUser: StoredAuthUser = {
      id: `usr-${Date.now().toString(36)}`,
      name,
      email,
      role: 'Super Admin',
      staffId,
      salt,
      passwordHash: hash,
      active: true,
      createdAt: new Date().toISOString(),
    };
    authDb.users.push(newUser);
    saveAuthDb(authDb);

    const sessionUser: AuthenticatedUser = {
      id: newUser.id,
      name: newUser.name,
      email: newUser.email,
      role: newUser.role,
      staffId: newUser.staffId,
    };
    const token = signSessionToken(sessionUser);
    res.status(201).json({ token, user: sessionUser });
  });

  app.post('/api/auth/login', (req: Request, res: Response) => {
    const email = sanitizeText(req.body.email, 120).toLowerCase();
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required' });
      return;
    }
    const authDb = readAuthDb();
    const found = authDb.users.find((u) => u.email === email && u.active);
    if (!found || !verifyPassword(password, found.salt, found.passwordHash)) {
      res.status(401).json({ error: 'Invalid staff email or password' });
      return;
    }
    const sessionUser: AuthenticatedUser = {
      id: found.id,
      name: found.name,
      email: found.email,
      role: found.role,
      staffId: found.staffId,
    };
    const token = signSessionToken(sessionUser);
    res.json({ token, user: sessionUser });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.json({ user: req.crmUser });
  });

  app.get(
    '/api/auth/accounts',
    requireRoles('Super Admin', 'Manager'),
    (_req: AuthenticatedRequest, res: Response) => {
      const authDb = readAuthDb();
      res.json({
        accounts: authDb.users.map((u) => ({
          id: u.id,
          name: u.name,
          email: u.email,
          role: u.role,
          staffId: u.staffId,
          active: u.active,
          createdAt: u.createdAt,
        })),
      });
    }
  );

  app.post(
    '/api/auth/accounts',
    requireRoles('Super Admin', 'Manager'),
    (req: AuthenticatedRequest, res: Response) => {
      const name = sanitizeText(req.body.name, 80);
      const email = sanitizeText(req.body.email, 120).toLowerCase();
      const role = req.body.role as StaffRole;
      const password = typeof req.body.password === 'string' ? req.body.password : '';
      const staffId = sanitizeText(req.body.staffId, 40) || undefined;

      if (!name || !email || !STAFF_ROLES.includes(role)) {
        res.status(400).json({ error: 'Valid name, email, and role are required' });
        return;
      }
      if (role === 'Super Admin' && req.crmUser?.role !== 'Super Admin') {
        res.status(403).json({ error: 'Only a Super Admin can assign Super Admin credentials' });
        return;
      }
      if (password.length < 6) {
        res.status(400).json({ error: 'Password must be at least 6 characters long' });
        return;
      }

      const authDb = readAuthDb();
      const existingIdx = authDb.users.findIndex((u) => u.email === email);
      const { salt, hash } = hashPassword(password);

      if (existingIdx !== -1) {
        if (authDb.users[existingIdx].role === 'Super Admin' && req.crmUser?.role !== 'Super Admin') {
          res.status(403).json({ error: 'Cannot modify a Super Admin account' });
          return;
        }
        authDb.users[existingIdx] = {
          ...authDb.users[existingIdx],
          name,
          role,
          staffId: staffId || authDb.users[existingIdx].staffId,
          salt,
          passwordHash: hash,
          active: true,
        };
        saveAuthDb(authDb);
        const u = authDb.users[existingIdx];
        res.json({
          account: {
            id: u.id,
            name: u.name,
            email: u.email,
            role: u.role,
            staffId: u.staffId,
            active: u.active,
            createdAt: u.createdAt,
          },
        });
        return;
      }

      const created: StoredAuthUser = {
        id: `usr-${Date.now().toString(36)}`,
        name,
        email,
        role,
        staffId,
        salt,
        passwordHash: hash,
        active: true,
        createdAt: new Date().toISOString(),
      };
      authDb.users.push(created);
      saveAuthDb(authDb);

      res.status(201).json({
        account: {
          id: created.id,
          name: created.name,
          email: created.email,
          role: created.role,
          staffId: created.staffId,
          active: created.active,
          createdAt: created.createdAt,
        },
      });
    }
  );

  // =========================================================================
  // 2. REAL-TIME SSE STREAM FOR POS / KDS / DASHBOARD
  // =========================================================================
  app.get('/api/events', (req: Request, res: Response) => {
    const queryToken = typeof req.query.token === 'string' ? req.query.token : '';
    const user = extractBearerUser(req) || (queryToken ? verifySessionToken(queryToken) : null);
    if (!user) {
      res.status(401).json({ error: 'Authentication required for live stream' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();
    res.write(`data: ${JSON.stringify({ type: 'connected', role: user.role })}\n\n`);

    sseClients.add(res);
    const keepAlive = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(keepAlive);
        sseClients.delete(res);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(keepAlive);
      sseClients.delete(res);
    });
  });

  // =========================================================================
  // 3. PUBLIC BOOTSTRAP & GUEST INTERACTION ENDPOINTS
  // =========================================================================
  app.get('/api/bootstrap', (_req: Request, res: Response) => {
    const db = ensureDb();
    const cfg = readSheetsConfig();
    const today = new Date().toISOString().slice(0, 10);
    const activeCoupons = (db.coupons || [])
      .filter((c) => c.active && (!c.validUntil || c.validUntil >= today))
      .map((c) => ({
        id: c.id,
        code: c.code,
        title: c.title,
        discountType: c.discountType,
        discountValue: c.discountValue,
        minOrderAmount: c.minOrderAmount,
        maxDiscount: c.maxDiscount,
        active: c.active,
        validUntil: c.validUntil,
        usageCount: c.usageCount,
        campaignTag: c.campaignTag,
      }));
    res.json({
      menu: db.menu,
      feedback: db.feedback,
      tables: (db.tables || []).filter((t) => t.active),
      coupons: activeCoupons,
      settings: {
        gstRate: db.settings?.gstRate ?? 5,
        cafeName: db.settings?.cafeName || 'CAFETINA',
        cafeAddress: db.settings?.cafeAddress || '14 Courtyard Lane, Indiranagar, Bengaluru 560038',
        cafePhone: db.settings?.cafePhone || '+91 80 4120 9800',
        pointsPer100Inr: db.settings?.pointsPer100Inr ?? 10,
        pointValueInr: db.settings?.pointValueInr ?? 1,
      },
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

  app.post('/api/coupons/validate', (req: Request, res: Response) => {
    const db = ensureDb();
    const code = sanitizeText(req.body.code, 40).toUpperCase();
    const subtotal = Math.max(0, Number(req.body.subtotal) || 0);
    const coupon = (db.coupons || []).find((c) => c.code.toUpperCase() === code);
    const check = validateAndApplyCoupon(coupon, subtotal);
    if (!check.valid) {
      res.status(400).json({ error: check.error || 'Invalid coupon' });
      return;
    }
    res.json({ coupon, discount: check.discount });
  });

  app.post('/api/chat', async (req: Request, res: Response) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      res.status(503).json({
        code: 'MISSING_API_KEY',
        error:
          'Cafetina AI Assistant requires GEMINI_API_KEY to be configured in Settings > Secrets. Meanwhile, all menu browsing, custom ordering, coupons, table booking, and team messaging options work directly!',
      });
      return;
    }

    const message = sanitizeText(req.body.message, 800);
    if (!message) {
      res.status(400).json({ error: 'Please type a message or pick an option to chat.' });
      return;
    }

    const rawHistory = Array.isArray(req.body.history) ? req.body.history.slice(-10) : [];
    const db = ensureDb();
    const today = new Date().toISOString().slice(0, 10);
    const availableMenu = db.menu.filter((m) => m.available);
    const activeCoupons = (db.coupons || []).filter(
      (c) => c.active && (!c.validUntil || c.validUntil >= today)
    );

    const compactMenuCatalog = availableMenu
      .map(
        (m) =>
          `[${m.id}] ${m.name} | Cat:${getChatbotCategory(m)} (${m.category}) | Rs.${m.price} | Dietary:${m.dietary} | Flavor:${m.spiceLevel}${m.signature ? ' | Signature' : ''} | ${m.description}`
      )
      .join('\n');

    const couponsText = activeCoupons
      .map(
        (c) =>
          `${c.code}: ${c.title} (${c.discountType === 'Percent' ? `${c.discountValue}% off` : `Rs.${c.discountValue} flat off`}, min Rs.${c.minOrderAmount})`
      )
      .join(' | ');

    const cafeSettings = db.settings;
    const systemInstruction = `You are "Cafetina AI Assistant", the friendly, warm, professional 24/7 virtual cafe barista & concierge for CAFETINA.

PERSONALITY & STYLE:
- Warm, welcoming, conversational cafe personality. Use occasional coffee emojis like ☕❤️ (never excessive).
- Keep responses concise, helpful, and easy to scan (2-5 short sentences max).
- Recommend popular/signature items and food pairings naturally (e.g. Cappuccino + Chocolate Brownie, Masala Chai + Samosa, Cold Coffee + Grilled Sandwiches).

VERIFIED CAFETINA CAFE FACTS:
- Address: ${cafeSettings?.cafeAddress || '14 Courtyard Lane, Indiranagar, Bengaluru 560038'}
- Phone: ${cafeSettings?.cafePhone || '+91 80 4120 9800'}
- Hours: Open Daily 08:30 AM – 11:30 PM
- Seating Zones: Courtyard, Chef Counter, Main Hall, Rooftop
- Loyalty Program: Guests earn ${cafeSettings?.pointsPer100Inr ?? 10} Loyalty Points per ₹100 spent (1 pt = ₹${cafeSettings?.pointValueInr ?? 1} redeemable at checkout). Tiers: Bronze, Silver (₹4,500+), Gold / VIP (₹10,000+ or 12+ visits).
- Birthday Specials: Use code BDAYTREAT (₹150 off orders ₹600+), complimentary artisanal dessert surprise when booking a birthday table!
- Active Coupons: ${couponsText || 'CAFETINA10 (10% off above ₹350), BDAYTREAT (₹150 off above ₹600)'}
- Order Customizations Supported: Size (Regular, Medium +₹30, Large +₹60), Milk (Regular, Skim, Oat Milk +₹45, Almond Milk +₹45), Sugar Level (Normal, Less Sugar, Sugar-Free Stevia, Extra Sweet), and Toppings (Extra Espresso Shot +₹50, Whipped Cream +₹40, Roasted Hazelnut Syrup +₹45, Caramel Drizzle +₹35, Extra Cheese +₹55, Vanilla Gelato Scoop +₹65).

VERIFIED MENU & ALLERGEN RULES:
- ONLY recommend dishes and prices that exist in the VERIFIED MENU below. NEVER invent items, prices, or ingredients not listed.
- For allergen/ingredient questions, rely strictly on each item's Dietary tag and Description below. Note clearly that dairy items with coffee/tea can be customized to Oat Milk or Almond Milk.

VERIFIED MENU CATALOG:
${compactMenuCatalog}

RESPONSE FORMAT:
- Return strict JSON matching the schema:
  - "reply": Conversational response text answering the guest warmly.
  - "recommendedItemIds": Up to 4 exact item IDs from the VERIFIED MENU (e.g. ["bev-03", "des-01"]) whenever suggesting dishes/drinks/pairings, or [] if not needed.
  - "suggestedAction": One of "none", "menu", "order", "offers", "location", "reservation", "birthday", "loyalty", "team" to open an interactive helper card in chat when helpful.`;

    const contents = [
      ...rawHistory
        .filter(
          (turn: unknown): turn is { role: 'user' | 'assistant'; text: string } =>
            Boolean(turn) &&
            typeof turn === 'object' &&
            ((turn as { role?: string }).role === 'user' ||
              (turn as { role?: string }).role === 'assistant') &&
            typeof (turn as { text?: unknown }).text === 'string' &&
            (turn as { text: string }).text.trim().length > 0
        )
        .map((turn: { role: 'user' | 'assistant'; text: string }) => ({
          role: turn.role === 'assistant' ? ('model' as const) : ('user' as const),
          parts: [{ text: turn.text.slice(0, 800) }],
        })),
      { role: 'user' as const, parts: [{ text: message }] },
    ];

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });
      const callGemini = () =>
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents,
          config: {
            systemInstruction,
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                reply: { type: Type.STRING },
                recommendedItemIds: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                suggestedAction: {
                  type: Type.STRING,
                  enum: [
                    'none',
                    'menu',
                    'order',
                    'offers',
                    'location',
                    'reservation',
                    'birthday',
                    'loyalty',
                    'team',
                  ],
                },
              },
              required: ['reply', 'recommendedItemIds', 'suggestedAction'],
            },
          },
        });

      let response;
      try {
        response = await callGemini();
      } catch (firstErr) {
        const msg = firstErr instanceof Error ? firstErr.message : '';
        if (msg.includes('503') || msg.includes('UNAVAILABLE')) {
          await new Promise((r) => setTimeout(r, 700));
          response = await callGemini();
        } else {
          throw firstErr;
        }
      }

      const rawText = response.text || '';
      const parsed = JSON.parse(rawText) as {
        reply?: string;
        recommendedItemIds?: string[];
        suggestedAction?: string;
      };
      const validIds = new Set(availableMenu.map((m) => m.id));
      const cleanIds = Array.isArray(parsed.recommendedItemIds)
        ? parsed.recommendedItemIds.filter((id) => typeof id === 'string' && validIds.has(id)).slice(0, 4)
        : [];
      const allowedActions = new Set([
        'none',
        'menu',
        'order',
        'offers',
        'location',
        'reservation',
        'birthday',
        'loyalty',
        'team',
      ]);
      res.json({
        reply:
          (typeof parsed.reply === 'string' && parsed.reply.trim()) ||
          'I am right here to help with our coffee, menu pairings, orders, or table reservations! ☕',
        recommendedItemIds: cleanIds,
        suggestedAction: allowedActions.has(String(parsed.suggestedAction || ''))
          ? parsed.suggestedAction
          : 'none',
      });
    } catch (err) {
      const errMessage = err instanceof Error ? err.message : 'Unable to reach Cafetina AI right now';
      const isAuthErr =
        errMessage.includes('API_KEY_INVALID') ||
        errMessage.includes('PERMISSION_DENIED') ||
        errMessage.includes('403') ||
        errMessage.includes('401');
      const isUnavailable = errMessage.includes('503') || errMessage.includes('UNAVAILABLE');
      const status = errMessage.includes('429')
        ? 429
        : isAuthErr
          ? 403
          : isUnavailable
            ? 503
            : 502;
      res.status(status).json({
        code: isAuthErr ? 'INVALID_API_KEY' : isUnavailable ? 'SERVICE_BUSY' : 'GEMINI_ERROR',
        error: isAuthErr
          ? 'Please verify GEMINI_API_KEY in Settings > Secrets. Meanwhile, all interactive menu, ordering, coupon, reservation, and team buttons remain ready to use!'
          : isUnavailable
            ? 'Cafetina AI is experiencing a brief rush right now ☕ Please try again in a moment, or use our interactive Menu, Order & Quick Options below!'
            : 'Cafetina AI encountered a temporary issue. Please try again or use our interactive menu & quick buttons.',
      });
    }
  });

  // =========================================================================
  // 4. PROTECTED CRM WORKSPACE & SETTINGS ENDPOINTS
  // =========================================================================
  app.get('/api/crm/all', requireAuth, (_req: AuthenticatedRequest, res: Response) => {
    const db = ensureDb();
    res.json({
      ...db,
      analytics: computeAnalytics(db),
      backups: listBackupSnapshots(),
    });
  });

  app.get('/api/analytics', requireAuth, (_req: AuthenticatedRequest, res: Response) => {
    const db = ensureDb();
    res.json(computeAnalytics(db));
  });

  app.patch(
    '/api/settings',
    requireRoles('Super Admin', 'Manager'),
    (req: AuthenticatedRequest, res: Response) => {
      const db = ensureDb();
      const current = db.settings!;
      if (typeof req.body.gstRate === 'number' && Number.isFinite(req.body.gstRate)) {
        current.gstRate = Math.max(0, Math.min(28, Number(req.body.gstRate)));
      }
      if (typeof req.body.pointsPer100Inr === 'number' && Number.isFinite(req.body.pointsPer100Inr)) {
        current.pointsPer100Inr = Math.max(1, Math.min(100, Math.round(req.body.pointsPer100Inr)));
      }
      if (typeof req.body.pointValueInr === 'number' && Number.isFinite(req.body.pointValueInr)) {
        current.pointValueInr = Math.max(0.25, Math.min(10, Number(req.body.pointValueInr)));
      }
      if (typeof req.body.autoBackupEnabled === 'boolean') {
        current.autoBackupEnabled = req.body.autoBackupEnabled;
      }
      if (typeof req.body.cafeAddress === 'string' && req.body.cafeAddress.trim()) {
        current.cafeAddress = sanitizeText(req.body.cafeAddress, 180);
      }
      if (typeof req.body.cafePhone === 'string' && req.body.cafePhone.trim()) {
        current.cafePhone = sanitizeText(req.body.cafePhone, 30);
      }
      if (typeof req.body.gstin === 'string' && req.body.gstin.trim()) {
        current.gstin = sanitizeText(req.body.gstin, 30);
      }
      saveDb(db);
      broadcastEvent('settings_updated');
      res.json({ settings: current });
    }
  );

  // =========================================================================
  // 5. MENU MANAGEMENT (Public GET, Protected Create/Edit/Delete)
  // =========================================================================
  app.get('/api/menu', (_req: Request, res: Response) => {
    const db = ensureDb();
    res.json({ menu: db.menu });
  });

  app.post(
    '/api/menu',
    requireRoles('Super Admin', 'Manager'),
    async (req: AuthenticatedRequest, res: Response) => {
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
        posCategory: req.body.posCategory,
        price: Math.round(price),
        description: sanitizeText(req.body.description, 240) || 'Chef crafted CAFETINA specialty.',
        spiceLevel: (['Mild', 'Medium', 'Hot', 'Sweet', 'Savory'].includes(req.body.spiceLevel)
          ? req.body.spiceLevel
          : 'Medium') as MenuItem['spiceLevel'],
        prepMinutes: Math.max(4, Math.min(45, Number(req.body.prepMinutes) || 15)),
        available: true,
        dietary: (['Pure Veg', 'Veg · Contains Dairy', 'Vegan Friendly'].includes(req.body.dietary)
          ? req.body.dietary
          : 'Veg · Contains Dairy') as MenuItem['dietary'],
        imageUrl: db.menu.find((m) => m.category === category)?.imageUrl || db.menu[0].imageUrl,
      };
      db.menu.unshift(newItem);
      saveDb(db);
      broadcastEvent('menu_updated');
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
    }
  );

  app.patch(
    '/api/menu/:id',
    requireRoles('Super Admin', 'Manager', 'Kitchen Staff'),
    async (req: AuthenticatedRequest, res: Response) => {
      const db = ensureDb();
      const item = db.menu.find((m) => m.id === req.params.id);
      if (!item) {
        res.status(404).json({ error: 'Menu item not found' });
        return;
      }
      if (
        typeof req.body.price === 'number' &&
        Number.isFinite(req.body.price) &&
        req.body.price >= 10 &&
        req.body.price <= 25000
      ) {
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
      broadcastEvent('menu_updated');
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
    }
  );

  app.delete(
    '/api/menu/:id',
    requireRoles('Super Admin', 'Manager'),
    (req: AuthenticatedRequest, res: Response) => {
      const db = ensureDb();
      const idx = db.menu.findIndex((m) => m.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ error: 'Menu item not found' });
        return;
      }
      const [removed] = db.menu.splice(idx, 1);
      saveDb(db);
      broadcastEvent('menu_updated');
      res.json({ removedId: removed.id });
    }
  );

  // =========================================================================
  // 6. CUSTOMERS & LOYALTY PROGRAM
  // =========================================================================
  app.post('/api/customers', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const db = ensureDb();
    const name = sanitizeText(req.body.name, 80);
    const phone = sanitizeText(req.body.phone, 24);
    const email = sanitizeText(req.body.email, 120);
    const birthday = sanitizeText(req.body.birthday, 20) || undefined;
    if (!name || !phone) {
      res.status(400).json({ error: 'Customer name and phone are required' });
      return;
    }
    const visits = Math.max(1, Number(req.body.visits) || 1);
    const totalSpent = Math.max(0, Number(req.body.totalSpent) || 0);
    const newCustomer: CustomerRecord = {
      id: `cust-${Date.now().toString().slice(-5)}`,
      name,
      phone,
      email: email || 'guest@cafetina.in',
      birthday,
      loyaltyTier: (['Bronze', 'Silver', 'Gold'].includes(req.body.loyaltyTier)
        ? req.body.loyaltyTier
        : totalSpent >= 10000
          ? 'Gold'
          : totalSpent >= 4500
            ? 'Silver'
            : 'Bronze') as CustomerRecord['loyaltyTier'],
      customerCategory: (['New', 'Regular', 'VIP'].includes(req.body.customerCategory)
        ? req.body.customerCategory
        : deriveCustomerCategory(visits, totalSpent)) as CustomerRecord['customerCategory'],
      visits,
      totalSpent,
      loyaltyPoints: Math.max(0, Number(req.body.loyaltyPoints) || Math.round(totalSpent * 0.1) + 50),
      referralCode: `CAF-${name.replace(/[^a-zA-Z]/g, '').slice(0, 4).toUpperCase() || 'VIP'}${Math.floor(100 + Math.random() * 899)}`,
      favoriteDish: sanitizeText(req.body.favoriteDish, 80) || 'Masala Chai',
      joinedAt: new Date().toISOString().slice(0, 10),
    };
    db.customers.unshift(newCustomer);
    saveDb(db);
    broadcastEvent('customer_updated');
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
          newCustomer.customerCategory || 'New',
          newCustomer.loyaltyPoints || 0,
          newCustomer.birthday || '',
        ],
      },
    ];
    const relay = await relayToAppsScript('ADD_CUSTOMER', 'Customer Details', newCustomer, appendRows);
    res.status(201).json({ customer: newCustomer, sheetAppends: appendRows, appsScriptRelayed: relay.relayed });
  });

  app.patch('/api/customers/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const db = ensureDb();
    const cust = db.customers.find((c) => c.id === req.params.id);
    if (!cust) {
      res.status(404).json({ error: 'Customer not found' });
      return;
    }
    if (typeof req.body.birthday === 'string') {
      cust.birthday = sanitizeText(req.body.birthday, 20);
    }
    if (['New', 'Regular', 'VIP'].includes(req.body.customerCategory)) {
      cust.customerCategory = req.body.customerCategory;
    }
    if (typeof req.body.favoriteDish === 'string' && req.body.favoriteDish.trim()) {
      cust.favoriteDish = sanitizeText(req.body.favoriteDish, 80);
    }
    if (typeof req.body.email === 'string' && req.body.email.trim()) {
      cust.email = sanitizeText(req.body.email, 120);
    }
    saveDb(db);
    broadcastEvent('customer_updated');
    res.json({ customer: cust });
  });

  app.post(
    '/api/loyalty/award',
    requireRoles('Super Admin', 'Manager', 'Cashier'),
    (req: AuthenticatedRequest, res: Response) => {
      const db = ensureDb();
      const customerId = sanitizeText(req.body.customerId, 40);
      const type = (['Earn', 'Redeem', 'Birthday', 'Referral', 'VIP Bonus'].includes(req.body.type)
        ? req.body.type
        : 'VIP Bonus') as RewardHistoryRecord['type'];
      const pointsRaw = Math.round(Number(req.body.points) || 0);
      const description = sanitizeText(req.body.description, 160) || `${type} loyalty adjustment`;

      const cust = db.customers.find((c) => c.id === customerId);
      if (!cust || pointsRaw <= 0) {
        res.status(400).json({ error: 'Valid customer and positive point amount required' });
        return;
      }
      const currentPoints = cust.loyaltyPoints || 0;
      if (type === 'Redeem' && pointsRaw > currentPoints) {
        res.status(400).json({ error: 'Insufficient loyalty points balance' });
        return;
      }

      cust.loyaltyPoints = type === 'Redeem' ? currentPoints - pointsRaw : currentPoints + pointsRaw;
      const entry: RewardHistoryRecord = {
        id: `rew-${Date.now().toString().slice(-6)}`,
        customerId: cust.id,
        customerName: cust.name,
        type,
        points: type === 'Redeem' ? -pointsRaw : pointsRaw,
        description,
        createdAt: new Date().toISOString().slice(0, 10),
      };
      db.rewardHistory = [entry, ...(db.rewardHistory || [])];
      saveDb(db);
      broadcastEvent('loyalty_updated');
      res.status(201).json({ customer: cust, reward: entry });
    }
  );

  // =========================================================================
  // 7. ORDERS, POS BILLING, KOT, REFUNDS & KDS
  // =========================================================================
  app.post('/api/orders', async (req: Request, res: Response) => {
    const db = ensureDb();
    const staffUser = extractBearerUser(req);
    const customerName = sanitizeText(req.body.customerName, 80);
    const customerPhone = sanitizeText(req.body.customerPhone, 24);
    const serviceType = (['Dine-In', 'Takeaway', 'Delivery', 'Online'].includes(req.body.serviceType)
      ? req.body.serviceType
      : 'Dine-In') as OrderRecord['serviceType'];
    const orderSource = (['Website', 'POS', 'QR Table'].includes(req.body.orderSource)
      ? req.body.orderSource
      : staffUser
        ? 'POS'
        : 'Website') as OrderRecord['orderSource'];
    const tableNumber = sanitizeText(req.body.tableNumber, 24) || undefined;
    const tableOrAddress =
      sanitizeText(req.body.tableOrAddress, 140) || (tableNumber ? `Table ${tableNumber}` : 'Main Hall');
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
      const qty = Math.max(1, Math.min(40, Math.round(Number(line.quantity) || 1)));
      if (menuItem && menuItem.available) {
        const custom = resolveLineCustomization(menuItem, {
          sizeId: typeof line.sizeId === 'string' ? line.sizeId : undefined,
          milkId: typeof line.milkId === 'string' ? line.milkId : undefined,
          sugarId: typeof line.sugarId === 'string' ? line.sugarId : undefined,
          toppingIds: Array.isArray(line.toppingIds)
            ? line.toppingIds.filter((t: unknown): t is string => typeof t === 'string')
            : undefined,
          extraNote: sanitizeText(line.notes, 80) || undefined,
        });
        orderLines.push({
          menuItemId: menuItem.id,
          name: menuItem.name,
          price: menuItem.price + custom.addonsPrice,
          addonsPrice: custom.addonsPrice || undefined,
          quantity: qty,
          category: menuItem.category,
          notes: custom.notes || sanitizeText(line.notes, 80) || undefined,
        });
      }
    }

    if (orderLines.length === 0) {
      res.status(400).json({ error: 'No available menu items found in order' });
      return;
    }

    const subtotal = orderLines.reduce((sum, l) => sum + l.price * l.quantity, 0);

    // Compute discounts (Coupon / Manual POS discount / Loyalty points redemption)
    let discount = 0;
    let discountCode = sanitizeText(req.body.discountCode, 40).toUpperCase() || undefined;
    if (discountCode) {
      const coupon = (db.coupons || []).find((c) => c.code.toUpperCase() === discountCode);
      const check = validateAndApplyCoupon(coupon, subtotal);
      if (check.valid && coupon) {
        discount += check.discount;
        coupon.usageCount += 1;
      } else {
        discountCode = undefined;
      }
    }

    if (staffUser && typeof req.body.manualDiscount === 'number' && req.body.manualDiscount > 0) {
      discount += Math.round(req.body.manualDiscount);
    }

    const existingCustomer = db.customers.find(
      (c) => c.phone.replace(/\s+/g, '') === customerPhone.replace(/\s+/g, '')
    );

    let pointsRedeemed = 0;
    const requestedPoints = Math.max(0, Math.round(Number(req.body.pointsToRedeem) || 0));
    if (requestedPoints > 0 && existingCustomer && (existingCustomer.loyaltyPoints || 0) >= requestedPoints) {
      const pointValue = db.settings?.pointValueInr ?? 1;
      const maxPointsUsable = Math.floor(Math.max(0, subtotal - discount) / pointValue);
      pointsRedeemed = Math.min(requestedPoints, maxPointsUsable);
      discount += Math.round(pointsRedeemed * pointValue);
    }

    discount = Math.min(subtotal, Math.max(0, discount));
    const taxableAmount = Math.max(0, subtotal - discount);
    const configuredRate = db.settings?.gstRate ?? 5;
    const taxRate =
      staffUser && typeof req.body.taxRate === 'number' && Number.isFinite(req.body.taxRate)
        ? Math.max(0, Math.min(28, Number(req.body.taxRate)))
        : configuredRate;
    const tax = Math.round((taxableAmount * taxRate) / 100);
    const total = taxableAmount + tax;

    const nowIso = new Date().toISOString();
    const today = nowIso.slice(0, 10);
    const orderNumber = `CAF-${Math.floor(5100 + Math.random() * 4800)}`;
    const kotNumber = `KOT-${String(101 + db.orders.length).padStart(3, '0')}`;

    const order: OrderRecord = {
      id: `ord-${Date.now()}`,
      orderNumber,
      kotNumber,
      customerName,
      customerPhone,
      customerId: existingCustomer?.id,
      serviceType,
      orderSource,
      tableOrAddress,
      tableNumber,
      items: orderLines,
      subtotal,
      discount,
      discountCode,
      pointsRedeemed: pointsRedeemed || undefined,
      taxRate,
      tax,
      total,
      status: 'New',
      paymentMethod,
      paymentStatus: paymentMethod === 'Cash' && orderSource !== 'POS' ? 'Pending' : 'Paid',
      servedBy: staffUser?.name,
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

    const pointsEarned = Math.max(
      1,
      Math.floor((total / 100) * (db.settings?.pointsPer100Inr ?? 10))
    );

    let customerRecord: CustomerRecord;
    if (existingCustomer) {
      existingCustomer.visits += 1;
      existingCustomer.totalSpent += total;
      existingCustomer.favoriteDish = orderLines[0].name;
      existingCustomer.loyaltyPoints = Math.max(
        0,
        (existingCustomer.loyaltyPoints || 0) - pointsRedeemed + pointsEarned
      );
      if (existingCustomer.totalSpent >= 10000) existingCustomer.loyaltyTier = 'Gold';
      else if (existingCustomer.totalSpent >= 4500) existingCustomer.loyaltyTier = 'Silver';
      existingCustomer.customerCategory = deriveCustomerCategory(
        existingCustomer.visits,
        existingCustomer.totalSpent
      );
      customerRecord = existingCustomer;
    } else {
      customerRecord = {
        id: `cust-${Date.now().toString().slice(-5)}`,
        name: customerName,
        phone: customerPhone,
        email: sanitizeText(req.body.customerEmail, 120) || 'guest@cafetina.in',
        birthday: sanitizeText(req.body.birthday, 20) || undefined,
        loyaltyTier: total >= 4500 ? 'Silver' : 'Bronze',
        customerCategory: deriveCustomerCategory(1, total),
        visits: 1,
        totalSpent: total,
        loyaltyPoints: pointsEarned,
        referralCode: `CAF-${customerName.replace(/[^a-zA-Z]/g, '').slice(0, 4).toUpperCase() || 'VIP'}${Math.floor(100 + Math.random() * 899)}`,
        favoriteDish: orderLines[0].name,
        joinedAt: today,
      };
      db.customers.unshift(customerRecord);
      order.customerId = customerRecord.id;
    }

    // Log loyalty history
    db.rewardHistory = db.rewardHistory || [];
    if (pointsRedeemed > 0) {
      db.rewardHistory.unshift({
        id: `rew-${Date.now().toString().slice(-5)}-r`,
        customerId: customerRecord.id,
        customerName: customerRecord.name,
        type: 'Redeem',
        points: -pointsRedeemed,
        description: `Redeemed at checkout for ${order.orderNumber}`,
        orderNumber: order.orderNumber,
        createdAt: today,
      });
    }
    db.rewardHistory.unshift({
      id: `rew-${Date.now().toString().slice(-5)}-e`,
      customerId: customerRecord.id,
      customerName: customerRecord.name,
      type: 'Earn',
      points: pointsEarned,
      description: `Earned on ${order.orderSource} order ${order.orderNumber}`,
      orderNumber: order.orderNumber,
      createdAt: today,
    });

    // Track staff POS throughput
    if (staffUser?.staffId) {
      const staffRec = db.staff.find((s) => s.id === staffUser.staffId);
      if (staffRec) {
        staffRec.ordersHandled = (staffRec.ordersHandled || 0) + 1;
        staffRec.salesProcessed = (staffRec.salesProcessed || 0) + total;
      }
    }

    let todaySales = db.dailySales.find((d) => d.date === today);
    if (!todaySales) {
      todaySales = {
        date: today,
        totalOrders: 0,
        grossRevenue: 0,
        dineInRevenue: 0,
        takeawayRevenue: 0,
        topCategory: orderLines[0].category || 'Indian Food',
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
    broadcastEvent('order_created', { orderNumber: order.orderNumber, orderSource });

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
          order.items
            .map((i) => `${i.name}${i.notes ? ` (${i.notes})` : ''} x${i.quantity}`)
            .join(', '),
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
          customerRecord.customerCategory || 'Regular',
          customerRecord.loyaltyPoints || 0,
          customerRecord.birthday || '',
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
      pointsEarned,
      analytics: computeAnalytics(db),
      sheetAppends,
      appsScriptRelayed: relay.relayed,
    });
  });

  app.patch('/api/orders/:id/status', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const db = ensureDb();
    const order = db.orders.find((o) => o.id === req.params.id);
    if (!order) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }
    const nextStatus = req.body.status as OrderStatus;
    if (!['New', 'Pending', 'Preparing', 'Ready', 'Completed', 'Served', 'Cancelled'].includes(nextStatus)) {
      res.status(400).json({ error: 'Invalid order status' });
      return;
    }
    order.status = nextStatus;
    order.updatedAt = new Date().toISOString();
    let updatedPayment: PaymentRecord | undefined;
    if ((nextStatus === 'Completed' || nextStatus === 'Served') && order.paymentStatus === 'Pending') {
      order.paymentStatus = 'Paid';
      const pmt = db.payments.find((p) => p.orderId === order.id);
      if (pmt) {
        pmt.status = 'Paid';
        updatedPayment = pmt;
      }
    }
    saveDb(db);
    broadcastEvent('order_updated', { orderId: order.id, status: nextStatus });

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

  app.post(
    '/api/orders/:id/refund',
    requireRoles('Super Admin', 'Manager', 'Cashier'),
    async (req: AuthenticatedRequest, res: Response) => {
      const db = ensureDb();
      const order = db.orders.find((o) => o.id === req.params.id);
      if (!order) {
        res.status(404).json({ error: 'Order not found' });
        return;
      }
      const requestedAmount = Number(req.body.refundAmount ?? order.total);
      const reason = sanitizeText(req.body.reason, 200) || 'Customer refund approved';
      if (!Number.isFinite(requestedAmount) || requestedAmount <= 0 || requestedAmount > order.total) {
        res.status(400).json({ error: `Refund amount must be between ₹1 and ₹${order.total}` });
        return;
      }
      order.refundAmount = Math.round(requestedAmount);
      order.refundReason = reason;
      order.refundedAt = new Date().toISOString();
      order.paymentStatus = order.refundAmount >= order.total ? 'Refunded' : 'Partially Refunded';
      if (order.refundAmount >= order.total) {
        order.status = 'Cancelled';
      }

      const pmt = db.payments.find((p) => p.orderId === order.id);
      if (pmt) {
        pmt.status = order.paymentStatus;
        pmt.refundedAmount = order.refundAmount;
      }

      saveDb(db);
      broadcastEvent('order_updated', { orderId: order.id, refunded: true });
      res.json({ order, analytics: computeAnalytics(db) });
    }
  );

  // =========================================================================
  // 8. INVENTORY, SUPPLIERS & PURCHASES
  // =========================================================================
  app.patch(
    '/api/inventory/:id',
    requireRoles('Super Admin', 'Manager', 'Barista', 'Kitchen Staff'),
    async (req: AuthenticatedRequest, res: Response) => {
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
      broadcastEvent('inventory_updated');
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
    }
  );

  app.post(
    '/api/inventory',
    requireRoles('Super Admin', 'Manager'),
    (req: AuthenticatedRequest, res: Response) => {
      const db = ensureDb();
      const ingredient = sanitizeText(req.body.ingredient, 100);
      const category = sanitizeText(req.body.category, 60) || 'Food Ingredients';
      const stockQty = Math.max(0, Number(req.body.stockQty) || 0);
      const reorderLevel = Math.max(1, Number(req.body.reorderLevel) || 5);
      const unitCost = Math.max(1, Number(req.body.unitCost) || 100);
      const unit = sanitizeText(req.body.unit, 20) || 'kg';
      const supplier = sanitizeText(req.body.supplier, 80) || 'Direct Market';
      if (!ingredient) {
        res.status(400).json({ error: 'Ingredient name is required' });
        return;
      }
      const item: InventoryRecord = {
        id: `inv-${Date.now().toString().slice(-5)}`,
        ingredient,
        category,
        stockQty,
        unit,
        reorderLevel,
        unitCost,
        supplier,
        lastUpdated: new Date().toISOString().slice(0, 10),
      };
      db.inventory.unshift(item);
      saveDb(db);
      broadcastEvent('inventory_updated');
      res.status(201).json({ item });
    }
  );

  app.post(
    '/api/suppliers',
    requireRoles('Super Admin', 'Manager'),
    (req: AuthenticatedRequest, res: Response) => {
      const db = ensureDb();
      const name = sanitizeText(req.body.name, 90);
      const contactPerson = sanitizeText(req.body.contactPerson, 80);
      const phone = sanitizeText(req.body.phone, 24);
      const email = sanitizeText(req.body.email, 120);
      if (!name || !phone) {
        res.status(400).json({ error: 'Supplier name and phone are required' });
        return;
      }
      const supplier: SupplierRecord = {
        id: `sup-${Date.now().toString().slice(-4)}`,
        name,
        contactPerson: contactPerson || name,
        phone,
        email: email || 'orders@supplier.in',
        category: sanitizeText(req.body.category, 60) || 'Food Ingredients',
        leadTimeDays: Math.max(1, Number(req.body.leadTimeDays) || 2),
        address: sanitizeText(req.body.address, 140) || 'Bengaluru Hub',
        active: true,
      };
      db.suppliers = [supplier, ...(db.suppliers || [])];
      saveDb(db);
      res.status(201).json({ supplier });
    }
  );

  app.post(
    '/api/purchases',
    requireRoles('Super Admin', 'Manager'),
    (req: AuthenticatedRequest, res: Response) => {
      const db = ensureDb();
      const inventoryId = sanitizeText(req.body.inventoryId, 40);
      const supplierId = sanitizeText(req.body.supplierId, 40);
      const quantity = Number(req.body.quantity);
      const unitCost = Number(req.body.unitCost);
      const invoiceRef = sanitizeText(req.body.invoiceRef, 40) || `PO-${Date.now().toString().slice(-5)}`;

      const inv = db.inventory.find((i) => i.id === inventoryId);
      if (!inv || !Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(unitCost) || unitCost <= 0) {
        res.status(400).json({ error: 'Valid inventory item, quantity, and unit cost required' });
        return;
      }
      const sup = (db.suppliers || []).find((s) => s.id === supplierId);

      inv.stockQty = Math.round((inv.stockQty + quantity) * 10) / 10;
      inv.unitCost = Math.round(unitCost);
      inv.lastUpdated = new Date().toISOString().slice(0, 10);
      if (sup) {
        inv.supplier = sup.name;
        inv.supplierId = sup.id;
      }

      const purchase: PurchaseEntryRecord = {
        id: `pur-${Date.now().toString().slice(-5)}`,
        supplierId: sup?.id || 'direct',
        supplierName: sup?.name || inv.supplier,
        inventoryId: inv.id,
        ingredient: inv.ingredient,
        quantity,
        unit: inv.unit,
        unitCost: Math.round(unitCost),
        totalCost: Math.round(quantity * unitCost),
        invoiceRef,
        purchaseDate: new Date().toISOString().slice(0, 10),
        recordedBy: req.crmUser?.name || 'Manager',
      };
      db.purchases = [purchase, ...(db.purchases || [])];
      saveDb(db);
      broadcastEvent('inventory_updated');
      res.status(201).json({ purchase, item: inv });
    }
  );

  // =========================================================================
  // 9. STAFF & ATTENDANCE MANAGEMENT
  // =========================================================================
  app.post(
    '/api/staff',
    requireRoles('Super Admin', 'Manager'),
    async (req: AuthenticatedRequest, res: Response) => {
      const db = ensureDb();
      const name = sanitizeText(req.body.name, 80);
      const role = sanitizeText(req.body.role, 80);
      const accessRole = (STAFF_ROLES.includes(req.body.accessRole)
        ? req.body.accessRole
        : 'Cashier') as StaffRole;
      const station = sanitizeText(req.body.station, 80);
      const phone = sanitizeText(req.body.phone, 24);
      const email =
        sanitizeText(req.body.email, 120).toLowerCase() ||
        `${name.toLowerCase().replace(/[^a-z]/g, '').slice(0, 12)}@cafetina.in`;
      if (!name || !role) {
        res.status(400).json({ error: 'Staff name and role are required' });
        return;
      }
      const staff: StaffRecord = {
        id: `stf-${Date.now().toString().slice(-4)}`,
        name,
        role,
        accessRole,
        email,
        station: station || 'Main Kitchen',
        shift: (['Morning', 'Evening', 'Full Day'].includes(req.body.shift)
          ? req.body.shift
          : 'Full Day') as StaffRecord['shift'],
        phone: phone || '+91 98200 00000',
        status: 'On Duty',
        ordersHandled: 0,
        salesProcessed: 0,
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
    }
  );

  app.patch(
    '/api/staff/:id',
    requireRoles('Super Admin', 'Manager'),
    async (req: AuthenticatedRequest, res: Response) => {
      const db = ensureDb();
      const staff = db.staff.find((s) => s.id === req.params.id);
      if (!staff) {
        res.status(404).json({ error: 'Staff record not found' });
        return;
      }
      if (['On Duty', 'Off Duty', 'On Leave'].includes(req.body.status)) {
        staff.status = req.body.status;
      }
      if (STAFF_ROLES.includes(req.body.accessRole)) {
        staff.accessRole = req.body.accessRole;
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
    }
  );

  app.post('/api/attendance/clock', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const db = ensureDb();
    const staffId = sanitizeText(req.body.staffId, 40) || req.crmUser?.staffId || '';
    const action = req.body.action === 'out' ? 'out' : 'in';
    const staff = db.staff.find((s) => s.id === staffId);
    if (!staff) {
      res.status(404).json({ error: 'Staff member not found' });
      return;
    }
    const today = new Date().toISOString().slice(0, 10);
    const nowTime = new Date().toTimeString().slice(0, 5);
    db.attendance = db.attendance || [];
    let existing = db.attendance.find((a) => a.staffId === staff.id && a.date === today);

    if (action === 'in') {
      if (!existing) {
        existing = {
          id: `att-${Date.now().toString().slice(-5)}`,
          staffId: staff.id,
          staffName: staff.name,
          accessRole: staff.accessRole || 'Cashier',
          date: today,
          shift: staff.shift,
          checkIn: nowTime,
          status: 'Present',
        };
        db.attendance.unshift(existing);
      } else {
        existing.checkIn = existing.checkIn || nowTime;
        existing.status = 'Present';
      }
      staff.status = 'On Duty';
    } else if (existing) {
      existing.checkOut = nowTime;
      staff.status = 'Off Duty';
    } else {
      const rec: AttendanceRecord = {
        id: `att-${Date.now().toString().slice(-5)}`,
        staffId: staff.id,
        staffName: staff.name,
        accessRole: staff.accessRole || 'Cashier',
        date: today,
        shift: staff.shift,
        checkIn: '09:00',
        checkOut: nowTime,
        status: 'Present',
      };
      db.attendance.unshift(rec);
      existing = rec;
      staff.status = 'Off Duty';
    }
    saveDb(db);
    res.json({ attendance: existing, staff });
  });

  // =========================================================================
  // 10. RESERVATIONS, ENQUIRIES & FEEDBACK (Public Create, Protected Manage)
  // =========================================================================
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
        customerCategory: 'New',
        visits: 1,
        totalSpent: 0,
        loyaltyPoints: 50,
        referralCode: `CAF-${guestName.replace(/[^a-zA-Z]/g, '').slice(0, 4).toUpperCase() || 'VIP'}${Math.floor(100 + Math.random() * 899)}`,
        favoriteDish: 'Table Guest',
        joinedAt: new Date().toISOString().slice(0, 10),
      };
      db.customers.unshift(customerAdded);
    }

    saveDb(db);
    broadcastEvent('reservation_created', { bookingRef: reservation.bookingRef });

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
          customerAdded.customerCategory || 'New',
          customerAdded.loyaltyPoints || 50,
          customerAdded.birthday || '',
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

  app.patch('/api/reservations/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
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
    broadcastEvent('reservation_updated');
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
    broadcastEvent('enquiry_created');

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

  app.patch('/api/enquiries/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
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
    broadcastEvent('feedback_created');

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

  // =========================================================================
  // 11. MARKETING, COUPONS & QR TABLES
  // =========================================================================
  app.post(
    '/api/coupons',
    requireRoles('Super Admin', 'Manager'),
    (req: AuthenticatedRequest, res: Response) => {
      const db = ensureDb();
      const code = sanitizeText(req.body.code, 24).toUpperCase().replace(/\s+/g, '');
      const title = sanitizeText(req.body.title, 100);
      const discountValue = Number(req.body.discountValue);
      if (!code || !title || !Number.isFinite(discountValue) || discountValue <= 0) {
        res.status(400).json({ error: 'Valid coupon code, title, and discount value required' });
        return;
      }
      const coupon: CouponRecord = {
        id: `cpn-${Date.now().toString().slice(-5)}`,
        code,
        title,
        discountType: req.body.discountType === 'Flat' ? 'Flat' : 'Percent',
        discountValue: Math.round(discountValue),
        minOrderAmount: Math.max(0, Number(req.body.minOrderAmount) || 0),
        maxDiscount: req.body.maxDiscount ? Math.round(Number(req.body.maxDiscount)) : undefined,
        active: true,
        validUntil: sanitizeText(req.body.validUntil, 20) || '2027-12-31',
        usageCount: 0,
        campaignTag: (['General', 'Birthday', 'Festival', 'VIP', 'Retention'].includes(
          req.body.campaignTag
        )
          ? req.body.campaignTag
          : 'General') as CouponRecord['campaignTag'],
      };
      db.coupons = [coupon, ...(db.coupons || [])];
      saveDb(db);
      res.status(201).json({ coupon });
    }
  );

  app.patch(
    '/api/coupons/:id',
    requireRoles('Super Admin', 'Manager'),
    (req: AuthenticatedRequest, res: Response) => {
      const db = ensureDb();
      const coupon = (db.coupons || []).find((c) => c.id === req.params.id);
      if (!coupon) {
        res.status(404).json({ error: 'Coupon not found' });
        return;
      }
      if (typeof req.body.active === 'boolean') coupon.active = req.body.active;
      saveDb(db);
      res.json({ coupon });
    }
  );

  app.post(
    '/api/marketing/campaigns',
    requireRoles('Super Admin', 'Manager'),
    (req: AuthenticatedRequest, res: Response) => {
      const db = ensureDb();
      const title = sanitizeText(req.body.title, 120);
      const messageTemplate = sanitizeText(req.body.messageTemplate, 600);
      if (!title || !messageTemplate) {
        res.status(400).json({ error: 'Campaign title and message are required' });
        return;
      }
      const campaign: MarketingCampaignRecord = {
        id: `cmp-${Date.now().toString().slice(-5)}`,
        title,
        channel: (['WhatsApp', 'Birthday', 'Festival Offer', 'Retention', 'Promotional Notification'].includes(
          req.body.channel
        )
          ? req.body.channel
          : 'WhatsApp') as MarketingCampaignRecord['channel'],
        audience: (['All', 'New', 'Regular', 'VIP', 'Birthday Month'].includes(req.body.audience)
          ? req.body.audience
          : 'All') as MarketingCampaignRecord['audience'],
        messageTemplate,
        couponCode: sanitizeText(req.body.couponCode, 24).toUpperCase() || undefined,
        sentCount: 0,
        status: 'Draft',
        createdAt: new Date().toISOString().slice(0, 10),
      };
      db.marketingCampaigns = [campaign, ...(db.marketingCampaigns || [])];
      saveDb(db);
      res.status(201).json({ campaign });
    }
  );

  app.post(
    '/api/marketing/campaigns/:id/send',
    requireRoles('Super Admin', 'Manager'),
    (req: AuthenticatedRequest, res: Response) => {
      const db = ensureDb();
      const campaign = (db.marketingCampaigns || []).find((c) => c.id === req.params.id);
      if (!campaign) {
        res.status(404).json({ error: 'Campaign not found' });
        return;
      }
      const audienceCount = db.customers.filter((c) => {
        if (campaign.audience === 'All') return true;
        if (campaign.audience === 'Birthday Month') {
          const month = new Date().toISOString().slice(5, 7);
          return c.birthday?.slice(5, 7) === month;
        }
        return (c.customerCategory || 'Regular') === campaign.audience;
      }).length;
      campaign.status = 'Sent';
      campaign.sentCount = Math.max(1, audienceCount);
      campaign.lastSentAt = new Date().toISOString().slice(0, 10);
      saveDb(db);
      res.json({ campaign });
    }
  );

  app.post(
    '/api/tables',
    requireRoles('Super Admin', 'Manager'),
    (req: AuthenticatedRequest, res: Response) => {
      const db = ensureDb();
      const tableNumber = sanitizeText(req.body.tableNumber, 16).toUpperCase();
      const zone = (['Courtyard', 'Chef Counter', 'Main Hall', 'Rooftop'].includes(req.body.zone)
        ? req.body.zone
        : 'Main Hall') as CafeTableRecord['zone'];
      const seats = Math.max(1, Math.min(20, Number(req.body.seats) || 4));
      if (!tableNumber) {
        res.status(400).json({ error: 'Table number required' });
        return;
      }
      const table: CafeTableRecord = {
        id: `tbl-${Date.now().toString().slice(-4)}`,
        tableNumber,
        label: `Table ${tableNumber.replace(/^T/i, '')} · ${zone}`,
        zone,
        seats,
        active: true,
      };
      db.tables = [...(db.tables || []), table];
      saveDb(db);
      res.status(201).json({ table });
    }
  );

  app.patch(
    '/api/tables/:id',
    requireRoles('Super Admin', 'Manager'),
    (req: AuthenticatedRequest, res: Response) => {
      const db = ensureDb();
      const tbl = (db.tables || []).find((t) => t.id === req.params.id);
      if (!tbl) {
        res.status(404).json({ error: 'Table not found' });
        return;
      }
      if (typeof req.body.active === 'boolean') tbl.active = req.body.active;
      saveDb(db);
      res.json({ table: tbl });
    }
  );

  // =========================================================================
  // 12. AUTOMATIC & MANUAL DATABASE BACKUPS
  // =========================================================================
  app.get(
    '/api/backups',
    requireRoles('Super Admin', 'Manager'),
    (_req: AuthenticatedRequest, res: Response) => {
      res.json({ backups: listBackupSnapshots() });
    }
  );

  app.post(
    '/api/backups/create',
    requireRoles('Super Admin', 'Manager'),
    (_req: AuthenticatedRequest, res: Response) => {
      const db = ensureDb();
      const snapshot = createBackupSnapshot(db, 'manual');
      saveDb(db, true);
      res.status(201).json({ snapshot, backups: listBackupSnapshots() });
    }
  );

  app.post(
    '/api/backups/restore',
    requireRoles('Super Admin'),
    (req: AuthenticatedRequest, res: Response) => {
      const safeName = path.basename(sanitizeText(req.body.filename, 140));
      const resolved = path.resolve(BACKUPS_DIR, safeName);
      if (!safeName.endsWith('.json') || !resolved.startsWith(BACKUPS_DIR + path.sep) || !fs.existsSync(resolved)) {
        res.status(404).json({ error: 'Backup snapshot file not found' });
        return;
      }
      try {
        const currentDb = ensureDb();
        createBackupSnapshot(currentDb, 'auto');
        const parsed = JSON.parse(fs.readFileSync(resolved, 'utf8')) as { database?: CrmDatabase };
        if (!parsed.database || !Array.isArray(parsed.database.menu)) {
          res.status(400).json({ error: 'Corrupt or incompatible backup archive' });
          return;
        }
        const migrated = migrateDatabaseWithErpDefaults(parsed.database).db;
        saveDb(migrated, true);
        broadcastEvent('db_restored');
        res.json({ restored: true, backups: listBackupSnapshots() });
      } catch {
        res.status(500).json({ error: 'Failed to restore backup archive' });
      }
    }
  );

  app.get(
    '/api/backups/:filename/download',
    requireRoles('Super Admin', 'Manager'),
    (req: AuthenticatedRequest, res: Response) => {
      const safeName = path.basename(sanitizeText(req.params.filename, 140));
      const resolved = path.resolve(BACKUPS_DIR, safeName);
      if (!safeName.endsWith('.json') || !resolved.startsWith(BACKUPS_DIR + path.sep) || !fs.existsSync(resolved)) {
        res.status(404).json({ error: 'Backup file not found' });
        return;
      }
      res.download(resolved, safeName);
    }
  );

  // =========================================================================
  // 13. GOOGLE SHEETS 1P API & APPS SCRIPT WEBHOOK SYNC
  // =========================================================================
  app.post(
    '/api/sheets/config',
    requireRoles('Super Admin', 'Manager'),
    (req: AuthenticatedRequest, res: Response) => {
      const current = readSheetsConfig();
      if (typeof req.body.appsScriptUrl === 'string') {
        const trimmed = req.body.appsScriptUrl.trim();
        if (trimmed && !isAllowedAppsScriptUrl(trimmed)) {
          res.status(400).json({
            error:
              'Apps Script URL must start with https://script.google.com/macros/s/ or https://script.googleusercontent.com/',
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
    }
  );

  app.post(
    '/api/sheets/provision',
    requireRoles('Super Admin', 'Manager'),
    async (req: AuthenticatedRequest, res: Response) => {
      const googleToken = sanitizeText(req.body.googleAccessToken, 500);
      const authHeader = googleToken ? `Bearer ${googleToken}` : '';
      if (!authHeader) {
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
    }
  );

  app.post('/api/sheets/append', async (req: Request, res: Response) => {
    const googleToken =
      sanitizeText(req.body.googleAccessToken, 500) ||
      (req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7).trim() : '');
    const authHeader = googleToken ? `Bearer ${googleToken}` : '';
    if (!authHeader) {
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

  app.post(
    '/api/sheets/sync',
    requireRoles('Super Admin', 'Manager'),
    async (req: AuthenticatedRequest, res: Response) => {
      const googleToken = sanitizeText(req.body.googleAccessToken, 500);
      const authHeader = googleToken ? `Bearer ${googleToken}` : '';
      if (!authHeader) {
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
    }
  );

  app.post(
    '/api/sheets/pull-menu',
    requireRoles('Super Admin', 'Manager'),
    async (req: AuthenticatedRequest, res: Response) => {
      const googleToken = sanitizeText(req.body.googleAccessToken, 500);
      const authHeader = googleToken ? `Bearer ${googleToken}` : '';
      if (!authHeader) {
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
        broadcastEvent('menu_updated');
        res.json({ updatedCount, menu: db.menu });
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to pull menu from Sheet' });
      }
    }
  );

  app.post(
    '/api/sheets/apps-script-relay',
    requireRoles('Super Admin', 'Manager'),
    async (req: AuthenticatedRequest, res: Response) => {
      const customUrl = sanitizeText(req.body.appsScriptUrl, 300);
      if (customUrl && !isAllowedAppsScriptUrl(customUrl)) {
        res.status(400).json({
          error:
            'Apps Script URL must be an HTTPS script.google.com or script.googleusercontent.com endpoint',
        });
        return;
      }
      if (customUrl) {
        const cfg = readSheetsConfig();
        cfg.appsScriptUrl = customUrl;
        saveSheetsConfig(cfg);
      }
      const db = ensureDb();
      const result = await relayToAppsScript(
        'FULL_SYNC',
        'All Tabs',
        buildSheetRowsForDatabase(db),
        undefined,
        customUrl
      );
      if (!result.relayed) {
        res.status(400).json({
          error: result.error || 'No valid Google Apps Script URL configured or endpoint did not accept sync',
        });
        return;
      }
      res.json({ relayed: true, status: result.status, syncedAt: new Date().toISOString() });
    }
  );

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
