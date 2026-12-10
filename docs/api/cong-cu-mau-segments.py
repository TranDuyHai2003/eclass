"""
Công cụ mẫu: gửi phân đoạn video (và nối câu trong đề với đoạn) lên một bài học trên teacherduc.me.

  TDK_API_KEY=tdk_... python3 cong-cu-mau-segments.py <lessonId> segments.json [map.json]

segments.json: { "videoSource": "LECTURE", "segments": [ { "startSec": 1393, "endSec": 1710, "title": "...",
                 "exampleLatex": "...", "summary": "...", "tags": ["..."], "difficulty": "vừa" }, ... ] }
map.json:      { "map": [ { "question": 7, "segmentIndex": 2 }, { "section": 2, "index": 1, "segmentIndex": 5 } ] }

Chạy lại = thay toàn bộ đoạn của video đó (đoạn không đổi nội dung giữ nguyên, không phải tính lại).
"""
import json
import os
import sys

import requests

API = os.environ.get("TDK_API_URL", "https://teacherduc.me/api/v1")
HEADERS = {"Authorization": f"Bearer {os.environ.get('TDK_API_KEY', '')}"}


def put(path, body):
    r = requests.put(f"{API}{path}", json=body, headers=HEADERS, timeout=120)
    if r.status_code >= 400:
        print("LỖI:", r.status_code, r.json().get("error"))
        sys.exit(1)
    return r.json()


def main():
    if len(sys.argv) < 3:
        print(__doc__)
        sys.exit(1)
    lesson_id, seg_file = sys.argv[1], sys.argv[2]
    with open(seg_file, encoding="utf-8") as f:
        body = json.load(f)
    res = put(f"/lessons/{lesson_id}/segments", body)
    print(f"Đã lưu {len(res['segments'])} đoạn ({res['videoSource']}), {res['created']} đoạn mới — "
          f"https://teacherduc.me/watch/{lesson_id}" + ("?v=homework" if res["videoSource"] == "HOMEWORK" else ""))
    if len(sys.argv) > 3:
        with open(sys.argv[3], encoding="utf-8") as f:
            m = put(f"/lessons/{lesson_id}/test-video-map", json.load(f))
        for row in m["map"]:
            print(f"  câu {row['question']} → {row['videoSource']} {row['startSec']}s: {row['title']}")


if __name__ == "__main__":
    main()
