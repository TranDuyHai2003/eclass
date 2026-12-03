"""
Công cụ mẫu: đăng hàng loạt bài giảng lên teacherduc.me từ file CSV.

Cách dùng:
  1. Cài Python 3 và thư viện requests:   pip install requests
  2. Điền file bai-giang.csv (mở bằng Excel, lưu dạng CSV UTF-8) với các cột:
       khoa, chuong, ten_bai, link_youtube, mo_ta, co_btvn, hoc_thu
     - khoa:  tên khoá học (đúng như trên web, không phân biệt hoa thường)
     - chuong: tên chương; chưa có thì công cụ tự tạo chương mới (hiện ngay với học sinh;
               muốn tạo ở chế độ ẩn thì đặt thêm biến môi trường TDK_AN_CHUONG=1)
     - co_btvn / hoc_thu: "x" hoặc "có" = bật, để trống = tắt
  3. Đặt mã API vào biến môi trường rồi chạy:
       Windows:  set TDK_API_KEY=tdk_...   &&  python cong-cu-mau.py bai-giang.csv
       Mac/Linux: TDK_API_KEY=tdk_... python3 cong-cu-mau.py bai-giang.csv
     Thêm --thu để chạy thử (chỉ in ra, không đăng).

Chạy lại nhiều lần an toàn: bài đã có (trùng tên trong cùng chương) thì bỏ qua.
"""
import csv
import os
import sys

import requests

API = os.environ.get("TDK_API_URL", "https://teacherduc.me/api/v1")
KEY = os.environ.get("TDK_API_KEY", "")
DRY = "--thu" in sys.argv
HIDE_NEW_CHAPTERS = os.environ.get("TDK_AN_CHUONG") == "1"


def call(method, path, body=None):
    r = requests.request(method, f"{API}{path}", json=body, timeout=30,
                         headers={"Authorization": f"Bearer {KEY}"})
    data = r.json() if r.content else {}
    if r.status_code >= 400:
        raise RuntimeError(f"{method} {path} → {r.status_code}: {data.get('error')}")
    return data


def yes(v):
    return (v or "").strip().lower() in ("x", "có", "co", "1", "true", "yes")


def main():
    files = [a for a in sys.argv[1:] if not a.startswith("--")]
    if not KEY or not files:
        print(__doc__)
        sys.exit(1)

    courses = call("GET", "/courses")["courses"]
    by_title = {c["title"].strip().lower(): c for c in courses}
    print("Khoá được phép:", ", ".join(c["title"] for c in courses))

    with open(files[0], encoding="utf-8-sig", newline="") as f:
        rows = list(csv.DictReader(f))

    lesson_cache = {}  # chapterId → tên các bài đã có
    for i, row in enumerate(rows, start=2):
        course = by_title.get((row.get("khoa") or "").strip().lower())
        if not course:
            print(f"Dòng {i}: không thấy khoá '{row.get('khoa')}' — bỏ qua")
            continue
        chap_title = (row.get("chuong") or "").strip()
        chapter = next((c for c in course["chapters"] if c["title"].strip().lower() == chap_title.lower()), None)
        if not chapter:
            if DRY:
                print(f"Dòng {i}: [thử] sẽ tạo chương '{chap_title}'")
                continue
            chapter = call("POST", "/chapters", {"courseId": course["id"], "title": chap_title, "hidden": HIDE_NEW_CHAPTERS})["chapter"]
            course["chapters"].append(chapter)
            print(f"Dòng {i}: tạo chương '{chap_title}'" + (" (đang ẩn)" if HIDE_NEW_CHAPTERS else ""))

        if chapter["id"] not in lesson_cache:
            lessons = call("GET", f"/chapters/{chapter['id']}/lessons")["lessons"]
            lesson_cache[chapter["id"]] = {l["title"].strip().lower() for l in lessons}
        title = (row.get("ten_bai") or "").strip()
        if title.lower() in lesson_cache[chapter["id"]]:
            print(f"Dòng {i}: bài '{title}' đã có — bỏ qua")
            continue

        body = {
            "chapterId": chapter["id"],
            "title": title,
            "videoUrl": (row.get("link_youtube") or "").strip() or None,
            "description": (row.get("mo_ta") or "").strip() or None,
            "hasHomework": yes(row.get("co_btvn")),
            "isFree": yes(row.get("hoc_thu")),
        }
        body = {k: v for k, v in body.items() if v is not None}
        if DRY:
            print(f"Dòng {i}: [thử] sẽ đăng '{title}' vào '{chapter['title']}'")
            continue
        try:
            lesson = call("POST", "/lessons", body)["lesson"]
            lesson_cache[chapter["id"]].add(title.lower())
            print(f"Dòng {i}: đã đăng '{title}' → https://teacherduc.me/watch/{lesson['id']}")
        except RuntimeError as e:
            print(f"Dòng {i}: LỖI {e}")


if __name__ == "__main__":
    main()
