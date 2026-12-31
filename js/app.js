(() => {
const CHAVE_DADOS = 'cnc-membros-v1';
const CHAVE_SESSAO = 'cnc-sessao', CHAVE_LEMBRAR = 'cnc-lembrar';
try { if (!sessionStorage.getItem(CHAVE_SESSAO) && localStorage.getItem(CHAVE_LEMBRAR)) sessionStorage.setItem(CHAVE_SESSAO, localStorage.getItem(CHAVE_LEMBRAR)); } catch {}
const CHAVE_VISTA = 'cnc-vista';
let planilhaSemFoto = false, planilhaSemServindo = false;   // tela aberta, para voltar a ela ao atualizar a página
const NUVEM = !!ENDERECO_PLANILHA;

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
let registros = [];
let filtro = 'todos';
let filtroArea = null; // {k, nome}: área clicada no Início (ex.: Louvor)

/* ---------- utilidades ---------- */
const semAcento = t => (t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const digitos = t => (t || '').replace(/\D/g, '');
const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const iniciais = n => (n || '?').trim().split(/\s+/).filter(Boolean).map(p => p[0]).filter((_, i, a) => i === 0 || i === a.length - 1).join('').toUpperCase();
function mascaraTel(v) {
  const d = digitos(v).slice(0, 11);
  if (d.length <= 2) return d ? '(' + d : '';
  if (d.length <= 6) return `(${d.slice(0,2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0,2)}) ${d.slice(2,6)}-${d.slice(6)}`;
  return `(${d.slice(0,2)}) ${d.slice(2,7)}-${d.slice(7)}`;
}
function idade(iso) {
  if (!iso) return '';
  const n = new Date(iso + 'T12:00:00'), h = new Date();
  let a = h.getFullYear() - n.getFullYear();
  if (h < new Date(h.getFullYear(), n.getMonth(), n.getDate())) a--;
  return isNaN(a) ? '' : a + ' anos';
}
function dataBR(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return isNaN(d) ? '' : d.toLocaleDateString('pt-BR') + ' às ' + d.toLocaleTimeString('pt-BR', {hour:'2-digit', minute:'2-digit'});
}
let tToast;
function aviso(msg, ruim) {
  const t = $('#toast');
  t.textContent = msg; t.classList.toggle('ruim', !!ruim); t.classList.add('ver');
  clearTimeout(tToast); tToast = setTimeout(() => t.classList.remove('ver'), 3200);
}
function carregando(btn, sim) {
  if (sim) { btn.dataset.txt = btn.innerHTML; btn.innerHTML = '<span class="girando"></span>Aguarde'; btn.disabled = true; }
  else if (btn.dataset.txt) { btn.innerHTML = btn.dataset.txt; btn.disabled = false; }
}

/* ---------- armazenamento ---------- */
function sessao() { try { return JSON.parse(sessionStorage.getItem(CHAVE_SESSAO)); } catch { return null; } }
async function chamar(acao, extra = {}) {
  const s = sessao() || {};
  const r = await fetch(ENDERECO_PLANILHA, {
    method: 'POST',
    headers: {'Content-Type': 'text/plain;charset=utf-8'},
    body: JSON.stringify({acao, usuario: s.usuario, senha: s.senha, ...extra})
  });
  const j = await r.json();
  if (!j.ok) throw new Error(j.erro || 'Erro na planilha');
  return j;
}
async function carregar() {
  const ag = Promise.all([carregarAgenda(), carregarConfigEscala()]);
  if (NUVEM) registros = (await chamar('listar')).registros;
  else { try { registros = JSON.parse(localStorage.getItem(CHAVE_DADOS)) || []; } catch { registros = []; } }
  await ag;
}
const gravarLocal = () => localStorage.setItem(CHAVE_DADOS, JSON.stringify(registros));
async function salvar(reg) {
  if (NUVEM) {
    const salvo = (await chamar('salvar', {registro: reg})).registro;
    const i = registros.findIndex(r => r.id === salvo.id);
    i >= 0 ? registros[i] = salvo : registros.push(salvo);
    return salvo;
  }
  const agora = new Date().toISOString();
  if (!reg.id) { reg.id = (crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(16).slice(2)); reg.criadoEm = agora; }
  reg.atualizadoEm = agora;
  const i = registros.findIndex(r => r.id === reg.id);
  i >= 0 ? registros[i] = reg : registros.push(reg);
  gravarLocal();
  return reg;
}
async function excluir(id) {
  if (NUVEM) await chamar('excluir', {id});
  registros = registros.filter(r => r.id !== id);
  if (!NUVEM) gravarLocal();
}

/* ---------- login ---------- */
$('#form-login').addEventListener('submit', async e => {
  e.preventDefault();
  const usuario = $('#login-usuario').value.trim().toLowerCase();
  const senha = $('#login-senha').value.trim();
  $('#login-erro').textContent = '';
  if (!usuario || !senha) { $('#login-erro').textContent = 'Preencha o usuário e a senha.'; return; }
  sessionStorage.setItem(CHAVE_SESSAO, JSON.stringify({usuario, senha}));
  sessionStorage.removeItem(CHAVE_VISTA);
  // "Manter conectado neste aparelho": guarda o login para o app abrir já entrando (ex.: tablet da recepção)
  try { if ($('#login-lembrar').checked && $('#login-lembrar').offsetParent) localStorage.setItem(CHAVE_LEMBRAR, JSON.stringify({usuario, senha})); else localStorage.removeItem(CHAVE_LEMBRAR); } catch {}
  await abrirApp($('#btn-entrar'));
});
$('#btn-sair').addEventListener('click', () => {
  try { localStorage.removeItem(CHAVE_LEMBRAR); } catch {}
  sessionStorage.removeItem(CHAVE_SESSAO);
  sessionStorage.removeItem(CHAVE_VISTA);
  location.hash = ''; location.reload();
});
function lerVista() { try { return JSON.parse(sessionStorage.getItem(CHAVE_VISTA)) || {}; } catch { return {}; } }
// Ao atualizar a página já logado: não mostra o login, mostra "carregando" e volta para a tela em que estava
async function abrirApp(btn) {
  let espera = null;
  if (btn) carregando(btn, true);
  else {
    espera = document.createElement('div');
    espera.className = 'carregando-app';
    espera.innerHTML = '<span class="girando"></span>Carregando as fichas...';
    document.body.appendChild(espera);
  }
  let etapa = 'entrar';
  try { await entrar(); etapa = 'carregar'; await carregar(); }
  catch (err) {
    if (btn) carregando(btn, false);
    if (espera) espera.remove();
    sessionStorage.removeItem(CHAVE_SESSAO);
    if (etapa === 'entrar') try { localStorage.removeItem(CHAVE_LEMBRAR); } catch {} // senha trocada ou acesso bloqueado
    document.documentElement.classList.remove('logado');
    $('#tela-login').style.display = ''; $('#tela-app').style.display = 'none';
    $('#login-erro').textContent = etapa === 'entrar' ? err.message : 'Não consegui abrir a planilha: ' + err.message;
    return;
  }
  if (espera) espera.remove();
  $('#tela-login').style.display = 'none';
  $('#tela-app').style.display = 'block';
  $('#modo').className = 'modo' + (NUVEM ? ' nuvem' : '');
  $('#modo').innerHTML = NUVEM ? '<i></i>Dados guardados na planilha da igreja' : '<i></i>Dados guardados somente neste aparelho';
  // Script da planilha antigo (sem as colunas "foto" e "servindoCNC"): essas respostas não ficam guardadas
  planilhaSemFoto = NUVEM && registros.length > 0 && !('foto' in registros[0]);
  planilhaSemServindo = NUVEM && registros.length > 0 && !('servindoCNC' in registros[0]);
  if (planilhaSemFoto || planilhaSemServindo) {
    $('#modo').className = 'modo';
    $('#modo').innerHTML = '<i></i>Atualize o script da planilha (veja o README): ainda não guarda ' +
      [planilhaSemFoto && 'as fotos', planilhaSemServindo && 'a resposta "Já está servindo na CNC?"'].filter(Boolean).join(' nem ');
  }
  atualizarTudo(); mostrarAvisos();
  if (pode('midias.ver')) setTimeout(() => carregarMidias(), 1500);
  if (ehAdmin()) { setTimeout(() => verificarScript(), 2500); setTimeout(() => carregarEquipe(), 1200); }
  const v = btn ? {} : lerVista();
  if (v.vista === 'ficha' && v.id && registros.some(r => r.id === v.id)) abrirFicha(v.id);
  else irPara(['inicio', 'ficha', 'lista', 'agenda', 'midias', 'equipe'].includes(v.vista) && podeVista(v.vista) ? v.vista : 'inicio', false);
}

/* ---------- acessos e permissões ----------
   Quem entra recebe da planilha o que pode fazer. Aqui só escondemos os botões; quem barra de verdade é o script da planilha. */
const AREAS_PERM = {membros: ['ver', 'editar', 'excluir'], agenda: ['ver', 'editar', 'excluir'], escala: ['ver', 'editar'], escmidia: ['ver', 'editar'], escinter: ['ver', 'editar'], midias: ['ver', 'editar', 'excluir'], exportar: ['ver'], sensiveis: ['ver']};
const TODAS_PERM = Object.entries(AREAS_PERM).flatMap(([a, ns]) => ns.map(n => a + '.' + n));
const ehAdmin = () => { const s = sessao(); return !NUVEM || !!(s && s.admin); };
const pode = p => { const s = sessao(); return ehAdmin() || !!(s && (s.permissoes || []).includes(p)); };
function podeVista(v) {
  return v === 'inicio' || (v === 'ficha' && pode('membros.ver')) || (v === 'lista' && pode('membros.ver'))
    || (v === 'agenda' && (pode('agenda.ver') || podeVerEscala())) || (v === 'midias' && pode('midias.ver')) || (v === 'equipe' && ehAdmin());
}
async function entrar() {
  if (!NUVEM) return;
  const j = await chamar('entrar');
  const s = sessao() || {};
  // planilha antiga (sem acessos) não manda permissões: trata como administrador
  Object.assign(s, {nome: j.nome || s.usuario, perfil: j.perfil || 'admin', admin: j.permissoes ? !!j.admin : true, permissoes: j.permissoes || TODAS_PERM, travadas: j.fichasTravadas || []});
  sessionStorage.setItem(CHAVE_SESSAO, JSON.stringify(s));
  aplicarPermissoes();
}
function aplicarPermissoes() {
  const h = document.documentElement;
  [...h.classList].filter(c => c.startsWith('sem-') || c === 'nao-admin').forEach(c => h.classList.remove(c));
  TODAS_PERM.forEach(p => { if (!pode(p)) h.classList.add('sem-' + p.replace('.', '-')); });
  if (podeVerEscala()) h.classList.remove('sem-escala-ver'); // quem vê só a escala da Mídia ou da Intercessão também abre a aba
  if (!ehAdmin()) h.classList.add('nao-admin');
  $$('nav button[data-vista]').forEach(b => { b.hidden = !podeVista(b.dataset.vista) || (b.dataset.vista === 'ficha' && !pode('membros.editar')); });
  if (!pode('agenda.ver') && podeVerEscala()) agAba = 'escala';
  if (!podeVerGrupo(escGrupo)) escGrupo = Object.keys(GRUPOS_ESC).find(podeVerGrupo) || 'geral';
}
// escalas de cada líder: a geral (todas as funções), a da Mídia e a da Intercessão
const GRUPOS_ESC = {geral: {nome: 'Geral'}, midia: {nome: 'Mídia', funcs: ['Mídia', 'Projeção'], perm: 'escmidia', titulo: 'MÍDIA'},
  inter: {nome: 'Intercessão', funcs: ['Intercessão'], perm: 'escinter', titulo: 'INTERCESSÃO'}};
let escGrupo = 'geral';
const grupoDaFuncao = f => Object.keys(GRUPOS_ESC).find(g => (GRUPOS_ESC[g].funcs || []).includes(f)) || 'geral';
const podeVerGrupo = g => pode('escala.ver') || (g !== 'geral' && (pode(GRUPOS_ESC[g].perm + '.ver') || pode(GRUPOS_ESC[g].perm + '.editar')));
const podeVerEscala = () => Object.keys(GRUPOS_ESC).some(podeVerGrupo);
const podeEditarGrupo = g => pode('escala.editar') || (g !== 'geral' && pode(GRUPOS_ESC[g].perm + '.editar'));
const podeEditarF = f => podeEditarGrupo(grupoDaFuncao(f));
const semPermissao = () => aviso('Você não tem permissão para isso. Fale com o responsável.', true);

/* ---------- navegação ---------- */
function irPara(vista, rolar = true) {
  if (!podeVista(vista)) { semPermissao(); vista = 'inicio'; }
  $$('.vista').forEach(v => v.classList.toggle('ativa', v.id === 'vista-' + vista));
  $$('nav button').forEach(b => b.classList.toggle('ativo', b.dataset.vista === vista));
  $('#avisos').hidden = vista === 'ficha'; // não cobre o formulário
  document.body.dataset.vista = vista;
  if (vista === 'ficha' && !$('#form-ficha').id.value) novaFicha();
  if (vista === 'lista') desenharLista();
  if (vista === 'agenda') desenharAgenda();
  if (vista === 'midias') { desenharMidias(); carregarMidias(); }
  if (vista === 'equipe') carregarEquipe();
  if (rolar) window.scrollTo({top: 0, behavior: 'smooth'});
  sessionStorage.setItem(CHAVE_VISTA, JSON.stringify({vista, id: vista === 'ficha' ? $('#form-ficha').id.value : ''}));
}
$$('nav button').forEach(b => b.addEventListener('click', () => {
  if (b.dataset.vista === 'ficha') novaFicha();
  irPara(b.dataset.vista);
}));
document.addEventListener('click', e => {
  const b = e.target.closest('[data-ir]');
  if (!b) return;
  if (b.dataset.ir === 'ficha') novaFicha();
  irPara(b.dataset.ir);
});

/* ---------- números ---------- */
const ehMembro = r => r.situacao === 'Membro';
const ehBatizado = r => r.batizado === 'Sim';
const querServir = r => r.interesseServir === 'Sim';
const estaServindo = r => r.servindoCNC === 'Sim';
const icones = {
  membros: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2v5M9.5 4.5h5"/><path d="M5 21V12l7-5 7 5v9"/><path d="M10 21v-4h4v4"/></svg>',
  nao: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="10" cy="8" r="4"/><path d="M2.5 21c0-4 3.5-6 7.5-6 1.5 0 3 .3 4.2.9M18 15v6M15 18h6"/></svg>',
  batizados: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3s6 6.5 6 11a6 6 0 01-12 0c0-4.5 6-11 6-11z"/></svg>',
  servindo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 11V5.5a1.5 1.5 0 013 0V10M10 9.5V4a1.5 1.5 0 013 0v6M13 9.5V5a1.5 1.5 0 013 0v6M16 10a1.5 1.5 0 013 0v4a7 7 0 01-7 7h-1a6 6 0 01-5-3l-2.5-4.5a1.5 1.5 0 012.6-1.5L7 14"/></svg>',
  servir: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20s-7.5-4.5-7.5-10A4.3 4.3 0 0112 7.3 4.3 4.3 0 0119.5 10c0 5.5-7.5 10-7.5 10z"/></svg>'
};
const pct = (n, total) => total ? Math.round(n / total * 100) : 0;
const plural = (n, um, varios) => n === 1 ? um : varios;
function desenharNumeros() {
  const total = registros.length;
  const membros = registros.filter(ehMembro).length, nao = total - membros;
  // gráfico redondo: parte azul = já são membros
  const C = 2 * Math.PI * 52, parte = total ? membros / total * C : 0;
  $('#m-membros').innerHTML = `
    <div class="m-cab"><h3>Membros da igreja</h3></div>
    <div class="rosca-linha">
      <button class="rosca" data-filtro="todos" aria-label="Ver todos os ${total} cadastros">
        <svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="52" class="rosca-fundo"/>
          <circle cx="60" cy="60" r="52" class="rosca-parte" stroke-dasharray="${parte} ${C}"/></svg>
        <span><strong>${total}</strong>${plural(total, 'cadastro', 'cadastros')}</span>
      </button>
      <div class="legenda">
        <button data-filtro="membros"><i class="cor-membro"></i><span>Já são membros</span><strong>${membros}</strong></button>
        <button data-filtro="nao"><i class="cor-nao"></i><span>Ainda não são membros</span><strong>${nao}</strong></button>
      </div>
    </div>`;
  for (const [id, f, rot, n] of [['#m-batizados', 'batizados', 'Batizados', registros.filter(ehBatizado).length],
                                 ['#m-servindo', 'servindo', 'Já servem na CNC', registros.filter(estaServindo).length],
                                 ['#m-servir', 'servir', 'Querem servir', registros.filter(querServir).length]]) {
    const p = pct(n, total);
    $(id).innerHTML = `<div class="m-cab"><h3>${rot}</h3><span class="icone">${icones[f]}</span></div>
      <strong class="m-grande">${n}</strong>
      <span class="m-pct"><b>${p}%</b> do total de cadastros</span>
      <div class="barra-p" role="progressbar" aria-valuenow="${p}" aria-valuemin="0" aria-valuemax="100"><i data-w="${p}"></i></div>`;
  }
  desenharAreas();
  requestAnimationFrame(() => $$('.mosaico .barra-p i, .m-areas .area-barra i').forEach(i => i.style.width = i.dataset.w + '%'));
}
/* áreas em que as pessoas servem na CNC (campo "Em qual área atua na CNC?") */
const separarAreas = t => String(t || '').split(/\s*(?:[,;\/+]|\se\s)\s*/i).map(x => x.trim().replace(/\s+/g, ' ')).filter(Boolean);
function contarAreas() {
  const mapa = new Map();
  for (const r of registros.filter(estaServindo)) {
    const areas = separarAreas(r.servindoQual);
    for (const a of areas.length ? areas : ['Área não informada']) {
      const k = semAcento(a); const item = mapa.get(k) || {nome: a.charAt(0).toUpperCase() + a.slice(1), n: 0, semArea: !areas.length};
      item.n++; mapa.set(k, item);
    }
  }
  return [...mapa.values()].sort((a, b) => a.semArea - b.semArea || b.n - a.n || a.nome.localeCompare(b.nome));
}
function desenharAreas() {
  const servem = registros.filter(estaServindo), membros = registros.filter(ehMembro).length;
  const areas = contarAreas(), maior = Math.max(1, ...areas.map(a => a.n));
  $('#m-areas').innerHTML = `<div class="m-cab"><h3>Onde servem na CNC</h3><span>${servem.length ? `${plural(servem.length, '1 pessoa servindo', servem.length + ' pessoas servindo')}${membros ? ` · ${pct(servem.filter(ehMembro).length, membros)}% dos membros` : ''}` : ''}</span></div>
    ${areas.length ? `<div class="areas-grade">${areas.map(a => `<button type="button" class="area ${a.semArea ? 'sem' : ''}" data-filtro="servindo" data-area-f="${esc(a.semArea ? '__sem' : semAcento(a.nome))}" data-area-nome="${esc(a.nome)}" title="Ver quem serve em ${esc(a.nome)}">
      <span class="area-nome">${esc(a.nome)}</span><strong>${a.n}</strong>
      <span class="area-barra"><i data-w="${Math.round(a.n / maior * 100)}"></i></span></button>`).join('')}</div>`
    : `<div class="vazio">Ninguém marcado ainda. Na ficha, em <b>"Já está servindo na CNC?"</b>, marque <b>Sim</b> e escreva a área (ex.: Louvor, Recepção).</div>`}`;
}
$('.mosaico').addEventListener('click', e => {
  const b = e.target.closest('[data-filtro]'); if (!b) return;
  filtro = b.dataset.filtro; filtroArea = b.dataset.areaF ? {k: b.dataset.areaF, nome: b.dataset.areaNome} : null;
  $('#busca-lista').value = ''; marcarFiltro(); irPara('lista');
});

/* ---------- topo azul: saudação, data e resumo ---------- */
function desenharTopo() {
  const agora = new Date(), h = agora.getHours();
  $('#topo-saudacao').textContent = h >= 5 && h < 12 ? 'Bom dia' : h >= 12 && h < 18 ? 'Boa tarde' : 'Boa noite';
  // saudação com o nome de quem entrou (ex.: "Boa noite, Gabriele!")
  const n1 = String(sessao()?.nome || '').trim().split(/\s+/)[0] || '', nome = n1 && n1[0].toUpperCase() + n1.slice(1).toLowerCase();
  $('#topo-nome').textContent = nome ? nome + '!' : 'família CNC Church';
  $('#topo-boasvindas').hidden = !nome;
  const data = agora.toLocaleDateString('pt-BR', {weekday: 'long', day: 'numeric', month: 'long'}).replace('-feira', '');
  $('#topo-data').textContent = data.charAt(0).toUpperCase() + data.slice(1);
  const hoje = registros.filter(r => diasParaAniversario(r.nascimento) === 0).length;
  const limite = agora.getTime() - 7 * 864e5;
  const novas = registros.filter(r => { const t = Date.parse(r.criadoEm); return t >= limite && t <= agora.getTime() + 6e4; }).length;
  const partes = [];
  if (hoje) partes.push(`${plural(hoje, '<b>1 pessoa</b> faz', `<b>${hoje} pessoas</b> fazem`)} aniversário hoje`);
  if (novas) partes.push(`${plural(novas, '<b>1 ficha</b> foi criada', `<b>${novas} fichas</b> foram criadas`)} nos últimos 7 dias`);
  $('#topo-resumo').innerHTML = partes.length ? partes.join(' e ') + '.' : 'Que alegria ter você com a gente.';
}
setInterval(() => { if ($('#tela-app').style.display === 'block') desenharTopo(); }, 60000);

/* ---------- topo: próximos cultos, eventos e compromissos ---------- */
function desenharTopoProximos() {
  const caixa = $('#topo-prox'); if (!caixa) return;
  const hoje = iso(new Date()), amanha = iso(new Date(Date.now() + 864e5));
  const pd = agendaOk && pode('agenda.ver');
  const prox = pd ? agenda.filter(c => c.data >= hoje).sort(ordemAg).slice(0, 4) : [];
  caixa.hidden = !pd;
  const primeiro = prox.find(c => !cancelado(c)); // o próximo que vai acontecer de verdade ganha destaque
  $('#topo-prox-lista').innerHTML = prox.length ? prox.map(c => {
    const d = dataDe(c.data), quando = c.data === hoje ? 'Hoje' : c.data === amanha ? 'Amanhã' : dataLonga(d).split(',')[0], eh = c === primeiro;
    return `<button type="button" class="tp-item ${cancelado(c) ? 'cancelado' : ''} ${eh ? 'proximo' : ''}" data-topo-prox="${esc(c.id)}"${eh ? ' aria-label="Próximo: ' + esc(c.titulo) + '"' : ''}>
      <span class="tp-dia"><b>${d.getDate()}</b><small>${MESES[d.getMonth()].slice(0, 3)}</small></span>
      <span class="tp-info">${eh ? '<span class="tp-prox-selo">★ Próximo</span>' : ''}<span class="tp-tit">${esc(c.titulo)}</span>
        <span class="tp-det">${cancelado(c) ? 'Não haverá' : esc(quando + (c.inicio ? ' · ' + c.inicio : ''))}</span>
        <span class="selo ${classeTipo(c.tipo)}">${esc(c.tipo || 'Outro')}</span></span></button>`; }).join('')
    : '<div class="tp-vazio">Nenhum compromisso marcado na agenda.</div>';
}
$('#topo-prox').addEventListener('click', e => {
  const b = e.target.closest('[data-topo-prox]'); if (!b) return;
  const c = agenda.find(x => x.id === b.dataset.topoProx); if (!c) return;
  const d = dataDe(c.data); agAno = d.getFullYear(); agMes = d.getMonth(); agDia = '';
  irPara('agenda'); abrirCompromisso(c);
});

/* ---------- aniversariantes dos próximos 7 dias ---------- */
const ICONE_WHATS = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a10 10 0 00-8.6 15.1L2 22l5-1.3A10 10 0 1012 2zm0 18.2a8.2 8.2 0 01-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1112 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 01-3.3-2.9c-.2-.4.3-.4.8-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 00-.7.3 3 3 0 00-.9 2.2 5.2 5.2 0 001.1 2.7 11.8 11.8 0 004.5 4c1.7.7 2.3.8 3.2.6a2.7 2.7 0 001.8-1.2 2.2 2.2 0 00.2-1.3c-.1-.1-.2-.2-.5-.3z"/></svg>';
const diaSemana = d => d.toLocaleDateString('pt-BR', {weekday: 'long'}).replace('-feira', '').replace(/^./, c => c.toUpperCase());
function desenharAniversariantes() {
  const hoje = new Date();
  const lista = registros.map(r => ({r, dias: diasParaAniversario(r.nascimento)}))
    .filter(a => a.dias !== null && a.dias <= 6)
    .sort((a, b) => a.dias - b.dias || semAcento(a.r.nome).localeCompare(semAcento(b.r.nome)));
  $('#m-niver-lista').innerHTML = lista.length ? lista.map(({r, dias}) => {
    const dia = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() + dias);
    const quando = dias === 0 ? 'Hoje' : dias === 1 ? 'Amanhã'
      : diaSemana(dia) + ', ' + dia.toLocaleDateString('pt-BR', {day: '2-digit', month: '2-digit'});
    const anos = dia.getFullYear() - +r.nascimento.slice(0, 4);
    const tel = digitos(r.telefone); if (dias <= 2) fotoBoa(r);
    return `<div class="niver-item ${dias === 0 ? 'hoje' : ''}">
      <button class="niver-pessoa" data-abrir="${esc(r.id)}">
        <span class="avatar">${avatarHtml(r)}</span>
        <span class="info"><span class="nome">${esc(r.nome)}</span><span class="quando">${quando}${anos > 0 && anos < 130 ? ` · faz ${anos} anos` : ''}</span></span>
      </button>
      ${tel.length >= 10 || fotoValida(r.foto) ? `<button type="button" class="whats" data-enviar-foto="${esc(r.id)}" title="Mandar parabéns com foto pelo WhatsApp" aria-label="Mandar parabéns com foto para ${esc(r.nome)} pelo WhatsApp">${ICONE_WHATS}</button>` : ''}
    </div>`;
  }).join('') : '<div class="vazio">Nenhum aniversário nos próximos 7 dias</div>';
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-abrir]'); if (b) abrirFicha(b.dataset.abrir);
});

/* ---------- busca e lista ---------- */
function bate(r, termo) {
  const t = semAcento(termo), d = digitos(termo);
  if (!t) return true;
  if (semAcento(r.nome).includes(t)) return true;
  return d.length >= 3 && digitos(r.telefone).includes(d);
}
const ICONE_BOLO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 21v-8h16v8M2.5 21h19M4 16.5c2.7 2 5.3-2 8 0s5.3-2 8 0M12 13V8.5M12 3.5v1.5"/></svg>';
// Marca quem faz aniversário hoje, amanhã ou daqui a 2 dias
function textoAniversario(r) {
  return ['Aniversário hoje', 'Aniversário amanhã', 'Aniversário daqui a 2 dias'][diasParaAniversario(r.nascimento)] || '';
}
const ICONE_LIXO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>';
function linha(r) {
  const selos = [
    ehMembro(r) ? '<span class="selo membro">Membro</span>' : '<span class="selo nao">Não membro</span>',
    ehBatizado(r) ? '<span class="selo batizado">Batizado</span>' : '',
    querServir(r) ? '<span class="selo servir">Quer servir</span>' : ''
  ].join('');
  const det = [r.telefone, idade(r.nascimento)].filter(Boolean).join(' · ') || 'Sem telefone';
  const niver = textoAniversario(r);
  return `<div class="pessoa-linha"><button class="pessoa ${niver ? 'niver' : ''}" data-id="${esc(r.id)}">
    <span class="avatar">${avatarHtml(r)}${niver ? `<i class="bolinho">${ICONE_BOLO}</i>` : ''}</span>
    <span class="info"><div class="nome">${esc(r.nome)}</div><div class="det">${esc(det)}</div>${niver ? `<div class="det-niver">${niver}</div>` : ''}</span>
    <span class="selos">${selos}</span></button>
    <button class="lixo" data-excluir="${esc(r.id)}" title="Excluir ficha" aria-label="Excluir a ficha de ${esc(r.nome)}">${ICONE_LIXO}</button></div>`;
}
const fotoValida = f => /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(f || '');
const avatarHtml = r => fotoValida(r.foto) ? `<img src="${r.foto}" alt="" loading="lazy">` : esc(iniciais(r.nome));
const ordenados = () => [...registros].sort((a, b) => semAcento(a.nome).localeCompare(semAcento(b.nome)));
const FILTROS = {todos: () => true, membros: ehMembro, nao: r => !ehMembro(r), batizados: ehBatizado, servindo: estaServindo, servir: querServir};
const recentes = () => [...registros].sort((a, b) => (b.criadoEm || '').localeCompare(a.criadoEm || ''));
function linhaLista(r) {
  const selos = [
    ehMembro(r) ? '<span class="selo membro">Membro</span>' : '<span class="selo nao">Não membro</span>',
    ehBatizado(r) ? '<span class="selo batizado">Batizado</span>' : '',
    estaServindo(r) ? `<span class="selo servindo">Serve na CNC${r.servindoQual ? ' · ' + esc(r.servindoQual) : ''}</span>` : '',
    querServir(r) ? '<span class="selo servir">Quer servir</span>' : ''
  ].join('');
  const det = [r.telefone || 'Sem telefone', idade(r.nascimento)].filter(Boolean).join(' · ');
  const niver = textoAniversario(r);
  const tel = digitos(r.telefone);
  return `<div class="ml-linha"><button class="pessoa ${niver ? 'niver' : ''}" data-id="${esc(r.id)}">
    <span class="avatar">${avatarHtml(r)}${niver ? `<i class="bolinho">${ICONE_BOLO}</i>` : ''}</span>
    <span class="info"><div class="nome">${esc(r.nome)}</div><div class="det">${esc(det)}${niver ? ` · <b>${niver}</b>` : ''}</div></span>
    <span class="selos">${selos}</span></button>
    ${tel.length >= 10 ? `<a class="ml-whats" href="https://wa.me/55${tel}" target="_blank" rel="noopener" title="Abrir conversa no WhatsApp" aria-label="Abrir conversa com ${esc(r.nome)} no WhatsApp">${ICONE_WHATS}</a>` : ''}
    <button class="lixo" data-excluir="${esc(r.id)}" title="Excluir ficha" aria-label="Excluir a ficha de ${esc(r.nome)}">${ICONE_LIXO}</button></div>`;
}
function desenharLista() {
  const termo = $('#busca-lista').value;
  const base = ($('#ordem input:checked')?.value === 'recentes' ? recentes() : ordenados()).filter(r => bate(r, termo));
  $$('[data-conta]').forEach(b => b.textContent = base.filter(FILTROS[b.dataset.conta]).length);
  let lista = base.filter(FILTROS[filtro]);
  if (filtroArea) lista = lista.filter(r => { const a = separarAreas(r.servindoQual).map(semAcento); return filtroArea.k === '__sem' ? !a.length : a.includes(filtroArea.k); });
  $('#lista-total').textContent = '· ' + plural(registros.length, '1 pessoa', `${registros.length} pessoas`);
  const qtd = lista.length === 1 ? '1 pessoa encontrada' : `${lista.length} pessoas encontradas`;
  $('#contagem').innerHTML = filtroArea ? `<span class="area-ativa">Servem em <b>${esc(filtroArea.nome)}</b><button type="button" id="area-limpar" title="Mostrar todos que servem" aria-label="Tirar o filtro de área">×</button></span> ${qtd}` : qtd;
  $('#lista').innerHTML = lista.length ? lista.map(linhaLista).join('')
    : `<div class="vazio">${registros.length ? 'Ninguém encontrado com essa busca.' : 'Nenhuma ficha cadastrada ainda.'}</div>`;
}
$('#ordem').addEventListener('change', desenharLista);
$('#contagem').addEventListener('click', e => { if (e.target.closest('#area-limpar')) { filtroArea = null; desenharLista(); } });
function desenharBuscaRapida() {
  const termo = $('#busca-rapida').value;
  const alvo = $('#resultados-rapidos');
  if (!termo.trim()) { alvo.innerHTML = ''; return; }
  const lista = ordenados().filter(r => bate(r, termo)).slice(0, 8);
  alvo.innerHTML = lista.length ? lista.map(linha).join('') : '<div class="vazio">Ninguém encontrado. <a href="#" data-ir="ficha" style="color:var(--azul);font-weight:800">Fazer nova ficha</a></div>';
}
function cartaoUltimo(r) {
  const niver = textoAniversario(r);
  const det = [r.telefone, idade(r.nascimento)].filter(Boolean).join(' · ') || 'Sem telefone';
  return `<div class="pessoa-linha ultimo"><button class="pessoa ${niver ? 'niver' : ''}" data-id="${esc(r.id)}">
    <span class="avatar">${avatarHtml(r)}${niver ? `<i class="bolinho">${ICONE_BOLO}</i>` : ''}</span>
    <span class="info"><div class="nome">${esc(r.nome)}</div><div class="det">${esc(det)}</div>${niver ? `<div class="det-niver">${niver}</div>` : ''}
      <span class="etiqueta ${ehMembro(r) ? 'membro' : 'novo'}">${ehMembro(r) ? 'Membro' : 'Novo'}</span></span></button>
    <button class="lixo" data-excluir="${esc(r.id)}" title="Excluir ficha" aria-label="Excluir a ficha de ${esc(r.nome)}">${ICONE_LIXO}</button></div>`;
}
function desenharUltimos() {
  const lista = [...registros].sort((a, b) => (b.criadoEm || '').localeCompare(a.criadoEm || '')).slice(0, 6);
  $('#ultimos').innerHTML = lista.length ? lista.map(cartaoUltimo).join('')
    : '<div class="vazio" style="grid-column:1/-1">Nenhuma ficha cadastrada ainda. Clique em <b>Nova ficha</b> para começar.</div>';
}
function marcarFiltro() { $$('#filtros button').forEach(b => b.classList.toggle('ativo', b.dataset.f === filtro)); }
$('#busca-lista').addEventListener('input', desenharLista);
$('#busca-rapida').addEventListener('input', desenharBuscaRapida);
// "/" coloca o cursor na busca do início
document.addEventListener('keydown', e => {
  if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target.closest && e.target.closest('input, textarea, select, [contenteditable]')) return;
  if (!$('#vista-inicio').classList.contains('ativa') || $('#tela-app').style.display !== 'block' || $('#veu').classList.contains('ver')) return;
  e.preventDefault(); $('#busca-rapida').focus();
});
$('#filtros').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  filtro = b.dataset.f; filtroArea = null; marcarFiltro(); desenharLista();
});
document.addEventListener('click', e => {
  const lixo = e.target.closest('[data-excluir]');
  if (lixo) { pedirExclusao(lixo.dataset.excluir); return; }
  const p = e.target.closest('.pessoa'); if (!p) return;
  abrirFicha(p.dataset.id);
});

/* ---------- aniversários: avisa no dia e 2 dias antes ---------- */
const diaHoje = () => new Date().toLocaleDateString('sv-SE'); // AAAA-MM-DD no horário daqui
const avisosFechados = new Set((() => { try { const f = JSON.parse(localStorage.getItem('cnc-niver-fechados')); return f && f.dia === diaHoje() ? f.ids : []; } catch { return []; } })()); // vale até o fim do dia
function diasParaAniversario(iso, hoje = new Date()) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
  if (!m) return null;
  const mes = +m[2] - 1, dia = +m[3];
  const base = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
  const noAno = ano => {
    const d = new Date(ano, mes, dia);
    return d.getMonth() === mes ? d : new Date(ano, mes + 1, 0); // 29/02 vira 28/02 em ano comum
  };
  let prox = noAno(base.getFullYear());
  if (prox < base) prox = noAno(base.getFullYear() + 1);
  return Math.round((prox - base) / 864e5);
}
function desenharAvisos() {
  const lista = registros.map(r => ({r, dias: diasParaAniversario(r.nascimento)}))
    .filter(a => (a.dias === 0 || a.dias === 2) && !avisosFechados.has(a.r.id))
    .sort((a, b) => a.dias - b.dias || semAcento(a.r.nome).localeCompare(semAcento(b.r.nome)));
  $('#avisos').innerHTML = lista.map(({r, dias}) => {
    const nome = `<b>${esc(r.nome)}</b>`;
    const tel = digitos(r.telefone);
    const foto = fotoValida(r.foto);
    fotoBoa(r); // já vai buscando a foto em alta qualidade
    return `<div class="aviso-niver ${dias ? '' : 'hoje'}">
      ${foto ? `<img class="foto-niver" src="${r.foto}" alt="">` : `<span class="icone">${ICONE_BOLO}</span>`}
      <div class="txt"><small>${dias ? 'Daqui a 2 dias' : 'Aniversário hoje'}</small>
        <p>${dias ? `Daqui a 2 dias vai ser o aniversário de ${nome}. Se adiante, dê os parabéns!` : `Dê parabéns para ${nome} pelo seu dia de aniversário!`}</p>
        ${tel.length >= 10 || foto ? `<div class="acoes-niver"><button type="button" class="enviar-foto" data-enviar-foto="${esc(r.id)}">${ICONE_WHATS}Mandar parabéns${foto ? ' com foto' : ''}</button></div>` : ''}
        </div>
      <button type="button" data-fechar-aviso="${esc(r.id)}" aria-label="Fechar aviso de ${esc(r.nome)}">&times;</button></div>`;
  }).join('');
}
document.addEventListener('click', e => {
  const env = e.target.closest('[data-enviar-foto]'); if (!env) return;
  e.preventDefault(); e.stopPropagation();
  const r = registros.find(x => x.id === env.dataset.enviarFoto); if (!r) return;
  if (env.closest('#avisos')) fecharAviso(r.id); // já deu os parabéns: o bilhete não volta hoje
  enviarParabens(r);
}, true);
$('#avisos').addEventListener('click', e => {
  const b = e.target.closest('[data-fechar-aviso]'); if (!b) return;
  fecharAviso(b.dataset.fecharAviso);
});
$('#avisos').addEventListener('pointerenter', () => clearTimeout(avisoTimer));
$('#avisos').addEventListener('pointerleave', () => { if (!$('#avisos').classList.contains('escondido')) agendarSumir(); });
/* o bilhete fica um tempo na tela, some sozinho e volta depois de alguns minutos (ou quando a pessoa volta para o site).
   Fechou no X ou mandou os parabéns: não volta mais hoje. */
