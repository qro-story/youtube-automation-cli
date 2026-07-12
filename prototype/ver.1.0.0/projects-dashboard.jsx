// Projects dashboard — "Home" view across all yt-auto projects

const PROJECTS = [
  {
    slug: 'ai-news-20260507-103000',
    title: 'GPT-5는 정말 출시될까?',
    query: 'AI 뉴스',
    created: '오늘 10:30',
    updated: '방금',
    stage: 7, status: 'running',  stageStatus: 'thumbnailer · 2/6 generating',
    cost: 4.82, mins: 32, runs: 14,
    pinned: true,
  },
  {
    slug: 'k2-tank-20260506-091400',
    title: 'K2 전차 수출 어디까지 가나',
    query: 'K2 전차',
    created: '어제 09:14',
    updated: '14h 전',
    stage: 7, status: 'success',  stageStatus: 'published · 1.2k views',
    cost: 6.14, mins: 41, runs: 21,
  },
  {
    slug: 'stock-crash-20260506-104200',
    title: '주식 폭락의 이유',
    query: '주식 폭락',
    created: '어제 10:42',
    updated: '12h 전',
    stage: 0, status: 'error',    stageStatus: 'QuotaExceeded · stuck on stage 0',
    cost: 0.00, mins: 2, runs: 1,
  },
  {
    slug: 'rate-cut-20260505-184400',
    title: '연준 금리 인하 신호',
    query: '연준 금리',
    created: '2일 전',
    updated: '2일 전',
    stage: 5, status: 'queued',   stageStatus: 'paused · waiting for review',
    cost: 2.41, mins: 18, runs: 8,
  },
  {
    slug: 'world-cup-20260504-211200',
    title: '월드컵 조 추첨 정리',
    query: '월드컵 조 추첨',
    created: '3일 전',
    updated: '3일 전',
    stage: 7, status: 'success',  stageStatus: 'published · 8.4k views',
    cost: 5.92, mins: 38, runs: 19,
  },
  {
    slug: 'iphone-rumor-20260503-082000',
    title: '아이폰 17 루머 모음',
    query: '아이폰 17',
    created: '4일 전',
    updated: '4일 전',
    stage: 6, status: 'success',  stageStatus: 'rendered · awaiting thumbnail',
    cost: 3.71, mins: 27, runs: 11,
  },
  {
    slug: 'bts-comeback-20260502',
    title: 'BTS 컴백 분석',
    query: 'BTS 컴백',
    created: '5일 전',
    updated: '5일 전',
    stage: 4, status: 'cached',   stageStatus: 'storyboard cached · ready to imager',
    cost: 1.24, mins: 14, runs: 6,
  },
  {
    slug: 'ces2026-recap-20260501',
    title: 'CES 2026 하이라이트',
    query: 'CES 2026',
    created: '6일 전',
    updated: '6일 전',
    stage: 2, status: 'idle',     stageStatus: 'script draft · not adopted',
    cost: 0.32, mins: 6, runs: 3,
  },
  {
    slug: 'samsung-earnings-20260430',
    title: '삼성전자 실적 발표',
    query: '삼성전자 실적',
    created: '1주 전',
    updated: '1주 전',
    stage: 7, status: 'success',  stageStatus: 'published · 4.1k views',
    cost: 4.55, mins: 33, runs: 16,
  },
  {
    slug: 'fed-pivot-20260428',
    title: '연준 피벗 시그널',
    query: '연준 피벗',
    created: '11일 전',
    updated: '11일 전',
    stage: 7, status: 'archived', stageStatus: 'archived',
    cost: 5.81, mins: 39, runs: 18,
    archived: true,
  },
];

const STAGE_NAMES = ['Scraper', 'Benchmark', 'Script', 'TTS', 'Storybd', 'Imager', 'Editor', 'Thumb'];

const StageProgressBar = ({ stage, status }) => {
  const statusColor = {
    running:  'var(--accent-amber)',
    success:  'var(--status-success)',
    error:    'var(--status-error)',
    queued:   'var(--text-muted)',
    cached:   'var(--text-muted)',
    idle:     'var(--text-muted)',
    archived: 'var(--text-muted)',
  }[status];
  return (
    <div style={{ display: 'flex', gap: 2, height: 4, width: '100%' }}>
      {Array.from({ length: 8 }).map((_, i) => {
        const filled = i < stage;
        const current = i === stage && status === 'running';
        return (
          <div key={i} style={{
            flex: 1, height: '100%', borderRadius: 1,
            background: filled ? statusColor : (current ? statusColor : 'var(--bg-elevated)'),
            opacity: current ? 1 : (filled ? 1 : 0.4),
            animation: current ? 'pulse 1.4s ease-in-out infinite' : 'none',
          }}/>
        );
      })}
    </div>
  );
};

