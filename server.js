import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const port = Number(globalThis.process?.env?.PORT || 4321);
const cacheMs = 5 * 60 * 1000;
const quoteCache = new Map();
const publicDir = fileURLToPath(new URL("./public", import.meta.url));
const searchAliases = [
  { keywords: ["cadence", "cadence design", "cadence design systems"], stocks: [{ symbol: "CDNS", name: "铿腾电子" }] },
  { keywords: ["synopsys"], stocks: [{ symbol: "SNPS", name: "新思科技" }] },
  { keywords: ["novo nordisk"], stocks: [{ symbol: "NVO", name: "诺和诺德" }] },
  { keywords: ["asml"], stocks: [{ symbol: "ASML", name: "阿斯麦" }] },
  { keywords: ["台积电", "taiwan semiconductor"], stocks: [{ symbol: "TSM", name: "台积电" }] }
];

function nowIso() {
  return new Date().toISOString();
}

function normalizeSymbol(symbol) {
  const normalized = String(symbol || "").trim().toUpperCase();
  const hkMatch = normalized.match(/^0(\d{4})\.HK$/);
  return hkMatch ? `${hkMatch[1]}.HK` : normalized;
}

function getSecurityIds(symbol) {
  const normalized = normalizeSymbol(symbol);

  if (/^\d{6}$/.test(normalized) && normalized.startsWith("6")) return [`1.${normalized}`];
  if (/^\d{6}$/.test(normalized)) return [`0.${normalized}`];
  if (/^\d{5}$/.test(normalized)) return [`116.${normalized}`];
  if (/^\d{6}\.SS$/.test(normalized)) return [`1.${normalized.slice(0, 6)}`];
  if (/^\d{6}\.SZ$/.test(normalized)) return [`0.${normalized.slice(0, 6)}`];
  if (/^\d{5}\.HK$/.test(normalized)) return [`116.${normalized.slice(0, 5)}`];
  if (/^\d{4}\.HK$/.test(normalized)) return [`116.0${normalized.slice(0, 4)}`];
  if (/^[A-Z][A-Z0-9.-]*$/.test(normalized)) {
    return [`105.${normalized}`, `106.${normalized}`, `107.${normalized}`];
  }

  return [];
}

function inferMarket(symbol) {
  if (symbol.endsWith(".HK")) return "港股";
  if (symbol.endsWith(".SS") || symbol.endsWith(".SZ")) return "A股";
  return "美股";
}

function inferCurrency(symbol) {
  if (symbol.endsWith(".HK")) return "HKD";
  if (symbol.endsWith(".SS") || symbol.endsWith(".SZ")) return "CNY";
  return "USD";
}

function priceFromEastmoney(raw, precision) {
  if (!Number.isFinite(raw) || raw < 0) return null;
  const digits = Number.isFinite(precision) ? precision : 2;
  return raw / 10 ** digits;
}

async function cached(key, loader) {
  const hit = quoteCache.get(key);
  if (hit && Date.now() - hit.createdAt < cacheMs) {
    return hit.value;
  }
  const value = await loader();
  quoteCache.set(key, { value, createdAt: Date.now() });
  return value;
}

async function fetchEastmoneyQuote(secid) {
  const params = new URLSearchParams({
    secid,
    fields: "f43,f57,f58,f59,f107,f116,f169,f170"
  });
  const url = `https://push2.eastmoney.com/api/qt/stock/get?${params}`;
  const response = await fetch(url, {
    headers: {
      Referer: "https://quote.eastmoney.com/",
      "User-Agent": "Mozilla/5.0 stock-market-cap-demo"
    }
  });

  if (!response.ok) {
    throw new Error(`行情接口返回 ${response.status}`);
  }

  const payload = await response.json();
  if (!payload?.data) {
    throw new Error("未找到该股票代码");
  }
  return payload.data;
}

async function fetchEastmoneyKline(secid) {
  const params = new URLSearchParams({
    secid,
    klt: "101",
    fqt: "1",
    beg: "0",
    end: "20500101",
    lmt: "35",
    fields1: "f1,f2,f3,f4,f5,f6",
    fields2: "f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61"
  });
  const url = `https://push2his.eastmoney.com/api/qt/stock/kline/get?${params}`;
  const response = await fetch(url, {
    headers: {
      Referer: "https://quote.eastmoney.com/",
      "User-Agent": "Mozilla/5.0 stock-market-cap-demo"
    }
  });

  if (!response.ok) {
    throw new Error(`历史行情接口返回 ${response.status}`);
  }

  const payload = await response.json();
  const klines = payload?.data?.klines || [];
  return klines
    .slice(-30)
    .map((line) => {
      const [date, , close] = String(line).split(",");
      const value = Number(close);
      return Number.isFinite(value) ? { date, close: value } : null;
    })
    .filter(Boolean);
}

