/** Navigation reads saved results only. Explicit POST calculation has its own spinner. */
export default function ResultsLoading() {
  return (
    <main className="app-page results-loading">
      <div role="status" aria-live="polite" aria-busy={true} className="loading-status">
        <p className="loading-title">저장된 결과를 불러오고 있어요</p>
        <p className="loading-subtitle">새 경로 계산이나 외부 API 호출은 실행하지 않아요</p>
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
