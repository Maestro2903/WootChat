import Sidebar from "@/components/Sidebar";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-screen bg-[var(--background)] overflow-hidden">
      <Sidebar />
      <main className="flex-1 h-full overflow-hidden bg-[var(--background)] relative">
        <div className="h-full overflow-y-auto w-full">
        <div className="w-full h-full mx-auto">
            {children}
          </div>
        </div>
      </main>
    </div>
  );
}
