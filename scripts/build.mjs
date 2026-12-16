import { mkdir, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { renderHomepage } from "./homepage.mjs";
import { downloadSources } from "./sync-extra-data.mjs";
import { DETAILS_PATH, LEADERBOARDS_PATH, loadLeaderboards, renderModelIndex, renderModelPage } from "./models.mjs";
import { renderCalculatorPage } from "./calculator.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DATA_PATH = path.join(ROOT, "data.json");
const PAGE_ROOT = path.join(ROOT, "page");
const STYLES_PATH = path.join(ROOT, "assets", "styles.css");
const MINIFIED_STYLES_PATH = path.join(ROOT, "assets", "styles.min.css");
const SOURCE_PATH = process.env.DATA_SOURCE_PATH || "";
const ORIGIN = "https://apizhongzhuanzhan.github.io";
const TOUTIAO_HOME = `<meta name="bytedance-verification-code" content="rKjd+3okWydmAmu7HNNb" /><script>(function(){var el=document.createElement("script");el.src="https://lf1-cdn-tos.bytegoofy.com/goofy/ttzz/push.js?82a4f441e85849027714cb60815d8029063309368b7a241317c5df7afe147134853ffe74c66bb3836c41bb5b2651528019d1c501ebd3301f5e2290626f5b53d078c8250527fa0dfd9783a026ff3cf719";el.id="ttzz";var s=document.getElementsByTagName("script")[0];s.parentNode.insertBefore(el,s);})(window)</script>`;
const BAIDU_TONGJI_SCRIPT = [
  "<script>",
  "var _hmt = _hmt || [];",
  "(function() {",
  "  var hm = document.createElement(\"script\");",
  "  hm.src = \"https://hm.baidu.com/hm.js?1e0e6340f21d079321ccb3c3ba8a8d3e\";",
  "  var s = document.getElementsByTagName(\"script\")[0];",
  "  s.parentNode.insertBefore(hm, s);",
  "})();",
  "</script>",
].join("\n");
const MAX_SITES = 400;
const PAGE_SIZE = 50;
const SHOULD_SYNC = process.argv.includes("--sync");
const number = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 1 });

const TOPICS = [
  {
    slug: "gpt-zhongzhuanzhan",
    label: "GPT 中转站",
    short: "GPT / OpenAI",
    terms: ["gpt", "openai", "chatgpt"],
    description: "为对话、代码或多模态应用选择 GPT 中转站时，标注 OpenAI 兼容不代表支持所有接口。按公开排名比较候选站点的模型覆盖、在线率和延迟，再按接入指南核对具体模型版本、上下文长度、Responses API、工具调用与结构化输出。价格部分说明如何把充值比例、输入输出单价和缓存费用换算成一次请求的实际扣费。",
    intro: "GPT 中转站通常提供 OpenAI 兼容接口，适合对话、代码、结构化输出、工具调用与多模态任务。除了模型名，还要确认具体版本、上下文长度、Responses API、缓存和工具调用是否完整。",
  },
  {
    slug: "claude-zhongzhuanzhan",
    label: "Claude 中转站",
    short: "Claude / Anthropic",
    terms: ["claude", "anthropic"],
    description: "为长文本、代码或多轮 Agent 任务挑选 Claude 中转站时，先核对客户端使用原生协议还是兼容接口，再确认模型 ID 实际映射到哪个版本。专题按公开排名列出相关线路的在线率、延迟和模型覆盖；接入指南说明试用时应关注工具调用、Prompt Caching 和长输出稳定性，并用实际请求核对缓存读写与最终扣费。",
    intro: "Claude 中转站常用于长文本、代码和 Agent 任务。选择时应确认原生协议或兼容层差异，并重点测试 Prompt Caching、工具调用、长输出稳定性和具体模型映射。",
  },
  {
    slug: "codex-zhongzhuanzhan",
    label: "Codex 中转站",
    short: "Codex",
    terms: ["codex"],
    description: "给 Codex 选编程线路，除了响应快慢，还要看它能否在同一代码仓库里连续调用工具、复用上下文，并在请求出错后恢复。专题按公开排名列出相关中转站，方便对照模型、在线率和延迟。接入指南建议用自己的仓库跑一轮真实任务，记录首字时间、完成耗时和实际扣费；团队使用前还可按并发需求核对服务分组，设置用量上限与备用线路。",
    intro: "Codex 中转站面向编程 Agent 与仓库任务。选择时重点体验工具调用、上下文缓存、并发和错误恢复，按客户端需要的接口能力选择线路。",
  },
  {
    slug: "gemini-zhongzhuanzhan",
    label: "Gemini 中转站",
    short: "Gemini / Google",
    terms: ["gemini", "google"],
    description: "用 Gemini 分析图片、文件或长文档，选站时要先区分 Google 原生接口与 OpenAI 兼容接口。专题按公开排名整理相关中转站的模型覆盖、在线率和响应延迟，并说明试用时如何核对模型版本、文件输入、工具调用和安全过滤。价格比较以真实请求为准，把输入输出费用、缓存读写和分组倍率算在一起，再决定项目用哪条线路。",
    intro: "Gemini 中转站常用于多模态、长上下文、代码和文档处理。需要区分原生接口与 OpenAI 兼容接口，并分别测试图片、文件、工具调用、安全过滤和模型版本。",
  },
  {
    slug: "glm-zhongzhuanzhan",
    label: "GLM 中转站",
    short: "GLM / 智谱",
    terms: ["glm", "智谱"],
    description: "选择智谱 GLM 中转站时，具体型号决定能否处理图片、调用工具或返回应用需要的结构化输出。专题按公开排名展示相关站点的模型覆盖、在线率与响应延迟，方便先筛选候选线路，再用真实任务核对上下文限制和流式响应。计费与接入问答解释如何按充值比例、模型和分组倍率复算扣费，以及团队上线前怎样配置独立密钥、用量限额和备用线路。",
    intro: "GLM 中转站主要提供智谱系列模型的统一 API 接入。应确认具体型号、工具调用、结构化输出、视觉能力和上下文限制。",
  },
  {
    slug: "qwen-zhongzhuanzhan",
    label: "Qwen 中转站",
    short: "Qwen / 通义千问",
    terms: ["qwen", "通义", "千问", "阿里云"],
    description: "通义千问不同尺寸的模型适合不同任务：写代码、读图片或处理音频，不能只看线路上是否标有 Qwen。专题汇集相关 API 中转站的公开资料，可对比模型覆盖、在线率和响应延迟，再按项目需要核对模型版本、上下文长度、工具调用与兼容协议。接入指南还说明如何用真实输入比较完成效果，并把缓存读写、输入输出和分组倍率算进单次费用。",
    intro: "Qwen 中转站覆盖通义千问文本、代码和多模态模型。选择时要区分不同尺寸与用途，确认上下文、视觉或音频能力、工具调用和兼容协议。",
  },
  {
    slug: "kimi-zhongzhuanzhan",
    label: "Kimi 中转站",
    short: "Kimi / 月之暗面",
    terms: ["kimi", "moonshot", "月之暗面"],
    description: "用 Kimi 读中文长文档或做多轮问答，先核对具体模型能接收哪些文件、能保留多少上下文，再看线路是否支持所需的工具调用。这里按公开排名整理相关 API 中转站的模型覆盖、在线率和延迟，方便选出适合试用的站点。接入指南建议用同一份文档记录首字时间、完整耗时和实际扣费，比较充值比例与缓存计费，而不只看标价。",
    intro: "Kimi 中转站常用于中文长文本、文件处理和对话场景。按模型版本、上下文长度、文件能力、工具调用和费用选择适合任务的线路。",
  },
];

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function safeUrl(value) {
  try {
    const url = new URL(String(value || ""));
    return ["http:", "https:"].includes(url.protocol) ? url.href : "";
  } catch {
    return "";
  }
}

