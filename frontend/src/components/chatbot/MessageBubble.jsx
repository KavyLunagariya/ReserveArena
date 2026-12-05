import { useState } from 'react';
import {
  CalendarDays,
  ChevronDown,
  ChevronRight,
  Database,
  ShieldBan,
  Star,
} from 'lucide-react';

const STATUS_BADGE_MAP = {
  confirmed: {
    label: 'CONFIRMED',
    classes: 'bg-[#22C55E]/15 text-[#A3FF12] border-[#22C55E]/40',
  },
  pending: {
    label: 'PENDING',
    classes: 'bg-amber-500/15 text-amber-300 border-amber-400/40',
  },
  cancelled: {
    label: 'CANCELLED',
    classes: 'bg-rose-500/15 text-rose-300 border-rose-400/40',
  },
};

const METRIC_TONE_MAP = {
  emerald: 'text-[#A3FF12]',
  amber: 'text-amber-300',
  rose: 'text-rose-300',
};

function formatINR(value) {
  const num = Number(value || 0);
  const prefix = num < 0 ? '-' : '';
  return `${prefix}₹${Math.abs(num).toLocaleString('en-IN')}`;
}

function renderItemCard(item, idx) {
  const key = `${item.type || 'item'}-${item.id ?? item.title ?? item.label ?? idx}-${idx}`;

  if (item.type === 'booking') {
    const statusKey = String(item.status || 'pending').toLowerCase();
    const badge = STATUS_BADGE_MAP[statusKey] || STATUS_BADGE_MAP.pending;
    return (
      <div
        key={key}
        className="rounded-lg border border-[#27493B] bg-[#101820] px-3 py-2 mb-1.5 last:mb-0"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <span className="font-mono text-[11px] font-bold text-[#A3FF12] mr-1.5">
              #{item.id}
            </span>
            <span className="text-xs font-semibold text-white">
              {item.arenaName}
            </span>
          </div>
          <span
            className={`shrink-0 inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold tracking-wide ${badge.classes}`}
          >
            {badge.label}
          </span>
        </div>

        <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px]">
          <span className="text-[#A7B0AA] truncate">
            {item.date} · {item.slot}
          </span>
          <span className="shrink-0 font-bold text-[#A3FF12] tabular-nums">
            {formatINR(item.amount)}
          </span>
        </div>

        {(item.userName || item.userPhone) && (
          <div className="mt-1 pt-1 border-t border-[#27493B] text-[10px] text-[#A7B0AA] truncate">
            {item.userName}
            {item.userPhone ? ` · ${item.userPhone}` : ''}
          </div>
        )}
      </div>
    );
  }

  if (item.type === 'arena') {
    return (
      <div
        key={key}
        className="rounded-lg border border-[#27493B] bg-[#101820] px-3 py-2 mb-1.5 last:mb-0"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-white truncate">
            {item.title}
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="rounded-full bg-[#172F25] border border-[#27493B] px-2 py-0.5 text-[10px] font-semibold text-white">
              {item.sport}
            </span>
            {item.rating && (
              <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#A3FF12]">
                <Star className="w-3 h-3 fill-[#A3FF12] text-[#A3FF12]" />
                {item.rating}
              </span>
            )}
          </div>
        </div>
        <div className="mt-1 flex items-center justify-between text-[11px] text-[#A7B0AA] tabular-nums">
          <span>
            Standard:{' '}
            <strong className="text-white">{formatINR(item.baseRate)}/hr</strong>
          </span>
          <span>
            Peak:{' '}
            <strong className="text-[#A3FF12]">{formatINR(item.peakRate)}/hr</strong>
          </span>
        </div>
      </div>
    );
  }

  if (item.type === 'equipment') {
    return (
      <div
        key={key}
        className="rounded-lg border border-[#27493B] bg-[#101820] px-3 py-2 mb-1.5 last:mb-0 flex items-center justify-between gap-2"
      >
        <span className="text-xs font-semibold text-white">{item.title}</span>
        <span className="text-xs font-bold text-[#A3FF12] tabular-nums shrink-0">
          {formatINR(item.price)}{' '}
          <span className="text-[10px] font-normal text-[#A7B0AA]">
            / {item.unit || 'slot'}
          </span>
        </span>
      </div>
    );
  }

  if (item.type === 'metric') {
    const toneClass = METRIC_TONE_MAP[item.tone] || 'text-[#A3FF12]';
    return (
      <div
        key={key}
        className="rounded-lg border border-[#27493B] bg-[#101820] px-3 py-2 mb-1.5 last:mb-0 flex items-center justify-between gap-2"
      >
        <div className="min-w-0">
          <div className="text-xs font-semibold text-white">{item.label}</div>
          {item.note && (
            <div className="text-[10px] text-[#A7B0AA]">{item.note}</div>
          )}
        </div>
        <div className={`text-sm font-bold tabular-nums shrink-0 ${toneClass}`}>
          {item.value}
        </div>
      </div>
    );
  }

  if (item.type === 'revenue_arena' || item.type === 'expense') {
    return (
      <div
        key={key}
        className="rounded-lg border border-[#27493B] bg-[#101820] px-3 py-2 mb-1.5 last:mb-0 flex items-center justify-between gap-2"
      >
        <div className="min-w-0">
          <div className="text-xs font-semibold text-white truncate">
            {item.title}
          </div>
          {item.subtitle && (
            <div className="text-[10px] text-[#A7B0AA]">{item.subtitle}</div>
          )}
        </div>
        <div className="text-xs font-bold text-[#A3FF12] tabular-nums shrink-0">
          {formatINR(item.amount)}
        </div>
      </div>
    );
  }

  if (item.type === 'slot') {
    const statusKey = String(item.status || 'pending').toLowerCase();
    const badge = STATUS_BADGE_MAP[statusKey] || STATUS_BADGE_MAP.pending;
    return (
      <div
        key={key}
        className="rounded-lg border border-[#27493B] bg-[#101820] px-3 py-2 mb-1.5 last:mb-0"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-white truncate">
            {item.arenaName}
          </span>
          <span
            className={`shrink-0 inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold tracking-wide ${badge.classes}`}
          >
            {badge.label}
          </span>
        </div>
        <div className="mt-1 text-[11px] text-[#A7B0AA]">
          {item.date} · {item.slot}
        </div>
      </div>
    );
  }

  if (item.type === 'availability') {
    const badgeClasses = item.isOpen
      ? 'bg-[#22C55E]/15 text-[#A3FF12] border-[#22C55E]/40'
      : item.statusBadge === 'PENDING'
      ? 'bg-amber-500/15 text-amber-300 border-amber-400/40'
      : 'bg-rose-500/15 text-rose-300 border-rose-400/40';
    return (
      <div
        key={key}
        className="rounded-lg border border-[#27493B] bg-[#101820] px-3 py-2 mb-1.5 last:mb-0"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-white truncate">
              {item.arenaName}
            </div>
            <div className="text-[10px] font-medium text-[#A3FF12] mt-0.5">
              {item.sport} · {item.rateLabel}
            </div>
          </div>
          <span
            className={`shrink-0 inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold tracking-wide ${badgeClasses}`}
          >
            {item.statusBadge}
          </span>
        </div>

        <div className="mt-1.5 text-[11px] text-white leading-snug">
          {item.openText}
        </div>
        {item.bookedText && (
          <div className="mt-0.5 text-[10px] text-[#A7B0AA] leading-snug">
            {item.bookedText}
          </div>
        )}
      </div>
    );
  }

  return null;
}

