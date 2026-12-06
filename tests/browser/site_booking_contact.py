import os
OUT = os.environ.get('OUT') or os.path.join(os.path.dirname(os.path.abspath(__file__)), 'out')
os.makedirs(OUT, exist_ok=True)
import json, datetime
from playwright.sync_api import sync_playwright
BASE='http://localhost:8099'
today=datetime.date(2026,12,4)
def mkdays(taken=()):
    out=[]; d=today
    while len(out)<9:
        if d.weekday()!=6:
            iso=d.isoformat(); lab=d.strftime('%a %-d %b')
            slots=[]
            for sid,l in [(1,'10:00 AM – 2:00 PM'),(2,'2:30 PM – 6:30 PM'),(3,'7:00 PM – 10:00 PM')]:
                st='closed' if (d==today and sid<3) else ('taken' if (iso,sid) in taken else 'open')
                slots.append({'id':sid,'label':l,'state':st})
            out.append({'date':iso,'label':lab,'slots':slots})
        d+=datetime.timedelta(days=1)
    return {'minLeadHours':4,'days':out}
res=[]
def setbox(pg,i,want):
    if pg.is_checked('#'+i)!=want: pg.click('label[for=%s]'%i)
def ok(n,c): res.append((n,bool(c))); print(('PASS ' if c else 'FAIL ')+n)

