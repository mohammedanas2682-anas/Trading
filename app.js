/* TradeSheet Pro — app.js
   Features:
   - Auth (signup/login/demo)
   - UID per user, saved to localStorage
   - Per-user trades saved under key ts_trades_<uid>
   - Trade form with Exit, radio buttons (TP/SL/Manual)
   - Pips & P/L calculation (pips = P/L; lot doesn't affect)
   - TradingView resolver
   - Calendar popup with prev/next, auto NFP/CPI/FOMC marks
   - Analyze charts (Chart.js)
   - Market session boxes
   - Theme toggle + save
   - Default leverage in profile used to fill trade leverage
*/

/* ---------- Utility ---------- */
const $ = id => document.getElementById(id);
const nowISO = ()=> new Date().toISOString().slice(0,19).replace('T',' ');
const uid = ()=> 'TRD-' + Math.random().toString(36).slice(2,9).toUpperCase();

function saveUsers(u){ localStorage.setItem('ts_users', JSON.stringify(u||{})); }
function loadUsers(){ return JSON.parse(localStorage.getItem('ts_users')||'{}'); }
function saveCurrent(email){ localStorage.setItem('ts_current', email); }
function loadCurrent(){ return localStorage.getItem('ts_current'); }
function saveTradesFor(uid,arr){ localStorage.setItem('ts_trades_'+uid, JSON.stringify(arr||[])); }
function loadTradesFor(uid){ return JSON.parse(localStorage.getItem('ts_trades_'+uid) || '[]'); }
function saveTheme(t){ localStorage.setItem('ts_theme', t); }
function loadTheme(){ return localStorage.getItem('ts_theme') || 'dark'; }

/* ---------- Initial demo user ---------- */
(function demoBootstrap(){
  let users = loadUsers();
  const demoEmail = 'mohammedanas2682@gmail.com';
  if(!users[demoEmail]){
    const id = uid();
    users[demoEmail] = { uid:id, name:'Demo User', email:demoEmail, pass:'mohdanas098', plan:'Free', leverage:100, created: nowISO() };
    saveUsers(users);
    // sample trades array
    const sample = [
      { id:'t1', symbol:'XAUUSD', type:'Buy', entry:1950.5, exit:1980, sl:1938, tp:1980, size:1, leverage:100, status:'Closed', reason:'Breakout', created: nowISO() },
      { id:'t2', symbol:'BTCUSD', type:'Buy', entry:60000, exit:60500, sl:59000, tp:65000, size:0.01, leverage:100, status:'Closed', reason:'Momentum', created: nowISO() }
    ];
    sample.forEach(s=> computePipsAndPL(s));
    saveTradesFor(id, sample);
  }
})();

/* ---------- DOM refs ---------- */
const authArea = $('authArea'), signupModal = $('signupModal'), planModal = $('planModal');
const loginEmail = $('loginEmail'), loginPass = $('loginPass'), loginBtn = $('loginBtn'), openSignup = $('openSignup'), openDemo = $('openDemo');
const suName = $('suName'), suEmail = $('suEmail'), suPass = $('suPass'), suPass2 = $('suPass2'), createAccount = $('createAccount');
const choosePlanBtn = $('choosePlanBtn'), planOptions = document.querySelectorAll('.planOption'), uploadProof = $('uploadProof');
const mainApp = $('mainApp'), uidBadge = $('uidBadge');
const logoutBtn = $('logoutBtn'), openProfile = $('openProfile'), profileLeverage = $('profileLeverage'), saveProfileBtn = $('saveProfileBtn');