async function fetchUsdRates() {
  return cached("fx:CNY", async () => {
    const response = await fetch("https://api.frankfurter.app/latest?from=USD&to=CNY,HKD", {
      headers: {
        "User-Agent": "Mozilla/5.0 stock-market-cap-demo"
      }
    });

    if (!response.ok) {
      throw new Error(`汇率接口返回 ${response.status}`);
    }

    const payload = await response.json();
    const cny = payload?.rates?.CNY;
    const hkd = payload?.rates?.HKD;
    if (!Number.isFinite(cny) || !Number.isFinite(hkd)) {
      throw new Error("汇率数据不完整");
    }

    return {
      USD: cny,
      CNY: 1,
      HKD: cny / hkd
    };
  });
}

function symbolFromSearchResult(item) {
  const code = String(item.Code || item.UnifiedCode || "").toUpperCase();
  const mktNum = String(item.MktNum || item.MarketType || "");
  const classify = String(item.Classify || "");

  if (!code) return null;
  if (mktNum === "1" || item.SecurityTypeName === "沪A") return `${code}.SS`;
  if (mktNum === "0" || item.SecurityTypeName === "深A") return `${code}.SZ`;
  if (mktNum === "116" || classify === "HK") return normalizeSymbol(`${code.padStart(5, "0")}.HK`);
  if (mktNum === "105" || classify === "UsStock") return code;
  return null;
}

function isSupportedSearchResult(item) {
  const classify = String(item.Classify || "");
  const securityTypeName = String(item.SecurityTypeName || "");
  const securityType = String(item.SecurityType || "");
  return (
    classify === "AStock" ||
    classify === "23" ||
    classify === "HK" ||
    classify === "UsStock" ||
    securityType === "1" ||
    securityTypeName.includes("A") ||
    securityTypeName.includes("科创板") ||
    securityTypeName.includes("港股") ||
    securityTypeName.includes("美股")
  );
}

function isPlainStockResult(item) {
  const name = String(item.Name || "");
  const securityTypeName = String(item.SecurityTypeName || "");
  const classify = String(item.Classify || "");
  const blockedName = /(购|沽|牛|熊|涡轮|权证|期权|ETF|基金|概念|指数|板块)/i;

  if (classify === "BK") return false;
  if (securityTypeName.includes("板块") || securityTypeName.includes("基金")) return false;
  return !blockedName.test(name);
}

async function searchSymbols(query) {
  const input = String(query || "").trim();
  if (!input) return [];

  return cached(`search:${input.toLowerCase()}`, async () => {
    const params = new URLSearchParams({
      input,
      type: "14",
      count: "50",
      token: "44c9d251add88e27b65ed86506f6e5da"
    });
    const url = `https://searchapi.eastmoney.com/api/suggest/get?${params}`;
    const response = await fetch(url, {
      headers: {
        Referer: "https://quote.eastmoney.com/",
        "User-Agent": "Mozilla/5.0 stock-market-cap-demo"
      }
    });

    if (!response.ok) {
      throw new Error(`搜索接口返回 ${response.status}`);
    }

    const payload = await response.json();
    const data = payload?.QuotationCodeTable?.Data || [];
    const seen = new Set();
    const results = data
      .filter(isSupportedSearchResult)
      .filter(isPlainStockResult)
      .map((item) => {
        const symbol = symbolFromSearchResult(item);
        if (!symbol || seen.has(symbol)) return null;
        seen.add(symbol);
        return {
          symbol,
          name: item.Name || symbol,
          market: inferMarket(symbol)
        };
      })
      .filter(Boolean)
      .slice(0, 8);
    const aliasResults = aliasSearchResults(input);
    return mergeSearchResults([...aliasResults, ...results]).slice(0, 12);
  });
}

function aliasSearchResults(input) {
  const normalized = input.toLowerCase();
  return searchAliases
    .filter((entry) => entry.keywords.some((keyword) => keyword.includes(normalized) || normalized.includes(keyword)))
    .flatMap((entry) => entry.stocks.map((stock) => ({ ...stock, market: inferMarket(stock.symbol) })));
}

