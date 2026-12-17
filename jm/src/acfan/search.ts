import { acfanRequest } from "./client";
import { normalizeVideoList, type AcfanVideo } from "./mappers";

export function uniqueVideos(items: AcfanVideo[]): AcfanVideo[] {
  return Array.from(new Map(items.map((item) => [item.id, item])).values());
}

/** Search both AcFan anime and video indexes and merge duplicates. */
export async function searchAcfanVideos(searchWord: string, page: number) {
  const results = await Promise.allSettled(
    [1, 5].map(async (searchType) => {
      const payload = await acfanRequest("search/keyWordV2", {
        query: { page, pageSize: 20, searchWord, searchType },
      });
      return normalizeVideoList(payload.value, payload);
    }),
  );
  const lists = results.flatMap((result) =>
    result.status === "fulfilled" ? [result.value] : [],
  );
  const items = uniqueVideos(lists.flat());
  const failure = results.find((result) => result.status === "rejected");
  if (!items.length && failure?.status === "rejected") throw failure.reason;
  return { items, more: lists.some((list) => list.length >= 20) };
}

export async function fetchAcfanHotWords(): Promise<string[]> {
  const payload = await acfanRequest("search/hot/list", { auth: true });
  const list = findHotWords(payload.value);
  const words: string[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const object = item as Record<string, unknown>;
    const word = String(
      object.hotTitle ?? object.searchWord ?? object.keyword ?? object.name ?? object.title ?? "",
    ).trim();
    if (word && !words.includes(word)) words.push(word);
    if (words.length >= 16) break;
  }
  return words;
}

function findHotWords(value: unknown, depth = 0): unknown[] {
  if (depth > 4 || !value) return [];
  if (Array.isArray(value)) return value;
  if (typeof value !== "object") return [];
  const object = value as Record<string, unknown>;
  for (const key of ["videoHotWordRes", "hotTopicRes", "hotList", "list", "data"]) {
    const found = findHotWords(object[key], depth + 1);
    if (found.length) return found;
  }
  return [];
}
