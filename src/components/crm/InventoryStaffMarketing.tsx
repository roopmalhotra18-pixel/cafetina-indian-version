import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Clock,
  KeyRound,
  Megaphone,
  MessageCircle,
  Package,
  Plus,
  Send,
  Shield,
  Tag,
  Truck,
} from 'lucide-react';
import { ROLE_ALLOWED_MODULES, STAFF_ROLES } from '../../data/erpDefaults.ts';
import { crmAuthHeaders } from '../../lib/crmAuth.ts';
import type {
  CouponRecord,
  CrmDatabase,
  DashboardAnalytics,
  MarketingCampaignRecord,
  StaffRecord,
  StaffRole,
} from '../../types/cafetina.ts';

interface ModuleProps {
  data: CrmDatabase & { analytics: DashboardAnalytics };
  currentUserRole: StaffRole;
  onRefresh: () => Promise<void> | void;
}

export function CrmInventoryView({ data, onRefresh }: ModuleProps) {
  const [tab, setTab] = useState<'stock' | 'suppliers' | 'purchases'>('stock');
  const [catFilter, setCatFilter] = useState('All');
  const [qtyEdits, setQtyEdits] = useState<Record<string, string>>({});
  const [newItem, setNewItem] = useState({
    ingredient: '',
    category: 'Coffee Beans',
    stockQty: '10',
    unit: 'kg',
    reorderLevel: '5',
    unitCost: '450',
    supplier: data.suppliers?.[0]?.name || 'Baba Budangiri Roasters',
  });
  const [newPurchase, setNewPurchase] = useState({
    inventoryId: data.inventory[0]?.id || '',
    supplierId: data.suppliers?.[0]?.id || '',
    quantity: '10',
    unitCost: '380',
    invoiceRef: '',
  });
  const [newSupplier, setNewSupplier] = useState({
    name: '',
    contactPerson: '',
    phone: '',
    email: '',
    category: 'Coffee Beans',
  });
  const [notice, setNotice] = useState<string | null>(null);

  const categories = useMemo(
    () => ['All', ...Array.from(new Set(data.inventory.map((i) => i.category)))],
    [data.inventory]
  );

  const visibleInventory = useMemo(
    () =>
      data.inventory.filter((i) => catFilter === 'All' || i.category === catFilter),
    [data.inventory, catFilter]
  );

  const handleSaveStock = async (id: string, stockQty: number) => {
    const res = await fetch(`/api/inventory/${id}`, {
      method: 'PATCH',
      headers: crmAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ stockQty }),
    });
    if (res.ok) {
      setNotice('Inventory stock level updated.');
      await onRefresh();
    }
  };

  const handleAddInventory = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/inventory', {
      method: 'POST',
      headers: crmAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        ...newItem,
        stockQty: Number(newItem.stockQty),
        reorderLevel: Number(newItem.reorderLevel),
        unitCost: Number(newItem.unitCost),
      }),
    });
    if (res.ok) {
      setNewItem({ ...newItem, ingredient: '' });
      setNotice('Ingredient added to inventory.');
      await onRefresh();
    }
  };

  const handleRecordPurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/purchases', {
      method: 'POST',
      headers: crmAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        inventoryId: newPurchase.inventoryId,
        supplierId: newPurchase.supplierId,
        quantity: Number(newPurchase.quantity),
        unitCost: Number(newPurchase.unitCost),
        invoiceRef: newPurchase.invoiceRef,
      }),
    });
    if (res.ok) {
      setNewPurchase({ ...newPurchase, invoiceRef: '' });
      setNotice('Purchase recorded & stock incremented automatically.');
      await onRefresh();
    }
  };

  const handleAddSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/suppliers', {
      method: 'POST',
      headers: crmAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(newSupplier),
    });
    if (res.ok) {
      setNewSupplier({ name: '', contactPerson: '', phone: '', email: '', category: 'Coffee Beans' });
      setNotice('Supplier added.');
      await onRefresh();
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#3B2314]">
            Inventory, Suppliers &amp; Purchase Entries
          </h1>
          <p className="mt-1 text-xs text-[#3B2314]/65">
            Track Coffee Beans, Milk, Sugar, Chocolate, Syrups, Bakery, Food Ingredients &amp; Packaging.
          </p>
        </div>

        <div className="flex gap-2">
          {(
            [
              ['stock', 'Stock Levels'],
              ['purchases', 'Purchase Entries'],
              ['suppliers', 'Suppliers'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`rounded-lg px-3.5 py-2 text-xs font-semibold cursor-pointer ${
                tab === key
                  ? 'bg-[#3B2314] text-[#FAF6F0]'
                  : 'border border-[#3B2314]/15 bg-white text-[#3B2314]/80'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {notice && (
        <div className="rounded-lg bg-[#2E4F38]/10 px-4 py-2 text-xs font-semibold text-[#2E4F38]">
          {notice}
        </div>
      )}

      {tab === 'stock' && (
        <>
          <div className="flex flex-wrap gap-2">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCatFilter(cat)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                  catFilter === cat
                    ? 'bg-[#C87A3B] text-[#FAF6F0]'
                    : 'border border-[#3B2314]/15 bg-white text-[#3B2314]/75'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <form
            onSubmit={handleAddInventory}
            className="grid gap-3 rounded-xl border border-[#3B2314]/12 bg-white p-4 sm:grid-cols-2 lg:grid-cols-6 items-end"
          >
            <div>
              <label className="block text-[11px] font-semibold text-[#3B2314]/70 mb-1">
                Ingredient *
              </label>
              <input
                type="text"
                required
                value={newItem.ingredient}
                onChange={(e) => setNewItem({ ...newItem, ingredient: e.target.value })}
                placeholder="Oat Milk Barista"
                className="w-full rounded-lg border border-[#3B2314]/20 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#3B2314]/70 mb-1">Category</label>
              <select
                value={newItem.category}
                onChange={(e) => setNewItem({ ...newItem, category: e.target.value })}
                className="w-full rounded-lg border border-[#3B2314]/20 bg-white px-2.5 py-2 text-xs"
              >
                {[
                  'Coffee Beans',
                  'Milk & Dairy',
                  'Sugar & Sweeteners',
                  'Chocolate & Cocoa',
                  'Syrups & Flavors',
                  'Bakery Products',
                  'Food Ingredients',
                  'Packaging Materials',
                ].map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-semibold text-[#3B2314]/70 mb-1">Qty</label>
                <input
                  type="number"
                  min={0}
                  value={newItem.stockQty}
                  onChange={(e) => setNewItem({ ...newItem, stockQty: e.target.value })}
                  className="w-full rounded-lg border border-[#3B2314]/20 px-2.5 py-2 font-mono text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#3B2314]/70 mb-1">Unit</label>
                <input
                  type="text"
                  value={newItem.unit}
                  onChange={(e) => setNewItem({ ...newItem, unit: e.target.value })}
                  className="w-full rounded-lg border border-[#3B2314]/20 px-2.5 py-2 text-xs"
                />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#3B2314]/70 mb-1">Reorder At</label>
              <input
                type="number"
                min={1}
                value={newItem.reorderLevel}
                onChange={(e) => setNewItem({ ...newItem, reorderLevel: e.target.value })}
                className="w-full rounded-lg border border-[#3B2314]/20 px-2.5 py-2 font-mono text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#3B2314]/70 mb-1">Supplier</label>
              <input
                type="text"
                value={newItem.supplier}
                onChange={(e) => setNewItem({ ...newItem, supplier: e.target.value })}
                className="w-full rounded-lg border border-[#3B2314]/20 px-2.5 py-2 text-xs"
              />
            </div>
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#2E4F38] px-4 py-2 text-xs font-semibold text-[#FAF6F0] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Add Stock Item</span>
            </button>
          </form>

          <div className="rounded-xl border border-[#3B2314]/12 bg-white overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#3B2314]/12 bg-[#FAF6F0] text-[#3B2314]/70">
                <tr>
                  <th className="p-3 font-semibold">Ingredient</th>
                  <th className="p-3 font-semibold">Category</th>
                  <th className="p-3 font-semibold">Stock Qty</th>
                  <th className="p-3 font-semibold">Reorder At</th>
                  <th className="p-3 font-semibold">Unit Cost</th>
                  <th className="p-3 font-semibold">Supplier</th>
                  <th className="p-3 font-semibold">Alert</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#3B2314]/8">
                {visibleInventory.map((inv) => {
                  const low = inv.stockQty <= inv.reorderLevel;
                  const val = qtyEdits[inv.id] ?? String(inv.stockQty);
                  return (
                    <tr key={inv.id} className={low ? 'bg-[#C63D2F]/5' : ''}>
                      <td className="p-3 font-semibold text-[#3B2314]">{inv.ingredient}</td>
                      <td className="p-3 text-[#3B2314]/70">{inv.category}</td>
                      <td className="p-3">
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            min={0}
                            step="0.5"
                            value={val}
                            onChange={(e) =>
                              setQtyEdits((prev) => ({ ...prev, [inv.id]: e.target.value }))
                            }
                            className="w-20 rounded border border-[#3B2314]/20 px-2 py-1 font-mono text-xs"
                          />
                          <span className="text-[#3B2314]/60">{inv.unit}</span>
                          {val !== String(inv.stockQty) && (
                            <button
                              type="button"
                              onClick={() => handleSaveStock(inv.id, Number(val))}
                              className="rounded bg-[#C87A3B] px-2 py-1 text-[11px] font-semibold text-[#FAF6F0] cursor-pointer"
                            >
                              Save
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="p-3 font-mono">
                        {inv.reorderLevel} {inv.unit}
                      </td>
                      <td className="p-3 font-mono">₹{inv.unitCost || 0}</td>
                      <td className="p-3 text-[#3B2314]/75">{inv.supplier}</td>
                      <td className="p-3">
                        {low ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-[#C63D2F]">
                            <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                            Reorder
                          </span>
                        ) : (
                          <span className="font-semibold text-[#2E4F38]">Healthy</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      {tab === 'purchases' && (
        <div className="space-y-5">
          <form
            onSubmit={handleRecordPurchase}
            className="grid gap-3 rounded-xl border border-[#3B2314]/12 bg-white p-5 sm:grid-cols-2 lg:grid-cols-6 items-end"
          >
            <div>
              <label className="block text-[11px] font-semibold text-[#3B2314]/70 mb-1">
                Inventory Item
              </label>
              <select
                value={newPurchase.inventoryId}
                onChange={(e) => setNewPurchase({ ...newPurchase, inventoryId: e.target.value })}
                className="w-full rounded-lg border border-[#3B2314]/20 bg-white px-2.5 py-2 text-xs"
              >
                {data.inventory.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.ingredient} ({i.unit})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#3B2314]/70 mb-1">Supplier</label>
              <select
                value={newPurchase.supplierId}
                onChange={(e) => setNewPurchase({ ...newPurchase, supplierId: e.target.value })}
                className="w-full rounded-lg border border-[#3B2314]/20 bg-white px-2.5 py-2 text-xs"
              >
                {(data.suppliers || []).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#3B2314]/70 mb-1">Quantity</label>
              <input
                type="number"
                min={1}
                required
                value={newPurchase.quantity}
                onChange={(e) => setNewPurchase({ ...newPurchase, quantity: e.target.value })}
                className="w-full rounded-lg border border-[#3B2314]/20 px-3 py-2 font-mono text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#3B2314]/70 mb-1">
                Unit Cost (INR)
              </label>
              <input
                type="number"
                min={1}
                required
                value={newPurchase.unitCost}
                onChange={(e) => setNewPurchase({ ...newPurchase, unitCost: e.target.value })}
                className="w-full rounded-lg border border-[#3B2314]/20 px-3 py-2 font-mono text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#3B2314]/70 mb-1">
                Invoice Ref
              </label>
              <input
                type="text"
                value={newPurchase.invoiceRef}
                onChange={(e) => setNewPurchase({ ...newPurchase, invoiceRef: e.target.value })}
                placeholder="PO-2026-412"
                className="w-full rounded-lg border border-[#3B2314]/20 px-3 py-2 text-xs"
              />
            </div>
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#2E4F38] px-4 py-2 text-xs font-semibold text-[#FAF6F0] cursor-pointer"
            >
              <Package className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Record Restock</span>
            </button>
          </form>

          <div className="rounded-xl border border-[#3B2314]/12 bg-white overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#3B2314]/12 bg-[#FAF6F0] text-[#3B2314]/70">
                <tr>
                  <th className="p-3 font-semibold">Date</th>
                  <th className="p-3 font-semibold">Invoice Ref</th>
                  <th className="p-3 font-semibold">Ingredient</th>
                  <th className="p-3 font-semibold">Supplier</th>
                  <th className="p-3 font-semibold">Qty</th>
                  <th className="p-3 font-semibold">Total Cost</th>
                  <th className="p-3 font-semibold">Recorded By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#3B2314]/8">
                {(data.purchases || []).map((p) => (
                  <tr key={p.id}>
                    <td className="p-3 font-mono">{p.purchaseDate}</td>
                    <td className="p-3 font-mono font-semibold text-[#C87A3B]">{p.invoiceRef}</td>
                    <td className="p-3 font-semibold text-[#3B2314]">{p.ingredient}</td>
                    <td className="p-3">{p.supplierName}</td>
                    <td className="p-3 font-mono">
                      {p.quantity} {p.unit}
                    </td>
                    <td className="p-3 font-mono font-semibold">
                      ₹{p.totalCost.toLocaleString('en-IN')}
                    </td>
                    <td className="p-3 text-[#3B2314]/70">{p.recordedBy}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'suppliers' && (
        <div className="space-y-5">
          <form
            onSubmit={handleAddSupplier}
            className="grid gap-3 rounded-xl border border-[#3B2314]/12 bg-white p-5 sm:grid-cols-2 lg:grid-cols-6 items-end"
          >
            <div>
              <label className="block text-[11px] font-semibold text-[#3B2314]/70 mb-1">
                Supplier Name *
              </label>
              <input
                type="text"
                required
                value={newSupplier.name}
                onChange={(e) => setNewSupplier({ ...newSupplier, name: e.target.value })}
                className="w-full rounded-lg border border-[#3B2314]/20 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#3B2314]/70 mb-1">Contact</label>
              <input
                type="text"
                value={newSupplier.contactPerson}
                onChange={(e) => setNewSupplier({ ...newSupplier, contactPerson: e.target.value })}
                className="w-full rounded-lg border border-[#3B2314]/20 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#3B2314]/70 mb-1">Phone *</label>
              <input
                type="tel"
                required
                value={newSupplier.phone}
                onChange={(e) => setNewSupplier({ ...newSupplier, phone: e.target.value })}
                className="w-full rounded-lg border border-[#3B2314]/20 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#3B2314]/70 mb-1">Email</label>
              <input
                type="email"
                value={newSupplier.email}
                onChange={(e) => setNewSupplier({ ...newSupplier, email: e.target.value })}
                className="w-full rounded-lg border border-[#3B2314]/20 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#3B2314]/70 mb-1">Category</label>
              <input
                type="text"
                value={newSupplier.category}
                onChange={(e) => setNewSupplier({ ...newSupplier, category: e.target.value })}
                className="w-full rounded-lg border border-[#3B2314]/20 px-3 py-2 text-xs"
              />
            </div>
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#2E4F38] px-4 py-2 text-xs font-semibold text-[#FAF6F0] cursor-pointer"
            >
              <Truck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Add Supplier</span>
            </button>
          </form>

          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {(data.suppliers || []).map((sup) => (
              <div key={sup.id} className="rounded-xl border border-[#3B2314]/12 bg-white p-5 space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#C87A3B]">
                  {sup.category}
                </p>
                <h3 className="font-display text-lg font-bold text-[#3B2314]">{sup.name}</h3>
                <p className="text-xs text-[#3B2314]/75">
                  Contact: {sup.contactPerson} · {sup.phone}
                </p>
                <p className="text-xs text-[#3B2314]/60">
                  {sup.email} · Lead time {sup.leadTimeDays}d
                </p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function CrmStaffView({ data, currentUserRole, onRefresh }: ModuleProps) {
  const [subTab, setSubTab] = useState<'directory' | 'attendance' | 'access'>('directory');
  const [staffForm, setStaffForm] = useState({
    name: '',
    role: 'Barista Specialist',
    accessRole: 'Barista' as StaffRole,
    station: 'Espresso Bar',
    shift: 'Morning' as StaffRecord['shift'],
    phone: '',
    email: '',
  });
  const [credModalStaff, setCredModalStaff] = useState<StaffRecord | null>(null);
  const [credPassword, setCredPassword] = useState('');
  const [credRole, setCredRole] = useState<StaffRole>('Cashier');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    const res = await fetch('/api/staff', {
      method: 'POST',
      headers: crmAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(staffForm),
    });
    if (res.ok) {
      setStaffForm({
        name: '',
        role: 'Barista Specialist',
        accessRole: 'Barista',
        station: 'Espresso Bar',
        shift: 'Morning',
        phone: '',
        email: '',
      });
      setNotice('Employee added to CAFETINA staff roster.');
      await onRefresh();
    }
  };

  const handleClock = async (staffId: string, action: 'in' | 'out') => {
    const res = await fetch('/api/attendance/clock', {
      method: 'POST',
      headers: crmAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ staffId, action }),
    });
    if (res.ok) {
      setNotice(`Clocked ${action} successfully.`);
      await onRefresh();
    }
  };

  const handleIssueCredential = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!credModalStaff) return;
    setError(null);
    const res = await fetch('/api/auth/accounts', {
      method: 'POST',
      headers: crmAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        name: credModalStaff.name,
        email: credModalStaff.email,
        role: credRole,
        staffId: credModalStaff.id,
        password: credPassword,
      }),
    });
    const resData = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(resData.error || 'Could not assign staff login');
      return;
    }
    setCredModalStaff(null);
    setCredPassword('');
    setNotice(`Portal login configured for ${credModalStaff.name} (${credRole}).`);
    await onRefresh();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#3B2314]">
            Staff Management, Shifts &amp; Role Permissions
          </h1>
          <p className="mt-1 text-xs text-[#3B2314]/65">
            Manage Super Admin, Manager, Cashier, Barista, and Kitchen Staff rosters, attendance &amp; performance.
          </p>
        </div>

        <div className="flex gap-2">
          {(
            [
              ['directory', 'Team & Performance'],
              ['attendance', 'Attendance & Shifts'],
              ['access', 'Role Matrix'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setSubTab(key)}
              className={`rounded-lg px-3.5 py-2 text-xs font-semibold cursor-pointer ${
                subTab === key
                  ? 'bg-[#3B2314] text-[#FAF6F0]'
                  : 'border border-[#3B2314]/15 bg-white text-[#3B2314]/80'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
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

      {subTab === 'directory' && (
        <>
          <form
            onSubmit={handleAddStaff}
            className="grid gap-3 rounded-xl border border-[#3B2314]/12 bg-white p-5 sm:grid-cols-2 lg:grid-cols-6 items-end"
          >
            <div>
              <label className="block text-[11px] font-semibold text-[#3B2314]/70 mb-1">Name *</label>
              <input
                type="text"
                required
                value={staffForm.name}
                onChange={(e) => setStaffForm({ ...staffForm, name: e.target.value })}
                placeholder="Riya Kulkarni"
                className="w-full rounded-lg border border-[#3B2314]/20 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#3B2314]/70 mb-1">Job Title *</label>
              <input
                type="text"
                required
                value={staffForm.role}
                onChange={(e) => setStaffForm({ ...staffForm, role: e.target.value })}
                className="w-full rounded-lg border border-[#3B2314]/20 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#3B2314]/70 mb-1">Access Role</label>
              <select
                value={staffForm.accessRole}
                onChange={(e) => setStaffForm({ ...staffForm, accessRole: e.target.value as StaffRole })}
                className="w-full rounded-lg border border-[#3B2314]/20 bg-white px-2.5 py-2 text-xs"
              >
                {STAFF_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#3B2314]/70 mb-1">Work Email</label>
              <input
                type="email"
                value={staffForm.email}
                onChange={(e) => setStaffForm({ ...staffForm, email: e.target.value })}
                placeholder="riya@cafetina.in"
                className="w-full rounded-lg border border-[#3B2314]/20 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#3B2314]/70 mb-1">Shift</label>
              <select
                value={staffForm.shift}
                onChange={(e) => setStaffForm({ ...staffForm, shift: e.target.value as StaffRecord['shift'] })}
                className="w-full rounded-lg border border-[#3B2314]/20 bg-white px-2.5 py-2 text-xs"
              >
                <option value="Morning">Morning</option>
                <option value="Evening">Evening</option>
                <option value="Full Day">Full Day</option>
              </select>
            </div>
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#2E4F38] px-4 py-2 text-xs font-semibold text-[#FAF6F0] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Add Employee</span>
            </button>
          </form>

          <div className="rounded-xl border border-[#3B2314]/12 bg-white overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#3B2314]/12 bg-[#FAF6F0] text-[#3B2314]/70">
                <tr>
                  <th className="p-3 font-semibold">Employee</th>
                  <th className="p-3 font-semibold">Access Role</th>
                  <th className="p-3 font-semibold">Station &amp; Shift</th>
                  <th className="p-3 font-semibold">Duty Status</th>
                  <th className="p-3 font-semibold">Performance</th>
                  <th className="p-3 text-right font-semibold">Portal Login</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#3B2314]/8">
                {data.staff.map((stf) => (
                  <tr key={stf.id}>
                    <td className="p-3">
                      <p className="font-semibold text-[#3B2314]">{stf.name}</p>
                      <p className="text-[11px] text-[#3B2314]/60">
                        {stf.role} · {stf.email}
                      </p>
                    </td>
                    <td className="p-3 font-mono font-semibold text-[#C87A3B]">
                      {stf.accessRole || 'Cashier'}
                    </td>
                    <td className="p-3">
                      {stf.station} · {stf.shift}
                    </td>
                    <td className="p-3">
                      <span
                        className={`font-semibold ${
                          stf.status === 'On Duty' ? 'text-[#2E4F38]' : 'text-[#3B2314]/60'
                        }`}
                      >
                        {stf.status}
                      </span>
                    </td>
                    <td className="p-3 font-mono tabular-nums">
                      {stf.ordersHandled || 0} orders · ₹
                      {(stf.salesProcessed || 0).toLocaleString('en-IN')}
                    </td>
                    <td className="p-3 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setCredModalStaff(stf);
                          setCredRole(stf.accessRole || 'Cashier');
                          setCredPassword('');
                        }}
                        className="inline-flex items-center gap-1 rounded border border-[#3B2314]/20 px-2.5 py-1 text-[11px] font-semibold hover:bg-[#EFE7D8] cursor-pointer"
                      >
                        <KeyRound className="h-3 w-3" aria-hidden="true" />
                        <span>Set Password</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {subTab === 'attendance' && (
        <div className="space-y-4">
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
            {data.staff.map((s) => (
              <div key={s.id} className="rounded-xl border border-[#3B2314]/12 bg-white p-4 space-y-3">
                <div>
                  <p className="font-semibold text-sm text-[#3B2314]">{s.name}</p>
                  <p className="text-xs text-[#3B2314]/60">
                    {s.accessRole} · {s.shift}
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => handleClock(s.id, 'in')}
                    className="flex-1 rounded-lg bg-[#2E4F38] py-1.5 text-xs font-semibold text-[#FAF6F0] cursor-pointer"
                  >
                    Clock In
                  </button>
                  <button
                    type="button"
                    onClick={() => handleClock(s.id, 'out')}
                    className="flex-1 rounded-lg border border-[#3B2314]/20 py-1.5 text-xs font-semibold text-[#3B2314] cursor-pointer"
                  >
                    Clock Out
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="rounded-xl border border-[#3B2314]/12 bg-white overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#3B2314]/12 bg-[#FAF6F0] text-[#3B2314]/70">
                <tr>
                  <th className="p-3 font-semibold">Date</th>
                  <th className="p-3 font-semibold">Staff Member</th>
                  <th className="p-3 font-semibold">Role</th>
                  <th className="p-3 font-semibold">Shift</th>
                  <th className="p-3 font-semibold">Check In</th>
                  <th className="p-3 font-semibold">Check Out</th>
                  <th className="p-3 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#3B2314]/8">
                {(data.attendance || []).map((att) => (
                  <tr key={att.id}>
                    <td className="p-3 font-mono">{att.date}</td>
                    <td className="p-3 font-semibold">{att.staffName}</td>
                    <td className="p-3">{att.accessRole}</td>
                    <td className="p-3">{att.shift}</td>
                    <td className="p-3 font-mono text-[#2E4F38]">{att.checkIn}</td>
                    <td className="p-3 font-mono">{att.checkOut || 'Active'}</td>
                    <td className="p-3 font-semibold text-[#2E4F38]">{att.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'access' && (
        <div className="rounded-xl border border-[#3B2314]/12 bg-white p-6 space-y-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#3B2314]">
            <Shield className="h-4 w-4 text-[#C87A3B]" aria-hidden="true" />
            <span>Active Session Role: {currentUserRole}</span>
          </div>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {STAFF_ROLES.map((r) => (
              <div key={r} className="rounded-lg border border-[#3B2314]/12 bg-[#FAF6F0]/60 p-4">
                <h3 className="font-display text-base font-bold text-[#3B2314]">{r}</h3>
                <p className="mt-2 text-xs text-[#3B2314]/75 leading-relaxed">
                  Modules: {ROLE_ALLOWED_MODULES[r].join(', ')}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {credModalStaff && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#141311]/70 p-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#3B2314]/15 bg-white p-6 shadow-2xl">
            <h3 className="font-display text-xl font-bold text-[#3B2314]">
              Configure Login · {credModalStaff.name}
            </h3>
            <p className="mt-1 text-xs text-[#3B2314]/65">
              Login Email: <span className="font-mono">{credModalStaff.email}</span>
            </p>
            <form onSubmit={handleIssueCredential} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-[#3B2314] mb-1">Role</label>
                <select
                  value={credRole}
                  onChange={(e) => setCredRole(e.target.value as StaffRole)}
                  className="w-full rounded-lg border border-[#3B2314]/20 bg-white px-3 py-2 text-xs"
                >
                  {STAFF_ROLES.filter((r) => currentUserRole === 'Super Admin' || r !== 'Super Admin').map(
                    (r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    )
                  )}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#3B2314] mb-1">
                  New Password (min 6 characters)
                </label>
                <input
                  type="password"
                  minLength={6}
                  required
                  value={credPassword}
                  onChange={(e) => setCredPassword(e.target.value)}
                  className="w-full rounded-lg border border-[#3B2314]/20 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCredModalStaff(null)}
                  className="rounded-lg border border-[#3B2314]/20 px-4 py-2 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-[#2E4F38] px-4 py-2 text-xs font-semibold text-[#FAF6F0] cursor-pointer"
                >
                  Save Credentials
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export function CrmMarketingView({ data, onRefresh }: ModuleProps) {
  const [couponForm, setCouponForm] = useState({
    code: '',
    title: '',
    discountType: 'Percent' as CouponRecord['discountType'],
    discountValue: '15',
    minOrderAmount: '500',
    campaignTag: 'Festival' as CouponRecord['campaignTag'],
  });
  const [campaignForm, setCampaignForm] = useState({
    title: '',
    channel: 'WhatsApp' as MarketingCampaignRecord['channel'],
    audience: 'VIP' as MarketingCampaignRecord['audience'],
    couponCode: 'VIPBREW20',
    messageTemplate:
      'Hello from CAFETINA! Enjoy warm kulhad chai & chef specials with code VIPBREW20 on your next visit.',
  });
  const [notice, setNotice] = useState<string | null>(null);

  const segmentCounts = useMemo(() => {
    const counts = { All: data.customers.length, New: 0, Regular: 0, VIP: 0, BirthdayMonth: 0 };
    const month = new Date().toISOString().slice(5, 7);
    for (const c of data.customers) {
      const cat = c.customerCategory || 'Regular';
      if (cat === 'New') counts.New += 1;
      else if (cat === 'VIP') counts.VIP += 1;
      else counts.Regular += 1;
      if (c.birthday?.slice(5, 7) === month) counts.BirthdayMonth += 1;
    }
    return counts;
  }, [data.customers]);

  const handleAddCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/coupons', {
      method: 'POST',
      headers: crmAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        ...couponForm,
        discountValue: Number(couponForm.discountValue),
        minOrderAmount: Number(couponForm.minOrderAmount),
      }),
    });
    if (res.ok) {
      setCouponForm({ ...couponForm, code: '', title: '' });
      setNotice('Discount coupon created & active in POS and Website checkout.');
      await onRefresh();
    }
  };

  const handleToggleCoupon = async (id: string, active: boolean) => {
    await fetch(`/api/coupons/${id}`, {
      method: 'PATCH',
      headers: crmAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ active: !active }),
    });
    await onRefresh();
  };

  const handleCreateCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/marketing/campaigns', {
      method: 'POST',
      headers: crmAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(campaignForm),
    });
    if (res.ok) {
      setCampaignForm({ ...campaignForm, title: '' });
      setNotice('Campaign draft created.');
      await onRefresh();
    }
  };

  const handleSendCampaign = async (id: string) => {
    const res = await fetch(`/api/marketing/campaigns/${id}/send`, {
      method: 'POST',
      headers: crmAuthHeaders(),
    });
    if (res.ok) {
      setNotice('Promotional campaign dispatched to segmented audience.');
      await onRefresh();
    }
  };

  const buildWhatsappHref = (phone: string, text: string) => {
    const digits = phone.replace(/[^\d]/g, '');
    const normalized = digits.length === 10 ? `91${digits}` : digits;
    return `https://wa.me/${normalized}?text=${encodeURIComponent(text)}`;
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#3B2314]">
          Marketing, WhatsApp Offers &amp; Discount Coupons
        </h1>
        <p className="mt-1 text-xs text-[#3B2314]/65">
          Segment New/Regular/VIP guests, launch birthday &amp; festival campaigns, and share via WhatsApp.
        </p>
      </div>

      {notice && (
        <div className="rounded-lg bg-[#2E4F38]/10 px-4 py-2 text-xs font-semibold text-[#2E4F38]">
          {notice}
        </div>
      )}

      {/* Audience Segments */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {(
          [
            ['All Guests', segmentCounts.All],
            ['New Guests', segmentCounts.New],
            ['Regular Guests', segmentCounts.Regular],
            ['VIP Patrons', segmentCounts.VIP],
            ['Birthday Month', segmentCounts.BirthdayMonth],
          ] as const
        ).map(([label, count]) => (
          <div key={label} className="rounded-xl border border-[#3B2314]/12 bg-white p-4">
            <p className="text-[11px] font-semibold text-[#3B2314]/60">{label}</p>
            <p className="mt-1 font-mono text-2xl font-bold text-[#3B2314] tabular-nums">{count}</p>
          </div>
        ))}
      </div>

      {/* Discount Coupons */}
      <div className="rounded-xl border border-[#3B2314]/12 bg-white p-5 space-y-4">
        <h2 className="font-display text-lg font-bold text-[#3B2314] flex items-center gap-2">
          <Tag className="h-4 w-4 text-[#C87A3B]" aria-hidden="true" />
          <span>Discount Coupons</span>
        </h2>

        <form onSubmit={handleAddCoupon} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6 items-end">
          <input
            type="text"
            required
            value={couponForm.code}
            onChange={(e) => setCouponForm({ ...couponForm, code: e.target.value.toUpperCase() })}
            placeholder="Code (DIWALI20)"
            className="rounded-lg border border-[#3B2314]/20 px-3 py-2 font-mono text-xs uppercase"
          />
          <input
            type="text"
            required
            value={couponForm.title}
            onChange={(e) => setCouponForm({ ...couponForm, title: e.target.value })}
            placeholder="Offer Title"
            className="rounded-lg border border-[#3B2314]/20 px-3 py-2 text-xs"
          />
          <select
            value={couponForm.discountType}
            onChange={(e) =>
              setCouponForm({
                ...couponForm,
                discountType: e.target.value as CouponRecord['discountType'],
              })
            }
            className="rounded-lg border border-[#3B2314]/20 bg-white px-3 py-2 text-xs"
          >
            <option value="Percent">Percent (%)</option>
            <option value="Flat">Flat (INR)</option>
          </select>
          <input
            type="number"
            min={1}
            required
            value={couponForm.discountValue}
            onChange={(e) => setCouponForm({ ...couponForm, discountValue: e.target.value })}
            placeholder="Value"
            className="rounded-lg border border-[#3B2314]/20 px-3 py-2 font-mono text-xs"
          />
          <input
            type="number"
            min={0}
            value={couponForm.minOrderAmount}
            onChange={(e) => setCouponForm({ ...couponForm, minOrderAmount: e.target.value })}
            placeholder="Min Spend"
            className="rounded-lg border border-[#3B2314]/20 px-3 py-2 font-mono text-xs"
          />
          <button
            type="submit"
            className="rounded-lg bg-[#2E4F38] px-4 py-2 text-xs font-semibold text-[#FAF6F0] cursor-pointer"
          >
            Create Coupon
          </button>
        </form>

        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
          {(data.coupons || []).map((c) => (
            <div key={c.id} className="rounded-lg border border-[#3B2314]/12 bg-[#FAF6F0]/70 p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-mono text-sm font-bold text-[#3B2314]">{c.code}</span>
                <button
                  type="button"
                  onClick={() => handleToggleCoupon(c.id, c.active)}
                  className={`rounded px-2 py-0.5 text-[11px] font-semibold cursor-pointer ${
                    c.active ? 'bg-[#2E4F38]/15 text-[#2E4F38]' : 'bg-[#3B2314]/10 text-[#3B2314]/60'
                  }`}
                >
                  {c.active ? 'Active' : 'Paused'}
                </button>
              </div>
              <p className="text-xs font-medium text-[#3B2314]/80">{c.title}</p>
              <p className="font-mono text-[11px] text-[#3B2314]/60">
                {c.discountType === 'Percent' ? `${c.discountValue}% off` : `₹${c.discountValue} off`} ·
                Min ₹{c.minOrderAmount} · Used {c.usageCount}x
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Campaigns & Direct WhatsApp Outreach */}
      <div className="grid gap-6 lg:grid-cols-12">
        <form
          onSubmit={handleCreateCampaign}
          className="rounded-xl border border-[#3B2314]/12 bg-white p-5 space-y-3 lg:col-span-5"
        >
          <h2 className="font-display text-lg font-bold text-[#3B2314] flex items-center gap-2">
            <Megaphone className="h-4 w-4 text-[#2E4F38]" aria-hidden="true" />
            <span>Launch Campaign</span>
          </h2>
          <input
            type="text"
            required
            value={campaignForm.title}
            onChange={(e) => setCampaignForm({ ...campaignForm, title: e.target.value })}
            placeholder="Campaign Name (e.g. Weekend Cold Brew)"
            className="w-full rounded-lg border border-[#3B2314]/20 px-3 py-2 text-xs"
          />
          <div className="grid grid-cols-2 gap-2">
            <select
              value={campaignForm.channel}
              onChange={(e) =>
                setCampaignForm({
                  ...campaignForm,
                  channel: e.target.value as MarketingCampaignRecord['channel'],
                })
              }
              className="rounded-lg border border-[#3B2314]/20 bg-white px-2.5 py-2 text-xs"
            >
              <option value="WhatsApp">WhatsApp</option>
              <option value="Birthday">Birthday Campaign</option>
              <option value="Festival Offer">Festival Offer</option>
              <option value="Retention">Customer Retention</option>
              <option value="Promotional Notification">Promotional Notification</option>
            </select>
            <select
              value={campaignForm.audience}
              onChange={(e) =>
                setCampaignForm({
                  ...campaignForm,
                  audience: e.target.value as MarketingCampaignRecord['audience'],
                })
              }
              className="rounded-lg border border-[#3B2314]/20 bg-white px-2.5 py-2 text-xs"
            >
              <option value="All">All Customers</option>
              <option value="New">New</option>
              <option value="Regular">Regular</option>
              <option value="VIP">VIP</option>
              <option value="Birthday Month">Birthday Month</option>
            </select>
          </div>
          <textarea
            rows={3}
            required
            value={campaignForm.messageTemplate}
            onChange={(e) => setCampaignForm({ ...campaignForm, messageTemplate: e.target.value })}
            className="w-full rounded-lg border border-[#3B2314]/20 px-3 py-2 text-xs"
          />
          <button
            type="submit"
            className="w-full rounded-lg bg-[#3B2314] py-2.5 text-xs font-semibold text-[#FAF6F0] cursor-pointer"
          >
            Save Campaign
          </button>
        </form>

        <div className="rounded-xl border border-[#3B2314]/12 bg-white p-5 space-y-4 lg:col-span-7">
          <h2 className="font-display text-lg font-bold text-[#3B2314]">
            Active Campaigns &amp; WhatsApp Direct Links
          </h2>
          <div className="space-y-3">
            {(data.marketingCampaigns || []).map((cmp) => (
              <div
                key={cmp.id}
                className="rounded-lg border border-[#3B2314]/12 bg-[#FAF6F0]/60 p-4 space-y-2 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold text-sm text-[#3B2314]">{cmp.title}</p>
                    <p className="text-[11px] text-[#3B2314]/60">
                      {cmp.channel} · Audience: {cmp.audience} · Sent {cmp.sentCount}x
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleSendCampaign(cmp.id)}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#2E4F38] px-3 py-1.5 font-semibold text-[#FAF6F0] cursor-pointer"
                  >
                    <Send className="h-3 w-3" aria-hidden="true" />
                    <span>{cmp.status === 'Sent' ? 'Re-Send' : 'Dispatch'}</span>
                  </button>
                </div>
                <p className="text-[#3B2314]/80">{cmp.messageTemplate}</p>
                <div className="flex flex-wrap gap-2 pt-1">
                  {data.customers.slice(0, 3).map((cust) => (
                    <a
                      key={cust.id}
                      href={buildWhatsappHref(cust.phone, cmp.messageTemplate)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded border border-[#2E4F38]/30 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#2E4F38] hover:bg-[#2E4F38]/10"
                    >
                      <MessageCircle className="h-3 w-3" aria-hidden="true" />
                      <span>WhatsApp {cust.name.split(' ')[0]}</span>
                    </a>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
