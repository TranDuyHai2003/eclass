import { test } from "node:test";
import { strict as assert } from "node:assert";
import { sendGameFile } from "../lib/bat-ngong/media";

test("Bắt Ngỗng redirects guests and requires membership on every media response", async () => {
  const entry = await sendGameFile("index.html", null, "guest");
  assert.equal(entry.status, 307);
  assert.equal(entry.headers.get("location"), "/login");
  for (const file of ["toon2.mp4", "score.mp3", "an.webp"]) {
    assert.equal((await sendGameFile(file, "bytes=0-1", "guest")).status, 401);
    assert.equal((await sendGameFile(file, null, "denied")).status, 403);
  }
  assert.equal((await sendGameFile("index.html", null, "denied")).status, 403);
  assert.equal((await sendGameFile("missing", null, "member")).status, 404);
});

test("Bắt Ngỗng serves its page and seekable clips without a shared cache", async () => {
  const page = await sendGameFile("index.html", null, "member");
  assert.equal(page.status, 200);
  assert.match(await page.text(), /BẮT /);
  const video = await sendGameFile("toon2.mp4", "bytes=0-99", "member");
  assert.equal(video.status, 206);
  assert.equal((await video.arrayBuffer()).byteLength, 100);
  assert.match(video.headers.get("cache-control") || "", /private, no-store/);
  assert.equal((await sendGameFile("toon2.mp4", "bytes=999999999-", "member")).status, 416);
});
