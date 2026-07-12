// Stage 1 — Benchmarker · New Run sheet + Patterns/Brief split

const PATTERNS = [
  { n: 1, text: "제목에 '감동사연/감동스토리' 같은 장르 라벨을 명시적으로 박아 시청자에게 즉시 정서 프레임을 알린다.", evidence: 4 },
  { n: 2, text: "제목 첫 구절에 강한 감정 트리거 키워드 (감격의 눈물 / 충격적 / 진짜 이유) 를 박아 클릭률을 올린다.", evidence: 5 },
  { n: 3, text: "본문은 '뉴스체 + 클라이맥스 감정 톤' 의 이원 구조로 진행되며 마지막 30초에 정서 폭발이 집중된다.", evidence: 3 },
  { n: 4, text: "썸네일 좌우 분할: 좌측 인물 클로즈업, 우측 무기/사물 + 우상단 빨간 박스로 핵심 숫자.", evidence: 4 },
  { n: 5, text: "후크 첫 5초에서 '~라고 확신했던 그 새벽' 같은 시간 + 반전 구문으로 시청자를 잡아둔다.", evidence: 4 },
  { n: 6, text: "본문 중반에 'X도 Y도 못 한 일을 한국이 6개월 만에' 형태의 비교 우위 framing 을 반복.", evidence: 3 },
  { n: 7, text: "CTA 가 '자랑스러우셨다면' 류의 정체성 호명 — 단순 좋아요 요청 X.", evidence: 6 },
  { n: 8, text: "Long-form 은 240~300s, Short 은 45~60s 에 압축. 길이 미달 시 outlier 안 잡힘.", evidence: 5 },
];

const OUTLIER_INSIGHTS = [
  { vid: 'Uj6C000vFx', score: 22.6, title: 'UAE가 한국 천궁 도입한 진짜 이유', why: 'UAE 감격의 눈물 + 천궁 국뽕·감동 더블 프레임. 시사 이슈 + 감정 페이로드를 한 영상에 동시 적재해 알고리즘 양쪽 슬롯을 모두 점유.' },
  { vid: 'tH4vNbE2xL', score: 15.8, title: '폴란드 K2 전차 두 번째 인도식 현장', why: '"두 번째 인도식" 같은 반복성 키워드가 검색·추천 양쪽에서 long-tail 잡음. 채널 평균이 작아 fallback 가산까지 받음.' },
];

const ALTS = [
  '한국이 보낸 K2 전차 한 대에 폴란드 국방장관이 무너진 충격적인 이유',
  '독일도 못 한 일을 한국이 6개월 만에 끝내자, 폴란드 전체가 멈췄다',
  '폴란드 국방장관 감격의 눈물! 한국 무기에 진심으로 감동한 현지 상황',
];

const STRUCTURE = [
  { sec: 'Hook',                dur: 8,   content: '유럽 전체가 한국에 등을 돌릴 거라 확신했던 그 새벽…' },
  { sec: '본문 1 — 폴란드의 SOS', dur: 100, content: '2022년 우크라이나 침공 직후 폴란드의 SOS 공문…' },
  { sec: '본문 2 — 6개월의 기적', dur: 110, content: '독일 레오파드2 인도 대기 1년 vs 한국 K2 6개월 인도…' },
  { sec: '마무리 · CTA',          dur: 22,  content: '국방장관이 K2 앞에서 무너진 그 장면이…' },
];

const TALKING_POINTS = [
  '2022년 우크라이나 침공 직후 폴란드의 SOS 공문',
  '독일 레오파드2 인도 대기 1년 vs 한국 K2 6개월 인도',
  '폴란드 국방장관 카밀 보스나치 의회 발언 원문',
  '현지 인도식에 모인 폴란드 국민 반응 (SNS 캡처)',
  'K2 라이센스 생산 합의 — 폴란드 K2PL 변형',
  'UAE · 호주 등 후속 도입 검토국 동향',
];

