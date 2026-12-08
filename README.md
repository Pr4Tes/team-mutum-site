# Team Mutum CS2

Painel público de estatísticas do elenco. O site usa arquivos estáticos e GitHub Pages. Para abrir o painel completo localmente, execute `python -m http.server 8000` e visite `http://localhost:8000`.

A coleta Steam pode ser executada com `python coletar_publico.py`. Rode-a em uma cópia local para ensaiar a atualização. Use `STEAM_TIMEOUT` para ajustar o timeout por requisição, em segundos.

Execute os testes com `python -m unittest discover -s tests -v`. Para testar no navegador, instale `playwright==1.65.3`, execute `python -m playwright install chromium` e rode `python tests/browser_checks.py`.

[Arquitetura](ARQUITETURA.md) · [Fontes](FONTES_DE_DADOS.md) · [Auditoria](AUDITORIA_TECNICA.md) · [Resultados](TEST_RESULTS.md) · [Mudanças](CHANGELOG.md)
