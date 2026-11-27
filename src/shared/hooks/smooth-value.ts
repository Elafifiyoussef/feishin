/**
 * One step of a lerp toward `target`: `elapsedMs` covers `1 - 0.5 ^ (elapsedMs / halfLifeMs)` of what is
 * left, so the path is the same at any frame rate. No imports on purpose: it is unit tested with
 * Node's built-in runner (see smooth-value.test.ts).
 */
export const approach = (
    current: number,
    target: number,
    elapsedMs: number,
    halfLifeMs: number,
): number => {
    const next = current + (target - current) * (1 - 0.5 ** (elapsedMs / halfLifeMs));
    // close enough: land on it instead of creeping forever
    return Math.abs(target - next) < 0.05 ? target : next;
};
