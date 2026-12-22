import { api } from "../api.js";
import { esc, fmtAgo, kpi, num, barChart, emptyState } from "../ui.js";
import { state } from "./store.js";
import { togglesHTML } from "./sections.js";
import { reason } from "./labels.js";

const percent = value => value === null || value === undefined ? "Sem dados" : `${value.toLocaleString("pt-BR")}%`;
const dayLabel = day => day.split("-").reverse().slice(0, 2).join("/");

function statusOf(data) {
  if (!data.active) return ["Pausado", "bad"];
  if (data.run?.error) return ["Com erro", "bad"];
  if (!data.run?.finishedAt) return ["Aguardando a primeira execução", ""];
  return ["Funcionando", "good"];
}

function shareRows(entries) {
  const max = Math.max(...entries.map(entry => entry[1]), 1);
  return entries.map(([label, value, text]) => `
    <div class="algo-share">
      <span>${esc(label)}</span>
      <div class="algo-share-bar"><i style="width:${value / max * 100}%"></i></div>
      <b>${esc(text)}</b>
    </div>`).join("");
}

function groupTable(title, group, labels, columns) {
  const rows = Object.keys(labels).filter(key => group[key]);
  if (!rows.length) return "";
  return `
    <div class="card">
      <div class="card-title">${esc(title)}</div>
      <div class="algo-table-wrap"><table class="algo-table">
        <thead><tr><th></th>${columns.map(column => `<th>${esc(column[1])}</th>`).join("")}</tr></thead>
        <tbody>${rows.map(key => `<tr><td>${esc(labels[key])}</td>${columns.map(column => `<td>${num(group[key][column[0]] || 0)}</td>`).join("")}</tr>`).join("")}</tbody>
      </table></div>
    </div>`;
}

export async function renderOverview(container, force = false) {
  const data = await api.algorithm({ action: "overview", force });
  const { today, period, rates, run } = data;
  const [status, tone] = statusOf(data);
  const factors = Object.entries(data.factors).sort((a, b) => b[1] - a[1]);
  const outcomes = Object.entries(run?.outcomes || {}).sort((a, b) => b[1] - a[1]);

  container.innerHTML = `
    <div class="card algo-status ${tone}">
      <div><strong>${esc(status)}</strong><span>${data.version ? `Versão ${data.version} publicada` : "Usando a configuração padrão"}</span></div>
      <span>${run?.finishedAt ? `Última execução ${esc(fmtAgo(run.finishedAt))}` : ""}</span>
    </div>
    <div class="kpi-grid">
      ${kpi("Recomendações hoje", num(today.generated))}
      ${kpi("Notificações hoje", num(today.sent), { sub: today.failed ? `${num(today.failed)} falharam` : "" })}
      ${kpi("Pessoas alcançadas hoje", num(today.reached))}
      ${kpi("Pendentes", num(data.pending), { sub: `${num(data.queue)} pessoas na fila` })}
    </div>
    <div class="section-label">Últimos ${data.days} dias</div>
    <div class="kpi-grid">
      ${kpi("Taxa de abertura", percent(rates.open), { sub: `${num(period.clicked)} de ${num(period.sent)} avisos` })}
      ${kpi("Taxa de interação", percent(rates.interaction), { sub: `${num(period.acted)} de ${num(period.shown)} vistas` })}
      ${kpi("Taxa de rejeição", percent(rates.rejection), { sub: "Ignoradas e dispensadas" })}
      ${kpi("Pessoas reativadas", num(period.reactivated), { sub: "Voltaram após um aviso" })}
    </div>
    <div class="card"><div class="card-title">Notificações por dia</div><div class="chart" data-chart="sent"></div></div>
    <div class="card"><div class="card-title">Recomendações por dia</div><div class="chart" data-chart="generated"></div></div>
    <div class="card algo-card">
      <div class="card-title">Controles gerais</div>
      <p class="hint">As mudanças entram no rascunho e só valem depois de publicar.</p>
      <div data-toggles>${state.ready ? togglesHTML() : ""}</div>
    </div>
    <div class="card">
      <div class="card-title">Critérios que mais pesaram nos avisos</div>
      ${factors.length
        ? shareRows(factors.map(([key, value]) => [state.labels.factors?.[key] || key, value, percent(value)]))
        : emptyState("Ainda sem dados", "Aparece depois dos primeiros avisos enviados.")}
    </div>
    ${groupTable("Resultado por fonte", data.sources, state.labels.sources || {}, [["shown", "Vistas"], ["liked", "Curtidas"], ["commented", "Comentários"]])}
    ${groupTable("Resultado por categoria", data.categories, state.labels.categories || {}, [["sent", "Enviadas"], ["delivered", "Entregues"], ["viewed", "Vistas"], ["clicked", "Abertas"], ["ignored", "Ignoradas"]])}
    ${outcomes.length ? `<div class="card"><div class="card-title">Última execução, ${num(run.evaluated)} pessoas avaliadas</div>${shareRows(outcomes.map(([key, value]) => [reason(key), value, num(value)]))}</div>` : ""}`;

  container.querySelectorAll("[data-chart]").forEach(chart => {
    const points = data.series.map(day => ({ ...day, label: dayLabel(day.day) }));
    barChart(chart, points, { value: chart.dataset.chart, first: points[0].label, last: "hoje" });
  });
}