const AVISO_FICA = 45e3, AVISO_VOLTA = 4 * 60e3;
let avisoTimer = null, avisoVolta = null;
function fecharAviso(id) {
  avisosFechados.add(id);
  try { localStorage.setItem('cnc-niver-fechados', JSON.stringify({dia: diaHoje(), ids: [...avisosFechados]})); } catch {}
  desenharAvisos();
}
function agendarSumir() {
  clearTimeout(avisoTimer);
  avisoTimer = setTimeout(() => { $('#avisos').classList.add('escondido'); clearTimeout(avisoVolta); avisoVolta = setTimeout(mostrarAvisos, AVISO_VOLTA); }, AVISO_FICA);
}
function mostrarAvisos() {
  if ($('#tela-app').style.display !== 'block') return;
  $('#avisos').classList.remove('escondido');
  if ($('#avisos').children.length) agendarSumir();
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && $('#avisos').classList.contains('escondido')) mostrarAvisos(); });
function mensagemParabens(r) { // texto oficial da CNC (pode ser editado na janela antes de enviar)
  return `Hoje celebramos com alegria a sua vida! 🎉🩵

Que Deus continue conduzindo seus passos, fortalecendo sua fé e derramando sobre você graça, sabedoria e muitas bênçãos. Que este novo ciclo seja marcado pela presença do Senhor, por crescimento espiritual, novas experiências com Ele e pelo cumprimento dos propósitos que preparou para sua vida.

Que sua vida transborde da presença de Deus, que seu coração transborde de fé e gratidão e que, por onde você passar, seja instrumento para transbordar o amor de Cristo na vida de outras pessoas.

Que nunca faltem motivos para agradecer, fé para prosseguir e um coração disposto a viver tudo aquilo que Deus tem para você!

Nós, da CNC, desejamos a você um lindo, feliz e abençoado aniversário. 🩵`;
}
function dataUrlParaArquivo(dataUrl, nome) {
  const [cab, b64] = dataUrl.split(',');
  const tipo = cab.slice(5, cab.indexOf(';'));
  const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
  return new File([bytes], nome, {type: tipo});
}
function paraPng(arquivo) {
  return new Promise((ok, erro) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
      c.getContext('2d').drawImage(img, 0, 0); c.toBlob(b => b ? ok(b) : erro(new Error('falha')), 'image/png');
    };
    img.onerror = erro; img.src = URL.createObjectURL(arquivo);
  });
}
/* Parabéns com foto: vai como uma foto com legenda (a mensagem pronta), na qualidade em que a foto de perfil foi colocada.
   No celular abre o "Compartilhar": escolha o WhatsApp e a pessoa. No computador: copia a foto e abre a conversa
   com a mensagem pronta; é só colar (Ctrl+V) a foto. */
