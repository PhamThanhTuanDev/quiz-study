<?php

declare(strict_types=1);

/**
 * Lượt làm bài: bắt đầu, mở lại, lưu lựa chọn, nộp bài. Chấm điểm ở server (D-037), giống hệt bản Spring Boot:
 * - Luyện tập: chấm từng câu ngay khi trả lời, câu đã trả lời thì khoá; không nộp bài, không có điểm.
 * - Thi thử: lưu và đổi lựa chọn tới khi nộp; nộp (hoặc hết giờ) thì chấm cả bài, thang 10.
 * Thi thử quá hạn được chấm "lười": yêu cầu đầu tiên tới sau hạn (mở lại, lưu, nộp) sẽ chấm với các câu đã lưu
 * và chuyển sang EXPIRED. Mọi thao tác ghi khoá dòng của lượt làm (SELECT … FOR UPDATE), nên hai yêu cầu cùng lúc
 * không chen nhau. Đáp án đúng chỉ được gửi ra khi được phép (D-037, D-038).
 * Ba loại câu (D-059): một đáp án (SINGLE_CHOICE), chọn nhiều đáp án (MULTIPLE_CHOICE, đúng khi chọn đủ và chỉ
 * các phương án đúng), gõ câu trả lời (TEXT_INPUT, đúng khi khớp một đáp án chấp nhận sau khi chuẩn hoá khoảng trắng).
 */

/** Cho phép trễ một chút sau hạn nộp (độ trễ mạng khi bấm lưu/nộp đúng lúc đồng hồ về 0). */
const DEADLINE_GRACE_MICROS = 10 * MICROS_PER_SECOND;

const STATUS_IN_PROGRESS = 'IN_PROGRESS';

const TYPE_MULTIPLE_CHOICE = 'MULTIPLE_CHOICE';
const TYPE_TEXT_INPUT = 'TEXT_INPUT';
/** Độ dài tối đa của câu trả lời gõ vào (cột user_answers.text_answer). */
const TEXT_ANSWER_MAX_LENGTH = 500;

/** Ôn câu làm sai (D-059): tối đa số câu mỗi lượt, và tên đề ẩn của mỗi môn chứa các lượt ôn. */
const REVIEW_MAX_QUESTIONS = 50;
const REVIEW_QUIZ_TITLE = 'Ôn lại câu đã làm sai';
/** Đề ẩn của "Câu hỏi của ngày" (D-061): mỗi ngày một câu, như nhau với mọi người học của môn. */
const DAILY_QUIZ_TITLE = 'Câu hỏi của ngày';

/** POST /quizzes/{quizId}/attempts: rút câu và tạo lượt làm mới. Thời gian làm bài chỉ áp dụng cho thi thử. */
function start_attempt(int $quizId): array
{
    $quiz = db_one(
        'SELECT z.id, z.subject_id, z.chapter_id, z.mode, z.question_count, z.time_limit_minutes, z.shuffle_questions,
                z.is_published, s.is_published AS subject_published
           FROM quizzes z JOIN subjects s ON s.id = z.subject_id
          WHERE z.id = ?',
        [$quizId],
    );
    if ($quiz === null || !$quiz['is_published'] || !$quiz['subject_published']) {
        throw HttpError::notFound('Không tìm thấy đề này.');
    }
    $chapterId = $quiz['chapter_id'] === null ? null : (int) $quiz['chapter_id'];
    $sections = quiz_sections($quizId);
    if ($sections === []) {
        $drawn = draw_questions(candidate_ids((int) $quiz['subject_id'], $chapterId, null), (int) $quiz['question_count'], (bool) $quiz['shuffle_questions']);
    } else {
        // Đề chia phần (D-055): rút riêng từng phần theo loại câu, các phần nối nhau theo thứ tự như đề thật;
        // câu chỉ xáo trong từng phần.
        $drawn = [];
        foreach ($sections as $section) {
            $ids = candidate_ids((int) $quiz['subject_id'], $chapterId, $section['category']);
            $drawn = [...$drawn, ...draw_questions($ids, $section['question_count'], (bool) $quiz['shuffle_questions'])];
        }
    }
    if ($drawn === []) {
        throw HttpError::conflict('Đề này chưa có câu hỏi nào để làm.');
    }

    $now = now_micros();
    $expiresAt = $quiz['mode'] === 'EXAM' && $quiz['time_limit_minutes'] !== null
        ? $now + (int) $quiz['time_limit_minutes'] * 60 * MICROS_PER_SECOND
        : null;
    $publicId = in_transaction(static fn (): string => create_attempt($quizId, $drawn, $now, $expiresAt));
    return attempt_response(load_attempt($publicId), $now);
}

