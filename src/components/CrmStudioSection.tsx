import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Code2,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Plus,
  RefreshCw,
  Search,
  Sheet,
} from 'lucide-react';
import type { SheetAppendInstruction } from '../App.tsx';
import type { User } from 'firebase/auth';
import {
  getSheetsAccessToken,
  initGoogleSheetsAuth,
  signInWithGoogleSheets,
  signOutGoogleSheets,
} from '../lib/googleAuth.ts';
import { MENU_CATEGORIES } from '../data/seedData.ts';
import type {
  CrmDatabase,
  CrmTabKey,
  DashboardAnalytics,
  EnquiryRecord,
  MenuCategory,
  OrderRecord,
  OrderStatus,
  ReservationRecord,
  StaffRecord,
} from '../types/cafetina.ts';

const CRM_TABS: CrmTabKey[] = [
  'Order Details',
  'Menu Details',
  'Customer Details',
  'Reservations',
  'Inventory Details',
  'Customer Enquiries',
  'Payments',
  'Staff Details',
  'Feedback',
  'Daily Sales',
];

const APPS_SCRIPT_CODE_GS = `/**
 * CAFETINA — Automatic Google Sheets Webhook Receiver
 * Deploy as Web App: Execute as "Me", Who has access: "Anyone"
 */
function doGet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  return ContentService
    .createTextOutput(JSON.stringify({
      ok: true,
      service: 'CAFETINA CRM Apps Script Webhook',
      spreadsheetTitle: ss.getName(),
      tabs: ss.getSheets().map(function (s) { return s.getName(); }),
      timestamp: new Date().toISOString()
    }))
    .setMimeType(ContentService.MimeType.JSON);
}

function upsertSheetRow_(ss, tabName, headers, row, upsertKey) {
  var sheet = ss.getSheetByName(tabName) || ss.insertSheet(tabName);
  if (sheet.getLastRow() === 0 && Array.isArray(headers) && headers.length > 0) {
    sheet.appendRow(headers);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
  }
  if (upsertKey && sheet.getLastRow() > 1) {
    var colA = sheet.getRange(2, 1, sheet.getLastRow() - 1, 1).getValues();
    for (var i = 0; i < colA.length; i++) {
      if (String(colA[i][0]).trim() === String(upsertKey).trim()) {
        sheet.getRange(i + 2, 1, 1, row.length).setValues([row]);
        return;
      }
    }
  }
  sheet.appendRow(row);
}

function doPost(e) {
  try {
    var payload = JSON.parse(e.postData.contents || '{}');
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var action = String(payload.action || 'append').toLowerCase();
    var tab = payload.tab || payload.sheet || 'Customer Enquiries';

    // 1. Live customer & CRM submissions (Orders, Reservations, Enquiries, Feedback, Status Updates)
    if (Array.isArray(payload.appends) && payload.appends.length > 0) {
      payload.appends.forEach(function (item) {
        if (!item.tab || !Array.isArray(item.row)) return;
        upsertSheetRow_(ss, item.tab, item.headers, item.row, item.upsertKey);
      });
    } else if (Array.isArray(payload.row)) {
      upsertSheetRow_(ss, tab, payload.headers, payload.row, payload.upsertKey);
    }

    // 2. Full 10-Tab CRM Snapshot Sync
    if (action === 'full_sync' && payload.data && typeof payload.data === 'object') {
      Object.keys(payload.data).forEach(function (tabName) {
        var rows = payload.data[tabName];
        if (!Array.isArray(rows) || rows.length === 0) return;
        var sheet = ss.getSheetByName(tabName) || ss.insertSheet(tabName);
        sheet.clearContents();
        sheet.getRange(1, 1, rows.length, rows[0].length).setValues(rows);
        sheet.getRange(1, 1, 1, rows[0].length).setFontWeight('bold');
      });
    }

    return ContentService
      .createTextOutput(JSON.stringify({ ok: true, action: action, tab: tab }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ ok: false, error: String(err) }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}`;

interface CrmStudioSectionProps {
  defaultSpreadsheetId: string;
  hasAppsScriptWebhook: boolean;
  maskedAppsScriptUrl: string;
  lastRelayAt: string;
  lastRelayStatus: string;
  autoAppendEnabled: boolean;
  onToggleAutoAppend: (enabled: boolean) => void;
  onSpreadsheetIdChange: (id: string) => void;
  lastAutoSyncNote: string | null;
  crmVersion: number;
  onMenuUpdated: () => void;
}

interface PendingSheetConfirm {
  mode: 'provision' | 'sync' | 'auto_append';
  title: string;
  description: string;
}

