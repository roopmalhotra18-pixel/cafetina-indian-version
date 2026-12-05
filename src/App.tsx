import { useCallback, useEffect, useState } from 'react';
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
      return syncedViaApi || Boolean(appsScriptRelayed);
    },
    [autoAppendEnabled, activeSpreadsheetId]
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
