"""Gera os diagramas editoriais do OpenSocial (docs/diagrams/*.svg). Rode: python3 docs/diagrams/generate.py"""
import os, html

OUT = os.path.dirname(os.path.abspath(__file__))
FONT = "'Inter', -apple-system, 'Segoe UI', Roboto, system-ui, sans-serif"

ROLES = {
    'neutral': ('#f1efe8', '#d8d4c4', '#4a4a4a', '#8a8577'),
    'compute': ('#eeedfe', '#b9b5e8', '#3a3560', '#6a63b0'),
    'gate':    ('#e1f4ee', '#9dd3c2', '#1f6a56', '#2f8a72'),
    'outcome': ('#e7f1fb', '#a8c8e8', '#2a5580', '#3a70a8'),
    'meta':    ('#faede7', '#e0b3a0', '#9a4a30', '#b85e40'),
}
BOUNDARY = {'purple': '#8b7fd4', 'green': '#3a9975', 'blue': '#3a6ea8', 'coral': '#b5432a'}
CURVE = {'green': ('#1a9970', 'arrow-green'), 'coral': ('#b5432a', 'arrow-coral'), 'gray': ('#555555', 'arrow-dark')}


def tw(text, size=11):
    """Largura aproximada do texto (sans humanista)."""
    return len(text) * size * 0.56


