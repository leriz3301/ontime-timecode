import { Playback } from 'ontime-types';
import { useQuery } from '@tanstack/react-query';
import { IoPause, IoPlay, IoStop } from 'react-icons/io5';

import {
  getTimecodeInput,
  postTimecodePause,
  postTimecodeStart,
  postTimecodeStop,
} from '../../../../common/api/timecode';
import { useTimecode } from '../../../../common/hooks/useSocket';
import TapButton from '../tap-button/TapButton';

import style from './TimecodeControl.module.scss';

const TIMECODE_INPUT_QUERY = ['timecodeInput'];

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

export default function TimecodeControl() {
  const timecode = useTimecode();
  const display = `${pad2(timecode.hh)}:${pad2(timecode.mm)}:${pad2(timecode.ss)}:${pad2(timecode.ff)}`;

  // Slave mode: when input is enabled, the operator can't drive transport
  // locally — the buttons disable and the display reflects external TC.
  const { data: inputCfg } = useQuery({
    queryKey: TIMECODE_INPUT_QUERY,
    queryFn: ({ signal }) => getTimecodeInput({ signal }),
  });
  const slaved = Boolean(inputCfg?.enabled);

  const handlePlay = () => {
    postTimecodeStart().catch(() => {});
  };
  const handlePause = () => {
    postTimecodePause().catch(() => {});
  };
  const handleStop = () => {
    postTimecodeStop().catch(() => {});
  };

  return (
    <div className={style.grid}>
      <div className={style.display} data-testid='tc-display'>
        {display}
      </div>
      <TapButton onClick={handlePause} theme={Playback.Pause} aspect='fill' disabled={slaved}>
        <IoPause data-testid='tc-pause' />
      </TapButton>
      <TapButton onClick={handlePlay} theme={Playback.Play} aspect='fill' disabled={slaved}>
        <IoPlay data-testid='tc-play' />
      </TapButton>
      <TapButton onClick={handleStop} theme={Playback.Stop} aspect='fill' disabled={slaved}>
        <IoStop data-testid='tc-stop' />
      </TapButton>
    </div>
  );
}
