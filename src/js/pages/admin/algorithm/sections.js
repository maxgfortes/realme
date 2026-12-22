import { esc } from "../ui.js";
import { state } from "./store.js";
import { control, groupCard, pathsOf, sourceCard } from "./controls.js";

function weightShares() {
  const keys = Object.keys(state.labels.factors);
  const active = key => state.values[`weights.${key}.enabled`] ? state.values[`weights.${key}.value`] : 0;
  const total = keys.reduce((sum, key) => sum + active(key), 0);
  return keys.map(key => ({ key, label: state.labels.factors[key], share: total ? active(key) / total * 100 : 0 }));
}

export function sharesHTML() {
  return weightShares().map(item => `
    <div class="algo-share ${item.share ? "" : "off"}">
      <span>${esc(item.label)}</span>
      <div class="algo-share-bar"><i style="width:${item.share}%"></i></div>
      <b>${item.share.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%</b>
    </div>`).join("");
}

export const sections = {
  weights: () => `
    <div class="card algo-card">
      <div class="card-title">Influência final de cada critério</div>
      <p class="hint">Os pesos são convertidos para somar 100%, então você pode usar qualquer combinação.</p>
      <div data-shares>${sharesHTML()}</div>
    </div>
    ${Object.entries(state.labels.factors).map(([key, label]) => sourceCard(label, `weights.${key}`)).join("")}
    ${groupCard("Cálculo da pontuação", pathsOf("scoring"))}
    ${groupCard("Aprendizado com o comportamento", pathsOf("signals"))}`,

  sources: () => `
    ${groupCard("Espaço no feed", pathsOf("feed"), { note: "As partes são ajustadas para somar 100%. O que sobra de uma fonte é preenchido pelas outras." })}
    <div class="section-label">Fontes das publicações</div>
    ${Object.entries(state.labels.sources).map(([key, label]) => sourceCard(label, `sources.${key}`)).join("")}`,

  notifications: () => `
    ${groupCard("Frequência e prioridade", pathsOf("notifications"))}
    ${groupCard("Limite por categoria", pathsOf("categories"))}`,

  inactivity: () => `
    ${groupCard("Reativação", ["general.reactivation", ...pathsOf("inactivity")])}
    <div class="section-label">Faixas de ausência</div>
    ${Object.entries(state.labels.ranges).map(([key, label]) => sourceCard(label, `inactivity.${key}`)).join("")}`,

  diversity: () => groupCard("Diversidade e frequência", pathsOf("diversity"), { note: "Estes limites são aplicados depois da pontuação e não mudam os pesos." }),

  search: () => `
    ${groupCard("Regras da busca", pathsOf("search"))}
    <div class="section-label">Critérios de semelhança</div>
    ${Object.entries(state.labels.searchFields).map(([key, label]) => sourceCard(label, `search.fields.${key}`)).join("")}`
};

export const togglesHTML = () => [
  "general.recommendations", "general.notifications", "general.reactivation",
  "sources.fof.enabled", "sources.popular.enabled", "general.personalization"
].map(control).join("");
