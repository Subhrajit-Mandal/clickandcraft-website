import os
OUT = os.environ.get('OUT') or os.path.join(os.path.dirname(os.path.abspath(__file__)), 'out')
os.makedirs(OUT, exist_ok=True)
from playwright.sync_api import sync_playwright
B = 'http://localhost:8099'
res = []
def ok(n, c): res.append(bool(c)); print(('PASS ' if c else 'FAIL ') + n)
BASE = {'upcoming': [], 'pending': [], 'counts': {'pending': 0, 'newLeads': 0, 'upcoming': 0, 'emailProblems': 0}}
def view(br, summary, emails=None):
    pg = br.new_page(viewport={'width': 1000, 'height': 700}); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.route(lambda u: not u.startswith(B), lambda r: r.abort())
    def api(route):
        path = route.request.url.split('/api/admin/')[1].split('?')[0]
        route.fulfill(json={'me': {'email': 'op@example.com'}, 'summary': summary, 'emails': {'rows': emails or []}}.get(path, {}))
    pg.route(B + '/api/admin/**', api); pg.goto(B + '/admin.html'); pg.wait_for_selector('.stat'); return pg, errs
with sync_playwright() as p:
    br = p.chromium.launch()
    pg, e = view(br, {**BASE, 'system': {'jobLastRun': 'x', 'jobMinutesAgo': 4, 'jobStale': False, 'jobErrors': []}})
    t = pg.inner_text('.sys'); ok('fresh job: calm green line', 'ran 4 min ago' in t and 'All systems normal' in t and pg.locator('.sys.bad').count() == 0)
    pg.screenshot(path=OUT + '/sys_ok.png')
    pg, e = view(br, {**BASE, 'system': {'jobLastRun': 'x', 'jobMinutesAgo': 0, 'jobStale': False, 'jobErrors': []}}); ok('0 minutes reads "just now"', 'ran just now' in pg.inner_text('.sys'))
    pg, e = view(br, {**BASE, 'system': {'jobLastRun': 'x', 'jobMinutesAgo': 52, 'jobStale': True, 'jobErrors': []}})
    t = pg.inner_text('.sys'); ok('stopped job: red warning that says what is paused', pg.locator('.sys.bad').count() == 1 and 'not run for 52 minutes' in t and 'paused' in t)
    pg.screenshot(path=OUT + '/sys_stale.png')
    pg, e = view(br, {**BASE, 'system': {'jobLastRun': None, 'jobMinutesAgo': None, 'jobStale': True, 'jobErrors': []}}); ok('never run: says "not run yet"', 'not run yet' in pg.inner_text('.sys') and pg.locator('.sys.bad').count() == 1)
    pg, e = view(br, {**BASE, 'system': {'jobLastRun': 'x', 'jobMinutesAgo': 3, 'jobStale': False, 'jobErrors': ['email retries: relation <img src=x onerror=window.__x=1> missing', 'cleaning old emails: x']}})
    t = pg.inner_text('.sys'); ok('job with problems: red, counts them, shows the first', pg.locator('.sys.bad').count() == 1 and 'hit 2 problems' in t and 'email retries' in t)
    ok('error text is shown as text, never executed', pg.evaluate('window.__x') is None and pg.locator('.sys img').count() == 0)
    pg, e = view(br, {**BASE, 'system': {'jobLastRun': 'x', 'jobMinutesAgo': 1, 'jobStale': False, 'jobErrors': ['one problem']}}); ok('singular wording for one problem', 'hit 1 problem:' in pg.inner_text('.sys'))
    pg, e = view(br, BASE); ok('older API without system info: no strip, page still works', pg.locator('.sys').count() == 0 and pg.locator('.stat').count() == 3)
    pg, e = view(br, {**BASE, 'counts': {**BASE['counts'], 'emailProblems': 1}, 'system': {'jobLastRun': 'x', 'jobMinutesAgo': 9, 'jobStale': False, 'jobErrors': []}},
                 [{'id': '00000000-0000-0000-0000-0000000000e1', 'kind': 'visitor_ack', 'to_email': 'a@x.com', 'subject': 's', 'status': 'failed', 'attempts': 8, 'last_error': 'smtp', 'created_at': 'x'}])
    t = pg.inner_text('.sys'); ok('with failed emails the "all normal" claim is dropped', 'ran 9 min ago' in t and 'All systems normal' not in t and pg.locator('.alertbox').count() == 1)
    ok('no JS errors in any state', not e or print(e))
    br.close()
print('%d/%d' % (sum(res), len(res)))
