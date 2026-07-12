// Stage 6 — Editor · timeline + render queue

const TRACKS = [
  // Video / image track
  { kind: 'V1', label: 'Stills', color: '#5dd39e', clips: [
    { n: 1, ref: 'r1', tone: '#243a52', start: 0,    dur: 8,   label: 'shot 1 · Hook' },
    { n: 2, ref: 'r3', tone: '#3a2e4a', start: 8,    dur: 14,  label: 'shot 2 · Intro A' },
    { n: 3, ref: 'r2', tone: '#5a3b29', start: 22,   dur: 16,  label: 'shot 3 · Intro B' },
    { n: 4, ref: 'r4', tone: '#1c1816', start: 38,   dur: 30,  label: 'shot 4 · Body 1A' },
    { n: 5, ref: 'r5', tone: '#1f3d3a', start: 68,   dur: 30,  label: 'shot 5 · Body 1B' },
    { n: 6, ref: 'r1', tone: '#243a52', start: 98,   dur: 60,  label: 'shot 6 · Body 2A' },
    { n: 7, ref: 'r5', tone: '#1f3d3a', start: 158,  dur: 60,  label: 'shot 7 · Body 2B' },
    { n: 8, ref: 'r3', tone: '#3a2e4a', start: 218,  dur: 45,  label: 'shot 8 · Body 3' },
    { n: 9, ref: 'r2', tone: '#5a3b29', start: 263,  dur: 30,  label: 'shot 9 · CTA' },
  ]},
  // Caption track
  { kind: 'CC', label: 'Captions', color: '#7aa2f7', clips: [
    { n: 1, start: 0,    dur: 8,    label: '한국어' },
    { n: 2, start: 8,    dur: 60,   label: '한국어' },
    { n: 3, start: 68,   dur: 70,   label: '한국어' },
    { n: 4, start: 138,  dur: 80,   label: '한국어' },
    { n: 5, start: 218,  dur: 75,   label: '한국어' },
  ]},
  // Audio track (TTS)
  { kind: 'A1', label: 'Narration', color: '#e6a83a', clips: [
    { n: 1, start: 0,    dur: 8.2,   label: 'scene_01.mp3', wave: true },
    { n: 2, start: 8.2,  dur: 31.8,  label: 'scene_02.mp3', wave: true },
    { n: 3, start: 40,   dur: 124.4, label: 'scene_03.mp3', wave: true },
    { n: 4, start: 164.4,dur: 178.9, label: 'scene_04.mp3', wave: true },
    { n: 5, start: 343.3,dur: 92.1,  label: 'scene_05.mp3', wave: true },
    { n: 6, start: 435.4,dur: 60.3,  label: 'scene_06.mp3', wave: true },
  ]},
  // Music bed
  { kind: 'A2', label: 'Music bed', color: '#c397ff', clips: [
    { n: 1, start: 0,   dur: 488,  label: 'cinematic_pad_loop · -18 dB', wave: true, ducked: true },
  ]},
];

const TimelineRuler = ({ duration, scale, playhead }) => (
  <div style={{ position: 'relative', height: 22, borderBottom: '1px solid var(--border-hairline)', background: 'var(--bg-surface)' }}>
    {Array.from({ length: Math.ceil(duration / 30) + 1 }).map((_, i) => {
      const t = i * 30;
      return (
        <div key={i} style={{ position: 'absolute', left: t * scale, top: 0, height: '100%', borderLeft: '1px solid var(--border-hairline)' }}>
          <span style={{ position: 'absolute', left: 4, top: 4, fontFamily: 'var(--font-mono)', fontSize: 9, color: 'var(--text-muted)' }}>
            {Math.floor(t/60)}:{(t%60).toString().padStart(2,'0')}
          </span>
        </div>
      );
    })}
    <div style={{ position: 'absolute', left: playhead * scale, top: 0, bottom: -1000, width: 1, background: 'var(--accent-amber)', zIndex: 10, pointerEvents: 'none' }}>
      <div style={{ position: 'absolute', left: -5, top: 0, width: 10, height: 8, background: 'var(--accent-amber)', clipPath: 'polygon(0 0, 100% 0, 50% 100%)' }}/>
    </div>
  </div>
);

