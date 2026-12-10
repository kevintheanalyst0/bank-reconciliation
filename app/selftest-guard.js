// Shows script errors of the self-test page itself instead of a silent timeout.
function report(msg) { const el = document.getElementById("result"); if (el) el.textContent = JSON.stringify({ results: [], partial: true, running: "ERROR " + msg }); }
window.addEventListener("error", (e) => report(`${e.message} @ ${e.filename}:${e.lineno}`));
window.addEventListener("unhandledrejection", (e) => report(String((e.reason && e.reason.stack) || e.reason)));
