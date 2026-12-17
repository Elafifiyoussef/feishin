import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

import { VisibleRange, visibleRange } from '/@/renderer/features/mubox/lib/visible-range';

/** How far past the view cards are still drawn, so a quick scroll never shows an empty gap. */
const OVERSCAN = 900;
/** A card's height before it has been drawn once. */
const ESTIMATE = 260;

/** The element the list scrolls in: the page's scroll area (looked up each time, as it may only
 * become one after the list is drawn). */
const scrollParent = (node: HTMLElement): HTMLElement => {
    for (let el = node.parentElement; el; el = el.parentElement) {
        if (el.hasAttribute('data-overlayscrollbars-viewport')) return el;
        const { overflowY } = getComputedStyle(el);
        if (overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'overlay') return el;
    }
    return document.documentElement;
};

const sameRange = (a: VisibleRange, b: VisibleRange) =>
    a.start === b.start && a.end === b.end && a.before === b.before && a.after === b.after;

/**
 * Draws only the cards near the view of a long list of cards of different heights. Each drawn card
 * is measured; the ones above and below the view are replaced by the same amount of empty space,
 * so the scrollbar stays true. Pass the cards' keys in order and render `keys.slice(start, end)`
 * inside the element that gets `listRef`, with `paddingTop: before` and `paddingBottom: after`.
 */
export const useVisibleCards = (keys: string[]) => {
    const [list, setList] = useState<HTMLElement | null>(null);
    const heights = useRef(new Map<string, number>());
    const keysRef = useRef(keys);
    keysRef.current = keys;
    const rangeRef = useRef<VisibleRange>({
        after: 0,
        before: 0,
        end: Math.min(keys.length, 8),
        start: 0,
    });
    const [range, setRange] = useState(rangeRef.current);
    const frame = useRef(0);
    /** The first card drawn by the last render: the list's first child. */
    const drawnStart = useRef(0);

    const compute = useCallback(() => {
        frame.current = 0;
        const all = keysRef.current;
        if (!list) return;
        const scroller = scrollParent(list);
        const gap = parseFloat(getComputedStyle(list).rowGap) || 0;
        const known = [...heights.current.values()];
        const guess = known.length ? known.reduce((sum, h) => sum + h, 0) / known.length : ESTIMATE;

        // where the view is, measured from the top of the list
        const top = list.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
        const next = visibleRange(
            all.map((key) => heights.current.get(key) ?? guess),
            gap,
            -top - OVERSCAN,
            -top + scroller.clientHeight + OVERSCAN,
        );
        if (!sameRange(rangeRef.current, next)) {
            rangeRef.current = next;
            setRange(next);
        }
    }, [list]);

    const schedule = useCallback(() => {
        if (!frame.current) frame.current = requestAnimationFrame(compute);
    }, [compute]);

    // every drawn card is measured after it is drawn, and again whenever its size changes
    const measure = useCallback(() => {
        if (!list) return;
        let changed = false;
        Array.from(list.children).forEach((child, index) => {
            const key = keysRef.current[drawnStart.current + index];
            const h = (child as HTMLElement).offsetHeight;
            if (key !== undefined && heights.current.get(key) !== h) {
                heights.current.set(key, h);
                changed = true;
            }
        });
        if (changed) schedule();
    }, [list, schedule]);

    const observer = useRef<null | ResizeObserver>(null);
    useEffect(() => {
        if (!list) return undefined;
        observer.current = new ResizeObserver(measure);
        // scroll events don't bubble, but the window sees every one while capturing
        const onScroll = () => schedule();
        window.addEventListener('scroll', onScroll, { capture: true, passive: true });
        window.addEventListener('resize', onScroll);
        schedule();
        return () => {
            window.removeEventListener('scroll', onScroll, { capture: true });
            window.removeEventListener('resize', onScroll);
            observer.current?.disconnect();
            observer.current = null;
            cancelAnimationFrame(frame.current);
            frame.current = 0;
        };
    }, [list, measure, schedule]);

    useLayoutEffect(() => {
        if (!list || !observer.current) return;
        observer.current.disconnect();
        Array.from(list.children).forEach((child) => observer.current?.observe(child));
        measure();
    });

    // a new list (a filter, a card settled) is placed again
    useLayoutEffect(() => {
        schedule();
    }, [keys, schedule]);

    const end = Math.min(range.end, keys.length);
    const start = Math.min(range.start, end);
    drawnStart.current = start;
    return { after: range.after, before: range.before, end, listRef: setList, start };
};
