<?php
declare(strict_types=1);

/**
 * Validates and normalises input against the field definitions in
 * schema/collections.php. Only declared fields survive (no mass assignment),
 * readonly fields always keep their stored value, and every error is keyed by
 * the dotted field path so the UI can show it next to the input.
 */
final class Validator
{
    private const CONTAINERS = ['tabs', 'collapsible'];
    private const REQUIRED_MSG = 'هذا الحقل مطلوب.';

    /**
     * @param list<array<string,mixed>> $fields
     * @param array<string,mixed> $input
     * @param array<string,mixed> $existing
     * @param array<string,string> $errors
     * @return array<string,mixed>
     */
    public static function run(array $fields, array $input, array $existing, string $path, array &$errors, bool $creating): array
    {
        $out = [];
        foreach ($fields as $field) {
            $type = (string) $field['type'];
            if ($type === 'collapsible') {
                $out += self::run($field['fields'], $input, $existing, $path, $errors, $creating);
                continue;
            }
            if ($type === 'tabs') {
                foreach ($field['tabs'] as $tab) {
                    $name = (string) $tab['name'];
                    $sub = self::run(
                        $tab['fields'],
                        self::asMap($input[$name] ?? null),
                        self::asMap($existing[$name] ?? null),
                        self::join($path, $name),
                        $errors,
                        $creating
                    );
                    if ($sub !== []) {
                        $out[$name] = $sub;
                    }
                }
                continue;
            }

            $name = (string) $field['name'];
            $fieldPath = self::join($path, $name);

            if (!empty($field['readonly'])) {
                if (array_key_exists($name, $existing)) {
                    // Null is meaningful for an optional readonly value (for example an unrated review dimension).
                    // Preserve the key instead of making it indistinguishable from a legacy missing field.
                    $out[$name] = $existing[$name];
                }
                continue;
            }

            $present = array_key_exists($name, $input);
            $raw = $present ? $input[$name] : ($creating ? null : ($existing[$name] ?? null));
            if (!$present && $creating && array_key_exists('default', $field)) {
                $raw = $field['default'] === 'now' ? gmdate('Y-m-d\TH:i:s\Z') : $field['default'];
            }

            $value = self::field($field, $raw, $existing[$name] ?? null, $fieldPath, $errors, $creating);
            if ($value === null || $value === '' || ($value === [] && $type !== 'array')) {
                if (!empty($field['required']) && $type !== 'checkbox' && !isset($errors[$fieldPath])) {
                    $errors[$fieldPath] = self::REQUIRED_MSG;
                }
                continue;
            }
            if ($type === 'array') {
                $min = (int) ($field['minRows'] ?? (!empty($field['required']) ? 1 : 0));
                if (count($value) < $min && !isset($errors[$fieldPath])) {
                    $errors[$fieldPath] = $min === 1 && !empty($field['required']) ? self::REQUIRED_MSG : "أضف {$min} عناصر على الأقل.";
                }
                if ($value === []) {
                    continue;
                }
            }
            $out[$name] = $value;
        }
        return $out;
    }

