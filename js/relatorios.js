/**
 * relatorios.js — Módulo ES de relatórios por período
 * Depende de: constants, helpers, state.
 */

import { MONTHS } from "./constants.js";
import { escapeHtml, formatDateBR, formatBRL, todayKey } from "./helpers.js";
import { state } from "./state.js";

function resolverTipo(tipoId) {
  if (!tipoId || !Array.isArray(state.tipos)) return null;
  return state.tipos.find(t => t && t.id === tipoId) || null;
}

function resolverNomeTipo(tipoId) {
  const t = resolverTipo(tipoId);
  return t && t.nome ? String(t.nome) : "Sem tipo";
}

function resolverValorItem(ag, isCliente2) {
  if (!ag || typeof ag !== "object") return 0;

  // Quando há atendimento a domicílio, pega o valor indicado no agendamento
  // (com fallback seguro para taxa/preço caso o agendamento não tenha valor explícito)
  if (ag.domicilio) {
    if (isCliente2) return 0;
    const candidatosAgendamento = [
      ag.valorDomicilio,
      ag.precoDomicilio,
      ag.valor,
      ag.preco
    ];
    for (const cand of candidatosAgendamento) {
      if (cand !== undefined && cand !== null && cand !== "") {
        const num = Number(cand);
        if (isFinite(num) && num >= 0) return num;
      }
    }
    const t = resolverTipo(ag.tipoId);
    const base = (t && typeof t.preco === "number" && isFinite(t.preco)) ? t.preco : 0;
    const taxa = (state.configDomicilio && typeof state.configDomicilio.taxa === "number" && isFinite(state.configDomicilio.taxa))
      ? state.configDomicilio.taxa
      : 0;
    return base + taxa;
  }

  const tipoId = isCliente2 ? ag.tipoId2 : ag.tipoId;
  const t = resolverTipo(tipoId);
  const preco = (t && typeof t.preco === "number" && isFinite(t.preco)) ? t.preco : Number(t && t.preco);
  return isFinite(preco) && preco >= 0 ? preco : 0;
}

function listarDatasNoPeriodo(dataInicio, dataFim) {
  if (!state.agenda || typeof state.agenda !== "object") return [];
  return Object.keys(state.agenda)
    .filter(key => typeof key === "string" && key >= dataInicio && key <= dataFim)
    .sort();
}

export function prepararModalRelatorios() {
  const inpIni = document.getElementById("relDataInicio");
  const inpFim = document.getElementById("relDataFim");
  const wrap = document.getElementById("relResultadoWrap");

  const hoje = todayKey();
  const y = state.viewYear || Number(hoje.slice(0, 4));
  const m = (typeof state.viewMonth === "number" && !isNaN(state.viewMonth))
    ? state.viewMonth
    : (Number(hoje.slice(5, 7)) - 1);

  const primeiroDia = `${y}-${String(m + 1).padStart(2, "0")}-01`;
  const ultimoDiaNum = new Date(y, m + 1, 0).getDate();
  const ultimoDia = `${y}-${String(m + 1).padStart(2, "0")}-${String(ultimoDiaNum).padStart(2, "0")}`;

  if (inpIni && !inpIni.value) inpIni.value = primeiroDia;
  if (inpFim && !inpFim.value) inpFim.value = ultimoDia;

  if (wrap) {
    wrap.innerHTML = '<div class="empty-msg">Escolha o período e os campos desejados, depois toque em Gerar relatório.</div>';
  }
}

