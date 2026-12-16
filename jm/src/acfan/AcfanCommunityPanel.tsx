import { useCallback, useEffect, useRef, useState } from "react";
import { Heart, MessageCircle, Plus, RefreshCw, Send, X } from "lucide-react";

import EmptyState from "../components/EmptyState";
import Loading from "../components/Loading";
import AcfanImage from "./AcfanImage";
import { acfanRequest } from "./client";
import { normalizePosts, normalizeTopics, type AcfanPost } from "./mappers";

type Props = {
  account: { account: string; loggedIn: boolean };
  onRequireLogin: () => void;
  onOpenPost: (id: string) => void;
};

const SCOPES = [
  { id: "publicFeed", label: "广场" },
  { id: "following", label: "关注" },
] as const;

const SORTS = [
  { id: 1, label: "最新" },
  { id: 2, label: "最热" },
  { id: 3, label: "热议" },
] as const;

function errorText(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

export default function AcfanCommunityPanel(props: Props) {
  const [scope, setScope] = useState<(typeof SCOPES)[number]["id"]>("publicFeed");
  const [sort, setSort] = useState<(typeof SORTS)[number]["id"]>(1);
  const [posts, setPosts] = useState<AcfanPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [composerOpen, setComposerOpen] = useState(false);
  const [content, setContent] = useState("");
  const [topics, setTopics] = useState<{ id?: string; name: string }[]>([]);
  const [topicName, setTopicName] = useState("");
  const [publishing, setPublishing] = useState(false);
  const requestSeq = useRef(0);

  const loadPage = useCallback(
    async (page: number, append: boolean) => {
      const seq = ++requestSeq.current;
      if (scope === "following" && !props.account.loggedIn) {
        setPosts([]);
        setLoading(false);
        return;
      }
      if (append) setLoadingMore(true);
      else setLoading(true);
      setError("");
      try {
        const payload = await acfanRequest(
          scope === "following"
            ? "community/dynamic/dynamicAttentionList"
            : "community/dynamic/list",
          { query: { page, pageSize: 10, loadType: sort } },
        );
        if (seq !== requestSeq.current) return;
        const items = normalizePosts(payload.value, {
          domain: payload.domain,
          authImageCdn: payload.authImageCdn,
        });
        setPosts((previous) => (append ? [...previous, ...items] : items));
        setLoadingMore(false);
      } catch (e) {
        if (seq !== requestSeq.current) return;
        setError(errorText(e));
      } finally {
        if (seq === requestSeq.current) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [scope, sort, props.account.loggedIn],
  );

  useEffect(() => {
    setPosts([]);
    void loadPage(1, false);
  }, [loadPage, refreshKey]);

  const refresh = () => {
    setRefreshKey((value) => value + 1);
  };

  const toggleLike = async (post: AcfanPost) => {
    if (!props.account.loggedIn) {
      props.onRequireLogin();
      return;
    }
    try {
      await acfanRequest(
        post.isLiked ? "community/dynamic/unLike" : "community/dynamic/like",
        { method: "POST", body: { dynamicId: post.id } },
      );
      setPosts((previous) =>
        previous.map((item) =>
          item.id === post.id
            ? {
                ...item,
                isLiked: !item.isLiked,
                likeCount: Math.max(0, item.likeCount + (item.isLiked ? -1 : 1)),
              }
            : item,
        ),
      );
    } catch (e) {
      setError(errorText(e));
    }
  };

  const openComposer = async () => {
    if (!props.account.loggedIn) {
      props.onRequireLogin();
      return;
    }
    setComposerOpen(true);
    setError("");
    if (!topics.length) {
      try {
        const payload = await acfanRequest("coterie/list", { query: { isAll: "true" } });
        const list = normalizeTopics(payload.value);
        setTopics(list);
        if (!topicName && list[0]) setTopicName(list[0].id ?? list[0].name);
      } catch (e) {
        setError(errorText(e));
      }
    }
  };

  const publish = async () => {
    const text = content.trim();
    const topic = topics.find((item) => (item.id ?? item.name) === topicName);
    if (!text || !topic || publishing) return;
    setPublishing(true);
    setError("");
    try {
      await acfanRequest("community/dynamic/release", {
        method: "POST",
        body: {
          content: text,
          coteries: [topic.id ? { id: topic.id, name: topic.name } : { name: topic.name }],
          dynamicImg: [],
          dynamicType: 1,
          secret: false,
          price: 0,
        },
      });
      setContent("");
      setComposerOpen(false);
      refresh();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setPublishing(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex rounded-pill bg-zinc-50 p-1">
          {SCOPES.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setScope(item.id)}
              className={[
                "rounded-pill px-3 py-1.5 text-xs font-medium transition-colors",
                scope === item.id ? "bg-accent text-accent-fg" : "text-zinc-600 hover:text-zinc-900",
              ].join(" ")}
            >
              {item.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1">
          {SORTS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSort(item.id)}
              className={[
                "rounded-pill px-2.5 py-1 text-[11px] transition-colors",
                sort === item.id ? "bg-zinc-200 text-zinc-900" : "text-zinc-500 hover:text-zinc-800",
              ].join(" ")}
            >
              {item.label}
            </button>
          ))}
          <button
            type="button"
            onClick={refresh}
            className="rounded-full p-2 text-zinc-500 hover:bg-zinc-50 hover:text-zinc-900"
            aria-label="刷新社区"
            title="刷新"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 rounded-lg border border-zinc-200 bg-surface px-3 py-2">
        <div className="min-w-0 text-xs text-zinc-500">
          {props.account.loggedIn
            ? `已登录 AcFan：${props.account.account || "当前账号"}`
            : "登录 AcFan 账号后可点赞、评论、关注和发帖"}
        </div>
        <div className="flex flex-none items-center gap-2">
          {props.account.loggedIn ? (
            <button
              type="button"
              onClick={openComposer}
              className="inline-flex items-center gap-1 rounded-pill bg-accent px-3 py-1.5 text-xs font-medium text-accent-fg"
            >
              <Plus className="h-3.5 w-3.5" />
              发帖
            </button>
          ) : (
            <button
              type="button"
              onClick={props.onRequireLogin}
              className="rounded-pill border border-zinc-300 px-3 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-50"
            >
              登录
            </button>
          )}
        </div>
      </div>

      {composerOpen ? (
        <div className="rounded-lg border border-zinc-200 bg-surface p-3">
          <div className="flex items-center justify-between">
            <div className="text-sm font-medium">发布动态</div>
            <button
              type="button"
              className="rounded-full p-1 text-zinc-500 hover:bg-zinc-50"
              onClick={() => setComposerOpen(false)}
              aria-label="关闭发帖"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <textarea
            value={content}
            onChange={(event) => setContent(event.target.value)}
            className="mt-3 min-h-24 w-full resize-y rounded-md border border-zinc-300 bg-surface p-3 text-sm outline-none focus:border-accent"
            placeholder="说点什么…"
          />
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <select
              value={topicName}
              onChange={(event) => setTopicName(event.target.value)}
              className="h-9 min-w-0 flex-1 rounded-md border border-zinc-300 bg-surface px-2 text-xs outline-none focus:border-accent"
            >
              <option value="">选择话题</option>
              {topics.map((topic) => {
                const value = topic.id ?? topic.name;
                return (
                  <option key={value} value={value}>
                    {topic.name}
                  </option>
                );
              })}
            </select>
            <button
              type="button"
              disabled={publishing || !content.trim() || !topicName}
              onClick={() => void publish()}
              className="inline-flex h-9 items-center gap-1.5 rounded-pill bg-accent px-4 text-xs font-medium text-accent-fg disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              {publishing ? "发布中…" : "发布"}
            </button>
          </div>
        </div>
      ) : null}

      {error ? (
        <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs leading-5 text-red-700">
          {error}
        </div>
      ) : null}

      {loading ? (
        <Loading className="min-h-[30vh]" label="正在加载社区" />
      ) : scope === "following" && !props.account.loggedIn ? (
        <EmptyState
          title="登录后查看关注动态"
          description="关注动态需要登录 AcFan 账号。"
          action={
            <button
              type="button"
              onClick={props.onRequireLogin}
              className="rounded-pill bg-accent px-4 py-2 text-xs font-medium text-accent-fg"
            >
              登录 AcFan
            </button>
          }
        />
      ) : posts.length === 0 ? (
        <EmptyState title="暂时没有动态" description="下拉或点击刷新再试试。" />
      ) : (
        <div className="space-y-3">
          {posts.map((post) => (
            <article
              key={post.id}
              className="cursor-pointer rounded-lg border border-zinc-200 bg-surface p-3.5 shadow-sm transition-colors hover:border-zinc-300"
              onClick={() => props.onOpenPost(post.id)}
            >
              <div className="flex items-center gap-2.5">
                <AcfanImage
                  src={post.avatar}
                  alt={post.author}
                  thumb
                  className="h-9 w-9 flex-none rounded-full object-cover"
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium text-zinc-900">{post.author}</div>
                  <div className="text-[11px] text-zinc-500">{post.createdAt}</div>
                </div>
              </div>

              {post.content ? (
                <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-6 text-zinc-800">
                  {post.content}
                </p>
              ) : null}

              {post.images.length > 0 ? (
                <div className="mt-3 grid grid-cols-3 gap-1.5">
                  {post.images.slice(0, 9).map((image, index) => (
                    <AcfanImage
                      key={`${post.id}-${index}`}
                      src={image}
                      zoomable
                      alt={`动态图片 ${index + 1}`}
                      thumb
                      className="aspect-square w-full rounded-md object-cover"
                    />
                  ))}
                </div>
              ) : null}

              {post.video ? (
                <button
                  type="button"
                  className="relative mt-3 block w-full overflow-hidden rounded-md text-left"
                  onClick={(event) => {
                    event.stopPropagation();
                    props.onOpenPost(post.id);
                  }}
                >
                  <AcfanImage
                    src={post.video.cover}
                    alt={post.video.title || "视频"}
                    thumb
                    className="aspect-video w-full object-cover"
                  />
                  <span className="absolute inset-0 flex items-center justify-center bg-black/20 text-white">
                    <span className="flex h-11 w-11 items-center justify-center rounded-full bg-black/55">
                      ▶
                    </span>
                  </span>
                  {post.video.isLocked ? (
                    <span className="absolute right-2 top-2 rounded bg-black/65 px-1.5 py-0.5 text-[10px] text-white">
                      付费内容
                    </span>
                  ) : null}
                </button>
              ) : null}

              {post.topics.length > 0 ? (
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {post.topics.map((topic, index) => (
                    <span
                      key={`${topic.id ?? topic.name}-${index}`}
                      className="rounded-pill bg-zinc-100 px-2 py-0.5 text-[10px] text-zinc-600"
                    >
                      #{topic.name}
                    </span>
                  ))}
                </div>
              ) : null}

              <div className="mt-3 flex items-center gap-4 border-t border-zinc-100 pt-2.5 text-xs text-zinc-500">
                <button
                  type="button"
                  className={[
                    "inline-flex items-center gap-1.5 rounded-pill px-1.5 py-1 hover:bg-zinc-50",
                    post.isLiked ? "text-red-600" : "",
                  ].join(" ")}
                  onClick={(event) => {
                    event.stopPropagation();
                    void toggleLike(post);
                  }}
                >
                  <Heart className={`h-3.5 w-3.5 ${post.isLiked ? "fill-current" : ""}`} />
                  {post.likeCount}
                </button>
                <span className="inline-flex items-center gap-1.5">
                  <MessageCircle className="h-3.5 w-3.5" />
                  {post.commentCount}
                </span>
                {post.isFollowing ? (
                  <span className="ml-auto text-[10px] text-zinc-400">已关注</span>
                ) : null}
              </div>
            </article>
          ))}
          <button
            type="button"
            disabled={loadingMore}
            onClick={() => void loadPage(Math.floor(posts.length / 10) + 1, true)}
            className="h-10 w-full rounded-pill border border-zinc-300 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
          >
            {loadingMore ? "加载中…" : "加载更多"}
          </button>
        </div>
      )}
    </div>
  );
}
