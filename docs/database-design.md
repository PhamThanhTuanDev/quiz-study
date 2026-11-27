# Thiết kế cơ sở dữ liệu

> Trạng thái: đã duyệt. Bổ sung 2026-10-06: cột `answers.blanks` (`V3__add_answer_blanks.sql`, D-048). Bổ sung 2026-10-24: cột `questions.is_authored` (`V4__add_question_authored.sql`, D-053). Bổ sung 2026-10-25: cột `questions.category`, `answers.media_id`, bảng `quiz_sections`, `media` (`V5__exam_sections_and_media.sql`, D-055). Migration nằm ở `backend-php/public/api/migrations/` (D-056). **Phase 2 đã tạo 4 bảng nội dung** (`subjects`, `chapters`, `questions`, `answers`) bằng migration `V1__create_content_tables.sql`. **Phase 5 đã tạo các bảng làm bài** (`quizzes`, `quiz_results`, `user_answers`) bằng `V2__create_quiz_tables.sql`; `users` ở Phase 7 (khi đó thêm khoá ngoại `quizzes.created_by`, `quiz_results.user_id`).
> DBMS: MySQL 8.0 trên máy dev (MySQL Server 8.0.46), MariaDB 10.5 trên hosting.

## 1. Mục tiêu thiết kế

1. **Nhiều môn, dùng chung một bộ bảng.** Môn học là *dữ liệu* (một dòng trong `subjects`), không phải cấu trúc. Không có bảng kiểu `python_questions` hay `gdqp_questions`. Thêm môn mới (Java, Toán, Vật lý…) chỉ là thêm dữ liệu, không sửa schema hay code.
2. **Phân cấp nội dung:** `Subject → Chapter → Question → Answer`.
3. **Không mất dấu nguồn:** mỗi câu hỏi biết nó đến từ file nào, trang nào, số câu gốc nào.
4. **Không bịa đáp án:** câu chưa có hoặc chưa chắc đáp án vẫn lưu được (trạng thái `DRAFT` / `NEEDS_REVIEW`) nhưng không được đưa vào bài thi.
5. **Chấm điểm ở server:** đáp án đúng không gửi xuống trình duyệt trước khi nộp bài.
6. **Đơn giản trước, mở rộng sau:** chỉ tạo những gì các phase đầu cần; phần mở rộng được ghi ở mục 8.

## 2. Quy ước chung

| Quy ước | Giá trị |
|---|---|
| Engine / bộ ký tự | InnoDB, `utf8mb4`, collation `utf8mb4_0900_ai_ci` (hỗ trợ đầy đủ tiếng Việt) |
| Tên bảng / cột | `snake_case`, tên bảng số nhiều (`subjects`, `quiz_results`) |
| Khoá chính | `id BIGINT AUTO_INCREMENT` |
| Khoá ngoại | `<bảng_số_ít>_id`, ví dụ `subject_id` |
| Thời gian | `DATETIME(6)`, lưu theo **UTC** (D-027); mọi bảng nội dung có `created_at`, `updated_at`. Hibernate tự điền; `DEFAULT CURRENT_TIMESTAMP(6)` trong bảng chỉ để dự phòng khi thêm dữ liệu bằng SQL tay |
| Giá trị liệt kê | Lưu `VARCHAR` (JPA `@Enumerated(EnumType.STRING)`), không dùng kiểu `ENUM` của MySQL, để thêm giá trị mới không phải ALTER bảng |
| Xoá dữ liệu | Câu hỏi đã từng được dùng trong bài làm thì **không xoá cứng**, chỉ chuyển sang `ARCHIVED` để lịch sử làm bài vẫn đúng |

## 3. Sơ đồ ERD

