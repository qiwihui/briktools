import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  BellOff,
  Flag,
  Pause,
  Play,
  Plus,
  RotateCcw,
  SkipForward,
  Trash2,
} from 'lucide-react';
import {
  BrutalButton,
  BrutalInput,
  BrutalSelect,
  BrutalTabs,
  BrutalToggle,
  CopyButton,
} from '../../components/ui';
import type { ToolEngineProps } from '../../types/tool';

type DateTimeMode =
  | 'time-calculator'
  | 'date-difference'
  | 'timezone-converter'
  | 'world-clock'
  | 'week-number'
  | 'iso-8601-formatter'
  | 'relative-time'
  | 'countdown-timer'
  | 'duration-calculator'
  | 'working-days'
  | 'add-days'
  | 'stopwatch'
  | 'timer'
  | 'pomodoro-timer';

const MODE_TABS: { id: DateTimeMode; label: string }[] = [
  { id: 'time-calculator', label: 'Time Calc' },
  { id: 'date-difference', label: 'Date Diff' },
  { id: 'timezone-converter', label: 'Timezone' },
  { id: 'world-clock', label: 'World Clock' },
  { id: 'week-number', label: 'Week #' },
  { id: 'iso-8601-formatter', label: 'ISO 8601' },
  { id: 'relative-time', label: 'Relative' },
  { id: 'countdown-timer', label: 'Countdown' },
  { id: 'duration-calculator', label: 'Duration' },
  { id: 'working-days', label: 'Work Days' },
  { id: 'add-days', label: 'Add Days' },
  { id: 'stopwatch', label: 'Stopwatch' },
  { id: 'timer', label: 'Timer' },
  { id: 'pomodoro-timer', label: 'Pomodoro' },
];

const FALLBACK_TIMEZONES = [
  'UTC',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'America/Toronto',
  'America/Sao_Paulo',
  'Europe/London',
  'Europe/Paris',
  'Europe/Berlin',
  'Europe/Zurich',
  'Asia/Dubai',
  'Asia/Kolkata',
  'Asia/Singapore',
  'Asia/Shanghai',
  'Asia/Tokyo',
  'Asia/Seoul',
  'Australia/Sydney',
  'Pacific/Auckland',
];

function getAvailableTimezones(): string[] {
  try {
    const intlAny = Intl as unknown as { supportedValuesOf?: (k: string) => string[] };
    const list = intlAny.supportedValuesOf?.('timeZone');
    if (list && list.length > 0) return list;
  } catch {
    // Fallback below
  }
  return FALLBACK_TIMEZONES;
}

function getLocalZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

function pad2(n: number): string {
  return String(Math.floor(Math.abs(n))).padStart(2, '0');
}

