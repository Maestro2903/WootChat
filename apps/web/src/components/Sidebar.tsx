"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  LayoutDashboard,
  Megaphone,
  Users,
  Clock,
  FileText,
  Settings,
  MessageCircle,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Loader2,
  PanelLeftClose,
  PanelLeftOpen,
  LogOut,
  Network,
  Server,
} from "lucide-react";
import { getHealth } from "@/lib/api";
import { useUser, useClerk } from "@clerk/nextjs";
import { invalidateClerkToken } from "@/utils/clerk/token";
import { useRouter } from "next/navigation";

const navItems = [
  {
    label: "Dashboard",
    href: "/",
    icon: LayoutDashboard,
  },
  {
    label: "Campaigns",
    href: "/campaigns",
    icon: Megaphone,
  },
  {
    label: "Chats",
    href: "/chats",
    icon: MessageCircle,
  },
  {
    label: "Leads",
    href: "/leads",
    icon: Users,
  },
  {
    label: "Queue",
    href: "/queue",
    icon: Clock,
  },
  {
    label: "Instances",
    href: "/instances",
    icon: Server,
  },
  {
    label: "Templates",
    href: "/templates",
    icon: FileText,
  },
  {
    label: "Settings",
    href: "/settings",
    icon: Settings,
  },
];

