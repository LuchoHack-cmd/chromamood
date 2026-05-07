import { useState, useEffect, useRef, useCallback } from "react";

// ─────────────────────────────────────────────
// MUSIC ENGINE — Web Audio API procedural composer
// ─────────────────────────────────────────────

// Musical scales mapped to emotional valence
const SCALES = {
  joyful:    [0,2,4,7,9],          // pentatonic major
  melancholy:[0,2,3,5,7,8,10],     // natural minor
  anxious:   [0,1,3,6,7,8,10],     // phrygian dominant
  peaceful:  [0,2,4,5,7,9,11],     // major
  angry:     [0,2,3,5,6,8,9,11],   // diminished
  wonder:    [0,2,4,6,7,9,11],     // lydian
  nostalgic: [0,2,3,5,7,9,10],     // dorian
  tense:     [0,1,4,5,7,8,11],     // double harmonic
};

// Emotion → music parameter mapping
const EMOTION_PARAMS = {
  joyful:    { tempo:145, baseNote:60, reverb:0.2, filter:3000, harmonics:[1,5,8],    wave:"sine",     color:"#FFD93D", glow:"#ff9f43", name:"Alegría" },
  melancholy:{ tempo:58,  baseNote:57, reverb:0.7, filter:800,  harmonics:[0,3,7],    wave:"triangle", color:"#6c5ce7", glow:"#a29bfe", name:"Melancolía" },
  anxious:   { tempo:180, baseNote:62, reverb:0.3, filter:4000, harmonics:[0,1,6],    wave:"sawtooth", color:"#fd79a8", glow:"#e84393", name:"Ansiedad" },
  peaceful:  { tempo:65,  baseNote:55, reverb:0.85,filter:600,  harmonics:[0,4,7,11], wave:"sine",     color:"#55efc4", glow:"#00cec9", name:"Paz" },
  angry:     { tempo:200, baseNote:49, reverb:0.15,filter:5000, harmonics:[0,2,6],    wave:"sawtooth", color:"#e17055", glow:"#d63031", name:"Rabia" },
  wonder:    { tempo:90,  baseNote:64, reverb:0.9, filter:2000, harmonics:[0,4,6,11], wave:"sine",     color:"#74b9ff", glow:"#0984e3", name:"Asombro" },
  nostalgic: { tempo:72,  baseNote:59, reverb:0.6, filter:1200, harmonics:[0,3,7,10], wave:"triangle", color:"#ffeaa7", glow:"#fdcb6e", name:"Nostalgia" },
  tense:     { tempo:160, baseNote:61, reverb:0.4, filter:2500, harmonics:[0,1,5,8],  wave:"square",   color:"#b2bec3", glow:"#636e72", name:"Tensión" },
};

const NOTE_NAMES = ["C","C#","D","D#","E","F","F#","G","G#","A","A#","B"];
function midiToFreq(midi) { return 440 * Math.pow(2, (midi - 69) / 12); }
function midiToName(midi) { return NOTE_NAMES[midi % 12] + Math.floor(midi / 12 - 1); }

class MusicEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.nodes = [];
    this.scheduledNotes = [];
    this.running = false;
    this.beatCount = 0;
    this.intervalId = null;
  }

  init() {
    if (this.ctx) return;
    this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.setValueAtTime(0.35, this.ctx.currentTime);
    this.masterGain.connect(this.ctx.destination);
  }

  makeReverb(wet) {
    const conv = this.ctx.createConvolver();
    const len = this.ctx.sampleRate * 2.5;
    const buf = this.ctx.createBuffer(2, len, this.ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random()*2-1) * Math.pow(1-i/len, 2);
    }
    conv.buffer = buf;
    const dry = this.ctx.createGain();
    const wetG = this.ctx.createGain();
    dry.gain.value = 1 - wet;
    wetG.gain.value = wet;
    return { conv, dry, wetG };
  }

  playNote(freq, wave, duration, startTime, velocity = 0.5, filterFreq = 2000) {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();

    osc.type = wave;
    osc.frequency.setValueAtTime(freq, startTime);
    // Add slight detune for richness
    osc.detune.setValueAtTime((Math.random() - 0.5) * 8, startTime);

    filter.type = "lowpass";
    filter.frequency.setValueAtTime(filterFreq, startTime);
    filter.Q.value = 1.5;

    gain.gain.setValueAtTime(0, startTime);
    gain.gain.linearRampToValueAtTime(velocity, startTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration * 0.85);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    osc.start(startTime);
    osc.stop(startTime + duration);
  }

  start(emotion, onBeat) {
    this.init();
    if (this.ctx.state === "suspended") this.ctx.resume();
    this.stop();
    this.running = true;
    this.beatCount = 0;

    const params = EMOTION_PARAMS[emotion];
    const scale = SCALES[emotion];
    const beatDuration = 60 / params.tempo;

    const tick = () => {
      if (!this.running) return;
      const now = this.ctx.currentTime;
      const beat = this.beatCount;

      // Build a bar of notes (4 beats)
      const notesInBar = scale.length;

      // Melody note
      const noteIdx = beat % notesInBar;
      // Add some rhythmic variation
      const shouldPlay = Math.random() > 0.18;
      if (shouldPlay) {
        const octaveShift = beat % 8 < 4 ? 0 : 12;
        const midi = params.baseNote + scale[noteIdx] + octaveShift;
        const dur = beatDuration * (Math.random() > 0.6 ? 2 : 1);
        this.playNote(midiToFreq(midi), params.wave, dur, now, 0.3, params.filter);
      }

      // Harmonic pad (every 2 beats)
      if (beat % 2 === 0) {
        params.harmonics.forEach((h, i) => {
          const hMidi = params.baseNote + h;
          setTimeout(() => {
            if (this.running) {
              this.playNote(midiToFreq(hMidi), "sine", beatDuration * 2.5,
                this.ctx.currentTime, 0.08, params.filter * 0.5);
            }
          }, i * 12);
        });
      }

      // Bass note (every 4 beats)
      if (beat % 4 === 0) {
        const bassMidi = params.baseNote - 24 + scale[0];
        this.playNote(midiToFreq(bassMidi), "sine", beatDuration * 4, now, 0.25, 400);
      }

      // Percussion-like transient on strong beats
      if (beat % 4 === 0 || (beat % 2 === 0 && params.tempo > 120)) {
        const transientFreq = 80 + Math.random() * 40;
        this.playNote(transientFreq, "sine", 0.08, now, 0.4, 200);
      }

      onBeat && onBeat({
        beat,
        note: midiToName(params.baseNote + scale[noteIdx]),
        freq: midiToFreq(params.baseNote + scale[noteIdx]),
      });

      this.beatCount++;
    };

    tick();
    this.intervalId = setInterval(tick, beatDuration * 1000);
  }

  stop() {
    this.running = false;
    if (this.intervalId) clearInterval(this.intervalId);
    this.intervalId = null;
    this.beatCount = 0;
  }

  setVolume(v) {
    if (this.masterGain) this.masterGain.gain.setValueAtTime(v, this.ctx.currentTime);
  }
}

const engine = new MusicEngine();

// ─────────────────────────────────────────────
// AI EMOTION ANALYZER (via Anthropic API)
// ─────────────────────────────────────────────
async function analyzeEmotion(text) {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "claude-sonnet-4-20250514",
      max_tokens: 1000,
      system: `Eres un analizador de emociones musical. Dado un texto del usuario, debes:
1. Detectar la emoción dominante exactamente de esta lista: joyful, melancholy, anxious, peaceful, angry, wonder, nostalgic, tense
2. Dar un porcentaje de intensidad (0-100)
3. Generar un título poético para la composición (máx 5 palabras, en español)
4. Dar una descripción musical breve (1 oración) de cómo sonaría

Responde SOLO en JSON sin markdown:
{"emotion":"...","intensity":75,"title":"...","description":"..."}`,
      messages: [{ role: "user", content: text }]
    })
  });
  const data = await res.json();
  const raw = data.content?.[0]?.text || "{}";
  try { return JSON.parse(raw); } catch { return null; }
}

