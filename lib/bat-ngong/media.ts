import { readFile } from "node:fs/promises";
import { join } from "node:path";

const files = new Map<string, string>([
  ["index.html", "text/html; charset=utf-8"],
  ...["1", "2", "cell3", "an", "normal", "gun", "acid", "chief", "boss", "bot",
    "znormal", "zgun", "zacid", "zchief", "zboss"].map((x): [string, string] => [x + ".webp", "image/webp"]),
  ...["score", "roar"].map((x): [string, string] => [x + ".mp3", "audio/mpeg"]),
  ...[1, 2, 3, 4].map((n): [string, string] => ["toon" + n + ".mp4", "video/mp4"]),
]);

export type Access = "guest" | "denied" | "member";

export async function sendGameFile(file: string, range: string | null, access: Access) {
  const headers = new Headers({
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    "Cross-Origin-Resource-Policy": "same-origin",
    "X-Robots-Tag": "noindex",
    Vary: "Cookie",
  });
  if (access === "guest" && file === "index.html") {
    headers.set("Location", "/login");
    return new Response(null, { status: 307, headers });
  }
  if (access !== "member") {
    return new Response(null, { status: access === "guest" ? 401 : 403, headers });
  }
  const type = files.get(file);
  if (!type) return new Response(null, { status: 404, headers });
  const bytes = await readFile(join(process.cwd(), "game-media", "bat-ngong", file));
  const total = bytes.byteLength;
  headers.set("Content-Type", type);
  if (type.startsWith("video/") || type.startsWith("audio/")) {
    headers.set("Accept-Ranges", "bytes");
    const part = range?.match(/^bytes=(\d*)-(\d*)$/);
    if (part && (part[1] || part[2])) {
      const first = part[1] ? Number(part[1]) : Math.max(0, total - Number(part[2]));
      const last = part[1] && part[2] ? Math.min(total - 1, Number(part[2])) : total - 1;
      if (first > last) {
        headers.set("Content-Range", "bytes */" + total);
        return new Response(null, { status: 416, headers });
      }
      headers.set("Content-Range", "bytes " + first + "-" + last + "/" + total);
      headers.set("Content-Length", String(last - first + 1));
      return new Response(new Uint8Array(bytes.subarray(first, last + 1)), { status: 206, headers });
    }
  }
  headers.set("Content-Length", String(total));
  return new Response(new Uint8Array(bytes), { headers });
}