const addTradeBtn = $('addTradeBtn'), tradesTable = $('tradesTable'), totalTrades = $('totalTrades');
const searchBar = $('searchBar'), autosuggest = $('autosuggest'), searchBtn = $('searchBtn');
const analyzeBtn = $('analyzeBtn'), analysisModal = $('analysisModal'), closeAnalysis = $('closeAnalysis');
const chartPL = document.getElementById('chartPL'), chartPie = document.getElementById('chartPie');
const tradeModal = $('tradeModal'), closeTradeModal = $('closeTradeModal'), saveTradeBtn = $('saveTradeBtn');
const tSymbol = $('tSymbol'), tType = $('tType'), tEntry = $('tEntry'), tExit = $('tExit'), tSL = $('tSL'), tTP = $('tTP'), tSize = $('tSize'), tLeverage = $('tLeverage'), tReason = $('tReason');
const calendarBtn = $('calendarBtn'), calendarModal = $('calendarModal'), closeCalendarModal = $('closeCalendarModal'), fullCalendar = $('fullCalendar');
const miniCalendar = $('miniCalendar'), prevCal = $('prevCal'), nextCal = $('nextCal'), calMonthTitle = $('calMonthTitle');
const profileName = $('profileName'), profileEmail = $('profileEmail'), profilePlan = $('profilePlan'), profileUID = $('profileUID');
const calendarBtnTop = $('calendarBtn');
const exportBtn = $('exportBtn'), importBtn = $('importBtn');
const themeToggle = $('themeToggle'), timeNow = $('timeNow');

let plChartInst = null, pieChartInst = null;

/* ---------- State ---------- */
let state = {
  users: loadUsers(),
  currentEmail: loadCurrent(),
  currentUser: null,
  trades: [],
  editingId: null,
  calendarOffset: 0,
  selectedPlanTemp: null
};

/* ---------- Theme init ---------- */
(function initTheme(){
  const t = loadTheme();
  if(t === 'dark') document.body.classList.add('theme-dark');
  else document.body.classList.remove('theme-dark');
})();

/* ---------- Helpers: pips / PL ---------- */
function pipSizeFor(symbol){
  const s = (symbol||'').toUpperCase();
  if(s.includes('XAU')) return 0.1;
  if(s.includes('JPY')) return 0.01;
  if(/^[A-Z]{6}$/.test(s) && s.endsWith('USD')) return 0.0001;
  return 1; // crypto fallback
}
function computePipsAndPL(trade){
  trade.pips = null; trade.pl = null;
  if(trade.entry == null || trade.exit == null) return trade;
  const entry = Number(trade.entry), exit = Number(trade.exit);
  if(!isFinite(entry) || !isFinite(exit)) return trade;
  const pip = pipSizeFor(trade.symbol);
  const dir = (trade.type && trade.type.toLowerCase()==='sell') ? -1 : 1;
  const move = (exit - entry) * dir;
  const pips = move / pip;
  trade.pips = Number(pips);
  trade.pl = Number(pips); // per request: PL == pips
  return trade;
}

/* ---------- TradingView resolver ---------- */
function tradingViewUrlFor(input){
  if(!input) return 'https://www.tradingview.com';
  const raw = String(input).trim();
  const s = raw.toUpperCase().replace(/[^A-Z0-9]/g,'');
  if(s.includes('XAU')) return 'https://www.tradingview.com/chart/?symbol=' + encodeURIComponent('OANDA:XAUUSD');
  if(/^[A-Z]{6}$/.test(s) && s.endsWith('USD')) return 'https://www.tradingview.com/chart/?symbol=' + encodeURIComponent('OANDA:'+s);
  // crypto common
  const cryptoPrefixes = ['BTC','ETH','BNB','ADA','SOL','DOGE','XRP','LTC','TRX'];
  if(cryptoPrefixes.some(p => s.startsWith(p) || s.includes(p))){
    const guess = s.endsWith('USDT')? s : s + 'USDT';
    return 'https://www.tradingview.com/chart/?symbol=' + encodeURIComponent('BINANCE:'+guess);
  }
  if(s.length <= 6){
    const guess = s.endsWith('USDT') ? s : (s + 'USDT');
    return 'https://www.tradingview.com/chart/?symbol=' + encodeURIComponent('BINANCE:'+guess);
  }
  return 'https://www.tradingview.com/symbols/?search=' + encodeURIComponent(raw);
}

/* ---------- Persist / load ---------- */
function persistUsers(){ saveUsers(state.users); }
function persistTrades(){ if(state.currentUser) saveTradesFor(state.currentUser.uid, state.trades); }

