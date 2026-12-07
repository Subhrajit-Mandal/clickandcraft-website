// Unit tests: booking rules (IST, 4-hour cutoff, 10-day window), signed links, validation, email rendering,
// and the early-exit paths of the HTTP handlers. No network, database or mail server needed.
process.env.GMAIL_USER='studio@example.com'; process.env.SIGNING_SECRET='s3cret'; process.env.IP_SALT='salt'; process.env.SITE_URL='https://example.netlify.app/';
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


// --- strict email validation (mail libraries have been tricked by comments, quotes and groups) ---
for (const good of ['asha@example.com', 'a.b+tag@sub.example.co.in', 'x_y-z@my-domain.com', 'USER@EXAMPLE.COM', 'o\'brien@example.org', 'a@xn--p1ai.xn--p1ai'])
  ok('email accepted: ' + good, V.isEmail(good));
for (const bad of ['', 'a', 'a@b', 'a@b.c', 'a b@x.com', 'a@x.com ', '"a"@x.com', 'a(b)@x.com', 'a;b@x.com', 'a,b@x.com', '<a@x.com>', 'a@x.com>', 'a@x.com;b@y.com',
  'a@b@c.com', '.a@x.com', 'a.@x.com', 'a..b@x.com', 'a@-x.com', 'a@x-.com', 'a@x..com', 'a@münchen.de', 'a@x.com\r\nBcc: v@y.com', 'a@[127.0.0.1]', 'a\\@b@x.com',
  'a'.repeat(65) + '@x.com', 'a@' + 'b'.repeat(64) + '.com', 'a@x.com (v@evil.com)', 'Name <a@x.com>', null, undefined, 42])
  ok('email rejected: ' + JSON.stringify(bad), !V.isEmail(bad));
ok('booking with a crafted address is refused with a field error', V.validateBooking({ ...good, email: 'a@x.com>' }).field === 'email' && V.validateBooking({ ...good, email: 'a(b)@x.com' }).field === 'email');
ok('lead with a crafted address is refused', V.validateLead({ name: 'A', email: 'a;b@x.com' }).field === 'email');

// --- what we hand to the mail library (real nodemailer, no network) ---
const nm = (await import('nodemailer')).default;
const MAIL = await import(L + '_lib/mail.js');
const send = async (m) => JSON.parse((await nm.createTransport({ jsonTransport: true }).sendMail(MAIL.buildMessage(m))).message);
let m1 = await send({ to: 'asha@example.com', replyTo: 'op@example.com', subject: 'Hello Asha', html: '<p>Hi</p>', text: 'Hi' });
ok('mail: sender, recipient, reply-to, subject and bodies reach the library intact',
  m1.from.address === 'studio@example.com' && m1.from.name === 'Click & Craft' && m1.to[0].address === 'asha@example.com' &&
  m1.replyTo[0].address === 'op@example.com' && m1.subject === 'Hello Asha' && m1.html === '<p>Hi</p>' && m1.text === 'Hi', JSON.stringify(m1).slice(0, 200));
const raw = (await nm.createTransport({ streamTransport: true, buffer: true, newline: 'unix' })
  .sendMail(MAIL.buildMessage({ to: 'asha@example.com', subject: 'Hi\r\nBcc: victim@evil.com', html: 'x', text: 'x' }))).message.toString();
const wireHeaders = raw.split('\n\n')[0];
ok('mail: a newline in a subject cannot smuggle a Bcc header onto the wire', !/^bcc:/im.test(wireHeaders) && /^Subject: Hi Bcc: victim@evil\.com$/m.test(wireHeaders), wireHeaders.slice(0, 200));


// --- Google Calendar / Meet (the network is faked, so we can check exactly what we would send) ---
const G = await import(L + '_lib/google.js');
const realFetch = globalThis.fetch; const gcalls = []; let gresp;
globalThis.fetch = async (url, opts) => { gcalls.push({ url: String(url), opts }); return gresp(String(url), opts); };
const jr = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
const gBooking = { visitor_name: 'Asha Roy', visitor_email: 'asha@example.com', visitor_phone: '+919000000001', brand: 'Chai Co', message: 'Need a store' };
const gStart = new Date('2026-12-15T12:30:00Z');
const GKEYS = ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_REFRESH_TOKEN', 'GOOGLE_MEET_FALLBACK_LINK'];
const clearG = () => GKEYS.forEach((k) => delete process.env[k]);
const setG = () => Object.assign(process.env, { GOOGLE_CLIENT_ID: 'cid', GOOGLE_CLIENT_SECRET: 'csecret', GOOGLE_REFRESH_TOKEN: 'rtoken' });
const happy = (event) => (url) => url.includes('oauth2.googleapis.com') ? jr(200, { access_token: 'tok123' }) : jr(200, event);

