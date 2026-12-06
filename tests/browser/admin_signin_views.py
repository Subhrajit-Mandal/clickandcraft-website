import os
OUT = os.environ.get('OUT') or os.path.join(os.path.dirname(os.path.abspath(__file__)), 'out')
os.makedirs(OUT, exist_ok=True)
import json
from playwright.sync_api import sync_playwright
BASE='http://localhost:8099'
bk=lambda i,n,st,**k:{'id':str(i),'slot_date':'2026-12-15','slot':2,'status':st,'visitor_name':n,'visitor_email':'a%d@x.com'%i,'visitor_phone':'+91900000000%d'%i,'brand':'Chai & Co','message':'Need a store\nsoon','modes':['meet','phone'],'chosen_mode':None,'call_start':None,'meet_link':None,'created_at':'2026-12-08T10:42:00Z','decided_at':None,'admin_note':None,**k}
rows=[bk(1,'Asha Roy','approved',chosen_mode='meet',call_start='2026-12-15T12:30:00Z',meet_link='https://meet.google.com/abc-defg-hij'),bk(2,'Bilal Khan','pending'),bk(3,'<img src=x onerror=window.__xss=1>','pending')]
leads=[{'id':'l1','name':'Dev Patel','brand':'Dev & Co','email':'dev@x.com','phone':'+9191','needs':['New website','Care plan'],'budget':'₹50k','launch':'Soon','message':'Hello','status':'new','admin_note':None,'created_at':'2026-12-07T09:00:00Z'}]
log=[]
with sync_playwright() as p:
    br=p.chromium.launch(); 
    def mk(signed):
        pg=br.new_page(viewport={'width':1100,'height':800}); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
        state={'signed':signed}
        def api(route):
            u=route.request.url; path=u.split('/api/admin/')[1].split('?')[0]
            if path=='login': state['login']=json.loads(route.request.post_data); return route.fulfill(json={'ok':True})
            if path=='logout': state['signed']=False; return route.fulfill(json={'ok':True})
            if not state['signed']: return route.fulfill(status=401,json={'error':'Not signed in'})
            if path=='me': return route.fulfill(json={'email':'op@example.com'})
            if path=='summary': return route.fulfill(json={'upcoming':[rows[0]],'pending':rows[1:],'counts':{'pending':2,'newLeads':1,'upcoming':1}})
            if path=='bookings': state['last_q']=u; return route.fulfill(json={'rows':rows,'total':3})
            if path=='leads': return route.fulfill(json={'rows':leads,'total':1})
        pg.route(BASE+'/api/admin/**',api); return pg,errs,state
    res=[]
    def ok(n,c): res.append(c); print(('PASS ' if c else 'FAIL ')+n)
    pg,errs,st=mk(False); pg.goto(BASE+'/admin.html'); pg.wait_for_selector('#login:not([hidden])')
    ok('signed out: login screen, app hidden', pg.is_hidden('#app'))
    pg.fill('#email','op@example.com'); pg.click('#loginBtn'); pg.wait_for_selector('#loginMsg:not([hidden])')
    ok('login submits email + shows neutral message', st['login']['email']=='op@example.com' and 'sign-in link is on its way' in pg.inner_text('#loginMsg'))
    pg.screenshot(path=OUT+'/adm_login.png')
    pg2,e2,s2=mk(True); pg2.goto(BASE+'/admin.html'); pg2.wait_for_selector('#app:not([hidden])'); pg2.wait_for_selector('.stat')
    ok('signed in: app shows email + stats', 'op@example.com' in pg2.inner_text('#who') and pg2.locator('.stat').count()==3)
    ok('today lists pending + upcoming', pg2.locator('.row').count()==3)
    ok('XSS name rendered as text, not executed', pg2.evaluate('window.__xss')is None and '<img' in pg2.inner_text('#view'))
    pg2.locator('.row summary').nth(2).click(); ok('row expands with details', pg2.locator('.row[open] .detail').count()==1 and 'meet.google.com' in pg2.inner_text('.row[open]'))
    pg2.screenshot(path=OUT+'/adm_today.png')
    pg2.click('#tabs a[data-t=bookings]'); pg2.wait_for_selector('#q')
    ok('bookings tab loads rows + filters', pg2.locator('.row').count()==3 and pg2.locator('#st option').count()==6)
    pg2.fill('#q','asha'); pg2.wait_for_timeout(600); ok('search sends q=asha', 'q=asha' in s2['last_q'])
    pg2.select_option('#st','pending'); pg2.wait_for_timeout(400); ok('status filter sent', 'status=pending' in s2['last_q'])
    pg2.click('#tabs a[data-t=leads]'); pg2.wait_for_selector('text=Dev Patel'); ok('leads tab', 'Dev Patel' in pg2.inner_text('#view') and 'Care plan' not in pg2.inner_text('.row summary'))
    pg2.locator('.row summary').first.click(); ok('lead details show needs', 'New website, Care plan' in pg2.inner_text('.row[open]'))
    pg2.screenshot(path=OUT+'/adm_leads.png')
    pg2.click('#logout'); pg2.wait_for_selector('#login:not([hidden])'); ok('sign out returns to login', pg2.is_hidden('#app'))
    ok('no JS errors', not errs and not e2 or print(errs,e2))
    # mobile
    pm=br.new_page(viewport={'width':390,'height':800}); 
    br.close()
print('%d/%d'%(sum(res),len(res)))
