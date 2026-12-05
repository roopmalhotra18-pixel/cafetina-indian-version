import { useMemo, useState } from 'react';
import {
  Award,
  Cake,
  Gift,
  Plus,
  Search,
  Star,
  Users,
} from 'lucide-react';
import { crmAuthHeaders } from '../../lib/crmAuth.ts';
import type {
  CrmDatabase,
  CustomerCategory,
  CustomerRecord,
  DashboardAnalytics,
  ReservationRecord,
  RewardHistoryRecord,
} from '../../types/cafetina.ts';

interface ModuleProps {
  data: CrmDatabase & { analytics: DashboardAnalytics };
  onRefresh: () => Promise<void> | void;
}

export function CrmCustomersView({ data, onRefresh }: ModuleProps) {
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<'All' | CustomerCategory>('All');
  const [selectedCustomer, setSelectedCustomer] = useState<CustomerRecord | null>(null);
  const [form, setForm] = useState({
    name: '',
    phone: '',
    email: '',
    birthday: '',
    customerCategory: 'New' as CustomerCategory,
    favoriteDish: 'Masala Chai',
  });
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.customers.filter((c) => {
      const cat = c.customerCategory || 'Regular';
      if (catFilter !== 'All' && cat !== catFilter) return false;
      if (
        q &&
        !c.name.toLowerCase().includes(q) &&
        !c.phone.toLowerCase().includes(q) &&
        !c.email.toLowerCase().includes(q) &&
        !c.favoriteDish.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [data.customers, catFilter, search]);

  const handleAddCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !form.phone.trim()) return;
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch('/api/customers', {
        method: 'POST',
        headers: crmAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(form),
      });
      if (res.ok) {
        setForm({
          name: '',
          phone: '',
          email: '',
          birthday: '',
          customerCategory: 'New',
          favoriteDish: 'Masala Chai',
        });
        setNotice('Customer saved to CAFETINA CRM.');
        await onRefresh();
      }
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateCategory = async (custId: string, customerCategory: CustomerCategory) => {
    const res = await fetch(`/api/customers/${custId}`, {
      method: 'PATCH',
      headers: crmAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ customerCategory }),
    });
    if (res.ok) await onRefresh();
  };

  const customerOrders = useMemo(() => {
    if (!selectedCustomer) return [];
    const cleanPhone = selectedCustomer.phone.replace(/\s+/g, '');
    return data.orders.filter(
      (o) =>
        o.customerId === selectedCustomer.id ||
        o.customerPhone.replace(/\s+/g, '') === cleanPhone
    );
  }, [selectedCustomer, data.orders]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#3B2314]">
            Customer CRM Database
          </h1>
          <p className="mt-1 text-xs text-[#3B2314]/65">
            Track guest visits, spend, birthdays, favorite dishes, loyalty points, and VIP tiers.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#3B2314]/45"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, phone, dish..."
              className="rounded-lg border border-[#3B2314]/20 bg-white pl-8 pr-3 py-1.5 text-xs w-56"
            />
          </div>
          {(['All', 'New', 'Regular', 'VIP'] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCatFilter(cat)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                catFilter === cat
                  ? 'bg-[#3B2314] text-[#FAF6F0]'
                  : 'border border-[#3B2314]/15 bg-white text-[#3B2314]/75'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {notice && (
        <div className="rounded-lg bg-[#2E4F38]/10 px-4 py-2 text-xs font-semibold text-[#2E4F38]">
          {notice}
        </div>
      )}

      <form
        onSubmit={handleAddCustomer}
        className="grid gap-3 rounded-xl border border-[#3B2314]/12 bg-white p-5 sm:grid-cols-2 lg:grid-cols-6 items-end"
      >
        <div>
          <label className="block text-[11px] font-semibold text-[#3B2314]/70 mb-1">Full Name *</label>
          <input
            type="text"
            required
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="Aarti Deshpande"
            className="w-full rounded-lg border border-[#3B2314]/20 px-3 py-2 text-xs"
          />
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-[#3B2314]/70 mb-1">Mobile *</label>
          <input
            type="tel"
            required
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
            placeholder="+91 98201 55120"
            className="w-full rounded-lg border border-[#3B2314]/20 px-3 py-2 text-xs"
          />
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-[#3B2314]/70 mb-1">Email</label>
          <input
            type="email"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            placeholder="aarti@example.in"
            className="w-full rounded-lg border border-[#3B2314]/20 px-3 py-2 text-xs"
          />
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-[#3B2314]/70 mb-1">Birthday</label>
          <input
            type="date"
            value={form.birthday}
            onChange={(e) => setForm({ ...form, birthday: e.target.value })}
            className="w-full rounded-lg border border-[#3B2314]/20 px-3 py-2 text-xs"
          />
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-[#3B2314]/70 mb-1">Favorite Dish</label>
          <input
            type="text"
            value={form.favoriteDish}
            onChange={(e) => setForm({ ...form, favoriteDish: e.target.value })}
            className="w-full rounded-lg border border-[#3B2314]/20 px-3 py-2 text-xs"
          />
        </div>
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#2E4F38] px-4 py-2 text-xs font-semibold text-[#FAF6F0] hover:bg-[#233d2b] cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Add Guest</span>
        </button>
      </form>

      <div className="grid gap-6 lg:grid-cols-12 items-start">
        <div className="rounded-xl border border-[#3B2314]/12 bg-white overflow-x-auto lg:col-span-8">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#3B2314]/12 bg-[#FAF6F0] text-[#3B2314]/70">
              <tr>
                <th className="p-3 font-semibold">Guest</th>
                <th className="p-3 font-semibold">Category</th>
                <th className="p-3 font-semibold">Birthday</th>
                <th className="p-3 font-semibold">Visits</th>
                <th className="p-3 font-semibold">Total Spend</th>
                <th className="p-3 font-semibold">Points</th>
                <th className="p-3 font-semibold">Favorite</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#3B2314]/8">
              {filtered.map((cust) => (
                <tr
                  key={cust.id}
                  onClick={() => setSelectedCustomer(cust)}
                  className={`cursor-pointer hover:bg-[#FAF6F0] ${
                    selectedCustomer?.id === cust.id ? 'bg-[#EFE7D8]/70' : ''
                  }`}
                >
                  <td className="p-3">
                    <p className="font-semibold text-[#3B2314]">{cust.name}</p>
                    <p className="font-mono text-[11px] text-[#3B2314]/55">{cust.phone}</p>
                  </td>
                  <td className="p-3" onClick={(e) => e.stopPropagation()}>
                    <select
                      value={cust.customerCategory || 'Regular'}
                      onChange={(e) =>
                        handleUpdateCategory(cust.id, e.target.value as CustomerCategory)
                      }
                      className="rounded border border-[#3B2314]/20 bg-white px-2 py-1 text-[11px] font-semibold"
                    >
                      <option value="New">New</option>
                      <option value="Regular">Regular</option>
                      <option value="VIP">VIP</option>
                    </select>
                  </td>
                  <td className="p-3 font-mono text-[11px] text-[#3B2314]/70">
                    {cust.birthday || '—'}
                  </td>
                  <td className="p-3 font-mono tabular-nums">{cust.visits}</td>
                  <td className="p-3 font-mono font-semibold tabular-nums">
                    ₹{cust.totalSpent.toLocaleString('en-IN')}
                  </td>
                  <td className="p-3 font-mono font-bold text-[#2E4F38] tabular-nums">
                    {cust.loyaltyPoints || 0}
                  </td>
                  <td className="p-3 text-[#3B2314]/75">{cust.favoriteDish}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Selected Customer Visit & Feedback Profile */}
        <div className="rounded-xl border border-[#3B2314]/12 bg-white p-5 lg:col-span-4 space-y-4">
          {selectedCustomer ? (
            <>
              <div className="flex items-start justify-between">
                <div>
                  <h2 className="font-display text-lg font-bold text-[#3B2314]">
                    {selectedCustomer.name}
                  </h2>
                  <p className="text-xs text-[#3B2314]/65">{selectedCustomer.email}</p>
                </div>
                <span className="font-mono text-xs font-bold text-[#C87A3B]">
                  {selectedCustomer.customerCategory || 'Regular'}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 rounded-lg bg-[#FAF6F0] p-3 text-center text-xs">
                <div>
                  <p className="text-[10px] text-[#3B2314]/60">Visits</p>
                  <p className="font-mono font-bold text-[#3B2314]">{selectedCustomer.visits}</p>
                </div>
                <div>
                  <p className="text-[10px] text-[#3B2314]/60">Lifetime</p>
                  <p className="font-mono font-bold text-[#3B2314]">
                    ₹{selectedCustomer.totalSpent.toLocaleString('en-IN')}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] text-[#3B2314]/60">Points</p>
                  <p className="font-mono font-bold text-[#2E4F38]">
                    {selectedCustomer.loyaltyPoints || 0}
                  </p>
                </div>
              </div>

              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#3B2314]/60 mb-2">
                  Order History ({customerOrders.length})
                </h3>
                {customerOrders.length === 0 ? (
                  <p className="text-xs text-[#3B2314]/55">No individual orders linked yet.</p>
                ) : (
                  <div className="space-y-2 max-h-60 overflow-y-auto">
                    {customerOrders.map((o) => (
                      <div
                        key={o.id}
                        className="flex justify-between rounded border border-[#3B2314]/10 p-2.5 text-xs"
                      >
                        <div>
                          <p className="font-mono font-semibold text-[#3B2314]">{o.orderNumber}</p>
                          <p className="text-[11px] text-[#3B2314]/60">
                            {new Date(o.createdAt).toLocaleDateString('en-IN')} · {o.items.length} items
                          </p>
                        </div>
                        <span className="font-mono font-semibold">₹{o.total}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="py-12 text-center text-xs text-[#3B2314]/55">
              <Users className="mx-auto h-7 w-7 text-[#C87A3B] mb-2" aria-hidden="true" />
              Select any customer row to inspect visit history and loyalty profile.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function CrmLoyaltyView({ data, onRefresh }: ModuleProps) {
  const [customerId, setCustomerId] = useState(data.customers[0]?.id || '');
  const [type, setType] = useState<RewardHistoryRecord['type']>('Birthday');
  const [points, setPoints] = useState('250');
  const [description, setDescription] = useState('Birthday Month Bonus Points');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleRewardSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setError(null);
    const res = await fetch('/api/loyalty/award', {
      method: 'POST',
      headers: crmAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        customerId,
        type,
        points: Number(points),
        description,
      }),
    });
    const resData = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(resData.error || 'Failed to update points');
      return;
    }
    setNotice('Loyalty transaction posted.');
    await onRefresh();
  };

  const upcomingBirthdays = useMemo(() => {
    const currentMonth = new Date().toISOString().slice(5, 7);
    return data.customers.filter((c) => c.birthday && c.birthday.slice(5, 7) === currentMonth);
  }, [data.customers]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#3B2314]">
          Loyalty &amp; Rewards Program
        </h1>
        <p className="mt-1 text-xs text-[#3B2314]/65">
          Earn {data.settings?.pointsPer100Inr || 10} pts per ₹100 · Redeem 1 pt = ₹
          {data.settings?.pointValueInr || 1} · Issue birthday, referral, and VIP tier rewards.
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

      <div className="grid gap-6 lg:grid-cols-12">
        <form
          onSubmit={handleRewardSubmit}
          className="rounded-xl border border-[#3B2314]/12 bg-white p-5 space-y-4 lg:col-span-5"
        >
          <h2 className="font-display text-lg font-bold text-[#3B2314] flex items-center gap-2">
            <Gift className="h-4 w-4 text-[#C87A3B]" aria-hidden="true" />
            <span>Issue or Redeem Loyalty Points</span>
          </h2>

          <div>
            <label className="block text-xs font-semibold text-[#3B2314] mb-1">Guest</label>
            <select
              value={customerId}
              onChange={(e) => setCustomerId(e.target.value)}
              className="w-full rounded-lg border border-[#3B2314]/20 bg-white px-3 py-2 text-xs"
            >
              {data.customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.loyaltyPoints || 0} pts · {c.customerCategory || 'Regular'})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#3B2314] mb-1">Reward Type</label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value as RewardHistoryRecord['type'])}
                className="w-full rounded-lg border border-[#3B2314]/20 bg-white px-3 py-2 text-xs"
              >
                <option value="Birthday">Birthday Reward</option>
                <option value="Referral">Referral Reward</option>
                <option value="VIP Bonus">VIP Customer Benefit</option>
                <option value="Earn">Manual Points Credit</option>
                <option value="Redeem">Redeem Points</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#3B2314] mb-1">Points</label>
              <input
                type="number"
                min={1}
                required
                value={points}
                onChange={(e) => setPoints(e.target.value)}
                className="w-full rounded-lg border border-[#3B2314]/20 px-3 py-2 font-mono text-xs"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#3B2314] mb-1">Reason / Note</label>
            <input
              type="text"
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-lg border border-[#3B2314]/20 px-3 py-2 text-xs"
            />
          </div>

          <button
            type="submit"
            className="w-full rounded-lg bg-[#2E4F38] py-2.5 text-xs font-semibold text-[#FAF6F0] hover:bg-[#233d2b] cursor-pointer"
          >
            Post Reward Transaction
          </button>

          {upcomingBirthdays.length > 0 && (
            <div className="border-t border-[#3B2314]/10 pt-3">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-[#C87A3B] mb-2">
                <Cake className="h-3.5 w-3.5" aria-hidden="true" />
                <span>This Month&apos;s Guest Birthdays</span>
              </p>
              <div className="space-y-1.5">
                {upcomingBirthdays.map((b) => (
                  <div key={b.id} className="flex justify-between text-xs">
                    <span>{b.name}</span>
                    <span className="font-mono text-[#3B2314]/65">{b.birthday}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </form>

        <div className="rounded-xl border border-[#3B2314]/12 bg-white p-5 lg:col-span-7">
          <h2 className="font-display text-lg font-bold text-[#3B2314] mb-3 flex items-center gap-2">
            <Award className="h-4 w-4 text-[#2E4F38]" aria-hidden="true" />
            <span>Reward History Ledger</span>
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#3B2314]/12 text-[#3B2314]/60">
                <tr>
                  <th className="py-2 pr-3 font-semibold">Date</th>
                  <th className="py-2 pr-3 font-semibold">Guest</th>
                  <th className="py-2 pr-3 font-semibold">Type</th>
                  <th className="py-2 pr-3 font-semibold">Description</th>
                  <th className="py-2 text-right font-semibold">Points</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#3B2314]/8">
                {(data.rewardHistory || []).map((rew) => (
                  <tr key={rew.id}>
                    <td className="py-2.5 pr-3 font-mono text-[11px] text-[#3B2314]/65">
                      {rew.createdAt}
                    </td>
                    <td className="py-2.5 pr-3 font-semibold text-[#3B2314]">{rew.customerName}</td>
                    <td className="py-2.5 pr-3 text-[#C87A3B] font-semibold">{rew.type}</td>
                    <td className="py-2.5 pr-3 text-[#3B2314]/75">{rew.description}</td>
                    <td
                      className={`py-2.5 text-right font-mono font-bold tabular-nums ${
                        rew.points >= 0 ? 'text-[#2E4F38]' : 'text-[#C63D2F]'
                      }`}
                    >
                      {rew.points >= 0 ? `+${rew.points}` : rew.points}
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

export function CrmReservationsEnquiriesView({ data, onRefresh }: ModuleProps) {
  const [subTab, setSubTab] = useState<'reservations' | 'enquiries' | 'feedback'>('reservations');

  const handleUpdateResStatus = async (id: string, status: ReservationRecord['status']) => {
    await fetch(`/api/reservations/${id}`, {
      method: 'PATCH',
      headers: crmAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ status }),
    });
    await onRefresh();
  };

  const handleUpdateEnqStatus = async (id: string, status: 'New' | 'In Review' | 'Resolved') => {
    await fetch(`/api/enquiries/${id}`, {
      method: 'PATCH',
      headers: crmAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ status }),
    });
    await onRefresh();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#3B2314]">
            Reservations, Enquiries &amp; Guest Feedback
          </h1>
          <p className="mt-1 text-xs text-[#3B2314]/65">
            Synced live with website bookings and Google Sheets.
          </p>
        </div>

        <div className="flex gap-2">
          {(
            [
              ['reservations', `Reservations (${data.reservations.length})`],
              ['enquiries', `Enquiries (${data.enquiries.length})`],
              ['feedback', `Feedback (${data.feedback.length})`],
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

      {subTab === 'reservations' && (
        <div className="rounded-xl border border-[#3B2314]/12 bg-white overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#3B2314]/12 bg-[#FAF6F0] text-[#3B2314]/70">
              <tr>
                <th className="p-3 font-semibold">Ref</th>
                <th className="p-3 font-semibold">Guest</th>
                <th className="p-3 font-semibold">Date &amp; Time</th>
                <th className="p-3 font-semibold">Party</th>
                <th className="p-3 font-semibold">Seating</th>
                <th className="p-3 font-semibold">Notes</th>
                <th className="p-3 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#3B2314]/8">
              {data.reservations.map((r) => (
                <tr key={r.id}>
                  <td className="p-3 font-mono font-semibold text-[#C87A3B]">{r.bookingRef}</td>
                  <td className="p-3">
                    <p className="font-semibold text-[#3B2314]">{r.guestName}</p>
                    <p className="font-mono text-[11px] text-[#3B2314]/55">{r.phone}</p>
                  </td>
                  <td className="p-3 font-mono">
                    {r.date} · {r.timeSlot}
                  </td>
                  <td className="p-3 font-mono">{r.partySize}</td>
                  <td className="p-3">{r.seatingPreference}</td>
                  <td className="p-3 text-[#3B2314]/70 max-w-xs">{r.specialRequests || '—'}</td>
                  <td className="p-3">
                    <select
                      value={r.status}
                      onChange={(e) =>
                        handleUpdateResStatus(r.id, e.target.value as ReservationRecord['status'])
                      }
                      className="rounded border border-[#3B2314]/20 bg-white px-2 py-1 text-xs font-semibold"
                    >
                      <option value="Confirmed">Confirmed</option>
                      <option value="Seated">Seated</option>
                      <option value="Completed">Completed</option>
                      <option value="Cancelled">Cancelled</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {subTab === 'enquiries' && (
        <div className="rounded-xl border border-[#3B2314]/12 bg-white overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#3B2314]/12 bg-[#FAF6F0] text-[#3B2314]/70">
              <tr>
                <th className="p-3 font-semibold">Guest</th>
                <th className="p-3 font-semibold">Type &amp; Date</th>
                <th className="p-3 font-semibold">Guests</th>
                <th className="p-3 font-semibold">Message</th>
                <th className="p-3 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#3B2314]/8">
              {data.enquiries.map((e) => (
                <tr key={e.id}>
                  <td className="p-3">
                    <p className="font-semibold text-[#3B2314]">{e.name}</p>
                    <p className="text-[11px] text-[#3B2314]/60">
                      {e.email} · {e.phone}
                    </p>
                  </td>
                  <td className="p-3">
                    {e.enquiryType}
                    <div className="font-mono text-[11px] text-[#3B2314]/55">{e.eventDate}</div>
                  </td>
                  <td className="p-3 font-mono">{e.guests}</td>
                  <td className="p-3 max-w-md text-[#3B2314]/80">{e.message}</td>
                  <td className="p-3">
                    <select
                      value={e.status}
                      onChange={(ev) =>
                        handleUpdateEnqStatus(
                          e.id,
                          ev.target.value as 'New' | 'In Review' | 'Resolved'
                        )
                      }
                      className="rounded border border-[#3B2314]/20 bg-white px-2 py-1 text-xs font-semibold"
                    >
                      <option value="New">New</option>
                      <option value="In Review">In Review</option>
                      <option value="Resolved">Resolved</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {subTab === 'feedback' && (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {data.feedback.map((fb) => (
            <div
              key={fb.id}
              className="rounded-xl border border-[#3B2314]/12 bg-white p-5 space-y-2.5"
            >
              <div className="flex items-center justify-between">
                <p className="font-semibold text-sm text-[#3B2314]">{fb.guestName}</p>
                <span className="inline-flex items-center gap-1 font-mono text-xs font-bold text-[#C87A3B]">
                  <Star className="h-3.5 w-3.5 fill-[#C87A3B]" aria-hidden="true" />
                  {fb.rating}.0
                </span>
              </div>
              <p className="text-xs text-[#3B2314]/80 leading-relaxed">&ldquo;{fb.comment}&rdquo;</p>
              <p className="font-mono text-[11px] text-[#3B2314]/55">
                {fb.favoriteDish} · {fb.visitDate}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
