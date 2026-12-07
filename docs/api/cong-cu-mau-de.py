"""
Công cụ mẫu: đưa một đề (PDF + ma trận đáp án) lên một bài học trên teacherduc.me — không cần mở trình duyệt.

  TDK_API_KEY=tdk_... python3 cong-cu-mau-de.py <lessonId> De-08.pdf [Loi-giai-08.pdf]

Sửa phần DAP_AN bên dưới cho đúng đề. Chạy lại = cập nhật đề (bài làm cũ của học sinh được chấm lại theo đáp án mới).
"""
import os
import sys

import requests

API = os.environ.get("TDK_API_URL", "https://teacherduc.me/api/v1")
HEADERS = {"Authorization": f"Bearer {os.environ.get('TDK_API_KEY', '')}"}

# Đề 22 câu theo cấu trúc mới: 12 trắc nghiệm (0,25đ) + 4 đúng sai (1đ, 4 ý) + 6 trả lời ngắn (0,5đ)
DAP_AN = {
    "trac_nghiem": "ABCDABCDABCD",                       # 12 câu
    "dung_sai": ["TFTF", "TTFF", "FTFT", "TTTF"],         # 4 câu, mỗi câu 4 ý (T = đúng, F = sai)
    "tra_loi_ngan": ["12", "0,5", "520/519,62", "-3", "4,5", "100"],
}


def upload_pdf(path):
    with open(path, "rb") as f:
        r = requests.put(f"{API}/files", params={"fileName": os.path.basename(path)}, data=f.read(),
                         headers={**HEADERS, "Content-Type": "application/pdf"}, timeout=120)
    r.raise_for_status()
    return r.json()["url"]


def sections():
    return [
        {"name": "Phần I: Trắc nghiệm", "questions": [
            {"type": "MULTIPLE_CHOICE", "correctAnswer": a, "points": 0.25} for a in DAP_AN["trac_nghiem"]]},
        {"name": "Phần II: Đúng sai", "questions": [
            {"type": "MULTIPLE_CHOICE_GROUP", "points": 1, "subQuestions": [{"correctAnswer": c} for c in s]}
            for s in DAP_AN["dung_sai"]]},
        {"name": "Phần III: Trả lời ngắn", "questions": [
            {"type": "SHORT_ANSWER", "correctAnswer": a, "points": 0.5} for a in DAP_AN["tra_loi_ngan"]]},
    ]


def main():
    if len(sys.argv) < 3:
        print(__doc__)
        sys.exit(1)
    lesson_id, de_pdf = sys.argv[1], sys.argv[2]
    body = {"pdfUrl": upload_pdf(de_pdf), "title": os.path.splitext(os.path.basename(de_pdf))[0],
            "duration": 90, "type": "HOMEWORK", "sections": sections()}
    if len(sys.argv) > 3:
        body["explanation"] = upload_pdf(sys.argv[3])
    r = requests.put(f"{API}/lessons/{lesson_id}/test", json=body, headers=HEADERS, timeout=120)
    if r.status_code >= 400:
        print("LỖI:", r.status_code, r.json().get("error"))
        sys.exit(1)
    t = r.json()["test"]
    n = sum(len(s["questions"]) for s in t["sections"])
    print(f"Đã lưu đề '{t['title']}' ({n} câu) cho bài https://teacherduc.me/watch/{lesson_id}"
          + (" — đã chấm lại bài làm cũ" if r.json().get("regraded") else ""))


if __name__ == "__main__":
    main()
