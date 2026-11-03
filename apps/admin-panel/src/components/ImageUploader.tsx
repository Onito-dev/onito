"use client";

import React, { useCallback, useRef, useState } from "react";
import { ImagePlus, Link2, Loader2, Star, Trash2, UploadCloud } from "lucide-react";
import { useAuth } from "@/context/AuthContext";

/** Mirrors the backend's ceiling (`MAX_IMAGE_BYTES`) so the user gets an instant answer. */
const MAX_BYTES = 5 * 1024 * 1024;
const ACCEPT = "image/png,image/jpeg,image/webp,image/gif,image/avif";

type Props = {
  /** Current image URLs, in display order. The first one is the cover. */
  value: string[];
  onChange: (urls: string[]) => void;
  /** Single-image mode replaces the list instead of appending to it. */
  multiple?: boolean;
  label?: string;
  hint?: string;
  onUploadingChange?: (uploading: boolean) => void;
};

/**
 * Upload product images by drag-and-drop, file picker or pasted URL.
 *
 * Files are POSTed raw to `/v1/uploads/images` (see `api.uploads.image`), which
 * stores them and hands back a public URL — so nothing here needs to know where
 * the backend keeps its files. A URL can still be typed in by hand, which is the
 * only way to reference an image hosted somewhere else.
 */
export function ImageUploader({ value, onChange, multiple = true, label, hint, onUploadingChange }: Props) {
  const { api } = useAuth();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(0);
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);
  const [urlOpen, setUrlOpen] = useState(false);
  const [urlDraft, setUrlDraft] = useState("");

  const uploading = busy > 0;

  const addFiles = useCallback(
    async (files: FileList | File[]) => {
      const list = Array.from(files);
      if (!list.length) return;
      setError("");

      const accepted: File[] = [];
      for (const file of list) {
        if (!file.type.startsWith("image/")) {
          setError(`«${file.name}» تصویر نیست و آپلود نشد.`);
          continue;
        }
        if (file.size > MAX_BYTES) {
          setError(`حجم «${file.name}» بیشتر از ۵ مگابایت است.`);
          continue;
        }
        accepted.push(file);
      }
      if (!accepted.length) return;

      // Single-image mode: uploading a new cover replaces the old one, but only
      // AFTER the new upload succeeds — a failed upload must not blank the field.
      const toSend = multiple ? accepted : accepted.slice(0, 1);
      setBusy((n) => n + toSend.length);
      onUploadingChange?.(true);

      const uploaded: string[] = [];
      for (const file of toSend) {
        try {
          const stored = await api.uploads.image(file, file.name);
          uploaded.push(stored.url);
        } catch (err) {
          setError(
            err instanceof Error ? err.message : `آپلود «${file.name}» انجام نشد.`
          );
        } finally {
          setBusy((n) => n - 1);
        }
      }

      onUploadingChange?.(false);
      if (uploaded.length) {
        onChange(multiple ? [...value, ...uploaded] : uploaded);
      }
    },
    [api, multiple, onChange, onUploadingChange, value]
  );

  const removeAt = (index: number) => onChange(value.filter((_, i) => i !== index));

  const makeCover = (index: number) => {
    const next = [...value];
    const [picked] = next.splice(index, 1);
    onChange([picked, ...next]);
  };

  const addUrl = () => {
    const url = urlDraft.trim();
    if (!url) return;
    onChange(multiple ? [...value, url] : [url]);
    setUrlDraft("");
    setUrlOpen(false);
  };

  return (
    <div className="space-y-2">
      {label ? (
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-xs font-semibold text-slate-700">{label}</span>
          <button
            type="button"
            onClick={() => setUrlOpen((v) => !v)}
            className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-semibold text-sky-600 hover:text-sky-700"
          >
            <Link2 className="h-3 w-3" />
            افزودن با آدرس تصویر
          </button>
        </div>
      ) : null}

      {urlOpen ? (
        <div className="flex gap-2">
          <input
            dir="ltr"
            autoFocus
            className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-violet-400 focus:ring-2 focus:ring-violet-100"
            placeholder="https://example.com/box.jpg"
            value={urlDraft}
            onChange={(e) => setUrlDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addUrl();
              }
            }}
          />
          <button
            type="button"
            onClick={addUrl}
            className="cursor-pointer rounded-xl bg-slate-900 px-3 py-2 text-xs font-bold text-white hover:bg-slate-800"
          >
            افزودن
          </button>
        </div>
      ) : null}

      {/* Drop zone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (e.dataTransfer?.files?.length) void addFiles(e.dataTransfer.files);
        }}
        onClick={() => !uploading && inputRef.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") inputRef.current?.click();
        }}
        className={`flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed px-4 py-6 text-center transition-colors ${
          dragging
            ? "border-violet-400 bg-violet-50"
            : "border-slate-300 bg-slate-50 hover:border-violet-300 hover:bg-violet-50/50"
        }`}
      >
        {uploading ? (
          <Loader2 className="h-6 w-6 animate-spin text-violet-600" />
        ) : (
          <UploadCloud className="h-6 w-6 text-violet-500" />
        )}
        <span className="text-xs font-bold text-slate-700">
          {uploading
            ? `در حال آپلود… (${busy} فایل)`
            : dragging
              ? "فایل را همین‌جا رها کنید"
              : "تصویر را بکشید و رها کنید یا کلیک کنید"}
        </span>
        <span className="text-[11px] text-slate-400">
          PNG، JPG، WEBP، GIF یا AVIF — حداکثر ۵ مگابایت
        </span>
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPT}
          multiple={multiple}
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.length) void addFiles(e.target.files);
            // Reset so selecting the same file twice still fires a change.
            e.target.value = "";
          }}
        />
      </div>

      {hint ? <p className="text-[11px] text-slate-400">{hint}</p> : null}

      {error ? (
        <p className="rounded-xl bg-rose-50 px-3 py-2 text-[11px] font-semibold text-rose-700">
          {error}
        </p>
      ) : null}

      {value.length ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {value.map((url, index) => (
            <div
              key={`${url}-${index}`}
              className="group relative overflow-hidden rounded-xl border border-slate-200 bg-slate-50"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={url}
                alt={`تصویر ${index + 1}`}
                className="h-24 w-full object-cover"
                onError={(e) => {
                  (e.target as HTMLImageElement).style.opacity = "0.25";
                }}
              />
              {index === 0 && multiple ? (
                <span className="absolute right-1 top-1 rounded-lg bg-violet-600/90 px-1.5 py-0.5 text-[10px] font-bold text-white">
                  کاور
                </span>
              ) : null}
              <div className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-1 bg-slate-900/70 p-1 opacity-0 transition-opacity group-hover:opacity-100">
                {multiple && index !== 0 ? (
                  <button
                    type="button"
                    title="انتخاب به‌عنوان کاور"
                    onClick={() => makeCover(index)}
                    className="cursor-pointer rounded-md p-1 text-white hover:bg-white/20"
                  >
                    <Star className="h-3.5 w-3.5" />
                  </button>
                ) : null}
                <button
                  type="button"
                  title="حذف تصویر"
                  onClick={() => removeAt(index)}
                  className="cursor-pointer rounded-md p-1 text-white hover:bg-white/20"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="flex items-center gap-1.5 text-[11px] text-slate-400">
          <ImagePlus className="h-3.5 w-3.5" />
          هنوز تصویری اضافه نشده است.
        </p>
      )}
    </div>
  );
}