export default function MessageBubble({ message, onAction }) {
  const [auditOpen, setAuditOpen] = useState(false);

  const isUser = message.sender === 'user';
  const isBlocked = Boolean(message.blocked ?? message.accessDenied);
  const rawQuery = message.query_executed ?? message.sql_query ?? message.sqlQuery;
  const queryText =
    rawQuery == null
      ? ''
      : typeof rawQuery === 'string'
        ? rawQuery
        : JSON.stringify(rawQuery, null, 2);

  if (isUser) {
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-[#22C55E] px-3.5 py-2.5 text-sm font-medium leading-relaxed text-[#101820] shadow-2xs">
          {message.text}
        </div>
      </div>
    );
  }

  const hasStructuredItems =
    Array.isArray(message.items) && message.items.length > 0;
  const summaryTitle =
    typeof message.summary === 'string'
      ? message.summary
      : message.summary?.title;
  const summarySubtitle =
    typeof message.summary === 'object' ? message.summary?.subtitle : '';

  return (
    <div className="flex justify-start">
      <div className="w-full max-w-[95%] space-y-2">
        <div className="rounded-2xl rounded-bl-sm border border-[#27493B] bg-[#101820] px-3.5 py-3 text-sm leading-relaxed text-white shadow-2xs">
          {summaryTitle && (
            <div
              className={`${
                hasStructuredItems || message.text
                  ? 'mb-2.5 pb-2 border-b border-[#27493B]'
                  : ''
              }`}
            >
              <div className="text-xs font-bold text-white leading-snug">
                {summaryTitle}
              </div>
              {summarySubtitle && (
                <div className="mt-0.5 text-[11px] font-medium text-[#A7B0AA]">
                  {summarySubtitle}
                </div>
              )}
            </div>
          )}

          {hasStructuredItems ? (
            <div className="max-h-64 overflow-y-auto pr-0.5">
              {message.items.map((item, idx) => renderItemCard(item, idx))}
            </div>
          ) : (
            <p className="whitespace-pre-line text-sm leading-relaxed text-white">
              {message.text}
            </p>
          )}

          {!isBlocked &&
            (message.action?.type === 'OPEN_SCHEDULE' ||
              message.action?.type === 'OPEN_MY_BOOKINGS' ||
              message.action?.type === 'OPEN_ADMIN') && (
              <button
                type="button"
                onClick={() => onAction?.(message.action)}
                className="mt-2.5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#22C55E] px-3.5 py-2 text-xs font-semibold text-[#101820] shadow-2xs transition-colors hover:bg-[#16A34A] cursor-pointer"
              >
                <CalendarDays className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{message.action.label || 'Open View →'}</span>
              </button>
            )}
        </div>

        {isBlocked && (
          <div className="inline-flex items-center gap-1.5 rounded-md border border-rose-400/40 bg-rose-500/15 px-2.5 py-1 text-[11px] font-semibold tracking-wide text-rose-200">
            <ShieldBan className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>ACCESS DENIED — RBAC GUARDRAIL</span>
          </div>
        )}

        {!isBlocked && queryText && (
          <div className="rounded-lg border border-[#27493B] bg-[#101820] px-2.5 py-1.5">
            <button
              type="button"
              onClick={() => setAuditOpen((prev) => !prev)}
              aria-expanded={auditOpen}
              className="flex w-full items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-wider text-[#A7B0AA] hover:text-white transition-colors cursor-pointer"
            >
              <span className="inline-flex items-center gap-1.5">
                <Database className="h-3 w-3 text-[#A3FF12]" aria-hidden="true" />
                <span>Query Audit</span>
              </span>
              {auditOpen ? (
                <ChevronDown className="h-3 w-3 shrink-0" />
              ) : (
                <ChevronRight className="h-3 w-3 shrink-0" />
              )}
            </button>

            {auditOpen && (
              <code className="mt-1.5 block overflow-x-auto whitespace-pre-wrap break-all border-t border-[#27493B] pt-1.5 font-mono text-[11px] leading-snug text-[#A3FF12]">
                {queryText}
              </code>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
