import { useEffect, useState } from 'react'
import qrPlaceholder from '../../assets/ticket-qr-placeholder.png'
import { ticketQrUrl } from '../../api.js'
import './TicketQrCode.css'

export default function TicketQrCode({ image, ticketId, value, className = '', imageClassName, alt = 'رمز QR للتذكرة' }) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    if (!ticketId || image) return undefined
    let alive = true, made = ''
    ticketQrUrl(ticketId).then((u) => { made = u; if (alive) setUrl(u) }).catch(() => {})
    return () => { alive = false; if (made) URL.revokeObjectURL(made) }
  }, [ticketId, image])
  return <img
    className={`ticket-qr-code__image ${imageClassName || `${className}__image`}`}
    src={image || url || qrPlaceholder}
    alt={alt}
  />
}
