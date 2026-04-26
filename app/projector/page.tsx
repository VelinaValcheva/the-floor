"use client";
import {
  memo,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Category, FloorData, GameDetails } from "../data";
import classNames from "classnames";
import { PROJECTOR_MESSAGE_TYPE } from "../presenter/page";
import Round from "./round";
import { useLocalStorage } from "usehooks-ts";
import confetti from "canvas-confetti";
import FloorPageLayout from "../components/FloorPageLayout";
import FloorButton from "../components/FloorButton";
import { useFloorChannel } from "../hooks/useFloorChannel";

interface Round {
  category: Category;
  challenger: FloorData;
  defender: FloorData;
}

export function Projector() {
  const [mounted, setMounted] = useState(false);

  const [gameDetails, setGameDetails, removeGameDetails] = useLocalStorage<
    GameDetails | undefined
  >("the-floor-data", undefined);

  const [selectedFloorPiece, setSelectedFloorPiece] = useLocalStorage<
    FloorData | undefined
  >("the-floor-selected-floor-piece", undefined);

  const [round, setRound] = useLocalStorage<Round | undefined>(
    "the-floor-round",
    undefined,
  );

  const [isRandomizing, setIsRandomizing] = useState(false);

  // Ensure we only render after hydration to avoid mismatch
  useEffect(() => {
    setMounted(true);
  }, []);

  const onRestart = useCallback(() => {
    removeGameDetails();
    setSelectedFloorPiece(undefined);
    setRound(undefined);
  }, [removeGameDetails, setSelectedFloorPiece, setRound]);

  const randomizeIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const randomizeTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const finalSelectedPieceRef = useRef<FloorData | null>(null);

  const onRandomize = useCallback(() => {
    setIsRandomizing(true);

    // Clear any existing randomize timers
    if (randomizeIntervalRef.current) {
      clearInterval(randomizeIntervalRef.current);
    }
    if (randomizeTimeoutRef.current) {
      clearTimeout(randomizeTimeoutRef.current);
    }

    const unrandomizedPieces =
      gameDetails?.data?.filter((piece) => !piece.hasPlayed) ?? [];

    if (unrandomizedPieces.length === 0) {
      setIsRandomizing(false);
      return;
    }

    // Start interval that picks a random piece every second
    randomizeIntervalRef.current = setInterval(() => {
      const randomFloorPiece =
        unrandomizedPieces[
          Math.floor(Math.random() * unrandomizedPieces.length)
        ];
      if (randomFloorPiece) {
        finalSelectedPieceRef.current = randomFloorPiece;
        setSelectedFloorPiece(randomFloorPiece);
      }
    }, 250);

    // Random duration between 4 and 6 seconds
    const randomDuration = 2000 + Math.random() * 2000; // 4000-6000ms

    // After random duration, stop the interval and mark the final piece as randomized
    randomizeTimeoutRef.current = setTimeout(() => {
      if (randomizeIntervalRef.current) {
        clearInterval(randomizeIntervalRef.current);
        randomizeIntervalRef.current = null;
      }

      const finalPiece = finalSelectedPieceRef.current;
      if (finalPiece) {
        setIsRandomizing(false);
        setGameDetails((prev) => {
          return {
            ...prev,
            data:
              prev?.data?.map((piece) => ({
                ...piece,
                hasPlayed:
                  piece.person === finalPiece.person ? true : piece.hasPlayed,
              })) ?? [],
          };
        });
      }
    }, randomDuration);
  }, [gameDetails, setSelectedFloorPiece, setGameDetails]);

  // Use refs so the channel listener always calls the latest callbacks
  // without needing to tear down and re-create the channel
  const onRandomizeRef = useRef(onRandomize);
  useEffect(() => {
    onRandomizeRef.current = onRandomize;
  });
  const onRestartRef = useRef(onRestart);
  useEffect(() => {
    onRestartRef.current = onRestart;
  });

  useFloorChannel("the-floor-projector", (event) => {
    switch (event.data.type) {
      case PROJECTOR_MESSAGE_TYPE.RANDOMIZER:
        onRandomizeRef.current();
        break;
      case PROJECTOR_MESSAGE_TYPE.GO_BACK_TO_FLOOR:
        setSelectedFloorPiece(undefined);
        break;
      case PROJECTOR_MESSAGE_TYPE.RESTART:
        onRestartRef.current();
        break;
      default:
        console.warn("Unknown message type", event.data.type);
        break;
    }
  });

  // Cleanup timers on unmount
  useEffect(() => {
    return () => {
      if (randomizeIntervalRef.current) {
        clearInterval(randomizeIntervalRef.current);
      }
      if (randomizeTimeoutRef.current) {
        clearTimeout(randomizeTimeoutRef.current);
      }
    };
  }, []);

  const gridCols = useMemo(() => {
    const count = gameDetails?.data?.length ?? 0;
    return Math.ceil(Math.sqrt(count));
  }, [gameDetails]);

  const highlightedFloorPieceCategories = useMemo(() => {
    const allSelectedFloorPieces =
      gameDetails?.data
        ?.map((piece: FloorData, index: number) => {
          const isSameCategory =
            piece.category === selectedFloorPiece?.category;
          const isSamePerson = piece.person === selectedFloorPiece?.person;
          const isValid = isSameCategory && isSamePerson;

          return isValid ? index : null;
        })
        .filter((index) => index != null) ?? [];

    if (allSelectedFloorPieces.length === 0) return [];

    const highlightedFloorPieceCategories = allSelectedFloorPieces
      .flatMap((index) =>
        getHighlightedFloorPieceCategories(
          index,
          selectedFloorPiece?.person ?? "",
          gameDetails?.data ?? [],
          gridCols,
        ),
      )
      .filter((category) => category !== selectedFloorPiece?.category);

    return Array.from(new Set(highlightedFloorPieceCategories));
  }, [selectedFloorPiece, gameDetails, gridCols]);

  const onSelectOrMerge = (
    winner: FloorData,
    loser: FloorData,
    newCategory: Category,
  ) => {
    const newWinnerPiece = {
      ...winner,
      hasPlayed: true,
      category: newCategory,
    };

    const newFloorPieces =
      gameDetails?.data?.map((piece: FloorData) => {
        // Overwrite the newly selected floor piece with the winning one (existing piece for now)
        if (
          piece.category === loser.category &&
          piece.person === loser.person
        ) {
          return newWinnerPiece;
        }

        if (
          piece.category === winner.category &&
          piece.person === winner.person
        ) {
          return newWinnerPiece;
        }

        return piece;
      }) ?? [];

    setGameDetails((prev) => {
      return {
        ...prev,
        data: newFloorPieces,
      };
    });
    setSelectedFloorPiece(newWinnerPiece);
    setRound(undefined);
  };

  const onStartRound = useCallback(
    (floorPiece: FloorData) => {
      if (selectedFloorPiece == null) {
        setSelectedFloorPiece(floorPiece);
        return;
      }

      // Deselect if clicking the same piece again
      const isSamePiece =
        selectedFloorPiece.category === floorPiece.category &&
        selectedFloorPiece.person === floorPiece.person;
      if (isSamePiece) {
        setSelectedFloorPiece(undefined);
        return;
      }

      setRound({
        category: floorPiece.category,
        challenger: selectedFloorPiece,
        defender: floorPiece,
      });
    },
    [selectedFloorPiece, setSelectedFloorPiece, setRound],
  );

  const whoIsRemaining = useMemo(
    () =>
      new Set(gameDetails?.data?.map((piece: FloorData) => piece.person) ?? []),
    [gameDetails],
  );

  useEffect(() => {
    if (whoIsRemaining.size === 1) {
      const timeout = setInterval(() => {
        // Confetti
        confetti({
          particleCount: 100,
          spread: 300,
          origin: { y: 0.5 },
        });
      }, 2000);

      return () => clearInterval(timeout);
    }
  }, [whoIsRemaining]);

  // Don't render until after hydration to avoid mismatch
  // (localStorage is unavailable during SSR, so gameDetails would be undefined)
  if (!mounted) {
    return (
      <FloorPageLayout>
        <div className="grid h-full p-20 w-full" />
      </FloorPageLayout>
    );
  }

  if (!gameDetails) {
    return (
      <FloorPageLayout>
        <div className="flex flex-col items-center justify-center h-full text-white text-xl gap-4 font-bold w-full">
          <p className="text-center">Game not found</p>
          <p className="text-center">Go back to start a new game</p>
          <FloorButton
            variant="rectangular"
            className="font-semibold"
            onClick={() => (window.location.href = "/presenter")}
          >
            Go Back
          </FloorButton>
        </div>
      </FloorPageLayout>
    );
  }

  if (whoIsRemaining.size === 1) {
    return (
      <FloorPageLayout>
        <div className="flex flex-col items-center justify-center h-full text-white text-9xl font-bold w-full">
          <p className="text-center">{Array.from(whoIsRemaining)[0]} wins!</p>
        </div>
      </FloorPageLayout>
    );
  }

  if (round) {
    return (
      <Round
        category={round.category}
        challenger={round.challenger}
        defender={round.defender}
        onFinish={onSelectOrMerge}
      />
    );
  }

  const totalTiles = gameDetails?.data?.length ?? 0;
  const gridRows = Math.ceil(totalTiles / gridCols);
  const lastRowCount = totalTiles % gridCols;
  const hasIncompleteRow = lastRowCount > 0;
  const totalCols = hasIncompleteRow ? gridCols * lastRowCount : gridCols;
  const fullRowItemSpan = hasIncompleteRow ? lastRowCount : 1;
  const lastRowItemSpan = hasIncompleteRow ? gridCols : 1;
  const fullRowItemCount = totalTiles - lastRowCount;

  return (
    <FloorPageLayout>
      <div className="flex flex-col h-full w-full">
        <h1
          className="font-bold pt-20 text-8xl text-center metallic-text"
          style={{ color: "gold", textShadow: "0 0 20px gold" }}
        >
          THE FLOOR
        </h1>
        <div
          className="grid flex-1 min-h-0 p-20 w-full"
          style={{
            gridTemplateColumns: `repeat(${totalCols}, 1fr)`,
            gridTemplateRows: `repeat(${gridRows}, 1fr)`,
          }}
        >
          {gameDetails?.data?.map((floorPiece: FloorData, index: number) => {
            const isSameCategoryAndPerson =
              selectedFloorPiece?.category === floorPiece.category &&
              selectedFloorPiece?.person === floorPiece.person;

            const isHighlighted = highlightedFloorPieceCategories.includes(
              floorPiece.category,
            );

            const colSpan =
              index < fullRowItemCount ? fullRowItemSpan : lastRowItemSpan;

            return (
              <FloorPiece
                key={floorPiece.category + "-" + index}
                floorPiece={floorPiece}
                isSelected={isSameCategoryAndPerson}
                isHighlighted={!isRandomizing && isHighlighted}
                isRandomizing={isRandomizing}
                onSelect={onStartRound}
                selectedFloorPiece={selectedFloorPiece}
                gridCols={gridCols}
                colSpan={colSpan}
              />
            );
          })}
        </div>
      </div>
    </FloorPageLayout>
  );
}

