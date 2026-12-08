'use strict';
const matchControls = ['match-period','match-mode','match-player','demo-stat'];
let matchRows = [];
let matchLoaded = false;
const matchFeeds = {CSRep: {rows:null,state:'loading'}, Valve: {rows:null,state:'loading'}};
const matchCoveragePartial = () => Object.values(matchFeeds).some(feed => feed.state !== 'ready');
const matchIdentity = row => row.match_id ?? (row.external_match_id ? row.fonte + ':' + row.external_match_id : null);
let matchRefreshing = false;
const days = 86400000;
function matchWindow(kind) {
  const today = new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Cuiaba',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const [y,m] = today.split('-').map(Number);
  const iso = d => d.toISOString().slice(0,10);
  if (['7days','30days','90days'].includes(kind)) {
    return [iso(new Date(Date.parse(today)-(parseInt(kind,10)-1)*days)),today];
  }
  if (kind === 'week') {
    const d = new Date(`${today}T00:00:00Z`);
    return [iso(new Date(+d-((d.getUTCDay()+6)%7)*days)),today];
  }
  if (kind === 'month') return [iso(new Date(Date.UTC(y,m-1,1))),today];
  if (kind === 'previous') return [iso(new Date(Date.UTC(y,m-2,1))),iso(new Date(Date.UTC(y,m-1,0)))];
  return null;
}
const matchDateLabel = date => date.split('-').reverse().join('/');
const matchResultLabel = {W:'Vitória', T:'Empate', L:'Derrota'};
const newestMatchFirst = (a,b) => b.data.localeCompare(a.data) ||
  (b.inicio_utc ?? '').localeCompare(a.inicio_utc ?? '');

function latestPremierRating(player, rows = matchRows) {
  const candidates = rows.filter(row => row.steam_id === player.steam_id && row.modalidade === 'Premier' &&
    row.data && Number.isFinite(row.rating_partida)).map(row => ({
      value: row.rating_partida, date: row.data, time: row.inicio_utc ?? '',
      source: row.rating_fonte ?? row.fonte, kind: row.rating_fonte === 'Demo Valve' ? 'demo' : 'match',
    }));
  const reported = player.premier_rating_informado;
  if (reported?.data && Number.isFinite(reported.valor)) {
    candidates.push({value:reported.valor,date:reported.data,time:'',source:reported.fonte,kind:'reported'});
  }
  const priorities = {demo:2,reported:1,match:0};
  candidates.sort((a,b) => b.date.localeCompare(a.date) || priorities[b.kind]-priorities[a.kind] ||
    b.time.localeCompare(a.time) || (a.source ?? '').localeCompare(b.source ?? '') || b.value-a.value);
  if (candidates.length) return candidates[0];
  const historical = player.estatisticas_verificadas.premier_rating_ultimo_registro;
  return Number.isFinite(historical) ? {value:historical,kind:'historical'} : null;
}

function premierRatingNote(rating) {
  if (!rating) return 'Sem rating registrado';
  if (!rating.date) return 'Base histórica · data sem registro';
  return [rating.kind === 'reported' ? 'Informado' : null, rating.source, matchDateLabel(rating.date)]
    .filter(Boolean).join(' · ');
}

function summarizeMatchSample(rows) {
  const kdRows = rows.filter(row => Number.isFinite(row.kills) && Number.isFinite(row.deaths));
  const kills = kdRows.reduce((total,row) => total + row.kills,0);
  const deaths = kdRows.reduce((total,row) => total + row.deaths,0);
  const adrRows = rows.filter(row => Number.isFinite(row.adr_fonte) && row.rounds > 0);
  const rounds = adrRows.reduce((total,row) => total + row.rounds,0);
  const results = rows.filter(row => Object.hasOwn(matchResultLabel,row.resultado));
  const wins = results.filter(row => row.resultado === 'W').length;
  return {
    kd: deaths ? kills / deaths : null,
    adr: rounds ? adrRows.reduce((total,row) => total + row.adr_fonte * row.rounds,0) / rounds : null,
    winrate: results.length ? 100 * wins / results.length : null,
    kills, deaths, rounds, wins, kdCount: kdRows.length, adrCount: adrRows.length, resultCount: results.length,
  };
}