export default function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, isLoaded } = useUser();
  const { signOut } = useClerk();
  const [isCollapsed, setIsCollapsed] = useState(true);
  const [health, setHealth] = useState<{
    status: 'healthy' | 'degraded' | 'disconnected' | 'unknown';
    loading: boolean;
  }>({
    status: 'unknown',
    loading: true,
  });

  useEffect(() => {
    const checkHealth = async () => {
      try {
        const res = await getHealth();
        setHealth({
          status: res.data?.status ?? 'disconnected',
          loading: false,
        });
      } catch {
        setHealth({
          status: 'disconnected',
          loading: false,
        });
      }
    };
    checkHealth();
    const interval = setInterval(checkHealth, 60000);
    return () => clearInterval(interval);
  }, []);

  const userEmail = user?.primaryEmailAddress?.emailAddress ?? user?.emailAddresses?.[0]?.emailAddress ?? '';
  const userAvatar = user?.imageUrl ?? null;
  const userInitial = userEmail.charAt(0).toUpperCase() || (user?.firstName?.charAt(0) ?? '?');

  return (
    <aside
      className={`${
        isCollapsed ? "w-[72px]" : "w-64"
      } h-full bg-white rounded-xl border border-transparent shadow-[0_0_0_1px_rgba(0,0,0,0.04),0_2px_8px_rgba(0,0,0,0.02)] flex flex-col overflow-hidden shrink-0 transition-all duration-300 ease-in-out relative group`}
      aria-label="Main navigation"
    >
      {/* Logo */}
      <div className={`px-5 py-5 flex items-center ${isCollapsed ? "justify-center px-0" : "justify-between"}`}>
        <div className="flex items-center gap-3">
          <div
            className="w-8 h-8 flex items-center justify-center flex-shrink-0 cursor-pointer"
            aria-hidden="true"
            onClick={() => setIsCollapsed(!isCollapsed)}
          >
            <img src="/logo.svg" alt="WootChat Logo" className="w-full h-full object-contain" />
          </div>
          {!isCollapsed && (
            <div className="flex-1 min-w-0 transition-opacity duration-300 ml-3">
              <div className="flex items-center gap-2">
                <p className="text-sm font-semibold text-[#191919] leading-tight whitespace-nowrap">WootChat</p>
                <span className="bg-[#f05a3b]/10 text-[#f05a3b] text-[10px] font-bold px-1.5 py-0.5 rounded-sm uppercase tracking-wider">Internal</span>
              </div>
              <p className="text-[10px] text-[#6b6b6b] font-medium whitespace-nowrap">WhatsApp CRM</p>
            </div>
          )}
        </div>
      </div>

      {/* Navigation */}
      <nav className={`flex-1 py-4 space-y-1 ${isCollapsed ? "px-2" : "px-3"}`} aria-label="Sidebar navigation">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive =
            item.href === "/"
              ? pathname === "/"
              : pathname.startsWith(item.href);

          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex items-center rounded-xl transition-all duration-200 ${
                isCollapsed ? "justify-center p-3" : "gap-3 px-3 py-2.5 mx-1"
              } ${
                isActive
                  ? "bg-[#faf9f7] text-[#191919] font-semibold shadow-sm border border-[#e5e3df]/50"
                  : "text-[#6b6b6b] hover:text-[#191919] hover:bg-[#faf9f7] font-medium border border-transparent"
              }`}
              title={isCollapsed ? item.label : undefined}
              aria-current={isActive ? "page" : undefined}
            >
              <Icon
                size={18}
                strokeWidth={isActive ? 2.5 : 2}
                className="flex-shrink-0"
              />
              {!isCollapsed && (
                <span className="text-[13px] whitespace-nowrap transition-opacity duration-300">{item.label}</span>
              )}
            </Link>
          );
        })}
      </nav>

      {/* Bottom Status & Toggle */}
      <div className={`py-4 flex flex-col gap-2 ${isCollapsed ? "px-2" : "px-3"}`}>
        {/* Health indicator */}
        <div className={`flex items-center rounded-xl transition-all duration-200 text-[#6b6b6b] ${isCollapsed ? "justify-center p-3" : "gap-3 px-3 py-2.5"}`}>
          {health.loading ? (
            <Loader2 size={16} className="animate-spin flex-shrink-0 text-[#6b6b6b]" />
          ) : health.status === "healthy" ? (
            <CheckCircle2 size={16} className="flex-shrink-0 text-emerald-500" />
          ) : health.status === "degraded" ? (
            <AlertCircle size={16} className="flex-shrink-0 text-amber-500 animate-pulse" />
          ) : (
            <XCircle size={16} className="flex-shrink-0 text-red-400" />
          )}
          {!isCollapsed && (
            <span className="text-[13px] font-medium whitespace-nowrap">
              {health.loading
                ? "Checking..."
                : health.status === "healthy"
                ? "Evolution connected"
                : health.status === "degraded"
                ? "WhatsApp disconnected"
                : "Evolution offline"}
            </span>
          )}
        </div>

        {/* Toggle Button */}
        <button
          onClick={() => setIsCollapsed(!isCollapsed)}
          className={`flex items-center rounded-xl w-full transition-all duration-200 text-[#6b6b6b] hover:text-[#191919] hover:bg-[#faf9f7] ${isCollapsed ? "justify-center p-3" : "gap-3 px-3 py-2.5"}`}
          title={isCollapsed ? "Expand Sidebar" : "Collapse Sidebar"}
        >
          {isCollapsed ? <PanelLeftOpen size={18} className="flex-shrink-0" /> : <PanelLeftClose size={18} className="flex-shrink-0" />}
          {!isCollapsed && (
             <span className="text-[13px] font-medium whitespace-nowrap transition-opacity duration-300">Collapse</span>
          )}
        </button>

        {/* User Profile — shown when Clerk session is loaded */}
        {isLoaded && user && (
          <div className={`flex items-center rounded-xl transition-all duration-200 border border-[#e5e3df]/40 bg-[#faf9f7] ${isCollapsed ? "justify-center p-2" : "p-2 gap-3"}`}>
            <div className="w-8 h-8 rounded-full bg-[#f05a3b] text-white flex items-center justify-center font-bold text-xs flex-shrink-0 overflow-hidden">
              {userAvatar ? (
                <img src={userAvatar} alt="Avatar" className="w-full h-full object-cover" />
              ) : (
                userInitial
              )}
            </div>
            {!isCollapsed && (
              <div className="flex-1 min-w-0">
                <p className="text-[13px] font-medium text-[#191919] truncate leading-tight" title={userEmail}>{userEmail}</p>
                <button 
                  onClick={async () => {
                    invalidateClerkToken();
                    await signOut();
                    router.push('/login');
                  }}
                  className="text-[11px] text-[#6b6b6b] hover:text-red-500 font-medium mt-0.5 flex items-center gap-1 transition-colors"
                >
                  <LogOut size={10} />
                  Sign out
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
