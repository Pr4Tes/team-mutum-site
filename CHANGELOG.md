# Mudanças

## Início, perfis e comparação

- Destaques na página inicial com última partida registrada, liderança Premier no recorte de 90 dias e situação da sincronização.
- Perfis com última partida conhecida, horas Steam, fonte e data do Rating Premier quando disponíveis, evolução recente e amostra por métrica.
- Comparação de ADR, K/D e taxa de vitória com período e modalidade compartilhados entre jogadores e cobertura por métrica. Rating publicado, horas e atributos continuam acessíveis em uma seção própria.

## Versão candidata de 8 de dezembro de 2026

- Remoção do FACEIT do coletor, métricas e arquivos ativos. O histórico anterior permanece no ponto de restauração.
- Coleta Steam sequencial com timeout, retentativas, atraso progressivo, jitter e pausa indicada em `Retry-After`. Perfis privados, respostas incompletas e erros preservam os valores anteriores.
- Painel de sincronização no fuso de Cuiabá.
- Filtro de atividade no elenco completo e recortes móveis de 7 e 30 dias no histórico.
- Conciliação entre CSRep e Valve quando a correspondência por jogador é inequívoca nos dois sentidos.
- Testes de dados, coleta e navegação antes da publicação, com artefatos de teste no Actions.
- Escudo original redimensionado e reencodado para reduzir a transferência, com o mesmo enquadramento.
