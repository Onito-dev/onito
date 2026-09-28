import React, { useState, useEffect, useRef } from 'react';
import {
  Music,
  Play,
  Pause,
  Volume2,
  VolumeX,
  Disc,
  Sparkles,
  Radio,
  Sliders,
  Dices,
  ShieldAlert,
  Compass,
  Flame,
  Moon,
  Zap,
  Skull,
  Bell,
  Coins,
  Swords,
  RotateCcw
} from 'lucide-react';

interface MusicTrack {
  id: string;
  titleFa: string;
  genre: string;
  descriptionFa: string;
  bestForGames: string[];
  coverImage: string;
  bpm: number;
  moodColor: string;
  baseFreq: number; // For real Web Audio synth
  ambientSound: string;
}

export const MusicAtmosphereView: React.FC<{ onBackToHome?: () => void }> = ({ onBackToHome }) => {
  const [currentTrackId, setCurrentTrackId] = useState<string>('track_tavern');
  const [isPlaying, setIsPlaying] = useState(false);
  const [volume, setVolume] = useState(0.7);
  const [isMuted, setIsMuted] = useState(false);
  const [activeAmbientLayer, setActiveAmbientLayer] = useState<string | null>('rain');
  const [sfxPlaying, setSfxPlaying] = useState<string | null>(null);

  // Web Audio Synth context ref
  const audioCtxRef = useRef<AudioContext | null>(null);
  const oscillatorNodesRef = useRef<OscillatorNode[]>([]);
  const gainNodeRef = useRef<GainNode | null>(null);
  const ambientNodeRef = useRef<AudioNode | null>(null);

  const tracks: MusicTrack[] = [
    {
      id: 'track_tavern',
      titleFa: 'مسافرخانه قرون‌وسطایی و جام پیروزی',
      genre: 'Medieval Fantasy Tavern',
      descriptionFa: 'ملودی گرم عود و آکاردئون با صدای آتش شومینه، مناسب برای بازی‌های نقش‌آفرینی، گلوم‌هیون، کاتان و تارا.',
      bestForGames: ['Gloomhaven', 'Catan', 'افسانه تهماسب', 'Clank!'],
      coverImage: 'https://images.unsplash.com/photo-1514933651103-005eec06c04b?w=800&auto=format&fit=crop&q=80',
      bpm: 110,
      moodColor: 'from-violet-600 to-purple-600',
      baseFreq: 220,
      ambientSound: 'صدای آتش شومینه و همهمه مهمان‌خانه'
    },
    {
      id: 'track_war',
      titleFa: 'طبل‌های جنگ وایکینگ‌ها و خون وایکینگ',
      genre: 'Norse War Drums & Epic Battle',
      descriptionFa: 'ریتم کوبنده طبل‌های باستانی و شیپور جنگی برای هیجان نبردهای خونین و بازی‌های فتح سرزمین.',
      bestForGames: ['Blood Rage', 'Scythe', 'Rising Sun', 'Inis'],
      coverImage: 'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=800&auto=format&fit=crop&q=80',
      bpm: 135,
      moodColor: 'from-rose-600 to-red-600',
      baseFreq: 110,
      ambientSound: 'صدای باد کوهستان و شیپور نبرد'
    },
    {
      id: 'track_scifi',
      titleFa: 'سفر در کهکشان بی‌کران و خلاء تاریک',
      genre: 'Deep Space Synth & Cosmic Odyssey',
      descriptionFa: 'پدهای امبینت الکترونیک عمیق و فضاسازی سفینه‌های فضایی برای بازی‌های علمی‌تخیلی و بقا در فضا.',
      bestForGames: ['Nemesis', 'Eclipse', 'Terraforming Mars', 'Dune'],
      coverImage: 'https://images.unsplash.com/photo-1506703719100-a0f3a48c0f86?w=800&auto=format&fit=crop&q=80',
      bpm: 90,
      moodColor: 'from-violet-700 to-purple-800',
      baseFreq: 146.83,
      ambientSound: 'صدای موتور سفینه و امواج کیهانی'
    },
    {
      id: 'track_horror',
      titleFa: 'عمارت مخوف و نجواهای وحشت لاوکرفت',
      genre: 'Dark Ambient & Mystery Horror',
      descriptionFa: 'فضای سرد و تعلیق با پژواک رازآلود مناسب بازی‌های رازآلود، کارآگاهی، شرلوک و وحشت آرکام.',
      bestForGames: ['Arkham Horror', 'Mansions of Madness', 'Sherlock Holmes', 'Dead of Winter'],
      coverImage: 'https://images.unsplash.com/photo-1509198397868-475647b2a1e5?w=800&auto=format&fit=crop&q=80',
      bpm: 75,
      moodColor: 'from-emerald-700 to-teal-900',
      baseFreq: 98,
      ambientSound: 'صدای باران شبانه و رعد و برق'
    },
    {
      id: 'track_cyberpunk',
      titleFa: 'نئون‌سیتی و هکرهای سایبرپانک',
      genre: 'Synthwave & Cyberpunk Beats',
      descriptionFa: 'ریتم الکترونیک مدرن سینث‌ویو برای بازی‌های مدرن، آینده‌نگرانه و پرتحرک.',
      bestForGames: ['Android: Netrunner', 'Cyberpunk', 'Dune: Imperium', 'Root'],
      coverImage: 'https://images.unsplash.com/photo-1542751371-adc38448a05e?w=800&auto=format&fit=crop&q=80',
      bpm: 125,
      moodColor: 'from-purple-600 to-pink-600',
      baseFreq: 130.81,
      ambientSound: 'صدای باران خیابان‌های نئونی'
    },
    {
      id: 'track_casual',
      titleFa: 'کافه بردگیم دنج و عصر دل‌نشین',
      genre: 'Lo-Fi Chill & Board Game Cafe',
      descriptionFa: 'موسیقی ملایم لوفای، آرامش‌بخش و تمرکزآور مناسب انواع بازی‌های خانوادگی و ساخت‌وساز آرام.',
      bestForGames: ['Wingspan', 'Cascadia', 'Ticket to Ride', 'Azul'],
      coverImage: 'https://images.unsplash.com/photo-1501386761578-eac5c94b800a?w=800&auto=format&fit=crop&q=80',
      bpm: 85,
      moodColor: 'from-green-500 to-emerald-500',
      baseFreq: 196,
      ambientSound: 'صدای ملایم فنجان‌ها و گفتگوی آرام'
    }
  ];

  const currentTrack = tracks.find(t => t.id === currentTrackId) || tracks[0];

  // Initialize Web Audio Synth for playable real browser sound
  const initSynth = () => {
    if (!audioCtxRef.current) {
      const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioContextClass) {
        audioCtxRef.current = new AudioContextClass();
      }
    }
    if (audioCtxRef.current && audioCtxRef.current.state === 'suspended') {
      audioCtxRef.current.resume();
    }
  };

  const playSynthesizerHarmonics = (freq: number) => {
    initSynth();
    if (!audioCtxRef.current) return;

    // Clear old oscillators
    stopSynthesizerHarmonics();

    const ctx = audioCtxRef.current;
    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(isMuted ? 0 : volume * 0.25, ctx.currentTime);
    masterGain.connect(ctx.destination);
    gainNodeRef.current = masterGain;

    // Harmonic chords
    const chordIntervals = [1, 1.25, 1.5, 1.875];
    const oscillators: OscillatorNode[] = [];

    chordIntervals.forEach((interval, idx) => {
      const osc = ctx.createOscillator();
      const oscGain = ctx.createGain();

      osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq * interval, ctx.currentTime);

      // Low frequency modulation (warm pulsing ambient)
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.frequency.value = 0.2 + idx * 0.1;
      lfoGain.gain.value = 4;
      lfo.connect(osc.frequency);
      lfo.start();

      oscGain.gain.setValueAtTime(0.08 / (idx + 1), ctx.currentTime);
      osc.connect(oscGain);
      oscGain.connect(masterGain);

      osc.start();
      oscillators.push(osc);
    });

    oscillatorNodesRef.current = oscillators;
  };

  const stopSynthesizerHarmonics = () => {
    oscillatorNodesRef.current.forEach(osc => {
      try {
        osc.stop();
        osc.disconnect();
      } catch (e) {
        // ignore
      }
    });
    oscillatorNodesRef.current = [];
  };

  const togglePlay = () => {
    if (isPlaying) {
      stopSynthesizerHarmonics();
      setIsPlaying(false);
    } else {
      playSynthesizerHarmonics(currentTrack.baseFreq);
      setIsPlaying(true);
    }
  };

  const handleSelectTrack = (track: MusicTrack) => {
    setCurrentTrackId(track.id);
    if (isPlaying) {
      playSynthesizerHarmonics(track.baseFreq);
    }
  };

  // Sound effects generator
  const triggerSfx = (type: 'dice' | 'coins' | 'bell' | 'sword') => {
    initSynth();
    if (!audioCtxRef.current) return;
    const ctx = audioCtxRef.current;
    setSfxPlaying(type);
    setTimeout(() => setSfxPlaying(null), 1000);

    const sfxGain = ctx.createGain();
    sfxGain.gain.setValueAtTime(isMuted ? 0 : volume * 0.4, ctx.currentTime);
    sfxGain.connect(ctx.destination);

    if (type === 'dice') {
      // Simulate dice rattle
      for (let i = 0; i < 5; i++) {
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(300 + Math.random() * 400, ctx.currentTime + i * 0.08);
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.15, ctx.currentTime + i * 0.08);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.08 + 0.06);
        osc.connect(gain);
        gain.connect(sfxGain);
        osc.start(ctx.currentTime + i * 0.08);
        osc.stop(ctx.currentTime + i * 0.08 + 0.07);
      }
    } else if (type === 'coins') {
      // Clinking coins
      [800, 1200, 1600].forEach((f, idx) => {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f, ctx.currentTime + idx * 0.07);
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.2, ctx.currentTime + idx * 0.07);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + idx * 0.07 + 0.25);
        osc.connect(gain);
        gain.connect(sfxGain);
        osc.start(ctx.currentTime + idx * 0.07);
        osc.stop(ctx.currentTime + idx * 0.07 + 0.26);
      });
    } else if (type === 'bell') {
      // Sanctuary bell
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(523.25, ctx.currentTime); // C5
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.3, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 1.2);
      osc.connect(gain);
      gain.connect(sfxGain);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 1.25);
    } else if (type === 'sword') {
      // War clash
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(440, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(120, ctx.currentTime + 0.3);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.25, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
      osc.connect(gain);
      gain.connect(sfxGain);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.36);
    }
  };

  useEffect(() => {
    if (gainNodeRef.current && audioCtxRef.current) {
      gainNodeRef.current.gain.setValueAtTime(isMuted ? 0 : volume * 0.25, audioCtxRef.current.currentTime);
    }
  }, [volume, isMuted]);

  useEffect(() => {
    return () => {
      stopSynthesizerHarmonics();
    };
  }, []);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8 animate-in fade-in">

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[var(--cs-border-subtle)] pb-6">
        <div>
          <div className="inline-flex items-center gap-2 text-xs font-bold text-purple-600 dark:text-purple-400 bg-purple-500/10 px-3 py-1 rounded-xl border border-purple-500/20 mb-2">
            <Music className="w-4 h-4" />
            <span>پلیر صوتی و فضاسازی تماتیک بردگیم</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-[var(--cs-text)]">موزیک و اتمسفر صوتی شب بازی</h1>
          <p className="text-xs sm:text-sm text-[var(--cs-text-muted)] mt-1">
            با پخش موسیقی‌های اختصاصی، امبینت‌های محیطی و افکت‌های صوتی، تجربه دورهمی بردگیم خود را سینمایی و هیجان‌انگیزتر کنید.
          </p>
        </div>

        {onBackToHome && (
          <button
            onClick={onBackToHome}
            className="self-start sm:self-auto px-4 py-2 rounded-xl bg-violet-500/10 hover:bg-violet-500/15 border border-[var(--cs-border-subtle)] text-xs font-bold text-[var(--cs-text-secondary)] transition-colors"
          >
            ← بازگشت به صفحه اصلی
          </button>
        )}
      </div>

      {/* Main Active Player Hero */}
      <div className="relative rounded-3xl overflow-hidden border border-purple-500/30 bg-[var(--cs-surface)] p-6 sm:p-8 shadow-2xl space-y-6">
        <div className="absolute inset-0 z-0 overflow-hidden">
          <img
            src={currentTrack.coverImage}
            alt={currentTrack.titleFa}
            className="w-full h-full object-cover opacity-20 filter blur-sm scale-105"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[var(--cs-surface-deep)] via-[var(--cs-surface-deep)]/90 to-[var(--cs-surface-deep)]/60" />
        </div>

        <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 items-center min-w-0">
          {/* Cover Art with Spinning Vinyl effect when playing */}
          <div className="lg:col-span-4 flex items-center justify-center">
            <div className="relative w-48 h-48 sm:w-56 sm:h-56 rounded-3xl overflow-hidden shadow-2xl border-2 border-[var(--cs-border-medium)] group">
              <img
                src={currentTrack.coverImage}
                alt={currentTrack.titleFa}
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-black/30 flex items-center justify-center">
                <button
                  onClick={togglePlay}
                  className={`w-16 h-16 rounded-full ${isPlaying ? 'bg-gradient-to-r from-violet-600 to-purple-600 text-white' : 'bg-[var(--cs-white)]/90 text-black hover:scale-110'} flex items-center justify-center shadow-2xl transition-transform active:scale-95`}
                >
                  {isPlaying ? <Pause className="w-8 h-8 fill-current" /> : <Play className="w-8 h-8 fill-current translate-x-0.5" />}
                </button>
              </div>

              {/* Animated Music Indicator */}
              {isPlaying && (
                <div className="absolute bottom-3 left-3 bg-black/80 backdrop-blur-md px-2.5 py-1 rounded-full text-[10px] font-bold text-violet-600 dark:text-violet-400 flex items-center gap-1.5 border border-violet-500/30">
                  <span className="w-2 h-2 rounded-full bg-violet-600 animate-ping" />
                  <span>در حال پخش زنده</span>
                </div>
              )}
            </div>
          </div>

          {/* Player Controls & Info */}
          <div className="min-w-0 lg:col-span-8 space-y-5">
            <div>
              <span className="text-[11px] font-bold text-purple-600 dark:text-purple-400 uppercase tracking-wider bg-purple-500/10 px-2.5 py-1 rounded-lg border border-purple-500/20">
                {currentTrack.genre}
              </span>
              <h2 className="text-xl sm:text-2xl font-black text-[var(--cs-text)] mt-2">
                {currentTrack.titleFa}
              </h2>
              <p className="text-xs sm:text-sm text-[var(--cs-text-secondary)] mt-1 leading-relaxed">
                {currentTrack.descriptionFa}
              </p>
            </div>

            {/* Best for Board Games Chips */}
            <div className="space-y-1.5">
              <span className="text-[11px] text-[var(--cs-text-muted)] font-bold block">مناسب برای بردگیم‌های:</span>
              <div className="flex flex-wrap items-center gap-2">
                {currentTrack.bestForGames.map(game => (
                  <span key={game} className="text-xs font-bold bg-[var(--cs-surface-raised)] text-violet-600 dark:text-violet-300 border border-violet-500/20 px-3 py-1 rounded-xl">
                    🎲 {game}
                  </span>
                ))}
              </div>
            </div>

            {/* Sound Wave Visualization (Dynamic bars) */}
            <div className="bg-black/40 p-4 rounded-2xl border border-white/5 space-y-3">
              <div className="flex items-center justify-between text-xs text-gray-400">
                <span className="flex items-center gap-1.5 font-bold text-white">
                  <Radio className={`w-4 h-4 ${isPlaying ? 'text-emerald-400 animate-pulse' : 'text-gray-500'}`} />
                  <span>{currentTrack.ambientSound}</span>
                </span>
                <span className="font-mono text-[11px]">{currentTrack.bpm} BPM</span>
              </div>

              {/* Dynamic Animated Bars */}
              <div className="flex items-end gap-1.5 h-10 w-full px-2">
                {[40, 70, 95, 60, 85, 100, 45, 80, 65, 90, 75, 50, 85, 95, 60, 40, 70, 90, 80, 65, 100, 75, 55, 85].map((h, i) => (
                  <div
                    key={i}
                    style={{
                      height: isPlaying ? `${Math.max(15, (h * (Math.sin(Date.now() / 200 + i) * 0.3 + 0.7)))}%` : '15%',
                      transition: 'height 0.15s ease'
                    }}
                    className={`flex-1 rounded-full ${isPlaying ? 'bg-gradient-to-t from-violet-600 to-purple-400' : 'bg-gray-700'}`}
                  />
                ))}
              </div>

              {/* Master Volume Slider */}
              <div className="flex items-center gap-3 pt-2">
                <button
                  onClick={() => setIsMuted(!isMuted)}
                  className="text-gray-400 hover:text-white p-1"
                >
                  {isMuted || volume === 0 ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4 text-violet-600 dark:text-violet-400" />}
                </button>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  value={isMuted ? 0 : volume}
                  onChange={(e) => {
                    setVolume(parseFloat(e.target.value));
                    setIsMuted(false);
                  }}
                  className="flex-1 accent-purple-600 h-1.5 bg-gray-700 rounded-lg cursor-pointer"
                />
                <span className="text-[11px] text-gray-400 font-mono w-10 text-left">
                  {Math.round((isMuted ? 0 : volume) * 100)}٪
                </span>
              </div>
            </div>

          </div>
        </div>
      </div>

      {/* Board Game Soundboard SFX */}
      <div className="bg-[var(--cs-surface)] border border-[var(--cs-border-subtle)] rounded-3xl p-6 space-y-4 shadow-xl">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-green-600 dark:text-green-400" />
            <h3 className="text-base font-bold text-[var(--cs-text)]">ساندبورد افکت‌های صوتی زنده (Game Master Soundboard)</h3>
          </div>
          <span className="text-xs text-[var(--cs-text-muted)]">کلیک کنید تا افکت در لحظه پخش شود</span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <button
            onClick={() => triggerSfx('dice')}
            className={`p-3.5 rounded-2xl border text-xs font-bold flex items-center justify-center gap-2.5 transition-all ${
              sfxPlaying === 'dice'
                ? 'bg-gradient-to-r from-violet-600 to-purple-600 text-white border-violet-400 scale-95'
                : 'bg-[var(--cs-surface-raised)] text-[var(--cs-text-secondary)] hover:text-violet-600 dark:hover:text-violet-400 border-[var(--cs-border-subtle)] hover:border-violet-500/30'
            }`}
          >
            <Dices className="w-4 h-4" />
            <span>🎲 ریختن تاس‌ها</span>
          </button>

          <button
            onClick={() => triggerSfx('coins')}
            className={`p-3.5 rounded-2xl border text-xs font-bold flex items-center justify-center gap-2.5 transition-all ${
              sfxPlaying === 'coins'
                ? 'bg-green-500 text-black border-green-400 scale-95'
                : 'bg-[var(--cs-surface-raised)] text-[var(--cs-text-secondary)] hover:text-green-600 dark:hover:text-green-400 border-[var(--cs-border-subtle)] hover:border-green-500/30'
            }`}
          >
            <Coins className="w-4 h-4" />
            <span>🪙 صدای سکه و تجارت</span>
          </button>

          <button
            onClick={() => triggerSfx('sword')}
            className={`p-3.5 rounded-2xl border text-xs font-bold flex items-center justify-center gap-2.5 transition-all ${
              sfxPlaying === 'sword'
                ? 'bg-rose-500 text-[color:var(--cs-white)] border-rose-400 scale-95'
                : 'bg-[var(--cs-surface-raised)] text-[var(--cs-text-secondary)] hover:text-rose-600 dark:hover:text-rose-400 border-[var(--cs-border-subtle)] hover:border-rose-500/30'
            }`}
          >
            <Swords className="w-4 h-4" />
            <span>⚔️ ضربه و نبرد شمشیر</span>
          </button>

          <button
            onClick={() => triggerSfx('bell')}
            className={`p-3.5 rounded-2xl border text-xs font-bold flex items-center justify-center gap-2.5 transition-all ${
              sfxPlaying === 'bell'
                ? 'bg-emerald-500 text-black border-emerald-400 scale-95'
                : 'bg-[var(--cs-surface-raised)] text-[var(--cs-text-secondary)] hover:text-emerald-600 dark:hover:text-emerald-400 border-[var(--cs-border-subtle)] hover:border-emerald-500/30'
            }`}
          >
            <Bell className="w-4 h-4" />
            <span>🔔 ناقوس نوبت / زنگ پیروزی</span>
          </button>
        </div>
      </div>

      {/* Playlist Grid */}
      <div className="space-y-4">
        <h3 className="text-lg font-black text-[var(--cs-text)] flex items-center gap-2">
          <Disc className="w-5 h-5 text-violet-600 dark:text-violet-400 animate-spin" style={{ animationDuration: '8s' }} />
          <span>تمام فضاسازی‌ها و تم‌های صوتی شب بازی</span>
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {tracks.map((track) => {
            const isSelected = track.id === currentTrackId;
            return (
              <div
                key={track.id}
                onClick={() => handleSelectTrack(track)}
                className={`rounded-3xl border p-5 cursor-pointer transition-all group space-y-4 ${
                  isSelected
                    ? 'bg-[var(--cs-surface-raised)] border-purple-500 shadow-xl shadow-purple-950/20'
                    : 'bg-[var(--cs-surface)] border-[var(--cs-border-subtle)] hover:border-[var(--cs-border-medium)]'
                }`}
              >
                <div className="flex items-center gap-4">
                  <div className="w-16 h-16 rounded-2xl overflow-hidden bg-black shrink-0 relative">
                    <img src={track.coverImage} alt={track.titleFa} className="w-full h-full object-cover" />
                    {isSelected && isPlaying && (
                      <div className="absolute inset-0 bg-black/60 flex items-center justify-center">
                        <span className="w-3 h-3 rounded-full bg-violet-600 animate-ping" />
                      </div>
                    )}
                  </div>

                  <div className="min-w-0">
                    <span className="text-[10px] font-bold text-purple-600 dark:text-purple-400 block truncate">
                      {track.genre}
                    </span>
                    <h4 className="text-sm font-bold text-[var(--cs-text)] group-hover:text-violet-600 dark:hover:text-violet-400 transition-colors truncate mt-0.5">
                      {track.titleFa}
                    </h4>
                    <span className="text-[11px] text-[var(--cs-text-muted)] mt-1 block">
                      {track.bpm} ضرب در دقیقه
                    </span>
                  </div>
                </div>

                <p className="text-xs text-[var(--cs-text-secondary)] line-clamp-2 leading-relaxed">
                  {track.descriptionFa}
                </p>

                <div className="flex items-center justify-between pt-3 border-t border-[var(--cs-border-subtle)]">
                  <span className="text-[11px] text-[var(--cs-text-muted)] font-mono">
                    {track.bestForGames.slice(0, 2).join('، ')}...
                  </span>

                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleSelectTrack(track);
                      if (!isPlaying) togglePlay();
                    }}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors ${
                      isSelected && isPlaying
                        ? 'bg-gradient-to-r from-violet-600 to-purple-600 text-white'
                        : 'bg-violet-500/10 text-[var(--cs-text-secondary)] hover:text-[var(--cs-text)] hover:bg-violet-500/15'
                    }`}
                  >
                    {isSelected && isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                    <span>{isSelected && isPlaying ? 'توقف' : 'پخش'}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

    </div>
  );
};
