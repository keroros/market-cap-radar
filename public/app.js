const defaultSymbols = ["AAPL", "MSFT", "0700.HK", "9988.HK", "600519.SS", "000858.SZ"];
const storageKey = "stock-market-cap-demo-symbols";
const columnPrefsKey = "stock-market-cap-demo-columns";
const marketCapUnitKey = "stock-market-cap-demo-market-cap-unit";
const fallbackUsdCnyRate = 7.1;
const columns = [
  { id: "select", label: "选择" },
  { id: "rank", label: "排名" },
  { id: "symbol", label: "代码" },
  { id: "name", label: "名称" },
  { id: "marketCap", label: "市值" },
  { id: "peRatio", label: "市盈率" },
  { id: "country", label: "国家或地区" },
  { id: "market", label: "市场" },
  { id: "change", label: "涨跌幅" },
  { id: "sparkline", label: "30日走势" },
  { id: "updatedAt", label: "更新时间" },
  { id: "status", label: "状态" },
  { id: "actions", label: "操作" }
];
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
const cardsEl = document.querySelector("#quoteCards");
const tableHeadEl = document.querySelector("thead");
const formEl = document.querySelector("#addForm");
const inputEl = document.querySelector("#symbolInput");
const suggestionsEl = document.querySelector("#searchSuggestions");
const statusEl = document.querySelector("#statusText");
const refreshButton = document.querySelector("#refreshButton");
const resetButton = document.querySelector("#resetButton");
const sortSelect = document.querySelector("#sortSelect");
const columnTogglesEl = document.querySelector("#columnToggles");
const poolButton = document.querySelector("#poolButton");
const poolPanel = document.querySelector("#poolPanel");
const poolContent = document.querySelector("#poolContent");
const poolCloseButton = document.querySelector("#poolCloseButton");
const bulkBar = document.querySelector("#bulkBar");
const selectedCountEl = document.querySelector("#selectedCount");
const bulkDeleteButton = document.querySelector("#bulkDeleteButton");
const clearSelectionButton = document.querySelector("#clearSelectionButton");
const selectAllQuotesEl = document.querySelector("#selectAllQuotes");

let symbols = loadSymbols();
let quotes = symbols.map((symbol) => ({ symbol }));
let searchResults = [];
let allStocks = [];
let searchTimer;
let activeSearchQuery = "";
let refreshInFlight = false;
let sortMode = "marketCap";
let columnVisibility = loadColumnVisibility();
let marketCapUnit = loadMarketCapUnit();
let highlightedSymbol = "";
let highlightTimer;
let selectedSymbols = new Set();
let selectedPoolSymbols = new Set();

renderColumnToggles();
updateMarketCapLabels();
render();
refreshQuotes();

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
  await addSymbols([symbol]);
}

async function addSymbols(nextSymbols) {
  const normalized = nextSymbols.map((symbol) => String(symbol || "").trim().toUpperCase()).filter(Boolean);
  const additions = normalized.filter((symbol) => !symbols.includes(symbol));

  if (additions.length === 0) {
    inputEl.value = "";
    hideSuggestions();
    return;
  }

  highlightedSymbol = additions.at(-1);
  symbols = [...symbols, ...additions];
  quotes = [...quotes, ...additions.map((symbol) => ({ symbol }))];
  additions.forEach((symbol) => selectedPoolSymbols.delete(symbol));
  saveSymbols();
  inputEl.value = "";
  searchResults = [];
  hideSuggestions();
  render();
  await refreshQuotes();
  if (!poolPanel.hidden && allStocks.length > 0) renderCompanyPool();
}

function removeSymbols(removeList) {
  const removeSet = new Set(removeList);
  if (removeSet.size === 0) return;

  symbols = symbols.filter((item) => !removeSet.has(item));
  quotes = quotes.filter((quote) => !removeSet.has(quote.symbol));
  selectedSymbols = new Set([...selectedSymbols].filter((symbol) => !removeSet.has(symbol)));
  saveSymbols();
  render();
  if (!poolPanel.hidden && allStocks.length > 0) renderCompanyPool();
}

refreshButton.addEventListener("click", refreshQuotes);

