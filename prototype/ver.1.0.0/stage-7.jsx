// Stage 7 — Thumbnailer · YouTube thumbnail variant generator + A/B planner

const HOOK_STRATEGIES = [
  { id: 'face',    label: 'Face + bold text',  desc: 'Reaction face, 3-word hook',           ctr: 8.4 },
  { id: 'split',   label: 'Split-screen comp', desc: 'Before/after, vs.',                    ctr: 7.1 },
  { id: 'arrow',   label: 'Arrow + circle',    desc: 'MrBeast-style annotation',             ctr: 9.2 },
  { id: 'minimal', label: 'Minimal type',      desc: 'Quiet, type-led, premium feel',        ctr: 5.6 },
  { id: 'data',    label: 'Data + chart',      desc: 'Number callout, sparkline',            ctr: 6.8 },
  { id: 'face2',   label: 'Closeup + emoji',   desc: 'Tight crop, single emoji',             ctr: 7.7 },
];

// ──────────────────────────────────────────────
// Mock thumbnail renderer — 16:9 SVG-ish composition driven by a strategy
// ──────────────────────────────────────────────
const ThumbCompose = ({ variant, loading, failed, queued }) => {
  if (loading) {
    return (
      <div style={{ position: 'absolute', inset: 0 }}>
        <div className="scanline" style={{ position: 'absolute', inset: 0 }}/>
        <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--accent-amber)' }}>
            <LED tone="amber" size="sm" /> compositing
          </span>
          <span className="mono tabnum" style={{ fontSize: 10, color: 'var(--text-muted)' }}>frame · text · brand</span>
        </div>
      </div>
    );
  }
  if (queued) {
    return (
      <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--text-muted)' }}>queued</span>
      </div>
    );
  }
  if (failed) {
    return (
      <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 6, background: 'var(--status-error-soft)' }}>
        <span style={{ fontSize: 22, color: 'var(--status-error)' }}>✕</span>
        <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10, color: 'var(--status-error)' }}>BrandKitMissing</span>
        <button className="btn ghost sm" style={{ padding: '2px 8px', fontSize: 10 }}>Retry</button>
      </div>
    );
  }

  const { strategy, tone, headline, num, sub } = variant;

  // Base background + photo plate
  return (
    <div style={{ position: 'absolute', inset: 0, background: `linear-gradient(135deg, ${tone}, ${tone}cc 55%, #0c0a08)`, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0, opacity: 0.18, backgroundImage: 'radial-gradient(rgba(255,255,255,0.4) 1px, transparent 1px)', backgroundSize: '3px 3px' }}/>

      {strategy === 'face' && (
        <>
          <div style={{ position: 'absolute', right: '6%', bottom: '4%', width: '46%', height: '88%', background: 'rgba(0,0,0,0.55)', borderRadius: '50% 50% 45% 45%', boxShadow: 'inset 0 0 30px rgba(255,200,150,0.45)' }}/>
          <div style={{ position: 'absolute', left: '5%', top: '12%', maxWidth: '52%', fontFamily: '"Bebas Neue", "Space Grotesk", sans-serif', fontSize: 60, fontWeight: 700, lineHeight: 0.95, color: '#fff', textShadow: '4px 4px 0 #000, -1px -1px 0 #000', letterSpacing: '-0.02em' }}>
            {headline}
          </div>
          <div style={{ position: 'absolute', left: '5%', bottom: '8%', padding: '6px 12px', background: 'var(--accent-amber)', color: '#000', fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 18 }}>
            {sub}
          </div>
        </>
      )}

      {strategy === 'split' && (
        <>
          <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: '50%', background: 'linear-gradient(135deg, #1f3d3a, #0c0a08)', borderRight: '4px solid #fff' }}>
            <div style={{ position: 'absolute', inset: '20%', background: 'rgba(255,255,255,0.08)', borderRadius: 4 }}/>
            <span style={{ position: 'absolute', top: 14, left: 14, fontFamily: 'var(--font-mono)', fontSize: 14, color: '#5dd39e', textTransform: 'uppercase' }}>Before</span>
          </div>
          <div style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: '50%', background: 'linear-gradient(135deg, #5a3b29, #0c0a08)' }}>
            <div style={{ position: 'absolute', inset: '20%', background: 'rgba(255,180,90,0.18)', borderRadius: 4 }}/>
            <span style={{ position: 'absolute', top: 14, right: 14, fontFamily: 'var(--font-mono)', fontSize: 14, color: '#e6a83a', textTransform: 'uppercase' }}>After</span>
          </div>
          <div style={{ position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%,-50%)', background: '#fff', color: '#000', padding: '8px 14px', fontFamily: '"Space Grotesk", sans-serif', fontWeight: 700, fontSize: 36, letterSpacing: '-0.02em', boxShadow: '0 8px 24px rgba(0,0,0,0.5)' }}>
            VS
          </div>
          <div style={{ position: 'absolute', left: '50%', bottom: '6%', transform: 'translateX(-50%)', textAlign: 'center', fontFamily: '"Space Grotesk", sans-serif', fontWeight: 700, fontSize: 30, color: '#fff', textShadow: '2px 2px 0 #000', whiteSpace: 'nowrap' }}>
            {headline}
          </div>
        </>
      )}

      {strategy === 'arrow' && (
        <>
          <div style={{ position: 'absolute', left: '52%', top: '20%', width: '36%', height: '60%', background: 'rgba(0,0,0,0.45)', borderRadius: 8 }}/>
          {/* circle annotation */}
          <div style={{ position: 'absolute', right: '16%', top: '28%', width: '22%', height: '44%', border: '6px solid #ff3b3b', borderRadius: '50%', transform: 'rotate(-8deg)' }}/>
          {/* arrow */}
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" style={{ position: 'absolute', right: '36%', top: '28%', width: '20%', height: '40%', overflow: 'visible' }}>
            <path d="M 0 80 Q 30 40 70 60 L 60 50 M 70 60 L 60 70" stroke="#ffea00" strokeWidth="6" fill="none" strokeLinecap="round"/>
          </svg>
          <div style={{ position: 'absolute', left: '4%', top: '14%', maxWidth: '46%', fontFamily: '"Bebas Neue", "Space Grotesk", sans-serif', fontWeight: 700, fontSize: 56, color: '#fff', lineHeight: 0.95, textShadow: '4px 4px 0 #000', letterSpacing: '-0.01em' }}>
            {headline}
          </div>
          <div style={{ position: 'absolute', left: '4%', bottom: '8%', fontFamily: 'var(--font-mono)', fontSize: 14, color: '#ffea00', textTransform: 'uppercase' }}>
            ⚠ {sub}
          </div>
        </>
      )}

      {strategy === 'minimal' && (
        <>
          <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(135deg, #15110d, #1a1714)' }}/>
          <div style={{ position: 'absolute', right: '8%', top: '50%', transform: 'translateY(-50%)', width: '36%', aspectRatio: '1/1', background: 'rgba(255,255,255,0.06)', borderRadius: 4, border: '1px solid rgba(255,255,255,0.12)' }}/>
          <div style={{ position: 'absolute', left: '7%', top: '50%', transform: 'translateY(-50%)', maxWidth: '50%' }}>
            <div style={{ fontFamily: '"Space Grotesk", serif', fontWeight: 500, fontSize: 38, lineHeight: 1.05, color: '#fff', letterSpacing: '-0.02em' }}>
              {headline}
            </div>
            <div style={{ marginTop: 14, fontFamily: 'var(--font-mono)', fontSize: 13, color: 'var(--accent-amber)', textTransform: 'uppercase', letterSpacing: '0.1em' }}>
              {sub}
            </div>
          </div>
        </>
      )}

      {strategy === 'data' && (
        <>
          <div style={{ position: 'absolute', left: '4%', top: '14%', fontFamily: '"Space Grotesk", sans-serif', fontWeight: 700, fontSize: 110, color: '#fff', lineHeight: 0.9, letterSpacing: '-0.04em' }}>
            {num}
          </div>
          <div style={{ position: 'absolute', left: '4%', top: '64%', fontFamily: 'var(--font-display)', fontWeight: 600, fontSize: 28, color: 'var(--accent-amber)', letterSpacing: '-0.01em' }}>
            {headline}
          </div>
          <svg viewBox="0 0 100 40" preserveAspectRatio="none" style={{ position: 'absolute', right: '6%', top: '20%', width: '40%', height: '30%' }}>
            <polyline points="0,30 12,28 24,22 36,24 48,16 60,12 72,14 84,6 100,2" stroke="#5dd39e" strokeWidth="2" fill="none" strokeLinecap="round"/>
            <polyline points="0,30 12,28 24,22 36,24 48,16 60,12 72,14 84,6 100,2 100,40 0,40" fill="rgba(93,211,158,0.18)" stroke="none"/>
            <circle cx="100" cy="2" r="2.5" fill="#5dd39e"/>
          </svg>
          <div style={{ position: 'absolute', right: '6%', bottom: '10%', fontFamily: 'var(--font-mono)', fontSize: 13, color: 'var(--text-muted)' }}>
            {sub}
          </div>
        </>
      )}

      {strategy === 'face2' && (
        <>
          <div style={{ position: 'absolute', inset: 0, background: `radial-gradient(circle at 70% 50%, ${tone}, #0c0a08 80%)` }}/>
          <div style={{ position: 'absolute', right: '-4%', bottom: 0, width: '70%', height: '120%', background: 'rgba(255,200,150,0.18)', borderRadius: '50% 50% 0 0', boxShadow: 'inset 0 0 40px rgba(255,200,150,0.3)' }}/>
          <div style={{ position: 'absolute', left: '5%', top: '20%', maxWidth: '46%', fontFamily: '"Space Grotesk", sans-serif', fontWeight: 700, fontSize: 64, color: '#fff', lineHeight: 0.95, letterSpacing: '-0.02em', textShadow: '3px 3px 0 #000' }}>
            {headline}
          </div>
          <div style={{ position: 'absolute', left: '5%', bottom: '12%', fontSize: 64 }}>
            {sub}
          </div>
        </>
      )}

      {/* duration badge — YouTube-style */}
      <div style={{ position: 'absolute', right: 8, bottom: 8, padding: '2px 6px', background: 'rgba(0,0,0,0.85)', color: '#fff', fontFamily: 'var(--font-mono)', fontWeight: 600, fontSize: 12, borderRadius: 2 }}>
        8:08
      </div>
    </div>
  );
};

