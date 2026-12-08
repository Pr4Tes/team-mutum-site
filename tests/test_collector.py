import copy
import io
import unittest
from unittest.mock import patch
from urllib.error import HTTPError

from coletar_publico import Steam, collect, retry_after


SID = '76561198137854808'
PUBLIC = f'<profile><steamID64>{SID}</steamID64><privacyState>public</privacyState><steamID>Verificado</steamID></profile>'.encode()
PRIVATE = PUBLIC.replace(b'>public<', b'>private<')


def http(code, headers=None):
    return HTTPError('https://steamcommunity.com/', code, '', headers or {}, None)


class CollectorTests(unittest.TestCase):
    def setUp(self):
        self.player = {'steam_id': SID, 'apelido_atual': 'Anterior',
                       'steam_nivel': 14, 'estatisticas_verificadas': {'horas_acumuladas_app_730': 100}}
        self.previous = copy.deepcopy(self.player)

    @patch('coletar_publico.time.sleep')
    @patch('coletar_publico.urllib.request.urlopen')
    def test_retry_after_and_partial_response(self, urlopen, sleep):
        urlopen.side_effect = [http(429, {'Retry-After': '9'}), io.BytesIO(PUBLIC), http(403)]
        self.assertEqual(collect(Steam(), [self.player]), {'atualizado': 1})
        self.assertGreater(sleep.call_args_list[0].args[0], 8)
        self.assertEqual(self.player['apelido_atual'], 'Verificado')
        self.assertEqual(self.player['steam_nivel'], 14)
        self.assertEqual(self.player['estatisticas_verificadas'], self.previous['estatisticas_verificadas'])

    @patch('coletar_publico.time.sleep')
    def test_failures_preserve_values(self, sleep):
        for response, expected in [
            (http(429), 'limite_de_requisicoes'), (http(403), 'acesso_negado'),
            (http(404), 'dados_indisponiveis'), (http(500), 'falha_temporaria'),
            (TimeoutError(), 'falha_temporaria'), (b'', 'falha_temporaria'),
            (b'not XML', 'falha_temporaria'), (PRIVATE, 'perfil_privado'),
        ]:
            with self.subTest(expected=expected), patch('coletar_publico.urllib.request.urlopen') as request:
                if isinstance(response, bytes):
                    request.return_value = io.BytesIO(response)
                else:
                    request.side_effect = response
                self.assertEqual(collect(Steam(attempts=2), [self.player]), {expected: 1})
                self.assertEqual(self.player, self.previous)
                if isinstance(response, TimeoutError) or getattr(response, 'code', None) in (429, 500):
                    self.assertEqual(request.call_count, 2)

    @patch('coletar_publico.urllib.request.urlopen')
    def test_long_cooldown_stops_further_requests(self, urlopen):
        urlopen.side_effect = http(429, {'Retry-After': '3600'})
        self.assertEqual(collect(Steam(), [self.player, copy.deepcopy(self.player)]),
                         {'limite_de_requisicoes': 1, 'nao_consultado': 1})
        urlopen.assert_called_once()

    def test_retry_after_ignores_invalid_header(self):
        self.assertEqual(retry_after({'Retry-After': 'invalid'}), 0)
