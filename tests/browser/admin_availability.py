import os
OUT = os.environ.get('OUT') or os.path.join(os.path.dirname(os.path.abspath(__file__)), 'out')
os.makedirs(OUT, exist_ok=True)
import json
from playwright.sync_api import sync_playwright
BASE='http://localhost:8099'
state={'blocks':[{'id':'00000000-0000-0000-0000-0000000000b1','slot_date':'2026-12-25','slot':None,'reason':'Christmas <b>closed</b>','created_at':'2026-12-01T00:00:00Z'},{'id':'00000000-0000-0000-0000-0000000000b2','slot_date':'2026-12-28','slot':2,'reason':None,'created_at':'2026-12-01T00:00:00Z'}],'posts':[],'approved':False}
res=[]
def ok(n,c): res.append(c); print(('PASS ' if c else 'FAIL ')+n)
with sync_playwright() as p:
    br=p.chromium.launch(); pg=br.new_page(viewport={'width':1100,'height':800}); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
    def api(route):
        rq=route.request; path=rq.url.split('/api/admin/')[1].split('?')[0]
        if path=='me': return route.fulfill(json={'email':'op@example.com'})
        if path=='blocks': return route.fulfill(json={'rows':state['blocks']})
        if rq.method=='POST':
            body=json.loads(rq.post_data); state['posts'].append((path,body,rq.headers.get('x-requested-with')))
            if path=='block':
                state['blocks'].append({'id':'00000000-0000-0000-0000-0000000000b3','slot_date':body['date'],'slot':body['slot'] and int(body['slot']),'reason':body['reason'],'created_at':'x'})
                return route.fulfill(json={'ok':True,'message':'Blocked Tue 15 Dec · whole day. 2 waiting requests were released with an apology.','released':2,'approvedCalls':[{'name':'Gita Sen','email':'g@x.com','slot':3,'when':'2026-12-15T14:00:00Z'}] if state['approved'] else []})
            if path=='unblock': state['blocks']=[b for b in state['blocks'] if b['id']!=body['id']]; return route.fulfill(json={'ok':True})
        route.fulfill(status=404,json={'error':'nf'})
    pg.route(BASE+'/api/admin/**',api); pg.goto(BASE+'/admin.html#availability'); pg.wait_for_selector('#bd')
    ok('Availability tab is active and lists blocks', pg.locator('#tabs a.on').inner_text()=='Availability' and pg.locator('.row').count()==2)
    ok('reason HTML shown as text, whole-day vs slot labels', '<b>closed</b>' in pg.inner_text('#view') and 'Whole day' in pg.inner_text('#view') and '2:30 PM – 6:30 PM' in pg.inner_text('#view'))
    pg.screenshot(path=OUT+'/adm_avail.png')
    pg.click('[data-av=block]'); pg.wait_for_timeout(200)
    ok('empty date is refused with a message, nothing sent', len(state['posts'])==0 and 'Pick a date' in pg.inner_text('#toast'))
    pg.fill('#bd','2026-12-15'); pg.fill('#br','Holiday'); pg.click('[data-av=block]'); pg.wait_for_timeout(200)
    ok('first click on Block only arms it', len(state['posts'])==0 and 'confirm' in pg.inner_text('[data-av=block]').lower())
    state['approved']=True
    pg.click('[data-av=block]'); pg.wait_for_selector('#toast:has-text("Gita Sen")')
    path,body,h=state['posts'][0]
    ok('second click sends block with date, slot=null, reason, CSRF header', path=='block' and body=={'date':'2026-12-15','slot':None,'reason':'Holiday'} and h=='cc-admin')
    ok('approved-call warning shown prominently (error style)', 'not cancelled' in pg.inner_text('#toast') and 'err' in (pg.get_attribute('#toast','class') or ''))
    pg.wait_for_selector('.row:has-text("Holiday")'); ok('list refreshes with the new block', pg.locator('.row').count()==3)
    pg.select_option('#bs','2'); pg.fill('#bd','2026-12-16'); pg.click('[data-av=block]'); pg.click('[data-av=block]'); pg.wait_for_timeout(500)
    ok('slot-specific block sends slot "2"', state['posts'][-1][1]['slot']=='2')
    pg.locator('[data-av=unblock]').first.click(); pg.wait_for_timeout(200); ok('unblock needs a second click', not any(x[0]=='unblock' for x in state['posts']))
    n=pg.locator('.row').count(); pg.locator('[data-av=unblock]').first.click(); pg.wait_for_selector('#toast:has-text("Unblocked")')
    ok('unblock sends id and list shrinks', any(x[0]=='unblock' for x in state['posts']) and pg.locator('.row').count()==n-1)
    ok('no JS errors', not errs or print(errs))
    br.close()
print('%d/%d'%(sum(res),len(res)))
