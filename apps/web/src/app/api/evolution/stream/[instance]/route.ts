import { cookies } from "next/headers";
import { createClient } from "@/utils/supabase/server";

const POLL_MS = 2000;
const HEARTBEAT_MS = 20000;
const MAX_DURATION_MS = 300000; // 5 min
// Only fetch QR after the state has been non-open for this many consecutive polls.
// This prevents ghost QR generation on the very first reconnect poll.
const QR_DEBOUNCE_POLLS = 2;
// Minimum ms between QR fetches — matches WhatsApp QR expiry (~60s), we refresh at 45s
const QR_MIN_INTERVAL_MS = 45_000;

type ConnectionState =
  | "open"
  | "connecting"
  | "close"
  | "disconnected"
  | "not_found"   // instance does not exist in Evolution runtime
  | string;

interface StreamEvent {
  type: "connection_update" | "qrcode_updated" | "heartbeat" | "error" | "instance_not_found";
  state?: ConnectionState;
  qrBase64?: string;
  instanceName?: string;
  message?: string;
}

function sendSSE(controller: ReadableStreamDefaultController, event: StreamEvent) {
  const encoder = new TextEncoder();
  controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
}

/**
 * Returns the connection state, or "not_found" if Evolution returns 404.
 * Throws on unexpected errors so the caller can handle them.
 */
async function fetchConnectionState(
  instanceName: string,
  apiUrl: string,
  apiKey: string
): Promise<ConnectionState> {
  const url = `${apiUrl}/instance/connectionState/${encodeURIComponent(instanceName)}`;
  const res = await fetch(url, {
    headers: { apikey: apiKey },
    signal: AbortSignal.timeout(4000),
  });

  if (res.status === 404) return "not_found";
  if (!res.ok) return "disconnected";

  const data = await res.json();
  return data?.instance?.state || data?.state || "disconnected";
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ instance: string }> }
) {
  // ── Auth ─────────────────────────────────────────────────────────
  const cookieStore = await cookies();
  const supabase = await createClient(cookieStore);

  let user = null;
  const { searchParams } = new URL(request.url);
  const qpToken = searchParams.get("token");
  const authHeader = request.headers.get("Authorization");

  if (qpToken) {
    const { data } = await supabase.auth.getUser(qpToken);
    user = data?.user;
  } else if (authHeader?.startsWith("Bearer ")) {
    const { data } = await supabase.auth.getUser(authHeader.split(" ")[1]);
    user = data?.user;
  } else {
    const { data } = await supabase.auth.getUser();
    user = data?.user;
  }

  if (!user) return new Response("Unauthorized", { status: 401 });

  const { instance: instanceName } = await params;
  const apiUrl = process.env.EVOLUTION_API_URL;
  const apiKey = process.env.EVOLUTION_API_KEY;

  if (!apiUrl || !apiKey) return new Response("Server configuration error", { status: 500 });

  // ── SSE stream ───────────────────────────────────────────────────
  let closed = false;
  request.signal.addEventListener("abort", () => { closed = true; });

  const stream = new ReadableStream({
    async start(controller) {
      let lastState: ConnectionState = "";
      let pollTimer: ReturnType<typeof setTimeout> | null = null;
      let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
      const startedAt = Date.now();

      // QR debounce tracking
      let consecutiveNonOpenPolls = 0;
      let lastQrFetchAt = 0;
      // First poll flag — always emit state on first poll regardless of lastState
      let firstPoll = true;

      const cleanup = () => {
        closed = true;
        if (pollTimer) clearTimeout(pollTimer);
        if (heartbeatTimer) clearInterval(heartbeatTimer);
      };

      heartbeatTimer = setInterval(() => {
        if (closed) return;
        try { sendSSE(controller, { type: "heartbeat" }); } catch { cleanup(); }
      }, HEARTBEAT_MS);

      const poll = async () => {
        if (closed) { cleanup(); return; }

        if (Date.now() - startedAt > MAX_DURATION_MS) {
          cleanup();
          try { controller.close(); } catch { /* already closed */ }
          return;
        }

        try {
          const state = await fetchConnectionState(instanceName, apiUrl, apiKey);

          // ── Instance not in Evolution runtime ───────────────────
          if (state === "not_found") {
            console.log(`[SSE] ${instanceName}: instance not found in Evolution runtime`);
            // Tell the client once and stop polling — no point spamming a 404
            sendSSE(controller, {
              type: "instance_not_found",
              instanceName,
              message: `Instance "${instanceName}" does not exist in the Evolution runtime. DB record is stale.`,
            });
            cleanup();
            try { controller.close(); } catch { /* already closed */ }
            return;
          }

          // ── Emit state: always on first poll, then only on change ─
          const stateChanged = state !== lastState;
          if (firstPoll || stateChanged) {
            console.log(`[SSE] ${instanceName}: ${firstPoll ? "initial" : lastState} → ${state}`);
            lastState = state;
            sendSSE(controller, { type: "connection_update", state, instanceName });
          }
          firstPoll = false;

          // ── QR fetch logic (critical: never when connected) ──────
          if (state === "open") {
            // Instance is connected — reset debounce counter, never fetch QR
            consecutiveNonOpenPolls = 0;
          } else {
            // State is not open — increment consecutive non-open counter
            consecutiveNonOpenPolls += 1;

            const now = Date.now();
            const qrCooldownPassed = now - lastQrFetchAt >= QR_MIN_INTERVAL_MS;
            const debouncePassed = consecutiveNonOpenPolls >= QR_DEBOUNCE_POLLS;

            // Only fetch QR after debounce AND respecting minimum interval
            // This prevents ghost QR on the first poll after SSE reconnects
            if (debouncePassed && (qrCooldownPassed || lastQrFetchAt === 0)) {
              try {
                console.log(`[SSE] ${instanceName}: fetching QR (poll #${consecutiveNonOpenPolls}, state=${state})`);
                lastQrFetchAt = now;
                const connectUrl = `${apiUrl}/instance/connect/${encodeURIComponent(instanceName)}`;
                const connectRes = await fetch(connectUrl, {
                  headers: { apikey: apiKey },
                  signal: AbortSignal.timeout(8000),
                });
                if (connectRes.ok) {
                  const connectData = await connectRes.json();
                  const base64 = connectData?.base64;
                  if (base64) {
                    sendSSE(controller, {
                      type: "qrcode_updated",
                      qrBase64: base64.startsWith("data:")
                        ? base64
                        : `data:image/png;base64,${base64}`,
                      instanceName,
                    });
                  }
                }
              } catch { /* non-fatal — client still has last QR */ }
            }
          }
        } catch (err) {
          console.warn(`[SSE] poll error for ${instanceName}:`, err);
        }

        if (!closed) {
          pollTimer = setTimeout(poll, POLL_MS);
        }
      };

      await poll();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
