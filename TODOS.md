# TODOs

## Add Vitest + unit tests for core game logic
- Set up Vitest
- Test `getHighlightedFloorPieceCategories` (corner/edge/center tiles, same-person filtering)
- Test tile merging logic (winner absorbs loser tiles, category transfer)
- Test winner determination (time-based, force-win, equal-time edge case)
- **Why:** Zero test coverage. Any future refactor could silently break game logic.
- **Blocked by:** Nothing

## Add E2E tests for BroadcastChannel presenter-projector sync
- Set up Playwright with multi-window support
- Test full game flow: setup → randomize → select → combat → merge → win
- Test message sync: presenter commands arrive at projector, projector updates arrive at presenter
- **Why:** BroadcastChannel communication is the most fragile part and hardest to manually test.
- **Blocked by:** Vitest setup (for unit tests), BroadcastChannel refactor landing
