'use client'

import { useEffect, useRef, useState } from 'react'
import { localAnswer } from '@/lib/bw-local'
import { usePathname } from 'next/navigation'
import { getWhatsAppUrl, SITE_INSTAGRAM, SITE_WHATSAPP_LABEL } from '@/lib/site'
import {
  MessageCircleMore,
  X,
  ArrowUp,
  Waves,
  Sailboat,
  Users,
  Compass,
  LoaderCircle,
} from 'lucide-react'

type Message = {
  role: 'user' | 'assistant'
  text: string
  showFleet?: boolean
  whatsappUrl?: string
}

export default function Concierge() {
  const pathname = usePathname()
  const english = pathname === '/en' || pathname.startsWith('/en/')
  const isYachtPage = pathname.includes('/yates')

  const [open, setOpen] = useState(false)
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [messages, setMessages] = useState<Message[]>([])

  const chatRef = useRef<HTMLDivElement>(null)
  const sessionId = useRef('')
  const context = useRef<unknown>({})
  const [follow, setFollow] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')
  const [whatsapp, setWhatsapp] = useState(() =>
    getWhatsAppUrl(
      english ? 'I would like a yacht quote.' : 'Quisiera cotizar un yate.',
    ),
  )
  async function saveContact(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saved || loading) return
    const form = new FormData(event.currentTarget)
    setError('')
    setLoading(true)
    try {
      if (!sessionId.current) sessionId.current = crypto.randomUUID()
      const response = await fetch('/api/concierge/contacto', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(16000),
        body: JSON.stringify({
          sessionId: sessionId.current,
          name: form.get('name'),
          phone: form.get('phone'),
          consent: form.get('consent') === 'on',
          locale: english ? 'en' : 'es',
          context: context.current,
        }),
      })
      if (response.status === 422) {
        setError(
          english
            ? 'Check your name and phone number, including country code.'
            : 'Revisa el nombre y el número con código de país.',
        )
        return
      }
      if (response.status !== 201 || !(await response.json()).guardado)
        throw new Error()
      setSaved(true)
      setFollow(false)
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          whatsappUrl: whatsapp,
          text: english
            ? 'We received your request. No booking was made. If you’d like to chat now, message us here.'
            : 'Recibimos tu solicitud. No se hizo ninguna reserva. Si prefieres platicar ahora, déjanos un mensaje aquí.',
        },
      ])
    } catch {
      setError(
        english
          ? 'We could not confirm your request. Contact us on WhatsApp.'
          : 'No pudimos confirmar el registro. Escríbenos por WhatsApp.',
      )
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (chatRef.current) {
      chatRef.current.scrollTo({
        top: chatRef.current.scrollHeight,
        behavior: 'smooth',
      })
    }
  }, [messages, loading, open])

  useEffect(() => {
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }

    window.addEventListener('keydown', handleEscape)

    return () => window.removeEventListener('keydown', handleEscape)
  }, [])

  const suggestions = [
    {
      icon: Sailboat,
      text: english ? 'Get a yacht quote' : 'Cotizar un yate',
    },
    {
      icon: Users,
      text: english ? 'Is the yacht private?' : '¿El yate es privado?',
    },
    {
      icon: Compass,
      text: english ? 'What can we do on board?' : '¿Qué se hace a bordo?',
    },
  ]

  const sendMessage = async (value: string) => {
    const text = value.trim()

    if (!text || loading) return

    setMessages((prev) => [...prev, { role: 'user', text }])

    setInput('')
    setLoading(true)

    try {
      if (!sessionId.current) {
        sessionId.current = crypto.randomUUID()
      }

      const response = await fetch('/api/concierge', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          message: text,
          sessionId: sessionId.current,
          context: context.current,
          locale: english ? 'en' : 'es',
        }),
        signal: AbortSignal.timeout(128000),
      })

      if (!response.ok) throw new Error('Error de conexión')

      const data = await response.json()
      context.current = data.context || {}

      if (typeof data.output !== 'string' || !data.output.trim()) {
        throw new Error('Respuesta inválida')
      }

      const link =
        typeof data.whatsappDraft === 'string'
          ? getWhatsAppUrl(data.whatsappDraft)
          : whatsapp
      setWhatsapp(link)
      const reply =
        data.open === true
          ? await localAnswer(
              text,
              data.output,
              messages,
              data.context?.language === 'en',
            )
          : data.output
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text:
            data.showWhatsApp && reply.endsWith(SITE_WHATSAPP_LABEL)
              ? reply.slice(0, -SITE_WHATSAPP_LABEL.length).trimEnd()
              : reply,
          whatsappUrl: data.showWhatsApp === true ? link : undefined,
          showFleet: data.showFleet === true,
        },
      ])
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          whatsappUrl: whatsapp,
          text: english
            ? 'The connection was interrupted. You can message us here.'
            : 'Se interrumpió la conexión. Déjanos un mensaje aquí.',
        },
      ])
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
      {/* BOTÓN FLOTANTE */}
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={english ? 'Open chat' : 'Abrir chat'}
          className={`fixed right-5 z-[999] flex h-[60px] w-[60px]
          items-center justify-center rounded-full bg-[#0A192F]
          text-white border border-white/30
          shadow-[0_10px_30px_rgba(10,25,47,0.35)]
          transition-all duration-300 hover:scale-110
          active:scale-95 cursor-pointer
          ${isYachtPage ? 'bottom-[168px] lg:bottom-24' : 'bottom-24'}`}
        >
          <MessageCircleMore size={29} strokeWidth={1.6} />
        </button>
      )}

      {/* VENTANA DEL CHAT */}
      {open && (
        <section
          role="dialog"
          aria-label="Blue Waves Concierge"
          className="fixed bottom-4 right-3 z-[1001]
          flex flex-col overflow-hidden
          w-[calc(100%-24px)] sm:w-[390px]
          h-[600px] max-h-[calc(100dvh-32px)]
          sm:bottom-6 sm:right-5
          rounded-[28px] bg-white
          shadow-[0_20px_80px_rgba(0,0,0,0.25)]
          border border-black/5 font-sans"
        >
          {/* ENCABEZADO */}
          <div
            className="relative shrink-0 px-6 py-6
            bg-cover bg-center text-white"
            style={{
              backgroundImage:
                "linear-gradient(90deg, rgba(10,25,47,0.97), rgba(10,25,47,0.35)), url('/covers/sunseeker.jpg')",
            }}
          >
            <div className="flex items-center gap-2 mb-2">
              <Waves size={17} strokeWidth={1.5} />

              <span className="uppercase tracking-[0.25em] text-[9px]">
                {english ? 'Virtual concierge' : 'Concierge virtual'}
              </span>
            </div>

            <h2
              className="text-[29px] italic font-normal tracking-tight"
              style={{ fontFamily: 'Georgia, serif' }}
            >
              Mar · Blue Waves
            </h2>

            <p className="text-xs text-white/80 mt-1">Cancún · México</p>

            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label={english ? 'Close chat' : 'Cerrar chat'}
              className="absolute right-4 top-4 rounded-full
              bg-white/15 backdrop-blur-md p-2.5
              hover:bg-white/30 transition cursor-pointer"
            >
              <X size={19} />
            </button>
          </div>

          {follow ? (
            <form
              onSubmit={saveContact}
              className="px-6 py-5 overflow-y-auto flex-1 text-slate-800 space-y-3 text-sm"
            >
              <button
                type="button"
                disabled={loading}
                className="text-teal-800 underline"
                onClick={() => setFollow(false)}
              >
                {english ? 'Back to chat' : 'Volver al chat'}
              </button>
              <h3 className="text-xl">
                {english
                  ? 'Have an advisor contact me'
                  : 'Quiero que me contacte un asesor'}
              </h3>
              <label className="block">
                {english ? 'Name' : 'Nombre'}
                <input
                  name="name"
                  required
                  autoComplete="name"
                  minLength={2}
                  maxLength={90}
                  className="block mt-1 text-base w-full rounded-xl border border-slate-300 px-3 py-2"
                />
              </label>
              <label className="block">
                {english
                  ? 'WhatsApp with country code'
                  : 'WhatsApp con código de país'}
                <input
                  name="phone"
                  type="tel"
                  autoComplete="tel"
                  placeholder="+52 …"
                  required
                  maxLength={32}
                  className="block text-base mt-1 w-full rounded-xl border border-slate-300 px-3 py-2"
                />
              </label>
              <label className="flex gap-2 items-start">
                <input
                  name="consent"
                  required
                  type="checkbox"
                  className="mt-1"
                />
                {english
                  ? 'I agree that Blue Waves may save my details and contact me about this inquiry.'
                  : 'Autorizo a Blue Waves a guardar mis datos y contactarme sobre esta solicitud.'}
              </label>
              <button
                className="px-5 py-3 w-full bg-[#0A192F] text-white rounded-xl disabled:opacity-60"
                disabled={loading}
              >
                {loading
                  ? '…'
                  : english
                    ? 'Request follow-up'
                    : 'Enviar solicitud'}
              </button>
              {error && (
                <p role="alert" className="text-red-800">
                  {error}{' '}
                  <a className="underline" href={whatsapp}>
                    WhatsApp
                  </a>
                </p>
              )}
            </form>
          ) : (
            <>
              {/* CONVERSACIÓN */}
              <div
                ref={chatRef}
                role="log"
                aria-live="polite"
                className="flex-1 min-h-0 overflow-y-auto
            bg-[#F5F7F8] p-5 space-y-4 overscroll-contain"
              >
                {messages.length === 0 && (
                  <div>
                    <h3
                      className="text-[27px] text-[#0A192F] mb-2"
                      style={{ fontFamily: 'Georgia, serif' }}
                    >
                      {english ? 'Hi, I’m Mar 🌊' : '¡Hola! Soy Mar 🌊'}
                    </h3>

                    <p className="text-sm text-slate-500 leading-relaxed mb-5">
                      {english
                        ? 'What are you dreaming up for Cancún? Tell me a little about your plans, even if you’re just looking for ideas.'
                        : '¿Qué se te antoja hacer en Cancún? Cuéntame qué tienes en mente y te doy ideas para el paseo.'}
                    </p>

                    <div className="space-y-2.5">
                      {suggestions.map((item) => (
                        <button
                          key={item.text}
                          type="button"
                          onClick={() => sendMessage(item.text)}
                          className="flex items-center gap-3 w-full
                      rounded-2xl border border-slate-200
                      bg-white px-4 py-3.5 text-left
                      text-sm text-[#0A192F]
                      hover:border-teal-500 hover:bg-teal-50
                      transition-all cursor-pointer"
                        >
                          <item.icon
                            size={19}
                            strokeWidth={1.5}
                            className="text-teal-700"
                          />
                          {item.text}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {messages.map((message, index) => (
                  <div
                    key={index}
                    className={`flex ${
                      message.role === 'user' ? 'justify-end' : 'justify-start'
                    }`}
                  >
                    <div
                      className={`max-w-[88%] px-4 py-3
                  text-[14px] leading-relaxed whitespace-pre-wrap
                  break-words rounded-2xl ${
                    message.role === 'user'
                      ? 'bg-[#0A192F] text-white rounded-br-sm'
                      : 'bg-white text-slate-700 border border-slate-100 rounded-bl-sm'
                  }`}
                    >
                      {message.text}
                      {message.whatsappUrl && (
                        <a
                          href={message.whatsappUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-3 flex flex-wrap w-fit items-center gap-x-2 gap-y-0.5 rounded-xl bg-[#096653] px-3 py-2.5 text-[13px] text-white hover:bg-[#065044] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-800"
                        >
                          <strong>WhatsApp ↗</strong>
                          <span className="whitespace-nowrap tabular-nums">
                            {SITE_WHATSAPP_LABEL}
                          </span>
                        </a>
                      )}
                      {message.showFleet && index === messages.length - 1 && (
                        <a
                          href={english ? '/en#fleet' : '/#fleet'}
                          onClick={() => setOpen(false)}
                          className="mt-3 block w-fit font-medium text-teal-800 hover:underline"
                        >
                          {english
                            ? 'View fleet photos →'
                            : 'Ver fotos de la flota →'}
                        </a>
                      )}
                    </div>
                  </div>
                ))}

                {loading && (
                  <div className="flex items-center gap-2 text-slate-500 text-xs">
                    <LoaderCircle size={16} className="animate-spin" />
                    {english ? 'Typing...' : 'Escribiendo...'}
                  </div>
                )}
              </div>

              {/* CAJA DE TEXTO */}
              <div className="bg-white p-3 border-t border-slate-100">
                <div className="flex flex-wrap items-center justify-between gap-2 px-1 pb-3 text-xs font-medium text-teal-800">
                  <a
                    href={whatsapp}
                    rel="noopener noreferrer"
                    target="_blank"
                    className="font-semibold"
                  >
                    WhatsApp ↗
                  </a>
                  {!saved && (
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => setFollow(true)}
                    >
                      {english ? 'Contact me' : 'Que me contacten'}
                    </button>
                  )}
                  <a
                    href={SITE_INSTAGRAM}
                    rel="noopener noreferrer"
                    target="_blank"
                  >
                    Instagram ↗
                  </a>
                </div>
                <form
                  onSubmit={(event) => {
                    event.preventDefault()
                    sendMessage(input)
                  }}
                  className="flex items-center gap-2
              rounded-full border border-slate-200
              p-1.5 pl-4 focus-within:border-teal-600"
                >
                  <input
                    type="text"
                    value={input}
                    maxLength={1000}
                    onChange={(event) => setInput(event.target.value)}
                    placeholder={
                      english ? 'Write a message...' : 'Escribe un mensaje...'
                    }
                    aria-label={english ? 'Message' : 'Mensaje'}
                    className="flex-1 min-w-0 bg-transparent outline-none
                text-base text-slate-800 placeholder:text-slate-400"
                  />

                  <button
                    type="submit"
                    disabled={!input.trim() || loading}
                    aria-label={english ? 'Send' : 'Enviar'}
                    className="flex h-10 w-10 shrink-0 items-center
                justify-center rounded-full bg-[#0A192F]
                text-white hover:bg-teal-800 transition
                disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowUp size={20} />
                  </button>
                </form>

                <p className="text-[10px] text-center text-slate-400 mt-3">
                  {english
                    ? 'Availability subject to confirmation.'
                    : 'Disponibilidad sujeta a confirmación.'}
                </p>
              </div>
            </>
          )}
        </section>
      )}
    </>
  )
}
