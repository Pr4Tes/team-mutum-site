'use strict';

const premierTiers = [
  [30000,'gold','Dourado'],[25000,'red','Vermelho'],[20000,'pink','Rosa'],
  [15000,'purple','Roxo'],[10000,'blue','Azul'],[5000,'lightblue','Azul-claro'],[0,'gray','Cinza'],
];

function premierBadge(rating) {
  if (!Number.isFinite(rating)) return node('span','—','muted');
  const [,style,color]=premierTiers.find(([min])=>rating>=min)??premierTiers.at(-1);
  const badge=node('span',f.format(rating),'premier-badge premier-'+style);
  badge.title='Faixa Premier '+color;
  return badge;
}

function playerAvatar(player, size) {
  const url=player.steam_avatar;
  if (!/^https:\/\/avatars\.(?:[a-z]+\.)?steamstatic\.com\//i.test(url??'')) {
    return node('span',player.nome_oficial.slice(0,2).toUpperCase(),'player-avatar avatar-'+size);
  }
  const photo=node('img',undefined,'player-avatar avatar-'+size);
  photo.alt='';
  photo.src=url;
  photo.loading='lazy';
  photo.referrerPolicy='no-referrer';
  return photo;
}

function profileCard(label, value, detail, percent) {
  const card=node('article',undefined,'profile-metric');
  const text=node('div');
  text.append(node('h3',label),node('strong',value),node('p',detail,'muted'));
  card.append(text);
  if (Number.isFinite(percent)) {
    const chart=node('span',undefined,'profile-donut');
    chart.style.setProperty('--share',Math.min(100,Math.max(0,percent))+'%');
    chart.setAttribute('aria-hidden','true');
    card.append(chart);
  }
  return card;
}

