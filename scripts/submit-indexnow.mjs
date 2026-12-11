import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const host = "apizhongzhuanzhan.github.io";
const origin = `https://${host}`;
const key = "60c5cf51aba74b05ad54d28dc67efe28";
const keyLocation = `${origin}/${key}.txt`;

export async function loadSitemapUrls() {
  const xml = await readFile(path.join(ROOT, "sitemap.xml"), "utf8");
  const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].trim());
  if (!urls.length || !urls.every((url) => url.startsWith(`${origin}/`))) {
    throw new Error("sitemap.xml contains no valid canonical URLs");
  }
  return urls;
}

export async function submitIndexNow(request = fetch) {
  const verification = await request(keyLocation, { redirect: "error", signal: AbortSignal.timeout(30000) });
  if (verification.status !== 200 || (await verification.text()).trim() !== key) {
    throw new Error(`Live ownership key did not verify (HTTP ${verification.status}); no URLs submitted`);
  }
  const urlList = await loadSitemapUrls();
  const response = await request("https://api.indexnow.org/indexnow", {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(30000),
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify({ host, key, keyLocation, urlList }),
  });
  if (![200, 202].includes(response.status)) throw new Error(`IndexNow rejected submission: HTTP ${response.status}`);
  return `IndexNow HTTP ${response.status}: submitted ${urlList.length} URLs for ${host}`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(await submitIndexNow());
}
