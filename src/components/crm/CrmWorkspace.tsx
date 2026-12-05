import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Award,
  BarChart3,
  BookOpen,
  Boxes,
  CalendarClock,
  Coffee,
  CreditCard,
  DatabaseBackup,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Users,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { ROLE_ALLOWED_MODULES } from '../../data/erpDefaults.ts';
import {
  clearCrmSession,
  crmAuthHeaders,
  getCrmToken,
  getCrmUser,
  type CrmSessionUser,
} from '../../lib/crmAuth.ts';
import type {
  BackupSnapshotMeta,
  CrmDatabase,
  CrmModuleKey,
  DashboardAnalytics,
} from '../../types/cafetina.ts';
import { CrmAuthGate } from './CrmAuthGate.tsx';
import { CrmDashboardView, CrmPosView } from './DashboardAndPos.tsx';
import { CrmMenuManagerView, CrmOrdersKdsView } from './OrdersKdsMenu.tsx';
import {
  CrmCustomersView,
  CrmLoyaltyView,
  CrmReservationsEnquiriesView,
} from './CustomersLoyaltyReservations.tsx';
import {
  CrmInventoryView,
  CrmMarketingView,
  CrmStaffView,
} from './InventoryStaffMarketing.tsx';
import {
  CrmIntegrationsBackupsView,
  CrmQrTablesView,
  CrmReportsView,
} from './QrReportsIntegrations.tsx';

interface CrmWorkspaceProps {
  sheetsConfig: {
    hasAppsScriptWebhook: boolean;
    maskedAppsScriptUrl: string;
    defaultSpreadsheetId: string;
    lastRelayAt: string;
    lastRelayStatus: string;
  };
  onExitToSite: () => void;
  onPublicDataChanged: () => void;
}

const NAV_ITEMS: Array<{
  key: CrmModuleKey;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { key: 'pos', label: 'POS & Billing', icon: CreditCard },
  { key: 'orders', label: 'Orders & Kitchen', icon: UtensilsCrossed },
  { key: 'menu', label: 'Menu & Dishes', icon: BookOpen },
  { key: 'customers', label: 'Customers CRM', icon: Users },
  { key: 'loyalty', label: 'Loyalty & Rewards', icon: Award },
  { key: 'reservations', label: 'Bookings & Enquiries', icon: CalendarClock },
  { key: 'inventory', label: 'Inventory & Supply', icon: Boxes },
  { key: 'staff', label: 'Staff & Attendance', icon: ShieldCheck },
  { key: 'marketing', label: 'Marketing & Coupons', icon: Megaphone },
  { key: 'qr_tables', label: 'QR Table Ordering', icon: QrCode },
  { key: 'reports', label: 'Reports & Exports', icon: BarChart3 },
  { key: 'integrations', label: 'Settings & Backups', icon: DatabaseBackup },
];