function renderPlayerHub() {
  const player=list.find(item=>item.steam_id===$('player').value);
  if (!player) return;
  const search=norm($('player-search').value);
  const sidebar=$('player-list');
  sidebar.replaceChildren();
  for (const entry of list.filter(p=>norm(p.nome_oficial+' '+p.apelido_atual).includes(search))) {
    const button=node('button',undefined,'player-link');
    button.type='button';
    button.setAttribute('aria-pressed',String(entry===player));
    button.append(playerAvatar(entry,'small'),node('span',entry.nome_oficial));
    button.onclick=()=>{
      $('player').value=entry.steam_id;
      renderProfile();
      sidebar.querySelector('[aria-pressed="true"]')?.focus();
    };
    sidebar.append(button);
  }
  if (!sidebar.children.length) sidebar.append(node('p','Nenhum jogador encontrado.','muted'));

  const identity=node('div',undefined,'player-identity');
  const name=node('div',undefined,'player-name');
  name.append(node('h3',player.nome_oficial),node('p',player.apelido_atual??'','muted'));
  const level=Number.isInteger(player.steam_nivel)?'Nível Steam '+player.steam_nivel:'Nível Steam indisponível';
  const steam=node('a','Abrir perfil Steam','secondary-action');
  steam.href='https://steamcommunity.com/profiles/'+player.steam_id+'/';
  steam.target='_blank'; steam.rel='noopener noreferrer';
  name.append(node('span',level,'steam-level'),steam);

  const history=matchRows.filter(row=>row.steam_id===player.steam_id).sort(newestMatchFirst);
  const last = history[0];
  const lastLabel = last ? [matchDateLabel(last.data), last.mapa, last.modalidade, matchResultLabel[last.resultado], last.fonte].filter(Boolean).join(' · ')
    : matchLoaded ? 'Sem partidas no histórico disponível' : 'Histórico aguardando carregamento';
  const hours = player.estatisticas_verificadas.horas_acumuladas_app_730;
  const lastMatch = node('div',undefined,'player-last-match');
  lastMatch.append(node('strong','Última partida conhecida'),node('span',lastLabel));
  if (Number.isFinite(hours)) lastMatch.append(node('span', f.format(hours) + ' h no CS2 · Steam','muted'));
  const dated=history.find(r=>r.modalidade==='Premier'&&Number.isFinite(r.rating_partida));
  const reported=player.premier_rating_informado;
  const useReported=Number.isFinite(reported?.valor)&&(!dated||reported.data>dated.data||reported.data===dated.data&&dated.rating_fonte!=='Demo Valve');
  const rating=useReported?reported.valor:(dated?.rating_partida??player.estatisticas_verificadas.premier_rating_ultimo_registro);
  const ratingNote=useReported?reported.fonte+' · '+reported.data.split('-').reverse().join('/'):
    dated?'Confirmado em '+(dated.rating_fonte??dated.fonte)+' · '+dated.data.split('-').reverse().join('/'):
    Number.isFinite(rating)?'Último rating registrado na base':'Sem rating verificado';
  const ladder=node('div',undefined,'player-ladder');
  ladder.append(node('span','CS Rating Premier','muted'),premierBadge(rating),node('small',ratingNote,'muted'));
  identity.append(playerAvatar(player,'large'),name,ladder);
  $('player-heading').replaceChildren(identity,lastMatch);

  const mode=$('player-mode');
  for (const label of [...new Set(matchRows.map(r=>r.modalidade))].sort()) {
    if (![...mode.options].some(item=>item.value===label)) option(mode,label,label);
  }
  const limit=$('player-match-limit').value;
  const filtered=history.filter(r=>!mode.value||r.modalidade===mode.value);
  const rows=limit==='all'?filtered:filtered.slice(0,Number(limit));
  const {kd, adr, winrate, kills, deaths, rounds, wins, kdCount, adrCount, resultCount} = summarizeMatchSample(rows);
  const hsRows=rows.filter(r=>Number.isFinite(r.headshot_kills)&&r.demo_kills>0);
  const demoKills=hsRows.reduce((n,r)=>n+r.demo_kills,0);
  const headshots=hsRows.reduce((n,r)=>n+r.headshot_kills,0);
  const hs=demoKills?100*headshots/demoKills:null;
  const assists=rows.filter(r=>Number.isFinite(r.assists));
  const fk=rows.filter(r=>Number.isFinite(r.first_kills));
  const sum=(items,key)=>items.reduce((n,r)=>n+r[key],0);
  $('player-scope').textContent=rows.length
    ? 'Últimas '+f.format(rows.length)+' partidas disponíveis'+(mode.value?' · '+mode.value:'')+'.'
    : matchLoaded?'Ainda não há partidas nesse recorte.':'Carregando partidas…';
  $('player-stats').replaceChildren(
    profileCard('K/D',num(kd),f.format(kdCount)+' partidas com abates e mortes',kills+deaths?100*kills/(kills+deaths):null),
    profileCard('ADR',num(adr),f.format(adrCount)+' partidas · '+f.format(rounds)+' rodadas'),
    profileCard('HS%',hs===null?'—':num(hs)+'%',hsRows.length+' partidas com dados de headshot',hs),
  );
  $('player-support-stats').replaceChildren(
    profileCard('Taxa de vitória',winrate===null?'—':num(winrate)+'%',wins+' vitórias em '+resultCount+' partidas com resultado',winrate),
    profileCard('Assistências',assists.length?num(sum(assists,'assists')):'—',assists.length+' partidas com dados'),
    profileCard('Primeiros abates',fk.length?num(sum(fk,'first_kills')):'—',fk.length+' partidas com dados'),
  );
  matchesTable('player-match-table',['Data','Mapa','Modo','Placar','Premier','K / D / A','FK','Primeiras mortes','ADR','HS','Fonte'],rows.map(r=>[
    r.data.split('-').reverse().join('/'),r.mapa,r.modalidade,r.placar,'',
    [r.kills,r.deaths,r.assists].map(num).join(' / '),num(r.first_kills),num(r.opening_deaths??r.first_deaths),
    num(r.adr_fonte),r.demo_kills?num(100*r.headshot_kills/r.demo_kills)+'%':'—',r.fonte,
  ]));
  [...$('player-match-table').querySelectorAll('tbody tr')].forEach((tr,i)=>{
    const row=rows[i];
    const badge=premierBadge(row.modalidade==='Premier'?row.rating_partida:null);
    if (Number.isFinite(row.rating_anterior)&&row.rating_fonte==='Demo Valve') {
      badge.title+=' · Demo Valve · Antes: '+num(row.rating_anterior)+' · Depois: '+num(row.rating_partida);
    }
    tr.cells[4].append(badge);
  });
  if (typeof renderPlayerTrend==='function') renderPlayerTrend(rows);
  if (!rows.length) $('player-match-table').append(node('p',matchLoaded?'Nenhuma partida para exibir.':'Carregando partidas…','muted'));
}

$('profile-tabs').addEventListener('click',event=>{
  const button=event.target.closest('[data-profile-tab]');
  if (!button) return;
  const selected=button.dataset.profileTab;
  for (const tab of $('profile-tabs').querySelectorAll('button')) {
    const on=tab===button;
    tab.setAttribute('aria-pressed',String(on));
    $('player-'+tab.dataset.profileTab).hidden=!on;
  }
  $('player-sample').hidden=selected==='attributes';
});
$('player-search').addEventListener('input',renderPlayerHub);
for (const id of ['player-match-limit','player-mode']) $(id).addEventListener('change',renderPlayerHub);
renderPlayerHub();
