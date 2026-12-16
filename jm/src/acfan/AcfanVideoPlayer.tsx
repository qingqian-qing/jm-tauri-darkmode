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
  const [playerError, setPlayerError] = useState<string | null>(null);

  useEffect(() => {
    const video = videoRef.current;
    setPlayerError(null);
    if (!video || !props.src) return;
    let hls: Hls | null = null;

    if (video.canPlayType("application/vnd.apple.mpegurl")) {
      video.src = props.src;
      void video.play().catch(() => {});
    } else if (Hls.isSupported()) {
      hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
        maxBufferLength: 30,
        backBufferLength: 30,
      });
      hls.loadSource(props.src);
      hls.attachMedia(video);
      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (!data.fatal) return;
        if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
          hls?.startLoad();
        } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
          hls?.recoverMediaError();
        } else {
          setPlayerError("视频加载失败，请切换线路或重试");
        }
      });
      void video.play().catch(() => {});
    } else {
      setPlayerError("当前设备不支持 HLS 播放");
    }

    return () => {
      if (hls) {
        hls.destroy();
        hls = null;
      }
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
        preload="metadata"
      />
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
