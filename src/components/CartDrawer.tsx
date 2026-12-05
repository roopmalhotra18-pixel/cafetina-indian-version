import { useState } from 'react';
import { CheckCircle2, Minus, Plus, ShoppingBag, Trash2, X } from 'lucide-react';
import type { SheetAppendInstruction } from '../App.tsx';
import type { MenuItem, OrderRecord } from '../types/cafetina.ts';

interface CartDrawerProps {
  open: boolean;
  onClose: () => void;
  menu: MenuItem[];
  cart: Record<string, number>;
  onUpdateCart: (menuItemId: string, delta: number) => void;
  onClearCart: () => void;
  onOrderCreated: (
    order: OrderRecord,
    meta?: { sheetAppends?: SheetAppendInstruction[]; appsScriptRelayed?: boolean }
  ) => Promise<boolean> | void;
}

export function CartDrawer({
  open,
  onClose,
  menu,
  cart,
  onUpdateCart,
  onClearCart,
  onOrderCreated,
}: CartDrawerProps) {
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [serviceType, setServiceType] = useState<'Dine-In' | 'Takeaway' | 'Delivery'>('Dine-In');
  const [tableOrAddress, setTableOrAddress] = useState('Table 05 · Courtyard');
  const [paymentMethod, setPaymentMethod] = useState<'UPI' | 'Card' | 'Cash'>('UPI');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmedOrder, setConfirmedOrder] = useState<OrderRecord | null>(null);
  const [sheetSynced, setSheetSynced] = useState(false);

  if (!open) return null;

  const menuMap = new Map(menu.map((m) => [m.id, m]));
  const lines = Object.entries(cart)
    .filter(([, qty]) => qty > 0)
    .map(([id, qty]) => ({ item: menuMap.get(id), qty }))
    .filter((entry): entry is { item: MenuItem; qty: number } => Boolean(entry.item));

  const showReceipt = Boolean(confirmedOrder) && lines.length === 0;
  const subtotal = lines.reduce((sum, l) => sum + l.item.price * l.qty, 0);
  const tax = Math.round(subtotal * 0.05);
  const total = subtotal + tax;

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!customerName.trim() || !customerPhone.trim()) {
      setError('Please enter your Full Name and Phone Number to place this order.');
      return;
    }
    if (serviceType === 'Delivery' && !tableOrAddress.trim()) {
      setError('Please enter your delivery street address.');
      return;
    }
    if (lines.length === 0) {
      setError('Add at least one dish to place an order.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: customerName.trim(),
          customerPhone: customerPhone.trim(),
          customerEmail: customerEmail.trim(),
          serviceType,
          tableOrAddress: tableOrAddress.trim() || serviceType,
          paymentMethod,
          items: lines.map((l) => ({ menuItemId: l.item.id, quantity: l.qty })),
        }),
      });
      const data = (await res.json()) as {
        order?: OrderRecord;
        sheetAppends?: SheetAppendInstruction[];
        appsScriptRelayed?: boolean;
        error?: string;
      };
      if (!res.ok || !data.order) {
        throw new Error(data.error || 'Could not place order.');
      }
      const synced = await onOrderCreated(data.order, {
        sheetAppends: data.sheetAppends,
        appsScriptRelayed: data.appsScriptRelayed,
      });
      setSheetSynced(Boolean(synced));
      setConfirmedOrder(data.order);
      onClearCart();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Order failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#141311]/70 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="CAFETINA Order Bag"
    >
      <div className="flex h-full w-full max-w-md flex-col bg-[#FAF6F0] text-[#181614] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#181614]/12 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <ShoppingBag className="h-5 w-5 text-[#D95D24]" aria-hidden="true" />
            <h2 className="font-display text-xl font-bold">Order Bag</h2>
          </div>
          <button
            type="button"
            onClick={() => {
              setConfirmedOrder(null);
              setError(null);
              onClose();
            }}
            aria-label="Close Order Bag"
            className="rounded-lg p-2 text-[#181614]/70 hover:bg-[#F1E9DC] cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5">
          {showReceipt && confirmedOrder ? (
            <div className="rounded-xl border border-[#4F6339]/30 bg-white p-6">
              <div className="flex items-center gap-2 text-[#4F6339]">
                <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
                <span className="font-mono text-sm font-semibold">
                  Order {confirmedOrder.orderNumber} Confirmed
                </span>
              </div>
              <p className="mt-3 text-sm text-[#181614]/80">
                Thank you, <span className="font-semibold">{confirmedOrder.customerName}</span>.{' '}
                {sheetSynced
                  ? 'Your order has been synced directly to Google Sheets and the CAFETINA kitchen queue.'
                  : 'Your order has been logged to CAFETINA CRM & kitchen queue.'}
              </p>
              <div className="mt-4 space-y-1.5 border-t border-[#181614]/10 pt-4 text-xs">
                {confirmedOrder.items.map((line) => (
                  <div key={line.menuItemId} className="flex justify-between">
                    <span>
                      {line.name} x{line.quantity}
                    </span>
                    <span className="font-mono tabular-nums">
                      ₹{line.price * line.quantity}
                    </span>
                  </div>
                ))}
                <div className="flex justify-between border-t border-[#181614]/10 pt-2 font-semibold text-sm">
                  <span>Total ({confirmedOrder.paymentMethod})</span>
                  <span className="font-mono tabular-nums">₹{confirmedOrder.total}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setConfirmedOrder(null);
                  onClose();
                }}
                className="mt-6 w-full rounded-lg bg-[#181614] py-2.5 text-xs font-semibold text-[#FAF6F0] hover:bg-[#D95D24] cursor-pointer"
              >
                Back to Menu
              </button>
            </div>
          ) : lines.length === 0 ? (
            <div className="py-16 text-center">
              <p className="font-display text-2xl font-bold text-[#181614]">Your bag is empty</p>
              <p className="mt-2 text-sm text-[#181614]/65">
                Select dishes from the CAFETINA menu to start an order.
              </p>
            </div>
          ) : (
            <form id="cafetina-checkout-form" noValidate onSubmit={handleCheckout} className="space-y-6">
              <div className="space-y-3">
                {lines.map(({ item, qty }) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-3 rounded-lg border border-[#181614]/12 bg-white p-3.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-sm text-[#181614]">{item.name}</p>
                      <p className="font-mono text-xs text-[#181614]/60 tabular-nums">
                        ₹{item.price} each
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => onUpdateCart(item.id, -1)}
                        aria-label={`Decrease ${item.name}`}
                        className="flex h-7 w-7 items-center justify-center rounded border border-[#181614]/15 hover:bg-[#F1E9DC] cursor-pointer"
                      >
                        {qty === 1 ? (
                          <Trash2 className="h-3.5 w-3.5 text-[#C63D2F]" aria-hidden="true" />
                        ) : (
                          <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                      </button>
                      <span className="min-w-[20px] text-center font-mono text-xs font-semibold tabular-nums">
                        {qty}
                      </span>
                      <button
                        type="button"
                        onClick={() => onUpdateCart(item.id, 1)}
                        aria-label={`Increase ${item.name}`}
                        className="flex h-7 w-7 items-center justify-center rounded bg-[#D95D24] text-[#FAF6F0] hover:bg-[#c24f1b] cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="space-y-3 border-t border-[#181614]/12 pt-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#181614]/60">
                  Guest &amp; Service Details
                </p>
                <div className="grid grid-cols-3 gap-2">
                  {(['Dine-In', 'Takeaway', 'Delivery'] as const).map((type) => (
                    <button
                      key={type}
                      type="button"
                      onClick={() => {
                        setServiceType(type);
                        setTableOrAddress(
                          type === 'Dine-In'
                            ? 'Table 05 · Courtyard'
                            : type === 'Takeaway'
                              ? 'Pickup Counter'
                              : ''
                        );
                      }}
                      className={`rounded-lg py-2 text-xs font-semibold cursor-pointer ${
                        serviceType === type
                          ? 'bg-[#181614] text-[#FAF6F0]'
                          : 'bg-[#F1E9DC] text-[#181614]/80'
                      }`}
                    >
                      {type}
                    </button>
                  ))}
                </div>

                <input
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Your Full Name *"
                  className="w-full rounded-lg border border-[#181614]/20 bg-white px-3.5 py-2.5 text-sm focus:border-[#D95D24] focus:outline-none"
                />
                <input
                  type="tel"
                  required
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="Phone Number (+91 ...) *"
                  className="w-full rounded-lg border border-[#181614]/20 bg-white px-3.5 py-2.5 text-sm focus:border-[#D95D24] focus:outline-none"
                />
                <input
                  type="email"
                  value={customerEmail}
                  onChange={(e) => setCustomerEmail(e.target.value)}
                  placeholder="Email (Optional)"
                  className="w-full rounded-lg border border-[#181614]/20 bg-white px-3.5 py-2.5 text-sm focus:border-[#D95D24] focus:outline-none"
                />
                <input
                  type="text"
                  value={tableOrAddress}
                  onChange={(e) => setTableOrAddress(e.target.value)}
                  placeholder={
                    serviceType === 'Delivery' ? 'Delivery Street Address *' : 'Table or Notes'
                  }
                  className="w-full rounded-lg border border-[#181614]/20 bg-white px-3.5 py-2.5 text-sm focus:border-[#D95D24] focus:outline-none"
                />

                <div className="grid grid-cols-3 gap-2 pt-1">
                  {(['UPI', 'Card', 'Cash'] as const).map((method) => (
                    <button
                      key={method}
                      type="button"
                      onClick={() => setPaymentMethod(method)}
                      className={`rounded-lg border py-2 text-xs font-semibold cursor-pointer ${
                        paymentMethod === method
                          ? 'border-[#D95D24] bg-[#D95D24]/10 text-[#D95D24]'
                          : 'border-[#181614]/15 bg-white text-[#181614]/75'
                      }`}
                    >
                      {method}
                    </button>
                  ))}
                </div>
              </div>

              {error && (
                <p role="alert" className="rounded-lg bg-[#C63D2F]/10 px-3 py-2 text-xs font-medium text-[#C63D2F]">
                  {error}
                </p>
              )}
            </form>
          )}
        </div>

        {lines.length > 0 && !showReceipt && (
          <div className="border-t border-[#181614]/12 bg-white px-6 py-4">
            {error && (
              <p role="alert" className="mb-3 rounded-lg bg-[#C63D2F]/10 px-3 py-2 text-xs font-medium text-[#C63D2F]">
                {error}
              </p>
            )}
            <div className="space-y-1.5 text-xs text-[#181614]/75">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span className="font-mono tabular-nums">₹{subtotal}</span>
              </div>
              <div className="flex justify-between">
                <span>GST (5%)</span>
                <span className="font-mono tabular-nums">₹{tax}</span>
              </div>
              <div className="flex justify-between pt-1 text-base font-bold text-[#181614]">
                <span>Total Payable</span>
                <span className="font-mono tabular-nums">₹{total}</span>
              </div>
            </div>
            <button
              type="submit"
              form="cafetina-checkout-form"
              disabled={submitting}
              className="mt-4 w-full rounded-lg bg-[#D95D24] py-3 text-sm font-semibold text-[#FAF6F0] transition-colors hover:bg-[#c24f1b] disabled:opacity-60 cursor-pointer"
            >
              {submitting ? 'Placing Order...' : `Place Order · ₹${total}`}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
