// Stage 4 — Storyboarder · New Run + Shot card grid

const SHOTS = [
  { n: 1, scene: 1, scn: 'Hook', dur: 8,
    shot: 'Close-up — GPT-5 logo on dark background, faint red X overlay glitching in.',
    camera: 'static · macro', mood: 'tension · cold blue',
    prompt: 'cinematic close-up of stylized GPT-5 wordmark on matte black background, faint red prohibition sign glitching, volumetric haze, 35mm, shallow depth of field, dramatic key light',
    neg: 'photorealistic faces, watermark, text artifacts',
    ref: 'r1', tokens: 47 },
  { n: 2, scene: 2, scn: 'Intro', dur: 14,
    shot: 'Mid-shot collage — Sam Altman silhouette + AI news ticker overlay scrolling.',
    camera: 'slow zoom-in (24fr)', mood: 'investigative · amber accent',
    prompt: 'editorial collage of CEO silhouette over neon news ticker, layered glassy panels, holographic data charts, deep navy + amber accent, magazine cinematography, depth haze',
    neg: 'recognizable real person likeness, branded logos',
    ref: 'r3', tokens: 41 },
  { n: 3, scene: 2, scn: 'Intro', dur: 16,
    shot: 'Wide — Sundar Pichai keynote stage, dimmed crowd, Gemini banner soft-blurred.',
    camera: 'pan right 20°', mood: 'corporate scale',
    prompt: 'cinematic wide of empty tech keynote stage, dim auditorium, abstract Gemini-style banner soft-blurred, volumetric stage lights, anamorphic lens flare',
    neg: 'real-world brand replicas, logos',
    ref: 'r2', tokens: 38 },
  { n: 4, scene: 3, scn: 'Body 1', dur: 30,
    shot: 'Pull-out — internal Slack-like chat window glow on dev workstation, screen reflected on glasses.',
    camera: 'dolly out 1.2m', mood: 'leak · clandestine',
    prompt: 'over-the-shoulder of developer at dual-monitor workstation, generic chat UI glow, blue-shifted reflection on glasses, midnight office, single warm desk lamp',
    neg: 'real product UIs, identifiable brands',
    ref: 'r4', tokens: 44 },
  { n: 5, scene: 3, scn: 'Body 1', dur: 30,
    shot: 'Insert — Sam Altman quote pull-out, kinetic typography over desaturated press footage.',
    camera: 'static + kinetic type', mood: 'editorial',
    prompt: 'kinetic typography card with bold sans-serif quote, desaturated background news footage, 16:9, broadcast lower-third style, paper-grain texture',
    neg: 'real photos of real people',
    ref: 'r5', tokens: 36 },
  { n: 6, scene: 4, scn: 'Body 2', dur: 60,
    shot: 'Diagram — animated GPU supply-chain map, NVIDIA H100 → server rack → cloud nodes.',
    camera: 'orbit · 8s loop', mood: 'data-viz · technical',
    prompt: 'isometric infographic of GPU supply chain, glowing chip silhouettes, fiber lines arcing across globe, cool teal palette, blueprint feel, animated data nodes',
    neg: 'photorealism, real product trademarks',
    ref: 'r1', tokens: 42 },
  { n: 7, scene: 4, scn: 'Body 2', dur: 60,
    shot: 'Chart — animated bar chart of NVIDIA H100 lead-times, growing left-to-right.',
    camera: 'static · animated chart', mood: 'data-driven',
    prompt: 'minimalist animated bar chart on dark canvas, amber bars climbing, faint grid lines, broadcast graphics quality, subtle film grain',
    neg: 'photo elements, branding',
    ref: 'r5', tokens: 31 },
  { n: 8, scene: 5, scn: 'Body 3', dur: 45,
    shot: 'Triptych — Anthropic, Google, OpenAI logos as abstract sigils, side-by-side glow.',
    camera: 'rack focus across 3 panels', mood: 'competitive',
    prompt: 'three abstract sigil-like emblems on dark backdrop, side-by-side, atmospheric haze, rack-focus shifting between them, no real logos, cinematic',
    neg: 'actual brand logos, copyrighted marks',
    ref: 'r3', tokens: 39, status: 'safety-flag' },
  { n: 9, scene: 6, scn: 'CTA', dur: 30,
    shot: 'Outro — channel logo lock-up, subscribe button pulse animation.',
    camera: 'static + pulse', mood: 'warm · inviting',
    prompt: 'minimalist channel-style outro card, soft amber glow, abstract subscribe icon pulsing, warm bokeh background, broadcast quality',
    neg: 'real YouTube UI replication',
    ref: 'r2', tokens: 34 },
];

