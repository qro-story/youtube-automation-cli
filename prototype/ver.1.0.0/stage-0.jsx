// Stage 0 screens — New Search sheet + Candidate card grid

const SAMPLE_CANDIDATES = [
  { rank: 1, vid: 'AFvgmyRDQDA', type: 'short', region: 'KR', dur: '0:34', title: '자신이 만든 AI 안경 테스트하다 생긴 일', channel: '쳐밀도', subs: '477', views: '1.4M', likes: '32K', score: 1430.9, eng: '2.3%', method: 'fallback' },
  { rank: 2, vid: 'kQ8sJDNm22', type: 'short', region: 'KR', dur: '0:48', title: '이완규 안가모임 녹취 풀버전 공개됐다', channel: '사안을 보는 눈', subs: '10.2K', views: '890K', likes: '24K', score: 89.4, eng: '1.8%', method: 'channel' },
  { rank: 3, vid: 'nC3xUVw00P', type: 'long', region: 'US', dur: '12:08', title: 'AI ETF 폭락 — Bloomberg 분석', channel: 'Bloomberg', subs: '2.1M', views: '410K', likes: '8.4K', score: 12.7, eng: '0.6%', method: 'channel' },
  { rank: 4, vid: 'PlF1Q8z47w', type: 'short', region: 'KR', dur: '0:41', title: 'GPT-5 진짜 출시일 — 5가지 정황 정리', channel: 'AI 큐레이터', subs: '34.8K', views: '720K', likes: '18K', score: 41.2, eng: '2.1%', method: 'channel' },
  { rank: 5, vid: 'Uj6C000vFx', type: 'short', region: 'KR', dur: '0:52', title: 'UAE가 한국 천궁 도입한 진짜 이유 | 감격의 눈물', channel: '국방 인사이트', subs: '892', views: '650K', likes: '21K', score: 22.6, eng: '3.2%', method: 'fallback' },
  { rank: 6, vid: 'mZ9pXkH8sR', type: 'long', region: 'KR', dur: '08:14', title: '주식 폭락장에서 살아남는 5가지 원칙', channel: '경제읽기', subs: '184K', views: '380K', likes: '12K', score: 18.4, eng: '1.4%', method: 'channel' },
  { rank: 7, vid: 'tH4vNbE2xL', type: 'short', region: 'KR', dur: '0:38', title: '폴란드 K2 전차 두 번째 인도식 현장', channel: '디펜스 투데이', subs: '2.8K', views: '520K', likes: '14K', score: 15.8, eng: '2.7%', method: 'fallback' },
  { rank: 8, vid: 'QZ7xKvNm91', type: 'short', region: 'US', dur: '0:55', title: 'Nvidia earnings — what Wall Street missed', channel: 'CNBC Now', subs: '480K', views: '290K', likes: '7.2K', score: 11.2, eng: '1.5%', method: 'channel' },
  { rank: 9, vid: 'aLp3HbDe5K', type: 'short', region: 'KR', dur: '0:44', title: '챗GPT 새 기능 한국어로 직접 써봤다', channel: 'AI 인사이트', subs: '24.1K', views: '264K', likes: '6.8K', score: 9.8, eng: '1.7%', method: 'channel' },
  { rank: 10, vid: 'fVm2YnQk04', type: 'long', region: 'KR', dur: '15:42', title: '삼성 HBM 점유율 — 마이크론 추격 어디까지', channel: '반도체 트래커', subs: '92K', views: '210K', likes: '4.1K', score: 8.4, eng: '1.0%', method: 'channel' },
  { rank: 11, vid: 'sN8jRpYz73', type: 'short', region: 'KR', dur: '0:37', title: '비트코인 또 떨어진다 — 9월의 데자뷰', channel: '코인 데일리', subs: '58K', views: '188K', likes: '4.8K', score: 7.6, eng: '1.3%', method: 'channel' },
  { rank: 12, vid: 'wK5xLBmA82', type: 'short', region: 'US', dur: '0:51', title: 'OpenAI Dev Day — top 3 takeaways', channel: 'TechCrunch', subs: '1.2M', views: '172K', likes: '3.6K', score: 6.9, eng: '0.9%', method: 'channel' },
];

