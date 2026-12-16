import { useEffect, useState } from "react";
import { ImageOff } from "lucide-react";

const resolvedCache = new Map<string, string>();
const fetching = new Map<string, Promise<string | null>>();

function withThumbSuffix(url: string, suffix = "320"): string | null {
  if (!url || /auth_key=/i.test(url) || /\.gif(\?|$)/i.test(url)) return null;
  try {
    const parsed = new URL(url);
    if (parsed.pathname.endsWith(`_${suffix}`)) return null;
    parsed.pathname = `${parsed.pathname}_${suffix}`;
    return parsed.toString();
  } catch {
    return null;
  }
}

async function loadImageFile(urls: string[]): Promise<string | null> {
  const { invoke, convertFileSrc } = await import("@tauri-apps/api/core");
  for (const url of urls) {
    if (resolvedCache.has(url)) return resolvedCache.get(url) ?? null;
    const existing = fetching.get(url);
    if (existing) {
      const result = await existing;
      if (result) return result;
      continue;
    }
    const task = (async () => {
      try {
        const path = await invoke<string>("acfan_image_cache", { url });
        if (!path) return null;
        const localUrl = convertFileSrc(path, "jmcache");
        resolvedCache.set(url, localUrl);
        return localUrl;
      } catch {
        return null;
      } finally {
        fetching.delete(url);
      }
    })();
    fetching.set(url, task);
    const result = await task;
    if (result) return result;
  }
  return null;
}

type AcfanImageProps = {
  src: string;
  alt?: string;
  className?: string;
  thumb?: boolean;
};

function candidateUrls(src: string, thumb: boolean): string[] {
  const clean = src.trim();
  if (!clean) return [];
  if (thumb) {
    const suffixed = withThumbSuffix(clean);
    if (suffixed && suffixed !== clean) return [suffixed, clean];
  }
  return [clean];
}

/**
 * AcFan cover images are XOR-masked; `acfan_image_cache` decodes them on the
 * native side and returns a file under the read-cache directory, which the
 * `jmcache` protocol serves to the WebView.
 */
export default function AcfanImage(props: AcfanImageProps) {
  const src = props.src?.trim() ?? "";
  const thumb = props.thumb !== false;
  const [localUrl, setLocalUrl] = useState<string | null>(() => resolvedCache.get(src) ?? null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
    if (!src) {
      setLocalUrl(null);
      return;
    }
    const immediate = resolvedCache.get(src) ?? resolvedCache.get(candidateUrls(src, thumb)[0]);
    if (immediate) {
      setLocalUrl(immediate);
      return;
    }
    let cancelled = false;
    setLocalUrl(null);
    const urls = candidateUrls(src, thumb);
    void (async () => {
      let result: string | null = null;
      for (const url of urls) {
        result = await loadImageFile([url]);
        if (result) break;
      }
      if (cancelled) return;
      if (result) setLocalUrl(result);
      else setFailed(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [src, thumb]);

  if (!src || failed || (!localUrl && !src)) {
    return (
      <div
        className={`${props.className ?? ""} flex items-center justify-center bg-zinc-100 text-zinc-400`}
        role="img"
        aria-label={props.alt ? `${props.alt} 暂无封面` : "暂无封面"}
      >
        <ImageOff className="h-5 w-5" aria-hidden="true" />
      </div>
    );
  }

  if (!localUrl) {
    return <div className={`${props.className ?? ""} animate-pulse bg-zinc-200`} aria-hidden="true" />;
  }

  return (
    <img
      src={localUrl}
      alt={props.alt ?? ""}
      className={`${props.className ?? ""} bg-zinc-100`}
      onError={() => setFailed(true)}
    />
  );
}