const fotoCache = new Map(); // id da ficha -> Promise<File|null> (foto original guardada no Drive)
function fotoBoa(r) {
  if (!NUVEM || !r.fotoOriginal || !pode('membros.ver')) return Promise.resolve(null);
  const chave = r.id + '|' + r.fotoOriginal;
  if (!fotoCache.has(chave)) fotoCache.set(chave, chamar('fotoMembroBaixar', {id: r.id})
    .then(x => arquivoDeBase64(x.dados, 'parabens-' + (semAcento(r.nome).split(' ')[0] || 'membro') + '.' + ((x.nome || '').split('.').pop() || 'jpg').toLowerCase(), x.tipo))
    .catch(() => { fotoCache.delete(chave); return null; }));
  return fotoCache.get(chave);
}
async function enviarParabens(r) {
  const tel = digitos(r.telefone), celular = matchMedia('(pointer: coarse)').matches;
  const pequena = fotoValida(r.foto) ? dataUrlParaArquivo(r.foto, 'parabens-' + (semAcento(r.nome).split(' ')[0] || 'membro') + '.jpg') : null;
  const busca = fotoBoa(r);
  let arq = pequena, pronta = false;
  // janela antes de enviar: a foto em alta qualidade e a mensagem pronta, que dá para mudar
  abrirFolha(cabFolha('Parabéns para ' + esc((r.nome || '').trim().split(/\s+/)[0]), 'A foto vai em alta qualidade, com a mensagem como legenda. Pode mudar o texto antes de enviar.') + `
    <div class="pb-caixa">${pequena || fotoValida(r.foto) ? `<img class="pb-foto" id="pb-foto" src="${esc(r.foto)}" alt="Foto de ${esc(r.nome)}">` : ''}
      <label class="fc-rot" for="pb-msg">Mensagem (legenda da foto)</label>
      <textarea id="pb-msg" class="pb-msg" rows="7">${esc(mensagemParabens(r))}</textarea></div>
    <div class="esc-pub md-whats-ops">${!celular && navigator.canShare ? `<button type="button" class="pub-op" id="pb-share" disabled><span class="pub-ic verde">${ICONE_WHATS}</span><b>Enviar pelo WhatsApp do computador</b><small>Abre o Compartilhar do Windows/Mac: escolha o WhatsApp e a pessoa. A foto e a mensagem vão juntas</small></button>` : ''}
      <button type="button" class="pub-op" id="pb-ir" disabled><span class="pub-ic ${celular ? 'verde' : ''}">${celular ? ICONE_WHATS : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/></svg>'}</span><b>${celular ? 'Enviar no WhatsApp' : 'Copiar a foto e abrir a conversa'}</b><small id="pb-prep">Preparando a foto em alta qualidade...</small></button></div>
    ${pequena && !r.fotoOriginal ? '<p class="esc-dica pb-dica">💡 Esta foto foi salva antes do site guardar a original, por isso está em qualidade menor. Para mandar em alta qualidade, abra a ficha e coloque a foto de novo.</p>' : ''}`);
  const pronto = boa => {
    if (!$('#pb-ir')) return;
    if (boa) { arq = boa; const u = URL.createObjectURL(boa); const im = $('#pb-foto'); if (im) { im.onload = () => setTimeout(() => URL.revokeObjectURL(u), 1000); im.src = u; } }
    pronta = true; $('#pb-ir').disabled = false;
    const sh = $('#pb-share'); if (sh) { if (arq && navigator.canShare({files: [arq]})) sh.disabled = false; else sh.remove(); }
    $('#pb-prep').textContent = !arq ? 'Sem foto na ficha: vai só a mensagem' : celular ? 'Toque e escolha o WhatsApp e a pessoa' : 'A foto é copiada e o WhatsApp abre na conversa';
  };
  busca.then(pronto, () => pronto(null));
  setTimeout(() => { if (!pronta) pronto(null); }, 20000); // demorou demais: segue com a foto da ficha
  $('#pb-ir').addEventListener('click', async () => {
    const msg = $('#pb-msg').value.trim() || mensagemParabens(r);
    const abrirConversa = () => tel.length >= 10 ? window.open(`https://wa.me/55${tel}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener') : window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank', 'noopener');
    if (!arq) { abrirConversa(); fecharFolha(); return; }
    if (celular && navigator.share && (!navigator.canShare || navigator.canShare({files: [arq]}))) {
      try { await navigator.share({files: [arq], text: msg}); fecharFolha(); }
      catch (err) { if (err.name !== 'AbortError') aviso('Não consegui abrir o Compartilhar: ' + err.message, true); }
      return;
    }
    const copiar = async () => { try { await navigator.clipboard.write([new ClipboardItem({'image/png': await paraPng(arq)})]); return true; } catch { return false; } };
    const copiou = !celular && await copiar();
    if (!copiou) baixar(arq, arq.name);
    abrirConversa();
    if (celular) { fecharFolha(); aviso('A foto foi salva no celular. Na conversa do WhatsApp, toque no clipe 📎, escolha a foto e envie junto com a mensagem.'); return; }
    // computador: o link do WhatsApp só leva texto; a foto vai colando (Ctrl+V). Deixa o passo a passo na tela.
    const mac = /Mac/.test(navigator.platform);
    abrirFolha(cabFolha('Falta só colar a foto', 'O WhatsApp abriu na conversa com a mensagem escrita.')
      + `<ol class="pb-passos"><li>${copiou ? '✅ A foto já está <b>copiada</b>.' : '✅ A foto foi <b>baixada</b> no computador.'}</li>
        <li>No WhatsApp, clique na caixa de mensagem e aperte <b>${copiou ? (mac ? 'Cmd+V' : 'Ctrl+V') : 'o clipe 📎 > Fotos e vídeos'}</b>${copiou ? '' : ' e escolha a foto baixada'}.</li>
        <li>A foto aparece com a mensagem como legenda. É só apertar <b>Enviar</b>.</li></ol>
      <div class="esc-folha-rodape"><button type="button" class="pilula claro peq" id="pb-copiar-de-novo">Copiar a foto de novo</button><button type="button" class="pilula peq" data-fechar>Pronto</button></div>`);
    $('#pb-copiar-de-novo').addEventListener('click', async () => aviso(await copiar() ? 'Foto copiada de novo.' : 'Não consegui copiar. Use o clipe 📎 do WhatsApp.', true));
  });
  $('#pb-share')?.addEventListener('click', async () => {
    const msg = $('#pb-msg').value.trim() || mensagemParabens(r);
    try { await navigator.share({files: [arq], text: msg}); fecharFolha(); }
    catch (err) { if (err.name !== 'AbortError') aviso('O Compartilhar não abriu aqui. Use “Copiar a foto e abrir a conversa”.', true); }
  });
}
function atualizarTudo() { desenharAvisos(); desenharTopo(); desenharNumeros(); desenharAniversariantes(); desenharUltimos(); desenharBuscaRapida(); desenharLista(); desenharAgenda(); desenharProximos(); }

/* ---------- ficha ---------- */
const form = $('#form-ficha');
/* ---------- várias opções em etiquetas coloridas (escalas e cargo) ---------- */
const ESCALAS = ['Diácono', 'Recepção', 'Intercessão', 'Ofertório', 'Mídia', 'Projeção', 'Louvor'];
const CARGOS = ['Diácono', 'Diaconisa', 'Pastor', 'Pastora'];
const COR_ETIQUETA = {diacono: 'c1', diaconisa: 'c1', recepcao: 'c2', intercessao: 'c3', intersecao: 'c3', ofertorio: 'c4', midia: 'c5', projecao: 'c6', louvor: 'c8', pastor: 'c7', pastora: 'c7'};
const corEtiqueta = t => COR_ETIQUETA[semAcento(t).replace(/\s+/g, '')] || 'c0';
function montarEtiquetas(el, opcoes) {
  const oculto = el.querySelector('input[type=hidden]'), lista = el.querySelector('.et-lista'), dig = el.querySelector('.et-digita'), menu = el.querySelector('.et-menu');
  const valores = () => separarAreas(oculto.value);
  const canon = t => opcoes.find(o => semAcento(o) === semAcento(t)) || t.trim().replace(/\s+/g, ' ');
  const gravar = vs => {
    oculto.value = [...new Map(vs.map(v => [semAcento(v), v])).values()].join(', ');
    desenhar(); el.dispatchEvent(new Event('change', {bubbles: true}));
  };
  function desenharMenu() {
    const ja = valores().map(semAcento), t = semAcento(dig.value), livre = dig.value.trim().replace(/\s+/g, ' ');
    const ops = opcoes.filter(o => !ja.includes(semAcento(o)) && semAcento(o).includes(t));
    const extra = livre && !opcoes.some(o => semAcento(o) === t) && !ja.includes(t)
      ? `<button type="button" class="et-op" data-poe="${esc(livre)}"><span class="et c0">${esc(livre)}</span><small>adicionar</small></button>` : '';
    menu.innerHTML = ops.map(o => `<button type="button" class="et-op" data-poe="${esc(o)}"><span class="et ${corEtiqueta(o)}">${esc(o)}</span></button>`).join('') + extra
      || '<div class="et-vazio">Todas as opções já foram escolhidas</div>';
  }
  function desenhar() {
    lista.innerHTML = valores().map(v => `<span class="et ${corEtiqueta(v)}">${esc(v)}<button type="button" data-tira="${esc(v)}" aria-label="Remover ${esc(v)}">&times;</button></span>`).join('');
    dig.placeholder = valores().length ? 'Adicionar' : 'Escolha ou digite';
    if (!menu.hidden) desenharMenu();
  }
  const abrir = () => { menu.hidden = false; el.classList.add('aberto'); desenharMenu(); };
  const fechar = () => { menu.hidden = true; el.classList.remove('aberto'); };
  el.addEventListener('click', e => {
    const tira = e.target.closest('[data-tira]');
    if (tira) { gravar(valores().filter(v => v !== tira.dataset.tira)); return; }
    const poe = e.target.closest('[data-poe]');
    if (poe) { dig.value = ''; gravar([...valores(), canon(poe.dataset.poe)]); desenharMenu(); dig.focus(); return; }
    if (e.target.closest('.et-seta')) { menu.hidden ? abrir() : fechar(); return; }
    if (e.target.closest('.et-caixa')) { dig.focus(); abrir(); }
  });
  dig.addEventListener('input', abrir);
  dig.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      const p = menu.hidden ? null : menu.querySelector('[data-poe]');
      if (dig.value.trim() && p) { const v = p.dataset.poe; dig.value = ''; gravar([...valores(), canon(v)]); desenharMenu(); }
    } else if (e.key === 'Backspace' && !dig.value && valores().length) gravar(valores().slice(0, -1));
    else if (e.key === 'Escape') fechar();
    else if (e.key === 'ArrowDown') abrir();
  });
  document.addEventListener('click', e => { if (!e.composedPath().includes(el)) fechar(); });
  el.desenhar = desenhar;
  desenhar();
}
montarEtiquetas($('#et-areas'), ESCALAS);
montarEtiquetas($('#et-cargo'), CARGOS);
/* restrição de dia por escala: guardada como texto, ex.: "Recepção: só domingo; Ofertório: só quinta" */
const DIAS_REST = [['', 'Quinta e domingo'], ['só quinta', 'Só quinta'], ['só domingo', 'Só domingo']];
const lerRestricoes = t => Object.fromEntries(String(t || '').split(';').map(x => x.split(':'))
  .filter(p => p.length === 2 && p[1].trim()).map(([a, d]) => [semAcento(a), d.trim().toLowerCase()]));
function gravarRestricoes(r) {
  form.restricoes.value = separarAreas(form.servindoQual.value).filter(a => r[semAcento(a)]).map(a => `${a}: ${r[semAcento(a)]}`).join('; ');
}
function desenharRestricoes() {
  const areas = separarAreas(form.servindoQual.value), r = lerRestricoes(form.restricoes.value);
  gravarRestricoes(r); // tira as restrições de escalas que foram removidas
  $('#restricoes').hidden = !areas.length;
  $('#restricoes-lista').innerHTML = areas.map(a => `<div class="rest-linha"><span class="et ${corEtiqueta(a)}">${esc(a)}</span><div class="rest-dias">${
    DIAS_REST.map(([v, t]) => `<button type="button" data-area="${esc(a)}" data-dia="${v}" class="${(r[semAcento(a)] || '') === v ? 'ativo' : ''}">${t}</button>`).join('')}</div></div>`).join('');
}
$('#restricoes-lista').addEventListener('click', e => {
  const b = e.target.closest('[data-dia]'); if (!b) return;
  const r = lerRestricoes(form.restricoes.value); r[semAcento(b.dataset.area)] = b.dataset.dia;
  gravarRestricoes(r); desenharRestricoes();
});
// "Já está servindo na CNC?" só para membros; "Tem interesse em servir?" some para quem já serve
const marcadoForm = nome => form.querySelector(`input[name="${nome}"]:checked`)?.value;
function atualizarCaminhada() {
  const membro = marcadoForm('situacao') === 'Membro';
  $('#campo-servindo').hidden = !membro;
  $('#campo-interesse').hidden = membro && marcadoForm('servindoCNC') === 'Sim';
}
function atualizarQual() {
  atualizarCaminhada();
  $$('.etiquetas').forEach(el => el.desenhar && el.desenhar());
  desenharRestricoes();
  $$('.qual').forEach(q => {
    const marcado = form.querySelector(`input[name="${q.dataset.se}"]:checked`);
    q.classList.toggle('ver', marcado?.value === 'Sim');
  });
}
form.addEventListener('change', atualizarQual);
$('#f-tel').addEventListener('input', e => { e.target.value = mascaraTel(e.target.value); });
function novaFicha() {
  form.reset();
  form.id.value = ''; form.criadoEm.value = '';
  $('#ficha-titulo').textContent = 'Nova ficha';
  $('#btn-excluir').style.display = 'none';
  $('#btn-whats').style.display = 'none';
  $('#carimbo').textContent = '';
  fichaSoLer(false);
  $('#ficha-niver').hidden = true;
  form.foto.value = ''; fotoOriginalNova = null;
  for (const n of ['servindoQual', 'cargoQual', 'restricoes']) form[n].value = ''; // campos escondidos não voltam com o reset
  mostrarFoto(); ajustarObsTravada();
  atualizarQual();
  atualizarPrevia();
}
/* observação travada: só o administrador escreve; os outros só leem (e não aparece se estiver vazia) */
function ajustarObsTravada() {
  const t = $('#f-obs-travada'), adm = ehAdmin();
  t.readOnly = !adm; t.closest('.fc-campo').classList.toggle('so-adm', !adm);
  $('#obs-travada-campo').hidden = !t.value.trim(); // só aparece na ficha que tem (hoje: só uma)
  $('#obs-travada-dica').textContent = adm ? 'só o administrador escreve, muda ou apaga' : 'colocada pelo administrador; não dá para mudar';
}
function abrirFicha(id) {
  const r = registros.find(x => x.id === id); if (!r) return;
  if (!pode('membros.ver')) { semPermissao(); return; }
  novaFicha();
  for (const el of form.elements) {
    if (!el.name || !(el.name in r)) continue;
    if (el.type === 'radio') el.checked = el.value === r[el.name];
    else el.value = r[el.name] ?? '';
  }
  mostrarFoto(); ajustarObsTravada();
  $('#ficha-titulo').textContent = 'Editar cadastro';
  $('#btn-excluir').style.display = '';
  const niver = textoAniversario(r);
  $('#ficha-niver').hidden = !niver;
  $('#ficha-niver').innerHTML = niver && `<i class="bolinho">${ICONE_BOLO}</i>${niver}`;
  const tel = digitos(r.telefone);
  if (tel.length >= 10) { $('#btn-whats').href = 'https://wa.me/55' + tel; $('#btn-whats').style.display = ''; }
  $('#carimbo').textContent = [r.criadoEm && 'Cadastrado em ' + dataBR(r.criadoEm) + (r.criadoPor ? ' por ' + r.criadoPor : ''),
    r.atualizadoEm && r.atualizadoEm !== r.criadoEm && 'atualizado em ' + dataBR(r.atualizadoEm) + (r.atualizadoPor ? ' por ' + r.atualizadoPor : '')].filter(Boolean).join(', ');
  const trav = fichaTravada(r.id);
  fichaSoLer(!pode('membros.editar') || trav);
  $('#ficha-so-ler span').innerHTML = trav ? 'Esta ficha está <b>travada</b> para o seu acesso: você pode ver, mas não mudar nada.' : 'Você pode <b>ver</b> esta ficha, mas não editar.';
  if (trav) $('#btn-excluir').hidden = true;
  atualizarQual();
  atualizarPrevia();
  irPara('ficha');
}
// ficha travada para este acesso (o administrador escolhe na aba Equipe)
const fichaTravada = id => !ehAdmin() && (sessao()?.travadas || []).includes(id);
// quem só pode ver: campos travados, sem Salvar
function fichaSoLer(sim) {
  $('#ficha-so-ler').hidden = !sim;
  $('#form-ficha').classList.toggle('so-ler', sim);
  $$('#form-ficha input, #form-ficha select, #form-ficha textarea').forEach(el => { if (el.type !== 'hidden') el.disabled = sim; });
  $('#btn-salvar').hidden = sim; $('#btn-excluir').hidden = sim && !pode('membros.excluir');
  $('#btn-foto').hidden = sim; $('#btn-foto-remover').hidden = sim; $('#foto-previa').style.pointerEvents = sim ? 'none' : '';
  $('#btn-cancelar').textContent = sim ? 'Voltar' : 'Cancelar';
}
/* ---------- coluna azul: prévia da pessoa e etapas ---------- */
function atualizarPrevia() {
  $('#prev-nome').textContent = $('#f-nome').value.trim() || 'Nova pessoa';
  $('#prev-sub').textContent = [idade($('#f-nasc').value), $('#f-civil').value].filter(Boolean).join(' · ') || 'Preencha os dados da ficha';
}
['#f-nome', '#f-nasc', '#f-civil'].forEach(s => { $(s).addEventListener('input', atualizarPrevia); $(s).addEventListener('change', atualizarPrevia); });
$$('.fc-passos a').forEach(a => a.addEventListener('click', e => {
  e.preventDefault(); $(a.getAttribute('href')).scrollIntoView({behavior: 'smooth', block: 'start'});
}));
window.addEventListener('scroll', () => {
  if (!$('#vista-ficha').classList.contains('ativa')) return;
  let atual = 'fc-s1';
  $$('.fc-secao').forEach(sec => { if (sec.getBoundingClientRect().top < innerHeight * .4) atual = sec.id; });
  if (innerHeight + scrollY >= document.body.scrollHeight - 4) atual = 'fc-s3';
  $$('.fc-passos a').forEach(a => a.classList.toggle('ativo', a.getAttribute('href') === '#' + atual));
}, {passive: true});

/* ---------- foto de perfil ---------- */
const ICONE_CAMERA = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>';
function mostrarFoto() {
  const f = form.foto.value;
  $('#foto-previa').innerHTML = fotoValida(f) ? `<img src="${f}" alt="Foto de perfil">` : ICONE_CAMERA;
  $('#btn-foto').textContent = f ? 'Trocar foto' : 'Adicionar foto';
  $('#btn-foto-remover').style.display = f ? '' : 'none';
}
// Reduz a imagem para um quadrado pequeno: cabe numa célula da planilha (limite de 50 mil caracteres)
function reduzirFoto(arquivo) {
  return new Promise((ok, erro) => {
    const url = URL.createObjectURL(arquivo);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const lado = Math.min(img.naturalWidth, img.naturalHeight);
      const sx = (img.naturalWidth - lado) / 2, sy = (img.naturalHeight - lado) / 2;
      for (const [tam, q] of [[320, .82], [256, .78], [200, .72], [160, .65], [128, .6]]) {
        const c = document.createElement('canvas');
        c.width = c.height = tam;
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, tam, tam);
        ctx.drawImage(img, sx, sy, lado, lado, 0, 0, tam, tam);
        const dados = c.toDataURL('image/jpeg', q);
        if (dados.length < 45000) return ok(dados);
      }
      erro(new Error('imagem grande demais'));
    };
    img.onerror = () => { URL.revokeObjectURL(url); erro(new Error('arquivo não é uma imagem válida')); };
    img.src = url;
  });
}
$('#btn-foto').addEventListener('click', () => $('#f-foto-arquivo').click());
$('#foto-previa').addEventListener('click', () => $('#f-foto-arquivo').click());
$('#btn-foto-remover').addEventListener('click', () => { form.foto.value = ''; fotoOriginalNova = null; mostrarFoto(); });
/* foto de perfil em alta qualidade: além da miniatura da planilha, guarda a foto como veio (para o WhatsApp) */
let fotoOriginalNova = null;
async function prepararOriginal(arq) {
  if (/^image\/(jpeg|png|webp)$/.test(arq.type) && arq.size <= 15 * 1048576) return arq; // já está boa: vai como veio
  try { // HEIC ou muito grande: vira JPEG de alta qualidade (até 4096 px no lado maior)
    const url = URL.createObjectURL(arq), img = new Image();
    await new Promise((ok, erro) => { img.onload = ok; img.onerror = erro; img.src = url; });
    URL.revokeObjectURL(url);
    const k = Math.min(1, 4096 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const b = await new Promise(ok => c.toBlob(ok, 'image/jpeg', .93));
    if (b) return new File([b], (arq.name || 'foto').replace(/\.[^.]+$/, '') + '.jpg', {type: 'image/jpeg'});
  } catch {}
  return arq.size <= 15 * 1048576 ? arq : null;
}
$('#f-foto-arquivo').addEventListener('change', async e => {
  const arq = e.target.files[0]; e.target.value = '';
  if (!arq) return;
  if (!arq.type.startsWith('image/')) { aviso('Escolha um arquivo de imagem.', true); return; }
  try { form.foto.value = await reduzirFoto(arq); mostrarFoto(); fotoOriginalNova = await prepararOriginal(arq); }
  catch (err) { aviso('Não consegui usar essa imagem: ' + err.message, true); }
});

form.addEventListener('submit', async e => {
  e.preventDefault();
  const dados = Object.fromEntries(new FormData(form));
  dados.nome = (dados.nome || '').trim().replace(/\s+/g, ' ');
  if (!dados.nome) { aviso('Preencha o nome completo.', true); $('#f-nome').focus(); return; }
  // perguntas escondidas não valem: quem não é membro não serve na CNC; quem já serve não precisa da pergunta de interesse
  if (dados.situacao !== 'Membro') dados.servindoCNC = '';
  if (dados.servindoCNC === 'Sim') dados.interesseServir = '';
  for (const [p, q] of [['serviuMinisterio', 'ministerioAnterior'], ['servindoCNC', 'servindoQual'], ['servindoCNC', 'restricoes'], ['servindoCNC', 'restricoesObs'], ['cargo', 'cargoQual'], ['interesseServir', 'interesseQual']])
    if (dados[p] !== 'Sim') dados[q] = '';
  const anterior = registros.find(r => r.id === dados.id) || {};
  const reg = {...anterior, ...dados};
  if (!reg.id) delete reg.id;
  const btn = $('#btn-salvar');
  carregando(btn, true);
  try {
    const salvo = await salvar(reg);
    if (NUVEM && fotoOriginalNova && salvo && salvo.foto) {
      try {
        const f = fotoOriginalNova, r = await chamar('fotoMembroEnviar', {id: salvo.id, tipo: f.type || 'image/jpeg', dados: await lerBase64(f)});
        const x = registros.find(y => y.id === salvo.id); if (x) x.fotoOriginal = r.fotoOriginal;
        fotoCache.delete(salvo.id);
      } catch (err) { aviso('A ficha foi salva, mas a foto em alta qualidade não subiu: ' + err.message, true); }
    }
    const perdidos = [reg.foto && planilhaSemFoto && 'a foto', reg.servindoCNC && planilhaSemServindo && 'a resposta "Já está servindo na CNC?"'].filter(Boolean);
    if (perdidos.length) aviso(`Ficha salva, mas ${perdidos.join(' e ')} ${perdidos.length > 1 ? 'não ficaram guardadas' : 'não ficou guardada'}: falta atualizar o script da planilha.`, true);
    else aviso(dados.id ? 'Cadastro atualizado!' : 'Ficha salva! Seja bem-vindo à família CNC Church.');
    novaFicha(); atualizarTudo(); irPara(dados.id ? 'lista' : 'inicio');
  } catch (err) { aviso('Não foi possível salvar: ' + err.message, true); }
  finally { carregando(btn, false); }
});
$('#btn-cancelar').addEventListener('click', () => { novaFicha(); irPara('inicio'); });
let excluindo = null;
function pedirExclusao(id) {
  if (fichaTravada(id)) { aviso('Esta ficha está travada para o seu acesso.', true); return; }
  const r = registros.find(x => x.id === id); if (!r) return;
  excluindo = id;
  $('#veu-texto').textContent = `A ficha de ${r.nome} será apagada ${NUVEM ? 'da página e da planilha' : 'deste aparelho'} e não poderá ser recuperada.`;
  $('#veu').classList.add('ver');
}
$('#btn-excluir').addEventListener('click', () => pedirExclusao(form.id.value));
$('#veu-nao').addEventListener('click', () => { excluindo = null; $('#veu').classList.remove('ver'); });
$('#veu-sim').addEventListener('click', async () => {
  const btn = $('#veu-sim'); carregando(btn, true);
  try {
    const naFicha = excluindo === form.id.value && $('#vista-ficha').classList.contains('ativa');
    await excluir(excluindo);
    excluindo = null;
    $('#veu').classList.remove('ver');
    aviso('Ficha excluída.'); atualizarTudo();
    if (naFicha) { novaFicha(); irPara('lista'); }
  } catch (err) { aviso('Não foi possível excluir: ' + err.message, true); }
  finally { carregando(btn, false); }
});

/* ---------- exportar ---------- */
$('#btn-exportar').addEventListener('click', () => {
  const cols = [['nome','Nome completo'],['nascimento','Data de nascimento'],['telefone','Telefone / WhatsApp'],['estadoCivil','Estado civil'],
    ['igrejaAnterior','Igreja anterior'],['batizado','Batizado nas águas'],['serviuMinisterio','Já serviu em ministério'],['ministerioAnterior','Qual ministério'],['servindoCNC','Já está servindo na CNC'],['servindoQual','Escalas em que serve na CNC'],['restricoes','Restrição de dia'],['restricoesObs','Outra restrição'],
    ['cargo','Cargo eclesiástico'],['cargoQual','Qual cargo'],['interesseServir','Interesse em servir'],['interesseQual','Qual ministério (interesse)'],
    ['situacao','Situação'],['obsTravada','Observação travada'],['observacoes','Observações'],['criadoEm','Cadastrado em']];
  const cel = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  const csv = '﻿' + [cols.map(c => cel(c[1])).join(';'), ...ordenados().map(r => cols.map(c => cel(r[c[0]])).join(';'))].join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], {type: 'text/csv;charset=utf-8'}));
  a.download = 'cnc-church-membros-' + new Date().toISOString().slice(0, 10) + '.csv';
  a.click(); URL.revokeObjectURL(a.href);
});

/* =================== AGENDA =================== */
const CHAVE_AGENDA = 'cnc-agenda-v1';
const FUNCOES = ['Diácono', 'Recepção', 'Intercessão', 'Ofertório', 'Mídia', 'Projeção'];   // colunas da escala
const TIPOS = ['Culto', 'Santa Ceia', 'Evento', 'Reunião', 'Ensaio', 'Conferência', 'Outro'];
const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
let agenda = [], agendaOk = true, agendaErro = '', escPessoa = null;
const hojeAg = new Date();
let agAno = hojeAg.getFullYear(), agMes = hojeAg.getMonth(), agDia = '', agTipo = 'todos', agAba = 'lista';

const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dataDe = s => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };
const semestreDe = mes => mes < 6 ? 1 : 2;
const mesesDoSemestre = () => semestreDe(agMes) === 1 ? [0, 1, 2, 3, 4, 5] : [6, 7, 8, 9, 10, 11];
// escala de cada dia: {"Recepção": [{"id": "...", "n": "Anderson", "t": 1 (travado), "f": 1 (faltou)}], ...}
const chaveF = t => semAcento(t).replace(/\s+/g, ' ').replace('intersecao', 'intercessao');
const nomeFuncao = t => FUNCOES.find(f => chaveF(f) === chaveF(t)) || (chaveF(t) === chaveF('Santa Ceia') ? 'Santa Ceia' : String(t).trim());
function lerEscala(c) {
  let e; try { e = JSON.parse(c.escala || '{}'); } catch { e = {}; }
  if (!e || typeof e !== 'object' || Array.isArray(e)) e = {};
  const out = {};
  for (const [k, v] of Object.entries(e)) {
    const lista = Array.isArray(v) ? v : String(v || '').split(/\s*[,;\/]\s*|\s+e\s+/).filter(Boolean); // escala antiga: texto
    const f = nomeFuncao(k);
    out[f] = (out[f] || []).concat(lista.map(x => typeof x === 'string' ? {n: x.trim()} : {...x}).filter(x => x && x.n));
  }
  return out;
}
const cancelado = c => c.cancelado === 'Sim';
const horario = c => c.inicio ? (c.fim ? `${c.inicio} às ${c.fim}` : `às ${c.inicio}`) : '';
const dataLonga = d => `${['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'][d.getDay()]}, ${d.getDate()} de ${MESES[d.getMonth()].toLowerCase()}`;
const ordemAg = (a, b) => (a.data + (a.inicio || '99')).localeCompare(b.data + (b.inicio || '99'));

async function carregarAgenda() {
  if (!NUVEM) { try { agenda = JSON.parse(localStorage.getItem(CHAVE_AGENDA)) || []; } catch { agenda = []; } agendaOk = true; return; }
  try { agenda = (await chamar('agendaListar')).compromissos || []; agendaOk = true; }
  catch (err) { agenda = []; agendaOk = false; agendaErro = err.message; }
}
async function salvarCompromisso(c) {
  if (NUVEM) {
    const salvo = (await chamar('agendaSalvar', {compromisso: c})).compromisso;
    const i = agenda.findIndex(x => x.id === salvo.id); i >= 0 ? agenda[i] = salvo : agenda.push(salvo);
    return salvo;
  }
  const agora = new Date().toISOString();
  if (!c.id) { c.id = 'c' + Date.now() + Math.random().toString(16).slice(2, 6); c.criadoEm = agora; }
  c.atualizadoEm = agora;
  const i = agenda.findIndex(x => x.id === c.id); i >= 0 ? agenda[i] = c : agenda.push(c);
  localStorage.setItem(CHAVE_AGENDA, JSON.stringify(agenda));
  return c;
}
async function excluirCompromisso(id) {
  if (NUVEM) await chamar('agendaExcluir', {id});
  agenda = agenda.filter(c => c.id !== id);
  if (!NUVEM) localStorage.setItem(CHAVE_AGENDA, JSON.stringify(agenda));
}

// aniversários dos membros que caem num mês
function aniversariosDoMes(ano, mes) {
  return registros.map(r => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(r.nascimento || '');
    if (!m || +m[2] - 1 !== mes) return null;
    let dia = +m[3]; const ultimo = new Date(ano, mes + 1, 0).getDate(); if (dia > ultimo) dia = ultimo; // 29/02
    return {aniversario: true, id: 'niver-' + r.id, membro: r, data: iso(new Date(ano, mes, dia)), titulo: 'Aniversário de ' + (r.nome || '').trim(), anos: ano - +m[1]};
  }).filter(Boolean);
}
function itensDoMes(ano, mes) {
  const pref = `${ano}-${String(mes + 1).padStart(2, '0')}-`;
  return [...agenda.filter(c => (c.data || '').startsWith(pref)), ...aniversariosDoMes(ano, mes)].sort(ordemAg);
}
const passaTipo = it => agTipo === 'todos' || (agTipo === 'aniversarios' ? it.aniversario : !it.aniversario && (it.tipo || 'Outro') === agTipo);

const classeTipo = t => 'tp-' + semAcento(t || 'Outro').replace(/\s+/g, '');
function itemAgenda(it) {
  const d = dataDe(it.data), passado = it.data < iso(new Date());
  const dia = `<span class="ag-dia"><b>${d.getDate()}</b><small>${SEMANA[d.getDay()]}</small></span>`;
  if (it.aniversario) {
    return `<div class="ag-item niver ${passado ? 'passado' : ''}"><button type="button" class="ag-abrir" data-ag-membro="${esc(it.membro.id)}">${dia}
      <span class="ag-info"><span class="ag-tit">${esc(it.titulo)}</span><span class="ag-det">${it.anos > 0 && it.anos < 130 ? `Faz ${it.anos} anos` : 'Aniversário'}</span>
      <span class="ag-etq"><span class="selo tp-aniversario">${ICONE_BOLO} Aniversário</span></span></span></button></div>`;
  }
  const esc_ = lerEscala(it);
  const nomes = funcoesDo(it, esc_).filter(f => nomesDe(esc_[f]).length).map(f => `${rotFuncaoHtml(f)}: <b>${esc(nomesDe(esc_[f]).join(', '))}</b>`).join(' · ');
  const grupo = diaDoGrupo(it);
  return `<div class="ag-item ${passado ? 'passado' : ''} ${cancelado(it) ? 'cancelado' : ''}"><button type="button" class="ag-abrir" data-ag="${esc(it.id)}">${dia}
    <span class="ag-info"><span class="ag-tit">${esc(it.titulo)}</span>
      <span class="ag-det">${esc([horario(it), it.local].filter(Boolean).join(' · ') || 'Horário a definir')}</span>
      ${it.ministrante ? `<span class="ag-det ag-min">🎤 Ministração: <b>${esc(it.ministrante)}</b></span>` : ''}
      ${cancelado(it) ? '<span class="ag-escala-linha"><b>Não haverá culto</b></span>' : nomes ? `<span class="ag-escala-linha">${nomes}</span>` : ''}
      <span class="ag-etq"><span class="selo ${classeTipo(it.tipo)}">${esc(it.tipo || 'Outro')}</span>${grupo ? `<span class="selo varios">${grupo}</span>` : ''}${it.ministerio ? `<span class="selo servir">${esc(it.ministerio)}</span>` : ''}</span></span></button>
    <a class="ml-whats" data-ag-whats="${esc(it.id)}" href="https://wa.me/?text=${encodeURIComponent(textoCompromisso(it))}" target="_blank" rel="noopener" title="Compartilhar no WhatsApp" aria-label="Compartilhar ${esc(it.titulo)} no WhatsApp">${ICONE_WHATS}</a></div>`;
}
function textoCompromisso(c) {
  const d = dataDe(c.data), e = lerEscala(c);
  const escala = cancelado(c) ? '' : funcoesDo(c, e).filter(f => nomesDe(e[f]).length).map(f => `${rotuloFuncao(f)}: ${nomesDe(e[f]).join(', ')}`).join('\n');
  return [`*${c.titulo}*${cancelado(c) ? ' (NÃO HAVERÁ)' : ''}`, `📅 ${dataLonga(d)}${c.inicio ? ' · ' + horario(c) : ''}${diaDoGrupo(c) ? ' (' + diaDoGrupo(c).toLowerCase() + ')' : ''}`, c.local && `📍 ${c.local}`,
    c.ministrante && `🎤 Ministração: ${c.ministrante}`, c.ministerio && `Ministério: ${c.ministerio}`, (c.descricao || '').trim(), escala]
    .filter(Boolean).join('\n') + '\n\nCNC Church · Conectados no céu';
}

function desenharAgenda() {
  const sem = semestreDe(agMes), meses = mesesDoSemestre();
  $('#ag-semestre').textContent = sem + 'º semestre';
  $('#ag-ano').textContent = agAno;
  // resumo do topo
  const doSem = meses.flatMap(m => agenda.filter(c => (c.data || '').startsWith(`${agAno}-${String(m + 1).padStart(2, '0')}-`)));
  const prox = agenda.filter(c => c.data >= iso(new Date()) && !cancelado(c)).sort(ordemAg)[0];
  $('#ag-resumo').innerHTML = !agendaOk ? 'A agenda fica pronta assim que o script da planilha for atualizado.'
    : `${doSem.length ? `<b>${plural(doSem.length, '1 compromisso', doSem.length + ' compromissos')}</b> neste semestre.` : 'Nenhum compromisso neste semestre ainda.'}`
      + (prox ? ` Próximo: <b>${esc(prox.titulo)}</b>, ${dataLonga(dataDe(prox.data)).toLowerCase()}${prox.inicio ? ' às ' + esc(prox.inicio) : ''}.` : '');
  $('#ag-aviso').hidden = agendaOk;
  $('#ag-aviso').innerHTML = agendaOk ? '' : `<b>A planilha ainda não guarda a agenda.</b> Atualize o script da planilha (veja o README) e recarregue a página. Os aniversários já aparecem normalmente.`;
  // calendário do mês
  $('#ag-mes-nome').textContent = `${MESES[agMes]} ${agAno}`;
  const itensMes = itensDoMes(agAno, agMes);
  const primeiro = new Date(agAno, agMes, 1).getDay(), ultimo = new Date(agAno, agMes + 1, 0).getDate(), hoje = iso(new Date());
  let cal = SEMANA.map(s => `<span class="ag-sem">${s[0].toUpperCase()}</span>`).join('') + '<span></span>'.repeat(primeiro);
  for (let d = 1; d <= ultimo; d++) {
    const dia = iso(new Date(agAno, agMes, d)), doDia = itensMes.filter(i => i.data === dia);
    const marcas = [doDia.some(i => !i.aniversario) && '<i class="m-ev"></i>', doDia.some(i => i.aniversario) && '<i class="m-ni"></i>'].filter(Boolean).join('');
    cal += `<button type="button" class="ag-d ${dia === hoje ? 'hoje' : ''} ${dia === agDia ? 'sel' : ''} ${doDia.length ? 'tem' : ''}" data-ag-dia="${dia}" aria-label="${d} de ${MESES[agMes]}${doDia.length ? ', ' + doDia.length + ' na agenda' : ''}">${d}<span>${marcas}</span></button>`;
  }
  $('#ag-cal').innerHTML = cal;
  // filtros por tipo (contam o semestre)
  const itensSem = meses.flatMap(m => itensDoMes(agAno, m));
  $('#ag-tipos').innerHTML = [['todos', 'Todos', itensSem.length], ...TIPOS.map(t => [t, t, itensSem.filter(i => !i.aniversario && (i.tipo || 'Outro') === t).length]),
    ['aniversarios', 'Aniversários', itensSem.filter(i => i.aniversario).length]]
    .map(([v, n, q]) => `<button type="button" data-ag-tipo="${v}" class="${agTipo === v ? 'ativo' : ''}">${n} <b>${q}</b></button>`).join('');
  // lista
  let itens = agDia ? itensDoMes(agAno, +agDia.slice(5, 7) - 1).filter(i => i.data === agDia) : itensSem;
  itens = itens.filter(passaTipo);
  $('#ag-limpar-dia').hidden = !agDia;
  $('#ag-contagem').textContent = agDia ? `${dataLonga(dataDe(agDia))}: ${plural(itens.length, '1 item', itens.length + ' itens')}` : `${plural(itens.length, '1 item', itens.length + ' itens')} no semestre`;
  if (!itens.length) {
    $('#ag-lista').innerHTML = `<div class="vazio">${agDia ? 'Nada marcado neste dia.' : 'Nada marcado neste semestre.'}${agendaOk ? ` <a href="#" data-ag-novo="${agDia}" style="color:var(--azul);font-weight:800">Novo compromisso${agDia ? ' neste dia' : ''}</a>` : ''}</div>`;
  } else {
    let html = '', mesAtual = -1;
    for (const it of itens) {
      const m = +it.data.slice(5, 7) - 1;
      if (m !== mesAtual && !agDia) { html += `<h4 class="ag-mes-tit">${MESES[m]}</h4>`; mesAtual = m; }
      html += itemAgenda(it);
    }
    $('#ag-lista').innerHTML = html;
  }
  desenharEscala();
  $$('[data-ag-aba]').forEach(b => b.classList.toggle('ativo', b.dataset.agAba === agAba));
  $('#ag-painel-lista').hidden = agAba !== 'lista'; $('#ag-painel-escala').hidden = agAba !== 'escala';
  $('.ag').classList.toggle('modo-escala', agAba === 'escala');
}

/* =================== ESCALA DO MÊS =================== */
const CEIA = 'Santa Ceia';
const TIPOS_ESCALA = ['Culto', CEIA];
const DIAS_NOME = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const DIA_REST = {'só quinta': 4, 'só domingo': 0};
const ICONE_TRAVA = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="10" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
const ICONE_ALERTA = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2.5 1.5 21h21L12 2.5zm-1 6.5h2v6h-2V9zm0 8h2v2h-2v-2z"/></svg>';
const horaCulto = c => c.inicio ? c.inicio.replace(':00', 'h').replace(':', 'h') : '';
const SETA_E = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>';
const SETA_D = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg>';

const chaveP = x => x.id || 'n:' + semAcento(x.n);
const pessoasAtivas = l => (l || []).filter(x => !x.f);
const membroDe = x => (x && x.id && registros.find(r => r.id === x.id)) || null;
function nomeCurto(r) {
  const p = (r.nome || '').trim().split(/\s+/).filter(Boolean);
  if (!p.length) return '';
  if (p.length > 1 && /^(pr|pra|pastor|pastora|dc|dca|diac|diacono|diaconisa|ev|miss|ap|bp)\.?$/.test(semAcento(p[0]))) return p[0] + ' ' + p[1]; // "Pr. Paulo", não só "Pr." 
  const xara = registros.some(o => o !== r && semAcento((o.nome || '').trim().split(/\s+/)[0]) === semAcento(p[0]));
  return xara ? [p[0], p.slice(1).find(w => w.length > 2) || p[1]].filter(Boolean).join(' ') : p[0];
}
const nomeDe = x => { const m = membroDe(x); return m ? nomeCurto(m) : x.n; };
const diaCurto = data => { const d = dataDe(data); return d ? `${SEMANA[d.getDay()]} ${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}` : ''; };
const dataCurta = s => { const d = new Date(s); return isNaN(d) ? '' : `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`; };
const naEscala = c => !c.aniversario && c.naEscala !== 'Não' && (c.naEscala === 'Sim' || TIPOS_ESCALA.includes(c.tipo) || Object.values(lerEscala(c)).some(l => l.length));
const funcoesDo = (c, e = lerEscala(c)) => [...FUNCOES, ...(c.tipo === CEIA ? [CEIA] : []),
  ...Object.keys(e).filter(k => !FUNCOES.includes(k) && !(k === CEIA && c.tipo === CEIA))];
const itensEscala = () => itensDoMes(agAno, agMes).filter(naEscala);
const chaveMes = () => `${escGrupo === 'geral' ? '' : escGrupo + '-'}${agAno}-${String(agMes + 1).padStart(2, '0')}`;
const colunasEsc = () => GRUPOS_ESC[escGrupo].funcs || FUNCOES;
const funcsDaVista = (c, e) => escGrupo === 'geral' ? funcoesDo(c, e) : colunasEsc();
const rotCurto = f => f === 'Mídia' ? 'Foto/Vídeo' : f === CEIA ? 'Santa Ceia' : f;
const nomeEscalaDe = f => { const g = grupoDaFuncao(f); return g === 'geral' ? `${rotCurto(f)} (escala geral)` : GRUPOS_ESC[g].nome === f ? `Escala da ${f}` : `${rotCurto(f)} (Escala da ${GRUPOS_ESC[g].nome})`; };
// a pessoa já está noutra escala no mesmo dia? (ex.: na Projeção da Mídia e na Intercessão)
const outrasEscalas = (e, f, x) => Object.entries(e).filter(([f2, l]) => f2 !== f && grupoDaFuncao(f2) !== grupoDaFuncao(f)
  && pessoasAtivas(l).some(y => chaveP(y) === chaveP(x))).map(([f2]) => f2);
const nomesDe = l => pessoasAtivas(l).map(nomeDe);

// restrição de dia vinda da ficha do membro ("Recepção: só domingo")
function foraDoDia(r, f, data) {
  const d = dataDe(data); if (!r || !d) return '';
  const v = Object.entries(lerRestricoes(r.restricoes)).find(([k]) => chaveF(k) === chaveF(f))?.[1];
  return v && v in DIA_REST && d.getDay() !== DIA_REST[v] ? v : '';
}
// quem pode fazer cada função: as escalas marcadas na ficha; diácono e Santa Ceia também pelo cargo
function fazFuncao(r, f) {
  const k = chaveF(f);
  if (r.servindoCNC === 'Sim' && separarAreas(r.servindoQual).some(a => chaveF(a) === k)) return true;
  if (k === 'diacono') return r.cargo === 'Sim' && /diacon/.test(semAcento(r.cargoQual));
  if (k === chaveF(CEIA)) return r.cargo === 'Sim' && !!(r.cargoQual || '').trim();
  return false;
}
function cargaDoMes(itens, funcs = null) {
  const m = {};
  for (const c of itens) if (!cancelado(c)) for (const [f, l] of Object.entries(lerEscala(c))) if (!funcs || funcs.includes(f)) for (const x of pessoasAtivas(l)) m[chaveP(x)] = (m[chaveP(x)] || 0) + 1;
  return m;
}
const escalaTexto = e => {
  const limpo = {};
  for (const [f, l] of Object.entries(e)) {
    if (!l.length && FUNCOES.includes(f)) continue;
    limpo[f] = l.map(x => Object.assign({n: x.n}, x.id ? {id: x.id} : {}, x.t ? {t: 1} : {}, x.f ? {f: 1} : {}));
  }
  return Object.keys(limpo).length ? JSON.stringify(limpo) : '';
};

/* ---------- configuração da escala (aba "Escala" da planilha) ---------- */
const CHAVE_ESC_CFG = 'cnc-escala-cfg';
const FIXOS_PADRAO = [
  {id: 'qui', titulo: 'Culto', tipo: 'Culto', regra: 'semanal', dia: 4, semana: 1, inicio: '', ativo: true},
  {id: 'dom', titulo: 'Culto', tipo: 'Culto', regra: 'semanal', dia: 0, semana: 1, inicio: '', ativo: true},
  {id: 'ceia', titulo: 'Culto de Santa Ceia', tipo: CEIA, regra: 'mensal', dia: 0, semana: 2, inicio: '', ativo: true}];
const QTD_PADRAO = {'Diácono': 1, 'Recepção': 2, 'Intercessão': 1, 'Ofertório': 1, 'Mídia': 1, 'Mídia·dom': 2, 'Projeção': 1, [CEIA]: 2};
let escCfg = {fixos: null, quantidades: null, pub: {}, qtdG: {}, nota: {}};
const fixos = () => escCfg.fixos || FIXOS_PADRAO;
// quantas pessoas por função; "Mídia·dom" = Foto/Vídeo aos domingos. A escala da Mídia/Intercessão guarda as suas à parte
const qtdDe = f => { const g = grupoDaFuncao(f.replace('·dom', '')), qg = escCfg.qtdG[g] || {}, q = escCfg.quantidades || {}; return qg[f] ?? q[f] ?? QTD_PADRAO[f] ?? 1; };
const funcsQtd = () => escGrupo === 'geral' ? [...FUNCOES.flatMap(f => f === 'Mídia' ? [f, 'Mídia·dom'] : [f]), CEIA] : colunasEsc().flatMap(f => f === 'Mídia' ? [f, 'Mídia·dom'] : [f]);
const rotQtd = f => f === 'Mídia·dom' ? `${rotuloFuncao('Mídia')} aos domingos` : rotuloFuncao(f);
const qtdNoDia = (qtd, f, c) => dataDe(c.data)?.getDay() === 0 && qtd[f + '·dom'] != null ? qtd[f + '·dom'] : qtd[f] ?? 1;
const NOTA_PADRAO = {midia: 'Aos domingos, duas pessoas na Foto/Vídeo para melhor divisão e cobertura do culto.', inter: ''};
const notaDe = g => escCfg.nota[g] ?? NOTA_PADRAO[g] ?? '';
async function carregarConfigEscala() {
  let regs = [];
  if (NUVEM) { try { regs = (await chamar('colecaoListar', {colecao: 'Escala'})).registros || []; } catch { regs = []; } }
  else { try { regs = JSON.parse(localStorage.getItem(CHAVE_ESC_CFG)) || []; } catch { regs = []; } }
  escCfg = {fixos: null, quantidades: null, pub: {}, qtdG: {}, nota: {}};
  for (const r of regs) {
    try {
      const m = String(r.id).match(/^(midia|inter)-(quantidades|nota)$/);
      if (m) { if (m[2] === 'nota') escCfg.nota[m[1]] = String(r.dados ?? ''); else escCfg.qtdG[m[1]] = JSON.parse(r.dados); }
      else if (r.id === 'fixos') escCfg.fixos = JSON.parse(r.dados);
      else if (r.id === 'quantidades') escCfg.quantidades = JSON.parse(r.dados);
      else if (String(r.id).startsWith('pub-')) escCfg.pub[r.id.slice(4)] = r.atualizadoEm || r.publicadoEm;
    } catch {}
  }
}
async function salvarConfigEscala(reg) {
  if (NUVEM) return (await chamar('colecaoSalvar', {colecao: 'Escala', registro: reg})).registro;
  let regs = []; try { regs = JSON.parse(localStorage.getItem(CHAVE_ESC_CFG)) || []; } catch {}
  reg = {...reg, atualizadoEm: new Date().toISOString()};
  const i = regs.findIndex(r => r.id === reg.id); i >= 0 ? regs[i] = reg : regs.push(reg);
  localStorage.setItem(CHAVE_ESC_CFG, JSON.stringify(regs));
  return reg;
}
function statusMes(itens) {
  const pub = escCfg.pub[chaveMes()];
  if (!pub) return ['rascunho', 'Rascunho · ainda não publicada'];
  return itens.some(c => (c.atualizadoEm || '') > pub) ? ['alterada', 'Alterada depois de publicar'] : ['publicada', 'Publicada em ' + dataCurta(pub)];
}

/* ---------- salvar sem travar a tela: cada dia é gravado logo depois da mudança ---------- */
const esperas = {}, filas = {}, emVoo = new Set();
function indicadorSalvando() {
  const n = Object.keys(esperas).length + emVoo.size, el = $('#esc-salvando');
  if (el) { el.textContent = n ? 'Salvando…' : ''; el.classList.toggle('ver', !!n); }
}
function salvarDia(c) {
  const p = (filas[c.id] || Promise.resolve()).then(async () => {
    try {
      if (NUVEM) { const salvo = (await chamar('agendaSalvar', {compromisso: {...c}})).compromisso; c.atualizadoEm = salvo.atualizadoEm; }
      else await salvarCompromisso(c);
    } catch (err) { aviso('Não foi possível salvar a escala: ' + err.message, true); }
  });
  filas[c.id] = p; emVoo.add(p); indicadorSalvando();
  p.finally(() => { emVoo.delete(p); if (filas[c.id] === p) delete filas[c.id]; indicadorSalvando(); desenharStatus(); });
  return p;
}
function gravarEscala(c, e) {
  c.escala = escalaTexto(e);
  c.atualizadoEm = new Date().toISOString();
  clearTimeout(esperas[c.id]);
  esperas[c.id] = setTimeout(() => { delete esperas[c.id]; salvarDia(c); }, 700);
  indicadorSalvando();
}
async function esperarSalvamentos() {
  for (const id of Object.keys(esperas)) { clearTimeout(esperas[id]); delete esperas[id]; const c = agenda.find(x => x.id === id); if (c) salvarDia(c); }
  await Promise.all([...emVoo]);
}
async function emLotes(lista, fn, n = 3) {
  let i = 0;
  const trabalhar = async () => { while (i < lista.length) { const k = i++; await fn(lista[k], k); } };
  await Promise.all(Array.from({length: Math.min(n, lista.length)}, trabalhar));
}

/* ---------- desenho da escala ---------- */
function chipPessoa(c, f, x, i, e = {}, ed = true) {
  const fora = !x.f && foraDoDia(membroDe(x), f, c.data);
  const outras = x.f ? [] : outrasEscalas(e, f, x);
  const cls = x.f ? 'falta' : fora ? 'alerta' : outras.length ? 'conflito' : x.t ? 'trava' : '';
  const dica = x.f ? 'Faltou neste dia' : fora ? `Faz ${f} ${fora}` : outras.length ? `Atenção: neste dia já está em ${outras.map(nomeEscalaDe).join(' e ')}`
    : x.t ? 'Travado: o aleatório não muda' : ed ? 'Clique para trocar ou substituir' : '';
  return `<span class="esc-p ${cls}" data-i="${i}"><button type="button" class="esc-nome" data-pessoa title="${esc(dica)}">${x.t && !x.f ? ICONE_TRAVA : ''}${fora || outras.length ? ICONE_ALERTA : ''}${esc(nomeDe(x))}</button>${ed ? `<button type="button" class="esc-x" data-tirar aria-label="Tirar ${esc(nomeDe(x))}">&times;</button>` : ''}</span>${
    outras.length && escGrupo !== 'geral' ? `<small class="esc-conf">⚠ já em ${esc(outras.map(nomeEscalaDe).join(', '))}</small>` : ''}`;
}
const rotuloFuncao = f => f === CEIA ? 'Servir a Santa Ceia' : f === 'Mídia' && escGrupo === 'midia' ? 'Foto / Vídeo' : f;
// cor de cada função: as mesmas das escalas na ficha do membro (Santa Ceia e funções extras ganharam cor própria)
const COR_FUNC = {c1: ['#DCE7FF', '#1D4EBA'], c2: ['#E3F4EC', '#14724C'], c3: ['#EDE7FA', '#5B3BB5'], c4: ['#FFF2DB', '#9A5B00'], c5: ['#E0F2FE', '#0369A1'],
  c6: ['#FCE7F3', '#BE185D'], c8: ['#FFE4DC', '#C2410C'], c9: ['#FBE3E7', '#A3122A'], c10: ['#DDF5F2', '#0F766E']};
const corFuncao = f => f === CEIA ? 'c9' : (c => c === 'c0' || c === 'c7' ? 'c10' : c)(corEtiqueta(f));
const misturar = (a, b, t) => '#' + [1, 3, 5].map(i => Math.round(parseInt(a.substr(i, 2), 16) * (1 - t) + parseInt(b.substr(i, 2), 16) * t).toString(16).padStart(2, '0')).join('');
const rotFuncaoHtml = f => `<i class="ag-f fx-${corFuncao(f)}">${esc(rotuloFuncao(f))}</i>`;
// eventos de vários dias: cada dia é um compromisso, ligados pelo mesmo "grupo"
const diasDoGrupo = c => c && c.grupo ? agenda.filter(x => x.grupo === c.grupo).sort(ordemAg) : [];
const diaDoGrupo = c => { const l = diasDoGrupo(c); return l.length > 1 ? `Dia ${l.findIndex(x => x.id === c.id) + 1} de ${l.length}` : ''; };
function celulaEscala(c, e, f) {
  const ed = podeEditarF(f);
  return `<div class="esc-cel fx-${corFuncao(f)}${ed ? '' : ' so-ler'}" data-item="${esc(c.id || '')}" data-func="${esc(f)}"><span class="esc-rot">${esc(rotuloFuncao(f))}</span><div class="esc-nomes">${
    (e[f] || []).map((x, i) => chipPessoa(c, f, x, i, e, ed)).join('')}${ed ? `<button type="button" class="esc-mais" data-mais aria-label="Adicionar em ${esc(rotuloFuncao(f))}" title="Adicionar pessoa (qualquer membro)">+</button>` : ''}</div></div>`;
}
function etiquetaDia(c) {
  if (cancelado(c)) return '<span class="esc-tag sem">Não haverá culto</span>';
  if (c.tipo === CEIA) return `<span class="esc-tag ceia">Santa Ceia${c.fixo ? ' · fixo' : ''}</span>`;
  const g = diaDoGrupo(c);
  if (!TIPOS_ESCALA.includes(c.tipo)) return `<span class="esc-tag evento">${esc(c.tipo === 'Evento' || !c.tipo ? 'Evento especial' : c.tipo)}${g ? ' · ' + g : ''}</span>`;
  return g ? `<span class="esc-tag evento">${g}</span>` : '';
}
function linhaEscala(c) {
  const e = lerEscala(c), d = dataDe(c.data);
  const cls = cancelado(c) ? 'sem' : c.tipo === CEIA ? 'ceia' : TIPOS_ESCALA.includes(c.tipo) ? '' : 'evento';
  const quando = `<button type="button" class="esc-quando" data-esc-dia="${esc(c.id)}" title="Editar este dia"><span class="ag-dia"><b>${d.getDate()}</b><small>${SEMANA[d.getDay()]}</small></span>
    <span class="esc-q"><b>${esc(c.titulo)}</b><small class="${c.inicio || cancelado(c) ? '' : 'sem-hora'}">${esc([horario(c), c.local].filter(Boolean).join(' · ') || 'Horário a definir')}</small>${c.ministrante ? `<small class="esc-min">🎤 ${esc(c.ministrante)}</small>` : ''}${etiquetaDia(c)}</span></button>`;
  if (cancelado(c)) return `<div class="esc-linha sem">${quando}<div class="esc-cancel">Não haverá culto neste dia</div></div>`;
  const extras = escGrupo === 'geral' ? funcoesDo(c, e).filter(f => !FUNCOES.includes(f)) : [];
  return `<div class="esc-linha ${cls}">${quando}${colunasEsc().map(f => celulaEscala(c, e, f)).join('')}${
    extras.map(f => `<div class="esc-extra"><span class="esc-extra-rot">${esc(rotuloFuncao(f))}<small>só neste dia</small></span>${celulaEscala(c, e, f)}</div>`).join('')}</div>`;
}
function desenharStatus() {
  const el = $('#esc-status'); if (!el) return;
  const [st, txt] = statusMes(itensEscala());
  el.className = 'esc-status ' + st; el.textContent = txt;
}
function desenharEscala() {
  if (!podeVerGrupo(escGrupo)) escGrupo = Object.keys(GRUPOS_ESC).find(podeVerGrupo) || 'geral';
  const itens = itensEscala(), cols = colunasEsc(), ed = podeEditarGrupo(escGrupo), geral = escGrupo === 'geral';
  const grupos = Object.keys(GRUPOS_ESC).filter(podeVerGrupo);
  $('#esc-grupos').hidden = grupos.length < 2;
  $('#esc-grupos').innerHTML = grupos.map(g => `<button type="button" class="${g === escGrupo ? 'on' : ''}" data-esc-grupo="${g}"><span class="eg-lg">${g === 'geral' ? 'Escala geral' : 'Escala da ' + GRUPOS_ESC[g].nome}</span><span class="eg-ct">${g === 'geral' ? 'Geral' : GRUPOS_ESC[g].nome}</span></button>`).join('');
  $('#esc-grupo-dica').hidden = geral;
  $('#esc-grupo-dica').innerHTML = geral ? '' : `<b>Escala da ${GRUPOS_ESC[escGrupo].nome}</b> (${cols.map(rotCurto).join(' e ')}). Pode colocar qualquer membro no <b>+</b>. ${ICONE_ALERTA} avisa quem já está em outra escala no mesmo dia.${ed ? '' : ' <i>Você só pode ver esta escala.</i>'}`;
  for (const id of ['#esc-montar', '#esc-evento', '#esc-fixos']) $(id).hidden = !geral || !pode('escala.editar');
  $('#esc-sortear').hidden = $('#esc-limpar').hidden = !ed;
  $('#esc-publicar').hidden = geral ? !ed : !itens.length;
  $('#esc-publicar').lastChild.textContent = geral ? 'Publicar mês' : ed ? 'Publicar mês' : 'Baixar imagem';
  $('#esc-mes-nome').textContent = `${MESES[agMes]} ${agAno}`;
  desenharStatus(); indicadorSalvando();
  $('#esc-sortear').disabled = !itens.length;
  $('#esc-limpar').disabled = !itens.some(c => Object.entries(lerEscala(c)).some(([f, l]) => l.length && (geral || cols.includes(f))));
  $('#ag-escala').style.setProperty('--ncol', cols.length);
  $('#ag-escala').classList.toggle('esc-grupo', !geral);
  $('#ag-escala').innerHTML = itens.length
    ? `<div class="esc-cabeca"><span>Culto</span>${cols.map(f => `<span><i class="fx-${corFuncao(f)}">${esc(rotuloFuncao(f))}</i></span>`).join('')}</div>${itens.map(linhaEscala).join('')}`
    : `<div class="vazio esc-vazio"><b>Nenhum culto em ${MESES[agMes].toLowerCase()} ainda.</b><br>Clique em <b>Montar mês</b> para criar as quintas, os domingos e a Santa Ceia de uma vez.</div>`;
  $('#esc-legenda').hidden = !itens.length;
  // quantas vezes cada um serve no mês
  const fsCarga = geral ? null : cols, carga = cargaDoMes(itens, fsCarga);
  const gente = registros.filter(r => carga[r.id] || (fsCarga || [...FUNCOES, CEIA]).some(f => fazFuncao(r, f)))
    .map(r => [nomeCurto(r), carga[r.id] || 0, r.id]);
  for (const c of itens) for (const [f, l] of Object.entries(lerEscala(c))) if (!fsCarga || fsCarga.includes(f)) for (const x of pessoasAtivas(l)) if (!x.id && !gente.some(g => g[0] === x.n)) gente.push([x.n, carga[chaveP(x)] || 0, chaveP(x)]);
  gente.sort((a, b) => b[1] - a[1] || semAcento(a[0]).localeCompare(semAcento(b[0])));
  const max = Math.max(1, ...gente.map(g => g[1]));
  $('#esc-carga').hidden = !itens.length || !gente.length;
  const quem = escPessoa && gente.find(g => g[2] === escPessoa);
  if (!quem) escPessoa = null;
  $('#esc-carga').innerHTML = quem ? detalhePessoa(quem, itens)
    : `<h4>Quantas vezes cada um serve em ${MESES[agMes].toLowerCase()}${geral ? '' : ' na Escala da ' + GRUPOS_ESC[escGrupo].nome}</h4><p>Ajuda a não sobrecarregar ninguém. <b>Clique num nome</b> para ver os dias e as funções.</p><div class="esc-barras">${
    gente.map(([n, q, k]) => `<button type="button" class="esc-barra" data-esc-pessoa="${esc(k)}" title="Ver os dias de ${esc(n)}"><span>${esc(n)}</span><div><i style="width:${q / max * 100}%"></i></div><b>${q}</b></button>`).join('')}</div>`;
}
// detalhe: em quais dias e funções a pessoa está no mês
function detalhePessoa([nome, q, k], itens) {
  const dias = itens.filter(c => !cancelado(c)).map(c => {
    const fs = Object.entries(lerEscala(c)).map(([f, l]) => [f, l.find(x => chaveP(x) === k)]).filter(([, x]) => x);
    return fs.length ? [c, fs] : null;
  }).filter(Boolean);
  const porF = {};
  for (const [, fs] of dias) for (const [f, x] of fs) if (!x.f) porF[f] = (porF[f] || 0) + 1;
  return `<div class="esc-det">
    <div class="esc-det-cab"><button type="button" class="pilula claro peq" data-esc-voltar>${SETA_E}Voltar para todos</button>
      <div><h4>${esc(nome)}</h4><p>${q ? `Serve <b>${plural(q, '1 vez', q + ' vezes')}</b> em ${MESES[agMes].toLowerCase()}` : `Não está na escala de ${MESES[agMes].toLowerCase()}`}</p></div></div>
    ${Object.keys(porF).length ? `<div class="esc-det-resumo">${Object.entries(porF).map(([f, n]) => `<span class="esc-det-f fx-${corFuncao(f)}">${esc(rotuloFuncao(f))} <b>${n}×</b></span>`).join('')}</div>` : ''}
    <div class="esc-det-lista">${dias.map(([c, fs]) => { const d = dataDe(c.data); return `<button type="button" class="esc-det-dia" data-esc-dia="${esc(c.id)}" title="Abrir este dia">
      <span class="ag-dia"><b>${d.getDate()}</b><small>${SEMANA[d.getDay()]}</small></span>
      <span class="esc-det-q"><b>${esc(c.titulo)}${c.inicio ? ' · ' + esc(horaCulto(c)) : ''}</b><small>${esc(dataLonga(d))}${c.ministrante ? ' · 🎤 ' + esc(c.ministrante) : ''}</small></span>
      <span class="esc-det-fs">${fs.map(([f, x]) => `<span class="esc-det-f fx-${corFuncao(f)} ${x.f ? 'faltou' : ''}">${esc(rotuloFuncao(f))}${x.f ? ' · faltou' : ''}</span>`).join('')}</span></button>`; }).join('')
      || '<div class="vazio">Nenhum dia neste mês.</div>'}</div></div>`;
}
$('#esc-carga').addEventListener('click', ev => {
  const p = ev.target.closest('[data-esc-pessoa]');
  if (p) { escPessoa = p.dataset.escPessoa; desenharEscala(); $('#esc-carga').scrollIntoView({block: 'nearest', behavior: 'smooth'}); return; }
  if (ev.target.closest('[data-esc-voltar]')) { escPessoa = null; desenharEscala(); $('#esc-carga').scrollIntoView({block: 'nearest', behavior: 'smooth'}); return; }
  const d = ev.target.closest('[data-esc-dia]'); if (d) { const c = agenda.find(x => x.id === d.dataset.escDia); if (c) abrirCompromisso(c); }
});

/* ---------- folha (janela pequena) usada pelas escolhas da escala ---------- */
const folha = $('#esc-folha');
let aoFecharFolha = null;
function abrirFolha(html, aoFechar) { folha.innerHTML = html; aoFecharFolha = aoFechar || null; $('#esc-veu').classList.add('ver'); }
function fecharFolha() { $('#esc-veu').classList.remove('ver'); folha.innerHTML = ''; const f = aoFecharFolha; aoFecharFolha = null; if (f) f(); }
$('#esc-veu').addEventListener('click', e => { if (e.target.id === 'esc-veu' || e.target.closest('[data-fechar]')) fecharFolha(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('#esc-veu').classList.contains('ver')) { e.stopImmediatePropagation(); fecharFolha(); } }, true);
const cabFolha = (tit, sub) => `<div class="esc-folha-cab"><div><h3>${tit}</h3>${sub ? `<p>${sub}</p>` : ''}</div><button type="button" class="ag-fechar" data-fechar aria-label="Fechar">&times;</button></div>`;

/* ---------- escolher pessoa (adicionar ou substituir) ---------- */
let sel = null;
function abrirSeletor(o) {
  sel = {busca: '', todos: false, confirmar: null, faltou: true, ...o};
  const x = sel.subst != null ? sel.e[sel.func][sel.subst] : null;
  abrirFolha(cabFolha(x ? `Substituir ${esc(nomeDe(x))}` : `+ ${esc(rotuloFuncao(sel.func))}`, `${esc(sel.func)} · ${diaCurto(sel.c.data)}. ${x ? 'Escolha quem vai no lugar.' : 'Clique para adicionar. Pode colocar mais de um.'}`)
    + (x ? `<label class="esc-check"><input type="checkbox" id="sel-faltou" checked> Marcar que ${esc(nomeDe(x))} faltou</label>` : '')
    + `<div class="esc-busca"><input type="search" id="sel-busca" placeholder="Digite um nome…" autocomplete="off" enterkeyhint="done"></div><div class="sel-lista" id="sel-lista"></div>`);
  $('#sel-busca').addEventListener('input', ev => { sel.busca = ev.target.value; sel.confirmar = null; listaSeletor(); });
  $('#sel-busca').addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); $('#sel-lista [data-sel]:not([disabled]), #sel-lista [data-sel-livre]')?.click(); } });
  if (x) $('#sel-faltou').addEventListener('change', ev => { sel.faltou = ev.target.checked; });
  listaSeletor();
  if (matchMedia('(pointer: fine)').matches) setTimeout(() => $('#sel-busca')?.focus(), 30);
}
function listaSeletor() {
  const {c, e, func} = sel, carga = cargaDoMes(itensEscala(), escGrupo === 'geral' ? null : colunasEsc());
  const ja = new Set(pessoasAtivas(e[func]).map(chaveP));
  const outras = r => Object.entries(e).filter(([f, l]) => f !== func && pessoasAtivas(l).some(x => x.id === r.id)).map(([f]) => f);
  const b = semAcento(sel.busca);
  let pool = b ? registros.filter(r => semAcento(r.nome).includes(b)) : registros.filter(r => sel.todos || fazFuncao(r, func));
  pool = pool.map(r => { const o = outras(r); return {r, k: carga[r.id] || 0, fora: foraDoDia(r, func, c.data), ja: ja.has(r.id), outras: o, conf: o.filter(f => grupoDaFuncao(f) !== grupoDaFuncao(func)), faz: fazFuncao(r, func)}; })
    .sort((a, z) => (a.ja - z.ja) || (!!a.fora - !!z.fora) || (!!a.conf.length - !!z.conf.length) || (z.faz - a.faz) || a.k - z.k || semAcento(a.r.nome).localeCompare(semAcento(z.r.nome)));
  const conf = sel.confirmar && registros.find(r => r.id === sel.confirmar);
  let html = '';
  if (conf) {
    const fora = foraDoDia(conf, func, c.data), cf = outras(conf).filter(f => grupoDaFuncao(f) !== grupoDaFuncao(func));
    const linhas = [cf.length ? `<b>${esc(nomeCurto(conf))}</b> já está em <b>${esc(cf.map(nomeEscalaDe).join(' e '))}</b> neste dia (${esc(diaCurto(c.data))}).` : '',
      fora ? `<b>${esc(nomeCurto(conf))}</b> faz ${esc(func)} <b>${({'só quinta': 'só às quintas', 'só domingo': 'só aos domingos'})[fora] || ''}</b>. Este dia é ${DIAS_NOME[dataDe(c.data).getDay()]}.` : ''].filter(Boolean);
    html = `<div class="esc-aviso">${ICONE_ALERTA}<div>${linhas.join('<br>')}
    <div class="esc-aviso-bot"><button type="button" class="pilula peq" data-sel-mesmo>Colocar mesmo assim</button><button type="button" class="pilula claro peq" data-sel-voltar>Escolher outra pessoa</button></div></div></div>`;
  }
  html += pool.map(({r, k, fora, ja: j, outras: o, conf: cf, faz}) => {
    const info = j ? 'já está nesta função' : fora ? `faz ${func} ${fora}` : cf.length ? `⚠ já em ${cf.map(nomeEscalaDe).join(', ')}` : !faz ? 'não marcou esta escala' : o.length ? `já na ${o.map(rotCurto).join(', ')}` : `${k}× no mês`;
    return `<button type="button" class="sel-op ${j || fora ? 'off' : ''}" data-sel="${esc(r.id)}" ${j ? 'disabled' : ''}><span class="sel-av">${avatarHtml(r)}</span><span class="sel-nome">${esc(nomeCurto(r))}<small>${esc((r.nome || '').trim())}</small></span><small class="sel-info ${fora || !faz && !cf.length ? 'ruim' : cf.length ? 'conf' : ''}">${esc(info)}</small></button>`;
  }).join('');
  if (b && !registros.some(r => semAcento(r.nome) === b)) html += `<button type="button" class="sel-op sel-livre" data-sel-livre><span class="sel-av">+</span><span class="sel-nome">Adicionar “${esc(sel.busca.trim())}”<small>quem não tem ficha (ex.: visitante)</small></span></button>`;
  if (!pool.length && !b) html += `<div class="vazio">Ninguém marcou “${esc(rotuloFuncao(func))}” na ficha ainda.</div>`;
  if (!b && !sel.todos) html += `<button type="button" class="sel-todos" data-sel-todos>+ Mostrar todos os membros</button>`;
  $('#sel-lista').innerHTML = html;
}
function colocarPessoa(x) {
  const l = (sel.e[sel.func] ||= []);
  if (sel.subst != null) {
    const velho = l[sel.subst];
    if (sel.faltou) { velho.f = 1; delete velho.t; l.splice(sel.subst + 1, 0, x); } else l.splice(sel.subst, 1, x);
  } else l.push(x);
  sel.aoMudar();
  if (sel.subst != null) { fecharFolha(); return; }
  sel.busca = ''; sel.confirmar = null; $('#sel-busca').value = ''; listaSeletor();
}
folha.addEventListener('click', ev => {
  if (!sel || !$('#sel-lista')) return;
  const t = ev.target;
  if (t.closest('[data-sel-todos]')) { sel.todos = true; listaSeletor(); return; }
  if (t.closest('[data-sel-voltar]')) { sel.confirmar = null; listaSeletor(); return; }
  if (t.closest('[data-sel-mesmo]')) { const r = registros.find(x => x.id === sel.confirmar); if (r) colocarPessoa({id: r.id, n: nomeCurto(r)}); return; }
  if (t.closest('[data-sel-livre]')) { const n = sel.busca.trim().replace(/\s+/g, ' '); if (n) colocarPessoa({n}); return; }
  const b = t.closest('[data-sel]'); if (!b || b.disabled) return;
  const r = registros.find(x => x.id === b.dataset.sel); if (!r) return;
  const conflito = Object.entries(sel.e).some(([f, l]) => f !== sel.func && grupoDaFuncao(f) !== grupoDaFuncao(sel.func) && pessoasAtivas(l).some(x => x.id === r.id));
  if (foraDoDia(r, sel.func, sel.c.data) || conflito) { sel.confirmar = r.id; listaSeletor(); $('#sel-lista').scrollTop = 0; return; }
  colocarPessoa({id: r.id, n: nomeCurto(r)});
});

/* ---------- o que fazer com uma pessoa já escalada ---------- */
function linkAviso(c, f, x) {
  const m = membroDe(x); let tel = (m?.telefone || '').replace(/\D/g, '');
  if (!tel) return '';
  if (tel.length <= 11) tel = '55' + tel;
  const texto = `Olá, ${nomeDe(x)}! Você está na escala de *${rotuloFuncao(f)}* no ${c.titulo || 'culto'} de ${DIAS_NOME[dataDe(c.data).getDay()]}, ${dataLonga(dataDe(c.data)).split(', ')[1]}${c.inicio ? ' às ' + horaCulto(c) : ''}. Deus abençoe! 🙏\nCNC Church`;
  return `https://wa.me/${tel}?text=${encodeURIComponent(texto)}`;
}
function abrirAcoesPessoa(c, e, f, i, aoMudar) {
  const x = e[f][i], wa = linkAviso(c, f, x);
  abrirFolha(cabFolha(esc(nomeDe(x)), `${esc(rotuloFuncao(f))} · ${diaCurto(c.data)}${x.f ? ' · <b style="color:var(--vermelho)">faltou</b>' : ''}`)
    + `<div class="esc-acoes-pessoa">
      <button type="button" class="pilula peq" data-ac="subst">Substituir</button>
      ${x.f ? '<button type="button" class="pilula claro peq" data-ac="volta">Não faltou</button>' : `<button type="button" class="pilula claro peq" data-ac="trava">${ICONE_TRAVA}${x.t ? 'Destravar' : 'Travar'}</button>`}
      <button type="button" class="pilula perigo peq" data-ac="tirar">Tirar da escala</button>
      ${wa ? `<a class="pilula claro peq esc-wa" href="${wa}" target="_blank" rel="noopener">${ICONE_WHATS}Avisar no WhatsApp</a>` : ''}</div>
      <p class="esc-dica">Travado: o botão <b>Gerar aleatório</b> não muda esta pessoa.</p>`);
  folha.querySelectorAll('[data-ac]').forEach(b => b.addEventListener('click', () => {
    const ac = b.dataset.ac;
    if (ac === 'subst') { abrirSeletor({c, e, func: f, subst: i, aoMudar}); return; }
    if (ac === 'trava') x.t ? delete x.t : x.t = 1;
    if (ac === 'volta') delete x.f;
    if (ac === 'tirar') e[f].splice(i, 1);
    aoMudar(); fecharFolha();
  }));
}

/* ---------- cliques na escala do mês ---------- */
function acaoNaCelula(ev, achar, aoMudarDe) {
  const cel = ev.target.closest('.esc-cel'); if (!cel) return false;
  if (!podeEditarF(cel.dataset.func)) return true;
  const {c, e} = achar(cel), f = cel.dataset.func, aoMudar = aoMudarDe(c, e);
  if (!c) return true;
  if (ev.target.closest('[data-mais]')) { abrirSeletor({c, e, func: f, aoMudar}); return true; }
  const p = ev.target.closest('.esc-p'); if (!p) return true;
  const i = +p.dataset.i;
  if (ev.target.closest('[data-tirar]')) { e[f].splice(i, 1); aoMudar(); return true; }
  if (ev.target.closest('[data-pessoa]')) abrirAcoesPessoa(c, e, f, i, aoMudar);
  return true;
}
$('#ag-escala').addEventListener('click', ev => {
  const dia = ev.target.closest('[data-esc-dia]');
  if (dia) { const c = agenda.find(x => x.id === dia.dataset.escDia); if (c) abrirCompromisso(c); return; }
  acaoNaCelula(ev, cel => { const c = agenda.find(x => x.id === cel.dataset.item); return {c, e: c ? lerEscala(c) : {}}; },
    (c, e) => () => { gravarEscala(c, e); desenharEscala(); });
});
$$('[data-esc-mes]').forEach(b => b.addEventListener('click', () => mudarMes(+b.dataset.escMes)));
$('#esc-grupos').addEventListener('click', ev => { const b = ev.target.closest('[data-esc-grupo]'); if (!b) return; escGrupo = b.dataset.escGrupo; escPessoa = null; desenharEscala(); });
$('#esc-evento').addEventListener('click', () => abrirCompromisso({tipoPadrao: 'Evento', naEscala: 'Sim', data: iso(new Date(agAno, agMes, Math.min(Math.max(new Date().getDate(), 1), 28)))}));

/* ---------- montar o mês com os eventos fixos ---------- */
function datasDoFixo(f, ano, mes) {
  const dias = [], ult = new Date(ano, mes + 1, 0).getDate();
  for (let d = 1; d <= ult; d++) { const dt = new Date(ano, mes, d); if (dt.getDay() === +f.dia) dias.push(dt); }
  if (f.regra === 'semanal') return dias.map(iso);
  const alvo = +f.semana === 5 ? dias[dias.length - 1] : dias[+f.semana - 1];
  return alvo ? [iso(alvo)] : [];
}
$('#esc-montar').addEventListener('click', () => {
  if (!agendaOk) { aviso('Para guardar a escala, atualize o script da planilha.', true); return; }
  const lista = JSON.parse(JSON.stringify(fixos())), ativos = lista.filter(f => f.ativo);
  if (!ativos.length) { aviso('Nenhum evento fixo ligado. Abra “Eventos fixos”.', true); return; }
  abrirFolha(cabFolha(`Escala de ${MESES[agMes].toLowerCase()} inteira`, 'Cria todos os cultos do mês de uma vez, com o horário, e já sorteia quem serve. Depois você troca quem quiser.')
    + `<span class="fc-rot">Horário de cada culto</span><div class="mt-horas">${ativos.map(f => `<label class="mt-hora"><span><b>${esc(f.titulo)}</b><small>${textoRegra(f)}</small></span><input type="time" data-mt-hora="${esc(f.id)}" value="${esc(f.inicio || '')}"></label>`).join('')}</div>
      <label class="esc-marca"><input type="checkbox" id="mt-sortear" checked> Já sortear as pessoas de cada escala</label>
      <p class="esc-dica">Eventos especiais (ex.: aniversário da igreja) você coloca em <b>+ Evento / dia especial</b>.</p>
      <div class="esc-folha-rodape"><button type="button" class="pilula claro peq" data-fechar>Cancelar</button><button type="button" class="pilula peq" id="mt-ir">Montar o mês</button></div>`);
  $('#mt-ir').addEventListener('click', async () => {
    const horas = {}; folha.querySelectorAll('[data-mt-hora]').forEach(i => { horas[i.dataset.mtHora] = i.value; });
    const vazio = [...folha.querySelectorAll('[data-mt-hora]')].find(i => !i.value);
    if (vazio) { aviso('Coloque o horário de todos os cultos.', true); vazio.focus(); return; }
    const sortear = $('#mt-sortear').checked, btn = $('#mt-ir'); carregando(btn, true);
    try {
      if (lista.some(f => f.id in horas && f.inicio !== horas[f.id])) {
        for (const f of lista) if (f.id in horas) f.inicio = horas[f.id];
        await salvarConfigEscala({id: 'fixos', dados: JSON.stringify(lista)}); escCfg.fixos = lista;
      }
      const porData = {};
      for (const f of ativos) for (const d of datasDoFixo(f, agAno, agMes)) (porData[d] ||= []).push(f);
      const existentes = itensEscala(), novos = [];
      for (const [d, fs] of Object.entries(porData).sort()) {
        if (existentes.some(c => c.data === d)) continue;
        const mensais = fs.filter(f => f.regra === 'mensal');
        for (const f of mensais.length ? mensais : fs) novos.push({titulo: f.titulo || 'Culto', data: d, inicio: horas[f.id] || '', tipo: f.tipo || 'Culto', naEscala: 'Sim', fixo: f.id, escala: '', cancelado: ''});
      }
      const semHora = existentes.filter(c => c.fixo && !c.inicio && horas[c.fixo]);
      await emLotes(novos, c => salvarCompromisso(c));
      await emLotes(semHora, c => salvarCompromisso({...c, inicio: horas[c.fixo]}));
      let msg = novos.length ? `${MESES[agMes]} montado: ${plural(novos.length, '1 dia criado', novos.length + ' dias criados')}.` : `${MESES[agMes]} já estava montado.`;
      if (sortear) {
        const {vagas, mudou} = sortearEscala('vagas', Object.fromEntries(funcsQtd().map(f => [f, qtdDe(f)])));
        msg += mudou ? ` Escala sorteada!${vagas ? ` ${plural(vagas, '1 vaga ficou', vagas + ' vagas ficaram')} sem ninguém.` : ''}` : ' As vagas já estavam preenchidas.';
      }
      fecharFolha(); desenharAgenda(); desenharProximos(); aviso(msg);
    } catch (err) { aviso('Não consegui montar o mês: ' + err.message + '. Clique de novo para completar.', true); carregando(btn, false); }
  });
});

/* ---------- gerar aleatório ---------- */
function sortearEscala(modo, qtd) {
  const itens = itensEscala().filter(c => !cancelado(c)).sort(ordemAg);
  const es = itens.map(c => [c, lerEscala(c), c.escala || '']);
  const minhas = (c, e) => funcsDaVista(c, e).filter(podeEditarF);
  if (modo === 'refazer') for (const [c, e] of es) for (const f of minhas(c, e)) if (e[f]) e[f] = e[f].filter(x => x.t && !x.f);
  const carga = {};
  for (const [, e] of es) for (const l of Object.values(e)) for (const x of pessoasAtivas(l)) carga[chaveP(x)] = (carga[chaveP(x)] || 0) + 1;
  let vagas = 0, mudou = 0;
  for (const [c, e, antes] of es) {
    const noDia = {};
    for (const l of Object.values(e)) for (const x of pessoasAtivas(l)) noDia[chaveP(x)] = (noDia[chaveP(x)] || 0) + 1;
    for (const f of minhas(c, e)) {
      const l = (e[f] ||= []);
      let falta = qtdNoDia(qtd, f, c) - pessoasAtivas(l).length;
      while (falta > 0) {
        const cands = registros.filter(r => fazFuncao(r, f) && !foraDoDia(r, f, c.data) && !l.some(x => x.id === r.id));
        if (!cands.length) { vagas += falta; break; }
        const nota = r => (noDia[r.id] || 0) * 100 + (carga[r.id] || 0) * 10 + Math.random() * 9;
        const r = cands.map(r => [r, nota(r)]).sort((a, b) => a[1] - b[1])[0][0];
        l.push({id: r.id, n: nomeCurto(r)});
        noDia[r.id] = (noDia[r.id] || 0) + 1; carga[r.id] = (carga[r.id] || 0) + 1; falta--;
      }
    }
    if (escalaTexto(e) !== antes) { gravarEscala(c, e); mudou++; }
  }
  return {vagas, mudou};
}
$('#esc-sortear').addEventListener('click', () => {
  const qtd = Object.fromEntries(funcsQtd().map(f => [f, qtdDe(f)]));
  let modo = 'vagas';
  const desenhar = () => {
    folha.querySelector('#al-corpo').innerHTML = `
      <span class="fc-rot">O que sortear</span>
      <div class="esc-pilulas">${[['vagas', 'Só as vagas'], ['refazer', 'Refazer o mês (menos os travados)']].map(([v, t]) => `<button type="button" class="${modo === v ? 'on' : ''}" data-modo="${v}">${t}</button>`).join('')}</div>
      <span class="fc-rot">Quantas pessoas por escala</span>
      <div class="esc-qtds">${funcsQtd().map(f => `<div class="esc-qtd"><span>${esc(rotQtd(f))}</span><div><button type="button" data-qtd="${esc(f)}" data-d="-1" aria-label="Menos">−</button><b>${qtd[f]}</b><button type="button" data-qtd="${esc(f)}" data-d="1" aria-label="Mais">+</button></div></div>`).join('')}</div>
      <ul class="esc-regras"><li>Só quem marcou a escala na ficha${escGrupo === 'geral' ? ' (diácono e Santa Ceia também pelo cargo)' : '; outros membros você coloca no <b>+</b>'}</li>${escGrupo === 'geral' ? '' : `<li>Só mexe na Escala da ${GRUPOS_ESC[escGrupo].nome}</li>`}<li>Respeita “só quinta” e “só domingo”</li><li>Divide por igual entre todos</li><li>Não mexe nos travados</li><li>Evita a mesma pessoa em muitas funções no mesmo dia</li></ul>`;
  };
  abrirFolha(cabFolha('Gerar aleatório', `Sorteia as pessoas ${escGrupo === 'geral' ? '' : `da Escala da ${GRUPOS_ESC[escGrupo].nome} `}de ${MESES[agMes].toLowerCase()} seguindo as regras abaixo. Depois você pode trocar quem quiser.`)
    + `<div id="al-corpo"></div><div class="esc-folha-rodape"><button type="button" class="pilula claro peq" data-fechar>Cancelar</button><button type="button" class="pilula peq esc-sorte" id="al-ir">Sortear agora</button></div>`);
  desenhar();
  folha.querySelector('#al-corpo').addEventListener('click', ev => {
    const m = ev.target.closest('[data-modo]'); if (m) { modo = m.dataset.modo; desenhar(); return; }
    const q = ev.target.closest('[data-qtd]'); if (q) { const f = q.dataset.qtd; qtd[f] = Math.max(0, Math.min(6, qtd[f] + +q.dataset.d)); desenhar(); }
  });
  $('#al-ir').addEventListener('click', () => {
    if (modo === 'refazer' && !confirm('Refazer o mês inteiro? Só os nomes travados ficam como estão.')) return;
    const mudouQtd = JSON.stringify(qtd) !== JSON.stringify(Object.fromEntries(funcsQtd().map(f => [f, qtdDe(f)])));
    if (mudouQtd) {
      const g = escGrupo, id = g === 'geral' ? 'quantidades' : g + '-quantidades', novo = g === 'geral' ? {...(escCfg.quantidades || {}), ...qtd} : {...qtd};
      if (g === 'geral') escCfg.quantidades = novo; else escCfg.qtdG[g] = novo;
      salvarConfigEscala({id, dados: JSON.stringify(novo)}).catch(err => aviso('Não salvei as quantidades: ' + err.message, true));
    }
    const {vagas, mudou} = sortearEscala(modo, qtd);
    fecharFolha(); desenharAgenda();
    aviso(mudou ? `Escala sorteada!${vagas ? ` ${plural(vagas, '1 vaga ficou', vagas + ' vagas ficaram')} sem ninguém: faltam pessoas nessas escalas.` : ''}` : 'Nada para sortear: as vagas já estão preenchidas.');
  });
});

/* ---------- limpar a escala do mês ---------- */
function limparEscala(manterTravados) {
  let tirados = 0;
  for (const c of itensEscala()) {
    const e = lerEscala(c), antes = c.escala || '';
    for (const f of Object.keys(e).filter(f => escGrupo === 'geral' || colunasEsc().includes(f))) { const fica = manterTravados ? e[f].filter(x => x.t) : []; tirados += e[f].length - fica.length; e[f] = fica; }
    if (escalaTexto(e) !== antes) gravarEscala(c, e);
  }
  return tirados;
}
$('#esc-limpar').addEventListener('click', () => {
  let total = 0, travados = 0;
  for (const c of itensEscala()) for (const [f, l] of Object.entries(lerEscala(c))) if (escGrupo === 'geral' || colunasEsc().includes(f)) { total += l.length; travados += l.filter(x => x.t).length; }
  if (!total) { aviso('A escala deste mês já está vazia.'); return; }
  abrirFolha(cabFolha('Limpar escala', `Tira ${plural(total, 'o nome', 'os ' + total + ' nomes')} ${escGrupo === 'geral' ? '' : `da Escala da ${GRUPOS_ESC[escGrupo].nome} `}de ${MESES[agMes].toLowerCase()}. Os dias e eventos continuam; depois você clica em <b>Gerar aleatório</b> ou coloca à mão.`)
    + (travados ? `<label class="esc-marca"><input type="checkbox" id="lp-travados"> Manter ${plural(travados, 'o nome travado', 'os ' + travados + ' nomes travados')} 🔒</label>` : '')
    + `<div class="esc-folha-rodape"><button type="button" class="pilula claro peq" data-fechar>Cancelar</button><button type="button" class="pilula peq esc-perigo" id="lp-ir">Limpar escala do mês</button></div>`);
  $('#lp-ir').addEventListener('click', () => {
    const n = limparEscala(!!$('#lp-travados')?.checked);
    fecharFolha(); desenharAgenda();
    aviso(`Escala de ${MESES[agMes].toLowerCase()} limpa: ${plural(n, '1 nome tirado', n + ' nomes tirados')}.`);
  });
});

/* ---------- eventos fixos ---------- */
const textoRegra = f => {
  const dia = DIAS_NOME[+f.dia].replace('-feira', ''), masc = +f.dia === 0 || +f.dia === 6;
  if (f.regra === 'semanal') return `${masc ? 'Todo' : 'Toda'} ${dia}`;
  return +f.semana === 5 ? `${masc ? 'Último' : 'Última'} ${dia} do mês` : `${f.semana}º ${dia} do mês`;
};
$('#esc-fixos').addEventListener('click', () => {
  let lista = JSON.parse(JSON.stringify(fixos())), ed = -1;
  const pil = (attr, opcoes, atual) => `<div class="esc-pilulas">${opcoes.map(([v, t]) => `<button type="button" class="${String(atual) === String(v) ? 'on' : ''}" ${attr}="${v}">${t}</button>`).join('')}</div>`;
  const desenhar = () => {
    const f = lista[ed];
    folha.querySelector('#fx-corpo').innerHTML = lista.map((x, i) => `<div class="fx-linha ${x.ativo ? '' : 'desl'} ${i === ed ? 'ed' : ''}">
        <span class="fx-ic ${x.tipo === CEIA ? 'ceia' : x.tipo === 'Culto' ? '' : 'evento'}">${SEMANA[+x.dia]}</span>
        <button type="button" class="fx-txt" data-fx-ed="${i}"><b>${esc(x.titulo || 'Sem nome')}</b><small>${textoRegra(x)}${x.inicio ? ' · ' + esc(x.inicio) : ' · sem horário'}</small></button>
        <button type="button" class="fx-sw ${x.ativo ? 'on' : ''}" data-fx-liga="${i}" role="switch" aria-checked="${!!x.ativo}" aria-label="Ligar ou desligar ${esc(x.titulo)}"></button></div>
        ${i === ed ? `<div class="fx-form">
          <label class="fc-rot" for="fx-tit">Nome</label><input type="text" id="fx-tit" value="${esc(f.titulo)}" autocomplete="off">
          <span class="fc-rot">Tipo</span>${pil('data-fx-tipo', [['Culto', 'Culto'], [CEIA, 'Santa Ceia'], ['Evento', 'Evento']], f.tipo)}
          <span class="fc-rot">Repete</span>${pil('data-fx-regra', [['semanal', 'Toda semana'], ['mensal', 'Uma vez por mês']], f.regra)}
          ${f.regra === 'mensal' ? `<span class="fc-rot">Qual semana</span>${pil('data-fx-semana', [[1, '1º'], [2, '2º'], [3, '3º'], [4, '4º'], [5, 'Último']], f.semana)}` : ''}
          <span class="fc-rot">Dia</span>${pil('data-fx-dia', SEMANA.map((s, i) => [i, s]), f.dia)}
          <label class="fc-rot" for="fx-hora">Horário</label><input type="time" id="fx-hora" value="${esc(f.inicio || '')}">
          <div class="fx-bot"><button type="button" class="pilula perigo peq" data-fx-apagar>Excluir</button><button type="button" class="pilula claro peq" data-fx-ok>Pronto</button></div></div>` : ''}`).join('')
      + `<button type="button" class="sel-todos" data-fx-novo>+ Novo evento fixo</button>`;
    const t = $('#fx-tit'); if (t) { t.addEventListener('input', () => { lista[ed].titulo = t.value; }); $('#fx-hora').addEventListener('input', ev => { lista[ed].inicio = ev.target.value; }); }
  };
  abrirFolha(cabFolha('Eventos fixos', 'Entram sozinhos quando você clica em <b>Montar mês</b>. No dia de um evento do mês (ex.: Santa Ceia), ele entra no lugar do culto da semana.')
    + `<div id="fx-corpo"></div><div class="esc-folha-rodape"><button type="button" class="pilula claro peq" data-fechar>Cancelar</button><button type="button" class="pilula peq" id="fx-salvar">Salvar</button></div>`);
  desenhar();
  folha.querySelector('#fx-corpo').addEventListener('click', ev => {
    const t = ev.target, f = lista[ed];
    const liga = t.closest('[data-fx-liga]'); if (liga) { const x = lista[+liga.dataset.fxLiga]; x.ativo = !x.ativo; desenhar(); return; }
    const e2 = t.closest('[data-fx-ed]'); if (e2) { ed = ed === +e2.dataset.fxEd ? -1 : +e2.dataset.fxEd; desenhar(); return; }
    if (t.closest('[data-fx-novo]')) { lista.push({id: 'f' + Date.now().toString(36), titulo: '', tipo: 'Culto', regra: 'mensal', dia: 0, semana: 1, inicio: '', ativo: true}); ed = lista.length - 1; desenhar(); $('#fx-tit').focus(); return; }
    if (t.closest('[data-fx-ok]')) { ed = -1; desenhar(); return; }
    if (t.closest('[data-fx-apagar]')) { lista.splice(ed, 1); ed = -1; desenhar(); return; }
    if (!f) return;
    for (const [attr, campo, num] of [['fxTipo', 'tipo'], ['fxRegra', 'regra'], ['fxSemana', 'semana', 1], ['fxDia', 'dia', 1]]) {
      const b = t.closest(`[data-${attr.replace(/[A-Z]/g, m => '-' + m.toLowerCase())}]`);
      if (b) { f[campo] = num ? +b.dataset[attr] : b.dataset[attr]; if (campo === 'tipo' && !f.titulo) f.titulo = b.dataset[attr] === CEIA ? 'Culto de Santa Ceia' : b.dataset[attr]; desenhar(); return; }
    }
  });
  $('#fx-salvar').addEventListener('click', async () => {
    lista = lista.filter(x => (x.titulo || '').trim()).map(x => ({...x, titulo: x.titulo.trim()}));
    const btn = $('#fx-salvar'); carregando(btn, true);
    try { await salvarConfigEscala({id: 'fixos', dados: JSON.stringify(lista)}); escCfg.fixos = lista; fecharFolha(); aviso('Eventos fixos salvos.'); }
    catch (err) { aviso('Não foi possível salvar: ' + err.message, true); carregando(btn, false); }
  });
});

/* ---------- tema claro / escuro (botão no canto superior esquerdo) ---------- */
function aplicarTema(t) {
  const escuro = t === 'escuro';
  if (escuro) document.documentElement.dataset.tema = 'escuro'; else delete document.documentElement.dataset.tema;
  const b = $('#tema-btn'); if (b) b.title = escuro ? 'Trocar para o tema claro' : 'Trocar para o tema escuro';
  const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = escuro ? '#0A1122' : '#0E1F4D';
}
aplicarTema(document.documentElement.dataset.tema);
$('#tema-btn').addEventListener('click', () => {
  const novo = document.documentElement.dataset.tema === 'escuro' ? 'claro' : 'escuro';
  aplicarTema(novo); try { localStorage.setItem('cnc-tema', novo); } catch {}
});

/* ---------- atualização automática do script da planilha ---------- */
// Quando o script mudar: aumente VERSAO no backend/planilha-google.gs e aqui. O site oferece "Atualizar agora".
const VERSAO_SCRIPT = 11;
let scriptInfo = {};
async function verificarScript() {
  if (!NUVEM || !ehAdmin()) return;
  try { scriptInfo = await chamar('info'); } catch { return; }
  desenharAvisoScript();
}
function desenharAvisoScript(msg) {
  const el = $('#aviso-script'); if (!el) return;
  const atrasado = (scriptInfo.versao || 0) < VERSAO_SCRIPT;
  el.hidden = !atrasado && !msg;
  if (el.hidden) return;
  el.innerHTML = msg || (scriptInfo.autoAtualiza && scriptInfo.versao >= 5
    ? `<span><b>Tem atualização do script da planilha</b> (versão ${scriptInfo.versao} → ${VERSAO_SCRIPT}).</span><button type="button" class="pilula branco peq" data-atualizar-script>Atualizar agora</button>`
    : `<span><b>Falta colar o carregador do script da planilha</b> (uma vez só; depois ele se atualiza sozinho). Passo a passo no README, em “Atualizar o script”.</span>`);
}
async function atualizarScript(btn) {
  carregando(btn, true);
  try {
    const implantacao = (ENDERECO_PLANILHA.match(/\/s\/([^/]+)\/exec/) || [])[1];
    const r = await chamar('scriptAtualizar', {implantacao});
    scriptInfo = {...scriptInfo, versao: r.versao};
    if (r.atualizado) { aviso(`Script da planilha atualizado para a versão ${r.versao}.`); desenharAvisoScript(); md.estado = 'nada'; carregarMidias(); }
    else { aviso('O GitHub ainda está com a versão antiga. Tente de novo em 5 minutos.', true); carregando(btn, false); }
  } catch (err) {
    carregando(btn, false);
    const m = err.message;
    desenharAvisoScript(/^API_DESLIGADA/.test(m)
      ? '<span><b>Falta ligar uma chave (só uma vez):</b> abra <a href="https://script.google.com/home/usersettings" target="_blank" rel="noopener">script.google.com/home/usersettings</a>, ligue “API do Google Apps Script” e depois clique aqui de novo.</span><button type="button" class="pilula branco peq" data-atualizar-script>Tentar de novo</button>'
      : /^PERMISSAO/.test(m) ? `<span><b>Falta uma permissão:</b> abra a planilha > Extensões > Apps Script, escolha “atualizarAgora” e clique em Executar (se pedir, Permitir). <small>${esc(m.replace(/^PERMISSAO:[^(]*/, ''))}</small></span><button type="button" class="pilula branco peq" data-atualizar-script>Tentar de novo</button>`
      : `<span><b>Não consegui atualizar:</b> ${esc(m)}</span><button type="button" class="pilula branco peq" data-atualizar-script>Tentar de novo</button>`);
  }
}
document.addEventListener('click', e => { const b = e.target.closest('[data-atualizar-script]'); if (b) atualizarScript(b); });

/* ---------- enviar imagem + mensagem no WhatsApp ----------
   O que vai é a IMAGEM (ela já tem todas as informações). Só a imagem, sem texto junto: com texto, o WhatsApp
   às vezes manda só o texto e larga a imagem.
   Celular: abre o Compartilhar com a imagem. Computador: mostra a imagem e as opções: Compartilhar do Windows/Mac,
   copiar a imagem e abrir o WhatsApp (é só colar com Ctrl+V) ou baixar. */
async function enviarComImagem(blob, nome, texto, tel = '') {
  const arq = new File([blob], nome, {type: blob.type || 'image/png'});
  const pode = !!(navigator.canShare && navigator.canShare({files: [arq]}));
  const toque = matchMedia('(pointer: coarse)').matches;
  if (toque && pode) {
    try { await navigator.share({files: [arq]}); return; }
    catch (err) { if (err.name === 'AbortError') return; } // sem permissão (demorou a gerar): mostra o botão abaixo
  }
  const url = URL.createObjectURL(blob);
  abrirFolha(cabFolha('Enviar a imagem no WhatsApp', 'Vai a imagem pronta, com todas as informações.')
    + `<img class="wz-previa" src="${url}" alt="Imagem que vai ser enviada">
    <div class="esc-pub">
      ${pode ? `<button type="button" class="pub-op" id="wz-share"><span class="pub-ic verde">${ICONE_WHATS}</span><b>${toque ? 'Enviar no WhatsApp' : 'Enviar pelo WhatsApp do computador'}</b><small>${toque ? 'Escolha o WhatsApp e a conversa' : 'Abre o Compartilhar do Windows: escolha o WhatsApp e a conversa. A imagem vai direto'}</small></button>` : ''}
      ${toque ? '' : `<button type="button" class="pub-op" id="wz-copiar"><span class="pub-ic ${pode ? '' : 'verde'}">${pode ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/></svg>' : ICONE_WHATS}</span><b>Copiar imagem e abrir o WhatsApp</b><small>Na conversa, aperte Ctrl+V para colar a imagem e envie</small></button>`}
      <button type="button" class="pub-op" id="wz-baixar"><span class="pub-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg></span><b>Baixar imagem</b><small>Para anexar pelo clipe 📎 do WhatsApp</small></button>
    </div><div class="dica-md" id="wz-passo" hidden></div>`, () => URL.revokeObjectURL(url));
  const passo = h => { $('#wz-passo').innerHTML = h; $('#wz-passo').hidden = false; };
  $('#wz-share')?.addEventListener('click', async () => {
    try { await navigator.share({files: [arq]}); fecharFolha(); }
    catch (err) { if (err.name !== 'AbortError') passo('O Compartilhar não abriu aqui. Use <b>Copiar imagem e abrir o WhatsApp</b>.'); }
  });
  $('#wz-copiar')?.addEventListener('click', async () => {
    let copiou = false;
    try { const png = blob.type === 'image/png' ? blob : await paraPng(arq); await navigator.clipboard.write([new ClipboardItem({'image/png': png})]); copiou = true; } catch {}
    if (!copiou) baixar(blob, nome);
    window.open(tel.length >= 10 ? `https://wa.me/55${tel}` : 'https://web.whatsapp.com/', '_blank', 'noopener');
    passo(copiou ? '<b>✅ Imagem copiada!</b> No WhatsApp: escolha a conversa, clique na caixa de mensagem, aperte <b>Ctrl+V</b> para colar a imagem e depois <b>Enter</b>. (Usa o WhatsApp instalado no computador? Abra ele e cole do mesmo jeito.)'
                 : '<b>A imagem foi baixada.</b> No WhatsApp, clique no clipe 📎 > Fotos e vídeos e escolha o arquivo baixado.');
  });
  $('#wz-baixar').addEventListener('click', () => { baixar(blob, nome); passo('Imagem baixada. No WhatsApp, clique no clipe 📎 > Fotos e vídeos e escolha o arquivo.'); });
}

/* ---------- publicar: imagem, WhatsApp e PDF ---------- */
const compartilharImagem = (blob, nome, texto) => enviarComImagem(blob, nome, texto);
async function imprimirImagem(blob, titulo) {
  const url = URL.createObjectURL(blob);
  $('#impressao').innerHTML = `<img src="${url}" alt="Escala">`;
  await new Promise(ok => { const i = $('#impressao img'); i.complete ? ok() : i.onload = ok; });
  document.title = titulo; window.print(); document.title = 'CNC Church | Cadastro de Membros';
}
/* ---------- bloqueio: não gera imagem nem envia escala vazia ou incompleta ---------- */
function problemasDia(c, escala) {
  const p = [];
  if (!(c.titulo || '').trim()) p.push('sem título');
  if (!dataDe(c.data)) p.push('sem data');
  if (cancelado(c)) return p;
  if (!c.inicio) p.push('sem horário');
  const e = lerEscala(c);
  if ((escala || naEscala(c)) && !funcoesDo(c, e).some(f => nomesDe(e[f]).length)) p.push('ninguém escalado');
  return p;
}
function avisoBloqueio(tit, linhas, dica) {
  abrirFolha(cabFolha(tit, 'Não dá para gerar a imagem, o PDF nem enviar no WhatsApp enquanto faltar informação.')
    + `<div class="bloq"><span class="bloq-ic">${ICONE_ALERTA}</span><ul>${linhas.slice(0, 8).map(l => `<li>${l}</li>`).join('')}${linhas.length > 8 ? `<li>e mais ${linhas.length - 8}…</li>` : ''}</ul></div>
    <p class="esc-dica">${dica}</p><div class="esc-folha-rodape"><button type="button" class="pilula peq" data-fechar>Entendi</button></div>`);
}
function bloqueioMes() {
  const itens = itensEscala();
  if (!itens.length) { avisoBloqueio('A escala está vazia', [`Nenhum culto em ${MESES[agMes].toLowerCase()} ainda.`], 'Clique em <b>Montar mês inteiro</b> para criar os cultos com horário e sortear as pessoas.'); return true; }
  const ativos = itens.filter(c => !cancelado(c));
  if (ativos.length && ativos.every(c => problemasDia(c, true).includes('ninguém escalado'))) {
    avisoBloqueio('A escala está vazia', [`Ninguém foi escalado em ${MESES[agMes].toLowerCase()}.`], 'Clique em <b>Gerar aleatório</b> ou no <b>+</b> de cada função para colocar as pessoas.'); return true;
  }
  const l = itens.flatMap(c => problemasDia(c, true).map(p => `<b>${diaCurto(c.data)}</b> · ${esc(c.titulo || 'Culto')}: ${p}`));
  if (l.length) { avisoBloqueio('Falta completar a escala', l, 'Clique na <b>data</b> do dia para colocar o horário, ou use <b>Gerar aleatório</b> / <b>+</b> para colocar as pessoas.'); return true; }
  return false;
}
function bloqueioDia(c, escala) {
  const l = problemasDia(c, escala);
  if (!l.length) return false;
  avisoBloqueio(l.includes('ninguém escalado') && l.length === 1 ? 'A escala deste dia está vazia' : 'Falta completar este dia',
    l.map(p => `<b>${dataDe(c.data) ? diaCurto(c.data) : 'Dia'}</b> · ${esc(c.titulo || 'Sem título')}: ${p}`), 'Abra o dia, preencha o que falta e salve. Depois é só enviar de novo.');
  return true;
}
function abrirPublicarGrupo() {
  const g = escGrupo, G = GRUPOS_ESC[g], ed = podeEditarGrupo(g), itens = itensEscala();
  if (!itens.length || !itens.some(c => G.funcs.some(f => nomesDe(lerEscala(c)[f]).length))) {
    avisoBloqueio('A escala está vazia', [`Ninguém foi escalado na Escala da ${G.nome} de ${MESES[agMes].toLowerCase()}.`], ed ? 'Clique em <b>Gerar aleatório</b> ou no <b>+</b> de cada dia para colocar as pessoas.' : 'Peça para o líder montar a escala.'); return;
  }
  abrirFolha(cabFolha(`Escala da ${G.nome} · ${MESES[agMes]} ${agAno}`, ed ? 'Gera a imagem no modelo da escala. Se mudar algo depois, o site avisa para enviar de novo.' : 'Gera a imagem no modelo da escala.')
    + `<label class="fc-rot" for="pg-nota">Observação no rodapé da imagem <small>(deixe vazio para não mostrar)</small></label>
      <textarea id="pg-nota" rows="2" class="pg-nota" ${ed ? '' : 'readonly'}>${esc(notaDe(g))}</textarea>
      <div class="esc-pub"><button type="button" class="pub-op" data-pub="whats"><span class="pub-ic verde">${ICONE_WHATS}</span><b>Enviar imagem no WhatsApp</b><small>Para o grupo da equipe</small></button>
      <button type="button" class="pub-op" data-pub="img"><span class="pub-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg></span><b>Baixar imagem</b><small>PNG em alta qualidade</small></button>
      <button type="button" class="pub-op" data-pub="pdf"><span class="pub-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/></svg></span><b>Baixar PDF</b><small>Para imprimir</small></button></div>`);
  folha.querySelectorAll('[data-pub]').forEach(b => b.addEventListener('click', async () => {
    const tipo = b.dataset.pub, nota = $('#pg-nota').value.trim().replace(/\s+/g, ' ');
    if (ed && nota !== notaDe(g)) { escCfg.nota[g] = nota; salvarConfigEscala({id: g + '-nota', dados: nota}).catch(err => aviso('Não salvei a observação: ' + err.message, true)); }
    carregando(b, true);
    try {
      const blob = await imagemEscalaGrupo(g, nota), nome = `escala-${g === 'midia' ? 'midia' : 'intercessao'}-${semAcento(MESES[agMes])}-${agAno}.png`;
      if (tipo === 'whats') await compartilharImagem(blob, nome, `Escala da ${G.nome} · ${MESES[agMes].toLowerCase()} de ${agAno} · CNC Church`);
      else if (tipo === 'img') { baixar(blob, nome); aviso('Imagem baixada.'); }
      else await salvarArquivo(await pdfDeImagem(blob), nome.replace(/\.png$/, '.pdf'));
      if (ed) marcarPublicado();
    } catch (err) { aviso('Não consegui gerar a imagem: ' + err.message, true); }
    carregando(b, false);
  }));
}
function abrirPublicar(dia) {
  if (!dia && escGrupo !== 'geral') { abrirPublicarGrupo(); return; }
  if (dia ? bloqueioDia(dia, true) : bloqueioMes()) return;
  const tit = dia ? `${DIAS_NOME[dataDe(dia.data).getDay()].replace('-feira', '')}, ${dataLonga(dataDe(dia.data)).split(', ')[1]}` : `${MESES[agMes]} ${agAno}`;
  abrirFolha(cabFolha(`Publicar ${dia ? 'só este dia' : 'o mês'}`, dia ? `Gera o cartão de <b>${esc(tit)}</b> para avisar no grupo (ex.: uma troca de última hora).`
      : `A escala de <b>${esc(tit)}</b> fica marcada como publicada. Se mudar algo depois, o site avisa para enviar de novo.`)
    + `<div class="esc-pub"><button type="button" class="pub-op" data-pub="whats"><span class="pub-ic verde">${ICONE_WHATS}</span><b>Enviar imagem no WhatsApp</b><small>Para o grupo dos membros</small></button>
      <button type="button" class="pub-op" data-pub="img"><span class="pub-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg></span><b>Baixar imagem</b><small>PNG para guardar ou enviar</small></button>
      <button type="button" class="pub-op" data-pub="pdf"><span class="pub-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 13h6M9 17h6"/></svg></span><b>Baixar PDF</b><small>Para imprimir ou guardar</small></button></div>`);
  folha.querySelectorAll('[data-pub]').forEach(b => b.addEventListener('click', async () => {
    const tipo = b.dataset.pub;
    const blob = dia ? await imagemDia(dia) : await imagemEscala();
    const nome = dia ? `escala-${dia.data}.png` : nomeArquivoEscala();
    const texto = dia ? `Escala de ${tit} · CNC Church` : `Escala de ${MESES[agMes].toLowerCase()} de ${agAno} · CNC Church`;
    if (tipo === 'whats') await compartilharImagem(blob, nome, texto);
    else if (tipo === 'img') { baixar(blob, nome); aviso('Imagem baixada.'); }
    else await salvarArquivo(await pdfDeImagem(blob), nome.replace(/\.png$/, '.pdf'));
    if (!dia) marcarPublicado();
  }));
}
async function marcarPublicado() {
  const chave = chaveMes();
  try {
    await esperarSalvamentos();
    const reg = await salvarConfigEscala({id: 'pub-' + chave, publicadoEm: new Date().toISOString()});
    escCfg.pub[chave] = reg.atualizadoEm || reg.publicadoEm; desenharStatus();
  } catch (err) { aviso('A imagem saiu, mas não marquei como publicada: ' + err.message, true); }
}
$('#esc-publicar').addEventListener('click', () => abrirPublicar());

/* ---------- imagens (mesmo visual do site) ---------- */
async function prepararCanvas() {
  try { await Promise.all(['900 56px', '800 22px', '700 18px', '600 18px'].map(f => document.fonts.load(f + ' Montserrat'))); } catch {}
  return new Promise(ok => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = 'img/logo-cnc.png'; });
}
function pincel(g) {
  const ret = (x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
  const fonte = (peso, tam, esp = 0) => { g.font = `${peso} ${tam}px Montserrat, sans-serif`; if ('letterSpacing' in g) g.letterSpacing = esp + 'px'; };
  // diminui a letra até caber; se ainda não couber, quebra em duas linhas
  const texto = (t, x, y, w, peso = 800, tam = 22) => {
    let s = tam; fonte(peso, s);
    while (g.measureText(t).width > w - 16 && s > 14) fonte(peso, --s);
    if (g.measureText(t).width <= w - 16 || !t.includes(' ')) { g.fillText(t, x, y); return; }
    const p = t.split(' '); let corte = 1, melhor = Infinity;
    for (let i = 1; i < p.length; i++) { const m = Math.max(g.measureText(p.slice(0, i).join(' ')).width, g.measureText(p.slice(i).join(' ')).width); if (m < melhor) { melhor = m; corte = i; } }
    const l1 = p.slice(0, corte).join(' '), l2 = p.slice(corte).join(' ');
    s = Math.min(s, 18); fonte(peso, s);
    while (Math.max(g.measureText(l1).width, g.measureText(l2).width) > w - 16 && s > 11) fonte(peso, --s);
    g.fillText(l1, x, y - s * .62); g.fillText(l2, x, y + s * .62);
  };
  // diminui a letra até caber numa linha; se não couber, corta com "…"
  const caber = (t, peso, tam, w, min = 12) => {
    t = String(t || ''); fonte(peso, tam);
    while (g.measureText(t).width > w && tam > min) fonte(peso, --tam);
    if (g.measureText(t).width > w) { while (t.length > 1 && g.measureText(t + '…').width > w) t = t.slice(0, -1); t += '…'; }
    return t;
  };
  return {ret, fonte, texto, caber};
}
const paraBlob = (cv, cortes) => new Promise(ok => cv.toBlob(b => { if (b) b.cortes = cortes; ok(b); }, 'image/png'));
const COR = {MARINHO: '#0E1F4D', AZUL: '#1D4EBA', AZUL2: '#2B6FE0', SUAVE: '#55627E', CLARO: '#9DB8EE'};
function topoImagem(g, L, topoH, logo, rotulo, grande, cinza) {
  const {ret, fonte} = pincel(g);
  g.save(); ret(0, -60, L, topoH + 60, 48); g.clip();
  const gr = g.createLinearGradient(0, 0, L * .6, topoH * 1.6); gr.addColorStop(0, '#13296A'); gr.addColorStop(.62, COR.MARINHO); gr.addColorStop(1, '#0A1738');
  g.fillStyle = gr; g.fillRect(0, 0, L, topoH);
  g.strokeStyle = 'rgba(255,255,255,.09)'; g.lineWidth = 1.2;
  for (let r = 110; r < 460; r += 16) { g.beginPath(); g.arc(L + 40, topoH + 60, r, 0, Math.PI * 2); g.stroke(); }
  g.restore();
  if (logo) { // logo em branco
    const h = 70, w = Math.round(logo.naturalWidth / logo.naturalHeight * h);
    const c2 = document.createElement('canvas'); c2.width = w; c2.height = h; const g2 = c2.getContext('2d');
    g2.drawImage(logo, 0, 0, w, h); g2.globalCompositeOperation = 'source-in'; g2.fillStyle = '#fff'; g2.fillRect(0, 0, w, h);
    g.drawImage(c2, 50, 36);
  }
  g.textBaseline = 'middle'; g.textAlign = 'left';
  fonte(800, 15, 5); g.fillStyle = COR.CLARO; g.fillText(rotulo, 50, 140);
  fonte(900, 56); g.fillStyle = '#fff'; g.fillText(grande + ' ', 48, 190);
  const wm = g.measureText(grande + ' ').width; g.fillStyle = COR.CLARO; g.fillText(cinza, 48 + wm, 190);
  if ('letterSpacing' in g) g.letterSpacing = '0px';
}
const subtituloDia = c => c.tipo === CEIA ? 'Santa Ceia' : TIPOS_ESCALA.includes(c.tipo) ? horaCulto(c) : c.titulo;
async function imagemEscala() {
  const itens = itensEscala(), logo = await prepararCanvas();
  const L = 1300, M = 40, P = 30, topoH = 300, cartaoY = 236, cab = 52, folga = 10, col0 = 236, LH = 26;
  const larg = (L - M * 2 - P * 2 - col0) / FUNCOES.length;
  // altura de cada linha conforme a quantidade de nomes
  const linhas = itens.map(c => {
    const e = lerEscala(c), maxN = cancelado(c) ? 1 : Math.max(1, ...FUNCOES.map(f => nomesDe(e[f]).length));
    const extras = cancelado(c) ? [] : funcoesDo(c, e).filter(f => !FUNCOES.includes(f)).map(f => [f, nomesDe(e[f])]);
    return {c, e, h: Math.max(c.ministrante ? 96 : 84, 28 + maxN * LH), extras};
  });
  const cartaoH = P + cab + linhas.reduce((s, l) => s + l.h + folga + l.extras.length * (52 + folga), 0) - folga + P;
  const A = cartaoY + Math.max(cartaoH, 200) + 96;
  const cv = document.createElement('canvas'); cv.width = L; cv.height = A;
  const g = cv.getContext('2d'), {ret, fonte, texto, caber} = pincel(g);
  g.fillStyle = '#EEF2F9'; g.fillRect(0, 0, L, A);
  topoImagem(g, L, topoH, logo, 'ESCALA DO MÊS', MESES[agMes], String(agAno));
  g.save(); g.shadowColor = 'rgba(14,31,77,.22)'; g.shadowBlur = 40; g.shadowOffsetY = 18;
  ret(M, cartaoY, L - M * 2, Math.max(cartaoH, 200), 32); g.fillStyle = '#fff'; g.fill(); g.restore();
  const x0 = M + P;
  g.textBaseline = 'middle'; fonte(800, 14, 2); g.fillStyle = COR.SUAVE; g.textAlign = 'left'; g.fillText('CULTO', x0 + 4, cartaoY + P + 16); g.textAlign = 'center';
  FUNCOES.forEach((f, i) => {
    const [fb, ft] = COR_FUNC[corFuncao(f)], cx = x0 + col0 + larg * i + larg / 2;
    fonte(800, 13, 1.2); const w = Math.min(larg - 10, g.measureText(f.toUpperCase()).width + 26);
    ret(cx - w / 2, cartaoY + P + 1, w, 30, 15); g.fillStyle = fb; g.fill(); g.fillStyle = ft; g.fillText(f.toUpperCase(), cx, cartaoY + P + 16);
  });
  if ('letterSpacing' in g) g.letterSpacing = '0px';
  let y = cartaoY + P + cab; const cortes = [y - folga / 2];
  const caixa = (x, yy, w, h, fundo, borda) => { ret(x + 4, yy, w - 8, h, 16); g.fillStyle = fundo; g.fill(); if (borda) { g.strokeStyle = borda; g.lineWidth = 2; g.stroke(); } };
  for (const {c, e, h, extras} of linhas) {
    const d = dataDe(c.data), ceia = c.tipo === CEIA, evento = !TIPOS_ESCALA.includes(c.tipo) && !cancelado(c);
    const fundo = ceia ? '#FBF1DC' : evento ? '#EFE8FC' : '#F2F6FD', borda = ceia ? '#F1DFB8' : evento ? '#DED2F7' : '#DCE5F5';
    const gd = g.createLinearGradient(x0, y, x0 + 66, y + h); gd.addColorStop(0, COR.AZUL2); gd.addColorStop(1, COR.MARINHO);
    ret(x0, y + h / 2 - 36, 66, 72, 18); g.fillStyle = gd; g.fill();
    g.fillStyle = '#fff'; fonte(900, 28); g.fillText(String(d.getDate()), x0 + 33, y + h / 2 - 8);
    fonte(800, 12, 1); g.fillText(SEMANA[d.getDay()].toUpperCase(), x0 + 33, y + h / 2 + 19); if ('letterSpacing' in g) g.letterSpacing = '0px';
    { // título, horário e quem ministra ao lado da data
      g.textAlign = 'left'; const w = col0 - 86;
      const ls = [[c.titulo || 'Culto', 800, 16, ceia ? '#8A5300' : evento ? '#5B3BB5' : COR.MARINHO],
        [cancelado(c) ? '' : [horaCulto(c), diaDoGrupo(c)].filter(Boolean).join(' · '), 700, 14, COR.SUAVE],
        [c.ministrante ? '🎤 ' + c.ministrante : '', 700, 13, '#5B3BB5']].filter(l => l[0]);
      ls.forEach(([t, peso, tam, cor], k) => { g.fillStyle = cor; g.fillText(caber(t, peso, tam, w), x0 + 78, y + h / 2 + (k - (ls.length - 1) / 2) * 21); });
      g.textAlign = 'center';
    }
    if (cancelado(c)) { caixa(x0 + col0, y, larg * FUNCOES.length, h, '#FCEBEC'); g.fillStyle = '#C8323C'; fonte(800, 20); g.fillText('Não haverá culto', x0 + col0 + larg * FUNCOES.length / 2, y + h / 2); }
    else FUNCOES.forEach((f, i) => {
      const x = x0 + col0 + larg * i, nomes = nomesDe(e[f]);
      if (!nomes.length) { caixa(x, y, larg, h, '#fff', '#E6ECF7'); g.fillStyle = '#9DABC5'; fonte(700, 20); g.fillText('—', x + larg / 2, y + h / 2); return; }
      const [fb, ft] = COR_FUNC[corFuncao(f)];
      caixa(x, y, larg, h, fb, misturar(fb, ft, .16)); g.fillStyle = ft;
      if (nomes.length === 1) { texto(nomes[0], x + larg / 2, y + h / 2, larg - 8, 800, 20); return; }
      let s = 18; fonte(800, s); while (nomes.some(n => g.measureText(n).width > larg - 22) && s > 11) fonte(800, --s);
      nomes.forEach((n, k) => g.fillText(n, x + larg / 2, y + h / 2 + (k - (nomes.length - 1) / 2) * LH));
    });
    y += h + folga;
    for (const [f, nomes] of extras) {
      const [fb, ft] = COR_FUNC[corFuncao(f)];
      caixa(x0, y, L - M * 2 - P * 2, 52, fb); g.textAlign = 'left';
      fonte(800, 13, 1.5); g.fillStyle = ft; const rot = rotuloFuncao(f).toUpperCase(); g.fillText(rot, x0 + 22, y + 26);
      const wr = g.measureText(rot).width; if ('letterSpacing' in g) g.letterSpacing = '0px';
      fonte(800, 18); g.fillStyle = COR.MARINHO; g.fillText(nomes.join(', ') || '—', x0 + 40 + wr, y + 26); g.textAlign = 'center';
      y += 52 + folga;
    }
    cortes.push(y - folga / 2);
  }
  if (!itens.length) { g.fillStyle = COR.SUAVE; fonte(700, 20); g.fillText('Nenhum culto marcado', L / 2, cartaoY + 130); }
  g.textAlign = 'center'; fonte(700, 17, 1); g.fillStyle = COR.SUAVE; g.fillText('CNC Church  ·  Conectados no céu', L / 2, A - 46);
  return paraBlob(cv, cortes);
}
/* ---------- imagem da Escala da Mídia / da Intercessão (modelo do líder: topo azul com raios de luz, tabela no fundo branco) ---------- */
const ICONES_ESC = {'Mídia': ['M4 8h3l2-3h6l2 3h3v11H4z', [12, 13, 3.5]], 'Projeção': ['M5 4h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM8 20h8M12 16v4'],
  'Intercessão': ['M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z']};
function iconeEsc(g, f, x, y, tam, cor) {
  const ic = ICONES_ESC[f]; if (!ic) return 0;
  g.save(); g.translate(x, y); g.scale(tam / 24, tam / 24); g.strokeStyle = cor; g.lineWidth = 2.3; g.lineCap = g.lineJoin = 'round';
  g.stroke(new Path2D(ic[0])); if (ic[1]) { g.beginPath(); g.arc(...ic[1], 0, Math.PI * 2); g.stroke(); }
  g.restore(); return tam;
}
const nomesJuntos = l => l.length > 1 ? l.slice(0, -1).join(', ') + ' e ' + l[l.length - 1] : l[0] || '';
async function imagemEscalaGrupo(grupo, nota = notaDe(grupo)) {
  const itens = itensEscala(), logo = await prepararCanvas(), funcs = GRUPOS_ESC[grupo].funcs;
  try { await Promise.all(['italic 600 22px', '900 120px'].map(f => document.fonts.load(f + ' Montserrat'))); } catch {}
  const L = 1080, M = 56, BANDA = 390, TY = 286, CAB = 66, LH = 60, C1 = 150, C2 = 172, cw = (L - M * 2 - C1 - C2) / funcs.length;
  const tabH = CAB + Math.max(1, itens.length) * LH;
  const cvT = document.createElement('canvas').getContext('2d');
  // altura da observação (quebra em linhas)
  const notaLinhas = []; if (nota) { cvT.font = 'italic 600 22px Montserrat, sans-serif'; let l = ''; for (const w of nota.split(/\s+/)) { const t = l ? l + ' ' + w : w; if (cvT.measureText(t).width > L * .86 - 150 && l) { notaLinhas.push(l); l = w; } else l = t; } if (l) notaLinhas.push(l); }
  const notaH = nota ? Math.max(86, 34 + notaLinhas.length * 30) : 0;
  const A = Math.max(1080, TY + tabH + (nota ? 30 + notaH : 0) + 64);
  const cv = document.createElement('canvas'); cv.width = L; cv.height = A;
  const g = cv.getContext('2d'), {ret, fonte, caber} = pincel(g);
  // fundo branco com os círculos do site
  const fg = g.createRadialGradient(L / 2, A * .48, 40, L / 2, A * .48, L * .8); fg.addColorStop(0, '#FFFFFF'); fg.addColorStop(.55, '#F1F5FD'); fg.addColorStop(1, '#E1E9F8');
  g.fillStyle = fg; g.fillRect(0, 0, L, A);
  g.strokeStyle = 'rgba(29,78,186,.13)'; g.lineWidth = 2;
  for (const cx of [-190, L + 190]) for (let r = 47; r < 460; r += 48) { g.beginPath(); g.arc(cx, A * .58, r, 0, Math.PI * 2); g.stroke(); }
  // topo azul com raios de luz que somem até a tabela
  const bg = g.createLinearGradient(0, 0, L, BANDA); bg.addColorStop(0, '#1A3A8F'); bg.addColorStop(.55, COR.MARINHO); bg.addColorStop(1, '#0A1738');
  g.fillStyle = bg; g.fillRect(0, 0, L, BANDA);
  { const rc = document.createElement('canvas'); rc.width = L; rc.height = BANDA; const r = rc.getContext('2d'), cx = 150, cy = 150;
    r.fillStyle = 'rgba(140,175,255,.22)';
    for (let a = 0; a < 360; a += 10) { const a1 = a * Math.PI / 180, a2 = (a + 3.2) * Math.PI / 180; r.beginPath(); r.moveTo(cx, cy); r.lineTo(cx + Math.cos(a1) * 2000, cy + Math.sin(a1) * 2000); r.lineTo(cx + Math.cos(a2) * 2000, cy + Math.sin(a2) * 2000); r.closePath(); r.fill(); }
    const luz = r.createRadialGradient(cx, cy, 0, cx, cy, 520); luz.addColorStop(0, 'rgba(120,165,255,.45)'); luz.addColorStop(1, 'rgba(120,165,255,0)'); r.fillStyle = luz; r.fillRect(0, 0, L, BANDA);
    r.globalCompositeOperation = 'destination-in'; const fade = r.createLinearGradient(0, 0, 0, BANDA); fade.addColorStop(0, '#000'); fade.addColorStop(.6, 'rgba(0,0,0,.85)'); fade.addColorStop(1, 'rgba(0,0,0,0)');
    r.fillStyle = fade; r.fillRect(0, 0, L, BANDA); g.drawImage(rc, 0, 0); }
  // logo branco + título
  let xt = M;
  if (logo) { const h = 104, w = Math.round(logo.naturalWidth / logo.naturalHeight * h);
    const c2 = document.createElement('canvas'); c2.width = w; c2.height = h; const g2 = c2.getContext('2d');
    g2.drawImage(logo, 0, 0, w, h); g2.globalCompositeOperation = 'source-in'; g2.fillStyle = '#fff'; g2.fillRect(0, 0, w, h);
    g.drawImage(c2, M, 112); xt = M + w + 30; }
  g.textBaseline = 'alphabetic'; g.textAlign = 'left';
  fonte(800, 18, 5); g.fillStyle = '#9DB8EE'; g.fillText(`${MESES[agMes].toUpperCase()} · ${agAno}`, xt + 4, 64);
  let t1 = 84; fonte(900, t1); while (g.measureText('ESCALA DA').width > L - M - xt && t1 > 40) fonte(900, --t1);
  g.fillStyle = '#fff'; g.fillText('ESCALA DA', xt, 64 + 14 + t1 * .78);
  const tit = GRUPOS_ESC[grupo].titulo; let t2 = 124; fonte(900, t2); while (g.measureText(tit).width > L - M - xt && t2 > 40) fonte(900, --t2);
  const yb = 64 + 14 + t1 * .78 + 10 + t2 * .74, tg = g.createLinearGradient(0, yb - t2 * .74, 0, yb); tg.addColorStop(0, '#B9D2FF'); tg.addColorStop(.55, '#5B92FF'); tg.addColorStop(1, '#2B6BFF');
  g.fillStyle = tg; g.fillText(tit, xt - 3, yb);
  if ('letterSpacing' in g) g.letterSpacing = '0px';
  // tabela
  const X = M, W = L - M * 2;
  g.save(); g.shadowColor = 'rgba(14,31,77,.35)'; g.shadowBlur = 50; g.shadowOffsetY = 22; ret(X, TY, W, tabH, 26); g.fillStyle = '#fff'; g.fill(); g.restore();
  g.save(); ret(X, TY, W, tabH, 26); g.clip();
  g.fillStyle = COR.MARINHO; g.fillRect(X, TY, W, CAB);
  funcs.forEach((f, i) => { g.fillStyle = COR_FUNC[corFuncao(f)][1]; g.fillRect(X + C1 + C2 + cw * i, TY, cw, CAB); });
  g.textBaseline = 'middle'; g.textAlign = 'center'; g.fillStyle = '#fff';
  fonte(800, 22, 1); g.fillText('DATA', X + C1 / 2, TY + CAB / 2); g.fillText('DIA', X + C1 + C2 / 2, TY + CAB / 2);
  funcs.forEach((f, i) => {
    const rot = (f === 'Mídia' ? 'FOTO / VÍDEO' : f).toUpperCase(); fonte(800, 22, 1);
    const tw = g.measureText(rot).width, iw = ICONES_ESC[f] ? 30 + 10 : 0, x0 = X + C1 + C2 + cw * i + cw / 2 - (tw + iw) / 2;
    iconeEsc(g, f, x0, TY + CAB / 2 - 15, 30, '#fff'); g.fillStyle = '#fff'; g.textAlign = 'left'; g.fillText(rot, x0 + iw, TY + CAB / 2); g.textAlign = 'center';
  });
  if ('letterSpacing' in g) g.letterSpacing = '0px';
  let y = TY + CAB; const cortes = [y];
  itens.forEach((c, k) => {
    const d = dataDe(c.data), e = lerEscala(c);
    g.fillStyle = k % 2 ? '#fff' : '#F6F9FE'; g.fillRect(X, y, W, LH);
    if (k) { g.fillStyle = '#E3EAF7'; g.fillRect(X, y, W, 1.5); }
    g.fillStyle = COR.AZUL; fonte(900, 32); g.fillText(`${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`, X + C1 / 2, y + LH / 2 + 1);
    const especial = c.tipo === CEIA ? 'SANTA CEIA' : !TIPOS_ESCALA.includes(c.tipo) ? (c.titulo || c.tipo || '').toUpperCase() : '';
    g.fillStyle = '#5A6782'; fonte(700, 20, 1.5); g.fillText(DIAS_NOME[d.getDay()].replace('-feira', '').toUpperCase(), X + C1 + C2 / 2, y + LH / 2 - (especial ? 9 : -1));
    if (especial) { g.fillStyle = c.tipo === CEIA ? '#A3122A' : '#5B3BB5'; g.fillText(caber(especial, 800, 12, C2 - 20, 9), X + C1 + C2 / 2, y + LH / 2 + 15); }
    if ('letterSpacing' in g) g.letterSpacing = '0px';
    if (cancelado(c)) { g.fillStyle = '#FCEBEC'; g.fillRect(X + C1 + C2, y, cw * funcs.length, LH); g.fillStyle = '#C8323C'; fonte(800, 24); g.fillText('Não haverá culto', X + C1 + C2 + cw * funcs.length / 2, y + LH / 2 + 1); }
    else funcs.forEach((f, i) => {
      const nomes = nomesDe(e[f]), x = X + C1 + C2 + cw * i, [fb, ft] = COR_FUNC[corFuncao(f)];
      if (nomes.length > 1) { g.fillStyle = fb; g.fillRect(x, y + (k ? 1.5 : 0), cw, LH - (k ? 1.5 : 0)); }
      g.fillStyle = nomes.length ? ft : '#9DABC5';
      g.fillText(nomes.length ? caber(nomesJuntos(nomes), 800, nomes.length > 1 ? 27 : 30, cw - 24, 14) : '—', x + cw / 2, y + LH / 2 + 1);
    });
    g.fillStyle = '#E3EAF7'; for (const xl of [X + C1, X + C1 + C2, ...funcs.slice(1).map((_, i) => X + C1 + C2 + cw * (i + 1))]) g.fillRect(xl - .75, y, 1.5, LH);
    y += LH; cortes.push(y);
  });
  if (!itens.length) { g.fillStyle = COR.SUAVE; fonte(700, 22); g.fillText('Nenhum culto marcado', L / 2, y + LH / 2); y += LH; }
  g.restore();
  g.strokeStyle = '#D6E1F6'; g.lineWidth = 2; ret(X, TY, W, tabH, 26); g.stroke();
  // observação do rodapé (o líder edita)
  if (nota) {
    const nw = L * .86, nx = (L - nw) / 2, ny = TY + tabH + 30;
    g.save(); g.shadowColor = 'rgba(14,31,77,.18)'; g.shadowBlur = 30; g.shadowOffsetY = 12; ret(nx, ny, nw, notaH, 24); g.fillStyle = '#fff'; g.fill(); g.restore();
    ret(nx, ny, nw, notaH, 24); g.strokeStyle = '#D6E1F6'; g.lineWidth = 2; g.stroke();
    const corN = COR_FUNC[corFuncao(funcs[0])][1];
    iconeEsc(g, funcs[0], nx + 34, ny + notaH / 2 - 22, 44, corN);
    g.fillStyle = COR.AZUL; g.fillRect(nx + 104, ny + 20, 2, notaH - 40);
    g.fillStyle = COR.MARINHO; g.textAlign = 'left'; g.font = 'italic 600 22px Montserrat, sans-serif';
    notaLinhas.forEach((l, i) => g.fillText(l, nx + 126, ny + notaH / 2 + (i - (notaLinhas.length - 1) / 2) * 30));
  }
  g.fillStyle = COR.MARINHO; g.fillRect(0, A - 12, L, 12);
  return paraBlob(cv, cortes);
}
// compromisso com escala: manda a imagem da escala do dia junto com o texto
const temEscalaParaImagem = c => !!c && naEscala(c) && (cancelado(c) || funcoesDo(c, lerEscala(c)).some(f => nomesDe(lerEscala(c)[f]).length));
document.addEventListener('click', async e => {
  const a = e.target.closest('[data-ag-whats]'); if (!a) return;
  const c = agenda.find(x => x.id === a.dataset.agWhats);
  if (c && problemasDia(c).length) { e.preventDefault(); bloqueioDia(c); return; } // incompleto: não manda nem só a mensagem
  if (!temEscalaParaImagem(c)) return; // compromisso sem escala (completo): segue com o texto
  e.preventDefault();
  try { await enviarComImagem(await imagemDia(c), `escala-${c.data}.png`, textoCompromisso(c)); }
  catch (err) { aviso('Não consegui gerar a imagem: ' + err.message, true); window.open(a.href, '_blank', 'noopener'); }
});
async function imagemDia(c) {
  const logo = await prepararCanvas(), e = lerEscala(c), d = dataDe(c.data);
  const funcs = cancelado(c) ? [] : funcoesDo(c, e);
  const L = 1080, M = 40, P = 30, topoH = 300, cartaoY = 236, LH = 74, min = !cancelado(c) && c.ministrante;
  const cartaoH = P + 70 + (min ? LH : 0) + funcs.length * LH + P - 10;
  const A = cartaoY + cartaoH + 96;
  const cv = document.createElement('canvas'); cv.width = L; cv.height = A;
  const g = cv.getContext('2d'), {ret, fonte, caber} = pincel(g);
  g.fillStyle = '#EEF2F9'; g.fillRect(0, 0, L, A);
  const pub = escCfg.pub[c.data.slice(0, 7)];
  topoImagem(g, L, topoH, logo, pub ? 'ESCALA DO DIA · ATUALIZADA' : 'ESCALA DO DIA', `${SEMANA[d.getDay()][0].toUpperCase() + SEMANA[d.getDay()].slice(1)}, ${d.getDate()}`, MESES[d.getMonth()].slice(0, 3).toLowerCase());
  g.save(); g.shadowColor = 'rgba(14,31,77,.22)'; g.shadowBlur = 40; g.shadowOffsetY = 18;
  ret(M, cartaoY, L - M * 2, cartaoH, 32); g.fillStyle = '#fff'; g.fill(); g.restore();
  const x0 = M + P, W = L - M * 2 - P * 2; let y = cartaoY + P;
  const ceia = c.tipo === CEIA;
  ret(x0, y, W, 56, 16); g.fillStyle = cancelado(c) ? '#FCEBEC' : ceia ? '#FBF1DC' : '#EEF3FC'; g.fill();
  g.textAlign = 'center'; g.fillStyle = cancelado(c) ? '#C8323C' : ceia ? '#8A5300' : COR.AZUL; fonte(800, 21);
  g.fillText(caber(cancelado(c) ? `${c.titulo} · Não haverá culto` : [c.titulo, c.inicio && horaCulto(c), diaDoGrupo(c), c.local].filter(Boolean).join(' · '), 800, 21, W - 30), L / 2, y + 28);
  y += 70;
  const linha = (rot, t, fb, ft) => {
    ret(x0, y, W, LH - 10, 16); g.fillStyle = fb; g.fill();
    g.textAlign = 'left'; fonte(800, 14, 2); g.fillStyle = ft; g.fillText(rot, x0 + 24, y + (LH - 10) / 2);
    if ('letterSpacing' in g) g.letterSpacing = '0px';
    g.textAlign = 'right'; g.fillStyle = COR.MARINHO; g.fillText(caber(t, 800, 22, W - 330), x0 + W - 24, y + (LH - 10) / 2);
    y += LH;
  };
  if (min) linha('MINISTRAÇÃO', c.ministrante, '#F4EFFD', '#5B3BB5');
  for (const f of funcs) {
    const nomes = nomesDe(e[f]), [fb, ft] = COR_FUNC[corFuncao(f)];
    ret(x0, y, W, LH - 10, 16); g.fillStyle = fb; g.fill();
    g.textAlign = 'left'; fonte(800, 14, 2); g.fillStyle = ft; g.fillText(rotuloFuncao(f).toUpperCase(), x0 + 24, y + (LH - 10) / 2);
    if ('letterSpacing' in g) g.letterSpacing = '0px';
    g.textAlign = 'right'; g.fillStyle = nomes.length ? COR.MARINHO : '#9DABC5'; let s = 22; fonte(800, s);
    const t = nomes.join(', ') || '—'; while (g.measureText(t).width > W - 330 && s > 13) fonte(800, --s);
    g.fillText(t, x0 + W - 24, y + (LH - 10) / 2);
    y += LH;
  }
  g.textAlign = 'center'; fonte(700, 17, 1); g.fillStyle = COR.SUAVE; g.fillText('CNC Church  ·  Conectados no céu', L / 2, A - 46);
  return paraBlob(cv, []);
}
const nomeArquivoEscala = () => `escala-${semAcento(MESES[agMes])}-${agAno}.png`;

/* ---------- PDF de verdade (sem imprimir): a imagem vira páginas A4, sem cortar no meio de um item ---------- */
async function pdfDeImagem(blob) {
  const img = await createImageBitmap(blob), W = img.width, H = img.height;
  const pw = 595.28, ph = 841.89, k = pw / W, maxPx = Math.floor(ph / k);
  const cortes = (blob.cortes || []).filter(y => y > 0 && y < H).sort((a, b) => a - b);
  const fatias = []; let ini = 0;
  while (H - ini > maxPx) {
    const bons = cortes.filter(y => y > ini + maxPx * .45 && y <= ini + maxPx);
    const fim = bons.length ? bons[bons.length - 1] : ini + maxPx;
    fatias.push([ini, fim]); ini = fim;
  }
  fatias.push([ini, H]);
  const enc = new TextEncoder(), partes = [], offs = []; let tam = 0;
  const add = p => { const b = typeof p === 'string' ? enc.encode(p) : p; partes.push(b); tam += b.length; };
  const obj = (n, f) => { offs[n] = tam; add(`${n} 0 obj\n`); f(); add('\nendobj\n'); };
  add('%PDF-1.4\n');
  const n = fatias.length;
  obj(1, () => add('<< /Type /Catalog /Pages 2 0 R >>'));
  obj(2, () => add(`<< /Type /Pages /Kids [${fatias.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}] /Count ${n} >>`));
  for (let i = 0; i < n; i++) {
    const [a, b] = fatias[i], h = b - a, cv = document.createElement('canvas'); cv.width = W; cv.height = h;
    const g = cv.getContext('2d'); g.fillStyle = '#EEF2F9'; g.fillRect(0, 0, W, h); g.drawImage(img, 0, a, W, h, 0, 0, W, h);
    const jpg = new Uint8Array(await (await new Promise(ok => cv.toBlob(ok, 'image/jpeg', .93))).arrayBuffer());
    const p = 3 + i * 3, hp = h * k;
    const cont = `0.933 0.949 0.976 rg 0 0 ${pw} ${ph} re f q ${pw} 0 0 ${hp.toFixed(2)} 0 ${(ph - hp).toFixed(2)} cm /Im0 Do Q`;
    obj(p, () => add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw} ${ph}] /Resources << /XObject << /Im0 ${p + 2} 0 R >> >> /Contents ${p + 1} 0 R >>`));
    obj(p + 1, () => add(`<< /Length ${cont.length} >>\nstream\n${cont}\nendstream`));
    obj(p + 2, () => { add(`<< /Type /XObject /Subtype /Image /Width ${W} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>\nstream\n`); add(jpg); add('\nendstream'); });
  }
  const xref = tam, tot = 3 + n * 3;
  add(`xref\n0 ${tot}\n0000000000 65535 f \n` + Array.from({length: tot - 1}, (_, j) => String(offs[j + 1]).padStart(10, '0') + ' 00000 n \n').join(''));
  add(`trailer\n<< /Size ${tot} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
  return new Blob(partes, {type: 'application/pdf'});
}
// salvar um arquivo: no computador baixa; no celular abre o "Salvar" do aparelho (precisa de um toque novo)
async function salvarArquivo(blob, nome) {
  const arq = new File([blob], nome, {type: blob.type});
  if (!matchMedia('(pointer: coarse)').matches || !(navigator.canShare && navigator.canShare({files: [arq]}))) { baixar(blob, nome); aviso('Arquivo baixado: ' + nome); return; }
  abrirFolha(cabFolha('Arquivo pronto', esc(nome))
    + `<div class="esc-pub"><button type="button" class="pub-op" id="sv-ok"><span class="pub-ic verde"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg></span><b>Salvar no celular</b><small>Escolha “Salvar em Arquivos” ou mande no WhatsApp</small></button></div>`);
  $('#sv-ok').addEventListener('click', async () => {
    try { await navigator.share({files: [arq]}); fecharFolha(); } catch (err) { if (err.name !== 'AbortError') { baixar(blob, nome); fecharFolha(); } }
  });
}

/* ---------- resumo do mês (agenda): todos os compromissos numa imagem ou PDF ---------- */
const COR_TIPO = {'Culto': ['#1D4EBA', '#FFFFFF'], 'Santa Ceia': ['#F6E3BC', '#8A5300'], 'Evento': ['#E6ECF7', '#0E1F4D'], 'Reunião': ['#EDE7FA', '#5B3BB5'],
  'Ensaio': ['#E3F4EC', '#14724C'], 'Conferência': ['#0E1F4D', '#FFFFFF'], 'Outro': ['#F1F4FA', '#55627E']};
async function imagemResumo(ano, mes, comNiver) {
  const comps = itensDoMes(ano, mes).filter(i => !i.aniversario);
  const nivers = comNiver ? aniversariosDoMes(ano, mes).sort((a, b) => a.data.localeCompare(b.data) || semAcento(a.membro.nome).localeCompare(semAcento(b.membro.nome))) : [];
  const logo = await prepararCanvas();
  const L = 1080, M = 40, P = 30, cartaoY = 236, W = L - M * 2 - P * 2, folga = 12;
  const alt = c => 100 + (c.ministrante ? 28 : 0);
  const nivH = nivers.length ? 74 + Math.ceil(nivers.length / 2) * 42 : 0;
  const cartaoH = P + comps.reduce((s, c) => s + alt(c) + folga, 0) - folga + (nivH ? 28 + nivH : 0) + P;
  const A = cartaoY + cartaoH + 96;
  const cv = document.createElement('canvas'); cv.width = L; cv.height = A;
  const g = cv.getContext('2d'), {ret, fonte, caber} = pincel(g);
  g.fillStyle = '#EEF2F9'; g.fillRect(0, 0, L, A);
  topoImagem(g, L, 300, logo, 'AGENDA DO MÊS', MESES[mes], String(ano));
  g.save(); g.shadowColor = 'rgba(14,31,77,.22)'; g.shadowBlur = 40; g.shadowOffsetY = 18;
  ret(M, cartaoY, L - M * 2, cartaoH, 32); g.fillStyle = '#fff'; g.fill(); g.restore();
  const x0 = M + P; let y = cartaoY + P; const cortes = [y - 6];
  g.textBaseline = 'middle';
  for (const c of comps) {
    const h = alt(c), d = dataDe(c.data), [fb, ft] = COR_TIPO[c.tipo] || COR_TIPO.Outro, canc = cancelado(c);
    ret(x0, y, W, h, 20); g.fillStyle = canc ? '#FCEBEC' : '#F5F8FD'; g.fill();
    const gd = g.createLinearGradient(x0 + 16, y, x0 + 86, y + h); gd.addColorStop(0, COR.AZUL2); gd.addColorStop(1, COR.MARINHO);
    ret(x0 + 16, y + h / 2 - 38, 72, 76, 18); g.fillStyle = canc ? '#C8323C' : gd; g.fill();
    g.textAlign = 'center'; g.fillStyle = '#fff'; fonte(900, 30); g.fillText(String(d.getDate()), x0 + 52, y + h / 2 - 9);
    fonte(800, 12, 1); g.fillText(SEMANA[d.getDay()].toUpperCase(), x0 + 52, y + h / 2 + 20); if ('letterSpacing' in g) g.letterSpacing = '0px';
    const tp = (c.tipo || 'Outro').toUpperCase(); fonte(800, 12, 1.2); const pw = g.measureText(tp).width + 28;
    ret(x0 + W - 18 - pw, y + 18, pw, 30, 15); g.fillStyle = fb; g.fill(); g.fillStyle = ft; g.fillText(tp, x0 + W - 18 - pw / 2, y + 33); if ('letterSpacing' in g) g.letterSpacing = '0px';
    const tx = x0 + 108; g.textAlign = 'left';
    g.fillStyle = canc ? '#C8323C' : COR.MARINHO; g.fillText(caber(c.titulo + (canc ? ' · Cancelado' : ''), 800, 23, W - 108 - pw - 36), tx, y + 34);
    g.fillStyle = COR.SUAVE; g.fillText(caber([diaDoGrupo(c), horario(c) || 'Horário a definir', c.local].filter(Boolean).join(' · '), 700, 17, W - 130), tx, y + 66);
    if (c.ministrante) { g.fillStyle = '#5B3BB5'; g.fillText(caber('🎤 Ministração: ' + c.ministrante, 700, 16, W - 130), tx, y + 94); }
    y += h + folga; cortes.push(y - folga / 2);
  }
  if (nivers.length) {
    y += 16; g.textAlign = 'left'; fonte(800, 15, 3); g.fillStyle = '#9A5B00'; g.fillText('🎂  ANIVERSARIANTES DO MÊS', x0 + 6, y + 22); if ('letterSpacing' in g) g.letterSpacing = '0px';
    y += 58; cortes.push(y - 8);
    const cw = W / 2;
    nivers.forEach((n, i) => {
      const cx = x0 + (i % 2) * cw, cy = y + Math.floor(i / 2) * 42;
      ret(cx, cy, cw - 10, 34, 12); g.fillStyle = '#FFF6E6'; g.fill();
      fonte(900, 16); g.fillStyle = '#9A5B00'; g.fillText(n.data.slice(8, 10), cx + 14, cy + 17);
      g.fillStyle = COR.MARINHO; g.fillText(caber((n.membro.nome || '').trim(), 700, 16, cw - 76), cx + 52, cy + 17);
      if (i % 2) cortes.push(cy + 38);
    });
  }
  g.textAlign = 'center'; fonte(700, 17, 1); g.fillStyle = COR.SUAVE; g.fillText('CNC Church  ·  Conectados no céu', L / 2, A - 46);
  return paraBlob(cv, cortes);
}
let rs = null;
function abrirResumo() { rs = {ano: agAno, mes: agMes, niver: true}; desenharResumo(); }
function desenharResumo() {
  const {ano, mes} = rs, comps = itensDoMes(ano, mes).filter(i => !i.aniversario), nivers = aniversariosDoMes(ano, mes);
  const ic = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
  abrirFolha(cabFolha('Resumo do mês', 'Todos os compromissos do mês numa imagem ou em PDF, para enviar ou imprimir.')
    + `<div class="rs-mes"><button type="button" class="esc-nav" data-rs="-1" aria-label="Mês anterior">${SETA_E}</button><b>${MESES[mes]} ${ano}</b><button type="button" class="esc-nav" data-rs="1" aria-label="Próximo mês">${SETA_D}</button></div>`
    + (comps.length ? `<p class="rs-conta">${plural(comps.length, '1 compromisso', comps.length + ' compromissos')}${nivers.length ? ` · ${plural(nivers.length, '1 aniversariante', nivers.length + ' aniversariantes')}` : ''}</p>
      ${nivers.length ? `<label class="esc-marca"><input type="checkbox" id="rs-niver" ${rs.niver ? 'checked' : ''}> Incluir os aniversariantes</label>` : ''}
      <div class="esc-pub"><button type="button" class="pub-op" data-rs-ir="whats"><span class="pub-ic verde">${ICONE_WHATS}</span><b>Enviar imagem no WhatsApp</b><small>Para o grupo ou para quem quiser</small></button>
      <button type="button" class="pub-op" data-rs-ir="img"><span class="pub-ic">${ic('M12 4v11M7 10l5 5 5-5M5 20h14')}</span><b>Baixar imagem</b><small>PNG para guardar ou enviar</small></button>
      <button type="button" class="pub-op" data-rs-ir="pdf"><span class="pub-ic">${ic('M6 3h8l4 4v14H6zM14 3v4h4M9 13h6M9 17h6')}</span><b>Baixar PDF</b><small>Para imprimir ou guardar</small></button></div>`
    : `<div class="bloq"><span class="bloq-ic">${ICONE_ALERTA}</span><ul><li>Nenhum compromisso em ${MESES[mes].toLowerCase()} de ${ano}.</li></ul></div><p class="esc-dica">Não dá para gerar o resumo de um mês vazio. Cadastre os compromissos em <b>Novo compromisso</b> ou escolha outro mês.</p>`));
  folha.querySelectorAll('[data-rs]').forEach(b => b.addEventListener('click', () => { const d = new Date(rs.ano, rs.mes + +b.dataset.rs, 1); rs.ano = d.getFullYear(); rs.mes = d.getMonth(); desenharResumo(); }));
  $('#rs-niver')?.addEventListener('change', ev => { rs.niver = ev.target.checked; });
  folha.querySelectorAll('[data-rs-ir]').forEach(b => b.addEventListener('click', async () => {
    const tipo = b.dataset.rsIr, nome = `agenda-${semAcento(MESES[rs.mes])}-${rs.ano}`;
    carregando(b, true);
    try {
      const blob = await imagemResumo(rs.ano, rs.mes, rs.niver && nivers.length > 0);
      if (tipo === 'whats') await enviarComImagem(blob, nome + '.png', `Agenda de ${MESES[rs.mes].toLowerCase()} de ${rs.ano} · CNC Church`);
      else if (tipo === 'img') { baixar(blob, nome + '.png'); aviso('Imagem baixada.'); }
      else await salvarArquivo(await pdfDeImagem(blob), nome + '.pdf');
    } catch (err) { aviso('Não consegui gerar: ' + err.message, true); }
    finally { carregando(b, false); }
  }));
}
$('#ag-resumo-mes').addEventListener('click', abrirResumo);
function baixar(blob, nome) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nome; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }

/* ---------- formulário do compromisso (editar um dia) ---------- */
const agForm = $('#ag-form');
let agFormE = {};
const formComoDia = () => ({id: agForm.id.value, titulo: $('#ag-titulo').value.trim() || 'Culto', data: $('#ag-data').value, inicio: $('#ag-inicio').value,
  fim: $('#ag-fim').value, local: $('#ag-local').value.trim(), tipo: $('#ag-tipo').value, cancelado: $('#ag-cancelado').checked ? 'Sim' : '', escala: escalaTexto(agFormE),
  ministrante: $('#ag-ministrante').value.trim(), naEscala: $('#ag-naescala').checked ? 'Sim' : 'Não', grupo: agForm.dataset.grupo || ''});
// "dura mais de um dia": cria um dia na agenda para cada data (cada um com a sua escala e quem ministra)
const datasEntre = (a, b) => { const l = [], d = dataDe(a), f = dataDe(b); if (!d || !f) return l; for (; d <= f && l.length < 31; d.setDate(d.getDate() + 1)) l.push(iso(d)); return l; };
function desenharVarios() {
  const on = $('#ag-varios').checked, ini = $('#ag-data').value, ate = $('#ag-ate').value;
  $('#ag-ate-campo').hidden = !on;
  const dias = on && ate > ini ? datasEntre(ini, ate) : [];
  const g = diasDoGrupo({grupo: agForm.dataset.grupo}), eu = g.findIndex(x => x.id === agForm.id.value);
  $('#ag-varios-info').innerHTML = g.length > 1 && eu >= 0 ? `Este é o <b>dia ${eu + 1} de ${g.length}</b> deste evento. Cada dia tem o seu horário, a sua escala e quem ministra.`
    : dias.length ? `Vai criar <b>${dias.length} dias</b> (${diaCurto(dias[0])} a ${diaCurto(dias[dias.length - 1])}). Depois abra cada dia para colocar quem ministra e a escala.`
    : on ? 'Escolha até que dia vai o evento.' : '';
}
$('#ag-varios').addEventListener('change', () => { if ($('#ag-varios').checked && !$('#ag-ate').value && $('#ag-data').value) { const d = dataDe($('#ag-data').value); d.setDate(d.getDate() + 2); $('#ag-ate').value = iso(d); } desenharVarios(); });
$('#ag-ate').addEventListener('change', desenharVarios);
$('#ag-data').addEventListener('change', desenharVarios);
function desenharEscalaForm() {
  const c = formComoDia(), cancel = $('#ag-cancelado').checked;
  $('#ag-escala-campos').innerHTML = funcoesDo(c, agFormE).map(f => {
    const extra = !FUNCOES.includes(f) && !(f === CEIA && c.tipo === CEIA);
    return `<div class="esc-form-linha">${celulaEscala(c, agFormE, f)}${extra ? `<button type="button" class="esc-tira-func" data-tira-func="${esc(f)}" title="Tirar a função ${esc(f)} deste dia">&times;</button>` : ''}</div>`;
  }).join('');
  $('#ag-escala-campos').classList.toggle('desligado', cancel);
}
$('#ag-escala-campos').addEventListener('click', ev => {
  const tf = ev.target.closest('[data-tira-func]');
  if (tf) { delete agFormE[tf.dataset.tiraFunc]; desenharEscalaForm(); return; }
  acaoNaCelula(ev, () => ({c: formComoDia(), e: agFormE}), () => desenharEscalaForm);
});
$('#ag-extra-add').addEventListener('click', () => {
  const n = $('#ag-extra-nome').value.trim().replace(/\s+/g, ' ');
  if (!n) { $('#ag-extra-nome').focus(); return; }
  const f = nomeFuncao(n); agFormE[f] ||= []; $('#ag-extra-nome').value = ''; desenharEscalaForm();
});
$('#ag-extra-nome').addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); $('#ag-extra-add').click(); } });
$('#ag-cancelado').addEventListener('change', desenharEscalaForm);
$('#ag-tipo').addEventListener('change', () => { if (TIPOS_ESCALA.includes($('#ag-tipo').value)) $('#ag-naescala').checked = true; desenharEscalaForm(); });
$('#ag-data').addEventListener('change', desenharEscalaForm);
function abrirCompromisso(c = {}) {
  if (!agendaOk) { aviso('Para guardar compromissos, atualize o script da planilha (veja o README).', true); return; }
  agForm.reset();
  for (const el of agForm.elements) if (el.name && el.type !== 'checkbox') el.value = c[el.name] ?? '';
  if (!c.tipo) $('#ag-tipo').value = c.tipoPadrao || 'Culto';
  $('#ag-cancelado').checked = cancelado(c);
  $('#ag-naescala').checked = c.id ? naEscala(c) : c.naEscala === 'Sim' || TIPOS_ESCALA.includes($('#ag-tipo').value);
  agFormE = lerEscala(c);
  agForm.dataset.grupo = c.grupo || '';
  const g = diasDoGrupo(c);
  $('#ag-varios').checked = g.length > 1; $('#ag-ate').value = g.length > 1 ? g[g.length - 1].data : '';
  desenharVarios();
  const nomesMin = [...new Set([...agenda.map(x => (x.ministrante || '').trim()).filter(Boolean),
    ...registros.filter(r => r.cargo === 'Sim' && /pastor/.test(semAcento(r.cargoQual))).map(r => (r.nome || '').trim())])];
  $('#ag-ministrantes').innerHTML = nomesMin.map(n => `<option value="${esc(n)}">`).join('');
  desenharEscalaForm();
  $('#ag-form-tit').textContent = c.id ? 'Editar dia' : (c.naEscala === 'Sim' ? 'Novo dia especial' : 'Novo compromisso');
  $('#ag-excluir').style.display = c.id ? '' : 'none';
  $('#ag-compartilhar').style.display = c.id ? '' : 'none';
  if (c.id) { $('#ag-compartilhar').href = 'https://wa.me/?text=' + encodeURIComponent(textoCompromisso(c)); $('#ag-compartilhar').dataset.agWhats = c.id; }
  $('#ag-confirmar').hidden = true;
  const edAg = pode('agenda.editar'), edEsc = pode('escala.editar');
  agForm.classList.toggle('so-ler', !edAg); agForm.classList.toggle('sem-escala', !edEsc);
  $$('#ag-form > .fc-campo input, #ag-form > .fc-campo textarea, #ag-form > .fc-duas input').forEach(el => { el.readOnly = !edAg; });
  $('#ag-salvar').hidden = !edAg && !(edEsc && c.id);
  $('#ag-excluir').hidden = !pode('agenda.excluir');
  $('#ag-cancelar').textContent = $('#ag-salvar').hidden ? 'Fechar' : 'Cancelar';
  $('#ag-veu').classList.add('ver');
  setTimeout(() => (c.id ? $('#ag-titulo') : $('#ag-titulo')).focus({preventScroll: true}), 50);
  desenharAlbumNoForm();
}
$('#ag-publicar-dia').addEventListener('click', () => abrirPublicar(formComoDia()));
const fecharCompromisso = () => $('#ag-veu').classList.remove('ver');
$('#ag-fechar').addEventListener('click', fecharCompromisso);
$('#ag-cancelar').addEventListener('click', fecharCompromisso);
$('#ag-veu').addEventListener('click', e => { if (e.target.id === 'ag-veu') fecharCompromisso(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('#ag-veu').classList.contains('ver') && !$('#esc-veu').classList.contains('ver')) fecharCompromisso(); });
agForm.addEventListener('submit', async e => {
  e.preventDefault();
  const d = Object.fromEntries(new FormData(agForm));
  d.titulo = (d.titulo || '').trim().replace(/\s+/g, ' ');
  if (!d.titulo) { aviso('Preencha o título.', true); $('#ag-titulo').focus(); return; }
  if (!dataDe(d.data)) { aviso('Escolha a data.', true); $('#ag-data').focus(); return; }
  if (d.inicio && d.fim && d.fim < d.inicio) { aviso('O término precisa ser depois do início.', true); $('#ag-fim').focus(); return; }
  const varios = $('#ag-varios').checked;
  if (varios && !($('#ag-ate').value > d.data)) { aviso('Em “Até o dia”, escolha uma data depois do primeiro dia.', true); $('#ag-ate').focus(); return; }
  d.ministrante = (d.ministrante || '').trim().replace(/\s+/g, ' ');
  if (varios) d.grupo = agForm.dataset.grupo || 'g' + Date.now().toString(36);
  else if (agForm.dataset.grupo) d.grupo = agForm.dataset.grupo;
  d.cancelado = $('#ag-cancelado').checked ? 'Sim' : '';
  d.naEscala = $('#ag-naescala').checked ? 'Sim' : 'Não';
  d.escala = escalaTexto(agFormE);
  delete d.extraNome;
  const anterior = agenda.find(c => c.id === d.id);
  const btn = $('#ag-salvar'); carregando(btn, true);
  try {
    if (anterior) { clearTimeout(esperas[anterior.id]); delete esperas[anterior.id]; await filas[anterior.id]; }
    const salvo = await salvarCompromisso({...(anterior || {}), ...d, ...(d.id ? {} : {id: undefined})});
    if (anterior && anterior !== salvo) Object.assign(anterior, salvo);
    let extras = 0;
    if (varios) {
      const faltam = datasEntre(d.data, $('#ag-ate').value).slice(1).filter(dt => !agenda.some(x => x.grupo === d.grupo && x.data === dt));
      await emLotes(faltam, dt => salvarCompromisso({titulo: d.titulo, data: dt, inicio: d.inicio, fim: d.fim, local: d.local, tipo: d.tipo, ministerio: d.ministerio, descricao: d.descricao,
        naEscala: d.naEscala, grupo: d.grupo, ministrante: '', escala: '', cancelado: ''}));
      extras = faltam.length;
    }
    fecharCompromisso(); aviso(extras ? `Salvo! Criei mais ${plural(extras, '1 dia', extras + ' dias')} deste evento. Abra cada dia para colocar quem ministra.` : d.id ? 'Dia atualizado!' : 'Salvo na agenda!');
    const dt = dataDe(salvo.data); agAno = dt.getFullYear(); agMes = dt.getMonth();
    desenharAgenda(); desenharProximos();
  } catch (err) { aviso('Não foi possível salvar: ' + err.message, true); }
  finally { carregando(btn, false); }
});
$('#ag-excluir').addEventListener('click', () => { $('#ag-confirmar').hidden = false; });
$('#ag-excluir-nao').addEventListener('click', () => { $('#ag-confirmar').hidden = true; });
$('#ag-excluir-sim').addEventListener('click', async () => {
  const btn = $('#ag-excluir-sim'); carregando(btn, true);
  try { await excluirCompromisso(agForm.id.value); fecharCompromisso(); aviso('Excluído da agenda.'); desenharAgenda(); desenharProximos(); }
  catch (err) { aviso('Não foi possível excluir: ' + err.message, true); }
  finally { carregando(btn, false); }
});

