#!/usr/bin/env python3
"""Genera 'dona_mora.sb3': un juego de laberinto estilo "come-puntos" para Scratch 3.

Personaje original: Doña Mora (una mora con hoja), perseguida por cuatro nubes de tormenta.
Ejecutar:  python3 generar_dona_mora.py   -> crea dona_mora.sb3 junto a este script.
"""
import hashlib, io, json, math, os, struct, wave, zipfile

# ----------------------------------------------------------------- laberinto
PLANO = [
    "###################",
    "#........#........#",
    "#o##.###.#.###.##o#",
    "#.................#",
    "#.##.#.#####.#.##.#",
    "#....#...#...#....#",
    "####.###.#.###.####",
    "####.#.......#.####",
    "####.#.##-##.#.####",
    "####...#___#...####",
    "####.#.#####.#.####",
    "####.#.......#.####",
    "####.#.#####.#.####",
    "#........#........#",
    "#.##.###.#.###.##.#",
    "#o.#.....P.....#.o#",
    "##.#.#.#####.#.#.##",
    "#....#...#...#....#",
    "#.######.#.######.#",
    "#.................#",
    "###################",
]
assert len(PLANO) == 21 and all(len(r) == 19 for r in PLANO)

# ----------------------------------------------------------------- utilidades de bloques
_ctr = [0]
def uid(p="b"):
    _ctr[0] += 1
    return f"{p}{_ctr[0]}"

ASSETS = {}
BROADCASTS = {}
def bid(msg):
    if msg not in BROADCASTS:
        BROADCASTS[msg] = uid("msg")
    return BROADCASTS[msg]

class Target:
    def __init__(self, name, is_stage=False):
        self.name, self.is_stage = name, is_stage
        self.blocks, self.vars, self.lists = {}, {}, {}
        self.costumes, self.sounds = [], []
        self.ny = 0
STAGE = Target("Stage", True)
CUR = None

class R:          # reporter / boolean
    def __init__(self, i): self.id = i
class V:          # variable
    def __init__(self, n): self.name = n
class Sh:         # shadow menu
    def __init__(self, i): self.id = i
class Bc:         # broadcast literal
    def __init__(self, m): self.msg = m

def decl(t, name, val=0):
    t.vars[name] = (uid("var"), val)
def decl_list(t, name, vals):
    t.lists[name] = (uid("list"), vals)
def vid(name):
    for t in (CUR, STAGE):
        if name in t.vars: return t.vars[name][0]
    raise KeyError(name)
def lid(name):
    for t in (CUR, STAGE):
        if name in t.lists: return t.lists[name][0]
    raise KeyError(name)

PRIM = {"NUM": 4, "NUM1": 4, "NUM2": 4, "TIMES": 4, "DURATION": 4, "X": 4, "Y": 4,
        "DX": 4, "DY": 4, "FROM": 4, "TO": 4, "CHANGE": 4, "SIZE": 4, "DEGREES": 4,
        "LETTER": 6, "INDEX": 7, "DIRECTION": 8}
BOOL_OPS = {"operator_and", "operator_or", "operator_not"}

def enc(parent, opcode, key, v):
    B = CUR.blocks
    if key in ("SUBSTACK", "SUBSTACK2"):
        first = seq(v)
        B[first]["parent"] = parent
        return [2, first]
    if key == "CONDITION" or opcode in BOOL_OPS:
        B[v.id]["parent"] = parent
        return [2, v.id]
    if isinstance(v, Sh):
        B[v.id]["parent"] = parent
        return [1, v.id]
    if isinstance(v, Bc):
        return [1, [11, v.msg, bid(v.msg)]]
    ptype = PRIM.get(key, 10)
    if opcode == "data_changevariableby": ptype = 4
    if isinstance(v, R):
        B[v.id]["parent"] = parent
        return [3, v.id, [ptype, "" if ptype == 10 else "0"]]
    if isinstance(v, V):
        return [3, [12, v.name, vid(v.name)], [ptype, "" if ptype == 10 else "0"]]
    return [1, [ptype, str(v)]]

def mk(opcode, inputs=None, fields=None, shadow=False, mutation=None):
    i = uid()
    blk = {"opcode": opcode, "next": None, "parent": None, "inputs": {},
           "fields": fields or {}, "shadow": shadow, "topLevel": False}
    if mutation: blk["mutation"] = mutation
    CUR.blocks[i] = blk
    for k, v in (inputs or {}).items():
        if isinstance(v, list) and len(v) == 0: continue
        blk["inputs"][k] = enc(i, opcode, k, v)
    return i

