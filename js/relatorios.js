/**
 * relatorio.js
 * Relatório agrupado por procedimento no período selecionado,
 * sem separação por dias e com linha totalizadora ao final.
 * Depende de: helpers, state.
 */

import { escapeHtml } from "./helpers.js";
import { state } from "./state.js";

function parseDataChave(chave) {
  if (!chave || typeof chave !== "string") return null;
  const m = chave.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const ano = Number(m[1]);
  const mes = Number(m[2]) - 1;
  const dia = Number(m[3]);
  const d = new Date(ano, mes, dia);
  if (d.getFullYear() !== ano || d.getMonth() !== mes || d.getDate() !== dia) return null;
  return d;
}

function normalizarDataLimite(valor) {
  if (!valor) return null;
  if (valor instanceof Date) {
    if (isNaN(valor.getTime())) return null;
    return new Date(valor.getFullYear(), valor.getMonth(), valor.getDate());
  }
  if (typeof valor === "string") {
    const limpa = valor.trim().slice(0, 10);
    return parseDataChave(limpa);
  }
  return null;
}

function resolverNomeProcedimento(item) {
  if (!item || typeof item !== "object") return "Procedimento";
  const direto = item.procedimento || item.servico || item.tipoNome || item.nomeTipo || item.tipo;
  if (typeof direto === "string" && direto.trim() !== "") return direto.trim();
  if (direto && typeof direto === "object") {
    const nObj = direto.nome || direto.titulo || direto.label;
    if (typeof nObj === "string" && nObj.trim() !== "") return nObj.trim();
  }
  const idRef = item.tipoId || item.servicoId || item.procedimentoId;
  if (idRef && Array.isArray(state.tipos)) {
    const achado = state.tipos.find(t => t && (t.id === idRef || t.codigo === idRef));
    if (achado && typeof achado.nome === "string" && achado.nome.trim() !== "") return achado.nome.trim();
  }
  return "Procedimento";
}

function resolverValorItem(item) {
  if (!item || typeof item !== "object") return 0;
  const candidatos = [
    item.valor,
    item.preco,
    item.valorTotal,
    item.valor_total,
    item.total
  ];
  for (const v of candidatos) {
    if (typeof v === "number" && isFinite(v)) return v;
    if (typeof v === "string" && v.trim() !== "") {
      const limpo = v.replace(/[^\d,.-]/g, "").replace(",", ".");
      const num = Number(limpo);
      if (isFinite(num)) return num;
    }
  }
  const idRef = item.tipoId || item.servicoId || item.procedimentoId;
  if (idRef && Array.isArray(state.tipos)) {
    const achado = state.tipos.find(t => t && (t.id === idRef || t.codigo === idRef));
    if (achado && typeof achado.preco === "number" && isFinite(achado.preco)) return achado.preco;
    if (achado && typeof achado.valor === "number" && isFinite(achado.valor)) return achado.valor;
  }
  return 0;
}

function resolverQuantidadeItem(item) {
  if (!item || typeof item !== "object") return 1;
  if (typeof item.quantidade === "number" && isFinite(item.quantidade) && item.quantidade > 0) {
    return item.quantidade;
  }
  if (typeof item.qtd === "number" && isFinite(item.qtd) && item.qtd > 0) {
    return item.qtd;
  }
  return 1;
}

const EVENTOS_PESSOAIS_SEM_VALOR = new Set([
  "medico",
  "médico",
  "lazer",
  "volei",
  "vôlei",
  "tomar ferro",
  "ferro",
  "bloqueio",
  "pessoal"
]);

function resolverDuracaoItem(item) {
  if (!item || typeof item !== "object") return 0;
  const d1 = typeof item.duracao === "number" && isFinite(item.duracao) ? item.duracao : Number(String(item.duracao || "").replace(",", "."));
  const d2 = typeof item.duracao2 === "number" && isFinite(item.duracao2) ? item.duracao2 : Number(String(item.duracao2 || "").replace(",", "."));
  const n1 = isFinite(d1) && d1 > 0 ? d1 : 0;
  const n2 = isFinite(d2) && d2 > 0 ? d2 : 0;
  if (n1 > 0 || n2 > 0) return n1 + n2;
  const idRef = item.tipoId || item.servicoId || item.procedimentoId;
  if (idRef && Array.isArray(state.tipos)) {
    const achado = state.tipos.find(t => t && (t.id === idRef || t.codigo === idRef));
    if (achado) {
      const dt = Number(achado.duracao);
      if (isFinite(dt) && dt > 0) return dt;
    }
  }
  return 0;
}

