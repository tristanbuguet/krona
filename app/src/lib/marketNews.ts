import { createHash } from "node:crypto";
import type { PortfolioNewsItem } from "./financeTypes";
import { findCatalogAssetBySymbol } from "./marketCatalog";

export interface PortfolioNewsQueryAsset {
  symbol: string;
  name: string;
  ticker?: string;
  accentColor?: string;
}

interface CacheEntry {
  items: PortfolioNewsItem[];
  expiresAt: number;
}

const NEWS_CACHE = new Map<string, CacheEntry>();
const CACHE_TTL_MS = 5 * 60 * 1000;

function decodeXmlEntities(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(Number(dec)))
    .replace(/\s+/g, " ")
    .trim();
}

function formatNewsPublishedAt(dateStr: string | number): string {
  const ms = typeof dateStr === "number" ? dateStr * 1000 : Date.parse(dateStr);
  if (!Number.isFinite(ms)) return "Récent";

  const diffMs = Date.now() - ms;
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin >= 0 && diffMin < 60) {
    return `Il y a ${Math.max(1, diffMin)} min`;
  }
  const diffHours = Math.floor(diffMs / 3600000);
  if (diffHours >= 1 && diffHours < 24) {
    return `Il y a ${diffHours} h`;
  }
  const d = new Date(ms);
  return d.toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
}

function buildSearchTermForAsset(asset: PortfolioNewsQueryAsset): string {
  const catalog = findCatalogAssetBySymbol(asset.symbol);
  const rawName = (catalog?.name || asset.name || asset.symbol).trim();
  const lower = rawName.toLowerCase();

  if (lower.includes("msci world") || asset.symbol.startsWith("CW8") || asset.symbol.startsWith("WPEA") || asset.symbol.startsWith("DCAM")) {
    return `"MSCI World" OR "Amundi" ETF bourse`;
  }
  if (lower.includes("s&p 500") || asset.symbol.startsWith("ESE") || asset.symbol.startsWith("PSP5")) {
    return `"S&P 500" ETF bourse`;
  }
  if (lower.includes("nasdaq") || asset.symbol.startsWith("PUST")) {
    return `"Nasdaq 100" ETF bourse`;
  }
  if (lower.includes("emerging") || asset.symbol.startsWith("PAEEM")) {
    return `"MSCI Emerging" OR "marchés émergents" ETF bourse`;
  }
  if (lower.includes("or ") || lower.includes("gold") || asset.symbol === "4GLD.DE" || asset.symbol === "GC=F") {
    return `"cours de l'or" bourse`;
  }

  // Nettoyer suffixes légaux / boursiers pour garder un nom d'entreprise lisible
  const cleanBrand = rawName
    .replace(/\b(inc\.?|corp\.?|corporation|sa|sas|se|nv|plc|ucits|etf|swap|pea|eur|usd)\b/gi, "")
    .replace(/\([^)]*\)/g, "")
    .replace(/\s+/g, " ")
    .trim();

  const shortTerm = cleanBrand.split(" ").slice(0, 3).join(" ").trim() || asset.symbol;
  return `"${shortTerm}" bourse action`;
}

function stripPublisherFromTitle(title: string, publisher: string): string {
  if (!publisher) return title;
  const suffix = ` - ${publisher}`;
  if (title.endsWith(suffix)) {
    return title.slice(0, -suffix.length).trim();
  }
  const idx = title.lastIndexOf(" - ");
  if (idx > 20 && title.length - idx <= 45) {
    return title.slice(0, idx).trim();
  }
  return title;
}

export interface RawParsedNews {
  id: string;
  title: string;
  source: string;
  sourceUrl?: string;
  publishedMs: number;
  publishedAt: string;
  tickerTag: string;
  accentColor: string;
  url: string;
}

async function fetchGoogleNewsForAsset(asset: PortfolioNewsQueryAsset): Promise<RawParsedNews[]> {
  const query = buildSearchTermForAsset(asset);
  const tickerTag = (asset.ticker || asset.symbol.replace(/\.(PA|DE|AS|L|SW|MI)$/i, "")).toUpperCase();
  const accentColor = asset.accentColor || "#4566ff";

  try {
    const res = await fetch(
      `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=fr&gl=FR&ceid=FR:fr`,
      {
        headers: { "User-Agent": "Mozilla/5.0" },
        cache: "no-store",
        signal: AbortSignal.timeout(6000),
      }
    );
    if (!res.ok) return [];
    const xml = await res.text();
    const matches = xml.matchAll(
      /<item>[\s\S]*?<title>([\s\S]*?)<\/title>[\s\S]*?<link>([\s\S]*?)<\/link>[\s\S]*?<pubDate>([\s\S]*?)<\/pubDate>(?:[\s\S]*?<source([^>]*)>([\s\S]*?)<\/source>)?[\s\S]*?<\/item>/g
    );

    const parsed: RawParsedNews[] = [];
    for (const match of matches) {
      const rawTitle = decodeXmlEntities(match[1] || "");
      const link = decodeXmlEntities(match[2] || "");
      const pubDate = decodeXmlEntities(match[3] || "");
      const sourceAttrs = match[4] || "";
      const sourceUrlMatch = /\burl="([^"]+)"/i.exec(sourceAttrs);
      const sourceUrl = sourceUrlMatch ? decodeXmlEntities(sourceUrlMatch[1]) : undefined;
      const source = decodeXmlEntities(match[5] || "") || "Actualités";
      if (!rawTitle || !link) continue;

      const title = stripPublisherFromTitle(rawTitle, source);
      const publishedMs = Date.parse(pubDate) || 0;
      parsed.push({
        // Hash de l'URL complète : les 16 premiers caractères du base64 étaient identiques
        // pour toutes les URL « https://news… » (clés React en double).
        id: `${tickerTag}-${createHash("sha1").update(link).digest("hex").slice(0, 16)}`,
        title,
        source,
        ...(sourceUrl ? { sourceUrl } : {}),
        publishedMs,
        publishedAt: formatNewsPublishedAt(pubDate),
        tickerTag,
        accentColor,
        url: link,
      });
      if (parsed.length >= 4) break;
    }
    return parsed;
  } catch {
    return [];
  }
}

