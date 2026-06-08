"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ChevronDown, Calendar, Clock, Zap, Shield, MessageSquare, Loader2, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/Button";

type AccordionItem = {
  id: string;
  icon: React.ElementType;
  title: string;
  description: string;
  renderContent: (
    settings: any,
    updateSetting: (key: string, val: any) => void
  ) => React.ReactNode;
};

export default function SettingsPage() {
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [successId, setSuccessId] = useState<string | null>(null);
  
  const [settings, setSettings] = useState({
    max_daily_sends: 500,
    min_send_delay: 30,
    max_send_delay: 60,
    working_hours_enabled: false,
    working_hours_start: "09:00",
    working_hours_end: "17:00",
  });

  const fetchSettings = async () => {
    try {
      const res = await fetch("/api/settings");
      const resData = await res.json();
      if (resData.success) {
        setSettings({
          max_daily_sends: resData.data.max_daily_sends ?? 500,
          min_send_delay: resData.data.min_send_delay ?? 30,
          max_send_delay: resData.data.max_send_delay ?? 60,
          working_hours_enabled: resData.data.working_hours_enabled ?? false,
          working_hours_start: resData.data.working_hours_start ?? "09:00",
          working_hours_end: resData.data.working_hours_end ?? "17:00",
        });
      }
    } catch (err) {
      console.error("Error loading settings:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSettings();
  }, []);

  const updateSetting = (key: string, val: any) => {
    setSettings((prev) => ({ ...prev, [key]: val }));
  };

  const handleSaveChanges = async (accordionId: string) => {
    setSavingId(accordionId);
    setSuccessId(null);
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settings),
      });
      const resData = await res.json();
      if (resData.success) {
        setSuccessId(accordionId);
        setTimeout(() => setSuccessId(null), 3000);
      } else {
        alert("Failed to save changes: " + resData.error);
      }
    } catch (err) {
      console.error("Failed to save settings:", err);
      alert("Failed to save changes.");
    } finally {
      setSavingId(null);
    }
  };

  const SETTINGS_CONFIG: AccordionItem[] = [
    {
      id: "window",
      icon: Calendar,
      title: "Sending window",
      description: "Select a schedule for when your sequence messages can be sent.",
      renderContent: (s, update) => (
        <div className="space-y-4">
          <div className="flex items-start gap-3 cursor-pointer group">
            <div className="relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full transition-all mt-0.5">
              <input
                type="checkbox"
                checked={s.working_hours_enabled}
                onChange={(e) => update("working_hours_enabled", e.target.checked)}
                className="peer sr-only"
                id="toggle-working-hours"
              />
              <div className="h-full w-full rounded-full bg-[#E5E7EB] peer-checked:bg-[var(--primary)] transition-colors"></div>
              <div className="absolute left-0.5 h-4 w-4 rounded-full bg-white transition-transform peer-checked:translate-x-4 shadow-2xs"></div>
            </div>
            <div className="grid gap-1">
              <span className="text-[13px] font-semibold text-[var(--foreground)]">Enforce sending window</span>
              <p className="text-[12px] text-[var(--muted-foreground)] leading-snug">
                Messages queued outside these hours will wait until the next day window.
              </p>
            </div>
          </div>

          {s.working_hours_enabled && (
            <div className="flex items-center gap-3 pt-2 pl-12 animate-fade-in">
              <div>
                <label className="text-[10px] font-bold text-[#6B7280] uppercase tracking-wider block mb-1">Start time</label>
                <input
                  type="time"
                  value={s.working_hours_start}
                  onChange={(e) => update("working_hours_start", e.target.value)}
                  className="h-8 px-2 text-[12.5px] border border-[#E5E7EB] rounded-[6px] outline-none focus:ring-2 focus:ring-[var(--primary)]/30 font-medium"
                />
              </div>
              <span className="text-[12px] text-[#9CA3AF] mt-5 font-medium">to</span>
              <div>
                <label className="text-[10px] font-bold text-[#6B7280] uppercase tracking-wider block mb-1">End time</label>
                <input
                  type="time"
                  value={s.working_hours_end}
                  onChange={(e) => update("working_hours_end", e.target.value)}
                  className="h-8 px-2 text-[12.5px] border border-[#E5E7EB] rounded-[6px] outline-none focus:ring-2 focus:ring-[var(--primary)]/30 font-medium"
                />
              </div>
            </div>
          )}
        </div>
      ),
    },
    {
      id: "limit",
      icon: Zap,
      title: "Daily message limit",
      description: "Set the maximum number of WhatsApp messages sent per day across all sequences.",
      renderContent: (s, update) => (
        <div className="flex items-center gap-3">
          <input
            type="number"
            min={1}
            max={1000}
            value={s.max_daily_sends}
            onChange={(e) => update("max_daily_sends", parseInt(e.target.value) || 0)}
            className="w-24 h-9 px-3 text-[13px] text-center border border-[#E5E7EB] rounded-[6px] outline-none focus:ring-2 focus:ring-[var(--primary)]/30 font-semibold"
          />
          <span className="text-[12.5px] text-[#6B7280] font-medium">messages per day (global limit)</span>
        </div>
      ),
    },
    {
      id: "delay",
      icon: Clock,
      title: "Message delay",
      description: "Configure the delay between consecutive messages to mimic natural pacing.",
      renderContent: (s, update) => (
        <div className="flex items-center gap-4">
          <div>
            <label className="text-[10px] font-bold text-[#6B7280] uppercase tracking-wider block mb-1">Min (seconds)</label>
            <input
              type="number"
              min={10}
              value={s.min_send_delay}
              onChange={(e) => update("min_send_delay", parseInt(e.target.value) || 0)}
              className="w-24 h-9 px-3 text-[13px] text-center border border-[#E5E7EB] rounded-[6px] outline-none focus:ring-2 focus:ring-[var(--primary)]/30 font-semibold"
            />
          </div>
          <div>
            <label className="text-[10px] font-bold text-[#6B7280] uppercase tracking-wider block mb-1">Max (seconds)</label>
            <input
              type="number"
              min={10}
              value={s.max_send_delay}
              onChange={(e) => update("max_send_delay", parseInt(e.target.value) || 0)}
              className="w-24 h-9 px-3 text-[13px] text-center border border-[#E5E7EB] rounded-[6px] outline-none focus:ring-2 focus:ring-[var(--primary)]/30 font-semibold"
            />
          </div>
        </div>
      ),
    },
  ];

  function AccordionRow({ item }: { item: AccordionItem }) {
    const [open, setOpen] = useState(false);
    const Icon = item.icon;
    const isSaving = savingId === item.id;
    const isSuccess = successId === item.id;

    return (
      <div className="border border-[#E5E7EB] rounded-[6px] overflow-hidden bg-white shadow-2xs">
        <button
          className="w-full flex items-center gap-4 px-5 py-4 bg-white hover:bg-[#FAFAFA] transition-colors text-left outline-none focus:bg-[#FAFAFA]"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
        >
          <div className="w-8 h-8 rounded-[6px] bg-[#EFF6FF] flex items-center justify-center shrink-0 border border-[#BFDBFE]">
            <Icon size={14} className="text-[#3B82F6]" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-[13px] font-bold text-[var(--foreground)]">{item.title}</p>
            <p className="text-[11.5px] text-[#9CA3AF] mt-0.5 truncate font-medium">{item.description}</p>
          </div>
          <ChevronDown
            size={15}
            className={`text-[#9CA3AF] shrink-0 transition-transform duration-200 ${open ? "rotate-180" : ""}`}
          />
        </button>
        {open && (
          <div className="px-5 py-4 border-t border-[#E5E7EB] bg-[#FAFAFA]/50 space-y-4">
            {item.renderContent(settings, updateSetting)}
            <div className="flex justify-end pt-2 border-t border-[#E5E7EB]/50">
              <Button
                size="sm"
                onClick={() => handleSaveChanges(item.id)}
                disabled={isSaving}
                className="h-8 text-[12px] font-semibold flex items-center gap-1.5"
              >
                {isSaving ? (
                  <Loader2 size={11} className="animate-spin" />
                ) : isSuccess ? (
                  <CheckCircle2 size={12} className="text-emerald-500" />
                ) : null}
                {isSaving ? "Saving..." : isSuccess ? "Saved!" : "Save changes"}
              </Button>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="flex h-full overflow-hidden text-gray-900 bg-white">
      <div className="flex-1 overflow-y-auto bg-white">
        {/* Breadcrumb */}
        <div className="px-8 pt-6 mb-6">
          <div className="flex items-center gap-1.5 text-[12px] text-[#9CA3AF]">
            <Link href="/campaigns" className="hover:text-black transition-colors font-medium">Sequences</Link>
            <span className="text-gray-300 font-light">/</span>
            <span className="text-black font-semibold">Settings</span>
          </div>
        </div>

        <div className="px-8 max-w-2xl">
          <div className="mb-6">
            <h1 className="text-[20px] font-bold text-[var(--foreground)] leading-tight">Sequences Settings</h1>
            <p className="text-[12.5px] text-[#6B7280] mt-0.5">
              Configure global delivery windows, delays, and thresholds across all running WhatsApp sequences.
            </p>
          </div>

          {loading ? (
            <div className="py-12 flex justify-center">
              <Loader2 size={24} className="animate-spin text-gray-400" />
            </div>
          ) : (
            <div className="space-y-3 pb-16">
              {SETTINGS_CONFIG.map((item) => (
                <AccordionRow key={item.id} item={item} />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
