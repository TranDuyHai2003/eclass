#!/usr/bin/env node
/**
 * Nhập ngân hàng câu trắc nghiệm cho game Pháo Đài Pha Lê (PLAN GĐ 2).
 *
 *   node scripts/phao-dai-import-bank.mjs <file.json|file.js> <tên> [--dry]
 *
 * Đọc file của thầy (JSON, hoặc JS kiểu `const questions = [...]` / `module.exports = [...]` / `export default [...]`,
 * chạy trong hộp cát không có require / mạng / file), chuẩn hoá tên trường, kiểm từng câu (4 phương án khác nhau,
 * đáp án, lớp, KaTeX dựng được), in báo cáo rồi ghi lib/phao-dai/bank/<tên>.json. Câu lỗi không được ghi.
 * Sau đó thêm `import <tên> from "./bank/<tên>.json"` vào FILES trong lib/phao-dai/bank.ts.
 *
 * Tên trường nhận được (không phân biệt hoa thường):
 *   đề:        stem | question | content | de | cau_hoi | noi_dung
 *   phương án: options | choices | answers | phuong_an  (mảng 4) — hoặc 4 trường A, B, C, D
 *   đáp án:    answer | correct | key | dap_an  — chỉ số 0..3, chữ "A".."D", hoặc đúng chữ của phương án
 *   lớp:       grade | lop | class        chủ đề: topic | chu_de | chapter | chuong   (+ topicName / ten_chu_de)
 *   lời giải:  explain | explanation | solution | loi_giai | huong_dan
 *   mã câu:    id | ma | code  (thiếu thì tự đặt <tên>-<số thứ tự>)
 * Trường chung cho cả file (khi câu không có): --grade=12 --topic="Hàm số"
 */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import katex from "katex";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const args = process.argv.slice(2);
const flags = Object.fromEntries(
  args.filter((a) => a.startsWith("--")).map((a) => {
    const [k, ...v] = a.slice(2).split("=");
    return [k, v.length ? v.join("=") : true];
  }),
);
const [input, name] = args.filter((a) => !a.startsWith("--"));

if (!input || !name || !/^[a-z0-9-]+$/.test(name)) {
  console.error("Cách dùng: node scripts/phao-dai-import-bank.mjs <file.json|file.js> <tên-viết-thường> [--dry] [--grade=12] [--topic=\"Hàm số\"]");
  process.exit(2);
}

// ───────── Đọc file ─────────

function readQuestions(file) {
  const text = fs.readFileSync(file, "utf8").replace(/^﻿/, "");
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    // JS: chạy trong hộp cát, chỉ lấy giá trị trả ra
    const code = text
      .replace(/^\s*export\s+default\s+/m, "module.exports = ")
      .replace(/^\s*export\s+(const|let|var)\s+/gm, "$1 ");
    const sandbox = { module: { exports: {} }, exports: {} };
    vm.createContext(sandbox);
    const tail = "\n;(typeof questions !== 'undefined' ? questions : typeof QUESTIONS !== 'undefined' ? QUESTIONS : typeof data !== 'undefined' ? data : module.exports)";
    data = new vm.Script(code + tail, { filename: path.basename(file) }).runInContext(sandbox, { timeout: 2000 });
  }
  if (Array.isArray(data)) return data;
  for (const k of ["questions", "data", "items", "cau_hoi"]) if (Array.isArray(data?.[k])) return data[k];
  throw new Error("Không tìm thấy mảng câu hỏi (cần mảng, hoặc { questions: [...] }).");
}

// ───────── Chuẩn hoá ─────────

const lower = (o) => Object.fromEntries(Object.entries(o ?? {}).map(([k, v]) => [k.toLowerCase(), v]));
const first = (o, keys) => keys.map((k) => o[k]).find((v) => v !== undefined && v !== null && v !== "");
const str = (v) => (v === undefined || v === null ? "" : String(v)).trim();