/**
 * POST /subjects/{slug}/review-attempts (D-059): lượt luyện tập gồm đúng các câu người học đã làm sai (danh sách
 * lưu trên trình duyệt, vì chưa có đăng nhập). Câu không còn dùng được (đã lưu trữ, khác môn) thì bỏ qua.
 *
 * @param list<int> $questionIds
 */
function start_review_attempt(string $slug, array $questionIds): array
{
    $subject = find_published_subject($slug);
    $questionIds = array_values(array_unique($questionIds));
    if ($questionIds === [] || count($questionIds) > REVIEW_MAX_QUESTIONS) {
        throw HttpError::badRequest('Dữ liệu gửi lên không hợp lệ.', [
            'errors' => [['field' => 'questionIds', 'message' => 'Cần từ 1 đến ' . REVIEW_MAX_QUESTIONS . ' câu']],
        ]);
    }
    $usable = array_map('intval', array_column(db_all(
        'SELECT q.id FROM questions q JOIN chapters c ON c.id = q.chapter_id
          WHERE c.subject_id = ? AND q.status = ? AND q.id IN (' . placeholders(count($questionIds)) . ')',
        [$subject['id'], USABLE_STATUS, ...$questionIds],
    ), 'id'));
    if ($usable === []) {
        throw HttpError::conflict('Các câu này không còn trong môn học, không ôn lại được.');
    }
    $now = now_micros();
    $publicId = in_transaction(static function () use ($subject, $usable, $now): string {
        return create_attempt(hidden_quiz_id((int) $subject['id'], REVIEW_QUIZ_TITLE), draw_questions($usable, count($usable), true), $now, null);
    });
    return attempt_response(load_attempt($publicId), $now);
}

/**
 * Câu hỏi của ngày (D-061): một lượt luyện tập 1 câu, chọn cố định theo môn + ngày (ngày do trình duyệt gửi, theo giờ
 * của người học), nên trong một ngày ai cũng gặp cùng một câu và câu đổi khi sang ngày mới.
 */
function start_daily_attempt(string $slug, string $date): array
{
    if (preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $date, $parts) !== 1 || !checkdate((int) $parts[2], (int) $parts[3], (int) $parts[1])) {
        throw invalid_answer('date', 'Ngày phải có dạng YYYY-MM-DD');
    }
    $subject = find_published_subject($slug);
    $ids = array_map('intval', array_column(db_all(
        'SELECT q.id FROM questions q JOIN chapters c ON c.id = q.chapter_id WHERE c.subject_id = ? AND q.status = ? ORDER BY q.id',
        [$subject['id'], USABLE_STATUS],
    ), 'id'));
    if ($ids === []) {
        throw HttpError::conflict('Môn này chưa có câu hỏi nào.');
    }
    $questionId = $ids[daily_index($slug, $date, count($ids))];
    $now = now_micros();
    $publicId = in_transaction(static function () use ($subject, $questionId, $now): string {
        return create_attempt(hidden_quiz_id((int) $subject['id'], DAILY_QUIZ_TITLE), [$questionId], $now, null);
    });
    return attempt_response(load_attempt($publicId), $now);
}

/** Vị trí câu của ngày trong danh sách câu (cố định theo môn + ngày). */
function daily_index(string $slug, string $date, int $count): int
{
    return crc32("$slug|$date") % $count;
}

/**
 * Đề ẩn chứa các lượt ôn câu sai của một môn: chế độ luyện tập, không thuộc bài nào, không publish nên không hiện
 * trong danh sách đề và không bắt đầu được bằng POST /quizzes/{id}/attempts. Chưa có thì tạo.
 */