    /** @param array<string,mixed> $field @param array<string,string> $errors */
    private static function field(array $field, mixed $raw, mixed $existing, string $path, array &$errors, bool $creating): mixed
    {
        $type = (string) $field['type'];
        if ($raw === null || $raw === '') {
            if ($type === 'checkbox') {
                return false;
            }
            return null;
        }
        switch ($type) {
            case 'text':
            case 'textarea':
            case 'email':
                if (!is_string($raw) && !is_int($raw) && !is_float($raw)) {
                    $errors[$path] = 'قيمة غير صالحة.';
                    return null;
                }
                $value = self::cleanString((string) $raw, $type === 'textarea');
                if ($value === '') {
                    return null;
                }
                $max = (int) ($field['max'] ?? ($type === 'textarea' ? 20000 : 500));
                if (mb_strlen($value) > $max) {
                    $errors[$path] = "الحد الأقصى {$max} حرفًا.";
                    return null;
                }
                if ($type === 'email' && (!filter_var($value, FILTER_VALIDATE_EMAIL) || mb_strlen($value) > 190)) {
                    $errors[$path] = 'بريد إلكتروني غير صالح.';
                    return null;
                }
                return self::applyRules($field, $value, $path, $errors);

            case 'richtext':
                if (!is_string($raw)) {
                    $errors[$path] = 'قيمة غير صالحة.';
                    return null;
                }
                if (mb_strlen($raw) > 200000) {
                    $errors[$path] = 'المحتوى طويل جدًا.';
                    return null;
                }
                $clean = Sanitizer::clean($raw);
                return $clean === '' ? null : $clean;

            case 'number':
                if (!is_int($raw) && !is_float($raw) && !(is_string($raw) && is_numeric($raw))) {
                    $errors[$path] = 'أدخل رقمًا صحيحًا.';
                    return null;
                }
                $num = $raw + 0;
                if (!empty($field['integer'])) {
                    if ($num != (int) $num) {
                        $errors[$path] = 'أدخل رقمًا صحيحًا بدون كسور.';
                        return null;
                    }
                    $num = (int) $num;
                }
                if (isset($field['min']) && $num < $field['min']) {
                    $errors[$path] = 'القيمة أقل من الحد الأدنى (' . $field['min'] . ').';
                    return null;
                }
                if (isset($field['max']) && $num > $field['max']) {
                    $errors[$path] = 'القيمة أكبر من الحد الأقصى (' . $field['max'] . ').';
                    return null;
                }
                return $num;

            case 'checkbox':
                return filter_var($raw, FILTER_VALIDATE_BOOLEAN);

            case 'select':
                $allowed = array_map(static fn (array $o): string => (string) $o['value'], $field['options']);
                if (!is_string($raw) || !in_array($raw, $allowed, true)) {
                    $errors[$path] = 'اختيار غير صالح.';
                    return null;
                }
                return $raw;

            case 'date':
                if (!is_string($raw)) {
                    $errors[$path] = 'تاريخ غير صالح.';
                    return null;
                }
                try {
                    $date = new DateTimeImmutable($raw, new DateTimeZone('UTC'));
                } catch (Exception) {
                    $errors[$path] = 'تاريخ غير صالح.';
                    return null;
                }
                $date = $date->setTimezone(new DateTimeZone('UTC'));
                return !empty($field['dayOnly']) ? $date->format('Y-m-d') : $date->format('Y-m-d\TH:i:s\Z');

            case 'relationship':
            case 'upload':
                if (is_array($raw) && isset($raw['id'])) {
                    $raw = $raw['id'];
                }
                if (!(is_int($raw) || (is_string($raw) && ctype_digit($raw))) || (int) $raw <= 0) {
                    $errors[$path] = 'اختيار غير صالح.';
                    return null;
                }
                $id = (int) $raw;
                if (!Store::exists((string) $field['to'], $id)) {
                    $errors[$path] = 'العنصر المختار غير موجود.';
                    return null;
                }
                return $id;

            case 'group':
                if (!is_array($raw)) {
                    $errors[$path] = 'قيمة غير صالحة.';
                    return null;
                }
                $sub = self::run($field['fields'], $raw, self::asMap($existing), $path, $errors, $creating);
                return $sub === [] ? null : $sub;

            case 'array':
                if (!is_array($raw) || !array_is_list($raw)) {
                    $errors[$path] = 'قيمة غير صالحة.';
                    return null;
                }
                $max = (int) ($field['maxRows'] ?? 100);
                if (count($raw) > $max) {
                    $errors[$path] = "الحد الأقصى {$max} عنصرًا.";
                    return null;
                }
                $items = [];
                foreach ($raw as $i => $item) {
                    if (!is_array($item)) {
                        $errors[self::join($path, (string) $i)] = 'قيمة غير صالحة.';
                        continue;
                    }
                    // Rows the editor left blank are dropped silently instead of failing "required".
                    if (self::isBlank($item)) {
                        continue;
                    }
                    $row = self::run($field['fields'], $item, [], self::join($path, (string) $i), $errors, true);
                    if ($row !== []) {
                        $items[] = $row;
                    }
                }
                return $items;
        }
        $errors[$path] = 'نوع حقل غير مدعوم.';
        return null;
    }

    private static function isBlank(mixed $value): bool
    {
        if ($value === null || $value === '' || $value === false) {
            return true;
        }
        if (is_string($value)) {
            return trim($value) === '';
        }
        if (is_array($value)) {
            foreach ($value as $child) {
                if (!self::isBlank($child)) {
                    return false;
                }
            }
            return true;
        }
        return false;
    }

    /** @param array<string,mixed> $field @param array<string,string> $errors */
    private static function applyRules(array $field, string $value, string $path, array &$errors): ?string
    {
        foreach ($field['rules'] ?? [] as $rule) {
            switch ($rule) {
                case 'slug':
                    if (!preg_match('/^[\p{L}\p{N}]+(?:[-_][\p{L}\p{N}]+)*$/u', $value)) {
                        $errors[$path] = 'استخدم حروفًا وأرقامًا وشرطات فقط (بدون مسافات).';
                        return null;
                    }
                    break;
                case 'path':
                    $value = strtolower((string) preg_replace('#/{2,}#', '/', trim($value, " \t\n\r\0\x0B/")));
                    if ($value === '' || !preg_match('#^[a-z0-9]+(?:-[a-z0-9]+)*(?:/[a-z0-9]+(?:-[a-z0-9]+)*)*$#', $value)) {
                        $errors[$path] = 'استخدم حروفًا إنجليزية صغيرة وأرقامًا وشرطات فقط، ويمكن فصل المستويات بـ /';
                        return null;
                    }
                    break;
                case 'color':
                    if (!preg_match('/^#[0-9a-f]{6}$/i', $value)) {
                        $errors[$path] = 'اكتب لونًا بصيغة سداسية كاملة مثل #1749e8';
                        return null;
                    }
                    break;
                case 'url':
                    if (!preg_match('#^(?:https?://\S+|/(?!/)\S*|mailto:\S+|tel:\S+|\#\S*)$#i', $value)) {
                        $errors[$path] = 'رابط غير صالح (يجب أن يبدأ بـ https:// أو / أو mailto: أو tel:).';
                        return null;
                    }
                    break;
                case 'menu_url':
                    if (!preg_match('#^(?:/|\#|https?://|mailto:|tel:)\S*$#i', $value)) {
                        $errors[$path] = 'استخدم رابطًا داخليًا يبدأ بـ / أو #، أو رابط https/mailto/tel كاملًا';
                        return null;
                    }
                    break;
            }
        }
        return $value;
    }

    private static function cleanString(string $value, bool $multiline): string
    {
        $value = (string) preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/', '', $value);
        if (!$multiline) {
            $value = (string) preg_replace('/[\r\n\t]+/', ' ', $value);
        }
        return trim($value);
    }

    /** @return array<string,mixed> */
    private static function asMap(mixed $value): array
    {
        return is_array($value) && !array_is_list($value) ? $value : [];
    }

    private static function join(string $path, string $name): string
    {
        return $path === '' ? $name : $path . '.' . $name;
    }
}
