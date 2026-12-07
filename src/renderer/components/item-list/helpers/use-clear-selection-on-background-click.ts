import { useEffect } from 'react';

import { ItemListStateActions } from '/@/renderer/components/item-list/helpers/item-list-state';

/**
 * What a click can land on without clearing the selection: a row or a card (they select), anything you
 * press or type in (a button acts on the selection), menus, dialogs and lists that open from it, the
 * selection bar, and a scrollbar being dragged.
 */
const KEEPS_SELECTION = [
    '[data-row-index]',
    '[data-selectable]',
    '[data-selection-keep]',
    'button',
    'a',
    'input',
    'select',
    'textarea',
    'label',
    '[role="button"]',
    '[role="menu"]',
    '[role="menuitem"]',
    '[role="dialog"]',
    '[role="listbox"]',
    '[role="combobox"]',
    '[class*="os-scrollbar"]',
].join(',');

/**
 * A click on empty space, in the list or anywhere else in the window, clears the list's selection.
 * It looks at where the click went (composedPath), not at the page afterwards: a row can have
 * re-rendered by the time this runs.
 */
export const useClearSelectionOnBackgroundClick = (internalState: ItemListStateActions) => {
    useEffect(() => {
        const onClick = (event: MouseEvent) => {
            if (!internalState.hasSelected()) return;

            const keeps = event
                .composedPath()
                .some((node) => node instanceof Element && node.matches(KEEPS_SELECTION));

            if (!keeps) internalState.clearSelected();
        };

        document.addEventListener('click', onClick);
        return () => document.removeEventListener('click', onClick);
    }, [internalState]);
};
