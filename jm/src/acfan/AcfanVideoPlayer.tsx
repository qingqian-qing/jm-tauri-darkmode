import { useEffect, useRef, useState } from "react";
import Hls from "hls.js";

type AcfanVideoPlayerProps = {
  src: string | null;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
};

export default function AcfanVideoPlayer(props: AcfanVideoPlayerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const position = useRef(0);
  const [playerError, setPlayerError] = useState<string | null>(null);
  const [buffering, setBuffering] = useState(false);

  useEffect(() => {
    const video = videoRef.current;
    setPlayerError(null);
    setBuffering(false);
    if (!video || !props.src) return;
    const src = props.src;
    let hls: Hls | null = null;
    let timer: number | undefined;
    let native = false;
    let recovered = false;
    let stopped = false;
    const canNative = !!video.canPlayType("application/vnd.apple.mpegurl");
    const ready = () => {
      window.clearTimeout(timer);
      setBuffering(false);
    };
    const fail = (message: string) => {
      stopped = true;
      ready();
      hls?.destroy();
      hls = null;
      video.pause();
      setPlayerError(message);
    };
    const play = () => {
      if (!stopped) void video.play().catch(() => {
        // WebView may require a user gesture. Keep native controls accessible.
        if (!stopped && video.paused && video.readyState >= 2) ready();
      });
    };
    const wait = () => {
      if (stopped) return;
      setBuffering(true);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (video.readyState >= 3) ready();
        else fallback();
      }, 25000);
    };
    const nativeError = () => {
      if (!stopped && native && video.error) fail("原生播放失败，请切换线路或重试");
    };
    const fallback = () => {
      if (stopped) return;
      if (native || !canNative) return fail("播放失败，请切换线路或重试");
      hls?.destroy();
      hls = null;
      native = true;
      wait();
      video.src = src;
      play();
    };
    const remember = () => {
      if (video.currentTime > 0) position.current = video.currentTime;
    };
    const restore = () => {
      if (native && position.current > 0 && position.current < video.duration) {
        video.currentTime = position.current;
      }
    };
    video.addEventListener("timeupdate", remember);
    video.addEventListener("loadedmetadata", restore);
    video.addEventListener("waiting", wait);
    video.addEventListener("canplay", ready);
    video.addEventListener("playing", ready);
    video.addEventListener("error", nativeError);
    wait();
    // Android WebView may advertise HLS even when its native decoder cannot
    // load the signed playlist. Prefer MSE, with one native fallback.
    if (Hls.isSupported()) {
      const engine = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
        startPosition: position.current || -1,
        maxBufferLength: 45,
        maxMaxBufferLength: 90,
        backBufferLength: 15,
        capLevelToPlayerSize: true,
        debug: false,
      });
      hls = engine;
      engine.on(Hls.Events.MEDIA_ATTACHED, () => {
        if (!recovered) engine.loadSource(src);
        else play();
      });
      engine.on(Hls.Events.MANIFEST_PARSED, play);
      engine.on(Hls.Events.ERROR, (_event, data) => {
        if (!data.fatal || stopped || native) return;
        const status = data.response?.code;
        if (status === 401 || status === 403) {
          fail("播放授权无效或已过期，请检查账号权限后重试");
        } else if (!recovered && data.type === Hls.ErrorTypes.MEDIA_ERROR) {
          recovered = true;
          wait();
          engine.recoverMediaError();
        } else {
          // hls.js already retries transient network errors before fatal.
          fallback();
        }
      });
      engine.attachMedia(video);
    } else if (canNative) {
      fallback();
    } else {
      fail("当前设备不支持 HLS 播放");
    }

    return () => {
      stopped = true;
      window.clearTimeout(timer);
      video.removeEventListener("timeupdate", remember);
      video.removeEventListener("loadedmetadata", restore);
      video.removeEventListener("waiting", wait);
      video.removeEventListener("canplay", ready);
      video.removeEventListener("playing", ready);
      video.removeEventListener("error", nativeError);
      hls?.destroy();
      video.removeAttribute("src");
      video.load();
    };
  }, [props.src]);

  const error = props.error ?? playerError;

  return (
    <div className="relative overflow-hidden rounded-lg bg-black">
      <video
        ref={videoRef}
        className="aspect-video w-full bg-black"
        controls
        playsInline
        preload="auto"
      />
      {buffering && !props.loading && !error ? (
        <div className="pointer-events-none absolute inset-0 grid place-items-center text-xs text-white">
          <span className="rounded bg-black/60 px-3 py-1">正在缓冲…</span>
        </div>
      ) : null}
      {props.loading || error ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/70 px-4 text-center text-white">
          {props.loading ? (
            <>
              <span className="h-6 w-6 animate-spin rounded-full border-2 border-white/30 border-t-white" />
              <span className="text-xs">正在获取播放地址…</span>
            </>
          ) : (
            <>
              <span className="text-xs leading-5 text-white/85">{error}</span>
              {props.onRetry ? (
                <button
                  type="button"
                  onClick={props.onRetry}
                  className="rounded-pill bg-white/15 px-4 py-1.5 text-xs font-medium text-white hover:bg-white/25"
                >
                  重试
                </button>
              ) : null}
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
