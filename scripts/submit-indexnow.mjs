import { pathToFileURL } from "node:url";

const host = "apizhongzhuanzhan.github.io";
const origin = `https://${host}`;
const key = "60c5cf51aba74b05ad54d28dc67efe28";
const keyLocation = `${origin}/${key}.txt`;
const topics = ["codex", "gpt", "qwen", "kimi", "gemini", "glm", "claude"];
const urlList = [`${origin}/`, ...topics.map((topic) => `${origin}/${topic}-zhongzhuanzhan/`)];

export async function submitIndexNow(request = fetch) {
  const verification = await request(keyLocation, { redirect: "error", signal: AbortSignal.timeout(30000) });
  if (verification.status !== 200 || await verification.text() !== key) {
    throw new Error(`Live ownership key did not verify (HTTP ${verification.status}); no URLs submitted`);
  }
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
