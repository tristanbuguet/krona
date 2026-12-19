export type BrandLogoKind = "subscription" | "position" | "media";

export interface BrandLogoQuery {
  kind: BrandLogoKind;
  name?: string;
  brandKey?: string;
  ticker?: string;
  symbol?: string;
  url?: string;
}

interface SimpleIconSpec {
  slug: string;
  hex: string;
}

const SUBSCRIPTION_SIMPLE_ICONS: Array<[RegExp, SimpleIconSpec]> = [
  [/\bspotify\b/, { slug: "spotify", hex: "1DB954" }],
  [/\bapple(\s*one|\s*music|\s*tv|\s*care)?\b/, { slug: "apple", hex: "f5f5f5" }],
  [/\bicloud\b/, { slug: "icloud", hex: "38bdf8" }],
  [/\bnetflix\b/, { slug: "netflix", hex: "E50914" }],
  [/\buber(\s*one)?\b/, { slug: "uber", hex: "f5f5f5" }],
  [/\byoutube\b/, { slug: "youtube", hex: "FF0000" }],
  [/\borange\b/, { slug: "orange", hex: "FF7900" }],
  [/\bdeezer\b/, { slug: "deezer", hex: "A238FF" }],
  [/\bplaystation\b|\bps\s*plus\b/, { slug: "playstation", hex: "f5f5f5" }],
  [/\bnotion\b/, { slug: "notion", hex: "f5f5f5" }],
  [/\bcrunchyroll\b/, { slug: "crunchyroll", hex: "F47521" }],
  [/\btwitch\b/, { slug: "twitch", hex: "9146FF" }],
  [/\bdropbox\b/, { slug: "dropbox", hex: "0061FF" }],
  [/\bnordvpn\b/, { slug: "nordvpn", hex: "4687FF" }],
  [/\bfigma\b/, { slug: "figma", hex: "F24E1E" }],
  [/\bgithub\b/, { slug: "github", hex: "f5f5f5" }],
  // Claude a son propre logo ; Anthropic seul garde celui de l'entreprise.
  [/\bclaude\b/, { slug: "claude", hex: "D97757" }],
  [/\banthropic\b/, { slug: "anthropic", hex: "f5f5f5" }],
];

const SUBSCRIPTION_DOMAINS: Array<[RegExp, string]> = [
  [/\bgoogle(\s*(one|play|workspace|storage|cloud|fi))?\b/, "google.com"],
  [/\buber(\s*(one|eats|pass))?\b/, "uber.com"],
  [/\bchatgpt\b|\bopenai\b/, "openai.com"],
  [/\bbasic[\s-]*fit\b/, "basic-fit.com"],
  [/\bfree(\s*mobile|\s*box)?\b|\bfreebox\b/, "free.fr"],
  [/\bbouygues\b|\bbbox\b/, "bouyguestelecom.fr"],
  [/\bsfr\b|\bred\s+by\s+sfr\b/, "sfr.fr"],
  [/\bsosh\b/, "sosh.fr"],
  [/\bdisney\b/, "disneyplus.com"],
  [/\bcanal\b/, "canalplus.com"],
  [/\bamazon\b|\bprime\b/, "amazon.fr"],
  [/\bfitness\s*park\b/, "fitnesspark.fr"],
  [/\bkeep\s*cool\b/, "keepcool.fr"],
  [/\bon\s*air\b/, "onair-fitness.fr"],
  [/\bmicrosoft\b|\boffice\s*365\b|\bxbox\b/, "microsoft.com"],
  [/\badobe\b/, "adobe.com"],
  [/\bnintendo\b/, "nintendo.com"],
  [/\bstrava\b/, "strava.com"],
  [/\bduolingo\b/, "duolingo.com"],
  [/\bmediapart\b/, "mediapart.fr"],
  [/\bmolotov\b/, "molotov.tv"],
  [/\bspotify\b/, "spotify.com"],
  [/\bapple(\s*one|\s*music|\s*tv|\s*care)?\b/, "apple.com"],
  [/\bicloud\b/, "icloud.com"],
  [/\bnetflix\b/, "netflix.com"],
  [/\byoutube\b/, "youtube.com"],
  [/\borange\b/, "orange.fr"],
  [/\bdeezer\b/, "deezer.com"],
  [/\bplaystation\b|\bps\s*plus\b/, "playstation.com"],
  [/\bnotion\b/, "notion.so"],
  [/\bcrunchyroll\b/, "crunchyroll.com"],
  [/\btwitch\b/, "twitch.tv"],
  [/\bdropbox\b/, "dropbox.com"],
  [/\bnordvpn\b/, "nordvpn.com"],
  [/\bfigma\b/, "figma.com"],
  [/\bgithub\b/, "github.com"],
  [/\bclaude\b/, "claude.ai"],
  [/\banthropic\b/, "anthropic.com"],
];

