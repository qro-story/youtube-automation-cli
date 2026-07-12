// Stage 5 — Imager · per-shot image generation grid

const IMG_ITEMS = [
  { n: 1, scn: 'Hook', ref: 'r1', tone: '#243a52', model: 'sdxl-1.0', seed: 4821, status: 'ok',     attempts: 1, cost: 0.040, ms: 8200,  variants: 4 },
  { n: 2, scn: 'Intro', ref: 'r3', tone: '#3a2e4a', model: 'sdxl-1.0', seed: 1947, status: 'ok',     attempts: 1, cost: 0.040, ms: 9100,  variants: 4 },
  { n: 3, scn: 'Intro', ref: 'r2', tone: '#5a3b29', model: 'sdxl-1.0', seed: 7733, status: 'ok',     attempts: 2, cost: 0.080, ms: 17800, variants: 4 },
  { n: 4, scn: 'Body 1', ref: 'r4', tone: '#1c1816', model: 'sdxl-1.0', seed: 9281, status: 'ok',     attempts: 1, cost: 0.040, ms: 8400,  variants: 4 },
  { n: 5, scn: 'Body 1', ref: 'r5', tone: '#1f3d3a', model: 'sdxl-1.0', seed: 3611, status: 'rejected', attempts: 3, cost: 0.120, ms: 24600, variants: 4, note: 'low quality · text artifacts' },
  { n: 6, scn: 'Body 2', ref: 'r1', tone: '#243a52', model: 'sdxl-1.0', seed: 5521, status: 'ok',     attempts: 1, cost: 0.040, ms: 8800,  variants: 4 },
  { n: 7, scn: 'Body 2', ref: 'r5', tone: '#1f3d3a', model: 'sdxl-1.0', seed: 8801, status: 'ok',     attempts: 1, cost: 0.040, ms: 8500,  variants: 4 },
  { n: 8, scn: 'Body 3', ref: 'r3', tone: '#3a2e4a', model: 'sdxl-1.0', seed: 2204, status: 'ok',     attempts: 1, cost: 0.040, ms: 8900,  variants: 4 },
  { n: 9, scn: 'CTA', ref: 'r2', tone: '#5a3b29', model: 'sdxl-1.0', seed: 6634, status: 'ok',     attempts: 1, cost: 0.040, ms: 8300,  variants: 4 },
];

const ImgTile = ({ item, loading, failed, queued, selected, idx }) => {
  // tiny seeded composition
  const seedToFloats = (s) => {
    const out = [];
    let x = s || 1;
    for (let i = 0; i < 6; i++) { x = (x * 9301 + 49297) % 233280; out.push(x / 233280); }
    return out;
  };
  const r = item ? seedToFloats(item.seed) : [];
  return (
    <div style={{
      position: 'relative', aspectRatio: '16/9', borderRadius: 3, overflow: 'hidden',
      background: item ? `linear-gradient(135deg, ${item.tone}, ${item.tone}aa 50%, #0c0a08)` : 'var(--bg-elevated)',
      border: selected ? '2px solid var(--accent-amber)' : '1px solid var(--border-hairline)',
      boxShadow: selected ? '0 0 0 3px var(--accent-amber-soft)' : 'none',
    }}>
      {loading ? (
        <>
          <div className="scanline" style={{ position: 'absolute', inset: 0 }}/>
          <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
            <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10, color: 'var(--accent-amber)' }}>
              <LED tone="amber" size="sm" /> diffusing
            </span>
            <span className="mono tabnum" style={{ fontSize: 10, color: 'var(--text-muted)' }}>step 32 / 50</span>
          </div>
          <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: 3, background: 'var(--border-hairline)' }}>
            <div style={{ width: '64%', height: '100%', background: 'var(--accent-amber)' }}/>
          </div>
        </>
      ) : queued ? (
        <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10, color: 'var(--text-muted)' }}>queued · #{idx}</span>
        </div>
      ) : failed ? (
        <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 6, background: 'var(--status-error-soft)' }}>
          <span style={{ fontSize: 18, color: 'var(--status-error)' }}>✕</span>
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10, color: 'var(--status-error)' }}>NSFW filter</span>
          <button className="btn ghost sm" style={{ padding: '2px 8px', fontSize: 10 }}>Retry</button>
        </div>
      ) : (
        <>
          {/* film grain */}
          <div style={{ position: 'absolute', inset: 0, opacity: 0.18,
            backgroundImage: 'radial-gradient(rgba(255,255,255,0.4) 1px, transparent 1px)',
            backgroundSize: '3px 3px' }}/>
          {/* main subject */}
          <div style={{
            position: 'absolute',
            left: `${15 + r[0] * 50}%`, top: `${10 + r[1] * 40}%`,
            width: `${25 + r[2] * 35}%`, height: `${30 + r[3] * 40}%`,
            background: 'rgba(0,0,0,0.55)',
            borderRadius: r[4] > 0.5 ? '50%' : 4,
            boxShadow: `inset 0 0 ${20 + r[5] * 30}px rgba(${item?.ref === 'r2' ? '230,168,58' : '120,180,220'},0.45)`,
          }}/>
          {/* highlight glow */}
          <div style={{
            position: 'absolute',
            right: `${10 + r[0] * 20}%`, bottom: `${10 + r[1] * 25}%`,
            width: 60, height: 60, borderRadius: '50%',
            background: `radial-gradient(circle, ${item?.ref === 'r2' ? '#e6a83a' : '#5dd39e'}55, transparent 70%)`,
            filter: 'blur(8px)',
          }}/>
          {/* horizon */}
          <div style={{ position: 'absolute', left: 0, right: 0, top: '62%', height: 1, background: 'rgba(255,255,255,0.18)' }}/>
          {/* letterbox */}
          <div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: '8%', background: '#000' }}/>
          <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: '8%', background: '#000' }}/>
          {/* rejected overlay */}
          {item?.status === 'rejected' && (
            <div style={{ position: 'absolute', inset: 0, background: 'rgba(201,100,66,0.35)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10, color: '#fff', background: 'rgba(0,0,0,0.6)', padding: '4px 10px', borderRadius: 2 }}>auto-rejected · 3 attempts</span>
            </div>
          )}
        </>
      )}
      {/* corner badges */}
      {item && !loading && !queued && !failed && (
        <>
          <span style={{ position: 'absolute', top: 6, left: 8, fontFamily: 'var(--font-mono)', fontSize: 9, color: 'rgba(255,255,255,0.7)' }}>SHOT {String(item.n).padStart(2, '0')}</span>
          <span style={{ position: 'absolute', top: 6, right: 8, fontFamily: 'var(--font-mono)', fontSize: 9, color: 'rgba(255,255,255,0.5)' }}>seed {item.seed}</span>
          {item.attempts > 1 && <span style={{ position: 'absolute', bottom: 8, left: 8, fontFamily: 'var(--font-mono)', fontSize: 9, color: '#e6a83a', background: 'rgba(0,0,0,0.5)', padding: '1px 5px', borderRadius: 2 }}>↻ {item.attempts}</span>}
        </>
      )}
    </div>
  );
};

