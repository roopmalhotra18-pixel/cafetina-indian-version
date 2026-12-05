import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Coffee,
  Clock,
  Gift,
  Info,
  MapPin,
  MessageCircle,
  Minus,
  Phone,
  Plus,
  Search,
  Send,
  ShoppingBag,
  Sparkles,
  Star,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import type { SheetAppendInstruction } from '../App.tsx';
import {
  CHATBOT_MENU_CATEGORIES,
  CHATBOT_OPENING_MESSAGE,
  CHATBOT_QUICK_OPTIONS,
  getChatbotCategory,
  getCustomizationCapabilities,
  getPairingSuggestions,
  getVerifiedIngredientNote,
  MILK_OPTIONS,
  resolveLineCustomization,
  SIZE_OPTIONS,
  SUGAR_OPTIONS,
  type ChatbotMenuCategory,
  type ItemCustomizationSelection,
  type QuickActionOption,
} from '../data/chatbotData.ts';
import { parseApiJson } from '../lib/http.ts';
import type {
  CafeTableRecord,
  CouponRecord,
  EnquiryRecord,
  MenuItem,
  OrderRecord,
  ReservationRecord,
} from '../types/cafetina.ts';

export interface ChatbotSettingsInfo {
  gstRate: number;
  cafeName: string;
  cafeAddress?: string;
  cafePhone?: string;
  pointsPer100Inr?: number;
  pointValueInr?: number;
}

interface CafetinaChatbotProps {
  menu: MenuItem[];
  coupons: CouponRecord[];
  tables: CafeTableRecord[];
  settings: ChatbotSettingsInfo;
  activeQrTable: CafeTableRecord | null;
  onOrderCreated: (
    order: OrderRecord,
    meta?: { sheetAppends?: SheetAppendInstruction[]; appsScriptRelayed?: boolean }
  ) => Promise<boolean> | void;
  onReservationCreated: (
    res: ReservationRecord,
    meta?: { sheetAppends?: SheetAppendInstruction[]; appsScriptRelayed?: boolean }
  ) => Promise<boolean> | void;
  onEnquiryCreated: (
    enq: EnquiryRecord,
    meta?: { sheetAppends?: SheetAppendInstruction[]; appsScriptRelayed?: boolean }
  ) => Promise<boolean> | void;
}

interface ChatCartLine {
  lineKey: string;
  item: MenuItem;
  quantity: number;
  selection: ItemCustomizationSelection;
  addonsPrice: number;
  notes: string;
}

type InlineCardType =
  | 'quick_menu'
  | 'offers'
  | 'location'
  | 'reservation'
  | 'birthday'
  | 'loyalty'
  | 'team';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  recommendedItems?: MenuItem[];
  inlineCard?: InlineCardType;
  isError?: boolean;
}

type ActiveView = 'chat' | 'menu' | 'checkout';

