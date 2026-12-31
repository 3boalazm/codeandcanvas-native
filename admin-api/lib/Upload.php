<?php
declare(strict_types=1);

/**
 * Media uploads. The stored extension comes from the *detected* MIME type (never
 * from the client file name), SVG/HTML are refused, names are random, and the
 * files sit outside the public folder: only a signed-in user can open them (stream()).
 */
final class Upload
{
    private const PATH = '#^uploads/\d{4}/\d{2}/[a-f0-9]{16}\.(jpg|png|webp|gif|pdf)$#D';
    private const TYPES = [
        'image/jpeg' => 'jpg',
        'image/png' => 'png',
        'image/webp' => 'webp',
        'image/gif' => 'gif',
        'application/pdf' => 'pdf',
    ];

    /** @param array<string,mixed> $user @return array<string,mixed> */
    public static function handle(array $user): array
    {
        $file = $_FILES['file'] ?? null;
        if (!is_array($file) || !isset($file['error']) || is_array($file['error'])) {
            Http::fail(400, 'no_file', 'لم يتم اختيار ملف.');
        }
        if ($file['error'] !== UPLOAD_ERR_OK) {
            $tooBig = in_array($file['error'], [UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE], true);
            Http::fail($tooBig ? 413 : 400, 'upload_failed', $tooBig ? 'الملف أكبر من الحد المسموح.' : 'فشل رفع الملف.');
        }
        $tmp = (string) $file['tmp_name'];
        $limit = (int) cc_cfg('max_upload_bytes', 8 * 1024 * 1024);
        if (!is_uploaded_file($tmp) || (int) $file['size'] <= 0 || (int) $file['size'] > $limit) {
            Http::fail(413, 'too_large', 'حجم الملف غير مسموح (الحد ' . (int) ($limit / 1048576) . ' ميجابايت).');
        }

        $mime = (string) (new finfo(FILEINFO_MIME_TYPE))->file($tmp);
        if (!isset(self::TYPES[$mime])) {
            Http::fail(415, 'bad_type', 'نوع الملف غير مدعوم. المسموح: JPG وPNG وWebP وGIF وPDF.');
        }
        $width = null;
        $height = null;
        if (str_starts_with($mime, 'image/')) {
            $info = @getimagesize($tmp);
            if ($info === false || $info[0] < 1 || $info[1] < 1 || $info[0] > 12000 || $info[1] > 12000) {
                Http::fail(415, 'bad_image', 'الصورة غير صالحة أو كبيرة جدًا.');
            }
            [$width, $height] = [$info[0], $info[1]];
        }

        $original = (string) preg_replace('/[^\p{L}\p{N}._ -]/u', '', basename((string) $file['name']));
        $stem = trim((string) pathinfo($original, PATHINFO_FILENAME));
        $alt = $_POST['alt'] ?? '';
        $alt = is_string($alt) && trim($alt) !== '' ? mb_substr(trim($alt), 0, 500) : ($stem !== '' ? mb_substr($stem, 0, 500) : 'ملف');

        $relDir = 'uploads/' . gmdate('Y') . '/' . gmdate('m');
        $absDir = cc_root() . '/' . $relDir;
        if (!is_dir($absDir) && !@mkdir($absDir, 0700, true) && !is_dir($absDir)) {
            Http::fail(500, 'storage', 'تعذر إنشاء مجلد الرفع. تأكد من صلاحيات مجلد cc-data.');
        }
        $name = cc_random_hex(8) . '.' . self::TYPES[$mime];
        if (!@move_uploaded_file($tmp, $absDir . '/' . $name)) {
            Http::fail(500, 'storage', 'تعذر حفظ الملف.');
        }
        @chmod($absDir . '/' . $name, 0600);
        $size = (int) $file['size'];
        if ($width !== null && $height !== null) {
            [$width, $height, $size] = self::shrink($absDir . '/' . $name, $mime, $width, $height, $size);
        }

        return Store::createMedia(array_filter([
            'alt' => $alt,
            'path' => $relDir . '/' . $name,
            'filename' => mb_substr($original, 0, 200),
            'mime' => $mime,
            'size' => $size,
            'width' => $width,
            'height' => $height,
        ], static fn ($v) => $v !== null && $v !== ''), (int) $user['id']);
    }

