import { useCallback, useRef } from "react";

type SoundName = "incorrect-buzz" | "correct-ding" | "countdown"| "randomizer";

const SOUND_PATHS: Record<SoundName, string> = {
  "incorrect-buzz": "/sounds/incorrect-buzz.m4a",
  "correct-ding": "/sounds/Correct ding.m4a",
  countdown: "/sounds/Countdown.m4a",
  randomizer: "/sounds/RandomizerMusic.mp3",
};

/**
 * Custom hook for playing sounds with preloading and error handling
 */
export function useSound() {
  const audioCache = useRef<Map<SoundName, HTMLAudioElement>>(new Map());

  const getAudio = useCallback((soundName: SoundName): HTMLAudioElement => {
    if (!audioCache.current.has(soundName)) {
      const audio = new Audio(SOUND_PATHS[soundName]);
      audio.preload = "auto";
      audioCache.current.set(soundName, audio);
    }
    return audioCache.current.get(soundName)!;
  }, []);

  const playSound = useCallback(
    async (soundName: SoundName, volume: number = 1.0): Promise<void> => {
      try {
        const audio = new Audio(SOUND_PATHS[soundName]);
        audio.volume = Math.max(0, Math.min(1, volume));
        await audio.play();

        return new Promise<void>((resolve) => {
          audio.addEventListener("ended", () => resolve(), { once: true });
          audio.addEventListener("error", () => resolve(), { once: true });
        });
      } catch (error) {
        console.warn(`Failed to play sound ${soundName}:`, error);
        return Promise.resolve();
      }
    },
    [],
  );

  const stopSound = useCallback((soundName: SoundName) => {
    const audio = audioCache.current.get(soundName);
    if (audio) {
      audio.pause();
      audio.currentTime = 0;
    }
  }, []);

  const stopAllSounds = useCallback(() => {
    audioCache.current.forEach((audio) => {
      audio.pause();
      audio.currentTime = 0;
    });
  }, []);

  // Preload all sounds on mount
  const preloadSounds = useCallback(() => {
    Object.keys(SOUND_PATHS).forEach((soundName) => {
      getAudio(soundName as SoundName);
    });
  }, [getAudio]);

  return {
    playSound,
    stopSound,
    stopAllSounds,
    preloadSounds,
  };
}