function finite(value) {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function booleanOrNull(value) {
  return typeof value === "boolean" ? value : null;
}

function validDate(value) {
  const text = String(value || "").trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : "";
}

function normalizeSite(site, index) {
  const models = Array.isArray(site.models) ? site.models.map(String).map((item) => item.trim()).filter(Boolean) : [];
  const payments = Array.isArray(site.paymentMethods) ? site.paymentMethods.map(String).map((item) => item.trim()).filter(Boolean) : [];
  return {
    sourceRank: Math.max(1, Math.round(finite(site.sourceRank ?? site.rank) || index + 1)),
    name: String(site.name || "未命名站点").trim(),
    url: safeUrl(site.url),
    description: String(site.description || "").trim(),
    establishedDate: validDate(site.establishedDate),
    modelCount: Math.max(0, Math.round(finite(site.modelCount) ?? models.length)),
    models: [...new Set(models)].slice(0, 24),
    uptime: finite(site.uptime),
    latencyMs: finite(site.latencyMs),
    userRating: finite(site.userRating),
    ratingCount: Math.max(0, Math.round(finite(site.ratingCount) || 0)),
    paymentMethods: [...new Set(payments)].slice(0, 12),
    supportsRefund: booleanOrNull(site.supportsRefund),
    supportsInvoice: booleanOrNull(site.supportsInvoice),
  };
}

function validatePayload(payload) {
  if (!payload || typeof payload !== "object" || !Array.isArray(payload.sites) || !payload.sites.length) {
    throw new Error("data.json 缺少非空 sites 数组");
  }
  payload.sites.forEach((site, index) => {
    if (!site || typeof site !== "object" || !String(site.name || "").trim()) throw new Error(`第 ${index + 1} 条缺少名称`);
    if (!safeUrl(site.url)) throw new Error(`第 ${index + 1} 条链接无效`);
  });
}

async function atomicWrite(target, content) {
  await mkdir(path.dirname(target), { recursive: true });
  const temporary = `${target}.tmp`;
  await writeFile(temporary, content, "utf8");
  await rename(temporary, target);
}

function shanghaiParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  return Object.fromEntries(parts.map((part) => [part.type, part.value]));
}

function buildTime(date = new Date()) {
  const part = shanghaiParts(date);
  const day = `${part.year}-${part.month}-${part.day}`;
  return {
    day,
    iso: `${day}T${part.hour}:${part.minute}:${part.second}+08:00`,
    visible: `${part.year} 年 ${part.month} 月 ${part.day} 日 ${part.hour}:${part.minute}（北京时间）`,
  };
}

function prepareSites(rawSites) {
  return rawSites
    .map(normalizeSite)
    .sort((a, b) => a.sourceRank - b.sourceRank)
    .slice(0, MAX_SITES)
    .map((site, index) => ({ ...site, rank: index + 1 }));
}

