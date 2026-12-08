# Auditoria técnica

O ponto inicial do site público é `f4ffb5ad607a7afe365e5d6598ff1d869763165c`. O clone começou limpo. A tag local `backup/pre-auditoria-2026-12-08` e o bundle Git contêm esse estado. A verificação do bundle confirmou histórico completo. O GitHub Pages respondeu HTTP 200 na avaliação inicial.

O pipeline de partida parte de 515 linhas do CSRep, 49 da Valve e 14 placares completos. Há 14 IDs distintos no arquivo Valve e 14 partidas com dados detalhados de demo. A interface produz 556 linhas após conciliar oito registros; as linhas históricas sem ID impedem certificar o total de partidas únicas.

O coletor anterior consultava até três perfis simultaneamente, sem retentativa, e podia limpar horas, nível ou avatar em perfis privados. O workflow podia encerrar antes de preparar o site quando todos os perfis falhavam. No código público revisado, os dados externos são montados com APIs do DOM e texto. A amostra atual preserva os 13 vínculos Steam. A auditoria de todo o histórico de segredos e a revisão integral do privado permanecem pendentes.

O conector confirmou a visibilidade privada de `Pr4Tes/team-mutum-cs2`, o README e os commits recentes. O HEAD privado consultado foi `98f26a7cd897718d53230a353e0b1bb0762fefc8`, sobre atualização da fila de replays Steam autorizados. O Git local não tinha autenticação para clonar o privado.
