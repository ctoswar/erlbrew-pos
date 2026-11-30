import React, { lazy, Suspense, useState, useEffect, useCallback } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Order, Staff, InventoryItem, DiscountType } from "../types";
import { formatCurrency, parseServerDatetime, toLocalDateStr } from "../utils";
import { apiGet, apiAdminGet, clearAllOrders, getAuthToken, resetCogs, resetInventoryCosts } from "../utils/api";
import { useViewport } from "../hooks/useViewport";
import { LocationSelector } from "./LocationSelector";
import { useLocation } from "../contexts/LocationContext";
import { AdminSidebarNav } from "./admin/AdminSidebarNav";
import { navItemLabel, type AdminTab } from "./admin/nav";
import { ConfirmModal, Skeleton } from "./admin/ui";

const Dashboard = lazy(() => import("./Dashboard").then(({ Dashboard }) => ({ default: Dashboard })));
const AdminInsights = lazy(() => import("./AdminInsights").then(({ AdminInsights }) => ({ default: AdminInsights })));
const AdminReports = lazy(() => import("./AdminReports").then(({ AdminReports }) => ({ default: AdminReports })));
const OrderHistory = lazy(() => import("./OrderHistory").then(({ OrderHistory }) => ({ default: OrderHistory })));
const AdminMenu = lazy(() => import("./AdminMenu").then(({ AdminMenu }) => ({ default: AdminMenu })));
const AdminStaff = lazy(() => import("./AdminStaff").then(({ AdminStaff }) => ({ default: AdminStaff })));
const AdminInventory = lazy(() => import("./AdminInventory").then(({ AdminInventory }) => ({ default: AdminInventory })));
const AdminIntegrations = lazy(() => import("./AdminIntegrations").then(({ AdminIntegrations }) => ({ default: AdminIntegrations })));
const AdminEmailMarketing = lazy(() => import("./AdminEmailMarketing").then(({ AdminEmailMarketing }) => ({ default: AdminEmailMarketing })));
const AdminPrintSettings = lazy(() => import("./AdminPrintSettings").then(({ AdminPrintSettings }) => ({ default: AdminPrintSettings })));
const AdminDisplayMessages = lazy(() => import("./AdminDisplayMessages").then(({ AdminDisplayMessages }) => ({ default: AdminDisplayMessages })));
const ZReportScreen = lazy(() => import("./ZReportScreen").then(({ ZReportScreen }) => ({ default: ZReportScreen })));
const CashDrawerScreen = lazy(() => import("./CashDrawerScreen").then(({ CashDrawerScreen }) => ({ default: CashDrawerScreen })));
const TimeKeeping = lazy(() => import("./TimeKeeping").then(({ TimeKeeping }) => ({ default: TimeKeeping })));
const AdminPayroll = lazy(() => import("./AdminPayroll").then(({ AdminPayroll }) => ({ default: AdminPayroll })));
const AdminSupplierInvoices = lazy(() => import("./AdminSupplierInvoices").then(({ AdminSupplierInvoices }) => ({ default: AdminSupplierInvoices })));
const AdminAuditLog = lazy(() => import("./AdminAuditLog").then(({ AdminAuditLog }) => ({ default: AdminAuditLog })));
const AdminCustomers = lazy(() => import("./AdminCustomers").then(({ AdminCustomers }) => ({ default: AdminCustomers })));
const AdminLocations = lazy(() => import("./AdminLocations").then(({ AdminLocations }) => ({ default: AdminLocations })));
const AdminTransfers = lazy(() => import("./AdminTransfers").then(({ AdminTransfers }) => ({ default: AdminTransfers })));

const STORAGE_KEY_ORDERS = 'erlbrew_admin_orders';
const STORAGE_KEY_INVENTORY = 'erlbrew_admin_inventory';
const STORAGE_KEY_LAST_SYNC = 'erlbrew_admin_last_sync';

interface Props {
  staff: Staff;
  onLogout: () => void;
}