function hidden_quiz_id(int $subjectId, string $title): int
{
    $quiz = db_one(
        "SELECT id FROM quizzes WHERE subject_id = ? AND mode = 'PRACTICE' AND chapter_id IS NULL AND is_published = FALSE AND title = ?
          ORDER BY id LIMIT 1",
        [$subjectId, $title],
    );
    if ($quiz !== null) {
        return (int) $quiz['id'];
    }
    db_execute(
        "INSERT INTO quizzes (subject_id, chapter_id, title, mode, question_count, time_limit_minutes, shuffle_questions, is_published)
         VALUES (?, NULL, ?, 'PRACTICE', ?, NULL, TRUE, FALSE)",
        [$subjectId, $title, REVIEW_MAX_QUESTIONS],
    );
    return (int) db()->lastInsertId();
}

/**
 * Ghi lượt làm mới với các câu đã rút (gọi trong transaction).
 *
 * @param list<int> $drawn id câu theo thứ tự trong lượt làm
 * @return string mã lượt làm (UUID)
 */
function create_attempt(int $quizId, array $drawn, int $now, ?int $expiresAt): string
{
    $publicId = uuid_v4();
    db_execute(
        'INSERT INTO quiz_results (public_id, quiz_id, status, total_questions, started_at, expires_at)
         VALUES (?, ?, ?, ?, ?, ?)',
        [$publicId, $quizId, STATUS_IN_PROGRESS, count($drawn), micros_to_db($now), micros_to_db($expiresAt)],
    );
    $attemptId = (int) db()->lastInsertId();
    $values = [];
    foreach ($drawn as $index => $questionId) {
        array_push($values, $attemptId, $questionId, $index + 1);
    }
    db_execute(
        'INSERT INTO user_answers (quiz_result_id, question_id, question_order) VALUES '
            . implode(', ', array_fill(0, count($drawn), '(?, ?, ?)')),
        $values,
    );
    return $publicId;
}

/**
 * Id các câu PUBLISHED có thể rút: cả môn hoặc một bài, và (nếu có) chỉ một loại câu.
 *
 * @return list<int>
 */
function candidate_ids(int $subjectId, ?int $chapterId, ?string $category): array
{
    $sql = $chapterId !== null
        ? 'SELECT q.id FROM questions q WHERE q.chapter_id = ? AND q.status = ?'
        : 'SELECT q.id FROM questions q JOIN chapters c ON c.id = q.chapter_id WHERE c.subject_id = ? AND q.status = ?';
    $params = [$chapterId ?? $subjectId, USABLE_STATUS];
    if ($category !== null) {
        $sql .= ' AND q.category = ?';
        $params[] = $category;
    }
    return array_map('intval', array_column(db_all($sql, $params), 'id'));
}

/** GET /attempts/{attemptId}: mở lại lượt làm (tải lại trang). Thi thử đã quá hạn thì được chấm và trả về kết quả. */
function get_attempt(string $publicId): array
{
    $attempt = load_attempt($publicId);
    $now = now_micros();
    if (is_overdue($attempt, $now)) {
        // Chỉ khoá dòng khi phải chấm bài quá hạn; mở lại bình thường (kể cả luyện tập) không khoá.
        in_transaction(static function () use ($publicId, $now): void {
            expire_if_overdue(load_attempt($publicId, true), $now);
        });
        $attempt = load_attempt($publicId);
    }
    return attempt_response($attempt, $now);
}

/**
 * PUT /attempts/{attemptId}/answers/{questionId}: lưu câu trả lời cho một câu.
 * Luyện tập: chấm ngay và trả phản hồi; thi thử: chỉ lưu.
 *
 * @param array{answerId: ?int, answerIds: ?list<int>, text: ?string} $payload body đã đọc (read_answer_payload)
 */
