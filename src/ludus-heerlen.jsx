import { useState, useCallback, useEffect, useRef } from "react";

// ─── BOARD DEFINITIONS ───
const CLASSIC = {
  label: "Classic",
  nodes: [
    { x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }, { x: 3, y: 0 },
    { x: 0.5, y: 1 }, { x: 2.5, y: 1 },
    { x: 0, y: 2 }, { x: 1, y: 2 }, { x: 2, y: 2 }, { x: 3, y: 2 },
  ],
  edges: [
    [0, 1], [2, 3], [6, 7], [8, 9],
    [0, 4], [1, 4], [4, 6], [4, 7],
    [4, 5],
    [2, 5], [3, 5], [5, 8], [5, 9],
  ],
  adjacency: {
    0: [1, 4], 1: [0, 4], 2: [3, 5], 3: [2, 5],
    4: [0, 1, 5, 6, 7], 5: [2, 3, 4, 8, 9],
    6: [4, 7], 7: [4, 6], 8: [5, 9], 9: [5, 8],
  },
  hunters: [6, 7, 8, 9],
  prey: [0, 3],
  gridW: 3, gridH: 2,
};

const ALTERNATIVE = {
  label: "Alternative",
  nodes: [
    { x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 },
    { x: 0, y: 1 }, { x: 1, y: 1 }, { x: 2, y: 1 },
    { x: 0, y: 2 }, { x: 1, y: 2 }, { x: 2, y: 2 },
  ],
  edges: [
    [0, 1], [1, 2], [3, 4], [4, 5], [6, 7], [7, 8],
    [0, 3], [3, 6], [1, 4], [4, 7], [2, 5], [5, 8],
    [0, 4], [4, 8], [2, 4], [4, 6], [1, 3], [1, 5], [3, 7], [5, 7],
  ],
  adjacency: {
    0: [1, 3, 4], 1: [0, 2, 3, 4, 5], 2: [1, 4, 5],
    3: [0, 1, 4, 6, 7], 4: [0, 1, 2, 3, 5, 6, 7, 8], 5: [1, 2, 4, 7, 8],
    6: [3, 4, 7], 7: [3, 4, 5, 6, 8], 8: [4, 5, 7],
  },
  hunters: [5, 6, 7, 8],
  prey: [0, 2],
  gridW: 2, gridH: 2,
};

const BOARDS = { classic: CLASSIC, alternative: ALTERNATIVE };

// ─── GAME LOGIC ───
function getValidMoves(pos, allOcc, adj) {
  return adj[pos].filter((n) => !allOcc.includes(n));
}

function getAllMoves(pieces, allOcc, adj) {
  const moves = [];
  for (const from of pieces) {
    for (const to of getValidMoves(from, allOcc, adj)) {
      moves.push([from, to]);
    }
  }
  return moves;
}

function isTrapped(pos, allOcc, adj) {
  return adj[pos].every((n) => allOcc.includes(n));
}

function allPreyTrapped(hunters, prey, adj) {
  const all = [...hunters, ...prey];
  return prey.every((p) => isTrapped(p, all, adj));
}

// ─── MCTS ENGINE ───
const MAX_ROLLOUT = 40;

function rollout(hunters, prey, turn, hMoves, adj) {
  const h = [...hunters];
  const p = [...prey];
  let t = turn;
  let hm = hMoves;

  for (let step = 0; step < MAX_ROLLOUT; step++) {
    const allOcc = [...h, ...p];
    if (p.every((pp) => isTrapped(pp, allOcc, adj))) return { trapped: true, hm };

    const pieces = t === "hunter" ? h : p;
    const moves = getAllMoves(pieces, allOcc, adj);
    if (moves.length === 0) {
      if (t === "prey") return { trapped: true, hm };
      t = "prey";
      continue;
    }

    const [from, to] = moves[Math.floor(Math.random() * moves.length)];
    if (t === "hunter") {
      const idx = h.indexOf(from);
      h[idx] = to;
      hm++;
    } else {
      const idx = p.indexOf(from);
      p[idx] = to;
    }

    // Switch turn, skip if next player stuck
    const nt = t === "hunter" ? "prey" : "hunter";
    const np = nt === "hunter" ? h : p;
    const na = [...h, ...p];
    if (getAllMoves(np, na, adj).length > 0) {
      t = nt;
    }
  }
  return { trapped: false, hm };
}

