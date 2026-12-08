# Fontes de dados

- **Steam Community.** Perfis públicos e dados visíveis retornados por perfil. Falhas, perfis privados e ausência de métricas não são evidência de inatividade.
- **CSRep.** Histórico já publicado em `partidas.json`. A documentação atual lista uma API com autenticação por chave. A integração depende de uma chave emitida para o projeto, confirmação dos endpoints e da cobertura de dados para os jogadores. [Referência oficial do CSRep](https://csrep.gg/docs/api-reference)
- **Valve.** O repositório privado já registra uma fila de replays Steam autorizados. O site lê somente os resultados processados em `partidas-valve.json` e `placares.json`. Continuar o fluxo existente depende de revisar e testar o coletor privado e a etapa de exportação. Preserve códigos e dados brutos no ambiente privado.
- **GitHub Actions.** O candidato agenda a Steam duas vezes ao dia em UTC, no minuto 17, e aceita disparo manual. O GitHub pode atrasar ou descartar eventos agendados em alta carga. [Documentação de eventos do Actions](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule)

A versão candidata mantém a entrada atual de dados processados. Qualquer lote novo precisa de revisão do conteúdo e execução dos testes antes da publicação. As datas de coleta de CSRep e Valve ficam indisponíveis até que a origem emita metadados verificáveis.
