import { EntryId, OntimeEntry, OntimeGroup, isOntimeEvent, isPlayableEvent } from 'ontime-types';

import { timecodeEngine } from './TimecodeEngine.js';

const MS_PER_HOUR = 3_600_000;

type GroupGetter = (groupId: EntryId) => OntimeGroup | null;
type EventGetter = (entryId: EntryId) => OntimeEntry | null;
type Trigger = (eventId: EntryId) => void;

/**
 * Drives event activation inside a "timecode group" by watching every tick of
 * the TimecodeEngine and triggering an event when the running TC clock
 * reaches that event's timeStart.
 *
 * Wired up from app bootstrap to avoid circular imports with runtimeService.
 */
class TimecodeMatchingEngine {
  private activeGroupId: EntryId | null = null;
  private fired: Set<EntryId> = new Set();
  private lastTickMs = 0;

  private getGroup: GroupGetter | null = null;
  private getEntry: EventGetter | null = null;
  private trigger: Trigger | null = null;

  setDependencies(deps: { getGroup: GroupGetter; getEntry: EventGetter; trigger: Trigger }): void {
    this.getGroup = deps.getGroup;
    this.getEntry = deps.getEntry;
    this.trigger = deps.trigger;
  }

  getActiveGroupId(): EntryId | null {
    return this.activeGroupId;
  }

  /**
   * Arm the matching engine on a TC group and start the TC engine at the
   * track-hour anchor (HH:00:00:00 in ms).
   */
  setActiveGroup(groupId: EntryId, trackHour: number): void {
    if (this.activeGroupId === groupId) return; // already armed, leave state alone
    this.activeGroupId = groupId;
    this.fired = new Set();
    const safeHour = Math.max(0, Math.min(99, Math.floor(trackHour)));
    const elapsedMs = safeHour * MS_PER_HOUR;
    this.lastTickMs = elapsedMs;
    timecodeEngine.startAtMs(elapsedMs);
  }

  /**
   * Drop the active group binding. The caller decides whether to pause/stop
   * the engine separately (e.g. EndAction.StopTC pauses; manual stop resets).
   */
  clearActiveGroup(): void {
    this.activeGroupId = null;
    this.fired = new Set();
    this.lastTickMs = 0;
  }

  /**
   * Mark every event in the active group whose timeStart <= {@link elapsedMs}
   * as already-fired, so a forward jump (e.g. operator clicks Next) does not
   * cause the matching engine to retroactively trigger every earlier event.
   * Also advances lastTickMs so the next tick is treated as forward motion
   * from this point.
   */
  markFiredUpTo(elapsedMs: number): void {
    if (this.activeGroupId === null || !this.getGroup || !this.getEntry) return;
    const group = this.getGroup(this.activeGroupId);
    if (!group) return;
    for (const entryId of group.entries) {
      const entry = this.getEntry(entryId);
      if (!entry || !isOntimeEvent(entry)) continue;
      if (entry.timeStart <= elapsedMs) {
        this.fired.add(entryId);
      }
    }
    this.lastTickMs = elapsedMs;
  }

  /**
   * Called by the TimecodeEngine on each emit. Scans the active group's
   * direct children and triggers any event whose timeStart has been reached.
   */
  handleTick(elapsedMs: number): void {
    if (this.activeGroupId === null || !this.getGroup || !this.getEntry || !this.trigger) return;

    // ignore backwards jumps so we don't replay events on a seek-back
    if (elapsedMs < this.lastTickMs) {
      this.lastTickMs = elapsedMs;
      return;
    }
    this.lastTickMs = elapsedMs;

    const group = this.getGroup(this.activeGroupId);
    if (!group) return;

    for (const entryId of group.entries) {
      if (this.fired.has(entryId)) continue;
      const entry = this.getEntry(entryId);
      if (!entry || !isOntimeEvent(entry) || !isPlayableEvent(entry)) continue;
      if (entry.timeStart <= elapsedMs) {
        this.fired.add(entryId);
        this.trigger(entryId);
      }
    }
  }
}

export const timecodeMatchingEngine = new TimecodeMatchingEngine();
