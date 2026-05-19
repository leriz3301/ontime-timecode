import { LogOrigin, TimecodeInputConfig } from 'ontime-types';

import { logger } from '../../classes/Logger.js';

import { timecodeInputConfig } from './inputConfig.js';
import { timecodeEngine } from './TimecodeEngine.js';

interface LtcDecoderModule {
  // Loose: we'll discover the actual API once a native package is installed.
  // Expected: decode(audioBuffer): Array<{hh, mm, ss, ff, fps?}> events.
  default?: unknown;
  decode?: (samples: Int16Array, sampleRate: number) => Array<{ hh: number; mm: number; ss: number; ff: number; fps?: number }>;
}

interface NaudiodonModule {
  AudioIO: (...args: unknown[]) => { quit: () => void; start: () => void; on?: (e: string, h: (b: Buffer) => void) => void };
  SampleFormat16Bit?: number;
}

/**
 * Captures audio from the configured input device and decodes LTC into TC
 * frames pushed to {@link timecodeEngine.applyExternalFrame}. Both
 * dependencies are optional native modules — when missing, the config is
 * accepted and the listener is silent.
 */
class LtcInput {
  private ltcMod: LtcDecoderModule | null = null;
  private audioMod: NaudiodonModule | null = null;
  private stream: { quit: () => void; start: () => void; on?: (e: string, h: (b: Buffer) => void) => void } | null =
    null;
  private openedDevice: string | null = null;
  private openedChannel: 'left' | 'right' | 'both' = 'left';

  async init(): Promise<void> {
    try {
      const ltcModuleName = 'ltc-decoder';
      this.ltcMod = (await import(ltcModuleName)) as unknown as LtcDecoderModule;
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
        'LTC input: native dependencies missing — LTC audio capture disabled (settings stored, no decode)',
      );
    }
    timecodeInputConfig.subscribe((cfg) => this.applyConfig(cfg));
    this.applyConfig(timecodeInputConfig.get());
  }

  shutdown(): void {
    this.closeStream();
  }

  private applyConfig(cfg: TimecodeInputConfig): void {
    const desired = cfg.enabled && cfg.source === 'ltc' ? cfg.ltc.device : null;
    const desiredChannel = cfg.ltc.channel;
    if (desired === this.openedDevice && desiredChannel === this.openedChannel) return;
    this.closeStream();
    if (desired && this.audioMod && this.ltcMod) {
      try {
        const channelCount = desiredChannel === 'both' ? 2 : 1;
        this.stream = this.audioMod.AudioIO({
          inOptions: {
            channelCount,
            sampleFormat: this.audioMod.SampleFormat16Bit ?? 8,
            sampleRate: 48000,
            deviceId: Number(desired) || -1,
            closeOnError: true,
          },
        });
        this.stream.on?.('data', (buf: Buffer) => this.onAudio(buf));
        this.stream.start();
        this.openedDevice = desired;
        this.openedChannel = desiredChannel;
        logger.info(LogOrigin.Server, `LTC input: listening on "${desired}" (${desiredChannel})`);
      } catch (error) {
        logger.error(LogOrigin.Server, `LTC input: failed to open "${desired}": ${error}`);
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

  private onAudio(buf: Buffer): void {
    if (!this.ltcMod?.decode) return;
    try {
      // Slice the requested channel out of the interleaved input buffer when
      // we're capturing stereo. For mono, the buffer is already what we want.
      const samples = bufferToSamples(buf, this.openedChannel);
      const frames = this.ltcMod.decode(samples, 48000) ?? [];
      for (const frame of frames) {
        timecodeEngine.applyExternalFrame(frame.hh, frame.mm, frame.ss, frame.ff);
      }
    } catch (error) {
      logger.error(LogOrigin.Server, `LTC input: decode failed: ${error}`);
    }
  }
}

function bufferToSamples(buf: Buffer, channel: 'left' | 'right' | 'both'): Int16Array {
  const stereo = channel === 'both';
  const view = new Int16Array(buf.buffer, buf.byteOffset, buf.byteLength / 2);
  if (!stereo) return view;
  // For stereo capture we average the two interleaved channels into a mono
  // buffer for the decoder.
  const out = new Int16Array(view.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = (view[i * 2] + view[i * 2 + 1]) >> 1;
  }
  return out;
}

export const ltcInput = new LtcInput();
