import { useState } from 'react';
import {
  Brain,
  Gamepad2,
  Loader2,
  RotateCcw,
  Send,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react';
import type { StudioGlobalConfig, StudioSessionState } from '../types/studio';

interface VipGamesModalProps {
  isOpen: boolean;
  config: StudioGlobalConfig;
  onSessionUpdated: (session: StudioSessionState) => void;
  onClose: () => void;
}

type GameTab = 'tictactoe' | 'trivia' | 'riddle' | 'rps';

function checkTttWinner(board: Array<'X' | 'O' | null>): 'X' | 'O' | 'draw' | null {
  const lines = [
    [0, 1, 2],
    [3, 4, 5],
    [6, 7, 8],
    [0, 3, 6],
    [1, 4, 7],
    [2, 5, 8],
    [0, 4, 8],
    [2, 4, 6],
  ];
  for (const [a, b, c] of lines) {
    if (board[a] && board[a] === board[b] && board[a] === board[c]) {
      return board[a];
    }
  }
  if (board.every((cell) => cell !== null)) return 'draw';
  return null;
}

function pickBestAiMove(board: Array<'X' | 'O' | null>): number {
  const empty = board
    .map((v, idx) => (v === null ? idx : -1))
    .filter((i) => i !== -1);
  if (empty.length === 0) return -1;

  // Win if possible
  for (const idx of empty) {
    const copy = [...board];
    copy[idx] = 'O';
    if (checkTttWinner(copy) === 'O') return idx;
  }
  // Block player X
  for (const idx of empty) {
    const copy = [...board];
    copy[idx] = 'X';
    if (checkTttWinner(copy) === 'X') return idx;
  }
  if (board[4] === null) return 4;
  return empty[Math.floor(Math.random() * empty.length)];
}

export function VipGamesModal({
  isOpen,
  config,
  onSessionUpdated,
  onClose,
}: VipGamesModalProps) {
  const [tab, setTab] = useState<GameTab>('tictactoe');

  // Tic-Tac-Toe State
  const [board, setBoard] = useState<Array<'X' | 'O' | null>>(Array(9).fill(null));
  const [tttScore, setTttScore] = useState({ player: 0, ai: 0 });
  const [tttStatus, setTttStatus] = useState('Your move (X) against SAIFUL 69X!');

  // Trivia State
  const [triviaTopic, setTriviaTopic] = useState('Coding & Tech');
  const [triviaLoading, setTriviaLoading] = useState(false);
  const [triviaQ, setTriviaQ] = useState<{
    question: string;
    options: string[];
    correctIndex: number;
    explanation: string;
  } | null>(null);
  const [selectedOpt, setSelectedOpt] = useState<number | null>(null);
  const [triviaScore, setTriviaScore] = useState(0);

  // Riddle Duel State
  const [riddleLog, setRiddleLog] = useState<Array<{ role: 'user' | 'model'; text: string }>>([]);
  const [riddleInput, setRiddleInput] = useState('');
  const [riddleLoading, setRiddleLoading] = useState(false);

  // Rock-Paper-Scissors State
  const [rpsScore, setRpsScore] = useState({ player: 0, ai: 0 });
  const [rpsResult, setRpsResult] = useState('Pick Rock, Paper, or Scissors to duel the AI!');
  const [rpsLoading, setRpsLoading] = useState(false);

  if (!isOpen) return null;

  const tttWinner = checkTttWinner(board);

  const callGameApi = async (gameType: 'trivia' | 'riddle' | 'commentary', payload: Record<string, unknown>) => {
    const resp = await fetch('/api/ai/game-move', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({ gameType, payload }),
    });
    const data = await resp.json();
    if (data.session) onSessionUpdated(data.session);
    return data;
  };

  const handleTttClick = async (idx: number) => {
    if (board[idx] || tttWinner) return;
    const next = [...board];
    next[idx] = 'X';

    const afterPlayer = checkTttWinner(next);
    if (afterPlayer === 'X') {
      setBoard(next);
      setTttScore((s) => ({ ...s, player: s.player + 1 }));
      setTttStatus('You won this round! Asking AI for reaction...');
      const res = await callGameApi('commentary', { situation: 'VIP player beat you in Tic-Tac-Toe!' }).catch(() => null);
      if (res?.reply) setTttStatus(res.reply);
      return;
    }
    if (afterPlayer === 'draw') {
      setBoard(next);
      setTttStatus("It's a draw! Rematch?");
      return;
    }

    const aiIdx = pickBestAiMove(next);
    if (aiIdx >= 0) next[aiIdx] = 'O';
    setBoard(next);

    const afterAi = checkTttWinner(next);
    if (afterAi === 'O') {
      setTttScore((s) => ({ ...s, ai: s.ai + 1 }));
      setTttStatus(`${config.aiName} won this round!`);
      const res = await callGameApi('commentary', { situation: 'You beat the VIP player in Tic-Tac-Toe!' }).catch(() => null);
      if (res?.reply) setTttStatus(res.reply);
    } else if (afterAi === 'draw') {
      setTttStatus("Draw game! Solid defense.");
    } else {
      setTttStatus('Your turn (X)!');
    }
  };

  const loadNewTrivia = async () => {
    setTriviaLoading(true);
    setSelectedOpt(null);
    try {
      const res = await callGameApi('trivia', { topic: triviaTopic });
      if (res?.data?.question) {
        setTriviaQ(res.data);
      }
    } finally {
      setTriviaLoading(false);
    }
  };

  const handleTriviaAnswer = (idx: number) => {
    if (selectedOpt !== null || !triviaQ) return;
    setSelectedOpt(idx);
    if (idx === triviaQ.correctIndex) {
      setTriviaScore((s) => s + 10);
    }
  };

  const sendRiddleTurn = async (textOverride?: string) => {
    const text = (textOverride ?? riddleInput).trim();
    if (!text || riddleLoading) return;
    if (!textOverride) setRiddleInput('');
    setRiddleLoading(true);
    const nextHistory: Array<{ role: 'user' | 'model'; text: string }> = [
      ...riddleLog,
      { role: 'user', text },
    ];
    setRiddleLog(nextHistory);
    try {
      const res = await callGameApi('riddle', { history: riddleLog, guess: text });
      if (res?.reply) {
        setRiddleLog([...nextHistory, { role: 'model', text: res.reply }]);
      }
    } finally {
      setRiddleLoading(false);
    }
  };

  const handleRpsPlay = async (choice: 'Rock' | 'Paper' | 'Scissors') => {
    if (rpsLoading) return;
    const choices: Array<'Rock' | 'Paper' | 'Scissors'> = ['Rock', 'Paper', 'Scissors'];
    const aiChoice = choices[Math.floor(Math.random() * 3)];

    let outcome = 'Draw';
    if (
      (choice === 'Rock' && aiChoice === 'Scissors') ||
      (choice === 'Paper' && aiChoice === 'Rock') ||
      (choice === 'Scissors' && aiChoice === 'Paper')
    ) {
      outcome = 'You Win';
      setRpsScore((s) => ({ ...s, player: s.player + 1 }));
    } else if (choice !== aiChoice) {
      outcome = `${config.aiName} Wins`;
      setRpsScore((s) => ({ ...s, ai: s.ai + 1 }));
    }

    setRpsResult(`You chose ${choice} · AI chose ${aiChoice} → ${outcome}!`);
    setRpsLoading(true);
    try {
      const res = await callGameApi('commentary', {
        situation: `Rock-Paper-Scissors: Player picked ${choice}, you picked ${aiChoice}, result: ${outcome}.`,
      });
      if (res?.reply) {
        setRpsResult(`${choice} vs ${aiChoice} (${outcome}) — ${res.reply}`);
      }
    } finally {
      setRpsLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="max-w-2xl w-full max-h-[90vh] overflow-y-auto term-scroll rounded-2xl border border-amber-400/35 bg-[#0D101A] p-5 sm:p-6 space-y-5 shadow-2xl">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Gamepad2 className="w-5 h-5 text-amber-300" />
            <div>
              <h2 className="text-sm sm:text-base font-bold text-amber-50">
                VIP AI Games Arena
              </h2>
              <p className="text-[11px] text-slate-400">
                Play live interactive games directly against {config.aiName}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close games arena"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Game Selector */}
        <div className="flex flex-wrap gap-1.5 p-1 rounded-xl bg-[#090B12] border border-slate-800">
          {(
            [
              { id: 'tictactoe', label: 'Tic-Tac-Toe AI' },
              { id: 'trivia', label: 'AI Trivia Duel' },
              { id: 'riddle', label: 'Mystery Riddle' },
              { id: 'rps', label: 'Rock Paper Scissors' },
            ] as const
          ).map((g) => (
            <button
              key={g.id}
              type="button"
              onClick={() => setTab(g.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                tab === g.id
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              {g.label}
            </button>
          ))}
        </div>

        {/* Game 1: Tic-Tac-Toe */}
        {tab === 'tictactoe' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between text-xs bg-[#121624] border border-slate-800 rounded-xl px-4 py-2.5">
              <span className="font-mono text-emerald-300 tabular-nums">
                You (X): {tttScore.player}
              </span>
              <span className="font-mono text-amber-300 tabular-nums">
                {config.aiName} (O): {tttScore.ai}
              </span>
              <button
                type="button"
                onClick={() => {
                  setBoard(Array(9).fill(null));
                  setTttStatus('New board ready! Your move (X).');
                }}
                className="inline-flex items-center gap-1 text-slate-300 hover:text-white cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2.5 max-w-[260px] mx-auto">
              {board.map((cell, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => handleTttClick(i)}
                  className={`h-20 rounded-xl border text-2xl font-mono font-bold transition-all cursor-pointer ${
                    cell === 'X'
                      ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                      : cell === 'O'
                      ? 'border-amber-500/50 bg-amber-500/15 text-amber-300'
                      : 'border-slate-800 bg-[#121622] hover:border-amber-400/40'
                  }`}
                >
                  {cell}
                </button>
              ))}
            </div>

            <p className="text-center text-xs text-amber-200 bg-[#111420] border border-amber-500/25 rounded-xl px-4 py-2.5">
              {tttStatus}
            </p>
          </div>
        )}

        {/* Game 2: Live AI Trivia Duel */}
        {tab === 'trivia' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Trophy className="w-4 h-4 text-amber-300" />
                <span className="text-xs font-mono font-bold text-amber-300 tabular-nums">
                  Score: {triviaScore}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={triviaTopic}
                  onChange={(e) => setTriviaTopic(e.target.value)}
                  className="bg-[#121622] border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-200"
                >
                  <option>Coding & Tech</option>
                  <option>Bangla General Knowledge</option>
                  <option>Science & Space</option>
                  <option>Cybersecurity & AI</option>
                </select>
                <button
                  type="button"
                  onClick={loadNewTrivia}
                  disabled={triviaLoading}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-xs font-bold text-slate-950 cursor-pointer disabled:opacity-50"
                >
                  {triviaLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                  {triviaQ ? 'Next Question' : 'Start Quiz'}
                </button>
              </div>
            </div>

            {triviaQ ? (
              <div className="rounded-xl border border-slate-800 bg-[#111522] p-4 space-y-3">
                <p className="text-sm font-semibold text-slate-100 leading-relaxed">
                  {triviaQ.question}
                </p>
                <div className="grid grid-cols-1 gap-2">
                  {triviaQ.options.map((opt, idx) => {
                    const isPicked = selectedOpt === idx;
                    const isCorrect = idx === triviaQ.correctIndex;
                    let cls = 'border-slate-800 bg-[#0B0E17] text-slate-200 hover:border-amber-400/50';
                    if (selectedOpt !== null) {
                      if (isCorrect) cls = 'border-emerald-500 bg-emerald-500/20 text-emerald-200';
                      else if (isPicked) cls = 'border-rose-500 bg-rose-500/20 text-rose-200';
                    }
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => handleTriviaAnswer(idx)}
                        className={`p-3 rounded-xl border text-left text-xs transition-colors cursor-pointer ${cls}`}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
                {selectedOpt !== null && (
                  <p className="text-xs text-amber-200 bg-amber-500/10 border border-amber-500/25 rounded-lg p-3">
                    {triviaQ.explanation}
                  </p>
                )}
              </div>
            ) : (
              <p className="text-xs text-slate-400 text-center py-8">
                Click Start Quiz to challenge {config.aiName} with live AI questions!
              </p>
            )}
          </div>
        )}

        {/* Game 3: Mystery Word / Riddle Duel */}
        {tab === 'riddle' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs text-slate-300 inline-flex items-center gap-1.5">
                <Brain className="w-4 h-4 text-amber-300" />
                Live Riddle & 20-Questions Duel
              </span>
              <button
                type="button"
                onClick={() => {
                  setRiddleLog([]);
                  sendRiddleTurn('Start a new fun riddle or 20-questions mystery in Banglish or English!');
                }}
                className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-xs font-bold text-slate-950 cursor-pointer"
              >
                New Riddle Round
              </button>
            </div>

            <div className="h-56 overflow-y-auto term-scroll rounded-xl border border-slate-800 bg-[#090B12] p-3 space-y-2.5">
              {riddleLog.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-12">
                  Click New Riddle Round to play a guessing duel with {config.aiName}!
                </p>
              ) : (
                riddleLog.map((item, i) => (
                  <div
                    key={i}
                    className={`rounded-xl px-3 py-2 text-xs max-w-[85%] ${
                      item.role === 'user'
                        ? 'ml-auto bg-amber-500/20 border border-amber-500/40 text-amber-50'
                        : 'bg-[#121624] border border-slate-800 text-slate-200'
                    }`}
                  >
                    {item.text}
                  </div>
                ))
              )}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendRiddleTurn();
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={riddleInput}
                onChange={(e) => setRiddleInput(e.target.value)}
                placeholder="Type your guess or ask a yes/no hint..."
                className="flex-1 bg-[#090B12] border border-slate-700 focus:border-amber-400 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none"
              />
              <button
                type="submit"
                disabled={riddleLoading || !riddleInput.trim()}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-xs font-bold text-slate-950 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                Guess
              </button>
            </form>
          </div>
        )}

        {/* Game 4: Rock Paper Scissors */}
        {tab === 'rps' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between text-xs bg-[#121624] border border-slate-800 rounded-xl px-4 py-2.5">
              <span className="font-mono text-emerald-300 tabular-nums">
                You: {rpsScore.player}
              </span>
              <span className="font-mono text-amber-300 tabular-nums">
                {config.aiName}: {rpsScore.ai}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-3">
              {(['Rock', 'Paper', 'Scissors'] as const).map((move) => (
                <button
                  key={move}
                  type="button"
                  disabled={rpsLoading}
                  onClick={() => handleRpsPlay(move)}
                  className="py-4 rounded-2xl border border-amber-500/30 bg-[#121521] hover:bg-amber-500/15 hover:border-amber-400 text-xs sm:text-sm font-bold text-amber-100 transition-all cursor-pointer disabled:opacity-50"
                >
                  {move}
                </button>
              ))}
            </div>

            <p className="text-center text-xs text-amber-200 bg-[#111420] border border-amber-500/25 rounded-xl px-4 py-3">
              {rpsResult}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
