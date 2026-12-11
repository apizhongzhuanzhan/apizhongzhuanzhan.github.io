// Per-model price comparison pages, built from the upstream measurement snapshots.
// Layout mirrors the site's existing header/footer classes so the pages inherit
// the shared stylesheet without new CSS.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const LEADERBOARDS_PATH = path.join(ROOT, "model-leaderboards.json");
export const DETAILS_PATH = path.join(ROOT, "relay-site-details.json");

const escape = (value) => String(value ?? "")
  .replaceAll("&", "&amp;")
  .replaceAll("<", "&lt;")
  .replaceAll(">", "&gt;")
  .replaceAll('"', "&quot;")
  .replaceAll("'", "&#039;");

const number = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 2 });

async function readJson(file) {
  try {
    return JSON.parse(await readFile(file, "utf8"));
  } catch (error) {
    if (error?.code === "ENOENT") return null;
    throw error;
  }
}

export async function loadLeaderboards() {
  const payload = await readJson(LEADERBOARDS_PATH);
  const details = await readJson(DETAILS_PATH);
  // The leaderboard carries prices; the site-details snapshot carries the
  // official-price ratio, the 7-day latency curve and the last test result.
  // Join them on slug + model so a price row can show all of it.
  const bySiteModel = new Map();
  for (const [siteSlug, site] of Object.entries(details?.sites || {})) {
    for (const row of site.models || []) {
      bySiteModel.set(`${siteSlug}::${row.modelSlug}`, row);
    }
  }
  if (!payload || typeof payload.models !== "object") {
    return { models: {}, generatedAt: "", window: null, bySiteModel };
  }
  return {
    models: payload.models,
    generatedAt: String(payload.generatedAt || ""),
    window: payload.measurementWindow || null,
    bySiteModel,
  };
}

function money(value) {
  return Number.isFinite(value) ? `¥${number.format(value)}` : "—";
}

function ratio(value) {
  return Number.isFinite(value) ? `${(value * 100).toFixed(1)}%` : "—";
}