```mermaid
erDiagram
    users |o--o{ quiz_results : "làm bài"
    users |o--o{ quizzes : "tạo"
    subjects ||--o{ chapters : "gồm"
    chapters ||--o{ questions : "gồm"
    questions ||--|{ answers : "có phương án"
    subjects ||--o{ quizzes : "thuộc môn"
    chapters |o--o{ quizzes : "giới hạn chương"
    quizzes ||--o{ quiz_results : "có lượt làm"
    quiz_results ||--|{ user_answers : "gồm các câu"
    questions ||--o{ user_answers : "được hỏi"
    answers |o--o{ user_answers : "được chọn"
    quizzes ||--o{ quiz_sections : "chia phần"
    media |o--o{ answers : "ảnh của phương án"

    users {
        bigint id PK
        varchar email UK
        varchar password_hash
        varchar display_name
        varchar role
        boolean is_active
        datetime created_at
        datetime updated_at
    }
    subjects {
        bigint id PK
        varchar slug UK
        varchar name
        varchar code
        text description
        int display_order
        boolean is_published
        datetime created_at
        datetime updated_at
    }
    chapters {
        bigint id PK
        bigint subject_id FK
        varchar code
        varchar title
        text description
        int display_order
        datetime created_at
        datetime updated_at
    }
    questions {
        bigint id PK
        bigint chapter_id FK
        varchar question_type
        varchar category
        text content
        text code_snippet
        text explanation
        boolean shuffle_answers
        varchar status
        varchar review_note
        boolean is_authored
        varchar source_file
        int source_page
        varchar source_label
        datetime created_at
        datetime updated_at
    }
    answers {
        bigint id PK
        bigint question_id FK
        int display_order
        text content
        json blanks
        bigint media_id FK
        boolean is_correct
        datetime created_at
        datetime updated_at
    }
    quizzes {
        bigint id PK
        bigint subject_id FK
        bigint chapter_id FK
        bigint created_by FK
        varchar title
        varchar mode
        int question_count
        int time_limit_minutes
        boolean shuffle_questions
        boolean is_published
        datetime created_at
        datetime updated_at
    }
    quiz_sections {
        bigint id PK
        bigint quiz_id FK
        int position
        varchar title
        varchar category
        int question_count
    }
    media {
        bigint id PK
        char sha256 UK
        varchar content_type
        mediumblob data
    }
    quiz_results {
        bigint id PK
        bigint quiz_id FK
        bigint user_id FK
        varchar status
        int total_questions
        int correct_count
        decimal score
        datetime started_at
        datetime submitted_at
    }
    user_answers {
        bigint id PK
        bigint quiz_result_id FK
        bigint question_id FK
        bigint selected_answer_id FK
        int question_order
        boolean is_correct
        datetime answered_at
    }
```

## 4. Mô tả từng bảng

### 4.1 `users`: người dùng
Dùng từ Phase 7 (Authentication).

| Cột | Kiểu | Ràng buộc | Ghi chú |
|---|---|---|---|
| `id` | BIGINT | **PK**, AUTO_INCREMENT | |
| `email` | VARCHAR(255) | NOT NULL, **UNIQUE** | Tên đăng nhập |
| `password_hash` | VARCHAR(255) | NOT NULL | Chỉ lưu hash (BCrypt), không bao giờ lưu mật khẩu gốc |
| `display_name` | VARCHAR(100) | NOT NULL | |
| `role` | VARCHAR(20) | NOT NULL, mặc định `USER` | `USER` / `ADMIN` |
| `is_active` | BOOLEAN | NOT NULL, mặc định TRUE | Khoá tài khoản mà không cần xoá |
| `created_at`, `updated_at` | DATETIME(6) | NOT NULL | |

### 4.2 `subjects`: môn học

| Cột | Kiểu | Ràng buộc | Ghi chú |
|---|---|---|---|
| `id` | BIGINT | **PK** | |
| `slug` | VARCHAR(100) | NOT NULL, **UNIQUE** | Dùng trên URL, ví dụ `python`, `gdqp` |
| `name` | VARCHAR(200) | NOT NULL | Ví dụ "Nhập môn lập trình Python" |
| `code` | VARCHAR(50) | NULL | Mã học phần, ví dụ `IPPA233277` |
| `description` | TEXT | NULL | |
| `display_order` | INT | NOT NULL, mặc định 0 | Thứ tự hiển thị |
| `is_published` | BOOLEAN | NOT NULL, mặc định FALSE | Môn chưa publish thì không hiện cho người học |
| `created_at`, `updated_at` | DATETIME(6) | NOT NULL | |

### 4.3 `chapters`: chương / bài

