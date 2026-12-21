import { record, type DataRecord } from '@w3d/screen-core';

export type DemoConnection =
    'idle' | 'connecting' | 'connected' | 'disconnected' | 'error' | 'released' | 'revoked';
export type DemoRole = 'display' | 'control';
export interface ShareRemoteIdentity {
    kind: 'share';
    shareCode: string;
    releaseId: string;
    token: string;
    sessionId: string;
    idleTimeoutMs: number;
}
export interface ProjectRemoteIdentity {
    kind: 'project';
    projectId: string;
    token: string;
    apiBaseUrl: string;
    isCurrent: () => boolean;
}
export type RemoteIdentity = ShareRemoteIdentity | ProjectRemoteIdentity;

export function createDemoTransport(
    identity: RemoteIdentity,
    onStatus: (state: DemoConnection, error?: string) => void,
    onCommand: (command: DataRecord) => void
) {
    let socket: WebSocket | null = null,
        retry: ReturnType<typeof setTimeout> | undefined;
    let running = false,
        role: DemoRole = 'display',
        attempts = 0,
        activityAt = 0;
    const activityEvents = ['pointerdown', 'keydown', 'touchstart', 'wheel'];
    const activity = () => {
        if (identity.kind === 'project') return;
        if (socket?.readyState !== WebSocket.OPEN || Date.now() - activityAt < 30000) return;
        activityAt = Date.now();
        socket.send(
            JSON.stringify({ type: 'activity', role, demoIdleTimeoutMs: identity.idleTimeoutMs })
        );
    };
    const removeActivity = () =>
        activityEvents.forEach((event) => window.removeEventListener(event, activity));
    const checkIdentity = () => {
        if (identity.kind === 'project' && !identity.isCurrent()) {
            terminal('revoked', '登录身份已变化，请重新打开预览');
            return false;
        }
        return true;
    };
    function stop() {
        running = false;
        clearTimeout(retry);
        retry = undefined;
        removeActivity();
        window.removeEventListener('storage', checkIdentity);
        window.removeEventListener('focus', checkIdentity);
        const previous = socket;
        socket = null;
        previous?.close();
        onStatus('idle');
    }
    function terminal(state: 'released' | 'revoked', message: string) {
        stop();
        onStatus(state, message);
    }
    function connect() {
        if (!checkIdentity()) return;
        onStatus('connecting');
        const url =
            identity.kind === 'share'
                ? new URL('/api/ws/remote-control', window.location.href)
                : new URL(identity.apiBaseUrl.replace(/\/+$/, '') + '/ws/remote-control');
        url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
        url.search = new URLSearchParams(
            identity.kind === 'share'
                ? {
                      shareCode: identity.shareCode,
                      shareToken: identity.token,
                      demoSessionId: identity.sessionId,
                      role,
                      demoIdleTimeoutMs: String(identity.idleTimeoutMs)
                  }
                : { projectId: identity.projectId, token: identity.token }
        ).toString();
        const connection = new WebSocket(url);
        socket = connection;
        connection.onopen = () => {
            if (socket !== connection) return;
            if (!checkIdentity()) return;
            attempts = 0;
            activityAt = 0;
            onStatus('connected');
            activity();
            if (identity.kind === 'share') {
                activityEvents.forEach((event) =>
                    window.addEventListener(event, activity, { passive: true })
                );
            } else {
                window.addEventListener('storage', checkIdentity);
                window.addEventListener('focus', checkIdentity);
            }
        };
        connection.onmessage = (event) => {
            if (socket !== connection) return;
            if (!checkIdentity()) return;
            try {
                const envelope = record(JSON.parse(String(event.data)) as unknown);
                if (envelope.type === 'released') {
                    terminal('released', '演示会话已因双端空闲被释放');
                    return;
                }
                const command = record(envelope.data);
                if (
                    envelope.type === 'command' &&
                    (identity.kind === 'share'
                        ? command.shareCode === identity.shareCode &&
                          command.releaseId === identity.releaseId &&
                          command.demoSessionId === identity.sessionId
                        : command.projectId === identity.projectId && !command.shareCode)
                )
                    onCommand(command);
            } catch (reason) {
                onStatus('error', reason instanceof Error ? reason.message : '演示消息无法解析');
            }
        };
        connection.onerror = () => {
            if (socket === connection) onStatus('error', '演示通道连接失败');
        };
        connection.onclose = (event) => {
            if (socket !== connection) return;
            socket = null;
            removeActivity();
            if (event.code === 1008) {
                terminal(
                    'revoked',
                    identity.kind === 'share'
                        ? '分享访问已失效，请重新打开分享'
                        : '工程访问已失效，请重新打开预览'
                );
                return;
            }
            if (!running) return;
            if (attempts >= 10) {
                onStatus('error', '演示通道已达到重试次数，请检查连接后重试');
                return;
            }
            onStatus('disconnected', '演示通道连接中断');
            retry = setTimeout(() => {
                retry = undefined;
                attempts++;
                connect();
            }, 5000);
        };
    }
    return {
        start(nextRole: DemoRole) {
            if (running && nextRole === role) return;
            stop();
            role = nextRole;
            running = true;
            attempts = 0;
            connect();
        },
        retry() {
            stop();
            running = true;
            attempts = 0;
            connect();
        },
        stop,
        isConnected: () => socket?.readyState === WebSocket.OPEN
    };
}
