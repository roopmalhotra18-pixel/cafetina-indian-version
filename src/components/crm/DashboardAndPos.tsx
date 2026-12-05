import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Clock,
  CreditCard,
  Download,
  Minus,
  Plus,
  Printer,
  RotateCcw,
  Search,
  ShoppingBag,
  Tag,
  Trash2,
  TrendingUp,
  Users,
} from 'lucide-react';
import { getPosCategory, POS_CATEGORIES } from '../../data/erpDefaults.ts';
import { crmAuthHeaders } from '../../lib/crmAuth.ts';
import {
  buildInvoicePrintHtml,
  buildKotPrintHtml,
  downloadOrderInvoicePdf,
  printHtmlReceiptViaIframe,
} from '../../lib/exports.ts';
import type {
  CafeSettings,
  CrmDatabase,
  CrmModuleKey,
  DashboardAnalytics,
  MenuItem,
  OrderRecord,
  PosCategory,
} from '../../types/cafetina.ts';

interface DashboardViewProps {
  data: CrmDatabase & { analytics: DashboardAnalytics };
  onNavigate: (module: CrmModuleKey) => void;
}

export function CrmDashboardView({ data, onNavigate }: DashboardViewProps) {
  const { analytics } = data;
  const [chartMode, setChartMode] = useState<'revenue' | 'categories'>('revenue');

  const maxRev = useMemo(() => {
    const m = Math.max(...analytics.revenueSeries.map((p) => p.revenue), 1);
    return m;
  }, [analytics.revenueSeries]);

  const lowStockItems = useMemo(
    () => data.inventory.filter((i) => i.stockQty <= i.reorderLevel),
    [data.inventory]
  );

  const pendingOrders = useMemo(
    () =>
      data.orders.filter((o) => ['New', 'Pending', 'Preparing', 'Ready'].includes(o.status)).slice(0, 6),
    [data.orders]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#3B2314]">
            Executive Cafe Overview
          </h1>
          <p className="mt-1 text-xs text-[#3B2314]/65">
            Live POS, kitchen ticket, loyalty, and inventory performance across CAFETINA.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onNavigate('pos')}
            className="rounded-lg bg-[#2E4F38] px-4 py-2 text-xs font-semibold text-[#FAF6F0] hover:bg-[#233d2b] transition-colors cursor-pointer"
          >
            Open POS Register
          </button>
          <button
            type="button"
            onClick={() => onNavigate('orders')}
            className="rounded-lg border border-[#3B2314]/20 bg-white px-4 py-2 text-xs font-semibold text-[#3B2314] hover:bg-[#EFE7D8] transition-colors cursor-pointer"
          >
            Kitchen Display ({analytics.activeOrdersCount})
          </button>
        </div>
      </div>

      {/* 6 Core KPI Cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-6">
        <div className="rounded-xl border border-[#3B2314]/12 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-[#3B2314]/60">
            <span>Today&apos;s Sales</span>
            <TrendingUp className="h-4 w-4 text-[#2E4F38]" aria-hidden="true" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-[#3B2314] tabular-nums">
            ₹{analytics.todayRevenue.toLocaleString('en-IN')}
          </p>
          <p className="mt-1 text-[11px] text-[#2E4F38]">
            {analytics.todayOrdersCount} orders today
          </p>
        </div>

        <div className="rounded-xl border border-[#3B2314]/12 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-[#3B2314]/60">
            <span>Total Orders</span>
            <ShoppingBag className="h-4 w-4 text-[#C87A3B]" aria-hidden="true" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-[#3B2314] tabular-nums">
            {analytics.totalOrders}
          </p>
          <p className="mt-1 text-[11px] text-[#3B2314]/60">
            Net ₹{analytics.totalRevenue.toLocaleString('en-IN')}
          </p>
        </div>

        <div className="rounded-xl border border-[#3B2314]/12 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-[#3B2314]/60">
            <span>Total Customers</span>
            <Users className="h-4 w-4 text-[#2E4F38]" aria-hidden="true" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-[#3B2314] tabular-nums">
            {analytics.totalCustomers}
          </p>
          <p className="mt-1 text-[11px] text-[#3B2314]/60">
            Rating {analytics.avgRating} / 5.0
          </p>
        </div>

        <div className="rounded-xl border border-[#3B2314]/12 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-[#3B2314]/60">
            <span>Avg Order Value</span>
            <CreditCard className="h-4 w-4 text-[#C87A3B]" aria-hidden="true" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-[#3B2314] tabular-nums">
            ₹{analytics.avgOrderValue}
          </p>
          <p className="mt-1 text-[11px] text-[#3B2314]/60">
            GST ₹{analytics.totalGstCollected.toLocaleString('en-IN')}
          </p>
        </div>

        <div className="rounded-xl border border-[#3B2314]/12 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-[#3B2314]/60">
            <span>Pending Orders</span>
            <Clock className="h-4 w-4 text-[#D95D24]" aria-hidden="true" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-[#D95D24] tabular-nums">
            {analytics.activeOrdersCount}
          </p>
          <p className="mt-1 text-[11px] text-[#3B2314]/60">
            {analytics.confirmedReservations} active bookings
          </p>
        </div>

        <div className="rounded-xl border border-[#3B2314]/12 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-[#3B2314]/60">
            <span>Low-Stock Alerts</span>
            <AlertTriangle
              className={`h-4 w-4 ${analytics.lowStockCount > 0 ? 'text-[#C63D2F]' : 'text-[#2E4F38]'}`}
              aria-hidden="true"
            />
          </div>
          <p
            className={`mt-2 font-mono text-2xl font-bold tabular-nums ${
              analytics.lowStockCount > 0 ? 'text-[#C63D2F]' : 'text-[#2E4F38]'
            }`}
          >
            {analytics.lowStockCount}
          </p>
          <button
            type="button"
            onClick={() => onNavigate('inventory')}
            className="mt-1 text-[11px] font-semibold text-[#C87A3B] hover:underline cursor-pointer"
          >
            Inspect pantry &rarr;
          </button>
        </div>
      </div>

      {/* Revenue Chart + Best Selling Products */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-[#3B2314]/12 bg-white p-6 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
            <div>
              <h2 className="font-display text-lg font-bold text-[#3B2314]">
                Revenue &amp; Category Performance
              </h2>
              <p className="text-xs text-[#3B2314]/60">
                Computed directly from CAFETINA orders and daily closing summaries.
              </p>
            </div>
            <div className="flex rounded-lg border border-[#3B2314]/15 bg-[#FAF6F0] p-0.5 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setChartMode('revenue')}
                className={`rounded-md px-3 py-1 cursor-pointer ${
                  chartMode === 'revenue' ? 'bg-[#3B2314] text-[#FAF6F0]' : 'text-[#3B2314]/70'
                }`}
              >
                Daily Revenue
              </button>
              <button
                type="button"
                onClick={() => setChartMode('categories')}
                className={`rounded-md px-3 py-1 cursor-pointer ${
                  chartMode === 'categories' ? 'bg-[#3B2314] text-[#FAF6F0]' : 'text-[#3B2314]/70'
                }`}
              >
                Menu Share
              </button>
            </div>
          </div>

          {chartMode === 'revenue' ? (
            <div className="space-y-3">
              {analytics.revenueSeries.length === 0 ? (
                <p className="py-10 text-center text-xs text-[#3B2314]/55">No sales recorded yet.</p>
              ) : (
                <div className="flex items-end gap-3 h-56 pt-6 border-b border-[#3B2314]/10 pb-2">
                  {analytics.revenueSeries.slice(-10).map((point) => {
                    const heightPct = Math.max(8, Math.round((point.revenue / maxRev) * 100));
                    return (
                      <div key={point.label} className="flex-1 flex flex-col items-center gap-2 min-w-0">
                        <span className="font-mono text-[10px] font-semibold text-[#3B2314]/75 tabular-nums truncate">
                          ₹{point.revenue.toLocaleString('en-IN')}
                        </span>
                        <div className="w-full max-w-[44px] h-36 flex items-end">
                          <div
                            style={{ height: `${heightPct}%` }}
                            className="w-full rounded-t-md bg-gradient-to-t from-[#3B2314] to-[#C87A3B] transition-all"
                            title={`${point.label}: ₹${point.revenue} (${point.orders} orders)`}
                          />
                        </div>
                        <span className="font-mono text-[10px] text-[#3B2314]/60 truncate">
                          {point.label.slice(5)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {analytics.categoryBreakdown.map((cat) => {
                const maxCat = Math.max(
                  ...analytics.categoryBreakdown.map((c) => c.revenueShare),
                  1
                );
                const widthPct = Math.max(4, Math.round((cat.revenueShare / maxCat) * 100));
                return (
                  <div key={cat.category} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="font-semibold text-[#3B2314]">
                        {cat.category} · {cat.itemsCount} items
                      </span>
                      <span className="font-mono tabular-nums text-[#3B2314]/75">
                        ₹{cat.revenueShare.toLocaleString('en-IN')}
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-[#EFE7D8]">
                      <div
                        style={{ width: `${widthPct}%` }}
                        className="h-full rounded-full bg-[#2E4F38]"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Best-Selling Products */}
        <div className="rounded-xl border border-[#3B2314]/12 bg-white p-6 lg:col-span-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-lg font-bold text-[#3B2314]">Best-Selling Products</h2>
            <Award className="h-4 w-4 text-[#C87A3B]" aria-hidden="true" />
          </div>
          {analytics.bestSellingProducts.length === 0 ? (
            <p className="py-10 text-center text-xs text-[#3B2314]/55">
              Best sellers populate automatically as orders arrive.
            </p>
          ) : (
            <div className="divide-y divide-[#3B2314]/8">
              {analytics.bestSellingProducts.slice(0, 6).map((prod, idx) => (
                <div key={prod.menuItemId} className="flex items-center justify-between py-2.5 text-xs">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="font-mono text-[11px] font-bold text-[#C87A3B] w-5">
                      #{idx + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="font-semibold text-[#3B2314] truncate">{prod.name}</p>
                      <p className="text-[11px] text-[#3B2314]/55">{prod.category}</p>
                    </div>
                  </div>
                  <div className="text-right shrink-0 ml-3">
                    <p className="font-mono font-semibold text-[#3B2314] tabular-nums">
                      ₹{prod.revenue.toLocaleString('en-IN')}
                    </p>
                    <p className="font-mono text-[11px] text-[#2E4F38] tabular-nums">
                      {prod.quantity} sold
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Pending Kitchen Queue & Recent Transactions */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-[#3B2314]/12 bg-white p-6 lg:col-span-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-lg font-bold text-[#3B2314]">
              Active Kitchen Queue &amp; Stock Alerts
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('orders')}
              className="text-xs font-semibold text-[#C87A3B] hover:underline cursor-pointer"
            >
              Manage all &rarr;
            </button>
          </div>
          <div className="space-y-2.5">
            {pendingOrders.map((o) => (
              <div
                key={o.id}
                className="flex items-center justify-between rounded-lg border border-[#3B2314]/10 bg-[#FAF6F0]/70 px-3.5 py-2.5 text-xs"
              >
                <div>
                  <p className="font-semibold text-[#3B2314]">
                    {o.orderNumber} · {o.customerName}
                  </p>
                  <p className="text-[11px] text-[#3B2314]/60">
                    {o.serviceType} · {o.tableOrAddress} · {o.items.length} items
                  </p>
                </div>
                <span className="font-mono text-xs font-semibold text-[#D95D24]">
                  {o.status}
                </span>
              </div>
            ))}
            {lowStockItems.map((inv) => (
              <div
                key={inv.id}
                className="flex items-center justify-between rounded-lg border border-[#C63D2F]/25 bg-[#C63D2F]/5 px-3.5 py-2 text-xs"
              >
                <span className="font-semibold text-[#C63D2F]">
                  Low Stock: {inv.ingredient}
                </span>
                <span className="font-mono tabular-nums text-[#C63D2F]">
                  {inv.stockQty} / {inv.reorderLevel} {inv.unit}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-[#3B2314]/12 bg-white p-6 lg:col-span-7">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-lg font-bold text-[#3B2314]">Recent Transactions</h2>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="text-xs font-semibold text-[#2E4F38] hover:underline cursor-pointer"
            >
              Full reports &rarr;
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#3B2314]/12 text-[#3B2314]/60">
                <tr>
                  <th className="py-2 pr-3 font-semibold">Order</th>
                  <th className="py-2 pr-3 font-semibold">Customer</th>
                  <th className="py-2 pr-3 font-semibold">Method</th>
                  <th className="py-2 pr-3 font-semibold">Status</th>
                  <th className="py-2 text-right font-semibold">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#3B2314]/8">
                {data.payments.slice(0, 7).map((pmt) => (
                  <tr key={pmt.id}>
                    <td className="py-2.5 pr-3 font-mono font-semibold text-[#3B2314]">
                      {pmt.orderNumber}
                    </td>
                    <td className="py-2.5 pr-3 text-[#3B2314]/85">{pmt.customerName}</td>
                    <td className="py-2.5 pr-3 font-mono text-[#3B2314]/70">{pmt.method}</td>
                    <td className="py-2.5 pr-3">
                      <span
                        className={`font-mono font-semibold ${
                          pmt.status === 'Paid'
                            ? 'text-[#2E4F38]'
                            : pmt.status === 'Pending'
                              ? 'text-[#C87A3B]'
                              : 'text-[#C63D2F]'
                        }`}
                      >
                        {pmt.status}
                      </span>
                    </td>
                    <td className="py-2.5 text-right font-mono font-semibold tabular-nums">
                      ₹{pmt.amount.toLocaleString('en-IN')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

interface PosViewProps {
  data: CrmDatabase & { analytics: DashboardAnalytics };
  onRefresh: () => Promise<void> | void;
}

export function CrmPosView({ data, onRefresh }: PosViewProps) {
  const settings: CafeSettings = data.settings || {
    cafeName: 'CAFETINA',
    cafeAddress: '14 Courtyard Lane, Indiranagar, Bengaluru',
    cafePhone: '+91 80 4120 9800',
    gstin: '29AABCC4821M1Z5',
    gstRate: 5,
    pointsPer100Inr: 10,
    pointValueInr: 1,
    autoBackupEnabled: true,
  };

  const [posCat, setPosCat] = useState<'All' | PosCategory>('All');
  const [search, setSearch] = useState('');
  const [cart, setCart] = useState<Record<string, number>>({});
  const [customerName, setCustomerName] = useState('Walk-in Guest');
  const [customerPhone, setCustomerPhone] = useState('');
  const [serviceType, setServiceType] = useState<'Dine-In' | 'Takeaway' | 'Online'>('Dine-In');
  const [tableOrAddress, setTableOrAddress] = useState('Table 01 · Courtyard');
  const [paymentMethod, setPaymentMethod] = useState<'UPI' | 'Card' | 'Cash'>('UPI');
  const [taxRateInput, setTaxRateInput] = useState(String(settings.gstRate));
  const [couponCode, setCouponCode] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<{ code: string; discount: number } | null>(null);
  const [manualDiscount, setManualDiscount] = useState('');
  const [pointsToRedeem, setPointsToRedeem] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lastOrder, setLastOrder] = useState<OrderRecord | null>(null);
  const [refundModalOrder, setRefundModalOrder] = useState<OrderRecord | null>(null);
  const [refundAmount, setRefundAmount] = useState('');
  const [refundReason, setRefundReason] = useState('');

  const matchedCustomer = useMemo(() => {
    const clean = customerPhone.replace(/\s+/g, '');
    if (!clean) return null;
    return data.customers.find((c) => c.phone.replace(/\s+/g, '') === clean) || null;
  }, [customerPhone, data.customers]);

  const filteredMenu = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.menu.filter((item) => {
      if (!item.available) return false;
      if (posCat !== 'All' && getPosCategory(item) !== posCat) return false;
      if (q && !item.name.toLowerCase().includes(q) && !item.category.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [data.menu, posCat, search]);

  const menuMap = useMemo(() => new Map(data.menu.map((m) => [m.id, m])), [data.menu]);
  const cartLines = useMemo(
    () =>
      Object.entries(cart)
        .filter(([, qty]) => qty > 0)
        .map(([id, qty]) => ({ item: menuMap.get(id), qty }))
        .filter((entry): entry is { item: MenuItem; qty: number } => Boolean(entry.item)),
    [cart, menuMap]
  );

  const subtotal = cartLines.reduce((sum, l) => sum + l.item.price * l.qty, 0);
  const parsedManualDisc = Math.max(0, Math.round(Number(manualDiscount) || 0));
  const parsedPoints = matchedCustomer
    ? Math.min(matchedCustomer.loyaltyPoints || 0, Math.max(0, Math.round(Number(pointsToRedeem) || 0)))
    : 0;
  const pointsValueDiscount = Math.round(parsedPoints * (settings.pointValueInr || 1));
  const totalDiscount = Math.min(
    subtotal,
    (appliedCoupon?.discount || 0) + parsedManualDisc + pointsValueDiscount
  );
  const taxable = Math.max(0, subtotal - totalDiscount);
  const activeTaxRate = Math.max(0, Math.min(28, Number(taxRateInput) || 0));
  const tax = Math.round((taxable * activeTaxRate) / 100);
  const grandTotal = taxable + tax;

  const updateCartQty = (id: string, delta: number) => {
    setCart((prev) => {
      const next = (prev[id] || 0) + delta;
      if (next <= 0) {
        const copy = { ...prev };
        delete copy[id];
        return copy;
      }
      return { ...prev, [id]: next };
    });
  };

  const handleApplyCoupon = async () => {
    setError(null);
    const code = couponCode.trim().toUpperCase();
    if (!code) return;
    try {
      const res = await fetch('/api/coupons/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, subtotal }),
      });
      const resData = (await res.json()) as { discount?: number; error?: string };
      if (!res.ok) throw new Error(resData.error || 'Coupon invalid');
      setAppliedCoupon({ code, discount: resData.discount || 0 });
      setNotice(`Coupon ${code} applied (-₹${resData.discount})`);
    } catch (err) {
      setAppliedCoupon(null);
      setError(err instanceof Error ? err.message : 'Invalid coupon');
    }
  };

  const handleSettleOrder = async () => {
    setError(null);
    setNotice(null);
    if (cartLines.length === 0) {
      setError('Add at least one item to bill.');
      return;
    }
    const phoneFinal = customerPhone.trim() || '+91 90000 00000';
    const nameFinal = customerName.trim() || 'Walk-in Guest';
    setSubmitting(true);
    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: crmAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          customerName: nameFinal,
          customerPhone: phoneFinal,
          serviceType,
          orderSource: 'POS',
          tableOrAddress,
          paymentMethod,
          discountCode: appliedCoupon?.code,
          manualDiscount: parsedManualDisc,
          pointsToRedeem: parsedPoints,
          taxRate: activeTaxRate,
          items: cartLines.map((l) => ({ menuItemId: l.item.id, quantity: l.qty })),
        }),
      });
      const resData = (await res.json()) as { order?: OrderRecord; error?: string };
      if (!res.ok || !resData.order) {
        throw new Error(resData.error || 'Failed to settle POS bill');
      }
      setLastOrder(resData.order);
      setCart({});
      setAppliedCoupon(null);
      setCouponCode('');
      setManualDiscount('');
      setPointsToRedeem('');
      setNotice(`Settled ${resData.order.orderNumber} (₹${resData.order.total}) & dispatched KOT.`);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'POS checkout failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleProcessRefund = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refundModalOrder) return;
    setError(null);
    try {
      const res = await fetch(`/api/orders/${refundModalOrder.id}/refund`, {
        method: 'POST',
        headers: crmAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          refundAmount: Number(refundAmount),
          reason: refundReason.trim() || 'POS billing refund',
        }),
      });
      const resData = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(resData.error || 'Refund failed');
      setNotice(`Refund recorded for ${refundModalOrder.orderNumber}.`);
      setRefundModalOrder(null);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to refund order');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#3B2314]">
            POS Terminal &amp; GST Billing
          </h1>
          <p className="mt-1 text-xs text-[#3B2314]/65">
            Fast counter billing with configurable GST, coupons, loyalty redemption, PDF invoices, and KOT printing.
          </p>
        </div>

        <div className="relative w-full sm:w-72">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#3B2314]/45"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search espresso, chai, dosa, pizza..."
            className="w-full rounded-lg border border-[#3B2314]/20 bg-white py-2 pl-9 pr-3 text-xs focus:border-[#C87A3B] focus:outline-none"
          />
        </div>
      </div>

      {notice && (
        <div className="flex items-center justify-between rounded-xl border border-[#2E4F38]/30 bg-[#2E4F38]/10 px-4 py-2.5 text-xs font-medium text-[#2E4F38]">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{notice}</span>
          </span>
          {lastOrder && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => downloadOrderInvoicePdf(lastOrder, settings)}
                className="inline-flex items-center gap-1 rounded bg-[#2E4F38] px-2.5 py-1 text-[11px] font-semibold text-[#FAF6F0] cursor-pointer"
              >
                <Download className="h-3 w-3" aria-hidden="true" />
                <span>PDF Invoice</span>
              </button>
              <button
                type="button"
                onClick={() => printHtmlReceiptViaIframe(buildInvoicePrintHtml(lastOrder, settings))}
                className="inline-flex items-center gap-1 rounded bg-[#3B2314] px-2.5 py-1 text-[11px] font-semibold text-[#FAF6F0] cursor-pointer"
              >
                <Printer className="h-3 w-3" aria-hidden="true" />
                <span>Print Receipt</span>
              </button>
              <button
                type="button"
                onClick={() => printHtmlReceiptViaIframe(buildKotPrintHtml(lastOrder))}
                className="inline-flex items-center gap-1 rounded border border-[#3B2314]/25 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#3B2314] cursor-pointer"
              >
                <Printer className="h-3 w-3" aria-hidden="true" />
                <span>Print KOT</span>
              </button>
            </div>
          )}
        </div>
      )}

      {error && (
        <div role="alert" className="rounded-xl border border-[#C63D2F]/30 bg-[#C63D2F]/10 px-4 py-2.5 text-xs font-medium text-[#C63D2F]">
          {error}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12 items-start">
        {/* Left: POS Product Picker */}
        <div className="space-y-4 lg:col-span-7 xl:col-span-8">
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setPosCat('All')}
              className={`rounded-lg px-3.5 py-2 text-xs font-semibold whitespace-nowrap cursor-pointer ${
                posCat === 'All'
                  ? 'bg-[#3B2314] text-[#FAF6F0]'
                  : 'bg-white border border-[#3B2314]/15 text-[#3B2314]/80 hover:bg-[#EFE7D8]'
              }`}
            >
              All ({data.menu.filter((m) => m.available).length})
            </button>
            {POS_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setPosCat(cat)}
                className={`rounded-lg px-3.5 py-2 text-xs font-semibold whitespace-nowrap cursor-pointer ${
                  posCat === cat
                    ? 'bg-[#C87A3B] text-[#FAF6F0]'
                    : 'bg-white border border-[#3B2314]/15 text-[#3B2314]/80 hover:bg-[#EFE7D8]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {filteredMenu.map((item) => {
              const qty = cart[item.id] || 0;
              return (
                <div
                  key={item.id}
                  className="flex flex-col justify-between rounded-xl border border-[#3B2314]/12 bg-white overflow-hidden"
                >
                  <div className="flex gap-3 p-3">
                    <img
                      src={item.imageUrl}
                      alt={item.name}
                      className="h-16 w-16 shrink-0 rounded-lg object-cover bg-[#EFE7D8]"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-[#C87A3B]">
                        {getPosCategory(item)}
                      </p>
                      <h3 className="font-semibold text-sm text-[#3B2314] truncate">{item.name}</h3>
                      <p className="mt-0.5 text-[11px] text-[#3B2314]/60 line-clamp-2">
                        {item.description}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center justify-between border-t border-[#3B2314]/8 bg-[#FAF6F0]/60 px-3 py-2">
                    <span className="font-mono text-sm font-bold text-[#3B2314] tabular-nums">
                      ₹{item.price}
                    </span>
                    {qty === 0 ? (
                      <button
                        type="button"
                        onClick={() => updateCartQty(item.id, 1)}
                        className="inline-flex items-center gap-1 rounded-md bg-[#2E4F38] px-2.5 py-1 text-xs font-semibold text-[#FAF6F0] hover:bg-[#243f2c] cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Add</span>
                      </button>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => updateCartQty(item.id, -1)}
                          aria-label={`Remove one ${item.name}`}
                          className="flex h-6 w-6 items-center justify-center rounded border border-[#3B2314]/20 bg-white cursor-pointer"
                        >
                          <Minus className="h-3 w-3" aria-hidden="true" />
                        </button>
                        <span className="font-mono text-xs font-bold w-5 text-center tabular-nums">
                          {qty}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateCartQty(item.id, 1)}
                          aria-label={`Add one ${item.name}`}
                          className="flex h-6 w-6 items-center justify-center rounded bg-[#C87A3B] text-[#FAF6F0] cursor-pointer"
                        >
                          <Plus className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right: Active Billing Register */}
        <div className="rounded-xl border border-[#3B2314]/15 bg-white p-5 lg:col-span-5 xl:col-span-4 lg:sticky lg:top-20 space-y-4">
          <div className="flex items-center justify-between border-b border-[#3B2314]/10 pb-3">
            <h2 className="font-display text-lg font-bold text-[#3B2314]">Current Bill</h2>
            {cartLines.length > 0 && (
              <button
                type="button"
                onClick={() => setCart({})}
                className="text-xs font-semibold text-[#C63D2F] hover:underline cursor-pointer"
              >
                Clear Cart
              </button>
            )}
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            {(['Dine-In', 'Takeaway', 'Online'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => {
                  setServiceType(st);
                  setTableOrAddress(
                    st === 'Dine-In'
                      ? data.tables?.[0]?.label || 'Table 01 · Courtyard'
                      : st === 'Takeaway'
                        ? 'Takeaway Counter'
                        : 'Direct Online Order'
                  );
                }}
                className={`rounded-lg py-1.5 text-xs font-semibold cursor-pointer ${
                  serviceType === st ? 'bg-[#3B2314] text-[#FAF6F0]' : 'bg-[#EFE7D8] text-[#3B2314]/80'
                }`}
              >
                {st}
              </button>
            ))}
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2">
            <input
              type="text"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="Customer Name"
              className="rounded-lg border border-[#3B2314]/20 px-3 py-2 text-xs focus:border-[#C87A3B] focus:outline-none"
            />
            <input
              type="tel"
              value={customerPhone}
              onChange={(e) => setCustomerPhone(e.target.value)}
              placeholder="Mobile (+91...)"
              list="pos-customer-phones"
              className="rounded-lg border border-[#3B2314]/20 px-3 py-2 text-xs focus:border-[#C87A3B] focus:outline-none"
            />
            <datalist id="pos-customer-phones">
              {data.customers.map((c) => (
                <option key={c.id} value={c.phone}>
                  {c.name} ({c.loyaltyPoints || 0} pts)
                </option>
              ))}
            </datalist>
          </div>

          {matchedCustomer && (
            <div className="flex items-center justify-between rounded-lg bg-[#2E4F38]/10 px-3 py-2 text-xs text-[#2E4F38]">
              <span>
                Member: <strong>{matchedCustomer.name}</strong> ({matchedCustomer.customerCategory})
              </span>
              <span className="font-mono font-bold">{matchedCustomer.loyaltyPoints || 0} pts</span>
            </div>
          )}

          {serviceType === 'Dine-In' ? (
            <select
              value={tableOrAddress}
              onChange={(e) => setTableOrAddress(e.target.value)}
              className="w-full rounded-lg border border-[#3B2314]/20 bg-white px-3 py-2 text-xs focus:border-[#C87A3B] focus:outline-none"
            >
              {(data.tables || []).map((t) => (
                <option key={t.id} value={t.label}>
                  {t.label} ({t.seats} seats)
                </option>
              ))}
            </select>
          ) : (
            <input
              type="text"
              value={tableOrAddress}
              onChange={(e) => setTableOrAddress(e.target.value)}
              placeholder="Counter / Delivery Reference"
              className="w-full rounded-lg border border-[#3B2314]/20 px-3 py-2 text-xs focus:border-[#C87A3B] focus:outline-none"
            />
          )}

          {/* Cart Items */}
          <div className="max-h-56 overflow-y-auto divide-y divide-[#3B2314]/8 border-y border-[#3B2314]/10 py-1">
            {cartLines.length === 0 ? (
              <p className="py-8 text-center text-xs text-[#3B2314]/50">
                Select products on the left to build a bill.
              </p>
            ) : (
              cartLines.map(({ item, qty }) => (
                <div key={item.id} className="flex items-center justify-between py-2 text-xs gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-[#3B2314] truncate">{item.name}</p>
                    <p className="font-mono text-[11px] text-[#3B2314]/60">
                      ₹{item.price} x {qty}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => updateCartQty(item.id, -1)}
                      className="rounded border border-[#3B2314]/20 p-1 cursor-pointer"
                    >
                      {qty === 1 ? (
                        <Trash2 className="h-3 w-3 text-[#C63D2F]" aria-hidden="true" />
                      ) : (
                        <Minus className="h-3 w-3" aria-hidden="true" />
                      )}
                    </button>
                    <span className="font-mono font-bold tabular-nums w-8 text-right">
                      ₹{item.price * qty}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Discounts & Tax Rate */}
          <div className="space-y-2 text-xs">
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Tag className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#3B2314]/45" aria-hidden="true" />
                <input
                  type="text"
                  value={couponCode}
                  onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                  placeholder="Coupon (CAFETINA10)"
                  className="w-full rounded-lg border border-[#3B2314]/20 pl-8 pr-2.5 py-1.5 font-mono uppercase focus:border-[#C87A3B] focus:outline-none"
                />
              </div>
              <button
                type="button"
                onClick={handleApplyCoupon}
                className="rounded-lg bg-[#3B2314] px-3 py-1.5 font-semibold text-[#FAF6F0] cursor-pointer"
              >
                Apply
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[10px] font-semibold text-[#3B2314]/60 mb-0.5">
                  Manual Disc (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  value={manualDiscount}
                  onChange={(e) => setManualDiscount(e.target.value)}
                  placeholder="0"
                  className="w-full rounded border border-[#3B2314]/20 px-2 py-1 font-mono text-xs"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-[#3B2314]/60 mb-0.5">
                  Redeem Pts
                </label>
                <input
                  type="number"
                  min={0}
                  disabled={!matchedCustomer}
                  value={pointsToRedeem}
                  onChange={(e) => setPointsToRedeem(e.target.value)}
                  placeholder="0"
                  className="w-full rounded border border-[#3B2314]/20 px-2 py-1 font-mono text-xs disabled:bg-[#FAF6F0]"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-[#3B2314]/60 mb-0.5">
                  GST Rate (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={28}
                  step="0.5"
                  value={taxRateInput}
                  onChange={(e) => setTaxRateInput(e.target.value)}
                  className="w-full rounded border border-[#3B2314]/20 px-2 py-1 font-mono text-xs"
                />
              </div>
            </div>
          </div>

          {/* Payment Method & Totals */}
          <div className="grid grid-cols-3 gap-1.5">
            {(['UPI', 'Card', 'Cash'] as const).map((pm) => (
              <button
                key={pm}
                type="button"
                onClick={() => setPaymentMethod(pm)}
                className={`rounded-lg border py-1.5 text-xs font-semibold cursor-pointer ${
                  paymentMethod === pm
                    ? 'border-[#C87A3B] bg-[#C87A3B]/15 text-[#3B2314]'
                    : 'border-[#3B2314]/15 bg-white text-[#3B2314]/70'
                }`}
              >
                {pm}
              </button>
            ))}
          </div>

          <div className="space-y-1 border-t border-[#3B2314]/10 pt-3 text-xs">
            <div className="flex justify-between text-[#3B2314]/70">
              <span>Subtotal</span>
              <span className="font-mono tabular-nums">₹{subtotal}</span>
            </div>
            {totalDiscount > 0 && (
              <div className="flex justify-between text-[#2E4F38] font-medium">
                <span>Total Discount</span>
                <span className="font-mono tabular-nums">-₹{totalDiscount}</span>
              </div>
            )}
            <div className="flex justify-between text-[#3B2314]/70">
              <span>GST ({activeTaxRate}%)</span>
              <span className="font-mono tabular-nums">₹{tax}</span>
            </div>
            <div className="flex justify-between pt-1.5 text-base font-bold text-[#3B2314]">
              <span>Payable Total</span>
              <span className="font-mono tabular-nums">₹{grandTotal}</span>
            </div>
          </div>

          <button
            type="button"
            disabled={submitting || cartLines.length === 0}
            onClick={handleSettleOrder}
            className="w-full rounded-lg bg-[#2E4F38] py-3 text-sm font-semibold text-[#FAF6F0] hover:bg-[#233d2b] disabled:opacity-50 transition-colors cursor-pointer"
          >
            {submitting ? 'Settling Invoice...' : `Settle & Generate GST Bill · ₹${grandTotal}`}
          </button>
        </div>
      </div>

      {/* Recent POS Bills & Refund / Invoice Controls */}
      <div className="rounded-xl border border-[#3B2314]/12 bg-white p-5">
        <h2 className="font-display text-lg font-bold text-[#3B2314] mb-3">
          Recent Invoices, PDF Downloads &amp; Refunds
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#3B2314]/12 text-[#3B2314]/60">
              <tr>
                <th className="py-2 pr-3 font-semibold">Invoice #</th>
                <th className="py-2 pr-3 font-semibold">KOT</th>
                <th className="py-2 pr-3 font-semibold">Guest</th>
                <th className="py-2 pr-3 font-semibold">Source</th>
                <th className="py-2 pr-3 font-semibold">Payment</th>
                <th className="py-2 pr-3 font-semibold">Total</th>
                <th className="py-2 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#3B2314]/8">
              {data.orders.slice(0, 8).map((ord) => (
                <tr key={ord.id}>
                  <td className="py-2.5 pr-3 font-mono font-semibold text-[#3B2314]">
                    {ord.orderNumber}
                  </td>
                  <td className="py-2.5 pr-3 font-mono text-[#C87A3B]">
                    {ord.kotNumber || '-'}
                  </td>
                  <td className="py-2.5 pr-3">{ord.customerName}</td>
                  <td className="py-2.5 pr-3 text-[#3B2314]/70">{ord.orderSource || 'Website'}</td>
                  <td className="py-2.5 pr-3 font-mono">
                    {ord.paymentMethod} ·{' '}
                    <span
                      className={
                        ord.paymentStatus === 'Paid'
                          ? 'text-[#2E4F38]'
                          : ord.paymentStatus === 'Pending'
                            ? 'text-[#C87A3B]'
                            : 'text-[#C63D2F]'
                      }
                    >
                      {ord.paymentStatus}
                    </span>
                  </td>
                  <td className="py-2.5 pr-3 font-mono font-semibold tabular-nums">
                    ₹{ord.total}
                    {ord.refundAmount ? ` (-₹${ord.refundAmount})` : ''}
                  </td>
                  <td className="py-2.5 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => downloadOrderInvoicePdf(ord, settings)}
                        className="rounded border border-[#3B2314]/20 px-2 py-1 text-[11px] font-semibold hover:bg-[#EFE7D8] cursor-pointer"
                      >
                        PDF
                      </button>
                      <button
                        type="button"
                        onClick={() => printHtmlReceiptViaIframe(buildInvoicePrintHtml(ord, settings))}
                        className="rounded border border-[#3B2314]/20 px-2 py-1 text-[11px] font-semibold hover:bg-[#EFE7D8] cursor-pointer"
                      >
                        Print
                      </button>
                      {ord.paymentStatus !== 'Refunded' && (
                        <button
                          type="button"
                          onClick={() => {
                            setRefundModalOrder(ord);
                            setRefundAmount(String(ord.total));
                            setRefundReason('');
                          }}
                          className="inline-flex items-center gap-1 rounded border border-[#C63D2F]/30 px-2 py-1 text-[11px] font-semibold text-[#C63D2F] hover:bg-[#C63D2F]/10 cursor-pointer"
                        >
                          <RotateCcw className="h-3 w-3" aria-hidden="true" />
                          <span>Refund</span>
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Refund Modal */}
      {refundModalOrder && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#141311]/70 p-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#3B2314]/15 bg-white p-6 shadow-2xl">
            <h3 className="font-display text-xl font-bold text-[#3B2314]">
              Process Order Refund · {refundModalOrder.orderNumber}
            </h3>
            <p className="mt-1 text-xs text-[#3B2314]/65">
              Original paid amount: ₹{refundModalOrder.total}. Full refund automatically cancels the order.
            </p>
            <form onSubmit={handleProcessRefund} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-[#3B2314] mb-1">
                  Refund Amount (INR)
                </label>
                <input
                  type="number"
                  min={1}
                  max={refundModalOrder.total}
                  required
                  value={refundAmount}
                  onChange={(e) => setRefundAmount(e.target.value)}
                  className="w-full rounded-lg border border-[#3B2314]/20 px-3 py-2 font-mono text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#3B2314] mb-1">
                  Refund Reason
                </label>
                <input
                  type="text"
                  required
                  value={refundReason}
                  onChange={(e) => setRefundReason(e.target.value)}
                  placeholder="e.g. Guest cancelled takeaway order"
                  className="w-full rounded-lg border border-[#3B2314]/20 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRefundModalOrder(null)}
                  className="rounded-lg border border-[#3B2314]/20 px-4 py-2 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-[#C63D2F] px-4 py-2 text-xs font-semibold text-white hover:bg-[#a83125] cursor-pointer"
                >
                  Confirm Refund
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