export function CrmWorkspace({
  sheetsConfig,
  onExitToSite,
  onPublicDataChanged,
}: CrmWorkspaceProps) {
  const [authLoading, setAuthLoading] = useState(true);
  const [initialized, setInitialized] = useState(true);
  const [user, setUser] = useState<CrmSessionUser | null>(getCrmUser());
  const [token, setToken] = useState<string | null>(getCrmToken());
  const [activeModule, setActiveModule] = useState<CrmModuleKey>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [crmData, setCrmData] = useState<
    (CrmDatabase & { analytics: DashboardAnalytics; backups?: BackupSnapshotMeta[] }) | null
  >(null);
  const [loadingData, setLoadingData] = useState(false);
  const [liveToast, setLiveToast] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function checkAuth() {
      try {
        const res = await fetch('/api/auth/status', {
          headers: crmAuthHeaders(),
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          initialized: boolean;
          user: CrmSessionUser | null;
        };
        if (!active) return;
        setInitialized(data.initialized);
        if (data.user && getCrmToken()) {
          setUser(data.user);
        } else if (!data.user) {
          clearCrmSession();
          setUser(null);
          setToken(null);
        }
      } finally {
        if (active) setAuthLoading(false);
      }
    }
    checkAuth();
    return () => {
      active = false;
    };
  }, []);

  const loadCrmData = useCallback(async () => {
    if (!getCrmToken()) return;
    setLoadingData(true);
    try {
      const res = await fetch('/api/crm/all', { headers: crmAuthHeaders() });
      if (res.status === 401) {
        clearCrmSession();
        setUser(null);
        setToken(null);
        return;
      }
      if (!res.ok) return;
      const payload = (await res.json()) as CrmDatabase & {
        analytics: DashboardAnalytics;
        backups?: BackupSnapshotMeta[];
      };
      setCrmData(payload);
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    if (user && token) {
      loadCrmData();
    }
  }, [user, token, loadCrmData]);

  // Real-time Server-Sent Events subscription
  useEffect(() => {
    if (!user || !token) return;
    const es = new EventSource(`/api/events?token=${encodeURIComponent(token)}`);
    es.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data) as { type?: string; orderNumber?: string };
        if (msg.type === 'order_created') {
          setLiveToast(`New order received: ${msg.orderNumber || 'Queued'}`);
          loadCrmData();
        } else if (
          msg.type &&
          ['order_updated', 'reservation_created', 'enquiry_created', 'feedback_created'].includes(
            msg.type
          )
        ) {
          loadCrmData();
        }
      } catch {
        // Ignore malformed pings
      }
    };
    return () => {
      es.close();
    };
  }, [user, token, loadCrmData]);

  const allowedModules = useMemo(() => {
    if (!user) return [];
    return ROLE_ALLOWED_MODULES[user.role] || ['dashboard'];
  }, [user]);

  useEffect(() => {
    if (allowedModules.length > 0 && !allowedModules.includes(activeModule)) {
      setActiveModule(allowedModules[0]);
    }
  }, [allowedModules, activeModule]);

  const handleRefresh = useCallback(async () => {
    await loadCrmData();
    onPublicDataChanged();
  }, [loadCrmData, onPublicDataChanged]);

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#FAF6F0] flex items-center justify-center text-sm font-semibold text-[#3B2314]">
        Initializing CAFETINA ERP Workspace...
      </div>
    );
  }

  if (!user || !token) {
    return (
      <CrmAuthGate
        initialized={initialized}
        onAuthenticated={(authUser, authToken) => {
          setInitialized(true);
          setUser(authUser);
          setToken(authToken);
        }}
        onExitToSite={onExitToSite}
      />
    );
  }

  const visibleNav = NAV_ITEMS.filter((item) => allowedModules.includes(item.key));

  return (
    <div className="min-h-screen bg-[#FAF6F0] text-[#1B1815] flex">
      {/* Desktop Persistent Sidebar */}
      <aside className="hidden lg:flex w-64 shrink-0 flex-col bg-[#2A190F] text-[#FAF6F0] border-r border-[#3B2314]">
        <div className="flex h-16 items-center gap-3 border-b border-[#FAF6F0]/10 px-5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#C87A3B] text-[#FAF6F0]">
            <Coffee className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <p className="font-display text-lg font-bold tracking-tight leading-none">CAFETINA</p>
            <p className="mt-1 text-[10px] font-semibold uppercase tracking-wider text-[#C87A3B]">
              Cafe ERP · POS · CRM
            </p>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" aria-label="ERP Modules">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active = activeModule === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveModule(item.key)}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#C87A3B] text-[#FAF6F0]'
                    : 'text-[#FAF6F0]/75 hover:bg-[#FAF6F0]/10 hover:text-[#FAF6F0]'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-[#FAF6F0]/12 p-4 space-y-3 text-xs">
          <div>
            <p className="font-semibold text-[#FAF6F0] truncate">{user.name}</p>
            <p className="font-mono text-[11px] text-[#C87A3B]">{user.role}</p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onExitToSite}
              className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg border border-[#FAF6F0]/20 py-1.5 text-[11px] font-semibold text-[#FAF6F0]/85 hover:bg-[#FAF6F0]/10 cursor-pointer"
            >
              <ArrowLeft className="h-3 w-3" aria-hidden="true" />
              Website
            </button>
            <button
              type="button"
              onClick={() => {
                clearCrmSession();
                setUser(null);
                setToken(null);
              }}
              className="inline-flex items-center justify-center gap-1 rounded-lg border border-[#FAF6F0]/20 px-2.5 py-1.5 text-[11px] font-semibold text-[#FAF6F0]/85 hover:bg-[#C63D2F]/30 cursor-pointer"
              title="Sign Out"
            >
              <LogOut className="h-3 w-3" aria-hidden="true" />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile / Tablet Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden bg-[#141311]/70">
          <div className="flex w-72 flex-col bg-[#2A190F] text-[#FAF6F0] p-4">
            <div className="flex items-center justify-between border-b border-[#FAF6F0]/12 pb-3 mb-3">
              <span className="font-display text-lg font-bold">CAFETINA ERP</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 rounded-lg hover:bg-white/10"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto space-y-1">
              {visibleNav.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      setActiveModule(item.key);
                      setMobileMenuOpen(false);
                    }}
                    className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-xs font-semibold ${
                      activeModule === item.key ? 'bg-[#C87A3B] text-[#FAF6F0]' : 'text-[#FAF6F0]/80'
                    }`}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="border-t border-[#FAF6F0]/12 pt-3 flex gap-2">
              <button
                type="button"
                onClick={onExitToSite}
                className="flex-1 rounded-lg border border-white/20 py-2 text-xs font-semibold"
              >
                Public Site
              </button>
              <button
                type="button"
                onClick={() => {
                  clearCrmSession();
                  setUser(null);
                  setToken(null);
                }}
                className="rounded-lg bg-[#C63D2F] px-3 py-2 text-xs font-semibold"
              >
                Sign Out
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-[#3B2314]/12 bg-[#FAF6F0]/95 backdrop-blur-sm px-5 lg:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open ERP navigation"
              className="lg:hidden rounded-lg border border-[#3B2314]/20 bg-white p-2 text-[#3B2314]"
            >
              <Menu className="h-4 w-4" aria-hidden="true" />
            </button>
            <p className="text-xs font-semibold text-[#3B2314]/70">
              {NAV_ITEMS.find((n) => n.key === activeModule)?.label || 'Workspace'}
            </p>
          </div>

          <div className="flex items-center gap-3">
            {liveToast && (
              <button
                type="button"
                onClick={() => {
                  setLiveToast(null);
                  setActiveModule('orders');
                }}
                className="rounded-lg bg-[#2E4F38] px-3 py-1.5 text-xs font-semibold text-[#FAF6F0] cursor-pointer"
              >
                {liveToast}
              </button>
            )}
            <button
              type="button"
              onClick={handleRefresh}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#3B2314]/20 bg-white px-3 py-1.5 text-xs font-semibold text-[#3B2314] hover:bg-[#EFE7D8] cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingData ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span className="hidden sm:inline">Refresh</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-5 lg:p-8 max-w-[1440px] w-full mx-auto">
          {!crmData ? (
            <div className="py-20 text-center text-sm text-[#3B2314]/65">
              Loading live CAFETINA database...
            </div>
          ) : (
            <>
              {activeModule === 'dashboard' && (
                <CrmDashboardView data={crmData} onNavigate={setActiveModule} />
              )}
              {activeModule === 'pos' && <CrmPosView data={crmData} onRefresh={handleRefresh} />}
              {activeModule === 'orders' && (
                <CrmOrdersKdsView data={crmData} onRefresh={handleRefresh} />
              )}
              {activeModule === 'menu' && (
                <CrmMenuManagerView data={crmData} onRefresh={handleRefresh} />
              )}
              {activeModule === 'customers' && (
                <CrmCustomersView data={crmData} onRefresh={handleRefresh} />
              )}
              {activeModule === 'loyalty' && (
                <CrmLoyaltyView data={crmData} onRefresh={handleRefresh} />
              )}
              {activeModule === 'reservations' && (
                <CrmReservationsEnquiriesView data={crmData} onRefresh={handleRefresh} />
              )}
              {activeModule === 'inventory' && (
                <CrmInventoryView
                  data={crmData}
                  currentUserRole={user.role}
                  onRefresh={handleRefresh}
                />
              )}
              {activeModule === 'staff' && (
                <CrmStaffView
                  data={crmData}
                  currentUserRole={user.role}
                  onRefresh={handleRefresh}
                />
              )}
              {activeModule === 'marketing' && (
                <CrmMarketingView
                  data={crmData}
                  currentUserRole={user.role}
                  onRefresh={handleRefresh}
                />
              )}
              {activeModule === 'qr_tables' && (
                <CrmQrTablesView
                  data={crmData}
                  currentUserRole={user.role}
                  sheetsConfig={sheetsConfig}
                  onRefresh={handleRefresh}
                />
              )}
              {activeModule === 'reports' && (
                <CrmReportsView
                  data={crmData}
                  currentUserRole={user.role}
                  sheetsConfig={sheetsConfig}
                  onRefresh={handleRefresh}
                />
              )}
              {activeModule === 'integrations' && (
                <CrmIntegrationsBackupsView
                  data={crmData}
                  currentUserRole={user.role}
                  sheetsConfig={sheetsConfig}
                  onRefresh={handleRefresh}
                />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
