# scripts/

Công cụ hỗ trợ phát triển, chạy thủ công trên máy. **Không** phải một phần của web app.
Chạy mọi lệnh bên dưới từ thư mục gốc project, trong PowerShell.

## Có sẵn

| Script | Mục đích |
|---|---|
| `setup-database.ps1` | Tạo `.env` (nếu chưa có), sinh mật khẩu cho `quiz_app`, rồi chạy [database/init/01-create-database.sql](../database/init/01-create-database.sql) bằng tài khoản `root` |
| `extract_gdqp.py` | Trích xuất câu hỏi môn GDQP từ PDF (**chỉ đọc** PDF) → `database/seed/gdqp/generated/import.json` + `review.md` |
| `python_source.py` | Thư viện dùng chung của các script môn Python: đọc trang PDF, đánh số dòng theo cột (`L01`, `R01`…) |
| `extract_python_pages.py` | Xuất text đã đánh số dòng + ảnh của mọi trang trắc nghiệm môn Python → `database/seed/python/generated/pages/` (để lập bản đồ vị trí) |
| `build_python_import.py` | Dựng câu hỏi môn Python từ bản đồ vị trí `database/seed/python/questions/bai-NN.json` → `generated/import.json` + `review.md` |
| `verify_python_answers.py` | Kiểm chứng đáp án môn Python bằng cách **chạy thật** code (D-020, D-026) |
| `build_authored_import.py` | Dựng `generated/import.json` + `review.md` cho môn gồm toàn câu tự soạn (`database/seed/<slug>/authored/*.json`), dùng chung cho mọi môn (D-057). Hỗ trợ câu chọn nhiều đáp án / gõ câu trả lời, gợi ý, lý thuyết (`theory/`) và bảng tra cứu (`reference.json`) (D-059); định dạng ghi ở đầu file script |
| `chart_render.py` | Vẽ code Matplotlib thành ảnh PNG (chế độ Agg, 80 dpi, PNG giống hệt nhau giữa các lần chạy) cho câu "kết quả biểu đồ" (D-055) |
| `admin.mjs` | Gửi lệnh tới API quản trị của backend PHP (D-056): `migrate` (chạy migration database), `import <slug> [--replace]` (nạp `database/seed/<slug>/generated/import.json`). Server trên máy hoặc hosting, xem bên dưới |
| `build-hosting.mjs` | Build frontend và gói cùng `backend-php/public` thành `build/quiz-study-hosting.zip` để tải lên hosting (D-054) |
| `generate-pwa-icons.ps1` | Tạo icon PNG cho PWA (`frontend/public/icons/`) từ `frontend/public/favicon.svg` và `scripts/pwa-icons/icon-maskable.svg`, bằng Chrome headless có sẵn (D-040). Chạy lại khi đổi logo |

## Tạo database (một lần mỗi máy)

```powershell
powershell -ExecutionPolicy Bypass -File scripts\setup-database.ps1
```

MySQL hỏi mật khẩu `root`; script không lưu mật khẩu này. Thêm `-MySqlExe "<đường dẫn>"` nếu không tìm thấy `mysql.exe`.

## Nhập câu hỏi một môn

**1. Môi trường Python (một lần mỗi máy, D-029).** Cần Python 3 (lệnh `py`). Thư viện cài vào `scripts\.venv`, không ảnh hưởng Python chung của máy:

```powershell
py -m venv scripts\.venv
scripts\.venv\Scripts\python -m pip install -r scripts\requirements.txt
```

**2. Trích xuất từ PDF.** File PDF nguồn phải nằm ở thư mục gốc project (không có trong Git, D-019).

```powershell
scripts\.venv\Scripts\python scripts\extract_gdqp.py
```

Script tự kiểm tra (số bài, số câu từng bài, đủ phương án A–D, đúng 1 đáp án, nội dung có nguyên văn trong PDF). Sai ở đâu thì **dừng, không ghi file** và liệt kê lỗi.
Kết quả nằm trong `database/seed/gdqp/generated/` (không commit, D-030). Đọc `review.md` để duyệt các câu đặc biệt.

**3. Import vào database** (backend PHP phải đang chạy: trên máy là `php -S 127.0.0.1:8080 backend-php/dev-router.php`):

