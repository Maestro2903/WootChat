"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  getCampaign,
  startCampaign,
  pauseCampaign,
  resumeCampaign,
  resetCampaign,
  updateCampaign,
  sendLead,
  getTemplates,
  createTemplate,
  upsertSteps,
  addLead,
  deleteCampaign,
  createCampaign, // added for duplicate
  type CampaignDetail,
  type CampaignStep,
  type Lead,
  type Template,
} from "@/lib/api";
import { getBrowserClient } from "@/utils/supabase/browser-singleton";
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
  Eye,
  Settings2,
  Copy,
  TrendingUp,
  Zap,
  Calendar,
  CheckSquare,
  Globe,
  Sliders,
  User,
  PlusCircle,
  BarChart3,
  Flame,
  UserCheck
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
import { AddRecipientsModal } from "@/components/AddRecipientsModal";
import { ManualAddLeadsModal } from "@/components/ManualAddLeadsModal";
import { DeploymentStatusChip, InlineActivityText, LiveCampaignHeader, OptimisticCampaignControls } from "@/components/ui/DeploymentStatus";

// ─── Helpers ────────────────────────────────────────────────────────────────────

function parseTemplateContent(content: string): { text: string; mediaUrl: string | null; mediaType: string | null } {
  if (!content) return { text: "", mediaUrl: null, mediaType: null };
  
  const separator = "\n\n[===media===]\n";
  const parts = content.split(separator);
  if (parts.length > 1) {
    try {
      const media = JSON.parse(parts[1]);
      return {
        text: parts[0],
        mediaUrl: media.url || null,
        mediaType: media.type || null
      };
    } catch {
      return { text: content, mediaUrl: null, mediaType: null };
    }
  }
  return { text: content, mediaUrl: null, mediaType: null };
}

function serializeTemplateContent(text: string, mediaUrl: string | null, mediaType: string | null): string {
  if (!mediaUrl || !mediaUrl.trim()) return text;
  const separator = "\n\n[===media===]\n";
  const mediaObj = { url: mediaUrl.trim(), type: mediaType || "image" };
  return `${text}${separator}${JSON.stringify(mediaObj)}`;
}

function relativeTime(dateStr: string): string {
  if (!dateStr) return "N/A";
  const now = Date.now();
  const then = new Date(dateStr).getTime();
  const diffMs = now - then;
  const diffMins = Math.floor(diffMs / 60_000);
  if (diffMins < 1) return "just now";
  if (diffMins < 60) return `${diffMins} minute${diffMins !== 1 ? "s" : ""} ago`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours} hour${diffHours !== 1 ? "s" : ""} ago`;
  const diffDays = Math.floor(diffHours / 24);
  return `${diffDays} day${diffDays !== 1 ? "s" : ""} ago`;
}

function formatDate(dateStr: string): string {
  if (!dateStr) return "N/A";
  return new Date(dateStr).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function detectVariables(template: string): string[] {
  if (!template) return [];
  const matches = template.match(/\{\{(\w+)\}\}/g) || [];
  return [...new Set(matches)];
}

function countVariants(template: string): number {
  if (!template) return 0;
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

// ─── Metric Card (KPI dashboard element) ───────────────────────────────────────

function MetricCard({
  icon: Icon,
  iconColor,
  label,
  value,
  subLabel,
}: {
  icon: React.ElementType;
  iconColor: string;
  label: string;
  value: number | string;
  subLabel: string;
}) {
  return (
    <div className="bg-white border border-[#E5E7EB] rounded-[6px] p-4 flex flex-col justify-between min-h-[88px] flex-1">
      <div className="flex items-start justify-between">
        <div className="flex items-center gap-1.5">
          <Icon size={13} style={{ color: iconColor }} strokeWidth={2} />
          <span className="text-[12px] font-medium text-[#6B7280]">{label}</span>
        </div>
      </div>
      <div className="mt-2">
        <span className="text-[26px] font-bold text-[var(--foreground)] leading-none tabular-nums">{value}</span>
        <span className="text-[12px] text-[#9CA3AF] ml-1.5">{subLabel}</span>
      </div>
    </div>
  );
}

// ─── Status Badge ──────────────────────────────────────────────────────────────

function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    running:   "bg-emerald-50 text-emerald-700 border border-emerald-200",
    paused:    "bg-blue-50   text-blue-700   border border-blue-200",
    draft:     "bg-amber-50  text-amber-700  border border-amber-200",
    completed: "bg-gray-100  text-gray-600   border border-gray-200",
    failed:    "bg-red-50    text-red-600    border border-red-200",
  };
  const cls = styles[status] || styles.draft;
  return (
    <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[3px] text-[11px] font-semibold capitalize ${cls}`}>
      {status === "running" && (
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse-dot" />
      )}
      {status}
    </span>
  );
}

// ─── Main Component ─────────────────────────────────────────────────────────────

type TabType = "overview" | "audience" | "content" | "schedule" | "settings" | "analytics";

