import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Download,
  Heart,
  LoaderCircle,
  MessageCircle,
  Play,
  Send,
  UserRound,
} from "lucide-react";

import Loading from "../components/Loading";
import AcfanCommentList from "../acfan/AcfanCommentList";
import AcfanImage from "../acfan/AcfanImage";
import AcfanLoginDialog from "../acfan/AcfanLoginDialog";
import AcfanVideoPlayer from "../acfan/AcfanVideoPlayer";
import { shellBridge } from "../platform/shell";
import { acfanMe, acfanRequest, buildAcfanPlaybackUrl } from "../acfan/client";
import {
  normalizeCdnLines,
  normalizeComments,
  normalizeDetail,
  type AcfanCdnLine,
  type AcfanComment,
  type AcfanDetail,
  type AcfanEpisode,
} from "../acfan/mappers";

function errorText(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

export default function VideoDetailPage() {
  const params = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const videoId = params.id ?? "";
  const [reload, setReload] = useState(0);
  const [detail, setDetail] = useState<AcfanDetail | null>(null);
  const [episodes, setEpisodes] = useState<AcfanEpisode[]>([]);
  const [cdnLines, setCdnLines] = useState<AcfanCdnLine[]>([]);
  const [cdnId, setCdnId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [playUrl, setPlayUrl] = useState<string | null>(null);
  const [playLoading, setPlayLoading] = useState(false);
  const [playError, setPlayError] = useState<string | null>(null);
  const [playKey, setPlayKey] = useState(0);
  const lastRetry = useRef(0);
  const [comments, setComments] = useState<AcfanComment[]>([]);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [commentRefresh, setCommentRefresh] = useState(0);
  const [commentText, setCommentText] = useState("");
  const [commentBusy, setCommentBusy] = useState(false);
  const [commentError, setCommentError] = useState("");
  const [account, setAccount] = useState(() => acfanMe());
  const [loginOpen, setLoginOpen] = useState(false);
  const [downloadState, setDownloadState] = useState<"idle" | "downloading" | "done" | "error">("idle");
  const [downloadProgress, setDownloadProgress] = useState({ done: 0, total: 0 });
  const [downloadMessage, setDownloadMessage] = useState("");

  const selectedDomain = cdnLines.find((item) => item.id === cdnId)?.domain || "";

  useEffect(() => {
    if (!videoId) return;
    let cancelled = false;
    setLoading(true);
    setError("");
    setDetail(null);
    setDownloadState("idle");
    setDownloadProgress({ done: 0, total: 0 });
    setDownloadMessage("");
    setEpisodes((previous) => previous.some((item) => item.id === videoId) ? previous : []);
    setCdnLines([]);
    setCdnId("");
    setCommentError("");
    setCommentText("");
    void (async () => {
      try {
        const payload = await acfanRequest("video/getVideoById", { query: { videoId } });
        if (cancelled) return;
        const ctx = { domain: payload.domain, authImageCdn: payload.authImageCdn };
        const normalized = normalizeDetail(payload.value, ctx);
        if (!normalized) throw new Error("视频详情解析失败");
        setDetail(normalized);
        setEpisodes((previous) => {
          const next = [...new Map(normalized.episodes.map((item) => [item.id, item])).values()];
          return previous.length > next.length ? previous : next;
        });
        setLoading(false);
        // Start on the service default immediately. Optional line discovery
        // must not hold up playback or replace an already playing source.
        if (normalized.cdnList.length) {
          setCdnLines(normalized.cdnList);
        } else if (normalized.canWatch) {
          try {
            const linePayload = await acfanRequest("video/cdn/cdnList", { auth: true });
            if (!cancelled) setCdnLines(normalizeCdnLines(linePayload.value));
          } catch {
            // Playback can still work with the default line.
          }
        }
      } catch (e) {
        if (!cancelled) setError(errorText(e));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [videoId, account.account, reload]);

  useEffect(() => {
    if (!videoId) return;
    let cancelled = false;
    setCommentsLoading(true);
    void (async () => {
      try {
        const payload = await acfanRequest("video/commentList", {
          query: { videoId, page: 1, pageSize: 100 },
        });
        if (cancelled) return;
        setComments(
          normalizeComments(payload.value, {
            domain: payload.domain,
            authImageCdn: payload.authImageCdn,
          }),
        );
      } catch {
        if (!cancelled) setComments([]);
      } finally {
        if (!cancelled) setCommentsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [videoId, commentRefresh, account.account]);

  useEffect(() => {
    let cancelled = false;
    if (!detail) {
      setPlayUrl(null);
      setPlayError(null);
      setPlayLoading(false);
      return;
    }
    const path = detail.videoUrl || detail.hevcVideoUrl;
    if (!path || !detail.canWatch) {
      setPlayUrl(null);
      setPlayLoading(false);
      setPlayError(detail.canWatch ? "当前视频没有可用播放源" : "当前账号没有此视频的播放权限");
      return;
    }
    setPlayLoading(true);
    setPlayError(null);
    setPlayUrl(null);
    void (async () => {
      try {
        const refresh = lastRetry.current !== playKey;
        lastRetry.current = playKey;
        const url = await buildAcfanPlaybackUrl(path, detail.authKey, selectedDomain, refresh);
        if (!cancelled) setPlayUrl(url);
      } catch (e) {
        if (!cancelled) setPlayError(errorText(e));
      } finally {
        if (!cancelled) setPlayLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [detail, selectedDomain, playKey]);

  const submitComment = async () => {
    const content = commentText.trim();
    if (!content || commentBusy) return;
    if (!account.loggedIn) {
      setLoginOpen(true);
      return;
    }
    setCommentBusy(true);
    setCommentError("");
    try {
      await acfanRequest("video/saveComment", {
        method: "POST",
        body: { videoId, content },
      });
      setCommentText("");
      setCommentRefresh((value) => value + 1);
    } catch (e) {
      setCommentError(errorText(e));
    } finally {
      setCommentBusy(false);
    }
  };

  const downloadVideo = async () => {
    if (!detail || !playUrl || downloadState === "downloading") return;
    setDownloadState("downloading");
    setDownloadProgress({ done: 0, total: 0 });
    setDownloadMessage("");
    let unlisten: (() => void) | undefined;
    try {
      const [{ invoke }, { listen }] = await Promise.all([
        import("@tauri-apps/api/core"),
        import("@tauri-apps/api/event"),
      ]);
      unlisten = await listen<{ done: number; total: number }>(
        "acfan-download-progress",
        (event) => setDownloadProgress(event.payload),
      );
      const result = await invoke<{ path: string; file_name: string; size: number }>(
        "acfan_download_video",
        { url: playUrl, name: detail.title || `acfan-${videoId}` },
      );
      const ext = result.file_name.split(".").pop()?.toLowerCase() ?? "ts";
      const mime = ext === "mp4" ? "video/mp4" : "video/mp2t";
      const saved = shellBridge()?.saveToDownloads?.(result.path, result.file_name, mime);
      if (saved?.startsWith("ERR:")) throw new Error(saved.slice(4));
      if (saved) {
        await invoke("acfan_download_remove", { path: result.path }).catch(() => undefined);
        setDownloadMessage(`已保存到 ${saved}`);
      } else {
        setDownloadMessage(`已下载：${result.path}`);
      }
      setDownloadState("done");
    } catch (e) {
      setDownloadState("error");
      setDownloadMessage(errorText(e));
    } finally {
      unlisten?.();
    }
  };

  return (
    <div className="safe-area-top safe-area-bottom min-h-screen bg-zinc-100 p-4 text-zinc-900 sm:p-6">
      <div className="mx-auto w-full max-w-[900px] space-y-4">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="inline-flex items-center gap-1.5 rounded-pill border border-zinc-300 bg-surface px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            返回
          </button>
          {!account.loggedIn ? (
            <button
              type="button"
              onClick={() => setLoginOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-pill border border-zinc-300 bg-surface px-3 py-1.5 text-xs text-zinc-700 hover:bg-zinc-50"
            >
              <UserRound className="h-3.5 w-3.5" />
              登录 AcFan
            </button>
          ) : null}
        </div>

        {error ? (
          <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs leading-5 text-red-700">
            {error}
            <button type="button" className="ml-3 underline" onClick={() => setReload((n) => n + 1)}>重试</button>
          </div>
        ) : null}

        {episodes.length > 1 ? (
          <section className="rounded-lg border border-zinc-200 bg-surface p-3">
            <h2 className="mb-2 text-sm font-medium">选集 · 共 {episodes.length} 集</h2>
            <div className="flex max-h-32 flex-wrap gap-2 overflow-y-auto">
              {episodes.map((episode) => (
                <button
                  key={episode.id}
                  type="button"
                  aria-pressed={episode.id === videoId}
                  disabled={episode.id === videoId || commentBusy}
                  onClick={() => {
                    setLoading(true);
                    navigate(`/video/${encodeURIComponent(episode.id)}`, { replace: true, state: location.state });
                  }}
                  className={`rounded-md px-3 py-2 text-xs ${episode.id === videoId ? "bg-accent text-accent-fg" : "bg-zinc-100 text-zinc-600"}`}
                >
                  {episode.title}
                </button>
              ))}
            </div>
          </section>
        ) : null}

        {loading ? (
          <Loading className="min-h-[45vh]" label="正在加载视频详情" />
        ) : detail ? (
          <>
            <AcfanVideoPlayer
              key={videoId}
              src={playUrl}
              mediaKey={videoId}
              title={detail.title}
              poster={detail.banner || detail.cover}
              loading={playLoading}
              error={playError}
              onRetry={detail.canWatch ? () => setPlayKey((value) => value + 1) : undefined}
              onDownload={detail.canWatch ? () => void downloadVideo() : undefined}
              downloading={downloadState === "downloading"}
            />

            {detail.canWatch && cdnLines.some((line) => line.domain) ? (
              <div className="flex items-center gap-1.5 overflow-x-auto">
                <span className="flex-none text-[11px] text-zinc-500">线路</span>
                {[{ id: "", name: "默认" }, ...cdnLines.filter((line) => line.domain)].map((line) => (
                  <button
                    key={line.id}
                    type="button"
                    onClick={() => setCdnId(line.id)}
                    className={[
                      "flex-none rounded-pill px-2.5 py-1 text-[11px] transition-colors",
                      cdnId === line.id
                        ? "bg-accent font-medium text-accent-fg"
                        : "bg-surface text-zinc-600 hover:text-zinc-900",
                    ].join(" ")}
                  >
                    {line.name}
                  </button>
                ))}
              </div>
            ) : null}

            <section className="rounded-lg border border-zinc-200 bg-surface p-4 shadow-sm">
              <div className="flex gap-3">
                <AcfanImage
                  zoomable
                  src={detail.cover || detail.banner}
                  alt={detail.title}
                  thumb={false}
                  className="h-28 w-20 flex-none rounded-md object-cover"
                />
                <div className="min-w-0 flex-1">
                  <h1 className="break-words text-base font-semibold leading-6 text-zinc-900">
                    {detail.title}
                  </h1>
                  <div className="mt-1 text-xs text-zinc-500">{detail.uploader}</div>
                  <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] text-zinc-500">
                    <span className="inline-flex items-center gap-1">
                      <Play className="h-3 w-3" />
                      {detail.watchCount}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Heart className="h-3 w-3" />
                      {detail.likeCount}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <MessageCircle className="h-3 w-3" />
                      {detail.commentCount}
                    </span>
                  </div>
                </div>
              </div>
              {detail.tags.length > 0 ? (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {detail.tags.map((tag) => (
                    <span
                      key={tag}
                      className="rounded-pill bg-zinc-100 px-2.5 py-1 text-[11px] text-zinc-600"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              ) : null}
              {detail.synopsis ? (
                <p className="mt-3 whitespace-pre-wrap break-words text-[13px] leading-6 text-zinc-700">
                  {detail.synopsis}
                </p>
              ) : null}
              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-zinc-100 pt-3">
                <button
                  type="button"
                  disabled={!playUrl || !detail.canWatch || downloadState === "downloading"}
                  onClick={() => void downloadVideo()}
                  className="inline-flex items-center gap-1.5 rounded-pill bg-accent px-4 py-2 text-xs font-medium text-accent-fg disabled:opacity-50"
                >
                  {downloadState === "downloading" ? (
                    <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Download className="h-3.5 w-3.5" />
                  )}
                  {downloadState === "downloading"
                    ? downloadProgress.total
                      ? `下载中 ${Math.round((downloadProgress.done / downloadProgress.total) * 100)}%`
                      : "准备下载…"
                    : "下载视频"}
                </button>
                <span className="text-[11px] text-zinc-500">保存到手机 下载/JM</span>
              </div>
              {downloadMessage ? (
                <div
                  className={`mt-2 flex items-start gap-2 rounded-md px-3 py-2 text-xs leading-5 ${
                    downloadState === "error"
                      ? "border border-red-200 bg-red-50 text-red-700"
                      : "border border-emerald-200 bg-emerald-50 text-emerald-700"
                  }`}
                >
                  {downloadState === "error" ? (
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 flex-none" />
                  ) : (
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 flex-none" />
                  )}
                  <span className="min-w-0 break-all">{downloadMessage}</span>
                </div>
              ) : null}
            </section>

            <section className="rounded-lg border border-zinc-200 bg-surface p-4 shadow-sm">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-zinc-900">评论</h2>
                <span className="text-[11px] text-zinc-400">{comments.length}</span>
              </div>
              <div className="mt-3 flex items-start gap-2">
                <textarea
                  value={commentText}
                  onChange={(event) => setCommentText(event.target.value)}
                  className="min-h-16 min-w-0 flex-1 resize-y rounded-md border border-zinc-300 bg-surface p-2.5 text-sm outline-none focus:border-accent"
                  placeholder={account.loggedIn ? "发表评论…" : "登录 AcFan 后可发表评论"}
                  onFocus={() => {
                    if (!account.loggedIn) setLoginOpen(true);
                  }}
                />
                <button
                  type="button"
                  disabled={commentBusy || !commentText.trim()}
                  onClick={() => void submitComment()}
                  className="inline-flex h-10 flex-none items-center gap-1.5 rounded-pill bg-accent px-3.5 text-xs font-medium text-accent-fg disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" />
                  {commentBusy ? "发送中" : "发送"}
                </button>
              </div>
              {commentError ? (
                <div className="mt-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {commentError}
                </div>
              ) : null}
              <div className="mt-4">
                {commentsLoading ? (
                  <div className="py-4 text-center text-xs text-zinc-500">正在加载评论…</div>
                ) : (
                  <AcfanCommentList comments={comments} />
                )}
              </div>
            </section>
          </>
        ) : null}
      </div>

      <AcfanLoginDialog
        open={loginOpen}
        onClose={() => setLoginOpen(false)}
        onLoggedIn={() => setAccount(acfanMe())}
      />
    </div>
  );
}
