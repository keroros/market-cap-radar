const defaultSymbols = ["AAPL", "MSFT", "0700.HK", "9988.HK", "600519.SS", "000858.SZ"];
const storageKey = "stock-market-cap-demo-symbols";
const countryByUsSymbol = {
  // 中国公司（含美股 ADR/ADS）
  BABA: "中国",
  BIDU: "中国",
  BILI: "中国",
  BEKE: "中国",
  EDU: "中国",
  FUTU: "中国",
  JD: "中国",
  LI: "中国",
  NIO: "中国",
  NTES: "中国",
  PDD: "中国",
  TME: "中国",
  VIPS: "中国",
  XPEV: "中国",
  YMM: "中国",
  ZTO: "中国",
  // 台湾公司
  ASX: "台湾",
  TSM: "台湾",
  UMC: "台湾",
  // 英国公司
  ARM: "英国",
  AZN: "英国",
  BCS: "英国",
  BP: "英国",
  BTI: "英国",
  DEO: "英国",
  GSK: "英国",
  HSBC: "英国",
  LYG: "英国",
  NGG: "英国",
  RELX: "英国",
  SHEL: "英国",
  UL: "英国",
  VOD: "英国",
  // 常见其他海外公司，便于后续扩展
  ASML: "荷兰",
  NVO: "丹麦",
  SAP: "德国",
  TM: "日本",
  SONY: "日本"
};
const countryOrder = ["中国", "美国", "英国", "台湾"];
const marketOrder = ["A股", "港股", "美股"];
const englishNameBySymbol = {
  AAPL: "Apple",
  ABBV: "AbbVie",
  ABNB: "Airbnb",
  ADBE: "Adobe",
  AMD: "AMD",
  AMGN: "Amgen",
  AMZN: "Amazon",
  ARM: "ARM",
  ASML: "ASML",
  ASX: "ASE",
  AVGO: "Broadcom",
  AZN: "AstraZeneca",
  BCS: "Barclays",
  BP: "BP",
  BRK: "Berkshire Hathaway",
  "BRK.A": "Berkshire Hathaway",
  "BRK.B": "Berkshire Hathaway",
  BTI: "British American Tobacco",
  CDNS: "Cadence",
  COST: "Costco",
  CRM: "Salesforce",
  CSCO: "Cisco",
  DEO: "Diageo",
  GOOGL: "Google",
  GOOG: "Google",
  GSK: "GSK",
  HSBC: "HSBC",
  INTC: "Intel",
  JNJ: "Johnson & Johnson",
  JPM: "JPMorgan Chase",
  KO: "Coca-Cola",
  LLY: "Eli Lilly",
  LYG: "Lloyds",
  MA: "Mastercard",
  META: "Meta",
  MRK: "Merck",
  MSFT: "Microsoft",
  NFLX: "Netflix",
  NGG: "National Grid",
  NVO: "Novo Nordisk",
  NVDA: "NVIDIA",
  ORCL: "Oracle",
  PEP: "PepsiCo",
  PFE: "Pfizer",
  PG: "P&G",
  QCOM: "Qualcomm",
  RELX: "RELX",
  SAP: "SAP",
  SHEL: "Shell",
  SNPS: "Synopsys",
  SONY: "Sony",
  TM: "Toyota",
  TSLA: "Tesla",
  TSM: "TSMC",
  UL: "Unilever",
  UMC: "UMC",
  UNH: "UnitedHealth",
  V: "Visa",
  VOD: "Vodafone",
  WMT: "Walmart",
  XOM: "Exxon Mobil"
};

const rowsEl = document.querySelector("#quoteRows");
const formEl = document.querySelector("#addForm");
const inputEl = document.querySelector("#symbolInput");
const suggestionsEl = document.querySelector("#searchSuggestions");
const statusEl = document.querySelector("#statusText");
const refreshButton = document.querySelector("#refreshButton");
const resetButton = document.querySelector("#resetButton");
const sortSelect = document.querySelector("#sortSelect");

let symbols = loadSymbols();
let quotes = symbols.map((symbol) => ({ symbol }));
let searchResults = [];
let searchTimer;
let activeSearchQuery = "";
let refreshInFlight = false;
let sortMode = "marketCap";
let highlightedSymbol = "";
let highlightTimer;

render();

formEl.addEventListener("submit", (event) => {
  event.preventDefault();
  addFromSearchInput();
});

inputEl.addEventListener("input", () => {
  clearTimeout(searchTimer);
  const query = inputEl.value.trim();
  if (query.length < 2) {
    searchResults = [];
    hideSuggestions();
    return;
  }

  showSuggestions(`<div class="suggestion-note">搜索中...</div>`);
  searchTimer = setTimeout(() => updateSuggestions(query), 220);
});

