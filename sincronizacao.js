const syncDate = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Cuiaba',
});
const syncTime = value => value && Number.isFinite(Date.parse(value)) ? syncDate.format(new Date(value)) : null;

async function renderSyncStatus() {
  const panel = document.getElementById('status-sync');
  const response = await fetch('./sincronizacao.json', {cache: 'no-store'});
  if (!response.ok) throw new Error('Status indisponível');
  const {steam, csrep, valve, publicacao, novas_partidas} = await response.json();
  const successes = steam.resultados.atualizado ?? 0;
  const errors = ['acesso_negado', 'limite_de_requisicoes', 'falha_temporaria'].some(key => steam.resultados[key]);
  const stale = steam.ultimo_sucesso && Date.now() - Date.parse(steam.ultimo_sucesso) > 48 * 3600000;
  const state = !steam.ultima_tentativa ? ['gray', 'Sem coleta registrada'] :
    errors && !successes ? ['red', 'Falha de comunicação · dados anteriores preservados'] :
    stale || !successes || successes < steam.jogadores_consultados ? ['yellow', 'Dados anteriores preservados para alguns perfis ou coleta atrasada'] :
    ['green', 'Coleta bem-sucedida'];
  const summary = document.getElementById('home-sync');
  summary.dataset.state = state[0];
  summary.textContent = {gray:'Sem coleta registrada',red:'Falha na coleta',yellow:'Coleta parcial ou atrasada',green:'Steam sincronizada'}[state[0]];
  const lastSuccess = syncTime(steam.ultimo_sucesso);
  document.getElementById('home-sync-detail').textContent = lastSuccess ? 'Último sucesso em Cuiabá · ' + lastSuccess : 'Ver detalhes por fonte';
  const rows = [
    ['Versão preparada para publicação', syncTime(publicacao)],
    ['Última tentativa de coleta Steam', syncTime(steam.ultima_tentativa)],
    ['Última coleta bem-sucedida da Steam', syncTime(steam.ultimo_sucesso)],
    ['Última tentativa de coleta CSRep', syncTime(csrep.ultima_tentativa)],
    ['Última coleta bem-sucedida do CSRep', syncTime(csrep.ultimo_sucesso) ?? 'Histórico importado · horário sem registro'],
    ['Última tentativa de importação Valve', syncTime(valve.ultima_tentativa)],
    ['Última importação manual da Valve', syncTime(valve.ultima_importacao) ?? 'Histórico importado · horário sem registro'],
    ['Novas partidas encontradas', novas_partidas],
    ['Jogadores consultados na Steam', steam.jogadores_consultados],
  ];
  const badge = document.createElement('p');
  badge.dataset.state = state[0];
  badge.textContent = 'Steam · ' + state[1];
  const details = document.createElement('dl');
  for (const [label, value] of rows) {
    const term = document.createElement('dt');
    term.textContent = label;
    const description = document.createElement('dd');
    description.textContent = value ?? 'Sem registro';
    details.append(term, description);
  }
  panel.replaceChildren(badge, details);
}
function renderSyncCoverage() {
  const panel = $('sync-coverage');
  const details = node('dl',undefined,'coverage-list');
  const counts = Object.entries(matchFeeds).map(([name,feed]) => [name + ' · registros da fonte',
    feed.rows ? f.format(feed.rows.length) + (feed.state==='preserved'?' · última leitura preservada':'') :
      feed.state==='loading'?'Carregando…':'Fonte indisponível']);
  if (matchLoaded) {
    const identified = new Set(matchRows.map(matchIdentity).filter(Boolean));
    const unidentified = matchRows.filter(row => !matchIdentity(row)).length;
    counts.push(['Histórico consolidado · registros jogador-partida',f.format(matchRows.length)],
      ['Partidas com identificador',f.format(identified.size)],
      ['Registros sem identificador de partida',f.format(unidentified)]);
    const kpi = $('kpi-match-records');
    kpi.replaceChildren(node('strong',f.format(matchRows.length)),node('span',matchCoveragePartial() ?
      'Registros jogador-partida · cobertura parcial' : 'Registros jogador-partida consolidados'));
  }
  counts.push(['Placares completos',officialScores ? f.format(Object.keys(officialScores).length) :
    scoreLoadFailed?'Fonte indisponível':'Carregando…']);
  for (const [label,value] of counts) details.append(node('dt',label),node('dd',value));
  const warnings = [];
  if (matchCoveragePartial() && Object.values(matchFeeds).some(feed => ['unavailable','preserved'].includes(feed.state))) {
    warnings.push('Cobertura parcial: falha na leitura de uma ou mais fontes.');
  }
  if (matchRows.some(row => !matchIdentity(row))) {
    warnings.push('Parte do histórico tem registros sem ID confirmado. O total de partidas únicas permanece desconhecido.');
  }
  panel.replaceChildren(node('h3','Cobertura dos dados'),details);
  if (warnings.length) panel.append(node('p',warnings.join(' '),'muted'));
}
document.addEventListener('match-data', renderSyncCoverage);
document.addEventListener('score-data', renderSyncCoverage);
renderSyncCoverage();
renderSyncStatus().catch(() => {
  document.getElementById('home-sync').textContent = 'Status indisponível';
  document.getElementById('status-sync').textContent = 'Status de sincronização temporariamente indisponível.';
});

async function renderValveSync() {
  const panel = $('valve-sync');
  try {
    const response = await fetch('./valve-sync.json',{cache:'no-store'});
    if (!response.ok) throw new Error('Dados indisponíveis');
    const snapshot = await response.json();
    const details = node('dl',undefined,'coverage-list');
    const entries = [
      ['Última busca por partidas',syncTime(snapshot.ultima_busca)],
      ['Última partida encontrada na fila',syncTime(snapshot.ultima_partida_encontrada)],
      ['Última partida processada',syncTime(snapshot.ultima_partida_processada)],
      ['Último processamento',syncTime(snapshot.ultimo_processamento)],
      ['Última publicação confirmada',syncTime(snapshot.ultima_publicacao_confirmada)],
    ];
    const warnings = [];
    if (snapshot.publicacao_falhou) warnings.push('Falha anterior na publicação. Histórico preservado.');
    if (snapshot.resolucao_falhou) warnings.push('Consulta dos replays indisponível.');
    if (snapshot.resultado_busca === 'failure' || snapshot.resultado_busca === 'rate_limited') warnings.push('Busca Steam com falha ou limitação.');
    if (snapshot.resultado_busca === 'ok' && snapshot.novas === 0) warnings.push('Nenhuma partida nova identificada na fila.');
    if (snapshot.aguardando > 0) warnings.push(snapshot.aguardando+' aguardando demo.');
    if (snapshot.falhas > 0) warnings.push(snapshot.falhas+' com falha e nova tentativa prevista.');
    if (snapshot.processadas_pendentes > 0) warnings.push(snapshot.processadas_pendentes+' aguardando confirmação no site.');
    for (const [label,value] of entries) details.append(node('dt',label),node('dd',value ?? 'Sem registro'));
    panel.replaceChildren(details);
    if (warnings.length) panel.append(node('p',warnings.join(' '),'muted'));
  } catch {
    panel.textContent = 'Estado da importação Valve indisponível.';
  }
}
renderValveSync();
setInterval(renderValveSync,120000);
