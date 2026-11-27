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
     "shuffle": false (không bắt buộc, mặc định true), "file": "nguồn khác (không bắt buộc)",
     "hint": "gợi ý cho nút Xem gợi ý (không bắt buộc)", "category": "loại câu khác loại của bài (không bắt buộc)"}

Loại câu (D-059), trường "type" (không ghi: một đáp án):
- "multiple": chọn nhiều đáp án; "answer" là các chữ cái đúng, ví dụ "AC" (đủ và đúng hết mới tính đúng).
- "text": gõ câu trả lời; không có "options"/"answer", thay bằng "accepted": ["cách viết 1", "cách viết 2"]
  (so khớp phân biệt hoa/thường, bỏ khoảng trắng thừa).

Mỗi bài trong subject.json có thể có thêm:
- "extraFiles": ["file khác.json"] – câu của bài viết ở nhiều file (ví dụ tách câu chọn nhiều đáp án);
- "theory": "theory/<file>.json" – lý thuyết của bài: danh sách khối heading / paragraph / list / table / code / note.
Môn có thể có "reference": "reference.json" – bảng tra cứu: [{"title": nhóm, "entries": [{"term", "description", "example"}]}].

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


QUESTION_TYPES = {"single": "SINGLE_CHOICE", "multiple": "MULTIPLE_CHOICE", "text": "TEXT_INPUT"}
MAX_HINT = 1000
MAX_ACCEPTED = 500


def check_question(question: dict, where: str, problems: list[str]) -> None:
    ref = question.get("ref")
    if not isinstance(ref, str) or not REF_RE.match(ref):
        problems.append(f"{where}: ref phải gồm chữ thường, số, gạch ngang")
    for key in ("content", "reason"):
        if not isinstance(question.get(key), str) or not question[key].strip():
            problems.append(f"{where}.{key}: không được để trống")
    kind = question.get("type", "single")
    if kind not in QUESTION_TYPES:
        problems.append(f"{where}.type: chỉ nhận {', '.join(QUESTION_TYPES)}")
        return
    hint = question.get("hint")
    if hint is not None and (not isinstance(hint, str) or not hint.strip() or len(hint) > MAX_HINT):
        problems.append(f"{where}.hint: chuỗi không rỗng, tối đa {MAX_HINT} ký tự")
    category = question.get("category")
    if category is not None and (not isinstance(category, str) or not SLUG_RE.match(category) or len(category) > MAX_CATEGORY):
        problems.append(f"{where}.category: chữ thường, số, gạch ngang, tối đa {MAX_CATEGORY} ký tự")
    if kind == "text":
        accepted = question.get("accepted")
        if "options" in question or "answer" in question:
            problems.append(f"{where}: câu gõ câu trả lời dùng accepted, không dùng options / answer")
        if not isinstance(accepted, list) or not accepted or any(
            not isinstance(text, str) or not text.strip() or len(text) > MAX_ACCEPTED for text in accepted
        ):
            problems.append(f"{where}.accepted: cần ít nhất một cách viết, mỗi cách tối đa {MAX_ACCEPTED} ký tự")
        elif len({normalize(text) for text in accepted}) != len(accepted):
            problems.append(f"{where}.accepted: có hai cách viết giống nhau")
        return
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
    valid = LETTERS[: len(options)]
    if kind == "multiple":
        if (
            not isinstance(answer, str)
            or not answer
            or any(letter not in valid for letter in answer)
            or len(set(answer)) != len(answer)
            or list(answer) != sorted(answer)
        ):
            problems.append(f"{where}.answer: các chữ cái đúng, tăng dần, không trùng, trong {valid} (ví dụ \"AC\")")
        elif len(answer) == 1:
            problems.append(f"{where}.answer: câu chọn nhiều đáp án nên có ít nhất 2 phương án đúng")
    elif not isinstance(answer, str) or answer not in valid:
        problems.append(f"{where}.answer: phải là một chữ cái trong {valid}")
    for key, kind in (("page", int), ("shuffle", bool), ("code", str), ("file", str)):
        if key in question and not isinstance(question[key], kind):
            problems.append(f"{where}.{key}: sai kiểu dữ liệu")
    if question.get("shuffle", True) and any(POSITIONAL_RE.search(option) for option in options):
        problems.append(f"{where}: có phương án nói tới phương án khác (“cả hai”, “tất cả”…) nên phải ghi \"shuffle\": false")


