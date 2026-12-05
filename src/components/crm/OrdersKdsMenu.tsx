import { useMemo, useState } from 'react';
import {
  ChefHat,
  CheckCircle2,
  Download,
  Monitor,
  Plus,
  Printer,
  Trash2,
} from 'lucide-react';
import { MENU_CATEGORIES } from '../../data/seedData.ts';
import { POS_CATEGORIES } from '../../data/erpDefaults.ts';
import { crmAuthHeaders } from '../../lib/crmAuth.ts';
import {
  buildKotPrintHtml,
  downloadOrderInvoicePdf,
  printHtmlReceiptViaIframe,
} from '../../lib/exports.ts';
import type {
  CafeSettings,
  CrmDatabase,
  DashboardAnalytics,
  MenuCategory,
  OrderRecord,
  OrderStatus,
  PosCategory,
} from '../../types/cafetina.ts';

interface OrdersKdsViewProps {
  data: CrmDatabase & { analytics: DashboardAnalytics };
  onRefresh: () => Promise<void> | void;
}

const KDS_LANES: Array<{ title: string; statuses: OrderStatus[]; accent: string }> = [
  { title: 'New / Queued', statuses: ['New', 'Pending'], accent: 'border-[#C87A3B]' },
  { title: 'Preparing in Kitchen', statuses: ['Preparing'], accent: 'border-[#D95D24]' },
  { title: 'Ready to Serve', statuses: ['Ready'], accent: 'border-[#2E4F38]' },
  { title: 'Completed', statuses: ['Completed', 'Served'], accent: 'border-[#3B2314]/40' },
];

