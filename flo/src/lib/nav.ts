import {
  LayoutDashboard, CalendarDays, CalendarRange, Users, Inbox, BellRing, Link2, UsersRound,
  BarChart3, Settings, Package, UserRoundSearch, ClipboardCheck, Tag, Route, FileText,
  type LucideIcon,
} from "lucide-react";

// Menu court : 8 entrées. `aussi` = pages rattachées (onglets ou réglages) qui allument l'entrée.
// `reglage` = page rangée dans Paramètres (et dans « Plus » sur téléphone), pas dans la colonne.
export type NavItem = { href: string; label: string; icon: LucideIcon; desc: string; ownerOnly?: boolean; aussi?: string[]; reglage?: boolean };
export const NAV: NavItem[] = [
  { href: "/", label: "Accueil", icon: LayoutDashboard, desc: "" },
  { href: "/demandes", label: "Demandes", icon: Inbox, desc: "Qualifier, attribuer, accepter ou refuser une demande." },
  { href: "/relances", label: "À relancer", icon: BellRing, desc: "Factures en retard, devis sans réponse et prospects : qui relancer, qui l’a fait et quand." },
  { href: "/entretiens", label: "Entretiens", icon: ClipboardCheck, desc: "Équipements suivis, échéances et clients à rappeler." },
  { href: "/planning", label: "Planning", icon: CalendarRange, desc: "La semaine de l’équipe, mon planning, l’agenda et la tournée.", aussi: ["/agenda", "/tournee", "/planifier"] },
  { href: "/clients", label: "Clients", icon: Users, desc: "Ajouter, rechercher, modifier, archiver un client." },
  { href: "/devis", label: "Devis et factures", icon: FileText, desc: "Devis à faire signer, factures émises et paiements reçus.", aussi: ["/factures"] },
  { href: "/parametres", label: "Paramètres", icon: Settings, desc: "L’entreprise, l’équipe, le catalogue, le formulaire en ligne et les statistiques.",
    aussi: ["/catalogue", "/prestations", "/reservations", "/equipe", "/statistiques"] },
  // Réglages (rangés dans Paramètres) et pages ouvertes par onglet ou par bouton.
  { href: "/equipe", label: "Équipe", icon: UsersRound, desc: "Inviter un collaborateur, définir son rôle, ses horaires et son domicile.", reglage: true },
  { href: "/catalogue", label: "Catalogue", icon: Package, desc: "Articles et tarifs importés d’Excel, proposés dans les devis.", reglage: true },
  { href: "/prestations", label: "Prestations", icon: Tag, desc: "Vos services, leur durée et leur prix.", reglage: true },
  { href: "/reservations", label: "Formulaire en ligne", icon: Link2, desc: "Le lien où vos clients demandent un entretien ou un dépannage.", reglage: true },
  { href: "/statistiques", label: "Statistiques", icon: BarChart3, desc: "Interventions, demandes et annulations par période.", reglage: true },
  { href: "/agenda", label: "Agenda", icon: CalendarDays, desc: "Créer, déplacer, modifier, annuler ou confirmer un RDV.", reglage: true },
  { href: "/tournee", label: "Tournée", icon: Route, desc: "Les rendez-vous du jour dans l’ordre, avec l’itinéraire.", reglage: true },
  { href: "/planifier", label: "Planifier", icon: UserRoundSearch, desc: "Trouver le technicien pour qui l’intervention tombe le mieux.", reglage: true },
];
export const MENU = NAV.filter((n) => !n.reglage);
export const REGLAGES = NAV.filter((n) => n.reglage && !["/agenda", "/tournee", "/planifier"].includes(n.href));
export const isActive = (path: string, n: Pick<NavItem, "href" | "aussi">) =>
  [n.href, ...(n.aussi ?? [])].some((h) => (h === "/" ? path === "/" : path === h || path.startsWith(h + "/")));
