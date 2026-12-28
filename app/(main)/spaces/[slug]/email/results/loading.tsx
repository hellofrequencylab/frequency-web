// RESULTS, LOADING (EMAIL-197, canvas D8 / P8 "Loading"): the frame stays and the numbers draw as skeletons.
export default function EmailAppResultsLoading() {
  const bars = [0, 1, 2, 3]
  return (
    <>
      <main className="main em-donly" aria-busy="true">
        <header className="head"><div className="v em-g12"><h1 className="h1">Results</h1></div></header>
        <div className="card pad v em-g12"><span className="sk em-aulsk" />{bars.map((b) => <span key={b} className="sk em-aulsk" />)}</div>
      </main>
      <main className="main em-ponly" aria-busy="true">
        <header className="f sb em-phead"><h1 className="h1">Results</h1></header>
        <div className="em-pbody">{bars.map((b) => <span key={b} className="sk em-aulsk" />)}</div>
      </main>
      <p className="sr-only" role="status">Loading your results</p>
    </>
  )
}