/* ---------- navegação da agenda ---------- */
function mudarMes(delta) { const d = new Date(agAno, agMes + delta, 1); agAno = d.getFullYear(); agMes = d.getMonth(); agDia = ''; desenharAgenda(); }
$('#ag-mes-ant').addEventListener('click', () => mudarMes(-1));
$('#ag-mes-prox').addEventListener('click', () => mudarMes(1));
$('#ag-sem-ant').addEventListener('click', () => { const ini = mesesDoSemestre()[0]; const d = new Date(agAno, ini - 6, 1); agAno = d.getFullYear(); agMes = d.getMonth(); agDia = ''; desenharAgenda(); });
$('#ag-sem-prox').addEventListener('click', () => { const ini = mesesDoSemestre()[0]; const d = new Date(agAno, ini + 6, 1); agAno = d.getFullYear(); agMes = d.getMonth(); agDia = ''; desenharAgenda(); });
$('#ag-limpar-dia').addEventListener('click', () => { agDia = ''; desenharAgenda(); });
$('#ag-novo').addEventListener('click', () => abrirCompromisso({data: agDia || ''}));
$('#vista-agenda').addEventListener('click', e => {
  const t = e.target;
  const aba = t.closest('[data-ag-aba]'); if (aba) { agAba = aba.dataset.agAba; desenharAgenda(); return; }
  const dia = t.closest('[data-ag-dia]'); if (dia) { agDia = agDia === dia.dataset.agDia ? '' : dia.dataset.agDia; agAba = 'lista'; desenharAgenda(); return; }
  const tipo = t.closest('[data-ag-tipo]'); if (tipo) { agTipo = tipo.dataset.agTipo; desenharAgenda(); return; }
  const novo = t.closest('[data-ag-novo]'); if (novo) { e.preventDefault(); abrirCompromisso({data: novo.dataset.agNovo}); return; }
  const novoCulto = t.closest('[data-ag-novo-culto]'); if (novoCulto) { e.preventDefault(); abrirCompromisso({tipoPadrao: 'Culto', titulo: 'Culto'}); return; }
  const membro = t.closest('[data-ag-membro]'); if (membro) { abrirFicha(membro.dataset.agMembro); return; }
  const it = t.closest('[data-ag]'); if (it) { const c = agenda.find(x => x.id === it.dataset.ag); if (c) abrirCompromisso(c); }
});

