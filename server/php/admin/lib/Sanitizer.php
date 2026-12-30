<?php
declare(strict_types=1);

/**
 * Allow-list HTML sanitizer for the rich-text fields (page content).
 * Everything not explicitly allowed is unwrapped (kept as text) or dropped
 * with its content (script/style/iframe/...). Only <a href> keeps an attribute,
 * and only for safe URL schemes.
 */
final class Sanitizer
{
    private const ALLOWED = ['p', 'br', 'strong', 'b', 'em', 'i', 'u', 'h2', 'h3', 'h4', 'ul', 'ol', 'li', 'a', 'blockquote', 'hr', 'sup', 'sub'];
    private const DROP_WITH_CONTENT = ['script', 'style', 'iframe', 'object', 'embed', 'noscript', 'template', 'svg', 'math', 'form', 'input', 'button', 'textarea', 'select', 'link', 'meta', 'base', 'head', 'title', 'frame', 'frameset', 'applet', 'audio', 'video', 'canvas'];

    public static function clean(string $html): string
    {
        $html = trim($html);
        if ($html === '') {
            return '';
        }
        $previous = libxml_use_internal_errors(true);
        $doc = new DOMDocument('1.0', 'UTF-8');
        $doc->loadHTML('<?xml encoding="UTF-8"><body>' . $html . '</body>', LIBXML_HTML_NOIMPLIED | LIBXML_HTML_NODEFDTD);
        libxml_clear_errors();
        libxml_use_internal_errors($previous);

        $body = $doc->getElementsByTagName('body')->item(0);
        if (!$body instanceof DOMElement) {
            return trim(htmlspecialchars(strip_tags($html), ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'));
        }
        self::walk($body);

        $out = '';
        foreach (iterator_to_array($body->childNodes) as $child) {
            $out .= $doc->saveHTML($child);
        }
        return trim($out);
    }

    private static function walk(DOMNode $parent): void
    {
        foreach (iterator_to_array($parent->childNodes) as $node) {
            if ($node instanceof DOMText) {
                continue;
            }
            if (!$node instanceof DOMElement) {
                $parent->removeChild($node); // comments, processing instructions, CDATA
                continue;
            }
            $tag = strtolower($node->tagName);
            if (in_array($tag, self::DROP_WITH_CONTENT, true)) {
                $parent->removeChild($node);
                continue;
            }
            self::walk($node);
            if (!in_array($tag, self::ALLOWED, true)) {
                while ($node->firstChild !== null) {
                    $parent->insertBefore($node->firstChild, $node);
                }
                $parent->removeChild($node);
                continue;
            }
            self::cleanAttributes($node, $tag);
        }
    }

    private static function cleanAttributes(DOMElement $node, string $tag): void
    {
        $href = $tag === 'a' ? trim($node->getAttribute('href')) : '';
        while ($node->attributes !== null && $node->attributes->length > 0) {
            $node->removeAttributeNode($node->attributes->item(0));
        }
        if ($tag === 'a' && $href !== '' && self::safeHref($href)) {
            $node->setAttribute('href', $href);
            if (preg_match('#^https?://#i', $href)) {
                $node->setAttribute('rel', 'noopener noreferrer');
            }
        }
    }

    private static function safeHref(string $href): bool
    {
        if (preg_match('/[\x00-\x20\x7f]/', $href)) {
            return false;
        }
        return (bool) preg_match('#^(?:https?://|mailto:|tel:|/(?!/)|\#)#i', $href);
    }
}
