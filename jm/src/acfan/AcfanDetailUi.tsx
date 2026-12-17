import { useEffect, useRef, useState } from "react";
import { ArrowLeft, UserRound } from "lucide-react";
import { buildAcfanPlaybackUrl } from "./client";

export function DetailHeader(props: { title: string; back: () => void; login?: () => void }) {
  return (
    <header className="flex h-14 items-center gap-3 px-3">
      <button
        type="button"
        aria-label="返回"
        onClick={props.back}
        className="grid h-9 w-9 place-items-center rounded-full bg-accent text-accent-fg"
      >
        <ArrowLeft className="h-5 w-5" />
      </button>
      <h1 className="flex-1 text-base font-semibold">{props.title}</h1>
      {props.login ? (
        <button
          type="button"
          onClick={props.login}
          className="inline-flex h-9 items-center gap-1 rounded-full bg-accent/10 px-3 text-xs font-medium text-accent"
        >
          <UserRound className="h-4 w-4" />
          登录 A站
        </button>
      ) : null}
    </header>
  );
}

// Only source primitives drive signing. Updating comments, likes or the list
// of optional CDN routes must not replace the currently playing stream.
export function usePlaybackAddress(path: string, authKey: string, domain = "") {
  const [attempt, setAttempt] = useState(0);
  const previousAttempt = useRef(0);
  const [result, setResult] = useState<{
    path: string;
    authKey: string;
    domain: string;
    attempt: number;
    url: string | null;
    error: string | null;
  } | null>(null);
  useEffect(() => {
    setResult(null);
    if (!path) return;
    let active = true;
    const refresh = previousAttempt.current !== attempt;
    previousAttempt.current = attempt;
    const finish = (url: string | null, error: string | null) => {
      if (!active) return;
      active = false;
      window.clearTimeout(timer);
      setResult({ path, authKey, domain, attempt, url, error });
    };
    const timer = window.setTimeout(() => {
      finish(null, "获取播放地址超时，请重试或切换线路。");
    }, 20000);
    void buildAcfanPlaybackUrl(path, authKey, domain || undefined, refresh).then(
      (url) => finish(url || null, url ? null : "未获取到播放地址，请重试。"),
      (error) => finish(null, error instanceof Error ? error.message : String(error)),
    );
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [path, authKey, domain, attempt]);
  const current =
    result?.path === path &&
    result.authKey === authKey &&
    result.domain === domain &&
    result.attempt === attempt
      ? result
      : null;
  return {
    playUrl: current?.url ?? null,
    playError: current?.error ?? null,
    playLoading: Boolean(path && !current),
    retry: () => setAttempt((n) => n + 1),
  };
}