/* ---------- Início: próximos compromissos ---------- */
function desenharProximos() {
  desenharTopoProximos();
  const alvo = $('#m-agenda-lista'); if (!alvo) return;
  if (!agendaOk) { alvo.innerHTML = '<div class="vazio">A agenda aparece aqui depois de atualizar o script da planilha.</div>'; return; }
  const prox = agenda.filter(c => c.data >= iso(new Date())).sort(ordemAg).slice(0, 3);
  alvo.innerHTML = prox.length ? prox.map(c => { const d = dataDe(c.data); return `<button type="button" class="prox-item ${cancelado(c) ? 'cancelado' : ''}" data-prox="${esc(c.id)}">
      <span class="ag-dia"><b>${d.getDate()}</b><small>${MESES[d.getMonth()].slice(0, 3).toLowerCase()}</small></span>
      <span class="ag-info"><span class="ag-tit">${esc(c.titulo)}</span><span class="ag-det">${cancelado(c) ? 'Não haverá' : esc([dataLonga(d).split(',')[0] + (c.inicio ? ' às ' + c.inicio : ''), c.local].filter(Boolean).join(' · '))}</span></span>
      <span class="selo ${classeTipo(c.tipo)}">${esc(c.tipo || 'Outro')}</span></button>`; }).join('')
    : '<div class="vazio">Nenhum compromisso marcado. <a href="#" data-prox-novo="1" style="color:var(--azul);font-weight:800">Novo compromisso</a></div>';
}
$('#m-agenda-lista').addEventListener('click', e => {
  const n = e.target.closest('[data-prox-novo]'); if (n) { e.preventDefault(); irPara('agenda'); abrirCompromisso({}); return; }
  const b = e.target.closest('[data-prox]'); if (!b) return;
  const c = agenda.find(x => x.id === b.dataset.prox); if (!c) return;
  const d = dataDe(c.data); agAno = d.getFullYear(); agMes = d.getMonth(); agDia = '';
  irPara('agenda'); abrirCompromisso(c);
});

