import os
OUT = os.environ.get('OUT') or os.path.join(os.path.dirname(os.path.abspath(__file__)), 'out')
os.makedirs(OUT, exist_ok=True)
import json
from playwright.sync_api import sync_playwright
BASE='http://localhost:8099'
opts=[{'value':'2026-12-15T09:00:00.000Z','label':'2:30 PM'},{'value':'2026-12-15T09:15:00.000Z','label':'2:45 PM'},{'value':'2026-12-15T09:30:00.000Z','label':'3:00 PM'}]
def bk(i,n,st,**k): return {'id':'00000000-0000-0000-0000-00000000000%d'%i,'slot_date':'2026-12-15','slot':2,'status':st,'visitor_name':n,'visitor_email':'a%d@x.com'%i,'visitor_phone':'+91900000000%d'%i,'brand':'Chai Co','message':'Need a store','modes':['meet','phone'],'chosen_mode':None,'call_start':None,'meet_link':None,'created_at':'2026-12-08T10:42:00Z','decided_at':None,'admin_note':None,**k}
state={'pending':[bk(1,'Asha Roy','pending',options=opts)],'posts':[]}
lead={'id':'00000000-0000-0000-0000-0000000000a1','name':'Dev Patel','brand':'Dev & Co','email':'dev@x.com','phone':'+9191','needs':['New website'],'budget':'₹50k','launch':'Soon','message':'Hello','status':'new','admin_note':'call him','created_at':'2026-12-07T09:00:00Z'}
res=[]
def ok(n,c): res.append(c); print(('PASS ' if c else 'FAIL ')+n)
with sync_playwright() as p:
    br=p.chromium.launch(); pg=br.new_page(viewport={'width':1100,'height':900}); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
    def api(route):
        rq=route.request; path=rq.url.split('/api/admin/')[1].split('?')[0]
        if path=='me': return route.fulfill(json={'email':'op@example.com'})
        if path=='summary': return route.fulfill(json={'upcoming':[],'pending':state['pending'],'counts':{'pending':len(state['pending']),'newLeads':1,'upcoming':0}})
        if path=='bookings': return route.fulfill(json={'rows':state['pending'],'total':len(state['pending'])})
        if path=='leads': return route.fulfill(json={'rows':[lead],'total':1})
        if rq.method=='POST':
            body=json.loads(rq.post_data); state['posts'].append((path,body,rq.headers.get('x-requested-with')))
            if path=='decide': state['pending']=[]; return route.fulfill(json={'ok':True,'message':'Asha Roy is booked for Tue 15 Dec, 3:00 PM IST via Google Meet.','notes':['No Meet link could be created (Google Calendar isn’t set up yet). The visitor was told a link will follow, so please send one.']})
            if path=='update': return route.fulfill(json={'ok':True,'row':{**lead,**{k:v for k,v in body.items() if k in('status','note')}, 'admin_note':body.get('note',lead['admin_note'])}})
            if path=='delete': return route.fulfill(json={'ok':True})
        route.fulfill(status=404,json={'error':'nf'})
    pg.route(BASE+'/api/admin/**',api); pg.goto(BASE+'/admin.html'); pg.wait_for_selector('.row')
    pg.locator('.row summary').first.click()
    ok('pending row shows decide panel with options', pg.locator('.act').count()==1 and pg.locator('.act .time option').count()==3 and pg.locator('.act .mode option').count()==2)
    pg.screenshot(path=OUT+'/adm_decide.png')
    pg.select_option('.act .time','2026-12-15T09:30:00.000Z'); pg.select_option('.act .mode','meet')
    pg.click('[data-do=approve]'); pg.wait_for_timeout(200)
    ok('first click only arms the button (nothing sent)', len(state['posts'])==0 and 'confirm' in pg.inner_text('[data-do=approve]').lower())
    pg.click('[data-do=approve]'); pg.wait_for_selector('#toast:not([hidden])')
    path,body,hdr=state['posts'][0]
    ok('second click sends decide with mode+time and CSRF header', path=='decide' and body['action']=='approve' and body['mode']=='meet' and body['time']=='2026-12-15T09:30:00.000Z' and hdr=='cc-admin' and body['id'].endswith('1'))
    ok('toast shows result and warning in error style', 'Asha Roy is booked' in pg.inner_text('#toast') and 'No Meet link' in pg.inner_text('#toast') and 'err' in (pg.get_attribute('#toast','class') or ''))
    pg.wait_for_selector('text=Nothing waiting'); ok('view refreshes after approving', True)
    # armed button resets itself
    state['pending']=[bk(2,'Bilal Khan','pending',options=opts)]; pg.reload(); pg.wait_for_selector('.row'); pg.locator('.row summary').first.click()
    pg.click('[data-do=decline]'); pg.wait_for_timeout(4400); ok('armed button disarms after 4s', pg.inner_text('[data-do=decline]')=='Decline')
    # leads: note, status, delete, export
    n0=len(state['posts']); pg.click('#tabs a[data-t=leads]'); pg.wait_for_selector('text=Dev Patel'); pg.locator('.row summary').first.click()
    ok('note box prefilled', pg.input_value('.note')=='call him')
    pg.fill('.note','Quote sent Friday'); pg.click('[data-do=note]'); pg.wait_for_selector('.flash:has-text("Saved")')
    ok('note saved (no confirm needed)', state['posts'][n0][0]=='update' and state['posts'][n0][1]['note']=='Quote sent Friday' and state['posts'][n0][1]['kind']=='lead')
    pg.select_option('.lstatus','won'); pg.wait_for_function("document.querySelector('summary .badge').textContent==='won'")
    ok('status change saved + badge updated', state['posts'][-1][1]['status']=='won' and 'b-won' in pg.get_attribute('summary .badge','class'))
    pg.click('[data-do=delete]'); pg.wait_for_timeout(200); ok('delete needs a second click', len([x for x in state['posts'] if x[0]=='delete'])==0)
    pg.click('[data-do=delete]'); pg.wait_for_selector('#toast:has-text("Deleted")'); ok('delete sent after confirm', any(x[0]=='delete' and x[1]['kind']=='lead' for x in state['posts']))
    pg.click('#tabs a[data-t=bookings]'); pg.wait_for_selector('#q'); pg.fill('#q','asha'); pg.select_option('#st','approved'); pg.wait_for_timeout(600)
    href=pg.get_attribute('#exp','href'); ok('export link follows filters', 'kind=bookings' in href and 'q=asha' in href and 'status=approved' in href)
    ok('no JS errors', not errs or print(errs))
    pg.set_viewport_size({'width':390,'height':800}); pg.click('#tabs a[data-t=leads]'); pg.wait_for_timeout(500); pg.screenshot(path=OUT+'/adm_mobile.png')
    br.close()
print('%d/%d'%(sum(res),len(res)))
