<?php

declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');

const DATA_DIR = __DIR__ . '/data';
const DATA_FILE = DATA_DIR . '/transaksi.json';

/**
 * Mengirim respons JSON terstruktur lalu menghentikan eksekusi.
 */
function sendResponse(int $statusCode, bool $success, string $message, array $extra = []): void
{
    http_response_code($statusCode);
    echo json_encode(
        array_merge(
            [
                'success' => $success,
                'message' => $message,
            ],
            $extra
        ),
        JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT
    );
    exit;
}

/**
 * Memastikan direktori dan berkas JSON tersedia.
 */
function ensureStorageReady(): void
{
    if (!is_dir(DATA_DIR)) {
        if (!mkdir(DATA_DIR, 0775, true) && !is_dir(DATA_DIR)) {
            sendResponse(500, false, 'Gagal membuat direktori penyimpanan data.');
        }
    }

    if (!file_exists(DATA_FILE)) {
        if (file_put_contents(DATA_FILE, "[]\n", LOCK_EX) === false) {
            sendResponse(500, false, 'Gagal menginisialisasi berkas data kas.');
        }
    }
}

/**
 * Membaca seluruh transaksi dari berkas JSON secara aman.
 */
function readTransactions(): array
{
    ensureStorageReady();
    $raw = file_get_contents(DATA_FILE);
    if ($raw === false || trim($raw) === '') {
        return [];
    }

    $decoded = json_decode($raw, true);
    if (!is_array($decoded)) {
        return [];
    }

    return $decoded;
}

/**
 * Menyimpan daftar transaksi dengan penguncian berkas.
 */
function writeTransactions(array $transactions): void
{
    ensureStorageReady();

    usort($transactions, static function (array $a, array $b): int {
        $dateCmp = strcmp((string) ($b['tanggal'] ?? ''), (string) ($a['tanggal'] ?? ''));
        if ($dateCmp !== 0) {
            return $dateCmp;
        }
        return strcmp((string) ($b['created_at'] ?? ''), (string) ($a['created_at'] ?? ''));
    });

    $json = json_encode(array_values($transactions), JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
    if ($json === false || file_put_contents(DATA_FILE, $json . "\n", LOCK_EX) === false) {
        sendResponse(500, false, 'Gagal menyimpan data transaksi ke server.');
    }
}

/**
 * Menghitung ringkasan pemasukan, pengeluaran, dan saldo akhir.
 */
function calculateSummary(array $transactions): array
{
    $pemasukan = 0;
    $pengeluaran = 0;

    foreach ($transactions as $item) {
        $jumlah = (int) ($item['jumlah'] ?? 0);
        if (($item['jenis'] ?? '') === 'masuk') {
            $pemasukan += $jumlah;
        } elseif (($item['jenis'] ?? '') === 'keluar') {
            $pengeluaran += $jumlah;
        }
    }

    return [
        'pemasukan' => $pemasukan,
        'pengeluaran' => $pengeluaran,
        'saldo' => $pemasukan - $pengeluaran,
        'count' => count($transactions),
    ];
}

function textLength(string $text): int
{
    return function_exists('mb_strlen') ? mb_strlen($text, 'UTF-8') : strlen($text);
}

/**
 * Memvalidasi dan menormalkan payload input transaksi.
 */
function validatePayload(array $input): array
{
    $tanggal = trim((string) ($input['tanggal'] ?? ''));
    $kategori = trim((string) ($input['kategori'] ?? ''));
    $keterangan = trim((string) ($input['keterangan'] ?? ''));
    $jenis = trim((string) ($input['jenis'] ?? ''));
    $jumlahRaw = $input['jumlah'] ?? 0;

    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $tanggal)) {
        sendResponse(422, false, 'Format tanggal tidak valid.');
    }

    $dateParts = explode('-', $tanggal);
    if (!checkdate((int) $dateParts[1], (int) $dateParts[2], (int) $dateParts[0])) {
        sendResponse(422, false, 'Tanggal kalender tidak valid.');
    }

    if ($kategori === '' || textLength($kategori) > 50) {
        sendResponse(422, false, 'Kategori wajib diisi (maksimal 50 karakter).');
    }

    if ($keterangan === '' || textLength($keterangan) > 120) {
        sendResponse(422, false, 'Keterangan wajib diisi (maksimal 120 karakter).');
    }

    if (!in_array($jenis, ['masuk', 'keluar'], true)) {
        sendResponse(422, false, 'Jenis transaksi harus masuk atau keluar.');
    }

    if (!is_numeric($jumlahRaw) || (int) $jumlahRaw <= 0) {
        sendResponse(422, false, 'Nominal harus berupa angka lebih dari 0.');
    }

    return [
        'tanggal' => $tanggal,
        'kategori' => $kategori,
        'keterangan' => $keterangan,
        'jenis' => $jenis,
        'jumlah' => (int) $jumlahRaw,
    ];
}

