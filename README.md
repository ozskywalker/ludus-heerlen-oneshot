# Ludus Heerlen

A digital recreation of an ancient Roman board game discovered in Heerlen, Netherlands (dating to ~100 AD). This is a tactical pursuit-and-evasion game where a team of Hunters tries to trap Prey pieces on a small network board.

### Try it out now: https://ozskywalker.github.io/ludus-heerlen-oneshot/

## Origin

This project was generated in a single conversation with Claude, Anthropic's AI assistant. The original session can be found here:

**[Original Claude session](https://claude.ai/chat/45751d29-792b-4c08-8e8e-ac1fe2466474)**

The entire application -- game logic, AI opponent, canvas rendering, and UI -- was produced in one shot, hence the repo name `ludus-heerlen-oneshot`.

## The Game

Ludus Heerlen is a turn-based strategy game played on a small graph of connected nodes:

- **Hunters** (4 pieces) try to trap all Prey so they have no legal moves
- **Prey** (2 pieces) try to survive by staying mobile
- Pieces move one step along connected edges; no jumping, no stacking
- Turns alternate: Hunter moves one piece, then Prey moves one piece

### Board Layouts

- **Classic** -- 10 nodes in an asymmetric diamond pattern (based on the historical find)
- **Alternative** -- 9 nodes in a 3x3 grid variant

### Game Modes

- **1 Player** -- Play against an AI opponent (MCTS-based, adaptive difficulty 1-20)
- **2 Player** -- Local two-player with a best-of-two format where players swap roles between rounds

## Tech Stack

- React 19 (single-component architecture, ~780 lines)
- Vite 7
- Canvas API for board rendering
- No external dependencies beyond React/ReactDOM

## Getting Started

```bash
npm install
npm run dev
```

Then open [http://localhost:5173](http://localhost:5173).

### Build for Production

```bash
npm run build
npm run preview
```

## How the AI Works

The AI uses a flat Monte Carlo Tree Search (MCTS) algorithm with UCB1 exploration:

- Runs `200 + level * 300` simulations per move (up to 6,000 at max difficulty)
- Each simulation rolls out up to 40 random moves to evaluate board positions
- Difficulty adapts automatically: increases when you win, decreases when you lose

## License

MIT
