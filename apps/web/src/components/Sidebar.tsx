"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Loader2,
  CheckCircle2,
  XCircle,
  AlertCircle,
  LogOut,
  Home,
  Users,
  Send,
  MessageSquare,
  FileText,
  Settings,
  Bell,
  Activity,
  PieChart,
  ListOrdered,
  UserMinus,
} from "lucide-react";
import { getHealth } from "@/lib/api";
import { useUser, useClerk } from "@clerk/nextjs";
import { invalidateClerkToken } from "@/utils/clerk/token";
import { useRouter } from "next/navigation";

/* ─── Nav groups ─── */

const primaryNav = [
  { label: "Dashboard", href: "/",         icon: Home            },
  { label: "Leads",     href: "/leads",     icon: Users           },
  { label: "Sequences", href: "/campaigns", icon: Send            },
  { label: "Engagement",href: "/engagement", icon: Activity },
  { label: "Analytics", href: "/analytics", icon: PieChart },
  { label: "Queue",     href: "/sequence-queue", icon: ListOrdered },
  { label: "Inbox",     href: "/chats",     icon: MessageSquare   },
  { label: "Templates", href: "/templates", icon: FileText        },
  { label: "Opt-outs",  href: "/opt-outs", icon: UserMinus },
];

const toolNav = [
  { label: "Settings", href: "/settings", icon: Settings },
];

const pinnedNav = [
  { label: "Notifications", href: "/notifications", icon: Bell },
];

/* ─── NavItem ─── */

interface NavItemProps {
  label: string;
  href: string;
  icon: React.ElementType;
  isActive: boolean;
  compact?: boolean;
  collapsed?: boolean;
}

function NavItem({ label, href, icon: Icon, isActive, compact, collapsed }: NavItemProps) {
  return (
    <Link
      href={href}
      aria-current={isActive ? "page" : undefined}
      className="h-item"
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: collapsed ? "center" : "flex-start",
        gap: collapsed ? 0 : 7,
        height: compact ? 28 : 30,
        padding: collapsed ? "0" : "0 8px",
        borderRadius: 5,
        textDecoration: "none",
        background: isActive ? "#F3F4F6" : "transparent",
        color: isActive ? "#1F2937" : "#6B7280",
        transition: "background 80ms ease, padding 80ms ease, justify-content 80ms ease",
      }}
    >
      <span style={{ flexShrink: 0, color: isActive ? "#1F2937" : "#9CA3AF", display: "flex", alignItems: "center" }}>
        <Icon size={compact ? 13 : 14} />
      </span>
      {!collapsed && (
        <span
          style={{
            fontSize: compact ? 12 : 12.5,
            fontWeight: isActive ? 600 : 500,
            lineHeight: 1,
            whiteSpace: "nowrap",
            letterSpacing: "-0.006em",
          }}
        >
          {label}
        </span>
      )}
    </Link>
  );
}

interface DividerProps {
  collapsed?: boolean;
}

function Divider({ collapsed }: DividerProps) {
  return (
    <div
      style={{
        height: 1,
        background: "#EDEEEF",
        margin: collapsed ? "5px 6px" : "5px 10px",
        transition: "margin 0.2s",
      }}
    />
  );
}

/* ─── Main Sidebar ─── */

