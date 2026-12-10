'use strict';

let officialScores=null;
let openMatchId=null;
let handledScoreHash='';
let scoreLoadFailed=false;

function updateHomeScoreLink() {
  const latest = [...matchRows].sort(newestMatchFirst)[0];
  const link = $('home-last-card');
  const score = latest?.match_id ? officialScores?.[latest.match_id] : null;
  link.href = score ? '#historico/' + encodeURIComponent(latest.match_id) : '#historico';
  if (!score) return;
  const ours=score.score[score.own], theirs=score.score[1-score.own];
  const result = ours === theirs ? 'T' : ours > theirs ? 'W' : 'L';
  $('home-last-score').textContent = ours + ' : ' + theirs;
  $('home-last-result').textContent = matchResultLabel[result];
  $('home-last-result').dataset.result = result;
}

function fillScoreboard(board,score) {
  for (const i of [score.own,1-score.own]) {
    const own=i===score.own;
    const panel=node('section',undefined,'match-sheet-team match-sheet-team--'+(own?'own':'opponent'));
    const title=node('h4',own?'Equipe do elenco':'Equipe adversária');
    title.append(node('strong',String(score.score[i])));
    const box=node('div',undefined,'scroll');
    box.id=board.id+'-table-'+i;
    panel.append(title,box);
    board.append(panel);
    const players=[...score.teams[i]].sort((a,b)=>b[1]-a[1]||a[2]-b[2]);
    matchesTable(box.id,['Jogador','Abates','Mortes','Assistências','Saldo','K/D'],
      players.map(([name,kills,deaths,assists])=>{
        const net=kills-deaths;
        return [name,kills,deaths,assists,(net>0?'+':'')+net,deaths?num(kills/deaths):'—'];
      }));
  }
}

function renderMatchSheet(rows) {
  const list=$('match-cards'), status=$('match-sheet-status');
  list.replaceChildren();
  if (!officialScores) {
    status.textContent=scoreLoadFailed?'Placares completos temporariamente indisponíveis.':'Carregando placares…';
    return;
  }
  const available=new Map();
  for (const row of rows) {
    if (officialScores[row.match_id]&&!available.has(row.match_id)) available.set(row.match_id,row);
  }
  const entries=[...available.values()].sort((a,b)=>b.data.localeCompare(a.data)||
    (b.inicio_utc??'').localeCompare(a.inicio_utc??''));
  const hash = location.hash;
  const requested = hash.startsWith('#historico/') && hash !== handledScoreHash
    ? entries.find(row => hash === '#historico/' + encodeURIComponent(row.match_id))?.match_id : null;
  if (!hash.startsWith('#historico/')) handledScoreHash = '';
  if (requested) {
    openMatchId = requested;
    handledScoreHash = hash;
  }
  if (!available.has(openMatchId)) openMatchId=null;
  status.textContent=entries.length
    ? entries.length+' partidas com placar completo. Selecione uma para ver as equipes.'
    : 'Nenhum placar completo no recorte.';
  const panels=[];
  for (const [index,row] of entries.entries()) {
    const score=officialScores[row.match_id];
    const ours=score.score[score.own], theirs=score.score[1-score.own];
    const result=ours===theirs?'draw':ours>theirs?'win':'loss';
    const card=node('article',undefined,'match-card');
    const button=node('button',undefined,'match-card-row');
    const date=row.data.split('-').reverse().join('/');
    const board=node('div',undefined,'match-card-teams');
    board.id='match-card-teams-'+index;
    button.type='button';
    button.setAttribute('aria-controls',board.id);
    button.append(node('strong',row.mapa,'match-card-map'),node('span',date,'match-card-date muted'),
      node('strong',ours+' : '+theirs,'match-card-score'),
      node('span',{draw:'Empate',win:'Vitória',loss:'Derrota'}[result],'match-card-result match-card-'+result),
      node('span','⌄','match-card-chevron'));
    button.lastElementChild.setAttribute('aria-hidden','true');
    const panel={id:row.match_id,board,button,score};
    panels.push(panel);
    button.addEventListener('click',()=>{
      openMatchId=openMatchId===panel.id?null:panel.id;
      for (const item of panels) updateMatchPanel(item);
    });
    card.append(button,board);
    list.append(card);
  }
  for (const panel of panels) updateMatchPanel(panel);
  if (requested) {
    const target = panels.find(panel => panel.id === requested).button;
    target.focus({preventScroll:true});
    target.scrollIntoView({block:'center'});
  }
}
function updateMatchPanel(panel) {
  const isOpen=panel.id===openMatchId;
  panel.button.setAttribute('aria-expanded',String(isOpen));
  panel.board.hidden=!isOpen;
  if (!isOpen) panel.board.replaceChildren();
  else if (!panel.board.children.length) fillScoreboard(panel.board,panel.score);
}

const historyMetric={
  rating:{label:'CS Rating Premier',get:r=>r.modalidade==='Premier'?r.rating_partida:null},
  kd:{label:'K/D por partida',get:r=>r.deaths>0&&Number.isFinite(r.kills)?r.kills/r.deaths:null},
  adr:{label:'ADR por partida',get:r=>r.adr_fonte},
};

