"use client";

import { useEffect, useId, useRef } from "react";

/**
 * The tablet camera reading QR codes (`html5-qrcode`, the library in the
 * workspace catalogue). It uses the back camera, reads QR codes only, and
 * calls `onScan` once per code — the same code is ignored for a few seconds
 * so one QR held in front of the camera is not sent twice.
 *
 * The library is loaded only in the browser, when the scanner opens. If the
 * camera cannot start (no camera, permission refused, an insecure page), the
 * scanner says so and the guard types the code instead. To try the camera
 * again, the parent mounts a new scanner (a new `key`).
 */
export type CameraState = "starting" | "ready" | "blocked" | "off";

// When the scanner closes while the camera is still starting (a code was
// typed, or a scan opened the next screen), the browser rejects the video's
// pending `play()` with an AbortError the library does not catch. It is
// expected and harmless; keep it out of the error log so real errors stand
// out. Nothing else is silenced.
if (typeof window !== "undefined") {
  window.addEventListener("unhandledrejection", (event) => {
    const reason: unknown = event.reason;
    if (
      reason instanceof DOMException &&
      reason.name === "AbortError" &&
      /play\(\)/.test(reason.message)
    ) {
      event.preventDefault();
    }
  });
}

export function CameraScanner({
  active,
  onScan,
  onState,
}: {
  /** False while a scan is being checked or a result is shown. */
  active: boolean;
  onScan: (text: string) => void;
  onState: (state: CameraState) => void;
}) {
  const elementId = `qr-camera-${useId().replace(/:/g, "")}`;
  const onScanRef = useRef(onScan);
  const onStateRef = useRef(onState);
  const lastRef = useRef<{ text: string; at: number } | null>(null);

  useEffect(() => {
    onScanRef.current = onScan;
    onStateRef.current = onState;
  });

  useEffect(() => {
    if (!active) {
      onStateRef.current("off");
      return;
    }
    let cancelled = false;
    let stop: (() => Promise<void>) | null = null;
    onStateRef.current("starting");

    void (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("no camera API");
        const { Html5Qrcode, Html5QrcodeSupportedFormats } = await import("html5-qrcode");
        if (cancelled) return;
        const scanner = new Html5Qrcode(elementId, {
          formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE],
          // The browser's own QR reader where it has one (Chrome, Android);
          // the library's reader everywhere else (Safari on an iPad).
          experimentalFeatures: { useBarCodeDetectorIfSupported: true },
          verbose: false,
        });
        // The whole picture is read, not only the frame drawn on screen: a
        // rider holding the phone a little off-centre is still read.
        await scanner.start(
          { facingMode: "environment" },
          { fps: 10 },
          (text) => {
            const now = Date.now();
            const last = lastRef.current;
            if (last && last.text === text && now - last.at < 4000) return;
            lastRef.current = { text, at: now };
            onScanRef.current(text);
          },
          () => {
            // Most frames hold no QR code: not an error.
          },
        );
        stop = async () => {
          try {
            await scanner.stop();
            scanner.clear();
          } catch {
            // Already stopped.
          }
        };
        if (cancelled) {
          await stop();
          return;
        }
        onStateRef.current("ready");
      } catch {
        if (!cancelled) onStateRef.current("blocked");
      }
    })();

    return () => {
      cancelled = true;
      void stop?.();
    };
  }, [active, elementId]);

  return (
    <div className="camera-live">
      <div id={elementId} className="camera-live-video" />
    </div>
  );
}