function toLocalDateStr(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function toLocalDateTimeStr(d: Date): string {
  return `${toLocalDateStr(d)}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

function playGentleChime(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = [523.25, 659.25, 783.99]; // C5, E5, G5
    const now = ctx.currentTime;
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.16);
      gain.gain.setValueAtTime(0.0001, now + idx * 0.16);
      gain.gain.exponentialRampToValueAtTime(0.18, now + idx * 0.16 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.16 + 0.8);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.16);
      osc.stop(now + idx * 0.16 + 0.85);
    });
    window.setTimeout(() => void ctx.close(), 1500);
  } catch {
    // Ignore audio context errors when autoplay policy blocks
  }
}

function getZoneParts(epochMs: number, timeZone: string) {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  const parts = fmt.formatToParts(new Date(epochMs));
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return {
    year: get('year'),
    month: get('month'),
    day: get('day'),
    hour: get('hour'),
    minute: get('minute'),
    second: get('second'),
  };
}

function wallClockInZoneToUtcMs(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string
): number {
  const targetUtc = Date.UTC(year, month - 1, day, hour, minute, 0);
  const p1 = getZoneParts(targetUtc, timeZone);
  const asUtc1 = Date.UTC(p1.year, p1.month - 1, p1.day, p1.hour, p1.minute, p1.second);
  let instant = targetUtc - (asUtc1 - targetUtc);
  const p2 = getZoneParts(instant, timeZone);
  const asUtc2 = Date.UTC(p2.year, p2.month - 1, p2.day, p2.hour, p2.minute, p2.second);
  instant += targetUtc - asUtc2;
  return instant;
}

function getZoneOffsetMinutes(epochMs: number, timeZone: string): number {
  const p = getZoneParts(epochMs, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((asUtc - epochMs) / 60000);
}

function formatOffsetLabel(offsetMin: number): string {
  const sign = offsetMin >= 0 ? '+' : '-';
  const abs = Math.abs(offsetMin);
  return `UTC${sign}${pad2(Math.floor(abs / 60))}:${pad2(abs % 60)}`;
}

function getISOWeekInfo(date: Date): {
  week: number;
  weekYear: number;
  dayOfYear: number;
  quarter: number;
  isLeap: boolean;
  daysInYear: number;
  weekStart: Date;
  weekEnd: Date;
} {
  const utc = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = utc.getUTCDay() || 7;
  const weekStart = new Date(utc);
  weekStart.setUTCDate(utc.getUTCDate() - dayNum + 1);
  const weekEnd = new Date(weekStart);
  weekEnd.setUTCDate(weekStart.getUTCDate() + 6);

  const thursday = new Date(utc);
  thursday.setUTCDate(utc.getUTCDate() + 4 - dayNum);
  const weekYear = thursday.getUTCFullYear();
  const yearStart = new Date(Date.UTC(weekYear, 0, 1));
  const week = Math.ceil(((thursday.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);

  const calYear = date.getFullYear();
  const calStart = Date.UTC(calYear, 0, 1);
  const dayOfYear = Math.floor((utc.getTime() - calStart) / 86400000) + 1;
  const isLeap = (calYear % 4 === 0 && calYear % 100 !== 0) || calYear % 400 === 0;
  const daysInYear = isLeap ? 366 : 365;
  const quarter = Math.floor(date.getMonth() / 3) + 1;

  return { week, weekYear, dayOfYear, quarter, isLeap, daysInYear, weekStart, weekEnd };
}

function parseHMS(str: string): number | null {
  const parts = str.trim().split(':').map(Number);
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return null;
  if (parts.length === 2) return parts[0] * 3600 + parts[1] * 60;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return null;
}

function formatDurationHMS(totalSec: number): string {
  const sign = totalSec < 0 ? '-' : '';
  const abs = Math.abs(Math.round(totalSec));
  const h = Math.floor(abs / 3600);
  const m = Math.floor((abs % 3600) / 60);
  const s = abs % 60;
  return `${sign}${pad2(h)}:${pad2(m)}:${pad2(s)}`;
}

// ============================================================================
// Mode Panels
// ============================================================================

const TimeCalculatorPanel: React.FC<{ onStatus?: (s: string) => void }> = ({ onStatus }) => {
  const [t1, setT1] = useState('09:30:00');
  const [op, setOp] = useState<'+' | '-'>('+');
  const [addH, setAddH] = useState('2');
  const [addM, setAddM] = useState('45');
  const [addS, setAddS] = useState('30');

  const res = useMemo(() => {
    const baseSec = parseHMS(t1);
    const delta =
      (Number(addH) || 0) * 3600 + (Number(addM) || 0) * 60 + (Number(addS) || 0);
    if (baseSec === null) return { error: 'Enter base time as HH:MM or HH:MM:SS.' };
    const total = op === '+' ? baseSec + delta : baseSec - delta;
    const dayShift = Math.floor(total / 86400);
    const modDay = ((total % 86400) + 86400) % 86400;
    const clock24 = formatDurationHMS(modDay);
    const h24 = Math.floor(modDay / 3600);
    const m24 = Math.floor((modDay % 3600) / 60);
    const s24 = Math.round(modDay % 60);
    const ampm = h24 >= 12 ? 'PM' : 'AM';
    const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
    const clock12 = `${pad2(h12)}:${pad2(m24)}:${pad2(s24)} ${ampm}`;
    const rawTotal = formatDurationHMS(total);
    return { clock24, clock12, rawTotal, totalSeconds: total, dayShift };
  }, [t1, op, addH, addM, addS]);

  useEffect(() => {
    if ('clock24' in res) onStatus?.(`${res.clock24} (raw ${res.rawTotal})`);
  }, [res, onStatus]);

  return (
    <div className="brutal-card p-4 space-y-4">
      <div className="grid gap-3 sm:grid-cols-12">
        <div className="sm:col-span-4">
          <BrutalInput
            label="Base Time (HH:MM:SS)"
            value={t1}
            onChange={(e) => setT1(e.target.value)}
            className="font-mono font-bold"
          />
        </div>
        <div className="sm:col-span-2">
          <BrutalSelect label="Operation" value={op} onChange={(e) => setOp(e.target.value as '+' | '-')}>
            <option value="+">+ Add</option>
            <option value="-">− Subtract</option>
          </BrutalSelect>
        </div>
        <div className="sm:col-span-2">
          <BrutalInput label="Hours" type="number" min="0" value={addH} onChange={(e) => setAddH(e.target.value)} />
        </div>
        <div className="sm:col-span-2">
          <BrutalInput label="Minutes" type="number" min="0" value={addM} onChange={(e) => setAddM(e.target.value)} />
        </div>
        <div className="sm:col-span-2">
          <BrutalInput label="Seconds" type="number" min="0" value={addS} onChange={(e) => setAddS(e.target.value)} />
        </div>
      </div>

      {'error' in res ? (
        <div className="rounded border-[var(--bw)] border-[var(--danger)] bg-[var(--field)] p-3 font-mono text-xs text-[var(--danger)]">
          {res.error}
        </div>
      ) : (
        <div className="space-y-3 rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)] bg-[var(--cat-tint)] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="mono-label text-[var(--ink-3)]">Resulting Time</div>
              <div className="font-mono text-3xl font-black text-[var(--ink)]">
                {res.clock24}
                {res.dayShift !== 0 ? (
                  <span className="ml-2 text-sm font-bold text-[var(--ink-2)]">
                    ({res.dayShift > 0 ? `+${res.dayShift}` : res.dayShift} day)
                  </span>
                ) : null}
              </div>
            </div>
            <CopyButton text={res.clock24} variant="primary" />
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            <div className="rounded border border-[var(--line-mid)] bg-[var(--surface)] p-2.5">
              <div className="mono-label text-[var(--ink-3)]">12-Hour Clock</div>
              <div className="font-mono text-sm font-bold">{res.clock12}</div>
            </div>
            <div className="rounded border border-[var(--line-mid)] bg-[var(--surface)] p-2.5">
              <div className="mono-label text-[var(--ink-3)]">Cumulative Duration</div>
              <div className="font-mono text-sm font-bold">{res.rawTotal}</div>
            </div>
            <div className="rounded border border-[var(--line-mid)] bg-[var(--surface)] p-2.5">
              <div className="mono-label text-[var(--ink-3)]">Total Seconds</div>
              <div className="font-mono text-sm font-bold">{res.totalSeconds.toLocaleString()} s</div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const DateDifferencePanel: React.FC<{ onStatus?: (s: string) => void }> = ({ onStatus }) => {
  const [startDate, setStartDate] = useState('2025-01-15');
  const [endDate, setEndDate] = useState(() => toLocalDateStr(new Date()));
  const [includeEnd, setIncludeEnd] = useState(false);

  const res = useMemo(() => {
    const s = new Date(`${startDate}T00:00:00`);
    const e = new Date(`${endDate}T00:00:00`);
    if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) {
      return { error: 'Select valid start and end dates.' };
    }
    const swapped = s > e;
    const a = swapped ? new Date(e) : new Date(s);
    const b = swapped ? new Date(s) : new Date(e);
    if (includeEnd) b.setDate(b.getDate() + 1);

    let y = b.getFullYear() - a.getFullYear();
    let m = b.getMonth() - a.getMonth();
    let d = b.getDate() - a.getDate();
    if (d < 0) {
      d += new Date(b.getFullYear(), b.getMonth(), 0).getDate();
      m -= 1;
    }
    if (m < 0) {
      m += 12;
      y -= 1;
    }

    const totalDays = Math.round((b.getTime() - a.getTime()) / 86400000);
    const weeks = Math.floor(totalDays / 7);
    const remDays = totalDays % 7;
    return { y, m, d, totalDays, weeks, remDays, hours: totalDays * 24, swapped };
  }, [startDate, endDate, includeEnd]);

  useEffect(() => {
    if (!('error' in res)) {
      onStatus?.(`${res.y}y ${res.m}m ${res.d}d (${res.totalDays.toLocaleString()} days)`);
    }
  }, [res, onStatus]);

  return (
    <div className="brutal-card p-4 space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <BrutalInput label="Start Date" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
        <BrutalInput label="End Date" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
      </div>
      <BrutalToggle label="Include End Date (+1 day)" checked={includeEnd} onChange={setIncludeEnd} />

      {'error' in res ? (
        <div className="rounded border-[var(--bw)] border-[var(--danger)] bg-[var(--field)] p-3 font-mono text-xs text-[var(--danger)]">
          {res.error}
        </div>
      ) : (
        <div className="space-y-3 rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)] bg-[var(--cat-tint)] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="mono-label text-[var(--ink-3)]">Calendar Difference</div>
              <div className="font-mono text-2xl font-black text-[var(--ink)]">
                {res.y} years, {res.m} months, {res.d} days
              </div>
            </div>
            <CopyButton text={`${res.totalDays} days`} label="Copy Days" variant="primary" />
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            <div className="rounded border border-[var(--line-mid)] bg-[var(--surface)] p-2.5">
              <div className="mono-label text-[var(--ink-3)]">Total Days</div>
              <div className="font-mono text-sm font-bold">{res.totalDays.toLocaleString()}</div>
            </div>
            <div className="rounded border border-[var(--line-mid)] bg-[var(--surface)] p-2.5">
              <div className="mono-label text-[var(--ink-3)]">Weeks + Days</div>
              <div className="font-mono text-sm font-bold">{res.weeks}w {res.remDays}d</div>
            </div>
            <div className="rounded border border-[var(--line-mid)] bg-[var(--surface)] p-2.5">
              <div className="mono-label text-[var(--ink-3)]">Total Hours</div>
              <div className="font-mono text-sm font-bold">{res.hours.toLocaleString()} hrs</div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const TimezoneConverterPanel: React.FC<{ onStatus?: (s: string) => void }> = ({ onStatus }) => {
  const zones = useMemo(() => getAvailableTimezones(), []);
  const [dateTime, setDateTime] = useState(() => toLocalDateTimeStr(new Date()));
  const [fromTz, setFromTz] = useState(() => getLocalZone());
  const [toTz, setToTz] = useState('UTC');

  const converted = useMemo(() => {
    const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(dateTime);
    if (!match) return null;
    const [, y, m, d, hr, min] = match.map(Number);
    const epochMs = wallClockInZoneToUtcMs(y, m, d, hr, min, fromTz);
    const fmtOpts: Intl.DateTimeFormatOptions = {
      weekday: 'short',
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
      timeZoneName: 'short',
    };
    const formattedTo = new Intl.DateTimeFormat('en-US', { ...fmtOpts, timeZone: toTz }).format(
      new Date(epochMs)
    );
    const fromOff = getZoneOffsetMinutes(epochMs, fromTz);
    const toOff = getZoneOffsetMinutes(epochMs, toTz);
    const diffHours = (toOff - fromOff) / 60;
    return {
      epochMs,
      formattedTo,
      fromOff: formatOffsetLabel(fromOff),
      toOff: formatOffsetLabel(toOff),
      diffHours,
      isoUtc: new Date(epochMs).toISOString(),
    };
  }, [dateTime, fromTz, toTz]);

  useEffect(() => {
    if (converted) onStatus?.(`${toTz}: ${converted.formattedTo}`);
  }, [converted, toTz, onStatus]);

  return (
    <div className="brutal-card p-4 space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <BrutalInput
          label="Source Date & Time"
          type="datetime-local"
          value={dateTime}
          onChange={(e) => setDateTime(e.target.value)}
        />
        <BrutalSelect label="From Timezone" value={fromTz} onChange={(e) => setFromTz(e.target.value)}>
          {zones.map((z) => (
            <option key={z} value={z}>
              {z}
            </option>
          ))}
        </BrutalSelect>
        <BrutalSelect label="To Timezone" value={toTz} onChange={(e) => setToTz(e.target.value)}>
          {zones.map((z) => (
            <option key={z} value={z}>
              {z}
            </option>
          ))}
        </BrutalSelect>
      </div>

      <div className="flex flex-wrap gap-2">
        <BrutalButton
          type="button"
          size="sm"
          onClick={() => {
            setFromTz(toTz);
            setToTz(fromTz);
          }}
        >
          Swap Timezones
        </BrutalButton>
        <BrutalButton type="button" size="sm" onClick={() => setDateTime(toLocalDateTimeStr(new Date()))}>
          Set to Now
        </BrutalButton>
      </div>

      {converted ? (
        <div className="space-y-3 rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)] bg-[var(--cat-tint)] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="mono-label text-[var(--ink-3)]">{toTz}</div>
              <div className="font-mono text-xl font-black text-[var(--ink)]">
                {converted.formattedTo}
              </div>
            </div>
            <CopyButton text={converted.formattedTo} variant="primary" />
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            <div className="rounded border border-[var(--line-mid)] bg-[var(--surface)] p-2.5">
              <div className="mono-label text-[var(--ink-3)]">Offsets</div>
              <div className="font-mono text-xs font-bold">
                {converted.fromOff} → {converted.toOff}
              </div>
            </div>
            <div className="rounded border border-[var(--line-mid)] bg-[var(--surface)] p-2.5">
              <div className="mono-label text-[var(--ink-3)]">Time Difference</div>
              <div className="font-mono text-xs font-bold">
                {converted.diffHours >= 0 ? `+${converted.diffHours}` : converted.diffHours} hours
              </div>
            </div>
            <div className="rounded border border-[var(--line-mid)] bg-[var(--surface)] p-2.5">
              <div className="mono-label text-[var(--ink-3)]">UTC ISO 8601</div>
              <div className="font-mono text-xs font-bold">{converted.isoUtc}</div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
};

const WorldClockPanel: React.FC<{ onStatus?: (s: string) => void }> = ({ onStatus }) => {
  const allZones = useMemo(() => getAvailableTimezones(), []);
  const [selectedZones, setSelectedZones] = useState<string[]>([
    'UTC',
    'America/New_York',
    'Europe/London',
    'Europe/Paris',
    'Asia/Tokyo',
    'Asia/Singapore',
    'Australia/Sydney',
  ]);
  const [newZone, setNewZone] = useState('America/Los_Angeles');
  const [use24h, setUse24h] = useState(true);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const localOff = useMemo(() => -new Date(nowMs).getTimezoneOffset(), [nowMs]);

  useEffect(() => {
    onStatus?.(`Tracking ${selectedZones.length} timezones live`);
  }, [selectedZones.length, onStatus]);

  return (
    <div className="space-y-4">
      <div className="brutal-card flex flex-wrap items-end justify-between gap-3 p-3">
        <div className="flex flex-wrap items-end gap-2">
          <BrutalSelect label="Add Timezone" value={newZone} onChange={(e) => setNewZone(e.target.value)}>
            {allZones.map((z) => (
              <option key={z} value={z}>
                {z}
              </option>
            ))}
          </BrutalSelect>
          <BrutalButton
            type="button"
            variant="accent"
            onClick={() => {
              if (!selectedZones.includes(newZone)) {
                setSelectedZones((prev) => [...prev, newZone]);
              }
            }}
          >
            <Plus className="h-4 w-4" />
            <span>Add Clock</span>
          </BrutalButton>
        </div>
        <BrutalToggle label="24-Hour Format" checked={use24h} onChange={setUse24h} />
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {selectedZones.map((tz) => {
          const timeStr = new Intl.DateTimeFormat('en-US', {
            timeZone: tz,
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hour12: !use24h,
          }).format(new Date(nowMs));
          const dateStr = new Intl.DateTimeFormat('en-US', {
            timeZone: tz,
            weekday: 'short',
            month: 'short',
            day: 'numeric',
          }).format(new Date(nowMs));
          const off = getZoneOffsetMinutes(nowMs, tz);
          const diffH = (off - localOff) / 60;
          const diffStr =
            diffH === 0 ? 'Local time' : `${diffH > 0 ? '+' : ''}${diffH}h vs local`;

          return (
            <div key={tz} className="brutal-card flex flex-col justify-between p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate font-bold text-[var(--ink)]">{tz.replace(/_/g, ' ')}</div>
                  <div className="font-mono text-[11px] text-[var(--ink-3)]">
                    {formatOffsetLabel(off)} · {diffStr}
                  </div>
                </div>
                {selectedZones.length > 1 && (
                  <button
                    type="button"
                    aria-label={`Remove ${tz}`}
                    onClick={() => setSelectedZones((prev) => prev.filter((z) => z !== tz))}
                    className="cursor-pointer rounded p-1 text-[var(--ink-3)] hover:text-[var(--danger)]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <div className="mt-3 font-mono text-2xl font-black text-[var(--ink)]">{timeStr}</div>
              <div className="text-xs font-medium text-[var(--ink-2)]">{dateStr}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

const WeekNumberPanel: React.FC<{ onStatus?: (s: string) => void }> = ({ onStatus }) => {
  const [dateStr, setDateStr] = useState(() => toLocalDateStr(new Date()));

  const info = useMemo(() => {
    const d = new Date(`${dateStr}T00:00:00`);
    if (Number.isNaN(d.getTime())) return null;
    const w = getISOWeekInfo(d);
    const isoWeek = `${w.weekYear}-W${pad2(w.week)}`;
    return {
      ...w,
      isoWeek,
      weekday: d.toLocaleDateString('en-US', { weekday: 'long' }),
      weekRange: `${w.weekStart.toISOString().slice(0, 10)} → ${w.weekEnd.toISOString().slice(0, 10)}`,
    };
  }, [dateStr]);

  useEffect(() => {
    if (info) onStatus?.(`ISO Week ${info.week} (${info.isoWeek}) · Day ${info.dayOfYear}/${info.daysInYear}`);
  }, [info, onStatus]);

  return (
    <div className="brutal-card p-4 space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <BrutalInput label="Select Date" type="date" value={dateStr} onChange={(e) => setDateStr(e.target.value)} />
        <BrutalButton type="button" onClick={() => setDateStr(toLocalDateStr(new Date()))}>
          Today
        </BrutalButton>
      </div>
      {info ? (
        <div className="space-y-3 rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)] bg-[var(--cat-tint)] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="mono-label text-[var(--ink-3)]">ISO-8601 Week Number</div>
              <div className="font-mono text-3xl font-black text-[var(--ink)]">
                Week {info.week} <span className="text-lg font-bold text-[var(--ink-2)]">({info.isoWeek})</span>
              </div>
            </div>
            <CopyButton text={info.isoWeek} label="Copy ISO Week" variant="primary" />
          </div>
          <div className="grid gap-2 sm:grid-cols-4">
            <div className="rounded border border-[var(--line-mid)] bg-[var(--surface)] p-2.5">
              <div className="mono-label text-[var(--ink-3)]">Day of Year</div>
              <div className="font-mono text-sm font-bold">{info.dayOfYear} / {info.daysInYear}</div>
            </div>
            <div className="rounded border border-[var(--line-mid)] bg-[var(--surface)] p-2.5">
              <div className="mono-label text-[var(--ink-3)]">Quarter</div>
              <div className="font-mono text-sm font-bold">Q{info.quarter}</div>
            </div>
            <div className="rounded border border-[var(--line-mid)] bg-[var(--surface)] p-2.5">
              <div className="mono-label text-[var(--ink-3)]">Day of Week</div>
              <div className="font-mono text-sm font-bold">{info.weekday}</div>
            </div>
            <div className="rounded border border-[var(--line-mid)] bg-[var(--surface)] p-2.5">
              <div className="mono-label text-[var(--ink-3)]">Week Span (Mon–Sun)</div>
              <div className="font-mono text-xs font-bold">{info.weekRange}</div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
};

const Iso8601FormatterPanel: React.FC<{ onStatus?: (s: string) => void }> = ({ onStatus }) => {
  const [raw, setRaw] = useState(() => new Date().toISOString());

  const parsed = useMemo(() => {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    let d: Date;
    if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
      const n = Number(trimmed);
      d = new Date(Math.abs(n) < 1e11 ? n * 1000 : n);
    } else {
      d = new Date(trimmed);
    }
    if (Number.isNaN(d.getTime())) return null;

    const tzOffMin = -d.getTimezoneOffset();
    const localIso = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(
      d.getHours()
    )}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}${formatOffsetLabel(tzOffMin).replace('UTC', '')}`;
    const utcIso = d.toISOString();
    const sqlUtc = utcIso.replace('T', ' ').slice(0, 19);
    const rfc2822 = d.toUTCString();
    const unixSec = String(Math.floor(d.getTime() / 1000));
    const unixMs = String(d.getTime());
    return { utcIso, localIso, sqlUtc, rfc2822, unixSec, unixMs };
  }, [raw]);

  useEffect(() => {
    if (parsed) onStatus?.(parsed.utcIso);
  }, [parsed, onStatus]);

  return (
    <div className="brutal-card p-4 space-y-4">
      <div className="flex flex-wrap items-end gap-2">
        <div className="flex-1 min-w-[240px]">
          <BrutalInput
            label="Date String or Unix Timestamp (s / ms)"
            value={raw}
            onChange={(e) => setRaw(e.target.value)}
            className="font-mono"
          />
        </div>
        <BrutalButton type="button" variant="accent" onClick={() => setRaw(new Date().toISOString())}>
          Now (UTC)
        </BrutalButton>
      </div>

      {!parsed ? (
        <div className="rounded border-[var(--bw)] border-[var(--danger)] bg-[var(--field)] p-3 font-mono text-xs text-[var(--danger)]">
          Could not parse timestamp. Try ISO 8601, RFC 2822, or Unix epoch seconds/ms.
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {[
            { label: 'ISO 8601 (UTC)', value: parsed.utcIso },
            { label: 'ISO 8601 (Local Offset)', value: parsed.localIso },
            { label: 'RFC 2822 / HTTP Date', value: parsed.rfc2822 },
            { label: 'SQL Datetime (UTC)', value: parsed.sqlUtc },
            { label: 'Unix Timestamp (Seconds)', value: parsed.unixSec },
            { label: 'Unix Timestamp (Milliseconds)', value: parsed.unixMs },
          ].map((item) => (
            <div
              key={item.label}
              className="flex items-center justify-between gap-2 rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)] bg-[var(--field)] p-3"
            >
              <div className="min-w-0">
                <div className="mono-label text-[var(--ink-3)]">{item.label}</div>
                <div className="mt-1 break-all font-mono text-xs font-bold text-[var(--ink)]">
                  {item.value}
                </div>
              </div>
              <CopyButton text={item.value} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

const RelativeTimePanel: React.FC<{ onStatus?: (s: string) => void }> = ({ onStatus }) => {
  const [targetStr, setTargetStr] = useState(() => {
    const d = new Date(Date.now() - 3 * 3600 * 1000);
    return toLocalDateTimeStr(d);
  });
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const res = useMemo(() => {
    const target = new Date(targetStr);
    if (Number.isNaN(target.getTime())) return null;
    const diffSec = Math.round((target.getTime() - nowMs) / 1000);
    const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });

    const units: [Intl.RelativeTimeFormatUnit, number][] = [
      ['year', 31536000],
      ['month', 2592000],
      ['week', 604800],
      ['day', 86400],
      ['hour', 3600],
      ['minute', 60],
      ['second', 1],
    ];
    let primary = rtf.format(diffSec, 'second');
    for (const [unit, sec] of units) {
      if (Math.abs(diffSec) >= sec || unit === 'second') {
        primary = rtf.format(Math.trunc(diffSec / sec), unit);
        break;
      }
    }

    const abs = Math.abs(diffSec);
    const days = Math.floor(abs / 86400);
    const hrs = Math.floor((abs % 86400) / 3600);
    const mins = Math.floor((abs % 3600) / 60);
    const secs = abs % 60;
    return {
      primary,
      exact: `${days}d ${hrs}h ${mins}m ${secs}s ${diffSec >= 0 ? 'from now' : 'ago'}`,
      diffSec,
    };
  }, [targetStr, nowMs]);

  useEffect(() => {
    if (res) onStatus?.(res.primary);
  }, [res, onStatus]);

  return (
    <div className="brutal-card p-4 space-y-4">
      <div className="flex flex-wrap items-end gap-2">
        <BrutalInput
          label="Target Date & Time"
          type="datetime-local"
          value={targetStr}
          onChange={(e) => setTargetStr(e.target.value)}
        />
        <BrutalButton
          type="button"
          size="sm"
          onClick={() => setTargetStr(toLocalDateTimeStr(new Date(Date.now() - 86400000)))}
        >
          -1 Day
        </BrutalButton>
        <BrutalButton
          type="button"
          size="sm"
          onClick={() => setTargetStr(toLocalDateTimeStr(new Date(Date.now() + 7 * 86400000)))}
        >
          +1 Week
        </BrutalButton>
      </div>
      {res ? (
        <div className="space-y-2 rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)] bg-[var(--cat-tint)] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="mono-label text-[var(--ink-3)]">Intl.RelativeTimeFormat</div>
              <div className="font-mono text-3xl font-black text-[var(--ink)]">{res.primary}</div>
            </div>
            <CopyButton text={res.primary} variant="primary" />
          </div>
          <div className="font-mono text-xs text-[var(--ink-2)]">
            Exact delta: {res.exact} ({res.diffSec.toLocaleString()} seconds)
          </div>
        </div>
      ) : null}
    </div>
  );
};

const CountdownPanel: React.FC<{ onStatus?: (s: string) => void }> = ({ onStatus }) => {
  const [label, setLabel] = useState('Launch Day');
  const [targetStr, setTargetStr] = useState(() =>
    toLocalDateTimeStr(new Date(Date.now() + 3 * 86400000 + 4 * 3600000))
  );
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const cd = useMemo(() => {
    const target = new Date(targetStr).getTime();
    if (Number.isNaN(target)) return null;
    const diff = target - nowMs;
    const reached = diff <= 0;
    const abs = Math.max(0, Math.floor(diff / 1000));
    const days = Math.floor(abs / 86400);
    const hours = Math.floor((abs % 86400) / 3600);
    const minutes = Math.floor((abs % 3600) / 60);
    const seconds = abs % 60;
    return { reached, days, hours, minutes, seconds, totalHours: (diff / 3600000).toFixed(1) };
  }, [targetStr, nowMs]);

  useEffect(() => {
    if (!cd) return;
    onStatus?.(
      cd.reached
        ? `${label}: Reached!`
        : `${label}: ${cd.days}d ${pad2(cd.hours)}:${pad2(cd.minutes)}:${pad2(cd.seconds)}`
    );
  }, [cd, label, onStatus]);

  return (
    <div className="brutal-card p-4 space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <BrutalInput label="Event Label" value={label} onChange={(e) => setLabel(e.target.value)} />
        <BrutalInput
          label="Target Date & Time"
          type="datetime-local"
          value={targetStr}
          onChange={(e) => setTargetStr(e.target.value)}
        />
      </div>

      {cd ? (
        cd.reached ? (
          <div className="rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)] bg-[var(--cat)] p-6 text-center text-[#1c1b18]">
            <div className="mono-label">Countdown Complete</div>
            <div className="mt-1 text-2xl font-black">{label} has arrived!</div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-4 gap-3">
              {[
                { val: String(cd.days), unit: 'Days' },
                { val: pad2(cd.hours), unit: 'Hours' },
                { val: pad2(cd.minutes), unit: 'Minutes' },
                { val: pad2(cd.seconds), unit: 'Seconds' },
              ].map((b) => (
                <div
                  key={b.unit}
                  className="rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)] bg-[var(--cat-tint)] p-3 text-center"
                >
                  <div className="font-mono text-3xl font-black text-[var(--ink)]">{b.val}</div>
                  <div className="mono-label text-[var(--ink-3)]">{b.unit}</div>
                </div>
              ))}
            </div>
            <div className="text-xs font-mono text-[var(--ink-2)]">
              Remaining for "{label}": {cd.totalHours} total hours
            </div>
          </div>
        )
      ) : null}
    </div>
  );
};

const DurationCalculatorPanel: React.FC<{ onStatus?: (s: string) => void }> = ({ onStatus }) => {
  const [startStr, setStartStr] = useState(() =>
    toLocalDateTimeStr(new Date(Date.now() - 5 * 3600000 - 25 * 60000))
  );
  const [endStr, setEndStr] = useState(() => toLocalDateTimeStr(new Date()));

  const res = useMemo(() => {
    const s = new Date(startStr).getTime();
    const e = new Date(endStr).getTime();
    if (Number.isNaN(s) || Number.isNaN(e)) return null;
    const diffMs = Math.abs(e - s);
    const totalSec = Math.floor(diffMs / 1000);
    const days = Math.floor(totalSec / 86400);
    const hours = Math.floor((totalSec % 86400) / 3600);
    const minutes = Math.floor((totalSec % 3600) / 60);
    const seconds = totalSec % 60;
    const isoDur = `P${days}DT${hours}H${minutes}M${seconds}S`;
    const summary = `${days}d ${hours}h ${minutes}m ${seconds}s`;
    return {
      summary,
      isoDur,
      decHours: (diffMs / 3600000).toFixed(4),
      decDays: (diffMs / 86400000).toFixed(4),
      totalMin: (diffMs / 60000).toFixed(2),
    };
  }, [startStr, endStr]);

  useEffect(() => {
    if (res) onStatus?.(res.summary);
  }, [res, onStatus]);

  return (
    <div className="brutal-card p-4 space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <BrutalInput
          label="Start Date & Time"
          type="datetime-local"
          value={startStr}
          onChange={(e) => setStartStr(e.target.value)}
        />
        <BrutalInput
          label="End Date & Time"
          type="datetime-local"
          value={endStr}
          onChange={(e) => setEndStr(e.target.value)}
        />
      </div>
      {res ? (
        <div className="space-y-3 rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)] bg-[var(--cat-tint)] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="mono-label text-[var(--ink-3)]">Elapsed Duration</div>
              <div className="font-mono text-2xl font-black text-[var(--ink)]">{res.summary}</div>
            </div>
            <CopyButton text={res.summary} variant="primary" />
          </div>
          <div className="grid gap-2 sm:grid-cols-4">
            <div className="rounded border border-[var(--line-mid)] bg-[var(--surface)] p-2.5">
              <div className="mono-label text-[var(--ink-3)]">Decimal Hours</div>
              <div className="font-mono text-sm font-bold">{res.decHours} h</div>
            </div>
            <div className="rounded border border-[var(--line-mid)] bg-[var(--surface)] p-2.5">
              <div className="mono-label text-[var(--ink-3)]">Decimal Days</div>
              <div className="font-mono text-sm font-bold">{res.decDays} d</div>
            </div>
            <div className="rounded border border-[var(--line-mid)] bg-[var(--surface)] p-2.5">
              <div className="mono-label text-[var(--ink-3)]">Total Minutes</div>
              <div className="font-mono text-sm font-bold">{res.totalMin} min</div>
            </div>
            <div className="rounded border border-[var(--line-mid)] bg-[var(--surface)] p-2.5">
              <div className="mono-label text-[var(--ink-3)]">ISO 8601 Duration</div>
              <div className="font-mono text-xs font-bold">{res.isoDur}</div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
};

const WorkingDaysPanel: React.FC<{ onStatus?: (s: string) => void }> = ({ onStatus }) => {
  const [startDate, setStartDate] = useState('2026-01-01');
  const [endDate, setEndDate] = useState('2026-01-31');
  const [includeEnd, setIncludeEnd] = useState(true);
  const [holidaysText, setHolidaysText] = useState('2026-01-01, 2026-01-19');

  const res = useMemo(() => {
    const s = new Date(`${startDate}T00:00:00`);
    const e = new Date(`${endDate}T00:00:00`);
    if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime()) || s > e) {
      return { error: 'Ensure start date is on or before end date.' };
    }
    const holidaySet = new Set(
      holidaysText
        .split(/[\s,;]+/)
        .map((x) => x.trim())
        .filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x))
    );
    const cur = new Date(s);
    const stop = new Date(e);
    if (includeEnd) stop.setDate(stop.getDate() + 1);

    let total = 0;
    let working = 0;
    let weekends = 0;
    let holidaysHit = 0;
    while (cur < stop && total < 40000) {
      total++;
      const day = cur.getDay();
      const iso = toLocalDateStr(cur);
      if (day === 0 || day === 6) {
        weekends++;
      } else if (holidaySet.has(iso)) {
        holidaysHit++;
      } else {
        working++;
      }
      cur.setDate(cur.getDate() + 1);
    }
    return { total, working, weekends, holidaysHit };
  }, [startDate, endDate, includeEnd, holidaysText]);

  useEffect(() => {
    if ('working' in res) onStatus?.(`${res.working} working days (${res.total} total days)`);
  }, [res, onStatus]);

  return (
    <div className="brutal-card p-4 space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <BrutalInput label="Start Date" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
        <BrutalInput label="End Date" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
      </div>
      <BrutalInput
        label="Excluded Holidays (YYYY-MM-DD, comma or space separated)"
        value={holidaysText}
        onChange={(e) => setHolidaysText(e.target.value)}
        className="font-mono"
      />
      <BrutalToggle label="Include End Date" checked={includeEnd} onChange={setIncludeEnd} />

      {'error' in res ? (
        <div className="rounded border-[var(--bw)] border-[var(--danger)] bg-[var(--field)] p-3 font-mono text-xs text-[var(--danger)]">
          {res.error}
        </div>
      ) : (
        <div className="space-y-3 rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)] bg-[var(--cat-tint)] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="mono-label text-[var(--ink-3)]">Business / Working Days</div>
              <div className="font-mono text-3xl font-black text-[var(--ink)]">
                {res.working} days
              </div>
            </div>
            <CopyButton text={String(res.working)} variant="primary" />
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            <div className="rounded border border-[var(--line-mid)] bg-[var(--surface)] p-2.5">
              <div className="mono-label text-[var(--ink-3)]">Total Calendar Days</div>
              <div className="font-mono text-sm font-bold">{res.total}</div>
            </div>
            <div className="rounded border border-[var(--line-mid)] bg-[var(--surface)] p-2.5">
              <div className="mono-label text-[var(--ink-3)]">Weekend Days</div>
              <div className="font-mono text-sm font-bold">{res.weekends}</div>
            </div>
            <div className="rounded border border-[var(--line-mid)] bg-[var(--surface)] p-2.5">
              <div className="mono-label text-[var(--ink-3)]">Weekday Holidays</div>
              <div className="font-mono text-sm font-bold">{res.holidaysHit}</div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const AddDaysPanel: React.FC<{ onStatus?: (s: string) => void }> = ({ onStatus }) => {
  const [startDate, setStartDate] = useState(() => toLocalDateStr(new Date()));
  const [dir, setDir] = useState<'add' | 'sub'>('add');
  const [amount, setAmount] = useState('30');
  const [unit, setUnit] = useState<'days' | 'weeks' | 'business' | 'months' | 'years'>('days');

  const res = useMemo(() => {
    const d = new Date(`${startDate}T00:00:00`);
    const n = Math.round(Number(amount));
    if (Number.isNaN(d.getTime()) || !Number.isFinite(n) || n < 0) return null;
    const sign = dir === 'add' ? 1 : -1;
    const out = new Date(d);
    if (unit === 'days') out.setDate(out.getDate() + sign * n);
    else if (unit === 'weeks') out.setDate(out.getDate() + sign * n * 7);
    else if (unit === 'months') out.setMonth(out.getMonth() + sign * n);
    else if (unit === 'years') out.setFullYear(out.getFullYear() + sign * n);
    else if (unit === 'business') {
      let rem = Math.min(n, 20000);
      while (rem > 0) {
        out.setDate(out.getDate() + sign);
        const wd = out.getDay();
        if (wd !== 0 && wd !== 6) rem--;
      }
    }
    const iso = toLocalDateStr(out);
    const long = out.toLocaleDateString('en-US', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
    const weekInfo = getISOWeekInfo(out);
    return { iso, long, week: `${weekInfo.weekYear}-W${pad2(weekInfo.week)}` };
  }, [startDate, dir, amount, unit]);

  useEffect(() => {
    if (res) onStatus?.(`${res.iso} (${res.long})`);
  }, [res, onStatus]);

  return (
    <div className="brutal-card p-4 space-y-4">
      <div className="grid gap-3 sm:grid-cols-4">
        <BrutalInput label="Start Date" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
        <BrutalSelect label="Operation" value={dir} onChange={(e) => setDir(e.target.value as 'add' | 'sub')}>
          <option value="add">+ Add</option>
          <option value="sub">− Subtract</option>
        </BrutalSelect>
        <BrutalInput label="Amount" type="number" min="0" value={amount} onChange={(e) => setAmount(e.target.value)} />
        <BrutalSelect
          label="Unit"
          value={unit}
          onChange={(e) => setUnit(e.target.value as 'days' | 'weeks' | 'business' | 'months' | 'years')}
        >
          <option value="days">Calendar Days</option>
          <option value="business">Business Days</option>
          <option value="weeks">Weeks</option>
          <option value="months">Months</option>
          <option value="years">Years</option>
        </BrutalSelect>
      </div>

      {res ? (
        <div className="space-y-2 rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)] bg-[var(--cat-tint)] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="mono-label text-[var(--ink-3)]">Result Date</div>
              <div className="font-mono text-2xl font-black text-[var(--ink)]">{res.long}</div>
              <div className="mt-1 font-mono text-xs text-[var(--ink-2)]">
                ISO: {res.iso} · Week: {res.week}
              </div>
            </div>
            <CopyButton text={res.iso} label="Copy ISO Date" variant="primary" />
          </div>
        </div>
      ) : null}
    </div>
  );
};

const StopwatchPanel: React.FC<{ onStatus?: (s: string) => void }> = ({ onStatus }) => {
  const [running, setRunning] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [laps, setLaps] = useState<{ num: number; splitMs: number; totalMs: number }[]>([]);
  const baseElapsedRef = useRef(0);
  const startPerfRef = useRef(0);
  const rafRef = useRef<number | null>(null);

  const fmtStopwatch = (ms: number) => {
    const mins = Math.floor(ms / 60000);
    const secs = Math.floor((ms % 60000) / 1000);
    const millis = Math.floor(ms % 1000);
    return `${pad2(mins)}:${pad2(secs)}.${String(millis).padStart(3, '0')}`;
  };

  useEffect(() => {
    if (!running) {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      return;
    }
    startPerfRef.current = performance.now();
    const tick = () => {
      setElapsedMs(baseElapsedRef.current + (performance.now() - startPerfRef.current));
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [running]);

  useEffect(() => {
    onStatus?.(running ? `Running · ${fmtStopwatch(elapsedMs)}` : `Stopwatch · ${fmtStopwatch(elapsedMs)}`);
  }, [running, elapsedMs, onStatus]);

  const toggle = () => {
    if (running) {
      baseElapsedRef.current += performance.now() - startPerfRef.current;
      setElapsedMs(baseElapsedRef.current);
      setRunning(false);
    } else {
      setRunning(true);
    }
  };

  const reset = () => {
    setRunning(false);
    baseElapsedRef.current = 0;
    setElapsedMs(0);
    setLaps([]);
  };

  const addLap = () => {
    const totalMs = elapsedMs;
    const prevTotal = laps[0]?.totalMs ?? 0;
    setLaps((prev) => [{ num: prev.length + 1, splitMs: totalMs - prevTotal, totalMs }, ...prev]);
  };

  return (
    <div className="space-y-4">
      <div className="brutal-card p-6 text-center space-y-4">
        <div className="mono-label text-[var(--ink-3)]">High-Precision Stopwatch</div>
        <div className="font-mono text-5xl font-black tracking-tight text-[var(--ink)] sm:text-6xl">
          {fmtStopwatch(elapsedMs)}
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <BrutalButton type="button" variant={running ? 'default' : 'accent'} size="lg" onClick={toggle}>
            {running ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            <span>{running ? 'Pause' : elapsedMs > 0 ? 'Resume' : 'Start'}</span>
          </BrutalButton>
          <BrutalButton type="button" size="lg" disabled={!running && elapsedMs === 0} onClick={addLap}>
            <Flag className="h-4 w-4" />
            <span>Lap</span>
          </BrutalButton>
          <BrutalButton type="button" size="lg" onClick={reset}>
            <RotateCcw className="h-4 w-4" />
            <span>Reset</span>
          </BrutalButton>
        </div>
      </div>

      {laps.length > 0 && (
        <div className="brutal-card overflow-hidden">
          <div className="flex items-center justify-between border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-4 py-2">
            <span className="mono-label text-[var(--ink-2)]">Laps ({laps.length})</span>
            <CopyButton
              text={laps
                .map((l) => `Lap ${l.num}\t${fmtStopwatch(l.splitMs)}\t${fmtStopwatch(l.totalMs)}`)
                .join('\n')}
              label="Copy Laps"
            />
          </div>
          <div className="max-h-56 overflow-auto">
            <table className="w-full text-left font-mono text-xs">
              <thead>
                <tr className="border-b border-[var(--line-mid)] bg-[var(--field)] text-[var(--ink-3)]">
                  <th className="px-4 py-2">Lap</th>
                  <th className="px-4 py-2">Split</th>
                  <th className="px-4 py-2">Total</th>
                </tr>
              </thead>
              <tbody>
                {laps.map((l) => (
                  <tr key={l.num} className="border-b border-[var(--line-soft)]">
                    <td className="px-4 py-2 font-bold">#{l.num}</td>
                    <td className="px-4 py-2">{fmtStopwatch(l.splitMs)}</td>
                    <td className="px-4 py-2 font-bold">{fmtStopwatch(l.totalMs)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

const TimerPanel: React.FC<{ onStatus?: (s: string) => void }> = ({ onStatus }) => {
  const [hours, setHours] = useState(0);
  const [minutes, setMinutes] = useState(5);
  const [seconds, setSeconds] = useState(0);
  const [remainingSec, setRemainingSec] = useState(300);
  const [totalDuration, setTotalDuration] = useState(300);
  const [running, setRunning] = useState(false);
  const [finished, setFinished] = useState(false);
  const [soundOn, setSoundOn] = useState(true);

  const applyDuration = (h: number, m: number, s: number) => {
    setRunning(false);
    setFinished(false);
    setHours(h);
    setMinutes(m);
    setSeconds(s);
    const total = Math.max(1, h * 3600 + m * 60 + s);
    setTotalDuration(total);
    setRemainingSec(total);
  };

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setRemainingSec((prev) => {
        if (prev <= 1) {
          setRunning(false);
          setFinished(true);
          if (soundOn) playGentleChime();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [running, soundOn]);

  const formatted = formatDurationHMS(remainingSec);
  const pct = totalDuration > 0 ? ((totalDuration - remainingSec) / totalDuration) * 100 : 0;

  useEffect(() => {
    onStatus?.(finished ? 'Timer finished!' : `Timer · ${formatted}`);
  }, [finished, formatted, onStatus]);

  return (
    <div className="brutal-card p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { label: '1m', m: 1 },
            { label: '3m', m: 3 },
            { label: '5m', m: 5 },
            { label: '10m', m: 10 },
            { label: '15m', m: 15 },
            { label: '30m', m: 30 },
          ].map((p) => (
            <BrutalButton key={p.label} type="button" size="sm" onClick={() => applyDuration(0, p.m, 0)}>
              {p.label}
            </BrutalButton>
          ))}
        </div>
        <BrutalButton type="button" size="sm" onClick={() => setSoundOn((s) => !s)}>
          {soundOn ? <Bell className="h-3.5 w-3.5" /> : <BellOff className="h-3.5 w-3.5" />}
          <span>{soundOn ? 'Chime On' : 'Muted'}</span>
        </BrutalButton>
      </div>

      <div className="text-center space-y-3">
        <div className="font-mono text-5xl font-black text-[var(--ink)] sm:text-6xl">
          {formatted}
        </div>
        <div className="h-3 w-full overflow-hidden rounded-full border-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)]">
          <div
            className="h-full bg-[var(--cat)] transition-all duration-300"
            style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
          />
        </div>
        {finished && (
          <div className="rounded border-[var(--bw)] border-[var(--ink)] bg-[var(--cat)] px-3 py-2 font-bold text-[#1c1b18]">
            Time is up!
          </div>
        )}
      </div>

      <div className="grid grid-cols-3 gap-3">
        <BrutalInput
          label="Hours"
          type="number"
          min="0"
          max="99"
          value={hours}
          onChange={(e) => applyDuration(Math.max(0, Number(e.target.value) || 0), minutes, seconds)}
        />
        <BrutalInput
          label="Minutes"
          type="number"
          min="0"
          max="59"
          value={minutes}
          onChange={(e) => applyDuration(hours, Math.max(0, Number(e.target.value) || 0), seconds)}
        />
        <BrutalInput
          label="Seconds"
          type="number"
          min="0"
          max="59"
          value={seconds}
          onChange={(e) => applyDuration(hours, minutes, Math.max(0, Number(e.target.value) || 0))}
        />
      </div>

      <div className="flex flex-wrap items-center justify-center gap-2">
        <BrutalButton
          type="button"
          variant={running ? 'default' : 'accent'}
          size="lg"
          onClick={() => {
            if (remainingSec === 0) applyDuration(hours, minutes, seconds);
            setFinished(false);
            setRunning((r) => !r);
          }}
        >
          {running ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
          <span>{running ? 'Pause' : 'Start'}</span>
        </BrutalButton>
        <BrutalButton type="button" size="lg" onClick={() => applyDuration(hours, minutes, seconds)}>
          <RotateCcw className="h-4 w-4" />
          <span>Reset</span>
        </BrutalButton>
      </div>
    </div>
  );
};

type PomoPhase = 'work' | 'short' | 'long';

const PomodoroPanel: React.FC<{ onStatus?: (s: string) => void }> = ({ onStatus }) => {
  const [workMin, setWorkMin] = useState(25);
  const [shortMin, setShortMin] = useState(5);
  const [longMin, setLongMin] = useState(15);
  const [phase, setPhase] = useState<PomoPhase>('work');
  const [remainingSec, setRemainingSec] = useState(25 * 60);
  const [running, setRunning] = useState(false);
  const [completedWork, setCompletedWork] = useState(0);
  const [soundOn, setSoundOn] = useState(true);

  const phaseSeconds = useCallback(
    (p: PomoPhase) => (p === 'work' ? workMin : p === 'short' ? shortMin : longMin) * 60,
    [workMin, shortMin, longMin]
  );

  const switchPhase = useCallback(
    (next: PomoPhase) => {
      setRunning(false);
      setPhase(next);
      setRemainingSec(phaseSeconds(next));
    },
    [phaseSeconds]
  );

  const advanceNextPhase = useCallback(() => {
    setRunning(false);
    if (soundOn) playGentleChime();
    if (phase === 'work') {
      const nextCount = completedWork + 1;
      setCompletedWork(nextCount);
      const nextPhase: PomoPhase = nextCount % 4 === 0 ? 'long' : 'short';
      setPhase(nextPhase);
      setRemainingSec(phaseSeconds(nextPhase));
    } else {
      setPhase('work');
      setRemainingSec(phaseSeconds('work'));
    }
  }, [phase, completedWork, phaseSeconds, soundOn]);

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setRemainingSec((prev) => {
        if (prev <= 1) {
          advanceNextPhase();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [running, advanceNextPhase]);

  const totalSec = phaseSeconds(phase);
  const pct = totalSec > 0 ? ((totalSec - remainingSec) / totalSec) * 100 : 0;
  const mmss = `${pad2(Math.floor(remainingSec / 60))}:${pad2(remainingSec % 60)}`;
  const phaseLabel =
    phase === 'work' ? 'Focus Session' : phase === 'short' ? 'Short Break' : 'Long Break';

  useEffect(() => {
    onStatus?.(`${phaseLabel} · ${mmss} (${completedWork} completed)`);
  }, [phaseLabel, mmss, completedWork, onStatus]);

  return (
    <div className="brutal-card p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <BrutalTabs
          tabs={[
            { id: 'work', label: `Focus (${workMin}m)` },
            { id: 'short', label: `Short Break (${shortMin}m)` },
            { id: 'long', label: `Long Break (${longMin}m)` },
          ]}
          active={phase}
          onChange={(id) => switchPhase(id as PomoPhase)}
        />
        <BrutalButton type="button" size="sm" onClick={() => setSoundOn((s) => !s)}>
          {soundOn ? <Bell className="h-3.5 w-3.5" /> : <BellOff className="h-3.5 w-3.5" />}
          <span>{soundOn ? 'Chime On' : 'Muted'}</span>
        </BrutalButton>
      </div>

      <div className="text-center space-y-3">
        <div className="mono-label text-[var(--ink-3)]">
          {phaseLabel} · Completed Pomodoros: {completedWork}
        </div>
        <div className="font-mono text-6xl font-black text-[var(--ink)]">{mmss}</div>
        <div className="h-3 w-full overflow-hidden rounded-full border-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)]">
          <div
            className="h-full bg-[var(--cat)] transition-all duration-300"
            style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-2">
        <BrutalButton
          type="button"
          variant={running ? 'default' : 'accent'}
          size="lg"
          onClick={() => setRunning((r) => !r)}
        >
          {running ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
          <span>{running ? 'Pause' : 'Start'}</span>
        </BrutalButton>
        <BrutalButton type="button" size="lg" onClick={() => switchPhase(phase)}>
          <RotateCcw className="h-4 w-4" />
          <span>Reset</span>
        </BrutalButton>
        <BrutalButton type="button" size="lg" onClick={advanceNextPhase}>
          <SkipForward className="h-4 w-4" />
          <span>Next Phase</span>
        </BrutalButton>
      </div>

      <div className="grid grid-cols-3 gap-3 pt-2 border-t border-[var(--line-soft)]">
        <BrutalInput
          label="Focus (min)"
          type="number"
          min="1"
          max="120"
          value={workMin}
          onChange={(e) => {
            const v = Math.max(1, Number(e.target.value) || 25);
            setWorkMin(v);
            if (phase === 'work' && !running) setRemainingSec(v * 60);
          }}
        />
        <BrutalInput
          label="Short Break (min)"
          type="number"
          min="1"
          max="60"
          value={shortMin}
          onChange={(e) => {
            const v = Math.max(1, Number(e.target.value) || 5);
            setShortMin(v);
            if (phase === 'short' && !running) setRemainingSec(v * 60);
          }}
        />
        <BrutalInput
          label="Long Break (min)"
          type="number"
          min="1"
          max="60"
          value={longMin}
          onChange={(e) => {
            const v = Math.max(1, Number(e.target.value) || 15);
            setLongMin(v);
            if (phase === 'long' && !running) setRemainingSec(v * 60);
          }}
        />
      </div>
    </div>
  );
};

// ============================================================================
// Main Engine Component
// ============================================================================

function resolveMode(raw?: unknown, fallbackSlug?: string): DateTimeMode {
  const candidate = (typeof raw === 'string' && raw) || fallbackSlug || 'time-calculator';
  if (MODE_TABS.some((t) => t.id === candidate)) return candidate as DateTimeMode;
  return 'time-calculator';
}

const DateTimeClockEngine: React.FC<ToolEngineProps> = ({ tool, onStatusChange }) => {
  const [mode, setMode] = useState<DateTimeMode>(() =>
    resolveMode(tool.preset?.mode, tool.slug)
  );

  useEffect(() => {
    setMode(resolveMode(tool.preset?.mode, tool.slug));
  }, [tool.slug, tool.preset?.mode]);

  return (
    <div className="space-y-4">
      <BrutalTabs
        tabs={MODE_TABS}
        active={mode}
        onChange={(id) => setMode(id as DateTimeMode)}
      />

      {mode === 'time-calculator' && <TimeCalculatorPanel onStatus={onStatusChange} />}
      {mode === 'date-difference' && <DateDifferencePanel onStatus={onStatusChange} />}
      {mode === 'timezone-converter' && <TimezoneConverterPanel onStatus={onStatusChange} />}
      {mode === 'world-clock' && <WorldClockPanel onStatus={onStatusChange} />}
      {mode === 'week-number' && <WeekNumberPanel onStatus={onStatusChange} />}
      {mode === 'iso-8601-formatter' && <Iso8601FormatterPanel onStatus={onStatusChange} />}
      {mode === 'relative-time' && <RelativeTimePanel onStatus={onStatusChange} />}
      {mode === 'countdown-timer' && <CountdownPanel onStatus={onStatusChange} />}
      {mode === 'duration-calculator' && <DurationCalculatorPanel onStatus={onStatusChange} />}
      {mode === 'working-days' && <WorkingDaysPanel onStatus={onStatusChange} />}
      {mode === 'add-days' && <AddDaysPanel onStatus={onStatusChange} />}
      {mode === 'stopwatch' && <StopwatchPanel onStatus={onStatusChange} />}
      {mode === 'timer' && <TimerPanel onStatus={onStatusChange} />}
      {mode === 'pomodoro-timer' && <PomodoroPanel onStatus={onStatusChange} />}
    </div>
  );
};

export default DateTimeClockEngine;
