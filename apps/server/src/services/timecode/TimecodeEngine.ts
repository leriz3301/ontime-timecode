import type { TimecodeFps, TimecodePlayback, TimecodeState } from 'ontime-types';

import { eventStore } from '../../stores/EventStore.js';

const NS_PER_SECOND = 1_000_000_000n;
const NS_PER_MS = 1_000_000n;
const FPS_SCALE = 1000n;

export type TickListener = (state: TimecodeState, elapsedMs: number) => void;

/**
 * Drives a free-running SMPTE timecode generator (HH:MM:SS:FF).
 * Uses process.hrtime.bigint() for monotonic, frame-accurate timing.
 *
 * Frame counts use non-drop arithmetic for all supported FPS values
 * (24, 25, 29.97, 30). For 29.97, frames advance at the fractional rate
 * but are formatted against a 30-frame second (FF wraps 0..29).
 */
class TimecodeEngine {
  private fps: TimecodeFps = 25;
  private playback: TimecodePlayback = 'stop';

  /** monotonic clock value at which "00:00:00:00" was anchored */
  private startNs: bigint = 0n;
  /** elapsed ns captured when paused, so resume can continue from there */
  private pausedElapsedNs: bigint = 0n;

  private interval: NodeJS.Timeout | null = null;
  private tickListener: TickListener | null = null;
  /**
   * When true, the engine is "slaved" to an external timecode source. The
   * internal monotonic interval is disabled; external frames drive the state
   * via {@link applyExternalFrame}. Playback transport (start/pause/stop)
   * commands are ignored while slaved.
   */
  private slaveMode = false;

  setTickListener(listener: TickListener | null): void {
    this.tickListener = listener;
  }

  /** Switches between master (internal generator) and slave (external input) mode. */
  setSlaveMode(enabled: boolean): void {
    if (this.slaveMode === enabled) return;
    this.slaveMode = enabled;
    if (enabled) {
      // External source will now drive the state — stop internal ticking.
      this.clearInterval();
      this.playback = 'play';
      this.startNs = 0n;
      this.pausedElapsedNs = 0n;
      this.emit();
    } else {
      // Returning to master mode: go back to a stopped state, operator can play.
      this.playback = 'stop';
      this.startNs = 0n;
      this.pausedElapsedNs = 0n;
      this.clearInterval();
      this.emit();
    }
  }

  isSlave(): boolean {
    return this.slaveMode;
  }

  /**
   * Inject a frame address coming from an external source (MTC, LTC, ...).
   * Only honoured while in slave mode — otherwise it's a no-op so spurious
   * input messages can't fight with the internal generator.
   */
  applyExternalFrame(hh: number, mm: number, ss: number, ff: number, externalFps?: TimecodeFps): void {
    if (!this.slaveMode) return;
    if (externalFps && externalFps !== this.fps) {
      // Track the source's framerate so the display lines up exactly.
      this.fps = externalFps;
    }
    const framesPerSecond = Math.round(this.fps);
    if (hh < 0 || mm < 0 || ss < 0 || ff < 0 || mm > 59 || ss > 59 || ff >= framesPerSecond) {
      return;
    }
    const totalFrames = (hh * 3600 + mm * 60 + ss) * framesPerSecond + ff;
    const elapsedMs = Math.round((totalFrames * 1000) / this.fps);
    const elapsedNs = BigInt(elapsedMs) * NS_PER_MS;
    this.startNs = process.hrtime.bigint() - elapsedNs;
    this.pausedElapsedNs = 0n;
    this.playback = 'play';
    this.emit();
  }

  /**
   * Start the generator at an explicit elapsed-ms offset. Used by the matching
   * engine to "arm" the clock at the active group's track hour without going
   * through a separate jump call.
   */
  startAtMs(elapsedMs: number): void {
    if (this.slaveMode) return;
    const safeMs = Math.max(0, Math.floor(elapsedMs));
    const now = process.hrtime.bigint();
    this.startNs = now - BigInt(safeMs) * NS_PER_MS;
    this.pausedElapsedNs = 0n;
    this.playback = 'play';
    this.clearInterval();
    this.scheduleInterval();
    this.emit();
  }

  /** Current elapsed time since the anchor, in milliseconds. */
  getElapsedMs(): number {
    const ns = this.currentElapsedNs();
    return Number(ns / NS_PER_MS);
  }