async function syncData() {
  // A local directory fixture keeps the existing price files and never uses a key.
  const [incoming, boards, details] = SOURCE_PATH
    ? [JSON.parse(await readFile(path.resolve(SOURCE_PATH), "utf8"))]
    : await downloadSources(process.env.EXPORT_DATA_API_KEY);
  validatePayload(incoming);
  if (!SOURCE_PATH) {
    if (!validDate(incoming.updatedDate)) throw new Error("站点目录日期无效");
    // CI starts without a private copy; cache only the timestamp of the last verified build.
    const baseline = process.env.RANKING_BASELINE;
    if (baseline) {
      let previous;
      try {
        previous = await readFile(baseline, "utf8");
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
      }
      if (previous && Date.parse(incoming.generatedAt) < Date.parse(previous)) throw new Error("拒绝旧快照");
      await writeFile(baseline, new Date(incoming.generatedAt).toISOString());
    }
    for (const file of [DATA_PATH, LEADERBOARDS_PATH, DETAILS_PATH]) {
      try {
        const current = JSON.parse(await readFile(file, "utf8"));
        if (incoming.updatedDate < current.sourceUpdatedDate || Date.parse(incoming.generatedAt) < Date.parse(current.generatedAt)) {
          throw new Error(`拒绝旧快照：${path.basename(file)}`);
        }
      } catch (error) {
        if (error?.code !== "ENOENT") throw error;
      }
    }
  }
  const sites = incoming.sites.map(normalizeSite).sort((a, b) => a.sourceRank - b.sourceRank).slice(0, MAX_SITES);
  const snapshot = {
    source: "禾维 AI",
    generatedAt: incoming.generatedAt,
    sourceUpdatedDate: validDate(incoming.updatedDate),
    syncedAt: new Date().toISOString(),
    maxItems: MAX_SITES,
    sites,
  };
  if (!SOURCE_PATH) {
    await atomicWrite(LEADERBOARDS_PATH, `${JSON.stringify(boards)}\n`);
    await atomicWrite(DETAILS_PATH, `${JSON.stringify(details)}\n`);
  }
  await atomicWrite(DATA_PATH, `${JSON.stringify(snapshot, null, 2)}\n`);
}

function formatDate(value) {
  if (!value) return "未注明";
  const [year, month, day] = value.split("-");
  return `${year}.${month}.${day}`;
}

function formatUptime(value) {
  return value === null ? "—" : `${number.format(value)}%`;
}

function formatLatency(value) {
  if (value === null) return "—";
  return value >= 1000 ? `${number.format(value / 1000)} 秒` : `${Math.round(value)} 毫秒`;
}

function policy(value) {
  return value === true ? "支持" : value === false ? "不支持" : "—";
}

function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function stats(sites) {
  const uptimes = sites.map((site) => site.uptime).filter((value) => value !== null);
  const latencies = sites.map((site) => site.latencyMs).filter((value) => value !== null);
  const models = sites.map((site) => site.modelCount).filter((value) => value > 0);
  const ratings = sites.filter((site) => site.ratingCount > 0 && site.userRating !== null).map((site) => site.userRating);
  return {
    uptime: { value: median(uptimes), sample: uptimes.length },
    latency: { value: median(latencies), sample: latencies.length },
    models: { value: median(models), sample: models.length },
    rating: { value: median(ratings), sample: ratings.length },
  };
}

function descriptionSummary(text, limit = 130) {
  const compact = String(text || "").replace(/\s+/g, " ").trim();
  return compact.length > limit ? `${compact.slice(0, limit).trim()}…` : compact;
}

function fullDescription(text) {
  return String(text || "").split(/\n\s*\n|\n+/).map((part) => part.trim()).filter(Boolean)
    .map((part) => `<p>${escapeHtml(part)}</p>`).join("");
}

function renderChips(items) {
  if (!items.length) return '<span class="chip">模型 —</span>';
  return items.slice(0, 8).map((item) => `<span class="chip">${escapeHtml(item)}</span>`).join("");
}

function renderStation(site) {
  const scoreClass = site.uptime === null ? "score-unknown" : site.uptime >= 99 ? "score-good" : "score-mid";
  const description = site.description ? `<p class="station-description">${escapeHtml(descriptionSummary(site.description))}</p>` : '<p class="station-description">模型、价格与服务详情见站点资料页。</p>';
  const details = site.description.length > 130 ? `<details class="ranking-rules"><summary><span class="rules-title">查看完整公开简介</span></summary><div class="rules-body">${fullDescription(site.description)}</div></details>` : "";
  return `<article class="station-card" id="rank-${site.rank}" data-station-card aria-labelledby="station-${site.rank}">
    <span class="rank-number" aria-label="推荐顺序第 ${site.rank} 名">${site.rank}</span>
    <div class="station-main">
      <div class="station-head"><h3 id="station-${site.rank}"><a href="${escapeHtml(site.url)}" target="_blank" rel="nofollow noopener" referrerpolicy="origin">${escapeHtml(site.name)}</a></h3><span class="station-date">收录日期 ${escapeHtml(formatDate(site.establishedDate))}</span></div>
      ${description}
      <div class="station-meta"><span>延迟 <strong>${formatLatency(site.latencyMs)}</strong></span><span>模型 <strong>${site.modelCount} 个</strong></span><span>评价 <strong>${site.userRating !== null && site.ratingCount ? `${number.format(site.userRating)}/5 · ${site.ratingCount} 条` : "暂无"}</strong></span></div>
      <div class="chips">${renderChips(site.models)}</div>
      <div class="station-actions"><a class="detail-link" href="${escapeHtml(site.url)}" target="_blank" rel="nofollow noopener" referrerpolicy="origin">查看公开资料</a><span class="policy">退款：${policy(site.supportsRefund)} · 发票：${policy(site.supportsInvoice)}</span><span class="policy">支付：${escapeHtml(site.paymentMethods.join(" / ") || "—")}</span></div>
      ${details}
    </div>
    <div class="station-score ${scoreClass}"><strong>${formatUptime(site.uptime)}</strong><span>公开在线率</span></div>
  </article>`;
}

