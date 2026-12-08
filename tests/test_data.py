import datetime as dt
import json
from pathlib import Path
import re
import unittest


def load(name):
    return json.loads(Path(name).read_text(encoding='utf-8'))


class DataTests(unittest.TestCase):
    def test_roster_and_embedded_roster_have_matching_steam_ids(self):
        players = load('estatisticas.json')['jogadores']
        embedded = re.search(r'^let data=(.*);$', Path('index.html').read_text(encoding='utf-8'), re.M)
        identity = lambda rows: {row['nome_oficial']: row['steam_id'] for row in rows}
        self.assertEqual(len(players), 13)
        self.assertEqual(len({p['steam_id'] for p in players}), 13)
        self.assertTrue(all(re.fullmatch(r'7656119[0-9]{10}', p['steam_id']) for p in players))
        self.assertEqual(identity(players), identity(json.loads(embedded[1])['jogadores']))

    def test_match_rows_and_valve_identity(self):
        ids = {p['steam_id'] for p in load('estatisticas.json')['jogadores']}
        keys = set()
        for file, provider in [('partidas.json', 'CSRep'), ('partidas-valve.json', 'Valve')]:
            for row in load(file):
                self.assertIn(row['steam_id'], ids)
                self.assertEqual(row['fonte'], provider)
                self.assertEqual(dt.date.fromisoformat(row['data']).isoformat(), row['data'])
                self.assertTrue(row['mapa'])
                self.assertTrue(row['modalidade'])
                for field in ('kills', 'deaths', 'assists', 'adr_fonte', 'rounds'):
                    if row.get(field) is not None:
                        self.assertGreaterEqual(row[field], 0, (file, row['data'], field))
                if provider == 'Valve':
                    key = (row['match_id'], row['steam_id'])
                    self.assertTrue(key[0])
                    self.assertNotIn(key, keys)
                    keys.add(key)

    def test_scores_and_public_metadata_parse(self):
        self.assertIsInstance(load('placares.json'), dict)
        self.assertIn('steam', load('sincronizacao.json'))
