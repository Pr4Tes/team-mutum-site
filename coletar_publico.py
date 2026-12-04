import concurrent.futures
import datetime as dt
import json
import os
import re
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
    profile['avatar'] = root.findtext('avatarFull') if not profile['privado'] else None
    profile['nivel'] = None
    if not profile['privado']:
        try:
            html = request(f'https://steamcommunity.com/profiles/{sid}/').decode('utf-8')
            level = re.search(r'persona_name persona_level[^>]*>\s*Level\s*<div[^>]*>\s*<span class="friendPlayerLevelNum">([0-9]+)</span>', html)
            if level:
                profile['nivel'] = int(level[1])
        except (OSError, UnicodeError):
            pass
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
    return profile['player_id'], game.get('faceit_elo')


def faceit_matches(player_id, sid, key, offsets):
    endpoint = 'https://open.faceit.com/data/v4'
    for offset in offsets:
        query = urllib.parse.urlencode({'limit': 100, 'offset': offset})
        page = json.loads(request(f'{endpoint}/players/{player_id}/games/cs2/stats?{query}', key))
        items = page['items']
        for item in items:
            stats = item['stats']
            match_id = stats.get('Match Id')
            timestamp = stats.get('Match Finished At')
            map_name = stats.get('Map')
            score = str(stats.get('Score', '')).split(' / ')
            if not (match_id and timestamp and map_name and len(score) == 2 and all(x.isdigit() for x in score)):
                continue
            # Score is reported in match order. Use the player's result to orient it.
            first, second = sorted(map(int, score))
            result = 'T' if first == second else {'1':'W','0':'L'}.get(str(stats.get('Result')))
            if result is None:
                continue
            ours, theirs = (second, first) if result == 'W' else (first, second)
            date = dt.datetime.fromtimestamp(int(timestamp) / 1000, dt.timezone(dt.timedelta(hours=-4))).date()
            def number(field):
                value = stats.get(field)
                return float(value) if value not in (None, '') else None
            yield dict(external_match_id=match_id, steam_id=sid, data=date.isoformat(),
                       precisao_data='oficial', mapa=map_name.removeprefix('de_').upper(),
                       modalidade='FACEIT', resultado=result, placar=f'{result}{ours}:{theirs}',
                       rounds=ours+theirs, kills=number('Kills'), deaths=number('Deaths'),
                       assists=number('Assists'), first_kills=number('First Kills'),
                       adr_fonte=number('ADR'), fonte='FACEIT')
        if len(items) < 100:
            break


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

match_path=Path('partidas.json')
match_rows=json.loads(match_path.read_text(encoding='utf-8'))
faceit_ids={(row['steam_id'],row.get('external_match_id')) for row in match_rows if row['fonte']=='FACEIT'}
faceit_added=[]
key=os.environ.get('FACEIT_API_KEY')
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
        for field in ('avatar', 'nivel'):
            if identity[field] is not None or identity['privado']:
                if p.get('steam_'+field) != identity[field]:
                    p['steam_'+field]=identity[field]; changed=True
        if identity['horas'] is not None or identity['privado']:
            if stats['horas_acumuladas_app_730']!=identity['horas']:
                stats['horas_acumuladas_app_730']=identity['horas']; changed=True
    if result.get('FACEIT') is not None:
        player_id, elo=result['FACEIT']
        if stats['faceit_elo']!=elo:
            stats['faceit_elo']=elo; changed=True
        offsets=(0,) if any(existing_sid==sid for existing_sid,_ in faceit_ids) else (0,100,200)
        try:
            incoming=list(faceit_matches(player_id,sid,key,offsets))
        except (OSError,ValueError,KeyError,TypeError) as error:
            print(f'{sid} FACEIT partidas: {type(error).__name__} {getattr(error,"code","")}')
            continue
        for row in incoming:
            identity=(sid,row['external_match_id'])
            if identity not in faceit_ids:
                faceit_added.append(row)
                faceit_ids.add(identity)
if faceit_added:
    with_updates=sorted([*match_rows,*faceit_added],key=lambda r:r['data'],reverse=True)
    match_path.write_text(json.dumps(with_updates,ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf-8')
print(f'FACEIT: {len(faceit_added)} novos registros de partida.')
if changed or 'ultima_atualizacao_perfis' not in snapshot and success:
    snapshot['ultima_atualizacao_perfis']=dt.datetime.now(dt.timezone.utc).isoformat(timespec='seconds')
    base.write_text(json.dumps(snapshot,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print(f'Steam: {success}/{len(players)} perfis consultados. FACEIT: {"configurado" if os.environ.get("FACEIT_API_KEY") else "sem chave de API"}.')
if not success and not any('FACEIT' in r for _,r,_ in probes):
    raise SystemExit('Nenhuma fonte respondeu com dados verificáveis.')
