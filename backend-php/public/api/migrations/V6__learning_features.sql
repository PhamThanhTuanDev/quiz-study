-- =====================================================================
-- V6 (D-059): tính năng học kiểu W3Schools / Hyperskill, dùng chung cho mọi môn.
--   chapters.theory                  : lý thuyết của bài, danh sách khối nội dung (JSON; xem docs/database-design.md §7)
--   questions.hint                   : gợi ý hiện ở chế độ luyện tập trước khi trả lời
--   user_answers.selected_answer_ids : lựa chọn của câu chọn nhiều đáp án (MULTIPLE_CHOICE), mảng id phương án
--   user_answers.text_answer         : câu trả lời gõ vào của câu tự luận ngắn (TEXT_INPUT, ví dụ gõ lệnh)
--   reference_entries                : bảng tra cứu của môn (ví dụ lệnh Kali/Linux), có nhóm và thứ tự
-- Chỉ thêm cột cho phép NULL và bảng mới: dữ liệu, lượt làm cũ giữ nguyên. Câu SINGLE_CHOICE vẫn dùng selected_answer_id.
-- Bảng mới không ghi COLLATE: dùng mặc định của database (MySQL 8 trên máy dev, MariaDB trên hosting).
-- =====================================================================

ALTER TABLE chapters ADD COLUMN theory JSON NULL AFTER description;
ALTER TABLE questions ADD COLUMN hint TEXT NULL AFTER explanation;
ALTER TABLE user_answers ADD COLUMN selected_answer_ids JSON NULL AFTER selected_answer_id;
ALTER TABLE user_answers ADD COLUMN text_answer VARCHAR(500) NULL AFTER selected_answer_ids;

CREATE TABLE reference_entries (
    id            BIGINT       NOT NULL AUTO_INCREMENT,
    subject_id    BIGINT       NOT NULL,
    -- Nhóm hiển thị, ví dụ "Quyền và người dùng"; các mục cùng nhóm liền nhau theo display_order.
    group_title   VARCHAR(255) NOT NULL,
    term          VARCHAR(255) NOT NULL,
    description   TEXT         NOT NULL,
    example       TEXT         NULL,
    display_order INT          NOT NULL,
    created_at    DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at    DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    CONSTRAINT pk_reference_entries PRIMARY KEY (id),
    -- Bảng tra cứu là một phần của môn, import thay toàn bộ mỗi lần.
    CONSTRAINT fk_reference_entries_subject FOREIGN KEY (subject_id) REFERENCES subjects (id) ON DELETE CASCADE,
    CONSTRAINT uk_reference_entries_subject_order UNIQUE (subject_id, display_order)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4;
