import { useState } from 'react';
import { Button } from '@w3d/ui';
import { useAction, useResource } from '../../data/useResource';

export type Distribution = {
    version: string;
    archive: string;
    node: string;
    sha256: string;
    manifestPath: string;
    downloadPath: string;
};

async function loadDistribution(signal: AbortSignal): Promise<Distribution> {
    const response = await fetch('/api/cli/v1/distribution', { signal, credentials: 'omit', redirect: 'error' });
    if (response.status === 404) throw new Error('当前实例暂未提供 CLI 下载。');
    if (!response.ok) throw new Error('暂时无法获取 CLI 发行信息。');
    const result = await response.json() as { ok?: boolean; data?: Partial<Distribution> };
    const release = result?.data;
    const version = release?.version;
    const path = `/api/cli/v1/distribution/${version}`;
    if (result?.ok !== true || typeof version !== 'string' || !/^\d+\.\d+\.\d+$/.test(version)
        || release?.archive !== `GLRich-CLI-${version}.zip` || !/^>=\d+\.\d+\.\d+$/.test(release.node ?? '')
        || !/^[a-f\d]{64}$/.test(release.sha256 ?? '')
        || release.manifestPath !== path + '/manifest' || release.downloadPath !== path + '/download') {
        throw new Error('CLI 发行信息格式无效。');
    }
    return release as Distribution;
}

function supportsAgentConfig(version: string) {
    const [major, minor, patch] = version.split('.').map(Number);
    return major > 0 || minor > 1 || minor === 1 && patch >= 81;
}

function installationGuide(release: Distribution, origin: string, agentConfig: boolean) {
    const originCheck = agentConfig ? ` --expected-origin ${origin}` : '';
    return [
        `GLRich CLI ${release.version}，需要 Node.js ${release.node.slice(2)} 或更高版本。`,
        `下载 ${origin}${release.downloadPath}`,
        `核对 ZIP 的 SHA-256 为 ${release.sha256}`,
        `Windows PowerShell 使用 Get-FileHash -Algorithm SHA256 .\\${release.archive}`,
        `macOS 或 Linux 使用 shasum -a 256 ${release.archive} 或 sha256sum ${release.archive}`,
        '摘要一致后解压 ZIP，在解压目录运行以下命令，替换为 Agent 实际使用的 Skill 目录。',
        'node install.mjs --skill-root "<Agent 的 Skill 目录>"',
        '将安装回执中的 bin 目录加入 PATH，然后运行以下命令。登录时输入在网页签发的 CLI Key。',
        ...(agentConfig ? ['如果 work 已用于其他站点，将下面命令中的 work 换成另一个实例名。'] : []),
        `glrich profile add work --base-url ${origin}`,
        `glrich auth login --profile work${originCheck}`,
        `glrich auth whoami --profile work${originCheck} --json`,
        ...(agentConfig ? [
            '',
            '使用本地 MCP 时，运行以下命令生成当前实例的 Agent 配置。',
            `glrich mcp config --profile work${originCheck} --json`,
            '把输出的 data.codex 合并到 Codex 的 config.toml，或将 data.json 合并到支持 mcpServers 的客户端配置。',
        ] : []),
    ].join('\n');
}

export function useCliDistribution() {
    return useResource('cli-distribution', loadDistribution);
}

export function CliDistributionSection({ release }: { release: ReturnType<typeof useCliDistribution> }) {
    const copy = useAction();
    const [copied, setCopied] = useState(false);
    const agentConfig = release.data ? supportsAgentConfig(release.data.version) : false;
    const guide = release.data ? installationGuide(release.data, window.location.origin, agentConfig) : '';

    return <section className="account-cli-distribution" aria-labelledby="account-cli-install-title">
        <h3 id="account-cli-install-title">安装 CLI 与 Skill</h3>
        {release.loading && <p role="status">正在读取 CLI 发行信息…</p>}
        {release.error && <div className="account-cli-inline">
            <p role="status">{release.error}</p>
            <Button size="sm" variant="ghost" onClick={release.reload}>重新查询</Button>
        </div>}
        {release.data && <>
            <p>GLRich CLI {release.data.version} · Node.js {release.data.node.slice(2)} 或更高版本</p>
            <div className="account-cli-inline">
                <Button asChild size="sm"><a href={release.data.downloadPath} download={release.data.archive}>下载 CLI 与 Skill</a></Button>
                <Button asChild size="sm" variant="ghost"><a href={release.data.manifestPath} target="_blank" rel="noreferrer">发行清单</a></Button>
                <Button size="sm" variant="ghost" disabled={copy.busy} onClick={() => {
                    setCopied(false);
                    void copy.run(() => navigator.clipboard.writeText(guide), () => setCopied(true));
                }}>复制安装指引</Button>
                {copied && <span role="status">已复制安装指引</span>}
            </div>
            {copy.error && <p className="form-error" role="alert">无法访问剪贴板，可展开安装步骤手动复制。</p>}
            <details>
                <summary>{agentConfig ? '校验、安装和 MCP 配置' : '校验和安装步骤'}</summary>
                <pre>{guide}</pre>
            </details>
        </>}
    </section>;
}