def seq(ids):
    ids = [x for x in ids if x is not None]
    for a, b in zip(ids, ids[1:]):
        CUR.blocks[a]["next"] = b
        CUR.blocks[b]["parent"] = a
    return ids[0]

def script(hat, *body):
    seq([hat] + list(body))
    blk = CUR.blocks[hat]
    blk["topLevel"] = True
    blk["x"], blk["y"] = 0, CUR.ny
    CUR.ny += 400

# --- reporteres
def op(o, **kw): return R(mk(o, kw))
def add(a, b): return op("operator_add", NUM1=a, NUM2=b)
def sub(a, b): return op("operator_subtract", NUM1=a, NUM2=b)
def mul(a, b): return op("operator_multiply", NUM1=a, NUM2=b)
def div(a, b): return op("operator_divide", NUM1=a, NUM2=b)
def mod(a, b): return op("operator_mod", NUM1=a, NUM2=b)
def rnd(a, b): return op("operator_random", FROM=a, TO=b)
def lt(a, b): return op("operator_lt", OPERAND1=a, OPERAND2=b)
def gt(a, b): return op("operator_gt", OPERAND1=a, OPERAND2=b)
def eq(a, b): return op("operator_equals", OPERAND1=a, OPERAND2=b)
def and_(a, b): return op("operator_and", OPERAND1=a, OPERAND2=b)
def or_(a, b): return op("operator_or", OPERAND1=a, OPERAND2=b)
def not_(a): return op("operator_not", OPERAND=a)
def join(a, b): return op("operator_join", STRING1=a, STRING2=b)
def letter(n, s): return op("operator_letter_of", LETTER=n, STRING=s)
def round_(a): return op("operator_round", NUM=a)
def item(lst, idx): return R(mk("data_itemoflist", {"INDEX": idx}, {"LIST": [lst, lid(lst)]}))
def timer(): return R(mk("sensing_timer"))
def xpos(): return R(mk("motion_xposition"))
def ypos(): return R(mk("motion_yposition"))
def key(k): return R(mk("sensing_keypressed", {"KEY_OPTION": Sh(mk("sensing_keyoptions", fields={"KEY_OPTION": [k, None]}, shadow=True))}))
def touching(n): return R(mk("sensing_touchingobject", {"TOUCHINGOBJECTMENU": Sh(mk("sensing_touchingobjectmenu", fields={"TOUCHINGOBJECTMENU": [n, None]}, shadow=True))}))
def cx(g): return sub(mul(g, 16), 144)   # columna -> x
def cy(g): return sub(168, mul(g, 16))   # fila    -> y

# --- instrucciones
def setv(n, v): return mk("data_setvariableto", {"VALUE": v}, {"VARIABLE": [n, vid(n)]})
def chg(n, v): return mk("data_changevariableby", {"VALUE": v}, {"VARIABLE": [n, vid(n)]})
def addl(lst, v): return mk("data_addtolist", {"ITEM": v}, {"LIST": [lst, lid(lst)]})
def delall(lst): return mk("data_deletealloflist", fields={"LIST": [lst, lid(lst)]})
def repl(lst, i, v): return mk("data_replaceitemoflist", {"INDEX": i, "ITEM": v}, {"LIST": [lst, lid(lst)]})
def repeat(n, body): return mk("control_repeat", {"TIMES": n, "SUBSTACK": body})
def forever(body): return mk("control_forever", {"SUBSTACK": body})
def if_(c, body): return mk("control_if", {"CONDITION": c, "SUBSTACK": body})
def ifelse(c, a, b): return mk("control_if_else", {"CONDITION": c, "SUBSTACK": a, "SUBSTACK2": b})
def wait(s): return mk("control_wait", {"DURATION": s})
def wait_until(c): return mk("control_wait_until", {"CONDITION": c})
def broadcast(m): return mk("event_broadcast", {"BROADCAST_INPUT": Bc(m)})
def broadcast_wait(m): return mk("event_broadcastandwait", {"BROADCAST_INPUT": Bc(m)})
def gotoxy(x, y): return mk("motion_gotoxy", {"X": x, "Y": y})
def chx(v): return mk("motion_changexby", {"DX": v})
def chy(v): return mk("motion_changeyby", {"DY": v})
def point(d): return mk("motion_pointindirection", {"DIRECTION": d})
def turn(d): return mk("motion_turnright", {"DEGREES": d})
def show(): return mk("looks_show")
def hide(): return mk("looks_hide")
def nextcost(): return mk("looks_nextcostume")
def size(v): return mk("looks_setsizeto", {"SIZE": v})
def chsize(v): return mk("looks_changesizeby", {"CHANGE": v})
def front(): return mk("looks_gotofrontback", fields={"FRONT_BACK": ["front", None]})
def back(): return mk("looks_gotofrontback", fields={"FRONT_BACK": ["back", None]})
def costume(c):
    menu = mk("looks_costume", fields={"COSTUME": [c if isinstance(c, str) else "", None]}, shadow=True)
    i = mk("looks_switchcostumeto")
    CUR.blocks[menu]["parent"] = i
    if isinstance(c, R):
        CUR.blocks[c.id]["parent"] = i
        CUR.blocks[i]["inputs"]["COSTUME"] = [3, c.id, menu]
    else:
        CUR.blocks[i]["inputs"]["COSTUME"] = [1, menu]
    return i