function save_answer(string $publicId, int $questionId, array $payload): array
{
    $pdo = db();
    $pdo->beginTransaction();
    try {
        $attempt = load_attempt($publicId, true);
        $now = now_micros();
        if (expire_if_overdue($attempt, $now)) {
            // Lưu sau hạn: giữ kết quả chấm (commit) rồi mới báo lỗi.
            $pdo->commit();
            throw HttpError::conflict('Đã hết giờ làm bài. Bài đã được chấm với các câu đã lưu.');
        }
        if ($attempt['status'] !== STATUS_IN_PROGRESS) {
            throw HttpError::conflict('Bài này đã nộp, không sửa được nữa.');
        }
        $userAnswer = null;
        foreach ($attempt['answers'] as $candidate) {
            if ($candidate['question_id'] === $questionId) {
                $userAnswer = $candidate;
                break;
            }
        }
        if ($userAnswer === null) {
            throw HttpError::notFound('Câu hỏi này không có trong lượt làm.');
        }
        $question = $attempt['questions'][$questionId];
        // Thi thử: bỏ chọn hết / xoá chữ đã gõ là xoá câu trả lời (câu thành bỏ trống). Luyện tập phải có câu trả lời.
        $stored = answer_to_store($question, $payload, $attempt['mode'] === 'EXAM');

        $feedback = null;
        $columns = 'selected_answer_id = ?, selected_answer_ids = ?, text_answer = ?, answered_at = ?';
        $values = [
            $stored['selected_answer_id'],
            $stored['selected_answer_ids'] === null ? null : json_encode($stored['selected_answer_ids'], JSON_THROW_ON_ERROR),
            $stored['text_answer'],
            micros_to_db($now),
        ];
        if ($attempt['mode'] === 'PRACTICE') {
            if (is_answered($userAnswer)) {
                throw HttpError::conflict('Câu này đã trả lời. Ở chế độ luyện tập không đổi được đáp án.');
            }
            db_execute("UPDATE user_answers SET $columns, is_correct = ? WHERE id = ?",
                [...$values, is_answer_correct($stored, $question) ? 1 : 0, $userAnswer['id']]);
            $feedback = feedback($stored, $question);
        } else {
            db_execute("UPDATE user_answers SET $columns WHERE id = ?", [...$values, $userAnswer['id']]);
        }
        $pdo->commit();
        return [
            'questionId' => $questionId,
            'selectedAnswerId' => $stored['selected_answer_id'],
            'selectedAnswerIds' => $stored['selected_answer_ids'],
            'textAnswer' => $stored['text_answer'],
            'feedback' => $feedback,
        ];
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $error;
    }
}

/**
 * POST /attempts/{attemptId}/submit: nộp bài thi thử và chấm điểm. Nộp sau hạn (quá thời gian cho phép trễ) thì
 * vẫn chấm, trạng thái EXPIRED. Bài đã kết thúc thì trả lại kết quả đã có (nộp lại khi mất phản hồi của lần trước
 * không bị báo lỗi).
 */
function submit_attempt(string $publicId): array
{
    $now = now_micros();
    in_transaction(static function () use ($publicId, $now): void {
        $attempt = load_attempt($publicId, true);
        if ($attempt['mode'] === 'PRACTICE') {
            throw HttpError::conflict('Chế độ luyện tập không cần nộp bài.');
        }
        if ($attempt['status'] === STATUS_IN_PROGRESS && !expire_if_overdue($attempt, $now)) {
            grade($attempt, 'SUBMITTED', $now);
        }
    });
    return attempt_response(load_attempt($publicId), $now);
}

/**
 * Lượt làm kèm thông tin đề, các câu theo thứ tự và câu hỏi (đã nạp phương án).
 *
 * @param bool $forUpdate khoá dòng quiz_results tới hết transaction (chỉ khoá bảng này, không khoá đề/môn)
 */
