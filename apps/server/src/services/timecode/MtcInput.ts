import { LogOrigin, TimecodeFps, TimecodeInputConfig } from 'ontime-types';

import { logger } from '../../classes/Logger.js';

import { timecodeInputConfig } from './inputConfig.js';
import { timecodeEngine } from './TimecodeEngine.js';

interface EasymidiInput {
  on: (type: string, handler: (...args: unknown[]) => void) => void;
  close: () => void;
}

interface EasymidiModule {
  Input: new (name: string, virtual?: boolean) => EasymidiInput;
  getInputs?: () => string[];
}

const FPS_BY_CODE: TimecodeFps[] = [24, 25, 29.97, 30];

/**
 * Listens for MTC Quarter Frame + Full Frame messages on a configured MIDI
 * input and drives the {@link timecodeEngine}'s slave mode with the
 * reconstructed frame address.
 *
 * Quarter Frame reconstruction: eight messages arrive per two frames, each
 * carrying a nibble of the TC address plus the FPS code. We accumulate them
 * in {@link parts} and dispatch a frame on every type-7 (last) piece.
 */
class MtcInput {
  private mod: EasymidiModule | null = null;
  private port: EasymidiInput | null = null;
  private openedDevice: string | null = null;

  // Each piece carries 4 bits — index by piece type (0..7).
  private parts: number[] = [0, 0, 0, 0, 0, 0, 0, 0];

  async init(): Promise<void> {
    try {
      this.mod = (await import('easymidi')) as unknown as EasymidiModule;
    } catch {
      this.mod = null;
      logger.info(LogOrigin.Server, 'MTC input: easymidi unavailable — MIDI input disabled');
    }
    timecodeInputConfig.subscribe((cfg) => this.applyConfig(cfg));
    this.applyConfig(timecodeInputConfig.get());
  }

  shutdown(): void {
    this.closePort();
  }

  private applyConfig(cfg: TimecodeInputConfig): void {
    const desired = cfg.enabled && cfg.source === 'mtc' ? cfg.mtc.device : null;
    if (desired === this.openedDevice) return;
    this.closePort();
    if (desired && this.mod) {
      try {
        this.port = new this.mod.Input(desired);
        this.openedDevice = desired;
        this.parts = [0, 0, 0, 0, 0, 0, 0, 0];
        this.port.on('mtc', (...args: unknown[]) => this.onQuarterFrame(args[0]));
        this.port.on('sysex', (...args: unknown[]) => this.onSysex(args[0]));
        logger.info(LogOrigin.Server, `MTC input: listening on "${desired}"`);
      } catch (error) {
        logger.error(LogOrigin.Server, `MTC input: failed to open "${desired}": ${error}`);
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
  }

  private onQuarterFrame(msg: unknown): void {
    if (!msg || typeof msg !== 'object') return;
    const piece = msg as { type?: number; value?: number };
    const type = piece.type;
    const value = piece.value;
    if (typeof type !== 'number' || typeof value !== 'number') return;
    if (type < 0 || type > 7) return;

    this.parts[type] = value & 0x0f;

    // Dispatch when we receive the high-hour piece (type 7) — at that point
    // we have a complete address for one full frame.
    if (type === 7) {
      const ff = (this.parts[1] & 0x01) << 4 | this.parts[0];
      const ss = (this.parts[3] & 0x03) << 4 | this.parts[2];
      const mm = (this.parts[5] & 0x03) << 4 | this.parts[4];
      const hh = (this.parts[7] & 0x01) << 4 | this.parts[6];
      const rateCode = (this.parts[7] >> 1) & 0x03;
      const fps = FPS_BY_CODE[rateCode] ?? timecodeEngine.getFps();
      timecodeEngine.applyExternalFrame(hh, mm, ss, ff, fps);
    }
  }

  private onSysex(msg: unknown): void {
    // Full Frame MTC: F0 7F dd 01 01 hh mm ss ff F7
    const bytes = extractSysexBytes(msg);
    if (!bytes || bytes.length < 10) return;
    if (bytes[0] !== 0xf0 || bytes[1] !== 0x7f) return;
    if (bytes[3] !== 0x01 || bytes[4] !== 0x01) return;
    const hhByte = bytes[5];
    const hh = hhByte & 0x1f;
    const rateCode = (hhByte >> 5) & 0x03;
    const mm = bytes[6] & 0x3f;
    const ss = bytes[7] & 0x3f;
    const ff = bytes[8] & 0x1f;
    const fps = FPS_BY_CODE[rateCode] ?? timecodeEngine.getFps();
    timecodeEngine.applyExternalFrame(hh, mm, ss, ff, fps);
  }
}

function extractSysexBytes(msg: unknown): number[] | null {
  if (Array.isArray(msg)) return msg.map((n) => Number(n));
  if (msg && typeof msg === 'object') {
    const bytes = (msg as { bytes?: number[] }).bytes;
    if (Array.isArray(bytes)) return bytes.map((n) => Number(n));
  }
  return null;
}

export const mtcInput = new MtcInput();
