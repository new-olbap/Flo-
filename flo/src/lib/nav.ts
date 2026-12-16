import {
  LayoutDashboard, CalendarDays, Users, Inbox, BellRing, Link2, UsersRound, Wrench,
  BarChart3, Settings, CreditCard, Route, FileText, Receipt,
} from "lucide-react";

// Pages du cahier des charges (section 4). href "/" = dashboard. ownerOnly = réservé au propriétaire.
export const NAV = [
  { href: "/", label: "Tableau de bord", icon: LayoutDashboard, desc: "" },
  { href: "/agenda", label: "Agenda", icon: CalendarDays, desc: "Créer, déplacer, modifier, annuler ou confirmer un RDV." },
  { href: "/tournee", label: "Tournée", icon: Route, desc: "Les rendez-vous du jour dans l’ordre, avec l’itinéraire." },
  { href: "/clients", label: "Clients", icon: Users, desc: "Ajouter, rechercher, modifier, archiver un client." },
  { href: "/devis", label: "Devis", icon: FileText, desc: "Créer un devis, le faire signer sur le téléphone ou l’envoyer en PDF." },
  { href: "/factures", label: "Factures", icon: Receipt, desc: "Factures émises depuis les devis acceptés, et paiements reçus." },
  { href: "/prestations", label: "Prestations", icon: Wrench, desc: "Vos services, leur durée et leur prix." },
  { href: "/demandes", label: "Demandes", icon: Inbox, desc: "Qualifier, attribuer, accepter ou refuser une demande." },
  { href: "/relances", label: "À relancer", icon: BellRing, desc: "Entretiens à refaire, demandes et prospects sans réponse." },
  { href: "/reservations", label: "Réservations", icon: Link2, desc: "Définir les disponibilités, personnaliser et copier le lien public." },
  { href: "/equipe", label: "Équipe", icon: UsersRound, desc: "Inviter un collaborateur, définir son rôle et ses disponibilités." },
  { href: "/statistiques", label: "Statistiques", icon: BarChart3, desc: "Filtrer les périodes, suivre les réservations et les annulations." },
  { href: "/parametres", label: "Paramètres", icon: Settings, desc: "Modifier l’entreprise, connecter Google, configurer les rappels." },
  { href: "/abonnement", label: "Abonnement", icon: CreditCard, desc: "Votre abonnement et vos factures.", ownerOnly: true },
];
