import { Moon, Sun } from 'lucide-react';
import { IconButton } from '@w3d/ui';
import { UserMenu } from '../features/account/UserMenu';
import type { CliProjectTarget } from '../features/account/cli/Connection';
import { useAuth } from './auth';
import { useAppTheme } from './theme';

export function WorkspaceHeaderActions({ requestLogout, cliTarget }: { requestLogout?: (action: () => Promise<void>) => void; cliTarget?: CliProjectTarget }) {
    const { user } = useAuth();
    const { theme, toggleTheme } = useAppTheme();
    return <div className="topbar-actions" role="group" aria-label="主题与账号">
        <IconButton label="切换主题" variant="ghost" title={theme === 'dark' ? '切换为浅色主题' : '切换为深色主题'} onClick={toggleTheme}>
            {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
        </IconButton>
        <UserMenu key={user?.id} requestLogout={requestLogout} cliTarget={cliTarget} />
    </div>;
}