interface YahooNewsSearchResponse {
  news?: Array<{
    uuid?: string;
    title?: string;
    publisher?: string;
    link?: string;
    providerPublishTime?: number;
  }>;
}

async function fetchYahooNewsForAsset(asset: PortfolioNewsQueryAsset): Promise<RawParsedNews[]> {
  const tickerTag = (asset.ticker || asset.symbol.replace(/\.(PA|DE|AS|L|SW|MI)$/i, "")).toUpperCase();
  const accentColor = asset.accentColor || "#4566ff";

  try {
    const res = await fetch(
      `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(asset.symbol)}&quotesCount=0&newsCount=4`,
      {
        headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" },
        cache: "no-store",
        signal: AbortSignal.timeout(5000),
      }
    );
    if (!res.ok) return [];
    const json = (await res.json()) as YahooNewsSearchResponse;
    const list: RawParsedNews[] = [];
    for (const item of json.news || []) {
      if (!item.title || !item.link) continue;
      const pubSec = typeof item.providerPublishTime === "number" ? item.providerPublishTime : 0;
      list.push({
        id: item.uuid || `${tickerTag}-${pubSec}`,
        title: item.title.trim(),
        source: (item.publisher || "Yahoo Finance").trim(),
        sourceUrl: item.link,
        publishedMs: pubSec * 1000,
        publishedAt: pubSec > 0 ? formatNewsPublishedAt(pubSec) : "Récent",
        tickerTag,
        accentColor,
        url: item.link,
      });
    }
    return list;
  } catch {
    return [];
  }
}

function newsTitleKey(title: string): string {
  return title
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "")
    .slice(0, 48);
}

/**
 * Alterne les actualités entre les actifs : à chaque tour, l'article le plus récent de chaque
 * actif (tour trié par date). Un actif très couvert (l'or) ne prend donc plus toutes les places.
 * Doublons (titre ou URL) retirés.
 */
export function interleaveNewsByAsset(
  batches: readonly (readonly RawParsedNews[])[],
  limit: number
): RawParsedNews[] {
  const seenTitles = new Set<string>();
  const seenUrls = new Set<string>();
  const queues = batches.map((batch) =>
    [...batch].sort((a, b) => b.publishedMs - a.publishedMs)
  );
  const result: RawParsedNews[] = [];

  while (result.length < limit && queues.some((q) => q.length > 0)) {
    const round: RawParsedNews[] = [];
    for (const queue of queues) {
      while (queue.length > 0) {
        const item = queue.shift()!;
        const titleKey = newsTitleKey(item.title);
        if (!titleKey || seenTitles.has(titleKey) || seenUrls.has(item.url)) continue;
        seenTitles.add(titleKey);
        seenUrls.add(item.url);
        round.push(item);
        break;
      }
    }
    round.sort((a, b) => b.publishedMs - a.publishedMs);
    result.push(...round);
  }

  return result.slice(0, limit);
}

export async function fetchTargetedPortfolioNews(
  assets: PortfolioNewsQueryAsset[],
  options: { forceRefresh?: boolean; limit?: number } = {}
): Promise<PortfolioNewsItem[]> {
  const normalizedAssets = assets
    .filter((a) => a && typeof a.symbol === "string" && a.symbol.trim().length > 0)
    .slice(0, 6);

  if (normalizedAssets.length === 0) {
    return [];
  }

  const limit = options.limit ?? 8;
  const cacheKey = normalizedAssets
    .map((a) => a.symbol.trim().toUpperCase())
    .sort()
    .join(",");

  if (!options.forceRefresh) {
    const cached = NEWS_CACHE.get(cacheKey);
    if (cached && Date.now() < cached.expiresAt) {
      return cached.items.slice(0, limit);
    }
  }

  const batches = await Promise.all(
    normalizedAssets.map(async (asset) => {
      const rssItems = await fetchGoogleNewsForAsset(asset);
      if (rssItems.length >= 2) {
        return rssItems;
      }
      const yahooItems = await fetchYahooNewsForAsset(asset);
      return [...rssItems, ...yahooItems];
    })
  );

  const combined = interleaveNewsByAsset(batches, limit);

  const finalItems: PortfolioNewsItem[] = combined.map((item) => ({
    id: item.id,
    title: item.title,
    source: item.source,
    ...(item.sourceUrl ? { sourceUrl: item.sourceUrl } : {}),
    publishedAt: item.publishedAt,
    tickerTag: item.tickerTag,
    accentColor: item.accentColor,
    url: item.url,
  }));

  if (finalItems.length > 0) {
    NEWS_CACHE.set(cacheKey, {
      items: finalItems,
      expiresAt: Date.now() + CACHE_TTL_MS,
    });
  }

  return finalItems;
}
