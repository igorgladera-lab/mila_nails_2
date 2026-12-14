/**
 * relatorios.js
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

function encontrarContainerResultado() {
  const candidatos = [
    "relatorioResultado",
    "relatorioConteudo",
    "relatorioSaida",
    "relatorioPreview",
    "relatorioBody",
    "relatorioLista",
    "resultadoRelatorio",
    "conteudoRelatorio"
  ];
  for (const id of candidatos) {
    const el = document.getElementById(id);
    if (el) return el;
  }
  return null;
}

function montarTabelaHtml(relatorio) {
  if (!relatorio.itens.length) {
    return '<div class="relatorio-vazio">Nenhum procedimento encontrado no período selecionado.</div>';
  }

  const linhasHtml = relatorio.itens.map(item =>
    "<tr>" +
      '<td class="rel-proc">' + escapeHtml(item.procedimento) + "</td>" +
      '<td class="rel-qtd">' + escapeHtml(String(item.qtd)) + "</td>" +
      '<td class="rel-valor">' + escapeHtml(formatarMoedaBR(item.valor)) + "</td>" +
    "</tr>"
  ).join("");

  const totalHtml =
    '<tr class="relatorio-total">' +
      '<td class="rel-proc"><strong>Total</strong></td>' +
      '<td class="rel-qtd"><strong>' + escapeHtml(String(relatorio.totalProcedimentos)) + "</strong></td>" +
      '<td class="rel-valor"><strong>' + escapeHtml(formatarMoedaBR(relatorio.totalValores)) + "</strong></td>" +
    "</tr>";

  return (
    '<table class="relatorio-tabela" style="width:100%;border-collapse:collapse;margin-top:10px;">' +
      "<thead>" +
        "<tr>" +
          '<th style="text-align:left;padding:6px 8px;">procedimento</th>' +
          '<th style="text-align:right;padding:6px 8px;">qtd</th>' +
          '<th style="text-align:right;padding:6px 8px;">valor</th>' +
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

export function prepararModalRelatorios() {
  const inputInicio = document.getElementById("relatorioDataInicio")
    || document.getElementById("relDataInicio")
    || document.getElementById("dataInicioRelatorio");
  const inputFim = document.getElementById("relatorioDataFim")
    || document.getElementById("relDataFim")
    || document.getElementById("dataFimRelatorio");

  const hoje = new Date();
  const primeiroDiaMes = new Date(hoje.getFullYear(), hoje.getMonth(), 1);
  const ultimoDiaMes = new Date(hoje.getFullYear(), hoje.getMonth() + 1, 0);

  if (inputInicio && !inputInicio.value) {
    inputInicio.value = formatarDataInputISO(primeiroDiaMes);
  }
  if (inputFim && !inputFim.value) {
    inputFim.value = formatarDataInputISO(ultimoDiaMes);
  }

  const inicioVal = inputInicio ? inputInicio.value : formatarDataInputISO(primeiroDiaMes);
  const fimVal = inputFim ? inputFim.value : formatarDataInputISO(ultimoDiaMes);

  renderizarRelatorioProcedimentos(inicioVal, fimVal);
}