// Pattern card (left rail)
const PatternCard = ({ p }) => (
  <div className="card" style={{ padding: 12, position: 'relative', paddingLeft: 16 }}>
    <div style={{ position: 'absolute', left: 0, top: 8, bottom: 8, width: 3, background: 'var(--accent-amber)', borderRadius: 1 }}/>
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 6 }}>
      <span style={{ fontFamily: 'var(--font-display)', fontSize: 11, fontWeight: 700, color: 'var(--accent-amber)', letterSpacing: 0.5 }}>PATTERN #{p.n}</span>
      <span className="mono muted" style={{ fontSize: 10 }}>evidence · {p.evidence}</span>
    </div>
    <div className="display" style={{ fontSize: 13, lineHeight: '18px', color: 'var(--text-primary)', display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden', textWrap: 'pretty' }}>
      {p.text}
    </div>
    <div style={{ display: 'flex', gap: 4, marginTop: 8 }}>
      {Array.from({ length: p.evidence }).map((_, i) => (
        <div key={i} style={{
          width: 38, height: 22, borderRadius: 2,
          background: `linear-gradient(135deg, hsl(${(p.n * 47 + i * 31) % 360}, 18%, 18%), hsl(${(p.n * 47 + i * 31 + 40) % 360}, 14%, 12%))`,
          border: '1px solid var(--border-hairline)',
        }}/>
      ))}
    </div>
  </div>
);

const InsightCard = ({ ins }) => (
  <div className="card" style={{ padding: 12 }}>
    <div style={{ display: 'flex', gap: 10 }}>
      <div style={{ width: 56, height: 32, background: 'linear-gradient(135deg, #2a3340, #1a2230)', border: '1px solid var(--border-hairline)', borderRadius: 2, flexShrink: 0 }}/>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
          <span className="mono" style={{ fontSize: 10, color: 'var(--accent-amber)' }}>{ins.vid}</span>
          <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <span style={{ fontSize: 9, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 1 }}>outlier</span>
            <span className="display-bold tabnum" style={{ fontSize: 16, color: 'var(--accent-amber)' }}>{ins.score}</span>
          </span>
        </div>
        <div className="display" style={{ fontSize: 12, lineHeight: '16px', color: 'var(--text-primary)', marginTop: 4, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
          {ins.title}
        </div>
      </div>
    </div>
    <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 10, marginBottom: 4 }}>Why it worked</div>
    <div style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: '17px', textWrap: 'pretty' }}>{ins.why}</div>
  </div>
);

