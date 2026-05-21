"use client";

import { usePathname } from "next/navigation";
import Sidebar from "./Sidebar";

export default function ClientLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  // Full-bleed pages: Campaign Builder and Chats inbox both need zero outer padding
  const isFullBleed =
    pathname?.match(/^\/campaigns\/[^\/]+$/) ||
    pathname === "/chats";

  return (
    <div className="flex h-screen bg-[var(--background)] p-3 gap-3 overflow-hidden">
      <Sidebar />
      <main className="flex-1 h-full overflow-hidden rounded-2xl bg-[var(--background)] border border-[#e5e3df] shadow-sm relative">
        <div className="h-full overflow-y-auto w-full">
          <div className={`w-full h-full ${isFullBleed ? "" : "p-8 md:p-12 lg:p-16"}`}>
            {children}
          </div>
        </div>
      </main>
    </div>
  );
}
