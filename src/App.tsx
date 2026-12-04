import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import ContactForm from './components/ContactForm'
import StoryCanvas from './gl/StoryCanvas'
import { cycleBrand } from './story/brand'
import { CHAPTERS } from './story/chapters'
import { OWN_APPS, PARTICLE_TITLE_IDS, PROJECTS, PROJECT_TITLE_LINES, SKILLS, SOCIALS, type Project } from './story/content'
import { useChapterScroll } from './story/useChapterScroll'

// Only used to capture the social image; keeps its React Three Fiber code out of the page bundle.
const OGPreview = lazy(() => import('./components/OGPreview'))

type ProjectSite = { title: string; url: string }

function Chapter({ id, side = 'left', project = false, onClick, children }: { id: string; side?: 'left' | 'right' | 'center'; project?: boolean; onClick?: () => void; children: ReactNode }) {
  // The id connects this section to its entry in CHAPTERS and to the scroll triggers.
  return (
    <section id={id} onClick={onClick} className={`chapter chapter--${side} chapter--tall ${project ? 'chapter--project' : ''}`}>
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
    <article className="section-layout p-5 md:p-0">
      <div className="section-title project-title-space" data-particle-title={PARTICLE_TITLE_IDS.has(project.id) ? project.id : undefined}>
        <h2 aria-label={titleLines?.join(' ')} className={`${HEADLINE} text-[clamp(2.5rem,10.5vw,19rem)]`}>
          {/* The last word takes the accent; a one-word title takes it whole. */}
          {(titleLines ?? [project.title]).map((line, n, lines) => <span key={line} className={`block ${n === lines.length - 1 ? 'text-(--brand-orange)' : ''}`}>{line}</span>)}
        </h2>
      </div>
      <div className="section-details">
      {project.status && (
        <a href="#contact" className="mt-4 inline-flex items-center gap-2 border border-dashed border-(--brand-orange) px-3 py-1.5 font-brutalist-mono text-[10px] uppercase tracking-widest text-(--brand-orange) transition-colors hover:bg-(--brand-orange) hover:text-[#121212] md:text-[11px]">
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
              className={`inline-block border-2 border-(--brand-orange) px-4 py-2.5 font-clash text-sm font-bold uppercase transition-colors md:text-base ${n === 0 ? 'bg-(--brand-orange) text-[#121212] hover:border-white hover:bg-white' : 'text-(--brand-orange) hover:bg-(--brand-orange) hover:text-[#121212]'}`}
            >
              {link.label} ↗
            </a>
          </li>
        ))}
      </ul>
      </div>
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
    <div className={`story font-satoshi text-white selection:bg-(--brand-orange) selection:text-[#121212] ${particleTitles ? 'story--particle-titles' : ''}`}>
      {/* The transparent particle canvas sits over chapter copy, below the fixed controls. */}
      <a href="#main-content" className="skip-link">Skip to content</a>
      <StoryCanvas />

      <header className="fixed inset-x-0 top-0 z-40 flex items-center justify-between px-4 py-4 font-brutalist-mono text-[10px] uppercase tracking-[0.2em] md:px-8">
        <a href="#signal" className="text-(--brand-orange)">Latour, P.</a>
        <a href="#contact" className="border border-(--brand-orange) bg-[#121212]/70 px-3 py-2 text-(--brand-orange) transition-colors hover:bg-(--brand-orange) hover:text-[#121212]">Contact</a>
      </header>

      <nav className="fixed right-4 top-1/2 z-40 hidden -translate-y-1/2 flex-col gap-2 lg:flex" aria-label="Story chapters">
        {CHAPTERS.map((chapter, i) => {
          const current = active === chapter.id
          return (
            <a key={chapter.id} href={`#${chapter.id}`} aria-current={current ? 'location' : undefined}
              className={`group flex items-center justify-end gap-3 py-0.5 font-brutalist-mono text-[9px] uppercase tracking-widest transition-colors hover:text-(--brand-orange) ${current ? 'text-(--brand-orange)' : 'text-white/45'}`}>
              <span className={`transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 ${current ? 'opacity-100' : 'opacity-0'}`}>{String(i).padStart(2, '0')} / {chapter.label}</span>
              <span className={`h-2 border border-(--brand-orange)/60 transition-all ${current ? 'w-6 bg-(--brand-orange)' : 'w-2'}`} />
            </a>
          )
        })}
      </nav>

      <main
        id="main-content" tabIndex={-1}
        className="relative z-10"
        onClick={(event) => {
          if (event.target instanceof Element && event.target.closest('a, button, input, textarea, select, iframe, label')) return
          window.dispatchEvent(new Event('portfolio:particles-explode'))
        }}
      >
        <Chapter id="signal" onClick={cycleBrand}>
          <div className="section-layout">
          <h1 className="section-title w-fit font-str font-bold uppercase leading-[0.85] text-(--brand-orange) text-[clamp(3.75rem,15vw,22rem)]">
            <span className="block">PEPIJN</span>
            <span className="block">LATOUR</span>
          </h1>
          <p className="section-details mt-8 animate-pulse font-brutalist-mono text-[10px] uppercase tracking-[0.3em] text-white/60">Scroll to decode ↓</p>
          </div>
        </Chapter>

        <Chapter id="clarity">
          <div className="section-layout">
          <h2 className={`section-title ${HEADLINE} text-[clamp(3rem,14vw,22rem)]`}>TOOL<br /><span className="text-(--brand-orange)">KIT</span></h2>
          <div className="section-details">
          <h3 className="mt-4 md:mt-0 font-brutalist-mono text-[10px] uppercase tracking-[0.2em] text-white/60 md:text-[11px]">Toolkit</h3>
          <dl className="mt-2 max-w-md space-y-1.5 md:mt-3 md:space-y-2.5 font-brutalist-mono text-[10px] uppercase">
            {SKILLS.map(([group, items]) => (
              <div key={group} className="grid grid-cols-[5.5rem_1fr] items-start gap-3">
                <dt className="py-0.5 text-white/45 md:py-1">{group}</dt>
                <dd>
                  <ul className="flex flex-wrap gap-1 md:gap-1.5">
                    {items.map((item) => <li key={item} className="border border-(--brand-orange)/50 bg-[#121212]/70 px-1.5 py-0.5 text-(--brand-orange) md:px-2 md:py-1">{item}</li>)}
                  </ul>
                </dd>
              </div>
            ))}
          </dl>
          </div>
          </div>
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

        <footer id="latour" className="chapter chapter--footer text-(--brand-orange)">
          <h2 className="sr-only">Pepijn Latour</h2>
          <div className="mx-auto flex w-full max-w-[1400px] flex-col justify-between gap-8 px-6 pb-10 md:flex-row md:items-end">
            <ul className="flex flex-wrap gap-6 font-brutalist-mono text-xs uppercase">
              {SOCIALS.map((s) => (
                <li key={s.name}><a href={s.url} target="_blank" rel="noopener noreferrer" className="underline decoration-(--brand-orange) underline-offset-8 transition-colors hover:text-white">{s.name}</a></li>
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
