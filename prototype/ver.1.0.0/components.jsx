// Shared components — atoms + shell pieces for yt-automation Console

// === ICONS (inline SVG, 14px default) ===
const Icon = {
  search: <svg width="14" height="14" viewBox="0 0 14 14" fill="none"><circle cx="6" cy="6" r="4" stroke="currentColor" strokeWidth="1.4"/><path d="M9 9l3 3" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/></svg>,
  cog: <svg width="14" height="14" viewBox="0 0 14 14" fill="none"><circle cx="7" cy="7" r="2.2" stroke="currentColor" strokeWidth="1.3"/><path d="M7 1v2M7 11v2M1 7h2M11 7h2M2.7 2.7l1.4 1.4M9.9 9.9l1.4 1.4M2.7 11.3l1.4-1.4M9.9 4.1l1.4-1.4" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round"/></svg>,
  command: <svg width="11" height="11" viewBox="0 0 11 11" fill="none"><path d="M3 1.5a1.5 1.5 0 1 0 0 3h5a1.5 1.5 0 1 0 0-3v5a1.5 1.5 0 1 0 0 3H3a1.5 1.5 0 1 0 0-3z" stroke="currentColor" strokeWidth="1.1"/></svg>,
  arrow: <svg width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="M3 6h6M6.5 3.5L9 6l-2.5 2.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"/></svg>,
  back: <svg width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="M9 6H3M5.5 3.5L3 6l2.5 2.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"/></svg>,
  warn: <svg width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="M6 1.5L11 10H1z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" fill="none"/><path d="M6 5v2.5M6 8.7v.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/></svg>,
  check: <svg width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="M2.5 6.5l2.5 2.5L9.5 3.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"/></svg>,
  cross: <svg width="10" height="10" viewBox="0 0 10 10" fill="none"><path d="M2 2l6 6M8 2l-6 6" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/></svg>,
  refresh: <svg width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="M2 6a4 4 0 0 1 7-2.7M10 6a4 4 0 0 1-7 2.7M9 1v2.5H6.5M3 11V8.5H5.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" fill="none"/></svg>,
  play: <svg width="10" height="10" viewBox="0 0 10 10" fill="currentColor"><path d="M2 1.5L9 5L2 8.5z"/></svg>,
  cache: <svg width="12" height="12" viewBox="0 0 12 12" fill="none"><ellipse cx="6" cy="3" rx="4" ry="1.5" stroke="currentColor" strokeWidth="1.2"/><path d="M2 3v6c0 .8 1.8 1.5 4 1.5s4-.7 4-1.5V3M2 6c0 .8 1.8 1.5 4 1.5s4-.7 4-1.5" stroke="currentColor" strokeWidth="1.2"/></svg>,
  drag: <svg width="10" height="14" viewBox="0 0 10 14" fill="currentColor"><circle cx="3" cy="3" r="1"/><circle cx="7" cy="3" r="1"/><circle cx="3" cy="7" r="1"/><circle cx="7" cy="7" r="1"/><circle cx="3" cy="11" r="1"/><circle cx="7" cy="11" r="1"/></svg>,
  plus: <svg width="10" height="10" viewBox="0 0 10 10" fill="none"><path d="M5 2v6M2 5h6" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/></svg>,
};

// === LED ===
const LED = ({ tone = 'amber', size = 'md', still = false, style }) => {
  const cls = `led ${tone}${still && tone === 'amber' ? '-still' : ''} ${size === 'sm' ? 'sm' : ''}`;
  return <span className={cls} style={style} />;
};

// === Status Badge ===
const StatusBadge = ({ status, children }) => (
  <span className={`badge ${status}`}>
    {status === 'running' && <LED tone="amber" size="sm" />}
    {status === 'success' && <LED tone="success" size="sm" still />}
    {status === 'error' && <LED tone="error" size="sm" still />}
    {status === 'queued' && <LED tone="queued" size="sm" still />}
    {children}
  </span>
);

// === Cost chip ===
const CostChip = ({ amount, label = '$' }) => (
  <span className="cost-chip">
    <span className="label">{label}</span>
    <span className="mono">{amount}</span>
  </span>
);

// === Kbd hint ===
const Kbd = ({ children }) => <span className="kbd">{children}</span>;

// === Cmd K hint ===
const CmdKHint = () => (
  <span className="cmdk-hint">
    <span style={{ fontSize: 11 }}>⌘</span>K
  </span>
);