export function CrmOrdersKdsView({ data, onRefresh }: OrdersKdsViewProps) {
  const [viewMode, setViewMode] = useState<'kds' | 'table'>('kds');
  const [serviceFilter, setServiceFilter] = useState<'All' | 'Dine-In' | 'Takeaway' | 'Online' | 'QR Table'>('All');
  const [tableFilter, setTableFilter] = useState('All');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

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

  const filteredOrders = useMemo(() => {
    return data.orders.filter((o) => {
      if (serviceFilter === 'QR Table') {
        if (o.orderSource !== 'QR Table') return false;
      } else if (serviceFilter !== 'All' && o.serviceType !== serviceFilter) {
        return false;
      }
      if (tableFilter !== 'All' && !o.tableOrAddress.includes(tableFilter)) {
        return false;
      }
      return true;
    });
  }, [data.orders, serviceFilter, tableFilter]);

  const handleStatusChange = async (orderId: string, nextStatus: OrderStatus) => {
    setBusyId(orderId);
    setNotice(null);
    try {
      const res = await fetch(`/api/orders/${orderId}/status`, {
        method: 'PATCH',
        headers: crmAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ status: nextStatus }),
      });
      if (res.ok) {
        setNotice(`Order status updated to ${nextStatus}`);
        await onRefresh();
      }
    } finally {
      setBusyId(null);
    }
  };

  const nextActionFor = (status: OrderStatus): { label: string; next: OrderStatus } | null => {
    if (status === 'New' || status === 'Pending') return { label: 'Start Preparing', next: 'Preparing' };
    if (status === 'Preparing') return { label: 'Mark Ready', next: 'Ready' };
    if (status === 'Ready') return { label: 'Complete Order', next: 'Completed' };
    return null;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#3B2314]">
            Order Management &amp; Kitchen Display (KDS)
          </h1>
          <p className="mt-1 text-xs text-[#3B2314]/65">
            Track Dine-In, Takeaway, Online, and Table QR orders in real time with 1-click KOT printing.
          </p>
        </div>

        <div className="flex items-center gap-2 rounded-lg border border-[#3B2314]/15 bg-white p-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setViewMode('kds')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 cursor-pointer ${
              viewMode === 'kds' ? 'bg-[#3B2314] text-[#FAF6F0]' : 'text-[#3B2314]/70'
            }`}
          >
            <Monitor className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Kitchen Display</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('table')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 cursor-pointer ${
              viewMode === 'table' ? 'bg-[#3B2314] text-[#FAF6F0]' : 'text-[#3B2314]/70'
            }`}
          >
            <ChefHat className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Table Ledger</span>
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {(['All', 'Dine-In', 'Takeaway', 'Online', 'QR Table'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setServiceFilter(tab)}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold cursor-pointer ${
                serviceFilter === tab
                  ? 'bg-[#C87A3B] text-[#FAF6F0]'
                  : 'border border-[#3B2314]/15 bg-white text-[#3B2314]/80'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        <select
          value={tableFilter}
          onChange={(e) => setTableFilter(e.target.value)}
          className="rounded-lg border border-[#3B2314]/20 bg-white px-3 py-1.5 text-xs font-semibold text-[#3B2314]"
        >
          <option value="All">All Tables &amp; Counters</option>
          {(data.tables || []).map((t) => (
            <option key={t.id} value={t.tableNumber}>
              {t.label}
            </option>
          ))}
        </select>
      </div>

      {notice && (
        <div className="flex items-center gap-2 rounded-lg bg-[#2E4F38]/10 px-4 py-2 text-xs font-semibold text-[#2E4F38]">
          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
          <span>{notice}</span>
        </div>
      )}

      {viewMode === 'kds' ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {KDS_LANES.map((lane) => {
            const laneOrders = filteredOrders.filter((o) => lane.statuses.includes(o.status)).slice(0, 12);
            return (
              <div
                key={lane.title}
                className={`rounded-xl border-t-4 ${lane.accent} border border-[#3B2314]/12 bg-white p-4 space-y-3`}
              >
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-sm font-bold text-[#3B2314]">{lane.title}</h2>
                  <span className="font-mono text-xs font-bold text-[#3B2314]/60">
                    {laneOrders.length}
                  </span>
                </div>

                {laneOrders.length === 0 ? (
                  <p className="py-8 text-center text-xs text-[#3B2314]/45">No tickets in lane</p>
                ) : (
                  <div className="space-y-3">
                    {laneOrders.map((ord) => {
                      const action = nextActionFor(ord.status);
                      return (
                        <div
                          key={ord.id}
                          className="rounded-lg border border-[#3B2314]/12 bg-[#FAF6F0]/75 p-3 text-xs space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="font-mono font-bold text-[#3B2314]">
                                {ord.kotNumber || ord.orderNumber}
                              </p>
                              <p className="text-[11px] text-[#3B2314]/65">
                                {ord.orderNumber} · {ord.tableOrAddress}
                              </p>
                            </div>
                            <span className="font-mono text-[11px] font-semibold text-[#C87A3B]">
                              {ord.orderSource || ord.serviceType}
                            </span>
                          </div>

                          <div className="border-t border-[#3B2314]/10 pt-2 space-y-1">
                            {ord.items.map((line, lineIdx) => (
                              <div key={`${line.menuItemId}-${lineIdx}`} className="flex flex-col">
                                <span className="font-semibold text-[#3B2314]">
                                  {line.quantity}x {line.name}
                                </span>
                                {line.notes && (
                                  <span className="text-[11px] text-[#C87A3B] font-medium pl-3">
                                    {line.notes}
                                  </span>
                                )}
                              </div>
                            ))}
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-[#3B2314]/10 pt-2">
                            <div className="flex gap-1">
                              <button
                                type="button"
                                onClick={() => printHtmlReceiptViaIframe(buildKotPrintHtml(ord))}
                                title="Print KOT"
                                className="rounded border border-[#3B2314]/20 bg-white px-2 py-1 text-[11px] font-semibold hover:bg-[#EFE7D8] cursor-pointer"
                              >
                                <Printer className="inline h-3 w-3 mr-1" aria-hidden="true" />
                                KOT
                              </button>
                              {ord.status !== 'Cancelled' &&
                                ord.status !== 'Completed' &&
                                ord.status !== 'Served' && (
                                  <button
                                    type="button"
                                    disabled={busyId === ord.id}
                                    onClick={() => handleStatusChange(ord.id, 'Cancelled')}
                                    className="rounded border border-[#C63D2F]/25 px-2 py-1 text-[11px] font-semibold text-[#C63D2F] hover:bg-[#C63D2F]/10 cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                )}
                            </div>

                            {action && (
                              <button
                                type="button"
                                disabled={busyId === ord.id}
                                onClick={() => handleStatusChange(ord.id, action.next)}
                                className="rounded bg-[#2E4F38] px-2.5 py-1 text-[11px] font-semibold text-[#FAF6F0] hover:bg-[#233d2b] cursor-pointer"
                              >
                                {action.label}
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="rounded-xl border border-[#3B2314]/12 bg-white overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#3B2314]/12 bg-[#FAF6F0] text-[#3B2314]/70">
              <tr>
                <th className="p-3 font-semibold">Order / KOT</th>
                <th className="p-3 font-semibold">Customer</th>
                <th className="p-3 font-semibold">Service &amp; Table</th>
                <th className="p-3 font-semibold">Items</th>
                <th className="p-3 font-semibold">Total</th>
                <th className="p-3 font-semibold">Status</th>
                <th className="p-3 text-right font-semibold">Tickets</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#3B2314]/8">
              {filteredOrders.map((ord) => (
                <tr key={ord.id}>
                  <td className="p-3 font-mono font-semibold text-[#3B2314]">
                    {ord.orderNumber}
                    <div className="text-[11px] text-[#C87A3B]">{ord.kotNumber || '-'}</div>
                  </td>
                  <td className="p-3">
                    {ord.customerName}
                    <div className="font-mono text-[11px] text-[#3B2314]/55">{ord.customerPhone}</div>
                  </td>
                  <td className="p-3">
                    {ord.serviceType} · {ord.tableOrAddress}
                    <div className="text-[11px] text-[#3B2314]/55">{ord.orderSource || 'Website'}</div>
                  </td>
                  <td className="p-3 max-w-xs">
                    {ord.items.map((l) => `${l.name} x${l.quantity}`).join(', ')}
                  </td>
                  <td className="p-3 font-mono font-semibold tabular-nums">₹{ord.total}</td>
                  <td className="p-3">
                    <select
                      value={ord.status}
                      disabled={busyId === ord.id}
                      onChange={(e) => handleStatusChange(ord.id, e.target.value as OrderStatus)}
                      className="rounded border border-[#3B2314]/20 bg-white px-2 py-1 text-xs font-semibold"
                    >
                      {(['New', 'Pending', 'Preparing', 'Ready', 'Completed', 'Served', 'Cancelled'] as OrderStatus[]).map(
                        (st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        )
                      )}
                    </select>
                  </td>
                  <td className="p-3 text-right">
                    <div className="inline-flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => printHtmlReceiptViaIframe(buildKotPrintHtml(ord))}
                        className="rounded border border-[#3B2314]/20 px-2 py-1 text-[11px] font-semibold cursor-pointer"
                      >
                        KOT
                      </button>
                      <button
                        type="button"
                        onClick={() => downloadOrderInvoicePdf(ord, settings)}
                        className="inline-flex items-center gap-1 rounded bg-[#3B2314] px-2 py-1 text-[11px] font-semibold text-[#FAF6F0] cursor-pointer"
                      >
                        <Download className="h-3 w-3" aria-hidden="true" />
                        Invoice
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

interface MenuManagerViewProps {
  data: CrmDatabase & { analytics: DashboardAnalytics };
  onRefresh: () => Promise<void> | void;
}

export function CrmMenuManagerView({ data, onRefresh }: MenuManagerViewProps) {
  const [search, setSearch] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState<MenuCategory>('Beverages');
  const [posCategory, setPosCategory] = useState<PosCategory>('Coffee');
  const [price, setPrice] = useState('220');
  const [description, setDescription] = useState('');
  const [priceEdits, setPriceEdits] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.menu.filter(
      (m) => !q || m.name.toLowerCase().includes(q) || m.category.toLowerCase().includes(q)
    );
  }, [data.menu, search]);

  const handleAddDish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch('/api/menu', {
        method: 'POST',
        headers: crmAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          name: name.trim(),
          category,
          posCategory,
          price: Number(price) || 180,
          description: description.trim(),
        }),
      });
      if (res.ok) {
        setName('');
        setDescription('');
        setNotice('Added new dish to live website & POS menu.');
        await onRefresh();
      }
    } finally {
      setSaving(false);
    }
  };

  const handleSaveItem = async (id: string, updates: { price?: number; available?: boolean }) => {
    const res = await fetch(`/api/menu/${id}`, {
      method: 'PATCH',
      headers: crmAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(updates),
    });
    if (res.ok) {
      setNotice('Menu item updated.');
      await onRefresh();
    }
  };

  const handleDeleteItem = async (id: string, itemName: string) => {
    const res = await fetch(`/api/menu/${id}`, {
      method: 'DELETE',
      headers: crmAuthHeaders(),
    });
    if (res.ok) {
      setNotice(`Deleted ${itemName} from catalog.`);
      await onRefresh();
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#3B2314]">
            Menu Catalog &amp; Pricing Control
          </h1>
          <p className="mt-1 text-xs text-[#3B2314]/65">
            Add, edit pricing, toggle 86&apos;d availability, or delete menu dishes across POS &amp; Website.
          </p>
        </div>
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filter 76+ dishes..."
          className="rounded-lg border border-[#3B2314]/20 bg-white px-3.5 py-2 text-xs w-full sm:w-64"
        />
      </div>

      {notice && (
        <div className="rounded-lg bg-[#2E4F38]/10 px-4 py-2 text-xs font-semibold text-[#2E4F38]">
          {notice}
        </div>
      )}

      <form
        onSubmit={handleAddDish}
        className="grid gap-3 rounded-xl border border-[#3B2314]/12 bg-white p-5 sm:grid-cols-2 lg:grid-cols-6 items-end"
      >
        <div>
          <label className="block text-[11px] font-semibold text-[#3B2314]/70 mb-1">Dish Name *</label>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Hazelnut Cortado"
            className="w-full rounded-lg border border-[#3B2314]/20 px-3 py-2 text-xs"
          />
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-[#3B2314]/70 mb-1">Kitchen Category</label>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as MenuCategory)}
            className="w-full rounded-lg border border-[#3B2314]/20 bg-white px-2.5 py-2 text-xs"
          >
            {MENU_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-[#3B2314]/70 mb-1">POS Group</label>
          <select
            value={posCategory}
            onChange={(e) => setPosCategory(e.target.value as PosCategory)}
            className="w-full rounded-lg border border-[#3B2314]/20 bg-white px-2.5 py-2 text-xs"
          >
            {POS_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-[#3B2314]/70 mb-1">Price (INR)</label>
          <input
            type="number"
            min={10}
            required
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            className="w-full rounded-lg border border-[#3B2314]/20 px-3 py-2 font-mono text-xs"
          />
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-[#3B2314]/70 mb-1">Description</label>
          <input
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Double ristretto, steamed milk"
            className="w-full rounded-lg border border-[#3B2314]/20 px-3 py-2 text-xs"
          />
        </div>
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#2E4F38] px-4 py-2 text-xs font-semibold text-[#FAF6F0] hover:bg-[#233d2b] cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Add Dish</span>
        </button>
      </form>

      <div className="rounded-xl border border-[#3B2314]/12 bg-white overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-[#3B2314]/12 bg-[#FAF6F0] text-[#3B2314]/70">
            <tr>
              <th className="p-3 font-semibold">Dish</th>
              <th className="p-3 font-semibold">Category</th>
              <th className="p-3 font-semibold">Price (INR)</th>
              <th className="p-3 font-semibold">Availability</th>
              <th className="p-3 text-right font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#3B2314]/8">
            {filtered.map((item) => {
              const editVal = priceEdits[item.id] ?? String(item.price);
              return (
                <tr key={item.id}>
                  <td className="p-3">
                    <div className="flex items-center gap-3">
                      <img
                        src={item.imageUrl}
                        alt={item.name}
                        className="h-10 w-10 rounded-md object-cover bg-[#EFE7D8] shrink-0"
                      />
                      <div>
                        <p className="font-semibold text-[#3B2314]">{item.name}</p>
                        <p className="text-[11px] text-[#3B2314]/55 line-clamp-1">{item.description}</p>
                      </div>
                    </div>
                  </td>
                  <td className="p-3 text-[#3B2314]/75">{item.category}</td>
                  <td className="p-3">
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min={10}
                        value={editVal}
                        onChange={(e) =>
                          setPriceEdits((prev) => ({ ...prev, [item.id]: e.target.value }))
                        }
                        className="w-20 rounded border border-[#3B2314]/20 px-2 py-1 font-mono text-xs"
                      />
                      {editVal !== String(item.price) && (
                        <button
                          type="button"
                          onClick={() => handleSaveItem(item.id, { price: Number(editVal) })}
                          className="rounded bg-[#C87A3B] px-2 py-1 text-[11px] font-semibold text-[#FAF6F0] cursor-pointer"
                        >
                          Save
                        </button>
                      )}
                    </div>
                  </td>
                  <td className="p-3">
                    <button
                      type="button"
                      onClick={() => handleSaveItem(item.id, { available: !item.available })}
                      className={`rounded-md px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                        item.available
                          ? 'bg-[#2E4F38]/12 text-[#2E4F38]'
                          : 'bg-[#C63D2F]/12 text-[#C63D2F]'
                      }`}
                    >
                      {item.available ? 'Available' : 'Unavailable'}
                    </button>
                  </td>
                  <td className="p-3 text-right">
                    <button
                      type="button"
                      onClick={() => handleDeleteItem(item.id, item.name)}
                      aria-label={`Delete ${item.name}`}
                      className="rounded p-1.5 text-[#C63D2F] hover:bg-[#C63D2F]/10 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