function load_attempt(string $publicId, bool $forUpdate = false): array
{
    $attempt = db_one(
        'SELECT id, public_id, quiz_id, status, total_questions, correct_count, score, started_at, expires_at, submitted_at
           FROM quiz_results WHERE public_id = ?' . ($forUpdate ? ' FOR UPDATE' : ''),
        [$publicId],
    );
    if ($attempt === null) {
        throw HttpError::notFound('Không tìm thấy lượt làm bài này.');
    }
    $quiz = db_one(
        'SELECT z.title, z.mode, z.is_published, s.slug, s.name FROM quizzes z JOIN subjects s ON s.id = z.subject_id WHERE z.id = ?',
        [$attempt['quiz_id']],
    );
    $answers = db_all(
        'SELECT id, question_id, selected_answer_id, selected_answer_ids, text_answer, question_order FROM user_answers
          WHERE quiz_result_id = ? ORDER BY question_order',
        [$attempt['id']],
    );
    $questionIds = array_map('intval', array_column($answers, 'question_id'));
    $questions = [];
    if ($questionIds !== []) {
        $options = answers_of($questionIds);
        $rows = db_all(
            'SELECT id, chapter_id, question_type, category, content, code_snippet, explanation, hint, shuffle_answers, is_authored
               FROM questions WHERE id IN (' . placeholders(count($questionIds)) . ')',
            $questionIds,
        );
        foreach ($rows as $row) {
            $id = (int) $row['id'];
            $questions[$id] = $row + ['answers' => $options[$id] ?? []];
        }
    }
    return [
        'id' => (int) $attempt['id'],
        'public_id' => $attempt['public_id'],
        'quiz_id' => (int) $attempt['quiz_id'],
        'quiz_title' => $quiz['title'],
        'mode' => $quiz['mode'],
        // Đề ẩn chỉ có "Ôn lại câu đã làm sai" và "Câu hỏi của ngày" (hidden_quiz_id).
        'is_review' => !(bool) $quiz['is_published'] && $quiz['title'] === REVIEW_QUIZ_TITLE,
        'is_daily' => !(bool) $quiz['is_published'] && $quiz['title'] === DAILY_QUIZ_TITLE,
        'subject_slug' => $quiz['slug'],
        'subject_name' => $quiz['name'],
        'status' => $attempt['status'],
        'total_questions' => (int) $attempt['total_questions'],
        'correct_count' => $attempt['correct_count'] === null ? null : (int) $attempt['correct_count'],
        'score' => $attempt['score'],
        'started_at' => db_to_micros($attempt['started_at']),
        'expires_at' => db_to_micros($attempt['expires_at']),
        'submitted_at' => db_to_micros($attempt['submitted_at']),
        'answers' => array_map(static fn (array $row): array => [
            'id' => (int) $row['id'],
            'question_id' => (int) $row['question_id'],
            'selected_answer_id' => $row['selected_answer_id'] === null ? null : (int) $row['selected_answer_id'],
            // Cột JSON: MariaDB trả về dạng chuỗi.
            'selected_answer_ids' => $row['selected_answer_ids'] === null
                ? null
                : array_map('intval', json_decode($row['selected_answer_ids'], true, 512, JSON_THROW_ON_ERROR)),
            'text_answer' => $row['text_answer'],
            'question_order' => (int) $row['question_order'],
        ], $answers),
        'questions' => $questions,
        // Tên phần theo loại câu, để hiện "câu này thuộc phần nào" (đề không chia phần: rỗng).
        'section_titles' => array_column(quiz_sections((int) $attempt['quiz_id']), 'title', 'category'),
    ];
}

/** Thi thử đang làm mà đã quá hạn, kể cả thời gian cho phép trễ. */
function is_overdue(array $attempt, int $now): bool
{
    return $attempt['status'] === STATUS_IN_PROGRESS
        && $attempt['expires_at'] !== null
        && $now - DEADLINE_GRACE_MICROS >= $attempt['expires_at'];
}

/**
 * Chấm bài quá hạn và chuyển EXPIRED. Thời điểm kết thúc ghi là hạn nộp (bài hết giờ lúc đó),
 * không phải lúc có người mở lại bài.
 */
function expire_if_overdue(array $attempt, int $now): bool
{
    if (!is_overdue($attempt, $now)) {
        return false;
    }
    grade($attempt, 'EXPIRED', $attempt['expires_at']);
    return true;
}

/** Chấm cả bài: câu bỏ trống tính là sai; điểm thang 10. */
function grade(array $attempt, string $status, int $finishedAt): void
{
    $correct = 0;
    foreach ($attempt['answers'] as $userAnswer) {
        $isCorrect = is_answer_correct($userAnswer, $attempt['questions'][$userAnswer['question_id']]);
        $correct += $isCorrect ? 1 : 0;
        db_execute('UPDATE user_answers SET is_correct = ? WHERE id = ?', [$isCorrect ? 1 : 0, $userAnswer['id']]);
    }
    db_execute(
        'UPDATE quiz_results SET status = ?, correct_count = ?, score = ?, submitted_at = ? WHERE id = ?',
        [$status, $correct, score($correct, count($attempt['answers'])), micros_to_db($finishedAt), $attempt['id']],
    );
}

