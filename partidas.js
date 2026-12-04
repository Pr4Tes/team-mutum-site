'use strict';
const matchControls = ['match-period','match-mode','match-player'];
let matchRows = [];
let matchRefreshing = false;
const days = 86400000;
function matchWindow(kind) {
  const today = new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Cuiaba',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const [y,m] = today.split('-').map(Number);
  const iso = d => d.toISOString().slice(0,10);
  if (kind === 'week') {
    const d = new Date(`${today}T00:00:00Z`);
    return [iso(new Date(+d-((d.getUTCDay()+6)%7)*days)),today];
  }
  if (kind === 'month') return [iso(new Date(Date.UTC(y,m-1,1))),today];
  if (kind === 'previous') return [iso(new Date(Date.UTC(y,m-2,1))),iso(new Date(Date.UTC(y,m-1,0)))];
  return null;
}
function matchesTable(id, headings, rows) {
  const container = $(id);
  container.replaceChildren();
  if (!rows.length) return;
  const table = node('table'), head = node('thead'), body = node('tbody');
  const header = node('tr');
  for (const label of headings) { const th = node('th',label); th.scope='col'; header.append(th); }
  head.append(header);
  for (const values of rows) { const row=node('tr'); for(const v of values) row.append(node('td',v ?? '—')); body.append(row); }
  table.append(head,body);container.append(table);
}
function renderMatches() {
  const range=matchWindow($('match-period').value), mode=$('match-mode').value, sid=$('match-player').value;
  const formatDate=v=>v?v.split('-').reverse().join('/'):'—';
  const names=new Map(list.map(p=>[p.steam_id,p.nome_oficial]));
  const filtered=matchRows.filter(r=>(!range||r.data>=range[0]&&r.data<=range[1])&&(!mode||r.modalidade===mode)&&(!sid||r.steam_id===sid));
  const totals=new Map();
  const fields=['kills','deaths','assists','first_kills'];
  for(const r of filtered){
    if(!totals.has(r.steam_id)) totals.set(r.steam_id,{count:0,stats:fields.map(()=>[0,0]),damage:0,rounds:0,ties:0});
    const t=totals.get(r.steam_id); t.count++;
    if (r.resultado==='T') t.ties++;
    fields.forEach((k,i)=>{if(Number.isFinite(r[k])) {t.stats[i][0]+=r[k];t.stats[i][1]++;}});
    if(Number.isFinite(r.adr_fonte)&&r.rounds>0){t.damage+=r.adr_fonte*r.rounds;t.rounds+=r.rounds;}
  }
  const scoreboard=[...totals].sort((a,b)=>(b[1].stats[0][0]-a[1].stats[0][0])||names.get(a[0]).localeCompare(names.get(b[0]),'pt-BR'));
  const label=range?`${formatDate(range[0])} a ${formatDate(range[1])}`:'Todo o histórico disponível';
  $('match-summary').textContent=filtered.length?`${label} · ${filtered.length} registros de jogador · Fontes: ${[...new Set(filtered.map(r=>r.fonte))].sort().join(', ')}.`:`${label} · Nenhum registro disponível para este filtro.`;
  matchesTable('match-ranking',['Jogador','Registros','Abates','Mortes','Assistências','Primeiros abates','Empates','ADR'],scoreboard.map(([id,t])=>[names.get(id),t.count,...t.stats.map(([n,known])=>known?n:null),t.ties,t.rounds?num(t.damage/t.rounds):null]));
  matchesTable('match-rows',['Data','Jogador','Mapa','Modo','Placar','A/M/A','Primeiros abates','ADR'],[...filtered].sort((a,b)=>b.data.localeCompare(a.data)).map(r=>[formatDate(r.data),names.get(r.steam_id),r.mapa,r.modalidade,r.placar,fields.slice(0,3).map(k=>r[k]??'—').join(' / '),r.first_kills,r.adr_fonte==null?null:num(r.adr_fonte)]));
}
async function refreshMatches() {
  if (matchRefreshing || location.protocol==='file:') return;
  matchRefreshing=true;
  try {
    const response=await fetch('./partidas.json',{cache:'no-store'});
    if(!response.ok) throw Error(String(response.status));
    const rows=await response.json();
    if(!Array.isArray(rows)) throw Error('Formato inválido');
    const valveResponse=await fetch('./partidas-valve.json',{cache:'no-store'});
    const valveRows=valveResponse.ok?await valveResponse.json():[];
    const overlaps = (existing, verified) =>
      existing.steam_id===verified.steam_id && existing.modalidade===verified.modalidade &&
      existing.mapa===verified.mapa && existing.placar===verified.placar &&
      existing.kills===verified.kills && existing.deaths===verified.deaths &&
      Math.abs(Date.parse(existing.data)-Date.parse(verified.data))<=days;
    matchRows=[...rows.filter(row=>!valveRows.some(verified=>overlaps(row,verified))), ...valveRows];
    const options=new Set([...$('match-mode').options].map(e=>e.value));
    for(const mode of [...new Set(matchRows.map(r=>r.modalidade))].sort()) if(!options.has(mode)) option($('match-mode'),mode,mode);
    renderMatches();
  } catch {
    if(!matchRows.length) $('match-summary').textContent='Histórico de partidas temporariamente indisponível.';
  } finally {matchRefreshing=false;}
}
for (const player of list) option($('match-player'),player.steam_id,player.nome_oficial);
for (const id of matchControls) $(id).addEventListener('change',renderMatches);
refreshMatches();
setInterval(refreshMatches,120000);
