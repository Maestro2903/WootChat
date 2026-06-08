"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Bell,
  CheckCircle2,
  AlertCircle,
  MessageSquare,
  Users,
  Check,
  Trash2,
  Search,
  Info,
  CheckSquare,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/Table";

// ─── Types ────────────────────────────────────────────────────────────────────

interface NotificationItem {
  id: string;
  title: string;
  description: string;
  timestamp: Date;
  timeLabel: string;
  category: "system" | "sequence" | "inbox";
  read: boolean;
  priority: "high" | "medium" | "low";
}

// ─── Seed data ────────────────────────────────────────────────────────────────

const INITIAL_NOTIFICATIONS: NotificationItem[] = [
  {
    id: "notif-1",
    title: "Evolution API Offline",
    description:
      "API connection to instance 'WootChat-Main' was interrupted. Outbox queue is paused.",
    timestamp: new Date(),
    timeLabel: "10 minutes ago",
    category: "system",
    read: false,
    priority: "high",
  },
  {
    id: "notif-2",
    title: "New Customer Reply",
    description:
      "Priya Raman replied: 'Thanks, this is relevant for Studio Oak. Can you share details tomorrow?'",
    timestamp: new Date(),
    timeLabel: "1 hour ago",
    category: "inbox",
    read: false,
    priority: "medium",
  },
  {
    id: "notif-3",
    title: "Sequence Finished",
    description:
      "Sequence 'Initial Outreach Template' completed successfully. 45 messages delivered, 0 failures.",
    timestamp: new Date(),
    timeLabel: "3 hours ago",
    category: "sequence",
    read: false,
    priority: "medium",
  },
  {
    id: "notif-4",
    title: "Leads Upload Completed",
    description:
      "Successfully imported 124 leads from 'interior_designers_chennai.csv'. All variables validated.",
    timestamp: new Date(Date.now() - 24 * 60 * 60 * 1000),
    timeLabel: "Yesterday at 4:32 PM",
    category: "sequence",
    read: true,
    priority: "low",
  },
  {
    id: "notif-5",
    title: "Opt-out Triggered",
    description:
      "Lead '+1 (415) 555-0199' replied 'STOP' and was automatically unsubscribed from active sequences.",
    timestamp: new Date(Date.now() - 24 * 60 * 60 * 1000),
    timeLabel: "Yesterday at 11:15 AM",
    category: "sequence",
    read: true,
    priority: "medium",
  },
  {
    id: "notif-6",
    title: "System Health Restored",
    description:
      "Health checks confirm Redis and Database connections are stable. Operations at 100% capacity.",
    timestamp: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000),
    timeLabel: "June 5, 2026",
    category: "system",
    read: true,
    priority: "low",
  },
];

// ─── Category icon helper ─────────────────────────────────────────────────────

function categoryMeta(item: NotificationItem) {
  if (item.category === "system") {
    return {
      Icon: AlertCircle,
      badge:
        item.priority === "high"
          ? "bg-red-50 text-red-500 border border-red-100"
          : "bg-amber-50 text-amber-500 border border-amber-100",
      dot: item.priority === "high" ? "bg-red-500" : "bg-amber-500",
    };
  }
  if (item.category === "inbox") {
    return {
      Icon: MessageSquare,
      badge: "bg-blue-50 text-blue-500 border border-blue-100",
      dot: "bg-[var(--primary)]",
    };
  }
  return {
    Icon: item.title.toLowerCase().includes("upload") ? Users : CheckCircle2,
    badge: "bg-emerald-50 text-emerald-600 border border-emerald-100",
    dot: "bg-emerald-500",
  };
}

// ─── Category label badge ─────────────────────────────────────────────────────