function pagePath(page) {
  return page === 1 ? "/directory/" : `/page/${page}/`;
}

function renderPagination(current, total) {
  const links = [];
  links.push(current > 1 ? `<a class="page-link" href="${pagePath(current - 1)}">上一页</a>` : '<span class="page-link is-disabled">上一页</span>');
  for (let page = 1; page <= total; page += 1) {
    links.push(page === current ? `<span class="page-link is-current" aria-current="page">${page}</span>` : `<a class="page-link" href="${pagePath(page)}" aria-label="前往第 ${page} 页">${page}</a>`);
  }
  links.push(current < total ? `<a class="page-link" href="${pagePath(current + 1)}">下一页</a>` : '<span class="page-link is-disabled">下一页</span>');
  return `<nav class="pagination" aria-label="排行榜分页">${links.join("")}</nav>`;
}

function topicMatches(site, topic) {
  const searchable = [site.name, site.description, ...site.models].join(" ").toLowerCase();
  return topic.terms.some((term) => searchable.includes(term.toLowerCase()));
}

function renderTopics(allSites) {
  return `<section class="content-section" id="topics" aria-labelledby="topics-title">
    <div class="section-heading"><div><p class="section-kicker">07 / 按模型选择</p><h2 id="topics-title">你需要哪种模型？</h2></div><p>GPT中转站、Gemini中转站和GLM中转站的接口能力各有差异。按下面的用途与接入要点选择模型，再查看对应的推荐站点。</p></div>
    <div class="topic-grid">${TOPICS.map((topic) => {
      const count = allSites.filter((site) => topicMatches(site, topic)).length;
      return `<a class="topic-card" href="/${topic.slug}/"><small>${escapeHtml(topic.short)}</small><h3>${escapeHtml(topic.label)}</h3><p>${escapeHtml(topic.intro)}</p><strong>${count} 家相关站点 →</strong></a>`;
    }).join("")}</div>
  </section>`;
}

function objectiveSummary(site) {
  const parts = [`推荐顺序第 ${site.rank}`];
  if (site.uptime !== null) parts.push(`公开在线率 ${formatUptime(site.uptime)}`);
  if (site.latencyMs !== null) parts.push(`平均延迟 ${formatLatency(site.latencyMs)}`);
  parts.push(`收录模型 ${site.modelCount} 个`);
  return `${parts.join("；")}。`;
}

function jsonLdForPage({ page, canonical, title, description, sites, allSites, built }) {
  const breadcrumb = [{ "@type": "ListItem", position: 1, name: "中转站指南", item: `${ORIGIN}/` }, { "@type": "ListItem", position: 2, name: `完整目录第 ${page} 页`, item: canonical }];
  const graph = [
    { "@type": "WebSite", "@id": `${ORIGIN}/#website`, url: `${ORIGIN}/`, name: "中转站指南", inLanguage: "zh-CN" },
    { "@type": "CollectionPage", "@id": `${canonical}#webpage`, url: canonical, name: title, description, inLanguage: "zh-CN", dateModified: built.iso, isPartOf: { "@id": `${ORIGIN}/#website` }, breadcrumb: { "@id": `${canonical}#breadcrumb` }, mainEntity: { "@id": `${canonical}#ranking` } },
    { "@type": "BreadcrumbList", "@id": `${canonical}#breadcrumb`, itemListElement: breadcrumb },
    { "@type": "ItemList", "@id": `${canonical}#ranking`, name: `AI API 中转站推荐列表第 ${page} 页`, numberOfItems: allSites.length, itemListOrder: "https://schema.org/ItemListOrderAscending", itemListElement: sites.map((site) => ({ "@type": "ListItem", position: site.rank, item: { "@type": "Service", name: site.name, url: site.url, description: objectiveSummary(site), serviceType: "AI API 中转服务" } })) },
  ];
  return JSON.stringify({ "@context": "https://schema.org", "@graph": graph }).replaceAll("<", "\\u003c");
}