const StatusDot = ({ status }) => {
  const map = {
    running:  { tone: 'amber',   label: 'running',  still: false },
    success:  { tone: 'success', label: 'ok',       still: true  },
    error:    { tone: 'error',   label: 'error',    still: true  },
    queued:   { tone: 'muted',   label: 'queued',   still: true  },
    cached:   { tone: 'muted',   label: 'cached',   still: true  },
    idle:     { tone: 'dim',     label: 'idle',     still: true  },
    archived: { tone: 'dim',     label: 'archived', still: true  },
  };
  const it = map[status] || map.idle;
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--text-secondary)' }}>
      <LED tone={it.tone} size="sm" still={it.still}/>{it.label}
    </span>
  );
};

const ProjectRow = ({ p, focused }) => (
  <div style={{
    display: 'grid',
    gridTemplateColumns: '24px 1.6fr 1.2fr 110px 80px 60px 110px 90px',
    gap: 14, alignItems: 'center', padding: '12px 16px',
    borderBottom: '1px solid var(--border-hairline)',
    background: focused ? 'var(--accent-amber-soft)' : 'transparent',
    borderLeft: focused ? '2px solid var(--accent-amber)' : '2px solid transparent',
    cursor: 'default',
    opacity: p.archived ? 0.55 : 1,
  }}>
    {/* pinned indicator */}
    <span style={{ color: p.pinned ? 'var(--accent-amber)' : 'var(--text-muted)', fontSize: 11 }}>
      {p.pinned ? '★' : ''}
    </span>

    {/* title + slug */}
    <div style={{ minWidth: 0 }}>
      <div style={{ fontFamily: 'var(--font-display)', fontWeight: 500, fontSize: 13, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        {p.title}
      </div>
      <div className="mono" style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        ~/projects/{p.slug}
      </div>
    </div>

    {/* current stage info */}
    <div style={{ minWidth: 0 }}>
      <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 6 }}>
        <span className="mono" style={{ fontSize: 10, color: 'var(--text-muted)' }}>0{p.stage}</span>
        <span style={{ fontFamily: 'var(--font-display)', fontSize: 12, color: 'var(--text-secondary)' }}>{STAGE_NAMES[p.stage]}</span>
      </div>
      <StageProgressBar stage={p.stage} status={p.status}/>
      <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 6, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        {p.stageStatus}
      </div>
    </div>

    {/* status */}
    <StatusDot status={p.status}/>

    {/* cost */}
    <span className="mono tabnum" style={{ fontSize: 12, color: 'var(--text-secondary)', textAlign: 'right' }}>
      ${p.cost.toFixed(2)}
    </span>

    {/* runs */}
    <span className="mono tabnum" style={{ fontSize: 11, color: 'var(--text-muted)', textAlign: 'right' }}>
      {p.runs}
    </span>

    {/* updated */}
    <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
      {p.updated}
    </span>

    {/* actions */}
    <div style={{ display: 'flex', gap: 4, justifyContent: 'flex-end' }}>
      <button className="btn ghost sm" style={{ padding: '2px 8px', fontSize: 10 }}>Open</button>
      <button className="btn icon" style={{ width: 22, height: 22, fontSize: 11 }}>⋯</button>
    </div>
  </div>
);