const POSITION_SIMPLE_ICONS: Array<[RegExp, SimpleIconSpec]> = [
  [/\b(apple|aapl)\b/, { slug: "apple", hex: "f5f5f5" }],
  [/\b(nvidia|nvda)\b/, { slug: "nvidia", hex: "76B900" }],
  [/\b(schneider|su)\b/, { slug: "schneiderelectric", hex: "3DCD58" }],
  [/\b(google|alphabet|goog|googl)\b/, { slug: "google", hex: "f5f5f5" }],
  [/\b(meta|facebook)\b/, { slug: "meta", hex: "0467DF" }],
  [/\b(tesla|tsla)\b/, { slug: "tesla", hex: "E31937" }],
  [/\b(bitcoin|btc)\b/, { slug: "bitcoin", hex: "F7931A" }],
  [/\b(ethereum|eth)\b/, { slug: "ethereum", hex: "8C9EFF" }],
  [/\b(solana|sol)\b/, { slug: "solana", hex: "9945FF" }],
  [/\b(uber)\b/, { slug: "uber", hex: "f5f5f5" }],
  [/\b(netflix|nflx)\b/, { slug: "netflix", hex: "E50914" }],
  [/\b(amd)\b/, { slug: "amd", hex: "f5f5f5" }],
  [/\b(intel|intc)\b/, { slug: "intel", hex: "0071C5" }],
];

const POSITION_DOMAINS: Array<[RegExp, string]> = [
  [/\b(amundi|cw8|paeem|dcam|psp5|pust|cac)\b/, "amundi.com"],
  [/\b(ishares|blackrock|wpea)\b/, "ishares.com"],
  [/\b(bnp|easy|ese)\b/, "bnpparibas.com"],
  [/\b(lvmh|mc)\b/, "lvmh.com"],
  [/\b(apple|aapl)\b/, "apple.com"],
  [/\b(nvidia|nvda)\b/, "nvidia.com"],
  [/\b(schneider|su)\b/, "se.com"],
  [/\b(google|alphabet|goog|googl)\b/, "google.com"],
  [/\b(meta|facebook)\b/, "meta.com"],
  [/\b(tesla|tsla)\b/, "tesla.com"],
  [/\b(uber)\b/, "uber.com"],
  [/\b(netflix|nflx)\b/, "netflix.com"],
  [/\b(amd)\b/, "amd.com"],
  [/\b(intel|intc)\b/, "intel.com"],
  [/\b(microsoft|msft)\b/, "microsoft.com"],
  [/\b(amazon|amzn)\b/, "amazon.com"],
  [/\b(air\s*liquide|ai)\b/, "airliquide.com"],
  [/\b(totalenergies|total|tte)\b/, "totalenergies.com"],
  [/\b(sanofi|san)\b/, "sanofi.com"],
  [/\b(xetra|gold|or\s+physique|4gld|gc=f|si=f|argent)\b/, "gold.org"],
  [/\b(hermes|rms)\b/, "hermes.com"],
  [/\b(asml)\b/, "asml.com"],
  [/\b(vanguard|vusa|vwce)\b/, "vanguard.com"],
  [/\b(spdr|ssga)\b/, "ssga.com"],
  [/\b(invesco|qqq)\b/, "invesco.com"],
  [/\b(safran|saf)\b/, "safran-group.com"],
  [/\b(danone|bn)\b/, "danone.com"],
  [/\b(renault|rno)\b/, "renaultgroup.com"],
  [/\b(axa|cs)\b/, "axa.com"],
];

