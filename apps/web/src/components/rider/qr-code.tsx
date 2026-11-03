"use client";

import QRCode from "qrcode";
import { useEffect, useState } from "react";

/**
 * A QR code drawn in the browser from `value` (a SmartPass, a registration
 * QR, an exit pass, a KHQR). Nothing leaves the page: the code is drawn from
 * the value already on it. Error correction "Q", like the prototype, so a
 * cracked phone screen still scans.
 */
export function QrCode({
  value,
  faded = false,
  label,
  size = 220,
}: {
  value: string;
  faded?: boolean;
  /** What the code is, for screen readers. */
  label: string;
  size?: number;
}) {
  const [svg, setSvg] = useState("");

  useEffect(() => {
    let live = true;
    void QRCode.toString(value, { type: "svg", errorCorrectionLevel: "Q", margin: 1 }).then(
      (text) => {
        if (live) setSvg(text);
      },
    );
    return () => {
      live = false;
    };
  }, [value]);

  return (
    <div
      className={`qr-code ${faded ? "qr-faded" : ""}`}
      role="img"
      aria-label={label}
      data-qr-value={value}
      style={{ width: size, height: size }}
      // The SVG is generated here by the `qrcode` library from our own value.
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}
