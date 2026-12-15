import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

import { cleanupKeys } from '/@/renderer/features/mubox/api/cleanup-api';
import { muboxFetch } from '/@/renderer/features/mubox/api/client';
import { useMuboxAccess } from '/@/renderer/features/mubox/hooks/use-mubox-access';
import '/@/renderer/features/mubox/i18n/register';
import { Command } from '/@/renderer/features/search/components/command';

interface MuboxNameCommandsProps {
    query: string;
    setQuery: (query: string) => void;
}

/**
 * Search across all names: when what was typed is another name of an artist, title or album (a
 * romanized name or an alias the cleanup found, like "utada" for 宇多田ヒカル), offer to search
 * for the name the library uses.
 */
export const MuboxNameCommands = ({ query, setQuery }: MuboxNameCommandsProps) => {
    const { t } = useTranslation();
    const { isSupported } = useMuboxAccess();
    const q = query.trim();
    const { data } = useQuery({
        enabled: isSupported && q.length >= 2,
        queryFn: ({ signal }) =>
            muboxFetch<{ matches: { kind: string; original: string }[] }>('/cleanup/names', {
                query: { q },
                signal,
            }),
        queryKey: [...cleanupKeys.names(), q],
        retry: false,
        staleTime: 60_000,
    });

    const names = [...new Set((data?.matches ?? []).map((match) => match.original))]
        .filter((name) => name.toLocaleLowerCase() !== q.toLocaleLowerCase())
        .slice(0, 5);
    if (!names.length) return null;

    return (
        <Command.Group heading={t('mubox.cleanup.searchOtherNames')}>
            {names.map((name) => (
                <Command.Item key={name} onSelect={() => setQuery(name)} value={`search ${name}`}>
                    {t('mubox.cleanup.searchFor', { name })}
                </Command.Item>
            ))}
        </Command.Group>
    );
};
