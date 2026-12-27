/**
 * ficha.js — Modelo de dados e cálculos da ficha de Ordem Paranormal (5.8).
 *
 * Regras implementadas (simplificadas e editáveis):
 *  - Atributos variam de 1 a 5 e concedem bônus = atributo - 3.
 *  - Defesa = 10 + bônus de AGI (+ bônus extra editável).
 *  - Iniciativa = bônus de AGI (+ bônus extra editável).
 *  - PV máx sugerido = 20 + VIG*4 (+ bônus de classe editável).
 *  - PE máx sugerido = 2 + PRE (+ bônus de classe editável).
 *  - Sanidade máx sugerida = 20 (+ bônus de classe editável).
 *  - Pontos de Perícia disponíveis por NEX (para referência).
 */
(function (global) {
  "use strict";

  const ATRIBUTOS = ["AGI", "FOR", "INT", "PRE", "VIG"];

  const PERICIAS = [
    { nome: "Acrobacia", atr: "AGI" },
    { nome: "Atletismo", atr: "FOR" },
    { nome: "Crime", atr: "AGI" },
    { nome: "Conhecimento", atr: "INT" },
    { nome: "Furtividade", atr: "AGI" },
    { nome: "Iniciativa", atr: "AGI" },
    { nome: "Investigação", atr: "INT" },
    { nome: "Luta", atr: "FOR" },
    { nome: "Medicina", atr: "INT" },
    { nome: "Ocultismo", atr: "INT" },
    { nome: "Percepção", atr: "VIG" },
    { nome: "Pilotagem", atr: "AGI" },
    { nome: "Prestidigitação", atr: "AGI" },
    { nome: "Relacionamento", atr: "PRE" },
    { nome: "Tecnologia", atr: "INT" },
    { nome: "Vontade", atr: "PRE" },
    { nome: "Fortitude", atr: "VIG" },
    { nome: "Vigor", atr: "FOR" }
  ];

  const CLASSES = ["Combatente", "Especialista", "Ocultista", "Suporte"];
  const ELEMENTOS = ["Conhecimento", "Energia", "Medo", "Morte", "Sangue"];
  const CIRCULOS = ["1º", "2º", "3º", "4º"];

  function bonus(atr) {
    const v = Number(atr) || 0;
    return v - 3;
  }

  function patente(nex) {
    const n = Number(nex) || 0;
    if (n < 5) return "Recruta";
    if (n < 25) return "Veterano";
    if (n < 45) return "Elite";
    if (n < 65) return "Agente Especial";
    if (n < 85) return "Agente de Elite";
    if (n < 95) return "Agente Excepcional";
    if (n < 100) return "Lenda";
    return "Lenda";
  }

  function defaultFicha() {
    return {
      id: global.Store ? global.Store.uid() : "f_" + Date.now(),
      nome: "Novo Personagem",
      jogador: "",
      origem: "",
      classe: "Combatente",
      trilha: "",
      nex: 0,
      atributos: { AGI: 1, FOR: 1, INT: 1, PRE: 1, VIG: 1 },
      pericias: PERICIAS.map((p) => ({ nome: p.nome, atr: p.atr, treinada: false, bonus: 0 })),
      vida: {
        pvMax: 20, pv: 20,
        sanMax: 20, san: 20,
        peMax: 3, pe: 3,
        defesaBonus: 0,
        iniciativaBonus: 0,
        deslocamento: 9
      },
      rituais: [],
      inventario: [],
      anotacoes: ""
    };
  }

  /** Sugere os valores máximos base a partir dos atributos. */
  function calcularSugestoes(f) {
    const agi = bonus(f.atributos.AGI);
    const vig = Number(f.atributos.VIG) || 0;
    const pre = Number(f.atributos.PRE) || 0;
    return {
      defesa: 10 + agi + Number(f.vida.defesaBonus || 0),
      iniciativa: agi + Number(f.vida.iniciativaBonus || 0),
      pvMax: 20 + vig * 4,
      peMax: 2 + pre,
      sanMax: 20
    };
  }

  global.Ficha = {
    ATRIBUTOS,
    PERICIAS,
    CLASSES,
    ELEMENTOS,
    CIRCULOS,
    bonus,
    patente,
    defaultFicha,
    calcularSugestoes
  };
})(window);