function renderPage({ page, totalPages, sites, allSites, built }) {
  const root = page === 1 ? ".." : "../..";
  const canonical = `${ORIGIN}${pagePath(page)}`;
  const first = sites[0].rank;
  const last = sites.at(-1).rank;
  const title = `API中转站完整目录第 ${page} 页｜第 ${first}–${last} 名`;
  const description = `API中转站完整目录第 ${page} 页，展示原始排名第 ${first}–${last} 名的 AI API 中转站公开在线率、延迟、模型和服务信息，共收录 ${allSites.length} 家。`;
  const relations = { previous: page > 1 ? `${ORIGIN}${pagePath(page - 1)}` : "", next: page < totalPages ? `${ORIGIN}${pagePath(page + 1)}` : "" };
  const pageStats = stats(sites);
  const jsonLd = jsonLdForPage({ page, canonical, title, description, sites, allSites, built });
  return `<!doctype html>
<html lang="zh-CN"><head>
  <meta charset="utf-8" />
  <meta http-equiv="content-language" content="zh-CN" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}" />
  <meta name="keywords" content="中转站指南,API 中转站排名,中转站推荐,AI API 中转站,OpenAI 中转站,Claude 中转站,Gemini 中转站,Codex 中转站" />
  <meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1" />
  <meta name="author" content="中转站指南" />
  <meta name="theme-color" content="#ffffff" />
  <meta property="og:type" content="website" /><meta property="og:locale" content="zh_CN" /><meta property="og:site_name" content="中转站指南" />
  <meta property="og:title" content="${escapeHtml(title)}" /><meta property="og:description" content="${escapeHtml(description)}" /><meta property="og:url" content="${canonical}" /><meta property="og:image" content="${ORIGIN}/assets/og-image.png" /><meta property="og:image:width" content="1200" /><meta property="og:image:height" content="630" /><meta property="og:image:alt" content="中转站指南榜" />
  <meta name="twitter:card" content="summary_large_image" /><meta name="twitter:title" content="${escapeHtml(title)}" /><meta name="twitter:description" content="${escapeHtml(description)}" /><meta name="twitter:image" content="${ORIGIN}/assets/og-image.png" />
  <link rel="canonical" href="${canonical}" /><link rel="alternate" hreflang="zh-CN" href="${canonical}" /><link rel="alternate" hreflang="x-default" href="${canonical}" />
  ${relations.previous ? `<link rel="prev" href="${relations.previous}" />` : ""}${relations.next ? `<link rel="next" href="${relations.next}" />` : ""}
  <link rel="icon" href="${root}/assets/favicon.svg" type="image/svg+xml" /><link rel="stylesheet" href="${root}/assets/styles.min.css" />
  <script type="application/ld+json">${jsonLd}</script>
  ${BAIDU_TONGJI_SCRIPT}
</head><body data-generated-at="${built.iso}">
  <a class="skip-link" href="#main">跳到主要内容</a>
  <header class="site-header"><div class="header-inner"><a class="brand" href="/" aria-label="中转站指南首页"><span class="brand-mark">API</span><span>中转站指南</span></a><nav class="site-nav" aria-label="主要导航"><a href="/#ranking">精选清单</a><a href="/models/">模型比价</a><a href="/calculator/">费用计算器</a><a href="/#topics">模型指南</a><a href="/#faq">常见问题</a></nav></div></header>
  <main id="main">
    <nav class="breadcrumbs" aria-label="面包屑"><a href="/">中转站指南</a><span aria-hidden="true">/</span><span aria-current="page">完整目录第 ${page} 页</span></nav>
    <section class="hero"><p class="eyebrow">AI API DIRECTORY / ${allSites.length} SITES</p><h1>API中转站完整目录<br /><span>第 ${page} 页</span></h1><p class="hero-copy">按原始排名展示API中转站。在线率、响应速度、模型覆盖和服务政策集中对比，方便选择日常使用与项目接入的服务。</p><ul class="hero-meta"><li>本次更新 <time datetime="${built.iso}">${built.visible}</time></li><li>共 ${allSites.length} 家 · 本页 ${sites.length} 家</li><li><a href="/#guide">阅读完整选站指南 →</a></li></ul></section>
    <section id="ranking" aria-labelledby="ranking-title"><div class="ranking-toolbar"><div><p class="section-kicker">DIRECTORY / ${String(page).padStart(2, "0")}</p><h2 id="ranking-title">AI API 中转站推荐列表</h2><p>当前显示第 ${first}–${last} 名，共 ${allSites.length} 家</p></div><div class="search-box"><label for="station-search">筛选当前页（显示 <span data-visible-count>${sites.length}</span> 家）</label><input id="station-search" type="search" inputmode="search" autocomplete="off" placeholder="输入站点名、模型或支付方式" data-station-search /></div></div>
      <p class="ranking-note">按所需模型、响应速度与服务条件筛选。需要退款、发票或对公支付时，可直接查看每家站点对应的信息。</p>
      <section class="page-analysis" aria-label="本页数据概览"><h3>本页数据概览</h3><dl class="analysis-grid"><div><dt>在线率中位数</dt><dd>${pageStats.uptime.value === null ? "暂无" : formatUptime(pageStats.uptime.value)}</dd><small>有效样本 ${pageStats.uptime.sample}/${sites.length}</small></div><div><dt>延迟中位数</dt><dd>${pageStats.latency.value === null ? "暂无" : formatLatency(pageStats.latency.value)}</dd><small>有效样本 ${pageStats.latency.sample}/${sites.length}</small></div><div><dt>模型数量中位数</dt><dd>${pageStats.models.value === null ? "暂无" : `${number.format(pageStats.models.value)} 个`}</dd><small>有效样本 ${pageStats.models.sample}/${sites.length}</small></div><div><dt>评分中位数</dt><dd>${pageStats.rating.value === null ? "暂无" : `${number.format(pageStats.rating.value)} / 5`}</dd><small>有效样本 ${pageStats.rating.sample}/${sites.length}</small></div></dl></section>
      <div class="station-list">${sites.map(renderStation).join("")}</div><div class="search-empty" data-search-empty role="status">当前页没有匹配结果，请尝试更短的关键词。</div>${renderPagination(page, totalPages)}
    </section>
    <section class="continue-card"><h2>选好模型，开始接入</h2><p>回到首页查看上游来源、倍率与充值、缓存计费、模型用途、选择方法和常见问题。</p><a href="/#guide">阅读完整选择指南 →</a></section>
  </main>
  <footer class="site-footer"><div class="footer-inner"><div><a class="brand" href="/">中转站指南</a><p>API中转站推荐、模型对比与接入指南，每天自动更新两次。</p></div><a href="#main">返回顶部 ↑</a></div></footer>
  <script src="${root}/assets/site.js" defer></script>
</body></html>`;
}

