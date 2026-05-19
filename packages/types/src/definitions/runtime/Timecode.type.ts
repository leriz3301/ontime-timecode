export type TimecodeFps = 24 | 25 | 29.97 | 30;

export type TimecodePlayback = 'stop' | 'play' | 'pause';

export type TimecodeState = {
  hh: number;
  mm: number;
  ss: number;
  ff: number;
  fps: TimecodeFps;
  playback: TimecodePlayback;
};

/** Master switch + per-protocol output configuration for the TC engine. */
export type TimecodeOutputConfig = {
  enabled: boolean;
  mtc: {
    enabled: boolean;
    /** easymidi output port name, or null when none selected */
    device: string | null;
  };
  ltc: {
    enabled: boolean;
    /** audio output device identifier, or null when none selected */
    device: string | null;
  };
};

export type TimecodeDevice = {
  /** Stable id used by the picker / persistence. */
  id: string;
  /** Human-readable name shown in the dropdown. */
  name: string;
};

export type TimecodeDevices = {
  midiOutputs: TimecodeDevice[];
  audioOutputs: TimecodeDevice[];
  midiInputs: TimecodeDevice[];
  audioInputs: TimecodeDevice[];
};

export type TimecodeAudioChannel = 'left' | 'right' | 'both';

export type TimecodeInputSource = 'mtc' | 'ltc';

/** Slave-mode configuration — when enabled, an external source drives the TC engine. */
export type TimecodeInputConfig = {
  enabled: boolean;
  source: TimecodeInputSource;
  mtc: {
    device: string | null;
  };
  ltc: {
    device: string | null;
    channel: TimecodeAudioChannel;
  };
};
