import { useTranslation } from 'react-i18next';
import { Navigate, Route, Routes } from 'react-router';

import { MuboxPage } from '/@/renderer/features/mubox/components/mubox-page';
import { MuboxPath } from '/@/renderer/features/mubox/constants';
import '/@/renderer/features/mubox/i18n/register';
import { BatchRing } from '/@/renderer/features/mubox/downloader/batch-ring';
import { DownloaderPage } from '/@/renderer/features/mubox/downloader/downloader-page';
import { RateLimitPill } from '/@/renderer/features/mubox/downloader/rate-limit-pill';
import { ProfilePage } from '/@/renderer/features/mubox/profile/profile-page';
import { InvalidRoute } from '/@/renderer/features/mubox/routes/invalid-route';
import { TrashPage } from '/@/renderer/features/mubox/trash/trash-page';

const DownloadPage = () => {
    const { t } = useTranslation();
    return (
        <MuboxPage
            fill
            headerActions={<RateLimitPill />}
            title={t('mubox.pages.download.title')}
            titleAddon={<BatchRing />}
        >
            <DownloaderPage />
        </MuboxPage>
    );
};

/**
 * The only mubox entry point for the app router: a single `/mubox/*` splat route. All mubox
 * pages are registered here, so adding pages never touches upstream files again.
 */
const MuboxRoute = () => (
    <Routes>
        <Route element={<Navigate replace to={MuboxPath.DOWNLOAD} />} index />
        <Route element={<DownloadPage />} path="download" />
        <Route element={<TrashPage />} path="trash" />
        <Route element={<ProfilePage />} path="profile" />
        <Route element={<InvalidRoute />} path="*" />
    </Routes>
);

export default MuboxRoute;
