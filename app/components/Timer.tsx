import React, { useEffect, useRef, useState } from "react";

interface TimerProps {
  deadline: any;
  onExpire?: () => void;
}

export const Timer: React.FC<TimerProps> = ({ deadline, onExpire }) => {
  const [timeLeftMs, setTimeLeftMs] = useState<number | null>(null);
  const onExpireRef = useRef(onExpire);

  useEffect(() => {
    onExpireRef.current = onExpire;
  }, [onExpire]);

  useEffect(() => {
    if (!deadline) {
      setTimeLeftMs(null);
      return;
    }

    let deadlineDate: Date;
    if (deadline.toDate && typeof deadline.toDate === "function") {
      deadlineDate = deadline.toDate();
    } else if (deadline.seconds) {
      deadlineDate = new Date(deadline.seconds * 1000);
    } else if (typeof deadline === "string" || typeof deadline === "number") {
      deadlineDate = new Date(deadline);
    } else if (deadline instanceof Date) {
      deadlineDate = deadline;
    } else {
      setTimeLeftMs(null);
      return;
    }

    const initialDiff = deadlineDate.getTime() - Date.now();
    if (initialDiff <= 0) {
      setTimeLeftMs(0);
      if (onExpireRef.current) onExpireRef.current();
      return;
    }
    setTimeLeftMs(initialDiff);

    const interval = setInterval(() => {
      const now = new Date().getTime();
      const diff = deadlineDate.getTime() - now;

      if (diff <= 0) {
        setTimeLeftMs(0);
        clearInterval(interval);
        if (onExpireRef.current) onExpireRef.current();
      } else {
        setTimeLeftMs(diff);
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [deadline]);

  if (timeLeftMs === null) {
    return (
      <div className="px-gutter-md py-gutter-xs bg-light-surface-container-low border border-light-outline-variant flex items-center gap-gutter-xs rounded-none">
        <span className="material-symbols-outlined text-headline-sm text-light-on-surface-variant" aria-hidden="true">
          timer
        </span>
        <span className="font-label text-label-md text-light-on-surface-variant">Không giới hạn</span>
      </div>
    );
  }

  const totalSec = Math.floor(timeLeftMs / 1000);
  const hours = Math.floor(totalSec / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;

  const pad = (n: number) => n.toString().padStart(2, "0");
  const timeFormatted =
    hours > 0
      ? `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`
      : `${pad(minutes)}:${pad(seconds)}`;

  const isCritical = totalSec <= 60;
  const isWarning = totalSec <= 300 && !isCritical;

  return (
    <div
      className={`px-gutter-md py-gutter-xs border flex items-center gap-gutter-xs rounded-none ${
        isCritical
          ? "bg-light-error-container text-light-on-error-container border-light-error animate-pulse"
          : isWarning
          ? "bg-light-warning-container text-light-on-warning-container border-light-warning"
          : "bg-light-surface-container-low text-light-on-surface border-light-outline-variant"
      }`}
    >
      <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
        {isCritical ? "warning" : "timer"}
      </span>
      <span className="font-mono text-mono-md tabular-nums">{timeFormatted}</span>
    </div>
  );
};
