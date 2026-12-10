// Correlation IDs (runtime 0.22.0): one per user action (a page read, a Save and the calls it makes, an operation run),
// sent with every call that action makes to the runtime as X-Correlation-Id, so one click can be followed through the
// log, the business events and the audit history. The runtime returns it, in the X-Correlation-Id response header and
// in a refusal's body (correlationId); an error the person sees keeps it, to be found in the log.

/** A new ID: letters, digits and '-' (the runtime takes letters, digits and . _ : -, up to 128). */
export function newCorrelationId() {
    const c = globalThis.crypto;
    if (c?.randomUUID) return c.randomUUID();
    const b = c?.getRandomValues ? c.getRandomValues(new Uint8Array(16)) : Uint8Array.from({ length: 16 }, () => Math.floor(Math.random() * 256));
    return [...b].map(x => x.toString(16).padStart(2, '0')).join('');
}

/** The ID an error carries (the runtime's, from a refusal's body or its header), or none. */
export const correlationOf = error => (error && typeof error === 'object' ? error.correlationId ?? null : null);