/**
 * Điểm thang 10, 2 chữ số thập phân, làm tròn nửa lên (D-037). Tính bằng số nguyên (phần trăm điểm) để không
 * lệch do số thực: round_half_up(1000 * đúng / tổng).
 */
function score(int $correct, int $total): string
{
    $hundredths = intdiv(2000 * $correct + $total, 2 * $total);
    return sprintf('%d.%02d', intdiv($hundredths, 100), $hundredths % 100);
}

/** Lượt làm → JSON trả về (AttemptResponse của bản Java). */
function attempt_response(array $attempt, int $now): array
{
    $inProgress = $attempt['status'] === STATUS_IN_PROGRESS;
    $isPractice = $attempt['mode'] === 'PRACTICE';
    $questions = [];
    foreach ($attempt['answers'] as $userAnswer) {
        $question = $attempt['questions'][$userAnswer['question_id']];
        // Luyện tập: câu đã trả lời (đã khoá). Thi thử: bài đã nộp hoặc hết giờ (xem lại mọi câu).
        $mayReveal = $isPractice ? is_answered($userAnswer) : !$inProgress;
        $isText = $question['question_type'] === TYPE_TEXT_INPUT;
        $questions[] = [
            'questionId' => (int) $question['id'],
            'order' => $userAnswer['question_order'],
            // Bài chứa câu: giao diện ghi tiến độ theo bài và danh sách câu sai (localStorage, D-060).
            'chapterId' => (int) $question['chapter_id'],
            'type' => $question['question_type'],
            'content' => $question['content'],
            'codeSnippet' => $question['code_snippet'],
            // Câu gõ câu trả lời: "phương án" là các đáp án chấp nhận, không bao giờ gửi ra khi đang làm.
            'answers' => $isText ? [] : array_map(static fn (array $option): array => [
                'id' => $option['id'],
                'content' => $option['content'],
                'blanks' => $option['blanks'],
                'imageUrl' => $option['imageUrl'],
            ], shuffled_options($attempt['public_id'], $question)),
            'selectedAnswerId' => $userAnswer['selected_answer_id'],
            'selectedAnswerIds' => $userAnswer['selected_answer_ids'],
            'textAnswer' => $userAnswer['text_answer'],
            // Gợi ý chỉ có ở luyện tập (như "See hint" của Hyperskill); thi thử không gợi ý.
            'hint' => $isPractice ? $question['hint'] : null,
            'feedback' => $mayReveal ? feedback($userAnswer, $question) : null,
            'authored' => (bool) $question['is_authored'],
            'sectionTitle' => $attempt['section_titles'][$question['category'] ?? ''] ?? null,
        ];
    }
    $result = null;
    if ($attempt['score'] !== null) {
        $unanswered = count(array_filter($attempt['answers'], static fn (array $a): bool => !is_answered($a)));
        $result = [
            'correctCount' => $attempt['correct_count'],
            'unansweredCount' => $unanswered,
            'totalQuestions' => $attempt['total_questions'],
            'score' => (float) $attempt['score'],
            'submittedAt' => micros_to_iso($attempt['submitted_at']),
        ];
    }
    $remaining = null;
    if ($attempt['expires_at'] !== null && $inProgress) {
        $remaining = max(0, intdiv($attempt['expires_at'] - $now, MICROS_PER_SECOND));
    }
    return [
        'id' => $attempt['public_id'],
        'quizId' => $attempt['quiz_id'],
        'quizTitle' => $attempt['quiz_title'],
        'mode' => $attempt['mode'],
        'review' => $attempt['is_review'],
        'daily' => $attempt['is_daily'],
        'subjectSlug' => $attempt['subject_slug'],
        'subjectName' => $attempt['subject_name'],
        'status' => $attempt['status'],
        'startedAt' => micros_to_iso($attempt['started_at']),
        'expiresAt' => micros_to_iso($attempt['expires_at']),
        'remainingSeconds' => $remaining,
        'questions' => $questions,
        'result' => $result,
    ];
}

