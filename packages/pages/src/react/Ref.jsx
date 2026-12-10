// An error's correlation ID (src/correlation.js), small after its message: selected whole by a click, to be found in the
// runtime's log and the Workbench's monitor. Nothing when the error has none (a refusal made on the page itself).
export function Ref({ id }) {
    if (!id) return null;
    return <small className="ref" title="This action's correlation ID: give it to support, or find it in the log">ref <code>{id}</code></small>;
}
