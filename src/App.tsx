import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import ContactForm from './components/ContactForm'
import StoryCanvas from './gl/StoryCanvas'
import { CHAPTERS } from './story/chapters'
import { OWN_APPS, PARTICLE_TITLE_IDS, PROJECTS, PROJECT_TITLE_LINES, SKILLS, SOCIALS, type Project } from './story/content'
import { useChapterScroll } from './story/useChapterScroll'

// Only used to capture the social image; keeps its React Three Fiber code out of the page bundle.
const OGPreview = lazy(() => import('./components/OGPreview'))

type ProjectSite = { title: string; url: string }

function Chapter({ id, side = 'left', project = false, children }: { id: string; side?: 'left' | 'right' | 'center'; project?: boolean; children: ReactNode }) {
  // The id connects this section to its entry in CHAPTERS and to the scroll triggers.
  return (
    <section id={id} className={`chapter chapter--${side} chapter--tall ${project ? 'chapter--project' : ''}`}>
      <div className="chapter__stage">
        <div className="chapter__copy">{children}</div>
      </div>
    </section>
  )
}

const HEADLINE = 'font-clash font-bold uppercase leading-[0.95]'

function ProjectCard({ project, onOpenSite }: { project: Project; onOpenSite: (site: ProjectSite) => void }) {
  const titleLines = PROJECT_TITLE_LINES[project.id]
  return (
    <article className="p-5 md:p-8">
      <div className="project-title-space" data-particle-title={PARTICLE_TITLE_IDS.has(project.id) ? project.id : undefined}>
        <h2 aria-label={titleLines?.join(' ')} className={`${HEADLINE} text-[clamp(2rem,6vw,10.25rem)]`}>
          {titleLines ? titleLines.map((line) => <span key={line} className="block">{line}</span>) : project.title}
        </h2>
      </div>
      {project.status && (
        <a href="#contact" className="mt-4 inline-flex items-center gap-2 border border-dashed border-[#FF7A00] px-3 py-1.5 font-brutalist-mono text-[10px] uppercase tracking-widest text-[#FF7A00] transition-colors hover:bg-[#FF7A00] hover:text-[#121212] md:text-[11px]">
          <span aria-hidden="true" className="h-1.5 w-1.5 animate-pulse rounded-full bg-current" />
          {project.status}
        </a>
      )}
      <p className="mt-4 text-sm leading-relaxed text-white/75 md:text-base lg:text-lg">{project.desc}</p>
      <ul className="mt-5 flex flex-wrap gap-3 empty:hidden">
        {project.links.map((link, n) => (
          <li key={link.url}>
            <a
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
              aria-haspopup="dialog"
              onClick={(event) => {
                if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || !link.url.startsWith('http')) return
                event.preventDefault()
                onOpenSite({ title: project.title, url: link.url })
              }}
              className={`inline-block border-2 border-[#FF7A00] px-4 py-2.5 font-clash text-sm font-bold uppercase transition-colors md:text-base ${n === 0 ? 'bg-[#FF7A00] text-[#121212] hover:border-white hover:bg-white' : 'text-[#FF7A00] hover:bg-[#FF7A00] hover:text-[#121212]'}`}
            >
              {link.label} ↗
            </a>
          </li>
        ))}
      </ul>
    </article>
  )
}

function ProjectSiteOverlay({ site, onClose }: { site: ProjectSite; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const element = dialog.current
    if (element && !element.open) element.showModal()
    return () => {
      if (element?.open) element.close()
    }
  }, [])

  return (
    <dialog
      ref={dialog}
      className="project-site-dialog"
      aria-labelledby="project-site-dialog-title"
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
    >
      <header className="project-site-dialog__bar">
        <h2 id="project-site-dialog-title" className="project-site-dialog__title">{site.title}</h2>
        <div className="project-site-dialog__actions">
          <a href={site.url} target="_blank" rel="noopener noreferrer">Open in new tab ↗</a>
          <button type="button" onClick={onClose} aria-label={`Close ${site.title} website`}>
            Close
          </button>
        </div>
      </header>
      <iframe
        className="project-site-dialog__frame"
        src={site.url}
        title={`${site.title} website`}
        referrerPolicy="no-referrer"
        sandbox="allow-forms allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"
      />
    </dialog>
  )
}