```powershell
node scripts\admin.mjs migrate            # database mới, hoặc có migration mới
node scripts\admin.mjs import gdqp
```

Môn đã có trong database thì thêm `--replace` để **cập nhật** môn đó: câu khớp theo nguồn (file + nhãn) được sửa tại chỗ, câu mới được thêm, câu không còn trong file bị xoá nếu chưa ai làm, còn nếu đã có người làm thì chuyển `ARCHIVED` (không xoá). Mỗi lần import cũng tạo/cập nhật đề mặc định: mỗi bài một đề luyện tập 20 câu; cả môn một đề thi thử, mặc định 40 câu / 45 phút, hoặc theo cấu trúc `exam` của môn (D-055, xem mục Python). File có lỗi, hoặc có thay đổi không làm an toàn được (ví dụ đổi số phương án của câu đã có người làm), thì không ghi gì và liệt kê mọi lỗi.

**Gửi tới hosting** thay vì server trên máy: đặt trong `.env` (hoặc `$env:...` của cửa sổ PowerShell)

```
QUIZ_ADMIN_URL=https://<tên miền>
QUIZ_ADMIN_TOKEN=<admin_token trong api/config.php trên hosting>
```

rồi chạy đúng các lệnh trên. Bỏ hai dòng này (hoặc để trống) là quay về server trên máy.

Quyết định về dữ liệu (tên môn, tên bài, đáp án của câu tô đỏ không rõ) nằm trong `database/seed/<slug>/subject.json` (có commit). Sửa file này rồi chạy lại bước 2 và 3.

## Môn Python (bản đồ vị trí, D-035)

Slide Python không trích xuất tự động được, nên mỗi câu được ghi **vị trí** (mã dòng) của đề, code, phương án trong `database/seed/python/questions/bai-NN.json`, kèm đáp án, lý do và cách kiểm chứng. Script dựng nội dung từ PDF theo vị trí đó, nên nội dung luôn nguyên văn và không nằm trong Git.

```powershell
$env:PYTHONIOENCODING = 'utf-8'
scripts\.venv\Scripts\python scripts\extract_python_pages.py      # chỉ cần khi lập hoặc sửa bản đồ
scripts\.venv\Scripts\python scripts\build_python_import.py       # thêm --allow-incomplete khi chưa đủ 10 bài
scripts\.venv\Scripts\python scripts\verify_python_answers.py     # hoặc chỉ vài câu: ... w05-hw/4/15
node scripts\admin.mjs import python --replace
```

- `build_python_import.py` dừng và không ghi file nếu có lỗi: mã dòng sai, dòng của trang trắc nghiệm chưa được dùng (hoặc dùng hai lần), số câu không khớp, câu `PUBLISHED` không có đúng 1 đáp án.
- `verify_python_answers.py` chạy code trong tiến trình Python riêng (thư mục tạm, tối đa 5 giây). Mọi câu `PUBLISHED` phải có kiểm chứng và đều phải đạt. Code matplotlib chạy ở chế độ Agg (không mở cửa sổ) với bộ đệm font chung trong `generated/.mplconfig` (D-045).
- Ngoài vị trí, bản đồ có vài chỉnh sửa layout, chỉ thêm hoặc bớt khoảng trắng: `spaceBefore` (chèn một dấu cách khi chữ dính liền trên slide), `softWrap` (nối lại dòng code bị slide tự ngắt vì quá dài), `ignore` (bỏ dòng không phải câu hỏi, phải ghi lý do).
- Câu tài liệu sai thì sửa bằng mục `edits` (D-043), áp dụng sau khi dựng nội dung từ PDF:

  ```json
  "edits": {
    "note": "Đề gốc ghi kết quả 66 44, nhưng range(6, 0, -2) cho 6, 4, 2; sửa thành 66 44 22.",
    "stem": [["chuỗi cũ", "chuỗi mới"]],
    "code": [["chuỗi cũ", "chuỗi mới"]],
    "setCode": "print(-100 / 2)",
    "allOptions": [["’", "'"]],
    "options": { "C": "nội dung mới của phương án C" }
  }
  ```

  `note` bắt buộc, được ghi vào `explanation` ("Đã sửa so với tài liệu: …") để người học thấy. `stem` / `code` thay lần xuất hiện đầu tiên; `allOptions` thay trong mọi phương án; `setCode` chỉ dùng khi tài liệu không có code. Chuỗi cũ không còn trong tài liệu thì script dừng báo lỗi. Kiểm chứng (`verify`) chạy trên nội dung đã sửa.