// === Thumbnail (placeholder gradient + #rank + duration) ===
const VideoThumb = ({ rank, dur, region, type, ratio = '16/9', vid, color }) => {
  const palettes = [
    ['#3a2f25', '#1f1816'],  // warm
    ['#1c2733', '#0f1820'],  // blue
    ['#2a3326', '#1a1f17'],  // sage
    ['#332229', '#1f161c'],  // brick
    ['#2d2a35', '#1c1922'],  // violet
    ['#332e1c', '#1f1c10'],  // mustard
  ];
  const [c1, c2] = palettes[(rank - 1) % palettes.length];
  return (
    <div style={{
      aspectRatio: ratio,
      background: color || `linear-gradient(135deg, ${c1}, ${c2})`,
      borderRadius: '2px',
      position: 'relative',
      overflow: 'hidden',
      border: '1px solid var(--border-hairline)',
    }}>
      {/* film-grain hatch */}
      <div style={{
        position: 'absolute', inset: 0,
        backgroundImage: 'repeating-linear-gradient(45deg, rgba(255,255,255,0.02) 0 1px, transparent 1px 4px)',
      }}/>
      {/* center "video" mark */}
      <div style={{
        position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%,-50%)',
        fontFamily: 'var(--font-mono)', fontSize: 9, color: 'rgba(255,255,255,0.18)', letterSpacing: 2,
      }}>{vid}</div>
      {/* rank badge */}
      <div style={{
        position: 'absolute', top: 6, left: 6,
        fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 18, color: 'var(--accent-amber)',
        textShadow: '0 1px 4px rgba(0,0,0,0.6)', lineHeight: 1,
      }}>#{rank}</div>
      {/* type badge */}
      <div style={{
        position: 'absolute', top: 6, right: 6,
        fontFamily: 'var(--font-mono)', fontSize: 9, color: 'rgba(255,255,255,0.6)',
        background: 'rgba(0,0,0,0.4)', padding: '1px 5px', borderRadius: 2,
      }}>{type}</div>
      {/* duration · region */}
      <div style={{
        position: 'absolute', bottom: 5, right: 6,
        fontFamily: 'var(--font-mono)', fontSize: 10, color: 'rgba(255,255,255,0.85)',
        background: 'rgba(0,0,0,0.55)', padding: '1px 5px', borderRadius: 2,
      }}>{dur} · {region}</div>
    </div>
  );
};