const MEDIA_DOMAINS: Array<[RegExp, string]> = [
  [/\bbloomberg\b/, "bloomberg.com"],
  [/\bles\s*[eé]chos\b|\binvestir\b/, "lesechos.fr"],
  [/\bzonebourse\b/, "zonebourse.com"],
  [/\ble\s*figaro\b/, "lefigaro.fr"],
  [/\bboursorama\b|\bboursobank\b/, "boursorama.com"],
  [/\bbfm\b/, "bfmtv.com"],
  [/\breuters\b/, "reuters.com"],
  [/\byahoo\b/, "finance.yahoo.com"],
  [/\binvesting\b/, "investing.com"],
  [/\bcapital\b/, "capital.fr"],
  [/\bla\s*tribune\b/, "latribune.fr"],
  [/\ble\s*revenu\b/, "lerevenu.com"],
  [/\bfinancial\s*times\b/, "ft.com"],
  [/\bcnbc\b/, "cnbc.com"],
  [/\bmarketwatch\b/, "marketwatch.com"],
  [/\bbarron/, "barrons.com"],
  [/\bchallenges\b/, "challenges.fr"],
  [/\ble\s*monde\b/, "lemonde.fr"],
  [/\bagefi\b/, "agefi.fr"],
  [/\bseeking\s*alpha\b/, "seekingalpha.com"],
  [/\btradingview\b/, "tradingview.com"],
  [/\bforbes\b/, "forbes.com"],
  [/\bmoneyvox\b/, "moneyvox.fr"],
  [/\babc\s*bourse\b/, "abcbourse.com"],
  [/\bbourse\s*direct\b/, "boursedirect.fr"],
  [/\bfranceinfo\b/, "francetvinfo.fr"],
];

function normalizeMatch(value?: string | null): string {
  return (value || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9.=+/\s-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function extractHostnameFromUrl(rawUrl?: string | null): string | null {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl.trim());
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    if (!host || host === "news.google.com" || host === "google.com") return null;
    return host;
  } catch {
    return null;
  }
}

export function buildBrandLogoApiUrl(query: BrandLogoQuery): string {
  const params = new URLSearchParams();
  params.set("kind", query.kind);
  if (query.name) params.set("name", query.name);
  if (query.brandKey) params.set("brandKey", query.brandKey);
  if (query.ticker) params.set("ticker", query.ticker);
  if (query.symbol) params.set("symbol", query.symbol);
  if (query.url) params.set("url", query.url);
  return `/api/logos?${params.toString()}`;
}

/**
 * Adapte un SVG monochrome sombre pour qu'il reste parfaitement lisible sur le fond #121214 de Krona.
 */
