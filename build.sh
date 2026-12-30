#!/bin/sh
# Copies the deployable static site into dist/ (the committed HTML is already final).
set -eu
rm -rf dist
mkdir -p dist
# Root files
for f in index.html 404.html offline.html manifest.webmanifest sw.js favicon.svg manus-routes.json robots.txt sitemap.xml _redirects google59d6c1a82a1cce60.html; do
  [ -f "$f" ] && cp "$f" dist/
done
# Shared assets
cp -R assets dist/
# Lead dashboard (noindex, operator-only). The API itself must be deployed as a
# Node service; the static build only ships the dashboard shell.
mkdir -p dist/crm
cp server/crm.html dist/crm/index.html

# Every route folder (anything that contains an index.html, except tooling folders)
for d in */; do
  d="${d%/}"
  case "$d" in assets|dist|docs|node_modules|partials|scripts) continue ;; esac
  if [ -f "$d/index.html" ]; then cp -R "$d" dist/; fi
done
# Source masters stay in the repository: pages use the .webp / .woff2 versions,
# and the PNG and TTF originals alone were ~57 MB of every deploy.
if grep -rqE 'assets/media/[^" )]+\.png|assets/fonts/[^" )]+\.ttf' dist --include='*.html' --include='*.css' --include='*.js'; then
  echo 'build: a page references a PNG/TTF master; link the .webp/.woff2 version instead' >&2
  exit 1
fi
rm -f dist/assets/media/*.png dist/assets/fonts/*.ttf
rm -rf 'dist/assets/brand/Brand Owners' # uncropped portrait originals
# PHP lead endpoint and studio admin API for Hostinger. Vercel would publish the source as text.
if [ -z "${VERCEL:-}" ]; then
  mkdir -p dist/api && cp server/php/index.php dist/api/index.php
  cp -R server/admin dist/admin # studio admin: noindex, needs an account
  cp -R server/php/admin dist/admin-api
fi
# /_vercel/insights only exists on Vercel; elsewhere it is a 404 on every page.
if [ -z "${VERCEL:-}" ]; then
  find dist -name '*.html' -exec sed -i.bak '/\/_vercel\/insights\/script\.js/d' {} +
  find dist -name '*.html.bak' -delete
fi
# Apache / LiteSpeed rules for Hostinger (Vercel ignores this file)
node scripts/make-htaccess.mjs _redirects dist/.htaccess
printf 'Static site built in dist/\n'