resetButton.addEventListener("click", () => {
  const confirmed = window.confirm("恢复默认列表会替换当前自选股列表，是否继续？");
  if (!confirmed) return;

  symbols = [...defaultSymbols];
  quotes = symbols.map((symbol) => ({ symbol }));
  saveSymbols();
  render();
  refreshQuotes();
  if (!poolPanel.hidden && allStocks.length > 0) renderCompanyPool();
});

sortSelect.addEventListener("change", () => {
  sortMode = sortSelect.value;
  render();
});

columnTogglesEl.addEventListener("change", (event) => {
  const input = event.target.closest("[data-column-toggle]");
  if (!input) return;

  columnVisibility = {
    ...columnVisibility,
    [input.dataset.columnToggle]: input.checked
  };
  saveColumnVisibility();
  render();
});

poolButton.addEventListener("click", () => {
  if (poolPanel.hidden) {
    showCompanyPool();
  } else {
    poolPanel.hidden = true;
  }
});

poolCloseButton.addEventListener("click", () => {
  poolPanel.hidden = true;
});

poolPanel.addEventListener("click", (event) => {
  if (event.target === poolPanel) {
    poolPanel.hidden = true;
  }
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !poolPanel.hidden) {
    poolPanel.hidden = true;
  }
});

poolContent.addEventListener("click", (event) => {
  const button = event.target.closest("[data-pool-add]");
  if (button) {
    addSymbols([button.dataset.poolAdd]);
    return;
  }

  const action = event.target.closest("[data-pool-action]");
  if (!action) return;

  if (action.dataset.poolAction === "add-all") {
    addSymbols(allStocks.map((stock) => stock.symbol));
  }

  if (action.dataset.poolAction === "add-selected") {
    addSymbols([...selectedPoolSymbols]);
  }

  if (action.dataset.poolAction === "clear-selected") {
    selectedPoolSymbols.clear();
    renderCompanyPool();
  }
});

poolContent.addEventListener("change", (event) => {
  const checkbox = event.target.closest("[data-pool-select]");
  if (!checkbox) return;

  const symbol = checkbox.dataset.poolSelect;
  if (checkbox.checked) {
    selectedPoolSymbols.add(symbol);
  } else {
    selectedPoolSymbols.delete(symbol);
  }
  renderCompanyPool();
});

tableHeadEl.addEventListener("click", (event) => {
  handleMarketCapToggle(event);
});

rowsEl.addEventListener("click", (event) => {
  removeFromClick(event);
});
rowsEl.addEventListener("change", handleQuoteSelectionChange);

cardsEl.addEventListener("click", (event) => {
  if (handleMarketCapToggle(event)) return;
  removeFromClick(event);
});
cardsEl.addEventListener("change", handleQuoteSelectionChange);

bulkDeleteButton.addEventListener("click", () => {
  removeSymbols([...selectedSymbols]);
});

clearSelectionButton.addEventListener("click", () => {
  selectedSymbols.clear();
  render();
});

selectAllQuotesEl.addEventListener("change", () => {
  selectedSymbols = selectAllQuotesEl.checked ? new Set(symbols) : new Set();
  render();
});

function handleQuoteSelectionChange(event) {
  const checkbox = event.target.closest("[data-select-symbol]");
  if (!checkbox) return;

  const symbol = checkbox.dataset.selectSymbol;
  if (checkbox.checked) {
    selectedSymbols.add(symbol);
  } else {
    selectedSymbols.delete(symbol);
  }
  render();
}

function removeFromClick(event) {
  const button = event.target.closest("[data-remove]");
  if (!button) return;

  const symbol = button.dataset.remove;
  removeSymbols([symbol]);
}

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

function loadColumnVisibility() {
  const defaults = Object.fromEntries(columns.map((column) => [column.id, true]));
  try {
    const stored = JSON.parse(localStorage.getItem(columnPrefsKey) || "null");
    return { ...defaults, ...(stored && typeof stored === "object" ? stored : {}) };
  } catch {
    localStorage.removeItem(columnPrefsKey);
    return defaults;
  }
}

function saveColumnVisibility() {
  localStorage.setItem(columnPrefsKey, JSON.stringify(columnVisibility));
}

function loadMarketCapUnit() {
  const stored = localStorage.getItem(marketCapUnitKey);
  return stored === "usd" ? "usd" : "cny";
}

