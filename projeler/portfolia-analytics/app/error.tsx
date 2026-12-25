'use client';

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <main className="system-page" role="alert">
    <div className="system-card"><span className="system-mark">!</span><p className="system-label">PORTFOLIA</p>
      <h1>Bir şeyler ters gitti</h1>
      <p>Ekran yüklenemedi. Portföy verileriniz bu tarayıcıda saklanıyorsa silinmez. Yeniden deneyebilirsiniz.</p>
      <button type="button" onClick={reset}>Tekrar dene</button>
    </div>
  </main>;
}