def stamp(): return mk("pen_stamp")
def penclear(): return mk("pen_clear")
def clone_self(): return mk("control_create_clone_of", {"CLONE_OPTION": Sh(mk("control_create_clone_of_menu", fields={"CLONE_OPTION": ["_myself_", None]}, shadow=True))})
def delete_clone(): return mk("control_delete_this_clone")
def stop_other(): return mk("control_stop", fields={"STOP_OPTION": ["other scripts in sprite", None]}, mutation={"tagName": "mutation", "children": [], "hasnext": "true"})
def stop_all(): return mk("control_stop", fields={"STOP_OPTION": ["all", None]}, mutation={"tagName": "mutation", "children": [], "hasnext": "false"})
def play(s): return mk("sound_play", {"SOUND_MENU": Sh(mk("sound_sounds_menu", fields={"SOUND_MENU": [s, None]}, shadow=True))})
def call(name): return mk("procedures_call", mutation={"tagName": "mutation", "children": [], "proccode": name, "argumentids": "[]", "warp": "true"})

# --- sombreros
def when_flag(): return mk("event_whenflagclicked")
def when_recv(m): return mk("event_whenbroadcastreceived", fields={"BROADCAST_OPTION": [m, bid(m)]})
def when_clone(): return mk("control_start_as_clone")
def define(name):
    d = mk("procedures_definition")
    p = mk("procedures_prototype", shadow=True, mutation={
        "tagName": "mutation", "children": [], "proccode": name, "argumentids": "[]",
        "argumentnames": "[]", "argumentdefaults": "[]", "warp": "true"})
    CUR.blocks[p]["parent"] = d
    CUR.blocks[d]["inputs"]["custom_block"] = [1, p]
    return d

# ----------------------------------------------------------------- recursos (SVG / WAV)
def add_asset(data, ext):
    h = hashlib.md5(data).hexdigest()
    ASSETS[f"{h}.{ext}"] = data
    return h

def svg_costume(t, name, body, w=16, h=16, cx_=None, cy_=None):
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" '
           f'viewBox="0 0 {w} {h}">{body}</svg>').encode()
    a = add_asset(svg, "svg")
    t.costumes.append({"assetId": a, "name": name, "md5ext": f"{a}.svg", "dataFormat": "svg",
                       "rotationCenterX": w / 2 if cx_ is None else cx_,
                       "rotationCenterY": h / 2 if cy_ is None else cy_})

RATE = 22050
def tone_samples(segs, kind="square"):
    out, ph = [], 0.0
    for f0, f1, dur in segs:
        n = int(RATE * dur)
        for k in range(n):
            f = f0 + (f1 - f0) * k / max(1, n - 1)
            ph += 2 * math.pi * f / RATE
            s = (1.0 if math.sin(ph) >= 0 else -1.0) if kind == "square" else math.sin(ph)
            env = min(1.0, k / 200) * min(1.0, (n - k) / 400)
            out.append(s * env * 0.35)
    return out

