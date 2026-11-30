import React, { useState, useEffect, useMemo, useRef } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  AlertTriangle,
  Calculator,
  ChevronRight,
  ClipboardList,
  Coffee,
  PackageSearch,
  Printer,
  RefreshCw,
  TrendingUp,
} from "lucide-react";
import { Order, CartItem, DiscountType } from "../types";
import { buildDailySummary, formatCurrency, formatTime, toLocalDateStr } from "../utils";
import { apiAdminGet, apiAdminPost, apiGet } from "../utils/api";
import { ReceiptPreview } from "./ReceiptPreview";
import { parseSplitPayment } from "../utils/receiptUtils";
import { AnimatedDatePicker } from "./AnimatedDatePicker";
import { useLocation } from "../contexts/LocationContext";
import { HourlySalesChart, type HourlyPoint } from "./admin/HourlySalesChart";
import type { AdminTab } from "./admin/nav";
import {
  Drawer,
  EmptyState,
  KpiCard,
  PeriodPills,
  Skeleton,
  Stagger,
  StaggerItem,
  StatChip,
} from "./admin/ui";

interface CogsData {
  cogs: number;
  orderCount: number;
  start: string;
  end: string;
  details: { order_id: string; total: number; cogs: number; profit: number }[];
}

interface Props {
  orders: Order[];
  staffName: string;
  onRepeatOrder?: (items: CartItem[]) => void;
  /** Lets the dashboard deep-link into other admin pages (e.g. COGS). */
  onNavigate?: (tab: AdminTab) => void;
}

type DateRange = 'today' | 'this_week' | 'last_week' | 'this_month' | 'last_2_weeks' | 'custom';

const PERIOD_OPTIONS: readonly { label: string; value: DateRange }[] = [
  { label: "Today", value: "today" },
  { label: "This Week", value: "this_week" },
  { label: "Last Week", value: "last_week" },
  { label: "This Month", value: "this_month" },
  { label: "Last 2 Weeks", value: "last_2_weeks" },
  { label: "Custom", value: "custom" },
];

