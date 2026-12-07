import { useMemo } from 'react';

import {
    GridCarousel,
    GridCarouselSkeletonFallback,
} from '/@/renderer/components/grid-carousel/grid-carousel-v2';
import { MemoizedItemCard } from '/@/renderer/components/item-card/item-card';
import { useDefaultItemListControls } from '/@/renderer/components/item-list/helpers/item-list-controls';
import { useCarouselSelection } from '/@/renderer/components/item-list/helpers/use-carousel-selection';
import { useGridRows } from '/@/renderer/components/item-list/helpers/use-grid-rows';
import { AlbumArtist, LibraryItem } from '/@/shared/types/domain-types';
import { ItemListKey } from '/@/shared/types/types';

interface AlbumArtistGridCarouselProps {
    data: AlbumArtist[];
    excludeIds?: string[];
    isLoading?: boolean;
    rowCount?: number;
    title: React.ReactNode | string;
}

export function AlbumArtistGridCarousel(props: AlbumArtistGridCarouselProps) {
    const { data, excludeIds, isLoading = false, rowCount = 1, title } = props;
    const rows = useGridRows(LibraryItem.ALBUM_ARTIST, ItemListKey.ALBUM_ARTIST);
    const controls = useDefaultItemListControls();

    const items = useMemo(() => {
        const filteredItems = excludeIds
            ? data.filter((albumArtist) => !excludeIds.includes(albumArtist.id))
            : data;

        return filteredItems;
    }, [data, excludeIds]);

    // the cards select like a grid's (see use-carousel-selection.ts)
    const selection = useCarouselSelection(items);

    const cards = useMemo(() => {
        return items.map((albumArtist: AlbumArtist) => ({
            content: (
                <MemoizedItemCard
                    {...selection}
                    controls={controls}
                    data={albumArtist}
                    enableDrag
                    isRound
                    itemType={LibraryItem.ALBUM_ARTIST}
                    rows={rows}
                    type="poster"
                    withControls
                />
            ),
            id: albumArtist.id,
        }));
    }, [items, controls, rows, selection]);

    if (isLoading) {
        return (
            <GridCarouselSkeletonFallback
                placeholderItemType={LibraryItem.ALBUM_ARTIST}
                placeholderRound
                placeholderRows={rows}
                rowCount={rowCount}
                title={title}
            />
        );
    }

    const handleNextPage = () => {};
    const handlePrevPage = () => {};

    if (cards.length === 0) {
        return null;
    }

    return (
        <GridCarousel
            cards={cards}
            onNextPage={handleNextPage}
            onPrevPage={handlePrevPage}
            rowCount={rowCount}
            title={title}
        />
    );
}
