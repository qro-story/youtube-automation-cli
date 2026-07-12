// Stage 2 — Scriptwriter · New Run sheet + Script Editor

const SCENES = [
  { n: 1, name: 'Hook',    dur: 8,   visual: 'GPT-5 로고 클로즈업 + 빨간 X자',
    body: '지금부터 5분 안에 알려드리는 정황 5가지를 들으면, GPT-5 출시일이 더 이상 미스터리가 아닙니다.' },
  { n: 2, name: 'Intro',   dur: 30,  visual: 'AI 뉴스 콜라주 — Sam Altman, Sundar Pichai 컷',
    body: 'OpenAI 가 GPT-5 출시를 의도적으로 미루는 진짜 이유 — 오늘 그 5가지 정황을 정리합니다. 이 영상 끝까지 보시면, 다음 분기 어떤 일이 일어날지 충분히 예측하실 수 있습니다.' },
  { n: 3, name: 'Body 1: 정황 1~2', dur: 120, visual: '내부 leak 캡처, Sam Altman 인터뷰 클립',
    body: '첫번째 정황은 Sam Altman 이 4월 인터뷰에서 "우리는 GPT-4 의 capabilities 를 충분히 다 활용하지 못하고 있다" 고 말한 부분입니다…' },
  { n: 4, name: 'Body 2: 정황 3~4', dur: 180, visual: 'GPU 공급망 차트, NVIDIA 실적 자료',
    body: '세번째 정황은 GPU 공급망입니다. NVIDIA H100 의 lead time 이…' },
  { n: 5, name: 'Body 3: 정황 5',   dur: 90,  visual: '경쟁사 — Anthropic Claude, Google Gemini 비교 컷',
    body: '마지막 정황은 경쟁 구도입니다. Anthropic 이 Claude 4 를…' },
  { n: 6, name: 'CTA',     dur: 60,  visual: 'channel logo + subscribe button',
    body: '이 영상이 도움이 되셨다면, 채널 구독으로 응원해주시면 감사하겠습니다. 다음 영상에서는 OpenAI 의 다음 분기 로드맵을 더 자세히 짚어보겠습니다.' },
];

const SceneRailRow = ({ scene, active, target = 480, lengthOver }) => {
  const widthPct = Math.min(100, (scene.dur / target) * 100);
  return (
    <div style={{
      position: 'relative', padding: '10px 12px',
      borderBottom: '1px solid var(--border-hairline)',
      background: active ? 'var(--accent-amber-soft)' : 'transparent',
    }}>
      {active && <div style={{ position: 'absolute', left: 0, top: 6, bottom: 6, width: 3, background: 'var(--accent-amber)', borderRadius: 1 }}/>}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 4 }}>
        <span style={{ display: 'flex', gap: 6, alignItems: 'baseline' }}>
          <span className="mono muted" style={{ fontSize: 10 }}>#{scene.n}</span>
          <span className="display" style={{ fontSize: 13, color: active ? 'var(--text-primary)' : 'var(--text-secondary)' }}>{scene.name}</span>
        </span>
        <span className="mono tabnum" style={{ fontSize: 11, color: active ? 'var(--accent-amber)' : 'var(--text-muted)' }}>{scene.dur}s</span>
      </div>
      <div style={{ height: 3, background: 'var(--bg-base)', borderRadius: 1.5, overflow: 'hidden', marginBottom: 6 }}>
        <div style={{ width: `${widthPct}%`, height: '100%', background: lengthOver ? 'var(--status-error)' : (active ? 'var(--accent-amber)' : 'var(--accent-amber-dim)') }}/>
      </div>
      <div style={{ fontSize: 10, color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        "{scene.body.slice(0, 32)}…"
      </div>
    </div>
  );
};