export function CrmStudioSection({
  defaultSpreadsheetId,
  hasAppsScriptWebhook,
  maskedAppsScriptUrl,
  lastRelayAt,
  lastRelayStatus,
  autoAppendEnabled,
  onToggleAutoAppend,
  onSpreadsheetIdChange,
  lastAutoSyncNote,
  crmVersion,
  onMenuUpdated,
}: CrmStudioSectionProps) {
  const [activeTab, setActiveTab] = useState<CrmTabKey>('Order Details');
  const [crmData, setCrmData] = useState<(CrmDatabase & { analytics: DashboardAnalytics }) | null>(
    null
  );
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  // Google Sheets OAuth state (token held strictly in memory inside googleAuth.ts)
  const [needsAuth, setNeedsAuth] = useState(true);
  const [googleUser, setGoogleUser] = useState<User | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [spreadsheetId, setSpreadsheetId] = useState(defaultSpreadsheetId);
  const [spreadsheetUrl, setSpreadsheetUrl] = useState<string | null>(null);
  const [syncingSheets, setSyncingSheets] = useState(false);
  const [pendingConfirm, setPendingConfirm] = useState<PendingSheetConfirm | null>(null);

  // Apps Script webhook relay state
  const [appsScriptUrl, setAppsScriptUrl] = useState('');
  const [webhookConfigured, setWebhookConfigured] = useState(hasAppsScriptWebhook);
  const [maskedWebhook, setMaskedWebhook] = useState(maskedAppsScriptUrl);
  const [showAppsScriptBox, setShowAppsScriptBox] = useState(!hasAppsScriptWebhook);
  const [showScriptCode, setShowScriptCode] = useState(false);
  const [copiedScript, setCopiedScript] = useState(false);

  // Inline creation forms
  const [newOrder, setNewOrder] = useState({
    customerName: '',
    customerPhone: '',
    serviceType: 'Dine-In' as OrderRecord['serviceType'],
    tableOrAddress: 'Table 04 · Courtyard',
    paymentMethod: 'UPI' as OrderRecord['paymentMethod'],
    selectedItemId: 'ind-01',
    selectedQty: 1,
  });
  const [newOrderLines, setNewOrderLines] = useState<{ menuItemId: string; quantity: number }[]>([]);
  const [creatingOrder, setCreatingOrder] = useState(false);
  const [newCustomer, setNewCustomer] = useState({ name: '', phone: '', email: '' });
  const [newStaff, setNewStaff] = useState({
    name: '',
    role: '',
    station: 'Indian Hearth',
    shift: 'Full Day' as StaffRecord['shift'],
    phone: '',
  });
  const [newMenuDish, setNewMenuDish] = useState({
    name: '',
    category: 'Indian Food' as MenuCategory,
    price: 240,
    description: '',
  });
  const [newReservation, setNewReservation] = useState({
    guestName: '',
    phone: '',
    email: '',
    date: new Date().toISOString().slice(0, 10),
    timeSlot: '19:30',
    partySize: 4,
    seatingPreference: 'Courtyard' as ReservationRecord['seatingPreference'],
    specialRequests: '',
  });
  const [newEnquiry, setNewEnquiry] = useState({
    name: '',
    email: '',
    phone: '',
    enquiryType: 'Private Dining' as EnquiryRecord['enquiryType'],
    guests: 20,
    eventDate: new Date().toISOString().slice(0, 10),
    message: '',
  });
  const [newFeedback, setNewFeedback] = useState({
    guestName: '',
    rating: 5,
    favoriteDish: 'Masala Chai',
    comment: '',
  });
  const [editingPrices, setEditingPrices] = useState<Record<string, string>>({});

  const fetchCrmAll = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch('/api/crm/all');
      if (!res.ok) throw new Error('Failed to load CRM records.');
      const data = (await res.json()) as CrmDatabase & { analytics: DashboardAnalytics };
      setCrmData(data);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load CRM.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchCrmAll();
  }, [fetchCrmAll, crmVersion]);

  useEffect(() => {
    if (defaultSpreadsheetId && !spreadsheetId) {
      setSpreadsheetId(defaultSpreadsheetId);
      onSpreadsheetIdChange(defaultSpreadsheetId);
    }
  }, [defaultSpreadsheetId, spreadsheetId, onSpreadsheetIdChange]);

  useEffect(() => {
    setWebhookConfigured(hasAppsScriptWebhook);
    if (maskedAppsScriptUrl) setMaskedWebhook(maskedAppsScriptUrl);
  }, [hasAppsScriptWebhook, maskedAppsScriptUrl]);

  useEffect(() => {
    const unsub = initGoogleSheetsAuth(
      (user) => {
        setGoogleUser(user);
        setNeedsAuth(false);
      },
      () => {
        setGoogleUser(null);
        setNeedsAuth(true);
      }
    );
    return () => unsub();
  }, []);

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    setStatusNotice(null);
    try {
      const result = await signInWithGoogleSheets();
      setGoogleUser(result.user);
      setNeedsAuth(false);
      setStatusNotice(`Connected Google Sheets as ${result.user.email || 'Google user'}.`);
    } catch (err) {
      setStatusNotice(err instanceof Error ? err.message : 'Google sign-in cancelled or failed.');
    } finally {
      setSigningIn(false);
    }
  };

  const handleGoogleSignOut = async () => {
    await signOutGoogleSheets();
    setGoogleUser(null);
    setNeedsAuth(true);
    onToggleAutoAppend(false);
    setStatusNotice('Disconnected Google Sheets session.');
  };

  const executeConfirmedSheetOperation = async () => {
    if (!pendingConfirm) return;
    const mode = pendingConfirm.mode;
    setPendingConfirm(null);
    const token = getSheetsAccessToken();
    if (!token) {
      setNeedsAuth(true);
      setStatusNotice('Please sign in with Google to sync your spreadsheet.');
      return;
    }

    if (mode === 'auto_append') {
      if (!spreadsheetId.trim()) {
        setStatusNotice('Create or paste a Google Spreadsheet ID first before enabling live auto-append.');
        return;
      }
      onSpreadsheetIdChange(spreadsheetId.trim());
      onToggleAutoAppend(true);
      setStatusNotice(
        `Live Google Sheets Auto-Append enabled for spreadsheet ${spreadsheetId.trim()}. Every new order, reservation, enquiry, and feedback will be appended automatically.`
      );
      return;
    }

    setSyncingSheets(true);
    setStatusNotice(null);
    try {
      if (mode === 'provision') {
        const res = await fetch('/api/sheets/provision', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
        });
        const data = (await res.json()) as {
          spreadsheetId?: string;
          spreadsheetUrl?: string;
          tabsSynced?: number;
          error?: string;
        };
        if (!res.ok || !data.spreadsheetId) {
          throw new Error(data.error || 'Failed to create Google Sheet.');
        }
        setSpreadsheetId(data.spreadsheetId);
        onSpreadsheetIdChange(data.spreadsheetId);
        onToggleAutoAppend(true);
        setSpreadsheetUrl(data.spreadsheetUrl || null);
        setStatusNotice(
          `Created "CAFETINA — Café CRM & Operations" with all ${data.tabsSynced || 10} tabs synced and Auto-Append active for incoming customer forms.`
        );
      } else {
        if (!spreadsheetId.trim()) {
          throw new Error('Enter a Google Spreadsheet ID or create a new CAFETINA sheet first.');
        }
        const res = await fetch('/api/sheets/sync', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ spreadsheetId: spreadsheetId.trim() }),
        });
        const data = (await res.json()) as {
          spreadsheetUrl?: string;
          tabsSynced?: number;
          error?: string;
        };
        if (!res.ok) {
          throw new Error(data.error || 'Failed to sync spreadsheet.');
        }
        onSpreadsheetIdChange(spreadsheetId.trim());
        if (data.spreadsheetUrl) setSpreadsheetUrl(data.spreadsheetUrl);
        setStatusNotice(`Synced all ${data.tabsSynced || 10} CAFETINA CRM tabs to Google Sheets.`);
      }
    } catch (err) {
      setStatusNotice(err instanceof Error ? err.message : 'Google Sheets sync failed.');
    } finally {
      setSyncingSheets(false);
    }
  };

  const handlePullMenuFromSheet = async () => {
    const token = getSheetsAccessToken();
    if (!token) {
      setNeedsAuth(true);
      setStatusNotice('Sign in with Google first to read your Menu Details sheet.');
      return;
    }
    if (!spreadsheetId.trim()) {
      setStatusNotice('Enter your Google Spreadsheet ID first.');
      return;
    }
    setSyncingSheets(true);
    setStatusNotice(null);
    try {
      const res = await fetch('/api/sheets/pull-menu', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ spreadsheetId: spreadsheetId.trim() }),
      });
      const data = (await res.json()) as { updatedCount?: number; error?: string };
      if (!res.ok) throw new Error(data.error || 'Could not pull menu from Google Sheets.');
      setStatusNotice(`Pulled ${data.updatedCount || 0} menu items from Google Sheets.`);
      await fetchCrmAll();
      onMenuUpdated();
    } catch (err) {
      setStatusNotice(err instanceof Error ? err.message : 'Menu pull failed.');
    } finally {
      setSyncingSheets(false);
    }
  };

  const handleSaveWebhookConfig = async () => {
    setSyncingSheets(true);
    setStatusNotice(null);
    try {
      const res = await fetch('/api/sheets/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          appsScriptUrl: appsScriptUrl.trim(),
          spreadsheetId: spreadsheetId.trim(),
        }),
      });
      const data = (await res.json()) as {
        hasAppsScriptWebhook?: boolean;
        maskedAppsScriptUrl?: string;
        defaultSpreadsheetId?: string;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || 'Could not save webhook configuration.');
      setWebhookConfigured(Boolean(data.hasAppsScriptWebhook));
      setMaskedWebhook(data.maskedAppsScriptUrl || '');
      if (data.defaultSpreadsheetId) onSpreadsheetIdChange(data.defaultSpreadsheetId);
      setAppsScriptUrl('');
      setStatusNotice(
        data.hasAppsScriptWebhook
          ? 'Apps Script Webhook saved! Every customer form submission will now be pushed automatically 24/7 to your Google Sheet.'
          : 'Spreadsheet configuration saved.'
      );
    } catch (err) {
      setStatusNotice(err instanceof Error ? err.message : 'Failed to save configuration.');
    } finally {
      setSyncingSheets(false);
    }
  };

  const handleAppsScriptSync = async () => {
    setSyncingSheets(true);
    setStatusNotice(null);
    try {
      const res = await fetch('/api/sheets/apps-script-relay', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ appsScriptUrl: appsScriptUrl.trim() }),
      });
      const data = (await res.json()) as { relayed?: boolean; error?: string };
      if (!res.ok) throw new Error(data.error || 'Apps Script relay failed.');
      setWebhookConfigured(true);
      setStatusNotice('Relayed full 10-tab CRM snapshot to your Google Apps Script endpoint.');
    } catch (err) {
      setStatusNotice(err instanceof Error ? err.message : 'Apps Script sync failed.');
    } finally {
      setSyncingSheets(false);
    }
  };

  const handleCopyAppsScript = async () => {
    try {
      await navigator.clipboard.writeText(APPS_SCRIPT_CODE_GS);
      setCopiedScript(true);
      setTimeout(() => setCopiedScript(false), 2500);
    } catch {
      setStatusNotice('Select and copy the Code.gs snippet manually.');
    }
  };

  const appendToActiveSheetIfEnabled = async (appends?: SheetAppendInstruction[]) => {
    const token = getSheetsAccessToken();
    if (!autoAppendEnabled || !token || !spreadsheetId.trim() || !appends || appends.length === 0) {
      return false;
    }
    try {
      const res = await fetch('/api/sheets/append', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ spreadsheetId: spreadsheetId.trim(), appends }),
      });
      return res.ok;
    } catch {
      return false;
    }
  };

  // CRM mutation helpers
  const updateOrderStatus = async (orderId: string, status: OrderStatus) => {
    const res = await fetch(`/api/orders/${orderId}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      const data = (await res.json()) as {
        sheetAppends?: SheetAppendInstruction[];
        appsScriptRelayed?: boolean;
      };
      const apiSynced = await appendToActiveSheetIfEnabled(data.sheetAppends);
      await fetchCrmAll();
      setStatusNotice(
        apiSynced || data.appsScriptRelayed
          ? `Order updated to ${status} and synced to Google Sheets.`
          : `Order updated to ${status}.`
      );
    }
  };

  const updateMenuPriceOrAvail = async (
    id: string,
    patch: { price?: number; available?: boolean }
  ) => {
    const res = await fetch(`/api/menu/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    if (res.ok) {
      const data = (await res.json()) as {
        sheetAppends?: SheetAppendInstruction[];
        appsScriptRelayed?: boolean;
      };
      const apiSynced = await appendToActiveSheetIfEnabled(data.sheetAppends);
      await fetchCrmAll();
      onMenuUpdated();
      setStatusNotice(
        apiSynced || data.appsScriptRelayed
          ? 'Menu item updated and synced to Google Sheets.'
          : 'Menu item updated.'
      );
    }
  };

  const updateInventoryQty = async (id: string, nextQty: number) => {
    const res = await fetch(`/api/inventory/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ stockQty: Math.max(0, nextQty) }),
    });
    if (res.ok) {
      const data = (await res.json()) as {
        sheetAppends?: SheetAppendInstruction[];
        appsScriptRelayed?: boolean;
      };
      const apiSynced = await appendToActiveSheetIfEnabled(data.sheetAppends);
      await fetchCrmAll();
      if (apiSynced || data.appsScriptRelayed) {
        setStatusNotice('Inventory quantity updated and synced to Google Sheets.');
      }
    }
  };

  const updateReservationStatus = async (id: string, status: ReservationRecord['status']) => {
    const res = await fetch(`/api/reservations/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      const data = (await res.json()) as {
        sheetAppends?: SheetAppendInstruction[];
        appsScriptRelayed?: boolean;
      };
      const apiSynced = await appendToActiveSheetIfEnabled(data.sheetAppends);
      await fetchCrmAll();
      setStatusNotice(
        apiSynced || data.appsScriptRelayed
          ? `Reservation status updated to ${status} and synced to Google Sheets.`
          : `Reservation status updated to ${status}.`
      );
    }
  };

  const updateEnquiryStatus = async (id: string, status: EnquiryRecord['status']) => {
    const res = await fetch(`/api/enquiries/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      const data = (await res.json()) as {
        sheetAppends?: SheetAppendInstruction[];
        appsScriptRelayed?: boolean;
      };
      const apiSynced = await appendToActiveSheetIfEnabled(data.sheetAppends);
      await fetchCrmAll();
      setStatusNotice(
        apiSynced || data.appsScriptRelayed
          ? `Enquiry status updated to ${status} and synced to Google Sheets.`
          : `Enquiry status updated to ${status}.`
      );
    }
  };

  const updateStaffStatus = async (id: string, status: StaffRecord['status']) => {
    const res = await fetch(`/api/staff/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      const data = (await res.json()) as {
        sheetAppends?: SheetAppendInstruction[];
        appsScriptRelayed?: boolean;
      };
      const apiSynced = await appendToActiveSheetIfEnabled(data.sheetAppends);
      await fetchCrmAll();
      setStatusNotice(
        apiSynced || data.appsScriptRelayed
          ? `Staff status updated to ${status} and synced to Google Sheets.`
          : `Staff status updated to ${status}.`
      );
    }
  };

  const handleAddCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCustomer.name.trim() || !newCustomer.phone.trim()) return;
    const res = await fetch('/api/customers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newCustomer),
    });
    if (res.ok) {
      const data = (await res.json()) as {
        sheetAppends?: SheetAppendInstruction[];
        appsScriptRelayed?: boolean;
      };
      const synced = await appendToActiveSheetIfEnabled(data.sheetAppends);
      setNewCustomer({ name: '', phone: '', email: '' });
      await fetchCrmAll();
      setStatusNotice(
        synced || data.appsScriptRelayed
          ? 'Customer added to Customer Details and synced to Google Sheets.'
          : 'Customer added to Customer Details.'
      );
    }
  };

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStaff.name.trim() || !newStaff.role.trim()) return;
    const res = await fetch('/api/staff', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newStaff),
    });
    if (res.ok) {
      const data = (await res.json()) as {
        sheetAppends?: SheetAppendInstruction[];
        appsScriptRelayed?: boolean;
      };
      const synced = await appendToActiveSheetIfEnabled(data.sheetAppends);
      setNewStaff({
        name: '',
        role: '',
        station: 'Indian Hearth',
        shift: 'Full Day',
        phone: '',
      });
      await fetchCrmAll();
      setStatusNotice(
        synced || data.appsScriptRelayed
          ? 'Staff member added and synced to Google Sheets.'
          : 'Staff member added.'
      );
    }
  };

  const handleAddMenuDish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMenuDish.name.trim()) return;
    const res = await fetch('/api/menu', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newMenuDish),
    });
    if (res.ok) {
      const data = (await res.json()) as {
        sheetAppends?: SheetAppendInstruction[];
        appsScriptRelayed?: boolean;
      };
      const synced = await appendToActiveSheetIfEnabled(data.sheetAppends);
      setNewMenuDish({ name: '', category: 'Indian Food', price: 240, description: '' });
      await fetchCrmAll();
      onMenuUpdated();
      setStatusNotice(
        synced || data.appsScriptRelayed
          ? 'New dish added to live CAFETINA menu and synced to Google Sheets.'
          : 'New dish added to live CAFETINA menu.'
      );
    }
  };

  const handleAddCrmReservation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newReservation.guestName.trim() || !newReservation.phone.trim()) return;
    const res = await fetch('/api/reservations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newReservation),
    });
    if (res.ok) {
      const data = (await res.json()) as {
        reservation?: ReservationRecord;
        sheetAppends?: SheetAppendInstruction[];
        appsScriptRelayed?: boolean;
      };
      const synced = await appendToActiveSheetIfEnabled(data.sheetAppends);
      setNewReservation((prev) => ({
        ...prev,
        guestName: '',
        phone: '',
        email: '',
        specialRequests: '',
      }));
      await fetchCrmAll();
      onMenuUpdated();
      setStatusNotice(
        synced || data.appsScriptRelayed
          ? `Reservation ${data.reservation?.bookingRef || ''} logged and synced directly to Google Sheets!`
          : `Reservation ${data.reservation?.bookingRef || ''} logged.`
      );
    }
  };

  const handleAddCrmEnquiry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newEnquiry.name.trim() || !newEnquiry.email.trim() || !newEnquiry.message.trim()) return;
    const res = await fetch('/api/enquiries', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newEnquiry),
    });
    if (res.ok) {
      const data = (await res.json()) as {
        sheetAppends?: SheetAppendInstruction[];
        appsScriptRelayed?: boolean;
      };
      const synced = await appendToActiveSheetIfEnabled(data.sheetAppends);
      setNewEnquiry((prev) => ({ ...prev, name: '', email: '', phone: '', message: '' }));
      await fetchCrmAll();
      onMenuUpdated();
      setStatusNotice(
        synced || data.appsScriptRelayed
          ? 'Customer enquiry logged and synced directly to Google Sheets!'
          : 'Customer enquiry logged.'
      );
    }
  };

  const handleAddCrmFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFeedback.guestName.trim() || !newFeedback.comment.trim()) return;
    const res = await fetch('/api/feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newFeedback),
    });
    if (res.ok) {
      const data = (await res.json()) as {
        sheetAppends?: SheetAppendInstruction[];
        appsScriptRelayed?: boolean;
      };
      const synced = await appendToActiveSheetIfEnabled(data.sheetAppends);
      setNewFeedback({ guestName: '', rating: 5, favoriteDish: 'Masala Chai', comment: '' });
      await fetchCrmAll();
      onMenuUpdated();
      setStatusNotice(
        synced || data.appsScriptRelayed
          ? 'Guest feedback published and synced directly to Google Sheets!'
          : 'Guest feedback published.'
      );
    }
  };

  const handleAddOrderLine = () => {
    const qty = Math.max(1, Math.min(25, Number(newOrder.selectedQty) || 1));
    setNewOrderLines((prev) => {
      const existing = prev.find((l) => l.menuItemId === newOrder.selectedItemId);
      if (existing) {
        return prev.map((l) =>
          l.menuItemId === newOrder.selectedItemId
            ? { ...l, quantity: Math.min(25, l.quantity + qty) }
            : l
        );
      }
      return [...prev, { menuItemId: newOrder.selectedItemId, quantity: qty }];
    });
  };

  const handleCreateCrmOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusNotice(null);
    if (!newOrder.customerName.trim() || !newOrder.customerPhone.trim()) {
      setStatusNotice('Please enter Customer Name and Phone to create an order.');
      return;
    }
    const itemsToSubmit =
      newOrderLines.length > 0
        ? newOrderLines
        : [
            {
              menuItemId: newOrder.selectedItemId,
              quantity: Math.max(1, Math.min(25, Number(newOrder.selectedQty) || 1)),
            },
          ];

    setCreatingOrder(true);
    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: newOrder.customerName.trim(),
          customerPhone: newOrder.customerPhone.trim(),
          serviceType: newOrder.serviceType,
          tableOrAddress: newOrder.tableOrAddress.trim() || newOrder.serviceType,
          paymentMethod: newOrder.paymentMethod,
          items: itemsToSubmit,
        }),
      });
      const data = (await res.json()) as {
        order?: OrderRecord;
        sheetAppends?: SheetAppendInstruction[];
        appsScriptRelayed?: boolean;
        error?: string;
      };
      if (!res.ok || !data.order) {
        throw new Error(data.error || 'Could not create order.');
      }
      const apiSynced = await appendToActiveSheetIfEnabled(data.sheetAppends);
      setNewOrder((prev) => ({
        ...prev,
        customerName: '',
        customerPhone: '',
        selectedQty: 1,
      }));
      setNewOrderLines([]);
      await fetchCrmAll();
      onMenuUpdated();
      setStatusNotice(
        apiSynced || data.appsScriptRelayed
          ? `Order ${data.order.orderNumber} (₹${data.order.total}) added and synced directly to Google Sheets!`
          : `Order ${data.order.orderNumber} (₹${data.order.total}) added to Order Details, Payments & Customer Details.`
      );
    } catch (err) {
      setStatusNotice(err instanceof Error ? err.message : 'Order creation failed.');
    } finally {
      setCreatingOrder(false);
    }
  };

  const exportCurrentTabCsv = () => {
    if (!crmData) return;
    const map: Record<CrmTabKey, unknown[]> = {
      'Customer Details': crmData.customers,
      'Staff Details': crmData.staff,
      'Order Details': crmData.orders,
      'Inventory Details': crmData.inventory,
      'Menu Details': crmData.menu,
      Payments: crmData.payments,
      'Customer Enquiries': crmData.enquiries,
      Reservations: crmData.reservations,
      Feedback: crmData.feedback,
      'Daily Sales': crmData.dailySales,
    };
    const rows = map[activeTab] as Record<string, unknown>[];
    if (!rows || rows.length === 0) return;
    const headers = Object.keys(rows[0]);
    const csvLines = [
      headers.join(','),
      ...rows.map((r) =>
        headers
          .map((h) => {
            const val = typeof r[h] === 'object' ? JSON.stringify(r[h]) : String(r[h] ?? '');
            return `"${val.replace(/"/g, '""')}"`;
          })
          .join(',')
      ),
    ];
    const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cafetina-${activeTab.toLowerCase().replace(/\s+/g, '-')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const q = searchTerm.trim().toLowerCase();

  const filteredData = useMemo(() => {
    if (!crmData) return null;
    const match = (text: string) => !q || text.toLowerCase().includes(q);
    return {
      customers: crmData.customers.filter((c) => match(`${c.name} ${c.phone} ${c.email} ${c.favoriteDish}`)),
      staff: crmData.staff.filter((s) => match(`${s.name} ${s.role} ${s.station}`)),
      orders: crmData.orders.filter((o) => match(`${o.orderNumber} ${o.customerName} ${o.status} ${o.tableOrAddress}`)),
      inventory: crmData.inventory.filter((i) => match(`${i.ingredient} ${i.category} ${i.supplier}`)),
      menu: crmData.menu.filter((m) => match(`${m.name} ${m.category} ${m.description}`)),
      payments: crmData.payments.filter((p) => match(`${p.orderNumber} ${p.customerName} ${p.method} ${p.transactionRef}`)),
      enquiries: crmData.enquiries.filter((e) => match(`${e.name} ${e.email} ${e.enquiryType} ${e.message}`)),
      reservations: crmData.reservations.filter((r) => match(`${r.bookingRef} ${r.guestName} ${r.seatingPreference} ${r.date}`)),
      feedback: crmData.feedback.filter((f) => match(`${f.guestName} ${f.favoriteDish} ${f.comment}`)),
      dailySales: crmData.dailySales.filter((d) => match(`${d.date} ${d.topCategory}`)),
    };
  }, [crmData, q]);

  return (
    <section
      id="crm"
      className="bg-[#FAF6F0] text-[#181614] border-t border-[#181614]/12 py-20"
    >
      <div className="mx-auto max-w-[1360px] px-6 lg:px-10">
        {/* CRM Studio Header & Google Sheets Controls */}
        <div className="flex flex-col gap-6 border-b border-[#181614]/12 pb-8 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-[#4F6339]">
              <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
              <span>CAFETINA Operations &amp; Google Sheets CRM</span>
            </div>
            <h2 className="mt-2 font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#181614]">
              10-Sheet Live Café Console
            </h2>
            <p className="mt-2 max-w-2xl text-sm text-[#181614]/70">
              Manage orders, edit menu prices, track kitchen stock, and synchronize all 10
              operational tabs directly with Google Sheets or Google Apps Script.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {needsAuth ? (
              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={signingIn}
                className="gsi-material-button"
              >
                <div className="gsi-material-button-state" />
                <div className="gsi-material-button-content-wrapper">
                  <div className="gsi-material-button-icon">
                    <svg version="1.1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" style={{ display: 'block' }}>
                      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                      <path fill="none" d="M0 0h48v48H0z" />
                    </svg>
                  </div>
                  <span className="gsi-material-button-contents">
                    {signingIn ? 'Connecting...' : 'Sign in with Google'}
                  </span>
                </div>
              </button>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-[#4F6339]">
                  Connected: {googleUser?.email}
                </span>
                <button
                  type="button"
                  onClick={handleGoogleSignOut}
                  className="rounded-lg border border-[#181614]/20 bg-white px-3 py-2 text-xs font-semibold text-[#181614] hover:bg-[#F1E9DC] cursor-pointer"
                >
                  Sign Out
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowAppsScriptBox((v) => !v)}
              className="rounded-lg border border-[#181614]/20 bg-white px-3.5 py-2 text-xs font-semibold text-[#181614] hover:bg-[#F1E9DC] cursor-pointer whitespace-nowrap shrink-0"
            >
              Apps Script Webhook {webhookConfigured ? '· Active' : ''}
            </button>

            <button
              type="button"
              onClick={exportCurrentTabCsv}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#181614] px-3.5 py-2 text-xs font-semibold text-[#FAF6F0] hover:bg-[#D95D24] cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        {/* Google Sheets Sync & Auto-Receive Customer Data Bar */}
        <div className="mt-6 rounded-xl border border-[#181614]/12 bg-white p-5">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-1 flex-wrap items-center gap-3">
              <label className="text-xs font-semibold text-[#181614]/70 shrink-0">
                Spreadsheet ID:
              </label>
              <input
                type="text"
                value={spreadsheetId}
                onChange={(e) => {
                  const raw = e.target.value;
                  const trimmed = raw.trim();
                  if (trimmed.startsWith('AKfycb') || trimmed.includes('script.google.com')) {
                    setStatusNotice(
                      'That looks like an Apps Script Deployment ID/URL. Paste it under Apps Script Webhook, or paste your Google Sheet URL (docs.google.com/spreadsheets/d/...).'
                    );
                    return;
                  }
                  const match = raw.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
                  const cleaned = match ? match[1] : raw;
                  setSpreadsheetId(cleaned);
                  onSpreadsheetIdChange(cleaned);
                }}
                placeholder="Paste Google Spreadsheet ID or full docs.google.com/spreadsheets/d/... URL"
                className="min-w-[260px] flex-1 rounded-lg border border-[#181614]/20 bg-[#FAF6F0] px-3 py-2 font-mono text-xs text-[#181614] focus:border-[#D95D24] focus:outline-none"
              />
              {spreadsheetUrl && (
                <a
                  href={spreadsheetUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#D95D24] hover:underline"
                >
                  <span>Open Sheet</span>
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={syncingSheets}
                onClick={() => {
                  if (needsAuth) {
                    handleGoogleSignIn();
                    return;
                  }
                  if (autoAppendEnabled) {
                    onToggleAutoAppend(false);
                    setStatusNotice('Paused instant Google Sheets auto-append for this browser.');
                    return;
                  }
                  setPendingConfirm({
                    mode: 'auto_append',
                    title: 'Enable Auto-Append on Customer Forms?',
                    description: `When enabled, every new customer Order, Table Reservation, Customer Enquiry, and Feedback submitted in this session will automatically append new rows to spreadsheet "${spreadsheetId || 'selected sheet'}".`,
                  });
                }}
                className={`rounded-lg border px-3.5 py-2 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                  autoAppendEnabled
                    ? 'border-[#4F6339] bg-[#4F6339]/12 text-[#4F6339]'
                    : 'border-[#181614]/20 bg-[#FAF6F0] text-[#181614] hover:bg-[#F1E9DC]'
                }`}
              >
                {autoAppendEnabled ? 'Live Auto-Append: ON' : 'Enable Live Auto-Append'}
              </button>

              <button
                type="button"
                disabled={syncingSheets}
                onClick={() => {
                  if (needsAuth) {
                    handleGoogleSignIn();
                    return;
                  }
                  setPendingConfirm({
                    mode: 'provision',
                    title: 'Create CAFETINA Google Spreadsheet?',
                    description:
                      'This will create a new Google Spreadsheet titled "CAFETINA — Café CRM & Operations" in your Google account with all 10 tabs and populate current CRM records.',
                  });
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#4F6339] px-3.5 py-2 text-xs font-semibold text-[#FAF6F0] hover:bg-[#3f502d] disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Sheet className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Create 10-Tab Sheet</span>
              </button>

              <button
                type="button"
                disabled={syncingSheets}
                onClick={() => {
                  if (needsAuth) {
                    handleGoogleSignIn();
                    return;
                  }
                  setPendingConfirm({
                    mode: 'sync',
                    title: 'Overwrite & Sync 10 Tabs to Google Sheets?',
                    description: `This will update all 10 CAFETINA tabs (Customer Details, Staff Details, Order Details, Inventory Details, Menu Details, Payments, Customer Enquiries, Reservations, Feedback, Daily Sales) inside spreadsheet "${spreadsheetId || 'selected sheet'}".`,
                  });
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#D95D24] px-3.5 py-2 text-xs font-semibold text-[#FAF6F0] hover:bg-[#c24f1b] disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${syncingSheets ? 'animate-spin' : ''}`} aria-hidden="true" />
                <span>Push Sync to Sheet</span>
              </button>

              <button
                type="button"
                disabled={syncingSheets}
                onClick={handlePullMenuFromSheet}
                className="rounded-lg border border-[#181614]/20 bg-[#FAF6F0] px-3.5 py-2 text-xs font-semibold text-[#181614] hover:bg-[#F1E9DC] disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
              >
                Pull Menu from Sheet
              </button>
            </div>
          </div>

          {showAppsScriptBox && (
            <div className="mt-4 rounded-xl border border-[#181614]/12 bg-[#FAF6F0] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-[#181614]">
                    24/7 Automatic Customer Form Delivery (Google Apps Script Webhook)
                  </p>
                  <p className="text-[11px] text-[#181614]/70">
                    Save your Google Apps Script Web App URL so any visitor&apos;s Order,
                    Reservation, Enquiry, or Feedback is automatically written to your Google Sheet
                    even when you are offline.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowScriptCode((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#181614]/20 bg-white px-3 py-1.5 text-xs font-semibold text-[#181614] hover:bg-[#F1E9DC] cursor-pointer"
                >
                  <Code2 className="h-3.5 w-3.5 text-[#D95D24]" aria-hidden="true" />
                  <span>{showScriptCode ? 'Hide Code.gs' : 'Get Apps Script (Code.gs)'}</span>
                </button>
              </div>

              {(webhookConfigured || lastRelayStatus) && (
                <div className="flex flex-wrap items-center gap-4 text-[11px] text-[#4F6339] font-medium">
                  {maskedWebhook && <span>Saved Webhook: {maskedWebhook}</span>}
                  {lastRelayStatus && <span>Last Delivery: {lastRelayStatus}</span>}
                  {lastRelayAt && (
                    <span className="font-mono text-[#181614]/60">
                      ({new Date(lastRelayAt).toLocaleString()})
                    </span>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2.5">
                <input
                  type="url"
                  value={appsScriptUrl}
                  onChange={(e) => setAppsScriptUrl(e.target.value)}
                  placeholder="https://script.google.com/macros/s/YOUR_DEPLOYMENT_ID/exec"
                  className="min-w-[280px] flex-1 rounded-lg border border-[#181614]/20 bg-white px-3 py-2 font-mono text-xs"
                />
                <button
                  type="button"
                  disabled={syncingSheets}
                  onClick={handleSaveWebhookConfig}
                  className="rounded-lg bg-[#4F6339] px-4 py-2 text-xs font-semibold text-[#FAF6F0] hover:bg-[#3f502d] disabled:opacity-60 cursor-pointer whitespace-nowrap"
                >
                  Save Webhook
                </button>
                <button
                  type="button"
                  disabled={syncingSheets}
                  onClick={handleAppsScriptSync}
                  className="rounded-lg bg-[#181614] px-4 py-2 text-xs font-semibold text-[#FAF6F0] hover:bg-[#D95D24] disabled:opacity-60 cursor-pointer whitespace-nowrap"
                >
                  Test &amp; Sync All 10 Tabs
                </button>
              </div>

              {showScriptCode && (
                <div className="rounded-lg border border-[#181614]/15 bg-[#181614] p-4 text-[#FAF6F0]">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2.5 mb-3">
                    <p className="text-xs text-[#FAF6F0]/80">
                      1. Open your Google Sheet &rarr; <strong>Extensions &rarr; Apps Script</strong> &rarr; paste this into <strong>Code.gs</strong> &rarr; <strong>Deploy &rarr; Web app</strong> (Anyone).
                    </p>
                    <button
                      type="button"
                      onClick={handleCopyAppsScript}
                      className="inline-flex items-center gap-1.5 rounded bg-[#D95D24] px-3 py-1 text-xs font-semibold text-[#FAF6F0] hover:bg-[#c24f1b] cursor-pointer"
                    >
                      {copiedScript ? (
                        <>
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Copy Code.gs</span>
                        </>
                      )}
                    </button>
                  </div>
                  <pre className="max-h-60 overflow-auto font-mono text-[11px] leading-relaxed text-[#F5EFE4]/90">
                    {APPS_SCRIPT_CODE_GS}
                  </pre>
                </div>
              )}
            </div>
          )}

          {webhookConfigured && !showAppsScriptBox && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#181614]/10 pt-3 text-xs">
              <span className="font-medium text-[#4F6339]">
                Google Apps Script Live Sync Active · Table Reservations, Orders, Payments, Enquiries, Feedback, Menu, Inventory, Staff &amp; Daily Sales sync automatically
                {lastRelayStatus ? ` · ${lastRelayStatus}` : ''}
              </span>
              <button
                type="button"
                disabled={syncingSheets}
                onClick={handleAppsScriptSync}
                className="rounded-md bg-[#181614] px-3 py-1.5 text-[11px] font-semibold text-[#FAF6F0] hover:bg-[#D95D24] disabled:opacity-60 cursor-pointer"
              >
                Push All 10 Tabs to Sheet Now
              </button>
            </div>
          )}

          {(statusNotice || lastAutoSyncNote) && (
            <div className="mt-3 space-y-1 text-xs font-medium text-[#4F6339]">
              {statusNotice && <p>{statusNotice}</p>}
              {lastAutoSyncNote && <p>{lastAutoSyncNote}</p>}
            </div>
          )}
        </div>

        {/* 4-Column Analytics KPI Strip */}
        {crmData && (
          <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
            <div className="rounded-xl border border-[#181614]/12 bg-white p-5">
              <p className="text-xs font-medium text-[#181614]/60">Total Recorded Revenue</p>
              <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-[#181614]">
                ₹{crmData.analytics.totalRevenue.toLocaleString('en-IN')}
              </p>
              <p className="mt-1 text-xs text-[#4F6339] tabular-nums">
                Avg Order ₹{crmData.analytics.avgOrderValue}
              </p>
            </div>

            <div className="rounded-xl border border-[#181614]/12 bg-white p-5">
              <p className="text-xs font-medium text-[#181614]/60">Active Kitchen Queue</p>
              <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-[#D95D24]">
                {crmData.analytics.activeOrdersCount}
              </p>
              <p className="mt-1 text-xs text-[#181614]/60 tabular-nums">
                {crmData.analytics.totalOrders} total orders logged
              </p>
            </div>

            <div className="rounded-xl border border-[#181614]/12 bg-white p-5">
              <p className="text-xs font-medium text-[#181614]/60">Active Reservations</p>
              <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-[#181614]">
                {crmData.analytics.confirmedReservations}
              </p>
              <p className="mt-1 text-xs text-[#181614]/60 tabular-nums">
                {crmData.analytics.pendingEnquiries} open event enquiries
              </p>
            </div>

            <div className="rounded-xl border border-[#181614]/12 bg-white p-5">
              <p className="text-xs font-medium text-[#181614]/60">Low Stock Alerts</p>
              <p
                className={`mt-2 font-mono text-2xl font-bold tabular-nums ${
                  crmData.analytics.lowStockCount > 0 ? 'text-[#C63D2F]' : 'text-[#4F6339]'
                }`}
              >
                {crmData.analytics.lowStockCount}
              </p>
              <p className="mt-1 text-xs text-[#181614]/60 tabular-nums">
                {crmData.menu.length} menu dishes · ★ {crmData.analytics.avgRating}
              </p>
            </div>
          </div>
        )}

        {/* Workspace Canvas: Sidebar Tabs + Main Table Viewport */}
        <div className="mt-8 grid gap-6 lg:grid-cols-12">
          {/* 10-Sheet Sidebar */}
          <aside className="lg:col-span-3">
            <div className="rounded-xl border border-[#181614]/12 bg-white p-3">
              <p className="px-3 py-2 text-xs font-semibold text-[#181614]/55">
                CRM Worksheet Tabs (10)
              </p>
              <nav aria-label="CRM Worksheet Tabs" className="space-y-1">
                {CRM_TABS.map((tab, idx) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setActiveTab(tab)}
                    className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-xs font-semibold transition-colors cursor-pointer ${
                      activeTab === tab
                        ? 'bg-[#181614] text-[#FAF6F0]'
                        : 'text-[#181614]/75 hover:bg-[#F1E9DC]'
                    }`}
                  >
                    <span className="truncate">
                      <span className="font-mono opacity-60 mr-2">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      {tab}
                    </span>
                  </button>
                ))}
              </nav>
            </div>
          </aside>

          {/* Main Data Viewport */}
          <div className="rounded-xl border border-[#181614]/12 bg-white p-5 sm:p-6 lg:col-span-9">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#181614]/10 pb-4">
              <div>
                <h3 className="font-display text-2xl font-bold text-[#181614]">{activeTab}</h3>
              </div>
              <div className="relative min-w-[220px]">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#181614]/45"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder={`Filter ${activeTab}...`}
                  className="w-full rounded-lg border border-[#181614]/20 bg-[#FAF6F0] py-2 pl-8 pr-3 text-xs text-[#181614] focus:border-[#D95D24] focus:outline-none"
                />
              </div>
            </div>

            {loading ? (
              <div className="space-y-3 py-8">
                {[1, 2, 3, 4].map((row) => (
                  <div key={row} className="h-10 animate-pulse rounded-lg bg-[#F1E9DC]" />
                ))}
              </div>
            ) : loadError ? (
              <div className="py-12 text-center text-sm text-[#C63D2F]">{loadError}</div>
            ) : !filteredData ? null : (
              <div className="mt-5 overflow-x-auto">
                {/* 1. ORDER DETAILS */}
                {activeTab === 'Order Details' && (
                  <div className="space-y-5">
                    <form
                      onSubmit={handleCreateCrmOrder}
                      className="rounded-lg border border-[#181614]/12 bg-[#FAF6F0] p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-[#181614]">
                          Add Order (Updates Order Details, Payments, Customer Details &amp; Google Sheet)
                        </p>
                        <span className="font-mono text-[11px] text-[#4F6339]">
                          Includes 5% GST automatically
                        </span>
                      </div>

                      <div className="grid gap-3 sm:grid-cols-5">
                        <input
                          type="text"
                          required
                          value={newOrder.customerName}
                          onChange={(e) => setNewOrder({ ...newOrder, customerName: e.target.value })}
                          placeholder="Customer Name *"
                          className="rounded-md border border-[#181614]/20 bg-white px-3 py-2 text-xs"
                        />
                        <input
                          type="tel"
                          required
                          value={newOrder.customerPhone}
                          onChange={(e) => setNewOrder({ ...newOrder, customerPhone: e.target.value })}
                          placeholder="Phone *"
                          className="rounded-md border border-[#181614]/20 bg-white px-3 py-2 text-xs"
                        />
                        <select
                          value={newOrder.serviceType}
                          onChange={(e) => {
                            const st = e.target.value as OrderRecord['serviceType'];
                            setNewOrder({
                              ...newOrder,
                              serviceType: st,
                              tableOrAddress:
                                st === 'Dine-In'
                                  ? 'Table 04 · Courtyard'
                                  : st === 'Takeaway'
                                    ? 'Pickup Counter'
                                    : '',
                            });
                          }}
                          className="rounded-md border border-[#181614]/20 bg-white px-2.5 py-2 text-xs"
                        >
                          <option value="Dine-In">Dine-In</option>
                          <option value="Takeaway">Takeaway</option>
                          <option value="Delivery">Delivery</option>
                        </select>
                        <input
                          type="text"
                          value={newOrder.tableOrAddress}
                          onChange={(e) => setNewOrder({ ...newOrder, tableOrAddress: e.target.value })}
                          placeholder="Table or Address"
                          className="rounded-md border border-[#181614]/20 bg-white px-3 py-2 text-xs"
                        />
                        <select
                          value={newOrder.paymentMethod}
                          onChange={(e) =>
                            setNewOrder({
                              ...newOrder,
                              paymentMethod: e.target.value as OrderRecord['paymentMethod'],
                            })
                          }
                          className="rounded-md border border-[#181614]/20 bg-white px-2.5 py-2 text-xs"
                        >
                          <option value="UPI">UPI</option>
                          <option value="Card">Card</option>
                          <option value="Cash">Cash</option>
                        </select>
                      </div>

                      <div className="grid gap-3 sm:grid-cols-6 items-center">
                        <select
                          value={newOrder.selectedItemId}
                          onChange={(e) => setNewOrder({ ...newOrder, selectedItemId: e.target.value })}
                          className="sm:col-span-3 rounded-md border border-[#181614]/20 bg-white px-2.5 py-2 text-xs"
                        >
                          {crmData?.menu
                            .filter((m) => m.available)
                            .map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.name} ({m.category}) — ₹{m.price}
                              </option>
                            ))}
                        </select>
                        <input
                          type="number"
                          min={1}
                          max={25}
                          value={newOrder.selectedQty}
                          onChange={(e) =>
                            setNewOrder({ ...newOrder, selectedQty: Number(e.target.value) })
                          }
                          aria-label="Order dish quantity"
                          className="rounded-md border border-[#181614]/20 bg-white px-3 py-2 font-mono text-xs tabular-nums"
                        />
                        <button
                          type="button"
                          onClick={handleAddOrderLine}
                          className="rounded-md border border-[#181614]/20 bg-white px-3 py-2 text-xs font-semibold text-[#181614] hover:bg-[#F1E9DC] cursor-pointer"
                        >
                          + Add Dish
                        </button>
                        <button
                          type="submit"
                          disabled={creatingOrder}
                          className="rounded-md bg-[#D95D24] px-3 py-2 text-xs font-semibold text-[#FAF6F0] hover:bg-[#c24f1b] disabled:opacity-60 cursor-pointer"
                        >
                          {creatingOrder ? 'Saving...' : 'Add Order & Sync'}
                        </button>
                      </div>

                      {newOrderLines.length > 0 && (
                        <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                          {newOrderLines.map((line) => {
                            const dish = crmData?.menu.find((m) => m.id === line.menuItemId);
                            return (
                              <span
                                key={line.menuItemId}
                                className="inline-flex items-center gap-1.5 rounded-md border border-[#181614]/15 bg-white px-2.5 py-1"
                              >
                                <span>
                                  {dish?.name || line.menuItemId} x{line.quantity}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setNewOrderLines((prev) =>
                                      prev.filter((l) => l.menuItemId !== line.menuItemId)
                                    )
                                  }
                                  className="text-[#C63D2F] font-semibold cursor-pointer"
                                  aria-label={`Remove ${dish?.name || line.menuItemId}`}
                                >
                                  &times;
                                </button>
                              </span>
                            );
                          })}
                        </div>
                      )}
                    </form>

                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#181614]/12 text-[#181614]/60">
                          <th className="py-2.5 pr-4 font-semibold">Order #</th>
                          <th className="py-2.5 pr-4 font-semibold">Customer</th>
                          <th className="py-2.5 pr-4 font-semibold">Service</th>
                          <th className="py-2.5 pr-4 font-semibold">Items</th>
                          <th className="py-2.5 pr-4 font-semibold text-right">Total</th>
                          <th className="py-2.5 font-semibold">Kitchen Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#181614]/8">
                        {filteredData.orders.map((o) => (
                          <tr key={o.id} className="hover:bg-[#FAF6F0]/60">
                            <td className="py-3 pr-4 font-mono font-semibold tabular-nums">
                              {o.orderNumber}
                            </td>
                            <td className="py-3 pr-4">
                              <div className="font-semibold">{o.customerName}</div>
                              <div className="text-[#181614]/60">{o.customerPhone}</div>
                            </td>
                            <td className="py-3 pr-4">
                              <div>{o.serviceType}</div>
                              <div className="text-[#181614]/60">{o.tableOrAddress}</div>
                            </td>
                            <td className="py-3 pr-4 max-w-[240px]">
                              {o.items.map((i) => `${i.name} x${i.quantity}`).join(', ')}
                            </td>
                            <td className="py-3 pr-4 text-right font-mono font-semibold tabular-nums">
                              ₹{o.total}
                            </td>
                            <td className="py-3">
                              <select
                                value={o.status}
                                onChange={(e) =>
                                  updateOrderStatus(o.id, e.target.value as OrderStatus)
                                }
                                aria-label={`Status for ${o.orderNumber}`}
                                className="rounded-md border border-[#181614]/20 bg-[#FAF6F0] px-2.5 py-1.5 text-xs font-semibold focus:border-[#D95D24] focus:outline-none cursor-pointer"
                              >
                                {(['Pending', 'Preparing', 'Ready', 'Served', 'Cancelled'] as const).map(
                                  (st) => (
                                    <option key={st} value={st}>
                                      {st}
                                    </option>
                                  )
                                )}
                              </select>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* 2. MENU DETAILS (Live Price & Availability Editor) */}
                {activeTab === 'Menu Details' && (
                  <div className="space-y-5">
                    <form
                      onSubmit={handleAddMenuDish}
                      className="grid gap-3 rounded-lg border border-[#181614]/12 bg-[#FAF6F0] p-4 sm:grid-cols-5"
                    >
                      <input
                        type="text"
                        required
                        value={newMenuDish.name}
                        onChange={(e) => setNewMenuDish({ ...newMenuDish, name: e.target.value })}
                        placeholder="New Dish Name"
                        className="rounded-md border border-[#181614]/20 bg-white px-3 py-2 text-xs"
                      />
                      <select
                        value={newMenuDish.category}
                        onChange={(e) =>
                          setNewMenuDish({
                            ...newMenuDish,
                            category: e.target.value as MenuCategory,
                          })
                        }
                        className="rounded-md border border-[#181614]/20 bg-white px-2.5 py-2 text-xs"
                      >
                        {MENU_CATEGORIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        min={10}
                        value={newMenuDish.price}
                        onChange={(e) =>
                          setNewMenuDish({ ...newMenuDish, price: Number(e.target.value) })
                        }
                        placeholder="Price ₹"
                        className="rounded-md border border-[#181614]/20 bg-white px-3 py-2 font-mono text-xs tabular-nums"
                      />
                      <input
                        type="text"
                        value={newMenuDish.description}
                        onChange={(e) =>
                          setNewMenuDish({ ...newMenuDish, description: e.target.value })
                        }
                        placeholder="Short description"
                        className="rounded-md border border-[#181614]/20 bg-white px-3 py-2 text-xs"
                      />
                      <button
                        type="submit"
                        className="inline-flex items-center justify-center gap-1 rounded-md bg-[#D95D24] px-3 py-2 text-xs font-semibold text-[#FAF6F0] hover:bg-[#c24f1b] cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Add Dish</span>
                      </button>
                    </form>

                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#181614]/12 text-[#181614]/60">
                          <th className="py-2.5 pr-4 font-semibold">Dish Name</th>
                          <th className="py-2.5 pr-4 font-semibold">Category</th>
                          <th className="py-2.5 pr-4 font-semibold">Editable Price (₹)</th>
                          <th className="py-2.5 font-semibold">Availability</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#181614]/8">
                        {filteredData.menu.map((item) => {
                          const draft = editingPrices[item.id] ?? String(item.price);
                          return (
                            <tr key={item.id} className="hover:bg-[#FAF6F0]/60">
                              <td className="py-2.5 pr-4 font-semibold">{item.name}</td>
                              <td className="py-2.5 pr-4 text-[#181614]/70">{item.category}</td>
                              <td className="py-2.5 pr-4">
                                <div className="flex items-center gap-2">
                                  <input
                                    type="number"
                                    min={10}
                                    value={draft}
                                    onChange={(e) =>
                                      setEditingPrices((prev) => ({
                                        ...prev,
                                        [item.id]: e.target.value,
                                      }))
                                    }
                                    className="w-24 rounded border border-[#181614]/20 bg-[#FAF6F0] px-2.5 py-1 font-mono text-xs tabular-nums"
                                  />
                                  {Number(draft) !== item.price && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateMenuPriceOrAvail(item.id, { price: Number(draft) })
                                      }
                                      className="rounded bg-[#181614] px-2.5 py-1 text-[11px] font-semibold text-[#FAF6F0] cursor-pointer"
                                    >
                                      Save
                                    </button>
                                  )}
                                </div>
                              </td>
                              <td className="py-2.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateMenuPriceOrAvail(item.id, { available: !item.available })
                                  }
                                  className={`rounded px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                                    item.available
                                      ? 'bg-[#4F6339]/15 text-[#4F6339]'
                                      : 'bg-[#C63D2F]/15 text-[#C63D2F]'
                                  }`}
                                >
                                  {item.available ? 'In Stock' : 'Sold Out'}
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* 3. CUSTOMER DETAILS */}
                {activeTab === 'Customer Details' && (
                  <div className="space-y-5">
                    <form
                      onSubmit={handleAddCustomer}
                      className="grid gap-3 rounded-lg border border-[#181614]/12 bg-[#FAF6F0] p-4 sm:grid-cols-4"
                    >
                      <input
                        type="text"
                        required
                        value={newCustomer.name}
                        onChange={(e) => setNewCustomer({ ...newCustomer, name: e.target.value })}
                        placeholder="Customer Name *"
                        className="rounded-md border border-[#181614]/20 bg-white px-3 py-2 text-xs"
                      />
                      <input
                        type="tel"
                        required
                        value={newCustomer.phone}
                        onChange={(e) => setNewCustomer({ ...newCustomer, phone: e.target.value })}
                        placeholder="Phone *"
                        className="rounded-md border border-[#181614]/20 bg-white px-3 py-2 text-xs"
                      />
                      <input
                        type="email"
                        value={newCustomer.email}
                        onChange={(e) => setNewCustomer({ ...newCustomer, email: e.target.value })}
                        placeholder="Email"
                        className="rounded-md border border-[#181614]/20 bg-white px-3 py-2 text-xs"
                      />
                      <button
                        type="submit"
                        className="rounded-md bg-[#D95D24] px-3 py-2 text-xs font-semibold text-[#FAF6F0] hover:bg-[#c24f1b] cursor-pointer"
                      >
                        Save Customer
                      </button>
                    </form>

                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#181614]/12 text-[#181614]/60">
                          <th className="py-2.5 pr-4 font-semibold">Guest</th>
                          <th className="py-2.5 pr-4 font-semibold">Contact</th>
                          <th className="py-2.5 pr-4 font-semibold">Loyalty</th>
                          <th className="py-2.5 pr-4 font-semibold text-right">Visits</th>
                          <th className="py-2.5 pr-4 font-semibold text-right">Total Spent</th>
                          <th className="py-2.5 font-semibold">Favorite Dish</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#181614]/8">
                        {filteredData.customers.map((c) => (
                          <tr key={c.id} className="hover:bg-[#FAF6F0]/60">
                            <td className="py-3 pr-4 font-semibold">{c.name}</td>
                            <td className="py-3 pr-4">
                              <div>{c.phone}</div>
                              <div className="text-[#181614]/60">{c.email}</div>
                            </td>
                            <td className="py-3 pr-4 font-medium text-[#D95D24]">{c.loyaltyTier}</td>
                            <td className="py-3 pr-4 text-right font-mono tabular-nums">
                              {c.visits}
                            </td>
                            <td className="py-3 pr-4 text-right font-mono font-semibold tabular-nums">
                              ₹{c.totalSpent.toLocaleString('en-IN')}
                            </td>
                            <td className="py-3 text-[#181614]/75">{c.favoriteDish}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* 4. RESERVATIONS */}
                {activeTab === 'Reservations' && (
                  <div className="space-y-5">
                    <form
                      onSubmit={handleAddCrmReservation}
                      className="rounded-lg border border-[#181614]/12 bg-[#FAF6F0] p-4 space-y-3"
                    >
                      <p className="text-xs font-semibold text-[#181614]">
                        Add Table Reservation (Updates Reservations, Customer Details &amp; Google Sheet)
                      </p>
                      <div className="grid gap-3 sm:grid-cols-6">
                        <input
                          type="text"
                          required
                          value={newReservation.guestName}
                          onChange={(e) =>
                            setNewReservation({ ...newReservation, guestName: e.target.value })
                          }
                          placeholder="Guest Name *"
                          className="rounded-md border border-[#181614]/20 bg-white px-3 py-2 text-xs"
                        />
                        <input
                          type="tel"
                          required
                          value={newReservation.phone}
                          onChange={(e) =>
                            setNewReservation({ ...newReservation, phone: e.target.value })
                          }
                          placeholder="Phone *"
                          className="rounded-md border border-[#181614]/20 bg-white px-3 py-2 text-xs"
                        />
                        <input
                          type="date"
                          required
                          value={newReservation.date}
                          onChange={(e) =>
                            setNewReservation({ ...newReservation, date: e.target.value })
                          }
                          className="rounded-md border border-[#181614]/20 bg-white px-2.5 py-2 text-xs"
                        />
                        <select
                          value={newReservation.timeSlot}
                          onChange={(e) =>
                            setNewReservation({ ...newReservation, timeSlot: e.target.value })
                          }
                          className="rounded-md border border-[#181614]/20 bg-white px-2.5 py-2 text-xs"
                        >
                          <option value="09:30">09:30 AM</option>
                          <option value="12:30">12:30 PM</option>
                          <option value="16:30">04:30 PM</option>
                          <option value="19:30">07:30 PM</option>
                          <option value="21:00">09:00 PM</option>
                        </select>
                        <select
                          value={newReservation.seatingPreference}
                          onChange={(e) =>
                            setNewReservation({
                              ...newReservation,
                              seatingPreference: e.target
                                .value as ReservationRecord['seatingPreference'],
                            })
                          }
                          className="rounded-md border border-[#181614]/20 bg-white px-2.5 py-2 text-xs"
                        >
                          <option value="Courtyard">Courtyard</option>
                          <option value="Chef Counter">Chef Counter</option>
                          <option value="Main Hall">Main Hall</option>
                          <option value="Rooftop">Rooftop</option>
                        </select>
                        <button
                          type="submit"
                          className="rounded-md bg-[#D95D24] px-3 py-2 text-xs font-semibold text-[#FAF6F0] hover:bg-[#c24f1b] cursor-pointer"
                        >
                          Add Booking &amp; Sync
                        </button>
                      </div>
                    </form>

                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#181614]/12 text-[#181614]/60">
                          <th className="py-2.5 pr-4 font-semibold">Ref</th>
                          <th className="py-2.5 pr-4 font-semibold">Guest</th>
                          <th className="py-2.5 pr-4 font-semibold">Schedule</th>
                          <th className="py-2.5 pr-4 font-semibold text-right">Party</th>
                          <th className="py-2.5 pr-4 font-semibold">Zone</th>
                          <th className="py-2.5 font-semibold">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#181614]/8">
                        {filteredData.reservations.map((r) => (
                          <tr key={r.id} className="hover:bg-[#FAF6F0]/60">
                            <td className="py-3 pr-4 font-mono font-semibold">{r.bookingRef}</td>
                            <td className="py-3 pr-4">
                              <div className="font-semibold">{r.guestName}</div>
                              <div className="text-[#181614]/60">{r.phone}</div>
                            </td>
                            <td className="py-3 pr-4 font-mono tabular-nums">
                              {r.date} · {r.timeSlot}
                            </td>
                            <td className="py-3 pr-4 text-right font-mono tabular-nums">
                              {r.partySize}
                            </td>
                            <td className="py-3 pr-4">{r.seatingPreference}</td>
                            <td className="py-3">
                              <select
                                value={r.status}
                                onChange={(e) =>
                                  updateReservationStatus(
                                    r.id,
                                    e.target.value as ReservationRecord['status']
                                  )
                                }
                                className="rounded border border-[#181614]/20 bg-[#FAF6F0] px-2.5 py-1 text-xs font-semibold cursor-pointer"
                              >
                                {(['Confirmed', 'Seated', 'Completed', 'Cancelled'] as const).map(
                                  (st) => (
                                    <option key={st} value={st}>
                                      {st}
                                    </option>
                                  )
                                )}
                              </select>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* 5. INVENTORY DETAILS */}
                {activeTab === 'Inventory Details' && (
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#181614]/12 text-[#181614]/60">
                        <th className="py-2.5 pr-4 font-semibold">Ingredient</th>
                        <th className="py-2.5 pr-4 font-semibold">Category</th>
                        <th className="py-2.5 pr-4 font-semibold">Supplier</th>
                        <th className="py-2.5 pr-4 font-semibold">Stock Level</th>
                        <th className="py-2.5 font-semibold">Condition</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#181614]/8">
                      {filteredData.inventory.map((item) => {
                        const isLow = item.stockQty <= item.reorderLevel;
                        return (
                          <tr key={item.id} className="hover:bg-[#FAF6F0]/60">
                            <td className="py-3 pr-4 font-semibold">{item.ingredient}</td>
                            <td className="py-3 pr-4 text-[#181614]/70">{item.category}</td>
                            <td className="py-3 pr-4 text-[#181614]/70">{item.supplier}</td>
                            <td className="py-3 pr-4">
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => updateInventoryQty(item.id, item.stockQty - 1)}
                                  className="h-6 w-6 rounded border border-[#181614]/20 font-mono hover:bg-[#F1E9DC] cursor-pointer"
                                >
                                  -
                                </button>
                                <span className="min-w-[60px] text-center font-mono font-semibold tabular-nums">
                                  {item.stockQty} {item.unit}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => updateInventoryQty(item.id, item.stockQty + 1)}
                                  className="h-6 w-6 rounded border border-[#181614]/20 font-mono hover:bg-[#F1E9DC] cursor-pointer"
                                >
                                  +
                                </button>
                              </div>
                            </td>
                            <td className="py-3">
                              {isLow ? (
                                <span className="inline-flex items-center gap-1 font-semibold text-[#C63D2F]">
                                  <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                                  Reorder Below {item.reorderLevel} {item.unit}
                                </span>
                              ) : (
                                <span className="font-medium text-[#4F6339]">Healthy Stock</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}

                {/* 6. CUSTOMER ENQUIRIES */}
                {activeTab === 'Customer Enquiries' && (
                  <div className="space-y-5">
                    <form
                      onSubmit={handleAddCrmEnquiry}
                      className="rounded-lg border border-[#181614]/12 bg-[#FAF6F0] p-4 space-y-3"
                    >
                      <p className="text-xs font-semibold text-[#181614]">
                        Log Customer Enquiry (Syncs directly to Customer Enquiries &amp; Google Sheet)
                      </p>
                      <div className="grid gap-3 sm:grid-cols-6">
                        <input
                          type="text"
                          required
                          value={newEnquiry.name}
                          onChange={(e) => setNewEnquiry({ ...newEnquiry, name: e.target.value })}
                          placeholder="Name *"
                          className="rounded-md border border-[#181614]/20 bg-white px-3 py-2 text-xs"
                        />
                        <input
                          type="email"
                          required
                          value={newEnquiry.email}
                          onChange={(e) => setNewEnquiry({ ...newEnquiry, email: e.target.value })}
                          placeholder="Email *"
                          className="rounded-md border border-[#181614]/20 bg-white px-3 py-2 text-xs"
                        />
                        <select
                          value={newEnquiry.enquiryType}
                          onChange={(e) =>
                            setNewEnquiry({
                              ...newEnquiry,
                              enquiryType: e.target.value as EnquiryRecord['enquiryType'],
                            })
                          }
                          className="rounded-md border border-[#181614]/20 bg-white px-2.5 py-2 text-xs"
                        >
                          <option value="Private Dining">Private Dining</option>
                          <option value="Catering">Catering</option>
                          <option value="Corporate Event">Corporate Event</option>
                          <option value="General">General</option>
                        </select>
                        <input
                          type="text"
                          required
                          value={newEnquiry.message}
                          onChange={(e) => setNewEnquiry({ ...newEnquiry, message: e.target.value })}
                          placeholder="Enquiry details *"
                          className="sm:col-span-2 rounded-md border border-[#181614]/20 bg-white px-3 py-2 text-xs"
                        />
                        <button
                          type="submit"
                          className="rounded-md bg-[#D95D24] px-3 py-2 text-xs font-semibold text-[#FAF6F0] hover:bg-[#c24f1b] cursor-pointer"
                        >
                          Add Enquiry &amp; Sync
                        </button>
                      </div>
                    </form>

                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#181614]/12 text-[#181614]/60">
                          <th className="py-2.5 pr-4 font-semibold">Contact</th>
                          <th className="py-2.5 pr-4 font-semibold">Type &amp; Date</th>
                          <th className="py-2.5 pr-4 font-semibold">Message</th>
                          <th className="py-2.5 font-semibold">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#181614]/8">
                        {filteredData.enquiries.map((e) => (
                          <tr key={e.id} className="hover:bg-[#FAF6F0]/60">
                            <td className="py-3 pr-4">
                              <div className="font-semibold">{e.name}</div>
                              <div className="text-[#181614]/60">{e.email}</div>
                            </td>
                            <td className="py-3 pr-4">
                              <div className="font-medium">{e.enquiryType}</div>
                              <div className="font-mono text-[#181614]/60 tabular-nums">
                                {e.eventDate} · {e.guests} guests
                              </div>
                            </td>
                            <td className="py-3 pr-4 max-w-[260px] text-[#181614]/80">
                              {e.message}
                            </td>
                            <td className="py-3">
                              <select
                                value={e.status}
                                onChange={(ev) =>
                                  updateEnquiryStatus(e.id, ev.target.value as EnquiryRecord['status'])
                                }
                                className="rounded border border-[#181614]/20 bg-[#FAF6F0] px-2.5 py-1 text-xs font-semibold cursor-pointer"
                              >
                                {(['New', 'In Review', 'Resolved'] as const).map((st) => (
                                  <option key={st} value={st}>
                                    {st}
                                  </option>
                                ))}
                              </select>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* 7. PAYMENTS */}
                {activeTab === 'Payments' && (
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#181614]/12 text-[#181614]/60">
                        <th className="py-2.5 pr-4 font-semibold">Ref</th>
                        <th className="py-2.5 pr-4 font-semibold">Order</th>
                        <th className="py-2.5 pr-4 font-semibold">Customer</th>
                        <th className="py-2.5 pr-4 font-semibold">Method</th>
                        <th className="py-2.5 pr-4 font-semibold text-right">Amount</th>
                        <th className="py-2.5 font-semibold">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#181614]/8">
                      {filteredData.payments.map((p) => (
                        <tr key={p.id} className="hover:bg-[#FAF6F0]/60">
                          <td className="py-3 pr-4 font-mono">{p.transactionRef}</td>
                          <td className="py-3 pr-4 font-mono font-semibold">{p.orderNumber}</td>
                          <td className="py-3 pr-4 font-medium">{p.customerName}</td>
                          <td className="py-3 pr-4">{p.method}</td>
                          <td className="py-3 pr-4 text-right font-mono font-semibold tabular-nums">
                            ₹{p.amount}
                          </td>
                          <td className="py-3 font-semibold text-[#4F6339]">{p.status}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}

                {/* 8. STAFF DETAILS */}
                {activeTab === 'Staff Details' && (
                  <div className="space-y-5">
                    <form
                      onSubmit={handleAddStaff}
                      className="grid gap-3 rounded-lg border border-[#181614]/12 bg-[#FAF6F0] p-4 sm:grid-cols-5"
                    >
                      <input
                        type="text"
                        required
                        value={newStaff.name}
                        onChange={(e) => setNewStaff({ ...newStaff, name: e.target.value })}
                        placeholder="Staff Name *"
                        className="rounded-md border border-[#181614]/20 bg-white px-3 py-2 text-xs"
                      />
                      <input
                        type="text"
                        required
                        value={newStaff.role}
                        onChange={(e) => setNewStaff({ ...newStaff, role: e.target.value })}
                        placeholder="Role *"
                        className="rounded-md border border-[#181614]/20 bg-white px-3 py-2 text-xs"
                      />
                      <input
                        type="text"
                        value={newStaff.station}
                        onChange={(e) => setNewStaff({ ...newStaff, station: e.target.value })}
                        placeholder="Station"
                        className="rounded-md border border-[#181614]/20 bg-white px-3 py-2 text-xs"
                      />
                      <select
                        value={newStaff.shift}
                        onChange={(e) =>
                          setNewStaff({
                            ...newStaff,
                            shift: e.target.value as StaffRecord['shift'],
                          })
                        }
                        className="rounded-md border border-[#181614]/20 bg-white px-2.5 py-2 text-xs"
                      >
                        <option value="Morning">Morning</option>
                        <option value="Evening">Evening</option>
                        <option value="Full Day">Full Day</option>
                      </select>
                      <button
                        type="submit"
                        className="rounded-md bg-[#D95D24] px-3 py-2 text-xs font-semibold text-[#FAF6F0] hover:bg-[#c24f1b] cursor-pointer"
                      >
                        Add Staff
                      </button>
                    </form>

                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#181614]/12 text-[#181614]/60">
                          <th className="py-2.5 pr-4 font-semibold">Team Member</th>
                          <th className="py-2.5 pr-4 font-semibold">Role</th>
                          <th className="py-2.5 pr-4 font-semibold">Station</th>
                          <th className="py-2.5 pr-4 font-semibold">Shift</th>
                          <th className="py-2.5 font-semibold">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#181614]/8">
                        {filteredData.staff.map((s) => (
                          <tr key={s.id} className="hover:bg-[#FAF6F0]/60">
                            <td className="py-3 pr-4">
                              <div className="font-semibold">{s.name}</div>
                              <div className="text-[#181614]/60">{s.phone}</div>
                            </td>
                            <td className="py-3 pr-4">{s.role}</td>
                            <td className="py-3 pr-4">{s.station}</td>
                            <td className="py-3 pr-4">{s.shift}</td>
                            <td className="py-3">
                              <select
                                value={s.status}
                                onChange={(e) =>
                                  updateStaffStatus(s.id, e.target.value as StaffRecord['status'])
                                }
                                className="rounded border border-[#181614]/20 bg-[#FAF6F0] px-2.5 py-1 text-xs font-semibold cursor-pointer"
                              >
                                <option value="On Duty">On Duty</option>
                                <option value="Off Duty">Off Duty</option>
                                <option value="On Leave">On Leave</option>
                              </select>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* 9. FEEDBACK */}
                {activeTab === 'Feedback' && (
                  <div className="space-y-5">
                    <form
                      onSubmit={handleAddCrmFeedback}
                      className="rounded-lg border border-[#181614]/12 bg-[#FAF6F0] p-4 space-y-3"
                    >
                      <p className="text-xs font-semibold text-[#181614]">
                        Log Guest Feedback (Publishes to Guest Voices &amp; Syncs to Google Sheet)
                      </p>
                      <div className="grid gap-3 sm:grid-cols-6">
                        <input
                          type="text"
                          required
                          value={newFeedback.guestName}
                          onChange={(e) =>
                            setNewFeedback({ ...newFeedback, guestName: e.target.value })
                          }
                          placeholder="Guest Name *"
                          className="rounded-md border border-[#181614]/20 bg-white px-3 py-2 text-xs"
                        />
                        <input
                          type="text"
                          value={newFeedback.favoriteDish}
                          onChange={(e) =>
                            setNewFeedback({ ...newFeedback, favoriteDish: e.target.value })
                          }
                          placeholder="Favorite Dish"
                          className="rounded-md border border-[#181614]/20 bg-white px-3 py-2 text-xs"
                        />
                        <select
                          value={newFeedback.rating}
                          onChange={(e) =>
                            setNewFeedback({ ...newFeedback, rating: Number(e.target.value) })
                          }
                          className="rounded-md border border-[#181614]/20 bg-white px-2.5 py-2 text-xs"
                        >
                          {[5, 4, 3, 2, 1].map((r) => (
                            <option key={r} value={r}>
                              {r} ★ Rating
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          required
                          value={newFeedback.comment}
                          onChange={(e) =>
                            setNewFeedback({ ...newFeedback, comment: e.target.value })
                          }
                          placeholder="Feedback Comment *"
                          className="sm:col-span-2 rounded-md border border-[#181614]/20 bg-white px-3 py-2 text-xs"
                        />
                        <button
                          type="submit"
                          className="rounded-md bg-[#D95D24] px-3 py-2 text-xs font-semibold text-[#FAF6F0] hover:bg-[#c24f1b] cursor-pointer"
                        >
                          Add Feedback &amp; Sync
                        </button>
                      </div>
                    </form>

                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#181614]/12 text-[#181614]/60">
                          <th className="py-2.5 pr-4 font-semibold">Guest</th>
                          <th className="py-2.5 pr-4 font-semibold">Rating</th>
                          <th className="py-2.5 pr-4 font-semibold">Favorite Dish</th>
                          <th className="py-2.5 pr-4 font-semibold">Comment</th>
                          <th className="py-2.5 font-semibold">Date</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#181614]/8">
                        {filteredData.feedback.map((f) => (
                          <tr key={f.id} className="hover:bg-[#FAF6F0]/60">
                            <td className="py-3 pr-4 font-semibold">{f.guestName}</td>
                            <td className="py-3 pr-4 font-mono tabular-nums text-[#D95D24]">
                              {f.rating}.0 ★
                            </td>
                            <td className="py-3 pr-4">{f.favoriteDish}</td>
                            <td className="py-3 pr-4 max-w-[320px]">{f.comment}</td>
                            <td className="py-3 font-mono tabular-nums">{f.visitDate}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* 10. DAILY SALES */}
                {activeTab === 'Daily Sales' && (
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#181614]/12 text-[#181614]/60">
                        <th className="py-2.5 pr-4 font-semibold">Date</th>
                        <th className="py-2.5 pr-4 font-semibold text-right">Orders</th>
                        <th className="py-2.5 pr-4 font-semibold text-right">Dine-In</th>
                        <th className="py-2.5 pr-4 font-semibold text-right">Takeaway / Del</th>
                        <th className="py-2.5 pr-4 font-semibold text-right">Gross Revenue</th>
                        <th className="py-2.5 pr-4 font-semibold text-right">Avg Order</th>
                        <th className="py-2.5 font-semibold">Top Category</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#181614]/8">
                      {filteredData.dailySales.map((d) => (
                        <tr key={d.date} className="hover:bg-[#FAF6F0]/60">
                          <td className="py-3 pr-4 font-mono font-semibold tabular-nums">{d.date}</td>
                          <td className="py-3 pr-4 text-right font-mono tabular-nums">
                            {d.totalOrders}
                          </td>
                          <td className="py-3 pr-4 text-right font-mono tabular-nums">
                            ₹{d.dineInRevenue.toLocaleString('en-IN')}
                          </td>
                          <td className="py-3 pr-4 text-right font-mono tabular-nums">
                            ₹{d.takeawayRevenue.toLocaleString('en-IN')}
                          </td>
                          <td className="py-3 pr-4 text-right font-mono font-bold tabular-nums text-[#4F6339]">
                            ₹{d.grossRevenue.toLocaleString('en-IN')}
                          </td>
                          <td className="py-3 pr-4 text-right font-mono tabular-nums">
                            ₹{d.avgOrderValue}
                          </td>
                          <td className="py-3">{d.topCategory}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Explicit User Confirmation Dialog for Google Sheets Write/Overwrite Operations */}
      {pendingConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#141311]/70 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="sheets-confirm-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#181614]/15 bg-[#FAF6F0] p-6 text-[#181614] shadow-2xl">
            <h3 id="sheets-confirm-title" className="font-display text-2xl font-bold">
              {pendingConfirm.title}
            </h3>
            <p className="mt-3 text-sm leading-relaxed text-[#181614]/80">
              {pendingConfirm.description}
            </p>
            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setPendingConfirm(null)}
                className="rounded-lg border border-[#181614]/20 bg-white px-4 py-2 text-xs font-semibold text-[#181614] hover:bg-[#F1E9DC] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={executeConfirmedSheetOperation}
                className="rounded-lg bg-[#D95D24] px-4 py-2 text-xs font-semibold text-[#FAF6F0] hover:bg-[#c24f1b] cursor-pointer"
              >
                {pendingConfirm.mode === 'auto_append' ? 'Enable Auto-Append' : 'Confirm & Sync'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
