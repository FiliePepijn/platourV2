import { useState } from 'react'
import gsap from 'gsap'
import { useGSAP } from '@gsap/react'
import { SplitText } from 'gsap/SplitText'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { CHAPTERS } from './chapters'

gsap.registerPlugin(ScrollTrigger, SplitText, useGSAP)

/** Staggers each chapter's copy in and reports which chapter holds the middle of the screen. */
export function useChapterScroll(enabled = true) {
  const [active, setActive] = useState(CHAPTERS[0].id)

  useGSAP(() => {
    if (!enabled) return
    // Watch which section crosses the screen's middle so navigation can highlight it.
    CHAPTERS.forEach(({ id }) => {
      ScrollTrigger.create({
        trigger: `#${id}`,
        start: 'top center',
        end: 'bottom center',
        onToggle: (self) => self.isActive && setActive(id),
      })
    })

    // Reveal project copy as its particle shape settles into place.
    gsap.matchMedia().add('(prefers-reduced-motion: no-preference)', () => {
      gsap.utils.toArray<HTMLElement>('.chapter__copy h2, .chapter--contact h2:not(.sr-only)').forEach((heading) => {
        const split = SplitText.create(heading, {
          type: 'chars',
          charsClass: 'section-title-char',
          aria: 'auto',
        })

        gsap.from(split.chars, {
          yPercent: 110,
          autoAlpha: 0,
          duration: 0.75,
          stagger: 0.022,
          ease: 'power4.out',
          scrollTrigger: {
            trigger: heading.closest('section'),
            start: 'top 10%',
            toggleActions: 'play none none reverse',
          },
        })
      })

      gsap.utils.toArray<HTMLElement>('.chapter:not(.chapter--project) .chapter__copy').forEach((copy) => {
        const content = [...copy.children].filter((child) => !child.matches('h1, h2'))
        gsap.from(content, {
          y: 48,
          opacity: 0,
          duration: 0.9,
          stagger: 0.09,
          ease: 'power4.out',
          scrollTrigger: {
            trigger: copy.closest('section'),
            start: 'top 65%',
            end: 'bottom 35%',
            toggleActions: 'play reverse play reverse',
          },
        })
      })

      gsap.utils.toArray<HTMLElement>('.chapter--project article').forEach((article) => {
        gsap.from([...article.children].slice(1), {
          y: 30,
          opacity: 0,
          stagger: 0.1,
          ease: 'none',
          scrollTrigger: {
            trigger: article.closest('section'),
            start: 'center 75%',
            end: 'center 50%',
            scrub: 0.8,
          },
        })
      })
    })
  })

  return active
}
