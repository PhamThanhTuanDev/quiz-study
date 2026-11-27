<?php

declare(strict_types=1);

/**
 * Test của backend PHP, không cần thư viện ngoài: php backend-php/tests/run.php
 *
 * Dữ liệu mẫu trong fixtures/ được sinh bằng chính Java (String.hashCode, java.util.Random, Collections.shuffle,
 * BigDecimal) để chắc bản PHP xáo phương án và tính điểm giống hệt bản Spring Boot cũ (D-054).
 */

require __DIR__ . '/../public/api/lib/http.php';
require __DIR__ . '/../public/api/lib/time.php';
require __DIR__ . '/../public/api/lib/db.php';
require __DIR__ . '/../public/api/lib/java_random.php';
require __DIR__ . '/../public/api/lib/content.php';
require __DIR__ . '/../public/api/lib/attempts.php';
require __DIR__ . '/../public/api/lib/router.php';
require __DIR__ . '/../public/api/lib/migrations.php';
require __DIR__ . '/../public/api/lib/import.php';

$failures = 0;
$checks = 0;

function check(bool $ok, string $label): void
{
    global $failures, $checks;
    $checks++;
    if (!$ok) {
        $failures++;
        fwrite(STDERR, "FAIL: $label\n");
    }
}

// Xáo phương án giống Java: "<chuỗi>|<số phần tử>|<hashCode>|[hoán vị]"
foreach (file(__DIR__ . '/fixtures/java-shuffle.txt', FILE_IGNORE_NEW_LINES) as $line) {
    [$text, $size, $hash, $permutation] = explode('|', $line);
    $actualHash = java_string_hash($text);
    check($actualHash === (int) $hash, "hashCode($text) = $actualHash, Java: $hash");
    $actual = '[' . implode(', ', java_shuffle(range(0, (int) $size - 1), new JavaRandom($actualHash))) . ']';
    check($actual === $permutation, "shuffle($text, $size) = $actual, Java: $permutation");
}

// Điểm thang 10, làm tròn nửa lên giống BigDecimal của Java: "<đúng>/<tổng>=<điểm>"
foreach (file(__DIR__ . '/fixtures/java-score.txt', FILE_IGNORE_NEW_LINES) as $line) {
    [$fraction, $expected] = explode('=', $line);
    [$correct, $total] = array_map('intval', explode('/', $fraction));
    check(score($correct, $total) === $expected, "score($correct, $total) = " . score($correct, $total) . ", Java: $expected");
}

// Thời gian: đọc / ghi DATETIME(6) và định dạng ISO giống Instant của Java (0, 3 hoặc 6 chữ số lẻ).
$micros = db_to_micros('2026-10-19 15:00:16.509514');
check(micros_to_db($micros) === '2026-10-19 15:00:16.509514', 'DATETIME(6) đọc rồi ghi lại không đổi');
check(micros_to_iso($micros) === '2026-10-19T15:00:16.509514Z', 'ISO 6 chữ số');
check(micros_to_iso(db_to_micros('2026-10-19 15:00:16.500000')) === '2026-10-19T15:00:16.500Z', 'ISO 3 chữ số');
check(micros_to_iso(db_to_micros('2026-10-19 15:00:16.000000')) === '2026-10-19T15:00:16Z', 'ISO không có phần lẻ');

// Tham số số nguyên trên đường dẫn: như Long.parseLong
check(parse_long('024') === 24 && parse_long('+5') === 5 && parse_long('-1') === -1, 'parse_long hợp lệ');
check(parse_long('abc') === null && parse_long('1.5') === null && parse_long('99999999999999999999') === null, 'parse_long sai kiểu');