function avgLatency(row) {
  const values = (row.latencyHistory || []).map((point) => Number(point.avgLatencyMs)).filter(Number.isFinite);
  if (!values.length) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function offerRows(offers, bySiteModel, modelSlug) {
  return offers.map((offer) => {
    const detail = bySiteModel?.get(`${offer.siteSlug}::${modelSlug}`);
    const latency = avgLatency(detail || offer);
    const ratio = detail?.officialPriceRatio?.input ?? offer.officialPriceRatio?.input ?? null;
    return {
      ...offer,
      latency,
      ratio,
      lastTest: detail?.lastTestResult || null,
      input: Number.isFinite(offer.price?.input) ? offer.price.input : Infinity,
    };
  }).sort((a, b) => a.input - b.input);
}

function modelSummary(model, bySiteModel, modelSlug) {
  const offers = offerRows(model.offers || [], bySiteModel, modelSlug);
  const sites = new Set(offers.map((offer) => offer.siteSlug));
  const priced = offers.filter((offer) => Number.isFinite(offer.price?.input));
  const cheapest = priced[0] || null;
  const fastest = offers.filter((offer) => offer.latency !== null).sort((a, b) => a.latency - b.latency)[0] || null;
  return { offers, siteCount: sites.size, cheapest, fastest };
}

const HEADER = `<header class="site-header"><div class="header-inner"><a class="brand" href="/"><span class="brand-mark">API</span><span>中转站指南</span></a><nav class="site-nav" aria-label="主要导航"><a href="/#ranking">站点清单</a><a href="/models/">模型比价</a><a href="/calculator/">费用计算器</a><a href="/#price">倍率与充值</a><a href="/directory/">完整目录 ↗</a></nav></div></header>`;

const FOOTER = `<footer class="site-footer"><div class="footer-inner"><div><a class="brand" href="/"><span class="brand-mark">API</span><span>中转站指南</span></a><p>公开报价与测试记录，按模型整理；下单前请以站点账单页为准。</p></div><a href="#main">返回顶部 ↑</a></div></footer>`;

function shell({ title, description, canonical, h1, lead, body, faq, generatedAt, analytics, extraGraph = [] }) {
  const isIndex = canonical.endsWith("/models/");
  const breadcrumbItems = isIndex
    ? [
        { "@type": "ListItem", position: 1, name: "中转站指南", item: "https://apizhongzhuanzhan.github.io/" },
        { "@type": "ListItem", position: 2, name: "模型比价", item: canonical },
      ]
    : [
        { "@type": "ListItem", position: 1, name: "中转站指南", item: "https://apizhongzhuanzhan.github.io/" },
        { "@type": "ListItem", position: 2, name: "模型比价", item: "https://apizhongzhuanzhan.github.io/models/" },
        { "@type": "ListItem", position: 3, name: h1, item: canonical },
      ];
  const jsonLd = JSON.stringify({
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "CollectionPage", "@id": `${canonical}#webpage`, url: canonical, name: title, description, inLanguage: "zh-CN", dateModified: generatedAt.slice(0, 10) },
      { "@type": "BreadcrumbList", "@id": `${canonical}#breadcrumb`, itemListElement: breadcrumbItems },
      ...extraGraph,
      ...(faq.length ? [{ "@type": "FAQPage", mainEntity: faq.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) }] : []),
    ],
  }).replaceAll("<", "\\u003c");
  return `<!doctype html>
<html lang="zh-CN"><head>
  <meta charset="utf-8" /><meta http-equiv="content-language" content="zh-CN" /><meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escape(title)}</title><meta name="description" content="${escape(description)}" />
  <meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1" />
  <meta property="og:type" content="website" /><meta property="og:locale" content="zh_CN" />
  <meta property="og:site_name" content="中转站指南" />
  <meta property="og:title" content="${escape(title)}" /><meta property="og:description" content="${escape(description)}" />
  <meta property="og:url" content="${canonical}" /><meta property="og:image" content="https://apizhongzhuanzhan.github.io/assets/og-image.png" />
  <meta name="twitter:card" content="summary_large_image" />
  <link rel="canonical" href="${canonical}" /><link rel="alternate" hreflang="zh-CN" href="${canonical}" /><link rel="alternate" hreflang="x-default" href="${canonical}" />
  <link rel="icon" href="/assets/favicon.svg" type="image/svg+xml" /><link rel="stylesheet" href="/assets/styles.min.css" />
  <script type="application/ld+json">${jsonLd}</script>${analytics}
</head><body>
  <a class="skip-link" href="#main">跳到主要内容</a>
  ${HEADER}
  <main id="main">
    <nav class="breadcrumbs" aria-label="面包屑"><a href="/">中转站指南</a><span aria-hidden="true">/</span>${isIndex ? `<span aria-current="page">${escape(h1)}</span>` : `<a href="/models/">模型比价</a><span aria-hidden="true">/</span><span aria-current="page">${escape(h1)}</span>`}</nav>
    <section class="hero"><p class="eyebrow">MODEL PRICE INDEX · ${escape(generatedAt.slice(0, 10))}</p><h1>${escape(h1)}</h1><p class="hero-copy">${escape(lead)}</p></section>
    ${body}
    ${faq.length ? `<section class="content-section" id="faq"><div class="section-heading"><div><p class="section-kicker">FAQ</p><h2>常见问题</h2></div></div><div class="faq-list">${faq.map(([q, a]) => `<details class="faq-item"><summary>${escape(q)}</summary><div class="faq-answer"><p>${escape(a)}</p></div></details>`).join("")}</div></section>` : ""}
  </main>
  ${FOOTER}
</body></html>
`;
}

