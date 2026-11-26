"use client";

import { useSyncExternalStore } from "react";
import {
  getServerSpeechPlaybackSnapshot,
  getSpeechPlaybackSnapshot,
  subscribeSpeechPlayback,
} from "./speech-playback";

export function useSpeechPlayback() {
  return useSyncExternalStore(subscribeSpeechPlayback, getSpeechPlaybackSnapshot, getServerSpeechPlaybackSnapshot);
}
