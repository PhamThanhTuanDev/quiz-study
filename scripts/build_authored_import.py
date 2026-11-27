"""Dựng file import cho một môn gồm toàn câu tự soạn (D-057).

Dùng cho môn không trích xuất từ PDF: mọi câu được viết sẵn đầy đủ trong
database/seed/<slug>/authored/*.json. Script chỉ đọc các file đó, kiểm tra rồi ghi
database/seed/<slug>/generated/import.json (định dạng ở docs/database-design.md §7) và review.md.

    python scripts/build_authored_import.py <slug>

Không gắn với môn cụ thể nào: thông tin môn, tên bài, loại câu (category) của từng bài và
cấu trúc đề thi thử nằm trong database/seed/<slug>/subject.json.

Định dạng một câu trong authored/<file>.json:
    {"ref": "c1-01", "page": 4, "content": "Đề", "code": "đoạn code (không bắt buộc)",
     "options": ["A", "B", "C", "D"], "answer": "A", "reason": "Giải thích hiện cho người học",
     "shuffle": false (không bắt buộc, mặc định true), "file": "nguồn khác (không bắt buộc)"}

`ref` là khoá ổn định của câu (nhãn nguồn = "<mã bài> – <ref>"), nên không đổi ref của câu đã import:
import lại khớp câu cũ với câu mới theo nguồn.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
import unicodedata
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SEED_ROOT = ROOT / "database" / "seed"
SLUG_RE = re.compile(r"^[a-z0-9]+(-[a-z0-9]+)*$")
REF_RE = re.compile(r"^[a-z0-9]+(-[a-z0-9]+)*$")
LETTERS = "ABCDEF"
# Phương án nói tới vị trí của phương án khác: xáo trộn sẽ làm sai nghĩa, nên câu phải có "shuffle": false.
POSITIONAL_RE = re.compile(r"\b(cả hai|cả ba|tất cả|cả [a-f] và [a-f]|các đáp án trên|các phương án trên)\b", re.IGNORECASE)
MAX_LABEL = 100
MAX_CATEGORY = 50


class BuildError(Exception):
    pass


def load_json(path: Path) -> dict:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError as error:
        raise BuildError(f"Không tìm thấy {path.relative_to(ROOT)}") from error
    except json.JSONDecodeError as error:
        raise BuildError(f"{path.relative_to(ROOT)}: JSON lỗi ở dòng {error.lineno}: {error.msg}") from error


def normalize(text: str) -> str:
    # Giữ phân biệt hoa/thường: "password1" và "Password1" là hai phương án khác nhau.
    return " ".join(unicodedata.normalize("NFC", text).split())


def without_comments(value: dict) -> dict:
    return {key: item for key, item in value.items() if not key.startswith("$")}


def check_subject(config: dict, problems: list[str]) -> None:
    subject = config.get("subject")
    if not isinstance(subject, dict):
        problems.append("subject.json: thiếu mục subject")
        return
    if not SLUG_RE.match(str(subject.get("slug", ""))):
        problems.append("subject.slug: chỉ gồm chữ thường, số và dấu gạch ngang")
    for key in ("name", "displayOrder", "published"):
        if key not in subject:
            problems.append(f"subject.{key}: thiếu")


def check_chapters(config: dict, problems: list[str]) -> list[dict]:
    chapters = config.get("chapters")
    if not isinstance(chapters, list) or not chapters:
        problems.append("subject.json: cần ít nhất một bài trong chapters")
        return []
    numbers: set[int] = set()
    for chapter in chapters:
        where = f"chapters[{chapter.get('number')}]"
        if not isinstance(chapter.get("number"), int) or chapter["number"] in numbers:
            problems.append(f"{where}: number phải là số nguyên không trùng")
        numbers.add(chapter.get("number"))
        for key in ("code", "title", "category", "sourceFile", "file"):
            if not isinstance(chapter.get(key), str) or not chapter[key].strip():
                problems.append(f"{where}.{key}: không được để trống")
        category = chapter.get("category", "")
        if not SLUG_RE.match(category) or len(category) > MAX_CATEGORY:
            problems.append(f"{where}.category: chữ thường, số, gạch ngang, tối đa {MAX_CATEGORY} ký tự")
    return chapters


def check_question(question: dict, where: str, problems: list[str]) -> None:
    ref = question.get("ref")
    if not isinstance(ref, str) or not REF_RE.match(ref):
        problems.append(f"{where}: ref phải gồm chữ thường, số, gạch ngang")
    for key in ("content", "reason"):
        if not isinstance(question.get(key), str) or not question[key].strip():
            problems.append(f"{where}.{key}: không được để trống")
    options = question.get("options")
    if not isinstance(options, list) or not 2 <= len(options) <= len(LETTERS):
        problems.append(f"{where}.options: cần từ 2 đến {len(LETTERS)} phương án")
        return
    if any(not isinstance(option, str) or not option.strip() for option in options):
        problems.append(f"{where}.options: có phương án trống")
        return
    if len({normalize(option) for option in options}) != len(options):
        problems.append(f"{where}.options: có hai phương án giống nhau")
    answer = question.get("answer")
    if not isinstance(answer, str) or answer not in LETTERS[: len(options)]:
        problems.append(f"{where}.answer: phải là một chữ cái trong {LETTERS[: len(options)]}")
    for key, kind in (("page", int), ("shuffle", bool), ("code", str), ("file", str)):
        if key in question and not isinstance(question[key], kind):
            problems.append(f"{where}.{key}: sai kiểu dữ liệu")
    if question.get("shuffle", True) and any(POSITIONAL_RE.search(option) for option in options):
        problems.append(f"{where}: có phương án nói tới phương án khác (“cả hai”, “tất cả”…) nên phải ghi \"shuffle\": false")


def build_question(chapter: dict, question: dict) -> dict:
    label = f"{chapter['code']} – {question['ref']}"
    if len(label) > MAX_LABEL:
        raise BuildError(f"{label}: nhãn nguồn dài quá {MAX_LABEL} ký tự")
    correct_index = LETTERS.index(question["answer"])
    return {
        "type": "SINGLE_CHOICE",
        "category": chapter["category"],
        "content": question["content"].strip(),
        "codeSnippet": question.get("code"),
        "explanation": question["reason"].strip(),
        "shuffleAnswers": question.get("shuffle", True),
        "status": "PUBLISHED",
        "reviewNote": None,
        "authored": True,
        "source": {"file": question.get("file", chapter["sourceFile"]), "page": question.get("page"), "label": label},
        "answers": [
            {"content": option.strip(), "correct": index == correct_index}
            for index, option in enumerate(question["options"])
        ],
    }


def review_markdown(subject: dict, built: list[tuple[dict, list[dict]]]) -> str:
    lines = [f"# {subject['name']}: danh sách câu tự soạn", ""]
    for chapter, questions in built:
        lines += [f"## {chapter['code']}: {chapter['title']} ({len(questions)} câu)", ""]
        for number, question in enumerate(questions, start=1):
            lines.append(f"**{number}. [{question['source']['label']}]** {question['content']}")
            if question["codeSnippet"]:
                lines += ["", "```", question["codeSnippet"], "```"]
            for index, answer in enumerate(question["answers"]):
                mark = " ✅" if answer["correct"] else ""
                lines.append(f"- {LETTERS[index]}. {answer['content']}{mark}")
            lines += [f"  - Giải thích: {question['explanation']}", ""]
    return "\n".join(lines)


def build(slug: str) -> None:
    if not SLUG_RE.match(slug):
        raise BuildError("slug chỉ gồm chữ thường, số và dấu gạch ngang")
    seed_dir = SEED_ROOT / slug
    config = load_json(seed_dir / "subject.json")
    problems: list[str] = []
    check_subject(config, problems)
    chapters = check_chapters(config, problems)
    if problems:
        raise BuildError("\n".join(problems))

    refs: set[str] = set()
    loaded: list[tuple[dict, list[dict]]] = []
    for chapter in sorted(chapters, key=lambda item: item["number"]):
        data = load_json(seed_dir / "authored" / chapter["file"])
        if data.get("chapter") != chapter["number"]:
            problems.append(f"{chapter['file']}: chapter = {data.get('chapter')}, cần {chapter['number']}")
        questions = data.get("questions")
        if not isinstance(questions, list) or not questions:
            problems.append(f"{chapter['file']}: cần ít nhất một câu")
            continue
        for position, question in enumerate(questions, start=1):
            where = f"{chapter['file']} câu {position} ({question.get('ref')})"
            check_question(question, where, problems)
            if question.get("ref") in refs:
                problems.append(f"{where}: trùng ref với câu khác")
            refs.add(question.get("ref"))
        loaded.append((chapter, questions))

    categories = {chapter["category"] for chapter in chapters}
    exam = config["subject"].get("exam")
    for section in (exam or {}).get("sections", []):
        if section.get("category") not in categories:
            problems.append(f"subject.exam: loại câu '{section.get('category')}' không thuộc bài nào")
    if problems:
        raise BuildError("\n".join(problems))

    built = [(chapter, [build_question(chapter, q) for q in questions]) for chapter, questions in loaded]
    subject = without_comments(config["subject"])
    if exam is not None:
        subject["exam"] = without_comments(exam)
    import_file = {
        "formatVersion": 1,
        "subject": subject,
        "chapters": [
            {"code": chapter["code"], "title": chapter["title"], "displayOrder": chapter["number"], "questions": questions}
            for chapter, questions in built
        ],
    }
    out_dir = seed_dir / "generated"
    out_dir.mkdir(exist_ok=True)
    (out_dir / "import.json").write_text(json.dumps(import_file, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    (out_dir / "review.md").write_text(review_markdown(subject, built) + "\n", encoding="utf-8")

    total = sum(len(questions) for _, questions in built)
    letters = Counter(
        LETTERS[[answer["correct"] for answer in question["answers"]].index(True)]
        for _, questions in built for question in questions
    )
    print(f"Đã ghi {out_dir.relative_to(ROOT)}/import.json và review.md: {len(built)} bài, {total} câu")
    for chapter, questions in built:
        print(f"  {chapter['code']}: {len(questions)} câu")
    print("  Chữ cái đáp án: " + ", ".join(f"{letter} {letters[letter]}" for letter in sorted(letters)))


def main() -> int:
    parser = argparse.ArgumentParser(description="Dựng import.json cho môn gồm câu tự soạn")
    parser.add_argument("slug", help="tên thư mục trong database/seed/")
    args = parser.parse_args()
    try:
        build(args.slug)
    except BuildError as error:
        print(f"Lỗi:\n{error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