/* ---------- Render trades table ---------- */
function renderTrades(){
  tradesTable.innerHTML = '';
  const list = state.trades || [];
  totalTrades.textContent = list.length;
  if(list.length === 0){
    tradesTable.innerHTML = `<tr><td colspan="12" class="tiny muted">No trades yet</td></tr>`; return;
  }
  for(const t of list){
    const tr = document.createElement('tr');
    const pips = (t.pips !== null && t.pips !== undefined) ? Number(t.pips).toFixed(2) : '-';
    const pl = (t.pl !== null && t.pl !== undefined) ? Number(t.pl).toFixed(2) : '-';
    const plClass = (t.pl>0) ? 'pl-profit' : (t.pl<0) ? 'pl-loss' : '';
    const icon = symbolIcon(t.symbol);
    tr.innerHTML = `
      <td><input type="checkbox" data-id="${t.id}" /></td>
      <td><div class="flex items-center gap-2">${icon}<div>${t.symbol}</div></div></td>
      <td>${t.type}</td>
      <td>${t.entry ?? ''}</td>
      <td>${t.exit ?? ''}</td>
      <td>${t.sl ?? ''}</td>
      <td>${t.tp ?? ''}</td>
      <td>${t.leverage ?? '-'}</td>
      <td>${t.status ?? ''}</td>
      <td>${pips}</td>
      <td class="${plClass}">$${pl}</td>
      <td>
        <button class="btn-ghost editBtn" data-id="${t.id}">Edit</button>
        <button class="btn-ghost delBtn" data-id="${t.id}">Del</button>
        <button class="btn-ghost chartBtn" data-symbol="${t.symbol}">Chart</button>
      </td>
    `;
    tradesTable.appendChild(tr);
  }

  // events
  document.querySelectorAll('.delBtn').forEach(b=> b.onclick = e=>{
    const id = e.target.dataset.id; if(confirm('Delete?')) { state.trades = state.trades.filter(x=> x.id !== id); persistTrades(); renderTrades(); }
  });
  document.querySelectorAll('.editBtn').forEach(b=> b.onclick = e=>{
    const id = e.target.dataset.id; openEdit(id);
  });
  document.querySelectorAll('.chartBtn').forEach(b=> b.onclick = e=>{
    const sym = e.target.dataset.symbol; window.open(tradingViewUrlFor(sym),'_blank');
  });
}

/* ---------- symbol icon helper ---------- */
function symbolIcon(sym){
  const s = (sym||'').toUpperCase();
  if(s.includes('XAU')) return `<svg width="24" height="24"><circle cx="12" cy="12" r="11" fill="#CBB26A"/><path d="M7 12h10" stroke="#211818" stroke-width="1.2"/></svg>`;
  if(s.includes('BTC')) return `<svg width="24" height="24"><circle cx="12" cy="12" r="11" fill="#F7931A"/><path d="M10 8c1-.2 2-.3 3 0" stroke="#fff" stroke-width="1"/></svg>`;
  return `<svg width="24" height="24"><rect x="3" y="3" width="18" height="18" rx="4" fill="#2b2b2b" opacity="0.12"/></svg>`;
}

