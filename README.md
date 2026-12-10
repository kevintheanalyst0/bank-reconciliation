# bank-reconciliation

A **sample** of what can be built for a business that matches its bank statement against its collections by
hand, shown with invented data.

The user drops two files, the bank movements and the list of collections from the books (Excel or CSV). The app shows
what matched in green, what matches with a doubt or a difference in amber, what has no counterpart in red, and why each
case was decided. Everything runs in the browser; files are never uploaded.

Brand shown in the header: **Cuadra** (one constant in `app/main.js`).

## Run it

```bash
npm test                # 18 logic tests (Node's built-in runner), including a check against the sample's answer key
npm run serve           # http://127.0.0.1:4200/index.html  (add ?sample to load the sample, &open to expand the first line)
npm run browser-test    # 13 real-browser checks (numbers, tabs, reasons, options, other layouts, Excel, privacy)
npm run shots           # screenshots into demo/screenshots/
```

The kit lives in `kit/` (a copy made by `node ../web-kit/tools/sync-kit.mjs .`; do not edit it here). Browser tools
launch the Windows Edge from WSL, see the [web-kit README](https://github.com/kevintheanalyst0/web-kit).

## How it works

| Piece | Where |
|---|---|
| Recognize the columns of a bank file (Fecha, Descripción, Depósito/Abono, Retiro/Cargo or one signed Importe, Saldo) and of the collections (Fecha, Importe cobrado, Cliente u origen, Referencia), with aliases | `src/columns.js` |
| Clean lines: Mexican dates and amounts, integer cents, normalized text for comparing names | `src/prepare.js` |
| The reconciliation (passes below), leftovers, repeated charges, totals | `src/match.js` |
| Plain-Spanish reason for every case | `src/explain.js` |
| Excel download (Resumen, Cuadrados, Con diferencia o duda, Banco sin registro, Libros sin banco, Cargos) | `src/excel.js` |
| Screens: two-file intake, column matching, results | `app/view.js`, `app/main.js` |

Passes, strictest first (a loose rule never steals what a strict one would match):

1. One deposit, one collection: same amount (within the tolerance) and the customer's name appears in the bank
   description. Closest date wins.
2. One deposit settles several collections of the same name (or the same branch's cash sales): the sum is exact (2 to 4
   collections).
3. Same amount and a close date but nobody is named: accepted only when it is the single candidate, and flagged "Revisar".
4. Name and date fit but the amount differs (up to 10% of the recorded amount): matched with the difference, "Revisar".

What is left on the bank side is "Sin registro"; on the books side it is "En camino" (within 7 days of the last bank day),
"Sin depósito" (should be there and is not) or "Antes del periodo" (older than the statement, cannot be checked).

Settings on screen: days of waiting (default 10, a deposit may arrive up to that many days after the collection; it may
also be recorded up to 2 days after it reached the bank) and tolerance in pesos (default 0).

Withdrawals are listed apart: there are no books to compare them against, so they are only checked for repeats (same
amount and same description within 5 days: "posible cobro doble"); lines that say "comisión" are recognized as bank fees
and never flagged as repeats.

Known limits, on purpose: a grouped deposit that is off by even one cent is not guessed (it stays "Sin registro" unless
the tolerance covers it); grouped differences are not handled; a customer whose name is not in the bank description can
only be matched when the amount is unique.

## Sample data

`data/movimientos-banco-ejemplo.csv` (3,031 lines) and `data/cobros-ejemplo.csv` (3,371 rows: invoice payments plus the
cash sales of each branch and day) are generated from the single source of sample data in [common](https://github.com/kevintheanalyst0/common) by
`npm run make-sample`. The logic tests compare the result with `common/data/sample/answers/bank_truth.csv`, the
answer key generated with the sample: every normal and grouped deposit matches the right collections, the deposit that
arrived 150.00 short is found, the three unexplained deposits are the only ones left, the 65 collections that are still
in transit are recognized, and the duplicated supplier payment is the only charge flagged. The answer key is never used
by the app and is never shown in a demo.
