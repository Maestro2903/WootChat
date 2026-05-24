import { cookies } from "next/headers";
import { createClient } from "@/utils/supabase/server";
import { writeFile, mkdir } from "fs/promises";
import { join, extname } from "path";
import { randomUUID } from "crypto";

// ──────────────────────────────────────────────────────────────────────────────
// MIME allowlists & size limits per media category
// ──────────────────────────────────────────────────────────────────────────────

const AUDIO_MIMES = new Set([
  "audio/mpeg", "audio/mp3", "audio/ogg", "audio/opus",
  "audio/wav", "audio/webm", "audio/aac", "audio/mp4",
]);

const MEDIA_MIMES = new Set([
  // Images
  "image/jpeg", "image/png", "image/gif", "image/webp",
  // Videos
  "video/mp4", "video/webm", "video/quicktime", "video/mpeg",
  // Documents
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "text/plain", "text/csv",
  "application/zip", "application/x-zip-compressed",
]);

const STICKER_MIMES = new Set([
  "image/webp", "image/gif",
]);

const SIZE_LIMITS: Record<string, number> = {
  audio: 16 * 1024 * 1024,   // 16 MB
  media: 64 * 1024 * 1024,   // 64 MB
  sticker: 512 * 1024,       // 512 KB
};

function getMimeSet(type: string): Set<string> {
  if (type === "audio") return AUDIO_MIMES;
  if (type === "sticker") return STICKER_MIMES;
  return MEDIA_MIMES;
}

function mimeToExt(mime: string): string {
  const map: Record<string, string> = {
    "image/jpeg": ".jpg", "image/png": ".png", "image/gif": ".gif",
    "image/webp": ".webp", "audio/mpeg": ".mp3", "audio/ogg": ".ogg",
    "audio/opus": ".opus", "audio/wav": ".wav", "audio/webm": ".weba",
    "audio/aac": ".aac", "audio/mp4": ".m4a",
    "video/mp4": ".mp4", "video/webm": ".webm", "video/quicktime": ".mov",
    "application/pdf": ".pdf",
  };
  return map[mime] ?? "";
}

/**
 * POST /api/messages/upload
 *
 * Accepts multipart/form-data with:
 *   - `file`  — the media file (Blob)
 *   - `type`  — 'audio' | 'media' | 'sticker'
 *
 * Validates MIME type and file size, writes to /uploads/{uuid}{ext},
 * and returns { url, mimetype, fileName, sizeBytes }.
 *
 * The returned URL is relative (/uploads/...) and will only be accessible
 * by Evolution API if the app is publicly reachable. For local dev,
 * the endpoint also returns a base64 data URI as a fallback.
 */
export async function POST(request: Request) {
  // ── Auth ───────────────────────────────────────────────────────────────────
  const cookieStore = await cookies();
  const supabase = await createClient(cookieStore);

  let user = null;
  const authHeader = request.headers.get("Authorization");
  if (authHeader?.startsWith("Bearer ")) {
    const { data } = await supabase.auth.getUser(authHeader.split(" ")[1]);
    user = data?.user;
  } else {
    const { data } = await supabase.auth.getUser();
    user = data?.user;
  }

  if (!user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  // ── Parse multipart ────────────────────────────────────────────────────────
  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return Response.json({ error: "Invalid multipart form data" }, { status: 400 });
  }

  const file = formData.get("file") as File | null;
  const type = (formData.get("type") as string | null) ?? "media";

  if (!file || !(file instanceof File)) {
    return Response.json({ error: "Missing 'file' field" }, { status: 400 });
  }

  if (!["audio", "media", "sticker"].includes(type)) {
    return Response.json({ error: "Invalid 'type'. Must be audio | media | sticker" }, { status: 400 });
  }

  // ── MIME validation ────────────────────────────────────────────────────────
  const mimetype = file.type || "application/octet-stream";
  const allowedMimes = getMimeSet(type);

  if (!allowedMimes.has(mimetype)) {
    return Response.json(
      { error: `MIME type '${mimetype}' is not allowed for '${type}' uploads` },
      { status: 422 }
    );
  }

  // ── Size validation ────────────────────────────────────────────────────────
  const sizeLimit = SIZE_LIMITS[type];
  if (file.size > sizeLimit) {
    const limitMb = Math.round(sizeLimit / 1024 / 1024);
    return Response.json(
      { error: `File too large. Maximum size for ${type} is ${limitMb}MB. Got ${(file.size / 1024 / 1024).toFixed(1)}MB.` },
      { status: 413 }
    );
  }

  // ── Store file ─────────────────────────────────────────────────────────────
  const arrayBuffer = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);

  const ext = extname(file.name) || mimeToExt(mimetype) || ".bin";
  const uuid = randomUUID();
  const fileName = `${uuid}${ext}`;
  const uploadsDir = join(process.cwd(), "uploads");

  try {
    await mkdir(uploadsDir, { recursive: true });
    await writeFile(join(uploadsDir, fileName), buffer);
  } catch (err) {
    console.error("[Upload] Failed to write file:", err);
    return Response.json({ error: "Failed to save uploaded file" }, { status: 500 });
  }

  // ── Build base64 fallback (for local dev where Evolution can't reach /uploads) ──
  const base64 = `data:${mimetype};base64,${buffer.toString("base64")}`;

  console.log(
    `[Upload] user=${user.id} type=${type} mime=${mimetype} size=${file.size} file=${fileName}`
  );

  return Response.json({
    success: true,
    url: `/uploads/${fileName}`,
    base64,
    mimetype,
    fileName: file.name || fileName,
    sizeBytes: file.size,
  });
}