/**
 * Membaca body JSON dari request.
 */
function getJsonBody(): array
{
    $raw = file_get_contents('php://input');
    if ($raw === false || trim($raw) === '') {
        return [];
    }

    $decoded = json_decode($raw, true);
    if (!is_array($decoded)) {
        sendResponse(400, false, 'Payload JSON tidak valid.');
    }

    return $decoded;
}

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

switch ($method) {
    case 'GET':
        $transactions = readTransactions();
        sendResponse(200, true, 'Data kas berhasil dimuat.', [
            'data' => $transactions,
            'summary' => calculateSummary($transactions),
        ]);
        break;

    case 'POST':
        $payload = validatePayload(getJsonBody());
        $transactions = readTransactions();

        $newItem = array_merge($payload, [
            'id' => bin2hex(random_bytes(8)),
            'created_at' => date('c'),
        ]);

        $transactions[] = $newItem;
        writeTransactions($transactions);
        $updated = readTransactions();

        sendResponse(201, true, 'Transaksi berhasil ditambahkan.', [
            'item' => $newItem,
            'data' => $updated,
            'summary' => calculateSummary($updated),
        ]);
        break;

    case 'PUT':
        $body = getJsonBody();
        $id = trim((string) ($body['id'] ?? ''));
        if ($id === '') {
            sendResponse(422, false, 'ID transaksi wajib disertakan.');
        }

        $payload = validatePayload($body);
        $transactions = readTransactions();
        $found = false;

        foreach ($transactions as $index => $item) {
            if (($item['id'] ?? '') === $id) {
                $transactions[$index] = array_merge($item, $payload, [
                    'updated_at' => date('c'),
                ]);
                $found = true;
                break;
            }
        }

        if (!$found) {
            sendResponse(404, false, 'Transaksi tidak ditemukan.');
        }

        writeTransactions($transactions);
        $updated = readTransactions();

        sendResponse(200, true, 'Transaksi berhasil diperbarui.', [
            'data' => $updated,
            'summary' => calculateSummary($updated),
        ]);
        break;

    case 'DELETE':
        $body = getJsonBody();
        $id = trim((string) ($body['id'] ?? ($_GET['id'] ?? '')));
        if ($id === '') {
            sendResponse(422, false, 'ID transaksi wajib disertakan.');
        }

        $transactions = readTransactions();
        $filtered = array_values(array_filter(
            $transactions,
            static fn(array $item): bool => ($item['id'] ?? '') !== $id
        ));

        if (count($filtered) === count($transactions)) {
            sendResponse(404, false, 'Transaksi tidak ditemukan.');
        }

        writeTransactions($filtered);

        sendResponse(200, true, 'Transaksi berhasil dihapus.', [
            'data' => $filtered,
            'summary' => calculateSummary($filtered),
        ]);
        break;

    default:
        sendResponse(405, false, 'Metode HTTP tidak diizinkan.');
}