def wav_sound(t, name, segs, kind="square"):
    smp = tone_samples(segs, kind)
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(RATE)
        w.writeframes(b"".join(struct.pack("<h", int(s * 32767)) for s in smp))
    a = add_asset(buf.getvalue(), "wav")
    t.sounds.append({"assetId": a, "name": name, "dataFormat": "wav", "format": "",
                     "rate": RATE, "sampleCount": len(smp), "md5ext": f"{a}.wav"})

# ================================================================= ESCENARIO
CUR = STAGE
for n, v in [("Puntos", 0), ("Vidas", 3), ("Nivel", 1), ("estado", "inicio"), ("restantes", 0),
             ("finSusto", 0), ("combo", 200), ("borrarX", 0), ("borrarY", 0),
             ("jugX", 9), ("jugY", 15), ("jugDir", 3)]:
    decl(STAGE, n, v)
decl_list(STAGE, "celdas", [])
decl_list(STAGE, "PLANO", PLANO)
decl_list(STAGE, "DX", [1, 0, -1, 0])          # 1=derecha 2=arriba 3=izquierda 4=abajo
decl_list(STAGE, "DY", [0, -1, 0, 1])
decl_list(STAGE, "ADELANTE", [0, 4, 0, -3])     # personalidad de cada nube
decl_list(STAGE, "RUIDO", [0, 0, 6, 3])

svg_costume(STAGE, "fondo",
    '<rect width="480" height="360" fill="#000"/>'
    '<g font-family="Sans Serif" font-weight="bold" text-anchor="middle">'
    '<text x="436" y="40" font-size="15" fill="#c77dff">DOÑA</text>'
    '<text x="436" y="58" font-size="15" fill="#c77dff">MORA</text>'
    '<text x="436" y="110" font-size="10" fill="#fff">Flechas</text>'
    '<text x="436" y="124" font-size="10" fill="#fff">o WASD</text>'
    '<text x="436" y="168" font-size="9" fill="#ffd8a8">• 10 pts</text>'
    '<text x="436" y="184" font-size="9" fill="#ffb703">● 50 pts</text>'
    '<text x="436" y="214" font-size="8" fill="#aaa">Come la</text>'
    '<text x="436" y="226" font-size="8" fill="#aaa">semilla grande</text>'
    '<text x="436" y="238" font-size="8" fill="#aaa">y persigue</text>'
    '<text x="436" y="250" font-size="8" fill="#aaa">a las nubes</text>'
    '</g>', 480, 360)
wav_sound(STAGE, "nivel", [(523, 523, .12), (659, 659, .12), (784, 784, .12), (1046, 1046, .3)])

script(when_flag(),
    setv("estado", "inicio"), setv("Puntos", 0), setv("Vidas", 3), setv("Nivel", 1),
    setv("finSusto", 0), broadcast("nuevo nivel"))
script(when_recv("nuevo nivel"),
    setv("estado", "pausa"), setv("finSusto", 0),
    broadcast_wait("borrar nubes"), broadcast_wait("preparar tablero"),
    broadcast_wait("colocar"), broadcast("listo"), wait(2),
    broadcast("crear nubes"), setv("estado", "jugando"), broadcast("arrancar"))
script(when_recv("atrapada"),
    broadcast("morir"), wait(2), chg("Vidas", -1),
    ifelse(lt(V("Vidas"), 1), [broadcast("fin del juego")], [
        setv("finSusto", 0), broadcast_wait("colocar"), broadcast("listo"), wait(1.5),
        broadcast("crear nubes"), setv("estado", "jugando"), broadcast("arrancar")]))
script(when_recv("nivel completo"),
    broadcast("borrar nubes"), play("nivel"), wait(2.5), chg("Nivel", 1), broadcast("nuevo nivel"))

# ================================================================= PINCEL (dibuja el laberinto)
PINCEL = Target("Pincel"); CUR = PINCEL
for n in ("f", "c", "car"): decl(PINCEL, n)
svg_costume(PINCEL, "muro", '<rect width="16" height="16" fill="#120d3a"/>'
            '<rect x="1.5" y="1.5" width="13" height="13" rx="3" fill="#3a2a9e" stroke="#7b6cff" stroke-width="1"/>')
