import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const port = Number(globalThis.process?.env?.PORT || 4321);
const publicDir = fileURLToPath(new URL("./public", import.meta.url));
const companiesFile = fileURLToPath(new URL("./data/companies.json", import.meta.url));
const stocksFile = fileURLToPath(new URL("./data/stocks.json", import.meta.url));
const fallbackCnyRates = {
  CNY: 1,
  USD: 7.1,
  HKD: 0.91
};

function normalizeSymbol(symbol) {
  const normalized = String(symbol || "").trim().toUpperCase();
  const hkMatch = normalized.match(/^0(\d{4})\.HK$/);
  return hkMatch ? `${hkMatch[1]}.HK` : normalized;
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

function inferCountry(symbol, market) {
  if (symbol.endsWith(".HK") || symbol.endsWith(".SS") || symbol.endsWith(".SZ")) return "中国";
  if (market === "港股" || market === "A股") return "中国";
  return "美国";
}

function numberOrNull(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function normalizeCurrency(value) {
  return String(value || "").trim().toUpperCase();
}

function normalizeCnyRates(payload) {
  const source = payload?.exchangeRates || payload?.rates || {};
  return {
    CNY: 1,
    USD: numberOrNull(source.USD ?? source.USD_CNY ?? source.USDCNY ?? source.CNY_PER_USD) ?? fallbackCnyRates.USD,
    HKD: numberOrNull(source.HKD ?? source.HKD_CNY ?? source.HKDCNY ?? source.CNY_PER_HKD) ?? fallbackCnyRates.HKD
  };
}

function cnyRateFor(currency, cnyRates, raw) {
  const normalized = normalizeCurrency(currency);
  const rowRate = numberOrNull(raw?.cnyRate ?? raw?.currencyToCnyRate ?? raw?.exchangeRateToCny);
  if (Number.isFinite(rowRate)) return rowRate;
  const rawMarketCap = numberOrNull(raw?.marketCap);
  const rawMarketCapCny = numberOrNull(raw?.marketCapCny);
  if (Number.isFinite(rawMarketCap) && rawMarketCap > 0 && Number.isFinite(rawMarketCapCny)) {
    return rawMarketCapCny / rawMarketCap;
  }
  return cnyRates[normalized] ?? fallbackCnyRates[normalized] ?? null;
}

function computedMarketCaps(raw, currency, cnyRates) {
  const marketCap = numberOrNull(raw?.marketCap);
  const cnyRate = cnyRateFor(currency, cnyRates, raw);
  const usdRate = cnyRates.USD || fallbackCnyRates.USD;
  const marketCapCny = Number.isFinite(marketCap) && Number.isFinite(cnyRate) ? marketCap * cnyRate : null;
  const marketCapUsd = Number.isFinite(marketCapCny) && Number.isFinite(usdRate) && usdRate > 0 ? marketCapCny / usdRate : null;

  return {
    marketCap,
    marketCapCny,
    marketCapUsd,
    cnyRate,
    usdCnyRate: usdRate
  };
}

function normalizeSparkline(value) {
  if (!Array.isArray(value)) return [];

  return value
    .map((point, index) => {
      if (typeof point === "number") {
        return Number.isFinite(point) ? { date: "", close: point } : null;
      }

      const close = numberOrNull(point?.close ?? point?.price ?? point?.value);
      if (!Number.isFinite(close)) return null;
      return {
        date: String(point?.date || point?.day || index + 1),
        close
      };
    })
    .filter(Boolean)
    .slice(-30);
}

function normalizeCompany(raw) {
  const symbol = normalizeSymbol(raw?.symbol);
  const market = raw?.market || inferMarket(symbol);
  const country = raw?.country || raw?.region || inferCountry(symbol, market);
  const nameZh = raw?.nameZh || raw?.nameCn || raw?.name || symbol;
  const nameEn = raw?.nameEn || raw?.englishName || "";

  return {
    symbol,
    name: country === "中国" ? nameZh : nameEn || raw?.name || symbol,
    nameZh,
    nameEn,
    market,
    country,
    currency: normalizeCurrency(raw?.currency || inferCurrency(symbol)),
    aliases: Array.isArray(raw?.aliases) ? raw.aliases.map(String) : []
  };
}

function normalizeStock(raw, cnyRates) {
  const symbol = normalizeSymbol(raw?.symbol);
  const market = raw?.market || inferMarket(symbol);
  const country = raw?.country || raw?.region || inferCountry(symbol, market);
  const nameZh = raw?.nameZh || raw?.nameCn || raw?.name || symbol;
  const nameEn = raw?.nameEn || raw?.englishName || "";
  const currency = normalizeCurrency(raw?.currency || inferCurrency(symbol));
  const status = raw?.status || (raw?.error ? "error" : "ok");
  const message = raw?.message || raw?.error || "";
  const marketCaps = computedMarketCaps(raw, currency, cnyRates);

  return {
    symbol,
    name: country === "中国" ? nameZh : nameEn || raw?.name || symbol,
    nameZh,
    nameEn,
    market,
    country,
    currency,
    price: numberOrNull(raw?.price),
    changeAmount: numberOrNull(raw?.changeAmount ?? raw?.change),
    changePercent: numberOrNull(raw?.changePercent),
    peRatio: numberOrNull(raw?.peRatio ?? raw?.pe ?? raw?.ttmPe ?? raw?.peTtm),
    marketCap: marketCaps.marketCap,
    marketCapCny: marketCaps.marketCapCny,
    marketCapUsd: marketCaps.marketCapUsd,
    cnyRate: marketCaps.cnyRate,
    usdCnyRate: marketCaps.usdCnyRate,
    sparkline: normalizeSparkline(raw?.sparkline || raw?.trend30d),
    updatedAt: raw?.updatedAt || "",
    status,
    source: raw?.source || "",
    aliases: Array.isArray(raw?.aliases) ? raw.aliases.map(String) : [],
    error: status === "error" ? message || "本地数据不可用" : null,
    message
  };
}

async function loadStocks() {
  const [stocksPayload, companiesPayload] = await Promise.all([readDataFile(stocksFile, null), readDataFile(companiesFile, null)]);
  const stockRows = rowsFromPayload(stocksPayload, "stocks");
  const companyRows = rowsFromPayload(companiesPayload, "companies");
  const cnyRates = normalizeCnyRates(stocksPayload);

  if (!Array.isArray(stockRows)) {
    throw new Error("data/stocks.json 必须是数组，或包含 stocks 数组");
  }

  const companies = new Map();
  const sourceCompanies = Array.isArray(companyRows) && companyRows.length > 0 ? companyRows : stockRows;
  sourceCompanies.map(normalizeCompany).forEach((company) => {
    if (company.symbol && !companies.has(company.symbol)) {
      companies.set(company.symbol, company);
    }
  });

  const stockBySymbol = new Map();
  stockRows.forEach((stock) => {
    const symbol = normalizeSymbol(stock?.symbol);
    if (symbol) stockBySymbol.set(symbol, stock);
  });

  const symbols = new Set([...companies.keys(), ...stockBySymbol.keys()]);
  const seen = new Set();
  return [...symbols]
    .map((symbol) => normalizeStock({ ...(companies.get(symbol) || {}), ...(stockBySymbol.get(symbol) || {}), symbol }, cnyRates))
    .filter((stock) => {
      if (!stock.symbol || seen.has(stock.symbol)) return false;
      seen.add(stock.symbol);
      return true;
    });
}

async function readDataFile(filePath, fallback) {
  try {
    return JSON.parse(await readFile(filePath, "utf8"));
  } catch (error) {
    if (error?.code === "ENOENT") {
      return fallback;
    }
    throw error;
  }
}

function rowsFromPayload(payload, key) {
  if (!payload) return [];
  if (Array.isArray(payload)) return payload;
  return payload?.[key] || [];
}

function searchableText(stock) {
  return [
    stock.symbol,
    stock.name,
    stock.nameZh,
    stock.nameEn,
    stock.market,
    stock.country,
    ...stock.aliases
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

function searchStocks(stocks, query) {
  const input = String(query || "").trim().toLowerCase();
  if (!input) return [];

  return stocks
    .filter((stock) => searchableText(stock).includes(input))
    .map((stock) => ({
      symbol: stock.symbol,
      name: stock.nameZh || stock.nameEn || stock.name || stock.symbol,
      market: stock.market,
      country: stock.country
    }))
    .slice(0, 12);
}

function missingQuote(symbol) {
  return {
    symbol,
    market: inferMarket(symbol),
    country: inferCountry(symbol, inferMarket(symbol)),
    currency: inferCurrency(symbol),
    updatedAt: "",
    status: "error",
    error: "本地公司池中没有该股票，请先更新 data/companies.json"
  };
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
    ".js": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8"
  };
  return types[extname(filePath)] || "application/octet-stream";
}

async function serveStatic(req, res) {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const requestedPath = url.pathname === "/" ? "/index.html" : url.pathname;
  const relativePath = normalize(decodeURIComponent(requestedPath))
    .replace(/^([/\\])+/, "")
    .replace(/^(\.\.[/\\])+/, "");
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

async function handleStocks(_req, res) {
  const stocks = await loadStocks();
  stocks.sort((a, b) => (b.marketCapCny ?? -1) - (a.marketCapCny ?? -1));
  sendJson(res, 200, { stocks });
}

async function handleQuotes(req, res) {
  const body = await readJsonBody(req);
  const symbols = Array.isArray(body?.symbols) ? body.symbols : [];
  const uniqueSymbols = [...new Set(symbols.map(normalizeSymbol).filter(Boolean))];

  if (uniqueSymbols.length === 0) {
    sendJson(res, 200, { quotes: [] });
    return;
  }

  if (uniqueSymbols.length > 200) {
    sendJson(res, 400, { error: "一次最多读取 200 只股票" });
    return;
  }

  const stocks = await loadStocks();
  const bySymbol = new Map(stocks.map((stock) => [stock.symbol, stock]));
  const quotes = uniqueSymbols.map((symbol) => bySymbol.get(symbol) || missingQuote(symbol));
  quotes.sort((a, b) => (b.marketCapCny ?? -1) - (a.marketCapCny ?? -1));
  sendJson(res, 200, { quotes });
}

async function handleSearch(req, res) {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const q = url.searchParams.get("q") || "";
  const stocks = await loadStocks();
  sendJson(res, 200, { results: searchStocks(stocks, q) });
}

const server = createServer(async (req, res) => {
  try {
    if (req.method === "GET" && req.url === "/api/stocks") {
      await handleStocks(req, res);
      return;
    }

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
  console.log(`市值雷达运行于 http://127.0.0.1:${port}`);
});
