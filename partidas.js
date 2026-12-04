'use strict';
const matchControls = ['match-period','match-mode','match-player','demo-stat'];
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
const demoMetrics = {
  he_damage: ['Dano de HE', 'Dano à vida dos adversários causado por granadas HE.'],
  hs_pct: ['Porcentagem de HS', 'Abates com headshot divididos pelos abates contra adversários nas demos.'],
  grenade_damage: ['Dano de granadas', 'Dano à vida dos inimigos, incluindo HE e fogo de Molotov ou incendiária.'],
  enemy_flashes: ['Inimigos cegados', 'Ocorrências de cegamento em adversários. Uma flash pode cegar vários.'],
  friendly_flashes_given: ['Aliados cegados', 'Vezes que suas flashes cegaram colegas. Uma flash pode contar para vários colegas.'],
  friendly_flashes_received: ['Cegamentos recebidos de aliados', 'Vezes que você foi cegado por flashes de colegas. Exclui suas próprias flashes.'],
  flash_assists: ['Assistências de flash', 'Assistências de cegamento registradas pela Valve.'],
  first_kills: ['Primeiros abates', 'Primeiro abate contra um adversário em cada rodada.'],
  multi_kill_rounds: ['Rodadas com 2+ abates', 'Rodadas com dois ou mais abates contra adversários.'],
  impact: ['Impacto por 24 rodadas', 'Soma de primeiros abates, rodadas com 2+ abates e assistências de flash, normalizada para 24 rodadas.'],
};
const weaponNames = {nova:'Nova',xm1014:'XM1014',mag7:'MAG-7',sawedoff:'Sawed-Off',
  ak47:'AK-47',m4a1:'M4A4',m4a1_silencer:'M4A1-S',usp_silencer:'USP-S',awp:'AWP',
  deagle:'Desert Eagle',hkp2000:'P2000',glock:'Glock-18',knife:'Faca',hegrenade:'Granada HE',
  inferno:'Fogo de granada',galilar:'Galil AR',sg556:'SG 553',mp5sd:'MP5-SD'};
const shotguns = ['nova','xm1014','mag7','sawedoff'];
function renderDemoRankings(rows,names) {
  const control=$('demo-stat');
  const selected=control.value;
  control.replaceChildren();
  for (const [key,[label]] of Object.entries(demoMetrics)) option(control,key,label);
  option(control,'shotguns','Abates com escopetas (doze)');
  const demos=rows.filter(row=>row.weapon_kills);
  const weapons=[...new Set([...shotguns,...demos.flatMap(row=>Object.keys(row.weapon_kills))])].sort();
  for (const weapon of weapons) option(control,'weapon:'+weapon,'Abates · '+(weaponNames[weapon]??weapon.toUpperCase()));
  if ([...control.options].some(o=>o.value===selected)) control.value=selected;
  const key=control.value;
  const totals=new Map();
  for (const row of demos) {
    const total=totals.get(row.steam_id)??{value:0,rounds:0,count:0,kills:0};
    const value=key==='impact'?row.first_kills+row.multi_kill_rounds+row.flash_assists:
      key==='hs_pct'?(row.headshot_kills??0):
      key==='shotguns'?shotguns.reduce((sum,w)=>sum+(row.weapon_kills[w]??0),0):
      key.startsWith('weapon:')?(row.weapon_kills[key.slice(7)]??0):row[key];
    total.value+=value;
    total.kills+=row.demo_kills??0;
    total.rounds+=row.rounds;
    total.count++;
    totals.set(row.steam_id,total);
  }
  const covered=new Set(demos.map(r=>r.match_id)).size;
  const explain=demoMetrics[key]?.[1]??'Abates contra adversários registrados na demo.';
  $('demo-summary').textContent=covered?explain+' Cobertura: '+covered+' partida(s) com demo neste recorte.':'Nenhuma demo analisada neste recorte.';
  const ranking=[...totals].map(([id,t])=>[names.get(id),t.count,t.rounds,
    key==='impact'?24*t.value/t.rounds:key==='hs_pct'?(t.kills?100*t.value/t.kills:null):t.value]);
  ranking.sort((a,b)=>(b[3]??-1)-(a[3]??-1)||a[0].localeCompare(b[0],'pt-BR'));
  matchesTable('demo-ranking',['Jogador','Partidas','Rodadas','Valor'],ranking.map(([name,count,rounds,value])=>
    [name,count,rounds,key==='impact'?num(value):key==='hs_pct'&&value!==null?num(value)+'%':value]));
}
function renderDemoDetails(rows,names,formatDate,player) {
  const selected=new Set(rows.map(row=>row.match_id).filter(Boolean));
  const matches=matchRows.filter(row=>selected.has(row.match_id)&&row.demo_match);
  const teamRows=matches.filter(row=>row.demo_match.team_flashes);
  const totals=teamRows.reduce((total,row)=>{
    total.allies+=row.demo_match.team_flashes.allies;
    total.opponents+=row.demo_match.team_flashes.opponents;
    return total;
  },{allies:0,opponents:0});
  $('demo-team-summary').textContent=teamRows.length
    ? 'Equipe de '+names.get(teamRows[0].steam_id)+': '+totals.allies+' cegamentos. Adversários: '+totals.opponents+'. Inclui todos os jogadores das duas equipes.'
    : 'Nenhuma demo com dados por equipe neste recorte.';
  const matchLabel=row=>[formatDate(row.data),row.mapa,row.placar];
  matchesTable('demo-teams',['Data','Mapa','Placar','Equipe de referência','Cegamentos da equipe','Cegamentos dos adversários'],
    teamRows.map(row=>[...matchLabel(row),names.get(row.steam_id),row.demo_match.team_flashes.allies,row.demo_match.team_flashes.opponents]));
  matchesTable('demo-openings',['Data','Mapa','Placar','Rodada','Primeiro abate','Vítima','Arma'],
    matches.flatMap(row=>row.demo_match.openings.filter(event=>!player||event.attacker===player)
      .map(event=>[...matchLabel(row),event.round,names.get(event.attacker)??'Fora do elenco',
        names.get(event.victim)??'Fora do elenco',weaponNames[event.weapon]??event.weapon.toUpperCase()])));
}
function renderMatches() {
  const range=matchWindow($('match-period').value), mode=$('match-mode').value, sid=$('match-player').value;
  const formatDate=v=>v?v.split('-').reverse().join('/'):'—';
  const names=new Map(list.map(p=>[p.steam_id,p.nome_oficial]));
  const filtered=matchRows.filter(r=>(!range||r.data>=range[0]&&r.data<=range[1])&&(!mode||r.modalidade===mode)&&(!sid||r.steam_id===sid));
  renderDemoRankings(filtered,names);
  renderDemoDetails(filtered,names,formatDate,sid);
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