svg_costume(PINCEL, "punto", '<circle cx="8" cy="8" r="2" fill="#ffd8a8"/>')
svg_costume(PINCEL, "semilla", '<circle cx="8" cy="8" r="5" fill="#ffb703" stroke="#fff3c4" stroke-width="1"/>')
svg_costume(PINCEL, "vacio", '<rect width="16" height="16" fill="#000"/>')

script(when_flag(), penclear(), costume("muro"), gotoxy(-144, 168), show())
script(define("construir tablero"),
    delall("celdas"), setv("restantes", 0), penclear(), setv("f", 1),
    repeat(21, [
        setv("c", 1),
        repeat(19, [
            setv("car", letter(V("c"), item("PLANO", V("f")))),
            if_(eq(V("car"), "-"), [setv("car", "#")]),
            if_(eq(V("car"), "P"), [setv("car", "_")]),
            addl("celdas", V("car")),
            gotoxy(cx(sub(V("c"), 1)), cy(sub(V("f"), 1))),
            if_(eq(V("car"), "#"), [costume("muro"), stamp()]),
            if_(eq(V("car"), "."), [costume("punto"), stamp(), chg("restantes", 1)]),
            if_(eq(V("car"), "o"), [costume("semilla"), stamp(), chg("restantes", 1)]),
            chg("c", 1)]),
        chg("f", 1)]),
    costume("muro"), gotoxy(-144, 168))
script(when_recv("preparar tablero"), call("construir tablero"))
script(when_recv("borrar"),
    gotoxy(V("borrarX"), V("borrarY")), costume("vacio"), stamp(),
    costume("muro"), gotoxy(-144, 168))

# ================================================================= NUBE (enemigos, como clones)
NUBE = Target("Nube"); CUR = NUBE
for n in ("id", "gx", "gy", "dir", "mejor", "mejorDir", "d", "nx", "ny", "dist", "objX", "objY",
          "pasos", "enCasa", "vulnerable", "opuesto", "invertir"):
    decl(NUBE, n)
def nube_svg(color, borde):
    return (f'<path d="M3.5 13 Q0.8 13 1 10.2 Q1.2 7.6 3.8 7.6 Q4.4 3 8.2 3 Q12 3 12.4 7 '
            f'Q15.2 7.2 15 10.3 Q14.8 13 12.3 13 Z" fill="{color}" stroke="{borde}" stroke-width="1"/>'
            '<path d="M7.5 13 L6.2 15.6 L8.2 14.4 L7.6 16" stroke="#ffe066" stroke-width="1" fill="none"/>')
OJOS = ('<circle cx="6" cy="8.6" r="1.7" fill="#fff"/><circle cx="10.4" cy="8.6" r="1.7" fill="#fff"/>'
        '<circle cx="6.4" cy="8.8" r="0.8" fill="#000"/><circle cx="10.8" cy="8.8" r="0.8" fill="#000"/>')
for i, (col, bor) in enumerate([("#e84a5f", "#8f1d2c"), ("#5b8def", "#1f4fb8"),
                                ("#2ec4b6", "#147a70"), ("#f4a259", "#a45a17")], 1):
    svg_costume(NUBE, f"nube{i}", nube_svg(col, bor) + OJOS)
SUSTO = ('<circle cx="6" cy="8" r="1" fill="#fff"/><circle cx="10.4" cy="8" r="1" fill="#fff"/>'
         '<path d="M4.5 11.2 L6 10.2 L7.5 11.2 L9 10.2 L10.5 11.2 L12 10.2" stroke="{m}" stroke-width="0.8" fill="none"/>')
svg_costume(NUBE, "asustada", nube_svg("#2b2d9e", "#14155a") + SUSTO.format(m="#fff"))
svg_costume(NUBE, "asustada2", nube_svg("#f1f1f1", "#999") + SUSTO.format(m="#e84a5f").replace('fill="#fff"', 'fill="#e84a5f"'))
svg_costume(NUBE, "ojos", OJOS)
wav_sound(NUBE, "zas", [(400, 1600, .25)])

script(when_flag(), hide())
script(when_recv("crear nubes"),
    hide(), gotoxy(0, 24), setv("enCasa", 0), setv("invertir", 0), setv("vulnerable", 0),
    setv("id", 1), repeat(4, [clone_self(), chg("id", 1)]))
for m in ("borrar nubes", "morir", "fin del juego"):
    script(when_recv(m), delete_clone())
script(when_recv("poder"),
    if_(eq(V("enCasa"), 0), [setv("vulnerable", 1), setv("invertir", 1)]))