function mctsSearch(hunters, prey, turn, hMoves, adj, aiRole, simCount) {
  const allOcc = [...hunters, ...prey];
  const pieces = turn === "hunter" ? hunters : prey;
  const rootMoves = getAllMoves(pieces, allOcc, adj);

  if (rootMoves.length === 0) return null;
  if (rootMoves.length === 1) return rootMoves[0];

  // Flat MCTS: track stats per root move directly (faster, less GC)
  const n = rootMoves.length;
  const visits = new Float64Array(n);
  const scores = new Float64Array(n);

  for (let sim = 0; sim < simCount; sim++) {
    // Select: UCB1 over root moves
    let pick = -1;
    let bestUcb = -Infinity;
    const totalVisits = sim + 1;

    for (let i = 0; i < n; i++) {
      if (visits[i] === 0) { pick = i; break; }
      const ucb = scores[i] / visits[i] + 1.41 * Math.sqrt(Math.log(totalVisits) / visits[i]);
      if (ucb > bestUcb) { bestUcb = ucb; pick = i; }
    }

    // Apply the picked move
    const [from, to] = rootMoves[pick];
    const rh = [...hunters];
    const rp = [...prey];
    let rhm = hMoves;

    if (turn === "hunter") {
      rh[rh.indexOf(from)] = to;
      rhm++;
    } else {
      rp[rp.indexOf(from)] = to;
    }

    // Determine next turn
    let nextT = turn === "hunter" ? "prey" : "hunter";
    const nextPieces = nextT === "hunter" ? rh : rp;
    const nextAll = [...rh, ...rp];
    if (getAllMoves(nextPieces, nextAll, adj).length === 0) {
      nextT = turn;
    }

    // Rollout
    const result = rollout(rh, rp, nextT, rhm, adj);

    // Score from AI's perspective
    let score;
    if (aiRole === "hunter") {
      score = result.trapped ? 1.0 - Math.min(result.hm, 30) / 40 : 0;
    } else {
      score = result.trapped ? Math.min(result.hm, 30) / 40 : 1.0;
    }

    visits[pick]++;
    scores[pick] += score;
  }

  // Pick move with most visits
  let bestIdx = 0;
  for (let i = 1; i < n; i++) {
    if (visits[i] > visits[bestIdx]) bestIdx = i;
  }
  return rootMoves[bestIdx];
}

// ─── ADAPTIVE DIFFICULTY ───
function getSimCount(level) {
  return Math.min(6000, 200 + level * 300);
}

function getLevelLabel(level) {
  if (level <= 2) return "Novice";
  if (level <= 5) return "Practiced";
  if (level <= 9) return "Veteran";
  if (level <= 14) return "Master";
  return "Legendary";
}

// ─── COMPONENT ───
function makeInitial(boardKey) {
  const b = BOARDS[boardKey];
  return {
    boardKey,
    hunters: [...b.hunters], prey: [...b.prey],
    turn: "hunter", hunterMoves: 0, selected: null,
    gameOver: false, phase: "playing",
    scores: { round1: null, round2: null },
    round: 1, winner: null, showRules: false,
  };
}

