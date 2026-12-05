import { useCallback, useEffect, useMemo, useState } from 'react';
import { QrCode, ShoppingBag, X } from 'lucide-react';
import { BookingAndEnquirySection } from './components/BookingAndEnquirySection.tsx';
import { CafetinaChatbot, type ChatbotSettingsInfo } from './components/CafetinaChatbot.tsx';
import { CartDrawer } from './components/CartDrawer.tsx';
import { CrmWorkspace } from './components/crm/CrmWorkspace.tsx';
import { Footer } from './components/Footer.tsx';
import { HeroSection } from './components/HeroSection.tsx';
import { MenuSection } from './components/MenuSection.tsx';
import { Navbar } from './components/Navbar.tsx';
import { ReelScrollytelling } from './components/ReelScrollytelling.tsx';
import { INITIAL_MENU } from './data/seedData.ts';
import { getSheetsAccessToken } from './lib/googleAuth.ts';
import type {
  CafeTableRecord,
  CouponRecord,
  FeedbackRecord,
  MenuCategory,
  MenuItem,
} from './types/cafetina.ts';

export interface SheetAppendInstruction {
  tab: string;
  headers: string[];
  row: (string | number | boolean)[];
  upsertKey?: string;
}

interface BootstrapPayload {
  menu: MenuItem[];
  feedback: FeedbackRecord[];
  tables?: CafeTableRecord[];
  coupons?: CouponRecord[];
  settings?: ChatbotSettingsInfo;
  sheetsConfig: {
    hasAppsScriptWebhook: boolean;
    maskedAppsScriptUrl?: string;
    defaultSpreadsheetId: string;
    lastRelayAt?: string;
    lastRelayStatus?: string;
  };
}

function readRouteFromWindow(): { isCrm: boolean; tableCode: string | null } {
  if (typeof window === 'undefined') return { isCrm: false, tableCode: null };
  const path = window.location.pathname;
  const params = new URLSearchParams(window.location.search);
  const queryTable = params.get('table');
  const orderTableMatch = path.match(/^\/order\/([a-zA-Z0-9_-]+)/);
  return {
    isCrm: path === '/crm' || path.startsWith('/crm/'),
    tableCode: queryTable || (orderTableMatch ? orderTableMatch[1] : null),
  };
}

