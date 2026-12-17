import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { LogOut, Play, RefreshCw, Search, UserRound } from "lucide-react";

import EmptyState from "../components/EmptyState";
import Loading from "../components/Loading";
import PageHeader from "../components/PageHeader";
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
    <button type="button" onClick={() => props.onOpen(video)} className="group w-full text-left">
      <div className="relative aspect-video w-full overflow-hidden rounded-xl bg-zinc-200">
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
      <div className="mt-1.5 line-clamp-2 break-words text-[12.5px] font-medium leading-[17px] text-zinc-900">
        {video.title}
      </div>
      <div className="mt-0.5 truncate text-[10.5px] text-zinc-500">
        {video.tags.slice(0, 2).join(" · ")}
      </div>
    </button>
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

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="A站 · AcFan"
        title="视频"
        description="精选、动漫、影视和里番，点开即可播放与下载。"
        action={
          account.loggedIn ? (
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 rounded-pill border border-zinc-300 bg-white px-3 py-1.5 text-xs text-zinc-700 hover:bg-zinc-50"
              title={`退出 ${account.account}`}
            >
              <LogOut className="h-3.5 w-3.5" />
              退出
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setLoginOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-pill border border-zinc-300 bg-white px-3 py-1.5 text-xs text-zinc-800 hover:bg-zinc-50"
            >
              <UserRound className="h-3.5 w-3.5" />
              登录 A站
            </button>
          )
        }
      />

      <div className="space-y-3">
        <div className="flex items-center gap-2 rounded-2xl border border-zinc-200 bg-white p-1.5 shadow-sm">
          <Search className="ml-2 h-4 w-4 flex-none text-zinc-400" />
          <input
            value={queryInput}
            onChange={(event) => setQueryInput(event.target.value)}
            enterKeyHint="search"
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.nativeEvent.isComposing) submitSearch();
            }}
            placeholder="搜索动漫、视频或标签"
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
            className="h-10 flex-none rounded-xl bg-accent px-4 text-xs font-medium text-accent-fg"
          >
            搜索
          </button>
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
                  "flex-none rounded-pill px-3.5 py-1.5 text-xs font-medium transition-colors",
                  channel === item.id
                    ? "bg-zinc-900 text-white"
                    : "bg-white text-zinc-600 hover:text-zinc-900",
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
                {sections.map((section) => (
                  <section key={section.id}>
                    <div className="mb-2 flex items-baseline gap-2">
                      <h2 className="text-[15px] font-semibold text-zinc-900">{section.title}</h2>
                      {section.subtitle ? (
                        <span className="truncate text-[11px] text-zinc-500">
                          {section.subtitle}
                        </span>
                      ) : null}
                    </div>
                    <div className="flex gap-3 overflow-x-auto pb-1">
                      {section.items.map((video) => (
                        <div
                          key={`${section.id}-${video.id}`}
                          className="w-[44%] max-w-[190px] flex-none"
                        >
                          <VideoCard video={video} onOpen={openVideo} />
                        </div>
                      ))}
                    </div>
                  </section>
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
                          ? "bg-zinc-900 font-medium text-white"
                          : "bg-white text-zinc-600 hover:text-zinc-900",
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

      <AcfanLoginDialog
        open={loginOpen}
        onClose={() => setLoginOpen(false)}
        onLoggedIn={onLoggedIn}
      />
    </div>
  );
}
