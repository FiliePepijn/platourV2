import { useEffect, useRef, useState, type FormEvent } from 'react'

export default function ContactForm() {
  const turnstileHost = useRef<HTMLDivElement>(null)
  const [turnstileToken, setTurnstileToken] = useState('')
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    message: ''
  })

  const [status, setStatus] = useState<'idle' | 'sending' | 'success' | 'error'>('idle')
  const [errorMessage, setErrorMessage] = useState('')

  useEffect(() => {
    const sitekey = import.meta.env.VITE_TURNSTILE_SITE_KEY
    if (!sitekey || !turnstileHost.current) return
    const container = turnstileHost.current
    const script = document.createElement('script')
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
    script.async = true
    let widgetId: string | undefined
    let cancelled = false
    script.onload = () => {
      if (cancelled) return
      widgetId = window.turnstile?.render(container, {
        sitekey,
        callback: setTurnstileToken,
        'expired-callback': () => setTurnstileToken(''),
        'error-callback': () => setTurnstileToken(''),
      })
    }
    document.head.appendChild(script)
    return () => { cancelled = true; script.remove(); if (widgetId) window.turnstile?.remove(widgetId) }
  }, [])

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setStatus('sending')
    setErrorMessage('')

    try {
      // The Worker validates the challenge and sends the notification.
      const response = await fetch('/api/send', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ ...formData, turnstileToken }),
      })

      const result = await response.json()

      if (response.ok && result.success) {
        // Clear the fields only after the server reports success.
        setStatus('success')
        setFormData({ name: '', email: '', message: '' })
        setTurnstileToken('')
        window.turnstile?.reset()
      } else {
        throw new Error(result.error || 'Failed to send transmission.')
      }
    } catch (err: unknown) {
      console.error('Submission error:', err)
      setStatus('error')
      setTurnstileToken('')
      window.turnstile?.reset()
      setErrorMessage(err instanceof Error ? err.message : 'TRANSMISSION_FAILED: Connection interrupt.')
    }
  }

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target
    setFormData(prev => ({ ...prev, [name]: value }))
  }

  return (
    <section className="py-[8vh] md:py-[10vh] px-4 md:px-6 max-w-[1400px] mx-auto">
      <div className="@container border-4 border-(--brand-orange) bg-[#121212]/92 p-6 md:p-12 relative overflow-hidden">
        <div className="absolute top-0 left-0 bg-(--brand-orange) text-[#121212] px-3 py-0.5 font-brutalist-mono text-[10px] md:text-xs uppercase">
          SYSTEM_TRANSMISSION // INITIALIZE
        </div>
        
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 md:gap-10 mt-6">
          <div>
            <h2 style={{ fontSize: 'clamp(2.5rem, 12cqw, 4.5rem)' }} className="font-clash tracking-tighter font-black leading-[0.85] text-(--brand-orange) uppercase mb-4 md:mb-6">
              Initiate<br />Contact
            </h2>
            <p className="font-satoshi font-black text-xs md:text-base uppercase opacity-60 leading-tight">
              Enter your parameters to begin the data transfer. Responses are processed within 24 standard cycles.
            </p>
          </div>
          
          <form onSubmit={handleSubmit} className="space-y-4 md:space-y-5 @container">
            <div className="space-y-1">
              <label htmlFor="name" className="font-brutalist-mono text-[8px] md:text-[10px] text-(--brand-orange) uppercase tracking-widest">[IDENTIFIER]</label>
              <input 
                id="name"
                name="name"
                type="text" 
                value={formData.name}
                onChange={handleChange}
                placeholder="NAME_NULL" 
                required
                maxLength={100}
                className="w-full bg-white/5 border-2 border-white/10 p-3 font-satoshi font-black text-base md:text-xl focus:border-(--brand-orange) focus:outline-none transition-colors placeholder:opacity-20"
              />
            </div>
            
            <div className="space-y-1">
              <label htmlFor="email" className="font-brutalist-mono text-[8px] md:text-[10px] text-(--brand-orange) uppercase tracking-widest">[ENDPOINT]</label>
              <input 
                id="email"
                name="email"
                type="email" 
                value={formData.email}
                onChange={handleChange}
                placeholder="EMAIL@SYSTEM.COM" 
                required
                maxLength={254}
                className="w-full bg-white/5 border-2 border-white/20 p-3 font-satoshi font-black text-base md:text-xl focus:border-(--brand-orange) focus:outline-none transition-colors placeholder:opacity-20"
              />
            </div>
            
            <div className="space-y-1">
              <label htmlFor="message" className="font-brutalist-mono text-[8px] md:text-[10px] text-(--brand-orange) uppercase tracking-widest">[MESSAGE_PAYLOAD]</label>
              <textarea 
                id="message"
                name="message"
                rows={3}
                value={formData.message}
                onChange={handleChange}
                placeholder="DESCRIBE_PROJECT_PARAMETERS" 
                required
                maxLength={5000}
                className="w-full bg-white/5 border-2 border-white/20 p-3 font-satoshi font-black text-base md:text-xl focus:border-(--brand-orange) focus:outline-none transition-colors placeholder:opacity-20"
              />
            </div>
            
            <div ref={turnstileHost} aria-label="Spam verification" />
            {!import.meta.env.VITE_TURNSTILE_SITE_KEY && <p role="status">Contact form verification is unavailable.</p>}
            <button 
              type="submit" 
              disabled={status === 'sending' || !turnstileToken}
              className="group w-full py-4 bg-(--brand-orange) text-[#121212] text-xl md:text-2xl font-clash tracking-tighter font-bold uppercase hover:bg-white transition-colors relative overflow-hidden disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <span className="relative z-10">
                {status === 'sending' ? 'Sending...' : 'Send_Transmission'}
              </span>
            </button>

            {status === 'success' && (
              <div className="bg-green-500/20 border border-green-500 text-green-500 p-4 font-brutalist-mono text-xs uppercase">
                TRANSMISSION_SUCCESS: Message received.
              </div>
            )}

            {status === 'error' && (
              <div className="bg-red-500/20 border border-red-500 text-red-500 p-4 font-brutalist-mono text-xs uppercase">
                {errorMessage}
              </div>
            )}
          </form>
        </div>
      </div>
    </section>
  )
}