function saveMarketCapUnit() {
  localStorage.setItem(marketCapUnitKey, marketCapUnit);
}

function renderColumnToggles() {
  columnTogglesEl.innerHTML = columns
    .map(
      (column) => `
        <label class="column-toggle">
          <input
            type="checkbox"
            data-column-toggle="${escapeHtml(column.id)}"
            ${columnVisibility[column.id] ? "checked" : ""}
          />
          <span>${escapeHtml(column.label)}</span>
        </label>
      `
    )
    .join("");
}

function visibleColumnCount() {
  return Math.max(1, columns.filter((column) => columnVisibility[column.id]).length);
}

function applyColumnVisibility() {
  document.querySelectorAll("[data-col]").forEach((element) => {
    element.hidden = columnVisibility[element.dataset.col] === false;
  });
  document.querySelectorAll("[data-card-field]").forEach((element) => {
    element.hidden = columnVisibility[element.dataset.cardField] === false;
  });
}

function captureScroll() {
  return {
    windowY: window.scrollY,
    tableX: document.querySelector(".table-wrap")?.scrollLeft || 0,
    poolY: document.querySelector(".pool-list")?.scrollTop || 0
  };
}

function restoreScroll(snapshot) {
  requestAnimationFrame(() => {
    window.scrollTo({ top: snapshot.windowY, left: window.scrollX });
    const tableWrap = document.querySelector(".table-wrap");
    if (tableWrap) tableWrap.scrollLeft = snapshot.tableX;
    const poolList = document.querySelector(".pool-list");
    if (poolList) poolList.scrollTop = snapshot.poolY;
  });
}

function renderBulkBar() {
  const count = selectedSymbols.size;
  bulkBar.hidden = count === 0;
  selectedCountEl.textContent = `已选择 ${count} 只股票`;
  bulkDeleteButton.disabled = count === 0;

  if (selectAllQuotesEl) {
    selectAllQuotesEl.checked = symbols.length > 0 && count === symbols.length;
    selectAllQuotesEl.indeterminate = count > 0 && count < symbols.length;
  }
}

function toggleMarketCapUnit() {
  marketCapUnit = marketCapUnit === "cny" ? "usd" : "cny";
  saveMarketCapUnit();
  updateMarketCapLabels();
  render();
}

function updateMarketCapLabels() {
  document.querySelectorAll("[data-market-cap-toggle]").forEach((button) => {
    if (button.classList.contains("header-toggle")) {
      button.textContent = `市值（${marketCapUnitLabel()}）`;
    }
    button.title = "点击切换人民币/美元";
  });
}

function handleMarketCapToggle(event) {
  if (!event.target.closest("[data-market-cap-toggle]")) return false;
  toggleMarketCapUnit();
  return true;
}

async function refreshQuotes() {
  if (refreshInFlight) return;

  if (symbols.length === 0) {
    statusEl.textContent = "请先添加股票代码";
    return;
  }

  refreshInFlight = true;
  setLoading(true);
  statusEl.textContent = `正在读取本地数据，${symbols.length} 只股票...`;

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
    statusEl.textContent = `已读取本地数据，${sortLabel()}排序`;
  } catch (error) {
    statusEl.textContent = error?.message || "刷新失败";
  } finally {
    refreshInFlight = false;
    setLoading(false);
  }
}

function setLoading(loading) {
  refreshButton.disabled = loading;
  refreshButton.textContent = loading ? "读取中..." : "读取本地数据";
}

async function showCompanyPool() {
  poolPanel.hidden = false;
  poolContent.innerHTML = `<div class="suggestion-note">正在读取公司池...</div>`;

  try {
    const response = await fetch("/api/stocks");
    if (!response.ok) {
      const payload = await response.json().catch(() => ({}));
      throw new Error(payload.error || `请求失败：${response.status}`);
    }

    const payload = await response.json();
    allStocks = payload.stocks || [];
    renderCompanyPool();
  } catch (error) {
    poolContent.innerHTML = `<div class="suggestion-note error">${escapeHtml(error?.message || "公司池读取失败")}</div>`;
  }
}

