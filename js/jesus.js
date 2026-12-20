/* ================= JESUS PASSEANDO =================
   Um pequeno Jesus entra de lado caminhando, vira de frente no meio da
   tela, dá tchau, volta a ficar de lado e sai.
   Só na tela de login: aparece logo que essa tela abre (link, atualizar
   a página ou sair do app) e depois a cada 15 minutos enquanto ela estiver aberta. */
(() => {
const INTERVALO = 15 * 60 * 1000;   // 15 minutos
const DURACAO = 12000;              // tempo total da passagem (ms)
const PARA = 0.40, VOLTA = 0.64;    // em que parte da passagem ele para e volta a andar
const GIRO = 360;                   // tempo para virar (ms)

if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;

/* ---------- desenho em estilo cartum: traço marrom grosso e cores chapadas ---------- */
const C = {
  traco: '#4A2412', pele: '#F7D3B5', peleEsc: '#E8B48F', cabelo: '#5B2B14', barba: '#6B3417',
  robe: '#FFFFFF', faixa: '#C84B5E', faixaLuz: '#E57D8F', boca: '#F2C1A5', rosto: '#D9946F'
};
const T = `stroke="${C.traco}" stroke-width="3.2" stroke-linejoin="round" stroke-linecap="round"`;
const DEFS = '';

// Mão aberta (palma, polegar e risquinhos dos dedos); lado = -1 esquerda, 1 direita
const mao = (x, y, lado) => `
  <ellipse cx="${x}" cy="${y}" rx="9.5" ry="8.5" fill="${C.pele}" ${T}/>
  <ellipse cx="${x + 5 * lado}" cy="${y - 9}" rx="3.6" ry="6" transform="rotate(${-25 * lado} ${x + 5 * lado} ${y - 9})" fill="${C.pele}" ${T}/>
  <path d="M${x - 7 * lado} ${y - 3} l${-4 * lado} -1 M${x - 8 * lado} ${y + 2} l${-4 * lado} 0 M${x - 6 * lado} ${y + 6} l${-4 * lado} 1" stroke="${C.traco}" stroke-width="2" stroke-linecap="round"/>`;

/* ---------- de frente, braços abertos ---------- */
const FRENTE = `
<g class="j-frente">
  <path fill="${C.cabelo}" ${T} d="M60 70 C58 40 78 24 100 24 C122 24 142 40 140 70 L142 128 C143 140 136 146 126 144 L74 144 C64 146 57 140 58 128 Z"/>
  <ellipse cx="86" cy="281" rx="11" ry="6" fill="${C.pele}" ${T}/><ellipse cx="114" cy="281" rx="11" ry="6" fill="${C.pele}" ${T}/>
  <path fill="${C.robe}" ${T} d="M76 134 C88 130 112 130 124 134 C134 170 144 220 152 268 C148 276 128 280 100 280 C72 280 52 276 48 268 C56 220 66 170 76 134Z"/>
  <path d="M110 222 C114 244 116 262 116 278" stroke="${C.traco}" stroke-width="2.6" fill="none" stroke-linecap="round"/>
  ${mao(152, 197, 1)}
  <path fill="${C.robe}" ${T} d="M118 136 C132 150 146 168 158 186 L132 202 C128 190 122 178 114 168 Z"/>
  <path fill="${C.faixa}" ${T} d="M106 132 C117 128 128 132 129 142 C116 176 94 204 70 228 C62 233 53 227 55 216 C78 196 97 166 106 132Z"/>
  <path d="M120 146 C110 172 92 196 72 213" stroke="${C.faixaLuz}" stroke-width="3" fill="none" stroke-linecap="round"/>
  <g class="j-braco">
    <g class="j-mao">${mao(48, 197, -1)}</g>
    <path fill="${C.robe}" ${T} d="M82 136 C68 150 54 168 42 186 L68 202 C72 190 78 178 86 168 Z"/>
  </g>
  <ellipse cx="68" cy="84" rx="6" ry="8" fill="${C.pele}" ${T}/><ellipse cx="132" cy="84" rx="6" ry="8" fill="${C.pele}" ${T}/>
  <ellipse cx="100" cy="80" rx="31" ry="36" fill="${C.pele}" ${T}/>
  <path fill="${C.cabelo}" d="M68 84 C65 50 82 37 100 37 C118 37 135 50 132 84 C130 68 123 59 113 56 C109 62 101 64 96 60 C90 56 80 58 75 66 C71 72 69 78 68 84Z"/>
  <path fill="none" ${T} d="M132 84 C130 68 123 59 113 56 C109 62 101 64 96 60 C90 56 80 58 75 66 C71 72 69 78 68 84"/>
  <path d="M83 73 L92 71.5 M108 71.5 L117 73" stroke="${C.traco}" stroke-width="3.2" stroke-linecap="round"/>
  <ellipse cx="89" cy="83" rx="3.4" ry="4.8" fill="${C.traco}"/><ellipse cx="111" cy="83" rx="3.4" ry="4.8" fill="${C.traco}"/>
  <path d="M100 88 C102.5 91 101.5 94 98.5 94.5" stroke="${C.rosto}" stroke-width="2.4" fill="none" stroke-linecap="round"/>
  <circle cx="82" cy="91" r="3.6" fill="#F2A08C" opacity=".45"/><circle cx="118" cy="91" r="3.6" fill="#F2A08C" opacity=".45"/>
  <path fill="${C.barba}" ${T} d="M69 78 C68 108 82 127 100 127 C118 127 132 108 131 78 C128 86 126 94 121 100 C115 102.5 109 102.5 104.5 99.5 C101.5 98.5 98.5 98.5 95.5 99.5 C91 102.5 85 102.5 79 100 C74 94 72 86 69 78Z"/>
  <path fill="${C.boca}" stroke="${C.traco}" stroke-width="1.8" stroke-linejoin="round" d="M94 107.5 Q100 114 106 107.5 Q100 109.5 94 107.5Z"/>
</g>`;

/* ---------- de lado (olhando para a direita) ---------- */
const LADO = `
<g class="j-lado">
  <path fill="${C.cabelo}" ${T} d="M66 72 C64 40 84 24 104 24 C124 24 138 38 138 60 L98 62 C96 82 100 102 106 122 L106 138 C104 145 96 147 88 146 L72 146 C62 146 58 138 60 128 Z"/>
  <ellipse class="j-pe j-pe-b" cx="92" cy="281" rx="12" ry="6" fill="${C.peleEsc}" ${T}/>
  <path fill="${C.robe}" ${T} d="M82 134 C94 128 112 130 120 136 C128 170 138 220 144 268 C140 277 120 280 98 280 C80 280 62 277 58 268 C64 220 72 170 82 134Z"/>
  <path d="M120 226 C124 246 126 262 126 277" stroke="${C.traco}" stroke-width="2.6" fill="none" stroke-linecap="round"/>
  <path fill="${C.faixa}" ${T} d="M82 136 C94 130 110 130 118 136 C112 160 102 180 90 198 C83 207 72 211 62 213 C66 182 72 154 82 136Z"/>
  <path d="M106 140 C100 162 92 180 80 196" stroke="${C.faixaLuz}" stroke-width="3" fill="none" stroke-linecap="round"/>
  <ellipse class="j-pe j-pe-a" cx="110" cy="281" rx="12" ry="6" fill="${C.pele}" ${T}/>
  <g class="j-braco-lado">
    <ellipse cx="106" cy="205" rx="8.5" ry="8" fill="${C.pele}" ${T}/>
    <path fill="${C.robe}" ${T} d="M90 140 C104 136 112 150 114 170 L119 197 L93 201 C91 180 88 160 90 140Z"/>
  </g>
  <ellipse cx="90" cy="86" rx="6" ry="8" fill="${C.pele}" ${T}/>
  <ellipse cx="106" cy="80" rx="30" ry="36" fill="${C.pele}"/>
  <path fill="none" ${T} d="M121 48.8 A30 36 0 0 1 132 98"/>
  <path fill="${C.pele}" ${T} d="M134 82 C141 84 142 91 135 93"/>
  <path fill="${C.cabelo}" d="M76 88 C70 52 88 37 106 37 C124 37 138 50 136 66 C126 58 116 56 108 58 C104 66 98 70 92 70 C86 74 84 84 86 96 C81 95 77 92 76 88Z"/>
  <path fill="none" ${T} d="M134 63.5 C126 58 116 56 108 58 C104 66 98 70 92 70 C86 74 84 84 86 96"/>
  <path d="M117 72 L126 73" stroke="${C.traco}" stroke-width="3.2" stroke-linecap="round"/>
  <ellipse cx="122" cy="83" rx="3.1" ry="4.8" fill="${C.traco}"/>
  <circle cx="115" cy="91" r="3.6" fill="#F2A08C" opacity=".45"/>
  <path fill="${C.barba}" ${T} d="M78 72 C68 106 92 128 117 127 C128 127 135 118 135 100 C131 103 127 103 124 101 C118 100 110 100 104 98 C96 95 88 86 78 72Z"/>
  <path fill="${C.boca}" stroke="${C.traco}" stroke-width="1.8" stroke-linejoin="round" d="M124 108.5 Q129.5 113.5 134 108.5 Q129 110 124 108.5Z"/>
</g>`;

const css = document.createElement('style');
css.textContent = `
.jesus{position:fixed;left:0;bottom:14px;width:124px;z-index:60;pointer-events:none;
  animation:j-passar ${DURACAO}ms linear forwards;filter:drop-shadow(0 6px 8px rgba(14,31,77,.15))}
.jesus svg{display:block;width:100%;height:auto;overflow:visible}
.j-giro{transform-box:fill-box;transform-origin:50% 100%}
.j-sombra{fill:rgba(14,31,77,.16)}
.j-frente{display:none}
.jesus.frente .j-frente{display:inline}
.jesus.frente .j-lado{display:none}
.jesus.virando .j-giro{animation:j-virar ${GIRO}ms ease-in-out}
.j-andar{animation:j-balanco .45s ease-in-out infinite alternate}
.j-pe{transform-box:view-box}
.j-pe-a{animation:j-pisada .45s ease-in-out infinite alternate}
.j-pe-b{animation:j-pisada .45s ease-in-out infinite alternate-reverse}
.j-braco-lado{transform-box:view-box;transform-origin:100px 144px;animation:j-balancar .45s ease-in-out infinite alternate-reverse}
.jesus.frente .j-andar{animation:none}
.j-braco{transform-box:view-box;transform-origin:82px 140px}
.j-mao{transform-box:view-box;transform-origin:55px 193px}
.jesus.frente .j-braco{animation:j-levantar ${Math.round(DURACAO * (VOLTA - PARA) - 2 * GIRO)}ms ease-in-out forwards}
.jesus.frente .j-mao{animation:j-acenar .3s ease-in-out infinite alternate}
.j-balao{position:absolute;left:64%;bottom:100%;margin-bottom:-14px;white-space:nowrap;
  font:800 13px Montserrat,sans-serif;color:#0E1F4D;background:#fff;padding:7px 12px;border-radius:14px 14px 14px 4px;
  box-shadow:0 8px 18px -8px rgba(14,31,77,.45);opacity:0;transform:translateY(6px) scale(.9);transition:.3s}
.jesus.frente .j-balao{opacity:1;transform:none}
@keyframes j-passar{
  0%{transform:translateX(-160px)}
  ${PARA * 100}%{transform:translateX(calc(50vw - 62px))}
  ${VOLTA * 100}%{transform:translateX(calc(50vw - 62px))}
  100%{transform:translateX(calc(100vw + 160px))}}
@keyframes j-virar{0%,100%{transform:scaleX(1)}50%{transform:scaleX(.08)}}
@keyframes j-balanco{from{transform:translateY(0)}to{transform:translateY(-3px)}}
@keyframes j-pisada{0%{transform:translate(-9px,0)}50%{transform:translate(0,-4px)}100%{transform:translate(9px,0)}}
@keyframes j-balancar{from{transform:rotate(-14deg)}to{transform:rotate(14deg)}}
@keyframes j-levantar{0%{transform:rotate(0)}16%,84%{transform:rotate(112deg)}100%{transform:rotate(0)}}
@keyframes j-acenar{from{transform:rotate(-20deg)}to{transform:rotate(20deg)}}
@media (max-width:720px){
  .jesus{width:92px;bottom:18px}
  .j-balao{font-size:12px}
}`;
document.head.appendChild(css);

let passando = false;
let proxima = 0;
const timers = [];

function naLogin() {
  const login = document.getElementById('tela-login');
  return !!(login && getComputedStyle(login).display !== 'none');
}

// Vira (de lado <-> de frente): achata, troca o desenho no meio do giro e volta
function virar(el, deFrente) {
  el.classList.add('virando');
  timers.push(setTimeout(() => el.classList.toggle('frente', deFrente), GIRO / 2));
  timers.push(setTimeout(() => el.classList.remove('virando'), GIRO));
}

function passar() {
  if (passando) return;
  passando = true;
  proxima = Date.now() + INTERVALO;
  const el = document.createElement('div');
  el.className = 'jesus';
  el.innerHTML = `<div class="j-balao">Deus abençoe!</div>
    <svg viewBox="0 0 200 300" aria-hidden="true">${DEFS}
      <ellipse class="j-sombra" cx="100" cy="289" rx="46" ry="6"/>
      <g class="j-giro"><g class="j-andar">${LADO}${FRENTE}</g></g>
    </svg>`;
  document.body.appendChild(el);
  timers.push(setTimeout(() => virar(el, true), DURACAO * PARA));
  timers.push(setTimeout(() => virar(el, false), DURACAO * VOLTA - GIRO));
  timers.push(setTimeout(sumir, DURACAO + 200));
}
function sumir() {
  timers.splice(0).forEach(clearTimeout);
  document.querySelectorAll('.jesus').forEach(j => j.remove());
  passando = false;
}

// Logo que a tela de login aparece; depois, a cada 15 minutos enquanto ela estiver aberta
let estavaNaLogin = false;
setInterval(() => {
  if (!naLogin()) { if (estavaNaLogin) sumir(); estavaNaLogin = false; return; }
  if (!estavaNaLogin) { estavaNaLogin = true; proxima = Date.now() + 1000; }
  if (!document.hidden && Date.now() >= proxima) passar();
}, 500);
})();