/* ---------- MÍDIAS: álbuns e arquivos no Google Drive (via script da planilha) ---------- */
const MD_TIPOS = ['Culto', 'Santa Ceia', 'Evento', 'Batismo', 'Jovens', 'Conferência'];
const MD_MAX = 500 * 1024 * 1024, MD_DIRETO = 6 * 1024 * 1024; // até 6 MB vai de uma vez; maior vai em pedaços
const md = {estado: 'nada', erro: '', pastas: null, usado: 0, limite: 0, link: '', albuns: [], arquivos: [], fotos: {}, links: {},
  aberto: '', sel: new Set(), tipo: 'todos', ano: '', busca: '', fila: [], enviando: 0};
const mdMini = id => `https://drive.google.com/thumbnail?id=${encodeURIComponent(id)}&sz=w480`;
const mdGrande = id => `https://drive.google.com/thumbnail?id=${encodeURIComponent(id)}&sz=w2000`;
const mdBaixarUrl = id => `https://drive.google.com/uc?export=download&id=${encodeURIComponent(id)}`;
const mdVideo = id => `https://drive.google.com/file/d/${encodeURIComponent(id)}/preview`;
const mdPasta = id => `https://drive.google.com/drive/folders/${encodeURIComponent(id)}`;
const ehImagem = a => /^image\//.test(a.tipo || ''), ehVideo = a => /^video\//.test(a.tipo || '');
const tamanhoTxt = b => { b = +b || 0; if (b < 1024 * 1024) return Math.max(1, Math.round(b / 1024)) + ' KB'; if (b < 1024 ** 3) return (b / 1024 / 1024).toFixed(b < 10 * 1024 * 1024 ? 1 : 0).replace('.', ',') + ' MB'; return (b / 1024 ** 3).toFixed(1).replace('.', ',') + ' GB'; };
const extensao = n => ((n || '').match(/\.([A-Za-z0-9]{1,5})$/) || [, 'ARQ'])[1].toUpperCase();
const ICONE_MD = {
  up: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 16V4M7 9l5-5 5 5M4 17v2a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-2"/></svg>',
  down: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v12M7 11l5 5 5-5M4 17v2a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-2"/></svg>',
  pasta: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2.5h7a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/></svg>',
  lapis: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4"/></svg>',
  estrela: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"><path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.8l-5.2 2.8 1-5.8-4.3-4.1 5.9-.8z"/></svg>',
  lixo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9.5 7V4.5h5V7M6.5 7l1 12.5h9l1-12.5"/></svg>',
  mover: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2.5h7a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/><path d="M10 13.5h6M13.5 11l2.5 2.5-2.5 2.5"/></svg>',
  img: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="4.5" width="17" height="15" rx="3"/><circle cx="9" cy="10" r="1.8"/><path d="M20.5 16l-5-5-9 8.5"/></svg>',
  play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13l11-6.5z"/></svg>',
  cal: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>',
  voltar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
  prox: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg>'
};

/* carregamento */
async function carregarMidias(forcar) {
  if (!NUVEM) { md.estado = 'local'; return; }
  if (md.estado === 'carregando' || (md.estado === 'ok' && !forcar)) return;
  md.estado = 'carregando'; desenharMidias();
  try {
    const info = await chamar('midiaInfo');
    Object.assign(md, {pastas: info.pastas, usado: +info.usado || 0, limite: +info.limite || 0, link: info.link || ''});
    const [al, ar] = await Promise.all([chamar('midiaAlbuns'), chamar('midiaArquivos', {pasta: info.pastas.arquivos})]);
    md.albuns = al.albuns || []; md.arquivos = ar.arquivos || []; md.links[info.pastas.arquivos] = ar.link || '';
    md.estado = 'ok';
  } catch (err) {
    md.estado = /desconhecida/i.test(err.message) ? 'script' : 'erro'; md.erro = err.message;
  }
  desenharMidias(); desenharAlbumNoForm();
}
async function carregarFotos(id) {
  const r = await chamar('midiaArquivos', {pasta: id});
  md.fotos[id] = (r.arquivos || []).sort((a, b) => (a.criado || '').localeCompare(b.criado || '') || a.nome.localeCompare(b.nome));
  md.links[id] = r.link || '';
  const al = md.albuns.find(a => a.id === id);
  if (al) { al.qtd = md.fotos[id].length; al.tamanho = md.fotos[id].reduce((s, a) => s + (+a.tamanho || 0), 0); }
}
const albumDe = id => md.albuns.find(a => a.id === id);
const albunsOrdenados = () => [...md.albuns].sort((a, b) => (b.data || '').localeCompare(a.data || '') || (b.criado || '').localeCompare(a.criado || ''));
const compromissosDoDia = data => agenda.filter(c => c.data === data).sort(ordemAg);
const capasDe = al => { const c = al.capa ? [al.capa] : []; return [...c, ...(al.amostra || []).filter(x => x !== al.capa)].slice(0, 3); };

/* desenho da aba */
function desenharMidias() {
  if (!$('#vista-midias')) return;
  const ok = md.estado === 'ok';
  $('#md-aviso').hidden = ok || md.estado === 'nada';
  $('#md-aviso').innerHTML = md.estado === 'carregando' ? '<span class="girando azul"></span> Abrindo as mídias no Google Drive...'
    : md.estado === 'local' ? '<b>As mídias precisam da planilha Google.</b> Neste modo (dados só neste aparelho) não há onde guardar as fotos.'
    : md.estado === 'script' ? `<b>Falta atualizar o script da planilha.</b> ${scriptInfo.autoAtualiza ? '<button type="button" class="pilula peq" data-atualizar-script>Atualizar agora</button>' : 'Cole o <code>backend/planilha-google.gs</code> novo no Apps Script, rode “autorizarDrive” e publique uma nova versão (passo a passo no README).'}`
    : md.estado === 'erro' ? `<b>Não consegui abrir as mídias:</b> ${esc(md.erro)} <button type="button" class="pilula claro peq" data-md-recarregar>Tentar de novo</button>` : '';
  $('#md-casa').hidden = !ok || !!md.aberto; $('#md-album').hidden = !ok || !md.aberto;
  $('#md-novo').disabled = !ok;
  // topo
  const total = md.albuns.reduce((s, a) => s + (+a.qtd || 0), 0), ult = albunsOrdenados()[0];
  $('#md-resumo').innerHTML = ok ? `<b>${plural(md.albuns.length, '1 álbum', md.albuns.length + ' álbuns')}</b> · <b>${plural(total, '1 foto', total + ' fotos')}</b>${ult ? ` · último álbum: <b>${esc(ult.tema)}</b>, ${dataDe(ult.data) ? dataDe(ult.data).getDate() + ' de ' + MESES[dataDe(ult.data).getMonth()].toLowerCase() : ''}` : ''}`
    : 'Logos, artes e os álbuns de fotos da igreja, na qualidade original.';
  const pct = md.limite ? Math.min(100, md.usado / md.limite * 100) : 0;
  $('#md-espaco').hidden = !ok || !md.limite;
  $('#md-espaco').innerHTML = `<div class="tx"><span>Espaço do Google Drive</span><span>${tamanhoTxt(md.usado)} de ${tamanhoTxt(md.limite)}</span></div><div class="bar ${pct > 90 ? 'cheio' : ''}"><i style="width:${Math.max(1.5, pct)}%"></i></div>`;
  if (!ok) return;
  if (md.aberto) desenharAlbum(); else { desenharArquivos(); desenharAlbuns(); }
}
function desenharArquivos() {
  $('#md-arquivos').innerHTML = md.arquivos.length ? [...md.arquivos].sort((a, b) => (b.criado || '').localeCompare(a.criado || '')).map(a => `
    <div class="md-arq" data-ver="${esc(a.id)}" data-lista="arquivos">
      <div class="md-arq-im">${miniatura(a)}</div>
      <div class="md-arq-info"><div><b title="${esc(a.nome)}">${esc(a.nome.replace(/\.[^.]+$/, ''))}</b><small>${extensao(a.nome)} · ${tamanhoTxt(a.tamanho)}</small></div>
        <div class="md-ac"><button type="button" class="md-mini" data-md-baixar-um="${esc(a.id)}" title="Baixar" aria-label="Baixar ${esc(a.nome)}">${ICONE_MD.down}</button><button type="button" class="md-mini w" data-whats="${esc(a.id)}" title="Enviar no WhatsApp" aria-label="Enviar ${esc(a.nome)} no WhatsApp">${ICONE_WHATS}</button></div></div>
    </div>`).join('')
    : `<div class="vazio md-vazio">Nenhum arquivo ainda. Clique em <b>Adicionar arquivo</b> para guardar a logo e as artes da igreja.</div>`;
}
function miniatura(a, grande) {
  const icone = `<span class="md-tipo">${ehVideo(a) ? ICONE_MD.play : extensao(a.nome)}</span>`;
  if (!ehImagem(a) && !ehVideo(a) && !/pdf/.test(a.tipo || '')) return icone;
  return `<img src="${grande ? mdGrande(a.id) : mdMini(a.id)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'md-tipo',textContent:'${extensao(a.nome)}'}))">${ehVideo(a) ? `<span class="md-play">${ICONE_MD.play}</span>` : ''}`;
}
function desenharAlbuns() {
  const todos = albunsOrdenados();
  const anos = [...new Set(todos.map(a => (a.data || '').slice(0, 4)).filter(Boolean))].sort().reverse();
  const tiposUsados = [...new Set([...MD_TIPOS.filter(t => todos.some(a => a.tipo === t)), ...todos.map(a => a.tipo).filter(Boolean)])];
  if (md.tipo !== 'todos' && !tiposUsados.includes(md.tipo)) md.tipo = 'todos';
  $('#md-tipos').innerHTML = [['todos', 'Todos', todos.length], ...tiposUsados.map(t => [t, t, todos.filter(a => a.tipo === t).length])]
    .map(([v, t, n]) => `<button type="button" class="${md.tipo === v ? 'ativo' : ''}" data-md-tipo="${esc(v)}">${esc(t)} <b>${n}</b></button>`).join('');
  $('#md-ano').innerHTML = `<option value="">Todos os anos</option>` + anos.map(a => `<option ${md.ano === a ? 'selected' : ''}>${a}</option>`).join('');
  const t = semAcento(md.busca);
  const lista = todos.filter(a => (md.tipo === 'todos' || a.tipo === md.tipo) && (!md.ano || (a.data || '').startsWith(md.ano)) && (!t || semAcento(a.tema + ' ' + (a.descricao || '')).includes(t)));
  $('#md-albuns').innerHTML = lista.map(a => {
    const d = dataDe(a.data), cs = capasDe(a);
    return `<button type="button" class="md-alb" data-album="${esc(a.id)}">
      <span class="md-capa n${cs.length}">${cs.map(id => `<i><img src="${mdMini(id)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()"></i>`).join('') || `<i class="md-capa-vazia">${ICONE_MD.img}</i>`}
        ${d ? `<span class="md-data"><b>${String(d.getDate()).padStart(2, '0')}</b><small>${MESES[d.getMonth()].slice(0, 3)}</small></span>` : ''}
        <span class="md-qtd">${plural(+a.qtd || 0, '1 foto', (+a.qtd || 0) + ' fotos')}</span></span>
      <span class="md-alb-info"><b>${esc(a.tema)}</b><span>${d ? esc(dataLonga(d)) + ' de ' + d.getFullYear() : ''}</span>${a.tipo ? `<span class="selo ${classeTipo(a.tipo)}">${esc(a.tipo)}</span>` : ''}</span></button>`;
  }).join('') + `<button type="button" class="md-alb md-alb-novo" data-md-novo><span><span class="mais">+</span>Novo álbum<small>por data ou evento da agenda</small></span></button>`;
  $('#md-contagem').textContent = lista.length !== todos.length ? `${lista.length} de ${todos.length}` : '';
}
function desenharAlbum() {
  const al = albumDe(md.aberto); if (!al) { md.aberto = ''; desenharMidias(); return; }
  const fotos = md.fotos[al.id], d = dataDe(al.data);
  const comp = compromissosDoDia(al.data);
  $('#md-alb-cab').innerHTML = `
    <button type="button" class="md-voltar" data-md-voltar aria-label="Voltar para os álbuns">${ICONE_MD.voltar}</button>
    ${d ? `<div class="md-dt"><b>${d.getDate()}</b><small>${MESES[d.getMonth()].slice(0, 3)}</small></div>` : ''}
    <div class="md-alb-tit"><h2>${esc(al.tema)} <button type="button" class="md-lapis" data-md-editar title="Editar tema, data e tipo" aria-label="Editar álbum">${ICONE_MD.lapis}</button></h2>
      <p>${[d && `${dataLonga(d)} de ${d.getFullYear()}`, fotos ? plural(fotos.length, '1 foto', fotos.length + ' fotos') : '', fotos && tamanhoTxt(al.tamanho), 'qualidade original'].filter(Boolean).map(esc).join(' · ')}</p>
      ${al.descricao ? `<p class="md-desc">${esc(al.descricao)}</p>` : ''}
      ${comp.length ? `<div class="md-ligado">${comp.map(c => `<button type="button" data-md-comp="${esc(c.id)}">${ICONE_MD.cal}Na agenda: ${esc(c.titulo)}${c.inicio ? ' · ' + esc(c.inicio) : ''}</button>`).join('')}</div>` : ''}</div>
    <div class="md-alb-acoes">
      <button type="button" class="pilula peq" data-md-subir>${ICONE_MD.up}Subir fotos</button>
      <button type="button" class="pilula claro peq" data-md-baixar-tudo>${ICONE_MD.down}Baixar tudo</button>
      <a class="pilula claro peq" href="${esc(md.links[al.id] || mdPasta(al.id))}" target="_blank" rel="noopener">${ICONE_MD.pasta}Abrir no Drive</a>
    </div>`;
  desenharEnvio();
  if (!fotos) { $('#md-fotos').innerHTML = '<div class="vazio"><span class="girando azul"></span> Carregando as fotos...</div>'; $('#md-sel').hidden = true; return; }
  $('#md-fotos').innerHTML = fotos.length ? fotos.map(a => `
    <div class="md-ft ${md.sel.has(a.id) ? 'sel' : ''}" data-ver="${esc(a.id)}" data-lista="album">${miniatura(a)}
      <button type="button" class="md-chk" data-md-sel="${esc(a.id)}" aria-label="Selecionar ${esc(a.nome)}" aria-pressed="${md.sel.has(a.id)}">${md.sel.has(a.id) ? '✓' : ''}</button>
      ${al.capa === a.id ? '<span class="md-capa-t">Capa</span>' : ''}</div>`).join('')
    : `<div class="md-solta-vazia" data-md-subir><span class="ic">${ICONE_MD.img}</span><b>Álbum vazio</b>Clique aqui ou em <b>Subir fotos</b>${matchMedia('(pointer: fine)').matches ? ', ou arraste as fotos para esta área' : ''}. Pode subir quantas quiser.</div>`;
  const n = md.sel.size;
  $('#md-sel').hidden = !n;
  $('#md-sel').innerHTML = n ? `<b>${plural(n, '1 selecionada', n + ' selecionadas')}</b><button type="button" class="md-sel-limpar" data-md-sel-limpar>Limpar</button><span class="esp"></span>
    <button type="button" class="pilula peq verde" data-md-acao="whats">${ICONE_WHATS}WhatsApp</button>
    <button type="button" class="pilula peq" data-md-acao="baixar">${ICONE_MD.down}Baixar</button>
    <button type="button" class="pilula peq" data-md-acao="mover">${ICONE_MD.mover}Mover</button>
    ${n === 1 ? `<button type="button" class="pilula peq" data-md-acao="capa">${ICONE_MD.estrela}Usar como capa</button>` : ''}
    <button type="button" class="pilula peq" data-md-acao="apagar">${ICONE_MD.lixo}Apagar</button>` : '';
}
async function abrirAlbum(id) {
  md.aberto = id; md.sel.clear(); desenharMidias(); window.scrollTo({top: 0, behavior: 'smooth'});
  if (!md.fotos[id]) {
    try { await carregarFotos(id); } catch (err) { aviso('Não consegui abrir o álbum: ' + err.message, true); }
    if (md.aberto === id) desenharMidias();
  }
}