script(define("aspecto"),
    if_(and_(eq(V("vulnerable"), 1), gt(timer(), V("finSusto"))), [setv("vulnerable", 0)]),
    ifelse(eq(V("vulnerable"), 1), [
        ifelse(and_(lt(sub(V("finSusto"), timer()), 2), eq(mod(round_(mul(timer(), 5)), 2), 0)),
               [costume("asustada2")], [costume("asustada")])],
        [costume(join("nube", V("id")))]))

script(define("elegir direccion"),
    setv("opuesto", add(mod(add(V("dir"), 1), 4), 1)),
    ifelse(eq(V("invertir"), 1), [setv("invertir", 0), setv("dir", V("opuesto"))], [
        setv("objX", add(add(V("jugX"), mul(item("DX", V("jugDir")), item("ADELANTE", V("id")))),
                         rnd(sub(0, item("RUIDO", V("id"))), item("RUIDO", V("id"))))),
        setv("objY", add(add(V("jugY"), mul(item("DY", V("jugDir")), item("ADELANTE", V("id")))),
                         rnd(sub(0, item("RUIDO", V("id"))), item("RUIDO", V("id"))))),
        setv("mejor", 100000), setv("mejorDir", 0), setv("d", 1),
        repeat(4, [
            if_(not_(eq(V("d"), V("opuesto"))), [
                setv("nx", add(V("gx"), item("DX", V("d")))),
                setv("ny", add(V("gy"), item("DY", V("d")))),
                if_(not_(eq(item("celdas", add(add(mul(V("ny"), 19), V("nx")), 1)), "#")), [
                    ifelse(eq(V("vulnerable"), 1), [setv("dist", rnd(1, 100))], [
                        setv("dist", add(mul(sub(V("nx"), V("objX")), sub(V("nx"), V("objX"))),
                                         mul(sub(V("ny"), V("objY")), sub(V("ny"), V("objY")))))]),
                    if_(lt(V("dist"), V("mejor")), [setv("mejor", V("dist")), setv("mejorDir", V("d"))])])]),
            chg("d", 1)]),
        if_(eq(V("mejorDir"), 0), [setv("mejorDir", V("opuesto"))]),
        setv("dir", V("mejorDir"))]))

script(when_clone(),
    setv("vulnerable", 0), setv("invertir", 0),
    ifelse(eq(V("enCasa"), 1),
        [gotoxy(0, 24), costume("ojos"), show(), wait(3), setv("enCasa", 0)],
        [if_(gt(V("id"), 1), [gotoxy(cx(add(V("id"), 6)), 24), costume(join("nube", V("id"))),
                              show(), wait(mul(sub(V("id"), 1), 2.5))])]),
    setv("gx", 9), setv("gy", 7), setv("dir", add(mul(rnd(0, 1), 2), 1)),
    gotoxy(cx(V("gx")), cy(V("gy"))), costume(join("nube", V("id"))), show(),
    forever([
        wait_until(eq(V("estado"), "jugando")),
        call("elegir direccion"),
        ifelse(eq(V("vulnerable"), 1), [setv("pasos", 9)],
               [setv("pasos", sub(7, V("Nivel"))), if_(lt(V("pasos"), 4), [setv("pasos", 4)])]),
        repeat(V("pasos"), [
            chx(div(mul(item("DX", V("dir")), 16), V("pasos"))),
            chy(div(mul(item("DY", V("dir")), -16), V("pasos"))),
            call("aspecto")]),
        chg("gx", item("DX", V("dir"))), chg("gy", item("DY", V("dir"))),
        gotoxy(cx(V("gx")), cy(V("gy")))]))

script(when_clone(),
    forever([
        if_(and_(and_(touching("Mora"), eq(V("estado"), "jugando")), eq(V("enCasa"), 0)), [
            ifelse(eq(V("vulnerable"), 1),
                [chg("Puntos", V("combo")), chg("combo", V("combo")), play("zas"),
                 setv("enCasa", 1), clone_self(), delete_clone()],
                [setv("estado", "pausa"), broadcast("atrapada")])])]))