// ─────────────────────────────────────────────
// VISUALIZER — Canvas waveform
// ─────────────────────────────────────────────
function Visualizer({ emotion, isPlaying, beatData, intensity }) {
  const canvasRef = useRef(null);
  const animRef = useRef(null);
  const timeRef = useRef(0);
  const params = emotion ? EMOTION_PARAMS[emotion] : null;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const W = canvas.width = canvas.offsetWidth * window.devicePixelRatio;
    const H = canvas.height = canvas.offsetHeight * window.devicePixelRatio;
    ctx.scale(window.devicePixelRatio, window.devicePixelRatio);
    const w = canvas.offsetWidth, h = canvas.offsetHeight;

    const draw = () => {
      timeRef.current += 0.016;
      const t = timeRef.current;
      ctx.clearRect(0, 0, w, h);

      if (!isPlaying || !params) {
        // Idle state — gentle sine
        ctx.strokeStyle = "rgba(255,255,255,0.08)";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        for (let x = 0; x < w; x++) {
          const y = h/2 + Math.sin(x * 0.02 + t) * 8;
          x === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
        }
        ctx.stroke();
      } else {
        const color = params.color;
        const glowColor = params.glow;
        const scale = SCALES[emotion];
        const intFactor = (intensity || 70) / 100;

        // Background glow
        const grad = ctx.createRadialGradient(w/2, h/2, 0, w/2, h/2, w*0.6);
        grad.addColorStop(0, color + "12");
        grad.addColorStop(1, "transparent");
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);

        // Multiple layered waves
        for (let layer = 0; layer < 4; layer++) {
          const alpha = (0.7 - layer * 0.15) * intFactor;
          const amp = (40 + layer * 15) * intFactor;
          const freq = 0.018 + layer * 0.004;
          const speed = (1.5 + layer * 0.5) * (EMOTION_PARAMS[emotion].tempo / 120);

          ctx.strokeStyle = layer === 0 ? glowColor : color;
          ctx.globalAlpha = alpha;
          ctx.lineWidth = layer === 0 ? 2.5 : 1;

          // Glow effect on main wave
          if (layer === 0) {
            ctx.shadowBlur = 16;
            ctx.shadowColor = glowColor;
          } else {
            ctx.shadowBlur = 0;
          }

          ctx.beginPath();
          for (let x = 0; x < w; x++) {
            const harmonic = scale[x % scale.length] / 12;
            const y = h/2
              + Math.sin(x * freq + t * speed) * amp
              + Math.sin(x * freq * 2.3 + t * speed * 1.7 + harmonic) * (amp * 0.4)
              + Math.sin(x * 0.003 + t * 0.3) * (amp * 0.2);
            x === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
          }
          ctx.stroke();
        }

        // Floating particles
        ctx.shadowBlur = 0;
        for (let i = 0; i < 12; i++) {
          const px = (w * ((i * 137.5 + t * 20) % 100)) / 100;
          const py = h/2 + Math.sin(t * 0.8 + i * 1.3) * 50 * intFactor;
          const size = (2 + Math.sin(t + i) * 1.5) * intFactor;
          ctx.globalAlpha = 0.4 * intFactor;
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.arc(px, py, size, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.globalAlpha = 1;
        ctx.shadowBlur = 0;
      }

      animRef.current = requestAnimationFrame(draw);
    };

    draw();
    return () => cancelAnimationFrame(animRef.current);
  }, [isPlaying, emotion, intensity]);

  return (
    <canvas
      ref={canvasRef}
      style={{ width: "100%", height: "100%", display: "block" }}
    />
  );
}