const SceneMetaCard = ({ scene }) => (
  <div style={{
    position: 'relative', display: 'flex', alignItems: 'center', gap: 10,
    background: 'var(--bg-elevated)', borderLeft: '3px solid var(--accent-amber)',
    padding: '6px 10px', margin: '6px 0 14px', borderRadius: '0 2px 2px 0',
    fontFamily: 'var(--font-mono)', fontSize: 11,
  }}>
    <span style={{ color: 'var(--accent-amber)' }}>duration <span className="tabnum">{scene.dur}s</span></span>
    <span style={{ color: 'var(--border-strong)' }}>·</span>
    <span style={{ color: 'var(--text-muted)' }}>visual:</span>
    <span style={{ color: 'var(--text-secondary)', flex: 1 }}>{scene.visual}</span>
  </div>
);

const Stage2Editor = ({ state = 'complete' }) => {
  const lengthOver = state === 'length-over';
  const cache = state === 'cache';
  const generating = state === 'generating';
  const error = state === 'format-error';

  const totalSec = lengthOver ? 670 : 488;
  const target = 480;
  const deltaPct = ((totalSec - target) / target * 100);
  const deltaStr = (deltaPct >= 0 ? '+' : '') + deltaPct.toFixed(1) + '%';

  return (
    <main className="col" style={{ flex: 1, minWidth: 0, background: 'var(--bg-base)' }}>
      <div className="panel-header">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div className="panel-title" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span>Stage 2</span>
            <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>·</span>
            <span style={{ fontFamily: 'var(--font-display)', fontWeight: 500, color: 'var(--text-primary)' }}>"GPT-5는 정말 출시될까?"</span>
          </div>
          <div style={{ display: 'flex', gap: 12, alignItems: 'center', fontSize: 12 }}>
            {generating ? (
              <span className="badge running"><LED tone="amber" size="sm"/>generating</span>
            ) : cache ? (
              <span className="badge cached">{Icon.cache}<span style={{marginLeft:4}}>cached · 12분 전</span></span>
            ) : null}
            {!generating && !error && (
              <>
                <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <LED tone={lengthOver ? 'error' : 'amber'} size="sm" still />
                  <span className="mono tabnum" style={{ fontSize: 14, color: 'var(--text-primary)' }}>{totalSec}s</span>
                  <span className="mono" style={{ color: 'var(--text-muted)' }}>/ {target}s</span>
                  <span className="mono tabnum" style={{ color: lengthOver ? 'var(--status-error)' : 'var(--accent-amber)', fontWeight: 500 }}>{deltaStr}</span>
                </span>
                <span style={{ color: 'var(--border-strong)' }}>·</span>
                <span className="cost-chip"><span className="label">type</span><span>long</span></span>
                <span className="cost-chip"><span className="label">scenes</span><span>6</span></span>
              </>
            )}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          {cache && <button className="btn ghost sm">{Icon.refresh}<span style={{marginLeft:4}}>Regenerate</span></button>}
          <button className="btn primary" aria-disabled={generating || error || lengthOver} title={lengthOver ? 'target 480s 대비 ±20% 초과' : ''}>
            {lengthOver && <span style={{ marginRight: 4 }}>{Icon.warn}</span>}
            Send to 3·4·7 {Icon.arrow}<Kbd>⌘↵</Kbd>
          </button>
        </div>
      </div>

      <div style={{ flex: 1, display: 'grid', gridTemplateColumns: '220px 1fr', minHeight: 0 }}>
        {/* Scene rail */}
        <aside style={{ borderRight: '1px solid var(--border-hairline)', background: 'var(--bg-surface)', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          <div style={{ padding: '14px 12px 10px', borderBottom: '1px solid var(--border-hairline)' }}>
            <div className="rail-title">Scenes <span className="mono" style={{ color: 'var(--text-secondary)', marginLeft: 4 }}>({SCENES.length})</span></div>
          </div>
          <div style={{ flex: 1, overflow: 'auto' }}>
            {generating ? (
              Array.from({ length: 6 }).map((_, i) => (
                <div key={i} style={{ padding: '10px 12px', borderBottom: '1px solid var(--border-hairline)' }}>
                  <div className="skel" style={{ height: 12, width: '60%', marginBottom: 6 }}/>
                  <div className="skel" style={{ height: 3, marginBottom: 6 }}/>
                  <div className="skel" style={{ height: 8, width: '90%' }}/>
                </div>
              ))
            ) : (
              SCENES.map(s => <SceneRailRow key={s.n} scene={s} active={s.n === 3} target={target} lengthOver={lengthOver}/>)
            )}
          </div>
          {!generating && (
            <div style={{ padding: '10px 12px', borderTop: '1px solid var(--border-hairline)', background: 'var(--bg-base)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                <span style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 1 }}>total</span>
                <span className="mono tabnum" style={{ fontSize: 14, color: lengthOver ? 'var(--status-error)' : 'var(--text-primary)' }}>{totalSec}s</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 4 }}>
                <LED tone={lengthOver ? 'error' : 'amber'} size="sm" still />
                <span className="mono tabnum" style={{ fontSize: 11, color: lengthOver ? 'var(--status-error)' : 'var(--accent-amber)' }}>{deltaStr}</span>
                <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>vs target</span>
              </div>
              {lengthOver && (
                <div style={{ fontSize: 10, color: 'var(--status-error)', marginTop: 6, lineHeight: 1.4 }}>
                  ±20% 초과. Send 비활성.
                </div>
              )}
            </div>
          )}
        </aside>

        {/* Editor body */}
        <section style={{ overflow: 'auto', position: 'relative' }}>
          {generating && <div className="scanline" style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}/>}
          <div style={{ maxWidth: 720, padding: '28px 32px 60px', margin: '0 auto' }}>
            {error ? (
              <div className="card" style={{ borderColor: 'var(--status-error)', background: 'var(--status-error-soft)', padding: 20 }}>
                <div style={{ display: 'flex', gap: 12 }}>
                  <div style={{ width: 6, alignSelf: 'stretch', background: 'var(--status-error)', borderRadius: 1 }}/>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontFamily: 'var(--font-display)', fontWeight: 500, fontSize: 16, marginBottom: 6 }}>스크립트 형식 검증 실패</div>
                    <div className="mono" style={{ fontSize: 11, color: 'var(--status-error)' }}>FormatValidationError: scene #4 missing meta comment</div>
                    <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 10, lineHeight: 1.6 }}>
                      Claude 가 <span className="mono">&lt;!-- duration_s: ... --&gt;</span> 주석 없는 씬을 1개 생성. raw response 는 보존되어 있으니 수동 수정도 가능합니다.
                    </div>
                    <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
                      <button className="btn primary sm">{Icon.refresh}<span style={{marginLeft:6}}>Retry with stricter prompt</span></button>
                      <button className="btn ghost sm">View raw response</button>
                    </div>
                  </div>
                </div>
              </div>
            ) : generating ? (
              <>
                <div className="skel" style={{ height: 36, width: '90%', marginBottom: 20 }}/>
                <div className="skel" style={{ height: 18, width: '40%', marginBottom: 14 }}/>
                <div className="skel" style={{ height: 28, width: '60%', marginBottom: 8 }}/>
                <div className="skel" style={{ height: 12, marginBottom: 6 }}/>
                <div className="skel" style={{ height: 12, width: '90%', marginBottom: 24 }}/>
                <div className="skel" style={{ height: 28, width: '55%', marginBottom: 8 }}/>
                <div className="skel" style={{ height: 12, marginBottom: 6 }}/>
                <div className="skel" style={{ height: 12, marginBottom: 6 }}/>
                <div className="skel" style={{ height: 12, width: '70%' }}/>
                <div style={{ marginTop: 28, display: 'flex', gap: 18, fontSize: 11, fontFamily: 'var(--font-mono)' }}>
                  <span style={{ color: 'var(--status-success)' }}>✓ brief read</span>
                  <span style={{ color: 'var(--status-success)' }}>✓ prompt render</span>
                  <span style={{ color: 'var(--accent-amber)' }}>● claude generate</span>
                  <span style={{ color: 'var(--text-muted)' }}>○ format validate</span>
                </div>
              </>
            ) : (
              <>
                {/* H1 title */}
                <h1 className="display-bold" style={{ fontSize: 32, lineHeight: '40px', margin: '0 0 24px', color: 'var(--text-primary)', textWrap: 'pretty' }}>
                  GPT-5는 정말 출시될까? 5가지 핵심 정황
                </h1>

                {SCENES.map(scene => (
                  <div key={scene.n} style={{ marginBottom: 28 }}>
                    <h2 className="display" style={{ fontSize: 18, color: 'var(--text-primary)', margin: 0, display: 'flex', alignItems: 'baseline', gap: 8 }}>
                      <span className="mono" style={{ fontSize: 12, color: 'var(--accent-amber)' }}>## Scene {scene.n}</span>
                      <span style={{ color: 'var(--text-muted)' }}>—</span>
                      <span>{scene.name}</span>
                    </h2>
                    <SceneMetaCard scene={scene} />
                    <div style={{ fontSize: 14, color: 'var(--text-primary)', lineHeight: 1.7, textWrap: 'pretty' }}>
                      {scene.body}
                    </div>
                  </div>
                ))}
              </>
            )}
          </div>
        </section>
      </div>

      {/* footer */}
      <div style={{ padding: '12px 20px', borderTop: '1px solid var(--border-hairline)', background: 'var(--bg-surface)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn ghost sm">View raw md</button>
          <button className="btn ghost sm">View meta.json</button>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn ghost sm">{Icon.refresh}<span style={{marginLeft:4}}>Regenerate</span><Kbd>⌘R</Kbd></button>
          <button className="btn primary" aria-disabled={generating || error || lengthOver}>
            Send to 3·4·7 {Icon.arrow}<Kbd>⌘↵</Kbd>
          </button>
        </div>
      </div>
    </main>
  );
};