// === Candidate card ===
const CandidateCard = ({ c, selected, onToggle }) => {
  const fallback = c.method === 'fallback';
  return (
    <div className="card" style={{
      padding: 0,
      borderColor: selected ? 'var(--accent-amber)' : 'var(--border-hairline)',
      boxShadow: selected ? '0 0 0 1px var(--accent-amber-soft)' : 'none',
      display: 'flex', flexDirection: 'column',
    }}>
      <div style={{ padding: 6 }}>
        <VideoThumb rank={c.rank} dur={c.dur} region={c.region} type={c.type} vid={c.vid} />
      </div>
      <div style={{ padding: '4px 12px 12px', display: 'flex', flexDirection: 'column', gap: 8, flex: 1 }}>
        <div className="display" style={{ fontSize: 14, lineHeight: '18px', color: 'var(--text-primary)', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', minHeight: 36, textWrap: 'pretty' }}>
          {c.title}
        </div>
        <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
          {c.channel} <span className="muted">·</span> <span className="mono tabnum">{c.subs}</span> <span className="muted">subs</span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 0, borderTop: '1px solid var(--border-hairline)', paddingTop: 8, marginTop: 'auto' }}>
          <div>
            <div className="mono tabnum" style={{ fontSize: 13, color: 'var(--text-primary)' }}>{c.views}</div>
            <div style={{ fontSize: 9, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 1 }}>views</div>
          </div>
          <div>
            <div className="mono tabnum" style={{ fontSize: 13, color: 'var(--text-secondary)' }}>{c.likes}</div>
            <div style={{ fontSize: 9, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 1 }}>likes</div>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, paddingTop: 4 }}>
          <LED tone={fallback ? 'blueprint' : 'amber'} size="sm" still />
          <div className="display-bold tabnum" style={{ fontSize: 22, color: fallback ? 'var(--data-blueprint)' : 'var(--accent-amber)', lineHeight: 1 }}>
            {c.score.toFixed(1)}
          </div>
          <div style={{ fontSize: 10, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 1 }}>outlier</div>
          <div className="spacer" />
          <div className="mono tabnum" style={{ fontSize: 11, color: 'var(--text-secondary)' }}>{c.eng}</div>
        </div>
        {fallback && (
          <div style={{ fontSize: 10, color: 'var(--data-blueprint)', fontFamily: 'var(--font-mono)', marginTop: -4 }}>
            via fallback_performance_index
          </div>
        )}
        <div className={`checkbox ${selected ? 'on' : ''}`} style={{ marginTop: 4, padding: '6px 0', borderTop: '1px solid var(--border-hairline)' }}>
          <span className="box" />
          <span style={{ fontSize: 11 }}>Select for Stage 1</span>
        </div>
      </div>
    </div>
  );
};

