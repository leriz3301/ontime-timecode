import { LogOrigin, TimecodeFps, TimecodeOutputConfig, TimecodeState } from 'ontime-types';

import { logger } from '../../classes/Logger.js';

import { timecodeOutputConfig } from './outputConfig.js';

interface LtcEncoderModule {
  // ltc-encoder exposes a default class that produces an audio buffer for a
  // given SMPTE address; the exact shape varies by version. We only call it
  // when the package is installed, so we keep the typing intentionally loose.
  default?: unknown;
  encode?: (fps: number, hh: number, mm: number, ss: number, ff: number) => Int16Array;
}

interface NaudiodonModule {
  AudioIO: (...args: unknown[]) => { write: (buf: Buffer) => boolean; quit: () => void; start: () => void };
  SampleFormat16Bit?: number;
  getDevices?: () => Array<{ id: number; name: string; maxOutputChannels: number }>;
}

/**
 * Sample-accurate LTC generation needs real-time audio I/O. We attach to a
 * naudiodon output stream when the (optional) native packages are available,
 * but fall back to a no-op generator otherwise so the rest of the system
 * still boots cleanly.
 */
class LtcOutput {
  private ltcMod: LtcEncoderModule | null = null;
  private audioMod: NaudiodonModule | null = null;
  private stream: { write: (buf: Buffer) => boolean; quit: () => void; start: () => void } | null = null;
  private openedDevice: string | null = null;

  async init(): Promise<void> {
    // ltc-encoder isn't in the declared optionalDependencies (no Windows
    // build) — use an indirect specifier so TypeScript doesn't try to
    // resolve it at compile time and let it fail gracefully at runtime.
    try {
      const ltcModuleName = 'ltc-encoder';
      this.ltcMod = (await import(ltcModuleName)) as unknown as LtcEncoderModule;
    } catch {
      this.ltcMod = null;
    }
    try {
      this.audioMod = (await import('naudiodon')) as unknown as NaudiodonModule;
    } catch {
      this.audioMod = null;
    }
    if (!this.ltcMod || !this.audioMod) {
      logger.info(
        LogOrigin.Server,
        'LTC: native dependencies missing — LTC audio output disabled (settings stored but no signal)',
      );
    }
    timecodeOutputConfig.subscribe((cfg) => this.applyConfig(cfg));
    this.applyConfig(timecodeOutputConfig.get());
  }

  shutdown(): void {
    this.closeStream();
  }

  handleTick(state: TimecodeState): void {
    if (!this.stream || !this.ltcMod) return;
    if (state.playback !== 'play') return;
    try {
      const samples = this.ltcMod.encode?.(fpsAsNumber(state.fps), state.hh, state.mm, state.ss, state.ff);
      if (!samples) return;
      const buffer = Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength);
      this.stream.write(buffer);
    } catch (error) {
      logger.error(LogOrigin.Server, `LTC: encode/write failed: ${error}`);
    }
  }

  announceJump(_state: TimecodeState): void {
    // ltc-encoder is stateless per call so a jump needs no special handling
    // beyond the next handleTick — placeholder kept for API symmetry with MTC.
  }

  private applyConfig(cfg: TimecodeOutputConfig): void {
    const desired = cfg.enabled && cfg.ltc.enabled ? cfg.ltc.device : null;
    if (desired === this.openedDevice) return;
    this.closeStream();
    if (desired && this.audioMod) {
      try {
        this.stream = this.audioMod.AudioIO({
          outOptions: {
            channelCount: 1,
            sampleFormat: this.audioMod.SampleFormat16Bit ?? 8,
            sampleRate: 48000,
            deviceId: Number(desired) || -1,
            closeOnError: true,
          },
        });
        this.stream.start();
        this.openedDevice = desired;
        logger.info(LogOrigin.Server, `LTC: opened audio output "${desired}"`);
      } catch (error) {
        logger.error(LogOrigin.Server, `LTC: failed to open audio output "${desired}": ${error}`);
        this.stream = null;
        this.openedDevice = null;
      }
    }
  }

  private closeStream(): void {
    if (this.stream) {
      try {
        this.stream.quit();
      } catch {
        // ignore
      }
    }
    this.stream = null;
    this.openedDevice = null;
  }
}

function fpsAsNumber(fps: TimecodeFps): number {
  return fps;
}

export const ltcOutput = new LtcOutput();