function topicFaq(topic) {
  return [
    [`${topic.label}应该怎么选？`, `按所需模型、接口和预算选择站点，接入后体验流式输出、工具调用与上下文。用真实任务比较响应速度、完成效果和最终扣费。`],
    [`${topic.label}价格怎样比较？`, "统一换算人民币充值比例、输入价格、输出价格、缓存读写、模型倍率和用户分组倍率，再复算一条实际请求。"],
    [`${topic.label}可以直接用于生产环境吗？`, "生产项目按并发、数据处理与服务要求选择分组，配置独立密钥、用量限额和备用线路。团队接入时一并查看日志设置、服务条款和对接支持。"],
  ];
}

function renderTopicPage({ topic, matches, allSites, built }) {
  const shown = matches.slice(0, PAGE_SIZE);
  const canonical = `${ORIGIN}/${topic.slug}/`;
  const title = `${topic.label}推荐｜${matches.length} 家站点的在线率、延迟与退款发票对比`;
  const description = topic.description;
  const topicStats = stats(matches);
  const faq = topicFaq(topic);
  const jsonLd = JSON.stringify({ "@context": "https://schema.org", "@graph": [
    { "@type": "CollectionPage", "@id": `${canonical}#webpage`, url: canonical, name: title, description, inLanguage: "zh-CN", dateModified: built.iso, mainEntity: { "@id": `${canonical}#ranking` } },
    { "@type": "BreadcrumbList", "@id": `${canonical}#breadcrumb`, itemListElement: [{ "@type": "ListItem", position: 1, name: "中转站指南", item: `${ORIGIN}/` }, { "@type": "ListItem", position: 2, name: topic.label, item: canonical }] },
    { "@type": "ItemList", "@id": `${canonical}#ranking`, name: `${topic.label}推荐列表`, numberOfItems: matches.length, itemListElement: shown.map((site, index) => ({ "@type": "ListItem", position: index + 1, item: { "@type": "Service", name: site.name, url: site.url, description: objectiveSummary(site) } })) },
    { "@type": "FAQPage", mainEntity: faq.map(([question, answer]) => ({ "@type": "Question", name: question, acceptedAnswer: { "@type": "Answer", text: answer } })) },
  ] }).replaceAll("<", "\\u003c");
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8" /><meta http-equiv="content-language" content="zh-CN" /><meta name="viewport" content="width=device-width, initial-scale=1" /><title>${escapeHtml(title)}</title><meta name="description" content="${escapeHtml(description)}" /><meta name="keywords" content="${escapeHtml(topic.label)},${escapeHtml(topic.short)},中转站指南,API 中转站排名" /><meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1" /><meta name="theme-color" content="#ffffff" /><meta property="og:type" content="website" /><meta property="og:locale" content="zh_CN" /><meta property="og:site_name" content="中转站指南" /><meta property="og:title" content="${escapeHtml(title)}" /><meta property="og:description" content="${escapeHtml(description)}" /><meta property="og:url" content="${canonical}" /><meta property="og:image" content="${ORIGIN}/assets/og-image.png" /><meta name="twitter:card" content="summary_large_image" /><link rel="canonical" href="${canonical}" /><link rel="alternate" hreflang="zh-CN" href="${canonical}" /><link rel="alternate" hreflang="x-default" href="${canonical}" /><link rel="icon" href="../assets/favicon.svg" type="image/svg+xml" /><link rel="stylesheet" href="../assets/styles.min.css" /><script type="application/ld+json">${jsonLd}</script>${BAIDU_TONGJI_SCRIPT}</head><body data-generated-at="${built.iso}"><a class="skip-link" href="#main">跳到主要内容</a><header class="site-header"><div class="header-inner"><a class="brand" href="../"><span class="brand-mark">API</span><span>中转站指南</span></a><nav class="site-nav" aria-label="主要导航"><a href="../#ranking">排行榜</a><a href="../models/">模型比价</a><a href="../calculator/">费用计算器</a><a href="../#topics">模型专题</a><a href="#faq">常见问题</a></nav></div></header><main id="main"><nav class="breadcrumbs" aria-label="面包屑"><a href="../">中转站指南</a><span aria-hidden="true">/</span><span aria-current="page">${escapeHtml(topic.label)}</span></nav><section class="hero topic-hero"><p class="eyebrow">MODEL DIRECTORY · ${escapeHtml(topic.short)}</p><h1>${escapeHtml(topic.label)}<br /><span>推荐与对比</span></h1><p class="hero-copy topic-intro">${escapeHtml(topic.intro)}</p><ul class="hero-meta"><li>${matches.length} 家相关站点</li><li>展示前 ${shown.length} 家</li><li>更新 <time datetime="${built.iso}">${built.visible}</time></li></ul></section><dl class="topic-highlight"><div><dt>相关站点</dt><dd>${matches.length} 家</dd></div><div><dt>在线率中位数</dt><dd>${topicStats.uptime.value === null ? "暂无" : formatUptime(topicStats.uptime.value)}</dd></div><div><dt>延迟中位数</dt><dd>${topicStats.latency.value === null ? "暂无" : formatLatency(topicStats.latency.value)}</dd></div><div><dt>模型数量中位数</dt><dd>${topicStats.models.value === null ? "暂无" : `${number.format(topicStats.models.value)} 个`}</dd></div></dl><section aria-labelledby="topic-ranking-title"><div class="ranking-toolbar"><div><p class="section-kicker">MODEL RANKING</p><h2 id="topic-ranking-title">${escapeHtml(topic.label)}推荐站点</h2><p>按综合排名展示相关站点，集中比较模型、响应速度与服务政策。</p></div><div class="search-box"><label for="station-search">筛选当前专题（显示 <span data-visible-count>${shown.length}</span> 家）</label><input id="station-search" type="search" placeholder="输入站点名或模型" data-station-search /></div></div><p class="ranking-note">按完整模型名和接口选择线路，编程场景重点看缓存与工具调用，文档和多模态场景重点看上下文与输入能力。</p><div class="station-list">${shown.map(renderStation).join("")}</div><div class="search-empty" data-search-empty>当前专题没有匹配结果。</div></section><section class="content-section editorial"><h2>选择 ${escapeHtml(topic.label)} 的接入要点</h2><div class="editorial-body"><h3>核对协议和模型映射</h3><p>${escapeHtml(topic.intro)} 根据客户端使用的协议查看流式响应、工具调用、缓存与模型 ID，接入配置更清楚。</p><h3>用真实任务体验</h3><p>使用真实文档、代码仓库或多轮 Agent 任务，记录首字时间、完整耗时、任务完成情况和单次扣费。按自己的常用时段体验，找到速度与成本合适的分组。</p><h3>管理项目配置与备用线路</h3><p>把接口地址、模型映射和密钥集中管理，给项目配置用量限额和备用线路。团队项目按数据处理、并发与服务要求选择分组，后续维护更方便。</p></div></section><section class="content-section" id="faq"><div class="section-heading"><div><p class="section-kicker">FAQ</p><h2>${escapeHtml(topic.label)}常见问题</h2></div><p>从模型选择、价格比较到项目接入，下面是常用的操作方法。</p></div><div class="faq-list">${faq.map(([question, answer]) => `<details class="faq-item"><summary>${escapeHtml(question)}</summary><div class="faq-answer"><p>${escapeHtml(answer)}</p></div></details>`).join("")}</div></section>${renderTopics(allSites)}</main><footer class="site-footer"><div class="footer-inner"><div><a class="brand" href="../"><span class="brand-mark">API</span><span>中转站指南</span></a><p>API中转站推荐、模型对比与接入指南，每天自动更新两次。</p></div><a href="#main">返回顶部 ↑</a></div></footer><script src="../assets/site.js" defer></script></body></html>`;
}

function minifyHtml(html) {
  return `${html.split("\n").map((line) => line.trim()).filter(Boolean).join("").replace(/>\s+</g, "><")}\n`;
}

function minifyCss(css) {
  const strings = [];
  const protectedCss = css.replace(/(["'])(?:\\.|(?!\1)[^\\])*\1/g, (match) => {
    const token = `___CSS_STRING_${strings.length}___`;
    strings.push(match);
    return token;
  });
  let minified = protectedCss.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\s+/g, " ").replace(/\s*([{}:;,])\s*/g, "$1").replace(/;}/g, "}").trim();
  strings.forEach((value, index) => { minified = minified.replace(`___CSS_STRING_${index}___`, value); });
  return `${minified}\n`;
}

function renderSitemap(totalPages, built, extraUrls = []) {
  const urls = [`${ORIGIN}/`, ...Array.from({ length: totalPages }, (_, index) => `${ORIGIN}${pagePath(index + 1)}`), ...TOPICS.map((topic) => `${ORIGIN}/${topic.slug}/`), ...extraUrls];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((url, index) => `  <url><loc>${url}</loc><lastmod>${built.day}</lastmod><changefreq>daily</changefreq><priority>${index === 0 ? "1.0" : index < totalPages ? "0.8" : "0.9"}</priority></url>`).join("\n")}\n</urlset>\n`;
}

