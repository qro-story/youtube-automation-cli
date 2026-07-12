// Stage 3 — TTS · New Run + Audio strip editor

const TTS_SCENES = [
  { n: 1, name: 'Hook',    dur: 8,   gen: 8.2,   delta: '+0.2',  voice: 'ko-KR-Wavenet-D', cost: 0.012, status: 'ok',
    text: '지금부터 5분 안에 알려드리는 정황 5가지를 들으면…' },
  { n: 2, name: 'Intro',   dur: 30,  gen: 31.8,  delta: '+1.8',  voice: 'ko-KR-Wavenet-D', cost: 0.041, status: 'ok',
    text: 'OpenAI 가 GPT-5 출시를 의도적으로 미루는 진짜 이유 — 오늘 그 5가지 정황을…' },
  { n: 3, name: 'Body 1',  dur: 120, gen: 124.4, delta: '+4.4',  voice: 'ko-KR-Wavenet-D', cost: 0.156, status: 'warn',
    text: '첫번째 정황은 Sam Altman 이 4월 인터뷰에서 "우리는 GPT-4 의…' },
  { n: 4, name: 'Body 2',  dur: 180, gen: 178.9, delta: '−1.1',  voice: 'ko-KR-Wavenet-D', cost: 0.231, status: 'ok',
    text: '세번째 정황은 GPU 공급망입니다. NVIDIA H100 의 lead time 이…' },
  { n: 5, name: 'Body 3',  dur: 90,  gen: 92.1,  delta: '+2.1',  voice: 'ko-KR-Wavenet-D', cost: 0.118, status: 'ok',
    text: '마지막 정황은 경쟁 구도입니다. Anthropic 이 Claude 4 를…' },
  { n: 6, name: 'CTA',     dur: 60,  gen: 60.3,  delta: '+0.3',  voice: 'ko-KR-Wavenet-D', cost: 0.078, status: 'ok',
    text: '이 영상이 도움이 되셨다면, 채널 구독으로 응원해주시면 감사하겠습니다…' },
];

// Static seeded waveform — small rng for reproducible bars
function wfBars(seed, count = 80, intensity = 1) {
  const out = [];
  let s = seed;
  for (let i = 0; i < count; i++) {
    s = (s * 9301 + 49297) % 233280;
    const r = s / 233280;
    // envelope-like shape (low at start, climb, high at middle, taper)
    const env = 0.35 + 0.55 * Math.sin((i / count) * Math.PI);
    out.push(Math.max(0.08, Math.min(1, env * (0.4 + r * 0.8) * intensity)));
  }
  return out;
}

const Waveform = ({ seed = 1, color = 'var(--accent-amber)', height = 36, played = 0, count = 80 }) => {
  const bars = React.useMemo(() => wfBars(seed, count), [seed, count]);
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 1.5, height, flex: 1 }}>
      {bars.map((b, i) => {
        const isPlayed = i / bars.length < played;
        return (
          <div key={i} style={{
            flex: 1, height: `${b * 100}%`, minWidth: 1,
            background: isPlayed ? color : (color === 'var(--accent-amber)' ? 'var(--border-strong)' : color + '55'),
            borderRadius: 0.5,
          }}/>
        );
      })}
    </div>
  );
};

const SceneRow = ({ scene, active, playing, onSelect }) => {
  const tone = scene.status === 'warn' ? 'var(--status-warn,#e6a83a)' : 'var(--status-success)';
  return (
    <div
      onClick={onSelect}
      style={{
        display: 'grid',
        gridTemplateColumns: '32px 64px 1fr 90px 70px 28px',
        gap: 12, alignItems: 'center', padding: '10px 14px',
        borderBottom: '1px solid var(--border-hairline)',
        background: active ? 'var(--accent-amber-soft)' : 'transparent',
        position: 'relative', cursor: 'default',
      }}
    >
      {active && <div style={{ position: 'absolute', left: 0, top: 6, bottom: 6, width: 3, background: 'var(--accent-amber)' }}/>}
      <span className="mono muted" style={{ fontSize: 11 }}>#{scene.n}</span>
      <div>
        <div className="display" style={{ fontSize: 13, color: active ? 'var(--text-primary)' : 'var(--text-secondary)' }}>{scene.name}</div>
        <div className="mono" style={{ fontSize: 9, color: 'var(--text-muted)' }}>scene_{String(scene.n).padStart(2, '0')}.mp3</div>
      </div>
      <Waveform seed={scene.n * 7 + 11} count={64} played={active && playing ? 0.42 : (active ? 0.12 : 0)}
        color={active ? 'var(--accent-amber)' : 'var(--text-muted)'} height={28} />
      <span className="mono tabnum" style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
        {scene.gen.toFixed(1)}s <span style={{ color: tone, marginLeft: 4 }}>{scene.delta}</span>
      </span>
      <span className="cost-chip" style={{ justifySelf: 'end' }}>
        <span>${scene.cost.toFixed(3)}</span>
      </span>
      <span style={{ fontSize: 14, color: 'var(--text-muted)', justifySelf: 'center' }}>
        {active && playing ? '⏸' : '▸'}
      </span>
    </div>
  );
};