export function gerarRelatorioPorPeriodo() {
  const inpIni = document.getElementById("relDataInicio");
  const inpFim = document.getElementById("relDataFim");
  const chkCliente = document.getElementById("relCampoCliente");
  const chkProcedimento = document.getElementById("relCampoProcedimento");
  const chkValor = document.getElementById("relCampoValor");
  const wrap = document.getElementById("relResultadoWrap");

  if (!wrap) return;

  const dataInicio = inpIni ? inpIni.value : "";
  const dataFim = inpFim ? inpFim.value : "";

  if (!dataInicio || !dataFim) {
    wrap.innerHTML = '<div class="empty-msg">Selecione a data inicial e a data final.</div>';
    return;
  }

  if (dataInicio > dataFim) {
    wrap.innerHTML = '<div class="empty-msg">A data inicial não pode ser maior que a data final.</div>';
    return;
  }

  const incluirCliente = !!(chkCliente && chkCliente.checked);
  const incluirProcedimento = !!(chkProcedimento && chkProcedimento.checked);
  const incluirValor = !!(chkValor && chkValor.checked);

  if (!incluirCliente && !incluirProcedimento && !incluirValor) {
    wrap.innerHTML = '<div class="empty-msg">Marque pelo menos uma opção: Clientes, Procedimento ou Valor do procedimento.</div>';
    return;
  }

  const datas = listarDatasNoPeriodo(dataInicio, dataFim);
  const linhas = [];
  let totalAtendimentos = 0;
  let somaValores = 0;

  datas.forEach(key => {
    const ags = Array.isArray(state.agenda[key]) ? state.agenda[key].slice() : [];
    ags.sort((a, b) => (a && a.hora ? a.hora : "99:99").localeCompare(b && b.hora ? b.hora : "99:99"));

    ags.forEach(ag => {
      if (!ag || typeof ag !== "object") return;

      const isDuplo = !!(ag.duplo && !ag.domicilio);
      const valor1 = resolverValorItem(ag, false);

      linhas.push({
        dataKey: key,
        hora: ag.hora || "--:--",
        cliente: (ag.cliente || "").trim() || "(sem nome)",
        procedimento: resolverNomeTipo(ag.tipoId),
        valor: valor1,
        domicilio: !!ag.domicilio
      });
      totalAtendimentos += 1;
      somaValores += valor1;

      if (isDuplo) {
        const valor2 = resolverValorItem(ag, true);
        linhas.push({
          dataKey: key,
          hora: ag.hora || "--:--",
          cliente: (ag.cliente2 || "").trim() || "(sem nome)",
          procedimento: resolverNomeTipo(ag.tipoId2),
          valor: valor2,
          domicilio: false
        });
        totalAtendimentos += 1;
        somaValores += valor2;
      }
    });
  });

  if (linhas.length === 0) {
    wrap.innerHTML =
      '<div class="empty-msg">Nenhum agendamento encontrado de ' +
      escapeHtml(formatDateBR(dataInicio)) +
      ' até ' +
      escapeHtml(formatDateBR(dataFim)) +
      '.</div>';
    return;
  }

  let html = '<div class="rel-resumo-topo">Período: ' +
    escapeHtml(formatDateBR(dataInicio)) + ' até ' + escapeHtml(formatDateBR(dataFim)) +
    ' · ' + totalAtendimentos + (totalAtendimentos === 1 ? ' atendimento' : ' atendimentos') +
    '</div>';

  html += '<div class="rel-lista">';
  linhas.forEach(item => {
    html += '<div class="rel-card">';
    html += '<div class="rel-card-data">' + escapeHtml(formatDateBR(item.dataKey)) +
      ' · ' + escapeHtml(item.hora) +
      (item.domicilio ? ' · 🏠 Domicílio' : '') + '</div>';

    if (incluirCliente) {
      html += '<div class="rel-card-linha"><span class="rel-card-label">Cliente:</span><span>' +
        escapeHtml(item.cliente) + '</span></div>';
    }
    if (incluirProcedimento) {
      html += '<div class="rel-card-linha"><span class="rel-card-label">Procedimento:</span><span>' +
        escapeHtml(item.procedimento) + '</span></div>';
    }
    if (incluirValor) {
      html += '<div class="rel-card-linha"><span class="rel-card-label">Valor:</span><span class="rel-card-valor">' +
        escapeHtml(formatBRL(item.valor)) + '</span></div>';
    }
    html += '</div>';
  });
  html += '</div>';

  html += '<div class="rel-total-box">';
  html += '<div class="rel-total-linha"><span>Total de atendimentos:</span><span class="rel-total-destaque">' +
    totalAtendimentos + '</span></div>';
  if (incluirValor) {
    html += '<div class="rel-total-linha"><span>Somatória dos valores:</span><span class="rel-total-destaque">' +
      escapeHtml(formatBRL(somaValores)) + '</span></div>';
  }
  html += '</div>';

  wrap.innerHTML = html;
}

export function nomeMesRelatorio(idx) {
  return Array.isArray(MONTHS) && MONTHS[idx] ? MONTHS[idx] : "";
}
