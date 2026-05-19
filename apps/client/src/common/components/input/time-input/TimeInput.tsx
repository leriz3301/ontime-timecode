import { millisToString, parseUserTime } from 'ontime-utils';
import { FocusEvent, KeyboardEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { cx } from '../../../utils/styleUtils';
import { formatTime, getFormatFromSettings } from '../../../utils/time';
import Input from '../input/Input';

import style from './TimeInput.module.scss';

interface TimeInputProps<T extends string> {
  id?: T;
  name: T;
  submitHandler: (field: T, value: string) => void;
  time?: number;
  placeholder?: string;
  disabled?: boolean;
  align?: 'left' | 'center';
  delayed?: boolean;
  className?: string;
  shouldFormat?: boolean;
  /** When set, parse / format the value as SMPTE HH:MM:SS:FF using {@link fps} */
  withFrames?: boolean;
  fps?: number;
  /**
   * Optional clamp applied to the parsed milliseconds before submission.
   * If the clamp returns the same value as the current {@link time}, the
   * submit is treated as a no-op so the input resets to the live value.
   */
  clampMs?: (ms: number) => number;
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

function formatTimecodeFromMs(ms: number, fps: number): string {
  if (!Number.isFinite(ms) || ms < 0) return '00:00:00:00';
  const framesPerSecond = Math.round(fps);
  const totalFrames = Math.round((ms * fps) / 1000);
  const ff = totalFrames % framesPerSecond;
  const totalSeconds = Math.floor(totalFrames / framesPerSecond);
  const ss = totalSeconds % 60;
  const mm = Math.floor(totalSeconds / 60) % 60;
  const hh = Math.floor(totalSeconds / 3600);
  return `${pad2(hh)}:${pad2(mm)}:${pad2(ss)}:${pad2(ff)}`;
}

function parseTimecodeToMs(value: string, fps: number): number | null {
  const match = value.trim().match(/^(\d{1,2}):(\d{1,2}):(\d{1,2}):(\d{1,2})$/);
  if (!match) return null;
  const hh = Number(match[1]);
  const mm = Number(match[2]);
  const ss = Number(match[3]);
  const ff = Number(match[4]);
  const framesPerSecond = Math.round(fps);
  if (hh > 99 || mm > 59 || ss > 59 || ff >= framesPerSecond) return null;
  const totalFrames = (hh * 3600 + mm * 60 + ss) * framesPerSecond + ff;
  return Math.round((totalFrames * 1000) / fps);
}

export default function TimeInput<T extends string>({
  id,
  name,
  submitHandler,
  time,
  placeholder,
  disabled,
  align = 'center',
  delayed,
  className,
  shouldFormat,
  withFrames,
  fps,
  clampMs,
}: TimeInputProps<T>) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [value, setValue] = useState<string>('');
  const ignoreChange = useRef(false);
  const formatAs12Hr = useMemo(() => shouldFormat && getFormatFromSettings() === '12', [shouldFormat]);
  const isTimecodeMode = Boolean(withFrames && fps);

  /**
   * @description Resets input value to given
   */
  const resetValue = useCallback(() => {
    if (typeof time !== 'number' || isNaN(time)) {
      setValue(isTimecodeMode ? '00:00:00:00' : '00:00:00');
    } else if (isTimecodeMode && fps) {
      setValue(formatTimecodeFromMs(time, fps));
    } else if (shouldFormat) {
      setValue(formatTime(time));
    } else {
      setValue(millisToString(time));
    }
  }, [time, shouldFormat, isTimecodeMode, fps]);

  /**
   * @description Selects input text on focus
   */
  const handleFocus = useCallback(() => {
    inputRef.current?.select();
  }, []);

  /**
   * @description Submit handler
   * @param {string} newValue
   */
  const handleSubmit = useCallback(
    (newValue: string) => {
      // Check if there is anything there
      if (newValue === '') {
        return false;
      }

      // we dont know the values in the rundown, escalate to handler
      if (newValue.startsWith('p') || newValue.startsWith('+')) {
        submitHandler(name, newValue);
        return true;
      }

      let ms: number | null;
      if (isTimecodeMode && fps) {
        ms = parseTimecodeToMs(newValue, fps);
      } else {
        ms = parseUserTime(newValue);
      }
      if (ms === null || !Number.isFinite(ms)) {
        return false;
      }

      const resolvedMs = clampMs ? clampMs(ms) : ms;
      if (resolvedMs === time) {
        return false;
      }

      submitHandler(name, `@${resolvedMs}`);
      return true;
    },
    [name, submitHandler, time, isTimecodeMode, fps, clampMs],
  );

  /**
   * @description Prepare time fields
   * @param {string} value string to be parsed
   */
  const validateAndSubmit = useCallback(
    (newValue: string) => {
      const success = handleSubmit(newValue);
      if (!success) {
        resetValue();
      }
    },
    [handleSubmit, resetValue],
  );

  /**
   * @description Handles common keys for submit and cancel
   * @param {KeyboardEvent} event
   */
  const onKeyDownHandler = useCallback(
    (event: KeyboardEvent<HTMLInputElement>) => {
      if (event.key === 'Enter') {
        inputRef.current?.blur();
      }
      if (event.key === 'Escape') {
        ignoreChange.current = true;
        inputRef.current?.blur();
        resetValue();
      }
    },
    [resetValue],
  );

  const onBlurHandler = useCallback(
    (event: FocusEvent<HTMLInputElement>) => {
      if (ignoreChange.current) {
        ignoreChange.current = false;
        return;
      }
      validateAndSubmit((event.target as HTMLInputElement).value);
    },
    [validateAndSubmit],
  );

  useEffect(() => {
    resetValue();
  }, [resetValue]);

  return (
    <Input
      id={id}
      disabled={disabled}
      ref={inputRef}
      data-testid={`time-input-${name}`}
      className={cx([style.timeInput, delayed && style.delayed, className])}
      placeholder={placeholder}
      onFocus={handleFocus}
      onChange={(event) => setValue(event.target.value)}
      onBlur={onBlurHandler}
      onKeyDown={onKeyDownHandler}
      value={value}
      maxLength={isTimecodeMode ? 11 : formatAs12Hr ? 11 : 8}
      style={{
        textAlign: align,
        width: isTimecodeMode ? '8em' : formatAs12Hr ? '7.5em' : '6.5em',
      }}
    />
  );
}