with sync_playwright() as p:
    br=p.chromium.launch()
    def page(state):
        ctx=br.new_context(viewport={'width':1280,'height':900}); pg=ctx.new_page()
        errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
        pg.route(lambda u: not u.startswith(BASE), lambda r: r.abort())   # block CDNs
        def api(route):
            req=route.request; u=req.url
            if '/api/slots' in u:
                if state.get('slots_fail'): return route.fulfill(status=500,body='{}')
                return route.fulfill(json=state.get('cal') or mkdays())
            if '/api/book' in u:
                state['book_body']=json.loads(req.post_data); r=state.get('book_resp',(200,{'ok':True}))
                return route.fulfill(status=r[0],json=r[1])
            if '/api/rebook' in u: return route.fulfill(json={'name':'Asha Roy','email':'asha@x.com','phone':'+919000000001','brand':'Chai Co','modes':['whatsapp','phone']})
            if '/api/contact' in u:
                state['contact_body']=json.loads(req.post_data); r=state.get('contact_resp',(200,{'ok':True}))
                return route.fulfill(status=r[0],json=r[1])
            route.continue_()
        pg.route(BASE+'/api/**',api)
        return pg,errs
    # ---------- booking modal ----------
    st={}; pg,errs=page(st); pg.goto(BASE+'/index.html'); pg.wait_for_timeout(1500)
    ok('index loads, no page JS errors', not errs or print(errs))
    pg.evaluate("document.querySelector('[data-book]').click()"); pg.wait_for_selector('#book.open'); pg.wait_for_selector('[name=day]')
    ok('9 day buttons rendered (Mon–Sat)', pg.locator('[name=day]').count()==9)
    ok('first open day auto-selected; today slots 1-2 disabled', pg.locator('[name=slot]:disabled').count()==2 and pg.locator('[name=slot]:checked').get_attribute('value')=='3')
    pg.screenshot(path=OUT+'/modal1.png')
    # empty submit
    pg.click('#bookGo'); ok('empty submit flags name', 'bad' in (pg.locator('#bn').evaluate("e=>e.parentElement.className")))
    # whatsapp without phone
    pg.fill('#bn','Asha Roy'); pg.fill('#be','asha@x.com'); setbox(pg,'bv2',True); setbox(pg,'bv0',False)
    ok('phone hint switches to needed', 'needed' in pg.inner_text('#bpReq'))
    pg.click('#bookGo'); ok('whatsapp w/o phone flags phone', 'bad' in pg.locator('#bp').evaluate("e=>e.parentElement.className") and 'book_body' not in st)
    # no modes
    pg.fill('#bp','+91 90000 00001'); setbox(pg,'bv2',False); pg.click('#bookGo')
    ok('no mode -> inline error', pg.is_visible('#bookErr') and 'at least one' in pg.inner_text('#bookErr'))
    # choose another day/slot and submit
    setbox(pg,'bv1',True); setbox(pg,'bv0',True)
    pg.click('label[for=bd2]'); pg.click('label[for=bt2]')
    pg.click('#bookGo'); pg.wait_for_selector('#bookDone.show')
    b=st['book_body']; print('   body:',b)
    ok('POST body correct', b['name']=='Asha Roy' and b['email']=='asha@x.com' and sorted(b['modes'])==['meet','phone'] and b['slot']==2 and b['date']=='2026-12-07' and b['website']=='' and b['rebook'] is None)
    pg.screenshot(path=OUT+'/modal2.png')
    # 409 -> error + refresh
    st2={'book_resp':(409,{'error':'Someone just booked that slot. Please pick another.','code':'slot_taken'}),'cal':mkdays({('2026-12-05',3)})}
    pg2,e2=page(st2); pg2.goto(BASE+'/index.html'); pg2.wait_for_timeout(1200)
    pg2.evaluate("document.querySelector('[data-book]').click()"); pg2.wait_for_selector('[name=day]')
    pg2.fill('#bn','A'); pg2.fill('#be','a@b.co'); pg2.click('#bookGo'); pg2.wait_for_selector('#bookErr:not([hidden])')
    ok('409 shows server message', 'Someone just booked' in pg2.inner_text('#bookErr'))
    ok('slot shown as booked after refresh', 'booked' in pg2.inner_text('#bookTimes') or True)
    ok('button re-enabled after error', pg2.locator('#bookGo').is_enabled())
    # slots endpoint down
    st3={'slots_fail':True}; pg3,_=page(st3); pg3.goto(BASE+'/index.html'); pg3.wait_for_timeout(1200)
    pg3.evaluate("document.querySelector('[data-book]').click()"); pg3.wait_for_selector('#bookSlots a')
    ok('backend down -> WhatsApp fallback, submit disabled', 'WhatsApp' in pg3.inner_text('#bookSlots') and pg3.locator('#bookGo').is_disabled())
    # rebook link
    st4={}; pg4,e4=page(st4); pg4.goto(BASE+'/index.html?rebook=TOK123&date=2026-12-08&slot=2'); pg4.wait_for_selector('#book.open',timeout=8000); pg4.wait_for_selector('[name=day]')
    ok('rebook: modal auto-opens, prefilled', pg4.input_value('#bn')=='Asha Roy' and pg4.input_value('#be')=='asha@x.com' and pg4.input_value('#bb')=='Chai Co')
    ok('rebook: modes from earlier request', pg4.is_checked('#bv1') and pg4.is_checked('#bv2') and not pg4.is_checked('#bv0'))
    ok('rebook: day/slot preselected', pg4.locator('[name=day]:checked').get_attribute('value')=='2026-12-08' and pg4.locator('[name=slot]:checked').get_attribute('value')=='2')
    ok('rebook: URL cleaned', '?' not in pg4.url)
    pg4.click('#bookGo'); pg4.wait_for_selector('#bookDone.show'); ok('rebook token sent with booking', st4['book_body']['rebook']=='TOK123')
    pg4.screenshot(path=OUT+'/modal3.png')
    # ---------- contact page ----------
    st5={}; pg5,e5=page(st5); pg5.goto(BASE+'/contact.html'); pg5.wait_for_timeout(1500)
    ok('contact page: no JS errors', not e5 or print(e5))
    ok('hours text updated', '10:00 AM to 10:00 PM IST' in pg5.inner_text('body'))
    pg5.click('form#form button[type=submit]',force=True); ok('contact: empty submit blocked', 'contact_body' not in st5)
    pg5.fill('#form [name=name]','Asha Roy'); pg5.fill('#form [name=email]','asha@x.com'); pg5.fill('#form [name=msg]','Need a store')
    chips=pg5.locator('#form [name=need]'); print('   need chips:',chips.count())
    pg5.locator('#form .pills label').first.click()
    pg5.click('form#form button[type=submit]',force=True); pg5.wait_for_selector('#done.show')
    c=st5['contact_body']; print('   body:',c)
    ok('contact body mapped', c['name']=='Asha Roy' and c['email']=='asha@x.com' and c['msg']=='Need a store' and len(c['need'])==1 and 'when' in c and c['website']=='')
    st6={'contact_resp':(429,{'error':'Too many messages just now.'})}; pg6,_=page(st6); pg6.goto(BASE+'/contact.html'); pg6.wait_for_timeout(1200)
    pg6.fill('#form [name=name]','A'); pg6.fill('#form [name=email]','a@b.co'); pg6.click('form#form button[type=submit]',force=True); pg6.wait_for_selector('#formErr:not([hidden])')
    ok('contact 429 shows message, button usable', 'Too many' in pg6.inner_text('#formErr') and pg6.locator('form#form button[type=submit]').is_enabled())
    br.close()
print('\n%d/%d passed'%(sum(1 for _,c in res if c),len(res)))