// === Skeleton card (loading) ===
const SkeletonCard = () => (
  <div className="card scanline" style={{ padding: 6, display: 'flex', flexDirection: 'column', gap: 8 }}>
    <div className="skel" style={{ aspectRatio: '16/9' }}/>
    <div style={{ padding: '4px 6px 6px', display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div className="skel" style={{ height: 14, width: '90%' }}/>
      <div className="skel" style={{ height: 10, width: '60%' }}/>
      <div className="skel" style={{ height: 24, width: '50%', marginTop: 8 }}/>
    </div>
  </div>
);

// === Stage 0 candidate grid (canvas section) ===
const Stage0Grid = ({ state = 'results', selected = [1, 4, 5, 7, 11] }) => {
  return (
    <main className="col" style={{ flex: 1, minWidth: 0, background: 'var(--bg-base)' }}>
      {/* header */}
      <div className="panel-header">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div className="panel-title">
            Stage 0 <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>·</span> <span style={{ fontFamily: 'var(--font-mono)', fontSize: 16, color: 'var(--accent-amber)' }}>"AI 뉴스"</span>
          </div>
          <div style={{ display: 'flex', gap: 12, alignItems: 'center', fontSize: 12, color: 'var(--text-muted)' }}>
            {state === 'loading' ? (
              <>
                <span className="badge running"><LED tone="amber" size="sm" />scoring</span>
                <span className="mono">phase 3 of 4 · ETA ~24s</span>
              </>
            ) : state === 'cache' ? (
              <>
                <span className="badge cached"><span style={{display:'inline-flex'}}>{Icon.cache}</span>cached</span>
                <span className="mono">30 candidates · quota 0 · 12분 전 fetch</span>
                <button className="btn ghost sm" style={{ height: 20, fontSize: 10, padding: '0 8px' }}>{Icon.refresh}<span style={{marginLeft:4}}>Refresh</span></button>
              </>
            ) : state === 'empty' || state === 'error' ? (
              <span className="mono">0 candidates · quota 480 · 24s</span>
            ) : (
              <span className="mono">30 candidates · quota 480 · 2분 14초 전</span>
            )}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Sort</span>
          <div className="select" style={{ height: 26, fontSize: 12 }}>outlier</div>
          <span style={{ fontSize: 11, color: 'var(--text-muted)', marginLeft: 6 }}>Type</span>
          <div className="select" style={{ height: 26, fontSize: 12 }}>all</div>
          <span style={{ fontSize: 11, color: 'var(--text-muted)', marginLeft: 6 }}>Region</span>
          <div className="select" style={{ height: 26, fontSize: 12 }}>all</div>
          <div style={{ width: 12 }}/>
          <button
            className={`btn ${state === 'results' || state === 'cache' ? 'primary' : 'primary'}`}
            aria-disabled={!(selected.length > 0 && (state === 'results' || state === 'cache'))}
          >
            Send selected {Icon.arrow}<Kbd>⌘↵</Kbd>
          </button>
        </div>
      </div>

      {/* body */}
      <div style={{ flex: 1, padding: 20, overflow: 'auto', minHeight: 0 }}>
        {state === 'loading' && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 16 }}>
            {Array.from({ length: 8 }).map((_, i) => <SkeletonCard key={i} />)}
          </div>
        )}
        {(state === 'results' || state === 'cache') && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 16 }}>
            {SAMPLE_CANDIDATES.map(c => (
              <CandidateCard key={c.rank} c={c} selected={selected.includes(c.rank)} />
            ))}
          </div>
        )}
        {state === 'empty' && (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', gap: 16, padding: 40 }}>
            <div style={{ fontFamily: 'var(--font-display)', fontWeight: 500, fontSize: 28, color: 'var(--text-secondary)', textAlign: 'center', maxWidth: 480 }}>No outliers above the threshold.</div>
            <div style={{ fontSize: 13, color: 'var(--text-muted)', maxWidth: 420, textAlign: 'center', lineHeight: 1.5 }}>
              현재 임계값으로는 후보 영상이 0건입니다. min-views / min-likes 를 낮추거나 lookback 을 늘려 다시 시도해 보세요.
            </div>
            <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
              <button className="btn primary">Lower thresholds &amp; retry</button>
              <button className="btn ghost">Open New Search</button>
            </div>
          </div>
        )}
        {state === 'error' && (
          <div style={{ display: 'flex', justifyContent: 'center', paddingTop: 40 }}>
            <div className="card" style={{
              maxWidth: 540, borderColor: 'var(--status-error)',
              background: 'var(--status-error-soft)', padding: 20,
            }}>
              <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                <div style={{ width: 6, alignSelf: 'stretch', background: 'var(--status-error)', borderRadius: 1 }}/>
                <div style={{ flex: 1 }}>
                  <div style={{ fontFamily: 'var(--font-display)', fontWeight: 500, fontSize: 16, color: 'var(--text-primary)', marginBottom: 6 }}>
                    YouTube API unreachable
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                    <span className="mono" style={{color:'var(--status-error)'}}>HTTPSConnectionPool(host='www.googleapis.com')</span> · max retries exceeded.<br/>
                    CLI 도 같은 에러를 받습니다. 네트워크 또는 GCP 상태를 확인하세요.
                  </div>
                  <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
                    <button className="btn primary sm">{Icon.refresh}<span style={{marginLeft:6}}>Retry</span></button>
                    <button className="btn ghost sm">View error log</button>
                    <button className="btn ghost sm">Open Settings</button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </main>
  );
};