suggestionsEl.addEventListener("click", (event) => {
  const button = event.target.closest("[data-symbol]");
  if (!button) return;

  const symbol = button.dataset.symbol;
  const item = searchResults.find((result) => result.symbol === symbol) || { symbol };
  addSymbol(item);
});

document.addEventListener("click", (event) => {
  if (formEl.contains(event.target)) return;
  hideSuggestions();
});

async function addFromSearchInput() {
  const query = inputEl.value.trim();
  if (!query) return;

  const resolved = searchResults[0] || (await resolveSymbol(query));
  if (!resolved) {
    showSuggestions(`<div class="suggestion-note error">没有匹配结果，请检查输入。</div>`);
    return;
  }

  await addSymbol(resolved);
}

async function addSymbol(item) {
  const symbol = String(item?.symbol || "").trim().toUpperCase();

  if (!symbol || symbols.includes(symbol)) {
    inputEl.value = "";
    hideSuggestions();
    return;
  }
  highlightedSymbol = symbol;
  symbols = [...symbols, symbol];
  quotes = [...quotes, { symbol }];
  saveSymbols();
  inputEl.value = "";
  searchResults = [];
  hideSuggestions();
  render();
  await refreshQuotes();
}

refreshButton.addEventListener("click", refreshQuotes);

resetButton.addEventListener("click", () => {
  const confirmed = window.confirm("恢复默认列表会替换当前自选股列表，是否继续？");
  if (!confirmed) return;

  symbols = [...defaultSymbols];
  quotes = symbols.map((symbol) => ({ symbol }));
  saveSymbols();
  render();
});

sortSelect.addEventListener("change", () => {
  sortMode = sortSelect.value;
  render();
});

rowsEl.addEventListener("click", (event) => {
  const button = event.target.closest("[data-remove]");
  if (!button) return;

  const symbol = button.dataset.remove;
  symbols = symbols.filter((item) => item !== symbol);
  quotes = quotes.filter((quote) => quote.symbol !== symbol);
  saveSymbols();
  render();
});

function loadSymbols() {
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey) || "null");
    if (Array.isArray(stored) && stored.length > 0) {
      return stored.map((item) => String(item).trim().toUpperCase()).filter(Boolean);
    }
  } catch {
    localStorage.removeItem(storageKey);
  }
  return [...defaultSymbols];
}

function saveSymbols() {
  localStorage.setItem(storageKey, JSON.stringify(symbols));
}

async function refreshQuotes() {
  if (refreshInFlight) return;

  if (symbols.length === 0) {
    statusEl.textContent = "请先添加股票代码";
    return;
  }

  refreshInFlight = true;
  setLoading(true);
  statusEl.textContent = `正在刷新 ${symbols.length} 只股票...`;

  try {
    const response = await fetch("/api/quotes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ symbols })
    });

    if (!response.ok) {
      const payload = await response.json().catch(() => ({}));
      throw new Error(payload.error || `请求失败：${response.status}`);
    }

    const payload = await response.json();
    quotes = payload.quotes || [];
    symbols = quotes.map((quote) => quote.symbol);
    saveSymbols();
    render();
    scheduleHighlightClear();
    statusEl.textContent = `已刷新，${sortLabel()}排序`;
  } catch (error) {
    statusEl.textContent = error?.message || "刷新失败";
  } finally {
    refreshInFlight = false;
    setLoading(false);
  }
}

function setLoading(loading) {
  refreshButton.disabled = loading;
  refreshButton.textContent = loading ? "刷新中..." : "刷新数据";
}

function scheduleHighlightClear() {
  if (!highlightedSymbol) return;
  clearTimeout(highlightTimer);
  const symbol = highlightedSymbol;
  highlightTimer = setTimeout(() => {
    if (highlightedSymbol !== symbol) return;
    highlightedSymbol = "";
    render();
  }, 4200);
}

function render() {
  if (quotes.length === 0) {
    rowsEl.innerHTML = `<tr><td colspan="11" class="muted empty">还没有股票，请先添加代码。</td></tr>`;
    return;
  }

  const sorted = sortQuotes(quotes);
  rowsEl.innerHTML = renderRows(sorted);
}

function renderRows(sorted) {
  let rank = 0;
  let currentGroup = "";

  return sorted
    .map((quote) => {
      const group = groupName(quote);
      const groupRow =
        group && group !== currentGroup
          ? ((currentGroup = group), `<tr class="group-row"><td colspan="11">${escapeHtml(group)}</td></tr>`)
          : "";
      rank += 1;
      return `${groupRow}${renderRow(quote, rank)}`;
    })
    .join("");
}