// === Window chrome (Tauri/Electron-style) ===
const Window = ({ children, runningLabel, runningPct, projectName = "youtube-automation" }) => (
  <div className="window">
    <div className="titlebar">
      <div className="traffic-lights">
        <span className="tl red"></span>
        <span className="tl yellow"></span>
        <span className="tl green"></span>
      </div>
      <div className="titlebar-center">
        <span className="titlebar-app">yt-automation</span>
        <span className="titlebar-sep">·</span>
        <span className="mono" style={{ fontSize: 11 }}>{projectName}</span>
        {runningLabel && (
          <>
            <span className="titlebar-sep">·</span>
            <span className="menubar-status">
              <LED tone="amber" size="sm" />
              <span>{runningLabel}</span>
              {runningPct != null && <span className="muted">· {runningPct}%</span>}
            </span>
          </>
        )}
      </div>
      <div className="titlebar-right">
        <CmdKHint />
        <button className="btn icon" aria-label="settings">{Icon.cog}</button>
      </div>
    </div>
    <div className="menubar">
      <span className="menubar-item">File</span>
      <span className="menubar-item">Edit</span>
      <span className="menubar-item">Stage</span>
      <span className="menubar-item">Run</span>
      <span className="menubar-item">View</span>
      <span className="menubar-item">Window</span>
      <span className="menubar-item">Help</span>
      <span className="menubar-spacer" />
      <span className="mono" style={{ fontSize: 10, color: 'var(--text-muted)' }}>
        sqlite · data/yt.db
      </span>
    </div>
    {children}
  </div>
);

// === Stage rail ===
const STAGES = [
  { n: 0, name: 'Scraper',       pkg: 'yt_scraper',      thumb: 'scraper' },
  { n: 1, name: 'Benchmarker',   pkg: 'yt_benchmarker',  thumb: 'brief' },
  { n: 2, name: 'Scriptwriter',  pkg: 'yt_scriptwriter', thumb: 'script' },
  { n: 3, name: 'TTS',           pkg: 'yt_tts',          thumb: 'wave' },
  { n: 4, name: 'Storyboarder',  pkg: 'yt_storyboarder', thumb: 'board' },
  { n: 5, name: 'Imager',        pkg: 'yt_imager',       thumb: 'img' },
  { n: 6, name: 'Editor',        pkg: 'yt_editor',       thumb: 'video' },
  { n: 7, name: 'Thumbnailer',   pkg: 'yt_thumbnailer',  thumb: 'thumb' },
];

const StageThumb = ({ kind }) => {
  const styles = { width: 24, height: 24 };
  if (kind === 'scraper') return <div className="thumb" style={{ ...styles, background: '#1a2330', borderColor: 'var(--data-blueprint)' }}><div style={{ position: 'absolute', inset: 3, border: '1px solid #2d4256' }}/><div style={{ position: 'absolute', top: 4, left: 5, right: 5, height: 1, background: 'var(--data-blueprint)' }}/><div style={{ position: 'absolute', top: 8, left: 5, width: 8, height: 1, background: 'var(--data-blueprint)' }}/><div style={{ position: 'absolute', top: 12, left: 5, right: 7, height: 1, background: 'var(--text-muted)' }}/></div>;
  if (kind === 'brief') return <div className="thumb" style={styles}><div style={{ padding: 3 }}><div style={{ height: 2, background: 'var(--text-muted)', marginBottom: 2 }}/><div style={{ height: 1, background: 'var(--text-muted)', opacity: 0.6, marginBottom: 1 }}/><div style={{ height: 1, background: 'var(--text-muted)', opacity: 0.6, marginBottom: 1 }}/><div style={{ height: 1, background: 'var(--text-muted)', opacity: 0.4, width: '60%' }}/></div></div>;
  if (kind === 'script') return <div className="thumb" style={styles}><div style={{ padding: '2px 3px', fontFamily: 'var(--font-mono)', fontSize: 7, color: 'var(--text-muted)', lineHeight: '8px' }}>##<br/>##<br/>##</div></div>;
  if (kind === 'wave') return <div className="thumb" style={styles}><div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-around', height: '100%', padding: '0 3px' }}>{[3,7,5,9,4,6,3].map((h,i)=><div key={i} style={{ width: 1.5, height: h, background: 'var(--data-blueprint)' }}/>)}</div></div>;
  if (kind === 'board') return <div className="thumb" style={styles}><div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gridTemplateRows: '1fr 1fr', gap: 1, padding: 2, height: '100%' }}>{[0,1,2,3].map(i=><div key={i} style={{ background: i<2?'#2a3340':'#1f2229', borderRadius: 1 }}/>)}</div></div>;
  if (kind === 'img') return <div className="thumb" style={{ ...styles, background: 'linear-gradient(135deg, #2a3a52, #4a3625)' }}><div style={{ position: 'absolute', bottom: 2, right: 2, width: 6, height: 6, borderRadius: '50%', background: 'var(--accent-amber)', opacity: 0.6 }}/></div>;
  if (kind === 'video') return <div className="thumb" style={styles}><div style={{ position: 'absolute', inset: 2, background: '#1a2230', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><div style={{ width: 0, height: 0, borderLeft: '5px solid var(--text-secondary)', borderTop: '3px solid transparent', borderBottom: '3px solid transparent', marginLeft: 1 }}/></div></div>;
  if (kind === 'thumb') return <div className="thumb" style={{ ...styles, background: '#3a1f1c' }}><div style={{ padding: 2, fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 10, color: 'var(--accent-amber)', textAlign: 'center', lineHeight: '20px' }}>99%</div></div>;
  return <div className="thumb" style={styles}/>;
};

const RailItem = ({ stage, status, active, ranLabel }) => {
  const ledMap = { running: 'amber', success: 'success', error: 'error', queued: 'queued', cached: 'muted', idle: 'dim' };
  return (
    <div className={`rail-item ${active ? 'active' : ''}`} data-screen-label={`Stage ${stage.n} rail`}>
      <span className="num mono">0{stage.n}</span>
      <div className="name">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span>{stage.name}</span>
          {status && status !== 'idle' && <LED tone={ledMap[status]} size="sm" still={status !== 'running'} />}
        </div>
        <span className="pkg">{stage.pkg}</span>
      </div>
      {ranLabel ? (
        <span className="mono" style={{ fontSize: 9, color: 'var(--text-muted)' }}>{ranLabel}</span>
      ) : (
        <StageThumb kind={stage.thumb} />
      )}
    </div>
  );
};

const StageRail = ({ activeStage = 0, statuses = {} }) => (
  <aside className="rail">
    <div className="rail-header">
      <span className="rail-title">Pipeline</span>
      <button className="btn icon sm" aria-label="new" title="cmd+N">{Icon.plus}</button>
    </div>
    <div className="rail-list">
      {STAGES.map(s => (
        <RailItem
          key={s.n}
          stage={s}
          status={statuses[s.n] || 'idle'}
          active={activeStage === s.n}
          ranLabel={statuses[s.n + '_label']}
        />
      ))}
    </div>
    <div className="rail-footer">
      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
        <span>API quota today</span>
        <span className="mono secondary">1,240 / 10,000</span>
      </div>
      <div style={{ height: 3, background: 'var(--bg-elevated)', borderRadius: 1.5, overflow: 'hidden' }}>
        <div style={{ width: '12.4%', height: '100%', background: 'var(--accent-amber)' }}/>
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 4 }}>
        <span>Claude this month</span>
        <span className="mono secondary">$4.81</span>
      </div>
    </div>
  </aside>
);