| Cột | Kiểu | Ràng buộc | Ghi chú |
|---|---|---|---|
| `id` | BIGINT | **PK** | |
| `subject_id` | BIGINT | NOT NULL, **FK → subjects.id** (ON DELETE RESTRICT) | |
| `code` | VARCHAR(50) | NULL | Mã ngắn theo nguồn, ví dụ `BAI-01`, `C02` |
| `title` | VARCHAR(255) | NOT NULL | |
| `description` | TEXT | NULL | |
| `theory` | JSON | NULL | Lý thuyết của bài (D-059): danh sách khối `heading` / `paragraph` / `list` / `table` / `code` / `note`. NULL: bài chưa có lý thuyết |
| `display_order` | INT | NOT NULL | Thứ tự trong môn |
| `created_at`, `updated_at` | DATETIME(6) | NOT NULL | |

Index: `(subject_id, display_order)`. Môn không chia chương thì tạo một chương mặc định "Chung", để mọi câu hỏi luôn thuộc một chương.

### 4.4 `questions`: câu hỏi

| Cột | Kiểu | Ràng buộc | Ghi chú |
|---|---|---|---|
| `id` | BIGINT | **PK** | |
| `chapter_id` | BIGINT | NOT NULL, **FK → chapters.id** (ON DELETE RESTRICT) | Biết môn qua chương |
| `question_type` | VARCHAR(30) | NOT NULL | `SINGLE_CHOICE` · `MULTIPLE_CHOICE` (chọn nhiều, đủ và đúng hết mới tính đúng) · `TEXT_INPUT` (gõ câu trả lời; `answers` là các cách viết được chấp nhận, đều đúng) (D-059). Câu điền khuyết của tài liệu được chuyển thành trắc nghiệm A–D (D-026) |
| `category` | VARCHAR(50) | NULL | Loại câu trong môn, dùng để rút câu cho từng phần của đề thi thử (D-055), ví dụ Python: `khai-niem`, `packages`, `ket-qua`, `bieu-do`, `dien-code`, `tim-loi`. Là dữ liệu của môn (file import khai báo), không phải enum. NULL: chưa xếp loại |
| `content` | TEXT | NOT NULL | Nội dung đề, giữ nguyên chữ của tài liệu |
| `code_snippet` | TEXT | NULL | Đoạn code kèm đề (Python). Hiển thị dạng `<pre>` giữ thụt lề |
| `explanation` | TEXT | NULL | Giải thích (tài liệu hiện chưa có; để trống, **không tự viết**) |
| `hint` | TEXT | NULL | Gợi ý cho nút "Xem gợi ý" ở luyện tập (D-059); không gửi trong thi thử |
| `shuffle_answers` | BOOLEAN | NOT NULL, mặc định TRUE | FALSE cho câu có "Tất cả đều đúng", "Cả 3 đáp án trên"… |
| `status` | VARCHAR(20) | NOT NULL | `DRAFT` · `NEEDS_REVIEW` · `PUBLISHED` · `ARCHIVED`. Chỉ `PUBLISHED` được dùng trong bài thi |
| `review_note` | VARCHAR(500) | NULL | Lý do cần duyệt, ví dụ "Tài liệu không có đáp án", "Chỉ tô đỏ một phần phương án A" |
| `is_authored` | BOOLEAN | NOT NULL, mặc định FALSE | TRUE: câu soạn thêm, không có trong tài liệu nguồn (ví dụ câu tự soạn từ file tóm tắt, D-049); giao diện hiện nhãn "Câu tự soạn" (D-053) |
| `source_file` | VARCHAR(255) | NULL | Tên file PDF gốc |
| `source_page` | INT | NULL | Trang trong PDF |
| `source_label` | VARCHAR(100) | NULL | Số câu gốc, ví dụ "Bài 10 – Câu 19 (lần 2)" |
| `created_at`, `updated_at` | DATETIME(6) | NOT NULL | |

Index: `(chapter_id, status)`, `(category, status)`.

Quy tắc toàn vẹn (kiểm tra khi import, hàm `validate_import`, vì MySQL khó ràng buộc trực tiếp):
- `SINGLE_CHOICE` phải có ≥ 2 phương án và **đúng 1** phương án `is_correct = TRUE`.
- `MULTIPLE_CHOICE` phải có ≥ 2 phương án và ≥ 1 phương án đúng. `TEXT_INPUT` phải có ≥ 1 cách viết, mọi dòng đều `is_correct = TRUE`, không dùng `blanks` / ảnh.
- Câu đã có người làm không được đổi loại câu.
- Câu `PUBLISHED` phải qua kiểm tra trên. Câu không đạt thì giữ ở `DRAFT` / `NEEDS_REVIEW`.

