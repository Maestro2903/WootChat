"use client";

import { useState, useRef, useCallback, useEffect } from "react";
import {
  Send,
  Paperclip,
  Mic,
  ImageIcon,
  FileText,
  BarChart3,
  AlignJustify,
  Rows3,
  MapPin,
  User,
  Sticker,
  SmilePlus,
  Radio,
  X,
  Plus,
  Trash2,
  Loader2,
  ChevronDown,
  ChevronUp,
  AlertCircle,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { cn } from "@/lib/utils";
import {
  uploadMedia,
  type MessagePayload,
  type ButtonItem,
  type ListSection,
  type ContactItem,
  type StatusType,
} from "@/lib/api";

// ─────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────

type ComposerMode =
  | "text"
  | "audio"
  | "media"
  | "poll"
  | "buttons"
  | "list"
  | "location"
  | "contact"
  | "sticker"
  | "status"
  | "reaction";

interface ComposerProps {
  remoteJid: string;
  onSend: (payload: MessagePayload) => Promise<void>;
  sending: boolean;
  disabled?: boolean;
}

// ─────────────────────────────────────────────────────────────
// Mode picker items
// ─────────────────────────────────────────────────────────────

const MODES: { mode: ComposerMode; label: string; desc: string; icon: React.ElementType }[] = [
  { mode: "media",    label: "Media",     desc: "Send an image, video, or document", icon: ImageIcon },
  { mode: "audio",    label: "Audio",     desc: "Send a voice note or audio file",   icon: Mic },
  { mode: "poll",     label: "Poll",      desc: "Create a multiple-choice poll",     icon: BarChart3 },
  { mode: "buttons",  label: "Buttons",   desc: "Interactive button message",        icon: AlignJustify },
  { mode: "list",     label: "List",      desc: "Send a list of options",            icon: Rows3 },
  { mode: "location", label: "Location",  desc: "Share a map location",              icon: MapPin },
  { mode: "contact",  label: "Contact",   desc: "Send a vCard or phone number",      icon: User },
  { mode: "sticker",  label: "Sticker",   desc: "Send a custom sticker",             icon: Sticker },
  { mode: "status",   label: "Status",    desc: "Post a status update",              icon: Radio },
];

// ─────────────────────────────────────────────────────────────
// Small helpers
// ─────────────────────────────────────────────────────────────

function SectionHeader({ title, onClose }: { title: string; onClose: () => void }) {
  return (
    <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border)] shrink-0">
      <span className="text-[14px] font-semibold text-[var(--foreground)]">{title}</span>
      <button
        onClick={onClose}
        className="w-7 h-7 rounded-full hover:bg-[var(--muted)] flex items-center justify-center transition-colors text-[var(--muted-foreground)]"
      >
        <X size={15} />
      </button>
    </div>
  );
}

