// Interactive AI API relay cost & new-api multiplier calculator page (/calculator/).
// Embeds a compact snapshot from model-leaderboards.json + relay-site-details.json so
// the page works completely statically with zero runtime network fetches.

const ORIGIN = "https://apizhongzhuanzhan.github.io";

const escape = (value) => String(value ?? "")
  .replaceAll("&", "&amp;")
  .replaceAll("<", "&lt;")
  .replaceAll(">", "&gt;")
  .replaceAll('"', "&quot;")
  .replaceAll("'", "&#039;");

const number = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 2 });

function avgLatency(row) {
  const values = (row?.latencyHistory || []).map((point) => Number(point.avgLatencyMs)).filter(Number.isFinite);
  if (!values.length) return null;
  return Math.round(values.reduce((sum, value) => sum + value, 0) / values.length);
}

function money(value) {
  return Number.isFinite(value) ? `¥${number.format(value)}` : "—";
}

function ratioText(value) {
  return Number.isFinite(value) ? `${(value * 100).toFixed(1)}%` : "—";
}

function buildCalculatorModels(models, bySiteModel) {
  const list = [];
  for (const [slug, model] of Object.entries(models || {})) {
    const pricedOffers = (model.offers || [])
      .map((offer) => {
        const input = Number(offer.price?.input);
        const output = Number(offer.price?.output);
        if (!Number.isFinite(input) || !Number.isFinite(output)) return null;
        const detail = bySiteModel?.get(`${offer.siteSlug}::${slug}`);
        const latencyMs = avgLatency(detail || offer);
        const ratio = detail?.officialPriceRatio?.input ?? offer.officialPriceRatio?.input ?? null;
        return {
          siteName: String(offer.siteName || ""),
          channel: String(offer.channel || "默认通道"),
          inPrice: Number(input.toFixed(4)),
          outPrice: Number(output.toFixed(4)),
          ratio: Number.isFinite(ratio) ? Number(ratio.toFixed(4)) : null,
          latencyMs,
          lastTest: detail?.lastTestResult || null,
        };
      })
      .filter(Boolean)
      .sort((a, b) => a.inPrice - b.inPrice);

    if (!pricedOffers.length) continue;
    const uniqueSites = new Set((model.offers || []).map((offer) => offer.siteSlug));
    const mid = pricedOffers[Math.floor(pricedOffers.length / 2)];
    list.push({
      slug,
      name: String(model.name || slug),
      provider: String(model.provider || ""),
      context: String(model.officialContextWindow || ""),
      siteCount: uniqueSites.size,
      offerCount: pricedOffers.length,
      minIn: pricedOffers[0].inPrice,
      minOut: pricedOffers[0].outPrice,
      medIn: mid.inPrice,
      medOut: mid.outPrice,
      offers: pricedOffers.slice(0, 10),
    });
  }
  const priority = ["opus55", "sonnet55", "gpt62astra", "gpt62sol", "gemini4pro", "deepseekv41flash"];
  list.sort((a, b) => {
    const ia = priority.indexOf(a.slug);
    const ib = priority.indexOf(b.slug);
    if (ia !== -1 || ib !== -1) return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
    return b.offerCount - a.offerCount || a.name.localeCompare(b.name);
  });
  return list;
}

const CALC_FAQ = [
  ["为什么标着 0.2 倍率的中转站，实际算下来比 0.5 倍率还贵？", "倍率只是计费公式里的一环。有的站把 1 美元额度按 7 元充值、倍率设 0.2（折合 1.4 元/美元）；有的站把 1 美元额度按 2 元充值、倍率设 0.5（折合 1.0 元/美元）。必须同时算进充值换算、分组倍率、模型倍率与补全倍率，才看得出真实人民币单价。"],
  ["编程工具（Claude Code / Codex / Cursor）为什么一定要算缓存命中率？", "多轮代码会话里 70%–90% 的输入 tokens 是重复发送的上下文。支持 Prompt Caching 的通道通常只收常规输入价的 10% 左右；如果通道不透传缓存或号池频繁掉线导致缓存失效，即使标价低一半，最终月账单也可能高出 3–5 倍。"],
  ["这里的实时模型报价是怎么来的？能直接当成下单价格吗？", "价格取自公开采集的模型报价快照（单位：人民币 / 100 万 tokens），用于横向估算区间和筛选候选站点。中转站分组价格、优惠活动与上游渠道随时可能调整，正式充值前请以站点账单页和一次小额实测扣费为准。"],
  ["new-api 里的 500,000 额度单位是什么意思？", "常见 new-api 面板以 500,000 内部 quota 对应 1 个系统美元；当模型倍率为 1 时，输入 100 万 tokens 消耗 2 个系统美元，输出再乘以补全倍率（常见 3–5 倍）。右侧换算器已内置这套公式，可直接复核后台账单。"],
];