const VARIANT_DATA = [
  { id: 'A', strategy: 'face',    tone: '#5a3b29', headline: 'GPT-5\n진짜인가?', sub: '7월 출시', ctr: 9.4, kept: true,  approved: true },
  { id: 'B', strategy: 'arrow',   tone: '#243a52', headline: 'GPT-5\n출시일',     sub: '확정 정황 3가지', ctr: 8.7, kept: true },
  { id: 'C', strategy: 'split',   tone: '#3a2e4a', headline: 'GPT-5 vs GPT-4',    sub: '',                 ctr: 7.2, kept: true },
  { id: 'D', strategy: 'data',    tone: '#1f3d3a', headline: '내부 정황',          num: '7월', sub: '· OpenAI · GPU · 채용',   ctr: 6.5, kept: false },
  { id: 'E', strategy: 'minimal', tone: '#1a1714', headline: 'GPT-5는\n정말\n출시될까?', sub: 'AI · 7월 · 정황',  ctr: 5.4, kept: false },
  { id: 'F', strategy: 'face2',   tone: '#5a3b29', headline: '진짜?', sub: '🤯',  ctr: 8.1, kept: true },
];

const ThumbCard = ({ v, idx, status, focused }) => {
  const loading = status === 'loading';
  const queued = status === 'queued';
  const failed = status === 'failed';
  const showCtr = !loading && !queued && !failed;

  return (
    <div className="card" style={{
      padding: 0, overflow: 'hidden', cursor: 'default', position: 'relative',
      borderColor: focused ? 'var(--accent-amber)' : (v.approved ? 'var(--status-success)' : 'var(--border-subtle)'),
      boxShadow: focused ? '0 0 0 2px var(--accent-amber-soft)' : 'none',
    }}>
      {/* Thumbnail plate — 16:9 */}
      <div style={{ position: 'relative', aspectRatio: '16/9', background: '#0c0a08' }}>
        <ThumbCompose variant={v} loading={loading} queued={queued} failed={failed}/>
        {/* variant chip */}
        <div style={{ position: 'absolute', top: 8, left: 8, padding: '2px 8px', background: 'rgba(0,0,0,0.75)', color: '#fff', fontFamily: 'var(--font-mono)', fontSize: 11, fontWeight: 600, letterSpacing: '0.05em' }}>
          {v.id}
        </div>
        {v.approved && (
          <div style={{ position: 'absolute', top: 8, right: 8, padding: '2px 8px', background: 'var(--status-success)', color: '#fff', fontFamily: 'var(--font-mono)', fontSize: 10, fontWeight: 600, textTransform: 'uppercase' }}>
            ✓ winner
          </div>
        )}
      </div>

      {/* Meta strip */}
      <div style={{ padding: '8px 10px', borderTop: '1px solid var(--border-hairline)', display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <span style={{ fontFamily: 'var(--font-display)', fontWeight: 500, fontSize: 12, color: 'var(--text-primary)', textTransform: 'capitalize' }}>
            {HOOK_STRATEGIES.find(h => h.id === v.strategy)?.label || v.strategy}
          </span>
          {showCtr && (
            <span className="mono tabnum" style={{ fontSize: 11, color: v.ctr > 8 ? 'var(--status-success)' : (v.ctr > 6 ? 'var(--accent-amber)' : 'var(--text-muted)') }}>
              {v.ctr.toFixed(1)}% CTR
            </span>
          )}
        </div>
        {showCtr && (
          <div style={{ display: 'flex', gap: 6, alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', gap: 4 }}>
              <button className="btn ghost sm" style={{ padding: '2px 8px', fontSize: 10 }}>Edit</button>
              <button className="btn ghost sm" style={{ padding: '2px 8px', fontSize: 10 }}>Re-roll</button>
            </div>
            <span className="mono muted" style={{ fontSize: 10 }}>1280×720 · 184 KB</span>
          </div>
        )}
      </div>
    </div>
  );
};

// ──────────────────────────────────────────────
// Stage 7 main editor view
// ──────────────────────────────────────────────
const Stage7Thumbnailer = ({ state = 'complete' }) => {
  const generating = state === 'generating';
  const partial = state === 'partial';
  const cache = state === 'cache';
  const error = state === 'error';
  const review = state === 'review';
  const approved = state === 'approved';

  const variants = VARIANT_DATA.map((v, i) => {
    let status = 'ok';
    if (generating) status = i < 2 ? 'ok' : (i < 4 ? 'loading' : 'queued');
    if (partial) status = i === 3 ? 'failed' : 'ok';
    if (error) status = 'failed';
    return { ...v, status };
  });

  const okVariants = variants.filter(v => v.status === 'ok');
  const totalCost = okVariants.length * 0.04;

  return (
    <main className="col" style={{ flex: 1, minWidth: 0, background: 'var(--bg-base)' }}>
      <div className="panel-header">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div className="panel-title" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span>Stage 7</span>
            <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>·</span>
            <span style={{ fontFamily: 'var(--font-display)', fontWeight: 500, color: 'var(--text-primary)' }}>"GPT-5는 정말 출시될까?"</span>
          </div>
          <div style={{ display: 'flex', gap: 12, alignItems: 'center', fontSize: 12 }}>
            {generating && <span className="badge running"><LED tone="amber" size="sm"/>generating · 2 / 6 · 0:34 ETA</span>}
            {cache && <span className="badge cached">{Icon.cache}<span style={{marginLeft:4}}>cached · 6분 전</span></span>}
            {partial && <span className="badge error"><LED tone="error" size="sm" still/>5 of 6 ok · D failed</span>}
            {approved && <span className="badge success"><LED tone="success" size="sm" still/>winner approved · A</span>}
            {review && <span className="badge running"><LED tone="amber" size="sm" still/>review · pick a winner</span>}
            {error && <span className="badge error"><LED tone="error" size="sm" still/>BrandKitMissing · resumable</span>}
            {!error && !generating && (
              <>
                <span className="cost-chip"><span className="label">variants</span><span className="tabnum">{okVariants.length} / 6</span></span>
                <span className="cost-chip"><span className="label">cost</span><span className="tabnum">${totalCost.toFixed(2)}</span></span>
                <span className="cost-chip"><span className="label">model</span><span>sdxl + brandkit/v2</span></span>
              </>
            )}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          {cache && <button className="btn ghost sm">{Icon.refresh}<span style={{marginLeft:4}}>Re-roll all</span></button>}
          {generating && <button className="btn ghost sm" style={{ color: 'var(--status-error)' }}>Cancel</button>}
          <button className="btn primary" aria-disabled={generating || error}>
            {approved ? 'Publish to YouTube ' : 'Approve winner '}{Icon.arrow}<Kbd>⌘↵</Kbd>
          </button>
        </div>
      </div>

      <div style={{ flex: 1, display: 'grid', gridTemplateColumns: '1fr 340px', minHeight: 0, overflow: 'hidden' }}>
        {/* Variant grid */}
        <div style={{ overflow: 'auto', padding: 20 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 14 }}>
            {variants.map((v, i) => (
              <ThumbCard key={v.id} v={v} idx={i} status={v.status} focused={v.id === 'A' && !error}/>
            ))}
          </div>

          {/* Title + A/B planner */}
          {!error && !generating && (
            <div style={{ marginTop: 20, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
              <div className="card" style={{ padding: 14 }}>
                <div className="rail-title">Title variants <span className="cli">--titles 4</span></div>
                <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {[
                    { t: 'GPT-5는 정말 출시될까? 내부 정황 3가지', score: 92, picked: true },
                    { t: 'GPT-5 출시일이 7월인 이유 [정황 분석]', score: 87 },
                    { t: 'OpenAI GPT-5: 출시 임박 시그널 모음', score: 78 },
                    { t: 'GPT-5 7월 출시? 채용·논문·GPU 흐름 정리', score: 71 },
                  ].map((it, i) => (
                    <div key={i} className="radio" style={{ alignItems: 'flex-start' }}>
                      <span className={`dot ${it.picked ? 'on' : ''}`} style={it.picked ? { background: 'var(--accent-amber)', borderColor: 'var(--accent-amber)' } : {}}/>
                      <span style={{ flex: 1, fontSize: 12, color: it.picked ? 'var(--text-primary)' : 'var(--text-secondary)' }}>{it.t}</span>
                      <span className="mono tabnum" style={{ fontSize: 10, color: it.score > 85 ? 'var(--status-success)' : 'var(--text-muted)' }}>{it.score}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="card" style={{ padding: 14 }}>
                <div className="rail-title">A/B test plan <span className="cli">--ab 24h</span></div>
                <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                    <span style={{ color: 'var(--text-secondary)' }}>Bucket A · variant A</span>
                    <span className="mono tabnum">50%</span>
                  </div>
                  <div style={{ height: 6, background: 'var(--bg-elevated)', borderRadius: 2, overflow: 'hidden', display: 'flex' }}>
                    <div style={{ width: '50%', background: 'var(--accent-amber)' }}/>
                    <div style={{ width: '50%', background: '#5dd39e' }}/>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                    <span style={{ color: 'var(--text-secondary)' }}>Bucket B · variant B</span>
                    <span className="mono tabnum">50%</span>
                  </div>
                  <div style={{ marginTop: 8, padding: 8, background: 'var(--bg-elevated)', borderRadius: 3, fontSize: 11, fontFamily: 'var(--font-mono)', color: 'var(--text-muted)', lineHeight: 1.6 }}>
                    duration · 24h<br/>
                    min impressions · 10,000 / bucket<br/>
                    sig threshold · p &lt; 0.05<br/>
                    auto-promote winner · ✓
                  </div>
                </div>
              </div>
            </div>
          )}

          {error && (
            <div className="card" style={{ marginTop: 16, borderColor: 'var(--status-error)', background: 'var(--status-error-soft)', padding: 14 }}>
              <div style={{ fontFamily: 'var(--font-display)', fontSize: 14, fontWeight: 500 }}>BrandKitMissing</div>
              <div className="mono" style={{ fontSize: 11, color: 'var(--status-error)', marginTop: 4 }}>
                ./brand/logo.png · file not found
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 8 }}>
                BrandKit v2 expects <span className="mono">brand/logo.png</span> + <span className="mono">brand/colors.json</span>. Compose without brand 또는 set up brandkit?
              </div>
              <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                <button className="btn primary sm">Set up brand kit</button>
                <button className="btn ghost sm">Compose without brand</button>
              </div>
            </div>
          )}
        </div>

        {/* Inspector */}
        <aside style={{ borderLeft: '1px solid var(--border-hairline)', background: 'var(--bg-surface)', overflow: 'auto', padding: 16 }}>
          <div className="rail-title">Variant A · Inspector</div>

          <div style={{ marginTop: 12, position: 'relative', aspectRatio: '16/9', borderRadius: 3, overflow: 'hidden', border: '1px solid var(--border-strong)' }}>
            <ThumbCompose variant={VARIANT_DATA[0]}/>
          </div>

          <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div>
              <label className="field-label">Hook strategy</label>
              <div className="select"><span style={{ flex: 1, fontSize: 12 }}>Face + bold text</span><span className="mono muted" style={{ fontSize: 10 }}>9.4% pred CTR</span></div>
            </div>
            <div>
              <label className="field-label">Headline · 2 lines, 9 chars/line</label>
              <div className="input-wrap" style={{ height: 'auto', padding: '6px 10px' }}>
                <span className="mono" style={{ fontSize: 12, color: 'var(--text-primary)', whiteSpace: 'pre-line' }}>GPT-5{'\n'}진짜인가?</span>
              </div>
            </div>
            <div>
              <label className="field-label">Sub-badge</label>
              <div className="input-wrap" style={{ height: 32, padding: '6px 10px' }}>
                <span className="mono" style={{ fontSize: 12, color: 'var(--text-primary)' }}>7월 출시</span>
              </div>
            </div>
            <div>
              <label className="field-label">Brand kit</label>
              <div className="select"><span style={{ flex: 1, fontSize: 12 }}>brandkit/v2 · default</span><span className="mono muted" style={{ fontSize: 10 }}>logo + 4 colors</span></div>
            </div>
          </div>

          <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid var(--border-hairline)' }}>
            <div className="rail-title">Predictor signals</div>
            <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 8, fontSize: 11 }}>
              {[
                { l: 'face contrast',     v: 0.92, c: 'var(--status-success)' },
                { l: 'text readability',  v: 0.88, c: 'var(--status-success)' },
                { l: 'color saturation',  v: 0.74, c: 'var(--accent-amber)' },
                { l: 'novelty (vs. niche)', v: 0.68, c: 'var(--accent-amber)' },
                { l: 'mobile legibility', v: 0.81, c: 'var(--status-success)' },
              ].map((s, i) => (
                <div key={i}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: 'var(--text-secondary)' }}>{s.l}</span>
                    <span className="mono tabnum" style={{ color: s.c }}>{s.v.toFixed(2)}</span>
                  </div>
                  <div style={{ marginTop: 2, height: 3, background: 'var(--bg-elevated)', borderRadius: 1.5, overflow: 'hidden' }}>
                    <div style={{ width: `${s.v * 100}%`, height: '100%', background: s.c }}/>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid var(--border-hairline)' }}>
            <div className="rail-title">YouTube preview</div>
            <div style={{ marginTop: 10, display: 'flex', gap: 10 }}>
              <div style={{ flex: '0 0 90px', aspectRatio: '16/9', borderRadius: 3, overflow: 'hidden', position: 'relative', border: '1px solid var(--border-hairline)' }}>
                <ThumbCompose variant={VARIANT_DATA[0]}/>
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 12, color: 'var(--text-primary)', fontWeight: 500, lineHeight: 1.3, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>
                  GPT-5는 정말 출시될까? 내부 정황 3가지
                </div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>오늘 채널 · 1.2k views · 2시간 전</div>
              </div>
            </div>
          </div>
        </aside>
      </div>

      <div style={{ padding: '12px 20px', borderTop: '1px solid var(--border-hairline)', background: 'var(--bg-surface)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn ghost sm">Open thumbnails/ folder</button>
          <button className="btn ghost sm">Export brandkit.json</button>
        </div>
        <div className="mono muted" style={{ fontSize: 11 }}>
          {okVariants.length} variants · 1280×720 · pred CTR avg {(okVariants.reduce((a, v) => a + v.ctr, 0) / Math.max(1, okVariants.length)).toFixed(1)}%
        </div>
      </div>
    </main>
  );
};

const Stage7NewRun = () => (
  <div className="sheet" style={{ width: 540 }}>
    <div className="sheet-header">
      <div className="sheet-title">
        <button className="btn icon">{Icon.back}</button>
        <span>New Run</span>
        <span className="crumb mono">· Stage 7 · thumbnailer</span>
      </div>
      <button className="btn primary">Generate<Kbd>⌘↵</Kbd></button>
    </div>
    <div className="sheet-body">
      <div>
        <label className="field-label">Source</label>
        <div className="select"><span className="mono" style={{ fontSize: 12, flex: 1 }}>final-1080p.mp4 · 8:08 · scene_01.png hook</span><span className="cost-chip"><span className="label">from</span><span>S6</span></span></div>
      </div>

      <div>
        <label className="field-label">Hook strategies <span className="cli">--strategies</span></label>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {HOOK_STRATEGIES.map((h, i) => (
            <div key={h.id} className={`checkbox ${i < 3 || i === 5 ? 'checked' : ''}`}>
              <span className="box"/>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 12 }}>{h.label}</div>
                <div className="mono muted" style={{ fontSize: 10 }}>{h.desc}</div>
              </div>
              <span className="mono tabnum" style={{ fontSize: 10, color: h.ctr > 8 ? 'var(--status-success)' : 'var(--text-muted)' }}>{h.ctr.toFixed(1)}%</span>
            </div>
          ))}
        </div>
      </div>

      <div>
        <label className="field-label">Brand kit <span className="cli">--brandkit</span></label>
        <div className="select"><span style={{ flex: 1, fontSize: 12 }}>brandkit/v2 · default</span><span className="mono muted" style={{ fontSize: 10 }}>logo · IBM Plex KR · 4 colors</span></div>
      </div>

      <div>
        <label className="field-label">Headline source</label>
        <div className="radio on"><span className="dot"/><span>From script · auto-extract hook</span></div>
        <div className="radio"><span className="dot"/><span>Custom · type now</span></div>
      </div>

      <div>
        <label className="field-label">A/B plan</label>
        <div className="checkbox checked"><span className="box"/><span>Auto-publish A/B test (24h, top 2)</span></div>
        <div className="checkbox"><span className="box"/><span>Stop early on p &lt; 0.05</span></div>
      </div>
    </div>
    <div className="sheet-footer">
      <span>Estimated: ~45s · 6 variants · ~$0.24</span>
      <span className="mono muted">1280×720 · sdxl + brandkit/v2</span>
    </div>
  </div>
);

Object.assign(window, { Stage7Thumbnailer, Stage7NewRun, ThumbCard, ThumbCompose });
