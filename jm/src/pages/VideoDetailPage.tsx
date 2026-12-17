import { useEffect, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Heart,
  LoaderCircle,
  MessageCircle,
  Play,
  Send,
} from "lucide-react";

import Loading from "../components/Loading";
import AcfanCommentList from "../acfan/AcfanCommentList";
import AcfanImage from "../acfan/AcfanImage";
import AcfanLoginDialog from "../acfan/AcfanLoginDialog";
import AcfanVideoPlayer from "../acfan/AcfanVideoPlayer";
import { shellBridge } from "../platform/shell";
import { DetailHeader, usePlaybackAddress } from "../acfan/AcfanDetailUi";
import { acfanMe, acfanRequest } from "../acfan/client";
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
  const [showComments, setShowComments] = useState(false);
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
    setShowComments(false);
    setDownloadState("idle");
    setDownloadProgress({ done: 0, total: 0 });
    setDownloadMessage("");
    setEpisodes((previous) => (previous.some((item) => item.id === videoId) ? previous : []));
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

  const path = detail?.canWatch ? detail.videoUrl || detail.hevcVideoUrl : "";
  const { playUrl, playLoading, playError, retry } = usePlaybackAddress(
    path,
    detail?.authKey ?? "",
    selectedDomain,
  );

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
      unlisten = await listen<{ done: number; total: number }>("acfan-download-progress", (event) =>
        setDownloadProgress(event.payload),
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
    <div className="safe-area-bottom min-h-screen bg-surface pt-[var(--safe-area-top)] text-zinc-900">
      <div className="mx-auto w-full max-w-[1100px]">
        <DetailHeader
          title="视频详情"
          back={() => navigate(-1)}
          login={account.loggedIn ? undefined : () => setLoginOpen(true)}
        />

        {error ? (
          <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs leading-5 text-red-700">
            {error}
            <button type="button" className="ml-3 underline" onClick={() => setReload((n) => n + 1)}>
              重试
            </button>
          </div>
        ) : null}

        {loading ? (
          <Loading className="min-h-[45vh]" label="正在加载视频详情" />
        ) : detail ? (
          <div className="grid items-start min-[850px]:grid-cols-[minmax(0,1.7fr)_minmax(320px,1fr)]">
            <div className="min-w-0 min-[850px]:sticky min-[850px]:top-[var(--safe-area-top)]">
              <AcfanVideoPlayer
                key={videoId}
                src={playUrl}
                mediaKey={videoId}
                title={detail.title}
                loading={playLoading}
                error={
                  !detail.canWatch
                    ? "当前账号没有此视频的播放权限"
                    : !path
                      ? "当前视频没有可用播放源"
                      : playError
                }
                onRetry={path ? retry : undefined}
                onDownload={detail.canWatch ? () => void downloadVideo() : undefined}
                downloading={downloadState === "downloading"}
              />

              {detail.canWatch && cdnLines.some((line) => line.domain) ? (
                <div className="flex items-center gap-1.5 overflow-x-auto px-3 py-2">
                  <span className="flex-none text-[11px] text-zinc-500">线路</span>
                  {[{ id: "", name: "默认" }, ...cdnLines.filter((line) => line.domain)].map((line) => (
                    <button
                      key={line.id}
                      type="button"
                      aria-pressed={cdnId === line.id}
                      onClick={() => setCdnId(line.id)}
                      className={[
                        "flex-none rounded-pill px-3 py-2 text-xs transition-colors",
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
            </div>
            <div className="min-w-0">
              <div className="flex border-b border-zinc-200" aria-label="视频信息">
                {[false, true].map((commentsTab) => (
                  <button
                    key={String(commentsTab)}
                    type="button"
                    aria-pressed={showComments === commentsTab}
                    className="flex-1 text-sm font-medium"
                    onClick={() => setShowComments(commentsTab)}
                  >
                    <span
                      className={`inline-block border-b-[3px] px-2 py-3 ${showComments === commentsTab ? "border-accent text-accent" : "border-transparent text-zinc-600"}`}
                    >
                      {commentsTab ? (
                        <>
                          评论{" "}
                          <sup className="rounded-full bg-red-600 px-1 text-[10px] text-white">
                            {detail.commentCount || comments.length}
                          </sup>
                        </>
                      ) : (
                        "简介"
                      )}
                    </span>
                  </button>
                ))}
              </div>
              <section hidden={showComments} className="p-3">
                <div className="flex items-center gap-3 rounded-2xl bg-accent/5 p-2.5">
                  <AcfanImage
                    zoomable
                    src={detail.cover || detail.banner}
                    alt={detail.title}
                    thumb={false}
                    className="h-12 w-16 flex-none rounded-xl object-cover"
                  />
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold">{detail.uploader || "AcFan"}</div>
                    <div className="text-xs text-zinc-600">{detail.createdAt.slice(0, 10)}</div>
                  </div>
                </div>
                <h2 className="mt-4 break-words text-xl font-bold leading-7">{detail.title}</h2>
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
                {detail.tags.length > 0 ? (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {detail.tags.map((tag) => (
                      <span
                        key={tag}
                        className="rounded-lg border border-accent/15 bg-accent/10 px-3 py-1 text-xs text-zinc-700"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                ) : null}
                {detail.synopsis ? (
                  <p className="mt-3 whitespace-pre-wrap break-words rounded-xl bg-accent/5 p-3 text-[13px] leading-6 text-zinc-700">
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
                {episodes.length > 1 ? (
                  <section className="mt-4 border-t border-zinc-200 pt-4">
                    <h2 className="mb-2 text-sm font-medium">系列影片 · 共 {episodes.length} 集</h2>
                    <div className="flex max-h-32 flex-wrap gap-2 overflow-y-auto">
                      {episodes.map((episode) => (
                        <button
                          key={episode.id}
                          type="button"
                          aria-pressed={episode.id === videoId}
                          disabled={episode.id === videoId || commentBusy}
                          onClick={() => {
                            setLoading(true);
                            navigate(`/video/${encodeURIComponent(episode.id)}`, {
                              replace: true,
                              state: location.state,
                            });
                          }}
                          className={`rounded-md px-3 py-2 text-xs ${episode.id === videoId ? "bg-accent text-accent-fg" : "bg-zinc-100 text-zinc-600"}`}
                        >
                          {episode.title}
                        </button>
                      ))}
                    </div>
                  </section>
                ) : null}
              </section>
              <section hidden={!showComments} className="px-3 pb-4">
                <div className="mt-3 flex items-start gap-2">
                  <textarea
                    rows={1}
                    value={commentText}
                    onChange={(event) => setCommentText(event.target.value)}
                    className="min-h-11 min-w-0 flex-1 resize-y rounded-2xl border border-transparent bg-accent/5 p-2.5 text-sm outline-none focus:border-accent"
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
            </div>
          </div>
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