/* álbum: criar e editar */
function abrirFormAlbum(al) {
  const novo = !al; al = al || {data: iso(new Date()), tipo: ''};
  let tipo = al.tipo || '';
  abrirFolha(cabFolha(novo ? 'Novo álbum' : 'Editar álbum', novo ? 'Escolha a data: o site mostra o que tinha na agenda nesse dia.' : 'Mude o tema, a data, o tipo ou a descrição.') + `
    <form id="md-form" class="md-form" autocomplete="off">
      <label class="fc-rot" for="md-f-data">Data</label><input type="date" id="md-f-data" required value="${esc(al.data || '')}">
      <div id="md-sugere"></div>
      <label class="fc-rot" for="md-f-tema">Tema do álbum</label><input type="text" id="md-f-tema" required maxlength="90" placeholder="Ex.: Culto de Santa Ceia" value="${esc(al.tema || '')}">
      <span class="fc-rot">Tipo</span><div class="esc-pilulas md-tipos-f" id="md-f-tipos"></div>
      <input type="text" id="md-f-outro" maxlength="30" placeholder="Qual tipo?" hidden>
      <label class="fc-rot" for="md-f-desc">Descrição (opcional)</label><input type="text" id="md-f-desc" maxlength="200" value="${esc(al.descricao || '')}">
      <div class="esc-folha-rodape">${novo ? '' : `<button type="button" class="pilula perigo peq" id="md-f-excluir">${ICONE_MD.lixo}Excluir álbum</button><span class="esp"></span>`}
        <button type="button" class="pilula claro peq" data-fechar>Cancelar</button><button type="submit" class="pilula peq" id="md-f-ok">${novo ? 'Criar álbum' : 'Salvar'}</button></div>
    </form>`);
  const outro = $('#md-f-outro');
  const pilulas = () => {
    const custom = tipo && !MD_TIPOS.includes(tipo);
    $('#md-f-tipos').innerHTML = [...MD_TIPOS, '+ outro'].map(t => `<button type="button" class="${(t === tipo || (t === '+ outro' && (custom || !outro.hidden))) ? 'on' : ''}" data-t="${esc(t)}">${esc(t)}</button>`).join('');
    if (custom) { outro.hidden = false; outro.value = tipo; }
  };
  const sugerir = () => {
    const cs = compromissosDoDia($('#md-f-data').value);
    $('#md-sugere').innerHTML = cs.map(c => { const d = dataDe(c.data); return `<div class="md-sugere"><div class="md-dt peq"><b>${d.getDate()}</b><small>${MESES[d.getMonth()].slice(0, 3)}</small></div><p>Na agenda deste dia:<br><b>${esc(c.titulo)}</b>${c.inicio ? ' · ' + esc(c.inicio) : ''}</p><button type="button" class="pilula peq" data-usar="${esc(c.id)}">Usar</button></div>`; }).join('');
  };
  pilulas(); sugerir();
  $('#md-f-data').addEventListener('change', sugerir);
  $('#md-f-tipos').addEventListener('click', e => {
    const b = e.target.closest('[data-t]'); if (!b) return;
    if (b.dataset.t === '+ outro') { outro.hidden = false; tipo = outro.value.trim(); outro.focus(); }
    else { tipo = tipo === b.dataset.t ? '' : b.dataset.t; outro.hidden = true; outro.value = ''; }
    pilulas();
  });
  outro.addEventListener('input', () => { tipo = outro.value.trim(); });
  $('#md-sugere').addEventListener('click', e => {
    const b = e.target.closest('[data-usar]'); if (!b) return;
    const c = agenda.find(x => x.id === b.dataset.usar); if (!c) return;
    $('#md-f-tema').value = c.titulo;
    tipo = c.tipo === 'Santa Ceia' || c.tipo === 'Culto' || c.tipo === 'Evento' || c.tipo === 'Conferência' ? c.tipo : (c.tipo ? c.tipo : '');
    outro.hidden = true; pilulas(); al.compromisso = c.id;
  });
  $('#md-f-excluir')?.addEventListener('click', () => confirmarFolha(`Excluir o álbum “${esc(al.tema)}”?`,
    `${plural(+al.qtd || 0, 'A foto dele vai', `As ${+al.qtd || 0} fotos dele vão`)} para a lixeira do Google Drive (dá para recuperar por 30 dias).`, 'Excluir álbum', async () => {
      await chamar('midiaAlbumExcluir', {id: al.id});
      md.albuns = md.albuns.filter(a => a.id !== al.id); delete md.fotos[al.id]; md.aberto = '';
      desenharMidias(); desenharAlbumNoForm(); aviso('Álbum excluído (está na lixeira do Drive).');
    }));
  $('#md-form').addEventListener('submit', async e => {
    e.preventDefault();
    const dados = {id: al.id || '', data: $('#md-f-data').value, tema: $('#md-f-tema').value.trim().replace(/\s+/g, ' '), tipo: (tipo || '').trim(), descricao: $('#md-f-desc').value.trim()};
    if (al.compromisso) dados.compromisso = al.compromisso;
    if (!dados.data || !dados.tema) { aviso('Preencha a data e o tema.', true); return; }
    const btn = $('#md-f-ok'); carregando(btn, true);
    try {
      const salvo = (await chamar('midiaAlbumSalvar', {album: dados})).album;
      const i = md.albuns.findIndex(a => a.id === salvo.id); i >= 0 ? md.albuns[i] = {...md.albuns[i], ...salvo} : md.albuns.push(salvo);
      if (novo) md.fotos[salvo.id] = [];
      fecharFolha(); desenharAlbumNoForm();
      if (novo) { await abrirAlbum(salvo.id); aviso('Álbum criado! Agora clique em “Subir fotos”.'); } else { desenharMidias(); aviso('Álbum atualizado.'); }
    } catch (err) { carregando(btn, false); aviso('Não consegui salvar: ' + err.message, true); }
  });
  if (novo) setTimeout(() => $('#md-f-tema')?.focus(), 50);
}
function confirmarFolha(tit, txt, botao, fn) {
  abrirFolha(cabFolha(tit, txt) + `<div class="esc-folha-rodape"><button type="button" class="pilula claro peq" data-fechar>Cancelar</button><button type="button" class="pilula peq esc-perigo" id="cf-sim">${esc(botao)}</button></div>`);
  $('#cf-sim').addEventListener('click', async () => {
    const b = $('#cf-sim'); carregando(b, true);
    try { await fn(); fecharFolha(); } catch (err) { carregando(b, false); aviso('Não deu certo: ' + err.message, true); }
  });
}

