import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Heart, LogOut, MessageCircle, Play, RefreshCw, Search, UserRound } from "lucide-react";

import EmptyState from "../components/EmptyState";
import Loading from "../components/Loading";
import AcfanImage from "../acfan/AcfanImage";
import AcfanLoginDialog from "../acfan/AcfanLoginDialog";
import { acfanLogout, acfanMe, acfanRequest } from "../acfan/client";
import { fetchAcfanHotWords, searchAcfanVideos } from "../acfan/search";
import {
  normalizeCategories,
  normalizeSections,
  normalizeVideoList,
  type AcfanCategory,
  type AcfanSection,
  type AcfanVideo,
} from "../acfan/mappers";

type ChannelID = "featured" | "anime" | "video" | "restricted";

const CHANNELS: Array<{ id: ChannelID; label: string }> = [
  { id: "featured", label: "精选" },
  { id: "anime", label: "动漫" },
  { id: "video", label: "视频" },
  { id: "restricted", label: "里番" },
];

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function compactNumber(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "";
  if (value >= 100_000_000) return `${(value / 100_000_000).toFixed(1)}亿`;
  if (value >= 10_000) return `${(value / 10_000).toFixed(1)}万`;
  return String(value);
}

function VideoCard(props: { video: AcfanVideo; onOpen: (video: AcfanVideo) => void }) {
  const { video } = props;
  const views = compactNumber(video.watchCount);
  return (
    <button
      type="button"
      onClick={() => props.onOpen(video)}
      className="group flex h-full w-full flex-col overflow-hidden rounded-xl bg-accent/5 text-left shadow-sm"
    >
      <div className="relative aspect-video w-full flex-none overflow-hidden bg-zinc-200">
        <AcfanImage
          src={video.banner || video.cover}
          alt={video.title}
          className="h-full w-full object-cover transition-transform duration-300 group-active:scale-[0.98]"
        />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/70 to-transparent" />
        {views ? (
          <span className="absolute bottom-1.5 left-1.5 inline-flex items-center gap-1 text-[10px] font-medium text-white/90">
            <Play className="h-2.5 w-2.5 fill-current" />
            {views}
          </span>
        ) : null}
        {video.episodeLabel ? (
          <span className="absolute bottom-1.5 right-1.5 max-w-[70%] truncate rounded-md bg-black/70 px-1.5 py-0.5 text-[10px] text-white">
            {video.episodeLabel}
          </span>
        ) : null}
        {video.isPremium ? (
          <span className="absolute left-1.5 top-1.5 rounded-md bg-amber-400/90 px-1.5 py-0.5 text-[9px] font-semibold text-amber-950">
            付费
          </span>
        ) : null}
      </div>
      <div className="mt-1.5 line-clamp-2 break-words px-2 text-[12.5px] font-medium leading-[17px] text-zinc-900">
        {video.title}
      </div>
      <div className="mt-0.5 w-full truncate px-2 text-[10.5px] text-zinc-600">
        {video.tags.slice(0, 2).join(" · ")}
      </div>
      <div className="mt-auto flex w-full justify-between px-2 py-1.5 text-[10px] text-zinc-600">
        <span className="inline-flex items-center gap-1">
          <Heart size={11} />
          {compactNumber(video.likeCount) || 0}
        </span>
        <span className="inline-flex items-center gap-1">
          <MessageCircle size={11} />
          {compactNumber(video.commentCount) || 0}
        </span>
      </div>
    </button>
  );
}