function slugify(s) {
  return str(s)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Bỏ "A." / "A)" / "(A)" ở đầu phương án nếu file ghi kèm */
const stripLabel = (o, i) => str(o).replace(new RegExp(`^\\(?${"ABCD"[i]}[.):]\\s*`, "i"), "");

function normalize(raw, i) {
  const o = lower(raw);
  let options = first(o, ["options", "choices", "answers", "phuong_an", "phuongan"]);
  if (!Array.isArray(options)) options = ["a", "b", "c", "d"].map((k) => o[k]).filter((v) => v !== undefined);
  options = options.map(stripLabel);

  let answer = first(o, ["answer", "correct", "key", "dap_an", "dapan", "answer_index"]);
  if (typeof answer === "string") {
    const a = answer.trim();
    const byText = options.findIndex((x) => x.replace(/\s+/g, "") === a.replace(/^\(?[A-D][.):]\s*/i, "").replace(/\s+/g, ""));
    // chuỗi: chữ A..D → vị trí; trùng chữ phương án → phương án đó (đáp án "2" của câu 1+1 là phương án "2", không phải vị trí 2)
    if (/^[A-Da-d]$/.test(a)) answer = "ABCD".indexOf(a.toUpperCase());
    else if (byText >= 0) answer = byText;
    else if (/^[0-3]$/.test(a)) answer = Number(a);
    else answer = -1;
  }

  const topicName = str(first(o, ["topicname", "topic_name", "ten_chu_de", "chu_de", "topic", "chapter", "chuong"]) ?? flags.topic);
  const topicRaw = str(first(o, ["topic", "chu_de", "chapter", "chuong"]) ?? flags.topic);
  return {
    id: str(first(o, ["id", "ma", "code"])) || `${name}-${i + 1}`,
    grade: Number(first(o, ["grade", "lop", "class"]) ?? flags.grade),
    topic: slugify(topicRaw),
    topicName,
    stem: str(first(o, ["stem", "question", "content", "de", "cau_hoi", "noi_dung"])),
    options,
    answer,
    explain: str(first(o, ["explain", "explanation", "solution", "loi_giai", "huong_dan"])),
  };
}

// ───────── Kiểm (giống bankQuestionErrors trong lib/phao-dai/bank.ts + KaTeX) ─────────

function mathErrors(text) {
  const e = [];
  if ((text.match(/\$/g) ?? []).length % 2) e.push("lệch dấu $");
  for (const m of text.matchAll(/\$([^$]+)\$/g)) {
    try {
      katex.renderToString(m[1], { throwOnError: true });
    } catch (err) {
      e.push(`KaTeX lỗi ở $${m[1]}$: ${String(err.message).split("\n")[0]}`);
    }
  }
  return e;
}

function errors(q) {
  const e = [];
  if (![10, 11, 12].includes(q.grade)) e.push("lớp phải là 10, 11 hoặc 12 (thêm --grade=… nếu cả file cùng lớp)");
  if (!q.topic) e.push("thiếu chủ đề (thêm --topic=… nếu cả file cùng chủ đề)");
  if (!q.stem) e.push("thiếu đề");
  if (q.options.length !== 4) e.push(`cần đúng 4 phương án (đang có ${q.options.length})`);
  else {
    if (q.options.some((x) => !x)) e.push("có phương án rỗng");
    if (new Set(q.options.map((x) => x.replace(/\s+/g, ""))).size !== 4) e.push("có phương án trùng nhau");
  }
  if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer > 3) e.push("không đọc được đáp án (0..3, A..D hoặc chữ của phương án)");
  for (const [where, t] of [["đề", q.stem], ...q.options.map((x, i) => [`phương án ${"ABCD"[i]}`, x]), ["lời giải", q.explain]]) {
    for (const m of mathErrors(t)) e.push(`${where}: ${m}`);
  }
  return e;
}

// ───────── Chạy ─────────

let raw;
try {
  raw = readQuestions(path.resolve(input));
} catch (err) {
  console.error(`Không đọc được ${input}: ${err.message}`);
  process.exit(1);
}

const good = [];
const bad = [];
const ids = new Set();
raw.forEach((r, i) => {
  const q = normalize(r, i);
  const e = errors(q);
  if (ids.has(q.id)) e.push(`trùng mã câu ${q.id}`);
  if (e.length) bad.push({ n: i + 1, id: q.id, e });
  else {
    ids.add(q.id);
    good.push(q);
  }
});

const byTopic = new Map();
for (const q of good) byTopic.set(`${q.grade}·${q.topicName}`, (byTopic.get(`${q.grade}·${q.topicName}`) ?? 0) + 1);

console.log(`\nĐọc ${raw.length} câu từ ${input}: ${good.length} hợp lệ, ${bad.length} lỗi.\n`);
console.log("Theo chủ đề:");
for (const [k, n] of [...byTopic].sort()) console.log(`  lớp ${k.replace("·", " · ")}: ${n} câu`);
if (bad.length) {
  console.log("\nCâu lỗi (không ghi):");
  for (const b of bad) console.log(`  #${b.n} (${b.id}): ${b.e.join("; ")}`);
}
const noExplain = good.filter((q) => !q.explain).length;
if (noExplain) console.log(`\nLưu ý: ${noExplain} câu chưa có lời giải (vẫn dùng được, học sinh chỉ thấy đáp án).`);

if (flags.dry) {
  console.log("\n--dry: không ghi file.");
} else if (good.length) {
  const out = path.join(ROOT, "lib/phao-dai/bank", `${name}.json`);
  const file = { source: name, name: flags.title ?? name, note: `Nhập từ ${path.basename(input)} ngày ${new Date().toISOString().slice(0, 10)}`, questions: good };
  fs.writeFileSync(out, JSON.stringify(file, null, 2) + "\n");
  console.log(`\nĐã ghi ${path.relative(ROOT, out)}. Thêm vào FILES trong lib/phao-dai/bank.ts:`);
  console.log(`  import ${name.replace(/-(.)/g, (_, c) => c.toUpperCase())} from "./bank/${name}.json";`);
}
process.exit(bad.length && !good.length ? 1 : 0);
