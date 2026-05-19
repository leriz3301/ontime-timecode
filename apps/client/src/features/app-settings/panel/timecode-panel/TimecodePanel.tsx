import type {
  TimecodeAudioChannel,
  TimecodeDevices,
  TimecodeFps,
  TimecodeInputConfig,
  TimecodeInputSource,
  TimecodeOutputConfig,
} from 'ontime-types';
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  getTimecodeDevices,
  getTimecodeFps,
  getTimecodeInput,
  getTimecodeOutput,
  postTimecodeFps,
  postTimecodeInput,
  postTimecodeOutput,
} from '../../../../common/api/timecode';
import { maybeAxiosError } from '../../../../common/api/utils';
import Checkbox from '../../../../common/components/checkbox/Checkbox';
import RadioGroup from '../../../../common/components/radio-group/RadioGroup';
import Select from '../../../../common/components/select/Select';
import * as Panel from '../../panel-utils/PanelUtils';

const TIMECODE_FPS_QUERY = ['timecodeFps'];
const TIMECODE_OUTPUT_QUERY = ['timecodeOutput'];
const TIMECODE_INPUT_QUERY = ['timecodeInput'];
const TIMECODE_DEVICES_QUERY = ['timecodeDevices'];

const FPS_OPTIONS: { value: TimecodeFps; label: string }[] = [
  { value: 24, label: '24' },
  { value: 25, label: '25' },
  { value: 29.97, label: '29.97' },
  { value: 30, label: '30' },
];

const CHANNEL_OPTIONS: { value: TimecodeAudioChannel; label: string }[] = [
  { value: 'left', label: 'Left' },
  { value: 'right', label: 'Right' },
  { value: 'both', label: 'Both (mixed)' },
];

const SOURCE_OPTIONS: { value: TimecodeInputSource; label: string }[] = [
  { value: 'mtc', label: 'MTC (MIDI Timecode)' },
  { value: 'ltc', label: 'LTC (Audio Linear Timecode)' },
];

const DEFAULT_OUTPUT: TimecodeOutputConfig = {
  enabled: false,
  mtc: { enabled: false, device: null },
  ltc: { enabled: false, device: null },
};

const DEFAULT_INPUT: TimecodeInputConfig = {
  enabled: false,
  source: 'mtc',
  mtc: { device: null },
  ltc: { device: null, channel: 'left' },
};

const EMPTY_DEVICES: TimecodeDevices = {
  midiOutputs: [],
  audioOutputs: [],
  midiInputs: [],
  audioInputs: [],
};

