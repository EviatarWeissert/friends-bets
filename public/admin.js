async function api(url, opts){const r=await fetch(url,opts);const j=await r.json().catch(()=>({}));if(!r.ok) throw new Error(j.error||'שגיאה');return j}
let optionCount=0;
function addOption(name='',odds=''){
  optionCount++;
  const row=document.createElement('div');
  row.className='option-row';
  row.innerHTML=`<input class="opt-name" placeholder="אפשרות ${optionCount}" value="${name}"><input class="opt-odds" type="number" step="0.01" min="0.01" placeholder="יחס" value="${odds}"><button type="button" class="secondary" onclick="this.parentElement.remove()">מחק</button>`;
  optionsBox.appendChild(row);
}
function optionName(b,optId){const o=(b.options||[]).find(x=>String(x.id)===String(optId));return o?o.name:optId}
async function load(){const bs=await api('/api/bets');bets.innerHTML=bs.map(b=>{const opts=(b.options||[]).map(o=>`${o.name} (${o.odds})`).join(' / ');const buttons=(b.options||[]).map(o=>`<button onclick="settle(${b.id},'${o.id}')">${o.name} ניצח</button>`).join('');return `<section class="card"><h3>${b.title}</h3><p>${opts}</p><p>סטטוס: ${b.status}</p>${b.status==='open'?buttons:`<b>ניצח: ${optionName(b,b.winning_option)}</b>`}</section>`}).join('')||'<p>אין אירועים</p>';const us=await api('/api/admin/users');users.innerHTML='<table><tr><th>שם</th><th>נקודות</th><th>מנהל</th></tr>'+us.map(u=>`<tr><td>${u.username}</td><td>${u.points}</td><td>${u.is_admin?'כן':'לא'}</td></tr>`).join('')+'</table>'}
async function createBet(){try{const options=[...document.querySelectorAll('.option-row')].map(row=>({name:row.querySelector('.opt-name').value,odds:row.querySelector('.opt-odds').value}));await api('/api/admin/bets',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({title:title.value,options})});msg.textContent='נוסף';title.value='';optionsBox.innerHTML='';optionCount=0;addOption();addOption();load()}catch(e){msg.textContent=e.message}}
async function settle(id,opt){if(!confirm('לסגור את האירוע ולעדכן נקודות?'))return;try{await api('/api/admin/settle',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({betId:id,winningOption:opt})});load()}catch(e){alert(e.message)}}
async function logout(){await api('/api/logout',{method:'POST'});location.href='/login.html'}
addOption();addOption();
load();
