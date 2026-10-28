"use client";
import { useEffect, useState } from 'react';
export function MusicAudioPreview({ id, uploaded, url, download, onDuration }: { id: string; uploaded: boolean; url: string; download: (path: string, signal?: AbortSignal) => Promise<Blob>; onDuration: (seconds: number) => void }) {
  const [blobUrl, setBlobUrl] = useState(''); const [error, setError] = useState('');
  useEffect(() => {
    if (!uploaded) return;
    const controller = new AbortController(); let objectUrl = ''; let alive = true;
    download(`/v1/music/moderation/${encodeURIComponent(id)}/audio`, controller.signal).then(blob => { if (!alive) return; objectUrl = URL.createObjectURL(blob); setBlobUrl(objectUrl); }).catch(e => { if (alive) setError((e as Error).message); });
    return () => { alive = false; controller.abort(); if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [id, uploaded, download]);
  if (error) return <p role="alert" className="text-sm text-red-700">{error}</p>;
  if (uploaded && !blobUrl) return <p role="status" className="text-sm text-slate-600">در حال دریافت فایل…</p>;
  return <audio className="w-full" controls preload="metadata" src={uploaded ? blobUrl : url} onLoadedMetadata={e => { const seconds = e.currentTarget.duration; if (Number.isFinite(seconds) && seconds > 0 && seconds <= 86400) onDuration(Math.ceil(seconds)); }}/>
}
