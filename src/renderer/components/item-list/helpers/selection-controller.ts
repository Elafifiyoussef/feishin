import {
    ItemListStateActions,
    ItemListStateItemWithRequiredProperties,
} from '/@/renderer/components/item-list/helpers/item-list-state';
import {
    applyClick,
    applyMove,
    ClickResult,
} from '/@/renderer/components/item-list/helpers/selection-rules';

/**
 * The one way every list (table, grid, the album page's track list) changes its selection from a
 * click or an arrow key: the rules are in selection-rules.ts, the anchor and the keyboard cursor in the
 * list's state, so a Shift click and a Shift arrow pivot on the same row in any kind of list.
 */

/** The keys held during a click or a key press. */
export interface SelectionKeys {
    ctrlKey: boolean;
    metaKey: boolean;
    shiftKey: boolean;
}

type Row = ItemListStateItemWithRequiredProperties;

const isSelectable = (row: unknown): row is Row =>
    !!row && typeof row === 'object' && '_serverId' in row && '_itemType' in row;

/** The rows that can be selected, in the order they show, and each one by its id. */
const readRows = (state: ItemListStateActions) => {
    const order: string[] = [];
    const rows = new Map<string, Row>();
    for (const row of state.getData()) {
        if (!isSelectable(row)) continue;
        const id = state.extractRowId(row);
        if (id && !rows.has(id)) {
            order.push(id);
            rows.set(id, row);
        }
    }
    return { order, rows };
};

/** What is selected, by id: it stays selected even when its row is not in the data now. */
const readSelected = (state: ItemListStateActions) => {
    const selected = new Map<string, Row>();
    for (const row of state.getSelected()) {
        if (typeof row !== 'object' || row === null) continue;
        const id = state.extractRowId(row);
        if (id) selected.set(id, row as Row);
    }
    return selected;
};

const write = (
    state: ItemListStateActions,
    result: ClickResult,
    cursorId: string,
    known: Map<string, Row>[],
) => {
    state.setSelectionMarks({ anchorId: result.anchorId, cursorId });

    if (result.selectedIds.length === 0) {
        state.clearSelected();
        return;
    }

    state.setSelected(
        result.selectedIds
            .map((id) => known.map((source) => source.get(id)).find(Boolean))
            .filter((row): row is Row => !!row),
    );
};

/** A click on a row or a card. */
export const selectByClick = (state: ItemListStateActions, item: unknown, keys: SelectionKeys) => {
    const clickedId = state.extractRowId(item);
    if (!clickedId) return;

    const { order, rows } = readRows(state);
    const selected = readSelected(state);
    const clicked = new Map<string, Row>([[clickedId, item as Row]]);

    const result = applyClick({
        anchorId: state.getSelectionMarks().anchorId,
        clickedId,
        ctrl: keys.ctrlKey || keys.metaKey,
        order,
        selectedIds: [...selected.keys()],
        shift: keys.shiftKey,
    });

    write(state, result, clickedId, [rows, selected, clicked]);
};

/**
 * The row the keyboard is on: the cursor while its row is still in the list, otherwise the last
 * selected row. Null when there is neither.
 */
export const keyboardCursorId = (state: ItemListStateActions): null | string => {
    const { cursorId } = state.getSelectionMarks();
    if (cursorId && state.findItemIndex(cursorId) !== -1) return cursorId;

    const selected = state.getSelected();
    const last = selected[selected.length - 1];
    return last ? (state.extractRowId(last) ?? null) : null;
};

/** An arrow key moved the keyboard to `toItem`. */
export const selectByMove = (state: ItemListStateActions, toItem: unknown, keys: SelectionKeys) => {
    const toId = state.extractRowId(toItem);
    if (!toId) return;

    const { order, rows } = readRows(state);
    const selected = readSelected(state);
    const target = new Map<string, Row>([[toId, toItem as Row]]);

    const result = applyMove({
        anchorId: state.getSelectionMarks().anchorId,
        ctrl: keys.ctrlKey || keys.metaKey,
        fromId: keyboardCursorId(state),
        order,
        selectedIds: [...selected.keys()],
        shift: keys.shiftKey,
        toId,
    });

    write(state, result, toId, [rows, selected, target]);
};