const Stage3Editor = ({ state = 'complete' }) => {
  const generating = state === 'generating';
  const cache = state === 'cache';
  const error = state === 'voice-error';
  const partial = state === 'partial';
  const [activeIdx, setActiveIdx] = React.useState(2);
  const [playing, setPlaying] = React.useState(false);

  const totalGen = TTS_SCENES.reduce((a, s) => a + s.gen, 0);
  const totalCost = TTS_SCENES.reduce((a, s) => a + s.cost, 0);
  const target = 488;
  const deltaPct = ((totalGen - target) / target) * 100;

  return (
    <main className="col" style={{ flex: 1, minWidth: 0, background: 'var(--bg-base)' }}>
      <div className="panel-header">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div className="panel-title" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span>Stage 3</span>
            <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>·</span>
            <span style={{ fontFamily: 'var(--font-display)', fontWeight: 500, color: 'var(--text-primary)' }}>"GPT-5는 정말 출시될까?"</span>
          </div>
          <div style={{ display: 'flex', gap: 12, alignItems: 'center', fontSize: 12 }}>
            {generating && <span className="badge running"><LED tone="amber" size="sm"/>synthesizing 3/6</span>}
            {cache && <span className="badge cached">{Icon.cache}<span style={{marginLeft:4}}>cached · 4분 전</span></span>}
            {partial && <span className="badge running" style={{ borderColor: 'var(--status-warn,#e6a83a)' }}><LED tone="amber" size="sm" still/>partial · 4 of 6 ok</span>}
            {!generating && !error && (
              <>
                <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <LED tone="amber" size="sm" still />
                  <span className="mono tabnum" style={{ fontSize: 14, color: 'var(--text-primary)' }}>{totalGen.toFixed(1)}s</span>
                  <span className="mono" style={{ color: 'var(--text-muted)' }}>/ {target}s</span>
                  <span className="mono tabnum" style={{ color: 'var(--accent-amber)' }}>{deltaPct >= 0 ? '+' : ''}{deltaPct.toFixed(1)}%</span>
                </span>
                <span style={{ color: 'var(--border-strong)' }}>·</span>
                <span className="cost-chip"><span className="label">voice</span><span>Wavenet‑D</span></span>
                <span className="cost-chip"><span className="label">total</span><span>${totalCost.toFixed(2)}</span></span>
              </>
            )}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          {cache && <button className="btn ghost sm">{Icon.refresh}<span style={{marginLeft:4}}>Re-synth</span></button>}
          {partial && <button className="btn primary sm">{Icon.refresh}<span style={{marginLeft:4}}>Retry failed (2)</span></button>}
          <button className="btn primary" aria-disabled={generating || error}>
            Send to 4 · 5 · 6 {Icon.arrow}<Kbd>⌘↵</Kbd>
          </button>
        </div>
      </div>

      <div style={{ flex: 1, display: 'grid', gridTemplateColumns: '1fr 320px', minHeight: 0 }}>
        {/* Left: scene list */}
        <section style={{ overflow: 'auto', display: 'flex', flexDirection: 'column' }}>
          {error ? (
            <div style={{ padding: 24 }}>
              <div className="card" style={{ borderColor: 'var(--status-error)', background: 'var(--status-error-soft)', padding: 20 }}>
                <div style={{ display: 'flex', gap: 12 }}>
                  <div style={{ width: 6, alignSelf: 'stretch', background: 'var(--status-error)', borderRadius: 1 }}/>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontFamily: 'var(--font-display)', fontWeight: 500, fontSize: 16, marginBottom: 6 }}>VoiceModelUnavailable</div>
                    <div className="mono" style={{ fontSize: 11, color: 'var(--status-error)' }}>google.api_core.exceptions.NotFound: voice "ko-KR-Wavenet-Z" not found</div>
                    <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 10, lineHeight: 1.6 }}>
                      선택하신 voice 가 deprecated 되었거나 region에 없습니다. 4월 1일부로 Wavenet 신규 사용은 Neural2 로 마이그레이션 권장.
                    </div>
                    <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
                      <button className="btn primary sm">Use ko-KR-Neural2-C (recommended)</button>
                      <button className="btn ghost sm">Pick another voice…</button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <>
              <div style={{ padding: '10px 14px', display: 'grid',
                gridTemplateColumns: '32px 64px 1fr 90px 70px 28px', gap: 12,
                fontSize: 10, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 1,
                fontFamily: 'var(--font-display)', fontWeight: 700, background: 'var(--bg-surface)',
                borderBottom: '1px solid var(--border-hairline)' }}>
                <span>#</span>
                <span>scene</span>
                <span>waveform</span>
                <span style={{ textAlign: 'left' }}>generated</span>
                <span style={{ justifySelf: 'end' }}>cost</span>
                <span></span>
              </div>
              {generating ? (
                <>
                  {TTS_SCENES.slice(0, 2).map(s => <SceneRow key={s.n} scene={s} onSelect={() => {}} />)}
                  <div style={{ padding: '14px 14px', display: 'grid', gridTemplateColumns: '32px 64px 1fr 90px 70px 28px', gap: 12, alignItems: 'center', borderBottom: '1px solid var(--border-hairline)', background: 'var(--accent-amber-soft)', position: 'relative' }}>
                    <div style={{ position: 'absolute', left: 0, top: 6, bottom: 6, width: 3, background: 'var(--accent-amber)' }}/>
                    <span className="mono muted" style={{ fontSize: 11 }}>#3</span>
                    <span className="display" style={{ fontSize: 13 }}>Body 1</span>
                    <div className="skel" style={{ height: 6 }}/>
                    <span className="mono" style={{ fontSize: 10, color: 'var(--accent-amber)' }}>
                      <LED tone="amber" size="sm"/> generating…
                    </span>
                    <span className="mono muted" style={{ fontSize: 10, justifySelf: 'end' }}>—</span>
                    <span/>
                  </div>
                  {Array.from({ length: 3 }).map((_, i) => (
                    <div key={i} style={{ padding: '14px 14px', display: 'grid', gridTemplateColumns: '32px 64px 1fr 90px 70px 28px', gap: 12, alignItems: 'center', borderBottom: '1px solid var(--border-hairline)' }}>
                      <span className="mono muted" style={{ fontSize: 11 }}>#{i+4}</span>
                      <div className="skel" style={{ height: 12, width: '70%' }}/>
                      <div className="skel" style={{ height: 4 }}/>
                      <span className="mono muted" style={{ fontSize: 10 }}>queued</span>
                      <span/>
                      <span/>
                    </div>
                  ))}
                </>
              ) : partial ? (
                <>
                  {TTS_SCENES.slice(0, 4).map(s => (
                    <SceneRow key={s.n} scene={s} active={s.n === activeIdx + 1} playing={playing} onSelect={() => { setActiveIdx(s.n - 1); setPlaying(true); }} />
                  ))}
                  {[5, 6].map(n => (
                    <div key={n} style={{ padding: '12px 14px', display: 'grid', gridTemplateColumns: '32px 64px 1fr 90px 70px 28px', gap: 12, alignItems: 'center', borderBottom: '1px solid var(--border-hairline)', background: 'var(--status-error-soft)' }}>
                      <span className="mono" style={{ fontSize: 11, color: 'var(--status-error)' }}>#{n}</span>
                      <span className="display" style={{ fontSize: 13, color: 'var(--text-secondary)' }}>{n === 5 ? 'Body 3' : 'CTA'}</span>
                      <span className="mono" style={{ fontSize: 10, color: 'var(--status-error)', display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span>✕</span> RateLimitError · retry-after 12s
                      </span>
                      <span/>
                      <span/>
                      <span style={{ fontSize: 12, color: 'var(--accent-amber)', justifySelf: 'center', cursor: 'default' }}>↻</span>
                    </div>
                  ))}
                </>
              ) : (
                TTS_SCENES.map(s => (
                  <SceneRow key={s.n} scene={s} active={s.n === activeIdx + 1} playing={playing} onSelect={() => { setActiveIdx(s.n - 1); setPlaying(true); }} />
                ))
              )}
            </>
          )}
        </section>

        {/* Right inspector */}
        <aside style={{ borderLeft: '1px solid var(--border-hairline)', background: 'var(--bg-surface)', padding: 18, overflow: 'auto' }}>
          {!error && (
            <>
              <div className="rail-title">Inspector · Scene #{activeIdx + 1}</div>
              <div style={{ marginTop: 12, padding: 14, background: 'var(--bg-base)', border: '1px solid var(--border-hairline)', borderRadius: 4 }}>
                <Waveform seed={(activeIdx + 1) * 7 + 11} color="var(--accent-amber)"
                  played={playing ? 0.42 : 0.12} height={56} count={120} />
                <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8, fontFamily: 'var(--font-mono)', fontSize: 10, color: 'var(--text-muted)' }}>
                  <span className="tabnum">00:{Math.floor(TTS_SCENES[activeIdx].gen * 0.42).toString().padStart(2,'0')}</span>
                  <span className="tabnum">00:{Math.floor(TTS_SCENES[activeIdx].gen).toString().padStart(2,'0')}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'center', gap: 12, marginTop: 10 }}>
                  <button className="btn icon">⏮</button>
                  <button className="btn primary sm" onClick={() => setPlaying(p => !p)}>{playing ? '⏸ Pause' : '▶ Play'}</button>
                  <button className="btn icon">⏭</button>
                </div>
              </div>

              <div style={{ marginTop: 18 }}>
                <div className="field-label">Voice</div>
                <div className="select" style={{ width: '100%', justifyContent: 'space-between' }}>
                  <span className="mono" style={{ fontSize: 12 }}>{TTS_SCENES[activeIdx].voice}</span>
                  <span className="mono muted" style={{ fontSize: 10 }}>kr · neural · ▾</span>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 14 }}>
                <div>
                  <div className="field-label">Speed <span className="mono muted">--rate</span></div>
                  <div className="mono" style={{ fontSize: 13, color: 'var(--text-primary)' }}>1.05x</div>
                </div>
                <div>
                  <div className="field-label">Pitch <span className="mono muted">--pitch</span></div>
                  <div className="mono" style={{ fontSize: 13, color: 'var(--text-primary)' }}>−1.0 st</div>
                </div>
              </div>

              <div style={{ marginTop: 18 }}>
                <div className="field-label">Source text</div>
                <div style={{ padding: 10, background: 'var(--bg-base)', borderLeft: '2px solid var(--accent-amber-dim)', fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.6, fontStyle: 'italic' }}>
                  {TTS_SCENES[activeIdx].text}
                </div>
              </div>

              <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid var(--border-hairline)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, fontFamily: 'var(--font-mono)' }}>
                  <span style={{ color: 'var(--text-muted)' }}>generated</span>
                  <span className="tabnum" style={{ color: 'var(--text-primary)' }}>{TTS_SCENES[activeIdx].gen.toFixed(2)}s</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, fontFamily: 'var(--font-mono)', marginTop: 4 }}>
                  <span style={{ color: 'var(--text-muted)' }}>chars</span>
                  <span className="tabnum" style={{ color: 'var(--text-primary)' }}>1,284</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, fontFamily: 'var(--font-mono)', marginTop: 4 }}>
                  <span style={{ color: 'var(--text-muted)' }}>cost</span>
                  <span className="tabnum" style={{ color: 'var(--accent-amber)' }}>${TTS_SCENES[activeIdx].cost.toFixed(3)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, fontFamily: 'var(--font-mono)', marginTop: 4 }}>
                  <span style={{ color: 'var(--text-muted)' }}>file</span>
                  <span style={{ color: 'var(--text-secondary)' }}>scene_{String(activeIdx + 1).padStart(2,'0')}.mp3</span>
                </div>
              </div>
            </>
          )}
        </aside>
      </div>

      <div style={{ padding: '12px 20px', borderTop: '1px solid var(--border-hairline)', background: 'var(--bg-surface)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn ghost sm">Open audio/ folder</button>
          <button className="btn ghost sm">Concat preview</button>
        </div>
        <div className="mono muted" style={{ fontSize: 11 }}>
          6 mp3 · 44.1kHz · 128kbps · 7.1MB total
        </div>
      </div>
    </main>
  );
};