/* ---------- Auth & session ---------- */
openDemo.addEventListener('click', ()=>{
  const users = loadUsers(); const demo = 'mohammedanas2682@gmail.com';
  if(users[demo]) { state.currentEmail = demo; saveCurrent(demo); loadSession(); }
  else { alert('Demo not initialized'); }
});
openSignup.addEventListener('click', ()=> showModal('signupModal'));
$('closeSignup').addEventListener('click', ()=> hideModal('signupModal'));
createAccount.addEventListener('click', ()=>{
  const name = suName.value.trim(), email = (suEmail.value||'').trim().toLowerCase(), pass = suPass.value, pass2 = suPass2.value;
  if(!name || !email || !pass) return alert('Fill fields'); if(pass !== pass2) return alert('Passwords mismatch');
  let users = loadUsers();
  if(users[email]) return alert('Email exists');
  const id = uid();
  users[email] = { uid:id, name, email, pass, plan:'Free', leverage:100, created: nowISO() };
  saveUsers(users); state.users = users;
  saveTradesFor(id, []); alert('Account created'); hideModal('signupModal'); showModal('planModal');
});
$('closePlan').addEventListener('click', ()=> hideModal('planModal'));
planOptions.forEach(b=> b.addEventListener('click', (e)=> { planOptions.forEach(x=>x.classList.remove('active')); b.classList.add('active'); state.selectedPlanTemp = b.dataset.plan; }));
uploadProof.addEventListener('click', ()=>{
  const users = loadUsers(); const last = Object.keys(users).slice(-1)[0]; if(!last) return alert('No user');
  users[last].plan = state.selectedPlanTemp || 'Free'; saveUsers(users); alert('Plan assigned'); hideModal('planModal');
});

loginBtn.addEventListener('click', ()=>{
  const email = (loginEmail.value||'').trim().toLowerCase(), pass = loginPass.value;
  const users = loadUsers();
  if(email === 'mohammedanas2682@gmail.com' && pass === 'mohdanas098'){ if(!users[email]) { const id = uid(); users[email] = { uid:id, name:'Demo User', email, pass:'mohdanas098', plan:'Free', leverage:100, created: nowISO() }; saveUsers(users); saveTradesFor(id,[]); } state.currentEmail = email; saveCurrent(email); loadSession(); return; }
  if(!users[email]) return alert('No account'); if(users[email].pass !== pass) return alert('Wrong password');
  state.currentEmail = email; saveCurrent(email); loadSession();
});

function loadSession(){
  state.users = loadUsers();
  state.currentUser = state.users[state.currentEmail];
  state.trades = loadTradesFor(state.currentUser.uid) || [];
  uidBadge.textContent = state.currentUser.uid;
  profileName.textContent = state.currentUser.name || '';
  profileEmail.value = state.currentUser.email || '';
  profilePlan.textContent = state.currentUser.plan || 'Free';
  profileUID.textContent = state.currentUser.uid;
  profileLeverage.value = state.currentUser.leverage || 100;
  persistTrades();
  hideElement('authArea'); showElement('mainApp');
  renderTrades(); updateMarketSessions(); renderMiniCalendar(); renderCalendar(); startClock();
}

/* ---------- Modals helpers ---------- */
function showModal(id){ $(id).classList.remove('hidden'); }
function hideModal(id){ $(id).classList.add('hidden'); }
function hideElement(id){ const el=$(id); if(el) el.classList.add('hidden'); }
function showElement(id){ const el=$(id); if(el) el.classList.remove('hidden'); }

/* ---------- Add / Edit trade ---------- */
addTradeBtn.addEventListener('click', ()=> {
  state.editingId = null; $('tradeModalTitle').textContent = 'Add Trade';
  tSymbol.value = ''; tType.value='Buy'; tEntry.value=''; tExit.value=''; tSL.value=''; tTP.value=''; tSize.value=''; tLeverage.value = state.currentUser?.leverage || ''; tReason.value=''; document.querySelectorAll('[name="closeType"]').forEach(r=> r.checked = false); showModal('tradeModal');
});
closeTradeModal.addEventListener('click', ()=> hideModal('tradeModal'));

function openEdit(id){
  const t = state.trades.find(x=>x.id===id); if(!t) return;
  state.editingId = id; $('tradeModalTitle').textContent = 'Edit Trade';
  tSymbol.value = t.symbol; tType.value = t.type; tEntry.value = t.entry; tExit.value = t.exit || ''; tSL.value = t.sl || ''; tTP.value = t.tp || ''; tSize.value = t.size || ''; tLeverage.value = t.leverage || state.currentUser.leverage; tReason.value = t.reason || '';
  // set radio
  const closeType = t.closeType || 'manual';
  document.querySelectorAll('[name="closeType"]').forEach(r=> r.checked = (r.value===closeType));
  showModal('tradeModal');
}

