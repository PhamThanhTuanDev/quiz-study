<?php

declare(strict_types=1);

/**
 * Bảng đường dẫn của API. `{slug}` / `{attemptId}` là chuỗi; `{quizId:long}`… phải là số nguyên (như Long ở bản
 * Java), sai kiểu thì trả 400. Đường dẫn đúng nhưng sai phương thức (ví dụ POST /subjects) thì 405.
 */
function routes(): array
{
    return [
        ['GET', 'health', static fn (): array => health()],
        ['GET', 'subjects', static fn (): array => list_subjects()],
        ['GET', 'subjects/{slug}', static fn (array $p): array => get_subject($p['slug'])],
        ['GET', 'subjects/{slug}/quizzes', static fn (array $p): array => list_quizzes($p['slug'])],
        ['GET', 'subjects/{slug}/chapters/{chapterId:long}/study',
            static fn (array $p): array => get_study_chapter($p['slug'], $p['chapterId'])],
        ['GET', 'subjects/{slug}/chapters/{chapterId:long}/theory',
            static fn (array $p): array => get_chapter_theory($p['slug'], $p['chapterId'])],
        ['GET', 'subjects/{slug}/reference', static fn (array $p): array => get_reference($p['slug'])],
        ['POST', 'subjects/{slug}/daily-attempts', static function (array $p): JsonResponse {
            $date = read_json_object()->date ?? null;
            $attempt = start_daily_attempt($p['slug'], is_string($date) ? $date : '');
            return new JsonResponse(201, $attempt, ['Location' => '/api/v1/attempts/' . $attempt['id']]);
        }],
        ['POST', 'subjects/{slug}/review-attempts', static function (array $p): JsonResponse {
            $attempt = start_review_attempt($p['slug'], read_question_ids());
            return new JsonResponse(201, $attempt, ['Location' => '/api/v1/attempts/' . $attempt['id']]);
        }],
        ['POST', 'quizzes/{quizId:long}/attempts', static function (array $p): JsonResponse {
            $attempt = start_attempt($p['quizId']);
            return new JsonResponse(201, $attempt, ['Location' => '/api/v1/attempts/' . $attempt['id']]);
        }],
        ['GET', 'attempts/{attemptId}', static fn (array $p): array => get_attempt($p['attemptId'])],
        ['PUT', 'attempts/{attemptId}/answers/{questionId:long}',
            static fn (array $p): array => save_answer($p['attemptId'], $p['questionId'], read_answer_payload())],
        ['POST', 'attempts/{attemptId}/submit', static fn (array $p): array => submit_attempt($p['attemptId'])],
        ['GET', 'media/{sha256}', static fn (array $p): RawResponse => new RawResponse(static fn () => send_media($p['sha256']))],
        ['POST', 'admin/migrate', static fn (): array => admin_migrate()],
        ['POST', 'admin/import', static fn (): array => admin_import()],
    ];
}

function handle_request(string $method, string $requestUri): void
{
    $path = (string) parse_url($requestUri, PHP_URL_PATH);
    try {
        $position = strpos($path, '/api/v1/');
        $route = $position === false ? null : substr($path, $position + strlen('/api/v1/'));
        [$handler, $params] = $route === null ? [null, []] : match_route($method, $route);
        if ($handler === null) {
            throw HttpError::notFound('Không tìm thấy đường dẫn này.');
        }
        $result = $handler($params);
        if ($result instanceof RawResponse) {
            ($result->send)(); // tự gửi header và nội dung (ví dụ ảnh), không phải JSON
            return;
        }
        // Handler trả JsonResponse khi cần status khác 200 (ví dụ 201 Created), còn lại là body của 200 OK.
        $response = $result instanceof JsonResponse ? $result : new JsonResponse(200, $result);
        send_json($response->status, $response->body, $response->headers);
    } catch (HttpError $error) {
        send_problem($error->status, $error->getMessage(), $path, $error->extra, $error->headers);
    } catch (Throwable $error) {
        // Lỗi không lường trước: ghi log đầy đủ ở server (error_log của hosting), không gửi chi tiết cho client.
        error_log('[quiz-study] ' . $error);
        send_problem(500, 'Máy chủ gặp lỗi. Vui lòng thử lại sau.', $path);
    }
}

/**
 * @return array{0: ?callable, 1: array<string, int|string>}
 */
function match_route(string $method, string $route): array
{
    $segments = explode('/', $route);
    $allowed = [];
    foreach (routes() as [$routeMethod, $pattern, $handler]) {
        $params = match_pattern(explode('/', $pattern), $segments);
        if ($params === null) {
            continue;
        }
        if ($routeMethod !== $method) {
            $allowed[] = $routeMethod;
            continue;
        }
        return [$handler, convert_params($pattern, $params)];
    }
    if ($allowed !== []) {
        throw new HttpError(405, 'Đường dẫn này không hỗ trợ phương thức ' . $method . '.', [],
            ['Allow' => implode(', ', array_unique($allowed))]);
    }
    return [null, []];
}

/** @return array<string, string>|null tham số lấy từ đường dẫn (đã giải mã %xx), null nếu không khớp */
function match_pattern(array $patternSegments, array $segments): ?array
{
    if (count($patternSegments) !== count($segments)) {
        return null;
    }
    $params = [];
    foreach ($patternSegments as $index => $part) {
        $segment = $segments[$index];
        if (str_starts_with($part, '{')) {
            if ($segment === '') {
                return null;
            }
            $name = explode(':', trim($part, '{}'))[0];
            $params[$name] = rawurldecode($segment);
        } elseif ($part !== $segment) {
            return null;
        }
    }
    return $params;
}