### 4.5 `answers`: phương án trả lời

| Cột | Kiểu | Ràng buộc | Ghi chú |
|---|---|---|---|
| `id` | BIGINT | **PK** | |
| `question_id` | BIGINT | NOT NULL, **FK → questions.id** (ON DELETE CASCADE) | Phương án là một phần của câu hỏi |
| `display_order` | INT | NOT NULL | Thứ tự gốc (1 = A, 2 = B…). Nhãn A/B/C được **tính khi hiển thị**, không lưu, vì thứ tự có thể bị xáo trộn và nguồn có chỗ trùng nhãn (P8) |
| `content` | TEXT | NOT NULL | Chữ đầy đủ của phương án (kể cả câu điền khuyết) |
| `blanks` | JSON | NULL | Câu điền khuyết: giá trị từng chỗ trống theo thứ tự, ví dụ `["if", "==", ":"]` (D-048, migration `V3__add_answer_blanks.sql`); giao diện hiện mỗi chỗ trống một ô. NULL với phương án thường |
| `media_id` | BIGINT | NULL, **FK → media.id** (ON DELETE RESTRICT) | Phương án là hình (ví dụ biểu đồ Matplotlib, D-055). `content` vẫn bắt buộc: mô tả hình (alt cho trình đọc màn hình, khoá so sánh khi import lại) |
| `is_correct` | BOOLEAN | NOT NULL, mặc định FALSE | **Không bao giờ** trả về client trước khi nộp bài |
| `created_at`, `updated_at` | DATETIME(6) | NOT NULL | |

Ràng buộc: UNIQUE `(question_id, display_order)`. Index `media_id`. Số phương án không cố định (nguồn có câu 2 phương án, có câu tới 8), nên không dùng các cột cố định A/B/C/D.

### 4.6 `quizzes`: đề / bộ luyện tập
Định nghĩa một đề: lấy câu từ đâu, bao nhiêu câu, bao lâu.

| Cột | Kiểu | Ràng buộc | Ghi chú |
|---|---|---|---|
| `id` | BIGINT | **PK** | |
| `subject_id` | BIGINT | NOT NULL, **FK → subjects.id** | |
| `chapter_id` | BIGINT | NULL, **FK → chapters.id** | NULL nghĩa là lấy câu từ cả môn |
| `created_by` | BIGINT | NULL, **FK → users.id** | NULL nếu do hệ thống/seed tạo |
| `title` | VARCHAR(255) | NOT NULL | |
| `mode` | VARCHAR(20) | NOT NULL | `PRACTICE` (luyện tập: biết ngay đúng/sai từng câu, không chấm điểm) / `EXAM` (thi thử: chấm khi nộp, thang 10). D-037 |
| `question_count` | INT | NOT NULL | Số câu rút ngẫu nhiên mỗi lượt |
| `time_limit_minutes` | INT | NULL | NULL nghĩa là không giới hạn thời gian |
| `shuffle_questions` | BOOLEAN | NOT NULL, mặc định TRUE | |
| `is_published` | BOOLEAN | NOT NULL, mặc định FALSE | |
| `created_at`, `updated_at` | DATETIME(6) | NOT NULL | |

MVP: khi import, tạo sẵn một đề luyện tập cho mỗi chương và một đề cho cả môn. Đề cả môn có thể chia phần (`quiz_sections`, D-055); khi đó `question_count` là tổng số câu các phần. Đề cố định (mọi người cùng bộ câu) để dành cho sau (xem mục 8).

### 4.7 `quiz_results`: một lượt làm bài
Mỗi lần người học bấm "Bắt đầu" sinh ra một dòng. Khi nộp bài, dòng này được cập nhật điểm.

