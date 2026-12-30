#!/usr/bin/env node
/* ==========================================================================
   make-htaccess.mjs — writes an Apache / LiteSpeed .htaccess (Hostinger)
   from _redirects, mirroring what vercel.json does on Vercel: legacy 301s,
   404 page, HTTPS + apex, security and cache headers.

   Usage (called by build.sh):
     node scripts/make-htaccess.mjs _redirects dist/.htaccess
   ========================================================================== */
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';

const [src, out] = process.argv.slice(2);
const esc = (s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
const seen = new Set();
const rules = [];

for (const raw of readFileSync(src, 'utf8').split(/\r?\n/)) {
  const line = raw.trim();
  if (!line || line.startsWith('#')) continue;
  const [from, to, status = '301'] = line.split(/\s+/);
  if (from === '/*' || from === '/index.html') continue; // handled separately
  let path = decodeURIComponent(from).replace(/^\//, '');
  let pattern;
  if (path.endsWith('/*')) pattern = '^' + esc(path.slice(0, -2)) + '(/.*)?$';
  else pattern = '^' + esc(path.replace(/\/$/, '')) + '/?$';
  if (seen.has(pattern)) continue;
  seen.add(pattern);
  rules.push(`RewriteRule ${pattern} ${to} [R=${status},L,NE]`);
}

/* Content-Security-Policy. script-src allows same-origin files plus the exact
   inline <script> blocks present in the built pages (hashed here, so a new or
   edited inline block is picked up by the next build with no list to maintain).
   Inline event-handler attributes (onclick=…) are NOT allowed and fail the build. */
const hashes = new Set();
const site = dirname(out);
for (const file of readdirSync(site, { recursive: true })) {
  if (!String(file).endsWith('.html')) continue;
  const html = readFileSync(join(site, String(file)), 'utf8');
  for (const [, attrs, body] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    if (/\bsrc\s*=/.test(attrs)) continue;
    const type = attrs.match(/\btype="([^"]*)"/)?.[1] || '';
    if (type && !/javascript|module/.test(type)) continue; // JSON data blocks never execute
    hashes.add(`'sha256-${createHash('sha256').update(body.replace(/\r\n?/g, '\n')).digest('base64')}'`);
  }
  const markup = html.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, '');
  const handler = markup.match(/<[a-z][^>]*\son[a-z]+\s*=\s*["'][^"']*["']/i);
  if (handler) throw new Error(`${file}: inline event handler is blocked by the CSP — use addEventListener: ${handler[0].slice(-80)}`);
}
/* The optional providers in assets/js/config.js ship with empty IDs. Their hosts
   are only allowed once an approved ID is filled in. */
const config = readFileSync(join(site, 'assets/js/config.js'), 'utf8');
const enabled = (key) => new RegExp(`${key}:\\s*'[^']+'`).test(config);
const google = enabled('ga4MeasurementId') || enabled('gtmContainerId');
const clarity = enabled('clarityProjectId');
const vendor = [
  ...(google ? ['https://www.googletagmanager.com', 'https://*.google-analytics.com', 'https://*.analytics.google.com'] : []),
  ...(clarity ? ['https://*.clarity.ms'] : []),
].map((h) => ' ' + h).join('');
const csp = [
  "default-src 'self'",
  `script-src 'self' ${[...hashes].sort().join(' ')}${vendor}`,
  "style-src 'self' 'unsafe-inline'", // pages use style="…" attributes throughout
  `img-src 'self' data: blob:${vendor}`,
  "font-src 'self'",
  `connect-src 'self'${vendor}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
  'upgrade-insecure-requests',
].join('; ');

const htaccess = `# Generated from _redirects for Hostinger (LiteSpeed/Apache)
Options -Indexes
DirectoryIndex index.html
DirectorySlash On
ErrorDocument 404 /404.html
AddDefaultCharset UTF-8
AddType image/svg+xml .svg
AddType font/woff2 .woff2
AddType application/manifest+json .webmanifest

<IfModule mod_rewrite.c>
RewriteEngine On

# Force HTTPS
RewriteCond %{HTTPS} !=on
RewriteCond %{HTTP:X-Forwarded-Proto} !https
RewriteRule ^ https://%{HTTP_HOST}%{REQUEST_URI} [R=301,L,NE]

# www -> apex
RewriteCond %{HTTP_HOST} ^www\\.(.+)$ [NC]
RewriteRule ^ https://%1%{REQUEST_URI} [R=301,L,NE]

# Hide the Git checkout that Hostinger's Git deploy leaves in public_html
RewriteRule (^|/)\\.git(/|$) - [R=404,L]

# CSS/JS links carry ?v=<content hash>, so those exact URLs never change
RewriteCond %{QUERY_STRING} ^v=[0-9a-f]{6,}$
RewriteRule ^assets/.+\\.(css|js)$ - [E=CC_IMMUTABLE:1]

# Lead forms (server/php/index.php)
RewriteRule ^api/(health|contact|newsletter|career)/?$ api/index.php [L]

# /index.html -> /
RewriteCond %{THE_REQUEST} \\s/index\\.html[\\s?]
RewriteRule ^index\\.html$ / [R=301,L]

# Legacy WordPress URLs -> native routes
${rules.join('\n')}
</IfModule>

<IfModule mod_headers.c>
Header always set X-Content-Type-Options "nosniff"
Header always set X-Frame-Options "SAMEORIGIN"
Header always set Referrer-Policy "strict-origin-when-cross-origin"
Header always set Permissions-Policy "camera=(), microphone=(), geolocation=()"
Header always set Strict-Transport-Security "max-age=15552000"
Header always set Cross-Origin-Opener-Policy "same-origin-allow-popups"
Header always set Content-Security-Policy "${csp}"
<FilesMatch "\\.html$">
Header set Cache-Control "public, max-age=0, must-revalidate"
</FilesMatch>
<FilesMatch "\\.(woff2?|ttf|otf)$">
Header set Cache-Control "public, max-age=31536000, immutable"
</FilesMatch>
<FilesMatch "\\.(css|js)$">
Header set Cache-Control "public, max-age=3600, stale-while-revalidate=86400"
Header set Cache-Control "public, max-age=31536000, immutable" env=CC_IMMUTABLE
</FilesMatch>
<FilesMatch "\\.(svg|png|jpe?g|webp)$">
Header set Cache-Control "public, max-age=86400, stale-while-revalidate=604800"
</FilesMatch>
# The app shell is revalidated on every visit. Later Header set directives win,
# so sw.js must NOT inherit the one-hour cache above.
<FilesMatch "^sw\\.js$">
Header set Cache-Control "public, max-age=0, must-revalidate"
Header set Service-Worker-Allowed "/"
</FilesMatch>
<FilesMatch "^manifest\\.webmanifest$">
Header set Cache-Control "public, max-age=3600"
</FilesMatch>
</IfModule>

<IfModule mod_deflate.c>
AddOutputFilterByType DEFLATE text/html text/css application/javascript text/javascript application/json application/manifest+json image/svg+xml text/xml application/xml text/plain
</IfModule>
`;
writeFileSync(out, htaccess);
console.log(`${rules.length} redirect rules and a CSP with ${hashes.size} inline-script hash(es) written to ${out}`);