function trendElement(name,attrs={},value) {
  const el=document.createElementNS('http://www.w3.org/2000/svg',name);
  for (const [key,v] of Object.entries(attrs)) el.setAttribute(key,v);
  if (value!==undefined) el.textContent=value;
  return el;
}

function renderPlayerTrend(rows) {
  const box=$('trend-chart');
  const summary=$('trend-summary');
  box.replaceChildren();
  const selection=$('trend-selection');
  selection.textContent='';
  const metric=historyMetric[$('trend-metric').value];
  const points=[...rows].reverse().map(row=>({date:row.data,value:metric.get(row),source:$('trend-metric').value==='rating'?(row.rating_fonte??row.fonte):row.fonte,map:row.mapa}))
    .filter(point=>Number.isFinite(point.value));
  if (!points.length) {
    summary.textContent='Sem dados para este gráfico na amostra escolhida.';
    return;
  }
  const values=points.map(point=>point.value), low=Math.min(...values),high=Math.max(...values);
  const pad=(high-low)*.09||Math.max(1,high*.03);
  const min=Math.max(0,low-pad), max=high+pad;
  const last=points.length-1;
  const x=i=>last?58+399*i/last:257.5;
  const y=v=>190-(v-min)*162/(max-min);
  const chart=trendElement('svg',{viewBox:'0 0 470 226',class:'trend-svg',role:'group',
    'aria-label':metric.label+' em '+points.length+' partidas, de '+points[0].date+' a '+points[last].date});
  for(let i=0;i<=4;i++){
    const value=min+(max-min)*i/4, height=y(value);
    chart.append(trendElement('line',{x1:58,x2:457,y1:height,y2:height,class:'trend-grid'}),
      trendElement('text',{x:5,y:height+4},num(value)));
  }
  if(last&&$('trend-line').checked){
    const mid=last/2, mean=values.reduce((sum,v)=>sum+v,0)/values.length;
    const numerator=values.reduce((sum,v,i)=>sum+(i-mid)*(v-mean),0);
    const denominator=values.reduce((sum,_,i)=>sum+(i-mid)**2,0);
    const slope=numerator/denominator;
    const bound=value=>Math.min(max,Math.max(min,value));
    chart.append(trendElement('line',{x1:x(0),y1:y(bound(mean-slope*mid)),x2:x(last),
      y2:y(bound(mean+slope*mid)),class:'trend-fit'}));
  }
  if(last) chart.append(trendElement('polyline',{points:points.map((p,i)=>x(i)+','+y(p.value)).join(' '),class:'trend-series'}));
  const markers = [];
  const selectPoint = (i,focus=false) => {
    markers.forEach((marker,index) => {
      marker.setAttribute('tabindex',index===i?'0':'-1');
      marker.setAttribute('aria-pressed',String(index===i));
    });
    selection.textContent = describe(points[i]);
    if (focus) markers[i].focus();
  };
  const describe = point => [matchDateLabel(point.date),point.map,metric.label+' '+num(point.value),point.source].filter(Boolean).join(' · ');
  points.forEach((point,i)=>{
    const marker=trendElement('g',{role:'button','aria-label':describe(point),class:'trend-point'});
    marker.append(trendElement('circle',{cx:x(i),cy:y(point.value),r:14,class:'trend-hit'}),
      trendElement('circle',{cx:x(i),cy:y(point.value),r:points.length>40?2:3,class:'trend-dot'}),
      trendElement('title',{},describe(point)));
    marker.addEventListener('click',()=>selectPoint(i));
    marker.addEventListener('keydown',event=>{
      const target = {ArrowLeft: Math.max(0,i-1), ArrowRight:Math.min(last,i+1), Home:0, End:last, Enter:i, ' ':i}[event.key];
      if (target === undefined) return;
      event.preventDefault();
      selectPoint(target,true);
    });
    markers.push(marker);
    chart.append(marker);
  });
  selectPoint(last);
  const format=point=>point.date.slice(5).split('-').reverse().join('/');
  chart.append(trendElement('text',{x:58,y:215},format(points[0])));
  if(last) chart.append(trendElement('text',{x:457,y:215,'text-anchor':'end'},format(points[last])));
  box.append(chart);
  summary.textContent=points.length+' de '+rows.length+' partidas com dados · Último '+num(values[last])+' · Maior '+num(high)+' · Menor '+num(low);
}

for (const id of ['trend-metric','trend-line']) $(id).addEventListener('change',renderPlayerHub);
renderPlayerHub();
fetch('./placares.json?v=lateral-placar-1').then(response=>{
  if (!response.ok) throw new Error('Placar indisponível');
  return response.json();
}).then(data=>{
  officialScores=data;
  updateHomeScoreLink();
  document.dispatchEvent(new Event('score-data'));
  renderMatches();
}).catch(()=>{
  scoreLoadFailed=true;
  document.dispatchEvent(new Event('score-data'));
  $('match-sheet-status').textContent='Placares completos temporariamente indisponíveis.';
});