| Cột | Kiểu | Ràng buộc | Ghi chú |
|---|---|---|---|
| `id` | BIGINT | **PK** | |
| `quiz_id` | BIGINT | NOT NULL, **FK → quizzes.id** | |
| `public_id` | CHAR(36) | NOT NULL, **UNIQUE** | Mã ngẫu nhiên (UUID) dùng trên URL thay cho `id`: khách không có tài khoản, nên id tăng dần sẽ để lộ bài của người khác |
| `user_id` | BIGINT | NULL, **FK → users.id** (thêm ở Phase 7) | NULL nghĩa là khách (D-037: khách được làm bài) |
| `status` | VARCHAR(20) | NOT NULL | `IN_PROGRESS` · `SUBMITTED` · `EXPIRED` |
| `total_questions` | INT | NOT NULL | |
| `correct_count` | INT | NULL | Có giá trị khi đã nộp |
| `score` | DECIMAL(5,2) | NULL | Thang 10, làm tròn 2 chữ số (D-037); chỉ thi thử có điểm |
| `started_at` | DATETIME(6) | NOT NULL | |
| `expires_at` | DATETIME(6) | NULL | Hạn nộp, chụp lúc bắt đầu (đổi thời gian của đề sau đó không ảnh hưởng lượt đang làm); NULL nếu không giới hạn |
| `submitted_at` | DATETIME(6) | NULL | |

Index: `(user_id, started_at)` cho trang lịch sử; `(quiz_id, score)` cho xếp hạng (Phase 9).

### 4.8 `user_answers`: câu trả lời trong một lượt
**Mỗi câu hỏi của lượt làm bài có một dòng**, tạo ngay khi bắt đầu. Nhờ vậy bộ câu được rút ngẫu nhiên và thứ tự câu được "chụp lại", kể cả câu người học bỏ trống.

| Cột | Kiểu | Ràng buộc | Ghi chú |
|---|---|---|---|
| `id` | BIGINT | **PK** | |
| `quiz_result_id` | BIGINT | NOT NULL, **FK → quiz_results.id** (ON DELETE CASCADE) | |
| `question_id` | BIGINT | NOT NULL, **FK → questions.id** | |
| `selected_answer_id` | BIGINT | NULL, **FK → answers.id** | Câu `SINGLE_CHOICE`; NULL nghĩa là chưa chọn / bỏ trống |
| `selected_answer_ids` | JSON | NULL | Câu `MULTIPLE_CHOICE`: id các phương án đã chọn, tăng dần (D-059) |
| `text_answer` | VARCHAR(500) | NULL | Câu `TEXT_INPUT`: câu trả lời đã chuẩn hoá khoảng trắng (D-059) |
| `question_order` | INT | NOT NULL | Thứ tự câu trong lượt làm |
| `is_correct` | BOOLEAN | NULL | Server tính khi nộp bài |
| `answered_at` | DATETIME(6) | NULL | |

Ràng buộc: UNIQUE `(quiz_result_id, question_id)` và UNIQUE `(quiz_result_id, question_order)`.

### 4.9 `quiz_sections`: các phần của đề (D-055)
Đề thi thử theo cấu trúc đề thật, ví dụ Python: 20 câu khái niệm, 6 câu NumPy/Matplotlib/Pandas, 10 câu kết quả in ra… Mỗi lượt rút ngẫu nhiên đủ số câu của từng phần (câu `PUBLISHED` có `category` của phần, trong phạm vi đề), các phần nối nhau theo `position`, xáo trong từng phần. Đề không có dòng nào ở đây thì rút ngẫu nhiên như trước.

| Cột | Kiểu | Ràng buộc | Ghi chú |
|---|---|---|---|
| `id` | BIGINT | **PK** | |
| `quiz_id` | BIGINT | NOT NULL, **FK → quizzes.id** (ON DELETE CASCADE) | |
| `position` | INT | NOT NULL | Thứ tự phần trong đề (1, 2…) |
| `title` | VARCHAR(255) | NOT NULL | Tên phần, hiện trên thẻ đề và cạnh "Câu N/M" khi làm bài |
| `category` | VARCHAR(50) | NOT NULL | Loại câu của phần (`questions.category`) |
| `question_count` | INT | NOT NULL, CHECK > 0 | Số câu rút; phần có ít câu hơn thì lấy hết |
| `created_at`, `updated_at` | DATETIME(6) | NOT NULL | |

Ràng buộc: UNIQUE `(quiz_id, position)`. Import ghi lại toàn bộ các phần mỗi lần (từ `subject.exam` của file import).

### 4.10 `media`: ảnh lưu trong database (D-055)
Hosting chỉ có database và thư mục web; lưu ảnh trong database để import một file là đủ, không phải tải ảnh lên riêng.

