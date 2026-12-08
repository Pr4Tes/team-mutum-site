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
    ['Última coleta bem-sucedida do CSRep', syncTime(csrep.ultimo_sucesso) ?? 'Histórico importado · horário sem registro'],
    ['Última importação da Valve', syncTime(valve.ultima_importacao) ?? 'Histórico importado · horário sem registro'],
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
  const counts = [];
  if (matchLoaded) {
    const identified = new Set(matchRows.map(row => row.match_id ?? (row.external_match_id ? row.fonte + ':' + row.external_match_id : null)).filter(Boolean));
    const detailed = new Set(matchRows.filter(row => row.demo_match).map(row => row.match_id));
    counts.push(identified.size + ' partidas com identificador',
      matchRows.length + ' registros jogador-partida',
      detailed.size + ' partidas com dados detalhados de demo');
  }
  if (officialScores) counts.push(Object.keys(officialScores).length + ' placares completos disponíveis');
  const panel = document.getElementById('sync-coverage');
  panel.textContent = counts.join(' · ');
}
document.addEventListener('match-data', renderSyncCoverage);
document.addEventListener('score-data', renderSyncCoverage);
renderSyncCoverage();
renderSyncStatus().catch(() => {
  document.getElementById('home-sync').textContent = 'Status indisponível';
  document.getElementById('status-sync').textContent = 'Status de sincronização temporariamente indisponível.';
});
