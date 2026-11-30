/** 추천 계산은 서버에서 경로 조회를 마칠 때까지 걸리므로, 그동안 결과 화면의 뼈대를 먼저 보여준다. */
export default function ResultsLoading() {
  return (
    <main className="app-page results-loading">
      <div role="status" aria-live="polite" aria-busy={true} className="loading-status">
        <p className="loading-title">추천 장소를 찾고 있어요</p>
        <p className="loading-subtitle">모두의 오는 길과 돌아가는 길을 계산하는 중이에요</p>
        <div className="progress-indeterminate" aria-hidden={true}><span /></div>
      </div>
      <div className="skeleton skeleton-map" aria-hidden={true} />
      <div className="skeleton-list">
        {[0, 1, 2].map((index) => (
          <div key={index} className="skeleton skeleton-card" aria-hidden={true}>
            <span className="skeleton-line skeleton-line-title" />
            <span className="skeleton-line" />
            <span className="skeleton-line skeleton-line-short" />
          </div>
        ))}
      </div>
    </main>
  );
}
