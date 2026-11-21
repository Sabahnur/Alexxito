import json, sys, hashlib, os, shutil, zipfile
src, out = sys.argv[1], sys.argv[2]
p = json.load(open(os.path.join(src, 'project.json')))
T = {t['name']: t for t in p['targets']}
n = [0]
def nid():
    n[0] += 1; return f'fix{n[0]}'
def find(B, prefix):
    m = [k for k in B if k.startswith(prefix)]
    assert len(m) == 1, (prefix, m); return m[0]
def descendants(B, i):
    out, st = [], [i]
    while st:
        k = st.pop()
        if k is None or k in out: continue
        out.append(k); b = B[k]
        st.append(b['next'])
        for v in b['inputs'].values():
            for x in v[1:]:
                if isinstance(x, str): st.append(x)
    return out
def remove_from_stack(B, i):
    b = B[i]; par, nxt = b['parent'], b['next']
    if nxt: B[nxt]['parent'] = par
    pb = B[par]
    if pb['next'] == i: pb['next'] = nxt
    else:
        for k, v in pb['inputs'].items():
            if v[1] == i: v[1] = nxt
    b['next'] = None
    for k in descendants(B, i): del B[k]
def insert_after(B, after, blocks):
    """blocks: list of (id, dict) to insert in sequence after block `after`."""
    nxt = B[after]['next']; prev = after
    for k, blk in blocks:
        blk.update(parent=prev, next=None, shadow=False, topLevel=False)
        B[k] = blk; B[prev]['next'] = k; prev = k
    B[prev]['next'] = nxt
    if nxt: B[nxt]['parent'] = prev
def gotoxy(x, y): return nid(), {'opcode': 'motion_gotoxy', 'inputs': {'X': [1, [4, str(x)]], 'Y': [1, [4, str(y)]]}, 'fields': {}}
def point(d): return nid(), {'opcode': 'motion_pointindirection', 'inputs': {'DIRECTION': [1, [8, str(d)]]}, 'fields': {}}

# ---------- Sprite1 (comida)
B = T['Sprite1']['blocks']
# 1) quitar el guion de movimiento copiado de Pac-Man (movía el sprite mientras creaba la comida)
hat = find(B, 'iK4?40'); assert B[hat]['opcode'] == 'event_whenflagclicked'
for k in descendants(B, hat): del B[k]
# 2) "Crear comida" sin refrescar pantalla: los puntos aparecen al instante y bien alineados
for b in B.values():
    if b['opcode'] in ('procedures_prototype', 'procedures_call'): b['mutation']['warp'] = 'true'
# 3) la comida suma el punto al comérsela (antes Pac-Man sumaba mientras tocaba verde)
dele = find(B, '}Z}L]W'); assert B[dele]['opcode'] == 'control_delete_this_clone'
pts_id = next(i for i, (nme, _) in p['targets'][0]['variables'].items() if nme == 'Puntos')
k = nid()
blk = {'opcode': 'data_changevariableby', 'inputs': {'VALUE': [1, [4, '1']]}, 'fields': {'VARIABLE': ['Puntos', pts_id]},
       'parent': B[dele]['parent'], 'next': dele, 'shadow': False, 'topLevel': False}
par = B[dele]['parent']; B[par]['inputs']['SUBSTACK'][1] = k; B[dele]['parent'] = k; B[k] = blk
# 4) el disfraz de la comida tenía un círculo morado (#9966ff, mismo color que los muros):
#    Pac-Man lo tomaba por pared. Se pinta amarillo.
c = T['Sprite1']['costumes'][0]
svg = open(os.path.join(src, c['md5ext']), 'rb').read()
assert svg.count(b'#9966ff') == 1
svg = svg.replace(b'#9966ff', b'#ffdd55')
h = hashlib.md5(svg).hexdigest()
c['assetId'], c['md5ext'] = h, h + '.svg'
open(os.path.join(src, c['md5ext']), 'wb').write(svg)

# ---------- Sprite3 (Pac-Man)
B = T['Sprite3']['blocks']
main = find(B, '`%RHpy')
# 5) empezar siempre en la esquina mirando a la derecha (antes empezaba pegado a un fantasma)
insert_after(B, main, [gotoxy(-219, 158), point(90)])
# 6) muro: en vez de teletransportar al inicio, retroceder (se para en la pared)
g = find(B, 'X}mVdu'); assert B[g]['opcode'] == 'motion_gotoxy'
B[g]['opcode'] = 'motion_movesteps'; B[g]['inputs'] = {'STEPS': [1, [4, '-4']]}
# 7) quitar suma por tocar verde (ahora la suma la comida)
remove_from_stack(B, find(B, '|2!{Dk'))
# 8) tecla 'a' -> 'flecha abajo'
ka = find(B, 'DAo_Y^'); menu = B[ka]['inputs']['CONDITION'][1]
menu = B[menu]['inputs']['KEY_OPTION'][1]
assert B[menu]['fields']['KEY_OPTION'][0] == 'a'; B[menu]['fields']['KEY_OPTION'][0] = 'down arrow'
# 9) al chocar con un fantasma: quitar vida y volver al inicio (antes perdía las 3 vidas de golpe)
for pref in ('pbDF}X', 'x!,@t4', 'DXbAN}'):
    i = find(B, pref); assert B[i]['opcode'] == 'data_changevariableby'
    insert_after(B, i, [gotoxy(-219, 158), point(90)])
# Pac-Man: girar solo izquierda/derecha para que no se vea boca abajo
T['Sprite3']['rotationStyle'] = 'left-right'

json.dump(p, open(os.path.join(src, 'project.json'), 'w'), ensure_ascii=False)
used = {c['md5ext'] for t in p['targets'] for c in t['costumes']} | {s['md5ext'] for t in p['targets'] for s in t['sounds']}
with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
    z.write(os.path.join(src, 'project.json'), 'project.json')
    for f in used: z.write(os.path.join(src, f), f)
print('ok', out)