export default function TimecodePanel() {
  const queryClient = useQueryClient();
  const { data: fpsData, status: fpsStatus } = useQuery({
    queryKey: TIMECODE_FPS_QUERY,
    queryFn: ({ signal }) => getTimecodeFps({ signal }),
  });

  const { data: outputData } = useQuery({
    queryKey: TIMECODE_OUTPUT_QUERY,
    queryFn: ({ signal }) => getTimecodeOutput({ signal }),
  });

  const { data: inputData } = useQuery({
    queryKey: TIMECODE_INPUT_QUERY,
    queryFn: ({ signal }) => getTimecodeInput({ signal }),
  });

  const { data: devicesData } = useQuery({
    queryKey: TIMECODE_DEVICES_QUERY,
    queryFn: ({ signal }) => getTimecodeDevices({ signal }),
    refetchOnWindowFocus: true,
  });

  const [error, setError] = useState<string>('');

  const fpsMutation = useMutation({
    mutationFn: (fps: TimecodeFps) => postTimecodeFps(fps),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: TIMECODE_FPS_QUERY }),
    onError: (err) => setError(maybeAxiosError(err)),
  });

  const outputMutation = useMutation({
    mutationFn: (patch: Partial<TimecodeOutputConfig>) => postTimecodeOutput(patch),
    onSuccess: (response) => {
      queryClient.setQueryData(TIMECODE_OUTPUT_QUERY, response.data ?? DEFAULT_OUTPUT);
      // Server enforces mutual exclusion — refresh input to reflect the side effect.
      queryClient.invalidateQueries({ queryKey: TIMECODE_INPUT_QUERY });
    },
    onError: (err) => setError(maybeAxiosError(err)),
  });

  const inputMutation = useMutation({
    mutationFn: (patch: Partial<TimecodeInputConfig>) => postTimecodeInput(patch),
    onSuccess: (response) => {
      queryClient.setQueryData(TIMECODE_INPUT_QUERY, response.data ?? DEFAULT_INPUT);
      queryClient.invalidateQueries({ queryKey: TIMECODE_OUTPUT_QUERY });
    },
    onError: (err) => setError(maybeAxiosError(err)),
  });

  useEffect(() => {
    if (fpsMutation.isPending || outputMutation.isPending || inputMutation.isPending) setError('');
  }, [fpsMutation.isPending, outputMutation.isPending, inputMutation.isPending]);

  const isLoading = fpsStatus === 'pending';
  const currentFps: TimecodeFps = fpsData?.fps ?? 25;
  const output = outputData ?? DEFAULT_OUTPUT;
  const input = inputData ?? DEFAULT_INPUT;
  const devices = devicesData ?? EMPTY_DEVICES;

  const midiOutputOptions = devices.midiOutputs.length === 0
    ? [{ value: '__none__', label: 'No MIDI output detected', disabled: true }]
    : devices.midiOutputs.map((d) => ({ value: d.id, label: d.name }));
  const audioOutputOptions = devices.audioOutputs.length === 0
    ? [{ value: '__none__', label: 'No audio output detected', disabled: true }]
    : devices.audioOutputs.map((d) => ({ value: d.id, label: d.name }));
  const midiInputOptions = devices.midiInputs.length === 0
    ? [{ value: '__none__', label: 'No MIDI input detected', disabled: true }]
    : devices.midiInputs.map((d) => ({ value: d.id, label: d.name }));
  const audioInputOptions = devices.audioInputs.length === 0
    ? [{ value: '__none__', label: 'No audio input detected', disabled: true }]
    : devices.audioInputs.map((d) => ({ value: d.id, label: d.name }));

  return (
    <>
      <Panel.Header>Timecode</Panel.Header>
      <Panel.Section>
        <Panel.Card>
          <Panel.SubHeader>Generator settings</Panel.SubHeader>
          <Panel.Loader isLoading={isLoading} />
          {error && <Panel.Error>{error}</Panel.Error>}
          <Panel.Divider />
          <Panel.Section>
            <Panel.ListGroup>
              <Panel.ListItem>
                <Panel.Field
                  title='Frame rate'
                  description='Frames per second used by the SMPTE timecode generator and both MTC/LTC inputs and outputs'
                />
                <Select
                  value={currentFps}
                  disabled={isLoading || fpsMutation.isPending}
                  onValueChange={(value: TimecodeFps | null) => {
                    if (value === null || value === currentFps) return;
                    fpsMutation.mutate(value);
                  }}
                  options={FPS_OPTIONS}
                />
              </Panel.ListItem>
            </Panel.ListGroup>
          </Panel.Section>
        </Panel.Card>
      </Panel.Section>

      <Panel.Section>
        <Panel.Card>
          <Panel.SubHeader>Output</Panel.SubHeader>
          <Panel.Divider />
          <Panel.Section>
            <Panel.ListGroup>
              <Panel.ListItem>
                <Panel.Field
                  title='Enable Output'
                  description='Master switch — turning this on disables Input (master mode)'
                />
                <Checkbox
                  checked={output.enabled}
                  onCheckedChange={(checked) =>
                    outputMutation.mutate({ enabled: Boolean(checked) })
                  }
                />
              </Panel.ListItem>
              {output.enabled && (
                <>
                  <Panel.ListItem>
                    <Panel.Field
                      title='MTC'
                      description='Send SMPTE MIDI Timecode (Quarter Frame + Full Frame) to a MIDI output'
                    />
                    <Checkbox
                      checked={output.mtc.enabled}
                      onCheckedChange={(checked) =>
                        outputMutation.mutate({ mtc: { enabled: Boolean(checked), device: output.mtc.device } })
                      }
                    />
                  </Panel.ListItem>
                  {output.mtc.enabled && (
                    <Panel.ListItem>
                      <Panel.Field title='MIDI device' description='Pick the MIDI output that should receive MTC' />
                      <Select
                        value={output.mtc.device ?? ''}
                        onValueChange={(value: string | null) => {
                          if (value === null || value === '__none__') return;
                          outputMutation.mutate({ mtc: { enabled: true, device: value } });
                        }}
                        options={midiOutputOptions}
                      />
                    </Panel.ListItem>
                  )}
                  <Panel.ListItem>
                    <Panel.Field
                      title='LTC'
                      description='Generate Linear Timecode audio and route it to an audio output'
                    />
                    <Checkbox
                      checked={output.ltc.enabled}
                      onCheckedChange={(checked) =>
                        outputMutation.mutate({ ltc: { enabled: Boolean(checked), device: output.ltc.device } })
                      }
                    />
                  </Panel.ListItem>
                  {output.ltc.enabled && (
                    <Panel.ListItem>
                      <Panel.Field title='Audio device' description='Pick the audio output that should receive LTC' />
                      <Select
                        value={output.ltc.device ?? ''}
                        onValueChange={(value: string | null) => {
                          if (value === null || value === '__none__') return;
                          outputMutation.mutate({ ltc: { enabled: true, device: value } });
                        }}
                        options={audioOutputOptions}
                      />
                    </Panel.ListItem>
                  )}
                </>
              )}
            </Panel.ListGroup>
          </Panel.Section>
        </Panel.Card>
      </Panel.Section>

      <Panel.Section>
        <Panel.Card>
          <Panel.SubHeader>Input</Panel.SubHeader>
          <Panel.Divider />
          <Panel.Section>
            <Panel.ListGroup>
              <Panel.ListItem>
                <Panel.Field
                  title='Enable Input'
                  description='Slave mode — the engine follows an external source. Turning this on disables Output.'
                />
                <Checkbox
                  checked={input.enabled}
                  onCheckedChange={(checked) =>
                    inputMutation.mutate({ enabled: Boolean(checked) })
                  }
                />
              </Panel.ListItem>
              {input.enabled && (
                <>
                  <Panel.ListItem>
                    <Panel.Field title='Source' description='Which protocol drives the timecode engine' />
                    <RadioGroup
                      value={input.source}
                      onValueChange={(value: TimecodeInputSource) =>
                        inputMutation.mutate({ source: value })
                      }
                      items={SOURCE_OPTIONS}
                      orientation='horizontal'
                    />
                  </Panel.ListItem>
                  {input.source === 'mtc' && (
                    <Panel.ListItem>
                      <Panel.Field title='MIDI device' description='Pick the MIDI input that emits MTC' />
                      <Select
                        value={input.mtc.device ?? ''}
                        onValueChange={(value: string | null) => {
                          if (value === null || value === '__none__') return;
                          inputMutation.mutate({ mtc: { device: value } });
                        }}
                        options={midiInputOptions}
                      />
                    </Panel.ListItem>
                  )}
                  {input.source === 'ltc' && (
                    <>
                      <Panel.ListItem>
                        <Panel.Field title='Audio device' description='Pick the audio input that carries LTC' />
                        <Select
                          value={input.ltc.device ?? ''}
                          onValueChange={(value: string | null) => {
                            if (value === null || value === '__none__') return;
                            inputMutation.mutate({ ltc: { device: value, channel: input.ltc.channel } });
                          }}
                          options={audioInputOptions}
                        />
                      </Panel.ListItem>
                      <Panel.ListItem>
                        <Panel.Field title='Channel' description='Which channel of the audio input carries LTC' />
                        <Select
                          value={input.ltc.channel}
                          onValueChange={(value: TimecodeAudioChannel | null) => {
                            if (value === null) return;
                            inputMutation.mutate({ ltc: { device: input.ltc.device, channel: value } });
                          }}
                          options={CHANNEL_OPTIONS}
                        />
                      </Panel.ListItem>
                    </>
                  )}
                </>
              )}
            </Panel.ListGroup>
          </Panel.Section>
        </Panel.Card>
      </Panel.Section>
    </>
  );
}