# ================================================================= MORA (protagonista)
MORA = Target("Mora"); CUR = MORA
for n in ("gx", "gy", "dir", "sigDir", "k", "libre", "idx", "cel", "dur"): decl(MORA, n)
CUERPO = ('<circle cx="8" cy="8.6" r="6.8" fill="#8e3fc4" stroke="#4b1670" stroke-width="1"/>'
          '<circle cx="4.5" cy="9" r="1.2" fill="#b06ae0"/><circle cx="6" cy="12.3" r="1.1" fill="#b06ae0"/>'
          '<circle cx="4.3" cy="5.8" r="1" fill="#b06ae0"/>'
          '<path d="M7.5 2.4 Q10.5 0.3 14 1.5 Q11.5 3.6 7.5 2.4 Z" fill="#3ecf5a" stroke="#1d7a30" stroke-width="0.5"/>'
          '<circle cx="10.3" cy="6.6" r="1.9" fill="#fff"/><circle cx="11" cy="6.7" r="0.95" fill="#000"/>'
          '<path d="M9 5 L11.8 4.3" stroke="#000" stroke-width="0.6"/>')
svg_costume(MORA, "mora1", CUERPO + '<path d="M9.2 10.6 Q11.8 12.6 14 10.2" stroke="#2b0640" stroke-width="1" fill="none"/>')
svg_costume(MORA, "mora2", CUERPO + '<ellipse cx="11.8" cy="11" rx="2.1" ry="1.7" fill="#5a0d22" stroke="#2b0640" stroke-width="0.6"/>')
wav_sound(MORA, "comer", [(330, 660, .06)])
wav_sound(MORA, "poder", [(200, 1200, .45)], "sine")
wav_sound(MORA, "perder", [(900, 600, .4), (600, 120, .8)])

script(when_flag(), hide())
script(define("leer teclas"),
    if_(or_(key("right arrow"), key("d")), [setv("sigDir", 1)]),
    if_(or_(key("up arrow"), key("w")), [setv("sigDir", 2)]),
    if_(or_(key("left arrow"), key("a")), [setv("sigDir", 3)]),
    if_(or_(key("down arrow"), key("s")), [setv("sigDir", 4)]))
script(define("probar"),
    setv("libre", 0),
    if_(not_(eq(item("celdas", add(add(mul(add(V("gy"), item("DY", V("k"))), 19),
                                        add(V("gx"), item("DX", V("k")))), 1)), "#")),
        [setv("libre", 1)]))
script(define("comer"),
    setv("idx", add(add(mul(V("gy"), 19), V("gx")), 1)),
    setv("cel", item("celdas", V("idx"))),
    if_(eq(V("cel"), "."), [
        repl("celdas", V("idx"), "_"), chg("Puntos", 10), chg("restantes", -1),
        setv("borrarX", xpos()), setv("borrarY", ypos()), broadcast("borrar"), play("comer")]),
    if_(eq(V("cel"), "o"), [
        repl("celdas", V("idx"), "_"), chg("Puntos", 50), chg("restantes", -1),
        setv("borrarX", xpos()), setv("borrarY", ypos()), broadcast("borrar"),
        setv("dur", sub(9, V("Nivel"))), if_(lt(V("dur"), 3), [setv("dur", 3)]),
        setv("finSusto", add(timer(), V("dur"))), setv("combo", 200),
        broadcast("poder"), play("poder")]),
    if_(and_(eq(V("restantes"), 0), eq(V("estado"), "jugando")),
        [setv("estado", "pausa"), broadcast("nivel completo")]))
script(when_recv("colocar"),
    stop_other(), size(100), setv("gx", 9), setv("gy", 15), setv("dir", 3), setv("sigDir", 3),
    point(-90), gotoxy(cx(V("gx")), cy(V("gy"))),
    setv("jugX", V("gx")), setv("jugY", V("gy")), setv("jugDir", V("dir")),
    costume("mora1"), show(), front())
script(when_recv("arrancar"),
    forever([
        call("leer teclas"),
        setv("k", V("sigDir")), call("probar"),
        if_(eq(V("libre"), 1), [setv("dir", V("sigDir"))]),
        setv("k", V("dir")), call("probar"),
        ifelse(eq(V("libre"), 1), [
            if_(eq(V("dir"), 1), [point(90)]), if_(eq(V("dir"), 3), [point(-90)]),
            repeat(4, [chx(mul(item("DX", V("dir")), 4)), chy(mul(item("DY", V("dir")), -4)),
                       nextcost(), call("leer teclas")]),
            chg("gx", item("DX", V("dir"))), chg("gy", item("DY", V("dir"))),
            gotoxy(cx(V("gx")), cy(V("gy"))),
            setv("jugX", V("gx")), setv("jugY", V("gy")), setv("jugDir", V("dir")),
            call("comer")],
            [costume("mora1"), wait(0)])]))
