/* eslint-disable @next/next/no-img-element */
"use client";
import classNames from "classnames";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Category,
  CATEGORY_METADATA,
  FloorData,
  ImageExample,
  TextExample,
} from "../data";
import {
  PRESENTER_MESSAGE_TYPE,
  PROJECTOR_MESSAGE_TYPE,
} from "../presenter/page";
import { useSound } from "../hooks/useSound";
import { useFloorChannel } from "../hooks/useFloorChannel";
import { useSearchParams } from "next/navigation";
import FloorPageLayout from "../components/FloorPageLayout";

export enum REVEAL_STATE {
  NOT_STARTED = "NOT_STARTED",
  NOT_REVEALED = "NOT_REVEALED",
  REVEALED = "REVEALED",
  PASSED = "PASSED",
  FINISHED = "FINISHED",
}

export default function Round({
  category,
  challenger,
  defender,
  onFinish,
}: {
  category: Category;
  challenger: FloorData;
  defender: FloorData;
  onFinish: (
    winner: FloorData,
    loser: FloorData,
    newCategory: Category
  ) => void;
}) {
  const { folder, examples: rawExamples } = CATEGORY_METADATA[category];
  const searchParams = useSearchParams();
  const { playSound, preloadSounds, unlockAudio, isAudioUnlocked } = useSound();

  const [selectedExampleIndex, setSelectedExampleIndex] = useState(0);

  const [challengerTimeLeft, setChallengerTimeLeft] = useState(45);
  const [defenderTimeLeft, setDefenderTimeLeft] = useState(45);

  const [currentTurn, setCurrentTurn] = useState<"challenger" | "defender">();

  const [countdown, setCountdown] = useState<number | null>(null);

  const [revealExampleName, setRevealExampleName] = useState<REVEAL_STATE>(
    REVEAL_STATE.NOT_STARTED
  );

  // Refs for values that callbacks need to read at call-time (not closure-time)
  const revealExampleNameRef = useRef(revealExampleName);
  const challengerTimeRef = useRef(challengerTimeLeft);
  const defenderTimeRef = useRef(defenderTimeLeft);
  const currentTurnRef = useRef(currentTurn);
  const selectedExampleIndexRef = useRef(selectedExampleIndex);

  useEffect(() => { revealExampleNameRef.current = revealExampleName; });
  useEffect(() => { challengerTimeRef.current = challengerTimeLeft; });
  useEffect(() => { defenderTimeRef.current = defenderTimeLeft; });
  useEffect(() => { currentTurnRef.current = currentTurn; });
  useEffect(() => { selectedExampleIndexRef.current = selectedExampleIndex; });

  const shuffle = (items: any[]) => {
    return items.sort(() => Math.random() - 0.5);
  };

  const examples = useMemo(() => {
    if (searchParams.get("debug") === "true") {
      return shuffle(rawExamples);
    }

    return rawExamples;
  }, [rawExamples, searchParams]);

  // Outbound channel: round → presenter
  const { postMessage: postToPresenter } = useFloorChannel("the-floor-presenter");

  const onRoundFinish = useCallback(
    (forceWin?: "challenger" | "defender") => {
      let winner =
        challengerTimeRef.current > defenderTimeRef.current ? challenger : defender;

      let loser =
        challengerTimeRef.current > defenderTimeRef.current ? defender : challenger;

      if (forceWin) {
        winner = forceWin === "challenger" ? challenger : defender;
        loser = forceWin === "challenger" ? defender : challenger;
      }

      onFinish(winner, loser, challenger.category);

      postToPresenter({
        type: PRESENTER_MESSAGE_TYPE.END_ROUND,
      });
    },
    [challenger, defender, onFinish, postToPresenter]
  );

  const onNext = useCallback(
    async (timeout: number = 1000) => {
      await new Promise((resolve) => setTimeout(resolve, timeout));
      if (examples.length - 1 === selectedExampleIndexRef.current) {
        setRevealExampleName(REVEAL_STATE.FINISHED);
        return;
      }

      setRevealExampleName(REVEAL_STATE.NOT_REVEALED);
      setSelectedExampleIndex((prev) => prev + 1);
    },
    [examples]
  );

  const onPass = useCallback(async () => {
    if (revealExampleNameRef.current !== REVEAL_STATE.NOT_REVEALED) {
      return;
    }

    setRevealExampleName(REVEAL_STATE.PASSED);
    playSound("incorrect-buzz");
    await onNext(3000);
  }, [onNext, playSound]);

  const onReveal = useCallback(async () => {
    if (revealExampleNameRef.current !== REVEAL_STATE.NOT_REVEALED) {
      return;
    }

    setRevealExampleName(REVEAL_STATE.REVEALED);
    playSound("correct-ding");
    await onNext();
    setCurrentTurn(currentTurnRef.current === "challenger" ? "defender" : "challenger");
  }, [onNext, playSound]);

  useEffect(() => {
    if (countdown === null) {
      return;
    }

    if (countdown === 0) {
      setCurrentTurn("challenger");
      setCountdown(null);
      return;
    }

    const timer = setTimeout(() => {
      setCountdown(countdown - 1);
    }, 1000);

    return () => clearTimeout(timer);
  }, [countdown]);

  useEffect(() => {
    if (!currentTurn) {
      return;
    }

    const interval = setInterval(async () => {
      // Check the ref value to avoid needing revealExampleName in dependencies
      if (
        // If the answer is revealed, don't count down
        revealExampleNameRef.current === REVEAL_STATE.REVEALED ||
        // If the round is finished, don't count down
        revealExampleNameRef.current === REVEAL_STATE.FINISHED
      ) {
        return;
      }

      if (currentTurn === "challenger") {
        setChallengerTimeLeft((prev) => {
          const newTime = prev - 1;
          if (newTime <= 0) {
            setRevealExampleName(REVEAL_STATE.FINISHED);
            return 0;
          }
          return newTime;
        });
      } else {
        setDefenderTimeLeft((prev) => {
          const newTime = prev - 1;
          if (newTime <= 0) {
            setRevealExampleName(REVEAL_STATE.FINISHED);

            return 0;
          }
          return newTime;
        });
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [currentTurn]);

  // Refs for callbacks so the channel listener always calls the latest version
  const onRoundFinishRef = useRef(onRoundFinish);
  useEffect(() => { onRoundFinishRef.current = onRoundFinish; });
  const onPassRef = useRef(onPass);
  useEffect(() => { onPassRef.current = onPass; });
  const onRevealRef = useRef(onReveal);
  useEffect(() => { onRevealRef.current = onReveal; });
  const playSoundRef = useRef(playSound);
  useEffect(() => { playSoundRef.current = playSound; });

  // Inbound channel: presenter → round
  useFloorChannel("the-floor-projector", (event) => {
    switch (event.data.type) {
      case PROJECTOR_MESSAGE_TYPE.START_ROUND:
        setCountdown(3);
        setRevealExampleName(REVEAL_STATE.NOT_REVEALED);
        playSoundRef.current("countdown");
        break;
      case PROJECTOR_MESSAGE_TYPE.FINISH_ROUND:
        onRoundFinishRef.current(event.data.forceWin);
        break;
      case PROJECTOR_MESSAGE_TYPE.PASS_ROUND:
        onPassRef.current();
        break;
      case PROJECTOR_MESSAGE_TYPE.REVEAL_ROUND:
        onRevealRef.current();
        break;
      case PROJECTOR_MESSAGE_TYPE.RANDOMIZER:
        playSoundRef.current("randomizer");
        break;
      default:
        console.warn("Unknown message type", event.data.type);
        break;
    }
  });

  useEffect(() => {
    preloadSounds();
  }, [preloadSounds]);

  // Sync current round state to presenter
  useEffect(() => {
    const example = examples[selectedExampleIndex];
    postToPresenter({
      type: PRESENTER_MESSAGE_TYPE.SET_CURRENT_ROUND_EXAMPLE,
      category,
      example,
      selectedExampleIndex,
      state: revealExampleName,
      debugExamples: examples,
      challenger,
      defender,
    });
  }, [
    selectedExampleIndex,
    examples,
    postToPresenter,
    category,
    revealExampleName,
    challenger,
    defender,
  ]);

  const isFinished = revealExampleName === REVEAL_STATE.FINISHED;
  const isBad =
    revealExampleName === REVEAL_STATE.PASSED ||
    revealExampleName === REVEAL_STATE.FINISHED;

  const soundUnlockOverlay = !isAudioUnlocked ? (
    <button
      type="button"
      className="absolute inset-0 z-50 flex items-center justify-center bg-black/70 text-white text-3xl font-bold cursor-pointer"
      onClick={() => void unlockAudio()}
    >
      Click to enable sound
    </button>
  ) : null;

  if (currentTurn == null) {
    return (
      <FloorPageLayout>
        {soundUnlockOverlay}
        <div className="flex items-center justify-center w-full h-full">
          <p className="text-[12rem] font-bold text-yellow-500 text-center">
            {countdown !== null ? countdown : "THE FLOOR"}
          </p>
        </div>
      </FloorPageLayout>
    );
  }

  return (
    <FloorPageLayout>
      {soundUnlockOverlay}
      <div className="p-10 relative w-full h-full">
        <div className="flex flex-col items-center justify-center bg-white h-[75vh] mx-auto rounded-lg p-4">
          <RoundDisplay
            examples={examples}
            selectedExampleIndex={selectedExampleIndex}
            folder={folder}
          />
        </div>
        <div className="flex flex-col gap-2 w-full">
          <div className="flex flex-row gap-2 w-full justify-between p-2">
            <div
              className={classNames(
                "bg-blue-500 outline outline-4 outline-yellow-500 px-6 py-3 transform skew-x-[15deg] flex items-center justify-center min-w-[120px] min-h-[60px] rounded",
                {
                  "bg-red-500": currentTurn === "challenger" && isBad,
                  "bg-gray-500": currentTurn !== "challenger" && !isFinished,
                  "bg-green-500": currentTurn !== "challenger" && isFinished,
                }
              )}
            >
              <p className="text-2xl font-bold text-white uppercase transform skew-x-[-15deg]">
                {challenger.person}
              </p>
            </div>
            <div
              className={classNames(
                "bg-blue-500 outline outline-4 outline-yellow-500 px-6 py-3 transform skew-x-[-15deg] flex items-center justify-center min-w-[120px] min-h-[60px] rounded",
                {
                  "bg-red-500": currentTurn === "defender" && isBad,
                  "bg-gray-500": currentTurn !== "defender" && !isFinished,
                  "bg-green-500": currentTurn !== "defender" && isFinished,
                }
              )}
            >
              <p className="text-2xl font-bold text-white uppercase transform skew-x-[15deg]">
                {defender.person}
              </p>
            </div>
          </div>
          <div className="flex flex-row gap-2 w-full px-4">
            <div
              className={classNames(
                "bg-blue-600 px-6 py-4 rounded flex items-center justify-center min-w-[120px]",
                {
                  "outline outline-4 outline-yellow-500":
                    currentTurn === "challenger",
                  "bg-green-500": currentTurn !== "challenger" && isFinished,
                  "bg-red-500": currentTurn === "challenger" && isBad,
                  "bg-gray-500": currentTurn !== "challenger" && !isFinished,
                }
              )}
            >
              <p className="text-4xl font-bold text-white">
                {challengerTimeLeft}
              </p>
            </div>
            <div
              className={classNames(
                "flex-1 bg-blue-600 px-6 py-4 rounded flex items-center justify-center",
                {
                  "bg-red-500": isBad,
                }
              )}
            >
              <p className="text-4xl font-bold uppercase text-white">
                {revealExampleName !== REVEAL_STATE.NOT_REVEALED
                  ? examples[selectedExampleIndex]?.name || ""
                  : ""}
              </p>
            </div>
            <div
              className={classNames(
                "bg-blue-600 px-6 py-4 rounded flex items-center justify-center min-w-[120px]",
                {
                  "outline outline-4 outline-yellow-500":
                    currentTurn === "defender",
                  "bg-green-500": currentTurn !== "defender" && isFinished,
                  "bg-red-500": currentTurn === "defender" && isBad,
                  "bg-gray-500": currentTurn !== "defender" && !isFinished,
                }
              )}
            >
              <p className={"text-4xl font-bold text-white"}>
                {defenderTimeLeft}
              </p>
            </div>
          </div>
        </div>
      </div>
    </FloorPageLayout>
  );
}

export function RoundDisplay({
  examples,
  selectedExampleIndex,
  folder,
}: {
  examples: ImageExample[] | TextExample[];
  selectedExampleIndex: number;
  folder: string;
}) {
  const example = examples[selectedExampleIndex];

  // Preload upcoming images to prevent flashing
  useEffect(() => {
    for (let i = 1; i <= 3; i++) {
      const nextIndex = selectedExampleIndex + i;
      if (nextIndex < examples.length) {
        const nextExample = examples[nextIndex];
        if (nextExample && "image" in nextExample) {
          const img = new Image();
          img.src = `/images/${folder}/${nextExample.image}`;
        }
      }
    }
  }, [selectedExampleIndex, examples, folder]);

  if (!example) {
    return null;
  }

  return (
    <div className="relative w-full h-full flex items-center justify-center">
      {"text" in example ? (
        <p
          className="text-8xl text-wrap text-center font-bold text-black animate-fade-in"
          key={selectedExampleIndex}
        >
          {example.text}
        </p>
      ) : (
        <img
          src={`/images/${folder}/${example.image}`}
          className="h-full w-auto max-w-full object-contain rounded animate-fade-in"
          key={`${folder}-${example.image}-${selectedExampleIndex}`}
          loading="eager"
          decoding="sync"
          alt=""
        />
      )}
    </div>
  );
}
