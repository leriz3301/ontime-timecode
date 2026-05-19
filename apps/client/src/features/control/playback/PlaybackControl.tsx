import { usePlaybackControl } from '../../../common/hooks/useSocket';
import AddTime from './add-time/AddTime';
import { AuxTimer } from './aux-timer/AuxTimer';
import PlaybackButtons from './playback-buttons/PlaybackButtons';
import PlaybackTimer from './playback-timer/PlaybackTimer';
import TimecodeControl from './timecode-control/TimecodeControl';

import style from './PlaybackControl.module.scss';

// Flip to false to expose Aux Timer 2 and 3 again. Aux Timer 1 is permanently
// replaced by the TC control in this fork.
const HIDE_OTHER_AUX_TIMERS = true;

export default function PlaybackControl() {
  const data = usePlaybackControl();

  return (
    <div className={style.mainContainer}>
      <PlaybackTimer>
        <AddTime playback={data.playback} />
      </PlaybackTimer>
      <PlaybackButtons
        playback={data.playback}
        numEvents={data.numEvents}
        selectedEventIndex={data.selectedEventIndex}
        timerPhase={data.timerPhase}
      />
      <div className={style.auxTimers}>
        <TimecodeControl />
        {!HIDE_OTHER_AUX_TIMERS && <AuxTimer index={2} />}
        {!HIDE_OTHER_AUX_TIMERS && <AuxTimer index={3} />}
      </div>
    </div>
  );
}