function renderCompanyPool() {
  const scroll = captureScroll();
  if (allStocks.length === 0) {
    poolContent.innerHTML = `<div class="suggestion-note">本地公司池为空，请先更新 data/stocks.json。</div>`;
    restoreScroll(scroll);
    return;
  }

  const available = allStocks.filter((stock) => !symbols.includes(stock.symbol));
  const selectedAvailableCount = [...selectedPoolSymbols].filter((symbol) => available.some((stock) => stock.symbol === symbol)).length;

  poolContent.innerHTML = `
    <div class="pool-summary">
      <span>共 ${allStocks.length} 家公司，${available.length} 家未添加，已选择 ${selectedAvailableCount} 家。</span>
      <div class="pool-actions">
        <button class="secondary" type="button" data-pool-action="add-all" ${available.length === 0 ? "disabled" : ""}>全部添加</button>
        <button class="secondary" type="button" data-pool-action="add-selected" ${selectedAvailableCount === 0 ? "disabled" : ""}>添加选中</button>
        <button class="secondary" type="button" data-pool-action="clear-selected" ${selectedPoolSymbols.size === 0 ? "disabled" : ""}>取消选择</button>
      </div>
    </div>
    <div class="pool-list">
      ${allStocks.map(renderPoolItem).join("")}
    </div>
  `;
  restoreScroll(scroll);
}

function renderPoolItem(stock) {
  const selected = symbols.includes(stock.symbol);
  const checked = selectedPoolSymbols.has(stock.symbol);
  return `
    <article class="pool-item">
      <label class="row-check">
        <input type="checkbox" data-pool-select="${escapeHtml(stock.symbol)}" ${checked ? "checked" : ""} ${selected ? "disabled" : ""} />
      </label>
      <div class="pool-main">
        <strong>${escapeHtml(stock.symbol)}</strong>
        <span>${escapeHtml(stock.nameZh || stock.nameEn || stock.name || "-")}</span>
        <em>${escapeHtml(stock.market || "-")} · ${escapeHtml(countryCode(stock.country || "-"))}</em>
      </div>
      <div class="pool-meta">
        <span>${formatMoney(stock.marketCapCny)}</span>
        ${renderStatus(stock)}
        <button class="secondary pool-add" type="button" data-pool-add="${escapeHtml(stock.symbol)}" ${selected ? "disabled" : ""}>
          ${selected ? "已在自选" : "添加"}
        </button>
      </div>
    </article>
  `;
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
  const scroll = captureScroll();
  if (quotes.length === 0) {
    rowsEl.innerHTML = `<tr><td colspan="${visibleColumnCount()}" class="muted empty">还没有股票，请先添加代码。</td></tr>`;
    cardsEl.innerHTML = `<div class="muted empty-card">还没有股票，请先添加代码。</div>`;
    applyColumnVisibility();
    renderBulkBar();
    restoreScroll(scroll);
    return;
  }

  selectedSymbols = new Set([...selectedSymbols].filter((symbol) => symbols.includes(symbol)));
  const sorted = sortQuotes(quotes);
  rowsEl.innerHTML = renderRows(sorted);
  cardsEl.innerHTML = renderCards(sorted);
  applyColumnVisibility();
  renderBulkBar();
  restoreScroll(scroll);
}

function renderRows(sorted) {
  let rank = 0;
  let currentGroup = "";

  return sorted
    .map((quote) => {
      const group = groupName(quote);
      const groupRow =
        group && group !== currentGroup
          ? ((currentGroup = group), `<tr class="group-row"><td colspan="${visibleColumnCount()}">${escapeHtml(group)}</td></tr>`)
          : "";
      rank += 1;
      return `${groupRow}${renderRow(quote, rank)}`;
    })
    .join("");
}

function groupName(quote) {
  if (sortMode === "country") return countryCode(inferCountry(quote));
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
        byMarketCap(a, b)
    );
  }

  if (sortMode === "market") {
    return sorted.sort((a, b) => marketRank(a) - marketRank(b) || byMarketCap(a, b));
  }

  return sorted.sort(byMarketCap);
}