| Cột | Kiểu | Ràng buộc | Ghi chú |
|---|---|---|---|
| `id` | BIGINT | **PK** | |
| `sha256` | CHAR(64) | NOT NULL, UNIQUE | Mã băm nội dung: ảnh trùng chỉ lưu một lần; địa chỉ ảnh `/api/v1/media/{sha256}` không bao giờ đổi nội dung nên trình duyệt lưu đệm lâu dài |
| `content_type` | VARCHAR(50) | NOT NULL | `image/png`, `image/svg+xml`, `image/webp`, `image/jpeg` |
| `data` | MEDIUMBLOB | NOT NULL | Tối đa 1 MB mỗi ảnh (import kiểm tra) |
| `created_at` | DATETIME(6) | NOT NULL | |

Import tự xoá ảnh không còn phương án nào dùng.

### 4.11 `reference_entries`: bảng tra cứu của môn (D-059)
Ví dụ lệnh Kali/Linux của môn An toàn thông tin. Không ai "làm" mục tra cứu nên import xoá và ghi lại toàn bộ mỗi lần.

| Cột | Kiểu | Ràng buộc | Ghi chú |
|---|---|---|---|
| `id` | BIGINT | **PK** | |
| `subject_id` | BIGINT | NOT NULL, **FK → subjects.id** (ON DELETE CASCADE) | |
| `group_title` | VARCHAR(255) | NOT NULL | Tên nhóm, ví dụ "Mạng và Nmap" |
| `term` | VARCHAR(255) | NOT NULL | Lệnh / thuật ngữ |
| `description` | TEXT | NOT NULL | Ý nghĩa (`code`, **đậm** như phần lý thuyết) |
| `example` | TEXT | NULL | Ví dụ dùng |
| `display_order` | INT | NOT NULL | Thứ tự trong file import |
| `created_at`, `updated_at` | DATETIME(6) | NOT NULL | |

Ràng buộc: UNIQUE `(subject_id, display_order)`.

## 5. Quan hệ giữa các bảng

| Quan hệ | Kiểu | Giải thích |
|---|---|---|
| Subject → Chapter | 1 – N | Một môn có nhiều chương |
| Chapter → Question | 1 – N | Một chương có nhiều câu hỏi |
| Question → Answer | 1 – N | Một câu có ≥ 2 phương án |
| Subject → Quiz | 1 – N | Một môn có nhiều đề |
| Chapter → Quiz | 0..1 – N | Đề có thể giới hạn trong một chương, hoặc lấy cả môn |
| User → Quiz | 0..1 – N | Đề do người dùng/admin tạo (tuỳ chọn) |
| Quiz → QuizResult | 1 – N | Một đề được làm nhiều lượt |
| User → QuizResult | 0..1 – N | Một người làm nhiều lượt; khách thì `user_id` NULL |
| QuizResult → UserAnswer | 1 – N | Một lượt gồm nhiều câu |
| Question → UserAnswer | 1 – N | Một câu xuất hiện trong nhiều lượt làm |
| Answer → UserAnswer | 0..1 – N | Phương án được chọn (có thể bỏ trống) |
| Quiz → QuizSection | 1 – N | Đề thi thử chia phần (có thể không có phần nào) |
| Media → Answer | 0..1 – N | Một ảnh dùng cho nhiều phương án (cùng nội dung) |

## 6. Ví dụ ánh xạ từ tài liệu nguồn

| Tài liệu | subjects | chapters | questions | answers |
|---|---|---|---|---|
| GDQP, Bài 2, Câu 1 (tr.2) | `slug=gdqp` | `code=BAI-02`, `display_order=2` | `SINGLE_CHOICE`, `status=PUBLISHED`, `source_label="Bài 2 – Câu 1"`, `source_page=2` | 4 dòng; phương án chữ đỏ có `is_correct=TRUE` |
| GDQP, Bài 7, Câu 4 ("Tất cả đáp án đều đúng") | | | `shuffle_answers=FALSE` | |
| GDQP, Bài 4, Câu 13 (G2) | | | `status=NEEDS_REVIEW`, `review_note="Chỉ tô đỏ một phần phương án A"` | |
| Python w02.1 HW, câu 5 (có code) | `slug=python` | theo quyết định P13 | `content` = đề, `code_snippet` = `a = 4 + 0j, b = 2 - j, c = a + b` | 4 dòng |
| Python w03 HW, câu 20 (không có đáp án) | | | `status=DRAFT`, `review_note="Tài liệu không có đáp án"` | 4 dòng, tất cả `is_correct=FALSE` |