  /**
   * Seek to an absolute elapsed-ms offset while preserving the current
   * playback state (play stays play, pause stays pause). No-op when stopped.
   */
  jumpToMs(ms: number): boolean {
    if (this.slaveMode) return false;
    if (this.playback !== 'play' && this.playback !== 'pause') return false;
    const safeMs = Math.max(0, Math.floor(ms));
    const elapsedNs = BigInt(safeMs) * NS_PER_MS;
    if (this.playback === 'play') {
      this.startNs = process.hrtime.bigint() - elapsedNs;
    } else {
      this.pausedElapsedNs = elapsedNs;
    }
    this.emit();
    return true;
  }

  start(): void {
    if (this.slaveMode) return;
    const now = process.hrtime.bigint();

    if (this.playback === 'pause') {
      this.startNs = now - this.pausedElapsedNs;
    } else if (this.playback === 'stop') {
      this.startNs = now;
      this.pausedElapsedNs = 0n;
    } else {
      return;
    }

    this.playback = 'play';
    this.scheduleInterval();
    this.emit();
  }

  pause(): void {
    if (this.slaveMode) return;
    if (this.playback !== 'play') return;
    const now = process.hrtime.bigint();
    this.pausedElapsedNs = now - this.startNs;
    this.playback = 'pause';
    this.clearInterval();
    this.emit();
  }

  stop(): void {
    if (this.slaveMode) return;
    this.playback = 'stop';
    this.startNs = 0n;
    this.pausedElapsedNs = 0n;
    this.clearInterval();
    this.emit();
  }

  setFps(fps: TimecodeFps): void {
    if (fps === this.fps) return;
    this.fps = fps;
    if (this.playback === 'play') {
      this.clearInterval();
      this.scheduleInterval();
    }
    this.emit();
  }

  getFps(): TimecodeFps {
    return this.fps;
  }

  /**
   * Seek to an absolute SMPTE position. Only valid while playing or paused —
   * playback state is preserved (running stays running, paused stays paused).
   * Returns true if the jump was applied.
   */
  jump(hh: number, mm: number, ss: number, ff: number): boolean {
    if (this.playback !== 'play' && this.playback !== 'pause') return false;

    const framesPerSecond = Math.round(this.fps);
    if (
      !Number.isInteger(hh) ||
      !Number.isInteger(mm) ||
      !Number.isInteger(ss) ||
      !Number.isInteger(ff) ||
      hh < 0 ||
      hh > 99 ||
      mm < 0 ||
      mm > 59 ||
      ss < 0 ||
      ss > 59 ||
      ff < 0 ||
      ff >= framesPerSecond
    ) {
      return false;
    }

    const totalFrames = BigInt((hh * 3600 + mm * 60 + ss) * framesPerSecond + ff);
    const fpsScaled = BigInt(Math.round(this.fps * 1000));
    const elapsedNs = (totalFrames * NS_PER_SECOND * FPS_SCALE) / fpsScaled;

    if (this.playback === 'play') {
      this.startNs = process.hrtime.bigint() - elapsedNs;
    } else {
      this.pausedElapsedNs = elapsedNs;
    }
    this.emit();
    return true;
  }

  shutdown(): void {
    this.clearInterval();
  }

  private scheduleInterval(): void {
    const tickMs = Math.max(1, Math.round(1000 / this.fps));
    this.interval = setInterval(() => this.emit(), tickMs);
  }

  private clearInterval(): void {
    if (this.interval !== null) {
      clearInterval(this.interval);
      this.interval = null;
    }
  }

  private currentElapsedNs(): bigint {
    if (this.playback === 'play') return process.hrtime.bigint() - this.startNs;
    if (this.playback === 'pause') return this.pausedElapsedNs;
    return 0n;
  }

  private emit(): void {
    const state = this.computeState();
    eventStore.set('timecode', state);
    if (this.tickListener) {
      this.tickListener(state, this.getElapsedMs());
    }
  }

  private computeState(): TimecodeState {
    const elapsedNs = this.currentElapsedNs();
    const fpsScaled = BigInt(Math.round(this.fps * 1000));
    const totalFrames = (elapsedNs * fpsScaled) / (NS_PER_SECOND * FPS_SCALE);
    const framesPerSecond = Math.round(this.fps);

    const totalFramesNum = Number(totalFrames);
    const ff = totalFramesNum % framesPerSecond;
    const totalSeconds = Math.floor(totalFramesNum / framesPerSecond);
    const ss = totalSeconds % 60;
    const mm = Math.floor(totalSeconds / 60) % 60;
    const hh = Math.floor(totalSeconds / 3600) % 100;

    return {
      hh,
      mm,
      ss,
      ff,
      fps: this.fps,
      playback: this.playback,
    };
  }
}

export const timecodeEngine = new TimecodeEngine();
