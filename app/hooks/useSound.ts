import { useCallback, useEffect, useRef, useState } from "react";

type SoundName = "incorrect-buzz" | "correct-ding" | "countdown" | "randomizer";

const SOUND_PATHS: Record<SoundName, string> = {
  "incorrect-buzz": "/sounds/incorrect-buzz.m4a",
  "correct-ding": "/sounds/Correct ding.m4a",
  countdown: "/sounds/Countdown.m4a",
  randomizer: "/sounds/RandomizerMusic.mp3",
};

/**
 * Custom hook for playing sounds with preloading and browser autoplay unlock.
 */
export function useSound() {
  const audioCache = useRef<Map<SoundName, HTMLAudioElement>>(new Map());
  const unlockedRef = useRef(false);
  const [isAudioUnlocked, setIsAudioUnlocked] = useState(false);

  const getAudio = useCallback((soundName: SoundName): HTMLAudioElement => {
    if (!audioCache.current.has(soundName)) {
      const audio = new Audio(SOUND_PATHS[soundName]);
      audio.preload = "auto";
      audioCache.current.set(soundName, audio);
    }
    return audioCache.current.get(soundName)!;
  }, []);

  const unlockAudio = useCallback(async () => {
    if (unlockedRef.current) return;
    unlockedRef.current = true;
    setIsAudioUnlocked(true);

    await Promise.all(
      (Object.keys(SOUND_PATHS) as SoundName[]).map(async (soundName) => {
        const audio = getAudio(soundName);
        const previousVolume = audio.volume;
        audio.volume = 0;
        try {
          await audio.play();
          audio.pause();
          audio.currentTime = 0;
        } catch {
          // Ignore — unlock may still work for subsequent plays
        }
        audio.volume = previousVolume;
      }),
    );
  }, [getAudio]);

  useEffect(() => {
    const onGesture = () => {
      void unlockAudio();
    };

    window.addEventListener("pointerdown", onGesture, { once: true });
    window.addEventListener("keydown", onGesture, { once: true });

    return () => {
      window.removeEventListener("pointerdown", onGesture);
      window.removeEventListener("keydown", onGesture);
    };
  }, [unlockAudio]);

  const playSound = useCallback(
    async (soundName: SoundName, volume: number = 1.0): Promise<void> => {
      if (!unlockedRef.current) return;

      try {
        const audio = getAudio(soundName);
        audio.volume = Math.max(0, Math.min(1, volume));
        audio.currentTime = 0;
        await audio.play();

        return new Promise<void>((resolve) => {
          audio.addEventListener("ended", () => resolve(), { once: true });
          audio.addEventListener("error", () => resolve(), { once: true });
        });
      } catch (error) {
        if (error instanceof DOMException && error.name === "NotAllowedError") {
          return;
        }
        console.warn(`Failed to play sound ${soundName}:`, error);
      }
    },
    [getAudio],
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

  const preloadSounds = useCallback(() => {
    (Object.keys(SOUND_PATHS) as SoundName[]).forEach((soundName) => {
      getAudio(soundName);
    });
  }, [getAudio]);

  return {
    playSound,
    stopSound,
    stopAllSounds,
    preloadSounds,
    unlockAudio,
    isAudioUnlocked,
  };
}