// UUID v4
check(preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/', uuid_v4()) === 1, 'uuid_v4 đúng dạng');

// Rút câu: không trùng, đủ số câu, giữ thứ tự id khi không xáo
$drawn = draw_questions(range(1, 50), 20, false);
check(count($drawn) === 20 && count(array_unique($drawn)) === 20 && $drawn === array_values(array_unique($drawn)), 'rút 20 câu không trùng');
check($drawn === (static function (array $d): array { sort($d); return $d; })($drawn), 'không xáo thì giữ thứ tự id');
check(count(draw_questions([3, 1, 2], 40, true)) === 3, 'phạm vi ít câu hơn thì lấy hết');

// Migration (D-056): checksum như Flyway, để database do bản Java tạo dùng tiếp được.
$migrationsDir = __DIR__ . '/../public/api/migrations';
check(flyway_checksum((string) file_get_contents("$migrationsDir/V3__add_answer_blanks.sql")) === 1026628499, 'checksum V3 bằng checksum Flyway đã ghi');
check(flyway_checksum("\xEF\xBB\xBFSELECT 1;\r\nSELECT 2;\r\n") === flyway_checksum("SELECT 1;\nSELECT 2;"), 'checksum bỏ qua BOM và kiểu xuống dòng');
check(array_keys(pending_files()) === [1, 2, 3, 4, 5, 6], 'đủ migration V1–V6, theo thứ tự');
$v6 = split_statements((string) file_get_contents("$migrationsDir/V6__learning_features.sql"));
check(count($v6) === 5, 'V6 có 5 câu lệnh, đang tách được ' . count($v6));
check(migration_description('V5__exam_sections_and_media.sql') === 'exam sections and media', 'mô tả migration như Flyway');
$v5 = split_statements((string) file_get_contents("$migrationsDir/V5__exam_sections_and_media.sql"));
check(count($v5) === 7, 'V5 có 7 câu lệnh, đang tách được ' . count($v5));
check(array_filter($v5, static fn (string $sql): bool => str_ends_with($sql, ';') || str_starts_with($sql, '--')) === [], 'câu lệnh không còn ";" và chú thích');
check(split_statements("-- chú thích\nCREATE TABLE a (\n  id INT\n);\n\nDROP TABLE b; -- xoá\n") === ["CREATE TABLE a (\n  id INT\n)", 'DROP TABLE b'], 'tách câu lệnh nhiều dòng');

// Import môn (D-056): kiểm tra file trước khi ghi.
/** File import nhỏ hợp lệ: 1 bài, 2 câu; $change sửa trên bản sao. */
function import_file(?callable $change = null): array
{
    $answer = static fn (string $content, bool $correct): array => ['content' => $content, 'correct' => $correct];
    $question = static fn (string $label, string $category): array => [
        'type' => 'SINGLE_CHOICE', 'content' => "Câu $label", 'shuffleAnswers' => true, 'status' => 'PUBLISHED',
        'category' => $category, 'source' => ['file' => 'a.pdf', 'page' => 1, 'label' => $label],
        'answers' => [$answer('Đúng', true), $answer('Sai', false)],
    ];
    $file = [
        'formatVersion' => 1,
        'subject' => [
            'slug' => 'mon-thu', 'name' => 'Môn thử', 'displayOrder' => 1, 'published' => true,
            'exam' => ['timeLimitMinutes' => 60, 'sections' => [
                ['category' => 'khai-niem', 'title' => 'Khái niệm', 'questionCount' => 1],
                ['category' => 'bieu-do', 'title' => 'Biểu đồ', 'questionCount' => 1],
            ]],
        ],
        'chapters' => [['title' => 'Bài 1', 'displayOrder' => 1, 'questions' => [$question('Câu 1', 'khai-niem'), $question('Câu 2', 'bieu-do')]]],
    ];
    if ($change !== null) {
        $change($file);
    }
    return $file;
}
check(validate_import(import_file()) === [], 'file hợp lệ: ' . implode('; ', validate_import(import_file())));
$png = base64_encode("\x89PNG\r\n\x1a\n");
check(validate_import(import_file(static function (array &$f) use ($png): void {
    $f['chapters'][0]['questions'][1]['answers'][0]['image'] = ['contentType' => 'image/png', 'data' => $png];
})) === [], 'phương án có ảnh PNG');
$problems = static fn (callable $change): string => implode(' | ', validate_import(import_file($change)));
check(str_contains($problems(static function (array &$f): void {
    $f['chapters'][0]['questions'][0]['answers'][1]['correct'] = true;
}), 'có 2 phương án đúng'), 'câu một đáp án có 2 phương án đúng');
check(str_contains($problems(static function (array &$f): void {
    unset($f['chapters'][0]['questions'][0]['answers'][0]['correct']);
}), 'answers[0].correct'), 'thiếu correct thì báo, không mặc định false');
check(str_contains($problems(static function (array &$f): void {
    $f['chapters'][0]['questions'][1]['source']['label'] = 'Câu 1';
}), 'trùng nguồn'), 'hai câu trùng nguồn');
check(str_contains($problems(static function (array &$f): void {
    $f['chapters'][0]['questions'][1]['status'] = 'NEEDS_REVIEW';
}), "chưa có câu PUBLISHED nào thuộc loại 'bieu-do'"), 'phần của đề không có câu nào');
check(str_contains($problems(static function (array &$f): void {
    $f['subject']['exam']['sections'][1]['category'] = 'khai-niem';
}), 'trùng loại câu'), 'hai phần cùng loại câu');
check(str_contains($problems(static function (array &$f): void {
    $f['chapters'][0]['questions'][0]['answers'][0]['image'] = ['contentType' => 'image/gif', 'data' => 'không phải base64'];
}), 'image.contentType'), 'ảnh sai định dạng');
check(str_contains($problems(static function (array &$f): void {
    $f['subject']['slug'] = 'Mon Thu';
}), 'subject.slug'), 'slug sai dạng');
check(validate_import('không phải đối tượng') === ['File phải là một đối tượng JSON'], 'file không phải đối tượng');

// D-059: câu chọn nhiều đáp án, câu gõ câu trả lời, gợi ý, lý thuyết, bảng tra cứu.
check(validate_import(import_file(static function (array &$f): void {
    $q = &$f['chapters'][0]['questions'][0];
    $q['type'] = 'MULTIPLE_CHOICE';
    $q['hint'] = 'Nhớ lại tam giác CIA';
    $q['answers'] = [['content' => 'A', 'correct' => true], ['content' => 'B', 'correct' => true], ['content' => 'C', 'correct' => false]];
    $t = &$f['chapters'][0]['questions'][1];
    $t['type'] = 'TEXT_INPUT';
    $t['answers'] = [['content' => 'nmap -sV 10.0.0.5', 'correct' => true], ['content' => 'nmap 10.0.0.5 -sV', 'correct' => true]];
    $f['chapters'][0]['theory'] = [
        ['type' => 'heading', 'text' => 'Mục tiêu'],
        ['type' => 'paragraph', 'text' => 'Dùng `nmap` để **quét** cổng.'],
        ['type' => 'list', 'items' => ['a', 'b'], 'ordered' => true],
        ['type' => 'table', 'headers' => ['Lệnh', 'Ý nghĩa'], 'rows' => [['ls', 'liệt kê'], ['pwd', '']]],
        ['type' => 'code', 'code' => 'nmap -sS 10.0.0.0/24'],
        ['type' => 'note', 'tone' => 'warning', 'text' => 'Chỉ quét máy được phép.'],
    ];
    $f['reference'] = [['title' => 'Quét mạng', 'entries' => [['term' => 'nmap -sV', 'description' => 'dò phiên bản dịch vụ', 'example' => 'nmap -sV 10.0.0.5']]]];
})) === [], 'file có MULTIPLE_CHOICE, TEXT_INPUT, hint, theory, reference: ' . $problems(static function (array &$f): void {}));
check(str_contains($problems(static function (array &$f): void {
    $f['chapters'][0]['questions'][0]['type'] = 'MULTIPLE_CHOICE';
    $f['chapters'][0]['questions'][0]['answers'][0]['correct'] = false;
}), 'cần ít nhất 1 phương án đúng'), 'câu chọn nhiều đáp án không có phương án đúng');
check(str_contains($problems(static function (array &$f): void {
    $f['chapters'][0]['questions'][0]['type'] = 'TEXT_INPUT';
}), 'mọi đáp án chấp nhận phải có correct = true'), 'câu gõ câu trả lời có đáp án sai');
check(str_contains($problems(static function (array &$f): void {
    $f['chapters'][0]['theory'] = [['type' => 'video', 'text' => 'x']];
}), 'theory[0].type'), 'khối lý thuyết không hỗ trợ');
// Hình minh hoạ (D-063).
check(validate_import(import_file(static function (array &$f): void {
    $f['chapters'][0]['theory'] = [
        ['type' => 'flow', 'steps' => [['label' => 'Phòng ngừa'], ['label' => 'Phát hiện', 'note' => 'IDS']], 'caption' => 'Chiến lược'],
        ['type' => 'layers', 'top' => 'Địa chỉ cao', 'bottom' => 'Địa chỉ thấp', 'items' => [['label' => 'Return address', 'tone' => 'danger']]],
        ['type' => 'tiles', 'items' => [['title' => 'Bí mật', 'text' => 'Chỉ người được phép', 'icon' => '🔒', 'tone' => 'info']]],
    ];
})) === [], 'khối hình minh hoạ hợp lệ');
check(str_contains($problems(static function (array &$f): void {
    $f['chapters'][0]['theory'] = [['type' => 'flow', 'steps' => [['label' => 'Một bước']]]];
}), 'steps: cần ít nhất 2 mục'), 'sơ đồ bước cần ít nhất 2 bước');
check(str_contains($problems(static function (array &$f): void {
    $f['chapters'][0]['theory'] = [['type' => 'tiles', 'items' => [['title' => 'A', 'tone' => 'pink']]]];
}), 'tone: chỉ nhận'), 'màu ô không hỗ trợ');
check(str_contains($problems(static function (array &$f): void {
    $f['chapters'][0]['theory'] = [['type' => 'table', 'headers' => ['a', 'b'], 'rows' => [['1']]]];
}), 'có 1 ô nhưng bảng có 2 cột'), 'bảng lệch số cột');
check(str_contains($problems(static function (array &$f): void {
    $f['reference'] = [['title' => 'Nhóm', 'entries' => [['term' => 'ls', 'description' => 'a'], ['term' => 'ls', 'description' => 'b']]]];
}), "trùng mục 'ls'"), 'bảng tra cứu trùng mục');
check(str_contains($problems(static function (array &$f): void {
    $f['chapters'][0]['questions'][0]['hint'] = str_repeat('x', 1001);
}), 'hint: tối đa 1000'), 'gợi ý quá dài');

// Chấm theo loại câu (D-059).
$option = static fn (int $id, bool $correct, string $content = ''): array => ['id' => $id, 'correct' => $correct, 'content' => $content];
$single = ['question_type' => 'SINGLE_CHOICE', 'explanation' => null, 'answers' => [$option(1, false), $option(2, true), $option(3, false)]];
$multi = ['question_type' => 'MULTIPLE_CHOICE', 'explanation' => null, 'answers' => [$option(4, true), $option(5, false), $option(6, true)]];
$text = ['question_type' => 'TEXT_INPUT', 'explanation' => null, 'answers' => [$option(7, true, 'nmap -sV 10.0.0.5'), $option(8, true, "grep 'Failed' auth.log")]];
$given = static fn (?int $id = null, ?array $ids = null, ?string $text = null): array
    => ['selected_answer_id' => $id, 'selected_answer_ids' => $ids, 'text_answer' => $text];
check(is_answer_correct($given(2), $single) && !is_answer_correct($given(1), $single) && !is_answer_correct($given(), $single), 'chấm câu một đáp án');
check(is_answer_correct($given(ids: [6, 4]), $multi), 'chọn nhiều: đủ phương án đúng, thứ tự bất kỳ');
check(!is_answer_correct($given(ids: [4]), $multi) && !is_answer_correct($given(ids: [4, 5, 6]), $multi), 'chọn nhiều: thiếu hoặc thừa đều sai');
check(is_answer_correct($given(text: '  nmap   -sV 10.0.0.5 '), $text), 'gõ câu trả lời: bỏ khoảng trắng thừa');
check(is_answer_correct($given(text: 'grep ‘Failed’ auth.log'), $text), 'gõ câu trả lời: nháy cong như nháy thẳng');
check(!is_answer_correct($given(text: 'NMAP -sV 10.0.0.5'), $text), 'gõ câu trả lời: phân biệt hoa thường');
check(correct_answer_ids($multi) === [4, 6] && accepted_answers($text) === ['nmap -sV 10.0.0.5', "grep 'Failed' auth.log"], 'đáp án đúng theo loại');
$fb = feedback($given(text: 'nmap'), $text);
check($fb['correct'] === false && $fb['correctAnswerId'] === null && $fb['correctAnswerIds'] === [] && count($fb['acceptedAnswers']) === 2, 'phản hồi câu gõ: kèm đáp án chấp nhận');
$fb = feedback($given(ids: [4, 6]), $multi);
check($fb['correct'] && $fb['correctAnswerId'] === 4 && $fb['correctAnswerIds'] === [4, 6] && $fb['acceptedAnswers'] === [], 'phản hồi câu chọn nhiều');
check(!is_answered($given()) && is_answered($given(ids: [4])) && is_answered($given(text: 'x')), 'câu đã trả lời theo loại');
check(answer_to_store($multi, ['answerId' => null, 'answerIds' => [6, 4, 6], 'text' => null])['selected_answer_ids'] === [4, 6], 'lưu chọn nhiều: bỏ trùng, sắp xếp');
check(answer_to_store($text, ['answerId' => null, 'answerIds' => null, 'text' => " ls  -la "])['text_answer'] === 'ls -la', 'lưu câu gõ đã chuẩn hoá');
$rejects = static function (array $question, array $payload): bool {
    try {
        answer_to_store($question, $payload + ['answerId' => null, 'answerIds' => null, 'text' => null]);
        return false;
    } catch (HttpError) {
        return true;
    }
};
check($rejects($multi, ['answerIds' => [4, 99]]) && $rejects($multi, ['answerIds' => []]) && $rejects($multi, ['answerId' => 4]), 'chọn nhiều: id lạ, rỗng hoặc gửi sai trường');
check($rejects($text, ['text' => '   ']) && $rejects($text, ['text' => str_repeat('a', 501)]) && $rejects($single, ['answerId' => 99]), 'gõ rỗng / quá dài, id không thuộc câu');
check(!$rejects($single, ['answerId' => 2]), 'câu một đáp án nhận answerId như cũ');
// Câu hỏi của ngày (D-061): cố định trong ngày, nằm trong phạm vi.
check(daily_index('attt', '2026-11-28', 491) === daily_index('attt', '2026-11-28', 491), 'câu của ngày cố định trong ngày');
check(count(array_unique(array_map(static fn (int $d): int => daily_index('attt', sprintf('2026-12-%02d', $d), 491), range(1, 20)))) > 10, 'câu của ngày đổi theo ngày');
check(daily_index('attt', '2026-11-28', 1) === 0 && daily_index('python', '2026-11-28', 7) < 7, 'câu của ngày trong phạm vi');
$blank = ['selected_answer_id' => null, 'selected_answer_ids' => null, 'text_answer' => null];
check(answer_to_store($multi, ['answerId' => null, 'answerIds' => [], 'text' => null], true) === $blank
    && answer_to_store($text, ['answerId' => null, 'answerIds' => null, 'text' => '  '], true) === $blank, 'thi thử: bỏ chọn hết / xoá chữ là bỏ trống');
check($rejects($text, ['answerId' => 7]), 'câu gõ mà gửi answerId');

// So nội dung phương án khi import lại: bỏ qua khác biệt ký tự in ấn (D-043).
check(ignoring_typography("  “a”  –\n ‘b’ ") === '"a" - \'b\'', 'ignoring_typography');
$stored = [['content' => 'print(“x”)'], ['content' => 'cũ']];
check(!answers_changed($stored, [['content' => 'print("x")'], ['content' => 'mới', 'previousContent' => 'cũ']]), 'chỉ khác nháy cong, hoặc ghi rõ nội dung cũ: không tính là đổi');
check(answers_changed($stored, [['content' => 'print("x")'], ['content' => 'mới']]), 'đổi nội dung phương án');

echo "$checks kiểm tra, $failures lỗi\n";
exit($failures === 0 ? 0 : 1);