export default function App() {
  const initialRoute = readRouteFromWindow();
  const [isCrmView, setIsCrmView] = useState(initialRoute.isCrm);
  const [qrTableParam, setQrTableParam] = useState<string | null>(initialRoute.tableCode);

  const [menu, setMenu] = useState<MenuItem[]>(INITIAL_MENU);
  const [feedbackList, setFeedbackList] = useState<FeedbackRecord[]>([]);
  const [tables, setTables] = useState<CafeTableRecord[]>([]);
  const [coupons, setCoupons] = useState<CouponRecord[]>([]);
  const [cafeSettings, setCafeSettings] = useState<ChatbotSettingsInfo>({
    gstRate: 5,
    cafeName: 'CAFETINA',
    cafeAddress: '14 Courtyard Lane, Indiranagar, Bengaluru 560038',
    cafePhone: '+91 80 4120 9800',
    pointsPer100Inr: 10,
    pointValueInr: 1,
  });
  const gstRate = cafeSettings.gstRate;
  const [selectedCategory, setSelectedCategory] = useState<MenuCategory | 'All'>('All');
  const [cart, setCart] = useState<Record<string, number>>({});
  const [cartOpen, setCartOpen] = useState(false);
  const [activeSpreadsheetId, setActiveSpreadsheetId] = useState('');
  const [sheetsConfig, setSheetsConfig] = useState({
    hasAppsScriptWebhook: false,
    maskedAppsScriptUrl: '',
    defaultSpreadsheetId: '',
    lastRelayAt: '',
    lastRelayStatus: '',
  });

  useEffect(() => {
    const onPopState = () => {
      const next = readRouteFromWindow();
      setIsCrmView(next.isCrm);
      setQrTableParam(next.tableCode);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigateTo = useCallback((target: 'site' | 'crm') => {
    const nextUrl = target === 'crm' ? '/crm' : '/';
    if (window.location.pathname !== nextUrl) {
      window.history.pushState(null, '', nextUrl);
    }
    setIsCrmView(target === 'crm');
    if (target === 'site') {
      setQrTableParam(null);
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const loadBootstrap = useCallback(async () => {
    try {
      const res = await fetch('/api/bootstrap');
      if (!res.ok) return;
      const data = (await res.json()) as BootstrapPayload;
      if (Array.isArray(data.menu) && data.menu.length > 0) {
        setMenu(data.menu);
      }
      if (Array.isArray(data.feedback)) {
        setFeedbackList(data.feedback);
      }
      if (Array.isArray(data.tables)) {
        setTables(data.tables);
      }
      if (Array.isArray(data.coupons)) {
        setCoupons(data.coupons);
      }
      if (data.settings) {
        setCafeSettings((prev) => ({
          ...prev,
          ...data.settings,
          gstRate:
            typeof data.settings?.gstRate === 'number' ? data.settings.gstRate : prev.gstRate,
        }));
      }
      if (data.sheetsConfig) {
        setSheetsConfig({
          hasAppsScriptWebhook: data.sheetsConfig.hasAppsScriptWebhook,
          maskedAppsScriptUrl: data.sheetsConfig.maskedAppsScriptUrl || '',
          defaultSpreadsheetId: data.sheetsConfig.defaultSpreadsheetId || '',
          lastRelayAt: data.sheetsConfig.lastRelayAt || '',
          lastRelayStatus: data.sheetsConfig.lastRelayStatus || '',
        });
        if (data.sheetsConfig.defaultSpreadsheetId && !activeSpreadsheetId) {
          setActiveSpreadsheetId(data.sheetsConfig.defaultSpreadsheetId);
        }
      }
    } catch {
      // Keep local seed fallback if server is restarting
    }
  }, [activeSpreadsheetId]);

  useEffect(() => {
    loadBootstrap();
  }, [loadBootstrap]);

  const activeQrTable = useMemo<CafeTableRecord | null>(() => {
    if (!qrTableParam) return null;
    const upper = qrTableParam.trim().toUpperCase();
    const matched = tables.find(
      (t) =>
        t.tableNumber.toUpperCase() === upper ||
        t.label.toUpperCase().includes(upper)
    );
    if (matched) return matched;
    return {
      id: `qr-${upper}`,
      tableNumber: upper,
      label: `Table ${upper.replace(/^T/i, '')} · Dine-In`,
      zone: 'Main Hall',
      seats: 4,
      active: true,
    };
  }, [qrTableParam, tables]);

  const handleFormSheetAutoSync = useCallback(
    async (appends?: SheetAppendInstruction[], appsScriptRelayed?: boolean): Promise<boolean> => {
      let syncedViaApi = false;
      const token = getSheetsAccessToken();
      if (token && activeSpreadsheetId && appends && appends.length > 0) {
        try {
          const res = await fetch('/api/sheets/append', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              spreadsheetId: activeSpreadsheetId,
              appends,
            }),
          });
          if (res.ok) syncedViaApi = true;
        } catch {
          // Non-blocking; data is persisted in CAFETINA backend
        }
      }
      await loadBootstrap();
      return syncedViaApi || Boolean(appsScriptRelayed);
    },
    [activeSpreadsheetId, loadBootstrap]
  );

  const handleUpdateCart = (menuItemId: string, delta: number) => {
    setCart((prev) => {
      const nextQty = (prev[menuItemId] || 0) + delta;
      if (nextQty <= 0) {
        const copy = { ...prev };
        delete copy[menuItemId];
        return copy;
      }
      return { ...prev, [menuItemId]: nextQty };
    });
  };

  if (isCrmView) {
    return (
      <CrmWorkspace
        sheetsConfig={sheetsConfig}
        onExitToSite={() => navigateTo('site')}
        onPublicDataChanged={loadBootstrap}
      />
    );
  }

  const cartCount = Object.values(cart).reduce((sum, qty) => sum + qty, 0);
  const menuPriceMap = new Map(menu.map((m) => [m.id, m.price]));
  const cartSubtotal = Object.entries(cart).reduce(
    (sum, [id, qty]) => sum + (menuPriceMap.get(id) || 0) * qty,
    0
  );

  return (
    <div className="min-h-screen bg-[#F5EFE4] text-[#1B1815]">
      <Navbar
        cartCount={cartCount}
        onOpenCart={() => setCartOpen(true)}
        onOpenCrm={() => navigateTo('crm')}
      />

      {activeQrTable && (
        <div className="border-b border-[#2E4F38]/20 bg-[#2E4F38] text-[#FAF6F0]">
          <div className="mx-auto flex max-w-[1360px] items-center justify-between gap-4 px-6 py-2.5 text-xs lg:px-10">
            <div className="flex items-center gap-2.5">
              <QrCode className="h-4 w-4 text-[#C87A3B] shrink-0" aria-hidden="true" />
              <span>
                <strong>{activeQrTable.label}</strong> · Table QR Ordering Active. Select dishes below
                and checkout to fire directly to the kitchen.
              </span>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <a href="#menu" className="underline underline-offset-2 font-semibold">
                Jump to Menu
              </a>
              <button
                type="button"
                onClick={() => {
                  setQrTableParam(null);
                  window.history.replaceState(null, '', '/');
                }}
                aria-label="Clear table mode"
                className="rounded p-1 hover:bg-white/10 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      )}

      <main>
        <HeroSection />

        <ReelScrollytelling
          onSelectCategory={(cat) => {
            setSelectedCategory(cat);
          }}
        />

        <MenuSection
          menu={menu}
          selectedCategory={selectedCategory}
          onSelectCategory={setSelectedCategory}
          cart={cart}
          onUpdateCart={handleUpdateCart}
        />

        <BookingAndEnquirySection
          feedbackList={feedbackList}
          onReservationCreated={async (_res, meta) => {
            return handleFormSheetAutoSync(meta?.sheetAppends, meta?.appsScriptRelayed);
          }}
          onEnquiryCreated={async (_enq, meta) => {
            return handleFormSheetAutoSync(meta?.sheetAppends, meta?.appsScriptRelayed);
          }}
          onFeedbackCreated={async (fb, meta) => {
            setFeedbackList((prev) => [fb, ...prev]);
            return handleFormSheetAutoSync(meta?.sheetAppends, meta?.appsScriptRelayed);
          }}
        />
      </main>

      <Footer onOpenCrm={() => navigateTo('crm')} />

      {cartCount > 0 && !cartOpen && (
        <div className="fixed bottom-20 right-5 sm:bottom-5 sm:right-48 z-40">
          <button
            type="button"
            onClick={() => setCartOpen(true)}
            className="flex items-center gap-3 rounded-xl border border-[#FAF6F0]/20 bg-[#181614] px-5 py-3.5 text-sm font-semibold text-[#FAF6F0] shadow-2xl transition-colors hover:bg-[#D95D24] cursor-pointer"
          >
            <ShoppingBag className="h-4 w-4 text-[#E0A12C]" aria-hidden="true" />
            <span>
              Order Bag · {cartCount} {cartCount === 1 ? 'dish' : 'dishes'}
            </span>
            <span className="font-mono tabular-nums text-[#E0A12C]">₹{cartSubtotal}</span>
            <span className="rounded-md bg-[#FAF6F0]/15 px-2 py-0.5 text-xs">
              Checkout &rarr;
            </span>
          </button>
        </div>
      )}

      <CartDrawer
        open={cartOpen}
        onClose={() => setCartOpen(false)}
        menu={menu}
        cart={cart}
        gstRate={gstRate}
        activeQrTable={activeQrTable}
        onUpdateCart={handleUpdateCart}
        onClearCart={() => setCart({})
        }
        onOrderCreated={async (_order, meta) => {
          return handleFormSheetAutoSync(meta?.sheetAppends, meta?.appsScriptRelayed);
        }}
      />

      <CafetinaChatbot
        menu={menu}
        coupons={coupons}
        tables={tables}
        settings={cafeSettings}
        activeQrTable={activeQrTable}
        onOrderCreated={async (_order, meta) => {
          return handleFormSheetAutoSync(meta?.sheetAppends, meta?.appsScriptRelayed);
        }}
        onReservationCreated={async (_res, meta) => {
          return handleFormSheetAutoSync(meta?.sheetAppends, meta?.appsScriptRelayed);
        }}
        onEnquiryCreated={async (_enq, meta) => {
          return handleFormSheetAutoSync(meta?.sheetAppends, meta?.appsScriptRelayed);
        }}
      />
    </div>
  );
}
