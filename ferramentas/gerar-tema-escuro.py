# Uso: python3 ferramentas/gerar-tema-escuro.py  (rode depois de mudar cores no css/estilo.css)
# Gera css/tema-escuro.css a partir do css/estilo.css: troca as cores claras de fundo/borda
# por tons escuros e os textos escuros por tons claros, só quando html[data-tema=escuro].
import re, colorsys, sys
import os
RAIZ = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
SRC = os.path.join(RAIZ, 'css', 'estilo.css')
OUT = os.path.join(RAIZ, 'css', 'tema-escuro.css')
css = re.sub(r'/\*.*?\*/', '', open(SRC).read(), flags=re.S)

def blocos(txt):
    """devolve [(prelude, corpo)] no nível de cima"""
    out, i, n = [], 0, len(txt)
    while i < n:
        j = txt.find('{', i)
        if j < 0: break
        pre = txt[i:j].strip(); prof = 1; k = j + 1
        while k < n and prof:
            if txt[k] == '{': prof += 1
            elif txt[k] == '}': prof -= 1
            k += 1
        out.append((pre, txt[j + 1:k - 1])); i = k
    return out

def hex2rgb(h):
    h = h.lstrip('#')
    if len(h) == 3: h = ''.join(c * 2 for c in h)
    return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))
def rgb2hex(r, g, b): return '#%02X%02X%02X' % tuple(round(max(0, min(1, x)) * 255) for x in (r, g, b))

def escurecer(rgb):  # fundo claro -> fundo escuro
    h, l, s = colorsys.rgb_to_hls(*rgb)
    if l < 0.72: return None
    neutro = s < 0.5 or (s * (1 - abs(2 * l - 1))) < 0.12
    if neutro:  # brancos e azuis bem claros
        return colorsys.hls_to_rgb(0.63, 0.085 + (1 - l) * 0.72, 0.07)
    return colorsys.hls_to_rgb(h, 0.17 + (1 - l) * 0.3, min(s, 0.32))  # selos coloridos claros
def clarear(rgb):  # texto escuro -> texto claro
    h, l, s = colorsys.rgb_to_hls(*rgb)
    if l > 0.55: return None
    if s < 0.2 or (0.58 < h < 0.7 and l < 0.3):  # cinzas e azul-marinho
        return colorsys.hls_to_rgb(0.62, 0.9 - l * 0.35, 0.06)
    return colorsys.hls_to_rgb(h, 0.72, min(1, s))  # azul, verde, vermelho... mais claros

VAR_TXT = {'var(--marinho)': '#ECEEF2', 'var(--texto)': '#ECEEF2', 'var(--azul)': '#9DB2E0', 'var(--marinho2)': '#D5D9E0', 'var(--verde)': '#4CD394', 'var(--vermelho)': '#FF8A92'}
COR = re.compile(r'#[0-9A-Fa-f]{6}\b|#[0-9A-Fa-f]{3}\b|\bwhite\b|rgba?\([^)]*\)')

def troca_cores(valor, modo):
    mudou = False
    def f(m):
        nonlocal mudou
        t = m.group(0)
        if t.startswith('rgb'):
            nums = [float(x) for x in re.findall(r'[\d.]+', t)]
            r, g, b = (x / 255 for x in nums[:3]); a = nums[3] if len(nums) > 3 else 1
            if modo == 'fundo' and a < 0.55: return t  # véus e brilhos sobre o azul ficam
            novo = escurecer((r, g, b)) if modo == 'fundo' else clarear((r, g, b)) if modo == 'texto' else None
            if not novo: return t
            mudou = True; c = [round(x * 255) for x in novo]
            return f'rgba({c[0]},{c[1]},{c[2]},{a})' if len(nums) > 3 else f'rgb({c[0]},{c[1]},{c[2]})'
        rgb = (1, 1, 1) if t == 'white' else hex2rgb(t)
        novo = escurecer(rgb) if modo == 'fundo' else clarear(rgb)
        if not novo: return t
        mudou = True; return rgb2hex(*novo)
    v = COR.sub(f, valor)
    return v if mudou else None

def regras(corpo):
    out = []
    for sel, decls in blocos(corpo):
        if sel.startswith('@'): continue
        novos = []
        for d in decls.split(';'):
            if ':' not in d: continue
            p, v = d.split(':', 1); p = p.strip().lower(); v = v.strip()
            if p in ('color', '-webkit-text-fill-color', 'caret-color', 'fill', 'stroke'):
                if v in VAR_TXT: novos.append(f'{p}:{VAR_TXT[v]}'); continue
                n = troca_cores(v, 'texto')
            elif p.startswith('background') or p.startswith('border') or p.startswith('outline'):
                n = troca_cores(v, 'fundo')
            else: n = None
            if n: novos.append(f'{p}:{n}')
        if novos:
            def pre(x):
                x = x.strip()
                if x.startswith(':root'): return 'html[data-tema=escuro]'
                if x.startswith('html'): return x.replace('html', 'html[data-tema=escuro]', 1)
                return 'html[data-tema=escuro] ' + x
            pref = ','.join(pre(x) for x in sel.split(','))
            out.append(pref + '{' + ';'.join(novos) + '}')
    return out

saida = ['/* TEMA ESCURO — arquivo gerado a partir do estilo.css (cores claras viram escuras).',
         '   Os ajustes feitos à mão ficam no fim, depois de "AJUSTES". */']
for pre, corpo in blocos(css):
    if pre.startswith('@media'):
        r = regras(corpo)
        if r: saida.append(pre + '{\n' + '\n'.join(r) + '\n}')
    elif pre.startswith('@'): continue
    else: saida += regras(pre + '{' + corpo + '}')
MARCA = '/* =================== AJUSTES =================== */\n'
ajustes = open(OUT).read().split(MARCA, 1)[1]  # os ajustes à mão continuam
open(OUT, 'w').write('\n'.join(saida) + '\n\n' + MARCA + ajustes)
print(len(saida), 'regras;', sum(len(x) for x in saida), 'bytes')
