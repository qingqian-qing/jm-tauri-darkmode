import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { LogOut, RefreshCw, Search, UserRound } from "lucide-react";

import EmptyState from "../components/EmptyState";
import Loading from "../components/Loading";
import PageHeader from "../components/PageHeader";
import AcfanCommunityPanel from "../acfan/AcfanCommunityPanel";
import AcfanImage from "../acfan/AcfanImage";
import AcfanLoginDialog from "../acfan/AcfanLoginDialog";
import { acfanLogout, acfanMe, acfanRequest } from "../acfan/client";
import {
  findArray,
  normalizeCategories,
  normalizeSections,
  normalizeVideoList,
  type AcfanCategory,
  type AcfanSection,
  type AcfanVideo,
} from "../acfan/mappers";

type ChannelID = "featured" | "anime" | "video" | "restricted";
type Area = "videos" | "community";

const CHANNELS: Array<{ id: ChannelID; label: string }> = [
  { id: "featured", label: "精选" },
  { id: "anime", label: "动漫" },
  { id: "video", label: "视频" },
  { id: "restricted", label: "里番" },
];

function errorText(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

function VideoCard(props: { video: AcfanVideo; onOpen: (video: AcfanVideo) => void }) {
  const { video } = props;
  return (
    <button
      type="button"
      onClick={() => props.onOpen(video)}
      className="group w-full text-left"
    >
      <div className="relative aspect-[3/4] w-full overflow-hidden rounded-md bg-zinc-100">
        <AcfanImage
          src={video.cover}
          alt={video.title}
          className="h-full w-full object-cover transition-transform duration-200 group-active:scale-[0.98]"
        />
        {video.isPremium ? (
          <span className="absolute left-1 top-1 rounded bg-black/65 px-1.5 py-0.5 text-[9px] text-white">
            付费
          </span>
        ) : null}
        {video.episodeLabel ? (
          <span className="absolute bottom-1 right-1 max-w-[85%] truncate rounded bg-black/60 px-1.5 py-0.5 text-[9px] text-white">
            {video.episodeLabel}
          </span>
        ) : null}
      </div>
      <div className="mt-1.5 line-clamp-2 break-words text-[12px] font-medium leading-4 text-zinc-900">
        {video.title}
      </div>
      <div className="mt-0.5 truncate text-[10px] text-zinc-500">
        {video.tags.slice(0, 2).join(" · ")}
      </div>
    </button>
  );
}

export default function VideoHomePage() {
  const navigate = useNavigate();
  const [area, setArea] = useState<Area>("videos");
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
  const [searchScope, setSearchScope] = useState<"anime" | "video">("anime");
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
    let cancelled = false;
    void (async () => {
      try {
        const payload = await acfanRequest("search/hot/list", { auth: true });
        if (cancelled) return;
        const list = findArray(payload.value, ["videoHotWordRes", "hotTopicRes"]);
        const words: string[] = [];
        for (const item of list) {
          if (!item || typeof item !== "object") continue;
          const object = item as Record<string, unknown>;
          const word = String(object.hotTitle ?? object.searchWord ?? object.keyword ?? object.name ?? object.title ?? "").trim();
          if (word && !words.includes(word)) words.push(word);
          if (words.length >= 16) break;
        }
        setHotWords(words);
      } catch {
        // Hot words are optional.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (area !== "videos" || searchQuery.trim()) return;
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
  }, [area, channel, refreshKey, searchQuery]);

  useEffect(() => {
    const q = searchQuery.trim();
    const seq = ++searchSeq.current;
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
        const payload = await acfanRequest("search/keyWordV2", {
          query: {
            page: 1,
            pageSize: 20,
            searchWord: q,
            searchType: searchScope === "anime" ? 1 : 5,
          },
        });
        if (seq !== searchSeq.current) return;
        const items = normalizeVideoList(payload.value, {
          domain: payload.domain,
          authImageCdn: payload.authImageCdn,
        });
        setSearchItems(items);
        setSearchPage(1);
        setSearchHasMore(items.length >= 20);
      } catch (e) {
        if (seq === searchSeq.current) setSearchError(errorText(e));
      } finally {
        if (seq === searchSeq.current) setSearchLoading(false);
      }
    })();
  }, [searchQuery, searchScope, refreshKey]);

  const openVideo = (video: AcfanVideo) => {
    navigate(`/video/${video.id}`, { state: { video } });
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
      setError(errorText(e));
    } finally {
      setLoadingMore(false);
    }
  };

  const loadMoreSearch = async () => {
    const q = searchQuery.trim();
    if (!q || searchLoadingMore) return;
    const seq = searchSeq.current;
    const nextPage = searchPage + 1;
    setSearchLoadingMore(true);
    try {
      const payload = await acfanRequest("search/keyWordV2", {
        query: {
          page: nextPage,
          pageSize: 20,
          searchWord: q,
          searchType: searchScope === "anime" ? 1 : 5,
        },
      });
      if (seq !== searchSeq.current) return;
      const items = normalizeVideoList(payload.value, {
        domain: payload.domain,
        authImageCdn: payload.authImageCdn,
      });
      setSearchItems((previous) => [...previous, ...items]);
      setSearchPage(nextPage);
      setSearchHasMore(items.length >= 20);
    } catch (e) {
      setSearchError(errorText(e));
    } finally {
      setSearchLoadingMore(false);
    }
  };

  const submitSearch = () => {
    const q = queryInput.trim();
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
        eyebrow="PicaV · AcFan"
        title="视频"
        description="独立视频区：频道、搜索、播放、评论和社区动态。内容来源于 AcFan。"
        action={
          account.loggedIn ? (
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 rounded-pill border border-zinc-300 px-3 py-1.5 text-xs text-zinc-700 hover:bg-zinc-50"
              title={`退出 ${account.account}`}
            >
              <LogOut className="h-3.5 w-3.5" />
              退出
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setLoginOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-pill border border-zinc-300 px-3 py-1.5 text-xs text-zinc-800 hover:bg-zinc-50"
            >
              <UserRound className="h-3.5 w-3.5" />
              登录 AcFan
            </button>
          )
        }
      />

      <div className="flex items-center gap-2">
        <div className="flex rounded-pill bg-zinc-50 p-1">
          <button
            type="button"
            onClick={() => setArea("videos")}
            className={[
              "rounded-pill px-4 py-1.5 text-xs font-medium transition-colors",
              area === "videos" ? "bg-accent text-accent-fg" : "text-zinc-600 hover:text-zinc-900",
            ].join(" ")}
          >
            影视
          </button>
          <button
            type="button"
            onClick={() => setArea("community")}
            className={[
              "rounded-pill px-4 py-1.5 text-xs font-medium transition-colors",
              area === "community" ? "bg-accent text-accent-fg" : "text-zinc-600 hover:text-zinc-900",
            ].join(" ")}
          >
            社区
          </button>
        </div>
        {area === "videos" ? (
          <button
            type="button"
            onClick={() => setRefreshKey((key) => key + 1)}
            className="ml-auto inline-flex items-center gap-1 rounded-pill px-2.5 py-1.5 text-xs text-zinc-500 hover:bg-zinc-50 hover:text-zinc-900"
            title="刷新"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            刷新
          </button>
        ) : null}
      </div>

      {area === "videos" ? (
        <>
          <div className="space-y-2">
            <div className="flex items-center gap-2 rounded-lg border border-zinc-200 bg-surface p-1.5 shadow-sm">
              <Search className="ml-2 h-4 w-4 flex-none text-zinc-400" />
              <input
                value={queryInput}
                onChange={(event) => setQueryInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") submitSearch();
                }}
                placeholder="搜索视频、动漫、标签或作者"
                className="h-9 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-zinc-400"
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
                className="h-9 flex-none rounded-pill bg-accent px-4 text-xs font-medium text-accent-fg"
              >
                搜索
              </button>
            </div>
            <div className="flex items-center gap-1.5 text-[11px] text-zinc-500">
              <span>搜索范围</span>
              {(["anime", "video"] as const).map((scope) => (
                <button
                  key={scope}
                  type="button"
                  onClick={() => {
                    setSearchScope(scope);
                    if (searchQuery.trim()) setSearchQuery(searchQuery);
                  }}
                  className={[
                    "rounded-pill px-2.5 py-1 transition-colors",
                    searchScope === scope
                      ? "bg-zinc-200 font-medium text-zinc-900"
                      : "hover:text-zinc-800",
                  ].join(" ")}
                >
                  {scope === "anime" ? "动漫" : "视频"}
                </button>
              ))}
            </div>
          </div>

          {searching ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="text-sm font-medium text-zinc-800">
                  “{searchQuery}” 的搜索结果
                </div>
                <button
                  type="button"
                  onClick={clearSearch}
                  className="text-xs text-zinc-500 hover:text-zinc-900"
                >
                  返回频道
                </button>
              </div>
              {searchError ? (
                <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs leading-5 text-red-700">
                  {searchError}
                </div>
              ) : null}
              {searchLoading ? (
                <Loading className="min-h-[30vh]" label="正在搜索" />
              ) : searchItems.length === 0 ? (
                <EmptyState title="没有找到结果" description="换个关键词或切换搜索范围试试。" />
              ) : (
                <>
                  <div className="grid grid-cols-3 gap-x-2.5 gap-y-4 sm:grid-cols-4">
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
                        ? "bg-accent text-accent-fg"
                        : "bg-surface text-zinc-600 hover:text-zinc-900",
                    ].join(" ")}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {hotWords.length > 0 && channel === "featured" ? (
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
                      className="flex-none rounded-pill border border-zinc-200 bg-surface px-2.5 py-1 text-[11px] text-zinc-600 hover:border-zinc-300 hover:text-zinc-900"
                    >
                      {word}
                    </button>
                  ))}
                </div>
              ) : null}

              {error ? (
                <div className="flex items-center justify-between gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs leading-5 text-red-700">
                  <span className="min-w-0 break-words">{error}</span>
                  {!account.loggedIn ? (
                    <button
                      type="button"
                      onClick={() => setLoginOpen(true)}
                      className="flex-none rounded-pill border border-red-300 px-2.5 py-1 text-[11px] font-medium text-red-800"
                    >
                      登录
                    </button>
                  ) : null}
                </div>
              ) : null}

              {loading ? (
                <Loading className="min-h-[30vh]" label="正在加载视频" />
              ) : channel === "featured" || channel === "restricted" ? (
                sections.length === 0 ? (
                  <EmptyState title="暂无内容" description="稍后刷新再试试。" />
                ) : (
                  <div className="space-y-5">
                    {sections.map((section) => (
                      <section key={section.id}>
                        <div className="mb-2 flex items-baseline gap-2">
                          <h2 className="text-sm font-semibold text-zinc-900">{section.title}</h2>
                          {section.subtitle ? (
                            <span className="truncate text-[11px] text-zinc-500">{section.subtitle}</span>
                          ) : null}
                        </div>
                        <div className="flex gap-2.5 overflow-x-auto pb-1">
                          {section.items.map((video) => (
                            <div key={`${section.id}-${video.id}`} className="w-[31%] max-w-[132px] flex-none">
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
                              ? "bg-zinc-200 font-medium text-zinc-900"
                              : "bg-surface text-zinc-600 hover:text-zinc-900",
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
                      <div className="grid grid-cols-3 gap-x-2.5 gap-y-4 sm:grid-cols-4">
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
        </>
      ) : (
        <AcfanCommunityPanel
          account={account}
          onRequireLogin={() => setLoginOpen(true)}
          onOpenPost={(id) => navigate(`/video/community/${id}`)}
        />
      )}

      <AcfanLoginDialog
        open={loginOpen}
        onClose={() => setLoginOpen(false)}
        onLoggedIn={onLoggedIn}
      />
    </div>
  );
}
