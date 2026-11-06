"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";

import { riderErrorKey, SIGNED_OUT } from "@/lib/rider/codes";

import { RiderIcon } from "./icon";

/**
 * Shrink a phone photo to a JPEG of at most 1600 pixels a side before it is
 * sent: a 12-megapixel photo becomes a few hundred kilobytes, and an iPhone's
 * HEIC or a PNG screenshot becomes the JPEG the API accepts.
 */
async function shrinkPhoto(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("encode"))),
      "image/jpeg",
      0.85,
    ),
  );
}

/**
 * "Add a clear photo" (Figma upload card): choose or take a photo, it is
 * shrunk, sent through `/api/rider/photo`, and the card says it is done.
 */
export function PhotoUpload({
  kind,
  registrationId,
  title,
  hint,
  initiallyDone = false,
  onDone,
  refreshOnDone = false,
}: {
  kind: "me" | "motorcycle";
  registrationId?: string;
  title: string;
  hint: string;
  initiallyDone?: boolean;
  onDone?: () => void;
  /** Re-render the server page after a successful upload. */
  refreshOnDone?: boolean;
}) {
  const t = useTranslations("rider.photo");
  const te = useTranslations("rider.errors");
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const [state, setState] = useState<"idle" | "sending" | "done" | "error">(
    initiallyDone ? "done" : "idle",
  );
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<string | null>(null);

  async function send(file: File) {
    setState("sending");
    setError("");
    try {
      const blob = await shrinkPhoto(file).catch(() => file);
      const form = new FormData();
      form.append("photo", blob, "photo.jpg");
      const query = kind === "me" ? "kind=me" : `kind=motorcycle&registration=${registrationId}`;
      const answer = await fetch(`/api/rider/photo?${query}`, { method: "POST", body: form });
      const payload = (await answer.json().catch(() => null)) as {
        ok?: boolean;
        code?: string;
      } | null;
      if (payload?.ok) {
        setPreview(URL.createObjectURL(blob));
        setState("done");
        onDone?.();
        // Server pages (the registration page) show what changed — the QR
        // appears once every photo is in.
        if (refreshOnDone) router.refresh();
        return;
      }
      if (payload?.code === SIGNED_OUT) {
        window.location.assign(
          `/api/session/refresh?next=${encodeURIComponent(window.location.pathname)}`,
        );
        return;
      }
      setError(te(riderErrorKey(payload?.code ?? "UNKNOWN_ERROR")));
      setState("error");
    } catch {
      setError(te("network"));
      setState("error");
    }
  }

  return (
    <div className="field">
      <span className="field-label">{title}</span>
      <button
        type="button"
        className={`upload ${state === "done" ? "upload-done" : ""}`}
        onClick={() => input.current?.click()}
        disabled={state === "sending"}
      >
        <span className="upload-icon">
          {preview ? (
            // A local preview of the photo just sent.
            <img src={preview} alt="" />
          ) : (
            <RiderIcon name={state === "done" ? "checkCircle" : "camera"} size={24} />
          )}
        </span>
        <span>
          <strong>{state === "done" ? t("added") : title}</strong>
          <small>{state === "sending" ? t("sending") : hint}</small>
        </span>
        <span className="upload-action">{state === "done" ? t("change") : t("upload")}</span>
      </button>
      <input
        ref={input}
        type="file"
        accept="image/*"
        capture={kind === "me" ? "user" : "environment"}
        hidden
        data-photo-kind={kind}
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void send(file);
          event.target.value = "";
        }}
      />
      {state === "error" && (
        <span className="field-error" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}
