import type { TimecodeInputConfig } from 'ontime-types';

import { timecodeOutputConfig } from './outputConfig.js';

type ChangeListener = (next: TimecodeInputConfig) => void;

const DEFAULT_CONFIG: TimecodeInputConfig = {
  enabled: false,
  source: 'mtc',
  mtc: { device: null },
  ltc: { device: null, channel: 'left' },
};

class InputConfigStore {
  private config: TimecodeInputConfig = cloneConfig(DEFAULT_CONFIG);
  private listeners: Set<ChangeListener> = new Set();

  get(): TimecodeInputConfig {
    return cloneConfig(this.config);
  }

  update(patch: Partial<TimecodeInputConfig>): TimecodeInputConfig {
    const next: TimecodeInputConfig = {
      enabled: typeof patch.enabled === 'boolean' ? patch.enabled : this.config.enabled,
      source: patch.source === 'mtc' || patch.source === 'ltc' ? patch.source : this.config.source,
      mtc: {
        device:
          patch.mtc !== undefined && Object.prototype.hasOwnProperty.call(patch.mtc, 'device')
            ? (patch.mtc.device ?? null)
            : this.config.mtc.device,
      },
      ltc: {
        device:
          patch.ltc !== undefined && Object.prototype.hasOwnProperty.call(patch.ltc, 'device')
            ? (patch.ltc.device ?? null)
            : this.config.ltc.device,
        channel:
          patch.ltc && (patch.ltc.channel === 'left' || patch.ltc.channel === 'right' || patch.ltc.channel === 'both')
            ? patch.ltc.channel
            : this.config.ltc.channel,
      },
    };

    // Mutual exclusion with the output side. Turning input ON forces output OFF.
    if (next.enabled && !this.config.enabled) {
      timecodeOutputConfig.update({ enabled: false });
    }

    this.config = next;
    for (const listener of this.listeners) {
      try {
        listener(this.get());
      } catch {
        // ignore
      }
    }
    return this.get();
  }

  subscribe(listener: ChangeListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

function cloneConfig(c: TimecodeInputConfig): TimecodeInputConfig {
  return {
    enabled: c.enabled,
    source: c.source,
    mtc: { ...c.mtc },
    ltc: { ...c.ltc },
  };
}

export const timecodeInputConfig = new InputConfigStore();