const REFS = [
  { id: 'r1', label: 'cinematic-cold',   color: '#243a52', tone: 'cold' },
  { id: 'r2', label: 'warm-editorial',   color: '#5a3b29', tone: 'warm' },
  { id: 'r3', label: 'editorial-collage',color: '#3a2e4a', tone: 'mixed' },
  { id: 'r4', label: 'noir-clandestine', color: '#1c1816', tone: 'cold' },
  { id: 'r5', label: 'data-viz-bright',  color: '#1f3d3a', tone: 'cold' },
];

// Static seeded pseudo-illustration for shot frame — not photorealistic;
// abstract layered shapes hinting composition.
const ShotIllustration = ({ shot }) => {
  const ref = REFS.find(r => r.id === shot.ref) || REFS[0];
  // Seed-based positions
  const seed = shot.n * 17;
  const r = (k) => ((seed * (k+1) * 9301 + 49297) % 233280) / 233280;
  return (
    <div style={{
      position: 'relative', width: '100%', aspectRatio: '16/9',
      background: `linear-gradient(135deg, ${ref.color}, ${ref.color}aa 50%, #0c0a08)`,
      overflow: 'hidden', borderRadius: 2,
    }}>
      {/* film grain */}
      <div style={{ position: 'absolute', inset: 0, opacity: 0.18,
        backgroundImage: 'radial-gradient(rgba(255,255,255,0.4) 1px, transparent 1px)',
        backgroundSize: '3px 3px' }}/>
      {/* main subject silhouette */}
      <div style={{
        position: 'absolute',
        left: `${20 + r(1) * 40}%`, top: `${15 + r(2) * 35}%`,
        width: `${30 + r(3) * 35}%`, height: `${30 + r(4) * 40}%`,
        background: 'rgba(0,0,0,0.55)', borderRadius: r(5) > 0.5 ? '50%' : 4,
        boxShadow: `inset 0 0 ${20 + r(6) * 30}px rgba(${shot.ref === 'r2' ? '230,168,58' : '120,180,220'},0.45)`,
      }}/>
      {/* secondary highlight */}
      <div style={{
        position: 'absolute',
        right: `${10 + r(7) * 20}%`, bottom: `${10 + r(8) * 20}%`,
        width: 50, height: 50, borderRadius: '50%',
        background: `radial-gradient(circle, ${ref.color === '#5a3b29' ? '#e6a83a' : '#5dd39e'}55, transparent 70%)`,
        filter: 'blur(6px)',
      }}/>
      {/* horizon line */}
      <div style={{ position: 'absolute', left: 0, right: 0, top: '62%', height: 1, background: 'rgba(255,255,255,0.18)' }}/>
      {/* letterbox */}
      <div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: '8%', background: '#000' }}/>
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: '8%', background: '#000' }}/>
      {/* shot label */}
      <div style={{ position: 'absolute', top: 6, left: 8, fontFamily: 'var(--font-mono)', fontSize: 9, color: 'rgba(255,255,255,0.7)', display: 'flex', gap: 6 }}>
        <span>SHOT {String(shot.n).padStart(2, '0')}</span>
        <span style={{ color: 'rgba(255,255,255,0.4)' }}>·</span>
        <span>{shot.dur}s</span>
      </div>
      <div style={{ position: 'absolute', bottom: 6, right: 8, fontFamily: 'var(--font-mono)', fontSize: 9, color: 'rgba(255,255,255,0.5)' }}>
        {shot.camera.split('·')[0].trim()}
      </div>
      {/* timecode rule of thirds */}
      <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', backgroundImage: 'linear-gradient(to right, transparent 33%, rgba(255,255,255,0.06) 33%, rgba(255,255,255,0.06) 33.2%, transparent 33.2%, transparent 66%, rgba(255,255,255,0.06) 66%, rgba(255,255,255,0.06) 66.2%, transparent 66.2%), linear-gradient(to bottom, transparent 33%, rgba(255,255,255,0.06) 33%, rgba(255,255,255,0.06) 33.2%, transparent 33.2%, transparent 66%, rgba(255,255,255,0.06) 66%, rgba(255,255,255,0.06) 66.2%, transparent 66.2%)' }}/>
    </div>
  );
};

