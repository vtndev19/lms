import React, { useEffect, useRef } from "react";
import loadingAnimationData from "../lib/loading.json";

interface LottieLoadingProps {
  label?: string;
  size?: "sm" | "md" | "lg";
  className?: string;
}

const SIZE_CLASSES: Record<"sm" | "md" | "lg", string> = {
  sm: "w-40 h-10",
  md: "w-60 sm:w-64 h-[60px] sm:h-16",
  lg: "w-64 sm:w-80 h-16 sm:h-20",
};

export function LottieLoading({
  label = "Đang tải dữ liệu...",
  size = "md",
  className = "",
}: LottieLoadingProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    let animationInstance: { destroy: () => void } | null = null;

    import("lottie-web")
      .then((mod) => {
        if (!active || !containerRef.current) return;
        const lottie = mod.default || mod;
        animationInstance = lottie.loadAnimation({
          container: containerRef.current,
          renderer: "svg",
          loop: true,
          autoplay: true,
          animationData: loadingAnimationData,
        });
      })
      .catch(() => {});

    return () => {
      active = false;
      if (animationInstance) {
        animationInstance.destroy();
      }
    };
  }, []);

  return (
    <div
      className={`flex flex-col items-center justify-center gap-2 ${className}`}
      role="status"
      aria-live="polite"
    >
      <div ref={containerRef} className={SIZE_CLASSES[size]} aria-hidden="true" />
      {label && (
        <p className="text-xs font-medium text-slate-600 text-center">{label}</p>
      )}
    </div>
  );
}

export function FullPageLoading({
  label = "Đang tải dữ liệu...",
  minHeight = "min-h-screen",
}: {
  label?: string;
  minHeight?: string;
}) {
  return (
    <div className={`${minHeight} flex items-center justify-center bg-slate-100 px-4`}>
      <LottieLoading label={label} size="lg" />
    </div>
  );
}
