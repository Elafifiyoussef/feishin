/**
 * Which cards of a long list to draw: the ones that touch the view (from `from` to `to`, in pixels
 * from the top of the list), and the empty space that stands for the cards above and below. No
 * imports on purpose: it is unit tested with Node's built-in runner (see visible-range.test.ts).
 */
export interface VisibleRange {
    /** Empty space after the last drawn card. */
    after: number;
    /** Empty space before the first drawn card. */
    before: number;
    /** One past the last drawn card. */
    end: number;
    /** The first drawn card. */
    start: number;
}

export const visibleRange = (
    heights: number[],
    gap: number,
    from: number,
    to: number,
): VisibleRange => {
    const count = heights.length;
    let y = 0;
    let start = -1;
    let before = 0;
    let end = count;
    for (let i = 0; i < count; i += 1) {
        const bottom = y + heights[i];
        if (start < 0 && bottom >= from) {
            start = i;
            before = y;
        }
        if (start >= 0 && y > to) {
            end = i;
            break;
        }
        y = bottom + gap;
    }
    // scrolled past the end (the list got shorter): keep the last card drawn
    if (start < 0) {
        start = Math.max(0, count - 1);
        before = 0;
        for (let i = 0; i < start; i += 1) before += heights[i] + gap;
    }
    let after = 0;
    for (let i = end; i < count; i += 1) after += gap + heights[i];
    return { after, before, end, start };
};