### Câu tự soạn (D-049)

Câu Claude soạn từ tài liệu không phải slide PDF (ví dụ file tóm tắt môn .docx) nằm trong `database/seed/python/authored/bai-NN.json` (có commit), ghi đủ nội dung vì không có vị trí PDF để lấy lại. `build_python_import.py` đọc cả thư mục này; nguồn khai báo ở `authoredSources` trong `subject.json`.

```json
{
  "ref": "tomtat/2.5/2", "content": "Kết quả khi chạy đoạn code sau là gì?", "code": "print(-9 // 2, -9 % 2)",
  "options": ["-5 1", "-4 1", "-4 -1", "-5 -1"], "answer": "A",
  "reason": "// làm tròn xuống: -4.5 thành -5 …",
  "verify": { "kind": "output", "expect": "-5 1" }
}
```

- `reason` hiện cho người học trong phần giải thích.
- Trong `import.json`, câu tự soạn có `"authored": true`, nên giao diện hiện nhãn "Câu tự soạn" (D-053).
- Kiểm chứng `output`: chạy code của đề (thêm `setup` / `stdin` nếu cần), kết quả phải bằng `expect`, và chỉ phương án đáp án khớp: in ra giống hệt, hoặc nêu đúng tên lỗi (`expect` dạng `"ERROR: ValueError"`, phương án "Báo lỗi ValueError").

### Đề thi thử chia phần và câu biểu đồ (D-055)

- Cấu trúc đề nằm ở `subject.exam` trong `subject.json`: thời gian và các phần theo thứ tự (`category`, `title`,
  `questionCount`). Mỗi lượt thi rút ngẫu nhiên đủ số câu của từng phần, các phần nối nhau theo thứ tự, xáo trong từng phần.
- Mỗi câu có một loại (`category`). Ghi tay trong bản đồ / file tự soạn (`"category": "bieu-do"`), hoặc để script xếp tự
  động: đề hỏi dòng lỗi → `tim-loi`; câu điền khuyết → `dien-code`; có code và hỏi kết quả → `ket-qua`; còn lại là câu lý
  thuyết, lấy `theoryCategory` của bài (`khai-niem` hoặc `packages`). Loại không có trong `subject.json` thì script dừng.
- Câu "đoạn code vẽ ra hình nào" (file tự soạn): thay `options` bằng `chartOptions`, 4 mục `{"alt": "mô tả hình", "code": …}`.
  `code: null` là hình của chính code trong đề (đáp án); 3 hình sai, mỗi hình đổi một chi tiết. Script vẽ từng hình bằng
  `chart_render.py` và nhúng PNG vào `import.json` (`image`); `alt` là chữ của phương án, dùng cho trình đọc màn hình.
  Kiểm chứng `chart` (tự sinh) vẽ lại, so điểm ảnh: chỉ phương án đáp án ra hình giống code của đề.

## Môn gồm toàn câu tự soạn (D-057)

Môn không trích xuất từ PDF (ví dụ `attt`): câu viết đủ trong `database/seed/<slug>/authored/*.json`; tên môn, tên bài, loại câu (`category`) của từng bài và đề thi thử nằm trong `subject.json`.

```powershell
scripts\.venv\Scripts\python scripts\build_authored_import.py attt   # → generated/import.json + review.md
node scripts\admin.mjs import attt                                  # môn đã có thì thêm --replace
```

Script chỉ dùng thư viện chuẩn của Python, dừng và liệt kê mọi lỗi nếu: trùng `ref`, hai phương án giống nhau, đáp án không hợp lệ, phương án kiểu "cả hai / tất cả" mà chưa ghi `"shuffle": false`, loại câu của đề thi không có bài tương ứng. Không đổi `ref` của câu đã import (nhãn nguồn = "<mã bài> – <ref>", là khoá để import lại khớp câu cũ). Định dạng một câu ghi ở đầu file script.

Nguyên tắc xử lý dữ liệu nguồn: [.claude/rules/source-material.md](../.claude/rules/source-material.md).