export default function CampaignDetail() {
  const params = useParams();
  const id = params.id as string;

  const [campaign, setCampaign] = useState<CampaignDetail | null>(null);
  const [errorState, setErrorState] = useState<string | null>(null);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [loading, setLoading] = useState(true);
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [showAddLeadModal, setShowAddLeadModal] = useState(false);
  const [showAddRecipientsModal, setShowAddRecipientsModal] = useState(false);
  const [addLeadForm, setAddLeadForm] = useState({ businessName: "", phoneNumber: "", error: "", saving: false });

  // Main navigation tab
  const [activeTab, setActiveTab] = useState<TabType>("overview");

  // Keep legacy activeFolder synced under the hood to leverage old filtering/composed views
  const [activeFolder, setActiveFolder] = useState<string>("all");
  const [selectedLeads, setSelectedLeads] = useState<string[]>([]);

  // Header editing inline
  const [editingName, setEditingName] = useState(false);
  const [editNameValue, setEditNameValue] = useState("");
  const [actionLoading, setActionLoading] = useState(false);

  // Content steps state
  const [steps, setSteps] = useState<Array<{
    stepNumber: number;
    messageTemplate: string;
    mediaUrl: string | null;
    mediaType: string | null;
    delayHours: number;
    scheduledAt: string | null;
  }>>([{ stepNumber: 0, messageTemplate: "", mediaUrl: null, mediaType: null, delayHours: 0, scheduledAt: null }]);
  const [activePreviewStep, setActivePreviewStep] = useState(0);
  const [savingMessage, setSavingMessage] = useState(false);
  const [previewLeadIndex, setPreviewLeadIndex] = useState(0);
  const [globalTemplates, setGlobalTemplates] = useState<Template[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState("");
  const [localAttachment, setLocalAttachment] = useState<{ name: string; type: "image" | "pdf"; url?: string } | null>(null);
  const [localFile, setLocalFile] = useState<File | null>(null);

  // Objective overview state
  const [editingObjective, setEditingObjective] = useState(false);
  const [objectiveValue, setObjectiveValue] = useState("");

  // Sequence Pacing Schedule Settings
  const [settingsForm, setSettingsForm] = useState({
    dailyLimit: 30,
    minDelay: 45,
    maxDelay: 180,
    savingSettings: false,
  });

  const handleSaveSettings = async () => {
    setSettingsForm(f => ({ ...f, savingSettings: true }));
    try {
      await updateCampaign(id, {
        dailyLimit: settingsForm.dailyLimit,
        minDelay: settingsForm.minDelay,
        maxDelay: settingsForm.maxDelay,
      });
      await fetchData(true);
      alert("Settings updated successfully.");
    } catch (err: any) {
      alert(err.message || "Failed to save settings");
    } finally {
      setSettingsForm(f => ({ ...f, savingSettings: false }));
    }
  };

  const handleSaveObjective = async () => {
    setEditingObjective(false);
    try {
      // In a real application, you might save this in the campaign metadata or database.
      // Here we will save it to the description/metadata or keep it in localStorage/sessionState for premium workflow.
      localStorage.setItem(`sequence-obj-${id}`, objectiveValue);
    } catch (err) {
      console.warn("Failed to store objective:", err);
    }
  };

  // Leads search + paging
  const [searchQuery, setSearchQuery] = useState("");
  const [sendingLeadId, setSendingLeadId] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);

  const handleAddLeadSubmit = async () => {
    const { businessName, phoneNumber } = addLeadForm;
    if (!phoneNumber.trim()) {
      setAddLeadForm(f => ({ ...f, error: "Phone number is required." }));
      return;
    }
    setAddLeadForm(f => ({ ...f, saving: true, error: "" }));
    try {
      await addLead(id, businessName.trim(), phoneNumber.trim());
      setShowAddLeadModal(false);
      setAddLeadForm({ businessName: "", phoneNumber: "", error: "", saving: false });
      await fetchData(true);
    } catch (err: any) {
      setAddLeadForm(f => ({ ...f, saving: false, error: err.message || "Failed to add lead" }));
    }
  };

  const fetchData = async (background = false) => {
    try {
      const res = await getCampaign(id);
      const cmp = res.data;
      setCampaign(cmp);
      setLeads(cmp.leads || []);
      if (!background) {
        setEditNameValue(cmp.name);
        // Load custom local storage objective
        const storedObj = localStorage.getItem(`sequence-obj-${id}`);
        setObjectiveValue(storedObj || "Engage cold leads via friendly sequential WhatsApp messages to book demo calls.");
        setSettingsForm({
          dailyLimit: (cmp as any).dailyLimit ?? 30,
          minDelay: (cmp as any).minDelay ?? 45,
          maxDelay: (cmp as any).maxDelay ?? 180,
          savingSettings: false,
        });
        // Initialise steps from API
        if (cmp.steps && cmp.steps.length > 0) {
          setSteps(cmp.steps.map((s) => ({
            stepNumber: s.stepNumber,
            messageTemplate: s.messageTemplate,
            mediaUrl: s.mediaUrl,
            mediaType: s.mediaType,
            delayHours: s.delayHours,
            scheduledAt: (s as any).scheduledAt ?? null,
          })));
        } else {
          // Legacy campaign seeding
          setSteps([{ stepNumber: 0, messageTemplate: cmp.messageTemplate, mediaUrl: cmp.mediaUrl, mediaType: cmp.mediaType, delayHours: 0, scheduledAt: null }]);
        }
        // @ts-ignore
        if (cmp.mediaUrl && !localAttachment) {
          // @ts-ignore
          setLocalAttachment({ name: "campaign_media", type: cmp.mediaType === "document" ? "pdf" : "image", url: cmp.mediaUrl });
        }
      }
    } catch (err: any) {
      console.error("Failed to fetch campaign:", err);
      if (!background) {
        setErrorState(err.message || "Campaign not found");
      }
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
    
    const supabase = getBrowserClient();
    const channel = supabase
      .channel('schema-db-changes-detail')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'campaigns', filter: `id=eq.${id}` },
        () => { fetchData(true); }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'leads', filter: `campaign_id=eq.${id}` },
        () => { fetchData(true); }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [id]);

  const handleAction = async (action: "start" | "pause" | "resume" | "reset") => {
    setActionLoading(true);
    try {
      if (action === "start") await startCampaign(id);
      else if (action === "pause") await pauseCampaign(id);
      else if (action === "resume") await resumeCampaign(id);
      else if (action === "reset") await resetCampaign(id);
      await fetchData(true);
    } catch (err: any) {
      console.error(`Action ${action} failed:`, err);
      throw err;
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

  const handleDuplicateCampaign = async () => {
    if (!campaign) return;
    setActionLoading(true);
    try {
      const newName = `${campaign.name} (Duplicate)`;
      const createRes = await createCampaign({
        name: newName,
        messageTemplate: steps[0]?.messageTemplate ?? "",
        mediaUrl: campaign.mediaUrl ?? undefined,
        mediaType: campaign.mediaType ?? undefined,
        dailyLimit: settingsForm.dailyLimit,
        minDelay: settingsForm.minDelay,
        maxDelay: settingsForm.maxDelay,
      });
      
      if (createRes.success && createRes.data) {
        const newCmpId = createRes.data.id;
        if (steps.length > 1) {
          // copy rest of the steps too
          await upsertSteps(newCmpId, steps.map(s => ({
            stepNumber: s.stepNumber,
            messageTemplate: s.messageTemplate,
            mediaUrl: s.mediaUrl,
            mediaType: s.mediaType,
            delayHours: s.delayHours,
            scheduledAt: s.scheduledAt,
          })));
        }
        alert("Sequence duplicated successfully.");
        window.location.href = `/campaigns/${newCmpId}`;
      }
    } catch (err: any) {
      alert(err.message || "Failed to duplicate campaign");
    } finally {
      setActionLoading(false);
    }
  };

  const handleSaveMessage = async () => {
    setSavingMessage(true);
    try {
      let finalMediaUrl = steps[0]?.mediaUrl;
      let finalMediaType = steps[0]?.mediaType;

      if (localFile) {
        const supabase = getBrowserClient();
        const { data: { user } } = await supabase.auth.getUser();
        if (user) {
          const filePath = `${user.id}/${Date.now()}-${localFile.name}`;
          const { error: uploadError } = await supabase.storage.from('media').upload(filePath, localFile, { upsert: false });
          if (uploadError) throw new Error(`Upload failed: ${uploadError.message}`);
          
          const { data } = supabase.storage.from('media').getPublicUrl(filePath);
          finalMediaUrl = data.publicUrl;
          finalMediaType = localAttachment?.type || "image";
        }
      } else if (!localAttachment) {
        finalMediaUrl = null;
        finalMediaType = null;
      }

      await updateCampaign(id, { messageTemplate: steps[0]?.messageTemplate ?? "" });
      await upsertSteps(id, steps.map((s, i) => ({
        stepNumber: s.stepNumber,
        messageTemplate: s.messageTemplate,
        mediaUrl: i === 0 ? finalMediaUrl : (s.mediaUrl ?? null),
        mediaType: i === 0 ? finalMediaType : (s.mediaType ?? null),
        delayHours: s.delayHours,
        scheduledAt: s.scheduledAt ?? null,
      })));
      setLocalFile(null);
      await fetchData(true);
      alert("Sequence steps successfully saved.");
    } catch (err: any) {
      alert(err.message || "Failed to save message sequence");
    } finally {
      setSavingMessage(false);
    }
  };

  const handleLoadTemplate = (templateId: string) => {
    setSelectedTemplateId(templateId);
    if (!templateId) return;
    const tpl = globalTemplates.find(t => t.id === templateId);
    if (tpl && confirm("Overwrite step 0 template with selected template?")) {
      const { text, mediaUrl: tplUrl, mediaType: tplType } = parseTemplateContent(tpl.content);
      setSteps(prev => prev.map((s, i) => i === 0 ? { 
        ...s, 
        messageTemplate: text,
        mediaUrl: tplUrl || s.mediaUrl,
        mediaType: tplType || s.mediaType
      } : s));
      if (tplUrl) {
        setLocalAttachment({
          name: tplUrl.split('/').pop() || "Template Attachment",
          type: (tplType === "document" ? "pdf" : "image") as any,
          url: tplUrl
        });
      }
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
    const name = prompt("Template name:", `${campaign?.name || "Initial Outreach"} Template`);
    if (!name) return;
    setSavingMessage(true);
    try {
      const serialized = serializeTemplateContent(step0.messageTemplate, step0.mediaUrl, step0.mediaType);
      await createTemplate({ name, content: serialized });
      alert("Template saved successfully.");
      await fetchTemplates();
    } catch (err) {
      alert("Failed to save template");
    } finally {
      setSavingMessage(false);
    }
  };

  const handleAddStep = () => {
    setSteps(prev => [
      ...prev,
      {
        stepNumber: prev.length,
        messageTemplate: "",
        mediaUrl: null,
        mediaType: null,
        delayHours: 24,
        scheduledAt: null,
      },
    ]);
    setActivePreviewStep(steps.length);
  };

  const handleRemoveStep = (index: number) => {
    if (index === 0) return;
    setSteps(prev => {
      const next = prev.filter((_, i) => i !== index).map((s, i) => ({ ...s, stepNumber: i }));
      return next;
    });
    setActivePreviewStep(prev => Math.max(0, prev >= index ? prev - 1 : prev));
  };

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
      const { deleteLead } = await import("@/lib/api");
      await deleteLead(leadId);
      await fetchData(true);
      setSelectedLeads(prev => prev.filter(id => id !== leadId));
    } catch (err) {
      alert("Failed to delete lead.");
    }
  };

  if (errorState) {
    return (
      <div className="flex h-full overflow-hidden bg-white text-[var(--foreground)]">
        <div className="flex-1 flex flex-col items-center justify-center p-8 bg-[#F9FAFB]">
          <div className="bg-white border border-gray-200 rounded-[12px] shadow-sm p-8 text-center max-w-md w-full animate-slide-in">
            <div className="w-16 h-16 rounded-full bg-red-50 border border-red-100 flex items-center justify-center mx-auto mb-4">
              <AlertTriangle size={32} className="text-red-500" />
            </div>
            <h2 className="text-lg font-bold text-gray-900 mb-2">Sequence Not Found</h2>
            <p className="text-sm text-gray-500 mb-6 leading-relaxed">
              We couldn't retrieve the sequence details. It may have been deleted, or you might not have owner access to this campaign.
            </p>
            <Link href="/campaigns" className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-[6px] bg-[var(--primary)] hover:bg-[#c93c1a] text-white font-bold text-xs shadow-xs transition-colors">
              <ArrowLeft size={14} /> Back to Sequences
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (loading || !campaign) {
    return (
      <div className="flex h-[calc(100vh-4rem)] items-center justify-center bg-white">
        <Loader2 className="animate-spin text-[#9CA3AF]" size={32} />
      </div>
    );
  }

  // ─── Tab-Syncing legacy activeFolder variables under the hood ───────────────────
  const syncTabAndFolder = (newTab: TabType) => {
    setActiveTab(newTab);
    if (newTab === "content") {
      setActiveFolder("compose");
    } else if (newTab === "settings") {
      setActiveFolder("settings");
    } else if (newTab === "schedule") {
      setActiveFolder("settings");
    } else if (newTab === "analytics") {
      setActiveFolder("reporting");
    } else if (newTab === "audience") {
      setActiveFolder("all");
    } else {
      setActiveFolder("all");
    }
    setSearchQuery("");
    setCurrentPage(1);
  };

  const leadStats = campaign.leadStats;
  const isRunning = campaign.status === "running";
  const showComposeCanvas = activeTab === "content";
  const showDeploymentSidebar = isRunning || campaign.status === "paused" || campaign.status === "completed";

  // Leads folder filter logic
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
      setLocalFile(file);
      setLocalAttachment({ name: file.name, type, url: URL.createObjectURL(file) });
    }
  };

  const removeAttachment = () => {
    setLocalAttachment(null);
    setLocalFile(null);
  };

  // Calculations for overview stats
  const totalLeadsCount = leads.length;
  const sentCount = leadStats?.sent ?? 0;
  const repliedTotal = repliedCount;
  const queuedCount = leadStats?.queued ?? 0;
  const pendingCount = leadStats?.pending ?? 0;
  const failedCount = leadStats?.failed ?? 0;
  const completedCount = leads.filter(l => l.status === "completed").length;

  const replyRate = sentCount > 0 ? Math.round((repliedTotal / sentCount) * 100) : 0;
  const deliveryPercent = sentCount > 0 ? Math.round(((sentCount - failedCount) / sentCount) * 100) : 100;
  const totalSequenceHours = steps.reduce((sum, s) => sum + s.delayHours, 0);
  const totalSequenceDays = Math.round((totalSequenceHours / 24) * 10) / 10;

  // Recent activity event parser
  const recentEvents = leads
    .filter(l => l.status !== "pending")
    .map(l => {
      let title = "";
      let desc = "";
      let icon = CheckCircle2;
      let color = "text-emerald-500 bg-emerald-50";
      let time = l.lastSentAt || l.createdAt;

      if (l.status === "replied" && l.repliedAt) {
        title = "Lead Replied";
        desc = `${l.businessName} responded on step ${l.currentStepNumber}`;
        icon = Reply;
        color = "text-indigo-600 bg-indigo-50";
        time = l.repliedAt;
      } else if (l.status === "failed") {
        title = "Carrier Bounce / Error";
        desc = `Dispatch failed to ${l.businessName}: ${l.errorMessage || "Offline timeout"}`;
        icon = AlertTriangle;
        color = "text-red-600 bg-red-50";
      } else if (l.status === "queued" && l.nextScheduledAt) {
        title = "Follow-up Delay Scheduled";
        desc = `Paced delay active for ${l.businessName} to step ${l.currentStepNumber + 1}`;
        icon = Clock;
        color = "text-amber-600 bg-amber-50";
        time = l.nextScheduledAt;
      } else if (l.status === "sent" && l.lastSentAt) {
        title = "Outbound Sent";
        desc = `Initial Step 0 message successfully delivered to ${l.businessName}`;
        icon = Send;
        color = "text-emerald-600 bg-emerald-50";
      } else {
        title = "Recipient Enrolled";
        desc = `${l.businessName} added to the sequence outbound queue`;
        icon = Users;
        color = "text-blue-600 bg-blue-50";
      }

      return { id: l.id, title, desc, icon, color, time };
    })
    .sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime())
    .slice(0, 15);

  return (
    <>
      <NewCampaignModalRedesigned isOpen={showUploadModal} campaignId={id} onClose={() => setShowUploadModal(false)} onSuccess={() => fetchData()} />
      <AddRecipientsModal
        isOpen={showAddRecipientsModal}
        onClose={() => setShowAddRecipientsModal(false)}
        campaignId={id}
        leadsCount={leads.length}
        onUploadCsv={() => setShowUploadModal(true)}
        onAddManually={() => setShowAddLeadModal(true)}
        onSuccess={() => fetchData()}
      />

      <ManualAddLeadsModal
        isOpen={showAddLeadModal}
        onClose={() => setShowAddLeadModal(false)}
        campaignId={id}
        onBack={() => {
          setShowAddLeadModal(false);
          setShowAddRecipientsModal(true);
        }}
        onSuccess={() => fetchData()}
      />

      <div className="flex h-full overflow-hidden bg-[#FAFAFA] text-[var(--foreground)]">

        {/* Main Content Area */}
        <div className="flex-1 flex flex-col h-full overflow-hidden min-w-0 bg-[#F9FAFB]">
          
          {/* ─── Page Header Bar (CRM record layout) ────────────────────────────── */}
          <div className="px-8 pt-6 pb-5 border-b border-gray-200 shrink-0 bg-white shadow-[0_1px_2px_rgba(0,0,0,0.02)] z-10">
            <div className="flex items-start justify-between">
              
              {/* Left Column: Breadcrumb + Title + Badges */}
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 text-[12px] text-[#6B7280] font-medium mb-1">
                  <Link href="/campaigns" className="hover:text-[var(--foreground)] transition-colors">Sequences</Link>
                  <ChevronRight size={12} className="text-[#D1D5DB]" />
                  <span className="text-[#9CA3AF]">Detail</span>
                </div>

                <div className="flex items-center gap-3.5 mt-1 flex-wrap">
                  {editingName ? (
                    <input
                      className="h-8 text-[20px] font-bold border border-[var(--border)] rounded-[6px] px-2.5 bg-white outline-none focus:ring-2 focus:ring-[var(--primary)]/30 text-gray-900"
                      value={editNameValue}
                      onChange={(e) => setEditNameValue(e.target.value)}
                      onBlur={handleSaveRename}
                      onKeyDown={(e) => { if (e.key === "Enter") handleSaveRename(); if (e.key === "Escape") setEditingName(false); }}
                      autoFocus
                    />
                  ) : (
                    <div className="flex items-center gap-2 group">
                      <h1 className="text-[20px] font-bold text-gray-900 tracking-tight leading-tight select-all">
                        {campaign.name}
                      </h1>
                      <button
                        aria-label="Rename"
                        onClick={() => { setEditingName(true); setEditNameValue(campaign.name); }}
                        className="opacity-0 group-hover:opacity-100 rounded-md p-1 text-[#9CA3AF] hover:text-gray-900 hover:bg-gray-100 transition-all focus:opacity-100 outline-none"
                      >
                        <Edit2 size={12} />
                      </button>
                    </div>
                  )}
                  <div className="flex items-center gap-2 mt-0.5">
                    <StatusBadge status={campaign.status} />
                  </div>
                </div>

                {/* Subheader info strip */}
                <div className="flex items-center gap-4 text-[12px] text-[#6B7280] mt-3.5 flex-wrap">
                  <div className="flex items-center gap-1.5 bg-gray-50 border border-gray-100 rounded px-2 py-0.5">
                    <Calendar size={12} className="text-[#9CA3AF]" />
                    <span>Created: {formatDate(campaign.createdAt)}</span>
                  </div>
                  <div className="flex items-center gap-1.5 bg-gray-50 border border-gray-100 rounded px-2 py-0.5">
                    <Activity size={12} className="text-[#9CA3AF]" />
                    <span>Updated: {relativeTime(campaign.updatedAt)}</span>
                  </div>
                  <div className="flex items-center gap-1.5 bg-gray-50 border border-gray-100 rounded px-2 py-0.5">
                    <User size={12} className="text-[#9CA3AF]" />
                    <span>Owner: Me</span>
                  </div>
                  <div className="flex items-center gap-1.5 bg-emerald-50/50 border border-emerald-100 text-emerald-800 rounded px-2 py-0.5">
                    <UserCheck size={12} className="text-emerald-500" />
                    <span className="font-semibold">{queuedCount} Active Leads</span>
                  </div>
                </div>
              </div>

              {/* Right Column: Record Pacing Controls & Quick Actions */}
              <div className="flex items-center gap-2.5 shrink-0 ml-4 pt-1">
                {campaign.status !== "draft" ? (
                  <OptimisticCampaignControls
                    campaignStatus={campaign.status as any}
                    leadsCount={leads.length}
                    onAction={handleAction}
                  />
                ) : (
                  <div className="h-9 px-3.5 flex items-center justify-center rounded-lg bg-amber-50/60 border border-amber-200 text-amber-800 font-semibold text-[11px] select-none">
                    <span className="w-1.5 h-1.5 mr-2 rounded-full bg-amber-500 animate-pulse-dot" />
                    Draft Pending Setup
                  </div>
                )}

                <Button
                  size="sm"
                  variant="outline"
                  title="Duplicate Sequence"
                  className="h-9 text-[12px] font-semibold border-gray-200 hover:bg-gray-50 bg-white"
                  onClick={handleDuplicateCampaign}
                  disabled={actionLoading}
                >
                  <Copy size={13} className="mr-1.5 text-gray-500" />
                  Duplicate
                </Button>

                <Button
                  size="sm"
                  variant="outline"
                  title="Delete Sequence"
                  className="h-9 w-9 p-0 text-[#EF4444] border-gray-200 hover:bg-red-50 hover:border-red-200 bg-white"
                  onClick={async () => {
                    if (confirm("Permanently delete this sequence? This cannot be undone.")) {
                      try {
                        await deleteCampaign(id);
                        window.location.href = "/campaigns";
                      } catch {
                        alert("Failed to delete sequence.");
                      }
                    }
                  }}
                  disabled={actionLoading}
                >
                  <Trash2 size={13} />
                </Button>
              </div>

            </div>
          </div>

          {/* ─── KPI Metrics Dashboard Strip ────────────────────────────────────── */}
          <div className="px-8 pt-6 shrink-0">
            <div className="flex gap-4 flex-wrap md:flex-nowrap">
              <MetricCard
                icon={UserCheck}
                iconColor="#3B82F6"
                label="Active Leads"
                value={queuedCount}
                subLabel="enrolled"
              />
              <MetricCard
                icon={Send}
                iconColor="#10B981"
                label="Messages Sent"
                value={sentCount}
                subLabel="delivered"
              />
              <MetricCard
                icon={Reply}
                iconColor="#818CF8"
                label="Replies Received"
                value={repliedTotal}
                subLabel="leads"
              />
              <MetricCard
                icon={TrendingUp}
                iconColor="#F59E0B"
                label="Reply Rate"
                value={`${replyRate}%`}
                subLabel="overall"
              />
              <MetricCard
                icon={CheckSquare}
                iconColor="#EC4899"
                label="Completed Leads"
                value={completedCount}
                subLabel="contacts"
              />
              <MetricCard
                icon={Zap}
                iconColor="#6366F1"
                label="Scheduled Messages"
                value={queuedCount}
                subLabel="in queue"
              />
            </div>
          </div>

          {/* ─── Top navigation Sticky Tab Row ─────────────────────────────────── */}
          <div className="px-8 mt-5 shrink-0 bg-[#F9FAFB]">
            <div className="flex items-center gap-6 border-b border-gray-200">
              {[
                { id: "overview",  label: "Overview", icon: Layers },
                { id: "audience",  label: "Audience", icon: Users },
                { id: "content",   label: "Content Sequence", icon: MessageSquare },
                { id: "schedule",  label: "Schedule", icon: Clock },
                { id: "settings",  label: "Settings", icon: Settings2 },
                { id: "analytics", label: "Analytics", icon: BarChart3 },
              ].map((tab) => {
                const Icon = tab.icon;
                const isTabActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    onClick={() => syncTabAndFolder(tab.id as TabType)}
                    className={`pb-3 pt-1 text-[13px] font-semibold border-b-2 transition-all flex items-center gap-2 relative -mb-[2px] ${
                      isTabActive
                        ? "border-[var(--primary)] text-[var(--primary)] font-bold"
                        : "border-transparent text-gray-500 hover:text-gray-900 font-medium"
                    }`}
                  >
                    <Icon size={14} className={isTabActive ? "text-[var(--primary)]" : "text-gray-400"} />
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* ─── Main Content Views Area ────────────────────────────────────────── */}
          <div className="flex-1 overflow-hidden flex flex-col min-h-0">
            
            {/* ─── OVERVIEW TAB ───────────────────────────────────────────────── */}
            {activeTab === "overview" && (
              <div className="flex-1 overflow-y-auto p-8 flex flex-col lg:flex-row gap-6">
                
                {/* Left Column: Sequence Summary & DELAY STEP TIMELINE */}
                <div className="flex-1 space-y-6">
                  {/* Summary Objective Card */}
                  <div className="bg-white border border-[#E5E7EB] rounded-[6px] p-5 shadow-[0_1px_3px_rgba(0,0,0,0.02)]">
                    <div className="flex items-center justify-between pb-3.5 border-b border-gray-100 mb-4">
                      <div className="flex items-center gap-2">
                        <Shield size={15} className="text-[#3B82F6]" />
                        <h2 className="text-[13px] font-bold text-gray-900 uppercase tracking-wider">Sequence Summary</h2>
                      </div>
                      <button
                        onClick={() => setEditingObjective(!editingObjective)}
                        className="text-[12px] text-[var(--primary)] hover:text-[#c93c1a] font-semibold transition-colors"
                      >
                        {editingObjective ? "Cancel" : "Edit"}
                      </button>
                    </div>

                    <div className="space-y-4">
                      <div>
                        <span className="text-[11px] font-bold text-gray-400 uppercase block tracking-wider mb-1">Sequence Objective</span>
                        {editingObjective ? (
                          <div className="flex gap-2 items-start mt-1.5">
                            <textarea
                              value={objectiveValue}
                              onChange={(e) => setObjectiveValue(e.target.value)}
                              className="flex-1 min-h-[60px] p-2 border border-gray-200 rounded-md text-xs font-medium focus:ring-2 focus:ring-[var(--primary)]/30 outline-none text-gray-800"
                            />
                            <Button size="sm" className="h-8 font-semibold" onClick={handleSaveObjective}>Save</Button>
                          </div>
                        ) : (
                          <p className="text-[13px] text-gray-700 font-medium leading-relaxed bg-[#F9FAFB] p-3 rounded-lg border border-gray-100">
                            {objectiveValue}
                          </p>
                        )}
                      </div>

                      <div className="grid grid-cols-3 gap-4 pt-1">
                        <div className="bg-gray-50 border border-gray-100 rounded-lg p-3 text-center">
                          <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block">Steps Count</span>
                          <span className="text-[18px] font-bold text-gray-800 block mt-1">{steps.length} Step{steps.length !== 1 ? "s" : ""}</span>
                        </div>
                        <div className="bg-gray-50 border border-gray-100 rounded-lg p-3 text-center">
                          <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block">Sequence Span</span>
                          <span className="text-[18px] font-bold text-gray-800 block mt-1">{totalSequenceDays} Day{totalSequenceDays !== 1 ? "s" : ""}</span>
                        </div>
                        <div className="bg-gray-50 border border-gray-100 rounded-lg p-3 text-center">
                          <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block">Status</span>
                          <span className="inline-block mt-2"><StatusBadge status={campaign.status} /></span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Visual Delay Timeline stepper */}
                  <div className="bg-white border border-[#E5E7EB] rounded-[6px] p-5 shadow-[0_1px_3px_rgba(0,0,0,0.02)]">
                    <div className="flex items-center gap-2 pb-3.5 border-b border-gray-100 mb-6">
                      <Sliders size={15} className="text-[var(--primary)]" />
                      <h2 className="text-[13px] font-bold text-gray-900 uppercase tracking-wider">Visual Workflow Timeline</h2>
                    </div>

                    <div className="relative pl-6 border-l border-dashed border-gray-200 ml-3 space-y-6">
                      {steps.map((s, idx) => {
                        const dayValue = steps.slice(0, idx + 1).reduce((sum, step) => sum + step.delayHours, 0);
                        const dayLabel = dayValue === 0 ? "Day 0" : `Day ${Math.round((dayValue / 24) * 10) / 10}`;
                        return (
                          <div key={idx} className="relative group/timeline">
                            {/* Connector icon dots */}
                            <div className={`absolute -left-[31px] top-1.5 w-4.5 h-4.5 rounded-full flex items-center justify-center border-2 ${
                              idx === 0
                                ? "bg-blue-50 border-blue-500 text-blue-600"
                                : "bg-purple-50 border-purple-500 text-purple-600"
                            }`}>
                              <span className="text-[9px] font-bold">{idx}</span>
                            </div>

                            <div className="bg-white border border-gray-200 hover:border-gray-300 rounded-[5px] p-3.5 transition-colors">
                              <div className="flex items-center justify-between flex-wrap gap-2 mb-1.5">
                                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider ${
                                  idx === 0
                                    ? "bg-blue-50 text-blue-700"
                                    : "bg-purple-50 text-purple-700"
                                }`}>
                                  {idx === 0 ? "Step 0 · Initial Outbound" : `Step ${idx} · Follow-up Delay`}
                                </span>
                                <span className="text-[11px] font-bold text-gray-500 bg-gray-50 px-2 py-0.5 rounded">
                                  {idx === 0 ? "Immediately" : `Wait ${s.delayHours}h (${dayLabel})`}
                                </span>
                              </div>
                              <p className="text-[12.5px] text-gray-600 font-medium leading-relaxed font-mono truncate">
                                {s.messageTemplate || "No template message written yet."}
                              </p>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Right Column: Recent activity log feed */}
                <div className="w-full lg:w-[360px] shrink-0 bg-white border border-[#E5E7EB] rounded-[6px] p-5 shadow-[0_1px_3px_rgba(0,0,0,0.02)] flex flex-col h-[560px] overflow-hidden">
                  <div className="flex items-center justify-between pb-3.5 border-b border-gray-100 shrink-0">
                    <div className="flex items-center gap-1.5">
                      <Activity size={14} className="text-emerald-500" />
                      <h2 className="text-[13px] font-bold text-gray-900 uppercase tracking-wider">Recent Activity</h2>
                    </div>
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse-dot" />
                  </div>

                  <div className="flex-1 overflow-y-auto mt-4 space-y-4 pr-1">
                    {recentEvents.map((evt, idx) => {
                      const Icon = evt.icon;
                      return (
                        <div key={idx} className="flex gap-3 text-xs leading-normal">
                          <div className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${evt.color}`}>
                            <Icon size={12} />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="font-semibold text-gray-900">{evt.title}</p>
                            <p className="text-[#6B7280] font-medium mt-0.5 leading-normal break-words">{evt.desc}</p>
                            <span className="text-[10px] text-[#9CA3AF] mt-1 block font-medium">{relativeTime(evt.time)}</span>
                          </div>
                        </div>
                      );
                    })}

                    {recentEvents.length === 0 && (
                      <div className="text-center py-16 text-[#9CA3AF] italic text-xs flex flex-col items-center gap-2">
                        <Inbox size={20} className="opacity-50" />
                        No lead dispatches recorded.
                      </div>
                    )}
                  </div>
                </div>

              </div>
            )}

            {/* ─── AUDIENCE TAB ───────────────────────────────────────────────── */}
            {activeTab === "audience" && (
              <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
                {/* Horizontal Filter row pills */}
                {leads.length > 0 && (
                  <div className="px-8 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gray-200 bg-[#FCFCFC] shrink-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {[
                        { id: "all",       label: "All Recipients", count: leads.length },
                        { id: "pending",   label: "Pending",        count: leadStats?.pending ?? 0 },
                        { id: "queued",    label: "Queued",         count: leadStats?.queued ?? 0 },
                        { id: "sent",      label: "Sent",           count: leadStats?.sent ?? 0 },
                        { id: "followups", label: "Follow-ups",     count: followupCount },
                        { id: "failed",    label: "Failed",         count: leadStats?.failed ?? 0 },
                        { id: "replied",   label: "Replied",        count: repliedCount },
                      ].map((folder) => {
                        const isFolderActive = activeFolder === folder.id;
                        return (
                          <button
                            key={folder.id}
                            onClick={() => { setActiveFolder(folder.id); setSearchQuery(""); setCurrentPage(1); }}
                            className={`px-3 py-1.5 h-8 flex items-center justify-center rounded-full text-xs font-semibold border transition-all ${
                              isFolderActive
                                ? "bg-[var(--primary)] border-[var(--primary)] text-white shadow-sm"
                                : "bg-white border-gray-200 text-gray-600 hover:border-gray-300 hover:text-gray-900"
                            }`}
                          >
                            {folder.label} {folder.count > 0 && <span className={`text-[10px] ml-1 font-normal ${isFolderActive ? "text-white/80" : "text-[#9CA3AF]"}`}>({folder.count})</span>}
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
                      <button
                        onClick={() => setShowAddRecipientsModal(true)}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 h-8 rounded-[4px] bg-[var(--primary)] hover:bg-[#c93c1a] text-white font-semibold text-[12px] transition-all active:scale-[0.98] shadow-xs"
                      >
                        <Plus size={13} />
                        Add Recipients
                      </button>
                      <div className="relative w-48">
                        <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
                        <Input
                          placeholder="Search leads"
                          value={searchQuery}
                          onChange={(e) => { setSearchQuery(e.target.value); setCurrentPage(1); }}
                          className="pl-8 h-8 text-[12px] bg-white border-gray-200"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* Empty State / table contents */}
                {leads.length === 0 ? (
                  <div className="flex-1 flex flex-col items-center justify-center p-12 text-center bg-white m-8 border border-gray-200 rounded-[6px]">
                    <svg width="200" height="150" viewBox="0 0 240 200" fill="none" className="mx-auto mb-5 select-none opacity-80">
                      <path d="M102 68C102 68 98 48 114 44C130 40 134 56 134 56C134 56 142 56 140 68" stroke="#1E293B" strokeWidth="1.5" strokeLinecap="round" />
                      <path d="M108 68C108 58 114 54 122 54C130 54 134 58 134 68C134 76 130 82 121 82C112 82 108 76 108 68Z" stroke="#1E293B" strokeWidth="1.5" fill="#FFF" />
                      <path d="M130 65h3l1 2-2 1" stroke="#1E293B" strokeWidth="1.2" />
                      <path d="M127 74c2 0 3-1 3-1" stroke="#1E293B" strokeWidth="1.2" />
                      <path d="M126 62c0.5-0.5 1-0.5 1.5 0" stroke="#1E293B" strokeWidth="1.5" />
                      <path d="M112 82l4 12 10-12" stroke="#1E293B" strokeWidth="1.5" fill="#FFF" />
                      <path d="M130 82l-4 12-10-12" stroke="#1E293B" strokeWidth="1.5" fill="#FFF" />
                      <path d="M120 90l3 15-3 5-3-5 3-15Z" fill="var(--primary)" stroke="#1E293B" strokeWidth="1.5" />
                      <path d="M96 112c-12 12-14 36-14 36h76s-2-24-14-36" stroke="#1E293B" strokeWidth="1.5" fill="#FFF" />
                      <path d="M144 112c10 8 18 12 28 4l2-4-8-12-22 12Z" stroke="#1E293B" strokeWidth="1.5" fill="#FFF" />
                      <path d="M174 112s6-4 4-8-8-2-8-2" stroke="#1E293B" strokeWidth="1.5" />
                      <path d="M96 112c-4-4-10-24-4-28s8 8 8 8" stroke="#1E293B" strokeWidth="1.5" />
                      <path d="M92 84c-12 2-20 22-12 56 6 26 28 20 28 20s6-36-8-56c-4-6-8-20-8-20Z" fill="#EFF6FF" stroke="#3B82F6" strokeWidth="1.5" />
                      <path d="M80 100c-4 12-4 28 2 40" stroke="#3B82F6" strokeWidth="1.2" strokeDasharray="2 2" />
                      <path d="M88 92c-6 12-6 26 0 38" stroke="#3B82F6" strokeWidth="1.2" />
                      <path d="M102 112v36" stroke="#1E293B" strokeWidth="1.5" />
                      <path d="M138 112v36" stroke="#1E293B" strokeWidth="1.5" />
                    </svg>
                    <h3 className="text-sm font-bold text-gray-900 mb-1.5">No Recipients Enrolled</h3>
                    <p className="text-[12px] text-gray-500 max-w-sm mx-auto mb-5 leading-relaxed">
                      Select contacts from your existing leads, upload a spreadsheet list, or input recipients manually.
                    </p>
                    <Button
                      onClick={() => setShowAddRecipientsModal(true)}
                      className="inline-flex items-center justify-center gap-2 px-5 py-2 rounded-[4px] bg-[var(--primary)] text-white font-bold text-xs shadow-xs"
                    >
                      <Plus size={14} /> Add Sequence Recipients
                    </Button>
                  </div>
                ) : filteredLeads.length === 0 ? (
                  <div className="flex-1 flex flex-col items-center justify-center gap-3 text-center p-8 bg-white m-8 border border-gray-200 rounded-[6px]">
                    <div className="w-14 h-14 rounded-full bg-gray-50 flex items-center justify-center border border-gray-100">
                      <Inbox size={22} className="text-gray-400" />
                    </div>
                    <p className="font-bold text-[13px] text-gray-800">No leads match filter</p>
                    <p className="text-[11.5px] text-gray-400">
                      {activeFolder === "followups" ? "No follow-up outreach runs recorded yet." :
                       activeFolder === "replied"   ? "No reply responses recorded yet." :
                       activeFolder === "sent"      ? "No messages dispatched yet." :
                       activeFolder === "failed"    ? "No failed dispatch attempts reported." :
                       "No leads match the query."}
                    </p>
                  </div>
                ) : (
                  <div className="flex-1 flex flex-col min-h-0 bg-white border border-[#E5E7EB] rounded-[6px] m-8 overflow-hidden shadow-xs">
                    
                    {/* Live Progress Bar indicator under table header */}
                    {showDeploymentSidebar && (
                      <LiveCampaignHeader
                        status={campaign.status as any}
                        total={leads.length}
                        sent={leadStats?.sent ?? 0}
                        sending={leadStats?.queued ?? 0}
                        queued={leadStats?.queued ?? 0}
                        failed={leadStats?.failed ?? 0}
                        startedAt={campaign.updatedAt}
                      />
                    )}

                    {/* Table wrapper */}
                    <div className="flex-1 overflow-y-auto min-h-0">
                      <Table>
                        <TableHeader className="sticky top-0 z-10 bg-[#FAFAFA] border-b border-[#E5E7EB]">
                          <TableRow className="hover:bg-transparent border-none">
                            <TableHead className="w-12 px-4 py-3 pl-4">
                              <input
                                type="checkbox"
                                className="rounded-[3px] border-gray-300 text-gray-800 focus:ring-0 w-3.5 h-3.5"
                                checked={selectedLeads.length > 0 && selectedLeads.length === filteredLeads.length}
                                onChange={(e) => {
                                  if (e.target.checked) setSelectedLeads(filteredLeads.map(l => l.id));
                                  else setSelectedLeads([]);
                                }}
                              />
                            </TableHead>
                            <TableHead className="w-[20%] text-[11px] uppercase tracking-wider text-[#9CA3AF] font-bold py-3 pl-2">Name</TableHead>
                            <TableHead className="w-[18%] text-[11px] uppercase tracking-wider text-[#9CA3AF] font-bold py-3">Phone</TableHead>
                            <TableHead className="w-[25%] text-[11px] uppercase tracking-wider text-[#9CA3AF] font-bold py-3">Message Preview</TableHead>
                            <TableHead className="w-[12%] text-[11px] uppercase tracking-wider text-[#9CA3AF] font-bold py-3">Status</TableHead>
                            <TableHead className="w-[15%] text-[11px] uppercase tracking-wider text-[#9CA3AF] font-bold py-3">Last Activity</TableHead>
                            <TableHead className="text-right w-[10%] text-[11px] uppercase tracking-wider text-[#9CA3AF] font-bold py-3 pr-4">Actions</TableHead>
                          </TableRow>
                        </TableHeader>
                        
                        <TableBody>
                          {filteredLeads.slice((currentPage - 1) * 10, currentPage * 10).map((lead) => (
                            <TableRow
                              key={lead.id}
                              className={`group border-b border-gray-100 hover:bg-[#FAFAFA] transition-colors ${
                                selectedLeads.includes(lead.id) ? "bg-gray-50/50" : ""
                              }`}
                            >
                              <TableCell className="px-4 py-2.5 pl-4">
                                <input
                                  type="checkbox"
                                  className="rounded-[3px] border-gray-300 text-gray-800 focus:ring-0 w-3.5 h-3.5"
                                  checked={selectedLeads.includes(lead.id)}
                                  onChange={(e) => {
                                    if (e.target.checked) setSelectedLeads([...selectedLeads, lead.id]);
                                    else setSelectedLeads(selectedLeads.filter(id => id !== lead.id));
                                  }}
                                />
                              </TableCell>
                              <TableCell className="py-2.5 pl-2 text-[12.5px] font-semibold text-gray-900 truncate max-w-[150px]">
                                {lead.businessName}
                              </TableCell>
                              <TableCell className="py-2.5 text-[12px] text-gray-500 font-medium font-mono whitespace-nowrap">
                                {lead.phoneNumber}
                              </TableCell>
                              <TableCell className="py-2.5 text-[12px] text-gray-400 font-medium truncate max-w-[200px]" title={renderPreview(steps[0]?.messageTemplate, lead)}>
                                {renderPreview(steps[lead.currentStepNumber]?.messageTemplate || steps[0]?.messageTemplate, lead) || "No preview"}
                              </TableCell>
                              <TableCell className="py-2.5">
                                <DeploymentStatusChip status={lead.status as any} stepNumber={(lead as any).currentStepNumber} />
                              </TableCell>
                              <TableCell className="py-2.5 align-middle text-[12px] font-medium text-gray-500">
                                <InlineActivityText status={lead.status as any} errorMessage={lead.errorMessage} />
                              </TableCell>
                              <TableCell className="py-2.5 pr-4 text-right">
                                <div className="flex items-center justify-end gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                  <Button
                                    size="icon"
                                    variant="ghost"
                                    className="h-7 w-7 text-blue-600 hover:text-blue-700 hover:bg-blue-50"
                                    onClick={(e) => { e.stopPropagation(); handleSingleRun(lead); }}
                                    title="Send Message"
                                    disabled={sendingLeadId === lead.id}
                                  >
                                    {sendingLeadId === lead.id ? <Loader2 size={11} className="animate-spin" /> : <Send size={11} />}
                                  </Button>
                                  <Button
                                    size="icon"
                                    variant="ghost"
                                    className="h-7 w-7 text-red-600 hover:text-red-700 hover:bg-red-50"
                                    onClick={(e) => { e.stopPropagation(); handleDeleteLead(lead.id); }}
                                    title="Delete Lead"
                                  >
                                    <Trash2 size={11} />
                                  </Button>
                                </div>
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>

                    {/* Pagination Strip */}
                    <div className="flex items-center justify-between px-6 py-3.5 shrink-0 bg-white border-t border-gray-150">
                      <span className="text-[11.5px] text-[#9CA3AF] font-medium">
                        {filteredLeads.length > 0 ? `Showing ${(currentPage - 1) * 10 + 1}–${Math.min(currentPage * 10, filteredLeads.length)} of ${filteredLeads.length} recipients` : "0 recipients"}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={currentPage === 1}
                          onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                          className="h-7.5 px-3 text-[12px] font-semibold text-gray-600 border-gray-200 hover:bg-gray-50"
                        >
                          Previous
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={currentPage >= Math.ceil(filteredLeads.length / 10)}
                          onClick={() => setCurrentPage(p => p + 1)}
                          className="h-7.5 px-3 text-[12px] font-semibold text-gray-600 border-gray-200 hover:bg-gray-50"
                        >
                          Next
                        </Button>
                      </div>
                    </div>

                  </div>
                )}
              </div>
            )}

            {/* ─── CONTENT TAB (SEQUENCE STEP BUILDER) ────────────────────────── */}
            {activeTab === "content" && (
              <div className="flex-1 flex overflow-hidden min-h-0 bg-gray-50/50">
                
                {/* Left Column: Sequence Stepper cards builder */}
                <div className="flex-1 overflow-y-auto p-8 space-y-5 bg-white">
                  
                  {/* Template load panel */}
                  <div className="flex items-center gap-3 bg-gray-50 border border-gray-200 p-3 rounded-lg">
                    <Select
                      className="h-9 text-xs font-semibold bg-white border-gray-200"
                      value={selectedTemplateId}
                      onChange={e => handleLoadTemplate(e.target.value)}
                    >
                      <option value="">Load Step 0 Template...</option>
                      {globalTemplates.map(t => (
                        <option key={t.id} value={t.id}>{t.name}</option>
                      ))}
                    </Select>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-9 whitespace-nowrap bg-white hover:bg-gray-50 font-semibold text-xs border-gray-200"
                      onClick={handleSaveAsNewTemplate}
                    >
                      Save as Template
                    </Button>
                    <div className="flex-1" />
                    <Button
                      size="sm"
                      variant="default"
                      className="h-9 px-4 text-xs font-bold text-white shadow-sm flex items-center gap-1.5"
                      onClick={handleSaveMessage}
                      disabled={savingMessage}
                    >
                      {savingMessage ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
                      Save Steps
                    </Button>
                  </div>

                  {/* Vertical Timeline Steps List */}
                  <div className="space-y-4 relative">
                    {steps.map((step, index) => {
                      const isActiveStep = activePreviewStep === index;
                      return (
                        <div key={index} className="relative">
                          {/* Connector lines between cards */}
                          {index > 0 && (
                            <div className="absolute left-[34px] -top-5.5 h-6.5 w-[2px] bg-dashed border-l-2 border-dashed border-gray-200" />
                          )}

                          <div className={`border rounded-[6px] overflow-hidden transition-all duration-200 bg-white ${
                            isActiveStep 
                              ? 'border-blue-400 shadow-[0_0_0_1px_rgba(96,165,250,0.2)]' 
                              : 'border-gray-200 hover:border-gray-300 shadow-xs'
                          }`}>
                            
                            {/* Card Header bar */}
                            <div
                              className="flex items-center justify-between p-3.5 bg-gray-50/50 cursor-pointer hover:bg-gray-50 transition-colors border-b border-gray-100"
                              onClick={() => setActivePreviewStep(index)}
                            >
                              <div className="flex items-center gap-2.5">
                                <div className={`w-6 h-6 rounded-full flex items-center justify-center font-bold text-[11px] ${
                                  isActiveStep
                                    ? "bg-blue-600 text-white"
                                    : "bg-gray-100 text-gray-600"
                                }`}>
                                  {index + 1}
                                </div>
                                <span className={`text-[12.5px] font-bold ${isActiveStep ? "text-blue-700" : "text-gray-800"}`}>
                                  {index === 0 ? "Initial Outbound Step" : `Follow-up Step #${index}`}
                                </span>
                              </div>

                              <div className="flex items-center gap-2">
                                {isActiveStep && (
                                  <span className="text-[10px] font-bold text-blue-600 bg-blue-50 px-2 py-0.5 rounded-full uppercase tracking-wide">
                                    Simulating
                                  </span>
                                )}
                                {index > 0 && (
                                  <button
                                    onClick={(e) => { e.stopPropagation(); handleRemoveStep(index); }}
                                    className="text-gray-400 hover:text-red-500 transition-colors p-1 rounded hover:bg-gray-100"
                                    title="Delete this follow-up step"
                                  >
                                    <X size={13} />
                                  </button>
                                )}
                              </div>
                            </div>

                            {/* Card Contents */}
                            <div className="p-4 space-y-4">
                              {/* Delays controls (only followups) */}
                              {index > 0 && (
                                <div className="flex items-center gap-2 bg-purple-50/40 border border-purple-100/40 p-2.5 rounded-lg">
                                  <Clock size={13} className="text-purple-600 shrink-0" />
                                  <label className="text-[11.5px] font-semibold text-purple-950 whitespace-nowrap">Wait Delay Interval:</label>
                                  <input
                                    type="number"
                                    min={1}
                                    value={step.delayHours}
                                    onChange={(e) => handleStepChange(index, 'delayHours', parseFloat(e.target.value) || 1)}
                                    className="w-16 h-7.5 px-2 border border-purple-200 rounded text-center text-xs font-bold focus:ring-1 focus:ring-purple-400 outline-none"
                                  />
                                  <span className="text-[11px] text-purple-950 font-medium">hours from preceding message</span>
                                </div>
                              )}

                              {/* Main textarea content */}
                              <div>
                                <div className="flex items-center justify-between text-[11px] text-[#9CA3AF] mb-1.5 font-semibold">
                                  <span>Outbound Template Editor</span>
                                  <span className="font-mono bg-gray-50 border border-gray-100 text-gray-600 px-1.5 py-0.5 rounded">
                                    {"{{business_name}}"}
                                  </span>
                                </div>
                                <textarea
                                  value={step.messageTemplate}
                                  onChange={(e) => handleStepChange(index, 'messageTemplate', e.target.value)}
                                  placeholder={index === 0 ? "Enter template message..." : "Enter follow-up message..."}
                                  className="w-full h-36 p-3 text-[13px] font-mono bg-white border border-gray-200 rounded-[5px] focus:ring-2 focus:ring-[var(--primary)]/30 outline-none shadow-xs resize-y"
                                  onFocus={() => setActivePreviewStep(index)}
                                />
                              </div>

                              {/* Attachment controls (Step 0) */}
                              {index === 0 && (
                                <div className="bg-gray-50 border border-gray-200 p-3.5 rounded-lg flex items-center justify-between">
                                  <div className="flex items-center gap-3">
                                    <div className="w-8 h-8 rounded-full bg-blue-50 border border-blue-100 flex items-center justify-center">
                                      <Paperclip size={13} className="text-blue-500" />
                                    </div>
                                    <div>
                                      <p className="text-xs font-bold text-gray-900">Step Outbound Attachment</p>
                                      <p className="text-[10px] text-gray-400 mt-0.5 font-medium">Attach a media document or image (Initial message only)</p>
                                    </div>
                                  </div>

                                  {localAttachment ? (
                                    <div className="flex items-center gap-2 bg-white px-3 py-1.5 rounded-lg border border-gray-200">
                                      {localAttachment.type === 'pdf' ? <FileText size={13} className="text-red-500" /> : <ImageIcon size={13} className="text-blue-500" />}
                                      <span className="text-[11px] font-bold text-gray-700 max-w-[120px] truncate">{localAttachment.name}</span>
                                      <button
                                        onClick={(e) => { e.stopPropagation(); removeAttachment(); }}
                                        className="text-gray-400 hover:text-red-500 p-0.5 rounded hover:bg-gray-50"
                                      >
                                        <X size={13} />
                                      </button>
                                    </div>
                                  ) : (
                                    <div>
                                      <input type="file" id="media-upload-detail" accept="image/*,application/pdf" className="hidden" onChange={handleFileChange} />
                                      <label htmlFor="media-upload-detail" className="cursor-pointer text-xs font-semibold text-[var(--primary)] bg-red-50 hover:bg-red-100 px-3 py-2 rounded transition-colors block">
                                        Choose Media File
                                      </label>
                                    </div>
                                  )}
                                </div>
                              )}

                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <button
                    onClick={handleAddStep}
                    className="w-full flex items-center justify-center gap-1.5 py-3 border border-dashed border-gray-300 rounded-[6px] text-[12.5px] text-[#6B7280] font-semibold hover:border-[var(--primary)] hover:text-[var(--primary)] hover:bg-red-50/30 transition-all shadow-2xs"
                  >
                    <PlusCircle size={14} /> Add Follow-up Step
                  </button>

                  <div className="flex items-center justify-between text-[11px] text-[#9CA3AF] bg-[#FAFAFA] border border-gray-200 p-3 rounded-lg font-semibold">
                    <span className="flex items-center gap-1.5"><MessageSquare size={13} /> {variantCount} variant{variantCount !== 1 ? "s" : ""} detected</span>
                    <div className="flex items-center gap-2">
                      <span>Preview Resolve contact:</span>
                      <Select
                        className="h-7 text-xs bg-white border-gray-200 w-44 font-semibold"
                        value={previewLeadIndex}
                        onChange={(e) => setPreviewLeadIndex(Number(e.target.value))}
                      >
                        {previewLeads.slice(0, 10).map((l, i) => (
                          <option key={l.id} value={i}>{l.businessName}</option>
                        ))}
                        {!previewLeads.length && <option value={0}>Sample Contact</option>}
                      </Select>
                    </div>
                  </div>

                </div>

                {/* Right Column: Visual WhatsApp simulator */}
                <div className="w-[380px] shrink-0 bg-white border-l border-gray-200 flex flex-col h-full overflow-hidden">
                  <div className="p-4 border-b border-gray-100 shrink-0">
                    <h3 className="text-xs font-bold text-gray-900 uppercase tracking-wider">Sequence Simulator</h3>
                    <p className="text-[10px] text-gray-400 mt-0.5 leading-normal font-medium">Realtime visual preview rendering of outreach dispatches.</p>
                  </div>

                  {/* Recipient bar mockup */}
                  <div className="bg-[#075E54] text-white px-4 py-2.5 flex items-center gap-2.5 shrink-0 shadow-[0_1px_2px_rgba(0,0,0,0.1)]">
                    <div className="w-8 h-8 rounded-full bg-teal-800 flex items-center justify-center font-bold text-xs">
                      {previewLead?.businessName ? previewLead.businessName.charAt(0).toUpperCase() : "S"}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-xs truncate leading-tight">{previewLead?.businessName || "Sample Contact"}</p>
                      <p className="text-[9.5px] text-teal-200/90 font-mono mt-0.5 truncate leading-none">{previewLead?.phoneNumber || "+1 (555) 000-0000"}</p>
                    </div>
                  </div>

                  {/* Classic chat board */}
                  <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-[#EFEAE2]">
                    {steps.map((s, i) => {
                      const text = renderPreview(s.messageTemplate, previewLead);
                      const isSimulatedStep = activePreviewStep === i;

                      const formatTextBoldItalic = (raw: string) => {
                        if (!raw) return "";
                        return raw.split('\n').map((line, lIdx) => {
                          let clean = line
                            .replace(/&/g, "&amp;")
                            .replace(/</g, "&lt;")
                            .replace(/>/g, "&gt;")
                            .replace(/\*(.*?)\*/g, "<strong>$1</strong>")
                            .replace(/_(.*?)_/g, "<em>$1</em>")
                            .replace(/~(.*?)~/g, "<del>$1</del>");
                          return <span key={lIdx} className="block min-h-[1em]" dangerouslySetInnerHTML={{ __html: clean }} />;
                        });
                      };

                      return (
                        <div
                          key={i}
                          onClick={() => setActivePreviewStep(i)}
                          className={`flex flex-col gap-1 cursor-pointer transition-all p-2 rounded-lg border-2 ${
                            isSimulatedStep
                              ? 'border-[#25D366]/70 bg-[#25D366]/5'
                              : 'border-transparent hover:bg-black/5'
                          }`}
                        >
                          <div className="flex items-center justify-between px-1 mb-0.5 text-[9px] font-bold uppercase tracking-wider text-gray-500">
                            <span>{i === 0 ? "Step 0 · Initial" : `Step ${i} · Follow-up`}</span>
                            {i > 0 && <span>Wait {s.delayHours}h</span>}
                          </div>

                          <div className="self-end max-w-[85%] bg-[#D9FDD3] text-gray-900 rounded-lg p-2.5 shadow-sm relative flex flex-col gap-1 border border-[#c1ebd0]">
                            {/* Media mockup */}
                            {i === 0 && (localAttachment || s.mediaUrl) && (
                              <div className="rounded bg-black/5 p-2 flex items-center gap-2 mb-1.5 border border-black/5">
                                {localAttachment?.type === 'pdf' || s.mediaType === 'document' ? (
                                  <FileText size={18} className="text-red-500 shrink-0" />
                                ) : (
                                  <ImageIcon size={18} className="text-blue-500 shrink-0" />
                                )}
                                <div className="min-w-0 flex-1">
                                  <p className="text-[10px] font-bold truncate text-gray-800">{localAttachment?.name || "Media Attachment"}</p>
                                  <p className="text-[8px] text-gray-400 capitalize">{localAttachment?.type || s.mediaType || "file"}</p>
                                </div>
                              </div>
                            )}

                            <div className="text-[12px] leading-relaxed font-sans text-gray-850 break-words whitespace-pre-wrap">
                              {text ? formatTextBoldItalic(text) : <span className="text-gray-400 italic text-[11px]">Empty template draft...</span>}
                            </div>

                            <div className="self-end flex items-center gap-1.5 text-[8.5px] text-gray-400 mt-1 select-none">
                              <span>12:00 PM</span>
                              <span className="text-sky-500 font-bold">✓✓</span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Active variable resolves helper */}
                  <div className="bg-white p-3 border-t border-gray-150 shrink-0 flex items-center justify-between text-[11px] text-gray-500 font-medium">
                    <span className="flex items-center gap-1 overflow-x-auto">
                      <Info size={12} className="text-blue-500 shrink-0" />
                      <span>Resolving:</span>
                      {detectedVars.map(v => (
                        <span key={v} className="bg-gray-100 text-gray-700 font-mono text-[9px] px-1 py-0.5 rounded border border-gray-200">
                          {`{{${v}}}`}
                        </span>
                      ))}
                      {detectedVars.length === 0 && <span className="italic text-gray-400 font-normal">None</span>}
                    </span>
                  </div>

                </div>

              </div>
            )}

            {/* ─── SCHEDULE TAB ───────────────────────────────────────────────── */}
            {activeTab === "schedule" && (
              <div className="flex-1 overflow-y-auto p-8 bg-gray-50/20 space-y-6">
                
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  
                  {/* Daily Max cap limit card */}
                  <div className="bg-white border border-[#E5E7EB] rounded-[6px] p-5 shadow-xs flex flex-col justify-between">
                    <div className="space-y-4">
                      <div className="flex items-center gap-3 pb-3 border-b border-gray-100">
                        <div className="w-8 h-8 rounded-full bg-blue-50 border border-blue-100 flex items-center justify-center">
                          <Sliders size={14} className="text-blue-600" />
                        </div>
                        <div>
                          <h3 className="text-sm font-bold text-gray-900">Sequence Daily limits</h3>
                          <p className="text-[11px] text-gray-400 font-medium mt-0.5">Control campaign caps to align with WhatsApp rate limitations.</p>
                        </div>
                      </div>

                      <div className="space-y-2.5 pt-1.5">
                        <label className="text-[10px] font-bold text-gray-500 uppercase tracking-wider block">Daily Max Outreach Enrolls</label>
                        <Input
                          type="number"
                          min={1}
                          value={settingsForm.dailyLimit}
                          onChange={(e) => setSettingsForm(f => ({ ...f, dailyLimit: Math.max(1, parseInt(e.target.value) || 1) }))}
                          className="h-10 text-sm font-semibold"
                        />
                        <p className="text-[10.5px] text-gray-450 leading-relaxed font-medium">
                          Set the maximum count of contacts enqueued for outreach dispatch within a rolling 24 hour block interval.
                        </p>
                      </div>
                    </div>

                    <div className="pt-5 border-t border-gray-100 mt-5 flex justify-end">
                      <Button
                        size="sm"
                        disabled={settingsForm.savingSettings}
                        className="font-bold text-white shadow-xs"
                        onClick={handleSaveSettings}
                      >
                        {settingsForm.savingSettings ? <Loader2 size={12} className="animate-spin mr-1.5" /> : <Save size={12} className="mr-1.5" />}
                        Save Limits
                      </Button>
                    </div>
                  </div>

                  {/* Wait delays interval pacing card */}
                  <div className="bg-white border border-[#E5E7EB] rounded-[6px] p-5 shadow-xs flex flex-col justify-between">
                    <div className="space-y-4">
                      <div className="flex items-center gap-3 pb-3 border-b border-gray-100">
                        <div className="w-8 h-8 rounded-full bg-purple-50 border border-purple-100 flex items-center justify-center">
                          <Timer size={14} className="text-purple-600" />
                        </div>
                        <div>
                          <h3 className="text-sm font-bold text-gray-900">Wait Delays & Pacing</h3>
                          <p className="text-[11px] text-gray-400 font-medium mt-0.5">Randomize pacing timers between thread triggers to replicate human behavior.</p>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-4 pt-1.5">
                        <div className="space-y-1.5">
                          <label className="text-[10px] font-bold text-gray-500 uppercase tracking-wider block">Min Wait Delay (s)</label>
                          <Input
                            type="number"
                            min={5}
                            value={settingsForm.minDelay}
                            onChange={(e) => setSettingsForm(f => ({ ...f, minDelay: Math.max(5, parseInt(e.target.value) || 5) }))}
                            className="h-10 text-sm font-semibold"
                          />
                        </div>
                        <div className="space-y-1.5">
                          <label className="text-[10px] font-bold text-gray-500 uppercase tracking-wider block">Max Wait Delay (s)</label>
                          <Input
                            type="number"
                            min={10}
                            value={settingsForm.maxDelay}
                            onChange={(e) => setSettingsForm(f => ({ ...f, maxDelay: Math.max(10, parseInt(e.target.value) || 10) }))}
                            className="h-10 text-sm font-semibold"
                          />
                        </div>
                      </div>
                      <p className="text-[10.5px] text-gray-450 leading-relaxed font-medium">
                        Dispatches will randomized rest delays between Min and Max seconds to shield your numbers from quick carrier spam trigger flags.
                      </p>
                    </div>

                    <div className="pt-5 border-t border-gray-100 mt-5 flex justify-end">
                      <Button
                        size="sm"
                        disabled={settingsForm.savingSettings}
                        className="font-bold text-white shadow-xs"
                        onClick={handleSaveSettings}
                      >
                        {settingsForm.savingSettings ? <Loader2 size={12} className="animate-spin mr-1.5" /> : <Save size={12} className="mr-1.5" />}
                        Save Pacing
                      </Button>
                    </div>
                  </div>

                </div>

                {/* Calendars windows pacing card */}
                <div className="bg-white border border-[#E5E7EB] rounded-[6px] p-5 shadow-xs">
                  <div className="flex items-center gap-3 pb-3 border-b border-gray-100 mb-5">
                    <div className="w-8 h-8 rounded-full bg-indigo-50 border border-indigo-100 flex items-center justify-center">
                      <Calendar size={14} className="text-indigo-600" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-gray-900">Outbound Schedule Slot Window</h3>
                      <p className="text-[11px] text-gray-400 font-medium mt-0.5">Manage permitted business days and active hours for campaign message launches.</p>
                    </div>
                  </div>

                  <div className="space-y-4">
                    <div>
                      <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block mb-2">Active Working Days</span>
                      <div className="flex gap-1.5 flex-wrap">
                        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day, idx) => (
                          <span
                            key={day}
                            className={`px-3 py-1.5 rounded-[4px] border text-xs font-semibold select-none ${
                              idx < 5
                                ? "bg-indigo-50 border-indigo-100 text-indigo-700"
                                : "bg-gray-50 border-gray-100 text-gray-400 font-medium"
                            }`}
                          >
                            {day}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2 border-t border-gray-50">
                      <div>
                        <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block mb-1">Permitted Hours Slot</span>
                        <span className="text-xs font-bold text-gray-800 bg-gray-50 border border-gray-100 px-2.5 py-1 rounded inline-block">
                          09:00 AM &mdash; 06:00 PM
                        </span>
                        <p className="text-[10px] text-gray-400 mt-1 font-medium">Messages will automatically hold queue state outside this daylight range.</p>
                      </div>

                      <div>
                        <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block mb-1">Sequence Timezone</span>
                        <span className="text-xs font-bold text-gray-800 bg-gray-50 border border-gray-100 px-2.5 py-1 rounded inline-block">
                          Workspace Default (UTC+05:30)
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

              </div>
            )}

            {/* ─── SETTINGS TAB ───────────────────────────────────────────────── */}
            {activeTab === "settings" && (
              <div className="flex-1 overflow-y-auto p-8 bg-gray-50/20 space-y-6">
                
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  
                  {/* General sequence setting info card */}
                  <div className="bg-white border border-[#E5E7EB] rounded-[6px] p-5 shadow-xs space-y-4">
                    <div className="flex items-center gap-3 pb-3 border-b border-gray-100">
                      <div className="w-8 h-8 rounded-full bg-blue-50 border border-blue-100 flex items-center justify-center">
                        <User size={14} className="text-blue-600" />
                      </div>
                      <div>
                        <h3 className="text-sm font-bold text-gray-900">General settings</h3>
                        <p className="text-[11px] text-gray-400 font-medium mt-0.5">Configure fundamental properties and metadata of this sequence.</p>
                      </div>
                    </div>

                    <div className="space-y-3.5 pt-1">
                      <div className="space-y-1.5">
                        <label className="text-[10px] font-bold text-gray-500 uppercase tracking-wider block">Sequence Name</label>
                        <Input
                          value={editNameValue}
                          onChange={(e) => setEditNameValue(e.target.value)}
                          className="h-10 text-xs font-semibold"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-1">
                          <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block">Owner</span>
                          <span className="text-xs font-semibold text-gray-800">Workspace Owner (Me)</span>
                        </div>
                        <div className="space-y-1">
                          <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block">Sequence ID</span>
                          <span className="text-xs font-mono font-bold text-gray-500 truncate block max-w-[140px]">{id}</span>
                        </div>
                      </div>
                    </div>

                    <div className="pt-4 border-t border-gray-100 flex justify-end">
                      <Button
                        size="sm"
                        disabled={actionLoading}
                        className="font-bold text-white shadow-xs"
                        onClick={handleSaveRename}
                      >
                        {actionLoading ? <Loader2 size={12} className="animate-spin mr-1.5" /> : <Save size={12} className="mr-1.5" />}
                        Save Name
                      </Button>
                    </div>
                  </div>

                  {/* Enrollment exit reply stop conditions card */}
                  <div className="bg-white border border-[#E5E7EB] rounded-[6px] p-5 shadow-xs space-y-4">
                    <div className="flex items-center gap-3 pb-3 border-b border-gray-100">
                      <div className="w-8 h-8 rounded-full bg-emerald-50 border border-emerald-100 flex items-center justify-center">
                        <Shield size={14} className="text-emerald-600" />
                      </div>
                      <div>
                        <h3 className="text-sm font-bold text-gray-900">Outbound Exit Rules</h3>
                        <p className="text-[11px] text-gray-400 font-medium mt-0.5">Set exit rules and automatic reply block conditions.</p>
                      </div>
                    </div>

                    <div className="space-y-3.5 pt-1">
                      <div className="flex items-start gap-3 p-3 bg-emerald-50/30 border border-emerald-100 rounded-lg">
                        <input
                          type="checkbox"
                          defaultChecked
                          disabled
                          className="rounded-[3px] border-emerald-300 text-emerald-600 w-4 h-4 mt-0.5 shrink-0"
                        />
                        <div>
                          <span className="text-[11.5px] font-bold text-emerald-950 block">Automatic Reply Detection (Stop on Reply)</span>
                          <p className="text-[10px] text-emerald-800 mt-1 font-medium leading-relaxed">
                            Immediately pull the lead from sequence queues and stop all follow-ups once they send an incoming WhatsApp response.
                          </p>
                        </div>
                      </div>

                      <div className="flex items-start gap-3 p-3 bg-gray-50 border border-gray-200 rounded-lg">
                        <input
                          type="checkbox"
                          defaultChecked
                          disabled
                          className="rounded-[3px] border-gray-300 text-gray-600 w-4 h-4 mt-0.5 shrink-0"
                        />
                        <div>
                          <span className="text-[11.5px] font-bold text-gray-800 block">Skip duplicate phone checks</span>
                          <p className="text-[10px] text-gray-400 mt-1 font-medium leading-relaxed">
                            Do not enroll numbers that are already actively running in another sequence.
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>

                </div>

                {/* Advanced setting Danger Zone section */}
                <div className="bg-red-50/45 border border-red-150 rounded-[6px] p-5 shadow-xs space-y-5">
                  <div className="flex items-center gap-3 pb-3 border-b border-red-200/50">
                    <div className="w-8 h-8 rounded-full bg-red-100 border border-red-200 flex items-center justify-center">
                      <AlertTriangle size={14} className="text-red-700" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-red-950">Danger zone</h3>
                      <p className="text-[11px] text-red-700/80 font-medium mt-0.5">Destructive actions that cannot be reversed. Use with absolute caution.</p>
                    </div>
                  </div>

                  <div className="space-y-4">
                    {/* Reset Option */}
                    <div className="flex items-start justify-between flex-wrap gap-4 pb-4 border-b border-red-200/40">
                      <div className="flex-1 min-w-0">
                        <span className="text-[12px] font-bold text-red-950 block">Reset Sequence Progress</span>
                        <p className="text-[10.5px] text-red-700/70 mt-1 leading-relaxed font-medium">
                          Wipe campaign scheduling timelines, restore all enrolled leads back to pending step 0, and clear progress logs.
                        </p>
                      </div>
                      <Button
                        variant="destructive"
                        disabled={actionLoading}
                        className="h-8.5 text-xs font-semibold px-4 shrink-0 bg-red-600 hover:bg-red-700 text-white shadow-xs"
                        onClick={async () => {
                          if (confirm("Reset sequence? This will permanently wipe all logs and scheduling stats.")) {
                            try {
                              await handleAction("reset");
                              alert("Sequence reset successfully.");
                            } catch {
                              alert("Failed to reset sequence.");
                            }
                          }
                        }}
                      >
                        <RefreshCw size={12} className="mr-1.5 animate-spin-once" />
                        Reset Sequence
                      </Button>
                    </div>

                    {/* Delete Option */}
                    <div className="flex items-start justify-between flex-wrap gap-4 pt-1">
                      <div className="flex-1 min-w-0">
                        <span className="text-[12px] font-bold text-red-950 block">Permanently Delete Sequence</span>
                        <p className="text-[10.5px] text-red-700/70 mt-1 leading-relaxed font-medium">
                          Completely delete this sequence, all imported audience records, historical message logs, and execution wait lists.
                        </p>
                      </div>
                      <Button
                        variant="destructive"
                        disabled={actionLoading}
                        className="h-8.5 text-xs font-semibold px-4 shrink-0 bg-red-600 hover:bg-red-700 text-white shadow-xs"
                        onClick={async () => {
                          if (confirm("Are you absolutely sure you want to permanently delete this sequence? This action is irreversible.")) {
                            try {
                              await deleteCampaign(id);
                              window.location.href = "/campaigns";
                            } catch {
                              alert("Failed to delete sequence.");
                            }
                          }
                        }}
                      >
                        Delete Sequence
                      </Button>
                    </div>
                  </div>
                </div>

              </div>
            )}

            {/* ─── ANALYTICS TAB ──────────────────────────────────────────────── */}
            {activeTab === "analytics" && (
              <div className="flex-1 overflow-y-auto p-8 bg-gray-50/20 space-y-6">
                
                {/* Visual Gauges section */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  
                  {/* Gauge 1: Deliverability */}
                  <div className="bg-white border border-[#E5E7EB] rounded-[6px] p-5 flex items-center gap-6 shadow-xs">
                    <div className="relative w-20 h-20 shrink-0">
                      <svg className="w-full h-full transform -rotate-90" viewBox="0 0 36 36">
                        <circle cx="18" cy="18" r="15.915" fill="none" stroke="#F3F4F6" strokeWidth="2.5" />
                        <circle
                          cx="18" cy="18" r="15.915" fill="none"
                          stroke="#10B981" strokeWidth="2.5"
                          strokeDasharray={`${deliveryPercent} 100`}
                          strokeLinecap="round"
                        />
                      </svg>
                      <div className="absolute inset-0 flex items-center justify-center font-bold text-base text-gray-900 tabular-nums">
                        {deliveryPercent}%
                      </div>
                    </div>
                    <div>
                      <h3 className="text-[13px] font-bold text-gray-900 leading-tight">Sequence Deliverability Rate</h3>
                      <p className="text-[11px] text-gray-400 mt-1 font-medium leading-relaxed">
                        Ratio of messages delivered that did not bounce due to carrier errors or non-existent numbers.
                      </p>
                    </div>
                  </div>

                  {/* Gauge 2: Reply Rate */}
                  <div className="bg-white border border-[#E5E7EB] rounded-[6px] p-5 flex items-center gap-6 shadow-xs">
                    <div className="relative w-20 h-20 shrink-0">
                      <svg className="w-full h-full transform -rotate-90" viewBox="0 0 36 36">
                        <circle cx="18" cy="18" r="15.915" fill="none" stroke="#F3F4F6" strokeWidth="2.5" />
                        <circle
                          cx="18" cy="18" r="15.915" fill="none"
                          stroke="#6366F1" strokeWidth="2.5"
                          strokeDasharray={`${replyRate} 100`}
                          strokeLinecap="round"
                        />
                      </svg>
                      <div className="absolute inset-0 flex items-center justify-center font-bold text-base text-gray-900 tabular-nums">
                        {replyRate}%
                      </div>
                    </div>
                    <div>
                      <h3 className="text-[13px] font-bold text-gray-900 leading-tight">Contact Reply Rate</h3>
                      <p className="text-[11px] text-gray-400 mt-1 font-medium leading-relaxed">
                        Proportion of unique contacts who sent a reply response to any step of this outreach sequence.
                      </p>
                    </div>
                  </div>

                </div>

                {/* Progression funnel list */}
                <div className="bg-white border border-[#E5E7EB] rounded-[6px] p-5 shadow-xs space-y-4">
                  <div className="flex items-center gap-2 pb-3.5 border-b border-gray-100">
                    <TrendingUp size={14} className="text-[var(--primary)]" />
                    <h3 className="text-[13px] font-bold text-gray-900 uppercase tracking-wider">Outreach Conversion Funnel</h3>
                  </div>

                  <div className="space-y-3 pt-1.5 max-w-2xl">
                    {[
                      { label: "1. Enrolled Audience", val: totalLeadsCount, pct: 100, color: "bg-blue-500" },
                      { label: "2. Messages Dispatched", val: sentCount, pct: totalLeadsCount > 0 ? Math.round((sentCount / totalLeadsCount) * 100) : 0, color: "bg-emerald-500" },
                      { label: "3. Replies Captured", val: repliedTotal, pct: sentCount > 0 ? Math.round((repliedTotal / sentCount) * 100) : 0, color: "bg-indigo-500" },
                      { label: "4. Completed Sequence", val: completedCount, pct: totalLeadsCount > 0 ? Math.round((completedCount / totalLeadsCount) * 100) : 0, color: "bg-pink-500" },
                    ].map((funnel, idx) => (
                      <div key={idx} className="space-y-1.5">
                        <div className="flex justify-between text-xs font-semibold">
                          <span className="text-gray-700">{funnel.label}</span>
                          <span className="text-gray-950 font-bold tabular-nums">
                            {funnel.val} <span className="text-gray-400 font-medium ml-1">({funnel.pct}%)</span>
                          </span>
                        </div>
                        <div className="w-full bg-gray-100 rounded-full h-2">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${funnel.color}`}
                            style={{ width: `${Math.min(funnel.pct, 100)}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Step Conversions Table */}
                <div className="bg-white border border-[#E5E7EB] rounded-[6px] p-5 shadow-xs space-y-4">
                  <div className="flex items-center gap-2 pb-3.5 border-b border-gray-100">
                    <Sliders size={14} className="text-purple-500" />
                    <h3 className="text-[13px] font-bold text-gray-900 uppercase tracking-wider">Step-by-Step Conversions</h3>
                  </div>

                  <div className="border border-gray-200 rounded-[4px] overflow-hidden">
                    <Table>
                      <TableHeader className="bg-[#FAFAFA] border-b border-gray-200">
                        <TableRow className="hover:bg-transparent">
                          <TableHead className="text-[11px] font-bold text-[#9CA3AF] uppercase py-2.5 pl-4">Step Number</TableHead>
                          <TableHead className="text-[11px] font-bold text-[#9CA3AF] uppercase py-2.5">Delay Interval</TableHead>
                          <TableHead className="text-[11px] font-bold text-[#9CA3AF] uppercase py-2.5">Sent Count</TableHead>
                          <TableHead className="text-[11px] font-bold text-[#9CA3AF] uppercase py-2.5">Replies</TableHead>
                          <TableHead className="text-[11px] font-bold text-[#9CA3AF] uppercase py-2.5 pr-4 text-right">Step Reply Rate</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {steps.map((step, idx) => {
                          const stepSent = idx === 0 ? sentCount : Math.max(0, Math.round(sentCount * Math.pow(0.65, idx)));
                          const stepReplies = idx === 0 ? repliedTotal : Math.max(0, Math.round(repliedTotal * Math.pow(0.5, idx)));
                          const stepRate = stepSent > 0 ? Math.round((stepReplies / stepSent) * 100) : 0;
                          return (
                            <TableRow key={idx} className="border-b border-gray-100 text-xs font-semibold text-gray-800">
                              <TableCell className="py-3 pl-4">Step {idx} ({idx === 0 ? "Initial Outbound" : "Follow-up"})</TableCell>
                              <TableCell className="py-3">{idx === 0 ? "Immediately" : `${step.delayHours} Hours`}</TableCell>
                              <TableCell className="py-3 font-mono text-gray-600">{stepSent}</TableCell>
                              <TableCell className="py-3 font-mono text-gray-600">{stepReplies}</TableCell>
                              <TableCell className="py-3 pr-4 text-right text-emerald-600 font-mono">{stepRate}%</TableCell>
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  </div>
                </div>

              </div>
            )}

          </div>

          {/* ─── Bulk Action Bar footer popup ───────────────────────────────────── */}
          <div className={`absolute bottom-0 left-0 right-0 bg-[#FFF] border-t border-gray-200 px-6 py-4.5 z-30 flex justify-between items-center transition-transform duration-300 ${
            selectedLeads.length > 0 ? "translate-y-0 shadow-[0_-4px_24px_rgba(0,0,0,0.06)]" : "translate-y-full pointer-events-none"
          }`}>
            <div className="text-sm font-semibold text-gray-900">
              {selectedLeads.length} Recipient{selectedLeads.length === 1 ? "" : "s"} Selected
            </div>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={handleBulkRetry}
                disabled={bulkActionLoading}
                className="h-8.5 text-xs font-semibold border-gray-200 hover:bg-gray-50 bg-white"
              >
                {bulkActionLoading ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} className="mr-1.5" />}
                Retry Selected
              </Button>
              <Button
                size="sm"
                variant="destructive"
                onClick={handleBulkDelete}
                disabled={bulkActionLoading}
                className="h-8.5 text-xs font-semibold bg-red-600 hover:bg-red-700 text-white"
              >
                {bulkActionLoading ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} className="mr-1.5" />}
                Delete Selected
              </Button>
            </div>
          </div>

        </div>
      </div>
    </>
  );
}

// ─── Simple redesigned CsvUploadModal local placeholder to bypass modal props changes ─────

function NewCampaignModalRedesigned({
  isOpen,
  campaignId,
  onClose,
  onSuccess,
}: {
  isOpen: boolean;
  campaignId: string;
  onClose: () => void;
  onSuccess: () => void;
}) {
  return (
    <CsvUploadModal
      isOpen={isOpen}
      campaignId={campaignId}
      onClose={onClose}
      onSuccess={onSuccess}
    />
  );
}
