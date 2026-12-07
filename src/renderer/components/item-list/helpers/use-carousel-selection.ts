import { useCallback, useMemo, useRef } from 'react';

import { createExtractRowId } from '/@/renderer/components/item-list/helpers/extract-row-id';
import { useItemListState } from '/@/renderer/components/item-list/helpers/item-list-state';
import { useClearSelectionOnBackgroundClick } from '/@/renderer/components/item-list/helpers/use-clear-selection-on-background-click';

/**
 * What a carousel needs to select like a grid: its own list state over its cards, the cover not being a
 * link (the title is), and a click on empty space clearing it. Spread the result on each card:
 *
 *   const selection = useCarouselSelection(items);
 *   <MemoizedItemCard {...selection} ... />
 *
 * With `selectable` false (the home page) the cards do not select; the cover is still not a link.
 */
export const useCarouselSelection = (items: unknown[], selectable = true) => {
    const itemsRef = useRef(items);
    itemsRef.current = items;

    const getDataFn = useCallback(() => itemsRef.current, []);
    const extractRowId = useMemo(() => createExtractRowId(), []);
    const internalState = useItemListState(getDataFn, extractRowId);

    useClearSelectionOnBackgroundClick(internalState);

    return useMemo(
        () =>
            selectable
                ? { enableMultiSelect: true, imageAsLink: false, internalState }
                : { enableMultiSelect: false, imageAsLink: false, internalState: undefined },
        [internalState, selectable],
    );
};