const ProjectsDashboard = ({ state = 'default' }) => {
  const empty = state === 'empty';
  const filter = state === 'filter-error' ? 'error' : null;

  let rows = PROJECTS;
  if (filter) rows = rows.filter(p => p.status === filter);

  // aggregate stats
  const today = PROJECTS.filter(p => p.updated.includes('오늘') || p.updated === '방금' || p.updated.includes('h 전'));
  const totalSpend = PROJECTS.reduce((s, p) => s + p.cost, 0);
  const todaySpend = today.reduce((s, p) => s + p.cost, 0);
  const running = PROJECTS.filter(p => p.status === 'running').length;
  const errored = PROJECTS.filter(p => p.status === 'error').length;
  const published = PROJECTS.filter(p => p.stageStatus.includes('published')).length;

  return (
    <main className="col" style={{ flex: 1, minWidth: 0, background: 'var(--bg-base)' }}>
      {/* Hero header */}
      <div style={{ padding: '24px 28px 18px', borderBottom: '1px solid var(--border-hairline)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 18 }}>
          <div>
            <div className="mono" style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.1em' }}>
              ~/projects
            </div>
            <h1 style={{ margin: '6px 0 0', fontFamily: 'var(--font-display)', fontWeight: 500, fontSize: 26, letterSpacing: '-0.02em', color: 'var(--text-primary)' }}>
              All projects
            </h1>
            <div style={{ marginTop: 6, fontSize: 13, color: 'var(--text-secondary)' }}>
              {PROJECTS.length} projects · <span className="mono">{running} running</span> · <span className="mono">{published} published</span>
              {errored > 0 && <> · <span className="mono" style={{ color: 'var(--status-error)' }}>{errored} error</span></>}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn ghost sm">{Icon.refresh}<span style={{ marginLeft: 4 }}>Refresh</span></button>
            <button className="btn primary">
              + New project<Kbd>⌘N</Kbd>
            </button>
          </div>
        </div>

        {/* Stats strip */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginTop: 22 }}>
          <div className="card" style={{ padding: 14 }}>
            <div className="mono" style={{ fontSize: 10, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>Spend · today</div>
            <div className="display" style={{ fontSize: 24, marginTop: 6, color: 'var(--text-primary)' }}>${todaySpend.toFixed(2)}</div>
            <div className="mono muted" style={{ fontSize: 10, marginTop: 4 }}>$2.40 / hr · within budget</div>
          </div>
          <div className="card" style={{ padding: 14 }}>
            <div className="mono" style={{ fontSize: 10, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>Spend · all-time</div>
            <div className="display" style={{ fontSize: 24, marginTop: 6, color: 'var(--text-primary)' }}>${totalSpend.toFixed(2)}</div>
            <div className="mono muted" style={{ fontSize: 10, marginTop: 4 }}>across {PROJECTS.length} projects</div>
          </div>
          <div className="card" style={{ padding: 14 }}>
            <div className="mono" style={{ fontSize: 10, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>YouTube quota</div>
            <div className="display" style={{ fontSize: 24, marginTop: 6, color: 'var(--text-primary)' }}>3,840<span style={{ fontSize: 14, color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}> / 10k</span></div>
            <div style={{ marginTop: 6, height: 3, background: 'var(--bg-elevated)', borderRadius: 1.5, overflow: 'hidden' }}>
              <div style={{ width: '38.4%', height: '100%', background: 'var(--accent-amber)' }}/>
            </div>
          </div>
          <div className="card" style={{ padding: 14 }}>
            <div className="mono" style={{ fontSize: 10, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>Active runs</div>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginTop: 6 }}>
              <span className="display" style={{ fontSize: 24, color: 'var(--text-primary)' }}>{running}</span>
              <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>+ 1 queued</span>
            </div>
            <div style={{ display: 'flex', gap: 4, marginTop: 8 }}>
              <LED tone="amber" size="sm"/>
              <span className="mono" style={{ fontSize: 10, color: 'var(--accent-amber)' }}>thumbnailer · ai-news</span>
            </div>
          </div>
        </div>
      </div>

      {/* Filter / search bar */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 28px', borderBottom: '1px solid var(--border-hairline)', background: 'var(--bg-surface)' }}>
        <div className="input-wrap" style={{ flex: 1, maxWidth: 380, height: 30 }}>
          <span style={{ color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>›</span>
          <input className="search-input" placeholder="search projects, queries, slugs…" style={{ background: 'transparent', border: 'none', outline: 'none', color: 'var(--text-primary)', flex: 1, fontSize: 12 }}/>
          <Kbd>/</Kbd>
        </div>
        <div style={{ display: 'flex', gap: 4 }}>
          {['all', 'running', 'error', 'queued', 'published', 'archived'].map((f, i) => (
            <button key={f} className="btn ghost sm" style={{
              padding: '4px 10px', fontSize: 11,
              background: i === 0 ? 'var(--bg-elevated)' : 'transparent',
              borderColor: i === 0 ? 'var(--border-strong)' : 'transparent',
              color: i === 0 ? 'var(--text-primary)' : 'var(--text-secondary)',
            }}>
              {f}
              <span className="mono muted" style={{ fontSize: 10, marginLeft: 4 }}>
                {f === 'all' ? PROJECTS.length :
                 f === 'running' ? running :
                 f === 'error' ? errored :
                 f === 'queued' ? PROJECTS.filter(p=>p.status==='queued').length :
                 f === 'published' ? published :
                 PROJECTS.filter(p=>p.archived).length}
              </span>
            </button>
          ))}
        </div>
        <span style={{ flex: 1 }}/>
        <span className="mono muted" style={{ fontSize: 10 }}>sort: updated ↓</span>
      </div>

      {/* Column headers */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: '24px 1.6fr 1.2fr 110px 80px 60px 110px 90px',
        gap: 14, padding: '8px 16px',
        borderBottom: '1px solid var(--border-hairline)',
        background: 'var(--bg-surface)',
        fontFamily: 'var(--font-mono)', fontSize: 10, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em',
      }}>
        <span/>
        <span>project</span>
        <span>stage · progress</span>
        <span>status</span>
        <span style={{ textAlign: 'right' }}>cost</span>
        <span style={{ textAlign: 'right' }}>runs</span>
        <span>updated</span>
        <span/>
      </div>

      {/* Rows */}
      <div style={{ flex: 1, overflow: 'auto' }}>
        {empty ? (
          <div style={{ padding: 80, textAlign: 'center', color: 'var(--text-muted)' }}>
            <div style={{ fontFamily: 'var(--font-display)', fontSize: 18, color: 'var(--text-secondary)' }}>No projects yet</div>
            <div style={{ marginTop: 8, fontSize: 13 }}>Press <Kbd>⌘N</Kbd> or run <span className="mono">yt-auto new</span> to start.</div>
            <button className="btn primary" style={{ marginTop: 18 }}>+ New project<Kbd>⌘N</Kbd></button>
          </div>
        ) : (
          rows.map((p, i) => (
            <ProjectRow key={p.slug} p={p} focused={i === 0}/>
          ))
        )}
      </div>

      <div style={{ padding: '10px 20px', borderTop: '1px solid var(--border-hairline)', background: 'var(--bg-surface)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div className="mono muted" style={{ fontSize: 11 }}>
          {rows.length} of {PROJECTS.length} · live ·  refreshed 12s ago
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <Kbd>↑↓</Kbd>
          <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>navigate</span>
          <span style={{ width: 8 }}/>
          <Kbd>↵</Kbd>
          <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>open</span>
          <span style={{ width: 8 }}/>
          <Kbd>⌘K</Kbd>
          <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>commands</span>
        </div>
      </div>
    </main>
  );
};

// ──────────────────────────────────────────────
// Home rail — replaces StageRail when on home
// ──────────────────────────────────────────────
const HomeRail = ({ active = 'all' }) => {
  const items = [
    { id: 'all',       label: 'All projects', count: PROJECTS.length, kbd: '⌘1' },
    { id: 'running',   label: 'Running',      count: 1, kbd: '⌘2', tone: 'amber' },
    { id: 'review',    label: 'Needs review', count: 2, kbd: '⌘3', tone: 'amber' },
    { id: 'error',     label: 'Errors',       count: 1, kbd: '⌘4', tone: 'error' },
    { id: 'published', label: 'Published',    count: 4, kbd: '⌘5', tone: 'success' },
    { id: 'archived',  label: 'Archived',     count: 1, kbd: '⌘6' },
  ];
  return (
    <aside className="rail" style={{ width: 220 }}>
      <div className="rail-header">
        <div className="rail-title">Workspace</div>
        <span className="mono muted" style={{ fontSize: 10 }}>main</span>
      </div>
      <div className="rail-list" style={{ padding: 8 }}>
        {items.map(it => (
          <div key={it.id} style={{
            display: 'flex', alignItems: 'center', gap: 10,
            padding: '8px 10px', borderRadius: 3,
            background: active === it.id ? 'var(--bg-elevated)' : 'transparent',
            borderLeft: active === it.id ? '2px solid var(--accent-amber)' : '2px solid transparent',
            cursor: 'default',
          }}>
            {it.tone ? <LED tone={it.tone} size="sm" still={it.tone !== 'amber'}/> : <span style={{ width: 6 }}/>}
            <span style={{ flex: 1, fontFamily: 'var(--font-display)', fontSize: 12, color: 'var(--text-primary)' }}>{it.label}</span>
            <span className="mono tabnum" style={{ fontSize: 10, color: 'var(--text-muted)' }}>{it.count}</span>
          </div>
        ))}
      </div>
      <div style={{ padding: 12, borderTop: '1px solid var(--border-hairline)' }}>
        <div className="rail-title">Quick actions</div>
        <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 4 }}>
          <button className="btn ghost sm" style={{ justifyContent: 'flex-start' }}>+ New project <Kbd>⌘N</Kbd></button>
          <button className="btn ghost sm" style={{ justifyContent: 'flex-start' }}>Import RSS feed</button>
          <button className="btn ghost sm" style={{ justifyContent: 'flex-start' }}>Schedule run</button>
        </div>
      </div>
      <div style={{ marginTop: 'auto', padding: 12, borderTop: '1px solid var(--border-hairline)' }}>
        <div className="rail-title">Today's burn</div>
        <div className="display" style={{ fontSize: 18, marginTop: 6 }}>$4.82</div>
        <div style={{ marginTop: 4, height: 3, background: 'var(--bg-elevated)', borderRadius: 1.5, overflow: 'hidden' }}>
          <div style={{ width: '24%', height: '100%', background: 'var(--accent-amber)' }}/>
        </div>
        <div className="mono muted" style={{ fontSize: 10, marginTop: 4 }}>24% of $20 daily cap</div>
      </div>
    </aside>
  );
};

Object.assign(window, { ProjectsDashboard, HomeRail, PROJECTS });