function groupName(quote) {
  if (sortMode === "country") return inferCountry(quote);
  if (sortMode === "market") return inferMarketSortName(quote);
  return "";
}

function sortQuotes(items) {
  const sorted = [...items];
  const byMarketCap = (a, b) => (b.marketCapCny ?? -1) - (a.marketCapCny ?? -1);

  if (sortMode === "country") {
    return sorted.sort(
      (a, b) =>
        countryRank(a) - countryRank(b) ||
        inferCountry(a).localeCompare(inferCountry(b), "zh-CN") ||
        marketRank(a) - marketRank(b) ||
        byMarketCap(a, b)
    );
  }

  if (sortMode === "market") {
    return sorted.sort((a, b) => marketRank(a) - marketRank(b) || byMarketCap(a, b));
  }

  return sorted.sort(byMarketCap);
}

function renderRow(quote, rank) {
  const status = quote.error
    ? `<span class="error">${escapeHtml(quote.error)}</span>`
    : quote.marketCapCny
      ? `<span class="ok">正常</span>`
      : `<span class="muted">待刷新</span>`;
  const trendClass = Number(quote.changePercent) > 0 ? "up" : Number(quote.changePercent) < 0 ? "down" : "flat";
  const rowClass = quote.symbol === highlightedSymbol ? "newly-added" : "";

  return `
    <tr class="${rowClass}">
      <td class="rank">${rank}</td>
      <td class="symbol">${escapeHtml(quote.symbol)}</td>
      <td>${escapeHtml(displayCompanyName(quote))}</td>
      <td class="num highlight">${formatMoney(quote.marketCapCny)}</td>
      <td>${renderCountry(quote)}</td>
      <td>${escapeHtml(quote.market || inferMarketSortName(quote))}</td>
      <td class="num trend ${trendClass}">${formatChange(quote.changeAmount, quote.changePercent)}</td>
      <td class="spark-cell">${renderSparkline(quote.sparkline, trendClass)}</td>
      <td>${formatDate(quote.updatedAt)}</td>
      <td>${status}</td>
      <td><button class="remove" type="button" data-remove="${escapeHtml(quote.symbol)}">删除</button></td>
    </tr>
  `;
}

function displayCompanyName(quote) {
  if (inferCountry(quote) === "中国") return quote.name || quote.symbol || "-";
  const symbol = String(quote.symbol || "").toUpperCase();
  const baseSymbol = symbol.replace(/\.(HK|SS|SZ)$/i, "");
  return englishNameBySymbol[symbol] || englishNameBySymbol[baseSymbol] || baseSymbol || quote.name || "-";
}

function renderCountry(quote) {
  const country = inferCountry(quote);
  return `<span class="country"><span class="flag">${countryFlag(country)}</span><span>${escapeHtml(country)}</span></span>`;
}

function countryFlag(country) {
  const flags = {
    中国: "🇨🇳",
    美国: "🇺🇸",
    英国: "🇬🇧",
    台湾: "🇹🇼",
    荷兰: "🇳🇱",
    丹麦: "🇩🇰",
    德国: "🇩🇪",
    日本: "🇯🇵"
  };
  return flags[country] || "🏳";
}

function inferCountry(quote) {
  const symbol = String(quote.symbol || "");
  const baseSymbol = symbol.replace(/\.(HK|SS|SZ)$/i, "");
  if (symbol.endsWith(".HK")) return "中国";
  if (symbol.endsWith(".SS") || symbol.endsWith(".SZ")) return "中国";
  if (quote.market === "港股") return "中国";
  if (quote.market === "A股") return "中国";
  if (countryByUsSymbol[baseSymbol]) return countryByUsSymbol[baseSymbol];
  return "美国";
}

function inferMarketSortName(quote) {
  const symbol = String(quote.symbol || "");
  if (quote.market) return quote.market;
  if (symbol.endsWith(".HK")) return "港股";
  if (symbol.endsWith(".SS") || symbol.endsWith(".SZ")) return "A股";
  return "美股";
}

function countryRank(quote) {
  const country = inferCountry(quote);
  const orderIndex = countryOrder.indexOf(country);
  return orderIndex === -1 ? 99 : orderIndex + 1;
}

function marketRank(quote) {
  const market = inferMarketSortName(quote);
  const orderIndex = marketOrder.indexOf(market);
  return orderIndex === -1 ? 99 : orderIndex + 1;
}

function sortLabel() {
  if (sortMode === "country") return "按国家或地区排序";
  if (sortMode === "market") return "按股票市场排序";
  return "按人民币市值从大到小排序";
}

