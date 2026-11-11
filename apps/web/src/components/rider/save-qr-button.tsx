"use client";

import QRCode from "qrcode";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button } from "./ui";

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = src;
  });
}

/** Draws a clean card — logo, QR, plate, place — as a PNG. */
async function drawCard(value: string, title: string, subtitle: string): Promise<Blob> {
  const W = 900;
  const H = 1200;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const c = canvas.getContext("2d");
  if (!c) throw new Error("canvas");
  c.fillStyle = "#ffffff";
  c.fillRect(0, 0, W, H);
  c.fillStyle = "#0a1b3a";
  c.fillRect(0, 0, W, 16);

  const logo = await loadImage("/rider/chlatpark-logo.png");
  if (logo) {
    const scale = Math.min(560 / logo.width, 160 / logo.height);
    const w = logo.width * scale;
    c.drawImage(logo, (W - w) / 2, 60, w, logo.height * scale);
  }

  const qr = document.createElement("canvas");
  await QRCode.toCanvas(qr, value, { errorCorrectionLevel: "Q", margin: 2, width: 640 });
  c.drawImage(qr, (W - 640) / 2, 260);

  const font = 'system-ui, -apple-system, "Noto Sans Khmer", sans-serif';
  c.textAlign = "center";
  c.fillStyle = "#0a1b3a";
  c.font = `800 64px ${font}`;
  c.fillText(title, W / 2, 990);
  c.fillStyle = "#5a6882";
  c.font = `500 36px ${font}`;
  c.fillText(subtitle, W / 2, 1050);
  c.font = `500 26px ${font}`;
  c.fillText("chlatpark.com", W / 2, 1140);

  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("encode"))), "image/png"),
  );
}

/**
 * "Save QR": on a phone the share sheet opens and the rider taps "Save
 * Image"; elsewhere the PNG downloads. The QR is the same one on screen —
 * "Change QR" (members) or "Get a new QR" (guests) still kills old copies.
 */
export function SaveQrButton({
  value,
  title,
  subtitle,
  fileName,
}: {
  value: string;
  title: string;
  subtitle: string;
  fileName: string;
}) {
  const t = useTranslations("rider.qrSave");
  const [state, setState] = useState<"idle" | "busy" | "done" | "error">("idle");

  async function save() {
    setState("busy");
    try {
      const blob = await drawCard(value, title, subtitle);
      const file = new File([blob], `${fileName}.png`, { type: "image/png" });
      if (navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: "ChlatPark QR" });
          setState("done");
          return;
        } catch (error) {
          if ((error as Error).name === "AbortError") {
            setState("idle");
            return;
          }
        }
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = file.name;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setState("done");
    } catch {
      setState("error");
    }
  }

  return (
    <div className="save-qr">
      <Button variant="secondary" icon="download" onClick={save} disabled={state === "busy"}>
        {state === "busy" ? t("saving") : t("save")}
      </Button>
      <small className={state === "error" ? "save-qr-error" : ""}>
        {state === "error" ? t("failed") : state === "done" ? t("saved") : t("warning")}
      </small>
    </div>
  );
}