export default function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, isLoaded } = useUser();
  const { signOut } = useClerk();

  const [health, setHealth] = useState<{
    status: "healthy" | "degraded" | "disconnected" | "unknown";
    loading: boolean;
  }>({ status: "unknown", loading: true });

  const [isHovered, setIsHovered] = useState(false);

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout>;

    const check = async () => {
      try {
        const res = await getHealth();
        if (active) setHealth({ status: res.data?.status ?? "disconnected", loading: false });
      } catch {
        if (active) setHealth({ status: "disconnected", loading: false });
      }
    };

    // Delay the initial health check by 2 seconds to not block page loading
    timer = setTimeout(check, 2000);

    const interval = setInterval(check, 60000);

    return () => {
      active = false;
      clearTimeout(timer);
      clearInterval(interval);
    };
  }, []);

  const userEmail =
    user?.primaryEmailAddress?.emailAddress ??
    user?.emailAddresses?.[0]?.emailAddress ??
    "";
  const userName = user?.firstName
    ? `${user.firstName}${user.lastName ? ` ${user.lastName}` : ""}`
    : userEmail.split("@")[0] ?? "User";
  const userAvatar = user?.imageUrl ?? null;
  const userInitial =
    user?.firstName?.charAt(0).toUpperCase() ??
    userEmail.charAt(0).toUpperCase() ??
    "?";

  const active = (href: string) =>
    href === "/" ? pathname === "/" : pathname?.startsWith(href);

  // Check if we are on a page with its own sub-sidebar
  const hasOwnSidebar = pathname?.startsWith("/leads") || pathname?.startsWith("/campaigns");
  const isCollapsed = hasOwnSidebar && !isHovered;

  const healthLabel =
    health.status === "healthy"   ? "Evolution Active"  :
    health.status === "degraded"  ? "WhatsApp Degraded" :
    health.status === "disconnected" ? "API Offline"    : "Checking…";

  const healthSub =
    health.status === "healthy" ? "All systems operational" : "Needs attention";

  // State-aware styling for the System Status card
  const statusTheme =
    health.status === "healthy"
      ? {
          bg: "#ECFDF5",
          border: "#A7F3D0",
          text: "#065F46",
          subText: "#047857",
          dot: "#10B981",
          pulse: "rgba(16, 185, 129, 0.4)",
        }
      : health.status === "degraded"
      ? {
          bg: "#FFFBEB",
          border: "#FDE68A",
          text: "#92400E",
          subText: "#B45309",
          dot: "#F59E0B",
          pulse: "rgba(245, 158, 11, 0.4)",
        }
      : health.status === "disconnected"
      ? {
          bg: "#FFF5F5",
          border: "#FECACA",
          text: "#9B1C1C",
          subText: "#B91C1C",
          dot: "#EF4444",
          pulse: "rgba(239, 68, 68, 0.4)",
        }
      : {
          bg: "#F9FAFB",
          border: "#E9EAEC",
          text: "#374151",
          subText: "#6B7280",
          dot: "#D1D5DB",
          pulse: "rgba(209, 213, 219, 0.4)",
        };

  return (
    <>
      <style>{`
        .h-item:hover { background: #F9FAFB !important; }
        .h-item:hover span { color: #1F2937 !important; }
        .h-item:hover svg  { color: #4B5563 !important; }
        .h-btn:hover  { background: #E9EAEC !important; }
        .h-user:hover { background: #F9FAFB !important; }
        .h-signout { opacity: 0; transition: opacity 120ms ease; }
        .h-user:hover .h-signout { opacity: 1; }
        
        @keyframes status-pulse {
          0% {
            transform: scale(0.95);
            box-shadow: 0 0 0 0 var(--pulse-color, rgba(16, 185, 129, 0.4));
          }
          70% {
            transform: scale(1);
            box-shadow: 0 0 0 5px rgba(0, 0, 0, 0);
          }
          100% {
            transform: scale(0.95);
            box-shadow: 0 0 0 0 rgba(0, 0, 0, 0);
          }
        }
        .status-dot-pulse {
          animation: status-pulse 2s infinite;
        }
      `}</style>

      <div
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
        style={{
          width: hasOwnSidebar ? 56 : 160,
          minWidth: hasOwnSidebar ? 56 : 160,
          height: "100%",
          flexShrink: 0,
          position: "relative",
          transition: "width 0.2s cubic-bezier(0.4, 0, 0.2, 1), min-width 0.2s cubic-bezier(0.4, 0, 0.2, 1)",
        }}
      >
        <aside
          aria-label="Main navigation"
          style={{
            position: hasOwnSidebar ? "absolute" : "relative",
            left: 0,
            top: 0,
            bottom: 0,
            zIndex: 50,
            width: hasOwnSidebar ? (isHovered ? 160 : 56) : 160,
            minWidth: hasOwnSidebar ? (isHovered ? 160 : 56) : 160,
            height: "100%",
            background: "#FFFFFF",
            borderRight: "1px solid #E5E7EB",
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
            flexShrink: 0,
            transition: "width 0.2s cubic-bezier(0.4, 0, 0.2, 1), min-width 0.2s cubic-bezier(0.4, 0, 0.2, 1), box-shadow 0.2s ease",
            boxShadow: (hasOwnSidebar && isHovered) ? "4px 0 16px rgba(0, 0, 0, 0.08)" : "none",
          }}
        >
          {/* ── Logo ── */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: isCollapsed ? "center" : "flex-start",
              gap: isCollapsed ? 0 : 6,
              padding: isCollapsed ? "13px 0 11px 0" : "13px 14px 11px 14px",
              transition: "padding 0.2s, justify-content 0.2s",
            }}
          >
            <img
              src="/logo.svg"
              alt="WootChat"
              style={{ width: 20, height: 20, objectFit: "contain", flexShrink: 0 }}
            />
            {!isCollapsed && (
              <div style={{ minWidth: 0 }}>
                <p
                  style={{
                    fontSize: 14,
                    fontWeight: 700,
                    color: "#ff5722",
                    lineHeight: 1,
                    letterSpacing: "-0.03em",
                    whiteSpace: "nowrap",
                  }}
                >
                  wootchat
                </p>
              </div>
            )}
          </div>

          {/* ── Scrollable nav body ── */}
          <div style={{ flex: 1, overflowY: "auto", overflowX: "hidden" }}>
            {/* Group 1 — Dashboard / Leads / Sequences / Inbox / Templates / Analytics */}
            <nav
              aria-label="Primary navigation"
              style={{ padding: isCollapsed ? "2px 4px" : "2px 8px", display: "flex", flexDirection: "column", gap: 4, transition: "padding 0.2s" }}
            >
              {primaryNav.map((item) => (
                <NavItem key={item.href} {...item} isActive={active(item.href)} collapsed={isCollapsed} />
              ))}
            </nav>

            <Divider collapsed={isCollapsed} />

            {/* Group 2 — Integrations / Settings */}
            <nav
              aria-label="Workspace navigation"
              style={{ padding: isCollapsed ? "2px 4px" : "2px 8px", display: "flex", flexDirection: "column", gap: 4, transition: "padding 0.2s" }}
            >
              {toolNav.map((item) => (
                <NavItem key={item.href} {...item} isActive={active(item.href)} collapsed={isCollapsed} />
              ))}
            </nav>
          </div>

          {/* ── Pinned bottom ── */}
          <div>
            {/* System Status simple dot + text */}
            {!isCollapsed ? (
              <Link
                href="/settings?tab=whatsapp"
                style={{
                  margin: "8px 14px 10px 14px",
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  textDecoration: "none",
                  cursor: "pointer",
                  transition: "opacity 120ms ease",
                }}
                className="hover:opacity-80"
              >
                <span
                  className={health.status === "healthy" ? "status-dot-pulse" : ""}
                  style={{
                    width: 7,
                    height: 7,
                    borderRadius: "50%",
                    background: statusTheme.dot,
                    flexShrink: 0,
                    "--pulse-color": statusTheme.pulse,
                  } as React.CSSProperties}
                />
                <span
                  style={{
                    fontSize: 12,
                    fontWeight: 500,
                    color: "#6B7280",
                    whiteSpace: "nowrap",
                  }}
                >
                  {healthLabel}
                </span>
              </Link>
            ) : (
              <Link
                href="/settings?tab=whatsapp"
                style={{
                  margin: "8px auto 10px auto",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  textDecoration: "none",
                  cursor: "pointer",
                }}
                title={healthLabel}
              >
                <span
                  className={health.status === "healthy" ? "status-dot-pulse" : ""}
                  style={{
                    width: 7,
                    height: 7,
                    borderRadius: "50%",
                    background: statusTheme.dot,
                    flexShrink: 0,
                    "--pulse-color": statusTheme.pulse,
                  } as React.CSSProperties}
                />
              </Link>
            )}

            {/* Pinned compact nav */}
            <div
              style={{
                padding: isCollapsed ? "1px 4px 3px 4px" : "1px 8px 3px 8px",
                display: "flex",
                flexDirection: "column",
                gap: 4,
                transition: "padding 0.2s",
              }}
            >
              {pinnedNav.map((item) => (
                <NavItem key={item.href} {...item} isActive={active(item.href)} compact collapsed={isCollapsed} />
              ))}
            </div>

            <Divider collapsed={isCollapsed} />

            {/* User row */}
            {isLoaded && user && (
              <div
                className="h-user"
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: isCollapsed ? "center" : "flex-start",
                  gap: isCollapsed ? 0 : 6,
                  margin: isCollapsed ? "1px 0 8px 0" : "1px 8px 8px 8px",
                  padding: isCollapsed ? "5px 0" : "5px 8px",
                  borderRadius: 5,
                  cursor: "default",
                  transition: "background 80ms ease, padding 80ms ease, margin 80ms ease, justify-content 80ms ease",
                  position: "relative",
                }}
              >
                {/* Circular avatar */}
                <div
                  style={{
                    width: 22,
                    height: 22,
                    borderRadius: "50%",
                    background: "#ff5722",
                    color: "#fff",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: 9,
                    fontWeight: 700,
                    flexShrink: 0,
                    overflow: "hidden",
                  }}
                >
                  {userAvatar ? (
                    <img
                      src={userAvatar}
                      alt="User avatar"
                      style={{ width: "100%", height: "100%", objectFit: "cover" }}
                    />
                  ) : (
                    userInitial
                  )}
                </div>

                {!isCollapsed && (
                  <>
                    {/* Name + handle */}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p
                        style={{
                          fontSize: 11.5,
                          fontWeight: 600,
                          color: "#1F2937",
                          lineHeight: 1.2,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                        title={userName}
                      >
                        {userName}
                      </p>
                      <p
                        style={{
                          fontSize: 9.5,
                          color: "#9CA3AF",
                          lineHeight: 1.3,
                          marginTop: 1,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {userEmail.split("@")[0]}
                      </p>
                    </div>

                    {/* Sign-out */}
                    <button
                      className="h-signout"
                      onClick={async () => {
                        invalidateClerkToken();
                        await signOut();
                        router.push("/login");
                      }}
                      title="Sign out"
                      aria-label="Sign out"
                      style={{
                        padding: "2px 3px",
                        borderRadius: 3,
                        border: "none",
                        background: "transparent",
                        cursor: "pointer",
                        color: "#9CA3AF",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                      }}
                    >
                      <LogOut size={11} />
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </aside>
      </div>
    </>
  );
}