## 7. Dữ liệu trung gian khi import

Câu hỏi đi từ PDF vào database qua một file JSON trung gian (**đã chốt ở Phase 4**, D-029, D-030):

```
PDF (chỉ đọc) ──scripts/extract_<môn>.py──► database/seed/<slug>/generated/import.json + review.md
                                            (không commit; tạo lại từ PDF bất cứ lúc nào)
       database/seed/<slug>/subject.json ──┘  (commit: tên môn, tên bài, quyết định về đáp án)

import.json ──node scripts/admin.mjs import <slug>──► POST /api/v1/admin/import ──► kiểm tra toàn bộ ──► ghi trong một transaction
```

Định dạng `import.json` (kiểm tra ở `backend-php/public/api/lib/import.php`, hàm `validate_import`):

```json
{
  "formatVersion": 1,
  "subject": {
    "slug": "gdqp", "name": "Giáo dục quốc phòng và an ninh",
    "code": null, "description": null, "displayOrder": 1, "published": true
  },
  "chapters": [
    {
      "code": "Bài 1",
      "title": "Đối tượng, nhiệm vụ, phương pháp nghiên cứu môn học",
      "displayOrder": 1,
      "questions": [
        {
          "type": "SINGLE_CHOICE",
          "content": "Nội dung chương trình giáo dục quốc phòng và an ninh Học phần I là:",
          "codeSnippet": null,
          "explanation": null,
          "shuffleAnswers": true,
          "status": "PUBLISHED",
          "reviewNote": null,
          "source": { "file": "1.CÓ ĐÁP ÁN - CĐ HỆ THỐNG CÂU HỎI ÔN TẬP LT CĐ-ĐH.pdf", "page": 1, "label": "Bài 1 – Câu 1" },
          "answers": [
            { "content": "Đường lối quốc phòng và an ninh của Đảng Cộng sản Việt Nam.", "correct": true },
            { "content": "Đường lối cách mạng của Đảng Cộng sản Việt Nam.", "correct": false }
          ]
        }
      ]
    }
  ]
}
```

Quy tắc khi import (kiểm tra **toàn bộ** file trước, có lỗi thì không ghi gì và liệt kê mọi lỗi):
- Mọi trường bắt buộc phải có; độ dài không vượt cột trong database. `shuffleAnswers` bắt buộc ghi rõ.
- Mỗi câu có ít nhất 2 phương án; câu `SINGLE_CHOICE` có tối đa 1 phương án đúng; câu `PUBLISHED` có **đúng 1** phương án đúng.
- Thứ tự phương án giữ đúng thứ tự trong file (1 = A, 2 = B…).
- Câu soạn thêm, không có trong tài liệu nguồn, ghi `"authored": true` (không bắt buộc, thiếu là false; D-053). Đổi được cả với câu đã có người làm.
- Phương án của câu điền khuyết có thể ghi thêm `"blanks": ["if", "==", ":"]` (không bắt buộc, mỗi giá trị không được trống; D-048). `content` vẫn ghi đủ chữ của phương án.
- Đề thi thử chia phần (D-055, không bắt buộc): `subject.exam = { "timeLimitMinutes": 60, "sections": [{ "category": "khai-niem", "title": "Khái niệm cơ bản", "questionCount": 20 }, …] }`. Loại câu không trùng giữa các phần; mỗi loại phải có ít nhất 1 câu `PUBLISHED`. Không có `exam`: đề cả môn 40 câu / 45 phút, rút ngẫu nhiên.
- Câu có thể ghi `"category"` (chữ thường, số, gạch ngang; tối đa 50 ký tự) để thuộc một phần của đề.
- Phương án là hình ghi thêm `"image": { "contentType": "image/png", "data": "<base64>" }` (tối đa 1 MB); `content` là mô tả hình.
- D-059 (đều không bắt buộc):
  - `type` của câu: `SINGLE_CHOICE`, `MULTIPLE_CHOICE` (≥ 2 phương án, câu `PUBLISHED` ≥ 1 phương án đúng), `TEXT_INPUT` (`answers` là các cách viết được chấp nhận, ≥ 1 dòng, mọi dòng `"correct": true`, mỗi dòng ≤ 500 ký tự).
  - `hint` của câu (≤ 1000 ký tự).
  - `theory` của bài (thêm hình minh hoạ D-063: `flow` với `steps`, `layers` với `items` / `top` / `bottom`, `tiles` với `items`; mỗi ô `{ "label" | "title", "note" | "text", "tone", "icon" }`, cả hình có `caption`): `[{ "type": "heading", "text": "…" }, { "type": "paragraph", "text": "… `lệnh` … **đậm** …" }, { "type": "list", "items": ["…"], "ordered": false }, { "type": "table", "headers": ["…"], "rows": [["…"]] }, { "type": "code", "code": "…", "caption": "…", "language": "python" }, { "type": "note", "tone": "info|tip|warning", "title": "…", "text": "…" }]`. Bảng: mọi dòng đủ số cột.
  - `reference` ở gốc file: `[{ "title": "Nhóm", "entries": [{ "term": "nmap -sV", "description": "…", "example": "…" }] }]`; mục không trùng trong một nhóm.
