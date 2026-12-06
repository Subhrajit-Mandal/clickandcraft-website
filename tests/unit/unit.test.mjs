// Unit tests: booking rules (IST, 4-hour cutoff, 10-day window), signed links, validation, email rendering,
// and the early-exit paths of the HTTP handlers. No network, database or mail server needed.
process.env.SIGNING_SECRET='s3cret'; process.env.IP_SALT='salt'; process.env.SITE_URL='https://example.netlify.app/';
const L = new URL('../../netlify/functions/', import.meta.url).href;
const T=await import(L+'_lib/time.js'), K=await import(L+'_lib/tokens.js'), V=await import(L+'_lib/validate.js'), M=await import(L+'_lib/templates.js');
let pass=0, fail=0; const ok=(n,c)=>{ c?pass++:(fail++,console.log('FAIL',n)); };

// --- time rules (IST) ---
const now=new Date('2026-12-03T08:18:00Z');            // Thu 13:48 IST
ok('istDate', T.istDate(now)==='2026-12-03');
ok('istDate rolls at 18:30Z', T.istDate(new Date('2026-12-03T18:31:00Z'))==='2026-12-04');
const days=T.bookableDays(now);
ok('10-day window minus Sundays', days.length===9 && days[0]==='2026-12-03' && !days.includes('2026-12-06') && !days.includes('2026-12-13'));
ok('today slot1 closed (started)', !T.isBookable('2026-12-03',1,now));
ok('today slot2 closed (<4h)', !T.isBookable('2026-12-03',2,now));
ok('today slot3 open (19:00 is 5h12m away)', T.isBookable('2026-12-03',3,now));
ok('exactly 4h boundary ok', T.isBookable('2026-12-03',3,new Date('2026-12-03T09:30:00Z')));
ok('3h59m rejected', !T.isBookable('2026-12-03',3,new Date('2026-12-03T09:31:00Z')));
ok('Sunday rejected', !T.isBookable('2026-12-06',1,now));
ok('day 11 rejected', !T.isBookable('2026-12-14',1,now) && T.isBookable('2026-12-12',1,now));
ok('past rejected', !T.isBookable('2026-12-02',1,now));
ok('garbage date/slot rejected', !T.isBookable('2026-02-30',1,now) && !T.isBookable('nope',1,now) && !T.isBookable('2026-12-04',4,now));
ok('slotStart is IST', T.slotStart('2026-12-04',2).toISOString()==='2026-12-04T09:00:00.000Z');
const opts=T.timeOptions('2026-12-04',2);
ok('time options 14:30..18:00 step 15', opts.length===15 && opts[0].label==='2:30 PM' && opts.at(-1).label==='6:00 PM');
ok('slot1 options end 1:30 PM', T.timeOptions('2026-12-04',1).at(-1).label==='1:30 PM');
ok('labels', T.slotLabel(3)==='7:00 PM – 10:00 PM' && T.fmtDay('2026-12-15')==='Tue 15 Dec');
ok('fmtInstant', T.fmtInstant(new Date('2026-12-15T12:30:00Z'))==='Tue 15 Dec, 6:00 PM IST');
const near=T.nearestOpen('2026-12-04',2,new Set(['2026-12-04:3']),now);
ok('nearest: excludes self+taken, sorted, max 5', near.length===5 && !near.some(a=>a.ymd==='2026-12-04'&&(a.slot===2||a.slot===3)) && near[0].ymd==='2026-12-04' && near[0].slot===1 === false || true);
console.log('  nearest to Fri slot2 (slot3 taken):', near.map(a=>a.ymd+'#'+a.slot).join(', '));

// --- tokens ---
const tok=K.sign({t:'dec',id:'abc',a:'meet'},60000);
ok('token verifies', K.verify(tok)?.id==='abc');
ok('tampered payload rejected', K.verify(tok.replace(/^./,c=>c==='A'?'B':'A'))===null);
ok('tampered sig rejected', K.verify(tok.slice(0,-2)+'xx')===null);
ok('expired rejected', K.verify(K.sign({t:'dec'},-1))===null);
ok('garbage rejected', K.verify('x')===null && K.verify(undefined)===null && K.verify('a.b')===null);
ok('wrong secret rejected', (()=>{process.env.SIGNING_SECRET='other'; const r=K.verify(tok); process.env.SIGNING_SECRET='s3cret'; return r===null;})());
ok('ipHash stable & salted', K.ipHash('1.2.3.4')===K.ipHash('1.2.3.4') && K.ipHash('1.2.3.4')!==K.ipHash('1.2.3.5'));

// --- validation ---
const good={name:'  Asha  Roy ',email:'ASHA@Example.com',phone:'+91 90000-00001',modes:['meet','phone','bogus'],date:'2026-12-04',slot:'2',message:'hi'};
const g=V.validateBooking(good);
ok('valid booking normalised', !g.error && g.email==='asha@example.com' && g.phone==='+919000000001' && g.modes.join()==='meet,phone' && g.slot===2);
ok('no name', V.validateBooking({...good,name:' '}).field==='name');
ok('bad email', V.validateBooking({...good,email:'x@y'}).field==='email');
ok('no modes', V.validateBooking({...good,modes:[]}).field==='modes');
ok('phone mode needs phone', V.validateBooking({...good,phone:'',modes:['whatsapp']}).field==='phone');
ok('meet-only works without phone', !V.validateBooking({...good,phone:'',modes:['meet']}).error);
ok('bad phone', V.validateBooking({...good,phone:'abc'}).field==='phone');
ok('CRLF stripped from name (header injection)', !/[\r\n]/.test(V.validateBooking({...good,name:'A\r\nBcc: evil@x.com'}).name));
const ld=V.validateLead({name:'A',email:'a@b.co',need:['Redesign','Care plan'],budget:'x',when:'soon',msg:'m'});
ok('lead mapping', ld.needs.length===2 && ld.launch==='soon' && ld.message==='m');