saveTradeBtn.addEventListener('click', ()=>{
  const sym = (tSymbol.value||'').toUpperCase().trim();
  if(!sym) return alert('Symbol required');
  const entry = parseFloat(tEntry.value);
  const exitV = tExit.value.trim() === '' ? null : parseFloat(tExit.value);
  const type = tType.value; const sl = tSL.value? parseFloat(tSL.value): null; const tp = tTP.value? parseFloat(tTP.value): null;
  const size = tSize.value || '';
  const lev = tLeverage.value || state.currentUser.leverage || 0;
  const reason = tReason.value || '';
  const radio = document.querySelector('[name="closeType"]:checked')?.value || 'manual';
  const status = (exitV!==null || radio!=='manual') ? 'Closed' : 'Open';

  const trade = {
    id: state.editingId || ('t_'+Math.random().toString(36).slice(2,9)),
    symbol: sym, type, entry, exit: exitV, sl, tp, size, leverage:lev, reason, status, closeType: radio, created: nowISO()
  };

  // if radio is tp or sl and exit is null, set exit = tp or sl to calculate
  if((radio === 'tp' || radio==='sl') && (exitV === null)){
    trade.exit = (radio==='tp') ? tp : sl;
  }

  if(trade.exit !== null && trade.exit !== undefined) computePipsAndPL(trade);

  if(state.editingId){
    const i = state.trades.findIndex(x=> x.id === state.editingId);
    if(i>=0) state.trades[i] = trade;
  } else {
    state.trades.unshift(trade);
  }
  persistTrades(); renderTrades(); hideModal('tradeModal');
});

/* ---------- Analyze (charts) ---------- */
analyzeBtn.addEventListener('click', ()=>{
  // prepare data
  const closed = state.trades.filter(t=> t.pl !== null && t.pl !== undefined);
  const labels = closed.map(t=> t.created.slice(0,10)).reverse();
  const data = closed.map(t=> Number(t.pl.toFixed(2))).reverse();
  const wins = closed.filter(t=> t.pl>0).length;
  const losses = closed.filter(t=> t.pl<0).length;

  // PL chart
  if(plChartInst) plChartInst.destroy();
  plChartInst = new Chart(chartPL.getContext('2d'), {
    type:'line',
    data: { labels, datasets:[{ label:'P/L (pips)', data, borderColor:'#FFD166', backgroundColor:'rgba(255,209,102,0.08)', fill:true }]},
    options:{ responsive:true, maintainAspectRatio:false }
  });

  // Pie
  if(pieChartInst) pieChartInst.destroy();
  pieChartInst = new Chart(chartPie.getContext('2d'), {
    type:'pie', data:{ labels:['Win','Loss'], datasets:[{ data:[wins,losses], backgroundColor:['#37b24d','#ff6b6b'] }]},
    options:{ responsive:true, maintainAspectRatio:false }
  });

  // stats text
  const totalPips = closed.reduce((s,t)=> s + (t.pl||0), 0);
  const avg = closed.length? (totalPips/closed.length).toFixed(2):0;
  $('analysisStats').innerHTML = `<div class="tiny muted">Total Pips: ${totalPips.toFixed(2)} &nbsp; Avg: ${avg} &nbsp; Wins: ${wins} &nbsp; Losses: ${losses}</div>`;

  showModal('analysisModal');
});
$('closeAnalysis').addEventListener('click', ()=> hideModal('analysisModal'));

/* ---------- Calendar rendering ---------- */
let calBaseOffset = 0;
prevCal.addEventListener('click', ()=> { calBaseOffset--; renderCalendarFull(); renderMiniCalendar(); });
nextCal.addEventListener('click', ()=> { calBaseOffset++; renderCalendarFull(); renderMiniCalendar(); });
calendarBtn.addEventListener('click', ()=> showModal('calendarModal'));
closeCalendarModal.addEventListener('click', ()=> hideModal('calendarModal'));