- `source.file` và `source.label` bắt buộc và không trùng trong một môn: đây là khoá để import lại khớp câu cũ với câu mới.
- Slug đã có trong database: dừng, trừ khi chạy với `--replace` để **cập nhật** môn đó (Phase 5, an toàn với bài làm đã có):
  - Bài khớp theo `displayOrder`; câu khớp theo nguồn. Câu khớp được thì sửa tại chỗ, giữ id câu và id phương án (số phương án đổi thì ghi lại phương án, trừ khi câu đã có người làm: báo lỗi).
  - Câu đã có người làm: phương án khớp theo vị trí nên chỉ được đổi đáp án đúng, sửa ký tự in ấn (D-043), hoặc đổi cách viết khi phương án khai báo thêm `"previousContent"` (nội dung cũ, không bắt buộc, không lưu vào database; D-046) và nội dung cũ đó khớp phương án đang lưu ở cùng vị trí. Khác đi (ví dụ tài liệu đảo thứ tự phương án) thì báo lỗi.
  - Câu không còn trong file: xoá nếu chưa ai làm; đã có người làm thì chuyển `ARCHIVED`.
  - Bài không còn trong file: xoá cùng đề của bài; nếu bài còn câu hoặc đề đã có người làm thì báo lỗi.
- Mỗi lần import tạo/cập nhật đề mặc định: mỗi bài một đề `PRACTICE` 20 câu, cả môn một đề `EXAM` (40 câu / 45 phút, hoặc theo `subject.exam`). Ảnh không còn phương án nào dùng bị xoá.

## 8. Chưa làm ngay, để mở rộng sau

| Nhu cầu | Cách mở rộng (không phá schema hiện tại) |
|---|---|
| Đề cố định (mọi người cùng bộ câu) | Thêm bảng `quiz_questions (quiz_id, question_id, question_order)` |
| Ảnh trong đề câu hỏi | Đã có bảng `media` (ảnh của phương án, D-055); thêm cột `questions.media_id` khi cần |
| Thẻ / độ khó | Thêm `tags`, `question_tags` hoặc cột `difficulty` |
| Xếp hạng, thống kê (Phase 9) | Tính từ `quiz_results` / `user_answers`; chỉ thêm bảng tổng hợp khi thật sự chậm |

## 9. Quản lý thay đổi schema

Mỗi thay đổi schema là một file SQL có đánh số trong `backend-php/public/api/migrations/` (`V1__create_content_tables.sql` … `V5__exam_sections_and_media.sql`), lưu trong Git và có trong gói tải lên hosting. Chạy bằng `node scripts/admin.mjs migrate` (API quản trị, D-056): chỉ chạy file có version chưa ghi trong bảng `flyway_schema_history`. Bảng này giữ đúng cấu trúc và cách tính checksum của Flyway (D-009, thời bản Java), nên database đã tạo bằng bản Java dùng tiếp được.

Quy tắc: **không sửa file migration đã chạy**; muốn đổi schema thì tạo file mới với số tiếp theo. Migration phải chạy được trên MySQL 8 và MariaDB 10.5 (không ghi `COLLATE utf8mb4_0900_ai_ci`). Lệnh đổi cấu trúc bảng tự commit nên không rollback được: migration lỗi giữa chừng thì API báo câu lệnh lỗi, phải sửa tay rồi chạy lại.