export const AdminDashboard: React.FC<Props> = ({ staff, onLogout }) => {
  const { currentLocationId } = useLocation();
  const { isDesktop } = useViewport();
  /** Below 1024px the grouped nav slides over the content instead of docking. */
  const isCompactNav = !isDesktop;
  const reduceMotion = useReducedMotion();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<AdminTab>('dashboard');
  const [orders, setOrders] = useState<Order[]>([]);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [lastSync, setLastSync] = useState<string | null>(null);
  const [syncStatus, setSyncStatus] = useState<'idle' | 'syncing' | 'ok' | 'error'>('idle');
  const [serverMsg, setServerMsg] = useState<{ text: string; type: 'success' | 'error' } | null>(null);
  const [sqlBusy, setSqlBusy] = useState(false);
  const [sqlMsg, setSqlMsg] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  // Settings > Danger Zone
  const [dangerAction, setDangerAction] = useState<'cogs-range' | 'cogs-all' | 'inventory-costs' | null>(null);
  const [dangerBusy, setDangerBusy] = useState(false);
  const [dangerMsg, setDangerMsg] = useState<{ text: string; type: 'success' | 'error' } | null>(null);
  const [dangerStart, setDangerStart] = useState(() => toLocalDateStr());
  const [dangerEnd, setDangerEnd] = useState(() => toLocalDateStr());

  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const onChange = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  }, []);

  // Load from localStorage on mount
  useEffect(() => {
    const storedOrders = localStorage.getItem(STORAGE_KEY_ORDERS);
    const storedInventory = localStorage.getItem(STORAGE_KEY_INVENTORY);
    const storedSync = localStorage.getItem(STORAGE_KEY_LAST_SYNC);

    if (storedOrders) {
      try {
        const parsed = JSON.parse(storedOrders);
        setOrders(parsed.map((o: Record<string, unknown>) => ({
          id: String(o.id ?? ''),
        items: Array.isArray(o.items) ? o.items.map((it: any) => ({
          item: { id: it.menu_item_id || '', name: it.menu_item_name || it.name || 'Unknown', category: '', price: Number(it.price) || 0, badge: '', description: '', emoji: '' },
          qty: it.qty || 1, notes: it.notes || '',
          modifiers: (it.modifiers || []).map((m: any) => ({ name: m.name || '', price: Number(m.price) || 0 })),
        })) : [],
          staff: o.staff && typeof o.staff === 'object' ? o.staff : { rfid: '', pin: '', name: 'Unknown', role: 'Barista' as const, initials: '??', color: '#666' },
          status: String(o.status ?? 'preparing') as Order['status'],
          subtotal: Number(o.subtotal ?? 0),
          tax: Number(o.tax ?? 0),
          total: Number(o.total ?? 0),
          createdAt: parseServerDatetime(String(o.createdAt ?? o.created_at ?? '')),
          completedAt: o.completedAt || o.completed_at ? parseServerDatetime(String(o.completedAt ?? o.completed_at)) : undefined,
          customerName: (o.customerName || o.table || (o.customer_name as string) || (o.table_name as string) || undefined) as string | undefined,
          type: (o.type ?? 'dine-in') as Order['type'],
          payMethod: (o.payMethod || (o.pay_method as string) || 'cash') as Order['payMethod'],
          referenceNumber: o.referenceNumber ? String(o.referenceNumber) : (o.reference_number ? String(o.reference_number) : undefined),
          cashTendered: o.cashTendered ? Number(o.cashTendered) : undefined,
          payStatus: (o.payStatus || o.pay_status || undefined) as Order['payStatus'],
          orderSource: (o.orderSource || o.order_source || 'pos') as Order['orderSource'],
          discount: (() => {
            if (o.discount && typeof o.discount === 'object') return o.discount as Order['discount'];
            if (o.discount_json) {
              try {
                const parsed = JSON.parse(String(o.discount_json));
                if (parsed && typeof parsed === 'object' && parsed.label) {
                  return { type: parsed.type as DiscountType, label: String(parsed.label), value: Number(parsed.value) || 0, amount: Number(parsed.amount) || 0 };
                }
              } catch {}
            }
            return undefined;
          })(),
        })));
      } catch {}
    }
    if (storedInventory) { try { setInventory(JSON.parse(storedInventory)); } catch {} }
    if (storedSync) setLastSync(storedSync);
  }, []);

  useEffect(() => { localStorage.setItem(STORAGE_KEY_ORDERS, JSON.stringify(orders)); }, [orders]);
  useEffect(() => { localStorage.setItem(STORAGE_KEY_INVENTORY, JSON.stringify(inventory)); }, [inventory]);

  const syncData = useCallback(async () => {
    setSyncStatus('syncing');
    try {
      const locationQuery = currentLocationId == null ? '' : `?location_id=${encodeURIComponent(String(currentLocationId))}`;
      const ordersData = await apiGet<Record<string, unknown>[]>(`/orders${locationQuery}`);
      const transformedOrders = ordersData.map((o) => ({
        id: String(o.id ?? ''),
        items: Array.isArray(o.items) ? o.items.map((it: any) => ({
          item: { id: String(it.menu_item_id || ''), name: it.menu_item_name || it.name || 'Unknown', category: it.category || '', price: Number(it.price) || 0, badge: it.badge || '', description: '', emoji: it.emoji || '☕' },
          qty: it.qty || 1, notes: it.notes || '',
          modifiers: (it.modifiers || []).map((m: any) => ({ name: m.name || '', price: Number(m.price) || 0 })),
        })) : [],
        staff: o.staff_name ? {
          id: Number(o.staff_id ?? 0), name: String(o.staff_name),
          initials: String(o.staff_initials || ''), rfid: String(o.staff_rfid || ''),
          role: (String(o.staff_role || 'Barista').charAt(0).toUpperCase() + String(o.staff_role || 'Barista').slice(1)) as Staff['role'],
          color: String(o.staff_color || '#C9873A'), pin: ''
        } : { rfid: '', pin: '', name: 'Unknown', role: 'Barista' as const, initials: '??', color: '#666' },
        status: String(o.status ?? 'preparing') as Order['status'],
        subtotal: Number(o.subtotal ?? 0), tax: Number(o.tax ?? 0), total: Number(o.total ?? 0),
        createdAt: parseServerDatetime(String(o.createdAt ?? o.created_at ?? '')),
        completedAt: o.completedAt || o.completed_at ? parseServerDatetime(String(o.completedAt ?? o.completed_at)) : undefined,
        customerName: (o.customerName || o.table || o.customer_name || o.table_name || undefined) as string | undefined,
        type: (o.type ?? 'dine-in') as Order['type'],
        payMethod: (String(o.payMethod || o.pay_method || 'cash')) as Order['payMethod'],
        referenceNumber: o.referenceNumber ? String(o.referenceNumber) : (o.reference_number ? String(o.reference_number) : undefined),
        cashTendered: o.cashTendered ? Number(o.cashTendered) : (o.cash_tendered as number | undefined) ? Number(o.cash_tendered) : undefined,
        payStatus: (o.payStatus || o.pay_status || undefined) as Order['payStatus'],
        orderSource: (o.orderSource || o.order_source || 'pos') as Order['orderSource'],
        discount: (() => {
          if (!o.discount_json) return undefined;
          try {
            const parsed = JSON.parse(String(o.discount_json));
            if (parsed && typeof parsed === 'object' && parsed.label) {
              return { type: parsed.type as DiscountType, label: String(parsed.label), value: Number(parsed.value) || 0, amount: Number(parsed.amount) || 0 };
            }
          } catch {}
          return undefined;
        })(),
      }));
      setOrders(transformedOrders);
      localStorage.setItem(STORAGE_KEY_ORDERS, JSON.stringify(transformedOrders));

      const invData = await apiAdminGet<InventoryItem[]>(`/inventory${locationQuery}`);
      setInventory(invData);
      localStorage.setItem(STORAGE_KEY_INVENTORY, JSON.stringify(invData));

      const now = new Date().toLocaleString();
      setLastSync(now);
      localStorage.setItem(STORAGE_KEY_LAST_SYNC, now);

      setSyncStatus('ok');
      setTimeout(() => setSyncStatus('idle'), 2000);
    } catch (e) {
      console.error('Sync failed:', e);
      setSyncStatus('error');
      setTimeout(() => setSyncStatus('idle'), 3000);
    }
  }, [currentLocationId]);

  useEffect(() => { syncData().finally(() => setLoading(false)); }, [syncData]);
  // Coming back from an OAuth redirect (QuickBooks connect) → land on Settings
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('accounting')) {
      setActiveTab('settings-integrations');
    }
  }, []);

  useEffect(() => { if (activeTab === 'dashboard') syncData(); }, [activeTab, syncData]);

  const calculateCOGS = useCallback((startDate?: string, endDate?: string) => {
    let filtered = orders;
    if (startDate && endDate) {
      filtered = orders.filter(o => { const d = new Date(o.createdAt).toISOString().split('T')[0]; return d >= startDate && d <= endDate; });
    }
    let totalCOGS = 0, totalRevenue = 0;
    const details: { order_id: string; total: number; cogs: number; profit: number }[] = [];
    for (const order of filtered) {
      const subtotal = Number(order.subtotal) || 0;
      const total = Number(order.total) || 0;
      const cogs = order.discount?.amount ? subtotal * 0.3 - (Number(order.discount.amount) * 0.3) : subtotal * 0.3;
      const profit = total - cogs;
      totalCOGS += cogs; totalRevenue += total;
      details.push({ order_id: order.id, total, cogs, profit });
    }
    return { cogs: totalCOGS || 0, revenue: totalRevenue || 0, profit: (totalRevenue - totalCOGS) || 0, details };
  }, [orders]);

  const exportData = () => {
    const blob = new Blob([JSON.stringify({ exportDate: new Date().toISOString(), orders, inventory, staff: { name: staff.name, role: staff.role } }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = `erlbrew-backup-${new Date().toISOString().split('T')[0]}.json`; a.click(); URL.revokeObjectURL(url);
  };

  // Server-side MySQL dump — streamed as .sql.gz. Uses fetch with the auth
  // token (blob download keeps the Authorization header; a plain <a href>
  // would lose it).
  const downloadSqlBackup = async () => {
    if (sqlBusy) return;
    setSqlBusy(true);
    setSqlMsg(null);
    try {
      const token = getAuthToken();
      const res = await fetch('/api/admin/backup/sql', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) {
        let msg = `Backup failed (HTTP ${res.status})`;
        try {
          const body = await res.json();
          if (body?.error) msg = body.error;
        } catch { /* non-JSON error body */ }
        throw new Error(msg);
      }
      const blob = await res.blob();
      if (blob.size < 100) throw new Error('Backup came back empty — check the server logs');
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      // Prefer the server-provided filename (contains the Asia/Taipei timestamp)
      const cd = res.headers.get('Content-Disposition') || '';
      const m = cd.match(/filename="?([^";]+)"?/);
      a.download = m ? m[1] : `erlbrew-backup-${new Date().toISOString().slice(0, 10)}.sql.gz`;
      a.click();
      URL.revokeObjectURL(url);
      setSqlMsg({ text: `SQL backup downloaded (${(blob.size / 1024).toFixed(0)} KB gzip)`, type: 'success' });
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Failed to download SQL backup';
      setSqlMsg({ text: msg, type: 'error' });
    } finally {
      setSqlBusy(false);
      setTimeout(() => setSqlMsg(null), 6000);
    }
  };

  const importData = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]; if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = JSON.parse(e.target?.result as string);
        if (data.orders) { const mapped = data.orders.map((o: any) => ({ ...o, createdAt: new Date(o.createdAt) })); setOrders(mapped); localStorage.setItem(STORAGE_KEY_ORDERS, JSON.stringify(mapped)); }
        if (data.inventory) { setInventory(data.inventory); localStorage.setItem(STORAGE_KEY_INVENTORY, JSON.stringify(data.inventory)); }
        alert('Data imported successfully!');
      } catch { alert('Invalid backup file'); }
    };
    reader.readAsText(file);
  };

  const clearLocalData = () => {
    if (confirm('Clear all local backup data? This cannot be undone.')) {
      localStorage.removeItem(STORAGE_KEY_ORDERS); localStorage.removeItem(STORAGE_KEY_INVENTORY); localStorage.removeItem(STORAGE_KEY_LAST_SYNC);
      setOrders([]); setInventory([]); setLastSync(null);
    }
  };

  const clearServerOrders = async () => {
    if (!confirm('FRESH START — Delete EVERYTHING except staff accounts?')) return;
    if (!confirm('This will delete ALL orders, inventory, menu items, recipes, time records, invoices, Z-reports, and cash drawer data. Staff accounts will be preserved.')) return;
    try {
      const result = await clearAllOrders();
      setServerMsg({ text: result.message, type: 'success' });
      localStorage.removeItem(STORAGE_KEY_ORDERS); localStorage.removeItem(STORAGE_KEY_INVENTORY);
      localStorage.removeItem('erlbrew_local_orders'); localStorage.removeItem('erlbrew_pending_queue');
      setOrders([]); setInventory([]); syncData();
    } catch (e: any) { setServerMsg({ text: e.message || 'Failed to delete orders', type: 'error' }); }
    setTimeout(() => setServerMsg(null), 4000);
  };

  const summary = calculateCOGS();

  const handleDangerConfirm = async () => {
    if (!dangerAction) return;
    setDangerBusy(true);
    try {
      if (dangerAction === 'cogs-range') {
        const result = await resetCogs(dangerStart, dangerEnd);
        setDangerMsg({ text: result.message, type: 'success' });
      } else if (dangerAction === 'cogs-all') {
        const result = await resetCogs(undefined, undefined, true);
        setDangerMsg({ text: result.message, type: 'success' });
      } else {
        const result = await resetInventoryCosts();
        setDangerMsg({ text: result.message, type: 'success' });
      }
      setDangerAction(null);
      syncData();
    } catch (e: any) {
      setDangerMsg({ text: e.message || 'Reset failed', type: 'error' });
    } finally {
      setDangerBusy(false);
      setTimeout(() => setDangerMsg(null), 4000);
    }
  };

  const DANGER_CONFIRM: Record<'cogs-range' | 'cogs-all' | 'inventory-costs', { title: string; description: string; word: string; label: string }> = {
    'cogs-range': {
      title: "Reset COGS for a period",
      description: `This clears the stored COGS snapshot for ${dangerStart} → ${dangerEnd}. Recalculated values will be rebuilt on the next sync.`,
      word: "RESET COGS",
      label: "Reset COGS",
    },
    'cogs-all': {
      title: "Reset all COGS data",
      description: "This clears every stored COGS snapshot on the server. Recalculated values will be rebuilt on the next sync.",
      word: "RESET ALL",
      label: "Reset all COGS",
    },
    'inventory-costs': {
      title: "Reset inventory costs",
      description: "This sets the purchase cost and unit cost of every inventory item back to 0. Margins will read as not configured until costs are entered again.",
      word: "RESET COSTS",
      label: "Reset inventory costs",
    },
  };

  if (loading) {
    return (
      <div className="admin-shell flex h-screen bg-erl-base">
        <div className="admin-sidebar relative w-[220px] border-r border-erl-border-default hidden lg:block" />
        <div className="admin-main flex-1 overflow-y-auto p-4 md:p-6 min-w-0">
          <div className="admin-stack">
            <Skeleton className="w-48" radius="0.75rem" />
            <Skeleton className="w-full h-16" radius="1rem" />
            <div className="admin-hero-row">
              <Skeleton className="h-32" radius="1.125rem" />
              <Skeleton className="h-32" radius="1.125rem" />
              <Skeleton className="h-32" radius="1.125rem" />
              <Skeleton className="h-32" radius="1.125rem" />
            </div>
            <Skeleton className="w-full h-72" radius="1.125rem" />
          </div>
          <span className="sr-only" role="status">Syncing data from server</span>
        </div>
      </div>
    );
  }

  const handleTabChange = (value: AdminTab) => {
    setActiveTab(value);
    setMobileMenuOpen(false);
  };

  const activeTabLabel = navItemLabel(activeTab);

  return (
    <div className="admin-shell flex h-screen bg-erl-base relative">
      {/* Mobile overlay */}
      {isCompactNav && mobileMenuOpen && (
        <div className="admin-mobile-scrim fixed inset-0 bg-black/60 z-40" onClick={() => setMobileMenuOpen(false)} />
      )}

      {/* Sidebar */}
      <div className={`
        admin-sidebar
        ${isCompactNav ? 'fixed inset-y-0 left-0 z-50 transform transition-transform duration-300 w-[220px]' : 'relative w-[220px]'}
        ${isCompactNav && !mobileMenuOpen ? '-translate-x-full' : 'translate-x-0'}
        bg-erl-sidebar border-r border-erl-border-default flex flex-col
      `}>
        <div className="admin-brand p-5 border-b border-erl-border-default">
          <div className="font-display text-base text-erl-accent mb-1">Admin Panel</div>
          <div className="text-[12px] text-erl-text-secondary">{staff.name} ({staff.role})</div>
          {!isCompactNav && <LocationSelector className="mt-2" />}
        </div>

        <div className="flex-1 p-3 overflow-y-auto">
          <AdminSidebarNav activeTab={activeTab} onSelect={handleTabChange} />
        </div>

        <div className="p-3 border-t border-erl-border-default">
          <div className="text-[12px] text-erl-text-secondary mb-1.5 tracking-wide">Last Sync</div>
          <div className="text-[12px] text-erl-text-secondary mb-2">{lastSync || 'Never'}</div>
          <button onClick={syncData} disabled={syncStatus === 'syncing'}
            className={`w-full py-2.5 text-[12px] rounded-xl border transition-all duration-200 ${
              syncStatus === 'syncing'
                ? 'bg-erl-accent/8 text-erl-accent cursor-wait border-erl-accent/20'
                : 'bg-transparent text-erl-accent hover:bg-erl-accent/5 cursor-pointer border-erl-accent/15 hover:border-erl-accent/30'
            }`}
          >
            {syncStatus === 'syncing' ? '⟳ Syncing...' : '⟳ Sync Now'}
          </button>
          {syncStatus === 'ok' && <div className="text-[12px] text-erl-success mt-1">✓ Synced</div>}
          {syncStatus === 'error' && <div className="text-[12px] text-erl-danger mt-1">✗ Failed</div>}
        </div>

        <div className="p-3 border-t border-erl-border-default flex flex-col gap-2">
          <button onClick={toggleFullscreen} className="w-full py-2.5 text-[12px] rounded-xl border-none bg-white/[0.03] text-erl-text-secondary cursor-pointer hover:bg-white/[0.06] hover:text-erl-text-secondary transition-all duration-200">
            {isFullscreen ? '✕ Exit Fullscreen' : '⛶ Fullscreen'}
          </button>
          <button onClick={onLogout} className="w-full py-2.5 text-[12px] rounded-xl border-none bg-white/[0.03] text-erl-text-secondary cursor-pointer hover:bg-white/[0.06] hover:text-erl-text-secondary transition-all duration-200">
            ← Logout
          </button>
        </div>
      </div>

      {/* Main Content */}
      <div className="admin-main flex-1 overflow-y-auto p-4 md:p-6 min-w-0">
        {/* Compact header */}
        {isCompactNav && (
          <div className="flex items-center gap-3 mb-4 pb-3 border-b border-erl-border-default">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="p-2 rounded-lg border border-erl-border-default bg-erl-surface text-erl-text-primary"
              aria-label="Open menu"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="3" y1="12" x2="21" y2="12" />
                <line x1="3" y1="6" x2="21" y2="6" />
                <line x1="3" y1="18" x2="21" y2="18" />
              </svg>
            </button>
            <div>
              <div className="text-sm font-bold text-erl-text-primary">{activeTabLabel}</div>
              <div className="text-[12px] text-erl-text-secondary">{staff.name}</div>
            </div>
            <LocationSelector className="ml-auto" />
          </div>
        )}
        <Suspense fallback={<div className="admin-tab-loading" role="status">Loading workspace…</div>}>
        <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={activeTab}
          className="admin-page-transition"
          initial={reduceMotion ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduceMotion ? undefined : { opacity: 0 }}
          transition={{ duration: reduceMotion ? 0 : 0.2, ease: [0.16, 1, 0.3, 1] }}
        >
        {activeTab === 'dashboard' && <Dashboard orders={orders} staffName={staff.name} onNavigate={handleTabChange} />}
        {activeTab === 'insights' && <AdminInsights />}
        {activeTab === 'reports' && <AdminReports onNavigate={handleTabChange} />}
        {activeTab === 'history' && <OrderHistory />}
        {activeTab === 'menu' && <AdminMenu />}
        {activeTab === 'staff' && <AdminStaff />}
        {activeTab === 'inventory' && <AdminInventory />}
        {activeTab === 'settings-integrations' && (
          <div>
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-lg text-erl-text-primary">Integrations</h2>
              <button onClick={toggleFullscreen} className="py-2 px-3 text-[12px] rounded-lg border border-erl-border-default bg-erl-surface text-erl-text-secondary cursor-pointer hover:bg-white/[0.06] hover:text-erl-text-secondary transition-all duration-200">
                {isFullscreen ? '✕ Exit Fullscreen' : '⛶ Fullscreen'}
              </button>
            </div>
            <div className="bg-erl-surface rounded-xl border border-erl-border-subtle mb-4">
              <AdminIntegrations />
            </div>
          </div>
        )}
        {activeTab === 'settings-email' && (
          <div>
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-lg text-erl-text-primary">Email Marketing</h2>
              <button onClick={toggleFullscreen} className="py-2 px-3 text-[12px] rounded-lg border border-erl-border-default bg-erl-surface text-erl-text-secondary cursor-pointer hover:bg-white/[0.06] hover:text-erl-text-secondary transition-all duration-200">
                {isFullscreen ? '✕ Exit Fullscreen' : '⛶ Fullscreen'}
              </button>
            </div>
            <div className="bg-erl-surface rounded-xl border border-erl-border-subtle mb-4">
              <AdminEmailMarketing />
            </div>
          </div>
        )}
        {activeTab === 'settings-print' && (
          <div>
            <h2 className="text-lg text-erl-text-primary mb-5">Print Settings</h2>
            <div className="bg-erl-surface rounded-xl border border-erl-border-subtle mb-4">
              <AdminPrintSettings />
            </div>
          </div>
        )}
        {activeTab === 'settings-display' && (
          <div>
            <h2 className="text-lg text-erl-text-primary mb-5">Display Messages</h2>
            <div className="bg-erl-surface rounded-xl border border-erl-border-subtle">
              <AdminDisplayMessages />
            </div>
          </div>
        )}
        {activeTab === 'settings-danger' && (
          <div className="admin-stack max-w-4xl">
            <div>
              <h2 className="font-display text-lg font-bold text-erl-text-primary m-0">Danger Zone</h2>
              <p className="text-[12px] text-erl-text-secondary mt-1 m-0">
                Destructive maintenance actions. Every action asks you to type a confirmation phrase before it runs.
              </p>
            </div>

            {dangerMsg && (
              <div className={`admin-panel text-[13px] font-semibold ${dangerMsg.type === 'success' ? 'text-erl-success' : 'text-erl-danger'}`}>
                {dangerMsg.text}
              </div>
            )}

            <section className="admin-panel admin-danger">
              <div className="admin-panel-head">
                <div>
                  <h3 className="admin-panel-title">Reset COGS</h3>
                  <p className="admin-subtitle">Clears the stored cost-of-goods snapshot so it can be recalculated.</p>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="admin-danger-card">
                  <span className="admin-kicker">Selected period</span>
                  <p className="text-[12px] text-erl-text-secondary m-0">Reset COGS for a specific date range.</p>
                  <div className="flex gap-2 flex-wrap items-center">
                    <input
                      type="date"
                      value={dangerStart}
                      onChange={(e) => setDangerStart(e.target.value)}
                      className="admin-date-input num"
                      aria-label="Reset COGS start date"
                    />
                    <span className="text-[12px] text-erl-text-secondary">to</span>
                    <input
                      type="date"
                      value={dangerEnd}
                      onChange={(e) => setDangerEnd(e.target.value)}
                      className="admin-date-input num"
                      aria-label="Reset COGS end date"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setDangerAction('cogs-range')}
                    className="admin-btn admin-btn--outline"
                    style={{ color: "rgb(var(--color-danger))", borderColor: "rgb(var(--color-danger-border))" }}
                  >
                    Reset COGS (Selected)
                  </button>
                </div>
                <div className="admin-danger-card">
                  <span className="admin-kicker">All time</span>
                  <p className="text-[12px] text-erl-text-secondary m-0">Clear every stored COGS snapshot on the server.</p>
                  <button
                    type="button"
                    onClick={() => setDangerAction('cogs-all')}
                    className="admin-btn admin-btn--outline"
                    style={{ color: "rgb(var(--color-danger))", borderColor: "rgb(var(--color-danger-border))" }}
                  >
                    Reset COGS (All)
                  </button>
                </div>
              </div>
            </section>

            <section className="admin-panel admin-danger">
              <div className="admin-panel-head">
                <div>
                  <h3 className="admin-panel-title">Reset inventory costs</h3>
                  <p className="admin-subtitle">Sets purchase cost and unit cost back to 0 for every inventory item.</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDangerAction('inventory-costs')}
                className="admin-btn admin-btn--outline"
                style={{ color: "rgb(var(--color-danger))", borderColor: "rgb(var(--color-danger-border))" }}
              >
                Reset Inventory Costs
              </button>
            </section>
          </div>
        )}
        {activeTab === 'cogs' && (
          <div>
            <h2 className="text-lg text-erl-text-primary mb-5">Cost Analysis</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
              {[
                { label: 'Total Revenue', value: formatCurrency(summary.revenue || 0), color: 'text-erl-accent' },
                { label: 'Total COGS', value: formatCurrency(summary.cogs || 0), color: 'text-erl-text-primary' },
                { label: 'Gross Profit', value: formatCurrency(summary.profit || 0), color: (summary.profit || 0) >= 0 ? 'text-erl-success' : 'text-erl-danger' },
                { label: 'Orders', value: summary.details.length, color: 'text-erl-text-secondary' },
              ].map(({ label, value, color }) => (
                <div key={label} className="bg-erl-surface rounded-xl p-4 border border-erl-border-subtle">
                  <div className="text-[12px] text-erl-text-secondary tracking-[1.5px] uppercase mb-2">{label}</div>
                  <div className={`font-display text-[22px] font-bold ${color}`}>{value}</div>
                </div>
              ))}
            </div>
            <div className="bg-erl-surface rounded-xl overflow-hidden">
              <div className="py-3 px-4 border-b border-erl-border-subtle text-[12px] font-semibold text-erl-text-secondary">
                ORDER BREAKDOWN ({summary.details.length} orders)
              </div>
              <div className="overflow-x-auto">
              <table className="w-full border-collapse text-[12px]">
                <thead>
                  <tr className="border-b border-erl-border-default">
                    <th className="py-2.5 px-3 text-left text-erl-text-secondary font-semibold">Order</th>
                    <th className="py-2.5 px-3 text-right text-erl-text-secondary font-semibold">Revenue</th>
                    <th className="py-2.5 px-3 text-right text-erl-text-secondary font-semibold">COGS</th>
                    <th className="py-2.5 px-3 text-right text-erl-text-secondary font-semibold">Profit</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.details.slice(0, 50).map(d => (
                    <tr key={d.order_id} className="border-b border-erl-border-subtle">
                      <td className="py-2.5 px-3 text-erl-text-secondary">#{d.order_id.slice(0, 8)}</td>
                      <td className="py-2.5 px-3 text-right text-erl-text-secondary">{formatCurrency(d.total || 0)}</td>
                      <td className="py-2.5 px-3 text-right text-erl-text-secondary">{formatCurrency(d.cogs || 0)}</td>
                      <td className={`py-2.5 px-3 text-right ${(d.profit || 0) >= 0 ? 'text-erl-success' : 'text-erl-danger'}`}>{formatCurrency(d.profit || 0)}</td>
                    </tr>
                  ))}
                  {summary.details.length === 0 && (
                    <tr><td colSpan={4} className="py-6 text-center text-erl-text-secondary">No data available. Sync to fetch orders.</td></tr>
                  )}
                </tbody>
              </table>
              </div>
            </div>
          </div>
        )}
        {activeTab === 'zreport' && (
          <div>
            <h2 className="text-lg text-erl-text-primary mb-5">📋 Z-Report</h2>
            <ZReportScreen />
          </div>
        )}
        {activeTab === 'cashdrawer' && (
          <div>
            <h2 className="text-lg text-erl-text-primary mb-5">💰 Cash Drawer</h2>
            <CashDrawerScreen />
          </div>
        )}
{activeTab === 'time' && <TimeKeeping staff={staff} />}
{activeTab === 'payroll' && <AdminPayroll />}
{activeTab === 'suppliers' && <AdminSupplierInvoices />}
{activeTab === 'locations' && <AdminLocations />}
{activeTab === 'transfers' && <AdminTransfers />}
        {activeTab === 'audit' && <AdminAuditLog />}
        {activeTab === 'customers' && <AdminCustomers />}
        {activeTab === 'backup' && (
          <div>
            <h2 className="text-lg text-erl-text-primary mb-5">Backup & Restore</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="bg-erl-surface rounded-xl p-4 md:p-6 border border-erl-border-subtle">
                <h3 className="text-[13px] text-erl-text-primary mb-2">📤 Browser Backup (JSON)</h3>
                <p className="text-[12px] text-erl-text-secondary mb-4">Download all orders and inventory data to a JSON file.</p>
                <p className="text-[12px] text-erl-text-secondary mb-3 italic">Note: this only contains data cached in THIS browser (localStorage) — not the full server database. Use the SQL backup below for a complete server-side dump.</p>
                <div className="text-[12px] text-erl-text-secondary mb-3">Orders: {orders.length} | Inventory: {inventory.length} items</div>
                <button onClick={exportData} disabled={orders.length === 0 && inventory.length === 0}
                  className="py-2.5 px-5 text-[12px] rounded-lg border border-erl-accent bg-erl-accent text-erl-base cursor-pointer disabled:cursor-not-allowed disabled:opacity-50">
                  Download Backup
                </button>
              </div>
              <div className="bg-erl-surface rounded-xl p-4 md:p-6 border border-erl-border-subtle">
                <h3 className="text-[13px] text-erl-text-primary mb-2">🗄️ Server Database Backup (SQL)</h3>
                <p className="text-[12px] text-erl-text-secondary mb-4">Download a full MySQL dump of the server database, including staff accounts, orders, inventory, and settings.</p>
                <button onClick={downloadSqlBackup} disabled={sqlBusy}
                  className="py-2.5 px-5 text-[12px] rounded-lg border border-erl-accent bg-erl-accent text-erl-base cursor-pointer disabled:cursor-not-allowed disabled:opacity-50">
                  {sqlBusy ? 'Preparing backup...' : 'Download SQL Backup'}
                </button>
                {sqlMsg && (
                  <div className={`mt-3 text-[12px] font-semibold ${sqlMsg.type === 'success' ? 'text-erl-success' : 'text-erl-danger'}`}>
                    {sqlMsg.text}
                  </div>
                )}
              </div>
              <div className="bg-erl-surface rounded-xl p-4 md:p-6 border border-erl-border-subtle">
                <h3 className="text-[13px] text-erl-text-primary mb-2">📥 Import Backup</h3>
                <p className="text-[12px] text-erl-text-secondary mb-4">Restore data from a previously downloaded backup file.</p>
                <input type="file" accept=".json" onChange={importData} id="backup-file" className="hidden" />
                <label htmlFor="backup-file" className="inline-block py-2.5 px-5 text-[12px] rounded-lg border border-erl-border-default bg-erl-base text-erl-text-primary cursor-pointer">
                  Select Backup File
                </label>
              </div>
              <div className="bg-erl-surface rounded-xl p-4 md:p-6 border border-erl-danger md:col-span-2">
                <h3 className="text-[13px] text-erl-danger mb-2">⚠️ Clear Local Data</h3>
                <p className="text-[12px] text-erl-text-secondary mb-4">Remove all locally stored backup data. This will NOT affect data on the server.</p>
                <button onClick={clearLocalData} className="py-2.5 px-5 text-[12px] rounded-lg border border-erl-danger bg-transparent text-erl-danger cursor-pointer hover:bg-erl-danger/5">
                  Clear Local Data
                </button>
              </div>
              <div className="bg-erl-surface rounded-xl p-4 md:p-6 border-2 border-erl-danger md:col-span-2">
                <h3 className="text-[13px] text-erl-danger mb-2">☠️ Fresh Start — Delete Everything (Except Staff)</h3>
                <p className="text-[12px] text-erl-text-secondary mb-4">Permanently DELETE ALL transaction data from the server. Staff accounts are preserved. This CANNOT be undone.</p>
                <button onClick={clearServerOrders} className="py-2.5 px-5 text-[12px] rounded-lg border border-erl-danger bg-erl-danger text-white cursor-pointer font-bold hover:bg-erl-danger/90">
                  🗑️ Fresh Start (Keep Staff Only)
                </button>
                {serverMsg && (
                  <div className={`mt-3 text-[12px] font-semibold ${serverMsg.type === 'success' ? 'text-erl-success' : 'text-erl-danger'}`}>
                    {serverMsg.text}
                  </div>
                )}
              </div>
              <div className="bg-erl-surface rounded-xl p-4 md:p-6 border border-erl-border-subtle md:col-span-2">
                <h3 className="text-[13px] text-erl-text-primary mb-2">ℹ️ About Local Backup</h3>
                <p className="text-[12px] text-erl-text-secondary mb-2">This admin panel stores data in your browser's localStorage. This means:</p>
                <ul className="text-[12px] text-erl-text-secondary ml-4 list-disc">
                  <li>Data survives server restarts</li>
                  <li>Data is stored locally on THIS browser/device only</li>
                  <li>Data syncs from server when you click "Sync Now"</li>
                  <li>You can export backups for safekeeping</li>
                </ul>
                <p className="text-[12px] text-erl-text-secondary mt-3 mb-1 font-semibold">Restoring a SQL backup (done manually from the terminal — there is intentionally no restore button here):</p>
                <code className="block text-[12px] text-erl-text-secondary bg-erl-base rounded-lg px-3 py-2 overflow-x-auto">
                  {'gunzip < backup.sql.gz | docker exec -i <mysql_container> mysql -u <user> -p <db>'}
                </code>
              </div>
            </div>
          </div>
        )}
        </motion.div>
        </AnimatePresence>
        </Suspense>
      </div>

      {/* Settings > Danger Zone — type-to-confirm */}
      <ConfirmModal
        open={dangerAction !== null}
        onClose={() => !dangerBusy && setDangerAction(null)}
        onConfirm={handleDangerConfirm}
        busy={dangerBusy}
        title={dangerAction ? DANGER_CONFIRM[dangerAction].title : ''}
        description={dangerAction ? DANGER_CONFIRM[dangerAction].description : ''}
        confirmWord={dangerAction ? DANGER_CONFIRM[dangerAction].word : ''}
        confirmLabel={dangerAction ? DANGER_CONFIRM[dangerAction].label : 'Confirm'}
      />
    </div>
  );
};