// === Stage 0 New Search sheet ===
const Stage0NewSearch = ({ state = 'idle' }) => {
  const quotaPct = state === 'quota-warn' ? 92 : 12.4;
  return (
    <div className="sheet" style={{ width: 520 }}>
      <div className="sheet-header">
        <div className="sheet-title">
          <button className="btn icon">{Icon.back}</button>
          <span>New Search</span>
          <span className="crumb mono">· Stage 0 · scraper</span>
        </div>
        <button className="btn primary" aria-disabled={state === 'validating' || state === 'error'}>
          Run<Kbd>⌘↵</Kbd>
        </button>
      </div>
      <div className="sheet-body">
        <div>
          <label className="field-label">
            Keyword <span className="cli">--query</span>
          </label>
          <input
            className={`input ${state === 'validating' ? 'warning' : 'focused'}`}
            defaultValue={state === 'validating' ? '' : 'AI 뉴스'}
            placeholder="검색어 한 개"
          />
          <div className="field-help">한국어 또는 영문. 1개만.</div>
          {state === 'validating' && (
            <div className="field-help" style={{ color: 'var(--status-warning)', display: 'flex', gap: 5, alignItems: 'center', marginTop: 6 }}>
              {Icon.warn} keyword required
            </div>
          )}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div>
            <label className="field-label">Lookback <span className="cli">--days</span></label>
            <div className="select" style={{ width: '100%' }}>30 days</div>
          </div>
          <div>
            <label className="field-label">Type <span className="cli">--type</span></label>
            <div className="select" style={{ width: '100%' }}>Long + Short</div>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div>
            <label className="field-label">Regions <span className="cli">--region</span></label>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center', height: 32, padding: '0 8px', background: 'var(--bg-elevated)', border: '1px solid var(--border-hairline)', borderRadius: 4 }}>
              <span className="chip on">KR</span>
              <span className="chip on">US</span>
              <span className="chip add">{Icon.plus}</span>
            </div>
          </div>
          <div>
            <label className="field-label">Top N <span className="cli">--top</span></label>
            <div style={{ display: 'flex', alignItems: 'stretch', height: 32, background: 'var(--bg-elevated)', border: '1px solid var(--border-hairline)', borderRadius: 4 }}>
              <input className="mono tabnum" style={{ flex: 1, background: 'transparent', border: 0, padding: '0 10px', color: 'var(--text-primary)', fontSize: 14 }} defaultValue="30" />
              <button className="btn icon" style={{ height: 30, width: 22, color: 'var(--text-muted)' }}>◄</button>
              <button className="btn icon" style={{ height: 30, width: 22, color: 'var(--text-muted)' }}>►</button>
            </div>
          </div>
        </div>

        <details>
          <summary style={{ cursor: 'default', fontSize: 12, color: 'var(--text-secondary)', userSelect: 'none', listStyle: 'none', display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ fontSize: 9, color: 'var(--text-muted)' }}>▸</span>
            Advanced
            <span className="mono muted" style={{ fontSize: 10 }}>--min-views · --min-likes · --output · --no-cache</span>
          </summary>
        </details>
      </div>
      <div className="sheet-footer">
        {state === 'error' ? (
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', color: 'var(--status-error)', flex: 1 }}>
            {Icon.warn}
            <span style={{ fontSize: 12 }}>YOUTUBE_API_KEY 가 .env 에 없음</span>
            <span className="spacer" />
            <button className="btn ghost sm">Open Settings</button>
          </div>
        ) : state === 'quota-warn' ? (
          <>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--status-warning)' }}>
              {Icon.warn}
              <span>Estimated quota: ~480 units · today 9,200 / 10,000</span>
            </div>
            <div className="row gap-3">
              <div style={{ width: 80, height: 3, background: 'var(--bg-base)', borderRadius: 1.5, overflow: 'hidden' }}>
                <div style={{ width: `${quotaPct}%`, height: '100%', background: 'var(--status-warning)' }}/>
              </div>
              <span className="warning-c">{quotaPct}%</span>
            </div>
          </>
        ) : (
          <>
            <span>Estimated quota: ~480 units · ~$0.00</span>
            <div className="row gap-3">
              <span>Today used</span>
              <span style={{ color: 'var(--text-secondary)' }}>1,240 / 10,000</span>
              <div style={{ width: 60, height: 3, background: 'var(--bg-base)', borderRadius: 1.5, overflow: 'hidden' }}>
                <div style={{ width: `${quotaPct}%`, height: '100%', background: 'var(--accent-amber)' }}/>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

Object.assign(window, { Stage0Grid, Stage0NewSearch, CandidateCard, SAMPLE_CANDIDATES, VideoThumb, SkeletonCard });