function deveIgnorarItemRelatorio(item, nomeProc, valor) {
  if (!item || typeof item !== "object") return true;
  const duracao = resolverDuracaoItem(item);
  const texto = [nomeProc, item.cliente, item.obs].filter(v => typeof v === "string").join(" ").toLowerCase();
  let ehEventoConhecido = false;
  for (const termo of EVENTOS_PESSOAIS_SEM_VALOR) {
    if (texto.includes(termo)) {
      ehEventoConhecido = true;
      break;
    }
  }
  if (ehEventoConhecido && valor <= 0) return true;
  if (valor <= 0 && duracao <= 0) return true;
  return false;
}

export function formatarMoedaBR(valor) {
  const num = typeof valor === "number" && isFinite(valor) ? valor : 0;
  return "R$: " + num.toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

export function gerarRelatorioPorProcedimento(dataInicio, dataFim) {
  const inicio = normalizarDataLimite(dataInicio);
  const fim = normalizarDataLimite(dataFim);
  const agenda = (state && state.agenda && typeof state.agenda === "object") ? state.agenda : {};

  const mapa = new Map();
  let totalProcedimentos = 0;
  let totalValores = 0;

  Object.keys(agenda).forEach(chaveDia => {
    const dtDia = parseDataChave(chaveDia);
    if (!dtDia) return;
    if (inicio && dtDia < inicio) return;
    if (fim && dtDia > fim) return;

    const listaDia = Array.isArray(agenda[chaveDia]) ? agenda[chaveDia] : [];
    listaDia.forEach(item => {
      if (!item || typeof item !== "object") return;
      const nomeProc = resolverNomeProcedimento(item);
      const chaveProc = nomeProc.toLowerCase();
      const qtd = resolverQuantidadeItem(item);
      const valor = resolverValorItem(item);
      if (deveIgnorarItemRelatorio(item, nomeProc, valor)) return;

      if (!mapa.has(chaveProc)) {
        mapa.set(chaveProc, {
          procedimento: nomeProc,
          qtd: 0,
          valor: 0
        });
      }
      const linha = mapa.get(chaveProc);
      linha.qtd += qtd;
      linha.valor += valor;

      totalProcedimentos += qtd;
      totalValores += valor;
    });
  });

  const itens = Array.from(mapa.values()).sort((a, b) =>
    a.procedimento.localeCompare(b.procedimento, "pt-BR", { sensitivity: "base" })
  );

  return {
    itens,
    totalProcedimentos,
    totalValores
  };
}

function encontrarInputsPeriodo() {
  const inicioEl = document.getElementById("relatorioDataInicio")
    || document.getElementById("relDataInicio")
    || document.getElementById("dataInicioRelatorio")
    || document.getElementById("relatorioInicio")
    || document.querySelector('input[type="date"][id*="inicio" i], input[type="date"][id*="Inicio" i]');

  const fimEl = document.getElementById("relatorioDataFim")
    || document.getElementById("relDataFim")
    || document.getElementById("dataFimRelatorio")
    || document.getElementById("relatorioFim")
    || document.querySelector('input[type="date"][id*="fim" i], input[type="date"][id*="Fim" i]');

  return { inicioEl, fimEl };
}

function encontrarContainersResultado() {
  const ids = [
    "relatorioResultado",
    "relatorioConteudo",
    "relatorioSaida",
    "relatorioPreview",
    "relatorioBody",
    "relatorioLista",
    "resultadoRelatorio",
    "conteudoRelatorio",
    "relatorioResultadoAuto"
  ];
  const encontrados = [];
  ids.forEach(id => {
    const el = document.getElementById(id);
    if (el && !encontrados.includes(el)) encontrados.push(el);
  });
  return encontrados;
}

function limparRelatorioAnterior() {
  encontrarContainersResultado().forEach(el => {
    el.innerHTML = "";
  });
}

function encontrarContainerResultado() {
  const existentes = encontrarContainersResultado();
  if (existentes.length > 0) return existentes[0];

  const modal = document.getElementById("overlayRelatorio")
    || document.getElementById("modalRelatorio")
    || document.getElementById("overlayRelatorios")
    || document.getElementById("modalRelatorios")
    || document.querySelector('[id*="relator" i].overlay, [id*="relator" i].modal, [class*="relator" i].overlay, [class*="relator" i].modal');

  if (modal) {
    let box = modal.querySelector("#relatorioResultadoAuto");
    if (!box) {
      box = document.createElement("div");
      box.id = "relatorioResultadoAuto";
      box.className = "relatorio-resultado-auto";
      box.style.marginTop = "12px";
      box.style.maxHeight = "260px";
      box.style.overflowY = "auto";
      const footer = modal.querySelector(".modal-footer, .overlay-footer, .acoes, .botoes")
        || modal.querySelector("button")?.parentElement;
      if (footer && footer.parentElement) {
        footer.parentElement.insertBefore(box, footer);
      } else {
        modal.appendChild(box);
      }
    }
    return box;
  }

  return null;
}

function montarTabelaHtml(relatorio) {
  if (!relatorio.itens.length) {
    return '<div class="relatorio-vazio" style="padding:10px;opacity:.85;">Nenhum procedimento encontrado no período selecionado.</div>';
  }

  const linhasHtml = relatorio.itens.map(item =>
    "<tr>" +
      '<td class="rel-proc" style="text-align:left;padding:6px 8px;border-bottom:1px solid rgba(255,255,255,.08);">' + escapeHtml(item.procedimento) + "</td>" +
      '<td class="rel-qtd" style="text-align:right;padding:6px 8px;border-bottom:1px solid rgba(255,255,255,.08);">' + escapeHtml(String(item.qtd)) + "</td>" +
      '<td class="rel-valor" style="text-align:right;padding:6px 8px;border-bottom:1px solid rgba(255,255,255,.08);">' + escapeHtml(formatarMoedaBR(item.valor)) + "</td>" +
    "</tr>"
  ).join("");

  const totalHtml =
    '<tr class="relatorio-total">' +
      '<td class="rel-proc" style="text-align:left;padding:8px;border-top:2px solid rgba(255,255,255,.22);"><strong>Total</strong></td>' +
      '<td class="rel-qtd" style="text-align:right;padding:8px;border-top:2px solid rgba(255,255,255,.22);"><strong>' + escapeHtml(String(relatorio.totalProcedimentos)) + "</strong></td>" +
      '<td class="rel-valor" style="text-align:right;padding:8px;border-top:2px solid rgba(255,255,255,.22);"><strong>' + escapeHtml(formatarMoedaBR(relatorio.totalValores)) + "</strong></td>" +
    "</tr>";

  return (
    '<table class="relatorio-tabela" style="width:100%;border-collapse:collapse;margin-top:8px;">' +
      "<thead>" +
        "<tr>" +
          '<th style="text-align:left;padding:6px 8px;border-bottom:1px solid rgba(255,255,255,.16);">procedimento</th>' +
          '<th style="text-align:right;padding:6px 8px;border-bottom:1px solid rgba(255,255,255,.16);">qtd</th>' +
          '<th style="text-align:right;padding:6px 8px;border-bottom:1px solid rgba(255,255,255,.16);">valor</th>' +
        "</tr>" +
      "</thead>" +
      "<tbody>" +
        linhasHtml +
        totalHtml +
      "</tbody>" +
    "</table>"
  );
}

function renderizarNoContainerSeExistir(relatorio, containerId) {
  const alvo = containerId ? document.getElementById(containerId) : encontrarContainerResultado();
  if (!alvo) return false;
  alvo.innerHTML = montarTabelaHtml(relatorio);
  return true;
}

export function gerarRelatorioPorPeriodo(inicioOrOpts, fimArg) {
  let inicio = inicioOrOpts;
  let fim = fimArg;

  if (inicioOrOpts && typeof inicioOrOpts === "object" && !(inicioOrOpts instanceof Date)) {
    inicio = inicioOrOpts.dataInicio ?? inicioOrOpts.inicio ?? null;
    fim = inicioOrOpts.dataFim ?? inicioOrOpts.fim ?? fimArg;
  }

  if (!inicio || !fim) {
    const inputs = encontrarInputsPeriodo();
    if (!inicio && inputs.inicioEl) inicio = inputs.inicioEl.value;
    if (!fim && inputs.fimEl) fim = inputs.fimEl.value;
  }

  const relatorio = gerarRelatorioPorProcedimento(inicio, fim);
  renderizarNoContainerSeExistir(relatorio);
  return relatorio;
}

export function renderizarRelatorioProcedimentos(dataInicio, dataFim, containerId) {
  const relatorio = gerarRelatorioPorProcedimento(dataInicio, dataFim);
  renderizarNoContainerSeExistir(relatorio, containerId);
  return relatorio;
}

function formatarDataInputISO(d) {
  const ano = d.getFullYear();
  const mes = String(d.getMonth() + 1).padStart(2, "0");
  const dia = String(d.getDate()).padStart(2, "0");
  return ano + "-" + mes + "-" + dia;
}

function encontrarBotaoGerarRelatorio() {
  const porId = document.getElementById("btnGerarRelatorio")
    || document.getElementById("relatorioBtnGerar")
    || document.getElementById("gerarRelatorioBtn")
    || document.getElementById("confirmarRelatorio");
  if (porId) return porId;

  const botoes = Array.from(document.querySelectorAll("button"));
  return botoes.find(btn => {
    const txt = (btn.textContent || "").trim().toLowerCase();
    return txt.includes("gerar relatório") || txt.includes("gerar relatorio");
  }) || null;
}

function vincularCliqueBotaoGerar() {
  const btn = encontrarBotaoGerarRelatorio();
  if (!btn || btn.dataset.relatorioBound === "1") return;
  btn.dataset.relatorioBound = "1";

  btn.addEventListener("click", () => {
    const { inicioEl, fimEl } = encontrarInputsPeriodo();
    const inicioVal = inicioEl ? inicioEl.value : null;
    const fimVal = fimEl ? fimEl.value : null;
    const relatorio = gerarRelatorioPorPeriodo(inicioVal, fimVal);
    renderizarNoContainerSeExistir(relatorio);
  });
}

function obterAnoMesReferencia(inputInicio, inputFim) {
  const hoje = new Date();
  const dtBase = normalizarDataLimite(inputInicio && inputInicio.value)
    || normalizarDataLimite(inputFim && inputFim.value)
    || new Date(hoje.getFullYear(), hoje.getMonth(), 1);
  return { ano: dtBase.getFullYear(), mes: dtBase.getMonth() };
}

function aplicarMesNoPeriodo(ano, mes, limparResultado) {
  const { inicioEl: inputInicio, fimEl: inputFim } = encontrarInputsPeriodo();
  const primeiroDiaMes = new Date(ano, mes, 1);
  const ultimoDiaMes = new Date(ano, mes + 1, 0);

  if (inputInicio) {
    inputInicio.value = formatarDataInputISO(primeiroDiaMes);
  }
  if (inputFim) {
    inputFim.value = formatarDataInputISO(ultimoDiaMes);
  }

  atualizarLabelMesRelatorio(ano, mes);

  if (limparResultado) {
    limparRelatorioAnterior();
  }
}

function atualizarLabelMesRelatorio(ano, mes) {
  const lbl = document.getElementById("relatorioMesLabel");
  if (!lbl) return;
  const dt = new Date(ano, mes, 1);
  const nomesMeses = [
    "janeiro", "fevereiro", "março", "abril", "maio", "junho",
    "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"
  ];
  const mIdx = dt.getMonth();
  lbl.textContent = (nomesMeses[mIdx] || "") + " " + dt.getFullYear();
}

function encontrarModalRelatorios() {
  return document.getElementById("overlayRelatorio")
    || document.getElementById("modalRelatorio")
    || document.getElementById("overlayRelatorios")
    || document.getElementById("modalRelatorios")
    || document.querySelector('[id*="relator" i].overlay, [id*="relator" i].modal, [class*="relator" i].overlay, [class*="relator" i].modal');
}

function garantirControlesMesNoModal(inputInicio, inputFim) {
  const modal = encontrarModalRelatorios();
  if (!modal) return;

  let barraMes = modal.querySelector("#relatorioNavegacaoMes");
  if (!barraMes) {
    barraMes = document.createElement("div");
    barraMes.id = "relatorioNavegacaoMes";
    barraMes.className = "relatorio-nav-mes";
    barraMes.style.display = "inline-flex";
    barraMes.style.alignItems = "center";
    barraMes.style.gap = "6px";
    barraMes.style.marginLeft = "auto";

    const btnPrev = document.createElement("button");
    btnPrev.type = "button";
    btnPrev.id = "btnRelatorioMesAnterior";
    btnPrev.className = "relatorio-btn-mes";
    btnPrev.setAttribute("aria-label", "Mês anterior");
    btnPrev.title = "Mês anterior";
    btnPrev.textContent = "‹";
    btnPrev.style.padding = "2px 8px";
    btnPrev.style.borderRadius = "6px";
    btnPrev.style.cursor = "pointer";

    const lblMes = document.createElement("span");
    lblMes.id = "relatorioMesLabel";
    lblMes.className = "relatorio-mes-label";
    lblMes.style.fontSize = "12px";
    lblMes.style.fontWeight = "600";
    lblMes.style.textTransform = "capitalize";
    lblMes.style.minWidth = "88px";
    lblMes.style.textAlign = "center";

    const btnNext = document.createElement("button");
    btnNext.type = "button";
    btnNext.id = "btnRelatorioProximoMes";
    btnNext.className = "relatorio-btn-mes";
    btnNext.setAttribute("aria-label", "Próximo mês");
    btnNext.title = "Próximo mês";
    btnNext.textContent = "›";
    btnNext.style.padding = "2px 8px";
    btnNext.style.borderRadius = "6px";
    btnNext.style.cursor = "pointer";

    const mudarMes = (delta) => {
      const { inicioEl: ini, fimEl: fim } = encontrarInputsPeriodo();
      const ref = obterAnoMesReferencia(ini, fim);
      const alvo = new Date(ref.ano, ref.mes + delta, 1);
      aplicarMesNoPeriodo(alvo.getFullYear(), alvo.getMonth(), true);
    };

    btnPrev.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      mudarMes(-1);
    });

    btnNext.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      mudarMes(1);
    });

    barraMes.appendChild(btnPrev);
    barraMes.appendChild(lblMes);
    barraMes.appendChild(btnNext);

    barraMes.style.display = "flex";
    barraMes.style.alignItems = "center";
    barraMes.style.justifyContent = "space-between";
    barraMes.style.width = "100%";
    barraMes.style.maxWidth = "100%";
    barraMes.style.boxSizing = "border-box";
    barraMes.style.marginLeft = "0";
    barraMes.style.marginTop = "10px";

    const anchorInput = inputInicio || inputFim;
    const grupoDatas = anchorInput
      ? (anchorInput.closest(".row, .grid, .campos, .datas, .periodo-datas, .form-row, .inputs")
         || anchorInput.parentElement?.parentElement
         || anchorInput.parentElement)
      : null;

    if (grupoDatas && grupoDatas.parentElement) {
      // Coloca logo abaixo dos campos Data Inicial e Data Final, dentro do contêiner sem estourar a largura
      if (grupoDatas.nextSibling) {
        grupoDatas.parentElement.insertBefore(barraMes, grupoDatas.nextSibling);
      } else {
        grupoDatas.parentElement.appendChild(barraMes);
      }
    } else {
      const blocoPeriodo = anchorInput
        ? (anchorInput.closest('[class*="periodo" i], [id*="periodo" i], .card, .box, .secao, .section, form, fieldset')
           || anchorInput.parentElement)
        : null;
      if (blocoPeriodo) {
        blocoPeriodo.appendChild(barraMes);
      } else {
        modal.insertBefore(barraMes, modal.firstChild);
      }
    }
  }

  const refAtual = obterAnoMesReferencia(inputInicio, inputFim);
  atualizarLabelMesRelatorio(refAtual.ano, refAtual.mes);
}

export function prepararModalRelatorios() {
  limparRelatorioAnterior();

  const { inicioEl: inputInicio, fimEl: inputFim } = encontrarInputsPeriodo();

  const hoje = new Date();
  const primeiroDiaMes = new Date(hoje.getFullYear(), hoje.getMonth(), 1);
  const ultimoDiaMes = new Date(hoje.getFullYear(), hoje.getMonth() + 1, 0);

  if (inputInicio) {
    inputInicio.value = formatarDataInputISO(primeiroDiaMes);
  }
  if (inputFim) {
    inputFim.value = formatarDataInputISO(ultimoDiaMes);
  }

  garantirControlesMesNoModal(inputInicio, inputFim);
  vincularCliqueBotaoGerar();
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", vincularCliqueBotaoGerar, { once: true });
  } else {
    vincularCliqueBotaoGerar();
  }
}
