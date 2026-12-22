import { InputError } from './errors.js';
import { addDays, addWorkingDays, isDay } from './dates.js';
import { decoratePitch, findPitch } from './pitches.js';
import { eventFollowUpsDue } from './events.js';
import { getAheadOf } from './seasons.js';

export { addWorkingDays };

// After the one follow-up, wait this many days before offering to close it as No reply.
export const CLOSE_AFTER_DAYS = 7;

// You sent your one follow-up on `on`. A second one is refused.
export function markFollowedUp(data, id, body = {}, { now = () => new Date() } = {}) {
  const pitch = findPitch(data, id);
  if (pitch.status !== 'sent') throw new InputError(409, `Only a sent pitch can be followed up (this one is ${pitch.status})`);
  if ((pitch.followUps ?? 0) >= 1) throw new InputError(409, 'You already followed up once on this pitch');
  if (!isDay(body.on)) throw new InputError(400, 'Give the date you followed up (YYYY-MM-DD)');
  const at = now().toISOString();
  pitch.history.push({ status: 'sent', at, followUp: true, prevFollowUpOn: pitch.followUpOn ?? null });
  pitch.followUps = 1;
  pitch.followedUpOn = body.on;
  pitch.followUpOn = addDays(body.on, CLOSE_AFTER_DAYS);
  pitch.updatedAt = at;
  return pitch;
}

export function todayOf(data, { today, brandId } = {}) {
  // While a crisis is open, follow-up nudges stop.
  const crisis = (data.crises ?? []).find((c) => c.status === 'open');
  const mine = data.pitches.filter((p) => !brandId || p.brandId === brandId);
  const due = (p) => p.status === 'sent' && p.followUpOn && p.followUpOn <= today;
  const byDay = (a, b) => (a.followUpOn ?? '').localeCompare(b.followUpOn ?? '');
  const recent = (a, b) => b.updatedAt.localeCompare(a.updatedAt);
  const out = (list) => list.map((p) => decoratePitch(data, p));
  return {
    today,
    paused: crisis ? { id: crisis.id, title: crisis.title } : null,
    followUpsDue: crisis ? [] : out(mine.filter((p) => due(p) && !(p.followUps >= 1)).sort(byDay)),
    noReplyDue: crisis ? [] : out(mine.filter((p) => due(p) && p.followUps >= 1).sort(byDay)),
    readyToSend: out(mine.filter((p) => p.status === 'ready').sort(recent)),
    repliesWaiting: out(mine.filter((p) => p.status === 'replied').sort(recent)),
    eventFollowUps: crisis ? [] : eventFollowUpsDue(data, { today, brandId }),
    // Planning ahead isn't a nudge to anyone, so it carries on during a crisis.
    getAhead: getAheadOf(data, { today, brandId }),
  };
}