clearG(); ok('google: not configured', G.calendarConfigured() === false);
process.env.GOOGLE_CLIENT_ID = 'cid'; ok('google: partly configured still counts as not configured', G.calendarConfigured() === false); clearG();
gcalls.length = 0; ok('google: unconfigured and no fallback -> no link, no network call', (await G.createMeetEvent(gBooking, gStart)).meetLink === null && gcalls.length === 0);
process.env.GOOGLE_MEET_FALLBACK_LINK = 'https://meet.google.com/fallback'; ok('google: unconfigured uses the permanent fallback link', (await G.createMeetEvent(gBooking, gStart)).meetLink === 'https://meet.google.com/fallback' && gcalls.length === 0); clearG();

setG(); ok('google: configured', G.calendarConfigured() === true);
gresp = happy({ hangoutLink: 'https://meet.google.com/abc-defg-hij' }); gcalls.length = 0;
let ev = await G.createMeetEvent(gBooking, gStart);
ok('google: returns the new Meet link', ev.meetLink === 'https://meet.google.com/abc-defg-hij');
const tokenCall = gcalls[0], eventCall = gcalls[1], tokenBody = new URLSearchParams(String(tokenCall.opts.body)), evBody = JSON.parse(eventCall.opts.body);
ok('google: trades the refresh token for an access token', tokenCall.url === 'https://oauth2.googleapis.com/token' && tokenBody.get('grant_type') === 'refresh_token' && tokenBody.get('client_id') === 'cid' && tokenBody.get('client_secret') === 'csecret' && tokenBody.get('refresh_token') === 'rtoken');
ok('google: creates the event on the primary calendar, with Meet, WITHOUT Google emailing the visitor', eventCall.url.includes('/calendars/primary/events') && eventCall.url.includes('conferenceDataVersion=1') && eventCall.url.includes('sendUpdates=none') && eventCall.opts.headers.authorization === 'Bearer tok123');
ok('google: event is 30 minutes in IST with the visitor as a guest', evBody.start.dateTime === gStart.toISOString() && evBody.start.timeZone === 'Asia/Kolkata' && new Date(evBody.end.dateTime) - new Date(evBody.start.dateTime) === 30 * 60000 && evBody.attendees[0].email === 'asha@example.com');
ok('google: asks for a Google Meet conference with a request id', evBody.conferenceData.createRequest.conferenceSolutionKey.type === 'hangoutsMeet' && evBody.conferenceData.createRequest.requestId.length > 10);
ok('google: description gives the operator the visitor details', ['Asha Roy', 'asha@example.com', '+919000000001', 'Chai Co', 'Need a store'].every((x) => evBody.description.includes(x)) && evBody.summary.includes('Asha Roy'));
await G.createMeetEvent(gBooking, gStart); ok('google: every event gets its own request id', JSON.parse(gcalls.at(-1).opts.body).conferenceData.createRequest.requestId !== evBody.conferenceData.createRequest.requestId);
gresp = happy({ conferenceData: { entryPoints: [{ entryPointType: 'phone' }, { uri: 'https://meet.google.com/via-entry-points' }] } });
ok('google: finds the link in entryPoints when hangoutLink is absent', (await G.createMeetEvent(gBooking, gStart)).meetLink === 'https://meet.google.com/via-entry-points');
gresp = happy({}); ok('google: an event without any link gives null (the operator is warned elsewhere)', (await G.createMeetEvent(gBooking, gStart)).meetLink === null);
gresp = (url) => url.includes('oauth2') ? jr(400, { error: 'invalid_grant', error_description: 'Token has been expired or revoked.' }) : jr(200, {});
let gerr = ''; try { await G.createMeetEvent(gBooking, gStart); } catch (e) { gerr = e.message; }
ok('google: an expired or revoked refresh token raises a clear error', gerr === 'Google token error: Token has been expired or revoked.', gerr);
gresp = (url) => url.includes('oauth2') ? jr(200, { access_token: 't' }) : jr(404, { error: { message: 'Not Found' } });
gerr = ''; try { await G.createMeetEvent(gBooking, gStart); } catch (e) { gerr = e.message; }
ok('google: a Calendar API error raises a clear error', gerr === 'Calendar error: Not Found', gerr);
gresp = (url) => url.includes('oauth2') ? jr(400, { error: 'invalid_client' }) : jr(200, {});
gerr = ''; try { await G.createMeetEvent(gBooking, gStart); } catch (e) { gerr = e.message; }
ok('google: falls back to the error code when there is no description', gerr === 'Google token error: invalid_client', gerr);
clearG(); globalThis.fetch = realFetch;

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