const FloorPiece = memo(function FloorPiece({
  floorPiece,
  isSelected,
  isRandomizing = false,
  isHighlighted = isRandomizing,
  onSelect,
  selectedFloorPiece,
  gridCols,
  colSpan = 1,
}: {
  floorPiece: FloorData;
  isSelected: boolean;
  isHighlighted: boolean;
  isRandomizing: boolean;
  onSelect: (floorPiece: FloorData) => void;
  selectedFloorPiece?: FloorData;
  gridCols: number;
  colSpan?: number;
}) {
  const onClick = () => {
    // Allow clicking selected piece (to deselect) or highlighted pieces (to attack)
    if (isSelected) {
      onSelect(floorPiece);
      return;
    }
    if (!isHighlighted && selectedFloorPiece) return;
    onSelect(floorPiece);
  };

  const showCategory = (isSelected || isHighlighted) && !isRandomizing;
  const isSmallGrid = gridCols <= 3;

  return (
    <button
      className={classNames(
        "flex flex-col items-center justify-center border border-white font-bold overflow-hidden",
        {
          "bg-blue-100 text-black": isSelected,
          "bg-blue-400": isHighlighted,
          "text-white": !isSelected && !isHighlighted,
          "border-yellow-500 border-2": isHighlighted,
        },
      )}
      style={{ gridColumn: `span ${colSpan}` }}
      onClick={onClick}
    >
      <p className={isSmallGrid ? "text-lg" : "text-sm"}>{floorPiece.person}</p>
      <p
        className={classNames(
          isSmallGrid ? "text-sm" : "text-xs",
          showCategory ? "opacity-100" : "opacity-0",
        )}
      >
        {floorPiece.category}
      </p>
    </button>
  );
});

