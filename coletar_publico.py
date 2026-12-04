import concurrent.futures
import datetime as dt
import json
import os
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path


def request(url, key=None):
    headers = {'User-Agent': 'TeamMutumStats/1.0'}
    if key:
        headers['Authorization'] = 'Bearer ' + key
    with urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=12) as response:
        return response.read()


def steam(player):
    sid = player['steam_id']
    root = ET.fromstring(request(f'https://steamcommunity.com/profiles/{sid}/?xml=1'))
    if root.findtext('steamID64') != sid:
        raise ValueError('Steam ID diferente do solicitado')
    profile = {'apelido': root.findtext('steamID'), 'privado': root.findtext('privacyState') != 'public', 'horas': None}
    for game in root.findall('./mostPlayedGames/mostPlayedGame'):
        if (game.findtext('gameLink') or '').rstrip('/').endswith('/app/730'):
            raw = game.findtext('hoursOnRecord')
            if raw:
                profile['horas'] = float(raw.replace(',', ''))
            break
    return profile


def faceit(player, key):
    endpoint = 'https://open.faceit.com/data/v4'
    try:
        query = urllib.parse.urlencode({'game':'cs2', 'game_player_id':player['steam_id']})
        profile = json.loads(request(f'{endpoint}/players?{query}', key))
    except urllib.error.HTTPError as error:
        if error.code == 404:
            return None
        raise
    game = profile.get('games', {}).get('cs2', {})
    if str(game.get('game_player_id')) != player['steam_id']:
        return None
    return game.get('faceit_elo')


def probe(player, key):
    sid=player['steam_id']; result={}; errors=[]
    for provider, call in [('Steam',lambda: steam(player)), *([('FACEIT',lambda: faceit(player,key))] if key else [])]:
        try:
            result[provider]=call()
        except (ValueError,OSError,ET.ParseError) as error:
            errors.append((provider,type(error).__name__,getattr(error,'code','')))
    return sid,result,errors


base = Path('estatisticas.json')
snapshot=json.loads(base.read_text(encoding='utf-8'))
players={p['steam_id']:p for p in snapshot['jogadores']}
with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
    probes=list(pool.map(lambda p:probe(p,os.environ.get('FACEIT_API_KEY')),players.values()))

changed=False
success=0
for sid,result,errors in probes:
    for provider, error, code in errors:
        print(f'{sid} {provider}: {error} {code}')
    p=players[sid]; stats=p['estatisticas_verificadas']
    if 'Steam' in result:
        success+=1
        identity=result['Steam']
        if identity['apelido'] and p['apelido_atual']!=identity['apelido']:
            p['apelido_atual']=identity['apelido']; changed=True
        if identity['horas'] is not None or identity['privado']:
            if stats['horas_acumuladas_app_730']!=identity['horas']:
                stats['horas_acumuladas_app_730']=identity['horas']; changed=True
    if result.get('FACEIT') is not None and stats['faceit_elo']!=result['FACEIT']:
        stats['faceit_elo']=result['FACEIT']; changed=True
if changed or 'ultima_atualizacao_perfis' not in snapshot and success:
    snapshot['ultima_atualizacao_perfis']=dt.datetime.now(dt.timezone.utc).isoformat(timespec='seconds')
    base.write_text(json.dumps(snapshot,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print(f'Steam: {success}/{len(players)} perfis consultados. FACEIT: {"configurado" if os.environ.get("FACEIT_API_KEY") else "sem chave de API"}.')
if not success and not any('FACEIT' in r for _,r,_ in probes):
    raise SystemExit('Nenhuma fonte respondeu com dados verificáveis.')
