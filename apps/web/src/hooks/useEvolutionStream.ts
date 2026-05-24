/**
 * useEvolutionStream
 *
 * Subscribes to the /api/evolution/stream/[instance] SSE endpoint.
 * Automatically reconnects on drops (exponential backoff, max 30s).
 * Returns live connection state and QR code — no polling needed in components.
 *
 * Bug fix: mountedRef is now reset to true at the start of every connect() call so
 * the stream reliably reconnects after the first drop. A separate `stoppedRef` tracks
 * deliberate user-initiated stops (e.g., before delete) to suppress auto-reconnect.
 */

import { useEffect, useRef, useCallback, useState } from "react";
import type { MutableRefObject } from "react";
import { getAccessToken } from "@/utils/supabase/browser-singleton";

export type EvoConnectionState =
  | "open"
  | "connecting"
  | "close"
  | "disconnected"
  | "not_found"    // instance missing from Evolution runtime (stale DB record)
  | "unknown";

interface StreamEvent {
  type: "connection_update" | "qrcode_updated" | "heartbeat" | "error" | "instance_not_found";
  state?: EvoConnectionState;
  qrBase64?: string;
  instanceName?: string;
  message?: string;
}

interface UseEvolutionStreamOptions {
  instanceName: string | null;
  onConnected?: () => void;
  onDisconnected?: () => void;
  /** Called when Evolution returns 404 — the DB record is stale */
  onNotFound?: () => void;
  /** Assign a stop function to this ref to imperatively close the stream from the parent */
  stopRef?: MutableRefObject<(() => void) | null>;
}

interface UseEvolutionStreamResult {
  connectionState: EvoConnectionState;
  qrCode: string | null;
  isStreaming: boolean;
  /** Call this to immediately close the stream without triggering reconnect */
  stop: () => void;
}

const BACKOFF_BASE_MS = 1000;
const BACKOFF_MAX_MS = 30000;