const Stage5Editor = ({ state = 'complete' }) => {
  const generating = state === 'generating';
  const cache = state === 'cache';
  const partial = state === 'partial';
  const error = state === 'error';

  const okCount = IMG_ITEMS.filter(i => i.status === 'ok').length;
  const totalCost = IMG_ITEMS.reduce((a, i) => a + i.cost, 0);
  const totalMs = IMG_ITEMS.reduce((a, i) => a + i.ms, 0);

  return (
    <main className="col" style={{ flex: 1, minWidth: 0, background: 'var(--bg-base)' }}>
      <div className="panel-header">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div className="panel-title" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span>Stage 5</span>
            <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>·</span>
            <span style={{ fontFamily: 'var(--font-display)', fontWeight: 500, color: 'var(--text-primary)' }}>"GPT-5는 정말 출시될까?"</span>
          </div>
          <div style={{ display: 'flex', gap: 12, alignItems: 'center', fontSize: 12 }}>
            {generating && <span className="badge running"><LED tone="amber" size="sm"/>diffusing · 4 / 9</span>}
            {cache && <span className="badge cached">{Icon.cache}<span style={{marginLeft:4}}>cached · 8분 전</span></span>}
            {partial && <span className="badge running" style={{ borderColor: '#e6a83a' }}><LED tone="amber" size="sm" still/>partial · {okCount} ok · 1 rejected</span>}
            {!generating && !error && (
              <>
                <span className="cost-chip"><span className="label">model</span><span>SDXL 1.0</span></span>
                <span className="cost-chip"><span className="label">images</span><span className="tabnum">{okCount} / {IMG_ITEMS.length}</span></span>
                <span className="cost-chip"><span className="label">total</span><span className="tabnum">${totalCost.toFixed(2)}</span></span>
                <span className="cost-chip"><span className="label">elapsed</span><span className="tabnum">{(totalMs/1000).toFixed(1)}s</span></span>
              </>
            )}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          {partial && <button className="btn primary sm">{Icon.refresh}<span style={{marginLeft:4}}>Retry rejected (1)</span></button>}
          {cache && <button className="btn ghost sm">{Icon.refresh}<span style={{marginLeft:4}}>Re-render</span></button>}
          <button className="btn primary" aria-disabled={generating || error}>
            Send to 6 · Editor {Icon.arrow}<Kbd>⌘↵</Kbd>
          </button>
        </div>
      </div>

      <div style={{ flex: 1, overflow: 'auto', padding: 18 }}>
        {error ? (
          <div className="card" style={{ borderColor: 'var(--status-error)', background: 'var(--status-error-soft)', padding: 20, maxWidth: 640 }}>
            <div style={{ display: 'flex', gap: 12 }}>
              <div style={{ width: 6, alignSelf: 'stretch', background: 'var(--status-error)' }}/>
              <div style={{ flex: 1 }}>
                <div style={{ fontFamily: 'var(--font-display)', fontWeight: 500, fontSize: 16, marginBottom: 6 }}>OutOfCreditsError · Replicate</div>
                <div className="mono" style={{ fontSize: 11, color: 'var(--status-error)' }}>402: account balance ($0.18) insufficient for batch ($0.36)</div>
                <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 10, lineHeight: 1.6 }}>
                  4개 까지 생성 후 중단됨. 부분 결과는 <span className="mono">images/</span> 에 저장되어 있습니다.
                </div>
                <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
                  <button className="btn primary sm">Top up credits</button>
                  <button className="btn ghost sm">Resume from #5</button>
                  <button className="btn ghost sm">Switch to local SDXL</button>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 12 }}>
            {IMG_ITEMS.map((item, i) => {
              const loading = generating && i === 4;
              const queued = generating && i > 4;
              const failed = false;
              const visible = !generating || i <= 4;
              if (!visible && i > 4) return <ImgTile key={i} idx={i+1} queued/>;
              return <ImgTile key={i} item={item} loading={loading} selected={i === 0} idx={i+1}/>;
            })}
          </div>
        )}
      </div>

      <div style={{ padding: '12px 20px', borderTop: '1px solid var(--border-hairline)', background: 'var(--bg-surface)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn ghost sm">Open images/ folder</button>
          <button className="btn ghost sm">Compare variants</button>
        </div>
        <div className="mono muted" style={{ fontSize: 11 }}>9 stills · 1920×1080 · png · 14.2MB total</div>
      </div>
    </main>
  );
};