const Stage3NewRun = () => (
  <div className="sheet" style={{ width: 540 }}>
    <div className="sheet-header">
      <div className="sheet-title">
        <button className="btn icon">{Icon.back}</button>
        <span>New Run</span>
        <span className="crumb mono">· Stage 3 · tts</span>
      </div>
      <button className="btn primary">Run<Kbd>⌘↵</Kbd></button>
    </div>
    <div className="sheet-body">
      <div>
        <label className="field-label">Source <span className="cli">script_md_path</span></label>
        <div className="select" style={{ width: '100%' }}>
          <span style={{ display: 'flex', gap: 8, alignItems: 'baseline', flex: 1 }}>
            <span className="mono" style={{ fontSize: 12 }}>oneshot.md</span>
            <span className="cost-chip"><span className="label">scenes</span><span>6</span></span>
            <span className="cost-chip"><span className="label">target</span><span>488s</span></span>
          </span>
        </div>
      </div>

      <div>
        <label className="field-label">Voice <span className="cli">--voice</span></label>
        <div className="select" style={{ width: '100%', justifyContent: 'space-between' }}>
          <span style={{ display: 'flex', gap: 10, alignItems: 'baseline' }}>
            <span className="mono" style={{ fontSize: 12 }}>ko-KR-Wavenet-D</span>
            <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>·</span>
            <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>male · neutral</span>
          </span>
          <Waveform seed={42} color="var(--accent-amber-dim)" height={20} count={28}/>
        </div>
        <div className="field-help">2 voices favorited · <span className="mono">⌘O</span> for full catalog</div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
        <div>
          <label className="field-label">Speed <span className="cli">--rate</span></label>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span className="mono muted" style={{ fontSize: 10 }}>0.5</span>
            <div style={{ flex: 1, height: 4, background: 'var(--bg-base)', borderRadius: 2, position: 'relative' }}>
              <div style={{ width: '55%', height: '100%', background: 'var(--accent-amber)', borderRadius: 2 }}/>
              <div style={{ position: 'absolute', left: '55%', top: -3, width: 10, height: 10, borderRadius: '50%', background: 'var(--accent-amber)', transform: 'translateX(-50%)' }}/>
            </div>
            <span className="mono tabnum" style={{ fontSize: 11, color: 'var(--accent-amber)' }}>1.05x</span>
          </div>
        </div>
        <div>
          <label className="field-label">Pitch <span className="cli">--pitch</span></label>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span className="mono muted" style={{ fontSize: 10 }}>−5</span>
            <div style={{ flex: 1, height: 4, background: 'var(--bg-base)', borderRadius: 2, position: 'relative' }}>
              <div style={{ width: '40%', height: '100%', background: 'var(--accent-amber)', borderRadius: 2 }}/>
              <div style={{ position: 'absolute', left: '40%', top: -3, width: 10, height: 10, borderRadius: '50%', background: 'var(--accent-amber)', transform: 'translateX(-50%)' }}/>
            </div>
            <span className="mono tabnum" style={{ fontSize: 11, color: 'var(--accent-amber)' }}>−1.0</span>
          </div>
        </div>
      </div>

      <div>
        <label className="field-label">Per-scene overrides <span className="cli">--per-scene-config</span></label>
        <div className="checkbox"><span className="box"/><span>Enable scene-level voice/speed overrides</span></div>
        <div className="field-help">Hook 씬에만 살짝 빠른 페이스 적용 등 fine-grain 제어</div>
      </div>

      <div>
        <label className="field-label">Concurrency <span className="cli">--concurrent</span></label>
        <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
          {[1, 2, 4, 6].map((n, i) => (
            <span key={n} className={`badge ${i === 1 ? 'running' : ''}`} style={{ cursor: 'default' }}>
              {n} {i === 1 && <span className="mono muted" style={{ fontSize: 9, marginLeft: 4 }}>default</span>}
            </span>
          ))}
        </div>
      </div>
    </div>
    <div className="sheet-footer">
      <span>Estimated: 6 TTS calls · ~$0.64 · ~45s</span>
      <span className="row gap-3">
        <span>chars</span>
        <span className="mono" style={{ color: 'var(--text-secondary)' }}>7,824</span>
      </span>
    </div>
  </div>
);

Object.assign(window, { Stage3Editor, Stage3NewRun, Waveform, wfBars });
