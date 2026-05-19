import express from 'express';
import type { Request, Response, Router } from 'express';
import type {
  TimecodeAudioChannel,
  TimecodeDevices,
  TimecodeFps,
  TimecodeInputConfig,
  TimecodeOutputConfig,
} from 'ontime-types';

import { listTimecodeDevices } from '../../services/timecode/devices.js';
import { timecodeInputConfig } from '../../services/timecode/inputConfig.js';
import { timecodeOutputConfig } from '../../services/timecode/outputConfig.js';
import { timecodeEngine } from '../../services/timecode/TimecodeEngine.js';

export const router: Router = express.Router();

const ALLOWED_FPS: readonly TimecodeFps[] = [24, 25, 29.97, 30];

function isAllowedFps(value: unknown): value is TimecodeFps {
  return typeof value === 'number' && (ALLOWED_FPS as readonly number[]).includes(value);
}

router.get('/fps', (_req: Request, res: Response<{ fps: TimecodeFps }>) => {
  res.status(200).json({ fps: timecodeEngine.getFps() });
});

router.post('/fps', (req: Request, res: Response<{ fps: TimecodeFps } | { message: string }>) => {
  const value = req.body?.fps;
  if (!isAllowedFps(value)) {
    res.status(400).json({ message: 'fps must be one of 24, 25, 29.97, 30' });
    return;
  }
  timecodeEngine.setFps(value);
  res.status(200).json({ fps: timecodeEngine.getFps() });
});

router.post('/start', (_req: Request, res: Response<{ ok: true }>) => {
  timecodeEngine.start();
  res.status(200).json({ ok: true });
});

router.post('/pause', (_req: Request, res: Response<{ ok: true }>) => {
  timecodeEngine.pause();
  res.status(200).json({ ok: true });
});

router.post('/stop', (_req: Request, res: Response<{ ok: true }>) => {
  timecodeEngine.stop();
  res.status(200).json({ ok: true });
});

router.get('/devices', async (_req: Request, res: Response<TimecodeDevices>) => {
  res.status(200).json(await listTimecodeDevices());
});

router.get('/output', (_req: Request, res: Response<TimecodeOutputConfig>) => {
  res.status(200).json(timecodeOutputConfig.get());
});

router.get('/input', (_req: Request, res: Response<TimecodeInputConfig>) => {
  res.status(200).json(timecodeInputConfig.get());
});

router.post('/input', (req: Request, res: Response<TimecodeInputConfig | { message: string }>) => {
  const body = (req.body ?? {}) as Partial<TimecodeInputConfig>;
  const patch: Partial<TimecodeInputConfig> = {};
  if (typeof body.enabled === 'boolean') patch.enabled = body.enabled;
  if (body.source === 'mtc' || body.source === 'ltc') patch.source = body.source;
  if (body.mtc && typeof body.mtc === 'object') {
    patch.mtc = {
      device: typeof body.mtc.device === 'string' || body.mtc.device === null ? body.mtc.device : null,
    };
  }
  if (body.ltc && typeof body.ltc === 'object') {
    const channel: TimecodeAudioChannel =
      body.ltc.channel === 'left' || body.ltc.channel === 'right' || body.ltc.channel === 'both'
        ? body.ltc.channel
        : 'left';
    patch.ltc = {
      device: typeof body.ltc.device === 'string' || body.ltc.device === null ? body.ltc.device : null,
      channel,
    };
  }
  const next = timecodeInputConfig.update(patch);
  timecodeEngine.setSlaveMode(next.enabled);
  res.status(200).json(next);
});

router.post('/output', (req: Request, res: Response<TimecodeOutputConfig | { message: string }>) => {
  const body = (req.body ?? {}) as Partial<TimecodeOutputConfig>;
  // Light validation — anything that isn't a recognised shape is ignored.
  const patch: Partial<TimecodeOutputConfig> = {};
  if (typeof body.enabled === 'boolean') patch.enabled = body.enabled;
  if (body.mtc && typeof body.mtc === 'object') {
    patch.mtc = {
      enabled: typeof body.mtc.enabled === 'boolean' ? body.mtc.enabled : false,
      device: typeof body.mtc.device === 'string' || body.mtc.device === null ? body.mtc.device : null,
    };
  }
  if (body.ltc && typeof body.ltc === 'object') {
    patch.ltc = {
      enabled: typeof body.ltc.enabled === 'boolean' ? body.ltc.enabled : false,
      device: typeof body.ltc.device === 'string' || body.ltc.device === null ? body.ltc.device : null,
    };
  }
  const next = timecodeOutputConfig.update(patch);
  res.status(200).json(next);
});

router.post('/jump', (req: Request, res: Response<{ ok: true } | { message: string }>) => {
  const body = req.body;
  const hh = Number(body?.hh);
  const mm = Number(body?.mm);
  const ss = Number(body?.ss);
  const ff = Number(body?.ff);
  const applied = timecodeEngine.jump(hh, mm, ss, ff);
  if (!applied) {
    res.status(400).json({ message: 'jump rejected: out of range or engine stopped' });
    return;
  }
  res.status(200).json({ ok: true });
});