function VideoShelf({ section, onOpen }: { section: AcfanSection; onOpen: (item: AcfanVideo) => void }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <section>
      <div className="mb-2 flex items-center gap-2">
        <h2 className="truncate text-[15px] font-semibold text-zinc-900">{section.title}</h2>
        {section.subtitle && (
          <span className="truncate text-[11px] text-zinc-500">{section.subtitle}</span>
        )}
        {section.items.length > 2 && (
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
            className="ml-auto flex-none px-2 py-1 text-xs font-medium text-accent"
          >
            {expanded ? "收起" : "更多"}
          </button>
        )}
      </div>
      <div
        className={
          expanded
            ? "grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4"
            : "flex snap-x gap-2 overflow-x-auto pb-1"
        }
      >
        {section.items.map((video) => (
          <div
            key={`${section.id}-${video.id}`}
            className={expanded ? "min-w-0" : "w-[46%] max-w-[210px] flex-none snap-start"}
          >
            <VideoCard video={video} onOpen={onOpen} />
          </div>
        ))}
      </div>
    </section>
  );
}

export default function VideoHomePage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [account, setAccount] = useState(() => acfanMe());
  const [loginOpen, setLoginOpen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  const [channel, setChannel] = useState<ChannelID>("featured");
  const [sections, setSections] = useState<AcfanSection[]>([]);
  const [categories, setCategories] = useState<AcfanCategory[]>([]);
  const [categoryId, setCategoryId] = useState("");
  const [catalog, setCatalog] = useState<AcfanVideo[]>([]);
  const [catalogPage, setCatalogPage] = useState(1);
  const [catalogHasMore, setCatalogHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [loadingCategory, setLoadingCategory] = useState(false);

  const [queryInput, setQueryInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [searchRetry, setSearchRetry] = useState(0);
  const [searchItems, setSearchItems] = useState<AcfanVideo[]>([]);
  const [searchPage, setSearchPage] = useState(1);
  const [searchHasMore, setSearchHasMore] = useState(false);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchLoadingMore, setSearchLoadingMore] = useState(false);
  const [searchError, setSearchError] = useState("");
  const searchSeq = useRef(0);
  const channelSeq = useRef(0);
  const [hotWords, setHotWords] = useState<string[]>([]);

  useEffect(() => {
    const sync = () => setAccount(acfanMe());
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void fetchAcfanHotWords()
      .then((words) => {
        if (!cancelled) setHotWords(words);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    setLoadingMore(false);
    setLoadingCategory(false);
    const seq = ++channelSeq.current;
    setLoading(true);
    setError("");
    setSections([]);
    setCategories([]);
    setCatalog([]);
    setCategoryId("");
    setCatalogPage(1);
    setCatalogHasMore(false);

    const run = async () => {
      try {
        if (channel === "featured" || channel === "restricted") {
          const payload = await acfanRequest("station/stations", {
            query: {
              classifyId: 4,
              page: 1,
              pageSize: 30,
              restricted: channel === "restricted" ? 1 : 0,
            },
          });
          if (seq !== channelSeq.current) return;
          setSections(
            normalizeSections(
              payload.value,
              { domain: payload.domain, authImageCdn: payload.authImageCdn },
              channel === "restricted" ? "anime" : undefined,
            ),
          );
          return;
        }
        const type = channel === "anime" ? 2 : 4;
        const categoryPayload = await acfanRequest("video/classTypeList", {
          query: { type, restricted: 0 },
        });
        if (seq !== channelSeq.current) return;
        const cats = normalizeCategories(categoryPayload.value);
        setCategories(cats);
        const first = cats[0];
        if (!first) return;
        setCategoryId(first.id);
        const catalogPayload = await acfanRequest("video/getByClassify", {
          query: {
            classifyId: first.id,
            page: 1,
            pageSize: 20,
            sortType: 1,
            restricted: 0,
          },
        });
        if (seq !== channelSeq.current) return;
        const items = normalizeVideoList(
          catalogPayload.value,
          { domain: catalogPayload.domain, authImageCdn: catalogPayload.authImageCdn },
          channel === "anime" ? "anime" : "video",
        );
        setCatalog(items);
        setCatalogPage(1);
        setCatalogHasMore(items.length >= 20);
      } catch (e) {
        if (seq === channelSeq.current) setError(errorText(e));
      } finally {
        if (seq === channelSeq.current) setLoading(false);
      }
    };

    void run();
  }, [channel, refreshKey]);

  useEffect(() => {
    const q = searchQuery.trim();
    const seq = ++searchSeq.current;
    setSearchLoadingMore(false);
    if (!q) {
      setSearchItems([]);
      setSearchError("");
      setSearchLoading(false);
      setSearchHasMore(false);
      return;
    }
    setSearchLoading(true);
    setSearchError("");
    setSearchItems([]);
    void (async () => {
      try {
        const { items, more } = await searchAcfanVideos(q, 1);
        if (seq !== searchSeq.current) return;
        setSearchItems(items);
        setSearchPage(1);
        setSearchHasMore(more);
      } catch (e) {
        if (seq === searchSeq.current) setSearchError(errorText(e));
      } finally {
        if (seq === searchSeq.current) setSearchLoading(false);
      }
    })();
  }, [searchQuery, refreshKey, searchRetry]);

  const openVideo = (video: AcfanVideo) => {
    navigate(`/video/${encodeURIComponent(video.id)}`, {
      state: {
        background: { pathname: location.pathname, search: location.search, hash: location.hash },
      },
    });
  };

  const selectCategory = async (id: string) => {
    if (id === categoryId || loadingCategory) return;
    const seq = ++channelSeq.current;
    setCategoryId(id);
    setLoadingCategory(true);
    setError("");
    setCatalog([]);
    setCatalogPage(1);
    setCatalogHasMore(false);
    try {
      const payload = await acfanRequest("video/getByClassify", {
        query: { classifyId: id, page: 1, pageSize: 20, sortType: 1, restricted: 0 },
      });
      if (seq !== channelSeq.current) return;
      const items = normalizeVideoList(
        payload.value,
        { domain: payload.domain, authImageCdn: payload.authImageCdn },
        channel === "anime" ? "anime" : "video",
      );
      setCatalog(items);
      setCatalogHasMore(items.length >= 20);
    } catch (e) {
      if (seq === channelSeq.current) setError(errorText(e));
    } finally {
      if (seq === channelSeq.current) setLoadingCategory(false);
    }
  };

  const loadMoreCatalog = async () => {
    if (loadingMore || !categoryId) return;
    const seq = channelSeq.current;
    const nextPage = catalogPage + 1;
    setLoadingMore(true);
    try {
      const payload = await acfanRequest("video/getByClassify", {
        query: { classifyId: categoryId, page: nextPage, pageSize: 20, sortType: 1, restricted: 0 },
      });
      if (seq !== channelSeq.current) return;
      const items = normalizeVideoList(
        payload.value,
        { domain: payload.domain, authImageCdn: payload.authImageCdn },
        channel === "anime" ? "anime" : "video",
      );
      setCatalog((previous) => [...previous, ...items]);
      setCatalogPage(nextPage);
      setCatalogHasMore(items.length >= 20);
    } catch (e) {
      if (seq === channelSeq.current) setError(errorText(e));
    } finally {
      if (seq === channelSeq.current) setLoadingMore(false);
    }
  };

  const loadMoreSearch = async () => {
    const q = searchQuery.trim();
    if (!q || searchLoadingMore) return;
    const seq = searchSeq.current;
    const nextPage = searchPage + 1;
    setSearchLoadingMore(true);
    try {
      setSearchError("");
      const { items, more } = await searchAcfanVideos(q, nextPage);
      if (seq !== searchSeq.current) return;
      setSearchItems((previous) => {
        const merged = new Map(previous.map((item) => [item.id, item]));
        for (const item of items) merged.set(item.id, item);
        return [...merged.values()];
      });
      setSearchPage(nextPage);
      setSearchHasMore(more);
    } catch (e) {
      if (seq === searchSeq.current) setSearchError(errorText(e));
    } finally {
      if (seq === searchSeq.current) setSearchLoadingMore(false);
    }
  };

  const submitSearch = () => {
    const q = queryInput.trim();
    if (q && q === searchQuery) setSearchRetry((key) => key + 1);
    setSearchQuery(q);
    if (!q) setQueryInput("");
  };

  const clearSearch = () => {
    setQueryInput("");
    setSearchQuery("");
  };

  const onLoggedIn = () => {
    setAccount(acfanMe());
    setRefreshKey((key) => key + 1);
  };

  const onLogout = () => {
    acfanLogout();
    setAccount(acfanMe());
    setRefreshKey((key) => key + 1);
  };

  const searching = Boolean(searchQuery.trim());
  const featured = sections.flatMap((section) => section.items.slice(0, 1)).slice(0, 5);

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={account.loggedIn ? onLogout : () => setLoginOpen(true)}
            title={account.loggedIn ? `退出 ${account.account}` : "登录 A站"}
            className="flex h-11 flex-none flex-col items-center justify-center gap-0.5 text-[10px] text-accent"
          >
            {account.loggedIn ? <LogOut size={18} /> : <UserRound size={18} />}
            {account.loggedIn ? "退出" : "登录"}
          </button>
          <div className="flex min-w-0 flex-1 items-center gap-1 rounded-full bg-accent/10 px-1 focus-within:ring-1 focus-within:ring-accent">
            <Search className="ml-2 h-4 w-4 flex-none text-zinc-600" />
            <input
              value={queryInput}
              onChange={(event) => setQueryInput(event.target.value)}
              enterKeyHint="search"
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.nativeEvent.isComposing) submitSearch();
              }}
              aria-label="A站站内搜索"
              placeholder="搜索 A站视频、动漫或标签"
              className="h-10 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-zinc-400"
            />
            {queryInput ? (
              <button
                type="button"
                onClick={clearSearch}
                className="rounded-pill px-2 py-1 text-xs text-zinc-500 hover:bg-zinc-50"
              >
                清空
              </button>
            ) : null}
            <button
              type="button"
              onClick={submitSearch}
              className="h-11 flex-none px-2.5 text-xs font-semibold text-accent"
            >
              搜索
            </button>
          </div>
        </div>

        {hotWords.length > 0 && !searching ? (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            <span className="flex-none text-[11px] text-zinc-400">热搜</span>
            {hotWords.map((word) => (
              <button
                key={word}
                type="button"
                onClick={() => {
                  setQueryInput(word);
                  setSearchQuery(word);
                }}
                className="flex-none rounded-pill border border-zinc-200 bg-white px-2.5 py-1 text-[11px] text-zinc-600 hover:border-zinc-300 hover:text-zinc-900"
              >
                {word}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {searching ? (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <div className="text-sm font-medium text-zinc-800">“{searchQuery}” 的搜索结果</div>
            <button
              type="button"
              onClick={clearSearch}
              className="text-xs text-zinc-500 hover:text-zinc-900"
            >
              返回频道
            </button>
          </div>
          {searchError ? (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs leading-5 text-red-700">
              {searchError}{" "}
              <button type="button" className="underline" onClick={submitSearch}>
                重试
              </button>
            </div>
          ) : null}
          {searchLoading ? (
            <Loading className="min-h-[30vh]" label="正在搜索" />
          ) : searchItems.length === 0 ? (
            searchError ? null : (
              <EmptyState title="没有找到结果" description="换个关键词试试。" />
            )
          ) : (
            <>
              <div className="grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-3">
                {searchItems.map((video) => (
                  <VideoCard key={`${video.id}-${video.title}`} video={video} onOpen={openVideo} />
                ))}
              </div>
              {searchHasMore ? (
                <button
                  type="button"
                  disabled={searchLoadingMore}
                  onClick={() => void loadMoreSearch()}
                  className="h-10 w-full rounded-pill border border-zinc-300 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
                >
                  {searchLoadingMore ? "加载中…" : "加载更多"}
                </button>
              ) : null}
            </>
          )}
        </div>
      ) : (
        <>
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {CHANNELS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setChannel(item.id)}
                className={[
                  "flex-none rounded-pill px-3 py-2 text-sm font-medium transition-colors",
                  channel === item.id ? "bg-accent text-accent-fg" : "text-zinc-600 hover:text-zinc-900",
                ].join(" ")}
              >
                {item.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setRefreshKey((key) => key + 1)}
              className="ml-auto inline-flex flex-none items-center gap-1 rounded-pill px-2.5 py-1.5 text-xs text-zinc-500 hover:bg-zinc-50 hover:text-zinc-900"
              title="刷新"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              刷新
            </button>
          </div>

          {error ? (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs leading-5 text-red-700">
              <span className="min-w-0 break-words">{error}</span>
              <button
                type="button"
                className="flex-none underline"
                onClick={() => setRefreshKey((key) => key + 1)}
              >
                重试
              </button>
            </div>
          ) : null}

          {loading ? (
            <Loading className="min-h-[30vh]" label="正在加载视频" />
          ) : error && !sections.length && !catalog.length ? null : channel === "featured" ||
            channel === "restricted" ? (
            sections.length === 0 ? (
              <EmptyState title="暂无内容" description="稍后刷新再试试。" />
            ) : (
              <div className="space-y-6">
                {featured.length > 0 && (
                  <div
                    className="flex snap-x snap-mandatory gap-3 overflow-x-auto"
                    aria-label="频道推荐"
                  >
                    {featured.map((video, index) => (
                      <button
                        type="button"
                        key={`${index}-${video.id}`}
                        onClick={() => openVideo(video)}
                        className="relative aspect-video max-h-80 w-full flex-none snap-center overflow-hidden rounded-xl bg-zinc-200 text-left sm:w-[75%]"
                      >
                        <AcfanImage
                          src={video.banner || video.cover}
                          alt=""
                          thumb={false}
                          className="h-full w-full object-cover"
                        />
                        <div className="absolute inset-x-0 bottom-0 flex items-end gap-3 bg-gradient-to-t from-black/85 to-transparent px-3 pb-3 pt-12 text-white">
                          <span className="line-clamp-2 flex-1 text-sm font-semibold">
                            {video.title}
                          </span>
                          <span className="rounded-full bg-black/40 px-2 py-1 text-[11px] tabular-nums">
                            {index + 1} / {featured.length}
                          </span>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
                {sections.map((section) => (
                  <VideoShelf key={section.id} section={section} onOpen={openVideo} />
                ))}
              </div>
            )
          ) : (
            <div className="space-y-3">
              {categories.length > 0 ? (
                <div className="flex gap-1.5 overflow-x-auto pb-0.5">
                  {categories.map((category) => (
                    <button
                      key={category.id}
                      type="button"
                      disabled={loadingCategory}
                      onClick={() => void selectCategory(category.id)}
                      className={[
                        "flex-none rounded-pill px-3 py-1 text-[11px] transition-colors disabled:opacity-60",
                        categoryId === category.id
                          ? "bg-accent/10 font-medium text-accent"
                          : "text-zinc-600 hover:text-zinc-900",
                      ].join(" ")}
                    >
                      {category.title}
                    </button>
                  ))}
                </div>
              ) : null}
              {loadingCategory ? (
                <Loading className="min-h-[30vh]" label="正在切换分类" />
              ) : catalog.length === 0 ? (
                <EmptyState title="暂无内容" description="这个分类下暂时没有视频。" />
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-3">
                    {catalog.map((video) => (
                      <VideoCard key={`${video.id}-${video.title}`} video={video} onOpen={openVideo} />
                    ))}
                  </div>
                  {catalogHasMore ? (
                    <button
                      type="button"
                      disabled={loadingMore}
                      onClick={() => void loadMoreCatalog()}
                      className="h-10 w-full rounded-pill border border-zinc-300 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
                    >
                      {loadingMore ? "加载中…" : "加载更多"}
                    </button>
                  ) : null}
                </>
              )}
            </div>
          )}
        </>
      )}

      <AcfanLoginDialog open={loginOpen} onClose={() => setLoginOpen(false)} onLoggedIn={onLoggedIn} />
    </div>
  );
}
