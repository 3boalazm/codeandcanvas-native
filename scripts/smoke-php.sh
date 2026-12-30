#!/bin/sh
# Exercises server/php/index.php on PHP's built-in server with a fake sendmail.
#   sh scripts/smoke-php.sh        (needs php-cli with mbstring)
set -eu
cd "$(dirname "$0")/.."
T=$(mktemp -d); PORT=${PORT:-8123}; U=http://127.0.0.1:$PORT/api
mkdir -p "$T/site/api"; cp server/php/index.php "$T/site/api/"
printf '#!/bin/sh\n[ -e "%s/mail-down" ] && exit 1\ncat >> "%s/mail.txt"\n' "$T" "$T" > "$T/sendmail"; chmod +x "$T/sendmail"
php -d sendmail_path="$T/sendmail" -S 127.0.0.1:"$PORT" -t "$T/site" "$T/site/api/index.php" >/dev/null 2>&1 & PID=$!
trap 'kill $PID; rm -rf "$T"' EXIT
for i in 1 2 3 4 5 6 7 8 9 10; do curl -fs "$U/health" >/dev/null && break || sleep .3; done
FAIL=0
t() { want=$1; name=$2; path=$3; body=$4; shift 4
  got=$(curl -s -o "$T/out" -w '%{http_code}' -H 'Content-Type: application/json' "$@" --data-binary "$body" "$U/$path")
  if [ "$got" = "$want" ]; then echo "✓ $name"; else echo "✗ $name — got $got: $(cat "$T/out")"; FAIL=1; fi; }
has() { if eval "$2"; then echo "✓ $1"; else echo "✗ $1"; FAIL=1; fi; }
OK='{"first_name":"سارة","last_name":"QA","email":"qa@example.com","message":"نحتاج هوية وموقع","inquiry":"MA-03","consent":"on","lang":"ar","page":"/ar/contact/","phone":"1"}'
t 201 'valid Arabic inquiry accepted' contact "$OK"
t 200 'same inquiry again is one lead' contact "$OK"
has 'one record stored outside the public folder' '[ "$(cat "$T"/cc-data/leads-*.jsonl | wc -l)" -eq 1 ]'
has 'one email sent, reply goes to the visitor' '[ "$(grep -c "^Reply-To: qa@example.com" "$T/mail.txt")" -eq 1 ]'
has 'email body carries the message' 'sed "1,/^\r*$/d" "$T/mail.txt" | tr -d "\r" | base64 -d | grep -q "نحتاج هوية"'
t 422 'missing consent refused' contact '{"name":"A","email":"a@example.com","message":"Hello there"}'
t 422 'bad email refused' contact '{"name":"A","email":"a@b","message":"Hello there","consent":"on"}'
t 422 'header injection in email refused' contact '{"name":"A","email":"a@example.com\nBcc: x@example.com","message":"Hello there","consent":"on"}'
t 400 'honeypot refused' contact '{"_hp":"x"}'
t 403 'other origin refused' contact "$OK" -H 'Origin: https://evil.example'
has 'non-JSON refused' '[ "$(curl -s -o /dev/null -w "%{http_code}" -H "Content-Type: text/plain" -d "{}" "$U/contact")" = 415 ]'
t 404 'booking is not claimed' booking '{}'
t 201 'newsletter needs no name' newsletter '{"email":"n@example.com","consent":"on"}'
t 201 'line breaks in a name stay out of the headers' career '{"name":"Eve\r\nBcc: victim@example.com","email":"e@example.com","consent":"on","portfolio":"behance.net/eve"}'
has 'no injected Bcc header' '! grep -qi "^Bcc:" "$T/mail.txt"'
touch "$T/mail-down"
t 502 'mail failure is not reported as sent' contact '{"name":"B","email":"b@example.com","message":"Mail is down","consent":"on"}'
rm "$T/mail-down"
t 201 'and the retry goes through' contact '{"name":"B","email":"b@example.com","message":"Mail is down","consent":"on"}'
for i in 1 2 3 4 5 6; do curl -s -o /dev/null -H 'Content-Type: application/json' -d "{\"name\":\"C\",\"email\":\"c$i@example.com\",\"message\":\"Hello $i\",\"consent\":\"on\"}" "$U/contact"; done
t 429 'burst from one visitor is limited' contact '{"name":"D","email":"d@example.com","message":"One too many","consent":"on"}'
exit $FAIL