function renderRow(quote, rank) {
  const trendClass = Number(quote.changePercent) > 0 ? "up" : Number(quote.changePercent) < 0 ? "down" : "flat";
  const rowClass = quote.symbol === highlightedSymbol ? "newly-added" : "";
  const name = displayCompanyName(quote);

  return `
    <tr class="${rowClass}">
      <td class="select-col" data-col="select">
        <input type="checkbox" data-select-symbol="${escapeHtml(quote.symbol)}" aria-label="选择 ${escapeHtml(quote.symbol)}" ${selectedSymbols.has(quote.symbol) ? "checked" : ""} />
      </td>
      <td class="rank" data-col="rank">${rank}</td>
      <td class="symbol" data-col="symbol">${escapeHtml(quote.symbol)}</td>
      <td class="company-cell" data-col="name">${escapeHtml(name)}</td>
      <td class="num market-cap" data-col="marketCap">
        ${formatMarketCap(quote)}
      </td>
      <td class="num" data-col="peRatio">${formatPeRatio(quote.peRatio)}</td>
      <td data-col="country">${renderCountry(quote)}</td>
      <td data-col="market">${renderMarketBadge(quote)}</td>
      <td class="num trend ${trendClass}" data-col="change">${formatChange(quote.changeAmount, quote.changePercent)}</td>
      <td class="spark-cell" data-col="sparkline">${renderSparkline(quote.sparkline, trendClass)}</td>
      <td class="time-cell" data-col="updatedAt">${formatDate(quote.updatedAt)}</td>
      <td data-col="status">${renderStatus(quote)}</td>
      <td data-col="actions">
        <button class="remove icon-remove" type="button" data-remove="${escapeHtml(quote.symbol)}" aria-label="删除 ${escapeHtml(quote.symbol)}" title="删除">×</button>
      </td>
    </tr>
  `;
}

function renderCards(sorted) {
  let rank = 0;
  let currentGroup = "";

  return sorted
    .map((quote) => {
      const group = groupName(quote);
      const groupBlock =
        group && group !== currentGroup
          ? ((currentGroup = group), `<div class="card-group">${escapeHtml(group)}</div>`)
          : "";
      rank += 1;
      return `${groupBlock}${renderCard(quote, rank)}`;
    })
    .join("");
}

function renderCard(quote, rank) {
  const trendClass = Number(quote.changePercent) > 0 ? "up" : Number(quote.changePercent) < 0 ? "down" : "flat";
  const cardClass = quote.symbol === highlightedSymbol ? "newly-added" : "";
  const name = displayCompanyName(quote);

  return `
    <article class="stock-card ${cardClass}">
      <div class="card-topline">
        <label class="row-check" data-card-field="select">
          <input type="checkbox" data-select-symbol="${escapeHtml(quote.symbol)}" aria-label="选择 ${escapeHtml(quote.symbol)}" ${selectedSymbols.has(quote.symbol) ? "checked" : ""} />
        </label>
        <span class="rank-pill" data-card-field="rank">#${rank}</span>
        <span data-card-field="status">${renderStatus(quote)}</span>
      </div>
      <div class="card-main">
        <div class="card-identity">
          <div class="symbol-line">
            <span class="symbol" data-card-field="symbol">${escapeHtml(quote.symbol)}</span>
            <span data-card-field="market">${renderMarketBadge(quote)}</span>
          </div>
          <h2 data-card-field="name">${escapeHtml(name)}</h2>
          <div class="card-meta">
            <span data-card-field="country">${renderCountry(quote)}</span>
            <span data-card-field="updatedAt">${formatDate(quote.updatedAt)}</span>
          </div>
        </div>
        <div class="card-value" data-card-field="marketCap">
          <span>${marketCapUnitLabel()}市值</span>
          <button class="value-toggle card-market-cap" type="button" data-market-cap-toggle title="点击切换人民币/美元">
            <strong>${formatMarketCap(quote)}</strong>
          </button>
          <em class="trend ${trendClass}" data-card-field="change">${formatChange(quote.changeAmount, quote.changePercent)}</em>
        </div>
      </div>
      <div class="card-metric" data-card-field="peRatio">
        <span>市盈率</span>
        <strong>${formatPeRatio(quote.peRatio)}</strong>
      </div>
      <div class="card-spark" data-card-field="sparkline">${renderSparkline(quote.sparkline, trendClass)}</div>
      <button class="remove icon-remove" type="button" data-remove="${escapeHtml(quote.symbol)}" data-card-field="actions" aria-label="删除 ${escapeHtml(quote.symbol)}" title="删除">×</button>
    </article>
  `;
}