export default function LudusHeerlen() {
  const [state, setState] = useState(makeInitial("classic"));
  const [mode, setMode] = useState("1p");
  const [humanRole, setHumanRole] = useState("hunter");
  const [aiLevel, setAiLevel] = useState(1);
  const [aiThinking, setAiThinking] = useState(false);
  const [wins, setWins] = useState(0);
  const [losses, setLosses] = useState(0);
  const canvasRef = useRef(null);
  const containerRef = useRef(null);
  const [dims, setDims] = useState({ w: 380, h: 280 });

  // Refs to avoid stale closures in AI scheduling
  const thinkingRef = useRef(false);
  const stateRef = useRef(state);
  stateRef.current = state;
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const humanRoleRef = useRef(humanRole);
  humanRoleRef.current = humanRole;
  const aiLevelRef = useRef(aiLevel);
  aiLevelRef.current = aiLevel;

  const board = BOARDS[state.boardKey];
  const aiRole = humanRole === "hunter" ? "prey" : "hunter";

  // Responsive
  useEffect(() => {
    function measure() {
      if (containerRef.current) {
        const cw = containerRef.current.offsetWidth;
        const maxW = Math.min(cw - 32, 460);
        const aspect = board.gridH / board.gridW;
        setDims({ w: maxW, h: Math.round(maxW * aspect) + 40 });
      }
    }
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [board]);

  const padX = dims.w * 0.1;
  const padY = dims.h * 0.12;
  const cellW = (dims.w - padX * 2) / board.gridW;
  const cellH = (dims.h - padY * 2) / board.gridH;

  function nodePixel(idx) {
    const np = board.nodes[idx];
    return { x: padX + np.x * cellW, y: padY + np.y * cellH };
  }

  function findNode(px, py) {
    const threshold = dims.w * 0.08;
    for (let i = 0; i < board.nodes.length; i++) {
      const p = nodePixel(i);
      if (Math.hypot(px - p.x, py - p.y) < threshold) return i;
    }
    return null;
  }

  // ─── AI TRIGGER ───
  function scheduleAi() {
    if (thinkingRef.current) return;
    const s = stateRef.current;
    const m = modeRef.current;
    const hr = humanRoleRef.current;
    const ar = hr === "hunter" ? "prey" : "hunter";
    const brd = BOARDS[s.boardKey];

    if (m !== "1p" || s.gameOver || s.turn !== ar) return;

    thinkingRef.current = true;
    setAiThinking(true);

    // Use requestAnimationFrame + setTimeout to ensure UI paints first
    requestAnimationFrame(() => {
      setTimeout(() => {
        const cs = stateRef.current;
        if (cs.gameOver || cs.turn !== ar) {
          thinkingRef.current = false;
          setAiThinking(false);
          return;
        }

        const sims = getSimCount(aiLevelRef.current);
        const move = mctsSearch(
          cs.hunters, cs.prey, cs.turn, cs.hunterMoves,
          brd.adjacency, ar, sims
        );

        if (!move) {
          thinkingRef.current = false;
          setAiThinking(false);
          return;
        }

        const [from, to] = move;

        setState((prev) => {
          if (prev.gameOver || prev.turn !== ar) return prev;

          const newH = ar === "hunter"
            ? prev.hunters.map((h) => (h === from ? to : h))
            : [...prev.hunters];
          const newP = ar === "prey"
            ? prev.prey.map((p) => (p === from ? to : p))
            : [...prev.prey];
          const newMoves = ar === "hunter" ? prev.hunterMoves + 1 : prev.hunterMoves;

          const adj = brd.adjacency;
          const won = allPreyTrapped(newH, newP, adj);

          if (won) {
            const sc = { ...prev.scores };
            if (prev.round === 1) {
              sc.round1 = newMoves;
              return { ...prev, hunters: newH, prey: newP, hunterMoves: newMoves, selected: null, gameOver: true, scores: sc, phase: "swapped" };
            }
            sc.round2 = newMoves;
            const w = sc.round1 < sc.round2 ? "Player 1" : sc.round2 < sc.round1 ? "Player 2" : "Tie";
            return { ...prev, hunters: newH, prey: newP, hunterMoves: newMoves, selected: null, gameOver: true, scores: sc, phase: "done", winner: w };
          }

          const nextTurn = ar === "hunter" ? "prey" : "hunter";
          const nextPieces = nextTurn === "hunter" ? newH : newP;
          const nextAll = [...newH, ...newP];
          const canMove = getAllMoves(nextPieces, nextAll, adj).length > 0;

          if (!canMove && nextTurn === "prey") {
            const sc = { ...prev.scores };
            if (prev.round === 1) {
              sc.round1 = newMoves;
              return { ...prev, hunters: newH, prey: newP, hunterMoves: newMoves, selected: null, gameOver: true, scores: sc, phase: "swapped" };
            }
            sc.round2 = newMoves;
            const w = sc.round1 < sc.round2 ? "Player 1" : sc.round2 < sc.round1 ? "Player 2" : "Tie";
            return { ...prev, hunters: newH, prey: newP, hunterMoves: newMoves, selected: null, gameOver: true, scores: sc, phase: "done", winner: w };
          }

          return {
            ...prev, hunters: newH, prey: newP,
            turn: canMove ? nextTurn : ar,
            hunterMoves: newMoves, selected: null,
          };
        });

        thinkingRef.current = false;
        setAiThinking(false);
      }, 250);
    });
  }

  // Trigger AI after state changes
  useEffect(() => {
    const ar = humanRole === "hunter" ? "prey" : "hunter";
    if (mode === "1p" && !state.gameOver && state.turn === ar) {
      scheduleAi();
    }
  }, [state.turn, state.gameOver, state.hunters, state.prey, mode, humanRole]);

  // Adaptive scoring on game end
  const scoredRef = useRef(false);
  useEffect(() => {
    if (state.gameOver && mode === "1p" && !scoredRef.current) {
      scoredRef.current = true;
      if (humanRole === "hunter") {
        setWins((w) => w + 1);
        setAiLevel((l) => Math.min(20, l + 1));
      } else {
        setLosses((l) => l + 1);
        setAiLevel((l) => Math.max(1, l - 1));
      }
    }
    if (!state.gameOver) scoredRef.current = false;
  }, [state.gameOver, mode, humanRole]);

  // ─── DRAW ───
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const dpr = window.devicePixelRatio || 1;
    canvas.width = dims.w * dpr;
    canvas.height = dims.h * dpr;
    canvas.style.width = dims.w + "px";
    canvas.style.height = dims.h + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = "#2a1f14";
    ctx.fillRect(0, 0, dims.w, dims.h);
    for (let i = 0; i < 600; i++) {
      ctx.fillStyle = `rgba(${180 + Math.random() * 40}, ${155 + Math.random() * 40}, ${120 + Math.random() * 40}, ${0.02 + Math.random() * 0.02})`;
      ctx.fillRect(Math.random() * dims.w, Math.random() * dims.h, Math.random() * 7 + 1, Math.random() * 2 + 1);
    }

    const lineW = Math.max(1.8, dims.w * 0.005);
    ctx.lineCap = "round";

    // Wear on hub lines
    for (const [a, b] of board.edges) {
      if (board.adjacency[a].length > 2 || board.adjacency[b].length > 2) {
        const pa = nodePixel(a); const pb = nodePixel(b);
        ctx.beginPath(); ctx.moveTo(pa.x, pa.y); ctx.lineTo(pb.x, pb.y);
        ctx.strokeStyle = "rgba(170,150,120,0.12)"; ctx.lineWidth = lineW + 3; ctx.stroke();
      }
    }

    // Lines
    ctx.strokeStyle = "#9a8567"; ctx.lineWidth = lineW;
    for (const [a, b] of board.edges) {
      const pa = nodePixel(a); const pb = nodePixel(b);
      ctx.beginPath(); ctx.moveTo(pa.x, pa.y); ctx.lineTo(pb.x, pb.y); ctx.stroke();
    }

    // Valid move highlights
    const { selected, hunters, prey } = state;
    const allOcc = [...hunters, ...prey];
    if (selected !== null) {
      for (const v of getValidMoves(selected, allOcc, board.adjacency)) {
        const pv = nodePixel(v);
        ctx.beginPath(); ctx.arc(pv.x, pv.y, dims.w * 0.035, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(218,165,32,0.5)"; ctx.fill();
        ctx.strokeStyle = "rgba(218,165,32,0.8)"; ctx.lineWidth = 2; ctx.stroke();
      }
    }

    const r = Math.min(dims.w, dims.h) * 0.058;
    for (let i = 0; i < board.nodes.length; i++) {
      const p = nodePixel(i);
      const ih = hunters.includes(i);
      const ip = prey.includes(i);

      if (!ih && !ip) {
        ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(3, dims.w * 0.012), 0, Math.PI * 2);
        ctx.fillStyle = "#6b5d4d"; ctx.fill(); continue;
      }

      // Shadow
      ctx.beginPath(); ctx.arc(p.x + 2, p.y + 3, r, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(0,0,0,0.4)"; ctx.fill();

      // Body
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      const g = ctx.createRadialGradient(p.x - r * 0.3, p.y - r * 0.3, r * 0.1, p.x, p.y, r);
      if (ih) { g.addColorStop(0, "#5a4a3a"); g.addColorStop(1, "#1c1410"); }
      else { g.addColorStop(0, "#6dbf6d"); g.addColorStop(1, "#1a6b2a"); }
      ctx.fillStyle = g; ctx.fill();

      // Trapped ring
      if (ip && isTrapped(i, allOcc, board.adjacency)) {
        ctx.beginPath(); ctx.arc(p.x, p.y, r + 5, 0, Math.PI * 2);
        ctx.strokeStyle = "rgba(200,50,50,0.7)"; ctx.lineWidth = 2.5;
        ctx.setLineDash([4, 3]); ctx.stroke(); ctx.setLineDash([]);
      }

      // Selection
      if (selected === i) {
        ctx.beginPath(); ctx.arc(p.x, p.y, r + 5, 0, Math.PI * 2);
        ctx.strokeStyle = "#daa520"; ctx.lineWidth = 3; ctx.stroke();
        ctx.beginPath(); ctx.arc(p.x, p.y, r + 9, 0, Math.PI * 2);
        ctx.strokeStyle = "rgba(218,165,32,0.25)"; ctx.lineWidth = 5; ctx.stroke();
      }

      // Label
      ctx.fillStyle = ih ? "#c4a87a" : "#c8e8c8";
      ctx.font = `bold ${Math.round(r * 0.8)}px serif`;
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(ih ? "H" : "P", p.x, p.y + 1);
    }
  }, [state, dims, board]);

  // ─── HUMAN CLICK ───
  const handleClick = useCallback((e) => {
    if (state.gameOver || aiThinking) return;
    if (mode === "1p" && state.turn === aiRole) return;

    const rect = canvasRef.current.getBoundingClientRect();
    const node = findNode(e.clientX - rect.left, e.clientY - rect.top);
    if (node === null) return;

    const { hunters, prey, turn, selected, hunterMoves } = state;
    const allOcc = [...hunters, ...prey];
    const myPieces = turn === "hunter" ? hunters : prey;
    const adj = board.adjacency;

    if (selected === null) {
      if (myPieces.includes(node) && getValidMoves(node, allOcc, adj).length > 0)
        setState((s) => ({ ...s, selected: node }));
      return;
    }
    if (node === selected) { setState((s) => ({ ...s, selected: null })); return; }
    if (myPieces.includes(node)) {
      if (getValidMoves(node, allOcc, adj).length > 0)
        setState((s) => ({ ...s, selected: node }));
      return;
    }

    if (!getValidMoves(selected, allOcc, adj).includes(node)) return;

    const newH = turn === "hunter" ? hunters.map((h) => (h === selected ? node : h)) : [...hunters];
    const newP = turn === "prey" ? prey.map((p) => (p === selected ? node : p)) : [...prey];
    const newMoves = turn === "hunter" ? hunterMoves + 1 : hunterMoves;
    const won = allPreyTrapped(newH, newP, adj);

    function finish(s, moves) {
      const sc = { ...s.scores };
      if (s.round === 1) {
        sc.round1 = moves;
        return { ...s, hunters: newH, prey: newP, hunterMoves: moves, selected: null, gameOver: true, scores: sc, phase: "swapped" };
      }
      sc.round2 = moves;
      const w = sc.round1 < sc.round2 ? "Player 1" : sc.round2 < sc.round1 ? "Player 2" : "Tie";
      return { ...s, hunters: newH, prey: newP, hunterMoves: moves, selected: null, gameOver: true, scores: sc, phase: "done", winner: w };
    }

    if (won) { setState((s) => finish(s, newMoves)); return; }

    const nextTurn = turn === "hunter" ? "prey" : "hunter";
    const nextPieces = nextTurn === "hunter" ? newH : newP;
    const nextAll = [...newH, ...newP];
    const canMove = getAllMoves(nextPieces, nextAll, adj).length > 0;

    if (!canMove && nextTurn === "prey") { setState((s) => finish(s, newMoves)); return; }

    setState((s) => ({
      ...s, hunters: newH, prey: newP,
      turn: canMove ? nextTurn : turn,
      hunterMoves: newMoves, selected: null,
    }));
  }, [state, dims, board, mode, aiRole, aiThinking]);

  // ─── CONTROLS ───
  function startGame(bk) {
    thinkingRef.current = false;
    setAiThinking(false);
    scoredRef.current = false;
    setState(makeInitial(bk || state.boardKey));
  }

  const turnLabel = state.turn === "hunter" ? "Hunter's Turn" : "Prey's Turn";
  const turnColor = state.turn === "hunter" ? "#c4a87a" : "#6dbf6d";
  const isHumanTurn = mode === "2p" || state.turn === humanRole;
  const maxLvl = 15;

  const btn = {
    background: "none", border: "1px solid #3a3020", color: "#8a7a66",
    padding: "6px 14px", fontSize: "clamp(11px, 2.5vw, 13px)",
    fontFamily: "inherit", cursor: "pointer", letterSpacing: "0.04em", borderRadius: 4,
  };
  const btnOn = (on) => ({
    ...btn,
    background: on ? "rgba(218,165,32,0.15)" : "none",
    borderColor: on ? "#daa520" : "#3a3020",
    color: on ? "#daa520" : "#8a7a66",
  });
  const goldBtn = {
    background: "linear-gradient(135deg, #daa520, #b8860b)", color: "#1a140d",
    border: "none", padding: "10px 28px", fontSize: "clamp(13px, 3vw, 16px)",
    fontWeight: 700, fontFamily: "inherit", cursor: "pointer",
    letterSpacing: "0.06em", borderRadius: 4,
  };

  return (
    <div ref={containerRef} style={{
      minHeight: "100vh",
      background: "linear-gradient(170deg, #0d0a07 0%, #1a140d 40%, #12100c 100%)",
      display: "flex", flexDirection: "column", alignItems: "center",
      fontFamily: "'Palatino Linotype', 'Book Antiqua', Palatino, Georgia, serif",
      color: "#c4a87a", padding: "16px 0 32px", boxSizing: "border-box", overflow: "auto",
    }}>
      <div style={{ textAlign: "center", marginBottom: 4 }}>
        <h1 style={{
          fontSize: "clamp(22px, 5vw, 32px)", fontWeight: 700,
          letterSpacing: "0.12em", textTransform: "uppercase", margin: 0,
          color: "#daa520", textShadow: "0 2px 12px rgba(218,165,32,0.3)",
        }}>Ludus Heerlen</h1>
        <p style={{
          fontSize: "clamp(10px, 2.3vw, 12px)", color: "#8a7a66",
          margin: "2px 0 0", letterSpacing: "0.08em", fontStyle: "italic",
        }}>A Roman Strategy Game · c. 100 AD</p>
      </div>

      {/* Selectors */}
      <div style={{ display: "flex", gap: 6, marginBottom: 6, flexWrap: "wrap", justifyContent: "center", padding: "0 12px" }}>
        <button onClick={() => { setMode("1p"); startGame(); }} style={btnOn(mode === "1p")}>1 Player</button>
        <button onClick={() => { setMode("2p"); startGame(); }} style={btnOn(mode === "2p")}>2 Players</button>
        <span style={{ color: "#3a3020", alignSelf: "center" }}>|</span>
        {Object.entries(BOARDS).map(([k, b]) => (
          <button key={k} onClick={() => startGame(k)} style={btnOn(state.boardKey === k)}>{b.label}</button>
        ))}
      </div>

      {mode === "1p" && (
        <div style={{ display: "flex", gap: 6, marginBottom: 6, alignItems: "center", fontSize: "clamp(11px, 2.5vw, 13px)" }}>
          <span style={{ color: "#665a4a" }}>Play as:</span>
          <button onClick={() => { setHumanRole("hunter"); startGame(); }} style={btnOn(humanRole === "hunter")}>Hunter</button>
          <button onClick={() => { setHumanRole("prey"); startGame(); }} style={btnOn(humanRole === "prey")}>Prey</button>
        </div>
      )}

      {mode === "1p" && (
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6, fontSize: "clamp(10px, 2.3vw, 12px)" }}>
          <span style={{ color: "#665a4a" }}>AI:</span>
          <div style={{ display: "flex", gap: 2 }}>
            {Array.from({ length: maxLvl }).map((_, i) => (
              <div key={i} style={{
                width: 6, height: 12, borderRadius: 1,
                background: i < Math.min(aiLevel, maxLvl)
                  ? `hsl(${35 - i * 1.5}, ${70 + i * 2}%, ${55 - i * 1.5}%)`
                  : "rgba(60,50,35,0.4)",
                transition: "background 0.3s",
              }} />
            ))}
          </div>
          <span style={{ color: "#8a7a66", fontStyle: "italic" }}>{getLevelLabel(aiLevel)}</span>
          <span style={{ color: "#4a3f30" }}>{wins}W / {losses}L</span>
        </div>
      )}

      {/* Status */}
      <div style={{
        display: "flex", justifyContent: "center", alignItems: "center",
        gap: 16, marginBottom: 6, fontSize: "clamp(12px, 2.8vw, 14px)",
        flexWrap: "wrap", padding: "0 16px",
      }}>
        {mode === "2p" && <span>Round <strong>{state.round}</strong>/2</span>}
        <span>Moves: <strong style={{ color: "#daa520" }}>{state.hunterMoves}</strong></span>
        {state.scores.round1 !== null && mode === "2p" && (
          <><span style={{ color: "#665a4a" }}>|</span><span>R1: <strong>{state.scores.round1}</strong></span></>
        )}
      </div>

      {/* Turn */}
      {!state.gameOver && (
        <div style={{
          fontSize: "clamp(14px, 3.2vw, 18px)", fontWeight: 600,
          color: turnColor, marginBottom: 6,
          textShadow: `0 0 16px ${turnColor}44`,
          display: "flex", alignItems: "center", gap: 8,
        }}>
          {aiThinking ? (
            <>
              <span style={{
                display: "inline-block", width: 10, height: 10,
                borderRadius: "50%", border: "2px solid #daa520",
                borderTopColor: "transparent",
                animation: "aispin 0.7s linear infinite",
              }} />
              <style>{`@keyframes aispin{to{transform:rotate(360deg)}}`}</style>
              <span>AI thinking...</span>
            </>
          ) : (
            <>
              {turnLabel}
              {isHumanTurn && (
                <span style={{ fontSize: "clamp(10px, 2.2vw, 12px)", color: "#8a7a66", fontWeight: 400 }}>
                  {state.selected !== null ? "tap destination" : "tap a piece"}
                </span>
              )}
            </>
          )}
        </div>
      )}

      {/* Game over — 1P */}
      {state.gameOver && mode === "1p" && (
        <div style={{ textAlign: "center", marginBottom: 8 }}>
          <div style={{ fontSize: "clamp(16px, 4vw, 22px)", fontWeight: 700, color: "#daa520", marginBottom: 4 }}>
            {humanRole === "hunter"
              ? `Prey Trapped in ${state.hunterMoves} moves!`
              : `Trapped after ${state.hunterMoves} hunter moves`}
          </div>
          <p style={{ color: "#8a7a66", fontSize: "clamp(11px, 2.5vw, 13px)", margin: "2px 0 8px" }}>
            {humanRole === "hunter" ? "You win! Can you do it in fewer?" : "The AI caught you. Survive longer!"}
          </p>
          <button onClick={() => startGame()} style={goldBtn}>Play Again</button>
        </div>
      )}

      {/* Game over — 2P */}
      {state.gameOver && mode === "2p" && state.phase === "swapped" && (
        <div style={{ textAlign: "center", marginBottom: 8 }}>
          <div style={{ fontSize: "clamp(15px, 3.5vw, 20px)", fontWeight: 700, color: "#daa520" }}>
            Prey Trapped in {state.scores.round1} moves!
          </div>
          <p style={{ color: "#8a7a66", fontSize: "clamp(11px, 2.5vw, 13px)", margin: "4px 0 8px" }}>
            Swap roles for Round 2. Beat {state.scores.round1} moves?
          </p>
          <button onClick={() => setState((s) => ({ ...makeInitial(s.boardKey), scores: s.scores, round: 2 }))} style={goldBtn}>Start Round 2</button>
        </div>
      )}
      {state.gameOver && mode === "2p" && state.phase === "done" && (
        <div style={{ textAlign: "center", marginBottom: 8 }}>
          <div style={{ fontSize: "clamp(16px, 4vw, 22px)", fontWeight: 700, color: "#daa520", marginBottom: 4 }}>
            {state.winner === "Tie" ? "It's a Draw!" : `${state.winner} Wins!`}
          </div>
          <p style={{ color: "#8a7a66", fontSize: "clamp(12px, 2.8vw, 14px)", margin: "2px 0 8px" }}>
            R1: {state.scores.round1} | R2: {state.scores.round2}
          </p>
          <button onClick={() => startGame()} style={goldBtn}>Play Again</button>
        </div>
      )}

      {/* Board */}
      <canvas ref={canvasRef} onClick={handleClick} style={{
        cursor: aiThinking ? "wait" : "pointer",
        borderRadius: 8,
        boxShadow: "0 4px 24px rgba(0,0,0,0.6), inset 0 0 60px rgba(0,0,0,0.2)",
        border: "2px solid #3a3020",
        marginBottom: 12, touchAction: "manipulation",
        opacity: aiThinking ? 0.85 : 1, transition: "opacity 0.15s",
      }} />

      {/* Legend */}
      <div style={{ display: "flex", justifyContent: "center", gap: 14, fontSize: "clamp(11px, 2.5vw, 13px)", marginBottom: 10, flexWrap: "wrap" }}>
        <span style={{ display: "flex", alignItems: "center", gap: 5 }}>
          <span style={{ width: 12, height: 12, borderRadius: "50%", background: "linear-gradient(135deg, #5a4a3a, #1c1410)", display: "inline-block", border: "1px solid #6b5d4d" }} />
          Hunter{mode === "1p" ? (humanRole === "hunter" ? " (You)" : " (AI)") : ""}
        </span>
        <span style={{ display: "flex", alignItems: "center", gap: 5 }}>
          <span style={{ width: 12, height: 12, borderRadius: "50%", background: "linear-gradient(135deg, #6dbf6d, #1a6b2a)", display: "inline-block", border: "1px solid #4a8a4a" }} />
          Prey{mode === "1p" ? (humanRole === "prey" ? " (You)" : " (AI)") : ""}
        </span>
        <span style={{ display: "flex", alignItems: "center", gap: 5 }}>
          <span style={{ width: 12, height: 12, borderRadius: "50%", background: "#daa520", opacity: 0.6, display: "inline-block" }} />
          Valid
        </span>
        <span style={{ display: "flex", alignItems: "center", gap: 5 }}>
          <span style={{ width: 12, height: 12, borderRadius: "50%", border: "2px dashed rgba(200,50,50,0.7)", display: "inline-block", boxSizing: "border-box" }} />
          Trapped
        </span>
      </div>

      {/* Controls */}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "center" }}>
        <button onClick={() => setState((s) => ({ ...s, showRules: !s.showRules }))} style={btn}>
          {state.showRules ? "Hide Rules" : "How to Play"}
        </button>
        {!state.gameOver && <button onClick={() => startGame()} style={{ ...btn, borderColor: "#2a2018" }}>Reset</button>}
      </div>

      {state.showRules && (
        <div style={{
          maxWidth: 420, padding: "14px 20px",
          background: "rgba(42,31,20,0.85)", border: "1px solid #3a3020",
          borderRadius: 6, fontSize: "clamp(11px, 2.6vw, 13px)",
          lineHeight: 1.65, color: "#a89878", margin: "10px 16px 0",
        }}>
          <p style={{ margin: "0 0 8px" }}>
            <strong style={{ color: "#daa520" }}>Goal:</strong> The Hunter (4 dark pieces) traps both Prey (2 green) so they cannot move, in as few moves as possible.
          </p>
          <p style={{ margin: "0 0 8px" }}>
            <strong style={{ color: "#daa520" }}>Turns:</strong> Hunter first, then alternate. Tap to select, tap adjacent empty spot to move.
          </p>
          <p style={{ margin: "0 0 8px" }}>
            <strong style={{ color: "#daa520" }}>Movement:</strong> Slide along lines to one adjacent intersection. No jumping, no stacking.
          </p>
          {mode === "2p" && <p style={{ margin: "0 0 8px" }}>
            <strong style={{ color: "#daa520" }}>2P:</strong> After trapping, swap roles for Round 2. Fewer moves wins.
          </p>}
          {mode === "1p" && <p style={{ margin: "0 0 8px" }}>
            <strong style={{ color: "#daa520" }}>AI:</strong> Adapts to your skill via Monte Carlo Tree Search. Win to increase difficulty, lose to decrease.
          </p>}
          <p style={{ margin: 0, fontStyle: "italic", color: "#7a6a56", fontSize: "clamp(10px, 2.3vw, 12px)" }}>
            Based on a ~2,000 year old game stone from Heerlen, Netherlands. Rules by Maastricht University (2026).
          </p>
        </div>
      )}
    </div>
  );
}
