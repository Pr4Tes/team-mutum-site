# Arquitetura

O repositório público guarda perfis, partidas CSRep, partidas Valve e placares processados. O GitHub Pages recebe uma lista explícita de arquivos estáticos. O workflow usa permissões de escrita em jobs separados para persistir snapshots e publicar o artefato verificado.

A coleta Steam atualiza somente os campos retornados e validados. O snapshot público funciona como cache persistente do último valor válido. O arquivo `sincronizacao.json` guarda tentativas, sucessos e resultados agregados em UTC. A interface apresenta as datas em `America/Cuiaba`; o horário do artefato corresponde à preparação do build.

A atividade usa a última partida conhecida no histórico disponível. Os limites em `activityDays` são 30 dias para ativo e 90 para pouco ativo. Acima disso o jogador aparece como inativo. Sem data conhecida, a atividade fica desconhecida. O filtro não atribui notas nem altera os pesos de OVR.

O arquivo Valve é a fonte das demos detalhadas. O painel aproxima registros antigos do CSRep por Steam ID, modalidade, mapa, placar, abates, mortes e data aproximada. Mantém registros ambíguos. A solução definitiva requer identificadores confirmados também no histórico CSRep.

## Recuperação

Verifique o bundle antes de restaurar qualquer arquivo. Caso haja regressão após publicação, reverta os commits da versão com `git revert` e execute o pipeline. Conserve as atualizações válidas de dados que tenham sido coletadas depois do ponto de restauração.
