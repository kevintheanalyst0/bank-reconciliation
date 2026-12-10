// Plain-Spanish explanation of why each line was matched, flagged or left alone.
import { fmt } from "../kit/src/core/index.js";

const plural = (n, one, many) => (n === 1 ? one : many);
const money = (c) => fmt.money(c / 100, true);
const gapText = (g) => (g <= 0 ? (g === 0 ? "el mismo día" : `${-g} ${plural(-g, "día", "días")} antes de que lo registraras`) : `${g} ${plural(g, "día", "días")} después del cobro`);

/** Why a match was made (m from reconcile().matches). */
export function explainMatch(m) {
  switch (m.reason.code) {
    case "single":
      return `Mismo importe y el nombre de ${m.reason.name || "tu cliente"} aparece en la descripción del banco. El depósito llegó ${gapText(m.gapDays)}.`;
    case "group":
      return `Un solo depósito junta ${m.reason.n} cobros de ${m.reason.name}: suman exactamente ${money(m.booksC)}. El último se registró ${gapText(m.gapDays)}.`;
    case "no_name":
      return `Mismo importe y fecha cercana (${gapText(m.gapDays)}), pero la descripción del banco no dice de quién es. Es el único cobro que encaja, aun así conviene confirmarlo.`;
    case "difference": {
      const d = m.diffC;
      return `El nombre de ${m.reason.name} y la fecha coinciden, pero el banco recibió ${money(Math.abs(d))} ${d < 0 ? "menos" : "más"} de lo que registraste (${money(m.booksC)} en tus libros, ${money(m.bankC)} en el banco).`;
    }
    default: return "";
  }
}

export function explainUnmatchedDeposit() {
  return "Ningún cobro registrado coincide en importe y fecha. Puede ser un pago que no has registrado, o un depósito que no es de tus clientes.";
}

export function explainUnmatchedBook(state) {
  if (state === "transit") return "Está registrado como cobrado, pero es tan reciente que el depósito todavía puede no aparecer en el banco.";
  if (state === "before") return "Es anterior al periodo del archivo del banco; con este archivo no se puede revisar.";
  return "Está registrado como cobrado y no encontramos un depósito que lo explique. Revisa si el pago no llegó o llegó a otra cuenta.";
}

export function explainWithdrawal(w) {
  if (w.flag === "double") return `Mismo importe y misma descripción que otro cargo ${w.gapDays === 0 ? "del mismo día" : `${w.gapDays} ${plural(w.gapDays, "día", "días")} antes`}: posible cobro doble.`;
  if (w.flag === "fee") return "Comisión del banco.";
  return "Cargo del banco. Con estos archivos no hay con qué compararlo; revísalo si no lo reconoces.";
}
