import type { LucideIcon } from "lucide-react";
import {
  ArrowLeftRight,
  Banknote,
  Boxes,
  Calculator,
  ChefHat,
  Clock,
  FileBarChart,
  FileCheck,
  HardDriveDownload,
  History,
  LayoutDashboard,
  Mail,
  MapPin,
  MonitorSmartphone,
  Plug,
  Printer,
  ReceiptText,
  ScrollText,
  TriangleAlert,
  TrendingUp,
  UserCog,
  Users,
  Wallet,
} from "lucide-react";

/** Every admin route. Values are the existing `activeTab` keys — unchanged. */
export type AdminTab =
  | "dashboard"
  | "insights"
  | "menu"
  | "staff"
  | "inventory"
  | "cogs"
  | "reports"
  | "history"
  | "suppliers"
  | "settings-integrations"
  | "settings-email"
  | "settings-print"
  | "settings-display"
  | "settings-danger"
  | "backup"
  | "zreport"
  | "cashdrawer"
  | "time"
  | "payroll"
  | "audit"
  | "customers"
  | "locations"
  | "transfers";

export interface NavItem {
  label: string;
  value: AdminTab;
  icon: LucideIcon;
}

export interface NavSection {
  id: string;
  label: string;
  icon: LucideIcon;
  items: NavItem[];
}

/**
 * Sidebar grouped into collapsible sections.
 * Order mirrors the requested information architecture: Sales, Operations,
 * People, Cash — with System and Settings kept underneath.
 */
export const NAV_SECTIONS: NavSection[] = [
  {
    id: "sales",
    label: "Sales",
    icon: TrendingUp,
    items: [
      { label: "Dashboard", value: "dashboard", icon: LayoutDashboard },
      { label: "Insights", value: "insights", icon: TrendingUp },
      { label: "Reports", value: "reports", icon: FileBarChart },
      { label: "Order History", value: "history", icon: History },
      { label: "Customers", value: "customers", icon: Users },
    ],
  },
  {
    id: "operations",
    label: "Operations",
    icon: ChefHat,
    items: [
      { label: "Menu Items", value: "menu", icon: ChefHat },
      { label: "Inventory", value: "inventory", icon: Boxes },
      { label: "Transfers", value: "transfers", icon: ArrowLeftRight },
      { label: "COGS", value: "cogs", icon: Calculator },
      { label: "Supplier Invoices", value: "suppliers", icon: ReceiptText },
      { label: "Locations", value: "locations", icon: MapPin },
    ],
  },
  {
    id: "people",
    label: "People",
    icon: Users,
    items: [
      { label: "Staff", value: "staff", icon: UserCog },
      { label: "Time Keeping", value: "time", icon: Clock },
      { label: "Payroll", value: "payroll", icon: Banknote },
    ],
  },
  {
    id: "cash",
    label: "Cash",
    icon: Wallet,
    items: [
      { label: "Z-Report", value: "zreport", icon: FileCheck },
      { label: "Cash Drawer", value: "cashdrawer", icon: Wallet },
    ],
  },
  {
    id: "system",
    label: "System",
    icon: ScrollText,
    items: [
      { label: "Audit Log", value: "audit", icon: ScrollText },
      { label: "Backup", value: "backup", icon: HardDriveDownload },
    ],
  },
];

/** Settings stays its own collapsible group, pinned under the sections. */
export const SETTINGS_SECTION: NavSection = {
  id: "settings",
  label: "Settings",
  icon: Plug,
  items: [
    { label: "Integrations", value: "settings-integrations", icon: Plug },
    { label: "Email Marketing", value: "settings-email", icon: Mail },
    { label: "Print Settings", value: "settings-print", icon: Printer },
    { label: "Display Messages", value: "settings-display", icon: MonitorSmartphone },
    { label: "Danger Zone", value: "settings-danger", icon: TriangleAlert },
  ],
};

/** Flat lookup used for the active-tab label in the mobile header. */
export const ALL_NAV_ITEMS: NavItem[] = [
  ...NAV_SECTIONS.flatMap((section) => section.items),
  ...SETTINGS_SECTION.items,
];

export const navItemLabel = (tab: AdminTab): string =>
  ALL_NAV_ITEMS.find((item) => item.value === tab)?.label ?? "Admin";
