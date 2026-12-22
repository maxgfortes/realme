import { t } from "/src/i18n/i18n.js";
import { filtrosInputs, getFieldKey } from "/src/js/pages/friends/filters-state.js";

const STORAGE_KEY = "friends_priorities_v1";
const LEVELS = ["normal", "high", "required", "low"];
const OPTIONS = {
  high: { importance: "high" },
  required: { importance: "high", required: true },
  low: { importance: "low" }
};

const niveis = ler();
const aoMudar = new Set();

function ler() {
  try {
    const dados = JSON.parse(localStorage.getItem(STORAGE_KEY)) || {};
    return Object.fromEntries(Object.entries(dados).filter(([, nivel]) => LEVELS.includes(nivel)));
  } catch {
    return {};
  }
}

function salvar() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(niveis));
  } catch {
    return;
  }
}

function pintar(botao, campo) {
  const nivel = niveis[campo] || "normal";

  botao.dataset.level = nivel;
  botao.textContent = t(`friends.priority.${nivel}`);
}

function avancar(botao, campo) {
  const atual = LEVELS.indexOf(niveis[campo] || "normal");

  niveis[campo] = LEVELS[(atual + 1) % LEVELS.length];

  salvar();
  pintar(botao, campo);
  aoMudar.forEach(avisar => avisar());
}

export function coletarOpcoes(campos) {
  return Object.fromEntries(
    campos.filter(campo => OPTIONS[niveis[campo]]).map(campo => [campo, OPTIONS[niveis[campo]]])
  );
}

export function onPrioridade(avisar) {
  aoMudar.add(avisar);
}

filtrosInputs.forEach(input => {
  const campo = getFieldKey(input);
  const rotulo = input.previousElementSibling;

  if (!campo || !rotulo) return;

  const linha = document.createElement("div");
  const botao = document.createElement("button");

  linha.className = "filterHead";
  botao.className = "priority-btn";
  botao.type = "button";

  rotulo.replaceWith(linha);
  linha.append(rotulo, botao);

  pintar(botao, campo);
  botao.addEventListener("click", () => avancar(botao, campo));
});