type GridPosition = { row: number; colStart: number; colEnd: number };

const getGridPosition = (
  index: number,
  totalTiles: number,
  gridCols: number,
): GridPosition => {
  const lastRowCount = totalTiles % gridCols;
  const hasIncompleteRow = lastRowCount > 0;
  const fullRowItemSpan = hasIncompleteRow ? lastRowCount : 1;
  const lastRowItemSpan = hasIncompleteRow ? gridCols : 1;
  const fullRowItemCount = totalTiles - lastRowCount;

  if (index < fullRowItemCount) {
    const row = Math.floor(index / gridCols);
    const colInRow = index % gridCols;
    const colStart = colInRow * fullRowItemSpan;
    return { row, colStart, colEnd: colStart + fullRowItemSpan - 1 };
  }
  const row = fullRowItemCount / gridCols;
  const colInRow = index - fullRowItemCount;
  const colStart = colInRow * lastRowItemSpan;
  return { row, colStart, colEnd: colStart + lastRowItemSpan - 1 };
};

const isVisuallyAdjacent = (a: GridPosition, b: GridPosition): boolean => {
  const rowDiff = Math.abs(a.row - b.row);
  if (rowDiff > 1) return false;

  if (rowDiff === 0) {
    return a.colEnd + 1 === b.colStart || b.colEnd + 1 === a.colStart;
  }
  return a.colStart <= b.colEnd && a.colEnd >= b.colStart;
};

const getHighlightedFloorPieceCategories = (
  selectedIndex: number,
  selectedPerson: string,
  floorPieces: FloorData[],
  cols: number,
): string[] => {
  if (selectedIndex === -1) return [];

  const totalTiles = floorPieces.length;
  const selectedPos = getGridPosition(selectedIndex, totalTiles, cols);

  const categories: string[] = [];
  for (let i = 0; i < floorPieces.length; i++) {
    if (i === selectedIndex) continue;
    const piece = floorPieces[i];
    if (!piece || piece.person === selectedPerson) continue;
    const pos = getGridPosition(i, totalTiles, cols);
    if (isVisuallyAdjacent(selectedPos, pos)) {
      categories.push(piece.category);
    }
  }
  return categories;
};

export default function ProjectorPage() {
  return (
    <Suspense fallback={<div>Loading...</div>}>
      <Projector />
    </Suspense>
  );
}