async function cleanOldPages(totalPages) {
  let entries = [];
  try { entries = await readdir(PAGE_ROOT, { withFileTypes: true }); } catch (error) { if (error?.code !== "ENOENT") throw error; }
  await Promise.all(entries.filter((entry) => entry.isDirectory() && /^\d+$/.test(entry.name) && Number(entry.name) > totalPages).map((entry) => rm(path.join(PAGE_ROOT, entry.name), { recursive: true, force: true })));
}

function renderLlmsTxt({ sites, built, modelSlugs, models }) {
  const topModels = modelSlugs.slice(0, 12).map((slug) => `- [${models[slug]?.name || slug} 报价对比](${ORIGIN}/models/${slug}/)`).join("\n");
  return `# 中转站指南（apizhongzhuanzhan.github.io）

> AI API 中转站推荐清单、${modelSlugs.length} 个模型公开报价对比与在线费用/倍率计算器（更新日期：${built.day}）。

## 核心入口
- [首页：Top 20 精选清单与选站计费指南](${ORIGIN}/)
- [费用与倍率计算器：${modelSlugs.length} 个模型月费估算与 new-api 倍率换算](${ORIGIN}/calculator/)
- [模型比价总表：按人民币/百万 Tokens 对比公开报价](${ORIGIN}/models/)
- [完整目录：共收录 ${sites.length} 家 AI API 中转站](${ORIGIN}/directory/)

## 按模型专题
${TOPICS.map((topic) => `- [${topic.label}](${ORIGIN}/${topic.slug}/): ${topic.intro}`).join("\n")}

## 热门模型实时报价
${topModels}
`;
}