const Clip = ({ clip, scale, color, kind, selected }) => {
  if (kind === 'V1') {
    const r = (k) => (((clip.n * 9301 * (k+1)) + 49297) % 233280) / 233280;
    return (
      <div style={{
        position: 'absolute', left: clip.start * scale, width: clip.dur * scale - 1,
        top: 4, bottom: 4, borderRadius: 2, overflow: 'hidden', cursor: 'default',
        background: `linear-gradient(135deg, ${clip.tone}, ${clip.tone}aa, #0c0a08)`,
        border: selected ? '1px solid var(--accent-amber)' : '1px solid rgba(255,255,255,0.08)',
        boxShadow: selected ? '0 0 0 2px var(--accent-amber-soft)' : 'none',
      }}>
        <div style={{ position: 'absolute', left: `${15 + r(1) * 50}%`, top: `${15 + r(2) * 35}%`, width: `${20 + r(3) * 30}%`, height: `${30 + r(4) * 30}%`, background: 'rgba(0,0,0,0.5)', borderRadius: r(5) > 0.5 ? '50%' : 2 }}/>
        <div style={{ position: 'absolute', top: 3, left: 5, fontFamily: 'var(--font-mono)', fontSize: 9, color: 'rgba(255,255,255,0.85)' }}>
          shot {String(clip.n).padStart(2, '0')}
        </div>
        <div style={{ position: 'absolute', bottom: 3, right: 5, fontFamily: 'var(--font-mono)', fontSize: 9, color: 'rgba(255,255,255,0.5)' }}>
          {clip.dur}s
        </div>
      </div>
    );
  }
  if (kind === 'CC') {
    return (
      <div style={{
        position: 'absolute', left: clip.start * scale, width: clip.dur * scale - 1,
        top: 6, bottom: 6, borderRadius: 2, background: color + '22',
        border: `1px solid ${color}66`, display: 'flex', alignItems: 'center', padding: '0 6px',
        fontFamily: 'var(--font-mono)', fontSize: 10, color: color, overflow: 'hidden', whiteSpace: 'nowrap',
      }}>
        <span style={{ marginRight: 4 }}>≡</span>{clip.label}
      </div>
    );
  }
  // Audio
  const bars = wfBars(clip.n * 13 + (kind === 'A2' ? 99 : 7), Math.max(20, Math.floor(clip.dur)), clip.ducked ? 0.4 : 1);
  return (
    <div style={{
      position: 'absolute', left: clip.start * scale, width: clip.dur * scale - 1,
      top: 4, bottom: 4, borderRadius: 2, background: color + '18',
      border: `1px solid ${color}55`, overflow: 'hidden',
    }}>
      <div style={{ position: 'absolute', top: 2, left: 5, fontFamily: 'var(--font-mono)', fontSize: 9, color: color, zIndex: 1, textShadow: '0 0 2px var(--bg-base)' }}>
        {clip.label}
      </div>
      <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', gap: 1, padding: '0 4px' }}>
        {bars.map((b, i) => (
          <div key={i} style={{ flex: 1, height: `${b * 70}%`, background: color, opacity: 0.55, borderRadius: 0.5 }}/>
        ))}
      </div>
    </div>
  );
};