/**
 * Đúng/sai và đáp án đúng của một câu (bỏ trống là sai). Tính theo đáp án hiện tại trong database,
 * để luôn khớp nhau kể cả khi đáp án được sửa qua import sau đó.
 * correctAnswerId: phương án đúng đầu tiên (giữ cho câu một đáp án); correctAnswerIds: mọi phương án đúng;
 * acceptedAnswers: các đáp án chấp nhận của câu gõ câu trả lời.
 */
function feedback(array $userAnswer, array $question): array
{
    $isText = $question['question_type'] === TYPE_TEXT_INPUT;
    $correctIds = correct_answer_ids($question);
    return [
        'correct' => is_answer_correct($userAnswer, $question),
        'correctAnswerId' => $isText ? null : ($correctIds[0] ?? null),
        'correctAnswerIds' => $isText ? [] : $correctIds,
        'acceptedAnswers' => $isText ? accepted_answers($question) : [],
        'explanation' => $question['explanation'],
    ];
}

/** Câu đã có câu trả lời (chọn một, chọn nhiều hoặc gõ vào). */
function is_answered(array $userAnswer): bool
{
    return $userAnswer['selected_answer_id'] !== null
        || $userAnswer['selected_answer_ids'] !== null
        || $userAnswer['text_answer'] !== null;
}

/**
 * Chấm một câu theo loại: một đáp án – chọn đúng phương án đúng; chọn nhiều – tập đã chọn bằng đúng tập phương án
 * đúng (thiếu hay thừa đều sai, như đề trắc nghiệm nhiều đáp án); gõ câu trả lời – khớp một đáp án chấp nhận.
 *
 * @param array{selected_answer_id: ?int, selected_answer_ids: ?list<int>, text_answer: ?string} $answer
 */
function is_answer_correct(array $answer, array $question): bool
{
    return match ($question['question_type']) {
        TYPE_MULTIPLE_CHOICE => $answer['selected_answer_ids'] !== null
            && sorted_ids($answer['selected_answer_ids']) === correct_answer_ids($question),
        TYPE_TEXT_INPUT => $answer['text_answer'] !== null
            && in_array(normalize_text_answer($answer['text_answer']), array_map('normalize_text_answer', accepted_answers($question)), true),
        default => $answer['selected_answer_id'] !== null && in_array($answer['selected_answer_id'], correct_answer_ids($question), true),
    };
}

/** @return list<int> id các phương án đúng, tăng dần */
function correct_answer_ids(array $question): array
{
    $ids = [];
    foreach ($question['answers'] as $option) {
        if ($option['correct']) {
            $ids[] = $option['id'];
        }
    }
    return sorted_ids($ids);
}

/** @return list<string> các đáp án chấp nhận của câu gõ câu trả lời, theo thứ tự trong file import */
function accepted_answers(array $question): array
{
    return array_values(array_map(
        static fn (array $option): string => $option['content'],
        array_filter($question['answers'], static fn (array $option): bool => $option['correct']),
    ));
}

/**
 * @param list<int> $ids
 * @return list<int>
 */
function sorted_ids(array $ids): array
{
    $ids = array_values(array_unique($ids));
    sort($ids);
    return $ids;
}

/**
 * So khớp câu trả lời gõ vào: bỏ khoảng trắng đầu/cuối, gộp khoảng trắng liền nhau, đổi nháy cong / gạch dài
 * (bàn phím điện thoại hay tự đổi) thành ký tự thường. Giữ phân biệt hoa/thường vì lệnh Linux phân biệt.
 */
function normalize_text_answer(string $text): string
{
    $text = str_replace(['‘', '’', '“', '”', '–', '—'], ["'", "'", '"', '"', '-', '-'], $text);
    return trim((string) preg_replace('/\s+/u', ' ', $text));
}

/**
 * Câu trả lời trong body → giá trị lưu vào user_answers, kiểm tra theo loại câu.
 *
 * @param array{answerId: ?int, answerIds: ?list<int>, text: ?string} $payload
 * @param bool $allowClear true (thi thử): answerIds rỗng / text rỗng nghĩa là xoá câu trả lời của câu chọn nhiều /
 *        câu gõ; false (luyện tập): phải có câu trả lời để chấm
 * @return array{selected_answer_id: ?int, selected_answer_ids: ?list<int>, text_answer: ?string}
 */