async function cleanOldModels(validSlugs) {
  const modelsRoot = path.join(ROOT, "models");
  let entries = [];
  try { entries = await readdir(modelsRoot, { withFileTypes: true }); } catch (error) { if (error?.code !== "ENOENT") throw error; }
  await Promise.all(
    entries
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith(".") && !validSlugs.has(entry.name))
      .map((entry) => rm(path.join(modelsRoot, entry.name), { recursive: true, force: true })),
  );
}

async function build() {
  if (SHOULD_SYNC) await syncData();
  const payload = JSON.parse(await readFile(DATA_PATH, "utf8"));
  validatePayload(payload);
  const built = buildTime();
  const sites = prepareSites(payload.sites);
  const totalPages = Math.ceil(sites.length / PAGE_SIZE);
  const leaderboards = await loadLeaderboards();
  const pricedModels = Object.fromEntries(
    Object.entries(leaderboards.models || {}).filter(([, model]) =>
      (model.offers || []).some((offer) => Number.isFinite(offer.price?.input) && Number.isFinite(offer.price?.output)),
    ),
  );
  const modelSlugs = Object.keys(pricedModels);
  await cleanOldPages(totalPages);
  await cleanOldModels(new Set(modelSlugs));
  await atomicWrite(MINIFIED_STYLES_PATH, minifyCss(await readFile(STYLES_PATH, "utf8")));
  await atomicWrite(path.join(ROOT, "index.html"), minifyHtml(renderHomepage({ allSites: sites, built, topicsHtml: renderTopics(sites), pricedModelCount: modelSlugs.length, analytics: TOUTIAO_HOME + BAIDU_TONGJI_SCRIPT })));
  for (let page = 1; page <= totalPages; page += 1) {
    const pageSites = sites.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
    const target = page === 1 ? path.join(ROOT, "directory", "index.html") : path.join(PAGE_ROOT, String(page), "index.html");
    await atomicWrite(target, minifyHtml(renderPage({ page, totalPages, sites: pageSites, allSites: sites, built })));
  }
  for (const topic of TOPICS) {
    const matches = sites.filter((site) => topicMatches(site, topic));
    await atomicWrite(path.join(ROOT, topic.slug, "index.html"), minifyHtml(renderTopicPage({ topic, matches, allSites: sites, built })));
  }
  // Per-model price pages & interactive cost calculator built from priced models only.
  const extraUrls = [`${ORIGIN}/calculator/`];
  await atomicWrite(
    path.join(ROOT, "calculator", "index.html"),
    minifyHtml(renderCalculatorPage({ models: pricedModels, generatedAt: leaderboards.generatedAt, bySiteModel: leaderboards.bySiteModel, built, analytics: BAIDU_TONGJI_SCRIPT })),
  );
  if (modelSlugs.length) {
    await atomicWrite(path.join(ROOT, "models", "index.html"), minifyHtml(renderModelIndex({ models: pricedModels, generatedAt: leaderboards.generatedAt, bySiteModel: leaderboards.bySiteModel, analytics: BAIDU_TONGJI_SCRIPT })));
    extraUrls.push(`${ORIGIN}/models/`);
    for (const slug of modelSlugs) {
      await atomicWrite(path.join(ROOT, "models", slug, "index.html"), minifyHtml(renderModelPage({ slug, model: pricedModels[slug], generatedAt: leaderboards.generatedAt, bySiteModel: leaderboards.bySiteModel, analytics: BAIDU_TONGJI_SCRIPT })));
      extraUrls.push(`${ORIGIN}/models/${slug}/`);
    }
  }
  await atomicWrite(path.join(ROOT, "llms.txt"), renderLlmsTxt({ sites, built, modelSlugs, models: pricedModels }));
  await atomicWrite(path.join(ROOT, "sitemap.xml"), renderSitemap(totalPages, built, extraUrls));
  process.stdout.write(`已生成完整指南首页、费用计算器、${totalPages} 个静态分页、${TOPICS.length} 个模型专题、${modelSlugs.length} 个模型报价页，共 ${sites.length} 家；页面时间 ${built.visible}\n`);
}

await build();
