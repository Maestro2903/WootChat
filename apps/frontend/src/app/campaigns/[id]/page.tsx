"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  getCampaign,
  startCampaign,
  pauseCampaign,
  updateCampaign,
  sendLead,
  getTemplates,
  createTemplate,
  upsertSteps,
  type CampaignDetail,
  type CampaignStep,
  type Lead,
  type Template,
} from "@/lib/api";
import {
  Loader2,
  Play,
  Pause,
  ArrowLeft,
  Search,
  UploadCloud,
  Edit2,
  CheckCircle2,
  XCircle,
  Clock,
  Send,
  AlertTriangle,
  RefreshCw,
  Users,
  MessageSquare,
  Shield,
  Activity,
  Save,
  Info,
  ChevronDown,
  ChevronRight,
  Smartphone,
  Terminal,
  Trash2,
  PanelRight,
  Paperclip,
  Image as ImageIcon,
  FileText,
  X,
  Plus,
  Reply,
  CornerDownRight,
  Timer,
  Layers,
  MailOpen,
  Inbox,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Badge } from "@/components/ui/Badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/Table";
import { CsvUploadModal } from "@/components/CsvUploadModal";

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, "success" | "warning" | "default" | "secondary" | "destructive" | "accent"> = {
    running: "accent",
    paused: "warning",
    draft: "secondary",
    completed: "success",
    failed: "destructive",
  };
  return (
    <Badge variant={map[status] || "secondary"} className="capitalize text-[11px] font-medium">
      {status === "running" && (
        <span className="w-1.5 h-1.5 mr-1.5 rounded-full bg-current animate-pulse-dot inline-block" />
      )}
      {status}
    </Badge>
  );
}

function LeadStatusIcon({ status }: { status: string }) {
  switch (status) {
    case "sent":
      return <CheckCircle2 size={14} className="text-[#16a34a]" aria-label="Sent" />;
    case "sending":
      return <Loader2 size={14} className="text-[#2563eb] animate-spin" aria-label="Sending" />;
    case "failed":
      return <XCircle size={14} className="text-red-500" aria-label="Failed" />;
    case "queued":
      return <Clock size={14} className="text-[#d97706]" aria-label="Queued" />;
    case "replied":
      return <Reply size={14} className="text-[#a855f7]" aria-label="Replied" />;
    default:
      return <Clock size={14} className="text-[var(--muted-foreground)]" aria-label="Pending" />;
  }
}

function detectVariables(template: string): string[] {
  const matches = template.match(/\{\{(\w+)\}\}/g) || [];
  return [...new Set(matches)];
}

function countVariants(template: string): number {
  return template.split(/^---$/m).filter((v) => v.trim()).length;
}

function renderPreview(template: string, sampleLead?: Lead | null): string {
  if (!template) return "";
  const firstVariant = template.split(/^---$/m)[0].trim();
  const sampleValues: Record<string, string> = {
    business_name: sampleLead?.businessName || "Sample Business",
    phone_number: sampleLead?.phoneNumber || "+1234567890",
  };
  return firstVariant.replace(/\{\{(\w+)\}\}/g, (_, key) => sampleValues[key] || `{{${key}}}`);
}