function mergeSearchResults(results) {
  const seen = new Set();
  return results.filter((item) => {
    if (!item?.symbol || seen.has(item.symbol)) return false;
    seen.add(item.symbol);
    return true;
  });
}

async function getQuote(symbol) {
  const normalized = normalizeSymbol(symbol);
  const secids = getSecurityIds(normalized);

  if (!normalized) {
    return { symbol, error: "代码为空" };
  }

  if (secids.length === 0) {
    return {
      symbol: normalized,
      updatedAt: nowIso(),
      error: "代码格式不支持"
    };
  }

  try {
    const { secid, quote } = await fetchFirstQuote(secids);
    const [sparkline, cnyRates] = await Promise.all([
      cached(`kline:${secid}`, () => fetchEastmoneyKline(secid)),
      fetchUsdRates()
    ]);
    const currency = inferCurrency(normalized);
    const marketCap = quote.f116;
    const marketCapCny = Number.isFinite(marketCap) ? marketCap * cnyRates[currency] : null;

    return {
      symbol: normalized,
      name: quote.f58 || normalized,
      market: inferMarket(normalized),
      currency,
      price: priceFromEastmoney(quote.f43, quote.f59),
      changeAmount: priceFromEastmoney(quote.f169, quote.f59),
      changePercent: Number.isFinite(quote.f170) ? quote.f170 / 100 : null,
      marketCap,
      marketCapCny,
      sparkline,
      updatedAt: nowIso(),
      error: Number.isFinite(marketCap) ? null : "该代码未返回总市值"
    };
  } catch (error) {
    return {
      symbol: normalized,
      updatedAt: nowIso(),
      error: error?.message || "获取失败"
    };
  }
}

async function fetchFirstQuote(secids) {
  let lastError;
  for (const secid of secids) {
    try {
      const quote = await cached(`quote:${secid}`, () => fetchEastmoneyQuote(secid));
      return { secid, quote };
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError || new Error("未找到该股票代码");
}

async function readJsonBody(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  if (chunks.length === 0) return {};

  const raw = Buffer.concat(chunks).toString("utf8");
  if (raw.length > 32 * 1024) {
    throw new Error("请求内容过大");
  }
  return JSON.parse(raw);
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body)
  });
  res.end(body);
}

function contentTypeFor(filePath) {
  const types = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8"
  };
  return types[extname(filePath)] || "application/octet-stream";
}

async function serveStatic(req, res) {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const requestedPath = url.pathname === "/" ? "/index.html" : url.pathname;
  const relativePath = normalize(decodeURIComponent(requestedPath)).replace(/^(\.\.[/\\])+/, "");
  const filePath = join(publicDir, relativePath);

  if (!filePath.startsWith(publicDir)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }

  try {
    const body = await readFile(filePath);
    res.writeHead(200, { "Content-Type": contentTypeFor(filePath) });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end("Not found");
  }
}

async function handleQuotes(req, res) {
  const body = await readJsonBody(req);
  const symbols = Array.isArray(body?.symbols) ? body.symbols : [];
  const uniqueSymbols = [...new Set(symbols.map(normalizeSymbol).filter(Boolean))];

  if (uniqueSymbols.length === 0) {
    sendJson(res, 200, { quotes: [] });
    return;
  }

  if (uniqueSymbols.length > 80) {
    sendJson(res, 400, { error: "一次最多刷新 80 只股票" });
    return;
  }

  const quotes = await Promise.all(uniqueSymbols.map(getQuote));
  quotes.sort((a, b) => (b.marketCapCny ?? -1) - (a.marketCapCny ?? -1));
  sendJson(res, 200, { quotes });
}

async function handleSearch(req, res) {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const q = url.searchParams.get("q") || "";
  const results = await searchSymbols(q);
  sendJson(res, 200, { results });
}

const server = createServer(async (req, res) => {
  try {
    if (req.method === "POST" && req.url === "/api/quotes") {
      await handleQuotes(req, res);
      return;
    }

    if (req.method === "GET" && req.url.startsWith("/api/search")) {
      await handleSearch(req, res);
      return;
    }

    if (req.method === "GET") {
      await serveStatic(req, res);
      return;
    }

    sendJson(res, 405, { error: "Method not allowed" });
  } catch (error) {
    sendJson(res, 500, { error: error?.message || "服务端错误" });
  }
});

server.listen(port, () => {
  console.log(`Stock market cap demo running at http://127.0.0.1:${port}`);
});