export function renderModelIndex({ models, generatedAt, bySiteModel, analytics }) {
  const canonical = "https://apizhongzhuanzhan.github.io/models/";
  const list = Object.entries(models).map(([slug, model]) => ({ slug, model, ...modelSummary(model, bySiteModel, slug) }));
  list.sort((a, b) => (a.cheapest?.price?.input ?? Infinity) - (b.cheapest?.price?.input ?? Infinity));
  const rows = list.map((item) => `<tr>
    <td><a href="/models/${item.slug}/">${escape(item.model.name)}</a></td>
    <td>${escape(item.model.provider || "")}</td>
    <td>${item.siteCount} 家</td>
    <td>${money(item.cheapest?.price?.input)}</td>
    <td>${money(item.cheapest?.price?.output)}</td>
    <td>${ratio(item.cheapest?.ratio)}</td>
    <td>${item.fastest?.latency ? `${(item.fastest.latency / 1000).toFixed(1)} 秒` : "—"}</td>
  </tr>`).join("");
  const body = `<section class="content-section" id="models">
    <div class="section-heading"><div><p class="section-kicker">PRICE INDEX</p><h2>按模型查报价</h2></div><p>价格按人民币每 100 万 tokens 计。表格里的最低价只代表公开采集到的最低通道，不等于同等服务；点进模型页看完整通道、延迟和测试记录。</p></div>
    <div class="table-scroll"><table><caption>${list.length} 个模型的公开最低报价（更新于 ${escape(generatedAt.slice(0, 10))}）</caption>
      <thead><tr><th>模型</th><th>厂商</th><th>覆盖站点</th><th>最低输入</th><th>最低输出</th><th>最低折扣</th><th>最快通道</th></tr></thead>
      <tbody>${rows}</tbody></table></div>
    <div class="model-cta"><span>想按自己的输入/输出用量和缓存命中率估算月度花费？</span><a href="/calculator/">打开费用与倍率计算器 →</a></div>
  </section>`;
  return shell({
    title: `AI 模型中转站报价对比：${list.length} 个模型最低价（2026）`,
    description: `按模型整理中转站报价：${list.length} 个模型的最低输入/输出价、覆盖站点数、最低折扣与最快通道，价格单位为人民币每 100 万 tokens，可直接对比同一模型在不同站点的成本。`,
    canonical, h1: "模型比价", lead: "同一个模型在不同中转站的价格能差十倍。这里按模型汇总公开采集到的报价，先看最低价，再点进去核对通道、延迟与测试记录。",
    body, faq: [], generatedAt, analytics,
  });
}

