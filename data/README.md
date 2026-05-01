# 本地数据说明

市值雷达现在把“公司池”和“行情/估值数据”拆开维护。

## 文件分工

- `companies.json`：公司基础信息，决定网页端可搜索、可添加的公司池。
- `stocks.json`：行情、估值、汇率等会频繁更新的数据。

页面不会主动请求外部行情、搜索或汇率接口。Codex 在新窗口更新本地文件后，网页点击“读取本地数据”即可刷新展示。

## companies.json

`companies.json` 建议保持这个结构：

```json
{
  "meta": {
    "updatedAt": "2026-05-01T12:00:00+08:00",
    "note": "公司池基础信息"
  },
  "companies": []
}
```

每家公司建议保留这些字段：

- `symbol`：股票代码或内部代码，例如 `AAPL`、`0700.HK`、`600519.SS`
- `nameZh` / `nameEn`：中文名和英文名
- `market`：`美股`、`港股`、`A股` 或 `未上市`
- `country`：国家或地区
- `currency`：原始币种，例如 `USD`、`HKD`、`CNY`
- `aliases`：搜索别名

## stocks.json

`stocks.json` 建议保持这个结构：

```json
{
  "meta": {
    "updatedAt": "2026-05-01T12:00:00+08:00",
    "note": "行情和估值原始数据"
  },
  "exchangeRates": {
    "USD": 7.12,
    "HKD": 0.8715,
    "CNY": 1
  },
  "stocks": []
}
```

每条行情建议保留这些字段：

- `symbol`：必须与 `companies.json` 中的 `symbol` 对应
- `price`：最新价格
- `changeAmount` / `changePercent`：涨跌额和涨跌幅
- `peRatio`：市盈率，优先使用 TTM 市盈率；可选，缺失时页面显示 `-`
- `marketCap`：原币种市值；不要手工填写人民币或美元换算市值
- `sparkline`：最近约 30 个收盘价，可以是数字数组；可选，缺失时页面显示 `-`
- `updatedAt`：真实行情、估值或市盈率更新时间；不要填用户点击刷新网页的时间
- `status`：`ok`、`sample`、`stale` 或 `error`
- `message`：状态说明
- `source`：数据来源说明

人民币市值、美元市值和排序用市值由 `server.js` 自动根据 `marketCap`、`currency` 和 `exchangeRates` 计算。
