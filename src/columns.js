// Which columns the app understands in a bank export and in the list of collections from the books.
// A new bank layout is a mapping, not code: the user can say which column is which.
import { matchColumns } from "../kit/src/core/index.js";

export const BANK_FIELDS = [
  { key: "date", label: "Fecha", required: true, aliases: ["fecha operacion", "fecha de operacion", "fecha movimiento", "fecha mov", "fecha de movimiento", "date", "dia", "fecha valor"] },
  { key: "description", label: "Descripción", aliases: ["concepto", "detalle", "movimiento", "referencia", "descripcion del movimiento", "description", "leyenda", "beneficiario"] },
  { key: "deposit", label: "Depósito", aliases: ["abono", "abonos", "depositos", "ingreso", "ingresos", "entrada", "credito", "deposit", "haber"] },
  { key: "withdrawal", label: "Retiro", aliases: ["cargo", "cargos", "retiros", "egreso", "egresos", "salida", "debito", "withdrawal", "debe"] },
  { key: "amount", label: "Importe", aliases: ["monto", "amount", "importe del movimiento", "cantidad"] },
  { key: "balance", label: "Saldo", aliases: ["balance", "saldo final", "saldo disponible"] },
];

export const BOOKS_FIELDS = [
  { key: "date", label: "Fecha", required: true, aliases: ["fecha de cobro", "fecha cobro", "fecha de pago", "fecha pago", "fecha de venta", "date", "dia"] },
  { key: "amount", label: "Importe cobrado", required: true, aliases: ["importe", "monto", "cobrado", "pago", "total", "amount", "importe cobro", "venta de contado"] },
  { key: "who", label: "Cliente u origen", aliases: ["cliente", "origen", "nombre", "razon social", "nombre del cliente", "sucursal", "customer", "customer_name"] },
  { key: "ref", label: "Referencia", aliases: ["factura", "folio", "documento", "no factura", "invoice", "invoice_id", "concepto", "descripcion"] },
];

function map(headers, fields) {
  const { mapping } = matchColumns(headers, fields);
  return mapping;
}

export const autoMapBank = (headers) => map(headers, BANK_FIELDS);
export const autoMapBooks = (headers) => map(headers, BOOKS_FIELDS);

const unique = (mapping) => { const used = Object.values(mapping).filter(Boolean); return new Set(used).size === used.length; };

/** A bank file needs a date and either Depósito/Retiro columns or one signed Importe column. */
export function bankMappingIsValid(m) {
  return !!(m.date && (m.deposit || m.amount)) && unique(m);
}
export function booksMappingIsValid(m) {
  return !!(m.date && m.amount) && unique(m);
}
