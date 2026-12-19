/** A length in seconds as m:ss, empty when unknown. */
export const formatDuration = (seconds?: null | number) =>
    seconds
        ? `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, '0')}`
        : '';