    /** Sends one stored file to a signed-in user. */
    public static function stream(string $path): never
    {
        $abs = cc_root() . '/' . $path;
        if (!preg_match(self::PATH, $path, $m) || !is_file($abs)) {
            Http::fail(404, 'not_found', 'الملف غير موجود.');
        }
        header('Content-Type: ' . array_search($m[1], self::TYPES, true));
        header('Content-Length: ' . filesize($abs));
        header('Content-Disposition: inline; filename="' . basename($path) . '"');
        header('Cache-Control: private, max-age=86400');
        header("Content-Security-Policy: default-src 'none'; sandbox");
        readfile($abs);
        exit;
    }

    public static function removeFile(string $path): void
    {
        if (!preg_match(self::PATH, $path)) {
            return;
        }
        $abs = cc_root() . '/' . $path;
        $uploads = realpath(cc_root() . '/uploads');
        $real = realpath($abs);
        if ($uploads !== false && $real !== false && str_starts_with($real, $uploads . DIRECTORY_SEPARATOR)) {
            @unlink($real);
        }
    }
    private const MAX_SIDE = 2000;          // px: plenty for a full-width view on a retina screen
    private const SHRINK_ABOVE = 1_500_000; // bytes: re-encode big files even when their size in px is fine
    private const MAX_PIXELS = 16_000_000;  // ~64 MB of GD memory; bigger images (48 MP phones) are kept as uploaded

    /**
     * Phone photos are often 4000 px / 5–8 MB while the site shows them at ≤ 1000 px. Downscale to MAX_SIDE and
     * re-encode (same format, so every path and extension stays valid). Best effort: when GD is missing, the image is
     * animated (GIF is skipped), the result is not smaller, or anything fails, the original file is kept as it was.
     * Re-encoding also drops EXIF metadata (camera, GPS); the EXIF rotation is applied first so photos stay upright.
     * @return array{0:int,1:int,2:int} width, height, bytes of the stored file
     */
    private static function shrink(string $path, string $mime, int $width, int $height, int $size): array
    {
        $keep = [$width, $height, $size];
        if (!in_array($mime, ['image/jpeg', 'image/png', 'image/webp'], true) || !function_exists('imagecreatetruecolor')
            || $width * $height > self::MAX_PIXELS || (max($width, $height) <= self::MAX_SIDE && $size <= self::SHRINK_ABOVE)) {
            return $keep;
        }
        try {
            $orientation = 1;
            if ($mime === 'image/jpeg') {
                if (!function_exists('exif_read_data')) {
                    return $keep; // cannot read the rotation, so re-encoding could turn the photo sideways
                }
                $exif = @exif_read_data($path);
                $orientation = is_array($exif) ? (int) ($exif['Orientation'] ?? 1) : 1;
                if (!in_array($orientation, [1, 3, 6, 8], true)) {
                    return $keep; // mirrored variants are rare; keep the original rather than risk a flipped photo
                }
            }
            $src = match ($mime) {
                'image/jpeg' => @imagecreatefromjpeg($path),
                'image/png' => @imagecreatefrompng($path),
                'image/webp' => function_exists('imagecreatefromwebp') ? @imagecreatefromwebp($path) : false,
            };
            if ($src === false) {
                return $keep;
            }
            $src = match ($orientation) {
                3 => imagerotate($src, 180, 0),
                6 => imagerotate($src, -90, 0),
                8 => imagerotate($src, 90, 0),
                default => $src,
            } ?: $src;
            $w = imagesx($src);
            $h = imagesy($src);
            $scale = min(1, self::MAX_SIDE / max($w, $h));
            $nw = max(1, (int) round($w * $scale));
            $nh = max(1, (int) round($h * $scale));
            $dst = imagecreatetruecolor($nw, $nh);
            if ($mime !== 'image/jpeg') {
                imagealphablending($dst, false);
                imagesavealpha($dst, true);
            }
            imagecopyresampled($dst, $src, 0, 0, 0, 0, $nw, $nh, $w, $h);
            $tmp = $path . '.tmp';
            $ok = match ($mime) {
                'image/jpeg' => imageinterlace($dst, true) && imagejpeg($dst, $tmp, 82),
                'image/png' => imagepng($dst, $tmp, 9),
                'image/webp' => imagewebp($dst, $tmp, 82),
            };
            clearstatcache(true, $tmp);
            $newSize = $ok && is_file($tmp) ? (int) filesize($tmp) : 0;
            if ($newSize > 0 && ($newSize < $size || $orientation !== 1) && @rename($tmp, $path)) {
                @chmod($path, 0600);
                return [$nw, $nh, $newSize];
            }
            @unlink($tmp);
        } catch (Throwable $e) {
            error_log('CC upload shrink skipped: ' . $e->getMessage());
            @unlink($path . '.tmp');
        }
        return $keep;
    }
}