export default function CampaignDetail() {
  const params = useParams();
  const id = params.id as string;

  const [campaign, setCampaign] = useState<CampaignDetail | null>(null);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [loading, setLoading] = useState(true);
  const [showUploadModal, setShowUploadModal] = useState(false);

  // Folder / sidebar state (replaces tab state)
  const [activeFolder, setActiveFolder] = useState<string>("all");
  const [selectedLeads, setSelectedLeads] = useState<string[]>([]);

  // Header edit
  const [editingName, setEditingName] = useState(false);
  const [editNameValue, setEditNameValue] = useState("");
  const [actionLoading, setActionLoading] = useState(false);

  // Message tab — multi-step
  const [steps, setSteps] = useState<Array<{
    stepNumber: number;
    messageTemplate: string;
    mediaUrl: string | null;
    mediaType: string | null;
    delayHours: number;
  }>>([{ stepNumber: 0, messageTemplate: "", mediaUrl: null, mediaType: null, delayHours: 0 }]);
  const [activePreviewStep, setActivePreviewStep] = useState(0);
  const [savingMessage, setSavingMessage] = useState(false);
  const [previewLeadIndex, setPreviewLeadIndex] = useState(0);
  const [globalTemplates, setGlobalTemplates] = useState<Template[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState("");
  const [localAttachment, setLocalAttachment] = useState<{ name: string; type: "image" | "pdf"; url?: string } | null>(null);

  // Keep legacy messageTemplate in sync with step 0 (backward compat)
  const messageTemplate = steps[0]?.messageTemplate ?? "";

  // Leads toolbar
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [sendingLeadId, setSendingLeadId] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);

  const fetchData = async (background = false) => {
    try {
      const res = await getCampaign(id);
      const cmp = res.data;
      setCampaign(cmp);
      setLeads(cmp.leads || []);
      if (!background) {
        setEditNameValue(cmp.name);
        // Initialise steps from API response
        if (cmp.steps && cmp.steps.length > 0) {
          setSteps(cmp.steps.map((s) => ({
            stepNumber: s.stepNumber,
            messageTemplate: s.messageTemplate,
            mediaUrl: s.mediaUrl,
            mediaType: s.mediaType,
            delayHours: s.delayHours,
          })));
        } else {
          // Legacy campaign — no CampaignStep rows yet; seed step 0 from Campaign.messageTemplate
          setSteps([{ stepNumber: 0, messageTemplate: cmp.messageTemplate, mediaUrl: cmp.mediaUrl, mediaType: cmp.mediaType, delayHours: 0 }]);
        }
        // @ts-ignore
        if (cmp.mediaUrl && !localAttachment) {
          // @ts-ignore
          setLocalAttachment({ name: "campaign_media", type: cmp.mediaType === "document" ? "pdf" : "image", url: cmp.mediaUrl });
        }
      }
    } catch (err) {
      console.error("Failed to fetch campaign:", err);
    } finally {
      setLoading(false);
    }
  };

  const fetchTemplates = async () => {
    try {
      const res = await getTemplates().catch(() => []);
      setGlobalTemplates(Array.isArray(res) ? res : (res as any).data || []);
    } catch (err) {
      console.error("Failed to fetch templates:", err);
    }
  };

  useEffect(() => {
    fetchData();
    fetchTemplates();
    const interval = setInterval(() => fetchData(true), 5000);
    return () => clearInterval(interval);
  }, [id]);

  const handleAction = async (action: "start" | "pause") => {
    setActionLoading(true);
    try {
      if (action === "start") await startCampaign(id);
      else await pauseCampaign(id);
      await fetchData(true);
    } catch (err) {
      console.error(`Action ${action} failed:`, err);
    } finally {
      setActionLoading(false);
    }
  };

  const handleSaveRename = async () => {
    if (!editNameValue.trim()) { setEditingName(false); return; }
    setActionLoading(true);
    try {
      await updateCampaign(id, { name: editNameValue });
      await fetchData(true);
    } catch {
      alert("Failed to rename campaign");
    } finally {
      setEditingName(false);
      setActionLoading(false);
    }
  };

  const handleSaveMessage = async () => {
    setSavingMessage(true);
    try {
      // Save step 0 template to Campaign.messageTemplate for backward compat
      await updateCampaign(id, { messageTemplate: steps[0]?.messageTemplate ?? "" });
      // Save all steps to CampaignStep table
      await upsertSteps(id, steps.map((s) => ({
        stepNumber: s.stepNumber,
        messageTemplate: s.messageTemplate,
        mediaUrl: s.mediaUrl ?? null,
        mediaType: s.mediaType ?? null,
        delayHours: s.delayHours,
      })));
      await fetchData(true);
    } catch {
      alert("Failed to save message sequence");
    } finally {
      setSavingMessage(false);
    }
  };

  const handleLoadTemplate = (templateId: string) => {
    setSelectedTemplateId(templateId);
    if (!templateId) return;
    const tpl = globalTemplates.find(t => t.id === templateId);
    if (tpl && confirm("Overwrite your Step 0 draft with this template?")) {
      setSteps(prev => prev.map((s, i) => i === 0 ? { ...s, messageTemplate: tpl.content } : s));
    } else {
      setSelectedTemplateId("");
    }
  };

  const handleSaveAsNewTemplate = async () => {
    const step0 = steps[0];
    if (!step0?.messageTemplate.trim()) {
      alert("Step 0 message is empty.");
      return;
    }
    const name = prompt("Enter a name for this new template:", `${campaign?.name || "New"} Template`);
    if (!name) return;
    setSavingMessage(true);
    try {
      await createTemplate({ name, content: step0.messageTemplate });
      alert("Template saved successfully.");
      await fetchTemplates();
    } catch (err) {
      alert("Failed to save template");
    } finally {
      setSavingMessage(false);
    }
  };

  // Add a new follow-up step
  const handleAddStep = () => {
    setSteps(prev => [
      ...prev,
      {
        stepNumber: prev.length,
        messageTemplate: "",
        mediaUrl: null,
        mediaType: null,
        delayHours: 24,
      },
    ]);
    setActivePreviewStep(steps.length);
  };

  // Remove a follow-up step (cannot remove step 0)
  const handleRemoveStep = (index: number) => {
    if (index === 0) return;
    setSteps(prev => {
      const next = prev.filter((_, i) => i !== index).map((s, i) => ({ ...s, stepNumber: i }));
      return next;
    });
    setActivePreviewStep(prev => Math.max(0, prev >= index ? prev - 1 : prev));
  };

  // Update a field in a specific step
  const handleStepChange = (index: number, field: string, value: string | number | null) => {
    setSteps(prev => prev.map((s, i) => i === index ? { ...s, [field]: value } : s));
  };

  const handleSingleRun = async (lead: Lead) => {
    if (lead.status === "sent") {
      if (!confirm("This lead was already sent to. Send again?")) return;
    }
    setSendingLeadId(lead.id);
    try {
      await sendLead(lead.id, true);
      setLeads((prev) =>
        prev.map((l) => (l.id === lead.id ? { ...l, status: "queued", errorMessage: null } : l))
      );
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to send to lead");
    } finally {
      setSendingLeadId(null);
    }
  };

  const [bulkActionLoading, setBulkActionLoading] = useState(false);

  const handleBulkRetry = async () => {
    if (selectedLeads.length === 0) return;
    if (!confirm(`Retry ${selectedLeads.length} leads?`)) return;
    setBulkActionLoading(true);
    try {
      await Promise.all(selectedLeads.map(id => sendLead(id, true)));
      await fetchData(true);
      setSelectedLeads([]);
    } catch (err) {
      alert("Some leads failed to retry.");
    } finally {
      setBulkActionLoading(false);
    }
  };

  const handleBulkDelete = async () => {
    if (selectedLeads.length === 0) return;
    if (!confirm(`Delete ${selectedLeads.length} leads? This cannot be undone.`)) return;
    setBulkActionLoading(true);
    try {
      // @ts-ignore
      const { deleteLead } = await import("@/lib/api");
      await Promise.all(selectedLeads.map(id => deleteLead(id)));
      await fetchData(true);
      setSelectedLeads([]);
    } catch (err) {
      alert("Some leads failed to delete.");
    } finally {
      setBulkActionLoading(false);
    }
  };

  const handleDeleteLead = async (leadId: string) => {
    if (!confirm("Delete this lead?")) return;
    try {
      // @ts-ignore
      const { deleteLead } = await import("@/lib/api");
      await deleteLead(leadId);
      await fetchData(true);
      setSelectedLeads(prev => prev.filter(id => id !== leadId));
    } catch (err) {
      alert("Failed to delete lead.");
    }
  };

  if (loading || !campaign) {
    return (
      <div className="flex h-[calc(100vh-4rem)] items-center justify-center">
        <Loader2 className="animate-spin text-[var(--muted-foreground)]" size={32} />
      </div>
    );
  }

  const isRunning = campaign.status === "running";
  const leadStats = campaign.leadStats;

  // Show the right canvas when composing or when campaign is executing
  const showCanvas = activeFolder === "compose" || isRunning;

  // Folder-based lead filtering (on top of search)
  const getFolderLeads = (folder: string) => {
    switch (folder) {
      case "pending":  return leads.filter(l => l.status === "pending");
      case "queued":   return leads.filter(l => l.status === "queued");
      case "sent":     return leads.filter(l => l.status === "sent" && ((l as any).currentStepNumber ?? 0) === 0);
      case "followups":return leads.filter(l => ((l as any).currentStepNumber ?? 0) > 0);
      case "failed":   return leads.filter(l => l.status === "failed");
      case "replied":  return leads.filter(l => l.status === "replied");
      default:         return leads; // 'all'
    }
  };

  // Folder counts for badges
  const followupCount = leads.filter(l => ((l as any).currentStepNumber ?? 0) > 0).length;
  const repliedCount  = (leadStats?.replied ?? 0) || leads.filter(l => l.status === "replied").length;

  const filteredLeads = getFolderLeads(activeFolder).filter((l) => {
    const matchesSearch =
      (l.businessName?.toLowerCase() || "").includes(searchQuery.toLowerCase()) ||
      (l.phoneNumber || "").includes(searchQuery);
    return matchesSearch;
  });

  const previewLeads = leads.filter((l) => l.businessName);
  const previewLead = previewLeads[previewLeadIndex] || null;
  const activeStepData = steps[activePreviewStep] ?? steps[0];
  const activeTemplate = activeStepData?.messageTemplate ?? "";
  const detectedVars = detectVariables(activeTemplate);
  const variantCount = countVariants(activeTemplate);

  // renderPreview for the currently active step
  const renderActivePreview = () => renderPreview(activeTemplate, previewLead);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const file = e.target.files[0];
      const type = file.type.includes("pdf") ? "pdf" : "image";
      setLocalAttachment({ name: file.name, type, url: URL.createObjectURL(file) });
    }
  };

  const removeAttachment = () => {
    setLocalAttachment(null);
  };

  return (
    <>
      <CsvUploadModal
        isOpen={showUploadModal}
        onClose={() => setShowUploadModal(false)}
        campaignId={id}
        onSuccess={() => fetchData(true)}
      />

      {/* FLOATING CANVAS LAYOUT */}
      <div className="flex h-full w-full overflow-hidden bg-[var(--background)] animate-fade-in text-[var(--foreground)] p-2 gap-2">

        {/* ═══════════════════════════════════════════════════════════ */}
        {/* LEFT SIDEBAR — Native to background */}
        {/* ═══════════════════════════════════════════════════════════ */}
        <div className="w-[220px] shrink-0 flex flex-col h-full bg-transparent overflow-y-auto">
          
          {/* Campaign title + back */}
          <div className="p-4 pb-2">
            <Link href="/campaigns" className="flex items-center gap-1.5 text-xs text-[var(--muted-foreground)] hover:text-[var(--primary)] transition-colors mb-3">
              <ArrowLeft size={12} />
              All Campaigns
            </Link>
            <div className="flex items-center gap-2 min-w-0">
              {editingName ? (
                <input
                  className="h-7 text-sm font-bold w-full border border-[var(--border)] rounded px-2 bg-white outline-none focus:ring-2 focus:ring-[var(--primary)]"
                  value={editNameValue}
                  onChange={(e) => setEditNameValue(e.target.value)}
                  onBlur={handleSaveRename}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleSaveRename();
                    if (e.key === "Escape") setEditingName(false);
                  }}
                  autoFocus
                />
              ) : (
                <button
                  className="flex items-center gap-1.5 group focus-visible:outline-none text-left min-w-0 w-full"
                  onClick={() => setEditingName(true)}
                >
                  <span className="text-sm font-bold text-[var(--foreground)] truncate group-hover:text-[var(--primary)] transition-colors">{campaign.name}</span>
                  <Edit2 size={11} className="text-[var(--muted-foreground)] flex-shrink-0" />
                </button>
              )}
            </div>
            <div className="mt-2">
              <StatusBadge status={campaign.status} />
            </div>
          </div>

          {/* Action button */}
          <div className="p-3 pt-0">
            {isRunning ? (
              <Button variant="outline" size="sm" onClick={() => handleAction("pause")} disabled={actionLoading} className="w-full border-red-400 text-red-500 hover:bg-red-50 text-xs h-8">
                {actionLoading ? <Loader2 size={12} className="mr-1.5 animate-spin" /> : <Pause size={12} className="mr-1.5" />}
                Pause
              </Button>
            ) : (
              <Button size="sm" onClick={() => handleAction("start")} disabled={actionLoading || leads.length === 0} className="w-full bg-[#2563eb] hover:bg-[#1d4ed8] text-white text-xs h-8">
                {actionLoading ? <Loader2 size={12} className="mr-1.5 animate-spin" /> : <Play size={12} className="mr-1.5" />}
                Deploy Campaign
              </Button>
            )}
          </div>

          {/* Folder nav */}
          <nav className="flex-1 p-2 space-y-0.5">
            {/* Primary folders */}
            {[
              { id: "all",       label: "All Leads",    icon: Inbox,          count: leads.length,                       color: "" },
              { id: "pending",   label: "Pending",      icon: Clock,          count: leadStats?.pending ?? 0,             color: "text-[#d97706]" },
              { id: "queued",    label: "Queued",       icon: Timer,          count: leadStats?.queued ?? 0,              color: "text-[#2563eb]" },
              { id: "sent",      label: "Sent",         icon: CheckCircle2,   count: leadStats?.sent ?? 0,                color: "text-[#16a34a]" },
              { id: "followups", label: "Follow-ups",   icon: CornerDownRight,count: followupCount,                      color: "text-[#a855f7]" },
              { id: "failed",    label: "Failed",       icon: XCircle,        count: leadStats?.failed ?? 0,              color: "text-red-500" },
              { id: "replied",   label: "Replied",      icon: Reply,          count: repliedCount,                       color: "text-[#a855f7]" },
            ].map(({ id, label, icon: Icon, count, color }) => (
              <button
                key={id}
                onClick={() => { setActiveFolder(id); setSearchQuery(""); setCurrentPage(1); }}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-medium transition-colors duration-150 group ${
                  activeFolder === id
                    ? "bg-black/5 text-black"
                    : "text-[#6b6b6b] hover:text-black hover:bg-black/5"
                }`}
              >
                <Icon size={14} className={activeFolder === id ? "text-black" : color || "text-[#6b6b6b] group-hover:text-black transition-colors"} />
                <span className="flex-1 text-left truncate">{label}</span>
                {count > 0 && (
                  <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full min-w-[20px] text-center ${
                    activeFolder === id
                      ? "text-black"
                      : "text-[#6b6b6b]"
                  }`}>
                    {count}
                  </span>
                )}
              </button>
            ))}

            {/* Divider */}
            <div className="pt-3 pb-1">
              <p className="text-[10px] uppercase font-semibold text-[#a1a1aa] px-3 tracking-wider">Actions</p>
            </div>

            {/* Compose / Messaging */}
            <button
              onClick={() => setActiveFolder("compose")}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-medium transition-colors duration-150 ${
                activeFolder === "compose"
                  ? "bg-black/5 text-black"
                  : "text-[#6b6b6b] hover:text-black hover:bg-black/5"
              }`}
            >
              <MessageSquare size={14} className={activeFolder === "compose" ? "text-black" : "text-[#6b6b6b]"} />
              <span className="flex-1 text-left">Compose</span>
              {steps.length > 1 && (
                <span className="text-[10px] bg-black/5 text-black px-1.5 py-0.5 rounded-full font-semibold">{steps.length}</span>
              )}
            </button>

            {/* Upload */}
            <button
              onClick={() => setShowUploadModal(true)}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium text-[#4b5563] hover:bg-[#efefef] border border-transparent transition-all duration-150"
            >
              <UploadCloud size={15} className="text-[#6b7280]" />
              <span className="flex-1 text-left">Upload CSV</span>
            </button>
          </nav>

          {/* Stats footer */}
          <div className="p-3 mt-auto mb-2">
            <div className="grid grid-cols-2 gap-2 opacity-80">
              <div className="text-center">
                <div className="text-sm font-bold text-[var(--foreground)]">{leads.length}</div>
                <div className="text-[10px] text-[var(--muted-foreground)]">Total</div>
              </div>
              <div className="text-center">
                <div className="text-sm font-bold text-[#16a34a]">{leadStats?.sent ?? 0}</div>
                <div className="text-[10px] text-[var(--muted-foreground)]">Delivered</div>
              </div>
            </div>
          </div>
        </div>

        {/* ═══════════════════════════════════════════════════════════ */}
        {/* MAIN CONTENT AREA */}
        {/* ═══════════════════════════════════════════════════════════ */}
        <div className="flex-1 flex flex-col h-full overflow-hidden bg-white rounded-xl border border-[var(--border)] shadow-[0_2px_8px_rgba(0,0,0,0.04)] relative">

          {/* Top bar */}
          <div className="flex items-center justify-between px-6 py-4 bg-white shrink-0 z-10">
            <div className="flex items-center gap-3">
              <h1 className="text-base font-semibold text-[var(--foreground)]">
                {activeFolder === "all"       && "All Leads"}
                {activeFolder === "pending"   && "Pending"}
                {activeFolder === "queued"    && "Queued"}
                {activeFolder === "sent"      && "Sent"}
                {activeFolder === "followups" && "Follow-ups"}
                {activeFolder === "failed"    && "Failed"}
                {activeFolder === "replied"   && "Replied"}
                {activeFolder === "compose"   && "Compose Message"}
              </h1>
              {activeFolder !== "compose" && (
                <span className="text-xs text-[var(--muted-foreground)] bg-[#f1f0ee] px-2 py-0.5 rounded-full font-medium">
                  {filteredLeads.length} lead{filteredLeads.length !== 1 ? "s" : ""}
                </span>
              )}
            </div>
            {activeFolder !== "compose" && (
              <div className="relative w-64">
                <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted-foreground)]" />
                <Input
                  placeholder="Search leads..."
                  value={searchQuery}
                  onChange={(e) => { setSearchQuery(e.target.value); setCurrentPage(1); }}
                  className="pl-8 h-8 text-sm"
                />
              </div>
            )}
          </div>

          {/* ─── Compose View ─── */}
          {activeFolder === "compose" && (
            <div className="flex-1 overflow-y-auto p-6 space-y-4">
              <div className="flex justify-between items-center bg-gray-50 p-3 rounded-xl border border-gray-100">
                <div className="flex items-center gap-3">
                  <Select value={selectedTemplateId} onChange={e => handleLoadTemplate(e.target.value)}>
                    <option value="">Load from Template...</option>
                    {globalTemplates.map(t => (
                      <option key={t.id} value={t.id}>{t.name}</option>
                    ))}
                  </Select>
                  <Button size="sm" variant="outline" className="h-9 whitespace-nowrap" onClick={handleSaveAsNewTemplate}>
                    Save as Template
                  </Button>
                </div>
                <Button size="sm" variant="default" className="h-9 text-white" onClick={handleSaveMessage} disabled={savingMessage}>
                  {savingMessage ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} className="mr-1.5" />} Save Sequence
                </Button>
              </div>

              {/* Step Cards */}
              <div className="space-y-3">
                {steps.map((step, index) => (
                  <div key={index} className={`border rounded-xl overflow-hidden transition-all duration-200 ${activePreviewStep === index ? 'border-blue-400 shadow-[0_0_0_1px_rgba(96,165,250,0.3)]' : 'border-gray-200 hover:border-gray-300'}`}>
                    <div
                      className="flex items-center justify-between p-3 bg-gray-50/50 cursor-pointer hover:bg-gray-50 transition-colors"
                      onClick={() => setActivePreviewStep(index)}
                    >
                      <div className="flex items-center gap-2">
                        {index === 0 ? (
                          <span className="text-xs font-bold bg-blue-100 text-blue-700 px-2 py-0.5 rounded-full">Initial Message</span>
                        ) : (
                          <>
                            <CornerDownRight size={14} className="text-[var(--muted-foreground)]" />
                            <span className="text-xs font-bold text-purple-700 bg-purple-100 px-2 py-0.5 rounded-full">Follow-up {index}</span>
                          </>
                        )}
                        {index > 0 && (
                          <span className="text-xs text-[var(--muted-foreground)]">after {step.delayHours}h</span>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        {activePreviewStep === index && (
                          <span className="text-[10px] font-medium text-blue-600 bg-blue-50 px-2 py-0.5 rounded-full">Previewing</span>
                        )}
                        {index > 0 && (
                          <button
                            onClick={(e) => { e.stopPropagation(); handleRemoveStep(index); }}
                            className="text-[var(--muted-foreground)] hover:text-red-500 transition-colors p-1 rounded"
                            title="Remove this follow-up"
                          >
                            <X size={14} />
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="p-3 space-y-3">
                      {index > 0 && (
                        <div className="flex items-center gap-2">
                          <label className="text-xs text-[var(--muted-foreground)] whitespace-nowrap">Send after</label>
                          <input
                            type="number" min={1} step={1} value={step.delayHours}
                            onChange={(e) => handleStepChange(index, 'delayHours', parseFloat(e.target.value) || 1)}
                            className="w-20 h-8 px-2 text-sm border border-[var(--border)] rounded-md bg-[var(--card)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] text-center"
                          />
                          <span className="text-xs text-[var(--muted-foreground)]">hours from previous step</span>
                        </div>
                      )}
                      <div>
                        <p className="text-xs text-[var(--muted-foreground)] mb-1.5">Variables: <span className="font-mono text-[var(--foreground)] bg-[var(--card)] px-1 py-0.5 rounded border border-[var(--border)]">{"{{business_name}}"}</span></p>
                        <textarea
                          className="w-full h-[140px] p-3 text-sm font-mono bg-[var(--card)] border border-[var(--border)] rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] shadow-sm resize-y"
                          value={step.messageTemplate}
                          onChange={(e) => handleStepChange(index, 'messageTemplate', e.target.value)}
                          placeholder={index === 0 ? "Hey {{business_name}}..." : `Follow-up ${index}: Hey {{business_name}}, just following up...`}
                          onFocus={() => setActivePreviewStep(index)}
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <button
                onClick={handleAddStep}
                className="w-full flex items-center justify-center gap-2 py-3 border-2 border-dashed border-[var(--border)] rounded-xl text-sm text-[var(--muted-foreground)] hover:border-purple-400 hover:text-purple-600 hover:bg-purple-50/50 transition-all duration-200 font-medium"
              >
                <Plus size={16} /> Add Follow-up Step
              </button>

              <div className="flex items-center justify-between text-xs text-[var(--muted-foreground)] bg-[#fafafa] p-3 rounded-lg border border-[var(--border)]">
                <span className="flex items-center gap-1"><MessageSquare size={14} /> {variantCount} variant{variantCount !== 1 ? "s" : ""} (split by `---`)</span>
                <Select className="h-8 w-48 text-xs" value={previewLeadIndex} onChange={(e) => setPreviewLeadIndex(Number(e.target.value))}>
                  {previewLeads.slice(0, 10).map((l, i) => (
                    <option key={l.id} value={i}>{l.businessName}</option>
                  ))}
                  {!previewLeads.length && <option value={0}>Sample Preview</option>}
                </Select>
              </div>
            </div>
          )}

          {/* ─── Leads List Views (all folders except compose) ─── */}
          {activeFolder !== "compose" && (
            <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
              {/* Empty state for no leads at all */}
              {leads.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center gap-4 p-8">
                  <div className="bg-blue-50 text-blue-800 p-5 rounded-xl border border-blue-200 max-w-md w-full">
                    <h3 className="font-semibold flex items-center gap-2"><Info size={16} /> Upload Audience First</h3>
                    <p className="text-sm mt-1">Upload a CSV of leads before you can start sending messages.</p>
                  </div>
                  <div
                    className="border-2 border-dashed border-[var(--border)] rounded-xl flex flex-col items-center justify-center py-16 px-8 hover:bg-[var(--muted)] hover:border-[var(--primary)] transition-colors cursor-pointer group bg-[#fafafa] w-full max-w-md"
                    onClick={() => setShowUploadModal(true)}
                  >
                    <div className="bg-[var(--primary-subtle)] w-14 h-14 rounded-full flex items-center justify-center mb-4 group-hover:scale-110 transition-transform">
                      <UploadCloud size={24} className="text-[var(--primary)]" />
                    </div>
                    <p className="text-base font-semibold text-[var(--foreground)]">Upload CSV</p>
                    <p className="text-xs text-[var(--muted-foreground)] mt-2 text-center">Click to browse or drag-and-drop</p>
                  </div>
                </div>
              ) : filteredLeads.length === 0 ? (
                /* Empty state for a specific folder */
                <div className="flex-1 flex flex-col items-center justify-center gap-3 text-center p-8">
                  <div className="w-14 h-14 rounded-full bg-[#f1f0ee] flex items-center justify-center">
                    <Inbox size={24} className="text-[var(--muted-foreground)]" />
                  </div>
                  <p className="font-semibold text-[var(--foreground)]">Nothing here yet</p>
                  <p className="text-sm text-[var(--muted-foreground)]">
                    {activeFolder === "followups" ? "No leads have been followed up yet." :
                     activeFolder === "replied"   ? "No leads have replied yet." :
                     activeFolder === "sent"      ? "No messages sent yet." :
                     activeFolder === "failed"    ? "No failed sends — great!" :
                     "No leads match this filter."}
                  </p>
                </div>
              ) : (
                <>
                  {/* Table */}
                  <div className="flex-1 overflow-y-auto min-h-0">
                    <Table>
                      <TableHeader className="sticky top-0 z-10 bg-[#fcfcfc] shadow-[0_1px_0_0_#f4f4f5]">
                        <TableRow className="hover:bg-transparent border-none">
                          <TableHead className="w-12 px-4 py-3">
                            <input
                              type="checkbox"
                              className="rounded border-gray-200 accent-black"
                              checked={selectedLeads.length > 0 && selectedLeads.length === filteredLeads.length}
                              onChange={(e) => {
                                if (e.target.checked) setSelectedLeads(filteredLeads.map(l => l.id));
                                else setSelectedLeads([]);
                              }}
                            />
                          </TableHead>
                          <TableHead className="w-[18%] text-[11px] uppercase tracking-wider text-gray-500 font-semibold py-3">Name</TableHead>
                          <TableHead className="w-[18%] text-[11px] uppercase tracking-wider text-gray-500 font-semibold py-3">Phone</TableHead>
                          <TableHead className="w-[28%] text-[11px] uppercase tracking-wider text-gray-500 font-semibold py-3">Message Preview</TableHead>
                          <TableHead className="w-[12%] text-[11px] uppercase tracking-wider text-gray-500 font-semibold py-3">Status</TableHead>
                          <TableHead className="w-[14%] text-[11px] uppercase tracking-wider text-gray-500 font-semibold py-3">Activity</TableHead>
                          <TableHead className="text-right w-[10%] text-[11px] uppercase tracking-wider text-gray-500 font-semibold py-3">Actions</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {filteredLeads.slice((currentPage - 1) * 10, currentPage * 10).map((lead) => (
                          <TableRow key={lead.id} className={`group border-b border-gray-50/50 transition-colors ${selectedLeads.includes(lead.id) ? "bg-gray-50" : "hover:bg-gray-50/50"}`}>
                            <TableCell className="w-8 px-3">
                              <input
                                type="checkbox"
                                className="rounded border-gray-200 accent-black"
                                checked={selectedLeads.includes(lead.id)}
                                onChange={(e) => {
                                  if (e.target.checked) setSelectedLeads([...selectedLeads, lead.id]);
                                  else setSelectedLeads(selectedLeads.filter(id => id !== lead.id));
                                }}
                              />
                            </TableCell>
                            <TableCell className="py-2.5 text-sm font-medium truncate max-w-[150px]">{lead.businessName}</TableCell>
                            <TableCell className="py-2.5 text-xs text-[var(--muted-foreground)] whitespace-nowrap">{lead.phoneNumber}</TableCell>
                            <TableCell className="py-2.5 text-xs text-[var(--muted-foreground)] truncate max-w-[200px]" title={renderPreview(messageTemplate, lead)}>
                              {renderPreview(messageTemplate, lead) || "No template"}
                            </TableCell>
                            <TableCell className="py-2.5">
                              <div className="flex items-center gap-1.5">
                                <LeadStatusIcon status={lead.status} />
                                <span className="text-xs capitalize">{lead.status}</span>
                                {((lead as any).currentStepNumber ?? 0) > 0 && (
                                  <span className="text-[10px] text-purple-600 bg-purple-50 px-1.5 py-0.5 rounded-full font-medium">
                                    Step {(lead as any).currentStepNumber}
                                  </span>
                                )}
                              </div>
                            </TableCell>
                            <TableCell className="py-2.5 text-xs">
                              <span className={`truncate max-w-[160px] block ${lead.status === 'failed' ? 'text-red-600 font-medium' : 'text-[var(--muted-foreground)]'}`}>
                                {lead.status === 'failed'   ? (lead.errorMessage || 'Failed to send') :
                                 lead.status === 'sent'     ? (((lead as any).currentStepNumber ?? 0) > 0 ? `Follow-up ${(lead as any).currentStepNumber} sent` : 'Delivered') :
                                 lead.status === 'replied'  ? 'Lead replied ✓' :
                                 lead.status === 'sending'  ? 'Sending...' :
                                 lead.status === 'queued'   ? 'In queue' :
                                 'Awaiting send'}
                              </span>
                            </TableCell>
                            <TableCell className="py-2.5 text-right">
                              <div className="flex items-center justify-end gap-1">
                                <Button size="icon" variant="ghost" className="h-7 w-7 text-blue-600 hover:text-blue-700 hover:bg-blue-50" onClick={(e) => { e.stopPropagation(); handleSingleRun(lead); }} title="Send Message" disabled={sendingLeadId === lead.id}>
                                  {sendingLeadId === lead.id ? <Loader2 size={12} className="animate-spin" /> : <Send size={12} />}
                                </Button>
                                <Button size="icon" variant="ghost" className="h-7 w-7 text-red-600 hover:text-red-700 hover:bg-red-50" onClick={(e) => { e.stopPropagation(); handleDeleteLead(lead.id); }} title="Delete Lead">
                                  <Trash2 size={12} />
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>

                  {/* Pagination */}
                  <div className="flex items-center justify-between px-6 py-3 shrink-0 bg-white border-t border-gray-100">
                    <span className="text-[13px] text-gray-500 font-medium">
                      {filteredLeads.length > 0 ? `${(currentPage - 1) * 10 + 1}–${Math.min(currentPage * 10, filteredLeads.length)} of ${filteredLeads.length}` : "0 leads"}
                    </span>
                    <div className="flex items-center gap-2">
                      <Button variant="outline" size="sm" disabled={currentPage === 1} onClick={() => setCurrentPage(p => Math.max(1, p - 1))}>Previous</Button>
                      <Button variant="outline" size="sm" disabled={currentPage >= Math.ceil(filteredLeads.length / 10)} onClick={() => setCurrentPage(p => p + 1)}>Next</Button>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {/* Bulk Action Bar */}
          <div className={`absolute bottom-0 left-0 right-0 bg-[var(--card)] border-t border-[var(--border)] px-6 py-4 z-30 flex justify-between items-center transition-transform duration-300 ${selectedLeads.length > 0 ? "translate-y-0 shadow-[0_-4px_24px_rgba(0,0,0,0.1)]" : "translate-y-full pointer-events-none"}`}>
            <div className="text-sm font-semibold text-[var(--foreground)]">
              {selectedLeads.length} Lead{selectedLeads.length === 1 ? "" : "s"} Selected
            </div>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" onClick={handleBulkRetry} disabled={bulkActionLoading}>
                {bulkActionLoading ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} className="mr-1.5" />} Retry All
              </Button>
              <Button size="sm" variant="destructive" onClick={handleBulkDelete} disabled={bulkActionLoading}>
                {bulkActionLoading ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} className="mr-1.5" />} Delete
              </Button>
            </div>
          </div>
        </div>

        {/* ═══════════════════════════════════════════════════════════ */}
        {/* RIGHT CANVAS — Phone mockup (compose) + Terminal (running) */}
        <div className={`shrink-0 bg-white rounded-xl border border-[var(--border)] shadow-[0_2px_8px_rgba(0,0,0,0.04)] transition-all duration-500 ease-in-out flex flex-col items-center justify-center relative ${showCanvas ? 'w-[50%] opacity-100 ml-2' : 'w-0 opacity-0 overflow-hidden border-0 ml-0'}`}>

          {/* State 1: Drafting / Compose (Phone mockup) */}
          <div className={`absolute flex items-center justify-center w-full h-full p-4 transition-all duration-700 ease-[cubic-bezier(0.23,1,0.32,1)] ${isRunning ? 'scale-[0.8] opacity-0 pointer-events-none translate-y-12' : 'scale-100 opacity-100 translate-y-0'}`}>
            <div className="flex flex-col items-center">

              {/* Step pill tabs above phone */}
              {steps.length > 1 && (
                <div className="flex items-center gap-1.5 mb-4 flex-wrap justify-center">
                  {steps.map((s, i) => (
                    <button
                      key={i}
                      onClick={() => setActivePreviewStep(i)}
                      className={`px-3 py-1 rounded-full text-xs font-semibold transition-all duration-200 border ${
                        activePreviewStep === i
                          ? i === 0
                            ? 'bg-blue-600 text-white border-blue-600 shadow-md'
                            : 'bg-purple-600 text-white border-purple-600 shadow-md'
                          : 'bg-white text-[#4b5563] border-[#e5e3df] hover:border-blue-300 hover:text-blue-600'
                      }`}
                    >
                      {i === 0 ? 'Initial' : `Follow-up ${i}`}
                    </button>
                  ))}
                </div>
              )}

              <div className="relative w-[320px] h-[640px] bg-[#E5DDD5] rounded-[3rem] border-[8px] border-[#1f2937] overflow-hidden flex flex-col shadow-2xl">
                {/* Notch */}
                <div className="absolute top-0 inset-x-0 h-6 bg-[#1f2937] rounded-b-xl w-32 mx-auto z-20"></div>

                {/* WA Header */}
                <div className="bg-[#075e54] text-white p-4 pt-10 flex items-center gap-3 z-10">
                  <div className="w-8 h-8 bg-white/20 rounded-full flex items-center justify-center flex-shrink-0">
                    <span className="text-sm">B</span>
                  </div>
                  <div className="font-semibold text-sm truncate">{previewLead?.businessName || "Sample Business"}</div>
                </div>

                {/* WA Chat Body */}
                <div className="flex-1 overflow-y-auto p-4 space-y-3 pb-20 bg-[#E5DDD5] relative">
                  <div className="absolute inset-0 bg-white/40 pointer-events-none"></div>
                  {steps.map((s, i) => (
                    <div
                      key={i}
                      onClick={() => setActivePreviewStep(i)}
                      className={`bg-[#E7FFDB] text-[#111111] p-2.5 pb-1.5 rounded-xl rounded-tr-none text-[14px] self-end max-w-[85%] ml-auto whitespace-pre-wrap leading-snug relative shadow-[0_1px_0.5px_rgba(0,0,0,0.13)] z-10 flex flex-col cursor-pointer transition-all ${
                        activePreviewStep === i ? 'ring-2 ring-blue-400 ring-offset-1' : 'opacity-70 hover:opacity-90'
                      }`}
                    >
                      {i > 0 && (
                        <div className="text-[10px] text-[#667781] mb-1 font-medium">↩ Follow-up {i} · after {s.delayHours}h</div>
                      )}
                      <div>{renderPreview(s.messageTemplate, previewLead) || <span className="text-black/40 italic">Type a message...</span>}</div>
                      <div className="flex items-center justify-end gap-1 mt-1 -mr-0.5">
                        <span className="text-[11px] text-[#667781]">10:42 AM</span>
                        <svg viewBox="0 0 16 15" width="16" height="15" className="text-[#53bdeb] fill-current">
                          <path d="M15.01 3.316l-.478-.372a.365.365 0 0 0-.51.063L8.666 9.879a.32.32 0 0 1-.484.033l-.358-.325a.319.319 0 0 0-.484.032l-.378.483a.418.418 0 0 0 .036.541l1.32 1.266c.143.14.361.125.484-.033l6.272-8.048a.366.366 0 0 0-.064-.512zm-4.1 0l-.478-.372a.365.365 0 0 0-.51.063L4.566 9.879a.32.32 0 0 1-.484.033L1.891 7.769a.366.366 0 0 0-.515.006l-.423.433a.364.364 0 0 0 .006.514l3.258 3.185c.143.14.361.125.484-.033l6.272-8.048a.365.365 0 0 0-.063-.51z"></path>
                        </svg>
                      </div>
                    </div>
                  ))}
                </div>

                {/* WA Input bar */}
                <div className="bg-[#f0f0f0] p-2 flex items-center gap-2">
                  <div className="bg-white rounded-full flex-1 h-10 px-4 text-[#888] flex items-center text-sm">Message</div>
                  <div className="w-10 h-10 bg-[#128c7e] rounded-full flex items-center justify-center text-white flex-shrink-0">
                    <Send size={16} className="ml-1" />
                  </div>
                </div>
              </div>

              <div className="text-center mt-5 text-[#1f2937]/50 text-sm font-medium tracking-wide">LIVE PREVIEW</div>
            </div>
          </div>

          {/* State 2: Execution (Terminal) — shows when campaign is running */}
          <div className={`absolute w-full h-full p-10 transition-all duration-700 ease-[cubic-bezier(0.23,1,0.32,1)] delay-100 flex flex-col bg-[#09090b] ${isRunning ? 'scale-100 opacity-100 translate-y-0 pointer-events-auto' : 'scale-[1.1] opacity-0 pointer-events-none translate-y-8'}`}>

            <div className="flex items-center justify-between mb-6">
              <div>
                <h2 className="text-2xl font-bold text-white tracking-tight flex items-center gap-3">
                  <span className="w-3 h-3 rounded-full bg-[#3b82f6] animate-pulse"></span>
                  Execution Terminal
                </h2>
                <p className="text-[#a1a1aa] mt-1 text-sm">Deploying messages to {leads.length} leads</p>
              </div>
              <div className="bg-[#18181b] border border-[#27272a] rounded-xl p-3 flex gap-6">
                <div className="text-center">
                  <div className="text-[10px] uppercase text-[#a1a1aa] font-semibold tracking-wider">Sent</div>
                  <div className="text-xl font-bold text-[#10b981]">{leadStats?.sent || 0}</div>
                </div>
                <div className="text-center">
                  <div className="text-[10px] uppercase text-[#a1a1aa] font-semibold tracking-wider">Queued</div>
                  <div className="text-xl font-bold text-[#f59e0b]">{leadStats?.queued || 0}</div>
                </div>
                <div className="text-center">
                  <div className="text-[10px] uppercase text-[#a1a1aa] font-semibold tracking-wider">Failed</div>
                  <div className="text-xl font-bold text-[#ef4444]">{leadStats?.failed || 0}</div>
                </div>
              </div>
            </div>

            {/* Progress bar */}
            <div className="mb-6">
              <div className="flex justify-between text-xs text-[#a1a1aa] mb-1.5 font-mono">
                <span>Progress</span>
                <span>{leads.length > 0 ? Math.round(((leadStats?.sent || 0) / leads.length) * 100) : 0}%</span>
              </div>
              <div className="h-2 w-full bg-[#18181b] rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-[#2563eb] to-[#3b82f6] transition-all duration-1000 ease-out"
                  style={{ width: `${leads.length > 0 ? Math.round(((leadStats?.sent || 0) / leads.length) * 100) : 0}%` }}
                />
              </div>
            </div>

            {/* Terminal log */}
            <div className="flex-1 bg-[#18181b] border border-[#27272a] rounded-2xl overflow-hidden flex flex-col">
              <div className="flex items-center gap-2 p-3 border-b border-[#27272a] bg-[#09090b]/50">
                <Terminal size={13} className="text-[#a1a1aa]" />
                <span className="text-xs font-mono text-[#a1a1aa]">worker-output.log</span>
              </div>
              <div className="flex-1 overflow-y-auto p-4 space-y-1 font-mono text-xs">
                {leads.slice(0, 100).map((lead, i) => {
                  if (lead.status === "pending") return null;
                  let statusColor = "text-[#71717a]";
                  let pulseGlow = "";
                  if (lead.status === "sent")    statusColor = "text-[#10b981]";
                  if (lead.status === "sending") { statusColor = "text-[#3b82f6]"; pulseGlow = "bg-[#3b82f6]/10 animate-pulse"; }
                  if (lead.status === "failed")  statusColor = "text-[#ef4444]";
                  if (lead.status === "queued")  statusColor = "text-[#f59e0b]";
                  if (lead.status === "replied") statusColor = "text-[#a855f7]";
                  return (
                    <div key={`${lead.id}-${i}`} className={`flex items-start gap-3 p-1.5 rounded transition-colors ${pulseGlow}`}>
                      <span className="text-[#52525b] w-14 flex-shrink-0 text-[10px]">{new Date(lead.lastSentAt || Date.now()).toLocaleTimeString([], {hour12: false})}</span>
                      <span className={`w-16 uppercase font-bold tracking-wider text-[10px] ${statusColor}`}>[{lead.status}]</span>
                      <span className="text-[#e4e4e7] truncate flex-1">
                        &lt;{lead.businessName}&gt; {lead.phoneNumber}
                        {((lead as any).currentStepNumber ?? 0) > 0 && (
                          <span className="ml-2 text-[#a855f7] text-[9px]">Step {(lead as any).currentStepNumber}</span>
                        )}
                      </span>
                    </div>
                  );
                })}
                {leads.filter(l => l.status !== "pending").length === 0 && (
                  <div className="text-[#71717a] p-4 text-center">Awaiting jobs...</div>
                )}
              </div>
            </div>
          </div>

        </div>

      </div>
    </>
  );
}