export function CafetinaChatbot({
  menu,
  coupons,
  tables,
  settings,
  activeQrTable,
  onOrderCreated,
  onReservationCreated,
  onEnquiryCreated,
}: CafetinaChatbotProps) {
  const [open, setOpen] = useState(false);
  const [activeView, setActiveView] = useState<ActiveView>('chat');
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome-0',
      role: 'assistant',
      text: CHATBOT_OPENING_MESSAGE,
      inlineCard: 'quick_menu',
    },
  ]);
  const [inputText, setInputText] = useState('');
  const [sendingChat, setSendingChat] = useState(false);

  // Smart Menu & Customizer state
  const [selectedCategory, setSelectedCategory] = useState<ChatbotMenuCategory | 'All'>('Hot Coffee');
  const [menuSearch, setMenuSearch] = useState('');
  const [customizingItem, setCustomizingItem] = useState<MenuItem | null>(null);
  const [customSizeId, setCustomSizeId] = useState('regular');
  const [customMilkId, setCustomMilkId] = useState('regular_milk');
  const [customSugarId, setCustomSugarId] = useState('normal_sugar');
  const [customToppings, setCustomToppings] = useState<string[]>([]);
  const [customQty, setCustomQty] = useState(1);
  const [customNote, setCustomNote] = useState('');
  const [addedToast, setAddedToast] = useState<{ item: MenuItem; pairings: MenuItem[] } | null>(null);

  // Unified Chatbot Bag & Checkout state
  const [bag, setBag] = useState<ChatCartLine[]>([]);
  const [serviceType, setServiceType] = useState<'Dine-In' | 'Takeaway' | 'Delivery'>('Dine-In');
  const [tableOrAddress, setTableOrAddress] = useState(
    tables[0]?.label || 'Table 01 · Courtyard'
  );
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'UPI' | 'Card' | 'Cash'>('UPI');
  const [couponCode, setCouponCode] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<{ code: string; discount: number } | null>(null);
  const [couponError, setCouponError] = useState<string | null>(null);
  const [orderSubmitting, setOrderSubmitting] = useState(false);
  const [orderError, setOrderError] = useState<string | null>(null);
  const [confirmedOrder, setConfirmedOrder] = useState<{
    order: OrderRecord;
    pointsEarned: number;
    sheetSynced: boolean;
  } | null>(null);

  // Inline Reservation Form state
  const [resName, setResName] = useState('');
  const [resPhone, setResPhone] = useState('');
  const [resEmail, setResEmail] = useState('');
  const [resDate, setResDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [resTime, setResTime] = useState('19:30');
  const [resPartySize, setResPartySize] = useState(2);
  const [resSeating, setResSeating] = useState<'Courtyard' | 'Chef Counter' | 'Main Hall' | 'Rooftop'>('Courtyard');
  const [resRequests, setResRequests] = useState('');
  const [resBusy, setResBusy] = useState(false);
  const [resResult, setResResult] = useState<ReservationRecord | null>(null);
  const [resError, setResError] = useState<string | null>(null);

  // Inline Enquiry / Talk to Team state
  const [enqName, setEnqName] = useState('');
  const [enqEmail, setEnqEmail] = useState('');
  const [enqPhone, setEnqPhone] = useState('');
  const [enqType, setEnqType] = useState<'General' | 'Private Dining' | 'Catering' | 'Corporate Event'>('General');
  const [enqMessage, setEnqMessage] = useState('');
  const [enqBusy, setEnqBusy] = useState(false);
  const [enqResult, setEnqResult] = useState<EnquiryRecord | null>(null);
  const [enqError, setEnqError] = useState<string | null>(null);

  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (activeQrTable) {
      setServiceType('Dine-In');
      setTableOrAddress(activeQrTable.label);
    } else if (tables.length > 0 && !tableOrAddress) {
      setTableOrAddress(tables[0].label);
    }
  }, [activeQrTable, tables, tableOrAddress]);

  useEffect(() => {
    if (open && activeView === 'chat') {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, open, activeView]);

  const availableMenu = useMemo(() => menu.filter((m) => m.available), [menu]);

  const filteredMenu = useMemo(() => {
    const q = menuSearch.trim().toLowerCase();
    return availableMenu.filter((item) => {
      if (selectedCategory !== 'All' && getChatbotCategory(item) !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.dietary.toLowerCase().includes(q) ||
        getChatbotCategory(item).toLowerCase().includes(q)
      );
    });
  }, [availableMenu, selectedCategory, menuSearch]);

  const bagCount = bag.reduce((sum, line) => sum + line.quantity, 0);
  const bagSubtotal = bag.reduce(
    (sum, line) => sum + (line.item.price + line.addonsPrice) * line.quantity,
    0
  );
  const bagDiscount = appliedCoupon ? Math.min(bagSubtotal, appliedCoupon.discount) : 0;
  const bagTaxable = Math.max(0, bagSubtotal - bagDiscount);
  const bagTax = Math.round((bagTaxable * settings.gstRate) / 100);
  const bagTotal = bagTaxable + bagTax;
  const estimatedPoints = Math.max(
    bagTotal > 0 ? 1 : 0,
    Math.floor((bagTotal / 100) * (settings.pointsPer100Inr ?? 10))
  );

  const openCustomizer = (item: MenuItem) => {
    setCustomizingItem(item);
    setCustomSizeId('regular');
    setCustomMilkId('regular_milk');
    setCustomSugarId('normal_sugar');
    setCustomToppings([]);
    setCustomQty(1);
    setCustomNote('');
    setActiveView('menu');
    setOpen(true);
  };

  const quickAddItem = (item: MenuItem) => {
    const selection: ItemCustomizationSelection = {
      sizeId: 'regular',
      milkId: 'regular_milk',
      sugarId: 'normal_sugar',
      toppingIds: [],
    };
    const resolved = resolveLineCustomization(item, selection);
    const key = `${item.id}::default`;
    setBag((prev) => {
      const idx = prev.findIndex((l) => l.lineKey === key);
      if (idx !== -1) {
        const copy = [...prev];
        copy[idx] = { ...copy[idx], quantity: copy[idx].quantity + 1 };
        return copy;
      }
      return [
        ...prev,
        {
          lineKey: key,
          item,
          quantity: 1,
          selection,
          addonsPrice: resolved.addonsPrice,
          notes: resolved.notes,
        },
      ];
    });
    setConfirmedOrder(null);
    setAddedToast({
      item,
      pairings: getPairingSuggestions(item, availableMenu),
    });
  };

  const addCustomizedToBag = () => {
    if (!customizingItem) return;
    const selection: ItemCustomizationSelection = {
      sizeId: customSizeId,
      milkId: customMilkId,
      sugarId: customSugarId,
      toppingIds: [...customToppings].sort(),
      extraNote: customNote.trim() || undefined,
    };
    const resolved = resolveLineCustomization(customizingItem, selection);
    const lineKey = `${customizingItem.id}::${JSON.stringify(selection)}`;
    setBag((prev) => {
      const idx = prev.findIndex((l) => l.lineKey === lineKey);
      if (idx !== -1) {
        const copy = [...prev];
        copy[idx] = { ...copy[idx], quantity: copy[idx].quantity + customQty };
        return copy;
      }
      return [
        ...prev,
        {
          lineKey,
          item: customizingItem,
          quantity: customQty,
          selection,
          addonsPrice: resolved.addonsPrice,
          notes: resolved.notes,
        },
      ];
    });
    const addedItem = customizingItem;
    setCustomizingItem(null);
    setConfirmedOrder(null);
    setAddedToast({
      item: addedItem,
      pairings: getPairingSuggestions(addedItem, availableMenu),
    });
  };

  const updateBagQuantity = (lineKey: string, delta: number) => {
    setBag((prev) =>
      prev
        .map((line) =>
          line.lineKey === lineKey ? { ...line, quantity: line.quantity + delta } : line
        )
        .filter((line) => line.quantity > 0)
    );
  };

  const handleApplyCoupon = async (explicitCode?: string) => {
    const code = (explicitCode ?? couponCode).trim().toUpperCase();
    setCouponError(null);
    if (!code) return;
    if (explicitCode) {
      setCouponCode(code);
    }
    if (bagSubtotal === 0) {
      setAppliedCoupon(null);
      setCouponError(`Coupon ${code} selected—add dishes to your order bag to calculate discount.`);
      return;
    }
    try {
      const res = await fetch('/api/coupons/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, subtotal: bagSubtotal }),
      });
      const data = await parseApiJson<{ discount?: number }>(res);
      if (!res.ok) {
        setAppliedCoupon(null);
        setCouponError(data.error || 'Coupon not eligible yet');
        return;
      }
      setAppliedCoupon({ code, discount: data.discount || 0 });
    } catch (err) {
      setCouponError(err instanceof Error ? err.message : 'Unable to validate coupon');
    }
  };

  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setOrderError(null);
    if (!customerName.trim() || !customerPhone.trim()) {
      setOrderError('Please enter your Name and Mobile Number to confirm your order.');
      return;
    }
    if (serviceType === 'Delivery' && !tableOrAddress.trim()) {
      setOrderError('Please provide your delivery address.');
      return;
    }
    if (bag.length === 0) {
      setOrderError('Your order bag is empty. Pick an item from our menu first!');
      return;
    }

    setOrderSubmitting(true);
    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: customerName.trim(),
          customerPhone: customerPhone.trim(),
          customerEmail: customerEmail.trim(),
          serviceType,
          orderSource: activeQrTable ? 'QR Table' : 'Website',
          tableNumber: activeQrTable?.tableNumber,
          tableOrAddress: tableOrAddress.trim() || serviceType,
          paymentMethod,
          discountCode: appliedCoupon?.code,
          items: bag.map((line) => ({
            menuItemId: line.item.id,
            quantity: line.quantity,
            sizeId: line.selection.sizeId,
            milkId: line.selection.milkId,
            sugarId: line.selection.sugarId,
            toppingIds: line.selection.toppingIds,
            notes: line.selection.extraNote,
          })),
        }),
      });
      const data = await parseApiJson<{
        order?: OrderRecord;
        pointsEarned?: number;
        sheetAppends?: SheetAppendInstruction[];
        appsScriptRelayed?: boolean;
      }>(res);
      if (!res.ok || !data.order) {
        setOrderError(data.error || 'Could not confirm order right now.');
        return;
      }
      const synced = await onOrderCreated(data.order, {
        sheetAppends: data.sheetAppends,
        appsScriptRelayed: data.appsScriptRelayed,
      });
      const createdOrder = data.order;
      const earned = data.pointsEarned ?? estimatedPoints;
      setConfirmedOrder({
        order: createdOrder,
        pointsEarned: earned,
        sheetSynced: Boolean(synced),
      });
      setBag([]);
      setAppliedCoupon(null);
      setCouponCode('');
      setMessages((prev) => [
        ...prev,
        {
          id: `ord-confirm-${Date.now()}`,
          role: 'assistant',
          text: `Woohoo! Order ${createdOrder.orderNumber} (${createdOrder.kotNumber || 'KOT Sent'}) is confirmed and firing straight to CAFETINA's kitchen & POS! You earned +${earned} Loyalty Points ☕❤️`,
        },
      ]);
    } catch (err) {
      setOrderError(err instanceof Error ? err.message : 'Network error placing order');
    } finally {
      setOrderSubmitting(false);
    }
  };

  const handleQuickAction = (optionId: QuickActionOption['id']) => {
    const picked = CHATBOT_QUICK_OPTIONS.find((o) => o.id === optionId);
    const userLabel = picked ? `${picked.emoji} ${picked.label}` : optionId;

    if (optionId === 'menu') {
      setSelectedCategory('Hot Coffee');
      setActiveView('menu');
      setMessages((prev) => [
        ...prev,
        { id: `u-${Date.now()}`, role: 'user', text: userLabel },
        {
          id: `a-${Date.now() + 1}`,
          role: 'assistant',
          text: 'Opening our curated CAFETINA Menu Explorer! Browse Hot Coffee, Cold Coffee, Tea, Snacks, Sandwiches, Burgers & Desserts—and customize any drink just how you love it ☕',
          recommendedItems: availableMenu.filter((m) => m.signature).slice(0, 3),
        },
      ]);
      return;
    }

    if (optionId === 'order') {
      if (bag.length > 0) {
        setActiveView('checkout');
      } else {
        setSelectedCategory('Hot Coffee');
        setActiveView('menu');
      }
      return;
    }

    const cardReplyMap: Record<
      Exclude<QuickActionOption['id'], 'menu' | 'order'>,
      { text: string; card: InlineCardType; recs?: MenuItem[] }
    > = {
      offers: {
        text: 'Here are CAFETINA’s live offers & discount codes! Tap any voucher to apply it directly to your order 🎁☕',
        card: 'offers',
      },
      location: {
        text: 'Come pull up a chair with us! Here are our café address, daily timings, and dining zones 📍☕',
        card: 'location',
      },
      reservation: {
        text: 'We’d love to host your table! Pick your preferred date, time slot, and seating zone below—it syncs instantly with our floor desk 🪑❤️',
        card: 'reservation',
      },
      birthday: {
        text: 'Happy Birthday in advance! 🎂 Celebrate with ₹150 off using code BDAYTREAT (orders ₹600+) plus a complimentary artisanal truffle surprise when you book a table with us ❤️',
        card: 'birthday',
        recs: availableMenu.filter((m) => ['des-02', 'des-04'].includes(m.id)),
      },
      loyalty: {
        text: `Every sip & bite rewards you! Earn ${settings.pointsPer100Inr ?? 10} Loyalty Points per ₹100 spent (1 point = ₹${settings.pointValueInr ?? 1}) and unlock VIP Patron perks ⭐☕`,
        card: 'loyalty',
      },
      team: {
        text: 'Want to plan a private gathering, catering order, or speak directly with our manager? Drop a note below and our team will reach right out 💬☕',
        card: 'team',
      },
    };

    const chosen = cardReplyMap[optionId];
    setActiveView('chat');
    setMessages((prev) => [
      ...prev,
      { id: `u-${Date.now()}`, role: 'user', text: userLabel },
      {
        id: `a-${Date.now() + 1}`,
        role: 'assistant',
        text: chosen.text,
        inlineCard: chosen.card,
        recommendedItems: chosen.recs,
      },
    ]);
  };

  const sendChatMessage = async (textOverride?: string) => {
    const trimmed = (textOverride ?? inputText).trim();
    if (!trimmed || sendingChat) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: trimmed,
    };
    const historySnapshot = messages.slice(-8).map((m) => ({ role: m.role, text: m.text }));

    setMessages((prev) => [...prev, userMsg]);
    if (!textOverride) setInputText('');
    setActiveView('chat');
    setSendingChat(true);

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: trimmed,
          history: historySnapshot,
        }),
      });
      const data = await parseApiJson<{
        reply?: string;
        recommendedItemIds?: string[];
        suggestedAction?: string;
      }>(res);

      if (!res.ok) {
        setMessages((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            role: 'assistant',
            text: data.error || 'Cafetina AI Assistant could not reply right now.',
            isError: true,
            inlineCard: 'quick_menu',
          },
        ]);
        return;
      }

      const menuById = new Map(availableMenu.map((m) => [m.id, m]));
      const recItems = (data.recommendedItemIds || [])
        .map((id) => menuById.get(id))
        .filter((m): m is MenuItem => Boolean(m));

      const actionCardMap: Record<string, InlineCardType> = {
        offers: 'offers',
        location: 'location',
        reservation: 'reservation',
        birthday: 'birthday',
        loyalty: 'loyalty',
        team: 'team',
      };

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: data.reply || 'How can I help with your order or visit today? ☕',
          recommendedItems: recItems.length > 0 ? recItems : undefined,
          inlineCard: actionCardMap[String(data.suggestedAction || '')],
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          text:
            err instanceof Error
              ? err.message
              : 'Network issue connecting to Cafetina AI Assistant.',
          isError: true,
          inlineCard: 'quick_menu',
        },
      ]);
    } finally {
      setSendingChat(false);
    }
  };

  const handleChatReservationSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setResError(null);
    if (!resName.trim() || !resPhone.trim()) {
      setResError('Please fill your Name and Mobile Number.');
      return;
    }
    setResBusy(true);
    try {
      const res = await fetch('/api/reservations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          guestName: resName.trim(),
          phone: resPhone.trim(),
          email: resEmail.trim(),
          date: resDate,
          timeSlot: resTime,
          partySize: resPartySize,
          seatingPreference: resSeating,
          specialRequests: resRequests.trim(),
        }),
      });
      const data = await parseApiJson<{
        reservation?: ReservationRecord;
        sheetAppends?: SheetAppendInstruction[];
        appsScriptRelayed?: boolean;
      }>(res);
      if (!res.ok || !data.reservation) {
        setResError(data.error || 'Could not confirm reservation.');
        return;
      }
      await onReservationCreated(data.reservation, {
        sheetAppends: data.sheetAppends,
        appsScriptRelayed: data.appsScriptRelayed,
      });
      setResResult(data.reservation);
    } catch (err) {
      setResError(err instanceof Error ? err.message : 'Unable to book table right now.');
    } finally {
      setResBusy(false);
    }
  };

  const handleChatEnquirySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setEnqError(null);
    if (!enqName.trim() || !enqEmail.trim() || !enqMessage.trim()) {
      setEnqError('Please fill your Name, Email, and Message.');
      return;
    }
    setEnqBusy(true);
    try {
      const res = await fetch('/api/enquiries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: enqName.trim(),
          email: enqEmail.trim(),
          phone: enqPhone.trim(),
          enquiryType: enqType,
          guests: 4,
          eventDate: new Date().toISOString().slice(0, 10),
          message: enqMessage.trim(),
        }),
      });
      const data = await parseApiJson<{
        enquiry?: EnquiryRecord;
        sheetAppends?: SheetAppendInstruction[];
        appsScriptRelayed?: boolean;
      }>(res);
      if (!res.ok || !data.enquiry) {
        setEnqError(data.error || 'Could not submit message.');
        return;
      }
      await onEnquiryCreated(data.enquiry, {
        sheetAppends: data.sheetAppends,
        appsScriptRelayed: data.appsScriptRelayed,
      });
      setEnqResult(data.enquiry);
    } catch (err) {
      setEnqError(err instanceof Error ? err.message : 'Unable to send message right now.');
    } finally {
      setEnqBusy(false);
    }
  };

  const renderInlineCard = (card: InlineCardType) => {
    if (card === 'quick_menu') {
      return (
        <div className="mt-3 grid grid-cols-2 gap-1.5">
          {CHATBOT_QUICK_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => handleQuickAction(opt.id)}
              className="flex items-center gap-1.5 rounded-lg border border-[#3B2314]/15 bg-[#FAF6F0] px-2.5 py-2 text-left text-[11px] font-semibold text-[#3B2314] transition hover:border-[#C87A3B] hover:bg-[#EFE7DA] cursor-pointer"
            >
              <span aria-hidden="true">{opt.emoji}</span>
              <span className="truncate">{opt.label}</span>
            </button>
          ))}
        </div>
      );
    }

    if (card === 'offers') {
      return (
        <div className="mt-3 space-y-2">
          {coupons.length === 0 ? (
            <div className="rounded-lg border border-[#3B2314]/12 bg-[#FAF6F0] p-3 text-xs text-[#3B2314]/75">
              Ask our barista about seasonal combos or loyalty rewards!
            </div>
          ) : (
            coupons.map((c) => (
              <div
                key={c.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-[#C87A3B]/30 bg-[#FAF6F0] p-2.5"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-xs font-bold text-[#3B2314]">{c.code}</span>
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-[#C87A3B]">
                      {c.campaignTag}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#3B2314]/80 truncate">{c.title}</p>
                  <p className="text-[10px] text-[#3B2314]/55">Min order ₹{c.minOrderAmount}</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    handleApplyCoupon(c.code);
                    setActiveView(bag.length > 0 ? 'checkout' : 'menu');
                  }}
                  className="shrink-0 rounded-md bg-[#2E4F38] px-2.5 py-1.5 text-[11px] font-semibold text-[#FAF6F0] hover:bg-[#233d2b] cursor-pointer"
                >
                  Apply
                </button>
              </div>
            ))
          )}
        </div>
      );
    }

    if (card === 'location') {
      const addr = settings.cafeAddress || '14 Courtyard Lane, Indiranagar, Bengaluru 560038';
      const phone = settings.cafePhone || '+91 80 4120 9800';
      return (
        <div className="mt-3 rounded-xl border border-[#3B2314]/15 bg-[#FAF6F0] p-3 space-y-2 text-xs text-[#3B2314]">
          <div className="flex items-start gap-2">
            <MapPin className="h-4 w-4 shrink-0 text-[#C87A3B] mt-0.5" aria-hidden="true" />
            <div>
              <p className="font-bold">{settings.cafeName || 'CAFETINA'} Café & Kitchen</p>
              <p className="text-[11px] text-[#3B2314]/75">{addr}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 text-[11px] text-[#3B2314]/80">
            <Clock className="h-3.5 w-3.5 shrink-0 text-[#2E4F38]" aria-hidden="true" />
            <span>Open Daily · 08:30 AM – 11:30 PM</span>
          </div>
          <div className="flex items-center gap-2 text-[11px] text-[#3B2314]/80">
            <Phone className="h-3.5 w-3.5 shrink-0 text-[#2E4F38]" aria-hidden="true" />
            <span>{phone}</span>
          </div>
          <p className="text-[11px] text-[#3B2314]/65">
            Seating: Courtyard Garden · Chef Counter · Main Hall · Sunset Rooftop
          </p>
          <div className="flex gap-2 pt-1">
            <a
              href={`https://maps.google.com/?q=${encodeURIComponent(addr)}`}
              target="_blank"
              rel="noreferrer"
              className="rounded-md bg-[#3B2314] px-3 py-1.5 text-[11px] font-semibold text-[#FAF6F0] hover:bg-[#52321E]"
            >
              Open Maps
            </a>
            <button
              type="button"
              onClick={() => handleQuickAction('reservation')}
              className="rounded-md border border-[#3B2314]/20 bg-white px-3 py-1.5 text-[11px] font-semibold text-[#3B2314] hover:bg-[#EFE7DA] cursor-pointer"
            >
              Reserve Table
            </button>
          </div>
        </div>
      );
    }

    if (card === 'birthday') {
      return (
        <div className="mt-3 rounded-xl border border-[#C87A3B]/35 bg-[#FAF6F0] p-3 space-y-2 text-xs text-[#3B2314]">
          <div className="flex items-center gap-2 font-bold text-[#3B2314]">
            <Gift className="h-4 w-4 text-[#C87A3B]" aria-hidden="true" />
            <span>CAFETINA Birthday Celebration Perks</span>
          </div>
          <ul className="space-y-1 text-[11px] text-[#3B2314]/80">
            <li>• ₹150 Flat Off your celebration bill with code <strong className="font-mono">BDAYTREAT</strong> (min ₹600)</li>
            <li>• Complimentary candle-lit Chocolate Lava Cake or Brownie wish on table bookings</li>
            <li>• +250 Bonus Loyalty Points during your birthday month!</li>
          </ul>
          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                handleApplyCoupon('BDAYTREAT');
                setActiveView('menu');
              }}
              className="rounded-md bg-[#C87A3B] px-3 py-1.5 text-[11px] font-semibold text-[#FAF6F0] hover:bg-[#b56b31] cursor-pointer"
            >
              Use BDAYTREAT & Order
            </button>
            <button
              type="button"
              onClick={() => handleQuickAction('reservation')}
              className="rounded-md border border-[#3B2314]/20 bg-white px-3 py-1.5 text-[11px] font-semibold text-[#3B2314] cursor-pointer"
            >
              Book Birthday Table
            </button>
          </div>
        </div>
      );
    }

    if (card === 'loyalty') {
      return (
        <div className="mt-3 rounded-xl border border-[#2E4F38]/25 bg-[#FAF6F0] p-3 space-y-2 text-xs text-[#3B2314]">
          <div className="flex items-center gap-2 font-bold">
            <Star className="h-4 w-4 text-[#C87A3B]" aria-hidden="true" />
            <span>CAFETINA Loyalty & Rewards Club</span>
          </div>
          <p className="text-[11px] text-[#3B2314]/80">
            Earn <strong>{settings.pointsPer100Inr ?? 10} points</strong> for every ₹100 ordered via website, café POS, or table QR.
            Redeem directly for instant savings (<strong>1 pt = ₹{settings.pointValueInr ?? 1}</strong>).
          </p>
          <div className="grid grid-cols-3 gap-1.5 text-center text-[10px] font-semibold">
            <div className="rounded-md bg-white p-1.5 border border-[#3B2314]/10">
              <p className="text-[#C87A3B]">Bronze</p>
              <p className="text-[#3B2314]/65">First Sip</p>
            </div>
            <div className="rounded-md bg-white p-1.5 border border-[#3B2314]/10">
              <p className="text-[#2E4F38]">Silver</p>
              <p className="text-[#3B2314]/65">₹4,500+ Spend</p>
            </div>
            <div className="rounded-md bg-white p-1.5 border border-[#3B2314]/10">
              <p className="text-[#3B2314]">Gold VIP</p>
              <p className="text-[#3B2314]/65">20% VIPBREW20</p>
            </div>
          </div>
        </div>
      );
    }

    if (card === 'reservation') {
      if (resResult) {
        return (
          <div className="mt-3 rounded-xl border border-[#2E4F38]/30 bg-[#2E4F38]/10 p-3 text-xs text-[#2E4F38] space-y-1">
            <div className="flex items-center gap-1.5 font-bold">
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              <span>Table Confirmed · {resResult.bookingRef}</span>
            </div>
            <p className="text-[11px]">
              {resResult.guestName} · Party of {resResult.partySize} on {resResult.date} at{' '}
              {resResult.timeSlot} ({resResult.seatingPreference}).
            </p>
            <button
              type="button"
              onClick={() => setResResult(null)}
              className="text-[11px] font-semibold underline cursor-pointer"
            >
              Book another table
            </button>
          </div>
        );
      }
      return (
        <form
          onSubmit={handleChatReservationSubmit}
          className="mt-3 rounded-xl border border-[#3B2314]/15 bg-[#FAF6F0] p-3 space-y-2 text-xs"
        >
          <div className="flex items-center gap-1.5 font-bold text-[#3B2314]">
            <Calendar className="h-3.5 w-3.5 text-[#C87A3B]" aria-hidden="true" />
            <span>Reserve a CAFETINA Table</span>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <input
              type="text"
              placeholder="Your Name *"
              value={resName}
              onChange={(e) => setResName(e.target.value)}
              className="rounded border border-[#3B2314]/20 bg-white px-2.5 py-1.5 text-[11px] text-[#3B2314]"
              required
            />
            <input
              type="tel"
              placeholder="Mobile *"
              value={resPhone}
              onChange={(e) => setResPhone(e.target.value)}
              className="rounded border border-[#3B2314]/20 bg-white px-2.5 py-1.5 text-[11px] text-[#3B2314]"
              required
            />
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            <input
              type="date"
              value={resDate}
              onChange={(e) => setResDate(e.target.value)}
              className="rounded border border-[#3B2314]/20 bg-white px-2 py-1.5 text-[11px] text-[#3B2314]"
            />
            <select
              value={resTime}
              onChange={(e) => setResTime(e.target.value)}
              className="rounded border border-[#3B2314]/20 bg-white px-2 py-1.5 text-[11px] text-[#3B2314]"
            >
              {['09:30', '12:30', '16:00', '19:30', '20:30', '21:30'].map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
            <select
              value={resPartySize}
              onChange={(e) => setResPartySize(Number(e.target.value))}
              className="rounded border border-[#3B2314]/20 bg-white px-2 py-1.5 text-[11px] text-[#3B2314]"
            >
              {[1, 2, 3, 4, 6, 8, 10].map((n) => (
                <option key={n} value={n}>
                  {n} {n === 1 ? 'Guest' : 'Guests'}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <select
              value={resSeating}
              onChange={(e) =>
                setResSeating(
                  e.target.value as 'Courtyard' | 'Chef Counter' | 'Main Hall' | 'Rooftop'
                )
              }
              className="rounded border border-[#3B2314]/20 bg-white px-2 py-1.5 text-[11px] text-[#3B2314]"
            >
              <option value="Courtyard">Courtyard</option>
              <option value="Chef Counter">Chef Counter</option>
              <option value="Main Hall">Main Hall</option>
              <option value="Rooftop">Rooftop</option>
            </select>
            <input
              type="email"
              placeholder="Email (optional)"
              value={resEmail}
              onChange={(e) => setResEmail(e.target.value)}
              className="rounded border border-[#3B2314]/20 bg-white px-2.5 py-1.5 text-[11px] text-[#3B2314]"
            />
          </div>
          <input
            type="text"
            placeholder="Special requests (e.g. Birthday candle surprise)"
            value={resRequests}
            onChange={(e) => setResRequests(e.target.value)}
            className="w-full rounded border border-[#3B2314]/20 bg-white px-2.5 py-1.5 text-[11px] text-[#3B2314]"
          />
          {resError && <p className="text-[11px] font-medium text-[#C63D2F]">{resError}</p>}
          <button
            type="submit"
            disabled={resBusy}
            className="w-full rounded-lg bg-[#2E4F38] py-2 text-[11px] font-semibold text-[#FAF6F0] hover:bg-[#233d2b] disabled:opacity-60 cursor-pointer"
          >
            {resBusy ? 'Booking Table...' : 'Confirm Table Reservation'}
          </button>
        </form>
      );
    }

    if (card === 'team') {
      if (enqResult) {
        return (
          <div className="mt-3 rounded-xl border border-[#2E4F38]/30 bg-[#2E4F38]/10 p-3 text-xs text-[#2E4F38] space-y-1">
            <div className="flex items-center gap-1.5 font-bold">
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              <span>Message Sent to Our Team</span>
            </div>
            <p className="text-[11px]">
              Thanks {enqResult.name}! Our café concierge has received your {enqResult.enquiryType}{' '}
              enquiry and will follow up shortly.
            </p>
            <button
              type="button"
              onClick={() => setEnqResult(null)}
              className="text-[11px] font-semibold underline cursor-pointer"
            >
              Send another note
            </button>
          </div>
        );
      }
      return (
        <form
          onSubmit={handleChatEnquirySubmit}
          className="mt-3 rounded-xl border border-[#3B2314]/15 bg-[#FAF6F0] p-3 space-y-2 text-xs"
        >
          <p className="font-bold text-[#3B2314]">Message the CAFETINA Team</p>
          <div className="grid grid-cols-2 gap-1.5">
            <input
              type="text"
              placeholder="Your Name *"
              value={enqName}
              onChange={(e) => setEnqName(e.target.value)}
              className="rounded border border-[#3B2314]/20 bg-white px-2.5 py-1.5 text-[11px] text-[#3B2314]"
              required
            />
            <input
              type="email"
              placeholder="Email *"
              value={enqEmail}
              onChange={(e) => setEnqEmail(e.target.value)}
              className="rounded border border-[#3B2314]/20 bg-white px-2.5 py-1.5 text-[11px] text-[#3B2314]"
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <input
              type="tel"
              placeholder="Mobile Number"
              value={enqPhone}
              onChange={(e) => setEnqPhone(e.target.value)}
              className="rounded border border-[#3B2314]/20 bg-white px-2.5 py-1.5 text-[11px] text-[#3B2314]"
            />
            <select
              value={enqType}
              onChange={(e) =>
                setEnqType(
                  e.target.value as 'General' | 'Private Dining' | 'Catering' | 'Corporate Event'
                )
              }
              className="rounded border border-[#3B2314]/20 bg-white px-2 py-1.5 text-[11px] text-[#3B2314]"
            >
              <option value="General">General Question</option>
              <option value="Private Dining">Private Dining / Party</option>
              <option value="Catering">Catering</option>
              <option value="Corporate Event">Corporate Event</option>
            </select>
          </div>
          <textarea
            rows={2}
            placeholder="How can our team help you? *"
            value={enqMessage}
            onChange={(e) => setEnqMessage(e.target.value)}
            className="w-full rounded border border-[#3B2314]/20 bg-white px-2.5 py-1.5 text-[11px] text-[#3B2314]"
            required
          />
          {enqError && <p className="text-[11px] font-medium text-[#C63D2F]">{enqError}</p>}
          <button
            type="submit"
            disabled={enqBusy}
            className="w-full rounded-lg bg-[#3B2314] py-2 text-[11px] font-semibold text-[#FAF6F0] hover:bg-[#52321E] disabled:opacity-60 cursor-pointer"
          >
            {enqBusy ? 'Sending...' : 'Send to CAFETINA Team'}
          </button>
        </form>
      );
    }

    return null;
  };

  return (
    <>
      {/* Floating Chat Launcher Button */}
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open Cafetina AI Assistant"
          className="fixed bottom-5 right-5 z-50 flex items-center gap-2.5 rounded-full border border-[#FAF6F0]/25 bg-[#3B2314] px-4 py-3 text-sm font-semibold text-[#FAF6F0] shadow-2xl transition hover:bg-[#52321E] cursor-pointer"
        >
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#C87A3B] text-[#FAF6F0]">
            <Coffee className="h-4 w-4" aria-hidden="true" />
          </span>
          <span>Cafetina AI</span>
          {bagCount > 0 && (
            <span className="rounded-full bg-[#2E4F38] px-2 py-0.5 font-mono text-xs text-[#FAF6F0]">
              {bagCount}
            </span>
          )}
        </button>
      )}

      {/* Responsive Chat & Ordering Panel */}
      {open && (
        <div
          role="dialog"
          aria-label="Cafetina AI Assistant"
          className="fixed inset-x-3 bottom-3 top-14 z-50 flex flex-col overflow-hidden rounded-2xl border border-[#3B2314]/20 bg-[#FAF6F0] shadow-2xl sm:inset-auto sm:bottom-5 sm:right-5 sm:h-[650px] sm:max-h-[88vh] sm:w-[420px]"
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-2 bg-[#3B2314] px-4 py-3 text-[#FAF6F0]">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#C87A3B] text-[#FAF6F0]">
                <Coffee className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h2 className="font-display text-sm font-bold leading-tight truncate">
                  Cafetina AI Assistant
                </h2>
                <p className="text-[11px] text-[#FAF6F0]/75 truncate">
                  CAFETINA Barista · Menu, Orders & Reservations
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close Cafetina AI Assistant"
              className="rounded-lg p-1.5 text-[#FAF6F0]/80 hover:bg-white/10 hover:text-[#FAF6F0] cursor-pointer"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          {/* Top Navigation Switcher */}
          <div className="grid grid-cols-3 border-b border-[#3B2314]/12 bg-[#EFE7DA] p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => {
                setCustomizingItem(null);
                setActiveView('chat');
              }}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 cursor-pointer ${
                activeView === 'chat'
                  ? 'bg-[#3B2314] text-[#FAF6F0]'
                  : 'text-[#3B2314]/75 hover:text-[#3B2314]'
              }`}
            >
              <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Assistant</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveView('menu')}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 cursor-pointer ${
                activeView === 'menu'
                  ? 'bg-[#3B2314] text-[#FAF6F0]'
                  : 'text-[#3B2314]/75 hover:text-[#3B2314]'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Menu</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setCustomizingItem(null);
                setActiveView('checkout');
              }}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 cursor-pointer ${
                activeView === 'checkout'
                  ? 'bg-[#3B2314] text-[#FAF6F0]'
                  : 'text-[#3B2314]/75 hover:text-[#3B2314]'
              }`}
            >
              <ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Order {bagCount > 0 ? `(${bagCount})` : ''}</span>
            </button>
          </div>

          {/* Toast for item added + pairing suggestion */}
          {addedToast && (
            <div className="flex items-center justify-between gap-2 border-b border-[#2E4F38]/20 bg-[#2E4F38] px-3.5 py-2 text-[11px] text-[#FAF6F0]">
              <div className="min-w-0">
                <span className="font-semibold">Added {addedToast.item.name}</span>
                {addedToast.pairings[0] && (
                  <span className="text-[#FAF6F0]/85">
                    {' '}
                    · Try pairing with{' '}
                    <button
                      type="button"
                      onClick={() => openCustomizer(addedToast.pairings[0])}
                      className="underline font-semibold cursor-pointer"
                    >
                      {addedToast.pairings[0].name}
                    </button>
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setAddedToast(null);
                    setCustomizingItem(null);
                    setActiveView('checkout');
                  }}
                  className="rounded bg-[#C87A3B] px-2 py-0.5 font-semibold text-[#FAF6F0] cursor-pointer"
                >
                  Checkout
                </button>
                <button
                  type="button"
                  onClick={() => setAddedToast(null)}
                  aria-label="Dismiss notice"
                  className="text-[#FAF6F0]/75 hover:text-[#FAF6F0] cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}

          {/* VIEW 1: CONVERSATIONAL ASSISTANT */}
          {activeView === 'chat' && (
            <>
              <div className="flex-1 overflow-y-auto px-3.5 py-3 space-y-3">
                {messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[92%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                        msg.role === 'user'
                          ? 'bg-[#3B2314] text-[#FAF6F0]'
                          : msg.isError
                            ? 'border border-[#C87A3B]/40 bg-[#EFE7DA] text-[#3B2314]'
                            : 'border border-[#3B2314]/12 bg-white text-[#3B2314]'
                      }`}
                    >
                      <p className="whitespace-pre-line">{msg.text}</p>

                      {msg.recommendedItems && msg.recommendedItems.length > 0 && (
                        <div className="mt-2.5 space-y-2">
                          {msg.recommendedItems.map((item) => (
                            <div
                              key={item.id}
                              className="flex items-center gap-2.5 rounded-xl border border-[#3B2314]/12 bg-[#FAF6F0] p-2"
                            >
                              <img
                                src={item.imageUrl}
                                alt={item.name}
                                className="h-12 w-12 shrink-0 rounded-lg object-cover"
                              />
                              <div className="min-w-0 flex-1">
                                <p className="font-bold text-xs text-[#3B2314] truncate">
                                  {item.name}
                                </p>
                                <p className="text-[10px] text-[#3B2314]/65 truncate">
                                  {getChatbotCategory(item)} · {item.dietary}
                                </p>
                                <p className="font-mono text-xs font-bold text-[#C87A3B]">
                                  ₹{item.price}
                                </p>
                              </div>
                              <div className="flex flex-col gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => openCustomizer(item)}
                                  className="rounded-md bg-[#3B2314] px-2.5 py-1 text-[10px] font-semibold text-[#FAF6F0] hover:bg-[#52321E] cursor-pointer"
                                >
                                  Customize
                                </button>
                                <button
                                  type="button"
                                  onClick={() => quickAddItem(item)}
                                  className="rounded-md border border-[#2E4F38]/30 bg-white px-2.5 py-1 text-[10px] font-semibold text-[#2E4F38] hover:bg-[#2E4F38]/10 cursor-pointer"
                                >
                                  + Quick Add
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {msg.inlineCard && renderInlineCard(msg.inlineCard)}
                    </div>
                  </div>
                ))}

                {sendingChat && (
                  <div className="flex justify-start">
                    <div className="rounded-2xl border border-[#3B2314]/12 bg-white px-3.5 py-2 text-xs text-[#3B2314]/70">
                      Brewing a reply for you ☕...
                    </div>
                  </div>
                )}
                <div ref={chatEndRef} />
              </div>

              {/* Suggested prompt bar + Chat Input */}
              <div className="border-t border-[#3B2314]/12 bg-white px-3 py-2.5 space-y-2">
                <div className="flex gap-1.5 overflow-x-auto pb-0.5 text-[11px]">
                  {[
                    'What coffee do you recommend?',
                    'Best vegan snacks?',
                    'Any allergen info on Cheesecake?',
                    'Show quick menu options',
                  ].map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => {
                        if (prompt === 'Show quick menu options') {
                          setMessages((prev) => [
                            ...prev,
                            {
                              id: `qm-${Date.now()}`,
                              role: 'assistant',
                              text: 'Pick any quick option below to explore or order right away ☕❤️',
                              inlineCard: 'quick_menu',
                            },
                          ]);
                          return;
                        }
                        sendChatMessage(prompt);
                      }}
                      className="shrink-0 rounded-md border border-[#3B2314]/15 bg-[#FAF6F0] px-2.5 py-1 font-medium text-[#3B2314]/80 hover:border-[#C87A3B] cursor-pointer"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    sendChatMessage();
                  }}
                  className="flex items-center gap-2"
                >
                  <input
                    type="text"
                    value={inputText}
                    onChange={(e) => setInputText(e.target.value)}
                    placeholder="Ask for coffee, pairings, allergens, offers..."
                    className="flex-1 rounded-xl border border-[#3B2314]/20 bg-[#FAF6F0] px-3 py-2 text-xs text-[#3B2314] placeholder:text-[#3B2314]/45 focus:border-[#C87A3B] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={sendingChat || !inputText.trim()}
                    aria-label="Send message"
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#C87A3B] text-[#FAF6F0] transition hover:bg-[#b56b31] disabled:opacity-50 cursor-pointer"
                  >
                    <Send className="h-4 w-4" aria-hidden="true" />
                  </button>
                </form>
              </div>
            </>
          )}

          {/* VIEW 2: SMART MENU EXPLORER & CUSTOMIZER */}
          {activeView === 'menu' && (
            <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
              {customizingItem ? (
                <div className="space-y-3">
                  <button
                    type="button"
                    onClick={() => setCustomizingItem(null)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#3B2314]/75 hover:text-[#3B2314] cursor-pointer"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Back to Menu</span>
                  </button>

                  <div className="flex gap-3 rounded-xl border border-[#3B2314]/12 bg-white p-3">
                    <img
                      src={customizingItem.imageUrl}
                      alt={customizingItem.name}
                      className="h-20 w-20 shrink-0 rounded-lg object-cover"
                    />
                    <div className="min-w-0">
                      <h3 className="font-display text-base font-bold text-[#3B2314]">
                        {customizingItem.name}
                      </h3>
                      <p className="font-mono text-xs font-bold text-[#C87A3B]">
                        Base ₹{customizingItem.price}
                      </p>
                      <p className="mt-1 text-[11px] text-[#3B2314]/75 leading-snug">
                        {customizingItem.description}
                      </p>
                    </div>
                  </div>

                  {/* Verified Ingredient & Allergen Info */}
                  <div className="flex items-start gap-2 rounded-lg border border-[#2E4F38]/20 bg-[#2E4F38]/8 px-3 py-2 text-[11px] text-[#2E4F38]">
                    <Info className="h-3.5 w-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{getVerifiedIngredientNote(customizingItem)}</span>
                  </div>

                  {(() => {
                    const caps = getCustomizationCapabilities(customizingItem);
                    const preview = resolveLineCustomization(customizingItem, {
                      sizeId: customSizeId,
                      milkId: customMilkId,
                      sugarId: customSugarId,
                      toppingIds: customToppings,
                      extraNote: customNote,
                    });
                    const unitTotal = customizingItem.price + preview.addonsPrice;

                    return (
                      <div className="space-y-3 rounded-xl border border-[#3B2314]/12 bg-white p-3 text-xs">
                        {caps.supportsSize && (
                          <div>
                            <p className="mb-1.5 font-semibold text-[#3B2314]">Choose Size</p>
                            <div className="grid grid-cols-3 gap-1.5">
                              {SIZE_OPTIONS.map((opt) => (
                                <button
                                  key={opt.id}
                                  type="button"
                                  onClick={() => setCustomSizeId(opt.id)}
                                  className={`rounded-lg border py-1.5 px-2 text-[11px] font-semibold cursor-pointer ${
                                    customSizeId === opt.id
                                      ? 'border-[#3B2314] bg-[#3B2314] text-[#FAF6F0]'
                                      : 'border-[#3B2314]/15 bg-[#FAF6F0] text-[#3B2314]'
                                  }`}
                                >
                                  {opt.label}
                                  {opt.price > 0 ? ` +₹${opt.price}` : ''}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        {caps.supportsMilk && (
                          <div>
                            <p className="mb-1.5 font-semibold text-[#3B2314]">Milk Preference</p>
                            <div className="flex flex-wrap gap-1.5">
                              {MILK_OPTIONS.map((opt) => (
                                <button
                                  key={opt.id}
                                  type="button"
                                  onClick={() => setCustomMilkId(opt.id)}
                                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                                    customMilkId === opt.id
                                      ? 'border-[#2E4F38] bg-[#2E4F38] text-[#FAF6F0]'
                                      : 'border-[#3B2314]/15 bg-[#FAF6F0] text-[#3B2314]'
                                  }`}
                                >
                                  {opt.label}
                                  {opt.price > 0 ? ` +₹${opt.price}` : ''}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        {caps.supportsSugar && (
                          <div>
                            <p className="mb-1.5 font-semibold text-[#3B2314]">Sugar Level</p>
                            <div className="grid grid-cols-2 gap-1.5">
                              {SUGAR_OPTIONS.map((opt) => (
                                <button
                                  key={opt.id}
                                  type="button"
                                  onClick={() => setCustomSugarId(opt.id)}
                                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                                    customSugarId === opt.id
                                      ? 'border-[#C87A3B] bg-[#C87A3B] text-[#FAF6F0]'
                                      : 'border-[#3B2314]/15 bg-[#FAF6F0] text-[#3B2314]'
                                  }`}
                                >
                                  {opt.label}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        {caps.availableToppings.length > 0 && (
                          <div>
                            <p className="mb-1.5 font-semibold text-[#3B2314]">Extra Toppings</p>
                            <div className="flex flex-wrap gap-1.5">
                              {caps.availableToppings.map((top) => {
                                const selected = customToppings.includes(top.id);
                                return (
                                  <button
                                    key={top.id}
                                    type="button"
                                    onClick={() =>
                                      setCustomToppings((prev) =>
                                        selected
                                          ? prev.filter((id) => id !== top.id)
                                          : [...prev, top.id]
                                      )
                                    }
                                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                                      selected
                                        ? 'border-[#3B2314] bg-[#3B2314] text-[#FAF6F0]'
                                        : 'border-[#3B2314]/15 bg-[#FAF6F0] text-[#3B2314]'
                                    }`}
                                  >
                                    {top.label} +₹{top.price}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        <div>
                          <label className="block mb-1 font-semibold text-[#3B2314]">
                            Kitchen / Barista Note (optional)
                          </label>
                          <input
                            type="text"
                            value={customNote}
                            onChange={(e) => setCustomNote(e.target.value)}
                            placeholder="e.g. Extra hot, light ice, no onions..."
                            className="w-full rounded-lg border border-[#3B2314]/20 bg-[#FAF6F0] px-2.5 py-1.5 text-[11px] text-[#3B2314]"
                          />
                        </div>

                        <div className="flex items-center justify-between border-t border-[#3B2314]/10 pt-3">
                          <div className="inline-flex items-center gap-2 rounded-lg border border-[#3B2314]/20 bg-[#FAF6F0] px-2 py-1">
                            <button
                              type="button"
                              onClick={() => setCustomQty((q) => Math.max(1, q - 1))}
                              aria-label="Decrease quantity"
                              className="p-0.5 text-[#3B2314] cursor-pointer"
                            >
                              <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                            <span className="font-mono text-xs font-bold text-[#3B2314] w-5 text-center">
                              {customQty}
                            </span>
                            <button
                              type="button"
                              onClick={() => setCustomQty((q) => Math.min(20, q + 1))}
                              aria-label="Increase quantity"
                              className="p-0.5 text-[#3B2314] cursor-pointer"
                            >
                              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>

                          <button
                            type="button"
                            onClick={addCustomizedToBag}
                            className="rounded-xl bg-[#2E4F38] px-4 py-2 text-xs font-semibold text-[#FAF6F0] hover:bg-[#233d2b] cursor-pointer"
                          >
                            Add to Order · ₹{unitTotal * customQty}
                          </button>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              ) : (
                <>
                  {/* Search */}
                  <div className="relative">
                    <Search
                      className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#3B2314]/45"
                      aria-hidden="true"
                    />
                    <input
                      type="text"
                      value={menuSearch}
                      onChange={(e) => setMenuSearch(e.target.value)}
                      placeholder="Search cappuccino, paneer, brownie, vegan..."
                      className="w-full rounded-xl border border-[#3B2314]/20 bg-white pl-8 pr-3 py-2 text-xs text-[#3B2314] focus:border-[#C87A3B] focus:outline-none"
                    />
                  </div>

                  {/* Category Tabs */}
                  <div className="flex gap-1.5 overflow-x-auto pb-1">
                    {(['All', ...CHATBOT_MENU_CATEGORIES] as const).map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setSelectedCategory(cat)}
                        className={`shrink-0 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold cursor-pointer ${
                          selectedCategory === cat
                            ? 'bg-[#3B2314] text-[#FAF6F0]'
                            : 'border border-[#3B2314]/15 bg-white text-[#3B2314]/80'
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>

                  {/* Dish List */}
                  <div className="space-y-2.5">
                    {filteredMenu.map((item) => (
                      <div
                        key={item.id}
                        className="flex gap-2.5 rounded-xl border border-[#3B2314]/12 bg-white p-2.5"
                      >
                        <img
                          src={item.imageUrl}
                          alt={item.name}
                          className="h-16 w-16 shrink-0 rounded-lg object-cover"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2">
                            <h4 className="font-display text-xs font-bold text-[#3B2314] truncate">
                              {item.name}
                            </h4>
                            <span className="font-mono text-xs font-bold text-[#C87A3B] shrink-0">
                              ₹{item.price}
                            </span>
                          </div>
                          <p className="mt-0.5 text-[11px] text-[#3B2314]/70 line-clamp-2">
                            {item.description}
                          </p>
                          <div className="mt-1.5 flex items-center justify-between gap-2">
                            <span className="text-[10px] font-medium text-[#2E4F38]">
                              {item.dietary}
                            </span>
                            <div className="flex gap-1">
                              <button
                                type="button"
                                onClick={() => openCustomizer(item)}
                                className="rounded-md bg-[#3B2314] px-2 py-1 text-[10px] font-semibold text-[#FAF6F0] hover:bg-[#52321E] cursor-pointer"
                              >
                                Customize
                              </button>
                              <button
                                type="button"
                                onClick={() => quickAddItem(item)}
                                className="rounded-md border border-[#2E4F38]/30 px-2 py-1 text-[10px] font-semibold text-[#2E4F38] hover:bg-[#2E4F38]/10 cursor-pointer"
                              >
                                + Add
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}

          {/* VIEW 3: ORDER REVIEW & CHECKOUT */}
          {activeView === 'checkout' && (
            <div className="flex-1 overflow-y-auto p-3.5 space-y-3 text-xs">
              {confirmedOrder && bag.length === 0 ? (
                <div className="rounded-xl border border-[#2E4F38]/30 bg-white p-4 space-y-3">
                  <div className="flex items-center gap-2 text-[#2E4F38]">
                    <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
                    <div>
                      <h3 className="font-display text-sm font-bold">Order Confirmed!</h3>
                      <p className="font-mono text-xs font-semibold">
                        {confirmedOrder.order.orderNumber} · {confirmedOrder.order.kotNumber}
                      </p>
                    </div>
                  </div>
                  <p className="text-[11px] text-[#3B2314]/80">
                    Fired directly to CAFETINA POS &amp; Kitchen Display
                    {confirmedOrder.sheetSynced ? ' and synced to Google Sheets' : ''}. You earned{' '}
                    <strong>+{confirmedOrder.pointsEarned} Loyalty Points</strong> ☕❤️
                  </p>
                  <div className="rounded-lg bg-[#FAF6F0] p-2.5 space-y-1 text-[11px]">
                    {confirmedOrder.order.items.map((l, idx) => (
                      <div key={`${l.menuItemId}-${idx}`} className="flex justify-between gap-2">
                        <span>
                          {l.quantity}x {l.name}
                          {l.notes ? ` (${l.notes})` : ''}
                        </span>
                        <span className="font-mono font-semibold">₹{l.price * l.quantity}</span>
                      </div>
                    ))}
                    <div className="border-t border-[#3B2314]/15 pt-1 flex justify-between font-bold text-[#3B2314]">
                      <span>Total ({confirmedOrder.order.paymentMethod})</span>
                      <span className="font-mono">₹{confirmedOrder.order.total}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmedOrder(null);
                      setActiveView('menu');
                    }}
                    className="w-full rounded-xl bg-[#3B2314] py-2 font-semibold text-[#FAF6F0] cursor-pointer"
                  >
                    Start Another Order
                  </button>
                </div>
              ) : bag.length === 0 ? (
                <div className="rounded-xl border border-[#3B2314]/12 bg-white p-6 text-center space-y-3">
                  <ShoppingBag className="mx-auto h-8 w-8 text-[#C87A3B]" aria-hidden="true" />
                  <div>
                    <p className="font-display text-sm font-bold text-[#3B2314]">
                      Your Order Bag is Empty
                    </p>
                    <p className="mt-1 text-[11px] text-[#3B2314]/65">
                      Explore coffees, chai, snacks, burgers, or desserts and customize your order.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveView('menu')}
                    className="rounded-xl bg-[#3B2314] px-4 py-2 font-semibold text-[#FAF6F0] cursor-pointer"
                  >
                    Browse CAFETINA Menu
                  </button>
                </div>
              ) : (
                <form onSubmit={handlePlaceOrder} className="space-y-3">
                  {/* Bag Lines */}
                  <div className="space-y-2">
                    {bag.map((line) => (
                      <div
                        key={line.lineKey}
                        className="flex items-start justify-between gap-2 rounded-xl border border-[#3B2314]/12 bg-white p-2.5"
                      >
                        <div className="min-w-0">
                          <p className="font-bold text-[#3B2314]">{line.item.name}</p>
                          {line.notes && (
                            <p className="text-[10px] font-medium text-[#C87A3B]">{line.notes}</p>
                          )}
                          <p className="font-mono text-[11px] font-semibold text-[#3B2314]/75">
                            ₹{(line.item.price + line.addonsPrice) * line.quantity}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => updateBagQuantity(line.lineKey, -1)}
                            aria-label="Remove one"
                            className="rounded border border-[#3B2314]/20 p-1 text-[#3B2314] cursor-pointer"
                          >
                            {line.quantity === 1 ? (
                              <Trash2 className="h-3 w-3 text-[#C63D2F]" aria-hidden="true" />
                            ) : (
                              <Minus className="h-3 w-3" aria-hidden="true" />
                            )}
                          </button>
                          <span className="font-mono text-xs font-bold w-4 text-center">
                            {line.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateBagQuantity(line.lineKey, 1)}
                            aria-label="Add one"
                            className="rounded border border-[#3B2314]/20 p-1 text-[#3B2314] cursor-pointer"
                          >
                            <Plus className="h-3 w-3" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Coupon Box */}
                  <div className="rounded-xl border border-[#3B2314]/12 bg-white p-2.5 space-y-1.5">
                    <div className="flex gap-1.5">
                      <div className="relative flex-1">
                        <Tag
                          className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#3B2314]/45"
                          aria-hidden="true"
                        />
                        <input
                          type="text"
                          value={couponCode}
                          onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                          placeholder="Promo code (e.g. CAFETINA10)"
                          className="w-full rounded-lg border border-[#3B2314]/20 bg-[#FAF6F0] pl-8 pr-2 py-1.5 text-[11px] font-mono uppercase text-[#3B2314]"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => handleApplyCoupon()}
                        className="rounded-lg bg-[#3B2314] px-3 py-1.5 text-[11px] font-semibold text-[#FAF6F0] cursor-pointer"
                      >
                        Apply
                      </button>
                    </div>
                    {appliedCoupon && (
                      <p className="text-[11px] font-semibold text-[#2E4F38]">
                        Applied {appliedCoupon.code}: -₹{bagDiscount}
                      </p>
                    )}
                    {couponError && <p className="text-[11px] text-[#C63D2F]">{couponError}</p>}
                  </div>

                  {/* Service Type */}
                  <div className="rounded-xl border border-[#3B2314]/12 bg-white p-2.5 space-y-2">
                    <p className="font-semibold text-[#3B2314]">Order Type</p>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(['Dine-In', 'Takeaway', 'Delivery'] as const).map((mode) => (
                        <button
                          key={mode}
                          type="button"
                          onClick={() => {
                            setServiceType(mode);
                            if (mode === 'Dine-In') {
                              setTableOrAddress(
                                activeQrTable?.label || tables[0]?.label || 'Table 01 · Courtyard'
                              );
                            } else if (mode === 'Takeaway') {
                              setTableOrAddress('Express Counter Pickup');
                            } else {
                              setTableOrAddress('');
                            }
                          }}
                          className={`rounded-lg py-1.5 text-[11px] font-semibold cursor-pointer ${
                            serviceType === mode
                              ? 'bg-[#C87A3B] text-[#FAF6F0]'
                              : 'border border-[#3B2314]/15 bg-[#FAF6F0] text-[#3B2314]'
                          }`}
                        >
                          {mode}
                        </button>
                      ))}
                    </div>

                    {serviceType === 'Dine-In' && !activeQrTable && tables.length > 0 ? (
                      <select
                        value={tableOrAddress}
                        onChange={(e) => setTableOrAddress(e.target.value)}
                        className="w-full rounded-lg border border-[#3B2314]/20 bg-[#FAF6F0] px-2.5 py-1.5 text-[11px] text-[#3B2314]"
                      >
                        {tables.map((t) => (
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
                        placeholder={
                          serviceType === 'Delivery'
                            ? 'Enter full delivery address *'
                            : 'Pickup note or Table number'
                        }
                        className="w-full rounded-lg border border-[#3B2314]/20 bg-[#FAF6F0] px-2.5 py-1.5 text-[11px] text-[#3B2314]"
                      />
                    )}
                  </div>

                  {/* Guest Details & Payment */}
                  <div className="rounded-xl border border-[#3B2314]/12 bg-white p-2.5 space-y-2">
                    <p className="font-semibold text-[#3B2314]">Your Details & Payment</p>
                    <div className="grid grid-cols-2 gap-1.5">
                      <input
                        type="text"
                        placeholder="Full Name *"
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        className="rounded-lg border border-[#3B2314]/20 bg-[#FAF6F0] px-2.5 py-1.5 text-[11px] text-[#3B2314]"
                        required
                      />
                      <input
                        type="tel"
                        placeholder="Mobile Number *"
                        value={customerPhone}
                        onChange={(e) => setCustomerPhone(e.target.value)}
                        className="rounded-lg border border-[#3B2314]/20 bg-[#FAF6F0] px-2.5 py-1.5 text-[11px] text-[#3B2314]"
                        required
                      />
                    </div>
                    <input
                      type="email"
                      placeholder="Email for receipt & points (optional)"
                      value={customerEmail}
                      onChange={(e) => setCustomerEmail(e.target.value)}
                      className="w-full rounded-lg border border-[#3B2314]/20 bg-[#FAF6F0] px-2.5 py-1.5 text-[11px] text-[#3B2314]"
                    />
                    <div className="grid grid-cols-3 gap-1.5">
                      {(['UPI', 'Card', 'Cash'] as const).map((method) => (
                        <button
                          key={method}
                          type="button"
                          onClick={() => setPaymentMethod(method)}
                          className={`rounded-lg py-1.5 text-[11px] font-semibold cursor-pointer ${
                            paymentMethod === method
                              ? 'bg-[#3B2314] text-[#FAF6F0]'
                              : 'border border-[#3B2314]/15 bg-[#FAF6F0] text-[#3B2314]'
                          }`}
                        >
                          {method}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Bill Summary */}
                  <div className="rounded-xl border border-[#3B2314]/12 bg-white p-3 space-y-1 text-[11px]">
                    <div className="flex justify-between">
                      <span>Subtotal</span>
                      <span className="font-mono">₹{bagSubtotal}</span>
                    </div>
                    {bagDiscount > 0 && (
                      <div className="flex justify-between text-[#2E4F38] font-semibold">
                        <span>Discount ({appliedCoupon?.code})</span>
                        <span className="font-mono">-₹{bagDiscount}</span>
                      </div>
                    )}
                    <div className="flex justify-between">
                      <span>GST ({settings.gstRate}%)</span>
                      <span className="font-mono">₹{bagTax}</span>
                    </div>
                    <div className="flex justify-between border-t border-[#3B2314]/10 pt-1.5 text-xs font-bold text-[#3B2314]">
                      <span>Total Payable</span>
                      <span className="font-mono">₹{bagTotal}</span>
                    </div>
                    <p className="text-[10px] text-[#2E4F38]">
                      Earn +{estimatedPoints} CAFETINA Loyalty Points with this order ⭐
                    </p>
                  </div>

                  {orderError && <p className="text-[11px] font-medium text-[#C63D2F]">{orderError}</p>}

                  <button
                    type="submit"
                    disabled={orderSubmitting}
                    className="w-full rounded-xl bg-[#2E4F38] py-2.5 text-xs font-semibold text-[#FAF6F0] hover:bg-[#233d2b] disabled:opacity-60 cursor-pointer"
                  >
                    {orderSubmitting ? 'Confirming Order...' : `Confirm Order · ₹${bagTotal}`}
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      )}
    </>
  );
}