const Stage6Editor = ({ state = 'complete' }) => {
  const rendering = state === 'rendering';
  const error = state === 'error';
  const cache = state === 'cache';
  const review = state === 'review';

  const totalDur = 488;
  const scale = 2.0; // px per second — fits 488s in ~976px
  const playhead = rendering ? 280 : 142;

  return (
    <main className="col" style={{ flex: 1, minWidth: 0, background: 'var(--bg-base)' }}>
      <div className="panel-header">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div className="panel-title" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span>Stage 6</span>
            <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>·</span>
            <span style={{ fontFamily: 'var(--font-display)', fontWeight: 500, color: 'var(--text-primary)' }}>"GPT-5는 정말 출시될까?"</span>
          </div>
          <div style={{ display: 'flex', gap: 12, alignItems: 'center', fontSize: 12 }}>
            {rendering && <span className="badge running"><LED tone="amber" size="sm"/>rendering · 57% · 0:43 ETA</span>}
            {cache && <span className="badge cached">{Icon.cache}<span style={{marginLeft:4}}>cached · 22분 전</span></span>}
            {review && <span className="badge running"><LED tone="amber" size="sm" still/>preview · review before render</span>}
            {!rendering && !error && (
              <>
                <span className="cost-chip"><span className="label">res</span><span>1920×1080 · 30fps</span></span>
                <span className="cost-chip"><span className="label">tracks</span><span>4</span></span>
                <span className="cost-chip"><span className="label">duration</span><span className="tabnum">8:08</span></span>
              </>
            )}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          {cache && <button className="btn ghost sm">{Icon.refresh}<span style={{marginLeft:4}}>Re-render</span></button>}
          {rendering && <button className="btn ghost sm" style={{ color: 'var(--status-error)' }}>Cancel</button>}
          <button className="btn primary" aria-disabled={rendering || error}>
            {review ? 'Render final ' : 'Send to 7 · Thumbnailer '}{Icon.arrow}<Kbd>⌘↵</Kbd>
          </button>
        </div>
      </div>

      <div style={{ flex: 1, display: 'grid', gridTemplateRows: '1fr auto', minHeight: 0 }}>
        {/* Preview + tracks */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 320px', minHeight: 0, overflow: 'hidden' }}>
          {/* Video preview */}
          <div style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
            <div style={{ flex: '0 0 320px', background: '#0a0908', position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center', borderBottom: '1px solid var(--border-hairline)' }}>
              {/* Mock 16:9 preview */}
              <div style={{ width: '60%', aspectRatio: '16/9', background: 'linear-gradient(135deg, #1f3d3a, #1f3d3aaa, #0c0a08)', position: 'relative', overflow: 'hidden', borderRadius: 2 }}>
                <div style={{ position: 'absolute', inset: 0, opacity: 0.18, backgroundImage: 'radial-gradient(rgba(255,255,255,0.4) 1px, transparent 1px)', backgroundSize: '3px 3px' }}/>
                <div style={{ position: 'absolute', left: '30%', top: '20%', width: '45%', height: '50%', background: 'rgba(0,0,0,0.55)', borderRadius: 4, boxShadow: 'inset 0 0 30px rgba(120,180,220,0.45)' }}/>
                <div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: '8%', background: '#000' }}/>
                <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: '8%', background: '#000' }}/>
                {/* Caption */}
                <div style={{ position: 'absolute', bottom: '14%', left: '50%', transform: 'translateX(-50%)', background: 'rgba(0,0,0,0.7)', padding: '6px 14px', borderRadius: 2, fontSize: 14, color: '#fff', whiteSpace: 'nowrap' }}>
                  세번째 정황은 GPU 공급망입니다
                </div>
                {/* Playhead overlay */}
                {rendering && <div className="scanline" style={{ position: 'absolute', inset: 0 }}/>}
              </div>
              {/* Transport */}
              <div style={{ position: 'absolute', bottom: 16, left: '50%', transform: 'translateX(-50%)', display: 'flex', gap: 8, alignItems: 'center', background: 'rgba(0,0,0,0.6)', padding: '6px 12px', borderRadius: 4 }}>
                <button className="btn icon">⏮</button>
                <button className="btn icon">⏪</button>
                <button className="btn primary sm" style={{ minWidth: 80 }}>{rendering ? '⏸ 2:22' : '▶ 2:22'}</button>
                <button className="btn icon">⏩</button>
                <button className="btn icon">⏭</button>
                <span style={{ width: 12 }}/>
                <span className="mono tabnum" style={{ fontSize: 11, color: 'rgba(255,255,255,0.85)' }}>02:22 / 08:08</span>
              </div>
            </div>

            {/* Timeline */}
            <div style={{ flex: 1, overflow: 'auto', background: 'var(--bg-base)' }}>
              <div style={{ display: 'flex' }}>
                {/* Track headers */}
                <div style={{ width: 100, flexShrink: 0, borderRight: '1px solid var(--border-hairline)', background: 'var(--bg-surface)' }}>
                  <div style={{ height: 22, borderBottom: '1px solid var(--border-hairline)' }}/>
                  {TRACKS.map(t => (
                    <div key={t.kind} style={{ height: t.kind === 'V1' ? 56 : (t.kind === 'CC' ? 26 : 36), padding: '4px 8px', borderBottom: '1px solid var(--border-hairline)', display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span className="mono" style={{ fontSize: 10, color: t.color }}>{t.kind}</span>
                      <span style={{ fontSize: 11, color: 'var(--text-secondary)', flex: 1 }}>{t.label}</span>
                      <span style={{ fontSize: 9, color: 'var(--text-muted)' }}>👁</span>
                    </div>
                  ))}
                </div>
                {/* Track lanes */}
                <div style={{ flex: 1, position: 'relative', minWidth: totalDur * scale }}>
                  <TimelineRuler duration={totalDur} scale={scale} playhead={playhead} />
                  {TRACKS.map(t => (
                    <div key={t.kind} style={{
                      height: t.kind === 'V1' ? 56 : (t.kind === 'CC' ? 26 : 36),
                      position: 'relative',
                      borderBottom: '1px solid var(--border-hairline)',
                      background: 'var(--bg-base)',
                    }}>
                      {t.clips.map((c, i) => (
                        <Clip key={i} clip={c} scale={scale} color={t.color} kind={t.kind} selected={t.kind === 'V1' && c.n === 4}/>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Render queue / inspector */}
          <aside style={{ borderLeft: '1px solid var(--border-hairline)', background: 'var(--bg-surface)', overflow: 'auto', padding: 16 }}>
            <div className="rail-title">Render queue</div>
            <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
              {/* Active job */}
              <div className="card" style={{ padding: 12, borderColor: 'var(--accent-amber)', background: 'var(--accent-amber-soft)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <LED tone="amber" size="sm" />
                    <span className="display" style={{ fontSize: 13 }}>final-1080p.mp4</span>
                  </span>
                  <span className="mono tabnum" style={{ fontSize: 11, color: 'var(--accent-amber)' }}>{rendering ? '57%' : '100%'}</span>
                </div>
                <div style={{ height: 4, background: 'var(--bg-base)', borderRadius: 2, marginTop: 8, overflow: 'hidden' }}>
                  <div style={{ width: rendering ? '57%' : '100%', height: '100%', background: 'var(--accent-amber)' }}/>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 6, fontSize: 10, fontFamily: 'var(--font-mono)', color: 'var(--text-muted)' }}>
                  <span>frame 4,287 / 14,640</span>
                  <span>fps 122 · ETA 0:43</span>
                </div>
                <div style={{ marginTop: 8, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <span className="cost-chip" style={{ fontSize: 10 }}><span className="label">codec</span><span>h264</span></span>
                  <span className="cost-chip" style={{ fontSize: 10 }}><span className="label">crf</span><span>20</span></span>
                  <span className="cost-chip" style={{ fontSize: 10 }}><span className="label">est</span><span>342 MB</span></span>
                </div>
              </div>

              {/* Queued */}
              <div className="card" style={{ padding: 10, opacity: 0.7 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <LED tone="muted" size="sm" still/>
                    <span style={{ fontSize: 12 }}>preview-720p.mp4</span>
                  </span>
                  <span className="mono muted" style={{ fontSize: 10 }}>queued</span>
                </div>
              </div>

              {/* Done — earlier tonight */}
              <div className="card" style={{ padding: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <LED tone="success" size="sm" still/>
                    <span style={{ fontSize: 12 }}>preview-720p.mp4</span>
                  </span>
                  <span className="mono muted" style={{ fontSize: 10 }}>21:42 · 1m 14s</span>
                </div>
                <div style={{ marginTop: 4, fontSize: 10, color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                  output/preview-720p.mp4 · 86 MB
                </div>
              </div>
            </div>

            <div style={{ marginTop: 22, paddingTop: 14, borderTop: '1px solid var(--border-hairline)' }}>
              <div className="rail-title">Render preset</div>
              <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div className="radio on"><span className="dot"/><span>1080p · h264 · CRF 20 <span className="mono muted" style={{ fontSize: 11 }}>YT recommended</span></span></div>
                <div className="radio"><span className="dot"/><span>720p · preview <span className="mono muted" style={{ fontSize: 11 }}>fast iterate</span></span></div>
                <div className="radio"><span className="dot"/><span>4K · ProRes <span className="mono muted" style={{ fontSize: 11 }}>archival</span></span></div>
              </div>
            </div>

            {error && (
              <div className="card" style={{ marginTop: 16, borderColor: 'var(--status-error)', background: 'var(--status-error-soft)', padding: 12 }}>
                <div style={{ fontFamily: 'var(--font-display)', fontSize: 13, fontWeight: 500 }}>FFmpegError · 137</div>
                <div className="mono" style={{ fontSize: 10, color: 'var(--status-error)', marginTop: 4 }}>OOM killed at 64% — peak 14.2 GB</div>
                <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 8 }}>Lower preset 또는 split-render 권장.</div>
                <button className="btn primary sm" style={{ marginTop: 8 }}>Retry · 720p preset</button>
              </div>
            )}
          </aside>
        </div>
      </div>

      <div style={{ padding: '12px 20px', borderTop: '1px solid var(--border-hairline)', background: 'var(--bg-surface)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn ghost sm">Open output/ folder</button>
          <button className="btn ghost sm">Edit timeline.edl</button>
        </div>
        <div className="mono muted" style={{ fontSize: 11 }}>
          488s · 14,640 frames · 4 tracks · {rendering ? 'rendering' : 'ready'}
        </div>
      </div>
    </main>
  );
};

const Stage6NewRun = () => (
  <div className="sheet" style={{ width: 540 }}>
    <div className="sheet-header">
      <div className="sheet-title">
        <button className="btn icon">{Icon.back}</button>
        <span>New Run</span>
        <span className="crumb mono">· Stage 6 · editor</span>
      </div>
      <button className="btn primary">Render<Kbd>⌘↵</Kbd></button>
    </div>
    <div className="sheet-body">
      <div>
        <label className="field-label">Inputs</label>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div className="select" style={{ width: '100%' }}>
            <span className="mono" style={{ fontSize: 12, flex: 1 }}>storyboard.json</span>
            <span className="cost-chip"><span className="label">shots</span><span>9</span></span>
          </div>
          <div className="select" style={{ width: '100%' }}>
            <span className="mono" style={{ fontSize: 12, flex: 1 }}>audio/scene_*.mp3</span>
            <span className="cost-chip"><span className="label">scenes</span><span>6</span></span>
          </div>
          <div className="select" style={{ width: '100%' }}>
            <span className="mono" style={{ fontSize: 12, flex: 1 }}>images/shot_*.png</span>
            <span className="cost-chip"><span className="label">stills</span><span>9</span></span>
          </div>
        </div>
      </div>

      <div>
        <label className="field-label">Render preset <span className="cli">--preset</span></label>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div className="radio on"><span className="dot"/><span>1080p · h264 · CRF 20 <span className="mono muted" style={{ fontSize: 11 }}>YT recommended</span></span></div>
          <div className="radio"><span className="dot"/><span>720p preview <span className="mono muted" style={{ fontSize: 11 }}>fast iterate · ~1m</span></span></div>
          <div className="radio"><span className="dot"/><span>4K ProRes <span className="mono muted" style={{ fontSize: 11 }}>archival · ~12m</span></span></div>
        </div>
      </div>

      <div>
        <label className="field-label">Auto-cuts <span className="cli">--auto-cuts</span></label>
        <div className="checkbox checked"><span className="box"/><span>Cross-fade between shots (250ms)</span></div>
        <div className="checkbox checked"><span className="box"/><span>Duck music bed −18 dB during narration</span></div>
        <div className="checkbox checked"><span className="box"/><span>Burn-in Korean captions</span></div>
        <div className="checkbox"><span className="box"/><span>Add intro / outro stinger</span></div>
      </div>
    </div>
    <div className="sheet-footer">
      <span>Estimated: ~1m 40s · ffmpeg local</span>
      <span className="mono muted">488s · 1920×1080 · 30fps</span>
    </div>
  </div>
);

Object.assign(window, { Stage6Editor, Stage6NewRun, Clip, TimelineRuler });