function computeMonthlyCost(inPrice, outPrice, inputM, outputM, cachePct) {
  const hit = Math.min(95, Math.max(0, cachePct)) / 100;
  const effectiveInputM = inputM * (1 - hit) + inputM * hit * 0.1;
  return effectiveInputM * inPrice + outputM * outPrice;
}

export function renderCalculatorPage({ models, generatedAt, bySiteModel, built, analytics }) {
  const catalog = buildCalculatorModels(models, bySiteModel);
  const defaultModel = catalog[0] || {
    slug: "",
    name: "暂无模型快照",
    provider: "",
    context: "",
    siteCount: 0,
    offerCount: 0,
    minIn: 0,
    minOut: 0,
    medIn: 0,
    medOut: 0,
    offers: [],
  };
  const defaultInputM = 10;
  const defaultOutputM = 2;
  const defaultCachePct = 50;
  const minMonthly = computeMonthlyCost(defaultModel.minIn, defaultModel.minOut, defaultInputM, defaultOutputM, defaultCachePct);
  const medMonthly = computeMonthlyCost(defaultModel.medIn, defaultModel.medOut, defaultInputM, defaultOutputM, defaultCachePct);
  const monthlyDiff = Math.max(0, medMonthly - minMonthly);

  const canonical = `${ORIGIN}/calculator/`;
  const title = `AI API 中转站费用与倍率计算器（2026）｜${catalog.length} 模型成本换算`;
  const description = `在线估算 ${catalog.length} 个主流 AI 模型在中转站的月度人民币花费：支持输入/输出 Token、Prompt Caching 缓存命中率与 new-api 充值倍率换算，直接对比最低价与中位通道。`;

  const jsonLd = JSON.stringify({
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebApplication",
        "@id": `${canonical}#app`,
        name: "AI API 中转站费用与倍率计算器",
        url: canonical,
        applicationCategory: "DeveloperApplication",
        operatingSystem: "All",
        inLanguage: "zh-CN",
        description,
        dateModified: built.iso,
        offers: { "@type": "Offer", price: "0", priceCurrency: "CNY" },
      },
      {
        "@type": "BreadcrumbList",
        "@id": `${canonical}#breadcrumb`,
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "中转站指南", item: `${ORIGIN}/` },
          { "@type": "ListItem", position: 2, name: "费用与倍率计算器", item: canonical },
        ],
      },
      {
        "@type": "FAQPage",
        "@id": `${canonical}#faq`,
        mainEntity: CALC_FAQ.map(([question, answer]) => ({
          "@type": "Question",
          name: question,
          acceptedAnswer: { "@type": "Answer", text: answer },
        })),
      },
    ],
  }).replaceAll("<", "\\u003c");

  const modelOptions = catalog.map((item) =>
    `<option value="${escape(item.slug)}">${escape(item.name)}（${escape(item.provider || "API")} · ${item.offerCount} 条通道）</option>`
  ).join("");

  const ssrRows = defaultModel.offers.map((offer) => {
    const cost = computeMonthlyCost(offer.inPrice, offer.outPrice, defaultInputM, defaultOutputM, defaultCachePct);
    return `<tr>
      <td><strong>${escape(offer.siteName)}</strong></td>
      <td>${escape(offer.channel)}</td>
      <td>${money(offer.inPrice)}</td>
      <td>${money(offer.outPrice)}</td>
      <td>${ratioText(offer.ratio)}</td>
      <td>${offer.latencyMs ? `${(offer.latencyMs / 1000).toFixed(1)} 秒` : "—"}</td>
      <td><strong>${money(cost)}</strong></td>
    </tr>`;
  }).join("");

  const embeddedData = JSON.stringify(catalog).replaceAll("<", "\\u003c");

  const script = `<script>
(function(){
  var dataEl = document.getElementById("calc-data");
  if (!dataEl) return;
  var models = JSON.parse(dataEl.textContent || "[]");
  var bySlug = Object.create(null);
  for (var i = 0; i < models.length; i++) bySlug[models[i].slug] = models[i];

  var selectEl = document.getElementById("calc-model");
  var inEl = document.getElementById("calc-input-m");
  var outEl = document.getElementById("calc-output-m");
  var cacheEl = document.getElementById("calc-cache-pct");
  var cacheLabel = document.getElementById("calc-cache-val");
  var kpiMin = document.getElementById("kpi-min");
  var kpiMed = document.getElementById("kpi-med");
  var kpiDiff = document.getElementById("kpi-diff");
  var kpiCount = document.getElementById("kpi-count");
  var tbody = document.getElementById("calc-offers-body");
  var modelLink = document.getElementById("calc-model-link");
  var modelHeading = document.getElementById("calc-offers-heading");

  function fmtMoney(v) {
    if (!isFinite(v)) return "—";
    if (v >= 1000) return "¥" + v.toFixed(0);
    if (v >= 10) return "¥" + v.toFixed(2);
    return "¥" + v.toFixed(3);
  }
  function fmtRatio(r) {
    return (typeof r === "number" && isFinite(r)) ? (r * 100).toFixed(1) + "%" : "—";
  }
  function monthly(inP, outP, inM, outM, cachePct) {
    var hit = Math.min(95, Math.max(0, cachePct)) / 100;
    var effIn = inM * (1 - hit) + inM * hit * 0.1;
    return effIn * inP + outM * outP;
  }
  function esc(s) {
    return String(s == null ? "" : s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
  }

  function updateModelCalc() {
    var m = bySlug[selectEl.value] || models[0];
    if (!m) return;
    var inM = Math.max(0, parseFloat(inEl.value) || 0);
    var outM = Math.max(0, parseFloat(outEl.value) || 0);
    var cachePct = Math.min(95, Math.max(0, parseFloat(cacheEl.value) || 0));
    cacheLabel.textContent = cachePct + "%";

    var minCost = monthly(m.minIn, m.minOut, inM, outM, cachePct);
    var medCost = monthly(m.medIn, m.medOut, inM, outM, cachePct);
    var diffCost = Math.max(0, medCost - minCost);
    kpiMin.textContent = fmtMoney(minCost);
    kpiMed.textContent = fmtMoney(medCost);
    kpiDiff.textContent = fmtMoney(diffCost);
    kpiCount.textContent = m.offerCount + " 条 / " + m.siteCount + " 家";

    modelHeading.textContent = m.name + " 实测通道月费对照（前 " + m.offers.length + " 条）";
    modelLink.href = "/models/" + m.slug + "/";
    modelLink.textContent = "查看 " + m.name + " 完整 " + m.offerCount + " 条通道报价 →";

    var rows = "";
    for (var j = 0; j < m.offers.length; j++) {
      var o = m.offers[j];
      var c = monthly(o.inPrice, o.outPrice, inM, outM, cachePct);
      rows += "<tr><td><strong>" + esc(o.siteName) + "</strong></td><td>" + esc(o.channel) + "</td><td>" + fmtMoney(o.inPrice) + "</td><td>" + fmtMoney(o.outPrice) + "</td><td>" + fmtRatio(o.ratio) + "</td><td>" + (o.latencyMs ? (o.latencyMs / 1000).toFixed(1) + " 秒" : "—") + "</td><td><strong>" + fmtMoney(c) + "</strong></td></tr>";
    }
    tbody.innerHTML = rows;
  }

  var presets = document.querySelectorAll("[data-preset]");
  for (var p = 0; p < presets.length; p++) {
    presets[p].addEventListener("click", function() {
      inEl.value = this.getAttribute("data-in");
      outEl.value = this.getAttribute("data-out");
      cacheEl.value = this.getAttribute("data-cache");
      updateModelCalc();
    });
  }

  var params = new URLSearchParams(window.location.search);
  var queryModel = params.get("model");
  if (queryModel && bySlug[queryModel]) selectEl.value = queryModel;

  selectEl.addEventListener("change", updateModelCalc);
  inEl.addEventListener("input", updateModelCalc);
  outEl.addEventListener("input", updateModelCalc);
  cacheEl.addEventListener("input", updateModelCalc);
  updateModelCalc();

  var rmbEl = document.getElementById("m-rmb");
  var quotaEl = document.getElementById("m-quota");
  var grpEl = document.getElementById("m-group");
  var modEl = document.getElementById("m-model");
  var compEl = document.getElementById("m-comp");
  var reqInEl = document.getElementById("m-req-in");
  var reqOutEl = document.getElementById("m-req-out");
  var outRate = document.getElementById("m-out-rate");
  var outQuota = document.getElementById("m-out-quota");
  var outCost = document.getElementById("m-out-cost");
  var outPer1m = document.getElementById("m-out-1m");

  function updateMultiplierCalc() {
    var rmb = Math.max(0, parseFloat(rmbEl.value) || 0);
    var quota = Math.max(0.0001, parseFloat(quotaEl.value) || 1);
    var grp = Math.max(0, parseFloat(grpEl.value) || 0);
    var mod = Math.max(0, parseFloat(modEl.value) || 0);
    var comp = Math.max(0, parseFloat(compEl.value) || 0);
    var reqIn = Math.max(0, parseFloat(reqInEl.value) || 0);
    var reqOut = Math.max(0, parseFloat(reqOutEl.value) || 0);

    var rmbPerQuota = rmb / quota;
    var usedQuota = grp * mod * (reqIn + reqOut * comp) / 500000;
    var reqRmb = usedQuota * rmbPerQuota;
    var inPer1mRmb = grp * mod * 2 * rmbPerQuota;
    var outPer1mRmb = inPer1mRmb * comp;

    outRate.textContent = "¥" + rmbPerQuota.toFixed(2) + " / 额度";
    outQuota.textContent = usedQuota.toFixed(4) + " 额度";
    outCost.textContent = fmtMoney(reqRmb);
    outPer1m.textContent = "输入 " + fmtMoney(inPer1mRmb) + " · 输出 " + fmtMoney(outPer1mRmb);
  }

  [rmbEl, quotaEl, grpEl, modEl, compEl, reqInEl, reqOutEl].forEach(function(el) {
    el.addEventListener("input", updateMultiplierCalc);
  });
  updateMultiplierCalc();
})();
</script>`;

  return `<!doctype html>
<html lang="zh-CN"><head>
  <meta charset="utf-8" />
  <meta http-equiv="content-language" content="zh-CN" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escape(title)}</title>
  <meta name="description" content="${escape(description)}" />
  <meta name="keywords" content="API中转站费用计算器,中转站倍率换算,AI API成本计算,new-api计费计算器,Claude API费用,GPT API费用" />
  <meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1" />
  <meta name="theme-color" content="#ffffff" />
  <meta property="og:type" content="website" />
  <meta property="og:locale" content="zh_CN" />
  <meta property="og:site_name" content="中转站指南" />
  <meta property="og:title" content="${escape(title)}" />
  <meta property="og:description" content="${escape(description)}" />
  <meta property="og:url" content="${canonical}" />
  <meta property="og:image" content="${ORIGIN}/assets/og-image.png" />
  <meta name="twitter:card" content="summary_large_image" />
  <link rel="canonical" href="${canonical}" />
  <link rel="alternate" hreflang="zh-CN" href="${canonical}" />
  <link rel="alternate" hreflang="x-default" href="${canonical}" />
  <link rel="icon" href="/assets/favicon.svg" type="image/svg+xml" />
  <link rel="stylesheet" href="/assets/styles.min.css" />
  <script type="application/ld+json">${jsonLd}</script>
  ${analytics}
</head><body data-generated-at="${built.iso}">
  <a class="skip-link" href="#main">跳到主要内容</a>
  <header class="site-header"><div class="header-inner"><a class="brand" href="/"><span class="brand-mark">API</span><span>中转站指南</span></a><nav class="site-nav" aria-label="主要导航"><a href="/#ranking">站点清单</a><a href="/models/">模型比价</a><a href="/calculator/" aria-current="page">费用计算器</a><a href="/#price">倍率与充值</a><a href="/directory/">完整目录 ↗</a></nav></div></header>
  <main id="main">
    <nav class="breadcrumbs" aria-label="面包屑"><a href="/">中转站指南</a><span aria-hidden="true">/</span><span aria-current="page">费用与倍率计算器</span></nav>
    <section class="hero">
      <p class="eyebrow">API COST CALCULATOR · ${catalog.length} MODELS · ${escape((generatedAt || built.day).slice(0, 10))}</p>
      <h1>AI API 中转站<br /><span>费用与倍率计算器</span></h1>
      <p class="hero-copy">把模型单价、Prompt Caching 缓存命中率和 new-api 充值倍率放进同一张表里算清楚。左侧按 ${catalog.length} 个模型公开报价直接估算月费，右侧按面板参数反算真实人民币单价。</p>
    </section>

    <section class="calc-layout" aria-label="交互式费用与倍率计算器">
      <div class="calc-card" id="model-cost-calc">
        <p class="section-kicker">01 / 月度成本估算</p>
        <h2>按模型真实报价算月费</h2>
        <p class="calc-sub">缓存命中部分按常规输入价的 10% 估算，便于衡量编程与长会话场景的真实支出。</p>
        <div class="calc-preset-row" aria-label="常见用量场景预设">
          <button type="button" class="calc-preset" data-preset data-in="5" data-out="1" data-cache="20">轻度对话（5M/1M）</button>
          <button type="button" class="calc-preset" data-preset data-in="30" data-out="3" data-cache="75">重度写代码（30M/3M·75%缓存）</button>
          <button type="button" class="calc-preset" data-preset data-in="100" data-out="12" data-cache="80">团队 Agent（100M/12M·80%缓存）</button>
        </div>
        <div class="calc-form">
          <div class="calc-field calc-field--full">
            <label for="calc-model">选择模型（共 ${catalog.length} 个实测模型）</label>
            <select id="calc-model">${modelOptions}</select>
          </div>
          <div class="calc-field">
            <label for="calc-input-m">月输入用量（百万 tokens）</label>
            <input id="calc-input-m" type="number" min="0" step="1" value="${defaultInputM}" />
          </div>
          <div class="calc-field">
            <label for="calc-output-m">月输出用量（百万 tokens）</label>
            <input id="calc-output-m" type="number" min="0" step="0.5" value="${defaultOutputM}" />
          </div>
          <div class="calc-field calc-field--full">
            <label for="calc-cache-pct">Prompt Cache 命中率：<strong id="calc-cache-val">${defaultCachePct}%</strong></label>
            <input id="calc-cache-pct" type="range" min="0" max="95" step="5" value="${defaultCachePct}" />
          </div>
        </div>
        <dl class="calc-kpis">
          <div class="calc-kpi calc-kpi--accent"><dt>最低通道月费</dt><dd id="kpi-min">${money(minMonthly)}</dd><small>最低公开报价估算</small></div>
          <div class="calc-kpi"><dt>中位通道月费</dt><dd id="kpi-med">${money(medMonthly)}</dd><small>主流稳定分组参考</small></div>
          <div class="calc-kpi"><dt>中位与最低月差价</dt><dd id="kpi-diff">${money(monthlyDiff)}</dd><small>按真实公开报价差额</small></div>
          <div class="calc-kpi"><dt>对比样本</dt><dd id="kpi-count">${defaultModel.offerCount} 条 / ${defaultModel.siteCount} 家</dd><small>公开报价快照</small></div>
        </dl>
      </div>

      <div class="calc-card" id="multiplier-calc">
        <p class="section-kicker">02 / NEW-API 倍率换算</p>
        <h2>把充值折扣与倍率折成人民币</h2>
        <p class="calc-sub">对应常见 new-api 口径（500,000 quota = 1 系统美元，模型倍率 1 = $2/1M 输入）。</p>
        <div class="calc-form">
          <div class="calc-field">
            <label for="m-rmb">实付人民币（¥）</label>
            <input id="m-rmb" type="number" min="0" step="1" value="70" />
          </div>
          <div class="calc-field">
            <label for="m-quota">到账站内额度（$）</label>
            <input id="m-quota" type="number" min="0.01" step="1" value="10" />
          </div>
          <div class="calc-field">
            <label for="m-group">分组倍率</label>
            <input id="m-group" type="number" min="0" step="0.1" value="0.5" />
          </div>
          <div class="calc-field">
            <label for="m-model">模型倍率</label>
            <input id="m-model" type="number" min="0" step="0.1" value="1" />
          </div>
          <div class="calc-field">
            <label for="m-comp">补全（输出）倍率</label>
            <input id="m-comp" type="number" min="0" step="0.5" value="5" />
          </div>
          <div class="calc-field">
            <label for="m-req-in">单次输入 tokens</label>
            <input id="m-req-in" type="number" min="0" step="1000" value="100000" />
          </div>
          <div class="calc-field calc-field--full">
            <label for="m-req-out">单次输出 tokens</label>
            <input id="m-req-out" type="number" min="0" step="500" value="10000" />
          </div>
        </div>
        <dl class="calc-kpis">
          <div class="calc-kpi calc-kpi--accent"><dt>本次请求真实成本</dt><dd id="m-out-cost">¥1.05</dd><small>人民币实付</small></div>
          <div class="calc-kpi"><dt>折合人民币汇率</dt><dd id="m-out-rate">¥7.00 / 额度</dd><small>实付 ÷ 到账额度</small></div>
          <div class="calc-kpi"><dt>消耗站内额度</dt><dd id="m-out-quota">0.1500 额度</dd><small>后台账单扣减值</small></div>
          <div class="calc-kpi"><dt>折合每百万 tokens</dt><dd id="m-out-1m">输入 ¥7.00 · 输出 ¥35.00</dd><small>不含缓存折扣</small></div>
        </dl>
      </div>
    </section>

    <section class="content-section" id="channel-compare">
      <div class="section-heading">
        <div>
          <p class="section-kicker">LIVE SNAPSHOT</p>
          <h2 id="calc-offers-heading">${escape(defaultModel.name)} 实测通道月费对照（前 ${defaultModel.offers.length} 条）</h2>
        </div>
        <p>切换上方模型或修改用量，下表即时重算各通道月度花费。低价通道常对应福利组或逆向池，生产调用请同时核对 7 天平均延迟与稳定性。</p>
      </div>
      <div class="table-scroll">
        <table>
          <thead><tr><th>站点</th><th>分组 / 通道</th><th>输入 ¥/1M</th><th>输出 ¥/1M</th><th>约为官方</th><th>7 天延迟</th><th>估算月费</th></tr></thead>
          <tbody id="calc-offers-body">${ssrRows}</tbody>
        </table>
      </div>
      <p class="calc-footer-link"><a id="calc-model-link" href="/models/${escape(defaultModel.slug)}/">查看 ${escape(defaultModel.name)} 完整 ${defaultModel.offerCount} 条通道报价 →</a> · <a href="/models/">查看全部 ${catalog.length} 个模型比价 →</a></p>
    </section>

    <section class="content-section" id="faq">
      <div class="section-heading"><div><p class="section-kicker">FAQ</p><h2>费用与倍率常见问题</h2></div><p>下单前核对这四点，避免被「表面低倍率」误导。</p></div>
      <div class="faq-list">${CALC_FAQ.map(([q, a]) => `<details class="faq-item"><summary>${escape(q)}</summary><div class="faq-answer"><p>${escape(a)}</p></div></details>`).join("")}</div>
    </section>
  </main>
  <footer class="site-footer"><div class="footer-inner"><div><a class="brand" href="/"><span class="brand-mark">API</span><span>中转站指南</span></a><p>API 中转站费用估算、模型比价与选站指南 · 报价请以站点账单页为准。</p></div><a href="#main">返回顶部 ↑</a></div></footer>
  <script type="application/json" id="calc-data">${embeddedData}</script>
  ${script}
</body></html>`;
}
