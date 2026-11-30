import React, { useState, useEffect, useCallback, useMemo } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Calculator, ChevronRight } from "lucide-react";
import { formatCurrency, toLocalDateStr } from "../utils";
import { apiAdminGet, getSalesReport, getStaffReport, DailySalesReport, SalesReportSummary, StaffReport } from "../utils/api";
import { InventoryItem, InventoryMovement } from "../types";
import { useLocation } from "../contexts/LocationContext";
import { AnimatedSelect } from "./AnimatedSelect";
import { AnimatedDatePicker } from "./AnimatedDatePicker";
import type { AdminTab } from "./admin/nav";
import {
  EmptyState,
  ExportMenu,
  KpiCard,
  PeriodPills,
  Skeleton,
  Sparkline,
  Stagger,
  StaggerItem,
} from "./admin/ui";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  BarChart,
  Bar,
  ReferenceLine,
} from "recharts";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import ExcelJS from "exceljs";

type DateRange = "today" | "this_week" | "this_month" | "last_month" | "last_2_weeks" | "custom" | "jan" | "feb" | "mar" | "apr" | "may" | "jun" | "jul" | "aug" | "sep" | "oct" | "nov" | "dec" | "year_to_date";

interface Props {
  /** Lets the report link to other admin pages (e.g. the COGS screen). */
  onNavigate?: (tab: AdminTab) => void;
}

const PERIOD_OPTIONS: readonly { label: string; value: DateRange }[] = [
  { label: "Today", value: "today" },
  { label: "This Week", value: "this_week" },
  { label: "Last 2 Weeks", value: "last_2_weeks" },
  { label: "This Month", value: "this_month" },
  { label: "Last Month", value: "last_month" },
];

const MONTH_OPTIONS: readonly { label: string; value: DateRange }[] = [
  { label: "JAN", value: "jan" },
  { label: "FEB", value: "feb" },
  { label: "MAR", value: "mar" },
  { label: "APR", value: "apr" },
  { label: "MAY", value: "may" },
  { label: "JUN", value: "jun" },
  { label: "JUL", value: "jul" },
  { label: "AUG", value: "aug" },
  { label: "SEP", value: "sep" },
  { label: "OCT", value: "oct" },
  { label: "NOV", value: "nov" },
  { label: "DEC", value: "dec" },
  { label: "YTD", value: "year_to_date" },
];