export function useEvolutionStream({
  instanceName,
  onConnected,
  onDisconnected,
  onNotFound,
  stopRef,
}: UseEvolutionStreamOptions): UseEvolutionStreamResult {
  const [connectionState, setConnectionState] = useState<EvoConnectionState>("unknown");
  const [qrCode, setQrCode] = useState<string | null>(null);
  const [isStreaming, setIsStreaming] = useState(false);

  const esRef = useRef<EventSource | null>(null);
  const retryCountRef = useRef(0);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevStateRef = useRef<EvoConnectionState>("unknown");

  /**
   * stoppedRef — set to true ONLY when the user deliberately calls stop() (e.g. before delete).
   * This is separate from the per-connection lifecycle so that auto-reconnect is not suppressed
   * after ordinary SSE errors/drops.
   */
  const stoppedRef = useRef(false);

  // Keep callbacks stable with refs
  const onConnectedRef = useRef(onConnected);
  const onDisconnectedRef = useRef(onDisconnected);
  const onNotFoundRef = useRef(onNotFound);
  useEffect(() => { onConnectedRef.current = onConnected; }, [onConnected]);
  useEffect(() => { onDisconnectedRef.current = onDisconnected; }, [onDisconnected]);
  useEffect(() => { onNotFoundRef.current = onNotFound; }, [onNotFound]);

  /** Close the current EventSource without marking as user-stopped. */
  const closeEventSource = useCallback(() => {
    if (esRef.current) {
      esRef.current.close();
      esRef.current = null;
    }
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
    setIsStreaming(false);
  }, []);

  /** Imperatively stop — sets stoppedRef so auto-reconnect is permanently suppressed. */
  const stop = useCallback(() => {
    stoppedRef.current = true;
    closeEventSource();
  }, [closeEventSource]);

  // Expose stop via stopRef for imperative teardown (e.g., before delete)
  useEffect(() => {
    if (stopRef) stopRef.current = stop;
  }, [stopRef, stop]);

  const connect = useCallback(async (name: string) => {
    // If deliberately stopped by user, do not reconnect
    if (stoppedRef.current) return;

    // ── FIX 2: Close existing connection before opening new one ──
    // Do NOT set stoppedRef here — we're reconnecting, not stopping
    closeEventSource();

    // Get auth token from singleton (no new autoRefreshToken timer spawned)
    let token: string | undefined;
    try {
      token = (await getAccessToken()) ?? undefined;
    } catch { /* proceed without token — server cookie auth will be used */ }

    // Guard again: user may have called stop() during the async token fetch
    if (stoppedRef.current) return;

    const url = token
      ? `/api/evolution/stream/${encodeURIComponent(name)}?token=${token}`
      : `/api/evolution/stream/${encodeURIComponent(name)}`;

    // EventSource doesn't support custom headers — we pass token as query param
    // The SSE route will also check cookie-based auth as fallback
    const es = new EventSource(url);
    esRef.current = es;

    es.onopen = () => {
      if (stoppedRef.current || esRef.current !== es) return;
      retryCountRef.current = 0;
      setIsStreaming(true);
      console.log(`[SSE] connected for ${name}`);
    };

    es.onmessage = (event) => {
      if (stoppedRef.current || esRef.current !== es) return;
      try {
        const payload: StreamEvent = JSON.parse(event.data);

        if (payload.type === "instance_not_found") {
          console.log(`[SSE] instance_not_found — stopping stream`);
          setConnectionState("not_found");
          // Close immediately — don't retry, the instance is gone
          es.close();
          esRef.current = null;
          setIsStreaming(false);
          onNotFoundRef.current?.();
          return;
        }

        if (payload.type === "connection_update" && payload.state) {
          const newState = payload.state as EvoConnectionState;
          console.log(`[SSE] connection_update: ${prevStateRef.current} → ${newState}`);

          setConnectionState(newState);

          if (newState === "open" && prevStateRef.current !== "open") {
            // ── Connected: clear QR immediately ──
            setQrCode(null);
            onConnectedRef.current?.();
          } else if (newState !== "open" && prevStateRef.current === "open") {
            onDisconnectedRef.current?.();
          }

          prevStateRef.current = newState;
        }

        if (payload.type === "qrcode_updated" && payload.qrBase64) {
          // Safety guard: never apply a QR update if we're already in connected state
          if (prevStateRef.current !== "open") {
            console.log(`[SSE] qrcode_updated`);
            setQrCode(payload.qrBase64);
          } else {
            console.log(`[SSE] qrcode_updated ignored — state is open (already connected)`);
          }
        }
        // heartbeat — no action needed
      } catch (err) {
        console.warn("[SSE] failed to parse event:", err);
      }
    };

    es.onerror = () => {
      // If deliberately stopped or this is a stale EventSource, ignore
      if (stoppedRef.current || esRef.current !== es) return;
      console.warn(`[SSE] stream error for ${name}`);
      setIsStreaming(false);
      es.close();
      if (esRef.current === es) esRef.current = null;

      // Exponential backoff reconnect
      const delay = Math.min(
        BACKOFF_BASE_MS * 2 ** retryCountRef.current,
        BACKOFF_MAX_MS
      );
      retryCountRef.current += 1;
      console.log(`[SSE] reconnecting in ${delay}ms (attempt ${retryCountRef.current})`);

      retryTimerRef.current = setTimeout(() => {
        if (!stoppedRef.current) connect(name);
      }, delay);
    };
  }, [closeEventSource]);

  useEffect(() => {
    // Reset stopped flag whenever instanceName changes (new connection lifecycle)
    stoppedRef.current = false;
    prevStateRef.current = "unknown";

    if (instanceName) {
      connect(instanceName);
    }
    return () => {
      // On cleanup: close EventSource but do NOT permanently set stoppedRef —
      // React StrictMode double-invokes effects; we want to reconnect on remount.
      closeEventSource();
    };
  }, [instanceName, connect, closeEventSource]);

  return { connectionState, qrCode, isStreaming, stop };
}