const ShotCard = ({ shot, loading }) => (
  <div className="card" style={{ padding: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
    {loading ? (
      <>
        <div className="skel" style={{ width: '100%', aspectRatio: '16/9', borderRadius: 0 }}/>
        <div style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div className="skel" style={{ height: 10, width: '40%' }}/>
          <div className="skel" style={{ height: 12 }}/>
          <div className="skel" style={{ height: 12, width: '70%' }}/>
        </div>
      </>
    ) : (
      <>
        <ShotIllustration shot={shot} />
        <div style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
            <span className="mono" style={{ fontSize: 10, color: 'var(--text-muted)' }}>
              scene #{shot.scene} · <span style={{ color: 'var(--text-secondary)' }}>{shot.scn}</span>
            </span>
            <span style={{ display: 'flex', gap: 6, alignItems: 'baseline' }}>
              {shot.status === 'safety-flag' && <span style={{ fontSize: 10, color: 'var(--status-warn,#e6a83a)' }}>⚠ flagged</span>}
              <span className="mono tabnum" style={{ fontSize: 10, color: 'var(--accent-amber)' }}>{shot.dur}s</span>
            </span>
          </div>
          <div className="display" style={{ fontSize: 13, color: 'var(--text-primary)', lineHeight: 1.5, textWrap: 'pretty', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
            {shot.shot}
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <span className="cost-chip" style={{ fontSize: 10 }}><span className="label">cam</span><span>{shot.camera.split('·')[0].trim()}</span></span>
            <span className="cost-chip" style={{ fontSize: 10 }}><span className="label">ref</span><span>{shot.ref}</span></span>
            <span className="cost-chip" style={{ fontSize: 10, marginLeft: 'auto' }}><span className="label">tok</span><span>{shot.tokens}</span></span>
          </div>
        </div>
      </>
    )}
  </div>
);

const Stage4Editor = ({ state = 'complete' }) => {
  const generating = state === 'generating';
  const cache = state === 'cache';
  const safety = state === 'safety';
  const error = state === 'error';

  const totalShots = SHOTS.length;
  const totalDur = SHOTS.reduce((a, s) => a + s.dur, 0);
  const totalTokens = SHOTS.reduce((a, s) => a + s.tokens, 0);

  const flaggedShot = SHOTS.find(s => s.status === 'safety-flag');

  return (
    <main className="col" style={{ flex: 1, minWidth: 0, background: 'var(--bg-base)' }}>
      <div className="panel-header">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div className="panel-title" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span>Stage 4</span>
            <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>·</span>
            <span style={{ fontFamily: 'var(--font-display)', fontWeight: 500, color: 'var(--text-primary)' }}>"GPT-5는 정말 출시될까?"</span>
          </div>
          <div style={{ display: 'flex', gap: 12, alignItems: 'center', fontSize: 12 }}>
            {generating && <span className="badge running"><LED tone="amber" size="sm"/>storyboarding · 4 / 9</span>}
            {cache && <span className="badge cached">{Icon.cache}<span style={{marginLeft:4}}>cached · 3분 전</span></span>}
            {safety && <span className="badge running" style={{ borderColor: 'var(--status-warn,#e6a83a)' }}><LED tone="amber" size="sm" still/>1 shot flagged · review</span>}
            {!generating && !error && (
              <>
                <span className="cost-chip"><span className="label">shots</span><span>{totalShots}</span></span>
                <span className="cost-chip"><span className="label">total</span><span className="tabnum">{totalDur}s</span></span>
                <span className="cost-chip"><span className="label">tokens</span><span className="tabnum">{totalTokens}</span></span>
                <span style={{ color: 'var(--border-strong)' }}>·</span>
                <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <span className="mono muted" style={{ fontSize: 10 }}>refs</span>
                  {REFS.map(r => (
                    <span key={r.id} title={r.label} style={{
                      width: 18, height: 12, borderRadius: 1, background: r.color,
                      border: '1px solid var(--border-strong)', display: 'inline-block',
                    }}/>
                  ))}
                </span>
              </>
            )}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          {cache && <button className="btn ghost sm">{Icon.refresh}<span style={{marginLeft:4}}>Re-board</span></button>}
          {safety && <button className="btn ghost sm" style={{ color: 'var(--status-warn,#e6a83a)' }}>Resolve flag</button>}
          <button className="btn primary" aria-disabled={generating || error || safety}>
            Send to 5 · Imager {Icon.arrow}<Kbd>⌘↵</Kbd>
          </button>
        </div>
      </div>

      {/* Scene scrubber strip */}
      {!error && (
        <div style={{ padding: '10px 18px', borderBottom: '1px solid var(--border-hairline)', background: 'var(--bg-surface)', display: 'flex', alignItems: 'center', gap: 10 }}>
          <span className="rail-title" style={{ flexShrink: 0 }}>Scenes</span>
          <div style={{ flex: 1, display: 'flex', gap: 4, alignItems: 'stretch', height: 28 }}>
            {[1,2,3,4,5,6].map(sn => {
              const sceneShots = SHOTS.filter(s => s.scene === sn);
              const sDur = sceneShots.reduce((a, s) => a + s.dur, 0);
              return (
                <div key={sn} style={{ flex: sDur, display: 'flex', gap: 2, position: 'relative' }}>
                  {sceneShots.map((sh, i) => (
                    <div key={i} style={{
                      flex: sh.dur, background: sh.status === 'safety-flag' ? 'var(--status-warn,#e6a83a)' : `${REFS.find(r => r.id === sh.ref)?.color}cc`,
                      borderTop: '2px solid ' + (sn === 3 ? 'var(--accent-amber)' : 'transparent'),
                      borderRadius: 2, position: 'relative',
                    }}>
                      <span style={{ position: 'absolute', top: 2, left: 4, fontFamily: 'var(--font-mono)', fontSize: 9, color: 'rgba(255,255,255,0.7)' }}>{sh.n}</span>
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
          <span className="mono muted" style={{ fontSize: 10, flexShrink: 0 }}>{totalDur}s</span>
        </div>
      )}

      {/* Body */}
      <div style={{ flex: 1, overflow: 'auto', padding: 18, position: 'relative' }}>
        {generating && <div className="scanline" style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}/>}
        {error ? (
          <div className="card" style={{ borderColor: 'var(--status-error)', background: 'var(--status-error-soft)', padding: 20, maxWidth: 720 }}>
            <div style={{ display: 'flex', gap: 12 }}>
              <div style={{ width: 6, alignSelf: 'stretch', background: 'var(--status-error)', borderRadius: 1 }}/>
              <div style={{ flex: 1 }}>
                <div style={{ fontFamily: 'var(--font-display)', fontWeight: 500, fontSize: 16, marginBottom: 6 }}>StoryboardSchemaError</div>
                <div className="mono" style={{ fontSize: 11, color: 'var(--status-error)' }}>jsonschema.ValidationError: shot[5].dur (60) exceeds scene[4].dur budget (60 / 180 used)</div>
                <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 10, lineHeight: 1.6 }}>
                  Shot 6 의 duration 이 scene 4 의 남은 예산을 초과합니다. Claude 가 budget tracker 를 놓쳤어요.
                </div>
                <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
                  <button className="btn primary sm">{Icon.refresh} Retry with stricter prompt</button>
                  <button className="btn ghost sm">Edit shot 6 manually</button>
                </div>
              </div>
            </div>
          </div>
        ) : safety ? (
          <>
            <div className="card" style={{ borderColor: 'var(--status-warn,#e6a83a)', background: 'rgba(230,168,58,0.06)', padding: 16, marginBottom: 18 }}>
              <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                <div style={{ width: 4, alignSelf: 'stretch', background: 'var(--status-warn,#e6a83a)' }}/>
                <div style={{ flex: 1 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                    <span style={{ fontFamily: 'var(--font-display)', fontWeight: 500, fontSize: 14 }}>Shot 8 — content policy review</span>
                    <span className="mono" style={{ fontSize: 10, color: 'var(--status-warn,#e6a83a)' }}>policy.brand_logos</span>
                  </div>
                  <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 6, lineHeight: 1.6 }}>
                    프롬프트에 brand sigil 이 언급됨 → 이미지 모델이 실제 로고를 생성할 위험. 자동 마이그레이션 가능.
                  </div>
                  <div style={{ marginTop: 10, padding: 10, background: 'var(--bg-base)', borderRadius: 4, fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--text-secondary)' }}>
                    "{flaggedShot?.prompt.slice(0, 120)}…"
                  </div>
                  <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                    <button className="btn primary sm">Apply rewrite</button>
                    <button className="btn ghost sm">Edit prompt…</button>
                    <button className="btn ghost sm">Skip & accept risk</button>
                  </div>
                </div>
              </div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 14 }}>
              {SHOTS.map(s => <ShotCard key={s.n} shot={s} />)}
            </div>
          </>
        ) : generating ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 14 }}>
            {SHOTS.slice(0, 4).map(s => <ShotCard key={s.n} shot={s} />)}
            {Array.from({ length: 5 }).map((_, i) => <ShotCard key={i} shot={{n: i+5}} loading />)}
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 14 }}>
            {SHOTS.map(s => <ShotCard key={s.n} shot={s} />)}
          </div>
        )}
      </div>

      <div style={{ padding: '12px 20px', borderTop: '1px solid var(--border-hairline)', background: 'var(--bg-surface)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn ghost sm">View storyboard.json</button>
          <button className="btn ghost sm">View prompts.md</button>
        </div>
        <div className="mono muted" style={{ fontSize: 11 }}>9 shots · 6 scenes · {totalTokens} prompt tokens</div>
      </div>
    </main>
  );
};

const Stage4NewRun = () => (
  <div className="sheet" style={{ width: 580 }}>
    <div className="sheet-header">
      <div className="sheet-title">
        <button className="btn icon">{Icon.back}</button>
        <span>New Run</span>
        <span className="crumb mono">· Stage 4 · storyboarder</span>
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
            <span className="cost-chip"><span className="label">total</span><span>488s</span></span>
          </span>
        </div>
      </div>

      <div>
        <label className="field-label">Shots per minute <span className="cli">--shots-per-min</span></label>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginTop: 4 }}>
          <span className="mono muted" style={{ fontSize: 10 }}>0.5</span>
          <div style={{ flex: 1, height: 4, background: 'var(--bg-base)', borderRadius: 2, position: 'relative' }}>
            <div style={{ width: '40%', height: '100%', background: 'var(--accent-amber)', borderRadius: 2 }}/>
            <div style={{ position: 'absolute', left: '40%', top: -3, width: 10, height: 10, borderRadius: '50%', background: 'var(--accent-amber)', transform: 'translateX(-50%)' }}/>
          </div>
          <span className="mono muted" style={{ fontSize: 10 }}>3</span>
          <span className="mono tabnum" style={{ fontSize: 13, color: 'var(--accent-amber)', minWidth: 40 }}>1.1</span>
        </div>
        <div className="field-help">≈ 9 shots for 488s 스크립트. Hook 은 auto-densify (+1 shot).</div>
      </div>

      <div>
        <label className="field-label">Reference style <span className="cli">--ref-pack</span></label>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
          {REFS.map((r, i) => (
            <div key={r.id} style={{
              border: i === 0 ? '2px solid var(--accent-amber)' : '1px solid var(--border-strong)',
              borderRadius: 4, padding: 4, display: 'flex', alignItems: 'center', gap: 6, cursor: 'default',
              background: i === 0 ? 'var(--accent-amber-soft)' : 'var(--bg-base)',
            }}>
              <div style={{ width: 28, height: 18, background: r.color, borderRadius: 1 }}/>
              <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>{r.label}</span>
            </div>
          ))}
        </div>
        <div className="field-help">Multi-pack 가능. 첫 ref 가 default 무드.</div>
      </div>

      <div>
        <label className="field-label">Aspect <span className="cli">--aspect</span></label>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div className="radio on"><span className="dot"/><span>16:9 <span className="mono muted" style={{ fontSize: 11 }}>landscape (default)</span></span></div>
          <div className="radio"><span className="dot"/><span>9:16 <span className="mono muted" style={{ fontSize: 11 }}>shorts / vertical</span></span></div>
          <div className="radio"><span className="dot"/><span>1:1 <span className="mono muted" style={{ fontSize: 11 }}>square</span></span></div>
        </div>
      </div>

      <div>
        <label className="field-label">Safety <span className="cli">--safety</span></label>
        <div className="checkbox checked"><span className="box"/><span>Auto-flag brand-logo / real-person prompts</span></div>
        <div className="checkbox checked"><span className="box"/><span>Append negative prompt boilerplate</span></div>
      </div>
    </div>
    <div className="sheet-footer">
      <span>Estimated: 1 Claude call · ~$0.06 · ~30s</span>
      <span className="mono muted">9 shots planned</span>
    </div>
  </div>
);

Object.assign(window, { Stage4Editor, Stage4NewRun, ShotCard, ShotIllustration, REFS, SHOTS });
