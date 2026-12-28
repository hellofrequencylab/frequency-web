// AUDIENCES, LOADING (EMAIL-195, canvas D7 / P10 "Loading"): the frame stays and the lists draw as skeletons.
export default function EmailAppAudiencesLoading() {
  const bars = [0, 1, 2, 3, 4]
  return (
    <>
      <main className="main em-donly" aria-busy="true">
        <header className="head"><div className="v em-g12"><h1 className="h1">Audiences</h1></div></header>
        <div className="cols em-aucols">
          <div className="v em-g12">{bars.map((b) => <span key={b} className="sk em-aulsk" />)}</div>
          <section className="card pad v em-g28"><span className="sk em-ausk" /><span className="sk em-aulsk" /><span className="sk em-aulsk" /></section>
        </div>
      </main>
      <main className="main em-ponly" aria-busy="true">
        <header className="f sb em-phead"><h1 className="h1">Audiences</h1></header>
        <div className="em-pbody">{bars.map((b) => <span key={b} className="sk em-aulsk" />)}</div>
      </main>
      <p className="sr-only" role="status">Loading your audiences</p>
    </>
  )
}
