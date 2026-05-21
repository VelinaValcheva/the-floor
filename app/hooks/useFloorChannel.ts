"use client";

import { useCallback, useEffect, useRef } from "react";

/**
 * Shared hook for BroadcastChannel lifecycle management.
 * Creates one channel instance on mount, closes on unmount.
 * Uses a ref for the message handler so the listener never re-registers.
 */
export function useFloorChannel(
  channelName: string,
  onMessage?: (event: MessageEvent) => void
) {
  const channelRef = useRef<BroadcastChannel | null>(null);
  const onMessageRef = useRef(onMessage);

  // Keep the handler ref current on every render
  useEffect(() => {
    onMessageRef.current = onMessage;
  });

  // Create channel once, close on unmount
  useEffect(() => {
    const ch = new BroadcastChannel(channelName);
    channelRef.current = ch;

    ch.addEventListener("message", (e: MessageEvent) => {
      onMessageRef.current?.(e);
    });

    return () => {
      ch.close();
      channelRef.current = null;
    };
  }, [channelName]);

  const postMessage = useCallback((data: unknown) => {
    channelRef.current?.postMessage(data);
  }, []);

  return { postMessage };
}
