"use client";

import { useEffect } from "react";
import type { GameDetails, Category } from "../data";

const TEST_PLAYERS: { person: string; category: Category }[] = [
  { person: "Alice", category: "Pokemon" },
  { person: "Bob", category: "Broadway shows" },
  { person: "Charlie", category: "Disney characters" },
  { person: "Diana", category: "Kitchen gadgets" },
  { person: "Eve", category: "Board games" },
];

export default function TestGamePage() {
  useEffect(() => {
    const gameDetails: GameDetails = {
      data: TEST_PLAYERS.map(({ person, category }) => ({
        person,
        category,
        hasPlayed: false,
        isStillInTheGame: true,
      })),
    };

    localStorage.setItem("the-floor-data", JSON.stringify(gameDetails));
    localStorage.removeItem("the-floor-selected-floor-piece");
    localStorage.removeItem("the-floor-round");

    window.location.href = "/projector";
  }, []);

  return (
    <div className="flex items-center justify-center h-screen text-white text-2xl">
      Setting up test game...
    </div>
  );
}
