import { TimeField, TimeStrategy } from 'ontime-types';
import { dayInMs } from 'ontime-utils';
import { memo } from 'react';
import { IoAlertCircleOutline, IoLink, IoLockClosed, IoLockOpenOutline, IoUnlink } from 'react-icons/io5';

import IconButton from '../../../common/components/buttons/IconButton';
import * as Editor from '../../../common/components/editor-utils/EditorUtils';
import TimeInput from '../../../common/components/input/time-input/TimeInput';
import Tooltip from '../../../common/components/tooltip/Tooltip';
import { useEntryActionsContext } from '../../../common/context/EntryActionsContext';
import TimeInputGroup from './TimeInputGroup';

import style from './TimeInputFlow.module.scss';

interface TimeInputFlowProps {
  eventId: string;
  tcMode: boolean;
  timeStart: number;
  timeEnd: number;
  duration: number;
  timeStrategy: TimeStrategy;
  linkStart: boolean;
  delay: number;
  showLabels?: boolean;
  withFrames?: boolean;
  fps?: number;
  /** Minimum allowed hour for timeStart/timeEnd (group's timecodeTrack). */
  minHour?: number;
}

const MS_PER_HOUR = 3_600_000;

function applyMinHour(ms: number, minHour: number): number {
  const hour = Math.floor(ms / MS_PER_HOUR);
  if (hour >= minHour) return ms;
  return minHour * MS_PER_HOUR + (ms % MS_PER_HOUR);
}

export default memo(TimeInputFlow);
function TimeInputFlow({
  eventId,
  tcMode,
  timeStart,
  timeEnd,
  duration,
  timeStrategy,
  linkStart,
  delay,
  showLabels,
  withFrames,
  fps,
  minHour,
}: TimeInputFlowProps) {
  const { updateEntry, updateTimer } = useEntryActionsContext();

  // In sync with EventEditorTimes
  const handleSubmit = (field: TimeField, value: string) => {
    updateTimer(eventId, field, value);
  };

  // Per-field clamps applied by TimeInput before submission. Built here so the
  // input can compare the clamped ms against its current `time` and trigger
  // its own resetValue() when the clamp folds back onto the existing value
  // (the case that previously left "stale" user text in the field until refresh).
  const clampStartMs = (ms: number): number => {
    let next = Math.max(0, ms);
    if (typeof minHour === 'number') next = applyMinHour(next, minHour);
    if (next > timeEnd) next = timeEnd;
    return next;
  };

  const clampEndMs = (ms: number): number => {
    let next = Math.max(0, ms);
    if (typeof minHour === 'number') next = applyMinHour(next, minHour);
    if (next < timeStart) next = timeStart;
    return next;
  };

  const handleChangeStrategy = (timeStrategy: TimeStrategy) => {
    updateEntry({ id: eventId, timeStrategy });
  };

  const handleLink = (doLink: boolean) => {
    updateEntry({ id: eventId, linkStart: doLink });
  };

  const warnings = [];
  if (timeStart + duration > dayInMs) {
    warnings.push('Over midnight');
  }

  if (!tcMode) {
    warnings.push('Normal Event');
  }

  const hasDelay = delay !== 0;
  const isLockedEnd = timeStrategy === TimeStrategy.LockEnd;
  const isLockedDuration = timeStrategy === TimeStrategy.LockDuration;

  return (
    <>
      <div className={style.inputWrapper}>
        {showLabels && <Editor.Label className={style.sectionTitle}>Start time</Editor.Label>}
        <Editor.Label className={style.hoverLabel}>Start</Editor.Label>
        <TimeInputGroup hasDelay={hasDelay}>
          <TimeInput
            name='timeStart'
            submitHandler={handleSubmit}
            time={timeStart}
            placeholder='Start'
            align='left'
            disabled={linkStart}
            shouldFormat
            withFrames={withFrames}
            fps={fps}
            clampMs={clampStartMs}
          />
          <Tooltip
            text='Link start to previous end'
            onClick={() => handleLink(!linkStart)}
            render={<IconButton variant='subtle-white' className={linkStart ? style.active : style.inactive} />}
          >
            <span className={style.fourtyfive}>{linkStart ? <IoLink /> : <IoUnlink />}</span>
          </Tooltip>
        </TimeInputGroup>
      </div>

      <div className={style.inputWrapper}>
        {showLabels && <Editor.Label>End time</Editor.Label>}
        <Editor.Label className={style.hoverLabel}>End</Editor.Label>
        <TimeInputGroup hasDelay={hasDelay}>
          <TimeInput
            name='timeEnd'
            submitHandler={handleSubmit}
            time={timeEnd}
            placeholder='End'
            align='left'
            disabled={isLockedDuration}
            shouldFormat
            withFrames={withFrames}
            fps={fps}
            clampMs={clampEndMs}
          />
          <Tooltip
            text='Lock end'
            render={<IconButton variant='subtle-white' className={isLockedEnd ? style.active : style.inactive} />}
            onClick={() => handleChangeStrategy(TimeStrategy.LockEnd)}
            data-testid='lock__end'
          >
            {isLockedEnd ? <IoLockClosed /> : <IoLockOpenOutline />}
          </Tooltip>
        </TimeInputGroup>
      </div>

      <div className={style.inputWrapper}>
        {showLabels && <Editor.Label>Duration</Editor.Label>}
        <Editor.Label className={style.hoverLabel}>Duration</Editor.Label>
        <TimeInputGroup hasDelay={hasDelay}>
          <TimeInput
            name='duration'
            submitHandler={handleSubmit}
            time={duration}
            placeholder='Duration'
            align='left'
            disabled={isLockedEnd}
            withFrames={withFrames}
            fps={fps}
          />
          <Tooltip
            text='Lock duration'
            render={<IconButton variant='subtle-white' className={isLockedDuration ? style.active : style.inactive} />}
            onClick={() => handleChangeStrategy(TimeStrategy.LockDuration)}
            data-testid='lock__duration'
          >
            {isLockedDuration ? <IoLockClosed /> : <IoLockOpenOutline />}
          </Tooltip>
        </TimeInputGroup>
      </div>

      {warnings.length > 0 && (
        <Tooltip text={warnings.join(' - ')} className={style.timerNote} data-testid='event-warning' render={<span />}>
          <IoAlertCircleOutline />
        </Tooltip>
      )}
    </>
  );
}
