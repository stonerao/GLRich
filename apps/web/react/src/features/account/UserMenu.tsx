import { lazy, Suspense, useState } from 'react';
import { ChevronDown, Info, KeyRound, LogOut, Settings2, Terminal } from 'lucide-react';
import { Button, Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger, Spinner } from '@w3d/ui';
import { useAuth } from '../../app/auth';
import { useResource } from '../data/useResource';
import { fetchProfile } from './api';
import type { CliProjectTarget } from './cli/Connection';
import { standaloneExportPayload } from '../../runtime/export-payload';
import './style.css';

const ChangePassword = lazy(() => import('./ChangePassword').then(module => ({ default: module.ChangePassword })));
const CliAccessDialog = lazy(() => import('./cli/Dialog').then(module => ({ default: module.CliAccessDialog })));
const AboutWorkspace = lazy(() => import('./About').then(module => ({ default: module.AboutWorkspace })));
const SystemSettingsDialog = lazy(() => import('../settings/Dialog').then(module => ({ default: module.SystemSettingsDialog })));

function Avatar({ name, url }: { name: string; url?: string }) { const [failed, setFailed] = useState(false); return <span className="user-avatar account-avatar">{url && !failed ? <img src={url} alt="" onError={() => setFailed(true)} /> : name.slice(0, 1)}</span>; }
export function UserMenu({ requestLogout, cliTarget }: { requestLogout?: (action: () => Promise<void>) => void; cliTarget?: CliProjectTarget } = {}) {
    const [settingsOpen, setSettingsOpen] = useState(false);
    const [cliOpen, setCliOpen] = useState(false);
    const [profileRequested, setProfileRequested] = useState(false);
    const auth = useAuth(), profile = useResource(auth.user?.id || '', fetchProfile, profileRequested && Boolean(auth.user));
    const user = profile.data || auth.user, name = user?.nickname || user?.username || '用户';
    const [passwordOpen, setPasswordOpen] = useState(false), [aboutOpen, setAboutOpen] = useState(false), [notice, setNotice] = useState('');
    return <>
        {notice && <span className="account-notice" role="status">{notice}</span>}
        <Menu onOpenChange={open => { if (open) setProfileRequested(true); }}>
            <MenuTriggerButton name={name} avatar={user?.avatar} />
            <MenuContent align="end">
                <div className="account-menu-summary"><strong>{name}</strong>{profile.error && <div role="alert"><span>资料读取失败</span><Button size="sm" onClick={profile.reload}>重新读取资料</Button></div>}</div>
                <MenuSeparator />
                <MenuItem onSelect={() => setSettingsOpen(true)}><Settings2 size={14} />系统设置</MenuItem>
                <MenuItem disabled={!auth.user} onSelect={() => { setNotice(''); setPasswordOpen(true); }}><KeyRound size={14} />修改密码</MenuItem>
                {auth.user && !standaloneExportPayload() && <MenuItem onSelect={() => setCliOpen(true)}><Terminal size={14} />Agent 接入</MenuItem>}
                <MenuItem onSelect={() => setAboutOpen(true)}><Info size={14} />关于与联系</MenuItem>
                <MenuSeparator />
                <MenuItem onSelect={() => { const action = () => auth.logout().catch(() => undefined); if (requestLogout) requestLogout(action); else void action(); }}><LogOut size={14} />退出登录</MenuItem>
            </MenuContent>
        </Menu>
        <Suspense fallback={<Spinner label="加载账号面板" />}>
            {settingsOpen && <SystemSettingsDialog close={() => setSettingsOpen(false)} />}
            {passwordOpen && <ChangePassword allowed={Boolean(auth.user)} close={() => setPasswordOpen(false)} complete={() => setNotice('密码修改成功')} />}
            {cliOpen && auth.user && <CliAccessDialog key={auth.user.id} current={cliTarget} close={() => setCliOpen(false)} />}
            {aboutOpen && <AboutWorkspace close={() => setAboutOpen(false)} />}
        </Suspense>
    </>;
}
function MenuTriggerButton({ name, avatar }: { name: string; avatar?: string }) { return <MenuTrigger asChild><Button variant="ghost" aria-label="用户菜单"><Avatar key={avatar || name} name={name} url={avatar} />{name}<ChevronDown size={13} /></Button></MenuTrigger>; }