// ─────────────────────────────────────────────
// EMOTION SELECTOR WHEEL
// ─────────────────────────────────────────────
function EmotionWheel({ selected, onSelect }) {
  const emotions = Object.entries(EMOTION_PARAMS);
  const radius = 110;
  const cx = 160, cy = 160;

  return (
    <svg width="320" height="320" style={{ display: "block", margin: "0 auto" }}>
      <defs>
        {emotions.map(([key, p]) => (
          <radialGradient key={key} id={`g_${key}`} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={p.color} stopOpacity="0.9" />
            <stop offset="100%" stopColor={p.glow} stopOpacity="0.6" />
          </radialGradient>
        ))}
      </defs>

      {/* Center circle */}
      <circle cx={cx} cy={cy} r={36} fill="rgba(255,255,255,0.04)" stroke="rgba(255,255,255,0.1)" strokeWidth="1"/>
      <text x={cx} y={cy-8} textAnchor="middle" fill="rgba(255,255,255,0.5)" fontSize="9" fontFamily="monospace">¿CÓMO</text>
      <text x={cx} y={cy+6} textAnchor="middle" fill="rgba(255,255,255,0.5)" fontSize="9" fontFamily="monospace">TE SIENTES?</text>

      {emotions.map(([key, p], i) => {
        const angle = (i / emotions.length) * 2 * Math.PI - Math.PI / 2;
        const x = cx + Math.cos(angle) * radius;
        const y = cy + Math.sin(angle) * radius;
        const isSelected = selected === key;

        return (
          <g key={key} onClick={() => onSelect(key)} style={{ cursor: "pointer" }}>
            {isSelected && (
              <circle cx={x} cy={y} r={30} fill={p.color + "25"} stroke={p.color} strokeWidth="1.5"
                style={{ filter: `drop-shadow(0 0 8px ${p.glow})` }}/>
            )}
            <circle
              cx={x} cy={y} r={22}
              fill={isSelected ? `url(#g_${key})` : "rgba(255,255,255,0.05)"}
              stroke={isSelected ? p.color : "rgba(255,255,255,0.15)"}
              strokeWidth={isSelected ? 2 : 1}
              style={{ transition: "all 0.2s", filter: isSelected ? `drop-shadow(0 0 6px ${p.glow})` : "none" }}
            />
            <text x={x} y={y - 2} textAnchor="middle" fill="white" fontSize="13" style={{ pointerEvents: "none" }}>
              {p.name.slice(0,2) === "Al" ? "😊" :
               p.name === "Melancolía" ? "😢" :
               p.name === "Ansiedad" ? "😰" :
               p.name === "Paz" ? "☮️" :
               p.name === "Rabia" ? "😡" :
               p.name === "Asombro" ? "✨" :
               p.name === "Nostalgia" ? "🌅" : "⚡"}
            </text>
            <text x={x} y={y + 13} textAnchor="middle"
              fill={isSelected ? p.color : "rgba(255,255,255,0.5)"}
              fontSize="8" fontFamily="monospace" fontWeight={isSelected ? "bold" : "normal"}
              style={{ pointerEvents: "none" }}>
              {p.name}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

// ─────────────────────────────────────────────
// MAIN APP
// ─────────────────────────────────────────────
export default function ChromaMood() {
  const [phase, setPhase] = useState("input"); // input | analyzing | playing
  const [inputText, setInputText] = useState("");
  const [emotionData, setEmotionData] = useState(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [manualEmotion, setManualEmotion] = useState(null);
  const [beatInfo, setBeatInfo] = useState(null);
  const [volume, setVolume] = useState(0.35);
  const [compositions, setCompositions] = useState([]);
  const [tab, setTab] = useState("compose"); // compose | library
  const [analyzing, setAnalyzing] = useState(false);

  const activeEmotion = emotionData?.emotion || manualEmotion;
  const params = activeEmotion ? EMOTION_PARAMS[activeEmotion] : null;

  const handleAnalyze = async () => {
    if (!inputText.trim()) return;
    setAnalyzing(true);
    setPhase("analyzing");
    const result = await analyzeEmotion(inputText);
    setAnalyzing(false);
    if (result) {
      setEmotionData(result);
      setManualEmotion(null);
      setPhase("playing");
      startMusic(result.emotion);
    } else {
      setPhase("input");
    }
  };

  const startMusic = (emotion) => {
    engine.start(emotion, (beat) => setBeatInfo(beat));
    setIsPlaying(true);
  };

  const stopMusic = () => {
    engine.stop();
    setIsPlaying(false);
  };

  const handleManualEmotion = (key) => {
    stopMusic();
    setManualEmotion(key);
    setEmotionData(null);
    setInputText("");
    setPhase("playing");
    startMusic(key);
  };

  const handleSave = () => {
    if (!activeEmotion) return;
    const comp = {
      id: Date.now(),
      emotion: activeEmotion,
      title: emotionData?.title || EMOTION_PARAMS[activeEmotion].name,
      description: emotionData?.description || "",
      intensity: emotionData?.intensity || 75,
      text: inputText,
      time: new Date().toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit" }),
    };
    setCompositions(prev => [comp, ...prev]);
  };

  const handleVolumeChange = (v) => {
    setVolume(v);
    engine.setVolume(v);
  };

  useEffect(() => () => engine.stop(), []);

  const bgColor = params ? params.color + "08" : "transparent";

  return (
    <div style={{
      minHeight: "100vh", background: "#080c12",
      fontFamily: "'JetBrains Mono', 'Courier New', monospace",
      color: "#e8edf2",
      transition: "background 0.8s ease",
      position: "relative",
      overflow: "hidden",
    }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,700;1,400&family=JetBrains+Mono:wght@300;400;500;700&display=swap');
        * { box-sizing: border-box; margin: 0; padding: 0; }
        ::-webkit-scrollbar { width: 3px; }
        ::-webkit-scrollbar-thumb { background: #2a3a4a; border-radius: 2px; }

        .tab-btn { 
          background: none; border: none; cursor: pointer;
          font-family: 'JetBrains Mono', monospace; font-size: 11px;
          padding: 8px 18px; border-radius: 20px;
          transition: all 0.2s; letter-spacing: 1px; text-transform: uppercase;
        }
        .tab-btn.active { background: rgba(255,255,255,0.1); color: white; }
        .tab-btn:not(.active) { color: rgba(255,255,255,0.3); }
        .tab-btn:not(.active):hover { color: rgba(255,255,255,0.6); }

        textarea {
          width: 100%; background: rgba(255,255,255,0.04);
          border: 1px solid rgba(255,255,255,0.1); border-radius: 12px;
          padding: 16px; color: #e8edf2; resize: none; outline: none;
          font-family: 'JetBrains Mono', monospace; font-size: 13px;
          line-height: 1.7; transition: border-color 0.2s;
        }
        textarea:focus { border-color: rgba(255,255,255,0.3); }
        textarea::placeholder { color: rgba(255,255,255,0.2); }

        .btn-primary {
          background: white; color: #080c12;
          border: none; border-radius: 10px;
          padding: 12px 28px; font-size: 12px; font-weight: 700;
          font-family: 'JetBrains Mono', monospace;
          cursor: pointer; letter-spacing: 1px; text-transform: uppercase;
          transition: all 0.2s;
        }
        .btn-primary:hover:not(:disabled) { transform: translateY(-1px); opacity: 0.9; }
        .btn-primary:disabled { opacity: 0.3; cursor: not-allowed; }

        .btn-ghost {
          background: rgba(255,255,255,0.06); color: rgba(255,255,255,0.7);
          border: 1px solid rgba(255,255,255,0.1); border-radius: 10px;
          padding: 10px 20px; font-size: 11px;
          font-family: 'JetBrains Mono', monospace;
          cursor: pointer; letter-spacing: 1px; text-transform: uppercase;
          transition: all 0.2s;
        }
        .btn-ghost:hover { background: rgba(255,255,255,0.1); }

        .play-btn {
          width: 64px; height: 64px; border-radius: 50%;
          border: none; cursor: pointer;
          display: flex; align-items: center; justify-content: center;
          font-size: 24px; transition: all 0.2s;
        }

        .comp-card {
          background: rgba(255,255,255,0.04);
          border: 1px solid rgba(255,255,255,0.08);
          border-radius: 12px; padding: 14px 16px;
          cursor: pointer; transition: all 0.2s;
        }
        .comp-card:hover { background: rgba(255,255,255,0.07); border-color: rgba(255,255,255,0.15); }

        @keyframes spin { to { transform: rotate(360deg); } }
        @keyframes fadeUp { from { opacity:0; transform:translateY(10px); } to { opacity:1; transform:translateY(0); } }
        .fade-up { animation: fadeUp 0.4s ease; }

        input[type=range] {
          -webkit-appearance: none; width: 100%; height: 3px;
          background: rgba(255,255,255,0.1); border-radius: 2px; outline: none;
        }
        input[type=range]::-webkit-slider-thumb {
          -webkit-appearance: none; width: 14px; height: 14px;
          border-radius: 50%; background: white; cursor: pointer;
        }
      `}</style>

      {/* Animated bg glow */}
      <div style={{
        position: "fixed", inset: 0, zIndex: 0, pointerEvents: "none",
        background: params
          ? `radial-gradient(ellipse 60% 50% at 50% 50%, ${params.color}10 0%, transparent 70%)`
          : "transparent",
        transition: "background 1s ease",
      }}/>

      {/* HEADER */}
      <header style={{
        position: "relative", zIndex: 10,
        padding: "18px 28px",
        display: "flex", alignItems: "center", justifyContent: "space-between",
        borderBottom: "1px solid rgba(255,255,255,0.06)",
      }}>
        <div>
          <div style={{
            fontFamily: "'Playfair Display', serif",
            fontSize: 22, fontWeight: 700,
            letterSpacing: "-0.5px",
            color: params?.color || "white",
            transition: "color 0.8s",
          }}>
            ChromaMood
          </div>
          <div style={{ fontSize: 9, color: "rgba(255,255,255,0.3)", letterSpacing: "2px", marginTop: 2 }}>
            EMOTIONAL MUSIC COMPOSER
          </div>
        </div>

        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <div style={{
            background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.08)",
            borderRadius: 20, padding: "4px 6px", display: "flex", gap: 2,
          }}>
            {["compose", "library"].map(t => (
              <button key={t} className={`tab-btn ${tab === t ? "active" : ""}`} onClick={() => setTab(t)}>
                {t === "compose" ? "◎ Componer" : `♫ Biblioteca (${compositions.length})`}
              </button>
            ))}
          </div>
        </div>
      </header>

      {/* MAIN */}
      <div style={{ position: "relative", zIndex: 10, maxWidth: 960, margin: "0 auto", padding: "0 20px" }}>

        {tab === "compose" ? (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20, padding: "24px 0" }}>

            {/* LEFT PANEL */}
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>

              {/* Visualizer */}
              <div style={{
                height: 160, borderRadius: 16,
                background: "rgba(255,255,255,0.03)",
                border: `1px solid ${params ? params.color + "30" : "rgba(255,255,255,0.06)"}`,
                overflow: "hidden", position: "relative",
                transition: "border-color 0.8s",
              }}>
                <Visualizer
                  emotion={activeEmotion}
                  isPlaying={isPlaying}
                  beatData={beatInfo}
                  intensity={emotionData?.intensity || 70}
                />
                {isPlaying && params && (
                  <div style={{
                    position: "absolute", bottom: 12, right: 14,
                    fontSize: 9, color: params.color, letterSpacing: "2px",
                    fontWeight: 700, opacity: 0.7,
                  }}>
                    {params.tempo} BPM · {beatInfo?.note || "—"}
                  </div>
                )}
              </div>

              {/* Controls */}
              {activeEmotion && (
                <div className="fade-up" style={{
                  background: "rgba(255,255,255,0.03)",
                  border: "1px solid rgba(255,255,255,0.08)",
                  borderRadius: 16, padding: 20,
                }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 16, marginBottom: 16 }}>
                    <button
                      className="play-btn"
                      onClick={isPlaying ? stopMusic : () => startMusic(activeEmotion)}
                      style={{
                        background: params?.color || "white",
                        color: "#080c12",
                        boxShadow: isPlaying ? `0 0 20px ${params?.glow}60` : "none",
                      }}
                    >
                      {isPlaying ? "⏸" : "▶"}
                    </button>
                    <div style={{ flex: 1 }}>
                      <div style={{
                        fontFamily: "'Playfair Display', serif",
                        fontSize: 16, fontStyle: "italic",
                        color: params?.color, marginBottom: 4,
                      }}>
                        {emotionData?.title || params?.name}
                      </div>
                      <div style={{ fontSize: 10, color: "rgba(255,255,255,0.4)", lineHeight: 1.5 }}>
                        {emotionData?.description || `Composición en escala ${activeEmotion}`}
                      </div>
                    </div>
                  </div>

                  {/* Intensity bar */}
                  {emotionData?.intensity && (
                    <div style={{ marginBottom: 14 }}>
                      <div style={{ fontSize: 9, color: "rgba(255,255,255,0.3)", marginBottom: 6, letterSpacing: "1px" }}>
                        INTENSIDAD EMOCIONAL
                      </div>
                      <div style={{ background: "rgba(255,255,255,0.06)", borderRadius: 4, height: 6, overflow: "hidden" }}>
                        <div style={{
                          width: `${emotionData.intensity}%`, height: "100%",
                          background: `linear-gradient(90deg, ${params?.color}, ${params?.glow})`,
                          borderRadius: 4, transition: "width 1s ease",
                        }}/>
                      </div>
                      <div style={{ fontSize: 9, color: params?.color, textAlign: "right", marginTop: 4 }}>
                        {emotionData.intensity}%
                      </div>
                    </div>
                  )}

                  {/* Volume */}
                  <div>
                    <div style={{ fontSize: 9, color: "rgba(255,255,255,0.3)", marginBottom: 6, letterSpacing: "1px" }}>
                      VOLUMEN
                    </div>
                    <input type="range" min="0" max="0.7" step="0.01"
                      value={volume} onChange={e => handleVolumeChange(parseFloat(e.target.value))}
                      style={{ "--accent": params?.color }}
                    />
                  </div>

                  <div style={{ display: "flex", gap: 8, marginTop: 16 }}>
                    <button className="btn-ghost" onClick={handleSave}>♡ Guardar</button>
                    <button className="btn-ghost" onClick={() => {
                      stopMusic(); setPhase("input"); setEmotionData(null);
                      setManualEmotion(null); setInputText("");
                    }}>↺ Nueva</button>
                  </div>
                </div>
              )}

              {/* Music stats */}
              {activeEmotion && (
                <div style={{
                  display: "grid", gridTemplateColumns: "1fr 1fr 1fr",
                  gap: 8,
                }}>
                  {[
                    { label: "ESCALA", value: activeEmotion.toUpperCase() },
                    { label: "TEMPO", value: `${params?.tempo} BPM` },
                    { label: "ONDA", value: params?.wave.toUpperCase() },
                  ].map(s => (
                    <div key={s.label} style={{
                      background: "rgba(255,255,255,0.03)",
                      border: "1px solid rgba(255,255,255,0.07)",
                      borderRadius: 10, padding: "10px 12px",
                    }}>
                      <div style={{ fontSize: 8, color: "rgba(255,255,255,0.3)", letterSpacing: "1px", marginBottom: 4 }}>
                        {s.label}
                      </div>
                      <div style={{ fontSize: 12, fontWeight: 700, color: params?.color }}>
                        {s.value}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* RIGHT PANEL */}
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>

              {/* Emotion Wheel */}
              <div style={{
                background: "rgba(255,255,255,0.03)",
                border: "1px solid rgba(255,255,255,0.08)",
                borderRadius: 16, padding: "16px 12px",
              }}>
                <div style={{ fontSize: 9, color: "rgba(255,255,255,0.3)", letterSpacing: "2px", textAlign: "center", marginBottom: 10 }}>
                  SELECCIONA UNA EMOCIÓN
                </div>
                <EmotionWheel selected={activeEmotion} onSelect={handleManualEmotion} />
              </div>

              {/* AI Text Input */}
              <div style={{
                background: "rgba(255,255,255,0.03)",
                border: "1px solid rgba(255,255,255,0.08)",
                borderRadius: 16, padding: 16,
              }}>
                <div style={{ fontSize: 9, color: "rgba(255,255,255,0.3)", letterSpacing: "2px", marginBottom: 10 }}>
                  O DESCRIBE CÓMO TE SIENTES — IA DETECTA LA EMOCIÓN
                </div>
                <textarea
                  rows={3}
                  placeholder="Ej: Hoy fue un día extraño, siento que algo está por cambiar pero no sé qué..."
                  value={inputText}
                  onChange={e => setInputText(e.target.value)}
                  onKeyDown={e => { if (e.key === "Enter" && e.ctrlKey) handleAnalyze(); }}
                />
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 10 }}>
                  <div style={{ fontSize: 9, color: "rgba(255,255,255,0.2)" }}>
                    Ctrl+Enter para analizar
                  </div>
                  <button
                    className="btn-primary"
                    onClick={handleAnalyze}
                    disabled={analyzing || !inputText.trim()}
                    style={params ? { background: params.color } : {}}
                  >
                    {analyzing ? (
                      <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <span style={{ display: "inline-block", width: 12, height: 12, border: "2px solid #080c12", borderTopColor: "transparent", borderRadius: "50%", animation: "spin 0.7s linear infinite" }}/>
                        Analizando
                      </span>
                    ) : "✦ Analizar con IA"}
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : (
          /* LIBRARY TAB */
          <div style={{ padding: "24px 0" }}>
            <div style={{ marginBottom: 16, fontSize: 11, color: "rgba(255,255,255,0.3)", letterSpacing: "1px" }}>
              {compositions.length === 0
                ? "Aún no has guardado composiciones. Crea y guarda una desde Componer."
                : `${compositions.length} COMPOSICIÓN${compositions.length > 1 ? "ES" : ""} GUARDADA${compositions.length > 1 ? "S" : ""}`
              }
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              {compositions.map(c => {
                const p = EMOTION_PARAMS[c.emotion];
                return (
                  <div key={c.id} className="comp-card" onClick={() => {
                    setTab("compose"); stopMusic();
                    setManualEmotion(c.emotion); setEmotionData({ emotion: c.emotion, title: c.title, description: c.description, intensity: c.intensity });
                    setPhase("playing"); startMusic(c.emotion);
                  }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 8 }}>
                      <div style={{
                        width: 10, height: 10, borderRadius: "50%",
                        background: p.color, boxShadow: `0 0 8px ${p.glow}`,
                        marginTop: 3,
                      }}/>
                      <div style={{ fontSize: 9, color: "rgba(255,255,255,0.25)" }}>{c.time}</div>
                    </div>
                    <div style={{ fontFamily: "'Playfair Display', serif", fontSize: 14, fontStyle: "italic", color: p.color, marginBottom: 4 }}>
                      {c.title}
                    </div>
                    <div style={{ fontSize: 10, color: "rgba(255,255,255,0.4)", lineHeight: 1.5, marginBottom: 8 }}>
                      {c.description || p.name}
                    </div>
                    {c.text && (
                      <div style={{ fontSize: 9, color: "rgba(255,255,255,0.2)", fontStyle: "italic", borderTop: "1px solid rgba(255,255,255,0.05)", paddingTop: 8 }}>
                        "{c.text.slice(0, 60)}{c.text.length > 60 ? "..." : ""}"
                      </div>
                    )}
                    <div style={{ display: "flex", gap: 10, marginTop: 10 }}>
                      <span style={{ fontSize: 9, color: p.color }}>{p.tempo} BPM</span>
                      <span style={{ fontSize: 9, color: "rgba(255,255,255,0.2)" }}>·</span>
                      <span style={{ fontSize: 9, color: "rgba(255,255,255,0.3)" }}>{c.intensity}% intensidad</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
