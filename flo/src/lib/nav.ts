import {
  LayoutDashboard, CalendarDays, CalendarRange, Users, Inbox, BellRing, Link2, UsersRound,
  BarChart3, Settings, Package, UserRoundSearch, ClipboardCheck, Tag, Route, FileText, Receipt,
  type LucideIcon,
} from "lucide-react";

// Pages du cahier des charges (section 4). href "/" = dashboard. ownerOnly = réservé au propriétaire.
export const NAV: { href: string; label: string; icon: LucideIcon; desc: string; ownerOnly?: boolean }[] = [
  { href: "/", label: "Tableau de bord", icon: LayoutDashboard, desc: "" },
  { href: "/demandes", label: "Demandes", icon: Inbox, desc: "Qualifier, attribuer, accepter ou refuser une demande." },
  { href: "/relances", label: "À relancer", icon: BellRing, desc: "Factures en retard, devis, entretiens et prospects : qui relancer, qui l’a fait et quand." },
  { href: "/agenda", label: "Agenda", icon: CalendarDays, desc: "Créer, déplacer, modifier, annuler ou confirmer un RDV." },
  { href: "/planning", label: "Planning", icon: CalendarRange, desc: "La semaine de l’équipe, ou mon planning jour par jour." },
  { href: "/tournee", label: "Tournée", icon: Route, desc: "Les rendez-vous du jour dans l’ordre, avec l’itinéraire." },
  { href: "/planifier", label: "Planifier", icon: UserRoundSearch, desc: "Trouver le technicien pour qui l’intervention tombe le mieux." },
  { href: "/entretiens", label: "Entretiens", icon: ClipboardCheck, desc: "Équipements suivis et prochaines échéances." },
  { href: "/clients", label: "Clients", icon: Users, desc: "Ajouter, rechercher, modifier, archiver un client." },
  { href: "/devis", label: "Devis", icon: FileText, desc: "Créer un devis, le faire signer sur le téléphone ou l’envoyer en PDF." },
  { href: "/factures", label: "Factures", icon: Receipt, desc: "Factures émises depuis les devis acceptés, et paiements reçus." },
  { href: "/catalogue", label: "Catalogue", icon: Package, desc: "Articles et tarifs importés d’Excel, proposés dans les devis." },
  { href: "/prestations", label: "Prestations", icon: Tag, desc: "Vos services, leur durée et leur prix." },
  { href: "/reservations", label: "Formulaire en ligne", icon: Link2, desc: "Le lien où vos clients demandent un entretien ou un dépannage." },
  { href: "/equipe", label: "Équipe", icon: UsersRound, desc: "Inviter un collaborateur, définir son rôle et ses disponibilités." },
  { href: "/statistiques", label: "Statistiques", icon: BarChart3, desc: "Filtrer les périodes, suivre les réservations et les annulations." },
  { href: "/parametres", label: "Paramètres", icon: Settings, desc: "Modifier l’entreprise, connecter Google, configurer les rappels." },
];