function renderComparisonTables(players) {
  const period = $('comparison-period');
  const range = matchWindow(period.value);
  const mode = $('comparison-mode').value;
  const sampleLabel = range ? range.map(matchDateLabel).join(' a ') : 'Todo o histórico';
  $('comparison-scope').textContent = matchLoaded
    ? mode + ' · ' + sampleLabel + ' · Amostra por métrica abaixo de cada valor.' + (matchCoveragePartial() ? ' Cobertura parcial.' : '')
    : 'Histórico indisponível para comparação.';
  const headings = ['Métrica', ...players.map(player => player.nome_oficial)];
  const ratings = players.map(player => latestPremierRating(player));
  matchesTable('comparison-profile', headings, [
    ['Último Rating Premier conhecido', ...ratings.map(rating => num(rating?.value))],
    ['Fonte e data do Rating', ...ratings.map(premierRatingNote)],
    ...['hours','ovr',...axes].map(key => [metrics[key], ...players.map(player => num(value(player,key)))]),
  ]);
  if (!matchLoaded) return;
  const samples = players.map(player => {
    const rows = matchRows.filter(row => row.steam_id === player.steam_id && row.modalidade === mode &&
      (!range || (row.data >= range[0] && row.data <= range[1])));
    return {...summarizeMatchSample(rows), length: rows.length};
  });
  matchesTable('comparison', headings, [
    ['Partidas no recorte', ...samples.map(sample => f.format(sample.length))],
    ['ADR', ...samples.map(sample => num(sample.adr))],
    ['Partidas com ADR', ...samples.map(sample => f.format(sample.adrCount))],
    ['K/D', ...samples.map(sample => num(sample.kd))],
    ['Partidas com K/D', ...samples.map(sample => f.format(sample.kdCount))],
    ['Taxa de vitória', ...samples.map(sample => sample.winrate === null ? '—' : num(sample.winrate) + '%')],
    ['Partidas com resultado', ...samples.map(sample => f.format(sample.resultCount))],
  ]);
}