function renderStatus(quote) {
  if (quote.error) {
    return `<span class="status-badge status-error" title="${escapeHtml(quote.error)}">${escapeHtml(quote.error)}</span>`;
  }
  if (quote.status === "sample") {
    return `<span class="status-badge status-warning" title="${escapeHtml(quote.message || "示例数据")}">示例</span>`;
  }
  if (quote.status === "stale") {
    return `<span class="status-badge status-warning" title="${escapeHtml(quote.message || "数据需要更新")}">需更新</span>`;
  }
  if (quote.marketCapCny) {
    return `<span class="status-badge status-ok">本地</span>`;
  }
  return `<span class="status-badge status-pending">待数据</span>`;
}

function renderMarketBadge(quote) {
  return `<span class="market-badge">${escapeHtml(quote.market || inferMarketSortName(quote))}</span>`;
}

function displayCompanyName(quote) {
  if (inferCountry(quote) === "中国") return quote.nameZh || quote.name || quote.symbol || "-";
  const symbol = String(quote.symbol || "").toUpperCase();
  const baseSymbol = symbol.replace(/\.(HK|SS|SZ)$/i, "");
  return quote.nameEn || englishNameBySymbol[symbol] || englishNameBySymbol[baseSymbol] || quote.name || baseSymbol || "-";
}

function renderCountry(quote) {
  const country = inferCountry(quote);
  return `<span class="country">${escapeHtml(countryCode(country))}</span>`;
}

function countryCode(country) {
  const codes = {
    中国: "CN",
    美国: "US",
    英国: "GB",
    台湾: "TW",
    荷兰: "NL",
    丹麦: "DK",
    德国: "DE",
    日本: "JP",
    韩国: "KR",
    法国: "FR",
    瑞士: "CH"
  };
  return codes[country] || String(country || "-").slice(0, 3).toUpperCase();
}

function inferCountry(quote) {
  const symbol = String(quote.symbol || "");
  const baseSymbol = symbol.replace(/\.(HK|SS|SZ)$/i, "");
  if (quote.country) return quote.country;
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
    showSuggestions(`<div class="suggestion-note error">读取本地搜索数据失败。</div>`);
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

function marketCapUnitLabel() {
  return marketCapUnit === "cny" ? "人民币" : "美元";
}

function formatMarketCap(quote) {
  return marketCapUnit === "usd" ? formatUsdMoney(marketCapUsd(quote)) : formatMoney(quote.marketCapCny);
}

function marketCapUsd(quote) {
  if (Number.isFinite(quote.marketCapUsd)) return quote.marketCapUsd;
  if (quote.currency === "USD" && Number.isFinite(quote.marketCap)) return quote.marketCap;
  if (!Number.isFinite(quote.marketCapCny)) return null;
  const rate = Number.isFinite(quote.usdCnyRate) && quote.usdCnyRate > 0 ? quote.usdCnyRate : fallbackUsdCnyRate;
  return quote.marketCapCny / rate;
}

function formatMoney(value) {
  if (!Number.isFinite(value)) return "-";
  const abs = Math.abs(value);
  const suffix = abs >= 1e12 ? "万亿" : abs >= 1e8 ? "亿" : abs >= 1e4 ? "万" : "";
  const divisor = abs >= 1e12 ? 1e12 : abs >= 1e8 ? 1e8 : abs >= 1e4 ? 1e4 : 1;
  return `¥ ${formatNumber(value / divisor)}${suffix}`.trim();
}

function formatUsdMoney(value) {
  if (!Number.isFinite(value)) return "-";
  const abs = Math.abs(value);
  const suffix = abs >= 1e12 ? "万亿" : abs >= 1e8 ? "亿" : abs >= 1e4 ? "万" : "";
  const divisor = abs >= 1e12 ? 1e12 : abs >= 1e8 ? 1e8 : abs >= 1e4 ? 1e4 : 1;
  return `$ ${formatNumber(value / divisor)}${suffix}`.trim();
}

function formatChange(_amount, percent) {
  if (!Number.isFinite(percent)) return "-";
  const prefix = percent > 0 ? "+" : "";
  return `${prefix}${formatNumber(percent)}%`;
}

function formatPeRatio(value) {
  if (!Number.isFinite(value)) return "-";
  if (value < 0) return "亏损";
  return formatNumber(value);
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
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(date);
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}