const Stage5NewRun = () => (
  <div className="sheet" style={{ width: 540 }}>
    <div className="sheet-header">
      <div className="sheet-title">
        <button className="btn icon">{Icon.back}</button>
        <span>New Run</span>
        <span className="crumb mono">· Stage 5 · imager</span>
      </div>
      <button className="btn primary">Run<Kbd>⌘↵</Kbd></button>
    </div>
    <div className="sheet-body">
      <div>
        <label className="field-label">Source <span className="cli">storyboard_json</span></label>
        <div className="select" style={{ width: '100%' }}>
          <span className="mono" style={{ fontSize: 12 }}>storyboard.json</span>
          <span className="cost-chip"><span className="label">shots</span><span>9</span></span>
        </div>
      </div>

      <div>
        <label className="field-label">Model <span className="cli">--model</span></label>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div className="radio on"><span className="dot"/><span>SDXL 1.0 <span className="mono muted" style={{ fontSize: 11 }}>— stable, $0.04/img, 8s</span></span></div>
          <div className="radio"><span className="dot"/><span>FLUX-1 schnell <span className="mono muted" style={{ fontSize: 11 }}>— faster, $0.03/img, 4s</span></span></div>
          <div className="radio"><span className="dot"/><span>DALL-E 3 <span className="mono muted" style={{ fontSize: 11 }}>— $0.08/img, 12s</span></span></div>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
        <div>
          <label className="field-label">Variants <span className="cli">--variants</span></label>
          <div style={{ display: 'flex', gap: 6 }}>
            {[1,2,4,8].map((n, i) => (
              <span key={n} className={`badge ${i === 2 ? 'running' : ''}`} style={{ cursor: 'default' }}>
                {n}{i === 2 && <span className="mono muted" style={{ fontSize: 9, marginLeft: 4 }}>default</span>}
              </span>
            ))}
          </div>
        </div>
        <div>
          <label className="field-label">Concurrency</label>
          <div style={{ display: 'flex', gap: 6 }}>
            {[1,3,5].map((n, i) => (
              <span key={n} className={`badge ${i === 1 ? 'running' : ''}`} style={{ cursor: 'default' }}>{n}</span>
            ))}
          </div>
        </div>
      </div>

      <div>
        <label className="field-label">Auto-reject <span className="cli">--auto-reject</span></label>
        <div className="checkbox checked"><span className="box"/><span>Run NSFW + quality filter; retry up to 3x</span></div>
        <div className="checkbox checked"><span className="box"/><span>Reject if text artifacts detected</span></div>
      </div>
    </div>
    <div className="sheet-footer">
      <span>Estimated: 36 images · ~$1.44 · ~75s</span>
      <span className="mono muted">9 shots × 4 variants</span>
    </div>
  </div>
);

Object.assign(window, { Stage5Editor, Stage5NewRun, ImgTile, IMG_ITEMS });