/* envio das fotos: uma a uma, na qualidade original */
const lerBase64 = arq => new Promise((ok, erro) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = () => erro(r.error || new Error('não consegui ler o arquivo')); r.readAsDataURL(arq); });
function subirArquivos(lista, pasta) {
  const novos = [...lista].map(f => ({f, pasta, estado: 'espera', erro: '', url: /^image\//.test(f.type) ? URL.createObjectURL(f) : ''}));
  if (!novos.length) return;
  for (const n of novos) if (n.f.size > MD_MAX) { n.estado = 'erro'; n.erro = `maior que 500 MB (${tamanhoTxt(n.f.size)}): coloque direto na pasta do Drive`; }
  md.fila.push(...novos); desenharEnvio(); trabalharFila();
}
async function trabalharFila() {
  while (md.enviando < 2) {
    const item = md.fila.find(x => x.estado === 'espera'); if (!item) break;
    item.estado = 'enviando'; md.enviando++; desenharEnvio();
    (async () => {
      for (let tentativa = 1; ; tentativa++) {
        try {
          const r = item.f.size > MD_DIRETO ? await enviarEmPedacos(item)
            : await chamar('midiaEnviar', {pasta: item.pasta, nome: item.f.name || 'foto.jpg', tipo: item.f.type || 'application/octet-stream', dados: await lerBase64(item.f)});
          item.estado = 'ok';
          if (item.pasta === md.pastas.arquivos) md.arquivos.push(r.arquivo);
          else {
            (md.fotos[item.pasta] ||= []).push(r.arquivo);
            const al = albumDe(item.pasta);
            if (al) { al.qtd = (+al.qtd || 0) + 1; al.tamanho = (+al.tamanho || 0) + (+r.arquivo.tamanho || 0); if (ehImagem(r.arquivo) && (al.amostra ||= []).length < 3) al.amostra.push(r.arquivo.id); }
            md.usado += +r.arquivo.tamanho || 0;
          }
          break;
        } catch (err) {
          if (tentativa < 3 && !/500 MB|fora da área/.test(err.message)) { await new Promise(z => setTimeout(z, 1500 * tentativa)); continue; }
          item.estado = 'erro'; item.erro = err.message; break;
        }
      }
      md.enviando--; desenharMidias(); trabalharFila();
    })();
  }
  if (!md.enviando && md.fila.length && md.fila.every(x => x.estado === 'ok' || x.estado === 'erro')) {
    const ok = md.fila.filter(x => x.estado === 'ok').length, erros = md.fila.length - ok;
    if (!md.avisouFim) { md.avisouFim = true; aviso(erros ? `${plural(ok, '1 arquivo enviado', ok + ' arquivos enviados')}; ${plural(erros, '1 não foi', erros + ' não foram')}.` : `Pronto! ${plural(ok, '1 arquivo enviado', ok + ' arquivos enviados')} na qualidade original.`, !!erros); }
  } else md.avisouFim = false;
}
async function enviarEmPedacos(item) {
  const f = item.f, ini = await chamar('midiaEnvioIniciar', {pasta: item.pasta, nome: f.name || 'video.mov', tipo: f.type || 'application/octet-stream', tamanho: f.size});
  const P = ini.pedaco || 4194304; let pos = 0;
  for (;;) {
    let r;
    for (let t = 1; ; t++) {
      try { r = await chamar('midiaEnvioParte', {envio: ini.envio, inicio: pos, dados: await lerBase64(f.slice(pos, pos + P))}); break; }
      catch (err) {
        if (t >= 4 || /expirou/.test(err.message)) throw err;
        await new Promise(z => setTimeout(z, 1500 * t));
        try { const q = await chamar('midiaEnvioParte', {envio: ini.envio, consultar: true}); if (q.pronto) { r = q; break; } pos = q.recebido; } catch {}
      }
    }
    if (r.pronto) return r;
    pos = r.recebido; item.enviado = pos; desenharEnvio();
  }
}
function desenharEnvio() {
  const caixas = [$('#md-envio')]; if (!caixas[0]) return;
  const f = md.fila, total = f.length;
  if (!total) { caixas[0].hidden = true; return; }
  const feitos = f.filter(x => x.estado === 'ok').length, erros = f.filter(x => x.estado === 'erro'), rodando = f.some(x => x.estado === 'espera' || x.estado === 'enviando');
  const bytes = f.reduce((s, x) => s + x.f.size, 0), prontos = f.reduce((s, x) => s + (x.estado === 'ok' || x.estado === 'erro' ? x.f.size : x.estado === 'enviando' ? x.enviado || 0 : 0), 0);
  caixas[0].hidden = false;
  caixas[0].innerHTML = `<div class="tx"><b>${rodando ? `Enviando ${Math.min(total, feitos + erros.length + 1)} de ${total}` : `${plural(feitos, '1 arquivo enviado', feitos + ' arquivos enviados')}`}</b><span>${rodando ? `${tamanhoTxt(prontos)} de ${tamanhoTxt(bytes)} · qualidade original` : erros.length ? plural(erros.length, '1 com problema', erros.length + ' com problema') : 'tudo certo ✓'}</span>
      ${rodando ? '' : '<button type="button" class="md-envio-x" data-md-envio-fechar aria-label="Fechar">&times;</button>'}</div>
    <div class="bar"><i style="width:${bytes ? Math.round(prontos / bytes * 100) : 0}%"></i></div>
    <div class="md-fila">${f.slice(-14).map(x => `<span class="md-fila-it ${x.estado}" title="${esc(x.f.name + (x.erro ? ': ' + x.erro : ''))}">${x.url ? `<img src="${x.url}" alt="">` : `<em>${extensao(x.f.name)}</em>`}</span>`).join('')}</div>
    ${erros.length ? `<div class="md-erros">${erros.slice(0, 4).map(x => `<div>⚠️ <b>${esc(x.f.name)}</b>: ${esc(x.erro)}</div>`).join('')}${erros.some(x => !/500 MB/.test(x.erro)) && !rodando ? '<button type="button" class="pilula claro peq" data-md-reenviar>Tentar de novo</button>' : ''}</div>` : ''}
    ${rodando ? '<div class="dica-md">💡 Pode continuar usando o site; só não feche esta página até terminar.</div>' : ''}`;
}
window.addEventListener('beforeunload', e => { if (md.fila.some(x => x.estado === 'espera' || x.estado === 'enviando')) { e.preventDefault(); e.returnValue = ''; } });

/* visualizador em tela cheia */
let mdVer = {lista: [], i: 0, origem: ''};
function abrirVisualizador(id, origem) {
  const lista = origem === 'arquivos' ? [...md.arquivos].sort((a, b) => (b.criado || '').localeCompare(a.criado || '')) : (md.fotos[md.aberto] || []);
  const i = lista.findIndex(a => a.id === id); if (i < 0) return;
  mdVer = {lista, i, origem}; $('#md-ver').classList.add('ver'); document.body.classList.add('md-vendo'); desenharVisualizador();
}
function fecharVisualizador() { $('#md-ver').classList.remove('ver'); document.body.classList.remove('md-vendo'); $('#md-ver-img').innerHTML = ''; }
function desenharVisualizador() {
  const a = mdVer.lista[mdVer.i]; if (!a) { fecharVisualizador(); return; }
  const al = mdVer.origem === 'album' ? albumDe(md.aberto) : null;
  $('#md-ver-tit').innerHTML = `<b>${esc(al ? al.tema : a.nome)}</b><small>${mdVer.lista.length > 1 ? `${mdVer.i + 1} de ${mdVer.lista.length} · ` : ''}${tamanhoTxt(a.tamanho)}${al ? '' : ''}</small>`;
  $('#md-ver-img').innerHTML = ehVideo(a) ? `<iframe src="${mdVideo(a.id)}" allow="autoplay; fullscreen" allowfullscreen title="${esc(a.nome)}"></iframe>`
    : ehImagem(a) || /pdf/.test(a.tipo) ? `<img src="${mdGrande(a.id)}" alt="${esc(a.nome)}" referrerpolicy="no-referrer">` : `<span class="md-tipo grande">${extensao(a.nome)}</span>`;
  $('#md-ver-ant').hidden = mdVer.i === 0; $('#md-ver-prox').hidden = mdVer.i >= mdVer.lista.length - 1;
  $('#md-ver-acoes').innerHTML = `
    <button type="button" class="w" data-ver-acao="whats">${ICONE_WHATS}WhatsApp</button>
    <button type="button" data-ver-acao="baixar">${ICONE_MD.down}Baixar</button>
    ${al ? `<button type="button" data-ver-acao="capa" class="${al.capa === a.id ? 'on' : ''}">${ICONE_MD.estrela}${al.capa === a.id ? 'É a capa' : 'Capa'}</button>` : `<button type="button" data-ver-acao="renomear">${ICONE_MD.lapis}Renomear</button>`}
    <button type="button" data-ver-acao="apagar">${ICONE_MD.lixo}Apagar</button>`;
}
function passarVisualizador(d) { const n = mdVer.i + d; if (n < 0 || n >= mdVer.lista.length) return; mdVer.i = n; desenharVisualizador(); }

/* WhatsApp: prepara o arquivo e abre o Compartilhar do celular */
const arquivoDeBase64 = (b64, nome, tipo) => { const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new File([u], nome, {type: tipo}); };
function enviarWhats(ids) {
  const itens = ids.map(id => [...md.arquivos, ...Object.values(md.fotos).flat()].find(a => a.id === id)).filter(Boolean);
  if (!itens.length) return;
  const toque = matchMedia('(pointer: coarse)').matches && !!navigator.share;
  const grande = itens.reduce((s, a) => s + (+a.tamanho || 0), 0) > 60 * 1024 * 1024;
  abrirFolha(cabFolha('Enviar no WhatsApp', itens.length > 1 ? `${itens.length} arquivos selecionados.` : esc(itens[0].nome)) + `
    <div class="esc-pub md-whats-ops">
      ${toque && !grande ? `<button type="button" class="pub-op" id="mw-agora" disabled><span class="pub-ic verde">${ICONE_WHATS}</span><b>Enviar agora como foto</b><small id="mw-prep">Preparando...</small></button>` : ''}
      <button type="button" class="pub-op" id="mw-doc"><span class="pub-ic">${ICONE_MD.down}</span><b>${toque ? 'Salvar para enviar como documento' : 'Baixar para anexar no WhatsApp'}</b><small>Chega na qualidade original (ideal para logos e artes)</small></button>
    </div>
    <div class="dica-md">${toque ? 'Como documento: no WhatsApp toque no clipe 📎 → <b>Documento</b> → escolha o arquivo salvo.' : 'No WhatsApp Web ou no aplicativo: clique no clipe 📎 → <b>Documento</b> (qualidade original) ou <b>Fotos e vídeos</b>, e escolha o arquivo baixado.'}</div>`);
  let arquivos = null;
  if (toque && !grande) {
    let feitos = 0;
    Promise.all(itens.map(async a => { const r = await chamar('midiaBaixar', {id: a.id}); $('#mw-prep') && ($('#mw-prep').textContent = `Preparando ${++feitos} de ${itens.length}...`); return arquivoDeBase64(r.dados, r.nome, r.tipo); }))
      .then(fs => { arquivos = fs; const b = $('#mw-agora'); if (!b) return;
        if (navigator.canShare && !navigator.canShare({files: fs})) { $('#mw-prep').textContent = 'Este celular não deixa compartilhar daqui: use a opção de baixo.'; return; }
        b.disabled = false; $('#mw-prep').textContent = 'Abre o Compartilhar: escolha o WhatsApp e o grupo. O WhatsApp diminui um pouco a qualidade'; })
      .catch(err => { $('#mw-prep') && ($('#mw-prep').textContent = 'Não consegui preparar: ' + err.message); });
    $('#mw-agora').addEventListener('click', async () => {
      if (!arquivos) return;
      try { await navigator.share({files: arquivos}); fecharFolha(); }
      catch (err) { if (err.name !== 'AbortError') aviso('Não consegui compartilhar: ' + err.message, true); }
    });
  }
  $('#mw-doc').addEventListener('click', () => { fecharFolha(); setTimeout(() => baixarVarios(itens.map(a => a.id)), 50); });
}
function baixarPeloDrive(ids) {
  ids.forEach((id, k) => setTimeout(() => { const a = document.createElement('a'); a.href = mdBaixarUrl(id); a.target = '_blank'; a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove(); }, k * 700));
  if (ids.length > 1) aviso(`Baixando ${ids.length} arquivos. Se o navegador perguntar, permita vários downloads.`);
}
/* Baixar na qualidade original: o site busca o arquivo inteiro e, no celular, abre o "Compartilhar"
   (Salvar imagem / Salvar vídeo / Salvar em Arquivos). No computador, baixa direto. Muito grande: pelo Drive. */
function baixarVarios(ids) {
  const todos = [...md.arquivos, ...Object.values(md.fotos).flat()];
  const itens = ids.map(id => todos.find(a => a.id === id)).filter(Boolean); if (!itens.length) return;
  const LIM = 30 * 1048576, total = itens.reduce((s, a) => s + (+a.tamanho || 0), 0);
  if (itens.some(a => (+a.tamanho || 0) > LIM) || total > 90 * 1048576) { baixarPeloDrive(itens.map(a => a.id)); return; }
  const toque = matchMedia('(pointer: coarse)').matches && !!navigator.share;
  abrirFolha(cabFolha(itens.length > 1 ? `Baixar ${itens.length} arquivos` : 'Baixar', `${itens.length > 1 ? tamanhoTxt(total) : esc(itens[0].nome) + ' · ' + tamanhoTxt(total)} · qualidade original`) + `
    <div class="esc-pub md-whats-ops"><button type="button" class="pub-op" id="bx-ok" disabled><span class="pub-ic">${ICONE_MD.down}</span><b>${toque ? 'Salvar no celular' : 'Baixar'}</b><small id="bx-prep">Preparando...</small></button></div>
    ${toque ? '<div class="dica-md">Depois de tocar, escolha <b>Salvar imagem</b> (ou <b>Salvar vídeo</b>) para ir para a galeria, ou <b>Salvar em Arquivos</b>. Fica na qualidade original.</div>' : ''}`);
  let feitos = 0, arquivos = null;
  const salvarComum = fs => { fs.forEach((f, k) => setTimeout(() => { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 8000); }, k * 400)); };
  Promise.all(itens.map(async a => { const r = await chamar('midiaBaixar', {id: a.id}); $('#bx-prep') && ($('#bx-prep').textContent = `Preparando ${++feitos} de ${itens.length}...`); return arquivoDeBase64(r.dados, r.nome, r.tipo); }))
    .then(fs => {
      arquivos = fs; const b = $('#bx-ok'); if (!b) return;
      if (!toque) { salvarComum(fs); fecharFolha(); aviso(fs.length > 1 ? `${fs.length} arquivos baixados na qualidade original.` : 'Baixado na qualidade original.'); return; }
      b.disabled = false; $('#bx-prep').textContent = 'Pronto! Toque aqui para salvar.';
    })
    .catch(err => { $('#bx-prep') && ($('#bx-prep').innerHTML = 'Não consegui preparar: ' + esc(err.message) + ' <a href="#" id="bx-drive">Baixar pelo Drive</a>'); $('#bx-drive')?.addEventListener('click', e => { e.preventDefault(); baixarPeloDrive(itens.map(a => a.id)); fecharFolha(); }); });
  $('#bx-ok').addEventListener('click', async () => {
    if (!arquivos) return;
    if (navigator.canShare && !navigator.canShare({files: arquivos})) { salvarComum(arquivos); fecharFolha(); return; }
    try { await navigator.share({files: arquivos}); fecharFolha(); }
    catch (err) { if (err.name !== 'AbortError') { salvarComum(arquivos); fecharFolha(); } }
  });
}

/* ações nas fotos */
async function apagarArquivos(ids, depois) {
  const n = ids.length;
  confirmarFolha(n > 1 ? `Apagar ${n} arquivos?` : 'Apagar este arquivo?', 'Eles vão para a lixeira do Google Drive (dá para recuperar por 30 dias).', 'Apagar', async () => {
    await chamar('midiaExcluir', {ids});
    const fora = new Set(ids);
    md.arquivos = md.arquivos.filter(a => !fora.has(a.id));
    for (const k of Object.keys(md.fotos)) {
      const antes = md.fotos[k].length; const tirados = md.fotos[k].filter(a => fora.has(a.id));
      md.fotos[k] = md.fotos[k].filter(a => !fora.has(a.id));
      const al = albumDe(k); if (al && antes !== md.fotos[k].length) {
        al.qtd = md.fotos[k].length; al.tamanho = md.fotos[k].reduce((s, a) => s + (+a.tamanho || 0), 0);
        al.amostra = (al.amostra || []).filter(x => !fora.has(x)); if (fora.has(al.capa)) al.capa = '';
        md.usado -= tirados.reduce((s, a) => s + (+a.tamanho || 0), 0);
      }
    }
    md.sel.clear(); desenharMidias(); if (depois) depois();
    aviso(n > 1 ? `${n} arquivos apagados (estão na lixeira do Drive).` : 'Apagado (está na lixeira do Drive).');
  });
}
function moverArquivos(ids) {
  const origem = md.aberto;
  const destinos = albunsOrdenados().filter(a => a.id !== origem);
  abrirFolha(cabFolha('Mover para…', plural(ids.length, '1 arquivo selecionado', ids.length + ' arquivos selecionados')) + `
    <div class="md-mover">${md.pastas.arquivos !== origem ? `<button type="button" data-destino="${esc(md.pastas.arquivos)}">${ICONE_MD.estrela}<span><b>Arquivos da igreja</b><small>logos e artes</small></span></button>` : ''}
      ${destinos.map(a => `<button type="button" data-destino="${esc(a.id)}">${ICONE_MD.pasta}<span><b>${esc(a.tema)}</b><small>${dataDe(a.data) ? dataDe(a.data).toLocaleDateString('pt-BR') : ''} · ${plural(+a.qtd || 0, '1 foto', (+a.qtd || 0) + ' fotos')}</small></span></button>`).join('')}</div>`);
  folha.querySelector('.md-mover').addEventListener('click', async e => {
    const b = e.target.closest('[data-destino]'); if (!b) return;
    const destino = b.dataset.destino; b.disabled = true;
    try {
      await chamar('midiaMover', {ids, pasta: destino});
      const movidos = (md.fotos[origem] || []).filter(a => ids.includes(a.id));
      md.fotos[origem] = (md.fotos[origem] || []).filter(a => !ids.includes(a.id));
      const ao = albumDe(origem); if (ao) { ao.qtd = md.fotos[origem].length; ao.tamanho = md.fotos[origem].reduce((s, a) => s + (+a.tamanho || 0), 0); ao.amostra = (ao.amostra || []).filter(x => !ids.includes(x)); if (ids.includes(ao.capa)) ao.capa = ''; }
      if (destino === md.pastas.arquivos) md.arquivos.push(...movidos);
      else { if (md.fotos[destino]) md.fotos[destino].push(...movidos); const ad = albumDe(destino); if (ad) { ad.qtd = (+ad.qtd || 0) + movidos.length; ad.tamanho = (+ad.tamanho || 0) + movidos.reduce((s, a) => s + (+a.tamanho || 0), 0); ad.amostra = [...(ad.amostra || []), ...movidos.filter(ehImagem).map(a => a.id)].slice(0, 3); } }
      md.sel.clear(); fecharFolha(); desenharMidias(); aviso(`${plural(ids.length, '1 arquivo movido', ids.length + ' arquivos movidos')}.`);
    } catch (err) { b.disabled = false; aviso('Não consegui mover: ' + err.message, true); }
  });
}
async function usarComoCapa(id) {
  const al = albumDe(md.aberto); if (!al) return;
  try {
    const salvo = (await chamar('midiaAlbumSalvar', {album: {id: al.id, capa: id}})).album;
    Object.assign(al, {capa: salvo.capa});
    md.sel.clear(); desenharMidias(); if ($('#md-ver').classList.contains('ver')) desenharVisualizador();
    aviso('Capa do álbum trocada.');
  } catch (err) { aviso('Não consegui trocar a capa: ' + err.message, true); }
}
function renomearArquivo(a) {
  abrirFolha(cabFolha('Renomear arquivo') + `<form id="md-ren" class="md-form"><label class="fc-rot" for="md-ren-nome">Nome</label><input type="text" id="md-ren-nome" maxlength="100" required value="${esc(a.nome.replace(/\.[^.]+$/, ''))}">
    <div class="esc-folha-rodape"><button type="button" class="pilula claro peq" data-fechar>Cancelar</button><button type="submit" class="pilula peq" id="md-ren-ok">Salvar</button></div></form>`);
  $('#md-ren').addEventListener('submit', async e => {
    e.preventDefault(); const b = $('#md-ren-ok'); carregando(b, true);
    const ext = (a.nome.match(/\.[^.]+$/) || [''])[0];
    try { const r = (await chamar('midiaRenomear', {id: a.id, nome: $('#md-ren-nome').value.trim() + ext})).arquivo; a.nome = r.nome; fecharFolha(); desenharMidias(); desenharVisualizador(); aviso('Nome trocado.'); }
    catch (err) { carregando(b, false); aviso('Não consegui renomear: ' + err.message, true); }
  });
}

/* eventos */
const mdEntrada = $('#md-entrada');
let mdDestino = '';
function escolherArquivos(pasta, livre) {
  mdDestino = pasta; mdEntrada.accept = livre ? '' : 'image/*,video/*'; mdEntrada.value = ''; mdEntrada.click();
}
mdEntrada.addEventListener('change', () => { if (mdEntrada.files.length && mdDestino) subirArquivos(mdEntrada.files, mdDestino); mdEntrada.value = ''; });
$('#md-novo').addEventListener('click', () => abrirFormAlbum());
$('#md-add-arq').addEventListener('click', () => escolherArquivos(md.pastas.arquivos, true));
$('#md-busca').addEventListener('input', e => { md.busca = e.target.value; desenharAlbuns(); });
$('#md-ano').addEventListener('change', e => { md.ano = e.target.value; desenharAlbuns(); });
$('#vista-midias').addEventListener('click', e => {
  const t = e.target;
  if (t.closest('[data-md-recarregar]')) { carregarMidias(true); return; }
  const tp = t.closest('[data-md-tipo]'); if (tp) { md.tipo = tp.dataset.mdTipo; desenharAlbuns(); return; }
  if (t.closest('[data-md-novo]')) { abrirFormAlbum(); return; }
  const al = t.closest('[data-album]'); if (al) { abrirAlbum(al.dataset.album); return; }
  if (t.closest('[data-md-voltar]')) { md.aberto = ''; md.sel.clear(); desenharMidias(); return; }
  if (t.closest('[data-md-editar]')) { abrirFormAlbum(albumDe(md.aberto)); return; }
  if (t.closest('[data-md-subir]')) { escolherArquivos(md.aberto); return; }
  if (t.closest('[data-md-baixar-tudo]')) {
    const al = albumDe(md.aberto), fotos = md.fotos[md.aberto] || [];
    if (!fotos.length) { aviso('O álbum ainda está vazio.'); return; }
    abrirFolha(cabFolha('Baixar o álbum inteiro', `${plural(fotos.length, '1 foto', fotos.length + ' fotos')} · ${tamanhoTxt(al.tamanho)} · qualidade original`) + `
      <div class="esc-pub"><a class="pub-op" href="${esc(md.links[al.id] || mdPasta(al.id))}" target="_blank" rel="noopener" data-fechar-depois><span class="pub-ic">${ICONE_MD.pasta}</span><b>Baixar pelo Google Drive (recomendado)</b><small>Abre a pasta do álbum: clique em “Fazer download” e o Drive junta tudo num arquivo .zip</small></a>
      ${fotos.length <= 40 ? `<button type="button" class="pub-op" id="bt-uma"><span class="pub-ic">${ICONE_MD.down}</span><b>Baixar uma por uma</b><small>Bom para poucas fotos. O navegador pode pedir para permitir vários downloads</small></button>` : ''}</div>`);
    $('#bt-uma')?.addEventListener('click', () => { fecharFolha(); setTimeout(() => baixarVarios(fotos.map(a => a.id)), 50); });
    folha.querySelector('[data-fechar-depois]').addEventListener('click', () => setTimeout(fecharFolha, 100));
    return;
  }
  const comp = t.closest('[data-md-comp]'); if (comp) { const c = agenda.find(x => x.id === comp.dataset.mdComp); if (c) { const d = dataDe(c.data); agAno = d.getFullYear(); agMes = d.getMonth(); agDia = ''; irPara('agenda'); abrirCompromisso(c); } return; }
  const sel = t.closest('[data-md-sel]'); if (sel) { const id = sel.dataset.mdSel; md.sel.has(id) ? md.sel.delete(id) : md.sel.add(id); desenharAlbum(); return; }
  if (t.closest('[data-md-sel-limpar]')) { md.sel.clear(); desenharAlbum(); return; }
  const ac = t.closest('[data-md-acao]');
  if (ac) {
    const ids = [...md.sel], a = ac.dataset.mdAcao;
    if (a === 'whats') enviarWhats(ids); else if (a === 'baixar') baixarVarios(ids); else if (a === 'mover') moverArquivos(ids);
    else if (a === 'capa') usarComoCapa(ids[0]); else if (a === 'apagar') apagarArquivos(ids);
    return;
  }
  if (t.closest('[data-md-envio-fechar]')) { md.fila.forEach(x => x.url && URL.revokeObjectURL(x.url)); md.fila = []; desenharEnvio(); return; }
  if (t.closest('[data-md-reenviar]')) { md.fila.forEach(x => { if (x.estado === 'erro' && !/500 MB/.test(x.erro)) { x.estado = 'espera'; x.erro = ''; } }); md.avisouFim = false; trabalharFila(); desenharEnvio(); return; }
  const w = t.closest('[data-whats]'); if (w) { enviarWhats([w.dataset.whats]); return; }
  const bx = t.closest('[data-md-baixar-um]'); if (bx) { baixarVarios([bx.dataset.mdBaixarUm]); return; }
  if (t.closest('[data-parar]')) return;
  const v = t.closest('[data-ver]');
  if (v) { if (v.dataset.lista === 'album' && md.sel.size) { const id = v.dataset.ver; md.sel.has(id) ? md.sel.delete(id) : md.sel.add(id); desenharAlbum(); } else abrirVisualizador(v.dataset.ver, v.dataset.lista); }
});
// arrastar fotos para o álbum aberto (computador)
const mdAlbumEl = $('#md-album');
['dragenter', 'dragover'].forEach(ev => mdAlbumEl.addEventListener(ev, e => { if (md.aberto && e.dataTransfer?.types?.includes('Files')) { e.preventDefault(); mdAlbumEl.classList.add('soltando'); } }));
['dragleave', 'drop'].forEach(ev => mdAlbumEl.addEventListener(ev, e => { if (ev === 'dragleave' && mdAlbumEl.contains(e.relatedTarget)) return; mdAlbumEl.classList.remove('soltando'); }));
mdAlbumEl.addEventListener('drop', e => { e.preventDefault(); if (!pode('midias.editar')) return semPermissao(); if (md.aberto && e.dataTransfer.files.length) subirArquivos(e.dataTransfer.files, md.aberto); });
$('#md-arquivos-cartao').addEventListener('dragover', e => { if (e.dataTransfer?.types?.includes('Files')) e.preventDefault(); });
$('#md-arquivos-cartao').addEventListener('drop', e => { e.preventDefault(); if (!pode('midias.editar')) return semPermissao(); if (e.dataTransfer.files.length) subirArquivos(e.dataTransfer.files, md.pastas.arquivos); });
// visualizador
$('#md-ver').addEventListener('click', e => {
  const t = e.target;
  if (t.closest('[data-ver-fechar]') || t.id === 'md-ver-img') { fecharVisualizador(); return; }
  if (t.closest('#md-ver-ant')) { passarVisualizador(-1); return; }
  if (t.closest('#md-ver-prox')) { passarVisualizador(1); return; }
  const ac = t.closest('[data-ver-acao]'); if (!ac) return;
  const a = mdVer.lista[mdVer.i];
  if (ac.dataset.verAcao === 'whats') enviarWhats([a.id]);
  else if (ac.dataset.verAcao === 'baixar') baixarVarios([a.id]);
  else if (ac.dataset.verAcao === 'capa') usarComoCapa(a.id);
  else if (ac.dataset.verAcao === 'renomear') renomearArquivo(a);
  else if (ac.dataset.verAcao === 'apagar') apagarArquivos([a.id], () => { mdVer.lista = mdVer.origem === 'arquivos' ? [...md.arquivos].sort((x, y) => (y.criado || '').localeCompare(x.criado || '')) : (md.fotos[md.aberto] || []); mdVer.i = Math.min(mdVer.i, mdVer.lista.length - 1); desenharVisualizador(); });
});
document.addEventListener('keydown', e => {
  if (!$('#md-ver').classList.contains('ver') || $('#esc-veu').classList.contains('ver')) return;
  if (e.key === 'Escape') fecharVisualizador(); else if (e.key === 'ArrowLeft') passarVisualizador(-1); else if (e.key === 'ArrowRight') passarVisualizador(1);
});
let mdToque = null;
$('#md-ver-img').addEventListener('touchstart', e => { mdToque = e.touches[0].clientX; }, {passive: true});
$('#md-ver-img').addEventListener('touchend', e => { if (mdToque == null) return; const dx = e.changedTouches[0].clientX - mdToque; mdToque = null; if (Math.abs(dx) > 50) passarVisualizador(dx < 0 ? 1 : -1); });

/* álbum do dia no formulário do compromisso */
function desenharAlbumNoForm() {
  const el = $('#ag-album'); if (!el) return;
  const data = $('#ag-data')?.value;
  const als = md.estado === 'ok' && data ? md.albuns.filter(a => a.data === data) : [];
  el.hidden = !als.length;
  el.innerHTML = als.map(a => `<button type="button" data-ag-album="${esc(a.id)}">${ICONE_MD.img}Álbum de fotos: <b>${esc(a.tema)}</b> · ${plural(+a.qtd || 0, '1 foto', (+a.qtd || 0) + ' fotos')}</button>`).join('');
}
$('#ag-album').addEventListener('click', e => {
  const b = e.target.closest('[data-ag-album]'); if (!b) return;
  $('#ag-cancelar').click(); irPara('midias'); abrirAlbum(b.dataset.agAlbum);
});
$('#ag-data').addEventListener('change', desenharAlbumNoForm);

/* ---------- início ---------- */
if (sessao()) abrirApp();

/* ================= EQUIPE: acessos, permissões, histórico e pedidos de senha (só o administrador) ================= */
const PERFIS_EQ = {
  admin: {nome: 'Administrador', perm: TODAS_PERM},
  pastor: {nome: 'Pastor (ver tudo)', perm: ['membros.ver', 'agenda.ver', 'escala.ver', 'midias.ver', 'sensiveis.ver']},
  secretaria: {nome: 'Secretaria', perm: ['membros.ver', 'membros.editar', 'membros.excluir', 'agenda.ver', 'agenda.editar', 'escala.ver', 'midias.ver', 'exportar.ver', 'sensiveis.ver']},
  escala: {nome: 'Líder de escala', perm: ['membros.ver', 'agenda.ver', 'escala.ver', 'escala.editar', 'midias.ver']},
  escmidia: {nome: 'Líder da Mídia', perm: ['agenda.ver', 'escmidia.ver', 'escmidia.editar', 'escinter.ver', 'midias.ver']},
  escinter: {nome: 'Líder da Intercessão', perm: ['agenda.ver', 'escinter.ver', 'escinter.editar', 'escmidia.ver', 'midias.ver']},
  midia: {nome: 'Mídia', perm: ['agenda.ver', 'escala.ver', 'midias.ver', 'midias.editar', 'midias.excluir']},
  consulta: {nome: 'Só consulta', perm: ['membros.ver', 'agenda.ver', 'escala.ver', 'midias.ver']},
  personalizado: {nome: 'Personalizado', perm: null}
};
const LINHAS_EQ = [['membros', 'Membros e fichas', 'nome, nascimento, situação'], ['agenda', 'Agenda', 'compromissos do semestre'],
  ['escala', 'Escala geral', 'todas as funções: montar, gerar, publicar'], ['escmidia', 'Escala da Mídia', 'foto/vídeo e projeção'], ['escinter', 'Escala da Intercessão', 'intercessores do mês'], ['midias', 'Mídias', 'álbuns, fotos, artes'], ['exportar', 'Exportar planilha', 'baixar todas as fichas']];
const NIVEIS_EQ = [['ver', 'Ver'], ['editar', 'Criar / editar'], ['excluir', 'Excluir']];
const NOME_AREA_EQ = {membros: 'Membros', agenda: 'Agenda', escala: 'Escala', escmidia: 'Escala da Mídia', escinter: 'Escala da Intercessão', midias: 'Mídias', exportar: 'Exportar', equipe: 'Equipe', acesso: 'Entrada', seguranca: 'Segurança'};
const CAMPOS_EQ = {nome: 'Nome', nascimento: 'Nascimento', telefone: 'Telefone', estadoCivil: 'Estado civil', igrejaAnterior: 'Igreja anterior', batizado: 'Batizado',
  serviuMinisterio: 'Já serviu', ministerioAnterior: 'Ministério anterior', cargo: 'Cargo', cargoQual: 'Qual cargo', interesseServir: 'Quer servir', interesseQual: 'Onde quer servir',
  situacao: 'Membro da CNC', observacoes: 'Observações', obsTravada: 'Observação travada', foto: 'Foto', servindoCNC: 'Já serve na CNC', servindoQual: 'Onde serve', restricoes: 'Restrições',
  titulo: 'Título', data: 'Data', inicio: 'Início', fim: 'Término', local: 'Local', tipo: 'Tipo', ministerio: 'Ministério', descricao: 'Descrição', escala: 'Escala',
  cancelado: 'Não haverá culto', naEscala: 'Na escala', pessoas: 'Pessoas do acesso', 'sensiveis.ver': 'Dados sensíveis', 'exportar.ver': 'Exportar planilha'};
const rotuloCampoEq = k => CAMPOS_EQ[k] || (/^(\w+)\.(\w+)$/.test(k) ? `${NOME_AREA_EQ[k.split('.')[0]] || k.split('.')[0]} · ${({ver: 'ver', editar: 'criar/editar', excluir: 'excluir'})[k.split('.')[1]]}` : k);
const eq = {estado: 'nada', acessos: [], pedidos: [], historico: null, aba: 'pessoas', editando: null, verSenha: new Set(), grupo: []};
const SITE_URL = location.origin + location.pathname.replace(/index\.html$/, '');
const primeiroNome = n => { const p = String(n || '').trim().split(/\s+/); while (p.length > 1 && /^(pr|pra|pastor|pastora|dc|dca|di[aá]cono|di[aá]conisa|ev|bispo|bispa|ap|ap[oó]stolo|miss|mission[aá]ria?|irm[aã]o?)\.?$/i.test(p[0])) p.shift(); return p[0] || ''; };
const capital = t => t ? t[0].toUpperCase() + t.slice(1).toLowerCase() : '';
const pessoasDe = a => { try { return JSON.parse(a.pessoas || '[]'); } catch { return []; } };
// p (opcional): uma das pessoas de um acesso compartilhado
function linkWhatsAcesso(a, p) {
  // acesso compartilhado: abre o WhatsApp sem número; quem envia escolhe os contatos (pode marcar vários)
  if (p === 'todos') return `https://wa.me/?text=${encodeURIComponent(`Olá! 🙏\nEste é o acesso *${a.nome}* (compartilhado) ao site da CNC Church:\n\n🌐 ${SITE_URL}\n👤 Usuário: *${a.usuario}*\n🔑 Senha: *${a.senha}*\n\nGuarde esta mensagem. Se esquecer a senha, é só falar comigo.`)}`;
  let tel = digitos(p ? p.tel : a.telefone); if (tel.length < 10) return '';
  if (tel.length <= 11) tel = '55' + tel;
  const txt = `Olá, ${primeiroNome(p ? p.nome : a.nome)}! 🙏\n${p ? `Este é o acesso *${a.nome}* (compartilhado) ao site da CNC Church:` : 'Este é o seu acesso ao site da CNC Church:'}\n\n🌐 ${SITE_URL}\n👤 Usuário: *${a.usuario}*\n🔑 Senha: *${a.senha}*\n\nGuarde esta mensagem. Se esquecer a senha, é só falar comigo.`;
  return `https://wa.me/${tel}?text=${encodeURIComponent(txt)}`;
}
const quando = iso => { const d = new Date(iso); if (isNaN(d)) return ''; const h = new Date(); const ontem = new Date(h - 864e5);
  const hora = d.toLocaleTimeString('pt-BR', {hour: '2-digit', minute: '2-digit'});
  return d.toDateString() === h.toDateString() ? 'Hoje, ' + hora : d.toDateString() === ontem.toDateString() ? 'Ontem, ' + hora : d.toLocaleDateString('pt-BR') + ', ' + hora; };

async function carregarEquipe() {
  if (!NUVEM || !ehAdmin() || eq.estado === 'carregando') return;
  eq.estado = 'carregando'; if (!eq.acessos.length) desenharEquipe();
  try { const j = await chamar('equipeListar'); eq.acessos = j.acessos || []; eq.pedidos = j.pedidos || []; eq.estado = 'ok'; }
  catch (err) { eq.estado = 'erro'; eq.erro = err.message; }
  desenharEquipe();
  if (eq.aba === 'historico') carregarHistorico();
}
function resumoPerm(a) {
  if (a.perfil === 'admin') return '<span class="eq-selo">Tudo</span>';
  const p = String(a.permissoes || '').split(',');
  const sel = LINHAS_EQ.filter(([k]) => p.includes(k + '.ver') || p.includes(k + '.editar') || p.includes(k + '.excluir'))
    .map(([k]) => `<span class="eq-selo${p.includes(k + '.editar') || p.includes(k + '.excluir') || k === 'exportar' ? '' : ' so-ver'}">${NOME_AREA_EQ[k]}${p.includes(k + '.editar') || p.includes(k + '.excluir') || k === 'exportar' ? '' : ' (só ver)'}</span>`);
  return sel.join('') || '<span class="eq-selo so-ver">Só o Início</span>';
}
function desenharEquipe() {
  const n = eq.pedidos.length;
  $('#nv-pedidos').hidden = !n; $('#nv-pedidos').textContent = n;
  $('#eq-qtd-pedidos').textContent = n ? '· ' + n : '';
  if (eq.estado === 'erro') { $('#eq-resumo').textContent = 'Não consegui carregar: ' + eq.erro; $('#eq-pessoas').innerHTML = `<div class="vazio">${esc(eq.erro)}</div>`; return; }
  if (eq.estado !== 'ok' && !eq.acessos.length) { $('#eq-pessoas').innerHTML = '<div class="vazio"><span class="girando"></span> Carregando a equipe...</div>'; return; }
  const ativos = eq.acessos.filter(a => a.ativo !== 'Não');
  const ult = [...eq.acessos].filter(a => a.ultimoAcesso && a.usuario !== sessao()?.usuario).sort((a, b) => b.ultimoAcesso.localeCompare(a.ultimoAcesso))[0];
  $('#eq-resumo').innerHTML = `<b>${plural(eq.acessos.length, '1 pessoa', eq.acessos.length + ' pessoas')}</b> com acesso · <b>${plural(ativos.length, '1 ativa', ativos.length + ' ativas')}</b>`
    + (ult ? ` · última entrada: <b>${esc(primeiroNome(ult.nome))}</b>, ${quando(ult.ultimoAcesso).toLowerCase()}` : '');
  // pedidos de senha no topo
  $('#eq-pedidos-topo').innerHTML = eq.pedidos.map(p => cartaoPedido(p, true)).join('');
  $('#eq-pedidos').innerHTML = eq.pedidos.length ? eq.pedidos.map(p => cartaoPedido(p)).join('') : '<div class="vazio">Nenhum pedido de senha agora. 🙌</div>';
  // abas
  $$('[data-eq-aba]').forEach(b => b.classList.toggle('ativo', b.dataset.eqAba === eq.aba));
  $('#eq-pessoas').hidden = eq.aba !== 'pessoas'; $('#eq-historico').hidden = eq.aba !== 'historico'; $('#eq-pedidos').hidden = eq.aba !== 'pedidos';
  const eu = sessao()?.usuario;
  const ordem = [...eq.acessos].sort((a, b) => (b.perfil === 'admin') - (a.perfil === 'admin') || (a.ativo === 'Não') - (b.ativo === 'Não') || semAcento(a.nome).localeCompare(semAcento(b.nome)));
  $('#eq-pessoas').innerHTML = `<div class="eq-linha eq-cab"><span></span><span>Pessoa</span><span>Perfil</span><span>Pode mexer em</span><span>Último acesso</span><span></span></div>`
    + ordem.map(a => {
      const comp = a.compartilhado === 'Sim', gente = pessoasDe(a);
      const w = linkWhatsAcesso(a, comp ? 'todos' : null), ver = eq.verSenha.has(a.id);
      return `<div class="eq-linha${a.ativo === 'Não' ? ' bloqueado' : ''}">
        <span class="eq-av${a.perfil === 'admin' ? ' adm' : ''}${comp ? ' comp' : ''}">${comp ? '👥' : esc(iniciais(a.nome))}</span>
        <span class="eq-pessoa"><b>${esc(a.nome)}${a.usuario === eu ? ' (você)' : ''}</b>${comp ? `<small class="eq-comp-info">👥 Compartilhado: ${esc(gente.map(x => primeiroNome(x.nome)).join(', '))}</small>` : ''}<small>usuário: ${esc(a.usuario)}${ver ? ` · senha: <b class="eq-senha-ver">${esc(a.senha)}</b>` : ''}</small></span>
        <span><span class="eq-selo${a.perfil === 'admin' ? ' adm' : ''}">${a.perfil === 'admin' ? '★ ' : ''}${esc(PERFIS_EQ[a.perfil]?.nome || 'Personalizado')}</span></span>
        <span class="eq-selos">${resumoPerm(a)}</span>
        <span class="eq-ult">${a.ultimoAcesso ? quando(a.ultimoAcesso) : 'Ainda não entrou'}<span class="eq-estado${a.ativo === 'Não' ? ' off' : ''}">${a.ativo === 'Não' ? 'Bloqueado' : 'Ativo'}</span></span>
        <span class="eq-botoes">
          <button type="button" class="eq-mini" data-eq-senha="${esc(a.id)}" title="${ver ? 'Esconder' : 'Ver'} a senha">${ver ? ICONE_EQ.olhoX : ICONE_EQ.olho}</button>
          ${w ? `<a class="eq-mini verde" href="${w}" target="_blank" rel="noopener" title="${comp ? 'Mandar no WhatsApp (você escolhe para quem)' : 'Mandar usuário e senha no WhatsApp'}">${ICONE_WHATS}</a>` : ''}
          <button type="button" class="eq-mini" data-eq-editar="${esc(a.id)}" title="Editar acesso e permissões">${ICONE_EQ.lapis}</button></span>
      </div>`;
    }).join('')
    + `<p class="eq-nota">${ICONE_EQ.olho} ver a senha (só você vê) · ${ICONE_EQ.lapis} editar permissões, trocar a senha ou bloquear. <b>Bloquear</b> tira o acesso na hora, sem apagar o histórico.</p>`;
  if (eq.aba === 'historico') desenharHistorico();
}
function cartaoPedido(p, topo) {
  const a = eq.acessos.find(x => semAcento(x.usuario) === semAcento(p.usuario));
  const ws = !a ? [] : a.compartilhado === 'Sim' ? pessoasDe(a).map(p => [p, linkWhatsAcesso(a, p)]).filter(x => x[1]) : [[null, linkWhatsAcesso(a)]].filter(x => x[1]);
  const w = ws.length;
  return `<div class="cartao eq-pedido${topo ? ' topo' : ''}"><span class="eq-sino">🔔</span>
    <div><b>${esc(a ? a.nome : p.usuario)}</b> esqueceu a senha e pediu ajuda · ${quando(p.quando).toLowerCase()}
      <small>${a ? `usuário: ${esc(a.usuario)} · senha: <b>${esc(a.senha)}</b>` : `Escreveu “${esc(p.usuario)}”, que não é um usuário cadastrado.`}${a && !w ? ' · sem WhatsApp no acesso dela' : ''}</small></div>
    ${ws.map(([p, l]) => `<a class="pilula peq eq-whats" href="${l}" target="_blank" rel="noopener">${ICONE_WHATS}${p ? 'Mandar para ' + esc(primeiroNome(p.nome)) : 'Mandar a senha no WhatsApp'}</a>`).join('')}
    <button type="button" class="pilula claro peq" data-eq-resolver="${esc(p.id)}">Resolvido</button></div>`;
}
const ICONE_EQ = {
  olho: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
  olhoX: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3l18 18M10.6 5.1A10.9 10.9 0 0112 5c6.5 0 10 7 10 7a17 17 0 01-3.2 4.2M6.6 6.6C3.8 8.4 2 12 2 12s3.5 7 10 7a9.7 9.7 0 004.4-1"/></svg>',
  lapis: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg>'
};
$('#vista-equipe').addEventListener('click', async e => {
  const t = e.target;
  const aba = t.closest('[data-eq-aba]'); if (aba) { eq.aba = aba.dataset.eqAba; desenharEquipe(); if (eq.aba === 'historico') carregarHistorico(); return; }
  const sn = t.closest('[data-eq-senha]'); if (sn) { const id = sn.dataset.eqSenha; eq.verSenha.has(id) ? eq.verSenha.delete(id) : eq.verSenha.add(id); desenharEquipe(); return; }
  const ed = t.closest('[data-eq-editar]'); if (ed) { abrirAcesso(eq.acessos.find(a => a.id === ed.dataset.eqEditar)); return; }
  const rs = t.closest('[data-eq-resolver]');
  if (rs) {
    carregando(rs, true);
    try { await chamar('pedidoResolver', {id: rs.dataset.eqResolver}); eq.pedidos = eq.pedidos.filter(p => p.id !== rs.dataset.eqResolver); desenharEquipe(); aviso('Pedido marcado como resolvido.'); }
    catch (err) { carregando(rs, false); aviso('Não consegui: ' + err.message, true); }
    return;
  }
  const rt = t.closest('[data-eq-restaurar]');
  if (rt) {
    carregando(rt, true);
    try {
      const r = (await chamar('historicoRestaurar', {id: rt.dataset.eqRestaurar})).registro;
      registros.push(r); atualizarTudo(); aviso('Ficha de ' + primeiroNome(r.nome) + ' restaurada!'); eq.historico = null; carregarHistorico();
    } catch (err) { carregando(rt, false); aviso('Não consegui restaurar: ' + err.message, true); }
  }
});
$('#eq-novo').addEventListener('click', () => abrirAcesso(null));

/* histórico */
async function carregarHistorico() {
  if (eq.historico) { desenharHistorico(); return; }
  $('#eq-h-lista').innerHTML = '<div class="vazio"><span class="girando"></span> Carregando o histórico...</div>';
  try { eq.historico = (await chamar('historicoListar', {max: 1500})).historico || []; }
  catch (err) { $('#eq-h-lista').innerHTML = `<div class="vazio">Não consegui carregar: ${esc(err.message)}</div>`; return; }
  const nomes = [...new Set(eq.historico.map(h => h.nome).filter(Boolean))].sort();
  const atual = $('#eq-h-pessoa').value;
  $('#eq-h-pessoa').innerHTML = '<option value="">Todas as pessoas</option>' + nomes.map(n => `<option${n === atual ? ' selected' : ''}>${esc(n)}</option>`).join('');
  desenharHistorico();
}
function historicoFiltrado() {
  const p = $('#eq-h-pessoa').value, ar = $('#eq-h-area').value, b = semAcento($('#eq-h-busca').value);
  return (eq.historico || []).filter(h => (!p || h.nome === p) && (!ar || h.area === ar) && (!b || semAcento([h.nome, h.acao, h.alvo, h.detalhe].join(' ')).includes(b)));
}
function detalheHist(h) {
  const d = String(h.detalhe || '');
  if (/^\d+$/.test(d)) return plural(+d, '1 arquivo', d + ' arquivos');
  if (d[0] === '[') {
    try {
      return JSON.parse(d).map(([k, a, b]) => `${esc(rotuloCampoEq(k))}: ${a ? `<span class="eq-antes">${esc(a)}</span> → ` : ''}<span class="eq-depois">${esc(b || '(vazio)')}</span>`).join(' · ');
    } catch {}
  }
  return esc(d.replace(/^Perfil: (\w+)/, (m, p) => 'Perfil: ' + (PERFIS_EQ[p]?.nome || p)));
}
function desenharHistorico() {
  if (!eq.historico) return;
  const lista = historicoFiltrado().slice(0, 400);
  let dia = '';
  $('#eq-h-lista').innerHTML = lista.length ? lista.map(h => {
    const d = new Date(h.quando), chave = d.toDateString();
    const cab = chave !== dia ? `<div class="eq-dia">${(dia = chave, quando(h.quando).split(',')[0])} · ${d.toLocaleDateString('pt-BR', {weekday: 'long', day: 'numeric', month: 'long'})}</div>` : '';
    const det = detalheHist(h);
    return cab + `<div class="eq-ev"><span class="eq-hora">${d.toLocaleTimeString('pt-BR', {hour: '2-digit', minute: '2-digit'})}</span>
      <span class="eq-av peq">${esc(iniciais(h.nome))}</span>
      <div class="eq-ev-txt"><b>${esc(h.nome)}</b> ${esc(h.acao)}${h.alvo ? ` <b>${esc(h.alvo)}</b>` : ''}${det ? `<small>${det}</small>` : ''}
        ${h.restaurar ? `<button type="button" class="eq-restaurar" data-eq-restaurar="${esc(h.id)}">Restaurar esta ficha</button>` : ''}</div>
      <span class="eq-tag t-${esc(h.area)}">${esc(NOME_AREA_EQ[h.area] || h.area)}</span></div>`;
  }).join('') : '<div class="vazio">Nada no histórico com esses filtros.</div>';
}
['#eq-h-pessoa', '#eq-h-area'].forEach(s => $(s).addEventListener('change', desenharHistorico));
$('#eq-h-busca').addEventListener('input', desenharHistorico);
$('#eq-h-baixar').addEventListener('click', () => {
  const l = historicoFiltrado(); if (!l.length) { aviso('Nada para baixar.', true); return; }
  const cel = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  const txt = d => d.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
  const csv = '\ufeff' + [['Quando', 'Pessoa', 'O que fez', 'Em quê', 'Detalhes', 'Parte do site'], ...l.map(h => [new Date(h.quando).toLocaleString('pt-BR'), h.nome, h.acao, h.alvo, txt(detalheHist(h)), NOME_AREA_EQ[h.area] || h.area])]
    .map(r => r.map(cel).join(';')).join('\r\n');
  baixar(new Blob([csv], {type: 'text/csv;charset=utf-8'}), `historico-cnc-${new Date().toISOString().slice(0, 10)}.csv`);
});

/* criar / editar acesso */
const eqForm = $('#eq-form');
function marcarPerfil(chave) {
  eqForm.dataset.perfil = chave;
  $('#eq-perfis').innerHTML = Object.entries(PERFIS_EQ).map(([k, p]) => `<button type="button" class="${k === chave ? 'ativo' : ''}" data-eq-perfil="${k}">${p.nome}</button>`).join('');
  const adm = chave === 'admin', eu = eq.editando && eq.editando.usuario === sessao()?.usuario;
  $$('#eq-form [data-perm]').forEach(c => { c.disabled = adm; });
  $$('#eq-perfis button').forEach(b => { b.disabled = eu && b.dataset.eqPerfil !== 'admin'; });
}
function permsDoForm() { return $$('#eq-form [data-perm]').filter(c => c.checked).map(c => c.dataset.perm); }
function aplicarPerfil(chave) {
  const p = PERFIS_EQ[chave].perm;
  if (p) $$('#eq-form [data-perm]').forEach(c => { c.checked = p.includes(c.dataset.perm); });
  marcarPerfil(chave);
}
function perfilQueBate() {
  const atual = permsDoForm().sort().join(',');
  return Object.entries(PERFIS_EQ).find(([k, p]) => k !== 'admin' && p.perm && [...p.perm].sort().join(',') === atual)?.[0] || 'personalizado';
}
function desenharTabelaPerm() {
  $('#eq-tabela').innerHTML = `<div class="eq-tl eq-tcab"><span>Parte do site</span>${NIVEIS_EQ.map(([, n]) => `<span>${n}</span>`).join('')}</div>`
    + LINHAS_EQ.map(([k, nome, sub]) => `<div class="eq-tl"><span><b>${nome}</b><small>${sub}</small></span>${NIVEIS_EQ.map(([nv]) => AREAS_PERM[k].includes(nv)
      ? `<label class="eq-chk"><input type="checkbox" data-perm="${k}.${nv}" aria-label="${nome}: ${nv}"><i></i></label>` : '<span class="eq-traco">—</span>').join('')}</div>`).join('')
    + `<div class="eq-tl"><span><b>Início</b><small>painel e aniversariantes</small></span><span class="eq-sempre">todos veem</span></div>`;
}
desenharTabelaPerm();
$('#eq-tabela').addEventListener('change', e => {
  const c = e.target.closest('[data-perm]'); if (!c) return;
  const [ar, nv] = c.dataset.perm.split('.');
  if (c.checked && nv !== 'ver') { const v = $(`#eq-form [data-perm="${ar}.ver"]`); if (v) v.checked = true; }
  if (!c.checked && nv === 'ver') $$(`#eq-form [data-perm^="${ar}."]`).forEach(x => { x.checked = false; });
  marcarPerfil(perfilQueBate());
});
$('#eq-form [data-perm="sensiveis.ver"]').addEventListener('change', () => marcarPerfil(perfilQueBate()));
$('#eq-perfis').addEventListener('click', e => { const b = e.target.closest('[data-eq-perfil]'); if (b && !b.disabled) aplicarPerfil(b.dataset.eqPerfil); });
function abrirAcesso(a) {
  eq.editando = a || null;
  eqForm.reset();
  eq.grupo = a ? pessoasDe(a) : [];
  try { eq.travadas = a ? JSON.parse(a.fichasTravadas || '[]') : []; } catch { eq.travadas = []; }
  $('#eq-trava-busca').value = ''; $('#eq-trava-sug').hidden = true; desenharTravadas();
  $('#eq-compartilhado').checked = a?.compartilhado === 'Sim';
  $('#eq-form-tit').textContent = a ? 'Editar acesso' : 'Novo acesso';
  $('#eq-pessoa').value = ''; $('#eq-sugestoes').hidden = true;
  eqForm.dataset.membro = a?.membroId || '';
  const m = a && registros.find(r => r.id === a.membroId);
  $('#eq-pessoa-info').textContent = m ? 'Ligado à ficha de ' + m.nome : '';
  $('#eq-nome').value = a?.nome || ''; $('#eq-usuario').value = a?.usuario || ''; $('#eq-senha').value = a?.senha || '';
  $('#eq-tel').value = a ? mascaraTel(a.telefone) : ''; $('#eq-ativo').checked = !a || a.ativo !== 'Não';
  const eu = a && a.usuario === sessao()?.usuario;
  $('#eq-ativo').disabled = !!eu;
  const p = a ? String(a.permissoes || '').split(',') : PERFIS_EQ.consulta.perm;
  $$('#eq-form [data-perm]').forEach(c => { c.checked = p.includes(c.dataset.perm); });
  marcarPerfil(a ? (PERFIS_EQ[a.perfil] ? a.perfil : 'personalizado') : 'consulta');
  $('#eq-apagar').hidden = !a || eu; $('#eq-confirmar').hidden = true;
  modoCompartilhado();
  $('#eq-veu').classList.add('ver');
  setTimeout(() => (a ? $('#eq-nome') : $('#eq-pessoa')).focus({preventScroll: true}), 60);
}
const fecharAcesso = () => $('#eq-veu').classList.remove('ver');
$$('[data-eq-fechar]').forEach(b => b.addEventListener('click', fecharAcesso));
$('#eq-veu').addEventListener('click', e => { if (e.target.id === 'eq-veu') fecharAcesso(); });
// usuário e senha automáticos: nome.sobrenome e Primeironome + 3 últimos números do telefone
function usuarioSugerido(nome) {
  const p = semAcento(nome).replace(/[^a-z\s]/g, '').split(/\s+/).filter(x => x && !['de', 'da', 'do', 'das', 'dos', 'e'].includes(x));
  let base = p.length > 1 ? p[0] + '.' + p[p.length - 1] : (p[0] || 'usuario'), u = base, i = 2;
  while (eq.acessos.some(a => a.usuario === u && a.id !== eq.editando?.id)) u = base + (i++);
  return u;
}
function senhaSugerida(nome, tel) {
  const d = digitos(tel);
  return capital(semAcento(primeiroNome(nome)).replace(/[^a-z]/g, '')) + (d.length >= 3 ? d.slice(-3) : String(Math.floor(100 + Math.random() * 900)));
}
function atualizarWhatsEq() {
  const a = {nome: $('#eq-nome').value.trim(), usuario: $('#eq-usuario').value.trim().toLowerCase(), senha: $('#eq-senha').value.trim(), telefone: $('#eq-tel').value};
  const comp = $('#eq-compartilhado').checked;
  const ls = !a.usuario || !a.senha ? [] : comp ? [['todos', linkWhatsAcesso(a, 'todos')]] : [[null, linkWhatsAcesso(a)]].filter(x => x[1]);
  $('#eq-envios').innerHTML = ls.map(([p, l]) => `<a class="pilula eq-whats" href="${l}" target="_blank" rel="noopener">${ICONE_WHATS}${p ? 'Enviar no WhatsApp (você escolhe para quem)' : 'Enviar usuário e senha no WhatsApp'}</a>`).join('');
}
// acesso compartilhado: escolhe várias pessoas da lista; o nome vira o nome do grupo (ex.: Pastores)
function modoCompartilhado() {
  const comp = $('#eq-compartilhado').checked;
  eqForm.classList.toggle('compartilhado', comp);
  $('#eq-pessoa-rot').textContent = comp ? 'Pessoas que vão usar este acesso' : 'Pessoa (da lista de membros)';
  $('#eq-nome-rot').textContent = comp ? 'Nome do acesso (ex.: Pastores)' : 'Nome';
  $('#eq-tel-campo').hidden = comp;
  $('#eq-grupo').hidden = !comp;
  $('#eq-grupo').innerHTML = eq.grupo.length ? eq.grupo.map((p, i) => `<span class="eq-gente">${esc(p.nome)}<small>${p.tel ? mascaraTel(p.tel) : 'sem telefone'}</small><button type="button" data-eq-tirar="${i}" aria-label="Tirar ${esc(p.nome)}">&times;</button></span>`).join('')
    : '<span class="eq-dica">Busque e escolha pelo menos 2 pessoas acima.</span>';
  atualizarWhatsEq();
}
$('#eq-compartilhado').addEventListener('change', () => {
  if ($('#eq-compartilhado').checked && !eq.editando) {
    const m = registros.find(r => r.id === eqForm.dataset.membro);
    eq.grupo = m ? [{id: m.id, nome: m.nome, tel: digitos(m.telefone)}] : [];
    eqForm.dataset.membro = '';
    $('#eq-nome').value = ''; $('#eq-usuario').value = ''; $('#eq-senha').value = ''; $('#eq-pessoa-info').textContent = '';
    if (eqForm.dataset.perfil === 'consulta') aplicarPerfil('pastor');
  }
  modoCompartilhado();
});
$('#eq-grupo').addEventListener('click', e => { const b = e.target.closest('[data-eq-tirar]'); if (b) { eq.grupo.splice(+b.dataset.eqTirar, 1); modoCompartilhado(); } });
['#eq-nome', '#eq-usuario', '#eq-senha', '#eq-tel'].forEach(s => $(s).addEventListener('input', atualizarWhatsEq));
$('#eq-tel').addEventListener('input', e => { e.target.value = mascaraTel(e.target.value); });
$('#eq-pessoa').addEventListener('input', () => {
  const b = semAcento($('#eq-pessoa').value);
  const l = b.length < 2 ? [] : registros.filter(r => semAcento(r.nome).includes(b)).sort((x, y) => semAcento(x.nome).localeCompare(semAcento(y.nome))).slice(0, 6);
  $('#eq-sugestoes').hidden = !b;
  $('#eq-sugestoes').innerHTML = l.length ? l.map(r => `<button type="button" data-eq-membro="${esc(r.id)}"><b>${esc(r.nome)}</b><small>${esc([r.situacao === 'Sim' ? 'Membro' : '', mascaraTel(r.telefone)].filter(Boolean).join(' · ') || 'sem telefone na ficha')}</small></button>`).join('')
    : `<div class="eq-sem">${b.length < 2 ? 'Digite pelo menos 2 letras' : 'Ninguém com esse nome. Você pode preencher o nome à mão abaixo.'}</div>`;
});
$('#eq-sugestoes').addEventListener('click', e => {
  const b = e.target.closest('[data-eq-membro]'); if (!b) return;
  const r = registros.find(x => x.id === b.dataset.eqMembro); if (!r) return;
  if ($('#eq-compartilhado').checked) {
    if (!eq.grupo.some(p => p.id === r.id)) eq.grupo.push({id: r.id, nome: r.nome, tel: digitos(r.telefone)});
    $('#eq-pessoa').value = ''; $('#eq-sugestoes').hidden = true; modoCompartilhado(); $('#eq-pessoa').focus(); return;
  }
  eqForm.dataset.membro = r.id;
  $('#eq-nome').value = r.nome; $('#eq-tel').value = mascaraTel(r.telefone);
  if (!eq.editando || !$('#eq-usuario').value) $('#eq-usuario').value = usuarioSugerido(r.nome);
  if (!eq.editando || !$('#eq-senha').value) $('#eq-senha').value = senhaSugerida(r.nome, r.telefone);
  $('#eq-pessoa').value = ''; $('#eq-sugestoes').hidden = true;
  $('#eq-pessoa-info').textContent = 'Ligado à ficha de ' + r.nome + (digitos(r.telefone).length >= 3 ? '' : ' (sem telefone na ficha: a senha ganhou 3 números aleatórios)');
  atualizarWhatsEq();
});
$('#eq-nome').addEventListener('change', () => {
  if (eq.editando) return;
  if ($('#eq-compartilhado').checked) {
    if (!$('#eq-usuario').value) $('#eq-usuario').value = usuarioSugerido(semAcento($('#eq-nome').value).replace(/[^a-z]/g, ''));
    if (!$('#eq-senha').value) $('#eq-senha').value = senhaSugerida($('#eq-nome').value, '');
    atualizarWhatsEq(); return;
  }
  if (!$('#eq-usuario').value) $('#eq-usuario').value = usuarioSugerido($('#eq-nome').value);
  if (!$('#eq-senha').value) $('#eq-senha').value = senhaSugerida($('#eq-nome').value, $('#eq-tel').value);
  atualizarWhatsEq();
});
$('#eq-copiar').addEventListener('click', async () => {
  const t = `Usuário: ${$('#eq-usuario').value.trim().toLowerCase()}\nSenha: ${$('#eq-senha').value.trim()}`;
  try { await navigator.clipboard.writeText(t); aviso('Usuário e senha copiados!'); } catch { aviso('Não consegui copiar. Selecione e copie à mão.', true); }
});
/* fichas travadas: a pessoa vê, mas não muda nada nelas */
function desenharTravadas() {
  $('#eq-travadas').innerHTML = (eq.travadas || []).map((id, i) => { const r = registros.find(x => x.id === id);
    return `<span class="eq-gente trava">🔒 ${esc(r ? r.nome : 'Ficha apagada')}<button type="button" data-eq-destravar="${i}" aria-label="Destravar ${esc(r ? r.nome : '')}">&times;</button></span>`; }).join('');
}
$('#eq-trava-busca').addEventListener('input', () => {
  const b = semAcento($('#eq-trava-busca').value.trim());
  const l = b ? registros.filter(r => semAcento(r.nome).includes(b) && !(eq.travadas || []).includes(r.id)).slice(0, 6) : [];
  $('#eq-trava-sug').hidden = !b;
  $('#eq-trava-sug').innerHTML = l.length ? l.map(r => `<button type="button" data-eq-travar="${esc(r.id)}"><b>${esc(r.nome)}</b><small>travar esta ficha</small></button>`).join('') : '<div class="vazio">Ninguém com esse nome</div>';
});
$('#eq-trava-sug').addEventListener('click', e => { const b = e.target.closest('[data-eq-travar]'); if (!b) return;
  (eq.travadas ||= []).push(b.dataset.eqTravar); $('#eq-trava-busca').value = ''; $('#eq-trava-sug').hidden = true; desenharTravadas(); });
$('#eq-travadas').addEventListener('click', e => { const b = e.target.closest('[data-eq-destravar]'); if (b) { eq.travadas.splice(+b.dataset.eqDestravar, 1); desenharTravadas(); } });
eqForm.addEventListener('submit', async e => {
  e.preventDefault();
  const acesso = {id: eq.editando?.id, nome: $('#eq-nome').value.trim(), usuario: $('#eq-usuario').value.trim().toLowerCase(), senha: $('#eq-senha').value.trim(),
    telefone: digitos($('#eq-tel').value), ativo: $('#eq-ativo').checked ? 'Sim' : 'Não', perfil: eqForm.dataset.perfil, permissoes: permsDoForm(), membroId: eqForm.dataset.membro || '',
    compartilhado: $('#eq-compartilhado').checked ? 'Sim' : '', pessoas: $('#eq-compartilhado').checked ? eq.grupo : [], fichasTravadas: eq.travadas || []};
  if (acesso.compartilhado && eq.grupo.length < 2) { aviso('No acesso compartilhado, escolha pelo menos 2 pessoas.', true); $('#eq-pessoa').focus(); return; }
  if (!acesso.nome) { aviso(acesso.compartilhado ? 'Dê um nome ao acesso (ex.: Pastores).' : 'Escolha a pessoa ou escreva o nome.', true); $('#eq-pessoa').focus(); return; }
  if (!acesso.usuario) { aviso('Preencha o usuário.', true); $('#eq-usuario').focus(); return; }
  if (!acesso.senha) { aviso('Preencha a senha.', true); $('#eq-senha').focus(); return; }
  const btn = $('#eq-salvar'); carregando(btn, true);
  try {
    const salvo = (await chamar('equipeSalvar', {acesso})).acesso;
    const i = eq.acessos.findIndex(a => a.id === salvo.id); i >= 0 ? eq.acessos[i] = salvo : eq.acessos.push(salvo);
    if (salvo.usuario === sessao()?.usuario || eq.editando?.usuario === sessao()?.usuario) { const s = sessao(); s.usuario = salvo.usuario; s.senha = salvo.senha; s.nome = salvo.nome; sessionStorage.setItem(CHAVE_SESSAO, JSON.stringify(s));
      try { if (localStorage.getItem(CHAVE_LEMBRAR)) localStorage.setItem(CHAVE_LEMBRAR, JSON.stringify({usuario: s.usuario, senha: s.senha})); } catch {} }
    fecharAcesso(); eq.historico = null; desenharEquipe();
    aviso(eq.editando ? 'Acesso atualizado!' : `Acesso ${salvo.compartilhado === 'Sim' ? '"' + salvo.nome + '"' : 'de ' + primeiroNome(salvo.nome)} criado! Para mandar a senha no WhatsApp, abra o acesso (✎).`);
  } catch (err) { aviso('Não foi possível salvar: ' + err.message, true); }
  finally { carregando(btn, false); }
});
$('#eq-apagar').addEventListener('click', () => { $('#eq-confirmar').hidden = false; });
$('#eq-apagar-nao').addEventListener('click', () => { $('#eq-confirmar').hidden = true; });
$('#eq-apagar-sim').addEventListener('click', async () => {
  const btn = $('#eq-apagar-sim'); carregando(btn, true);
  try { await chamar('equipeExcluir', {id: eq.editando.id}); eq.acessos = eq.acessos.filter(a => a.id !== eq.editando.id); fecharAcesso(); eq.historico = null; desenharEquipe(); aviso('Acesso apagado.'); }
  catch (err) { aviso('Não foi possível apagar: ' + err.message, true); }
  finally { carregando(btn, false); }
});

/* ---------- "Esqueci minha senha" na tela de entrar ---------- */
$('#btn-esqueci').addEventListener('click', async () => {
  $('#senha-quem').value = $('#login-usuario').value.trim();
  $('#senha-ok').hidden = true; $('#senha-avisar').hidden = false; $('#senha-whats').hidden = true;
  $('#senha-veu').classList.add('ver');
  if (!NUVEM) return;
  try {
    const r = await fetch(ENDERECO_PLANILHA, {method: 'POST', headers: {'Content-Type': 'text/plain;charset=utf-8'}, body: JSON.stringify({acao: 'senhaContato'})}).then(x => x.json());
    let tel = String(r.telefone || ''); if (!tel) return;
    if (tel.length <= 11) tel = '55' + tel;
    $('#senha-whats').href = `https://wa.me/${tel}?text=` + encodeURIComponent(`Olá! Esqueci minha senha do site da CNC Church.${$('#senha-quem').value.trim() ? ' Meu usuário: ' + $('#senha-quem').value.trim() : ''}`);
    $('#senha-whats').innerHTML = ICONE_WHATS + 'Chamar no WhatsApp'; $('#senha-whats').hidden = false;
  } catch {}
});
$('#senha-voltar').addEventListener('click', () => $('#senha-veu').classList.remove('ver'));
$('#senha-veu').addEventListener('click', e => { if (e.target.id === 'senha-veu') $('#senha-veu').classList.remove('ver'); });
$('#senha-avisar').addEventListener('click', async () => {
  const quem = $('#senha-quem').value.trim();
  if (!quem) { aviso('Escreva seu usuário ou seu nome.', true); $('#senha-quem').focus(); return; }
  const btn = $('#senha-avisar'); carregando(btn, true);
  try {
    if (NUVEM) {
      const r = await fetch(ENDERECO_PLANILHA, {method: 'POST', headers: {'Content-Type': 'text/plain;charset=utf-8'}, body: JSON.stringify({acao: 'senhaPedido', usuario: quem})}).then(x => x.json());
      if (!r.ok) throw new Error(r.erro || 'erro');
    }
    btn.hidden = true; $('#senha-ok').hidden = false;
  } catch (err) { aviso('Não consegui avisar: ' + err.message, true); }
  finally { carregando(btn, false); }
});
})();

