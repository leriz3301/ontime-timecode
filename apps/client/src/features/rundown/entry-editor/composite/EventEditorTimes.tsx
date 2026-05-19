import { EndAction, TimeStrategy, TimerType } from 'ontime-types';
import { parseUserTime } from 'ontime-utils';
import { memo } from 'react';
import { IoInformationCircle } from 'react-icons/io5';

import * as Editor from '../../../../common/components/editor-utils/EditorUtils';
import TimeInput from '../../../../common/components/input/time-input/TimeInput';
import Select from '../../../../common/components/select/Select';
import Switch from '../../../../common/components/switch/Switch';
import Tooltip from '../../../../common/components/tooltip/Tooltip';
import { useEntryActionsContext } from '../../../../common/context/EntryActionsContext';
import { useTimecode } from '../../../../common/hooks/useSocket';
import { millisToDelayString } from '../../../../common/utils/dateConfig';
import { formatTime } from '../../../../common/utils/time';
import TimeInputFlow from '../../time-input-flow/TimeInputFlow';

import style from '../EntryEditor.module.scss';

interface EventEditorTimesProps {
  eventId: string;
  timeStart: number;
  timeEnd: number;
  duration: number;
  timeStrategy: TimeStrategy;
  linkStart: boolean;
  countToEnd: boolean;
  tcMode: boolean;
  delay: number;
  endAction: EndAction;
  timerType: TimerType;
  timeWarning: number;
  timeDanger: number;
  /** Parent TC group's track hour (0..99). undefined when not in a TC group. */
  groupTimecodeTrack?: number;
}

type HandledActions = 'tcMode' | 'timerType' | 'endAction' | 'timeWarning' | 'timeDanger';

export default memo(EventEditorTimes);
function EventEditorTimes({
  eventId,
  timeStart,
  timeEnd,
  duration,
  timeStrategy,
  linkStart,
  countToEnd: _countToEnd,
  tcMode,
  delay,
  endAction,
  timerType,
  timeWarning,
  timeDanger,
  groupTimecodeTrack,
}: EventEditorTimesProps) {
  const { updateEntry } = useEntryActionsContext();
  const { fps } = useTimecode();
  // "Normal Event" toggle now stores into a dedicated `tcMode` field so the
  // engine's `countToEnd` flag (which drives the count-to-end timer math)
  // stays at its safe default and the main timer counts down duration.
  //   tcMode === true  ↔ Normal Event OFF ↔ TC mode (HH:MM:SS:FF, lock=End)
  //   tcMode === false ↔ Normal Event ON  ↔ free mode (HH:MM:SS, lock=Duration)
  const isNormalEvent = !tcMode;
  const useTimecodeFormat = tcMode;

  const handleSubmit = (field: HandledActions, value: string | boolean) => {
    if (field === 'tcMode') {
      const nextNormalEvent = value as boolean;
      // Default lock state follows the mode: TC mode = LockEnd, free mode = LockDuration.
      updateEntry({
        id: eventId,
        tcMode: !nextNormalEvent,
        timeStrategy: nextNormalEvent ? TimeStrategy.LockDuration : TimeStrategy.LockEnd,
      });
      return;
    }

    if (field === 'timeWarning' || field === 'timeDanger') {
      const newTime = parseUserTime(value as string);
      updateEntry({ id: eventId, [field]: newTime });
      return;
    }

    if (field === 'timerType' || field === 'endAction') {
      updateEntry({ id: eventId, [field]: value });
      return;
    }
  };

  const hasDelay = delay !== 0;
  const delayLabel = hasDelay
    ? `Event is ${millisToDelayString(delay, 'expanded')}. New schedule ${formatTime(timeStart + delay)} → ${formatTime(timeEnd + delay)}`
    : '';

  return (
    <>
      <div className={style.column}>
        <Editor.Title>Event schedule</Editor.Title>
        <div>
          <div className={style.inline}>
            <TimeInputFlow
              eventId={eventId}
              timeStart={timeStart}
              timeEnd={timeEnd}
              duration={duration}
              timeStrategy={timeStrategy}
              linkStart={linkStart}
              delay={delay}
              tcMode={tcMode}
              withFrames={useTimecodeFormat}
              fps={fps}
              minHour={groupTimecodeTrack}
              showLabels
            />
          </div>
          <div className={style.delayLabel}>{delayLabel}</div>
        </div>
      </div>

      <div className={style.column}>
        <Editor.Title>Event Behaviour</Editor.Title>
        <div className={style.splitTwo}>
          <div>
            <Editor.Label htmlFor='endAction'>End Action</Editor.Label>
            <Select
              value={endAction}
              onValueChange={(value: EndAction | null) => {
                if (value === null) return;
                handleSubmit('endAction', value);
              }}
              options={[
                { value: EndAction.None, label: 'None' },
                { value: EndAction.LoadNext, label: 'Load next event' },
                { value: EndAction.PlayNext, label: 'Play next event' },
                { value: EndAction.StopTC, label: 'Stop TC' },
              ]}
            />
          </div>
          <div>
            <Editor.Label htmlFor='tcMode'>Normal Event</Editor.Label>
            <Editor.Label className={style.switchLabel}>
              <Switch
                id='tcMode'
                checked={isNormalEvent}
                onCheckedChange={(value) => handleSubmit('tcMode', value)}
              />
              {isNormalEvent ? 'On' : 'Off'}
            </Editor.Label>
          </div>
        </div>
      </div>

      <div className={style.column}>
        <Editor.Title>
          <Tooltip
            text='Changes how the timer is displayed in different views. It is not reflected in the rundown'
            render={<span />}
          >
            Display Options
            <IoInformationCircle className={style.tooltipIcon} />
          </Tooltip>
        </Editor.Title>
        <div className={style.splitTwo}>
          <div>
            <Editor.Label htmlFor='timerType'>Timer Type</Editor.Label>
            <Select
              value={timerType}
              onValueChange={(value: TimerType | null) => {
                if (value === null) return;
                handleSubmit('timerType', value);
              }}
              options={[
                { value: TimerType.CountDown, label: 'Count down' },
                { value: TimerType.CountUp, label: 'Count up' },
                { value: TimerType.Clock, label: 'Clock' },
                { value: TimerType.None, label: 'None' },
              ]}
            />
          </div>

          <div className={style.inline}>
            <div>
              <Editor.Label htmlFor='timeWarning'>Warning Time</Editor.Label>
              <TimeInput
                id='timeWarning'
                name='timeWarning'
                submitHandler={handleSubmit}
                time={timeWarning}
                placeholder='Duration'
                withFrames={useTimecodeFormat}
                fps={fps}
              />
            </div>
            <div>
              <Editor.Label htmlFor='timeDanger'>Danger Time</Editor.Label>
              <TimeInput
                id='timeDanger'
                name='timeDanger'
                submitHandler={handleSubmit}
                time={timeDanger}
                placeholder='Duration'
                withFrames={useTimecodeFormat}
                fps={fps}
              />
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