export const AdminReports: React.FC<Props> = ({ onNavigate }) => {
  const { currentLocationId } = useLocation();
  const reduceMotion = useReducedMotion();
  const [activeReport, setActiveReport] = useState<"sales" | "inventory" | "staff">("sales");
  const [dateRange, setDateRange] = useState<DateRange>("this_week");
  const [startDate, setStartDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 7);
    return toLocalDateStr(d);
  });
  const [endDate, setEndDate] = useState(() => toLocalDateStr());
  const [loading, setLoading] = useState(false);
  const [showPrintModal, setShowPrintModal] = useState(false);
  const [printType, setPrintType] = useState<"summary" | "items" | "staff" | "stock">("summary");

  // Sales report data
  const [salesData, setSalesData] = useState<DailySalesReport[]>([]);
  const [salesSummary, setSalesSummary] = useState<SalesReportSummary>({ totalRevenue: 0, totalOrders: 0, avgOrder: 0, totalCOGS: 0, grossProfit: 0 });

  // Inventory report data
  const [inventoryItems, setInventoryItems] = useState<InventoryItem[]>([]);
  const [inventoryHistory, setInventoryHistory] = useState<InventoryMovement[]>([]);
  const [selectedInventoryItem, setSelectedInventoryItem] = useState<string | null>(null);

  // Staff report data
  const [staffStats, setStaffStats] = useState<StaffReport[]>([]);

  // Manual refetch trigger for custom date range
  const [customApplyTick, setCustomApplyTick] = useState(0);
  /** Changes only for an explicit report/period switch so background refreshes never animate. */
  const [viewRevision, setViewRevision] = useState(0);

  const fmt = (d: Date) => toLocalDateStr(d);

  const handlePeriodChange = (value: DateRange) => {
    setLoading(true);
    setDateRange(value);
    setViewRevision((r) => r + 1);
  };

  const handleReportChange = (value: "sales" | "inventory" | "staff") => {
    setLoading(true);
    setActiveReport(value);
    setViewRevision((r) => r + 1);
  };

  const getDateRange = useCallback((): { start: string; end: string } => {
    const today = new Date();
    const currentYear = today.getFullYear();
    const d = (offset: number) => {
      const x = new Date(today);
      x.setDate(x.getDate() + offset);
      return x;
    };

    const getMonthDates = (month: number) => {
      const start = new Date(currentYear, month, 1);
      const end = new Date(currentYear, month + 1, 0);
      return { start: fmt(start), end: fmt(end) };
    };

    switch (dateRange) {
      case "today":
        return { start: fmt(today), end: fmt(today) };
      case "this_week": {
        const startOfWeek = new Date(today);
        startOfWeek.setDate(today.getDate() - today.getDay());
        return { start: fmt(startOfWeek), end: fmt(today) };
      }
      case "this_month": {
        const startOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);
        return { start: fmt(startOfMonth), end: fmt(today) };
      }
      case "last_month": {
        const startOfLastMonth = new Date(today.getFullYear(), today.getMonth() - 1, 1);
        const endOfLastMonth = new Date(today.getFullYear(), today.getMonth(), 0);
        return { start: fmt(startOfLastMonth), end: fmt(endOfLastMonth) };
      }
      case "last_2_weeks": {
        const twoWeeksAgo = d(-14);
        return { start: fmt(twoWeeksAgo), end: fmt(today) };
      }
      case "year_to_date": {
        const startOfYear = new Date(currentYear, 0, 1);
        return { start: fmt(startOfYear), end: fmt(today) };
      }
      case "jan": return getMonthDates(0);
      case "feb": return getMonthDates(1);
      case "mar": return getMonthDates(2);
      case "apr": return getMonthDates(3);
      case "may": return getMonthDates(4);
      case "jun": return getMonthDates(5);
      case "jul": return getMonthDates(6);
      case "aug": return getMonthDates(7);
      case "sep": return getMonthDates(8);
      case "oct": return getMonthDates(9);
      case "nov": return getMonthDates(10);
      case "dec": return getMonthDates(11);
      case "custom":
        return { start: startDate, end: endDate };
      default:
        return { start: fmt(today), end: fmt(today) };
    }
  }, [dateRange, startDate, endDate]);

  useEffect(() => {
    if (dateRange !== "custom") {
      const { start, end } = getDateRange();
      setStartDate(start);
      setEndDate(end);
    }
  }, [dateRange, getDateRange]);

  const fetchSalesData = useCallback(async () => {
    const { start, end } = getDateRange();
    setLoading(true);
    try {
      const result = await getSalesReport(start, end, currentLocationId);
      setSalesData(result.data);
      setSalesSummary(result.summary);
    } catch (e) {
      console.error("Failed to fetch sales data", e);
    } finally {
      setLoading(false);
    }
  }, [getDateRange, customApplyTick, currentLocationId]);

  const fetchInventoryData = useCallback(async () => {
    setLoading(true);
    try {
      const locationQuery = currentLocationId == null ? "" : `?location_id=${encodeURIComponent(String(currentLocationId))}`;
      const items = await apiAdminGet<InventoryItem[]>(`/inventory${locationQuery}`);
      setInventoryItems(items);
    } catch (e) {
      console.error("Failed to fetch inventory", e);
    } finally {
      setLoading(false);
    }
  }, [currentLocationId]);

  const fetchInventoryHistory = useCallback(async (itemId?: string) => {
    try {
      const { start, end } = getDateRange();
      const qs = new URLSearchParams();
      qs.append("start", start);
      qs.append("end", end);
      if (itemId) qs.append("itemId", itemId);
      if (currentLocationId != null) qs.append("location_id", String(currentLocationId));
      qs.append("limit", "500");
      const rows = await apiAdminGet<InventoryMovement[]>(`/inventory/movements?${qs.toString()}`);
      setInventoryHistory(rows || []);
    } catch (e) {
      console.error("Failed to fetch inventory history", e);
    }
  }, [getDateRange, customApplyTick, currentLocationId]);

  const fetchStaffData = useCallback(async () => {
    const { start, end } = getDateRange();
    setLoading(true);
    try {
      const result = await getStaffReport(start, end, currentLocationId);
      setStaffStats(result);
    } catch (e) {
      console.error("Failed to fetch staff data", e);
    } finally {
      setLoading(false);
    }
  }, [getDateRange, customApplyTick, currentLocationId]);

  useEffect(() => {
    if (activeReport === "sales") fetchSalesData();
    else if (activeReport === "inventory") { fetchInventoryData(); fetchInventoryHistory(selectedInventoryItem || undefined); }
    else if (activeReport === "staff") fetchStaffData();
  }, [activeReport, fetchSalesData, fetchInventoryData, fetchStaffData, selectedInventoryItem]);

  // Export CSV
  const exportCSV = (filename: string, rows: string[][]) => {
    const csv = rows.map(r => r.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportSalesCSV = () => {
    const rows = [
      ["Date", "Orders", "Revenue", "COGS", "Profit"],
      ...salesData.map(d => [d.date, String(d.orders), String(d.revenue), String(d.cogs), String(d.profit)]),
      ["", "", "", "", ""],
      ["Summary", "", "", "", ""],
      ["Total Revenue", String(salesSummary.totalRevenue), "", "", ""],
      ["Total Orders", String(salesSummary.totalOrders), "", "", ""],
      ["Avg Order", String(salesSummary.avgOrder), "", "", ""],
      ["Total COGS", String(salesSummary.totalCOGS), "", "", ""],
      ["Gross Profit", String(salesSummary.grossProfit), "", "", ""],
    ];
    exportCSV(`sales-report-${startDate}-to-${endDate}.csv`, rows);
  };

  const exportStaffCSV = () => {
    const rows = [
      ["Staff", "Orders", "Revenue", "Avg/Order", "Hours Worked"],
      ...staffStats.map(s => [s.name, String(s.orders), String(s.revenue), s.orders > 0 ? String(s.revenue / s.orders) : "0", String(s.hoursWorked.toFixed(1))]),
    ];
    exportCSV(`staff-report-${startDate}-to-${endDate}.csv`, rows);
  };

  const exportInventoryCSV = () => {
    const rows = [
      ["Item", "Category", "Stock", "Unit", "Purchase Cost", "Unit Cost", "Low Stock Threshold"],
      ...inventoryItems.map(i => [i.name, i.category, String(i.stock), i.unit, String(i.purchase_cost ?? ""), String(i.unit_cost ?? ""), String(i.low_stock_threshold ?? 10)]),
    ];
    exportCSV(`inventory-report-${new Date().toISOString().split("T")[0]}.csv`, rows);
  };

  // PDF Export
  const getCompanyName = () => {
    try {
      const s = localStorage.getItem('erlbrew_company_settings');
      return s ? JSON.parse(s).company_name || 'Erlbrew Café POS' : 'Erlbrew Café POS';
    } catch { return 'Erlbrew Café POS'; }
  };

  const exportPDF = () => {
    const doc = new jsPDF();
    const company = getCompanyName();
    const reportType = activeReport === "sales" ? "Sales Report" : activeReport === "staff" ? "Staff Report" : "Inventory Report";
    const filename = `${activeReport}-report-${startDate}-to-${endDate}.pdf`;

    // Header
    doc.setFontSize(18);
    doc.text(company, 14, 22);
    doc.setFontSize(14);
    doc.text(reportType, 14, 32);
    doc.setFontSize(10);
    doc.setTextColor(128);
    doc.text(`Period: ${startDate} to ${endDate} | Generated: ${new Date().toLocaleString()}`, 14, 40);
    doc.setTextColor(0);

    let startY = 48;

    if (activeReport === "sales") {
      // Summary cards
      doc.setFontSize(9);
      const summaryData = [
        ["Total Revenue", formatCurrency(salesSummary.totalRevenue)],
        ["Total Orders", String(salesSummary.totalOrders)],
        ["Avg Order", formatCurrency(salesSummary.avgOrder)],
        ["COGS", formatCurrency(salesSummary.totalCOGS)],
        ["Gross Profit", formatCurrency(salesSummary.grossProfit)],
        ["Margin", salesSummary.totalRevenue > 0 ? `${((salesSummary.grossProfit / salesSummary.totalRevenue) * 100).toFixed(1)}%` : "0%"],
      ];
      autoTable(doc, {
        startY,
        head: [["Metric", "Value"]],
        body: summaryData,
        theme: "grid",
        headStyles: { fillColor: [201, 135, 58] },
        styles: { fontSize: 9 },
        margin: { left: 14 },
      });
      startY = (doc as any).lastAutoTable.finalY + 10;

      // Daily breakdown
      autoTable(doc, {
        startY,
        head: [["Date", "Orders", "Revenue", "COGS", "Profit"]],
        body: salesData.map(d => [d.date, String(d.orders), formatCurrency(d.revenue), formatCurrency(d.cogs), formatCurrency(d.profit)]),
        theme: "grid",
        headStyles: { fillColor: [201, 135, 58] },
        styles: { fontSize: 8 },
        margin: { left: 14 },
      });
    } else if (activeReport === "staff") {
      autoTable(doc, {
        startY,
        head: [["Staff", "Orders", "Revenue", "Avg/Order", "Hours", "Revenue/Hr"]],
        body: staffStats.map(s => [
          s.name,
          String(s.orders),
          formatCurrency(s.revenue),
          s.orders > 0 ? formatCurrency(s.revenue / s.orders) : "-",
          s.hoursWorked > 0 ? `${s.hoursWorked.toFixed(1)}h` : "-",
          s.hoursWorked > 0 ? formatCurrency(s.revenue / s.hoursWorked) : "-",
        ]),
        theme: "grid",
        headStyles: { fillColor: [201, 135, 58] },
        styles: { fontSize: 8 },
        margin: { left: 14 },
      });
    } else {
      // Inventory
      const turnoverData = computeTurnoverByCategory();
      autoTable(doc, {
        startY,
        head: [["Category", "Items", "Total Stock Value", "Turnover Rate", "Days of Supply"]],
        body: turnoverData.map(t => [
          t.category,
          String(t.itemCount),
          formatCurrency(t.totalValue),
          t.turnoverRate > 0 ? `${t.turnoverRate.toFixed(1)}x` : "N/A",
          t.daysOfSupply > 0 ? `${t.daysOfSupply.toFixed(0)} days` : "N/A",
        ]),
        theme: "grid",
        headStyles: { fillColor: [201, 135, 58] },
        styles: { fontSize: 8 },
        margin: { left: 14 },
      });
      startY = (doc as any).lastAutoTable.finalY + 10;

      autoTable(doc, {
        startY,
        head: [["Item", "Category", "Stock", "Unit", "Unit Cost", "Value"]],
        body: inventoryItems.map((i: any) => [
          i.name,
          i.category,
          String(i.stock),
          i.unit,
          i.unit_cost != null ? formatCurrency(i.unit_cost) : "-",
          i.unit_cost != null ? formatCurrency(i.stock * i.unit_cost) : "-",
        ]),
        theme: "grid",
        headStyles: { fillColor: [201, 135, 58] },
        styles: { fontSize: 8 },
        margin: { left: 14 },
      });
    }

    doc.save(filename);
  };

  // Excel Export
  const exportExcel = async () => {
    const wb = new ExcelJS.Workbook();
    const filename = `${activeReport}-report-${startDate}-to-${endDate}.xlsx`;

    const headerStyle = {
      font: { bold: true, color: { argb: "FFFFFFFF" } } as ExcelJS.Font,
      fill: { type: "pattern" as const, pattern: "solid" as const, fgColor: { argb: "FFC9873A" } },
    };

    if (activeReport === "sales") {
      const summarySheet = wb.addWorksheet("Summary");
      summarySheet.columns = [{ header: "Metric", key: "metric", width: 20 }, { header: "Value", key: "value", width: 20 }];
      summarySheet.getRow(1).eachCell((cell) => { cell.font = headerStyle.font; cell.fill = headerStyle.fill; });
      [
        { metric: "Total Revenue", value: salesSummary.totalRevenue },
        { metric: "Total Orders", value: salesSummary.totalOrders },
        { metric: "Avg Order", value: salesSummary.avgOrder },
        { metric: "COGS", value: salesSummary.totalCOGS },
        { metric: "Gross Profit", value: salesSummary.grossProfit },
        { metric: "Margin %", value: salesSummary.totalRevenue > 0 ? (salesSummary.grossProfit / salesSummary.totalRevenue) * 100 : 0 },
      ].forEach(row => summarySheet.addRow(row));

      const dailySheet = wb.addWorksheet("Daily Breakdown");
      dailySheet.columns = [
        { header: "Date", key: "date", width: 15 },
        { header: "Orders", key: "orders", width: 10 },
        { header: "Revenue", key: "revenue", width: 15 },
        { header: "COGS", key: "cogs", width: 15 },
        { header: "Profit", key: "profit", width: 15 },
      ];
      dailySheet.getRow(1).eachCell((cell) => { cell.font = headerStyle.font; cell.fill = headerStyle.fill; });
      salesData.forEach(d => dailySheet.addRow(d));
    } else if (activeReport === "staff") {
      const sheet = wb.addWorksheet("Staff Performance");
      sheet.columns = [
        { header: "Staff", key: "name", width: 20 },
        { header: "Orders", key: "orders", width: 10 },
        { header: "Revenue", key: "revenue", width: 15 },
        { header: "Avg/Order", key: "avg", width: 15 },
        { header: "Hours", key: "hours", width: 10 },
        { header: "Revenue/Hr", key: "revHr", width: 15 },
      ];
      sheet.getRow(1).eachCell((cell) => { cell.font = headerStyle.font; cell.fill = headerStyle.fill; });
      staffStats.forEach(s => sheet.addRow({
        name: s.name,
        orders: s.orders,
        revenue: s.revenue,
        avg: s.orders > 0 ? s.revenue / s.orders : 0,
        hours: s.hoursWorked,
        revHr: s.hoursWorked > 0 ? s.revenue / s.hoursWorked : 0,
      }));
    } else {
      const turnoverData = computeTurnoverByCategory();
      const turnoverSheet = wb.addWorksheet("Turnover Analysis");
      turnoverSheet.columns = [
        { header: "Category", key: "category", width: 20 },
        { header: "Items", key: "itemCount", width: 10 },
        { header: "Total Stock Value", key: "totalValue", width: 18 },
        { header: "Turnover Rate", key: "turnoverRate", width: 15 },
        { header: "Days of Supply", key: "daysOfSupply", width: 15 },
      ];
      turnoverSheet.getRow(1).eachCell((cell) => { cell.font = headerStyle.font; cell.fill = headerStyle.fill; });
      turnoverData.forEach(t => turnoverSheet.addRow(t));

      const invSheet = wb.addWorksheet("Inventory Items");
      invSheet.columns = [
        { header: "Item", key: "name", width: 25 },
        { header: "Category", key: "category", width: 15 },
        { header: "Stock", key: "stock", width: 10 },
        { header: "Unit", key: "unit", width: 10 },
        { header: "Purchase Cost", key: "purchase_cost", width: 15 },
        { header: "Unit Cost", key: "unit_cost", width: 15 },
        { header: "Stock Value", key: "stockValue", width: 15 },
      ];
      invSheet.getRow(1).eachCell((cell) => { cell.font = headerStyle.font; cell.fill = headerStyle.fill; });
      inventoryItems.forEach((i: any) => invSheet.addRow({
        name: i.name,
        category: i.category,
        stock: i.stock,
        unit: i.unit,
        purchase_cost: i.purchase_cost ?? "",
        unit_cost: i.unit_cost ?? "",
        stockValue: i.unit_cost ? i.stock * i.unit_cost : "",
      }));
    }

    const buffer = await wb.xlsx.writeBuffer();
    const blob = new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Inventory Turnover Computation
  const computeTurnoverByCategory = useCallback(() => {
    const categoryMap: Record<string, { totalValue: number; itemCount: number; totalStock: number }> = {};
    inventoryItems.forEach((item: any) => {
      const cat = item.category || "Uncategorized";
      if (!categoryMap[cat]) categoryMap[cat] = { totalValue: 0, itemCount: 0, totalStock: 0 };
      const value = (item.unit_cost || item.purchase_cost || 0) * item.stock;
      categoryMap[cat].totalValue += value;
      categoryMap[cat].totalStock += item.stock;
      categoryMap[cat].itemCount += 1;
    });

    const avgInventory = Object.values(categoryMap).reduce((s, c) => s + c.totalValue, 0);
    const totalCOGSForPeriod = salesSummary.totalCOGS || 0;
    const overallTurnover = avgInventory > 0 ? totalCOGSForPeriod / avgInventory : 0;

    return Object.entries(categoryMap).map(([category, data]) => ({
      category,
      itemCount: data.itemCount,
      totalValue: data.totalValue,
      turnoverRate: data.totalValue > 0 ? (totalCOGSForPeriod * (data.totalValue / (avgInventory || 1))) / data.totalValue : 0,
      daysOfSupply: overallTurnover > 0 ? 365 / overallTurnover : 0,
    }));
  }, [inventoryItems, salesSummary.totalCOGS]);

  const turnoverByCategory = computeTurnoverByCategory();
  const totalInventoryValue = turnoverByCategory.reduce((s, t) => s + t.totalValue, 0);
  const avgTurnoverRate = turnoverByCategory.length > 0
    ? turnoverByCategory.reduce((s, t) => s + t.turnoverRate, 0) / turnoverByCategory.length
    : 0;
  const avgDaysOfSupply = avgTurnoverRate > 0 ? 365 / avgTurnoverRate : 0;

  const lowStockItems = inventoryItems.filter((i: any) => i.stock <= (i.low_stock_threshold || 10));
  const outOfStockItems = inventoryItems.filter((i: any) => i.stock <= 0);

  const labelStyle = "text-[12px] text-erl-text-secondary tracking-widest uppercase font-bold";

  // ── Sales report derived view state ──────────────────────────────────────
  const todayStr = toLocalDateStr();
  const cogsNotConfigured = salesSummary.totalRevenue > 0 && salesSummary.totalCOGS === 0;

  const bestDay = useMemo(() => {
    if (!salesData.length) return null;
    return salesData.reduce((best, d) => (d.revenue > best.revenue ? d : best), salesData[0]);
  }, [salesData]);

  const worstDay = useMemo(() => {
    if (!salesData.length) return null;
    return salesData.reduce((worst, d) => (d.revenue < worst.revenue ? d : worst), salesData[0]);
  }, [salesData]);

  const sparkSeries = useMemo(() => salesData.map((d) => d.revenue), [salesData]);

  const exportActions = [
    {
      id: "csv",
      label: "Export CSV",
      description: "Spreadsheet-ready rows",
      onSelect: () => {
        if (activeReport === "sales") exportSalesCSV();
        else if (activeReport === "staff") exportStaffCSV();
        else exportInventoryCSV();
      },
    },
    { id: "pdf", label: "Export PDF", description: "Print-ready document", onSelect: exportPDF },
    { id: "excel", label: "Export Excel", description: "Formatted .xlsx workbook", onSelect: () => exportExcel() },
    { id: "print", label: "Print", description: "Choose a print layout", onSelect: () => setShowPrintModal(true) },
  ];

  return (
    <div className="flex flex-col flex-1 overflow-hidden min-h-0">
      {/* Report Type Tabs */}
      <div className="flex flex-col sm:flex-row gap-2 sm:gap-3 px-4 py-3 border-b border-erl-border-default flex-shrink-0 justify-between items-start sm:items-center">
        <div className="flex gap-1.5 overflow-x-auto hide-scrollbar w-full sm:w-auto pb-1 sm:pb-0">
          {([["sales", "Sales Report"], ["inventory", "Inventory Report"], ["staff", "Staff Report"]] as const).map(([key, label]) => (
            <button key={key} onClick={() => handleReportChange(key)} className={`
              flex-shrink-0 px-4 py-[7px] rounded-lg text-[12px] font-bold tracking-wide cursor-pointer uppercase
              ${activeReport === key ? "border-[1.5px] border-erl-accent bg-erl-accent/15 text-erl-accent" : "border-[1.5px] border-erl-border-default bg-transparent text-erl-text-secondary"}
            `}>
              {label}
            </button>
          ))}
        </div>
        <ExportMenu actions={exportActions} className="w-full sm:w-auto" />
      </div>

      {/* Date Range Selector (only for Sales and Staff reports) */}
      {activeReport !== "inventory" && (
        <div className="flex flex-col gap-2 px-4 py-3 border-b border-erl-border-subtle">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 flex-wrap">
            <span className="admin-kicker flex-shrink-0">Period</span>
            <PeriodPills
              options={PERIOD_OPTIONS}
              value={dateRange}
              onChange={handlePeriodChange}
              layoutId="admin-period-pill"
              label="Report period"
            />
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 flex-wrap">
            <span className="admin-kicker flex-shrink-0">Month</span>
            <PeriodPills
              options={MONTH_OPTIONS}
              value={dateRange}
              onChange={handlePeriodChange}
              layoutId="admin-month-pill"
              label="Report month"
            />
          </div>
          {dateRange === "custom" && (
            <div className="flex items-center gap-2">
              <AnimatedDatePicker value={startDate} onChange={setStartDate} className="min-w-[130px]" />
              <span className="text-erl-text-secondary text-[12px]">to</span>
              <AnimatedDatePicker value={endDate} onChange={setEndDate} className="min-w-[130px]" />
              <button
                onClick={() => {
                  setLoading(true);
                  setCustomApplyTick((t) => t + 1);
                  setViewRevision((r) => r + 1);
                }}
                className="admin-btn admin-btn--primary"
              >
                Apply
              </button>
            </div>
          )}
        </div>
      )}

      {/* Content */}
      <div className="scroll-area flex-1 p-4 overflow-y-auto">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={viewRevision}
            initial={reduceMotion ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduceMotion ? undefined : { opacity: 0 }}
            transition={{ duration: reduceMotion ? 0 : 0.18, ease: [0.16, 1, 0.3, 1] }}
          >
        {loading ? (
          <div className="admin-stack" role="status" aria-label="Loading report">
            <Skeleton className="w-full h-72" radius="1rem" />
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-20" radius="1rem" />
              ))}
            </div>
            <Skeleton className="w-full h-64" radius="1rem" />
          </div>
        ) : (
          <>
            {/* SALES REPORT */}
            {activeReport === "sales" && (
              <div>
                {/* Charts */}
                <section className="admin-panel mb-4">
                  <div className="admin-panel-head">
                    <div>
                      <h2 className="admin-panel-title">{cogsNotConfigured ? "Revenue Trend" : "Revenue vs Profit"}</h2>
                      <p className="admin-subtitle">
                        {cogsNotConfigured
                          ? "Daily revenue totals — profit is unavailable until COGS is set up"
                          : "Daily totals for the selected period"}
                      </p>
                    </div>
                  </div>
                  {salesData.length > 0 ? (
                    <>
                      <ResponsiveContainer width="100%" height={240}>
                        <LineChart data={salesData} margin={{ top: 8, right: 8, bottom: 4, left: 4 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
                          <XAxis
                            dataKey="date"
                            tick={{ fontSize: 12, fill: "var(--chart-axis)" }}
                            tickFormatter={(v: string) => v?.slice(5) ?? ""}
                            minTickGap={24}
                            axisLine={{ stroke: "var(--color-border-medium)" }}
                            tickLine={false}
                          />
                          <YAxis
                            tick={{ fontSize: 12, fill: "var(--chart-axis)" }}
                            tickFormatter={(v) => "PHP " + (v / 1000).toFixed(0) + "k"}
                            axisLine={false}
                            tickLine={false}
                            width={48}
                          />
                          <Tooltip
                            formatter={(value: any, name: any) => [formatCurrency(value), name]}
                            contentStyle={{
                              background: "var(--bg-elevated)",
                              border: "1px solid var(--border-medium)",
                              borderRadius: 8,
                              fontSize: 12,
                              fontVariantNumeric: "lining-nums tabular-nums",
                            }}
                            labelStyle={{ color: "var(--text-primary)", fontSize: 12 }}
                          />
                          {/* Straight segments — smoothed splines overshoot on daily totals. */}
                          <Line
                            type="linear"
                            dataKey="revenue"
                            stroke="var(--chart-revenue)"
                            strokeWidth={2.25}
                            dot={{ fill: "var(--chart-revenue)", r: 2.5 }}
                            activeDot={{ r: 4 }}
                            name="Revenue"
                            animationDuration={reduceMotion ? 0 : 280}
                          />
                          {!cogsNotConfigured ? (
                            <>
                              <Line
                                type="linear"
                                dataKey="profit"
                                stroke="var(--chart-profit)"
                                strokeWidth={2}
                                dot={{ fill: "var(--chart-profit)", r: 2 }}
                                name="Profit"
                                animationDuration={reduceMotion ? 0 : 280}
                              />
                              <Line
                                type="linear"
                                dataKey="cogs"
                                stroke="var(--chart-cogs)"
                                strokeWidth={1.5}
                                strokeDasharray="5 4"
                                dot={{ fill: "var(--chart-cogs)", r: 2 }}
                                name="COGS"
                                animationDuration={reduceMotion ? 0 : 280}
                              />
                            </>
                          ) : null}
                          {salesData.some((d) => d.date === todayStr) ? (
                            <ReferenceLine
                              x={todayStr}
                              stroke="var(--chart-compare)"
                              strokeDasharray="3 3"
                              label={{
                                value: "partial",
                                position: "insideTopRight",
                                fill: "var(--chart-axis)",
                                fontSize: 12,
                              }}
                            />
                          ) : null}
                        </LineChart>
                      </ResponsiveContainer>

                      <div className="admin-legend">
                        <span className="admin-legend-item">
                          <span className="admin-legend-swatch" style={{ background: "var(--chart-revenue)" }} aria-hidden="true" />
                          Revenue
                        </span>
                        {!cogsNotConfigured ? (
                          <>
                            <span className="admin-legend-item">
                              <span className="admin-legend-swatch" style={{ background: "var(--chart-profit)" }} aria-hidden="true" />
                              Profit
                            </span>
                            <span className="admin-legend-item">
                              <span className="admin-legend-swatch admin-legend-swatch--dashed" style={{ color: "var(--chart-cogs)" }} aria-hidden="true" />
                              COGS
                            </span>
                          </>
                        ) : null}
                      </div>
                    </>
                  ) : (
                    <EmptyState
                      size="block"
                      title="No sales data for this period"
                      description="Pick another date range, or check that completed orders exist for these dates."
                    />
                  )}
                </section>

                {/* Summary Cards */}
                <Stagger className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 mb-4">
                  <StaggerItem>
                    <KpiCard
                      label="Total Revenue"
                      value={salesSummary.totalRevenue}
                      format={formatCurrency}
                      subLabel="Selected period"
                      animateKey={`${dateRange}-${startDate}-${endDate}`}
                    />
                  </StaggerItem>
                  <StaggerItem>
                    <KpiCard
                      label="Total Orders"
                      value={salesSummary.totalOrders}
                      format={(n) => Math.round(n).toLocaleString("en-PH")}
                      subLabel="Selected period"
                      tone="neutral"
                      animateKey={`${dateRange}-${startDate}-${endDate}`}
                    />
                  </StaggerItem>
                  <StaggerItem>
                    <KpiCard
                      label="Avg Order"
                      value={salesSummary.avgOrder}
                      format={formatCurrency}
                      subLabel="Per ticket"
                      tone="positive"
                      animateKey={`${dateRange}-${startDate}-${endDate}`}
                    />
                  </StaggerItem>
                  <StaggerItem>
                    <KpiCard
                      label="COGS"
                      value={salesSummary.totalCOGS}
                      format={formatCurrency}
                      subLabel="Cost of Goods"
                      tone="neutral"
                      animateKey={`${dateRange}-${startDate}-${endDate}`}
                    />
                  </StaggerItem>
                  {cogsNotConfigured ? (
                    <StaggerItem>
                      <div className="admin-panel admin-panel--tight" style={{ minHeight: "100%" }}>
                        <span className="admin-kicker">Gross Profit</span>
                        <span className="admin-secondary-value text-erl-text-secondary">Not available</span>
                        <span className="admin-secondary-sub">COGS is not configured</span>
                      </div>
                    </StaggerItem>
                  ) : (
                    <StaggerItem>
                      <KpiCard
                        label="Gross Profit"
                        value={salesSummary.grossProfit}
                        format={formatCurrency}
                        subLabel="Revenue minus COGS"
                        tone={salesSummary.grossProfit >= 0 ? "positive" : "negative"}
                        animateKey={`${dateRange}-${startDate}-${endDate}`}
                      />
                    </StaggerItem>
                  )}
                  {cogsNotConfigured ? (
                    <StaggerItem>
                      <div className="admin-panel admin-panel--tight" style={{ minHeight: "100%" }}>
                        <span className="admin-kicker">Margin</span>
                        <span className="admin-secondary-value text-erl-text-secondary">Not available</span>
                        <span className="admin-secondary-sub">COGS is not configured</span>
                      </div>
                    </StaggerItem>
                  ) : (
                    <StaggerItem>
                      <KpiCard
                        label="Margin"
                        value={salesSummary.totalRevenue > 0 ? (salesSummary.grossProfit / salesSummary.totalRevenue) * 100 : 0}
                        format={(n) => `${n.toFixed(1)}%`}
                        subLabel="Profit over revenue"
                        tone={salesSummary.grossProfit >= 0 ? "positive" : "negative"}
                        animateKey={`${dateRange}-${startDate}-${endDate}`}
                      />
                    </StaggerItem>
                  )}
                </Stagger>

                {cogsNotConfigured && (
                  <div className="admin-panel mb-4" style={{ borderColor: "rgb(var(--color-accent) / 0.35)" }}>
                    <div className="flex items-start gap-3 flex-wrap">
                      <span className="admin-empty-icon" style={{ marginBottom: 0 }} aria-hidden="true">
                        <Calculator size={18} strokeWidth={1.75} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="admin-empty-title m-0">COGS not set up</p>
                        <p className="admin-empty-desc m-0 mt-1" style={{ maxWidth: "60ch" }}>
                          Cost of goods is zero for this period, so profit and margin cannot be calculated.
                          Set costs on your inventory items and map them through the menu recipes.
                        </p>
                      </div>
                      {onNavigate ? (
                        <button
                          type="button"
                          onClick={() => onNavigate("cogs")}
                          className="admin-btn admin-btn--primary"
                        >
                          Open COGS page
                          <ChevronRight size={14} strokeWidth={2} />
                        </button>
                      ) : null}
                    </div>
                  </div>
                )}

                {/* Daily Breakdown Table */}
                {salesData.length > 0 && (
                  <section className="admin-panel admin-panel--flush">
                    <div className="admin-panel-head px-4 pt-4">
                      <div>
                        <h2 className="admin-panel-title">Daily Breakdown</h2>
                        <p className="admin-subtitle">Best and worst days are highlighted</p>
                      </div>
                    </div>
                    <div className="admin-table-wrap">
                      <table className="admin-table">
                        <thead>
                          <tr>
                            <th>Date</th>
                            <th className="num">Orders</th>
                            <th className="num">Revenue</th>
                            <th className="num">COGS</th>
                            <th className="num">Profit</th>
                            <th className="num">Trend</th>
                          </tr>
                        </thead>
                        <tbody>
                          {salesData.map((d, index) => {
                            const isBest = bestDay?.date === d.date && salesData.length > 1;
                            const isWorst = worstDay?.date === d.date && salesData.length > 1;
                            const isPartial = d.date === todayStr;
                            return (
                              <tr
                                key={d.date}
                                className={`${isBest ? "is-best" : ""} ${isWorst ? "is-worst" : ""}`}
                              >
                                <td className="text-erl-text-primary">
                                  {d.date}
                                  {isPartial ? (
                                    <span className="admin-partial-tag" title="Today is still in progress">
                                      partial
                                    </span>
                                  ) : null}
                                  {isBest ? <span className="admin-row-tag admin-row-tag--best">best</span> : null}
                                  {isWorst ? <span className="admin-row-tag admin-row-tag--worst">lowest</span> : null}
                                </td>
                                <td className="num">{d.orders}</td>
                                <td className="num text-erl-accent font-semibold">{formatCurrency(d.revenue)}</td>
                                <td className="num text-erl-text-secondary">{formatCurrency(d.cogs)}</td>
                                <td className={`num font-semibold ${cogsNotConfigured ? "text-erl-text-secondary" : d.profit >= 0 ? "text-erl-success" : "text-erl-danger"}`}>
                                  {cogsNotConfigured ? "—" : formatCurrency(d.profit)}
                                </td>
                                <td className="num">
                                  <Sparkline
                                    values={sparkSeries}
                                    highlightIndex={index}
                                    color={isPartial ? "var(--chart-compare)" : "var(--chart-revenue)"}
                                    label={`Revenue trend for ${d.date}`}
                                    className="ml-auto"
                                  />
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </section>
                )}
              </div>
            )}

          {/* INVENTORY REPORT */}
            {activeReport === "inventory" && (
              <div>
                {/* Summary */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 mb-4">
                  <div className="bg-erl-surface rounded-[10px] p-3 text-center">
                    <div className="text-xl font-bold text-erl-accent">{inventoryItems.length}</div>
                    <div className={labelStyle}>Total Items</div>
                  </div>
                  <div className="bg-erl-surface rounded-[10px] p-3 text-center">
                    <div className="text-xl font-bold text-erl-danger">{lowStockItems.length}</div>
                    <div className={labelStyle}>Low Stock</div>
                  </div>
                  <div className="bg-erl-surface rounded-[10px] p-3 text-center">
                    <div className="text-xl font-bold text-erl-danger">{outOfStockItems.length}</div>
                    <div className={labelStyle}>Out of Stock</div>
                  </div>
                </div>

                {/* Turnover KPI Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 mb-4">
                  <div className="bg-erl-surface rounded-[10px] p-3 text-center">
                    <div className="text-xl font-bold text-erl-success">{avgTurnoverRate > 0 ? `${avgTurnoverRate.toFixed(1)}x` : "N/A"}</div>
                    <div className={labelStyle}>Avg Turnover Rate</div>
                  </div>
                  <div className="bg-erl-surface rounded-[10px] p-3 text-center">
                    <div className="text-xl font-bold text-erl-accent">{avgDaysOfSupply > 0 ? `${avgDaysOfSupply.toFixed(0)} days` : "N/A"}</div>
                    <div className={labelStyle}>Avg Days of Supply</div>
                  </div>
                  <div className="bg-erl-surface rounded-[10px] p-3 text-center">
                    <div className="text-xl font-bold text-erl-text-primary">{formatCurrency(totalInventoryValue)}</div>
                    <div className={labelStyle}>Total Inventory Value</div>
                  </div>
                </div>

                {/* Turnover by Category Chart */}
                {turnoverByCategory.length > 0 && (
                  <div className="bg-erl-surface rounded-xl p-4 mb-4">
                    <div className="text-[12px] text-erl-text-secondary tracking-widest uppercase mb-3">
                      Turnover Rate by Category
                    </div>
                    <ResponsiveContainer width="100%" height={200}>
                      <BarChart data={turnoverByCategory}>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
                        <XAxis dataKey="category" tick={{ fontSize: 12, fill: "var(--chart-axis)" }} />
                        <YAxis tick={{ fontSize: 12, fill: "var(--chart-axis)" }} />
                        <Tooltip
                          contentStyle={{ background: "var(--bg-elevated)", border: "1px solid var(--border-medium)", borderRadius: 8, fontSize: 12 }}
                          formatter={(value: any, name: any) => [name === "turnoverRate" ? `${Number(value).toFixed(1)}x` : formatCurrency(value), name === "turnoverRate" ? "Turnover Rate" : "Stock Value"]}
                        />
                        <Bar dataKey="turnoverRate" fill="var(--chart-revenue)" radius={[4, 4, 0, 0]} name="Turnover Rate" />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}

                {/* Inventory History Chart */}
                {inventoryHistory.length > 0 && (
                  <div className="bg-erl-surface rounded-xl p-4 mb-4">
                    <div className="flex items-center justify-between mb-3">
                      <div className="text-[12px] text-erl-text-secondary tracking-widest uppercase">Stock Movements</div>
                      <AnimatedSelect
                        options={[
                          { value: "", label: "All items" },
                          ...inventoryItems.map((i) => ({ value: i.id, label: i.name })),
                        ]}
                        value={selectedInventoryItem || ""}
                        onChange={(val) => setSelectedInventoryItem(val || null)}
                      />
                    </div>
                    <ResponsiveContainer width="100%" height={200}>
                      <BarChart data={inventoryHistory.slice().reverse()}>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
                        <XAxis dataKey="created_at" tick={{ fontSize: 12, fill: "var(--chart-axis)" }} tickFormatter={(v) => v ? v.slice(0, 10) : ""} minTickGap={24} />
                        <YAxis tick={{ fontSize: 12, fill: "var(--chart-axis)" }} />
                        <Tooltip
                          contentStyle={{ background: "var(--bg-elevated)", border: "1px solid var(--border-medium)", borderRadius: 8, fontSize: 12 }}
                          formatter={(_value: any, _name: any, props: any) => {
                            const row = props?.payload;
                            return [`${row?.quantity || 0} ${row?.unit || ''}`, row?.movement_type || ''];
                          }}
                          labelFormatter={(label: any) => `Date: ${label?.slice(0, 10) || ""}`}
                        />
                        <Bar dataKey="quantity" fill="var(--chart-revenue)" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}

                {/* Low Stock Alert Table */}
                {lowStockItems.length > 0 && (
                  <div className="bg-erl-surface rounded-xl mb-4 overflow-hidden">
                    <div className="px-3.5 py-2.5 border-b border-erl-border-subtle text-[12px] font-semibold text-erl-danger tracking-widest uppercase">
                      Low Stock Alerts
                    </div>
                    <div className="admin-table-wrap">
                    <table className="admin-table">
                      <thead>
                        <tr className="bg-erl-elevated">
                          <th className="px-3 py-2 text-left text-erl-text-secondary font-semibold">Item</th>
                          <th className="px-3 py-2 text-center text-erl-text-secondary font-semibold">Category</th>
                          <th className="px-3 py-2 text-right text-erl-text-secondary font-semibold">Stock</th>
                          <th className="px-3 py-2 text-right text-erl-text-secondary font-semibold">Alert At</th>
                        </tr>
                      </thead>
                      <tbody>
                        {lowStockItems.map((item: any) => (
                          <tr key={item.id} className="border-t border-erl-border-subtle">
                            <td className="px-3 py-2 text-erl-text-primary font-medium">{item.name}</td>
                            <td className="px-3 py-2 text-center text-erl-text-secondary">{item.category}</td>
                            <td className={`px-3 py-2 text-right font-semibold ${item.stock <= 0 ? "text-erl-danger" : "text-erl-danger"}`}>
                              {item.stock} {item.unit}
                            </td>
                            <td className="px-3 py-2 text-right text-erl-text-secondary">
                              {item.low_stock_threshold} {item.unit}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Full Inventory Table */}
                <div className="bg-erl-surface rounded-xl overflow-hidden">
                  <div className="px-3.5 py-2.5 border-b border-erl-border-subtle text-[12px] font-semibold text-erl-text-secondary tracking-widest uppercase">
                    All Inventory Items
                  </div>
                  <div className="admin-table-wrap">
                  <table className="admin-table">
                    <thead>
                      <tr className="bg-erl-elevated">
                        <th className="px-3 py-2 text-left text-erl-text-secondary font-semibold">Item</th>
                        <th className="px-3 py-2 text-center text-erl-text-secondary font-semibold">Category</th>
                        <th className="px-3 py-2 text-right text-erl-text-secondary font-semibold">Stock</th>
                        <th className="px-3 py-2 text-right text-erl-text-secondary font-semibold">Unit</th>
                        <th className="px-3 py-2 text-right text-erl-text-secondary font-semibold">Purchase Cost</th>
                        <th className="px-3 py-2 text-right text-erl-text-secondary font-semibold">Unit Cost</th>
                      </tr>
                    </thead>
                    <tbody>
                      {inventoryItems.map((item: any) => (
                        <tr key={item.id} className="border-t border-erl-border-subtle">
                          <td className="px-3 py-2 text-erl-text-primary font-medium">{item.name}</td>
                          <td className="px-3 py-2 text-center text-erl-text-secondary">{item.category}</td>
                          <td className={`px-3 py-2 text-right ${item.stock <= (item.low_stock_threshold || 10) ? "text-erl-danger" : "text-erl-text-primary"}`}>
                            {item.stock}
                          </td>
                          <td className="px-3 py-2 text-right text-erl-text-secondary">{item.unit}</td>
                          <td className="px-3 py-2 text-right text-erl-text-primary">
                            {item.purchase_cost != null ? formatCurrency(item.purchase_cost) : "-"}
                          </td>
                          <td className="px-3 py-2 text-right text-erl-text-primary">
                            {item.unit_cost != null ? formatCurrency(item.unit_cost) : "-"}
                          </td>
                        </tr>
                      ))}
                      {inventoryItems.length === 0 && (
                        <tr>
                          <td colSpan={6} className="p-6 text-center text-erl-text-secondary">
                            No inventory items found
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
                </div>
              </div>
            )}

            {/* STAFF REPORT */}
            {activeReport === "staff" && (
              <div>
                <div className="bg-erl-surface rounded-xl overflow-hidden">
                  <div className="px-3.5 py-2.5 border-b border-erl-border-subtle text-[12px] font-semibold text-erl-text-secondary tracking-widest uppercase">
                    Staff Performance ({startDate} to {endDate})
                  </div>
                  <div className="admin-table-wrap">
                  <table className="admin-table">
                    <thead>
                      <tr className="bg-erl-elevated">
                        <th className="px-3 py-2 text-left text-erl-text-secondary font-semibold">Staff</th>
                        <th className="px-3 py-2 text-right text-erl-text-secondary font-semibold">Orders</th>
                        <th className="px-3 py-2 text-right text-erl-text-secondary font-semibold">Revenue</th>
                        <th className="px-3 py-2 text-right text-erl-text-secondary font-semibold">Avg/Order</th>
                        <th className="px-3 py-2 text-right text-erl-text-secondary font-semibold">Hours</th>
                        <th className="px-3 py-2 text-right text-erl-text-secondary font-semibold">Revenue/Hr</th>
                      </tr>
                    </thead>
                    <tbody>
                      {staffStats.map((s) => (
                        <tr key={s.staff_id} className="border-t border-erl-border-subtle">
                          <td className="px-3 py-2 text-erl-text-primary font-medium">
                            <span className="inline-block w-6 h-6 rounded-full text-[12px] font-bold text-white text-center leading-6 mr-2 align-middle" style={{ background: s.color || '#888' }}>
                              {s.initials || '?'}
                            </span>
                            {s.name}
                          </td>
                          <td className="px-3 py-2 text-right text-erl-text-secondary">{s.orders}</td>
                          <td className="px-3 py-2 text-right text-erl-accent font-semibold">{formatCurrency(s.revenue)}</td>
                          <td className="px-3 py-2 text-right text-erl-text-primary">
                            {s.orders > 0 ? formatCurrency(s.revenue / s.orders) : "-"}
                          </td>
                          <td className="px-3 py-2 text-right text-erl-text-secondary">
                            {s.hoursWorked > 0 ? `${s.hoursWorked.toFixed(1)}h` : "-"}
                          </td>
                          <td className="px-3 py-2 text-right text-erl-success font-semibold">
                            {s.hoursWorked > 0 ? formatCurrency(s.revenue / s.hoursWorked) : "-"}
                          </td>
                        </tr>
                      ))}
                      {staffStats.length === 0 && (
                        <tr>
                          <td colSpan={6} className="p-6 text-center text-erl-text-secondary">
                            No staff data for this period
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Print Modal */}
      <PrintModal
        show={showPrintModal}
        onClose={() => setShowPrintModal(false)}
        printType={printType}
        setPrintType={setPrintType}
        salesData={salesData}
        salesSummary={salesSummary}
        inventoryItems={inventoryItems}
        staffStats={staffStats}
        startDate={startDate}
        endDate={endDate}
      />
    </div>
  );
};

const PrintModal: React.FC<{
  show: boolean;
  onClose: () => void;
  printType: "summary" | "items" | "staff" | "stock";
  setPrintType: (t: "summary" | "items" | "staff" | "stock") => void;
  salesData: DailySalesReport[];
  salesSummary: SalesReportSummary;
  inventoryItems: any[];
  staffStats: StaffReport[];
  startDate: string;
  endDate: string;
}> = ({ show, onClose, printType, setPrintType, salesData, salesSummary, inventoryItems, staffStats, startDate, endDate }) => {
  if (!show) return null;

  const handlePrint = () => {
    const printContent = document.getElementById('print-area');
    if (!printContent) return;

    const printWindow = window.open('', '_blank');
    if (!printWindow) return;

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>${(() => { try { const s = localStorage.getItem('erlbrew_company_settings'); return s ? JSON.parse(s).company_name || 'Erlbrew Café POS' : 'Erlbrew Café POS'; } catch { return 'Erlbrew Café POS'; } })()}</title>
          <style>
            * { margin: 0; padding: 0; box-sizing: border-box; }
            body { font-family: 'Segoe UI', Arial, sans-serif; padding: 20px; color: #333; }
            .header { text-align: center; margin-bottom: 20px; border-bottom: 2px solid #C9873A; padding-bottom: 15px; }
            .header h1 { font-size: 24px; color: #1a0e06; margin-bottom: 5px; }
            .header h2 { font-size: 18px; color: #C9873A; font-weight: normal; }
            .header .date-range { font-size: 12px; color: #666; margin-top: 8px; }
            table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }
            th, td { border: 1px solid #ddd; padding: 10px; text-align: left; }
            th { background: #f5f0eb; font-weight: 600; font-size: 12px; text-transform: uppercase; }
            td { font-size: 13px; }
            .summary-cards { display: grid; grid-template-columns: repeat(3, 1fr); gap: 15px; margin-bottom: 20px; }
            .summary-card { background: #f9f5f2; border: 1px solid #e0d5c8; border-radius: 8px; padding: 15px; text-align: center; }
            .summary-card .label { font-size: 10px; text-transform: uppercase; letter-spacing: 1; color: #888; margin-bottom: 5px; }
            .summary-card .value { font-size: 20px; font-weight: 700; color: #C9873A; }
            .footer { margin-top: 30px; text-align: center; font-size: 10px; color: #999; }
            @media print { body { padding: 0; } }
          </style>
        </head>
        <body>
          ${printContent.innerHTML}
        </body>
      </html>
    `);
    printWindow.document.close();
    printWindow.print();
  };

  const lowStockItems = inventoryItems.filter((i: any) => i.stock <= (i.low_stock_threshold || 10));
  const outOfStockItems = inventoryItems.filter((i: any) => i.stock <= 0);

  return (
    <>
      <div className="fixed inset-0 bg-black/65 z-[998]" onClick={onClose} />
      <div className="fixed inset-0 flex items-center justify-center z-[999] p-4">
        <div className="bg-erl-elevated border-[1.5px] border-erl-border-medium rounded-2xl p-6 w-full max-w-[380px] max-h-[90dvh] max-h-[90vh] overflow-y-auto">
          <div className="text-sm font-bold text-erl-text-primary mb-4 font-display">
            Print Report
          </div>

          <div className="flex flex-col gap-2.5 mb-4">
            {([
              ["summary", "Sales Summary", "Revenue, orders, profit overview"],
              ["items", "Item Sales", "Best selling items breakdown"],
              ["staff", "Staff Report", "Staff performance summary"],
              ["stock", "Current Stock", "All inventory items with stock levels"],
            ] as const).map(([value, label, desc]) => (
              <button key={value} onClick={() => setPrintType(value)} className={`
                px-4 py-3 rounded-[10px] cursor-pointer text-left
                ${printType === value ? "border-2 border-erl-accent bg-erl-accent/15" : "border-2 border-erl-border-default bg-transparent"}
              `}>
                <div className="text-xs font-bold text-erl-text-primary mb-0.5">{label}</div>
                <div className="text-[12px] text-erl-text-secondary">{desc}</div>
              </button>
            ))}
          </div>

          <div className="flex gap-2.5">
            <button onClick={onClose} className="flex-1 py-2.5 rounded-lg border border-erl-border-default bg-transparent text-erl-text-primary text-[12px] font-bold cursor-pointer">
              Cancel
            </button>
            <button onClick={handlePrint} className="flex-1 py-2.5 rounded-lg border-none bg-erl-accent text-erl-sidebar text-[12px] font-bold cursor-pointer">
              Print
            </button>
          </div>
        </div>
      </div>

      {/* Hidden Print Content */}
      <div id="print-area" className="hidden">
        <div className="header">
          <h1>{(() => { try { const s = localStorage.getItem('erlbrew_company_settings'); return s ? JSON.parse(s).company_name || 'Erlbrew Café POS' : 'Erlbrew Café POS'; } catch { return 'Erlbrew Café POS'; } })()}</h1>
          <h2>{printType === "summary" ? "Sales Summary Report" : printType === "items" ? "Item Sales Report" : printType === "staff" ? "Staff Performance Report" : "Current Stock Report"}</h2>
          <div className="date-range">Period: {startDate} to {endDate} | Generated: {new Date().toLocaleString()}</div>
        </div>

        {printType === "summary" && (
          <>
            <div className="summary-cards">
              <div className="summary-card">
                <div className="label">Total Revenue</div>
                <div className="value">{formatCurrency(salesSummary.totalRevenue)}</div>
              </div>
              <div className="summary-card">
                <div className="label">Total Orders</div>
                <div className="value">{salesSummary.totalOrders}</div>
              </div>
              <div className="summary-card">
                <div className="label">Avg Order Value</div>
                <div className="value">{formatCurrency(salesSummary.avgOrder)}</div>
              </div>
              <div className="summary-card">
                <div className="label">Gross Profit</div>
                <div className="value">{formatCurrency(salesSummary.grossProfit)}</div>
              </div>
              <div className="summary-card">
                <div className="label">COGS</div>
                <div className="value">{formatCurrency(salesSummary.totalCOGS)}</div>
              </div>
              <div className="summary-card">
                <div className="label">Margin</div>
                <div className="value">{salesSummary.totalRevenue > 0 ? ((salesSummary.grossProfit / salesSummary.totalRevenue) * 100).toFixed(1) : 0}%</div>
              </div>
            </div>
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th style={{ textAlign: "right" }}>Orders</th>
                  <th style={{ textAlign: "right" }}>Revenue</th>
                  <th style={{ textAlign: "right" }}>COGS</th>
                  <th style={{ textAlign: "right" }}>Profit</th>
                </tr>
              </thead>
              <tbody>
                {salesData.map(d => (
                  <tr key={d.date}>
                    <td>{d.date}</td>
                    <td style={{ textAlign: "right" }}>{d.orders}</td>
                    <td style={{ textAlign: "right" }}>{formatCurrency(d.revenue)}</td>
                    <td style={{ textAlign: "right" }}>{formatCurrency(d.cogs)}</td>
                    <td style={{ textAlign: "right" }}>{formatCurrency(d.profit)}</td>
                  </tr>
                ))}
                {salesData.length === 0 && (
                  <tr><td colSpan={5} style={{ textAlign: "center", color: "#999" }}>No sales data</td></tr>
                )}
              </tbody>
            </table>
          </>
        )}

        {printType === "items" && (
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Date</th>
                <th style={{ textAlign: "right" }}>Orders</th>
                <th style={{ textAlign: "right" }}>Revenue</th>
                <th style={{ textAlign: "right" }}>Profit</th>
              </tr>
            </thead>
            <tbody>
              {[...salesData].sort((a, b) => b.revenue - a.revenue).map((d, idx) => (
                <tr key={d.date}>
                  <td>{idx + 1}</td>
                  <td>{d.date}</td>
                  <td style={{ textAlign: "right" }}>{d.orders}</td>
                  <td style={{ textAlign: "right" }}>{formatCurrency(d.revenue)}</td>
                  <td style={{ textAlign: "right" }}>{formatCurrency(d.profit)}</td>
                </tr>
              ))}
              {salesData.length === 0 && (
                <tr><td colSpan={5} style={{ textAlign: "center", color: "#999" }}>No item sales data</td></tr>
              )}
            </tbody>
          </table>
        )}

        {printType === "staff" && (
          <>
            <div className="summary-cards">
              <div className="summary-card">
                <div className="label">Total Staff</div>
                <div className="value">{staffStats.length}</div>
              </div>
              <div className="summary-card">
                <div className="label">Total Orders</div>
                <div className="value">{staffStats.reduce((s, x) => s + x.orders, 0)}</div>
              </div>
              <div className="summary-card">
                <div className="label">Total Revenue</div>
                <div className="value">{formatCurrency(staffStats.reduce((s, x) => s + x.revenue, 0))}</div>
              </div>
            </div>
            <table>
              <thead>
                <tr>
                  <th>Staff</th>
                  <th style={{ textAlign: "right" }}>Orders</th>
                  <th style={{ textAlign: "right" }}>Revenue</th>
                  <th style={{ textAlign: "right" }}>Avg/Order</th>
                  <th style={{ textAlign: "right" }}>Hours</th>
                  <th style={{ textAlign: "right" }}>Revenue/Hr</th>
                </tr>
              </thead>
              <tbody>
                {staffStats.map(s => (
                  <tr key={s.staff_id}>
                    <td>{s.name}</td>
                    <td style={{ textAlign: "right" }}>{s.orders}</td>
                    <td style={{ textAlign: "right" }}>{formatCurrency(s.revenue)}</td>
                    <td style={{ textAlign: "right" }}>{s.orders > 0 ? formatCurrency(s.revenue / s.orders) : "-"}</td>
                    <td style={{ textAlign: "right" }}>{s.hoursWorked > 0 ? `${s.hoursWorked.toFixed(1)}h` : "-"}</td>
                    <td style={{ textAlign: "right" }}>{s.hoursWorked > 0 ? formatCurrency(s.revenue / s.hoursWorked) : "-"}</td>
                  </tr>
                ))}
                {staffStats.length === 0 && (
                  <tr><td colSpan={6} style={{ textAlign: "center", color: "#999" }}>No staff data</td></tr>
                )}
              </tbody>
            </table>
          </>
        )}

        {printType === "stock" && (
          <>
            <div style={{ marginBottom: 15, padding: 10, background: "#f9f5f2", borderRadius: 8 }}>
              <strong>Stock Summary:</strong> Total: {inventoryItems.length} | Low Stock: {lowStockItems.length} | Out of Stock: {outOfStockItems.length}
            </div>
            <table>
              <thead>
                <tr>
                  <th>Item</th>
                  <th>Category</th>
                  <th style={{ textAlign: "right" }}>Stock</th>
                  <th style={{ textAlign: "right" }}>Alert At</th>
                  <th style={{ textAlign: "right" }}>Purchase Cost</th>
                </tr>
              </thead>
              <tbody>
                {inventoryItems.map(item => (
                  <tr key={item.id}>
                    <td>{item.name}</td>
                    <td>{item.category}</td>
                    <td style={{ textAlign: "right", color: item.stock <= 0 ? "#c00" : item.stock <= (item.low_stock_threshold || 10) ? "#e67e22" : "#27ae60" }}>
                      {item.stock} {item.unit}
                    </td>
                    <td style={{ textAlign: "right" }}>{item.low_stock_threshold || 10} {item.unit}</td>
                    <td style={{ textAlign: "right" }}>{item.purchase_cost != null ? formatCurrency(item.purchase_cost) : "-"}</td>
                  </tr>
                ))}
                {inventoryItems.length === 0 && (
                  <tr><td colSpan={5} style={{ textAlign: "center", color: "#999" }}>No inventory items</td></tr>
                )}
              </tbody>
            </table>
          </>
        )}

        <div className="footer">
          {(() => { try { const s = localStorage.getItem('erlbrew_company_settings'); return s ? JSON.parse(s).company_name || 'Erlbrew Café POS' : 'Erlbrew Café POS'; } catch { return 'Erlbrew Café POS'; } })()} | Generated by Admin
        </div>
      </div>
    </>
  );
};
