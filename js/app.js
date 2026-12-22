(() => {
const USUARIO = 'CNC';
const SENHA = 'Jesus';
const CHAVE_DADOS = 'cnc-membros-v1';
const CHAVE_SESSAO = 'cnc-sessao';
const CHAVE_VISTA = 'cnc-vista';
let planilhaSemFoto = false, planilhaSemServindo = false;   // tela aberta, para voltar a ela ao atualizar a página
const NUVEM = !!ENDERECO_PLANILHA;

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
let registros = [];
let filtro = 'todos';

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
  const ag = carregarAgenda();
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
$('#login-usuario').addEventListener('input', e => { e.target.value = e.target.value.toUpperCase(); });
$('#form-login').addEventListener('submit', async e => {
  e.preventDefault();
  const usuario = $('#login-usuario').value.trim();
  const senha = $('#login-senha').value.trim();
  $('#login-erro').textContent = '';
  if (usuario !== USUARIO || senha !== SENHA) { $('#login-erro').textContent = 'Usuário ou senha incorretos.'; return; }
  sessionStorage.setItem(CHAVE_SESSAO, JSON.stringify({usuario, senha}));
  sessionStorage.removeItem(CHAVE_VISTA);
  await abrirApp($('#btn-entrar'));
});
$('#btn-sair').addEventListener('click', () => {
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
  try { await carregar(); }
  catch (err) {
    if (btn) carregando(btn, false);
    if (espera) espera.remove();
    sessionStorage.removeItem(CHAVE_SESSAO);
    document.documentElement.classList.remove('logado');
    $('#tela-login').style.display = ''; $('#tela-app').style.display = 'none';
    $('#login-erro').textContent = 'Não consegui abrir a planilha: ' + err.message;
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
  atualizarTudo();
  const v = btn ? {} : lerVista();
  if (v.vista === 'ficha' && v.id && registros.some(r => r.id === v.id)) abrirFicha(v.id);
  else irPara(['inicio', 'ficha', 'lista', 'agenda'].includes(v.vista) ? v.vista : 'inicio', false);
}

/* ---------- navegação ---------- */
function irPara(vista, rolar = true) {
  $$('.vista').forEach(v => v.classList.toggle('ativa', v.id === 'vista-' + vista));
  $$('nav button').forEach(b => b.classList.toggle('ativo', b.dataset.vista === vista));
  $('#avisos').hidden = vista === 'ficha'; // não cobre o formulário
  document.body.dataset.vista = vista;
  if (vista === 'ficha' && !$('#form-ficha').id.value) novaFicha();
  if (vista === 'lista') desenharLista();
  if (vista === 'agenda') desenharAgenda();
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
    ${areas.length ? `<div class="areas-grade">${areas.map(a => `<button type="button" class="area ${a.semArea ? 'sem' : ''}" data-filtro="servindo" title="Ver quem serve na CNC">
      <span class="area-nome">${esc(a.nome)}</span><strong>${a.n}</strong>
      <span class="area-barra"><i data-w="${Math.round(a.n / maior * 100)}"></i></span></button>`).join('')}</div>`
    : `<div class="vazio">Ninguém marcado ainda. Na ficha, em <b>"Já está servindo na CNC?"</b>, marque <b>Sim</b> e escreva a área (ex.: Louvor, Recepção).</div>`}`;
}
$('.mosaico').addEventListener('click', e => {
  const b = e.target.closest('[data-filtro]'); if (!b) return;
  filtro = b.dataset.filtro; marcarFiltro(); irPara('lista');
});

/* ---------- topo azul: saudação, data e resumo ---------- */
function desenharTopo() {
  const agora = new Date(), h = agora.getHours();
  $('#topo-saudacao').textContent = h >= 5 && h < 12 ? 'Bom dia' : h >= 12 && h < 18 ? 'Boa tarde' : 'Boa noite';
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
    const tel = digitos(r.telefone);
    return `<div class="niver-item ${dias === 0 ? 'hoje' : ''}">
      <button class="niver-pessoa" data-abrir="${esc(r.id)}">
        <span class="avatar">${avatarHtml(r)}</span>
        <span class="info"><span class="nome">${esc(r.nome)}</span><span class="quando">${quando}${anos > 0 && anos < 130 ? ` · faz ${anos} anos` : ''}</span></span>
      </button>
      ${tel.length >= 10 ? `<a class="whats" href="https://wa.me/55${tel}?text=${encodeURIComponent(mensagemParabens(r))}" target="_blank" rel="noopener" title="Dar os parabéns pelo WhatsApp" aria-label="Dar os parabéns para ${esc(r.nome)} pelo WhatsApp">${ICONE_WHATS}</a>` : ''}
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
  const lista = base.filter(FILTROS[filtro]);
  $('#lista-total').textContent = '· ' + plural(registros.length, '1 pessoa', `${registros.length} pessoas`);
  $('#contagem').textContent = lista.length === 1 ? '1 pessoa encontrada' : `${lista.length} pessoas encontradas`;
  $('#lista').innerHTML = lista.length ? lista.map(linhaLista).join('')
    : `<div class="vazio">${registros.length ? 'Ninguém encontrado com essa busca.' : 'Nenhuma ficha cadastrada ainda.'}</div>`;
}
$('#ordem').addEventListener('change', desenharLista);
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
  filtro = b.dataset.f; marcarFiltro(); desenharLista();
});
document.addEventListener('click', e => {
  const lixo = e.target.closest('[data-excluir]');
  if (lixo) { pedirExclusao(lixo.dataset.excluir); return; }
  const p = e.target.closest('.pessoa'); if (!p) return;
  abrirFicha(p.dataset.id);
});

/* ---------- aniversários: avisa no dia e 2 dias antes ---------- */
const avisosFechados = new Set(); // vale até a página ser aberta de novo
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
    const msg = mensagemParabens(r);
    const foto = fotoValida(r.foto);
    return `<div class="aviso-niver ${dias ? '' : 'hoje'}">
      ${foto ? `<img class="foto-niver" src="${r.foto}" alt="">` : `<span class="icone">${ICONE_BOLO}</span>`}
      <div class="txt"><small>${dias ? 'Daqui a 2 dias' : 'Aniversário hoje'}</small>
        <p>${dias ? `Daqui a 2 dias vai ser o aniversário de ${nome}. Se adiante, dê os parabéns!` : `Dê parabéns para ${nome} pelo seu dia de aniversário!`}</p>
        <div class="acoes-niver">
          ${tel.length >= 10 ? `<a href="https://wa.me/55${tel}?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener">Abrir WhatsApp</a>` : ''}
          ${foto ? `<button type="button" class="enviar-foto" data-enviar-foto="${esc(r.id)}">Enviar foto e mensagem</button>` : ''}
        </div></div>
      <button type="button" data-fechar-aviso="${esc(r.id)}" aria-label="Fechar aviso de ${esc(r.nome)}">&times;</button></div>`;
  }).join('');
}
$('#avisos').addEventListener('click', e => {
  const env = e.target.closest('[data-enviar-foto]');
  if (env) { const r = registros.find(x => x.id === env.dataset.enviarFoto); if (r) enviarParabens(r); return; }
  const b = e.target.closest('[data-fechar-aviso]'); if (!b) return;
  avisosFechados.add(b.dataset.fecharAviso); desenharAvisos();
});
function mensagemParabens(r) {
  return `Olá, ${(r.nome || '').trim().split(/\s+/)[0]}! A família CNC Church deseja a você um feliz aniversário! Que Deus abençoe muito a sua vida.`;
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
/* Parabéns com foto: no celular abre o "Compartilhar" (escolha o WhatsApp e a pessoa) com a foto e a mensagem.
   No computador: copia a foto e abre a conversa da pessoa com a mensagem pronta; é só colar (Ctrl+V) a foto. */
async function enviarParabens(r) {
  const msg = mensagemParabens(r);
  const arq = dataUrlParaArquivo(r.foto, 'parabens-' + (semAcento(r.nome).split(' ')[0] || 'membro') + '.jpg');
  const tel = digitos(r.telefone);
  const celular = matchMedia('(pointer: coarse)').matches;
  if (celular && navigator.canShare && navigator.canShare({files: [arq]})) {
    try { await navigator.share({files: [arq], text: msg}); }
    catch (err) { if (err.name !== 'AbortError') aviso('Não consegui compartilhar: ' + err.message, true); }
    return;
  }
  let copiou = false;
  try { await navigator.clipboard.write([new ClipboardItem({'image/png': await paraPng(arq)})]); copiou = true; } catch {}
  if (!copiou) { // sem acesso à área de transferência: baixa a foto para anexar
    const a = document.createElement('a'); a.href = URL.createObjectURL(arq); a.download = arq.name; a.click(); URL.revokeObjectURL(a.href);
  }
  if (tel.length >= 10) window.open(`https://wa.me/55${tel}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener');
  aviso(copiou ? 'Foto copiada! Na conversa do WhatsApp, cole com Ctrl+V e envie junto com a mensagem.'
               : 'A foto foi baixada. Anexe ela na conversa do WhatsApp e envie junto com a mensagem.');
}
function atualizarTudo() { desenharAvisos(); desenharTopo(); desenharNumeros(); desenharAniversariantes(); desenharUltimos(); desenharBuscaRapida(); desenharLista(); desenharAgenda(); desenharProximos(); }

/* ---------- ficha ---------- */
const form = $('#form-ficha');
/* ---------- várias opções em etiquetas coloridas (escalas e cargo) ---------- */
const ESCALAS = ['Diácono', 'Recepção', 'Intercessão', 'Ofertório', 'Mídia', 'Projeção'];
const CARGOS = ['Diácono', 'Diaconisa', 'Pastor', 'Pastora'];
const COR_ETIQUETA = {diacono: 'c1', diaconisa: 'c1', recepcao: 'c2', intercessao: 'c3', intersecao: 'c3', ofertorio: 'c4', midia: 'c5', projecao: 'c6', pastor: 'c7', pastora: 'c7'};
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
  $('#ficha-niver').hidden = true;
  form.foto.value = '';
  for (const n of ['servindoQual', 'cargoQual', 'restricoes']) form[n].value = ''; // campos escondidos não voltam com o reset
  mostrarFoto();
  atualizarQual();
  atualizarPrevia();
}
function abrirFicha(id) {
  const r = registros.find(x => x.id === id); if (!r) return;
  novaFicha();
  for (const el of form.elements) {
    if (!el.name || !(el.name in r)) continue;
    if (el.type === 'radio') el.checked = el.value === r[el.name];
    else el.value = r[el.name] ?? '';
  }
  mostrarFoto();
  $('#ficha-titulo').textContent = 'Editar cadastro';
  $('#btn-excluir').style.display = '';
  const niver = textoAniversario(r);
  $('#ficha-niver').hidden = !niver;
  $('#ficha-niver').innerHTML = niver && `<i class="bolinho">${ICONE_BOLO}</i>${niver}`;
  const tel = digitos(r.telefone);
  if (tel.length >= 10) { $('#btn-whats').href = 'https://wa.me/55' + tel; $('#btn-whats').style.display = ''; }
  $('#carimbo').textContent = [r.criadoEm && 'Cadastrado em ' + dataBR(r.criadoEm), r.atualizadoEm && r.atualizadoEm !== r.criadoEm && 'atualizado em ' + dataBR(r.atualizadoEm)].filter(Boolean).join(', ');
  atualizarQual();
  atualizarPrevia();
  irPara('ficha');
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
$('#btn-foto-remover').addEventListener('click', () => { form.foto.value = ''; mostrarFoto(); });
$('#f-foto-arquivo').addEventListener('change', async e => {
  const arq = e.target.files[0]; e.target.value = '';
  if (!arq) return;
  if (!arq.type.startsWith('image/')) { aviso('Escolha um arquivo de imagem.', true); return; }
  try { form.foto.value = await reduzirFoto(arq); mostrarFoto(); }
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
    await salvar(reg);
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
    ['situacao','Situação'],['observacoes','Observações'],['criadoEm','Cadastrado em']];
  const cel = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  const csv = '﻿' + [cols.map(c => cel(c[1])).join(';'), ...ordenados().map(r => cols.map(c => cel(r[c[0]])).join(';'))].join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], {type: 'text/csv;charset=utf-8'}));
  a.download = 'cnc-church-membros-' + new Date().toISOString().slice(0, 10) + '.csv';
  a.click(); URL.revokeObjectURL(a.href);
});

/* =================== AGENDA =================== */
const CHAVE_AGENDA = 'cnc-agenda-v1';
const FUNCOES = ['Recepção', 'Interseção', 'Ofertório'];   // colunas da escala
const TIPOS = ['Culto', 'Evento', 'Reunião', 'Ensaio', 'Conferência', 'Outro'];
const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
let agenda = [], agendaOk = true, agendaErro = '';
const hojeAg = new Date();
let agAno = hojeAg.getFullYear(), agMes = hojeAg.getMonth(), agDia = '', agTipo = 'todos', agAba = 'lista';

const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dataDe = s => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };
const semestreDe = mes => mes < 6 ? 1 : 2;
const mesesDoSemestre = () => semestreDe(agMes) === 1 ? [0, 1, 2, 3, 4, 5] : [6, 7, 8, 9, 10, 11];
const lerEscala = c => { try { const e = JSON.parse(c.escala || '{}'); return e && typeof e === 'object' ? e : {}; } catch { return {}; } };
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
  const nomes = FUNCOES.filter(f => esc_[f]).map(f => `${f}: <b>${esc(esc_[f])}</b>`).join(' · ');
  return `<div class="ag-item ${passado ? 'passado' : ''} ${cancelado(it) ? 'cancelado' : ''}"><button type="button" class="ag-abrir" data-ag="${esc(it.id)}">${dia}
    <span class="ag-info"><span class="ag-tit">${esc(it.titulo)}</span>
      <span class="ag-det">${esc([horario(it), it.local].filter(Boolean).join(' · ') || 'Horário a definir')}</span>
      ${cancelado(it) ? '<span class="ag-escala-linha"><b>Não haverá culto</b></span>' : nomes ? `<span class="ag-escala-linha">${nomes}</span>` : ''}
      <span class="ag-etq"><span class="selo ${classeTipo(it.tipo)}">${esc(it.tipo || 'Outro')}</span>${it.ministerio ? `<span class="selo servir">${esc(it.ministerio)}</span>` : ''}</span></span></button>
    <a class="ml-whats" href="https://wa.me/?text=${encodeURIComponent(textoCompromisso(it))}" target="_blank" rel="noopener" title="Compartilhar no WhatsApp" aria-label="Compartilhar ${esc(it.titulo)} no WhatsApp">${ICONE_WHATS}</a></div>`;
}
function textoCompromisso(c) {
  const d = dataDe(c.data), e = lerEscala(c);
  return [`*${c.titulo}*${cancelado(c) ? ' (NÃO HAVERÁ)' : ''}`, `📅 ${dataLonga(d)}${c.inicio ? ' · ' + horario(c) : ''}`, c.local && `📍 ${c.local}`,
    c.ministerio && `Ministério: ${c.ministerio}`, c.descricao,
    !cancelado(c) && FUNCOES.some(f => e[f]) && FUNCOES.filter(f => e[f]).map(f => `${f}: ${e[f]}`).join('\n'), '', 'CNC Church · Conectados no céu'].filter(x => x !== false && x != null && x !== undefined).join('\n');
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
}

/* ---------- escala do mês ---------- */
const cultosDoMes = () => itensDoMes(agAno, agMes).filter(c => !c.aniversario && (c.tipo === 'Culto' || cancelado(c) || Object.values(lerEscala(c)).some(Boolean)));
const rotuloDia = c => { const d = dataDe(c.data); return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')} - ${SEMANA[d.getDay()].toUpperCase()}`; };
const horaCulto = c => c.inicio ? c.inicio.replace(':00', 'h').replace(':', 'h') : '';
function desenharEscala() {
  const cultos = cultosDoMes();
  $('#ag-escala-tit').textContent = `Escala de ${MESES[agMes].toLowerCase()} de ${agAno}`;
  $('#ag-escala').innerHTML = cultos.length ? `<table class="escala"><thead><tr><th>Culto</th>${FUNCOES.map(f => `<th>${f}</th>`).join('')}</tr></thead><tbody>
    ${cultos.map(c => { const e = lerEscala(c), d = dataDe(c.data); return `<tr data-ag="${esc(c.id)}" title="${esc(c.titulo)} · ${rotuloDia(c)}">
      <th><span class="esc-quando"><span class="ag-dia"><b>${d.getDate()}</b><small>${SEMANA[d.getDay()]}</small></span>${horaCulto(c) ? `<span class="esc-hora">${horaCulto(c)}</span>` : ''}</span></th>${cancelado(c)
      ? `<td colspan="${FUNCOES.length}" class="cancel">Não haverá culto</td>` : FUNCOES.map(f => `<td class="${e[f] ? '' : 'vago'}" data-funcao="${f}">${e[f] ? esc(e[f]) : '—'}</td>`).join('')}</tr>`; }).join('')}
    </tbody></table>` : `<div class="vazio">Nenhum culto marcado em ${MESES[agMes].toLowerCase()}.${agendaOk ? ' <a href="#" data-ag-novo-culto="1" style="color:var(--azul);font-weight:800">Adicionar culto</a>' : ''}</div>`;
  $$('.ag-escala-botoes button').forEach(b => b.disabled = !cultos.length);
}
// desenha a escala numa imagem, com o mesmo visual do site (topo azul-marinho e cartão branco)
async function imagemEscala() {
  const cultos = cultosDoMes();
  try { await Promise.all(['900 56px', '800 22px', '700 18px', '600 18px'].map(f => document.fonts.load(f + ' Montserrat'))); } catch {}
  const L = 1200, M = 40, P = 34, topoH = 300, cartaoY = 236, linha = 84, folga = 12, col0 = 190, cab = 58;
  const cartaoH = P + cab + cultos.length * (linha + folga) - folga + P;
  const A = cartaoY + cartaoH + 96;
  const cv = document.createElement('canvas'); cv.width = L; cv.height = A;
  const g = cv.getContext('2d');
  const MARINHO = '#0E1F4D', AZUL = '#1D4EBA', AZUL2 = '#2B6FE0', SUAVE = '#55627E', CLARO = '#9DB8EE';
  const ret = (x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
  const fonte = (peso, tam, esp = 0) => { g.font = `${peso} ${tam}px Montserrat, sans-serif`; if ('letterSpacing' in g) g.letterSpacing = esp + 'px'; };
  // diminui a letra até caber; se ainda não couber, quebra em duas linhas
  const texto = (t, x, y, w, peso = 800, tam = 22) => {
    let s = tam; fonte(peso, s);
    while (g.measureText(t).width > w - 20 && s > 16) fonte(peso, --s);
    if (g.measureText(t).width <= w - 20 || !t.includes(' ')) { g.fillText(t, x, y); return; }
    const p = t.split(' '); let corte = 1, melhor = Infinity;
    for (let i = 1; i < p.length; i++) { const m = Math.max(g.measureText(p.slice(0, i).join(' ')).width, g.measureText(p.slice(i).join(' ')).width); if (m < melhor) { melhor = m; corte = i; } }
    const l1 = p.slice(0, corte).join(' '), l2 = p.slice(corte).join(' ');
    s = Math.min(s, 19); fonte(peso, s);
    while (Math.max(g.measureText(l1).width, g.measureText(l2).width) > w - 20 && s > 11) fonte(peso, --s);
    g.fillText(l1, x, y - s * .62); g.fillText(l2, x, y + s * .62);
  };
  // fundo e topo azul-marinho com arcos, como o topo das páginas
  g.fillStyle = '#EEF2F9'; g.fillRect(0, 0, L, A);
  g.save(); ret(0, -60, L, topoH + 60, 48); g.clip();
  const gr = g.createLinearGradient(0, 0, L * .6, topoH * 1.6); gr.addColorStop(0, '#13296A'); gr.addColorStop(.62, MARINHO); gr.addColorStop(1, '#0A1738');
  g.fillStyle = gr; g.fillRect(0, 0, L, topoH);
  g.strokeStyle = 'rgba(255,255,255,.09)'; g.lineWidth = 1.2;
  for (let r = 110; r < 460; r += 16) { g.beginPath(); g.arc(L + 40, topoH + 60, r, 0, Math.PI * 2); g.stroke(); }
  g.restore();
  const logo = await new Promise(ok => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = 'img/logo-cnc.png'; });
  if (logo) { // logo em branco
    const h = 70, w = Math.round(logo.naturalWidth / logo.naturalHeight * h);
    const c2 = document.createElement('canvas'); c2.width = w; c2.height = h; const g2 = c2.getContext('2d');
    g2.drawImage(logo, 0, 0, w, h); g2.globalCompositeOperation = 'source-in'; g2.fillStyle = '#fff'; g2.fillRect(0, 0, w, h);
    g.drawImage(c2, M + 10, 36);
  }
  g.textBaseline = 'middle'; g.textAlign = 'left';
  fonte(800, 15, 5); g.fillStyle = CLARO; g.fillText('ESCALA DO MÊS', M + 10, 140);
  fonte(900, 56); g.fillStyle = '#fff'; const mesTxt = MESES[agMes] + ' '; g.fillText(mesTxt, M + 8, 190);
  const wm = g.measureText(mesTxt).width; g.fillStyle = CLARO; g.fillText(String(agAno), M + 8 + wm, 190);
  // cartão branco
  g.save(); g.shadowColor = 'rgba(14,31,77,.22)'; g.shadowBlur = 40; g.shadowOffsetY = 18;
  ret(M, cartaoY, L - M * 2, cartaoH, 32); g.fillStyle = '#fff'; g.fill(); g.restore();
  const x0 = M + P, larg = (L - M * 2 - P * 2 - col0) / FUNCOES.length;
  g.textAlign = 'center'; fonte(800, 15, 2); g.fillStyle = SUAVE;
  g.textAlign = 'left'; g.fillText('CULTO', x0 + 4, cartaoY + P + 18); g.textAlign = 'center';
  FUNCOES.forEach((f, i) => { g.fillStyle = AZUL; fonte(800, 15, 2); g.fillText(f.toUpperCase(), x0 + col0 + larg * i + larg / 2, cartaoY + P + 18); });
  if ('letterSpacing' in g) g.letterSpacing = '0px';
  let y = cartaoY + P + cab;
  for (const c of cultos) {
    const e = lerEscala(c), d = dataDe(c.data);
    // selo da data igual ao da agenda
    const gd = g.createLinearGradient(x0, y, x0 + 66, y + linha); gd.addColorStop(0, AZUL2); gd.addColorStop(1, MARINHO);
    ret(x0, y + 4, 70, linha - 8, 18); g.fillStyle = gd; g.fill();
    g.fillStyle = '#fff'; fonte(900, 30); g.fillText(String(d.getDate()), x0 + 35, y + linha / 2 - 9);
    fonte(800, 13, 1); g.fillText(SEMANA[d.getDay()].toUpperCase(), x0 + 35, y + linha / 2 + 19); if ('letterSpacing' in g) g.letterSpacing = '0px';
    if (horaCulto(c)) { g.textAlign = 'left'; g.fillStyle = SUAVE; fonte(700, 19); g.fillText(horaCulto(c), x0 + 86, y + linha / 2); g.textAlign = 'center'; }
    const celula = (x, w, fundo, borda, cor, t, peso) => {
      ret(x + 5, y, w - 10, linha, 18); g.fillStyle = fundo; g.fill();
      if (borda) { g.strokeStyle = borda; g.lineWidth = 2; g.stroke(); }
      g.fillStyle = cor; texto(t, x + w / 2, y + linha / 2, w - 10, peso, 22);
    };
    if (cancelado(c)) celula(x0 + col0, larg * FUNCOES.length, '#FCEBEC', null, '#C8323C', 'Não haverá culto', 800);
    else FUNCOES.forEach((f, i) => e[f]
      ? celula(x0 + col0 + larg * i, larg, '#F2F6FD', '#DCE5F5', MARINHO, e[f], 800)
      : celula(x0 + col0 + larg * i, larg, '#fff', '#E6ECF7', '#9DABC5', '—', 700));
    y += linha + folga;
  }
  g.textAlign = 'center'; fonte(700, 17, 1); g.fillStyle = SUAVE; g.fillText('CNC Church  ·  Conectados no céu', L / 2, A - 46);
  return new Promise(ok => cv.toBlob(b => ok(b), 'image/png'));
}
const nomeArquivoEscala = () => `escala-${semAcento(MESES[agMes])}-${agAno}.png`;
function baixar(blob, nome) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nome; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
$('#ag-escala-img').addEventListener('click', async () => { baixar(await imagemEscala(), nomeArquivoEscala()); aviso('Imagem da escala baixada.'); });
$('#ag-escala-whats').addEventListener('click', async () => {
  const blob = await imagemEscala(); const arq = new File([blob], nomeArquivoEscala(), {type: 'image/png'});
  const texto = `Escala de ${MESES[agMes].toLowerCase()} de ${agAno} · CNC Church`;
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare && navigator.canShare({files: [arq]})) {
    try { await navigator.share({files: [arq], text: texto}); } catch (err) { if (err.name !== 'AbortError') aviso('Não consegui compartilhar: ' + err.message, true); }
    return;
  }
  let copiou = false;
  try { await navigator.clipboard.write([new ClipboardItem({'image/png': blob})]); copiou = true; } catch {}
  if (!copiou) baixar(blob, arq.name);
  window.open('https://wa.me/?text=' + encodeURIComponent(texto), '_blank', 'noopener');
  aviso(copiou ? 'Imagem copiada! Escolha a conversa no WhatsApp e cole com Ctrl+V.' : 'A imagem foi baixada. Anexe ela na conversa do WhatsApp.');
});
$('#ag-escala-pdf').addEventListener('click', async () => {
  const url = URL.createObjectURL(await imagemEscala());
  $('#impressao').innerHTML = `<img src="${url}" alt="Escala">`;
  await new Promise(ok => { const i = $('#impressao img'); i.complete ? ok() : i.onload = ok; });
  document.title = `Escala ${MESES[agMes]} ${agAno} - CNC Church`;
  window.print();
  document.title = 'CNC Church | Cadastro de Membros';
});

/* ---------- formulário do compromisso ---------- */
const agForm = $('#ag-form');
$('#ag-escala-campos').innerHTML = FUNCOES.map((f, i) => `<div class="fc-campo"><label for="ag-f${i}">${f}</label>
  <input type="text" id="ag-f${i}" data-funcao="${f}" list="ag-nomes" autocomplete="off" placeholder="Nome"></div>`).join('');
function atualizarCancelado() {
  const c = $('#ag-cancelado').checked;
  $$('#ag-escala-campos input').forEach(i => i.disabled = c);
}
$('#ag-cancelado').addEventListener('change', atualizarCancelado);
function abrirCompromisso(c = {}) {
  if (!agendaOk) { aviso('Para guardar compromissos, atualize o script da planilha (veja o README).', true); return; }
  agForm.reset();
  for (const el of agForm.elements) if (el.name && el.type !== 'checkbox') el.value = c[el.name] ?? '';
  if (!c.tipo) $('#ag-tipo').value = c.tipoPadrao || 'Culto';
  $('#ag-cancelado').checked = cancelado(c);
  const e = lerEscala(c);
  $$('#ag-escala-campos input').forEach(i => i.value = e[i.dataset.funcao] || '');
  atualizarCancelado();
  $('#ag-nomes').innerHTML = ordenados().map(r => `<option value="${esc(r.nome)}">`).join('');
  $('#ag-form-tit').textContent = c.id ? 'Editar compromisso' : 'Novo compromisso';
  $('#ag-excluir').style.display = c.id ? '' : 'none';
  $('#ag-compartilhar').style.display = c.id ? '' : 'none';
  if (c.id) $('#ag-compartilhar').href = 'https://wa.me/?text=' + encodeURIComponent(textoCompromisso(c));
  $('#ag-confirmar').hidden = true;
  $('#ag-veu').classList.add('ver');
  setTimeout(() => $('#ag-titulo').focus(), 50);
}
const fecharCompromisso = () => $('#ag-veu').classList.remove('ver');
$('#ag-fechar').addEventListener('click', fecharCompromisso);
$('#ag-cancelar').addEventListener('click', fecharCompromisso);
$('#ag-veu').addEventListener('click', e => { if (e.target.id === 'ag-veu') fecharCompromisso(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('#ag-veu').classList.contains('ver')) fecharCompromisso(); });
agForm.addEventListener('submit', async e => {
  e.preventDefault();
  const d = Object.fromEntries(new FormData(agForm));
  d.titulo = (d.titulo || '').trim().replace(/\s+/g, ' ');
  if (!d.titulo) { aviso('Preencha o título do compromisso.', true); $('#ag-titulo').focus(); return; }
  if (!dataDe(d.data)) { aviso('Escolha a data do compromisso.', true); $('#ag-data').focus(); return; }
  if (d.inicio && d.fim && d.fim < d.inicio) { aviso('O término precisa ser depois do início.', true); $('#ag-fim').focus(); return; }
  d.cancelado = $('#ag-cancelado').checked ? 'Sim' : '';
  const esc_ = {}; $$('#ag-escala-campos input').forEach(i => { const v = i.value.trim().replace(/\s+/g, ' '); if (v) esc_[i.dataset.funcao] = v; });
  d.escala = Object.keys(esc_).length ? JSON.stringify(esc_) : '';
  const anterior = agenda.find(c => c.id === d.id) || {};
  const c = {...anterior, ...d}; if (!c.id) delete c.id;
  const btn = $('#ag-salvar'); carregando(btn, true);
  try {
    const salvo = await salvarCompromisso(c);
    fecharCompromisso(); aviso(d.id ? 'Compromisso atualizado!' : 'Compromisso salvo na agenda!');
    const dt = dataDe(salvo.data); agAno = dt.getFullYear(); agMes = dt.getMonth();
    desenharAgenda(); desenharProximos();
  } catch (err) { aviso('Não foi possível salvar: ' + err.message, true); }
  finally { carregando(btn, false); }
});
$('#ag-excluir').addEventListener('click', () => { $('#ag-confirmar').hidden = false; });
$('#ag-excluir-nao').addEventListener('click', () => { $('#ag-confirmar').hidden = true; });
$('#ag-excluir-sim').addEventListener('click', async () => {
  const btn = $('#ag-excluir-sim'); carregando(btn, true);
  try { await excluirCompromisso(agForm.id.value); fecharCompromisso(); aviso('Compromisso excluído.'); desenharAgenda(); desenharProximos(); }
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
$('#ag-escala-novo').addEventListener('click', () => abrirCompromisso({tipoPadrao: 'Culto', titulo: 'Culto'}));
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

/* ---------- início ---------- */
if (sessao()) abrirApp();
})();
