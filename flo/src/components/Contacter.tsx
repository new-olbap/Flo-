import { ChevronDown, Mail, MessageCircle, MessageSquare, Phone, Send } from "lucide-react";
import CopyButton from "@/components/CopyButton";
import { primaryBtn } from "@/components/ui";
import { smsNumber, whatsappLink } from "@/lib/notify";

// Un seul bouton : il ouvre les moyens possibles pour ce client (appel, e-mail, SMS, WhatsApp, copier),
// avec le message déjà rédigé. Les canaux impossibles (pas d'e-mail, pas de mobile) n'apparaissent pas.
export default function Contacter({ email, phone, subject, text, label = "Relancer" }: {
  email: string | null; phone: string | null; subject: string; text: string; label?: string;
}) {
  const wa = whatsappLink(phone, text), tel = phone?.replace(/[^\d+]/g, "");
  const item = "flex w-full items-center gap-3 px-3 py-2.5 text-left text-sm hover:bg-surface";
  return (
    <details className="group relative">
      <summary className={`${primaryBtn} flex cursor-pointer list-none items-center gap-2 text-sm [&::-webkit-details-marker]:hidden`}>
        <Send size={16} aria-hidden />{label}<ChevronDown size={16} aria-hidden className="transition-transform group-open:rotate-180" />
      </summary>
      <div className="absolute left-0 z-10 mt-1 w-60 overflow-hidden rounded-lg border border-line bg-white py-1 shadow-lg">
        {tel && <a href={`tel:${tel}`} className={item}><Phone size={16} aria-hidden />Appeler {phone}</a>}
        {email && <a href={`mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`} className={item}><Mail size={16} aria-hidden />E-mail (message prêt)</a>}
        {smsNumber(phone) && <a href={`sms:${tel}?body=${encodeURIComponent(text)}`} className={item}><MessageSquare size={16} aria-hidden />SMS (message prêt)</a>}
        {wa && <a href={wa} target="_blank" rel="noopener noreferrer" className={item}><MessageCircle size={16} aria-hidden />WhatsApp (message prêt)</a>}
        <div className="border-t border-line px-2 pt-1"><CopyButton text={text} label="Copier le message" /></div>
      </div>
    </details>
  );
}