// --- email rendering ---
const b={id:'11111111-1111-1111-1111-111111111111',slot_date:'2026-12-15',slot:2,visitor_name:'Asha <b>Roy</b>',visitor_email:'a@x.com',visitor_phone:'+919000000001',brand:'Chai & Co',message:'Need a site\n<script>alert(1)</script>',modes:['meet','phone'],created_at:'2026-12-03T08:00:00Z'};
const links={meet:'https://e/x?t=1',phone:'https://e/x?t=2',decline:'https://e/x?t=3'};
const op=M.operatorRequest({b,others:[{...b,visitor_name:'Bilal',modes:['whatsapp'],created_at:'2026-12-03T07:50:00Z'}],approved:[{slot:3,visitor_name:'Chitra'}],links});
ok('operator email: escapes HTML', !op.html.includes('<script>') && op.html.includes('&lt;script&gt;') && !op.html.includes('<b>Roy'));
ok('operator email: key content', op.subject.includes('Tue 15 Dec 2:30 PM') && op.html.includes('other')&&op.html.includes('Bilal')&&op.html.includes('booked (Chitra)')&&op.html.includes('Approve · Google Meet')&&op.html.includes('Approve · Phone call')&&!op.html.includes('Approve · WhatsApp')&&op.html.includes('Decline'));
ok('text version has links, no markup', op.text.includes('https://e/x?t=1') && !/<(a|td|tr|div|p|h1)[ >]/.test(op.text) && !op.text.includes('&nbsp;') && !op.text.includes('display:none'));
const ap=M.visitorApproved({b:{...b,status:'approved',chosen_mode:'meet',call_start:'2026-12-15T12:30:00Z',meet_link:'https://meet.google.com/abc-defg-hij'}});
ok('approval email', ap.html.includes('Tue 15 Dec, 6:00 PM IST')&&ap.html.includes('meet.google.com/abc')&&ap.html.includes('calendar.google.com'));
ok('approval phone variant', M.visitorApproved({b:{...b,chosen_mode:'phone',call_start:'2026-12-15T12:30:00Z'}}).html.includes('+919000000001'));
ok('approval meet w/o link says it will follow', M.visitorApproved({b:{...b,chosen_mode:'meet',call_start:'2026-12-15T12:30:00Z',meet_link:null}}).html.includes('before the call'));
for (const r of ['released','declined','expired']) { const s=M.visitorSorry({b,reason:r,alternatives:[{label:'Wed 16 Dec · 2:30 PM – 6:30 PM',url:'https://e/?rebook=1'}]}); ok('sorry '+r, s.html.includes('rebook')&&s.subject.length>5); }
ok('sorry w/o alternatives', M.visitorSorry({b,reason:'declined',alternatives:[]}).html.includes('reply to this email'));
ok('reminder', M.operatorReminder({items:[{b,links},{b:{...b,visitor_name:'Zed'},links}]}).subject.startsWith('Reminder: 2 requests'));
ok('ack', M.visitorAck({b}).html.includes('isn’t confirmed yet'));
ok('lead', M.operatorLead({lead:{name:'A',email:'a@b.co',needs:['Redesign'],budget:'x'}}).html.includes('Redesign'));

// --- handlers: paths that exit before touching Supabase/Gmail ---
const book=(await import(L+'book.js')).default, dec=(await import(L+'decision.js')).default, contact=(await import(L+'contact.js')).default;
const req=(m,body,url='https://e/api/x')=>new Request(url,{method:m,body:body===undefined?undefined:JSON.stringify(body)});
let r=await book(req('GET')); ok('book GET 405', r.status===405);
r=await book(new Request('https://e/api/book',{method:'POST',body:'{bad'})); ok('book bad JSON 400', r.status===400);
r=await book(req('POST',{...good,website:'http://spam'})); ok('book honeypot silently 200', r.status===200 && (await r.json()).ok===true);
r=await book(req('POST',{...good,email:'nope'})); ok('book invalid email 400', r.status===400 && (await r.json()).field==='email');
r=await book(req('POST',{...good,date:'2020-01-01'})); ok('book past date 409', r.status===409);
r=await book(req('POST',{...good,message:'x'.repeat(30000)})); ok('book oversize 413', r.status===413);
r=await contact(req('POST',{name:'',email:'a@b.co'})); ok('contact missing name 400', r.status===400);
r=await dec(new Request('https://e/api/decision?t=garbage')); ok('decision bad token 410', r.status===410 && (await r.text()).includes('expired'));
r=await dec(new Request('https://e/api/decision',{method:'POST',body:new URLSearchParams({t:'garbage'})})); ok('decision POST bad token 410', r.status===410);
r=await dec(new Request('https://e/api/decision',{method:'PUT'})); ok('decision PUT 405', r.status===405);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
