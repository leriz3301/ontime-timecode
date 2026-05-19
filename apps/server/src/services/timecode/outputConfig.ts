import type { TimecodeOutputConfig } from 'ontime-types';

type ChangeListener = (next: TimecodeOutputConfig) => void;

// Lazy reference to the input store to avoid a static circular import
// (inputConfig already imports outputConfig). Pulled on demand the first
// time we need to enforce mutual exclusion.
let inputStoreRef: { update: (patch: { enabled: boolean }) => unknown } | null = null;
async function loadInputStore() {
  if (inputStoreRef) return inputStoreRef;
  const mod = await import('./inputConfig.js');
  inputStoreRef = mod.timecodeInputConfig;
  return inputStoreRef;
}

const DEFAULT_CONFIG: TimecodeOutputConfig = {
  enabled: false,
  mtc: { enabled: false, device: null },
  ltc: { enabled: false, device: null },
};

class OutputConfigStore {
  private config: TimecodeOutputConfig = { ...DEFAULT_CONFIG, mtc: { ...DEFAULT_CONFIG.mtc }, ltc: { ...DEFAULT_CONFIG.ltc } };
  private listeners: Set<ChangeListener> = new Set();

  get(): TimecodeOutputConfig {
    return {
      enabled: this.config.enabled,
      mtc: { ...this.config.mtc },
      ltc: { ...this.config.ltc },
    };
  }

  update(patch: Partial<TimecodeOutputConfig>): TimecodeOutputConfig {
    const next: TimecodeOutputConfig = {
      enabled: typeof patch.enabled === 'boolean' ? patch.enabled : this.config.enabled,
      mtc: {
        enabled: typeof patch.mtc?.enabled === 'boolean' ? patch.mtc.enabled : this.config.mtc.enabled,
        device:
          patch.mtc !== undefined && Object.prototype.hasOwnProperty.call(patch.mtc, 'device')
            ? (patch.mtc.device ?? null)
            : this.config.mtc.device,
      },
      ltc: {
        enabled: typeof patch.ltc?.enabled === 'boolean' ? patch.ltc.enabled : this.config.ltc.enabled,
        device:
          patch.ltc !== undefined && Object.prototype.hasOwnProperty.call(patch.ltc, 'device')
            ? (patch.ltc.device ?? null)
            : this.config.ltc.device,
      },
    };
    // Mutual exclusion with the input side: enabling output forces input OFF.
    if (next.enabled && !this.config.enabled) {
      void loadInputStore().then((store) => store.update({ enabled: false }));
    }

    this.config = next;
    for (const listener of this.listeners) {
      try {
        listener(this.get());
      } catch {
        // never let a listener take down the store
      }
    }
    return this.get();
  }

  subscribe(listener: ChangeListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

export const timecodeOutputConfig = new OutputConfigStore();