const Stage1Split = ({ state = 'complete' }) => {
  const pass1Loading = state === 'pass1-loading';
  const pass2Loading = state === 'pass2-loading' || pass1Loading;
  const error = state === 'error';

  return (
    <main className="col" style={{ flex: 1, minWidth: 0, background: 'var(--bg-base)' }}>
      <div className="panel-header">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div className="panel-title">
            Stage 1 <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>·</span>{' '}
            <span style={{ fontFamily: 'var(--font-mono)', fontSize: 16, color: 'var(--accent-amber)' }}>"K2 전차 폴란드"</span>
          </div>
          <div style={{ display: 'flex', gap: 12, alignItems: 'center', fontSize: 12, color: 'var(--text-muted)' }}>
            <span className="mono">5 candidates · 3 captions / 5</span>
            <span style={{ color: 'var(--border-strong)' }}>·</span>
            <span className="mono">patterns.json · 8 patterns</span>
            <span style={{ color: 'var(--border-strong)' }}>·</span>
            <span className="mono">brief.json</span>
            {pass2Loading && !pass1Loading && <span className="badge running"><LED tone="amber" size="sm" />drafting brief</span>}
            {pass1Loading && <span className="badge running"><LED tone="amber" size="sm" />extracting patterns</span>}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn ghost sm">{Icon.refresh}<span style={{marginLeft:4}}>Re-run Pass 2</span></button>
        </div>
      </div>

      <div style={{ flex: 1, display: 'grid', gridTemplateColumns: '380px 1fr', minHeight: 0 }}>
        {/* Patterns column */}
        <section style={{ overflow: 'auto', padding: 16, borderRight: '1px solid var(--border-hairline)', display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 11, color: 'var(--text-muted)', letterSpacing: 1.8, textTransform: 'uppercase', marginBottom: 4 }}>
            Patterns observed <span className="mono" style={{ marginLeft: 6, color: 'var(--text-secondary)' }}>(8)</span>
          </div>
          {pass1Loading ? (
            <>
              {Array.from({length:4}).map((_,i)=>(
                <div key={i} className="card scanline" style={{ padding: 12, paddingLeft: 16, position: 'relative' }}>
                  <div style={{ position: 'absolute', left: 0, top: 8, bottom: 8, width: 3, background: 'var(--accent-amber-dim)', borderRadius: 1 }}/>
                  <div className="skel" style={{ height: 10, width: '40%', marginBottom: 8 }}/>
                  <div className="skel" style={{ height: 12, marginBottom: 4 }}/>
                  <div className="skel" style={{ height: 12, width: '70%' }}/>
                </div>
              ))}
            </>
          ) : (
            PATTERNS.map(p => <PatternCard key={p.n} p={p} />)
          )}

          {!pass1Loading && (
            <>
              <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 11, color: 'var(--text-muted)', letterSpacing: 1.8, textTransform: 'uppercase', marginTop: 12, marginBottom: 4 }}>
                Top outlier insights <span className="mono" style={{ marginLeft: 6, color: 'var(--text-secondary)' }}>(2)</span>
              </div>
              {OUTLIER_INSIGHTS.map(ins => <InsightCard key={ins.vid} ins={ins} />)}
            </>
          )}
        </section>

        {/* Brief column */}
        <section style={{ overflow: 'auto', padding: 24, display: 'flex', flexDirection: 'column', gap: 18, position: 'relative' }}>
          {pass2Loading && !error && (
            <div className="scanline" style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 1 }}/>
          )}
          {error ? (
            <div className="card" style={{ borderColor: 'var(--status-error)', background: 'var(--status-error-soft)', padding: 20 }}>
              <div style={{ display: 'flex', gap: 12 }}>
                <div style={{ width: 6, alignSelf: 'stretch', background: 'var(--status-error)', borderRadius: 1 }}/>
                <div style={{ flex: 1 }}>
                  <div style={{ fontFamily: 'var(--font-display)', fontWeight: 500, fontSize: 16, marginBottom: 8 }}>ClaudeOutputParseError · Pass 2</div>
                  <div className="mono" style={{ fontSize: 11, color: 'var(--status-error)', marginBottom: 4 }}>JSONDecodeError: Expecting ',' delimiter at line 87 col 14</div>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                    Pass 1 patterns.json 은 ✓ 보존되어 있습니다. Pass 2 만 재시도하면 Claude 호출 1회만 추가로 발생합니다.
                  </div>
                  <div style={{ marginTop: 14, display: 'flex', gap: 8 }}>
                    <button className="btn primary sm">{Icon.refresh}<span style={{marginLeft:6}}>Resume Pass 2</span></button>
                    <button className="btn ghost sm">View raw response</button>
                    <button className="btn ghost sm">View Pass 1 patterns</button>
                  </div>
                  <div style={{ marginTop: 14, display: 'flex', gap: 16, fontSize: 11, fontFamily: 'var(--font-mono)' }}>
                    <span style={{ color: 'var(--status-success)' }}>✓ transcript fetch</span>
                    <span style={{ color: 'var(--status-success)' }}>✓ pattern extract</span>
                    <span style={{ color: 'var(--status-error)' }}>✗ brief draft</span>
                  </div>
                </div>
              </div>
            </div>
          ) : pass2Loading ? (
            <>
              <div className="skel" style={{ height: 32, width: '85%' }}/>
              <div className="skel" style={{ height: 14, width: '70%' }}/>
              <div className="skel" style={{ height: 14, width: '60%' }}/>
              <div className="skel" style={{ height: 60, marginTop: 6 }}/>
              <div className="skel" style={{ height: 14, width: '75%', marginTop: 12 }}/>
              <div className="skel" style={{ height: 14, width: '90%' }}/>
              <div className="skel" style={{ height: 14, width: '50%' }}/>
            </>
          ) : (
            <>
              {/* Title primary */}
              <div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 1.4, marginBottom: 8, fontFamily: 'var(--font-display)', fontWeight: 700 }}>Title — primary</div>
                <div className="display" style={{ fontSize: 24, fontWeight: 500, lineHeight: '32px', color: 'var(--text-primary)', textWrap: 'pretty', borderBottom: '2px solid var(--accent-amber)', paddingBottom: 6, display: 'inline-block' }}>
                  [해외감동사연] 폴란드 국민 99%가 한국 K2 전차 앞에서 감격의 눈물 흘린 진짜 이유
                </div>
              </div>

              {/* Alternatives */}
              <div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 1.4, marginBottom: 8, fontFamily: 'var(--font-display)', fontWeight: 700 }}>Alternatives <span className="mono" style={{ color: 'var(--text-secondary)' }}>(3)</span></div>
                <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {ALTS.map((alt, i) => (
                    <li key={i} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '6px 0' }}>
                      <span className="mono muted" style={{ fontSize: 10, marginTop: 2 }}>0{i+2}</span>
                      <span style={{ flex: 1, fontSize: 14, color: 'var(--text-secondary)', textWrap: 'pretty' }}>{alt}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Hook quote */}
              <div style={{ position: 'relative', paddingLeft: 14, background: 'var(--bg-elevated)', padding: '14px 14px 14px 20px', borderRadius: 4 }}>
                <div style={{ position: 'absolute', left: 0, top: 6, bottom: 6, width: 4, background: 'var(--accent-amber)', borderRadius: 1 }}/>
                <div style={{ fontSize: 10, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 1.4, marginBottom: 6, fontFamily: 'var(--font-display)', fontWeight: 700 }}>Hook · first 5s</div>
                <div style={{ fontSize: 15, color: 'var(--text-primary)', fontStyle: 'italic', lineHeight: 1.5 }}>
                  "유럽 전체가 한국에 등을 돌릴 거라 확신했던 그 새벽…"
                </div>
              </div>

              {/* Target spec row */}
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                <span className="cost-chip"><span className="label">length</span><span>240s</span></span>
                <span className="cost-chip"><span className="label">type</span><span>short</span></span>
                <span className="cost-chip"><span className="label">tone</span><span>차분 + 감정 클라이맥스</span></span>
                <span className="cost-chip"><span className="label">cta</span><span>정체성 호명</span></span>
              </div>

              {/* Structure */}
              <div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 1.4, marginBottom: 8, fontFamily: 'var(--font-display)', fontWeight: 700 }}>Structure</div>
                <div style={{ display: 'flex', flexDirection: 'column' }}>
                  {STRUCTURE.map((s, i) => (
                    <div key={i} style={{ display: 'grid', gridTemplateColumns: '4px 24px 180px 1fr', gap: 12, padding: '8px 0', borderBottom: '1px solid var(--border-hairline)', alignItems: 'baseline' }}>
                      <div style={{ width: 3, background: 'var(--accent-amber-dim)', alignSelf: 'stretch', borderRadius: 1 }}/>
                      <span className="mono muted" style={{ fontSize: 10 }}>0{i+1}</span>
                      <span style={{ fontSize: 13, color: 'var(--text-primary)' }}>{s.sec}</span>
                      <div style={{ display: 'flex', gap: 12, alignItems: 'baseline' }}>
                        <span className="mono tabnum" style={{ fontSize: 12, color: 'var(--accent-amber)' }}>{s.dur}s</span>
                        <span style={{ fontSize: 12, color: 'var(--text-secondary)', flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.content}</span>
                      </div>
                    </div>
                  ))}
                  <div style={{ display: 'flex', justifyContent: 'flex-end', padding: '8px 0', gap: 8 }}>
                    <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>total</span>
                    <span className="mono tabnum" style={{ fontSize: 13, color: 'var(--accent-amber)' }}>240s</span>
                    <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>= target</span>
                  </div>
                </div>
              </div>

              {/* Talking points */}
              <div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 1.4, marginBottom: 8, fontFamily: 'var(--font-display)', fontWeight: 700 }}>Key talking points <span className="mono" style={{ color: 'var(--text-secondary)' }}>(6)</span></div>
                <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {TALKING_POINTS.map((tp, i) => (
                    <li key={i} style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                      <span className="mono muted" style={{ fontSize: 10, marginTop: 4 }}>0{i+1}</span>
                      <span style={{ flex: 1, fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.6 }}>{tp}</span>
                    </li>
                  ))}
                </ol>
              </div>

              {/* Analysis collapsed */}
              <div className="card" style={{ padding: 12, display: 'flex', alignItems: 'center', gap: 10, color: 'var(--text-secondary)', fontSize: 12 }}>
                <span style={{ fontSize: 9, color: 'var(--text-muted)' }}>▸</span>
                <span style={{ fontFamily: 'var(--font-display)', fontWeight: 500 }}>Analysis</span>
                <span className="mono muted" style={{ fontSize: 11 }}>patterns(6) · insights(3) · what_to_avoid(3)</span>
              </div>
            </>
          )}
        </section>
      </div>

      {/* footer action bar */}
      <div style={{ padding: '12px 20px', borderTop: '1px solid var(--border-hairline)', background: 'var(--bg-surface)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn ghost sm">View patterns.json</button>
          <button className="btn ghost sm">View brief.md</button>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn ghost sm">{Icon.refresh}<span style={{marginLeft:4}}>Re-run Pass 2</span></button>
          <button className="btn primary" aria-disabled={pass2Loading || error}>
            Adopt for Stage 2 {Icon.arrow}<Kbd>⌘↵</Kbd>
          </button>
        </div>
      </div>
    </main>
  );
};