THEORY_FIELDS = {
    "heading": {"text"},
    "paragraph": {"text"},
    "list": {"items", "ordered"},
    "table": {"headers", "rows"},
    "code": {"code", "caption", "language"},
    "note": {"text", "tone", "title"},
    # Hình minh hoạ vẽ bằng CSS (D-063).
    "flow": {"steps", "caption"},
    "layers": {"items", "caption", "top", "bottom"},
    "tiles": {"items", "caption"},
}


def check_theory(blocks: object, where: str, problems: list[str]) -> list:
    """Kiểm tra sơ bộ (server kiểm tra đầy đủ khi import): đúng loại khối, không có trường lạ."""
    if not isinstance(blocks, list) or not blocks:
        problems.append(f"{where}: cần danh sách khối nội dung")
        return []
    for index, block in enumerate(blocks):
        kind = block.get("type") if isinstance(block, dict) else None
        if kind not in THEORY_FIELDS:
            problems.append(f"{where}[{index}].type: chỉ nhận {', '.join(THEORY_FIELDS)}")
            continue
        extra = set(block) - THEORY_FIELDS[kind] - {"type"}
        if extra:
            problems.append(f"{where}[{index}]: trường không dùng: {', '.join(sorted(extra))}")
        if kind == "table" and any(len(row) != len(block["headers"]) for row in block["rows"]):
            problems.append(f"{where}[{index}]: số ô của dòng khác số cột")
    return blocks


def check_reference(groups: object, where: str, problems: list[str]) -> list:
    if not isinstance(groups, list) or not groups:
        problems.append(f"{where}: cần danh sách nhóm")
        return []
    seen: set[tuple[str, str]] = set()
    for g, group in enumerate(groups):
        entries = group.get("entries") if isinstance(group, dict) else None
        if not isinstance(group, dict) or not isinstance(group.get("title"), str) or not isinstance(entries, list) or not entries:
            problems.append(f"{where}[{g}]: cần title và entries")
            continue
        for e, entry in enumerate(entries):
            if not all(isinstance(entry.get(key), str) and entry[key].strip() for key in ("term", "description")):
                problems.append(f"{where}[{g}].entries[{e}]: cần term và description")
                continue
            key = (group["title"], entry["term"])
            if key in seen:
                problems.append(f"{where}[{g}].entries[{e}]: trùng mục '{entry['term']}'")
            seen.add(key)
    return groups


def build_question(chapter: dict, question: dict) -> dict:
    label = f"{chapter['code']} – {question['ref']}"
    if len(label) > MAX_LABEL:
        raise BuildError(f"{label}: nhãn nguồn dài quá {MAX_LABEL} ký tự")
    kind = question.get("type", "single")
    if kind == "text":
        answers = [{"content": text.strip(), "correct": True} for text in question["accepted"]]
    else:
        correct = {LETTERS.index(letter) for letter in question["answer"]}
        answers = [{"content": option.strip(), "correct": index in correct} for index, option in enumerate(question["options"])]
    return {
        "type": QUESTION_TYPES[kind],
        "category": question.get("category", chapter["category"]),
        "content": question["content"].strip(),
        "codeSnippet": question.get("code"),
        "explanation": question["reason"].strip(),
        "hint": question["hint"].strip() if question.get("hint") else None,
        "shuffleAnswers": question.get("shuffle", kind != "text"),
        "status": "PUBLISHED",
        "reviewNote": None,
        "authored": True,
        "source": {"file": question.get("file", chapter["sourceFile"]), "page": question.get("page"), "label": label},
        "answers": answers,
    }