script(when_recv("morir"),
    stop_other(), play("perder"), repeat(12, [turn(30), chsize(-8)]), hide(), size(100))
script(when_recv("nivel completo"), stop_other(), costume("mora1"))

# ================================================================= CARTEL (mensajes)
CARTEL = Target("Cartel"); CUR = CARTEL
svg_costume(CARTEL, "listo", '<text x="60" y="15" text-anchor="middle" font-family="Sans Serif" '
            'font-weight="bold" font-size="15" fill="#ffe066">¡LISTA!</text>', 120, 20)
svg_costume(CARTEL, "nivel", '<rect width="200" height="22" rx="5" fill="#000" opacity="0.8"/>'
            '<text x="100" y="16" text-anchor="middle" font-family="Sans Serif" font-weight="bold" '
            'font-size="14" fill="#7CFC00">¡NIVEL SUPERADO!</text>', 200, 22)
svg_costume(CARTEL, "fin", '<rect width="260" height="70" rx="10" fill="#000" stroke="#c77dff" stroke-width="3" opacity="0.92"/>'
            '<text x="130" y="32" text-anchor="middle" font-family="Sans Serif" font-weight="bold" '
            'font-size="22" fill="#ff5d73">FIN DEL JUEGO</text>'
            '<text x="130" y="54" text-anchor="middle" font-family="Sans Serif" font-size="12" '
            'fill="#fff">Pulsa la bandera verde para jugar otra vez</text>', 260, 70)
script(when_flag(), hide())
script(when_recv("listo"), costume("listo"), gotoxy(0, -8), front(), show(), wait(1.8), hide())
script(when_recv("nivel completo"), costume("nivel"), gotoxy(0, -8), front(), show(), wait(2.4), hide())
script(when_recv("fin del juego"), costume("fin"), gotoxy(0, 0), front(), show(), stop_all())

# ================================================================= ensamblado
def target_json(t, layer, **extra):
    d = {"isStage": t.is_stage, "name": t.name,
         "variables": {i: [n, v] for n, (i, v) in t.vars.items()},
         "lists": {i: [n, v] for n, (i, v) in t.lists.items()},
         "broadcasts": {i: m for m, i in BROADCASTS.items()} if t.is_stage else {},
         "blocks": t.blocks, "comments": {}, "currentCostume": 0,
         "costumes": t.costumes, "sounds": t.sounds, "volume": 100, "layerOrder": layer}
    d.update(extra)
    return d

sprite = dict(visible=False, x=0, y=0, size=100, direction=90, draggable=False, rotationStyle="all around")
targets = [
    target_json(STAGE, 0, tempo=60, videoTransparency=50, videoState="on", textToSpeechLanguage=None),
    target_json(PINCEL, 1, **{**sprite, "visible": True, "x": -144, "y": 168}),
    target_json(NUBE, 2, **{**sprite, "y": 24}),
    target_json(MORA, 3, **{**sprite, "y": -72, "direction": -90, "rotationStyle": "left-right"}),
    target_json(CARTEL, 4, **{**sprite, "y": -8}),
]
monitors = [{"id": STAGE.vars[n][0], "mode": "default", "opcode": "data_variable",
             "params": {"VARIABLE": n}, "spriteName": None, "value": v, "width": 0, "height": 0,
             "x": 5, "y": y, "visible": True, "sliderMin": 0, "sliderMax": 100, "isDiscrete": True}
            for n, v, y in [("Puntos", 0, 5), ("Vidas", 3, 33), ("Nivel", 1, 61)]]
project = {"targets": targets, "monitors": monitors, "extensions": ["pen"],
           "meta": {"semver": "3.0.0", "vm": "0.2.0", "agent": "generar_dona_mora.py"}}

out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "dona_mora.sb3")
with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
    z.writestr("project.json", json.dumps(project, ensure_ascii=False))
    for name, data in ASSETS.items():
        z.writestr(name, data)
print("Creado:", out, "bloques:", sum(len(t["blocks"]) for t in targets))
