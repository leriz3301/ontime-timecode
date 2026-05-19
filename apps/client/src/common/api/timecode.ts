import axios, { AxiosResponse } from 'axios';
import type { TimecodeDevices, TimecodeFps, TimecodeInputConfig, TimecodeOutputConfig } from 'ontime-types';

import { apiEntryUrl } from './constants';
import type { RequestOptions } from './requestOptions';

const timecodePath = `${apiEntryUrl}/timecode`;

export async function getTimecodeFps(options?: RequestOptions): Promise<{ fps: TimecodeFps }> {
  const res = await axios.get(`${timecodePath}/fps`, { signal: options?.signal });
  return res.data;
}

export async function postTimecodeFps(fps: TimecodeFps): Promise<AxiosResponse<{ fps: TimecodeFps }>> {
  return axios.post(`${timecodePath}/fps`, { fps });
}

export async function postTimecodeStart() {
  return axios.post(`${timecodePath}/start`);
}

export async function postTimecodePause() {
  return axios.post(`${timecodePath}/pause`);
}

export async function postTimecodeStop() {
  return axios.post(`${timecodePath}/stop`);
}

export async function postTimecodeJump(payload: { hh: number; mm: number; ss: number; ff: number }) {
  return axios.post(`${timecodePath}/jump`, payload);
}

export async function getTimecodeDevices(options?: RequestOptions): Promise<TimecodeDevices> {
  const res = await axios.get(`${timecodePath}/devices`, { signal: options?.signal });
  return res.data;
}

export async function getTimecodeOutput(options?: RequestOptions): Promise<TimecodeOutputConfig> {
  const res = await axios.get(`${timecodePath}/output`, { signal: options?.signal });
  return res.data;
}

export async function postTimecodeOutput(
  config: Partial<TimecodeOutputConfig>,
): Promise<AxiosResponse<TimecodeOutputConfig>> {
  return axios.post(`${timecodePath}/output`, config);
}

export async function getTimecodeInput(options?: RequestOptions): Promise<TimecodeInputConfig> {
  const res = await axios.get(`${timecodePath}/input`, { signal: options?.signal });
  return res.data;
}

export async function postTimecodeInput(
  config: Partial<TimecodeInputConfig>,
): Promise<AxiosResponse<TimecodeInputConfig>> {
  return axios.post(`${timecodePath}/input`, config);
}