def review_markdown(subject: dict, built: list[tuple[dict, list[dict]]]) -> str:
    lines = [f"# {subject['name']}: danh sách câu tự soạn", ""]
    for chapter, questions in built:
        lines += [f"## {chapter['code']}: {chapter['title']} ({len(questions)} câu)", ""]
        for number, question in enumerate(questions, start=1):
            kind = {"MULTIPLE_CHOICE": " _(chọn nhiều)_", "TEXT_INPUT": " _(gõ câu trả lời)_"}.get(question["type"], "")
            lines.append(f"**{number}. [{question['source']['label']}]**{kind} {question['content']}")
            if question["codeSnippet"]:
                lines += ["", "```", question["codeSnippet"], "```"]
            if question["type"] == "TEXT_INPUT":
                lines += [f"- Chấp nhận: `{answer['content']}`" for answer in question["answers"]]
            else:
                for index, answer in enumerate(question["answers"]):
                    mark = " ✅" if answer["correct"] else ""
                    lines.append(f"- {LETTERS[index]}. {answer['content']}{mark}")
            if question["hint"]:
                lines.append(f"  - Gợi ý: {question['hint']}")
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
    theories: dict[int, list] = {}
    for chapter in sorted(chapters, key=lambda item: item["number"]):
        questions: list[dict] = []
        for file in [chapter["file"], *chapter.get("extraFiles", [])]:
            data = load_json(seed_dir / "authored" / file)
            if data.get("chapter") != chapter["number"]:
                problems.append(f"{file}: chapter = {data.get('chapter')}, cần {chapter['number']}")
            file_questions = data.get("questions")
            if not isinstance(file_questions, list) or not file_questions:
                problems.append(f"{file}: cần ít nhất một câu")
                continue
            for position, question in enumerate(file_questions, start=1):
                where = f"{file} câu {position} ({question.get('ref')})"
                check_question(question, where, problems)
                if question.get("ref") in refs:
                    problems.append(f"{where}: trùng ref với câu khác")
                refs.add(question.get("ref"))
            questions += file_questions
        if "theory" in chapter:
            theories[chapter["number"]] = check_theory(load_json(seed_dir / chapter["theory"]), chapter["theory"], problems)
        loaded.append((chapter, questions))
    reference = None
    if "reference" in config:
        reference = check_reference(load_json(seed_dir / config["reference"]), config["reference"], problems)

    categories = {chapter["category"] for chapter in chapters} | {
        question["category"] for _, questions in loaded for question in questions if isinstance(question.get("category"), str)
    }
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
            {
                "code": chapter["code"],
                "title": chapter["title"],
                "displayOrder": chapter["number"],
                "theory": theories.get(chapter["number"]),
                "questions": questions,
            }
            for chapter, questions in built
        ],
    }
    if reference is not None:
        import_file["reference"] = reference
    out_dir = seed_dir / "generated"
    out_dir.mkdir(exist_ok=True)
    (out_dir / "import.json").write_text(json.dumps(import_file, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    (out_dir / "review.md").write_text(review_markdown(subject, built) + "\n", encoding="utf-8")

    total = sum(len(questions) for _, questions in built)
    letters = Counter(
        LETTERS[[answer["correct"] for answer in question["answers"]].index(True)]
        for _, questions in built for question in questions if question["type"] == "SINGLE_CHOICE"
    )
    types = Counter(question["type"] for _, questions in built for question in questions)
    print(f"Đã ghi {out_dir.relative_to(ROOT)}/import.json và review.md: {len(built)} bài, {total} câu")
    for chapter, questions in built:
        theory = f", lý thuyết {len(theories[chapter['number']])} khối" if chapter["number"] in theories else ""
        print(f"  {chapter['code']}: {len(questions)} câu{theory}")
    print("  Loại câu: " + ", ".join(f"{kind} {count}" for kind, count in sorted(types.items())))
    print("  Chữ cái đáp án (câu một đáp án): " + ", ".join(f"{letter} {letters[letter]}" for letter in sorted(letters)))
    print(f"  Gợi ý: {sum(1 for _, qs in built for q in qs if q['hint'])} câu")
    if reference is not None:
        print(f"  Bảng tra cứu: {len(reference)} nhóm, {sum(len(group['entries']) for group in reference)} mục")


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
