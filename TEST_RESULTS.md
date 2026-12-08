# Resultados dos testes

Em 8 de dezembro de 2026, os **7 testes automatizados passaram**. Os testes do coletor simularam HTTP 429, 403, 404 e 500, timeout, XML inválido, resposta vazia, falha parcial e perfil privado. Os testes de dados verificaram a estrutura, o elenco, datas, IDs da Valve e valores básicos. A comparação com o commit de referência confirmou que `partidas.json`, `partidas-valve.json` e `placares.json` permanecem idênticos.

O Playwright verificou **10 resoluções na referência e 10 na candidata**, com navegação entre início, histórico, perfil e comparação. A página inicial apresentou zero pixels de rolagem horizontal externa nos dois conjuntos. As capturas foram produzidas em 390 × 844 e 1920 × 1080.

| Métrica local no Chromium | Referência | Candidata |
| --- | ---: | ---: |
| Recursos locais após carregar, sem o HTML | 9 | 11 |
| Bytes transferidos de origem local, com o HTML | 830.645 | 582.285 |
| Mediana do evento load nas 10 resoluções | 55,5 ms | 60 ms |
| JPG do escudo | 438.950 B | 186.678 B |

Os valores vêm de uma execução em servidor HTTP local, sem limitação de rede. A comparação mede os recursos registrados até o ponto da amostragem. Lighthouse, métricas de campo, relatório de memória e testes em GitHub Pages da candidata estão pendentes.
