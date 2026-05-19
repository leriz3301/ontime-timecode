import type { TimecodeFps, TimecodeOutputConfig, TimecodeState } from 'ontime-types';

import { logger } from '../../classes/Logger.js';
import { LogOrigin } from 'ontime-types';

import { timecodeOutputConfig } from './outputConfig.js';

interface EasymidiOutput {
  send: (type: string, message: unknown) => void;
  close: () => void;
}

interface EasymidiModule {
  Output: new (name: string, virtual?: boolean) => EasymidiOutput;
  getOutputs?: () => string[];
}

/** Maps SMPTE fps to the 2-bit framerate field used in MTC frames. */
function fpsCode(fps: TimecodeFps): number {
  if (fps === 24) return 0;
  if (fps === 25) return 1;
  if (fps === 29.97) return 2;
  return 3; // 30 fps
}

class MtcOutput {
  private mod: EasymidiModule | null = null;
  private port: EasymidiOutput | null = null;
  private openedDevice: string | null = null;

  /** previous playback state — used to detect transitions for full-frame sends */
  private lastPlayback: TimecodeState['playback'] = 'stop';
  /** quarter-frame piece counter (0..7) */
  private qfPiece = 0;
  /** previous absolute elapsed-ms position — used to detect mid-play jumps */
  private lastElapsedMs: number = -1;

  async init(): Promise<void> {
    try {
      this.mod = (await import('easymidi')) as unknown as EasymidiModule;
    } catch {
      this.mod = null;
      logger.info(LogOrigin.Server, 'MTC: easymidi unavailable — MIDI output disabled');
    }
    timecodeOutputConfig.subscribe((cfg) => this.applyConfig(cfg));
    this.applyConfig(timecodeOutputConfig.get());
  }

  shutdown(): void {
    this.closePort();
  }

  /** Called from app bootstrap on every TimecodeEngine emit. */
  handleTick(state: TimecodeState, elapsedMs: number): void {
    if (!this.port) {
      this.lastPlayback = state.playback;
      this.lastElapsedMs = elapsedMs;
      return;
    }

    // Detect state transitions (start / pause / stop) and re-announce the
    // absolute position with a Full Frame.
    const stateChanged = state.playback !== this.lastPlayback;
    // Detect mid-play jumps (operator clicked play on an event, seek, etc.)
    // — anything that moves more than ~3 frames in a single tick, or that
    // moves backwards while playing.
    const jumped =
      this.lastElapsedMs >= 0 &&
      state.playback === 'play' &&
      (elapsedMs < this.lastElapsedMs || elapsedMs - this.lastElapsedMs > 120);

    if (stateChanged || jumped) {
      this.sendFullFrame(state);
    }
    this.lastPlayback = state.playback;
    this.lastElapsedMs = elapsedMs;

    if (state.playback === 'play') {
      this.sendQuarterFrames(state);
    }
  }

  /** Forces a Full Frame send (used on jump or any explicit reposition). */
  announceJump(state: TimecodeState): void {
    if (this.port) this.sendFullFrame(state);
  }

  private applyConfig(cfg: TimecodeOutputConfig): void {
    const desired = cfg.enabled && cfg.mtc.enabled ? cfg.mtc.device : null;
    if (desired === this.openedDevice) return;
    this.closePort();
    if (desired && this.mod) {
      try {
        this.port = new this.mod.Output(desired);
        this.openedDevice = desired;
        logger.info(LogOrigin.Server, `MTC: opened MIDI output "${desired}"`);
      } catch (error) {
        logger.error(LogOrigin.Server, `MTC: failed to open MIDI output "${desired}": ${error}`);
        this.port = null;
        this.openedDevice = null;
      }
    }
  }

  private closePort(): void {
    if (this.port) {
      try {
        this.port.close();
      } catch {
        // ignore
      }
    }
    this.port = null;
    this.openedDevice = null;
    this.qfPiece = 0;
  }

  private sendQuarterFrames(state: TimecodeState): void {
    if (!this.port) return;
    const rateCode = fpsCode(state.fps);

    // Burst all 4 quarter frames for the current frame on each engine tick.
    // The engine tick rate is close to one full frame so this keeps the
    // downstream device in step without trying to schedule precise sub-frame
    // intervals from JS.
    const pieces = [
      { type: 0, value: state.ff & 0x0f },
      { type: 1, value: (state.ff >> 4) & 0x01 },
      { type: 2, value: state.ss & 0x0f },
      { type: 3, value: (state.ss >> 4) & 0x03 },
      { type: 4, value: state.mm & 0x0f },
      { type: 5, value: (state.mm >> 4) & 0x03 },
      { type: 6, value: state.hh & 0x0f },
      { type: 7, value: ((state.hh >> 4) & 0x01) | (rateCode << 1) },
    ];
    for (const piece of pieces) {
      try {
        this.port.send('mtc', piece);
      } catch {
        // a single bad write shouldn't take down the stream
      }
      this.qfPiece = (this.qfPiece + 1) % 8;
    }
  }

  private sendFullFrame(state: TimecodeState): void {
    if (!this.port) return;
    const rateCode = fpsCode(state.fps);
    // F0 7F 7F 01 01 hh mm ss ff F7  (hh's two high bits carry the framerate)
    const bytes = [0xf0, 0x7f, 0x7f, 0x01, 0x01, (state.hh & 0x1f) | (rateCode << 5), state.mm & 0x3f, state.ss & 0x3f, state.ff & 0x1f, 0xf7];
    try {
      this.port.send('sysex', bytes);
    } catch {
      // ignore
    }
  }
}

export const mtcOutput = new MtcOutput();
