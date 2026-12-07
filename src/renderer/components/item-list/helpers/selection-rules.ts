/**
 * What a click does to a list's selection, as pure functions. No imports on purpose: it is unit tested
 * with Node's built-in runner (see selection-rules.test.ts).
 *
 * The rules are the ones of a file manager:
 *   click            selects only that row (clicking the only selected row clears it)
 *   Ctrl + click     adds the row, or removes it; it becomes the anchor
 *   Shift + click    selects the rows from the anchor to the clicked one, instead of the old selection
 *   Ctrl+Shift+click the same range, added to the old selection
 * The anchor is the row the last plain or Ctrl click was on. A Shift click leaves it where it is, so
 * the next Shift click pivots on the same row.
 */

export interface ClickArgs {
    /** the anchor kept from the last click; null when there is none */
    anchorId: null | string;
    clickedId: string;
    ctrl: boolean;
    /** the ids of every selectable row, in the order they show */
    order: string[];
    /** the ids selected now */
    selectedIds: string[];
    shift: boolean;
}

export interface ClickResult {
    anchorId: null | string;
    selectedIds: string[];
}

/** The ids from `fromId` to `toId` in `order`, either way round; null when one of them is not in it. */
export const rangeBetween = (order: string[], fromId: string, toId: string): null | string[] => {
    const from = order.indexOf(fromId);
    const to = order.indexOf(toId);
    if (from === -1 || to === -1) return null;
    return order.slice(Math.min(from, to), Math.max(from, to) + 1);
};

export const applyClick = ({
    anchorId,
    clickedId,
    ctrl,
    order,
    selectedIds,
    shift,
}: ClickArgs): ClickResult => {
    if (shift) {
        // no anchor (or its row is gone, after a new search): this row becomes the anchor
        const range =
            anchorId && selectedIds.length > 0 ? rangeBetween(order, anchorId, clickedId) : null;

        if (!range) return { anchorId: clickedId, selectedIds: [clickedId] };

        if (!ctrl) return { anchorId, selectedIds: range };

        const have = new Set(selectedIds);
        return { anchorId, selectedIds: [...selectedIds, ...range.filter((id) => !have.has(id))] };
    }

    if (ctrl) {
        return selectedIds.includes(clickedId)
            ? { anchorId: clickedId, selectedIds: selectedIds.filter((id) => id !== clickedId) }
            : { anchorId: clickedId, selectedIds: [...selectedIds, clickedId] };
    }

    // a plain click on the only selected row puts it back
    if (selectedIds.length === 1 && selectedIds[0] === clickedId) {
        return { anchorId: null, selectedIds: [] };
    }

    return { anchorId: clickedId, selectedIds: [clickedId] };
};