function CategoryBadge({ category }: { category: NotificationItem["category"] }) {
  const styles: Record<string, string> = {
    system:   "bg-amber-50  text-amber-700  border border-amber-200",
    sequence: "bg-emerald-50 text-emerald-700 border border-emerald-200",
    inbox:    "bg-blue-50   text-blue-700   border border-blue-200",
  };
  const labels: Record<string, string> = {
    system: "System",
    sequence: "Sequence",
    inbox: "Inbox",
  };
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-[3px] text-[11px] font-semibold capitalize ${styles[category]}`}
    >
      {labels[category]}
    </span>
  );
}

// ─── Priority badge ───────────────────────────────────────────────────────────

function PriorityBadge({ priority }: { priority: NotificationItem["priority"] }) {
  const styles: Record<string, string> = {
    high:   "bg-red-50   text-red-600   border border-red-200",
    medium: "bg-gray-100 text-gray-600  border border-gray-200",
    low:    "bg-gray-50  text-gray-400  border border-gray-100",
  };
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-[3px] text-[11px] font-semibold capitalize ${styles[priority]}`}
    >
      {priority}
    </span>
  );
}

// ─── Tab filter constants ─────────────────────────────────────────────────────

const CATEGORY_TABS = ["all", "system", "sequence", "inbox"] as const;
type CategoryTab = typeof CATEGORY_TABS[number];

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function NotificationsPage() {
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [activeTab, setActiveTab] = useState<CategoryTab>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setNotifications(INITIAL_NOTIFICATIONS);
    setMounted(true);
  }, []);

  // ─── Handlers ─────────────────────────────────────────────────────────────

  const handleMarkAsRead = (id: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
  };

  const handleToggleRead = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: !n.read } : n)));
  };

  const handleDelete = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setNotifications((prev) => prev.filter((n) => n.id !== id));
  };

  const handleMarkAllRead = () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  };

  const handleClearAll = () => setNotifications([]);

  // ─── Derived data ──────────────────────────────────────────────────────────

  const getUnreadCount = (cat: CategoryTab) =>
    notifications.filter((n) => !n.read && (cat === "all" || n.category === cat)).length;

  const allUnread = getUnreadCount("all");

  const filteredNotifs = notifications.filter((n) => {
    const matchTab = activeTab === "all" || n.category === activeTab;
    const matchSearch =
      n.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      n.description.toLowerCase().includes(searchQuery.toLowerCase());
    return matchTab && matchSearch;
  });

  // ─── Skeleton ─────────────────────────────────────────────────────────────

  if (!mounted) {
    return (
      <div className="px-8 py-7">
        {/* Header skeleton */}
        <div className="flex items-center justify-between mb-6">
          <div className="h-7 w-40 bg-[#F3F4F6] rounded animate-pulse" />
          <div className="flex gap-2">
            <div className="h-8 w-28 bg-[#F3F4F6] rounded animate-pulse" />
            <div className="h-8 w-20 bg-[#F3F4F6] rounded animate-pulse" />
          </div>
        </div>
        {/* Toolbar skeleton */}
        <div className="flex items-center gap-3 mb-4">
          <div className="h-8 w-56 bg-[#F3F4F6] rounded animate-pulse" />
          <div className="h-8 w-52 bg-[#F3F4F6] rounded animate-pulse" />
        </div>
        {/* Table skeleton */}
        <div className="border border-[#E5E7EB] rounded-[6px] overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow className="bg-[#FAFAFA] border-b border-[#E5E7EB] hover:bg-[#FAFAFA]">
                {["Notification", "Category", "Priority", "Time", ""].map((h, i) => (
                  <TableHead
                    key={i}
                    className="text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF] py-2.5 pl-4"
                  >
                    {h}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {[...Array(4)].map((_, i) => (
                <TableRow key={i} className="border-b border-[#F3F4F6]">
                  {[...Array(5)].map((_, j) => (
                    <TableCell key={j} className="py-4 pl-4">
                      <div className="h-3 bg-[#F3F4F6] rounded animate-pulse w-24" />
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>
    );
  }

  // ─── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="px-8 py-7">

      {/* ── Page Header ── */}
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-[20px] font-bold text-[var(--foreground)]">Notifications</h1>
        <div className="flex items-center gap-2">
          {allUnread > 0 && (
            <Button
              variant="outline"
              onClick={handleMarkAllRead}
              id="notif-mark-all-read"
              className="h-9 text-[13px]"
            >
              <CheckSquare size={13} className="mr-1.5" />
              Mark all read
            </Button>
          )}
          {notifications.length > 0 && (
            <Button
              variant="ghost"
              onClick={handleClearAll}
              id="notif-clear-all"
              className="h-9 text-[13px] text-[#6B7280] hover:text-red-600 hover:bg-red-50"
            >
              <Trash2 size={13} className="mr-1.5" />
              Clear all
            </Button>
          )}
        </div>
      </div>

      {/* ── Empty state: no notifications at all ── */}
      {notifications.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 gap-5">
          <svg
            width="80"
            height="66"
            viewBox="0 0 80 66"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
          >
            <rect x="4" y="16" width="72" height="46" rx="4" fill="#EFF6FF" stroke="#BFDBFE" strokeWidth="2" />
            <path d="M4 20L40 44L76 20" stroke="#BFDBFE" strokeWidth="2" strokeLinejoin="round" />
            <path d="M4 62L32 40" stroke="#BFDBFE" strokeWidth="1.5" />
            <path d="M76 62L48 40" stroke="#BFDBFE" strokeWidth="1.5" />
            <circle cx="62" cy="10" r="8" fill="#DBEAFE" stroke="#93C5FD" strokeWidth="1.5" />
            <path d="M58.5 10L61 12.5L65.5 7" stroke="#60A5FA" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <div className="text-center space-y-1.5">
            <h2 className="text-[15px] font-semibold text-[var(--foreground)]">You&apos;re all caught up!</h2>
            <p className="text-[12.5px] text-[#6B7280] max-w-xs leading-relaxed">
              There are no notifications right now. We&apos;ll alert you here when replies arrive or events complete.
            </p>
          </div>
          <Button asChild className="h-9 text-[13px]" id="notif-back-dashboard">
            <Link href="/">Back to Dashboard</Link>
          </Button>
        </div>
      ) : (
        <>
          {/* ── Toolbar ── */}
          <div className="flex items-center gap-3 mb-4">
            {/* Count */}
            <span className="text-[13px] font-medium text-[#6B7280]">
              {filteredNotifs.length} notification{filteredNotifs.length !== 1 ? "s" : ""}
            </span>

            {/* Search */}
            <div className="relative">
              <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#9CA3AF]" />
              <Input
                id="notif-search"
                placeholder="Search notifications"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-8 h-8 text-[12.5px] w-52 border-[#E5E7EB]"
                aria-label="Search notifications"
              />
            </div>

            {/* Category filter tabs */}
            <div
              className="flex items-center gap-0.5 border border-[#E5E7EB] rounded-[5px] p-0.5 bg-white"
              role="tablist"
              aria-label="Filter by category"
            >
              {CATEGORY_TABS.map((tab) => {
                const count = getUnreadCount(tab);
                return (
                  <button
                    key={tab}
                    role="tab"
                    aria-selected={activeTab === tab}
                    onClick={() => setActiveTab(tab)}
                    className={`px-2.5 py-1 text-[11.5px] font-medium rounded-[3px] capitalize transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] ${
                      activeTab === tab
                        ? "bg-[#F3F4F6] text-[var(--foreground)]"
                        : "text-[#6B7280] hover:text-[var(--foreground)] hover:bg-[#F9FAFB]"
                    }`}
                  >
                    {tab === "all" ? "All" : tab.charAt(0).toUpperCase() + tab.slice(1)}
                    {count > 0 && (
                      <span className="ml-1 inline-flex items-center justify-center w-3.5 h-3.5 rounded-full bg-[var(--primary)] text-white text-[9px] font-bold">
                        {count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* ── Table ── */}
          <div className="border border-[#E5E7EB] rounded-[6px] overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow className="bg-[#FAFAFA] border-b border-[#E5E7EB] hover:bg-[#FAFAFA]">
                  <TableHead className="text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF] py-2.5 pl-4">
                    Notification
                  </TableHead>
                  <TableHead className="text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF] py-2.5">
                    Category
                  </TableHead>
                  <TableHead className="text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF] py-2.5">
                    Priority
                  </TableHead>
                  <TableHead className="text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF] py-2.5">
                    Time
                  </TableHead>
                  <TableHead className="w-16" />
                </TableRow>
              </TableHeader>

              {filteredNotifs.length === 0 ? (
                <TableBody>
                  <TableRow>
                    <TableCell colSpan={5} className="py-14 text-center">
                      <div className="flex flex-col items-center gap-2">
                        <Search size={20} className="text-[#D1D5DB]" />
                        <p className="text-[13px] text-[#6B7280]">No notifications match your search</p>
                        <button
                          onClick={() => { setActiveTab("all"); setSearchQuery(""); }}
                          className="text-[12px] text-[var(--primary)] hover:underline font-medium mt-0.5"
                        >
                          Clear filters
                        </button>
                      </div>
                    </TableCell>
                  </TableRow>
                </TableBody>
              ) : (
                <TableBody>
                  {filteredNotifs.map((item) => {
                    const { Icon, badge, dot } = categoryMeta(item);
                    return (
                      <TableRow
                        key={item.id}
                        className={`group/row border-b border-[#F3F4F6] cursor-pointer transition-colors ${
                          item.read
                            ? "hover:bg-[#FAFAFA] opacity-70 hover:opacity-100"
                            : "hover:bg-[#FAFAFA] bg-white"
                        }`}
                        onClick={() => handleMarkAsRead(item.id)}
                      >
                        {/* Notification title + description */}
                        <TableCell className="py-3 pl-4">
                          <div className="flex items-start gap-3 min-w-0">
                            {/* Unread dot */}
                            <span
                              className={`mt-1.5 w-1.5 h-1.5 rounded-full shrink-0 ${
                                item.read ? "bg-transparent" : dot
                              }`}
                            />
                            {/* Category icon */}
                            <div
                              className={`w-7 h-7 rounded-[5px] flex items-center justify-center shrink-0 ${badge}`}
                            >
                              <Icon size={13} />
                            </div>
                            {/* Text */}
                            <div className="min-w-0">
                              <p
                                className={`text-[13px] truncate ${
                                  item.read
                                    ? "font-medium text-[#374151]"
                                    : "font-semibold text-[var(--foreground)]"
                                }`}
                              >
                                {item.title}
                              </p>
                              <p className="text-[11.5px] text-[#9CA3AF] mt-0.5 leading-relaxed max-w-[520px] line-clamp-2">
                                {item.description}
                              </p>
                            </div>
                          </div>
                        </TableCell>

                        {/* Category */}
                        <TableCell className="py-3">
                          <CategoryBadge category={item.category} />
                        </TableCell>

                        {/* Priority */}
                        <TableCell className="py-3">
                          <PriorityBadge priority={item.priority} />
                        </TableCell>

                        {/* Time */}
                        <TableCell className="py-3">
                          <span className="text-[12.5px] text-[#6B7280]">{item.timeLabel}</span>
                        </TableCell>

                        {/* Actions */}
                        <TableCell className="py-3 pr-3">
                          <div
                            className="flex items-center justify-end gap-1 opacity-0 group-hover/row:opacity-100 transition-opacity"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-[#9CA3AF] hover:text-emerald-600 hover:bg-emerald-50"
                              onClick={(e) => handleToggleRead(item.id, e)}
                              aria-label={item.read ? "Mark as unread" : "Mark as read"}
                              title={item.read ? "Mark as unread" : "Mark as read"}
                            >
                              <Check size={13} />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-[#9CA3AF] hover:text-red-500 hover:bg-red-50"
                              onClick={(e) => handleDelete(item.id, e)}
                              aria-label="Delete notification"
                              title="Delete notification"
                            >
                              <Trash2 size={13} />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              )}
            </Table>
          </div>

          {filteredNotifs.length > 0 && (
            <p className="text-[11.5px] text-[#9CA3AF] mt-3">
              Showing {filteredNotifs.length} of {notifications.length} notifications
            </p>
          )}
        </>
      )}
    </div>
  );
}