export function renderModelPage({ slug, model, generatedAt, bySiteModel, analytics }) {
  const canonical = `https://apizhongzhuanzhan.github.io/models/${slug}/`;
  const summary = modelSummary(model, bySiteModel, slug);
  const { offers } = summary;
  const pricedInputs = offers.map((offer) => offer.price?.input).filter(Number.isFinite);
  const lowPrice = pricedInputs.length ? Math.min(...pricedInputs) : null;
  const highPrice = pricedInputs.length ? Math.max(...pricedInputs) : null;
  const rows = offers.map((offer) => `<tr>
    <td><strong>${escape(offer.siteName)}</strong></td>
    <td>${escape(offer.channel || "—")}</td>
    <td>${money(offer.price?.input)}</td>
    <td>${money(offer.price?.output)}</td>
    <td>${ratio(offer.ratio)}</td>
    <td>${offer.latency === null ? "—" : `${(offer.latency / 1000).toFixed(1)} 秒`}</td>
    <td>${offer.lastTest === "pass" ? "通过" : offer.lastTest === "fail" ? "未通过" : "—"}</td>
  </tr>`).join("");
  const name = model.name || slug;
  const cheapest = summary.cheapest;
  const extraGraph = lowPrice !== null ? [{
    "@type": "Product",
    "@id": `${canonical}#product`,
    name: `${name} API 中转站报价`,
    description: `${name} 在 ${summary.siteCount} 家中转站的公开输入/输出报价（人民币 / 100 万 tokens）。`,
    brand: { "@type": "Brand", name: model.provider || "AI API" },
    offers: {
      "@type": "AggregateOffer",
      priceCurrency: "CNY",
      lowPrice: Number(lowPrice.toFixed(2)),
      highPrice: Number(highPrice.toFixed(2)),
      offerCount: pricedInputs.length,
      url: canonical,
    },
  }] : [];
  const faq = [
    [`${name} 中转站哪家最便宜？`, cheapest
      ? `公开采集到的 ${offers.length} 条通道里，输入价最低的是 ${cheapest.siteName} 的「${cheapest.channel || "默认通道"}」，${money(cheapest.price?.input)}/1M tokens，约为官方价的 ${ratio(cheapest?.ratio)}。价格是快照值，下单前请到站点账单页复核。`
      : `当前快照没有采集到 ${name} 的可用报价，可以先看模型比价首页里其他模型的对比方式。`],
    [`${name} 的官方价和这些中转价差多少？`, `表中「约为官方」列是通道输入价与官方标价的比值。比值越低越便宜，但低价通常来自订阅池或逆向通道，稳定性和接口完整度与官方不同，不能只看价格。`],
    ["为什么同一个模型价格差这么多？", "上游渠道不同：官方按量、云厂商代理、订阅账号池、第三方产品适配，成本结构完全不同。价格只是筛选条件，接入前还要测上下文、工具调用、缓存和高峰期成功率。"],
  ];
  const body = `<section class="content-section" id="offers">
    <div class="section-heading"><div><p class="section-kicker">OFFERS</p><h2>${escape(name)} 的 ${offers.length} 条公开通道</h2></div><p>按输入价从低到高排列，单位人民币 / 100 万 tokens。延迟是近 7 天样本平均值。</p></div>
    <dl class="analysis-grid">
      <div><dt>覆盖站点</dt><dd>${summary.siteCount} 家</dd><small>公开采集</small></div>
      <div><dt>最低输入价</dt><dd>${money(cheapest?.price?.input)}</dd><small>${cheapest ? escape(cheapest.siteName) : "—"}</small></div>
      <div><dt>最低输出价</dt><dd>${money(offers.filter(o => Number.isFinite(o.price?.output)).sort((a,b)=>a.price.output-b.price.output)[0]?.price?.output)}</dd><small>每 100 万 tokens</small></div>
      <div><dt>最快通道</dt><dd>${summary.fastest?.latency ? `${(summary.fastest.latency / 1000).toFixed(1)} 秒` : "—"}</dd><small>${summary.fastest ? escape(summary.fastest.siteName) : "暂无样本"}</small></div>
    </dl>
    <div class="table-scroll"><table><caption>${escape(name)} 各站点报价（${escape(model.officialContextWindow || "上下文未标注")}）</caption>
      <thead><tr><th>站点</th><th>分组 / 通道</th><th>输入 ¥/1M</th><th>输出 ¥/1M</th><th>约为官方</th><th>7 天平均延迟</th><th>最近测试</th></tr></thead>
      <tbody>${rows}</tbody></table></div>
    <div class="model-cta"><span>按你的每月输入/输出 Token 和缓存命中率，即时估算 ${escape(name)} 真实月费：</span><a href="/calculator/?model=${escape(slug)}">打开 ${escape(name)} 费用计算器 →</a></div>
    <p class="ranking-note">报价会随上游调整，采集时间 ${escape(generatedAt.slice(0, 10))}。同一站点的不同分组可能是完全不同的上游，选之前先确认分组含义。</p>
  </section>`;
  return shell({
    title: `${name} 中转站价格：${offers.length} 通道最低 ${money(cheapest?.price?.input)}/1M`,
    description: `${name} 在中转站的实际报价：公开采集 ${offers.length} 条通道，覆盖 ${summary.siteCount} 家站点，最低输入价 ${money(cheapest?.price?.input)}/1M tokens（约为官方 ${ratio(cheapest?.ratio)}），并给出各通道近 7 天延迟，便于比较同一模型的真实成本。`,
    canonical, h1: `${name} 中转站报价`, lead: `同一个模型，不同站点的报价能差好几倍。下表按输入价排序，把 ${name} 的公开通道、折扣和延迟放在一起。`,
    body, faq, generatedAt, analytics, extraGraph,
  });
}

function esc_code(value) {
  return value ? `<code>${escape(value)}</code>` : "—";
}