const Stage2NewRun = () => (
  <div className="sheet" style={{ width: 540 }}>
    <div className="sheet-header">
      <div className="sheet-title">
        <button className="btn icon">{Icon.back}</button>
        <span>New Run</span>
        <span className="crumb mono">· Stage 2 · scriptwriter</span>
      </div>
      <button className="btn primary">Run<Kbd>⌘↵</Kbd></button>
    </div>
    <div className="sheet-body">
      <div>
        <label className="field-label">Source <span className="cli">brief_json_path</span></label>
        <div className="select" style={{ width: '100%' }}>
          <span style={{ display: 'flex', gap: 8, alignItems: 'baseline', flex: 1 }}>
            <span className="mono" style={{ fontSize: 12 }}>ai-news-20260507-103000</span>
            <span className="cost-chip"><span className="label">type</span><span>long</span></span>
            <span className="cost-chip"><span className="label">target</span><span>480s</span></span>
          </span>
        </div>
        <div className="field-help">Last 5 briefs sorted by recency. <span className="mono">⌘O</span> to browse.</div>
      </div>

      <details>
        <summary style={{ cursor: 'default', listStyle: 'none', display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--text-secondary)', userSelect: 'none' }}>
          <span style={{ fontSize: 9, color: 'var(--text-muted)' }}>▸</span>
          Brief preview
        </summary>
      </details>

      <div>
        <label className="field-label">Strategy <span className="cli">--strategy</span></label>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 4 }}>
          <div className="radio on"><span className="dot"/><span>oneshot <span className="mono muted" style={{ fontSize: 11 }}>— Claude 1회 호출로 전체 대본 생성</span></span></div>
          <div className="radio disabled"><span className="dot"/><span>per_scene <span className="mono muted" style={{ fontSize: 11 }}>(coming soon)</span></span></div>
          <div className="radio disabled"><span className="dot"/><span>hybrid <span className="mono muted" style={{ fontSize: 11 }}>(coming soon)</span></span></div>
        </div>
      </div>

      <details>
        <summary style={{ cursor: 'default', listStyle: 'none', display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--text-secondary)', userSelect: 'none' }}>
          <span style={{ fontSize: 9, color: 'var(--text-muted)' }}>▸</span>
          Advanced
          <span className="mono muted" style={{ fontSize: 10 }}>--output-dir · --no-cache</span>
        </summary>
      </details>
    </div>
    <div className="sheet-footer">
      <span>Estimated: 1 Claude call · 30~60s</span>
      <span className="mono muted">Claude Code subscription</span>
    </div>
  </div>
);

Object.assign(window, { Stage2Editor, Stage2NewRun, SceneRailRow, SceneMetaCard });