function renderMiniCalendar(){
  miniCalendar.innerHTML = '';
  const now = new Date();
  const base = new Date(now.getFullYear(), now.getMonth() + calBaseOffset, 1);
  const year = base.getFullYear(), month = base.getMonth();
  calMonthTitle.textContent = base.toLocaleString(undefined,{month:'long', year:'numeric'});
  const firstDay = new Date(year,month,1).getDay();
  const daysIn = new Date(year, month+1, 0).getDate();
  const grid = document.createElement('div'); grid.className = 'mini-grid';
  // add blanks
  for(let i=0;i<firstDay;i++){ const c = document.createElement('div'); c.className='cal-day'; miniCalendar.appendChild(c); }
  // trades by day
  const map = {};
  for(const t of state.trades){
    const d = new Date(t.created);
    if(d.getFullYear()===year && d.getMonth()===month){
      const day = d.getDate(); map[day] = map[day]||[]; map[day].push(t);
    }
  }
  for(let d=1; d<=daysIn; d++){
    const cell = document.createElement('div'); cell.className='cal-day';
    const dn = document.createElement('div'); dn.className='day-num'; dn.textContent = d; cell.appendChild(dn);
    const arr = map[d]||[];
    if(arr.length){
      const wrap = document.createElement('div'); wrap.style.marginTop='6px';
      arr.slice(0,3).forEach(t=>{
        const dot = document.createElement('span'); dot.style.display='inline-block'; dot.style.width='10px'; dot.style.height='10px'; dot.style.borderRadius='99px'; dot.style.marginRight='6px';
        dot.style.background = (t.pl>0)? '#37b24d': (t.pl<0)? '#ff6b6b' : '#c7c7c7';
        wrap.appendChild(dot);
      });
      cell.appendChild(wrap);
      cell.onclick = ()=> {
        let s = `Trades on ${year}-${String(month+1).padStart(2,'0')}-${String(d).padStart(2,'0')}:\\n`;
        arr.forEach(t=> s+= `${t.symbol} ${t.type} entry:${t.entry} exit:${t.exit||'-'} pips:${t.pips||'-'}\\n`);
        alert(s);
      };
    }
    miniCalendar.appendChild(cell);
  }
}