function App() {
  // The capture script opens ?preview=og to render the social image at a fixed size.
  const isOGPreview = new URLSearchParams(window.location.search).get('preview') === 'og'
  const particleTitles = new URLSearchParams(window.location.search).has('particleTitles')
  const active = useChapterScroll(!isOGPreview)
  const [projectSite, setProjectSite] = useState<ProjectSite | null>(null)

  // The overlay mounts right away (so the site loads) and CSS holds it back until the particles fill the screen.
  const openProjectSite = (site: ProjectSite) => {
    window.dispatchEvent(new Event('portfolio:particles-launch'))
    setProjectSite(site)
  }

  const closeProjectSite = () => {
    setProjectSite(null)
    window.dispatchEvent(new Event('portfolio:particles-reform'))
  }

  if (isOGPreview) return <Suspense fallback={null}><OGPreview /></Suspense>

  return (
    <div className={`story font-satoshi text-white selection:bg-[#FF7A00] selection:text-[#121212] ${particleTitles ? 'story--particle-titles' : ''}`}>
      {/* The transparent particle canvas sits over chapter copy, below the fixed controls. */}
      <StoryCanvas />

      <header className="fixed inset-x-0 top-0 z-40 flex items-center justify-between px-4 py-4 font-brutalist-mono text-[10px] uppercase tracking-[0.2em] md:px-8">
        <a href="#signal" className="text-[#FF7A00]">Latour, P.</a>
        <a href="#contact" className="border border-[#FF7A00] bg-[#121212]/70 px-3 py-2 text-[#FF7A00] transition-colors hover:bg-[#FF7A00] hover:text-[#121212]">Contact</a>
      </header>

      <nav className="fixed right-4 top-1/2 z-40 hidden -translate-y-1/2 flex-col gap-2 lg:flex" aria-label="Story chapters">
        {CHAPTERS.map((chapter, i) => {
          const current = active === chapter.id
          return (
            <a key={chapter.id} href={`#${chapter.id}`} aria-current={current ? 'location' : undefined}
              className={`group flex items-center justify-end gap-3 py-0.5 font-brutalist-mono text-[9px] uppercase tracking-widest transition-colors hover:text-[#FF7A00] ${current ? 'text-[#FF7A00]' : 'text-white/45'}`}>
              <span className={`transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 ${current ? 'opacity-100' : 'opacity-0'}`}>{String(i).padStart(2, '0')} / {chapter.label}</span>
              <span className={`h-2 border border-[#FF7A00]/60 transition-all ${current ? 'w-6 bg-[#FF7A00]' : 'w-2'}`} />
            </a>
          )
        })}
      </nav>

      <main className="relative z-10">
        <Chapter id="signal">
          <h1 className="font-str font-bold uppercase leading-[0.85] text-[#FF7A00] text-[clamp(3.5rem,10.5vw,11.5rem)]">Pepijn</h1>
          <p className="mt-4 inline-block -rotate-1 bg-[#FF7A00] px-4 py-1.5 text-base font-black uppercase text-[#121212] shadow-[4px_4px_0px_0px_white] md:text-lg xl:text-2xl">UX/UI Designer &amp; Web-Developer</p>
          <p className="mt-8 animate-pulse font-brutalist-mono text-[10px] uppercase tracking-[0.3em] text-white/50">Scroll to decode ↓</p>
        </Chapter>

        <Chapter id="clarity">
          <h2 className={`${HEADLINE} text-[clamp(2.25rem,5.4vw,7rem)]`}>TOOL<br /><span className="text-[#FF7A00]">KIT</span></h2>
          <h3 className="mt-4 md:mt-6 font-brutalist-mono text-[10px] uppercase tracking-[0.2em] text-white/60 md:text-[11px]">Toolkit</h3>
          <dl className="mt-2 max-w-md space-y-1.5 md:mt-3 md:space-y-2.5 font-brutalist-mono text-[10px] uppercase">
            {SKILLS.map(([group, items]) => (
              <div key={group} className="grid grid-cols-[5.5rem_1fr] items-start gap-3">
                <dt className="py-0.5 text-white/45 md:py-1">{group}</dt>
                <dd>
                  <ul className="flex flex-wrap gap-1 md:gap-1.5">
                    {items.map((item) => <li key={item} className="border border-[#FF7A00]/50 bg-[#121212]/70 px-1.5 py-0.5 text-[#FF7A00] md:px-2 md:py-1">{item}</li>)}
                  </ul>
                </dd>
              </div>
            ))}
          </dl>
        </Chapter>

        {/* Cards reuse the same section ids as their particle logo chapters. */}
        {PROJECTS.map((project, i) => (
          <Chapter key={project.id} id={project.id} side={i % 2 === 0 ? 'right' : 'left'} project>
            <ProjectCard project={project} onOpenSite={openProjectSite} />
          </Chapter>
        ))}

        {OWN_APPS.map((app, i) => (
          <Chapter key={app.id} id={app.id} side={i % 2 === 0 ? 'right' : 'left'} project>
            <ProjectCard project={app} onOpenSite={openProjectSite} />
          </Chapter>
        ))}

        <section id="contact" className="chapter chapter--contact">
          <div className="w-full"><ContactForm /></div>
        </section>

        <footer id="latour" className="chapter chapter--footer text-[#FF7A00]">
          <h2 className="sr-only">Pepijn Latour</h2>
          <div className="mx-auto flex w-full max-w-[1400px] flex-col justify-between gap-8 px-6 pb-10 md:flex-row md:items-end">
            <ul className="flex flex-wrap gap-6 font-brutalist-mono text-xs uppercase">
              {SOCIALS.map((s) => (
                <li key={s.name}><a href={s.url} target="_blank" rel="noopener noreferrer" className="underline decoration-[#FF7A00] underline-offset-8 transition-colors hover:text-white">{s.name}</a></li>
              ))}
            </ul>
            <p className="font-brutalist-mono text-[10px] uppercase leading-5 text-white/45 md:text-right">© Pepijn_Latour_Est_2026<br />Built_on_the_grid</p>
          </div>
        </footer>
      </main>
      {projectSite && <ProjectSiteOverlay site={projectSite} onClose={closeProjectSite} />}
    </div>
  )
}

export default App