class Fig:
    def __init__(self, w, h, title):
        self.w, self.h, self.title = w, h, title
        self.bounds, self.arrows, self.blocks, self.labels = [], [], [], []
        self.b = {}

    # ---------- blocos
    def block(self, key, x, y, w, h, role, name, sub=None, pill=False, dashed=False):
        self.b[key] = (x, y, w, h)
        fill, stroke, ink, subc = ROLES[role]
        rx = h / 2 if pill else 10
        cx = x + w / 2
        dash = ' stroke-dasharray="5,4"' if dashed else ''
        s = [f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{rx}" fill="#ffffff"/>',
             f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{rx}" fill="{fill}" stroke="{stroke}" stroke-width="1.25"{dash}/>']
        if sub:
            s.append(f'<text x="{cx}" y="{y + h / 2 - 4}" fill="{ink}" font-size="15" font-weight="500" text-anchor="middle">{html.escape(name)}</text>')
            s.append(f'<text x="{cx}" y="{y + h / 2 + 14}" fill="{subc}" font-size="11" font-weight="500" text-anchor="middle">{html.escape(sub)}</text>')
        else:
            s.append(f'<text x="{cx}" y="{y + h / 2 + 5}" fill="{ink}" font-size="15" font-weight="500" text-anchor="middle">{html.escape(name)}</text>')
        self.blocks += s

    def e(self, key, side, t=0.5):
        """Ponto na borda do bloco: top/bottom/left/right, t = posição ao longo da borda."""
        x, y, w, h = self.b[key]
        return {'top': (x + w * t, y), 'bottom': (x + w * t, y + h),
                'left': (x, y + h * t), 'right': (x + w, y + h * t)}[side]

    # ---------- setas
    def line(self, p1, p2, dashed=False, both=False):
        stroke, marker = ('#7a7a82', 'arrow-dash') if dashed else ('#a8a29a', 'arrow')
        dash = ' stroke-dasharray="5,4"' if dashed else ''
        start = f' marker-start="url(#{marker}-rev)"' if both else ''
        self.arrows.append(f'<line x1="{p1[0]}" y1="{p1[1]}" x2="{p2[0]}" y2="{p2[1]}" stroke="{stroke}" '
                           f'stroke-width="{1.25 if dashed else 1.5}"{dash}{start} marker-end="url(#{marker})"/>')

    def path(self, d, color='gray', dashed=False, width=None):
        if color == 'plain':
            stroke, marker, wd = '#a8a29a', 'arrow', 1.5
        else:
            stroke, marker = CURVE[color]
            wd = 1.5 if color == 'gray' else 2
        dash = ' stroke-dasharray="5,4"' if dashed else ''
        self.arrows.append(f'<path d="{d}" fill="none" stroke="{stroke}" stroke-width="{width or wd}"{dash} marker-end="url(#{marker})"/>')

    # ---------- rótulos
    def label(self, x, y, text, anchor='middle', color='#8a8a8a', weight=400):
        w = tw(text) + 8
        rx = {'middle': x - w / 2, 'start': x - 4, 'end': x - w + 4}[anchor]
        self.labels.append(f'<rect x="{rx:.0f}" y="{y - 11}" width="{w:.0f}" height="15" fill="#ffffff"/>')
        self.labels.append(f'<text x="{x}" y="{y}" fill="{color}" font-size="11" font-weight="{weight}" text-anchor="{anchor}">{html.escape(text)}</text>')

    def curve_label(self, x, y, lines, color):
        c = CURVE[color][0]
        for i, t in enumerate(lines):
            self.label(x, y + i * 16, t, color=c, weight=600)

    def boundary(self, x, y, w, h, color, text):
        c = BOUNDARY[color]
        self.bounds.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="12" fill="none" stroke="{c}" stroke-width="1.25" stroke-dasharray="6,5"/>')
        self.bounds.append(f'<rect x="{x + 18}" y="{y - 8}" width="{tw(text) + 10:.0f}" height="16" fill="#ffffff"/>')
        self.bounds.append(f'<text x="{x + 22}" y="{y + 4}" fill="{c}" font-size="11" font-weight="600">{html.escape(text)}</text>')

    def save(self, name):
        def marker(id_, color, rev=False):
            d = 'M8,0 L0,3.5 L8,7 Z' if rev else 'M0,0 L8,3.5 L0,7 Z'
            ref = 0.5 if rev else 7.5
            return (f'<marker id="{id_}" markerWidth="9" markerHeight="7" refX="{ref}" refY="3.5" orient="auto">'
                    f'<path d="{d}" fill="{color}"/></marker>')
        defs = ''.join([marker('arrow', '#a8a29a'), marker('arrow-rev', '#a8a29a', True),
                        marker('arrow-dash', '#7a7a82'), marker('arrow-dash-rev', '#7a7a82', True),
                        marker('arrow-green', '#1a9970'), marker('arrow-coral', '#b5432a'),
                        marker('arrow-dark', '#555555')])
        parts = [f'<svg viewBox="0 0 {self.w} {self.h}" width="{self.w}" height="{self.h}" xmlns="http://www.w3.org/2000/svg" font-family="{FONT}">',
                 f'<defs>{defs}</defs>',
                 f'<rect width="{self.w}" height="{self.h}" fill="#ffffff"/>',
                 f'<text x="{self.w / 2}" y="48" fill="#8a8a8a" font-size="15" font-weight="600" text-anchor="middle" letter-spacing="0.12em">{html.escape(self.title.upper())}</text>',
                 *self.bounds, *self.arrows, *self.blocks, *self.labels, '</svg>']
        os.makedirs(OUT, exist_ok=True)
        open(os.path.join(OUT, name), 'w').write('\n'.join(parts) + '\n')


# =====================================================================
# 1. Visão geral
f = Fig(1120, 940, 'OpenSocial · visão geral')
f.boundary(120, 96, 760, 300, 'purple', 'navegador · a chave privada nunca sai daqui')
f.boundary(120, 476, 760, 300, 'green', 'api elysia · monólito modular')
f.block('spa', 168, 148, 264, 92, 'compute', 'SPA React', 'páginas · sessão · cliente http')
f.block('crypto', 552, 148, 280, 92, 'compute', 'crypto', 'openpgp.js · carregado sob demanda')
f.block('idb', 572, 304, 240, 64, 'neutral', 'IndexedDB', 'chave privada criptografada')
f.block('guard', 168, 528, 664, 72, 'gate', 'onRequest', 'csrf · rate limit por ip · cabeçalhos de segurança')
f.block('mods', 168, 656, 664, 84, 'compute', 'módulos', 'accounts · authentication · identity')
f.block('pg', 380, 840, 240, 60, 'neutral', 'PostgreSQL 16', pill=True)
f.block('proto', 920, 388, 176, 108, 'meta', 'protocol', 'json canônico · envelopes')
# ações entre SPA e crypto
f.line((432, 182), (552, 182), dashed=True); f.label(492, 172, 'gerar · assinar')
f.line((552, 206), (432, 206), dashed=True); f.label(492, 226, 'chave · assinatura')
f.line(f.e('crypto', 'bottom'), f.e('idb', 'top'), both=True)
# spine
f.line((300, 240), (300, 528)); f.label(316, 440, 'https /v1 · mesma origem · cookie httponly', anchor='start')
f.line((500, 600), (500, 656))
f.line(f.e('mods', 'bottom'), f.e('pg', 'top')); f.label(516, 796, 'só hashes de nonce e de token', anchor='start')
# protocolo compartilhado
f.path('M 1008 388 C 1008 300, 960 246, 884 246', 'coral', dashed=True)
f.path('M 1008 496 C 1008 584, 960 626, 884 626', 'coral', dashed=True)
f.curve_label(1048, 318, ['importado'], 'coral')
f.curve_label(1048, 572, ['importado'], 'coral')
# static serve o build
f.path('M 116 700 C 40 640, 40 260, 116 200', 'gray', dashed=True)
f.curve_label(60, 432, ['serve o', 'build da', 'spa'], 'gray')
f.save('visao-geral.svg')

# =====================================================================
# 2. Módulos e dependências
f = Fig(1200, 800, 'Módulos e dependências')
f.boundary(64, 96, 460, 336, 'purple', 'apps/web')
f.boundary(584, 96, 592, 600, 'green', 'apps/api')
f.block('feat', 124, 148, 340, 84, 'compute', 'features/*', 'uma pasta por jornada · app/ roteia')
f.block('wcrypto', 100, 312, 190, 84, 'compute', 'crypto/', 'identity · keystore')
f.block('wapi', 318, 312, 190, 84, 'compute', 'lib/api.ts', 'cliente http tipado')
f.block('appts', 744, 148, 272, 72, 'neutral', 'app.ts', 'composição · hooks globais')
f.block('acc', 624, 284, 200, 84, 'compute', 'accounts', 'cadastro · perfil público')
f.block('auth', 952, 284, 200, 84, 'compute', 'authentication', 'challenge · verify · sessão')
f.block('idn', 778, 440, 240, 84, 'compute', 'identity', 'chaves · eventos')
f.block('shared', 664, 588, 468, 72, 'neutral', 'shared/', 'database · http · errors · rate-limit · clock')
f.block('proto', 104, 560, 400, 96, 'meta', 'packages/protocol', 'puro: canonical · envelopes · dtos  ·  /openpgp à parte')
f.line((195, 232), (195, 312)); f.line((413, 232), (413, 312))
f.line((195, 396), (195, 560)); f.line((413, 396), (413, 560)); f.label(429, 482, 'depende de', anchor='start')
f.line((820, 220), (760, 284)); f.line((940, 220), (1016, 284))
f.line((952, 316), (824, 316), dashed=True)
f.label(888, 306, 'implementa a porta'); f.label(888, 336, 'ChallengeIssuer')
f.line((760, 368), (830, 440)); f.line((1016, 368), (966, 440))
f.line(f.e('idn', 'bottom'), f.e('shared', 'top'))
f.path('M 624 340 C 560 380, 560 600, 508 608', 'plain')
f.save('modulos.svg')

# =====================================================================
# 3. Jornada de cadastro
f = Fig(1040, 1120, 'Jornada 1 · cadastro e ativação')
X, W = 280, 400
cx = X + W / 2
ys = [84, 208, 332, 456, 580, 704, 828, 952]
f.block('u', X + 60, ys[0], W - 120, 60, 'neutral', 'nickname + senha', pill=True)
f.block('gen', X, ys[1], W, 72, 'compute', 'gerar par de chaves', 'navegador · eddsa + ecdh legacy · openpgp v4')
f.block('acc', X, ys[2], W, 72, 'gate', 'POST /v1/accounts', 'api · valida nickname e chave · conta pending')
f.block('idb', X, ys[3], W, 72, 'compute', 'salvar no IndexedDB', 'navegador · só a chave criptografada')
f.block('bkp', X, ys[4], W, 72, 'compute', 'baixar backup .asc', 'obrigatório · confirmação antes de ativar')
f.block('sign', X, ys[5], W, 72, 'compute', 'assinar um challenge novo', 'desbloqueia com a senha · envelope canônico')
f.block('ver', X, ys[6], W, 72, 'gate', 'POST /v1/auth/verify', 'api · consome o challenge · confere a assinatura')
f.block('ok', X + 40, ys[7], W - 80, 64, 'outcome', 'conta ativa + sessão', 'cookie httponly · evento activated', pill=True)
for a, b in zip(['u', 'gen', 'acc', 'idb', 'bkp', 'sign', 'ver'], ['gen', 'acc', 'idb', 'bkp', 'sign', 'ver', 'ok']):
    f.line(f.e(a, 'bottom'), f.e(b, 'top'))
f.label(cx + 16, 316, 'chave pública', anchor='start')
f.block('warn', 780, 456, 216, 72, 'meta', 'alerta', 'o backup vira a única cópia')
f.line(f.e('idb', 'right'), f.e('warn', 'left')); f.label(730, 482, 'falhou')
f.path('M 888 528 C 888 600, 800 616, 684 616', 'coral', dashed=True)
f.block('exp', 16, 580, 176, 72, 'neutral', 'expira em 15 min', 'nickname liberado', dashed=True)
f.line(f.e('bkp', 'left'), f.e('exp', 'right'), dashed=True); f.label(236, 606, 'abandono')
f.save('jornada-cadastro.svg')

# =====================================================================
# 4. Jornada de login
f = Fig(1040, 1000, 'Jornada 2 · login')
X, W = 240, 400
cx = X + W / 2
f.block('u', X + 60, 84, W - 120, 60, 'neutral', 'nickname + senha', pill=True)
f.block('key', X, 208, W, 72, 'compute', 'escolher a chave', 'backup escolhido > chave deste navegador')
f.block('ch', X, 344, W, 72, 'gate', 'POST /v1/auth/challenges', 'api · devolve o fingerprint da chave ativa')
f.block('fp', X, 480, W, 72, 'gate', 'fingerprint confere?', 'navegador · chave local vs. chave ativa')
f.block('sign', X, 616, W, 72, 'compute', 'desbloquear e assinar', 'senha local · envelope canônico')
f.block('ver', X, 752, W, 72, 'gate', 'POST /v1/auth/verify', 'api · consome o challenge · confere a assinatura')
f.block('ok', X + 40, 888, W - 80, 64, 'outcome', 'sessão ativa', 'veio de backup? substitui a chave local', pill=True)
for a, b in zip(['u', 'key', 'ch', 'fp', 'sign', 'ver'], ['key', 'ch', 'fp', 'sign', 'ver', 'ok']):
    f.line(f.e(a, 'bottom'), f.e(b, 'top'))
f.label(cx + 16, 592, 'sim', anchor='start')
f.block('imp', 760, 344, 232, 72, 'neutral', 'importar backup .asc', 'lido localmente, nunca enviado')
f.line(f.e('key', 'right'), (760, 364)); f.label(716, 290, 'sem chave local', anchor='start')
f.line(f.e('fp', 'right'), (760, 400)); f.label(716, 470, 'diferente', anchor='start')
f.path('M 876 344 C 876 300, 876 180, 640 180 C 600 180, 560 190, 552 208', 'green')
f.curve_label(900, 160, ['tentar com', 'o backup'], 'green')
f.save('jornada-login.svg')

# =====================================================================
# 5. Sessão e logout
f = Fig(1040, 880, 'Jornada 3 · sessão e logout')
X, W = 240, 400
cx = X + W / 2
f.block('open', X + 60, 84, W - 120, 60, 'neutral', 'abrir o app', pill=True)
f.block('sess', X, 208, W, 72, 'gate', 'GET /v1/auth/session', 'cookie httponly · nunca lido pelo js')
f.block('in', X, 344, W, 72, 'outcome', 'logado', 'conta + chave ativa')
f.block('out', X, 480, W, 72, 'compute', 'sair', 'botão no cabeçalho')
f.block('lo', X, 616, W, 72, 'gate', 'POST /v1/auth/logout', 'api · revoga a sessão')
f.block('home', X + 40, 752, W - 80, 64, 'neutral', 'estado limpo · home', pill=True)
for a, b in zip(['open', 'sess', 'in', 'out', 'lo'], ['sess', 'in', 'out', 'lo', 'home']):
    f.line(f.e(a, 'bottom'), f.e(b, 'top'))
f.label(cx + 16, 320, '200', anchor='start')
f.label(cx + 16, 728, '204 ou 401', anchor='start')
f.block('anon', 760, 208, 216, 72, 'neutral', 'anônimo', 'home pública · entrar')
f.line(f.e('sess', 'right'), f.e('anon', 'left')); f.label(700, 234, '401')
f.block('keep', 760, 616, 216, 72, 'meta', 'mantém a sessão', '“não foi possível sair”')
f.line(f.e('lo', 'right'), f.e('keep', 'left')); f.label(700, 642, 'falha')
f.path('M 868 616 C 868 540, 780 516, 644 516', 'green')
f.curve_label(884, 556, ['tentar de novo'], 'green')
f.save('jornada-sessao.svg')

# =====================================================================
# 6. Ciclo de vida
f = Fig(1120, 680, 'Ciclo de vida da conta e da chave')
f.boundary(48, 96, 1024, 272, 'blue', 'conta')
f.boundary(48, 432, 1024, 196, 'purple', 'chave')
f.block('new', 88, 168, 176, 60, 'neutral', 'POST /accounts', pill=True)
f.block('pend', 360, 160, 200, 76, 'neutral', 'pending', 'até 15 min')
f.block('act', 656, 160, 200, 76, 'outcome', 'active', 'prova de posse gravada')
f.block('susp', 896, 160, 152, 76, 'meta', 'suspended', 'moderação · futuro', dashed=True)
f.block('gone', 360, 288, 200, 56, 'neutral', 'expirada', 'nickname liberado', dashed=True)
f.line(f.e('new', 'right'), f.e('pend', 'left'))
f.line((560, 198), (656, 198)); f.label(608, 188, 'verify')
f.line((856, 198), (896, 198))
f.line(f.e('pend', 'bottom'), f.e('gone', 'top'))
f.block('kp', 88, 496, 176, 76, 'neutral', 'pending', 'junto com a conta')
f.block('ka', 360, 496, 200, 76, 'outcome', 'active', 'uma por conta')
f.block('kr', 656, 472, 240, 60, 'meta', 'rotated', 'futuro · derruba as sessões', dashed=True)
f.block('kv', 656, 548, 240, 60, 'meta', 'revoked', 'futuro · derruba as sessões', dashed=True)
f.line(f.e('kp', 'right'), f.e('ka', 'left')); f.label(312, 524, 'verify')
f.path('M 560 518 C 608 518, 608 502, 652 502', 'plain')
f.path('M 560 550 C 608 550, 608 578, 652 578', 'plain')
f.save('ciclo-de-vida.svg')
print('ok')
