"""Atualiza perfis Steam, preservando o último valor verificável."""
import datetime as dt
import email.utils
import json
import math
import os
import random
import re
import time
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path
from tempfile import NamedTemporaryFile
from urllib.parse import urlsplit


def utc_now():
    return dt.datetime.now(dt.timezone.utc).isoformat(timespec='seconds')


def retry_after(headers):
    raw = headers.get('Retry-After', '')
    if raw.isdecimal():
        return int(raw)
    if raw:
        try:
            until = email.utils.parsedate_to_datetime(raw)
            return max(0, (until - dt.datetime.now(dt.timezone.utc)).total_seconds())
        except (TypeError, ValueError):
            pass
    return 0


class Cooldown(Exception):
    pass


class Steam:
    def __init__(self, timeout=12, interval=2, attempts=3):
        self.timeout = timeout
        self.interval = interval
        self.attempts = attempts
        self.next_request = 0

    def request(self, url):
        for attempt in range(self.attempts):
            wait = self.next_request - time.monotonic()
            if wait > 60:
                raise Cooldown
            if wait > 0:
                time.sleep(wait)
            try:
                request = urllib.request.Request(url, headers={'User-Agent': 'TeamMutumStats/2.0'})
                with urllib.request.urlopen(request, timeout=self.timeout) as response:
                    raw = response.read(1024 * 1024 + 1)
                    if not raw.strip() or len(raw) > 1024 * 1024:
                        raise ValueError('Resposta vazia ou grande demais')
                    return raw
            except (urllib.error.URLError, TimeoutError) as error:
                status = getattr(error, 'code', None)
                if status is not None and status not in {429, 500, 502, 503, 504}:
                    raise
                delay = max(self.interval, 2 ** attempt + random.uniform(0, 1))
                if status is not None:
                    delay = max(delay, retry_after(error.headers))
                self.next_request = time.monotonic() + delay
                if attempt + 1 == self.attempts or delay > 60:
                    raise
            finally:
                self.next_request = max(self.next_request, time.monotonic() + self.interval)

    def profile(self, sid):
        url = f'https://steamcommunity.com/profiles/{sid}/'
        root = ET.fromstring(self.request(url + '?xml=1'))
        if root.findtext('steamID64') != sid:
            raise ValueError('Steam ID diferente do solicitado')
        privacy = root.findtext('privacyState')
        if privacy in {'private', 'friendsonly'}:
            return 'perfil_privado', {}
        if privacy != 'public':
            return 'dados_indisponiveis', {}

        name = (root.findtext('steamID') or '').strip()
        avatar = urlsplit(root.findtext('avatarFull') or '')
        fields = {}
        if name:
            fields['apelido_atual'] = name
        if avatar.scheme == 'https' and avatar.netloc in {
            'avatars.steamstatic.com', 'avatars.akamai.steamstatic.com',
            'avatars.cloudflare.steamstatic.com', 'cdn.cloudflare.steamstatic.com',
            'steamcdn-a.akamaihd.net',
        }:
            fields['steam_avatar'] = avatar.geturl()

        for game in root.findall('./mostPlayedGames/mostPlayedGame'):
            if (game.findtext('gameLink') or '').rstrip('/').endswith('/app/730'):
                raw = game.findtext('hoursOnRecord') or ''
                if re.fullmatch(r'[0-9,]+(?:\.[0-9]+)?', raw):
                    hours = float(raw.replace(',', ''))
                    if math.isfinite(hours) and hours >= 0:
                        fields['horas'] = hours
                break
        try:
            html = self.request(url).decode('utf-8')
            level = re.search(r'friendPlayerLevelNum">([0-9]+)</span>', html)
            if level:
                fields['steam_nivel'] = int(level[1])
        except (OSError, ValueError, Cooldown):
            print('Steam: nível indisponível; valor anterior preservado.')
        return ('atualizado' if fields else 'dados_indisponiveis'), fields


def collect(steam, roster):
    counts = {}
    for player in roster:
        try:
            status, fields = steam.profile(player['steam_id'])
        except (OSError, ValueError, ET.ParseError, Cooldown) as error:
            code = getattr(error, 'code', None)
            status = 'nao_consultado' if isinstance(error, Cooldown) else {403: 'acesso_negado', 404: 'dados_indisponiveis',
                      429: 'limite_de_requisicoes'}.get(code, 'falha_temporaria')
            print(f"Steam {player['steam_id']}: {status} ({code or type(error).__name__})")
            fields = {}
        counts[status] = counts.get(status, 0) + 1
        if 'horas' in fields:
            player['estatisticas_verificadas']['horas_acumuladas_app_730'] = fields.pop('horas')
        player.update(fields)
    return counts


def read_json(path):
    return json.loads(path.read_text(encoding='utf-8'))


def write_json(path, value):
    with NamedTemporaryFile(mode='w', dir=path.parent, encoding='utf-8', delete=False) as temp:
        json.dump(value, temp, ensure_ascii=False, indent=2, allow_nan=False)
        temp.write('\n')
    Path(temp.name).replace(path)


def main():
    path = Path('estatisticas.json')
    metadata_path = Path('sincronizacao.json')
    snapshot = read_json(path)
    previous = json.dumps(snapshot)
    metadata = read_json(metadata_path)
    started = utc_now()
    counts = collect(Steam(timeout=float(os.getenv('STEAM_TIMEOUT', '12'))), snapshot['jogadores'])
    successes = counts.get('atualizado', 0)
    if json.dumps(snapshot) != previous:
        snapshot['ultima_atualizacao_perfis'] = utc_now()
        write_json(path, snapshot)
    state = metadata['steam']
    state.update(ultima_tentativa=started, resultados=counts,
                 jogadores_consultados=sum(counts.values()) - counts.get('nao_consultado', 0))
    if successes:
        state['ultimo_sucesso'] = utc_now()
    write_json(metadata_path, metadata)
    print(f'Steam: {counts}')


if __name__ == '__main__':
    main()
