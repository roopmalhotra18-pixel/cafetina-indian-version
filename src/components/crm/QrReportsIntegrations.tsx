import { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  Code2,
  Copy,
  DatabaseBackup,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  RotateCcw,
  Save,
  Sheet,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { getPosCategory } from '../../data/erpDefaults.ts';
import { crmAuthHeaders } from '../../lib/crmAuth.ts';
import {
  escapeHtml,
  exportMultiTabWorkbookToExcel,
  exportReportToPdf,
  exportRowsToExcel,
  printHtmlReceiptViaIframe,
} from '../../lib/exports.ts';
import {
  getSheetsAccessToken,
  initGoogleSheetsAuth,
  signInWithGoogleSheets,
  signOutGoogleSheets,
} from '../../lib/googleAuth.ts';
import type {
  BackupSnapshotMeta,
  CafeTableRecord,
  CrmDatabase,
  DashboardAnalytics,
  StaffRole,
} from '../../types/cafetina.ts';

interface ModuleProps {
  data: CrmDatabase & { analytics: DashboardAnalytics; backups?: BackupSnapshotMeta[] };
  currentUserRole: StaffRole;
  sheetsConfig: {
    hasAppsScriptWebhook: boolean;
    maskedAppsScriptUrl: string;
    defaultSpreadsheetId: string;
    lastRelayAt: string;
    lastRelayStatus: string;
  };
  onRefresh: () => Promise<void> | void;
}

export function CrmQrTablesView({ data, onRefresh }: ModuleProps) {
  const [qrMap, setQrMap] = useState<Record<string, string>>({});
  const [newTableNumber, setNewTableNumber] = useState('');
  const [newZone, setNewZone] = useState<CafeTableRecord['zone']>('Courtyard');
  const [newSeats, setNewSeats] = useState('4');

  const tables = useMemo(() => data.tables || [], [data.tables]);
  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  useEffect(() => {
    let active = true;
    async function gen() {
      const next: Record<string, string> = {};
      for (const t of tables) {
        const url = `${origin}/?table=${encodeURIComponent(t.tableNumber)}`;
        try {
          next[t.tableNumber] = await QRCode.toDataURL(url, {
            width: 240,
            margin: 2,
            color: { dark: '#3B2314', light: '#FAF6F0' },
          });
        } catch {
          // Ignore individual QR failures
        }
      }
      if (active) setQrMap(next);
    }
    gen();
    return () => {
      active = false;
    };
  }, [tables, origin]);

  const handleAddTable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTableNumber.trim()) return;
    const res = await fetch('/api/tables', {
      method: 'POST',
      headers: crmAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        tableNumber: newTableNumber.trim().toUpperCase(),
        zone: newZone,
        seats: Number(newSeats) || 4,
      }),
    });
    if (res.ok) {
      setNewTableNumber('');
      await onRefresh();
    }
  };

  const handlePrintTableTent = (table: CafeTableRecord, dataUrl: string) => {
    if (!dataUrl) return;
    printHtmlReceiptViaIframe(`
      <div style="text-align:center;border:2px solid #3B2314;padding:24px;border-radius:12px;">
        <h2 style="font-size:22px;color:#3B2314;">CAFETINA</h2>
        <p style="font-size:12px;color:#C87A3B;margin:4px 0 14px;">Scan to View Menu &amp; Order to Table</p>
        <img src="${dataUrl}" alt="${escapeHtml(table.label)}" style="width:190px;height:190px;margin:0 auto;display:block;" />
        <p style="font-size:16px;font-weight:bold;margin-top:14px;">${escapeHtml(table.label)}</p>
        <p style="font-size:11px;color:#666;">Orders go live straight to POS &amp; Kitchen</p>
      </div>
    `);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#3B2314]">
          QR Code Table Ordering
        </h1>
        <p className="mt-1 text-xs text-[#3B2314]/65">
          Generate scannable table tent QR codes. Guest orders arrive live on POS &amp; Kitchen Display.
        </p>
      </div>

      <form
        onSubmit={handleAddTable}
        className="grid gap-3 rounded-xl border border-[#3B2314]/12 bg-white p-4 sm:grid-cols-4 items-end"
      >
        <div>
          <label className="block text-[11px] font-semibold text-[#3B2314]/70 mb-1">
            Table Code *
          </label>
          <input
            type="text"
            required
            value={newTableNumber}
            onChange={(e) => setNewTableNumber(e.target.value)}
            placeholder="T11"
            className="w-full rounded-lg border border-[#3B2314]/20 px-3 py-2 font-mono text-xs uppercase"
          />
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-[#3B2314]/70 mb-1">Zone</label>
          <select
            value={newZone}
            onChange={(e) => setNewZone(e.target.value as CafeTableRecord['zone'])}
            className="w-full rounded-lg border border-[#3B2314]/20 bg-white px-3 py-2 text-xs"
          >
            <option value="Courtyard">Courtyard</option>
            <option value="Main Hall">Main Hall</option>
            <option value="Chef Counter">Chef Counter</option>
            <option value="Rooftop">Rooftop</option>
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-[#3B2314]/70 mb-1">Seats</label>
          <input
            type="number"
            min={1}
            max={20}
            value={newSeats}
            onChange={(e) => setNewSeats(e.target.value)}
            className="w-full rounded-lg border border-[#3B2314]/20 px-3 py-2 font-mono text-xs"
          />
        </div>
        <button
          type="submit"
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#2E4F38] px-4 py-2 text-xs font-semibold text-[#FAF6F0] cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Add Table QR</span>
        </button>
      </form>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {tables.map((t) => {
          const qrUrl = qrMap[t.tableNumber];
          const targetHref = `/?table=${encodeURIComponent(t.tableNumber)}`;
          return (
            <div
              key={t.id}
              className="flex flex-col items-center rounded-xl border border-[#3B2314]/12 bg-white p-5 text-center space-y-3"
            >
              <div className="w-full flex items-center justify-between text-xs">
                <span className="font-mono font-bold text-[#3B2314]">{t.tableNumber}</span>
                <span className="text-[#3B2314]/60">{t.seats} seats</span>
              </div>

              {qrUrl ? (
                <img
                  src={qrUrl}
                  alt={`QR Code for ${t.label}`}
                  className="h-40 w-40 rounded-lg border border-[#3B2314]/10 p-1 bg-[#FAF6F0]"
                />
              ) : (
                <div className="flex h-40 w-40 items-center justify-center rounded-lg bg-[#FAF6F0]">
                  <QrCode className="h-8 w-8 text-[#3B2314]/35" aria-hidden="true" />
                </div>
              )}

              <div>
                <p className="font-semibold text-sm text-[#3B2314]">{t.label}</p>
                <p className="font-mono text-[10px] text-[#3B2314]/55 mt-0.5">{targetHref}</p>
              </div>

              <div className="flex w-full gap-1.5 pt-1">
                {qrUrl && (
                  <a
                    href={qrUrl}
                    download={`CAFETINA-${t.tableNumber}-QR.png`}
                    className="flex-1 inline-flex items-center justify-center gap-1 rounded border border-[#3B2314]/20 py-1.5 text-[11px] font-semibold hover:bg-[#EFE7D8]"
                  >
                    <Download className="h-3 w-3" aria-hidden="true" />
                    PNG
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => handlePrintTableTent(t, qrUrl || '')}
                  className="flex-1 inline-flex items-center justify-center gap-1 rounded border border-[#3B2314]/20 py-1.5 text-[11px] font-semibold hover:bg-[#EFE7D8] cursor-pointer"
                >
                  <Printer className="h-3 w-3" aria-hidden="true" />
                  Print
                </button>
                <a
                  href={targetHref}
                  className="flex-1 inline-flex items-center justify-center gap-1 rounded bg-[#2E4F38] py-1.5 text-[11px] font-semibold text-[#FAF6F0] hover:bg-[#233d2b]"
                >
                  Open
                </a>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

type ReportKey =
  | 'daily_sales'
  | 'monthly_revenue'
  | 'product_sales'
  | 'category_sales'
  | 'gst_report'
  | 'payment_report'
  | 'inventory_report'
  | 'customer_retention'
  | 'staff_performance';

export function CrmReportsView({ data }: ModuleProps) {
  const [reportKey, setReportKey] = useState<ReportKey>('daily_sales');

  const activeReport = useMemo(() => {
    const validOrders = data.orders.filter((o) => o.status !== 'Cancelled');

    if (reportKey === 'daily_sales') {
      return {
        title: 'Daily Sales Report',
        subtitle: 'Daily gross revenue, order volume, and average ticket size.',
        headers: ['Date', 'Orders', 'Gross Revenue (INR)', 'Dine-In', 'Takeaway/Online', 'Avg Ticket'],
        rows: data.dailySales.map((d) => [
          d.date,
          d.totalOrders,
          d.grossRevenue,
          d.dineInRevenue,
          d.takeawayRevenue,
          d.avgOrderValue,
        ]),
      };
    }

    if (reportKey === 'monthly_revenue') {
      const monthMap = new Map<string, { orders: number; revenue: number; tax: number }>();
      for (const pt of data.analytics.revenueSeries) {
        const m = pt.label.slice(0, 7);
        const cur = monthMap.get(m) || { orders: 0, revenue: 0, tax: 0 };
        cur.orders += pt.orders;
        cur.revenue += pt.revenue;
        cur.tax += pt.tax;
        monthMap.set(m, cur);
      }
      return {
        title: 'Monthly Revenue Summary',
        subtitle: 'Aggregated monthly sales, order volume, and GST.',
        headers: ['Month', 'Total Orders', 'Gross Revenue (INR)', 'Estimated GST (INR)'],
        rows: Array.from(monthMap.entries()).map(([m, s]) => [m, s.orders, s.revenue, s.tax]),
      };
    }

    if (reportKey === 'product_sales') {
      const prodMap = new Map<string, { name: string; cat: string; qty: number; rev: number }>();
      const menuMap = new Map(data.menu.map((m) => [m.id, m]));
      for (const o of validOrders) {
        for (const l of o.items) {
          const item = menuMap.get(l.menuItemId);
          const cur = prodMap.get(l.menuItemId) || {
            name: l.name,
            cat: item ? getPosCategory(item) : 'Meals',
            qty: 0,
            rev: 0,
          };
          cur.qty += l.quantity;
          cur.rev += l.price * l.quantity;
          prodMap.set(l.menuItemId, cur);
        }
      }
      return {
        title: 'Product-Wise Sales Report',
        subtitle: 'Units sold and revenue by individual dish or beverage.',
        headers: ['Product', 'POS Category', 'Units Sold', 'Revenue (INR)'],
        rows: Array.from(prodMap.values())
          .sort((a, b) => b.rev - a.rev)
          .map((p) => [p.name, p.cat, p.qty, p.rev]),
      };
    }

    if (reportKey === 'category_sales') {
      return {
        title: 'Category-Wise Sales Report',
        subtitle: 'Revenue contribution across each CAFETINA kitchen category.',
        headers: ['Category', 'Active Items', 'Order Revenue (INR)'],
        rows: data.analytics.categoryBreakdown.map((c) => [
          c.category,
          c.itemsCount,
          c.revenueShare,
        ]),
      };
    }

    if (reportKey === 'gst_report') {
      return {
        title: 'GST Tax Compliance Report',
        subtitle: 'Invoice-level taxable value, CGST, SGST, and total GST collected.',
        headers: ['Invoice #', 'Date', 'Taxable (INR)', 'GST %', 'CGST', 'SGST', 'Total GST', 'Grand Total'],
        rows: validOrders.map((o) => {
          const taxable = Math.max(0, o.subtotal - (o.discount || 0));
          const cgst = Math.round(o.tax / 2);
          const sgst = o.tax - cgst;
          return [
            o.orderNumber,
            o.createdAt.slice(0, 10),
            taxable,
            o.taxRate ?? 5,
            cgst,
            sgst,
            o.tax,
            o.total,
          ];
        }),
      };
    }

    if (reportKey === 'payment_report') {
      const pmtMap = new Map<string, { count: number; amount: number; refunded: number }>();
      for (const p of data.payments) {
        const cur = pmtMap.get(p.method) || { count: 0, amount: 0, refunded: 0 };
        cur.count += 1;
        cur.amount += p.amount;
        cur.refunded += p.refundedAmount || 0;
        pmtMap.set(p.method, cur);
      }
      return {
        title: 'Payment Method Settlement Report',
        subtitle: 'Breakdown across UPI, Card, and Cash collections including refunds.',
        headers: ['Payment Method', 'Transactions', 'Gross Collected (INR)', 'Refunds (INR)', 'Net (INR)'],
        rows: Array.from(pmtMap.entries()).map(([m, s]) => [
          m,
          s.count,
          s.amount,
          s.refunded,
          Math.max(0, s.amount - s.refunded),
        ]),
      };
    }

    if (reportKey === 'inventory_report') {
      return {
        title: 'Inventory Valuation & Reorder Report',
        subtitle: 'Stock quantities, reorder thresholds, and estimated valuation.',
        headers: ['Ingredient', 'Category', 'Stock', 'Reorder Level', 'Unit Cost', 'Stock Value (INR)', 'Status'],
        rows: data.inventory.map((i) => [
          i.ingredient,
          i.category,
          `${i.stockQty} ${i.unit}`,
          `${i.reorderLevel} ${i.unit}`,
          i.unitCost || 0,
          Math.round(i.stockQty * (i.unitCost || 0)),
          i.stockQty <= i.reorderLevel ? 'LOW STOCK' : 'OK',
        ]),
      };
    }

    if (reportKey === 'customer_retention') {
      return {
        title: 'Customer Retention & Loyalty Report',
        subtitle: 'Guest segments, repeat visit frequency, lifetime spend, and points.',
        headers: ['Guest', 'Category', 'Tier', 'Visits', 'Total Spend (INR)', 'Loyalty Points', 'Favorite'],
        rows: data.customers.map((c) => [
          c.name,
          c.customerCategory || 'Regular',
          c.loyaltyTier,
          c.visits,
          c.totalSpent,
          c.loyaltyPoints || 0,
          c.favoriteDish,
        ]),
      };
    }

    return {
      title: 'Staff Performance Report',
      subtitle: 'Employee role, shift allocation, orders handled, and POS sales.',
      headers: ['Employee', 'Role', 'Shift', 'Status', 'Orders Handled', 'Sales Processed (INR)'],
      rows: data.staff.map((s) => [
        s.name,
        s.accessRole || s.role,
        s.shift,
        s.status,
        s.ordersHandled || 0,
        s.salesProcessed || 0,
      ]),
    };
  }, [data, reportKey]);

  const handleExportFullWorkbook = () => {
    exportMultiTabWorkbookToExcel(`CAFETINA-Complete-ERP-Report-${new Date().toISOString().slice(0, 10)}`, [
      {
        name: 'Daily Sales',
        headers: ['Date', 'Orders', 'Gross Revenue', 'Dine-In', 'Takeaway', 'Avg Ticket'],
        rows: data.dailySales.map((d) => [
          d.date,
          d.totalOrders,
          d.grossRevenue,
          d.dineInRevenue,
          d.takeawayRevenue,
          d.avgOrderValue,
        ]),
      },
      {
        name: 'Orders & GST',
        headers: ['Order #', 'Date', 'Customer', 'Source', 'Subtotal', 'Discount', 'GST', 'Total', 'Status'],
        rows: data.orders.map((o) => [
          o.orderNumber,
          o.createdAt.slice(0, 10),
          o.customerName,
          o.orderSource || 'Website',
          o.subtotal,
          o.discount || 0,
          o.tax,
          o.total,
          o.status,
        ]),
      },
      {
        name: 'Customers & Loyalty',
        headers: ['Name', 'Phone', 'Category', 'Visits', 'Total Spend', 'Points', 'Birthday'],
        rows: data.customers.map((c) => [
          c.name,
          c.phone,
          c.customerCategory || 'Regular',
          c.visits,
          c.totalSpent,
          c.loyaltyPoints || 0,
          c.birthday || '',
        ]),
      },
      {
        name: 'Inventory',
        headers: ['Ingredient', 'Category', 'Qty', 'Unit', 'Reorder At', 'Unit Cost', 'Supplier'],
        rows: data.inventory.map((i) => [
          i.ingredient,
          i.category,
          i.stockQty,
          i.unit,
          i.reorderLevel,
          i.unitCost || 0,
          i.supplier,
        ]),
      },
    ]);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#3B2314]">
            Reports, Analytics &amp; Excel / PDF Export
          </h1>
          <p className="mt-1 text-xs text-[#3B2314]/65">
            Real computed financial, tax, inventory, retention, and staff reports exportable anytime.
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportFullWorkbook}
          className="inline-flex items-center gap-2 rounded-lg bg-[#2E4F38] px-4 py-2 text-xs font-semibold text-[#FAF6F0] hover:bg-[#233d2b] cursor-pointer"
        >
          <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
          <span>Download Complete ERP Workbook (.xlsx)</span>
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        {(
          [
            ['daily_sales', 'Daily Sales'],
            ['monthly_revenue', 'Monthly Revenue'],
            ['product_sales', 'Product-Wise'],
            ['category_sales', 'Category-Wise'],
            ['gst_report', 'GST Report'],
            ['payment_report', 'Payments'],
            ['inventory_report', 'Inventory'],
            ['customer_retention', 'Retention'],
            ['staff_performance', 'Staff'],
          ] as Array<[ReportKey, string]>
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setReportKey(k)}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
              reportKey === k
                ? 'bg-[#C87A3B] text-[#FAF6F0]'
                : 'border border-[#3B2314]/15 bg-white text-[#3B2314]/80'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="rounded-xl border border-[#3B2314]/12 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#3B2314]/10 pb-4">
          <div>
            <h2 className="font-display text-xl font-bold text-[#3B2314]">{activeReport.title}</h2>
            <p className="text-xs text-[#3B2314]/60">{activeReport.subtitle}</p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() =>
                exportRowsToExcel(
                  `CAFETINA-${reportKey}-${new Date().toISOString().slice(0, 10)}`,
                  activeReport.title,
                  activeReport.headers,
                  activeReport.rows
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#2E4F38]/30 bg-[#2E4F38]/10 px-3.5 py-2 text-xs font-semibold text-[#2E4F38] hover:bg-[#2E4F38]/20 cursor-pointer"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Export Excel (.xlsx)</span>
            </button>
            <button
              type="button"
              onClick={() =>
                exportReportToPdf(
                  `CAFETINA-${reportKey}-${new Date().toISOString().slice(0, 10)}`,
                  activeReport.title,
                  activeReport.subtitle,
                  activeReport.headers,
                  activeReport.rows,
                  [
                    { label: 'Net Sales', value: `Rs. ${data.analytics.totalRevenue}` },
                    { label: 'Orders', value: String(data.analytics.totalOrders) },
                  ]
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#3B2314] px-3.5 py-2 text-xs font-semibold text-[#FAF6F0] hover:bg-[#2a190f] cursor-pointer"
            >
              <FileText className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Export PDF (.pdf)</span>
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#3B2314]/12 bg-[#FAF6F0] text-[#3B2314]/75">
              <tr>
                {activeReport.headers.map((h) => (
                  <th key={h} className="p-3 font-semibold whitespace-nowrap">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#3B2314]/8">
              {activeReport.rows.length === 0 ? (
                <tr>
                  <td colSpan={activeReport.headers.length} className="p-8 text-center text-[#3B2314]/50">
                    No records match this report yet.
                  </td>
                </tr>
              ) : (
                activeReport.rows.map((row, idx) => (
                  <tr key={idx}>
                    {row.map((cell, ci) => (
                      <td key={ci} className="p-3 font-mono tabular-nums text-[#3B2314]/85">
                        {String(cell)}
                      </td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

const APPS_SCRIPT_SNIPPET = `function doPost(e) {
  var payload = JSON.parse(e.postData.contents || '{}');
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (Array.isArray(payload.appends)) {
    payload.appends.forEach(function (item) {
      var sheet = ss.getSheetByName(item.tab) || ss.insertSheet(item.tab);
      if (sheet.getLastRow() === 0 && item.headers) sheet.appendRow(item.headers);
      sheet.appendRow(item.row);
    });
  }
  return ContentService.createTextOutput(JSON.stringify({ ok: true })).setMimeType(ContentService.MimeType.JSON);
}`;

export function CrmIntegrationsBackupsView({
  data,
  currentUserRole,
  sheetsConfig,
  onRefresh,
}: ModuleProps) {
  const [gstRate, setGstRate] = useState(String(data.settings?.gstRate ?? 5));
  const [pointsPer100, setPointsPer100] = useState(String(data.settings?.pointsPer100Inr ?? 10));
  const [autoBackupEnabled, setAutoBackupEnabled] = useState(
    data.settings?.autoBackupEnabled ?? true
  );
  const [gstin, setGstin] = useState(data.settings?.gstin || '29AABCC4821M1Z5');

  const [googleUser, setGoogleUser] = useState<User | null>(null);
  const [spreadsheetId, setSpreadsheetId] = useState(sheetsConfig.defaultSpreadsheetId || '');
  const [appsScriptUrl, setAppsScriptUrl] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [showCode, setShowCode] = useState(false);
  const [copied, setCopied] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const unsub = initGoogleSheetsAuth(
      (user) => setGoogleUser(user),
      () => setGoogleUser(null)
    );
    return () => unsub();
  }, []);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setError(null);
    const res = await fetch('/api/settings', {
      method: 'PATCH',
      headers: crmAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        gstRate: Number(gstRate),
        pointsPer100Inr: Number(pointsPer100),
        autoBackupEnabled,
        gstin: gstin.trim(),
      }),
    });
    if (res.ok) {
      setNotice('Tax, loyalty & auto-backup settings saved.');
      await onRefresh();
    } else {
      const errData = (await res.json()) as { error?: string };
      setError(errData.error || 'Failed to save settings');
    }
  };

  const handleCreateBackup = async () => {
    setNotice(null);
    const res = await fetch('/api/backups/create', {
      method: 'POST',
      headers: crmAuthHeaders(),
    });
    if (res.ok) {
      setNotice('Manual database backup snapshot created.');
      await onRefresh();
    }
  };

  const handleRestoreBackup = async (filename: string) => {
    setNotice(null);
    setError(null);
    const res = await fetch('/api/backups/restore', {
      method: 'POST',
      headers: crmAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ filename }),
    });
    const resData = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(resData.error || 'Restore failed');
      return;
    }
    setNotice(`Restored database from ${filename} (pre-restore safety snapshot saved).`);
    await onRefresh();
  };

  const handleSaveAppsScript = async () => {
    setError(null);
    setNotice(null);
    const res = await fetch('/api/sheets/config', {
      method: 'POST',
      headers: crmAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ appsScriptUrl: appsScriptUrl.trim(), spreadsheetId: spreadsheetId.trim() }),
    });
    const resData = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(resData.error || 'Failed to save Google Sheets config');
      return;
    }
    setNotice('Google Sheets configuration updated.');
    await onRefresh();
  };

  const handleGoogleSync = async (mode: 'provision' | 'sync' | 'pull') => {
    const gToken = getSheetsAccessToken();
    if (!gToken) {
      setError('Sign in with Google Sheets below first.');
      return;
    }
    setSyncing(true);
    setError(null);
    setNotice(null);
    try {
      const endpoint =
        mode === 'provision'
          ? '/api/sheets/provision'
          : mode === 'sync'
            ? '/api/sheets/sync'
            : '/api/sheets/pull-menu';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: crmAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ spreadsheetId, googleAccessToken: gToken }),
      });
      const resData = (await res.json()) as { spreadsheetId?: string; updatedCount?: number; error?: string };
      if (!res.ok) throw new Error(resData.error || 'Google Sheets sync failed');
      if (resData.spreadsheetId) setSpreadsheetId(resData.spreadsheetId);
      setNotice(
        mode === 'pull'
          ? `Pulled ${resData.updatedCount || 0} menu updates from Google Sheets.`
          : 'Synced CAFETINA 10-tab CRM cleanly to Google Sheets.'
      );
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google Sheets error');
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#3B2314]">
          Settings, Automatic Backups &amp; Google Sheets
        </h1>
        <p className="mt-1 text-xs text-[#3B2314]/65">
          Configure GST tax rates, rotating JSON database backups, and Google Sheets sync.
        </p>
      </div>

      {notice && (
        <div className="rounded-lg bg-[#2E4F38]/10 px-4 py-2 text-xs font-semibold text-[#2E4F38]">
          {notice}
        </div>
      )}
      {error && (
        <div role="alert" className="rounded-lg bg-[#C63D2F]/10 px-4 py-2 text-xs font-semibold text-[#C63D2F]">
          {error}
        </div>
      )}

      {/* GST & Loyalty Configuration */}
      <form
        onSubmit={handleSaveSettings}
        className="rounded-xl border border-[#3B2314]/12 bg-white p-5 space-y-4"
      >
        <h2 className="font-display text-lg font-bold text-[#3B2314]">
          Tax, Loyalty &amp; Auto-Backup Preferences
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 items-end">
          <div>
            <label className="block text-xs font-semibold text-[#3B2314] mb-1">Default GST (%)</label>
            <input
              type="number"
              min={0}
              max={28}
              step="0.5"
              value={gstRate}
              onChange={(e) => setGstRate(e.target.value)}
              className="w-full rounded-lg border border-[#3B2314]/20 px-3 py-2 font-mono text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#3B2314] mb-1">
              Points per ₹100 Spend
            </label>
            <input
              type="number"
              min={1}
              max={100}
              value={pointsPer100}
              onChange={(e) => setPointsPer100(e.target.value)}
              className="w-full rounded-lg border border-[#3B2314]/20 px-3 py-2 font-mono text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#3B2314] mb-1">Cafe GSTIN</label>
            <input
              type="text"
              value={gstin}
              onChange={(e) => setGstin(e.target.value)}
              className="w-full rounded-lg border border-[#3B2314]/20 px-3 py-2 font-mono text-xs"
            />
          </div>
          <label className="flex items-center gap-2 rounded-lg border border-[#3B2314]/15 bg-[#FAF6F0] px-3 py-2.5 text-xs font-semibold text-[#3B2314] cursor-pointer">
            <input
              type="checkbox"
              checked={autoBackupEnabled}
              onChange={(e) => setAutoBackupEnabled(e.target.checked)}
              className="h-4 w-4 accent-[#2E4F38]"
            />
            <span>Automatic Database Backups</span>
          </label>
        </div>
        <button
          type="submit"
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#2E4F38] px-4 py-2 text-xs font-semibold text-[#FAF6F0] cursor-pointer"
        >
          <Save className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Save Cafe Settings</span>
        </button>
      </form>

      {/* Database Backups */}
      <div className="rounded-xl border border-[#3B2314]/12 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-[#3B2314] flex items-center gap-2">
              <DatabaseBackup className="h-4 w-4 text-[#C87A3B]" aria-hidden="true" />
              <span>Automatic &amp; Manual Database Backups</span>
            </h2>
            <p className="text-xs text-[#3B2314]/60">
              Snapshots capture automatically every 15 minutes and every 10 database mutations.
            </p>
          </div>
          <button
            type="button"
            onClick={handleCreateBackup}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#3B2314] px-4 py-2 text-xs font-semibold text-[#FAF6F0] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Create Backup Snapshot</span>
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#3B2314]/12 text-[#3B2314]/60">
              <tr>
                <th className="py-2 pr-3 font-semibold">Snapshot File</th>
                <th className="py-2 pr-3 font-semibold">Trigger</th>
                <th className="py-2 pr-3 font-semibold">Records</th>
                <th className="py-2 pr-3 font-semibold">Size</th>
                <th className="py-2 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#3B2314]/8">
              {(data.backups || []).slice(0, 8).map((b) => (
                <tr key={b.filename}>
                  <td className="py-2.5 pr-3 font-mono text-[11px]">{b.filename}</td>
                  <td className="py-2.5 pr-3 uppercase font-mono text-[11px] text-[#C87A3B]">
                    {b.trigger}
                  </td>
                  <td className="py-2.5 pr-3 font-mono">
                    {b.ordersCount} orders · {b.customersCount} guests
                  </td>
                  <td className="py-2.5 pr-3 font-mono">
                    {Math.round(b.sizeBytes / 1024)} KB
                  </td>
                  <td className="py-2.5 text-right">
                    {currentUserRole === 'Super Admin' && (
                      <button
                        type="button"
                        onClick={() => handleRestoreBackup(b.filename)}
                        className="inline-flex items-center gap-1 rounded border border-[#C87A3B]/40 px-2.5 py-1 text-[11px] font-semibold text-[#C87A3B] hover:bg-[#C87A3B]/10 cursor-pointer"
                      >
                        <RotateCcw className="h-3 w-3" aria-hidden="true" />
                        Restore
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Google Sheets & Apps Script Webhook */}
      <div className="rounded-xl border border-[#3B2314]/12 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-[#3B2314] flex items-center gap-2">
              <Sheet className="h-4 w-4 text-[#2E4F38]" aria-hidden="true" />
              <span>Google Sheets &amp; Live Apps Script Sync</span>
            </h2>
            <p className="text-xs text-[#3B2314]/60">
              {sheetsConfig.hasAppsScriptWebhook
                ? `Webhook Active (${sheetsConfig.maskedAppsScriptUrl}) · ${sheetsConfig.lastRelayStatus || 'Connected'}`
                : 'Connect an Apps Script Web App URL or sign in with Google Sheets OAuth.'}
            </p>
          </div>
          {googleUser ? (
            <div className="flex items-center gap-2 text-xs">
              <span className="font-semibold text-[#2E4F38]">{googleUser.email}</span>
              <button
                type="button"
                onClick={() => signOutGoogleSheets()}
                className="rounded border border-[#3B2314]/20 px-2.5 py-1 text-xs font-semibold cursor-pointer"
              >
                Disconnect
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => signInWithGoogleSheets().catch((e) => setError(String(e)))}
              className="rounded-lg border border-[#3B2314]/20 bg-[#FAF6F0] px-3.5 py-2 text-xs font-semibold text-[#3B2314] hover:bg-[#EFE7D8] cursor-pointer"
            >
              Connect Google Sheets Account
            </button>
          )}
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          <div>
            <label className="block text-[11px] font-semibold text-[#3B2314]/70 mb-1">
              Apps Script Webhook URL (optional override)
            </label>
            <input
              type="url"
              value={appsScriptUrl}
              onChange={(e) => setAppsScriptUrl(e.target.value)}
              placeholder="https://script.google.com/macros/s/.../exec"
              className="w-full rounded-lg border border-[#3B2314]/20 px-3 py-2 font-mono text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-[#3B2314]/70 mb-1">
              Google Spreadsheet ID
            </label>
            <input
              type="text"
              value={spreadsheetId}
              onChange={(e) => setSpreadsheetId(e.target.value)}
              placeholder="Paste Sheet ID or URL"
              className="w-full rounded-lg border border-[#3B2314]/20 px-3 py-2 font-mono text-xs"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleSaveAppsScript}
            className="rounded-lg bg-[#3B2314] px-3.5 py-2 text-xs font-semibold text-[#FAF6F0] cursor-pointer"
          >
            Save Webhook / Sheet ID
          </button>
          <button
            type="button"
            disabled={syncing}
            onClick={() => handleGoogleSync('provision')}
            className="rounded-lg bg-[#2E4F38] px-3.5 py-2 text-xs font-semibold text-[#FAF6F0] cursor-pointer"
          >
            Create New 10-Tab Sheet
          </button>
          <button
            type="button"
            disabled={syncing || !spreadsheetId}
            onClick={() => handleGoogleSync('sync')}
            className="rounded-lg border border-[#3B2314]/20 px-3.5 py-2 text-xs font-semibold text-[#3B2314] cursor-pointer"
          >
            <RefreshCw className="inline h-3.5 w-3.5 mr-1" aria-hidden="true" />
            Sync All Tabs to Sheet
          </button>
          <button
            type="button"
            disabled={syncing || !spreadsheetId}
            onClick={() => handleGoogleSync('pull')}
            className="rounded-lg border border-[#3B2314]/20 px-3.5 py-2 text-xs font-semibold text-[#3B2314] cursor-pointer"
          >
            Pull Menu from Sheet
          </button>
          {spreadsheetId && (
            <a
              href={`https://docs.google.com/spreadsheets/d/${spreadsheetId}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-lg border border-[#3B2314]/20 px-3.5 py-2 text-xs font-semibold text-[#2E4F38]"
            >
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              Open Sheet
            </a>
          )}
          <button
            type="button"
            onClick={() => setShowCode((s) => !s)}
            className="inline-flex items-center gap-1 rounded-lg border border-[#3B2314]/20 px-3 py-2 text-xs font-semibold text-[#3B2314]/70 cursor-pointer"
          >
            <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
            {showCode ? 'Hide Script' : 'Apps Script Receiver'}
          </button>
        </div>

        {showCode && (
          <div className="rounded-lg bg-[#1B1815] p-4 text-xs text-[#FAF6F0]">
            <div className="flex justify-between items-center mb-2">
              <span className="font-mono text-[#C87A3B]">Code.gs Webhook Receiver</span>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(APPS_SCRIPT_SNIPPET);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1800);
                }}
                className="inline-flex items-center gap-1 rounded bg-white/10 px-2.5 py-1 text-[11px] cursor-pointer"
              >
                {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            <pre className="overflow-x-auto font-mono text-[11px] leading-relaxed">
              {APPS_SCRIPT_SNIPPET}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}
