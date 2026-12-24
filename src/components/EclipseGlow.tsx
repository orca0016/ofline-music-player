export function EclipseGlow({ playing, children, colors }: { playing: boolean; children: React.ReactNode; colors: [string, string] }) {
  return <div className="eclipse-cover" data-playing={playing} style={{ '--cover-a': colors[0], '--cover-b': colors[1] } as React.CSSProperties}>
    <div className="eclipse-light" aria-hidden="true">
      <div className="eclipse-bloom" />
      <div className="eclipse-rays" />
      <div className="eclipse-halo" />
    </div>
    {children}
  </div>;
}