function FilePreview({ file, onRemove }: { file: File; onRemove: () => void }) {
  const [preview, setPreview] = useState<string | null>(null);
  useEffect(() => {
    if (file.type.startsWith("image/")) {
      const url = URL.createObjectURL(file);
      setPreview(url);
      return () => URL.revokeObjectURL(url);
    }
  }, [file]);

  return (
    <div className="flex items-center gap-2 px-3 py-2 bg-[var(--muted)] rounded-xl text-[12px]">
      {preview ? (
        <img src={preview} alt="preview" className="w-10 h-10 rounded-lg object-cover flex-shrink-0" />
      ) : (
        <div className="w-10 h-10 rounded-lg bg-[var(--border)] flex items-center justify-center flex-shrink-0">
          <FileText size={16} className="text-[var(--muted-foreground)]" />
        </div>
      )}
      <div className="flex-1 min-w-0">
        <p className="truncate font-medium text-[var(--foreground)]">{file.name}</p>
        <p className="text-[var(--muted-foreground)]">{(file.size / 1024).toFixed(0)} KB</p>
      </div>
      <button onClick={onRemove} className="text-[var(--muted-foreground)] hover:text-red-500 transition-colors">
        <X size={14} />
      </button>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Mode-specific sub-forms
// ─────────────────────────────────────────────────────────────

function AudioForm({
  remoteJid,
  onSend,
  sending,
  onClose,
}: {
  remoteJid: string;
  onSend: (p: MessagePayload) => Promise<void>;
  sending: boolean;
  onClose: () => void;
}) {
  const [url, setUrl]         = useState("");
  const [file, setFile]       = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const handleSend = async () => {
    let audioSrc = url.trim();
    if (file) {
      setUploading(true);
      try {
        const up = await uploadMedia(file, "audio");
        audioSrc = up.data.base64; // use base64 for maximum compatibility
      } finally {
        setUploading(false);
      }
    }
    if (!audioSrc) return;
    await onSend({ messageType: "audio", remoteJid, audio: audioSrc, encoding: true });
    onClose();
  };

  const busy = sending || uploading;

  return (
    <div className="flex flex-col gap-3 p-4">
      <SectionHeader title="🎵 Send Audio" onClose={onClose} />
      <div className="flex flex-col gap-2 px-4 pb-4">
        <label className="text-[11px] font-semibold text-[var(--muted-foreground)] uppercase tracking-wide">Audio URL</label>
        <Input
          id="audio-url-input"
          value={url}
          onChange={e => setUrl(e.target.value)}
          className="h-9 text-[13px]"
          disabled={!!file || busy}
        />
        <p className="text-[11px] text-[var(--muted-foreground)] text-center">— or —</p>
        <button
          onClick={() => fileRef.current?.click()}
          disabled={!!url || busy}
          className="flex items-center gap-2 px-3 py-2 border-2 border-dashed border-[var(--border)] rounded-xl text-[12px] text-[var(--muted-foreground)] hover:border-[var(--primary)]/50 hover:text-[var(--primary)] transition-colors"
        >
          <Mic size={14} />
          Upload audio file (mp3, ogg, wav, aac…)
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="audio/*"
          className="hidden"
          onChange={e => { setFile(e.target.files?.[0] ?? null); setUrl(""); }}
        />
        {file && <FilePreview file={file} onRemove={() => setFile(null)} />}
        <Button
          onClick={handleSend}
          disabled={(!url.trim() && !file) || busy}
          className="mt-1 h-9 text-[13px]"
        >
          {busy ? <Loader2 size={14} className="animate-spin mr-1.5" /> : <Send size={14} className="mr-1.5" />}
          Send Audio
        </Button>
      </div>
    </div>
  );
}

function MediaForm({
  remoteJid,
  onSend,
  sending,
  onClose,
}: {
  remoteJid: string;
  onSend: (p: MessagePayload) => Promise<void>;
  sending: boolean;
  onClose: () => void;
}) {
  const [url, setUrl]         = useState("");
  const [caption, setCaption] = useState("");
  const [file, setFile]       = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const inferType = (mimeOrName: string): "image" | "video" | "document" => {
    if (mimeOrName.startsWith("image/")) return "image";
    if (mimeOrName.startsWith("video/")) return "video";
    return "document";
  };

  const handleSend = async () => {
    let mediaSrc = url.trim();
    let mimetype = "application/octet-stream";
    let fileName: string | undefined;
    let mediatype: "image" | "video" | "document" = "document";

    if (file) {
      setUploading(true);
      try {
        const up = await uploadMedia(file, "media");
        mediaSrc = up.data.base64;
        mimetype = up.data.mimetype;
        fileName = up.data.fileName;
        mediatype = inferType(mimetype);
      } finally {
        setUploading(false);
      }
    } else if (mediaSrc) {
      // Guess from URL extension
      const ext = mediaSrc.split(".").pop()?.toLowerCase() ?? "";
      if (["jpg","jpeg","png","gif","webp"].includes(ext)) { mimetype = `image/${ext === "jpg" ? "jpeg" : ext}`; mediatype = "image"; }
      else if (["mp4","mov","avi","webm"].includes(ext)) { mimetype = `video/${ext}`; mediatype = "video"; }
      else { mimetype = "application/octet-stream"; mediatype = "document"; }
    }

    if (!mediaSrc) return;
    await onSend({ messageType: "media", remoteJid, mediatype, mimetype, media: mediaSrc, caption: caption || undefined, fileName });
    onClose();
  };

  const busy = sending || uploading;

  return (
    <div className="flex flex-col gap-0">
      <SectionHeader title="🖼️ Send Media" onClose={onClose} />
      <div className="flex flex-col gap-2 p-4">
        <label className="text-[11px] font-semibold text-[var(--muted-foreground)] uppercase tracking-wide">Media URL</label>
        <Input
          id="media-url-input"
          value={url}
          onChange={e => setUrl(e.target.value)}
          className="h-9 text-[13px]"
          disabled={!!file || busy}
        />
        <p className="text-[11px] text-[var(--muted-foreground)] text-center">— or —</p>
        <button
          onClick={() => fileRef.current?.click()}
          disabled={!!url || busy}
          className="flex items-center gap-2 px-3 py-2 border-2 border-dashed border-[var(--border)] rounded-xl text-[12px] text-[var(--muted-foreground)] hover:border-[var(--primary)]/50 hover:text-[var(--primary)] transition-colors"
        >
          <ImageIcon size={14} />
          Upload image, video, or document
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="image/*,video/*,application/pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip"
          className="hidden"
          onChange={e => { setFile(e.target.files?.[0] ?? null); setUrl(""); }}
        />
        {file && <FilePreview file={file} onRemove={() => setFile(null)} />}
        <label className="text-[11px] font-semibold text-[var(--muted-foreground)] uppercase tracking-wide mt-1">Caption (optional)</label>
        <Input
          id="media-caption-input"
          value={caption}
          onChange={e => setCaption(e.target.value)}
          className="h-9 text-[13px]"
          disabled={busy}
        />
        <Button onClick={handleSend} disabled={(!url.trim() && !file) || busy} className="mt-1 h-9 text-[13px]">
          {busy ? <Loader2 size={14} className="animate-spin mr-1.5" /> : <Send size={14} className="mr-1.5" />}
          Send Media
        </Button>
      </div>
    </div>
  );
}

function PollForm({
  remoteJid,
  onSend,
  sending,
  onClose,
}: {
  remoteJid: string;
  onSend: (p: MessagePayload) => Promise<void>;
  sending: boolean;
  onClose: () => void;
}) {
  const [question, setQuestion] = useState("");
  const [options, setOptions]   = useState(["", ""]);
  const [multiSelect, setMultiSelect] = useState(false);

  const addOption  = () => { if (options.length < 12) setOptions(prev => [...prev, ""]); };
  const removeOption = (i: number) => setOptions(prev => prev.filter((_, idx) => idx !== i));
  const updateOption = (i: number, val: string) => setOptions(prev => prev.map((o, idx) => idx === i ? val : o));

  const validOptions = options.filter(o => o.trim());
  const canSend = question.trim() && validOptions.length >= 2 && !sending;

  const handleSend = async () => {
    await onSend({
      messageType: "poll",
      remoteJid,
      name: question.trim(),
      values: validOptions,
      selectableCount: multiSelect ? validOptions.length : 1,
    });
    onClose();
  };

  return (
    <div className="flex flex-col gap-0">
      <SectionHeader title="📊 Create Poll" onClose={onClose} />
      <div className="flex flex-col gap-3 p-4 max-h-72 overflow-y-auto">
        <div>
          <label className="text-[11px] font-semibold text-[var(--muted-foreground)] uppercase tracking-wide block mb-1">Question</label>
          <Input
            id="poll-question-input"
            value={question}
            onChange={e => setQuestion(e.target.value)}
            className="h-9 text-[13px]"
          />
        </div>
        <div>
          <label className="text-[11px] font-semibold text-[var(--muted-foreground)] uppercase tracking-wide block mb-1.5">Options</label>
          <div className="flex flex-col gap-1.5">
            {options.map((opt, i) => (
              <div key={i} className="flex items-center gap-2">
                <span className="text-[11px] text-[var(--muted-foreground)] w-4 text-right flex-shrink-0">{i + 1}.</span>
                <Input
                  id={`poll-option-${i}`}
                  value={opt}
                  onChange={e => updateOption(i, e.target.value)}
                  className="h-8 text-[13px] flex-1"
                />
                {options.length > 2 && (
                  <button onClick={() => removeOption(i)} className="text-[var(--muted-foreground)] hover:text-red-500 transition-colors">
                    <X size={13} />
                  </button>
                )}
              </div>
            ))}
          </div>
          {options.length < 12 && (
            <button onClick={addOption} className="mt-1.5 flex items-center gap-1 text-[12px] text-[var(--primary)] hover:underline">
              <Plus size={12} /> Add option
            </button>
          )}
        </div>
        <label className="flex items-center gap-2 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={multiSelect}
            onChange={e => setMultiSelect(e.target.checked)}
            className="rounded border-[var(--border)] text-[var(--primary)]"
          />
          <span className="text-[12px] text-[var(--foreground)]">Allow multiple answers</span>
        </label>
        <Button onClick={handleSend} disabled={!canSend} className="h-9 text-[13px]">
          {sending ? <Loader2 size={14} className="animate-spin mr-1.5" /> : <Send size={14} className="mr-1.5" />}
          Send Poll
        </Button>
      </div>
    </div>
  );
}

function ButtonsForm({
  remoteJid,
  onSend,
  sending,
  onClose,
}: {
  remoteJid: string;
  onSend: (p: MessagePayload) => Promise<void>;
  sending: boolean;
  onClose: () => void;
}) {
  const [title, setTitle]       = useState("");
  const [description, setDesc]  = useState("");
  const [footer, setFooter]     = useState("");
  const [buttons, setButtons]   = useState<ButtonItem[]>([
    { type: "reply", displayText: "", id: "btn_1" },
  ]);

  const addButton = () => {
    if (buttons.length < 5) {
      setButtons(prev => [...prev, { type: "reply", displayText: "", id: `btn_${prev.length + 1}` }]);
    }
  };

  const removeButton = (i: number) => setButtons(prev => prev.filter((_, idx) => idx !== i));

  const updateButton = (i: number, field: keyof ButtonItem, val: string) => {
    setButtons(prev => prev.map((b, idx) => idx === i ? { ...b, [field]: val } : b));
  };

  const canSend = title.trim() && description.trim() && buttons.every(b => b.displayText.trim()) && !sending;

  const handleSend = async () => {
    await onSend({
      messageType: "buttons",
      remoteJid,
      title: title.trim(),
      description: description.trim(),
      footer: footer.trim() || undefined,
      buttons,
    });
    onClose();
  };

  const BUTTON_TYPES = ["reply", "url", "call", "copy"] as const;

  return (
    <div className="flex flex-col gap-0">
      <SectionHeader title="🔘 Button Message" onClose={onClose} />
      <div className="flex flex-col gap-2 p-4 max-h-80 overflow-y-auto">
        <div>
          <label className="text-[11px] font-semibold text-[var(--muted-foreground)] uppercase tracking-wide block mb-1">Message Title</label>
          <Input id="btn-title" value={title} onChange={e => setTitle(e.target.value)} className="h-9 text-[13px]" />
        </div>
        <div>
          <label className="text-[11px] font-semibold text-[var(--muted-foreground)] uppercase tracking-wide block mb-1">Message Description</label>
          <Input id="btn-desc" value={description} onChange={e => setDesc(e.target.value)} className="h-9 text-[13px]" />
        </div>
        <div>
          <label className="text-[11px] font-semibold text-[var(--muted-foreground)] uppercase tracking-wide block mb-1">Footer Text</label>
          <Input id="btn-footer" value={footer} onChange={e => setFooter(e.target.value)} className="h-9 text-[13px]" />
        </div>
        <p className="text-[11px] font-semibold text-[var(--muted-foreground)] uppercase tracking-wide mt-1">Buttons ({buttons.length}/5)</p>
        {buttons.map((btn, i) => (
          <div key={i} className="flex items-center gap-2 p-2 bg-[var(--muted)] rounded-xl">
            <select
              value={btn.type}
              onChange={e => updateButton(i, "type", e.target.value)}
              className="text-[12px] bg-white border border-[var(--border)] rounded-lg px-2 py-1 h-8"
            >
              {BUTTON_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
            </select>
            <Input
              value={btn.displayText}
              onChange={e => updateButton(i, "displayText", e.target.value)}
              className="h-8 text-[12px] flex-1"
            />
            {btn.type === "url" && (
              <Input
                value={btn.url ?? ""}
                onChange={e => updateButton(i, "url", e.target.value)}
                className="h-8 text-[12px] flex-1"
              />
            )}
            {btn.type === "call" && (
              <Input
                value={btn.phoneNumber ?? ""}
                onChange={e => updateButton(i, "phoneNumber", e.target.value)}
                className="h-8 text-[12px] flex-1"
              />
            )}
            {btn.type === "copy" && (
              <Input
                value={btn.copyCode ?? ""}
                onChange={e => updateButton(i, "copyCode", e.target.value)}
                className="h-8 text-[12px] flex-1"
              />
            )}
            {buttons.length > 1 && (
              <button onClick={() => removeButton(i)} className="text-[var(--muted-foreground)] hover:text-red-500 transition-colors flex-shrink-0">
                <Trash2 size={13} />
              </button>
            )}
          </div>
        ))}
        {buttons.length < 5 && (
          <button onClick={addButton} className="flex items-center gap-1 text-[12px] text-[var(--primary)] hover:underline">
            <Plus size={12} /> Add button
          </button>
        )}
        <Button onClick={handleSend} disabled={!canSend} className="mt-1 h-9 text-[13px]">
          {sending ? <Loader2 size={14} className="animate-spin mr-1.5" /> : <Send size={14} className="mr-1.5" />}
          Send Buttons
        </Button>
      </div>
    </div>
  );
}

function ListForm({
  remoteJid,
  onSend,
  sending,
  onClose,
}: {
  remoteJid: string;
  onSend: (p: MessagePayload) => Promise<void>;
  sending: boolean;
  onClose: () => void;
}) {
  const [title, setTitle]           = useState("");
  const [description, setDesc]      = useState("");
  const [buttonText, setButtonText] = useState("View Options");
  const [footerText, setFooterText] = useState("");
  const [sections, setSections]     = useState<ListSection[]>([
    { title: "Options", rows: [{ title: "", description: "", rowId: "row_1" }] },
  ]);

  const addSection = () => setSections(prev => [...prev, { title: `Section ${prev.length + 1}`, rows: [{ title: "", description: "", rowId: `row_${Date.now()}` }] }]);

  const addRow = (si: number) => {
    setSections(prev => prev.map((s, idx) => idx !== si ? s : {
      ...s, rows: [...s.rows, { title: "", description: "", rowId: `row_${Date.now()}` }],
    }));
  };

  const removeRow = (si: number, ri: number) => {
    setSections(prev => prev.map((s, idx) => idx !== si ? s : { ...s, rows: s.rows.filter((_, i) => i !== ri) }));
  };

  const updateRow = (si: number, ri: number, field: "title" | "description" | "rowId", val: string) => {
    setSections(prev => prev.map((s, idx) => idx !== si ? s : {
      ...s, rows: s.rows.map((r, i) => i !== ri ? r : { ...r, [field]: val }),
    }));
  };

  const canSend = title.trim() && sections.every(s => s.rows.every(r => r.title.trim())) && !sending;

  const handleSend = async () => {
    await onSend({
      messageType: "list",
      remoteJid,
      title: title.trim(),
      description: description.trim(),
      buttonText: buttonText.trim() || "View Options",
      footerText: footerText.trim() || undefined,
      sections,
    });
    onClose();
  };

  return (
    <div className="flex flex-col gap-0">
      <SectionHeader title="📋 List Message" onClose={onClose} />
      <div className="flex flex-col gap-2 p-4 max-h-80 overflow-y-auto">
        <div>
          <label className="text-[11px] font-semibold text-[var(--muted-foreground)] uppercase tracking-wide block mb-1">List Title</label>
          <Input id="list-title" value={title} onChange={e => setTitle(e.target.value)} className="h-9 text-[13px]" />
        </div>
        <div>
          <label className="text-[11px] font-semibold text-[var(--muted-foreground)] uppercase tracking-wide block mb-1">Description</label>
          <Input id="list-desc" value={description} onChange={e => setDesc(e.target.value)} className="h-9 text-[13px]" />
        </div>
        <div>
          <label className="text-[11px] font-semibold text-[var(--muted-foreground)] uppercase tracking-wide block mb-1">Button Label</label>
          <Input id="list-btn" value={buttonText} onChange={e => setButtonText(e.target.value)} className="h-9 text-[13px]" />
        </div>
        <div>
          <label className="text-[11px] font-semibold text-[var(--muted-foreground)] uppercase tracking-wide block mb-1">Footer Text</label>
          <Input id="list-footer" value={footerText} onChange={e => setFooterText(e.target.value)} className="h-9 text-[13px]" />
        </div>

        {sections.map((section, si) => (
          <div key={si} className="border border-[var(--border)] rounded-xl p-2.5 space-y-1.5">
            <Input
              value={section.title}
              onChange={e => setSections(prev => prev.map((s, i) => i !== si ? s : { ...s, title: e.target.value }))}
              className="h-8 text-[12px] font-medium"
            />
            {section.rows.map((row, ri) => (
              <div key={ri} className="flex items-center gap-1.5 pl-2">
                <div className="flex-1 space-y-1">
                  <Input
                    value={row.title}
                    onChange={e => updateRow(si, ri, "title", e.target.value)}
                    className="h-7 text-[12px]"
                  />
                  <Input
                    value={row.description ?? ""}
                    onChange={e => updateRow(si, ri, "description", e.target.value)}
                    className="h-7 text-[11px]"
                  />
                </div>
                {section.rows.length > 1 && (
                  <button onClick={() => removeRow(si, ri)} className="text-[var(--muted-foreground)] hover:text-red-500">
                    <X size={12} />
                  </button>
                )}
              </div>
            ))}
            <button onClick={() => addRow(si)} className="flex items-center gap-1 text-[11px] text-[var(--primary)] hover:underline pl-2">
              <Plus size={11} /> Add row
            </button>
          </div>
        ))}
        <button onClick={addSection} className="flex items-center gap-1 text-[12px] text-[var(--primary)] hover:underline">
          <Plus size={12} /> Add section
        </button>
        <Button onClick={handleSend} disabled={!canSend} className="mt-1 h-9 text-[13px]">
          {sending ? <Loader2 size={14} className="animate-spin mr-1.5" /> : <Send size={14} className="mr-1.5" />}
          Send List
        </Button>
      </div>
    </div>
  );
}

function LocationForm({
  remoteJid,
  onSend,
  sending,
  onClose,
}: {
  remoteJid: string;
  onSend: (p: MessagePayload) => Promise<void>;
  sending: boolean;
  onClose: () => void;
}) {
  const [lat, setLat]     = useState("");
  const [lng, setLng]     = useState("");
  const [name, setName]   = useState("");
  const [address, setAddr] = useState("");

  const isValid = lat.trim() && lng.trim() && !isNaN(Number(lat)) && !isNaN(Number(lng)) && !sending;

  const handleSend = async () => {
    await onSend({
      messageType: "location",
      remoteJid,
      latitude: parseFloat(lat),
      longitude: parseFloat(lng),
      name: name.trim() || "Location",
      address: address.trim() || "",
    });
    onClose();
  };

  const mapsUrl = lat && lng ? `https://maps.google.com/?q=${lat},${lng}` : null;

  return (
    <div className="flex flex-col gap-0">
      <SectionHeader title="📍 Send Location" onClose={onClose} />
      <div className="flex flex-col gap-2 p-4">
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="text-[11px] text-[var(--muted-foreground)] font-semibold block mb-1">Latitude *</label>
            <Input id="loc-lat" value={lat} onChange={e => setLat(e.target.value)} className="h-9 text-[13px]" />
          </div>
          <div>
            <label className="text-[11px] text-[var(--muted-foreground)] font-semibold block mb-1">Longitude *</label>
            <Input id="loc-lng" value={lng} onChange={e => setLng(e.target.value)} className="h-9 text-[13px]" />
          </div>
        </div>
        <div>
          <label className="text-[11px] text-[var(--muted-foreground)] font-semibold block mb-1">Place Name</label>
          <Input id="loc-name" value={name} onChange={e => setName(e.target.value)} className="h-9 text-[13px]" />
        </div>
        <div>
          <label className="text-[11px] text-[var(--muted-foreground)] font-semibold block mb-1">Address</label>
          <Input id="loc-addr" value={address} onChange={e => setAddr(e.target.value)} className="h-9 text-[13px]" />
        </div>
        {mapsUrl && (
          <a
            href={mapsUrl}
            target="_blank"
            rel="noreferrer"
            className="text-[12px] text-[var(--primary)] hover:underline flex items-center gap-1"
          >
            <MapPin size={12} /> Preview on Google Maps ↗
          </a>
        )}
        <Button onClick={handleSend} disabled={!isValid} className="mt-1 h-9 text-[13px]">
          {sending ? <Loader2 size={14} className="animate-spin mr-1.5" /> : <Send size={14} className="mr-1.5" />}
          Send Location
        </Button>
      </div>
    </div>
  );
}

function ContactForm({
  remoteJid,
  onSend,
  sending,
  onClose,
}: {
  remoteJid: string;
  onSend: (p: MessagePayload) => Promise<void>;
  sending: boolean;
  onClose: () => void;
}) {
  const [contacts, setContacts] = useState<ContactItem[]>([
    { fullName: "", wuid: "", phoneNumber: "", organization: "", email: "", url: "" },
  ]);

  const update = (i: number, field: keyof ContactItem, val: string) => {
    setContacts(prev => prev.map((c, idx) => idx === i ? { ...c, [field]: val } : c));
  };

  const canSend = contacts.every(c => c.fullName.trim() && c.phoneNumber.trim()) && !sending;

  const handleSend = async () => {
    await onSend({
      messageType: "contact",
      remoteJid,
      contact: contacts.map(c => ({
        ...c,
        wuid: c.wuid || c.phoneNumber.replace(/\D/g, ""),
      })),
    });
    onClose();
  };

  return (
    <div className="flex flex-col gap-0">
      <SectionHeader title="👤 Send Contact" onClose={onClose} />
      <div className="flex flex-col gap-3 p-4 max-h-80 overflow-y-auto">
        {contacts.map((c, i) => (
          <div key={i} className="border border-[var(--border)] rounded-xl p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-[var(--muted-foreground)]">Contact {i + 1}</span>
              {contacts.length > 1 && (
                <button onClick={() => setContacts(prev => prev.filter((_, idx) => idx !== i))} className="text-red-400 hover:text-red-600">
                  <Trash2 size={12} />
                </button>
              )}
            </div>
            <div>
              <label className="text-[10px] text-[var(--muted-foreground)] font-semibold block mb-0.5">Full Name</label>
              <Input id={`ct-name-${i}`} value={c.fullName} onChange={e => update(i, "fullName", e.target.value)} className="h-8 text-[12px]" />
            </div>
            <div>
              <label className="text-[10px] text-[var(--muted-foreground)] font-semibold block mb-0.5">Phone Number</label>
              <Input id={`ct-phone-${i}`} value={c.phoneNumber} onChange={e => update(i, "phoneNumber", e.target.value)} className="h-8 text-[12px]" />
            </div>
            <div>
              <label className="text-[10px] text-[var(--muted-foreground)] font-semibold block mb-0.5">Organization</label>
              <Input id={`ct-org-${i}`} value={c.organization ?? ""} onChange={e => update(i, "organization", e.target.value)} className="h-8 text-[12px]" />
            </div>
            <div>
              <label className="text-[10px] text-[var(--muted-foreground)] font-semibold block mb-0.5">Email</label>
              <Input id={`ct-email-${i}`} value={c.email ?? ""} onChange={e => update(i, "email", e.target.value)} className="h-8 text-[12px]" />
            </div>
          </div>
        ))}
        {contacts.length < 5 && (
          <button
            onClick={() => setContacts(prev => [...prev, { fullName: "", wuid: "", phoneNumber: "", organization: "", email: "", url: "" }])}
            className="flex items-center gap-1 text-[12px] text-[var(--primary)] hover:underline"
          >
            <Plus size={12} /> Add contact
          </button>
        )}
        <Button onClick={handleSend} disabled={!canSend} className="mt-1 h-9 text-[13px]">
          {sending ? <Loader2 size={14} className="animate-spin mr-1.5" /> : <Send size={14} className="mr-1.5" />}
          Send Contact{contacts.length > 1 ? "s" : ""}
        </Button>
      </div>
    </div>
  );
}

function StickerForm({
  remoteJid,
  onSend,
  sending,
  onClose,
}: {
  remoteJid: string;
  onSend: (p: MessagePayload) => Promise<void>;
  sending: boolean;
  onClose: () => void;
}) {
  const [url, setUrl]   = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);

  useEffect(() => {
    if (file) {
      const obj = URL.createObjectURL(file);
      setPreview(obj);
      return () => URL.revokeObjectURL(obj);
    }
    setPreview(null);
  }, [file]);

  const handleSend = async () => {
    let src = url.trim();
    if (file) {
      setUploading(true);
      try {
        const up = await uploadMedia(file, "sticker");
        src = up.data.base64;
      } finally {
        setUploading(false);
      }
    }
    if (!src) return;
    await onSend({ messageType: "sticker", remoteJid, sticker: src });
    onClose();
  };

  const busy = sending || uploading;

  return (
    <div className="flex flex-col gap-0">
      <SectionHeader title="🙂 Send Sticker" onClose={onClose} />
      <div className="flex flex-col gap-2 p-4">
        <div>
          <label className="text-[11px] font-semibold text-[var(--muted-foreground)] uppercase tracking-wide block mb-1">Sticker URL</label>
          <Input
            id="sticker-url"
            value={url}
            onChange={e => setUrl(e.target.value)}
            disabled={!!file || busy}
            className="h-9 text-[13px]"
          />
        </div>
        <p className="text-[11px] text-center text-[var(--muted-foreground)]">— or —</p>
        <button
          onClick={() => fileRef.current?.click()}
          disabled={!!url || busy}
          className="flex items-center gap-2 px-3 py-2 border-2 border-dashed border-[var(--border)] rounded-xl text-[12px] text-[var(--muted-foreground)] hover:border-[var(--primary)]/50 hover:text-[var(--primary)] transition-colors"
        >
          <Sticker size={14} /> Upload .webp sticker (max 512 KB)
        </button>
        <input ref={fileRef} type="file" accept="image/webp,image/gif" className="hidden" onChange={e => { setFile(e.target.files?.[0] ?? null); setUrl(""); }} />
        {preview && (
          <div className="relative w-20 h-20">
            <img src={preview} alt="sticker preview" className="w-full h-full object-contain rounded-xl border border-[var(--border)]" />
            <button onClick={() => setFile(null)} className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-red-500 text-white flex items-center justify-center">
              <X size={10} />
            </button>
          </div>
        )}
        <Button onClick={handleSend} disabled={(!url.trim() && !file) || busy} className="mt-1 h-9 text-[13px]">
          {busy ? <Loader2 size={14} className="animate-spin mr-1.5" /> : <Send size={14} className="mr-1.5" />}
          Send Sticker
        </Button>
      </div>
    </div>
  );
}

function StatusForm({
  onSend,
  sending,
  onClose,
}: {
  onSend: (p: MessagePayload) => Promise<void>;
  sending: boolean;
  onClose: () => void;
}) {
  const [type, setType]       = useState<StatusType>("text");
  const [content, setContent] = useState("");
  const [color, setColor]     = useState("#008000");
  const [allContacts, setAll] = useState(true);

  const canSend = content.trim() && !sending;

  const handleSend = async () => {
    await onSend({
      messageType: "status",
      type,
      content: content.trim(),
      backgroundColor: type === "text" ? color : undefined,
      font: type === "text" ? 1 : undefined,
      allContacts,
    });
    onClose();
  };

  const STATUS_COLORS = ["#008000", "#FF0000", "#0000FF", "#FF6600", "#9900CC", "#000000", "#FF69B4"];

  return (
    <div className="flex flex-col gap-0">
      <SectionHeader title="📡 Post Status" onClose={onClose} />
      <div className="flex flex-col gap-3 p-4">
        <div className="flex gap-2">
          {(["text", "image", "video", "audio"] as StatusType[]).map(t => (
            <button
              key={t}
              onClick={() => setType(t)}
              className={cn(
                "flex-1 h-8 rounded-lg text-[12px] font-medium capitalize transition-colors border",
                type === t
                  ? "bg-[var(--primary)] text-white border-[var(--primary)]"
                  : "bg-white text-[var(--muted-foreground)] border-[var(--border)] hover:border-[var(--primary)]/40"
              )}
            >
              {t}
            </button>
          ))}
        </div>
        <div>
          <label className="text-[11px] font-semibold text-[var(--muted-foreground)] uppercase tracking-wide block mb-1">
            {type === "text" ? "Text Content" : "Media URL"}
          </label>
          {type === "text" ? (
            <textarea
              id="status-content"
              value={content}
              onChange={e => setContent(e.target.value)}
              className="w-full h-20 px-3 py-2 text-[13px] border border-[var(--border)] rounded-xl resize-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
            />
          ) : (
            <Input id="status-url" value={content} onChange={e => setContent(e.target.value)} className="h-9 text-[13px]" />
          )}
        </div>
        {type === "text" && (
          <div>
            <label className="text-[11px] font-semibold text-[var(--muted-foreground)] uppercase tracking-wide block mb-1.5">Background Color</label>
            <div className="flex gap-2">
              {STATUS_COLORS.map(c => (
                <button
                  key={c}
                  onClick={() => setColor(c)}
                  className={cn("w-7 h-7 rounded-full border-2 transition-transform", color === c ? "border-[var(--foreground)] scale-110" : "border-transparent")}
                  style={{ background: c }}
                />
              ))}
            </div>
          </div>
        )}
        <label className="flex items-center gap-2 cursor-pointer select-none">
          <input type="checkbox" checked={allContacts} onChange={e => setAll(e.target.checked)} className="rounded" />
          <span className="text-[12px] text-[var(--foreground)]">Send to all contacts</span>
        </label>
        <Button onClick={handleSend} disabled={!canSend} className="h-9 text-[13px]">
          {sending ? <Loader2 size={14} className="animate-spin mr-1.5" /> : <Radio size={14} className="mr-1.5" />}
          Post Status
        </Button>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Reaction Emoji Picker (inline)
// ─────────────────────────────────────────────────────────────

const QUICK_REACTIONS = ["❤️", "👍", "😂", "😮", "😢", "🙏", "🔥", "🎉", "👏", "😍", "✅", "💯"];

export function ReactionPicker({
  onReact,
  onClose,
}: {
  onReact: (emoji: string) => void;
  onClose: () => void;
}) {
  return (
    <div
      className="absolute bottom-full mb-2 left-0 bg-white rounded-2xl shadow-xl border border-[var(--border)] p-2 z-50 animate-fade-in"
      onMouseLeave={onClose}
    >
      <div className="grid grid-cols-6 gap-1">
        {QUICK_REACTIONS.map(emoji => (
          <button
            key={emoji}
            onClick={() => { onReact(emoji); onClose(); }}
            className="w-9 h-9 rounded-xl hover:bg-[var(--muted)] flex items-center justify-center text-xl transition-colors hover:scale-110 active:scale-95"
            title={emoji}
          >
            {emoji}
          </button>
        ))}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Main MessageComposer
// ─────────────────────────────────────────────────────────────

export function MessageComposer({
  remoteJid,
  onSend,
  sending,
  disabled = false,
}: ComposerProps) {
  const [text, setText]       = useState("");
  const [mode, setMode]       = useState<ComposerMode>("text");
  const [showPicker, setShowPicker] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const pickerRef   = useRef<HTMLDivElement>(null);

  // Close picker on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) {
        setShowPicker(false);
      }
    };
    if (showPicker) document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [showPicker]);

  // Handle keyboard shortcut for attachment menu (Cmd + K or Cmd + / could be used, but keeping simple for now)
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        setShowPicker(v => !v);
      }
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, []);

  const handleTextSend = useCallback(async () => {
    const t = text.trim();
    if (!t || sending || disabled) return;
    setText("");
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }
    await onSend({ messageType: "text", remoteJid, text: t });
    textareaRef.current?.focus();
  }, [text, sending, disabled, onSend, remoteJid]);

  const handleModeClose = useCallback(() => setMode("text"), []);

  const handleModeSelect = useCallback((m: ComposerMode) => {
    setMode(m);
    setShowPicker(false);
  }, []);

  return (
    <div className="shrink-0 w-full max-w-4xl mx-auto px-4 pb-6 pt-2 z-10">
      
      {/* Mode-specific form (Floating glass card above composer) */}
      {mode !== "text" && (
        <div className="mb-4 glass-panel rounded-2xl shadow-[0_8px_30px_rgba(0,0,0,0.12)] overflow-hidden animate-slide-up-fade">
          {mode === "audio"    && <AudioForm    remoteJid={remoteJid} onSend={onSend} sending={sending} onClose={handleModeClose} />}
          {mode === "media"    && <MediaForm    remoteJid={remoteJid} onSend={onSend} sending={sending} onClose={handleModeClose} />}
          {mode === "poll"     && <PollForm     remoteJid={remoteJid} onSend={onSend} sending={sending} onClose={handleModeClose} />}
          {mode === "buttons"  && <ButtonsForm  remoteJid={remoteJid} onSend={onSend} sending={sending} onClose={handleModeClose} />}
          {mode === "list"     && <ListForm     remoteJid={remoteJid} onSend={onSend} sending={sending} onClose={handleModeClose} />}
          {mode === "location" && <LocationForm remoteJid={remoteJid} onSend={onSend} sending={sending} onClose={handleModeClose} />}
          {mode === "contact"  && <ContactForm  remoteJid={remoteJid} onSend={onSend} sending={sending} onClose={handleModeClose} />}
          {mode === "sticker"  && <StickerForm  remoteJid={remoteJid} onSend={onSend} sending={sending} onClose={handleModeClose} />}
          {mode === "status"   && <StatusForm   onSend={onSend} sending={sending} onClose={handleModeClose} />}
        </div>
      )}

      {/* Main composer row */}
      <div
        className={cn(
          "w-full rounded-2xl shadow-sm flex items-end relative transition-all duration-200",
          "focus-within:shadow-[0_8px_30px_rgba(0,0,0,0.08)] focus-within:ring-1 focus-within:ring-[var(--border)]",
          "bg-[var(--card)] border border-[var(--border)]"
        )}
      >
        {/* Attachment button and menu */}
        <div className="relative pl-3 pb-2.5 pt-2.5" ref={pickerRef}>
          <button
            id="composer-attach-btn"
            onClick={() => setShowPicker(v => !v)}
            disabled={disabled}
            className={cn(
              "w-9 h-9 rounded-full flex items-center justify-center transition-all",
              showPicker
                ? "bg-[var(--muted)] text-[var(--foreground)]"
                : "text-[var(--muted-foreground)] hover:bg-[var(--muted)] hover:text-[var(--foreground)]"
            )}
            title="Attach (Cmd+K)"
          >
            <Plus size={20} className={cn("transition-transform duration-200", showPicker && "rotate-45")} />
          </button>

          {/* Premium Command Palette Popover */}
          {showPicker && (
            <div className="absolute bottom-full mb-3 left-0 glass-panel rounded-2xl shadow-2xl z-40 w-[280px] animate-scale-in p-1 overflow-hidden">
              <div className="px-3 py-2 border-b border-[var(--border)]">
                <p className="text-[11px] font-semibold text-[var(--muted-foreground)] tracking-wide">Attach</p>
              </div>
              <div className="p-1 max-h-[300px] overflow-y-auto">
                {MODES.map(({ mode: m, label, desc, icon: Icon }) => (
                  <button
                    key={m}
                    onClick={() => handleModeSelect(m)}
                    className={cn(
                      "w-full flex items-center gap-3 px-3 py-2.5 rounded-xl transition-colors text-left group",
                      mode === m ? "bg-[var(--muted)]" : "hover:bg-[var(--muted)]"
                    )}
                  >
                    <div className="w-8 h-8 rounded-lg bg-[var(--background)] flex items-center justify-center group-hover:scale-105 transition-transform border border-[var(--border)]">
                      <Icon size={16} className="text-[var(--foreground)]" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-[13px] font-medium text-[var(--foreground)] leading-tight mb-0.5">{label}</p>
                      <p className="text-[11px] text-[var(--muted-foreground)] truncate">{desc}</p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Text input */}
        <textarea
          ref={textareaRef}
          id="chat-composer"
          placeholder={mode === "text" ? "Message" : ""}
          value={text}
          onChange={e => setText(e.target.value)}
          onKeyDown={e => {
            if (e.key === "Enter" && !e.shiftKey && mode === "text") {
              e.preventDefault();
              handleTextSend();
            }
          }}
          onInput={e => {
            const el = e.currentTarget;
            el.style.height = "auto";
            el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
          }}
          rows={1}
          disabled={sending || disabled || mode !== "text"}
          className={cn(
            "flex-1 resize-none bg-transparent border-none",
            "px-3 py-4 text-[15px] text-[var(--foreground)]",
            "placeholder:text-[var(--muted-foreground)]",
            "focus-visible:outline-none",
            "min-h-[52px] max-h-48 leading-relaxed",
            mode !== "text" && "opacity-50 cursor-not-allowed"
          )}
        />

        {/* Action buttons right */}
        <div className="flex items-center gap-1 pr-3 pb-2.5 pt-2.5">
          {(!text.trim() && mode === "text") ? (
            <button
              disabled={disabled}
              className="w-9 h-9 rounded-full flex items-center justify-center text-[var(--muted-foreground)] hover:bg-[var(--muted)] hover:text-[var(--foreground)] transition-colors"
              title="Voice Message"
            >
              <Mic size={18} />
            </button>
          ) : (
            <button
              id="chat-send-btn"
              onClick={handleTextSend}
              disabled={(!text.trim() && mode === "text") || sending || disabled}
              className={cn(
                "h-9 w-9 rounded-full flex items-center justify-center transition-all",
                "bg-[var(--primary)] text-white shadow-md hover:shadow-lg hover:bg-[var(--primary-hover)] active:scale-95"
              )}
              aria-label="Send message"
            >
              {sending
                ? <Loader2 size={16} className="animate-spin" />
                : <Send size={15} className="ml-0.5" />
              }
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