async function updateSuggestions(query) {
  try {
    activeSearchQuery = query;
    const results = await searchSymbols(query);
    if (inputEl.value.trim() !== query || activeSearchQuery !== query) return;
    searchResults = results.map((item) => ({
      ...item,
      label: `${item.symbol} ${item.name} ${item.market}`
    }));
    renderSuggestions(query);
  } catch {
    searchResults = [];
    showSuggestions(`<div class="suggestion-note error">搜索失败，请稍后重试。</div>`);
  }
}

async function resolveSymbol(query) {
  const results = await searchSymbols(query);
  if (results[0]) return results[0];
  if (looksLikeSymbol(query)) return { symbol: normalizeInputSymbol(query) };
  return null;
}

async function searchSymbols(query) {
  const response = await fetch(`/api/search?q=${encodeURIComponent(query)}`);
  if (!response.ok) return [];
  const payload = await response.json();
  return payload.results || [];
}

function renderSuggestions(query) {
  if (!query.trim()) {
    hideSuggestions();
    return;
  }

  if (searchResults.length === 0) {
    showSuggestions(`<div class="suggestion-note error">没有匹配结果，请检查输入。</div>`);
    return;
  }

  showSuggestions(
    searchResults
      .map(
        (item) => `
          <button class="suggestion-item" type="button" data-symbol="${escapeHtml(item.symbol)}">
            <span class="suggestion-symbol">${escapeHtml(item.symbol)}</span>
            <span class="suggestion-name">${escapeHtml(item.name)}</span>
            <span class="suggestion-market">${escapeHtml(item.market)}</span>
          </button>
        `
      )
      .join("")
  );
}

function showSuggestions(html) {
  suggestionsEl.hidden = false;
  suggestionsEl.innerHTML = html;
}

function hideSuggestions() {
  suggestionsEl.hidden = true;
  suggestionsEl.innerHTML = "";
}

function looksLikeSymbol(value) {
  return /^[A-Za-z][A-Za-z0-9.-]*$/.test(value) || /^\d{4,6}(\.(SS|SZ|HK))?$/i.test(value);
}

function normalizeInputSymbol(value) {
  const normalized = String(value || "").trim().toUpperCase();
  const hkMatch = normalized.match(/^0(\d{4})\.HK$/);
  if (hkMatch) return `${hkMatch[1]}.HK`;
  if (/^\d{6}$/.test(normalized) && normalized.startsWith("6")) return `${normalized}.SS`;
  if (/^\d{6}$/.test(normalized)) return `${normalized}.SZ`;
  if (/^\d{4}$/.test(normalized)) return `${normalized}.HK`;
  return normalized;
}

function formatMoney(value) {
  if (!Number.isFinite(value)) return "-";
  const abs = Math.abs(value);
  const suffix = abs >= 1e12 ? "万亿" : abs >= 1e8 ? "亿" : abs >= 1e4 ? "万" : "";
  const divisor = abs >= 1e12 ? 1e12 : abs >= 1e8 ? 1e8 : abs >= 1e4 ? 1e4 : 1;
  return `¥ ${formatNumber(value / divisor)}${suffix}`.trim();
}

function formatChange(amount, percent) {
  if (!Number.isFinite(percent)) return "-";
  const prefix = percent > 0 ? "+" : "";
  const amountText = Number.isFinite(amount) ? `${prefix}${formatNumber(amount)}` : "";
  return `${amountText} ${prefix}${formatNumber(percent)}%`.trim();
}

function renderSparkline(points, trendClass) {
  if (!Array.isArray(points) || points.length < 2) {
    return `<span class="muted">-</span>`;
  }

  const values = points.map((point) => point.close).filter(Number.isFinite);
  if (values.length < 2) return `<span class="muted">-</span>`;

  const width = 132;
  const height = 38;
  const padding = 3;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const step = (width - padding * 2) / (values.length - 1);
  const path = values
    .map((value, index) => {
      const x = padding + index * step;
      const y = height - padding - ((value - min) / range) * (height - padding * 2);
      return `${index === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(" ");
  const first = values[0];
  const last = values.at(-1);
  const directionClass = last > first ? "up" : last < first ? "down" : trendClass;

  return `
    <svg class="spark ${directionClass}" viewBox="0 0 ${width} ${height}" role="img" aria-label="30日股价走势">
      <path class="spark-bg" d="${path}"></path>
      <path class="spark-line" d="${path}"></path>
    </svg>
  `;
}

function formatNumber(value) {
  if (!Number.isFinite(value)) return "-";
  return new Intl.NumberFormat("zh-CN", {
    maximumFractionDigits: value >= 100 ? 0 : 2
  }).format(value);
}

function formatDate(value) {
  if (!value) return "-";
  return new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  }).format(new Date(value));
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}