/** Chuyển tham số kiểu long; sai kiểu thì 400 như TypeMismatchException của Spring. */
function convert_params(string $pattern, array $params): array
{
    preg_match_all('/\{(\w+):long\}/', $pattern, $matches);
    foreach ($matches[1] as $name) {
        $value = parse_long($params[$name]);
        if ($value === null) {
            throw HttpError::badRequest('Giá trị của ' . $name . ' không đúng kiểu dữ liệu.');
        }
        $params[$name] = $value;
    }
    return $params;
}

/** Như Long.parseLong của Java: có thể có dấu +/-, chỉ chữ số, trong phạm vi số nguyên 64 bit. */
function parse_long(string $text): ?int
{
    if (preg_match('/^[+-]?\d+$/', $text) !== 1) {
        return null;
    }
    $value = filter_var(preg_replace('/^([+-]?)0+(?=\d)/', '$1', $text), FILTER_VALIDATE_INT);
    return $value === false ? null : $value;
}

const BODY_NOT_READABLE = 'Không đọc được dữ liệu gửi lên. Hãy kiểm tra định dạng JSON.';

/**
 * Body của PUT …/answers/{questionId}, theo loại câu (D-059): {"answerId": <số>} (một đáp án),
 * {"answerIds": [<số>…]} (chọn nhiều đáp án) hoặc {"text": "<chuỗi>"} (gõ câu trả lời). Không có trường nào → 400
 * kèm danh sách trường lỗi (như trước, khi chỉ có answerId); sai kiểu / không phải JSON hợp lệ → 400.
 * Trường nào cần cho câu nào do save_answer kiểm tra theo loại câu.
 *
 * @return array{answerId: ?int, answerIds: ?list<int>, text: ?string}
 */
function read_answer_payload(): array
{
    $body = read_json_object();
    $answerId = $body->answerId ?? null;
    $answerIds = $body->answerIds ?? null;
    $text = $body->text ?? null;
    if ($answerId === null && $answerIds === null && $text === null) {
        throw HttpError::badRequest('Dữ liệu gửi lên không hợp lệ.', [
            'errors' => [['field' => 'answerId', 'message' => 'Chưa chọn phương án']],
        ]);
    }
    if ($text !== null && !is_string($text)) {
        throw HttpError::badRequest(BODY_NOT_READABLE);
    }
    return [
        'answerId' => $answerId === null ? null : json_long($answerId),
        'answerIds' => $answerIds === null ? null : json_long_list($answerIds),
        'text' => $text,
    ];
}

/** Body của POST /subjects/{slug}/review-attempts: {"questionIds": [<số>…]}. */
function read_question_ids(): array
{
    $ids = read_json_object()->questionIds ?? null;
    if ($ids === null) {
        throw HttpError::badRequest('Dữ liệu gửi lên không hợp lệ.', [
            'errors' => [['field' => 'questionIds', 'message' => 'Chưa có câu nào để ôn']],
        ]);
    }
    return json_long_list($ids);
}

/** Đọc body JSON dạng đối tượng. Không phải JSON → 415; JSON lỗi hoặc không phải đối tượng → 400. */
function read_json_object(): stdClass
{
    $contentType = strtolower(trim(explode(';', $_SERVER['CONTENT_TYPE'] ?? '')[0]));
    if ($contentType !== 'application/json' && !str_ends_with($contentType, '+json')) {
        throw new HttpError(415, 'Không hỗ trợ kiểu dữ liệu ' . ($contentType === '' ? 'application/octet-stream' : $contentType) . '.');
    }
    try {
        $body = json_decode((string) file_get_contents('php://input'), false, 512, JSON_THROW_ON_ERROR | JSON_BIGINT_AS_STRING);
    } catch (JsonException) {
        throw HttpError::badRequest(BODY_NOT_READABLE);
    }
    if (!$body instanceof stdClass) {
        throw HttpError::badRequest(BODY_NOT_READABLE);
    }
    return $body;
}

/** Số nguyên trong JSON. Như Jackson ở bản Java: nhận cả số dạng chuỗi ("5") và số thực không có phần lẻ (5.0). */
function json_long(mixed $value): int
{
    if (is_int($value)) {
        return $value;
    }
    if (is_string($value) && ($parsed = parse_long($value)) !== null) {
        return $parsed;
    }
    if (is_float($value) && floor($value) === $value && abs($value) < 2 ** 53) {
        return (int) $value;
    }
    throw HttpError::badRequest(BODY_NOT_READABLE);
}

/** @return list<int> */
function json_long_list(mixed $value): array
{
    if (!is_array($value) || !array_is_list($value)) {
        throw HttpError::badRequest(BODY_NOT_READABLE);
    }
    return array_map('json_long', $value);
}

/** GET /health: trạng thái backend và kết nối database. Database lỗi thì báo DOWN (vẫn 200). */
function health(): array
{
    try {
        db()->query('SELECT 1');
        $database = 'UP';
    } catch (Throwable $error) {
        error_log('[quiz-study] Database health check failed: ' . $error->getMessage());
        $database = 'DOWN';
    }
    return ['status' => 'UP', 'database' => $database];
}
