"use client";

import { useState } from "react";

/** Keeps returning the last non-null value so a closing dialog does not go blank mid-animation. */
export function useLastDefined<T>(value: T | null): T | null {
  const [last, setLast] = useState<T | null>(value);
  if (value !== null && value !== last) setLast(value);
  return value ?? last;
}