export const Dashboard: React.FC<Props> = ({ orders, staffName, onRepeatOrder, onNavigate }) => {
  const { currentLocationId } = useLocation();
  const reduceMotion = useReducedMotion();

  const [cogsData, setCogsData] = useState<CogsData | null>(null);
  const [cogsLoading, setCogsLoading] = useState(true);
  const [reprintOrder, setReprintOrder] = useState<Order | null>(null);
  const [_syncStatus, setSyncStatus] = useState<'idle' | 'syncing' | 'ok' | 'error'>('idle');
  const [dateRange, setDateRange] = useState<DateRange>('today');
  const [startDate, setStartDate] = useState(() => toLocalDateStr());
  const [endDate, setEndDate] = useState(() => toLocalDateStr());
  const [yesterdayOrders, setYesterdayOrders] = useState<Order[]>([]);
  const [hourlyData, setHourlyData] = useState<HourlyPoint[]>([]);
  const [yesterdayHourly, setYesterdayHourly] = useState<HourlyPoint[]>([]);
  const [lowStockItems, setLowStockItems] = useState<{ name: string; stock: number; threshold: number }[]>([]);
  const [inventoryTotal, setInventoryTotal] = useState(0);
  const [lowStockOpen, setLowStockOpen] = useState(false);
  const [cogsHelpOpen, setCogsHelpOpen] = useState(false);

  // Bumped only when the operator changes the period — this is what drives
  // the cross-fade and replays the entrance motion. Background syncs never
  // touch it, so refreshed data never re-animates.
  const [revision, setRevision] = useState(0);
  const periodRef = useRef(dateRange);

  const fmt = (d: Date) => toLocalDateStr(d);

  const getDateRange = (): { start: string; end: string } => {
    const today = new Date();
    const d = (offset: number) => { const x = new Date(today); x.setDate(x.getDate() + offset); return x; };
    switch (dateRange) {
      case 'today': return { start: fmt(today), end: fmt(today) };
      case 'this_week': { const s = new Date(today); s.setDate(today.getDate() - today.getDay()); return { start: fmt(s), end: fmt(today) }; }
      case 'last_week': { const s = new Date(today); s.setDate(today.getDate() - today.getDay() - 7); const e = new Date(s); e.setDate(s.getDate() + 6); return { start: fmt(s), end: fmt(e) }; }
      case 'this_month': { const s = new Date(today.getFullYear(), today.getMonth(), 1); return { start: fmt(s), end: fmt(today) }; }
      case 'last_2_weeks': return { start: fmt(d(-14)), end: fmt(today) };
      case 'custom': return { start: startDate, end: endDate };
      default: return { start: fmt(today), end: fmt(today) };
    }
  };

  const fetchCogs = () => {
    const { start, end } = getDateRange();
    const locationQuery = currentLocationId == null ? "" : `&location_id=${currentLocationId}`;
    setCogsLoading(true);
    apiAdminGet<CogsData>(`/orders/cogs?start=${start}&end=${end}${locationQuery}`)
      .then((data) => {
        setCogsData(data);
        setCogsLoading(false);
      })
      .catch((err) => {
        console.error("Failed to fetch COGS data:", err);
        setCogsLoading(false);
      });
  };

  useEffect(() => { fetchCogs(); }, [dateRange, startDate, endDate, currentLocationId]);

  useEffect(() => {
    if (dateRange !== 'custom') {
      const { start, end } = getDateRange();
      setStartDate(start);
      setEndDate(end);
    }
  }, [dateRange]);

  // Replay the entrance motion when the operator switches period.
  useEffect(() => {
    if (periodRef.current !== dateRange) {
      periodRef.current = dateRange;
      setRevision((r) => r + 1);
    }
  }, [dateRange]);

  // Sync to Google Sheet3 when orders change (debounced)
  useEffect(() => {
    if (!orders.length) return;
    const timer = setTimeout(async () => {
      setSyncStatus('syncing');
      try {
        await apiAdminPost('/sheets/sync-dashboard', { location_id: currentLocationId });
        setSyncStatus('ok');
      } catch { setSyncStatus('error'); }
      setTimeout(() => setSyncStatus('idle'), 3000);
    }, 2000);
    return () => clearTimeout(timer);
  }, [orders.length, currentLocationId]);

  // Fetch yesterday's orders
  useEffect(() => {
    const yesterday = new Date(); yesterday.setDate(yesterday.getDate() - 1);
    const y = fmt(yesterday);
    const locationQuery = currentLocationId == null ? "" : `&location_id=${currentLocationId}`;
    apiGet<Record<string, unknown>[]>('/orders?start=' + y + '&end=' + y + locationQuery)
      .then((data) => {
        const transformed = data.map((o) => ({
          id: String(o.id ?? ''),
          items: Array.isArray(o.items) ? o.items.map((it: any) => ({
            item: { id: String(it.menu_item_id || ''), name: String(it.menu_item_name || it.name || 'Unknown'), category: it.category || '', price: Number(it.price) || 0, badge: it.badge || '', description: '', emoji: it.emoji || '☕' },
            qty: it.qty || 1, notes: it.notes || '',
            modifiers: (it.modifiers || []).map((m: any) => ({ name: m.name || '', price: Number(m.price) || 0 })),
          })) : [],
          staff: o.staff_name ? {
            id: Number(o.staff_id ?? 0), name: String(o.staff_name),
            initials: String(o.staff_initials || ''), rfid: String(o.staff_rfid || ''),
            role: String(o.staff_role || 'Barista') as Order['staff']['role'],
            color: String(o.staff_color || '#C9873A')
          } : { rfid: '', pin: '', name: 'Unknown', role: 'Barista' as const, initials: '??', color: '#666' },
          status: String(o.status ?? 'preparing') as Order['status'],
          subtotal: Number(o.subtotal ?? 0), tax: Number(o.tax ?? 0), total: Number(o.total ?? 0),
          createdAt: new Date(String(o.created_at)),
          completedAt: o.completed_at ? new Date(String(o.completed_at)) : undefined,
          customerName: (o.customer_name || o.table_name || undefined) as string | undefined,
          type: (o.type ?? 'dine-in') as Order['type'],
          payMethod: String(o.payMethod || o.pay_method || 'cash') as Order['payMethod'],
          referenceNumber: o.referenceNumber ? String(o.referenceNumber) : (o.reference_number ? String(o.reference_number) : undefined),
          discount: (() => {
            if (!o.discount_json) return undefined;
            try {
              const parsed = JSON.parse(String(o.discount_json));
              if (parsed && typeof parsed === "object" && parsed.label) {
                return { type: parsed.type as DiscountType, label: String(parsed.label), value: Number(parsed.value) || 0, amount: Number(parsed.amount) || 0 };
              }
            } catch {}
            return undefined;
          })(),
        })) as Order[];
        setYesterdayOrders(transformed);
      }).catch(() => {});
  }, [currentLocationId]);

  // Hourly revenue (today + the faint yesterday comparison)
  useEffect(() => {
    const now = new Date();
    const isToday = startDate === fmt(now) && endDate === fmt(now);
    if (!isToday) { setHourlyData([]); setYesterdayHourly([]); return; }

    const build = (source: Order[]): HourlyPoint[] => {
      const hours = Array.from({ length: 17 }, (_, i) => ({ hour: i + 6, revenue: 0, count: 0 }));
      source.filter((o) => o.status === 'completed').forEach((o) => {
        const h = o.createdAt.getHours();
        const slot = hours.find((s) => s.hour === h);
        if (slot) { slot.revenue += Number(o.total); slot.count += 1; }
      });
      return hours;
    };

    setHourlyData(build(orders));
    setYesterdayHourly(build(yesterdayOrders));
  }, [orders, yesterdayOrders, startDate, endDate]);

  // Low inventory
  useEffect(() => {
    const locationQuery = currentLocationId == null ? "" : `?location_id=${encodeURIComponent(String(currentLocationId))}`;
    apiGet<Record<string, unknown>[]>(`/inventory${locationQuery}`)
      .then((data) => {
        const low = data.filter((item: any) => item.stock <= item.low_stock_threshold && item.low_stock_threshold > 0);
        setLowStockItems(low.map((item: any) => ({ name: item.name, stock: item.stock, threshold: item.low_stock_threshold })));
        setInventoryTotal(data.length);
      }).catch(() => {});
  }, [currentLocationId]);

  const filteredOrders = orders.filter((o) => {
    const d = toLocalDateStr(o.createdAt);
    return d >= startDate && d <= endDate;
  });

  const summary = buildDailySummary(filteredOrders, cogsData ?? undefined);
  const isTodayPeriod = dateRange === 'today';

  /**
   * Comparison window for the hero deltas.
   *
   * - "Today" compares against yesterday (the label the spec asks for).
   * - Every other period compares against the immediately preceding window of
   *   the same length, so a week is never compared against a single day.
   */
  const comparison = useMemo(() => {
    if (isTodayPeriod) {
      return yesterdayOrders.length > 0
        ? { orders: yesterdayOrders, caption: 'vs yesterday' }
        : null;
    }

    const start = new Date(`${startDate}T00:00:00`);
    const end = new Date(`${endDate}T00:00:00`);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null;

    const days = Math.max(1, Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1);
    const prevEnd = new Date(start);
    prevEnd.setDate(prevEnd.getDate() - 1);
    const prevStart = new Date(prevEnd);
    prevStart.setDate(prevStart.getDate() - (days - 1));

    const ps = fmt(prevStart);
    const pe = fmt(prevEnd);
    const previous = orders.filter((o) => {
      const d = toLocalDateStr(o.createdAt);
      return d >= ps && d <= pe;
    });

    return previous.length > 0 ? { orders: previous, caption: 'vs previous period' } : null;
  }, [isTodayPeriod, startDate, endDate, orders, yesterdayOrders]);

  const comparisonSummary = comparison ? buildDailySummary(comparison.orders) : null;
  const recentOrders = [...filteredOrders].slice(0, 8);

  const revenueDelta = comparisonSummary ? summary.totalRevenue - comparisonSummary.totalRevenue : 0;
  const ordersDelta = comparisonSummary ? summary.totalOrders - comparisonSummary.totalOrders : 0;
  const avgDelta = comparisonSummary && comparisonSummary.avgOrderValue > 0 ? ((summary.avgOrderValue - comparisonSummary.avgOrderValue) / comparisonSummary.avgOrderValue) * 100 : 0;

  const hasRevenue = summary.totalOrders > 0;
  const cogsMissing = hasRevenue && (cogsData?.cogs ?? 0) === 0;

  const periodLabel = useMemo(
    () => (dateRange === 'today' ? 'Today' : dateRange === 'this_week' ? 'This week' : dateRange === 'last_week' ? 'Last week' : dateRange === 'this_month' ? 'This month' : dateRange === 'last_2_weeks' ? 'Last 2 weeks' : `${startDate} → ${endDate}`),
    [dateRange, startDate, endDate],
  );

  const revenueDeltaPct = comparisonSummary && comparisonSummary.totalRevenue > 0
    ? (revenueDelta / comparisonSummary.totalRevenue) * 100
    : null;

  const maxCategoryRevenue = Math.max(...summary.byCategory.map((c) => c.revenue), 1);
  const maxTopItemQty = Math.max(...summary.topItems.map((i) => i.qty), 1);

  const revenueDeltaProp = comparisonSummary && comparison
    ? {
        value: revenueDelta,
        display: revenueDeltaPct !== null
          ? `${revenueDeltaPct >= 0 ? "+" : "−"}${Math.abs(revenueDeltaPct).toFixed(1)}%`
          : `+${formatCurrency(revenueDelta)}`,
        caption: `${formatCurrency(Math.abs(revenueDelta))} ${comparison.caption}`,
      }
    : null;

  return (
    <div className="dashboard-screen scroll-area flex-1 p-3 sm:p-5 flex flex-col gap-3.5 overflow-y-auto min-h-0">
      {/* Page header */}
      <div className="dashboard-hero flex items-baseline justify-between flex-wrap gap-1.5">
        <div>
          <h1 className="font-display text-lg font-bold text-erl-text-primary m-0">Daily Dashboard</h1>
          <p className="text-[12px] text-erl-text-secondary mt-px m-0">{startDate} → {endDate}</p>
        </div>
        <div className="text-[12px] text-erl-text-secondary">Viewing as <strong className="text-erl-accent">{staffName}</strong></div>
      </div>

      {/* Period selector + alert chips */}
      <div className="admin-panel admin-period-bar">
        <div className="admin-meta-row">
          <span className="admin-kicker">Period</span>
          <div className="flex gap-2 flex-wrap items-center">
            <PeriodPills
              options={PERIOD_OPTIONS}
              value={dateRange}
              onChange={(value) => setDateRange(value)}
              layoutId="admin-period-pill"
              label="Dashboard period"
            />
            {dateRange === 'custom' && (
              <div className="flex items-center gap-1.5">
                <AnimatedDatePicker value={startDate} onChange={(v) => { setStartDate(v); setDateRange('custom'); }} className="min-w-[130px]" />
                <span className="text-erl-text-secondary text-[12px]">to</span>
                <AnimatedDatePicker value={endDate} onChange={(v) => { setEndDate(v); setDateRange('custom'); }} className="min-w-[130px]" />
                <button
                  onClick={() => {
                    setRevision((r) => r + 1);
                    fetchCogs();
                  }}
                  className="admin-btn admin-btn--primary"
                >
                  Apply
                </button>
              </div>
            )}
          </div>
        </div>

        {(lowStockItems.length > 0 || cogsMissing) && (
          <div className="flex gap-2 flex-wrap mt-3 pt-3 border-t border-erl-border-subtle">
            {lowStockItems.length > 0 && (
              <StatChip
                tone="danger"
                icon={<AlertTriangle size={13} strokeWidth={2} />}
                onClick={() => setLowStockOpen(true)}
                trailing={<ChevronRight size={13} strokeWidth={2} />}
                title="Open the low stock list"
              >
                {lowStockItems.length} low stock
              </StatChip>
            )}
            {cogsMissing && (
              <StatChip
                tone="accent"
                icon={<Calculator size={13} strokeWidth={2} />}
                onClick={() => setCogsHelpOpen(true)}
                trailing={<ChevronRight size={13} strokeWidth={2} />}
                title="COGS has not been configured"
              >
                COGS not set up
              </StatChip>
            )}
          </div>
        )}
      </div>

      {/* Bento content — cross-faded when the period changes */}
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={revision}
          className="admin-stack"
          initial={reduceMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={reduceMotion ? undefined : { opacity: 0 }}
          transition={{ duration: reduceMotion ? 0 : 0.18, ease: [0.16, 1, 0.3, 1] }}
        >
          {/* ── Hero row ─────────────────────────────────────────────── */}
          <Stagger className="admin-hero-row">
            <StaggerItem className="admin-hero-cell admin-hero-cell--hero">
              <KpiCard
                variant="hero"
                label="Total Revenue"
                value={summary.totalRevenue}
                format={formatCurrency}
                subLabel={periodLabel}
                delta={revenueDeltaProp}
                animateKey={revision}
                icon={<TrendingUp size={15} strokeWidth={1.75} />}
              />
            </StaggerItem>
            <StaggerItem className="admin-hero-cell admin-hero-cell--compact">
              <KpiCard
                label="Orders"
                value={summary.totalOrders}
                format={(n) => Math.round(n).toLocaleString("en-PH")}
                subLabel={isTodayPeriod ? "Today" : "In period"}
                delta={comparisonSummary && comparison ? { value: ordersDelta, display: `${ordersDelta >= 0 ? "+" : "−"}${Math.abs(Math.round(ordersDelta))}`, caption: comparison.caption } : null}
                animateKey={revision}
              />
            </StaggerItem>
            <StaggerItem className="admin-hero-cell admin-hero-cell--compact">
              <KpiCard
                label="Avg Order"
                value={summary.avgOrderValue}
                format={formatCurrency}
                subLabel="Per ticket"
                delta={comparisonSummary && comparison ? { value: avgDelta, display: `${avgDelta >= 0 ? "+" : "−"}${Math.abs(avgDelta).toFixed(1)}%`, caption: comparison.caption } : null}
                animateKey={revision}
              />
            </StaggerItem>
            <StaggerItem className="admin-hero-cell admin-hero-cell--compact">
              <KpiCard
                label="Active"
                value={filteredOrders.filter((o) => o.status === "preparing" || o.status === "ready").length}
                format={(n) => Math.round(n).toLocaleString("en-PH")}
                subLabel="In kitchen"
                tone="neutral"
                animateKey={revision}
              />
            </StaggerItem>
          </Stagger>

          {/* ── Secondary financial row ──────────────────────────────── */}
          <Stagger className="admin-secondary-row">
            <StaggerItem>
              <div className="admin-panel admin-panel--tight">
                <span className="admin-kicker">COGS</span>
                <div className="admin-secondary-value num">
                  {cogsLoading ? <Skeleton className="w-24" /> : formatCurrency(summary.totalCOGS ?? 0)}
                </div>
                <span className="admin-secondary-sub">Cost of Goods</span>
              </div>
            </StaggerItem>
            <StaggerItem>
              <div className="admin-panel admin-panel--tight">
                <span className="admin-kicker">Profit</span>
                <div className={`admin-secondary-value num ${cogsMissing ? "text-erl-text-secondary" : (summary.grossProfit ?? 0) >= 0 ? "text-erl-success" : "text-erl-danger"}`}>
                  {cogsLoading
                    ? <Skeleton className="w-24" />
                    : cogsMissing
                      ? "Not available"
                      : formatCurrency(summary.grossProfit ?? 0)}
                </div>
                <span className="admin-secondary-sub">
                  {cogsMissing ? "Requires COGS setup" : "Revenue − COGS"}
                </span>
              </div>
            </StaggerItem>
            <StaggerItem>
              <div className="admin-panel admin-panel--tight">
                <span className="admin-kicker">Margin</span>
                <div className={`admin-secondary-value num ${cogsMissing ? "text-erl-text-secondary" : (summary.profitMargin ?? 0) >= 0 ? "text-erl-success" : "text-erl-danger"}`}>
                  {cogsLoading
                    ? <Skeleton className="w-16" />
                    : cogsMissing
                      ? "Not available"
                      : `${(summary.profitMargin ?? 0).toFixed(1)}%`}
                </div>
                <span className="admin-secondary-sub">
                  {cogsMissing ? "Requires COGS setup" : "Profit ÷ Revenue"}
                </span>
              </div>
            </StaggerItem>
          </Stagger>

          {/* ── Middle: chart + side stack ───────────────────────────── */}
          <div className="admin-mid-row">
            <StaggerItem className="h-full">
              <section className="admin-panel h-full">
                <div className="admin-panel-head">
                  <div>
                    <h2 className="admin-panel-title">Hourly Sales</h2>
                    <p className="admin-subtitle">Revenue by hour of day</p>
                  </div>
                </div>

                {!isTodayPeriod ? (
                  <EmptyState
                    icon={<Coffee size={22} strokeWidth={1.5} />}
                    title="Hourly view is for today"
                    description="Switch the period back to Today to see the hour-by-hour breakdown."
                  />
                ) : !hasRevenue ? (
                  <EmptyState
                    size="block"
                    icon={<ClipboardList size={22} strokeWidth={1.5} />}
                    title="No orders yet today"
                    description="The hourly chart appears once the first order is completed. Nothing is being plotted right now."
                  />
                ) : (
                  <HourlySalesChart
                    data={hourlyData}
                    compare={yesterdayHourly}
                    animateKey={revision}
                    label="Hourly revenue for today"
                  />
                )}
              </section>
            </StaggerItem>

            <div className="admin-side-stack">
              <StaggerItem>
                <section className="admin-panel">
                  <div className="admin-panel-head">
                    <h2 className="admin-panel-title">Top Items</h2>
                  </div>
                  {summary.topItems.length === 0 ? (
                    <EmptyState
                      icon={<PackageSearch size={20} strokeWidth={1.5} />}
                      title="Nothing sold yet"
                      description="Completed orders in this period will appear here."
                    />
                  ) : (
                    <ul className="m-0 p-0 list-none">
                      {summary.topItems.map((item, i) => (
                        <li key={item.name} className="mb-2 last:mb-0">
                          <div className="flex justify-between items-baseline gap-2 mb-1">
                            <span className="text-[14px] text-erl-text-primary truncate">
                              <span className="text-erl-accent-muted num mr-1.5">#{i + 1}</span>
                              {item.name}
                            </span>
                            <span className="text-[14px] text-erl-accent font-bold num shrink-0">{item.qty}</span>
                          </div>
                          <div className="admin-bar-track">
                            <div className="admin-bar-fill" style={{ width: `${Math.round((item.qty / maxTopItemQty) * 100)}%` }} />
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </StaggerItem>

              <StaggerItem>
                <section className="admin-panel">
                  <div className="admin-panel-head">
                    <h2 className="admin-panel-title">Revenue by Category</h2>
                  </div>
                  {summary.byCategory.length === 0 ? (
                    <EmptyState
                      icon={<PackageSearch size={20} strokeWidth={1.5} />}
                      title="No category mix yet"
                      description="Category revenue appears once items are sold in this period."
                    />
                  ) : (
                    <ul className="m-0 p-0 list-none">
                      {summary.byCategory.map((cat) => (
                        <li key={cat.category} className="mb-2 last:mb-0">
                          <div className="flex justify-between items-baseline gap-2 mb-1">
                            <span className="text-[14px] text-erl-text-secondary truncate">{cat.category}</span>
                            <span className="text-[14px] text-erl-accent font-bold num shrink-0">{formatCurrency(cat.revenue)}</span>
                          </div>
                          <div className="admin-bar-track">
                            <div className="admin-bar-fill" style={{ width: `${Math.round((cat.revenue / maxCategoryRevenue) * 100)}%` }} />
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </StaggerItem>

              {summary.byPayMethod.length > 0 && (
                <StaggerItem>
                  <section className="admin-panel">
                    <div className="admin-panel-head">
                      <h2 className="admin-panel-title">Payment Methods</h2>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      {summary.byPayMethod.map((pm) => (
                        <div key={pm.method} className="admin-pay-tile">
                          <span className="admin-kicker">{pm.method}</span>
                          <span className="admin-pay-value num">{formatCurrency(pm.total)}</span>
                          <span className="admin-secondary-sub">{pm.count} orders</span>
                        </div>
                      ))}
                    </div>
                  </section>
                </StaggerItem>
              )}
            </div>
          </div>

          {/* ── Bottom: recent orders feed ───────────────────────────── */}
          <StaggerItem>
            <section className="admin-panel admin-panel--flush">
              <div className="admin-panel-head px-4 pt-4">
                <div>
                  <h2 className="admin-panel-title">Recent Orders</h2>
                  <p className="admin-subtitle">Live feed of the latest tickets</p>
                </div>
              </div>
              {recentOrders.length === 0 ? (
                <div className="px-4 pb-4">
                  <EmptyState
                    icon={<ClipboardList size={20} strokeWidth={1.5} />}
                    title="No orders in this period"
                    description="New tickets will appear here the moment they come in."
                  />
                </div>
              ) : (
                <div className="admin-table-wrap">
                  <table className="admin-table">
                    <thead>
                      <tr>
                        {["Order", "Time", "Staff", "Type", "Items", "Total", "Ref", "Status", "", ""].map((h, i) => (
                          <th key={i} className={i >= 4 && i <= 5 ? "num" : ""}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {recentOrders.map((o) => (
                        <tr key={o.id}>
                          <td className="text-erl-text-primary font-semibold num">{o.id.slice(0, 8)}</td>
                          <td>{formatTime(o.createdAt)}</td>
                          <td>{o.staff?.name?.split(" ")[0] ?? '—'}</td>
                          <td>{o.type === "dine-in" ? (o.customerName || "Dine-in") : "Takeout"}</td>
                          <td className="num">{o.items.reduce((s, ci) => s + (ci?.qty ?? 0), 0)}</td>
                          <td className="num text-erl-accent font-semibold">{formatCurrency(o.total)}</td>
                          <td>
                            {(() => {
                              const split = parseSplitPayment(o);
                              const ref = split ? split.reference : (o.payMethod === 'ewallet' ? o.referenceNumber : undefined);
                              return ref ? <span className="text-erl-accent font-medium num">{ref}</span> : '—';
                            })()}
                          </td>
                          <td>
                            <span className={`pill text-[12px] py-0.5 px-1.5 ${o.status === "completed" ? "pill-success" : o.status === "ready" ? "pill-accent" : "pill-muted"}`}>{o.status}</span>
                          </td>
                          <td>
                            <button onClick={() => setReprintOrder(o)} className="admin-icon-button" title="Reprint receipt" aria-label="Reprint receipt">
                              <Printer size={14} strokeWidth={1.75} />
                            </button>
                          </td>
                          <td>
                            {onRepeatOrder && (
                              <button onClick={() => onRepeatOrder(o.items)} className="admin-icon-button" title="Repeat order" aria-label="Repeat order">
                                <RefreshCw size={14} strokeWidth={1.75} />
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </StaggerItem>
        </motion.div>
      </AnimatePresence>

      {/* Low inventory drawer */}
      <Drawer
        open={lowStockOpen}
        onClose={() => setLowStockOpen(false)}
        title="Low stock items"
        description={`${lowStockItems.length} of ${inventoryTotal} inventory items are at or below their reorder point.`}
      >
        {lowStockItems.length === 0 ? (
          <EmptyState
            icon={<PackageSearch size={20} strokeWidth={1.5} />}
            title="Nothing is low"
            description="Every tracked inventory item is above its reorder point."
          />
        ) : (
          <ul className="m-0 p-0 list-none">
            {lowStockItems.map((item) => (
              <li key={`${item.name}-${item.stock}-${item.threshold}`} className="admin-list-row">
                <span className="admin-list-row-name">{item.name}</span>
                <span className="num shrink-0 text-[13px]">
                  <span className="text-erl-danger font-bold">{item.stock}</span>
                  <span className="text-erl-text-secondary"> / {item.threshold}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Drawer>

      {/* COGS setup drawer */}
      <Drawer
        open={cogsHelpOpen}
        onClose={() => setCogsHelpOpen(false)}
        title="COGS not set up"
        description="Cost of goods is derived from your recipes and inventory costs. Without them, profit and margin cannot be calculated."
        footer={
          onNavigate ? (
            <button
              type="button"
              onClick={() => { setCogsHelpOpen(false); onNavigate('cogs'); }}
              className="admin-btn admin-btn--primary"
            >
              Open COGS page
            </button>
          ) : null
        }
      >
        <ul className="m-0 p-0 list-none">
          <li className="admin-list-row"><span className="admin-list-row-name">Set a purchase cost on every inventory item</span></li>
          <li className="admin-list-row"><span className="admin-list-row-name">Map menu items to their recipe ingredients</span></li>
          <li className="admin-list-row"><span className="admin-list-row-name">Recalculate COGS for the affected period</span></li>
        </ul>
      </Drawer>

      {/* Reprint receipt modal */}
      {reprintOrder && (
        <ReceiptPreview order={reprintOrder} onClose={() => setReprintOrder(null)} />
      )}
    </div>
  );
};
