import type { IndustrialSessionState } from './types.js';
import { reject } from './errors.js';

export interface SessionReceipt {
    state: IndustrialSessionState;
    version: number;
}

export interface SessionObservation extends SessionReceipt {
    serverNowMs: number;
}

export interface RequestTiming {
    sentAtMs: number;
    receivedAtMs: number;
}

export interface SynchronizedSession extends SessionObservation {
    uncertaintyMs: number;
}

const cloneState = (state: IndustrialSessionState): IndustrialSessionState => JSON.parse(JSON.stringify(state));

/** 传输边界使用宿主单调时钟；业务采样只接收校准后的服务端时间。 */
export class IndustrialSessionSynchronizer {
    private receipt: SessionReceipt | null = null;
    private calibration: { serverNowMs: number; receivedAtMs: number; sentAtMs: number; uncertaintyMs: number } | null = null;

    constructor(readonly sessionId: string) {}

    observe(snapshot: SessionObservation, timing: RequestTiming): boolean {
        this.assertSession(snapshot);
        if (!Number.isFinite(snapshot.serverNowMs) || !Number.isFinite(timing.sentAtMs)
            || !Number.isFinite(timing.receivedAtMs) || timing.receivedAtMs < timing.sentAtMs) {
            reject('INVALID_CLOCK_OBSERVATION', '服务端校时需要合法的往返时间');
        }
        if (this.receipt && snapshot.version < this.receipt.version) return false;
        if (this.calibration && (timing.sentAtMs < this.calibration.sentAtMs
            || snapshot.serverNowMs < this.calibration.serverNowMs - this.calibration.uncertaintyMs)) return false;
        const uncertaintyMs = (timing.receivedAtMs - timing.sentAtMs) / 2;
        this.acceptReceipt(snapshot);
        this.calibration = {
            serverNowMs: snapshot.serverNowMs + uncertaintyMs,
            receivedAtMs: timing.receivedAtMs,
            sentAtMs: timing.sentAtMs,
            uncertaintyMs
        };
        return true;
    }

    applyReceipt(receipt: SessionReceipt): boolean {
        this.assertSession(receipt);
        // 幂等重放的回执可能很旧，不能把其中的时间当作一次新的校时。
        return this.acceptReceipt(receipt);
    }

    sample(monotonicNowMs: number): SynchronizedSession | null {
        if (!this.receipt || !this.calibration) return null;
        if (!Number.isFinite(monotonicNowMs) || monotonicNowMs < this.calibration.receivedAtMs) {
            reject('NON_MONOTONIC_CLOCK', '运行采样必须使用未回退的单调时钟');
        }
        return {
            state: cloneState(this.receipt.state),
            version: this.receipt.version,
            serverNowMs: this.calibration.serverNowMs + monotonicNowMs - this.calibration.receivedAtMs,
            uncertaintyMs: this.calibration.uncertaintyMs
        };
    }

    private assertSession(receipt: SessionReceipt): void {
        if (receipt.state.sessionId !== this.sessionId) reject('SESSION_MISMATCH', '不能将其它会话的状态应用到当前实例');
        if (!Number.isInteger(receipt.version) || receipt.version < 0) reject('INVALID_SESSION_VERSION', '会话版本无效');
    }

    private acceptReceipt(receipt: SessionReceipt): boolean {
        if (this.receipt && receipt.version <= this.receipt.version) return false;
        this.receipt = { state: cloneState(receipt.state), version: receipt.version };
        return true;
    }
}