function matchesTable(id, headings, rows) {
  const container = $(id);
  container.replaceChildren();
  if (!rows.length) {
    container.removeAttribute('tabindex');
    return;
  }
  container.tabIndex=0;
  container.setAttribute('role','region');
  container.setAttribute('aria-label','Tabela · '+headings.slice(0,3).join(', '));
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
const generalMetrics = {
  kills:'Abates', deaths:'Mortes', assists:'Assistências', first_kills:'Primeiros abates',
  wins:'Vitórias', ties:'Empates', losses:'Derrotas', kd:'K/D', adr:'ADR',
  win_rate:'Taxa de vitória', best_kills:'Recorde de abates em uma partida',
};
const featuredWeapons=['ak47','awp','deagle','m4a1_silencer','m4a1'];
const groups = {
  Desempenho:Object.keys(generalMetrics),
  Utilidade:['he_damage','grenade_damage','enemy_flashes','flash_assists','friendly_flashes_given','friendly_flashes_received'],
  Armas:['shotguns',...featuredWeapons.map(w=>'weapon:'+w)],
  Impacto:['impact','impact_match','best_impact','multi_kill_rounds','hs_pct','headshot_kills','demo_openings','opening_deaths'],
};
const additionalMetrics = {
  impact_match:['Impacto médio por partida','Soma de primeiros abates, rodadas com 2+ abates e assistências de flash, dividida pelo número de demos.'],
  best_impact:['Maior impacto em uma partida','Melhor pontuação de impacto bruta em uma demo individual.'],
  headshot_kills:['Abates com headshot','Total registrado nas demos.'],
  demo_openings:['Primeiros abates nas demos','Primeiro abate contra um adversário em cada rodada, confirmado pela demo.'],
  opening_deaths:['Primeiras mortes nas demos','Vezes que o jogador do elenco foi a vítima do primeiro abate da rodada.'],
};
const demoDefinitions={...demoMetrics,...additionalMetrics};
const defaultLeaders=['first_kills','he_damage','friendly_flashes_given','hs_pct'];
let activeGroup='Desempenho';
let activeMetric='first_kills';

function metricLabel(key) {
  if (generalMetrics[key]) return generalMetrics[key];
  if (demoDefinitions[key]) return demoDefinitions[key][0];
  if (key==='shotguns') return 'Abates de doze';
  const weapon=key.slice(7);
  return 'Abates · '+(weaponNames[weapon]??weapon.toUpperCase());
}
function impactPoints(row) {
  return row.first_kills+row.multi_kill_rounds+row.flash_assists;
}
function rankingFor(rows,names,key) {
  const general=Object.hasOwn(generalMetrics,key);
  const totals=new Map();
  for (const row of rows) {
    if (!general&&!row.weapon_kills) continue;
    let value=row[key], denominator=0, max=false;
    switch (key) {
      case 'wins': case 'ties': case 'losses': case 'win_rate':
        if (!['W','T','L'].includes(row.resultado)) continue;
        value=Number(row.resultado===({ties:'T',losses:'L'}[key]??'W'));
        denominator=1; break;
      case 'best_kills': value=row.kills; max=true; break;
      case 'kd':
        if (!Number.isFinite(row.kills)||!Number.isFinite(row.deaths)) continue;
        value=row.kills; denominator=row.deaths; break;
      case 'adr': value=row.adr_fonte*row.rounds; denominator=row.rounds; if (!Number.isFinite(row.adr_fonte)) continue; break;
      case 'hs_pct': value=row.headshot_kills; denominator=row.demo_kills; break;
      case 'impact': value=24*impactPoints(row); denominator=row.rounds; break;
      case 'impact_match': value=impactPoints(row); denominator=1; break;
      case 'best_impact': value=impactPoints(row); max=true; break;
      case 'demo_openings': value=row.first_kills; break;
      case 'shotguns': value=shotguns.reduce((sum,w)=>sum+(row.weapon_kills[w]??0),0); break;
      default: if (key.startsWith('weapon:')) value=row.weapon_kills[key.slice(7)]??0;
    }
    if (!Number.isFinite(value)) continue;
    const total=totals.get(row.steam_id)??{value:0,denominator:0,count:0,rounds:0};
    total.value=max?Math.max(total.value,value):total.value+value;
    total.denominator+=denominator;
    total.count++;
    total.rounds+=row.rounds??0;
    totals.set(row.steam_id,total);
  }
  const ratio=['kd','adr','hs_pct','impact','impact_match','win_rate'].includes(key);
  const percent=['hs_pct','win_rate'].includes(key);
  return [...totals].map(([id,total])=>{
    const value=ratio?(total.denominator?total.value/total.denominator*(percent?100:1):null):total.value;
    return {...total,name:names.get(id)??id,score:value,label:value===null?'—':num(value)+(percent?'%':'')};
  }).sort((a,b)=>(b.score??-Infinity)-(a.score??-Infinity)||a.name.localeCompare(b.name,'pt-BR'));
}
function renderDemoRankings(rows,names) {
  const control=$('demo-stat'), tabs=$('metric-groups'), board=$('ranking-board');
  const demoRows=rows.filter(row=>row.weapon_kills);
  const weapons=[...new Set(demoRows.flatMap(row=>Object.keys(row.weapon_kills)))].sort()
    .filter(w=>!featuredWeapons.includes(w)).map(w=>'weapon:'+w);
  const allGroups={...groups,Armas:[...groups.Armas,...weapons]};
  if (!allGroups[activeGroup].includes(activeMetric)) activeMetric=allGroups[activeGroup][0];
  tabs.replaceChildren();
  for (const group of Object.keys(allGroups)) {
    const button=node('button',group);
    button.type='button';
    button.setAttribute('aria-pressed',String(group===activeGroup));
    button.onclick=()=>{
      activeGroup=group;
      activeMetric=allGroups[group][0];
      renderMatches();
      [...tabs.children].find(item=>item.textContent===group)?.focus();
    };
    tabs.append(button);
  }
  control.replaceChildren();
  for (const key of allGroups[activeGroup]) option(control,key,metricLabel(key));
  control.value=activeMetric;

  board.replaceChildren();
  const cards=activeGroup==='Desempenho'?defaultLeaders:groups[activeGroup];
  for (const key of cards) {
    const leaders=rankingFor(rows,names,key);
    const top=leaders[0];
    const tied=top?.score>0?leaders.filter(player=>player.score===top.score).map(player=>player.name):[];
    const button=node('button');
    button.type='button';
    button.className='leader-card';
    button.setAttribute('aria-pressed',String(key===activeMetric));
    button.append(node('span',metricLabel(key)),node('strong',top?.label??'—'),
      node('small',tied.join(', ')||(top?.score===0?'Nenhum registro da métrica':'Sem dados no recorte')));
    button.onclick=()=>{
      activeGroup=Object.keys(allGroups).find(group=>allGroups[group].includes(key));
      activeMetric=key;
      renderMatches();
      control.focus();
    };
    board.append(button);
  }
  const covered=new Set(demoRows.map(r=>r.match_id)).size;
  const key=activeMetric;
  const ranking=rankingFor(rows,names,key);
  $('demo-summary').textContent=Object.hasOwn(generalMetrics,key)
    ? 'Histórico disponível no recorte, com registros do CSRep e das demos Valve.'
    : covered?((demoDefinitions[key]?.[1]??'Abates contra adversários registrados na demo.')+' Cobertura: '+covered+' partida(s) com demo.')
      :'Nenhuma demo analisada neste recorte.';
  matchesTable('demo-ranking',['Jogador','Partidas','Rodadas',metricLabel(key)],ranking.map(r=>[r.name,r.count,r.rounds,r.label]));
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
  const openings=matches.flatMap(row=>row.demo_match.openings
    .filter(event=>(names.has(event.attacker)||names.has(event.victim))&&
      (!player||event.attacker===player||event.victim===player))
    .map(event=>[formatDate(row.data),row.mapa,event.round,
      names.has(event.attacker)&&names.has(event.victim)?'Abate e morte do elenco':
        names.has(event.attacker)?'Primeiro abate':'Primeira morte',
      names.get(event.attacker)??'Adversário',names.get(event.victim)??'Adversário',
      weaponNames[event.weapon]??event.weapon.toUpperCase()]));
  $('demo-openings-summary').textContent=openings.length
    ? openings.length+' aberturas com participação do elenco.'
    : 'Nenhuma abertura do elenco disponível para este recorte.';
  matchesTable('demo-openings',['Data','Mapa','Rodada','Evento','Autor','Vítima','Arma'],openings);
}
const homeChartColors=['#aeea78','#7ab9ff','#f68b9c','#f7c565','#c899ff','#6ddbc7',
  '#fb9c61','#91a1fd','#d3d98c','#e894d1','#79cfeb','#f0aaa0','#9ebf8b'];
function drawHomeDonut(id, entries, unit, empty) {
  const root=$(id);
  root.replaceChildren();
  if (!entries.length) {
    root.append(node('p',empty,'muted'));
    return;
  }
  const total=entries.reduce((sum,entry)=>sum+entry.value,0);
  const chart=node('div',undefined,'home-donut');
  const ring=node('div',undefined,'home-donut-ring');
  ring.setAttribute('aria-hidden','true');
  let offset=0;
  if(total) ring.style.background='conic-gradient('+entries.filter(entry=>entry.value>0).map(entry=>{
    const start=offset;
    offset+=100*entry.value/total;
    return entry.color+' '+start+'% '+offset+'%';
  }).join(', ')+')';
  const center=node('div',undefined,'home-donut-center');
  const chartValue=node('strong',num(total));
  const chartLabel=node('span',unit);
  center.append(chartValue,chartLabel);
  chart.append(ring,center);
  const legend=node('ol',undefined,'home-donut-legend');
  const buttons=[];
  entries.forEach(entry=>{
    const item=node('li');
    const button=node('button',undefined,'home-donut-item');
    button.type='button';
    button.setAttribute('aria-pressed','false');
    const dot=node('span',undefined,'home-donut-dot');
    dot.style.backgroundColor=entry.color;
    dot.setAttribute('aria-hidden','true');
    button.append(dot,node('span',entry.label),node('strong',num(entry.value)));
    button.addEventListener('click',()=>{
      const active=button.getAttribute('aria-pressed')!=='true';
      buttons.forEach(b=>b.setAttribute('aria-pressed','false'));
      button.setAttribute('aria-pressed',String(active));
      chartValue.textContent=num(active?entry.value:total);
      chartLabel.textContent=active?entry.label:unit;
    });
    buttons.push(button);
    item.append(button);
    legend.append(item);
  });
  root.append(chart,legend);
}
function drawHomeKillBars(entries) {
  const root=$('home-player-kills');
  root.replaceChildren();
  if (!entries.length) {
    root.append(node('p','Nenhum abate registrado neste recorte.','muted'));
    return;
  }
  const total=entries.reduce((sum,entry)=>sum+entry.value,0);
  root.append(node('p',num(total)+' abates no total','home-bar-total'));
  const ranking=node('ol',undefined,'home-kill-bars');
  const max=entries[0].value||1;
  for (const entry of entries) {
    const item=node('li');
    const track=node('span',undefined,'home-kill-track');
    const bar=node('span',undefined,'home-kill-fill');
    bar.style.width=100*entry.value/max+'%';
    track.setAttribute('aria-hidden','true');
    track.append(bar);
    item.append(node('span',entry.label),track,node('strong',num(entry.value)));
    ranking.append(item);
  }
  root.append(ranking);
}
function renderHomeStats() {
  const [start,end]=matchWindow('90days');
  const date=matchDateLabel;
  $('home-ranking-period').textContent='Premier · '+date(start)+' a '+date(end)+' · Todo o elenco';
  const names=new Map(list.map(player=>[player.steam_id,player.nome_oficial]));
  const rows=matchRows.filter(row=>names.has(row.steam_id)&&row.data>=start&&row.data<=end);
  const leaders=rankingFor(rows.filter(row=>row.modalidade==='Premier'),names,'kills');
  const leader = leaders[0];
  const tied = leader ? leaders.filter(row => row.score === leader.score).length : 0;
  $('home-ranking-leader').textContent = leader ? tied > 1 ? 'Liderança empatada' : leader.name : 'Sem dados no recorte';
  $('home-ranking-leader-detail').textContent = leader ? leader.label + ' abates' : '';
  const last = [...matchRows].sort(newestMatchFirst)[0];
  $('home-last-match').textContent = last?.mapa ?? 'Sem partida registrada';
  $('home-last-match-detail').textContent = last ? [date(last.data), last.modalidade].filter(Boolean).join(' · ') : '';
  const score = $('home-last-score'), result = $('home-last-result');
  score.textContent = /^([WTL])?\d+\s*:\s*\d+$/.test(last?.placar ?? '') ? last.placar.replace(/^[WTL]/,'') : '';
  result.textContent = matchResultLabel[last?.resultado] ?? '';
  result.dataset.result = last?.resultado ?? '';
  if (typeof updateHomeScoreLink === 'function') updateHomeScoreLink();
  matchesTable('home-kills-ranking',['Posição','Jogador','Partidas com dados','Abates'],leaders.map(row=>[
    leaders.findIndex(leader=>leader.score===row.score)+1,row.name,row.count,row.label,
  ]));
  if (!leaders.length) $('home-kills-ranking').append(node('p','Ainda não há abates registrados nesse recorte.','muted'));

  const matches=new Map();
  for (const row of rows) {
    const id=matchIdentity(row);
    if (id&&row.mapa) matches.set(id,row.mapa);
  }
  const mapCounts=new Map();
  for (const map of matches.values()) mapCounts.set(map,(mapCounts.get(map)??0)+1);
  const maps=[...mapCounts].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]))
    .map(([map,count],i)=>({label:map,value:count,color:homeChartColors[i%homeChartColors.length]}));
  const kills=rankingFor(rows,names,'kills').map((row,i)=>({
    label:row.name,value:row.score,color:homeChartColors[i%homeChartColors.length],
  }));
  drawHomeDonut('home-maps',maps,'partidas únicas','Nenhuma partida identificada neste recorte.');
  drawHomeKillBars(kills);
  $('home-maps-note').textContent='Conta cada partida identificada uma vez. Registros sem ID ficam fora deste gráfico.';
  $('home-kills-note').textContent='Soma os abates registrados por jogador, do maior para o menor.';
}
function renderMatches() {
  if (!matchLoaded) return;
  const range=matchWindow($('match-period').value), mode=$('match-mode').value, sid=$('match-player').value;
  const formatDate=v=>v?v.split('-').reverse().join('/'):'—';
  const names=new Map(list.map(p=>[p.steam_id,p.nome_oficial]));
  const filtered=matchRows.filter(r=>(!range||r.data>=range[0]&&r.data<=range[1])&&(!mode||r.modalidade===mode)&&(!sid||r.steam_id===sid));
  renderDemoRankings(filtered,names);
  renderDemoDetails(filtered,names,formatDate,sid);
  if (typeof renderMatchSheet==='function') renderMatchSheet(filtered);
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
  if (matchCoveragePartial()) $('match-summary').append(' Cobertura parcial por falha em uma fonte.');
  matchesTable('match-ranking',['Jogador','Registros','Abates','Mortes','Assistências','Primeiros abates','Empates','ADR'],scoreboard.map(([id,t])=>[names.get(id),t.count,...t.stats.map(([n,known])=>known?n:null),t.ties,t.rounds?num(t.damage/t.rounds):null]));
  matchesTable('match-rows',['Data','Jogador','Mapa','Modo','Placar','A/M/A','Primeiros abates','ADR','Impacto','Fonte'],[...filtered].sort((a,b)=>b.data.localeCompare(a.data)).map(r=>[formatDate(r.data),names.get(r.steam_id),r.mapa,r.modalidade,r.placar,fields.slice(0,3).map(k=>r[k]??'—').join(' / '),r.first_kills,r.adr_fonte==null?null:num(r.adr_fonte),r.weapon_kills?impactPoints(r):null,r.fonte]));
}
async function readMatchRows(path) {
  const response=await fetch(path,{cache:'no-store'});
  if (!response.ok) throw new Error('HTTP '+response.status);
  const rows=await response.json();
  if (!Array.isArray(rows)) throw new Error('Formato inválido');
  return rows;
}
async function refreshMatches() {
  if (matchRefreshing || location.protocol==='file:') return;
  matchRefreshing=true;
  try {
    const results=await Promise.allSettled([
      readMatchRows('./partidas.json'),
      readMatchRows('./partidas-valve.json'),
    ]);
    results.forEach((result,index) => {
      const feed = index === 0 ? matchFeeds.CSRep : matchFeeds.Valve;
      if (result.status === 'fulfilled') {
        feed.rows = result.value;
        feed.state = 'ready';
      } else {
        feed.state = feed.rows ? 'preserved' : 'unavailable';
      }
    });
    if (Object.values(matchFeeds).every(feed => feed.rows === null)) {
      document.dispatchEvent(new Event('match-data'));
      throw new Error('Fontes indisponíveis');
    }
    const rows = matchFeeds.CSRep.rows ?? [];
    const valveRows = matchFeeds.Valve.rows ?? [];
    const overlaps = (existing, verified) =>
      existing.steam_id===verified.steam_id && existing.modalidade===verified.modalidade &&
      existing.mapa===verified.mapa && existing.placar===verified.placar &&
      existing.kills===verified.kills && existing.deaths===verified.deaths &&
      Math.abs(Date.parse(existing.data)-Date.parse(verified.data))<=days;
    const openingDeaths=new Map();
    for (const row of valveRows) {
      for (const event of row.demo_match?.openings??[]) {
        if (!event.victim) continue;
        const key=row.match_id+':'+event.victim;
        openingDeaths.set(key,(openingDeaths.get(key)??0)+1);
      }
    }
    const verifiedRows=valveRows.map(row=>({...row,opening_deaths:openingDeaths.get(row.match_id+':'+row.steam_id)??0}));
    const linkedRows=new Set();
    const enrichedRows=verifiedRows.map(row=>{
      const candidates=rows.filter(existing=>overlaps(existing,row));
      const linked=candidates.length===1 && verifiedRows.filter(verified=>overlaps(candidates[0],verified)).length===1 ? candidates[0] : null;
      if (linked) linkedRows.add(linked);
      return {...row,rating_partida:row.rating_partida??linked?.rating_partida,
        rating_fonte:row.rating_fonte??(Number.isFinite(linked?.rating_partida)?linked.fonte:null),
        ttd_ms:linked?.ttd_ms,preaim_graus:linked?.preaim_graus};
    });
    matchRows=[...rows.filter(row=>!linkedRows.has(row)), ...enrichedRows];
    matchLoaded=true;
    document.dispatchEvent(new Event('match-data'));
    for (const row of matchRows) {
      if (row.data > (latestMatchByPlayer.get(row.steam_id) ?? '')) latestMatchByPlayer.set(row.steam_id,row.data);
    }
    renderRoster();
    if (results[0].status==='fulfilled') updateRecentRoster(matchRows,...matchWindow('90days'));
    const options=new Set([...$('match-mode').options].map(e=>e.value));
    const comparisonModes = new Set([...$('comparison-mode').options].map(item => item.value));
    for (const mode of [...new Set(matchRows.map(row => row.modalidade))].filter(Boolean).sort()) {
      if (!options.has(mode)) option($('match-mode'),mode,mode);
      if (!comparisonModes.has(mode)) option($('comparison-mode'),mode,mode);
    }
    renderComparison();
    renderHomeStats();
    renderMatches();
    if (typeof renderPlayerHub==='function') renderPlayerHub();
  } catch {
    if (!matchLoaded) {
      $('match-summary').textContent='Histórico temporariamente indisponível.';
      $('home-last-match').textContent='Histórico indisponível';
      $('home-ranking-leader').textContent='Ranking indisponível';
      renderComparison();
      $('home-kills-ranking').textContent='O ranking está temporariamente indisponível.';
      $('home-maps').textContent='Gráfico temporariamente indisponível.';
      $('home-player-kills').textContent='Gráfico temporariamente indisponível.';
    }
  } finally {matchRefreshing=false;}
}
for (const player of list) option($('match-player'),player.steam_id,player.nome_oficial);
for (const id of matchControls) $(id).addEventListener('change',()=>{
  if (id==='demo-stat') activeMetric=$(id).value;
  renderMatches();
});
refreshMatches();
setInterval(refreshMatches,120000);
