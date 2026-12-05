import { useCallback, useEffect, useState } from 'react';
import { ShoppingBag } from 'lucide-react';
import { BookingAndEnquirySection } from './components/BookingAndEnquirySection.tsx';
import { CartDrawer } from './components/CartDrawer.tsx';
import { CrmStudioSection } from './components/CrmStudioSection.tsx';
import { Footer } from './components/Footer.tsx';
import { HeroSection } from './components/HeroSection.tsx';
import { MenuSection } from './components/MenuSection.tsx';
import { Navbar } from './components/Navbar.tsx';
import { ReelScrollytelling } from './components/ReelScrollytelling.tsx';
import { INITIAL_MENU } from './data/seedData.ts';
import { getSheetsAccessToken } from './lib/googleAuth.ts';
import type { FeedbackRecord, MenuCategory, MenuItem } from './types/cafetina.ts';

export interface SheetAppendInstruction {
  tab: string;
  headers: string[];
  row: (string | number | boolean)[];
  upsertKey?: string;
}

interface BootstrapPayload {
  menu: MenuItem[];
  feedback: FeedbackRecord[];
  sheetsConfig: {
    hasAppsScriptWebhook: boolean;
    maskedAppsScriptUrl?: string;
    defaultSpreadsheetId: string;
    lastRelayAt?: string;
    lastRelayStatus?: string;
  };
}

export default function App() {
  const [menu, setMenu] = useState<MenuItem[]>(INITIAL_MENU);
  const [feedbackList, setFeedbackList] = useState<FeedbackRecord[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<MenuCategory | 'All'>('All');
  const [cart, setCart] = useState<Record<string, number>>({});
  const [cartOpen, setCartOpen] = useState(false);
  const [crmVersion, setCrmVersion] = useState(0);
  const [activeSpreadsheetId, setActiveSpreadsheetId] = useState('');
  const [autoAppendEnabled, setAutoAppendEnabled] = useState(false);
  const [lastAutoSyncNote, setLastAutoSyncNote] = useState<string | null>(null);
  const [sheetsConfig, setSheetsConfig] = useState({
    hasAppsScriptWebhook: false,
    maskedAppsScriptUrl: '',
    defaultSpreadsheetId: '',
    lastRelayAt: '',
    lastRelayStatus: '',
  });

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

  const handleFormSheetAutoSync = useCallback(
    async (appends?: SheetAppendInstruction[], appsScriptRelayed?: boolean): Promise<boolean> => {
      let syncedViaApi = false;
      const token = getSheetsAccessToken();
      if (autoAppendEnabled && token && activeSpreadsheetId && appends && appends.length > 0) {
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
          if (res.ok) {
            syncedViaApi = true;
            setLastAutoSyncNote(
              `Auto-appended new customer row to ${appends.map((a) => a.tab).join(', ')} at ${new Date().toLocaleTimeString()}`
            );
          }
        } catch {
          // Non-blocking; data is still safely persisted in CAFETINA backend CRM
        }
      } else if (appsScriptRelayed) {
        setLastAutoSyncNote(
          `Auto-delivered customer submission via Google Apps Script at ${new Date().toLocaleTimeString()}`
        );
      }
      setCrmVersion((v) => v + 1);
      await loadBootstrap();
      return syncedViaApi || Boolean(appsScriptRelayed);
    },
    [autoAppendEnabled, activeSpreadsheetId, loadBootstrap]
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

  const cartCount = Object.values(cart).reduce((sum, qty) => sum + qty, 0);
  const menuPriceMap = new Map(menu.map((m) => [m.id, m.price]));
  const cartSubtotal = Object.entries(cart).reduce(
    (sum, [id, qty]) => sum + (menuPriceMap.get(id) || 0) * qty,
    0
  );

  return (
    <div className="min-h-screen bg-[#F5EFE4] text-[#1B1815]">
      <Navbar cartCount={cartCount} onOpenCart={() => setCartOpen(true)} />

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

        <CrmStudioSection
          defaultSpreadsheetId={sheetsConfig.defaultSpreadsheetId}
          hasAppsScriptWebhook={sheetsConfig.hasAppsScriptWebhook}
          maskedAppsScriptUrl={sheetsConfig.maskedAppsScriptUrl}
          lastRelayAt={sheetsConfig.lastRelayAt}
          lastRelayStatus={sheetsConfig.lastRelayStatus}
          autoAppendEnabled={autoAppendEnabled}
          onToggleAutoAppend={setAutoAppendEnabled}
          onSpreadsheetIdChange={setActiveSpreadsheetId}
          lastAutoSyncNote={lastAutoSyncNote}
          crmVersion={crmVersion}
          onMenuUpdated={loadBootstrap}
        />
      </main>

      <Footer />

      {cartCount > 0 && !cartOpen && (
        <div className="fixed bottom-5 right-5 z-40">
          <button
            type="button"
            onClick={() => setCartOpen(true)}
            className="flex items-center gap-3 rounded-xl border border-[#FAF6F0]/20 bg-[#181614] px-5 py-3.5 text-sm font-semibold text-[#FAF6F0] shadow-2xl transition-colors hover:bg-[#D95D24] cursor-pointer"
          >
            <ShoppingBag className="h-4 w-4 text-[#E0A12C]" aria-hidden="true" />
            <span>
              Order Bag · {cartCount} {cartCount === 1 ? 'dish' : 'dishes'}
            </span>
            <span className="font-mono tabular-nums text-[#E0A12C]">
              ₹{cartSubtotal}
            </span>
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
        onUpdateCart={handleUpdateCart}
        onClearCart={() => setCart({})}
        onOrderCreated={async (_order, meta) => {
          return handleFormSheetAutoSync(meta?.sheetAppends, meta?.appsScriptRelayed);
        }}
      />
    </div>
  );
}
