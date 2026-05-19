import type { TimecodeDevice, TimecodeDevices } from 'ontime-types';

/**
 * Lists MIDI output ports via easymidi. easymidi is an optional native
 * dependency — if the install failed (no build toolchain on this OS) we
 * fall back to an empty list and the UI shows "No devices available".
 */
async function listMidiOutputs(): Promise<TimecodeDevice[]> {
  try {
    const easymidi = (await import('easymidi')) as unknown as { getOutputs: () => string[] };
    const ports = easymidi.getOutputs?.() ?? [];
    return ports.map((name) => ({ id: name, name }));
  } catch {
    return [];
  }
}

async function listMidiInputs(): Promise<TimecodeDevice[]> {
  try {
    const easymidi = (await import('easymidi')) as unknown as { getInputs: () => string[] };
    const ports = easymidi.getInputs?.() ?? [];
    return ports.map((name) => ({ id: name, name }));
  } catch {
    return [];
  }
}

/**
 * Lists audio output devices via naudiodon (PortAudio bindings). Native +
 * optional — when unavailable we return a single "System default" placeholder
 * so the dropdown is never empty.
 */
async function listAudioOutputs(): Promise<TimecodeDevice[]> {
  try {
    const naudiodon = (await import('naudiodon')) as unknown as {
      getDevices: () => Array<{
        id: number;
        name: string;
        maxOutputChannels: number;
        maxInputChannels: number;
        hostAPIName?: string;
      }>;
    };
    const all = naudiodon.getDevices?.() ?? [];
    const outputs = all.filter((d) => (d.maxOutputChannels ?? 0) > 0);
    if (outputs.length === 0) {
      return [{ id: 'default', name: 'System default' }];
    }
    return outputs.map((d) => ({
      id: `${d.id}`,
      name: d.hostAPIName ? `${d.name} (${d.hostAPIName})` : d.name,
    }));
  } catch {
    return [{ id: 'default', name: 'System default' }];
  }
}

async function listAudioInputs(): Promise<TimecodeDevice[]> {
  try {
    const naudiodon = (await import('naudiodon')) as unknown as {
      getDevices: () => Array<{
        id: number;
        name: string;
        maxOutputChannels: number;
        maxInputChannels: number;
        hostAPIName?: string;
      }>;
    };
    const all = naudiodon.getDevices?.() ?? [];
    const inputs = all.filter((d) => (d.maxInputChannels ?? 0) > 0);
    if (inputs.length === 0) {
      return [{ id: 'default', name: 'System default' }];
    }
    return inputs.map((d) => ({
      id: `${d.id}`,
      name: d.hostAPIName ? `${d.name} (${d.hostAPIName})` : d.name,
    }));
  } catch {
    return [{ id: 'default', name: 'System default' }];
  }
}

export async function listTimecodeDevices(): Promise<TimecodeDevices> {
  const [midiOutputs, audioOutputs, midiInputs, audioInputs] = await Promise.all([
    listMidiOutputs(),
    listAudioOutputs(),
    listMidiInputs(),
    listAudioInputs(),
  ]);
  return { midiOutputs, audioOutputs, midiInputs, audioInputs };
}
