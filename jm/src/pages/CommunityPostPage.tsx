import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Heart,
  LoaderCircle,
  MessageCircle,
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
import { normalizeComments, normalizePost, type AcfanComment, type AcfanPost } from "../acfan/mappers";

function errorText(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

export default function CommunityPostPage() {
  const params = useParams<{ postId: string }>();
  const navigate = useNavigate();
  const postId = params.postId ?? "";
  const [post, setPost] = useState<AcfanPost | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [comments, setComments] = useState<AcfanComment[]>([]);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [commentText, setCommentText] = useState("");
  const [commentBusy, setCommentBusy] = useState(false);
  const [commentRefresh, setCommentRefresh] = useState(0);
  const [reload, setReload] = useState(0);
  const [account, setAccount] = useState(() => acfanMe());
  const [loginOpen, setLoginOpen] = useState(false);
  const [downloadState, setDownloadState] = useState<"idle" | "downloading" | "done" | "error">("idle");
  const [downloadProgress, setDownloadProgress] = useState({ done: 0, total: 0 });
  const [downloadMessage, setDownloadMessage] = useState("");

  useEffect(() => {
    if (!postId) return;
    let cancelled = false;
    setLoading(true);
    setError("");
    setPost(null);
    setDownloadState("idle");
    setDownloadProgress({ done: 0, total: 0 });
    setDownloadMessage("");
    void (async () => {
      try {
        const payload = await acfanRequest("community/dynamic/dynamicInfo", {
          query: { dynamicId: postId },
        });
        if (cancelled) return;
        const normalized = normalizePost(payload.value, {
          domain: payload.domain,
          authImageCdn: payload.authImageCdn,
        });
        if (!normalized) throw new Error("动态解析失败");
        setPost(normalized);
      } catch (e) {
        if (!cancelled) setError(errorText(e));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [postId, account.account, reload]);

  useEffect(() => {
    if (!postId) return;
    let cancelled = false;
    setCommentsLoading(true);
    void (async () => {
      try {
        const payload = await acfanRequest("community/dynamic/commentList", {
          query: { dynamicId: postId, page: 1, pageSize: 100 },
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
  }, [postId, commentRefresh, account.account]);

  const path = post?.video && !post.video.isLocked ? post.video.path : "";
  const { playUrl, playLoading, playError, retry } = usePlaybackAddress(
    path,
    post?.video?.authKey ?? "",
  );

  const toggleLike = async () => {
    if (!post) return;
    if (!account.loggedIn) {
      setLoginOpen(true);
      return;
    }
    try {
      await acfanRequest(post.isLiked ? "community/dynamic/unLike" : "community/dynamic/like", {
        method: "POST",
        body: { dynamicId: post.id },
      });
      setPost({
        ...post,
        isLiked: !post.isLiked,
        likeCount: Math.max(0, post.likeCount + (post.isLiked ? -1 : 1)),
      });
    } catch (e) {
      setError(errorText(e));
    }
  };

  const submitComment = async () => {
    const text = commentText.trim();
    if (!text || commentBusy) return;
    if (!account.loggedIn) {
      setLoginOpen(true);
      return;
    }
    setCommentBusy(true);
    setError("");
    try {
      await acfanRequest("community/dynamic/saveComment", {
        method: "POST",
        body: { dynamicId: postId, content: text },
      });
      setCommentText("");
      setCommentRefresh((value) => value + 1);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setCommentBusy(false);
    }
  };

  const downloadVideo = async () => {
    const video = post?.video;
    if (!video || video.isLocked || !playUrl || downloadState === "downloading") return;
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
        { url: playUrl, name: video.title || `acfan-post-${postId}` },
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
      <div className="mx-auto w-full max-w-[800px]">
        <DetailHeader
          title="动态详情"
          back={() => navigate(-1)}
          login={account.loggedIn ? undefined : () => setLoginOpen(true)}
        />

        {error ? (
          <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs leading-5 text-red-700">
            {error}
            {!post && (
              <button type="button" className="ml-3 underline" onClick={() => setReload((n) => n + 1)}>
                重试
              </button>
            )}
          </div>
        ) : null}

        {loading ? (
          <Loading className="min-h-[45vh]" label="正在加载动态" />
        ) : post ? (
          <>
            <article className="p-4">
              <div className="flex items-center gap-3 rounded-2xl bg-accent/5 p-3">
                <AcfanImage
                  src={post.avatar}
                  alt={post.author}
                  thumb
                  className="h-10 w-10 flex-none rounded-full object-cover"
                />
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium">{post.author}</div>
                  <div className="text-[11px] text-zinc-500">
                    {post.createdAt.replace("T", " ").slice(0, 16)}
                  </div>
                </div>
              </div>

              {post.content ? (
                <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-6 text-zinc-800">
                  {post.content}
                </p>
              ) : null}

              {post.images.length > 0 ? (
                <div
                  className={`mt-3 grid gap-2 ${post.images.length === 1 ? "grid-cols-1" : post.images.length === 2 || post.images.length === 4 ? "grid-cols-2" : "grid-cols-3"}`}
                >
                  {post.images.map((image, index) => (
                    <AcfanImage
                      key={`post-img-${index}`}
                      src={image}
                      zoomable
                      alt={`动态图片 ${index + 1}`}
                      thumb={post.images.length > 1}
                      className={
                        post.images.length === 1
                          ? "max-h-[60vh] w-full rounded-2xl object-contain"
                          : "aspect-square w-full rounded-xl object-cover"
                      }
                    />
                  ))}
                </div>
              ) : null}

              {post.video ? (
                <div className="-mx-4 mt-3 space-y-2">
                  {post.video.title ? (
                    <div className="px-4 text-base font-semibold">{post.video.title}</div>
                  ) : null}
                  <AcfanVideoPlayer
                    src={post.video.isLocked ? null : playUrl}
                    mediaKey={post.id}
                    title={post.video.title || post.author}
                    loading={playLoading}
                    error={post.video.isLocked ? "付费内容，请在 AcFan 客户端解锁后观看" : playError}
                    onRetry={path ? retry : undefined}
                    onDownload={post.video.isLocked ? undefined : () => void downloadVideo()}
                    downloading={downloadState === "downloading"}
                  />
                </div>
              ) : null}

              {post.topics.length > 0 ? (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {post.topics.map((topic, index) => (
                    <span
                      key={`${topic.id ?? topic.name}-${index}`}
                      className="rounded-lg bg-accent/10 px-2.5 py-1.5 text-xs text-accent"
                    >
                      #{topic.name}
                    </span>
                  ))}
                </div>
              ) : null}

              {post.video && !post.video.isLocked ? (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={!playUrl || downloadState === "downloading"}
                    onClick={() => void downloadVideo()}
                    className="inline-flex items-center gap-1.5 rounded-pill bg-accent px-3.5 py-1.5 text-xs font-medium text-accent-fg disabled:opacity-50"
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
              ) : null}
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
              <div className="mt-3 flex items-center gap-4 border-t border-zinc-100 pt-3 text-xs text-zinc-500">
                <button
                  type="button"
                  onClick={() => void toggleLike()}
                  className={[
                    "inline-flex items-center gap-1.5 rounded-pill px-2 py-1 hover:bg-zinc-50",
                    post.isLiked ? "text-red-600" : "",
                  ].join(" ")}
                >
                  <Heart className={`h-4 w-4 ${post.isLiked ? "fill-current" : ""}`} />
                  {post.likeCount}
                </button>
                <span className="inline-flex items-center gap-1.5">
                  <MessageCircle className="h-4 w-4" />
                  {post.commentCount}
                </span>
              </div>
            </article>

            <section className="border-t-4 border-accent/5 p-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold">评论</h2>
                <span className="text-[11px] text-zinc-400">{comments.length}</span>
              </div>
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
