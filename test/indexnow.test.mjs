import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { submitIndexNow } from "../scripts/submit-indexnow.mjs";

const host = "apizhongzhuanzhan.github.io";
const key = "60c5cf51aba74b05ad54d28dc67efe28";
const keyLocation = `https://${host}/${key}.txt`;
const keyFile = await readFile(new URL(`../${key}.txt`, import.meta.url), "utf8");

for (const status of [200, 202, 429]) {
  test(`IndexNow submits only the eight site pages and handles HTTP ${status}`, async () => {
    const calls = [];
    const result = submitIndexNow(async (url, options) => {
      calls.push(url);
      if (url === keyLocation) return new Response(keyFile);
      assert.equal(options.method, "POST");
      const payload = JSON.parse(options.body);
      const paths = ["/", ...["codex", "gpt", "qwen", "kimi", "gemini", "glm", "claude"].map((name) => `/${name}-zhongzhuanzhan/`)];
      assert.deepEqual(payload, { host, key, keyLocation, urlList: paths.map((p) => `https://${host}${p}`) });
      return new Response(null, { status });
    });
    if (status === 429) await assert.rejects(result, /HTTP 429/);
    else assert.match(await result, /submitted 8 URLs/);
    assert.deepEqual(calls, [keyLocation, "https://api.indexnow.org/indexnow"]);
  });
}

test("an unavailable or incorrect live key prevents submission", async () => {
  for (const response of [new Response(keyFile, { status: 404 }), new Response("wrong key")]) {
    const calls = [];
    await assert.rejects(submitIndexNow(async (url) => { calls.push(url); return response; }), /no URLs submitted/);
    assert.deepEqual(calls, [keyLocation]);
  }
});