// === Activity feed ===
const FeedEntry = ({ ts, children, meta }) => (
  <div className="feed-entry">
    <span className="ts">{ts}</span>
    <div>
      <div className="body">{children}</div>
      {meta && <div className="meta">{meta}</div>}
    </div>
  </div>
);

const ActivityFeed = ({ entries }) => (
  <aside className="feed">
    <div className="feed-header">
      <span className="feed-title">Activity</span>
      <button className="btn icon sm">{Icon.refresh}</button>
    </div>
    <div className="feed-list">
      {entries.map((e, i) => <FeedEntry key={i} ts={e.ts} meta={e.meta}>{e.body}</FeedEntry>)}
    </div>
  </aside>
);

const DEFAULT_FEED = [
  { ts: '11:04:21', body: <><strong>stage 1</strong> · brief drafting <span className="amber">●</span></>, meta: <><CostChip amount="0.04" /><span className="mono muted" style={{fontSize:10}}>pass 2/2</span></> },
  { ts: '11:03:55', body: <><strong>stage 1</strong> · patterns ready <span className="success-c">✓</span></>, meta: <><CostChip amount="0.04" /><span className="mono muted" style={{fontSize:10}}>8 patterns</span></> },
  { ts: '11:02:38', body: <><strong>stage 0 → 1</strong> · 5 candidates queued</>, meta: <span className="mono muted" style={{fontSize:10}}>AI 뉴스 · top 5</span> },
  { ts: '10:58:14', body: <><strong>stage 0</strong> · "AI 뉴스" · 30 candidates <span className="success-c">✓</span></>, meta: <><span className="badge cached" style={{fontSize:10}}><span className="mono">cached</span></span><span className="mono muted" style={{fontSize:10}}>quota 0</span></> },
  { ts: '10:42:09', body: <><strong>stage 0</strong> · "주식 폭락" · 30 candidates <span className="success-c">✓</span></>, meta: <span className="mono muted" style={{fontSize:10}}>quota 480 · 24s</span> },
  { ts: '10:31:47', body: <><strong>stage 6</strong> · render complete <span className="success-c">✓</span></>, meta: <><CostChip amount="0.32" /><span className="mono muted" style={{fontSize:10}}>K2 전차 · 4m 12s</span></> },
  { ts: '09:14:02', body: <><strong>stage 0</strong> · "K2 전차" · 30 candidates <span className="success-c">✓</span></>, meta: <span className="mono muted" style={{fontSize:10}}>quota 480 · 28s</span> },
  { ts: '08:52:30', body: <><strong>stage 5</strong> · 24 images generated <span className="success-c">✓</span></>, meta: <><CostChip amount="1.20" /><span className="mono muted" style={{fontSize:10}}>flux · 9:16</span></> },
];

// Export to window
Object.assign(window, { Icon, LED, StatusBadge, CostChip, Kbd, CmdKHint, Window, StageRail, ActivityFeed, DEFAULT_FEED, STAGES, RailItem, StageThumb, FeedEntry });