export function adaptSvgForDarkSurface(svgText: string): string {
  if (!svgText || !svgText.toLowerCase().includes("<svg")) return svgText;
  let adapted = svgText
    .replace(/fill=(["'])(#000|#000000|black|rgb\(0,\s*0,\s*0\))\1/gi, 'fill=$1#f5f5f5$1')
    .replace(/stroke=(["'])(#000|#000000|black|rgb\(0,\s*0,\s*0\))\1/gi, 'stroke=$1#f5f5f5$1')
    .replace(/fill:\s*(#000|#000000|black|rgb\(0,\s*0,\s*0\))/gi, "fill:#f5f5f5")
    .replace(/stroke:\s*(#000|#000000|black|rgb\(0,\s*0,\s*0\))/gi, "stroke:#f5f5f5");

  const svgTagMatch = /<svg\b([^>]*)>/i.exec(adapted);
  if (svgTagMatch && !/\bfill\s*=/.test(svgTagMatch[1])) {
    adapted = adapted.replace(/<svg\b([^>]*)>/i, '<svg$1 fill="#f5f5f5">');
  }
  return adapted;
}

interface CachedLogoEntry {
  body: Uint8Array;
  contentType: string;
  expiresAt: number;
}

const LOGO_CACHE = new Map<string, CachedLogoEntry>();
const YAHOO_DOMAIN_CACHE = new Map<string, { domain: string | null; expiresAt: number }>();
const LOGO_TTL_MS = 24 * 60 * 60 * 1000;

async function fetchYahooWebsiteDomain(symbol: string): Promise<string | null> {
  const cleanSym = symbol.trim().toUpperCase();
  if (!cleanSym) return null;

  const cached = YAHOO_DOMAIN_CACHE.get(cleanSym);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.domain;
  }

  try {
    const res = await fetch(
      `https://query1.finance.yahoo.com/v10/finance/quoteSummary/${encodeURIComponent(cleanSym)}?modules=assetProfile`,
      {
        headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" },
        signal: AbortSignal.timeout(3500),
      }
    );
    if (!res.ok) {
      YAHOO_DOMAIN_CACHE.set(cleanSym, { domain: null, expiresAt: Date.now() + 3600_000 });
      return null;
    }
    const json = (await res.json()) as {
      quoteSummary?: { result?: Array<{ assetProfile?: { website?: string } }> };
    };
    const website = json.quoteSummary?.result?.[0]?.assetProfile?.website;
    const host = extractHostnameFromUrl(website);
    YAHOO_DOMAIN_CACHE.set(cleanSym, { domain: host, expiresAt: Date.now() + LOGO_TTL_MS });
    return host;
  } catch {
    return null;
  }
}

function normalizeSimpleIconSvg(svgText: string, hex: string): string | null {
  if (!svgText || !svgText.toLowerCase().includes("<svg")) return null;
  let updated = svgText;
  if (/<svg\b[^>]*\bfill=/i.test(updated)) {
    updated = updated.replace(/(<svg\b[^>]*\bfill=)(["'])[^"']*\2/i, `$1"${`#${hex}`}"`);
  } else {
    updated = updated.replace(/<svg\b([^>]*)>/i, `<svg$1 fill="#${hex}">`);
  }
  return updated;
}

async function fetchSimpleIcon(spec: SimpleIconSpec): Promise<CachedLogoEntry | null> {
  const candidates = [
    `https://cdn.simpleicons.org/${encodeURIComponent(spec.slug)}/${spec.hex}`,
    `https://cdn.jsdelivr.net/npm/simple-icons@latest/icons/${encodeURIComponent(spec.slug)}.svg`,
  ];

  for (const url of candidates) {
    try {
      const res = await fetch(url, {
        headers: { "User-Agent": "Mozilla/5.0" },
        signal: AbortSignal.timeout(3500),
      });
      if (!res.ok) continue;
      const rawText = await res.text();
      const text = url.includes("jsdelivr.net")
        ? normalizeSimpleIconSvg(rawText, spec.hex)
        : rawText;
      if (!text || !text.toLowerCase().includes("<svg")) continue;
      return {
        body: new TextEncoder().encode(text),
        contentType: "image/svg+xml; charset=utf-8",
        expiresAt: Date.now() + LOGO_TTL_MS,
      };
    } catch {
      // Try next CDN candidate
    }
  }
  return null;
}

async function fetchImageFromUrl(
  url: string,
  minBytes: number = 100
): Promise<CachedLogoEntry | null> {
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0" },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return null;
    const contentType = res.headers.get("content-type") || "image/png";
    if (!contentType.startsWith("image/")) return null;

    if (contentType.includes("svg")) {
      const svg = adaptSvgForDarkSurface(await res.text());
      if (!svg.toLowerCase().includes("<svg")) return null;
      return {
        body: new TextEncoder().encode(svg),
        contentType: "image/svg+xml; charset=utf-8",
        expiresAt: Date.now() + LOGO_TTL_MS,
      };
    }

    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.byteLength < minBytes) return null;
    return {
      body: buf,
      contentType,
      expiresAt: Date.now() + LOGO_TTL_MS,
    };
  } catch {
    return null;
  }
}

async function fetchDomainLogo(domain: string): Promise<CachedLogoEntry | null> {
  const cleanDomain = domain.trim().toLowerCase().replace(/^www\./, "");
  if (!cleanDomain || !cleanDomain.includes(".")) return null;

  const [googleHit, ddgHit] = await Promise.all([
    fetchImageFromUrl(
      `https://www.google.com/s2/favicons?domain=${encodeURIComponent(cleanDomain)}&sz=128`,
      200
    ),
    fetchImageFromUrl(
      `https://icons.duckduckgo.com/ip3/${encodeURIComponent(cleanDomain)}.ico`,
      150
    ),
  ]);

  if (googleHit && googleHit.body.byteLength >= 400) {
    return googleHit;
  }
  if (ddgHit && ddgHit.body.byteLength >= 400) {
    return ddgHit;
  }
  if (googleHit) return googleHit;
  if (ddgHit) return ddgHit;

  return fetchImageFromUrl(
    `https://unavatar.io/${encodeURIComponent(cleanDomain)}?fallback=false`,
    450
  );
}

export async function resolveAndFetchBrandLogo(
  query: BrandLogoQuery
): Promise<CachedLogoEntry | null> {
  const cacheKey = JSON.stringify({
    kind: query.kind,
    name: query.name || "",
    brandKey: query.brandKey || "",
    ticker: query.ticker || "",
    symbol: query.symbol || "",
    url: query.url || "",
  });

  const cached = LOGO_CACHE.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt) {
    return cached;
  }

  const combined = normalizeMatch(
    `${query.brandKey || ""} ${query.name || ""} ${query.ticker || ""} ${query.symbol || ""}`
  );

  let resolved: CachedLogoEntry | null = null;

  if (query.kind === "subscription") {
    for (const [rx, spec] of SUBSCRIPTION_SIMPLE_ICONS) {
      if (rx.test(combined)) {
        resolved = await fetchSimpleIcon(spec);
        if (resolved) break;
      }
    }
    if (!resolved) {
      for (const [rx, domain] of SUBSCRIPTION_DOMAINS) {
        if (rx.test(combined)) {
          resolved = await fetchDomainLogo(domain);
          if (resolved) break;
        }
      }
    }
    if (!resolved) {
      const candidate = normalizeMatch(query.name || query.brandKey || "");
      const slug = candidate.replace(/[^a-z0-9]/g, "");
      const firstWord = candidate.split(" ")[0]?.replace(/[^a-z0-9]/g, "") || "";
      if (slug.length >= 2) {
        resolved =
          (await fetchSimpleIcon({ slug, hex: "f5f5f5" })) ||
          (await fetchDomainLogo(`${slug}.com`)) ||
          (await fetchDomainLogo(`${slug}.fr`));
      }
      if (!resolved && firstWord.length >= 3 && firstWord !== slug) {
        resolved =
          (await fetchSimpleIcon({ slug: firstWord, hex: "f5f5f5" })) ||
          (await fetchDomainLogo(`${firstWord}.com`)) ||
          (await fetchDomainLogo(`${firstWord}.fr`));
      }
    }
  } else if (query.kind === "position") {
    for (const [rx, spec] of POSITION_SIMPLE_ICONS) {
      if (rx.test(combined)) {
        resolved = await fetchSimpleIcon(spec);
        if (resolved) break;
      }
    }
    if (!resolved) {
      for (const [rx, domain] of POSITION_DOMAINS) {
        if (rx.test(combined)) {
          resolved = await fetchDomainLogo(domain);
          if (resolved) break;
        }
      }
    }
    if (!resolved && query.symbol) {
      const yahooDomain = await fetchYahooWebsiteDomain(query.symbol);
      if (yahooDomain) {
        resolved = await fetchDomainLogo(yahooDomain);
      }
    }
    if (!resolved && query.name) {
      const firstWord = normalizeMatch(query.name).split(" ")[0]?.replace(/[^a-z0-9]/g, "") || "";
      if (firstWord.length >= 3) {
        resolved =
          (await fetchSimpleIcon({ slug: firstWord, hex: "f5f5f5" })) ||
          (await fetchDomainLogo(`${firstWord}.com`));
      }
    }
  } else {
    // media
    const urlDomain = extractHostnameFromUrl(query.url);
    if (urlDomain) {
      resolved = await fetchDomainLogo(urlDomain);
    }
    if (!resolved) {
      for (const [rx, domain] of MEDIA_DOMAINS) {
        if (rx.test(combined)) {
          resolved = await fetchDomainLogo(domain);
          if (resolved) break;
        }
      }
    }
    if (!resolved && query.name) {
      const rawDomainLike = query.name.trim().toLowerCase();
      if (/^[a-z0-9.-]+\.[a-z]{2,}$/.test(rawDomainLike)) {
        resolved = await fetchDomainLogo(rawDomainLike);
      } else {
        const slug = combined.replace(/[^a-z0-9]/g, "");
        if (slug.length >= 3) {
          resolved =
            (await fetchDomainLogo(`${slug}.fr`)) ||
            (await fetchDomainLogo(`${slug}.com`));
        }
      }
    }
  }

  if (resolved) {
    LOGO_CACHE.set(cacheKey, resolved);
  }
  return resolved;
}