/* full calendar (simple month view) */
function renderCalendarFull(){
  fullCalendar.innerHTML = '';
  const now = new Date();
  const base = new Date(now.getFullYear(), now.getMonth() + calBaseOffset, 1);
  const year = base.getFullYear(), month = base.getMonth();
  const firstDay = new Date(year, month, 1).getDay();
  const daysIn = new Date(year, month+1, 0).getDate();
  const wrapper = document.createElement('div'); wrapper.className='calendar-grid';
  // header
  const header = document.createElement('div'); header.innerHTML = `<h4>${base.toLocaleString(undefined,{month:'long', year:'numeric'})}</h4>`;
  fullCalendar.appendChild(header);
  // blanks
  const grid = document.createElement('div'); grid.style.display='grid'; grid.style.gridTemplateColumns='repeat(7,1fr)'; grid.style.gap='6px';
  for(let i=0;i<firstDay;i++) grid.appendChild(document.createElement('div'));
  for(let d=1; d<=daysIn; d++){
    const cell = document.createElement('div'); cell.style.padding='8px'; cell.style.border='1px solid rgba(255,255,255,0.03)'; cell.style.borderRadius='8px'; cell.style.background='rgba(255,255,255,0.01)';
    const h = document.createElement('div'); h.textContent = d; h.style.fontWeight='700'; cell.appendChild(h);
    // check events (NFP approx first Fri)
    const events = generateForexEvents(year, month);
    const key = `${year}-${String(month+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
    if(events[key]){
      const b = document.createElement('div'); b.textContent = events[key].title; b.style.marginTop='8px'; b.style.background='rgba(255,215,0,0.12)'; b.style.padding='4px'; b.style.borderRadius='6px'; cell.appendChild(b);
    }
    grid.appendChild(cell);
  }
  fullCalendar.appendChild(grid);
}

/* forex events generator */
function generateForexEvents(year, month){
  const ev = {};
  // NFP: first Friday
  let d=1; while(new Date(year,month,d).getDay() !== 5) d++;
  ev[`${year}-${String(month+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`] = { title:'NFP' };
  // CPI approx 12th
  ev[`${year}-${String(month+1).padStart(2,'0')}-${String(12).padStart(2,'0')}`] = { title:'CPI' };
  // FOMC quarterly rough: Mar/Jun/Sep/Dec
  const fomcMonths = [2,5,8,11];
  if(fomcMonths.includes(month)) ev[`${year}-${String(month+1).padStart(2,'0')}-${String(16).padStart(2,'0')}`] = { title:'FOMC' };
  return ev;
}

/* ---------- Market sessions (basic timezone heuristics) ---------- */
function updateMarketSessions(){
  // determine UTC hour and set active boxes based on rough session times (not precise)
  const h = new Date().getUTCHours();
  // rough times (UTC): Sydney 22-8, Tokyo 00-9, London 07-16, NY 13-22
  const sydneyActive = (h>=22 || h<8);
  const tokyoActive = (h>=0 && h<9);
  const londonActive = (h>=7 && h<16);
  const nyActive = (h>=13 && h<22);
  setSessionBox('sess-sydney', sydneyActive);
  setSessionBox('sess-tokyo', tokyoActive);
  setSessionBox('sess-london', londonActive);
  setSessionBox('sess-ny', nyActive);
}
function setSessionBox(id, active){
  const el = $(id);
  if(!el) return;
  if(active) el.classList.add('active'); else el.classList.remove('active');
}

/* ---------- Search autosuggest ---------- */
const SUGGEST = ['XAUUSD','BTCUSDT','BTCUSD','ETHUSDT','EURUSD','GBPUSD','USDJPY','USDCAD','AUDUSD','NZDUSD'];
searchBar.addEventListener('input', (e)=>{
  const q = (e.target.value||'').trim().toUpperCase();
  if(!q){ autosuggest.classList.add('hidden'); return; }
  const matches = SUGGEST.filter(s=> s.startsWith(q) || s.includes(q)).slice(0,6);
  if(matches.length===0){ autosuggest.classList.add('hidden'); return; }
  autosuggest.innerHTML = matches.map(m=> `<div class="suggest-row" data-val="${m}" style="padding:6px;cursor:pointer">${m}</div>`).join('');
  autosuggest.classList.remove('hidden');
  document.querySelectorAll('.suggest-row').forEach(r=> r.onclick = ()=> { searchBar.value = r.dataset.val; autosuggest.classList.add('hidden'); });
});
document.addEventListener('click', (e)=> { if(!e.target.closest('#autosuggest') && e.target !== searchBar) autosuggest.classList.add('hidden'); });

searchBtn.addEventListener('click', ()=> {
  const q = (searchBar.value||'').trim();
  if(!q) return alert('Type symbol');
  window.open(tradingViewUrlFor(q), '_blank');
});

/* ---------- Profile save ---------- */
saveProfileBtn.addEventListener('click', ()=>{
  if(!state.currentUser) return alert('Login first');
  const lev = Number(profileLeverage.value) || 100;
  state.currentUser.leverage = lev;
  state.users[state.currentUser.email] = state.currentUser;
  saveUsers(state.users);
  alert('Saved');
});

/* ---------- Export / Import ---------- */
exportBtn.addEventListener('click', ()=>{
  if(!state.currentUser) return alert('Login first');
  const header = ['id','symbol','type','entry','exit','sl','tp','size','leverage','status','pips','pl','reason','created'];
  const rows = [header.join(',')];
  state.trades.forEach(t=>{
    const line = header.map(h => JSON.stringify(t[h] ?? '')).join(',');
    rows.push(line);
  });
  const blob = new Blob([rows.join('\n')], {type:'text/csv'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href=url; a.download = `trades_${state.currentUser.uid}.csv`; a.click(); URL.revokeObjectURL(url);
});
importBtn.addEventListener('click', ()=>{
  const f = document.createElement('input'); f.type='file'; f.accept='.csv';
  f.onchange = (e)=> {
    const file = e.target.files[0]; if(!file) return;
    const r = new FileReader(); r.onload = (ev)=> {
      const text = ev.target.result; const lines = text.split(/\r?\n/).filter(Boolean);
      const header = lines.shift().split(',');
      for(const ln of lines){
        const cols = ln.split(',').map(c=> JSON.parse(c || '""'));
        const t = {}; header.forEach((h,i)=> t[h]= cols[i]);
        t.id = 'imp_' + Math.random().toString(36).slice(2,8);
        computePipsAndPL(t);
        state.trades.unshift(t);
      }
      persistTrades(); renderTrades(); alert('Imported');
    }; r.readAsText(file);
  };
  f.click();
});

/* ---------- Logout & session ---------- */
$('logoutBtn').addEventListener('click', doLogout);
function doLogout(){ localStorage.removeItem('ts_current'); state.currentEmail=null; state.currentUser=null; state.trades=[]; hideElement('mainApp'); showElement('authArea'); hideModal('signupModal'); hideModal('planModal'); hideModal('tradeModal'); hideModal('calendarModal'); }

/* ---------- Theme toggle ---------- */
themeToggle.addEventListener('click', ()=>{
  if(document.body.classList.contains('theme-dark')){ document.body.classList.remove('theme-dark'); saveTheme('light'); }
  else { document.body.classList.add('theme-dark'); saveTheme('dark'); }
});

/* ---------- Clock ---------- */
function startClock(){ setInterval(()=> { const d=new Date(); timeNow.textContent = d.toLocaleString(); updateMarketSessions(); }, 1000); }

/* ---------- Render calendar on load ---------- */
function renderCalendar(){ renderCalendarFull(); renderMiniCalendar(); }

/* ---------- Open / close modal helpers (global) ---------- */
function showModal(id){ $(id).classList.remove('hidden'); }
function hideModal(id){ $(id).classList.add('hidden'); }

/* ---------- Open edit helper ---------- */
function openEdit(id){
  const t = state.trades.find(x=> x.id === id); if(!t) return;
  state.editingId = id;
  tSymbol.value = t.symbol; tType.value = t.type; tEntry.value = t.entry; tExit.value = t.exit || ''; tSL.value = t.sl || ''; tTP.value = t.tp || ''; tSize.value = t.size || ''; tLeverage.value = t.leverage || ''; tReason.value = t.reason || '';
  document.querySelectorAll('[name="closeType"]').forEach(r=> r.checked = (r.value === (t.closeType||'manual')));
  showModal('tradeModal');
}

/* ---------- Load current session on page load ---------- */
window.addEventListener('load', ()=>{
  state.users = loadUsers();
  const cur = loadCurrent();
  if(cur && state.users[cur]){ state.currentEmail = cur; state.currentUser = state.users[cur]; state.trades = loadTradesFor(state.currentUser.uid) || []; hideElement('authArea'); showElement('mainApp'); uidBadge.textContent = state.currentUser.uid; renderTrades(); renderMiniCalendar(); renderCalendar(); startClock(); updateMarketSessions(); }
  else { showElement('authArea'); }
});

/* ---------- Utility: open edit wrapper ---------- */
function openEdit(id){
  const t = state.trades.find(x=> x.id === id); if(!t) return;
  state.editingId = id; tSymbol.value = t.symbol; tType.value = t.type; tEntry.value = t.entry; tExit.value = t.exit || ''; tSL.value = t.sl || ''; tTP.value = t.tp || ''; tSize.value = t.size || ''; tLeverage.value = t.leverage || ''; tReason.value = t.reason || '';
  document.querySelectorAll('[name="closeType"]').forEach(r=> r.checked = (r.value === (t.closeType||'manual')));
  showModal('tradeModal');
}

/* ---------- Hook up login helpers (duplicate safe) ---------- */
document.addEventListener('click', (e)=>{
  if(e.target && e.target.id === 'loginBtn') loginBtn.click();
});

/* ---------- END of file ---------- */