const Stage1NewRun = ({ state = 'idle' }) => (
  <div className="sheet" style={{ width: 540 }}>
    <div className="sheet-header">
      <div className="sheet-title">
        <button className="btn icon">{Icon.back}</button>
        <span>New Run</span>
        <span className="crumb mono">· Stage 1 · benchmarker</span>
      </div>
      <button className="btn primary" aria-disabled={state === 'validating'}>Run<Kbd>⌘↵</Kbd></button>
    </div>
    <div className="sheet-body">
      <div>
        <label className="field-label">Source <span className="cli">stage0_json</span></label>
        <div className="select" style={{ width: '100%', justifyContent: 'space-between' }}>
          <span style={{ display: 'flex', gap: 8, alignItems: 'baseline' }}>
            <span className="mono" style={{ fontSize: 12 }}>K2_전차_폴란드__20260507_103000.json</span>
            <span className="mono muted" style={{ fontSize: 10 }}>5 selected of 30</span>
          </span>
        </div>
        <div className="field-help">Last 5 runs sorted by recency. <span className="mono">⌘O</span> to browse.</div>
      </div>

      <div>
        <label className="field-label">Subset <span className="cli">--top</span></label>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <span style={{ fontSize: 13, color: 'var(--text-primary)' }}>Top <span className="mono" style={{ color: 'var(--accent-amber)' }}>5</span> of 30 candidates</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 10 }}>
          <span className="mono muted" style={{ fontSize: 10 }}>1</span>
          <div style={{ flex: 1, height: 4, background: 'var(--bg-base)', borderRadius: 2, position: 'relative' }}>
            <div style={{ width: '13%', height: '100%', background: 'var(--accent-amber)', borderRadius: 2 }}/>
            <div style={{ position: 'absolute', left: '13%', top: -3, width: 10, height: 10, borderRadius: '50%', background: 'var(--accent-amber)', transform: 'translateX(-50%)' }}/>
          </div>
          <span className="mono muted" style={{ fontSize: 10 }}>30</span>
        </div>
        <div className="field-help">또는 Stage 0 에서 선택한 5개 그대로 사용 ✓</div>
      </div>

      <div>
        <label className="field-label">Pass 1 <span className="cli">--skip-pass1</span></label>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 4 }}>
          <div className="radio on"><span className="dot"/><span>Run Pass 1 fresh</span></div>
          <div className="radio"><span className="dot"/><span>Reuse existing <span className="mono muted" style={{ fontSize: 11 }}>patterns.json (skip-pass1)</span></span></div>
        </div>
      </div>

      <div>
        <label className="field-label">Comments <span className="cli">--with-comments</span></label>
        <div className="checkbox"><span className="box"/><span>Include top comments <span className="mono muted" style={{ fontSize: 11 }}>(max 15 per video)</span></span></div>
        <div className="field-help">Adds ~30 quota units</div>
      </div>
    </div>
    <div className="sheet-footer">
      <span>Estimated: 2 Claude calls · ~$0.08 · 1~2 min</span>
      <span className="row gap-3">
        <span>captions</span>
        <span className="success-c">3 / 5 ok</span>
      </span>
    </div>
  </div>
);

Object.assign(window, { Stage1Split, Stage1NewRun, PatternCard, InsightCard });