function answer_to_store(array $question, array $payload, bool $allowClear = false): array
{
    $optionIds = array_column($question['answers'], 'id');
    $cleared = ['selected_answer_id' => null, 'selected_answer_ids' => null, 'text_answer' => null];
    if ($question['question_type'] === TYPE_MULTIPLE_CHOICE) {
        $ids = $payload['answerIds'];
        if ($ids === null) {
            throw invalid_answer('answerIds', 'Câu này chọn nhiều đáp án: gửi answerIds');
        }
        if ($ids === []) {
            if ($allowClear) {
                return $cleared;
            }
            throw invalid_answer('answerIds', 'Chưa chọn phương án nào');
        }
        foreach ($ids as $id) {
            if (!in_array($id, $optionIds, true)) {
                throw HttpError::badRequest('Phương án đã chọn không thuộc câu hỏi này.');
            }
        }
        return ['selected_answer_ids' => sorted_ids($ids)] + $cleared;
    }
    if ($question['question_type'] === TYPE_TEXT_INPUT) {
        if ($payload['text'] === null) {
            throw invalid_answer('text', 'Câu này cần gõ câu trả lời: gửi text');
        }
        $text = normalize_text_answer($payload['text']);
        if ($text === '') {
            if ($allowClear) {
                return $cleared;
            }
            throw invalid_answer('text', 'Chưa nhập câu trả lời');
        }
        if (mb_strlen($text) > TEXT_ANSWER_MAX_LENGTH) {
            throw invalid_answer('text', 'Câu trả lời dài quá ' . TEXT_ANSWER_MAX_LENGTH . ' ký tự');
        }
        return ['text_answer' => $text] + $cleared;
    }
    $answerId = $payload['answerId'];
    if ($answerId === null) {
        throw invalid_answer('answerId', 'Chưa chọn phương án');
    }
    if (!in_array($answerId, $optionIds, true)) {
        throw HttpError::badRequest('Phương án đã chọn không thuộc câu hỏi này.');
    }
    return ['selected_answer_id' => $answerId] + $cleared;
}

function invalid_answer(string $field, string $message): HttpError
{
    return HttpError::badRequest('Dữ liệu gửi lên không hợp lệ.', ['errors' => [['field' => $field, 'message' => $message]]]);
}

/**
 * Thứ tự phương án trong một lượt làm: xáo ngẫu nhiên nhưng cố định theo (lượt làm, câu), cùng thuật toán với
 * bản Java (xem java_random.php). Câu có shuffle_answers = FALSE (ví dụ "Tất cả đều đúng") giữ thứ tự gốc.
 */
function shuffled_options(string $publicId, array $question): array
{
    if (!$question['shuffle_answers']) {
        return $question['answers'];
    }
    $seed = java_string_hash($publicId . ':' . $question['id']);
    return java_shuffle($question['answers'], new JavaRandom($seed));
}

/**
 * Rút ngẫu nhiên các câu khác nhau. Phạm vi có ít câu hơn thì lấy hết.
 *
 * @param list<int> $candidateIds
 * @param bool $shuffleOrder false: giữ thứ tự id (thứ tự trong tài liệu)
 * @return list<int>
 */
function draw_questions(array $candidateIds, int $count, bool $shuffleOrder): array
{
    // Fisher–Yates bằng random_int (nguồn ngẫu nhiên an toàn, như SecureRandom của bản Java).
    for ($i = count($candidateIds) - 1; $i > 0; $i--) {
        $j = random_int(0, $i);
        [$candidateIds[$i], $candidateIds[$j]] = [$candidateIds[$j], $candidateIds[$i]];
    }
    $drawn = array_slice($candidateIds, 0, min($count, count($candidateIds)));
    if (!$shuffleOrder) {
        sort($drawn);
    }
    return $drawn;
}

/** UUID phiên bản 4 (ngẫu nhiên), dạng chữ thường như UUID.randomUUID() của Java. */
function uuid_v4(): string
{
    $bytes = random_bytes(16);
    $bytes[6] = chr((ord($bytes[6]) & 0x0F) | 0x40);
    $bytes[8] = chr((ord($bytes[8]) & 0x3F) | 0x80);
    return vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(bin2hex($bytes), 4));
}
