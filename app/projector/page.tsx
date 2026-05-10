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

    // Random duration between 5 and 7 seconds
    const randomDuration = 5000 + Math.random() * 2000; // 5000-7000ms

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

  const previousDataRef = useRef<FloorData[] | undefined>(undefined);
  const [mergedOwnerKey, setMergedOwnerKey] = useState<string | null>(null);

  useEffect(() => {
    const prev = previousDataRef.current;
    const curr = gameDetails?.data;
    if (prev && curr && prev.length === curr.length) {
      for (let i = 0; i < curr.length; i++) {
        if (getOwnerKey(prev[i]) !== getOwnerKey(curr[i])) {
          setMergedOwnerKey(getOwnerKey(curr[i]));
          break;
        }
      }
    }
    previousDataRef.current = curr;
  }, [gameDetails?.data]);

  useEffect(() => {
    if (!mergedOwnerKey) return;
    const t = setTimeout(() => setMergedOwnerKey(null), 900);
    return () => clearTimeout(t);
  }, [mergedOwnerKey]);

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
  const totalCols = lastRowCount > 0 ? gridCols * lastRowCount : gridCols;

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

            const layout = getCellLayout(
              index,
              gameDetails?.data ?? [],
              gridCols,
            );
            const isJustMerged =
              mergedOwnerKey === getOwnerKey(floorPiece);
            const pos = getGridPosition(index, totalTiles, gridCols);

            return (
              <FloorPiece
                key={index}
                floorPiece={floorPiece}
                isSelected={isSameCategoryAndPerson}
                isHighlighted={!isRandomizing && isHighlighted}
                isRandomizing={isRandomizing}
                onSelect={onStartRound}
                selectedFloorPiece={selectedFloorPiece}
                position={pos}
                borderTop={layout.borderTop}
                borderRight={layout.borderRight}
                borderBottom={layout.borderBottom}
                borderLeft={layout.borderLeft}
                isJustMerged={isJustMerged}
              />
            );
          })}
          {gameDetails?.data?.map((floorPiece: FloorData, index: number) => {
            const layout = getCellLayout(
              index,
              gameDetails?.data ?? [],
              gridCols,
            );
            if (!layout.isCanonical) return null;

            const isSameCategoryAndPerson =
              selectedFloorPiece?.category === floorPiece.category &&
              selectedFloorPiece?.person === floorPiece.person;
            const isHighlighted = highlightedFloorPieceCategories.includes(
              floorPiece.category,
            );
            const isJustMerged =
              mergedOwnerKey === getOwnerKey(floorPiece);
            const placement = getLabelPlacement(
              index,
              gameDetails?.data ?? [],
              gridCols,
            );

            return (
              <TerritoryLabel
                key={`label-${index}`}
                floorPiece={floorPiece}
                placement={placement}
                isSelected={isSameCategoryAndPerson}
                isHighlighted={!isRandomizing && isHighlighted}
                isRandomizing={isRandomizing}
                isJustMerged={isJustMerged}
                isSmallGrid={gridCols <= 3}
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
  position,
  borderTop = true,
  borderRight = true,
  borderBottom = true,
  borderLeft = true,
  isJustMerged = false,
}: {
  floorPiece: FloorData;
  isSelected: boolean;
  isHighlighted: boolean;
  isRandomizing: boolean;
  onSelect: (floorPiece: FloorData) => void;
  selectedFloorPiece?: FloorData;
  position: GridPosition;
  borderTop?: boolean;
  borderRight?: boolean;
  borderBottom?: boolean;
  borderLeft?: boolean;
  isJustMerged?: boolean;
}) {
  const onClick = () => {
    if (isSelected) {
      onSelect(floorPiece);
      return;
    }
    if (!isHighlighted && selectedFloorPiece) return;
    onSelect(floorPiece);
  };

  return (
    <button
      className={classNames(
        "relative font-bold overflow-hidden",
        {
          "border-yellow-500": isHighlighted,
          "border-white": !isHighlighted,
          "border-t-2": borderTop && isHighlighted,
          "border-r-2": borderRight && isHighlighted,
          "border-b-2": borderBottom && isHighlighted,
          "border-l-2": borderLeft && isHighlighted,
          "border-t": borderTop && !isHighlighted,
          "border-r": borderRight && !isHighlighted,
          "border-b": borderBottom && !isHighlighted,
          "border-l": borderLeft && !isHighlighted,
          "bg-blue-100": isSelected,
          "bg-blue-400": isHighlighted,
        },
      )}
      style={{
        gridRowStart: position.row + 1,
        gridRowEnd: position.row + 2,
        gridColumnStart: position.colStart + 1,
        gridColumnEnd: position.colEnd + 2,
      }}
      onClick={onClick}
    >
      {isJustMerged && (
        <span
          className="animate-merge-glow absolute inset-0 pointer-events-none"
          aria-hidden
        />
      )}
    </button>
  );
});

type LabelPlacement = {
  rowStart: number;
  rowEnd: number;
  colStart: number;
  colEnd: number;
};

const TerritoryLabel = memo(function TerritoryLabel({
  floorPiece,
  placement,
  isSelected,
  isHighlighted,
  isRandomizing,
  isJustMerged,
  isSmallGrid,
}: {
  floorPiece: FloorData;
  placement: LabelPlacement;
  isSelected: boolean;
  isHighlighted: boolean;
  isRandomizing: boolean;
  isJustMerged: boolean;
  isSmallGrid: boolean;
}) {
  const showCategory = (isSelected || isHighlighted) && !isRandomizing;

  return (
    <div
      className={classNames(
        "relative z-10 flex flex-col items-center justify-center font-bold pointer-events-none px-2 text-center",
        isSelected ? "text-black" : "text-white",
      )}
      style={{
        gridRowStart: placement.rowStart + 1,
        gridRowEnd: placement.rowEnd + 2,
        gridColumnStart: placement.colStart + 1,
        gridColumnEnd: placement.colEnd + 2,
      }}
    >
      <div
        key={getOwnerKey(floorPiece)}
        className={classNames(
          "flex flex-col items-center justify-center",
          isJustMerged && "animate-merge-in",
        )}
      >
        <p className={isSmallGrid ? "text-lg" : "text-sm"}>
          {floorPiece.person}
        </p>
        <p
          className={classNames(
            "transition-opacity duration-300",
            isSmallGrid ? "text-sm" : "text-xs",
            showCategory || isJustMerged ? "opacity-100" : "opacity-0",
          )}
        >
          {floorPiece.category}
        </p>
      </div>
    </div>
  );
});

const getLabelPlacement = (
  canonicalIndex: number,
  data: FloorData[],
  cols: number,
): LabelPlacement => {
  const totalTiles = data.length;
  const owner = getOwnerKey(data[canonicalIndex]);
  const memberPositions: GridPosition[] = [];
  let rowStart = Infinity;
  let rowEnd = -Infinity;
  let colStart = Infinity;
  let colEnd = -Infinity;

  for (let i = 0; i < totalTiles; i++) {
    if (getOwnerKey(data[i]) === owner) {
      const pos = getGridPosition(i, totalTiles, cols);
      memberPositions.push(pos);
      if (pos.row < rowStart) rowStart = pos.row;
      if (pos.row > rowEnd) rowEnd = pos.row;
      if (pos.colStart < colStart) colStart = pos.colStart;
      if (pos.colEnd > colEnd) colEnd = pos.colEnd;
    }
  }

  let bboxFullyOwned = true;
  for (let i = 0; i < totalTiles; i++) {
    if (getOwnerKey(data[i]) === owner) continue;
    const pos = getGridPosition(i, totalTiles, cols);
    const overlapsBox =
      pos.row >= rowStart &&
      pos.row <= rowEnd &&
      pos.colStart <= colEnd &&
      pos.colEnd >= colStart;
    if (overlapsBox) {
      bboxFullyOwned = false;
      break;
    }
  }

  if (bboxFullyOwned) {
    return { rowStart, rowEnd, colStart, colEnd };
  }

  const avgRow =
    memberPositions.reduce((sum, p) => sum + p.row, 0) / memberPositions.length;
  const avgCol =
    memberPositions.reduce((sum, p) => sum + (p.colStart + p.colEnd) / 2, 0) /
    memberPositions.length;
  let best = memberPositions[0];
  let bestDist = Infinity;
  for (const p of memberPositions) {
    const cx = (p.colStart + p.colEnd) / 2;
    const d = (p.row - avgRow) ** 2 + (cx - avgCol) ** 2;
    if (d < bestDist) {
      bestDist = d;
      best = p;
    }
  }
  return {
    rowStart: best.row,
    rowEnd: best.row,
    colStart: best.colStart,
    colEnd: best.colEnd,
  };
};

const getOwnerKey = (piece: FloorData) => `${piece.person}|${piece.category}`;

type CellLayout = {
  borderTop: boolean;
  borderRight: boolean;
  borderBottom: boolean;
  borderLeft: boolean;
  isCanonical: boolean;
};

const getCellLayout = (
  index: number,
  data: FloorData[],
  cols: number,
): CellLayout => {
  const totalTiles = data.length;
  if (cols <= 0 || totalTiles === 0) {
    return {
      borderTop: true,
      borderRight: true,
      borderBottom: true,
      borderLeft: true,
      isCanonical: true,
    };
  }
  const owner = getOwnerKey(data[index]);
  const pos = getGridPosition(index, totalTiles, cols);

  let hasUp = false;
  let allUpSame = true;
  let hasDown = false;
  let allDownSame = true;
  let hasLeft = false;
  let allLeftSame = true;
  let hasRight = false;
  let allRightSame = true;

  for (let i = 0; i < totalTiles; i++) {
    if (i === index) continue;
    const otherPos = getGridPosition(i, totalTiles, cols);
    const otherIsSame = getOwnerKey(data[i]) === owner;
    const colsOverlap =
      otherPos.colStart <= pos.colEnd && otherPos.colEnd >= pos.colStart;

    if (otherPos.row === pos.row - 1 && colsOverlap) {
      hasUp = true;
      if (!otherIsSame) allUpSame = false;
    }
    if (otherPos.row === pos.row + 1 && colsOverlap) {
      hasDown = true;
      if (!otherIsSame) allDownSame = false;
    }
    if (otherPos.row === pos.row && otherPos.colEnd === pos.colStart - 1) {
      hasLeft = true;
      if (!otherIsSame) allLeftSame = false;
    }
    if (otherPos.row === pos.row && otherPos.colStart === pos.colEnd + 1) {
      hasRight = true;
      if (!otherIsSame) allRightSame = false;
    }
  }

  let isCanonical = true;
  for (let i = 0; i < index; i++) {
    if (getOwnerKey(data[i]) === owner) {
      isCanonical = false;
      break;
    }
  }

  return {
    borderTop: !(hasUp && allUpSame),
    borderRight: !(hasRight && allRightSame),
    borderBottom: !(hasDown && allDownSame),
    borderLeft: !(hasLeft && allLeftSame),
    isCanonical,
  };
};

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
