import os
OUT = os.environ.get('OUT') or os.path.join(os.path.dirname(os.path.abspath(__file__)), 'out')
os.makedirs(OUT, exist_ok=True)
import json, base64
from playwright.sync_api import sync_playwright
B='http://localhost:8099'
fontcss=''
mails=[{'id':'00000000-0000-0000-0000-0000000000e1','kind':'visitor_approved','to_email':'asha@example.com','subject':'Confirmed: your call with Click & Craft, Tue 15 Dec','status':'failed','attempts':8,'last_error':'Invalid login: 535 Username and Password not accepted','created_at':'2026-12-08T10:00:00Z'},
       {'id':'00000000-0000-0000-0000-0000000000e2','kind':'operator_request','to_email':'op@example.com','subject':'New call request: <b>Bilal</b>','status':'pending','attempts':3,'last_error':'smtp timeout','created_at':'2026-12-08T10:05:00Z'}]
st={'mails':list(mails),'posts':[],'retry_sent':False}
res=[]
def ok(n,c): res.append(c); print(('PASS ' if c else 'FAIL ')+n)
with sync_playwright() as p:
    br=p.chromium.launch(); pg=br.new_page(viewport={'width':1100,'height':900}); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.route(lambda u: u.startswith('https://fonts.googleapis.com'), lambda r: r.fulfill(content_type='text/css',body=fontcss))
    pg.route(lambda u: u.startswith('https://fonts.gstatic.com'), lambda r: r.abort())
    def api(route):
        rq=route.request; path=rq.url.split('/api/admin/')[1].split('?')[0]
        if path=='me': return route.fulfill(json={'email':'op@example.com'})
        if path=='summary': return route.fulfill(json={'upcoming':[],'pending':[],'counts':{'pending':0,'newLeads':0,'upcoming':0,'emailProblems':len(st['mails'])}})
        if path=='emails': return route.fulfill(json={'rows':st['mails']})
        if rq.method=='POST':
            body=json.loads(rq.post_data); st['posts'].append((path,body,rq.headers.get('x-requested-with')))
            if path=='email-retry':
                row=[m for m in st['mails'] if m['id']==body['id']][0]
                if st['retry_sent']: st['mails']=[m for m in st['mails'] if m['id']!=body['id']]; return route.fulfill(json={'ok':True,'sent':True,'row':{**row,'status':'sent'}})
                return route.fulfill(json={'ok':True,'sent':False,'row':{**row,'status':'pending','attempts':1,'last_error':'smtp down'}})
            if path=='email-dismiss': st['mails']=[m for m in st['mails'] if m['id']!=body['id']]; return route.fulfill(json={'ok':True})
        route.fulfill(status=404,json={})
    pg.route(B+'/api/admin/**',api); pg.goto(B+'/admin.html'); pg.wait_for_selector('.alertbox'); pg.wait_for_timeout(500)
    ok('alert box lists both undelivered emails', pg.locator('.mail').count()==2 and 'Emails that need attention' in pg.inner_text('.alertbox'))
    ok('failed vs retrying badges, readable kinds, error shown', 'Failed' in pg.inner_text('.mail >> nth=0') and 'Retrying' in pg.inner_text('.mail >> nth=1') and 'Confirmation' in pg.inner_text('.mail >> nth=0') and '535' in pg.inner_text('.mail >> nth=0'))
    ok('HTML in a subject is shown as text', '<b>Bilal</b>' in pg.inner_text('.mail >> nth=1') and pg.locator('.mail b').count()==0)
    pg.screenshot(path=OUT+'/a_mail.png')
    pg.locator('[data-em=retry]').first.click(); pg.wait_for_selector('#toast:has-text("Still failing")')
    ok('retry sends the id with the CSRF header', st['posts'][0][0]=='email-retry' and st['posts'][0][1]['id'].endswith('e1') and st['posts'][0][2]=='cc-admin')
    ok('a failed retry says so honestly (error style) and keeps the row', 'smtp down' in pg.inner_text('#toast') and 'err' in (pg.get_attribute('#toast','class') or '') and pg.locator('.mail').count()==2)
    st['retry_sent']=True; pg.locator('[data-em=retry]').first.click(); pg.wait_for_selector('#toast:has-text("Email sent")')
    pg.wait_for_function("document.querySelectorAll('.mail').length===1"); ok('a successful retry removes it from the list', True)
    n=len(st['posts']); pg.locator('[data-em=dismiss]').first.click(); pg.wait_for_timeout(250)
    ok('dismiss needs a second click', len(st['posts'])==n)
    pg.locator('[data-em=dismiss]').first.click(); pg.wait_for_selector('#toast:has-text("Dismissed")')
    pg.wait_for_function("!document.querySelector('.alertbox')"); ok('box disappears when nothing needs attention', True)
    ok('no JS errors', not errs or print(errs))
    br.close()
print('%d/%d'%(sum(res),len(res)))
