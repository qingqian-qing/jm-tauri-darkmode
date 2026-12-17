import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { RefreshCw, Search } from "lucide-react";

import EmptyState from "../components/EmptyState";
import Loading from "../components/Loading";
import PageHeader from "../components/PageHeader";
import AcfanImage from "../acfan/AcfanImage";
import { fetchAcfanHotWords, searchAcfanVideos } from "../acfan/search";
import type { AcfanVideo } from "../acfan/mappers";

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export default function AcfanSearchPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const initial = params.get("q") ?? "";
  const [queryInput, setQueryInput] = useState(initial);
  const [query, setQuery] = useState(initial);
  const [items, setItems] = useState<AcfanVideo[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [retryKey, setRetryKey] = useState(0);
  const [hotWords, setHotWords] = useState<string[]>([]);
  const seqRef = useRef(0);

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
    const q = query.trim();
    const seq = ++seqRef.current;
    setLoadingMore(false);
    if (!q) {
      setItems([]);
      setError("");
      setLoading(false);
      setHasMore(false);
      return;
    }
    setLoading(true);
    setError("");
    setItems([]);
    void (async () => {
      try {
        const result = await searchAcfanVideos(q, 1);
        if (seq !== seqRef.current) return;
        setItems(result.items);
        setPage(1);
        setHasMore(result.more);
      } catch (e) {
        if (seq === seqRef.current) setError(errorText(e));
      } finally {
        if (seq === seqRef.current) setLoading(false);
      }
    })();
  }, [query, retryKey]);

  const loadMore = async () => {
    if (!query.trim() || loadingMore) return;
    const seq = seqRef.current;
    const nextPage = page + 1;
    setLoadingMore(true);
    try {
      const result = await searchAcfanVideos(query.trim(), nextPage);
      if (seq !== seqRef.current) return;
      setItems((previous) => {
        const merged = new Map(previous.map((item) => [item.id, item]));
        for (const item of result.items) merged.set(item.id, item);
        return [...merged.values()];
      });
      setPage(nextPage);
      setHasMore(result.more);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setLoadingMore(false);
    }
  };

  const submit = (value = queryInput) => {
    const q = value.trim();
    setQueryInput(q);
    setQuery(q);
    if (q) setParams({ q }, { replace: true });
    else setParams({}, { replace: true });
    if (q && q === query) setRetryKey((key) => key + 1);
  };

  const openVideo = (video: AcfanVideo) => {
    navigate(`/video/${encodeURIComponent(video.id)}`, {
      state: { background: { pathname: location.pathname, search: location.search, hash: location.hash } },
    });
  };

  return (
    <div className="space-y-4">
      <PageHeader eyebrow="A站 · AcFan" title="搜索" description="搜索 A站动漫与影视。" />
      <div className="flex items-center gap-2 rounded-2xl border border-zinc-200 bg-white p-1.5 shadow-sm">
        <Search className="ml-2 h-4 w-4 flex-none text-zinc-400" />
        <input
          value={queryInput}
          onChange={(event) => setQueryInput(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.nativeEvent.isComposing) submit();
          }}
          enterKeyHint="search"
          placeholder="搜索动漫、影视或标签"
          className="h-10 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-zinc-400"
        />
        <button
          type="button"
          onClick={() => submit()}
          className="h-10 flex-none rounded-xl bg-accent px-4 text-xs font-medium text-accent-fg"
        >
          搜索
        </button>
      </div>

      {hotWords.length > 0 && !query ? (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <span className="flex-none text-[11px] text-zinc-400">热搜</span>
          {hotWords.map((word) => (
            <button
              key={word}
              type="button"
              onClick={() => submit(word)}
              className="flex-none rounded-pill border border-zinc-200 bg-white px-2.5 py-1 text-[11px] text-zinc-600 hover:border-zinc-300 hover:text-zinc-900"
            >
              {word}
            </button>
          ))}
        </div>
      ) : null}

      {!query ? (
        <EmptyState title="搜索 A站" description="输入关键词或点一个热搜词开始搜索。" />
      ) : error ? (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs leading-5 text-red-700">
          <span className="min-w-0 break-words">{error}</span>
          <button
            type="button"
            onClick={() => setRetryKey((key) => key + 1)}
            className="inline-flex flex-none items-center gap-1 rounded-pill border border-red-300 px-2.5 py-1 text-[11px] font-medium text-red-800"
          >
            <RefreshCw className="h-3 w-3" />
            重试
          </button>
        </div>
      ) : loading ? (
        <Loading className="min-h-[30vh]" label="正在搜索" />
      ) : items.length === 0 ? (
        <EmptyState title="没有找到结果" description="换个关键词试试。" />
      ) : (
        <>
          <div className="text-xs text-zinc-500">“{query}” 的搜索结果</div>
          <div className="grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-3">
            {items.map((video) => (
              <button
                key={video.id}
                type="button"
                onClick={() => openVideo(video)}
                className="group w-full text-left"
              >
                <div className="relative aspect-video w-full overflow-hidden rounded-xl bg-zinc-200">
                  <AcfanImage
                    src={video.banner || video.cover}
                    alt={video.title}
                    className="h-full w-full object-cover transition-transform duration-300 group-active:scale-[0.98]"
                  />
                  {video.episodeLabel ? (
                    <span className="absolute bottom-1.5 right-1.5 max-w-[85%] truncate rounded-md bg-black/70 px-1.5 py-0.5 text-[10px] text-white">
                      {video.episodeLabel}
                    </span>
                  ) : null}
                </div>
                <div className="mt-1.5 line-clamp-2 break-words text-[12px] font-medium leading-4 text-zinc-900">
                  {video.title}
                </div>
                <div className="mt-0.5 truncate text-[10px] text-zinc-500">
                  {video.tags.slice(0, 2).join(" · ") || ""}
                </div>
              </button>
            ))}
          </div>
          {hasMore ? (
            <button
              type="button"
              disabled={loadingMore}
              onClick={() => void loadMore()}
              className="h-10 w-full rounded-pill border border-zinc-300 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
            >
              {loadingMore ? "加载中…" : "加载更多"}
            </button>
          ) : null}
        </>
      )}
    </div>
  );
}
