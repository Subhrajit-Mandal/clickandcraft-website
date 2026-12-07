#!/usr/bin/env bash
# Browser tests: the real pages in headless Chromium with every /api call mocked, so no backend is needed.
# Requirements: Python 3, `pip install playwright` and `python3 -m playwright install chromium`.
# Screenshots land in tests/browser/out/ (or $OUT).
set -uo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"
python3 -m http.server 8099 >/dev/null 2>&1 & SERVER=$!
trap 'kill $SERVER 2>/dev/null || true' EXIT
sleep 1.5
status=0
for t in site_booking_contact admin_signin_views admin_actions admin_availability admin_email_outbox admin_system_status; do
  echo "== $t"
  out="$(python3 "tests/browser/$t.py" 2>&1)"
  echo "$out" | grep -E "FAIL|passed|^[0-9]+/[0-9]+|Traceback|Error" || true
  echo "$out" | grep -qE "FAIL|Traceback" && status=1
done
exit $status
